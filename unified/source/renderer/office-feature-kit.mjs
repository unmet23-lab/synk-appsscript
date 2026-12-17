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
  // held: 누른 단추가 일하는 동안 잠기거나(disabled) 화면에서 빠져 초점을 받지 못해 다른 자리에 초점을 맡겨 둔 동안의
  // { key: 그 단추의 열쇠, inTop: 그 단추가 위 줄에 있었는지, at: 맡긴 자리, top: 누를 때의 화면 높이 }
  let lastSig = '', cur = null, held = null;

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
  /* 위 줄(top이 짓는 .oss-top)에 있는가. 위 줄과 몸통은 다른 자리다 */
  const inTopOf = n => !!n?.closest?.('.oss-top');
  /* 열쇠의 자리를 누른 자리(위 줄인지 몸통인지)에서만 찾는다. 몸통의 첫 단추와 위 줄의 다시 하기 단추가 같은 일을 보내 열쇠가 같아도
     (홈페이지의 「초안 2개 만들기」와 「초안 2개 다시 만들기」, 브랜딩, 공모전, 안 쓰는 코드 정리의 첫 실행과 다시 실행) 다른 자리의 단추다.
     첫 일을 기다린 끝에 위 줄의 다시 하기로 초점이 가면 Enter 한 번에 같은 일이 또 나간다(Fable F1). 켜고 끄는 토글처럼
     같은 자리에서 일이 끝나 글만 바뀌는 단추는 그대로 같은 단추다(Fable 다시 검수 FA1) */
  const find = (key, inTop) => [...host.querySelectorAll(key)].find(n => inTopOf(n) === inTop) || null;
  /* 초점을 준다. 화면을 굴리지 않아 보던 자리가 그대로다. 받았으면 참 */
  const put = n => { n?.focus({ preventScroll: true }); return !!n && doc.activeElement === n; };
  /* 요소의 화면 높이. 그리지 않는 시험 DOM처럼 잴 수 없으면 null */
  const topOf = n => { const t = n?.getBoundingClientRect?.().top; return Number.isFinite(t) ? t : null; };
  /* 다시 지은 단추가 보던 높이(top)에서 벗어났으면 그 단추를 품은 스크롤 칸을 그만큼 굴려 제자리에 둔다. 몸통을 통째로 다시 지어
     브라우저의 스크롤 고정이 듣지 않으니 여기서 한다. 위에 줄이 새로 서거나(참고 사이트 넣기) 일하는 동안 줄었다 다시 길어져도(지금 조사)
     누른 단추가 보던 자리에 남는다. 대화 칸(aria-modal)은 화면에 붙박여 뒤 화면을 굴려도 소용이 없으니 그 칸 안의 스크롤 칸만 굴린다.
     공유 칸처럼 내용이 길어 칸 안에서 내려 보는 대화 칸은 다시 지을 때마다 맨 위로 돌아가, 아래에서 누른 단추와 그 바로 위의 실패 글,
     동의 확인란이 칸 밖으로 밀려났다(12-17 Fable F1).
     세로로 2px 넘게 굴러가는 칸만 가까운 칸부터 굴리고, 그 칸이 끝에 닿아 다 되돌리지 못하면 다시 재어 남은 만큼을 바깥 칸이 잇는다.
     가로로 넘기는 젤리 줄(.oss-track은 overflow-x가 auto라 세로도 auto로 계산된다)은 글꼴 반올림으로 세로가 1px쯤 넘쳐도 굴릴 칸이 아니니 건너뛴다.
     예전에는 그 줄만 1px 굴리고 멈춰 카드가 맨 위로 돌아간 채 남았다(12-17 Fable 다시 검수 F1). 그 뒤 혼자 다 되돌릴 수 있는 바깥 칸 하나만
     굴리게 했더니, 안쪽에 진짜로 굴러가는 목록이 있으면 목록은 맨 위에 남고 칸 틀이 통째로 움직일 수 있어 안쪽부터 잇게 했다(12-17 사업 점검 창 검수 Fable F3) */
  const keep = (n, top) => {
    let now = topOf(n);
    if (now == null || top == null || Math.abs(now - top) < 1) return;
    const modal = n.closest('[aria-modal="true"]');
    for (let p = n.parentElement; p; p = p === modal ? null : p.parentElement) {
      const y = doc.defaultView?.getComputedStyle?.(p)?.overflowY;
      if ((y !== 'auto' && y !== 'scroll') || p.scrollHeight - p.clientHeight <= 2) continue;
      p.scrollTop += now - top;
      now = topOf(n);
      if (now == null || Math.abs(now - top) < 1) return;
    }
  };
  /* 초점을 맡길 자리. 대화 칸(aria-modal)이 열려 있으면 뒤 화면은 잠기므로 그 칸의 제목에, 아니면 지금 줄이나 화면 제목에 맡긴다.
     잠긴 단추를 기다리는 동안에는 Enter로 눌리는 지금 줄을 건너뛴다 */
  const park = (skipCurrent = false) => [host.querySelector('[aria-modal="true"]')?.querySelector('h1,h2,h3,h4,h5,h6'),
    skipCurrent ? null : host.querySelector('[data-fx-current="true"]'), host.querySelector('[data-fx-head]')].find(put) || null;
  /* 다시 지은 뒤 초점을 그 열쇠의 자리로 돌려놓고, 그 자리를 보던 높이(top)에 둔다. 그 단추가 초점을 받지 못하면 다른 자리에 맡긴다.
     일하는 동안(그 단추가 잠겼거나 장면이 일하는 중, busy)에는 Enter로 눌리는 지금 줄을 건너뛰어 제목에 맡기고 열쇠와 높이를 기억해 둔다.
     손님이 그사이 초점을 옮기지 않았으면 그 단추가 풀리거나 다시 서는 그리기에서 그 단추로, 보던 높이로 돌아간다.
     일이 끝났는데 그 단추가 없으면 돌아올 단추가 아니니 지금 줄이나 제목에 맡기고 잊는다. 한참 뒤 같은 단추가 다시 서도 초점과 화면을 끌어오지 않는다.
     그 단추는 누른 자리(위 줄인지 몸통인지)에서만 찾는다(find) */
  function restore(key, top, busy, inTop) {
    const n = find(key, inTop);
    keep(n, top);
    if (put(n)) return;
    const wait = busy || !!n?.disabled, at = park(wait);
    if (at && wait) held = { key, inTop, at, top };
  }
  /* build(sc): 몸통 안을 짓는 함수. sc.fieldSeq가 바뀌면 칸의 글을 지키지 않는다(보낸 뒤 비우기 등).
     sc.clear({ seq, names })의 seq가 바뀌면 그 이름의 칸만 비우고 나머지 칸에 쓰던 글은 지킨다 */
  function render(sc, build, cls) {
    if (!sc) { cur = null; lastSig = ''; held = null; host.hidden = true; host.replaceChildren(); liveEl.textContent = ''; return; }
    host.hidden = false;
    const { live, ...rest } = sc, sig = JSON.stringify(rest);
    const keepFields = cur && cur.fieldSeq === sc.fieldSeq;
    const clear = cur && sc.clear && sc.clear.seq !== cur.clear?.seq ? sc.clear.names || [] : [];
    cur = sc;
    if (liveEl.textContent !== (live || '')) liveEl.textContent = live || '';
    if (sig === lastSig && body.parentNode === host) { showLive(live); return; }
    const active = doc.activeElement, wasIn = !!active && host.contains(active);
    // 맡겨 둔 자리에 초점이 그대로면 손님이 그사이 옮기지 않은 것이다. 누른 단추를 계속 기다린다. 그 단추가 잠긴 채 화면에 있으면
    // 지금 높이를(그사이 손님이 칸을 굴렸으면 굴린 만큼), 화면에서 빠져 있으면 마지막으로 본 높이를 지킨다
    const waiting = held && wasIn && active === held.at ? held : null;
    const focusKey = waiting?.key || (wasIn ? keyOf(active) : null), focusInTop = waiting ? waiting.inTop : inTopOf(active);
    const focusTop = waiting ? (topOf(find(waiting.key, waiting.inTop)) ?? waiting.top) : focusKey ? topOf(active) : null;
    held = null;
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
    if (focusKey) restore(focusKey, focusTop, working(sc), focusInTop);
    // 화면이 일부러 다음 줄로 옮기는 자리는 그 줄이 보이게 옮긴다. 기다리던 단추로는 돌아가지 않는다
    if (sc.focusCurrent) { held = null; host.querySelector('[data-fx-current="true"]')?.focus(); }
    if (wasIn && !host.contains(doc.activeElement)) park();
  }
  return { el, btn, num, jelly, say, top, link, mini, liveSpot, render, focusHead: () => host.querySelector('[data-fx-head]')?.focus() };
}

const cssEscape = v => (globalThis.CSS?.escape ? globalThis.CSS.escape(v) : String(v).replace(/["\\]/g, '\\$&'));
/* 장면이 일하는 중인가. 방들은 일하는 동안 busy(하는 일의 이름)를 싣고, 길게 도는 일은 running이나 단계 run으로도 알린다
   (시장 수요의 「지금 조사」는 누르는 즉시 단계 run이 되고, 저장과 조사 사이에는 busy가 잠깐 빈다) */
const working = sc => !!(sc?.busy || sc?.running || sc?.stage === 'run');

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
