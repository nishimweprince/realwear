import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { AuthenticatedUser } from '../auth/auth.types';
import { OrganizationsService } from '../organizations/organizations.service';
import { MessagingService } from '../messaging/messaging.service';
import { DashboardQueryDto } from './dto/dashboard-query.dto';

interface CountRow {
  [key: string]: unknown;
}

const DEFINITIONS = {
  consultations:
    'Consultations created during the selected organization-local date range. Completed maps to ended; failed maps to failed.',
  responseTime:
    'Median elapsed seconds between a consultation invitation being created and receiving a response.',
  duration:
    'Median elapsed seconds between consultation start and end for completed consultations.',
  deviceAvailability:
    'Current online devices divided by currently provisioned online and offline devices.',
  messaging:
    'Persistent workspace messages created during the selected range; unread is scoped to the signed-in user.',
  storage:
    'Aggregate bytes for tenant assets currently in ready state. No durable delivery URLs are included.',
} as const;

export function dashboardWindow(range: '7d' | '30d' | '90d', end = new Date()) {
  const days = Number(range.replace('d', ''));
  const start = new Date(end.getTime() - days * 86_400_000);
  return {
    days,
    end,
    start,
    previousStart: new Date(start.getTime() - days * 86_400_000),
  };
}

export function metricChangePercent(current: number, previous: number) {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

@Injectable()
export class DashboardService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly organizations: OrganizationsService,
    private readonly messaging: MessagingService,
  ) {}

  async summary(user: AuthenticatedUser, query: DashboardQueryDto) {
    const organization = await this.organizations.current(user.organizationId);
    const timezone = query.timezone ?? organization.settings.timezone ?? 'UTC';
    const { days, end, start, previousStart } = dashboardWindow(query.range);
    const permissions = new Set(user.permissions);

    const [
      consultations,
      devices,
      people,
      directory,
      messaging,
      assets,
      readiness,
      audit,
    ] = await Promise.all([
      permissions.has('call.view')
        ? this.consultationMetrics(
            user.organizationId,
            previousStart,
            start,
            end,
            timezone,
          )
        : undefined,
      permissions.has('device.read')
        ? this.deviceMetrics(user.organizationId)
        : undefined,
      permissions.has('user.read')
        ? this.peopleMetrics(user.organizationId)
        : undefined,
      permissions.has('contact.read') || permissions.has('contactGroup.read')
        ? this.directoryMetrics(user.organizationId, permissions)
        : undefined,
      permissions.has('message.read')
        ? this.messagingMetrics(user, previousStart, start, end)
        : undefined,
      permissions.has('asset.view')
        ? this.assetMetrics(user.organizationId, start, end)
        : undefined,
      permissions.has('organization.read')
        ? this.organizations.readiness(user.organizationId)
        : undefined,
      permissions.has('audit.read')
        ? this.recentAudit(user.organizationId)
        : undefined,
    ]);

    const attention: Array<{
      severity: 'critical' | 'warning' | 'info';
      label: string;
      detail: string;
      href: string;
    }> = [];
    if (devices?.offline) {
      attention.push({
        severity: 'warning',
        label: 'Devices offline',
        detail: `${devices.offline} provisioned ${devices.offline === 1 ? 'device is' : 'devices are'} not connected.`,
        href: '/devices',
      });
    }
    if (assets?.failed) {
      attention.push({
        severity: 'critical',
        label: 'Evidence processing failures',
        detail: `${assets.failed} asset ${assets.failed === 1 ? 'requires' : 'require'} review.`,
        href: '/calls',
      });
    }
    if (messaging?.unread) {
      attention.push({
        severity: 'info',
        label: 'Unread messages',
        detail: `${messaging.unread} unread ${messaging.unread === 1 ? 'message' : 'messages'} across your conversations.`,
        href: '/messages',
      });
    }
    if (readiness?.nextAction) {
      attention.push({
        severity: 'warning',
        label: readiness.nextAction.label,
        detail: readiness.nextAction.evidence,
        href: readiness.nextAction.href,
      });
    }

    return {
      generatedAt: end.toISOString(),
      range: {
        key: query.range,
        days,
        timezone,
        start: start.toISOString(),
        end: end.toISOString(),
        previousStart: previousStart.toISOString(),
      },
      audience: {
        roles: user.roles,
        emphasis: user.roles.includes('OrgAdmin')
          ? 'administration'
          : user.roles.includes('Operator')
            ? 'operations'
            : 'read_only',
      },
      sections: {
        consultations,
        devices,
        people,
        directory,
        messaging,
        assets,
        readiness,
        audit,
      },
      attention: attention.slice(0, 6),
      definitions: Object.entries(DEFINITIONS).map(([key, description]) => ({
        key,
        description,
      })),
    };
  }

  private async consultationMetrics(
    organizationId: string,
    previousStart: Date,
    start: Date,
    end: Date,
    timezone: string,
  ) {
    const [summaryRows, activity, medians, invitationMedians] =
      await Promise.all([
        this.dataSource.query<CountRow[]>(
          `SELECT
          COUNT(*) FILTER (WHERE "createdAt" >= $3 AND "createdAt" < $4)::int AS current,
          COUNT(*) FILTER (WHERE "createdAt" >= $2 AND "createdAt" < $3)::int AS previous,
          COUNT(*) FILTER (WHERE status IN ('created', 'ringing', 'active'))::int AS "activeNow",
          COUNT(*) FILTER (WHERE "createdAt" >= $3 AND "createdAt" < $4 AND status = 'ended')::int AS completed,
          COUNT(*) FILTER (WHERE "createdAt" >= $3 AND "createdAt" < $4 AND status = 'failed')::int AS failed,
          COUNT(*) FILTER (WHERE "createdAt" >= $3 AND "createdAt" < $4 AND status IN ('created', 'ringing', 'active'))::int AS "inProgress"
        FROM calls
        WHERE "organizationId" = $1 AND "deletedAt" IS NULL`,
          [organizationId, previousStart, start, end],
        ),
        this.dataSource.query<CountRow[]>(
          `SELECT
          to_char("createdAt" AT TIME ZONE $4, 'YYYY-MM-DD') AS date,
          COUNT(*)::int AS started,
          COUNT(*) FILTER (WHERE status = 'ended')::int AS completed,
          COUNT(*) FILTER (WHERE status = 'failed')::int AS failed
        FROM calls
        WHERE "organizationId" = $1
          AND "deletedAt" IS NULL
          AND "createdAt" >= $2 AND "createdAt" < $3
        GROUP BY 1 ORDER BY 1`,
          [organizationId, start, end, timezone],
        ),
        this.dataSource.query<CountRow[]>(
          `SELECT percentile_cont(0.5) WITHIN GROUP (
          ORDER BY EXTRACT(EPOCH FROM ("endedAt" - "startedAt"))
        ) AS "medianDurationSeconds"
        FROM calls
        WHERE "organizationId" = $1 AND "deletedAt" IS NULL
          AND "createdAt" >= $2 AND "createdAt" < $3
          AND "startedAt" IS NOT NULL AND "endedAt" IS NOT NULL`,
          [organizationId, start, end],
        ),
        this.dataSource.query<CountRow[]>(
          `SELECT percentile_cont(0.5) WITHIN GROUP (
          ORDER BY EXTRACT(EPOCH FROM ("respondedAt" - "createdAt"))
        ) AS "medianResponseSeconds"
        FROM call_invitations
        WHERE "organizationId" = $1 AND "deletedAt" IS NULL
          AND "createdAt" >= $2 AND "createdAt" < $3
          AND "respondedAt" IS NOT NULL`,
          [organizationId, start, end],
        ),
      ]);
    const summary = summaryRows[0] ?? {};
    const current = this.n(summary.current);
    const previous = this.n(summary.previous);
    return {
      current,
      previous,
      changePercent: metricChangePercent(current, previous),
      activeNow: this.n(summary.activeNow),
      outcomes: {
        completed: this.n(summary.completed),
        failed: this.n(summary.failed),
        inProgress: this.n(summary.inProgress),
      },
      medianDurationSeconds: this.nullableNumber(
        medians[0]?.medianDurationSeconds,
      ),
      medianResponseSeconds: this.nullableNumber(
        invitationMedians[0]?.medianResponseSeconds,
      ),
      activity: activity.map((row) => ({
        date: String(row.date),
        started: this.n(row.started),
        completed: this.n(row.completed),
        failed: this.n(row.failed),
      })),
    };
  }

  private async deviceMetrics(organizationId: string) {
    const rows = await this.dataSource.query<CountRow[]>(
      `SELECT
        COUNT(*) FILTER (WHERE status = 'online')::int AS online,
        COUNT(*) FILTER (WHERE status = 'offline')::int AS offline,
        COUNT(*) FILTER (WHERE status = 'unprovisioned')::int AS unprovisioned,
        COUNT(*)::int AS total
      FROM devices WHERE "organizationId" = $1 AND "deletedAt" IS NULL`,
      [organizationId],
    );
    const row = rows[0] ?? {};
    const online = this.n(row.online);
    const offline = this.n(row.offline);
    const provisioned = online + offline;
    return {
      online,
      offline,
      unprovisioned: this.n(row.unprovisioned),
      total: this.n(row.total),
      availabilityPercent:
        provisioned > 0 ? Math.round((online / provisioned) * 1000) / 10 : null,
    };
  }

  private async peopleMetrics(organizationId: string) {
    const rows = await this.dataSource.query<CountRow[]>(
      `SELECT
        COUNT(*) FILTER (WHERE status = 'active')::int AS active,
        COUNT(*) FILTER (WHERE status = 'invited')::int AS invited,
        COUNT(*) FILTER (WHERE status = 'disabled')::int AS disabled
      FROM users WHERE "organizationId" = $1 AND "deletedAt" IS NULL`,
      [organizationId],
    );
    const row = rows[0] ?? {};
    return {
      active: this.n(row.active),
      invited: this.n(row.invited),
      disabled: this.n(row.disabled),
    };
  }

  private async directoryMetrics(
    organizationId: string,
    permissions: Set<string>,
  ) {
    const rows = await this.dataSource.query<CountRow[]>(
      `SELECT
        (SELECT COUNT(*) FROM contacts WHERE "organizationId" = $1 AND "deletedAt" IS NULL)::int AS contacts,
        (SELECT COUNT(*) FROM contacts WHERE "organizationId" = $1 AND "deletedAt" IS NULL AND "linkedUserId" IS NOT NULL)::int AS linked,
        (SELECT COUNT(*) FROM contact_groups WHERE "organizationId" = $1 AND "deletedAt" IS NULL)::int AS groups`,
      [organizationId],
    );
    const row = rows[0] ?? {};
    return {
      contacts: permissions.has('contact.read')
        ? this.n(row.contacts)
        : undefined,
      linkedContacts: permissions.has('contact.read')
        ? this.n(row.linked)
        : undefined,
      groups: permissions.has('contactGroup.read')
        ? this.n(row.groups)
        : undefined,
    };
  }

  private async messagingMetrics(
    user: AuthenticatedUser,
    previousStart: Date,
    start: Date,
    end: Date,
  ) {
    const [rows, unread] = await Promise.all([
      this.dataSource.query<CountRow[]>(
        `SELECT
          COUNT(*) FILTER (WHERE "createdAt" >= $3 AND "createdAt" < $4)::int AS current,
          COUNT(*) FILTER (WHERE "createdAt" >= $2 AND "createdAt" < $3)::int AS previous,
          COUNT(DISTINCT "conversationId") FILTER (WHERE "createdAt" >= $3 AND "createdAt" < $4)::int AS "activeConversations"
        FROM messages
        WHERE "organizationId" = $1 AND "deletedAt" IS NULL`,
        [user.organizationId, previousStart, start, end],
      ),
      this.messaging.unreadCount(user),
    ]);
    const row = rows[0] ?? {};
    const current = this.n(row.current);
    const previous = this.n(row.previous);
    return {
      current,
      previous,
      changePercent: metricChangePercent(current, previous),
      activeConversations: this.n(row.activeConversations),
      unread: unread.count,
    };
  }

  private async assetMetrics(organizationId: string, start: Date, end: Date) {
    const rows = await this.dataSource.query<CountRow[]>(
      `SELECT
        COUNT(*) FILTER (WHERE status = 'ready')::int AS ready,
        COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
        COUNT(*) FILTER (WHERE "createdAt" >= $2 AND "createdAt" < $3)::int AS captured,
        COALESCE(SUM(CASE WHEN status = 'ready' THEN "sizeBytes"::numeric ELSE 0 END), 0)::text AS "readyBytes"
      FROM call_assets WHERE "organizationId" = $1`,
      [organizationId, start, end],
    );
    const row = rows[0] ?? {};
    return {
      ready: this.n(row.ready),
      failed: this.n(row.failed),
      captured: this.n(row.captured),
      readyBytes:
        typeof row.readyBytes === 'string'
          ? row.readyBytes
          : String(this.n(row.readyBytes)),
    };
  }

  private async recentAudit(organizationId: string) {
    const rows = await this.dataSource.query<CountRow[]>(
      `SELECT id, action, "targetType", "targetId", "createdAt"
      FROM audit_logs WHERE "organizationId" = $1
      ORDER BY "createdAt" DESC LIMIT 6`,
      [organizationId],
    );
    return rows.map((row) => ({
      id: String(row.id),
      action: String(row.action),
      targetType: String(row.targetType),
      targetId: typeof row.targetId === 'string' ? row.targetId : null,
      createdAt:
        row.createdAt instanceof Date
          ? row.createdAt.toISOString()
          : String(row.createdAt),
    }));
  }

  private n(value: unknown) {
    const number = Number(value ?? 0);
    return Number.isFinite(number) ? number : 0;
  }

  private nullableNumber(value: unknown) {
    if (value === null || value === undefined) return null;
    const number = Number(value);
    return Number.isFinite(number) ? Math.round(number) : null;
  }
}
