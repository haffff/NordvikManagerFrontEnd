import { describe, it, expect, vi } from 'vitest';

// ChatPanel.js pulls in the WebRTC transport singletons at import time — mock them
// so importing the module for its stampKey/stampKeys helpers doesn't try to open a
// real connection (same concern CardAPI.test.js mocks this same module for).
vi.mock('../../../helpers/transport', () => ({
  ActiveWebHelper: { getAsync: vi.fn() },
  ActiveTransportManager: { Subscribe: vi.fn(), Unsubscribe: vi.fn(), Send: vi.fn() },
}));

import { stampKey, stampKeys, applyChatEvent } from './ChatPanel';

// Regression coverage for the chat-message-key bug: items.map((item, i) => <ChatBubble
// key={i} .../>) used to key bubbles by array position. Since live messages are
// *prepended* (setItems(prev => [event, ...prev])), every existing message's index
// shifts on every new incoming message, so React reassigned each ChatBubble instance
// (and its internal state — e.g. a roll's clicked "Roll Damage" button) onto a
// different logical message. stampKey/stampKeys give each item a position-independent
// identity, assigned once, at the moment it enters state.
describe('ChatPanel stampKey/stampKeys', () => {
  it('preserves all existing fields on the item', () => {
    const item = { data: { title: 'Roll' }, foo: 'bar' };
    const stamped = stampKey(item);

    expect(stamped.data).toBe(item.data);
    expect(stamped.foo).toBe('bar');
  });

  it.each([
    ['item.id when present (history-loaded messages)', { id: 'abc-123' }, 'abc-123'],
    ['item.Id when lowercase id is absent (REST/WS casing not guaranteed)', { Id: 'xyz-789' }, 'xyz-789'],
  ])('uses %s as the stable key', (_name, item, key) => {
    expect(stampKey(item)._reactKey).toBe(key);
  });

  it('generates a key when neither id nor Id is present (live chat_push messages)', () => {
    const stamped = stampKey({ data: 'hello' });
    expect(stamped._reactKey).toBeTruthy();
  });

  it('gives two id-less items in the same batch different keys', () => {
    // This is the crux of the bug: two roll messages with no server id must not
    // collapse onto the same identity just because they arrive in the same tick.
    const [a, b] = stampKeys([{ data: 'roll A' }, { data: 'roll B' }]);
    expect(a._reactKey).not.toBe(b._reactKey);
  });

  it('stampKeys defaults to an empty array for null/undefined input', () => {
    expect(stampKeys(null)).toEqual([]);
    expect(stampKeys(undefined)).toEqual([]);
  });

  it("an item's key stays the same object identity across being moved to a new array position", () => {
    // Simulates a new live message being prepended in front of an older one — the
    // older item's _reactKey must travel with it, not be reassigned based on index.
    const older = stampKey({ id: 'older-msg' });
    const withNewOnTop = [stampKey({ data: 'new' }), older];

    expect(withNewOnTop[1]._reactKey).toBe('older-msg');
  });
});

// What a chat_* push does to the list: a new message goes first, keyed by the id the server
// stored it under; a GM's chat_remove drops that message; chat_clear empties the chat.
describe('ChatPanel applyChatEvent: refused clean-up', () => {
  const history = [{ id: 'm1', data: 'one' }, { id: 'm2', data: 'two' }];

  it('a refused chat_clear or chat_remove changes nothing', () => {
    expect(applyChatEvent(history, { command: 'chat_clear', result: 'NoPermission' })).toBe(history);
    expect(applyChatEvent(history, { command: 'chat_remove', data: 'm1', result: 'Error' })).toBe(history);
  });

  it('an Ok (or result-less) one still applies', () => {
    expect(applyChatEvent(history, { command: 'chat_clear', result: 'Ok' })).toEqual([]);
    expect(applyChatEvent(history, { command: 'chat_remove', data: 'm1' }).map((m) => m.id)).toEqual(['m2']);
  });
});

describe('ChatPanel applyChatEvent', () => {
  const history = stampKeys([{ id: 'm2', data: 'second' }, { id: 'm1', data: 'first' }]);

  it('puts a pushed message first, keyed by its stored id', () => {
    const next = applyChatEvent(history, { command: 'chat_push', data: 'third', messageId: 'm3' });

    expect(next.map((item) => item.data)).toEqual(['third', 'second', 'first']);
    expect(next[0].id).toBe('m3');
    expect(next[0]._reactKey).toBe('m3');
  });

  it('removes only the message the GM deleted', () => {
    expect(applyChatEvent(history, { command: 'chat_remove', data: 'm1' }).map((item) => item.id)).toEqual(['m2']);
  });

  it('keeps local results (no id) when a message is deleted', () => {
    const withLocal = [stampKey({ data: 'Executed Chat.SendMessage' }), ...history];

    expect(applyChatEvent(withLocal, { command: 'chat_remove', data: 'm2' })).toHaveLength(2);
  });

  it('empties the chat on a clear', () => {
    expect(applyChatEvent(history, { command: 'chat_clear', data: null })).toEqual([]);
  });
});
