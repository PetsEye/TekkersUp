import { cloudEnabled, supabase } from './supabase';

/**
 * Accounts. With Supabase configured these are real cloud accounts; otherwise they are on-device accounts
 * stored in localStorage (hashes never leave the browser), which is how the app started out.
 */

const USERS_KEY = 'tekkersup.users';
const SESSION_KEY = 'tekkersup.session';

export type AuthResult =
  | { ok: true; email: string }
  | { ok: false; error: string }
  /** Cloud sign-up worked but the address must be confirmed from the email before logging in. */
  | { ok: false; confirmEmail: true };

interface Account {
  email: string;
  passwordHash: string;
}

async function hashPassword(password: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function loadAccounts(): Account[] {
  try {
    return JSON.parse(localStorage.getItem(USERS_KEY) ?? '[]') as Account[];
  } catch {
    return [];
  }
}

/** The signed-in email, cached locally so the app opens straight to the right screen. */
export function currentUser(): string | null {
  return localStorage.getItem(SESSION_KEY);
}

function remember(email: string | null): void {
  if (email) localStorage.setItem(SESSION_KEY, email);
  else localStorage.removeItem(SESSION_KEY);
}

/** Plain-language versions of the errors players actually hit. */
function friendly(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'Email or password is incorrect.';
  if (/already registered|already exists/i.test(message)) return 'An account with this email already exists.';
  if (/email not confirmed/i.test(message)) return 'Confirm your email first: check your inbox for the link.';
  if (/rate limit|too many/i.test(message)) return 'Too many attempts. Wait a minute and try again.';
  if (/failed to fetch|network/i.test(message)) return "Can't reach the server. Check your connection.";
  return message;
}

export async function register(email: string, password: string): Promise<AuthResult> {
  const normalized = email.trim().toLowerCase();

  if (supabase) {
    const { data, error } = await supabase.auth.signUp({ email: normalized, password });
    if (error) return { ok: false, error: friendly(error.message) };
    // Supabase hides whether an address is taken: an existing user comes back with no identities.
    if (data.user && data.user.identities?.length === 0) {
      return { ok: false, error: 'An account with this email already exists.' };
    }
    if (!data.session) return { ok: false, confirmEmail: true };
    remember(normalized);
    return { ok: true, email: normalized };
  }

  if (loadAccounts().some((a) => a.email === normalized)) {
    return { ok: false, error: 'An account with this email already exists.' };
  }
  const passwordHash = await hashPassword(password);
  localStorage.setItem(USERS_KEY, JSON.stringify([...loadAccounts(), { email: normalized, passwordHash }]));
  remember(normalized);
  return { ok: true, email: normalized };
}

export async function login(email: string, password: string): Promise<AuthResult> {
  const normalized = email.trim().toLowerCase();

  if (supabase) {
    const { error } = await supabase.auth.signInWithPassword({ email: normalized, password });
    if (error) return { ok: false, error: friendly(error.message) };
    remember(normalized);
    return { ok: true, email: normalized };
  }

  const account = loadAccounts().find((a) => a.email === normalized);
  if (!account || account.passwordHash !== (await hashPassword(password))) {
    return { ok: false, error: 'Email or password is incorrect.' };
  }
  remember(normalized);
  return { ok: true, email: normalized };
}

export async function signOut(): Promise<void> {
  remember(null);
  if (supabase) await supabase.auth.signOut().catch(() => undefined);
}

/** Emails a password-reset link. Cloud accounts only. Returns an error message, or null on success. */
export async function sendPasswordReset(email: string): Promise<string | null> {
  if (!supabase) return 'Password reset needs cloud accounts, which are not set up on this build.';
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: window.location.origin,
  });
  return error ? friendly(error.message) : null;
}

/** Sets a new password for the signed-in user (used after following a reset link). */
export async function updatePassword(password: string): Promise<string | null> {
  if (!supabase) return 'Not available on this build.';
  const { error } = await supabase.auth.updateUser({ password });
  return error ? friendly(error.message) : null;
}

/**
 * Keeps the app in step with the cloud session: token refresh, sign-out in another tab, an expired session,
 * or arriving from a password-reset link. No-op in on-device mode.
 */
export function onCloudAuthChange(
  handler: (state: { email: string | null; userId: string | null; recovery: boolean }) => void,
): () => void {
  if (!supabase) return () => undefined;
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    const email = session?.user.email ?? null;
    remember(email);
    handler({ email, userId: session?.user.id ?? null, recovery: event === 'PASSWORD_RECOVERY' });
  });
  return () => data.subscription.unsubscribe();
}

export { cloudEnabled };
