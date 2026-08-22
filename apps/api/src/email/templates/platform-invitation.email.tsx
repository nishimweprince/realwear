import { Button, Text } from 'react-email';
import { EmailLayout, emailStyles } from './email-layout';

export default function PlatformInvitationEmail({
  firstName,
  inviterName,
  acceptanceUrl,
  expiresAt,
}: {
  firstName: string;
  inviterName: string;
  acceptanceUrl: string;
  expiresAt: string;
}) {
  return (
    <EmailLayout
      preview="Activate your FIELDLINE platform account"
      title="Platform access invited"
      organizationName="Platform plane"
    >
      <Text style={emailStyles.text}>Hello {firstName},</Text>
      <Text style={emailStyles.text}>
        {inviterName} invited you to the FIELDLINE platform plane. This account
        manages organization lifecycle and is separate from every customer
        workspace.
      </Text>
      <Button href={acceptanceUrl} style={emailStyles.button}>
        Activate platform access
      </Button>
      <Text style={emailStyles.quiet}>
        This single-use link expires {expiresAt}. After choosing a password, you
        must enroll an authenticator before platform access becomes active.
      </Text>
      <Text style={emailStyles.fallback}>{acceptanceUrl}</Text>
    </EmailLayout>
  );
}
