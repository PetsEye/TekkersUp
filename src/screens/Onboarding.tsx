import type { Side } from '../lib/analyzer';
import { SideToggle } from './Config';

interface Props {
  primaryLabel: string;
  onPrimary: () => void;
  onBack?: () => void;
  /** Shown right after registering so the first session tracks the right leg. */
  footPicker?: { side: Side; onChange: (side: Side) => void };
}

const STEPS: { title: string; body: string }[] = [
  {
    title: 'Set up',
    body: 'Prop your phone 2–3 m away at waist height, side-on, so your whole body is in frame.',
  },
  {
    title: 'Train',
    body: 'Pick a drill and tap Start. After a 3-second countdown, every strike counts as a rep. No buttons between reps.',
  },
  {
    title: 'Get your read',
    body: 'Each set gives you a score, how each angle compared to target, and plain pointers on what to fix next.',
  },
  {
    title: 'Track progress',
    body: 'Every set is saved to your log, so you can see your scores climb over time.',
  },
];

export function OnboardingScreen({ primaryLabel, onPrimary, onBack, footPicker }: Props) {
  return (
    <div className="onboard">
      {onBack && (
        <button type="button" className="btn ghost small back" onClick={onBack}>
          ← Back
        </button>
      )}
      <div className="brand">TEKKERSUP</div>
      <span className="eyebrow accent-text">How it works</span>
      <h1 className="onboard-title">
        Train smarter,
        <br />
        one rep at a time
      </h1>

      <ol className="steps">
        {STEPS.map((step, i) => (
          <li key={step.title}>
            <span className="step-num mono">{String(i + 1).padStart(2, '0')}</span>
            <div>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </div>
          </li>
        ))}
      </ol>

      {footPicker && (
        <section>
          <h3>Which is your kicking foot?</h3>
          <p>The app tracks this leg as the striking leg. You can change it any time.</p>
          <div style={{ marginTop: 12 }}>
            <SideToggle side={footPicker.side} onChange={footPicker.onChange} />
          </div>
        </section>
      )}

      <details className="fine-print">
        <summary>About your data</summary>
        <p>
          Video is analysed on your device and never uploaded. Sessions and your account are saved in this browser.
          When you use the AI coach, the numbers for your set and any messages you type are sent to the AI provider
          to write a reply. Measurements come from a single camera, so they're estimates. Treat pointers as coaching
          guidance, not a medical assessment.
        </p>
      </details>

      <button type="button" className="btn primary block onboard-cta" onClick={onPrimary}>
        {primaryLabel}
      </button>
    </div>
  );
}
