/** Live camera-setup check shown before a set: is the whole body visible, side-on, and at a good distance? */
export interface Framing {
  body: boolean;
  sideOn: boolean;
  distance: 'ok' | 'close' | 'far';
}

interface Landmark {
  x: number;
  y: number;
  visibility?: number;
}

/** Shoulder width over torso length. Facing the camera this is about 0.6+; side-on it collapses toward 0. */
const SIDE_ON_MAX = 0.45;
/** Shoulder-to-ankle height as a share of the frame. */
const MIN_HEIGHT = 0.35;
const MAX_HEIGHT = 0.8;

export function checkFraming(lm: Landmark[] | undefined, aspect: number): Framing {
  const get = (i: number) => {
    const p = lm?.[i];
    return p && (p.visibility ?? 0) >= 0.5 ? { x: p.x * aspect, y: p.y } : null;
  };
  const [ls, rs, lh, rh, la, ra] = [11, 12, 23, 24, 27, 28].map(get);
  if (!ls || !rs || !lh || !rh || !la || !ra) return { body: false, sideOn: false, distance: 'ok' };

  const torso = Math.hypot((ls.x + rs.x) / 2 - (lh.x + rh.x) / 2, (ls.y + rs.y) / 2 - (lh.y + rh.y) / 2);
  const shoulders = Math.hypot(ls.x - rs.x, ls.y - rs.y);
  const height = Math.max(la.y, ra.y) - Math.min(ls.y, rs.y);
  return {
    body: true,
    sideOn: torso > 0 && shoulders / torso < SIDE_ON_MAX,
    distance: height > MAX_HEIGHT ? 'close' : height < MIN_HEIGHT ? 'far' : 'ok',
  };
}

export function framingReady(f: Framing): boolean {
  return f.body && f.sideOn && f.distance === 'ok';
}
