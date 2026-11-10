import { useState } from 'react';
import { DRILLS, getDrill } from '../lib/drills';
import type { SessionRecord, Side } from '../lib/analyzer';
import { SessionScreen } from './Session';
import { shareCard } from '../lib/shareCard';

export const BATTLE_SHOTS = 2;

type Phase = 'setup' | 'handoff-a' | 'a' | 'handoff-b' | 'b' | 'result';

interface Props {
  defaultName: string;
  side: Side;
  voice: boolean;
  onVoiceChange: (on: boolean) => void;
  onSave: (records: SessionRecord[]) => void;
  onExit: () => void;
}

export function BattleScreen({ defaultName, side, voice, onVoiceChange, onSave, onExit }: Props) {
  const [phase, setPhase] = useState<Phase>('setup');
  const [drillId, setDrillId] = useState(DRILLS[0].id);
  const [nameA, setNameA] = useState(defaultName);
  const [nameB, setNameB] = useState('');
  const [recA, setRecA] = useState<SessionRecord | null>(null);
  const [recB, setRecB] = useState<SessionRecord | null>(null);
  const drill = getDrill(drillId);
  const a = nameA.trim();
  const b = nameB.trim();

  const quit = () => {
    if (phase !== 'setup' && phase !== 'result' && !window.confirm('Quit the battle? Shots taken so far are not saved.')) return;
    onExit();
  };

  if (phase === 'setup') {
    const clash = a !== '' && a.toLowerCase() === b.toLowerCase();
    const ready = a !== '' && b !== '' && !clash;
    return (
      <>
        <div className="session-top">
          <button className="btn ghost small" onClick={onExit}>
            ← Back
          </button>
          <span className="eyebrow">Battle / {BATTLE_SHOTS} shots each</span>
        </div>
        <header className="page-head">
          <h1>
            Head
            <br />
            to head
          </h1>
        </header>
        <p className="hint">
          Two players take turns on the same phone. Each shoots {BATTLE_SHOTS} times, and the app ranks technique by
          average rep score.
        </p>

        <div className="section-head">
          <span>Drill</span>
        </div>
        <div className="drill-picker">
          {DRILLS.map((d) => (
            <button key={d.id} className={`pick${d.id === drillId ? ' active' : ''}`} onClick={() => setDrillId(d.id)}>
              {d.name}
            </button>
          ))}
        </div>

        <div className="section-head">
          <span>Players</span>
        </div>
        <form
          className="stack"
          style={{ marginTop: 12 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) setPhase('handoff-a');
          }}
        >
          <input className="field" placeholder="Player 1" value={nameA} onChange={(e) => setNameA(e.target.value)} />
          <input
            className="field"
            placeholder="Player 2"
            value={nameB}
            autoFocus={!!a}
            onChange={(e) => setNameB(e.target.value)}
          />
          {clash && <p className="auth-error">Players need different names.</p>}
          <button className="btn primary block" type="submit" disabled={!ready} style={{ marginTop: 6 }}>
            Start battle
          </button>
        </form>
      </>
    );
  }

  if (phase === 'handoff-a' || phase === 'handoff-b') {
    const first = phase === 'handoff-a';
    const shooter = first ? a : b;
    return (
      <div className="handoff">
        <span className="eyebrow accent-text">Shooter {first ? 1 : 2} of 2</span>
        <h1>{shooter}</h1>
        <p className="lead">
          {first
            ? `${shooter}, you're up first. Take ${BATTLE_SHOTS} ${drill.name.toLowerCase()} shots.`
            : `Nice. ${a} is done. Hand the phone to ${shooter} for ${BATTLE_SHOTS} shots.`}
        </p>
        <p className="hint">The set stops by itself after {BATTLE_SHOTS} shots.</p>
        <div className="controls stack">
          <button className="btn primary block" onClick={() => setPhase(first ? 'a' : 'b')}>
            {shooter} is ready
          </button>
          <button className="btn ghost block" onClick={quit}>
            Quit battle
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'a' || phase === 'b') {
    const shooter = phase === 'a' ? a : b;
    return (
      <>
        <div className="battle-banner">
          <span className="eyebrow">Shooter {phase === 'a' ? 1 : 2} of 2</span>
          <strong>
            {shooter} takes {BATTLE_SHOTS} shots
          </strong>
        </div>
        <SessionScreen
          key={phase}
          drill={drill}
          side={side}
          playerName={shooter}
          shotTarget={BATTLE_SHOTS}
          voice={voice}
          onVoiceChange={onVoiceChange}
          onExit={quit}
          onFinish={(rec) => {
            if (phase === 'a') {
              setRecA(rec);
              setPhase('handoff-b');
            } else {
              setRecB(rec);
              if (recA) onSave([recA, rec]);
              setPhase('result');
            }
          }}
        />
      </>
    );
  }

  if (!recA || !recB) return null;
  const winner = recA.score === recB.score ? null : recA.score > recB.score ? a : b;
  const rows = [
    { name: a, rec: recA },
    { name: b, rec: recB },
  ];

  return (
    <>
      <header className="page-head">
        <span className="eyebrow">Result / {drill.name}</span>
        <h1>{winner ? `${winner} wins` : 'Draw'}</h1>
        <p className="lead">
          {winner
            ? `${winner} has the better technique over ${BATTLE_SHOTS} shots.`
            : 'Both players scored the same. Neither technique edged out the other.'}
        </p>
      </header>

      <div className="battle-grid">
        {rows.map(({ name, rec }) => (
          <div className={`battle-card${winner === name ? ' win' : ''}`} key={name}>
            <span className="eyebrow">{name}</span>
            <strong className="mono battle-score">{rec.score}</strong>
            <span className="mono battle-meta">
              {rec.reps.length} of {BATTLE_SHOTS} shots scored
            </span>
            <ul className="cues">
              {rec.pointers.slice(0, 2).map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="hint">Both results are saved to your log.</p>

      <div className="controls stack">
        <button
          className="btn primary block"
          onClick={() => {
            setRecA(null);
            setRecB(null);
            setPhase('handoff-a');
          }}
        >
          Rematch
        </button>
        <button
          className="btn ghost block"
          onClick={() =>
            void shareCard(
              {
                eyebrow: `Battle / ${drill.name}`,
                title: winner ? `${winner} wins` : 'Draw',
                score: `${recA.score}–${recB.score}`,
                scoreLabel: `${a} vs ${b}`,
                stats: rows.map(({ name, rec }) => ({ label: name, value: String(rec.score) })),
                badges: [],
                footer: new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }),
              },
              'tekkersup-battle.png',
            ).catch(() => undefined)
          }
        >
          Share result
        </button>
        <button className="btn ghost block" onClick={() => setPhase('setup')}>
          Change players or drill
        </button>
        <button className="btn ghost block" onClick={onExit}>
          Done
        </button>
      </div>
    </>
  );
}
