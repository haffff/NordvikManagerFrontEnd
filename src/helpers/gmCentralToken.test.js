import { vi, describe, it, expect, afterEach } from 'vitest';
import TokenStore from './TokenStore';
import { refreshCentralTokenViaBackend, iceServersViaBackend } from './gmCentralToken';

// The GM app has no Central cookie: its Central access token comes from the GM backend,
// which refreshes it with the refresh token it keeps.
describe('refreshCentralTokenViaBackend', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    TokenStore.setAccessToken(null);
  });

  const serve = (respond) => {
    const fetchMock = vi.fn(respond);
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };

  it('stores the access token the backend returns', async () => {
    const fetchMock = serve(async () => new Response('{"refreshed":true,"accessToken":"fresh"}', { status: 200 }));

    expect(await refreshCentralTokenViaBackend()).toBe(true);

    expect(TokenStore.getAccessToken()).toBe('fresh');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/user\/refresh-central$/);
    expect(init).toMatchObject({ method: 'POST', credentials: 'include' });
  });

  it('is false when the backend says to log in again', async () => {
    serve(async () => new Response('{}', { status: 401 }));
    expect(await refreshCentralTokenViaBackend()).toBe(false);
  });

  it('is null when it could not ask (5xx, network, no token in the answer)', async () => {
    for (const respond of [
      async () => new Response('', { status: 502 }),
      async () => { throw new Error('offline'); },
      async () => new Response('{"refreshed":true}', { status: 200 }),
    ]) {
      serve(respond);
      expect(await refreshCentralTokenViaBackend()).toBeNull();
    }
  });
});

// Central refuses a GM server's page, so the GM app gets its ICE servers through its backend.
describe('iceServersViaBackend', () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns the backend's answer", async () => {
    const answer = { iceServers: [{ urls: ['turn:t:3478'], username: 'u', credential: 'c' }], ttl: 60 };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(answer), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await iceServersViaBackend()).toEqual(answer);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/user\/ice-servers$/);
    expect(init).toMatchObject({ credentials: 'include' });
  });

  it('names the session, which TURN credentials are for', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await iceServersViaBackend('session 1');
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/user\/ice-servers\?sessionId=session%201$/);
  });

  it('is null when the backend has none to give', async () => {
    for (const respond of [
      async () => new Response('{}', { status: 404 }), // an older backend
      async () => new Response('{}', { status: 503 }),
      async () => { throw new Error('offline'); },
      async () => new Response('{"iceServers":[]}', { status: 200 }),
    ]) {
      vi.stubGlobal('fetch', vi.fn(respond));
      expect(await iceServersViaBackend()).toBeNull();
    }
  });
});
