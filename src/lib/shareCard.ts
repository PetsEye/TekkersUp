/** Renders a result as a 1080×1350 image (4:5, the size social feeds favour) and shares or downloads it. */

export interface ShareCard {
  eyebrow: string;
  title: string;
  /** The big number. */
  score: string;
  scoreLabel: string;
  /** Up to three small stats under the score. */
  stats: { label: string; value: string }[];
  /** Highlight lines, e.g. personal bests. */
  badges: string[];
  footer: string;
}

const W = 1080;
const H = 1350;
const NEON = '#c6ff3d';
const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, size: number, font: (px: number) => string): number {
  let px = size;
  ctx.font = font(px);
  while (ctx.measureText(text).width > maxWidth && px > 40) {
    px -= 6;
    ctx.font = font(px);
  }
  return px;
}

export function renderShareCard(card: ShareCard): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const M = 80;

  ctx.fillStyle = '#0d0d0e';
  ctx.fillRect(0, 0, W, H);
  // Pitch-grid texture.
  ctx.strokeStyle = '#1c1c1f';
  ctx.lineWidth = 2;
  for (let x = M; x < W; x += 115) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = M; y < H; y += 115) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f2f2f2';
  ctx.font = `900 44px ${SANS}`;
  ctx.fillText('TEKKERSUP', M, 130);
  ctx.fillStyle = '#e9e9e9';
  ctx.fillRect(M, 160, W - M * 2, 4);

  ctx.fillStyle = '#8a8a8f';
  ctx.font = `italic 34px ${SANS}`;
  ctx.fillText(card.eyebrow, M, 250);

  ctx.fillStyle = NEON;
  const title = card.title.toUpperCase();
  const titlePx = fitText(ctx, title, W - M * 2, 120, (px) => `900 ${px}px ${SANS}`);
  ctx.fillText(title, M, 270 + titlePx);

  // Score block.
  const blockY = 470;
  ctx.fillStyle = NEON;
  ctx.fillRect(M, blockY, W - M * 2, 400);
  ctx.fillStyle = '#000';
  ctx.font = `italic 36px ${SANS}`;
  ctx.fillText(card.scoreLabel, M + 40, blockY + 70);
  const scorePx = fitText(ctx, card.score, W - M * 2 - 80, 300, (px) => `500 ${px}px ${MONO}`);
  ctx.fillText(card.score, M + 36, blockY + 350);

  // Stats row.
  const statsY = blockY + 400;
  const colW = (W - M * 2) / Math.max(card.stats.length, 1);
  ctx.strokeStyle = '#e9e9e9';
  ctx.lineWidth = 4;
  ctx.strokeRect(M, statsY, W - M * 2, 150);
  card.stats.forEach((s, i) => {
    const x = M + colW * i;
    if (i > 0) {
      ctx.fillStyle = '#3a3a3a';
      ctx.fillRect(x, statsY, 2, 150);
    }
    ctx.fillStyle = '#8a8a8f';
    ctx.font = `italic 28px ${SANS}`;
    ctx.fillText(s.label, x + 28, statsY + 52);
    ctx.fillStyle = '#f2f2f2';
    ctx.font = `500 54px ${MONO}`;
    ctx.fillText(s.value, x + 28, statsY + 118);
  });

  // Badges.
  let y = statsY + 230;
  ctx.font = `900 38px ${SANS}`;
  for (const badge of card.badges.slice(0, 3)) {
    ctx.fillStyle = NEON;
    ctx.fillText('→', M, y);
    ctx.fillStyle = '#f2f2f2';
    ctx.fillText(badge.toUpperCase(), M + 60, y);
    y += 58;
  }

  ctx.fillStyle = '#8a8a8f';
  ctx.font = `30px ${MONO}`;
  ctx.fillText(card.footer, M, H - 70);
  void scorePx;
  return canvas;
}

/** Shares through the system share sheet when it accepts images, otherwise downloads the PNG. */
export async function shareCard(card: ShareCard, filename: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const canvas = renderShareCard(card);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not create the image');
  const file = new File([blob], filename, { type: 'image/png' });

  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `${card.title}: ${card.score}` });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // Fall through to download.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}
