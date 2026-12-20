import * as React from 'react';
import { Button, Heading, Input, Stack, Text } from '@chakra-ui/react';
import CentralWebHelper from '../../helpers/CentralWebHelper';
import TokenStore from '../../helpers/TokenStore';
import { toaster } from '../ui/toaster';
import { removeUrlParam } from '../../helpers/UrlParamHelper';
import { AuthErrors, InvalidInvite, CONNECTION_ERROR, confirmEmailText, refusalMessages, submitOnEnter } from './authForm';
import { useSignupCheck, HoneypotInput, HONEYPOT_FIELD } from '../../helpers/signupCheck';

// code       — pre-filled invite code from URL (optional)
// requiresCode — whether the server demands an invite code
// onBack     — back-to-login handler
// OnSuccess  — called after successful registration
export const PlayerRegisterForm = ({ code, requiresCode, onBack, OnSuccess }) => {
  const [form, setForm] = React.useState({ inviteCode: code ?? '' });
  const [codeValid, setCodeValid] = React.useState(null); // null | true | false
  const [errors, setErrors] = React.useState([]);
  const [loading, setLoading] = React.useState(false);
  const [trap, setTrap] = React.useState('');
  // Central's signup puzzle, solved while the user types (helpers/signupCheck.js).
  const { getAltcha, renew } = useSignupCheck(() => CentralWebHelper.getAsync('user/signupchallenge'));

  // Pre-validate invite code if one was passed via URL
  React.useEffect(() => {
    if (!code) return;
    // Only Central's 400 says the code is bad; when it can't be asked, registering will tell.
    CentralWebHelper.getNoResp(
      `user/CheckRegistrationKey?key=${encodeURIComponent(code)}`,
      () => setCodeValid(true),
      (resp) => { if (resp?.status === 400) setCodeValid(false); },
      () => {}
    );
  }, [code]);

  const setField = (field, value) => setForm((f) => ({ ...f, [field]: value }));

  const onSubmit = async () => {
    if (loading) return;
    setErrors([]);
    if (form.password !== form.confirmPassword) {
      setErrors(['Passwords do not match.']);
      return;
    }
    setLoading(true);
    try {
      let altcha;
      try {
        altcha = await getAltcha();
      } catch (e) {
        setErrors([e.message]);
        return;
      }
      // Central keeps the refresh token in an httpOnly cookie (never in page storage).
      const resp = await CentralWebHelper.postAsync('user/register', {
        ...form,
        refreshMode: 'cookie',
        [HONEYPOT_FIELD]: trap,
        ...(altcha ? { altcha } : {}),
      });
      if (!resp) { renew(); setErrors([CONNECTION_ERROR]); return; }

      if (!resp.ok) {
        renew(); // the answer counted for this try
        setErrors(await refusalMessages(resp, 'Registration failed.'));
        return;
      }

      const data = await resp.json().catch(() => ({}));

      TokenStore.clear(); // drops a refresh token an older build stored
      TokenStore.setAccessToken(data.accessToken);
      const confirmText = confirmEmailText(data);
      toaster.create({
        title: 'Account created.',
        description: ["You're now logged in.", confirmText].filter(Boolean).join(' '),
        type: 'success',
        duration: confirmText ? 15000 : 5000,
      });
      // Remove only the "code" parameter — preserve "game"/"rp" (or any other
      // param) so a manual reload right after registering doesn't lose the
      // pending auto-join.
      removeUrlParam('code');
      OnSuccess();
    } finally {
      setLoading(false);
    }
  };

  if (code && codeValid === false) {
    return <InvalidInvite onBack={onBack} />;
  }

  return (
    <form
      onKeyUp={submitOnEnter(onSubmit)}
      onSubmit={(e) => e.preventDefault()}
      className="nm_authForm"
    >
      <HoneypotInput value={trap} onChange={setTrap} />
      <Stack spacing={4}>
        <AuthErrors messages={errors} />

        <Heading as="h6" size="xs">Username</Heading>
        <Input
          placeholder="Username"
          onInput={(e) => setField('UserName', e.target.value)}
        />

        <Heading as="h6" size="xs">Password</Heading>
        <Input
          type="password"
          placeholder="Password"
          onInput={(e) => setField('password', e.target.value)}
        />

        <Heading as="h6" size="xs">Confirm Password</Heading>
        <Input
          type="password"
          placeholder="Confirm password"
          onInput={(e) => setField('confirmPassword', e.target.value)}
        />

        <Heading as="h6" size="xs">Email (optional)</Heading>
        <Input
          type="email"
          placeholder="Email"
          onInput={(e) => setField('email', e.target.value)}
        />
        <Text fontSize="xs" color="gray.400">Only used to reset a forgotten password.</Text>

        {/* Show invite code field only when the server requires it */}
        {requiresCode && (
          <>
            <Heading as="h6" size="xs">Invite Code</Heading>
            <Input
              placeholder="Invite code"
              value={form.inviteCode}
              disabled={Boolean(code)}
              borderColor={code && codeValid ? 'green.400' : 'gray.200'}
              onInput={(e) => setField('inviteCode', e.target.value)}
            />
          </>
        )}

        <Button variant="outline" loading={loading} onClick={onSubmit}>
          Register
        </Button>

        {onBack && (
          <Button variant="ghost" size="sm" onClick={onBack}>
            {code ? 'I already have an account' : 'Back to login'}
          </Button>
        )}
      </Stack>
    </form>
  );
};

export default PlayerRegisterForm;
