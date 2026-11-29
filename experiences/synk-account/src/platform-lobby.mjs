// 웹 입구 「목에 거는 출입증」(2026-11-29, 유호님 「가 노랑 로비」) — 웹에서만 켜지는 겉과 움직임이다.
// 함께 쓰는 입구(desktop/renderer/portal-entry.mjs)의 뼈대와 흐름은 그대로 두고, 그 위에 얹는다:
//  · 방법 고르기를 젤리 홈 하나로 보이고, 먹 단추 하나가 고른 방법의 원래 단추를 대신 누른다(누르는 것은 원래 단추다)
//  · 구는 몸이 가만히 있고 눈만 움직인다(적는 칸을 보고, 비밀번호 칸에서는 감는다)
//  · 로그인해 들어가면 출입증에 이름과 입장 도장이 찍히고 줄이 올라간다(탭마다 한 번)
// 로그인 · 초대코드 · 리다이렉트 코드는 건드리지 않는다. PC 앱에는 data-lobby가 없어 아무 일도 하지 않는다.
const still = win => { try { return win.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return true; } };

// 구의 눈: 가끔 깜빡이고(CSS), 손이나 지금 적는 칸을 본다
export function mountLobbyOrb(host, { doc = globalThis.document, win = globalThis.window } = {}) {
  if (!host || !doc) return null;
  const orb = doc.createElement('div'); orb.className = 'lobby-orb'; orb.setAttribute('aria-hidden', 'true');
  orb.innerHTML = '<span class="lobby-eyes"><i></i><i></i></span>'; host.append(orb);
  let lock = null, frame = 0;
  const aim = (x, y) => {
    const box = orb.getBoundingClientRect(); if (!box.width) return;
    const dx = x - (box.left + box.width / 2), dy = y - (box.top + box.height * .41), far = Math.hypot(dx, dy) || 1, reach = box.width * .085 * Math.min(1, far / 260);
    orb.style.setProperty('--gx', (dx / far * reach).toFixed(1) + 'px'); orb.style.setProperty('--gy', (dy / far * reach * .7).toFixed(1) + 'px');
  };
  const at = el => { const box = el.getBoundingClientRect(); aim(box.left + box.width / 2, box.top + box.height / 2); };
  const field = target => target?.matches?.('input:not([type=checkbox]):not([type=radio])') ? target : null;
  doc.addEventListener('focusin', event => { const input = field(event.target); if (!input) return; lock = input; at(input); orb.dataset.eyes = input.type === 'password' ? 'shut' : ''; });
  doc.addEventListener('focusout', event => { if (!field(event.target)) return; lock = null; orb.dataset.eyes = ''; orb.style.setProperty('--gx', '0px'); orb.style.setProperty('--gy', '0px'); });
  // 「보기」로 비밀번호를 드러내면 눈을 뜬다
  doc.addEventListener('click', () => { if (lock) orb.dataset.eyes = lock.type === 'password' ? 'shut' : ''; });
  win?.addEventListener?.('pointermove', event => {
    if (lock || event.pointerType === 'touch' || still(win)) return;
    win.cancelAnimationFrame(frame); frame = win.requestAnimationFrame(() => aim(event.clientX, event.clientY));
  }, { passive: true });
  return { eyes(value) { orb.dataset.eyes = value || ''; }, look(el) { if (el) at(el); } };
}

const METHODS = [
  { id: 'google', tab: 'Google', note: 'Google 계정으로 바로 들어가요.', go: 'Google로 계속', action: 'google' },
  { id: 'signin', tab: '로그인', note: 'Google이나 이메일로 들어가요.', go: '로그인', action: 'signin' },
  { id: 'email', tab: '이메일', note: '이메일과 비밀번호는 다음 화면에서 적어요.', go: '이메일로 계속', action: 'email' },
  { id: 'code', tab: '초대코드', note: '받은 초대코드나 링크로 들어가요.', go: '초대코드로 입장', action: 'open-invite' },
];
const GREETED = 'synk.lobby.greeted';

export function mountPlatformLobby({ root, getName = () => '', doc = globalThis.document, win = globalThis.window } = {}) {
  if (!root || root.dataset.lobby !== 'yellow' || !doc || typeof win?.MutationObserver !== 'function') return null;
  const find = selector => root.querySelector(selector), button = action => find(`[data-portal-action="${action}"]`);
  const card = find('.portal-card'), authPane = find('[data-portal-pane="auth"]'), inviteInput = find('#portal-invite-input');
  if (!card || !authPane) return null;

  // 꾸밈: 큰 라틴 한 낱말과 구
  const word = doc.createElement('p'); word.className = 'lobby-word'; word.setAttribute('aria-hidden', 'true'); word.setAttribute('data-keep-language', ''); word.textContent = 'Hello'; root.append(word);
  const orb = mountLobbyOrb(root, { doc, win });
  // 확인하는 동안(구만 보이던 단계): 출입증 한 장이 매달려 한 줄을 말한다. 낭독기 글은 원래 입구가 맡는다
  const wait = doc.createElement('div'); wait.className = 'lobby-wait'; wait.setAttribute('aria-hidden', 'true'); wait.innerHTML = '<p></p>'; root.append(wait);

  // 방법 고르기: 젤리 홈 하나 + 먹 단추 하나
  const pick = doc.createElement('div'); pick.className = 'lobby-pick';
  pick.innerHTML = `<div class="lobby-tabs" role="tablist" aria-label="입장 방법"><span class="lobby-jelly" aria-hidden="true"></span>${METHODS.map(method => `<button type="button" role="tab" data-lobby-method="${method.id}" aria-selected="false">${method.tab}</button>`).join('')}</div><p class="lobby-note" data-lobby-note></p><button type="button" class="lobby-go" data-lobby-go><span></span><span class="lobby-go-arrow" aria-hidden="true">→</span></button>`;
  card.insertBefore(pick, authPane);
  const tabsEl = pick.querySelector('.lobby-tabs'), jelly = pick.querySelector('.lobby-jelly'), note = pick.querySelector('[data-lobby-note]'), go = pick.querySelector('[data-lobby-go]');
  const tabOf = id => pick.querySelector(`[data-lobby-method="${id}"]`);
  let chosen = null, jellyAt = null, lastPhase = null, wasActive = null;
  // 젤리 홈이 맡은 원래 단추는 화면에서 감추고(CSS), 함께 쓰는 입구가 초점 대상 · Tab 가두기에서도 빼도록 aria-hidden과 tabindex=-1을 준다.
  // 입구는 hidden · aria-hidden만 보고 「보이는 단추」를 고른다. 단추 자체는 살아 있어 .click()으로 그대로 눌린다.
  const shelved = [button('google'), button('signin'), button('email'), button('open-invite'), find('.portal-head-nav'), find('[data-portal-pane="invite"] .portal-sub-row')].filter(Boolean);
  for (const el of shelved) { el.setAttribute('aria-hidden', 'true'); for (const target of el.matches('button') ? [el] : el.querySelectorAll('button')) target.tabIndex = -1; }
  // 초점: 묻는 화면에서는 고른 칸, 초대코드 화면에서는 적는 칸. 입구가 감춘 단추에 주려다 놓친 초점을 여기서 세운다
  const settleFocus = () => {
    if (root.dataset.portalActive !== 'true' || doc.hidden) return;
    const phase = root.dataset.portalState, now = doc.activeElement;
    if (phase === 'auth') { if (!pick.contains(now)) (tabOf(chosen) || go).focus({ preventScroll: true }); }
    else if (phase === 'invite') { if (!(now && root.contains(now) && now.getClientRects().length)) inviteInput?.focus({ preventScroll: true }); }
  };
  const usable = method => { const target = button(method.action); return !!target && !target.hidden; };
  const place = move => {
    const tab = chosen && tabOf(chosen); if (!tab || !tab.offsetWidth) { jellyAt = null; return; }
    const to = { x: tab.offsetLeft, w: tab.offsetWidth }, from = jellyAt;
    if (move && from && (from.x !== to.x || from.w !== to.w) && jelly.animate && !still(win)) {
      const right = to.x > from.x, mix = (a, b, t) => a + (b - a) * t, l = mix(from.x, to.x, right ? .22 : .78), r = mix(from.x + from.w, to.x + to.w, right ? .78 : .22);
      jelly.animate([{ transform: `translateX(${from.x}px) scaleY(1)`, width: from.w + 'px' }, { transform: `translateX(${l}px) scaleY(.88)`, width: (r - l) + 'px', offset: .45 }, { transform: `translateX(${to.x}px) scaleY(1.05)`, width: to.w + 'px', offset: .78 }, { transform: `translateX(${to.x}px) scaleY(1)`, width: to.w + 'px' }], { duration: 480, easing: 'cubic-bezier(.3,.7,.25,1)' });
    }
    jelly.style.transform = `translateX(${to.x}px)`; jelly.style.width = to.w + 'px'; jellyAt = to;
  };
  const paint = move => {
    const phase = root.dataset.portalState, open = METHODS.filter(usable);
    for (const method of METHODS) tabOf(method.id).hidden = !open.includes(method) && !(method.id === 'code' && phase === 'invite');
    pick.hidden = !(phase === 'auth' || phase === 'invite') || (phase === 'auth' && !open.length);
    if (pick.hidden) return;
    if (phase === 'invite') chosen = 'code';
    else if (!open.some(method => method.id === chosen) || chosen === 'code') chosen = open[0].id;
    for (const method of METHODS) { const on = method.id === chosen, tab = tabOf(method.id); tab.setAttribute('aria-selected', String(on)); }
    const method = METHODS.find(item => item.id === chosen), inline = phase === 'auth';
    note.hidden = go.hidden = !inline;
    if (inline) { note.textContent = method.note; go.firstElementChild.textContent = method.go; }
    place(move);
  };
  const choose = id => {
    const method = METHODS.find(item => item.id === id), phase = root.dataset.portalState; if (!method) return;
    if (id === 'code') { if (phase !== 'invite') button('open-invite')?.click(); return; }
    chosen = id;
    if (phase === 'invite') button('close-invite')?.click(); else paint(true);
    orb?.look(tabOf(id));
  };
  tabsEl.addEventListener('click', event => { const tab = event.target.closest('[data-lobby-method]'); if (tab) choose(tab.dataset.lobbyMethod); });
  tabsEl.addEventListener('keydown', event => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0; if (!step) return;
    const tabs = [...tabsEl.querySelectorAll('[data-lobby-method]:not([hidden])')], index = tabs.indexOf(doc.activeElement); if (index < 0) return;
    event.preventDefault(); const next = tabs[(index + step + tabs.length) % tabs.length]; choose(next.dataset.lobbyMethod);
    if (next.dataset.lobbyMethod !== 'code') next.focus();
  });
  go.addEventListener('click', () => { const method = METHODS.find(item => item.id === chosen); if (method) button(method.action)?.click(); });
  win.addEventListener('resize', () => { jellyAt = null; place(false); });
  doc.fonts?.ready?.then(() => { jellyAt = null; place(false); });

  // 들어갈 때 한 번: 출입증에 이름과 입장 도장이 찍히고 줄이 올라간다. 움직임 줄이기면 하지 않는다
  const greet = () => {
    let done = false; try { done = win.sessionStorage.getItem(GREETED) === '1'; win.sessionStorage.setItem(GREETED, '1'); } catch { done = true; }
    if (done || still(win)) return;
    const name = String(getName() || '').trim().slice(0, 24), now = new Date();
    const layer = doc.createElement('div'); layer.className = 'lobby-exit'; layer.setAttribute('aria-hidden', 'true');
    layer.innerHTML = '<div class="lobby-exit-card"><span class="lobby-stamp"></span><span class="lobby-face"><b></b></span><div><p class="lobby-exit-title"></p><p class="lobby-exit-sub">내 홈으로 가요.</p></div></div>';
    layer.querySelector('.lobby-exit-title').textContent = name ? `어서 오세요, ${name}님.` : '어서 오세요.';
    layer.querySelector('.lobby-stamp').textContent = `입장 ${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
    layer.querySelector('.lobby-face b').setAttribute('data-keep-language', ''); layer.querySelector('.lobby-face b').textContent = name ? [...name][0].toLocaleUpperCase() : 'S';
    doc.body.append(layer);
    win.setTimeout(() => layer.classList.add('stamped'), 260);
    win.setTimeout(() => layer.classList.add('up'), 1250);
    win.setTimeout(() => layer.remove(), 1900);
  };

  const sync = () => {
    const phase = root.dataset.portalState, active = root.dataset.portalActive === 'true';
    // 처음의 구 화면은 건너뛴다: 노랑 위에 출입증이 바로 내려오게, 원래의 「시작」 단추를 대신 누른다
    if (active && phase === 'welcome' && lastPhase !== 'welcome') win.setTimeout(() => { const start = button('orb'); if (root.dataset.portalState === 'welcome' && start && !start.disabled) start.click(); }, 0);
    const holding = active && (phase === 'checking' || phase === 'entering' || (phase === 'entered'));
    wait.hidden = !holding; if (holding) wait.firstElementChild.textContent = phase === 'checking' ? '로그인을 확인하고 있어요.' : '들어가고 있어요.';
    orb?.eyes(holding ? 'work' : '');
    if (wasActive === true && !active && phase === 'entered' && root.dataset.portalAuthStatus === 'signed-in') greet();
    paint(lastPhase === phase);
    if (active && phase !== lastPhase && (phase === 'auth' || phase === 'invite')) win.setTimeout(settleFocus, 0);
    lastPhase = phase; wasActive = active;
  };
  new win.MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-portal-state', 'data-portal-active', 'data-portal-auth-status', 'hidden'] });
  new win.MutationObserver(() => paint(false)).observe(authPane, { attributes: true, attributeFilter: ['hidden'], subtree: true });
  if (inviteInput) inviteInput.addEventListener('focus', () => orb?.look(inviteInput));
  // 다 선 뒤에만 원래 단추를 감춘다(CSS가 이 표식을 본다). 이 모듈이 서지 못하면 원래 입구가 그대로 보인다
  root.dataset.lobbyReady = 'true';
  sync();
  return { refresh: sync };
}
