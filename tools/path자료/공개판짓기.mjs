#!/usr/bin/env node
/**
 * PATH 공개 묶음을 「지금 공개본의 원본 + 자료 파일」로 짓는다(2026-11-28, 자료갱신 설계 「설계 검토와 반영」 D13).
 *
 * 공용 작업본과 origin에는 다른 세션이 올렸지만 아직 공개하지 않은 PATH 화면 코드가 있을 수 있다(11-28 물어보기 · 상담함).
 * origin 그대로 지으면 하루 두 번 자료 회차가 그 화면까지 synk.im에 올린다. 그래서 공개본 build-manifest.json의 sourceFiles 해시로
 * git 기록에서 공개 판 원본을 되살리고, 자료 파일 넷과 --얹기로 준 파일만 작업본 판으로 얹어 짓는다.
 *
 *   node tools/path자료/공개판짓기.mjs <새 출력 폴더> <공개 config.json> [--얹기 <원본 경로>[=<로컬 파일>]]… [--자료그대로 [--빼기 <원본 경로>]… | --되돌리기 <앞 묶음 폴더>] [--홈자료바꿈 "<까닭>"] [--잠금 <이름>]
 *   node tools/path자료/공개판짓기.mjs <새 출력 폴더> <공개 config.json> --모두 --잠금 <이름>
 *
 * 자료그대로(2026-12-15): 겉(화면 코드)을 바꾸는 공개에 쓴다. 자료 파일 넷을 작업본에서 얹지 않고 지금 공개본이 쓰는 판을 그대로 둔다.
 * 작업본이 공개본보다 늦으면 같은 날 정정한 마감이 옛 값으로 돌아가는데, 확인일이 같아 뒷걸음 검사로는 가려지지 않는다. 겉 공개는 자료를, 자료 회차는 겉을 건드리지 않는다.
 * 되돌리기(2026-12-15): 공개한 겉을 앞 판으로 물릴 때 쓴다. 앞 묶음을 그대로 다시 올리면 그때의 요강까지 돌아온다.
 * 그래서 화면 원본은 앞 묶음의 명세로 되살리고, 자료 파일 넷은 지금 공개본의 명세로 되살려 그대로 담는다(자료그대로와 같다).
 * 앞 묶음 폴더는 그 판의 build-manifest.json과 핵심 출력 파일 셋이 든 폴더다. 공개 저장소의 기록에서 꺼낼 수 있다:
 *   git -c core.autocrlf=false --git-dir=<synk-policy-publish.git> archive <그 판을 올린 커밋> path/app | tar -x -C <빈 폴더>   → <빈 폴더>/path/app
 * 빼기(2026-12-15): 새 겉이 더는 부르지 않아 묶음에서 빠지는 그림과 글꼴을 이름으로 밝힌다. 밝히지 않은 원본이 빠지면 막는다.
 * 자료 회차와 되돌리기에서는 과정 그림만 밝히지 않아도 된다. 과정 그림은 자료가 이름을 댄 것만 실리므로, 빠졌다면 자료가 그 그림을 더는 쓰지 않는 것이다(뺀원본에 적는다).
 * 되살린 판에 없던 과정 그림을 자료가 부르면(쉬었다 다시 공개하는 과정) 자료를 가져온 쪽의 그림을 함께 싣는다.
 * 모두(2026-12-15): 화면과 자료를 모두 저장소(origin/master)의 판으로 짓는다. 지금 공개본의 명세가 실제 화면과 어긋나 원본을 되살릴 수 없을 때(아래 「재공개 필요」) 제자리로 돌리는 길이다.
 * 아직 공개하지 않은 화면까지 함께 나가므로 그때만 쓴다. 잠금을 쥐고, 묶음이 읽은 원본과 묶음 도구가 모두 origin/master의 것과 같을 때만 짓는다.
 * 폴더째 지운 뒤에도 이 길로 짓는다. 지금 화면 코드가 없으면(404) 지운 공개 위에서 뒷걸음 검사 없이 짓는다.
 *
 * 기준(2026-12-15): 묶음은 자기가 본 공개 커밋 위에만 올라간다. 명세와 명세에 적힌 파일 전부가 지금 열리는 것과 마지막 공개 커밋에서 글자까지 같을 때만 그 커밋을 결과의 「기준」과 묶음 명세의 builtOn에 적는다.
 * 공개.js에는 그 값을 --기준으로 주고 --줄끝도를 함께 준다. 지은 뒤 다른 공개가 먼저 나갔으면, 올리는 사람이 --기준으로 새 커밋을 주더라도 공개.js가 명세의 builtOn을 보고 멈춘다(tools/lib/묶음명세.cjs).
 * 자료가 이어짐: 자료 회차는 작업본에 origin/master의 최신 자료가 들어 있을 때만 짓는다.
 * 오래 멈췄다 깨어난 회차의 작업본에는 그사이 다른 회차가 바로잡은 마감이 없는데, 확인한 날이 같으면 뒷걸음 검사로는 가려지지 않는다.
 * 자료는 커밋한 뒤에 공개한다(회차 절차 9단계). 커밋하지 않고 공개한 값은 저장소에 없어 다음 회차가 모른다. 지금 공개본의 자료가 저장소 기록에 글자 그대로 없으면 짓되 그렇다고 알린다. 그때는 원본차이에서 되돌아가는 값이 없는지 본다.
 * 잠금: 겉 공개와 되돌리기는 자료 회차와 같은 잠금(원문대조.mjs 잠금 잡기 --이름 <이름>)을 쥔 채 지은 묶음에만 기준을 준다. 잠금 없이 지은 묶음은 검수용이고 올라가지 않는다.
 * 자료 넷이 아닌 원본을 얹는 것은 겉 공개라 --자료그대로나 --되돌리기 없이는 받지 않는다. 잠금은 짓기 전과 다 지은 뒤에 보고, 그사이 풀었다 다시 잡은 것이면 받지 않는다.
 *
 * 잠금이 지키는 것: 잘못된 묶음이 공개되는 것은 잠금이 아니라 올릴 때 명세의 builtOn이 막는다. 잠금은 자료 회차가 짓고 검수받는 사이에 겉이 나가
 * 그 회차의 공개가 builtOn에 걸려 서는 일을 막는다. 회차가 자료를 커밋한 뒤에 걸리면 다음 회차까지 서서 사람이 풀어야 하므로, 편의로 보고 건너뛰지 않는다.
 * 도구가 같음(2026-12-15): 올릴 겉(잠금을 쥔 자료그대로와 되돌리기)과 --모두는 묶음 도구(도구파일)가 origin/master의 것과 같을 때만 짓는다.
 * 다음 자료 회차는 origin 판 도구로 짓는데, 그 도구의 승인 목록에 없는 그림을 새 겉이 부르면 그 회차가 「짓기 실패」로 서기 때문이다.
 * 견주는 것은 이 실행이 불러온 도구의 바이트다. 불러오기 전후로 읽어 같은 바이트만 잡고, 불러오는 사이 바뀌었으면 짓지 않는다(5차 교차 검수 GB2).
 * 얹은 원본이 origin/master의 것과 다르면 짓되 알린다. 남의 미공개 줄을 뺀 판처럼 일부러 다른 판이 있고, 그 판은 이 PC의 공개원본 보관이 받친다.
 * 바뀐 출력(2026-12-15): 자료 회차는 지은 출력을 지금 공개본과 견주어, 자료가 바꾸는 파일(app.mjs, home-feed.json, 명세)과 ?v= 꼬리표, 자료를 따라 들고 나는 과정 그림 말고
 * 달라진 출력이 있으면 막는다(5차 교차 검수 GB4). 도구가 바뀌어 자료 회차가 겉의 출력까지 바꾸는 때인데, 원본은 그대로라 원본차이에는 자료만 보여 검수가 그 변화를 못 본다.
 * 그때는 잠금을 잡고 새 도구로 지은 겉을 겉 공개(--자료그대로 --잠금)로 먼저 올린다.
 * 홈 자료(2026-12-16): 겉 공개는 지은 home-feed.json을 지금 공개본의 것과 견준다(5차 교차 검수 GB5). 지금 공개본에 홈 자료가 없으면 짓되 결과의 바뀐홈자료에 적고 알린다.
 * 이미 공개한 홈 자료가 달라지면 막는다. 도구까지 같으면 어디선가 어긋난 것이고, 홈 자료를 짓는 도구가 바뀌었으면 바뀐 홈 자료를 확인하고
 * --홈자료바꿈 "<까닭>"으로 밝힐 때만 짓는다(6차 교차 검수 GA7).
 * 줄 끝(2026-12-15): 명세와 견줄 때 글 파일의 줄 끝만 다른 것은 같은 판으로 본다. 공개.js는 줄 끝만 다른 파일을 건너뛰고 ?v= 토큰만 갈아 끼우므로 공개본의 줄 끝은 명세를 적은 묶음과 다를 수 있다
 * (12-09 공개의 첫 쪽이 그랬고, 그때부터 자료 회차의 공개가 막혔다). 묶음 도구는 글 파일을 LF로 맞춰 싣고, 올릴 때 --줄끝도를 주면 글자까지 같아진다.
 *
 * 막는 것(끝 코드 3): 공개 명세의 outputFiles 핵심 파일(app.mjs · index.html · styles.css) 해시가 실제 공개본과 다름(옛 manifest), 공개본이나 명세를 못 받음(HTTP 503 · 네트워크), 공개 판 원본을 git 기록에서 못 찾음, 얹지 않은 원본이 공개본과 달라짐, 공개본에 없던 원본이 새로 들어옴(얹기로 준 것 말고),
 * 공개본의 원본이 빠짐, 얹은 원본이 묶음에 실리지 않음, 자료 회차의 작업본이 저장소의 자료보다 뒤처짐, 짓기 실패(자료 파일이 공개본에 없는 모듈을 부르면 여기서 걸린다), 지금 열리는 파일이 명세나 마지막 공개 커밋의 것과 다름(다른 공개가 나가는 중이거나 명세 없이 바뀜).
 * 자료 회차가 겉의 출력까지 바꿀 때, origin/master를 받지 못해 자료가 최신인지 모를 때, 불러오는 사이 묶음 도구가 바뀌었거나 이 프로세스가 먼저 불러온 판일 때, --자료그대로와 --되돌리기를 함께 줄 때도 막는다.
 * 자료그대로와 되돌리기는 여기에 더해 자료 파일을 얹으려 할 때, 지금 공개본이 쓰는 자료를 못 찾을 때, 지은 묶음의 자료가 지금 공개본과 한 글자라도 다를 때 막고, 되돌리기는 앞 묶음에 명세나 핵심 파일이 없거나 서로 맞지 않을 때도 막는다.
 * --잠금을 주면 그 이름으로 잡은 잠금이 없거나 다른 이름이 쥐었거나 한 시간도 안 남았을 때 막는다. 원본 이름은 대소문자까지 그대로 주어야 한다.
 * 잠금을 쥔 겉 공개와 되돌리기는 묶음 도구가 origin/master의 것과 다르거나 origin/master를 받지 못해도 막는다.
 * 결과: <출력>(공개.js --원본으로 준다)과 <출력>.원본차이.patch(지금 공개본의 원본과 달라진 원본의 diff, 검수 배경에 넣는다. 되돌리기도 지금 공개본과 견준다).
 * 같은 이름의 차이 글이 이미 있으면 짓지 않는다. 출력은 옆자리에 다 옮긴 뒤 이름을 바꿔 내놓으므로, 옮기다 끊겨도 반쯤 찬 출력이 남지 않는다(5차 교차 검수 GB8, GB9).
 * 지은 원본은 <뿌리>/공개원본/<sha256>에 둔다. 얹은 판(예: 남의 미공개 줄을 뺀 app.mjs)은 git 기록에 없으니, 그 판을 공개한 다음 회차는 여기서 되살린다.
 * 끝 코드: 0 됨 · 1 오류 · 2 쓰는 법 · 3 막힘.
 */
import fs from 'node:fs/promises';
import { readFileSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import 묶음명세 from '../lib/묶음명세.cjs';

const 저장소 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const 원문대조 = async () => (await 이도구.싣기()).대조;
const 보관자리 = async () => path.join((await 원문대조()).뿌리(), '공개원본');
/** 공개 저장소의 도구 전용 사본(tools/공개.js와 같은 자리). 여기서는 새 판을 받아 오기만 하고 아무것도 올리지 않는다. */
export const 공개사본 = path.join(os.homedir(), 'Documents', 'synk-vendor', 'synk-policy-publish.git');
export const 공개명세주소 = 'https://synk.im/path/app/build-manifest.json';
const 첫쪽 = 'experiences/path-app/index.html';
/** 묶음을 짓는 도구와 도구만 읽는 모듈. 올릴 겉을 지을 때 origin/master의 것과 같아야 다음 자료 회차가 같은 승인 목록, 같은 출력으로 짓는다. */
export const 도구파일 = Object.freeze(['tools/prepare-path-app-public.mjs', 'tools/path자료/공개판짓기.mjs', 'tools/path자료/원문대조.mjs', 'tools/lib/묶음명세.cjs',
  'tools/path유학자료만료.mjs', 'experiences/path-app/home-feed.mjs']);
/**
 * 묶음 도구를 불러오고 불러온 그 바이트를 잡아 둔다(5차 교차 검수 GB2). 대조는 디스크의 지금 파일이 아니라 이 실행이 부르는 도구를 본다.
 * 잡은: 이미 불러온 도구의 바이트다(이 파일과 묶음명세.cjs는 이 모듈이 뜰 때 불러왔다). 나머지는 불러오기 전후로 읽어 같을 때만 그 바이트로 잡는다.
 * 불러오는 사이 바뀌었으면 어느 판을 불러왔는지 모른다. 한 번 불러온 모듈은 다시 불러올 수 없으니, 이 실행에서는 다시 불러도 같은 막힘이다.
 * 돌려줌: { 싣기() → { 묶음, 대조 }, 판() → [{ file, sha256, 바이트 }] }. 판은 싣기를 마친 뒤에만 부른다.
 */
export function 도구싣개({ 읽기 = (f) => readFileSync(path.join(저장소, ...f.split('/'))), 불러오기 = (f) => import(pathToFileURL(path.join(저장소, ...f.split('/'))).href), 잡은 = new Map() } = {}) {
  let 실음 = null;
  const 싣기 = () => (실음 ??= (async () => {
    const 앞 = new Map(도구파일.filter((f) => !잡은.has(f)).map((f) => [f, 읽기(f)]));
    const [묶음, 대조] = await Promise.all(['tools/prepare-path-app-public.mjs', 'tools/path자료/원문대조.mjs'].map((f) => 불러오기(f)));
    const 바뀐 = [...앞].filter(([f, b]) => !b.equals(읽기(f))).map(([f]) => f);
    if (바뀐.length) throw new 막힘(`불러오는 사이 묶음 도구가 바뀌었다(${바뀐.join(' · ')}) — 고치는 것이 끝난 뒤 다시 짓는다`);
    // 같은 프로세스에서 먼저 불러온 모듈은 다시 불러와도 그 판이 쓰인다. 묶음 도구가 뜰 때 잡은 해시가 읽은 바이트와 다르면 그 판이라 막는다(6차 교차 검수 GA6).
    const 뜬판 = 묶음?.LOADED, 먼저뜬 = 뜬판 ? [['tools/prepare-path-app-public.mjs', 뜬판.tool], ['experiences/path-app/home-feed.mjs', 뜬판.homeFeed]].filter(([f, h]) => 앞.has(f) && h !== sha(앞.get(f))).map(([f]) => f) : [];
    if (먼저뜬.length) throw new 막힘(`이 프로세스가 먼저 불러온 묶음 도구가 지금 파일과 다르다(${먼저뜬.join(' · ')}) — 새 프로세스에서 다시 짓는다`);
    for (const [f, b] of 앞) 잡은.set(f, b);
    return { 묶음, 대조 };
  })());
  const 판 = () => 도구파일.map((file) => {
    const 바이트 = 잡은.get(file);
    if (!바이트) throw new Error(`묶음 도구를 불러오기 전에 견주려 했다: ${file}`);
    return { file, sha256: sha(바이트), 바이트 };
  });
  return { 싣기, 판 };
}
const 이도구 = 도구싣개({ 잡은: new Map(['tools/path자료/공개판짓기.mjs', 'tools/lib/묶음명세.cjs'].map((f) => [f, readFileSync(path.join(저장소, ...f.split('/')))])) });
/** 도구파일의 불러온 판 [{ file, sha256, 바이트 }]. 저장소대조에 원본과 함께 넘긴다. */
const 도구판 = () => 이도구.판();
/** 자료 회차가 바꾸는 출력. 이것 말고 달라진 출력은 겉의 출력이 바뀐 것이다. */
const 자료출력 = new Set(['app.mjs', 'home-feed.json', 'build-manifest.json']);
export const 자료파일 = Object.freeze(['experiences/path-app/study-data.mjs', 'experiences/path-app/channel-data.mjs', 'experiences/path-app/docs-data.mjs', 'experiences/path-app/content.mjs']);
const sha = (b) => createHash('sha256').update(b).digest('hex');
const 쪽 = (p) => p.split(path.sep).join('/');
/** 같은 자리에 쓰이는 다른 표기(./, 겹친 빗금, Windows의 대소문자)를 하나로 견준다. */
const 한자리 = (p) => path.posix.normalize(쪽(p)).toLowerCase();
/**
 * 작업본에서 이 원본 경로를 대소문자까지 찾아 있는 이름 그대로 준다. 다른 표기로도 없으면 null이다.
 * Windows는 대소문자가 다른 이름도 읽어 주지만 다음 회차는 git 기록에서 준 이름 그대로 찾는다(4차 교차 검수 카본 B2).
 */
function 작업본이름(원본) {
  let 자리 = 저장소;
  const 이름들 = [];
  for (const 조각 of 원본.split('/')) {
    let 있는;
    try { 있는 = readdirSync(자리); } catch { return null; }
    const 같은 = 있는.includes(조각) ? 조각 : 있는.find((x) => x.toLowerCase() === 조각.toLowerCase());
    if (!같은) return null;
    이름들.push(같은);
    자리 = path.join(자리, 같은);
  }
  return 이름들.join('/');
}

class 막힘 extends Error {}

/** 인자: <출력> <config> [--얹기 경로[=파일]]… [--자료그대로 [--빼기 경로]… | --되돌리기 <앞 묶음 폴더>] [--잠금 <이름>], 또는 <출력> <config> --모두 --잠금 <이름> */
export function 인자읽기(argv) {
  const 남은 = [], 얹기 = new Map(), 빼기 = new Set(), 하나 = { '--되돌리기': null, '--잠금': null, '--홈자료바꿈': null };
  const 하나안내 = { '--되돌리기': ['--되돌리기는', '앞 묶음 폴더를'], '--잠금': ['--잠금은', '잠금을 잡은 이름을'], '--홈자료바꿈': ['--홈자료바꿈은', '까닭을'] };
  const 원본경로 = (이름, v) => {
    const 원본 = path.posix.normalize(쪽(v));
    if (!/^(experiences|docs)\//.test(원본) || 원본.includes('..')) throw new Error(`${이름}는 저장소 안 원본 경로다: ${원본}`);
    return 원본;
  };
  let 자료그대로 = false, 모두 = false;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--자료그대로') 자료그대로 = true;
    else if (argv[i] === '--모두') 모두 = true;
    else if (argv[i] in 하나) {
      const 이름 = argv[i], v = argv[i + 1]; i += 1;
      if (!v || v.startsWith('--')) throw new Error(`${이름} 뒤에 ${하나안내[이름][1]} 준다`);
      if (하나[이름]) throw new Error(`${하나안내[이름][0]} 한 번만 준다`);
      하나[이름] = v;
    } else if (argv[i] === '--얹기') {
      const v = argv[i + 1]; i += 1;
      if (!v) throw new Error('--얹기 뒤에 원본 경로를 준다');
      const k = v.indexOf('=');
      if (k === v.length - 1) throw new Error(`--얹기의 = 뒤에 로컬 파일을 준다(작업본의 것을 얹으려면 =도 뺀다): ${v}`);
      얹기.set(원본경로('--얹기', k < 0 ? v : v.slice(0, k)), k < 0 ? null : v.slice(k + 1));
    } else if (argv[i] === '--빼기') {
      const v = argv[i + 1]; i += 1;
      if (!v || v.startsWith('--')) throw new Error('--빼기 뒤에 원본 경로를 준다');
      빼기.add(원본경로('--빼기', v));
    } else 남은.push(argv[i]);
  }
  if (남은.length !== 2) throw new Error('쓰는 법: node tools/path자료/공개판짓기.mjs <새 출력 폴더> <공개 config.json> [--얹기 <원본 경로>[=<로컬 파일>]]… [--자료그대로 [--빼기 <원본 경로>]… | --되돌리기 <앞 묶음 폴더>] [--홈자료바꿈 "<까닭>"] [--잠금 <이름>]\n또는: … <새 출력 폴더> <공개 config.json> --모두 --잠금 <이름>');
  if (모두 && (자료그대로 || 하나['--되돌리기'] || 얹기.size || 빼기.size || !하나['--잠금'])) throw new Error('--모두는 --잠금 <이름>하고만 함께 준다(저장소의 판을 통째로 짓는다)');
  if (자료그대로 && 하나['--되돌리기']) throw new Error('--자료그대로와 --되돌리기는 함께 주지 않는다(되돌리기도 자료는 지금 공개본의 판으로 둔다)');
  if (하나['--홈자료바꿈'] && !(자료그대로 || 하나['--되돌리기'])) throw new Error('--홈자료바꿈은 --자료그대로나 --되돌리기와 함께 준다(자료 회차는 홈 자료를 자료와 함께 다시 짓는다)');
  return { 출력: 남은[0], 설정: 남은[1], 얹기, 빼기, 되돌리기: 하나['--되돌리기'], 자료그대로, 모두, 잠금: 하나['--잠금'], ...(하나['--홈자료바꿈'] ? { 홈자료바꿈: 하나['--홈자료바꿈'] } : {}) };
}

/**
 * 공개본과 새 묶음의 원본 목록을 견준다. 허용 = 자료 파일 ∪ 얹은 파일, 뺄 = --빼기로 밝힌 파일.
 * 돌려줌: { 바뀜: [파일], 새것: [파일], 빠짐: [파일], 막힘: [글] }
 */
export function 원본비교(공개목록, 새목록, 허용, 뺄 = new Set()) {
  const 공 = new Map(공개목록.map((x) => [x.file, x.sha256])), 새 = new Map(새목록.map((x) => [x.file, x.sha256]));
  const 바뀜 = [], 새것 = [], 빠짐 = [], 막힘들 = [];
  for (const [f, h] of 새) {
    if (!공.has(f)) { 새것.push(f); if (!허용.has(f)) 막힘들.push(`공개본에 없던 원본이 들어온다(얹지 않음): ${f}`); } else if (공.get(f) !== h) { 바뀜.push(f); if (!허용.has(f)) 막힘들.push(`얹지 않은 원본이 공개본과 다르다: ${f}`); }
  }
  for (const f of 공.keys()) if (!새.has(f)) { 빠짐.push(f); if (!뺄.has(f)) 막힘들.push(`공개본의 원본이 빠진다: ${f}`); }
  for (const f of 뺄) if (!빠짐.includes(f)) 막힘들.push(`빼기로 준 원본이 빠지지 않았다(공개본에 없거나 새 묶음이 아직 부른다): ${f}`);
  return { 바뀜, 새것, 빠짐, 막힘: 막힘들 };
}

function git(args, opts = {}) {
  return execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: 저장소, maxBuffer: 64 * 1024 * 1024, ...opts });
}

/** 줄 끝과 「같은 판」의 잣대는 공개.js가 올리기 전에 보는 것과 하나다. Windows 작업본은 core.autocrlf로 CRLF를 읽어 짓는다. */
export const { crlf } = 묶음명세;
const { 같은판 } = 묶음명세;

/** sha256이 맞는 그 파일의 판을 찾는다: 지은 원본 보관(보관 폴더) → HEAD부터 git 기록(그대로, 또는 CRLF나 LF로 꺼낸 판). 못 찾으면 null. */
export function 공개판찾기(파일, 해시, { 깊이 = 400, 보기 = git, 보관 = null } = {}) {
  if (보관) { try { const b = readFileSync(path.join(보관, 해시)); if (sha(b) === 해시) return { 커밋: '보관', 바이트: b }; } catch { /* 없음 */ } }
  let 커밋들 = [];
  try { 커밋들 = 보기(['log', '--format=%H', '-n', String(깊이), 'HEAD', '--', 파일], { encoding: 'utf8' }).split('\n').filter(Boolean); } catch { /* 기록 없음 */ }
  for (const c of ['HEAD', ...커밋들]) {
    let b;
    try { b = 보기(['show', `${c}:${파일}`]); } catch { continue; }
    if (sha(b) === 해시) return { 커밋: c, 바이트: b };
    // 저장소에 어느 줄 끝으로 올라갔든 그 판을 CRLF나 LF로 꺼낸 것도 찾는다(5차 교차 검수 카본 B3).
    for (const w of [crlf(b), crlf(b, '\n')]) if (w && sha(w) === 해시) return { 커밋: c, 바이트: w };
  }
  return null;
}

/**
 * origin/master를 새로 받고 받은 커밋을 준다. 오래 멈췄던 작업본이 아는 것은 옛 것일 수 있다. 다른 세션이 같은 저장소에서 받는 중이면 잠깐 기다리고, 끝내 못 받으면 던진다.
 * 견주는 동안 다른 세션이 origin/master를 또 받아도 한 커밋의 판끼리 견주도록, 이름(origin/master) 대신 이 커밋을 쓴다(4차 교차 검수 GB6).
 */
function 저장소받기(보기, 쉬기 = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)) {
  for (let 차례 = 1; ; 차례 += 1) {
    try { 보기(['fetch', '-q', '--no-tags', 'origin', '+refs/heads/master:refs/remotes/origin/master'], { stdio: 'ignore', timeout: 120_000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }); break; } catch (e) { if (차례 >= 3) throw e; 쉬기(1500 * 차례); }
  }
  const 커밋 = String(보기(['rev-parse', '--verify', 'refs/remotes/origin/master^{commit}'], { encoding: 'utf8' })).trim();
  if (!/^[0-9a-f]{40}$/.test(커밋)) throw new Error(`받아 온 origin/master의 커밋을 읽지 못했다: ${커밋.slice(0, 80)}`);
  return 커밋;
}
/** 줄 끝을 LF로 맞춘 바이트. 바이너리는 그대로다. */
const 줄끝없이 = (b) => crlf(Buffer.from(b), '\n') ?? Buffer.from(b);
/**
 * 원본 목록 [{ file, sha256, 바이트? }] 가운데 origin/master의 것과 다른 파일(줄 끝만 다른 것은 같다). 받아 온 한 커밋과 견주고, 커밋을 주면 받지 않고 그 커밋과 견준다.
 * 바이트를 주면 양쪽의 줄 끝을 LF로 맞춰 견준다. 해시만으로는 저장소 쪽만 맞춰 보므로 줄 끝이 섞인 작업본을 다르다고 본다(5차 교차 검수 GB7).
 */
export function 저장소와다른(목록, { 보기 = git, 쉬기, 커밋 = null } = {}) {
  const 기준 = 커밋 || 저장소받기(보기, 쉬기);
  return 목록.filter(({ file, sha256, 바이트 }) => {
    let 저장소판;
    try { 저장소판 = 보기(['show', `${기준}:${file}`]); } catch { return true; }
    return 바이트 ? !줄끝없이(저장소판).equals(줄끝없이(바이트)) : !같은판(저장소판, sha256);
  }).map((x) => x.file);
}
/**
 * 자료 파일 가운데 실을 판이 저장소보다 뒤처졌거나 그런지 모르는 것. 실을 판은 작업본의 것이고, --얹기 경로=파일로 준 자료(얹은)는 그 파일이다.
 * 작업본의 것은 저장소의 글과 같거나, 저장소가 그 파일을 마지막으로 고친 커밋 위에서 고치고 있으면 뒤처진 것이 아니다.
 * 준 파일은 어느 판에서 고친 것인지 알 수 없으니 저장소의 글과 같을 때만 받는다. 작업본을 보고 준 파일을 실으면 이미 올린 정정을 되돌릴 수 있다(4차 교차 검수 GB1).
 * 기록이 없으면 모르는 것이라 뒤처진 것으로 본다. origin/master를 받지 못하면 뒤처졌다고 하지 않고 받지 못했다고 던지며(받지못함), 읽지 못한 파일도 그대로 던진다.
 * 틀린 까닭(「뒤처졌다」나 「=로 준 자료가 다르다」)으로 막으면 사람이 엉뚱한 것을 고친다(5차 교차 검수 카본 B2). 읽기는 실을 바이트를 주는 함수다(짓기는 한 번 읽은 것을 준다).
 * 작업머리는 그 바이트를 읽기 전에 본 작업본의 커밋이다. 읽은 뒤 작업본이 정정 커밋으로 따라가도 옛 바이트를 새 커밋 위의 작업으로 보지 않는다(6차 교차 검수 GA1).
 */
export function 뒤처진자료(파일들, { 보기 = git, 쉬기, 얹은 = new Map(), 읽기 = (f) => readFileSync(얹은.get(f) || path.join(저장소, ...f.split('/'))), 작업머리 = 'HEAD' } = {}) {
  const 목록 = 파일들.map((file) => { const 바이트 = 읽기(file); return { file, sha256: sha(바이트), 바이트 }; });
  let 기준;
  try { 기준 = 저장소받기(보기, 쉬기); } catch (e) {
    throw Object.assign(new Error(`origin/master를 받지 못해 자료가 저장소의 최신인지 확인할 수 없다(${String(e?.message).split('\n')[0]})`), { 받지못함: true });
  }
  return 저장소와다른(목록, { 보기, 커밋: 기준 }).filter((f) => {
    if (얹은.get(f)) return true;
    try {
      const 커밋 = 보기(['log', '-1', '--format=%H', 기준, '--', f], { encoding: 'utf8' }).trim();
      if (!커밋) return true;
      보기(['merge-base', '--is-ancestor', 커밋, 작업머리], { stdio: 'ignore' });
      return false;
    } catch { return true; }
  });
}

export const 옛명세막힘글 = '공개본 build-manifest.json의 app.mjs 해시가 실제 공개본과 다르다(옛 manifest) — origin 판으로 manifest 포함 재공개 필요(--모두)';
/** 공개 명세가 해시를 적는 핵심 출력 파일(tools/prepare-path-app-public.mjs의 PATH_OUTPUT_FILES와 같다). */
export const 핵심출력파일 = Object.freeze(['app.mjs', 'index.html', 'styles.css']);
export const 공개본주소 = 'https://synk.im/path/app/';
const 출력막힘글 = (파일) => (파일 === 'app.mjs' ? 옛명세막힘글 : `공개본 build-manifest.json의 ${파일} 해시가 실제 공개본과 다르다(옛 manifest) — origin 판으로 manifest 포함 재공개 필요(--모두)`);
const 바이트로 = (v) => (typeof v === 'string' ? Buffer.from(v, 'utf8') : Buffer.from(v));
const 낱판인가 = (v) => typeof v === 'string' || Buffer.isBuffer(v) || v instanceof Uint8Array;

/** 명세에서 핵심 출력 파일마다 적힌 해시를 찾는다. outputFiles가 먼저고, 거기 없는 파일은 files(name 또는 file)에서 찾는다. */
export function 명세핵심해시(공개명세) {
  const 출력목록 = 공개명세 && Array.isArray(공개명세.outputFiles) ? 공개명세.outputFiles : [];
  const 파일목록 = 공개명세 && Array.isArray(공개명세.files) ? 공개명세.files : [];
  const 해시 = new Map();
  for (const 이름 of 핵심출력파일) {
    const 줄 = 출력목록.find((x) => x && x.file === 이름) || 파일목록.find((x) => x && (x.name === 이름 || x.file === 이름));
    if (줄 && 줄.sha256) 해시.set(이름, 줄.sha256);
  }
  return 해시;
}

/**
 * 공개 명세(build-manifest.json)가 실제 공개본과 같은 판인지 본다(2026-12-06 장애: 화면 셋만 올리고 명세를 빠뜨려
 * sourceFiles가 옛 커밋을 가리켰고, 그 옛 판을 되살려 화면 코드를 되돌리는 후보가 지어졌다).
 * 공개본: app.mjs 하나(Buffer · Uint8Array · UTF-8 글)면 app.mjs만 대조한다(옛 호출 호환).
 *   객체나 Map({ 'app.mjs', 'index.html', 'styles.css' })이면 명세에 적힌 핵심 출력 파일 전부를 바이트 SHA-256으로 대조한다(줄 끝만 다른 것은 같은 판).
 * 돌려줌: 낱판 { 맞음: true, 대조: 'app.mjs' } · 여럿 { 맞음: true, 대조: [파일…] }
 *   · { 맞음: false, 막힘: 글, 불일치파일, 명세해시, 공개해시 } · 명세에 핵심 출력 파일 해시가 하나도 없는 구판만 { 맞음: true, 명세출력미기재: true }.
 * 명세에 app.mjs 해시가 빠졌어도 index.html · styles.css 해시가 적혀 있으면 그 파일을 반드시 대조한다(2차 교차 검수 GA1).
 *   낱판(app.mjs 하나)만 받았는데 명세에 app.mjs 해시가 없으면 대조할 파일을 받지 못한 것이므로 막는다.
 */
export function 공개명세정합검사(공개명세, 공개본) {
  const 명세해시들 = 명세핵심해시(공개명세);
  if (명세해시들.size === 0) return { 맞음: true, 명세출력미기재: true };
  if (!명세해시들.has('app.mjs')) {
    return { 맞음: false, 막힘: `${옛명세막힘글} (명세에 app.mjs 해시가 빠졌다)`, 불일치파일: 'app.mjs', 명세해시: null, 공개해시: null };
  }
  const 낱판 = 공개본 == null || 낱판인가(공개본);
  const 받은 = 낱판 ? new Map([['app.mjs', 공개본]]) : 공개본 instanceof Map ? 공개본 : new Map(Object.entries(공개본));
  const 볼것 = 낱판 && 명세해시들.has('app.mjs') ? ['app.mjs'] : [...명세해시들.keys()];
  for (const 파일 of 볼것) {
    const 명세해시 = 명세해시들.get(파일), 값 = 받은.get(파일);
    if (값 == null) return { 맞음: false, 막힘: `${출력막힘글(파일)} (공개본 ${파일}을 받지 못했다)`, 불일치파일: 파일, 명세해시, 공개해시: null };
    if (!같은판(바이트로(값), 명세해시)) return { 맞음: false, 막힘: 출력막힘글(파일), 불일치파일: 파일, 명세해시, 공개해시: sha(바이트로(값)) };
  }
  return 낱판 && 볼것.length === 1 && 볼것[0] === 'app.mjs' ? { 맞음: true, 대조: 'app.mjs' } : { 맞음: true, 대조: 볼것 };
}

/** 받기 한 번의 시한(본문 수신까지). 넘으면 AbortSignal이 끊어 막힘으로 끝난다(2차 교차 검수 GA8). */
export const 기본시한ms = 30_000;
const 시한초과인가 = (e) => e && (e.name === 'AbortError' || e.name === 'TimeoutError');
const 기다림 = (ms) => new Promise((끝) => { setTimeout(끝, ms); });
/** 공개본은 파일 스무 개 남짓을 이어서 받는다. 잠깐 끊긴 하나 때문에 처음부터 다시 짓지 않도록 세 번까지 받아 본다. 없는 파일(404)은 다시 받아도 없다. */
async function 이어받기(주소, { 받기, 시한ms, 쉬기 = 기다림 }) {
  for (let 차례 = 1; ; 차례 += 1) {
    try {
      const r = await 받기(주소, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(시한ms) });
      if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { 없음: r.status === 404 });
      return Buffer.from(await r.arrayBuffer());
    } catch (e) { if (차례 >= 3 || e?.없음) throw e; await 쉬기(1000 * 차례); }
  }
}

/**
 * 공개본의 핵심 출력 파일을 받는다. 모든 파일(app.mjs 포함)을 원시 바이트(arrayBuffer)로 받는다 — app.mjs를 r.text()로 받으면
 * UTF-8 BOM이 떨어져 명세 해시와 다른 바이트를 재게 된다(2차 교차 검수 GA2). 시험이 공개본글을 주입한 경우만 app.mjs를 글로 받는다.
 * 받다 실패하면(HTTP 503 · 네트워크 · 시한 초과) 막힘.
 */
export async function 공개본파일받기(파일들, { fetch: 받기 = globalThis.fetch, 공개본글: 앱받기 = null, 지금 = Date.now(), 시한ms = 기본시한ms, 쉬기 } = {}) {
  const 결과 = new Map();
  for (const 파일 of 파일들) {
    try {
      결과.set(파일, 파일 === 'app.mjs' && 앱받기 ? await 앱받기({ fetch: 받기, 지금 }) : await 이어받기(`${공개본주소}${파일}?t=${지금}`, { 받기, 시한ms, 쉬기 }));
    } catch (e) {
      // 없는 파일(404)인지 함께 넘긴다. --모두는 이것으로 폴더째 지운 뒤를 안다.
      throw Object.assign(new 막힘(`공개본 ${파일}을 받지 못했다(${시한초과인가(e) ? '시간 초과' : e && e.message}) — 명세 대조 없이 짓지 않는다`), { 없음: Boolean(e?.없음) });
    }
  }
  return 결과;
}

/** 지금 열리는 명세. 바이트도 함께 준다(공개 커밋의 명세와 글자까지 견주는 데 쓴다). */
async function 공개명세받기({ fetch: 받기 = globalThis.fetch, 시한ms = 기본시한ms, 쉬기 } = {}) {
  let 명세, 바이트;
  try {
    바이트 = await 이어받기(`${공개명세주소}?t=${Date.now()}`, { 받기, 시한ms, 쉬기 });
    명세 = JSON.parse(바이트.toString('utf8'));
  } catch (e) { throw new 막힘(`공개본 명세를 못 받았다(${시한초과인가(e) ? '시간 초과' : e && e.message})`); }
  if (!Array.isArray(명세?.sourceFiles) || !명세.sourceFiles.length) throw new 막힘('공개본 명세에 sourceFiles가 없다');
  return { 명세, 바이트 };
}

/**
 * 명세의 files에 적힌 파일 전부를 지금 열리는 그대로 받아 명세와 견준다(핵심 셋은 이미 견준 것을 쓴다). 돌려줌: Map(이름 → 바이트), 명세 자신도 든다.
 * 명세만 되돌려 올린 공개처럼 명세가 그림이나 첫 쪽과 어긋난 판 위에 얹지 않으려고, 올릴 기준을 정하기 전에 전부 본다(2026-12-15).
 */
export async function 공개본모두받기({ 명세, 바이트 }, 받은 = new Map(), 덧 = {}) {
  const 적힌 = new Map((명세.files || []).map((x) => [x.name, x.sha256]));
  if (핵심출력파일.some((x) => !적힌.has(x))) throw new 막힘('공개본 명세에 파일 목록(files)이 없어 올릴 기준을 정할 수 없다 — origin 판으로 manifest 포함 재공개 필요(--모두)');
  const 모두 = new Map([...받은, ...await 공개본파일받기([...적힌.keys()].filter((x) => !받은.has(x)), 덧)]);
  for (const [이름, 해시] of 적힌) if (!같은판(바이트로(모두.get(이름)), 해시)) throw new 막힘(`지금 열리는 ${이름}이 공개본 명세와 다르다 — 다른 공개가 나가는 중이면 10분 뒤 다시 짓고, 그대로면 origin 판으로 manifest 포함 재공개 필요(--모두)`);
  return new Map([...[...적힌.keys()].map((이름) => [이름, 바이트로(모두.get(이름))]), ['build-manifest.json', 바이트]]);
}

const 공개가지 = 'refs/remotes/origin/main';
/** git이 파일 내용에 붙이는 이름(blob). 부분 사본에서 파일을 더 받지 않고 이름만 견준다. */
const blob이름 = (b) => createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
/** 공개 저장소 사본을 새로 받고, 그 사본에서 git을 부르는 함수를 준다. 다른 세션이 같은 사본에서 받는 중이면 잠깐 기다린다(tools/공개.js의 받아오기와 같다). */
async function 공개사본받기({ 사본, 시한ms, 쉬기 }) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1' };
  for (const k of Object.keys(env)) if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|NAMESPACE)$/i.test(k)) delete env[k];
  const 부르기 = (args) => spawnSync('git', [`--git-dir=${사본}`, ...args], { env, encoding: 'utf8', windowsHide: true, timeout: 시한ms });
  const 글 = (r) => String(r.error?.message || r.stderr || '').trim().slice(0, 300);
  for (let 차례 = 1; ; 차례 += 1) {
    const r = 부르기(['fetch', '-q', '--no-tags', '--filter=blob:none', 'origin', `+refs/heads/main:${공개가지}`]);
    if (r.status === 0) return 부르기;
    if (차례 < 4 && /lock|unable to update/i.test(글(r))) { await 쉬기(1500 * 차례); continue; }
    throw new 막힘(`공개 저장소의 새 판을 받지 못해 올릴 기준을 정할 수 없다(${글(r)}): ${사본}`);
  }
}

/**
 * 지을 때 본 공개본을 올린 커밋. 공개.js는 이 값을 --기준으로 받아, 그 뒤 공개본이 바뀌었으면 명세가 겹쳐 멈춘다.
 * 본 파일(명세와 명세에 적힌 파일 전부)이 path/app을 마지막으로 바꾼 커밋의 것과 글자까지 같아야 그 커밋을 본 것이다.
 * 하나라도 다르면 다른 공개가 나가는 중이거나(아직 옛 것이 열린다) 명세를 새로 적지 않은 공개라, 그 변경을 모른 채 덮게 되므로 주지 않는다.
 * blob 이름만 견주므로 부분 사본에서 파일을 더 받지 않는다. --모두는 화면 코드(app.mjs)만 주고, 폴더째 지운 뒤라 없으면 null을 준다(그 커밋에도 없어야 한다).
 */
/** git이 실패한 까닭 한 줄. */
const git글 = (r) => String(r.error?.message || r.stderr || '').trim().slice(0, 300);
/** 사본받기는 시험이 공개 저장소의 git을 흉내 낼 때만 준다. */
export async function 공개기준찾기(본파일들, { 사본 = 공개사본, 시한ms = 120_000, 쉬기 = (ms) => new Promise((끝) => { setTimeout(끝, ms); }), 사본받기 = 공개사본받기 } = {}) {
  const 부르기 = await 사본받기({ 사본, 시한ms, 쉬기 });
  // git이 기록이나 목록을 읽지 못하면 그 까닭으로 멈춘다. 빈 목록을 그대로 읽으면 폴더째 지운 뒤라고 믿게 된다(5차 교차 검수 GB6, 카본 B1).
  const 기록 = 부르기(['log', '-1', '--format=%H', 공개가지, '--', 'path/app']);
  if (기록.status !== 0) throw new 막힘(`공개 저장소에서 path/app의 기록을 읽지 못했다(${git글(기록)}): ${사본}`);
  const 커밋 = String(기록.stdout || '').trim();
  if (!/^[0-9a-f]{40}$/.test(커밋)) throw new 막힘(`공개 저장소에 path/app을 올린 커밋이 없다: ${사본}`);
  const 목록 = 부르기(['ls-tree', '-r', '-z', 커밋, '--', 'path/app/']);
  if (목록.status !== 0) throw new 막힘(`공개 저장소에서 ${커밋.slice(0, 8)}의 path/app 목록을 읽지 못했다(${git글(목록)}): ${사본}`);
  // 한 줄은 「<권한> blob <blob 이름>\t<경로>」이고 줄 사이는 NUL이다.
  const 올린 = new Map(String(목록.stdout || '').split('\0').filter(Boolean).map((줄) => [줄.slice(줄.indexOf('\t') + 1), 줄.split(/[ \t]/, 3)[2]]));
  // 값이 null인 파일은 그 커밋에도 없어야 한다(폴더째 지운 뒤 다시 짓는 --모두, 4차 교차 검수 GB8).
  const 다른 = [...본파일들].filter(([이름, 바이트]) => { const 올림 = 올린.get(`path/app/${이름}`); return 바이트 == null ? 올림 !== undefined : 올림 !== blob이름(바이트); }).map(([이름]) => 이름);
  if (다른.length) throw new 막힘(`지금 열리는 공개본이 마지막 공개 커밋(${커밋.slice(0, 8)})의 것과 다르다(${다른.join(' · ')}) — 다른 공개가 나가는 중이면 10분 뒤 다시 짓고, 그대로면 origin 판으로 manifest 포함 재공개 필요(--모두)`);
  return 커밋;
}

/**
 * 봉인 전 도구가 지은 앞 묶음의 명세를 믿어도 되는지. 공개 저장소의 path/app/build-manifest.json 기록에 글자 그대로(줄 끝만 다른 판도) 올라간 적이 있으면
 * 그때 공개한 그대로의 묶음이다. 원본 목록만 손으로 고친 명세는 기록에 없다(4차 교차 검수 GB4). 기록의 blob 이름만 견준다.
 */
export async function 공개했던명세인가(바이트, { 사본 = 공개사본, 시한ms = 120_000, 쉬기 = (ms) => new Promise((끝) => { setTimeout(끝, ms); }) } = {}) {
  const 부르기 = await 공개사본받기({ 사본, 시한ms, 쉬기 });
  const r = 부르기(['log', '--no-abbrev', '--raw', '--no-renames', '--format=', 공개가지, '--', 'path/app/build-manifest.json']);
  if (r.status !== 0) throw new 막힘(`공개 저장소에서 명세의 기록을 읽지 못했다(${String(r.error?.message || r.stderr || '').trim().slice(0, 300)}): ${사본}`);
  // 한 줄은 「:<옛 권한> <새 권한> <옛 blob> <새 blob> <종류>\t<경로>」다.
  const 올렸던 = new Set(String(r.stdout || '').split('\n').map((줄) => 줄.split(/\s+/)[3]).filter(Boolean));
  const b = Buffer.from(바이트);
  return [b, crlf(b, '\n'), crlf(b)].some((판) => 판 && 올렸던.has(blob이름(판)));
}

/** 겉 공개가 자료 회차의 잠금을 이 이름으로 쥐고 있는지. 올리기까지 끝낼 시간이 남아 있어야 한다. 처음은 앞에서 본 잠금이다(잡은 때가 다르면 그사이 풀렸던 것이다). */
async function 잠금확인(이름, 보기, 처음 = null) {
  let 잡힘;
  try { 잡힘 = (보기 || (await 원문대조()).잠금보기)(); } catch (e) { throw new 막힘(e.message); }
  if (!잡힘) throw new 막힘(`잠금이 없다 — 먼저 잡는다: node tools/path자료/원문대조.mjs 잠금 잡기 --이름 ${이름}`);
  if (잡힘.이름 !== 이름) throw new 막힘(`${잡힘.이름}이 잠금을 쥐고 있다 — 그 공개가 끝난 뒤 다시 한다`);
  if (잡힘.남음 < 3600_000) throw new 막힘('잠금이 한 시간도 남지 않았다 — 풀고 다시 잡은 뒤 짓는다');
  if (처음 && 잡힘.때 !== 처음.때) throw new 막힘('짓는 동안 잠금이 풀렸다가 다시 잡혔다 — 그사이 나간 공개를 못 봤을 수 있으니 다시 짓는다');
  return 잡힘;
}

/**
 * 되돌릴 앞 묶음에서 명세와 핵심 출력 파일을 읽는다. 명세가 그 묶음의 화면과 맞아야 명세의 원본 해시를 믿을 수 있다
 * (2026-12-06 장애처럼 옛 명세가 함께 든 묶음이면 엉뚱한 판이 되살아난다).
 */
async function 앞묶음읽기(폴더) {
  const 읽기 = async (이름) => {
    try { return await fs.readFile(path.join(폴더, 이름)); } catch { throw new 막힘(`되돌릴 앞 묶음에서 ${이름}을 못 읽었다: ${폴더}`); }
  };
  const 바이트 = await 읽기('build-manifest.json');
  let 명세;
  try { 명세 = JSON.parse(바이트.toString('utf8')); } catch (e) { throw new 막힘(`되돌릴 앞 묶음의 명세가 JSON이 아니다(${e.message})`); }
  if (!Array.isArray(명세?.sourceFiles) || !명세.sourceFiles.length) throw new 막힘('되돌릴 앞 묶음의 명세에 sourceFiles가 없다');
  // 원본 목록만 손으로 바꾼 명세는 핵심 출력이 그대로라 아래 대조를 지나 엉뚱한 원본을 되살린다. 봉인이 있으면 다시 센다(4차 교차 검수 GB4).
  // 봉인 전 도구가 지은 묶음(봉인 없음)은 짓기가 공개 저장소의 기록과 견준다.
  const 봉인됨 = Object.hasOwn(명세, 'seal');
  if (봉인됨 && 명세.seal !== 묶음명세.봉인(명세)) throw new 막힘('되돌릴 앞 묶음의 명세가 묶음 도구가 적은 그대로가 아니다(봉인이 맞지 않는다) — 공개했던 그대로의 묶음을 쓴다');
  const 해시들 = 명세핵심해시(명세);
  for (const 이름 of 핵심출력파일) {
    if (!해시들.has(이름)) throw new 막힘(`되돌릴 앞 묶음의 명세에 ${이름} 해시가 없다`);
    if (!같은판(await 읽기(이름), 해시들.get(이름))) throw new 막힘(`되돌릴 앞 묶음의 ${이름}이 그 명세와 다르다(옛 manifest) — 명세까지 함께 올린 판을 쓴다`);
  }
  return { 명세, 바이트, 봉인됨 };
}

async function 쓰기(뿌리, 파일, 바이트) {
  const p = path.join(뿌리, ...파일.split('/'));
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, 바이트);
}

export async function 차이글(뿌리, 공개판, 바뀐, 뺀 = [], 보기 = git) {
  const a = path.join(뿌리, '.tmp', '차이', '공개본'), b = path.join(뿌리, '.tmp', '차이', '새 판');
  for (const 폴더 of [a, b]) await fs.mkdir(폴더, { recursive: true }); // 새 원본만 있거나 빠진 것만 있어도 견준다
  for (const f of 바뀐) {
    if (공개판.has(f)) await 쓰기(a, f, 공개판.get(f));
    await 쓰기(b, f, await fs.readFile(path.join(뿌리, ...f.split('/'))));
  }
  for (const f of 뺀) await 쓰기(a, f, 공개판.get(f));
  try { return 보기(['diff', '--no-index', '--no-color', '--', a, b], { encoding: 'utf8' }); } catch (e) {
    // 끝 코드 1은 차이가 있다는 뜻이다. 그 밖은 git이 실패한 것이라 빈 차이 글로 검수 근거를 대신하지 않는다(4차 교차 검수 GB12).
    if (e.status === 1) return String(e.stdout || '');
    throw new 막힘(`원본차이를 쓰지 못했다(git diff 끝 코드 ${e.status ?? '없음'}: ${String(e.stderr || e.message || '').trim().slice(0, 300)})`);
  }
}

/**
 * 지은 출력 가운데 지금 공개본과 달라진 겉의 출력(이름 차례). 자료가 바꾸는 파일과, 글 파일의 ?v= 꼬리표와 줄 끝만 다른 것은 뺀다. 새로 생기거나 빠진 출력도 든다.
 * 본파일: 지금 열리는 파일(이름 → 바이트, 명세 포함), 새명세: 지은 묶음의 명세, 새폴더: 지은 묶음의 폴더.
 */
export function 출력차이(본파일, 새명세, 새폴더, 과정그림 = []) {
  const 새 = new Map((새명세.files || []).map((x) => [x.name, x.sha256]));
  // 과정 그림은 자료가 과정을 새로 열거나 닫을 때 함께 실리고 빠진다. 들고 나는 것은 자료의 출력이고, 같은 이름의 그림이 바뀐 것만 겉이다(4차 교차 검수 카본 B3).
  const 들고남 = new Set(과정그림);
  const 글로 = (b) => Buffer.from(b).toString('utf8').replace(/\r\n/g, '\n').replace(/\?v=[0-9a-f]+/g, '?v=');
  const 다름 = [];
  for (const [이름, 해시] of 새) {
    if (자료출력.has(이름)) continue;
    const 옛 = 본파일.get(이름);
    if (!옛) { if (!들고남.has(이름)) 다름.push(이름); continue; }
    if (같은판(바이트로(옛), 해시)) continue;
    if (/\.(?:html|css|mjs|js|json|svg|txt)$/i.test(이름) && 글로(옛) === 글로(readFileSync(path.join(새폴더, ...이름.split('/'))))) continue;
    다름.push(이름);
  }
  for (const 이름 of 본파일.keys()) if (!새.has(이름) && !자료출력.has(이름) && !들고남.has(이름)) 다름.push(이름);
  return 다름.sort();
}

/** 막히거나 실패해도 짓던 것을 남기지 않는다. 다른 프로그램이 물고 있어 못 지우면 어디에 남았는지 알리되, 앞의 막힘과 오류는 가리지 않는다. 못 지웠으면 그 자리를 준다. */
async function 치우고알리기(자리, 치우기, 알리기) {
  try { await 치우기(자리); return null; } catch (e) { 알리기(`짓던 폴더를 지우지 못했다(${e.message}). 올리는 데는 상관없고 나중에 지운다: ${자리}`); return 자리; }
}
const 묶음도구 = async () => (await 이도구.싣기()).묶음;
/** 지은 묶음을 끝 출력 자리에 내놓는다. 옆자리에 다 옮긴 뒤 이름을 바꾸므로, 옮기다 끊겨도 반쯤 찬 출력이 남아 다시 짓기를 막지 않는다(5차 교차 검수 GB9). */
async function 내놓기(지은, 끝출력, 복사) {
  const 옆 = `${끝출력}.${process.pid}.쓰는중`;
  try {
    await 복사(지은, 옆);
    await fs.rename(옆, 끝출력);
  } catch (e) { await fs.rm(옆, { recursive: true, force: true, maxRetries: 3 }).catch(() => {}); throw e; }
}
const 그대로복사 = (지은, 자리) => fs.cp(지은, 자리, { recursive: true, errorOnExist: true, force: false });
const 올리는법 = (기준) => `올릴 때 공개.js에 --기준 ${기준} --줄끝도를 그대로 준다(새로 받은 커밋을 주면 그사이 올라온 것을 덮는다)`;

/**
 * 화면과 자료를 모두 저장소의 판으로 짓는다(머리 설명 「모두」). 지금 공개본에서는 화면 코드(뒷걸음 검사)와 마지막 공개 커밋만 본다.
 * 받은 화면 코드가 그 커밋의 것인지 기준찾기가 글자까지 견준다. 받은 직후 다른 공개가 올라오면 그 공개를 바탕으로 적어 덮게 되기 때문이다(4차 교차 검수 GB3).
 * 폴더째 지운 뒤라 화면 코드가 없으면(404) 그 커밋에도 없어야 하고, 견줄 앞 화면이 없으니 뒷걸음 검사 없이 지운 커밋 위에 짓는다(4차 GB8).
 */
async function 모두짓기({ 끝출력, 설정, 잠금, 잠금보기, 받을것, 기준찾기, 묶기, 저장소대조, 치우기, 알리기, 복사 }) {
  const 쥔잠금 = await 잠금확인(잠금, 잠금보기);
  let 공개앱 = null;
  try { 공개앱 = 바이트로((await 공개본파일받기(['app.mjs'], 받을것)).get('app.mjs')); } catch (e) { if (!e.없음) throw e; }
  const 기준 = await 기준찾기(new Map([['app.mjs', 공개앱]]));
  if (!공개앱) 알리기('지금 공개본에 화면 코드가 없다(폴더째 지운 뒤). 지운 공개 위에서 뒷걸음 검사 없이 짓는다');
  const 공개앱글 = 공개앱 && new TextDecoder('utf-8').decode(공개앱);
  const 임시 = path.join(저장소, '.tmp', `공개판모두-${process.pid}-${Date.now()}`);
  let 답 = null;
  try {
    let 결과;
    try { 결과 = await 묶기({ out: 임시, config: JSON.parse(await fs.readFile(설정, 'utf8')), publicApp: 공개앱글, builtOn: 기준 }); } catch (e) { throw new 막힘(`짓기 실패: ${e.message}`); }
    // 묶음 도구도 저장소의 판이어야 한다. 홈 자료를 짓는 함수처럼 원본 목록에 들지 않는 도구가 미공개 판이면 그 출력이 저장소 판으로 나간다(4차 교차 검수 GB2 · 카본 A1).
    // 원본은 묶음이 읽은 해시로 견준다. 작업본의 파일이 아직 그 바이트면 바이트도 넘겨, 줄 끝이 섞인 원본도 같은 판으로 본다(5차 교차 검수 GB7).
    const 원본판 = 결과.manifest.sourceFiles.map(({ file, sha256 }) => {
      let 바이트 = null;
      try { 바이트 = readFileSync(path.join(저장소, ...file.split('/'))); } catch { /* 없으면 해시로 견준다 */ }
      return 바이트 && sha(바이트) === sha256 ? { file, sha256, 바이트 } : { file, sha256 };
    });
    let 다른;
    try { 다른 = 저장소대조([...도구판(), ...원본판]); } catch (e) { throw new 막힘(`origin/master를 받지 못해 저장소의 판인지 확인할 수 없다(${String(e.message).split('\n')[0]})`); }
    if (다른.length) throw new 막힘(`이 작업본의 원본이나 묶음 도구가 origin/master의 것과 다르다. 고친 것은 커밋해 올리고 node tools/바로올리기.js 따라가기 --실행으로 맞춘 뒤 짓는다: ${다른.slice(0, 5).join(' · ')}${다른.length > 5 ? ` 외 ${다른.length - 5}개` : ''}`);
    await 잠금확인(잠금, 잠금보기, 쥔잠금);
    await 내놓기(임시, 끝출력, 복사);
    알리기(올리는법(기준));
    답 = { 출력: 끝출력, 자료: '저장소', 화면: '저장소', 기준, 뒷걸음: 결과.manifest.regression };
    return 답;
  } finally {
    const 남은폴더 = await 치우고알리기(임시, 치우기, 알리기);
    if (답 && 남은폴더) 답.남은폴더 = 남은폴더;
  }
}

export async function 짓기({ 출력, 설정, 얹기 = new Map(), 빼기 = new Set(), 되돌리기 = null, 자료그대로 = false, 모두 = false, 잠금 = null, 명세 = null, 공개본앱 = null, 공개본파일들 = null, fetch: 받기 = globalThis.fetch, 공개본글: 앱받기 = null, 시한ms = 기본시한ms, 쉬기 = 기다림, 찾기 = 공개판찾기, 뒤처짐 = 뒤처진자료, 그림읽기 = (f) => fs.readFile(path.join(저장소, ...f.split('/'))).catch(() => null), 저장소대조 = 저장소와다른, 묶기 = async (o) => (await 묶음도구()).preparePathAppPublic(o), 기준찾기 = 공개기준찾기, 명세공개확인 = 공개했던명세인가, 잠금보기 = null, 보관 = null, 치우기 = (자리) => fs.rm(자리, { recursive: true, force: true, maxRetries: 3 }), 알리기 = () => {}, 복사 = 그대로복사, 작업머리읽기 = () => git(['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), 차이쓰기 = (자리, 글) => fs.writeFile(자리, 글, { flag: 'wx' }), 홈자료바꿈 = null }) {
  const 끝출력 = path.resolve(출력);
  try { await fs.access(끝출력); throw new Error(`출력 폴더가 이미 있다: ${끝출력}`); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  // 묶음 도구를 먼저 불러 둔다. 견주는 도구와 짓는 도구가 같은 바이트다(5차 교차 검수 GB2).
  await 이도구.싣기();
  if (모두) return 모두짓기({ 끝출력, 설정, 잠금, 잠금보기, 받을것: { fetch: 받기, 공개본글: 앱받기, 시한ms, 쉬기 }, 기준찾기, 묶기, 저장소대조, 치우기, 알리기, 복사 });
  if (자료그대로 && 되돌리기) throw new 막힘('--자료그대로와 --되돌리기는 함께 주지 않는다(되돌리기도 자료는 지금 공개본의 판으로 둔다)');
  const 패치 = `${끝출력}.원본차이.patch`;
  // 같은 이름의 원본차이 글이 이미 있으면 덮지도 지우지도 않는다. 다른 묶음의 검수 근거일 수 있다(5차 교차 검수 GB8).
  try { await fs.access(패치); throw new Error(`원본차이 파일이 이미 있다(다른 출력 이름을 준다): ${패치}`); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  // 겉만 바꾸는 공개(자료그대로 · 되돌리기)는 자료 넷을 지금 공개본의 판으로 둔다. 되돌리기면 화면 원본의 기준만 앞 묶음의 명세로 바꾼다.
  const 자료유지 = 자료그대로 || Boolean(되돌리기), 얹는자리 = new Set([...얹기.keys()].map(한자리)), 겹침 = 자료파일.filter((f) => 얹는자리.has(한자리(f)));
  // 자료 넷이 아닌 것을 얹으면 화면이 바뀐다. 작업본의 자료가 함께 나가지 않도록 자료를 지금 공개본의 판으로 두는 공개에서만 받는다.
  const 얹은겉 = [...얹기.keys()].filter((f) => !자료파일.some((x) => 한자리(x) === 한자리(f)));
  if (!자료유지 && 얹은겉.length) throw new 막힘(`화면 원본을 얹는 공개는 --자료그대로를 함께 준다(자료는 지금 공개본의 것을 그대로 쓴다): ${얹은겉.join(' · ')}`);
  if (자료유지 && 겹침.length) throw new 막힘(`겉만 바꾸는 공개에는 자료를 얹지 않는다(지금 공개본의 자료를 그대로 쓴다. 새 자료는 자료 회차가 올린다): ${겹침.join(' · ')}`);
  if (빼기.size && (!자료그대로 || 되돌리기)) throw new 막힘('원본을 빼는 것은 새 겉을 올릴 때(--자료그대로)만이다');
  const 못뺌 = 자료파일.filter((f) => 빼기.has(f));
  if (못뺌.length) throw new 막힘(`자료는 뺄 수 없다: ${못뺌.join(' · ')}`);
  const 쥔잠금 = 잠금 ? await 잠금확인(잠금, 잠금보기) : null;
  const 앞묶음 = 되돌리기 ? await 앞묶음읽기(path.resolve(되돌리기)) : null, 앞명세 = 앞묶음?.명세 ?? null;
  if (앞묶음 && !앞묶음.봉인됨 && !(await 명세공개확인(앞묶음.바이트))) throw new 막힘('되돌릴 앞 묶음의 명세에 봉인이 없고(봉인 전 도구로 지었다) 공개 저장소에 그대로 올라간 적도 없다 — 공개했던 그대로의 묶음을 쓴다');
  const 받은명세 = 명세 ? { 명세, 바이트: Buffer.from(JSON.stringify(명세, null, 2) + '\n') } : await 공개명세받기({ fetch: 받기, 시한ms, 쉬기 });
  const 지금명세 = 받은명세.명세, 공개 = 앞명세 || 지금명세;
  // Windows에서는 대소문자가 다른 이름도 같은 파일에 쓰이지만 묶음에는 원래 이름으로 실린다. 다른 이름으로 준 것은 여기서 바른 이름을 알린다.
  const 바른이름 = new Map([...자료파일, ...지금명세.sourceFiles.map((x) => x.file), ...공개.sourceFiles.map((x) => x.file)].map((f) => [한자리(f), f]));
  for (const f of [...얹기.keys(), ...빼기]) { const 바른 = 바른이름.get(한자리(f)); if (바른 && 바른 !== f) throw new 막힘(`원본 이름은 대소문자까지 그대로 준다: ${f} → ${바른}`); }
  // 명세에 아직 없는 새 원본도 작업본에 있는 그 이름 그대로 준다(4차 교차 검수 카본 B2).
  for (const f of 얹기.keys()) { const 있는 = 작업본이름(f); if (있는 && 있는 !== f) throw new 막힘(`원본 이름은 대소문자까지 그대로 준다: ${f} → ${있는}`); }
  // 자료 회차는 실을 바이트를 읽기 전에 작업본의 커밋을 본다. 뒤처짐은 그 커밋으로 판다(6차 교차 검수 GA1).
  let 작업머리 = null;
  if (!자료유지) { try { 작업머리 = 작업머리읽기(); } catch (e) { throw new 막힘(`작업본의 HEAD를 읽지 못했다(${String(e?.message).split('\n')[0]})`); } }
  // 실을 파일은 여기서 한 번만 읽는다. 뒤처짐과 도구 대조가 본 바이트를 그대로 싣는다(5차 교차 검수 GB1). 겉만 바꾸는 공개의 자료 넷은 지금 공개본의 판이라 읽지 않는다.
  const 읽은 = new Map();
  for (const f of new Set([...(자료유지 ? [] : 자료파일), ...얹기.keys()])) {
    const 로컬 = 얹기.get(f) || path.join(저장소, ...f.split('/'));
    try { 읽은.set(f, await fs.readFile(로컬)); } catch { throw new 막힘(`얹을 파일을 못 읽었다: ${f} ← ${로컬}`); }
  }
  // 0. 명세가 실제 공개본과 같은 판인지 먼저 본다. 명세에 적힌 핵심 출력 파일(app.mjs · index.html · styles.css)을 모두 받아 대조하고,
  //    공개본 app.mjs는 원시 바이트로 한 번만 받아 명세 대조에는 바이트 그대로, 뒷걸음 검사(publicApp)에는 UTF-8로 디코드해 쓴다.
  //    시험이 공개본앱만 주면 옛 호출처럼 app.mjs만 대조한다.
  let 공개본;
  if (공개본파일들) 공개본 = 공개본파일들 instanceof Map ? 공개본파일들 : new Map(Object.entries(공개본파일들));
  else if (공개본앱 != null) 공개본 = 공개본앱;
  else {
    const 볼파일 = [...명세핵심해시(지금명세).keys()];
    공개본 = await 공개본파일받기(볼파일.includes('app.mjs') ? 볼파일 : ['app.mjs', ...볼파일], { fetch: 받기, 공개본글: 앱받기, 시한ms, 쉬기 });
  }
  const 앱값 = 공개본 instanceof Map ? 공개본.get('app.mjs') : 공개본;
  // TextDecoder는 r.text()처럼 UTF-8 BOM을 떼고 디코드한다(뒷걸음 검사는 예전과 같은 글을 본다).
  const 공개앱글 = 앱값 == null || typeof 앱값 === 'string' ? 앱값 : new TextDecoder('utf-8').decode(앱값);
  const 정합 = 공개명세정합검사(지금명세, 공개본);
  if (!정합.맞음) throw new 막힘(정합.막힘);
  if (정합.명세출력미기재) throw new 막힘('지금 공개본의 명세에 화면 해시가 없어 그 명세가 적은 원본을 믿을 수 없다 — origin 판으로 manifest 포함 재공개 필요(--모두)');
  // 올릴 기준: 지금 본 공개본을 올린 커밋. 잠금 없이 짓는 겉 공개는 검수용이라 기준을 주지 않는다.
  const 검수용 = 자료유지 && !잠금;
  // 올릴 겉은 다음 자료 회차가 쓸 도구(origin/master)로 지어도 같은 묶음이 나와야 한다. 도구가 다르면 그 회차가 새 겉이 부르는 그림을 승인 목록에서 못 찾아 선다.
  // 얹은 원본이 다른 것은 알리기만 한다(머리 설명 「도구가 같음」). 도구와 얹은 원본을 한 번에 견준다.
  if (자료유지 && !검수용) {
    const 도구 = 도구판();
    const 얹은 = [...얹기.keys()].map((file) => ({ file, sha256: sha(읽은.get(file)), 바이트: 읽은.get(file) }));
    let 다른;
    try { 다른 = new Set(저장소대조([...도구, ...얹은])); } catch (e) { throw new 막힘(`origin/master를 받지 못해 묶음 도구가 저장소의 판인지 확인할 수 없다(${String(e.message).split('\n')[0]})`); }
    const 다른도구 = 도구파일.filter((f) => 다른.has(f)), 안올린 = 얹은.map((x) => x.file).filter((f) => 다른.has(f));
    if (다른도구.length) throw new 막힘(`묶음 도구가 origin/master의 것과 다르다. 다음 자료 회차는 origin 판 도구로 지으니, 도구를 먼저 커밋해 올리고 node tools/바로올리기.js 따라가기 --실행으로 맞춘 뒤 짓는다: ${다른도구.join(' · ')}`);
    if (안올린.length) 알리기(`얹은 원본이 origin/master의 것과 다르다. 다음 회차는 이 PC의 공개원본 보관에서 되살린다. 올릴 판이면 커밋해 올린다: ${안올린.join(' · ')}`);
  }
  const 본파일 = 검수용 ? null : await 공개본모두받기(받은명세, 공개본 instanceof Map ? 공개본 : new Map([['app.mjs', 공개본]]), { fetch: 받기, 시한ms, 쉬기 });
  const 기준 = 본파일 ? await 기준찾기(본파일) : null;
  const 지금해시 = (f) => 지금명세.sourceFiles.find((x) => x.file === f)?.sha256;
  // 자료 회차는 저장소의 최신 자료에서 이어진 작업본에서만 짓는다. 지금 공개본의 자료가 옛 기록에 있다는 것만으로는 모자라다(마감을 고쳤다가 되돌린 뒤라면 그사이 값에서 멈춘 작업본에도 있다).
  if (!자료유지) {
    // 뒤처짐은 2에서 실을 바로 그 바이트를 본다. =로 준 자료는 그 파일이다(4차 교차 검수 GB1, 5차 GB1).
    const 얹은 = new Map([...얹기].filter(([f, 로컬]) => 로컬 && 자료파일.includes(f)));
    let 뒤처진;
    try { 뒤처진 = 뒤처짐(자료파일, { 얹은, 읽기: (f) => 읽은.get(f), 작업머리 }); } catch (e) { if (e?.받지못함) throw new 막힘(e.message); throw e; }
    const 준것 = 뒤처진.filter((f) => 얹은.has(f));
    if (준것.length) throw new 막힘(`=로 준 자료가 저장소의 최신과 다르다. 어느 판에서 고친 것인지 알 수 없어 그사이 바로잡은 값을 되돌릴 수 있다 — 자료는 작업본에서 고치고 =없이 얹는다: ${준것.join(' · ')}`);
    if (뒤처진.length) throw new 막힘(`이 작업본의 자료가 저장소보다 뒤처졌다. 다른 회차가 그사이 바로잡은 값을 되돌리게 된다 — node tools/바로올리기.js 따라가기 --실행으로 맞추고, 내가 고친 값을 그 위에서 다시 확인한 뒤 짓는다: ${뒤처진.join(' · ')}`);
    const 모르는 = 자료파일.filter((f) => 지금해시(f) && !찾기(f, 지금해시(f), { 보관: null }));
    if (모르는.length) 알리기(`지금 공개본의 자료가 저장소 기록에 글자 그대로 없다(다른 변경과 합쳐 올라갔거나 커밋하지 않고 공개한 것이다). 원본차이에서 바로잡은 값이 되돌아가지 않는지 본다: ${모르는.join(' · ')}`);
  }
  const 뿌리 = await fs.mkdtemp(path.join(path.dirname(끝출력), `.공개판원본-${path.basename(끝출력)}-`));
  let 답 = null;
  try {
    const 허용 = new Set([...자료파일, ...얹기.keys()]);
    const 공개판 = new Map(), 보관폴더 = 보관 || await 보관자리();
    // 1. 공개 판 원본을 되살린다.
    for (const { file, sha256 } of 공개.sourceFiles) {
      // 겉만 바꾸는 공개의 자료 넷은 2에서 지금 공개본의 판으로 쓴다. 되돌리기가 앞 묶음의 옛 자료까지 찾다 멈추지 않게 건너뛴다(4차 교차 검수 GB9).
      if (자료유지 && 자료파일.includes(file)) continue;
      const 찾음 = 찾기(file, sha256, { 보관: 보관폴더 });
      if (!찾음) throw new 막힘(`공개 판 원본을 git 기록에서 못 찾았다: ${file}`);
      공개판.set(file, 찾음.바이트);
      // 빼기로 밝힌 원본은 되살린 자리에 두지 않는다. 새 겉이 아직 쓰면 짓기가 멈춘다.
      if (!빼기.has(file)) await 쓰기(뿌리, file, 찾음.바이트);
    }
    // 2. 얹을 파일은 작업본(또는 준 파일) 판으로 덮는다. 자료 넷은 자료 회차면 작업본 판, 겉만 바꾸는 공개면 지금 공개본의 명세가 적은 판이다.
    for (const f of 허용) {
      let b;
      if (자료유지 && 자료파일.includes(f)) {
        const 해시 = 지금해시(f);
        b = 해시 && 찾기(f, 해시, { 보관: 보관폴더 })?.바이트;
        if (!b) throw new 막힘(`지금 공개본이 쓰는 자료를 ${해시 ? 'git 기록에서' : '그 명세에서'} 못 찾았다: ${f}`);
      } else b = 읽은.get(f);
      await 쓰기(뿌리, f, b);
    }
    알리기(`${앞명세 ? '앞 묶음의' : '공개 판'} 원본 ${공개판.size}개를 되살리고 ${자료유지 ? `자료 ${자료파일.length}개는 지금 공개본 판으로 두고 ${얹기.size}개를` : `${허용.size}개를`} 얹었다`);
    // 3. 과정 그림은 자료가 이름을 댄 것만 실린다. 되살린 판에 없는 것을 자료가 부를 수 있으니(쉬었다 다시 공개하는 과정, 그 그림이 없던 앞 판으로 물리는 겉)
    //    자료를 가져온 쪽의 그림을 곁에 둔다. 부르지 않으면 실리지 않는다.
    const { COURSE_IMAGES } = await 묶음도구();
    const 과정그림 = COURSE_IMAGES.map((이름) => `experiences/path-app/${이름}`);
    // --얹기로 준 그림은 2에서 쓴 것을 싣는다(4차 교차 검수 GB10).
    for (const f of 과정그림.filter((x) => !공개판.has(x) && !얹는자리.has(한자리(x)))) {
      const b = 자료유지 ? 지금해시(f) && 찾기(f, 지금해시(f), { 보관: 보관폴더 })?.바이트 : await 그림읽기(f);
      if (b) { await 쓰기(뿌리, f, b); 허용.add(f); }
    }
    // 4. 짓는다. prepare는 root 안 .tmp에만 쓰므로 거기 지은 뒤 옮긴다.
    const 임시 = path.join(뿌리, '.tmp', '후보');
    let 결과;
    try {
      결과 = await 묶기({ out: 임시, config: JSON.parse(await fs.readFile(설정, 'utf8')), root: 뿌리, publicApp: 공개앱글, restored: true, publishedPage: !얹는자리.has(첫쪽), builtOn: 기준 });
    } catch (e) { throw new 막힘(`짓기 실패${빼기.size ? '(빼기로 준 원본을 새 겉이 아직 쓰는지 본다)' : ''}: ${e.message}`); }
    const 실린 = new Set(결과.manifest.sourceFiles.map((x) => x.file));
    const 안실린 = [...얹기.keys()].filter((f) => !실린.has(f));
    if (안실린.length) throw new 막힘(`얹은 원본이 묶음에 실리지 않았다(아무도 부르지 않거나 승인 목록에 없는 그림이다): ${안실린.join(' · ')}`);
    // 과정 그림은 자료가 이름을 댄 것만 실리므로, 화면 코드가 그대로거나 앞 판일 때 빠진 것은 자료가 더는 쓰지 않는 것이다. 새 겉에서 빠지는 것은 --빼기로 밝힌 것만 받는다.
    const 뺄 = 자료그대로 && !되돌리기 ? 빼기 : new Set(공개.sourceFiles.map((x) => x.file).filter((f) => 과정그림.includes(f) && !실린.has(f)));
    const 비교 = 원본비교(공개.sourceFiles, 결과.manifest.sourceFiles, 허용, 뺄);
    if (비교.막힘.length) throw new 막힘(비교.막힘.join('\n'));
    // 겉만 바꾸는 공개의 마지막 잣대: 어느 길로 들어왔든 지은 묶음의 자료 넷은 지금 공개본의 명세와 해시까지 같아야 한다.
    if (자료유지) {
      const 해시 = (목록, f) => 목록.find((x) => x.file === f)?.sha256, 다른 = 자료파일.filter((f) => !해시(결과.manifest.sourceFiles, f) || 해시(결과.manifest.sourceFiles, f) !== 해시(지금명세.sourceFiles, f));
      if (다른.length) throw new 막힘(`지은 묶음의 자료가 지금 공개본과 다르다: ${다른.join(' · ')}`);
    }
    // 겉 공개의 홈 자료(home-feed.json)는 그대로인 자료에서 지은 출력이다. 지금 공개본과 다르면 홈 자료를 짓는 도구가 바뀐 것이라 짓되 적고 알리고,
    // 도구까지 같은데 다르면 어디선가 어긋난 것이라 막는다(5차 교차 검수 GB5).
    let 바뀐홈자료 = false;
    if (자료유지 && 본파일) {
      const 홈 = 'home-feed.json', 지은홈 = await fs.readFile(path.join(임시, 홈)).catch(() => null), 본홈 = 본파일.get(홈);
      if (!지은홈 || !본홈 || !줄끝없이(지은홈).equals(줄끝없이(본홈))) {
        const 앞도구 = 지금명세.builder, 새도구 = 결과.manifest.builder;
        const 같은도구 = Boolean(앞도구?.sha256 && 앞도구.sha256 === 새도구?.sha256 && 앞도구.homeFeed?.sha256 && 앞도구.homeFeed.sha256 === 새도구?.homeFeed?.sha256);
        if (같은도구) throw new 막힘(`같은 도구로 같은 자료를 지었는데 홈 자료(${홈})가 지금 공개본과 다르다 — 홈 자료만 따로 올린 공개가 있었는지 보고, 그대로면 origin 판으로 manifest 포함 재공개 필요(--모두)`);
        // 이미 공개한 홈 자료를 바꾸는 것은 도구가 바뀐 때라도 까닭을 밝힐 때만 짓는다. 짓는 법이 잘못 바뀌어 과정이 빠져도 알림만 내고 나가지 않게 한다(6차 교차 검수 GA7).
        if (본홈 && !홈자료바꿈) throw new 막힘(`겉 공개가 이미 공개한 홈 자료(${홈})를 바꾼다(홈 자료를 짓는 도구가 지금 공개본을 지은 도구와 다르다) — 짓는 법을 일부러 바꾼 것이면 바뀐 홈 자료를 확인하고 --홈자료바꿈 "<까닭>"을 주어 다시 짓는다`);
        바뀐홈자료 = true;
        알리기(`겉 공개가 홈 자료(${홈})도 바꾼다(${본홈 ? '홈 자료를 짓는 도구가 지금 공개본을 지은 도구와 다르다' : '지금 공개본에는 홈 자료가 없다'}). 자료는 그대로이니 검수에서 홈 자료가 어떻게 바뀌는지 따로 본다`);
      }
    }
    // 자료 회차는 겉을 바꾸지 않는다. 자료가 바꾸는 출력과 ?v= 꼬리표, 과정 그림이 들고 나는 것 말고 달라진 출력은 도구가 바뀐 것이다.
    // 원본차이에는 자료만 보여 검수가 그 변화를 못 보므로 막는다(5차 교차 검수 GB4). 새 도구의 겉은 겉 공개로 먼저 올린다.
    const 바뀐출력 = 자료유지 || !본파일 ? [] : 출력차이(본파일, 결과.manifest, 임시, COURSE_IMAGES);
    if (바뀐출력.length) throw new 막힘(`자료 회차가 겉의 출력도 바꾼다(묶음 도구가 지금 공개본을 지은 도구와 다르다). 원본차이에는 자료만 보여 검수가 이 변화를 못 본다 — 잠금을 잡고 새 도구로 지은 겉을 겉 공개(--자료그대로 --잠금)로 먼저 올린 뒤 자료 회차를 다시 한다: ${바뀐출력.join(' · ')}`);
    // 검수가 읽을 차이는 언제나 지금 공개본과의 차이다. 되돌리기는 앞 묶음에서 되살렸으므로 지금 공개본의 원본을 따로 찾아 견준다.
    const 차이 = 앞명세 ? 원본비교(지금명세.sourceFiles, 결과.manifest.sourceFiles, 허용) : 비교, 지금판 = 앞명세 ? new Map() : 공개판;
    if (앞명세) for (const { file, sha256 } of 지금명세.sourceFiles) {
      if (!차이.바뀜.includes(file) && !차이.빠짐.includes(file)) continue;
      const 찾음 = 찾기(file, sha256, { 보관: 보관폴더 });
      if (!찾음) throw new 막힘(`지금 공개본의 원본을 git 기록에서 못 찾았다: ${file}`);
      지금판.set(file, 찾음.바이트);
    }
    // 이 묶음의 원본을 해시로 둔다(공개한 뒤 다음 회차가 되살린다). 있는 것이 그 해시의 바이트면 그대로 두고, 쓰다 끊긴 것이면 새로 쓴다. 다 쓴 뒤에 이름을 바꿔 반만 쓴 것을 남기지 않는다.
    await fs.mkdir(보관폴더, { recursive: true });
    for (const { file, sha256 } of 결과.manifest.sourceFiles) {
      const 자리 = path.join(보관폴더, sha256);
      const 있던 = await fs.readFile(자리).catch(() => null);
      if (있던 && sha(있던) === sha256) continue;
      const 쓰는중 = `${자리}.${process.pid}.쓰는중`;
      await fs.copyFile(path.join(뿌리, ...file.split('/')), 쓰는중);
      await fs.rename(쓰는중, 자리);
    }
    // 처음에 없던 것을 본 자리에 새로 쓴다(wx). 그사이 누가 같은 이름으로 썼으면 덮지 않고 멈춘다(5차 교차 검수 GB8).
    // 쓰다 끊기면(자리가 모자람 따위) 반만 쓴 차이 글을 치워 같은 이름으로 다시 지을 수 있게 한다. 남이 먼저 쓴 것(EEXIST)은 그대로 둔다(6차 교차 검수 GA5).
    const 차이글자 = await 차이글(뿌리, 지금판, [...차이.바뀜, ...차이.새것], 차이.빠짐);
    try { await 차이쓰기(패치, 차이글자); } catch (e) { if (e?.code !== 'EEXIST') await fs.rm(패치, { force: true }).catch(() => {}); throw e; }
    // 출력은 보관과 차이 글을 다 쓴 뒤 맨 끝에 내놓는다. 사이에 끊겨 기준(builtOn)이 든 폴더만 남으면 그 폴더를 올린 다음 회차가 원본을 되살리지 못한다.
    // 짓는 동안 잠금이 풀리거나 넘어갔으면 출력을 내놓지 않고, 이 짓기가 쓴 차이 글도 치운다.
    try {
      if (잠금) await 잠금확인(잠금, 잠금보기, 쥔잠금);
      await 내놓기(임시, 끝출력, 복사);
    } catch (e) { await fs.rm(패치, { force: true }).catch(() => {}); throw e; }
    알리기(검수용 ? '검수용 묶음이다(잠금 없이 지었다). 올릴 때는 자료 회차의 잠금을 잡고 --잠금 <이름>으로 다시 짓는다'
      : 올리는법(기준));
    답 = { 출력: 끝출력, ...(앞명세 ? { 되돌리기: path.resolve(되돌리기) } : {}), 자료: 자료유지 ? '지금 공개본' : '작업본', 기준, ...(검수용 ? { 검수용 } : {}), ...(자료유지 ? {} : { 바뀐출력 }), ...(바뀐홈자료 ? { 바뀐홈자료, ...(홈자료바꿈 ? { 홈자료바꿈 } : {}) } : {}), 공개원본: 공개판.size, 바뀐원본: 차이.바뀜, 새원본: 차이.새것, ...(차이.빠짐.length ? { 뺀원본: 차이.빠짐 } : {}), 원본차이: 패치, 뒷걸음: 결과.manifest.regression,
      명세대조: { 대조: 정합.대조 } };
    return 답;
  } finally {
    const 남은폴더 = await 치우고알리기(뿌리, 치우기, 알리기);
    if (답 && 남은폴더) 답.남은폴더 = 남은폴더;
  }
}

/** 덧: 시험이 명세 · 공개본앱 · 공개본파일들 · fetch · 공개본글 · 시한ms · 찾기 · 쉬기 · 뒤처짐 · 그림읽기 · 저장소대조 · 묶기 · 기준찾기 · 잠금보기 · 명세공개확인 · 보관 · 치우기 · 복사를 주입할 때만 쓴다. */
export async function main(argv, 덧 = {}) {
  let o;
  try { o = 인자읽기(argv); } catch (e) { console.error(e.message); return 2; }
  try {
    const r = await 짓기({ ...o, 알리기: (m) => console.error(`… ${m}`), ...덧 });
    console.log(JSON.stringify(r, null, 2));
    return 0;
  } catch (e) {
    if (e instanceof 막힘) { console.error(`막힘 · ${e.message}`); return 3; }
    console.error(e.stack || e.message);
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; });
}
