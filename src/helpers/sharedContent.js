import { WebHelper } from './WebHelper';
import { ActiveWebHelper } from './transport';
import { isDemo, isPlayerMode } from './appMode';

// Images shared on Central, through the GM server (api/Content). The server asks Central with the
// caller's own Central login, which is in their cookies on that server (or held by the browser
// host). So this uses WebHelper, not the data channel, which carries no cookies; the player client
// has no login on the GM server and doesn't offer shared content at all.

export const sharedContentAvailable = () => !isPlayerMode() && !isDemo();

export const CONTENT_TYPES = [
  { value: 'map', label: 'Maps', one: 'Map' },
  { value: 'portrait', label: 'Portraits', one: 'Portrait' },
  { value: 'token', label: 'Tokens', one: 'Token' },
];
export const contentTypeName = (type) => CONTENT_TYPES.find((t) => t.value === type)?.one ?? type ?? '';

// Central's licence keys (its services/content/contentService.js). One it adds later shows as its key.
const LICENCES = {
  'cc0': { name: 'CC0 (public domain)', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  'cc-by-4.0': { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
  'cc-by-sa-4.0': { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
  'cc-by-nc-4.0': { name: 'CC BY-NC 4.0', url: 'https://creativecommons.org/licenses/by-nc/4.0/' },
  'own-free-use': { name: 'Free to use in games here' },
};
export const licenceOf = (key) => LICENCES[key] ?? { name: key ?? '' };

/** "by Ann · CC BY 4.0" for a material or an item; null without credits. */
export const creditLine = (item) =>
  [item?.author && `by ${item.author}`, item?.licence && licenceOf(item.licence).name].filter(Boolean).join(' · ') || null;

export class SharedContentError extends Error {
  constructor(message, { status, code } = {}) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function call(method, action, params = {}, body) {
  // encodeURIComponent, not URLSearchParams: the browser host doesn't read "+" as a space.
  const query = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
  let response; // which game: the data channel's helper knows, as Game sets it there
  try {
    response = await fetch(WebHelper.addGameId(`${WebHelper.ApiAddress}/Content/${action}${query && `?${query}`}`, ActiveWebHelper.GameId), {
      method,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new SharedContentError("The GM server can't be reached. Check the connection and try again.");
  }
  const answer = await response.json().catch(() => null);
  if (response.ok && answer) return answer;
  const fallback = response.status === 401 ? 'Your login has ended. Log in again and try once more.'
    : `The GM server couldn't do this (${response.status}).`;
  throw new SharedContentError(answer?.error || fallback, { status: response.status, code: answer?.code });
}

/** A page of items: { data, page, total, pageSize }; an item the game has carries its materialId. */
export const listContent = ({ search, type, tag, page = 1 } = {}) => call('GET', 'List', { q: search?.trim(), type, tag, page });

/** Adds an item to the game: { id, name, alreadyAdded }, id being the material's. */
export const addContent = (id) => call('POST', 'Add', {}, { id });

// Previews, by item: an item's picture never changes, and going back to a list shouldn't load
// them again. The oldest go first.
const KEPT_PREVIEWS = 200;
const previews = new Map();

/** An item's preview as a data: address. */
export function contentPreview(id) {
  const known = previews.get(id);
  if (known) return known;
  const loading = call('GET', 'Thumbnail', { id }).then(({ data, mimeType }) => `data:${mimeType};base64,${data}`);
  previews.set(id, loading);
  if (previews.size > KEPT_PREVIEWS) previews.delete(previews.keys().next().value);
  loading.catch(() => previews.delete(id)); // to be asked again
  return loading;
}
