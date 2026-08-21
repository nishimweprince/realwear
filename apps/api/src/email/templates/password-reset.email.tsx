import { Button, Section, Text } from 'react-email';
import { EmailLayout, emailStyles } from './email-layout';

export interface PasswordResetEmailProps {
  firstName: string;
  organizationName: string;
  workspaceSlug: string;
  resetUrl: string;
  expiresAt: string;
}

export default function PasswordResetEmail({
  firstName,
  organizationName,
  workspaceSlug,
  resetUrl,
  expiresAt,
}: PasswordResetEmailProps) {
  return (
    <EmailLayout
      preview={`Reset your ${organizationName} password`}
      title="Reset your password"
      organizationName={organizationName}
    >
      <Text style={emailStyles.text}>Hello {firstName},</Text>
      <Text style={emailStyles.text}>
        A password reset was requested for your {organizationName} account.
      </Text>
      <Section style={{ margin: '24px 0' }}>
        <Button href={resetUrl} style={emailStyles.button}>
          Set a new password
        </Button>
      </Section>
      <Text style={emailStyles.quiet}>
        Workspace: {workspaceSlug}. This link expires {expiresAt}.
      </Text>
      <Text style={emailStyles.quiet}>
        If the button does not open, copy this address into your browser:
      </Text>
      <Text style={emailStyles.fallback}>{resetUrl}</Text>
      <Text style={emailStyles.quiet}>
        If you did not request this reset, ignore this email. Your password will
        remain unchanged.
      </Text>
    </EmailLayout>
  );
}

PasswordResetEmail.PreviewProps = {
  firstName: 'Morgan',
  organizationName: 'Northstar Field Operations',
  workspaceSlug: 'northstar',
  resetUrl: 'http://localhost:5173/reset-password#token=preview-token',
  expiresAt: 'August 21, 2026 at 3:30 PM UTC',
} satisfies PasswordResetEmailProps;
