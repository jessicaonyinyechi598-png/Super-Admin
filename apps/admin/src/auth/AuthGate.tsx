import { useMemo } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { isAdminRole } from '@platform/shared';
import { authClient } from '../lib/auth-client';
import { AdminContext, type AdminSession } from './AuthContext';

async function signOut() {
  await authClient.signOut();
  window.location.assign('/login');
}

/**
 * Front-end gate. It is a convenience only: the API checks the session, role and 2FA on
 * every request, so removing this gate would not expose any data.
 */
export function AuthGate() {
  const { data, isPending } = authClient.useSession();
  const location = useLocation();

  const admin = useMemo<AdminSession | null>(() => {
    if (!data) return null;
    const u = data.user as typeof data.user & { role?: unknown; twoFactorEnabled?: boolean | null };
    if (!isAdminRole(u.role)) return null;
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      twoFactorEnabled: Boolean(u.twoFactorEnabled),
      sessionToken: data.session.token,
    };
  }, [data]);

  if (isPending) return <div className="splash">Loading…</div>;

  if (!data) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  if (!admin) {
    return (
      <div className="splash">
        <div className="auth-card">
          <h1 className="auth-title">No access</h1>
          <p className="muted">This account is not an administrator.</p>
          <button type="button" className="btn" onClick={signOut}>
            Sign out
          </button>
        </div>
      </div>
    );
  }

  // The API refuses data until 2FA is on, so send the admin to enrol. The Security page stays reachable.
  if (!admin.twoFactorEnabled && !location.pathname.startsWith('/settings/security')) {
    return <Navigate to="/settings/security" replace />;
  }

  return (
    <AdminContext.Provider value={{ admin, signOut }}>
      <Outlet />
    </AdminContext.Provider>
  );
}
