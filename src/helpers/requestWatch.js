// Which requests to the GM's server a player is waiting on, for the status bar: how many have
// gone without an answer for a while, and when one got none at all. Downloads, uploads and the
// heartbeat aren't counted: they have their own progress, or nobody waits on them.

export const SLOW_MS = 3000;

const QUIET = ['heartbeat', 'materials/resource', 'materials/upload', 'materials/addresource'];

let slow = 0;
const listeners = new Set();
const emit = (event) => listeners.forEach((listener) => listener(event));

const requestWatch = {
  /**
   * A request on its way. Returns end(error?), to call once it's answered or given up on;
   * a timeout error ("WebRTC API timeout") announces { type: 'timeout', path }.
   */
  start(method, path) {
    const lower = (path ?? '').toLowerCase();
    if (QUIET.some((quiet) => lower.includes(quiet))) return () => {};
    let ended = false;
    let counted = false;
    const timer = setTimeout(() => {
      counted = true;
      slow += 1;
      emit({ type: 'slow', slow });
    }, SLOW_MS);
    return (error) => {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      if (counted) {
        slow -= 1;
        emit({ type: 'slow', slow });
      }
      if (error && String(error.message ?? '').startsWith('WebRTC API timeout'))
        emit({ type: 'timeout', method, path });
    };
  },

  /** Requests waiting longer than SLOW_MS right now. */
  slowCount: () => slow,

  /** listener({ type: 'slow', slow } | { type: 'timeout', method, path }); returns the unsubscribe. */
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  _reset() { slow = 0; listeners.clear(); },
};

export default requestWatch;
