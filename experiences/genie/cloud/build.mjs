// Build the self-contained sibling SYNK-talk Edge module from the local sources. No deployment or network.
import {build} from 'esbuild';
import {readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const talk = path.resolve(process.env.SYNK_TALK_ROOT || path.join(here, '../../../../SYNK-talk'));
const outfile = path.join(talk, 'supabase/functions/synk-genie/genie-runtime.mjs');
const result = await build({
  absWorkingDir: here, entryPoints: ['entry.mjs'], bundle: true, write: false, format: 'esm',
  platform: 'neutral', target: 'es2023', charset: 'utf8', legalComments: 'none',
  external: ['node:*'], alias: {'synk-talk-genie': path.join(talk, 'lib/genie/runtime.mjs')},
  banner: {js: '// Generated from the local SYNK Genie engine, cloud API and SYNK-talk account/store sources by experiences/genie/cloud/build.mjs.'},
});
// esbuild includes source paths in readable comments and CommonJS wrappers.
// Use the same source label whether the two repositories are siblings or on different drives.
const talkLabel = path.relative(here, talk).split(path.sep).join('/') + '/lib/';
const output = result.outputFiles[0].text.replaceAll(talkLabel, 'SYNK-talk/lib/');
if (process.argv.includes('--check')) {
  const existing = (await readFile(outfile, 'utf8')).replace(/\r\n/g, '\n');
  if (existing !== output) throw new Error('GENIE_RUNTIME_OUT_OF_DATE');
} else {
  await writeFile(outfile, output);
}
