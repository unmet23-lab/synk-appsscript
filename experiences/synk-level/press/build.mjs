#!/usr/bin/env node
// 공개할 새 화면을 press/dist/에 모은다: node experiences/synk-level/press/build.mjs [--games=<게임들을 모아 둔 폴더>] [--out=<나갈 폴더>] [--미리]
// 앱은 app.js 하나로 묶고, 그림과 글꼴과 소리와 단원과 문항표는 그대로 옮긴다. 부르는 주소마다 내용 지문(?v=)을 붙여, 새로 올린 뒤에 옛 파일이 섞이지 않는다.
// 게임은 파일마다 줄이기만 하고 폴더째 싣는다. 저마다 제 폴더에서 그림과 소리를 찾으므로, 지문은 폴더 이름에 붙인다(games/synk-beat-<지문>/).
// 공개할 때는 이 폴더째 node tools/공개.js /level/=<dist> 로 올린다. 열어 보기는 node press/dev.mjs <포트> --built.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync, transformSync } from 'esbuild';
import { AUDIO, makeCheck, textOf } from '../tools/make-check.mjs';
import { notReady, packUnit, reviewOf, roomsOf } from '../tools/pack-units.mjs';
import { GAMES } from './arcade.mjs';
import { strays } from './fonts/strays.mjs';
import TURNS from './turns.json' with { type: 'json' };

const HERE = import.meta.dirname, LEVEL = path.join(HERE, '..'), ROOT = path.resolve(HERE, '../../..'), TARGET = ['es2022', 'safari15'];
export const DIST = path.join(HERE, 'dist');
const HELLO = 'experiences/mongle-app/assets/voice/s/hana/1u0je2e141sreb.mp3'; // 「안녕하세요」
const YARDS = ['april', 'may', 'july', 'october', 'winter']; // 과정을 다 마친 화면의 교정
/** 게임 폴더에서 싣지 않는 것: 짓고 시험하는 자리, 설명, 혼자 여는 쪽, 이 앱에서 틀지 않는 노래 */
const OUT = /(^|\/)(qa|tests|blender|bake|build)\/|(^|\/)(dev\.mjs|index\.html)$|\.(md|py|blend\d*)$|^songs\/(?!index\.json$|meeting\/)/;
const full = (data) => crypto.createHash('sha256').update(data).digest('hex'), mark = (data) => full(data).slice(0, 12);
const walk = (dir, base = '') => fs.readdirSync(path.join(dir, base), { withFileTypes: true }).flatMap((e) => (e.name.startsWith('.') ? [] : e.isDirectory() ? walk(dir, `${base}${e.name}/`) : [`${base}${e.name}`]));

/** 글꼴 선언과 꾸밈을 한 파일로 잇는다. 고치는 서버도 이것을 내준다 */
export const styleOf = () => ['fonts/face.css', 'press.css'].map((f) => fs.readFileSync(path.join(HERE, f), 'utf8').replace(/\r\n/g, '\n')).join('');

export function build({ out = DIST, games = path.join(ROOT, 'experiences'), draft = false } = {}) {
  const fresh = `${out}.new-${process.pid}`, files = {}; // 적힌 주소 → 부를 주소
  const read = (rel) => fs.readFileSync(path.join(ROOT, rel)), here = (rel) => fs.readFileSync(path.join(HERE, rel), 'utf8').replace(/\r\n/g, '\n');
  const put = (rel, data) => { const to = path.join(fresh, rel); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, data); };
  const give = (url, data) => { put(url.slice(1), data); files[url] = `.${url}?v=${mark(data)}`; };
  /** 글 속의 '/art/jelly.webp' 같은 주소를 부를 주소로 바꾼다. synk.im에 이미 있는 /assets/는 그대로 둔다 */
  const point = (text, name) => text.replace(/(?<=["'(])\/(?!assets\/)[a-z][\w./-]*\.\w+(?=["')])/g, (url) => { if (!files[url]) throw new Error(`${name}: 싣지 않은 파일을 부른다: ${url}`); return files[url]; });
  // 몽골에는 iOS 15에서 멈춘 아이폰이 남아 있다. 뒤돌아보는 정규식 하나면 그 사파리에서는 앱이 통째로 서지 않는다
  const old = (text, name) => { if (/\(\?<[=!]/.test(text)) throw new Error(`옛 사파리가 읽지 못하는 정규식이 있다: ${name}. lib/text.mjs의 splitAfter처럼 나눈다`); return text; };
  fs.rmSync(fresh, { recursive: true, force: true });
  try {
    // 그림과 글꼴
    for (const name of fs.readdirSync(path.join(HERE, 'art'))) give(`/art/${name}`, fs.readFileSync(path.join(HERE, 'art', name)));
    for (const name of ['inter-level', 'suit-level']) give(`/fonts/${name}.woff2`, fs.readFileSync(path.join(HERE, `fonts/${name}.woff2`)));
    put('fonts/InterTight-OFL.txt', read('docs/브랜드_폰트/InterTight/OFL.txt')); put('fonts/SUIT-OFL.txt', read('docs/브랜드_폰트/SUIT/LICENSE_OFL.txt'));

    // 10분 확인의 문항표와 소리. 문항표는 은행에서 다시 뽑아 보고, 지금 파일과 다르면 멈춘다
    const made = makeCheck(); if (fs.readFileSync(path.join(LEVEL, 'content/check.json'), 'utf8').replace(/\r\n/g, '\n') !== textOf(made)) throw new Error('문항표가 은행과 다르다. node experiences/synk-level/tools/make-check.mjs 로 다시 뽑는다');
    give('/check.json', JSON.stringify(made)); give('/audio/hello.mp3', read(HELLO));
    for (const item of made.items) if (item.audio) put(item.audio.split('?')[0], fs.readFileSync(path.join(AUDIO, `${item.id}.mp3`)));

    // 열린 주의 단원. 두 검수를 지금 내용으로 통과하지 않았거나 소리가 빠졌으면 멈춘다
    const { weeks } = JSON.parse(fs.readFileSync(path.join(LEVEL, 'content/weeks.json'), 'utf8')), open = weeks.filter((w) => w.state === 'open').map((w) => w.unit), rooms = new Set(Object.values(TURNS).map((t) => t?.place).filter(Boolean));
    for (const unit of open) {
      const pack = packUnit(unit), why = draft ? null : notReady(unit, pack, reviewOf(unit)); if (why) throw new Error(why);
      give(`/units/${unit}.json`, JSON.stringify(pack.data)); for (const f of pack.files) put(f.to, fs.readFileSync(f.from)); for (const room of roomsOf(pack.data)) rooms.add(room);
    }
    for (const name of [...[...rooms].map((r) => `room-${r}`), ...YARDS]) give(`/img/${name}-1200.webp`, fs.readFileSync(path.join(LEVEL, 'img', `${name}-1200.webp`)));
    const share = fs.readFileSync(path.join(LEVEL, 'img/share.jpg')); put('img/share.jpg', share);

    // 게임
    for (const at of new Set(Object.values(GAMES).map((g) => g.at))) {
      const name = at.split('/')[0], from = path.join(games, name); if (!fs.existsSync(path.join(games, at))) throw new Error(`게임이 없다: ${path.join(games, at)}. 아직 합치지 않은 게임은 --games=<폴더>로 준다`);
      const parts = walk(from).filter((f) => !OUT.test(f)).sort().map((f) => { const data = fs.readFileSync(path.join(from, f)); return [f, /\.m?js$/.test(f) ? old(transformSync(data.toString('utf8'), { loader: 'js', format: 'esm', target: TARGET, minify: true, charset: 'utf8', legalComments: 'none' }).code, `${name}/${f}`) : f.endsWith('.css') ? transformSync(data.toString('utf8'), { loader: 'css', target: ['safari15'], minify: true, charset: 'utf8' }).code : data]; });
      const home = `games/${name}-${mark(parts.map(([f, data]) => `${f} ${full(data)}`).join('\n'))}`; for (const [f, data] of parts) put(`${home}/${f}`, data);
      files[`/games/${at}`] = `./${home}/${at.slice(name.length + 1)}`;
    }

    // 꾸밈과 코드와 쪽
    give('/press.css', transformSync(point(styleOf(), 'press.css'), { loader: 'css', target: ['safari15'], minify: true, charset: 'utf8' }).code);
    const app = buildSync({ entryPoints: [path.join(HERE, 'app.mjs')], bundle: true, write: false, format: 'esm', target: TARGET, charset: 'utf8', legalComments: 'none', minify: true, logLevel: 'warning', loader: { '.json': 'json' }, define: { __FILES__: JSON.stringify(files) } }).outputFiles[0].text;
    give('/app.js', old(app, 'app.js'));
    put('index.html', point(here('index.html'), 'index.html').replace('https://synk.im/level/img/share.jpg', `https://synk.im/level/img/share.jpg?v=${mark(share)}`));
    fs.rmSync(out, { recursive: true, force: true }); fs.renameSync(fresh, out);
  } finally { fs.rmSync(fresh, { recursive: true, force: true }); }
  return { out, files };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3), { out } = build({ out: arg('out') ? path.resolve(arg('out')) : DIST, games: arg('games') ?? undefined, draft: process.argv.includes('--미리') });
  const all = walk(out), odd = strays(all.filter((f) => /\.(js|mjs|json)$/.test(f)).map((f) => fs.readFileSync(path.join(out, f), 'utf8')).join('')), size = (list) => (list.reduce((sum, f) => sum + fs.statSync(path.join(out, f)).size, 0) / 1e6).toFixed(1);
  console.log(`지었다: ${path.relative(ROOT, out)}, 파일 ${all.length}개 ${size(all)}MB(게임 ${size(all.filter((f) => f.startsWith('games/')))}MB), app.js ${(fs.statSync(path.join(out, 'app.js')).size / 1e3).toFixed(0)}KB`); if (odd.length) console.log(`작은 글꼴에 없는 글자 ${odd.length}개: ${odd.join(' ')}\n  python -X utf8 experiences/synk-level/press/fonts/make.py 로 다시 추린 뒤 한 번 더 묶는다`);
}
