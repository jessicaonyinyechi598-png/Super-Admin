import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthGate } from './auth/AuthGate';
import { AppShell } from './layout/AppShell';
import { DashboardPage } from './pages/Dashboard';
import { AdminsPage } from './pages/AdminsPage';
import { RolesPage } from './pages/RolesPage';
import { Login } from './pages/Login';
import { ForgotPassword, ResetPassword } from './pages/PasswordPages';
import { Placeholder } from './pages/Placeholder';
import { Settings } from './pages/Settings';
import { VendorDetailPage } from './pages/VendorDetailPage';
import { VendorNewPage } from './pages/VendorNewPage';
import { VendorsPage } from './pages/VendorsPage';
import { ProductsPage } from './pages/ProductsPage';
import { PlansPage } from './pages/PlansPage';
import { VendorGate } from './vendor/VendorGate';
import { VendorPortal } from './vendor/VendorPortal';
import { VendorOverview, VendorSettingsPage } from './vendor/VendorPages';
import { VendorProductsPage } from './vendor/VendorProductsPage';
import { VendorOrdersPage } from './vendor/VendorOrdersPage';
import { VendorCustomersPage } from './vendor/VendorCustomersPage';
import { VendorSubscriptionPage } from './vendor/VendorSubscriptionPage';
import { VendorStorefrontIntegrationPage } from './vendor/VendorStorefrontIntegrationPage';
import { VendorAnalyticsPage } from './vendor/VendorAnalyticsPage';
import { VendorLibraryPage } from './vendor/VendorLibraryPage';
import { RequireFeature } from './vendor/RequireFeature';
import { PublicStorefront } from './storefront/PublicStorefront';
import { AcceptInvitationPage } from './pages/AcceptInvitationPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { SetupAdminPage } from './pages/SetupAdminPage'; // TEMPORARY: remove after first sign-in

// Providers (ThemeProvider, BrowserRouter) live in main.tsx only. Mounting a second
// <BrowserRouter> here made React Router throw and left the page blank.
export function App() {
  return (
    <Routes>
      <Route path="/s/:slug" element={<PublicStorefront />} />
      <Route path="/accept-invitation" element={<AcceptInvitationPage />} />
      <Route element={<VendorGate />}>
        <Route path="/vendor" element={<VendorPortal />}>
          <Route index element={<VendorOverview />} />
          <Route path="products" element={<RequireFeature feature="products"><VendorProductsPage /></RequireFeature>} />
          <Route path="orders" element={<RequireFeature feature="orders"><VendorOrdersPage /></RequireFeature>} />
          <Route path="customers" element={<RequireFeature feature="customers"><VendorCustomersPage /></RequireFeature>} />
          <Route path="analytics" element={<RequireFeature feature="analytics.basic"><VendorAnalyticsPage /></RequireFeature>} />
          <Route path="library" element={<RequireFeature feature="business_library"><VendorLibraryPage /></RequireFeature>} />
          <Route path="settings" element={<VendorSettingsPage />} />
          <Route path="subscription" element={<VendorSubscriptionPage />} />
          <Route path="storefront-integration" element={<RequireFeature feature="storefront.bespoke"><VendorStorefrontIntegrationPage /></RequireFeature>} />
        </Route>
      </Route>
      <Route path="/login" element={<Login />} />
      <Route path="/setup" element={<SetupAdminPage />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route element={<AuthGate />}>
        <Route path="/" element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="vendors" element={<VendorsPage />} />
          <Route path="vendors/new" element={<VendorNewPage />} />
          <Route path="vendors/:id" element={<VendorDetailPage />} />
          <Route path="vendors/onboarding" element={<OnboardingPage />} />
          <Route
            path="vendors/approvals"
            element={<Placeholder title="Vendor Approvals" phase="Phase 3" />}
          />
          <Route path="products" element={<ProductsPage />} />
          <Route path="plans" element={<PlansPage />} />
          <Route
            path="storefronts"
            element={<Placeholder title="Storefronts" phase="Phase 5 – Product and media management" />}
          />
          <Route path="orders" element={<Placeholder title="Orders" phase="A later phase" />} />
          <Route
            path="notifications"
            element={<Placeholder title="Notifications" phase="Phase 7 – Monitoring and notifications" />}
          />
          <Route
            path="admin-management"
            element={<Placeholder title="Admin management" phase="Phase 8 – Settings and exports" />}
          />
          <Route path="admins" element={<AdminsPage />} />
          <Route path="roles" element={<RolesPage />} />
          <Route path="audit" element={<Placeholder title="Audit Logs" phase="Phase 5" />} />
          <Route
            path="activity"
            element={<Placeholder title="Activity Log" phase="Phase 7 – Monitoring and notifications" />}
          />
          <Route path="help" element={<Placeholder title="Help and support" phase="A later phase" />} />
          <Route path="settings" element={<Settings />} />
          <Route path="settings/:section" element={<Settings />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
