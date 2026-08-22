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
      <div className="relative grid size-8 place-items-center rounded-md border border-[#c59c78] bg-[#2f2924] text-sm font-medium text-white">
        FL
        <span className="absolute -bottom-1 -right-1 size-2 rounded-full border border-[#2f2924] bg-[#c1844c]" />
      </div>
      <div>
        <div
          className={
            compact
              ? "text-base font-medium text-[#2f2924]"
              : "text-lg font-medium text-white"
          }
        >
          FIELDLINE
        </div>
        <div
          className={
            compact
              ? "equipment-label mt-1 text-[#73675d]"
              : "equipment-label mt-1 text-[#d6c8bc]"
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
    <div className="flex h-full flex-col bg-[#2f2924] p-4">
      <PlatformMark />
      <div className="mt-5 border-y border-[#594b40] py-3">
        <div className="equipment-label text-[#c9b7a8]">Trust boundary</div>
        <div className="mt-1 text-[13px] text-white">
          Platform administration
        </div>
        <div className="mt-0.5 text-[11px] leading-4 text-[#c9b7a8]">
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
                  "flex min-h-9 items-center gap-3 rounded-md border px-3 text-[13px] transition-colors",
                  isActive
                    ? "border-[#9a6738] bg-[#6e4b2f] text-white"
                    : "border-transparent text-[#ded2c8] hover:bg-[#473c33] hover:text-white",
                )
              }
            >
              <item.icon size={17} aria-hidden />
              {item.label}
            </NavLink>
          ))}
      </nav>
      {user && (
        <div className="border-t border-[#594b40] pt-4">
          <div className="flex items-center gap-3">
            <div className="grid size-8 shrink-0 place-items-center rounded-full border border-[#7a6656] bg-[#473c33] text-[12px] text-white">
              {initials(user.firstName, user.lastName)}
            </div>
            <div className="min-w-0">
              <p className="truncate text-[13px] text-white">
                {user.firstName} {user.lastName}
              </p>
              <p className="truncate text-[11px] text-[#c9b7a8]">
                {user.roles.join(", ")}
              </p>
            </div>
          </div>
          <Button
            variant="quiet"
            size="sm"
            className="mt-3 w-full border-[#594b40] text-[#ded2c8] hover:bg-[#473c33] hover:text-white"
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
    <div className="min-h-screen bg-[#f7f5f2]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[260px] lg:block">
        <PlatformSidebar />
      </aside>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#dfd7d0] bg-white px-4 lg:hidden">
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
            <Dialog.Overlay className="fixed inset-0 z-40 bg-[#2f2924]/40" />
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
        <div className="hidden h-11 items-center justify-between border-b border-[#dfd7d0] bg-white px-7 lg:flex">
          <span className="equipment-label text-[#73675d]">
            Operator context · tenant content unavailable
          </span>
          <span className="flex items-center gap-2 text-[11px] text-[#73675d]">
            <span className="size-2 rounded-full bg-[#9a6738]" aria-hidden />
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
