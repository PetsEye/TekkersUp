import { useState, type FormEvent } from 'react';
import { updatePassword } from '../lib/auth';

/** Shown after the player follows a password-reset link from their email. */
export function NewPasswordScreen({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 6) return setError('Password must be at least 6 characters.');
    if (password !== confirm) return setError('Passwords do not match.');
    setBusy(true);
    const problem = await updatePassword(password);
    setBusy(false);
    if (problem) setError(problem);
    else onDone();
  };

  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      <div className="brand">TEKKERSUP</div>
      <h2 className="auth-title">Set a new password</h2>
      <p className="auth-sub">Choose a new password for your account.</p>
      <input
        className="field"
        type="password"
        placeholder="New password"
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <input
        className="field"
        type="password"
        placeholder="Confirm new password"
        autoComplete="new-password"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
      />
      {error && <p className="auth-error">{error}</p>}
      <button className="btn primary block" type="submit" disabled={busy}>
        {busy ? 'Please wait…' : 'Save password'}
      </button>
    </form>
  );
}
