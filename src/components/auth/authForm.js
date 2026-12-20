import * as React from 'react';
import { Box, Button, Center, Heading, Link, Stack, Text } from '@chakra-ui/react';
import CentralWebHelper from '../../helpers/CentralWebHelper';
import { isHostMode, isPlayerMode } from '../../helpers/appMode';

// What the sign-in and register forms (the player client's and the GM app's) share.

export const CONNECTION_ERROR = 'Could not reach the server. Check your connection and try again.';

/**
 * The reasons in a refused answer, as lines to show. Reads what Central sends
 * ({ error, errors: [{ msg }] }), what the GM server sends ({ message } or { error }, or
 * ASP.NET's { errors: { Field: [..] } }), and says something for an answer with neither.
 */
export async function refusalMessages(resp, fallback) {
  const data = await resp?.json?.().catch(() => null);
  if (typeof data === 'string' && data) return [data];
  if (Array.isArray(data?.errors)) {
    const lines = data.errors.map((e) => e?.msg).filter(Boolean);
    if (lines.length) return lines;
  }
  const text = data?.error ?? data?.message;
  if (typeof text === 'string' && text) return text.split(/\r?\n/).filter(Boolean);
  if (data?.errors && typeof data.errors === 'object') {
    const lines = Object.values(data.errors).flat().filter((line) => typeof line === 'string');
    if (lines.length) return lines;
  }
  if (resp?.status === 429) return ['Too many attempts. Please wait a while and try again.'];
  if (resp?.status >= 500) return ['The server has a problem right now. Please try again in a moment.'];
  return [fallback];
}

/** What to tell someone who just registered about the email they gave (Central's answer). */
export function confirmEmailText({ pendingEmail, mailSent } = {}) {
  if (!pendingEmail) return null;
  return mailSent === false
    ? `${pendingEmail} still needs confirming, but no mail can be sent to it today. Ask for one later on your account page.`
    : `We sent a mail to ${pendingEmail}: open its link to confirm the address.`;
}

/**
 * Enter in a text field sends the form. Not on a button: there Enter already presses it,
 * and the form would be sent twice, or sent by "Back to login".
 */
export const submitOnEnter = (onSubmit) => (e) => {
  if (e.key === 'Enter' && e.target.tagName === 'INPUT') onSubmit();
};

export const AuthErrors = ({ messages }) =>
  messages?.length ? (
    <Box color="red.400" fontSize="sm" role="alert">
      {messages.map((message) => <Text key={message}>{message}</Text>)}
    </Box>
  ) : null;

/** To the account page on Central, in a new tab; nothing where its address isn't known. */
export const AccountPageLink = ({ children, ...props }) => {
  const centralRoot = CentralWebHelper.BaseUrl?.replace(/\/api$/, '') ?? '';
  // Relative only where Central serves the page itself: the player client and the browser host.
  if (!centralRoot && !isPlayerMode() && !isHostMode()) return null;
  return (
    <Link href={`${centralRoot}/profile`} target="_blank" rel="noopener noreferrer" fontSize="sm" {...props}>
      {children}
    </Link>
  );
};

/** To Central's account page, which mails reset links (`available`: /api/meta passwordRecovery). */
export const ForgotPasswordLink = ({ available }) =>
  available ? <AccountPageLink alignSelf="center">Forgot your password?</AccountPageLink> : null;

/** Instead of the register form, for an invite link Central refused. It may be one the visitor used up themselves. */
export const InvalidInvite = ({ onBack }) => (
  <Center height="100vh">
    <Stack gap={4} align="center">
      <Heading as="h6" size="xs" color="red.400">This invite link was already used or has expired.</Heading>
      <Text fontSize="sm">If you have an account, sign in. If not, ask for a new invite link.</Text>
      {onBack && <Button variant="outline" onClick={onBack}>Go to login</Button>}
    </Stack>
  </Center>
);
