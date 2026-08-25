import * as Dialog from "@radix-ui/react-dialog";
import {
  ChevronDown,
  ContactRound,
  Boxes,
  History,
  LayoutDashboard,
  Mail,
  Menu,
  RadioTower,
  ScrollText,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useState } from "react";
import { cn, initials } from "../../lib/utils";
import { useAuth } from "../../features/auth/auth-context";
import { InvitationCenter } from "../../features/calls/invitation-center";
import { ActiveConsultationDock } from "../../features/calls/active-consultation-dock";
import { Button } from "../ui/button";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api/client";

type NavLeaf = {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  permission?: string;
};
type NavGroup = {
  label: string;
  icon: typeof LayoutDashboard;
  children: NavLeaf[];
};
type NavEntry = NavLeaf | NavGroup;

function isGroup(entry: NavEntry): entry is NavGroup {
  return "children" in entry;
}

const navigation: NavEntry[] = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  {
    to: "/messages",
    label: "Messages",
    icon: Mail,
    permission: "message.read",
  },
  { to: "/security", label: "Security", icon: ShieldCheck },
  { to: "/users", label: "People", icon: Users, permission: "user.read" },
  { to: "/roles", label: "Roles", icon: ShieldCheck, permission: "role.read" },
  {
    label: "Contacts",
    icon: ContactRound,
    children: [
      {
        to: "/contacts",
        label: "All contacts",
        icon: ContactRound,
        permission: "contact.read",
      },
      {
        to: "/contact-groups",
        label: "Groups",
        icon: Boxes,
        permission: "contactGroup.read",
      },
    ],
  },
  {
    to: "/devices",
    label: "Devices",
    icon: RadioTower,
    permission: "device.read",
  },
  {
    to: "/calls",
    label: "Consultations",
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

function ProductMark({ compact = false }: { compact?: boolean }) {
  return (
    <div>
      <div
        className={
          compact
            ? "text-lg font-medium text-[#173b57]"
            : "text-lg font-medium text-white"
        }
      >
        FIELDLINE
      </div>
      <div
        className={
          compact
            ? "equipment-label mt-1 text-[#667987]"
            : "equipment-label mt-1 text-[#9eabc0]"
        }
      >
        Control plane
      </div>
    </div>
  );
}

function navLinkClassName(isActive: boolean, nested = false) {
  return cn(
    "group flex min-h-9 items-center gap-3 rounded-md border text-[13px] font-normal transition-colors",
    // Nested items keep the same outer width as top-level items (indenting
    // via the container instead shrinks the whole row, which reads as a
    // narrower, misaligned button rather than a nested one).
    nested ? "pl-7 pr-3" : "px-3",
    isActive
      ? "border-[#4e7895] bg-[#2b6083] text-white w-full"
      : "border-transparent text-[#c2d1db] hover:bg-[#285a7d] hover:text-white w-full",
  );
}

function NavGroupItem({
  group,
  onNavigate,
}: {
  group: NavGroup;
  onNavigate?: () => void;
}) {
  const { pathname } = useLocation();
  const containsActiveChild = group.children.some((child) =>
    pathname.startsWith(child.to),
  );
  const [open, setOpen] = useState(containsActiveChild);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className={navLinkClassName(containsActiveChild && !open)}
      >
        <group.icon size={17} aria-hidden />
        <span className="flex-1 text-left">{group.label}</span>
        <ChevronDown
          size={15}
          aria-hidden
          className={cn("transition-transform", open && "rotate-180")}
        />
      </button>
      {open && (
        <div className="mt-1 space-y-1">
          {group.children.map((child) => (
            <NavLink
              key={child.to}
              to={child.to}
              onClick={onNavigate}
              className={({ isActive }) => navLinkClassName(isActive, true)}
            >
              <child.icon size={16} aria-hidden />
              {child.label}
            </NavLink>
          ))}
        </div>
      )}
    </div>
  );
}

function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth();
  const unread = useQuery({
    queryKey: ["messaging", "unread"],
    enabled: Boolean(user?.permissions.includes("message.read")),
    queryFn: async () =>
      (await api.get<{ count: number }>("/messaging/unread-count")).data,
  });
  const visible = (permission?: string) =>
    !permission || user?.permissions.includes(permission);
  return (
    <nav
      className="mt-7 min-h-0 flex-1 space-y-1 overflow-y-auto"
      aria-label="Primary navigation"
    >
      {navigation.map((entry) => {
        if (isGroup(entry)) {
          const children = entry.children.filter((child) =>
            visible(child.permission),
          );
          if (children.length === 0) return null;
          return (
            <NavGroupItem
              key={entry.label}
              group={{ ...entry, children }}
              onNavigate={onNavigate}
            />
          );
        }
        if (!visible(entry.permission)) return null;
        return (
          <NavLink
            key={entry.to}
            to={entry.to}
            end={entry.to === "/"}
            onClick={onNavigate}
            className={({ isActive }) => navLinkClassName(isActive)}
          >
            <entry.icon size={17} aria-hidden />
            <span className="flex-1">{entry.label}</span>
            {entry.to === "/messages" && Boolean(unread.data?.count) && (
              <span className="grid min-w-5 place-items-center rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] font-medium text-white">
                {unread.data!.count > 99 ? "99+" : unread.data!.count}
              </span>
            )}
          </NavLink>
        );
      })}
    </nav>
  );
}

function UserPanel() {
  const { user, logout } = useAuth();
  if (!user) return null;
  return (
    <div className="border-t border-[#426b86] pt-4">
      <div className="flex items-center gap-3">
        <div className="grid size-8 shrink-0 place-items-center rounded-full border border-[#668ba3] bg-[#2b6083] text-[12px] font-normal text-white">
          {initials(user.firstName, user.lastName)}
        </div>
        <div className="min-w-0">
          <p className="truncate text-[13px] font-normal text-white">
            {user.firstName} {user.lastName}
          </p>
          <p className="truncate text-[11px] text-[#aec3d0]">
            {user.roles.join(", ")}
          </p>
        </div>
      </div>
      <Button
        variant="quiet"
        size="sm"
        className="mt-3 w-full border-[#426b86] text-[#c2d1db] hover:bg-[#2b6083] hover:text-white"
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
    <div className="flex h-full flex-col bg-[#1f4d6b] p-4">
      <ProductMark />
      <div className="mt-5 border-y border-[#426b86] py-3">
        <div className="equipment-label text-[#a3bac9]">Workspace</div>
        <div className="mt-1 truncate text-[13px] font-normal text-white">
          {user?.organizationName}
        </div>
        <div className="mt-0.5 text-[11px] text-[#aec3d0]">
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
  const { pathname } = useLocation();
  const inLiveConsultation = /^\/calls\/[^/]+\/live$/.test(pathname);
  const inMessages = pathname === "/messages";
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  return (
    <div
      className={cn(
        "bg-[#f6f9fb]",
        inMessages ? "h-dvh overflow-hidden" : "min-h-screen",
      )}
    >
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] lg:block">
        <SidebarContent />
      </aside>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#d7e1e8] bg-white px-4 lg:hidden">
        <ProductMark compact />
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
            <Dialog.Overlay className="fixed inset-0 z-40 bg-[#173b57]/35" />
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
      <main
        className={cn(
          "lg:pl-[248px]",
          inMessages
            ? "h-[calc(100dvh-3.5rem)] min-h-0 overflow-hidden lg:h-dvh"
            : "min-h-screen",
        )}
      >
        <div className="hidden h-11 items-center justify-between border-b border-[#d7e1e8] bg-white px-7 lg:flex">
          <span className="equipment-label text-[#667987]">
            Secure field consultation workspace
          </span>
          <span className="flex items-center gap-2 text-[11px] text-[#667987]">
            <span className="size-2 rounded-full bg-[#4f8795]" aria-hidden />
            Signed in to {user?.organizationName}
          </span>
        </div>
        <div
          className={cn(
            "mx-auto w-full max-w-[1480px] px-4 sm:px-6 lg:px-8",
            inMessages
              ? "flex h-full min-h-0 flex-col overflow-hidden py-3 sm:py-4 lg:h-[calc(100dvh-2.75rem)]"
              : "py-5 sm:py-7",
          )}
        >
          {!inLiveConsultation && <InvitationCenter />}
          {inMessages ? (
            <div className="min-h-0 flex-1">
              <Outlet />
            </div>
          ) : (
            <Outlet />
          )}
        </div>
      </main>
      <ActiveConsultationDock />
    </div>
  );
}
