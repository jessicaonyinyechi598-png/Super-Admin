import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MIN_PASSWORD_LENGTH } from '@platform/shared';
import { AuthLayout } from '../auth/AuthLayout';
import { authClient, type AuthResult } from '../lib/auth-client';

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await authClient.requestPasswordReset({ email: email.trim(), redirectTo: `${window.location.origin}/reset-password` });
    } catch {
      /* same message either way, so the page never reveals whether an email exists */
    }
    setSent(true);
    setBusy(false);
  }

  return (
    <AuthLayout title="Reset password" subtitle="We will email you a link to choose a new one.">
      {sent ? (
        <p className="alert">If that email belongs to an administrator, a reset link has been sent. It can take a few minutes.</p>
      ) : (
        <form className="form" onSubmit={onSubmit}>
          <label className="field">
            <span>Email</span>
            <input className="text-input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
            {busy ? 'Sending…' : 'Send reset link'}
          </button>
        </form>
      )}
      <Link to="/login" className="link center">Back to sign in</Link>
    </AuthLayout>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const linkError = params.get('error');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (pw.length < MIN_PASSWORD_LENGTH) return setError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
    if (pw !== pw2) return setError('The two passwords do not match.');
    if (!token) return setError('This link is missing its token.');
    setBusy(true);
    try {
      const res = (await authClient.resetPassword({ newPassword: pw, token })) as AuthResult;
      if (res.error) setError(res.error.message || 'This link is invalid or has expired.');
      else setDone(true);
    } catch {
      setError('Could not reach the server. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (!token || linkError) {
    return (
      <AuthLayout title="Link not valid">
        <p className="alert alert-error">This reset link is invalid or has expired.</p>
        <Link to="/forgot-password" className="link center">Request a new link</Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Choose a new password">
      {done ? (
        <>
          <p className="alert">Password changed. You can sign in now.</p>
          <Link to="/login" className="btn btn-primary btn-block">Go to sign in</Link>
        </>
      ) : (
        <form className="form" onSubmit={onSubmit}>
          <label className="field">
            <span>New password</span>
            <input className="text-input" type="password" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} />
          </label>
          <label className="field">
            <span>Repeat new password</span>
            <input className="text-input" type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} />
          </label>
          {error && <p className="alert alert-error" role="alert">{error}</p>}
          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Change password'}
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
