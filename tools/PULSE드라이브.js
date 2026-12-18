#!/usr/bin/env node
'use strict';
/**
 * PULSE 1차안 드라이브 가져오기(12-18 설계 docs/마케팅/PULSE_의뢰흐름_20261104/룩보드_가편집_드라이브_설계_20261218.md 6절).
 *
 *   node tools/PULSE드라이브.js 폴더 <번호>                 드라이브에 <번호>/룩보드 · 가편집 · 자료 폴더와 「넣는 법.txt」를 만든다
 *   node tools/PULSE드라이브.js 가져오기 [<번호>] [--실행]    넣은 파일을 작업실 자료로 올리고 1차안 꾸러미에 더한다(기본은 무엇을 할지 보이기만)
 *
 * 작업자가 이 PC의 구글 드라이브 데스크톱 폴더(`내 드라이브/SYNK PULSE 1차안/<번호>/…`)에 파일을 넣으면 이 도구가 읽어 회사 서버 작업실로 올린다.
 * 드라이브 공개 링크는 만들지도 손님에게 보내지도 않는다. 손님은 대표 검수를 거친 판을 앱 안에서만 본다.
 * 10분 예약(tools/크레딧작업/PULSE의뢰확인.js 사전확인)이 새 의뢰가 없을 때만 `가져오기 --실행`을 한 번 부른다. AI는 부르지 않는다.
 * 뿌리 폴더는 환경 변수 SYNK_PULSE_DRIVE가 있으면 그것, 없으면 `<드라이브>:\내 드라이브\SYNK PULSE 1차안`이 있는 드라이브 하나다(둘 이상이면 쓰지 않는다).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const 뿌리이름 = 'SYNK PULSE 1차안';
const 번호폴더꼴 = /^(P-\d{4}-[0-9A-F]{4})(?:\s.*)?$/;
const 칸들 = { 룩보드: 'look', 가편집: 'sound', 자료: 'file' };
const 형식 = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.webm': 'video/webm' };
const 받는형식 = { look: ['.png', '.jpg', '.jpeg'], sound: ['.mp3', '.wav'], file: ['.png', '.jpg', '.jpeg', '.mp3', '.wav', '.mp4', '.webm'] };
// 드라이브 앱의 문서 바로가기(.gdoc 등), 임시 · 받는 중 파일, 숨김 파일은 보지 않는다.
const 안보는끝 = /\.(gdoc|gsheet|gslides|gdraw|gform|gmap|gsite|glink|gjam|gscript|lnk|url|tmp|temp|part|crdownload|download|ini)$/i;
const 최대바이트 = 100 * 1024 * 1024;
const 회차 = { 파일: 20, 바이트: 500 * 1024 * 1024, 시간: 4 * 60 * 1000 };
const 잠금낡음 = 20 * 60 * 1000;
const 숨은때 = 60 * 1000;
// 빈 파일은 동기화가 쓰는 중일 수 있어 이만큼만 기다린다. 그 뒤에도 비었으면 정말 빈 파일로 본다(구현 검수 CA2 — 빈 설명이나 빈 소리 하나가 가편집을 영영 막지 않게).
const 빈때 = 10 * 60 * 1000;
const 기본방 = path.join(__dirname, '..', '.tmp', 'pulse-drive');

// ── 뿌리 폴더 ──
// 드라이브 데스크톱 앱이 붙인 글자 드라이브마다 「내 드라이브」(영어 판은 My Drive)를 본다.
function 내드라이브들({ 글자들 = 'DEFGHIJKLMNOPQRSTUVWXYZ' } = {}) {
  if (process.platform !== 'win32') return [];
  const 찾음 = [];
  for (const 글자 of 글자들) for (const 이름 of ['내 드라이브', 'My Drive']) { const p = `${글자}:\\${이름}`; try { if (fs.statSync(p).isDirectory()) 찾음.push(p); } catch { /* 없다 */ } }
  return 찾음;
}
/** { 뿌리 } 하나를 찾으면 그 경로, { 여럿 } 둘 이상, { 없음 } 아무 데도 없을 때. 후보는 시험이 「내 드라이브」 목록을 갈아 끼운다. */
function 뿌리찾기({ env = process.env, 후보 } = {}) {
  if (env.SYNK_PULSE_DRIVE) return { 뿌리: path.resolve(env.SYNK_PULSE_DRIVE), 지정: true };
  const 있는 = (후보 || 내드라이브들()).map((d) => path.join(d, 뿌리이름)).filter((p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } });
  if (있는.length > 1) return { 여럿: 있는 };
  if (있는.length === 1) return { 뿌리: 있는[0] };
  return { 없음: true };
}

const 넣는법 = (번호) => [
  `SYNK PULSE 1차안 ${번호}`,
  '',
  '룩보드 폴더: 질감, 색감, 조명, 분위기의 기준이 되는 그림(PNG, JPEG)을 넣어 주세요. 파일 이름을 「질감」, 「색감」, 「조명」으로 시작하면 그 갈래로 들어가고, 그 밖의 이름은 분위기로 들어갑니다. 같은 이름의 .txt 파일 첫 줄은 그림 설명이 됩니다(120자까지). 설명은 그림이 처음 들어올 때 한 번 읽으니, 그 뒤에 고칠 설명은 작업실의 1차안 꾸러미에서 고쳐 주세요. 같은 이름으로 고친 그림을 넣으면 그림만 바뀌고 작업실에서 적은 설명은 그대로입니다.',
  '가편집 폴더: 목소리와 음악을 입힌 임시 소리(MP3, WAV)를 넣어 주세요. 가장 나중에 넣은 파일 하나가 가편집 소리가 되고, 같은 이름의 .txt 첫 줄이 설명이 됩니다(200자까지). 설명 파일 없이 새 소리를 넣으면 작업실에서 적은 설명이 그대로 이어집니다.',
  '자료 폴더: 장면 그림이나 영상처럼 작업실에 올려 두기만 할 파일(PNG, JPEG, MP3, WAV, MP4, WebM)을 넣어 주세요.',
  '',
  '넣은 파일은 10분 안에 작업실의 1차안 꾸러미로 들어옵니다. 손님은 대표 검수를 마친 판을 앱 안에서만 보게 되니, 이 폴더의 공유 링크는 손님에게 보내지 말아 주세요.',
  '파일 하나는 100MB까지 올라가고, 작업실에서 뺀 그림은 다시 들어오지 않습니다.',
  '',
].join('\r\n');

/** 폴더 <번호>: 뿌리가 없으면 「내 드라이브」가 하나일 때만 거기에 만든다(로컬 C:에 만들어 동기화되지 않는 꼴을 막는다). */
function 폴더(번호, { env = process.env, 후보 } = {}) {
  if (!/^P-\d{4}-[0-9A-F]{4}$/.test(String(번호))) throw new Error(`의뢰 번호 꼴이 아닙니다: ${번호}`);
  let 찾음 = 뿌리찾기({ env, 후보 });
  if (찾음.여럿) throw new Error(`「${뿌리이름}」 폴더가 둘 이상입니다(${찾음.여럿.join(', ')}). 쓸 폴더를 SYNK_PULSE_DRIVE로 정해 주세요.`);
  if (찾음.없음) {
    const 드라이브 = 후보 || 내드라이브들();
    if (드라이브.length !== 1) throw new Error(드라이브.length ? `「내 드라이브」가 둘 이상입니다(${드라이브.join(', ')}). 쓸 폴더를 SYNK_PULSE_DRIVE로 정해 주세요.` : '구글 드라이브 데스크톱의 「내 드라이브」를 찾지 못했습니다. 드라이브 앱을 켜거나 SYNK_PULSE_DRIVE로 폴더를 정해 주세요.');
    찾음 = { 뿌리: path.join(드라이브[0], 뿌리이름) };
  }
  let 있는 = [];
  try { 있는 = fs.readdirSync(찾음.뿌리, { withFileTypes: true }).filter((d) => d.isDirectory() && 번호폴더꼴.exec(d.name)?.[1] === 번호).map((d) => d.name); } catch { /* 뿌리를 아직 만들기 전 */ }
  if (있는.length > 1) throw new Error(`${번호}로 시작하는 폴더가 둘 이상입니다(${있는.join(', ')}). 하나만 남겨 주세요.`);
  const 방 = path.join(찾음.뿌리, 있는[0] || 번호);
  for (const 칸 of Object.keys(칸들)) fs.mkdirSync(path.join(방, 칸), { recursive: true });
  const 안내 = path.join(방, '넣는 법.txt');
  if (!fs.existsSync(안내)) fs.writeFileSync(안내, '﻿' + 넣는법(번호));
  return { 방 };
}

// ── 파일 읽기 ──
const 지문 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const 바뀐때 = (st) => Math.max(st.mtimeMs || 0, st.ctimeMs || 0, st.birthtimeMs || 0);
function 설명(파일, 길이, 지금 = Date.now()) {
  const txt = path.join(path.dirname(파일), path.parse(파일).name + '.txt');
  let fd, st;
  try { st = fs.lstatSync(txt); } catch { return { 글: '', 때: 0 }; }
  // 링크인 설명은 따라가지 않는다(다른 의뢰 폴더의 글을 읽지 않게, 구현 검수 GC3). 0바이트이거나 못 읽는 설명은 동기화 중일 수 있어 그림까지 미룬다(GC8).
  // 0바이트가 빈때보다 오래되면 빈 설명으로 읽는다.
  if (!st.isFile()) return { 글: '', 때: 0 };
  if (!st.size) return { 글: '', 때: 바뀐때(st), ...(지금 - 바뀐때(st) < 빈때 ? { 받는중: true } : {}) };
  try { fd = fs.openSync(txt, 'r'); const buf = Buffer.alloc(4096), n = fs.readSync(fd, buf, 0, buf.length, 0); return { 글: buf.subarray(0, n).toString('utf8').replace(/^﻿/, '').split(/\r?\n/)[0].replace(/\s+/g, ' ').trim().slice(0, 길이), 때: 바뀐때(fs.fstatSync(fd)) }; } catch { return { 글: '', 때: 바뀐때(st), 받는중: true }; } finally { if (fd !== undefined) fs.closeSync(fd); }
}
// 이름 앞머리로 갈래를 고른다. 그 밖의 이름은 분위기.
function 갈래(이름) {
  const n = String(이름).normalize('NFC').toLowerCase();
  if (n.startsWith('질감') || n.startsWith('texture')) return 'texture';
  if (n.startsWith('색') || n.startsWith('color') || n.startsWith('colour')) return 'color';
  if (n.startsWith('조명') || n.startsWith('빛') || n.startsWith('light')) return 'light';
  return 'mood';
}
/** 한 칸 폴더의 파일 목록: 미룰 것(0바이트 · 1분 안에 바뀜), 건너뛸 것(형식 · 100MB 초과), 올릴 후보. */
function 파일들(폴더경로, 칸, 지금) {
  let 칸목록 = [];
  // 칸 폴더가 링크(정션)면 읽지 않는다 — 다른 의뢰 폴더를 가리켜 그 자료가 이 의뢰로 올라가지 않게(아스트라 GC3). 파일 링크는 아래 isFile에서 빠진다.
  try { if (!fs.lstatSync(폴더경로).isDirectory()) return { 후보: [], 미룸: [], 건너뜀: [{ 파일: 폴더경로, 까닭: '링크 폴더라 읽지 않음' }] }; } catch { return { 후보: [], 미룸: [], 건너뜀: [] }; }
  try { 칸목록 = fs.readdirSync(폴더경로, { withFileTypes: true }); } catch { return { 후보: [], 미룸: [], 건너뜀: [] }; }
  const 후보 = [], 미룸 = [], 건너뜀 = [];
  for (const d of 칸목록) {
    const 이름 = d.name;
    if (!d.isFile() || 이름.startsWith('.') || 이름.startsWith('~$') || 안보는끝.test(이름) || /\.txt$/i.test(이름)) continue;
    const 파일 = path.join(폴더경로, 이름), 끝 = path.extname(이름).toLowerCase();
    if (!받는형식[칸].includes(끝)) { 건너뜀.push({ 파일, 까닭: '받지 않는 형식' }); continue; }
    let st;try { st = fs.statSync(파일); } catch { continue; }
    if (st.size > 최대바이트) { 건너뜀.push({ 파일, 까닭: '100MB 넘음' }); continue; }
    if (!st.size && 지금 - 바뀐때(st) >= 빈때) { 건너뜀.push({ 파일, 까닭: '빈 파일' }); continue; }
    const 글 = 설명(파일, 칸 === 'sound' ? 200 : 120, 지금), 때 = Math.max(바뀐때(st), 글.때);
    if (!st.size || 지금 - 때 < 숨은때 || 글.받는중) { 미룸.push({ 파일 }); continue; }
    // 파일때: 그 파일 자체가 바뀐 때(설명 파일은 빼고) — 가편집 소리는 이것으로 가장 나중 파일을 고른다(설명만 고친 옛 소리가 뽑히지 않게, 아스트라 GC5).
    후보.push({ 파일, 이름, 칸, 크기: st.size, 수정: st.mtimeMs, 변경: st.ctimeMs, 때, 파일때: 바뀐때(st), 설명: 글.글, 형식: 형식[끝] });
  }
  후보.sort((a, b) => a.이름.localeCompare(b.이름, 'ko'));
  return { 후보, 미룸, 건너뜀 };
}

// ── 실패 장부 · 잠금 ──
const 장부경로 = (방) => path.join(방, '실패.json');
function 장부읽기(방) { try { const v = JSON.parse(fs.readFileSync(장부경로(방), 'utf8')); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } }
function 장부쓰기(방, 장부, 이름 = '실패.json') { fs.mkdirSync(방, { recursive: true }); const 곳 = path.join(방, 이름), tmp = 곳 + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(장부, null, 1)); fs.renameSync(tmp, 곳); }
// 지문 기억: 열쇠(뿌리 기준 경로) → { 표(크기:수정 시각:바뀐 시각), sha, 장 }. 표가 같으면 파일을 다시 읽지 않는다 — 드라이브 스트리밍 모드에서 읽기는 내려받기라 10분마다 전부 읽지 않게(Claude 구현 검수 CC3).
// 표에 바뀐 시각(ctime)도 넣는다 — 수정 시각을 그대로 둔 채 같은 길이의 다른 파일로 덮어도 다시 읽게(구현 검수 GA3).
// 장: 이 자리 파일이 룩 보드에 마지막으로 넣거나 갈아 끼운 내용의 지문. 실제로 넣은 때만 바뀐다 — 읽기만 한 지문으로 다른 장을 갈아 끼우지 않게(구현 검수 GA4 · CA3).
function 지문표읽기(방) { try { const v = JSON.parse(fs.readFileSync(path.join(방, '지문.json'), 'utf8')); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } }
// 실패 장부의 값은 { 표, 까닭 }(예전 판은 표 글만). 표가 같으면 서버가 거절한 그 파일 그대로다.
const 거절된그대로 = (값, 표) => 값 === 표 || (값 && typeof 값 === 'object' && 값.표 === 표);
const 장부열쇠 = (뿌리, 파일) => path.relative(뿌리, 파일).split(path.sep).join('/');
function 잠그기(방, 지금) {
  fs.mkdirSync(방, { recursive: true });
  const p = path.join(방, '잠금');
  for (let 번 = 0; 번 < 2; 번++) {
    try { const fd = fs.openSync(p, 'wx'); fs.writeSync(fd, String(process.pid)); fs.closeSync(fd); return () => { try { fs.rmSync(p, { force: true }); } catch { /* 낡은 잠금으로 풀린다 */ } }; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let 낡음 = false;try { 낡음 = 지금 - fs.statSync(p).mtimeMs > 잠금낡음; } catch { 낡음 = true; }
      if (!낡음) return null;
      try { fs.rmSync(p, { force: true }); } catch { return null; }
    }
  }
  return null;
}

// ── 작업실 ──
async function 프로젝트(ws, id) { return (await ws.get(`/api/client-projects/${id}/studio`)).project; }
async function 올리기(ws, project, 후보, bytes) {
  const r = await ws.fetch(ws.base + `/api/client-projects/${project.id}/studio/media`, { method: 'POST', redirect: 'error', body: bytes, signal: AbortSignal.timeout(180000),
    headers: ws.headers({ 'content-type': 후보.형식, 'content-length': String(bytes.length), 'x-file-name': encodeURIComponent(후보.이름), 'x-project-revision': String(project.revision) }) });
  let data = {};try { data = await r.json(); } catch { /* 빈 답 */ }
  if (!r.ok) throw Object.assign(new Error(`${후보.이름} 올리기 실패(${r.status})${data.error ? ` ${data.error}` : ''}`), { status: r.status });
  return data;
}
// 지문 비교 대상: 직원 자료 가운데 작업 소식 그림 · 문의 사진을 뺀 것(그 자료는 꾸러미에 넣지 않는다).
const 비교자료 = (project) => (project.studio?.assets || []).filter((a) => a.sha256 && a.purpose !== 'progress' && a.purpose !== 'message');
const 판매시작 = (r) => (r?.rounds || []).some((x) => x.kind === 'images' && x.approvedAt);
const 사진상품 = (r) => r?.answers?.package === 'photo';
// 파일 탓이 아닌 잠깐의 거절: 판 번호 어긋남(409), 시간 초과(408), 너무 이름(425), 요청 제한(429). 장부에 넣지 않고 다음 회차에 다시 한다.
// 409는 판 번호가 어긋난 것(서버의 「그사이 … 바꿨어요」)만 잠깐 거절로 본다. 검사에 걸린 409는 파일 탓이라 장부에 남긴다(구현 검수 CA1).
const 판어긋남 = (e) => e?.status === 409 && /그사이/.test(String(e?.message || ''));
const 잠깐거절 = (e) => [408, 425, 429].includes(e?.status) || 판어긋남(e);

/**
 * 가져오기. 줄들은 tools/PULSE의뢰.js 목록(ws)의 줄(예약은 이미 읽은 것을 넘긴다).
 * 실행이 아니면 올리지 않고 할 일만 센다. 돌려주는 값: { 가져옴, 더함, 소리, 미룸, 건너뜀:[글], 실패:[글], 알림? }.
 */
async function 가져오기(ws, 줄들, { 실행 = false, 번호 = '', env = process.env, 후보 = undefined, 뿌리 = '', 방 = 기본방, 지금 = Date.now(), 한도 = 회차 } = {}) {
  const 결과 = { 가져옴: 0, 더함: 0, 소리: false, 미룸: 0, 건너뜀: [], 실패: [], 묵힘: [], 할일: [] };
  const 찾음 = 뿌리 ? { 뿌리 } : 뿌리찾기({ env, 후보 });
  if (찾음.여럿) return { ...결과, 알림: `「${뿌리이름}」 폴더가 둘 이상이라 쓰지 않았어요` };
  if (!찾음.뿌리 || !fs.existsSync(찾음.뿌리)) return { ...결과, 알림: '드라이브 폴더 없음' };
  let 폴더목록 = [];
  try { 폴더목록 = fs.readdirSync(찾음.뿌리, { withFileTypes: true }).filter((d) => d.isDirectory() && 번호폴더꼴.test(d.name)); } catch { return { ...결과, 알림: '드라이브 폴더를 읽지 못함' }; }
  // 뿌리에 있는 번호 폴더 이름 전부(번호로 거르기 전) — 회차 끝에 사라진 폴더의 지문 기억만 지우려고 둔다(구현 검수 GA1 · CA1).
  const 있는폴더 = new Set(폴더목록.map((d) => d.name));
  if (번호) 폴더목록 = 폴더목록.filter((d) => 번호폴더꼴.exec(d.name)[1] === 번호);
  if (!폴더목록.length) return 결과;
  const 풀기 = 실행 ? 잠그기(방, 지금) : () => {};
  if (!풀기) return { ...결과, 알림: '다른 회차가 가져오는 중' };
  // 보이기만 하는 회차도 실패 장부를 읽는다 — 거절된 그대로인 파일을 올릴 파일로 세지 않게(아스트라 GC10). 쓰는 것은 실행 회차뿐이다.
  // 본열쇠: 이번 회차에 목록까지 읽은 폴더(훑은)에 지금 있는 파일의 열쇠. 회차 끝에 훑은 폴더의 다른 열쇠와 사라진 폴더의 열쇠만 지운다.
  const 장부 = 장부읽기(방), 지문표 = 지문표읽기(방), 본열쇠 = new Set(), 훑은 = new Set();
  let 지문바뀜 = false;
  const 끝때 = Date.now() + 한도.시간;
  let 남은파일 = 한도.파일, 남은바이트 = 한도.바이트, 장부바뀜 = false;
  // 같은 번호로 시작하는 폴더가 둘 이상이면(복사본 · 동기화 충돌 사본) 어느 쪽도 올리지 않는다 — 다른 의뢰 자료가 섞이지 않게(카본 C1).
  const 번호폴더 = new Map();
  for (const d of 폴더목록) { const n = 번호폴더꼴.exec(d.name)[1]; 번호폴더.set(n, [...(번호폴더.get(n) || []), d.name]); }
  try {
    for (const d of 폴더목록.sort((a, b) => a.name.localeCompare(b.name))) {
      const 의뢰번호 = 번호폴더꼴.exec(d.name)[1], 같은 = (줄들 || []).filter((row) => row.번호 === 의뢰번호);
      const 겹친 = 번호폴더.get(의뢰번호);
      if (겹친.length > 1) { if (겹친[0] === d.name) 결과.건너뜀.push(`${의뢰번호}: 같은 번호 폴더가 둘 이상(${겹친.join(', ')})`); continue; }
      if (같은.length !== 1) { 결과.건너뜀.push(`${의뢰번호}: ${같은.length ? '같은 번호의 의뢰가 둘 이상' : '작업실에 없는 의뢰'}`); continue; }
      const row = 같은[0];
      if (row.단계 === 'archived' || row.상태 === 'retired') { 결과.건너뜀.push(`${의뢰번호}: ${row.상태 === 'retired' ? '지운 의뢰' : '보관된 프로젝트'}`); continue; }
      let project = await 프로젝트(ws, row.id);
      const r = project.studio?.request;
      if (!r?.draftKit) { 결과.건너뜀.push(`${의뢰번호}: 서버가 아직 1차안 꾸러미를 모름`); continue; }
      if (판매시작(r)) { 결과.건너뜀.push(`${의뢰번호}: 제작을 시작한 의뢰`); continue; }
      const 방폴더 = path.join(찾음.뿌리, d.name), 모음 = {};let 소리받는중 = 0;
      for (const [칸이름, 칸] of Object.entries(칸들)) {
        const f = 파일들(path.join(방폴더, 칸이름), 칸, 지금);
        모음[칸] = f.후보;결과.미룸 += f.미룸.length;if (칸 === 'sound') 소리받는중 = f.미룸.length;
        // 미룬 파일의 지문 기억은 남긴다 — 고친 직후라 미룬 회차에 앞 기억이 지워지지 않게(구현 검수 GA10 · CA3).
        for (const m of f.미룸) 본열쇠.add(장부열쇠(찾음.뿌리, m.파일));
        for (const s of f.건너뜀) 결과.건너뜀.push(`${의뢰번호}/${칸이름}/${path.basename(s.파일)}: ${s.까닭}`);
      }
      // 가편집은 가장 늦게 바뀐 파일 하나만 소리 후보로. 나머지 소리 파일은 자료처럼 올리기만 하지 않고 둔다(다음에 그 파일이 가장 늦으면 그때).
      // 가편집 칸에 아직 받는 중이거나 방금 바뀐 파일이 있으면 그게 최신일 수 있다 — 이번 회차는 소리를 고르지 않는다(남은 옛 소리로 덮지 않게, 카본 C2).
      // 사진 상품은 가편집 소리를 쓰지 않으므로 올리지도 않고 알린다(카본 C4).
      if (사진상품(r) && 모음.sound.length) 결과.건너뜀.push(`${의뢰번호}/가편집: 사진 상품이라 가편집 소리를 쓰지 않음`);
      const 소리후보 = 사진상품(r) || 소리받는중 ? null : 모음.sound.sort((a, b) => b.파일때 - a.파일때)[0] || null;
      const 차례 = [...모음.look, ...(소리후보 ? [소리후보] : []), ...모음.file];
      // 이 폴더는 목록을 다 읽었다. 지금 있는 파일(고르지 않은 옛 소리 포함)의 열쇠를 먼저 다 넣어 둔다 — 올리다 서버 문제로 회차가 멈춰도 뒤 파일의 기억이 지워지지 않게(구현 검수 CA1).
      훑은.add(d.name);
      for (const 후보 of [...모음.look, ...모음.sound, ...모음.file]) 본열쇠.add(장부열쇠(찾음.뿌리, 후보.파일));
      const 자료 = new Map(비교자료(project).map((a) => [a.sha256, a])), 넣음 = new Map(), 미리 = new Set();let 시작됨 = false;
      for (const 후보 of 차례) {
        const 열쇠 = 장부열쇠(찾음.뿌리, 후보.파일), 표 = `${후보.크기}:${Math.round(후보.수정)}:${Math.round(후보.변경)}`;
        // 서버가 거절한 그 파일 그대로 — 바뀔 때까지 다시 올리지 않고, 까닭은 회차마다 결과에 남긴다(Claude 구현 검수 CC1).
        if (거절된그대로(장부[열쇠], 표)) { 결과.묵힘.push(`${의뢰번호}/${후보.이름}: ${장부[열쇠]?.까닭 || '서버가 거절함'}`); continue; }
        let bytes = null, 이지문 = 지문표[열쇠]?.표 === 표 ? 지문표[열쇠].sha : '';
        // 같은 자리 파일이 룩 보드에 넣은 내용: 내용을 바꿔 넣은 그림이 앞 내용으로 든 장을 찾는 데 쓴다(이름이 다른 자료로 먼저 올라갔어도, 구현 검수 GC6).
        후보.열쇠 = 열쇠;후보.옛장 = 지문표[열쇠]?.장 || '';
        // 읽은 뒤 크기와 수정 시각을 다시 본다 — 목록을 만든 뒤 동기화가 다시 시작된 파일의 반쪽을 올리지 않게(아스트라 GC2).
        const 읽기 = () => {
          const 읽은 = fs.readFileSync(후보.파일), 뒤 = fs.statSync(후보.파일);
          if (읽은.length !== 후보.크기 || 뒤.size !== 후보.크기 || 뒤.mtimeMs !== 후보.수정) throw new Error('읽는 사이 바뀜');
          bytes = 읽은; 이지문 = 지문(bytes); 지문표[열쇠] = { ...지문표[열쇠], 표, sha: 이지문 }; 지문바뀜 = true;
        };
        // 회차 시간이 지났으면 새로 읽지도 않는다(읽기와 지문 계산도 시간을 쓴다, 아스트라 GC9).
        if (!이지문) { if (실행 && Date.now() > 끝때) { 결과.미룸++; continue; } try { 읽기(); } catch { 결과.미룸++; continue; } }
        후보.지문 = 이지문;
        const 있던 = 자료.get(이지문);
        if (있던) { 넣음.set(후보, 있던.id); continue; }
        if (!실행) { if (!미리.has(이지문)) { 미리.add(이지문); 결과.할일.push(`${의뢰번호}/${path.basename(path.dirname(후보.파일))}/${후보.이름}`); } continue; }
        if (남은파일 <= 0 || 남은바이트 < 후보.크기 || Date.now() > 끝때) { 결과.미룸++; continue; }
        if (!bytes) { try { 읽기(); } catch { 결과.미룸++; continue; } if (자료.get(이지문)) { 넣음.set(후보, 자료.get(이지문).id); continue; } }
        // 회차 한도는 보낸 파일마다 뺀다 — 서버가 거절해도(깨진 파일 스물한 개가 한 회차에 다 나가지 않게, 아스트라 GC9).
        남은파일--;남은바이트 -= bytes.length;
        try {
          let data;
          try { data = await 올리기(ws, project, 후보, bytes); } catch (e) {
            if (!판어긋남(e)) throw e;
            project = await 프로젝트(ws, row.id);
            // 그사이 손님이 장면 이미지 판을 승인해 제작이 시작됐으면 이 의뢰는 여기서 멈춘다(구현 검수 GA5).
            if (판매시작(project.studio?.request)) { 시작됨 = true; break; }
            // 그사이 직원이 같은 내용을 올렸으면 다시 보내지 않고 그 자료를 쓴다(아스트라 GC4).
            for (const a of 비교자료(project)) if (!자료.has(a.sha256)) 자료.set(a.sha256, a);
            const 그사이 = 자료.get(이지문);
            if (그사이) { 넣음.set(후보, 그사이.id); continue; }
            data = await 올리기(ws, project, 후보, bytes);
          }
          project = data.project || project;결과.가져옴++;
          const 새것 = data.asset || {};
          if (새것.id) { 자료.set(이지문, { ...새것, sha256: 이지문 }); 넣음.set(후보, 새것.id); }
          if (장부[열쇠]) { delete 장부[열쇠]; 장부바뀜 = true; }
        } catch (e) {
          if (!e.status || e.status === 401 || e.status === 403 || e.status >= 500) throw e; // 로그인 · 서버 문제는 회차를 멈춘다(다음 회차에 다시)
          // 409(올리는 사이 직원이 저장해 판 번호가 바뀜)는 파일 탓이 아니라 다음 회차에 다시 한다(Claude 구현 검수 CC2).
          if (잠깐거절(e)) { 결과.미룸++; continue; }
          장부[열쇠] = { 표, 까닭: String(e.message || '').slice(0, 200) };장부바뀜 = true;결과.실패.push(`${의뢰번호}/${후보.이름}: ${e.message}`);
        }
      }
      if (시작됨) { 결과.건너뜀.push(`${의뢰번호}: 제작을 시작한 의뢰`); continue; }
      if (!실행) continue;
      // 꾸러미 더하기: 넣어 본 적 없는 그림만(직원이 앱에서 뺀 그림은 돌아오지 않는다). 같은 이름의 그림이 지금 룩 보드에 있으면 그 장만 갈아 끼운다.
      const 지금꾸러미 = () => project.studio?.draftKit || { look: [], sound: null, seen: [] };
      const 짓기 = () => {
        const kit = 지금꾸러미(), 본 = new Set([...(kit.seen || []), ...(kit.look || []).map((x) => x.assetId)]), 이름 = new Map((project.studio?.assets || []).map((a) => [a.id, path.parse(String(a.fileName || '')).name.normalize('NFC')])), 지문들 = new Map((project.studio?.assets || []).map((a) => [a.id, a.sha256 || '']));
        const look = [], 짝 = [], 이번 = new Set();
        let 빈자리 = Math.max(0, 8 - (kit.look || []).length);
        for (const 후보 of 모음.look) {
          const id = 넣음.get(후보);
          // 같은 묶음에 이미 실제로 넣은 자료(내용이 똑같은 파일 둘)는 건너뛴다 — 두 파일이 같은 장 기억을 나눠 가져 남의 장을 갈아 끼우지 않게(Fable 설계 검토 1218c).
          // 넣지 못하고 지나간 파일(빈자리 없음)은 세지 않는다 — 뒤의 같은 내용 파일이 제 장을 갈아 끼울 수 있게(구현 검수 GA1 1218d).
          if (!id || 본.has(id) || 이번.has(id)) continue;
          // 갈아 끼울 장: 이 자리 파일이 넣은 내용이 든 장, 없으면 같은 이름의 자료가 든 장.
          const 같은이름 = (후보.옛장 && (kit.look || []).find((x) => x.assetId !== id && 지문들.get(x.assetId) === 후보.옛장)) || (kit.look || []).find((x) => x.assetId !== id && 이름.get(x.assetId) === path.parse(후보.이름).name.normalize('NFC'));
          if (같은이름) { look.push({ assetId: id, aspect: 갈래(후보.이름), note: '', replaces: 같은이름.assetId });짝.push([후보, id]);이번.add(id); continue; }
          if (빈자리 <= 0) continue;
          빈자리--;look.push({ assetId: id, aspect: 갈래(후보.이름), note: 후보.설명 });짝.push([후보, id]);이번.add(id);
        }
        const 소리id = 소리후보 && 넣음.get(소리후보);
        // 소리 설명은 늘 보낸다. 지금 소리에 설명이 있으면 서버가 그 설명과 번역을 지킨다 — PC 기억에 기대지 않는다(구현 검수 GA8 · GA11 · CA4, Fable 설계 검토 1218c).
        const sound = 소리id && !사진상품(project.studio?.request) && !본.has(소리id) && kit.sound?.assetId !== 소리id ? { assetId: 소리id, note: 소리후보.설명 } : null;
        return { look: look.slice(0, 20), sound, 짝 };
      };
      let 몸 = 짓기();
      if (!몸.look.length && !몸.sound) continue;
      const 보내기 = () => ws.post(`/api/client-projects/${project.id}/studio`, { revision: project.revision, action: 'draft_kit_add', look: 몸.look, ...(몸.sound ? { sound: 몸.sound } : {}) });
      try {
        let 답;
        try { 답 = await 보내기(); } catch (e) { if (!판어긋남(e)) throw e; project = await 프로젝트(ws, row.id);if (판매시작(project.studio?.request)) { 결과.건너뜀.push(`${의뢰번호}: 제작을 시작한 의뢰`); continue; }몸 = 짓기();if (!몸.look.length && !몸.sound) continue;답 = await 보내기(); }
        const 전 = (지금꾸러미().look || []).length;project = 답.project || project;
        결과.더함 += Math.max(0, (지금꾸러미().look || []).length - 전) || 0;
        if (몸.sound && 지금꾸러미().sound?.assetId === 몸.sound.assetId) 결과.소리 = true;
        // 실제로 룩 보드에 든 장만 그 자리 파일의 「넣은 내용」으로 적는다.
        const 든 = new Set((지금꾸러미().look || []).map((x) => x.assetId));
        for (const [후보, id] of 몸.짝) if (든.has(id) && 후보.지문 && 지문표[후보.열쇠]) { 지문표[후보.열쇠] = { ...지문표[후보.열쇠], 장: 후보.지문 };지문바뀜 = true; }
      } catch (e) {
        if (!e.status || e.status === 401 || e.status >= 500) throw e;
        if (잠깐거절(e)) { 결과.미룸++; continue; }
        결과.실패.push(`${의뢰번호}: 꾸러미 더하기 ${e.message}`); // 올린 자료는 다음 회차에 지문으로 다시 찾는다
      }
    }
  } finally {
    if (실행 && 장부바뀜) { try { 장부쓰기(방, 장부); } catch { /* 다음 회차에 다시 거절당하면 그때 */ } }
    // 지문 기억 정리: 이번 회차에 목록을 다 읽은 폴더에서 사라진 파일과, 뿌리에서 사라진 폴더의 기억만 지운다.
    // 들르지 않은 의뢰(번호 지정 실행, 건너뛴 의뢰, 서버 문제로 멈춘 뒤의 폴더)의 기억은 그대로 둔다(구현 검수 GA1 · CA1). 시험 회차(실행 아님)는 쓰지 않는다.
    // 「#소리글/<폴더>」는 앞 판이 남긴 소리 설명 기억이다(지금은 쓰지 않음). 그 폴더를 훑거나 폴더가 사라지면 저절로 지워진다.
    const 주인 = (k) => (k.startsWith('#소리글/') ? k.slice('#소리글/'.length) : k.split('/')[0]);
    const 버림 = (k) => !본열쇠.has(k) && (훑은.has(주인(k)) || !있는폴더.has(주인(k)));
    if (실행 && (지문바뀜 || Object.keys(지문표).some(버림))) { try { 장부쓰기(방, Object.fromEntries(Object.entries(지문표).filter(([k]) => !버림(k))), '지문.json'); } catch { /* 다음 회차에 다시 읽는다 */ } }
    풀기();
  }
  return 결과;
}

function 결과글(r, 실행) {
  const 줄 = [];
  if (r.알림) 줄.push(r.알림);
  if (실행) 줄.push(`올림 ${r.가져옴}개 · 룩 보드에 더함 ${r.더함}장${r.소리 ? ' · 가편집 소리 바꿈' : ''}${r.미룸 ? ` · 다음 회차로 미룸 ${r.미룸}개` : ''}`);
  else 줄.push(r.할일.length ? `올릴 파일 ${r.할일.length}개(--실행이면 올립니다)\n  ${r.할일.join('\n  ')}` : '올릴 새 파일이 없습니다');
  for (const s of r.건너뜀) 줄.push(`건너뜀 ${s}`);
  for (const s of r.실패) 줄.push(`거절됨 ${s}`);
  for (const s of r.묵힘 || []) 줄.push(`거절된 채 그대로 ${s}`);
  return 줄.join('\n');
}

async function main(argv) {
  const [명령, ...나머지] = argv;
  if (명령 === '폴더') { const r = 폴더(나머지[0]); console.log(`만들었습니다: ${r.방}`); return; }
  if (명령 === '가져오기') {
    const 실행 = 나머지.includes('--실행'), 번호 = 나머지.find((v) => !v.startsWith('--')) || '';
    if (번호 && !/^P-\d{4}-[0-9A-F]{4}$/.test(번호)) throw new Error(`의뢰 번호 꼴이 아닙니다: ${번호}`);
    const { connect } = require('./작업실예약.js'), 의뢰 = require('./PULSE의뢰.js');
    const ws = await connect();
    const r = await 가져오기(ws, await 의뢰.목록(ws), { 실행, 번호 });
    console.log(결과글(r, 실행));
    return;
  }
  console.log('쓰는 법: node tools/PULSE드라이브.js 폴더 <번호> | 가져오기 [<번호>] [--실행]');
}

module.exports = { 뿌리이름, 뿌리찾기, 폴더, 가져오기, 결과글, 갈래, 넣는법 };
if (require.main === module) main(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exit(error.status === 401 ? 3 : 1); });
