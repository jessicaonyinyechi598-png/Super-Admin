import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ACCOUNT_STATUS_LABELS,
  VENDOR_STATUSES,
  can,
  type VendorStatus,
} from '@platform/shared';
import { useAdmin } from '../auth/AuthContext';
import { ApiError, createVendor } from '../lib/api';

function formatCreateError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'vendor_email_exists') {
      return 'A vendor with that email address already exists.';
    }
    if (err.code === 'invalid_email') {
      return 'Please enter a valid email address.';
    }
    if (err.code === 'invalid_owner_name') {
      return 'Owner name is required (up to 160 characters).';
    }
    if (err.code === 'invalid_business_name') {
      return 'Business name is required (up to 180 characters).';
    }
    if (err.code === 'forbidden') {
      return 'Your account does not have permission to create vendors.';
    }
    return `Could not create vendor (${err.code}).`;
  }
  return err instanceof Error ? err.message : 'Could not create vendor.';
}

export function VendorNewPage() {
  const { admin } = useAdmin();
  const navigate = useNavigate();

  const canCreate = admin ? can(admin.role, 'vendors.create') : false;

  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [category, setCategory] = useState('');
  const [instagram, setInstagram] = useState('');
  const [location, setLocation] = useState('');
  const [status, setStatus] = useState<VendorStatus>('pending');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!canCreate) {
    return (
      <div className="panel">
        <div className="panel-head">
          <h2>Create Vendor</h2>
          <Link to="/vendors" className="btn btn-sm">
            Back to Vendors
          </Link>
        </div>
        <div className="notice">
          You do not have permission (`vendors.create`) to add new vendors.
        </div>
      </div>
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedOwner = ownerName.trim();
    const trimmedEmail = email.trim();
    const trimmedBusiness = businessName.trim();

    if (!trimmedOwner) {
      setError('Please enter the vendor owner name.');
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid vendor email address.');
      return;
    }
    if (!trimmedBusiness) {
      setError('Please enter the business or brand name.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createVendor({
        owner_name: trimmedOwner,
        email: trimmedEmail,
        business_name: trimmedBusiness,
        phone: phone.trim() || null,
        whatsapp: whatsapp.trim() || null,
        category: category.trim() || null,
        instagram: instagram.trim() ? instagram.trim().replace(/^@/, '') : null,
        location: location.trim() || null,
        status,
      });
      navigate(`/vendors/${created.id}`, { replace: true });
    } catch (err: unknown) {
      setError(formatCreateError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="stack">
      <div className="panel">
        <div className="panel-head">
          <div>
            <h2 className="page-title">Add New Vendor</h2>
            <p className="muted">
              Onboard a vendor account and initialize their business profile.
            </p>
          </div>
          <Link to="/vendors" className="btn btn-sm">
            Back to Vendors
          </Link>
        </div>

        {error && <div className="notice">{error}</div>}

        <form onSubmit={handleSubmit} className="stack" noValidate>
          <div className="two-col">
            <label className="field">
              <span>Owner Name *</span>
              <input
                type="text"
                className="input"
                style={{ width: '100%', textTransform: 'none' }}
                placeholder="e.g. Cynthia Okonkwo"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                required
              />
            </label>

            <label className="field">
              <span>Business Name *</span>
              <input
                type="text"
                className="input"
                style={{ width: '100%', textTransform: 'none' }}
                placeholder="e.g. Cintia Empire"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                required
              />
            </label>
          </div>

          <div className="two-col">
            <label className="field">
              <span>Email Address *</span>
              <input
                type="email"
                className="input"
                style={{ width: '100%', textTransform: 'none' }}
                placeholder="owner@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>

            <label className="field">
              <span>Initial Account Status</span>
              <select
                className="input"
                style={{ width: '100%', textTransform: 'none' }}
                value={status}
                onChange={(e) => setStatus(e.target.value as VendorStatus)}
              >
                {VENDOR_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {ACCOUNT_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="two-col">
            <label className="field">
              <span>WhatsApp Number</span>
              <input
                type="text"
                className="input"
                style={{ width: '100%', textTransform: 'none' }}
                placeholder="+234 800 000 0000"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
              />
            </label>

            <label className="field">
              <span>Phone Number</span>
              <input
                type="text"
                className="input"
                style={{ width: '100%', textTransform: 'none' }}
                placeholder="Optional phone number"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </label>
          </div>

          <div className="two-col">
            <label className="field">
              <span>Category</span>
              <input
                type="text"
                className="input"
                style={{ width: '100%', textTransform: 'none' }}
                placeholder="e.g. Luxury Hair, Ready-to-Wear"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
            </label>

            <label className="field">
              <span>Instagram Handle</span>
              <input
                type="text"
                className="input"
                style={{ width: '100%', textTransform: 'none' }}
                placeholder="@brandhandle"
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
              />
            </label>
          </div>

          <label className="field">
            <span>Location</span>
            <input
              type="text"
              className="input"
              style={{ width: '100%', textTransform: 'none' }}
              placeholder="e.g. Ikeja, Lagos"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
          </label>

          <div className="actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? 'Creating...' : 'Create vendor'}
            </button>
            <Link to="/vendors" className="btn">
              Cancel
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
