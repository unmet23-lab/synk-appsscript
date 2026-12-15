'use strict';
// ㉚ 패러디 5층 권리 · ㉛ 인물 권리 원장(2026-12-10 Wave 4D) — 올리기 전 검사에 두 권리 관문을 잇는다.
// 왜: 패러디 권리 관문(tools/패러디권리관문.mjs)과 인물 권리 원장(tools/인물권리원장.mjs)은 손으로 돌리는 도구라,
//   패러디 편이나 PULSE 출연 편이 관문을 거치지 않고 예약까지 갈 수 있었다. 판정 엔진은 그대로 다시 써 판정을 한곳에 둔다.
//
// ㉚ 패러디 5층 권리 — 패러디 편만 본다(아니면 빈 배열, LAB · synkbrief · yuhobuilds · PULSE 일반 편 무영향).
//   작동 조건: 게시/패러디권리.json이 있음 · 준비.json 「패러디」: true · 「패러디권리」(경로 또는 인라인 객체) · 「형식」/「포맷」이 패러디 · parody.
//   메타 없음 · UTF-8/JSON 깨짐 · 객체 아님 · 편 폴더 밖 경로(바깥 링크 · 깨진 링크 포함) · 빈 자막 · 깨진 자막 · 거둔말 못 읽음 → 고칠 것 parody-rights-invalid.
//   메타뿐 아니라 실제로 올라갈 판별 게시글(제목 · 본문 · 첫 댓글 · 고정 댓글 · 해시태그 · 블로그 원고)도 2층 · 3층으로 본다 — 메타만 깨끗하게 적고 게시글에 작품명을 쓰는 길을 막는다.
//   실제 게시 판의 플랫폼(youtube · tiktok · instagram/facebook → meta)이 메타 platforms에 빠져 있으면 parody-rights-5, 그 플랫폼의 AI 표시도 함께 본다.
//   5층 위반 → 고칠 것 parody-rights-<층 번호>, 경고(TikTok C2PA 미부착 등) → 확인할 것 parody-rights-warn.
//   자막: 「패러디자막」(문자열 · 배열, 편 폴더 안만) 또는 게시/ 바로 아래 .srt · .vtt. 추가 차단어: 「패러디추가차단」(배열 또는 JSON 경로).
//   끄기: 올리기전검사 --패러디권리건너뛰기 · SYNK_패러디권리=끔.
// ㉛ 인물 권리 원장 — 사람이 나오는 PULSE 편과 출연 · 소유권을 적은 편만 본다.
//   작동 조건: 준비.json 「출연모델」 · 「출연멤버」 · 「인물권리」 객체 · 고객 자산 선언(꼴이 틀린 선언 포함) · 「브랜드」 PULSE · 편 폴더 PULSE_ / ORIG5_ · 게시 판 계정 pulse- / orig5-.
//   소유권: 「고객자산」 · 「인물권리.고객자산」 · 「인물권리.소유」 세 칸을 소유권판정() 한곳에서 모은다. true · CLIENT_ASSET은 고객, false · SYNK_IP는 SYNK 선언이다.
//   true/false가 아닌 값 · 모르는 소유 값 · 서로 어긋난 선언 → 고칠 것 artist-rights-invalid-cast, 그 편은 고객사 편으로 쳐 주지 않고 SYNK 기준으로 본다.
//   SYNK 자체 채널 편의 고객 자산 선언 → 고칠 것 artist-rights-ownership-boundary(선언이 어긋나도 함께 낸다). 자체 채널은 브랜드 · 폴더 · 게시 판 계정을 대소문자 없이 본다.
//   원장 · 카탈로그 · 로스터 못 읽음 · 원장 오류 · 동기화 오류 → 누구 편이든 고칠 것 artist-rights-ledger-error.
//   출연 칸이 빈 글 · 공백 · 빈 배열이면 안 적은 것으로 본다. 문자열 · 배열이 아닌 값, 배열 속 빈 글 · 비문자열, 「인물권리」의 모르는 칸 · 틀린 값 → 고칠 것 artist-rights-invalid-cast.
//   출연 목록이 비면 artist-rights-cast-missing — 엄격이거나 「인물권리」 객체를 적었으면 고객사 편도 고칠 것, 아니면 SYNK 편은 확인할 것 · 고객사 편은 통과(꼴 오류가 있으면 그것만 낸다).
//   출연 토큰(id · 한글 이름 · 영문 이름 · 그룹 이름)이 원장에 없음 → 고칠 것 artist-rights-unknown(고객사 편은 고객 마스코트로 보고 통과).
//   원장 인물은 누구 편이든 같다: 퇴역 → artist-rights-retired, SYNK_IP 아님 · 상용 불가(LoRA는 required: false면 안 본다) · 유사도 blocked → artist-rights-blocked,
//   미실측 · 미대조 → 확인할 것 artist-rights-pending(「인물권리」.엄격: true면 고칠 것).
//   끄기: 올리기전검사 --인물권리건너뛰기 · SYNK_인물권리=끔.
// 판정 엔진은 ESM이라 처음 부를 때 동적 import로 읽는다.
const fs = require('node:fs');
const path = require('node:path');

const FIX = '고칠 것';
const LOOK = '확인할 것';
const TOOL_REPO = path.resolve(__dirname, '..', '..');
const CAST_DIR = path.join('docs', '마케팅', 'PULSE_AI모델_캐스팅_20260930');
const P_WHERE = '패러디 권리';
const A_WHERE = '인물 권리 원장';

const 패러디권리끔 = (opts = {}) => Boolean(opts.skipParodyRights || process.env.SYNK_패러디권리 === '끔');
const 인물권리끔 = (opts = {}) => Boolean(opts.skipArtistRights || process.env.SYNK_인물권리 === '끔');

// 개인 경로는 공백 · 따옴표가 든 이름(C:\Users\Test User\고객A · O'Brien)까지 남지 않게 경로가 시작된 자리부터 줄 끝까지 가린다
const 관문오류요약 = (error) => String(error && error.message || error).split(/[\r\n]/)[0]
  .replace(/(?<![A-Za-z])[A-Za-z]:[\\/].*/, '<개인경로>')
  .replace(/\\\\[^\\\s]+\\.*/, '<개인경로>')
  .replace(/\/(?:Users|home)\/.*/i, '<개인경로>')
  .slice(0, 160);

const isPlain = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
const nonEmptyStr = (s) => typeof s === 'string' && s.trim().length > 0;

class 입력오류 extends Error {}

/** 엄격 UTF-8(BOM 하나만 허용) 글 읽기. 실패하면 입력오류(개인 경로를 남기지 않게 파일 이름만). */
function readTextStrict(file, label) {
  let buf;
  try { buf = fs.readFileSync(file); } catch (e) { throw new 입력오류(`${label} 파일을 읽지 못했다(${path.basename(file)} · ${e.code || e.message})`); }
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) buf = buf.subarray(3);
  // ignoreBOM: true — 디코더가 둘째 BOM을 조용히 걷지 않게 한다(BOM이 둘이면 JSON.parse에서 막힌다)
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buf); } catch { throw new 입력오류(`${label} 파일이 UTF-8이 아니다(${path.basename(file)})`); }
}

/** 엄격 UTF-8 JSON 읽기. 실패하면 입력오류. */
function readJsonStrict(file, label) {
  const raw = readTextStrict(file, label);
  try { return JSON.parse(raw); } catch (e) { throw new 입력오류(`${label} JSON이 깨졌다(${path.basename(file)} · ${e.message})`); }
}

/** 링크를 따라가지 않고 그 자리에 무엇이든 있는지 본다(깨진 링크도 있음). 권한 오류 등은 있다고 보고 뒤에서 막는다. */
function 자리있음(file) {
  try { fs.lstatSync(file); return true; } catch (e) { return !['ENOENT', 'ENOTDIR'].includes(e.code); }
}

/** 편 폴더 기준 상대 경로를 풀되 편 폴더 밖(.. · 절대 경로 · 다른 드라이브 · 바깥을 가리키는 링크)이나 깨진 링크면 입력오류.
 *  거부한 경로는 파일 이름에도 고객 · 사용자 이름이 들 수 있어 어떤 조각도 오류 글에 적지 않는다(칸 이름과 까닭만). */
function 편안경로(bundleDir, p, label) {
  if (!nonEmptyStr(p)) throw new 입력오류(`${label} 경로가 비었다`);
  if (path.isAbsolute(p) || path.win32.isAbsolute(p) || /^[A-Za-z]:/.test(p)) throw new 입력오류(`${label} 경로는 편 폴더 기준 상대 경로여야 한다`);
  const 밖 = (rel) => !rel || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel);
  const root = path.resolve(bundleDir);
  const full = path.resolve(root, p);
  if (밖(path.relative(root, full))) throw new 입력오류(`${label} 경로가 편 폴더 밖을 가리킨다`);
  if (자리있음(full)) {
    let real;
    try { real = fs.realpathSync(full); } catch (e) { throw new 입력오류(`${label} 경로를 따라가지 못했다 — 깨진 링크이거나 권한이 없다(${e.code || '알 수 없음'})`); }
    if (밖(path.relative(fs.realpathSync(root), real))) throw new 입력오류(`${label} 경로가 링크로 편 폴더 밖을 가리킨다`);
  }
  return full;
}

let 엔진약속 = null;
function 엔진() {
  if (!엔진약속) {
    엔진약속 = Promise.all([import('./패러디권리규칙.mjs'), import('./인물권리원장규칙.mjs'), import('../패러디권리관문.mjs')])
      .then(([패러디, 인물, 관문]) => ({ 패러디, 인물, 관문 }));
    엔진약속.catch(() => { 엔진약속 = null; });
  }
  return 엔진약속;
}

// ── ㉚ 패러디 5층 권리 ─────────────────────────────────────────────

const 패러디형식 = (v) => typeof v === 'string' && ['패러디', 'parody'].includes(v.trim().toLowerCase());
function 패러디편인가(bundle) {
  const prep = (bundle && bundle.prep) || {};
  if (prep.패러디 === true) return true;
  if (prep.패러디권리 !== undefined && prep.패러디권리 !== null && prep.패러디권리 !== false) return true;
  if (패러디형식(prep.형식) || 패러디형식(prep.포맷)) return true;
  return Boolean(bundle && bundle.dir && 자리있음(path.join(bundle.dir, '게시', '패러디권리.json')));
}

function 패러디메타(bundle) {
  const p = ((bundle && bundle.prep) || {}).패러디권리;
  if (isPlain(p)) return p;
  let file;
  if (typeof p === 'string') file = 편안경로(bundle.dir, p, '패러디권리 메타');
  else if (p === undefined || p === null || p === true || p === false) file = 편안경로(bundle.dir, path.join('게시', '패러디권리.json'), '패러디권리 메타');
  else throw new 입력오류('준비.json 「패러디권리」는 메타 경로 문자열이나 객체여야 한다');
  if (!fs.existsSync(file)) throw new 입력오류(`패러디 편인데 권리 메타(${path.relative(bundle.dir, file).replace(/\\/g, '/')})가 없다`);
  const meta = readJsonStrict(file, '패러디권리 메타');
  if (!isPlain(meta)) throw new 입력오류('패러디권리 메타 JSON은 객체여야 한다');
  return meta;
}

function 자막파일들(bundle) {
  const s = ((bundle && bundle.prep) || {}).패러디자막;
  if (s !== undefined && s !== null) {
    const list = Array.isArray(s) ? s : [s];
    if (!list.length || !list.every(nonEmptyStr)) throw new 입력오류('준비.json 「패러디자막」은 비어 있지 않은 경로 문자열이나 그 배열이어야 한다');
    return list.map((p) => 편안경로(bundle.dir, p, '패러디자막'));
  }
  const dir = 편안경로(bundle.dir, '게시', '게시 폴더');
  let items;
  try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw new 입력오류(`게시 폴더의 자막을 찾지 못했다(${e.code || '알 수 없음'})`);
  }
  const out = [];
  for (const name of items.map((d) => d.name).filter((n) => /\.(srt|vtt)$/i.test(n)).sort()) {
    // 편 안의 파일을 가리키는 링크는 그대로 검사하고, 바깥 링크 · 깨진 링크는 여기서 막힌다
    const full = 편안경로(bundle.dir, path.join('게시', name), '패러디자막');
    let st;
    try { st = fs.statSync(full); } catch (e) { throw new 입력오류(`자막 파일을 읽지 못했다(${name} · ${e.code || '알 수 없음'})`); }
    if (st.isFile()) out.push(full);
  }
  return out;
}

function 자막묶음(bundle, eng) {
  const { decodeTextBuffer, parseSrt, hasVisibleText, normalizeForRights } = eng.패러디;
  const groups = [];
  for (const file of 자막파일들(bundle)) {
    const name = path.relative(bundle.dir, file).replace(/\\/g, '/');
    let buf;
    try { buf = fs.readFileSync(file); } catch (e) { throw new 입력오류(`자막 파일을 읽지 못했다(${name} · ${e.code || e.message})`); }
    if (!buf.length) throw new 입력오류(`자막 파일이 비었다(0바이트): ${name}`);
    let raw;
    try { raw = decodeTextBuffer(buf); } catch (e) { throw new 입력오류(`자막 파일을 글로 풀지 못했다(${name} · ${e.message})`); }
    const cues = parseSrt(raw).filter((c) => hasVisibleText(c) && normalizeForRights(c).lower.trim() !== '');
    if (!cues.length) throw new 입력오류(`자막 파일에 대사가 하나도 없다: ${name}`);
    groups.push(cues);
  }
  return groups;
}

function 추가차단어(bundle, eng) {
  const x = ((bundle && bundle.prep) || {}).패러디추가차단;
  if (x === undefined || x === null) return [];
  let terms;
  if (Array.isArray(x)) terms = x;
  else if (typeof x === 'string') {
    const j = readJsonStrict(편안경로(bundle.dir, x, '패러디추가차단'), '패러디추가차단');
    terms = Array.isArray(j) ? j : j && j.terms;
  }
  if (!Array.isArray(terms)) throw new 입력오류('준비.json 「패러디추가차단」은 배열이나 JSON 경로(배열 또는 { terms: [...] })여야 한다');
  for (const t of terms) {
    const term = typeof t === 'string' ? t : isPlain(t) ? t.term : undefined;
    if (!nonEmptyStr(term)) throw new 입력오류('추가 차단어는 비어 있지 않은 문자열이나 { term }이어야 한다');
    if (!eng.패러디.normalizeForRights(term).compact) throw new 입력오류(`추가 차단어 「${term}」은 기호만 있어 판정할 글자가 없다`);
  }
  return terms;
}

/** 실제로 올라갈 판 목록. 판을 못 읽으면 입력오류. */
function 판목록(bundle, opts = {}) {
  let plates = opts.plates;
  if (plates === undefined || plates === null) {
    const prep = (bundle && bundle.prep) || {};
    if (prep.판 === undefined || prep.판 === null) return [];
    try {
      const 묶음 = require('./게시묶음.js');
      const repo = bundle.repo || 묶음.repoOf(bundle.dir);
      plates = 묶음.plates({ ...bundle, prep, repo, accounts: bundle.accounts || 묶음.loadAccounts(repo) });
    } catch (e) { throw new 입력오류(`판별 게시글을 읽지 못했다(${관문오류요약(e)})`); }
  }
  if (!Array.isArray(plates)) throw new 입력오류('판별 게시글 목록이 배열이 아니다');
  return plates.filter(Boolean);
}

/** 블로그 판의 원고에서 실제로 올라가는 글. 첫 칸 머리(제목 · 카테고리 · 본문 · 태그) 앞은 올리는 세션에게 남긴 메모라 뺀다. */
function 블로그글(bundle, article, label) {
  if (typeof article !== 'string') throw new 입력오류(`${label} 경로가 문자열이 아니다`);
  const full = path.resolve(bundle.dir, article);
  if (!자리있음(full)) throw new 입력오류(`${label} 파일이 없다`);
  const raw = readTextStrict(편안경로(bundle.dir, path.relative(path.resolve(bundle.dir), full), label), label);
  const at = raw.search(/^\*\*(?:제목|카테고리|본문|태그)(?::|\*\*)/m);
  return at > 0 ? raw.slice(at) : raw;
}

const 판글칸 = ['title', 'caption', 'firstComment', 'pinnedComment'];
/** 판마다 실제로 올라갈 글(제목 · 본문 · 첫 댓글 · 고정 댓글 · 해시태그 · 블로그 원고)을 [{ field, as, text }]로 모은다. as는 판정 엔진에 넘길 칸 이름. */
function 판글목록(bundle, plates) {
  const out = [];
  plates.forEach((plate, i) => {
    const where = plate.account || `판 ${(plate.index ?? i) + 1}`;
    const push = (key, text, as) => {
      if (text === undefined || text === null) return;
      if (typeof text !== 'string') throw new 입력오류(`판(${where}) ${key} 글이 문자열이 아니다`);
      const field = `판(${where}):${key}`;
      if (text) out.push({ field, as: as || field, text });
    };
    const texts = plate.texts || {};
    for (const key of 판글칸) push(key, texts[key]);
    // 엔진은 칸 이름이 hashtags여야 # 없이 적은 태그(btscover)도 해시태그로 본다
    if (Array.isArray(texts.hashtags)) {
      for (let k = 0; k < texts.hashtags.length; k++) push(`hashtags[${k}]`, texts.hashtags[k] ?? false, 'hashtags');
    } else push('hashtags', texts.hashtags, 'hashtags');
    if (plate.blog && plate.article) push('article', 블로그글(bundle, plate.article, `판(${where}) 블로그 원고`));
  });
  return out;
}

/** 판별 게시글을 2층(널 문자 · 작품 인물명) · 3층(금칙어 · 도구명)으로 본다. */
function 판글위반(fields, eng, { extraTerms, bannedList }) {
  if (!fields.length) return [];
  const matchers = eng.패러디.buildProtectedMatchers(extraTerms);
  return fields.flatMap(({ field, as, text }) => {
    const one = [{ field: as, text }];
    return [...eng.패러디.checkNullBytes({ captions: text }), ...eng.패러디.checkProtectedTerms(one, matchers), ...eng.패러디.checkBannedAndTools(one, bannedList)]
      .map((v) => ({ ...v, field }));
  });
}

// 패러디 5층 엔진의 플랫폼 열쇠. 여기 없는 판(블로그 등)은 5층 AI 표시 대상이 아니다
const 패러디플랫폼 = Object.freeze({ youtube: 'youtube', tiktok: 'tiktok', instagram: 'meta', facebook: 'meta' });
/** 실제 게시 판의 플랫폼이 메타 platforms에 빠졌는지, 빠진 플랫폼의 AI 표시까지 갖췄는지 본다. 빠진 것이 없으면 evaluateRights의 5층과 같아 빈 결과. */
function 판플랫폼판정(meta, plates, eng) {
  const 적힌것 = Array.isArray(meta.platforms) ? meta.platforms : [];
  const platePlatforms = new Set(plates.map((p) => (Object.hasOwn(패러디플랫폼, p.platform) ? 패러디플랫폼[p.platform] : null)).filter(Boolean));
  const 빠진것 = [...platePlatforms].filter((x) => !적힌것.includes(x));
  if (!빠진것.length) return { violations: [], warnings: [] };
  const ai = eng.패러디.checkAiDisclosure({ ...meta, platforms: [...적힌것, ...빠진것] });
  return {
    violations: [...빠진것.map((plat) => ({ layer: 'AI표시', field: 'platforms', reason: `실제 게시 판(${plat})이 패러디 권리 메타 platforms에 빠져 있다` })), ...ai.violations],
    warnings: ai.warnings,
  };
}

/** ㉚ 패러디 5층 권리 판정. 패러디 편이 아니면 빈 배열. */
async function parodyRightsFindings(bundle, opts = {}) {
  if (!bundle || !bundle.dir || !패러디편인가(bundle)) return [];
  const eng = await 엔진();
  const invalid = (message) => [{ level: FIX, code: 'parody-rights-invalid', where: P_WHERE, message }];
  let meta; let srtGroups; let extraTerms; let banned; let bannedList; let plates; let plateFields;
  try {
    meta = 패러디메타(bundle);
    banned = readJsonStrict(opts.geodunPath || eng.관문.GEODUN_PATH, '거둔말');
    try { bannedList = eng.패러디.compileBannedPhrases(banned); } catch (e) { throw new 입력오류(`거둔말 목록 형식이 틀렸다(${e.message})`); }
    srtGroups = 자막묶음(bundle, eng);
    extraTerms = 추가차단어(bundle, eng);
    plates = 판목록(bundle, opts);
    plateFields = 판글목록(bundle, plates);
  } catch (e) {
    if (e instanceof 입력오류) return invalid(관문오류요약(e));
    throw e;
  }
  const threshold = opts.threshold ?? eng.패러디.DEFAULT_SIMILARITY_THRESHOLD;
  const now = opts.now || new Date();
  const r = eng.패러디.evaluateRights(meta, { ...(srtGroups.length ? { srtGroups } : {}), extraTerms, banned, threshold, now });
  const layerNo = (id) => eng.패러디.LAYERS.find((l) => l.id === id)?.no ?? 'violation';
  const 판5층 = 판플랫폼판정(meta, plates, eng);
  const out = [];
  const seen = new Set();
  const add = (level, code, v) => {
    const message = `[${v.layer}] ${v.field}: ${v.reason}`;
    if (seen.has(message)) return; // 메타 5층과 실제 판 5층이 같은 말을 하면 한 번만 낸다
    seen.add(message);
    out.push({ level, code, where: P_WHERE, message });
  };
  for (const v of [...(r.violations || []), ...판글위반(plateFields, eng, { extraTerms, bannedList }), ...판5층.violations]) add(FIX, `parody-rights-${layerNo(v.layer)}`, v);
  for (const w of [...(r.warnings || []), ...판5층.warnings]) add(LOOK, 'parody-rights-warn', w);
  return out;
}

/** ㉚ 안전 래퍼 — 끄면 빈 배열, 관문이 던지면 고칠 것 한 줄(패러디 편일 때만 도니 fail-closed). */
async function 패러디권리안전(bundle, opts = {}, impl = parodyRightsFindings) {
  if (패러디권리끔(opts)) return [];
  try {
    const r = await impl(bundle, opts);
    return Array.isArray(r) ? r : [];
  } catch (error) {
    return [{ level: FIX, code: 'parody-rights-failed', where: P_WHERE, message: `패러디 권리 관문이 멈췄다(${관문오류요약(error)}) — 권리 메타와 자막을 고친 뒤 다시 검사한다` }];
  }
}

// ── ㉛ 인물 권리 원장 ─────────────────────────────────────────────

// 한글 그룹 이름(준비.json 「출연멤버」에 쓰는 말)을 원장 group 값으로 맞춘다
const 그룹별칭 = Object.freeze({ 리벳: 'RIVET', 녹틴: 'NOCTIN', 오팔린: 'OPALIN', 스웰: 'SWELL' });

const 값없음 = (v) => v === undefined || v === null;
const 값종류 = (v) => (v === null ? 'null' : Array.isArray(v) ? '배열' : typeof v === 'string' ? '문자열' : typeof v === 'object' ? '객체' : typeof v);

/** 출연 칸 셋을 토큰으로 나눈다({ tokens, invalid: [까닭] }). 칸 전체가 빈 글 · 공백 · 빈 배열이면 안 적은 것이고,
 *  배열 속 빈 글 · 비문자열(중첩 배열 포함)과 문자열 · 배열이 아닌 값은 버리지 않고 invalid에 자리([i])와 함께 적는다. */
function 출연토큰검사(prep) {
  const tokens = [];
  const invalid = [];
  const seen = new Set();
  /** 토큰을 담고, 하나라도 있었는지 돌려준다. */
  const push = (s) => {
    const parts = s.split(/[,，、·]/).map((x) => x.normalize('NFC').trim()).filter(Boolean);
    for (const t of parts) {
      const k = t.toLowerCase();
      if (!seen.has(k)) { seen.add(k); tokens.push(t); }
    }
    return parts.length > 0;
  };
  const 권리 = prep.인물권리;
  if (!값없음(권리) && !isPlain(권리)) invalid.push(`「인물권리」는 객체여야 한다(${값종류(권리)})`);
  for (const [field, r] of [['출연모델', prep.출연모델], ['출연멤버', prep.출연멤버], ['인물권리.출연', isPlain(권리) ? 권리.출연 : undefined]]) {
    if (값없음(r)) continue;
    if (Array.isArray(r)) {
      for (let i = 0; i < r.length; i++) {
        const item = r[i];
        if (typeof item !== 'string') invalid.push(`「${field}[${i}]」에 문자열이 아닌 값이 있다(${값종류(item)})`);
        else if (!push(item)) invalid.push(`「${field}[${i}]」이 비어 있다`);
      }
    } else if (typeof r !== 'string') invalid.push(`「${field}」에 문자열이나 배열이 아닌 값이 있다(${값종류(r)})`);
    else if (r.trim() && !push(r)) invalid.push(`「${field}」에 유효한 이름이나 id가 없다`);
  }
  return { tokens, invalid };
}
const 출연토큰 = (prep) => 출연토큰검사(prep).tokens;

const 인물권리칸 = ['출연', '엄격', '소유', '고객자산'];
/** 「인물권리」 객체의 칸 이름과 엄격 값을 본다(오타난 칸을 조용히 넘기면 그 안의 출연이 검사를 빠져나간다). 출연 칸은 출연토큰검사가, 소유 · 고객자산 칸은 소유권판정이 본다. */
function 인물권리꼴검사(prep) {
  const 권리 = prep.인물권리;
  if (!isPlain(권리)) return [];
  const out = [];
  const unknownKeys = Object.keys(권리).filter((k) => !인물권리칸.includes(k));
  if (unknownKeys.length) out.push(`「인물권리」에 알 수 없는 칸이 있다(${unknownKeys.join(', ')}) — ${인물권리칸.join(' · ')}만 쓴다`);
  if (권리.엄격 !== undefined && typeof 권리.엄격 !== 'boolean') out.push(`「인물권리.엄격」은 true나 false여야 한다(${값종류(권리.엄격)})`);
  return out;
}

/** 소유권 선언 세 칸(고객자산 · 인물권리.고객자산 · 인물권리.소유)을 한 번에 판정한다({ client, synk, errors: [까닭] }). 소유권을 읽는 곳은 여기뿐이다. */
function 소유권판정(prep) {
  let client = false;
  let synk = false;
  const errors = [];
  const 고객칸 = (field, v) => {
    if (v === undefined) return;
    if (v === true) client = true;
    else if (v === false) synk = true;
    else errors.push(`「${field}」은 true나 false여야 한다(${값종류(v)})`);
  };
  고객칸('고객자산', prep.고객자산);
  const 권리 = prep.인물권리;
  if (isPlain(권리)) {
    고객칸('인물권리.고객자산', 권리.고객자산);
    if (권리.소유 === 'CLIENT_ASSET') client = true;
    else if (권리.소유 === 'SYNK_IP') synk = true;
    else if (권리.소유 !== undefined) errors.push('「인물권리.소유」는 SYNK_IP나 CLIENT_ASSET이어야 한다');
  }
  if (client && synk) errors.push('고객 자산과 SYNK 소유 선언이 서로 어긋난다 — 「고객자산」과 「인물권리.소유」·「인물권리.고객자산」을 한쪽으로 맞춘다');
  return { client, synk, errors };
}

const 폴더이름 = (bundle) => path.basename(String(bundle && bundle.dir || ''));
const 브랜드정규 = (prep) => (typeof prep.브랜드 === 'string' ? prep.브랜드.trim().toLowerCase() : '');
/** 실제로 올라갈 판의 계정 이름들(준비.json 「판」과 올리기전검사가 넘긴 plates). 꼴이 틀린 판은 던지지 않고 건너뛴다(판 꼴은 다른 검사가 본다). */
function 판계정들(bundle, opts = {}) {
  const out = [];
  for (const list of [((bundle && bundle.prep) || {}).판, opts && opts.plates]) {
    if (!Array.isArray(list)) continue;
    for (const p of list) if (isPlain(p)) for (const a of [p.계정, p.account]) if (nonEmptyStr(a)) out.push(a.trim());
  }
  return out;
}
// SYNK 엔터 편 — 출연 칸을 안 적어도 인물 권리 관문을 켠다. 계정은 이름 앞머리만 본다(sns-계정.json의 brand에는 lab-ca-youtube처럼 옛 PULSE 표시가 남아 있다)
const 엔터편인가 = (bundle, opts = {}) => 브랜드정규((bundle && bundle.prep) || {}) === 'pulse' || /^(?:PULSE_|ORIG5_)/i.test(폴더이름(bundle))
  || 판계정들(bundle, opts).some((a) => /^(?:pulse|orig5)-/i.test(a));
// 소유권 경계(AGENTS.md 「SYNK 자체 채널과 엔터 IP 콘텐츠의 인물은 PULSE 모델만 쓰고, 고객사 가게 마스코트는 고객 자산으로 나눈다」).
// SYNK 자체 채널 편은 고객 자산 선언을 받지 않는다: 선언하면 artist-rights-ownership-boundary로 막고,
// 고객사 마스코트(빵집곰 등)가 출연 칸에 적히면 SYNK 원장에 없으므로 artist-rights-unknown으로도 막는 것이 정본 동작이다.
const SYNK브랜드 = new Set(['pulse', 'lab', 'synkbrief', 'yuhobuilds', 'yuhokorean', 'shift', 'synk', 'solio']);
const SYNK자체채널인가 = (bundle, opts = {}) => SYNK브랜드.has(브랜드정규((bundle && bundle.prep) || {}))
  || /^(?:PULSE_|ORIG5_|LAB_|synkbrief_|yuhobuilds_|yuhokorean_|SHIFT_|SYNK_|solio_)/i.test(폴더이름(bundle))
  || 판계정들(bundle, opts).some((a) => /^(?:pulse|orig5|lab|synkbrief|yuhobuilds|yuhokorean|synk|synklab|shift|solio|yuho|politics)-/i.test(a)
    || (isPlain(bundle?.accounts) && Object.hasOwn(bundle.accounts, a)));

function 인물편인가(bundle, opts = {}) {
  const prep = (bundle && bundle.prep) || {};
  const { tokens, invalid } = 출연토큰검사(prep);
  const 소유 = 소유권판정(prep);
  return tokens.length > 0 || invalid.length > 0 || isPlain(prep.인물권리) || 소유.client || 소유.errors.length > 0 || 엔터편인가(bundle, opts);
}

function 토큰매칭(entries, token) {
  const low = token.toLowerCase();
  const byOne = entries.filter((e) => (typeof e.id === 'string' && e.id.trim().toLowerCase() === low)
    || ({ boni: 'F15', soyi: 'F11', rea: 'F13', taehyuk: 'M11' }[low] === e.id && typeof e.id === 'string') // 엔드카드의 별도 영문 표기
    || e.nameKo === token || (typeof e.nameEn === 'string' && e.nameEn.toLowerCase() === low));
  if (byOne.length) return byOne;
  const group = (그룹별칭[token] || token).toLowerCase();
  // 이름과 ID로 퇴역자를 지목하면 위에서 그대로 반환해 차단한다. 해체한 팀도 차단 대상을 숨기지 않는다.
  const members = entries.filter((e) => typeof e.group === 'string' && e.group.toLowerCase() === group);
  const current = members.filter((e) => e.status !== 'retired');
  return current.length ? current : members;
}

const PENDING_CODES = new Set(['PENDING_SIMILARITY_AUDIT', 'PENDING_BASE_MODEL_LICENSE', 'PENDING_VOICE_LICENSE']);

/** ㉛ 인물 권리 원장 판정. 인물편인가()가 아니면 빈 배열. */
async function artistRightsFindings(bundle, opts = {}) {
  if (!bundle || !인물편인가(bundle, opts)) return [];
  const prep = bundle.prep || {};
  const eng = await 엔진();
  const repo = bundle.repo || TOOL_REPO;
  const out = [];
  const add = (level, code, message) => out.push({ level, code, where: A_WHERE, message });
  const strict = Boolean(opts.strictArtistRights || (isPlain(prep.인물권리) && prep.인물권리.엄격 === true));
  const { tokens, invalid } = 출연토큰검사(prep);
  for (const why of invalid) add(FIX, 'artist-rights-invalid-cast', `${why} — 원장 id나 이름 문자열(예: F12 · 카린 · RIVET) 또는 그 배열로 적는다`);
  const 꼴틀림 = 인물권리꼴검사(prep);
  for (const why of 꼴틀림) add(FIX, 'artist-rights-invalid-cast', why);
  const 소유 = 소유권판정(prep);
  for (const why of 소유.errors) add(FIX, 'artist-rights-invalid-cast', why);
  const 자체채널 = SYNK자체채널인가(bundle, opts);
  // 경계는 고객편이 아니라 선언(소유.client)으로 본다 — 선언이 어긋난 편도 SYNK 채널 위반을 함께 알린다
  if (소유.client && 자체채널) add(FIX, 'artist-rights-ownership-boundary', 'SYNK 채널에 고객사 마스코트 혼입 금지 — SYNK 자체 채널(PULSE · ORIG5 · LAB · synkbrief · yuhobuilds · yuhokorean · SHIFT · SYNK · 솔리오) 편의 인물은 SYNK 원장 모델만 쓴다(고객 자산은 고객사 편에만)');
  // 소유 선언에 오류나 상충이 하나라도 있으면 고객사 편으로 쳐 주지 않고 SYNK 기준으로 본다
  const 고객편 = 소유.errors.length === 0 && 소유.client && !자체채널;
  let ledger; let catalog; let roster;
  try {
    ledger = readJsonStrict(opts.ledgerPath || path.join(repo, CAST_DIR, 'ip-rights-ledger.json'), '인물 권리 원장');
    catalog = readJsonStrict(opts.catalogPath || path.join(repo, CAST_DIR, 'catalog.json'), '카탈로그');
    roster = readJsonStrict(opts.rosterPath || path.join(repo, CAST_DIR, 'roster-v2.json'), '로스터');
  } catch (e) {
    if (e instanceof 입력오류) { add(FIX, 'artist-rights-ledger-error', 관문오류요약(e)); return out; }
    throw e;
  }
  const now = opts.now || new Date();
  const entries = (eng.인물.entriesOf(ledger) || []).filter(isPlain);
  const hits = tokens.map((t) => ({ t, hit: 토큰매칭(entries, t) }));
  const v = eng.인물.validateLedger(ledger, { strict, now });
  const sync = eng.인물.checkRosterSync(ledger, catalog, roster);
  // 미실측 · 미대조(엄격 모드에서 errors로 온 것)는 출연 항목 것만 아래에서 따로 본다 — 원장 전체 오류는 나머지만
  for (const e of v.errors || []) if (!PENDING_CODES.has(e.code)) add(FIX, 'artist-rights-ledger-error', `원장 ${e.code}${e.id ? ` · ${e.id}` : ''} · ${e.field}: ${e.message}`);
  for (const e of (sync && sync.errors) || []) add(FIX, 'artist-rights-ledger-error', `동기화 ${e.code}${e.id ? ` · ${e.id}` : ''}${e.field ? ` · ${e.field}` : ''}: ${e.message}`);
  if (!tokens.length) {
    const 꼴오류있음 = invalid.length > 0 || 꼴틀림.length > 0 || 소유.errors.length > 0;
    // 「인물권리」 객체를 적고도 출연이 비면 적다 만 것이라 엄격이 아니어도, 고객사 편이어도 막는다
    const 막음 = strict || isPlain(prep.인물권리);
    if (!꼴오류있음) {
      if (막음 && 고객편) add(FIX, 'artist-rights-cast-missing', `출연모델이 준비.json에 적혀 있지 않다 — 고객사 편에서 ${strict ? '엄격 모드라' : '「인물권리」를 적었으므로'} 「출연모델」(또는 「인물권리.출연」)에 고객 마스코트 이름을 적는다`);
      else if (막음) add(FIX, 'artist-rights-cast-missing', `출연모델이 준비.json에 적혀 있지 않다 — 「출연모델」에 원장 id나 이름(예: F12 · 카린 · RIVET)을 적는다(${strict ? '엄격 모드라' : '「인물권리」를 적은 편이라'} 적기 전에는 올리지 않는다)`);
      else if (!고객편) add(LOOK, 'artist-rights-cast-missing', '출연모델이 준비.json에 적혀 있지 않다 — 「출연모델」에 원장 id나 이름(예: F12 · 카린 · RIVET)을 적는다');
    }
    return out;
  }
  const matched = new Map();
  for (const { t, hit } of hits) {
    if (!hit.length) {
      // 고객사 편의 고객 마스코트는 원장에 없는 것이 맞다
      if (!고객편) add(FIX, 'artist-rights-unknown', `출연 「${t}」이(가) 인물 권리 원장에 없다 — 원장에 없는 인물은 상용 게시에 쓰지 않는다`);
      continue;
    }
    for (const e of hit) if (!matched.has(e.id)) matched.set(e.id, e);
  }
  const pendingBy = new Map();
  for (const w of [...(strict ? v.errors || [] : v.warnings || [])]) {
    if (!PENDING_CODES.has(w.code) || !matched.has(w.id)) continue;
    if (!pendingBy.has(w.id)) pendingBy.set(w.id, []);
    pendingBy.get(w.id).push(w.code);
  }
  for (const e of matched.values()) {
    const label = `${e.id} ${e.nameKo ?? ''}`.trim();
    if (e.status === 'retired') {
      add(FIX, 'artist-rights-retired', `${label}은(는) 퇴역한 인물이다(${e.retiredReason || '사유 미기재'}) — 현역 모델로 바꾼다`);
      continue;
    }
    const why = [];
    if (e.assetOwnership !== 'SYNK_IP') why.push(`소유권 ${e.assetOwnership ?? '미지정'}`);
    if (e.loraRights?.required !== false && e.loraRights?.commercialAllowed !== true) why.push('LoRA 상용 불가');
    if (e.voiceRights?.commercialAllowed !== true) why.push('목소리 상용 불가');
    if (e.faceSimilarityAudit?.status === 'blocked') why.push('얼굴 유사도 차단');
    if (e.voiceSimilarityAudit?.status === 'blocked') why.push('목소리 유사도 차단');
    if (why.length) add(FIX, 'artist-rights-blocked', `${label}은(는) 상용 게시에 쓸 수 없다(${why.join(' · ')})`);
    const codes = pendingBy.get(e.id);
    if (codes && codes.length) {
      add(strict ? FIX : LOOK, 'artist-rights-pending', `${label}: ${[...new Set(codes)].join(' · ')}${strict ? ' — 엄격 모드라 실측 · 대조 전에는 올리지 않는다' : ' — 실측 · 대조 전이다(출시 관문에서는 막힌다)'}`);
    }
  }
  return out;
}

/** ㉛ 안전 래퍼 — 끄면 빈 배열, 관문이 던지면 고칠 것 한 줄. */
async function 인물권리안전(bundle, opts = {}, impl = artistRightsFindings) {
  if (인물권리끔(opts)) return [];
  try {
    const r = await impl(bundle, opts);
    return Array.isArray(r) ? r : [];
  } catch (error) {
    return [{ level: FIX, code: 'artist-rights-failed', where: A_WHERE, message: `인물 권리 원장 관문이 멈췄다(${관문오류요약(error)}) — 원장과 준비.json 출연 칸을 고친 뒤 다시 검사한다` }];
  }
}

module.exports = {
  parodyRightsFindings, artistRightsFindings, 패러디권리안전, 인물권리안전, 패러디권리끔, 인물권리끔,
  패러디편인가, 인물편인가, SYNK자체채널인가, 출연토큰, 출연토큰검사, 소유권판정, 관문오류요약,
};
