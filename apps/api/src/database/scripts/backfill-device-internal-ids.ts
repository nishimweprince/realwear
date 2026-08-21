import { Device, Organization } from '../entities';
import {
  formatInternalId,
  internalIdPrefix,
} from '../../devices/device-internal-id';
import dataSource from '../data-source';

/**
 * Assigns internal IDs to devices created before the column existed. Idempotent:
 * rows that already carry an ID are skipped, and numbering continues from the
 * highest existing sequence per organization.
 */
async function backfill() {
  await dataSource.initialize();
  let assigned = 0;
  try {
    const organizations = await dataSource
      .getRepository(Organization)
      .find({ order: { slug: 'ASC' } });
    for (const organization of organizations) {
      const prefix = internalIdPrefix(organization.slug);
      const devices = await dataSource.getRepository(Device).find({
        where: { organizationId: organization.id },
        order: { createdAt: 'ASC' },
        withDeleted: true,
      });
      let next = devices.reduce((max, device) => {
        if (!device.internalId?.startsWith(`${prefix}-`)) return max;
        const parsed = Number.parseInt(
          device.internalId.slice(prefix.length + 1),
          10,
        );
        return Number.isFinite(parsed) && parsed > max ? parsed : max;
      }, 0);
      for (const device of devices) {
        if (device.internalId) continue;
        next += 1;
        device.internalId = formatInternalId(prefix, next);
        await dataSource.getRepository(Device).save(device);
        assigned += 1;
        console.log(
          `${organization.slug}: ${device.label} -> ${device.internalId}`,
        );
      }
    }
  } finally {
    await dataSource.destroy();
  }
  console.log(`Backfill complete. Assigned ${assigned} internal ID(s).`);
}

backfill().catch((error) => {
  console.error(error);
  process.exit(1);
});
