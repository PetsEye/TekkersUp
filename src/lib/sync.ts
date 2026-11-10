import type { SessionRecord } from './analyzer';
import { DRILLS } from './drills';
import { loadPlan, savePlan, type TrainingPlan } from './plan';
import {
  dataOwner,
  markSettingsChanged,
  pendingDeletes,
  setDataOwner,
  setPendingDeletes,
  settingsChangedAt,
  type Config,
} from './storage';
import { supabase } from './supabase';

/**
 * Two-way sync with Supabase.
 *
 * Sessions are merged by id: anything on one side and not the other is copied across, and a deletion on any
 * device leaves a tombstone so the others remove it too. Settings and the weekly plan are one row per player,
 * last write wins. The device stays the source of truth while offline; sync just reconciles when it can.
 */

export interface SyncResult {
  sessions: SessionRecord[];
  /** Set when the cloud had newer settings than this device. */
  config?: Config;
  /** True when the saved plan was replaced from the cloud. */
  planChanged: boolean;
}

interface SessionRow {
  id: string;
  data: SessionRecord | Record<string, never>;
  deleted_at: string | null;
}

function isSession(data: unknown): data is SessionRecord {
  const s = data as SessionRecord | null;
  return !!s && typeof s.id === 'string' && Array.isArray(s.reps) && DRILLS.some((d) => d.id === s.drillId);
}

export async function syncAll(userId: string, localSessions: SessionRecord[], localConfig: Config): Promise<SyncResult> {
  if (!supabase) throw new Error('Cloud sync is not set up');

  // Data left on this device by a different account is not ours to upload: start from the cloud copy instead.
  const owner = dataOwner();
  const foreign = owner !== null && owner !== userId;
  let local = foreign ? [] : localSessions;
  let deletes = foreign ? [] : pendingDeletes();
  if (foreign) {
    savePlan(null);
    markSettingsChanged(0);
  }

  const { data: rows, error } = await supabase.from('sessions').select('id, data, deleted_at');
  if (error) throw new Error(error.message);
  const remote = new Map((rows as SessionRow[]).map((r) => [r.id, r]));

  // 1. Tell the cloud about sessions deleted here.
  if (deletes.length > 0) {
    const now = new Date().toISOString();
    const { error: delError } = await supabase.from('sessions').upsert(
      deletes.map((id) => ({ user_id: userId, id, data: {}, deleted_at: now, updated_at: now })),
      { onConflict: 'user_id,id' },
    );
    if (delError) throw new Error(delError.message);
    for (const id of deletes) remote.set(id, { id, data: {}, deleted_at: now });
    deletes = [];
  }

  // 2. Drop sessions another device deleted.
  local = local.filter((s) => !remote.get(s.id)?.deleted_at);

  // 3. Upload what the cloud is missing (or has without the coach note), and take coach notes it has that we lack.
  const upload: SessionRecord[] = [];
  local = local.map((s) => {
    const row = remote.get(s.id);
    if (!row) {
      upload.push(s);
      return s;
    }
    const theirs = isSession(row.data) ? row.data : null;
    if (s.coach && !theirs?.coach) upload.push(s);
    return !s.coach && theirs?.coach ? { ...s, coach: theirs.coach } : s;
  });
  if (upload.length > 0) {
    const now = new Date().toISOString();
    const { error: upError } = await supabase.from('sessions').upsert(
      upload.map((s) => ({
        user_id: userId,
        id: s.id,
        data: s,
        started_at: new Date(s.startedAt).toISOString(),
        deleted_at: null,
        updated_at: now,
      })),
      { onConflict: 'user_id,id' },
    );
    if (upError) throw new Error(upError.message);
  }

  // 4. Download what this device is missing.
  const have = new Set(local.map((s) => s.id));
  for (const row of remote.values()) {
    if (!row.deleted_at && !have.has(row.id) && isSession(row.data)) local.push(row.data);
  }
  local.sort((a, b) => b.startedAt - a.startedAt);

  // 5. Settings and plan: newest wins.
  const result: SyncResult = { sessions: local, planChanged: foreign };
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('settings, plan, updated_at')
    .maybeSingle();
  if (profileError) throw new Error(profileError.message);

  const localAt = settingsChangedAt();
  const remoteAt = profile ? Date.parse(profile.updated_at as string) : 0;
  if (profile && remoteAt > localAt) {
    result.config = { ...localConfig, ...(profile.settings as Partial<Config>) };
    const plan = profile.plan as TrainingPlan | null;
    if (JSON.stringify(plan) !== JSON.stringify(loadPlan())) {
      savePlan(plan && Array.isArray(plan.sessions) ? plan : null);
      result.planChanged = true;
    }
    markSettingsChanged(remoteAt);
  } else if (!profile || localAt > remoteAt) {
    const at = localAt || Date.now();
    const { error: putError } = await supabase.from('profiles').upsert({
      user_id: userId,
      settings: localConfig,
      plan: loadPlan(),
      updated_at: new Date(at).toISOString(),
    });
    if (putError) throw new Error(putError.message);
    markSettingsChanged(at);
  }

  setPendingDeletes(deletes);
  setDataOwner(userId);
  return result;
}
