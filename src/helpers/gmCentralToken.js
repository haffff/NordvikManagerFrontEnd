import { WebHelper } from './WebHelper';
import TokenStore from './TokenStore';

// The GM app's Central access token (for signaling) comes from its GM backend: the GM's
// browser has no Central cookie, while the backend keeps the Central refresh token.
// Resolves true once a fresh token is stored, false when the backend says to log in again,
// and null when it couldn't be asked (or an older backend returned no token).
export async function refreshCentralTokenViaBackend() {
  try {
    const resp = await fetch(`${WebHelper.ApiAddress}/user/refresh-central`, {
      method: 'POST',
      credentials: 'include',
    });
    if (resp.status === 401 || resp.status === 403) return false;
    if (!resp.ok) return null;
    const data = await resp.json().catch(() => null);
    if (!data?.accessToken) return null;
    TokenStore.setAccessToken(data.accessToken);
    return true;
  } catch {
    return null;
  }
}

// The GM's ICE servers (STUN, and TURN with credentials), fetched by its GM backend: Central
// only answers pages on its own addresses, and a GM server's page (localhost, a LAN address,
// its own domain) isn't one. Resolves Central's answer ({ iceServers, ttl }), or null when the
// backend couldn't give it (an older backend, no Central login, Central unreachable).
// sessionId names the game's Central session: Central gives TURN only for a game the user is in.
export async function iceServersViaBackend(sessionId) {
  try {
    const query = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : '';
    const resp = await fetch(`${WebHelper.ApiAddress}/user/ice-servers${query}`, { credentials: 'include' });
    if (!resp.ok) return null;
    const data = await resp.json().catch(() => null);
    return Array.isArray(data?.iceServers) && data.iceServers.length ? data : null;
  } catch {
    return null;
  }
}
