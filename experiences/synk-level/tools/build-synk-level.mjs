#!/usr/bin/env node
// 공개할 화면을 experiences/synk-level/dist/에 모은다: node experiences/synk-level/tools/build-synk-level.mjs [--미리]
// --미리는 아직 열지 않은 단원까지 싣는다. 이 PC에서 볼 때만 쓰고 공개하지 않는다.
// 코드는 app.js로 묶고, 열린 단원이 있으면 공부 화면을 다른 조각(study-….js)으로 떼어 그때 받게 한다. 글꼴과 사진과 소리와 문항표는 그대로 옮긴다.
// 공개할 때는 이 폴더째 node tools/공개.js /level/=<dist> 로 올린다.
// 바뀐 파일을 옛것으로 읽지 않게, 부르는 주소마다 내용 지문(?v=)을 붙인다. 지문은 여기서만 만든다.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { buildBank } from './build-teacher-bank.mjs';
import { AUDIO, makeCheck, textOf } from './make-check.mjs';
import { notReady, packUnit, reviewOf, roomsOf } from './pack-units.mjs';

const HERE = path.join(import.meta.dirname, '..'), ROOT = path.resolve(HERE, '../..');
export const DIST = path.join(HERE, 'dist');
// 몽골어 글자가 든 가변 굵기 정본. 지문이 다르면 다른 글꼴을 조용히 싣지 않고 멈춘다
const FONT = { file: 'docs/브랜드_폰트/InterTight/InterTight-Variable.woff2', sha: '1dcfd7cf59c0d8f20fbadc6326dd1bc2389dddfc42082978490d8c818206a743' };
const THINGS = 'experiences/play-common/word-ids.json'; // 말마다의 공통 번호. 열린 단원의 것만 싣는다
const ICON = 'docs/디자인/앱아이콘_20261218/svg/level/level-favicon.svg';
const HELLO = 'experiences/mongle-app/assets/voice/s/hana/1u0je2e141sreb.mp3'; // 「안녕하세요」
const full = (data) => crypto.createHash('sha256').update(data).digest('hex');
const mark = (data) => full(data).slice(0, 12);

/** 열린 주의 단원만 싣는다. 두 검수를 지금 내용으로 통과하지 않았거나 소리가 빠졌으면 멈춘다. draft는 이 PC에서 미리 볼 때만 쓴다: 다 지은 단원을 모두 연 것으로 싣는다. fake는 시험용 단원 */
function pickUnits(draft, fake) {
  const raw = JSON.parse(fs.readFileSync(path.join(HERE, 'content/weeks.json'), 'utf8'));
  const shown = (w) => (fake ? fake.some((u) => u.unit === w.unit) : draft && w.unit && fs.existsSync(path.join(HERE, 'content', w.unit, 'day6.json')));
  // 시험용 단원으로 지을 때는 그 단원이 든 주만 연다. 진짜로 열린 주가 남으면 싣지 않은 단원을 부르게 된다
  const weeks = { version: raw.version, weeks: raw.weeks.map((w) => (shown(w) ? { week: w.week, unit: w.unit, state: 'open' } : fake && w.state === 'open' ? { week: w.week, state: 'undecided' } : w)) };
  if (fake) return { weeks, packs: fake.map((data) => ({ data, files: [] })) };
  const packs = weeks.weeks.filter((w) => w.state === 'open').map((w) => {
    const pack = packUnit(w.unit), why = draft ? null : notReady(w.unit, pack, reviewOf(w.unit));
    if (why) throw new Error(why);
    return pack;
  });
  return { weeks, packs };
}

/** AI 선생님의 스위치. 꺼진 묶음에는 선생님의 코드도 글도 들어가지 않는다. 아직 /level/에 로그인을 잇지 않아 켤 수 있는 것은 시험뿐이고, 그때는 쪽에 심은 가짜 통로(synkTeacherLink)를 부른다 */
function teacherOf(on) {
  if (!on) return { __TEACHER__: 'null', __TEACHER_LINK__: 'null' };
  const { teacher, hash, essayHash } = buildBank();
  return { __TEACHER__: JSON.stringify({ hash: { teacher: hash, essay: essayHash }, tasks: teacher.tasks.map((t) => t.id) }), __TEACHER_LINK__: 'globalThis.synkTeacherLink' };
}

export function build(out = DIST, { draft = false, fake = null, fakeTeacher = false } = {}) {
  const fresh = `${out}.new-${process.pid}`;
  const read = (rel) => fs.readFileSync(path.join(ROOT, rel));
  const put = (rel, data) => { const to = path.join(fresh, rel); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, data); };
  fs.rmSync(fresh, { recursive: true, force: true });
  try {
    const font = read(FONT.file);
    if (full(font) !== FONT.sha) throw new Error(`글꼴 정본의 지문이 다르다: ${FONT.file}`);
    put('fonts/InterTight-Variable.woff2', font);
    put('fonts/InterTight-OFL.txt', read('docs/브랜드_폰트/InterTight/OFL.txt'));

    // 문항표는 은행에서 다시 뽑아 본다. 지금 파일과 다르면 옛 문항을 싣지 않고 멈춘다
    const made = makeCheck(), check = fs.readFileSync(path.join(HERE, 'content/check.json'), 'utf8');
    if (check.replace(/\r\n/g, '\n') !== textOf(made)) throw new Error('문항표가 은행과 다르다. node experiences/synk-level/tools/make-check.mjs 로 다시 뽑는다');
    put('check.json', JSON.stringify(made));
    for (const item of made.items) if (item.audio) put(item.audio.split('?')[0], fs.readFileSync(path.join(AUDIO, `${item.id}.mp3`)));
    const hello = read(HELLO);
    put('audio/hello.mp3', hello);

    const { weeks, packs } = pickUnits(draft, fake), units = {};
    for (const { data, files } of packs) {
      const text = JSON.stringify(data);
      put(`units/${data.unit}.json`, text);
      for (const f of files) put(f.to, fs.readFileSync(f.from));
      units[data.unit] = `./units/${data.unit}.json?v=${mark(text)}`;
    }

    const things = Object.fromEntries(Object.entries(JSON.parse(read(THINGS)).map).filter(([id]) => units[id.slice(0, 3)]));
    const marks = new Map();
    const rooms = new Set(packs.flatMap(({ data }) => roomsOf(data))); // 장소 사진은 실은 단원이 부르는 것만 싣는다
    const images = fs.readdirSync(path.join(HERE, 'img')).filter((name) => /\.(webp|jpg)$/.test(name) && (!name.startsWith('room-') || rooms.has(name.split('-')[1])));
    for (const room of rooms) for (const size of [1200, 2048]) if (!images.includes(`room-${room}-${size}.webp`)) throw new Error(`장소 사진이 없다: room-${room}-${size}.webp`);
    for (const name of images) { const data = fs.readFileSync(path.join(HERE, 'img', name)); marks.set(name, mark(data)); put(`img/${name}`, data); }
    const icon = read(ICON);
    marks.set('level-favicon.svg', mark(icon));
    put('img/level-favicon.svg', icon);
    // 사진 주소에 지문을 붙인다. 모르는 사진을 부르면 멈춘다
    const stamp = (text) => text.replace(/(?:\.|https:\/\/synk\.im\/level)\/img\/([a-z0-9-]+\.(?:webp|svg|jpg))/g, (whole, name) => { if (!marks.has(name)) throw new Error(`없는 그림을 부른다: ${name}`); return `${whole}?v=${marks.get(name)}`; });

    const css = stamp(fs.readFileSync(path.join(HERE, 'app.css'), 'utf8')).replace('InterTight-Variable.woff2', `InterTight-Variable.woff2?v=${FONT.sha.slice(0, 12)}`);
    put('app.css', css);
    const shots = Object.fromEntries(images.filter((name) => name.endsWith('.webp')).map((name) => [name, marks.get(name)]));
    const bundle = buildSync({ entryPoints: [path.join(HERE, 'app.mjs')], outdir: path.join(HERE, 'js'), absWorkingDir: HERE, bundle: true, write: false, splitting: true, metafile: true, format: 'esm', target: ['es2022', 'safari15'], charset: 'utf8', legalComments: 'none', minify: true, logLevel: 'warning', chunkNames: '[name]-[hash]',
      define: { __SHOTS__: JSON.stringify(shots), __CHECK__: JSON.stringify(`./check.json?v=${made.rev}`), __HELLO__: JSON.stringify(`./audio/hello.mp3?v=${mark(hello)}`), __WEEKS__: JSON.stringify(weeks), __UNITS__: JSON.stringify(units), __OPEN__: String(packs.length > 0), __THINGS__: JSON.stringify(things), ...teacherOf(fakeTeacher) } });
    // 몽골에는 iOS 15에서 멈춘 아이폰이 남아 있다. 뒤돌아보는 정규식 하나면 그 사파리에서는 앱이 통째로 서지 않는다
    for (const file of bundle.outputFiles) if (/\(\?<[=!]/.test(file.text)) throw new Error(`옛 사파리가 읽지 못하는 정규식이 있다: ${path.basename(file.path)}. lib/text.mjs의 splitAfter처럼 나눈다`);
    for (const file of bundle.outputFiles) put(path.basename(file.path), file.contents); // 조각의 이름에는 내용 지문이 들어 있어 ?v=가 필요 없다
    const js = bundle.outputFiles.find((file) => path.basename(file.path) === 'app.js').contents;
    const early = bundle.metafile.outputs['js/app.js'].imports.filter((x) => x.kind === 'import-statement').map((x) => `<link rel="modulepreload" href="./${path.basename(x.path)}">\n`).join('');
    put('index.html', stamp(fs.readFileSync(path.join(HERE, 'index.html'), 'utf8')).replace('./app.css', `./app.css?v=${mark(css)}`).replace('./app.js', `./app.js?v=${mark(js)}`).replace('</head>', `${early}</head>`));

    fs.rmSync(out, { recursive: true, force: true });
    fs.renameSync(fresh, out);
  } finally { fs.rmSync(fresh, { recursive: true, force: true }); }
  return out;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = build(DIST, { draft: process.argv.includes('--미리') });
  const size = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((sum, e) => sum + (e.isDirectory() ? size(path.join(dir, e.name)) : fs.statSync(path.join(dir, e.name)).size), 0);
  console.log(`지었다: ${path.relative(ROOT, out)}, 모두 ${(size(out) / 1e6).toFixed(1)}MB, app.js ${(fs.statSync(path.join(out, 'app.js')).size / 1e3).toFixed(0)}KB`);
}
