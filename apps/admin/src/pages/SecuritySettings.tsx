import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { MIN_PASSWORD_LENGTH } from '@platform/shared';
import { useAdmin } from '../auth/AuthContext';
import { authClient, type AuthResult } from '../lib/auth-client';

const msg = (r: AuthResult, fallback: string) => r.error?.message || fallback;

function secretFromUri(uri: string): string {
  try {
    return new URL(uri).searchParams.get('secret') ?? '';
  } catch {
    return '';
  }
}

function BackupCodes({ codes }: { codes: string[] }) {
  return (
    <div>
      <p className="hint">
        Save these backup codes somewhere safe, such as a password manager. Each works once if you lose your phone.
        They are shown only now.
      </p>
      <ul className="codes">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <button type="button" className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(codes.join('\n'))}>
        Copy codes
      </button>
    </div>
  );
}

function PasswordForm({ label, busy, error, onSubmit }: { label: string; busy: boolean; error: string; onSubmit: (pw: string) => void }) {
  const [pw, setPw] = useState('');
  return (
    <form
      className="form inline-form"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit(pw);
      }}
    >
      <label className="field">
        <span>Your current password</span>
        <input className="text-input" type="password" autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} />
      </label>
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Working…' : label}</button>
    </form>
  );
}

function TwoFactor() {
  const { admin } = useAdmin();
  const [mode, setMode] = useState<'idle' | 'password' | 'verify' | 'disable' | 'regen' | 'codes'>('idle');
  const [uri, setUri] = useState('');
  const [codes, setCodes] = useState<string[]>([]);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function start(pw: string) {
    setBusy(true);
    setError('');
    const r = (await authClient.twoFactor.enable({ password: pw })) as AuthResult;
    setBusy(false);
    if (r.error) return setError(msg(r, 'Could not start setup. Check your password.'));
    setUri(r.data?.totpURI ?? '');
    setCodes(r.data?.backupCodes ?? []);
    setMode('verify');
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const r = (await authClient.twoFactor.verifyTotp({ code: code.replace(/\s/g, '') })) as AuthResult;
    setBusy(false);
    if (r.error) return setError(msg(r, 'That code was not accepted. Check the time on your phone and try again.'));
    window.location.assign('/settings/security');
  }

  async function disable(pw: string) {
    setBusy(true);
    setError('');
    const r = (await authClient.twoFactor.disable({ password: pw })) as AuthResult;
    setBusy(false);
    if (r.error) return setError(msg(r, 'Could not turn off 2FA.'));
    window.location.assign('/settings/security');
  }

  async function regen(pw: string) {
    setBusy(true);
    setError('');
    const r = (await authClient.twoFactor.generateBackupCodes({ password: pw })) as AuthResult;
    setBusy(false);
    if (r.error) return setError(msg(r, 'Could not create new codes.'));
    setCodes(r.data?.backupCodes ?? []);
    setMode('codes');
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Two-factor authentication</h2>
        <span className={'badge' + (admin.twoFactorEnabled ? '' : ' badge-warn')}>{admin.twoFactorEnabled ? 'On' : 'Not set up'}</span>
      </div>

      {!admin.twoFactorEnabled && mode === 'idle' && (
        <>
          <p className="alert alert-warn">2FA is required before you can use the portal. You need an authenticator app such as Google Authenticator, Microsoft Authenticator or Authy.</p>
          <button className="btn btn-primary" onClick={() => setMode('password')}>Set up 2FA</button>
        </>
      )}
      {!admin.twoFactorEnabled && mode === 'password' && <PasswordForm label="Continue" busy={busy} error={error} onSubmit={start} />}
      {!admin.twoFactorEnabled && mode === 'verify' && (
        <div className="stack">
          <p>1. Scan this code with your authenticator app.</p>
          <div className="qr">{uri && <QRCodeSVG value={uri} size={176} marginSize={2} />}</div>
          {secretFromUri(uri) && (
            <p className="hint">Can’t scan? Enter this key by hand: <code>{secretFromUri(uri)}</code></p>
          )}
          <BackupCodes codes={codes} />
          <form className="form inline-form" onSubmit={verify}>
            <label className="field">
              <span>2. Enter the 6-digit code from the app</span>
              <input className="text-input code-input" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value)} />
            </label>
            {error && <p className="alert alert-error" role="alert">{error}</p>}
            <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Checking…' : 'Turn on 2FA'}</button>
          </form>
        </div>
      )}

      {admin.twoFactorEnabled && mode === 'idle' && (
        <div className="actions">
          <button className="btn" onClick={() => { setError(''); setMode('regen'); }}>New backup codes</button>
          <button className="btn" onClick={() => { setError(''); setMode('disable'); }}>Turn off 2FA</button>
        </div>
      )}
      {admin.twoFactorEnabled && mode === 'regen' && <PasswordForm label="Create new codes" busy={busy} error={error} onSubmit={regen} />}
      {admin.twoFactorEnabled && mode === 'codes' && <BackupCodes codes={codes} />}
      {admin.twoFactorEnabled && mode === 'disable' && (
        <>
          <p className="alert alert-warn">Without 2FA you will be asked to set it up again before you can use the portal.</p>
          <PasswordForm label="Turn off 2FA" busy={busy} error={error} onSubmit={disable} />
        </>
      )}
    </section>
  );
}

function ChangePassword() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setOk(false);
    if (next.length < MIN_PASSWORD_LENGTH) return setError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
    setBusy(true);
    const r = (await authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true })) as AuthResult;
    setBusy(false);
    if (r.error) return setError(msg(r, 'Could not change the password.'));
    setCurrent('');
    setNext('');
    setOk(true);
  }

  return (
    <section className="panel">
      <div className="panel-head"><h2>Password</h2></div>
      <form className="form inline-form" onSubmit={submit}>
        <label className="field">
          <span>Current password</span>
          <input className="text-input" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </label>
        <label className="field">
          <span>New password ({MIN_PASSWORD_LENGTH}+ characters)</span>
          <input className="text-input" type="password" autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)} />
        </label>
        {error && <p className="alert alert-error" role="alert">{error}</p>}
        {ok && <p className="alert">Password changed. Other devices were signed out.</p>}
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
      </form>
    </section>
  );
}

interface SessionRow {
  id: string;
  token: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  createdAt: string | Date;
}

function Sessions() {
  const { admin } = useAdmin();
  const [rows, setRows] = useState<SessionRow[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const r = (await authClient.listSessions()) as AuthResult;
    if (r.error) setError(msg(r, 'Could not load sessions.'));
    else setRows(r.data as SessionRow[]);
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Active sessions</h2>
        <button className="btn btn-sm" onClick={async () => { await authClient.revokeOtherSessions(); await load(); }}>
          Sign out other devices
        </button>
      </div>
      {error && <p className="alert alert-error">{error}</p>}
      {!rows ? <p className="muted">Loading…</p> : (
        <ul className="sessions">
          {rows.map((s) => (
            <li key={s.id}>
              <div>
                <strong>{s.userAgent ? s.userAgent.slice(0, 70) : 'Unknown device'}</strong>
                {s.token === admin.sessionToken && <span className="badge"> This device</span>}
                <div className="muted small">{s.ipAddress ?? 'IP unknown'} · signed in {new Date(s.createdAt).toLocaleString()}</div>
              </div>
              {s.token !== admin.sessionToken && (
                <button className="btn btn-sm" onClick={async () => { await authClient.revokeSession({ token: s.token }); await load(); }}>
                  Sign out
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function SecuritySettings() {
  return (
    <div className="stack">
      <TwoFactor />
      <ChangePassword />
      <Sessions />
    </div>
  );
}
