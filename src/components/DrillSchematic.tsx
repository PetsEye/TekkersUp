import type { Schematic } from '../lib/chat';

const W = 900;
const H = 580;
const PAD = 32;

const NEON = '#c6ff3d';
const LINE = 'rgba(198,255,61,0.22)';
const PANEL = '#0b1205';

/** Draws a drill from normalized coordinates. The model never supplies SVG or HTML, only typed data. */
export function DrillSchematic({ setup }: { setup: Schematic }) {
  const x = (n: number) => PAD + Math.min(1, Math.max(0, n)) * (W - PAD * 2);
  const y = (n: number) => PAD + Math.min(1, Math.max(0, n)) * (H - PAD * 2);
  const goalH = 100;
  const centerY = H / 2;

  return (
    <svg className="schematic" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Drill schematic">
      <defs>
        <marker id="arrow-neon" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill={NEON} />
        </marker>
        <marker id="arrow-white" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#ffffff" />
        </marker>
      </defs>

      <rect width={W} height={H} fill={PANEL} />
      <rect x={PAD} y={PAD} width={W - PAD * 2} height={H - PAD * 2} fill="none" stroke={LINE} strokeWidth="3" />

      {setup.view === 'full' && <line x1={W / 2} y1={PAD} x2={W / 2} y2={H - PAD} stroke={LINE} strokeWidth="3" />}
      {setup.view === 'full' && <circle cx={W / 2} cy={centerY} r="64" fill="none" stroke={LINE} strokeWidth="3" />}
      {setup.view === 'half' && (
        <>
          <line x1={W - PAD - 150} y1={PAD} x2={W - PAD - 150} y2={H - PAD} stroke={LINE} strokeWidth="3" strokeDasharray="10 8" />
          <rect x={W - PAD - 150} y={centerY - 150} width={150} height={300} fill="none" stroke={LINE} strokeWidth="2" />
        </>
      )}

      {(setup.goals === 'one' || setup.goals === 'two') && (
        <rect x={W - PAD} y={centerY - goalH / 2} width="22" height={goalH} fill={NEON} />
      )}
      {setup.goals === 'two' && (
        <rect x={PAD - 22} y={centerY - goalH / 2} width="22" height={goalH} fill={NEON} />
      )}

      {setup.zones.map((z, i) => (
        <g key={`z${i}`}>
          <rect
            x={x(Math.min(z.x, z.x + z.w))}
            y={y(Math.min(z.y, z.y + z.h))}
            width={Math.abs(x(z.x + z.w) - x(z.x))}
            height={Math.abs(y(z.y + z.h) - y(z.y))}
            fill="rgba(198,255,61,0.10)"
            stroke={NEON}
            strokeWidth="2"
            strokeDasharray="8 6"
          />
          {z.label && (
            <text x={x(Math.min(z.x, z.x + z.w)) + 8} y={y(Math.min(z.y, z.y + z.h)) + 18} fill={NEON} fontSize="20" fontFamily="ui-monospace, monospace">
              {z.label}
            </text>
          )}
        </g>
      ))}

      {setup.arrows.map((a, i) => {
        const d = a.points.map((p, j) => `${j === 0 ? 'M' : 'L'} ${x(p.x)} ${y(p.y)}`).join(' ');
        const shot = a.style === 'shot';
        const pass = a.style === 'pass';
        const stroke = shot ? NEON : pass ? '#ffffff' : NEON;
        return (
          <g key={`a${i}`}>
            <path
              d={d}
              fill="none"
              stroke={stroke}
              strokeWidth={shot ? 6 : 4}
              strokeDasharray={pass ? '10 8' : a.style === 'dribble' ? '3 7' : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
              markerEnd={pass ? 'url(#arrow-white)' : 'url(#arrow-neon)'}
              opacity={a.style === 'run' ? 0.85 : 1}
            />
            {a.label &&
              (() => {
                const end = a.points[a.points.length - 1];
                const rightEdge = x(end.x) > W - 130;
                return (
                  <text
                    x={x(end.x) + (rightEdge ? -10 : 10)}
                    y={y(end.y) - 10}
                    textAnchor={rightEdge ? 'end' : 'start'}
                    fill={stroke}
                    fontSize="18"
                    fontFamily="ui-monospace, monospace"
                  >
                    {a.label}
                  </text>
                );
              })()}
          </g>
        );
      })}

      {setup.cones.map((c, i) => (
        <polygon
          key={`c${i}`}
          points={`${x(c.x)},${y(c.y) - 11} ${x(c.x) - 10},${y(c.y) + 8} ${x(c.x) + 10},${y(c.y) + 8}`}
          fill="#f2f2f2"
          opacity="0.85"
        />
      ))}

      {setup.players.map((p, i) => {
        const fill = p.team === 'a' ? NEON : '#141414';
        const stroke = p.team === 'a' ? NEON : '#ffffff';
        const text = p.team === 'a' ? '#000000' : '#ffffff';
        return (
          <g key={`p${i}`}>
            <circle cx={x(p.x)} cy={y(p.y)} r="26" fill={fill} stroke={stroke} strokeWidth="2.5" />
            <text
              x={x(p.x)}
              y={y(p.y) + 6}
              textAnchor="middle"
              fill={text}
              fontSize="20"
              fontWeight="700"
              fontFamily="ui-monospace, monospace"
            >
              {p.label}
            </text>
          </g>
        );
      })}

      {setup.balls.map((b, i) => (
        <g key={`b${i}`}>
          <circle cx={x(b.x)} cy={y(b.y)} r="12" fill="#ffffff" />
          <circle cx={x(b.x)} cy={y(b.y)} r="4" fill="#0b1205" />
        </g>
      ))}

      {setup.labels.map((l, i) => (
        <text key={`l${i}`} x={x(l.x)} y={y(l.y)} fill="rgba(242,242,242,0.85)" fontSize="20" fontFamily="ui-monospace, monospace">
          {l.text}
        </text>
      ))}
    </svg>
  );
}
