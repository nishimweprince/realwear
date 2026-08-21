/* oxlint-disable react/only-export-components -- route-level lazy components are intentionally colocated with the router */
import { lazy } from "react";
import { Navigate, createBrowserRouter } from "react-router-dom";
import { PermissionRoute, ProtectedLayout } from "./route-guards";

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

export const router = createBrowserRouter([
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
