import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { authClient } from '../lib/auth-client';

export interface VendorMembership {
  vendor_id: string;
  member_role: 'owner' | 'manager' | 'staff';
  vendor_status: string;
  business_name: string | null;
}

export function VendorGate() {
  const { data, isPending } = authClient.useSession();
  const location = useLocation();
  if (isPending) return <div className="splash">Loading vendor workspace…</div>;
  if (!data) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  const user = data.user as typeof data.user & { role?: string };
  if (user.role !== 'vendor') return <div className="splash"><div className="auth-card"><h1 className="auth-title">Vendor access only</h1><p className="muted">This account does not have a vendor workspace.</p><button className="btn" onClick={() => authClient.signOut().then(() => window.location.assign('/login'))}>Sign out</button></div></div>;
  return <Outlet />;
}
