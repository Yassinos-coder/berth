import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { AppShell } from '@/layout/AppShell';
import { RequireAuth } from '@/layout/RequireAuth';
import { useBrandingHead } from '@/hooks/useBranding';

// One chunk per page, so opening the panel never downloads the terminal or the settings.
const LoginPage = lazy(() => import('@/pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const OnboardingPage = lazy(() => import('@/pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage })));
const AcceptInvitePage = lazy(() => import('@/pages/AcceptInvitePage').then((m) => ({ default: m.AcceptInvitePage })));
const ForgotPasswordPage = lazy(() => import('@/pages/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => import('@/pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })));
const DashboardPage = lazy(() => import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ServicesPage = lazy(() => import('@/pages/ServicesPage').then((m) => ({ default: m.ServicesPage })));
const NewServicePage = lazy(() => import('@/pages/NewServicePage').then((m) => ({ default: m.NewServicePage })));
const ServiceDetailPage = lazy(() => import('@/pages/ServiceDetailPage').then((m) => ({ default: m.ServiceDetailPage })));
const ServersPage = lazy(() => import('@/pages/ServersPage').then((m) => ({ default: m.ServersPage })));
const ServerDetailPage = lazy(() => import('@/pages/ServerDetailPage').then((m) => ({ default: m.ServerDetailPage })));
const ProxyHostsPage = lazy(() => import('@/pages/ProxyHostsPage').then((m) => ({ default: m.ProxyHostsPage })));
const DeploymentsPage = lazy(() => import('@/pages/DeploymentsPage').then((m) => ({ default: m.DeploymentsPage })));
const TemplatesPage = lazy(() => import('@/pages/TemplatesPage').then((m) => ({ default: m.TemplatesPage })));
const TeamPage = lazy(() => import('@/pages/TeamPage').then((m) => ({ default: m.TeamPage })));
const SettingsPage = lazy(() => import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const AdvisorPage = lazy(() => import('@/pages/AdvisorPage').then((m) => ({ default: m.AdvisorPage })));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));
const PublicStatusPage = lazy(() => import('@/pages/PublicStatusPage').then((m) => ({ default: m.PublicStatusPage })));
const IncidentsPage = lazy(() => import('@/pages/IncidentsPage').then((m) => ({ default: m.IncidentsPage })));
const BackupsPage = lazy(() => import('@/pages/BackupsPage').then((m) => ({ default: m.BackupsPage })));
const ConnectPage = lazy(() => import('@/pages/ConnectPage').then((m) => ({ default: m.ConnectPage })));
const OAuthAuthorizePage = lazy(() => import('@/pages/OAuthAuthorizePage').then((m) => ({ default: m.OAuthAuthorizePage })));
const SsoStartPage = lazy(() => import('@/pages/SsoStartPage').then((m) => ({ default: m.SsoStartPage })));
const SsoCallbackPage = lazy(() => import('@/pages/SsoCallbackPage').then((m) => ({ default: m.SsoCallbackPage })));

export function App() {
  useBrandingHead();
  return (
    <Suspense fallback={<div className="bg-background min-h-screen" />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/sso/start" element={<SsoStartPage />} />
        <Route path="/sso/callback" element={<SsoCallbackPage />} />
        <Route path="/setup" element={<OnboardingPage />} />
        <Route path="/onboarding" element={<Navigate to="/setup" replace />} />
        <Route path="/accept-invite" element={<AcceptInvitePage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/status/:slug" element={<PublicStatusPage />} />
        <Route
          path="/oauth/authorize"
          element={
            <RequireAuth>
              <OAuthAuthorizePage />
            </RequireAuth>
          }
        />
        <Route
          path="/connect"
          element={
            <RequireAuth>
              <ConnectPage />
            </RequireAuth>
          }
        />

        <Route
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="services" element={<ServicesPage />} />
          <Route path="services/new" element={<NewServicePage />} />
          <Route path="services/:id" element={<ServiceDetailPage />} />
          <Route path="servers" element={<ServersPage />} />
          <Route path="servers/:id" element={<ServerDetailPage />} />
          <Route path="proxy-hosts" element={<ProxyHostsPage />} />
          <Route path="deployments" element={<DeploymentsPage />} />
          <Route path="incidents" element={<IncidentsPage />} />
          <Route path="backups" element={<BackupsPage />} />
          <Route path="templates" element={<TemplatesPage />} />
          <Route path="advisor" element={<AdvisorPage />} />
          <Route path="team" element={<TeamPage />} />
          <Route path="settings/:section?" element={<SettingsPage />} />
        </Route>

        <Route path="/404" element={<NotFoundPage />} />
        <Route path="*" element={<Navigate to="/404" replace />} />
      </Routes>
    </Suspense>
  );
}
