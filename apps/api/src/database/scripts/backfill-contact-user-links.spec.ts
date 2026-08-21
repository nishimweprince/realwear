import { planExactContactUserLinks } from './backfill-contact-user-links';

const user = {
  id: 'user-1',
  email: 'person@example.test',
  firstName: 'Person',
  lastName: 'One',
};

describe('contact/user identity backfill planning', () => {
  it('links one exact normalized email match and is idempotent', () => {
    const contact = {
      id: 'contact-1',
      displayName: 'Person One',
      email: '  PERSON@example.test ',
      linkedUserId: null,
    };
    expect(planExactContactUserLinks([contact], [user]).links).toEqual([
      { contact, user, email: 'person@example.test' },
    ]);
    expect(
      planExactContactUserLinks(
        [{ ...contact, linkedUserId: user.id }],
        [user],
      ),
    ).toMatchObject({ links: [], alreadyLinked: 1 });
  });

  it('never links duplicate contact emails or a user already reserved by a link', () => {
    const duplicateContacts = [
      {
        id: 'contact-1',
        displayName: 'First',
        email: user.email,
        linkedUserId: null,
      },
      {
        id: 'contact-2',
        displayName: 'Second',
        email: user.email,
        linkedUserId: null,
      },
    ];
    expect(planExactContactUserLinks(duplicateContacts, [user])).toMatchObject({
      links: [],
      ambiguous: duplicateContacts,
    });

    const reserved = [
      { ...duplicateContacts[0], email: null, linkedUserId: user.id },
      {
        ...duplicateContacts[1],
        email: user.email,
        linkedUserId: null,
      },
    ];
    expect(planExactContactUserLinks(reserved, [user])).toMatchObject({
      links: [],
      ambiguous: [reserved[1]],
      alreadyLinked: 1,
    });
  });
});
