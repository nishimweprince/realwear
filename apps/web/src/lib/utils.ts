import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(value?: string | null, includeTime = true) {
  if (!value) return "Not yet";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    ...(includeTime
      ? { hour: "numeric" as const, minute: "2-digit" as const }
      : {}),
  }).format(new Date(value));
}

export function formatDuration(start?: string | null, end?: string | null) {
  if (!start || !end) return "—";
  const seconds = Math.max(
    0,
    Math.floor((new Date(end).getTime() - new Date(start).getTime()) / 1000),
  );
  const minutes = Math.floor(seconds / 60);
  return minutes + "m " + String(seconds % 60).padStart(2, "0") + "s";
}

export function initials(firstName: string, lastName: string) {
  return (firstName.charAt(0) + lastName.charAt(0)).toUpperCase();
}

const END_REASON_LABELS: Record<string, string> = {
  host_ended: "Ended by the host",
  host_cancelled: "Cancelled by the host before anyone joined",
  last_participant_left: "Ended after every participant left",
  media_connection_aborted:
    "Ended — the media connection could not reach the network (likely a blocked network path)",
  media_room_finished: "Ended — the media room closed",
  no_invitees_remaining: "No invitee accepted before the ring expired",
  provider_setup_failed: "Failed to set up the media room",
  reconciled_stale:
    "Automatically closed after going quiet — the call likely ended without the app being told",
  admin_force_ended: "Force-ended by an administrator",
};

export function describeEndReason(reason?: string | null) {
  if (!reason) return "Session closed";
  return END_REASON_LABELS[reason] ?? reason;
}
