import * as React from 'react';
import { Stack, Heading, Input, Button } from '@chakra-ui/react'
import WebHelper from '../../helpers/WebHelper';
import UtilityHelper from '../../helpers/UtilityHelper';
import { toaster } from '../ui/toaster';
import { AuthErrors, ForgotPasswordLink, refusalMessages, submitOnEnter } from './authForm';

export const LoginPanel = ({ OnSuccess, onRegister, passwordRecovery = false }) => {
    const [isLogging, setisLogging] = React.useState(false);
    const [errors, setErrors] = React.useState([]);
    const error = errors.length > 0;
    const [loginForm, setLoginForm] = React.useState({});
    const onFormSubmit = () => {
        if (isLogging) return;
        setisLogging(true);
        setErrors([]);
        WebHelper.post("User/login", 
        loginForm, 
        (result) => 
        {
            setisLogging(false);
            OnSuccess();
        }, 
        async (resp) => {
            setErrors(await refusalMessages(resp, 'Signing in failed. Check your username and password.'));
            setisLogging(false);
        },
        () => { setisLogging(false); toaster.create(UtilityHelper.GenerateConnectionErrorToast());})
    }

    return (
        <form onKeyUp={submitOnEnter(onFormSubmit)} onSubmit={(e) => e.preventDefault()} className="nm_authForm">
            <Stack spacing={4} borderColor={error ? "tomato" : "gray.200"}>
                <AuthErrors messages={errors} />
                <Heading as="h6" size="xs">Login</Heading>
                <Input placeholder="Login" size="md" onInput={(input) => setLoginForm({ ...loginForm, UserName: input.target.value })} />
                <Heading as="h6" size="xs">Password</Heading>
                <Input pr="4.5rem" type="password" placeholder="Enter password" onInput={(input) => setLoginForm({ ...loginForm, password: input.target.value })} borderColor={error ? "tomato" : "gray.200"}/>
                <Button variant={'outline'} loading={isLogging} onClick={onFormSubmit}>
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
    )
}
export default LoginPanel;