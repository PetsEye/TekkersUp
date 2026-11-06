import type { Config } from '../lib/storage';
import type { Side } from '../lib/analyzer';

interface Props {
  config: Config;
  onChange: (config: Config) => void;
  onClear: () => void;
  sessionCount: number;
  email: string;
  onSignOut: () => void;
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

export function ConfigScreen({ config, onChange, onClear, sessionCount, email, onSignOut }: Props) {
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
        <span className="eyebrow accent-text">Kicking foot</span>
        <p>Which leg the analysis tracks as the striking leg. You can also switch it from the Train screen.</p>
        <div style={{ marginTop: 14 }}>
          <SideToggle side={config.kickingSide} onChange={(kickingSide) => onChange({ ...config, kickingSide })} />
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
          {sessionCount} {sessionCount === 1 ? 'session' : 'sessions'} stored on this device.
        </p>
        <button
          className="btn danger block"
          style={{ marginTop: 14 }}
          disabled={sessionCount === 0}
          onClick={() => {
            if (window.confirm(`Delete all ${sessionCount} saved sessions on this device? This can't be undone.`)) onClear();
          }}
        >
          Clear history
        </button>
      </div>

      <div className="card">
        <span className="eyebrow accent-text">Account</span>
        <p>Signed in as {email}</p>
        <button className="btn ghost block" style={{ marginTop: 14 }} onClick={onSignOut}>
          Sign out
        </button>
      </div>
    </>
  );
}
