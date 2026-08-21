import { toPlainText } from 'react-email';
import { renderToStaticMarkup } from 'react-dom/server';
import PasswordChangedEmail from './password-changed.email';
import PasswordResetEmail from './password-reset.email';
import UserInvitationEmail from './user-invitation.email';

describe('transactional email templates', () => {
  const longOrganization =
    'Northstar Industrial Field Consultation and Reliability Operations';
  const expiration = 'August 24, 2026 at 4:15 PM UTC';

  it('renders invitation HTML and an explicit useful text alternative', () => {
    const html = renderToStaticMarkup(
      <UserInvitationEmail
        firstName="Alexandria"
        inviterName="Morgan Administrator"
        organizationName={longOrganization}
        workspaceSlug="northstar-industrial"
        roleNames={['Field Operator', 'Read-only Compliance Observer']}
        acceptanceUrl="https://fieldline.example/accept-invitation#token=test-only-token"
        expiresAt={expiration}
      />,
    );
    const text = toPlainText(html);
    expect(html).toContain('Activate your account');
    expect(html).toContain(
      'https://fieldline.example/accept-invitation#token=test-only-token',
    );
    expect(text).toContain('Activate your account');
    expect(text).toContain(expiration);
  });

  it('renders recovery and password-change security copy without internal IDs', () => {
    const reset = renderToStaticMarkup(
      <PasswordResetEmail
        firstName="Alexandria"
        organizationName={longOrganization}
        workspaceSlug="northstar-industrial"
        resetUrl="https://fieldline.example/reset-password#token=test-only-token"
        expiresAt={expiration}
      />,
    );
    const changed = renderToStaticMarkup(
      <PasswordChangedEmail
        firstName="Alexandria"
        organizationName={longOrganization}
        workspaceSlug="northstar-industrial"
        changedAt="August 21, 2026 at 4:15 PM UTC"
      />,
    );
    expect(toPlainText(reset)).toContain('If you did not request');
    expect(toPlainText(changed)).toContain(
      'contact your organization administrator',
    );
    expect(changed).not.toContain('token=');
    expect(reset).not.toMatch(/[0-9a-f]{8}-[0-9a-f-]{27,}/i);
  });
});
