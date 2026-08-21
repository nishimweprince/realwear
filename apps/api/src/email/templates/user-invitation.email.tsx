import { Button, Section, Text } from 'react-email';
import { EmailLayout, emailStyles } from './email-layout';

export interface UserInvitationEmailProps {
  firstName: string;
  inviterName: string;
  organizationName: string;
  workspaceSlug: string;
  roleNames: string[];
  acceptanceUrl: string;
  expiresAt: string;
  supportEmail?: string;
}

export default function UserInvitationEmail({
  firstName,
  inviterName,
  organizationName,
  workspaceSlug,
  roleNames,
  acceptanceUrl,
  expiresAt,
  supportEmail,
}: UserInvitationEmailProps) {
  return (
    <EmailLayout
      preview={`${inviterName} invited you to ${organizationName}`}
      title="Your field workspace is ready"
      organizationName={organizationName}
    >
      <Text style={emailStyles.text}>Hello {firstName},</Text>
      <Text style={emailStyles.text}>
        {inviterName} invited you to the {organizationName} workspace as{' '}
        {roleNames.join(', ')}. Set your password to activate your access.
      </Text>
      <Section style={{ margin: '24px 0' }}>
        <Button href={acceptanceUrl} style={emailStyles.button}>
          Activate account
        </Button>
      </Section>
      <Text style={emailStyles.quiet}>
        Workspace: {workspaceSlug}. This invitation expires {expiresAt}.
      </Text>
      <Text style={emailStyles.quiet}>
        If the button does not open, copy this address into your browser:
      </Text>
      <Text style={emailStyles.fallback}>{acceptanceUrl}</Text>
      <Text style={emailStyles.quiet}>
        If you were not expecting this invitation, you can ignore this email.
      </Text>
      {supportEmail && (
        <Text style={emailStyles.quiet}>
          Questions about this access? Reply to {supportEmail}.
        </Text>
      )}
    </EmailLayout>
  );
}

UserInvitationEmail.PreviewProps = {
  firstName: 'Morgan',
  inviterName: 'Alex Rivera',
  organizationName: 'Northstar Field Operations',
  workspaceSlug: 'northstar',
  roleNames: ['Operator'],
  acceptanceUrl: 'http://localhost:5173/accept-invitation#token=preview-token',
  expiresAt: 'August 24, 2026 at 3:00 PM UTC',
} satisfies UserInvitationEmailProps;
