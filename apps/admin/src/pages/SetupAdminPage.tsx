// TEMPORARY: one-time first-admin screen. Delete this file and its route in App.tsx after your first sign-in.
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AuthLayout } from '../auth/AuthLayout';

const EMAIL = 'jessicaegbune1@gmail.com';

async function call(path: string, token: string, body?: unknown) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-setup-token': token },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  return { status: res.status, json };
}

export function SetupAdminPage() {
  const [token, setToken] = useState('');
  const [name, setName] = useState('Jessica');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  function explain(status: number, json: { error?: string; message?: string }): string {
    if (status === 404) return 'Setup is closed: SETUP_TOKEN is not set on this Worker (or is under 24 characters).';
    if (status === 403) return 'That setup token is not correct.';
    return json.message || json.error || `Request failed (${status}).`;
  }

  async function run(path: string, body: unknown, ok: string) {
    setBusy(true);
    setError('');
    setNote('');
    try {
      const { status, json } = await call(path, token.trim(), body);
      if (status >= 200 && status < 300) {
        setNote(ok);
        return true;
      }
      setError(explain(status, json));
    } catch {
      setError('Could not reach the server. Try again.');
    } finally {
      setBusy(false);
    }
    return false;
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    if (await run('/api/setup/bootstrap-admin', { name, password }, 'Super admin created.')) setDone(true);
  }

  return (
    <AuthLayout title="First-time setup" subtitle={`Creates the first super admin (${EMAIL}). Works only while no users exist.`}>
      {done ? (
        <div className="form">
          <p className="alert">Account created. Sign in, then turn on 2FA at Settings → Security.</p>
          <Link to="/login" className="btn btn-primary btn-block">Go to sign in</Link>
        </div>
      ) : (
        <form className="form" onSubmit={create}>
          <label className="field">
            <span>Setup token</span>
            <input className="text-input" type="password" autoComplete="off" required value={token} onChange={(e) => setToken(e.target.value)} />
          </label>
          <button type="button" className="btn btn-block" disabled={busy || !token} onClick={() => run('/api/setup/migrate', undefined, 'Auth tables are ready.')}>
            1. Prepare auth tables
          </button>
          <label className="field">
            <span>Name</span>
            <input className="text-input" required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field">
            <span>Password (12+ characters)</span>
            <input className="text-input" type="password" autoComplete="new-password" required minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error && <p className="alert alert-error" role="alert">{error}</p>}
          {note && <p className="alert">{note}</p>}
          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
            {busy ? 'Working…' : '2. Create super admin'}
          </button>
        </form>
      )}
    </AuthLayout>
  );
}

