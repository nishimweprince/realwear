import type { EntityManager } from 'typeorm';
import { Organization } from '../database/entities';

const FALLBACK_PREFIX = 'DEV';
const SEQUENCE_WIDTH = 4;

/**
 * Workspace-scoped prefix derived from the organization slug: uppercase
 * alphanumerics, capped at six characters so the full handle stays readable
 * when stencilled on an equipment case.
 */
export function internalIdPrefix(slug: string) {
  const cleaned = slug.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return cleaned.slice(0, 6) || FALLBACK_PREFIX;
}

export function formatInternalId(prefix: string, sequence: number) {
  return `${prefix}-${String(sequence).padStart(SEQUENCE_WIDTH, '0')}`;
}

/**
 * Allocates the next free internal ID for an organization. Must run inside a
 * transaction: the advisory lock serializes concurrent device creation within
 * the same organization, and is released when the transaction ends.
 */
export async function allocateInternalId(
  manager: EntityManager,
  organizationId: string,
): Promise<string> {
  await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
    `device-internal-id:${organizationId}`,
  ]);
  const organization = await manager
    .getRepository(Organization)
    .findOne({ where: { id: organizationId } });
  const prefix = internalIdPrefix(organization?.slug ?? '');
  const rows: { internalId: string }[] = await manager.query(
    'SELECT "internalId" FROM devices WHERE "organizationId" = $1 AND "internalId" LIKE $2',
    [organizationId, `${prefix}-%`],
  );
  const highest = rows.reduce((max, row) => {
    const parsed = Number.parseInt(row.internalId.slice(prefix.length + 1), 10);
    return Number.isFinite(parsed) && parsed > max ? parsed : max;
  }, 0);
  return formatInternalId(prefix, highest + 1);
}
