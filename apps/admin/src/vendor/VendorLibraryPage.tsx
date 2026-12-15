import { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';

interface Context { vendorId: string; membership?: { member_role: string } }
type ItemType = 'caption' | 'product_copy' | 'faq' | 'policy' | 'promotion' | 'note';
type LibraryItem = { id: string; item_type: ItemType; title: string; content: string; tags: string; created_at: string; updated_at: string };
const labels: Record<ItemType, string> = { caption: 'Social caption', product_copy: 'Product copy', faq: 'FAQ answer', policy: 'Business policy', promotion: 'Promotion', note: 'Business note' };
const blank = { item_type: 'caption' as ItemType, title: '', content: '', tags: '' };

export function VendorLibraryPage() {
  const { vendorId, membership } = useOutletContext<Context>();
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const canEdit = membership?.member_role === 'owner' || membership?.member_role === 'manager';
  const headers = useMemo(() => ({ 'Content-Type': 'application/json', 'X-Vendor-ID': vendorId }), [vendorId]);

  const load = async () => {
    setError('');
    try {
      const params = new URLSearchParams(); if (query.trim()) params.set('q', query.trim()); if (filter) params.set('type', filter);
      const response = await fetch(`/api/vendor/library?${params}`, { credentials: 'include', headers });
      const payload = await response.json(); if (!response.ok) throw new Error(payload.error || 'Could not load library');
      setItems(payload.items || []);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load library'); }
  };
  useEffect(() => { load(); }, [vendorId]);

  const startEdit = (item: LibraryItem) => { setEditing(item.id); setForm({ item_type: item.item_type, title: item.title, content: item.content, tags: item.tags || '' }); setShowForm(true); setMessage(''); };
  const reset = () => { setEditing(null); setForm(blank); setShowForm(false); };
  const save = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch(editing ? `/api/vendor/library/${editing}` : '/api/vendor/library', { method: editing ? 'PATCH' : 'POST', credentials: 'include', headers, body: JSON.stringify(form) });
      const payload = await response.json(); if (!response.ok) throw new Error(payload.error || 'Could not save library item');
      reset(); await load(); setMessage(editing ? 'Item updated.' : 'Item saved to your library.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save library item'); }
    finally { setBusy(false); }
  };
  const archive = async (item: LibraryItem) => {
    if (!window.confirm(`Archive “${item.title}”?`)) return;
    setError(''); setMessage('');
    try { const response = await fetch(`/api/vendor/library/${item.id}/archive`, { method: 'POST', credentials: 'include', headers }); const payload = await response.json(); if (!response.ok) throw new Error(payload.error || 'Could not archive item'); await load(); setMessage('Item archived.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not archive item'); }
  };
  const copy = async (value: string) => { try { await navigator.clipboard.writeText(value); setMessage('Content copied.'); } catch { setError('Clipboard access was unavailable. Select and copy the content instead.'); } };

  return <>
    <div className="vendor-page-heading"><div><p className="vendor-eyebrow">REUSABLE BUSINESS CONTENT</p><h1>Business Library</h1><p className="muted">Keep useful captions, product descriptions, FAQs, policies and business notes in one private workspace.</p></div>{canEdit && <button className="btn" onClick={() => { reset(); setShowForm(true); }}>Add to library</button>}</div>
    <div className="vendor-notice"><strong>A simple workspace tool</strong><p>This library is optional. It helps you save and reuse information; it does not automatically publish content or manage customer enquiries.</p></div>
    {error && <div className="vendor-alert">{error}</div>}{message && <div className="vendor-notice">{message}</div>}
    {showForm && canEdit && <section className="vendor-panel" style={{ marginBottom: 16 }}><div className="vendor-panel-heading"><h2>{editing ? 'Edit library item' : 'New library item'}</h2><button className="btn-secondary" type="button" onClick={reset}>Close</button></div>
      <form onSubmit={save}><div className="vendor-form-grid">
        <label>Content type<select value={form.item_type} onChange={e => setForm({ ...form, item_type: e.target.value as ItemType })}>{Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>Title<input required maxLength={160} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Wig care instructions" /></label>
        <label className="vendor-form-wide">Content<textarea required maxLength={10000} rows={7} value={form.content} onChange={e => setForm({ ...form, content: e.target.value })} placeholder="Write or paste the reusable information here…" /></label>
        <label className="vendor-form-wide">Tags <small>Separate tags with commas</small><input maxLength={500} value={form.tags} onChange={e => setForm({ ...form, tags: e.target.value })} placeholder="wig care, customer service, Instagram" /></label>
      </div><div className="vendor-form-actions"><button className="btn-secondary" type="button" onClick={reset}>Cancel</button><button className="btn" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save item'}</button></div></form>
    </section>}
    <section className="vendor-panel"><div className="vendor-panel-heading"><div><h2>Saved items</h2><p className="muted">Only members of this business workspace can access these items.</p></div><span className="vendor-count">{items.length} items</span></div>
      <div className="vendor-library-filters"><input aria-label="Search library" placeholder="Search title, content or tags" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => e.key === 'Enter' && load()} /><select aria-label="Filter by type" value={filter} onChange={e => { setFilter(e.target.value); }}>{<option value="">All types</option>}{Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><button className="btn-secondary" onClick={load}>Search</button></div>
      {items.length ? <div className="vendor-library-grid">{items.map(item => <article className="vendor-library-card" key={item.id}><div className="vendor-library-card-top"><span className="vendor-readonly">{labels[item.item_type]}</span><small>{new Date(item.updated_at).toLocaleDateString()}</small></div><h3>{item.title}</h3><p>{item.content}</p>{item.tags && <small className="muted">{item.tags}</small>}<div className="vendor-library-actions"><button className="btn-secondary" onClick={() => copy(item.content)}>Copy content</button>{canEdit && <><button className="btn-secondary" onClick={() => startEdit(item)}>Edit</button><button className="btn-link" onClick={() => archive(item)}>Archive</button></>}</div></article>)}</div> : <div className="vendor-library-empty"><h3>Your library is empty</h3><p className="muted">Save a caption, product description, FAQ answer, policy or note when you want to reuse it later.</p>{canEdit && <button className="btn" onClick={() => setShowForm(true)}>Add your first item</button>}</div>}
    </section>
  </>;
}
