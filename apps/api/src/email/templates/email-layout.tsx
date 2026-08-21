import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from 'react-email';
import type { ReactNode } from 'react';

export function EmailLayout({
  preview,
  title,
  organizationName,
  children,
}: {
  preview: string;
  title: string;
  organizationName: string;
  children: ReactNode;
}) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={body}>
        <Container style={container}>
          <Section style={masthead}>
            <Text style={brand}>FIELDLINE</Text>
            <Text style={workspace}>{organizationName}</Text>
          </Section>
          <Section style={content}>
            <Heading style={heading}>{title}</Heading>
            {children}
          </Section>
          <Hr style={rule} />
          <Text style={footer}>
            Secure access for remote field consultations.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

export const emailStyles = {
  text: {
    color: '#324b5d',
    fontSize: '15px',
    lineHeight: '24px',
    margin: '0 0 16px',
  },
  quiet: {
    color: '#667987',
    fontSize: '13px',
    lineHeight: '20px',
    margin: '16px 0 0',
  },
  button: {
    backgroundColor: '#2764d7',
    borderRadius: '5px',
    color: '#ffffff',
    display: 'inline-block',
    fontSize: '14px',
    fontWeight: '600',
    lineHeight: '20px',
    padding: '12px 18px',
    textDecoration: 'none',
  },
  fallback: {
    color: '#2764d7',
    fontSize: '12px',
    lineHeight: '18px',
    overflowWrap: 'anywhere' as const,
  },
};

const body = {
  backgroundColor: '#f4f7fa',
  fontFamily: 'Arial, Helvetica, sans-serif',
  margin: '0',
  padding: '32px 12px',
};
const container = {
  backgroundColor: '#ffffff',
  border: '1px solid #d7e1e8',
  borderRadius: '8px',
  margin: '0 auto',
  maxWidth: '560px',
  overflow: 'hidden',
};
const masthead = {
  backgroundColor: '#173b57',
  padding: '20px 28px',
};
const brand = {
  color: '#ffffff',
  fontSize: '17px',
  fontWeight: '700',
  letterSpacing: '1.2px',
  margin: '0 0 4px',
};
const workspace = {
  color: '#b8cfdb',
  fontSize: '11px',
  letterSpacing: '0.8px',
  margin: '0',
  textTransform: 'uppercase' as const,
};
const content = { padding: '28px' };
const heading = {
  color: '#173b57',
  fontSize: '26px',
  fontWeight: '600',
  lineHeight: '32px',
  margin: '0 0 18px',
};
const rule = { borderColor: '#d7e1e8', margin: '0' };
const footer = {
  color: '#667987',
  fontSize: '11px',
  lineHeight: '18px',
  margin: '0',
  padding: '18px 28px 22px',
};
