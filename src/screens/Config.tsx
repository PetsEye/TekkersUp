import type { Config } from '../lib/storage';
import type { Side } from '../lib/analyzer';
import type { SyncStatus } from '../lib/useCloudSync';
import { cloudEnabled } from '../lib/supabase';

interface Props {
  config: Config;
  onChange: (config: Config) => void;
  onClear: () => void;
  sessionCount: number;
  email: string;
  sync: SyncStatus;
  onSyncNow: () => void;
  pro: boolean;
  onOpenCoach: () => void;
  onDeactivatePro: () => void;
  onSignOut: () => void;
}

function syncLine(sync: SyncStatus): string {
  if (sync.state === 'syncing') return 'Syncing…';
  if (sync.state === 'error') return sync.error ?? 'Sync failed.';
  if (sync.lastSyncedAt) {
    const mins = Math.floor((Date.now() - sync.lastSyncedAt) / 60_000);
    return `Synced ${mins < 1 ? 'just now' : mins === 1 ? '1 minute ago' : `${mins} minutes ago`}. Your sessions are backed up and follow you to other devices.`;
  }
  return 'Waiting to sync.';
}

export function SideToggle({ side, onChange }: { side: Side; onChange: (side: Side) => void }) {
  return (
    <div className="seg" role="radiogroup" aria-label="Kicking foot">
      {(['right', 'left'] as const).map((s) => (
        <button key={s} role="radio" aria-checked={side === s} className={side === s ? 'active' : ''} onClick={() => onChange(s)}>
          {s === 'right' ? 'Right' : 'Left'}
        </button>
      ))}
    </div>
  );
}

export function ConfigScreen({
  config,
  onChange,
  onClear,
  sessionCount,
  email,
  sync,
  onSyncNow,
  pro,
  onOpenCoach,
  onDeactivatePro,
  onSignOut,
}: Props) {
  return (
    <>
      <header>
        <span className="eyebrow">Settings / Setup</span>
        <h1>
          Your
          <br />
          Settings
        </h1>
      </header>

      <div className="card">
        <span className="eyebrow accent-text">Player Pro</span>
        <p>
          {pro
            ? 'Active on this device. AI coach chat, custom drill schematics and saved drills are unlocked.'
            : 'Chat with the AI coach and turn the conversation into a drawn drill for $20 per month.'}
        </p>
        <button className="btn primary small" style={{ marginTop: 14 }} onClick={onOpenCoach}>
          {pro ? 'Open Coach' : 'See Pro'}
        </button>
        {pro && (
          <button className="link" style={{ display: 'block', marginTop: 12 }} onClick={onDeactivatePro}>
            Turn off preview access
          </button>
        )}
      </div>

      <div className="card">
        <span className="eyebrow accent-text">Kicking foot</span>
        <p>Which leg the analysis tracks as the striking leg. You can also switch it from the Train screen.</p>
        <div style={{ marginTop: 14 }}>
          <SideToggle side={config.kickingSide} onChange={(kickingSide) => onChange({ ...config, kickingSide })} />
        </div>
      </div>

      <div className="card">
        <span className="eyebrow accent-text">Weekly goal</span>
        <p>How many sessions you want to get in each week. Your progress shows on the Train screen.</p>
        <div className="seg seg-4" style={{ marginTop: 14 }} role="radiogroup" aria-label="Weekly goal">
          {[2, 3, 4, 5].map((n) => (
            <button
              key={n}
              role="radio"
              aria-checked={config.weeklyGoal === n}
              className={config.weeklyGoal === n ? 'active' : ''}
              onClick={() => onChange({ ...config, weeklyGoal: n })}
            >
              {n}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <span className="eyebrow accent-text">Spoken cues</span>
        <p>Hear the countdown and a short cue after each rep, so you don't have to look at the screen.</p>
        <div className="seg" style={{ marginTop: 14 }} role="radiogroup" aria-label="Spoken cues">
          {[true, false].map((on) => (
            <button
              key={String(on)}
              role="radio"
              aria-checked={config.voiceCues === on}
              className={config.voiceCues === on ? 'active' : ''}
              onClick={() => onChange({ ...config, voiceCues: on })}
            >
              {on ? 'On' : 'Off'}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <span className="eyebrow accent-text">Camera setup</span>
        <ul className="cues">
          <li>Prop the phone 2–3 m away at waist height.</li>
          <li>Film from the side so the striking leg is visible.</li>
          <li>Keep the full body in frame, head to feet.</li>
          <li>Use good light and avoid strong backlight.</li>
        </ul>
      </div>

      <div className="card">
        <span className="eyebrow accent-text">Data</span>
        <p>
          {sessionCount} {sessionCount === 1 ? 'session' : 'sessions'}
          {cloudEnabled ? ' in your account.' : ' stored on this device.'}
        </p>
        <button
          className="btn danger block"
          style={{ marginTop: 14 }}
          disabled={sessionCount === 0}
          onClick={() => {
            if (
              window.confirm(
                cloudEnabled
                  ? `Delete all ${sessionCount} sessions from your account, on every device? This can't be undone.`
                  : `Delete all ${sessionCount} saved sessions on this device? This can't be undone.`,
              )
            )
              onClear();
          }}
        >
          Clear history
        </button>
      </div>

      <div className="card">
        <span className="eyebrow accent-text">Account</span>
        <p>Signed in as {email}</p>
        {cloudEnabled ? (
          <>
            <p className={sync.state === 'error' ? 'sync-line bad' : 'sync-line'} aria-live="polite">
              {syncLine(sync)}
            </p>
            <button
              className="btn ghost block"
              style={{ marginTop: 14 }}
              disabled={sync.state === 'syncing'}
              onClick={onSyncNow}
            >
              Sync now
            </button>
          </>
        ) : (
          <p className="sync-line">This account and its sessions are saved on this device only.</p>
        )}
        <button className="btn ghost block" style={{ marginTop: 14 }} onClick={onSignOut}>
          Sign out
        </button>
      </div>
    </>
  );
}
