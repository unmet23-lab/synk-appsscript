// 앱이 부르는 입구. synk.im에는 /assets/me/me.js 한 파일로 놓이고, 앱은 제 코드보다 앞에 이 한 줄을 둔다.
//   <script defer src="/assets/me/me.js"></script>
// 파일을 못 받았거나 저장이 막힌 브라우저에서도 앱은 지금처럼 열려야 하므로, 앱은 늘 SynkMe?.start(…)로 부른다.
//
//   const me = globalThis.SynkMe?.start('mock');
//   me.lang()               어느 앱에서든 고르신 말. 고르신 적이 없거나 이 앱에 없는 말이면 null
//   me.quiet()              소리를 꺼 두셨나
//   me.calm()               움직임을 줄여 두셨나
//   me.pick('grade', 3)     고르셨다. 직접 누르거나 적으신 것만 적는다. 주소에 붙어 온 말이나 저절로 정해진 값은 적지 않는다. 비우셨으면 null
//   me.did({ act: 'answer', thing, result })   하신 일 한 줄. 무엇을 적나는 표의 from에 있다
//   me.seat('한국어 급수')   이 앱의 자리에 넣을 값(value), 그 까닭 한 줄(why(말)), 되돌리기(undo()). 넣을 것이 없으면 null
//   me.invite({ … })        다른 앱에서 알려 주신 것으로 지금 이 화면이 달라질 때, 여기서도 쓸지 한 번 여쭙는다
//   me.sharing()            함께 쓰시나. 아직 여쭙지 않았으면 null이고, 그때는 켜고 끄는 줄도 보이지 않는다
//   me.share(true)          함께 쓰기를 켜고 끈다
//   me.words('ko')          켜고 끄는 줄과 되돌리기 단추의 글. 어느 앱에서나 같은 말로 보인다
//   me.forget()             이 앱에서 온 것을 지운다. 앱이 「기록 지우기」를 할 때 함께 부른다
//   me.meet()               로그인이나 로그아웃을 하신 뒤에 부른다. 상자의 주인이 바뀌었으면 참
import { answer, fit, forget, note, shelf } from './engine.mjs';
import { SAY, because, card, texts } from './ask.mjs';
import { olds } from './old.mjs';
import { tables } from './table.mjs';
import { rounds } from './values.mjs';

const PLACE = 'synk.me.v1', NOW = `${PLACE}:now`, PAUSE = 30 * 60000;
export const SESSION = 'sb-qiwxeddwwnzkwalpsuty-auth-token'; // SYNK ID가 로그인을 남기는 칸. 누구신지만 보고 다른 것은 읽지 않는다
const FREE = tables.axes.filter((a) => a.cross === 'free').map((a) => a.id);
// 유학 앱은 적으신 것이 그 탭에만 남는다고 약속한다. 함께 쓰기를 켜신 동안에만 상자에 적고, 끄시면 상자에서 지운다. 고르신 말처럼 어디서나 통하는 것만 늘 적는다
const TAB = ['path'];
const here = globalThis.document?.currentScript?.src; // 카드의 모양과 글꼴은 이 파일 옆에 있다

const open = (win, name) => { try { const s = win[name]; s.getItem(PLACE); return s; } catch { return null; } };
const SHUT = { getItem: () => null, setItem: () => { throw new Error('저장이 막혀 있다'); }, removeItem: () => {} };
const keys = (store) => Array.from({ length: store?.length ?? 0 }, (_, i) => store.key(i));
/** 고르지 않으셨을 때 저절로 열리는 말 */
export const native = (nav) => [...(nav?.languages ?? []), nav?.language].map((l) => String(l ?? '').slice(0, 2).toLowerCase()).find((l) => ['ko', 'en', 'mn'].includes(l)) ?? 'en';
/** 지금 로그인하신 분. 로그인하지 않으셨으면 null이고, 칸은 있는데 읽지 못하면 undefined라 상자를 그대로 둔다 */
function whoIs(local) {
  if (!local) return undefined;
  const raw = local.getItem(SESSION); if (raw === null) return null;
  try { return JSON.parse(raw).user.id || undefined; } catch { return undefined; }
}

// 여기서 무엇이 잘못되든 앱은 멈추지 않는다. 까닭은 콘솔에 남기고, 앱에는 아는 것이 없을 때와 같은 답을 준다
const calmly = (f) => (...a) => { try { return f(...a); } catch (e) { console.error(e); return null; } };
const made = new WeakMap();
export const start = calmly((app, win = globalThis) => {
  if (!made.has(win)) made.set(win, {});
  return (made.get(win)[app] ??= Object.fromEntries(Object.entries(begin(app, win)).map(([k, f]) => [k, calmly(f)])));
});

function begin(app, win) {
  const now = () => Date.now(), local = open(win, 'localStorage'), tab = open(win, 'sessionStorage');
  const desk = shelf(local ?? SHUT, tables, {
    now, stores: olds, old: (k) => local?.getItem(k) ?? (desk.box().open?.v ? tab?.getItem(k) : null) ?? null, // 창을 닫으면 사라지는 칸은 함께 쓰기를 켜신 뒤, 같은 창에서 옮겨 가실 때만 읽는다
    ways: { device: native(win.navigator), round: (n) => rounds[n]?.[0] },
  });

  // 말, 소리, 글자 크기, 움직임은 사람보다 기기를 따라간다. 로그아웃이나 기록 지우기를 하셨다고 화면의 말이 바뀌지 않게, 지금 쓰이는 말씀을 남긴다
  const settings = () => FREE.map((id) => Object.entries(desk.box().rows).filter(([k, r]) => r.said && k.startsWith(`${id}|`)).sort(([, x], [, y]) => y.said.at - x.said.at)[0]).filter(Boolean);
  const put = (kept, at = 0) => kept.length && desk.change((b) => {
    for (const [k, r] of kept) {
      const id = [...k.split('|').slice(0, 2), b.dev].join('|'), had = b.rows[id], when = Math.max(at, r.said.at);
      if (!(had?.said?.at >= when)) b.rows[id] = { ...(had ?? { at: when, since: when, n: 0, sums: {} }), said: { ...r.said, at: when } };
    }
  });

  // 한 번 쓰신 시간은 보이는 동안만 센다. 휴대폰은 닫는 순간을 알려 주지 않을 때가 있어, 가려질 때마다 적어 두고 다음에 어느 앱이든 여실 때 한 줄로 마감한다
  const visits = () => { try { return JSON.parse(local.getItem(NOW)) ?? {}; } catch { return {}; } };
  const keep = (v) => { try { local.setItem(NOW, JSON.stringify(v)); } catch { /* 저장이 막혔으면 세지 않는다 */ } };
  const settle = (every) => {
    const all = visits(), old = Object.entries(all).filter(([, x]) => every || !(now() - x.last < PAUSE)); if (!old.length) return;
    for (const [id] of old) delete all[id];
    keep(all);
    desk.change((b) => { for (const [id, x] of old) if (x.ms > 0) note(b, tables, { app: id, act: 'close', at: x.last, ms: x.ms }); });
  };

  const meet = () => {
    const who = whoIs(local), had = desk.box().who; if (who === undefined || (who ?? undefined) === had) return false;
    settle(true); // 앞에 쓰시던 분의 시간은 그분의 상자에 적고 바꾼다
    if (had) { const kept = settings(); desk.leave(); put(kept); }
    // 다른 분이 로그인하신 적이 있는 기기라면 로그인하시기 전의 것을 합치지 않는다. 그 상자는 로그아웃하실 때 제자리로 돌아온다
    if (who) desk.enter(who, !keys(local).some((k) => k.startsWith(`${PLACE}:@`) && k !== `${PLACE}:@${who}`));
    return true;
  };
  meet(); desk.catchUp(); settle();

  let filled; const fill = () => { filled = fit(app, tables, desk.box(), now()); };
  fill(); // 채우는 것이 먼저, 여셨다고 적는 것이 나중이다. 거꾸로 하면 며칠 만에 오셨는지가 늘 0이 된다
  const shut = () => TAB.includes(app) && desk.box().open?.v !== true;
  const did = (e) => { if (!shut() || (e.act === 'pick' && FREE.includes(e.what))) desk.change((b) => note(b, tables, { at: now(), ...e, app })); };
  const doc = win.document, fresh = !shut() && !visits()[app];
  if (fresh) { did({ act: 'open' }); keep({ ...visits(), [app]: { ms: 0, last: now() } }); }
  if (doc) {
    let since = doc.hidden ? null : now();
    const stop = () => { if (since === null) return; const all = visits(), x = all[app] ?? { ms: 0 }; all[app] = { ms: x.ms + now() - since, last: now() }; since = null; if (!shut()) keep(all); };
    doc.addEventListener('visibilitychange', () => { if (doc.hidden) stop(); else since ??= now(); });
    win.addEventListener('pagehide', stop); win.addEventListener('pageshow', () => { if (!doc.hidden) since ??= now(); });
  }

  const value = (slot) => { const f = filled.find((x) => x.slot === slot); return f?.used ? f.value : null; };
  const drop = (id) => { const kept = settings().filter(([k]) => k.split('|')[1] === id); desk.change((b) => forget(b, id, now())); put(kept, now() + 1); };
  const share = (v) => {
    desk.change((b) => {
      // 되돌려 닫아 두신 자리는 껐다가 다시 켜실 때 함께 열린다
      if (v && b.open?.v === false) for (const k of Object.keys(b.off)) if (b.off[k].v) b.off[k] = { v: false, at: now() };
      b.open = { v, at: now() };
    });
    if (v) desk.catchUp(); else TAB.forEach(drop);
    fill();
  };
  return {
    lang: () => value('화면 말'),
    quiet: () => value('소리') === false,
    calm: () => value('움직임') === 'reduced',
    pick(what, v) { did({ act: 'pick', what, pick: v, by: 'said' }); fill(); },
    did,
    seat(slot) {
      const f = filled.find((x) => x.slot === slot);
      return f?.used && f.changed ? { value: f.value, from: f.from, why: (lang) => because(lang, f), undo() { desk.change((b) => { answer(b, [f], 'undid', now()); }); fill(); } } : null;
    },
    sharing: () => desk.box().open?.v ?? null,
    share,
    words: (lang) => { const { name, on, off, stop, join, undo } = SAY[lang] ?? SAY.en; return { name, on, off, stop, join, undo }; },
    /** slots는 이 화면에서 아직 비어 있는 자리와, 그 값이 들어오면 화면이 정말 달라지는지를 보는 함수. 다른 앱에서 온 값으로 달라질 때만 카드를 내고 참을 준다. 이미 답하셨으면 거짓.
     *  lang은 이 앱의 지금 말, foot은 끄는 줄을 어디에 두었나(page 화면 맨 아래, menu 메뉴), done은 답하신 뒤에 부를 것 */
    invite({ slots, lang = 'ko', foot = 'page', done = () => {} }) {
      const b = desk.box(); if (b.open || !doc || !here) return false;
      const would = fit(app, tables, { ...b, open: { v: true, at: 0 } }, now()).filter((f) => f.used && f.changed && f.from.length && slots[f.slot]?.(f.value));
      const f = would.sort((x, y) => (y.need.glad ?? 1) * y.trust - (x.need.glad ?? 1) * x.trust)[0]; if (!f) return false;
      const named = f.axis !== 'name' && Object.keys(b.rows).some((k) => k.startsWith('name|') && b.rows[k].said);
      return card(win, here, texts(lang, { axis: f.axis, from: f.from.length === 1 ? f.from[0] : null, foot, named }), (yes) => { share(yes); done(yes); });
    },
    forget() { drop(app); fill(); },
    meet() { const moved = meet(); if (moved) { desk.catchUp(); fill(); } return moved; },
  };
}
