import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { WebHelper } from './WebHelper';
import { ActiveWebHelper } from './transport';
import { addContent, contentPreview, creditLine, listContent, makePack, sharedContentAvailable } from './sharedContent';

const answer = (status, body) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

describe('sharedContent', () => {
  beforeEach(() => {
    ActiveWebHelper.GameId = 'game-1'; // as Game sets it
    globalThis.fetch = vi.fn();
  });
  afterEach(() => {
    ActiveWebHelper.GameId = undefined;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  // Over the data channel the server gets no cookies, so no Central login.
  it('asks the GM server itself, with the cookies, for the game', async () => {
    fetch.mockResolvedValue(answer(200, { data: [] }));

    await listContent({ search: ' old mill&x ', type: 'map', tag: '', page: 2 });

    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe(`${WebHelper.ApiAddress}/Content/List?q=old%20mill%26x&type=map&page=2&gameid=game-1`);
    expect(options.credentials).toBe('include');
  });

  it('makes a pack over whichever way the game is connected, and gives the reason when it cannot', async () => {
    const post = vi.spyOn(ActiveWebHelper, 'postAsync');
    post.mockResolvedValueOnce({ status: 200, body: { json: '{}', cards: 1, template: 'T', leftOut: [] } });
    await expect(makePack(['a'])).resolves.toMatchObject({ json: '{}', cards: 1 });
    expect(post).toHaveBeenCalledWith('Content/MakePack', { cardIds: ['a'] });

    post.mockResolvedValueOnce({ status: 400, body: { error: 'One template.' } });
    await expect(makePack(['a'])).rejects.toMatchObject({ message: 'One template.' });
    post.mockResolvedValueOnce(undefined);
    await expect(makePack(['a'])).rejects.toThrow(/try again/);
  });

  it('gives the server\'s reason when it refuses', async () => {
    fetch.mockResolvedValue(answer(403, { error: 'Confirm your email.', code: 'not_trusted' }));

    await expect(addContent('i')).rejects.toMatchObject({ message: 'Confirm your email.', code: 'not_trusted', status: 403 });
  });

  it('says something for an answer without a reason, and when nothing answers', async () => {
    fetch.mockResolvedValueOnce(answer(500, '<html>'));
    await expect(listContent()).rejects.toThrow(/500/);
    fetch.mockResolvedValueOnce(answer(401, ''));
    await expect(listContent()).rejects.toThrow(/Log in again/);
    fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(listContent()).rejects.toThrow(/can't be reached/);
  });

  it('loads a preview once, and again only after a failure', async () => {
    fetch.mockResolvedValueOnce(answer(502, {}));
    await expect(contentPreview('p')).rejects.toThrow();
    fetch.mockImplementation(async () => answer(200, { data: 'AQID', mimeType: 'image/webp' }));

    expect(await contentPreview('p')).toBe('data:image/webp;base64,AQID');
    await contentPreview('p');

    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('credits: the author and the licence\'s name, an unknown licence by its key', () => {
    expect(creditLine({ author: 'Ann', licence: 'cc-by-4.0' })).toBe('by Ann · CC BY 4.0');
    expect(creditLine({ licence: 'new-one' })).toBe('new-one');
    expect(creditLine({ name: 'mine.png' })).toBeNull();
  });

  it('is offered in the GM\'s app only', () => {
    expect(sharedContentAvailable()).toBe(true);
    vi.stubEnv('REACT_APP_MODE', 'player');
    expect(sharedContentAvailable()).toBe(false);
    vi.stubEnv('REACT_APP_MODE', 'demo');
    expect(sharedContentAvailable()).toBe(false);
  });
});
