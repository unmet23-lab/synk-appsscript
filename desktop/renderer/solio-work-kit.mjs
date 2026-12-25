/* 솔리오 「가게 업무」의 그리기 도구와 요청 줄(2026-12-22).
   화면은 자료에서 마디 나무를 만들고(h), patch가 지금 화면에서 달라진 곳만 고친다. 그래서 다시 그려도 적던 칸, 스크롤, 초점이 그대로 남는다.
   누르면 할 일은 나무의 act에 값으로 적고, 방(solio-work-room.mjs) 한 곳에서 받아 처리한다 */
import { readWork } from './solio-work-model.mjs';

const SVG = 'http://www.w3.org/2000/svg';
const OWN = new Set(['key', 'cls', 'act', 'menu', 'value', 'checked', 'style']);
const kept = new WeakMap();

export const h = (tag, props, ...kids) => ({ tag, props: props || {}, kids: kids.flat(9).filter(k => k !== null && k !== undefined && k !== false && k !== '') });
/* 숫자만 숫자 글꼴로 세운다 */
export const T = text => String(text ?? '').split(/([-−]?\d[\d,.:/%]*\d|\d)/).map((s, i) => (i % 2 ? h('span', { cls: 'nm' }, s) : s)).filter(Boolean);
export const icon = kind => h('svg', { cls: `ic ${kind}`, viewBox: '0 0 12 12', width: '12', height: '12', 'aria-hidden': 'true' }, h('path', { d: ICONS[kind], fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
const ICONS = Object.freeze({ right: 'M4.5 2.5 8 6l-3.5 3.5', down: 'M2.5 4.5 6 8l3.5-3.5', back: 'M7.5 2.5 4 6l3.5 3.5', check: 'M2.4 6.4 5 9l4.8-5.6', plus: 'M6 2v8M2 6h8', close: 'M3 3l6 6M9 3 3 9' });

/* 목록에 선 줄의 마디. 고른 줄이 목록에 없으면(새 견적, 새로 만들기) 첫 줄이 Tab을 받는다 */
export function rowsIn(kids, out = []) { for (const n of [kids].flat(9)) if (n && typeof n === 'object') { if (n.props['data-row'] !== undefined) out.push(n); else rowsIn(n.kids, out); } return out; }
export function roving(kids) { const rows = rowsIn(kids); if (rows.length && !rows.some(r => r.props.tabindex === '0')) rows[0].props.tabindex = '0'; return kids; }

export const propsOf = el => kept.get(el)?.props || null;
export const actOf = el => propsOf(el)?.act || null;

/* 이 방의 이름은 앱의 다른 스타일과 겹치지 않게 모두 wk-로 시작한다 */
const names = cls => cls.split(' ').filter(Boolean).map(x => `wk-${x}`).join(' ');
function dress(el, was, now) {
  if (was.cls !== now.cls) { if (now.cls) el.setAttribute('class', names(now.cls)); else el.removeAttribute('class'); }
  for (const k of new Set([...Object.keys(was), ...Object.keys(now)])) {
    if (OWN.has(k) || was[k] === now[k]) continue;
    const v = now[k];
    if (v === undefined || v === null || v === false) el.removeAttribute(k); else el.setAttribute(k, v === true ? '' : String(v));
  }
  const a = was.style || {}, b = now.style || {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[k] !== b[k]) { if (b[k] === undefined) el.style.removeProperty(k); else el.style.setProperty(k, String(b[k])); }
}
/* 값은 다를 때만 넣는다. 같은 값을 다시 넣으면 커서가 끝으로 튀고 한글 조합이 끊긴다. 금액은 적지 않을 때만 쉼표를 넣어 보인다 */
const comma = s => (/^-?\d{4,13}$/.test(s) ? Number(s).toLocaleString('ko-KR') : s), bare = s => String(s).replace(/[,\s]/g, '');
function fill(el, now) {
  if ('value' in now) {
    const raw = String(now.value ?? ''), on = now['data-n'] && el.ownerDocument.activeElement === el, v = now['data-n'] && !on ? comma(bare(raw)) : raw;
    if (el.value !== v && !(on && bare(el.value) === bare(raw))) el.value = v;
  }
  if ('checked' in now && el.checked !== !!now.checked) el.checked = !!now.checked;
}
function build(doc, node, ns) {
  const space = node.tag === 'svg' ? SVG : ns, el = space ? doc.createElementNS(space, node.tag) : doc.createElement(node.tag);
  dress(el, {}, node.props);
  sync(doc, el, node.kids, space);
  fill(el, node.props);
  kept.set(el, { tag: node.tag, key: node.props.key, props: node.props });
  return el;
}
function sync(doc, el, kids, ns) {
  const old = [...el.childNodes], used = new Set(), want = [], byKey = new Map();
  for (const n of old) { const key = kept.get(n)?.key; if (key !== undefined) byKey.set(key, n); }
  const loose = (type, tag) => old.find(n => !used.has(n) && n.nodeType === type && (type === 3 || (kept.get(n)?.key === undefined && kept.get(n)?.tag === tag)));
  for (const k of kids) {
    let n;
    if (typeof k !== 'object') {
      n = loose(3);
      if (!n) n = doc.createTextNode(String(k)); else if (n.data !== String(k)) n.data = String(k);
    } else {
      n = k.props.key !== undefined ? byKey.get(k.props.key) : loose(1, k.tag);
      if (n && (used.has(n) || kept.get(n)?.tag !== k.tag)) n = null;
      if (!n) n = build(doc, k, ns);
      else {
        const was = kept.get(n);
        dress(n, was.props, k.props);
        sync(doc, n, k.kids, k.tag === 'svg' ? SVG : ns);
        fill(n, k.props);
        kept.set(n, { tag: k.tag, key: k.props.key, props: k.props });
      }
    }
    used.add(n);
    want.push(n);
  }
  for (const n of old) if (!used.has(n) && n.parentNode === el) el.removeChild(n);
  let at = el.firstChild;
  for (const n of want) { if (n === at) at = at.nextSibling; else el.insertBefore(n, at); }
}
/* 옮겨 앉은 칸에서 초점이 빠졌으면 돌려준다 */
export function patch(doc, host, kids) {
  const on = doc.activeElement, mine = on && on !== host && host.contains(on);
  sync(doc, host, h('', null, kids).kids, '');
  if (mine && host.contains(on) && doc.activeElement !== on) on.focus?.({ preventScroll: true });
}

/* ── 자주 쓰는 마디 ── */
/* 단추. 뜻이 바뀐 단추는 새 단추로 선다(누르던 Enter가 다음 일까지 적지 않게) */
export const btn = (label, act, o = {}) => h('button', { type: 'button', key: o.key || `b:${act.do}:${act.to || act.panel || act.result || act.id || ''}`, cls: ['b', o.go && 'go', o.small && 'sm', o.text && 'tx', o.cls].filter(Boolean).join(' '), act,
  'aria-disabled': o.off ? 'true' : undefined, 'aria-expanded': o.expanded === undefined ? undefined : String(o.expanded), 'aria-pressed': o.pressed === undefined ? undefined : String(o.pressed), 'aria-label': o.say, 'aria-haspopup': o.menu ? 'menu' : undefined }, label && h('span', null, T(label)), o.icon && icon(o.icon));
export const rowTable = rows => rows.length ? h('dl', { cls: 'tab' }, rows.map(([a, b, tone], i) => h('div', { key: `t${i}`, cls: tone || undefined }, h('dt', null, T(a)), h('dd', null, T(b))))) : null;
export const sub = text => h('h3', { cls: 'sec' }, text);
export const para = (text, cls = 'p') => (text ? h('p', { cls }, T(text)) : null);
export const lines = (text, cls = 'p') => String(text || '').split('\n').filter(s => s.trim()).map((s, i) => h('p', { key: `l${i}`, cls }, T(s.trim())));
/* 적는 칸. at은 「폼 이름|칸 이름」이고, 방이 그 자리에 값을 쥔다. 숫자는 천 단위 쉼표가 들어갈 자리만큼 더 적을 수 있다 */
export function field(at, label, value, o = {}) {
  const common = { 'data-f': at, 'data-n': o.num ? '1' : undefined, value, placeholder: o.hint, maxlength: o.max && o.num ? o.max + Math.floor((o.max - 1) / 3) : o.max, 'aria-invalid': o.bad ? 'true' : undefined, 'aria-describedby': o.note ? `n-${at}` : undefined, list: o.list || undefined, disabled: !!o.off, autocomplete: 'off', spellcheck: 'false' };
  const box = o.options ? h('select', { 'data-f': at, value, 'aria-describedby': common['aria-describedby'] }, o.options.map(([v, t]) => h('option', { key: v, value: v }, t)))
    : o.rows ? h('textarea', { ...common, rows: o.rows })
      : h('input', { ...common, type: o.type || 'text', inputmode: o.num || o.digits ? 'numeric' : undefined, min: o.min, max: o.type === 'date' ? o.until : undefined, cls: o.num || o.digits ? 'num' : undefined });
  return h('label', { key: `f:${at}`, cls: ['f', o.wide && 'wide', o.unit && 'unit'].filter(Boolean).join(' ') }, h('span', { cls: 'f-l' }, label), o.unit ? h('span', { cls: 'f-u' }, box, h('i', { 'aria-hidden': 'true' }, o.unit)) : box, o.note && h('span', { cls: 'f-n', id: `n-${at}` }, T(o.note)));
}
export const tick = (at, label, on, o = {}) => h('label', { key: `f:${at}`, cls: `ck${on ? ' on' : ''}${o.off ? ' off' : ''}` }, h('input', { type: 'checkbox', 'data-f': at, checked: on, disabled: !!o.off }), h('i', { 'aria-hidden': 'true' }, icon('check')), h('span', null, T(label)));

/* 목록의 한 줄과 묶음, 자세히의 머리, 복사할 글. 네 탭이 같은 것을 쓴다 */
export const listRow = (l, on) => h('button', { type: 'button', key: `r:${l.id}`, cls: ['row', on && 'on', l.quiet && 'quiet'].filter(Boolean).join(' '), act: { do: 'select', id: l.id }, menu: true, 'data-row': l.id, 'aria-current': on ? 'true' : undefined, tabindex: on ? '0' : '-1' },
  h('i', { cls: `dot ${l.tone || ''}`.trim(), 'aria-hidden': 'true' }), h('span', { cls: 'rt' }, h('b', null, T(l.title)), l.sub && h('span', null, T(l.sub))),
  l.right || l.note ? h('span', { cls: 'rr' }, l.right && h('b', null, T(l.right)), l.note && h('span', null, T(l.note))) : null);
export const listGroup = (key, title, rows, o = {}) => (rows.length ? h('section', { key: `g:${key}`, cls: 'grp' }, title && h('h3', null, title, o.count === false ? null : h('span', { cls: 'nm' }, String(rows.length))), rows) : null);
export const headOf = (kicker, title, lead) => h('header', { key: 'head', cls: 'hd' }, kicker && h('p', { cls: 'kk' }, kicker), h('h2', { tabindex: '-1', 'data-head': '' }, T(title)), para(lead, 'ld'));
/* 복사할 글. act를 주면 이름 옆에 「글 복사」가 선다. 이 글을 복사하는 것이 지금 할 일이면 노란 단추가 위에 따로 있으니 주지 않는다 */
export const draftBox = (d, act = null) => h('section', { key: `d:${d.label}`, cls: 'dr' }, act ? h('div', { cls: 'ln' }, h('h3', { cls: 'sec' }, d.label), btn('글 복사', act, { small: true, text: true, key: 'b:draft' })) : h('h3', { cls: 'sec' }, d.label), h('div', { cls: 'txt', 'data-draft': '' }, d.text));
export const acts = (...kids) => h('div', { key: 'do', cls: 'do' }, kids);
/* 누르면 그 자리로 가는 한 줄. 왼쪽은 이름, 오른쪽은 짧은 말 */
export const linkRow = (key, left, right, act) => h('button', { type: 'button', key, cls: 'lk', act }, h('span', null, T(left)), h('span', null, T(right)));
/* 휴대폰 카메라가 읽는 그림. 밤 화면에서도 흰 바탕이어야 읽힌다 */
export const qrBox = (path, size, label) => h('svg', { key: 'qr', cls: 'qr', viewBox: `0 0 ${size} ${size}`, role: 'img', 'aria-label': label, 'shape-rendering': 'crispEdges' }, h('rect', { width: String(size), height: String(size), fill: '#ffffff' }), h('path', { d: path, fill: '#0a0a0a' }));

/* ── 요청 줄 ──
   카드 쪽 요청과 주문 쪽 요청을 한 줄로 차례대로 보낸다. 판 번호(revision)는 바로 앞 답의 것을 쓰고, 가게(shop)는 누른 순간의 것을 싣는다.
   「자료가 바뀌었습니다」(STALE)는 저장하기 전에만 나오므로, 새로 읽어 대상이 누를 때와 같으면 한 번만 다시 보낸다. 다르면 보내지 않고 알린다.
   새로 읽는 동안 누른 일은 읽고 나면 판이 맞아 STALE이 나지 않는다. 그래서 보내기 전에 같은 것을 먼저 본다 */
const GONE = new Set(['AUTH_CHANGED', 'SIGN_IN_REQUIRED']);
const fault = (code, message) => Object.assign(new Error(message), { code }), changed = () => fault('CHANGED', '그사이 자료가 바뀌었습니다. 확인하고 다시 눌러 주세요.');
export function createWorkLine({ api, onChange = () => {}, onGone = () => {} } = {}) {
  let data = null, model = null, gen = 0, tail = Promise.resolve(), busy = 0, reads = 0;
  const work = () => readWork(model);
  async function ask(input) {
    const mine = gen, res = await Promise.resolve().then(() => (input ? api().run(input) : api().snapshot())).catch(() => ({ ok: false, code: 'BRIDGE', message: '가게 업무를 읽지 못했습니다. 잠시 뒤 다시 눌러 주세요.' }));
    if (mine !== gen) throw fault('LATE', '');
    if (res?.ok) return res;
    const code = res?.code || 'FAILED';
    if (GONE.has(code)) { reset(); onGone(code); }
    throw fault(code, res?.message || '요청을 처리하지 못했습니다. 다시 눌러 주세요.');
  }
  function take(res) {
    if (res.data) data = res.data;
    if (res.revision && data) data = { ...data, revision: res.revision };
    if (res.model) model = res.model;
    onChange({ data, model });
    return res;
  }
  const studio = (cmd, value, shop) => ask({ revision: data?.revision, action: 'studio', payload: JSON.stringify({ cmd, value, ...(shop ? { shop } : {}) }) });
  async function reload() {
    take(await ask());
    return take(await studio('open', {}));
  }
  function line(fn) {
    const mine = gen, next = tail.then(() => { if (mine !== gen) throw fault('LATE', ''); return fn(); });
    busy++;
    const done = () => { if (mine === gen) busy--; };
    tail = next.then(done, done);
    return next;
  }
  function read(fn) { const mine = gen, next = line(fn), done = () => { if (mine === gen) reads--; }; reads++; next.then(done, done); return next; }
  function reset() { gen++; data = null; model = null; tail = Promise.resolve(); busy = reads = 0; }
  return {
    get data() { return data; }, get model() { return model; }, get busy() { return busy > 0; }, work,
    /* 오늘 목록이 이미 읽어 둔 자료로 시작한다. 판이 낡았으면 아래 open이 새로 읽는다 */
    seed(next) { if (next?.revision && !data) data = next; },
    reset,
    open: () => read(async () => {
      if (!data) return reload();
      try { return take(await studio('open', {})); } catch (e) { if (e.code !== 'STALE') throw e; return reload(); }
    }),
    reload: () => read(reload),
    /* 휴대폰 연결이 어디까지 왔는지 묻는 일은 장부를 바꾸지 않는다. 저장을 기다리지 않게 줄 밖에서 바로 묻는다 */
    pair: async value => (await ask({ revision: data?.revision, action: 'studio', payload: JSON.stringify({ cmd: 'pair', value }) })).response || {},
    /* look: 누른 대상만 골라 내는 함수. 판이 바뀌었을 때 그 대상이 그대로인지 본다. again: 다시 보내도 되는 일인가(파일을 만드는 일은 아니다) */
    studio(cmd, value = {}, { look = null, again = true } = {}) {
      const shop = model?.shop, seen = look ? JSON.stringify(look(work()) ?? null) : '', early = reads > 0 && !!model, same = () => model?.shop === shop && (!look || JSON.stringify(look(work()) ?? null) === seen);
      return line(async () => {
        if (early && !same()) throw changed();
        try { return take(await studio(cmd, value, shop)); } catch (e) {
          if (e.code !== 'STALE') throw e;
          await reload();
          if (!again || !same()) throw changed();
          return take(await studio(cmd, value, shop));
        }
      });
    },
    /* 카드 쪽 일(고르기, 달, 폴더, 저장). 끝나면 주문도 새로 받아 두 자료를 같은 판으로 맞춘다 */
    ops(action, extra = {}, { look = null, again = true } = {}) {
      const seen = look ? JSON.stringify(look(data) ?? null) : '', early = reads > 0 && !!data, same = () => !look || JSON.stringify(look(data) ?? null) === seen;
      return line(async () => {
        if (early && !same()) throw changed();
        let res;
        try { res = await ask({ action, ...extra, revision: data?.revision }); } catch (e) {
          if (e.code !== 'STALE') throw e;
          await reload();
          if (!again || !same()) throw changed();
          res = await ask({ action, ...extra, revision: data?.revision });
        }
        take(res);
        try { take(await studio('open', {})); } catch (e) { if (e.code !== 'STALE') throw e; await reload(); }
        return res;
      });
    },
  };
}
