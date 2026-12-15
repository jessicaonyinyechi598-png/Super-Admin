import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { AuthLayout } from '../auth/AuthLayout';
import { authClient, type AuthResult } from '../lib/auth-client';

type Stage = 'password' | 'totp' | 'backup';

export function Login() {
  const { data: session, isPending } = authClient.useSession();
  const location = useLocation();
  const rawFrom = (location.state as { from?: string } | null)?.from ?? '/';
  const from = rawFrom.startsWith('/') && !rawFrom.startsWith('//') ? rawFrom : '/';

  const [stage, setStage] = useState<Stage>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!isPending && session && stage === 'password') {
    const role = (session.user as typeof session.user & { role?: string }).role;
    return <Navigate to={from === '/' && role === 'vendor' ? '/vendor' : from} replace />;
  }

  const finish = async () => {
    const result = await authClient.getSession();
    const role = (result.data?.user as (typeof result.data.user & { role?: string }) | undefined)?.role;
    window.location.assign(from === '/' && role === 'vendor' ? '/vendor' : from);
  };

  async function onPassword(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = (await authClient.signIn.email({ email: email.trim(), password })) as AuthResult;
      if (res.error) setError(res.error.message || 'Sign-in failed. Check your email and password.');
      else if (res.data?.twoFactorRedirect) setStage('totp');
      else await finish();
    } catch {
      setError('Could not reach the server. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function onCode(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = (stage === 'totp'
        ? await authClient.twoFactor.verifyTotp({ code: code.replace(/\s/g, '') })
        : await authClient.twoFactor.verifyBackupCode({ code: code.trim() })) as AuthResult;
      if (res.error) setError(res.error.message || 'That code was not accepted.');
      else await finish();
    } catch {
      setError('Could not reach the server. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (stage === 'password') {
    return (
      <AuthLayout title="Sign in" subtitle="Sign in to your account">
        <form className="form" onSubmit={onPassword}>
          <label className="field">
            <span>Email</span>
            <input className="text-input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="field">
            <span>Password</span>
            <input className="text-input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error && <p className="alert alert-error" role="alert">{error}</p>}
          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          <Link to="/forgot-password" className="link center">Forgot your password?</Link>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Two-factor code"
      subtitle={stage === 'totp' ? 'Enter the 6-digit code from your authenticator app.' : 'Enter one of your backup codes. Each works once.'}
    >
      <form className="form" onSubmit={onCode}>
        <label className="field">
          <span>{stage === 'totp' ? 'Code' : 'Backup code'}</span>
          <input
            className="text-input code-input"
            inputMode={stage === 'totp' ? 'numeric' : 'text'}
            autoComplete="one-time-code"
            autoFocus
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
        {error && <p className="alert alert-error" role="alert">{error}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
          {busy ? 'Checking…' : 'Verify'}
        </button>
        <button
          type="button"
          className="link center linklike"
          onClick={() => {
            setCode('');
            setError('');
            setStage(stage === 'totp' ? 'backup' : 'totp');
          }}
        >
          {stage === 'totp' ? 'Use a backup code instead' : 'Use authenticator code instead'}
        </button>
      </form>
    </AuthLayout>
  );
}
