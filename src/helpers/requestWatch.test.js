import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import requestWatch, { SLOW_MS } from './requestWatch';

// The status bar's count of requests to the game server waiting a while, and the "no answer"
// event. Downloads, uploads and the heartbeat aren't counted; everything else is.
describe('requestWatch', () => {
  let events;
  beforeEach(() => {
    vi.useFakeTimers();
    requestWatch._reset();
    events = [];
    requestWatch.subscribe((e) => events.push(e));
  });
  afterEach(() => vi.useRealTimers());

  it('counts a request waiting longer than SLOW_MS, until it ends', () => {
    const end = requestWatch.start('GET', 'api/materials/getcards');
    vi.advanceTimersByTime(SLOW_MS - 1);
    expect(requestWatch.slowCount()).toBe(0);
    vi.advanceTimersByTime(1);
    expect(requestWatch.slowCount()).toBe(1);

    end();
    expect(requestWatch.slowCount()).toBe(0);
    expect(events).toEqual([{ type: 'slow', slow: 1 }, { type: 'slow', slow: 0 }]);
  });

  it('a quick answer is never counted', () => {
    requestWatch.start('GET', 'api/materials/getcards')();
    vi.advanceTimersByTime(SLOW_MS * 2);
    expect(events).toEqual([]);
  });

  it('reports a timeout, not other failures', () => {
    requestWatch.start('GET', 'api/a')(new Error('WebRTC API timeout: GET api/a'));
    requestWatch.start('GET', 'api/b')(new Error('Data channel closed'));
    expect(events).toEqual([{ type: 'timeout', method: 'GET', path: 'api/a' }]);
  });

  it.each(['api/materials/resource', 'api/materials/resourcerange', 'api/materials/uploadpart', 'api//heartbeat'])(
    'does not count %s',
    (path) => {
      const end = requestWatch.start('GET', path);
      vi.advanceTimersByTime(SLOW_MS * 2);
      end(new Error('WebRTC API timeout'));
      expect(events).toEqual([]);
    },
  );

  it('counts routes that only start like a download (materials/resourcemetadata)', () => {
    requestWatch.start('GET', 'api/materials/resourcemetadata');
    vi.advanceTimersByTime(SLOW_MS);
    expect(requestWatch.slowCount()).toBe(1);
  });
});
