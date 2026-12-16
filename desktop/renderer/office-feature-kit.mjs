/* 사무실 기능 화면(경쟁사 · 시장 수요 · 안 쓰는 코드 정리)이 함께 쓰는 그리기 도구.
   겉은 「오픈소스」 화면(office-oss-view.mjs)과 같은 검정 방 정본이다. 호스트에 oss-host, 몸통에 oss를 붙여 그 줄 · 젤리 홈 · 단추 결을 그대로 잇는다.
   글은 모두 textContent로 넣는다. 장면이 그대로면 다시 그리지 않아 쓰던 칸의 글과 초점을 지킨다.
   단추는 data-fx-act · data-fx-arg를 달고, 누르면 그 화면의 칸 값(data-fx-f)을 모아 send로 보낸다 */

export function createFeatureKit(host, send, doc = host.ownerDocument, { keys = null } = {}) {
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null && text !== '') n.textContent = String(text); return n; };
  const btn = (text, act, arg = '', cls = 'oss-ghost', disabled = false) => {
    const b = el('button', cls, text); b.type = 'button'; b.dataset.fxAct = act; b.dataset.fxArg = String(arg ?? '');
    if (disabled) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
    return b;
  };
  /* 숫자 · 가격 · 비율 · 날짜는 고른 폭 숫자 글꼴로 쓴다 */
  const num = (text, cls = '') => el('span', 'fx-num' + (cls ? ' ' + cls : ''), text);
  /* 젤리 홈: [글, 값, 셈, 막힘]. 고른 것은 aria-pressed. many면 여러 개를 고를 수 있다(values: Set) */
  const jelly = (label, items, value, act, { many = false } = {}) => {
    const tr = el('div', 'oss-track'); tr.setAttribute('role', 'group'); tr.setAttribute('aria-label', label);
    for (const [text, v, count, off] of items) {
      const b = btn(text, act, v, '', !!off);
      const on = many ? !!value?.has?.(String(v)) : String(v) === String(value);
      b.setAttribute('aria-pressed', String(on));
      if (count != null) b.append(el('b', 'fx-num', String(count)));
      tr.append(b);
    }
    return tr;
  };
  const say = lines => { const h = el('h2', 'oss-say', lines?.[0] || ''); h.tabIndex = -1; h.dataset.fxHead = ''; if (lines?.[1]) h.append(el('span', 'oss-then', lines[1])); return h; };
  const mini = () => { const m = el('span', 'oss-mini'); m.setAttribute('aria-hidden', 'true'); return m; };
  /* 위 줄: ← 사무실 · 작은 구 · 이름 · 오른쪽 단추들 */
  const top = (closeAct, who, rest = '', right = []) => {
    const t = el('div', 'oss-top');
    t.append(btn('← AI 직원', closeAct, '', 'oss-back'));
    const w = el('span', 'oss-who'); w.append(mini(), el('b', '', who)); if (rest) w.append(el('span', 'oss-rest', rest));
    t.append(w, el('span', 'oss-sp'), ...right.filter(Boolean));
    return t;
  };
  const link = (text, act, arg = '', disabled = false) => { const b = btn(text, act, arg, 'oss-link', disabled); b.append(el('span', 'oss-ch', '›')); return b; };
  /* 결과 글 자리. near는 원문 열기처럼 한 줄에서 끝나는 일의 결과를 그 줄 바로 아래에 두는 자리로, 화면이 장면의 liveAt이 가리키는 줄에만 그린다 */
  const liveSpot = (near = false) => { const p = el('p', 'oss-tell'); p.dataset.fxLive = near ? 'near' : ''; p.setAttribute('aria-hidden', 'true'); p.hidden = true; return p; };
  /* 바깥 주소로 가는 링크(target=_blank)는 두지 않는다. 앱 창은 SYNK 주소만 열어 링크가 듣지 않는다.
     원문은 link()로 그 기능의 open 동작을 부르고, 본체가 주소를 다시 찾아 출처의 도메인일 때만 기본 브라우저로 연다(notice-link.cjs) */

  const body = el('div', 'oss'), liveEl = el('p', 'oss-live sr');
  body.tabIndex = -1;
  liveEl.setAttribute('role', 'status'); liveEl.setAttribute('aria-live', 'polite');
  let lastSig = '', cur = null;

  const fieldValue = n => (n.type === 'checkbox' ? (n.checked ? 'on' : '') : n.value);
  const fields = () => { const f = {}; host.querySelectorAll('[data-fx-f]').forEach(n => { f[n.dataset.fxF] = fieldValue(n); }); return f; };
  host.addEventListener('click', e => {
    const b = e.target.closest?.('[data-fx-act]');
    if (!b || !host.contains(b) || b.disabled) return;
    e.preventDefault();
    send({ act: b.dataset.fxAct, arg: b.dataset.fxArg || '', fields: fields() });
  });
  host.addEventListener('keydown', e => {
    if (!cur || typeof keys !== 'function') return;
    const typing = /^(?:TEXTAREA|INPUT|SELECT)$/.test(e.target?.tagName || '') || e.target?.isContentEditable;
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    // 한글 입력 상태에서도 같은 글쇠로 듣게 자리(code)로 본다
    const k = /^Key[A-Z]$/.test(e.code || '') ? e.code.slice(3).toLowerCase() : String(e.key || '').toLowerCase();
    const act = keys(k, cur);
    if (!act) return;
    e.preventDefault();
    send({ act: act[0], arg: act[1] ?? '', fields: fields(), key: true });
  });

  const keyOf = n => {
    if (!n?.dataset) return null;
    if (n.dataset.fxHead != null) return '[data-fx-head]';
    if (n.dataset.fxF) return `[data-fx-f="${n.dataset.fxF}"]`;
    if (n.dataset.fxAct) return `[data-fx-act="${n.dataset.fxAct}"][data-fx-arg="${cssEscape(n.dataset.fxArg || '')}"]`;
    return null;
  };
  function showLive(text) {
    const spots = [...host.querySelectorAll('[data-fx-live]')];
    // 누른 줄 바로 아래 자리(near)가 있으면 그곳에, 없으면 마지막 자리에 쓴다. 보던 자리에서 결과가 보인다
    const at = spots.find(p => p.dataset.fxLive === 'near') || spots[spots.length - 1];
    spots.forEach(p => { const t = p === at ? text || '' : ''; if (p.textContent !== t) p.textContent = t; p.hidden = !t; });
  }
  /* build(sc): 몸통 안을 짓는 함수. sc.fieldSeq가 바뀌면 칸의 글을 지키지 않는다(보낸 뒤 비우기 등).
     sc.clear({ seq, names })의 seq가 바뀌면 그 이름의 칸만 비우고 나머지 칸에 쓰던 글은 지킨다 */
  function render(sc, build, cls) {
    if (!sc) { cur = null; lastSig = ''; host.hidden = true; host.replaceChildren(); liveEl.textContent = ''; return; }
    host.hidden = false;
    const { live, ...rest } = sc, sig = JSON.stringify(rest);
    const keepFields = cur && cur.fieldSeq === sc.fieldSeq;
    const clear = cur && sc.clear && sc.clear.seq !== cur.clear?.seq ? sc.clear.names || [] : [];
    cur = sc;
    if (liveEl.textContent !== (live || '')) liveEl.textContent = live || '';
    if (sig === lastSig && body.parentNode === host) { showLive(live); return; }
    const wasIn = !!doc.activeElement && host.contains(doc.activeElement), focusKey = wasIn ? keyOf(doc.activeElement) : null;
    const kept = keepFields ? fields() : {};
    lastSig = sig;
    body.className = 'oss ' + cls;
    body.replaceChildren(...build(sc).filter(Boolean));
    if (body.parentNode !== host || liveEl.parentNode !== host) host.replaceChildren(body, liveEl);
    for (const [k, v] of Object.entries(kept)) {
      if (clear.includes(k)) continue;
      const n = host.querySelector(`[data-fx-f="${k}"]`);
      if (!n || n.dataset.fxFresh != null) continue;
      if (n.type === 'checkbox') { if (n.checked !== Boolean(v)) n.checked = Boolean(v); }
      else if (n.value !== v) n.value = v;
    }
    showLive(live);
    if (focusKey) host.querySelector(focusKey)?.focus();
    if (sc.focusCurrent) host.querySelector('[data-fx-current="true"]')?.focus();
    if (wasIn && !host.contains(doc.activeElement)) (host.querySelector('[data-fx-current="true"]') || host.querySelector('[data-fx-head]'))?.focus();
  }
  return { el, btn, num, jelly, say, top, link, mini, liveSpot, render, focusHead: () => host.querySelector('[data-fx-head]')?.focus() };
}

const cssEscape = v => (globalThis.CSS?.escape ? globalThis.CSS.escape(v) : String(v).replace(/["\\]/g, '\\$&'));

/* 방들이 함께 쓰는 부름: 본체가 던지거나 거부해도 실패 답 하나로 받는다 */
export function safeCall(api, name, ...a) {
  try { return typeof api?.[name] === 'function' ? Promise.resolve(api[name](...a)).catch(() => ({ ok: false })) : Promise.resolve({ ok: false, code: 'NOT_AVAILABLE' }); }
  catch { return Promise.resolve({ ok: false }); }
}
/* 숫자를 천 단위 쉼표로. 소수는 그대로 둔다 */
export function groupDigits(v) {
  const s = String(v ?? '');
  if (!/^-?\d+(?:\.\d+)?$/.test(s)) return s;
  const [w, f] = s.split('.'), neg = w.startsWith('-'), d = neg ? w.slice(1) : w;
  return (neg ? '-' : '') + d.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (f ? '.' + f : '');
}
