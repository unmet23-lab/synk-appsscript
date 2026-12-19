/* AI 매뉴얼 라이브 웹북 — 화면 동작.
 * 원본: SYNK-appsscript/experiences/synk-ai-manual/src/manual.js (설계: ../설계.md)
 * 위쪽은 노드 시험과 빌드가 함께 쓰는 순수 함수, 아래쪽은 화면이다(document가 없으면 순수 함수만 내보낸다).
 * 글은 모두 textContent로 그린다. 사용자 글이나 자료 글을 innerHTML에 넣지 않는다(설계 D7).
 * 움직임: 복사 단추 글 바뀜(복사됨을 안다) · 탭 젤리 옮김(보는 파일 · 직무 · 목록을 안다) · 체크 줄이 옅어짐(남은 일을 안다) · 문턱이 접힘(들어왔음을 안다)
 *   · 강의장 화면 글이 바뀔 때 0.28초 나타남(다음 장으로 넘어갔음을 안다). 움직임 줄이기면 모두 바로 바뀐다. 계속 도는 움직임은 없다.
 * 겉은 강의실 판(2026-12-01): 이번 주는 강의장 화면에 한 장씩 뜨고(한눈에 → 판결 → 헛돈 경보 → 레시피), 아래 흰 칸에 자세한 글이 있다.
 * 본편(2026-12-04, 설계 「본편 채움과 실습 칸」): 「내 일에 바로 써 보기」 실습 칸, 요청문 열두 개, 작업 전후 점검표 넷(탭), 킷 파일 설명.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const C = node ? require('./copy.js') : root.SynkManualCopy;
  const api = factory(C, node ? require('./personal.js') : root.SynkManualPersonal);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SynkManual = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (C, P) {
  'use strict';

  /* ───────── 순수 함수 ───────── */

  const LIGHTS = ['keep', 'watch', 'change'];
  const PLACEHOLDER = /\b(TODO|TBD|FIXME|lorem)\b|예시 ?글|자리 ?글|여기에 ?(적|쓰)/i;
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const ID = /^[a-z][a-z0-9-]*$/;
  const KEY = /^[a-z][a-z0-9]*$/;
  const TOKEN = /\{\w+\}/;
  const LAB_MAX = 120;
  const SAVED_MAX = 6;
  const RULE_FILES = ['CLAUDE.md', '01_brand/brand_voice.md', '02_rules/anti_patterns.md', '02_rules/workflow_rules.md'];
  // 영어 쪽(en/, 12-19)의 달 이름. 화면 언어는 copy.js의 LANG이다(없으면 한국어).
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const langOf = lang => lang || C.LANG || 'ko';
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  /** 자기 속성만 본다(constructor 같은 열쇠가 함수 글을 넣지 않게, 설계 E13). */
  const own = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
  /** 자기 속성일 때만 값을 준다(없으면 undefined). 화면 코드의 칸 찾기도 이것만 쓴다(E13). */
  const ownGet = (o, k) => (own(o, k) ? o[k] : undefined);

  /** 코드: 대문자로 바꾸고 0-9 · A-Z 밖 글자(띄어쓰기 · 하이픈 · 전각 하이픈 따위)를 뺀다. */
  function normalizeCode(s) {
    return String(s || '').normalize('NFKC').toUpperCase().replace(/[^0-9A-Z]/g, '');
  }

  /** 꼴만 본다: 길이, 쓰지 않는 글자. 맞으면 null, 아니면 { kind, n | ch }. */
  function codeProblem(s, R) {
    const v = normalizeCode(s);
    const r = R || C.READER;
    // 개인 코드에는 공용 코드에 없는 L이 들어간다. 화면도 0, O, 1, I만 없다고 알리니, 앞의 SYNK를 잘못 적었어도 L을 없는 글자라고 하지 않는다
    const bad = [...v].find(ch => ch !== 'L' && !r.alphabet.includes(ch));
    if (bad) return { kind: 'char', ch: bad };
    if (v.length !== r.length) return { kind: 'length', n: v.length };
    return null;
  }

  function hex(buf) {
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }

  /** SHA-256(salt + 코드)를 16진수로. subtle은 Web Crypto(브라우저 · 노드 모두 globalThis.crypto.subtle). */
  async function hashCode(code, R, subtle) {
    const r = R || C.READER;
    const s = subtle || (globalThis.crypto && globalThis.crypto.subtle);
    if (!s) throw new Error('no-crypto');
    return hex(await s.digest('SHA-256', new TextEncoder().encode(r.salt + normalizeCode(code))));
  }

  async function checkCode(code, R, subtle) {
    const r = R || C.READER;
    if (codeProblem(code, r)) return null;
    const h = await hashCode(code, r, subtle);
    return r.hashes.includes(h) ? h : null;
  }

  function isMonday(day) {
    if (!DAY.test(day)) return false;
    const d = new Date(day + 'T00:00:00Z');
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day && d.getUTCDay() === 1;
  }

  const str = v => typeof v === 'string' && v.trim().length > 0;

  /** 판매처 심사 결과 원장(src/data/channels.json) 꼴 검사. 빌드 · 시험 · qa/채널점검.mjs가 하나라도 있으면 멈춘다.
   *  approved(판매 중)인 채널은 https:// 주소가 꼭 있어야 한다. */
  const CHANNEL_STATUS = ['approved', 'pending', 'preorder', 'planned', 'rejected'];
  const httpsUrl = v => {
    if (typeof v !== 'string' || !/^https:\/\/[^\s]+$/.test(v)) return false;
    try { const u = new URL(v); return u.protocol === 'https:' && !!u.hostname && !u.username && !u.password; } catch (e) { return false; }
  };
  function validateChannels(data) {
    const errors = [];
    const add = (where, msg) => errors.push(`${where}: ${msg}`);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return ['channels: 객체가 아니다'];
    if (data.version !== 1) add('version', `1이어야 한다(지금 ${JSON.stringify(data.version)})`);
    if (!str(data.bookId)) add('bookId', '비었다');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data.updatedAt || ''))) add('updatedAt', 'YYYY-MM-DD가 아니다');
    if (typeof data.webbookBuyLinksOpen !== 'boolean') add('webbookBuyLinksOpen', 'true · false여야 한다');
    if (!Array.isArray(data.channels)) { add('channels', '배열이 아니다'); return errors; }
    const seen = new Set();
    data.channels.forEach((c, i) => {
      const at = `channels[${i}]`;
      if (!c || typeof c !== 'object') { add(at, '객체가 아니다'); return; }
      const where = str(c.id) ? `${at}(${c.id})` : at;
      if (!str(c.id) || !/^[a-z0-9-]+$/.test(c.id)) add(where, 'id는 영문 소문자 · 숫자 · 하이픈');
      else if (seen.has(c.id)) add(where, 'id가 겹친다');
      else seen.add(c.id);
      if (!CHANNEL_STATUS.includes(c.status)) add(where, `status는 ${CHANNEL_STATUS.join(' · ')} 중 하나(지금 ${JSON.stringify(c.status)})`);
      if (!str(c.label)) add(where, 'label이 비었다');
      if (!str(c.lang)) add(where, 'lang이 비었다');
      if (typeof c.externalMarket !== 'boolean') add(where, 'externalMarket은 true · false');
      if (c.status === 'approved' && !httpsUrl(c.url)) add(where, `approved인데 https:// 주소가 없다(지금 ${JSON.stringify(c.url)})`);
      else if (c.url !== null && c.url !== undefined && !httpsUrl(c.url)) add(where, `url은 https:// 주소나 null(지금 ${JSON.stringify(c.url)})`);
    });
    return errors;
  }
  /** 판매 중(approved)이고 https:// 주소가 있는 채널만. lang을 주면 그 말의 판만 고른다. */
  function approvedChannels(data, lang, { externalOnly = false } = {}) {
    if (!data || !Array.isArray(data.channels)) return [];
    return data.channels.filter(c => c && c.status === 'approved' && httpsUrl(c.url) && (!lang || c.lang === lang) && (!externalOnly || c.externalMarket === true));
  }

  /** 패치노트 꼴 검사. 빌드는 하나라도 있으면 멈춘다. */
  function validatePatchnotes(data) {
    const errors = [];
    const add = (where, msg) => errors.push(`${where}: ${msg}`);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return ['맨 위가 객체가 아니에요'];
    if (data.version !== 1) add('version', '1이어야 해요');
    if (data.season !== null) {
      const s = data.season;
      if (!s || typeof s !== 'object') add('season', 'null이거나 { name, start, promised }여야 해요');
      else {
        if (!str(s.name)) add('season.name', '비었어요');
        if (!isMonday(s.start)) add('season.start', '월요일 날짜(YYYY-MM-DD)여야 해요');
        if (!Number.isInteger(s.promised) || s.promised < 1) add('season.promised', '1 이상의 정수여야 해요');
      }
    }
    if (!Array.isArray(data.weeks) || !data.weeks.length) { add('weeks', '한 주 이상 있어야 해요'); return errors; }
    const seen = new Set();
    let prev = null;
    data.weeks.forEach((w, i) => {
      const at = `weeks[${i}]${w && w.week ? ` (${w.week})` : ''}`;
      if (!w || typeof w !== 'object') { add(at, '객체가 아니에요'); return; }
      if (!isMonday(w.week)) add(at + '.week', '그 주 월요일 날짜(YYYY-MM-DD)여야 해요');
      if (seen.has(w.week)) add(at + '.week', '겹쳐요');
      seen.add(w.week);
      if (prev && w.week >= prev) add(at + '.week', '새 주가 맨 앞이어야 해요(날짜가 내려가는 순서)');
      prev = w.week;
      if (!DAY.test(w.published || '')) add(at + '.published', '올린 날짜(YYYY-MM-DD)여야 해요');
      else if (w.published < w.week) add(at + '.published', '그 주 월요일보다 앞이에요');
      if (w.revised !== undefined) {
        if (!w.revised || !DAY.test(w.revised.date || '') || !str(w.revised.note)) add(at + '.revised', '{ date, note }여야 해요');
        else if (w.revised.date < w.published) add(at + '.revised.date', '올린 날보다 앞이에요');
      }
      const v = w.verdict || {};
      if (!LIGHTS.includes(v.light)) add(at + '.verdict.light', 'keep · watch · change 가운데 하나여야 해요');
      for (const k of ['headline', 'body']) if (!str(v[k])) add(`${at}.verdict.${k}`, '비었어요');
      const wa = w.waste || {};
      for (const k of ['name', 'why', 'instead']) if (!str(wa[k])) add(`${at}.waste.${k}`, '비었어요');
      const r = w.recipe || {};
      for (const k of ['title', 'when', 'prompt']) if (!str(r[k])) add(`${at}.recipe.${k}`, '비었어요');
      if (!Array.isArray(w.summary) || w.summary.length !== 3 || !w.summary.every(str)) add(at + '.summary', '세 줄이어야 해요');
      const allowed = new Set(['week', 'published', 'revised', 'verdict', 'waste', 'recipe', 'summary']);
      for (const k of Object.keys(w)) if (!allowed.has(k)) add(at + '.' + k, '모르는 칸이에요');
      if (PLACEHOLDER.test(JSON.stringify(w))) add(at, '자리 글(TODO · 예시 글 따위)이 남았어요');
    });
    return errors;
  }

  /** 책 본문 꼴 검사(판 2, 설계 「데이터」 E13): 묶음 · 요청문 열둘 · 점검표 넷 · 킷 안내 · 실습. 빌드는 하나라도 있으면 멈춘다. */
  function validateBook(data) {
    const errors = [];
    const add = (where, msg) => errors.push(`${where}: ${msg}`);
    if (!isObj(data)) return ['맨 위가 객체가 아니에요'];
    const keys = (obj, where, allowed) => { for (const k of Object.keys(obj)) if (!allowed.includes(k)) add(`${where}.${k}`, '모르는 칸이에요'); };
    const need = (obj, where, ks) => { for (const k of ks) if (!str(obj[k])) add(`${where}.${k}`, '비었어요'); };
    const list = (v, where, min, max) => {
      if (!Array.isArray(v)) { add(where, '목록이어야 해요'); return []; }
      if (v.length < min || v.length > max) add(where, min === max ? `${min}개여야 해요(지금 ${v.length}개)` : `${min}~${max}개여야 해요(지금 ${v.length}개)`);
      const objs = v.filter(isObj);
      if (objs.length !== v.length) add(where, '객체가 아닌 항목이 있어요');
      return objs;
    };
    const idOk = (id, where, seen) => {
      if (!str(id) || !ID.test(id)) { add(`${where}.id`, '영소문자 · 숫자 · 하이픈이어야 해요(맨 앞은 영소문자)'); return; }
      if (seen.has(id)) add(`${where}.id`, `겹쳐요(${id})`);
      seen.add(id);
    };
    // 한 줄 글: 대괄호와 줄바꿈(LF · CR 모두, C10)을 막는다. 요청문의 [소제목] 줄이 한 줄을 벗어나지 않게
    const plain = (obj, k, where) => { if (str(obj[k]) && /[[\]\r\n]/.test(obj[k])) add(`${where}.${k}`, '[ ] 괄호와 줄바꿈 없이 써요'); };

    if (data.version !== 2) add('version', '2여야 해요');
    keys(data, 'book', ['version', 'groups', 'switches', 'checklists', 'kit', 'lab']);

    // 묶음 · 요청문(옛 지휘 스위치)
    const groupIds = new Set();
    const groups = list(data.groups, 'groups', 1, 6);
    groups.forEach((g, i) => { const at = `groups[${i}]`; idOk(g.id, at, groupIds); need(g, at, ['name', 'from']); keys(g, at, ['id', 'name', 'from']); });
    const swIds = new Set();
    const usedGroups = new Set();
    list(data.switches, 'switches', 12, 12).forEach((s, i) => {
      const at = `switches[${i}]`;
      idOk(s.id, at, swIds);
      need(s, at, ['group', 'name', 'when', 'ready', 'prompt', 'guard']);
      keys(s, at, ['id', 'group', 'name', 'when', 'ready', 'prompt', 'guard']);
      if (str(s.group) && !groupIds.has(s.group)) add(`${at}.group`, `없는 묶음이에요(${s.group})`);
      usedGroups.add(s.group);
    });
    for (const g of groups) if (str(g.id) && !usedGroups.has(g.id)) add(`groups(${g.id})`, '요청문이 하나도 없어요');

    // 점검표: 넷, 목록마다 네다섯 항목, 항목 id는 목록을 건너 겹치지 않는다
    const ckIds = new Set(), itemIds = new Set();
    list(data.checklists, 'checklists', 4, 4).forEach((c, i) => {
      const at = `checklists[${i}]`;
      idOk(c.id, at, ckIds);
      need(c, at, ['name', 'from']);
      keys(c, at, ['id', 'name', 'from', 'items']);
      list(c.items, `${at}.items`, 4, 5).forEach((it, j) => { const a2 = `${at}.items[${j}]`; idOk(it.id, a2, itemIds); need(it, a2, ['text']); keys(it, a2, ['id', 'text']); });
    });

    // 킷 안내와 파일 열하나(책 8장 · 부록 2: 폴더 넷과 맨 위 파일)
    const kit = isObj(data.kit) ? data.kit : {};
    if (!isObj(data.kit)) add('kit', '객체여야 해요');
    keys(kit, 'kit', ['howto', 'files']);
    if (!Array.isArray(kit.howto) || kit.howto.length < 1 || kit.howto.length > 5 || !kit.howto.every(str)) add('kit.howto', '한~다섯 줄이어야 해요');
    const names = new Set();
    list(kit.files, 'kit.files', 11, 11).forEach((f, i) => {
      const at = `kit.files[${i}]`;
      need(f, at, ['name', 'role']); keys(f, at, ['name', 'role']);
      if (str(f.name)) { const n = f.name.normalize('NFC'); if (names.has(n)) add(`${at}.name`, `겹쳐요(${n})`); names.add(n); }
    });

    // 실습: 직무 넷 × 일 넷
    const lab = isObj(data.lab) ? data.lab : {};
    if (!isObj(data.lab)) add('lab', '객체여야 해요');
    keys(lab, 'lab', ['frame', 'roles', 'rules', 'tasks']);
    const F = isObj(lab.frame) ? lab.frame : {};
    if (!isObj(lab.frame)) add('lab.frame', '객체여야 해요');
    need(F, 'lab.frame', ['situation', 'empty', 'make', 'rules', 'kit', 'close']);
    keys(F, 'lab.frame', ['situation', 'empty', 'make', 'rules', 'kit', 'close']);
    for (const k of ['situation', 'empty', 'make', 'rules']) plain(F, k, 'lab.frame');
    const roleIds = new Set();
    const roles = list(lab.roles, 'lab.roles', 4, 4);
    roles.forEach((r, i) => { const at = `lab.roles[${i}]`; idOk(r.id, at, roleIds); need(r, at, ['name']); keys(r, at, ['id', 'name']); });
    const ruleIds = new Set();
    list(lab.rules, 'lab.rules', 1, 40).forEach((r, i) => {
      const at = `lab.rules[${i}]`;
      idOk(r.id, at, ruleIds);
      need(r, at, ['file', 'text']); keys(r, at, ['id', 'file', 'text']);
      if (str(r.file) && !RULE_FILES.includes(r.file)) add(`${at}.file`, `${RULE_FILES.join(' 또는 ')}여야 해요`);
    });
    const taskIds = new Set(), perRole = new Map();
    list(lab.tasks, 'lab.tasks', 1, 40).forEach((t, i) => {
      const at = `lab.tasks[${i}]${str(t.id) ? ` (${t.id})` : ''}`;
      idOk(t.id, at, taskIds);
      need(t, at, ['role', 'name', 'gain', 'ask']);
      keys(t, at, ['id', 'role', 'name', 'gain', 'fields', 'ask', 'make', 'rules', 'steps']);
      if (str(t.role)) {
        if (!roleIds.has(t.role)) add(`${at}.role`, `없는 직무예요(${t.role})`);
        perRole.set(t.role, (perRole.get(t.role) || 0) + 1);
      }
      const fkeys = new Set();
      list(t.fields, `${at}.fields`, 1, 4).forEach((f, j) => {
        const a2 = `${at}.fields[${j}]`;
        need(f, a2, ['key', 'label', 'hint']); keys(f, a2, ['key', 'label', 'hint']);
        if (str(f.key)) {
          if (!KEY.test(f.key)) add(`${a2}.key`, '영소문자와 숫자여야 해요(맨 앞은 영소문자)');
          if (fkeys.has(f.key)) add(`${a2}.key`, `겹쳐요(${f.key})`);
          fkeys.add(f.key);
        }
        plain(f, 'label', a2);
      });
      const make = Array.isArray(t.make) ? t.make : [];
      if (make.length < 2 || make.length > 5 || !make.every(str)) add(`${at}.make`, '둘~다섯 줄이어야 해요');
      if ([t.ask, ...make].some(x => typeof x === 'string' && TOKEN.test(x))) add(at, '{열쇠}는 쓰지 않아요. 칸 값은 요청문의 [내 상황] 줄로 들어가요');
      const rs = Array.isArray(t.rules) ? t.rules : [];
      if (rs.length < 1 || rs.length > 6) add(`${at}.rules`, '한~여섯 개여야 해요');
      if (new Set(rs).size !== rs.length) add(`${at}.rules`, '겹쳐요');
      for (const r of rs) if (!ruleIds.has(r)) add(`${at}.rules`, `없는 규칙이에요(${r})`);
      list(t.steps, `${at}.steps`, 3, 6).forEach((st, j) => {
        const a2 = `${at}.steps[${j}]`;
        need(st, a2, ['text']); keys(st, a2, ['text', 'see', 'check']);
        if (own(st, 'see') && own(st, 'check')) add(a2, 'see와 check를 함께 두지 않아요');
        if (own(st, 'see') && !swIds.has(st.see)) add(`${a2}.see`, `없는 요청문이에요(${st.see})`);
        if (own(st, 'check') && !ckIds.has(st.check)) add(`${a2}.check`, `없는 점검표예요(${st.check})`);
      });
    });
    for (const r of roles) if (str(r.id) && perRole.get(r.id) !== 4) add(`lab.roles(${r.id})`, `일이 넷이어야 해요(지금 ${perRole.get(r.id) || 0})`);
    if (PLACEHOLDER.test(JSON.stringify(data))) add('book', '자리 글(TODO · 예시 글 따위)이 남았어요');
    return errors;
  }

  /** 킷 대조(설계 「스타터 킷」): ZIP을 푼 파일(이름 · 길 · 글)과 book.json. 실습 규칙 글과 점검표 항목 글이 킷 파일에 글자 그대로 있어야 한다. */
  function validateKit(book, files) {
    if (!Array.isArray(files)) return ['킷 파일 목록이 아니에요'];
    const errors = [];
    const byName = new Map(files.map(f => [String(f.name).normalize('NFC'), f]));
    const want = ((book && book.kit && book.kit.files) || []).map(f => String(f.name).normalize('NFC'));
    const miss = want.filter(n => !byName.has(n));
    const extra = [...byName.keys()].filter(n => !want.includes(n));
    if (miss.length) errors.push(`ZIP에 없는 파일: ${miss.join(', ')}`);
    if (extra.length) errors.push(`book.json에 없는 파일: ${extra.join(', ')}`);
    // 맨 위 폴더는 하나: 모든 파일이 <맨 위 폴더>/… 꼴이고 첫 조각이 같다. 그 아래 하위 폴더(01_brand/…)는 된다
    const tops = new Set(files.map(f => { const parts = String(f.path || '').split('/'); return parts.length > 1 && parts.every(Boolean) ? parts[0] : ''; }));
    if (tops.size !== 1 || tops.has('')) errors.push(`파일이 한 폴더 안에 있어야 해요: ${[...tops].map(d => d || '(맨 위)').join(' | ')}`);
    for (const f of files) if (/\r/.test(f.text)) errors.push(`${f.name}: 줄끝이 LF여야 해요(CR이 있어요)`);
    // 화면에는 굵게 · 코드 표시(* `)를 떼고 둥근 따옴표로 보이므로, 그 표시를 빼고 곧은 따옴표로 맞춘 글로 견준다
    const bare = x => String(x).replace(/[*`]/g, '').replace(/[“”]/g, '"').replace(/’/g, "'");
    for (const r of (book && book.lab && book.lab.rules) || []) {
      const f = byName.get(r.file);
      if (!f) errors.push(`규칙 ${r.id}: 킷에 ${r.file}이 없어요`);
      else if (!bare(f.text).includes(bare(r.text))) errors.push(`규칙 ${r.id}: ${r.file}에 같은 글이 없어요 — ${r.text}`);
    }
    // 영어 킷은 CHECKLIST.md다
    const ckName = byName.has('CHECKLIST.md') ? 'CHECKLIST.md' : '점검표.md';
    const ck = byName.get(ckName);
    for (const c of (book && book.checklists) || []) for (const it of c.items || []) {
      if (!ck || !bare(ck.text).includes(bare(it.text))) errors.push(`점검표 ${it.id}: ${ckName}에 같은 글이 없어요 — ${it.text}`);
    }
    return errors;
  }

  /** JSON을 <script type="application/json"> 안에 넣을 글로. </script> · <!-- 로 끊기지 않게 < 를 바꾼다(설계 D7). */
  function jsonForScript(value) {
    const LS = String.fromCharCode(0x2028), PS = String.fromCharCode(0x2029);
    return JSON.stringify(value).replace(/</g, '\\u003c').split(LS).join('\\u2028').split(PS).join('\\u2029');
  }

  /** 보일 주: 받은 JSON이 맞으면 그것, 아니면 폴백. 받은 맨 앞 주가 폴백보다 옛것이면(캐시) 폴백 주를 맨 앞에 더한다. */
  function pickWeeks(fetched, fallbackWeek) {
    const ok = fetched && Array.isArray(fetched.weeks) && fetched.weeks.length && validatePatchnotes(fetched).length === 0;
    if (!ok) return { weeks: fallbackWeek ? [fallbackWeek] : [], season: null, stale: true };
    const weeks = fetched.weeks.slice();
    if (fallbackWeek && fallbackWeek.week > weeks[0].week) weeks.unshift(fallbackWeek);
    return { weeks, season: fetched.season, stale: false };
  }

  function fill(t, vars) {
    return String(t).replace(/\{(\w+)\}/g, (m, k) => (own(vars, k) ? String(vars[k]) : m));
  }

  /** 「지금까지 N회」 또는 시즌 회차(시즌 시작 뒤 주만 센다 — 설계 D8). */
  function countLabel(weeks, season, T) {
    const t = T || C.T;
    if (!season) return fill(t.countAll, { n: weeks.length });
    const latest = weeks[0] && weeks[0].week;
    if (!latest || latest < season.start) return fill(t.countPreseason, { name: season.name });
    const k = weeks.filter(w => w.week >= season.start).length;
    return fill(t.countSeason, { name: season.name, promised: season.promised, k });
  }

  /** '2026-12-07' → '12월 7일', 영어 쪽은 'December 7' */
  function fmtDate(day, lang) {
    const m = DAY.exec(day || '') && day.split('-');
    if (!m) return '';
    return langOf(lang) === 'en' ? `${MONTHS[Number(m[1]) - 1]} ${Number(m[2])}` : `${Number(m[1])}월 ${Number(m[2])}일`;
  }
  function dateParts(day, lang) {
    const m = DAY.exec(day || '') && day.split('-');
    if (!m) return ['', ''];
    return langOf(lang) === 'en' ? [MONTHS[Number(m[1]) - 1].slice(0, 3), String(Number(m[2]))] : [`${Number(m[1])}월`, `${Number(m[2])}일`];
  }

  /** '2026-12-21' → '12월 3주차 업데이트'. 그 달의 몇째 월요일인지로 센다(주는 늘 월요일이다). 영어 쪽의 {m}은 달 이름이다. */
  function weekTitle(day, T, lang) {
    const t = T || C.T;
    const m = DAY.exec(day || '') && day.split('-');
    return m ? fill(t.weekTitle, { m: langOf(lang) === 'en' ? MONTHS[Number(m[1]) - 1] : Number(m[1]), n: Math.ceil(Number(m[2]) / 7) }) : '';
  }
  /** '2026-12-23' → '12.23', 영어 쪽은 'Dec 23'(강의장 화면 오른쪽 위 도장) */
  function stamp(day, lang) {
    const m = DAY.exec(day || '') && day.split('-');
    if (!m) return '';
    return langOf(lang) === 'en' ? dateParts(day, 'en').join(' ') : `${Number(m[1])}.${Number(m[2])}`;
  }

  const fold = s => String(s || '').normalize('NFC').toLowerCase();
  function weekText(w) {
    return [w.verdict.headline, w.verdict.body, w.waste.name, w.waste.why, w.waste.instead, w.recipe.title, w.recipe.when, w.recipe.prompt, ...(w.summary || []), w.revised ? w.revised.note : ''].join('\n');
  }
  /** 낱말 거르기. 띄어 쓴 낱말은 모두 들어 있어야 맞는다. 빈 낱말이면 모두. */
  function filterWeeks(weeks, q) {
    const words = fold(q).split(/\s+/).filter(Boolean);
    if (!words.length) return weeks.slice();
    return weeks.filter(w => { const t = fold(weekText(w)); return words.every(x => t.includes(x)); });
  }
  /** 굵게 할 마디: [{ text, hit }]. 화면은 hit 마디만 <b>로 만들고 글은 textContent로 넣는다. */
  function splitHits(text, q) {
    const s = String(text || '');
    const words = fold(q).split(/\s+/).filter(Boolean);
    if (!words.length) return [{ text: s, hit: false }];
    const f = fold(s);
    const marks = new Array(s.length).fill(false);
    // NFC 대소문자 바꾸기로 길이가 바뀌는 글자는 드물다. 길이가 다르면 굵게 하지 않는다.
    if (f.length !== s.length) return [{ text: s, hit: false }];
    for (const w of words) { let i = f.indexOf(w); while (i !== -1) { for (let j = i; j < i + w.length; j++) marks[j] = true; i = f.indexOf(w, i + w.length); } }
    const out = [];
    for (let i = 0; i < s.length; i++) {
      const last = out[out.length - 1];
      if (last && last.hit === marks[i]) last.text += s[i];
      else out.push({ text: s[i], hit: marks[i] });
    }
    return out;
  }

  /** 이메일(사전예약 쪽과 같은 잣대). */
  function validEmail(s) {
    const v = String(s || '').trim();
    const m = /^([a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64})@((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24})$/i.exec(v);
    if (!m || v.length > 254) return false;
    return !/^\.|\.$|\.\./.test(m[1]);
  }

  /** 들어온 곳(?from): 영소문자 · 숫자 · 하이픈 40자까지만, 아니면 direct. */
  function fromKey(search) {
    const raw = String(new URLSearchParams(search || '').get('from') || '').trim().toLowerCase();
    return /^[a-z0-9][a-z0-9-]{0,39}$/.test(raw) ? raw : 'direct';
  }

  /** 문의 내용 세 줄(설계 「주간 메일 신청」 D4). */
  function buildBody(from) {
    return [C.FORM.marker, C.FORM.consentLine, `들어온 곳: ${from || 'direct'} · 화면 언어 한국어`].join('\n');
  }
  function buildPayload(email, from) {
    const p = new URLSearchParams();
    p.set(C.FORM.email, String(email || '').trim());
    p.set(C.FORM.type, C.FORM.typeValue);
    p.set(C.FORM.body, buildBody(from));
    p.set(C.FORM.consent, C.FORM.consentValue);
    p.set('fvv', '1');
    p.set('pageHistory', '0');
    return p;
  }

  /** 점검표 저장 값 → 고른 id 모음. items는 네 목록의 모든 항목(합집합)이다. 모르는 id는 버린다(설계 E3). */
  function readChecks(raw, items) {
    const ids = new Set(items.map(i => i.id));
    try { const v = JSON.parse(raw || '[]'); return new Set(Array.isArray(v) ? v.filter(x => ids.has(x)) : []); } catch (e) { return new Set(); }
  }

  /* ── 실습(설계 「데이터」 · 「실습 저장」) ── */

  /** 요청문에 넣을 칸 값: 줄바꿈 · 탭 · 연이은 빈칸은 빈칸 하나로, 제어 문자는 빼고, 앞뒤 빈칸을 지우고, 코드 포인트 120자에서 자른다(E23). */
  function cleanValue(v) {
    const s = String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u0008\u000e-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
    return Array.from(s).slice(0, LAB_MAX).join('').trim();
  }
  /** 적는 중인 칸의 저장 값: 글만, 코드 포인트 120자까지(앞뒤 빈칸은 그대로 둔다). */
  function clipRaw(v) {
    return typeof v === 'string' ? Array.from(v).slice(0, LAB_MAX).join('') : '';
  }

  /** 할 순서 글의 서명(FNV-1a 32비트). book.json의 순서를 고치면 옛 체크를 버린다(E19). 영어 쪽은 빌드가 넣은 한국어 책의 서명(sig)을 쓴다. */
  function stepsSig(task) {
    if (task && typeof task.sig === 'string') return task.sig;
    const s = ((task && task.steps) || []).map(x => [x.text, x.see || '', x.check || ''].join('\u0001')).join('\u0002');
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, '0');
  }

  /** 이 기기의 오늘 날짜(YYYY-MM-DD). toISOString은 한국 아침 9시 전에 어제가 된다(E19). */
  function localDay(d) {
    const x = d || new Date();
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  }

  function labTask(book, id) {
    return ((book && book.lab && book.lab.tasks) || []).find(t => t.id === id) || null;
  }

  /** 요청문 짓기: ask → [내 상황](라벨: 값, 빈 칸은 [아직 안 정함]) → [만들어 줄 것] → [지킬 것] → 닫는 글. 칸 값은 글 속에 끼우지 않는다(E2). */
  function buildLab(book, taskId, values) {
    const lab = book && book.lab;
    const t = labTask(book, taskId);
    if (!lab || !t) return '';
    const F = lab.frame;
    const out = [t.ask, '', `[${F.situation}]`];
    for (const f of t.fields) {
      const x = cleanValue(own(values, f.key) ? values[f.key] : '');
      out.push(`- ${f.label}: ${x || `[${F.empty}]`}`);
    }
    out.push('', `[${F.make}]`, ...t.make.map((m, i) => `${i + 1}. ${m}`));
    out.push('', `[${F.rules}]`, `- ${F.kit}`);
    for (const id of t.rules) { const r = lab.rules.find(x => x.id === id); if (r) out.push(`- ${r.text}`); }
    out.push('', F.close);
    return out.join('\n');
  }

  /** 실습 저장 값 → { role, task, drafts, done, saved }. 깨진 JSON · 모르는 일 · 모르는 칸 · 서명이 다른 체크는 버린다. */
  function readLab(raw, book) {
    const lab = book && book.lab;
    const tasks = new Map(((lab && lab.tasks) || []).map(t => [t.id, t]));
    let v = null;
    try { v = JSON.parse(raw || 'null'); } catch (e) { v = null; }
    if (!isObj(v)) v = {};
    const vals = (t, src) => {
      const o = {};
      if (!t || !isObj(src)) return o;
      for (const f of t.fields) if (own(src, f.key) && typeof src[f.key] === 'string') { const s = clipRaw(src[f.key]); if (s.trim()) o[f.key] = s; }
      return o;
    };
    const drafts = {};
    if (isObj(v.drafts)) for (const id of Object.keys(v.drafts)) { const d = vals(tasks.get(id), v.drafts[id]); if (Object.keys(d).length) drafts[id] = d; }
    const done = {};
    if (isObj(v.done)) for (const id of Object.keys(v.done)) { const d = cleanDone(tasks.get(id), v.done[id]); if (d) done[id] = d; }
    const saved = [];
    if (Array.isArray(v.saved)) for (const e of v.saved) {
      if (saved.length >= SAVED_MAX) break;
      if (!isObj(e) || !tasks.has(e.task) || typeof e.at !== 'string' || !DAY.test(e.at)) continue;
      const t = tasks.get(e.task);
      const x = { task: e.task, values: vals(t, e.values), at: e.at };
      const d = cleanDone(t, e.done);   // 저장한 요청문마다 따로 기억한 체크(C4)
      if (d) x.done = d;
      saved.push(x);
    }
    const cur = isObj(v.cur) ? v.cur : {};
    const roles = ((lab && lab.roles) || []).map(r => r.id);
    let task = tasks.has(cur.task) ? cur.task : null;
    const role = task ? tasks.get(task).role : roles.includes(cur.role) ? cur.role : roles[0] || null;
    if (!task) { const first = [...tasks.values()].find(t => t.role === role); task = first ? first.id : null; }
    return { role, task, drafts, done, saved };
  }
  function labJSON(s) {
    return JSON.stringify({ v: 1, cur: { role: s.role, task: s.task }, drafts: s.drafts, done: s.done, saved: s.saved });
  }
  function sameValues(a, b) {
    const ka = Object.keys(a || {}).sort(), kb = Object.keys(b || {}).sort();
    return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);
  }
  /** 저장 목록에 하나 더하기: 같은 일 · 같은 값이면 하나로 합쳐 앞으로 올린다. 여섯을 넘으면 가장 옛것을 버리고 버린 수를 돌려준다(E11).
   *  entry.done(그 일의 지금 체크)이 있으면 그 저장본의 체크로 함께 남긴다(C4). */
  function saveLab(saved, entry) {
    const list = Array.isArray(saved) ? saved : [];
    const rest = list.filter(e => !(e.task === entry.task && sameValues(e.values, entry.values)));
    const head = { task: entry.task, values: Object.assign({}, entry.values), at: entry.at };
    if (entry.done) head.done = { sig: entry.done.sig, steps: entry.done.steps.slice() };
    const all = [head].concat(rest);
    return { saved: all.slice(0, SAVED_MAX), dropped: Math.max(0, all.length - SAVED_MAX), merged: rest.length !== list.length };
  }

  /** 체크 기록 다듬기: 서명이 지금 순서와 같을 때만, 순서 수 안의 정수만 남긴다. 남은 것이 없으면 null(E19). */
  function cleanDone(task, d) {
    if (!task || !isObj(d) || d.sig !== stepsSig(task) || !Array.isArray(d.steps)) return null;
    const steps = [...new Set(d.steps.filter(i => Number.isInteger(i) && i >= 0 && i < task.steps.length))].sort((a, b) => a - b);
    return steps.length ? { sig: d.sig, steps } : null;
  }
  /** 적는 중인 칸 → 저장할 값(다듬은 글, 빈 칸은 뺀다). 저장 단추와 「저장하지 않은 것」 판단이 같은 값을 쓴다. */
  function labValues(task, draft) {
    const out = {};
    if (!task) return out;
    for (const f of task.fields) { const x = cleanValue(ownGet(draft, f.key)); if (x) out[f.key] = x; }
    return out;
  }
  function sameSteps(a, b) {
    const x = (a && a.steps) || [], y = (b && b.steps) || [];
    return x.length === y.length && x.every((v, i) => v === y[i]);
  }
  /** 이 일에 저장 목록에 없는 값이나 체크가 있는가. 있으면 불러오기가 덮기 전에 한 번 더 묻는다(C3).
   *  불러올 저장본과 같거나, 같은 값 · 같은 체크의 저장본이 목록에 있으면 잃을 것이 없다. */
  function labUnsaved(book, s, taskId, entry) {
    const t = labTask(book, taskId);
    if (!t || !s) return false;
    const values = labValues(t, ownGet(s.drafts, taskId));
    const done = ownGet(s.done, taskId) || null;
    if (!Object.keys(values).length && !done) return false;
    const same = x => !!x && x.task === taskId && sameValues(x.values, values) && sameSteps(x.done, done);
    return !same(entry) && !(Array.isArray(s.saved) ? s.saved : []).some(same);
  }
  /** 체크를 바꾼 뒤의 저장 목록: 지금 적은 값과 같은 저장본이 있으면 그 저장본의 체크도 지금과 같게 둔다(저장한 요청문마다 체크를 따로 기억한다, C4). */
  function syncSavedDone(book, s, taskId) {
    const list = Array.isArray(s.saved) ? s.saved : [];
    const t = labTask(book, taskId);
    if (!t) return list;
    const values = labValues(t, ownGet(s.drafts, taskId));
    const done = ownGet(s.done, taskId);
    return list.map(x => {
      if (x.task !== taskId || !sameValues(x.values, values)) return x;
      const y = { task: x.task, values: x.values, at: x.at };
      if (done) y.done = { sig: done.sig, steps: done.steps.slice() };
      return y;
    });
  }

  /** 저장 목록 한 줄에 보일 값: 그 일의 칸 순서대로 적은 값을 쉼표로 잇는다. 첫 칸이 같은 저장본(같은 가게의 상품 둘)도 줄에서 가려진다(Fable F2). */
  function savedText(task, values) {
    if (!task) return '';
    return task.fields.map(f => ownGet(values, f.key)).filter(v => typeof v === 'string' && v).join(', ');
  }
  /** 킷 탭 순서: 책 자료(kit.files)의 순서를 따른다. 처음 펴는 파일(작업실안내.md)이 첫 탭이다.
   *  책 자료에 없는 파일은 ZIP 순서 그대로 뒤에 둔다. 이름은 NFC로 견준다(Fable F3). */
  function kitOrder(bookFiles, files) {
    const names = (Array.isArray(bookFiles) ? bookFiles : []).map(f => String(f && f.name).normalize('NFC'));
    const rank = f => { const i = names.indexOf(String(f && f.name).normalize('NFC')); return i < 0 ? names.length : i; };
    return (Array.isArray(files) ? files : []).map((f, i) => ({ f, i, r: rank(f) })).sort((a, b) => a.r - b.r || a.i - b.i).map(x => x.f);
  }

  /** 주소의 #k=코드 를 읽는다. 다른 # 조각은 그대로 둔다. */
  function codeFromHash(hash) {
    const m = /(?:^#|&)k=([^&]*)/.exec(String(hash || ''));
    if (!m) return null;
    try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
  }

  /** 구역 주소: #lab 같은 구역, #sw-<id> 요청문 칸, #check-<목록> 점검표 탭(E12). 아니면 null. */
  function parseRoute(hash) {
    const m = /^#(?:(week|latest|lab|archive|kit|switches|check|mail)|sw-([a-z][a-z0-9-]*)|check-([a-z][a-z0-9-]*))$/.exec(String(hash || ''));
    if (!m) return null;
    return m[1] ? { section: m[1] } : m[2] ? { section: 'switches', sw: m[2] } : { section: 'check', list: m[3] };
  }

  function fmtBytes(n) {
    if (!(n > 0)) return '';
    return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`;
  }

  /** 요청문을 줄로 나눠, 한 줄 전체가 [이름]인 줄(요청문의 소제목)에만 head를 붙인다. 화면은 그 줄만 굵게 보이고 글은 그대로다.
   *  실습의 적은 값은 늘 「- 라벨: 값」 줄 안에 들어가 소제목 줄이 되지 않는다. */
  function promptParts(text) {
    return String(text == null ? '' : text).split('\n').map(line => ({ text: line, head: /^\[[^[\]\n]+\]$/.test(line) }));
  }

  const api = {
    normalizeCode, codeProblem, hashCode, checkCode, isMonday, validatePatchnotes, validateBook, validateKit, jsonForScript, pickWeeks, fill, countLabel,
    fmtDate, dateParts, weekTitle, stamp, filterWeeks, splitHits, validEmail, fromKey, buildBody, buildPayload, readChecks, codeFromHash, parseRoute, fmtBytes,
    cleanValue, clipRaw, stepsSig, localDay, labTask, buildLab, readLab, labJSON, saveLab, sameValues, LAB_MAX, SAVED_MAX, promptParts,
    cleanDone, labValues, labUnsaved, syncSavedDone, savedText, kitOrder, validateChannels, approvedChannels, httpsUrl, CHANNEL_STATUS,
  };
  if (typeof document === 'undefined') return api;

  /* ───────── 화면 ───────── */

  const T = C.T;
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** 요소 짓기. 글은 textContent로만. */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    return el;
  }

  const store = (() => {
    try { const k = '__synk_probe'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; } catch (e) { return null; }
  })();
  const getStored = k => { if (!store) return null; try { return store.getItem(k); } catch (e) { return null; } };
  const readJSON = id => { const el = document.getElementById(id); if (!el) return null; try { return JSON.parse(el.textContent); } catch (e) { return null; } };
  const RAW = readJSON('book-data') || {};
  const B = {
    groups: RAW.groups || [], switches: RAW.switches || [], checklists: RAW.checklists || [],
    kit: RAW.kit || { howto: [], files: [] }, lab: RAW.lab && RAW.lab.tasks && RAW.lab.tasks.length ? RAW.lab : null,
  };
  const FALLBACK = readJSON('pn-fallback');
  const ASSETS = readJSON('asset-info') || {};

  /* 복사: 클립보드 → 숨은 글 상자 → 안 되면 글을 골라 두고 길게 눌러 달라고 한다. */
  async function copyText(text) {
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch (e) { /* 다음 길 */ }
    const ta = h('textarea', { 'aria-hidden': 'true', tabindex: '-1', readonly: true, class: 'mn-offscreen' });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }
  function selectAll(el) {
    const r = document.createRange(); r.selectNodeContents(el);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }
  function copyButton(getText, target, label) {
    const b = h('button', { type: 'button', class: 'mn-copy', 'aria-label': label ? `${label} ${T.copy}` : T.copy },
      h('span', { class: 'mn-copy-ic', 'aria-hidden': 'true' }), h('span', { class: 'mn-copy-t', text: T.copy }));
    let timer = 0;
    b.addEventListener('click', async () => {
      const ok = await copyText(getText());
      const t = $('.mn-copy-t', b);
      clearTimeout(timer);
      if (ok) { b.dataset.state = 'done'; t.textContent = T.copied; }
      else { b.dataset.state = 'fail'; t.textContent = T.copyFail; if (target) selectAll(target); }
      live(ok ? T.copied : T.copyFail);
      timer = setTimeout(() => { b.dataset.state = ''; t.textContent = T.copy; }, ok ? 1600 : 3200);
    });
    return b;
  }
  function live(msg) { const el = $('#mn-live'); if (el) { el.textContent = ''; setTimeout(() => { el.textContent = msg; }, 30); } }

  const lightLabel = light => (C.LIGHTS[light] || {}).label || '';
  const lightClass = (base, light) => base + (light === 'change' ? ' is-change' : '');
  // 요청문 상자에 글을 넣는다. 소제목 줄([이름])만 굵은 칸이고 나머지는 글자 그대로라, textContent와 복사한 글은 요청문과 같다.
  function fillPrompt(pre, text) {
    const parts = promptParts(text);
    const kids = [];
    parts.forEach((p, i) => {
      if (p.head) kids.push(h('span', { class: 'mn-ph', text: p.text }));
      else if (p.text) kids.push(document.createTextNode(p.text));
      if (i < parts.length - 1) kids.push(document.createTextNode('\n'));
    });
    pre.replaceChildren(...kids);
  }
  function promptBox(text, label) {
    const pre = h('pre', { class: 'mn-prompt', tabindex: '0' });
    fillPrompt(pre, text);
    return h('div', { class: 'mn-promptbox' }, pre, h('div', { class: 'mn-promptbar' }, copyButton(() => text, pre, label)));
  }

  /* ── 이번 주: 강의장 화면 ── */
  // 0 = 한눈에, 1 = 판결, 2 = 헛돈 경보, 3 = 레시피
  const SLIDES = 3;
  /** 기간이 끝난 독자의 맨 위 주는 이번 주가 아니라 기간 안의 마지막 주다. 이름표와 메뉴도 그렇게 부른다. */
  const isEnded = state => !!state.grant && !P.isActive(state.grant);
  const recipeName = state => (isEnded(state) ? T.endedRecipe : T.recipe);
  function nameWeek(state) {
    for (const el of [$('#week-title'), ...$$('a[href="#week"]')]) {
      if (!el) continue;
      if (!el.dataset.base) el.dataset.base = el.textContent;
      el.textContent = isEnded(state) ? T.endedWeekNav : el.dataset.base;
    }
  }
  function renderSlides(state) {
    const root = $('#slides');
    const w = state.weeks[0];
    const i = Math.max(0, Math.min(SLIDES, state.slide || 0));
    state.slide = i;
    if (!w) { root.replaceChildren(h('div', {}, h('p', { class: 's-t', text: T.empty }))); return; }
    // 긴 제목은 글자를 줄여 강의장 화면 안에 다 보이게 한다(영어는 글자 폭이 좁아 잣대가 다르다)
    const title = text => h('p', { class: text.length > (C.LANG === 'en' ? 44 : 28) ? 's-t is-long' : 's-t', text });
    const k = (left, right, leftClass) => h('p', { class: 's-k' }, h('span', { class: leftClass || null, text: left }), h('span', { class: 'mono', text: right }));
    const pos = `${i} / ${SLIDES}`;
    let slide;
    if (i === 0) {
      const row = (n, label, text, cls) => h('li', {}, h('button', { type: 'button', 'data-to': n }, h('b', { class: cls || null, text: label }), h('span', { text })));
      slide = h('div', { class: 's-cover' },
        k(T.screenTag, stamp(w.revised ? w.revised.date : w.published)),
        h('p', { class: 's-t', text: weekTitle(w.week) }),
        h('ol', { class: 's-l' },
          row(1, lightLabel(w.verdict.light), w.verdict.headline, w.verdict.light === 'change' ? 'is-change' : ''),
          row(2, T.waste, w.waste.name),
          row(3, recipeName(state), w.recipe.title)));
    } else if (i === 1) {
      slide = h('div', {}, k(lightLabel(w.verdict.light), pos, w.verdict.light === 'change' ? 'is-change' : ''), title(w.verdict.headline), h('p', { class: 's-d', text: w.verdict.body }));
    } else if (i === 2) {
      slide = h('div', {}, k(T.waste, pos), title(w.waste.name), h('p', { class: 's-d', text: `${T.wasteInstead} · ${w.waste.instead}` }));
    } else {
      slide = h('div', {}, k(recipeName(state), pos), title(w.recipe.title), h('p', { class: 's-d', text: `${T.recipeWhen} · ${w.recipe.when}` }));
    }
    root.replaceChildren(slide);
    $('#slide-pos').textContent = i === 0 ? T.slideAll : pos;
    const [prev, next] = $$('#slide-ctl button');
    prev.disabled = i === 0; next.disabled = i === SLIDES;
  }
  function goSlide(state, i) { state.slide = Math.max(0, Math.min(SLIDES, i)); renderSlides(state); }

  /* ── 이번 주: 아래 흰 칸(판결 · 헛돈 경보 · 레시피) ── */
  function renderWeek(state) {
    const root = $('#week-body');
    root.replaceChildren();
    nameWeek(state);
    const w = state.weeks[0];
    if (state.note) root.append(h('p', { class: 'mn-note mn-opennote', role: 'status', text: state.note }));
    if (isEnded(state)) root.append(endedBox(state.grant));
    if (!w) { root.append(h('p', { class: 'mn-note', text: T.empty })); return; }
    const meta = h('p', { class: 'mn-meta' },
      h('span', { class: 'num', text: fill(T.updated, { date: fmtDate(w.revised ? w.revised.date : w.published) }) }),
      h('span', { class: 'num', text: countLabel(state.weeks, state.season) }));
    const verdict = h('div', { class: 'mn-wk mn-grid' },
      h('div', {}, h('p', { class: lightClass('mn-lbl', w.verdict.light), text: lightLabel(w.verdict.light) }), meta),
      h('div', {}, h('h3', { class: 'mn-verdict-h', text: w.verdict.headline }), h('p', { class: 'mn-verdict-b', text: w.verdict.body }),
        w.revised ? h('p', { class: 'mn-revised' }, h('span', { class: 'num', text: fill(T.revised, { date: fmtDate(w.revised.date) }) }), w.revised.note) : null));
    const waste = h('div', { class: 'mn-wk mn-grid mn-waste' },
      h('p', { class: 'mn-lbl', text: T.waste }),
      h('div', {}, h('h3', { text: w.waste.name }),
        h('dl', { class: 'mn-dl' }, h('dt', { text: T.wasteWhy }), h('dd', { text: w.waste.why }), h('dt', { text: T.wasteInstead }), h('dd', { text: w.waste.instead }))));
    const recipe = h('div', { class: 'mn-wk mn-grid mn-recipe' },
      h('p', { class: 'mn-lbl', text: recipeName(state) }),
      h('div', {}, h('h3', { text: w.recipe.title }),
        h('p', { class: 'mn-when' }, h('span', { class: 'mn-when-k', text: T.recipeWhen }), w.recipe.when),
        promptBox(w.recipe.prompt, w.recipe.title)));
    root.append(verdict, waste, recipe);
    if (state.stale) root.prepend(h('p', { class: 'mn-note mn-stale', role: 'status', text: T.stale }));
  }

  /* ── 최신판 받기(개인 코드, 2026-12-19 설계_개인코드.md 3-6) ── */
  // 끝나는 날이 올해가 아니면 해를 붙인다(52주 독자는 달과 날만으로 헷갈린다)
  const endDay = g => {
    const day = P.kstDay(g.updatesUntil), year = day.slice(0, 4), text = fmtDate(day);
    return year === P.kstDay(Date.now()).slice(0, 4) ? text : C.LANG === 'en' ? `${text}, ${year}` : `${year}년 ${text}`;
  };
  function endedBox(g) {
    return h('div', { class: 'mn-ended', role: 'note' },
      h('h3', { text: fill(T.endedTitle, { end: endDay(g) }) }), h('p', { text: T.endedBody }), h('p', { text: T.endedRenew }));
  }
  const inApp = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent);
  const whyText = why => (why === 'invalid' ? T.codeWrong : why === 'busy' ? T.codeTooMany : why === 'revoked' ? T.revoked : T.codeServer);

  function renderLatest(state) {
    const root = $('#latest-body');
    if (!root) return;
    // 구역 설명: 기간이 끝난 독자에게는 새 판을 받는다고 하지 않는다
    const sub = $('#latest .mn-sub');
    if (sub.dataset.base === undefined) sub.dataset.base = sub.textContent;
    sub.textContent = state.grant && !P.isActive(state.grant) ? T.endedSub : sub.dataset.base;
    // 작업 폴더를 두 곳에서 받을 수 있을 때 같은 파일이라고 알린다(CB2). 말과 판이 다르면 크기가 다르므로 보이지 않는다
    const own = state.grant && state.grant.lang === C.LANG && state.grant.current && state.grant.current.files.kit;
    $('#kit-same').hidden = !(own && own.size === ASSETS.zipBytes);
    root.replaceChildren(...(state.grant ? grantView(state, state.grant) : sharedView(state)));
  }
  function grantView(state, g) {
    const left = P.daysLeft(g.updatesUntil);
    const ended = !P.isActive(g);
    const msg = h('p', { class: 'mn-getmsg', role: 'status' });
    const get = (kind, label) => {
      const f = g.current && g.current.files[kind];
      if (!f) return null;
      const t = h('span', { class: 'mn-get-t', text: label });
      const b = h('button', { type: 'button', class: 'mn-get', 'data-kind': kind }, t, h('span', { class: 'mn-get-n num', text: fmtBytes(f.size) }));
      b.addEventListener('click', async () => {
        if (b.disabled) return;
        b.disabled = true; t.textContent = T.getting; msg.textContent = '';
        const r = await P.link(g.session, kind);
        b.disabled = false; t.textContent = label;
        if (r.why === 'revoked') { dropGrant(); return; }
        if (r.why === 'session') { askAgain(state); $('#personal').focus(); return; }
        msg.textContent = r.url ? T.started : r.why === 'notReady' ? T.notReady : r.why === 'busy' ? T.codeTooMany : T.getFail;
        msg.dataset.state = r.url ? '' : 'fail';
        // 첨부로 오는 주소라 이 쪽은 그대로 남는다
        if (r.url) { const a = h('a', { href: r.url, rel: 'noreferrer', hidden: true }); document.body.append(a); a.click(); a.remove(); }
      });
      return b;
    };
    const forget = h('button', { type: 'button', class: 'mn-textbtn mn-forget', text: T.forget });
    let armed = 0;
    forget.addEventListener('click', () => {
      if (!armed) {
        forget.textContent = T.forgetConfirm; forget.dataset.armed = '1'; live(T.forgetConfirm);
        armed = setTimeout(() => { armed = 0; forget.textContent = T.forget; delete forget.dataset.armed; }, 5000);
        return;
      }
      clearTimeout(armed);
      // 공용 PC에서 쓰고 떠나는 사람을 위한 단추다. 책 코드로 연 기록도 함께 지워 첫 화면으로 돌아간다
      forgetAll(); leave('forgotten');
    });
    const releases = g.releases.filter(r => r.changes.length);
    return [
      h('p', { class: 'mn-period num', text: ended ? fill(T.endedTitle, { end: endDay(g) }) : left > 1 ? fill(T.period, { end: endDay(g), n: left }) : left === 1 ? fill(T.periodOne, { end: endDay(g) }) : T.periodLast }),
      state.again ? h('div', { class: 'mn-renew is-again' }, h('p', { class: 'mn-lead', role: 'status', text: T.personalAgain }), ...personalForm(state)) : null,
      state.offline ? h('p', { class: 'mn-hint mn-offline', text: T.offline }) : null,
      g.current
        ? h('div', { class: 'mn-edition' },
          h('h3', { text: fill(T.edition, { v: g.current.version, date: fmtDate(g.current.releasedOn) }) }),
          h('div', { class: 'mn-getrow' }, get('pdf', T.getPdf), get('kit', T.getKit)), msg,
          inApp ? h('p', { class: 'mn-hint', text: T.inapp }) : null)
        : h('p', { class: 'mn-note', text: T.notReady }),
      releases.length ? h('div', { class: 'mn-changes' }, h('h3', { class: 'mn-labk', text: T.changesTitle }),
        h('ol', {}, releases.map(r => h('li', {}, h('p', { class: 'mn-changes-v num', text: fill(T.changesEdition, { v: r.version, date: fmtDate(r.releasedOn) }) }),
          h('ul', {}, r.changes.map(c => h('li', { text: c }))))))) : null,
      // 기간을 다시 산 독자: 새 코드가 맞을 때만 바꾼다(지금 코드를 먼저 지우지 않게)
      ended && !state.again ? h('div', { class: 'mn-renew' }, h('p', { class: 'mn-lead', text: T.renewLead }), ...personalForm(state)) : null,
      h('p', { class: 'mn-latestfoot' }, forget),
    ].filter(Boolean);
  }
  /** 개인 코드를 넣는 칸과 오류 줄. 책 코드로 연 독자와 기간이 끝난 독자가 함께 쓴다. */
  function personalForm(state) {
    const err = h('p', { class: 'mn-err', id: 'personal-err', role: 'alert', text: state.revoked ? T.revoked : '' });
    const input = h('input', { id: 'personal', type: 'text', inputmode: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', maxlength: '40', placeholder: 'SYNK-XXXX-XXXX', 'aria-describedby': 'personal-err' });
    const btn = h('button', { type: 'submit', class: 'arr', text: T.personalGo });
    const form = h('form', { class: 'mn-code', novalidate: true },
      h('label', { for: 'personal', class: 'mn-plabel', text: T.personalLabel }), h('div', { class: 'mn-coderow' }, input, btn));
    input.addEventListener('input', () => { err.textContent = ''; });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (btn.disabled) return;
      const v = normalizeCode(input.value);
      const p = codeProblem(v);
      if (p) { err.textContent = p.kind === 'char' ? fill(T.codeBadChar, { ch: p.ch }) : fill(T.codeShort, { n: p.n }); input.focus(); return; }
      if (!P.looksPersonal(v)) { err.textContent = (await checkCode(v).catch(() => null)) ? T.personalSameAsBook : T.codeWrong; input.focus(); return; }
      btn.disabled = true; btn.textContent = T.opening; btn.classList.remove('arr');
      const r = await P.open({ code: v });
      btn.disabled = false; btn.textContent = T.personalGo; btn.classList.add('arr');
      if (!r.grant) { err.textContent = whyText(r.why); input.focus(); return; }
      // 끝난 코드를 다시 넣으면 화면이 그대로라 까닭을 알 수 없다. 지금 열린 것을 두고 한 줄로 알린다
      if (state.grant && !state.again && !P.isActive(r.grant)) { err.textContent = T.personalEnded; input.focus(); return; }
      const kept = rememberGrant(r.grant);
      if (kept && moveLang(r.grant)) return;
      state.revoked = false; state.note = kept ? '' : T.noStore;
      setGrant(r.grant);
      const el = $('#latest-title'); el.tabIndex = -1; el.focus({ preventScroll: true });
    });
    return [form, err];
  }
  function sharedView(state) {
    return [h('p', { class: 'mn-lead', text: T.sharedLead }), ...personalForm(state), h('p', { class: 'mn-hint', text: T.personalHelp })];
  }

  /* 저장과 되돌림. 개인 코드 원문은 남기지 않는다(열람 표와 마지막으로 받은 기간만). */
  let page = null;   // 열린 쪽의 상태와 다시 그리기
  const savedGrant = () => P.readGrant(getStored(C.STORE.personal));
  function rememberGrant(g) {
    if (!store) return false;
    try { store.setItem(C.STORE.personal, P.grantJSON(g, localDay())); return true; } catch (e) { return false; }
  }
  function forgetAll() { if (store) for (const k of [C.STORE.personal, C.STORE.reader]) try { store.removeItem(k); } catch (e) { /* 다음 열쇠로 */ } }
  /** 첫 화면으로 돌아가며 한 줄을 남긴다(이 탭에서 한 번만 보인다). */
  function leave(why) {
    try { sessionStorage.setItem('synk.ai-manual.note', why); } catch (e) { /* 안내 없이 돌아간다 */ }
    location.replace(location.pathname + location.search);
  }
  function takeNote() {
    try { const v = sessionStorage.getItem('synk.ai-manual.note'); sessionStorage.removeItem('synk.ai-manual.note'); return v === 'revoked' ? T.revoked : v === 'forgotten' ? T.forgotten : ''; } catch (e) { return ''; }
  }
  /** 서버가 거둔 코드라고 답했을 때만 부른다. 책 코드로 연 기록이 있으면 그 상태로 남고, 없으면 첫 화면으로 간다. */
  function dropGrant() {
    if (store) try { store.removeItem(C.STORE.personal); } catch (e) { /* 아래에서 화면만 바꾼다 */ }
    if (!savedHash()) { leave('revoked'); return; }
    page.state.revoked = true;
    setGrant(null);
  }
  /** 저장된 열람 확인 값이 더는 통하지 않는다. 열어 둔 것은 그대로 두고 코드를 다시 넣는 칸을 보인다(CA5). */
  function askAgain(state) { state.again = true; state.offline = false; renderLatest(state); }
  function setGrant(g) {
    if (!page) return;
    page.state.grant = g; page.state.offline = false; page.state.again = false;
    page.repaint();
  }
  /** 다른 언어 판의 코드를 처음 넣었으면 그 언어 쪽으로 간다(저장했을 때만, 가서 다시 묻지 않게). */
  function moveLang(g) {
    if (g.lang === langOf()) return false;
    location.replace(g.lang === 'en' ? 'en/' : '../?lang=ko');
    return true;
  }
  /** 저장된 기간으로 먼저 열고 뒤에서 서버에 다시 묻는다. 닿지 못하면 마지막으로 받은 기간 그대로 둔다. */
  async function refreshGrant() {
    const before = page.state.grant;
    const r = await P.open({ session: before.session });
    if (page.state.grant !== before) return;   // 그 사이 다른 코드를 넣었다
    if (r.why === 'revoked') { dropGrant(); return; }
    if (r.why === 'session') { askAgain(page.state); return; }
    if (!r.grant) { page.state.offline = true; renderLatest(page.state); return; }
    rememberGrant(r.grant);
    const same = JSON.stringify(r.grant) === JSON.stringify(before) && P.isActive(r.grant) === page.active;
    if (!same) setGrant(r.grant);
  }

  /* ── 지난 주 ── */
  function hitsInto(el, text, q) {
    for (const part of splitHits(text, q)) el.append(part.hit ? h('b', { text: part.text }) : document.createTextNode(part.text));
    return el;
  }
  function weekDetail(w, q) {
    const box = h('div', { class: 'mn-detail' });
    box.append(hitsInto(h('p', { class: 'mn-detail-b' }), w.verdict.body, q));
    if (w.revised) box.append(h('p', { class: 'mn-revised' }, h('span', { class: 'num', text: fill(T.revised, { date: fmtDate(w.revised.date) }) }), hitsInto(h('span'), w.revised.note, q)));
    box.append(
      h('div', { class: 'mn-sub-wk mn-waste' }, h('p', { class: 'mn-lbl', text: T.waste }), hitsInto(h('h4'), w.waste.name, q),
        h('dl', { class: 'mn-dl' }, h('dt', { text: T.wasteWhy }), hitsInto(h('dd'), w.waste.why, q), h('dt', { text: T.wasteInstead }), hitsInto(h('dd'), w.waste.instead, q))),
      h('div', { class: 'mn-sub-wk mn-recipe' }, h('p', { class: 'mn-lbl', text: T.recipe }), hitsInto(h('h4'), w.recipe.title, q),
        h('p', { class: 'mn-when' }, h('span', { class: 'mn-when-k', text: T.recipeWhen }), hitsInto(h('span'), w.recipe.when, q)),
        promptBox(w.recipe.prompt, w.recipe.title)));
    return box;
  }
  function renderArchive(state) {
    const list = $('#archive-list');
    const q = $('#archive-q').value;
    const past = state.weeks.slice(1);
    const shown = filterWeeks(past, q);
    $('#archive-count').textContent = fill(T.weeksCount, { n: shown.length });
    list.replaceChildren();
    if (state.grant && !P.isActive(state.grant)) list.append(h('li', { class: 'mn-note mn-endedline', text: fill(T.endedWeeks, { end: endDay(state.grant) }) }));
    if (!past.length) { list.append(h('li', { class: 'mn-note', text: T.empty })); return; }
    if (!shown.length) { list.append(h('li', { class: 'mn-note', text: T.noMatch })); return; }
    for (const w of shown) {
      const [mo, da] = dateParts(w.week);
      const id = `wk-${w.week}`;
      const open = state.open.has(w.week);
      const btn = h('button', { type: 'button', class: 'mn-row-btn', 'aria-expanded': String(open), 'aria-controls': id },
        h('span', { class: lightClass('mn-row-light', w.verdict.light), text: lightLabel(w.verdict.light) }),
        hitsInto(h('span', { class: 'mn-row-h' }), w.verdict.headline, q),
        h('span', { class: 'mn-row-tog', 'aria-hidden': 'true' }));
      btn.addEventListener('click', () => { if (state.open.has(w.week)) state.open.delete(w.week); else state.open.add(w.week); renderArchive(state); $(`[aria-controls="${id}"]`).focus(); });
      const li = h('li', { class: 'mn-row' + (open ? ' is-open' : '') },
        h('time', { class: 'mn-row-date num', datetime: w.week }, h('span', { text: mo }), h('span', { text: da })),
        h('div', { class: 'mn-row-main' }, btn, open ? Object.assign(weekDetail(w, q), { id }) : h('div', { id, hidden: true })));
      list.append(li);
    }
  }

  /* ── 젤리 탭(AI 강의 쪽 솔리오 단락과 같은 판). 좁은 화면의 두 줄 격자(.mn-tabs2)에서는 위아래로도 옮긴다(설계 E15). ── */
  function jellyTabs(bar, tabs, onPick) {
    const jelly = h('span', { class: 'jelly', 'aria-hidden': 'true' });
    bar.prepend(jelly);
    bar.classList.add('on');
    let at = null;
    const place = (b, move) => {
      const to = { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight };
      if (!to.w) return;   // 아직 그려지지 않은 자리
      if (move && at && !still && jelly.animate && (at.x !== to.x || at.y !== to.y || at.w !== to.w)) {
        const r = to.x > at.x || (to.x === at.x && to.y > at.y), L = (a, c, t) => a + (c - a) * t;
        const l = r ? L(at.x, to.x, 0.22) : L(at.x, to.x, 0.78), rr = r ? L(at.x + at.w, to.x + to.w, 0.78) : L(at.x + at.w, to.x + to.w, 0.22);
        const ym = L(at.y, to.y, 0.5), hm = L(at.h, to.h, 0.5);
        jelly.animate([
          { transform: `translate(${at.x}px,${at.y}px) scaleY(1)`, width: at.w + 'px', height: at.h + 'px' },
          { transform: `translate(${l}px,${ym}px) scaleY(.88)`, width: Math.max(rr - l, 1) + 'px', height: hm + 'px', offset: 0.45 },
          { transform: `translate(${to.x}px,${to.y}px) scaleY(1.05)`, width: to.w + 'px', height: to.h + 'px', offset: 0.78 },
          { transform: `translate(${to.x}px,${to.y}px) scaleY(1)`, width: to.w + 'px', height: to.h + 'px' }], { duration: 480, easing: 'cubic-bezier(.3,.7,.25,1)' });
      }
      jelly.style.transform = `translate(${to.x}px,${to.y}px)`; jelly.style.width = to.w + 'px'; jelly.style.height = to.h + 'px'; at = to;
    };
    const pick = (b, focus, quiet) => {
      tabs.forEach(t => { const on = t === b; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
      place(b, true); onPick(b);
      if (focus) b.focus({ preventScroll: !!quiet });
      if (!quiet) b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: still ? 'auto' : 'smooth' });
    };
    tabs.forEach((b, i) => {
      b.addEventListener('click', () => pick(b));
      b.addEventListener('keydown', e => {
        if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); pick(tabs[e.key === 'Home' ? 0 : tabs.length - 1], true); return; }
        const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (k) { e.preventDefault(); pick(tabs[(i + k + tabs.length) % tabs.length], true); }
      });
    });
    const edge = () => { bar.classList.toggle('more-l', bar.scrollLeft > 2); bar.classList.toggle('more-r', bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 2); };
    const again = () => { const cur = tabs.find(t => t.getAttribute('aria-selected') === 'true'); if (cur) place(cur, false); edge(); };
    bar.addEventListener('scroll', edge, { passive: true });
    requestAnimationFrame(again);
    addEventListener('resize', again);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(again);
    return { pick };
  }

  /* ── 스타터 킷 ── */
  async function renderKit() {
    const root = $('#kit-body');
    const zip = $('#kit-zip');
    if (ASSETS.zipBytes) $('#kit-size').textContent = fmtBytes(ASSETS.zipBytes);
    zip.setAttribute('href', ASSETS.zip || C.KIT.file);
    zip.setAttribute('download', C.KIT.downloadName);
    $('#kit-howto').replaceChildren(...(B.kit.howto || []).map(line => h('li', { text: line })));
    root.replaceChildren(h('p', { class: 'mn-note', role: 'status', text: T.kitLoading }));
    let kit = null;
    try {
      const r = await fetch(ASSETS.kit || 'data/kit.json', { cache: 'no-cache' });
      if (r.ok) kit = await r.json();
    } catch (e) { kit = null; }
    if (!kit || !Array.isArray(kit.files) || !kit.files.length) { root.replaceChildren(h('p', { class: 'mn-note', role: 'status', text: T.kitFail })); return; }
    const files = kitOrder(B.kit.files, kit.files);   // 처음 펴는 파일이 첫 탭(Fable F3)
    const roleOf = name => ((B.kit.files || []).find(f => String(f.name).normalize('NFC') === String(name).normalize('NFC')) || {}).role || '';
    const bar = h('div', { class: 'tour-tabs mn-tabs', role: 'tablist', 'aria-label': T.kitTabs });
    const tabs = files.map((f, i) => h('button', { type: 'button', role: 'tab', id: `kt-${i}`, 'aria-selected': String(i === 0), 'aria-controls': 'kit-panel', tabindex: i === 0 ? '0' : '-1', class: 'num' }, f.name));
    bar.append(...tabs);
    const role = h('p', { class: 'mn-filerole', id: 'kit-role' });
    const pre = h('pre', { class: 'mn-file', tabindex: '0' });
    const panel = h('div', { id: 'kit-panel', role: 'tabpanel', 'aria-labelledby': 'kt-0', 'aria-describedby': 'kit-role', class: 'mn-filepanel' }, role, pre);
    let cur = files[0];
    const show = b => { const i = tabs.indexOf(b); cur = files[i]; pre.textContent = cur.text; role.textContent = roleOf(cur.name); panel.setAttribute('aria-labelledby', b.id); };
    const head = h('div', { class: 'mn-filehead' }, bar, copyButton(() => cur.text, pre, null));
    root.replaceChildren(h('div', { class: 'mn-filebox' }, head, panel));
    show(tabs[0]);
    jellyTabs(bar, tabs, show);
  }

  /* ── 바로 쓰는 요청문 열두 개(옛 지휘 스위치) ── */
  function renderSwitches() {
    const root = $('#switches-body');
    root.replaceChildren();
    for (const g of B.groups) {
      const items = B.switches.filter(s => s.group === g.id);
      if (!items.length) continue;
      root.append(h('h3', { class: 'mn-group' }, h('span', { text: g.name }), h('span', { class: 'mn-from', text: g.from })));
      root.append(h('ul', { class: 'mn-switches' }, ...items.map(s => h('li', { class: 'mn-switch', id: `sw-${s.id}` },
        h('h4', { tabindex: '-1', text: s.name }),
        h('p', { class: 'mn-when' }, h('span', { class: 'mn-when-k', text: T.switchWhen }), s.when),
        h('p', { class: 'mn-when' }, h('span', { class: 'mn-when-k', text: T.switchReady }), s.ready),
        promptBox(s.prompt, s.name),
        h('p', { class: 'mn-when mn-guard' }, h('span', { class: 'mn-when-k', text: T.switchGuard }), s.guard)))));
    }
  }

  /* ── 작업 전후 점검표 넷(탭). 저장은 한 열쇠에 네 목록의 고른 id를 납작하게(설계 E3). ── */
  function renderChecklist() {
    const lists = B.checklists;
    const root = $('#check-body');
    if (!lists.length) { root.replaceChildren(); return null; }
    const all = lists.flatMap(c => c.items);
    let done = readChecks(getStored(C.STORE.checklist), all);
    // 여러 탭(C2): 바꿀 때마다 저장소의 최신 체크를 받아 그 위에 이번 바꿈(한 항목, 또는 한 목록 다시 하기)만 얹어 쓴다.
    // 쓰기가 실패한 동안에는 이 탭의 체크가 정본이라 저장소의 옛 값을 받지 않는다(실습 칸과 같은 까닭, Fable F5)
    let broken = false;
    const change = fn => {
      if (store && !broken) done = readChecks(getStored(C.STORE.checklist), all);
      fn(done);
      if (store) try { store.setItem(C.STORE.checklist, JSON.stringify([...done])); broken = false; } catch (e) { if (!broken) live(T.labSaveFail); broken = true; }
      paint();
    };
    const bar = h('div', { class: 'tour-tabs mn-tabs mn-tabs2', role: 'tablist', 'aria-label': T.checkTabs });
    const tabs = lists.map((c, i) => h('button', { type: 'button', role: 'tab', id: `cl-${c.id}`, 'aria-selected': String(i === 0), 'aria-controls': 'check-panel', tabindex: i === 0 ? '0' : '-1' }, c.name));
    bar.append(...tabs);
    const from = h('p', { class: 'mn-cap mn-checkfrom' });
    const list = h('ul', { class: 'mn-checks' });
    const status = h('p', { class: 'mn-remain', role: 'status' });
    const reset = h('button', { type: 'button', class: 'mn-textbtn', text: T.reset });
    const panel = h('div', { id: 'check-panel', role: 'tabpanel', 'aria-labelledby': tabs[0].id }, from, list, h('div', { class: 'mn-checkfoot' }, status, reset));
    let cur = lists[0];
    const paint = () => {
      const n = cur.items.filter(it => !done.has(it.id)).length;
      status.replaceChildren(n ? h('span', { class: 'num', text: fill(T.remaining, { n }) }) : h('span', { text: fill(T.allDone, { name: cur.name }) }));
      // 체크 칸도 저장 값과 맞춘다(다른 탭이 바꾼 것까지). 칸을 새로 짓지 않아 초점이 그대로다
      $$('li', list).forEach(li => { const on = done.has(li.dataset.id); li.classList.toggle('is-done', on); const b = $('input', li); if (b) b.checked = on; });
    };
    const show = b => {
      cur = lists[tabs.indexOf(b)];
      panel.setAttribute('aria-labelledby', b.id);
      from.textContent = cur.from;
      list.replaceChildren(...cur.items.map(it => {
        const id = `ck-${it.id}`;
        const box = h('input', { type: 'checkbox', id });
        box.checked = done.has(it.id);
        box.addEventListener('change', () => change(d => { if (box.checked) d.add(it.id); else d.delete(it.id); }));
        return h('li', { 'data-id': it.id }, box, h('label', { for: id, text: it.text }));
      }));
      paint();
    };
    // 이 목록 다시 하기: 고른 목록의 id만 뺀다. 다른 목록의 체크는 남는다.
    reset.addEventListener('click', () => { change(d => { for (const it of cur.items) d.delete(it.id); }); const f = $('input', list); if (f) f.focus(); });
    // 다른 탭이 체크를 바꾸면 이 탭도 그 값으로 맞춘다(C2). 열쇠가 null이면 저장소를 통째로 비운 것이다
    addEventListener('storage', e => {
      if (!store || broken || e.storageArea !== store || (e.key !== C.STORE.checklist && e.key !== null)) return;
      done = readChecks(getStored(C.STORE.checklist), all);
      paint();
    });
    root.replaceChildren(bar, panel);
    show(tabs[0]);
    const jt = jellyTabs(bar, tabs, show);
    return { pick: (id, focus) => { const b = tabs.find(t => t.id === `cl-${id}`); if (b) jt.pick(b, focus, true); return !!b; } };
  }

  /* ── 내 일에 바로 써 보기(실습 칸, 설계 「화면」 · 「실습 저장」) ── */
  function renderLab(go) {
    const lab = B.lab;
    const root = $('#lab-body');
    if (!lab || !root) return;
    const KEY = C.STORE.lab;
    const read = () => readLab(getStored(KEY), B);
    let st = read();
    // 저장 결과는 저장 단추 바로 아래 한 줄로도 보인다(Fable F1). 화면 읽기 프로그램에는 같은 글이 알림(#mn-live)으로 간다.
    // 다음에 무엇이든 바꾸면(적기 · 체크 · 일 고르기 · 불러오기 · 지우기) 그 줄을 걷는다. 붉은 글은 쓰지 않는다(설계 「화면」)
    const msg = h('p', { class: 'mn-labmsg', hidden: true });
    // 쓰기가 막힌 채 저장본을 지웠을 때의 안내는 목록 안, 지운 그 줄 자리에 보인다(Fable r3 · r4). 목록이 비면 초점을 이 줄로 옮긴다
    const delMsg = h('li', { class: 'mn-labmsg mn-labdelmsg', hidden: true, tabindex: '-1' });
    const say = (text, bad, at = msg) => { at.textContent = text; at.hidden = false; if (bad) at.dataset.state = 'fail'; else delete at.dataset.state; };
    const hush = () => { for (const p of [msg, delMsg]) if (!p.hidden) { p.hidden = true; p.textContent = ''; delete p.dataset.state; } };
    // 쓰기가 실패하면(저장 공간이 찼거나 막힘) 그동안은 이 탭의 값이 정본이다. 저장소의 옛 값을 받아 적던 글을 지우지 않고,
    // 칸 아래와 맨 아래 안내를 「저장되지 않아요」로 바꾼다. 쓰기가 다시 되면 처음 안내로 돌아온다(Fable F5)
    let broken = false;
    const warn = h('p', { class: 'mn-labwarn', text: T.labNoStore, hidden: !!store });
    const foot = h('p', { class: 'mn-cap', text: store ? T.labLocal : T.labNoStore });
    const setBroken = b => {
      if (b === broken) return;
      broken = b; warn.hidden = !b; foot.textContent = b ? T.labNoStore : T.labLocal;
      if (b) live(T.labNoStore);
    };
    const write = () => { if (!store) return false; try { store.setItem(KEY, labJSON(st)); setBroken(false); return true; } catch (e) { setBroken(true); return false; } };
    // 여러 탭(E19 · C1): 바꿀 때마다 저장소의 최신 값(다른 탭이 적은 칸 · 체크 · 저장 목록)을 먼저 받고, 그 위에 이번 바꿈만 얹어 쓴다.
    // 다른 탭이 모두 지웠으면 지운 것을 되살리지 않는다. 고른 직무와 일(cur)은 이 탭의 것을 쓴다. 쓰기가 막힌 동안에는 받지 않는다(F5).
    const adopt = () => { if (!store || broken) return; const f = read(); st.drafts = f.drafts; st.done = f.done; st.saved = f.saved; };
    const commit = change => { adopt(); change(); hush(); return !store || write(); };
    // 두 번 누르기(불러오기가 저장하지 않은 것을 덮을 때 · 저장본 지우기, 5초): 한 번에 한 단추만 묻는다(GPT C3 · Fable F4)
    let arm = null;
    const disarm = () => {
      if (!arm) return;
      clearTimeout(arm.timer);
      arm.btn.textContent = arm.text; arm.btn.setAttribute('aria-label', arm.label); delete arm.btn.dataset.armed;
      arm = null;
    };
    const ask = (btn, confirm, note) => {
      disarm();
      arm = { btn, text: btn.textContent, label: btn.getAttribute('aria-label'), timer: setTimeout(disarm, 5000) };
      btn.textContent = confirm; btn.dataset.armed = '1';
      btn.setAttribute('aria-label', `${arm.label}, ${confirm}`);
      live(note);
    };
    const asking = btn => !!arm && arm.btn === btn;
    const taskOf = id => labTask(B, id);
    const roleName = id => (lab.roles.find(r => r.id === id) || {}).name || '';

    const bar = h('div', { class: 'tour-tabs mn-tabs mn-tabs2', role: 'tablist', 'aria-label': T.labRole });
    const rtabs = lab.roles.map(r => h('button', { type: 'button', role: 'tab', id: `lr-${r.id}`, 'aria-selected': String(r.id === st.role), 'aria-controls': 'lab-panel', tabindex: r.id === st.role ? '0' : '-1' }, r.name));
    bar.append(...rtabs);
    const tabFor = role => rtabs.find(b => b.id === `lr-${role}`);

    const taskList = h('div', { class: 'mn-labtasks' });
    const fieldList = h('div', { class: 'mn-labfields' });
    const pre = h('pre', { class: 'mn-prompt mn-labprompt', id: 'lab-prompt', tabindex: '0', 'aria-labelledby': 'lab-prompt-k' });
    const saveBtn = h('button', { type: 'button', class: 'mn-textbtn mn-labsave', text: T.labSave });
    const stepList = h('ul', { class: 'mn-checks mn-labsteps', 'aria-labelledby': 'lab-steps-k' });
    const stepStatus = h('p', { class: 'mn-remain', role: 'status' });
    const savedList = h('ul', { class: 'mn-labsaved', 'aria-labelledby': 'lab-saved-k' });
    const fullNote = h('p', { class: 'mn-cap mn-labfull', text: T.labFull, hidden: true });
    const wipe = h('button', { type: 'button', class: 'mn-textbtn mn-labwipe', text: T.labWipe });
    const panel = h('div', { id: 'lab-panel', role: 'tabpanel', 'aria-labelledby': `lr-${st.role}`, class: 'mn-labpanel' },
      h('fieldset', { class: 'mn-labset' }, h('legend', { class: 'mn-labk', text: T.labTask }), taskList),
      h('fieldset', { class: 'mn-labset' }, h('legend', { class: 'mn-labk', text: lab.frame.situation }), fieldList,
        h('p', { class: 'mn-cap mn-labnote', text: fill(T.labFieldsNote, { empty: lab.frame.empty }) }), warn),
      h('div', { class: 'mn-labblock' }, h('h3', { class: 'mn-labk', id: 'lab-prompt-k', text: T.labPrompt }),
        h('div', { class: 'mn-promptbox' }, pre, h('div', { class: 'mn-promptbar' }, copyButton(() => pre.textContent, pre, T.labPrompt), saveBtn), msg)),
      h('div', { class: 'mn-labblock' }, h('h3', { class: 'mn-labk', id: 'lab-steps-k', text: T.labSteps }), stepList, h('div', { class: 'mn-checkfoot' }, stepStatus)),
      h('div', { class: 'mn-labblock' }, h('h3', { class: 'mn-labk', id: 'lab-saved-k', text: T.labSavedTitle }), savedList, fullNote,
        h('div', { class: 'mn-labfoot' }, foot, wipe)));
    root.replaceChildren(bar, panel);

    const link = (href, text) => h('a', { class: 'mn-steplink arr', href, text, onclick: e => { e.preventDefault(); go(href, true); } });
    const paintTasks = () => {
      taskList.replaceChildren(...lab.tasks.filter(t => t.role === st.role).map(t => {
        const id = `lt-${t.id}`;
        const r = h('input', { type: 'radio', name: 'lab-task', id, value: t.id });
        r.checked = t.id === st.task;
        r.addEventListener('change', () => { if (r.checked) { commit(() => { st.task = t.id; }); paintTask(); } });
        return h('div', { class: 'mn-labtask' }, r, h('label', { for: id }, h('b', { text: t.name }), h('span', { text: t.gain })));
      }));
    };
    const paintPrompt = () => { fillPrompt(pre, buildLab(B, st.task, ownGet(st.drafts, st.task) || {})); };
    const paintFields = () => {
      const t = taskOf(st.task);
      const d = ownGet(st.drafts, t.id) || {};
      fieldList.replaceChildren(...t.fields.map(f => {
        const id = `lf-${f.key}`;
        // 칸은 코드 포인트 120자까지다(E23). 브라우저의 maxlength는 UTF-16 단위로 세어 이모지가 섞이면 120자 전에 막으므로(C6)
        // 넉넉한 상한만 두고 자르기는 아래에서 한다. 한글을 조합하는 동안에는 칸을 건드리지 않고 조합이 끝나면 자른다
        const inp = h('input', { type: 'text', id, maxlength: String(LAB_MAX * 2), autocomplete: 'off', enterkeyhint: 'next', placeholder: fill(T.labHint, { hint: f.hint }) });
        inp.value = ownGet(d, f.key) || '';
        inp.addEventListener('input', e => {
          const v = clipRaw(inp.value);
          if (v !== inp.value && !e.isComposing) inp.value = v;
          commit(() => {
            const cur = ownGet(st.drafts, t.id) || (st.drafts[t.id] = {});
            if (v.trim()) cur[f.key] = v; else delete cur[f.key];
            if (!Object.keys(cur).length) delete st.drafts[t.id];
          });
          syncFields(inp); paintPrompt();
        });
        inp.addEventListener('compositionend', () => { if (clipRaw(inp.value) !== inp.value) inp.dispatchEvent(new Event('input')); });
        return h('div', { class: 'mn-labfield' }, h('label', { for: id, text: f.label }), inp);
      }));
    };
    // 칸을 새로 짓지 않고 값만 저장 값과 맞춘다(다른 탭이 적은 것). 적고 있는 칸(skip)은 건드리지 않는다
    const syncFields = skip => {
      const d = ownGet(st.drafts, st.task) || {};
      for (const inp of $$('input', fieldList)) {
        if (inp === skip) continue;
        const v = ownGet(d, inp.id.slice(3)) || '';
        if (inp.value !== v) inp.value = v;
      }
    };
    const paintRemain = () => {
      const t = taskOf(st.task);
      const n = t.steps.length - ((ownGet(st.done, t.id) || {}).steps || []).length;
      stepStatus.replaceChildren(n ? h('span', { class: 'num', text: fill(T.remaining, { n }) }) : h('span', { text: T.labAllDone }));
    };
    const paintSteps = () => {
      const t = taskOf(st.task);
      const on = new Set((ownGet(st.done, t.id) || {}).steps || []);
      stepList.replaceChildren(...t.steps.map((s, i) => {
        const id = `ls-${i}`;
        const box = h('input', { type: 'checkbox', id });
        box.checked = on.has(i);
        const li = h('li', { class: on.has(i) ? 'is-done' : null }, box, h('div', { class: 'mn-labstep' }, h('label', { for: id, text: s.text }),
          s.see ? link(`#sw-${s.see}`, fill(T.labSeeSwitch, { name: (B.switches.find(x => x.id === s.see) || {}).name || '' })) : null,
          s.check ? link(`#check-${s.check}`, fill(T.labSeeCheck, { name: (B.checklists.find(x => x.id === s.check) || {}).name || '' })) : null));
        box.addEventListener('change', () => {
          commit(() => {
            const cur = new Set((ownGet(st.done, t.id) || {}).steps || []);
            if (box.checked) cur.add(i); else cur.delete(i);
            if (cur.size) st.done[t.id] = { sig: stepsSig(t), steps: [...cur].sort((a, b) => a - b) }; else delete st.done[t.id];
            st.saved = syncSavedDone(B, st, t.id);   // 지금 값과 같은 저장본의 체크도 같이(C4)
          });
          syncSteps();
        });
        return li;
      }));
      paintRemain();
    };
    // 체크 칸을 새로 짓지 않고 저장 값과 맞춘다(초점이 그대로다)
    const syncSteps = () => {
      const on = new Set((ownGet(st.done, st.task) || {}).steps || []);
      $$('input', stepList).forEach((x, i) => { x.checked = on.has(i); x.closest('li').classList.toggle('is-done', on.has(i)); });
      paintRemain();
    };
    const paintSaved = () => {
      disarm();   // 줄을 새로 그리면 묻던 단추도 새 단추가 된다
      fullNote.hidden = st.saved.length < SAVED_MAX;
      if (!st.saved.length) { savedList.replaceChildren(h('li', { class: 'mn-note', text: T.labEmptySaved })); return; }
      savedList.replaceChildren(...st.saved.map((e, i) => {
        const t = taskOf(e.task);
        // 줄에는 적은 값을 칸 순서대로 모두 잇는다. 같은 가게로 상품 둘을 저장해도 두 줄이 가려진다(Fable F2)
        const vals = savedText(t, e.values);
        const name = vals ? `${t.name}, ${vals}` : t.name;
        const load = h('button', { type: 'button', class: 'mn-textbtn', 'data-load': String(i), 'aria-label': `${name} ${T.labLoad}`, text: T.labLoad });
        const del = h('button', { type: 'button', class: 'mn-textbtn', 'data-del': String(i), 'aria-label': `${name} ${T.labDelete}`, text: T.labDelete });
        load.addEventListener('click', () => loadSaved(e, load));
        del.addEventListener('click', () => deleteSaved(e, i, del));
        return h('li', { class: 'mn-labsavedrow' },
          h('div', { class: 'mn-labsavedmain' }, h('b', { text: t.name }), vals ? h('span', { class: 'mn-labsavedval', text: vals }) : null),
          h('time', { class: 'mn-labsavedat num', datetime: e.at, text: fmtDate(e.at) }),
          h('div', { class: 'mn-labsavedact' }, load, del));
      }));
    };
    const paintTask = () => { paintFields(); paintPrompt(); paintSteps(); };
    const paintAll = () => { paintTasks(); paintTask(); paintSaved(); };

    const jt = jellyTabs(bar, rtabs, b => {
      const role = b.id.slice(3);
      const changed = role !== st.role;
      if (changed) commit(() => { st.role = role; st.task = (lab.tasks.find(t => t.role === role) || {}).id; });
      panel.setAttribute('aria-labelledby', b.id);
      paintAll();
      if (changed) live(fill(T.labRolePicked, { role: roleName(role), task: taskOf(st.task).name }));
    });
    // 불러오기(C3 · C4): 그 일에 저장 목록에 없는 값이나 체크가 있으면 덮기 전에 한 번 더 묻는다(모두 지우기와 같은 두 번 누르기, 5초).
    // 불러오면 그 저장본의 값과, 그 저장본이 따로 기억한 체크를 함께 되살린다. 체크 기억이 없는 저장본이면 순서는 빈 채로 시작한다.
    const loadSaved = (e, btn) => {
      const t = taskOf(e.task);
      adopt();
      const x = st.saved.find(y => y.task === e.task && sameValues(y.values, e.values)) || e;   // 다른 탭이 고친 최신 저장본
      if (!asking(btn) && labUnsaved(B, st, t.id, x)) { ask(btn, T.labLoadConfirm, fill(T.labLoadAsk, { name: t.name })); return; }
      disarm();
      commit(() => {
        st.role = t.role; st.task = t.id;
        if (Object.keys(x.values).length) st.drafts[t.id] = Object.assign({}, x.values); else delete st.drafts[t.id];
        if (x.done) st.done[t.id] = { sig: x.done.sig, steps: x.done.steps.slice() }; else delete st.done[t.id];
      });
      jt.pick(tabFor(t.role), false, true);   // 직무가 같아 일은 그대로 두고 다시 그린다
      pre.focus();
      live(fill(T.labLoaded, { name: t.name }));
    };
    // 저장본 지우기도 되돌릴 길이 없어 두 번 누른다(Fable F4). 한 번 누르면 「한 번 더 누르면 지워져요」로 바뀌고 5초 안에 다시 눌러야 지운다
    const deleteSaved = (e, i, btn) => {
      if (!asking(btn)) { ask(btn, T.labDeleteConfirm, T.labDeleteAsk); return; }
      disarm();
      // 같은 일 · 같은 값의 저장본은 목록에 하나뿐이다(saveLab이 합친다). 날짜까지 견주지 않아 다른 탭이 다시 저장한 것도 지운다
      const ok = commit(() => { st.saved = st.saved.filter(x => !(x.task === e.task && sameValues(x.values, e.values))); });
      paintSaved();
      // 쓰기가 막혀 지운 것을 저장하지 못했으면, 이 화면에서만 지웠고 새로 고치면 다시 보일 수 있다고 알리고(Fable r2 FA3) 지운 자리에도 보인다.
      // 목록 맨 아래에 두면 저장본이 많을 때 화면 밖이다(r4에서 재 봄: 여섯 가운데 첫 줄을 지우면 휴대폰 화면 아래로 나갔다)
      if (!ok) { say(T.labDeleteFail, true, delMsg); savedList.insertBefore(delMsg, savedList.children[i] || null); }
      live(ok ? T.labDeleted : T.labDeleteFail);
      const next = $$('button[data-load]', savedList);
      (next[Math.min(i, next.length - 1)] || (ok ? saveBtn : delMsg)).focus();
      if (!ok) delMsg.scrollIntoView({ block: 'nearest' });   // 줄 위쪽이 화면 위로 잘린 채 지웠을 때만 움직인다
    };
    saveBtn.addEventListener('click', () => {
      const t = taskOf(st.task);
      disarm();
      let r = null;
      const ok = commit(() => {
        r = saveLab(st.saved, { task: t.id, values: labValues(t, ownGet(st.drafts, t.id)), at: localDay(), done: ownGet(st.done, t.id) || null });
        st.saved = r.saved;
      });
      paintSaved();
      // 저장이 되지 않으면(막힌 브라우저 · 쓰기 실패) 목록의 줄은 이 화면에만 있다. 새로 고치면 사라진다고 단추 아래에 굵게 알린다
      const text = !store || !ok ? T.labNoStore : r.dropped ? T.labSavedDropped : T.labSaved;
      say(text, !store || !ok);
      live(text);
    });
    // 모두 지우기: 한 번 누르면 묻고, 5초 안에 다시 누르면 이 열쇠를 지운다(E10). 점검표와 열람 코드는 그대로.
    let armed = 0;
    wipe.addEventListener('click', () => {
      if (!armed) {
        wipe.textContent = T.labWipeConfirm; wipe.dataset.armed = '1';
        armed = setTimeout(() => { armed = 0; wipe.textContent = T.labWipe; delete wipe.dataset.armed; }, 5000);
        live(T.labWipeConfirm);
        return;
      }
      clearTimeout(armed); armed = 0; wipe.textContent = T.labWipe; delete wipe.dataset.armed;
      disarm(); hush();
      if (store) try { store.removeItem(KEY); } catch (e) { /* 아래에서 빈 상태로 그린다 */ }
      st = readLab(null, B);
      jt.pick(tabFor(st.role), false, true);
      live(T.labWiped);
    });
    // 다른 탭이 이 열쇠를 바꾸면(적기 · 체크 · 저장 · 모두 지우기) 이 탭의 칸 · 체크 · 저장 목록도 그 값으로 맞춘다(C1). 고른 직무와 일은 그대로 둔다.
    addEventListener('storage', e => {
      if (!store || e.storageArea !== store || (e.key !== KEY && e.key !== null)) return;
      const wiped = e.key === null || e.newValue === null;
      // 쓰기가 막힌 동안에는 이 탭의 값이 정본이라 다른 탭이 적은 것을 받지 않는다. 목록을 다시 그리지도 않는다(그리면 목록 안의 지우기 안내가 걷힌다, Fable r5)
      if (broken && !wiped) return;
      if (wiped) hush();   // 다른 탭이 모두 지웠으면 「저장했어요」도 「다시 보일 수 있어요」도 더는 맞지 않는다
      // 다만 다른 탭의 「모두 지우기」(열쇠가 없어짐)는 받는다. 받지 않으면 쓰기가 다시 될 때 지운 저장본을 통째로 되살린다(Fable r2 FA2)
      if (broken) { const f = readLab(null, B); st.drafts = f.drafts; st.done = f.done; st.saved = f.saved; }
      else adopt();
      syncFields(null); paintPrompt(); syncSteps(); paintSaved();
    });
    paintAll();
  }

  /* ── 주간 메일 ── */
  function renderMail() {
    const root = $('#mail-body');
    if (!root) return;   // 영어 쪽에는 주간 메일 칸이 없다
    if (!C.MAIL.open) { root.replaceChildren(h('p', { class: 'mn-note', text: T.mailOff })); return; }
    const from = fromKey(location.search);
    const err = h('p', { class: 'mn-err', id: 'mail-err', role: 'alert' });
    const email = h('input', { id: 'mail-email', type: 'email', inputmode: 'email', autocomplete: 'email', maxlength: '254', placeholder: T.emailPlaceholder, required: true, 'aria-describedby': 'mail-err' });
    const consent = h('input', { id: 'mail-consent', type: 'checkbox', required: true });
    const send = h('button', { type: 'submit', class: 'go arr', text: T.send });
    const form = h('form', { class: 'mn-mail', novalidate: true },
      h('p', { class: 'mn-lead', text: T.mailLead }),
      h('label', { for: 'mail-email', class: 'mn-label', text: T.email }), email,
      h('p', { class: 'mn-privacy' }, T.mailPrivacy, ' ', h('a', { href: '/privacy/#ai-manual-weekly', target: '_blank', rel: 'noopener', text: T.privacyLink })),
      h('label', { class: 'mn-consent' }, consent, h('span', { text: T.consent })),
      err, send);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      err.textContent = '';
      if (!validEmail(email.value) || !email.checkValidity()) { err.textContent = T.errEmail; email.focus(); return; }
      if (!consent.checked) { err.textContent = T.errConsent; consent.focus(); return; }
      send.disabled = true; send.textContent = T.sending;
      try {
        await fetch(C.FORM.action, { method: 'POST', mode: 'no-cors', body: buildPayload(email.value, from) });
        root.replaceChildren(h('p', { class: 'mn-done', role: 'status', text: fill(T.done, { email: email.value.trim() }) }));
      } catch (x) {
        err.textContent = T.errSend; send.disabled = false; send.textContent = T.send;
      }
    });
    root.replaceChildren(form);
  }

  /* ── 문턱 ── */
  function savedHash() {
    if (!store) return null;
    try { const v = JSON.parse(store.getItem(C.STORE.reader) || 'null'); return v && C.READER.hashes.includes(v.h) ? v.h : null; } catch (e) { return null; }
  }
  function remember(hash) {
    if (!store) return false;
    try { store.setItem(C.STORE.reader, JSON.stringify({ h: hash, at: localDay() })); return true; } catch (e) { return false; }
  }

  let unlocked = false;
  async function unlock(opts) {
    if (unlocked) return;
    unlocked = true;
    const gate = $('#gate');
    const book = $('#book');
    const slides = $('#slides');
    document.body.classList.add('is-open');
    book.hidden = false;
    // 열리면 숨기는 구역(data-locked): 코드 안내, 사전예약 판의 흐린 책 · 구매자 입구 · 사전예약 안내
    $$('[data-locked]').forEach(el => { el.hidden = true; });
    settle();
    const hall = $('.mn-m > img');
    if (hall && hall.dataset.openAlt) hall.alt = hall.dataset.openAlt;
    // 사전예약 판의 코드 칸은 강의장 화면 아래에 있다. 위 구역이 사라지며 자리가 밀리므로, 코드를 넣어 열었으면 이번 주가 뜬 맨 위로 간다.
    const inStage = !!gate.closest('.mn-stage');
    if (!inStage && opts && opts.focus) scrollTo(0, 0);
    // 저장된 코드로 바로 열 때는 문턱을 그리지 않는다. 코드를 넣어 열 때만 강의장 화면의 코드 칸이 0.24초 접힌다(들어왔음을 안다).
    const shown = new Promise(done => {
      const showSlides = () => { gate.hidden = true; slides.hidden = false; $('#slide-ctl').hidden = false; done(); };
      if (still || !inStage || !(opts && opts.focus)) showSlides();
      else { gate.classList.add('is-leaving'); setTimeout(showSlides, 240); }
    });
    const state = { weeks: [], all: [], season: null, stale: true, open: new Set(), slide: 0, grant: (opts && opts.grant) || null, note: (opts && opts.note) || '', offline: false, again: false, revoked: false };
    const fallbackWeek = FALLBACK && FALLBACK.week ? FALLBACK : null;
    let fetched = null;
    try {
      const r = await fetch(ASSETS.patch || 'data/patchnotes.json', { cache: 'no-cache' });
      if (r.ok) fetched = await r.json();
    } catch (e) { fetched = null; }
    const picked = pickWeeks(fetched, fallbackWeek);
    Object.assign(state, picked, { all: picked.weeks });
    page = { state, active: false, repaint: () => {
      page.active = P.isActive(state.grant);
      state.weeks = P.weeksFor(state.all, state.grant);
      renderSlides(state); renderWeek(state); renderArchive(state); renderLatest(state);
    } };
    page.repaint();
    $('#slide-ctl').addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) goSlide(state, state.slide + Number(b.dataset.go)); });
    slides.addEventListener('click', e => { const b = e.target.closest('[data-to]'); if (b) goSlide(state, Number(b.dataset.to)); });
    // 방향키: 강의장(위 검은 칸)에 초점이 있거나 아무 데도 없을 때만 넘긴다. 탭 · 입력 칸의 방향키는 건드리지 않는다.
    addEventListener('keydown', e => {
      if (e.altKey || e.ctrlKey || e.metaKey || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
      const a = document.activeElement;
      if (a && a !== document.body && !a.closest('.mn-top')) return;
      if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return;
      goSlide(state, state.slide + (e.key === 'ArrowRight' ? 1 : -1));
    });
    $('#archive-q').addEventListener('input', () => renderArchive(state));
    renderSwitches();
    const checks = renderChecklist();
    renderMail();
    const kitReady = renderKit();

    // 구역 주소로 가기: 구역은 제목, 요청문 칸은 그 이름, 점검표 탭은 그 탭에 초점을 둔다. 쪽 안의 순서 링크도 이 길로 온다(E12).
    let moves = 0;   // 사람이 옮긴 횟수(쪽 안 링크 · 주소 바뀜). 킷을 기다리는 사이에 옮겼는지 본다(C5)
    // 부드럽게 내려가는 중에 킷이 그려지면 그 아래 구역은 밀린 만큼 덜 내려간다. 내려가는 중일 때만 새 자리로 다시 보낸다
    // (독자가 손으로 굴리기 시작했으면 두고, scrollend가 없는 브라우저는 1.2초로 본다)
    let gliding = null;
    const landed = () => { gliding = null; };
    for (const type of ['scrollend', 'wheel', 'touchstart']) addEventListener(type, landed, { passive: true });
    let hands = 0;   // 독자가 손으로 움직인 횟수(바퀴 · 손가락 · 글쇠 · 누름)
    for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(type, () => { hands++; }, { passive: true });
    kitReady.then(() => { if (gliding) gliding.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
    const go = (hash, user) => {
      if (user) moves++;
      const r = parseRoute(hash);
      if (!r) return false;
      let target = $('#' + r.section), focusEl = target && $('h2', target);
      if (r.sw) { target = document.getElementById(`sw-${r.sw}`); focusEl = target && $('h4', target); }
      if (r.list) { if (!checks || !checks.pick(r.list, false)) return false; focusEl = $(`#cl-${r.list}`); }
      if (!target) return false;
      target.scrollIntoView({ block: 'start', behavior: user && !still ? 'smooth' : 'auto' });
      if (user && !still) { gliding = target; setTimeout(() => { if (gliding === target) landed(); }, 1200); }
      if (focusEl) { if (focusEl.tagName === 'H2') focusEl.tabIndex = -1; focusEl.focus({ preventScroll: true }); }
      if (user && location.hash !== hash) history.pushState(null, '', hash);
      return { target, focusEl };
    };
    // 주소로 바로 연 자리 지키기. 크롬은 주소의 구역을 스스로 한 번 더 처리하며 초점을 지우고, 늦게 온 글꼴과 접힌 코드 칸은 위쪽 높이를 바꿔 자리를 민다.
    // 초점은 비어 있을 때만 돌려주고, 자리는 독자가 그대로 두었을 때만 다시 맞춘다. 손댄 적이 없으면 브라우저가 스스로 조금 옮긴 것이라 다시 맞춘다
    const keep = async ({ target, focusEl }) => {
      const y = scrollY, n = moves, hand = hands;
      const painted = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      await painted();
      if (moves === n && focusEl && document.activeElement === document.body) focusEl.focus({ preventScroll: true });
      await Promise.all([shown, document.readyState === 'complete' || new Promise(r => addEventListener('load', r, { once: true }))]);
      if (document.fonts) await document.fonts.ready;
      await painted();
      const near = hands === hand && Math.abs(target.getBoundingClientRect().top) < 160;
      if (moves === n && (near || Math.abs(scrollY - y) < 2)) target.scrollIntoView({ block: 'start', behavior: 'auto' });
    };
    renderLab(go);
    addEventListener('hashchange', () => { moves++; go(location.hash, false); });
    // 킷 아래 구역으로 가는 주소면 킷 파일이 그려진 뒤에 간다(그 뒤 높이가 바뀌어 자리가 밀리지 않게).
    // 기다리는 사이에 독자가 다른 곳으로 옮겼으면 처음 주소로 끌고 가지 않는다(C5)
    const hash = location.hash;
    const route = parseRoute(hash);
    const before = moves;
    if (route && ['switches', 'check', 'mail'].includes(route.section)) await kitReady;
    if (moves === before) {
      const at = route && go(hash, false);
      if (at) keep(at);
      else if (opts && opts.focus) setTimeout(() => slides.focus({ preventScroll: true }), still ? 0 : 250);
    }
    watchToc();
    if (state.grant && opts && opts.refresh) refreshGrant();
  }

  function gateMessage(msg) { const el = $('#code-err'); el.textContent = msg; }
  async function tryCode(raw, fromLink) {
    const btn = $('#code-go');
    const p = codeProblem(raw);
    if (p) {
      if (!fromLink) gateMessage(p.kind === 'char' ? fill(T.codeBadChar, { ch: p.ch }) : fill(T.codeShort, { n: p.n }));
      return false;
    }
    btn.disabled = true; btn.textContent = T.opening; btn.classList.remove('arr');
    const ready = () => { btn.disabled = false; btn.textContent = T.open; btn.classList.add('arr'); };
    if (P.looksPersonal(normalizeCode(raw))) {
      const r = await P.open({ code: normalizeCode(raw) });
      ready();
      if (!r.grant) { gateMessage(whyText(r.why)); return false; }
      const kept = rememberGrant(r.grant);
      gateMessage('');
      if (kept && moveLang(r.grant)) return true;
      await unlock({ focus: true, grant: r.grant, note: kept ? '' : T.noStore });
      return true;
    }
    let hash = null;
    try { hash = await checkCode(raw); } catch (e) { gateMessage(T.noCrypto); ready(); return false; }
    ready();
    if (!hash) { if (!fromLink) gateMessage(T.codeWrong); return false; }
    const kept = remember(hash);
    gateMessage('');
    const grant = savedGrant();
    await unlock({ focus: true, note: kept ? '' : T.noStore, grant, refresh: !!grant });
    return true;
  }

  /* 차례: 지금 읽는 구역을 굵게. 열리기 전에는 잠긴 구역을 누르면 코드 칸으로 간다. */
  let tocWatched = false;
  function watchToc() {
    if (tocWatched || !('IntersectionObserver' in window)) return;
    tocWatched = true;
    const links = $$('.mn-toc a');
    const io = new IntersectionObserver(es => {
      for (const e of es) if (e.isIntersecting) links.forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + e.target.id));
    }, { rootMargin: '-30% 0px -60% 0px' });
    $$('#book > section').forEach(s => io.observe(s));
  }

  function init() {
    const form = $('#gate-form');
    form.addEventListener('submit', e => { e.preventDefault(); tryCode($('#code').value, false); });
    $('#code').addEventListener('input', () => gateMessage(''));
    if (inApp) $('#inapp').hidden = false;
    // 책의 QR · 링크: #k=코드. 읽고 나면 주소에서 지운다(서버로 가지 않는 조각이지만 화면 주소에 남기지 않는다).
    const linkCode = codeFromHash(location.hash);
    // 이미 열린 탭에 코드가 든 링크를 붙여 넣으면 주소 조각만 바뀐다. 처음부터 다시 연다
    addEventListener('hashchange', () => { if (codeFromHash(location.hash) !== null) location.reload(); });
    if (linkCode !== null) {
      history.replaceState(null, '', location.pathname + location.search);
      $('#code').value = linkCode;
      // 새 코드가 열리지 않아도 전에 연 기록이 있으면 그대로 열고, 까닭을 위에 보인다
      tryCode(linkCode, false).then(ok => { if (!ok && !openSaved($('#code-err').textContent)) settle(); });
      return;
    }
    if (!openSaved('')) { gateMessage(takeNote()); settle(); }
  }
  function openSaved(note) {
    const grant = savedGrant();
    if (!grant && !savedHash()) return false;
    unlock({ focus: false, note, grant, refresh: !!grant });
    return true;
  }
  /** 열리지 않았으면 쪽 머리의 짧은 글이 가려 둔 잠긴 화면을 보인다(.is-opening). */
  function settle() { document.documentElement.classList.remove('is-opening'); }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  return api;
});
