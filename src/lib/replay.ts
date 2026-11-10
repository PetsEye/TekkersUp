import type { RepResult } from './analyzer';

/**
 * Rep replays are stored as skeleton frames, not video: 12 joints per frame, flattened to
 * [x0, y0, x1, y1, ...] in analysis space (y in 0..1, x scaled by the camera aspect). -1 marks a hidden joint.
 */
export const REPLAY_JOINTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
export const REPLAY_BONES: [number, number][] = [
  [11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28],
  [11, 13], [13, 15], [12, 14], [14, 16],
];
export const REPLAY_FRAME_MS = 66;
/** Frames kept before the strike is detected (~1.6 s) and how long to keep recording after it. */
export const REPLAY_PRE_FRAMES = 24;
export const REPLAY_POST_MS = 600;

interface Landmark {
  x: number;
  y: number;
  visibility?: number;
}

export function poseFrame(lm: Landmark[], aspect: number): number[] {
  const out: number[] = [];
  for (const j of REPLAY_JOINTS) {
    const p = lm[j];
    if (!p || (p.visibility ?? 0) < 0.5) out.push(-1, -1);
    else out.push(Math.round(p.x * aspect * 1000) / 1000, Math.round(p.y * 1000) / 1000);
  }
  return out;
}

/** Keeps replay frames only for the best and the weakest rep, so a saved session stays small. */
export function keepKeyReplays(reps: RepResult[]): RepResult[] {
  const withFrames = reps.filter((r) => r.frames && r.frames.length > 4);
  if (withFrames.length === 0) return reps.map(({ frames: _drop, ...r }) => r);
  const best = withFrames.reduce((a, b) => (b.score > a.score ? b : a));
  const worst = withFrames.reduce((a, b) => (b.score < a.score ? b : a));
  return reps.map((r) => {
    if (r.index === best.index || r.index === worst.index) return r;
    const { frames: _drop, ...rest } = r;
    return rest;
  });
}

/** The best and weakest reps that have a replay. `worst` is null when there is only one, or they tie. */
export function keyReplays(reps: RepResult[]): { best: RepResult; worst: RepResult | null } | null {
  const withFrames = reps.filter((r) => r.frames && r.frames.length > 4);
  if (withFrames.length === 0) return null;
  const best = withFrames.reduce((a, b) => (b.score > a.score ? b : a));
  const worst = withFrames.reduce((a, b) => (b.score < a.score ? b : a));
  return { best, worst: worst.index === best.index ? null : worst };
}
