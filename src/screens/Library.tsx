import { useEffect, useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { DRILLS, getDrill } from '../lib/drills';
import { deleteCustomDrill, loadCustomDrills, type SavedDrill } from '../lib/customDrills';
import { DrillSchematic } from '../components/DrillSchematic';

export function LibraryScreen({ onStart }: { onStart: (drillId: string) => void }) {
  const [custom, setCustom] = useState<SavedDrill[]>(loadCustomDrills);

  useEffect(() => {
    const reload = () => setCustom(loadCustomDrills());
    window.addEventListener('tekkersup:drills', reload);
    return () => window.removeEventListener('tekkersup:drills', reload);
  }, []);

  return (
    <>
      <header>
        <span className="eyebrow">Library / Targets</span>
        <h1>
          Drill
          <br />
          Library
        </h1>
      </header>

      {custom.length > 0 && (
        <>
          <div className="section-head">
            <span>My drills</span>
            <span className="mono">{String(custom.length).padStart(2, '0')}</span>
          </div>

          {custom.map(({ id, blueprint }) => (
            <article className="card" key={id}>
              <span className="eyebrow accent-text">{blueprint.category || 'Custom drill'}</span>
              <h2>{blueprint.name}</h2>
              <p>{blueprint.objective}</p>

              <div style={{ marginTop: 14 }}>
                <DrillSchematic setup={blueprint.setup} />
              </div>

              <div className="design-meta mono">
                <span>{blueprint.players} players</span>
                <span>{blueprint.durationMin} min</span>
                <span>{blueprint.reps}</span>
              </div>

              <div className="tags">
                {blueprint.trackedDrillId && <span className="tag solid">Camera scored</span>}
                {blueprint.equipment.map((item) => (
                  <span className="tag" key={item}>
                    {item}
                  </span>
                ))}
              </div>

              {blueprint.steps.length > 0 && (
                <ol className="design-steps">
                  {blueprint.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              )}

              <div className="design-actions">
                {blueprint.trackedDrillId && (
                  <button className="btn primary small" onClick={() => onStart(blueprint.trackedDrillId)}>
                    <Camera size={14} /> Train with camera
                  </button>
                )}
                <button
                  className="btn ghost small"
                  onClick={() => {
                    if (window.confirm(`Delete ${blueprint.name}?`)) deleteCustomDrill(id);
                  }}
                >
                  <Trash2 size={14} /> Delete
                </button>
              </div>
              {blueprint.trackedDrillId && (
                <p className="hint">Camera scoring uses the closest catalog drill: {getDrill(blueprint.trackedDrillId).name}.</p>
              )}
            </article>
          ))}
        </>
      )}

      <div className="section-head">
        <span>Tracked drills</span>
        <span className="mono">{String(DRILLS.length).padStart(2, '0')}</span>
      </div>

      {DRILLS.map((drill) => (
        <article className="card" key={drill.id}>
          <span className="eyebrow accent-text">{drill.category}</span>
          <h2>{drill.name}</h2>
          <p>{drill.blurb}</p>

          <div className="section-head" style={{ marginTop: 16 }}>
            <span>Coaching cues</span>
          </div>
          <ul className="cues">
            {drill.cues.map((cue) => (
              <li key={cue}>{cue}</li>
            ))}
          </ul>

          <div className="section-head" style={{ marginTop: 16 }}>
            <span>Target ranges</span>
          </div>
          <table className="metric-table">
            <thead>
              <tr>
                <th>Metric</th>
                <th>Target</th>
              </tr>
            </thead>
            <tbody>
              {drill.metrics.map((m) => (
                <tr key={m.key}>
                  <td>{m.label}</td>
                  <td className="mono accent-text">
                    {m.min}–{m.max}
                    {m.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <button className="btn primary block" style={{ marginTop: 18 }} onClick={() => onStart(drill.id)}>
            Start {drill.name}
          </button>
        </article>
      ))}
    </>
  );
}
