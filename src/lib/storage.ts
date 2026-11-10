import type { SessionRecord, Side } from './analyzer';

const SESSIONS_KEY = 'tekkersup.sessions';
const CONFIG_KEY = 'tekkersup.config';

export interface Config {
  kickingSide: Side;
  /** Speak the countdown and a short cue after each rep. */
  voiceCues: boolean;
  /** Reps per set. 0 means open-ended: the set ends when the player stops. */
  repTarget: number;
  /** Sessions per week the player is aiming for. */
  weeklyGoal: number;
}

const DEFAULT_CONFIG: Config = { kickingSide: 'right', voiceCues: true, repTarget: 0, weeklyGoal: 3 };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function loadSessions(): SessionRecord[] {
  try {
    const sessions = JSON.parse(localStorage.getItem(SESSIONS_KEY) ?? '[]') as SessionRecord[];
    // Sessions saved before cloud sync had short ids. Give them UUIDs once, so iOS and the cloud can hold them.
    let changed = false;
    const fixed = sessions.map((s) => {
      if (UUID.test(s.id)) return s;
      changed = true;
      return { ...s, id: crypto.randomUUID() };
    });
    if (changed) localStorage.setItem(SESSIONS_KEY, JSON.stringify(fixed));
    return fixed;
  } catch {
    return [];
  }
}

// ---- Bookkeeping for cloud sync ----

const SETTINGS_AT_KEY = 'tekkersup.settingsAt';
const DELETED_KEY = 'tekkersup.deleted';
const OWNER_KEY = 'tekkersup.owner';

/** When settings or the plan last changed on this device (ms). Sync uses it for last-write-wins. */
export function settingsChangedAt(): number {
  return Number(localStorage.getItem(SETTINGS_AT_KEY) ?? 0);
}

export function markSettingsChanged(at = Date.now()): void {
  localStorage.setItem(SETTINGS_AT_KEY, String(at));
}

/** Ids of sessions deleted here that the cloud has not been told about yet. */
export function pendingDeletes(): string[] {
  try {
    return JSON.parse(localStorage.getItem(DELETED_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}

export function setPendingDeletes(ids: string[]): void {
  localStorage.setItem(DELETED_KEY, JSON.stringify(ids));
}

/** The cloud user whose data is on this device, so one player's sessions never upload into another's account. */
export function dataOwner(): string | null {
  return localStorage.getItem(OWNER_KEY);
}

export function setDataOwner(userId: string): void {
  localStorage.setItem(OWNER_KEY, userId);
}

export function saveSessions(sessions: SessionRecord[]): void {
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
  } catch {
    // Storage is full: drop replay frames from all but the 10 newest sessions and try once more.
    const slim = sessions.map((s, i) =>
      i < 10 ? s : { ...s, reps: s.reps.map(({ frames: _drop, ...r }) => r) },
    );
    try {
      localStorage.setItem(SESSIONS_KEY, JSON.stringify(slim));
    } catch {
      /* Nothing more to free; keep the in-memory copy. */
    }
  }
}

export function loadConfig(): Config {
  try {
    return { ...DEFAULT_CONFIG, ...(JSON.parse(localStorage.getItem(CONFIG_KEY) ?? '{}') as Partial<Config>) };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function saveConfig(config: Config): void {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
}
