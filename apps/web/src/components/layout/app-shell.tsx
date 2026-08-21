import * as Dialog from "@radix-ui/react-dialog";
import {
  ContactRound,
  Boxes,
  History,
  LayoutDashboard,
  Menu,
  RadioTower,
  ScrollText,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { NavLink, Outlet } from "react-router-dom";
import { useState } from "react";
import { cn, initials } from "../../lib/utils";
import { useAuth } from "../../features/auth/auth-context";
import { Button } from "../ui/button";

const navigation = [
  { to: "/", label: "Readiness", icon: LayoutDashboard },
  { to: "/users", label: "People", icon: Users, permission: "user.read" },
  { to: "/roles", label: "Roles", icon: ShieldCheck, permission: "role.read" },
  {
    to: "/contacts",
    label: "Contacts",
    icon: ContactRound,
    permission: "contact.read",
  },
  {
    to: "/contact-groups",
    label: "Contact groups",
    icon: Boxes,
    permission: "contactGroup.read",
  },
  {
    to: "/devices",
    label: "Devices",
    icon: RadioTower,
    permission: "device.read",
  },
  {
    to: "/calls",
    label: "Call history",
    icon: History,
    permission: "call.view",
  },
  {
    to: "/audit",
    label: "Audit log",
    icon: ScrollText,
    permission: "audit.read",
  },
  {
    to: "/settings",
    label: "Organization",
    icon: Settings,
    permission: "organization.read",
  },
];

function ProductMark() {
  return (
    <div className="flex items-center gap-3">
      <div className="relative grid size-9 place-items-center border border-[#6e7c96] text-white">
        <span className="absolute -right-1 top-1/2 h-px w-2 bg-[#3b9fb8]" />
        <span className="font-display text-lg font-semibold tracking-wider">
          VC
        </span>
      </div>
      <div>
        <div className="font-display text-xl font-semibold leading-none tracking-[.04em] text-white">
          FIELDLINE
        </div>
        <div className="equipment-label mt-1 text-[#9eabc0]">Control plane</div>
      </div>
    </div>
  );
}

function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth();
  return (
    <nav className="mt-8 flex-1 space-y-1" aria-label="Primary navigation">
      {navigation
        .filter(
          (item) =>
            !item.permission || user?.permissions.includes(item.permission),
        )
        .map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/"}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                "group flex min-h-10 items-center gap-3 rounded-md border px-3 text-sm font-semibold transition-colors",
                isActive
                  ? "border-[#4a6085] bg-[#223353] text-white"
                  : "border-transparent text-[#b8c3d4] hover:bg-[#1c2b48] hover:text-white",
              )
            }
          >
            <item.icon size={17} aria-hidden />
            {item.label}
          </NavLink>
        ))}
    </nav>
  );
}

function UserPanel() {
  const { user, logout } = useAuth();
  if (!user) return null;
  return (
    <div className="border-t border-[#34435f] pt-4">
      <div className="flex items-center gap-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-full border border-[#536480] bg-[#223353] font-semibold text-white">
          {initials(user.firstName, user.lastName)}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">
            {user.firstName} {user.lastName}
          </p>
          <p className="truncate text-xs text-[#9eabc0]">
            {user.roles.join(", ")}
          </p>
        </div>
      </div>
      <Button
        variant="quiet"
        size="sm"
        className="mt-3 w-full border-[#34435f] text-[#b8c3d4] hover:bg-[#223353] hover:text-white"
        onClick={() => void logout()}
      >
        Sign out
      </Button>
    </div>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth();
  return (
    <div className="flex h-full flex-col bg-[#14213d] p-4">
      <ProductMark />
      <div className="mt-5 border-y border-[#34435f] py-3">
        <div className="equipment-label text-[#8290a7]">Workspace</div>
        <div className="mt-1 truncate text-sm font-semibold text-white">
          {user?.organizationName}
        </div>
        <div className="mono mt-0.5 text-[11px] text-[#8fa0ba]">
          {user?.organizationSlug}
        </div>
      </div>
      <Navigation onNavigate={onNavigate} />
      <UserPanel />
    </div>
  );
}

export function AppShell() {
  const { user } = useAuth();
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  return (
    <div className="min-h-screen bg-[#f4f7fa]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] lg:block">
        <SidebarContent />
      </aside>
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[#d9e0e8] bg-white px-4 lg:hidden">
        <ProductMarkMobile />
        <Dialog.Root
          open={mobileNavigationOpen}
          onOpenChange={setMobileNavigationOpen}
        >
          <Dialog.Trigger asChild>
            <Button
              variant="secondary"
              size="icon"
              aria-label="Open navigation"
            >
              <Menu size={19} />
            </Button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-[#14213d]/40" />
            <Dialog.Content className="fixed inset-y-0 left-0 z-50 w-[min(85vw,320px)]">
              <Dialog.Title className="sr-only">Navigation</Dialog.Title>
              <Dialog.Close className="absolute right-3 top-3 z-10 grid size-9 place-items-center rounded-md text-white hover:bg-white/10">
                <X size={18} />
                <span className="sr-only">Close navigation</span>
              </Dialog.Close>
              <SidebarContent
                onNavigate={() => setMobileNavigationOpen(false)}
              />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </header>
      <main className="min-h-screen lg:pl-[248px]">
        <div className="hidden h-12 items-center justify-between border-b border-[#d9e0e8] bg-white px-7 lg:flex">
          <span className="equipment-label text-[#66748c]">
            Administrative control plane · Phase 1
          </span>
          <span className="flex items-center gap-2 text-xs text-[#66748c]">
            <span className="size-2 rounded-full bg-[#3b9fb8]" aria-hidden />
            Signed in to {user?.organizationName}
          </span>
        </div>
        <div className="mx-auto w-full max-w-[1480px] px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

function ProductMarkMobile() {
  return (
    <div>
      <div className="font-display text-xl font-semibold leading-none tracking-[.04em]">
        FIELDLINE
      </div>
      <div className="equipment-label mt-1 text-[#66748c]">Control plane</div>
    </div>
  );
}
