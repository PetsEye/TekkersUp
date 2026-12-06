/** Pro plan: AI coach chat and custom drill schematics. */
export const PRO_PRICE_USD = 20;

export interface ProState {
  active: boolean;
  source: 'stripe' | 'preview';
  since: number;
}

const KEY = 'tekkersup.pro';

/** Set VITE_STRIPE_PAYMENT_LINK to the $20/month subscription Payment Link. */
export const stripeLink: string | null = import.meta.env.VITE_STRIPE_PAYMENT_LINK ?? null;

export function loadPro(): ProState | null {
  try {
    const state = JSON.parse(localStorage.getItem(KEY) ?? 'null') as ProState | null;
    return state?.active ? state : null;
  } catch {
    return null;
  }
}

export function isPro(): boolean {
  return loadPro() !== null;
}

export function activatePro(source: ProState['source'] = 'preview'): ProState {
  const state: ProState = { active: true, source, since: Date.now() };
  localStorage.setItem(KEY, JSON.stringify(state));
  window.dispatchEvent(new Event('tekkersup:pro'));
  return state;
}

export function deactivatePro(): void {
  localStorage.removeItem(KEY);
  window.dispatchEvent(new Event('tekkersup:pro'));
}
