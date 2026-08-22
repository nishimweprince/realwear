import * as Dialog from "@radix-ui/react-dialog";
import {
  Activity,
  Building2,
  Gauge,
  Menu,
  ScrollText,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { Button } from "../components/ui/button";
import { initials, cn } from "../lib/utils";
import { usePlatformAuth } from "./auth/platform-auth-context";

const navigation = [
  {
    to: "/platform",
    label: "Overview",
    icon: Gauge,
    permission: "platform.metrics.read",
  },
  {
    to: "/platform/organizations",
    label: "Organizations",
    icon: Building2,
    permission: "tenant.read",
  },
  {
    to: "/platform/users",
    label: "Platform people",
    icon: Users,
    permission: "platform.user.manage",
  },
  {
    to: "/platform/roles",
    label: "Platform roles",
    icon: ShieldCheck,
    permission: "platform.user.manage",
  },
  {
    to: "/platform/operations",
    label: "Operations",
    icon: Activity,
    permission: "platform.metrics.read",
  },
  {
    to: "/platform/audit",
    label: "Platform audit",
    icon: ScrollText,
    permission: "platform.audit.read",
  },
];

function PlatformMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <div className="relative grid size-8 place-items-center rounded-md border border-[#7391a5] text-white">
        <span className="absolute -right-1 top-1/2 h-px w-2 bg-[#83b6c3]" />
        <span className="text-base font-medium">FL</span>
      </div>
      <div>
        <div
          className={
            compact
              ? "text-base font-medium text-[#173b57]"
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
          Platform operations
        </div>
      </div>
    </div>
  );
}

function PlatformSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = usePlatformAuth();
  return (
    <div className="flex h-full flex-col bg-[#1f4d6b] p-4">
      <PlatformMark />
      <div className="mt-5 border-y border-[#426b86] py-3">
        <div className="equipment-label text-[#a3bac9]">Trust boundary</div>
        <div className="mt-1 text-[13px] font-normal text-white">
          Platform administration
        </div>
        <div className="mt-0.5 text-[11px] leading-4 text-[#aec3d0]">
          Metadata and lifecycle controls only
        </div>
      </div>
      <nav
        className="mt-6 min-h-0 flex-1 space-y-1 overflow-y-auto"
        aria-label="Platform navigation"
      >
        {navigation
          .filter((item) => user?.permissions.includes(item.permission))
          .map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/platform"}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  "flex min-h-9 items-center gap-3 rounded-md border px-3 text-[13px] font-normal transition-colors",
                  isActive
                    ? "border-[#4e7895] bg-[#2b6083] text-white"
                    : "border-transparent text-[#c2d1db] hover:bg-[#285a7d] hover:text-white",
                )
              }
            >
              <item.icon size={17} aria-hidden />
              {item.label}
            </NavLink>
          ))}
      </nav>
      {user && (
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
      )}
    </div>
  );
}

export function PlatformShell() {
  const { user } = usePlatformAuth();
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen bg-[#f6f9fb]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[260px] lg:block">
        <PlatformSidebar />
      </aside>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#d7e1e8] bg-white px-4 lg:hidden">
        <PlatformMark compact />
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Trigger asChild>
            <Button
              variant="secondary"
              size="icon"
              aria-label="Open platform navigation"
            >
              <Menu size={19} />
            </Button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-[#173b57]/35" />
            <Dialog.Content className="fixed inset-y-0 left-0 z-50 w-[min(88vw,330px)]">
              <Dialog.Title className="sr-only">
                Platform navigation
              </Dialog.Title>
              <Dialog.Close className="absolute right-3 top-3 z-10 grid size-9 place-items-center rounded-md text-white hover:bg-white/10">
                <X size={18} />
                <span className="sr-only">Close navigation</span>
              </Dialog.Close>
              <PlatformSidebar onNavigate={() => setOpen(false)} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </header>
      <main className="min-h-screen lg:pl-[260px]">
        <div className="hidden h-11 items-center justify-between border-b border-[#d7e1e8] bg-white px-7 lg:flex">
          <span className="equipment-label text-[#667987]">
            Operator context · tenant content unavailable
          </span>
          <span className="flex items-center gap-2 text-[11px] text-[#667987]">
            <span className="size-2 rounded-full bg-[#4f8795]" aria-hidden />
            Signed in as {user?.email}
          </span>
        </div>
        <div className="mx-auto w-full max-w-[1480px] px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
