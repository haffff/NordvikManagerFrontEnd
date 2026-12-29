import CentralWebHelper from './CentralWebHelper';
import { isHostMode, isPlayerMode } from './appMode';

/** The address of one of Central's own pages ("/profile"); null where Central's address isn't known. */
export function centralPageUrl(path) {
  const centralRoot = CentralWebHelper.BaseUrl?.replace(/\/api$/, '') ?? '';
  // Relative only where Central serves the page itself: the player client and the browser host.
  if (!centralRoot && !isPlayerMode() && !isHostMode()) return null;
  return `${centralRoot}${path}`;
}

export default centralPageUrl;
