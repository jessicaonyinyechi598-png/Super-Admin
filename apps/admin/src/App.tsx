import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthGate } from './auth/AuthGate';
import { AppShell } from './layout/AppShell';
import { DashboardPage } from './pages/Dashboard';
import { Login } from './pages/Login';
import { Placeholder } from './pages/Placeholder';
import { Settings } from './pages/Settings';
import { VendorDetailPage } from './pages/VendorDetailPage';
import { VendorNewPage } from './pages/VendorNewPage';
import { VendorsPage } from './pages/VendorsPage';
import { ThemeProvider } from './theme/ThemeProvider';

export function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<AuthGate />}>
            <Route path="/" element={<AppShell />}>
              <Route index element={<DashboardPage />} />
              <Route path="vendors" element={<VendorsPage />} />
              <Route path="vendors/new" element={<VendorNewPage />} />
              <Route path="vendors/:id" element={<VendorDetailPage />} />
              <Route
                path="vendors/onboarding"
                element={<Placeholder title="Vendor Onboarding" phase="Phase 3" />}
              />
              <Route
                path="vendors/approvals"
                element={<Placeholder title="Vendor Approvals" phase="Phase 3" />}
              />
              <Route
                path="admins"
                element={<Placeholder title="Admin Management" phase="Phase 4" />}
              />
              <Route
                path="roles"
                element={<Placeholder title="Roles & Permissions" phase="Phase 4" />}
              />
              <Route
                path="audit"
                element={<Placeholder title="Audit Logs" phase="Phase 5" />}
              />
              <Route
                path="activity"
                element={<Placeholder title="Activity Log" phase="Phase 5" />}
              />
              <Route path="settings/*" element={<Settings />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  );
}
