import { useEffect, useState } from 'react';
import requestWatch from '../../../helpers/requestWatch';
import { toaster } from '../../ui/toaster';

// At most one "no answer" toast in this long: a dropped connection fails many requests at once.
const TOAST_EVERY_MS = 20000;

export const NO_ANSWER_TOAST = {
  title: "The game server didn't answer",
  description: 'Something you asked for (a list, a refresh) got no answer in time. Try it again in a moment; the status bar shows the connection.',
  type: 'warning',
  duration: 8000,
};

/**
 * How many requests to the game server have waited over SLOW_MS (helpers/requestWatch), for
 * the status bar; one toast when a request gets no answer at all. Mount it once (WebSocketStatus).
 */
export function useRequestWatch() {
  const [slow, setSlow] = useState(() => requestWatch.slowCount());
  useEffect(() => {
    let lastToast = 0;
    setSlow(requestWatch.slowCount());
    return requestWatch.subscribe((event) => {
      if (event.type === 'slow') {
        setSlow(event.slow);
      } else if (event.type === 'timeout' && Date.now() - lastToast > TOAST_EVERY_MS) {
        lastToast = Date.now();
        toaster.create(NO_ANSWER_TOAST);
      }
    });
  }, []);
  return slow;
}

export default useRequestWatch;
