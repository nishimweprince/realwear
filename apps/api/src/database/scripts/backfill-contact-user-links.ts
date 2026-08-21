import { Contact, Organization, User } from '../entities';
import dataSource from '../data-source';

const apply = process.argv.includes('--apply');

function normalizedEmail(value: string | null) {
  return value?.trim().toLocaleLowerCase('en-US') || null;
}

interface LinkableContact {
  id: string;
  displayName: string;
  email: string | null;
  linkedUserId: string | null;
}

interface LinkableUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
}

export function planExactContactUserLinks<TContact extends LinkableContact>(
  contacts: TContact[],
  users: LinkableUser[],
) {
  const usersByEmail = new Map<string, LinkableUser[]>();
  for (const user of users) {
    const email = normalizedEmail(user.email);
    if (!email) continue;
    usersByEmail.set(email, [...(usersByEmail.get(email) ?? []), user]);
  }
  const contactsByEmail = new Map<string, TContact[]>();
  for (const contact of contacts) {
    const email = normalizedEmail(contact.email);
    if (!email) continue;
    contactsByEmail.set(email, [
      ...(contactsByEmail.get(email) ?? []),
      contact,
    ]);
  }
  const reservedUserIds = new Set(
    contacts.flatMap((contact) =>
      contact.linkedUserId ? [contact.linkedUserId] : [],
    ),
  );
  const links: Array<{
    contact: TContact;
    user: LinkableUser;
    email: string;
  }> = [];
  const ambiguous: TContact[] = [];
  const unmatched: TContact[] = [];
  let alreadyLinked = 0;

  for (const contact of contacts) {
    if (contact.linkedUserId) {
      alreadyLinked += 1;
      continue;
    }
    const email = normalizedEmail(contact.email);
    if (!email) {
      unmatched.push(contact);
      continue;
    }
    const matchingUsers = usersByEmail.get(email) ?? [];
    const matchingContacts = contactsByEmail.get(email) ?? [];
    if (
      matchingUsers.length !== 1 ||
      matchingContacts.length !== 1 ||
      reservedUserIds.has(matchingUsers[0].id)
    ) {
      ambiguous.push(contact);
      continue;
    }
    const user = matchingUsers[0];
    links.push({ contact, user, email });
    reservedUserIds.add(user.id);
  }
  return { links, ambiguous, unmatched, alreadyLinked };
}

/**
 * Links only unambiguous, exact normalized email matches inside one tenant.
 * Existing links are never changed. Running the script again is a no-op.
 * Writes require --apply so an operator can inspect the report first.
 */
async function backfill() {
  await dataSource.initialize();
  const queryRunner = dataSource.createQueryRunner();
  const hasIdentityBridge = await queryRunner.hasColumn(
    'contacts',
    'linkedUserId',
  );
  await queryRunner.release();
  if (!hasIdentityBridge) {
    await dataSource.destroy();
    throw new Error(
      'contacts.linkedUserId is missing. Apply the reviewed TypeORM schema changes before running this backfill.',
    );
  }
  const contactRepository = dataSource.getRepository(Contact);
  const userRepository = dataSource.getRepository(User);
  let linked = 0;
  let ambiguous = 0;
  let unmatched = 0;
  let alreadyLinked = 0;

  try {
    const organizations = await dataSource
      .getRepository(Organization)
      .find({ order: { slug: 'ASC' } });
    for (const organization of organizations) {
      const [contacts, users] = await Promise.all([
        contactRepository.find({
          where: { organizationId: organization.id },
          order: { createdAt: 'ASC' },
        }),
        userRepository.find({
          where: { organizationId: organization.id },
          order: { createdAt: 'ASC' },
        }),
      ]);
      const plan = planExactContactUserLinks(contacts, users);
      alreadyLinked += plan.alreadyLinked;
      unmatched += plan.unmatched.length;
      ambiguous += plan.ambiguous.length;
      for (const contact of plan.ambiguous) {
        console.log(
          `${organization.slug}: skipped ambiguous ${contact.displayName} <${normalizedEmail(contact.email)}>`,
        );
      }
      for (const { contact, user, email } of plan.links) {
        console.log(
          `${organization.slug}: ${apply ? 'linking' : 'would link'} ${contact.displayName} -> ${user.firstName} ${user.lastName} <${email}>`,
        );
        if (apply) {
          contact.linkedUserId = user.id;
          await contactRepository.save(contact);
        }
        linked += 1;
      }
    }
  } finally {
    await dataSource.destroy();
  }
  console.log(
    `${apply ? 'Backfill' : 'Dry run'} complete. ${linked} ${apply ? 'linked' : 'eligible'}, ${alreadyLinked} already linked, ${ambiguous} ambiguous, ${unmatched} without a match.`,
  );
  if (!apply) console.log('No rows changed. Re-run with --apply after review.');
}

if (require.main === module) {
  backfill().catch((error) => {
    console.error(
      `Contact/user link backfill failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  });
}
