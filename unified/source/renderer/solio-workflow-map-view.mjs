/* 솔리오 유료 9(12-04) 「AI 협업 흐름」 지도 그리기. n8n의 흐름 지도, langfuse의 추적 줄, vercel.com/ai의 모델 판을 솔리오 검정 방(#000)에 옮긴다.
   짜임: (계기판이 있는 PC면) 두 탭 「협업 지도와 모델 설정 · 예약 작업 계기판」, 큰 결론 문장, 프리셋 넷과 「기본값 되돌리기」,
   3열 지도(기획과 작성 → 검수 시스템 → 수집 시스템, 1440px은 가로 화살표, 좁은 창은 세로 흐름), 고른 단계의 모델 고르기 판과 예비 모델 줄.
   카드와 모델은 한 번 누르면 바로 바뀐다. 처음 여는 회원에게는 기능 안내 한 장이 먼저 선다. 글은 모두 textContent로 넣는다.
   send({ act, arg }): wf-retry · wf-tab · wf-node · wf-model · wf-preset · wf-reset · tour-done.
   topSlot: 탭 줄 바로 아래에 둘 자리(AI 도구 연결 상태 줄, 2026-12-07). 지도 탭에서만 보이고 계기판 탭에서는 접힌다(계기판은 탭 줄 아래에 바로 선다) */
import { mountFeatureTour } from './solio-feature-tour.mjs';
import { aiRuntimeBar, agoWords } from './solio-oneclick-hub.mjs';

export function mountWorkflowMap(host, { doc = host.ownerDocument || globalThis.document, send = () => {}, topSlot = null } = {}) {
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = String(text); return n; };
  const btn = (text, act, arg = '', cls = '', { pressed = null, off = false, label = null } = {}) => {
    const b = el('button', cls, text); b.type = 'button'; b.dataset.wfAct = act; b.dataset.wfArg = String(arg);
    if (pressed !== null) b.setAttribute('aria-pressed', String(!!pressed));
    if (off) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
    if (label) b.setAttribute('aria-label', label);
    return b;
  };
  const tabsBox = el('div', 'wfm-tabs'), body = el('div', 'wfm'), tourBox = el('div', 'wfm-tour ftour-host');
  tabsBox.setAttribute('role', 'group'); tabsBox.setAttribute('aria-label', '워크플로우 화면');
  const tourView = mountFeatureTour(tourBox, { doc, send: p => send(p) });
  // pendingFocus: 저장하는 동안 막혀 초점을 잃은 단추의 열쇠. 풀리면 그 단추로 초점을 돌려준다
  let key = '', pendingFocus = null;

  const connWord = c => (c === '미연결' ? '구독 미연결' : c);
  function card(c) {
    const b = btn('', 'wf-node', c.id, 'wfm-card' + (c.sel ? ' sel' : '') + (c.warn ? ' warn' : ''), { pressed: c.sel, label: `${c.name}, ${c.model}${c.warn ? ', ' + c.warn : ''}` });
    const top = el('span', 'wfm-ctop'); top.append(el('span', 'wfm-cname', c.name));
    if (c.warn) top.append(el('span', 'wfm-cwarn', c.warn));
    const meta = el('span', 'wfm-cmeta');
    if (c.vendor) meta.append(el('span', '', c.vendor));
    if (c.conn) meta.append(el('span', 'wfm-conn' + (c.conn === '미연결' ? ' off' : ''), connWord(c.conn)));
    b.append(top, el('b', 'wfm-cmodel', c.model), meta);
    if (c.fallback) b.append(el('span', 'wfm-cfb', '예비 ' + c.fallback));
    return b;
  }
  function map(sc) {
    const out = [];
    const h = el('h2', 'wfm-say', sc.say[0]); h.tabIndex = -1; h.dataset.wfHead = '';
    if (sc.say[1]) h.append(el('span', 'wfm-then', sc.say[1]));
    out.push(h);
    if (sc.stage === 'error') {
      const row = el('div', 'wfm-retry');
      row.append(btn(sc.retry?.label || '다시 불러오기', 'wf-retry', '', 'oss-ghost', { off: !!sc.retry?.off }));
      out.push(row);
    }
    if (sc.stage !== 'ready') return out;
    const pre = el('div', 'wfm-presets');
    const tr = el('div', 'wfm-track'); tr.setAttribute('role', 'group'); tr.setAttribute('aria-label', '한 번에 바꾸는 구성');
    for (const p of sc.presets) tr.append(btn(p.label, 'wf-preset', p.id, '', { pressed: p.on, off: !!sc.busy }));
    pre.append(tr, btn('기본값 되돌리기', 'wf-reset', '', 'wfm-quiet', { off: !!sc.busy }));
    out.push(pre);
    // 저장하지 못한 까닭은 좁은 창에서도 바로 보이게 구성 단추 바로 아래에 선다
    if (sc.error) { const e = el('p', 'wfm-live bad', sc.error); e.setAttribute('role', 'alert'); out.push(e); }
    if (sc.presetSay) { const d = el('p', 'wfm-presay', sc.presetSay); d.setAttribute('aria-live', 'polite'); out.push(d); }
    const grid = el('div', 'wfm-flow'); grid.setAttribute('aria-label', '협업 흐름 지도');
    sc.columns.forEach((c, i) => {
      if (i) { const ar = el('span', 'wfm-arrow'); ar.setAttribute('aria-hidden', 'true'); grid.append(ar); }
      const col = el('section', 'wfm-col'); col.setAttribute('aria-label', c.title);
      col.append(el('p', 'wfm-coltitle', `${String(i + 1).padStart(2, '0')}  ${c.title}`));
      const list = el('div', 'wfm-cards'); for (const k of c.cards) list.append(card(k)); col.append(list);
      grid.append(col);
    });
    out.push(grid);
    if (sc.warnings.length) { const w = el('ul', 'wfm-warns'); for (const t of sc.warnItems || sc.warnings.map(text => ({ text, subs: false }))) {
      const li = el('li', '', t.text);
      if (t.subs) { const go = el('button', 'wfm-subs', '구독 방 열기 ›'); go.type = 'button'; go.dataset.orbAct = 'room-go'; go.dataset.orbArg = 'subs'; li.append(go); }
      w.append(li);
    } out.push(w); }
    const pk = el('section', 'wfm-pick'); pk.setAttribute('aria-label', sc.picker.title);
    pk.append(el('h3', 'wfm-ph', sc.picker.title));
    const models = el('div', 'wfm-models'); models.setAttribute('role', 'group'); models.setAttribute('aria-label', sc.picker.title);
    for (const m of sc.picker.models) {
      const b = btn('', 'wf-model', m.id, 'wfm-model' + (m.on ? ' on' : ''), { pressed: m.on, off: !!sc.busy, label: `${m.vendor} ${m.name}, ${m.strength}${m.conn ? ', ' + connWord(m.conn) : ''}` });
      const top = el('span', 'wfm-mtop'); top.append(el('span', 'wfm-mvendor', m.vendor));
      if (m.tier) top.append(el('span', 'wfm-tier', m.tier));
      b.append(top, el('b', 'wfm-mname', m.name), el('span', 'wfm-mstr', m.strength));
      if (m.conn) b.append(el('span', 'wfm-conn' + (m.conn === '미연결' ? ' off' : ''), m.conn));
      models.append(b);
    }
    pk.append(models);
    const fb = el('div', 'wfm-fb');
    fb.append(el('span', 'wfm-fbk', '예비 모델'), el('b', '', sc.picker.fallback || '없음'), el('span', 'wfm-fbnote', sc.picker.fallbackNote));
    pk.append(fb);
    out.push(pk);
    // 모델을 누른 아래쪽에서도 까닭이 보인다. 낭독기는 위의 한 줄만 읽는다
    const live = el('p', 'wfm-live' + (sc.error ? ' bad' : ''), sc.error || sc.live);
    if (sc.error) live.setAttribute('aria-hidden', 'true'); else { live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite'); }
    out.push(live);
    return out;
  }
  /* sc: { tabs, tab, map, tour } 또는 null */
  function render(sc) {
    if (!sc) { host.hidden = true; pendingFocus = null; tourView.render(null); if (key) { host.replaceChildren(); key = ''; } return; }
    host.hidden = false;
    const k = JSON.stringify(sc);
    if (k === key) return;
    const a = doc.activeElement, inside = a && host.contains(a) ? `${a.dataset?.wfAct || ''}|${a.dataset?.wfArg || ''}` : null;
    key = k;
    tabsBox.replaceChildren();
    if (sc.tabs) for (const [label, v] of [['협업 지도와 모델 설정', 'map'], ['예약 작업 계기판', 'board']]) tabsBox.append(btn(label, 'wf-tab', v, '', { pressed: sc.tab === v }));
    tabsBox.hidden = !sc.tabs;
    const showMap = sc.tab === 'map' && !!sc.map;
    tourView.render(showMap && sc.tour ? sc.tour : null);
    body.replaceChildren(...(showMap && !sc.tour ? map(sc.map) : []));
    body.hidden = !showMap || !!sc.tour;
    if (topSlot) topSlot.classList.toggle('wfm-slot-off', !showMap);
    const kids = topSlot ? [tabsBox, topSlot, tourBox, body] : [tabsBox, tourBox, body];
    if (kids.some(n => n.parentNode !== host)) host.replaceChildren(...kids);
    if (inside !== null) focusBack(inside);
  }
  /* 다시 그린 뒤의 초점. 저장하는 동안 막힌 단추면 열쇠를 기억해 제목에 잠시 두고, 풀리면 그 단추로 돌린다. 그사이 사람이 다른 단추로 옮겼으면 잊는다 */
  function focusBack(inside) {
    const find = k => [...host.querySelectorAll('[data-wf-act]')].find(b => `${b.dataset.wfAct}|${b.dataset.wfArg}` === k);
    const head = host.querySelector('[data-wf-head]') || host.querySelector('[data-tour-head]');
    // 안내 한 장의 단추처럼 제 화면이 이미 초점을 지켰으면 건드리지 않는다
    if (inside === '|' && !pendingFocus && doc.activeElement && host.contains(doc.activeElement)) return;
    const want = inside !== '|' ? inside : pendingFocus;
    const b = want ? find(want) : null;
    pendingFocus = b?.disabled ? want : null;
    try { (b && !b.disabled ? b : head)?.focus({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ }
  }
  const onClick = e => {
    const b = e.target?.closest?.('[data-wf-act]');
    if (!b || !host.contains(b) || b.disabled) return;
    e.preventDefault();
    send({ act: b.dataset.wfAct, arg: b.dataset.wfArg || '' });
  };
  host.addEventListener('click', onClick);
  return {
    render,
    /* 탭 줄의 아래끝(CSS px). 계기판은 이 아래에 선다. 탭이 없으면 0 */
    tabsBottom() { if (host.hidden || tabsBox.hidden) return 0; const r = tabsBox.getBoundingClientRect?.(); return r && r.height > 0 ? Math.ceil(r.bottom + 8) : 0; },
    tabsHeight() { if (host.hidden || tabsBox.hidden) return 0; const r = tabsBox.getBoundingClientRect?.(); return r && r.height > 0 ? Math.ceil(r.height) : 0; },
    focusHead: () => (host.querySelector('[data-tour-head]') || host.querySelector('[data-wf-head]'))?.focus?.(),
    dispose() { host.removeEventListener('click', onClick); tourView.dispose(); host.replaceChildren(); key = ''; },
  };
}

/* ── AI 도구 연결 상태 줄(2026-12-07 설계 0절 P1-11) ──
   Claude, Codex, Gemini, Node.js, Git이 이 PC에 깔려 있는지, 판이 무엇인지, 구독 로그인이 살아 있는지를 1px 헤어라인 한 줄로 보인다.
   협업 흐름 방(탭 줄 아래)과 누구나 여는 구독과 정산 방 맨 위에 같은 줄이 선다. 판은 본체 점검(oneclickInspect)의 것이고,
   「다시 확인」은 AI 도구만 다시 잰다(run ai-runtime). 찾았지만 답하지 않은 도구는 미설치가 아니라 확인 못함이다. 모든 글은 textContent로 넣는다 */
export function mountRuntimeBar(host, api, { doc = host?.ownerDocument || globalThis.document, now = () => Date.now() } = {}) {
  if (!host) return { show() { return Promise.resolve(); }, dispose() {} };
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = String(text); return n; };
  host.classList.add('rtb');
  host.setAttribute('role', 'region');
  host.setAttribute('aria-label', 'AI 도구 연결 상태');
  const top = el('div', 'rtb-top');
  const name = el('h2', 'rtb-h', 'AI 도구 연결 상태');
  const say = el('span', 'rtb-say');
  say.setAttribute('role', 'status');
  say.setAttribute('aria-live', 'polite');
  const again = el('button', 'rtb-again', '다시 확인');
  again.type = 'button';
  top.append(name, say, again);
  const list = el('ul', 'rtb-list');
  list.setAttribute('aria-label', 'AI 도구');
  host.replaceChildren(top, list);
  host.hidden = true;
  let owner = '', gen = 0, seq = 0, snap = null, busy = false, off = null, disposed = false, key = '', failed = '';
  function paint() {
    if (disposed || !owner) return;
    host.hidden = false;
    const bar = aiRuntimeBar(snap);
    const when = bar.when ? agoWords(bar.when, now()) : '';
    const text = busy || bar.running ? 'AI 도구를 확인하고 있습니다' : failed || [bar.say, when ? '확인 ' + when : ''].filter(Boolean).join(', ');
    if (say.textContent !== text) say.textContent = text;
    again.disabled = busy || bar.running;
    again.textContent = busy || bar.running ? '확인하는 중' : bar.checked ? '다시 확인' : '지금 확인';
    const k = JSON.stringify(bar.items);
    if (k === key) return;
    key = k;
    list.replaceChildren(...bar.items.map(t => {
      const li = el('li', 'rtb-item');
      li.dataset.status = t.status;
      li.append(el('b', 'rtb-n', t.label));
      if (t.version) li.append(el('span', 'rtb-v', t.version));
      li.append(el('span', 'rtb-w', t.word));
      li.setAttribute('aria-label', [t.label, t.version, t.word].filter(Boolean).join(', '));
      return li;
    }));
    list.hidden = !bar.items.length;
  }
  const call = (n, ...a) => { try { return typeof api?.[n] === 'function' ? Promise.resolve(api[n](...a)).catch(() => null) : Promise.resolve(null); } catch { return Promise.resolve(null); } };
  async function load() {
    const g = gen, n = ++seq, r = await call('snapshot');
    if (g !== gen || n !== seq) return;
    if (r && r.ok !== false && 'aiRuntime' in r) snap = r;
    else if (r?.code === 'SIGN_IN_REQUIRED' || r?.code === 'AUTH_CHANGED') snap = null;
    paint();
  }
  async function check() {
    if (busy || !owner) return;
    const g = gen;
    busy = true; failed = ''; paint();
    const r = await call('run', { scope: 'ai-runtime' });
    if (g !== gen) return;
    busy = false; seq++;
    if (r && 'aiRuntime' in r) snap = r;
    // 본체가 앞 판을 붙여 ok:false(INSPECT_FAILED)로 답해도 이번 확인은 실패다. 실패 문구를 반드시 띄운다(GPT 검수 GB17)
    failed = !r || r.ok === false ? 'AI 도구를 확인하지 못했습니다. 잠시 뒤 다시 눌러 주세요.' : '';
    paint();
  }
  const onClick = e => { if (e.target?.closest?.('.rtb-again') && host.contains(e.target)) { e.preventDefault(); void check(); } };
  host.addEventListener('click', onClick);
  function clear() { gen++; owner = ''; snap = null; busy = false; failed = ''; key = ''; try { off?.(); } catch { /* 무시 */ } off = null; list.replaceChildren(); host.hidden = true; }
  return {
    show(next) {
      const k = !disposed && typeof api?.snapshot === 'function' && next ? String(next) : '';
      if (k === owner) return Promise.resolve();
      clear();
      if (!k) return Promise.resolve();
      owner = k;
      try { const o = typeof api.onChanged === 'function' ? api.onChanged(() => { if (!busy) void load(); }) : null; off = typeof o === 'function' ? o : null; } catch { off = null; }
      paint();
      return load();
    },
    dispose() { if (disposed) return; clear(); disposed = true; host.removeEventListener('click', onClick); },
  };
}
