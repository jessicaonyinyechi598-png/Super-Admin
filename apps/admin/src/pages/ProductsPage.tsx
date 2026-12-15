import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { can } from '@platform/shared';
import { useAdmin } from '../auth/AuthContext';
import { archiveProduct, attachProductMedia, createProduct, createProductCategory, listProductCategories, listProductMedia, listProducts, listVendors, updateProduct, uploadProductMedia, type MediaAsset, type ProductCategory, type ProductItem, type VendorListItem } from '../lib/api';

export function ProductsPage() {
  const { admin } = useAdmin();
  const [vendors, setVendors] = useState<VendorListItem[]>([]);
  const [vendorId, setVendorId] = useState('');
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showProductForm, setShowProductForm] = useState(false);
  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [sku, setSku] = useState('');
  const [availability, setAvailability] = useState<ProductItem['availability']>('available');
  const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);
  const [uploadingProductId, setUploadingProductId] = useState('');
  const [mediaProductId, setMediaProductId] = useState('');
  const [productMedia, setProductMedia] = useState<MediaAsset[]>([]);
  const [categoryName, setCategoryName] = useState('');
  const [saving, setSaving] = useState(false);
  const canCreate = admin ? can(admin.role, 'products.create') : false;
  const canArchive = admin ? can(admin.role, 'products.archive') : false;
  const canEdit = admin ? can(admin.role, 'products.edit') : false;
  const canManageMedia = admin ? can(admin.role, 'media.manage') : false;
  const canViewMedia = admin ? can(admin.role, 'media.view') : false;

  useEffect(() => { listVendors().then((rows) => { setVendors(rows.filter((v) => !v.archived_at)); if (rows.length) setVendorId(rows.find((v) => !v.archived_at)?.id ?? ''); }).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load vendors')); }, []);
  useEffect(() => {
    if (!vendorId) { setProducts([]); setCategories([]); return; }
    const controller = new AbortController(); setLoading(true); setError('');
    Promise.all([listProducts(vendorId, query, false, controller.signal), listProductCategories(vendorId, controller.signal)])
      .then(([p, c]) => { setProducts(p); setCategories(c); })
      .catch((e: unknown) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Could not load products'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [vendorId, query]);
  const selectedVendor = useMemo(() => vendors.find((v) => v.id === vendorId), [vendors, vendorId]);

  async function refresh() { if (!vendorId) return; const [p, c] = await Promise.all([listProducts(vendorId, query), listProductCategories(vendorId)]); setProducts(p); setCategories(c); }
  function startEdit(product: ProductItem) { setEditingProduct(product); setName(product.name); setDescription(product.description ?? ''); setPrice(product.price_minor === null ? '' : String(product.price_minor / 100)); setCategoryId(product.category_id ?? ''); setSku(product.sku ?? ''); setAvailability(product.availability); setShowProductForm(true); }
  function resetProductForm() { setEditingProduct(null); setName(''); setDescription(''); setPrice(''); setCategoryId(''); setSku(''); setAvailability('available'); setShowProductForm(false); }
  async function submitProduct(e: FormEvent) {
    e.preventDefault(); if (!vendorId || !name.trim()) return; setSaving(true); setError('');
    const input = { vendor_id: vendorId, name: name.trim(), category_id: categoryId || null, description: description.trim() || null, sku: sku.trim() || null, price_minor: price.trim() ? Math.round(Number(price) * 100) : null, currency: 'NGN', availability };
    try { if (editingProduct) await updateProduct(editingProduct.id, input); else await createProduct(input); resetProductForm(); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not save product'); } finally { setSaving(false); }
  }
  async function showProductMedia(product: ProductItem) {
    if (mediaProductId === product.id) { setMediaProductId(''); setProductMedia([]); return; }
    setMediaProductId(product.id); setProductMedia([]);
    try { setProductMedia(await listProductMedia(product.id, vendorId)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load product media'); }
  }
  async function onUpload(product: ProductItem, file?: File) {
    if (!file || !vendorId) return; setUploadingProductId(product.id); setError('');
    try { const media = await uploadProductMedia(vendorId, file); await attachProductMedia(product.id, vendorId, media.id); await refresh(); if (mediaProductId === product.id) setProductMedia(await listProductMedia(product.id, vendorId)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not upload media'); } finally { setUploadingProductId(''); }
  }
  async function submitCategory(e: FormEvent) {
    e.preventDefault(); if (!vendorId || !categoryName.trim()) return; setSaving(true); setError('');
    try { await createProductCategory({ vendor_id: vendorId, name: categoryName.trim() }); setCategoryName(''); setShowCategoryForm(false); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not create category'); } finally { setSaving(false); }
  }
  async function onArchive(product: ProductItem) {
    if (!window.confirm(`Archive ${product.name}?`)) return;
    try { await archiveProduct(product.id, vendorId); await refresh(); } catch (err) { setError(err instanceof Error ? err.message : 'Could not archive product'); }
  }

  return <div className="stack">
    <div className="panel">
      <div className="panel-head"><div><h1 className="page-title">Products</h1><p className="muted">Manage product records in each vendor's Business Library.</p></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {canCreate && <button className="btn" disabled={!vendorId} onClick={() => setShowCategoryForm((v) => !v)}>Add category</button>}
          {canCreate && <button className="btn btn-primary" disabled={!vendorId} onClick={() => { resetProductForm(); setShowProductForm(true); }}>Add product</button>}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
        <select className="input" style={{ width: 260, textTransform: 'none' }} value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
          <option value="">Select a vendor</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.business_name || v.owner_name}</option>)}
        </select>
        <input className="input" style={{ width: 260, textTransform: 'none' }} placeholder="Search products..." value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {selectedVendor && <p className="muted" style={{ marginBottom: 12 }}>Showing the library for <strong>{selectedVendor.business_name || selectedVendor.owner_name}</strong></p>}
      {error && <div className="notice" role="alert">{error}</div>}
      {showCategoryForm && <form onSubmit={submitCategory} className="panel" style={{ marginBottom: 14 }}><h3>Add category</h3><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><input className="input" style={{ width: 260, textTransform: 'none' }} placeholder="Category name" value={categoryName} onChange={(e) => setCategoryName(e.target.value)} required /><button className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save category'}</button></div></form>}
      {showProductForm && <form onSubmit={submitProduct} className="panel" style={{ marginBottom: 14 }}><h3>{editingProduct ? 'Edit product' : 'New product'}</h3><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
        <label>Product name<input className="input" style={{ width: '100%', textTransform: 'none' }} value={name} onChange={(e) => setName(e.target.value)} required maxLength={180} /></label>
        <label>Category<select className="input" style={{ width: '100%', textTransform: 'none' }} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}><option value="">Uncategorised</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>Price (₦)<input className="input" style={{ width: '100%', textTransform: 'none' }} type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        <label>SKU (optional)<input className="input" style={{ width: '100%', textTransform: 'none' }} value={sku} onChange={(e) => setSku(e.target.value)} maxLength={80} /></label>
        <label>Availability<select className="input" style={{ width: '100%', textTransform: 'none' }} value={availability} onChange={(e) => setAvailability(e.target.value as ProductItem['availability'])}><option value="available">Available</option><option value="sold_out">Sold out</option><option value="preorder">Pre-order</option><option value="unavailable">Unavailable</option></select></label>
        <label style={{ gridColumn: '1 / -1' }}>Description<textarea className="input" style={{ width: '100%', height: 80, padding: 10, textTransform: 'none' }} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} /></label>
      </div><div style={{ display: 'flex', gap: 8, marginTop: 12 }}><button className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : editingProduct ? 'Save changes' : 'Create product'}</button><button type="button" className="btn" onClick={resetProductForm}>Cancel</button></div></form>}
      {!vendorId ? <div className="empty">Select a vendor to view their product library.</div> : loading ? <div className="empty">Loading products…</div> : products.length === 0 ? <div className="empty"><strong>No products yet</strong><span>Start by adding a product to this vendor's library.</span></div> : <div className="table-wrap"><table className="table"><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Availability</th><th>Media</th>{(canEdit || canArchive || canManageMedia || canViewMedia) && <th>Actions</th>}</tr></thead><tbody>{products.map((p) => <tr key={p.id}><td><strong>{p.name}</strong>{p.sku && <div className="muted">SKU: {p.sku}</div>}</td><td>{p.category_name || '—'}</td><td>{p.price_minor === null ? '—' : `₦${(p.price_minor / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 })}`}</td><td><span className="pill">{p.availability.replace('_', ' ')}</span></td><td>{p.media_count ?? 0}</td>{(canEdit || canArchive || canManageMedia || canViewMedia) && <td><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{canEdit && <button className="btn btn-sm" onClick={() => startEdit(p)}>Edit</button>}{canViewMedia && <button className="btn btn-sm" onClick={() => void showProductMedia(p)}>{mediaProductId === p.id ? 'Hide media' : 'View media'}</button>}{canManageMedia && <label className="btn btn-sm" style={{ cursor: 'pointer' }}>{uploadingProductId === p.id ? 'Uploading…' : 'Add media'}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime" hidden disabled={!!uploadingProductId} onChange={(e) => { const file = e.target.files?.[0]; void onUpload(p, file); e.currentTarget.value = ''; }} /></label>}{canArchive && <button className="btn btn-sm" onClick={() => void onArchive(p)}>Archive</button>}</div></td>}</tr>)}</tbody></table></div>}
      {mediaProductId && <div className="panel" style={{ marginTop: 14 }}><h3>Product media</h3>{productMedia.length === 0 ? <p className="muted">No media attached to this product yet.</p> : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>{productMedia.map((media) => <div key={media.id}>{media.media_type === 'image' ? <img src={`/api/products/media/${encodeURIComponent(media.id)}/content?vendorId=${encodeURIComponent(vendorId)}`} alt={media.alt_text || media.original_filename || 'Product media'} style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 8 }} /> : <video controls preload="metadata" src={`/api/products/media/${encodeURIComponent(media.id)}/content?vendorId=${encodeURIComponent(vendorId)}`} style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 8 }} />}<div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{media.original_filename || media.media_type}</div></div>)}</div>}</div>}
      {vendorId && <div className="muted" style={{ marginTop: 14, fontSize: 12 }}>{categories.length} categories · {products.length} active products</div>}
    </div>
  </div>;
}
