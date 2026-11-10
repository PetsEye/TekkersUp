import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { SessionRecord } from './analyzer';
import { onCloudAuthChange } from './auth';
import { markSettingsChanged, saveConfig, saveSessions, type Config } from './storage';
import { cloudEnabled } from './supabase';
import { syncAll } from './sync';

export interface SyncStatus {
  /** 'off' = on-device mode or signed out. */
  state: 'off' | 'idle' | 'syncing' | 'error';
  lastSyncedAt: number | null;
  error?: string;
}

interface Options {
  sessions: SessionRecord[];
  config: Config;
  setSessions: Dispatch<SetStateAction<SessionRecord[]>>;
  setConfig: Dispatch<SetStateAction<Config>>;
  /** Cloud session appeared, changed or ended. */
  onAuth: (email: string | null, recovery: boolean) => void;
  /** The saved weekly plan was replaced from the cloud. */
  onPlanChanged: () => void;
}

const DEBOUNCE_MS = 1500;
const fingerprint = (sessions: SessionRecord[]) => sessions.map((s) => `${s.id}${s.coach ? '+' : ''}`).join(',');

/**
 * Saves sessions and settings to the device as before and, with cloud accounts on, keeps them in sync:
 * on sign-in, shortly after any change, when the tab becomes visible and when the connection returns.
 */
export function useCloudSync({ sessions, config, setSessions, setConfig, onAuth, onPlanChanged }: Options) {
  const [userId, setUserId] = useState<string | null>(null);
  const [status, setStatus] = useState<SyncStatus>({ state: 'off', lastSyncedAt: null });

  const latest = useRef({ sessions, config });
  latest.current = { sessions, config };
  const running = useRef(false);
  const again = useRef(false);
  /** Set while applying a sync result, so those state changes don't count as edits by the player. */
  const applying = useRef({ sessions: false, config: false });
  const mounted = useRef(false);
  const callbacks = useRef({ onAuth, onPlanChanged });
  callbacks.current = { onAuth, onPlanChanged };

  const sync = useCallback(async () => {
    if (!cloudEnabled || !userId) return;
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    setStatus((s) => ({ ...s, state: 'syncing', error: undefined }));
    try {
      const before = latest.current;
      const result = await syncAll(userId, before.sessions, before.config);
      // Keep anything recorded while the request was in flight.
      const during = latest.current.sessions.filter((s) => !before.sessions.some((b) => b.id === s.id));
      const merged = during.length ? [...during, ...result.sessions] : result.sessions;
      if (fingerprint(merged) !== fingerprint(latest.current.sessions)) {
        applying.current.sessions = true;
        setSessions(merged);
      }
      if (result.config && JSON.stringify(result.config) !== JSON.stringify(latest.current.config)) {
        applying.current.config = true;
        setConfig(result.config);
      }
      if (result.planChanged) callbacks.current.onPlanChanged();
      setStatus({ state: 'idle', lastSyncedAt: Date.now() });
      if (during.length) again.current = true;
    } catch (e) {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      setStatus((s) => ({
        ...s,
        state: 'error',
        error: offline ? 'Offline. Changes are saved here and will sync when you reconnect.' : e instanceof Error ? e.message : 'Sync failed',
      }));
    } finally {
      running.current = false;
      if (again.current) {
        again.current = false;
        void sync();
      }
    }
  }, [userId, setSessions, setConfig]);

  // Follow the cloud session.
  useEffect(
    () =>
      onCloudAuthChange(({ email, userId: id, recovery }) => {
        setUserId(id);
        if (!id) setStatus({ state: 'off', lastSyncedAt: null });
        callbacks.current.onAuth(email, recovery);
      }),
    [],
  );

  // Save locally on every change; schedule a sync for changes the player made.
  const timer = useRef<number | undefined>(undefined);
  const schedule = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void sync(), DEBOUNCE_MS);
  }, [sync]);

  useEffect(() => {
    saveSessions(sessions);
    if (applying.current.sessions) applying.current.sessions = false;
    else if (mounted.current) schedule();
  }, [sessions, schedule]);

  useEffect(() => {
    saveConfig(config);
    if (applying.current.config) applying.current.config = false;
    else if (mounted.current) {
      markSettingsChanged();
      schedule();
    }
  }, [config, schedule]);

  useEffect(() => {
    mounted.current = true;
  }, []);

  // Sync on sign-in, when the tab comes back, when the connection returns, and when the plan changes.
  useEffect(() => {
    if (!userId) return;
    void sync();
    const onVisible = () => document.visibilityState === 'visible' && void sync();
    const run = () => void sync();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', run);
    window.addEventListener('tekkersup:changed', run);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', run);
      window.removeEventListener('tekkersup:changed', run);
      window.clearTimeout(timer.current);
    };
  }, [userId, sync]);

  return { status, syncNow: sync };
}
