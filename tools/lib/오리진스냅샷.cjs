'use strict';
/**
 * 오리진 벤치마크 스냅샷의 꼴과 검사(docs/오리진/설계_RSI_v2.md 1.4 · 1.5). 서버가 쓰기 전(tools/수집서버/lib/오리진연계.mjs)과
 * PC가 받을 때(tools/수집서버/받기.cjs), PC가 읽을 때(tools/오리진수집연계.js) 이 한 검사기를 쓴다 — 양쪽 규칙이 어긋나지 않게 한 파일에 둔다.
 * 파일을 읽거나 쓰지 않는다. 검사는 정해진 칸만 받는다(원문 인용 quote · 사람 메모 note가 낄 자리가 없다).
 * 새 스냅샷은 v3로 쓰고, 검사는 v1부터 v3까지 받는다. v1은 옛 4키, v2와 v3는 6키 부서와 counts.frozenDropped를 쓴다.
 * v3의 분해표에는 사실별 출처가 필수다. 내용 해시는 스냅샷 자신의 schema로 대조한다.
 */
const crypto = require('node:crypto');
const 부서정의 = require('./부서정의.cjs');

const 구스냅샷꼴 = 'synk-origin-benchmark/v1';
const v2스냅샷꼴 = 'synk-origin-benchmark/v2';
const 스냅샷꼴 = 'synk-origin-benchmark/v3';
const 허용스냅샷꼴 = Object.freeze([구스냅샷꼴, v2스냅샷꼴, 스냅샷꼴]);
const 스냅샷파일식 = /^오리진-(\d{6})-([0-9a-f]{12})\.(json|md)$/;
const 최대항목 = 120;
const 최대기각 = 1000;
const 최대실패 = 500;
const 최대바이트 = 4 * 1024 * 1024; // 받기.cjs의 파일 하나 상한과 같다
const 부서들 = 부서정의.부서들;
const 구부서들 = 부서정의.옛부서들;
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
const 구세는칸 = Object.freeze(['totalCards', 'items', 'adopted', 'passed', 'suppressed', 'failedAdopted', 'unclassified']);
/** v2 · v3의 셈 칸: 동결 차단(frozen_drop)으로 뺀 카드 수 frozenDropped를 꼭 적는다. v1은 생략해도 된다. */
const 세는칸 = Object.freeze([...구세는칸, 'frozenDropped']);
const 바깥칸 = Object.freeze(['schema', 'seq', 'exportedAt', 'contentHash', 'counts', 'items', 'suppressed', 'failed']);

/** 열쇠 차례를 가지런히 한 JSON 글(같은 내용이면 늘 같은 글). */
function 정규화JSON(v) {
  if (Array.isArray(v)) return `[${v.map(정규화JSON).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${정규화JSON(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}
/**
 * 내용 해시: 꼴 · 항목 · 기각 · 실패를 본다. 꼴을 주지 않으면 v3로 낸다.
 * v2와 v3는 동결 차단 수(counts.frozenDropped 또는 frozenDropped)가 1 이상이면 넣는다. v1의 해시는 옛 방식으로 대조한다.
 */
function 내용해시({ items, suppressed, failed, schema, counts, frozenDropped }) {
  const 꼴 = 허용스냅샷꼴.includes(schema) ? schema : 스냅샷꼴;
  const 몸 = { schema: 꼴, items, suppressed, failed };
  const 동결 = Number.isSafeInteger(frozenDropped) ? frozenDropped : counts && Number.isSafeInteger(counts.frozenDropped) ? counts.frozenDropped : 0;
  if (꼴 !== 구스냅샷꼴 && 동결 > 0) 몸.frozenDropped = 동결;
  return crypto.createHash('sha256').update(정규화JSON(몸)).digest('hex');
}
/** 설계 문서가 부르는 이름(내용해시와 같다). */
const 스냅샷해시 = 내용해시;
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
/** 인증 · 비밀 성격의 쿼리 이름. 공개 콘텐츠 키 keyword와 design을 제외하고 부분 이름의 key와 sig도 찾는다. */
const 인증매개 = /^(?!(?:keyword|design)$)(?:(?:token|access_token|id_token|refresh_token|api_key|apikey|key|auth|sig|signature|secret|password|passwd|pwd|session|session_id|sid|code|state|nonce|ticket|jwt|bearer|cookie|credential|credentials|samlrequest|samlresponse|relaystate|x-amz-signature|x-amz-security-token|x-amz-credential|x-goog-signature|x-goog-credential|email|phone)$|.*(?:token|secret|key|sig|auth|pass|session|credential|saml|oauth|otp|ticket|nonce))/is;
/**
 * 공개 콘텐츠를 가리키는 데 쓰는 쿼리 이름(소문자로 견준다). 여기 없는 쿼리는 모두 뗀다(SAMLResponse · token · code · state 같은 처음 보는 인증 쿼리가 새지 않게).
 * 한국 게시판 · 카페 · 블로그의 글 번호 키(bo_table · wr_id · no · b · str_no · idx · articleid …)와 공개 캠페인 꼬리표 utm_*도 남긴다.
 */
const 공개쿼리 = new Set([
  'id', 'v', 'p', 'page', 'per_page', 'limit', 'offset', 'q', 'query', 'search', 'keyword', 'lang', 'locale', 'hl', 'gl', 'tab', 'seq', 'article', 'post', 'item',
  'sort', 'order', 'category', 'cat', 'tag', 'tags', 't', 'list', 'index', 'type', 'view', 'mode', 'from', 'to', 'year', 'month', 'day', 'version', 'ver', 'pkg',
  'name', 'slug', 'topic', 'section', 'ref_src', 'feature', 'channel', 'video', 'course', 'doc', 'ref', 'design',
  'bo_table', 'wr_id', 'no', 'b', 'str_no', 'idx', 'num', 'articleid', 'articleno', 'clubid', 'menuid', 'blogid', 'logno', 'pid', 'product_no', 'goodsno', 'board', 'sca',
]);
// 허용 목록은 정확히 같은 이름만 받는다(「keyword」 「design」처럼 key · sig가 든 공개 키가 인증 쿼리로 오인되지 않게). utm_* 꼬리표는 인증 꼴이 아닐 때만.
const 공개쿼리인가 = (k) => { const n = String(k).toLowerCase(); return 공개쿼리.has(n) || (/^utm_[a-z]{1,20}$/.test(n) && !인증매개.test(n)); };

/** 한 겹 푼 주소. 깨진 % 꼴이 섞여 있어도 풀 수 있는 자리는 푼다. */
const 한겹풀기 = (s) => s.replace(/(?:%[0-9a-f]{2})+/gi, (m) => { try { return decodeURIComponent(m); } catch { return Buffer.from(m.replace(/%/g, ''), 'hex').toString('latin1'); } });
const 주소개인정보식들 = Object.freeze([
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/, // 이메일
  /(?<!\d)01[016789]-?\d{3,4}-?\d{4}(?!\d)/, // 한국 휴대전화(긴 숫자 게시물 ID 오탐 방지)
  // 주민등록번호: 앞 6자리는 유효한 생년월일(MM 01~12 · DD 01~31)만 본다(검수 Fable r2 P2-2: 하이픈 없는 13자리 기사 · 게시물 번호 오탐 방지).
  /(?<!\d)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])-?[1-4]\d{6}(?!\d)/,
]);
/** 주소의 경로 · 쿼리 글을 최대 3겹까지 풀며(+ → 공백 꼴 포함) 이메일 · 휴대전화 · 주민번호 · 비밀값이 보이면 true. */
function 주소개인정보있나(글) {
  let s = String(글 || '');
  for (let 겹 = 0; 겹 <= 3; 겹 += 1) {
    for (const t of [s, s.replace(/\+/g, ' ')]) if (주소개인정보식들.some((r) => r.test(t)) || 비밀시험.test(t)) return true;
    const 다음 = 한겹풀기(s);
    if (다음 === s) return false;
    s = 다음;
  }
  return [s, s.replace(/\+/g, ' ')].some((t) => 주소개인정보식들.some((r) => r.test(t)) || 비밀시험.test(t));
}

/**
 * 공개 쿼리만 남긴 주소 → 글이나 null. # 뒤를 떼고, 공개 콘텐츠 식별용 쿼리(공개쿼리) 밖의 매개변수는 모두 지운다(주소는 남긴다).
 * http(s)가 아니거나 계정 정보가 든 주소, 1,000자를 넘는 주소는 null이다. 수집 서버 스냅샷과 SHIFT 원장이 함께 쓴다.
 */
function 안전URL(u) {
  if (typeof u !== 'string' || !u.trim()) return null;
  let x;
  try { x = new URL(u.trim()); } catch { return null; }
  if (!/^https?:$/.test(x.protocol) || x.username || x.password || !x.hostname) return null;
  x.hash = '';
  for (const k of [...new Set(x.searchParams.keys())]) if (!공개쿼리인가(k)) x.searchParams.delete(k);
  // 경로 · 남긴 쿼리에 URL 인코딩으로 감춘 이메일 · 휴대전화 · 주민번호 · 비밀값이 있으면 싣지 않는다(검수 Astra P1: alice%40example.com · alice%2540example.com).
  // 검수 Astra r4 P1-1: 호스트명(예: 9001011234567.example.com)에 든 주민번호 꼴도 본다.
  if (주소개인정보있나(`${x.hostname}${x.pathname}${x.search}`)) return null;
  const 글 = x.href;
  return 글.length <= 길이.url && !/[\s\u0000-\u001f\u007f]/.test(글) ? 글 : null;
}


const 쪽열쇠제외쿼리 = /^(?:token|access_token|id_token|refresh_token|api_key|apikey|sig|signature|secret|password|passwd|pwd|session_id|nonce|jwt|bearer|cookie|samlrequest|samlresponse|relaystate|x-amz-signature|x-amz-security-token|x-amz-credential|x-goog-signature|x-goog-credential)$/i;

/** 대표 출처와 사실의 출처가 같은 쪽인지 비교할 때 쓰는 열쇠. */
function 쪽열쇠(u) {
  if (!안전URL(u)) return '';
  const x = new URL(String(u).trim());
  const 포트 = x.port ? `:${x.port}` : '';
  let 호스트 = x.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '').replace(/^(old|new)\.(reddit\.com)$/, '$2');
  let 길 = x.pathname.replace(/\/+$/, '');
  const 영상ID = 호스트 === 'youtu.be' ? 길.slice(1) : '';
  if (영상ID) {
    호스트 = 'youtube.com';
    길 = '/watch';
  }
  if (호스트 === 'reddit.com' || 호스트.endsWith('.reddit.com')) {
    const 글 = 길.match(/^(\/r\/[^/]+\/comments\/[^/]+)(?:\/[^/]+\/([^/]+))?/i);
    if (글) 길 = (글[2] ? `${글[1]}/_/${글[2]}` : 글[1]).toLowerCase();
  }
  const 유튜브영상 = 호스트 === 'youtube.com' && 길 === '/watch';
  const 쿼리 = [...x.searchParams].filter(([k]) => !추적식.test(k) && !쪽열쇠제외쿼리.test(k) && !(유튜브영상 && k === 't'));
  if (영상ID) 쿼리.push(['v', 영상ID]);
  쿼리.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
  const 쿼리글 = new URLSearchParams(쿼리).toString();
  // 공개 허용 목록 밖의 쿼리도 비교하므로 그 안의 개인정보와 비밀값을 한 번 더 본다.
  if (주소개인정보있나(쿼리글)) return '';
  return 호스트 + 포트 + 길 + (쿼리글 ? `?${쿼리글}` : '');
}

function 같은쪽주소(a, b) {
  const ka = 쪽열쇠(a), kb = 쪽열쇠(b);
  return Boolean(ka) && ka === kb;
}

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
    if (주소개인정보있나(s)) return ''; // 검수 Astra r3 P1-5 · r4 P1-1: 호스트명까지 포함한 전체 주소에서 하이픈 없는 주민번호 꼴 등도 본다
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

/** 긴 원문에서 뽑은 2~4어절 연속 구절(빈칸 뺀 5자 이상, 상한 없음: 검수 r4 P2-1 — 「redesigning complicated interfaces」 같은 긴 영어 구절도 지운다). 숫자 · 단위뿐이거나 한 낱말인 것은 뺀다. */
function 부분구절들(접은인용) {
  const 어절 = 접은인용.split(' ').map((w) => w.replace(/^[\s"'.,!?…()·「」『』-]+|[\s"'.,!?…()·「」『』-]+$/g, '')).filter(Boolean);
  const 결과 = new Set();
  for (let n = 2; n <= 4; n += 1) {
    for (let i = 0; i + n <= 어절.length; i += 1) {
      const 구절 = 어절.slice(i, i + n).join(' ');
      const 글자 = 구절.replace(/\s/g, '').length;
      if (글자 < 5 || 수치만인가(구절) || 이름꼴인가(구절)) continue;
      // 이어진 낱말 가운데 글자(숫자 · 단위 아님)를 담은 것이 둘 이상이어야 원문 구절이다(「30% 12만 명」 같은 수치 묶음은 남긴다).
      if (어절.slice(i, i + n).filter((w) => /[\p{L}]/u.test(w) && !수치만인가(w)).length < 2) continue;
      결과.add(구절);
    }
  }
  return [...결과].sort((a, b) => b.length - a.length);
}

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
  // 따옴표로 감싼 자리가 인용의 한 토막이면 15자보다 짧아도 따옴표째 지운다(짧은 원문 인용이 새지 않게). 숫자와 단위뿐인 값은 남긴다.
  const 접은인용 = 인용들.map((q) => 통째(q)).filter(Boolean);
  for (const m of 견줄.matchAll(/"([^"\n]{1,200})"|'([^'\n]{1,200})'/g)) {
    const 안 = 통째(m[1] ?? m[2]);
    if (!안 || 수치만인가(안) || !접은인용.some((q) => q.includes(안))) continue;
    지움.fill(1, m.index, m.index + m[0].length); 걸림 = true;
  }
  // 15자보다 짧은 원문 문구(4자 이상)가 따옴표 없이 글 속에 그대로 끼어 있어도 지운다(「사용자는 시간 절약됨 이라고 평했다」).
  // 숫자와 단위뿐인 값과 빈칸 없는 한 낱말(제품 · 회사 이름 꼴)은 남긴다.
  for (const q of 접은인용) {
    if (q.length >= 최소인용 || q.replace(/\s/g, '').length < 4 || 수치만인가(q) || 이름꼴인가(q)) continue;
    for (let i = 견줄.indexOf(q); i >= 0; i = 견줄.indexOf(q, i + 1)) { 지움.fill(1, i, i + q.length); 걸림 = true; }
  }
  for (const 인용글 of 인용들) {
    const q = 접기(띄움(인용글.normalize('NFC')));
    if (q.length < 최소인용) continue;
    if (!이름 && 견줄.length >= 최소인용 && q.includes(견줄)) return '';
    for (let i = 견줄.indexOf(q); i >= 0; i = 견줄.indexOf(q, i + 1)) { 지움.fill(1, i, i + q.length); 걸림 = true; }
    for (let i = 0; i + 최소조각 <= 견줄.length; i += 1) if (q.includes(견줄.slice(i, i + 최소조각))) { 지움.fill(1, i, i + 최소조각); 걸림 = true; }
    // 긴 원문의 부분 구절(검수 r3 P2-1): 2~4어절이 이어진 5자 이상 구절(「손이 너무 많이」 「redesigning complicated interfaces」, r4 P2-1에서 14자 상한 해제)을 따옴표 없이 옮겨도 지운다.
    // 숫자 · 단위뿐인 구절과 빈칸 없는 한 낱말(제품 · 회사 이름)은 남긴다. 이름 칸(제목 · 회사)에는 걸지 않는다.
    if (!이름) {
      for (const 구절 of 부분구절들(q)) {
        for (let i = 견줄.indexOf(구절); i >= 0; i = 견줄.indexOf(구절, i + 1)) { 지움.fill(1, i, i + 구절.length); 걸림 = true; }
      }
    }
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

function 분해표검사(t, 출처필수 = false) {
  const 값칸 = 출처필수 ? ['값', '확인', '출처'] : ['값', '확인'];
  if (!객체인가(t) || !칸같음(t, ['대상부서', ...분해칸])) return 'ITEM_TEARDOWN';
  if (!Array.isArray(t.대상부서) || t.대상부서.length > 길이.칸당 || !t.대상부서.every((x) => 글인가(x, 길이.값))) return 'ITEM_TEARDOWN';
  for (const k of 분해칸) {
    if (!Array.isArray(t[k]) || t[k].length > 길이.칸당) return 'ITEM_TEARDOWN';
    for (const x of t[k]) {
      if (!객체인가(x) || !칸같음(x, 값칸)) return 'ITEM_TEARDOWN';
      if (!글인가(x.값, 길이.값) || !(x.확인 === null || 확인들.includes(x.확인))) return 'ITEM_TEARDOWN';
      if (출처필수 && !(x.출처 === null || (주소인가(x.출처) && 안전URL(x.출처) === x.출처))) return 'ITEM_TEARDOWN';
    }
  }
  return null;
}

function 항목검사(x, 받는부서, 출처필수) {
  if (!객체인가(x) || !칸같음(x, 항목칸)) return 'ITEM_KEYS';
  if (typeof x.id !== 'string' || !아이디식.test(x.id)) return 'ITEM_ID';
  if (!글인가(x.title, 길이.title)) return 'ITEM_TITLE';
  if (!주소나없음(x.url) || !주소나없음(x.officialUrl)) return 'ITEM_URL';
  if (!글이나없음(x.organizer, 길이.organizer) || !글이나없음(x.summary, 길이.summary) || !글이나없음(x.whyUs, 길이.whyUs)) return 'ITEM_TEXT';
  if (!Array.isArray(x.depts) || new Set(x.depts).size !== x.depts.length || !x.depts.every((d) => 받는부서.includes(d))) return 'ITEM_DEPT';
  if (x.dept === null ? x.depts.length !== 0 : x.depts[0] !== x.dept) return 'ITEM_DEPT';
  if (!(x.screenStatus === null || 화면상태들.includes(x.screenStatus)) || !(x.유호님결정 === null || 판단들.includes(x.유호님결정))) return 'ITEM_STATUS';
  if (!['확인됨', '미확인'].includes(x.근거상태) || typeof x.수치확인됨 !== 'boolean') return 'ITEM_EVIDENCE';
  if (x.유호님결정 === '안 씀' || (x.유호님결정 !== '써 볼 것' && x.screenStatus !== 'pass')) return 'ITEM_STATUS';
  if (!때나없음(x.decidedAt)) return 'ITEM_TIME';
  if (!센수(x.preScore) || x.preScore > 100 || !객체인가(x.점수항목) || !칸같음(x.점수항목, 점수칸) || !점수칸.every((k) => 센수(x.점수항목[k]) && x.점수항목[k] <= 100)) return 'ITEM_SCORE';
  if (!날인가(x.firstSeenDate) || !날인가(x.lastSeenDate)) return 'ITEM_DATE';
  return 분해표검사(x.teardown, 출처필수);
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
  if (!허용스냅샷꼴.includes(v.schema)) return 못('SCHEMA');
  const 옛꼴 = v.schema === 구스냅샷꼴;
  const 출처필수 = v.schema === 스냅샷꼴;
  const 받는부서 = 옛꼴 ? 구부서들 : 부서들;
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
  for (const [목록, 검사] of [[v.items, (x) => 항목검사(x, 받는부서, 출처필수)], [v.suppressed, 기각검사], [v.failed, 실패검사]]) {
    for (const x of 목록) {
      const 까닭 = 검사(x);
      if (까닭) return 못(까닭);
      if (본.has(x.id)) return 못('DUPLICATE_ID');
      본.add(x.id);
    }
  }
  // v1은 frozenDropped를 생략할 수 있고, v2와 v3에는 필수다.
  const 셈칸 = 객체인가(v.counts) && 옛꼴 && !Object.hasOwn(v.counts, 'frozenDropped') ? 구세는칸 : 세는칸;
  if (!객체인가(v.counts) || !칸같음(v.counts, 셈칸) || !셈칸.every((k) => 센수(v.counts[k]))
    || v.counts.items !== v.items.length || v.counts.suppressed !== v.suppressed.length) return 못('COUNTS');
  if (내용해시(v) !== v.contentHash) return 못('HASH_MISMATCH');
  return { 됨: true, 까닭: null, 스냅샷: v };
}

module.exports = {
  스냅샷표식, 추적떼기, 안전한공개주소, 안전URL, 쪽열쇠, 같은쪽주소, 주소개인정보있나, 인증매개, 스냅샷해시, 비밀꼴, 경로꼴, 인용모으기, 인용지우기, 최대실패,
  구스냅샷꼴, v2스냅샷꼴, 허용스냅샷꼴, 세는칸, 구세는칸, 구부서들,
  스냅샷꼴, 스냅샷파일식, 최대항목, 최대기각, 최대바이트, 부서들, 판단들, 근거상태들, 확인들, 분해칸, 길이, 정규화JSON, 내용해시, 주소인가, 아이디식, 날인가, 오리진스냅샷검사,
};
