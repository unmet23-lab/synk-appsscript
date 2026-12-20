#!/usr/bin/env node
// 드라마 말하기 1화 시범판을 WORLD 안에서 여는 화면용 강의(2026-11-02, 설계 experiences/drama/qa/WORLD올리기-20261102/설계.md).
// 공개 강의 쓰기/대조: node tools/build-drama-world.mjs [--check]. 현재 판정기의 후보 강의는 --candidate로 표준 출력에만 쓴다.
//  · 원천은 이PC 시범 서버와 같은 experiences/drama/pilot/content.mjs(PILOT). 서버가 /api/bootstrap으로 내던 것(publicLesson)에
//    talk 대사 은행 지문(linesVersion — talk world-drama-lines의 LINES_HASH와 같은 셈)과 대사마다 녹음 상한(answerSec — talk가
//    answerSec + 5초를 넘으면 too_long)을 더한다. 새 상황의 판정 명세는 싣지 않는다(판정은 talk가 한다).
//  · 새 상황의 모범 글(reveal)은 「모범 보기」를 누를 때만 화면에 보이지만 정적 파일이라 처음부터 받을 수 있다 — 코호트 시범의 알려진 한계(설계 §5).
//  · 미디어 주소는 문서 기준 상대 주소(media/…)로 — 시범 서버(/)와 WORLD(/world/drama/) 둘 다에서 풀린다.
//  · 결과: experiences/drama/pilot/world-lesson.json(생성물, 커밋). 미디어 파일 목록은 넣지 않는다(공개 빌드가 manifest.json으로 싣는다).
//
// 2화(2026-12-15, 장 docs/오리진/판/261215-LIFE-seoul-drama-ep2-play.md): node tools/build-drama-world.mjs --ep02 [--check]
//  · 위의 1화 명령과 따로 돈다. 2화 원천(content-ep02.mjs)은 부를 때만 읽으므로 거기서 생긴 탈이 1화 빌드를 멈추지 않는다.
//  · 학생 줄의 글과 판정 명세를 대사 은행과 견주고, 은행의 번호와 녹음 상한, 검수 여부를 싣는다. 견주는 은행은 storyBank가 고른다: 공개 1화가 쓰는
//    얼린 은행에 2화 줄이 들어 있으면 그것, 아직 없으면 지금 대본으로 낸 은행이다. 2화 은행이 아직 서버에 없다는 까닭으로는 멈추지 않는다.
//  · 소리와 사진의 주소는 media-list.json에 이름이 있는 것만 적고 나머지는 null이다. 이름이 있는 소리는 녹음 기록(s1/소리/<머리>.json)의 「말」이
//    강의의 글과 같아야 한다. 소리나 사진이 새로 들어오면 build-drama-pilot-assets.mjs --ep02 다음에 이 명령을 다시 돌린다.
//  · 결과: experiences/drama/pilot/world-lesson-s1e02.json(생성물, 커밋). 꼴은 story/lesson-shape.mjs의 checkStoryLesson이 본다.
//
// 3화(2026-12-17, 장 docs/오리진/판/261217-LIFE-seoul-drama-ep3-play.md): node tools/build-drama-world.mjs --ep03 [--check]
//  · 2화와 같은 일을 원천 content-ep03.mjs와 결과 world-lesson-s1e03.json으로 한다. 화마다 제 원천만 읽으므로 한 화의 탈이 다른 화를 멈추지 않는다.
//
// 4화와 5화(2026-12-19, 장 docs/오리진/판/261219-LIFE-seoul-drama-ep4-5-play.md): node tools/build-drama-world.mjs --ep04 [--check] | --ep05 [--check]
//  · 같은 일을 원천 content-ep04.mjs, content-ep05.mjs와 결과 world-lesson-s1e04.json, world-lesson-s1e05.json으로 한다.
//  · 소리나 사진이 아직 없으면 그 자리를 null로 두고 강의를 낸다(재생기는 글과 뜻으로 이어 간다). 몇 개가 비었는지는 끝줄에 적는다.
//    공개하기 전에는 그 수가 모두 0이어야 한다(장 「완료 조건」의 「소리가 모두 있고」).
//
// 6화(2026-12-20, 장 docs/오리진/판/261220-LIFE-seoul-drama-ep6-8-play.md): node tools/build-drama-world.mjs --ep06 [--check]
//  · 같은 일을 원천 content-ep06.mjs와 결과 world-lesson-s1e06.json으로 한다. 방 밖에서도 부르는 말 칸(byCell)으로 갈리는 줄이 있어, 칸마다 은행과 견준다.
//
// 7화(2026-12-20, 같은 장): node tools/build-drama-world.mjs --ep07 [--check]
//  · 같은 일을 원천 content-ep07.mjs와 결과 world-lesson-s1e07.json으로 한다. 다시 듣기의 이모 소리는 1화 앞 식당 소리 파일 그대로라(원천의 from) 녹음 기록이 없다.
//    글을 견줄 기록 대신 그 파일이 정해진 파일 그대로인지를 지문으로 본다.
//
// 8화(2026-12-20, 같은 장): node tools/build-drama-world.mjs --ep08 [--check]
//  · 같은 일을 원천 content-ep08.mjs와 결과 world-lesson-s1e08.json으로 한다. 되감기가 다시 트는 앞 화의 말도 그 화의 녹음 기록과 견준다.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import PILOT from '../experiences/drama/pilot/content.mjs';
import releasedBank from '../experiences/drama/pilot/releases/drama-judge-8/world-drama-lines.cjs';
import { publicLesson } from './lib/drama-pilot-service.mjs';
import { dramaLines, readEpisodes, linesHash } from './build-world-speaking-talk.mjs';
import { dramaReviewRows, dramaSpecHash, dramaSpecUnit } from './lib/drama-spec-review-unit.mjs';
import { CELLS, checkStoryLesson, EPISODE, LESSON_VERSION, storyItems } from '../experiences/drama/pilot/story/lesson-shape.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const releaseSource = JSON.parse(fs.readFileSync(new URL('../experiences/drama/pilot/releases/drama-judge-8/source.json', import.meta.url), 'utf8'));
const sha256 = (text) => createHash('sha256').update(text).digest('hex');
export const DESTINATION = path.join(ROOT, 'experiences/drama/pilot/world-lesson.json');
export const STORY_DESTINATION = path.join(ROOT, 'experiences/drama/pilot/world-lesson-s1e02.json');
export const STORY_DESTINATION_EP03 = path.join(ROOT, 'experiences/drama/pilot/world-lesson-s1e03.json');
export const STORY_DESTINATION_EP04 = path.join(ROOT, 'experiences/drama/pilot/world-lesson-s1e04.json');
export const STORY_DESTINATION_EP05 = path.join(ROOT, 'experiences/drama/pilot/world-lesson-s1e05.json');
export const STORY_DESTINATION_EP06 = path.join(ROOT, 'experiences/drama/pilot/world-lesson-s1e06.json');
export const STORY_DESTINATION_EP07 = path.join(ROOT, 'experiences/drama/pilot/world-lesson-s1e07.json');
export const STORY_DESTINATION_EP08 = path.join(ROOT, 'experiences/drama/pilot/world-lesson-s1e08.json');
export const WORLD_LESSON_VERSION = 'drama-world-1';
const MEDIA_LIST = path.join(ROOT, 'experiences/drama/pilot/media-list.json');
const SOUND_DIR = path.join(ROOT, 'experiences/drama/s1/소리');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

const relative = (value) => (typeof value === 'string' && value.startsWith('/media/') ? value.slice(1) : value);
function relativize(value) {
 if (Array.isArray(value)) return value.map(relativize);
 if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, relativize(v)]));
 return relative(value);
}

function renderWorldLesson(pilot, lines, published) {
 const byId = new Map(lines.map((l) => [l.id, l]));
 const bank = (item, kind) => {
  const line = byId.get(item.id);
  if (!line || line.kind !== kind) throw new Error(`talk 대사 은행에 없는 ${kind} 줄: ${item.id}`);
  if (line.line !== item.text) throw new Error(`대사 글이 talk 은행과 다르다: ${item.id}`);
  const { reviewed, ...spec } = item.spec;
  if (!isDeepStrictEqual(line.spec, { id: item.id, ...spec })) throw new Error(`판정 명세가 talk 은행과 다르다: ${item.id}`);
  return line;
 };
 const lesson = relativize(publicLesson(pilot));
 const sceneById = new Map(pilot.scene.map((item) => [item.id, item]));
 for (const item of lesson.scene) if (item.type === 'student') {
  const l = bank(sceneById.get(item.id), 'scene');
  item.answerSec = l.answerSec;
  item.reviewed = l.review.status === 'passed';
 }
 const unseen = (key) => {
  const t = bank(pilot[key], 'unseen');
  const reviewed = t.review.status === 'passed';
  if (!published && lesson[key].reviewed !== reviewed) throw new Error(`${key} 검수 여부가 talk 은행과 다르다`);
  lesson[key] = { ...lesson[key], reviewed, answerSec: t.answerSec };
 };
 unseen('transfer');
 // 7~10일 뒤 문항(설계 §17)은 새 상황과 다른 처음 보는 문항이고 같은 능력이어야 한다 — Atlas 측정 칸이 같아야 지연 관측으로 이어진다.
 if (pilot.delayed) {
  if (pilot.delayed.id === pilot.transfer.id || pilot.delayed.skill !== pilot.transfer.skill) throw new Error('지연 문항은 새 상황과 다른 문항 · 같은 능력이어야 한다');
  unseen('delayed');
 }
 return {
  version: WORLD_LESSON_VERSION,
  linesVersion: linesHash(lines),
  lesson,
  // 「모범 보기」 뒤에만 그린다. 승인 모범 녹음이 없어 글만.
  reveal: { lineId: pilot.transfer.id, text: pilot.transfer.text, modelAudio: relative(pilot.transfer.modelAudio || null) },
  ...(pilot.delayed ? { delayedReveal: { lineId: pilot.delayed.id, text: pilot.delayed.text, modelAudio: relative(pilot.delayed.modelAudio || null) } } : {}),
 };
}
// 8판 공개본(12-05): 운영 talk에 올린 은행과, 그 18줄이 실제로 받은 검수 결과(검수 묶음 drama-ep01-r26 · r27, spec-review.json)를 담은 원천 기록을 고정한다.
// 7판 공개본(기준 커밋 758e550764)은 대표노트 채점(tools/대표노트채점.mjs)이 그 판 지문을 쓰므로 그대로 둔다.
// 진위를 확인하는 값은 각 파일 바깥에 둔다. 파일의 JSON 값으로 비교해 체크아웃의 줄바꿈에는 영향을 받지 않는다.
export function verifyWorldRelease(bank, source) {
 if (bank.JUDGE_VERSION !== 'drama-judge-8' || linesHash(bank.LINES) !== bank.LINES_HASH ||
     sha256(JSON.stringify(bank)) !== '9414457bb1fc047073bbb8995e5c08ce9c42e935b776cc45c8d3f2a938d16d51')
  throw new Error('공개 talk 대사 은행의 판 또는 지문이 다르다');
 for (const [id, receipt] of Object.entries(source.reviews)) {
  if (receipt?.verdict !== 'pass' && receipt?.verdict !== 'fix') throw new Error(`공개판의 검수 결과가 없거나 잘못됐다: ${id}`);
 }
 if (sha256(JSON.stringify(source)) !== '52598ec3ba6a908b6908dc281c6fcbaae2300aa7c16fa076424646a53d43dab3')
  throw new Error('공개판의 원천 기록 지문이 다르다');
}

// 은행에는 뜻·어휘·바로 앞말 같은 검수 대상이 빠진다. 이전 판에서 실제로 받은 줄별 결과와 현재 대본을 대조한다.
function checkReleasedReviews(episodes) {
 const remaining = new Map(releasedBank.LINES.map((line) => [line.id, line]));
 for (const episode of episodes) for (const entry of dramaReviewRows(episode)) {
  const id = entry.row.id;
  if (!Object.hasOwn(releaseSource.reviews, id)) continue;
  const line = remaining.get(id);
  const receipt = releaseSource.reviews[id];
  const unit = { ...dramaSpecUnit(entry, episode.id), judge: releasedBank.JUDGE_VERSION };
  if (!line || dramaSpecHash(unit) !== receipt.hash || line.review.status !== (receipt.verdict === 'pass' ? 'passed' : 'draft'))
   throw new Error(`공개판의 검수 기록과 대본이 다르다: ${id}`);
  remaining.delete(id);
 }
 if (remaining.size) throw new Error(`공개판 검수 기록 또는 대본에 없는 줄: ${[...remaining.keys()].join(', ')}`);
}

export async function buildWorldLesson(pilot = PILOT, episodes) {
 verifyWorldRelease(releasedBank, releaseSource);
 checkReleasedReviews(episodes ?? await readEpisodes());
 const lesson = renderWorldLesson(pilot, releasedBank.LINES, true);
 // 카드 번역, 화면에 표시하는 능력, 각색한 앞말도 그 당시 PILOT 입력과 같아야 한다.
 // 현재 판정기로 계산된 reviewed만 빼고 비교한다. 공개 강의의 검수 여부는 8판 은행에서 가져왔다.
 const source = JSON.stringify(pilot, (key, value) => key === 'reviewed' ? undefined : value);
 if (sha256(source) !== releaseSource.pilotSourceSha256)
  throw new Error('공개판 강의 원천이 달라졌다. 편집 중인 강의는 --candidate로 확인하세요.');
 return lesson;
}

export async function buildCandidateWorldLesson(pilot = PILOT) {
 return renderWorldLesson(pilot, dramaLines(await readEpisodes()), false);
}
export const serialize = (value) => `${JSON.stringify(value, null, 1)}\n`;

// ── 2화부터 8화 ──
// 원천은 부를 때만 읽는다. 한 화의 원천에 탈이 나도 다른 화의 명령은 돈다.
const STORY_SOURCES = {
 s1e02: { flag: '--ep02', destination: STORY_DESTINATION, load: () => import('../experiences/drama/pilot/_src/content-ep02.mjs') },
 s1e03: { flag: '--ep03', destination: STORY_DESTINATION_EP03, load: () => import('../experiences/drama/pilot/_src/content-ep03.mjs') },
 s1e04: { flag: '--ep04', destination: STORY_DESTINATION_EP04, load: () => import('../experiences/drama/pilot/_src/content-ep04.mjs') },
 s1e05: { flag: '--ep05', destination: STORY_DESTINATION_EP05, load: () => import('../experiences/drama/pilot/_src/content-ep05.mjs') },
 s1e06: { flag: '--ep06', destination: STORY_DESTINATION_EP06, load: () => import('../experiences/drama/pilot/_src/content-ep06.mjs') },
 s1e07: { flag: '--ep07', destination: STORY_DESTINATION_EP07, load: () => import('../experiences/drama/pilot/_src/content-ep07.mjs') },
 s1e08: { flag: '--ep08', destination: STORY_DESTINATION_EP08, load: () => import('../experiences/drama/pilot/_src/content-ep08.mjs') },
};
/** 그 화가 견줄 대사 은행. 공개 1화 강의가 쓰는 얼린 은행(서버에 오른 판)에 그 화의 줄이 있으면 그것이고, 아직 없으면 지금 대본으로 낸 은행이다. */
export async function storyBank(released = releasedBank, ep = EPISODE) {
 if (released.LINES.some((line) => line.episode === ep)) {
  if (linesHash(released.LINES) !== released.LINES_HASH) throw new Error(`얼린 은행의 번호가 그 줄들에서 셈한 값과 다르다: ${released.LINES_HASH}`);
  return { lines: released.LINES, version: released.LINES_HASH, frozen: true };
 }
 const lines = dramaLines(await readEpisodes());
 return { lines, version: linesHash(lines), frozen: false };
}
/** 재생 사본이 있는 소리마다 그 원천의 녹음 기록에서 「말」을 찾아 강의의 글과 견준다. 이름만 맞고 다른 말이 담긴 소리를 막는다. */
export function checkStorySounds(sounds, have, soundDir = SOUND_DIR) {
 const records = new Map();
 for (const [file, { source, text, from, sha256: mark }] of sounds) {
  if (!have.has(file)) continue;
  // 다른 화면이 트는 소리 파일을 그대로 쓰는 자리(7화 다시 듣기): 녹음 기록이 없으므로, 받아 적어 글을 확인한 그 파일인지 지문으로 본다.
  if (from) {
   const found = sha256(fs.readFileSync(path.join(ROOT, from)));
   if (found !== mark) throw new Error(`그대로 다시 트는 소리가 글을 확인한 파일과 다르다: ${from}(${found}). 받아 적은 글이 「${text}」인지 다시 듣고 지문을 고친다`);
   continue;
  }
  const head = source.replace(/-\d+\.mp3$/, '');
  if (!records.has(head)) {
   const record = path.join(soundDir, `${head}.json`);
   if (!fs.existsSync(record)) throw new Error(`녹음 기록이 없는 소리다: ${file}(원천 ${source}). ${head}.json이 있어야 글을 견줄 수 있다`);
   records.set(head, new Map(readJson(record).줄.map((row) => [row.파일, row.말])));
  }
  const said = records.get(head).get(source);
  if (said !== text) throw new Error(`소리의 글이 강의와 다르다: ${source}. 녹음은 ${said === undefined ? '기록에 없고' : `「${said}」이고`} 강의는 「${text}」이다`);
 }
}
/** 2화부터의 강의. source는 그 화 원천(content-ep0N.mjs)의 storySource() 결과, sounds는 storySounds() 결과, bank는 storyBank() 결과, media는 재생 사본 이름들이다(시험이 바꿔 넣는다). */
export async function buildStoryLesson({ ep = EPISODE, source, sounds, bank, media = readJson(MEDIA_LIST), soundDir = SOUND_DIR } = {}) {
 if (!Object.hasOwn(STORY_SOURCES, ep)) throw new Error(`강의를 낼 수 없는 화다: ${ep}`);
 const content = source && sounds ? null : await STORY_SOURCES[ep].load();
 const { lesson, reveals, specs } = source ?? content.storySource();
 const { lines, version } = bank ?? await storyBank(releasedBank, ep);
 const byId = new Map(lines.map((line) => [line.id, line])), have = new Set(media);
 checkStorySounds(sounds ?? content.storySounds(), have, soundDir);
 const address = (value) => {
  if (Array.isArray(value)) return value.map(address);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, address(v)]));
  return typeof value === 'string' && value.startsWith('media/') && !have.has(value.slice('media/'.length)) ? null : value;
 };
 const out = address({ version: LESSON_VERSION, ep, linesVersion: version, lesson, reveals });
 const students = storyItems(out.lesson).map(({ item }) => item).filter((item) => item.type === 'student');
 const unseen = out.lesson.scenes.flatMap((scene) => scene.candidates || []);
 // 4화부터: 학생 줄 하나가 판정 줄 여럿을 품을 수 있다. 고친 대사 고르기의 후보(candidates)와 방 학생 줄의 칸(byCell)도 저마다 은행의 줄이다.
 // 칸에는 듣는 사람(to)을 따로 적지 않아도 된다(그 줄의 듣는 사람을 쓴다). 적었으면 은행과 같아야 한다.
 // 칸으로 갈린 줄(방 학생 줄, 6화부터는 부르는 말로 여는 대사도) 자체의 id는 은행에 없고(은행에는 「줄:칸」만 있다), 칸만 견준 뒤 아래에서 첫 칸의 값을 줄 자체에 옮긴다.
 const parents = new Map(students.flatMap((item) => Object.values(item.byCell || {}).map((cell) => [cell, item])));
 const judged = students.flatMap((item) => (item.room || item.byCell ? Object.values(item.byCell || {}) : [item, ...(item.candidates || [])]));
 for (const item of [...judged, ...unseen]) {
  const mine = specs.get(item.id), line = byId.get(item.id);
  if (!mine || !line || line.kind !== mine.kind) throw new Error(`대사 은행에 없는 줄이다: ${item.id}`);
  if (line.line !== mine.text || (item.text ?? out.reveals[item.id]?.text) !== mine.text) throw new Error(`대사 글이 은행과 다르다: ${item.id}`);
  if (!isDeepStrictEqual(line.spec, mine.spec)) throw new Error(`판정 명세가 은행과 다르다: ${item.id}`);
  if ((item.to ?? parents.get(item)?.to) !== line.to) throw new Error(`듣는 사람이 은행과 다르다: ${item.id}`);
  item.answerSec = line.answerSec;
  item.reviewed = line.review.status === 'passed';
 }
 // 칸으로 갈린 줄 자체는 첫 칸과 같은 녹음 상한과 검수 상태를 갖는다(꼴 검사가 줄 자체와 첫 칸이 같은지 본다).
 for (const item of students) {
  const first = item.byCell?.[CELLS[0]];
  if (first) { item.answerSec = first.answerSec; item.reviewed = first.reviewed; }
 }
 checkStoryLesson(out);
 return out;
}
/** 커밋된 강의 글(now)이 지금 낸 것과 같은가: 'same', 'number'(은행 번호만 다름), 'stale'(낡음).
 *  은행의 번호는 여덟 화 대본 전체로 셈해 다른 화의 대본만 바뀌어도 달라진다. 서버에 오른 은행을 얼리기 전에는 번호만 다른 것을 낡았다고 하지 않는다. */
export function storyState(now, built, frozen) {
 const text = serialize(built);
 if (now === text) return 'same';
 if (!now || frozen) return 'stale';
 let old;
 try { old = JSON.parse(now); } catch { return 'stale'; } // 쓰다 끊긴 파일이다. 낡은 것으로 보아야 같은 명령이 다시 낸다
 return serialize({ ...old, linesVersion: built.linesVersion }) === text ? 'number' : 'stale';
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
 const asked = process.argv.slice(2), wanted = Object.keys(STORY_SOURCES).filter((ep) => asked.includes(STORY_SOURCES[ep].flag)), story = wanted[0];
 const args = asked.filter((a) => a !== STORY_SOURCES[story]?.flag);
 if (args.length > 1 || args.some((a) => a !== '--check' && (a !== '--candidate' || story))) throw new Error(`Usage: node tools/build-drama-world.mjs [--check | --candidate] | ${Object.values(STORY_SOURCES).map(({ flag }) => `${flag} [--check]`).join(' | ')}`);
 if (story) {
  const { flag, destination } = STORY_SOURCES[story];
  const bank = await storyBank(releasedBank, story), built = await buildStoryLesson({ ep: story, bank }), check = args.includes('--check');
  const now = fs.existsSync(destination) ? fs.readFileSync(destination, 'utf8').replace(/\r\n/g, '\n') : '';
  const state = storyState(now, built, bank.frozen);
  if (check && state === 'stale') throw new Error(`낡음: ${path.relative(ROOT, destination)} — node tools/build-drama-world.mjs ${flag}`);
  if (!check && state !== 'same') fs.writeFileSync(destination, serialize(built));
  const count = checkStoryLesson(built);
  console.log(`${check ? 'verified' : state === 'same' ? 'unchanged' : 'built'} ${path.relative(ROOT, destination)}`);
  if (check && state === 'number') console.log(`은행 번호만 다르다: 강의 ${JSON.parse(now).linesVersion}, 지금 대본 ${built.linesVersion}. 말하기 서버를 올릴 때 ${flag}로 다시 낸다`);
  console.log(`대사 은행 ${built.linesVersion}(${bank.frozen ? '얼린 판' : '지금 대본'}), 상대 줄 ${count.actors}, 학생 줄 ${count.students}, 소리 ${count.sounds}(없음 ${count.soundsMissing.length}), 사진 ${count.stills}(없음 ${count.stillsMissing.length})`);
 } else if (args.includes('--candidate')) {
  process.stdout.write(serialize(await buildCandidateWorldLesson()));
 } else {
  const text = serialize(await buildWorldLesson());
  const same = fs.existsSync(DESTINATION) && fs.readFileSync(DESTINATION, 'utf8').replace(/\r\n/g, '\n') === text;
  if (args.includes('--check') && !same) throw new Error(`낡음: ${path.relative(ROOT, DESTINATION)} — node tools/build-drama-world.mjs`);
  if (!same) fs.writeFileSync(DESTINATION, text);
  console.log(`${args.includes('--check') ? 'verified' : same ? 'unchanged' : 'built'} ${path.relative(ROOT, DESTINATION)}`);
 }
}
