import { Button, Heading, Input, Stack, Text } from "@chakra-ui/react";
import React from "react";
import WebHelper from "../../helpers/WebHelper";
import { removeUrlParam } from "../../helpers/UrlParamHelper";
import { AuthErrors, CONNECTION_ERROR, InvalidInvite, refusalMessages, submitOnEnter } from "../auth/authForm";
import { useSignupCheck, HoneypotInput, HONEYPOT_FIELD } from "../../helpers/signupCheck";

export const RegisterForm = ({ code, requiresCode, onBack }) => {
  const [form, setForm] = React.useState({ inviteCode: code });
  const [codeError, setCodeError] = React.useState(false);
  const [errors, setErrors] = React.useState([]);
  const [loading, setLoading] = React.useState(false);
  const [trap, setTrap] = React.useState("");
  const [created, setCreated] = React.useState(null); // the server's message once registered
  // Central's signup puzzle, fetched through the GM server and solved while the user types
  // (helpers/signupCheck.js).
  const { getAltcha, renew } = useSignupCheck(() => WebHelper.getAsync("user/SignupChallenge"));

  React.useEffect(() => {
    if (!code) return;
    // Only a 400 says the code is bad; when the server can't be asked, registering will tell.
    WebHelper.getNoResp(
      `user/CheckRegistrationKey?key=${encodeURIComponent(code)}`,
      () => {},
      (resp) => { if (resp?.status === 400) setCodeError(true); },
      () => {}
    );
  }, [code]);

  const setField = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
  };

  const onFormSubmit = async () => {
    if (loading) return;
    setErrors([]);
    if (form.password !== form.confirmPassword) {
      setErrors(["Passwords do not match."]);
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

      const response = await WebHelper.postAsync("user/register", {
        ...form,
        [HONEYPOT_FIELD]: trap,
        ...(altcha ? { altcha } : {}),
      });

      if (response?.status !== 200) {
        renew(); // the answer counted for this try
        setErrors(response ? await refusalMessages(response, "Registration failed.") : [CONNECTION_ERROR]);
        return;
      }
      const { message } = (await response.json?.().catch(() => null)) ?? {};
      setCreated(message || "Your account is ready.");
    } finally {
      setLoading(false);
    }
  };

  const goToLogin = () => {
    // Remove only the "code" parameter — preserve any other param (e.g. a GM
    // deep-linked "game" id) so it survives this reload.
    removeUrlParam("code");
    window.location.reload();
  };

  // Stays until it is read: it may say to look for a mail.
  if (created) {
    return (
      <Stack gap={4} className="nm_authForm" role="status">
        <Heading as="h6" size="xs">Account created</Heading>
        <Text fontSize="sm">{created}</Text>
        <Button onClick={goToLogin}>Go to login</Button>
      </Stack>
    );
  }

  if (codeError) return <InvalidInvite onBack={onBack} />;

  return (
    <form
      onKeyUp={submitOnEnter(onFormSubmit)}
      onSubmit={(e) => e.preventDefault()}
      className="nm_authForm"
    >
      <HoneypotInput value={trap} onChange={setTrap} />
      <Stack spacing={4}>
        <AuthErrors messages={errors} />
        <Heading as="h6" size="xs">
          Login
        </Heading>
        <Input
          placeholder="Login"
          size="md"
          value={form.UserName}
          onInput={(input) => setField("UserName", input.target.value)}
        />
        <Heading as="h6" size="xs">
          Password
        </Heading>
        <Input
          pr="4.5rem"
          type="password"
          value={form.password}
          placeholder="Enter password"
          onInput={(input) => setField("password", input.target.value)}
        />

        <Heading as="h6" size="xs">
          Confirm Password
        </Heading>
        <Input
          pr="4.5rem"
          type="password"
          value={form.confirmPassword}
          placeholder="Enter password"
          onInput={(input) => setField("confirmPassword", input.target.value)}
        />

        <Heading as="h6" size="xs">
          Email (optional)
        </Heading>
        <Input
          pr="4.5rem"
          type="text"
          value={form.email}
          placeholder="Enter email"
          onInput={(input) => setField("email", input.target.value)}
        />
        <Text fontSize="xs" color="gray.400">Only used to reset a forgotten password.</Text>

        {requiresCode && (
          <>
            <Heading as="h6" size="xs">
              Invite code
            </Heading>
            <Input
              pr="4.5rem"
              type="text"
              placeholder="Code"
              value={form.inviteCode}
              disabled={Boolean(code)}
              onInput={(input) => setField("inviteCode", input.target.value)}
              borderColor={code && !codeError ? "green" : "gray.200"}
            />
          </>
        )}
        <Button loading={loading} onClick={onFormSubmit}>Register</Button>
        {onBack && (
          <Button variant="ghost" size="sm" onClick={onBack}>
            {code ? "I already have an account" : "Back to login"}
          </Button>
        )}
      </Stack>
    </form>
  );
};
