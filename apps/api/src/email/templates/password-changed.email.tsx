import { Text } from 'react-email';
import { EmailLayout, emailStyles } from './email-layout';

export interface PasswordChangedEmailProps {
  firstName: string;
  organizationName: string;
  workspaceSlug: string;
  changedAt: string;
}

export default function PasswordChangedEmail({
  firstName,
  organizationName,
  workspaceSlug,
  changedAt,
}: PasswordChangedEmailProps) {
  return (
    <EmailLayout
      preview={`Your ${organizationName} password was changed`}
      title="Password changed"
      organizationName={organizationName}
    >
      <Text style={emailStyles.text}>Hello {firstName},</Text>
      <Text style={emailStyles.text}>
        The password for your {organizationName} account was changed at{' '}
        {changedAt}.
      </Text>
      <Text style={emailStyles.quiet}>Workspace: {workspaceSlug}.</Text>
      <Text style={emailStyles.quiet}>
        If you did not make this change, contact your organization administrator
        immediately.
      </Text>
    </EmailLayout>
  );
}

PasswordChangedEmail.PreviewProps = {
  firstName: 'Morgan',
  organizationName: 'Northstar Field Operations',
  workspaceSlug: 'northstar',
  changedAt: 'August 21, 2026 at 3:00 PM UTC',
} satisfies PasswordChangedEmailProps;
