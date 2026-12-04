#!/usr/bin/env node
// 드라마 말하기 1화 시범판을 WORLD 안에서 여는 화면용 강의(2026-11-02, 설계 experiences/drama/qa/WORLD올리기-20261102/설계.md).
// 공개 강의 쓰기/대조: node tools/build-drama-world.mjs [--check]. 현재 판정기의 후보 강의는 --candidate로 표준 출력에만 쓴다.
//  · 원천은 이PC 시범 서버와 같은 experiences/drama/pilot/content.mjs(PILOT). 서버가 /api/bootstrap으로 내던 것(publicLesson)에
//    talk 대사 은행 지문(linesVersion — talk world-drama-lines의 LINES_HASH와 같은 셈)과 대사마다 녹음 상한(answerSec — talk가
//    answerSec + 5초를 넘으면 too_long)을 더한다. 새 상황의 판정 명세는 싣지 않는다(판정은 talk가 한다).
//  · 새 상황의 모범 글(reveal)은 「모범 보기」를 누를 때만 화면에 보이지만 정적 파일이라 처음부터 받을 수 있다 — 코호트 시범의 알려진 한계(설계 §5).
//  · 미디어 주소는 문서 기준 상대 주소(media/…)로 — 시범 서버(/)와 WORLD(/world/drama/) 둘 다에서 풀린다.
//  · 결과: experiences/drama/pilot/world-lesson.json(생성물, 커밋). 미디어 파일 목록은 넣지 않는다(공개 빌드가 manifest.json으로 싣는다).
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

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const releaseSource = JSON.parse(fs.readFileSync(new URL('../experiences/drama/pilot/releases/drama-judge-8/source.json', import.meta.url), 'utf8'));
const sha256 = (text) => createHash('sha256').update(text).digest('hex');
export const DESTINATION = path.join(ROOT, 'experiences/drama/pilot/world-lesson.json');
export const WORLD_LESSON_VERSION = 'drama-world-1';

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

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
 const args = process.argv.slice(2);
 if (args.length > 1 || args.some((a) => a !== '--check' && a !== '--candidate')) throw new Error('Usage: node tools/build-drama-world.mjs [--check | --candidate]');
 if (args.includes('--candidate')) {
  process.stdout.write(serialize(await buildCandidateWorldLesson()));
 } else {
  const text = serialize(await buildWorldLesson());
  const same = fs.existsSync(DESTINATION) && fs.readFileSync(DESTINATION, 'utf8').replace(/\r\n/g, '\n') === text;
  if (args.includes('--check') && !same) throw new Error(`낡음: ${path.relative(ROOT, DESTINATION)} — node tools/build-drama-world.mjs`);
  if (!same) fs.writeFileSync(DESTINATION, text);
  console.log(`${args.includes('--check') ? 'verified' : same ? 'unchanged' : 'built'} ${path.relative(ROOT, DESTINATION)}`);
 }
}
