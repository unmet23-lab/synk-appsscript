#!/usr/bin/env node
// 새 화면을 이 PC에서 눌러 보는 서버: node experiences/synk-level/press/dev.mjs [포트=5531] [--built] [--games=<폴더>]
// --built는 켤 때의 화면을 공개할 꼴 그대로 묶어 /level/에서 연다. 보여 드리는 동안 고치는 것이 섞이지 않는다.
// --games는 아직 합쳐지지 않은 게임들을 모아 둔 폴더다. 거기에 없는 것은 experiences/에서 찾는다.
// 고칠 때마다 새로 묶어 낸다. 지금 공개된 화면은 /old/에서 그대로 열려 바꿔 볼 수 있다. 방문은 세지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';
import { makeCheck } from '../tools/make-check.mjs';
import { packUnit } from '../tools/pack-units.mjs';
import { build, styleOf } from './build.mjs';
import { host } from './host.mjs';

const HERE = import.meta.dirname, ROOT = path.resolve(HERE, '../../..'), SITE = path.join(ROOT, 'experiences/synk-home-v2/public'), OLD = path.join(ROOT, '.tmp/synk-level-미리');
let checks = null; const packs = new Map(), packOf = (u) => { if (!packs.has(u)) packs.set(u, packUnit(u)); return packs.get(u); };
const bundle = (entry) => buildSync({ entryPoints: [path.join(HERE, entry)], bundle: true, write: false, format: 'esm', target: ['es2022', 'safari15'], charset: 'utf8', loader: { '.json': 'json' } }).outputFiles[0].text;

// 게임은 저마다의 폴더가 통째로 온다. 말 묶음의 소리는 이 앱의 원고 폴더에 있다
const MORE = process.argv.find((a) => a.startsWith('--games='))?.slice(8), GAMES = [MORE, path.join(ROOT, 'experiences')].filter(Boolean), GAME = /^\/games\/(synk-(?:beat|rally|kitchen|games|level\/content)\/.+)$/;
/** synk.im의 어느 쪽에서나 함께 쓰는 것. 작은 그림표는 로고 정본에 있다 */
const shared = (url) => [path.join(SITE, url), path.join(ROOT, 'docs/디자인/브랜드로고_정본_20261209/favicon-synk-im', url)].find((f) => fs.existsSync(f)) ?? null;

function find(url) {
  const game = GAME.exec(url); if (game) return GAMES.map((d) => path.join(d, game[1])).find((f) => fs.existsSync(f)) ?? null;
  if (url === '/' || url === '/level' || url === '/level/') return path.join(HERE, 'index.html');
  if (url === '/app.js') return { type: '.js', body: bundle('app.mjs') };
  if (url === '/qa/acts') return path.join(HERE, 'qa/acts.html'); if (url === '/qa/acts.js') return { type: '.js', body: bundle('qa/acts-page.mjs') }; // 찍은 말의 몸짓을 한눈에 본다
  if (url === '/qa/posters') return path.join(HERE, 'qa/posters.html'); if (url === '/qa/posters.js') return { type: '.js', body: bundle('qa/posters-page.mjs') }; // 포스터의 짜임을 한눈에 본다
  if (url === '/qa/band') return path.join(HERE, 'qa/band.html'); if (url === '/qa/band.js') return { type: '.js', body: bundle('qa/band-page.mjs') }; // 「종이」 띠에 쓸 움직이는 그림
  if (url === '/press.css') return { type: '.css', body: styleOf() }; if (url.startsWith('/art/')) return path.join(HERE, url);
  if (url.startsWith('/img/')) return path.join(HERE, '..', url);
  if (url.startsWith('/fonts/')) return path.join(HERE, url);
  const unit = /^\/units\/(u\d{2})\.json$/.exec(url); if (unit) return { type: '.json', body: JSON.stringify(packOf(unit[1]).data) };
  if (url === '/check.json') return { type: '.json', body: checks ??= JSON.stringify(makeCheck()) }; if (url === '/audio/hello.mp3') return path.join(ROOT, 'experiences/mongle-app/assets/voice/s/hana/1u0je2e141sreb.mp3'); // 「안녕하세요」
  const quiz = /^\/audio\/(tii?-[a-z0-9-]+\.mp3)$/.exec(url); if (quiz) return path.join(ROOT, 'experiences/topik-items/audio', quiz[1]);
  const voice = /^\/audio\/(u\d{2})\/.+$/.exec(url); if (voice) return packOf(voice[1]).files.find((f) => f.to === url.slice(1))?.from ?? null;
  const item = /^\/audio\/items\/.+$/.test(url) && ['u13', 'u14'].map((u) => packOf(u).files.find((f) => f.to === url.slice(1))).find(Boolean); if (item) return item.from;
  if (url === '/old' || url === '/old/') return path.join(OLD, 'index.html');
  if (url.startsWith('/old/')) return path.join(OLD, url.slice(5));
  if (url.startsWith('/assets/')) return shared(url);
  return null;
}
const port = Number(process.argv[2] ?? 5531);
if (process.argv.includes('--built')) {
  const { out } = build({ out: path.join(ROOT, `.tmp/synk-level-꾹-${port}`), games: MORE });
  host((url) => (url === '/' || url === '/level' ? { to: '/level/' } : url === '/level/' ? path.join(out, 'index.html') : url.startsWith('/level/') ? path.join(out, url.slice(7)) : url.startsWith('/assets/') ? shared(url) : null), port);
} else host(find, port);
