import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ACCOUNT_STATUS_LABELS,
  VENDOR_STATUSES,
  can,
  type VendorStatus,
} from '@platform/shared';
import { useAdmin } from '../auth/AuthContext';
import { VendorOnboardingPanel } from './VendorOnboardingPanel';
import { VendorFeaturesPanel } from './VendorFeaturesPanel';
import {
  ApiError,
  archiveVendor,
  changeVendorStatus,
  createVendorNote,
  deleteVendorNote,
  getVendor,
  listVendorActivity,
  listVendorNotes,
  restoreVendor,
  updateVendor,
  updateVendorNote,
  type VendorActivityItem,
  type VendorDetail,
  type VendorInternalNote,
  type VendorMembershipItem,
  type VendorStatusHistoryItem,
} from '../lib/api';

type DetailTab = 'onboarding' | 'features' | 'overview' | 'business' | 'notes' | 'history';

function statusPillClass(status: VendorStatus, archived: boolean): string {
  if (archived) return 'pill pill-bad';
  if (status === 'active') return 'pill pill-ok';
  if (status === 'suspended' || status === 'rejected') return 'pill pill-bad';
  return 'pill';
}

const ACTIVITY_LABELS: Record<string, string> = {
  'vendor.created': 'Vendor created',
  'vendor.updated': 'Vendor details updated',
  'vendor.status_changed': 'Account status changed',
  'vendor.archived': 'Vendor archived',
  'vendor.restored': 'Vendor restored',
  'vendor_note.created': 'Internal note added',
  'vendor_note.updated': 'Internal note edited',
  'vendor_note.deleted': 'Internal note deleted',
};

function activityLabel(action: string): string {
  return ACTIVITY_LABELS[action] ?? action;
}

function activityDetail(item: VendorActivityItem): string | null {
  try {
    const meta = JSON.parse(item.metadata_json || '{}') as Record<string, unknown>;
    if (item.action === 'vendor.status_changed') {
      const from = ACCOUNT_STATUS_LABELS[meta.from_status as VendorStatus] ?? String(meta.from_status ?? '');
      const to = ACCOUNT_STATUS_LABELS[meta.to_status as VendorStatus] ?? String(meta.to_status ?? '');
      return `${from} → ${to}${meta.reason ? ` · ${String(meta.reason)}` : ''}`;
    }
    if (item.action === 'vendor.archived' && meta.reason) return `Reason: ${String(meta.reason)}`;
    return null;
  } catch {
    return null;
  }
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
}

export function VendorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { admin } = useAdmin();

  const [activeTab, setActiveTab] = useState<DetailTab>('onboarding');
  const [vendor, setVendor] = useState<VendorDetail | null>(null);
  const [memberships, setMemberships] = useState<VendorMembershipItem[]>([]);
  const [statusHistory, setStatusHistory] = useState<VendorStatusHistoryItem[]>([]);
  const [notes, setNotes] = useState<VendorInternalNote[]>([]);
  const [activity, setActivity] = useState<VendorActivityItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [nextStatus, setNextStatus] = useState<VendorStatus>('pending');
  const [statusReason, setStatusReason] = useState('');
  const [archiveReason, setArchiveReason] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [category, setCategory] = useState('');
  const [instagram, setInstagram] = useState('');
  const [location, setLocation] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [newNoteBody, setNewNoteBody] = useState('');
  const [creatingNote, setCreatingNote] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteBody, setEditingNoteBody] = useState('');
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);

  const canEdit = admin ? can(admin.role, 'vendors.edit') : false;
  const canChangeStatus = admin ? can(admin.role, 'vendors.status') : false;
  const canArchive = admin ? can(admin.role, 'vendors.archive') : false;
  const canRestore = admin ? can(admin.role, 'vendors.restore') : false;
  const canViewNotes = admin ? can(admin.role, 'vendor_notes.view') : false;
  const canViewActivity = admin ? can(admin.role, 'activity.view') : false;
  const canCreateNote = admin ? can(admin.role, 'vendor_notes.create') : false;
  const canEditNote = admin ? can(admin.role, 'vendor_notes.edit') : false;
  const canDeleteNote = admin ? can(admin.role, 'vendor_notes.delete') : false;

  const hydrateFromVendor = useCallback((v: VendorDetail) => {
    setVendor(v);
    setNextStatus(v.status);
    setOwnerName(v.owner_name ?? '');
    setEmail(v.email ?? '');
    setBusinessName(v.business_name ?? '');
    setPhone(v.phone ?? '');
    setWhatsapp(v.whatsapp ?? '');
    setCategory(v.category ?? '');
    setInstagram(v.instagram ?? '');
    setLocation(v.location ?? '');
  }, []);

  const loadVendorData = useCallback(
    async (signal?: AbortSignal) => {
      if (!id) return;
      setLoading(true);
      setError(null);
      try {
        const detail = await getVendor(id, signal);
        if (signal?.aborted) return;
        hydrateFromVendor(detail.vendor);
        setMemberships(detail.memberships ?? []);
        setStatusHistory(detail.status_history ?? []);

        if (canViewNotes) {
          const vendorNotes = await listVendorNotes(id, signal);
          if (!signal?.aborted) {
            setNotes(vendorNotes);
          }
        } else {
          setNotes([]);
        }

        // The activity feed is secondary: if it fails, the rest of the page still works.
        if (canViewActivity) {
          try {
            const feed = await listVendorActivity(id, signal);
            if (!signal?.aborted) setActivity(feed);
          } catch {
            if (!signal?.aborted) setActivity([]);
          }
        } else {
          setActivity([]);
        }
      } catch (err: unknown) {
        if (signal?.aborted) return;
        if (err instanceof ApiError && err.code === 'vendor_not_found') {
          setError('Vendor not found or has been archived.');
        } else {
          setError(
            err instanceof Error ? err.message : 'Failed to load vendor details.'
          );
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [id, canViewNotes, canViewActivity, hydrateFromVendor]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadVendorData(controller.signal);
    return () => controller.abort();
  }, [loadVendorData]);

  async function handleStatusSubmit(e: FormEvent) {
    e.preventDefault();
    if (!id || !vendor) return;
    setBusyAction(true);
    setBanner(null);
    setError(null);
    try {
      await changeVendorStatus(id, nextStatus, statusReason.trim() || undefined);
      setStatusReason('');
      setBanner(`Account status updated to ${ACCOUNT_STATUS_LABELS[nextStatus]}.`);
      await loadVendorData();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to update vendor status.'
      );
    } finally {
      setBusyAction(false);
    }
  }

  async function handleArchive(e: FormEvent) {
    e.preventDefault();
    if (!id) return;
    setBusyAction(true);
    setBanner(null);
    setError(null);
    try {
      await archiveVendor(id, archiveReason.trim() || undefined);
      setArchiveReason('');
      setBanner('Vendor account archived.');
      await loadVendorData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to archive vendor.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleRestore() {
    if (!id) return;
    setBusyAction(true);
    setBanner(null);
    setError(null);
    try {
      await restoreVendor(id);
      setBanner('Vendor account restored.');
      await loadVendorData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to restore vendor.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleProfileSave(e: FormEvent) {
    e.preventDefault();
    if (!id) return;
    setSavingProfile(true);
    setBanner(null);
    setError(null);
    try {
      const updated = await updateVendor(id, {
        owner_name: ownerName.trim(),
        email: email.trim(),
        business_name: businessName.trim() || null,
        phone: phone.trim() || null,
        whatsapp: whatsapp.trim() || null,
        category: category.trim() || null,
        instagram: instagram.trim() ? instagram.trim().replace(/^@/, '') : null,
        location: location.trim() || null,
      });
      hydrateFromVendor(updated);
      setBanner('Business and contact information saved.');
    } catch (err: unknown) {
      if (err instanceof ApiError && err.code === 'vendor_email_exists') {
        setError('That email is already used by another vendor.');
      } else {
        setError(
          err instanceof Error ? err.message : 'Failed to save vendor profile.'
        );
      }
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleCreateNote(e: FormEvent) {
    e.preventDefault();
    if (!id) return;
    const trimmed = newNoteBody.trim();
    if (!trimmed) return;
    setCreatingNote(true);
    setBanner(null);
    setError(null);
    try {
      const created = await createVendorNote(id, trimmed);
      setNotes((prev) => [created, ...prev]);
      setNewNoteBody('');
      setBanner('Internal note added.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to add note.');
    } finally {
      setCreatingNote(false);
    }
  }

  async function handleSaveEditedNote(noteId: string) {
    if (!id) return;
    const trimmed = editingNoteBody.trim();
    if (!trimmed) return;
    setSavingNoteId(noteId);
    setBanner(null);
    setError(null);
    try {
      const updated = await updateVendorNote(id, noteId, trimmed);
      setNotes((prev) => prev.map((n) => (n.id === noteId ? updated : n)));
      setEditingNoteId(null);
      setEditingNoteBody('');
      setBanner('Note updated.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update note.');
    } finally {
      setSavingNoteId(null);
    }
  }

  async function handleDeleteNote(noteId: string) {
    if (!id) return;
    setSavingNoteId(noteId);
    setBanner(null);
    setError(null);
    try {
      await deleteVendorNote(id, noteId);
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
      setBanner('Note removed.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete note.');
    } finally {
      setSavingNoteId(null);
    }
  }

  if (loading) {
    return (
      <div className="panel">
        <p className="muted">Loading vendor profile...</p>
      </div>
    );
  }

  if (!vendor) {
    return (
      <div className="panel">
        <div className="panel-head">
          <h2>Vendor Profile</h2>
          <Link to="/vendors" className="btn btn-sm">
            Back to Vendors
          </Link>
        </div>
        <div className="notice">{error || 'Vendor record unavailable.'}</div>
      </div>
    );
  }

  const isArchived = Boolean(vendor.archived_at);

  return (
    <div className="stack">
      <div className="panel">
        <div className="panel-head">
          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
              <h2 className="page-title" style={{ margin: 0 }}>
                {vendor.business_name || vendor.owner_name}
              </h2>
              <span className={statusPillClass(vendor.status, isArchived)}>
                {isArchived ? 'Archived' : ACCOUNT_STATUS_LABELS[vendor.status]}
              </span>
            </div>
            <p className="muted">
              Owner: {vendor.owner_name} · {vendor.email} · Source: {vendor.source}
            </p>
          </div>
          <Link to="/vendors" className="btn btn-sm">
            Back to Vendors
          </Link>
        </div>

        <div className="tabs" role="tablist" aria-label="Vendor sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'onboarding'}
            className={`tab ${activeTab === 'onboarding' ? 'on' : ''}`}
            onClick={() => setActiveTab('onboarding')}
          >
            Onboarding
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'features'}
            className={`tab ${activeTab === 'features' ? 'on' : ''}`}
            onClick={() => setActiveTab('features')}
          >
            Features
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'overview'}
            className={`tab ${activeTab === 'overview' ? 'on' : ''}`}
            onClick={() => setActiveTab('overview')}
          >
            Overview
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'business'}
            className={`tab ${activeTab === 'business' ? 'on' : ''}`}
            onClick={() => setActiveTab('business')}
          >
            Business Information
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'notes'}
            className={`tab ${activeTab === 'notes' ? 'on' : ''}`}
            onClick={() => setActiveTab('notes')}
          >
            Internal Notes ({notes.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'history'}
            className={`tab ${activeTab === 'history' ? 'on' : ''}`}
            onClick={() => setActiveTab('history')}
          >
            Activity History ({statusHistory.length})
          </button>
        </div>
      </div>

      {banner && <div className="notice">{banner}</div>}
      {error && <div className="notice">Error: {error}</div>}

      <div className="two-col">
        <div className="stack">
          {activeTab === 'onboarding' && (
            <VendorOnboardingPanel
              vendorId={vendor.id}
              vendorEmail={vendor.email}
              whatsapp={vendor.whatsapp}
              businessName={vendor.business_name ?? null}
              archived={isArchived}
              canInvite={admin ? can(admin.role, 'vendors.create') : false}
              canGoLive={canChangeStatus}
            />
          )}
          {activeTab === 'features' && <VendorFeaturesPanel vendorId={vendor.id} canEdit={canEdit} />}
          {activeTab === 'overview' && (
            <>
              <div className="panel">
                <div className="panel-head">
                  <h2>Account Snapshot</h2>
                  <span className="muted">ID: {vendor.id.slice(0, 8)}</span>
                </div>
                <ul className="status-list">
                  <li className="status-row">
                    <span className="muted">Owner Name</span>
                    <strong>{vendor.owner_name}</strong>
                  </li>
                  <li className="status-row">
                    <span className="muted">Email</span>
                    <span>{vendor.email}</span>
                  </li>
                  <li className="status-row">
                    <span className="muted">WhatsApp</span>
                    <span>{vendor.whatsapp || '—'}</span>
                  </li>
                  <li className="status-row">
                    <span className="muted">Phone</span>
                    <span>{vendor.phone || '—'}</span>
                  </li>
                  <li className="status-row">
                    <span className="muted">Category & Location</span>
                    <span>
                      {vendor.category || 'Uncategorized'} · {vendor.location || '—'}
                    </span>
                  </li>
                  <li className="status-row">
                    <span className="muted">Created</span>
                    <span>{formatDateTime(vendor.created_at)}</span>
                  </li>
                </ul>
              </div>

              <div className="panel">
                <div className="panel-head">
                  <h2>Team Memberships</h2>
                  <span className="muted">{memberships.length} linked</span>
                </div>
                {memberships.length === 0 ? (
                  <p className="muted">No team memberships attached yet.</p>
                ) : (
                  <ul className="status-list">
                    {memberships.map((m) => (
                      <li key={m.id} className="status-row">
                        <span>
                          User <code>{m.user_id}</code> · {m.member_role}
                        </span>
                        <span className="badge">{m.status}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}

          {activeTab === 'business' && (
            <div className="panel">
              <div className="panel-head">
                <h2>Business Information</h2>
                {!canEdit && <span className="muted">Read-only view</span>}
              </div>

              <form onSubmit={handleProfileSave} className="stack">
                <div className="two-col">
                  <label className="field">
                    <span>Business Name</span>
                    <input
                      type="text"
                      className="input"
                      style={{ width: '100%', textTransform: 'none' }}
                      value={businessName}
                      disabled={!canEdit || savingProfile}
                      onChange={(e) => setBusinessName(e.target.value)}
                    />
                  </label>

                  <label className="field">
                    <span>Owner Name</span>
                    <input
                      type="text"
                      className="input"
                      style={{ width: '100%', textTransform: 'none' }}
                      value={ownerName}
                      disabled={!canEdit || savingProfile}
                      onChange={(e) => setOwnerName(e.target.value)}
                    />
                  </label>
                </div>

                <div className="two-col">
                  <label className="field">
                    <span>Email Address</span>
                    <input
                      type="email"
                      className="input"
                      style={{ width: '100%', textTransform: 'none' }}
                      value={email}
                      disabled={!canEdit || savingProfile}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>

                  <label className="field">
                    <span>Category</span>
                    <input
                      type="text"
                      className="input"
                      style={{ width: '100%', textTransform: 'none' }}
                      value={category}
                      disabled={!canEdit || savingProfile}
                      onChange={(e) => setCategory(e.target.value)}
                    />
                  </label>
                </div>

                <div className="two-col">
                  <label className="field">
                    <span>WhatsApp</span>
                    <input
                      type="text"
                      className="input"
                      style={{ width: '100%', textTransform: 'none' }}
                      value={whatsapp}
                      disabled={!canEdit || savingProfile}
                      onChange={(e) => setWhatsapp(e.target.value)}
                    />
                  </label>

                  <label className="field">
                    <span>Phone</span>
                    <input
                      type="text"
                      className="input"
                      style={{ width: '100%', textTransform: 'none' }}
                      value={phone}
                      disabled={!canEdit || savingProfile}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </label>
                </div>

                <div className="two-col">
                  <label className="field">
                    <span>Instagram</span>
                    <input
                      type="text"
                      className="input"
                      style={{ width: '100%', textTransform: 'none' }}
                      value={instagram}
                      disabled={!canEdit || savingProfile}
                      onChange={(e) => setInstagram(e.target.value)}
                    />
                  </label>

                  <label className="field">
                    <span>Location</span>
                    <input
                      type="text"
                      className="input"
                      style={{ width: '100%', textTransform: 'none' }}
                      value={location}
                      disabled={!canEdit || savingProfile}
                      onChange={(e) => setLocation(e.target.value)}
                    />
                  </label>
                </div>

                {canEdit && (
                  <div className="actions">
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={savingProfile}
                    >
                      {savingProfile ? 'Saving...' : 'Save changes'}
                    </button>
                  </div>
                )}
              </form>
            </div>
          )}

          {activeTab === 'notes' && (
            <div className="panel">
              <div className="panel-head">
                <h2>Internal Notes</h2>
                <span className="muted">Visible to admins only</span>
              </div>

              {!canViewNotes ? (
                <p className="muted">
                  You do not have permission to view internal vendor notes.
                </p>
              ) : (
                <div className="stack">
                  {canCreateNote && (
                    <form onSubmit={handleCreateNote} className="stack">
                      <label className="field">
                        <span>Add internal note</span>
                        <textarea
                          className="input"
                          style={{
                            width: '100%',
                            minHeight: '84px',
                            padding: '10px',
                            textTransform: 'none',
                            fontFamily: 'inherit',
                          }}
                          placeholder="Record onboarding checks, call notes, or review context..."
                          value={newNoteBody}
                          disabled={creatingNote}
                          onChange={(e) => setNewNoteBody(e.target.value)}
                        />
                      </label>
                      <div>
                        <button
                          type="submit"
                          className="btn btn-primary btn-sm"
                          disabled={creatingNote || !newNoteBody.trim()}
                        >
                          {creatingNote ? 'Adding...' : 'Add note'}
                        </button>
                      </div>
                    </form>
                  )}

                  {notes.length === 0 ? (
                    <div className="empty">
                      <p className="empty-strong">No internal notes yet</p>
                    </div>
                  ) : (
                    <ul className="status-list">
                      {notes.map((note) => {
                        const isEditing = editingNoteId === note.id;
                        return (
                          <li key={note.id} className="status-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '8px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                              <span className="muted" style={{ fontSize: '12.5px' }}>
                                Author: {note.author_id} · {formatDateTime(note.created_at)}
                              </span>
                              <div style={{ display: 'flex', gap: '6px' }}>
                                {canEditNote && !isEditing && (
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    onClick={() => {
                                      setEditingNoteId(note.id);
                                      setEditingNoteBody(note.body);
                                    }}
                                  >
                                    Edit
                                  </button>
                                )}
                                {canDeleteNote && (
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    disabled={savingNoteId === note.id}
                                    onClick={() => handleDeleteNote(note.id)}
                                  >
                                    Delete
                                  </button>
                                )}
                              </div>
                            </div>

                            {isEditing ? (
                              <div className="stack">
                                <textarea
                                  className="input"
                                  style={{
                                    width: '100%',
                                    minHeight: '72px',
                                    padding: '8px 10px',
                                    textTransform: 'none',
                                    fontFamily: 'inherit',
                                  }}
                                  value={editingNoteBody}
                                  onChange={(e) => setEditingNoteBody(e.target.value)}
                                />
                                <div style={{ display: 'flex', gap: '8px' }}>
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    disabled={savingNoteId === note.id}
                                    onClick={() => handleSaveEditedNote(note.id)}
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    onClick={() => {
                                      setEditingNoteId(null);
                                      setEditingNoteBody('');
                                    }}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{note.body}</p>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'history' && (
            <div className="panel">
              <div className="panel-head">
                <h2>Status & Audit History</h2>
                <span className="muted">{statusHistory.length} transitions</span>
              </div>

              {statusHistory.length === 0 ? (
                <p className="muted">No status changes recorded yet.</p>
              ) : (
                <ul className="status-list">
                  {statusHistory.map((item) => (
                    <li key={item.id} className="status-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '4px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                        <strong>
                          {item.from_status
                            ? `${ACCOUNT_STATUS_LABELS[item.from_status]} → `
                            : ''}
                          {ACCOUNT_STATUS_LABELS[item.to_status]}
                        </strong>
                        <span className="muted" style={{ fontSize: '12.5px' }}>
                          {formatDateTime(item.created_at)}
                        </span>
                      </div>
                      {item.reason && (
                        <div className="muted" style={{ fontSize: '13px' }}>
                          Reason: {item.reason}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {activeTab === 'history' && canViewActivity && (
            <div className="panel">
              <div className="panel-head">
                <h2>Recent Activity</h2>
                <span className="muted">{activity.length} events</span>
              </div>
              {activity.length === 0 ? (
                <p className="muted">No activity recorded yet.</p>
              ) : (
                <ul className="status-list">
                  {activity.map((item) => {
                    const detail = activityDetail(item);
                    return (
                      <li
                        key={item.id}
                        className="status-row"
                        style={{ flexDirection: 'column', alignItems: 'stretch', gap: '4px' }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                          <strong>{activityLabel(item.action)}</strong>
                          <span className="muted" style={{ fontSize: '12.5px' }}>
                            {formatDateTime(item.created_at)}
                          </span>
                        </div>
                        <div className="muted" style={{ fontSize: '12.5px' }}>
                          By {item.actor_role ?? 'system'}
                          {item.actor_id ? ` · ${item.actor_id.slice(0, 8)}` : ''}
                          {detail ? ` · ${detail}` : ''}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="stack">
          {canChangeStatus && !isArchived && (
            <div className="panel">
              <div className="panel-head">
                <h2>Account Status</h2>
              </div>
              <form onSubmit={handleStatusSubmit} className="stack">
                <label className="field">
                  <span>Target Status</span>
                  <select
                    className="input"
                    style={{ width: '100%', textTransform: 'none' }}
                    value={nextStatus}
                    disabled={busyAction}
                    onChange={(e) => setNextStatus(e.target.value as VendorStatus)}
                  >
                    {VENDOR_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {ACCOUNT_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>Reason (optional)</span>
                  <input
                    type="text"
                    className="input"
                    style={{ width: '100%', textTransform: 'none' }}
                    placeholder="e.g. Verified WhatsApp & storefront readiness"
                    value={statusReason}
                    disabled={busyAction}
                    onChange={(e) => setStatusReason(e.target.value)}
                  />
                </label>

                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={busyAction}
                >
                  {busyAction ? 'Updating...' : 'Update status'}
                </button>
              </form>
            </div>
          )}

          <div className="panel">
            <div className="panel-head">
              <h2>Archive Controls</h2>
            </div>
            {isArchived ? (
              <div className="stack">
                <p className="muted" style={{ margin: 0 }}>
                  Archived on {formatDateTime(vendor.archived_at)}
                  {vendor.archive_reason ? ` — ${vendor.archive_reason}` : ''}.
                </p>
                {canRestore && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busyAction}
                    onClick={handleRestore}
                  >
                    {busyAction ? 'Restoring...' : 'Restore vendor'}
                  </button>
                )}
              </div>
            ) : canArchive ? (
              <form onSubmit={handleArchive} className="stack">
                <label className="field">
                  <span>Archive Reason (optional)</span>
                  <input
                    type="text"
                    className="input"
                    style={{ width: '100%', textTransform: 'none' }}
                    placeholder="Reason for archiving..."
                    value={archiveReason}
                    disabled={busyAction}
                    onChange={(e) => setArchiveReason(e.target.value)}
                  />
                </label>
                <button
                  type="submit"
                  className="btn"
                  disabled={busyAction}
                >
                  {busyAction ? 'Archiving...' : 'Archive vendor'}
                </button>
              </form>
            ) : (
              <p className="muted" style={{ margin: 0 }}>
                No archive actions available for your role.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
