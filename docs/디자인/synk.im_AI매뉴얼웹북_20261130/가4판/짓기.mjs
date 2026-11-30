// 4판을 한 파일로 짓는다(2026-12-01). 겉은 지금 공개 중인 synk.im/prompts 그대로다.
//   node "docs/디자인/synk.im_AI매뉴얼웹북_20261130/가4판/짓기.mjs" [나갈 html=가4판.html]
// 공개본 사본(~/Documents/synk-vendor/synk-policy-publish.git의 origin/main)에서 prompts/index.html의 <style>과
// prompts/assets의 글꼴 · 로고를 꺼내 심는다. SUIT만 이 쪽 글자로 다시 줄인다(공개본 SUIT는 프롬프트 쪽 글자뿐이다).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../..');
const PUB = process.env.SYNK_PUBLISH_GIT || path.join(os.homedir(), 'Documents/synk-vendor/synk-policy-publish.git');
const FONTPY = path.join(REPO, 'experiences/synk-ai-manual/font.py');
const git = (...a) => { const r = spawnSync('git', ['--git-dir', PUB, ...a], { env: { ...process.env, GIT_NO_LAZY_FETCH: '1' }, maxBuffer: 1 << 26 }); if (r.status !== 0) throw new Error(String(r.stderr)); return r.stdout; };
const live = git('show', 'origin/main:prompts/index.html').toString('utf8');
const css = /<style[^>]*>([\s\S]*?)<\/style>/.exec(live)[1];
const src = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-manual-a4-'));
fs.writeFileSync(path.join(tmp, 'chars.txt'), src + css, 'utf8');
const py = spawnSync('python', [FONTPY, 'sans', path.join(REPO, 'docs/브랜드_폰트/SUIT/SUIT-Variable.woff2'), path.join(tmp, 'chars.txt'), path.join(tmp, 'suit.woff2')], { encoding: 'utf8' });
if (py.status !== 0) throw new Error(py.stderr || py.stdout);
const data = (buf, type) => `data:${type};base64,${Buffer.from(buf).toString('base64')}`;
const filled = css.replace(/url\(\/prompts\/assets\/([^)]+)\)/g, (m, f) => {
  const buf = f === 'SUIT-subset.woff2' ? fs.readFileSync(path.join(tmp, 'suit.woff2')) : git('show', `origin/main:prompts/assets/${f}`);
  return `url(${data(buf, 'font/woff2')})`;
});
const assets = { logo: data(git('show', 'origin/main:prompts/assets/logo-synk.webp'), 'image/webp') };
const out = src.replace('/*PROMPTS_CSS*/', () => filled).replace('<!--ASSETS-->', () => `<script>window.ASSETS=${JSON.stringify(assets)}</script>`);
const target = process.argv[2] ? path.resolve(process.argv[2]) : path.join(HERE, '가4판.html');
fs.writeFileSync(target, out, 'utf8');
console.log(`${path.basename(target)} ${Math.round(Buffer.byteLength(out) / 1024)}KB · 공개본 prompts 스타일 ${Math.round(css.length / 1024)}KB`);
fs.rmSync(tmp, { recursive: true, force: true });
