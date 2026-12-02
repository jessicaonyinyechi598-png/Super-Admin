import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthGate } from './auth/AuthGate';
import { AppShell } from './layout/AppShell';
import { Dashboard } from './pages/Dashboard';
import { Login } from './pages/Login';
import { ForgotPassword, ResetPassword } from './pages/PasswordPages';
import { Placeholder } from './pages/Placeholder';
import { Settings } from './pages/Settings';

export function App() {
  return (
    <Routes>
      {/* Public pages */}
      <Route path="login" element={<Login />} />
      <Route path="forgot-password" element={<ForgotPassword />} />
      <Route path="reset-password" element={<ResetPassword />} />

      {/* Everything else requires a signed-in administrator */}
      <Route element={<AuthGate />}>
        <Route element={<AppShell />}>
          <Route index element={<Dashboard />} />
          <Route path="vendors" element={<Placeholder title="Vendors" phase="Phase 3 – Vendor management" />} />
          <Route path="vendors/new" element={<Placeholder title="Add vendor" phase="Phase 3 – Vendor management" />} />
          <Route path="products" element={<Placeholder title="Products" phase="Phase 5 – Product and media management" />} />
          <Route path="storefronts" element={<Placeholder title="Storefronts" phase="Phase 6 – Storefront management" />} />
          <Route path="orders" element={<Placeholder title="Orders" phase="Later – needs a product decision on order recording" />} />
          <Route path="activity" element={<Placeholder title="Activity logs" phase="Phase 7 – Monitoring and notifications" />} />
          <Route path="notifications" element={<Placeholder title="Notifications" phase="Phase 7 – Monitoring and notifications" />} />
          <Route path="admin-management" element={<Placeholder title="Admin management" phase="Phase 8 – Settings and exports" />} />
          <Route path="help" element={<Placeholder title="Help and support" phase="Documentation lives in the docs/ folder for now" />} />
          <Route path="settings" element={<Navigate to="/settings/appearance" replace />} />
          <Route path="settings/:section" element={<Settings />} />
          <Route path="*" element={<Placeholder title="Page not found" phase="This address does not exist" />} />
        </Route>
      </Route>
    </Routes>
  );
}
