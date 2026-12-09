import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { allExpressionFiles } from '../../../packages/genie/src/modes.mjs';
import { accountOrigin as checkedOrigin } from './config.mjs';
import { SCENE_FILES } from '../public/portrait.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const source = path.join(here, '../public');

/** Build only /genie/. The host already serves the official /id/ and /id/config.json. */
export async function buildPublicGenie({ out, accountOrigin }) {
  if (!out || path.basename(path.resolve(out)) !== 'genie') throw new Error('출력 폴더 이름은 genie여야 합니다.');
  const target = path.resolve(out);
  const origin = checkedOrigin(accountOrigin);
  for (let dir = target; ; dir = path.dirname(dir)) {
    const info = await lstat(dir).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (info && (!info.isDirectory() || info.isSymbolicLink())) throw new Error('출력 위치에 파일이나 연결 폴더가 있습니다.');
    if (dir === path.dirname(dir)) break;
  }
  const existing = await readdir(target).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (existing) throw new Error('이미 있는 폴더입니다. 아직 없는 genie 출력 폴더를 지정해 주세요.');

  const js = await build({
    entryPoints: [path.join(here, 'entry.mjs')], bundle: true, format: 'esm', platform: 'browser',
    target: 'es2022', minify: true, charset: 'utf8', legalComments: 'none', write: false,
  });
  // GitHub Pages serves static files. A meta policy must precede every fetchable resource.
  const policy = `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; media-src 'self'; connect-src 'self' ${origin}; object-src 'none'; base-uri 'none'; form-action 'none'`;
  const appJs = js.outputFiles[0].contents;
  const css = (await readFile(path.join(source, 'genie.css'), 'utf8')).replaceAll("url('/assets/", "url('./assets/");
  const supabase = await readFile(path.join(root, 'experiences/synk-account/node_modules/@supabase/supabase-js/dist/umd/supabase.js'));
  // Content tokens keep browsers and the public cache from mixing old and new files.
  const version = content => createHash('sha256').update(content).digest('hex').slice(0, 12);
  let html = await readFile(path.join(source, 'index.html'), 'utf8');
  for (const marker of ['<meta charset="utf-8">', '<!-- GENIE_HOST_CONFIG -->', '__GENIE_TOKEN__', '__GENIE_MODE__', 'src="/app.mjs"']) {
    if (html.split(marker).length !== 2) throw new Error('지니 HTML의 호스트 연결 자리를 확인해 주세요.');
  }
  html = html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="${policy}">\n  <meta name="referrer" content="no-referrer">
  <meta name="synk-visit-scope" content="excluded">`)
    .replace('__GENIE_TOKEN__', '').replace('__GENIE_MODE__', 'demo')
    .replace('<!-- GENIE_HOST_CONFIG -->', `<meta name="genie-host" content="static">\n  <meta name="genie-account-origin" content="${origin}">\n  <script src="./assets/supabase.js?v=${version(supabase)}"></script>`)
    .replaceAll('="/assets/', '="./assets/').replace('href="/genie.css"', `href="./genie.css?v=${version(css)}"`).replace('src="/app.mjs"', `src="./app.js?v=${version(appJs)}"`);

  const files = new Map([
    ['index.html', html], ['app.js', appJs], ['genie.css', css], ['assets/supabase.js', supabase],
    ['assets/fonts/SUIT-Variable.woff2', await readFile(path.join(root, 'docs/브랜드_폰트/SUIT/SUIT-Variable.woff2'))],
    ['assets/brand/favicon.svg', await readFile(path.join(root, 'experiences/studio-fit/assets/brand/favicon.svg'))],
    ['assets/brand/synk-master-dark.svg', await readFile(path.join(root, 'experiences/studio-fit/assets/brand/synk-master-dark.svg'))],
  ]);
  for (const name of SCENE_FILES) {
    files.set('scenes/' + name, await readFile(path.join(source, 'scenes', name)));
  }
  for (const name of allExpressionFiles()) {
    files.set('assets/mascot/' + name, await readFile(path.join(root, 'docs/캐릭터/화면_1024', name)));
  }
  await mkdir(path.dirname(target), { recursive: true });
  // Exclusive mkdir reserves this new package. Write its entry point last.
  await mkdir(target);
  // Pin the folder just made so cleanup cannot follow a swapped parent into another folder.
  const created = await realpath(target);
  try {
    for (const [name, content] of files) {
      if (name === 'index.html') continue;
      const dest = path.join(target, name);
      await mkdir(path.dirname(dest), { recursive: true });
      await writeFile(dest, content, { flag: 'wx' });
    }
    await writeFile(path.join(target, 'index.html'), html, { flag: 'wx' });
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
  const result = await buildPublicGenie({ out: values.out, accountOrigin: values['account-origin'] });
  console.log(`/genie/ 파일 ${result.files.length}개를 준비했습니다: ${result.out}`);
}
