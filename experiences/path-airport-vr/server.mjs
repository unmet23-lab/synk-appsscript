// Local server for this workplace. Serving, Range and path checks live in path-vr-shared/node/static_server.mjs.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineJobSite, runFromCommandLine } from '../path-vr-shared/node/static_server.mjs';

export { parseRange } from '../path-vr-shared/node/static_server.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

// Read-only mounts of the on-device Korean speech assets that already live in ../path-vr/.
const SPEECH_MOUNTS = {
  '/speech/interview/': path.resolve(ROOT, '../path-vr/interview')
};

const site = defineJobSite({ root: ROOT, mounts: SPEECH_MOUNTS });
export const { resolveRequestPath } = site;

export function createAirportServer(port = 4304) {
  return site.listen(port);
}

runFromCommandLine(import.meta.url, createAirportServer, 4304, 'SYNK PATH INCHEON AIRPORT CHECK-IN VR LIVE');
