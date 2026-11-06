import type { RepResult } from './analyzer';
import type { Drill } from './drills';

/** Spoken cues so the player gets feedback while standing 2–3 m from the screen. */
export function speak(text: string, enabled: boolean): void {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const synth = window.speechSynthesis;
  synth.cancel(); // Never queue: an old cue arriving late is worse than none.
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1.1;
  synth.speak(u);
}

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
}

/** "Rep 3. 82." plus the first metric that missed its target on a weaker rep. */
export function repCue(rep: RepResult, drill: Drill): string {
  const base = `Rep ${rep.index}. ${rep.score}.`;
  if (rep.score >= 75) return `${base} Nice.`;
  const missed = drill.metrics.find((m) => rep.passed[m.key] === false);
  return missed ? `${base} Check ${missed.label.replace(/\s*\(.*\)/, '').toLowerCase()}.` : base;
}
