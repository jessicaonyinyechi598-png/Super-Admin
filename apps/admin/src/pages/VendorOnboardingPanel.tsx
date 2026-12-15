import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ApiError,
  createVendorInvitation,
  getOnboarding,
  listVendorInvitations,
  revokeVendorInvitation,
  setStorefrontStatus,
  type OnboardingDetail,
  type VendorInvitationItem,
} from '../lib/api';

interface Props {
  vendorId: string;
  vendorEmail: string;
  whatsapp: string | null;
  businessName: string | null;
  archived: boolean;
  canInvite: boolean;
  canGoLive: boolean;
  /** Called after anything that may change the vendor (e.g. storefront status). */
  onChanged?: () => void;
}

const fmt = (v: string | null) => (v ? new Date(v).toLocaleString() : '—');
const errText = (e: unknown, fallback: string) => {
  if (e instanceof ApiError) {
    const map: Record<string, string> = {
      vendor_already_has_owner: 'This vendor already has an owner account.',
      account_already_exists_contact_support: 'An account with that email already exists.',
      storefront_not_ready: 'The storefront is not ready to go live yet.',
      invalid_email: 'Enter a valid email address.',
    };
    return map[e.code] ?? e.message ?? fallback;
  }
  return fallback;
};

export function VendorOnboardingPanel({ vendorId, vendorEmail, whatsapp, businessName, archived, canInvite, canGoLive, onChanged }: Props) {
  const [data, setData] = useState<OnboardingDetail | null>(null);
  const [invites, setInvites] = useState<VendorInvitationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [blockers, setBlockers] = useState<string[]>([]);
  const [inviteEmail, setInviteEmail] = useState(vendorEmail);
  const [link, setLink] = useState<{ url: string; emailed: boolean; email: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [o, i] = await Promise.all([getOnboarding(vendorId), listVendorInvitations(vendorId)]);
      setData(o);
      setInvites(i);
    } catch (e) {
      setError(errText(e, 'Could not load onboarding status.'));
    } finally {
      setLoading(false);
    }
  }, [vendorId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setInviteEmail(vendorEmail); }, [vendorEmail]);

  async function sendInvite(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(''); setNotice(''); setLink(null);
    try {
      const r = await createVendorInvitation(vendorId, inviteEmail.trim());
      setLink({ url: r.accept_url, emailed: r.invitation.email_delivered, email: r.invitation.email });
      setNotice(r.invitation.email_delivered
        ? `Invitation emailed to ${r.invitation.email}.`
        : 'Email could not be delivered from this environment. Copy the link below and send it to the vendor yourself.');
      await load();
    } catch (err) {
      setError(errText(err, 'Could not create the invitation.'));
    } finally { setBusy(false); }
  }

  async function revoke(id: string) {
    if (!window.confirm('Revoke this invitation? The link will stop working immediately.')) return;
    setBusy(true); setError(''); setNotice('');
    try { await revokeVendorInvitation(id); setLink(null); await load(); }
    catch (err) { setError(errText(err, 'Could not revoke the invitation.')); }
    finally { setBusy(false); }
  }

  async function changeStorefront(status: 'active' | 'draft') {
    setBusy(true); setError(''); setNotice(''); setBlockers([]);
    try {
      const r = await setStorefrontStatus(vendorId, status);
      setNotice(status === 'active' ? `Storefront is live at ${window.location.origin}${r.storefront.public_path}` : 'Storefront taken offline.');
      await load();
      onChanged?.();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'storefront_not_ready') {
        // The API lists exactly what is missing; show that rather than a generic error.
        const list = err.details?.blockers;
        setBlockers(Array.isArray(list) ? list.map(String) : []);
      }
      setError(errText(err, 'Could not change the storefront status.'));
    } finally { setBusy(false); }
  }

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setNotice('Link copied.'); }
    catch { setNotice('Copy failed. Select the link and copy it manually.'); }
  };

  if (loading && !data) return <div className="panel"><p className="muted">Loading onboarding status…</p></div>;
  const hasOwner = data?.steps.find((s) => s.key === 'account_activated')?.complete ?? false;
  const wa = (whatsapp ?? '').replace(/\D/g, '');
  const pct = data ? Math.round((data.steps_complete / data.steps_total) * 100) : 0;
  const live = data?.storefront_status === 'active';

  return (
    <>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {blockers.length > 0 && <div className="alert alert-warn"><strong>Before going live:</strong><ul>{blockers.map((b) => <li key={b}>{b}</li>)}</ul></div>}
      {notice && <div className="notice">{notice}</div>}

      <div className="panel">
        <div className="panel-head">
          <h2>Onboarding checklist</h2>
          <span className={`pill ${data?.ready_for_handover ? 'pill-ok' : ''}`}>
            {data?.ready_for_handover ? 'Ready for handover' : `${data?.steps_complete ?? 0} of ${data?.steps_total ?? 8} complete`}
          </span>
        </div>
        <div className="progress" aria-label={`${pct}% complete`}><span style={{ width: `${pct}%` }} /></div>
        <p className="muted" style={{ margin: '8px 0 12px' }}>Each step turns green only when the system has evidence it happened.</p>
        <ul className="status-list">
          {data?.steps.map((s) => (
            <li key={s.key}>
              <span aria-hidden="true">{s.complete ? '✅' : '⬜'}</span>{' '}
              <strong>{s.label}</strong>
              <div className="muted">{s.evidence}</div>
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-sm" onClick={() => void load()} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button>
      </div>

      <div className="panel">
        <div className="panel-head"><h2>Vendor account invitation</h2></div>
        {hasOwner ? (
          <p className="muted">The owner account is active. To give a different person access, contact support: only one owner invitation is allowed per business.</p>
        ) : !canInvite || archived ? (
          <p className="muted">{archived ? 'Restore this vendor before inviting them.' : 'You do not have permission to invite vendors.'}</p>
        ) : (
          <form className="form" onSubmit={sendInvite}>
            <label className="field">
              <span>Owner email</span>
              <input className="text-input" type="email" required value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} />
            </label>
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? 'Working…' : invites.some((i) => i.status === 'pending') ? 'Resend (replaces previous link)' : 'Send invitation'}
            </button>
            <p className="muted">The link expires in 7 days and works once. Sending a new one revokes any earlier unused link.</p>
          </form>
        )}
        {link && (
          <div className="alert" style={{ marginTop: 12 }}>
            <strong>{link.emailed ? 'Email sent.' : 'Email not delivered.'}</strong> Activation link (shown only now):
            <input className="text-input" readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} style={{ marginTop: 8 }} />
            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-sm" onClick={() => void copy(link.url)}>Copy link</button>
              {wa.length >= 8 && (
                <a className="btn btn-sm" target="_blank" rel="noreferrer"
                  href={`https://wa.me/${wa}?text=${encodeURIComponent(`Hello! Activate your ${businessName ?? 'business'} Vendor Portal here (expires in 7 days, one use): ${link.url}`)}`}>
                  Share on WhatsApp
                </a>
              )}
            </div>
          </div>
        )}
        {invites.length > 0 && (
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="table">
              <thead><tr><th>Sent to</th><th>Created</th><th>Expires</th><th>Delivery</th><th>Status</th><th /></tr></thead>
              <tbody>
                {invites.map((i) => (
                  <tr key={i.id}>
                    <td>{i.email}</td>
                    <td>{fmt(i.created_at)}</td>
                    <td>{fmt(i.expires_at)}</td>
                    <td>{i.sent_at ? 'Emailed' : 'Link only'}</td>
                    <td><span className={`pill ${i.status === 'accepted' ? 'pill-ok' : i.status === 'pending' ? '' : 'pill-bad'}`}>{i.status}</span></td>
                    <td>{i.status === 'pending' && canInvite && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void revoke(i.id)}>Revoke</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="panel">
        <div className="panel-head"><h2>Storefront</h2><span className={`pill ${live ? 'pill-ok' : ''}`}>{data?.storefront_status ?? 'not provisioned'}</span></div>
        {live && data?.storefront_slug && (
          <p>Public link: <a className="link" href={`/s/${data.storefront_slug}`} target="_blank" rel="noreferrer">{window.location.origin}/s/{data.storefront_slug}</a></p>
        )}
        <p className="muted">Going live requires the vendor to be <strong>active</strong>, a valid WhatsApp number, and at least one priced, available product. Place a test order afterwards to complete the checklist.</p>
        {canGoLive && !archived ? (
          live
            ? <button type="button" className="btn" disabled={busy} onClick={() => void changeStorefront('draft')}>Take offline</button>
            : <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void changeStorefront('active')}>Go live</button>
        ) : <p className="muted">You do not have permission to change storefront status.</p>}
      </div>
    </>
  );
}
