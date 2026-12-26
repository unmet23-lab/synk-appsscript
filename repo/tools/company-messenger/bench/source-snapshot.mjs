import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');

export async function extractBackend(repo, revision, destinationRoot) {
  const git = args => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
  const files = git(['ls-tree', '-r', '--name-only', revision, '--', 'tools/company-messenger'])
    .split(/\r?\n/).filter(name => /^tools\/company-messenger\/(?:routes\/)?[^/]+\.mjs$/.test(name));
  assert.ok(files.includes('tools/company-messenger/server.mjs'));
  // Extract only backend JS source. No checkout hooks or servers are launched by Git.
  for (const name of files) {
    const destination = join(destinationRoot, name);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, git(['show', revision + ':' + name]));
  }
  return join(destinationRoot, 'tools/company-messenger/server.mjs');
}

// Copy the candidate before launching any worker. A long run must not mix
// worktree edits across routes or even across before/after requests.
export async function snapshotSources(source, destination = source) {
  const files = {};
  for (const folder of ['', 'routes']) {
    const entries = await readdir(join(source, folder), { withFileTypes: true });
    for (const file of entries.filter(item => item.isFile() && item.name.endsWith('.mjs')).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
      const name = folder ? folder + '/' + file.name : file.name;
      const bytes = await readFile(join(source, name));
      if (source !== destination) {
        await mkdir(join(destination, folder), { recursive: true });
        await writeFile(join(destination, name), bytes);
      }
      files[name] = digest(bytes);
    }
  }
  return { sha256: digest(JSON.stringify(files)), files };
}
