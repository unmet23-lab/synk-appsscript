#!/usr/bin/env node
// 드라마 말하기 로컬 시범판 — 승인 자산을 재생용으로 정리한다(2026-10-31). 새 생성 없음: 복사·자르기·메타 지우기만.
// 쓰기: node tools/build-drama-pilot-assets.mjs [--쇼케이스원천 <구운 영상 폴더>] [--원천 <정지 사진 · 듣는 고리 원천, 기본은 쇼케이스 폴더>] [--확인]
//  · 코치 녹음(content.mjs COACH_VOICE)과 쇼케이스 영상(SHOWCASE_CUTS)은 원천·구간이 있을 때만 만든다 — 없으면 건너뛰고 화면은 지금 판 그대로.
//    감독 녹음은 쓰지 않는다(결정 10-31 「싱크타운 다시 짜기」 ③). 앞 빌드가 남긴 director-*.mp3 사본은 지운다(재생 사본일 뿐, 원천은 s1/소리에 그대로).
//  · 쇼케이스 영상 앞부분(listen 구간)에는 학생 모범(Hana) 소리가 구워져 있다. 그 구간은 소리 트랙 없는 듣기 고리로만 내보내고
//    (앞으로 갔다 거꾸로 돌아오는 고리 — 고정 길이로 끊지 않고 학습자가 말하는 동안 계속 돈다),
//    선배의 대답(웃음+대사)은 학생 소리가 끝난 뒤부터 따로 자른다. 어떤 경로로도 Hana 소리가 「내 대답」처럼 나지 않는다.
//  · mp3는 소리를 다시 인코딩하지 않는다(승인 목소리 그대로). ID3·인코더 표식만 뺀다.
//  · 결과: experiences/drama/pilot/media/ + manifest.json(파일·바이트·sha256). 원천은 덮지 않는다.
//
// 2화(2026-12-15): node tools/build-drama-pilot-assets.mjs --ep02 [--확인]
//  · 저장소에 든 소리(s1/소리/ep02-*, 문 교수의 되묻기 ep01-professor-07~09)와 사진(s1/사진/ep02-*)에서 2화의 재생 사본만 만든다. 1화의 사본은 건드리지 않는다.
//  · 무엇을 어느 이름으로 내는지는 content-ep02.mjs가 정한다. 소리는 원천의 녹음 기록(s1/소리/<머리>.json)에 적힌 「말」이 강의의 글과 같을 때만 만든다.
//  · 아직 없는 원천은 건너뛰고 알린다. 강의에서는 그 자리가 null로 남는다. 새 소리나 사진이 들어오면 이 명령, build-drama-world.mjs --ep02 차례로 다시 돌린다.
//  · --확인은 만들지 않고 보기만 한다. 사본을 만든 뒤 원천을 새로 녹음하거나 다시 그렸으면 그 이름을 알린다.
//  · 화마다 도는 명령들은 manifest.json과 media-list.json을 함께 쓴다. 서로의 줄은 남기고 제 줄만 갈아 끼운다.
//
// 3화(2026-12-17): node tools/build-drama-pilot-assets.mjs --ep03 [--확인]
//  · 2화와 같은 일을 s1/소리/ep03-*와 s1/사진/ep03-*로 한다. 무엇을 내는지는 content-ep03.mjs가 정한다.
//  · 3화가 다시 쓰는 2화의 되묻기(서하, 하린)와 1화의 코치 소리는 저마다 제 명령이 만든 사본을 함께 쓴다. 그래서 여기서 내지 않는다.
//  · 새 소리나 사진이 들어오면 이 명령, build-drama-world.mjs --ep03 차례로 다시 돌린다.
//
// 4화와 5화(2026-12-19, 장 docs/오리진/판/261219-LIFE-seoul-drama-ep4-5-play.md): node tools/build-drama-pilot-assets.mjs --ep04 | --ep05 [--확인]
//  · 3화와 같은 일을 s1/소리/ep04-*, ep05-*와 s1/사진/ep04-*, ep05-*로 한다. 무엇을 내는지는 content-ep04.mjs, content-ep05.mjs가 정한다.
//  · 앞 화 녹음을 다시 쓰는 되묻기(4화의 선배, 하린, 회장 둘)는 그 화의 명령이 만든 사본을 함께 쓴다. 그래서 여기서 내지 않는다.
//  · 새 소리나 사진이 들어오면 이 명령, build-drama-world.mjs --ep04(또는 --ep05) 차례로 다시 돌린다.
// 6화(2026-12-20, 장 docs/오리진/판/261220-LIFE-seoul-drama-ep6-8-play.md): node tools/build-drama-pilot-assets.mjs --ep06 [--확인]
//  · 같은 일을 s1/소리/ep06-*와 s1/사진/ep06-*로 한다. 5화의 모범 읽기와 되묻기를 다시 쓰는 줄은 그 화의 명령이 낸 사본을 함께 쓴다.
// 7화(2026-12-20, 같은 장): node tools/build-drama-pilot-assets.mjs --ep07 [--확인]
//  · 같은 일을 s1/소리/ep07-*와 s1/사진/ep07-*로 한다. 앞 화에서 아무 명령도 내지 않던 1화 교수의 되묻기 사본(ep01-professor-*)도 맡는다.
//  · 다시 듣기의 이모 소리는 서울행 1화가 트는 파일(원천의 from)을 한 바이트도 바꾸지 않고 베낀다. 같은 소리라는 것이 이야기의 핵심이라 지문으로 견준다.
// 8화(2026-12-20, 같은 장): node tools/build-drama-pilot-assets.mjs --ep08 [--확인]
//  · 같은 일을 s1/소리/ep08-*와 s1/사진/ep08-*로 한다. 되감기의 사진과 말은 앞 화들의 명령이 낸 사본을 함께 쓴다.
//  · 내 객석의 그림(원천의 PICTURES)은 서울행 「내 팬」이 이미 공개한 객석 파일을 한 바이트도 바꾸지 않고 베낀다.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { COACH_VOICE, SHOWCASE_CUTS, cutFile, cutParts } from '../experiences/drama/pilot/content.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'experiences/drama/pilot/media');
const SOUND = path.join(ROOT, 'experiences/drama/s1/소리');
const FONT = path.join(ROOT, 'docs/브랜드_폰트/SUIT/SUIT-Variable.woff2');
const FONT_SHA = 'aa894a204d5a6fbae259dac6868d350cbd373a390caee0313f92946af741df23';
const LATIN_FONTS = [
 { src: 'docs/브랜드_폰트/InterTight/InterTight-Medium.ttf', out: 'InterTight-Medium.woff2' },
 { src: 'docs/브랜드_폰트/InterTight/InterTight-Bold.ttf', out: 'InterTight-Bold.woff2' },
 { src: 'docs/브랜드_폰트/DM_Mono/DMMono-Regular.ttf', out: 'DMMono-Regular.woff2' },
 { src: 'docs/브랜드_폰트/DM_Mono/DMMono-Medium.ttf', out: 'DMMono-Medium.woff2' },
];
const LATIN_RANGE = 'U+0020-007E,U+00A0-00FF,U+2010-2027,U+2030-203A,U+2190-2193,U+2713';

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const SHOWCASE_SRC = opt('--쇼케이스원천') || path.join(os.homedir(), 'Documents/synk-vendor/drama-showcase-20261031');
const VENDOR = opt('--원천') || SHOWCASE_SRC; // 정지 사진 · 기본 듣는 고리의 원천(11-03부터 쇼케이스 폴더와 같다)
const CHECK_ONLY = argv.includes('--확인');
const PHOTO = path.join(ROOT, 'experiences/drama/s1/사진');
const LIST_FILE = path.join(OUT, '..', 'media-list.json');
const MANIFEST_FILE = path.join(OUT, 'manifest.json');
/** 2화 명령이 맡는 재생 사본인가. 문 교수의 되묻기는 1화에서 녹음했지만 1화 화면에는 나오지 않아 2화가 처음 낸다. */
export const isEp02Media = (name) => /^(?:ep02-|professor-ask-)/.test(name);
/** 3화 명령이 맡는 재생 사본인가. */
export const isEp03Media = (name) => /^ep03-/.test(name);
/** 4화와 5화 명령이 맡는 재생 사본인가. 5화는 방 말풍선 옆 멤버 얼굴(PULSE 번호 이름, 계약 2절 10번의 media/<PULSE>.webp)도 맡는다. */
export const isEp04Media = (name) => /^ep04-/.test(name);
export const isEp05Media = (name) => /^ep05-/.test(name) || /^[FM]\d{2}\.webp$/.test(name);
export const isEp06Media = (name) => /^ep06-/.test(name);
export const isEp07Media = (name) => /^ep07-/.test(name) || /^ep01-professor-\d{2}\.mp3$/.test(name);
export const isEp08Media = (name) => /^ep08-/.test(name);

const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const ff = (args) => execFileSync('ffmpeg', ['-hide_banner', '-v', 'error', '-nostdin', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });

// 메타데이터를 남기지 않는 공통 꼬리(인코더 이름·만든 도구·원천 경로 없음).
const CLEAN = ['-map_metadata', '-1', '-map_chapters', '-1', '-fflags', '+bitexact', '-metadata:s', 'encoder=', '-metadata:s', 'handler_name='];

// 소리를 다시 인코딩하지 않고 꼬리표만 뺀다.
const cleanMp3 = (src, dst) => ff(['-i', src, '-map', '0:a', '-c:a', 'copy', ...CLEAN, '-id3v2_version', '0', '-write_id3v1', '0', '-write_xing', '0', dst]);

const LISTEN = { from: 0.30, to: 3.90 };   // 듣는 연기(입 다묾 — C4는 7.78초에 선배가 말하기 시작). 이 구간의 소리는 버린다.

// 듣는 고리: [from, to] 구간을 소리 없이 앞으로 갔다 거꾸로 돌아오게. 선배 목소리 구간: from부터 to(없으면 끝)까지, 소리 포함.
const listenLoop = (from, to) => (src, dst) => ff(['-i', src, '-filter_complex',
 `[0:v]trim=start=${from}:end=${to},setpts=PTS-STARTPTS,split[a][b];[b]reverse,trim=start_frame=1,setpts=PTS-STARTPTS[r];[a][r]concat=n=2:v=1:a=0[v]`,
 '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
 '-flags:v', '+bitexact', '-bsf:v', 'filter_units=remove_types=6', ...CLEAN, dst]);
const voicedCut = (from, to = null) => (src, dst) => {
 const end = to == null ? '' : `:end=${to}`;
 ff(['-i', src, '-filter_complex',
  `[0:v]trim=start=${from}${end},setpts=PTS-STARTPTS[v];[0:a]atrim=start=${from}${end},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.08[a]`,
  '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-flags:v', '+bitexact', '-bsf:v', 'filter_units=remove_types=6', '-flags:a', '+bitexact', ...CLEAN, dst]);
};

// 11-03 태오 = 덧니 선배(결정 11-02 「쇼케이스 태오 얼굴 = 덧니 선배」): 정지 사진은 C4 끝 그림, 기본 듣는 고리는 C4의 듣는 구간.
// 옛 승인 원테이크(vid-senior-real · onetake3)는 쓰지 않는다 — 선배 2 영상은 쇼케이스 C2가 맡는다.
export const JOBS = [
 { out: 'taeo-listen.mp4', kind: 'video-silent', note: '듣는 연기 고리(소리 없음, 앞뒤 왕복) — 쇼케이스 C4의 듣는 구간', run: listenLoop(LISTEN.from, LISTEN.to), src: 'C4.mp4' },
 { out: 'taeo-still.webp', kind: 'image', note: '같은 인물 정지 사진(음성만 있는 대사에 쓴다 — 립싱크 아님) — C4 끝 그림',
   run: (src, dst) => ff(['-i', src, '-vf', 'scale=720:-2:flags=lanczos,crop=720:1280', '-c:v', 'libwebp', '-quality', '82', ...CLEAN, dst]),
   src: 'taeo-still.png' },
 { out: 'taeo-still-blur.webp', kind: 'image', note: '데스크톱 바탕용 흐린 사진',
   run: (src, dst) => ff(['-i', src, '-vf', 'scale=144:256,gblur=sigma=6,scale=288:512', '-c:v', 'libwebp', '-quality', '60', ...CLEAN, dst]),
   src: 'taeo-still.png' },
 { out: 'next-fair.webp', kind: 'image', note: '오늘 기록의 다음 회 예고 그림 — 1화 칸 15(박람회, 태오 없음)',
   run: (src, dst) => ff(['-i', src, '-vf', 'scale=720:-2:flags=lanczos', '-c:v', 'libwebp', '-quality', '80', ...CLEAN, dst]),
   src: '칸15_박람회.webp' },
];

const MP3 = [
 ['ep01-senior-01.mp3', 'senior-01.mp3'], ['ep01-senior-03.mp3', 'senior-03.mp3'], ['ep01-senior-04.mp3', 'senior-04.mp3'],
 ['ep01-senior-05.mp3', 'senior-ask-1.mp3'], ['ep01-senior-06.mp3', 'senior-ask-2.mp3'], ['ep01-senior-07.mp3', 'senior-ask-3.mp3'],
 ['ep01-model-06.mp3', 'model-6.mp3'], ['ep01-model-07.mp3', 'model-7.mp3'], ['ep01-model-08.mp3', 'model-8.mp3'],
];
// 코치 녹음(Harrison) — 녹음 전이면 원천이 없어 건너뛴다.
const COACH_MP3 = Object.values(COACH_VOICE).map((v) => [v.source, v.file]);
const STALE = ['director-cut.mp3', 'director-again.mp3', 'director-wrap.mp3', 'director-better-ending.mp3', 'taeo-reply.mp4']; // taeo-reply: 11-03 옛 얼굴 원테이크(선배 2는 쇼케이스 C2)

// 쇼케이스 영상: 구간을 채운 자리만. 듣는 고리는 학생 목소리 구간이라 소리를 버리고, 선배 구간은 그 뒤부터여야 한다.
export function showcaseJobs(cuts = SHOWCASE_CUTS) {
 const jobs = [];
 for (const c of cuts) {
  for (const part of cutParts(c)) {
   const [from, to = null] = c[part];
   if (!(Number.isFinite(from) && from >= 0 && (to == null || (Number.isFinite(to) && to > from)))) throw new Error(`${c.cut} ${part} 구간이 이상합니다: ${JSON.stringify(c[part])}`);
   if (part === 'listen' && to == null) throw new Error(`${c.cut} listen은 끝(초)이 있어야 합니다`);
   // 학생 목소리가 든 자리(listenFor)는 listen을 재지 않고 선배 구간만 채우면 Hana 소리가 선배 영상에 실릴 수 있어 막는다.
   if (part !== 'listen' && c.listenFor && !Array.isArray(c.listen)) throw new Error(`${c.cut} ${part}를 채우려면 학생 목소리 구간 listen([시작, 끝])도 재어 채워야 합니다`);
   if (part !== 'listen' && Array.isArray(c.listen) && from < c.listen[1]) throw new Error(`${c.cut} ${part}는 학생 목소리 구간(listen, ${c.listen[1]}초에 끝)이 끝난 뒤부터 잘라야 합니다`);
   jobs.push({ out: cutFile(c, part), kind: part === 'listen' ? 'video-silent' : 'video', note: `쇼케이스 ${c.cut} ${part}`, src: c.src,
    run: part === 'listen' ? listenLoop(from, to) : voicedCut(from, to) });
  }
 }
 return jobs;
}

function probeTags(p) {
 const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format_tags:stream_tags', '-of', 'json', p], { encoding: 'utf8' });
 const j = JSON.parse(out);
 const tags = { ...(j.format?.tags || {}) };
 for (const s of j.streams || []) Object.assign(tags, s.tags || {});
 // 장치 의존이 아닌 무해한 꼬리표(언어·핸들러 이름 기본값)는 허용.
 for (const k of Object.keys(tags)) if (/^(language|handler_name|vendor_id|major_brand|minor_version|compatible_brands)$/i.test(k)) delete tags[k];
 return tags;
}

/** 만든 사본마다 크기와 지문을 적고, 메타와 소리 트랙, 남은 도구 이름을 본다. 돌려주는 것은 문제 목록이다. */
function inspect(files) {
 const problems = [];
 for (const f of files) {
  const p = path.join(OUT, f.file);
  if (!fs.existsSync(p)) { problems.push(`${f.file}: 없음`); continue; }
  f.bytes = fs.statSync(p).size; f.sha256 = sha(p);
  // 이미 공개된 파일을 그대로 베낀 것은 한 바이트도 다르지 않은지만 본다. 꼬리표를 지우면 같은 소리 파일이 아니게 된다.
  if (f.asIs) { if (f.sha256 !== f.sourceSha256) problems.push(`${f.file}: 그대로 베낀 파일이 원천과 다르다`); continue; }
  if (f.kind !== 'font') { const t = probeTags(p); if (Object.keys(t).length) problems.push(`${f.file}: 메타 남음 ${JSON.stringify(t)}`); }
  if (f.kind === 'video-silent') {
   const a = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', p], { encoding: 'utf8' }).trim();
   if (a) problems.push(`${f.file}: 소리 트랙이 있으면 안 됩니다`);
  }
  if (f.kind === 'audio' || f.kind === 'video') {
   const head = fs.readFileSync(p).subarray(0, 3).toString('latin1');
   if (f.kind === 'audio' && head === 'ID3') problems.push(`${f.file}: ID3 머리가 남음`);
  }
  // 바이트 안에 PC 경로·도구 이름이 남았는지 거칠게 본다.
  const raw = fs.readFileSync(p).toString('latin1');
  for (const needle of ['Lavf', 'Lavc', 'x264', 'Users\\', 'Users/', 'higgsfield', 'elevenlabs', 'synk-vendor']) if (raw.includes(needle)) problems.push(`${f.file}: 「${needle}」 문자열이 남음`);
 }
 return problems;
}

/** 두 명령이 함께 쓰는 목록 둘에 제 줄을 갈아 끼운다. mine(이름)이 참인 줄이 이 명령의 것이고, 나머지 줄은 그대로 남긴다. */
export const mergeRows = (now, next, mine, name = (row) => row) => [...now.filter((row) => !mine(name(row))), ...next].sort((a, b) => (name(a) < name(b) ? -1 : name(a) > name(b) ? 1 : 0));
/** 재생 사본을 만든 뒤 원천이 바뀐 파일의 이름. rows는 manifest.json의 줄이다. */
export const changedSources = (files, rows) => { const made = new Map(rows.map((row) => [row.file, row.sourceSha256])); return files.filter((f) => made.has(f.file) && made.get(f.file) !== f.sourceSha256).map((f) => f.file); };
const readRows = () => (fs.existsSync(MANIFEST_FILE) ? JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8')).files : []);
// 두 명령이 서로의 줄을 이 파일들에서 읽는다. 쓰다 끊겨도 앞의 것이 남게 곁에 다 쓴 다음 갈아 끼운다.
const swap = (file, text) => { fs.writeFileSync(`${file}.tmp`, text); fs.renameSync(`${file}.tmp`, file); };
function record(files, mine) {
 const list = fs.existsSync(LIST_FILE) ? JSON.parse(fs.readFileSync(LIST_FILE, 'utf8')) : [];
 // 어떤 재생 사본이 있는지는 커밋하는 목록으로 — content.mjs와 2화 강의가 파일 유무 대신 이것을 본다(media/는 git 밖이라 CI · 낡은 사본에서 강의가 달라졌다, 11-03).
 const listText = JSON.stringify(mergeRows(list, files.map((f) => f.file), mine), null, 1) + '\n';
 if (CHECK_ONLY) {
  const wrong = [];
  if (!fs.existsSync(LIST_FILE) || fs.readFileSync(LIST_FILE, 'utf8').replace(/\r\n/g, '\n') !== listText) wrong.push('media-list.json이 재생 사본과 다르다 — --확인 없이 다시 만든다');
  return wrong;
 }
 // 다른 명령의 줄은 파일이 그대로 있을 때만 남긴다. 없는 파일의 줄이 남으면 공개 빌드가 멈춘다.
 const kept = readRows().filter((f) => mine(f.file) || fs.existsSync(path.join(OUT, f.file)));
 const manifest = { made: new Date().toISOString(), note: '승인 자산 재사용(새 생성 0). 원천 경로·생성 도구 이름은 싣지 않는다.', files: mergeRows(kept, files.map(({ sourceSha256, ...rest }) => ({ ...rest, sourceSha256 })), mine, (f) => f.file) };
 swap(MANIFEST_FILE, JSON.stringify(manifest, null, 1) + '\n');
 swap(LIST_FILE, listText);
 return [];
}

// 원천은 그 화를 부를 때만 읽는다. 한 화의 원천에 생긴 탈이 다른 화의 명령을 멈추지 않는다.
const STORY_ASSETS = {
 '--ep02': { n: 2, mine: isEp02Media, load: () => import('../experiences/drama/pilot/_src/content-ep02.mjs') },
 '--ep03': { n: 3, mine: isEp03Media, load: () => import('../experiences/drama/pilot/_src/content-ep03.mjs') },
 '--ep04': { n: 4, mine: isEp04Media, load: () => import('../experiences/drama/pilot/_src/content-ep04.mjs') },
 '--ep05': { n: 5, mine: isEp05Media, load: () => import('../experiences/drama/pilot/_src/content-ep05.mjs') },
 '--ep06': { n: 6, mine: isEp06Media, load: () => import('../experiences/drama/pilot/_src/content-ep06.mjs') },
 '--ep07': { n: 7, mine: isEp07Media, load: () => import('../experiences/drama/pilot/_src/content-ep07.mjs') },
 '--ep08': { n: 8, mine: isEp08Media, load: () => import('../experiences/drama/pilot/_src/content-ep08.mjs') },
};
/** 2화부터: 저장소에 든 소리와 사진에서 그 화의 재생 사본만 낸다. */
async function mainStory(flag) {
 const { n: number, mine, load } = STORY_ASSETS[flag];
 const content = await load();
 const { storySounds, STILLS, BACKDROP, stillFile, stillSource } = content;
 const { checkStorySounds } = await import('./build-drama-world.mjs');
 fs.mkdirSync(OUT, { recursive: true });
 const files = [], waiting = [];
 const take = (file, kind, dir, source, make, more = {}) => {
  const src = path.join(dir, source), dst = path.join(OUT, file);
  if (!fs.existsSync(src)) { waiting.push(source); if (!CHECK_ONLY) fs.rmSync(dst, { force: true }); return; }
  const sourceSha256 = sha(src); // 베끼기 전에 잰다. 베끼는 사이에 원천이 바뀌어도 나중에 --확인이 알아본다
  if (!CHECK_ONLY) make(src, dst);
  files.push({ file, kind, source: path.relative(path.join(ROOT, 'experiences/drama'), src).replace(/\\/g, '/'), sourceSha256, ...more });
 };
 // 코치의 말은 1화 명령이 만든 사본을 함께 쓴다. 태오의 되묻기는 2화 녹음(ep02-senior-05부터 07)이라 2화 명령이 낸다.
 const sounds = new Map([...storySounds()].filter(([file]) => mine(file)));
 checkStorySounds(sounds, new Set([...sounds].filter(([, s]) => s.from || fs.existsSync(path.join(SOUND, s.source))).map(([file]) => file)));
 for (const [file, { source, from }] of sounds) {
  if (from) take(file, 'audio', path.join(ROOT, path.dirname(from)), path.basename(from), (src, dst) => fs.copyFileSync(src, dst), { asIs: true });
  else take(file, 'audio', SOUND, source, cleanMp3);
 }
 const still = (src, dst) => {
  const { width, height } = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', src], { encoding: 'utf8' })).streams[0];
  if (!(width >= 720 && height >= 1280)) throw new Error(`${path.basename(src)}: 세로 720×1280보다 작은 사진이다(${width}×${height})`);
  ff(['-i', src, '-vf', 'scale=720:1280:force_original_aspect_ratio=increase:flags=lanczos,crop=720:1280', '-c:v', 'libwebp', '-quality', '82', ...CLEAN, dst]);
 };
 for (const n of STILLS) take(stillFile(n), 'image', PHOTO, stillSource(n), still);
 take(BACKDROP.file, 'image', PHOTO, stillSource(BACKDROP.from), (src, dst) => ff(['-i', src, '-vf', 'scale=144:256:force_original_aspect_ratio=increase,crop=144:256,gblur=sigma=6,scale=288:512', '-c:v', 'libwebp', '-quality', '60', ...CLEAN, dst]));
 // 화면 조각의 그림을 그대로 쓰는 자리(5화 방 말풍선 옆 멤버 얼굴). 원천의 FACES는 [[재생 사본 이름, s1/화면조각/얼굴의 원천 이름]…]이다. 크기는 그대로 두고 메타만 뺀다.
 for (const [file, source] of content.FACES ?? []) {
  if (!mine(file)) throw new Error(`${number}화 명령이 맡지 않는 이름의 얼굴 사본이다: ${file}`);
  take(file, 'image', path.join(ROOT, 'experiences/drama/s1/화면조각/얼굴'), source, (src, dst) => ff(['-i', src, '-c:v', 'libwebp', '-quality', '82', ...CLEAN, dst]));
 }
 // 이미 공개된 그림을 그대로 쓰는 자리(8화 내 객석): [재생 사본 이름, 저장소 경로]. 꼬리표까지 그대로 둔다.
 for (const [file, from] of content.PICTURES ?? []) {
  if (!mine(file)) throw new Error(`${number}화 명령이 맡지 않는 이름의 그림 사본이다: ${file}`);
  take(file, 'image', path.join(ROOT, path.dirname(from)), path.basename(from), (src, dst) => fs.copyFileSync(src, dst), { asIs: true });
 }
 const changed = CHECK_ONLY ? changedSources(files, readRows()).map((file) => `${file}: 사본을 만든 뒤 원천이 바뀌었다. --확인 없이 다시 만든다`) : [];
 const problems = [...changed, ...inspect(files), ...record(files, mine)];
 console.log(`${number}화 파일 ${files.length}개 · ${(files.reduce((s, f) => s + (f.bytes || 0), 0) / 1024 / 1024).toFixed(2)}MB`);
 if (waiting.length) console.log(`아직 없는 원천 ${waiting.length}개(강의에서는 null): ${[...new Set(waiting)].join(' ')}`);
 if (problems.length) { console.error('문제:\n - ' + problems.join('\n - ')); process.exit(1); }
 console.log(`메타·소리 트랙 검사 통과. 강의는 node tools/build-drama-world.mjs ${flag}로 다시 낸다`);
}

function main() {
 if (!fs.existsSync(VENDOR)) { console.error(`원천 폴더가 없습니다: --원천 <폴더>로 알려 주세요.`); process.exit(2); }
 fs.mkdirSync(OUT, { recursive: true });
 const files = [];
 for (const j of JOBS) {
  const src = path.join(VENDOR, j.src); const dst = path.join(OUT, j.out);
  if (!fs.existsSync(src)) throw new Error(`원천 없음: ${j.src}`);
  if (!CHECK_ONLY) j.run(src, dst);
  files.push({ file: j.out, kind: j.kind, note: j.note, source: j.src, sourceSha256: sha(src) });
 }
 for (const [from, to] of MP3) {
  const src = path.join(SOUND, from); const dst = path.join(OUT, to);
  if (!CHECK_ONLY) cleanMp3(src, dst);
  files.push({ file: to, kind: 'audio', source: `s1/소리/${from}`, sourceSha256: sha(src) });
 }
 const waiting = [];
 for (const [from, to] of COACH_MP3) {
  const src = path.join(SOUND, from); const dst = path.join(OUT, to);
  if (!fs.existsSync(src)) { waiting.push(`코치 ${from}`); if (!CHECK_ONLY) fs.rmSync(dst, { force: true }); continue; }
  if (!CHECK_ONLY) cleanMp3(src, dst);
  files.push({ file: to, kind: 'audio', source: `s1/소리/${from}`, sourceSha256: sha(src) });
 }
 const sc = showcaseJobs();
 for (const c of SHOWCASE_CUTS) {
  if (!cutParts(c).length) waiting.push(`쇼케이스 ${c.cut}`);
  // 구간을 비운(null) 자리의 앞 빌드 사본은 지운다 — 화면은 채운 자리만 쓰지만 media에 낡은 영상을 남기지 않게.
  if (!CHECK_ONLY) for (const p of ['listen', 'reply', 'reask']) if (!Array.isArray(c[p])) fs.rmSync(path.join(OUT, cutFile(c, p)), { force: true });
 }
 for (const j of sc) {
  const src = path.join(SHOWCASE_SRC, j.src); const dst = path.join(OUT, j.out);
  if (!fs.existsSync(src)) throw new Error(`쇼케이스 원천 없음: ${j.src} — 구간을 채웠으면 --쇼케이스원천 <폴더>로 알려 주세요`);
  if (!CHECK_ONLY) j.run(src, dst);
  files.push({ file: j.out, kind: j.kind, note: j.note, source: `showcase/${j.src}`, sourceSha256: sha(src) });
 }
 if (!CHECK_ONLY) for (const f of STALE) fs.rmSync(path.join(OUT, f), { force: true });
 if (sha(FONT) !== FONT_SHA) throw new Error('SUIT 글꼴 지문이 다릅니다');
 if (!CHECK_ONLY) fs.copyFileSync(FONT, path.join(OUT, 'SUIT-Variable.woff2'));
 files.push({ file: 'SUIT-Variable.woff2', kind: 'font', source: 'docs/브랜드_폰트/SUIT/SUIT-Variable.woff2', sourceSha256: FONT_SHA });
 // 장면 화면(11-02 시네마 자막)의 영문 Inter Tight · 영문 라벨 DM Mono — 영문·숫자·문장부호만 남긴 woff2(한글은 SUIT가 맡는다).
 for (const f of LATIN_FONTS) {
  const src = path.join(ROOT, f.src); const dst = path.join(OUT, f.out);
  if (!CHECK_ONLY) {
   const r = spawnSync('python', ['-m', 'fontTools.subset', src, `--unicodes=${LATIN_RANGE}`, `--output-file=${dst}`, '--flavor=woff2', '--layout-features=*', '--no-hinting'], { encoding: 'utf8' });
   if (r.status !== 0) { console.error(`${f.out}: 글꼴을 줄이지 못했다(python fontTools 필요) — 화면은 SUIT로 대신한다\n${r.stderr || r.error || ''}`); fs.rmSync(dst, { force: true }); continue; }
  }
  if (fs.existsSync(dst)) files.push({ file: f.out, kind: 'font', source: f.src, sourceSha256: sha(src) });
 }

 const problems = inspect(files);
 problems.push(...record(files, (name) => !Object.values(STORY_ASSETS).some(({ mine }) => mine(name))));
 const total = files.reduce((s, f) => s + (f.bytes || 0), 0);
 console.log(`파일 ${files.length}개 · ${(total / 1024 / 1024).toFixed(2)}MB`);
 if (waiting.length) console.log(`아직 없는 자리(녹음·굽기 전 — 화면은 지금 판 그대로): ${waiting.join(' · ')}`);
 console.log('시범판 서버가 떠 있으면 다시 띄워야 새 코치 녹음·영상 자리가 붙는다(content.mjs가 시작 때 한 번 본다).');
 if (problems.length) { console.error('문제:\n - ' + problems.join('\n - ')); process.exit(1); }
 console.log('메타·소리 트랙 검사 통과');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
 const flags = Object.keys(STORY_ASSETS).filter((flag) => argv.includes(flag));
 if (flags.length > 1) throw new Error(`한 번에 한 화만 낸다: ${Object.keys(STORY_ASSETS).join(', ')} 가운데 하나`);
 await (flags.length ? mainStory(flags[0]) : main());
}
