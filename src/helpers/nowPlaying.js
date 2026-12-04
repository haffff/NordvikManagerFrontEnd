import * as React from "react";

// The music this browser plays right now (playlistId -> names of its current tracks).
// PlaybackManager keeps it; the status bar shows it.
const playing = new Map();
const listeners = new Set();
let snapshot = null;

const changed = () => {
  snapshot = playing.size === 0 ? null : [...playing.values()].flat();
  listeners.forEach((listener) => listener());
};

const withoutExtension = (name) => String(name).replace(/\.(mp3|ogg|oga|opus|wav|flac|m4a|aac|webm)$/i, "");

export const nowPlaying = {
  /** names: undefined from an older server. */
  set(playlistId, names) {
    playing.set(playlistId, (names ?? []).map(withoutExtension));
    changed();
  },
  remove(playlistId) {
    if (playing.delete(playlistId)) changed();
  },
  has: (playlistId) => playing.has(playlistId),
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

/** The names of the tracks playing (maybe none known), or null when no music plays. */
export const useNowPlaying = () =>
  React.useSyncExternalStore(nowPlaying.subscribe, () => snapshot);
