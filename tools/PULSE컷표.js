#!/usr/bin/env node
'use strict';
/**
 * PULSE 컷표 연결 — 의뢰서에서 컷표로, 컷표에서 앱 1차 판으로, 손님이 승인한 판에서 굽기로 잇는다(2026-12-19, 유호님 「연결 도구 만들어줘」).
 * 설계: docs/마케팅/PULSE_의뢰흐름_20261104/컷표연결_설계_20261219.md — 원본은 컷표 하나이고 앱 장면은 사본이다.
 *
 *   node tools/PULSE컷표.js 만들기 <번호> [--실행] [--광고연락처]
 *        의뢰서 확인과 방향 고르기가 끝난 주문에 편 폴더(synk-vendor/pulse-orders/<번호>/편_<날짜>)를 짓는다
 *   node tools/PULSE컷표.js 올리기 <편> [--그림] [--실행] [--앱고침덮기 C3|차례 …] [--잇기 <장면 id>=C1 …]
 *        컷표를 앱 장면으로 옮긴다. 기본은 컷마다 무엇이 바뀌는지 보이기만 한다
 *   node tools/PULSE컷표.js 의견 <편>                   손님이 판마다 남긴 의견을 컷 이름으로 받아 편 폴더에 적는다
 *   node tools/PULSE컷표.js 대조 <편> [--잇기 …]        손님이 승인한 판을 손님승인.json으로 굳히고 지금 컷표와 견준다
 *   node tools/PULSE컷표.js 대조 <편> --json --검사 [--판 <파일>] [--서버만] [--서버없으면주의]
 *        굽기 전 검사(컷연속성검사.py · 크레딧내기.py …)가 부른다. 굳히지 않고 서버의 지금 상태와 낼 판까지 견준다
 *
 * 만들기와 올리기는 --실행이 있어야 쓴다. 의견과 대조는 앱에 쓰지 않고, 서버에 있는 판의 사본(손님의견/, 손님판/, 손님승인.json)을 부를 때마다 편 폴더에 새로 적는다.
 * 앱에 쓰는 동작은 save_scene, reorder_scenes, 미디어 올리기 셋뿐이다. 검수 요청 · 대표 승인 · 결제는 직원 화면에서만 한다.
 * 손님 자료는 공개 저장소에 넣지 않는다 — 편 폴더는 늘 주문 보관 폴더 안이다.
 */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const 의뢰도구 = require('./PULSE의뢰.js');
const { OS잠금 } = require('./lib/OS잠금.js');

const 뿌리 = path.join(__dirname, '..');
const 앱폴더 = path.join(뿌리, 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company', 'public', 'pulse-app');
const 번호꼴 = 의뢰도구.번호꼴;
const 편꼴 = /^편_\d{8}$/;
const 아이디꼴 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const 보관자리 = () => process.env.SYNK_PULSE_ORDERS || 의뢰도구.보관;
const 글인가 = (v) => typeof v === 'string' && !!v.trim();
const 객체인가 = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');

// ───────── 멈춤 · 파일 ─────────
/** 사람에게 그대로 보이는 멈춤. 아무것도 쓰지 않았거나, 쓴 데까지 기록이 남은 상태에서만 던진다. */
function 멈춘다(글, 줄들 = [], 더 = {}) {
  throw Object.assign(new Error([글, ...줄들.map((줄) => `  · ${줄}`)].join('\n')), { 멈춤: true, ...더 });
}
/** 같은 폴더에 새로 만든 임시 파일에 쓰고 이름을 바꿔 끼운다 — 반쯤 쓴 기록이 남지 않고, 그 자리가 링크여도 가리킨 곳을 덮지 않는다. */
function 바꿔쓰기(자리, 내용) {
  const 임시 = `${자리}.쓰는중-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  try { fs.writeFileSync(임시, 내용, { flag: 'wx' }); fs.renameSync(임시, 자리); } catch (오류) { try { fs.unlinkSync(임시); } catch { /* 만들지 못했다 */ } throw 오류; }
}
const JSON쓰기 = (자리, 값) => 바꿔쓰기(자리, JSON.stringify(값, null, 2) + '\n');
/** 없으면 null. 있는데 못 읽으면 멈춘다(빈 기록으로 보고 새로 쓰면 앞 기록을 잃는다). */
function JSON읽기(자리) {
  let 글;
  try { 글 = fs.readFileSync(자리, 'utf8'); } catch (오류) { if (오류.code === 'ENOENT') return null; throw 오류; }
  let 값;
  try { 값 = JSON.parse(글.replace(/^\uFEFF/, '')); } catch (오류) { 멈춘다(`${path.basename(자리)}을 읽지 못했습니다(${오류.message}) — 파일을 고친 뒤 다시 돌립니다: ${자리}`); }
  if (!객체인가(값)) 멈춘다(`${path.basename(자리)}이 객체({ … })가 아닙니다: ${자리}`);
  return 값;
}
const 링크인가 = (p) => { try { return fs.lstatSync(p).isSymbolicLink(); } catch (오류) { if (오류.code === 'ENOENT') return false; throw 오류; } };
/** 주문 폴더 아래 어디에든 링크나 git 작업본이 있으면 멈춘다 — 손님 자료가 다른 주문이나 공개 저장소에 써지지 않게. 깊이를 두면 그 아래로 새니 끝까지 본다. 보관 폴더 위의 링크(D:로 가는 synk-vendor)는 보지 않는다. */
function 링크없음(방) {
  const 본 = [], 깃 = [];
  const 보기 = (p) => {
    if (링크인가(p)) { 본.push(p); return; }
    let 칸들; try { 칸들 = fs.readdirSync(p, { withFileTypes: true }); } catch (오류) { if (['ENOENT', 'ENOTDIR'].includes(오류.code)) return; throw 오류; }
    for (const 칸 of 칸들) if (칸.isSymbolicLink()) { if (링크인가(path.join(p, 칸.name))) 본.push(path.join(p, 칸.name)); } else if (칸.name.toLowerCase() === '.git') 깃.push(path.join(p, 칸.name)); else if (칸.isDirectory()) 보기(path.join(p, 칸.name));
  };
  보기(방);
  if (본.length) 멈춘다('주문 폴더 아래에 링크가 있어 아무것도 쓰지 않고 멈춥니다. 링크를 걷고 진짜 폴더나 파일로 둔 뒤 다시 돌려 주세요.', 본.slice(0, 5));
  if (깃.length) 멈춘다('주문 폴더 아래에 git 작업본이 있어 아무것도 쓰지 않고 멈춥니다. 손님 자료가 저장소에 올라갈 수 있습니다. 작업본을 주문 폴더 밖으로 옮긴 뒤 다시 돌려 주세요.', 깃.slice(0, 5));
}
/** 링크를 푼 경로. 아직 없는 파일은 있는 윗마디까지 푼다. */
function 실경로(p) {
  let 앞 = path.resolve(p); const 뒤 = [];
  for (;;) {
    try { return path.join(fs.realpathSync.native(앞), ...뒤); } catch (오류) { if (!['ENOENT', 'ENOTDIR'].includes(오류.code)) throw 오류; }
    const 윗 = path.dirname(앞); if (윗 === 앞) return path.resolve(p);
    뒤.unshift(path.basename(앞)); 앞 = 윗;
  }
}
/** 자식이 부모 안에 있나 — 둘 다 실경로로 준다. */
const 안인가 = (부모, 자식) => { const 사이 = path.relative(부모, 자식); return !!사이 && 사이 !== '..' && !사이.startsWith('..' + path.sep) && !path.isAbsolute(사이); };
function 보관실() {
  const 실 = 실경로(보관자리());
  for (let p = 실; ; p = path.dirname(p)) { if (fs.existsSync(path.join(p, '.git'))) 멈춘다('주문 보관 폴더가 공개 저장소 안에 있습니다. 손님 자료는 저장소 밖에 둡니다.', [실]); if (path.dirname(p) === p) break; } // 이 작업본만이 아니라 어느 git 작업본 안이어도 안 된다
  return 실;
}
/** 한 주문에 쓰는 명령은 한 번에 하나만 돈다 — 두 번 겹쳐 돌리면 둘 다 옛 기록을 읽고 같은 컷의 장면을 두 번 만든다. 할일은 잠근 뒤에 기록을 처음부터 읽는다. 프로그램이 죽으면 OS가 잠금을 푼다. */
async function 한번에(번호, 할일) {
  const 잠금 = OS잠금(path.join(보관실(), '.잠금', `${번호}.sqlite`));
  if (잠금.busy) 멈춘다(`${번호}에 쓰는 다른 명령이 아직 돌고 있어 아무것도 바꾸지 않았습니다. 그 명령이 끝난 뒤 다시 돌려 주세요.`);
  try { return await 할일(); } finally { 잠금.풀기(); }
}

// ───────── 어느 주문의 편인가 ─────────
/** 폴더의 번호, 컷표 「의뢰」, 연결 기록, 손님승인이 모두 같은 주문을 가리키는지 본다. 지난 주문의 편을 복사해 시작한 경우가 여기서 걸린다. */
function 같은주문(번호, { 의뢰, 지은, 연결, 승인 }) {
  const 탈 = [];
  for (const [이름, 값] of [['컷표 「의뢰」', 지은 || 의뢰], ['앱연결.json', 연결], ['손님승인.json', 승인]]) {
    if (!값) continue;
    if (값.번호 !== 번호) 탈.push(`${이름}의 번호가 ${값.번호 || '비어 있음'}입니다(폴더는 ${번호})`);
    if (의뢰 && 값 !== 의뢰 && 값.프로젝트 !== 의뢰.프로젝트) 탈.push(`${이름}의 프로젝트가 ${지은 || 의뢰 === undefined ? '이 주문과' : '컷표 「의뢰」와'} 다릅니다`);
  }
  if (연결 && 승인 && 연결.서버 !== 승인.서버) 탈.push('앱연결.json과 손님승인.json의 서버 주소가 다릅니다');
  if (연결 && 승인 && 연결.프로젝트 !== 승인.프로젝트) 탈.push('앱연결.json과 손님승인.json의 프로젝트가 다릅니다');
  if (탈.length) 멈춘다('이 편은 다른 주문의 기록이 섞여 있어 아무것도 고치지 않고 멈춥니다. 지난 편을 참고하려면 새 편을 지은 뒤 필요한 칸만 옮겨 주세요.', 탈);
}
function 편열기(편경로) {
  const 실 = 실경로(편경로), 집 = 보관실(), 마디 = path.relative(집, 실).split(path.sep);
  // 링크를 풀고 나면 다른 주문의 편으로 보인다 — 적어 준 길 그대로 보관 폴더까지 거슬러 본다(보관 폴더 자체가 링크인 것은 된다)
  const 지나온 = []; for (let p = path.resolve(편경로); 실경로(p) !== 집; p = path.dirname(p)) { if (path.dirname(p) === p) { 지나온.length = 0; break; } if (링크인가(p)) 지나온.push(p); }
  if (지나온.length) 멈춘다('주문 보관 폴더 아래의 링크로 편을 열 수 없습니다. 어느 주문의 편인지 헷갈리지 않게 진짜 편 폴더의 길을 적어 주세요.', 지나온);
  if (마디.length !== 2 || !번호꼴.test(마디[0]) || !편꼴.test(마디[1])) 멈춘다('주문 보관 폴더 안의 편 폴더가 아닙니다(<번호>/편_<날짜>). 먼저 「만들기 <번호>」로 편을 짓습니다.', [실]);
  const 번호 = 마디[0], 방 = path.join(집, 번호);
  링크없음(방);
  if (!fs.existsSync(실)) 멈춘다('편 폴더가 없습니다.', [실]);
  const 컷표 = JSON읽기(path.join(실, '컷표.json'));
  if (!컷표) 멈춘다('편 폴더에 컷표.json이 없습니다.', [실]);
  const 의뢰 = 컷표.의뢰, 연결 = JSON읽기(path.join(실, '앱연결.json')), 승인 = JSON읽기(path.join(실, '손님승인.json'));
  if (!객체인가(의뢰) || !글인가(의뢰.번호) || !아이디꼴.test(의뢰.프로젝트 || '')) 멈춘다('컷표에 「의뢰」 칸이 없거나 비어 있습니다. 주문 폴더의 편은 「만들기」가 지은 컷표로 시작해야 합니다.', [path.join(실, '컷표.json')]);
  같은주문(번호, { 의뢰, 연결, 승인 });
  return { 편: 실, 방, 번호, 프로젝트: 의뢰.프로젝트, 컷표, 의뢰, 연결, 승인 };
}

// ───────── 서버 ─────────
/** 시험은 로컬 합성 서버로만 돌린다 — 로컬 주소가 아닌 값은 받지 않는다. */
function 서버주소() {
  const 값 = process.env.SYNK_PULSE_COMPANY_ORIGIN;
  if (!값) return undefined;
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(값)) 멈춘다('SYNK_PULSE_COMPANY_ORIGIN은 로컬 시험 서버 주소(http://127.0.0.1:포트)만 받습니다.');
  return 값;
}
async function 접속({ 제한ms = 0 } = {}) {
  const { connect } = require('./작업실예약.js'), origin = 서버주소();
  const 짧게 = 제한ms ? { retryDelays: [], fetchImpl: (주소, 값 = {}) => fetch(주소, { ...값, signal: 값.signal ? AbortSignal.any([값.signal, AbortSignal.timeout(제한ms)]) : AbortSignal.timeout(제한ms) }) } : {};
  return connect({ ...(origin ? { origin } : {}), ...짧게 });
}
/** 스스로 로그인한 세션은 끝에 닫는다. 넘겨받은 세션(SYNK_WORKSPACE_SESSION)은 남의 것이라 둔다. */
async function 접속해서(할일, 선택) {
  const ws = await 접속(선택);
  try { return await 할일(ws); } finally {
    if (!process.env.SYNK_WORKSPACE_SESSION) await ws.post('/api/logout', {}, { signal: AbortSignal.timeout(5000) }).catch(() => {});
  }
}
async function 프로젝트열기(ws, { 번호, 프로젝트 }) {
  if (!아이디꼴.test(프로젝트 || '')) 멈춘다('컷표 「의뢰.프로젝트」가 앱 프로젝트 번호 꼴이 아닙니다.');
  const { project } = await ws.get(`/api/client-projects/${프로젝트}/studio`);
  if (project?.id !== 프로젝트 || project.studio?.request?.number !== 번호) 멈춘다('컷표가 가리키는 앱 프로젝트가 이 주문이 아닙니다.', [`폴더 번호 ${번호}`, `앱 프로젝트의 번호 ${project?.studio?.request?.number || '없음'}`]);
  return project;
}
function 한국어만(project) {
  const 말 = project.translation?.locale || 'ko';
  if (말 !== 'ko') 멈춘다(`한국어 프로젝트만 됩니다(이 프로젝트의 손님 언어는 ${말}). 장면과 한 문장의 번역을 함께 싣는 일은 아직 없습니다.`);
}
// 이 도구가 앱에 보낼 수 있는 동작. 검수 요청 · 승인 · 돌려보내기 · 방향 · 모델 · 결제는 목록에 없어 부르지 못한다(계정이 대표여도 같다).
const 허용동작 = Object.freeze(['save_scene', 'reorder_scenes']);
function 앱(ws, 주문) {
  const 길 = `/api/client-projects/${주문.프로젝트}/studio`;
  return {
    읽기: () => 프로젝트열기(ws, 주문),
    쓰기: async (body) => {
      if (!허용동작.includes(body?.action)) throw new Error(`이 도구가 부르지 않는 동작입니다: ${body?.action}`);
      return (await ws.post(길, body)).project;
    },
    그림올리기: async (그림, revision) => {
      const r = await ws.fetch(`${ws.base}${길}/media`, { method: 'POST', redirect: 'error', body: 그림.속, signal: AbortSignal.timeout(180000),
        headers: ws.headers({ 'content-type': 그림.형식, 'x-file-name': encodeURIComponent(path.basename(그림.경로)), 'x-project-revision': String(revision) }) });
      return ws.parse(r, '그림 올리기');
    },
  };
}

// ───────── 옮김표: 컷 하나 → 장면 하나 ─────────
const 한도 = Object.freeze({ title: 160, description: 3000, narration: 1500, screenText: 1500 });
const 칸이름 = Object.freeze({ title: '제목', description: '설명', narration: '내레이션', screenText: '화면 글자', duration: '길이', visibility: '보이기', 그림: '그림' });
const 칸이 = (칸) => 칸이름[칸] + (칸 === 'screenText' || 칸 === 'duration' || 칸 === 'visibility' ? '가' : '이');
const 글칸들 = ['title', 'description', 'narration', 'screenText', 'duration', 'visibility'];
// 서버 pulse-studio.mjs text()와 같은 다듬기 · 같은 금지 글자
const 못쓰는글자 = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/;
const 다듬기 = (v) => (typeof v === 'string' ? v.trim() : '');
const 한줄로 = (v) => String(v).replace(/\s*[\r\n]+\s*/g, ' ').trim(); // 원고 · 글자 한 줄은 장면 칸에서도 한 줄이다(줄바꿈이 섞이면 한 줄의 일부가 따로 승인된 줄로 보인다)
const 수로 = (v) => { const n = typeof v === 'number' ? v : 글인가(v) ? Number(v.trim()) : NaN; return Number.isFinite(n) ? n : null; };
const 장면값 = (s) => ({ title: 다듬기(s.title), description: 다듬기(s.description), narration: 다듬기(s.narration), screenText: 다듬기(s.screenText), duration: s.duration, visibility: s.visibility });
const 값지문 = (값) => sha256(JSON.stringify(글칸들.map((칸) => 값[칸] ?? '')));
const 판기준이름 = (v) => (글인가(v) ? v.trim().replace(/__\d+$/, '') : '');
/** 토막 하나가 어느 판(영상 지시문 · 판 폴더)으로 구워지나 — 「판」이 없으면 컷 이름이다. */
const 토막판 = (줄) => 판기준이름(줄.판) || 줄.cut;
const 그림글 = (v) => (글인가(v) ? v.trim() : Array.isArray(v) ? (v.find(글인가) || '').trim() : '');
function 그림자리(글, 편) {
  const 푼 = 글 === '~' || /^~[\\/]/.test(글) ? path.join(os.homedir(), 글.slice(1)) : 글;
  return path.isAbsolute(푼) ? 푼 : path.join(편, 푼);
}
function 그림형식(속) {
  if (속.length > 8 && 속.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (속.length > 3 && 속[0] === 255 && 속[1] === 216 && 속[2] === 255) return 'image/jpeg';
  return '';
}
/** 「C4 2.0초부터 끝까지」 → C4. 맨 앞이 컷 이름이고 그 뒤가 빈칸 · 문장 부호로 끊길 때만 읽는다(C1을 C10으로, 「끝 화면」을 컷으로 읽지 않게). */
function 앞컷(글, 컷들) {
  const 말 = 다듬기(글);
  return [...컷들].sort((a, b) => b.length - a.length).find((컷) => 말.startsWith(컷) && /^(?:$|[\s,.:;·~(\[→])/.test(말.slice(컷.length))) || '';
}
/**
 * 컷표 → 장면 값. { 컷들: [{이름, 값, 토막들, 그림자리}], 탈: [{컷, 글}] } — 탈이 하나라도 있으면 올리지도 굽지도 않는다.
 * 그림이 참이면 컷마다 손님 그림(첫 토막의 정지/ 그림)도 읽어 지문을 단다(올리기 --그림 · 대조). 손님글확인이 참이면 빈 「손님글」도 탈이다(올리기).
 */
function 옮김표(컷표, { 편, 그림 = false, 손님글확인 = false } = {}) {
  const 탈 = [], 걸다 = (컷, 글) => 탈.push({ 컷, 글 });
  const 줄들 = Array.isArray(컷표.detail) ? 컷표.detail : [];
  const 컷들 = new Map(); let 앞 = '';
  if (!줄들.length) 걸다('표', '컷표 「detail」에 컷이 없습니다.');
  줄들.forEach((줄, i) => {
    if (!객체인가(줄) || !글인가(줄.cut)) { 걸다('표', `detail ${i + 1}번째 줄에 컷 이름(cut)이 없습니다.`); return; }
    if (줄.cut === '차례') 걸다(줄.cut, '「차례」는 --앱고침덮기에서 장면 차례를 뜻하는 말이라 컷 이름으로 쓸 수 없습니다.');
    if (!컷들.has(줄.cut)) 컷들.set(줄.cut, []);
    else if (앞 !== 줄.cut) 걸다(줄.cut, '같은 컷의 토막 사이에 다른 컷이 끼어 있습니다. 손님은 이 컷을 한 장면으로 봅니다 — 뒤 토막을 새 컷 이름으로 나눠 주세요.');
    컷들.get(줄.cut).push(줄); 앞 = 줄.cut;
  });
  const 이름들 = [...컷들.keys()], 말 = new Map(이름들.map((컷) => [컷, []])), 글 = new Map(이름들.map((컷) => [컷, []]));

  const 원고 = 컷표.소리?.원고;
  if (원고 !== undefined && 원고 !== null && !Array.isArray(원고)) 걸다('소리', '「소리.원고」가 목록이 아닙니다.');
  (Array.isArray(원고) ? 원고 : []).forEach((줄, i) => {
    let 컷, 한말;
    if (Array.isArray(줄) && 줄.length >= 2 && typeof 줄[0] === 'string' && typeof 줄.at(-1) === 'string' && 줄.slice(1, -1).every((v) => 수로(v) !== null)) [컷, 한말] = [줄[0].trim(), 줄.at(-1)];
    else if (객체인가(줄) && typeof 줄.컷 === 'string' && typeof 줄.글 === 'string') [컷, 한말] = [줄.컷.trim(), 줄.글];
    else { 걸다('소리', `원고 ${i + 1}번째 줄의 꼴을 읽을 수 없습니다 — [컷, 글], [컷, 초, 글], {컷, 글} 가운데 하나로 적어 주세요.`); return; }
    if (!글인가(한말)) return;
    if (!말.has(컷)) { 걸다('소리', `원고 ${i + 1}번째 줄 「${한줄로(한말).slice(0, 40)}」이 붙을 컷이 없습니다(적힌 컷 「${컷}」).`); return; }
    말.get(컷).push(한줄로(한말));
  });
  const 글자 = 컷표.글자;
  if (글자 !== undefined && 글자 !== null && !Array.isArray(글자)) 걸다('글자', '「글자」가 목록이 아닙니다.');
  (Array.isArray(글자) ? 글자 : []).forEach((줄, i) => {
    if (!객체인가(줄)) { 걸다('글자', `글자 ${i + 1}번째 줄이 객체({글, 컷, …})가 아닙니다.`); return; }
    if (!글인가(줄.글)) return;
    const 컷 = 글인가(줄.컷) ? 줄.컷.trim() : 앞컷(줄.어디, 이름들);
    if (!글.has(컷)) { 걸다('글자', `글자 「${한줄로(줄.글).slice(0, 40)}」이 어느 컷에 뜨는지 모릅니다 — 「글자[].컷」에 처음 뜨는 컷 이름을 적어 주세요(지금 ${글인가(줄.컷) ? `컷 「${줄.컷}」` : `어디 「${다듬기(줄.어디)}」`}).`); return; }
    글.get(컷).push(한줄로(줄.글));
  });

  const 정지 = 편 ? 실경로(path.join(편, '정지')) : '', 받음 = 편 ? 실경로(path.join(편, '받음')) : '';
  const 나온 = 이름들.map((이름) => {
    const 토막들 = 컷들.get(이름), 첫 = 토막들[0];
    for (const 줄 of 토막들.slice(1)) if (글인가(줄.손님글) || 글인가(줄.손님제목)) { 걸다(이름, '둘째 토막부터는 「손님글」과 「손님제목」을 적지 않습니다 — 첫 토막에만 적어 주세요.'); break; }
    const 초 = 토막들.map((줄) => 수로(줄.dur)), 길이 = 초.every((n) => n !== null) ? Math.round(초.reduce((a, b) => a + b, 0) * 1000) / 1000 : null;
    if (길이 === null || 길이 < 0.1 || 길이 > 600) 걸다(이름, '「dur」의 합이 0.1초에서 600초 사이가 아닙니다.');
    const 값 = { title: 다듬기(첫.손님제목) || 다듬기(첫.line), description: 다듬기(첫.손님글), narration: 말.get(이름).join('\n'), screenText: 글.get(이름).join('\n'), duration: 길이, visibility: 'customer' };
    if (!값.title) 걸다(이름, '장면 제목이 비었습니다 — 「손님제목」이나 「line」을 적어 주세요.');
    if (손님글확인 && !값.description) 걸다(이름, '「손님글」이 비었습니다 — 손님에게 보일 장면 설명 한두 문장을 적어 주세요.');
    for (const [칸, 최대] of Object.entries(한도)) {
      if (값[칸].length > 최대) 걸다(이름, `${칸이(칸)} ${최대}자를 넘습니다(${값[칸].length}자).`);
      if (못쓰는글자.test(값[칸])) 걸다(이름, `${칸이름[칸]}에 앱이 받지 않는 제어 글자가 있습니다.`);
    }
    const 컷 = { 이름, 값, 토막들, 그림자리: '' };
    if (편) 그림보기(컷, { 편, 정지, 받음, 그림, 걸다 });
    return 컷;
  });
  return { 컷들: 나온, 탈 };
}
/** 한 컷의 그림 — 첫 토막의 정지/ 그림 하나가 「손님 그림」이다. 둘째 토막부터는 같은 그림이거나 받음/ 이어 받기 그림만 된다. */
function 그림보기(컷, { 편, 정지, 받음, 그림, 걸다 }) {
  let 손님 = '';
  컷.토막들.forEach((줄, i) => {
    const 적힌 = 그림글(줄.시작그림);
    if (!적힌) { if (!i && 그림) 걸다(컷.이름, '첫 토막에 「시작그림」이 없습니다 — 정지/ 안의 그림을 적어 주세요.'); return; }
    const 실 = 실경로(그림자리(적힌, 편)), 정지안 = 안인가(정지, 실), 받음안 = 안인가(받음, 실);
    if (!정지안 && !받음안) { 걸다(컷.이름, `시작 그림이 이 편의 정지/나 받음/ 밖에 있습니다: ${적힌}`); return; }
    if (!그림) return;
    if (!i) {
      if (!정지안) { 걸다(컷.이름, `첫 토막은 정지/ 안의 그림으로 시작해야 합니다(지금 ${적힌}) — 손님이 보는 그림이기 때문입니다.`); return; }
      손님 = 실;
    } else if (정지안 && 실 !== 손님) 걸다(컷.이름, `한 컷에 정지/ 그림이 둘입니다(${path.basename(손님) || '없음'}, ${path.basename(실)}) — 손님은 장면마다 그림 한 장만 봅니다. 컷을 나눠 주세요.`);
  });
  if (!그림 || !손님) return;
  let 속; try { 속 = fs.readFileSync(손님); } catch { 걸다(컷.이름, `시작 그림 파일이 없습니다: ${path.relative(편, 손님)}`); return; }
  const 형식 = 그림형식(속);
  if (!형식) { 걸다(컷.이름, `시작 그림은 PNG나 JPEG여야 앱에 올릴 수 있습니다: ${path.relative(편, 손님)}`); return; }
  if (속.length > 100 * 1024 * 1024) { 걸다(컷.이름, '시작 그림이 100MB를 넘습니다.'); return; }
  컷.그림자리 = 손님; 컷.그림 = { 경로: 손님, 속, 형식, 지문: sha256(속) };
}
const 탈줄 = (탈) => 탈.map((x) => `${x.컷}: ${x.글}`);

// ───────── 연결 기록 ─────────
const 빈기록 = (주문, 서버) => ({ 서버, 프로젝트: 주문.프로젝트, 번호: 주문.번호, 컷: {}, 보내는중: {} });
const 자료지문 = (project, id) => (id && (project.studio.assets || []).find((a) => a.id === id)?.sha256) || null;
const 장면찾기 = (project, id) => (project.studio.scenes || []).find((s) => s.id === id) || null;
const 장면그림 = (s) => s.assetId || (s.imageUrl ? `주소:${s.imageUrl}` : null);
const 장면줄 = (s) => `${s.id} 「${s.title}」 ${s.visibility === 'customer' ? '손님에게 보임' : '안 보임'} · r${s.revision}`;
/** 앞 실행이 끊긴 자리를 서버의 지금 장면과 맞춘다. 사람이 손댔는지 가릴 수 없는 것만 멈춘다. */
const 새장면후보 = (project, 기록, 중) => { const 이은 = new Set(Object.values(기록.컷).map((칸) => 칸.sceneId)); return (project.studio.scenes || []).filter((s) => !중.앞장면들.includes(s.id) && !이은.has(s.id)); };
function 복구(project, 기록, 이을컷들) {
  const 멈춤 = [], 알림 = [];
  for (const [이름, 중] of Object.entries(기록.보내는중)) {
    if (이을컷들.has(이름)) { delete 기록.보내는중[이름]; continue; }
    const 같나 = (s) => 값지문(장면값(s)) === 중.값지문 && (s.assetId || null) === (중.그림assetId || null) && (s.imageUrl || '') === (중.그림주소 || '');
    const 잇는다 = (s) => { 기록.컷[이름] = { sceneId: s.id, revision: s.revision, 값지문: 중.값지문, 그림: 중.그림 || null }; delete 기록.보내는중[이름]; 알림.push(`${이름}: 앞 실행의 저장이 앱에 들어간 것을 확인해 이었습니다.`); };
    if (중.sceneId) {
      const s = 장면찾기(project, 중.sceneId);
      if (s && s.revision === 중.앞revision + 1 && 같나(s)) 잇는다(s);
      else delete 기록.보내는중[이름]; // 요청이 닿지 않았거나(평소처럼 다시 보낸다) 사람이 고쳤다(장면 revision이 달라 아래 판정이 멈춘다)
      continue;
    }
    const 후보 = 새장면후보(project, 기록, 중);
    if (!후보.length) continue; // 요청이 뒤늦게 들어올 수 있다 — 흔적을 두고, 새로 보내기 바로 앞에서 다시 본다(한장면). 컷표에서 뺀 컷도 같다: 늦게 들어온 장면을 다음 실행이 이어 숨긴다
    if (후보.length === 1 && 같나(후보[0])) 잇는다(후보[0]);
    else 멈춤.push(`${이름}: 새 장면을 보내다 끊겼는데 어느 장면이 그것인지 알 수 없습니다. 맞는 장면을 --잇기 <장면 id>=${이름}로 이어 주세요(모두 아니면 --잇기 새로=${이름}). 후보: ${후보.map(장면줄).join(' / ')}`);
  }
  return { 멈춤, 알림 };
}
/** 사람이 장면 id와 컷을 짝지어 준 것. 이은 장면은 아직 맞춰 보지 않은 것으로 둔다(revision null) — 값이 다르면 앱에서 고친 장면과 똑같이 멈춘다. */
function 이어적기(project, 기록, 잇기, 컷이름들, 끊긴들 = []) {
  const 탈 = [], 본 = new Set();
  for (const { 장면, 컷 } of 잇기) {
    if (!컷이름들.includes(컷) && !끊긴들.includes(컷)) { 탈.push(`--잇기의 「${컷}」은 컷표에 없는 컷입니다.`); continue; }
    if (본.has(컷)) { 탈.push(`--잇기에 「${컷}」이 두 번 있습니다.`); continue; }
    본.add(컷);
    if (장면 === '새로') continue;
    if (!장면찾기(project, 장면)) { 탈.push(`--잇기의 장면 ${장면}을 앱에서 찾지 못했습니다.`); continue; }
    if (기록.컷[컷]?.sceneId !== 장면) { 기록.컷[컷] = { sceneId: 장면, revision: null, 값지문: null, 그림: null }; delete 기록.차례; } // 사람이 둔 장면이 섞이면 앞서 맞춘 차례로는 사람이 옮긴 것을 가리지 못한다
  }
  const 주인 = new Map();
  for (const [컷, 칸] of Object.entries(기록.컷)) { if (주인.has(칸.sceneId)) 탈.push(`장면 ${칸.sceneId} 하나에 컷 둘(${주인.get(칸.sceneId)}, ${컷})이 이어집니다.`); 주인.set(칸.sceneId, 컷); }
  if (탈.length) 멈춘다('--잇기를 다시 봐 주세요. 아무것도 바꾸지 않았습니다.', 탈);
}

// ───────── 올리기 ─────────
const 짧게 = (v) => { const 글 = String(v ?? '').replace(/\s+/g, ' '); return 글.length > 60 ? 글.slice(0, 60) + '…' : 글 || '(비어 있음)'; };
/** 컷 하나를 앱 장면과 견준다 → { 상태: 새로 | 그대로 | 받아들임 | 바뀜 | 앱에서 고침, 칸들, 장면 }. */
function 판정(컷, project, 칸, { 그림, 덮기 }) {
  if (!칸) return { 상태: '새로', 칸들: [], 장면: null };
  const 장면 = 장면찾기(project, 칸.sceneId);
  if (!장면) 멈춘다(`${컷.이름}: 연결 기록의 장면을 앱에서 찾지 못했습니다(${칸.sceneId}).`);
  const 지금 = 장면값(장면), 칸들 = 글칸들.filter((k) => 지금[k] !== 컷.값[k]);
  const 그림같음 = !그림 || (!!장면.assetId && 자료지문(project, 장면.assetId) === 컷.그림.지문);
  if (!그림같음) 칸들.push('그림');
  const 고침 = 장면.revision !== 칸.revision;
  if (!칸들.length) return { 상태: 고침 || (그림 && 칸.그림?.assetId !== 장면.assetId) ? '받아들임' : '그대로', 칸들, 장면 };
  // 장면 revision이 다르면 누군가 직원 화면에서 저장한 것이다. 그림은 글만 올리는 동안 사람이 바꿔 둔 것을 나중에 덮지 않게 자료 id로 한 번 더 본다.
  const 사람그림 = !그림같음 && 장면그림(장면) !== (칸.그림?.assetId || null);
  if ((고침 || 사람그림) && !덮기) return { 상태: '앱에서 고침', 칸들, 장면 };
  return { 상태: '바뀜', 칸들, 장면 };
}
function 숨김판정(project, 칸, 덮기) {
  const 장면 = 장면찾기(project, 칸.sceneId);
  if (!장면) return { 상태: '그대로', 장면: null };
  // 숨긴 뒤 사람이 글을 고쳤으면 기록을 맞추지 않는다 — 컷이 컷표로 돌아올 때 「앱에서 고침」으로 멈춰야 그 글을 덮지 않는다
  if (장면.visibility === 'internal') return { 상태: 장면.revision === 칸.revision || ![장면값(장면), { ...장면값(장면), visibility: 'customer' }].some((값) => 값지문(값) === 칸.값지문) ? '그대로' : '받아들임', 장면 }; // 직원이 먼저 숨기기만 한 것도 글은 올린 그대로다
  return { 상태: (장면.revision !== 칸.revision || 장면그림(장면) !== (칸.그림?.assetId || null)) && !덮기 ? '앱에서 고침' : '숨김', 장면 }; // 글만 올리는 동안 사람이 바꿔 둔 그림도 고친 것이다
}
const 같은목록 = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
function 차례보기(project, 기록, 컷들) {
  const 지금 = (project.studio.scenes || []).map((s) => s.id), 컷장면 = 컷들.map((컷) => 기록.컷[컷.이름]?.sceneId).filter((id) => id && 지금.includes(id));
  const 바라는 = [...컷장면, ...지금.filter((id) => !컷장면.includes(id))];
  // 도구가 맞춘 적이 없는 차례(--잇기로 이은 장면)는 사람이 둔 것이다 — 컷표와 다르면 바꾸기 전에 묻는다
  const 맞음 = 같은목록(지금, 바라는), 옮김 = !맞음 && (기록.차례 ? !같은목록(지금.slice(0, 기록.차례.length), 기록.차례) : 컷장면.length > 0);
  return { 앱차례: 지금, 바라는, 맞음, 사람옮김: 옮김 };
}
/** 앱과 견줘 무엇을 할지 정한다(앱에 쓰지 않는다). */
function 올릴계획(project, 옮김, 기록, { 그림 = false, 덮기 = [] } = {}) {
  const 이름들 = 옮김.컷들.map((컷) => 컷.이름), 멈춤 = [];
  const 컷 = 옮김.컷들.map((한) => {
    const r = 판정(한, project, 기록.컷[한.이름], { 그림, 덮기: 덮기.includes(한.이름) });
    if (r.상태 === '앱에서 고침') 멈춤.push(`${한.이름}: 앱에서 사람이 고쳤습니다 — ${r.칸들.map((k) => (k === '그림' ? '그림이 다름' : `${칸이름[k]} 앱 「${짧게(장면값(r.장면)[k])}」 / 컷표 「${짧게(한.값[k])}」`)).join(', ')}. 앱 값을 컷표에 옮겨 적거나, 컷표 값으로 덮으려면 --앱고침덮기 ${한.이름}`);
    return { 이름: 한.이름, ...r };
  });
  const 숨길 = Object.entries(기록.컷).filter(([이름]) => !이름들.includes(이름)).map(([이름, 칸]) => {
    const r = 숨김판정(project, 칸, 덮기.includes(이름));
    if (r.상태 === '앱에서 고침') 멈춤.push(`${이름}: 컷표에서 빠져 숨겨야 하는데 앱에서 사람이 고친 장면입니다. 그대로 숨기려면 --앱고침덮기 ${이름}`);
    return { 이름, ...r };
  });
  const 이은 = new Set(Object.values(기록.컷).map((칸) => 칸.sceneId)), 앱에만 = (project.studio.scenes || []).filter((s) => !이은.has(s.id));
  const 차례 = 차례보기(project, 기록, 옮김.컷들);
  if (차례.사람옮김 && !덮기.includes('차례')) {
    const 이름 = (id) => Object.entries(기록.컷).find(([, 칸]) => 칸.sceneId === id)?.[0] || `(앱에만) ${장면찾기(project, id)?.title || id}`;
    멈춤.push(`차례: 앱에서 사람이 ${기록.차례 ? '장면 차례를 바꿨습니다' : '둔 장면 차례가 컷표와 다릅니다'} — 앱 ${차례.앱차례.map(이름).join(' → ')} / 컷표 ${차례.바라는.map(이름).join(' → ')}. 컷표 차례로 되돌리려면 --앱고침덮기 차례`);
  }
  return { 컷, 숨길, 앱에만, 차례, 멈춤 };
}
/** 저장 하나 — 프로젝트를 새로 읽어 다시 견주고, 「보내는중」을 먼저 적고, 응답에서 받은 장면 revision을 적는다. 409로 다른 저장이 끼었으면 한 번만 다시 견준다. */
async function 한장면(서버, 기록, 남기기, 이름, 고르기) {
  const 끊긴 = 기록.보내는중[이름]; // 앞 실행이 새 장면을 보내다 끊긴 흔적
  for (let 번 = 0; ; 번++) {
    let project = await 서버.읽기();
    const 할일 = await 고르기(project);
    if (!할일) return project;
    if (끊긴 && !끊긴.sceneId && !할일.장면 && 새장면후보(project, 기록, 끊긴).length) 멈춘다(`${이름}: 앞 실행에서 보낸 새 장면이 뒤늦게 앱에 들어온 것 같아 겹쳐 만들지 않고 멈췄습니다. 미리 보기부터 다시 돌려 주세요.`);
    const 부딪힘 = async (오류) => 오류.status === 409 && 번 === 0 && (await 서버.읽기()).revision !== project.revision;
    let { 값, 장면, 그림 } = 할일, assetId = 장면?.assetId || null, 그림칸 = 기록.컷[이름]?.그림 || null;
    if (그림) {
      let 자료 = (project.studio.assets || []).find((a) => a.sha256 === 그림.지문);
      if (!자료) {
        try { const r = await 서버.그림올리기(그림, project.revision); 자료 = r.asset; project = { ...project, revision: r.project.revision }; } catch (오류) { if (await 부딪힘(오류)) continue; throw 오류; }
        if (자료.sha256 && 자료.sha256 !== 그림.지문) 멈춘다(`${이름}: 앱이 받은 그림이 보낸 그림과 다릅니다. 장면은 저장하지 않았습니다.`);
      }
      assetId = 자료.id; 그림칸 = { 지문: 그림.지문, assetId };
    }
    const 앞장면들 = (project.studio.scenes || []).map((s) => s.id);
    const 그림주소 = (!그림 && 장면?.imageUrl) || '';
    기록.보내는중[이름] = { sceneId: 장면?.id || null, 앞revision: 장면?.revision ?? null, 앞장면들, 값지문: 값지문(값), 그림assetId: assetId, 그림주소, 그림: 그림칸 };
    남기기();
    const body = { action: 'save_scene', revision: project.revision, ...(장면 ? { id: 장면.id } : {}), title: 값.title, description: 값.description, narration: 값.narration, screenText: 값.screenText, duration: 값.duration, visibility: 값.visibility,
      ...(assetId ? { assetId } : {}), ...(그림주소 ? { imageUrl: 그림주소 } : {}) };
    let 뒤;
    try { 뒤 = await 서버.쓰기(body); } catch (오류) { if (await 부딪힘(오류)) { if (끊긴) 기록.보내는중[이름] = 끊긴; else delete 기록.보내는중[이름]; 남기기(); continue; } throw 오류; }
    const 저장 = 장면 ? 장면찾기(뒤, 장면.id) : 뒤.studio.scenes.find((s) => !앞장면들.includes(s.id));
    기록.컷[이름] = { sceneId: 저장.id, revision: 저장.revision, 값지문: 값지문(장면값(저장)), 그림: 그림칸 };
    if (!기록.차례 || 같은목록(앞장면들.slice(0, 기록.차례.length), 기록.차례)) 기록.차례 = 뒤.studio.scenes.map((s) => s.id); // 중간에 끊겨도 그 뒤 사람이 옮긴 차례를 알아본다. 이미 사람이 옮긴 차례는 적지 않는다
    delete 기록.보내는중[이름]; 기록.올린때 = new Date().toISOString();
    남기기();
    return 뒤;
  }
}
async function 올려쓰기(서버, 옮김, 기록, 계획, { 그림, 덮기, 남기기 }) {
  // 덮기는 미리 보기에서 본 그 장면에만 듣는다 — 보는 사이 또 고쳤으면 다시 멈춘다
  const 본판 = new Map([...계획.컷, ...계획.숨길].map((x) => [x.이름, x.장면?.revision]));
  const 덮나 = (이름, project) => 덮기.includes(이름) && 장면찾기(project, 기록.컷[이름]?.sceneId)?.revision === 본판.get(이름);
  const 받아들이기 = (이름, 장면, 그림칸) => { 기록.컷[이름] = { ...기록.컷[이름], revision: 장면.revision, 값지문: 값지문(장면값(장면)), ...(그림칸 ? { 그림: 그림칸 } : {}) }; 남기기(); };
  기록.차례 ||= 계획.차례.앱차례;
  남기기();
  for (const 할 of 계획.컷) {
    const 컷 = 옮김.컷들.find((x) => x.이름 === 할.이름);
    if (할.상태 === '그대로') continue;
    await 한장면(서버, 기록, 남기기, 컷.이름, (project) => {
      const r = 판정(컷, project, 기록.컷[컷.이름], { 그림, 덮기: 덮나(컷.이름, project) });
      if (r.상태 === '앱에서 고침') 멈춘다(`${컷.이름}: 올리는 사이 앱에서 사람이 고쳐 여기서 멈췄습니다. 여기까지 올린 컷은 기록에 남았습니다 — 미리 보기부터 다시 돌려 주세요.`);
      if (r.상태 === '그대로') return null;
      if (r.상태 === '받아들임') { 받아들이기(컷.이름, r.장면, 그림 ? { 지문: 컷.그림.지문, assetId: r.장면.assetId } : null); return null; }
      return { 값: 컷.값, 장면: r.장면, 그림: 그림 ? 컷.그림 : null };
    });
  }
  for (const 할 of 계획.숨길) {
    if (할.상태 === '그대로') continue;
    await 한장면(서버, 기록, 남기기, 할.이름, (project) => {
      const r = 숨김판정(project, 기록.컷[할.이름], 덮나(할.이름, project));
      if (r.상태 === '앱에서 고침') 멈춘다(`${할.이름}: 숨기는 사이 앱에서 사람이 고쳐 여기서 멈췄습니다 — 미리 보기부터 다시 돌려 주세요.`);
      if (r.상태 === '그대로') return null;
      if (r.상태 === '받아들임') { 받아들이기(할.이름, r.장면); return null; }
      return { 값: { ...장면값(r.장면), visibility: 'internal' }, 장면: r.장면, 그림: null }; // 글과 그림은 앱의 지금 값을 그대로 다시 보낸다
    });
  }
  for (let 번 = 0; ; 번++) {
    const project = await 서버.읽기(), 차례 = 차례보기(project, 기록, 옮김.컷들);
    let 끝 = 차례.앱차례;
    if (!차례.맞음) {
      const 본차례 = 계획.차례.앱차례, 덮기됨 = 덮기.includes('차례') && 같은목록(차례.앱차례.slice(0, 본차례.length), 본차례);
      if (차례.사람옮김 && !덮기됨) 멈춘다('올리는 사이 앱에서 사람이 장면 차례를 바꿔 차례는 맞추지 않았습니다. 장면은 모두 올라갔습니다 — 미리 보기부터 다시 돌려 주세요.');
      try { 끝 = (await 서버.쓰기({ action: 'reorder_scenes', revision: project.revision, ids: 차례.바라는 })).studio.scenes.map((s) => s.id); } catch (오류) { if (오류.status === 409 && 번 === 0 && (await 서버.읽기()).revision !== project.revision) continue; throw 오류; }
    }
    기록.차례 = 끝; 기록.올린때 = new Date().toISOString(); 남기기();
    return;
  }
}
/** 검사기가 낸 줄에서 걸림만 뽑는다. 끝 코드(0 통과 · 1 걸림 · 2 확인)와 줄이 맞아야 끝까지 돈 검사다. */
function 검사답(r) {
  let 줄들 = null; try { 줄들 = JSON.parse(r.stdout); } catch { /* 아래에서 멈춘다 */ }
  const 있나 = (등급) => 줄들.some((x) => x?.등급 === 등급);
  if (!Array.isArray(줄들) || !줄들.every((x) => ['걸림', '확인', '주의', '알림', '통과'].includes(x?.등급)) || r.코드 !== (있나('걸림') ? 1 : 있나('확인') ? 2 : 0)) return [`컷표 검사를 돌리지 못했습니다(끝 코드 ${r.코드}): ${String(r.stderr || r.stdout || '').trim().slice(-300)}`];
  return 줄들.filter((x) => x.등급 === '걸림').map((x) => `[${x.항목}] ${x.컷}: ${x.글}`);
}
/** 컷표 검사(표 단계) — 걸림이 있으면 [글…]. 굽기 전 검사의 손님승인은 --지시문 때만 돌아 서로 부르지 않는다.
 *  기다리는 동안 이벤트 고리를 막지 않는다 — 막으면 그사이 서버가 닫은 연결을 다시 집어 다음 요청이 끊긴다. */
async function 컷표검사(편, { 실행 = false } = {}) {
  const 임시 = fs.mkdtempSync(path.join(편, '검사중-')); // 손님 자료라 편 폴더 안에만 잠깐 둔다
  try {
    const r = await new Promise((끝) => execFile(process.env.SYNK_PYTHON || 'python', ['-I', '-X', 'utf8', path.join(__dirname, '컷연속성검사.py'), path.join(편, '컷표.json'), '--출력', 임시, '--json'],
      { encoding: 'utf8', windowsHide: true, timeout: 300000, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...(실행 ? {} : { SYNK_검사이력: '끔' }) } }, (오류, stdout, stderr) => 끝({ 코드: 오류 ? 오류.code ?? 오류.signal ?? 오류.message : 0, stdout, stderr })));
    return 검사답(r);
  } finally { fs.rmSync(임시, { recursive: true, force: true }); }
}
/** 읽은 뒤 컷표.json이 바뀌었으면 멈춘다 — 옛 컷 이름으로 연결 기록을 쓰지 않게 */
function 컷표그대로(주문) { if (JSON.stringify(JSON읽기(path.join(주문.편, '컷표.json'))) !== JSON.stringify(주문.컷표)) 멈춘다('검사하는 사이 컷표.json이 바뀌어 아무것도 쓰지 않았습니다. 다시 돌려 주세요.'); }
const 올리기 = async (ws, 편경로, 선택 = {}) => (선택.실행 ? 한번에(편열기(편경로).번호, () => 올린다(ws, 편경로, 선택)) : 올린다(ws, 편경로, 선택));
async function 올린다(ws, 편경로, { 그림 = false, 실행 = false, 덮기 = [], 잇기 = [], 검사 = 컷표검사 } = {}) {
  const 주문 = 편열기(편경로), 옮김 = 옮김표(주문.컷표, { 편: 주문.편, 그림, 손님글확인: true });
  if (옮김.탈.length) 멈춘다('컷표에 고칠 것이 있어 아무것도 올리지 않았습니다.', 탈줄(옮김.탈));
  const 걸림 = await 검사(주문.편, { 실행 });
  if (걸림.length) 멈춘다('컷표 검사에 걸림이 있어 아무것도 올리지 않았습니다.', 걸림);
  const 서버 = 앱(ws, 주문), project = await 서버.읽기();
  한국어만(project);
  if (주문.연결 && 주문.연결.서버 !== ws.base) 멈춘다('연결 기록의 서버와 지금 서버가 다릅니다.', [`기록 ${주문.연결.서버}`, `지금 ${ws.base}`]);
  const 장면들 = project.studio.scenes || [];
  if (!주문.연결 && 장면들.length && !잇기.length) 멈춘다('이 편에는 연결 기록(앱연결.json)이 없는데 앱에 장면이 이미 있습니다. 새로 만들지 않고 멈춥니다. 컷에 이을 장면을 --잇기 <장면 id>=C1로 적어 주세요(새로 만들 컷만 있으면 --잇기 새로=C1).', 장면들.map(장면줄));
  const 기록 = structuredClone(주문.연결 || 빈기록(주문, ws.base)); 기록.컷 ||= {}; 기록.보내는중 ||= {};
  const 이름들 = 옮김.컷들.map((컷) => 컷.이름), 끊긴들 = Object.keys(기록.보내는중), 풀이 = 복구(project, 기록, new Set(잇기.map((x) => x.컷)));
  이어적기(project, 기록, 잇기, 이름들, 끊긴들);
  for (const 이름 of 덮기) if (이름 !== '차례' && !기록.컷[이름]) 멈춘다(`--앱고침덮기의 「${이름}」은 연결 기록에 없는 컷입니다.`);
  const 계획 = 풀이.멈춤.length ? null : 올릴계획(project, 옮김, 기록, { 그림, 덮기 });
  const 결과 = { 번호: 주문.번호, 편: 주문.편, 실행: false, 그림, 계획, 알림: 풀이.알림, 멈춤: [...풀이.멈춤, ...(계획?.멈춤 || [])], 결제확인: project.studio.request.payment?.status === 'confirmed' };
  const 남기기 = () => JSON쓰기(path.join(주문.편, '앱연결.json'), 기록);
  if (실행) 컷표그대로(주문); // 검사기는 파일을 다시 읽는다 — 검사한 것과 올리는 것이 같아야 한다. 기록을 처음 쓰기 전에 본다
  if (결과.멈춤.length) { if (실행 && 잇기.length && !풀이.멈춤.length) 남기기(); return 결과; } // 사람이 이어 준 짝은 남긴다 — 다음 명령에서 덮을지만 정하면 된다
  if (!실행) return 결과;
  await 올려쓰기(서버, 옮김, 기록, 계획, { 그림, 덮기, 남기기 });
  return { ...결과, 실행: true, 기록 };
}
function 올리기보이기(r, 출력) {
  const 센 = {}; for (const x of [...(r.계획?.컷 || []), ...(r.계획?.숨길 || [])]) 센[x.상태] = (센[x.상태] || 0) + 1;
  출력(`${r.번호} · ${path.basename(r.편)} · ${r.실행 ? '올렸습니다' : '미리 보기(아무것도 보내지 않음)'}${r.그림 ? ' · 그림까지' : ' · 글만'}`);
  for (const 글 of r.알림) 출력(`  ${글}`);
  for (const x of r.계획?.컷 || []) 출력(`  ${x.이름}  ${x.상태 === '받아들임' ? '그대로(앱 값이 컷표와 같아 기록만 맞춤)' : x.상태}${x.상태 === '바뀜' ? `(${x.칸들.map((k) => 칸이름[k]).join(', ')})` : ''}`);
  for (const x of r.계획?.숨길 || []) 출력(`  ${x.이름}  ${x.상태 === '숨김' ? '숨김(컷표에서 빠져 손님에게 안 보이게 내림)' : `컷표에 없음 · ${x.상태 === '앱에서 고침' ? '앱에서 고침' : '이미 숨김'}`}`);
  for (const s of r.계획?.앱에만 || []) 출력(`  앱에만 있음  ${장면줄(s)}${s.visibility === 'customer' ? ' ← 다음 판에 함께 나갑니다' : ''}`);
  if (r.계획 && !r.실행 && !r.계획.차례.맞음 && !r.계획.차례.사람옮김) 출력('  차례를 컷표대로 맞춥니다');
  if (r.멈춤.length) { 출력('[멈춤] 아무것도 보내지 않았습니다.'); for (const 글 of r.멈춤) 출력(`  · ${글}`); return; }
  if (!r.결제확인 && r.그림) 출력('  결제 확인 전이라 장면 이미지 판은 아직 손님에게 보낼 수 없습니다(그림은 올라갑니다).');
  if (!r.실행) 출력(Object.keys(센).every((k) => k === '그대로') && r.계획.차례.맞음 ? '바뀐 것이 없습니다.' : '이대로 올리려면 --실행을 붙입니다.');
  else 출력(r.계획.앱에만.length ? '앱에만 있는 장면을 어떻게 할지 정한 뒤 직원 화면에서 검수를 요청합니다.' : '직원 화면에서 손님 화면 그대로 본 뒤 검수를 요청합니다.');
}

// ───────── 의견 ─────────
async function 의견(ws, 편경로) {
  const 주문 = 편열기(편경로), project = await 프로젝트열기(ws, 주문), request = project.studio.request;
  const 컷이름 = new Map(Object.entries(주문.연결?.컷 || {}).map(([이름, 칸]) => [칸.sceneId, 이름]));
  const 판들 = (request.rounds || []).map((판) => {
    const 장면이름 = new Map((판.scenes || []).map((s) => [s.id, 컷이름.get(s.id) || `「${s.title}」`]));
    const 말 = (project.studio.sceneReviews || []).filter((r) => r.author === 'customer' && r.round === 판.round);
    const 사본 = { 판: 판.round, 종류: 판.kind, 한문장: 판.oneLine, 보낸때: 판.sentAt, 장면: (판.scenes || []).map((s) => ({ 컷: 장면이름.get(s.id), sceneId: s.id, sceneRevision: s.revision, 제목: s.title || '', 설명: s.description || '', 내레이션: s.narration || '', 화면글자: s.screenText || '', 길이: s.duration, assetId: s.assetId || '' })) };
    const 모음 = { 판: 판.round, 종류: 판.kind, 의견때: 판.feedbackAt || '', 승인때: 판.approvedAt || '', 컷: 말.map((r) => ({ 컷: 장면이름.get(r.sceneId) || `「${r.title || r.sceneId}」`, sceneId: r.sceneId, 상태: r.status, 글: r.text || '' })), 칸: (판.parts || []).map((p) => ({ 칸: p.part, 상태: p.status, 글: p.text || '' })) };
    return { 사본, 모음 };
  });
  링크없음(주문.방);
  for (const 폴더 of ['손님의견', '손님판']) if (판들.length) fs.mkdirSync(path.join(주문.편, 폴더), { recursive: true });
  for (const { 사본, 모음 } of 판들) { JSON쓰기(path.join(주문.편, '손님판', `판${사본.판}.json`), 사본); JSON쓰기(path.join(주문.편, '손님의견', `판${모음.판}.json`), 모음); }
  return { 번호: 주문.번호, 편: 주문.편, 판들: 판들.map((x) => x.모음) };
}
function 의견보이기(r, 출력) {
  if (!r.판들.length) { 출력(`${r.번호} · 아직 손님에게 보낸 판이 없습니다.`); return; }
  const 상태말 = { changes: '고쳐 주세요', confirmed: '좋아요' };
  for (const 판 of r.판들) {
    출력(`${판.판}판(${판.종류 === 'images' ? '장면 이미지' : '글 콘티'})${판.승인때 ? ' · 승인함' : 판.의견때 ? ' · 의견 받음' : ' · 아직 답 없음'}`);
    for (const x of [...판.컷, ...판.칸.map((p) => ({ ...p, 컷: p.칸 }))]) 출력(`  ${x.컷}  ${상태말[x.상태] || x.상태}${x.글 ? `: ${x.글}` : ''}`);
  }
  출력(`→ ${path.join(r.편, '손님의견')}`);
}

// ───────── 대조 ─────────
const 걸 = (컷, 글) => ({ 컷, 등급: '걸림', 글 }), 주의 = (컷, 글) => ({ 컷, 등급: '주의', 글 }), 알림 = (컷, 글) => ({ 컷, 등급: '알림', 글 });
const 제작판 = (request) => (request.rounds || []).find((r) => r.round === request.approvedRound && r.kind === 'images' && r.approvedAt) || null;
/** 서버의 지금 상태 — 결제, 제작을 시작한 승인 판, 그보다 뒤에 나가 있거나 기다리는 판. 승인(굳힌 파일)이 있으면 같은 판인지도 본다. */
function 서버상태(project, 승인, 서버) {
  const request = project.studio.request, 줄 = [], 판 = 제작판(request);
  if (승인 && 승인.서버 !== 서버) 줄.push(걸('판', `손님승인.json은 다른 서버(${승인.서버})의 기록입니다 — 대조를 다시 돌려 주세요.`));
  if (project.stage === 'archived') 줄.push(걸('주문', '보관된 프로젝트입니다. 굽지 않습니다.'));
  if (request.payment?.status !== 'confirmed') 줄.push(걸('결제', '결제가 확인 상태가 아닙니다. 굽지 않습니다.'));
  if (!판) 줄.push(걸('판', '손님이 장면 이미지 판을 승인하기 전입니다. 승인한 뒤 「대조」를 돌려 주세요.'));
  else if (승인 && 승인.판 !== 판.round) 줄.push(걸('판', `손님이 ${판.round}판을 승인했는데 굳힌 것은 ${승인.판}판입니다 — 대조를 다시 돌려 주세요.`));
  const 기준 = 판?.round ?? 0, 뒤 = (request.rounds || []).filter((r) => r.round > 기준).at(-1);
  if (판 && 뒤) 줄.push(걸('판', `승인한 ${기준}판 뒤에 ${뒤.round}판(${뒤.kind === 'images' ? '장면 이미지' : '글 콘티'})이 손님에게 나가 있습니다.${뒤.kind === 'images' ? ' 손님이 승인하면 대조를 다시 돌려 주세요.' : ' 장면 이미지 판을 다시 보내 승인받으세요(글 콘티를 확인받아도 풀리지 않습니다).'}`));
  const 기다림 = request.pendingRound;
  if (기다림?.status === 'returned') 줄.push(주의('판', '대표가 돌려보낸 판이 남아 있습니다.'));
  else if (기다림) 줄.push(걸('판', '대표 검수를 기다리는 새 판이 있습니다. 보내거나 돌려보낸 뒤 다시 돌려 주세요.'));
  return 줄;
}
/** 승인 판 사본을 컷 이름으로 굳힌 모양 → { 승인 } 또는 { 줄 }(잇지 못한 장면이 있어 굳히지 않음). */
function 굳힐모양(project, 주문, 기록, 서버) {
  const 판 = 제작판(project.studio.request), 컷이름 = new Map(Object.entries(기록?.컷 || {}).map(([이름, 칸]) => [칸.sceneId, 이름]));
  const 모르는 = 판.scenes.filter((s) => !컷이름.has(s.id));
  if (모르는.length) return { 줄: [걸('판', `승인한 ${판.round}판에 컷표와 이어지지 않은 장면이 있어 굳히지 않았습니다. 컷표에 컷으로 옮겨 적은 뒤 「대조 <편> --잇기 <장면 id>=<컷>」으로 이어 주세요: ${모르는.map((s) => `${s.id} 「${s.title}」`).join(' / ')}`)] };
  const 차례 = 판.scenes.map((s) => 컷이름.get(s.id));
  return { 승인: { 서버, 프로젝트: 주문.프로젝트, 번호: 주문.번호, 판: 판.round, 승인때: 판.approvedAt, 차례,
    컷: Object.fromEntries(판.scenes.map((s) => [컷이름.get(s.id), { sceneId: s.id, sceneRevision: s.revision, 제목: 다듬기(s.title), 설명: 다듬기(s.description), 내레이션: 다듬기(s.narration), 화면글자: 다듬기(s.screenText), 길이: s.duration, 그림지문: 자료지문(project, s.assetId) }])) } };
}
/** 지금 컷표 ↔ 굳힌 승인 판. */
function 견주기(옮김, 기록, 승인) {
  const 줄 = 옮김.탈.map((x) => 걸(x.컷, x.글)), 지금 = 옮김.컷들.map((컷) => 컷.이름);
  for (const 이름 of 승인.차례) if (!지금.includes(이름)) 줄.push(걸(이름, `승인한 ${승인.판}판에 있던 컷이 컷표에 없습니다.`));
  for (const 컷 of 옮김.컷들) {
    const 판 = 승인.컷[컷.이름];
    if (!판) { 줄.push(걸(컷.이름, `승인한 ${승인.판}판에 없던 컷입니다.`)); continue; }
    if (기록?.컷?.[컷.이름]?.sceneId !== 판.sceneId) 줄.push(걸(컷.이름, '굳힌 뒤 이 컷이 다른 장면에 이어졌습니다 — 대조를 다시 돌려 주세요.'));
    for (const [칸, 이름] of [['title', '제목'], ['description', '설명'], ['narration', '내레이션'], ['screenText', '화면글자']]) if (컷.값[칸] !== 판[이름]) 줄.push(걸(컷.이름, `${칸이(칸)} 손님이 승인한 것과 다릅니다 — 승인 「${짧게(판[이름])}」 / 컷표 「${짧게(컷.값[칸])}」`));
    if (컷.그림 && 컷.그림.지문 !== 판.그림지문) 줄.push(걸(컷.이름, `시작 그림이 손님이 승인한 그림과 다릅니다(${path.basename(컷.그림.경로)}).`));
    if (Number.isFinite(컷.값.duration) && Math.abs(컷.값.duration - 판.길이) > 0.5 + 1e-9) 줄.push(주의(컷.이름, `길이가 승인한 판과 다릅니다(승인 ${판.길이}초 / 컷표 ${컷.값.duration}초).`));
  }
  const 함께 = 지금.filter((이름) => 승인.컷[이름]);
  if (!같은목록(함께, 승인.차례.filter((이름) => 지금.includes(이름)))) 줄.push(걸('차례', `컷의 차례가 손님이 승인한 것과 다릅니다 — 승인 ${승인.차례.join(' → ')} / 컷표 ${지금.join(' → ')}`));
  return 줄;
}

// ───────── 낼 판 견주기 ─────────
/** 말을 견줄 때 빼는 것은 띄어쓰기, 따옴표, 문장 끝의 마침표 · 물음표 · 느낌표 · 줄임표뿐이다. 숫자 사이의 점 · 쉼표 · 빈칸과 %, 화폐 기호, 숫자에 바로 붙은 앞 점은 남긴다(1.5와 15, .5와 5, 「1. 5초」와 「1.5초」를 같게 보지 않게). 바로 뒤에 글자가 붙은 점도 남긴다 — 주소나 이름 안의 점일 수 있다(synk.im과 synkim, synk.한국과 synk한국). 문장 끝의 점은 뒤를 띄운다. */
function 말다듬기(글) {
  const 숫자 = (c) => c !== undefined && /\p{Nd}/u.test(c);
  return String(글 || '').normalize('NFC').replace(/[\uFF01-\uFF5E]|\p{Nd}/gu, (c) => c.normalize('NFKC')) // 전각 글자와 다른 모양의 숫자(１５％)는 보통 글자로 본다
    .replace(/["'“”‘’「」『』…?!？！]|[.。]{2,}|。(?!\p{Nd})|\.(?![\p{L}\p{Nd}])/gu, ' ') // 바로 뒤에 숫자나 글자가 붙은 점은 문장의 끝이 아니다
    .replace(/\s+/g, (빈칸, 자리, 온) => (숫자(온[자리 - 1]) && 숫자(온[자리 + 빈칸.length]) ? ' ' : '')); // 부호를 걷은 자리도 빈칸이라, 걷고 나서 두 숫자가 붙지 않는다
}
const 글자다듬기 = (글) => String(글 || '').normalize('NFC').replace(/\s+/g, ' ').trim();
const 줄나누기 = (글) => String(글 || '').split('\n').map((x) => x.trim()).filter(Boolean);
/** 다듬은 말을 잇는다. 숫자로 끝난 말 뒤에 숫자로 시작하는 말이 오면 사이를 띄운다(1+1 다음 50%가 1+150%가 되지 않게). */
const 사이 = (앞, 뒤) => (/\d$/.test(앞) && /^\d/.test(뒤) ? ' ' : '');
const 말잇기 = (말들) => 말들.filter(Boolean).reduce((앞, 뒤) => 앞 + 사이(앞, 뒤) + 뒤, '');
/** 줄들에서 몇 줄을 통째로, 차례대로 골라 이은 글이 말과 같은가 → 고른 줄 번호들 또는 null. */
function 줄고르기(말, 줄들) {
  let 닿은 = new Map([[0, []]]);
  줄들.forEach((줄, i) => { if (!줄) return; for (const [자리, 고른] of [...닿은]) { const 이을 = 사이(말.slice(0, 자리), 줄) + 줄; if (말.startsWith(이을, 자리) && !닿은.has(자리 + 이을.length)) 닿은.set(자리 + 이을.length, [...고른, i]); } });
  return 닿은.get(말.length) || null;
}
/**
 * 꾸러미의 판마다 실제로 구울 것(1_시작 그림, 지시문의 대사와 글자)을 승인 판과 견준다.
 * 판글: 파이썬(tools/lib/손님승인.py)이 뽑은 { 판들: [{판, 컷들, 소리만, 그림없음, 시작지문, 시작글, 발화, 발성따옴표, 따옴표글, 말지시, 탈, 재료}], 편지시문: {<판>: {발화}}, 다른대안: [{판, 컷들, 발화}] }
 */
function 판견주기(판글, 옮김, 승인, 편) {
  const 줄 = [], 표 = new Map(옮김.컷들.map((컷) => [컷.이름, 컷])), 꾸러미 = Array.isArray(판글.판들) ? 판글.판들 : [], 글모음 = new Map(Object.entries(판글.편지시문 || {}));
  if (!꾸러미.length) 줄.push(걸('꾸러미', '견줄 판이 없습니다 — 꾸러미를 다시 지어 주세요.'));
  for (const 판 of 꾸러미) {
    if (꾸러미.find((x) => x.판 === 판.판) !== 판) 줄.push(걸(판.판, '꾸러미에 같은 이름의 판이 둘입니다 — 어느 글을 굽는지 가릴 수 없습니다. 꾸러미를 다시 지어 주세요.'));
    글모음.set(판.판, 판);
  }
  const 다른대안 = (Array.isArray(판글.다른대안) ? 판글.다른대안 : []).filter((x) => !글모음.has(x.판)); // 이번에 내지 않는, 같은 꾸러미의 대안 판
  for (const x of 다른대안) 글모음.set(x.판, x);
  const 토막판들 = (이름) => [...new Set((표.get(이름)?.토막들 || []).map(토막판))];
  const 넣을말 = new Map();
  let 받은 = null;
  const 받은줄들 = () => (받은 ||= (() => { try { return Object.values(JSON.parse(fs.readFileSync(path.join(편, '받음', '_받음.json'), 'utf8').replace(/^\uFEFF/, ''))).filter((x) => 글인가(x?.판)); } catch { return []; } })());
  // 판마다 굽는 자리 — 대안 판(C2b)은 이름이 가장 길게 겹치는 원래 판(C2) 자리다. 토막이 여럿인데 이름으로 모르면 짐작하지 않는다(빈 글)
  const 자리판 = (판) => { const 원판들 = 토막판들((판.컷들 || []).find((이름) => 표.has(이름))); return 원래판(판.판, 원판들) || (원판들.length > 1 ? '' : 원판들[0] || ''); };
  const 대안들 = new Map();
  for (const 판 of [...꾸러미, ...다른대안]) if (!판.소리만) { const 대신 = 자리판(판); if (대신 && 대신 !== 판.판) 대안들.set(대신, [...(대안들.get(대신) || []), 판.판]); }
  for (const 판 of 꾸러미) {
    const 컷들 = (판.컷들 || []).filter((이름) => 표.has(이름)), 아는 = 컷들.filter((이름) => 승인.컷[이름]);
    for (const 글 of 판.탈 || []) 줄.push(걸(판.판, 글));
    if (판.말지시 && !(판.발화 || []).length) 줄.push(걸(판.판, '인물이 말하는 지시가 있는데 DIALOGUE 줄이 없습니다 — 할 말을 DIALOGUE 줄에 따옴표로 적어 주세요.'));
    const 발화 = (판.발화 || []).map(말다듬기), 온말 = 말잇기(발화);
    for (const 말 of 판.발성따옴표 || []) if (![...발화, 온말].includes(말다듬기(말))) 줄.push(걸(판.판, `VOICE 줄이나 말하는 문장의 「${짧게(말)}」이 DIALOGUE 줄의 말과 다릅니다.`));
    if (판.재료?.length) 줄.push(알림(판.판, `손님 판과 견주지 않는 재료: ${판.재료.join(', ')}`));
    if (판.소리만) { // 목소리만 받는 판 — 그림은 쓰지 않는다. 컷을 적지 않았으면 승인한 모든 컷의 줄에서 고른다
      if (판.시작지문) 줄.push(걸(판.판, '목소리만 받는 판에 시작 그림이 들어 있습니다 — 내기 도구가 그 그림을 보냅니다. 그림을 빼거나 「소리만」을 지워 주세요.'));
      const 대상 = 아는.length ? 승인.차례.filter((이름) => 아는.includes(이름)) : 승인.차례, 원줄 = 대상.flatMap((이름) => 줄나누기(승인.컷[이름].내레이션));
      if (!줄고르기(온말, 원줄.map(말다듬기))) 줄.push(걸(판.판, `말이 손님이 승인한 내레이션의 줄과 다릅니다 — 「${짧게((판.발화 || []).join(' / '))}」`));
      for (const 말 of 판.따옴표글 || []) if (![...발화, 온말].includes(말다듬기(말))) 줄.push(걸(판.판, `따옴표 글 「${짧게(말)}」이 DIALOGUE 줄의 말이 아닙니다.`));
      continue;
    }
    if (!컷들.length) { 줄.push(걸(판.판, '어느 컷의 판인지 컷표에서 찾지 못했습니다.')); continue; }
    if (!아는.length) { 줄.push(걸(판.판, `${컷들.join(', ')}은 손님이 승인한 판에 없는 컷입니다.`)); continue; }
    if (!자리판(판)) { 줄.push(걸(판.판, `${컷들[0]}의 어느 토막 대신 굽는 판인지 이름으로 알 수 없습니다 — 원래 판 이름(${토막판들(컷들[0]).join(', ')}) 뒤에 글자를 붙여 지어 주세요.`)); continue; }
    // 그림: 이 판이 첫 컷의 몇 번째 토막을 굽나
    const 첫컷 = 컷들[0], 원판들 = 토막판들(첫컷), 대신 = 자리판(판), 자리 = 원판들.indexOf(대신);
    const 맞는그림 = 승인.컷[첫컷]?.그림지문;
    if (판.그림없음) 줄.push(알림(판.판, '아직 꾸러미가 아니라 시작 그림은 보지 않았습니다.'));
    else if (!판.시작지문) 줄.push(걸(판.판, '판 폴더에 시작 그림(1_시작)이 없습니다.'));
    else if (!맞는그림 || 판.시작지문 !== 맞는그림) {
      const 까닭 = 자리 > 0 ? 이어받기(판, { 첫컷, 자리, 승인, 표, 토막판들, 편, 받은줄들 }) : `시작 그림이 손님이 승인한 ${첫컷} 그림과 다릅니다.`;
      if (까닭) 줄.push(걸(판.판, 까닭));
    }
    if (컷들.length > 1) 줄.push(주의(판.판, `컷 ${컷들.length}개를 한 판에 담아 ${컷들.slice(1).join(', ')}의 승인 그림은 굽기에 들어가지 않습니다.`));
    // 대사: 이 판과 얽힌 컷을 모두 모아(한 판을 나눠 쓰는 컷까지) 토막 차례로 이은 말을 승인한 줄과 견준다
    const 묶음 = new Set(컷들); let 앞크기 = 0;
    while (앞크기 !== 묶음.size) { 앞크기 = 묶음.size; const 판이름들 = new Set([...묶음].flatMap(토막판들)); for (const 컷 of 옮김.컷들) if (토막판들(컷.이름).some((x) => 판이름들.has(x))) 묶음.add(컷.이름); }
    const 차례 = 옮김.컷들.map((컷) => 컷.이름).filter((이름) => 묶음.has(이름)), 원줄 = 차례.flatMap((이름) => 줄나누기(승인.컷[이름]?.내레이션).map((글) => ({ 이름, 글 }))), 다듬은줄 = 원줄.map((x) => 말다듬기(x.글));
    // 다른 토막에도 대안이 있으면 어느 것과 이어 붙일지 모른다 — 나올 수 있는 짝을 모두 본다
    let 짝들 = [[]];
    for (const x of new Set(차례.flatMap(토막판들))) if (짝들.length <= 512) 짝들 = (x === 대신 ? [판.판] : [x, ...(대안들.get(x) || [])]).flatMap((후보) => 짝들.map((앞) => [...앞, 후보]));
    if (짝들.length > 512) { 줄.push(걸(판.판, '꾸러미에 대안 판이 너무 많아 말을 다 견주지 못했습니다 — 쓰지 않을 대안 판을 꾸러미에서 빼 주세요.')); continue; }
    const 고르기 = (이을판) => 줄고르기(말잇기(이을판.flatMap((x) => 글모음.get(x)?.발화 || []).map(말다듬기)), 다듬은줄);
    const 이을판 = 짝들.find((짝) => !고르기(짝)) || 짝들[0], 고른 = 고르기(이을판), 빠진 = 이을판.filter((x) => !글모음.has(x));
    if (!고른) 줄.push(걸(판.판, `말이 손님이 승인한 ${차례.join(', ')} 내레이션의 줄과 다릅니다 — 지시문 「${짧게(이을판.flatMap((x) => 글모음.get(x)?.발화 || []).join(' / '))}」 / 승인 「${짧게(원줄.map((x) => x.글).join(' / '))}」${빠진.length ? ` (영상지시문에서 못 찾은 토막: ${빠진.join(', ')})` : ''}`));
    else 원줄.forEach((x, i) => { if (!고른.includes(i)) 넣을말.set(`${x.이름}\n${x.글}`, x); });
    const 화면 = new Set(컷들.flatMap((이름) => 줄나누기(승인.컷[이름]?.화면글자)).map(글자다듬기));
    for (const 글 of 판.따옴표글 || []) if (!화면.has(글자다듬기(글))) 줄.push(걸(판.판, `따옴표 글 「${짧게(글)}」이 손님이 승인한 ${컷들.join(', ')} 화면 글자에 없습니다. 제품에 적힌 글자는 따옴표로 다시 적지 말고 시작 그림 그대로라고 불러 주세요.`));
  }
  for (const { 이름, 글 } of 넣을말.values()) 줄.push(알림(이름, `편집에서 넣을 말(굽는 판에는 없음): 「${짧게(글)}」`));
  return 줄;
}
/** 대안 판(C2b)의 원래 판(C2) — 이름이 가장 길게 겹치는 것. 숫자 뒤에 숫자가 이어지면 다른 컷이다(C10은 C1의 대안이 아니다). */
const 원래판 = (이름, 판들) => (판들.includes(이름) ? 이름 : [...판들].sort((a, b) => b.length - a.length).find((x) => 이름.startsWith(x) && !(/\d$/.test(x) && /^\d/.test(이름.slice(x.length)))) || '');
const 속지문 = (자리) => { try { return sha256(fs.readFileSync(자리)); } catch { return ''; } };
const 줄기이름 = (자리) => path.basename(자리, path.extname(자리));
/** 둘째 토막부터는 같은 컷 바로 앞 토막을 굽고 받은 끝 장면(받음/<받은 파일 이름>_끝.png)만 이어 쓸 수 있다. 그 앞 토막도 지금 승인한 그림에서 나온 것이어야 한다 → 걸림 글 또는 ''. */
function 이어받기(판, { 첫컷, 자리, 승인, 표, 토막판들, 편, 받은줄들 }) {
  const 받음 = path.join(편, '받음'), 원판들 = 토막판들(첫컷), 앞판 = 원판들[자리 - 1];
  const 적힌 = 글인가(판.시작글) ? 판.시작글 : 그림글(표.get(첫컷).토막들.find((줄) => 토막판(줄) === 원판들[자리])?.시작그림);
  const 실 = 적힌 ? 실경로(그림자리(적힌, 편)) : '';
  if (!실 || !안인가(실경로(받음), 실)) return `시작 그림이 승인한 ${첫컷} 그림도, 앞 토막(${앞판})에서 이어 받은 받음/ 그림도 아닙니다.`;
  if (속지문(실) !== 판.시작지문) return `판 폴더의 시작 그림이 ${적힌}과 다릅니다 — 꾸러미를 다시 지어 주세요.`;
  const 모든판 = [...new Set([...표.values()].flatMap((컷) => (컷.토막들 || []).map(토막판)))]; // 이 컷의 판만 보면 다른 컷의 판을 대안으로 잘못 읽는다
  /** 끝 장면 하나 — 그 컷의 앞 토막 영상에서 왔고, 그 영상은 승인한 그림에서 시작했나. 셋째 토막부터는 앞 토막도 이어 받은 것이라 첫 토막까지 거슬러 본다. */
  const 거슬러 = (그림, 컷, 앞) => {
    const 앞이름 = 토막판들(컷)[앞], 이름 = /^(.+)_끝$/.exec(줄기이름(그림))?.[1], 온것 = 이름 && 받은줄들().findLast((x) => 글인가(x.파일) && 줄기이름(x.파일) === 이름);
    if (!온것) return `이어 받은 그림 ${path.basename(그림)}이 어느 영상의 끝 장면인지 찾지 못했습니다 — 받음/<받은 파일 이름>_끝.png로 두고, 그 영상이 받음/_받음.json에 있어야 합니다.`;
    if (원래판(판기준이름(온것.판), 모든판) !== 앞이름) return `이어 받은 그림이 바로 앞 토막(${앞이름})이 아니라 ${온것.판} 판에서 왔습니다.`;
    const 시작 = (Array.isArray(온것.소스) ? 온것.소스 : []).find((x) => /^1_.*\.(?:png|jpe?g|webp)$/i.test(String(x?.[0])))?.[1];
    const 주인 = [...표.keys()].find((이름) => 토막판들(이름).includes(앞이름)), 주인자리 = 토막판들(주인).indexOf(앞이름); // 한 판이 여러 컷을 담으면 시작 그림은 첫 컷의 것이다
    if (시작 && 시작 === 승인.컷[주인]?.그림지문) return '';
    // 같은 그림이 여러 이름으로 있을 수 있다 — 승인한 그림까지 이어지는 길이 하나라도 있으면 된다
    const 그앞들 = 시작 && 주인자리 > 0 ? fs.readdirSync(받음).filter((f) => /_끝\.(?:png|jpe?g|webp)$/i.test(f)).map((f) => path.join(받음, f)).filter((f) => 속지문(f) === 시작) : [];
    return 그앞들.length ? 그앞들.map((f) => 거슬러(f, 주인, 주인자리 - 1)).sort((a, b) => a.length - b.length)[0] : `이어 받은 그림을 만든 ${온것.파일}이 손님이 지금 승인한 ${주인} 그림에서 나온 것이 아닙니다 — 앞 토막부터 다시 구워 주세요.`;
  };
  return 거슬러(실, 첫컷, 자리 - 1);
}

/** 손으로 돌리는 대조 — 승인 판을 굳히고 지금 컷표와 견준다. */
const 대조 = async (ws, 편경로, 선택 = {}) => 한번에(편열기(편경로).번호, () => 대조한다(ws, 편경로, 선택));
async function 대조한다(ws, 편경로, { 잇기 = [] } = {}) {
  const 주문 = 편열기(편경로), 옮김 = 옮김표(주문.컷표, { 편: 주문.편, 그림: true }), project = await 프로젝트열기(ws, 주문);
  if (주문.연결 && 주문.연결.서버 !== ws.base) 멈춘다('연결 기록의 서버와 지금 서버가 다릅니다.', [`기록 ${주문.연결.서버}`, `지금 ${ws.base}`]);
  const 기록 = structuredClone(주문.연결 || 빈기록(주문, ws.base)); 기록.컷 ||= {}; 기록.보내는중 ||= {};
  if (잇기.length) { 이어적기(project, 기록, 잇기.filter((x) => x.장면 !== '새로'), 옮김.컷들.map((컷) => 컷.이름)); for (const x of 잇기) delete 기록.보내는중[x.컷]; }
  const 자리 = path.join(주문.편, '손님승인.json'), 줄 = [];
  let 승인 = 주문.승인, 굳힘 = false;
  if (제작판(project.studio.request)) {
    const r = 굳힐모양(project, 주문, 기록, ws.base);
    if (r.줄) { 줄.push(...r.줄); 승인 = null; } else {
      컷표그대로(주문);
      if (잇기.length) JSON쓰기(path.join(주문.편, '앱연결.json'), 기록); // 먼저 적는다 — 여기서 끊기면 옛 승인과 어긋나 걸리는 쪽이다
      if (주문.승인 && 주문.승인.판 !== r.승인.판) 바꿔쓰기(path.join(주문.편, `손님승인_판${주문.승인.판}.json`), fs.readFileSync(자리));
      JSON쓰기(자리, r.승인); 승인 = r.승인; 굳힘 = true;
    }
  }
  if (잇기.length && !굳힘) 줄.push(걸('판', '굳히지 못해 --잇기로 준 짝도 적지 않았습니다 — 이을 장면을 한 번에 모두 적어 다시 돌려 주세요.'));
  줄.push(...서버상태(project, 승인, ws.base));
  if (승인) 줄.push(...견주기(옮김, 굳힘 ? 기록 : 주문.연결, 승인));
  return { 번호: 주문.번호, 편: 주문.편, 굳힘, 판: 승인?.판 || null, 항목: 줄 };
}
const 닿지않음 = (오류) => !오류.멈춤 && !(오류.status >= 400 && 오류.status < 500 && ![401, 403, 408, 429].includes(오류.status));
/** 서버에 10초씩 세 번 묻는다. 닿지 않으면(로그인을 못 한 것도 같다) { 까닭 }. */
async function 서버에묻기(할일) {
  let 까닭 = '';
  for (let 번 = 0; 번 < 3; 번++) {
    if (번) await new Promise((r) => setTimeout(r, 1000));
    try { return { 값: await 접속해서(할일, { 제한ms: 10000 }) }; } catch (오류) { if (!닿지않음(오류)) throw 오류; 까닭 = 오류.code === 'NO_CREDENTIAL' ? '작업실 자격이 없습니다' : 오류.message; if (오류.code === 'NO_CREDENTIAL') break; }
  }
  return { 까닭 };
}
/** 굽기 전 검사가 부르는 대조 — 굳히지 않는다. 서버만이면 서버의 지금 상태만 다시 본다(내기 직전). */
async function 굽기전대조(편경로, { 판글 = null, 서버만 = false, 서버없으면 = '걸림' } = {}) {
  const 주문 = 편열기(편경로), 줄 = [];
  if (!주문.승인) return { 번호: 주문.번호, 서버확인: false, 항목: [걸('판', '손님이 장면 이미지 판을 승인하기 전입니다(손님승인.json이 없음). 승인한 뒤 「대조」를 돌려 주세요.')] };
  const 물음 = await 서버에묻기(async (ws) => 서버상태(await 프로젝트열기(ws, 주문), 주문.승인, ws.base));
  if (물음.값) 줄.push(...물음.값); else 줄.push({ 컷: '서버', 등급: 서버없으면, 글: `서버 확인 못 함 — 지금도 승인과 결제가 그대로인지 묻지 못했습니다(${물음.까닭}). 잠시 뒤 다시 돌려 주세요.` });
  if (!서버만) {
    const 옮김 = 옮김표(주문.컷표, { 편: 주문.편, 그림: true });
    줄.push(...견주기(옮김, 주문.연결, 주문.승인));
    if (판글) 줄.push(...판견주기(판글, 옮김, 주문.승인, 주문.편));
  }
  return { 번호: 주문.번호, 서버확인: !!물음.값, 판확인: !서버만 && !!판글, 항목: 줄 };
}
function 대조보이기(r, 출력) {
  출력(`${r.번호} · ${path.basename(r.편)} · ${r.굳힘 ? `승인한 ${r.판}판을 손님승인.json으로 굳혔습니다` : '굳히지 않았습니다'}`);
  for (const x of r.항목) 출력(`  ${{ 걸림: '✗', 주의: '~', 알림: '·' }[x.등급]} ${x.컷}: ${x.글}`);
  const 걸림 = r.항목.filter((x) => x.등급 === '걸림').length;
  출력(걸림 ? `[걸림 ${걸림}건] 이대로는 굽지 않습니다. 컷표를 승인 판에 맞추거나, 고친 판을 다시 올려 승인받아 주세요.` : r.서버확인 === false ? `앱의 지금 승인과 결제는 확인하지 못했습니다. ${r.서버만 ? '컷표도 견주지 않았습니다.' : '컷표는 굳혀 둔 승인 판과 같습니다.'}` : r.서버만 ? '앱의 승인과 결제가 굳힌 판 그대로입니다. 컷표는 견주지 않았습니다.' : '지금 컷표가 손님이 승인한 판과 같습니다.');
}

// ───────── 만들기 ─────────
// 의뢰서 답의 칸(pulse-requests.mjs ANSWER_FIELDS)마다 어디로 가는지. 앱에 새 물음이 생겼는데 이 표에 없으면 멈춘다 — 손님 답이 조용히 사라지지 않게.
const 답자리 = Object.freeze({
  ...Object.fromEntries(['name', 'kind', 'channels', 'package', 'slots', 'size', 'useNote', 'audience', 'oneThing', 'action', 'screenText', 'avoid', 'avoidNote', 'facts', 'notice', 'noticeText', 'win', 'bold', 'refs', 'avoidFeel', 'models', 'hair', 'outfit', 'voice', 'date', 'finish', 'endCard', 'endLine', 'scene', 'music'].map((칸) => [칸, '의뢰'])),
  ...Object.fromEntries(['paid', 'pageUrl', 'driveUrl', 'modelChoice', 'dateFree', 'outputLocales', 'targetMarket', 'personaRequest'].map((칸) => [칸, '근거'])),
  ...Object.fromEntries(['approver', 'approverName', 'contactName', 'company', 'email', 'phone', 'consent', 'rights', 'contactLocale', 'quoteCurrency', 'marketingConsent', 'actionPicked', 'readFilled', 'pendingProduct'].map((칸) => [칸, '옮기지 않음'])),
});
const 상품초 = Object.freeze({ s15: 15, s30: 30, s60: 60, corp: 30 });
const 목소리말 = Object.freeze({ narration: '내레이션', model: '모델이 화면에서 직접 말함', none: '없음' });
const 이길말 = Object.freeze({ story: '이야기로 여운을', impact: '한 장면의 임팩트로', laugh: '웃음으로 퍼지게', ask: '저희가 제안해요' });
const 장면말 = Object.freeze({ gallery: '콘크리트 갤러리', linen: '창가의 하얀 침구', bar: '밤의 바' }), 음악말 = Object.freeze({ warm: '따뜻한 연주', night: '낮은 신스', quiet: '음악 없이' });
const 자료이름 = Object.freeze({ front: '정면', side: '옆면', logo: '로고', label: '라벨', use: '쓰는모습', sound: '소리', detail: '디테일', screens: '앱화면', space: '공간', menu: '대표메뉴', guide: '브랜드가이드', scene: '지난광고', etc: '그밖' });
const 빈답인가 = (v) => v === undefined || v === null || v === '' || v === false || (Array.isArray(v) && !v.length) || (객체인가(v) && Object.values(v).every(빈답인가));
const 이메일식 = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/, 번호틈 = String.raw`\s{0,3}(?:[-.‐-―]\s{0,3})?`, 국번 = String.raw`(?:2|1[016789]|[3-6][1-5]|70|80|50\d?)\)?${번호틈}\d{3,4}${번호틈}\d{4}(?!\d)`;
const 전화식 = new RegExp([ // 붙여 쓰거나, 띄우거나, 줄표(양옆을 띄운 것까지)로 나눈 번호 — 지역 · 인터넷 · 휴대전화, 나라 번호를 붙인 것, 대표 번호
  String.raw`(?<!\d)\(?0${국번}`, String.raw`(?<!\d)\+?82${번호틈}\(?0?\)?${국번}`, String.raw`(?<!\d)1[568]\d{2}[-. ]\d{4}(?!\d)`,
  String.raw`(?<!\d)(?:15(?:22|33|44|66|77|88|99)|16(?:00|44|61|66|68|70|88)|18(?:11|33|55|77|99))${번호틈}\d{4}(?!\d)`].join('|'));
const 앱번호칸 = new Set(['의뢰.번호', '의뢰.프로젝트', '의뢰.지문', '의뢰.모델.id']); // 앱이 붙인 번호 — 숫자 배열이 우연히 전화번호처럼 보일 수 있다
function 연락처찾기(값, 길 = '') {
  if (앱번호칸.has(길)) return [];
  if (typeof 값 === 'string') return 이메일식.test(값) || 전화식.test(값) ? [길] : [];
  if (Array.isArray(값)) return 값.flatMap((v, i) => 연락처찾기(v, `${길}[${i}]`));
  return 객체인가(값) ? Object.entries(값).flatMap(([k, v]) => 연락처찾기(v, 길 ? `${길}.${k}` : k)) : [];
}
/** 손님 말 그대로라 제작 설계에서 고칠 수 없는 칸(피할 말, 참고 광고, 방향 안)의 연락처는 가리고 원문 자리를 적는다. 컷표에는 연락처가 들지 않고, 예시로 적은 번호 하나 때문에 편을 못 짓지도 않는다. */
const 가리기 = (값) => typeof 값 === 'string' ? 값.replace(new RegExp(`${이메일식.source}|${전화식.source}`, 'g'), '(연락처는 의뢰서.json에)') : Array.isArray(값) ? 값.map(가리기) : 객체인가(값) ? Object.fromEntries(Object.entries(값).map(([k, v]) => [k, 가리기(v)])) : 값;
const 앱모듈 = (이름) => import(pathToFileURL(path.join(앱폴더, 이름)).href);
const 오늘 = (지금) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(지금).replace(/-/g, '');
/** 의뢰서와 제작 설계에서 「의뢰」 칸과 컷표 머리를 짓는다(파일을 쓰지 않는다). 자료: 자료 칸마다 ref/ 안 경로. */
async function 컷표머리(project, 자료, 지금) {
  const 화면 = await 앱모듈('request-data.mjs'), 배우 = await 앱모듈('casting-catalog.mjs');
  const request = project.studio.request, 답 = request.answers || {}, 설계 = project.studio.strategy?.data || {}, 제안 = request.directionProposal;
  const 먼저 = (a, b) => (글인가(a) ? a.trim() : 글인가(b) ? b.trim() : ''), 이름표 = (목록, id) => (목록 || []).find((x) => x.id === id)?.label || id || '';
  const 안 = 가리기(['chosen', 'settled'].includes(제안?.status) ? 제안.options.find((x) => x.id === 제안.chosenId) || null : null);
  const 전용 = !!설계.castingSelection?.personaRef, 모델id = 전용 ? '' : (안 && 제안.modelId) || 설계.castingSelection?.modelId || (request.modelProposal?.status === 'accepted' && request.modelProposal.modelId) || '', 모델 = 모델id && 배우.ALL_CASTING_MODELS.find((x) => x.id === 모델id);
  const 룩 = 설계.castingSelection || {}, 헤어 = 룩.hair || 답.hair || '', 옷 = 룩.outfit || 답.outfit || '';
  const 상품 = 화면.PACKAGES.find((x) => x.id === 답.package), 길이 = 수로(설계.durationSeconds) || 상품초[답.package] || null, 제품 = 먼저(설계.product, 답.name);
  const 비율 = /^\d+:\d+$/.test(설계.aspectRatio || '') ? 설계.aspectRatio : 화면.CHANNELS.find((x) => x.id === 답.channels?.[0])?.ratio || '';
  const 모델그림 = 모델 ? `ref/인물_${안전이름(모델.name)}${path.extname(모델.image)}` : '', 정면 = (자료.정면 || []).find((x) => /\.(?:jpe?g|png|webp)$/i.test(x)), 제품그림 = 정면 ? `ref/제품_정면${path.extname(정면)}` : '';
  const 끝문구 = 답.finish === 'custom' && ['line', 'info'].includes(답.endCard) && 글인가(답.endLine) ? 답.endLine.trim() : '';
  const 의뢰 = {
    번호: request.number, 프로젝트: project.id, 상품: 이름표(화면.PACKAGES, 답.package), 컷수: 상품?.cuts ?? null, 받으실날: 먼저(제안?.dueDate, 먼저(설계.proposedDeadline, 답.date)), 지문: 의뢰도구.핵심지문(답), 읽은때: 지금.toISOString(),
    방향: 안 ? { 이름: 안.name, 한문장: 안.sentence, 흐름: (안.flow || []).map(({ at, text }) => ({ at, text })), 왜: 안.why || '' } : null,
    모델: 모델 ? { id: 모델.id, 이름: 모델.name, 기준그림: 모델그림, 헤어: 모델.hairLabels?.[배우.HAIR_IDS.indexOf(헤어)] || 헤어, 옷: 모델.photos?.find((x) => 옷 && x.src.includes(`-${옷}.`))?.label || 옷 } : null,
    답: { 제품, 종류: 이름표(화면.KINDS, 답.kind), 누가: 먼저(설계.audience, 답.audience), 남길말: 먼저(설계.primaryPromise, 답.oneThing), 근거: 먼저(설계.evidence1, 답.facts), 행동: 먼저(설계.desiredAction, 이름표(화면.ACTIONS, 답.action)), 화면글자: 먼저(설계.screenCopy, 답.screenText),
      피할말: 가리기([...(답.avoid || []), 답.avoidNote].filter(글인가)), 업종표시: 답.notice === 'none' ? '해당 없음' : 답.notice === 'unsure' ? '손님도 모름 — 확인 필요' : 이름표(화면.NOTICES, 답.notice), 표시문구: 답.noticeText || '',
      참고광고: 가리기((답.refs || []).map((x) => ({ 주소: x.url || '', 좋은점: x.points || [], 까닭: x.why || '' }))), 목소리: 목소리말[답.voice] || 답.voice || '', 장면분위기: 장면말[답.scene] || 답.scene || '', 음악: 음악말[답.music] || 답.music || '',
      마무리: { 고름: { rec: '추천대로', custom: '직접 고름' }[답.finish] || 답.finish || '', 끝화면: 이름표(화면.ENDS, 답.endCard), 끝문구: 답.endLine || '' }, 크기: 가리기(답.size || ''), 쓰는법: 가리기(답.useNote || ''), 피할느낌: 가리기(답.avoidFeel || ''), 과감함: 이름표(화면.BOLD, 답.bold), 이길것: 이길말[답.win] || 답.win || '', 채널: (답.channels || []).map((id) => 이름표(화면.CHANNELS, id)) },
    자료,
  };
  const 한문장 = 먼저(안?.sentence, 먼저(설계.primaryPromise, 답.oneThing)), 목소리 = 목소리말[답.voice] || '';
  const 컷표 = { 틀: 2, 의뢰, 편: { 이름: [제품, 길이 && `${길이}초`].filter(Boolean).join(' '), ...(비율 ? { 비율 } : {}), ...(길이 ? { 길이 } : {}), 분야: '광고' }, ...(한문장 ? { 한문장 } : {}),
    ...(모델 ? { 인물: { [모델.name]: { 기준그림: 모델그림 } } } : {}), ...(제품그림 ? { 소품: { 제품: { 기준그림: 제품그림 } } } : {}),
    ...(목소리 || 답.music === 'quiet' ? { 소리: { ...(목소리 ? { 목소리 } : {}), ...(답.music === 'quiet' ? { 음악: '음악 없이' } : {}) } } : {}),
    ...(끝문구 ? { 글자: [{ 글: 끝문구, 어디: '끝 화면', 컷: '' }] } : {}), 끝: { 제품보임: true } };
  return { 컷표, 복사: [...(모델 ? [{ 원: path.join(앱폴더, 모델.image), 새: 모델그림 }] : []), ...(제품그림 ? [{ 자료: 정면, 새: 제품그림 }] : [])] };
}
const 안전이름 = (v) => 의뢰도구.안전한이름(v).replace(/[.\s]+$/, '');
/** 손님 파일을 ref/의 쉬운 이름으로 짝짓는다. 이미 ref/에 같은 내용이 있으면 그 이름을 그대로 쓰고, 있는 파일은 덮지 않는다. 받기 전(미리 보기)에는 지문 없이 이름만 정한다. */
function 자료짝(files, 받은자리, ref) {
  const 있는 = new Map(), 자료 = { 정면: [], 옆면: [], 로고: '', 라벨: '', 쓰는모습: [], 소리: [], 그밖: [] }, 복사 = [], 쓴 = new Set();
  let 칸들 = []; try { 칸들 = fs.readdirSync(ref, { withFileTypes: true }); } catch { /* 아직 없다 */ }
  for (const { name: 이름, ...칸 } of 칸들.map((x) => ({ name: x.name, 파일: x.isFile() }))) { 쓴.add(이름.toLowerCase()); if (칸.파일) 있는.set(이름, sha256(fs.readFileSync(path.join(ref, 이름)))); } // 기획이 만든 하위 폴더는 이름만 피한다
  for (const f of files) {
    if (String(f.slot || '').startsWith('persona')) continue; // 인물 검토 사진 — 프로젝트 자료가 아니다
    const 칸 = 자료이름[f.slot] || '그밖', 한장 = 칸 === '로고' || 칸 === '라벨', 꼬리 = (path.extname(f.fileName || '').toLowerCase().match(/^\.[a-z0-9]{1,8}$/) || [''])[0];
    const 원 = path.join(받은자리, `${f.id.slice(0, 8)}_${의뢰도구.안전한이름(f.fileName)}`); let 지문 = ''; try { 지문 = sha256(fs.readFileSync(원)); } catch { /* 받기 전 */ }
    const 내꼴 = (이름) => 이름 === `${칸}${꼬리}` || new RegExp(`^${칸}_\\d+${꼬리.replace('.', '\\.')}$`).test(이름);
    let 새 = 지문 && [...있는].find(([이름, h]) => h === 지문 && 내꼴(이름))?.[0];
    if (!새) {
      for (let n = 1; ; n++) { 새 = 한장 && n === 1 ? `${칸}${꼬리}` : `${칸}_${n}${꼬리}`; if (!쓴.has(새.toLowerCase())) break; }
      복사.push({ 원, 새: `ref/${새}` });
      if (지문) 있는.set(새, 지문);
      쓴.add(새.toLowerCase());
    }
    const 길 = `ref/${새}`;
    if (한장 && !자료[칸]) 자료[칸] = 길; else if (Array.isArray(자료[칸])) { if (!자료[칸].includes(길)) 자료[칸].push(길); } else if (자료[칸] !== 길 && !자료.그밖.includes(길)) 자료.그밖.push(길);
  }
  return { 자료, 복사 };
}
function 근거글(project, 컷표, 방, 새편) {
  const { 의뢰 } = 컷표, 답 = project.studio.request.answers || {}, 줄 = [];
  const 자료장 = path.join(방, '자료한장.md'); let 어긋남 = '';
  try { 어긋남 = fs.readFileSync(자료장, 'utf8').split(/^#{1,4}\s+/m).find((x) => /^의뢰서와 어긋나는 곳/.test(x))?.split('\n').slice(1).join('\n').trim() || ''; } catch { /* 없다 */ }
  줄.push(`# ${의뢰.번호} ${의뢰.답.제품}`, '', `의뢰서와 제작 설계에서 옮긴 것과 기획이 정할 것. 「만들기」를 다시 돌리면 이 파일과 컷표의 「의뢰」 칸만 새로 쓴다(${의뢰.읽은때}).`, '');
  if (!의뢰.방향) 줄.push('**방향 기록이 없는 옛 의뢰입니다.** 이미 보낸 판이나 정한 모델로 이어 가는 주문이라 방향 칸이 비어 있습니다.', '');
  줄.push('## 채운 칸', '', ...(새편 ? [
    `- 이름: ${컷표.편.이름} (제작 설계의 제품 이름과 상품 길이)`, `- 비율과 길이: ${컷표.편.비율 || '비어 있음'}, ${컷표.편.길이 ? `${컷표.편.길이}초` : '비어 있음'}`,
    `- 한 문장: ${컷표.한문장 || '비어 있음'} (${의뢰.방향 ? '손님이 고른 방향' : '제작 설계나 의뢰서'})`, `- 인물: ${의뢰.모델 ? `${의뢰.모델.이름} (대표 사진만)` : '비어 있음'}`, `- 목소리와 음악: ${컷표.소리?.목소리 || '비어 있음'}, ${컷표.소리?.음악 || '기획이 정함'}`,
    ...(컷표.글자 ? [`- 끝 문구: ${컷표.글자[0].글} (손님이 쓴 그대로, 뜨는 컷은 기획이 「글자[].컷」에 적는다)`] : [])] : ['- 컷표의 「의뢰」 칸만 새로 썼다. 기획이 쓴 칸은 그대로다.']), '');
  줄.push('## 기획이 정할 칸', '', '컨셉, 이기는것, 엔진, 색감, 세트, 렌즈, 최상급, 장면, 감정흐름, seq, detail. 컷마다 손님에게 보일 「손님글」도 함께 쓴다. 「시작그림」에는 쓸 그림의 길(정지/C1.png)을 미리 적는다. 글 콘티를 올릴 때 그림 파일은 아직 없어도 된다. 칸의 꼴은 docs/마케팅/제작양식/영상양식/컷표_틀.json을 본다.', '');
  const 맡김 = [['이길것', 답.win === 'ask'], ['마무리', 답.finish === 'rec'], ['모델', 답.modelChoice === 'ask'], ['상품', 답.package === 'ask']].filter((x) => x[1]).map((x) => x[0]);
  줄.push('## 손님이 맡긴 칸', '', 맡김.length ? 맡김.join(', ') : '없음', '', '## 지킬 것', '', `- 피할 말: ${의뢰.답.피할말.join(', ') || '없음'}`, `- 피할 느낌: ${의뢰.답.피할느낌 || '없음'}`, `- 업종 표시: ${의뢰.답.업종표시 || '고르지 않음'}${의뢰.답.표시문구 ? ` / ${의뢰.답.표시문구}` : ''}`,
    `- 상품: ${의뢰.상품 || '정하지 않음'}${의뢰.컷수 ? `, ${의뢰.컷수}컷` : ''}, 받으실 날 ${의뢰.받으실날 || '정하지 않음'}`, '');
  const 참 = [['유료로 집행', 답.paid && '예'], ['제품 쪽', 답.pageUrl], ['손님 드라이브', 답.driveUrl], ['모델 고르는 법', { ask: '추천해 주세요', none: '사람 없이', custom: '새 전용 인물', persona: '이미 있는 전용 인물' }[답.modelChoice]], ['날짜는 상관없음', 답.dateFree && '예'], ['영상 언어', (답.outputLocales || []).join(', ')], ['나갈 나라', (답.targetMarket || []).join(', ')], ['맞춤 인물 요청', !빈답인가(답.personaRequest) && '있음 (원문은 의뢰서.json)']].filter((x) => 글인가(x[1]));
  줄.push('## 컷표에 넣지 않은 답', '', ...(참.length ? 참.map(([k, v]) => `- ${k}: ${v}`) : ['없음']), '', '제작 설계의 메모와 직원 메모는 옮기지 않았다. 직원 화면의 이 프로젝트와, 주문 폴더의 `의뢰서.json`, `자료한장.md`에서 원문을 본다.', '');
  if (어긋남) 줄.push('## 자료한장.md의 「의뢰서와 어긋나는 곳」', '', 어긋남, '');
  return 줄.join('\n');
}
async function 만들기(ws, 번호, 선택 = {}) {
  if (!번호꼴.test(String(번호))) 멈춘다(`의뢰 번호 꼴이 아닙니다: ${번호}`);
  return 선택.실행 ? 한번에(번호, () => 만든다(ws, 번호, 선택)) : 만든다(ws, 번호, 선택);
}
async function 만든다(ws, 번호, { 실행 = false, 광고연락처 = false, 지금 = new Date(), 받기 = 의뢰도구.받기 } = {}) {
  const 집 = 보관실(), 방 = path.join(집, 번호); 링크없음(방);
  const { project } = await 의뢰도구.찾기(ws, 번호), request = project.studio.request, 답 = request.answers || {}, 제안 = request.directionProposal;
  한국어만(project);
  if (답.package === 'photo') 멈춘다('영상 상품만 됩니다. 사진 상품은 첫 장으로 방향을 맞추는 다른 흐름입니다.');
  if (request.status !== 'confirmed') 멈춘다('의뢰서 확인을 먼저 끝내 주세요.');
  if (제안 ? !['chosen', 'settled'].includes(제안.status) : !(request.rounds?.length || request.modelProposal)) 멈춘다('방향을 먼저 정해 주세요. 손님이 방향을 고른 뒤에 편을 짓습니다.');
  const 모르는 = Object.keys(답).filter((칸) => !Object.hasOwn(답자리, 칸) && !빈답인가(답[칸]));
  if (모르는.length) 멈춘다('의뢰서에 이 도구가 모르는 답이 있습니다. tools/PULSE컷표.js 「답자리」 표에 어디로 옮길지 먼저 적어 주세요.', 모르는);
  // 한 프로젝트에는 편 하나다
  let 편들 = []; try { 편들 = fs.readdirSync(방, { withFileTypes: true }).filter((x) => x.isDirectory() && x.name.startsWith('편_')).map((x) => x.name); } catch { /* 주문 폴더가 아직 없다 */ }
  if (편들.length > 1) 멈춘다('주문 폴더에 편 폴더가 둘 이상 있어 고르지 않습니다.', 편들);
  if (편들.length && !편꼴.test(편들[0])) 멈춘다('편 폴더 이름이 편_<YYYYMMDD> 꼴이 아니라 아무것도 쓰지 않았습니다. 편이 맞으면 이름을 고치고, 아니면 「편_」으로 시작하지 않게 바꿔 주세요.', 편들);
  const 편 = path.join(방, 편들[0] || `편_${오늘(지금)}`), ref = path.join(편, 'ref'), 앞컷표 = 편들.length ? JSON읽기(path.join(편, '컷표.json')) : null;
  if (편들.length) {
    const 의뢰 = 앞컷표?.의뢰, 연결 = JSON읽기(path.join(편, '앱연결.json')), 승인 = JSON읽기(path.join(편, '손님승인.json')), 이주문 = { 번호, 프로젝트: project.id };
    if (앞컷표 && !객체인가(의뢰)) 멈춘다('있는 편의 컷표에 「의뢰」 칸이 없어 아무것도 쓰지 않았습니다. 다른 편에서 복사해 온 컷표면 새로 시작해 주세요.', [path.join(편, '컷표.json')]);
    같은주문(번호, { 의뢰: 이주문, 지은: 의뢰, 연결, 승인 });
  }
  // 손님 파일 — 주문 폴더가 없거나, 앞에 받은 뒤 답이나 파일이 바뀌었으면 다시 받는다
  const 받은자리 = path.join(방, '손님자료'), 올것 = [...(project.studio.assets || []).map((f) => f.id), ...(project.intake?.files || []).map((f) => f.id)];
  const 파일들 = (request.files || []).filter((f) => 올것.includes(f.id)), 앞의뢰서 = fs.existsSync(path.join(방, '의뢰서.json')) ? JSON읽기(path.join(방, '의뢰서.json')) : null;
  const 받을까 = !앞의뢰서 || JSON.stringify(앞의뢰서.답) !== JSON.stringify(답) || 파일들.some((f) => !fs.existsSync(path.join(받은자리, `${f.id.slice(0, 8)}_${의뢰도구.안전한이름(f.fileName)}`)));
  const 미리 = await 컷표머리(project, 자료짝(파일들, 받은자리, ref).자료, 지금), 쓸칸 = 앞컷표 ? { 의뢰: 미리.컷표.의뢰 } : 미리.컷표;
  const 광고칸 = /^(?:의뢰\.답\.(?:화면글자|표시문구|마무리\.끝문구)|글자\[\d+\]\.글)$/, 샌 = 연락처찾기(쓸칸).filter((길) => !(광고연락처 && 광고칸.test(길)));
  if (샌.length) 멈춘다(`컷표에 이메일이나 전화번호가 들어가 아무것도 쓰지 않았습니다.${샌.every((길) => 광고칸.test(길)) ? ' 광고 화면에 넣을 번호가 맞으면 --광고연락처를 붙여 다시 돌려 주세요.' : ' 앱의 제작 설계에서 그 칸을 고친 뒤 다시 돌려 주세요.'}`, 샌);
  const 결과 = { 번호, 편, 실행, 새편: !앞컷표, 받을까, 컷표: 미리.컷표 };
  if (!실행) return 결과;
  if (받을까) await 받기(ws, 번호, { 폴더: 집 });
  링크없음(방);
  fs.mkdirSync(ref, { recursive: true });
  const 짝 = 자료짝(파일들, 받은자리, ref), 나온 = await 컷표머리(project, 짝.자료, 지금);
  for (const x of 짝.복사) 바꿔쓰기(path.join(편, x.새), fs.readFileSync(x.원));
  for (const x of 나온.복사) if (!fs.existsSync(path.join(편, x.새))) 바꿔쓰기(path.join(편, x.새), fs.readFileSync(x.자료 ? path.join(편, x.자료) : x.원)); // 있는 기준 그림은 기획이 바꿨을 수 있어 덮지 않는다
  // 내려받는 사이 기획이 저장했을 수 있다 — 쓰기 바로 앞에서 다시 읽어 「의뢰」 칸만 갈아 끼운다
  const 지금컷표 = JSON읽기(path.join(편, '컷표.json'));
  if (!!지금컷표 !== !!앞컷표 || (지금컷표 && JSON.stringify(지금컷표.의뢰) !== JSON.stringify(앞컷표.의뢰))) 멈춘다('손님 자료를 받는 사이 컷표.json이 새로 생겼거나 「의뢰」 칸이 바뀌어 쓰지 않았습니다. 다시 돌려 주세요.', [path.join(편, '컷표.json')]);
  const 새컷표 = 지금컷표 ? { ...지금컷표, 의뢰: 나온.컷표.의뢰 } : 나온.컷표;
  바꿔쓰기(path.join(편, '의뢰근거.md'), 근거글(project, 앞컷표 ? { ...나온.컷표 } : 새컷표, 방, !앞컷표));
  JSON쓰기(path.join(편, '컷표.json'), 새컷표); // 맨 끝에 — 여기까지 못 왔으면 다음 실행이 처음부터 다시 짓는다
  return { ...결과, 컷표: 새컷표 };
}
function 만들기보이기(r, 출력) {
  const { 컷표 } = r, { 의뢰 } = 컷표;
  출력(`${r.번호} · ${r.실행 ? (r.새편 ? '편을 지었습니다' : '「의뢰」 칸과 ref/를 새로 읽었습니다') : '미리 보기(아무것도 쓰지 않음)'}`);
  출력(`  자리: ${r.편}`);
  출력(`  ${컷표.편?.이름 || 의뢰.답.제품} · ${의뢰.상품 || '상품 미정'}${의뢰.컷수 ? ` ${의뢰.컷수}컷` : ''} · 받으실 날 ${의뢰.받으실날 || '미정'}`);
  출력(`  방향: ${의뢰.방향 ? `${의뢰.방향.이름} — ${의뢰.방향.한문장}` : '없음(옛 의뢰)'} · 모델: ${의뢰.모델?.이름 || '비움'}`);
  출력(`  손님 자료 ${Object.values(의뢰.자료).flat().filter(Boolean).length}개${r.받을까 && !r.실행 ? ' (실행하면 먼저 내려받음)' : ''}`);
  출력(r.실행 ? '다음: 의뢰근거.md를 읽고 기획과 콘티를 씁니다. 콘티가 끝나면 「올리기 <편>」으로 봅니다.' : r.새편 ? '이대로 지으려면 --실행을 붙입니다.' : '이미 있는 편입니다. 「의뢰」 칸과 ref/의 새 파일만 고치려면 --실행을 붙입니다.');
}

// ───────── 명령 ─────────
const 쓰는법 = ['쓰는 법:', '  node tools/PULSE컷표.js 만들기 <번호> [--실행] [--광고연락처]', '  node tools/PULSE컷표.js 올리기 <편 폴더> [--그림] [--실행] [--앱고침덮기 C3|차례 …] [--잇기 <장면 id>=C1 …]', '  node tools/PULSE컷표.js 의견 <편 폴더>', '  node tools/PULSE컷표.js 대조 <편 폴더> [--잇기 <장면 id>=C7 …]'].join('\n');
const 명령표 = Object.freeze({ 만들기: ['--실행', '--광고연락처'], 올리기: ['--그림', '--실행', '--앱고침덮기', '--잇기'], 의견: [], 대조: ['--잇기', '--json', '--검사', '--판', '--서버만', '--서버없으면주의'] });
function 인자읽기(argv) {
  const [명령, ...나머지] = argv, o = { 명령, 대상: '', 덮기: [], 잇기: [], 판: '' };
  if (!명령표[명령]) throw Object.assign(new Error(쓰는법), { 쓰는법: true });
  for (let i = 0; i < 나머지.length; i++) {
    const a = 나머지[i], 값들 = () => { const 나옴 = []; while (나머지[i + 1] !== undefined && !나머지[i + 1].startsWith('--')) 나옴.push(나머지[++i]); if (!나옴.length) 멈춘다(`${a} 뒤에 값이 없습니다.`); return 나옴; };
    if (!a.startsWith('--')) { if (o.대상) 멈춘다(`남는 인자입니다: ${a}`, ['경로에 빈칸이 있으면 따옴표로 묶어 주세요.']); o.대상 = a; continue; }
    if (!명령표[명령].includes(a)) 멈춘다(`「${명령}」에서 모르는 선택입니다: ${a}`);
    if (a === '--앱고침덮기') o.덮기.push(...값들());
    else if (a === '--잇기') for (const v of 값들()) { const m = /^([^=]+)=(.+)$/.exec(v); if (!m) 멈춘다(`--잇기는 <장면 id>=<컷>으로 적습니다: ${v}`); o.잇기.push({ 장면: m[1].trim(), 컷: m[2].trim() }); }
    else if (a === '--판') [o.판] = 값들();
    else o[a.slice(2)] = true;
  }
  if (!o.대상) throw Object.assign(new Error(쓰는법), { 쓰는법: true });
  // 대조는 굳히는 일과 검사만 하는 일이 다르다 — 섞어 주면 검사하려다 굳히거나 이으려던 것이 무시된다
  if (명령 === '대조' && !(o.검사 || o.json) && (o.판 || o.서버만 || o.서버없으면주의)) 멈춘다('--판, --서버만, --서버없으면주의는 --검사와 함께 씁니다.');
  if (o.서버만 && o.판) 멈춘다('--서버만은 낼 판을 견주지 않습니다. --판과 함께 쓰지 않습니다.');
  if (명령 === '대조' && (o.검사 || o.json) && o.잇기.length) 멈춘다('--잇기는 굳히는 대조에서만 씁니다(--검사, --json과 함께 쓰지 않습니다).');
  return o;
}
async function main(argv, 출력 = (글) => console.log(글)) {
  const 기계 = argv[0] === '대조' && argv.includes('--json');
  try {
    const o = 인자읽기(argv);
    if (기계 || o.검사) {
      const 판글 = o.판 ? JSON읽기(o.판) : null;
      if (o.판 && !판글) 멈춘다(`낼 판을 적은 파일이 없어 견주지 못했습니다: ${o.판}`);
      const r = await 굽기전대조(o.대상, { 판글, 서버만: !!o.서버만, 서버없으면: o.서버없으면주의 ? '주의' : '걸림' });
      if (기계) 출력(JSON.stringify({ 도구: 'PULSE컷표 대조', ...r })); else 대조보이기({ ...r, 편: o.대상, 굳힘: false, 서버만: !!o.서버만 }, 출력);
      return r.항목.some((x) => x.등급 === '걸림') ? 1 : 0;
    }
    return await 접속해서(async (ws) => {
      if (o.명령 === '만들기') { 만들기보이기(await 만들기(ws, o.대상, { 실행: !!o.실행, 광고연락처: !!o.광고연락처 }), 출력); return 0; }
      if (o.명령 === '올리기') { const r = await 올리기(ws, o.대상, { 그림: !!o.그림, 실행: !!o.실행, 덮기: o.덮기, 잇기: o.잇기 }); 올리기보이기(r, 출력); return r.멈춤.length ? 1 : 0; }
      if (o.명령 === '의견') { 의견보이기(await 의견(ws, o.대상), 출력); return 0; }
      const r = await 대조(ws, o.대상, { 잇기: o.잇기 }); 대조보이기(r, 출력); return r.항목.some((x) => x.등급 === '걸림') ? 1 : 0;
    });
  } catch (오류) {
    if (기계) { 출력(JSON.stringify({ 도구: 'PULSE컷표 대조', 번호: '', 서버확인: false, 항목: [걸('대조', 오류.message)] })); return 1; }
    console.error(오류.쓰는법 ? 오류.message : `[멈춤] ${오류.message}`);
    return 오류.status === 401 || 오류.code === 'NO_CREDENTIAL' ? 3 : 1;
  }
}
if (require.main === module) main(process.argv.slice(2)).then((코드) => { process.exitCode = 코드; });
module.exports = { 옮김표, 앞컷, 값지문, 장면값, 말다듬기, 줄고르기, 견주기, 판견주기, 서버상태, 올릴계획, 편열기, 앱, 허용동작, 답자리, 연락처찾기, 검사답, 컷표검사, 만들기, 올리기, 의견, 대조, 굽기전대조, 인자읽기, main };
