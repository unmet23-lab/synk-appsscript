'use strict';
/*
 * 조사관 둘째 판: 「우리 일」 세 칸을 이 PC의 사업계획서 읽은 결과에서 가져온다(조사관_오픈소스_설계.md 8.1절).
 * - AI를 부르지 않고 계획서를 다시 보내지 않는다. 사업계획서 기능이 남긴 reads/<시각>-<업무>.json의 문단과 묶음만 읽는다.
 * - 읽는 곳 둘. 가장 새로 읽은 판이 이긴다.
 *   원클릭(solio-bizplan.cjs): <userData>/Solio/Office/<계정>/features/bizplan/oneclick/reads
 *   사무실 기획부(office-feature-bizplan.cjs): <userData>/Office/<계정>/features/bizplan/<부서>/reads
 *   오픈소스 저장소(office-features.cjs createFeatureStore)는 <userData>/Office/<계정>/features/oss/<부서>라서 그 자리에서 거슬러 찾는다.
 * - 칸: work(무슨 일을 하나), make(무엇을 만들거나 파나), tools(자주 쓰는 도구). 칸마다 어디서 왔는지(from)를 함께 낸다.
 *   차례: 표의 칸 이름(「아이템 개요 | …」) → 「이름: 값」 줄 → 제목 줄 → 본문. 본문은 work가 「<상호>은 …」 문장, make가 「팝니다 · 만듭니다」 문장,
 *   tools가 이름표에 든 도구 이름이다. 못 찾은 칸은 비운다(지어내지 않는다).
 * - 읽은 결과 파일은 이름이 바뀌지 않으므로 경로 · 크기 · 시각이 같으면 뽑은 값을 다시 쓴다(조사 중 1.5초마다 읽는 화면).
 */
const path = require('node:path');

const READ_NAME = /^\d{8}T\d{6}Z-[0-9a-f-]{36}\.json$/;
const READ_ID = /^\d{8}T\d{6}Z-[0-9a-f-]{36}$/;
const DEPT_ID = /^[A-Za-z0-9_-]{4,32}$/;
const KEYS = ['work', 'make', 'tools'];
const MAX = { field: 180, tools: 10, depts: 24, tries: 8, cache: 16, label: 24 };
const SKIP_ROLE = new Set(['header', 'footer', 'footNote', 'endNote']);

// ───────────── 읽는 곳 ─────────────

/* 오픈소스 저장소 자리에서 계정의 기능 폴더(<userData>/Office/<계정>/features)와 userData를 거슬러 찾는다 */
function roots(store, member, deptId) {
  const features = path.dirname(path.dirname(store.dir(member, 'oss', deptId)));
  return { features, userData: path.dirname(path.dirname(path.dirname(features))) };
}
async function planDirs({ store, member, dept, io }) {
  const { features, userData } = roots(store, member, dept.id);
  const out = [{ dir: path.join(userData, 'Solio', 'Office', member, 'features', 'bizplan', 'oneclick', 'reads'), place: 'oneclick' }];
  let depts = [];
  try { depts = (await io.readdir(path.join(features, 'bizplan'))).filter(d => DEPT_ID.test(d)).sort().slice(0, MAX.depts); } catch { depts = []; }
  for (const d of depts) out.push({ dir: path.join(features, 'bizplan', d, 'reads'), place: 'office' });
  return out;
}

const cache = new Map();
/* 읽은 결과 하나를 열어 뽑는다. 못 읽으면 던진다(BROKEN은 깨진 파일) */
async function extractFile(store, io, file) {
  const st = await io.stat(file);
  const key = file, sig = st.size + ':' + Math.round(st.mtimeMs);
  const hit = cache.get(key);
  if (hit && hit.sig === sig) { cache.delete(key); cache.set(key, hit); return hit.value; }
  const r = await store.readJson(file);
  const id = path.basename(file).slice(0, -5);
  const value = r && typeof r === 'object' && r.id === id ? { id, at: Number.isFinite(r.at) ? r.at : null, name: cleanName(r.plan?.name), text: hasText(r), ...aboutFromRead(r) } : { id, bad: true };
  cache.set(key, { sig, value });
  while (cache.size > MAX.cache) cache.delete(cache.keys().next().value);
  return value;
}
const cleanName = v => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 120) : '');
const hasText = r => Array.isArray(r.paragraphs) && r.paragraphs.some(p => typeof p?.text === 'string' && p.text.trim() && !p.toc);

/* 이 계정의 가장 새 사업계획서 읽은 결과에서 세 칸.
   state: none(읽은 결과 없음) · ok(한 칸 이상 가져옴) · empty(읽었지만 세 칸을 찾지 못함) · failed(읽은 결과를 열지 못함) */
async function planFor({ store, member, dept, io }) {
  const names = [];
  for (const { dir, place } of await planDirs({ store, member, dept, io })) {
    let list = [];
    try { list = (await io.readdir(dir)).filter(n => READ_NAME.test(n)); } catch (e) { if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') names.push({ broken: true }); continue; }
    for (const n of list) names.push({ file: path.join(dir, n), name: n, place });
  }
  const files = names.filter(x => !x.broken).sort((a, b) => (a.name < b.name ? 1 : a.name > b.name ? -1 : 0));
  let failed = names.some(x => x.broken);
  for (const x of files.slice(0, MAX.tries)) {
    let v;
    try { v = await extractFile(store, io, x.file); } catch { failed = true; continue; }
    if (v.bad) { failed = true; continue; }
    // 계획서를 열지 못한 실패 기록(문단 없음)은 건너뛴다. 가장 새로 읽은 계획서 하나만 본다(옛 판으로 내려가 다른 계획서를 섞지 않는다)
    if (!v.text) continue;
    return shaped(v, x.place);
  }
  return noPlan(failed ? 'failed' : 'none');
}
const shaped = (v, place) => ({ state: KEYS.some(k => v.about[k]) ? 'ok' : 'empty', readId: v.id, at: v.at, name: v.name, place, about: { ...v.about }, from: { ...v.from } });
const noPlan = state => ({ state, readId: null, at: null, name: '', place: null, about: { work: '', make: '', tools: '' }, from: { work: null, make: null, tools: null } });
/* 손님이 화면에서 본 계획서(읽은 결과 id 하나). 그사이 새 계획서를 읽었을 때 「계획서 글 그대로」였는지 견주는 데 쓴다. 못 찾으면 null */
async function planById({ store, member, dept, io, id }) {
  if (typeof id !== 'string' || !READ_ID.test(id)) return null;
  for (const { dir, place } of await planDirs({ store, member, dept, io })) {
    let v;
    try { v = await extractFile(store, io, path.join(dir, id + '.json')); } catch { continue; }
    return v.bad || !v.text ? null : shaped(v, place);
  }
  return null;
}

// ───────────── 세 칸 뽑기(순수) ─────────────

/* 칸 이름을 견주는 꼴: 번호(1. · 1-1. · Ⅱ. · 가. · (1) · ①), 꾸밈표(□ ■ ○ · ※), 괄호 안(「(Problem)」 · 「(요약)」), 띄어쓰기를 뺀다 */
function labelKey(t) {
  return String(t || '').normalize('NFKC').replace(/^[\s#>□■◆◇○●◦•▪▶►※*·ㆍ-]+/, '')
    .replace(/^(?:(?:[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]{1,4}|[IVX]{1,4}|\d{1,2}(?:[-.]\d{1,2})*|[가-하])[.)]|\d{1,2}(?:-\d{1,2})*(?=\s)|\(\d{1,2}\)|[①-⑳])\s*/, '')
    .replace(/\([^)]{0,40}\)|\[[^\]]{0,40}\]|<[^>]{0,40}>/g, ' ')
    .replace(/[□■◆◇○●◦•▪▶►※*·ㆍ\-–—:：|/]/g, ' ').replace(/\s+/g, '').toLowerCase();
}
/* 칸 이름 꼴. 차례가 곧 우선이다(같은 칸이면 앞의 꼴이 이긴다). 「비즈니스 모델 · 수익 모델」은 「제품 소개」보다 뒤다 */
const LABELS = {
  work: [/^(?:창업)?아이템(?:의)?(?:개요|소개|설명)$/, /^(?:사업|기업|회사|과제)(?:의)?(?:개요|소개|내용)$/, /^(?:사업|서비스)?요약$/, /^개요$/, /^해결책$/, /^솔루션$/, /^solution$/, /^(?:우리가)?하는일$/, /^about(?:us)?$/],
  make: [/^(?:창업)?아이템(?:명|명칭|이름)$/, /^명칭$/, /^(?:제품|서비스|상품)(?:및|과|와)?(?:제품|서비스|상품)?(?:명|명칭|이름)$/, /^(?:주요|대표)?(?:제품|서비스|상품)(?:및|과|와)?(?:제품|서비스)?(?:소개|내용|구성)?$/,
    /^산출물$/, /^(?:판매|주력|취급)(?:상품|품목|제품)$/, /^products?$/, /^비즈니스모델$/, /^수익(?:모델|구조)$/, /^bm$/],
  tools: [/^(?:활용|사용|보유|핵심|적용|주요)?(?:기술|도구|툴)(?:스택|현황|목록)?$/, /^개발(?:환경|도구)$/, /^(?:사용|활용)(?:장비|소프트웨어|프로그램|플랫폼|서비스)$/, /^tech(?:stack)?$/, /^tools?$/],
};
/* 긴 제목 줄(「Ⅲ. 창업 아이템(서비스)의 내용 및 차별성, 그리고 …」)은 낱말이 들었는지로 본다. 같은 꼴보다 늘 뒤다 */
const LOOSE = { make: [/(?:창업)?아이템(?:서비스)?(?:의)?(?:내용|소개|설명)/, /(?:제품|서비스)(?:의)?(?:내용|소개|설명)/] };
/* 칸 이름이면 { k, idx }. idx는 그 칸 꼴의 차례다 */
function fieldOf(label) {
  const key = labelKey(label);
  if (!key || key.length > 30) return null;
  for (const k of KEYS) { const idx = LABELS[k].findIndex(re => re.test(key)); if (idx >= 0) return { k, idx }; }
  return null;
}
const looseOf = label => { const key = labelKey(label); for (const [k, list] of Object.entries(LOOSE)) { const idx = list.findIndex(re => re.test(key)); if (idx >= 0) return { k, idx }; } return null; };
const anyLabel = text => !!fieldOf(text);
/* 보이는 칸 이름: 번호 · 꾸밈 · 괄호 꼬리를 뗀 원래 글(띄어쓰기는 둔다) */
const shownLabel = t => String(t || '').replace(/^[\s#>□■◆◇○●◦•▪▶►※*·ㆍ-]+/, '').replace(/^(?:(?:[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]{1,4}|[IVX]{1,4}|\d{1,2}(?:[-.]\d{1,2})*|[가-하])[.)]|\d{1,2}(?:-\d{1,2})*(?=\s)|\(\d{1,2}\)|[①-⑳])\s*/, '')
  .replace(/^[□■◆◇○●◦•▪▶►※*·ㆍ\-\s]+/, '').replace(/\s*[:：]\s*$/, '').replace(/\s*\([^)]{0,40}\)\s*$/, '').replace(/\s+/g, ' ').trim()
  .replace(/^(.{1,24})[,，].*$/, '$1').slice(0, MAX.label);

/* 서식 안내(「※ … 기재」, 「(예시)」)와 표 구분 줄은 손님의 글이 아니다 */
const GUIDE = /^\s*[※＊*]|작성\s?요령|기재\s?(?:바람|요망|하시기|해\s?주)|작성하시기|\(예시\)|^\s*\(?예\s?시\s?\d{0,2}\s?[:：)]|^\s*\|?\s*:?-{3,}/;
/* 창업 지원 양식 표에 흔한 칸 이름(띄어쓰기를 뺀 꼴). 칸 이름 바로 옆이 이 낱말이면 그 칸은 비어 있던 것이다 */
const FORM_WORD = /^(?:범주|명칭|분야|구분|항목|내용|비고|업종|업태|소재지|대표자|성명|직위|직책|연락처|이메일|전화|주소|기업명|회사명|사업자등록번호|개업연월일|설립일|과제명|기술분야|사업분야|지역|금액|기간|일정|단계|유형|형태|규모|비율|합계|소계)$/;
const unbullet = t => String(t || '').replace(/^[\s\-–—•·◦○●□■▪▶►✓✔>]+/, '').replace(/^(?:\d{1,2}[.)]|[①-⑳]|\(\d{1,2}\))\s+/, '').trim();
const oneLine = t => String(t || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
/* 문장으로 자른다. 끝이 「다.」 「요.」 「.」 「!」 「?」이다 */
const sentences = t => oneLine(t).split(/(?<=[.!?。])\s+/).map(s => s.trim()).filter(Boolean);
/* 칸에 넣을 길이로 줄인다. 두 문장, 180자 안. 첫 문장이 길면 그 문장을 자르고 「…」 */
function clip(text, max = MAX.field) {
  const ss = sentences(text);
  let out = '', n = 0;
  for (const s of ss) { const next = out ? out + ' ' + s : s; if (next.length > max || n >= 2) break; out = next; n++; }
  if (!out && ss.length) out = ss[0].slice(0, max - 1).trimEnd() + '…';
  return out;
}

/* 표의 한 행에서 칸 이름과 값: 탭(PDF 표 행) 또는 「| 이름 | 값 |」(마크다운 표) */
function rowCells(text) {
  const t = String(text || '');
  if (/^\s*\|.*\|\s*$/.test(t)) return t.trim().slice(1, -1).split('|').map(x => x.trim());
  if (t.includes('\t')) return t.split('\t').map(x => x.trim());
  return null;
}

/* 읽은 결과(문단 · 묶음)에서 세 칸. 후보를 모두 모은 뒤 칸마다 차례(rank)가 가장 앞선 것을 고른다.
   rank: 칸 꼴의 차례 × 10 + 자리(표 0 · 「이름:」 줄 1 · 제목 줄 2). 상호 문장은 1(표의 「아이템 개요」만 앞선다),
   긴 제목 줄은 500대, 「팝니다 · 만듭니다」 문장은 600, 상호만은 700, 남은 work 글을 make로 쓰는 것은 800 */
function aboutFromRead(read) {
  const all = (Array.isArray(read?.paragraphs) ? read.paragraphs : []).map((p, i) => ({
    i, text: typeof p?.text === 'string' ? p.text : '', heading: !!p?.heading, toc: !!p?.toc, inTable: !!p?.inTable, role: typeof p?.role === 'string' ? p.role : '', cell: p?.cell && typeof p.cell === 'object' ? p.cell : null,
  }));
  const body = all.filter(p => !p.toc && !SKIP_ROLE.has(p.role) && p.text.trim());
  const cand = [];
  let order = 0;
  const add = (k, rank, text, from) => { const v = k === 'tools' ? oneLine(text) : clip(text); if (v) cand.push({ k, rank, order: order++, text: v, from }); };
  const usable = t => { const s = unbullet(oneLine(t)); return s && !GUIDE.test(s) && !anyLabel(s) ? s : ''; };
  /* 표 한 행에서 칸 이름 뒤의 값. texts는 칸 이름 뒤 칸들의 글이고 바로 옆 칸이 비었으면 맨 앞이 ''다.
     값은 바로 옆 칸이다. 옆 칸이 비었으면 값도 비었다(「| 명 칭 |  | 범 주 | 식품 |」). PDF 표 행(gap)만은 탭이 겹친 빈 칸일 수 있어,
     다음 칸 이름 앞에서 값을 찾는다. 글칸이 여럿 남거나 하나 남은 글칸 뒤가 또 비어 소속이 모호하면 비워 둔다. 값 칸이 양식 안내(예시)나 양식 낱말(「범 주」)이면 비운다.
     도구는 값 칸 뒤로 도구 이름이 든 칸이 이어지는 동안만 잇는다(「| 활용 도구 | Figma | 엑셀 |」은 둘, 「| 활용 도구 | 금형 | 비 고 | 없음 |」은 금형만)
     (Fable F1, 다시 검수 1 · 3, 셋째 검수 2 · 3) */
  const formWord = t => FORM_WORD.test(t.replace(/\s+/g, ''));
  const rowValue = (k, texts, { gap = false } = {}) => {
    let after = texts.map(t => unbullet(oneLine(t)));
    if (gap && after.includes('')) {
      const leadingGap = !after[0];
      const filled = after.map((t, j) => (t ? j : -1)).filter(j => j >= 0);
      const nextLabel = filled.findIndex(j => formWord(after[j]) || anyLabel(after[j]));
      const own = nextLabel < 0 ? filled : filled.slice(0, nextLabel);
      // 「⇥⇥스마트 화분⇥범 주」의 값은 하나다. 「⇥⇥팀 구성⇥대표 1명」은 어느 쪽도 값으로 단정할 수 없다.
      // 「⇥⇥팀 구성⇥⇥범 주」처럼 하나 남은 글칸 뒤가 또 비었으면 그 글칸은 값일 수도, 값을 비운 다른 칸 이름일 수도 있다.
      const ambiguous = own.length > 1 ? !(k === 'tools' && own.every(j => toolNames(after[j]).length))
        : own.length === 1 && after[own[0] + 1] === '';
      if (leadingGap && ambiguous) return '';
      after = own.map(j => after[j]);
    }
    const first = usable(after[0]);
    if (!first || formWord(first)) return '';
    if (k !== 'tools') return first;
    const out = [first];
    for (let j = 1; j < after.length; j++) {
      const t = usable(after[j]);
      if (!t || formWord(t) || !toolNames(t).length) break;
      out.push(t);
    }
    return out.join(', ');
  };

  // 1. 표: HWPX는 칸 자리(cell), PDF 표 행은 탭, 마크다운 표는 「|」, DOCX는 표 안 문단의 차례로 본다
  const cells = new Map();
  for (const p of body) if (p.cell && Number.isInteger(p.cell.table) && Number.isInteger(p.cell.row) && Number.isInteger(p.cell.col)) {
    const key = p.cell.table + ':' + p.cell.row + ':' + p.cell.col;
    if (!cells.has(key)) cells.set(key, { ...p.cell, texts: [] });
    cells.get(key).texts.push(p.text);
  }
  for (const c of cells.values()) {
    const f = fieldOf(c.texts.join(' '));
    if (!f) continue;
    const span = Number.isInteger(c.colSpan) && c.colSpan > 0 ? c.colSpan : 1;
    // 표준 양식은 「명 칭 | 값 | 범 주 | 값」이 한 행이다. 빈 칸은 글이 없어 여기 없으므로 바로 옆 자리에 칸이 없으면 옆 칸이 빈 것이다(Fable F1)
    const right = [...cells.values()].filter(x => x.table === c.table && x.row === c.row && x.col >= c.col + span).sort((a, b) => a.col - b.col);
    const texts = right.map(x => x.texts.join(' '));
    if (right.length && right[0].col !== c.col + span) texts.unshift('');
    add(f.k, f.idx * 10, rowValue(f.k, texts), { kind: 'label', label: shownLabel(c.texts.join(' ')) });
  }
  for (let n = 0; n < body.length; n++) {
    const p = body[n];
    const row = rowCells(p.text);
    if (row && row.length >= 2) {
      const f = fieldOf(row[0]);
      // PDF 표 행에서만 여백 열을 허용한다. 마크다운의 빈 셀은 실제 빈 값이다.
      if (f) add(f.k, f.idx * 10, rowValue(f.k, row.slice(1), { gap: !/^\s*\|/.test(p.text) }), { kind: 'label', label: shownLabel(row[0]) });
      continue;
    }
    // DOCX 표: 칸 자리가 없는 표 안 문단. 짧은 칸 이름 다음의 표 안 문단(세 개, 180자까지)이 값이다
    if (p.inTable && !p.cell && p.text.trim().length <= 30) {
      const f = fieldOf(p.text);
      if (!f) continue;
      const vals = [];
      for (let m = n + 1; m < body.length && vals.length < 3; m++) {
        const q = body[m];
        if (!q.inTable || q.cell || anyLabel(q.text) || rowCells(q.text)) break;
        const v = usable(q.text); if (v) vals.push(v);
        if (vals.join(' ').length >= MAX.field) break;
      }
      add(f.k, f.idx * 10, vals.join(' '), { kind: 'label', label: shownLabel(p.text) });
    }
  }

  // 2. 「아이템명: 스마트 화분」 같은 줄
  for (const p of body) {
    if (p.heading || p.inTable) continue;
    const m = /^(.{1,24}?)\s*[:：]\s*(.{2,})$/.exec(oneLine(p.text));
    const f = m ? fieldOf(m[1]) : null;
    if (f) add(f.k, f.idx * 10 + 1, usable(m[2]), { kind: 'label', label: shownLabel(m[1]) });
  }

  // 3. 제목 줄(묶음): 그 묶음의 글. 큰 제목 바로 아래 작은 제목이 올 때만(큰 묶음에 글이 하나도 없을 때) 다음 묶음을 본다
  const secs = Array.isArray(read?.sections) ? read.sections.filter(s => s && typeof s.title === 'string') : [];
  const textOf = s => (Array.isArray(s?.paras) ? s.paras : []).map(i => all[i]).filter(p => p && !p.toc && !SKIP_ROLE.has(p.role) && !p.heading && !p.inTable)
    .map(p => usable(p.text)).filter(Boolean).join(' ');
  secs.forEach((s, j) => {
    const f = fieldOf(s.title), loose = f ? null : looseOf(s.title);
    if (!f && !loose) return;
    const bare = !(Array.isArray(s.paras) && s.paras.length);
    const value = textOf(s) || (bare && secs[j + 1] && !fieldOf(secs[j + 1].title) ? textOf(secs[j + 1]) : '');
    if (f) add(f.k, f.idx * 10 + 2, value, { kind: 'label', label: shownLabel(s.title) });
    else add(loose.k, 500 + loose.idx, value, { kind: 'label', label: shownLabel(s.title) });
  });

  // 4. 본문: 「<상호>은 …」 문장(work), 「팝니다 · 만듭니다」 문장(make), 제목의 상호(work)
  const prose = body.filter(p => !p.heading && !p.inTable && !rowCells(p.text)).map(p => usable(p.text)).filter(Boolean);
  const said = prose.flatMap(sentences).filter(s => s.length >= 8 && s.length <= 200);
  const name = bizName(all);
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const who = new RegExp('^(?:' + (name ? esc(name) + '|' : '') + '당사|저희|우리 회사)(?:은|는|이|가)\\s');
  if (name) { const s = said.find(x => new RegExp('^' + esc(name) + '(?:은|는|이|가)\\s').test(x)); if (s) add('work', 1, s, { kind: 'body' }); }
  for (const s of said) {
    if (/(?:팝니다|판매합니다|판매하고\s?있습니다)(?:[.!]|$)/.test(s) || (who.test(s) && /(?:만듭니다|만들어\s?팝니다|제공합니다|빌려\s?줍니다|대여합니다|보냅니다)(?:[.!]|$)/.test(s))) { add('make', 600, s, { kind: 'body' }); break; }
  }
  if (name) add('work', 700, name, { kind: 'title' });

  const pick = k => cand.filter(c => c.k === k).sort((a, b) => a.rank - b.rank || a.order - b.order);
  // 같은 글이 칸 이름 아래에도 있으면 어디서 왔는지는 그 칸 이름으로 말한다(「아이템 개요」에서)
  const named = c => (c && c.from.kind !== 'label' ? { ...c, from: cand.find(x => x.k === c.k && x.text === c.text && x.from.kind === 'label')?.from || c.from } : c);
  const got = { work: named(pick('work')[0] || null), make: null, tools: pick('tools')[0] || null };
  // make가 work와 같은 글이면 다음 후보로. 상호 문장에 밀린 work의 칸 글(「사업 내용」)은 make 후보로 맨 뒤에 둔다
  const left = pick('work').filter(c => c !== got.work && c.from.kind === 'label' && c.text !== got.work?.text);
  got.make = named([...pick('make'), ...left.map(c => ({ ...c, rank: 800 }))].find(c => c.text !== got.work?.text) || null);
  if (!got.tools) {
    // 도구 이름은 표 안 글까지 본다(「개발 환경 | Flutter, Firebase」 꼴이 칸 이름으로 잡히지 않았을 때)
    const names = toolNames(body.filter(p => !GUIDE.test(p.text)).map(p => p.text).join('\n'), { body: true });
    if (names.length) got.tools = { text: names.join(', '), from: { kind: 'tools' } };
  } else {
    // 칸 이름으로 찾은 도구 글은 도구 이름만 남긴다. 이름이 없으면 글을 두 문장까지 쓴다
    const names = toolNames(got.tools.text);
    got.tools = { text: names.length ? names.join(', ') : clip(got.tools.text), from: got.tools.from };
  }
  const about = {}, from = {};
  for (const k of KEYS) { about[k] = got[k]?.text ? got[k].text.slice(0, 400) : ''; from[k] = got[k]?.text ? got[k].from : null; }
  return { about, from };
}

/* 상호: 맨 앞 제목이 「… 사업계획서」 꼴이면 그 앞말. 판 표시(v3, 최종, 수정)와 「예비창업 · 사업화 · 지원」 같은 말을 뗀다 */
function bizName(all) {
  const first = all.find(p => !p.toc && !SKIP_ROLE.has(p.role) && p.text.trim());
  if (!first) return '';
  const t = oneLine(first.text).replace(/^#+\s*/, '');
  if (!/(?:사업\s?계획서|계획서|제안서|소개서)/.test(t) || t.length > 60) return '';
  const n = t.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/(?:예비|초기|도약)?\s?창업\s?(?:패키지)?|사업\s?화|지원\s?사업|지원|사업\s?계획서|계획서|제안서|소개서|(?:^|\s)v\d+(?:\.\d+)?|최종|수정|초안|_+/gi, ' ')
    .replace(/\s+/g, ' ').trim();
  return n.length >= 2 && n.length <= 20 && !/^사업$/.test(n) ? n : '';
}

/* 본문에 나온 도구 이름. 자주 나온 차례, 같으면 먼저 나온 차례로 열 개까지 */
const W = (s, flags = 'i') => new RegExp('(?<![A-Za-z0-9])(?:' + s + ')(?![A-Za-z0-9])', flags);
/* 한글 이름은 붙여 써도 잡되(「엑셀보다」 「유튜브쇼츠」 「네이버스마트스토어」), 다른 낱말 안에서 잘못 잡히는 짧은 이름만 그 낱말을 막는다
   (「엑셀러레이터 · 엑셀레이터 · 엑셀런트」의 엑셀, 「이노션 · 모노션」의 노션, 「피그마리온」, 「서포트원」, 「인스타일」, 「캔바스」, 「슬랙스」 — Fable F2, 다시 검수 2, 셋째 검수 1 · 4) */
const TOOLS = [
  ['Claude Code', W('claude code')], ['ChatGPT', W('chat ?gpt')], ['챗GPT', /챗\s?(?:GPT|지피티)/i], ['Claude', W('claude(?! code)')], ['클로드', /클로드/], ['Gemini', W('gemini')], ['제미나이', /제미나이/],
  ['Codex', W('codex')], ['OpenAI API', W('openai(?: api)?')], ['Cursor', W('cursor ai|cursor(?= ?(?:에디터|editor))')], ['GitHub Copilot', W('copilot')], ['Midjourney', W('midjourney')], ['미드저니', /미드저니/], ['Stable Diffusion', W('stable diffusion')],
  ['ComfyUI', W('comfyui')], ['Runway', W('runway(?:ml)?')], ['Suno', W('suno')], ['ElevenLabs', W('eleven ?labs')], ['Hugging Face', W('hugging ?face')], ['허깅페이스', /허깅\s?페이스/],
  ['Notion', W('notion')], ['노션', /(?<![이모])노션/], ['Figma', W('figma')], ['피그마', /피그마(?!리온)/], ['Canva', W('canva')], ['캔바', /캔바(?!스)/], ['Photoshop', W('photoshop')], ['포토샵', /포토샵/],
  ['Illustrator', W('illustrator')], ['일러스트레이터', /일러스트레이터/], ['Premiere Pro', W('premiere(?: pro)?')], ['프리미어', /프리미어\s?(?:프로)?(?![가-힣])/], ['After Effects', W('after effects')], ['애프터 이펙트', /애프터\s?이펙트/],
  ['DaVinci Resolve', W('davinci(?: resolve)?')], ['다빈치 리졸브', /다빈치\s?리졸브/], ['Final Cut Pro', W('final cut(?: pro)?')], ['CapCut', W('capcut')], ['캡컷', /캡컷/], ['Lightroom', W('lightroom')], ['라이트룸', /라이트룸/],
  ['Blender', W('blender')], ['블렌더', /블렌더/], ['Unity', W('unity')], ['유니티', /유니티/], ['Unreal Engine', W('unreal(?: engine)?')], ['언리얼', /언리얼/], ['ffmpeg', W('ffmpeg')], ['OBS', W('obs(?: studio)?', '')],
  ['Excel', W('excel')], ['엑셀', /엑셀(?![러레런])/], ['Google Sheets', W('google sheets?')], ['구글 시트', /구글\s?(?:시트|스프레드시트)/], ['Google Analytics', W('google analytics')], ['구글 애널리틱스', /구글\s?애널리틱스/],
  ['Slack', W('slack')], ['슬랙', /슬랙(?!스)/], ['Discord', W('discord')], ['디스코드', /디스코드/], ['Zoom', W('zoom')], ['Zapier', W('zapier')], ['n8n', W('n8n')], ['Airtable', W('airtable')],
  ['카카오톡 채널', /카카오\s?톡?\s?채널/], ['카카오톡', /카카오톡(?!\s?채널)|카톡/], ['스마트스토어', /스마트\s?스토어/], ['카페24', /카페\s?24|cafe ?24/i], ['아임웹', /아임웹/], ['쿠팡', /쿠팡/],
  ['WordPress', W('wordpress')], ['워드프레스', /워드프레스/], ['Shopify', W('shopify')], ['쇼피파이', /쇼피파이/], ['Wix', W('wix')], ['Webflow', W('webflow')], ['Framer', W('framer')],
  ['YouTube', W('youtube')], ['유튜브', /유튜브/], ['Instagram', W('instagram')], ['인스타그램', /인스타(?:그램|(?!일))/], ['TikTok', W('tiktok')], ['틱톡', /틱톡/],
  ['Python', W('python')], ['파이썬', /파이썬/], ['JavaScript', W('javascript')], ['TypeScript', W('typescript')], ['React', W('react(?: native)?')], ['리액트', /리액트/], ['Next.js', W('next\\.js')],
  ['Vue', W('vue(?:\\.js)?')], ['Flutter', W('flutter')], ['플러터', /플러터/], ['Swift', W('swift(?:ui)?')], ['Kotlin', W('kotlin')], ['Node.js', W('node\\.?js')], ['Django', W('django')], ['FastAPI', W('fastapi')],
  ['Spring', W('spring ?boot')], ['AWS', W('aws', '')], ['Google Cloud', W('google cloud|gcp')], ['Azure', W('azure')], ['Firebase', W('firebase')], ['파이어베이스', /파이어베이스/], ['Supabase', W('supabase')],
  ['Vercel', W('vercel')], ['Docker', W('docker')], ['도커', /도커/], ['GitHub', W('github(?! copilot)')], ['깃허브', /깃허브/], ['MySQL', W('mysql')], ['PostgreSQL', W('postgres(?:ql)?')], ['MongoDB', W('mongo ?db')],
  ['Tableau', W('tableau')], ['Power BI', W('power ?bi')], ['Jira', W('jira')], ['Trello', W('trello')], ['Asana', W('asana')], ['HubSpot', W('hubspot')], ['Mailchimp', W('mailchimp')],
  ['TensorFlow', W('tensorflow')], ['PyTorch', W('pytorch')], ['LangChain', W('langchain')], ['Arduino', W('arduino')], ['아두이노', /아두이노/], ['Raspberry Pi', W('raspberry ?pi')], ['라즈베리파이', /라즈베리\s?파이/],
  ['카카오맵 API', /카카오\s?(?:맵|지도)\s?API/i], ['네이버 지도 API', /네이버\s?(?:지도|맵)\s?API/i], ['토스페이먼츠', /토스\s?페이먼츠/], ['포트원', /(?<!서)포트원|아임포트/], ['AutoCAD', W('autocad')], ['오토캐드', /오토캐드/], ['SketchUp', W('sketchup')], ['스케치업', /스케치업/],
];
/* 본문 전체에서 찾을 때는 경쟁사로 더 자주 나오는 판매처 이름을 도구로 세지 않는다(칸 이름으로 찾은 도구 글에서만 쓴다) */
const BODY_SKIP = new Set(['쿠팡']);
function toolNames(text, { body = false } = {}) {
  const t = String(text || '');
  const hits = [];
  for (const [name, re] of TOOLS) {
    if (body && BODY_SKIP.has(name)) continue;
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    let first = -1, count = 0, m;
    while ((m = g.exec(t))) { if (m[0] === '') { g.lastIndex++; continue; } if (first < 0) first = m.index; count++; }
    if (count) hits.push({ name, first, count });
  }
  // 한 도구의 영문과 한글 이름이 함께 나오면 먼저 나온 이름 하나로 센다
  const SAME = [['ChatGPT', '챗GPT'], ['Claude', '클로드'], ['Gemini', '제미나이'], ['Midjourney', '미드저니'], ['Hugging Face', '허깅페이스'], ['Notion', '노션'], ['Figma', '피그마'], ['Canva', '캔바'],
    ['Photoshop', '포토샵'], ['Illustrator', '일러스트레이터'], ['Premiere Pro', '프리미어'], ['After Effects', '애프터 이펙트'], ['DaVinci Resolve', '다빈치 리졸브'], ['CapCut', '캡컷'], ['Lightroom', '라이트룸'],
    ['Blender', '블렌더'], ['Unity', '유니티'], ['Unreal Engine', '언리얼'], ['Excel', '엑셀'], ['Google Sheets', '구글 시트'], ['Google Analytics', '구글 애널리틱스'], ['Slack', '슬랙'], ['Discord', '디스코드'],
    ['WordPress', '워드프레스'], ['Shopify', '쇼피파이'], ['YouTube', '유튜브'], ['Instagram', '인스타그램'], ['TikTok', '틱톡'], ['Python', '파이썬'], ['React', '리액트'], ['Flutter', '플러터'],
    ['Firebase', '파이어베이스'], ['Docker', '도커'], ['GitHub', '깃허브'], ['Arduino', '아두이노'], ['Raspberry Pi', '라즈베리파이'], ['AutoCAD', '오토캐드'], ['SketchUp', '스케치업']];
  for (const [a, b] of SAME) {
    const x = hits.find(h => h.name === a), y = hits.find(h => h.name === b);
    if (x && y) { const keep = x.first <= y.first ? x : y, drop = keep === x ? y : x; keep.count += drop.count; hits.splice(hits.indexOf(drop), 1); }
  }
  return hits.sort((a, b) => b.count - a.count || a.first - b.first).slice(0, MAX.tools).map(h => h.name);
}

module.exports = { planFor, planById, noPlan, planDirs, aboutFromRead, toolNames, labelKey, fieldOf, bizName, clip, KEYS, _cache: cache };
