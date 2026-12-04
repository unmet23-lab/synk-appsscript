// 듣기 소리 굽기(설계 5절 「소리」). 지금 내용으로 이중 검수를 통과한 듣기 대본만 승인 목소리 짝(하나-범수, Typecast)으로 굽는다.
// 공용 도구 tools/topik-audio.mjs의 planFor(목소리 짝 · 줄 다듬기 값)와 tools/나레이션굽기.mjs(캐시 · 글자 상한 · 잔량 확인, 결제 기능 없음)를
// 그대로 쓰고, 결과는 이 폴더의 audio/<단위>.mp3(64k 모노)와 묶음 문항의 audio 칸(status 'ready' · 초 · 대본 지문 · 파일 지문)에만 쓴다.
//   node experiences/topik-mock/tools/소리굽기.mjs 미리보기 [<단위|문항 id…>]                 살 글자 수만(키 · 네트워크 없음)
//   node experiences/topik-mock/tools/소리굽기.mjs 굽기 [<단위|문항 id…>] [--최대 20000] [--다시]   검수를 통과한 단위만 굽는다(--최대: 이번 실행에서 새로 살 글자 수의 상한)
//     --다시: 이미 ready이고 대본 지문이 같아도 다시 굽는다(나레이션굽기 캐시에 있는 줄은 다시 사지 않는다).
// 단위는 세트 id(세트는 소리 하나) 또는 문항 id다. 목록이 없으면 듣기 전부. 재생 횟수는 소리에 넣지 않는다(화면이 plays만큼 튼다).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { planFor, PAIRS, DEFAULT_PAIR } from '../../../tools/topik-audio.mjs';
import { readParts, PARTS_DIR } from './합치기.mjs';
import { mockOutcome, scriptHash } from './지문.mjs';
import { jsonText, readJson, replaceFiles, withLock, withPartsLock } from './잠금.mjs';

const MOCK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(MOCK, '..', '..');
const WORK = path.join(ROOT, 'output', 'topik-mock-audio');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
/** 줄마다 고른 seed(<단위>/<줄> → seed, 없으면 공용 기본 1003). 최고 음높이가 560Hz를 넘어 목소리가 뒤집힐 수 있거나 받아쓰기가 다른 말로 들은 줄만 후보를 사서 골랐다. 대본 줄 순서를 바꾸면 이 표도 고친다. */
export const LINE_SEEDS = Object.freeze({
  'ti-m01-l19/l01': 1004, // 569Hz → 484Hz
  'ti-m01-sl27/l02': 1005, // 607Hz → 505Hz
  'ti-m01-sl29/l06': 1006, // 「버스」가 「포스」로 들렸다
  'tii-m01-l02/l03': 1005, // 572Hz → 494Hz
  'tii-m01-l06/l01': 1008, // 576Hz → 538Hz
  'tii-m01-l18/l03': 1007, // 571Hz → 511Hz
  'tii-m01-l20/l01': 1007, // 593Hz → 506Hz
  'tii-m01-sl37/l06': 1012, // 652Hz → 504Hz
  'tii-m01-sl37/l08': 1007, // 562Hz → 475Hz
});

/** 듣기 문항을 소리 단위로 묶는다. 단위 이름은 문항 audio.file의 파일 이름이다(세트는 세트 id). */
export function audioUnits(parts = readParts()) {
  const out = new Map();
  for (const { name, data } of parts) for (const item of data.items.filter(it => it.section === 'listening')) {
    if (!/^audio\/[\w.-]+\.mp3$/.test(item.audio?.file || '')) throw new Error(`${item.id}: audio.file 꼴이 아니다(${item.audio?.file})`);
    const id = path.basename(item.audio.file, '.mp3');
    if (!out.has(id)) out.set(id, { id, exam: item.exam, script: item.script, file: item.audio.file, parts: new Set(), items: [] });
    const unit = out.get(id);
    if (JSON.stringify(unit.script) !== JSON.stringify(item.script)) throw new Error(`${id}: 세트 문항의 대본이 서로 다르다(${item.id})`);
    unit.parts.add(name); unit.items.push(item);
  }
  return [...out.values()];
}

/** 이미 구운 소리를 그대로 쓸 수 있는가: 기록이 지금 대본의 것이고, 파일도 그때 구운 그 파일이다(쓰다 끊겼거나 바뀐 파일은 다시 굽는다). */
export function isReady(unit, root = MOCK) {
  const file = path.join(root, unit.file);
  if (!fs.existsSync(file)) return false;
  const script = scriptHash(unit.script), bytes = sha256(fs.readFileSync(file));
  return unit.items.every(({ audio }) => audio.status === 'ready' && audio.scriptHash === script && audio.sha256 === bytes);
}

function narrate(unit, pair, cap = null) {
  const dir = path.join(WORK, cap === null ? '미리보기' : pair, unit.id), planFile = path.join(dir, 'plan.json');
  fs.mkdirSync(dir, { recursive: true });
  const plan = planFor(unit, pair, dir);
  for (const line of plan.lines) { const seed = LINE_SEEDS[`${unit.id}/${line.id}`]; if (seed) line.seed = seed; }
  fs.writeFileSync(planFile, JSON.stringify(plan, null, 2));
  const args = [path.join(ROOT, 'tools/나레이션굽기.mjs'), planFile, ...(cap === null ? ['--견적', '--json'] : ['--굽기', '--최대', String(cap)])];
  return { dir, log: execFileSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }) };
}
const duration = file => Number(execFileSync(process.env.SYNK_FFPROBE_EXE || 'ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim());
/** 시험지에 넣을 소리(64k 모노)로 줄이고 길이를 돌려준다. 원본과 길이가 다르면(도중에 끊긴 파일) 쓰지 않는다. */
export function encode(source, target) {
  execFileSync(process.env.SYNK_FFMPEG_EXE || 'ffmpeg', ['-y', '-loglevel', 'error', '-i', source, '-ac', '1', '-ar', '24000', '-b:a', '64k', '-map_metadata', '-1', target]);
  const seconds = duration(target), want = duration(source);
  if (!(seconds > 0 && Math.abs(seconds - want) < 0.5)) throw new Error(`줄인 소리의 길이(${seconds}초)가 원본(${want}초)과 다르다: ${target}`);
  return Math.round(seconds * 10) / 10;
}

/**
 * 다 만든 소리를 시험지에 넣는다. 잠금 안에서 최신 묶음을 다시 읽어, 굽는 사이 대본이나 검수가 달라졌으면 소리 파일과 ready 기록을 둘 다 그대로 두고 false를 돌려준다.
 */
export function publish(unit, { mp3, seconds }, { pair = DEFAULT_PAIR, dir = PARTS_DIR, root = MOCK } = {}) {
  return withPartsLock(dir, () => {
    const hash = scriptHash(unit.script), ids = unit.items.map(item => item.id), bytes = fs.readFileSync(mp3);
    const files = [...unit.parts].map(name => [path.join(dir, name), readJson(path.join(dir, name))]);
    const items = files.flatMap(([, data]) => data.items.filter(item => ids.includes(item?.id)));
    if (items.length !== ids.length || items.some(item => scriptHash(item.script) !== hash || mockOutcome(item) !== 'pass')) return false;
    for (const item of items) {
      item.audio = { file: unit.file, plays: item.audio.plays, status: 'ready', voices: { 남자: PAIRS[pair].남자.name, 여자: PAIRS[pair].여자.name }, seconds, scriptHash: hash, sha256: sha256(bytes) };
    }
    replaceFiles([[path.join(root, unit.file), bytes], ...files.map(([file, data]) => [file, jsonText(data)])]);
    return true;
  });
}

/** 미리보기 한 줄: 공용 도구의 JSON 견적에서 살 줄과 글자 수를 읽고, 캐시 폴더가 없으면 그 안내도 함께 보인다. */
export function previewLine(log) {
  const est = JSON.parse(String(log).trim().split('\n').at(-1));
  return [`고른 줄 ${est.lines}개 · 캐시에 있음 ${est.cached}개 · 새로 살 줄 ${est.newLines}개 ${est.newChars}자`,
    est.cacheExists === false && `⚠ 공용 캐시 폴더가 아직 없다(${est.cacheRoot}) — 옛 PC의 캐시를 먼저 옮기지 않으면 산 줄을 또 산다`].filter(Boolean).join(' · ');
}
/** 이번 단위에서 쓴 것으로 칠 글자 수. 공용 도구는 산 기록을 적다 실패한 줄을 「사기 끝」에서 빼므로, 사기 전에 밝힌 살 글자 수(「사기 시작」)와 큰 쪽을 쓴다. */
export function spentChars(log) {
  const chars = re => Number(re.exec(String(log))?.[1] ?? 0);
  return Math.max(chars(/^사기 시작: \d+줄 (\d+)자/m), chars(/^사기 끝: \d+줄 (\d+)자/m));
}
/** 명령 뒤의 값. 상한은 쉼표 없는 양의 정수만 받고, 모르는 옵션도 음성을 사기 전에 멈춘다. */
export function parseArgs(argv) {
  const at = argv.indexOf('--최대'), cap = at < 0 ? '20000' : argv[at + 1] ?? '';
  if (!/^[1-9]\d{0,6}$/.test(cap)) throw new Error(`--최대 뒤에는 쉼표 없는 정수를 쓴다: ${cap || '(없음)'}`);
  const rest = at < 0 ? argv : argv.toSpliced(at, 2), unknown = rest.find(arg => arg.startsWith('--') && arg !== '--다시');
  if (unknown) throw new Error(`모르는 옵션: ${unknown}`);
  return { cap: Number(cap), again: rest.includes('--다시'), wanted: rest.filter(arg => !arg.startsWith('--')) };
}

function main([command, ...argv]) {
  if (!['굽기', '미리보기'].includes(command)) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(0, 7).join('\n')); return 2; }
  const options = parseArgs(argv);
  if (command === '미리보기') return run(command, options);
  // 산 소리의 캐시는 이 컴퓨터의 작업본들이 함께 쓴다. 두 작업본이 함께 구우면 같은 줄을 두 번 사므로 굽기는 컴퓨터에서 한 번에 하나만 돈다.
  return withLock(path.join(os.tmpdir(), 'topik-mock-굽기.lock'), () => run(command, options), { what: '다른 소리 굽기' });
}
function run(command, { cap, again, wanted }) {
  const pair = DEFAULT_PAIR, units = audioUnits();
  const names = unit => [unit.id, ...unit.items.map(item => item.id)], missing = wanted.filter(id => !units.some(unit => names(unit).includes(id)));
  if (missing.length) throw new Error(`없는 단위나 문항: ${missing.join(' ')}`);
  let baked = 0, left = cap;
  const skipped = [], waiting = [], changed = [];
  for (const { id } of units.filter(unit => !wanted.length || names(unit).some(name => wanted.includes(name)))) {
    // 앞 단위를 굽는 동안 대본이 바뀌었을 수 있다. 사기 직전의 대본을 다시 읽는다.
    const unit = audioUnits().find(now => now.id === id);
    if (!unit) { changed.push(id); continue; }
    if (command === '미리보기') { console.log(`${id}: ${previewLine(narrate(unit, pair).log)}`); continue; }
    if (unit.items.some(item => mockOutcome(item) !== 'pass')) { waiting.push(id); continue; }
    if (!again && isReady(unit)) { skipped.push(id); continue; }
    const { dir, log } = narrate(unit, pair, left), mp3 = path.join(dir, 'final.mp3');
    for (const note of log.split('\n').filter(l => l.startsWith('사기 끝') || l.startsWith('⚠'))) console.log(`${id}: ${note}`);
    left = Math.max(0, left - spentChars(log));
    const seconds = encode(path.join(dir, 'take.mp3'), mp3);
    if (!publish(unit, { mp3, seconds }, { pair })) { changed.push(id); continue; }
    baked += 1;
    console.log(`${id} → ${unit.file} · ${seconds}초 · 문항 ${unit.items.map(item => item.number).join(',')}`);
  }
  if (command === '굽기') console.log([`구움 ${baked}`, `그대로 ${skipped.length}`, waiting.length && `검수 통과 전이라 건너뜀 ${waiting.length}(${waiting.join(' ')})`,
    changed.length && `굽는 사이 대본이나 검수가 바뀌어 넣지 않음 ${changed.length}(${changed.join(' ')})`].filter(Boolean).join(' · '));
  return waiting.length || changed.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
