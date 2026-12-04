'use strict';
/**
 * 오리진 벤치마크 스냅샷의 꼴과 검사(docs/오리진/설계_RSI_v2.md 1.4 · 1.5). 서버가 쓰기 전(tools/수집서버/lib/오리진연계.mjs)과
 * PC가 받을 때(tools/수집서버/받기.cjs), PC가 읽을 때(tools/오리진수집연계.js) 이 한 검사기를 쓴다 — 양쪽 규칙이 어긋나지 않게 한 파일에 둔다.
 * 파일을 읽거나 쓰지 않는다. 검사는 정해진 칸만 받는다(원문 인용 quote · 사람 메모 note가 낄 자리가 없다).
 */
const crypto = require('node:crypto');

const 스냅샷꼴 = 'synk-origin-benchmark/v1';
const 스냅샷파일식 = /^오리진-(\d{6})-([0-9a-f]{12})\.(json|md)$/;
const 최대항목 = 120;
const 최대기각 = 1000;
const 최대실패 = 500;
const 최대바이트 = 4 * 1024 * 1024; // 받기.cjs의 파일 하나 상한과 같다
const 부서들 = Object.freeze(['LAB', 'SHIFT', 'PULSE', 'PATH']);
const 판단들 = Object.freeze(['써 볼 것', '써 봄', '보류', '안 씀']);
const 근거상태들 = Object.freeze(['확인됨', '미확인', '실패']);
const 화면상태들 = Object.freeze(['pass', 'pending', 'filtered', 'expired']);
const 확인들 = Object.freeze(['확인됨', '인용 없음', '열리지 않음', '확인 못 함']);
/** 분해표의 값 목록 칸(대상부서는 글자 배열이라 따로 본다). */
const 분해칸 = Object.freeze(['핵심흐름', '첫가치체감', '전환장치', '검증수치', '한계주의', '형식', '잘된까닭']);
const 길이 = Object.freeze({ id: 120, title: 200, url: 1000, organizer: 120, summary: 400, whyUs: 200, 값: 300, 칸당: 16 });

const 항목칸 = Object.freeze(['id', 'title', 'url', 'officialUrl', 'organizer', 'summary', 'whyUs', 'dept', 'depts', 'screenStatus', '유호님결정', 'decidedAt', '근거상태', '수치확인됨',
  'preScore', '점수항목', 'firstSeenDate', 'lastSeenDate', 'teardown']);
const 점수칸 = Object.freeze(['근거', '수치', '분해표', '결정', '우선']);
const 기각칸 = Object.freeze(['id', 'url', 'officialUrl', 'decidedAt']);
const 실패칸 = Object.freeze(['id', 'url', 'officialUrl', 'checkedAt']);
const 세는칸 = Object.freeze(['totalCards', 'items', 'adopted', 'passed', 'suppressed', 'failedAdopted', 'unclassified']);
const 바깥칸 = Object.freeze(['schema', 'seq', 'exportedAt', 'contentHash', 'counts', 'items', 'suppressed', 'failed']);

/** 열쇠 차례를 가지런히 한 JSON 글(같은 내용이면 늘 같은 글). */
function 정규화JSON(v) {
  if (Array.isArray(v)) return `[${v.map(정규화JSON).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${정규화JSON(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}
/** 내용 해시: 꼴 · 항목 · 기각 · 실패만 본다(순번과 내보낸 시각은 넣지 않는다). */
const 내용해시 = ({ items, suppressed, failed }) => crypto.createHash('sha256').update(정규화JSON({ schema: 스냅샷꼴, items, suppressed, failed })).digest('hex');
/** .md의 첫 줄: 파일 이름의 순번 · 해시와 같아야 한다(받기.cjs가 견준다). */
const 스냅샷표식 = (순번, 해시12) => `<!-- origin-snapshot: ${String(순번).padStart(6, '0')}-${해시12} -->`;

/** 스냅샷에 담아도 되는 주소인가: http(s), 계정 정보 없음, 1,000자 안. */
function 주소인가(u) {
  if (typeof u !== 'string' || !u || u.length > 길이.url || /[\s\u0000-\u001f\u007f]/.test(u)) return false;
  try { const x = new URL(u); return /^https?:$/.test(x.protocol) && !x.username && !x.password && !!x.hostname; } catch { return false; }
}

/* ── 공개해도 되는 주소 ────────────────────────────────────── */

const 추적식 = /^(utm_.*|fbclid|gclid|gclsrc|wbraid|gbraid|msclkid|ttclid|yclid|igsh|igshid|si|ref|ref_src|mc_eid|mc_cid|feature|source)$/i;
const 비밀매개 = /(token|secret|passw|api[-_]?key|access[-_]?key|signature|credential|session|email|phone)|^(key|sig|auth|code|sid)$/i;
const 비밀꼴 = /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[A-Za-z0-9_-]{20,}|AKIA[A-Z0-9]{12,}|xox[abprs]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+)/g;
const 경로꼴 = /(?<![A-Za-z0-9])[A-Za-z]:[\\/][^\s,;)\]」』"']*|\\\\[^\s\\]+\\[^\s,;)\]」』"']*|(?<![\w.:/])\/(?:Users|home|root|srv|opt|etc)\/[^\s,;)\]」』"']*/g;
const 비밀시험 = new RegExp(비밀꼴.source), 경로시험 = new RegExp(경로꼴.source);

/** 추적 매개변수와 # 뒤를 뗀 주소. 안쪽 주소 · 계정 정보나 열쇠가 든 주소는 ''. */
function 추적떼기(u) {
  let x;
  try { x = new URL(String(u || '').trim()); } catch { return ''; }
  const h = x.hostname.toLowerCase();
  if (!/^https?:$/.test(x.protocol) || x.username || x.password || !h.includes('.') || h.startsWith('[') || /^[\d.]+$/.test(h) || /\.(local|internal|localhost)$/.test(h)) return '';
  x.hash = '';
  for (const k of [...x.searchParams.keys()]) {
    if (비밀매개.test(k)) return '';
    if (추적식.test(k)) x.searchParams.delete(k);
  }
  return x.href;
}
/** 한 겹 푼 주소. 깨진 % 꼴이 섞여 있어도 풀 수 있는 자리는 푼다. */
const 한겹풀기 = (s) => s.replace(/(?:%[0-9a-f]{2})+/gi, (m) => { try { return decodeURIComponent(m); } catch { return Buffer.from(m.replace(/%/g, ''), 'hex').toString('latin1'); } });

/**
 * 공개 저장소에 실어도 되는 주소(추적 매개변수를 뗀 것). 안 되면 ''.
 * 여러 겹으로 감춘 것까지 풀어서 메일 · 전화번호 · 주민번호 · 비밀값 · 로컬 경로를 본다. 오리진수집연계와 오리진RSI가 함께 쓴다.
 */
function 안전한공개주소(url) {
  const 깨끗 = 추적떼기(url);
  if (!깨끗) return '';
  const { 가리기 } = require('../수집서버/lib/가리기.mjs'); // PC에서만 부른다
  let s = 깨끗;
  for (let 겹 = 0; ; 겹 += 1) {
    const 길 = s.replace(/^https?:\/\/[^/?#]+/i, '');
    for (const 글 of [s, s.replace(/\+/g, ' ')]) if (가리기(글).수 || 비밀시험.test(글)) return '';
    if (경로시험.test(길) || 경로시험.test(길.replace(/[=&?]/g, ' '))) return '';
    if ([...길.matchAll(/[?&#;]([^=&#?;]+)=/g)].some((m) => 비밀매개.test(m[1]))) return '';
    const 다음 = 한겹풀기(s);
    if (다음 === s) return 깨끗;
    if (겹 >= 4) return ''; // 이만큼 겹쳐 감춘 주소는 싣지 않는다
    s = 다음;
  }
}

/* ── 원문 인용 지우기 ──────────────────────────────────────── */

const 최소인용 = 15, 최소조각 = 40;
const 인용모으기 = (facts) => (Array.isArray(facts) ? facts : []).map((f) => f && f.quote).filter((q) => typeof q === 'string' && q.trim());
/** 빈칸을 하나로 줄인다. */
const 띄움 = (s) => String(s).replace(/\s+/g, ' ').trim();
/** 글자 수를 바꾸지 않고 대소문자 · 전각 · 따옴표 · 줄표 차이를 없앤다. */
const 접기 = (s) => Array.from({ length: s.length }, (_, i) => {
  const c = s[i];
  if (/[“”„«»「」『』]/.test(c)) return '"';
  if (/[‘’‚]/.test(c)) return "'";
  if (/[‐-―−]/.test(c)) return '-';
  const n = c.normalize('NFKC').toLowerCase();
  return n.length === 1 ? n : c;
}).join('');

/** 앞뒤 따옴표 · 마침표를 떼고 견줄 꼴로 접는다. */
const 통째 = (s) => 접기(띄움(String(s).normalize('NFC'))).replace(/^[\s"'.,!?…()·-]+|[\s"'.,!?…()·-]+$/g, '');
/** 숫자와 단위 · 기호뿐인 짧은 값(「30%」 「4.8점」 「12만 명」). 원문 문장이 아니라 남긴다. */
function 수치만인가(s) {
  return /\d/.test(s) && !/[\p{L}]/u.test(접기(s).replace(/\d[\d.,]*\s*(?:[천만억조]\s*)*(?:퍼센트|시간|개월|회|건|명|일|분|초|배|번|줄|개|편|주|년|월|점|원|자|위|ms|kb|mb|gb|k|m|b|x)?(?![\p{L}])/gu, ' '));
}
/** 이름 꼴의 짧은 글(빈칸 없는 한 낱말, 문장 끝맺음이 없음): 제품 · 회사 이름은 인용과 같아도 남긴다. 두 낱말부터는 원문 문구일 수 있어 지운다. */
const 이름꼴인가 = (s) => !s.includes(' ') && !/(?:[.!?。]|다|요|까|죠|세요)["')]*$/.test(s);

/**
 * 글에서 원문 인용을 지운다 → 남은 글(다 지워지면 ''). 15자 이상 인용이 통째로 든 자리와, 인용을 40자 이상 이어 옮긴 자리를 지운다.
 * 글 전체가 인용과 똑같으면 짧아도 지운다(숫자와 단위뿐인 값, 이름 칸의 한 낱말 제품 이름은 남긴다).
 * 이름인 글(제목 · 회사)이 아니면, 글 전체가 인용의 한 토막(15자 이상)일 때도 지운다.
 */
function 인용지우기(글, 인용들, { 이름 = false } = {}) {
  if (typeof 글 !== 'string' || !글) return 글;
  const 원 = 띄움(글.normalize('NFC')), 견줄 = 접기(원);
  const 온글 = 통째(원);
  if (온글 && !수치만인가(원) && !(이름 && 이름꼴인가(원)) && 인용들.some((q) => 통째(q) === 온글)) return '';
  const 지움 = new Uint8Array(원.length);
  let 걸림 = false;
  for (const 인용글 of 인용들) {
    const q = 접기(띄움(인용글.normalize('NFC')));
    if (q.length < 최소인용) continue;
    if (!이름 && 견줄.length >= 최소인용 && q.includes(견줄)) return '';
    for (let i = 견줄.indexOf(q); i >= 0; i = 견줄.indexOf(q, i + 1)) { 지움.fill(1, i, i + q.length); 걸림 = true; }
    for (let i = 0; i + 최소조각 <= 견줄.length; i += 1) if (q.includes(견줄.slice(i, i + 최소조각))) { 지움.fill(1, i, i + 최소조각); 걸림 = true; }
  }
  if (!걸림) return 글;
  let 남은 = '';
  for (let i = 0; i < 원.length; i += 1) 남은 += 지움[i] ? (지움[i - 1] ? '' : ' ') : 원[i];
  남은 = 띄움(남은.replace(/[「『“"'‘(]\s*[」』”"'’)]/g, ' '));
  return /[\p{L}\p{N}]/u.test(남은) ? 남은 : '';
}

const 아이디식 = /^[A-Za-z0-9][A-Za-z0-9:._-]{0,119}$/;
const 객체인가 = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const 칸같음 = (o, 칸들) => { const k = Object.keys(o); return k.length === 칸들.length && 칸들.every((x) => Object.hasOwn(o, x)); };
const 글인가 = (v, n) => typeof v === 'string' && v.length >= 1 && v.length <= n && v.trim() !== '' && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
const 글이나없음 = (v, n) => v === null || 글인가(v, n);
const 주소나없음 = (v) => v === null || 주소인가(v);
const 때나없음 = (v) => v === null || (typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v)));
function 날인가(v) {
  const m = typeof v === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
const 센수 = (v) => Number.isSafeInteger(v) && v >= 0;

function 분해표검사(t) {
  if (!객체인가(t) || !칸같음(t, ['대상부서', ...분해칸])) return 'ITEM_TEARDOWN';
  if (!Array.isArray(t.대상부서) || t.대상부서.length > 길이.칸당 || !t.대상부서.every((x) => 글인가(x, 길이.값))) return 'ITEM_TEARDOWN';
  for (const k of 분해칸) {
    if (!Array.isArray(t[k]) || t[k].length > 길이.칸당) return 'ITEM_TEARDOWN';
    for (const x of t[k]) if (!객체인가(x) || !칸같음(x, ['값', '확인']) || !글인가(x.값, 길이.값) || !(x.확인 === null || 확인들.includes(x.확인))) return 'ITEM_TEARDOWN';
  }
  return null;
}

function 항목검사(x) {
  if (!객체인가(x) || !칸같음(x, 항목칸)) return 'ITEM_KEYS';
  if (typeof x.id !== 'string' || !아이디식.test(x.id)) return 'ITEM_ID';
  if (!글인가(x.title, 길이.title)) return 'ITEM_TITLE';
  if (!주소나없음(x.url) || !주소나없음(x.officialUrl)) return 'ITEM_URL';
  if (!글이나없음(x.organizer, 길이.organizer) || !글이나없음(x.summary, 길이.summary) || !글이나없음(x.whyUs, 길이.whyUs)) return 'ITEM_TEXT';
  if (!Array.isArray(x.depts) || new Set(x.depts).size !== x.depts.length || !x.depts.every((d) => 부서들.includes(d))) return 'ITEM_DEPT';
  if (x.dept === null ? x.depts.length !== 0 : x.depts[0] !== x.dept) return 'ITEM_DEPT';
  if (!(x.screenStatus === null || 화면상태들.includes(x.screenStatus)) || !(x.유호님결정 === null || 판단들.includes(x.유호님결정))) return 'ITEM_STATUS';
  if (!['확인됨', '미확인'].includes(x.근거상태) || typeof x.수치확인됨 !== 'boolean') return 'ITEM_EVIDENCE';
  if (x.유호님결정 === '안 씀' || (x.유호님결정 !== '써 볼 것' && x.screenStatus !== 'pass')) return 'ITEM_STATUS';
  if (!때나없음(x.decidedAt)) return 'ITEM_TIME';
  if (!센수(x.preScore) || x.preScore > 100 || !객체인가(x.점수항목) || !칸같음(x.점수항목, 점수칸) || !점수칸.every((k) => 센수(x.점수항목[k]) && x.점수항목[k] <= 100)) return 'ITEM_SCORE';
  if (!날인가(x.firstSeenDate) || !날인가(x.lastSeenDate)) return 'ITEM_DATE';
  return 분해표검사(x.teardown);
}

function 기각검사(x) {
  if (!객체인가(x) || !칸같음(x, 기각칸)) return 'SUPPRESSED_KEYS';
  if (typeof x.id !== 'string' || !아이디식.test(x.id)) return 'SUPPRESSED_ID';
  if (!주소나없음(x.url) || !주소나없음(x.officialUrl)) return 'SUPPRESSED_URL';
  return 때나없음(x.decidedAt) ? null : 'SUPPRESSED_TIME';
}

function 실패검사(x) {
  if (!객체인가(x) || !칸같음(x, 실패칸)) return 'FAILED_KEYS';
  if (typeof x.id !== 'string' || !아이디식.test(x.id)) return 'FAILED_ID';
  if (!주소나없음(x.url) || !주소나없음(x.officialUrl)) return 'FAILED_URL';
  return 때나없음(x.checkedAt) ? null : 'FAILED_TIME';
}

/**
 * 스냅샷 하나를 엄격히 본다 → { 됨, 까닭, 스냅샷 }. 받은 값은 객체나 바이트(UTF-8 JSON)다.
 * 기대해시12는 파일 이름의 해시 앞 12자, 기대순번은 파일 이름의 순번이다(주면 견준다).
 */
function 오리진스냅샷검사(objOrBuf, 기대해시12, 기대순번) {
  const 못 = (까닭) => ({ 됨: false, 까닭, 스냅샷: null });
  let v = objOrBuf;
  if (typeof v === 'string') v = Buffer.from(v, 'utf8');
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) {
    if (v.length > 최대바이트) return 못('TOO_LARGE');
    let 글;
    try { 글 = new TextDecoder('utf-8', { fatal: true }).decode(v); } catch { return 못('NOT_UTF8'); }
    try { v = JSON.parse(글); } catch { return 못('NOT_JSON'); }
  }
  if (!객체인가(v)) return 못('NOT_OBJECT');
  if (v.schema !== 스냅샷꼴) return 못('SCHEMA');
  if (!칸같음(v, 바깥칸)) return 못('KEYS');
  if (!Number.isSafeInteger(v.seq) || v.seq < 1 || v.seq > 999999) return 못('SEQ');
  if (기대순번 !== undefined && v.seq !== Number(기대순번)) return 못('SEQ_MISMATCH');
  if (v.exportedAt === null || !때나없음(v.exportedAt)) return 못('EXPORTED_AT');
  if (typeof v.contentHash !== 'string' || !/^[0-9a-f]{64}$/.test(v.contentHash)) return 못('HASH');
  if (기대해시12 !== undefined && v.contentHash.slice(0, 12) !== 기대해시12) return 못('HASH_NAME');
  if (!Array.isArray(v.items) || v.items.length > 최대항목) return 못('ITEMS');
  if (!Array.isArray(v.suppressed) || v.suppressed.length > 최대기각) return 못('SUPPRESSED');
  if (!Array.isArray(v.failed) || v.failed.length > 최대실패) return 못('FAILED');
  const 본 = new Set();
  for (const [목록, 검사] of [[v.items, 항목검사], [v.suppressed, 기각검사], [v.failed, 실패검사]]) {
    for (const x of 목록) {
      const 까닭 = 검사(x);
      if (까닭) return 못(까닭);
      if (본.has(x.id)) return 못('DUPLICATE_ID');
      본.add(x.id);
    }
  }
  if (!객체인가(v.counts) || !칸같음(v.counts, 세는칸) || !세는칸.every((k) => 센수(v.counts[k]))
    || v.counts.items !== v.items.length || v.counts.suppressed !== v.suppressed.length) return 못('COUNTS');
  if (내용해시(v) !== v.contentHash) return 못('HASH_MISMATCH');
  return { 됨: true, 까닭: null, 스냅샷: v };
}

module.exports = {
  스냅샷표식, 추적떼기, 안전한공개주소, 비밀꼴, 경로꼴, 인용모으기, 인용지우기, 최대실패,
  스냅샷꼴, 스냅샷파일식, 최대항목, 최대기각, 최대바이트, 부서들, 판단들, 근거상태들, 확인들, 분해칸, 길이, 정규화JSON, 내용해시, 주소인가, 아이디식, 날인가, 오리진스냅샷검사,
};
