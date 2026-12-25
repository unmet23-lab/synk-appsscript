// 저녁달을 여는 자리(2026-12-25). 머리줄 오른쪽의 작은 달과, 그 달을 누르면 창을 덮는 큰 달을 잇는다. 다른 화면은 core.openMoon()으로 연다.
// 조립: ../orb-face.mjs
import { createMoon } from '../solio-moon/moon.mjs';
import { createMoonPort } from '../solio-moon/host.mjs';
import { paintMoon } from '../solio-moon/icon.mjs';
import { notifyChiefAgendaChanged } from '../solio-agenda-view.mjs';
import { followSoundPreference } from '../orb-sound.mjs';

const FRESH = 5 * 60e3, EVENING = 18, ROLL = 4;

export function installEveningMoon(core) {
  const { view, options, now, setTick, clearTick } = core;
  const doc = options.document ?? globalThis.document, root = doc?.getElementById?.('portal-entry') ?? null, moon = options.productBridges?.solioMoon ?? null, chief = options.solioChief ?? null;
  let live = null, door = null, status = null, seen = 0, owner = null, tick = null, asked = 0, painted = '', dimmed = [], hush = null;
  const account = () => { const s = core.machine.read(); return core.memberShown(s) && s.accountKey ? s.accountKey : null; };
  const allowed = () => !core.disposed && !!root && !!moon && typeof chief?.agenda === 'function' && core.clientMode() === 'app' && core.space === 'solio' && !!account();


  async function look() {
    const mine = ++asked, who = account(); seen = now(); let r = null, book = null; try { [r, book] = await Promise.all([moon.open(), chief.agenda({ action: 'list', compartment: 'company' })]); } catch { /* 다음에 다시 본다 */ }
    if (mine !== asked || core.disposed || who !== account()) return; status = r?.ok === true ? { today: r.today, done: r.days.some(([k]) => k === r.today), letters: r.letters.filter(l => book?.ok !== true || book.events.some(e => e.id === l.id && !e.cancelled && e.start > now())).length } : null; paint();    // 지웠거나 지난 약속의 답장은 세지 않는다
  }
  /* 저녁이 되었는데 아직 오늘을 말하지 않으셨으면 달이 말을 건다. 아침에는 기다리는 답장을 알려 준다 */
  function paint() {
    if (!door) return; const d = new Date(now()), h = d.getHours(), night = h >= EVENING || h < ROLL, waiting = !night && status?.letters > 0;
    door.querySelector('span').textContent = waiting ? `보낼 답장이 ${status.letters}통 있어요` : night && status && !status.done ? '오늘 하루 어떠셨어요?' : '하루 마무리';
    door.toggleAttribute('data-letters', waiting); door.toggleAttribute('data-call', waiting || (night && !!status && !status.done));
    const key = `${d.toDateString()}|${doc.defaultView?.devicePixelRatio ?? 1}`; if (key !== painted && paintMoon(door.querySelector('canvas'), d, { dpr: doc.defaultView?.devicePixelRatio })) painted = key;
  }
  function make() {
    door = doc.createElement('button'); door.type = 'button'; door.className = 'sm-door'; door.setAttribute('aria-label', '하루 마무리'); const say = doc.createElement('span'), i = doc.createElement('i'), c = doc.createElement('canvas'); c.setAttribute('aria-hidden', 'true'); i.append(c); door.append(say, i);
    door.addEventListener('click', () => core.openMoon()); root.append(door);
  }
  /* 그릴 때마다 불린다. 솔리오에 로그인해 있을 때만 달이 보이고, 계정이 바뀌면 열어 둔 달도 닫힌다 */
  function syncMoon() {
    const on = allowed(), who = on ? account() : null;
    if (who !== owner) { owner = who; status = null; seen = 0; asked++; closeMoon(); }
    if (!on) { if (door) door.hidden = true; if (tick !== null) { clearTick(tick); tick = null; } return; }
    if (!door) make(); door.hidden = false; if (tick === null) tick = setTick(() => { if (now() - seen > FRESH) void look(); else paint(); }, 60e3); if (!seen) void look(); else paint();
  }
  function openMoon() {
    if (!allowed() || live) return false; const from = doc.activeElement; hush ??= followSoundPreference(options.rooms?.desktop);
    const port = createMoonPort({ moon, chief, copy: text => view.copyText(text), now, changed: () => { notifyChiefAgendaChanged(chief); } });
    live = createMoon({ host: root, port, sound: hush.on, calm: view.prefersReducedMotion?.() === true, onClose: () => { live = null; rest(); void look(); if (from?.isConnected) from.focus({ preventScroll: true }); } });
    dimmed = [...root.children].filter(n => !n.classList.contains('portal-window-bar') && !n.inert); for (const n of dimmed) n.inert = true; root.dataset.moon = ''; void live.open(); core.render(); return true;
  }
  function rest() { for (const n of dimmed) n.inert = false; dimmed = []; delete root.dataset.moon; if (!core.disposed) core.render(); }
  function closeMoon() { const m = live; if (!m) return; live = null; m.close(); rest(); }
  function disposeMoon() { asked++; const m = live; live = null; m?.close(); if (tick !== null) { clearTick(tick); tick = null; } door?.remove(); door = null; hush?.dispose(); hush = null; }

  // 달이 떠 있는 동안 창 안에 얹은 다른 화면(워크플로우 판 같은 것)은 물러난다(state.mjs의 nativeCovered)
  Object.assign(core, { syncMoon, openMoon, closeMoon, disposeMoon, moonUp: () => live !== null });
}
