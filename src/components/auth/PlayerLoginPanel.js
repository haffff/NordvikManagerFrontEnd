import * as React from 'react';
import { Stack, Heading, Input, Button } from '@chakra-ui/react';
import CentralWebHelper from '../../helpers/CentralWebHelper';
import TokenStore from '../../helpers/TokenStore';
import UtilityHelper from '../../helpers/UtilityHelper';
import { toaster } from '../ui/toaster';
import { AuthErrors, ForgotPasswordLink, refusalMessages, submitOnEnter } from './authForm';

export const PlayerLoginPanel = ({ OnSuccess, onRegister }) => {
  const [form, setForm] = React.useState({});
  const [loading, setLoading] = React.useState(false);
  const [errors, setErrors] = React.useState([]);
  const error = errors.length > 0;
  // Central's account page offers "Forgot your password?" when it can mail a reset link.
  const [passwordRecovery, setPasswordRecovery] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    CentralWebHelper.getAsync('meta').then((meta) => {
      if (alive) setPasswordRecovery(meta?.passwordRecovery === true);
    });
    return () => { alive = false; };
  }, []);

  const onSubmit = () => {
    if (loading) return;
    setLoading(true);
    setErrors([]);
    CentralWebHelper.post(
      'user/login',
      // Central keeps the refresh token in an httpOnly cookie (never in page storage).
      { ...form, refreshMode: 'cookie' },
      (result) => {
        TokenStore.clear(); // drops a refresh token an older build stored
        TokenStore.setAccessToken(result.accessToken);
        setLoading(false);
        OnSuccess();
      },
      async (resp) => {
        setErrors(await refusalMessages(resp, 'Signing in failed. Check your username and password.'));
        setLoading(false);
      },
      () => {
        setLoading(false);
        toaster.create(UtilityHelper.GenerateConnectionErrorToast());
      }
    );
  };

  return (
    <form
      onKeyUp={submitOnEnter(onSubmit)}
      onSubmit={(e) => e.preventDefault()}
      className="nm_authForm"
    >
      <Stack spacing={4} borderColor={error ? 'tomato' : 'gray.200'}>
        <AuthErrors messages={errors} />
        <Heading as="h6" size="xs">Login</Heading>
        <Input
          placeholder="Username"
          size="md"
          onInput={(e) => setForm({ ...form, UserName: e.target.value })}
        />
        <Heading as="h6" size="xs">Password</Heading>
        <Input
          type="password"
          placeholder="Enter password"
          borderColor={error ? 'tomato' : 'gray.200'}
          onInput={(e) => setForm({ ...form, password: e.target.value })}
        />
        <Button variant="outline" loading={loading} onClick={onSubmit}>
          Login
        </Button>

        <ForgotPasswordLink available={passwordRecovery} />

        {onRegister && (
          <Button variant="ghost" size="sm" onClick={onRegister}>
            Create an account
          </Button>
        )}
      </Stack>
    </form>
  );
};

export default PlayerLoginPanel;
