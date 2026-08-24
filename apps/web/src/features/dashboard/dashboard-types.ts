import type { Readiness } from "../../api/types";

export interface DashboardSummary {
  generatedAt: string;
  range: {
    key: "7d" | "30d" | "90d";
    days: number;
    timezone: string;
    start: string;
    end: string;
    previousStart: string;
  };
  audience: {
    roles: string[];
    emphasis: "administration" | "operations" | "read_only";
  };
  sections: {
    consultations?: {
      current: number;
      previous: number;
      changePercent: number | null;
      activeNow: number;
      outcomes: { completed: number; failed: number; inProgress: number };
      medianDurationSeconds: number | null;
      medianResponseSeconds: number | null;
      activity: Array<{
        date: string;
        started: number;
        completed: number;
        failed: number;
      }>;
    };
    devices?: {
      online: number;
      offline: number;
      unprovisioned: number;
      total: number;
      availabilityPercent: number | null;
    };
    people?: { active: number; invited: number; disabled: number };
    directory?: {
      contacts?: number;
      linkedContacts?: number;
      groups?: number;
    };
    messaging?: {
      current: number;
      previous: number;
      changePercent: number | null;
      activeConversations: number;
      unread: number;
    };
    assets?: {
      ready: number;
      failed: number;
      captured: number;
      readyBytes: string;
    };
    readiness?: Readiness;
    audit?: Array<{
      id: string;
      action: string;
      targetType: string;
      targetId: string | null;
      createdAt: string;
    }>;
  };
  attention: Array<{
    severity: "critical" | "warning" | "info";
    label: string;
    detail: string;
    href: string;
  }>;
  definitions: Array<{ key: string; description: string }>;
}
