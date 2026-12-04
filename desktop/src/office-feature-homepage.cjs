'use strict';
/*
 * 「홈페이지 제작」(유료 4, 12-04). 확정한 브랜드 가이드와 사업계획서를 이어받아 자립형 한 장(index.html) 초안 둘을 만든다.
 * - 저장: features/homepage/<부서>/ 아래 list.json(사실 정보 · 고른 초안 · 브랜드 쓰기 · 최신 번호. 이것 하나가 정본이다), reads/<번호>.json(최신 8개, 초안마다 다듬은 문구).
 * - HTML은 저장하지 않고 지금 사실 정보와 브랜드로 매번 짓는다. 그래서 미리보기와 저장한 파일이 늘 같다.
 * - 개발부 지침 homepage/SKILL.md 1~6조: 받지 않은 사실은 「(… 알려 주세요)」 자리로 두고, 바깥 주소의 스크립트 · 글꼴 · 그림을 쓰지 않으며, 실제로 받을 곳이 있을 때만 연락 단추를 만든다.
 */
const path = require('node:path');
const C = require('./office-feature-common.cjs');
const {fail, lineOk, hexOf, only, plainObject, readIdOk} = C;

const id = 'homepage';
const KEEP = 8;
const FACTS = Object.freeze({brandName: 60, tagline: 120, summary: 600, hours: 200, address: 200, contactLink: 400, contactLabel: 40});
const ITEM_MAX = 6, ITEM_LEN = 120;
const COPY = Object.freeze({headline: 120, intro: 600, action: 40});
const VARIANTS = Object.freeze([{id: 'a', variant: 'editorial', label: '조용한 에디토리얼'}, {id: 'b', variant: 'product', label: '선명한 프로덕트'}]);
/* 사실 항목마다 주석 이름과 빈자리 글 */
const MISSING = Object.freeze({brandName: ['상호', '상호를'], tagline: ['한 줄 소개', '한 줄 소개를'], summary: ['하는 일 소개', '하는 일을'], offerItems: ['메뉴와 상품', '메뉴나 상품을'],
  hours: ['영업시간', '영업시간을'], address: ['주소', '주소를'], contactLink: ['연락 방법', '연락 방법을']});
const hole = key => `「(${MISSING[key][1]} 알려 주세요)」`;
const dirOf = ctx => ctx.store.dir(ctx.member, id, ctx.dept.id);

/* 연락 링크: https 주소, mailto:, tel:만. 그 밖의 꼴(javascript: 등)은 null. preload의 officeHomeContact와 같은 규칙이다 */
const DOMAIN_HOST = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.(?:[a-z]{2,63}|xn--[a-z0-9](?:[a-z0-9-]{0,57}[a-z0-9])?)$/i;
/* 전화번호: 숫자 3~15개, 끝은 숫자나 닫는 괄호, 겹친 구분자와 짝 없는 괄호는 안 된다 */
function phoneOk(v) {
  if (!/^\+?\d[\d ().-]{1,30}$/.test(v) || !/[\d)]$/.test(v) || /[-. ]{2}|\(\D|\D\)/.test(v)) return false;
  if (!/^[^()]*(?:\([^()]*\)[^()]*)*$/.test(v)) return false;
  const n = v.replace(/\D/g, '').length;
  return n >= 3 && n <= 15;
}
function safeContact(value) {
  if (typeof value !== 'string' || value.length > FACTS.contactLink || C.CONTROL_LINE.test(value)) return null;
  const s = value.trim();
  if (/^tel:/i.test(s)) return phoneOk(s.slice(4)) ? 'tel:' + s.slice(4) : null;
  if (/^mailto:/i.test(s)) { const m = /^mailto:[A-Z0-9_+-]+(?:\.[A-Z0-9_+-]+)*@([^@]+)$/i.exec(s); return m && DOMAIN_HOST.test(m[1]) ? 'mailto:' + s.slice(7) : null; }
  if (!/^https:\/\//i.test(s) || /[\s<>"'`\\\u200c\u200d]/.test(s)) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && !u.username && !u.password && DOMAIN_HOST.test(u.hostname) && u.href.length <= FACTS.contactLink ? u.href : null;
  } catch { return null; }
}
const defaultAction = link => (link?.startsWith('tel:') ? '전화하기' : link?.startsWith('mailto:') ? '메일 보내기' : '문의하기');
const ESC = Object.freeze({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;'});
const esc = v => String(v ?? '').replace(/[&<>"'`]/g, c => ESC[c]);

// ───────────── 저장 ─────────────

const emptyFacts = () => ({brandName: '', tagline: '', summary: '', offerItems: [], hours: '', address: '', contactLink: '', contactLabel: ''});
const emptyList = () => ({v: 1, facts: emptyFacts(), selected: null, latestReadId: null, lastGeneratedAt: null, useBrandGuide: true});
const itemsOk = v => Array.isArray(v) && v.length <= ITEM_MAX && v.every(x => lineOk(x, ITEM_LEN));
const factsOk = f => plainObject(f) && Object.entries(FACTS).every(([k, n]) => lineOk(f[k], n)) && itemsOk(f.offerItems) && (f.contactLink === '' || !!safeContact(f.contactLink));
const validList = v => plainObject(v) && v.v === 1 && factsOk(v.facts) && typeof v.useBrandGuide === 'boolean' && (v.latestReadId == null || readIdOk(v.latestReadId)) && (v.lastGeneratedAt == null || Number.isFinite(v.lastGeneratedAt)) &&
  (v.selected === null || (plainObject(v.selected) && readIdOk(v.selected.readId) && ['a', 'b'].includes(v.selected.optionId)));
const validRead = r => plainObject(r) && r.v === 1 && readIdOk(r.id) && Number.isFinite(r.at) && Array.isArray(r.options) && r.options.length === 2 &&
  r.options.every((o, i) => plainObject(o) && o.id === VARIANTS[i].id && o.variant === VARIANTS[i].variant && [0, 1, 2].includes(o.layout) && plainObject(o.copy) && Object.entries(COPY).every(([k, n]) => lineOk(o.copy[k], n)));
async function loadList(store, dir) {
  const v = await store.readJson(path.join(dir, 'list.json'), {missing: emptyList()});
  // 옛 저장본의 잘못된 연락처 하나 때문에 나머지 정보를 버리지 않는다. 그 칸만 비운다
  const f = v?.facts;
  if (plainObject(f) && lineOk(f.contactLink, FACTS.contactLink) && !safeContact(f.contactLink)) f.contactLink = '';
  if (!validList(v)) throw fail('BROKEN');
  v.latestReadId ??= null; // 이 칸이 없던 저장본
  v.lastGeneratedAt ??= null;
  return v;
}
/* 지금 보는 초안. 화면과 저장 파일이 모두 이것을 쓴다. 고른 초안이 먼저이고, 없으면 커밋된 최신 이력의 첫째다 */
async function activeRead(store, dir, io, list) {
  const picked = list.selected && await C.readOne(store, dir, io, list.selected.readId, validRead);
  if (picked) return {read: picked, optionId: list.selected.optionId};
  // 고른 초안이 곧 최신이면 같은 파일을 다시 읽지 않는다. 다시 읽어 첫째로 바꾸면 화면과 저장 파일이 달라진다
  if (list.selected?.readId === list.latestReadId) return null;
  const read = await C.committedRead(store, dir, io, list.latestReadId, validRead);
  return read ? {read, optionId: 'a'} : null;
}
/* 초안에 쓰는 사실: 손님이 적은 칸이 먼저, 빈 칸은 브랜드 가이드와 사업계획서. 주소 · 영업시간 · 연락처는 손님이 적은 것만 쓴다 */
function factsNow(list, plan, brand) {
  const f = list.facts;
  const summary = [...plan.overview.slice(0, 1), ...plan.differentiators.slice(0, 2)].map(s => s.replace(/[.。]+$/, '')).join('. ') || plan.industry.join(', ');
  return {...f, offerItems: f.offerItems.length ? f.offerItems.slice() : plan.products.slice(0, ITEM_MAX).map(x => x.slice(0, ITEM_LEN)),
    brandName: f.brandName || brand?.name || '', tagline: f.tagline || brand?.slogan || '', summary: f.summary || summary.slice(0, FACTS.summary)};
}
async function material(ctx, list) {
  const plan = await C.planFacts(ctx);
  const brand = list.useBrandGuide ? await require('./office-feature-branding.cjs').latestBrandGuide(ctx) : null;
  return {plan, brand, facts: factsNow(list, plan, brand)};
}

// ───────────── HTML ─────────────

const BASE = Object.freeze({
  editorial: {background: '#F5F2EB', text: '#1D1B18', accent: '#7A3B2C', support: '#6B655B', display: 'MaruBuri', body: 'Pretendard'},
  product: {background: '#0B0C0F', text: '#F4F5F7', accent: '#5B93FF', support: '#9AA1AE', display: 'SUIT', body: 'Pretendard'},
});
const fontName = v => (typeof v === 'string' ? v.replace(/[^A-Za-z0-9가-힣 _-]/g, '').trim().slice(0, 40) : '');
/* 브랜드 색을 쓰되 읽히지 않는 글자색은 검정이나 흰색으로 바꾼다 */
function lookOf(brand, variant) {
  const base = BASE[variant], hex = role => hexOf((Array.isArray(brand?.palette) ? brand.palette : []).find(p => p?.role === role)?.hex) || base[role];
  const ink = on => (C.contrast(on, '#FFFFFF') >= C.contrast(on, '#000000') ? '#FFFFFF' : '#000000'); // 둘 가운데 하나는 늘 4.5를 넘는다
  const readable = (wanted, on) => (C.contrast(wanted, on) >= 4.5 ? wanted : ink(on));
  const background = hex('background'), accent = hex('accent'), text = readable(hex('text'), background);
  return {background, text, accent, onAccent: ink(accent), support: readable(hex('support'), background), accentText: C.contrast(accent, background) >= 4.5 ? accent : text,
    display: fontName(brand?.fonts?.display) || base.display, body: fontName(brand?.fonts?.body) || base.body};
}
const HERO = Object.freeze(['', '.hero{text-align:center}.hero .intro{margin-inline:auto}', '@media(min-width:900px){.hero{display:grid;grid-template-columns:1.4fr 1fr;column-gap:48px;align-items:end}.hero h1{grid-column:1/-1}.hero .cta{justify-self:end}}']);
/* facts: factsNow의 결과, brand: 브랜드 가이드 또는 null, variant: 'editorial' | 'product', copy: 다듬은 문구(빈 칸은 사실에서) */
function buildHomepageHtml(facts, brand, variant, {copy = {}, layout = 0} = {}) {
  const kind = variant === 'product' ? 'product' : 'editorial', f = {...emptyFacts(), ...(plainObject(facts) ? facts : {})}, look = lookOf(brand, kind);
  const line = v => (typeof v === 'string' ? v.trim() : '');
  // 빈 사실은 자리표시로 두고, 검증이 셀 수 있게 이름을 단다
  const spot = (key, value) => (line(value) ? esc(line(value)) : `<span class="todo" data-missing="${key}">${esc(hole(key))}</span>`);
  const note = key => `<!-- 여기를 바꾸세요: ${MISSING[key][0]} -->`;
  const items = (Array.isArray(f.offerItems) ? f.offerItems : []).map(line).filter(Boolean).slice(0, ITEM_MAX);
  const link = safeContact(f.contactLink), name = line(f.brandName);
  const title = [name, line(f.tagline)].filter(Boolean).join(' | ') || hole('brandName');
  const action = line(copy.action) || line(f.contactLabel) || defaultAction(link);
  const cta = link ? `<a class="cta" href="${esc(link)}"${link.startsWith('https:') ? ' rel="noopener"' : ''}>${esc(action)}</a>` : `<p class="todo" data-missing="contactLink">${esc(hole('contactLink'))}</p>`;
  const offers = items.length ? `<ul class="offers">\n${items.map(x => `          <li>${esc(x)}</li>`).join('\n')}\n        </ul>` : `<p class="todo" data-missing="offerItems">${esc(hole('offerItems'))}</p>`;
  const css = kind === 'editorial'
    ? '.hero{padding:clamp(72px,14vw,180px) 0 clamp(48px,9vw,120px)}h1{font-weight:400;font-size:clamp(34px,7vw,76px);letter-spacing:-.02em}section{display:grid;gap:20px;padding:clamp(40px,7vw,88px) 0}@media(min-width:760px){section{grid-template-columns:200px minmax(0,1fr)}}'
    : '.hero{padding:clamp(56px,10vw,136px) 0 clamp(40px,7vw,88px)}h1{font-weight:700;font-size:clamp(36px,8vw,84px);letter-spacing:-.035em}section{display:grid;gap:18px;padding:clamp(32px,5vw,64px) 0}.offers{display:grid;gap:0 32px}@media(min-width:760px){.offers{grid-template-columns:1fr 1fr}}';
  return `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(line(copy.intro) || line(f.summary) || line(f.tagline))}">
  <style>
    :root{--bg:${look.background};--ink:${look.text};--accent:${look.accent};--on-accent:${look.onAccent};--accent-ink:${look.accentText};--sub:${look.support};--line:color-mix(in srgb,var(--ink) 18%,transparent)}
    *{box-sizing:border-box}
    html{-webkit-text-size-adjust:100%}
    body{margin:0;background:var(--bg);color:var(--ink);font:400 17px/1.7 "${look.body}","Apple SD Gothic Neo","Malgun Gothic",sans-serif;word-break:keep-all;overflow-wrap:anywhere}
    .wrap{width:min(1080px,100%);margin:0 auto;padding:0 clamp(20px,5vw,48px)}
    header{padding:24px 0;border-bottom:1px solid var(--line);font-weight:600}
    h1,h2{margin:0;font-family:"${look.display}","Apple SD Gothic Neo","Malgun Gothic",sans-serif;line-height:1.2}
    h2{font-size:18px;font-weight:600;color:var(--accent-ink)}
    p{margin:0}
    .intro{margin-top:24px;max-width:36em;font-size:clamp(17px,2vw,20px)}
    .cta{display:inline-flex;align-items:center;min-height:52px;margin-top:32px;padding:12px 28px;border-radius:999px;background:var(--accent);color:var(--on-accent);font-weight:600;text-decoration:none}
    section{border-top:1px solid var(--line)}
    .offers{list-style:none;margin:0;padding:0}
    .offers li{padding:16px 0;border-bottom:1px solid var(--line)}
    dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:12px 24px;margin:0}
    dt{color:var(--sub)}
    dd{margin:0}
    .todo{color:var(--sub)}
    .hero p.todo{margin-top:32px}
    footer{padding:32px 0 56px;border-top:1px solid var(--line);color:var(--sub);font-size:15px}
    ${css}${HERO[layout] || ''}
  </style>
</head>
<body>
  <div class="wrap">
    ${note('brandName')}
    <header>${spot('brandName', name)}</header>
    <main>
      <div class="hero">
        ${note('tagline')}
        <h1>${line(copy.headline) ? esc(line(copy.headline)) : spot('tagline', f.tagline)}</h1>
        ${note('summary')}
        <p class="intro">${line(copy.intro) ? esc(line(copy.intro)) : spot('summary', f.summary)}</p>
        ${note('contactLink')}
        ${cta}
      </div>
      <section>
        <h2>메뉴와 상품</h2>
        ${note('offerItems')}
        ${offers}
      </section>
      <section>
        <h2>시간과 오시는 길</h2>
        <dl>
          ${note('hours')}
          <dt>영업시간</dt><dd>${spot('hours', f.hours)}</dd>
          ${note('address')}
          <dt>주소</dt><dd>${spot('address', f.address)}</dd>
        </dl>
      </section>
    </main>
    <footer>${spot('brandName', name)}</footer>
  </div>
</body>
</html>
`;
}

const VOID = new Set(['meta', 'br', 'hr', 'img', 'input', 'link', 'source', 'area', 'base', 'col', 'embed', 'track', 'wbr']);
const OUTSIDE = new Set(['iframe', 'object', 'embed', 'link', 'base', 'form', 'img', 'video', 'audio', 'source']);
const unescapeAttr = s => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#96;/g, '`').replace(/&amp;/g, '&');
/* 만든 HTML을 스스로 다시 본다: 글자 꼴 · 폭 · 바깥 스크립트 · 안 닫힌 태그 · 위험한 주소 · 빈 사실 */
function validateHomepageHtml(html) {
  const s = typeof html === 'string' ? html : '', problems = new Set(), missing = new Set();
  if (!/<meta charset="utf-8">/i.test(s)) problems.add('charset');
  if (!/<meta name="viewport" content="width=device-width, initial-scale=1">/i.test(s)) problems.add('viewport');
  if (/<script\b/i.test(s)) problems.add('script');
  const bare = s.replace(/<!--[\s\S]*?-->/g, '').replace(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi, (_, css) => { if (/@import|url\(/i.test(css)) problems.add('external'); return ''; });
  const stack = [];
  for (const m of bare.matchAll(/<(\/?)([a-z][a-z0-9]*)\b((?:"[^"]*"|'[^']*'|[^"'>])*)>/gi)) {
    const tag = m[2].toLowerCase();
    // 속성을 이름과 값으로 나눠 본다. 값 안의 글(소개 글의 src= 같은 말)은 속성으로 읽지 않는다
    for (const x of (m[3] || '').matchAll(/([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g)) {
      const key = x[1].toLowerCase(), value = unescapeAttr(x[2] ?? x[3] ?? x[4] ?? '');
      if (key.startsWith('on')) problems.add('handler');
      if (['href', 'src', 'srcset', 'action', 'formaction', 'data', 'poster', 'xlink:href'].includes(key) && (tag !== 'a' || key !== 'href' || !safeContact(value))) problems.add('link');
      if (key === 'data-missing' && Object.hasOwn(MISSING, value)) missing.add(value);
    }
    if (OUTSIDE.has(tag)) problems.add('external');
    if (VOID.has(tag)) continue;
    if (!m[1]) stack.push(tag);
    else if (stack.at(-1) === tag) stack.pop();
    else problems.add('unclosed');
  }
  if (stack.length || !/<\/html>\s*$/i.test(s)) problems.add('unclosed');
  return {ok: !problems.size, problems: [...problems], charset: !problems.has('charset'), viewport: !problems.has('viewport'), noScript: !problems.has('script'), closed: !problems.has('unclosed'), missingFields: [...missing]};
}

// ───────────── 화면과 동작 ─────────────

const missingList = facts => Object.keys(MISSING).filter(k => (k === 'offerItems' ? !facts.offerItems.length : k === 'contactLink' ? !safeContact(facts.contactLink) : !facts[k].trim())).map(key => ({key, label: MISSING[key][0]}));
async function snapshot(ctx) {
  const {store, io} = ctx, dir = dirOf(ctx);
  let list, broken = false;
  try { list = await loadList(store, dir); } catch (e) { if (e.code !== 'BROKEN') throw e; list = emptyList(); broken = true; }
  const m = await material(ctx, list), active = await activeRead(store, dir, io, list), read = active?.read || null;
  const options = read ? read.options.map((o, i) => {
    const html = buildHomepageHtml(m.facts, m.brand, o.variant, {copy: o.copy, layout: o.layout}), v = validateHomepageHtml(html);
    return {id: o.id, variant: o.variant, label: VARIANTS[i].label, copy: {...o.copy}, html, ok: v.ok, missingFields: v.missingFields};
  }) : [];
  return {broken, facts: {...list.facts, offerItems: list.facts.offerItems.slice()}, effective: m.facts, missing: missingList(m.facts), useBrandGuide: list.useBrandGuide,
    brand: m.brand ? {name: m.brand.name, slogan: m.brand.slogan, label: m.brand.label, palette: m.brand.palette, fonts: m.brand.fonts} : null, plan: {ready: m.plan.ready},
    read: read ? {id: read.id, at: read.at, options} : null, selected: active?.optionId ?? null,
    lastGeneratedAt: list.lastGeneratedAt ?? null, canSave: typeof ctx.saveFile === 'function'};
}

async function act(ctx) {
  const {store, member, action, io} = ctx;
  const args = plainObject(ctx.args) ? ctx.args : {}, dir = dirOf(ctx), clock = ctx.now || Date.now;
  const current = ctx.current || (() => true), check = () => { if (!current()) throw fail('AUTH_CHANGED'); };
  const withList = work => store.line(member, async () => { check(); const list = await loadList(store, dir); check(); return work(list); });
  const saveList = list => store.writeJson(dir, 'list.json', list, current);
  const target = a => readIdOk(a.readId) && ['a', 'b'].includes(a.optionId);
  switch (action) {
    case 'facts-save': {
      const keys = Object.keys(args);
      if (!keys.length || !only(args, [...Object.keys(FACTS), 'offerItems', 'useBrandGuide'])) return {ok: false, code: 'VALUE'};
      if (Object.keys(FACTS).some(k => args[k] !== undefined && !lineOk(args[k], FACTS[k])) || (args.offerItems !== undefined && !itemsOk(args.offerItems)) || (args.useBrandGuide !== undefined && typeof args.useBrandGuide !== 'boolean')) return {ok: false, code: 'VALUE'};
      if (args.contactLink !== undefined && args.contactLink.trim() && !safeContact(args.contactLink)) return {ok: false, code: 'CONTACT'};
      return store.line(member, async () => {
        check();
        let list;
        try { list = await loadList(store, dir); } catch (e) { if (e.code !== 'BROKEN') throw e; list = emptyList(); }
        check();
        for (const k of Object.keys(FACTS)) if (args[k] !== undefined) list.facts[k] = k === 'contactLink' ? safeContact(args[k]) || '' : args[k].trim();
        if (args.offerItems !== undefined) list.facts.offerItems = args.offerItems.map(x => x.trim()).filter(Boolean);
        if (args.useBrandGuide !== undefined) list.useBrandGuide = args.useBrandGuide;
        await saveList(list);
        return {ok: true};
      });
    }
    case 'generate':
      if (Object.keys(args).length) return {ok: false, code: 'VALUE'};
      return withList(async list => {
        const before = (await activeRead(store, dir, io, list))?.read;
        // 다시 만들면 짜임을 바꾸고, 손님이 다듬은 문구는 그대로 이어 간다
        const options = VARIANTS.map((v, i) => ({id: v.id, variant: v.variant, layout: before ? (before.options[i].layout + 1) % 3 : 0, copy: before ? {...before.options[i].copy} : {headline: '', intro: '', action: ''}}));
        const {at, id: readId} = await C.newReadId(dir, io, clock());
        check();
        // 새 이력은 list.json에 번호를 남겨야 화면에 선다. 그 앞에서 멈추면 앞 초안이 그대로 보인다
        await C.writeRead(store, dir, io, {v: 1, id: readId, at, options}, current);
        list.latestReadId = readId;
        list.lastGeneratedAt = at;
        list.selected = {readId, optionId: list.selected?.optionId || 'a'};
        await saveList(list);
        // 여기서 저장이 끝났다. 정리는 기다림 없이 하고, 못 해도 저장된 결과를 실패로 알리지 않는다
        const protect = [readId, list.selected.readId];
        try { if (C.realIo(io)) C.trimReadsSync(dir, KEEP, current, protect); else await C.trimReads(dir, io, KEEP, current, protect); } catch { /* 다음에 다시 정리한다 */ }
        return {ok: true, readId};
      });
    case 'select':
      if (!only(args, ['readId', 'optionId']) || !target(args)) return {ok: false, code: 'VALUE'};
      return withList(async list => {
        if (!await C.readOne(store, dir, io, args.readId, validRead)) return {ok: false, code: 'NOT_FOUND'};
        list.selected = {readId: args.readId, optionId: args.optionId};
        await saveList(list);
        return {ok: true};
      });
    case 'refine': {
      const keys = Object.keys(COPY).filter(k => args[k] !== undefined);
      if (!only(args, ['readId', 'optionId', ...Object.keys(COPY)]) || !target(args) || !keys.length || !keys.every(k => lineOk(args[k], COPY[k]))) return {ok: false, code: 'VALUE'};
      return withList(async () => {
        const read = await C.readOne(store, dir, io, args.readId, validRead);
        if (!read) return {ok: false, code: 'NOT_FOUND'};
        const o = read.options.find(x => x.id === args.optionId);
        for (const k of keys) o.copy[k] = args[k].trim();
        check();
        await C.writeRead(store, dir, io, read, current);
        return {ok: true};
      });
    }
    case 'export-html': {
      if (Object.keys(args).length) return {ok: false, code: 'VALUE'};
      const made = await store.line(member, async () => {
        check();
        const list = await loadList(store, dir), active = await activeRead(store, dir, io, list);
        if (!active) return null;
        const o = active.read.options.find(x => x.id === active.optionId), m = await material(ctx, list);
        return buildHomepageHtml(m.facts, m.brand, o.variant, {copy: o.copy, layout: o.layout});
      });
      if (!made) return {ok: false, code: 'NOT_SELECTED'};
      const v = validateHomepageHtml(made);
      if (!v.ok) return {ok: false, code: 'HTML'};
      const saved = await C.exportText(ctx, {defaultName: 'index.html', filters: [{name: 'HTML', extensions: ['html']}], data: made});
      return saved.ok ? {...saved, missingFields: v.missingFields} : saved;
    }
    default:
      return {ok: false, code: 'VALUE'};
  }
}

async function run() { throw fail('PROVIDER'); }

module.exports = {id, name: '홈페이지 제작', tier: 'paid', attach: dept => /개발|웹|홈페이지|디자인|마케팅/i.test(dept?.name || ''), snapshot, act, run, buildHomepageHtml, validateHomepageHtml, safeContact};
