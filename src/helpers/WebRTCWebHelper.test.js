import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

// WebHelper.getResourceString is only used by getResourceString()/getMaterialAsync
// fallback paths, not touched by these tests — mock it out so importing the real
// module doesn't pull in fetch/env-dependent code.
vi.mock('./WebHelper', () => ({
  default: { getResourceString: vi.fn() },
}));

const convertBlobToB64 = vi.fn();
vi.mock('./UtilityHelper', () => ({
  default: { ConvertBlobToB64: (...args) => convertBlobToB64(...args) },
}));

vi.mock('./ResourceCache', () => ({
  default: { get: vi.fn(), put: vi.fn() },
}));

import WebRTCWebHelperInstance from './WebRTCWebHelper';
import ResourceCache from './ResourceCache';
import requestWatch from './requestWatch';

// Regression coverage for reset() — added so a request still sitting in _queue
// (channel not open yet) or _pending (sent, awaiting response) at game-exit time
// doesn't survive into the next game session. See WebRTCManager.Close(), which
// calls this on every session end.
describe('WebRTCWebHelper.reset', () => {
  beforeEach(() => {
    WebRTCWebHelperInstance._pending = new Map();
    WebRTCWebHelperInstance._queue = [];
    WebRTCWebHelperInstance.GameId = 'game-a';
  });

  it('rejects and clears every pending (sent, awaiting response) request', async () => {
    const reject = vi.fn();
    const timeoutHandle = setTimeout(() => {}, 30000);
    WebRTCWebHelperInstance._pending.set('req-1', { resolve: vi.fn(), reject, timeoutHandle });

    WebRTCWebHelperInstance.reset();

    expect(reject).toHaveBeenCalledTimes(1);
    expect(reject.mock.calls[0][0]).toBeInstanceOf(Error);
    expect(WebRTCWebHelperInstance._pending.size).toBe(0);
  });

  it('rejects and clears every queued (not yet sent) request', () => {
    const reject = vi.fn();
    const timeoutHandle = setTimeout(() => {}, 30000);
    WebRTCWebHelperInstance._queue.push({ message: { id: 'q-1' }, resolve: vi.fn(), reject, timeoutHandle });

    WebRTCWebHelperInstance.reset();

    expect(reject).toHaveBeenCalledTimes(1);
    expect(WebRTCWebHelperInstance._queue).toHaveLength(0);
  });

  it('clears each timeout handle so it cannot fire its own (double) rejection later', () => {
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
    const timeoutHandle = setTimeout(() => {}, 30000);
    WebRTCWebHelperInstance._pending.set('req-1', { resolve: vi.fn(), reject: vi.fn(), timeoutHandle });

    WebRTCWebHelperInstance.reset();

    expect(clearSpy).toHaveBeenCalledWith(timeoutHandle);
    clearSpy.mockRestore();
  });

  it('does NOT clear GameId — Game.js/MainApp own that lifecycle, and clearing it here would drop the gameid off requests made between forceReconnect() and the next render', () => {
    WebRTCWebHelperInstance.reset();
    expect(WebRTCWebHelperInstance.GameId).toBe('game-a');
  });
});

// Regression coverage for the missing .catch() on postMaterial's promise chain —
// a FileReader failure inside ConvertBlobToB64 used to produce an unhandled
// rejection and never call onerror/onException.
describe('WebRTCWebHelper.postMaterial', () => {
  beforeEach(() => {
    convertBlobToB64.mockReset();
  });

  it('calls onException (not silently swallowed / unhandled) when ConvertBlobToB64 rejects', async () => {
    const error = new Error('FileReader failed');
    convertBlobToB64.mockRejectedValue(error);
    const onException = vi.fn();

    WebRTCWebHelperInstance.postMaterial({ name: 'a.png', type: 'image/png' }, vi.fn(), vi.fn(), onException);

    // Let the rejected promise's .catch() run
    await new Promise((r) => setTimeout(r, 0));

    expect(onException).toHaveBeenCalledWith(error);
  });

  it('falls back to console.error when no onException handler is given', async () => {
    const error = new Error('FileReader failed');
    convertBlobToB64.mockRejectedValue(error);
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    WebRTCWebHelperInstance.postMaterial({ name: 'a.png', type: 'image/png' }, vi.fn(), vi.fn());
    await new Promise((r) => setTimeout(r, 0));

    expect(consoleSpy).toHaveBeenCalledWith(error);
    consoleSpy.mockRestore();
  });
});

// Uploads are now fed into the data channel as it drains, so sending a big
// request can take a while: the response timeout starts once it's all sent.
describe('WebRTCWebHelper sending', () => {
  let finishSend;
  let failSend;
  let transport;

  beforeEach(() => {
    vi.useFakeTimers();
    WebRTCWebHelperInstance._pending = new Map();
    WebRTCWebHelperInstance._queue = [];
    transport = {
      isChannelReady: () => true,
      sendRaw: vi.fn((message, opts) => new Promise((resolve, reject) => {
        transport.lastOpts = opts;
        finishSend = resolve;
        failSend = reject;
      })),
    };
    WebRTCWebHelperInstance._transport = transport;
  });

  afterEach(() => {
    vi.useRealTimers();
    WebRTCWebHelperInstance._transport = null;
  });

  it('a slow send does not time out; the wait for the response does', async () => {
    const result = WebRTCWebHelperInstance.postAsync('materials/addresource', { data: 'x' });
    let error;
    result.catch((e) => { error = e; });

    await vi.advanceTimersByTimeAsync(5 * 60_000); // still sending after 5 minutes
    expect(error).toBeUndefined();

    finishSend();
    await vi.advanceTimersByTimeAsync(31_000);
    expect(error?.message).toMatch(/timeout/i);
  });

  // A refresh that gets no answer must still end: getAsync answers undefined, get() its exception handler, and the status bar hears of both.
  it('getAsync answers undefined when no answer comes', async () => {
    const result = WebRTCWebHelperInstance.getAsync('battlemap/gettree?entityType=1');
    finishSend();
    await vi.advanceTimersByTimeAsync(31_000);
    await expect(result).resolves.toBeUndefined();
  });

  it('get() hands no answer to its exception handler, not to the error handler', async () => {
    const onok = vi.fn();
    const onerror = vi.fn();
    const onException = vi.fn();
    WebRTCWebHelperInstance.get('materials/getresources', onok, onerror, onException);
    finishSend();
    await vi.advanceTimersByTimeAsync(31_000);
    expect(onok).not.toHaveBeenCalled();
    expect(onerror).not.toHaveBeenCalled(); // it expects a response: { status, body }
    expect(onException).toHaveBeenCalledWith(expect.any(Error));
  });

  it('counts a request waiting over 3 s as slow and reports its timeout', async () => {
    requestWatch._reset();
    const events = [];
    requestWatch.subscribe((e) => events.push(e));
    const result = WebRTCWebHelperInstance.getAsync('materials/getcards');
    finishSend();

    await vi.advanceTimersByTimeAsync(3_100);
    expect(requestWatch.slowCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(28_000);
    await result;
    expect(requestWatch.slowCount()).toBe(0);
    expect(events.map((e) => e.type)).toEqual(['slow', 'slow', 'timeout']);
  });

  it('does not count downloads or uploads as slow requests', async () => {
    requestWatch._reset();
    const result = WebRTCWebHelperInstance._sendRequest('GET', 'materials/resourcerange?id=r1');
    result.catch(() => {});
    finishSend();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(requestWatch.slowCount()).toBe(0);
  });

  // A big response arrives in many chunks: while they come, the request isn't given up on.
  // Only that request: another one whose answer was lost still times out.
  it('waits as long as its own response keeps arriving, and 30 s after it stops', async () => {
    // _sendRequest: getAsync answers undefined instead of rejecting.
    const result = WebRTCWebHelperInstance._sendRequest('GET', 'materials/resource?id=r1');
    let error;
    result.catch((e) => { error = e; });
    finishSend();
    await vi.advanceTimersByTimeAsync(0);
    const other = WebRTCWebHelperInstance._sendRequest('GET', 'chat/messages');
    let otherError;
    other.catch((e) => { otherError = e; });
    finishSend();
    await vi.advanceTimersByTimeAsync(0);
    const [id] = [...WebRTCWebHelperInstance._pending.keys()];

    for (let i = 0; i < 6; i++) {
      await vi.advanceTimersByTimeAsync(25_000);
      WebRTCWebHelperInstance.responseProgress(id);
      WebRTCWebHelperInstance.responseProgress(undefined); // a chunk nobody can tell: extends nothing
    }
    expect(error).toBeUndefined(); // 150 s in, still coming
    expect(otherError?.message).toMatch(/timeout/i);

    await vi.advanceTimersByTimeAsync(31_000);
    expect(error?.message).toMatch(/timeout/i);
  });

  it('a failed send rejects the request and forgets it', async () => {
    const result = WebRTCWebHelperInstance.postAsync('materials/addresource', { data: 'x' });

    failSend(new Error('Data channel closed'));

    await expect(result).rejects.toThrow('Data channel closed');
    expect(WebRTCWebHelperInstance._pending.size).toBe(0);
  });

  it('postMaterial reports upload progress as a fraction', async () => {
    convertBlobToB64.mockResolvedValue('b64');
    const onProgress = vi.fn();

    WebRTCWebHelperInstance.postMaterial({ name: 'a.png', type: 'image/png' }, vi.fn(), vi.fn(), vi.fn(), onProgress);
    await vi.advanceTimersByTimeAsync(0);
    transport.lastOpts.onProgress(250, 1000);

    expect(onProgress).toHaveBeenCalledWith(0.25);
  });
});

// Resources are kept in the browser (ResourceCache) with the server's version, and
// only downloaded again when the server says the version changed. They come in pieces
// (materials/resourcerange): other messages get through in between, and a big file
// shows progress.
describe('WebRTCWebHelper.getMaterialAsync', () => {
  const bytesOf = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0)).buffer;
  const readText = (blob) => new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsText(blob);
  });
  let send;
  let files; // id or key → { text, mimeType, version }
  let failures; // start → how many times that piece fails first
  let hasRangeRoute;

  // A fake GM backend: materials/resourcerange and materials/resource (whole file, thumbnails).
  const answer = async (method, path) => {
    const url = new URL('http://x/' + path);
    const ref = url.searchParams.get('id') || url.searchParams.get('key');
    const file = files[ref];
    const ifVersion = url.searchParams.get('ifVersion');
    if (url.pathname === '/materials/resourcerange') {
      if (!hasRangeRoute || !file) return { status: 404, body: null };
      const start = Number(url.searchParams.get('start'));
      if ((failures[start] ?? 0) > 0) { failures[start]--; throw new Error('WebRTC API timeout'); }
      if (ifVersion === file.version) return { status: 200, body: { notModified: true, start, total: file.text.length, version: file.version } };
      const part = file.text.slice(start, start + Number(url.searchParams.get('length')));
      return { status: 200, body: { data: btoa(part), start, total: file.text.length, mimeType: file.mimeType, version: file.version } };
    }
    if (!file) return { status: 404, body: null };
    if (ifVersion === file.version) return { status: 200, body: { notModified: true, version: file.version } };
    return { status: 200, body: { data: btoa(file.text), mimeType: file.mimeType, version: file.version } };
  };
  const paths = () => send.mock.calls.map((c) => c[1]);

  beforeEach(() => {
    vi.clearAllMocks();
    WebRTCWebHelperInstance.GameId = 'game-1';
    WebRTCWebHelperInstance.pieceSize = 4;
    files = { r1: { text: 'music', mimeType: 'audio/mpeg', version: 'v1' } };
    failures = {};
    hasRangeRoute = true;
    ResourceCache.get.mockResolvedValue(null);
    ResourceCache.put.mockResolvedValue(true);
    send = vi.spyOn(WebRTCWebHelperInstance, '_sendRequest').mockImplementation(answer);
  });

  afterEach(() => { send.mockRestore(); delete WebRTCWebHelperInstance.pieceSize; });

  it('fetches the file in pieces, assembles it and stores it whole with its version', async () => {
    files.r1.text = 'abcdefghij';
    const progress = vi.fn();

    const blob = await WebRTCWebHelperInstance.getMaterialAsync('r1', null, null, false, { onProgress: progress });

    expect(paths()).toEqual([
      'materials/resourcerange?id=r1&start=0&length=4',
      'materials/resourcerange?id=r1&start=4&length=4',
      'materials/resourcerange?id=r1&start=8&length=4',
    ]);
    expect(await readText(blob)).toBe('abcdefghij');
    expect(blob.type).toBe('audio/mpeg');
    const [key, stored] = ResourceCache.put.mock.calls[0];
    expect(key).toBe('game-1:r1');
    expect(stored.version).toBe('v1');
    expect(new Uint8Array(stored.data)).toEqual(new Uint8Array(bytesOf('abcdefghij')));
    expect(progress.mock.calls.map(([f]) => f)).toEqual([0.4, 0.8, 1]);
  });

  it('a small file is one request', async () => {
    files.r1.text = 'abc';
    expect(await readText(await WebRTCWebHelperInstance.getMaterialAsync('r1'))).toBe('abc');
    expect(paths()).toEqual(['materials/resourcerange?id=r1&start=0&length=4']);
  });

  it('cached and unchanged: asks with its version and uses the cached bytes', async () => {
    ResourceCache.get.mockResolvedValue({ data: bytesOf('music'), mimeType: 'audio/mpeg', version: 'v1' });

    const blob = await WebRTCWebHelperInstance.getMaterialAsync('r1');

    expect(paths()).toEqual(['materials/resourcerange?id=r1&start=0&length=4&ifVersion=v1']);
    expect(blob.type).toBe('audio/mpeg');
    expect(await readText(blob)).toBe('music');
    expect(ResourceCache.put).not.toHaveBeenCalled();
  });

  it('cached but changed on the server: new bytes returned and stored', async () => {
    ResourceCache.get.mockResolvedValue({ data: bytesOf('old'), mimeType: 'audio/mpeg', version: 'v0' });
    files.r1.text = 'new';

    expect(await readText(await WebRTCWebHelperInstance.getMaterialAsync('r1'))).toBe('new');
    expect(ResourceCache.put.mock.calls[0][1].version).toBe('v1');
  });

  it('a piece that fails is asked for again; one that keeps failing fails the download', async () => {
    files.r1.text = 'abcdefghij';
    failures[4] = 1;
    expect(await readText(await WebRTCWebHelperInstance.getMaterialAsync('r1'))).toBe('abcdefghij');

    failures[8] = 5;
    ResourceCache.put.mockClear();
    expect(await WebRTCWebHelperInstance.getMaterialAsync('r1')).toBeUndefined();
    expect(ResourceCache.put).not.toHaveBeenCalled();
  });

  // The server may send less than asked for (its own limit): the pieces follow what it sends,
  // and a piece of the wrong length never leaves a gap in the file.
  it('pieces follow the size the server sends; a piece of the wrong length fails over to the whole file', async () => {
    files.r1.text = 'abcdefghij';
    const serverMax = 3;
    send.mockImplementation(async (m, p) => answer(m, p.replace(/length=\d+/, `length=${serverMax}`)));

    expect(await readText(await WebRTCWebHelperInstance.getMaterialAsync('r1'))).toBe('abcdefghij');
    expect(paths().filter((p) => p.includes('resourcerange')).map((p) => /start=(\d+)/.exec(p)[1])).toEqual(['0', '3', '6', '9']);

    // a piece coming back short
    send.mockClear();
    ResourceCache.put.mockClear();
    send.mockImplementation(async (m, p) => {
      const r = await answer(m, p);
      if (p.includes('start=4')) r.body.data = btoa('ef');
      return r;
    });
    expect(await readText(await WebRTCWebHelperInstance.getMaterialAsync('r1'))).toBe('abcdefghij');
    expect(paths().at(-1)).toBe('materials/resource?id=r1');
  });

  it('the file changing during the download: fetched again whole', async () => {
    files.r1.text = 'abcdefghij';
    let calls = 0;
    send.mockImplementation(async (m, p) => {
      calls++;
      if (calls === 2) files.r1 = { text: 'ABCDEFGHIJ', mimeType: 'audio/mpeg', version: 'v2' };
      return answer(m, p);
    });

    expect(await readText(await WebRTCWebHelperInstance.getMaterialAsync('r1'))).toBe('ABCDEFGHIJ');
    expect(paths().at(-1)).toBe('materials/resource?id=r1');
  });

  it('an older server without ranges: the whole file, as before', async () => {
    hasRangeRoute = false;

    expect(await readText(await WebRTCWebHelperInstance.getMaterialAsync('r1'))).toBe('music');
    expect(paths()).toEqual(['materials/resourcerange?id=r1&start=0&length=4', 'materials/resource?id=r1']);
  });

  it('text types come back as strings; thumbnails and key lookups keep their routes and cache keys', async () => {
    files['style.css'] = { text: 'body{}', mimeType: 'text/css', version: 'v1' };
    files.r2 = { text: 'body{}', mimeType: 'text/plain', version: 'v1' };

    expect(await WebRTCWebHelperInstance.getMaterialAsync(null, 'application/octet-stream', 'style.css')).toBeInstanceOf(Blob);
    expect(await WebRTCWebHelperInstance.getMaterialAsync('r2', 'text/plain')).toBe('body{}');
    await WebRTCWebHelperInstance.getMaterialAsync('r1', null, null, true);

    expect(paths()).toContain('materials/resourcerange?key=style.css&start=0&length=4');
    expect(paths()).toContain('materials/resource?id=r1&thumbnail=true');
    expect(ResourceCache.get.mock.calls.map(([k]) => k)).toEqual(['game-1:style.css', 'game-1:r2', 'game-1:t:r1']);
  });

  it('raw: the bytes and the server type, fetched or from the cache (for the Card API)', async () => {
    files.r1 = { text: 'abcdefghij', mimeType: 'application/json', version: 'v1' };
    const fetched = await WebRTCWebHelperInstance.getMaterialAsync('r1', null, null, false, { raw: true });
    expect(fetched.mimeType).toBe('application/json');
    expect(String.fromCharCode(...fetched.bytes)).toBe('abcdefghij');

    ResourceCache.get.mockResolvedValue({ data: bytesOf('cached'), mimeType: 'text/plain', version: 'v1' });
    const cached = await WebRTCWebHelperInstance.getMaterialAsync('r1', null, null, false, { raw: true });
    expect(cached).toEqual({ bytes: new Uint8Array(bytesOf('cached')), mimeType: 'text/plain' });

    hasRangeRoute = false;
    ResourceCache.get.mockResolvedValue(null);
    const whole = await WebRTCWebHelperInstance.getMaterialAsync('r1', null, null, false, { raw: true });
    expect(String.fromCharCode(...whole.bytes)).toBe('abcdefghij');
  });

  it('a missing file still returns undefined', async () => {
    expect(await WebRTCWebHelperInstance.getMaterialAsync('gone')).toBeUndefined();
    expect(ResourceCache.put).not.toHaveBeenCalled();
  });
});

// A request queued while the channel was closed that times out has already been
// reported as failed; sending it once the channel opens would run it anyway, and a
// retried POST would then run twice.
describe('WebRTCWebHelper queued request timeout', () => {
  let transport;
  beforeEach(() => {
    vi.useFakeTimers();
    WebRTCWebHelperInstance._pending = new Map();
    WebRTCWebHelperInstance._queue = [];
    transport = { ready: false, isChannelReady: () => transport.ready, sendRaw: vi.fn(() => Promise.resolve()) };
    WebRTCWebHelperInstance.setTransport(transport);
  });
  afterEach(() => {
    vi.useRealTimers();
    WebRTCWebHelperInstance.setTransport(null);
  });

  it('is never sent after it timed out', async () => {
    const request = WebRTCWebHelperInstance.postAsync('elements/add', { a: 1 });
    const outcome = request.then(() => 'sent', (e) => e.message);

    await vi.advanceTimersByTimeAsync(31_000);
    transport.ready = true;
    WebRTCWebHelperInstance.flushQueue();

    expect(transport.sendRaw).not.toHaveBeenCalled();
    expect(WebRTCWebHelperInstance._queue).toHaveLength(0);
    expect(await outcome).toMatch(/timeout/);
  });

  it('is still sent when the channel opens in time', async () => {
    WebRTCWebHelperInstance.postAsync('elements/add', { a: 1 });

    await vi.advanceTimersByTimeAsync(5_000);
    transport.ready = true;
    WebRTCWebHelperInstance.flushQueue();

    expect(transport.sendRaw).toHaveBeenCalledTimes(1);
  });
});

// A big file goes up in parts (materials/UploadStart, UploadPart, UploadFinish): no huge
// request, progress as parts arrive, and a lost part resumes from what the server has.
describe('WebRTCWebHelper.uploadInPieces', () => {
  let send;
  let server; // { bytes: number[], started: body, finished }
  let lose; // offsets whose next UploadPart is lost on the way
  let hasRoutes;

  const fake = async (method, path, body) => {
    const p = path.split('?')[0];
    if (!hasRoutes && p.startsWith('materials/upload')) return { status: 404, body: null };
    if (p === 'materials/uploadstart') {
      if (body.Key === 'taken') return { status: 409, body: { error: 'taken' } };
      if (body.Size > 100) return { status: 413, body: { error: 'over the upload limit' } };
      server.started = body;
      return { status: 200, body: { uploadId: 'u1' } };
    }
    if (p === 'materials/uploadpart') {
      if (lose.has(body.Offset)) { lose.delete(body.Offset); throw new Error('WebRTC API timeout'); }
      if (body.Offset !== server.bytes.length) return { status: 409, body: { received: server.bytes.length } };
      server.bytes.push(...Uint8Array.from(atob(body.Data), (c) => c.charCodeAt(0)));
      return { status: 200, body: { received: server.bytes.length } };
    }
    if (p === 'materials/uploadstatus') return { status: 200, body: { received: server.bytes.length } };
    if (p === 'materials/uploadfinish') { server.finished = true; return { status: 200, body: { id: 'new-res' } }; }
    if (p === 'Materials/AddResource') return { status: 200, body: { id: 'one-piece' } };
    return { status: 404, body: null };
  };
  const paths = () => send.mock.calls.map((c) => c[1].split('?')[0]);
  const blob = (text, type = 'application/pdf') => new Blob([text], { type });

  beforeEach(() => {
    WebRTCWebHelperInstance.pieceSize = 4;
    WebRTCWebHelperInstance.retryDelayMs = 0;
    server = { bytes: [], started: null, finished: false };
    lose = new Set();
    hasRoutes = true;
    send = vi.spyOn(WebRTCWebHelperInstance, '_sendRequest').mockImplementation(fake);
  });
  afterEach(() => { send.mockRestore(); delete WebRTCWebHelperInstance.pieceSize; delete WebRTCWebHelperInstance.retryDelayMs; });

  it('sends the parts in order and finishes; progress follows them', async () => {
    const progress = vi.fn();
    const result = await WebRTCWebHelperInstance.uploadInPieces(blob('abcdefghij'), { name: 'book.pdf', mimeType: 'application/pdf', key: 'pdf_src_1.pdf', storageKind: 1 }, { onProgress: progress });

    expect(result).toEqual({ status: 200, body: { id: 'new-res' } });
    expect(server.started).toMatchObject({ Name: 'book.pdf', MimeType: 'application/pdf', Key: 'pdf_src_1.pdf', StorageKind: 1, Size: 10 });
    expect(String.fromCharCode(...server.bytes)).toBe('abcdefghij');
    expect(paths()).toEqual(['materials/uploadstart', 'materials/uploadpart', 'materials/uploadpart', 'materials/uploadpart', 'materials/uploadfinish']);
    expect(progress.mock.calls.map(([f]) => f)).toEqual([0.4, 0.8, 1]);
  });

  // Over the server's upload limit: refused at the start, before any part travels, and the
  // refusal (with its reason) comes back; never sent again in one piece instead.
  it('an upload over the limit: the 413 and its reason, nothing sent', async () => {
    const onerror = vi.fn();
    WebRTCWebHelperInstance.postMaterial({ name: 'big.mp3', type: 'audio/mpeg', size: 200, slice: () => blob('x') }, vi.fn(), onerror, vi.fn());
    await vi.waitFor(() => expect(onerror).toHaveBeenCalled());

    expect(onerror.mock.calls[0][0]).toEqual({ status: 413, body: { error: 'over the upload limit' } });
    expect(paths()).toEqual(['materials/uploadstart']);
  });

  // An export to import: the server keeps it (never a resource) until Transfer/Import.
  it('an import upload: sent in parts, not finished; answers its id', async () => {
    const result = await WebRTCWebHelperInstance.uploadInPieces(blob('{"a":1}', 'application/json'), { name: 'hero.card.json', mimeType: 'application/json', forImport: true });

    expect(result).toEqual({ status: 200, body: { uploadId: 'u1' } });
    expect(server.started).toMatchObject({ Name: 'hero.card.json', ForImport: true, Size: 7 });
    expect(String.fromCharCode(...server.bytes)).toBe('{"a":1}');
    expect(server.finished).toBe(false);
    expect(paths()).not.toContain('materials/uploadfinish');
  });

  it('a lost part: asks where the upload is and carries on from there', async () => {
    lose.add(4);
    const result = await WebRTCWebHelperInstance.uploadInPieces(blob('abcdefghij'), { name: 'a.pdf' });

    expect(result.status).toBe(200);
    expect(String.fromCharCode(...server.bytes)).toBe('abcdefghij');
    expect(paths()).toContain('materials/uploadstatus');
  });

  it('an older server: null, so the caller sends it in one piece; a refused start: its answer', async () => {
    hasRoutes = false;
    expect(await WebRTCWebHelperInstance.uploadInPieces(blob('abcdefghij'), { name: 'a.pdf' })).toBeNull();

    hasRoutes = true;
    expect((await WebRTCWebHelperInstance.uploadInPieces(blob('abcdefghij'), { name: 'a.pdf', key: 'taken' })).status).toBe(409);
  });

  // Two big uploads at once kept the data channel full without a pause, and the GM backend's
  // WebRTC stack dropped the connection (seen live with two 20 MB PDFs; one at a time was fine).
  it('uploads one file at a time: the second starts when the first has finished', async () => {
    const order = [];
    send.mockImplementation(async (method, path, body) => {
      const r = await fake(method, path, body);
      order.push(path.split('?')[0].replace('materials/upload', '') + (body?.Name ? ':' + body.Name : ''));
      if (path.startsWith('materials/uploadstart')) r.body = { uploadId: 'u-' + body.Name };
      if (path.startsWith('materials/uploadpart')) r.body = { received: body.Offset + atob(body.Data).length };
      return r;
    });

    await Promise.all([
      WebRTCWebHelperInstance.uploadInPieces(blob('abcdefgh'), { name: 'one' }),
      WebRTCWebHelperInstance.uploadInPieces(blob('ABCDEFGH'), { name: 'two' }),
    ]);

    expect(order).toEqual(['start:one', 'part', 'part', 'finish', 'start:two', 'part', 'part', 'finish']);
  });

  it('a failed upload does not hold up the next one', async () => {
    hasRoutes = true;
    const first = WebRTCWebHelperInstance.uploadInPieces(blob('abcdefgh'), { name: 'a', key: 'taken' });
    const second = WebRTCWebHelperInstance.uploadInPieces(blob('abcdefgh'), { name: 'b' });
    expect((await first).status).toBe(409);
    expect((await second).status).toBe(200);
  });

  it('postMaterial: a big file goes in parts, a small one in one request', async () => {
    convertBlobToB64.mockReset().mockResolvedValue('YWJj');
    const big = Object.assign(blob('abcdefghij', 'image/png'), { name: 'map.png' });
    const done = await new Promise((resolve, reject) => WebRTCWebHelperInstance.postMaterial(big, resolve, reject, reject, undefined, 'folder-1'));
    expect(done).toEqual({ id: 'new-res' });
    expect(server.started).toMatchObject({ Name: 'map.png', MimeType: 'image/png', ParentFolder: 'folder-1', Size: 10 });

    const small = Object.assign(blob('abc', 'image/png'), { name: 'tiny.png' });
    const one = await new Promise((resolve, reject) => WebRTCWebHelperInstance.postMaterial(small, resolve, reject, reject));
    expect(one).toEqual({ id: 'one-piece' });
  });
});
