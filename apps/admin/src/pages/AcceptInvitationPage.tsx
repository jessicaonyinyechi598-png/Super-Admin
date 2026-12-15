import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { MIN_PASSWORD_LENGTH } from '@platform/shared';
import { AuthLayout } from '../auth/AuthLayout';

interface InvitationInfo { email: string; business_name: string | null; owner_name: string | null; expires_at: string }

const MESSAGES: Record<string, string> = {
  invitation_invalid_or_expired: 'This invitation link is invalid, has expired, was revoked, or has already been used. Ask the platform team for a new one.',
  invitation_already_used: 'This invitation has already been used. Try signing in instead.',
  account_already_exists_contact_support: 'An account with this email already exists. Try signing in, or contact support.',
  vendor_already_has_owner: 'This business already has an owner account. Try signing in, or contact support.',
  invalid_invitation: 'This invitation link is not valid.',
};

/**
 * Public page opened from the invitation email. The token travels in the URL fragment
 * (#token=…) so it is never sent to the server in a page request or recorded in access logs.
 */
export function AcceptInvitationPage() {
  const [token] = useState(() => new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token') ?? '');
  const [info, setInfo] = useState<InvitationInfo | null>(null);
  const [loading, setLoading] = useState(Boolean(token));
  const [fatal, setFatal] = useState(token ? '' : MESSAGES.invalid_invitation);
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) return;
    let live = true;
    fetch('/api/vendor-onboarding/invitations/validate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
    }).then(async (r) => {
      const payload = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(MESSAGES[payload.error] ?? 'This invitation could not be verified.');
      if (live) { setInfo(payload.invitation as InvitationInfo); setName((payload.invitation as InvitationInfo).owner_name ?? ''); }
    }).catch((e) => live && setFatal(e instanceof Error ? e.message : 'Could not reach the server. Try again.'))
      .finally(() => live && setLoading(false));
    // Keep the token out of browser history once it has been read into memory.
    window.history.replaceState(null, '', window.location.pathname);
    return () => { live = false; };
  }, [token]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (pw.length < MIN_PASSWORD_LENGTH) return setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    if (pw !== pw2) return setError('The two passwords do not match.');
    setBusy(true);
    try {
      const r = await fetch('/api/vendor-onboarding/invitations/accept', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, name: name.trim(), password: pw }),
      });
      const payload = await r.json().catch(() => ({}));
      if (!r.ok) setError(payload.message || MESSAGES[payload.error] || 'Could not activate the account. Try again.');
      else setDone(true);
    } catch {
      setError('Could not reach the server. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <AuthLayout title="Checking invitation…"><p className="muted">One moment.</p></AuthLayout>;
  if (fatal || !info) {
    return (
      <AuthLayout title="Invitation not valid">
        <p className="alert alert-error" role="alert">{fatal || MESSAGES.invalid_invitation}</p>
        <Link to="/login" className="link center">Go to sign in</Link>
      </AuthLayout>
    );
  }
  if (done) {
    return (
      <AuthLayout title="Account activated" subtitle={info.business_name ? `Welcome to your ${info.business_name} Vendor Portal.` : 'Welcome to your Vendor Portal.'}>
        <p className="alert">Your account is ready. Sign in with {info.email} and the password you just chose.</p>
        <Link to="/login" className="btn btn-primary btn-block">Go to sign in</Link>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title="Activate your account" subtitle={info.business_name ? `Vendor Portal for ${info.business_name}` : 'Vendor Portal'}>
      <form className="form" onSubmit={onSubmit}>
        <label className="field"><span>Email</span><input className="text-input" type="email" value={info.email} readOnly disabled /></label>
        <label className="field"><span>Your name</span><input className="text-input" required maxLength={160} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span>Choose a password</span><input className="text-input" type="password" required autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        <label className="field"><span>Repeat password</span><input className="text-input" type="password" required autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
        <p className="muted">At least {MIN_PASSWORD_LENGTH} characters. This invitation can only be used once.</p>
        {error && <p className="alert alert-error" role="alert">{error}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'Activating…' : 'Activate account'}</button>
      </form>
    </AuthLayout>
  );
}
