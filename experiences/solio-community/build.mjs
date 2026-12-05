import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { accountOrigin as checkedOrigin } from './src/config.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const source = path.join(here, 'public');

export const SUPABASE_UMD = path.join(root, 'experiences/synk-account/node_modules/@supabase/supabase-js/dist/umd/supabase.js');
export const SUIT_FONT = path.join(root, 'docs/브랜드_폰트/SUIT/SUIT-Variable.woff2');
export const contentVersion = content => createHash('sha256').update(content).digest('hex').slice(0, 12);

export function bundleApp({ minify = true } = {}) {
  return build({
    entryPoints: [path.join(here, 'src/entry.mjs')], bundle: true, format: 'esm', platform: 'browser',
    target: 'es2022', minify, charset: 'utf8', legalComments: 'none', write: false,
  }).then(result => result.outputFiles[0].contents);
}

export function cspPolicy(origin) {
  return `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self' ${origin}; object-src 'none'; base-uri 'none'; form-action 'none'`;
}

/** /solio/community/만 짓는다. /id/와 /id/config.json은 같은 호스트가 이미 내보낸다. */
export async function buildSolioCommunity({ out, accountOrigin }) {
  if (!out || path.basename(path.resolve(out)) !== 'community') throw new Error('출력 폴더 이름은 community여야 합니다.');
  const target = path.resolve(out);
  const origin = checkedOrigin(accountOrigin);
  for (let dir = target; ; dir = path.dirname(dir)) {
    const info = await lstat(dir).catch(error => {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
    });
    if (info && (!info.isDirectory() || info.isSymbolicLink())) throw new Error('출력 위치에 파일이나 연결 폴더가 있습니다.');
    if (dir === path.dirname(dir)) break;
  }
  const existing = await readdir(target).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (existing) throw new Error('이미 있는 폴더입니다. 아직 없는 community 출력 폴더를 지정해 주세요.');

  const appJs = await bundleApp();
  const css = await readFile(path.join(source, 'community.css'), 'utf8');
  const supabase = await readFile(SUPABASE_UMD);
  const font = await readFile(SUIT_FONT);
  let html = await readFile(path.join(source, 'index.html'), 'utf8');
  for (const marker of ['<meta charset="utf-8">', '<!-- COMMUNITY_HOST_CONFIG -->', 'href="./community.css"', 'src="./app.js"']) {
    if (html.split(marker).length !== 2) throw new Error('커뮤니티 HTML의 호스트 연결 자리를 확인해 주세요.');
  }
  // 정적 호스트는 머리글을 못 붙이므로 정책 메타가 모든 자원보다 앞에 와야 한다.
  html = html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="${cspPolicy(origin)}">\n  <meta name="referrer" content="no-referrer">\n  <meta name="synk-visit-scope" content="excluded">`)
    .replace('<!-- COMMUNITY_HOST_CONFIG -->', `<meta name="community-account-origin" content="${origin}">\n  <script src="./assets/supabase.js?v=${contentVersion(supabase)}"></script>`)
    .replace('href="./community.css"', `href="./community.css?v=${contentVersion(css)}"`)
    .replace('src="./app.js"', `src="./app.js?v=${contentVersion(appJs)}"`);

  const files = new Map([
    ['app.js', appJs], ['community.css', css], ['assets/supabase.js', supabase],
    ['assets/fonts/SUIT-Variable.woff2', font], ['index.html', html],
  ]);
  await mkdir(path.dirname(target), { recursive: true });
  // 새 꾸러미 자리를 먼저 잡고, 입구 파일(index.html)은 맨 마지막에 쓴다.
  await mkdir(target);
  const created = await realpath(target);
  try {
    for (const [name, content] of files) {
      const dest = path.join(target, name);
      await mkdir(path.dirname(dest), { recursive: true });
      await writeFile(dest, content, { flag: 'wx' });
    }
  } catch (error) {
    const info = await lstat(target).catch(() => null);
    const now = info && !info.isSymbolicLink() ? await realpath(target).catch(() => null) : null;
    if (now === created) await rm(target, { recursive: true, force: true });
    throw error;
  }
  return { out: target, files: [...files.keys()] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { out: { type: 'string' }, 'account-origin': { type: 'string' } } });
  const result = await buildSolioCommunity({ out: values.out, accountOrigin: values['account-origin'] });
  console.log(`/solio/community/ 파일 ${result.files.length}개를 준비했습니다: ${result.out}`);
}
