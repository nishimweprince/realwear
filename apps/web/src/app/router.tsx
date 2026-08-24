/* oxlint-disable react/only-export-components -- route-level lazy components are intentionally colocated with the router */
import { lazy } from "react";
import { Navigate, createBrowserRouter } from "react-router-dom";
import { PermissionRoute, ProtectedLayout } from "./route-guards";
import {
  PlatformPermissionRoute,
  PlatformProtectedLayout,
} from "../platform/platform-route-guards";

const LoginPage = lazy(() =>
  import("../features/auth/login-page").then((module) => ({
    default: module.LoginPage,
  })),
);
const ForgotPasswordPage = lazy(() =>
  import("../features/auth/forgot-password-page").then((module) => ({
    default: module.ForgotPasswordPage,
  })),
);
const ResetPasswordPage = lazy(() =>
  import("../features/auth/reset-password-page").then((module) => ({
    default: module.ResetPasswordPage,
  })),
);
const AcceptInvitationPage = lazy(() =>
  import("../features/auth/accept-invitation-page").then((module) => ({
    default: module.AcceptInvitationPage,
  })),
);
const AccountSecurityPage = lazy(() =>
  import("../features/auth/account-security-page").then((module) => ({
    default: module.AccountSecurityPage,
  })),
);
const DeviceSetupPage = lazy(() =>
  import("../features/device-setup/device-setup-page").then((module) => ({
    default: module.DeviceSetupPage,
  })),
);
const DashboardPage = lazy(() =>
  import("../features/dashboard/dashboard-page").then((module) => ({
    default: module.DashboardPage,
  })),
);
const MessagesPage = lazy(() =>
  import("../features/messaging/messages-page").then((module) => ({
    default: module.MessagesPage,
  })),
);
const UsersPage = lazy(() =>
  import("../features/users/users-page").then((module) => ({
    default: module.UsersPage,
  })),
);
const RolesPage = lazy(() =>
  import("../features/roles/roles-page").then((module) => ({
    default: module.RolesPage,
  })),
);
const RolePermissionsPage = lazy(() =>
  import("../features/roles/role-permissions-page").then((module) => ({
    default: module.RolePermissionsPage,
  })),
);
const ContactsPage = lazy(() =>
  import("../features/contacts/contacts-page").then((module) => ({
    default: module.ContactsPage,
  })),
);
const ContactGroupsPage = lazy(() =>
  import("../features/contact-groups/contact-groups-page").then((module) => ({
    default: module.ContactGroupsPage,
  })),
);
const DevicesPage = lazy(() =>
  import("../features/devices/devices-page").then((module) => ({
    default: module.DevicesPage,
  })),
);
const RegisterDevicePage = lazy(() =>
  import("../features/devices/register-device-page").then((module) => ({
    default: module.RegisterDevicePage,
  })),
);
const CallsPage = lazy(() =>
  import("../features/calls/calls-page").then((module) => ({
    default: module.CallsPage,
  })),
);
const CallDetailPage = lazy(() =>
  import("../features/calls/call-detail-page").then((module) => ({
    default: module.CallDetailPage,
  })),
);
const ConsultationRoomPage = lazy(() =>
  import("../features/calls/consultation-room-page").then((module) => ({
    default: module.ConsultationRoomPage,
  })),
);
const AuditPage = lazy(() =>
  import("../features/audit/audit-page").then((module) => ({
    default: module.AuditPage,
  })),
);
const AuditDetailPage = lazy(() =>
  import("../features/audit/audit-detail-page").then((module) => ({
    default: module.AuditDetailPage,
  })),
);
const SettingsPage = lazy(() =>
  import("../features/settings/settings-page").then((module) => ({
    default: module.SettingsPage,
  })),
);
const PlatformLoginPage = lazy(() =>
  import("../platform/auth/platform-login-page").then((module) => ({
    default: module.PlatformLoginPage,
  })),
);
const PlatformAcceptInvitationPage = lazy(() =>
  import("../platform/auth/platform-accept-invitation-page").then((module) => ({
    default: module.PlatformAcceptInvitationPage,
  })),
);
const PlatformOverviewPage = lazy(() =>
  import("../platform/pages/platform-overview-page").then((module) => ({
    default: module.PlatformOverviewPage,
  })),
);
const PlatformTenantsPage = lazy(() =>
  import("../platform/pages/platform-tenants-page").then((module) => ({
    default: module.PlatformTenantsPage,
  })),
);
const PlatformTenantCreatePage = lazy(() =>
  import("../platform/pages/platform-tenant-create-page").then((module) => ({
    default: module.PlatformTenantCreatePage,
  })),
);
const PlatformTenantDetailPage = lazy(() =>
  import("../platform/pages/platform-tenant-detail-page").then((module) => ({
    default: module.PlatformTenantDetailPage,
  })),
);
const PlatformUsersPage = lazy(() =>
  import("../platform/pages/platform-users-page").then((module) => ({
    default: module.PlatformUsersPage,
  })),
);
const PlatformRolesPage = lazy(() =>
  import("../platform/pages/platform-roles-page").then((module) => ({
    default: module.PlatformRolesPage,
  })),
);
const PlatformRolePermissionsPage = lazy(() =>
  import("../platform/pages/platform-role-permissions-page").then((module) => ({
    default: module.PlatformRolePermissionsPage,
  })),
);
const PlatformOperationsPage = lazy(() =>
  import("../platform/pages/platform-operations-page").then((module) => ({
    default: module.PlatformOperationsPage,
  })),
);
const PlatformAuditPage = lazy(() =>
  import("../platform/pages/platform-audit-page").then((module) => ({
    default: module.PlatformAuditPage,
  })),
);
const PlatformAuditDetailPage = lazy(() =>
  import("../platform/pages/platform-audit-detail-page").then((module) => ({
    default: module.PlatformAuditDetailPage,
  })),
);
const PlatformSecurityPage = lazy(() =>
  import("../platform/pages/platform-security-page").then((module) => ({
    default: module.PlatformSecurityPage,
  })),
);

export const router = createBrowserRouter([
  { path: "/platform/login", element: <PlatformLoginPage /> },
  {
    path: "/platform/accept-invitation",
    element: <PlatformAcceptInvitationPage />,
  },
  {
    path: "/platform",
    element: <PlatformProtectedLayout />,
    children: [
      {
        index: true,
        element: (
          <PlatformPermissionRoute permission="platform.metrics.read">
            <PlatformOverviewPage />
          </PlatformPermissionRoute>
        ),
      },
      {
        path: "organizations",
        element: (
          <PlatformPermissionRoute permission="tenant.read">
            <PlatformTenantsPage />
          </PlatformPermissionRoute>
        ),
      },
      {
        path: "organizations/new",
        element: (
          <PlatformPermissionRoute permission="tenant.create">
            <PlatformTenantCreatePage />
          </PlatformPermissionRoute>
        ),
      },
      {
        path: "organizations/:id",
        element: (
          <PlatformPermissionRoute permission="tenant.read">
            <PlatformTenantDetailPage />
          </PlatformPermissionRoute>
        ),
      },
      {
        path: "users",
        element: (
          <PlatformPermissionRoute permission="platform.user.manage">
            <PlatformUsersPage />
          </PlatformPermissionRoute>
        ),
      },
      {
        path: "roles",
        element: (
          <PlatformPermissionRoute permission="platform.user.manage">
            <PlatformRolesPage />
          </PlatformPermissionRoute>
        ),
      },
      {
        path: "roles/:id/permissions",
        element: (
          <PlatformPermissionRoute permission="platform.user.manage">
            <PlatformRolePermissionsPage />
          </PlatformPermissionRoute>
        ),
      },
      {
        path: "operations",
        element: (
          <PlatformPermissionRoute permission="platform.metrics.read">
            <PlatformOperationsPage />
          </PlatformPermissionRoute>
        ),
      },
      {
        path: "audit",
        element: (
          <PlatformPermissionRoute permission="platform.audit.read">
            <PlatformAuditPage />
          </PlatformPermissionRoute>
        ),
      },
      {
        path: "audit/:id",
        element: (
          <PlatformPermissionRoute permission="platform.audit.read">
            <PlatformAuditDetailPage />
          </PlatformPermissionRoute>
        ),
      },
      { path: "security", element: <PlatformSecurityPage /> },
      { path: "*", element: <Navigate to="/platform" replace /> },
    ],
  },
  { path: "/login", element: <LoginPage /> },
  { path: "/forgot-password", element: <ForgotPasswordPage /> },
  { path: "/reset-password", element: <ResetPasswordPage /> },
  { path: "/accept-invitation", element: <AcceptInvitationPage /> },
  // Public by design: the enrollment token in the query string is the only
  // credential a device has at this point, so it sits outside ProtectedLayout.
  { path: "/device-setup", element: <DeviceSetupPage /> },
  {
    path: "/",
    element: <ProtectedLayout />,
    children: [
      { index: true, element: <DashboardPage /> },
      {
        path: "messages",
        element: (
          <PermissionRoute permission="message.read">
            <MessagesPage />
          </PermissionRoute>
        ),
      },
      { path: "security", element: <AccountSecurityPage /> },
      {
        path: "users",
        element: (
          <PermissionRoute permission="user.read">
            <UsersPage />
          </PermissionRoute>
        ),
      },
      {
        path: "roles",
        element: (
          <PermissionRoute permission="role.read">
            <RolesPage />
          </PermissionRoute>
        ),
      },
      {
        path: "roles/:roleId/permissions",
        element: (
          <PermissionRoute permission="role.read">
            <RolePermissionsPage />
          </PermissionRoute>
        ),
      },
      {
        path: "contacts",
        element: (
          <PermissionRoute permission="contact.read">
            <ContactsPage />
          </PermissionRoute>
        ),
      },
      {
        path: "contact-groups",
        element: (
          <PermissionRoute permission="contactGroup.read">
            <ContactGroupsPage />
          </PermissionRoute>
        ),
      },
      {
        path: "devices",
        element: (
          <PermissionRoute permission="device.read">
            <DevicesPage />
          </PermissionRoute>
        ),
      },
      {
        path: "devices/register",
        element: (
          <PermissionRoute permission="device.create">
            <RegisterDevicePage />
          </PermissionRoute>
        ),
      },
      {
        path: "calls",
        element: (
          <PermissionRoute permission="call.view">
            <CallsPage />
          </PermissionRoute>
        ),
      },
      {
        path: "calls/:id/live",
        element: (
          <PermissionRoute permission="call.join">
            <ConsultationRoomPage />
          </PermissionRoute>
        ),
      },
      {
        path: "calls/:id",
        element: (
          <PermissionRoute permission="call.view">
            <CallDetailPage />
          </PermissionRoute>
        ),
      },
      {
        path: "audit",
        element: (
          <PermissionRoute permission="audit.read">
            <AuditPage />
          </PermissionRoute>
        ),
      },
      {
        path: "audit/:id",
        element: (
          <PermissionRoute permission="audit.read">
            <AuditDetailPage />
          </PermissionRoute>
        ),
      },
      {
        path: "settings",
        element: (
          <PermissionRoute permission="organization.read">
            <SettingsPage />
          </PermissionRoute>
        ),
      },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);
