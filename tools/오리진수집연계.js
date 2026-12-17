#!/usr/bin/env node
'use strict';
/**
 * 오리진 수집 연계(docs/오리진/설계_RSI_v2.md 1.5). 수집 서버가 내보낸 벤치마킹 스냅샷(tools/수집서버/받기.cjs가 받아 둔 것)을
 * 오리진 수집함(docs/오리진/수집함/<부서>.jsonl)으로 잇는다. AI를 부르지 않는다.
 *
 *   node tools/오리진수집연계.js 동기화 [--실행] [--되살림 <카드 id>]… [--원천 <폴더>] [--수집함 <폴더>] [--판 <폴더>] [--요청 <요청.md> --큐 <맞춤요청.json>] [--최소점수 55] [--json]
 *     --실행이 없으면 무엇이 바뀔지만 보이고 아무것도 쓰지 않는다(잠금 포함).
 *   node tools/오리진수집연계.js 요약 [--부서 <부서>] [--상위 10] [--원천 <폴더>] [--수집함 <폴더>] [--판 <폴더>] [--json]
 *     구현가능(유호님 「써 볼 것」이나 근거 확인됨)과 조사필요를 나눠 보인다. 판이 이미 인용한 출처와 「안 씀」 출처는 뺀다. 읽기만 한다.
 *
 * 원천: 기본 SYNK_ORIGIN_SERVER_COLLECT_DIR 또는 <공용 작업본>/.tmp/오리진/수집서버. 날짜 폴더의 오리진-<순번>-<해시>.json만 읽고,
 *   검사(tools/lib/오리진스냅샷.cjs)를 통과하지 못한 것은 쓰지 않고 알린다. 새로 들일 카드는 순번이 가장 큰 스냅샷에서 고르되, 그것이 색인이나 장부보다 뒤처졌으면 들이지 않는다.
 * 결정 장부(<원천>/결정장부.json, git 밖): 모든 스냅샷을 순번 차례로 읽어 카드 id와 주소 열쇠마다 마지막 결정을 남긴다. 스냅샷에서 밀려난
 *   옛 「안 씀」도 풀리지 않는다. 결정을 말하지 않는 스냅샷은 앞 결정을 지우지 않고, 유호님이 다시 고르신 새 결정만 앞 결정을 바꾼다.
 *   장부가 깨졌으면 멈춘다(빈 장부로 시작하면 「안 씀」이 풀린다). 「안 씀」은 카드 id와 게시물 주소(url)에만 번지고 공식 홈페이지(officialUrl)에는 번지지 않는다.
 *   서버가 failed로 알린 카드는 근거 실패로 적고 수집함의 그 줄도 실패로 바꾼다(그 실패를 본 순번이 줄의 수집순번보다 옛것이면 두고, 바꾸면 그 순번을 적는다). 뒤에 확인됨으로 돌아오면 되살린다.
 *   처리한 순번의 내용 해시를 seenSeq에 남겨, 옛 파일이 지워졌어도 같은 순번에 내용이 다르면 SEQ_CONFLICT로 멈추고, 최근 스냅샷의 순번이 전보다 작으면 「순번역전」을 알린다.
 * 기각색인.json(수집함, 커밋됨): 「안 씀」 카드 id와 게시물 주소의 sha256, 그 순번(seq · idSeq · urlSeq)만 담아 판 관문(tools/lib/오리진RSI.js)에 넘긴다.
 *   동기화 · 요약 · 사전채점은 결정 장부와 이 색인을 합쳐 본다. 뒤처진 PC의 옛 결정은 색인의 새 기각을 풀지도, 새로 푼 것을 되막지도 못한다.
 * 들인카드.txt(수집함, 커밋됨, union 병합): 수집함 여섯 파일에 한 번이라도 있었던 카드 id를 한 줄에 하나씩 적는다. 도구는 이 파일을 다시 쓰지 않고
 *   끝에 덧붙이기만 한다(사람이 손대는 것은 병합 충돌을 풀 때뿐이다). --실행은 수집함을 쓴 바로 뒤에 지금 수집함의 새 id를 덧붙인다.
 *   목록에는 있는데 지금 수집함에 없는 카드는 사람이 지운 줄이다. 동기화는 다시 들이지 않고 「사람이 지운 줄이라 넣지 않았다 N줄」과
 *   부서 · 카드 · 제목을 보이며, 요약과 사전채점도 후보에서 뺀다. --실행은 실행의 맨 끝(색인 · 큐 · 요청 · 장부 뒤)에 이번에 알린 카드의
 *   「지움 <id>」 줄을 덧붙여 다음부터 처음 본 삭제와 가른다(처음 본 삭제는 수집함 파일만 되돌린 것일 수 있어 따로 알린다. 되돌릴 때는 수집함 폴더째
 *   되돌린다). 알린 적 없는 삭제(그 카드가 스냅샷에 없거나 다른 거름에 먼저 걸림)에는 붙이지 않는다. 되살린 뒤 다시 지운 카드는 「지움」 줄이 이미 있어
 *   처음 본 삭제로 따로 알리지 않는다(안내 글만 다르다).
 *   되살리기는 파일에 적지 않고 그 실행 한 번에 준다: 동기화 --실행 --되살림 <카드 id>. 최신 스냅샷에 그 카드가 있으면 이번에 들이고, 없거나 다른 거름에
 *   걸리면 알리기만 한다. 목록에 남기는 되살림 표시가 없으니 병합이 옛 되살리기를 되살릴 일도 없다.
 *   목록이 없으면 이번에는 가리지 않고 지금 수집함으로 만든다. 카드 id 꼴이 아닌 줄(병합 충돌 표시 등)이 있거나 있는 목록이 통째로 비었으면 멈춘다
 *   (빈 목록으로 시작하면 지운 줄이 다시 들어온다. 잘렸으면 git에서 되살리고, 처음부터 다시 만들려면 파일을 지운다. 그러면 지운 줄 기억이 모두 사라진다).
 *   목록이 없는데 수집함에 카드가 있으면 미리 보기와 실행 모두 「지운 줄을 가리지 못했다」고 알린다. 실행 중에 깨지면 덧붙이고 알린다.
 * 실행 중에 사람이나 git이 수집함 jsonl을 바꾸면(지운 줄 등) 처음 읽은 글로 되쓰지 않게, 쓰기 바로 앞에 쓸 부서 파일을 다시 읽어 다르면 아무것도 쓰지 않고 멈춘다.
 * 수집함 줄: 수집함의 10칸(날짜 · 부서 · 수집 · 제목 · 출처 · 대상 · 칭찬 · 불만 · 지표 · 시험)에 수집카드 · 유호님결정 · 근거상태 · 사전점수 · 분해표 · 수집순번(그 값을 적은 스냅샷 순번) ·
 *   서버값(서버가 마지막으로 준 글, { 칭찬, 지표 })을 더한다. 같은 수집카드가 다시 오면 분해표 · 근거상태 · 사전점수 · 유호님결정은 서버 값으로 갱신한다.
 *   분해표는 서버 몫이라 사람이 고쳐도 매번 덮인다. 바로잡을 값은 지표와 칭찬 칸에 적는다.
 *   글 칸은 칸마다 세 갈래로 판정한다(git merge-file처럼 공통 바탕을 본다). 지표와 v3의 칭찬만 다시 고치고, 불만 · 시험 · 제목 · 대상은 처음 들일 때만 쓴다.
 *   - 바탕(지난 서버 값): 서버값.지표와 서버값.칭찬이다. 서버값이 없는 옛 줄의 지표는 분해표.검증수치를, 칭찬은 그 줄의 수집순번과
 *     같은 순번의 v3 스냅샷이 준 칭찬만 바탕으로 본다. 그 스냅샷이 없거나 v2였으면 바탕이 없는 것으로 보고, 덮지 않고 사람이 고친 칸으로 알린다.
 *   - 지금 칸 값이 바탕과 같을 때만 새 서버 값으로 바꾼다. 빈 칸은 채운다. 서버 값이 바탕 그대로면 지금 칸을 둔다.
 *   - 둘 다 바탕과 다르면 사람이 고친 칸이다. 지금 값을 두고 새 서버 값은 줄의 서버새값({ <칸>: { 값, 순번 } })에 남기며, 출력에 「사람이 고친 칸이라 두었다 N칸」과 수집카드 · 칸을 보인다.
 *     기획은 이 줄을 보고 주소를 다시 열지 정한다. 도구는 주소를 열지 않고, 강제로 덮는 옵션도 없다. 지금 칸이 새 서버 값과 같아지면 그 칸의 서버새값을 지운다.
 *   - 바탕과 상관없이 칸 안에 「(<날짜> …확인」 메모가 있거나 줄의 사람확인(칸 이름 목록)에 그 칸이 있으면 사람이 고친 칸이다.
 *     지표에 서버값도 분해표도 없어 바탕을 모르는 줄은 이 표시가 있을 때만 두고, 없으면 예전처럼 새 값으로 바꾼다.
 *   서버값과 서버새값만 바뀐 줄은 「바탕 기록」으로 세고 값 갱신 목록에 넣지 않는다. 같은 순번의 실패나 사람이 수동실패로 고정한 줄은 실패로 둔다.
 *   최신 순번이 줄의 수집순번과 색인의 seq보다 옛것이면 아무 칸도 고치지 않는다.
 *   공개 저장소라 인용(quote) · 메모(note)는 싣지 않고, 메일 · 전화 · 로컬 경로 · 열쇠 꼴은 가리고, 추적 매개변수는 뗀다. 열쇠나 개인정보가 든 주소는 들이지 않는다.
 * 맞춤요청.json(정본, 묶음 2가 쓴다): { version: 1, requests: [{ cardId, reasonKey, 부서, 질문, 핵심어?: [], 수집카드?, status: 'open' | 'answered' }] }.
 *   요청에 적힌 수집 카드가 확인됨으로 들어왔으면 answered로 바꾸고 요청.md의 그 줄을 - [x]로 닫는다. 그 밖에는 장(cardId)이 판에 있으면 관문을 다시 돌려
 *   그 사유가 풀렸을 때만(이미 집혔거나 끝난 장이면 card-closed로 바로), 장이 없으면 핵심어가 둘 이상 맞는 확인된 줄이 둘 이상일 때만 닫는다. 잠금은 정규화 경로 차례로 잡는다(요청발행과 같다).
 * v1부터 v3까지 읽는다. v1은 옛 4키를 6키로 옮긴다(LAB → ACADEMY, PATH → LIFE, SHIFT 그대로, PULSE는 핵심말로 하나로 좁힐 수 있을 때만).
 *   v2와 v3는 6키를 쓰고, v3는 사실별 출처를 대표 출처와 대조한다.
 * 끝 코드: 0 됨 · 1 다른 쪽이 잠갔다 · 2 쓰임 틀림이나 오류.
 * 시험: node --test tests/오리진수집연계.test.js
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { acquireLock, replaceFile } = require('./lib/backup-primitives.cjs');
const { 공용작업본 } = require('./lib/공용작업본.js');
const { 스냅샷꼴, 스냅샷파일식, 오리진스냅샷검사, 아이디식, 구스냅샷꼴, 판단들, 분해칸, 추적떼기, 안전한공개주소: 공개주소검사, 안전URL, 같은쪽주소, 비밀꼴, 경로꼴, 인용모으기, 인용지우기 } = require('./lib/오리진스냅샷.cjs');
const 부서정의 = require('./lib/부서정의.cjs');
const { 부서들, 주소떼기 } = 부서정의; // 수집함 중 자동화 키 6개만 동기화한다.
const { 주소열쇠, 주소꺼내기, 게시물단위 } = require('./수집/오리진원천수집.js');

const 저장소 = path.resolve(__dirname, '..');
const 하루꼴 = /^\d{4}-\d{2}-\d{2}$/;
const 기본원천 = () => process.env.SYNK_ORIGIN_SERVER_COLLECT_DIR || path.join(공용작업본(저장소), '.tmp', '오리진', '수집서버');
const 기본수집함 = () => path.join(저장소, 'docs', '오리진', '수집함');
/**
 * 수집함 · 보고에 싣는 출처 주소(검수 r3 P1-2): 열쇠 · 개인정보가 든 주소는 거절하고(공개주소검사), 남은 주소도 안전URL로 공개 쿼리만 남긴다
 * (SAMLResponse · RelayState처럼 처음 보는 인증 쿼리는 뗀다). 어느 한쪽이라도 거절하면 ''이다.
 */
const 안전한공개주소 = (u) => { const 깨끗 = 공개주소검사(u); return (깨끗 && 안전URL(깨끗)) || ''; };
const 기본판 = () => path.join(저장소, 'docs', '오리진', '판');

class 연계오류 extends Error { constructor(글, 코드 = 2) { super(글); this.코드 = 코드; } }

/* ── 파일 ──────────────────────────────────────────────────── */

const 읽기 = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
function 원자쓰기(file, 글) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const 임시 = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  try { fs.writeFileSync(임시, 글, { flag: 'wx' }); replaceFile(임시, file); } finally { fs.rmSync(임시, { force: true }); }
}
const 줄끝 = (글) => (/\r\n/.test(글 || '') ? '\r\n' : '\n');

/** 잠금을 차례대로 모두 잡는다. 하나라도 못 잡으면 잡은 것을 풀고 멈춘다(아무것도 쓰기 전이다). */
function 모두잠그기(대상들, 기다림ms) {
  // 요청발행과 같은 차례(정규화 경로 사전순)로 잡아 서로 기다리다 멈추지 않게 한다.
  const files = require('./lib/오리진RSI.js').잠금차례(대상들);
  const 풀기들 = [];
  const 풀기 = () => { while (풀기들.length) 풀기들.pop()(); };
  const 끝 = Date.now() + 기다림ms;
  for (const file of files) {
    let 하나 = null;
    for (;;) {
      try { 하나 = acquireLock(file); } catch (e) { 풀기(); throw e; }
      if (하나 || Date.now() >= 끝) break;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
    if (!하나) { 풀기(); throw new 연계오류(`다른 쪽이 쓰고 있어 멈췄다: ${path.basename(file)}`, 1); }
    풀기들.push(하나);
  }
  return 풀기;
}

/* ── 스냅샷과 결정 장부 ────────────────────────────────────── */

/**
 * 원천의 스냅샷을 모두 검사해 순번 차례로 → { 정상: [{ 파일, 날, v }], 불량: [{ 파일, 까닭 }] }. 파일 이름은 원천 아래 상대 경로다.
 * 순번과 내용이 모두 같은 것은 하나로 보고, 순번은 같은데 내용이 다르면 SEQ_CONFLICT로 멈춘다(어느 쪽이 맞는지 알 수 없다).
 */
/** v1 항목 하나의 부서를 새 6키로 옮긴다(내용 해시는 검사 때 이미 맞췄으므로 그대로 둔다). */
function 옛항목옮기기(x) {
  const t = x.teardown || {};
  const 글 = [x.title, x.summary, x.whyUs, ...Object.values(t).flat().map((y) => (typeof y === 'string' ? y : y?.값))].filter((v) => typeof v === 'string').join('\n');
  const depts = [];
  for (const d of x.depts || []) {
    const 새 = d === 'PULSE' ? 부서정의.PULSE좁히기(글) : 부서정의.옛부서정규화(d);
    if (새 && !depts.includes(새)) depts.push(새);
  }
  return { ...x, dept: depts[0] ?? null, depts };
}
/** 검사를 지난 스냅샷의 부서를 6키로 읽는다. v2와 v3에는 이미 6키가 들어 있다. */
function 스냅샷부서맞춤(v) {
  if (v.schema !== 구스냅샷꼴) return v;
  return { ...v, items: v.items.map(옛항목옮기기) };
}

function 스냅샷읽기(원천) {
  const 정상 = [], 불량 = [];
  let 날들 = [];
  try { 날들 = fs.readdirSync(원천, { withFileTypes: true }).filter((e) => e.isDirectory() && 하루꼴.test(e.name)).map((e) => e.name).sort(); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  for (const 날 of 날들) {
    for (const e of fs.readdirSync(path.join(원천, 날), { withFileTypes: true })) {
      if (!e.name.startsWith('오리진-') || !e.name.endsWith('.json')) continue;
      const 파일 = `${날}/${e.name}`;
      const m = 스냅샷파일식.exec(e.name);
      if (!m || !e.isFile()) { 불량.push({ 파일, 까닭: 'NAME' }); continue; }
      let r;
      try { r = 오리진스냅샷검사(fs.readFileSync(path.join(원천, 날, e.name)), m[2], m[1]); } catch { r = { 됨: false, 까닭: 'UNREADABLE' }; }
      if (r.됨) 정상.push({ 파일, 날, v: 스냅샷부서맞춤(r.스냅샷) }); else 불량.push({ 파일, 까닭: r.까닭 });
    }
  }
  // 같은 순번 · 같은 내용이 두 날짜에 있으면 나중 것을 남긴다.
  정상.sort((a, b) => a.v.seq - b.v.seq || 견주기(b.날, a.날) || Date.parse(b.v.exportedAt) - Date.parse(a.v.exportedAt));
  const 고른 = [];
  for (const x of 정상) {
    const 앞 = 고른.at(-1);
    if (앞?.v.seq !== x.v.seq) { 고른.push(x); continue; }
    if (앞.v.contentHash !== x.v.contentHash) throw new 연계오류(`SEQ_CONFLICT: 순번 ${x.v.seq}에 내용이 다른 스냅샷이 둘 있어 멈췄다(장부를 쓰지 않았다): ${앞.파일}, ${x.파일}`);
  }
  return { 정상: 고른, 불량 };
}

const 견주기 = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const 장부파일 = (원천) => path.join(원천, '결정장부.json');
const 장부칸인가 = (o) => Boolean(o) && typeof o === 'object' && !Array.isArray(o)
  && Object.values(o).every((x) => x && 판단들.includes(x.status) && Number.isSafeInteger(x.seq) && (x.decidedAt === null || Number.isFinite(Date.parse(x.decidedAt))));

const 순번해시인가 = (o) => Boolean(o) && typeof o === 'object' && !Array.isArray(o) && Object.entries(o).every(([k, h]) => /^[1-9]\d{0,5}$/.test(k) && /^[0-9a-f]{64}$/.test(h));
const 근거칸인가 = (o) => Boolean(o) && typeof o === 'object' && !Array.isArray(o)
  && Object.values(o).every((x) => x && ['실패', '확인됨'].includes(x.근거상태) && Number.isSafeInteger(x.seq));

/** 결정 장부를 읽는다. 없으면 빈 장부, 깨졌으면 멈춘다. */
function 장부읽기(원천) {
  const 글 = 읽기(장부파일(원천));
  if (글 === null) return { version: 1, lastSeq: 0, ids: {}, urls: {}, evidence: {}, seenSeq: {} };
  let v;
  try { v = JSON.parse(글); } catch { v = null; }
  if (!v || v.version !== 1 || !장부칸인가(v.ids) || !장부칸인가(v.urls) || !(v.evidence === undefined || 근거칸인가(v.evidence)) || !(v.seenSeq === undefined || 순번해시인가(v.seenSeq))
    || !(v.lastSeq === undefined || (Number.isSafeInteger(v.lastSeq) && v.lastSeq >= 0))) throw new 연계오류('결정 장부가 깨져 멈췄다(빈 장부로 시작하면 「안 씀」이 풀린다): 결정장부.json');
  const 적힌순번 = [v.ids, v.urls, v.evidence || {}].flatMap((o) => Object.values(o).map((x) => x.seq));
  return { version: 1, lastSeq: Math.max(0, v.lastSeq ?? 0, ...적힌순번), ids: v.ids, urls: v.urls, evidence: v.evidence || {}, seenSeq: v.seenSeq || {} };
}

/** 스냅샷들을 순번 차례로 장부에 쌓는다. 더 옛 순번은 이미 적힌 결정을 되돌리지 못하고, 전에 본 순번의 내용이 달라졌으면 멈춘다. */
function 장부쌓기(장부, 정상) {
  const seenSeq = { ...(장부.seenSeq || {}) };
  for (const { 파일, v } of 정상) {
    const 앞 = seenSeq[String(v.seq)];
    if (앞 !== undefined && 앞 !== v.contentHash) throw new 연계오류(`SEQ_CONFLICT: 순번 ${v.seq}은 전에 다른 내용으로 처리했다(장부를 쓰지 않았다): ${파일}`);
    seenSeq[String(v.seq)] = v.contentHash;
  }
  const ids = new Map(Object.entries(장부.ids)), urls = new Map(Object.entries(장부.urls)), 근거 = new Map(Object.entries(장부.evidence || {}));
  let lastSeq = 장부.lastSeq || 0;
  const 때 = (x) => (x.decidedAt ? Date.parse(x.decidedAt) : null);
  for (const { v } of 정상) {
    const 결정들 = [
      ...v.items.filter((x) => x.유호님결정).map((x) => ({ x, 칸: { status: x.유호님결정, decidedAt: x.decidedAt, seq: v.seq } })),
      ...v.suppressed.map((x) => ({ x, 칸: { status: '안 씀', decidedAt: x.decidedAt, seq: v.seq } })),
    ];
    for (const { x, 칸 } of 결정들) {
      const 앞 = ids.get(x.id);
      if (!앞 || 칸.seq >= 앞.seq) ids.set(x.id, 칸);
      // 같은 주소를 가리키는 카드가 여럿일 수 있다: 더 늦게 하신 결정을 따르고, 때를 모르면 새 순번을, 그래도 같으면 「안 씀」을 따른다.
      // 공식 홈페이지(officialUrl)와 사이트 첫 쪽에는 번지지 않는다 — 그 회사의 다른 기능까지 막히기 때문이다.
      for (const u of x.url && 게시물단위(x.url) ? [주소열쇠(x.url)].filter(Boolean) : []) {
        const 옛 = urls.get(u);
        const [a, b] = [옛 && 때(옛), 때(칸)];
        const 새로 = !옛 || (a !== null && b !== null && a !== b ? b > a : 칸.seq !== 옛.seq ? 칸.seq > 옛.seq : 칸.status === '안 씀');
        if (새로) urls.set(u, 칸);
      }
    }
  }
  for (const { v } of 정상) {
    lastSeq = Math.max(lastSeq, v.seq);
    const 새 = (id, 칸) => { const 앞 = 근거.get(id); if (!앞 || 칸.seq >= 앞.seq) 근거.set(id, 칸); };
    for (const x of v.failed) 새(x.id, { 근거상태: '실패', checkedAt: x.checkedAt, seq: v.seq });
    // 실패했던 카드만 되살린다(확인된 카드를 모두 적지 않는다).
    for (const x of v.items) if (근거.has(x.id) && 항목유효근거(x, undefined, v.schema) === '확인됨') 새(x.id, { 근거상태: '확인됨', seq: v.seq });
  }
  const 줄세움 = (m) => Object.fromEntries([...m].sort(([a], [b]) => (a < b ? -1 : 1)));
  return { version: 1, lastSeq, ids: 줄세움(ids), urls: 줄세움(urls), evidence: 줄세움(근거), seenSeq };
}

/** 장부에서 이 카드 id와 게시물 주소들의 결정 → id의 「안 씀」 · 「써 볼 것」이 먼저, 그다음 주소의 「안 씀」, 그다음 id와 주소의 나머지 결정. 없으면 null. */
function 결정찾기(장부, id, 주소들) {
  const 것 = (o, k) => (k && Object.hasOwn(o, k) ? o[k].status : null);
  const 내것 = 것(장부.ids, id);
  if (내것 === '안 씀' || 내것 === '써 볼 것') return 내것;
  const 주소것 = (u) => { const k = 주소열쇠(u); return 것(장부.urls, k) || (k && 장부.기각해시?.has(sha256(k)) ? '안 씀' : null); };
  const 모두 = [내것, ...주소들.filter(Boolean).map(주소것)].filter(Boolean);
  return 모두.includes('안 씀') ? '안 씀' : 모두[0] || null;
}

/** 장부에 적힌 이 카드의 근거: 실패 · 확인됨(실패했다가 되살아남) · null(적힌 것 없음). */
const 근거찾기 = (장부, id) => (id && Object.hasOwn(장부.evidence || {}, id) ? 장부.evidence[id].근거상태 : null);

/** 장부의 근거 기록이 수집함 줄보다 옛것이 아닐 때만 그 근거를 준다(옛 실패가 더 새 확인을 덮지 않게). */
const 줄순번 = (o) => (Number.isSafeInteger(o?.수집순번) ? o.수집순번 : 0);
const 줄근거찾기 = (장부, id, 순번) => { const 근거 = 근거찾기(장부, id); return 근거 && 장부.evidence[id].seq >= 순번 ? 근거 : null; };

/* ── 기각색인(공개) ────────────────────────────────────────── */

const 기각색인이름 = '기각색인.json';
const sha256 = (글) => crypto.createHash('sha256').update(글).digest('hex');
/** 수집함의 기각색인. 없으면 null, 깨졌으면 멈춘다(빈 색인으로 시작하면 기각이 풀린다). */
function 기각색인읽기(수집함) {
  const 글 = 읽기(path.join(수집함, 기각색인이름));
  if (글 === null) return null;
  const v = require('./lib/오리진RSI.js').기각색인풀기(글);
  if (!v) throw new 연계오류(`기각색인이 깨져 멈췄다: ${기각색인이름}`);
  return v;
}
/**
 * 결정 장부와 기각색인을 합친 유효 결정(장부와 같은 꼴 + 기각해시). 높은 순번이 먼저고 같으면 「안 씀」이다.
 *   색인의 기각은 그 항목의 순번보다 새롭고 색인 전체의 순번보다 옛것이 아닌 결정만 푼다.
 *   색인에 푼 자리(기각 목록에는 없고 순번만 있음)가 있으면 그보다 옛 「안 씀」은 버린다.
 */
function 색인합치기(장부, 색인) {
  if (!색인) return 장부;
  const 합 = (앞, 기각들, 순번표, 열쇠) => {
    const 새 = { ...앞 }, 기각 = new Set(기각들);
    for (const [k, 칸] of Object.entries(앞)) {
      const h = 열쇠(k), 순번 = Object.hasOwn(순번표, h) ? 순번표[h] : null;
      if (기각.has(h)) {
        if (칸.status === '안 씀') continue;
        if (칸.seq > (순번 ?? 0) && 칸.seq >= 색인.seq) 기각.delete(h);
        else 새[k] = { status: '안 씀', decidedAt: null, seq: 순번 ?? 0 };
      } else if (순번 !== null && 칸.status === '안 씀' && 칸.seq < 순번) delete 새[k];
    }
    return { 새, 기각 };
  };
  const a = 합(장부.ids, 색인.ids, 색인.idSeq, (k) => k), b = 합(장부.urls, 색인.urlSha256, 색인.urlSeq, sha256);
  for (const id of a.기각) if (!Object.hasOwn(a.새, id)) a.새[id] = { status: '안 씀', decidedAt: null, seq: Object.hasOwn(색인.idSeq, id) ? 색인.idSeq[id] : 0 };
  return { ...장부, ids: a.새, urls: b.새, 기각해시: b.기각 };
}

/**
 * 앞 색인과 유효 결정(색인합치기)으로 새 색인을 만든다. 「안 씀」을 더하고, 유호님이 다시 고르신 것만 빼면서 그 순번은 남긴다.
 * 카드 id와 주소의 sha256, 순번만 담는다. 기각이 하나도 없어도 본 순번(seq)은 남긴다. 스냅샷을 한 번도 보지 않았고 앞 색인도 없으면 null.
 */
function 기각색인만들기(앞, 장부) {
  const 유효 = 색인합치기(장부, 앞);
  const 최신PC = (장부.lastSeq || 0) >= (앞?.seq || 0);
  const 낸다 = (결정들, 앞기각, 앞순번, 열쇠) => {
    const 기각 = new Set(앞기각), 순번 = new Map(Object.entries(앞순번));
    for (const [k, x] of Object.entries(결정들)) {
      const h = 열쇠(k);
      if (x.status === '안 씀') { if (!(기각.has(h) && 순번.has(h))) { 기각.add(h); if (x.seq > 0) 순번.set(h, x.seq); } } else {
        // 이미 푼 자리도 더 새 순번으로 올린다: 사이의 재기각까지만 본 PC가 되막지 못하게. 처음 보는 카드는 앞선 PC만 적는다.
        const 풀림 = 기각.delete(h);
        if (x.seq > (순번.get(h) ?? 0) && (풀림 || 순번.has(h) || 최신PC)) 순번.set(h, x.seq);
      }
    }
    return [[...기각].sort(), Object.fromEntries([...순번].sort(([p], [q]) => 견주기(p, q)))];
  };
  const [ids, idSeq] = 낸다(유효.ids, 앞?.ids || [], 앞?.idSeq || {}, (k) => k);
  const [urlSha256, urlSeq] = 낸다(유효.urls, 앞?.urlSha256 || [], 앞?.urlSeq || {}, sha256);
  return 앞 || 장부.lastSeq || ids.length || urlSha256.length ? { version: 1, seq: Math.max(앞?.seq || 0, 장부.lastSeq || 0), ids, urlSha256, idSeq, urlSeq } : null;
}

/* ── 들인 카드(공개) ───────────────────────────────────────── */

const 들인카드이름 = '들인카드.txt';
const 들인카드머리 = [
  '# 수집함 여섯 파일에 한 번이라도 있었던 카드 id(node tools/오리진수집연계.js 동기화 --실행이 끝에 덧붙이기만 한다. 손으로 고치는 것은 병합 충돌을 풀 때뿐이다).',
  '# 「지움 」이 붙은 줄은 사람이 수집함에서 지운 카드라 다시 들이지 않는다. 되살리려면 node tools/오리진수집연계.js 동기화 --실행 --되살림 <카드 id>.',
];
/** 목록 글 → { 카드, 지움 }. 엄격하면 카드 id 꼴이 아닌 줄이나 통째로 빈 글(잘린 파일)에 멈추고, 아니면 그런 줄을 건너뛰고 깨짐을 센다. */
function 들인카드풀기(글, 엄격 = true) {
  const 카드 = new Set(), 지움 = new Set();
  let 머리 = false, 깨짐 = 0;
  for (const [i, 줄] of 글.replace(/^\uFEFF/, '').split(/\r?\n/).entries()) {
    const t = 줄.trim();
    if (!t) continue;
    if (t.startsWith('#')) { 머리 = true; continue; }
    const m = /^(지움 )?(\S+)$/.exec(t);
    if (!m || !아이디식.test(m[2])) {
      if (엄격) throw new 연계오류(`들인 카드 목록 ${i + 1}째 줄이 카드 id가 아니라 멈췄다(병합 충돌이면 표시만 지우고 두 쪽 id를 모두 남긴다): ${들인카드이름}`);
      깨짐 += 1;
      continue;
    }
    카드.add(m[2]);
    if (m[1]) 지움.add(m[2]);
  }
  if (엄격 && !머리 && !카드.size) throw new 연계오류(`들인 카드 목록이 통째로 비어 멈췄다(잘렸으면 git에서 되살리고, 처음부터 다시 만들려면 파일을 지운다. 그러면 지운 줄 기억이 모두 사라진다): ${들인카드이름}`);
  return { 카드, 지움, 깨짐 };
}
/** 수집함에 한 번이라도 있었던 카드 id와 지난 실행이 이미 알린 삭제 → { 카드, 지움 }. 없으면 null. */
function 들인카드읽기(수집함) {
  const 글 = 읽기(path.join(수집함, 들인카드이름));
  return 글 === null ? null : 들인카드풀기(글);
}
/** 지금 수집함 여섯 파일에 있는 카드 id. */
function 수집함카드들(수집함) {
  return new Set(부서들.flatMap((d) => 수집함읽기(수집함, d).줄들.map((l) => l.o?.수집카드).filter((id) => typeof id === 'string')));
}
/** 사람이 지운 카드: 들인 카드 목록에는 있는데 지금 수집함 어디에도 없는 id. 목록이 없으면 빈 모음이다. */
function 지운카드들(수집함, 있는카드 = 수집함카드들(수집함), 들인 = 들인카드읽기(수집함)) {
  return new Set(들인 ? [...들인.카드].filter((id) => !있는카드.has(id)) : []);
}
/** 목록 끝에 아직 없는 id 줄과 「지움」 줄을 덧붙인다. 있는 줄은 고치지도 지우지도 차례를 바꾸지도 않는다(사람이나 병합이 그새 바꾼 글을 덮지 않게).
 *  「지움」은 목록에 아직 있는 카드에만 붙인다. 덧붙이는 묶음은 늘 줄바꿈으로 시작한다(읽은 뒤 다른 쪽이 끝 줄바꿈 없이 덧붙여도 줄이 붙지 않게, 빈 줄은 무해하다).
 *  목록이 없으면 처음목록과 더할 것으로 정렬해 새로 만들되, 그새 누가 만들었으면 덮지 않고 그 글에 덧붙인다. 덧붙이기 열기는 없는 파일을 만들지 않는다
 *  (그새 지워졌으면 다시 만들기로 돈다). 실행 중에 깨졌으면 덧붙이고 알린다. */
function 들인카드덧붙이기(수집함, 처음목록, 더할카드, 더할지움, 알림) {
  const 파일 = path.join(수집함, 들인카드이름);
  for (let 번 = 0; 번 < 3; 번 += 1) {
    const 글 = 읽기(파일);
    if (글 === null) {
      const 지움 = new Set([...(처음목록?.지움 || []), ...더할지움]);
      const 줄들 = [...new Set([...(처음목록?.카드 || []), ...더할카드, ...더할지움])].filter((id) => 아이디식.test(id)).sort(견주기)
        .map((id) => (지움.has(id) ? `지움 ${id}` : id));
      if (들인카드만들기(파일, [...들인카드머리, ...줄들].join('\n') + '\n')) return;
      continue; // 그새 누가 만들었다: 그 글에 덧붙인다
    }
    const 지금 = 들인카드풀기(글, false);
    if (지금.깨짐) {
      const 글알림 = `${들인카드이름}이 실행 중에 깨졌다(카드 id가 아닌 줄 ${지금.깨짐}개, 다음 실행은 멈춘다). 이번 줄은 끝에 덧붙여 두었으니 충돌 표시만 지운다`;
      if (!알림.includes(글알림)) 알림.push(글알림);
    }
    const 줄들 = [
      ...[...new Set(더할카드)].filter((id) => 아이디식.test(id) && !지금.카드.has(id)).sort(견주기),
      ...[...new Set(더할지움)].filter((id) => 지금.카드.has(id) && !지금.지움.has(id)).sort(견주기).map((id) => `지움 ${id}`),
    ];
    if (!줄들.length) return;
    let fd;
    try { fd = fs.openSync(파일, fs.constants.O_WRONLY | fs.constants.O_APPEND); } catch (e) {
      if (e.code === 'ENOENT') continue; // 그새 지워졌다: 다시 만든다
      throw e;
    }
    try { fs.writeSync(fd, `\n${줄들.join('\n')}\n`); } finally { fs.closeSync(fd); }
    return;
  }
  알림.push(`${들인카드이름}이 적는 사이 계속 생기고 없어져 이번에는 적지 못했다(다음 실행이 다시 적는다)`);
}
/** 있는 파일을 덮지 않고 글을 한 번에 담은 새 파일을 만든다. 만들었으면 true, 그새 누가 만들었으면 false.
 *  임시 파일을 다 쓴 뒤 하드 링크로 건다(있으면 EEXIST). 하드 링크를 못 거는 파일 시스템이면 있으면 실패하는 열기로 만든다. */
function 들인카드만들기(파일, 글) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = path.join(path.dirname(파일), `.${path.basename(파일)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  try {
    fs.writeFileSync(임시, 글, { flag: 'wx' });
    try { fs.linkSync(임시, 파일); return true; } catch (e) {
      if (e.code === 'EEXIST') return false;
      if (!['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EXDEV', 'EINVAL'].includes(e.code)) throw e;
    }
    try { fs.writeFileSync(파일, 글, { flag: 'wx' }); return true; } catch (e) {
      if (e.code === 'EEXIST') return false;
      throw e;
    }
  } finally {
    fs.rmSync(임시, { force: true });
  }
}

/* ── 공개 저장소에 쓸 글과 주소 ────────────────────────────── */

let 가리기약속 = null;
/** 개인정보 가리기는 수집 서버의 것을 그대로 쓴다. */
async function 가리개() {
  가리기약속 ||= import(pathToFileURL(path.join(__dirname, '수집서버', 'lib', '가리기.mjs')).href);
  const { 가리기 } = await 가리기약속;
  const 글 = (v, n = 300) => {
    if (typeof v !== 'string') return '';
    let s = v.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ');
    // 글 속 주소의 추적 매개변수도 뗀다.
    // 따옴표로 묶어 옮긴 긴 글(15자 이상)은 원문 인용이라 싣지 않는다.
    s = s.replace(/“[^“”]{15,}”|"[^"]{15,}"/g, ' ');
    s = s.replace(/https?:\/\/[^\s"'<>\]」』）]+/gi, (u) => 안전한공개주소(u) || '[주소 가림]');
    s = s.replace(비밀꼴, '[가림]').replace(경로꼴, '[경로 가림]');
    s = 가리기(s).글.replace(/\s+/g, ' ').trim();
    return s.length <= n ? s : `${[...s].slice(0, n - 1).join('')}…`;
  };
  return { 글, 주소: 안전한공개주소 };
}

/* ── 수집함 ────────────────────────────────────────────────── */

/** 수집함 한 부서 → { 글, 줄들: [{ 원문, o }] }. 깨진 줄은 원문 그대로 둔다. */
function 수집함읽기(폴더, 부서) {
  const 글 = 읽기(path.join(폴더, `${부서}.jsonl`)) ?? '';
  const 줄들 = 글.split(/\r?\n/).filter((l) => l.trim()).map((원문) => {
    let o = null;
    try { o = JSON.parse(원문.replace(/^﻿/, '')); } catch { /* 깨진 줄 */ }
    // 다른 부서 파일에 섞인 수집 전용 줄도 원문만 보존하고 요약과 동기화에서 뺀다.
    if (부서정의.수집전용부서인가(o?.부서)) o = null;
    return { 원문, o: o && typeof o === 'object' && !Array.isArray(o) ? o : null };
  });
  return { 글, 줄들 };
}
const 줄출처 = (o) => 주소꺼내기(o?.출처);
const 순수URL출처 = (원문) => typeof 원문 === 'string' && 원문.trim() === 줄출처({ 출처: 원문 });

const 값들 = (t, 칸) => t[칸].map((x) => x.값);
const 칭찬칸 = ['첫가치체감', '전환장치', '잘된까닭'];
const 미확인상태 = new Set(['열리지 않음', '확인 못 함', '인용 없음']);
const 자동상태꼬리표 = /\(\s*(?:인용\s*확인|다른\s*출처\s*확인(?:\s*:[^()]*)?|열리지\s*않음(?:\s*:[^()]*)?|확인\s*못\s*함(?:\s*:[^()]*)?|아직\s*확인\s*전(?:\s*:[^()]*)?|인용\s*없음(?:\s*:[^()]*)?|외\s*\d+건)\s*\)/g;
const 분해항목들 = (t, 칸들) => 칸들.flatMap((k) => t[k] || []);
const 출처있는항목 = (x) => Object.hasOwn(x, '출처');
const 항목새형식 = (item, 스키마) => 스키마 === 스냅샷꼴 || 분해칸.some((칸) => item.teardown?.[칸]?.some(출처있는항목));
const 항목대표출처 = (item, 가리개들) => 가리개들.주소(item.officialUrl) || 가리개들.주소(item.url);
const 항목출처 = (x, 가리개들) => x.출처 ? 가리개들.주소(x.출처) : '';

/** 새 스냅샷은 공개 가능한 대표 출처에서 근거를 다시 확인한다. */
function 항목유효근거(item, 가리개들 = { 주소: 안전한공개주소 }, 스키마) {
  if (item.근거상태 !== '확인됨' || !항목새형식(item, 스키마)) return item.근거상태;
  const t = item.teardown || {};
  const 대표 = 항목대표출처(item, 가리개들);
  if (!대표) return '미확인';
  const 일치 = (x) => x.확인 === '확인됨' && 같은쪽주소(대표, 항목출처(x, 가리개들));
  const 수치들 = t.검증수치 || [];
  const 칭찬들 = 분해항목들(t, 칭찬칸);
  if (수치들.length && !수치들.some(일치)) return '미확인';
  if (칭찬들.length && !칭찬들.some(일치)) return '미확인';
  return 수치들.length || 칭찬들.length || 분해항목들(t, 분해칸).some(일치) ? '확인됨' : '미확인';
}

/** 스냅샷 항목의 값을 가리고, 기준 출처와 다른 쪽에서 확인한 사실에는 그 주소를 붙인다. */
function 항목글(item, 가리개들, 기준출처 = 항목대표출처(item, 가리개들)) {
  // 스냅샷에는 인용이 없지만, 인용이 붙은 카드가 바로 들어와도 원문이 새지 않게 한 번 더 지운다.
  const 인용들 = 인용모으기(item.facts);
  const 글 = (v, n) => 가리개들.글(인용지우기(v, 인용들), n);
  const 지운항목들 = (칸) => (item.teardown[칸] || []).map((x) => {
    const 값 = 인용지우기(x.값, 인용들);
    const 새형식 = 출처있는항목(x);
    const 출처 = 항목출처(x, 가리개들);
    const 같은쪽 = 같은쪽주소(기준출처, 출처);
    const 출처확인 = x.확인 === '확인됨' && (!새형식 || 같은쪽);
    const 다른출처확인 = x.확인 === '확인됨' && !출처확인;
    const 다른주소 = 출처 && !같은쪽 ? 출처 : '';
    const 상태 = 다른출처확인 ? '다른 출처 확인' : x.확인 || '아직 확인 전';
    const 꼬리 = ` (${상태}${다른주소 ? `: ${다른주소}` : ''})`;
    const 미확인표시 = 새형식 && x.확인 !== '확인됨' && (미확인상태.has(x.확인) || 칭찬칸.includes(칸));
    return {
      값, 새형식, 출처확인,
      일반: 다른출처확인 || 다른주소 || 미확인표시 ? 값 + 꼬리 : 값,
      확인표시: 값 + (출처확인 ? ' (인용 확인)' : 꼬리),
    };
  }).filter((x) => x.값);
  const 표시잇기 = (목록, 칸) => {
    const 문구들 = 목록.map((x) => x[칸]);
    const 값 = 문구들.join(' / ');
    if (!목록.some((x) => x.새형식) || !/https?:\/\//i.test(값)) return 글(값, 300);
    // URL이 있는 첫 항목은 값과 주소를 온전히 싣고, 이후 항목은 생략 표시까지 600자에 들어갈 때 붙인다.
    const 항목들 = 문구들.map((문구) => 가리개들.글(문구, Infinity)).filter(Boolean);
    let 결과 = 항목들[0] || '';
    for (let i = 1; i < 항목들.length; i += 1) {
      const 다음 = `${결과} / ${항목들[i]}`;
      const 남음 = 항목들.length - i - 1;
      const 꼬리 = 남음 ? ` (외 ${남음}건)` : '';
      if (다음.length + 꼬리.length > 600) return `${결과} (외 ${남음 + 1}건)`;
      결과 = 다음;
    }
    return 결과;
  };
  const 잇기 = (칸) => 표시잇기(지운항목들(칸), '일반');
  const 수치 = 표시잇기(지운항목들('검증수치'), '확인표시');
  const 칭찬목록 = 칭찬칸.flatMap(지운항목들);
  const 대표확인 = 칭찬목록.filter((x) => x.출처확인);
  const 새칭찬 = 칭찬목록.some((x) => x.새형식);
  const 칭찬 = 새칭찬 && !대표확인.length
    ? 표시잇기(칭찬목록, '확인표시')
    : 표시잇기(새칭찬 ? 대표확인 : 칭찬목록, '값');
  return { 인용들, 글, 잇기, 수치, 칭찬 };
}
/** 스냅샷 항목에서 이 도구가 관리하는 칸. */
function 관리칸(item, 결정, 가리개들, 스키마, 기준출처, { 글, 잇기, 수치, 칭찬 } = 항목글(item, 가리개들, 기준출처)) {
  return {
    지표: 수치 || '숫자 확인 못 함', 유호님결정: 결정, 근거상태: 항목유효근거(item, 가리개들, 스키마), 사전점수: item.preScore,
    분해표: { 핵심흐름: 잇기('핵심흐름'), 첫가치체감: 잇기('첫가치체감'), 전환장치: 잇기('전환장치'), 검증수치: 수치, 한계주의: 잇기('한계주의') },
    칭찬: 칭찬 || 글(item.summary), 새형식: 항목새형식(item, 스키마),
  };
}
/** 스냅샷 항목 하나 → 수집함 줄(17칸, 끝의 서버값은 칭찬과 지표의 세 갈래 판정 바탕). 공개해도 되는 주소가 없으면 null. */
function 줄만들기(item, 결정, 가리개들, 오늘, 순번 = 0, 스키마) {
  const 출처 = 항목대표출처(item, 가리개들);
  if (!출처) return null;
  const 글모음 = 항목글(item, 가리개들, 출처);
  const { 인용들, 글 } = 글모음;
  const 관리 = 관리칸(item, 결정, 가리개들, 스키마, 출처, 글모음);
  return {
    날짜: item.lastSeenDate > 오늘 ? 오늘 : item.lastSeenDate, 부서: item.dept, 수집: '수집 서버 benchmark', 제목: 가리개들.글(인용지우기(item.title, 인용들, { 이름: true }), 200), 출처,
    대상: `${item.depts.join(' · ')} 벤치마킹`,
    칭찬: 관리.칭찬,
    불만: 관리.분해표.한계주의, 지표: 관리.지표, 시험: 글(item.whyUs),
    수집카드: item.id, 유호님결정: 관리.유호님결정, 근거상태: 관리.근거상태, 사전점수: 관리.사전점수, 분해표: 관리.분해표, 수집순번: 순번,
    서버값: { 칭찬: 관리.칭찬, 지표: 관리.지표 },
  };
}

/** 그 순번 스냅샷이 이 카드에 준 항목과 그 항목이 v3 꼴인지(옛 줄이 마지막으로 받은 서버 값). 그 순번을 받지 못한 PC면 null. */
function 순번스냅샷항목(정상, 순번, id) {
  for (const { v } of 정상) {
    if (v.seq !== 순번) continue;
    const 항목 = v.items.find((x) => x.id === id);
    return 항목 ? { 항목, 새형식: 항목새형식(항목, v.schema) } : null;
  }
  return null;
}

/* ── 글 칸 세 갈래 판정 ─────────────────────────────────────── */

const 객체인가 = (o) => Boolean(o) && typeof o === 'object' && !Array.isArray(o);
/** 판정의 바탕과 남긴 새 값을 적는 칸. 이것만 바뀐 줄은 값 갱신으로 세지 않는다. */
const 바탕칸 = new Set(['서버값', '서버새값']);
const 글다듬기 = (값) => (typeof 값 === 'string' ? 값.trim() : '');
/**
 * 사람이 주소를 열어 확인하고 적는 메모: 「(2026-12-14 주소에서 확인: …)」, 「(2026.12.7 추가 확인)」, 「(2026-12-17 앱스토어(한국)에서 확인)」.
 * 메모 안의 괄호는 한 겹까지 넘는다. 서버 글은 날짜로 여는 괄호를 쓰지 않는다.
 */
const 날짜확인메모 = /\(\s*\d{4}[-.]\d{1,2}[-.]\d{1,2}(?!\d)(?:[^()]|\([^()]*\))*?확인/;
/** 줄의 사람확인 칸: 칸 이름 목록(["칭찬", "지표"]). 글 한 줄로 적어도 읽는다. */
const 사람확인칸들 = (o) => {
  const 값 = o?.사람확인;
  if (Array.isArray(값)) return 값.filter((x) => typeof x === 'string').map((x) => x.trim());
  return typeof 값 === 'string' ? 값.split(/[\s,·/|]+/).filter(Boolean) : [];
};
/** 바탕과 상관없이 사람이 고친 칸이라고 적힌 칸인가. */
const 사람표시 = (o, 칸) => 사람확인칸들(o).includes(칸) || 날짜확인메모.test(String(o?.[칸] ?? ''));

/**
 * 글 칸 하나의 세 갈래 판정(git merge-file처럼 지금 · 바탕 · 새 서버 값을 함께 본다).
 *   바탕만들기: 지난 서버 값의 목록을 돌린다(같은 값의 다른 꼴, 빈 목록도 있다). 바탕을 모르면 null.
 * 돌림: '같음'(지금이 새 값과 같다) · '바꿈'(사람이 손대지 않았다) · '그대로'(서버 값이 바탕에서 바뀌지 않았다) · '둠'(둘 다 바뀌었다: 사람 값을 둔다).
 */
function 글칸판정(지금값, 새값, 바탕만들기, 사람) {
  const 지금 = 글다듬기(지금값), 새 = 글다듬기(새값);
  if (지금 === 새) return '같음';
  const 바탕들 = 바탕만들기(); // 옛 줄은 스냅샷을 다시 읽으니 같을 때는 부르지 않는다
  if (바탕들 === null) return 사람 ? '둠' : '바꿈'; // 바탕을 모르는 옛 줄: 표시가 있을 때만 사람 칸이다
  const 바탕 = new Set(바탕들.map(글다듬기));
  if (!사람 && (!지금 || 바탕.has(지금))) return '바꿈';
  return 바탕.has(새) ? '그대로' : '둠';
}

/**
 * 지표의 지난 서버 값: 서버값.지표. 분해표.검증수치는 사람이 지표와 함께 고치는 일이 있어, 서버값이 없는 옛 줄에서만 바탕으로 쓴다.
 * 둘 다 없으면 null.
 */
function 지표바탕들(o) {
  if (typeof o?.서버값?.지표 === 'string') return [o.서버값.지표];
  return typeof o?.분해표?.검증수치 === 'string' ? [o.분해표.검증수치.trim() || '숫자 확인 못 함'] : null;
}

/** 칭찬의 바탕이 서버값으로 적혀 있는가. 없으면 이 장 전에 들어온 옛 줄이다. */
const 칭찬바탕있음 = (o) => typeof o?.서버값?.칭찬 === 'string';

/**
 * 칭찬의 지난 서버 값: 서버값.칭찬. 서버값이 없는 옛 줄은 그 줄의 수집순번과 같은 순번의 v3 스냅샷이 실제로 준 칭찬만 바탕으로 본다.
 *   그 스냅샷이 없거나 v2였으면(v2는 칭찬을 다시 맞추지 않는다) 바탕이 없는 것으로 보고, 빈 칸만 채우고 나머지는 두고 알린다.
 *   분해표(사람이 칭찬과 함께 고치기도 한다)와 더 옛 스냅샷으로는 어림하지 않는다.
 */
function 칭찬바탕들(o, 그순번, 가리개들) {
  if (칭찬바탕있음(o)) return [o.서버값.칭찬];
  if (!그순번?.새형식) return [];
  // 같은 글이라도 줄의 대표 주소에 따라 출처 표시가 달라, 두 꼴을 모두 본다
  return [undefined, 가리개들.주소(String(o.출처 || ''))].map((기준출처) => {
    const 그때 = 항목글(그순번.항목, 가리개들, 기준출처);
    return 그때.칭찬 || 그때.글(그순번.항목.summary);
  });
}

/** 명시적 수동 실패와 같은 순번의 실패를 보존한다. */
function 수동실패유지(기존줄, 최신순번) {
  return 기존줄?.근거상태 === '실패' && (기존줄.수동실패 === true || 최신순번 <= 줄순번(기존줄));
}

/** 스냅샷 항목이 장기 하드웨어(frozen_drop)인가: 제목 · 요약 · 우리에게 · 분해표의 모든 중첩 글을 부서정의.항목동결로 본다(오리진RSI와 같은 판정). */
const 항목동결 = (item) => 부서정의.항목동결(item);
/** 수집함 줄이 장기 하드웨어(frozen_drop)인가: 동결 전에 들어온 옛 줄도 요약 후보 · 요청 마감 근거로 쓰지 않는다. 제목 · 칭찬 · 시험 · 분해표의 모든 중첩 글. */
const 줄동결 = (o) => 부서정의.줄동결(o);

/** 들일 자격 → null(됨)이나 까닭. */
function 자격(item, 결정, 최소점수, 가리개들, 스키마) {
  if (결정 === '안 씀') return '안 씀';
  if (!item.dept || !부서들.includes(item.dept)) return '부서 모름';
  const 근거 = 항목유효근거(item, 가리개들, 스키마);
  if (근거 === '실패') return '근거 실패';
  if (결정 === '써 볼 것') return null;
  if (item.screenStatus !== 'pass') return '판정 통과 아님';
  if (근거 !== '확인됨') return '근거 미확인';
  return item.preScore >= 최소점수 ? null : '점수 모자람';
}

/* ── 맞춤 요청 ─────────────────────────────────────────────── */

const 흔한말 = new Set(('있는 없는 가운데 같은 것과 것을 것은 무엇 어떤 얼마나 그때 그때의 사용자 사용자가 사람 사람이 제품 서비스 도구 기능 화면 사례 근거 숫자 숫자가 숫자로 수치 지표 검증 확인 출처 필요 관련 벤치마킹 벤치마크 '
  + 'ARTIST CONTENTS ACADEMY LIFE MARKETING SHIFT ALL LAB PULSE PATH artist contents academy life marketing shift all lab pulse path 최근 실제 실제로 하는 되는 만든 쓰는 보여 주는 대한 위한 및 또는 있고 있게 하게 the and for with').split(' '));
const 낱말 = (글) => [...new Set(String(글 || '').normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => [...w].length >= 2 && !흔한말.has(w) && !/^\d+$/.test(w)))];
const 요청글 = (q) => String(q.질문 ?? q.question ?? q.글 ?? '').replace(/\s+/g, ' ').trim();
const 요청부서 = (q) => q.부서 ?? q.dept;
const 열림 = (q) => (q.status ?? q.상태) === 'open';

/** 요청에 적힌 수집 카드 표시들. */
const 요청표시 = (q) => [q.수집카드, ...[...요청글(q).matchAll(/수집카드:([A-Za-z0-9:._-]+)/g)].map((m) => m[1].replace(/[.:]+$/, ''))].filter(Boolean);

/** 열린 요청 하나와 카드가 맞나: 같은 수집 카드 표시, 또는 같은 부서에서 핵심어 둘 이상. */
function 요청맞나(q, item) {
  if (요청부서(q) !== item.dept) return false;
  if (요청표시(q).includes(item.id)) return true;
  return 낱말맞나(q, [item.title, item.summary, item.whyUs, ...['핵심흐름', '첫가치체감', '전환장치', '검증수치', '한계주의', '형식', '잘된까닭'].flatMap((k) => 값들(item.teardown, k))].filter(Boolean).join(' '));
}
/** 열린 요청 하나와 수집함 줄이 낱말로 맞나. */
function 요청줄맞나(q, o) {
  const t = o.분해표 && typeof o.분해표 === 'object' ? Object.values(o.분해표) : [];
  const 주소뗀글 = (칸들) => 주소떼기(칸들.filter((v) => typeof v === 'string').join(' '));
  const 제목시험 = 주소뗀글([o.제목, o.시험]);
  const 근거글 = 주소뗀글([o.칭찬, o.불만, o.지표, ...t]).replace(자동상태꼬리표, ' ');
  return 낱말맞나(q, `${제목시험} ${근거글}`);
}
function 낱말맞나(q, 글) {
  const 카드말 = 낱말(글);
  const 준것 = q.핵심어 ?? q.keywords;
  const 핵심 = Array.isArray(준것) && 준것.length ? 낱말(준것.join(' ')) : 낱말(요청글(q).replace(/수집카드:\S+/g, ''));
  // 카드 낱말이 핵심어로 시작하면 맞은 것이다(조사가 붙은 말: 「완료율」과 「완료율이」).
  return 핵심.filter((w) => 카드말.some((c) => c.startsWith(w) || (w.startsWith(c) && [...c].length >= 3 && [...w].length - [...c].length <= 2))).length >= 2;
}

function 큐읽기(file) {
  const 글 = 읽기(file);
  if (글 === null) return null;
  let v;
  try { v = JSON.parse(글.replace(/^﻿/, '')); } catch { v = null; }
  if (!v || v.version !== 1 || !Array.isArray(v.requests) || !v.requests.every((q) => q && typeof q === 'object')) throw new 연계오류(`맞춤 요청 큐의 꼴이 틀렸다: ${path.basename(file)}`);
  return v;
}

/** 판 폴더의 장 하나. 없으면 null. */
function 판장(폴더, id) {
  if (typeof id !== 'string' || !/^\d{6}-[\p{L}\p{N}_-]+$/u.test(id)) return null;
  const 글 = 읽기(path.join(폴더, `${id}.md`));
  return 글 === null ? null : require('./오리진판.js').장풀기(글, `${id}.md`);
}

/* ── 동기화 ────────────────────────────────────────────────── */

const 서울오늘 = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);

/** 동기화 한 번 → 보고. 옵션: 실행 · 원천 · 수집함 · 판 · 큐 · 요청 · 최소점수 · 지금 · 기다림ms. */
async function 동기화(옵션 = {}) {
  const 원천 = path.resolve(옵션.원천 || 기본원천());
  const 수집함 = path.resolve(옵션.수집함 || 기본수집함());
  // 다른 수집함을 주면 큐와 요청도 그 폴더의 것이다(시험이 저장소의 요청.md를 고치지 않게).
  const 큐 = path.resolve(옵션.큐 || path.join(수집함, '맞춤요청.json'));
  const 요청 = path.resolve(옵션.요청 || path.join(수집함, '요청.md'));
  require('./lib/오리진RSI.js').요청경로검사({ 요청: 옵션.요청, 큐: 옵션.큐, 요청파일: 요청, 큐파일: 큐 });
  const 판폴더 = path.resolve(옵션.판 || path.join(수집함, '..', '판'));
  const 최소점수 = 옵션.최소점수 ?? 55;
  const 지금 = 옵션.지금 ?? Date.now();
  const 오늘 = 서울오늘(지금);
  const 실행 = 옵션.실행 === true;
  const 되살림 = new Set(옵션.되살림 || []);
  for (const id of 되살림) if (typeof id !== 'string' || !아이디식.test(id)) throw new 연계오류(`--되살림의 값이 카드 id가 아니다: ${id}`);
  const 가리개들 = await 가리개();
  let 풀기 = null;
  if (실행) 풀기 = 모두잠그기([장부파일(원천), 큐, 요청, ...부서들.map((d) => path.join(수집함, `${d}.jsonl`))], 옵션.기다림ms ?? 5000);
  try {
    // 잠근 뒤에 모두 새로 읽는다.
    const { 정상, 불량 } = 스냅샷읽기(원천);
    const 앞장부 = 장부읽기(원천);
    const 쌓은장부 = 장부쌓기(앞장부, 정상);
    const 앞색인 = 기각색인읽기(수집함);
    const 장부 = 색인합치기(쌓은장부, 앞색인); // 판단은 합친 결정으로 하고, 파일에는 이 PC가 본 것만 쌓는다
    const 큐값 = 큐읽기(큐);
    const 최신 = 정상.at(-1)?.v || null;
    const 알림 = [];
    const 새것 = [...정상].sort((a, b) => 견주기(a.날, b.날) || Date.parse(a.v.exportedAt) - Date.parse(b.v.exportedAt)).at(-1);
    if (새것 && 새것.v.seq < 장부.lastSeq) 알림.push(`순번역전: 가장 최근 스냅샷(${새것.파일})의 순번 ${새것.v.seq}이 전에 본 순번 ${장부.lastSeq}보다 작다. 서버가 초기화됐는지 확인한다`);
    const 함 = Object.fromEntries(부서들.map((d) => [d, 수집함읽기(수집함, d)]));
    const 있는카드 = new Set();
    const 주소소유자 = Object.fromEntries(부서들.map((d) => [d, new Map()]));
    for (const d of 부서들) {
      const 소유자 = 주소소유자[d];
      for (const [i, { o }] of 함[d].줄들.entries()) {
        if (!o) continue;
        const u = 줄출처(o);
        const id = typeof o.수집카드 === 'string' ? o.수집카드 : null;
        if (id) 있는카드.add(id);
        // 버린 카드의 회사 홈페이지는 같은 회사의 다른 카드를 막지 않는다.
        if (!u || (id && 결정찾기(장부, id, []) === '안 씀' && !게시물단위(u))) continue;
        const 열쇠 = 주소열쇠(u);
        if (!소유자.has(열쇠)) 소유자.set(열쇠, new Set());
        소유자.get(열쇠).add(i);
      }
    }
    const 있는주소 = Object.fromEntries(부서들.map((d) => [d, new Set(주소소유자[d].keys())]));
    const 들인 = 들인카드읽기(수집함);
    const 지운 = 지운카드들(수집함, 있는카드, 들인); // 새로 들이기 전에 센다
    if (!들인 && 있는카드.size) 알림.push(`${들인카드이름}이 없어 이번에는 사람이 지운 줄을 가리지 못했다. 지운 적이 있으면 git에서 되살린 뒤 다시 돌린다(처음 쓰는 PC면 이번 --실행이 지금 수집함으로 만든다)`);
    const 되살린 = [];
    const 바뀐부서 = new Set(), 갱신 = [], 근거갱신 = [], 줄갱신 = [], 순번갱신 = [], 유입 = [], 제외 = {}, 사람칸 = [], 지운줄 = [];
    let 바탕기록 = 0; // 서버값 · 서버새값만 바뀐 줄
    // 이 PC의 최신 스냅샷이 다른 PC가 이미 올린 것보다 옛것이면 줄의 값을 되돌리지 않는다.
    const 최신인가 = Boolean(최신) && 최신.seq >= Math.max(장부.lastSeq, 앞색인?.seq ?? 0);
    const 최신항목 = new Map((최신인가 ? 최신.items : []).map((x) => [x.id, x]));

    // 1. 이미 들어 있는 줄의 결정 — 뒤늦은 「안 씀」을 적고, 이 도구가 적었던 결정이 바뀌었으면 따라간다.
    for (const d of 부서들) {
      const 소유자 = 주소소유자[d];
      for (const [i, 줄] of 함[d].줄들.entries()) {
        if (!줄.o) continue;
        const u = 줄출처(줄.o);
        const id = typeof 줄.o.수집카드 === 'string' ? 줄.o.수집카드 : null;
        // 더 새 스냅샷으로 적은 줄이나 색인이 있으면 이 PC의 옛 값으로 결정 · 근거 · 값을 고치지 않는다(기각은 색인으로 관문에 닿는다).
        const 앞순번 = 줄순번(줄.o);
        if (!최신인가 || 최신.seq < 앞순번) continue;
        const item = id ? 최신항목.get(id) : undefined;
        const 결정 = 결정찾기(장부, id, item ? [item.url] : u ? [u] : []);
        const 관리 = item ? 관리칸(item, 결정, 가리개들, 최신.schema) : null;
        // 실패는 늘 적고, 되살리는 것은 실패로 적혀 있던 줄만 한다. 최신 스냅샷에 다시 온 카드는 그 근거를 따르되, 미확인으로는 되살리지 않는다.
        // 실패는 그 실패를 실제로 본 순번으로 견주고 적는다: 8번 실패 → 10번 확인을 놓친 PC가 11번을 받아 10번 줄을 되돌리지 않게.
        // 복구도 같다: 10번 실패 줄을 8번 복구 기록이 덮지 않게.
        const 장부근거 = 줄근거찾기(장부, id, 앞순번);
        const 수동실패 = (관리?.근거상태 === '확인됨' || 줄.o.수동실패 === true)
          && 수동실패유지(줄.o, 최신.seq);
        const 고침 = (칸들, 순번 = 최신.seq) => {
          줄.o = { ...줄.o, ...칸들, 수집순번: 순번 };
          for (const [k, v] of Object.entries(칸들)) if (v === undefined) delete 줄.o[k]; // 다 풀린 서버새값을 지운다
          줄.원문 = JSON.stringify(줄.o);
          바뀐부서.add(d);
        };
        let 근거 = 관리?.근거상태 ?? (줄.o.근거상태 === '실패' ? 장부근거 : null);
        if (수동실패 || 장부근거 === '실패' || (줄.o.근거상태 === '실패' && 근거 !== '확인됨')) 근거 = '실패';
        if (근거 && 줄.o.근거상태 !== 근거) {
          근거갱신.push({ 부서: d, 수집카드: id, 앞: 줄.o.근거상태 ?? null, 근거상태: 근거 });
          고침({ 근거상태: 근거 }, 장부근거 === 근거 ? 장부.evidence[id].seq : 최신.seq);
        } else if (!수동실패 && 장부근거 === '실패' && 줄.o.근거상태 === '실패' && 장부.evidence[id].seq > 줄순번(줄.o)) {
          // 다시 확인한 실패도 순번을 남긴다: 7번 실패 → 10번 재실패 줄을 8번 복구가 덮지 않게.
          고침({}, 장부.evidence[id].seq);
          순번갱신.push({ 부서: d, 수집카드: id, 수집순번: 장부.evidence[id].seq });
        }
        const 앞 = 줄.o.유호님결정 ?? null;
        if (관리) {
          const 새출처 = 관리.새형식 ? 항목대표출처(item, 가리개들) : '';
          const 새열쇠 = 주소열쇠(새출처);
          const 새주소줄들 = 소유자.get(새열쇠);
          const 중복출처 = 새주소줄들 && (새주소줄들.size > 1 || !새주소줄들.has(i));
          const 출처갱신가능 = 새출처 && !수동실패 && 결정 !== '안 씀'
            && 순수URL출처(줄.o.출처) && !같은쪽주소(u, 새출처) && !중복출처;
          const 기준출처 = 관리.새형식 && !출처갱신가능 ? 가리개들.주소(u) : 새출처;
          const 표시관리 = 기준출처 === 새출처 ? 관리 : 관리칸(item, 결정, 가리개들, 최신.schema, 기준출처);
          const { 사전점수, 분해표 } = 표시관리;
          const 새칸 = {};
          // 글 칸은 칸마다 세 갈래로 판정한다. 사람이 고친 칸은 두고 새 서버 값은 서버새값에 남긴다.
          const 앞새값 = 객체인가(줄.o.서버새값) ? 줄.o.서버새값 : null;
          const 남은새값 = { ...(앞새값 || {}) };
          const 둔칸 = [];
          const 판정하기 = (칸, 새값, 바탕만들기) => {
            const 판정 = 글칸판정(줄.o[칸], 새값, 바탕만들기, 사람표시(줄.o, 칸));
            if (판정 === '바꿈') 새칸[칸] = 새값;
            if (판정 === '바꿈' || 판정 === '같음') delete 남은새값[칸];
            if (판정 !== '둠') return;
            if (남은새값[칸]?.값 !== 새값) 남은새값[칸] = { 값: 새값, 순번: 최신.seq };
            둔칸.push(칸);
          };
          판정하기('지표', 표시관리.지표, () => 지표바탕들(줄.o)); // 옛 줄의 바탕은 이번에 바꾸기 전의 분해표다
          Object.assign(새칸, { 사전점수, 분해표 });
          // 바탕: 서버가 값을 줄 때마다 바꾼다(사람 칸을 두었어도 다음 판정의 바탕은 이번 서버 값이다). 칭찬은 다시 맞추는 v3에서만 적는다.
          const 서버값 = { ...(객체인가(줄.o.서버값) ? 줄.o.서버값 : {}) };
          if (관리.새형식) {
            판정하기('칭찬', 표시관리.칭찬, () => 칭찬바탕들(줄.o, 순번스냅샷항목(정상, 앞순번, id), 가리개들));
            서버값.칭찬 = 표시관리.칭찬;
          }
          서버값.지표 = 표시관리.지표;
          새칸.서버값 = 서버값;
          if (Object.keys(남은새값).length) 새칸.서버새값 = 남은새값;
          else if (Object.hasOwn(줄.o, '서버새값')) 새칸.서버새값 = undefined;
          if (둔칸.length) 사람칸.push({ 부서: d, 수집카드: id, 칸: 둔칸 });
          if (출처갱신가능) {
            새칸.출처 = 새출처;
            const 옛열쇠 = 주소열쇠(u), 옛주소줄들 = 소유자.get(옛열쇠);
            if (옛주소줄들?.delete(i) && !옛주소줄들.size) 소유자.delete(옛열쇠);
            소유자.set(새열쇠, new Set([i]));
            있는주소[d].add(새열쇠);
          }
          const 바뀐칸 = Object.entries(새칸).filter(([k, v]) => JSON.stringify(줄.o[k]) !== JSON.stringify(v));
          if (바뀐칸.length) {
            고침(Object.fromEntries(바뀐칸));
            const 보일칸 = 바뀐칸.map(([k]) => k).filter((k) => !바탕칸.has(k));
            if (보일칸.length) 줄갱신.push({ 부서: d, 수집카드: id, 칸: 보일칸 });
            else 바탕기록 += 1;
          }
          // 값이 그대로여도 다시 확인한 순번은 남긴다: 7번 확인 → 10번 재확인 줄을 8번 실패가 덮지 않게.
          if (관리.근거상태 === '확인됨' && 줄.o.근거상태 === '확인됨' && 최신.seq > 줄순번(줄.o)) {
            고침({}, 최신.seq);
            순번갱신.push({ 부서: d, 수집카드: id, 수집순번: 최신.seq });
          }
        }
        if (!결정 || 결정 === 앞 || (결정 !== '안 씀' && !item && !Object.hasOwn(줄.o, '유호님결정'))) continue;
        고침({ 유호님결정: 결정 });
        갱신.push({ 부서: d, 수집카드: id, 출처: 안전한공개주소(u) || null, 앞, 결정 });
      }
    }

    // 2. 새로 들일 카드
    let frozenDropped = 0;
    for (const item of 최신?.items || []) {
      const 결정 = 결정찾기(장부, item.id, [item.url]);
      const 뺌 = (까닭) => { 제외[까닭] = (제외[까닭] || 0) + 1; };
      // 0번 동결 차단: 모든 스냅샷을 PC에서 다시 본다. 장기 하드웨어 항목은 수집함에 넣지 않고 센다.
      if (항목동결(item)) { frozenDropped += 1; 뺌('동결 차단'); continue; }
      const 까닭 = 근거찾기(장부, item.id) === '실패' ? '근거 실패' : 자격(item, 결정, 최소점수, 가리개들, 최신.schema);
      if (까닭) { 뺌(까닭); continue; }
      // 더 새 스냅샷을 본 PC가 있으면 이 PC의 「확인됨」은 그새 실패했을 수 있다.
      if (!최신인가) { 뺌('뒤처진 스냅샷'); continue; }
      if (있는카드.has(item.id)) { 뺌('이미 있음'); continue; }
      const 줄 = 줄만들기(item, 결정, 가리개들, 오늘, 최신.seq, 최신.schema);
      if (!줄) { 뺌('공개할 주소 없음'); continue; }
      if ([item.url, item.officialUrl, 줄.출처].map(주소열쇠).some((k) => k && 있는주소[item.dept].has(k))) { 뺌('이미 있음'); continue; }
      if (!줄.제목) { 뺌('제목 없음'); continue; }
      if (지운.has(item.id) && !되살림.has(item.id)) { 뺌('사람이 지움'); 지운줄.push({ 부서: item.dept, 수집카드: item.id, 제목: 줄.제목, 처음: !들인.지움.has(item.id) }); continue; }
      if (지운.has(item.id)) 되살린.push({ 부서: item.dept, 수집카드: item.id, 제목: 줄.제목 });
      있는카드.add(item.id);
      있는주소[item.dept].add(주소열쇠(줄.출처));
      함[item.dept].줄들.push({ 원문: JSON.stringify(줄), o: 줄 });
      바뀐부서.add(item.dept);
      유입.push(줄);
    }
    for (const id of 되살림) {
      if (!지운.has(id)) 알림.push(`--되살림 ${id}: 사람이 지운 줄로 기억한 카드가 아니라 할 일이 없다`);
      else if (!되살린.some((x) => x.수집카드 === id)) 알림.push(`--되살림 ${id}: 최신 스냅샷에 없거나 다른 거름에 걸려 되살리지 못했다(그 카드가 다시 오면 같은 명령으로 되살린다)`);
    }

    // 3. 맞춤 요청 — 이번에 들인 것만이 아니라 수집함의 확인된 줄 전체와 견준다(수집함만 쓰고 멈췄던 회차도 다음 실행에서 이어진다).
    const 마감 = [];
    let 요청글값 = 읽기(요청), 요청바뀜 = false, 큐바뀜 = false;
    const 새색인 = 기각색인만들기(앞색인, 쌓은장부);
    if (큐값) {
      const RSI = require('./lib/오리진RSI.js');
      const 때 = new Date(지금).toISOString();
      const 마감하기 = (q, 누가) => {
        RSI.요청마감(q, 누가, 때);
        큐바뀜 = true;
        마감.push({ 부서: 요청부서(q), cardId: q.cardId ?? q.카드 ?? null, 질문: 요청글(q), 수집카드: 누가 });
      };
      // 사람이 요청.md에서 먼저 닫은 줄을 큐에 옮긴다.
      for (const q of RSI.수동마감찾기(큐값, 요청글값 ?? '')) 마감하기(q, 'manual');
      // 이미 집혔거나 끝난 장의 요청은 부서 자리만 붙잡으므로 닫는다.
      for (const q of RSI.끝난장요청들(큐값, (id) => RSI.장상태읽기(판폴더, id))) 마감하기(q, 'card-closed');
      // 요청 마감 판정(관문)에는 동결 줄을 뺀 수집함만 넘긴다(검수 r3 P1-6): 동결 줄을 인용한 카드가 요청을 gate로 닫지 못하게.
      const 수집함글 = { ...Object.fromEntries(부서들.map((d) => [d, 함[d].줄들.filter((l) => !(l.o && 줄동결(l.o))).map((l) => l.원문).join('\n')])), 기각색인: 새색인 ? JSON.stringify(새색인) : null };
      // 버렸거나 실패한 카드와 그 게시물 주소로는 요청을 닫지 않는다(관문과 같이 카드의 「써 볼 것」만 주소의 막힘보다 앞선다).
      const 줄카드 = (o) => (typeof o.수집카드 === 'string' ? o.수집카드 : null);
      const 줄결정 = (o) => { const u = 줄출처(o); return 결정찾기(장부, 줄카드(o), u ? [u] : []); };
      const 카드나쁨 = (o) => o.유호님결정 === '안 씀' || o.근거상태 === '실패' || 줄근거찾기(장부, 줄카드(o), 줄순번(o)) === '실패';
      const 나쁜줄 = 부서들.flatMap((d) => 함[d].줄들.map((l) => l.o)).filter((o) => o && 카드나쁨(o));
      const 나쁜카드 = new Set(나쁜줄.map(줄카드).filter(Boolean));
      const 나쁜주소 = new Set(나쁜줄.map(줄출처).filter((u) => u && 게시물단위(u)).map(주소열쇠));
      const 막힌줄 = (o) => {
        if (줄동결(o)) return true; // 장기 하드웨어 줄은 요청 마감 근거가 되지 않는다
        const id = 줄카드(o), 결정 = 줄결정(o);
        if (카드나쁨(o) || (id && (나쁜카드.has(id) || 결정찾기(장부, id, []) === '안 씀'))) return true;
        if (id && (결정 === '써 볼 것' || o.유호님결정 === '써 볼 것')) return false;
        return 결정 === '안 씀' || 나쁜주소.has(주소열쇠(줄출처(o)));
      };
      for (const q of 큐값.requests.filter(열림)) {
        const 확인줄 = (함[요청부서(q)]?.줄들 || []).map((l) => l.o).filter((o) => o && !막힌줄(o) && (o.근거상태 ?? (옛줄확인(o) ? '확인됨' : '')) === '확인됨');
        const 명시 = 확인줄.find((o) => 요청표시(q).includes(o.수집카드));
        const 장 = 판장(판폴더, q.cardId ?? q.카드);
        const 걸림 = 장 && q.reasonKey ? RSI.RSI관문판정(장, { 지금ms: 지금, 대상상태: '기획됨', RSI강제: true, 수집함글 }) : null;
        // 장이 관문에 걸린 상태(요청 사유나 근거 결함 잔존)면 수집 카드를 명시했어도 닫지 않는다.
        const 근거요청 = String(q.reasonKey).startsWith('evidence-');
        if (명시 && !(걸림 && 걸림.some((x) => x.사유키 === q.reasonKey || x.사유키.startsWith('evidence-')))) { 마감하기(q, 명시.수집카드); continue; }
        const 맞는 = 확인줄.filter((o) => 요청줄맞나(q, o));
        if (걸림) {
          // 장이 있으면 낱말이 아니라 관문이 정한다: 그 사유가 실제로 풀렸을 때만 닫는다.
          if (!걸림.some((x) => x.사유키 === q.reasonKey || (근거요청 && x.사유키.startsWith('evidence-')))) 마감하기(q, 맞는[0]?.수집카드 ?? 'gate');
        } else if (new Set(맞는.map((o) => 주소열쇠(줄출처(o)) || o.수집카드)).size >= 2) 마감하기(q, 맞는.at(-1).수집카드 ?? 'evidence');
      }
      if (요청글값 !== null) {
        const 새글 = RSI.닫힌줄맞춤(요청글값, 큐값);
        if (새글 !== 요청글값) { 요청글값 = 새글; 요청바뀜 = true; }
      }
    }

    // 4. 쓰기 — 수집함 → 들인 카드 새 id → 기각색인 → 큐 → 요청.md → 장부 → 들인 카드 「지움」
    if (실행) {
      // 실행 중에 사람이나 git이 쓸 부서 파일을 바꿨으면(줄을 지움 등) 처음 읽은 줄로 되쓰면 그 손질이 조용히 사라진다. 하나라도 다르면 아무것도 쓰지 않는다.
      const 바뀐파일 = [...바뀐부서].filter((d) => (읽기(path.join(수집함, `${d}.jsonl`)) ?? '') !== 함[d].글);
      if (바뀐파일.length) throw new 연계오류(`실행 중에 수집함 ${바뀐파일.map((d) => `${d}.jsonl`).join(', ')}이 바뀌어 아무것도 쓰지 않고 멈췄다. 다시 돌린다`);
      for (const d of 바뀐부서) {
        const 끝 = 줄끝(함[d].글);
        원자쓰기(path.join(수집함, `${d}.jsonl`), 함[d].줄들.map((l) => l.원문).join(끝) + 끝);
      }
      // 새 id는 수집함을 쓴 바로 뒤에 덧붙인다: 먼저 붙이고 수집함 쓰기가 실패하면 방금 들인 카드가 지운 줄로 남고, 뒤의 장부 쓰기가 실패해도 들인 기록은 남아야 한다.
      들인카드덧붙이기(수집함, 들인, 있는카드, [], 알림);
      const 색인글 = 새색인 && `${JSON.stringify(새색인, null, 1)}\n`;
      if (색인글 && 색인글 !== 읽기(path.join(수집함, 기각색인이름))) 원자쓰기(path.join(수집함, 기각색인이름), 색인글);
      if (큐바뀜) 원자쓰기(큐, JSON.stringify(큐값, null, 2) + '\n');
      if (요청바뀜) 원자쓰기(요청, 요청글값);
      if (정상.length && JSON.stringify(쌓은장부) !== JSON.stringify(앞장부)) 원자쓰기(장부파일(원천), JSON.stringify(쌓은장부, null, 1) + '\n');
      // 「지움」은 맨 끝에 붙인다: 색인 · 장부 쓰기가 실패해 출력하지 못한 삭제에 붙으면 처음 본 삭제 안내를 잃는다.
      들인카드덧붙이기(수집함, 들인, [], 지운줄.map((x) => x.수집카드), 알림);
    }
    return {
      실행, 스냅샷: { 정상: 정상.length, 불량, 최신순번: 최신?.seq ?? null }, 장부: { 카드: Object.keys(장부.ids).length, 주소: Object.keys(장부.urls).length },
      유입: 유입.map((x) => ({ 부서: x.부서, 제목: x.제목, 출처: x.출처, 수집카드: x.수집카드, 유호님결정: x.유호님결정, 근거상태: x.근거상태, 사전점수: x.사전점수 })), 갱신, 근거갱신, 줄갱신, 순번갱신, 사람칸, 지운줄, 되살린, 바탕기록, 알림, 제외, 마감,
      frozenDropped, 서버frozenDropped: 최신?.counts?.frozenDropped ?? 0,
    };
  } finally {
    if (풀기) 풀기();
  }
}

/* ── 요약 ──────────────────────────────────────────────────── */

/** 판의 장들이 인용한 주소 열쇠와 수집 카드 id. */
function 판인용(폴더) {
  const 주소들 = new Set(), 카드들 = new Set();
  let names = [];
  try { names = fs.readdirSync(폴더).filter((n) => n.endsWith('.md')); } catch { /* 판이 없음 */ }
  for (const n of names) {
    const 글 = 읽기(path.join(폴더, n)) || '';
    for (const m of 글.matchAll(/https?:\/\/[^\s"'<>\]」』）]+/gi)) { const k = 주소열쇠(주소꺼내기(m[0])); if (k) 주소들.add(k); }
    for (const m of 글.matchAll(/수집카드\s*[:：]\s*([A-Za-z0-9][A-Za-z0-9:._-]*)/g)) 카드들.add(m[1].replace(/[.:]+$/, ''));
  }
  return { 주소들, 카드들 };
}

/** 사람이 모은 옛 줄(근거상태 칸 없음)은 지표에 확인한 날이 적힌 것만 확인됨으로 본다. */
const 옛줄확인 = (o) => /\d{4}[-.]\d{1,2}[-.]\d{1,2}[^.()]{0,14}확인(?!\s*(?:못|안|불가|되지|하지))/.test(String(o.지표 || ''));

async function 요약(옵션 = {}) {
  const 원천 = path.resolve(옵션.원천 || 기본원천());
  const 수집함 = path.resolve(옵션.수집함 || 기본수집함());
  const 상위 = 옵션.상위 ?? 10;
  const 가리개들 = await 가리개();
  const { 정상, 불량 } = 스냅샷읽기(원천);
  const 장부 = 색인합치기(장부쌓기(장부읽기(원천), 정상), 기각색인읽기(수집함));
  const 최신 = 정상.at(-1)?.v || null;
  const 인용 = 판인용(path.resolve(옵션.판 || 기본판()));
  const 고른부서 = 옵션.부서 ? [옵션.부서] : 부서들;
  const 후보 = [], 본 = new Set();
  const 제외 = { '안 씀': 0, '판에 인용됨': 0, '근거 실패': 0 };
  const 넣기 = ({ 부서, 제목, 주소들, 결정주소들 = 주소들, 출처, 수집카드, 결정, 근거상태, 사전점수, 지표, 날짜, 어디 }) => {
    const 열쇠들 = 주소들.map(주소열쇠).filter(Boolean);
    const 표 = [수집카드 && `카드 ${수집카드}`, ...열쇠들.map((k) => `${부서} ${k}`)].filter(Boolean);
    if (!표.length || 표.some((x) => 본.has(x))) return;
    const 마지막 = 결정찾기(장부, 수집카드, 결정주소들) || 결정;
    // 버린 카드의 회사 홈페이지가 같은 회사의 성한 카드를 숨기지 않게, 걸러낸 뒤에 주소를 적는다. 버린 것은 그 카드(카드 없는 줄은 게시물 주소)만 적는다.
    if (마지막 === '안 씀' || 근거상태 === '실패') {
      제외[마지막 === '안 씀' ? '안 씀' : '근거 실패'] += 1;
      for (const x of 수집카드 ? [`카드 ${수집카드}`] : 주소들.filter(게시물단위).map((u) => `${부서} ${주소열쇠(u)}`)) 본.add(x);
      return;
    }
    // 판이 카드로 인용한 것도 그 회사 주소를 같이 쓰는 다른 카드를 숨기지 않게, 주소는 이 거름 뒤에 적는다.
    if (열쇠들.some((k) => 인용.주소들.has(k)) || (수집카드 && 인용.카드들.has(수집카드))) {
      제외['판에 인용됨'] += 1;
      if (수집카드) 본.add(`카드 ${수집카드}`);
      return;
    }
    표.forEach((x) => 본.add(x));
    후보.push({ 부서, 제목, 출처, 수집카드, 유호님결정: 마지막, 근거상태, 사전점수, 지표, 날짜, 어디 });
  };
  const 함줄 = Object.fromEntries(부서들.map((d) => [d, 수집함읽기(수집함, d).줄들.map((l) => l.o).filter(Boolean)]));
  const 지운 = 지운카드들(수집함);
  const 줄넣기 = (d, o, 덧주소들 = []) => {
    if (줄동결(o)) { 제외['동결 차단'] = (제외['동결 차단'] || 0) + 1; return; } // 동결 전에 들어온 옛 수집함 줄도 후보에 올리지 않는다
    const u = 줄출처(o);
    const 수집카드 = typeof o.수집카드 === 'string' ? o.수집카드 : null;
    const 줄근거 = o.근거상태 ?? (옛줄확인(o) ? '확인됨' : '미확인');
    const 근거상태 = o.수동실패 === true && 줄근거 === '실패' ? 줄근거 : 줄근거찾기(장부, 수집카드, 줄순번(o)) || 줄근거;
    넣기({
      부서: d, 제목: 가리개들.글(String(o.제목 || ''), 200), 주소들: [...(u ? [u] : []), ...덧주소들], 출처: 안전한공개주소(u) || null, 수집카드, 결정: o.유호님결정 ?? null,
      근거상태, 사전점수: Number.isFinite(o.사전점수) ? o.사전점수 : null, 지표: 가리개들.글(String(o.지표 || '')), 날짜: String(o.날짜 || ''), 어디: '수집함',
    });
  };
  const 카드줄 = new Map(); // 카드 id → 순번이 가장 큰 수집함 줄
  for (const d of 부서들) for (const o of 함줄[d]) if (typeof o.수집카드 === 'string' && !(줄순번(카드줄.get(o.수집카드)?.o) >= 줄순번(o) && 카드줄.has(o.수집카드))) 카드줄.set(o.수집카드, { d, o });
  // 스냅샷을 먼저 본다. 같은 카드의 수집함 줄이 더 큰 순번으로 적혔으면 그 줄을 쓴다.
  for (const x of 최신?.items || []) {
    const 새줄 = 카드줄.get(x.id);
    if (새줄 && 줄순번(새줄.o) > 최신.seq) {
      if (고른부서.includes(새줄.d)) 줄넣기(새줄.d, 새줄.o, [x.url].filter((u) => u && 게시물단위(u)));
      continue;
    }
    if (!고른부서.includes(x.dept)) continue;
    if (지운.has(x.id)) { 제외['사람이 지움'] = (제외['사람이 지움'] || 0) + 1; continue; } // 기획이 지운 카드는 후보로 다시 올리지 않는다
    if (항목동결(x)) { 제외['동결 차단'] = (제외['동결 차단'] || 0) + 1; continue; } // 동기화와 같이 장기 하드웨어는 후보에 올리지 않는다
    const 관리 = 관리칸(x, x.유호님결정, 가리개들, 최신.schema);
    const 장부근거 = 줄근거찾기(장부, x.id, 줄순번(새줄?.o));
    const 줄실패 = 새줄?.o.근거상태 === '실패';
    const 수동실패 = 줄실패 && 수동실패유지(새줄.o, 최신.seq);
    const 남은실패 = 수동실패 || (관리.근거상태 !== '확인됨' && (줄실패 || 장부근거 === '실패'));
    let 근거상태 = 남은실패 ? '실패' : 관리.근거상태;
    const 최신근거 = 줄근거찾기(장부, x.id, 최신.seq);
    // 장부의 실패는 적용하되, PC에서 미확인으로 내린 근거는 장부로 다시 올리지 않는다.
    if (!수동실패 && 최신근거 && (최신근거 === '실패' || 관리.근거상태 === x.근거상태)) 근거상태 = 최신근거;
    const 지표 = x.teardown.검증수치.some(출처있는항목) ? 관리.분해표.검증수치 : 가리개들.글(값들(x.teardown, '검증수치').join(' / '));
    넣기({
      부서: x.dept, 제목: 가리개들.글(x.title, 200), 주소들: [x.url, x.officialUrl].filter(Boolean), 결정주소들: [x.url].filter(Boolean), 출처: 항목대표출처(x, 가리개들) || null, 수집카드: x.id,
      결정: x.유호님결정, 근거상태, 사전점수: x.preScore, 지표, 날짜: x.lastSeenDate, 어디: '스냅샷',
    });
  }
  for (const d of 고른부서) {
    for (const o of 함줄[d]) {
      // 같은 카드의 줄이 여럿이면 순번이 가장 큰 줄을 본다.
      const 새줄 = typeof o.수집카드 === 'string' ? 카드줄.get(o.수집카드) : null;
      if (새줄 && 줄순번(새줄.o) > 줄순번(o)) continue;
      줄넣기(d, o);
    }
  }
  const 글견주기 = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  후보.sort((a, b) => Number(b.유호님결정 === '써 볼 것') - Number(a.유호님결정 === '써 볼 것') || (b.사전점수 ?? -1) - (a.사전점수 ?? -1) || 글견주기(b.날짜, a.날짜) || 글견주기(a.출처 || '', b.출처 || ''));
  const 구현 = 후보.filter((x) => x.유호님결정 === '써 볼 것' || x.근거상태 === '확인됨');
  const 조사 = 후보.filter((x) => !구현.includes(x));
  return { 최신순번: 최신?.seq ?? null, 불량, 부서: 옵션.부서 || null, 전체: { 구현가능: 구현.length, 조사필요: 조사.length }, 구현가능: 구현.slice(0, 상위), 조사필요: 조사.slice(0, 상위), 제외 };
}

/* ── 명령줄 ────────────────────────────────────────────────── */

const 쓰임 = `쓰임:
  node tools/오리진수집연계.js 동기화 [--실행] [--되살림 <카드 id>]… [--원천 <폴더>] [--수집함 <폴더>] [--판 <폴더>] [--요청 <요청.md> --큐 <맞춤요청.json>] [--최소점수 55] [--json]
  node tools/오리진수집연계.js 요약 [--부서 <${부서들.join('|')}>] [--상위 10] [--원천 <폴더>] [--수집함 <폴더>] [--판 <폴더>] [--json]`;

function 인자읽기(argv) {
  const [명령, ...나머지] = argv;
  const 허용 = { 동기화: ['실행', 'json', '원천', '수집함', '판', '큐', '요청', '최소점수', '되살림'], 요약: ['json', '부서', '상위', '원천', '수집함', '판'] };
  if (!Object.hasOwn(허용, 명령 ?? '')) throw new 연계오류(쓰임);
  const o = {};
  for (let i = 0; i < 나머지.length; i += 1) {
    const 이름 = 나머지[i].startsWith('--') ? 나머지[i].slice(2) : '';
    if (!허용[명령].includes(이름) || (Object.hasOwn(o, 이름) && 이름 !== '되살림')) throw new 연계오류(`모르는 인자: ${나머지[i]}\n${쓰임}`);
    if (이름 === '실행' || 이름 === 'json') { o[이름] = true; continue; }
    const 값 = 나머지[i += 1];
    if (값 === undefined || 값 === '' || 값.startsWith('--')) throw new 연계오류(`--${이름}의 값이 없다\n${쓰임}`);
    if (이름 === '되살림') {
      if (!아이디식.test(값)) throw new 연계오류(`--되살림의 값이 카드 id가 아니다: ${값}`);
      (o.되살림 ||= []).push(값);
      continue;
    }
    o[이름] = 값;
  }
  const 수 = (이름, 낮, 높) => {
    if (o[이름] === undefined) return;
    if (!/^\d{1,4}$/.test(o[이름]) || Number(o[이름]) < 낮 || Number(o[이름]) > 높) throw new 연계오류(`--${이름}은 ${낮}~${높} 정수다`);
    o[이름] = Number(o[이름]);
  };
  수('최소점수', 0, 100);
  수('상위', 1, 1000);
  if (o.부서 !== undefined) o.부서 = 부서정의.옛부서정규화(o.부서) ?? o.부서; // 소문자와 옛 키(LAB · PATH)도 받는다
  if (o.부서 !== undefined && !부서들.includes(o.부서)) throw new 연계오류(`모르는 부서: ${o.부서}`);
  return { 명령, 옵션: o };
}

function 동기화글(r) {
  const 순번글 = r.순번갱신?.length ? `, 순번 갱신 ${r.순번갱신.length}` : '';
  const 바탕글 = r.바탕기록 ? `, 바탕 기록 ${r.바탕기록}줄` : '';
  const 사람칸수 = (r.사람칸 || []).reduce((n, x) => n + x.칸.length, 0);
  const 처음수 = (r.지운줄 || []).filter((x) => x.처음).length;
  const 지운글 = r.지운줄?.length ? `, 사람이 지운 줄이라 넣지 않았다 ${r.지운줄.length}줄${처음수 ? `(처음 본 것 ${처음수}줄)` : ''}` : '';
  const 되살린글 = r.되살린?.length ? `, 되살림 ${r.되살린.length}줄` : '';
  const 줄 = [`${r.실행 ? '동기화했다' : '미리 보기(쓰지 않았다. 쓰려면 --실행)'}: 스냅샷 ${r.스냅샷.정상}개(최신 순번 ${r.스냅샷.최신순번 ?? '없음'}), 들임 ${r.유입.length}, 동결 차단 ${r.frozenDropped ?? 0}, 결정 갱신 ${r.갱신.length}, 근거 갱신 ${r.근거갱신.length}, 값 갱신 ${r.줄갱신.length}${순번글}${바탕글}, 사람이 고친 칸이라 두었다 ${사람칸수}칸${지운글}${되살린글}, 요청 마감 ${r.마감.length}`];
  for (const x of r.유입) 줄.push(`  + ${x.부서} ${x.제목} (${x.사전점수}점 · ${x.근거상태}${x.유호님결정 ? ` · ${x.유호님결정}` : ''}) ${x.출처}`);
  for (const x of r.갱신) 줄.push(`  ~ ${x.부서} ${x.출처 || x.수집카드}: ${x.앞 ?? '결정 없음'} → ${x.결정}`);
  for (const x of r.근거갱신) 줄.push(`  ~ ${x.부서} ${x.수집카드}: 근거 ${x.앞 ?? '없음'} → ${x.근거상태}`);
  for (const x of r.줄갱신) 줄.push(`  ~ ${x.부서} ${x.수집카드}: ${x.칸.join(', ')} 새 값`);
  for (const x of r.사람칸 || []) 줄.push(`  = ${x.부서} ${x.수집카드}: ${x.칸.join(', ')} 사람이 고친 칸이라 두었다(서버 새 값은 그 줄의 서버새값)`);
  for (const x of r.지운줄 || []) 줄.push(`  - ${x.부서} ${x.수집카드} ${x.제목}: 사람이 지운 줄이라 넣지 않았다${x.처음
    ? `(처음 본 삭제다. 지운 것이 아니라 수집함 파일만 되돌렸다면 동기화 --실행 --되살림 ${x.수집카드}로 다시 들인다)`
    : `(되살리려면 동기화 --실행 --되살림 ${x.수집카드})`}`);
  for (const x of r.되살린 || []) 줄.push(`  ↺ ${x.부서} ${x.수집카드} ${x.제목}: 사람이 지운 줄이었지만 --되살림으로 다시 들였다`);
  for (const x of r.마감) 줄.push(`  ✓ ${x.부서} 요청 마감: ${x.질문} (${x.수집카드})`);
  if (Object.keys(r.제외).length) 줄.push(`  뺀 것: ${Object.entries(r.제외).map(([k, n]) => `${k} ${n}`).join(', ')}`);
  for (const x of r.알림) 줄.push(`  ! ${x}`);
  for (const x of r.스냅샷.불량) 줄.push(`  ! 쓰지 않은 스냅샷: ${x.파일}(${x.까닭})`);
  return 줄.join('\n');
}
function 요약글(r) {
  const 장 = (x, i) => `  ${i + 1}. [${x.부서}] ${x.제목} — ${x.사전점수 ?? '점수 없음'}${x.사전점수 === null ? '' : '점'} · ${x.근거상태}${x.유호님결정 ? ` · ${x.유호님결정}` : ''}${x.출처 ? `\n     ${x.출처}` : ''}${x.지표 ? `\n     ${x.지표}` : ''}`;
  return [
    `최신 스냅샷 순번 ${r.최신순번 ?? '없음'}${r.불량.length ? ` · 쓰지 않은 스냅샷 ${r.불량.length}개` : ''} · 뺀 것: ${Object.entries(r.제외).map(([k, n]) => `${k} ${n}`).join(', ')}`,
    '', `구현가능 ${r.전체.구현가능}`, ...(r.구현가능.length ? r.구현가능.map(장) : ['  없음']),
    '', `조사필요 ${r.전체.조사필요}`, ...(r.조사필요.length ? r.조사필요.map(장) : ['  없음']),
  ].join('\n');
}

async function main(argv = process.argv.slice(2)) {
  try {
    const { 명령, 옵션 } = 인자읽기(argv);
    const r = 명령 === '동기화' ? await 동기화(옵션) : await 요약(옵션);
    if (옵션.json) for (const x of r.알림 || []) console.error(`알림: ${x}`);
    console.log(옵션.json ? JSON.stringify(r, null, 2) : 명령 === '동기화' ? 동기화글(r) : 요약글(r));
    return 0;
  } catch (e) {
    console.error(e.코드 ? e.message : `오리진 수집 연계 실패: ${e.message}`);
    return e.코드 || 2;
  }
}

module.exports = { 동기화, 요약, 항목동결, 줄동결, 스냅샷읽기, 스냅샷부서맞춤, 장부읽기, 장부쌓기, 결정찾기, 근거찾기, 기각색인읽기, 색인합치기, 기각색인만들기, 들인카드읽기, 지운카드들, 자격, 줄만들기, 가리개, 추적떼기, 요청맞나, 요청줄맞나, 요청줄닫기: (...a) => require('./lib/오리진RSI.js').요청줄닫기(...a), 인자읽기, main };
if (require.main === module) main().then((c) => { process.exitCode = c; });
