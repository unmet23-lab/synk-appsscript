// Local server for this workplace. Serving, Range and path checks live in path-vr-shared/node/static_server.mjs.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineJobSite, runFromCommandLine } from '../path-vr-shared/node/static_server.mjs';

export { parseRange } from '../path-vr-shared/node/static_server.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

// Read-only mounts of the on-device Korean speech assets that already live in ../path-vr/.
const SPEECH_MOUNTS = {
  '/speech/interview/': path.resolve(ROOT, '../path-vr/interview'),
  '/speech/models/': path.resolve(ROOT, '../path-vr/models'),
  '/speech/vendor/': path.resolve(ROOT, '../path-vr/vendor')
};

const site = defineJobSite({ root: ROOT, mounts: SPEECH_MOUNTS });
export const { resolveRequestPath } = site;

export function createStartupServer(port = 4303) {
  return site.listen(port);
}

runFromCommandLine(import.meta.url, createStartupServer, 4303, 'SYNK PATH IT STARTUP OFFICE VR LIVE');
