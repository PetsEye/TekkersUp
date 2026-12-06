import { useEffect, useRef, useState } from 'react';
import { Bookmark, Camera, Check, Send, Sparkles } from 'lucide-react';
import { DrillSchematic } from '../components/DrillSchematic';
import { sendChat, type ChatMessage, type DrillBlueprint } from '../lib/chat';
import { loadCustomDrills, saveCustomDrill } from '../lib/customDrills';
import { PRO_PRICE_USD, stripeLink } from '../lib/pro';
import type { SessionRecord, Side } from '../lib/analyzer';

interface Props {
  pro: boolean;
  sessions: SessionRecord[];
  side: Side;
  weeklyGoal: number;
  onActivatePro: () => void;
  onStartDrill: (drillId: string) => void;
}

interface Message extends ChatMessage {
  drill?: DrillBlueprint | null;
}

const GREETING: Message = {
  role: 'assistant',
  content:
    'I am Coach. Ask me about your technique, or tell me what you want to work on and I will design a drill and draw the setup for you.',
};

const SUGGESTIONS = [
  'Design a 15 minute finishing drill for one player and a goal.',
  'How do I stop leaning back when I shoot for power?',
  'Make me a first touch drill in a tight space.',
  'Build a two player pressing game for the final third.',
];

const keyOf = (d: DrillBlueprint) => `${d.name}::${d.objective}`;
const CHAT_KEY = 'tekkersup.chat';

function loadChat(): Message[] {
  try {
    const saved = JSON.parse(sessionStorage.getItem(CHAT_KEY) ?? 'null') as Message[] | null;
    return Array.isArray(saved) && saved.length > 0 ? saved.slice(-40) : [GREETING];
  } catch {
    return [GREETING];
  }
}

function PriceCard({ onActivatePro }: { onActivatePro: () => void }) {
  return (
    <section className="paywall">
      <span className="eyebrow accent-text">
        <Sparkles size={12} /> Player Pro
      </span>
      <div className="price-row">
        <strong className="price">${PRO_PRICE_USD}</strong>
        <span className="mono price-unit">/ month</span>
      </div>
      <p className="paywall-lead">
        Chat with your AI coach about your numbers, then turn the conversation into a drill with a drawn setup you can
        take to the pitch.
      </p>

      <ul className="pro-list">
        <li>
          <Check size={16} /> Unlimited coach chat built on your session data
        </li>
        <li>
          <Check size={16} /> Custom drills drawn as a pitch schematic
        </li>
        <li>
          <Check size={16} /> Save drills to your library and train them with the camera
        </li>
        <li>
          <Check size={16} /> Cancel anytime
        </li>
      </ul>

      {stripeLink ? (
        <a className="btn primary block" href={stripeLink} target="_blank" rel="noreferrer">
          Subscribe for ${PRO_PRICE_USD} / month
        </a>
      ) : (
        <button className="btn primary block" onClick={onActivatePro}>
          Try Pro free
        </button>
      )}

      <p className="hint">
        {stripeLink
          ? 'Checkout opens in Stripe. Access is checked against your account once billing is connected.'
          : 'Billing is not connected in this build, so Pro unlocks on this device for preview. No card is charged.'}
      </p>
      {stripeLink && (
        <button className="link paywall-preview" onClick={onActivatePro}>
          Preview Pro without billing
        </button>
      )}
    </section>
  );
}

function DrillCard({
  drill,
  saved,
  onSave,
  onStart,
}: {
  drill: DrillBlueprint;
  saved: boolean;
  onSave: () => void;
  onStart: (drillId: string) => void;
}) {
  return (
    <article className="drill-design">
      <div className="drill-design-head">
        <span className="eyebrow accent-text">{drill.category || 'Custom drill'}</span>
        <h3>{drill.name}</h3>
        <p>{drill.objective}</p>
      </div>

      <DrillSchematic setup={drill.setup} />

      <div className="design-meta mono">
        <span>{drill.players} players</span>
        <span>{drill.durationMin} min</span>
        <span>{drill.reps}</span>
      </div>

      {drill.equipment.length > 0 && (
        <div className="tags">
          {drill.equipment.map((item) => (
            <span className="tag" key={item}>
              {item}
            </span>
          ))}
        </div>
      )}

      {drill.steps.length > 0 && (
        <>
          <div className="section-head">
            <span>How it runs</span>
          </div>
          <ol className="design-steps">
            {drill.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </>
      )}

      {drill.coachingPoints.length > 0 && (
        <>
          <div className="section-head">
            <span>Coaching points</span>
          </div>
          <ul className="cues">
            {drill.coachingPoints.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </>
      )}

      <div className="design-actions">
        <button className="btn ghost small" onClick={onSave} disabled={saved}>
          <Bookmark size={14} /> {saved ? 'Saved' : 'Save drill'}
        </button>
        {drill.trackedDrillId && (
          <button className="btn primary small" onClick={() => onStart(drill.trackedDrillId)}>
            <Camera size={14} /> Train with camera
          </button>
        )}
      </div>
    </article>
  );
}

export function CoachScreen({ pro, sessions, side, weeklyGoal, onActivatePro, onStartDrill }: Props) {
  const [messages, setMessages] = useState<Message[]>(loadChat);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(() => new Set(loadCustomDrills().map((d) => keyOf(d.blueprint))));
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, sending]);

  useEffect(() => {
    try {
      sessionStorage.setItem(CHAT_KEY, JSON.stringify(messages.slice(-40)));
    } catch {
      /* A full session store is not worth breaking a chat over. */
    }
  }, [messages]);

  if (!pro) {
    return (
      <>
        <header className="page-head">
          <span className="eyebrow">Coach / Pro</span>
          <h1>Coach</h1>
        </header>
        <PriceCard onActivatePro={onActivatePro} />
      </>
    );
  }

  const send = async (text: string) => {
    const content = text.trim();
    if (!content || sending) return;
    const next: Message[] = [...messages, { role: 'user', content }];
    setMessages(next);
    setInput('');
    setError('');
    setSending(true);
    try {
      const reply = await sendChat(
        next.map(({ role, content: c }) => ({ role, content: c })),
        sessions,
        side,
        weeklyGoal,
      );
      setMessages([...next, { role: 'assistant', content: reply.reply, drill: reply.drill }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Coach unavailable');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="coach-shell">
      <header className="page-head coach-head">
        <div>
          <span className="eyebrow">Coach / Pro</span>
          <h1>Coach</h1>
        </div>
        <button
          className="btn ghost small"
          onClick={() => {
            setMessages([GREETING]);
            setError('');
            sessionStorage.removeItem(CHAT_KEY);
          }}
        >
          New chat
        </button>
      </header>

      <div className="chat-log" aria-live="polite">
        {messages.map((m, i) => (
          <div className={`msg ${m.role}${m.drill ? ' wide' : ''}`} key={i}>
            <span className="msg-role">{m.role === 'user' ? 'You' : 'Coach'}</span>
            <p>{m.content}</p>
            {m.drill && (
              <DrillCard
                drill={m.drill}
                saved={saved.has(keyOf(m.drill))}
                onSave={() => {
                  saveCustomDrill(m.drill!);
                  setSaved((prev) => new Set(prev).add(keyOf(m.drill!)));
                }}
                onStart={onStartDrill}
              />
            )}
          </div>
        ))}

        {messages.length === 1 && (
          <div className="suggestions">
            {SUGGESTIONS.map((s) => (
              <button key={s} className="suggestion" onClick={() => void send(s)}>
                {s}
              </button>
            ))}
          </div>
        )}

        {sending && (
          <div className="msg assistant typing">
            <span className="msg-role">Coach</span>
            <span className="dot" />
            <span className="dot" />
            <span className="dot" />
          </div>
        )}
        <div ref={endRef} />
      </div>

      {error && <p className="auth-error">{error}</p>}

      <form
        className="chat-input"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <textarea
          rows={2}
          value={input}
          placeholder="Ask about your technique or describe a drill"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send(input);
            }
          }}
        />
        <button type="submit" className="btn primary" disabled={sending || !input.trim()} aria-label="Send">
          <Send size={18} />
        </button>
      </form>
    </div>
  );
}
