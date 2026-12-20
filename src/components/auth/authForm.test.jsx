import { screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { renderWithProviders } from '../../setupTests';

// The sign-in and register forms say why they were refused, and an invite link that no
// longer works still leads to the login.

vi.mock('../../helpers/CentralWebHelper', () => ({
  default: { BaseUrl: 'https://central.example/api', getAsync: vi.fn(), getNoResp: vi.fn(), post: vi.fn(), postAsync: vi.fn() },
}));
vi.mock('../../helpers/WebHelper', () => ({
  default: { getAsync: vi.fn(), getNoResp: vi.fn(), post: vi.fn(), postAsync: vi.fn(), getResourceString: vi.fn((p) => p) },
}));
vi.mock('../ui/toaster', () => ({ toaster: { create: vi.fn() } }));
vi.mock('../../helpers/TokenStore', () => ({ default: { clear: vi.fn(), setAccessToken: vi.fn() } }));
vi.mock('../PlayerMainApp', () => ({ PlayerMainApp: () => <div>player lobby</div> }));
vi.mock('../MainApp', () => ({ MainApp: () => <div>gm lobby</div> }));

import CentralWebHelper from '../../helpers/CentralWebHelper';
import WebHelper from '../../helpers/WebHelper';
import { refusalMessages } from './authForm';
import { PlayerLoginPanel } from './PlayerLoginPanel';
import { PlayerRegisterForm } from './PlayerRegisterForm';
import { toaster } from '../ui/toaster';
import { LoginPanel } from './LoginPanel';
import { RegisterForm } from '../gameLobby/RegisterForm';
import { PlayerApp } from '../PlayerApp';
import { GMApp } from '../GMApp';

const answer = (status, body) => ({ ok: status < 300, status, json: async () => body });

beforeEach(() => {
  vi.resetAllMocks();
  CentralWebHelper.getAsync.mockResolvedValue(undefined);
  WebHelper.getAsync.mockResolvedValue(undefined);
  window.history.replaceState(null, '', '/');
});

describe('refusalMessages', () => {
  it.each([
    ['Central, one line per field', answer(400, { error: 'A. B.', errors: [{ msg: 'A.' }, { msg: 'B.' }] }), ['A.', 'B.']],
    ['Central, one reason', answer(409, { error: 'Taken.' }), ['Taken.']],
    ['the GM server', answer(400, { message: 'One\r\nTwo' }), ['One', 'Two']],
    ["ASP.NET's own checks", answer(400, { title: 'x', errors: { Email: ['The Email field is required.'] } }), ['The Email field is required.']],
    ['an older GM server', answer(401, 'Wrong credentials'), ['Wrong credentials']],
    ['nothing readable', { status: 400, json: async () => { throw new Error('no'); } }, ['fallback']],
  ])('reads %s', async (_name, resp, expected) => {
    expect(await refusalMessages(resp, 'fallback')).toEqual(expected);
  });

  it('names a block or a server fault when the answer does not', async () => {
    expect((await refusalMessages(answer(429, null), 'f'))[0]).toMatch(/too many/i);
    expect((await refusalMessages(answer(502, null), 'f'))[0]).toMatch(/server/i);
  });
});

describe('player register form', () => {
  it.each([
    [{ pendingEmail: 'a@b.pl', mailSent: true }, /logged in.*sent a mail to a@b\.pl/],
    [{ pendingEmail: 'a@b.pl', mailSent: false }, /no mail can be sent to it today/],
    [{}, /logged in\.$/],
  ])('tells about confirming the email: %j', async (body, expected) => {
    CentralWebHelper.postAsync.mockResolvedValue(answer(201, { accessToken: 't', ...body }));
    renderWithProviders(<PlayerRegisterForm requiresCode={false} OnSuccess={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /register/i }));

    await waitFor(() => expect(toaster.create).toHaveBeenCalled());
    expect(toaster.create.mock.calls[0][0].description).toMatch(expected);
  });
});

describe('login forms', () => {
  const blocked = answer(429, { error: 'Please wait 15 minutes.' });

  it.each([
    ['player client', () => <PlayerLoginPanel OnSuccess={vi.fn()} />, CentralWebHelper],
    ['GM app', () => <LoginPanel OnSuccess={vi.fn()} />, WebHelper],
  ])('%s: says why signing in was refused', async (_name, form, helper) => {
    helper.post.mockImplementation((_path, _body, _onok, onerror) => onerror(blocked));
    renderWithProviders(form());

    fireEvent.click(screen.getByRole('button', { name: /login/i }));

    expect(await screen.findByText('Please wait 15 minutes.')).toBeInTheDocument();
  });

  it('GM app: links to the password recovery when Central has it', () => {
    renderWithProviders(<LoginPanel OnSuccess={vi.fn()} passwordRecovery />);
    expect(screen.getByRole('link', { name: /forgot your password/i })).toHaveAttribute('href', 'https://central.example/profile');
  });

  it('Enter on another button of the form does not sign in', async () => {
    const user = userEvent.setup();
    const onRegister = vi.fn();
    renderWithProviders(<LoginPanel OnSuccess={vi.fn()} onRegister={onRegister} />);

    screen.getByRole('button', { name: /create an account/i }).focus();
    await user.keyboard('{Enter}');

    expect(onRegister).toHaveBeenCalledTimes(1);
    expect(WebHelper.post).not.toHaveBeenCalled();
  });
});

describe('GM register form', () => {
  const submit = () => fireEvent.click(screen.getByRole('button', { name: /register/i }));

  it('shows every kind of refusal', async () => {
    WebHelper.postAsync.mockResolvedValueOnce(answer(400, { errors: { Email: ['The Email field is required.'] } }));
    renderWithProviders(<RegisterForm requiresCode={false} />);

    submit();
    expect(await screen.findByText('The Email field is required.')).toBeInTheDocument();

    WebHelper.postAsync.mockResolvedValueOnce(undefined);
    await waitFor(() => expect(screen.getByRole('button', { name: /register/i })).not.toBeDisabled());
    submit();
    expect(await screen.findByText(/could not reach the server/i)).toBeInTheDocument();
  });

  it('once registered, shows what the server says and leads to the login', async () => {
    WebHelper.postAsync.mockResolvedValue(answer(200, { message: 'We sent a mail to a@b.pl.' }));
    renderWithProviders(<RegisterForm requiresCode={false} />);

    submit();

    expect(await screen.findByText('We sent a mail to a@b.pl.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /go to login/i })).toBeInTheDocument();
  });

  it('says so when the passwords differ', async () => {
    renderWithProviders(<RegisterForm requiresCode={false} />);
    fireEvent.input(screen.getAllByPlaceholderText('Enter password')[0], { target: { value: 'one-thing' } });

    submit();

    expect(await screen.findByText('Passwords do not match.')).toBeInTheDocument();
    expect(WebHelper.postAsync).not.toHaveBeenCalled();
  });
});

describe.each([
  ['player client', PlayerApp, CentralWebHelper],
  ['GM app', GMApp, WebHelper],
])('%s: opened from an invite link', (_name, App, helper) => {
  const open = (checkCode, { loggedIn = false } = {}) => {
    window.history.replaceState(null, '', '/?code=abc');
    helper.getNoResp.mockImplementation((path, onok, onerror, onException) => {
      if (path === 'user/checklogin') return loggedIn ? onok() : onerror(answer(401));
      return checkCode({ onok, onerror, onException });
    });
    renderWithProviders(<App />);
  };

  it('a used link leads to the login', async () => {
    open(({ onerror }) => onerror(answer(400)));

    expect(await screen.findByText(/already used or has expired/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /go to login/i }));

    expect(await screen.findByRole('button', { name: /^login$/i })).toBeInTheDocument();
  });

  it('a link that cannot be checked still opens the form', async () => {
    open(({ onException }) => onException(new Error('down')));

    expect(await screen.findByRole('button', { name: /^register$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /already have an account/i })).toBeInTheDocument();
  });

  it('someone signed in goes on to the app', async () => {
    open(({ onok }) => onok(), { loggedIn: true });

    expect(await screen.findByText(/lobby/)).toBeInTheDocument();
  });
});
