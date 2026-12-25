// 앱이 부르는 입구. synk.im에는 /assets/me/me.js 한 파일로 놓이고, 앱은 제 코드보다 앞에 이 한 줄을 둔다.
//   <script defer src="/assets/me/me.js"></script>
// 파일을 못 받았거나 저장이 막힌 브라우저에서도 앱은 지금처럼 열려야 하므로, 앱은 늘 SynkMe?.start(…)로 부른다.
//
//   const me = globalThis.SynkMe?.start('mock');
//   me.lang()               어느 앱에서든 고르신 말. 고르신 적이 없거나 이 앱에 없는 말이면 null
//   me.quiet()              소리를 꺼 두셨나
//   me.calm()               움직임을 줄여 두셨나
//   me.pick('grade', 3)     고르셨다. 직접 누르거나 적으신 것만 적는다. 주소에 붙어 온 말이나 저절로 정해진 값은 적지 않는다
//   me.pick('grade', null)  비우셨다. 이 앱에서 하신 말씀이었으면 어디서나 빈칸이 되고, 다른 앱에서 온 것을 골라 둔 것이었으면 이 앱에서만 거둔다
//   me.unpick('grade')      방금 고르신 것을 이 앱의 되돌리기로 물리셨다. 고르시기 전으로 돌아가, 다른 앱에서 알려 주신 것이 다시 보인다. 그 뒤에 다른 창에서 새로 고르셨거나 지우셨으면 그대로 둔다
//   me.tell({ grade: 3 })   이 앱에 이미 적어 두신 것. 상자가 아직 모르는 것만 적고, 다른 앱에서 하신 말씀과 여기서 비우신 것은 그대로 둔다
//   me.tell({ … }, true)    창마다 따로 적어 두는 앱은 이렇게 부른다. 옛 창을 새로 고치신 것일 수 있어, 이 앱의 다른 창에서 하신 말씀도 그대로 둔다
//   me.did({ act: 'answer', thing, result })   하신 일 한 줄. 무엇을 적나는 표의 from에 있다
//   me.seat('한국어 급수')   이 앱의 자리에 넣을 값(value), 그 까닭 한 줄(why(말)), 되돌리기(undo()). 넣을 것이 없으면 null
//   me.invite({ … })        다른 앱에서 알려 주신 것으로 지금 이 화면이 달라질 때, 여기서도 쓸지 한 번 여쭙는다
//   me.sharing()            함께 쓰시나. 아직 여쭙지 않았으면 null이고, 그때는 켜고 끄는 줄도 보이지 않는다
//   me.share(true)          함께 쓰기를 켜고 끈다
//   me.words('ko')          켜고 끄는 줄과 되돌리기 단추의 글. 어느 앱에서나 같은 말로 보인다
//   me.forget()             이 앱에서 온 것을 지운다. 앱이 「기록 지우기」를 할 때 함께 부른다
//   me.meet()               지난번에 부른 뒤로 상자의 주인이 바뀌었으면 참. 로그인이나 로그아웃을 하신 뒤에 부른다
//
// 다른 창에서 끄시거나 지우시거나 로그아웃하셨을 수 있어, 어느 것을 부르든 상자가 달라졌는지부터 본다.
import { answer, fit, forget, note, ours, shelf, unsay } from './engine.mjs';
import { SAY, answered, because, card, texts } from './ask.mjs';
import { olds } from './old.mjs';
import { tables } from './table.mjs';
import { rounds } from './values.mjs';

const PLACE = 'synk.me.v1', NOW = `${PLACE}:now`, PAUSE = 30 * 60000;
export const SESSION = 'sb-qiwxeddwwnzkwalpsuty-auth-token'; // SYNK ID가 로그인을 남기는 칸. 누구신지만 보고 다른 것은 읽지 않는다
const FREE = tables.axes.filter((a) => a.cross === 'free').map((a) => a.id);
// 유학 앱은 적으신 것이 그 탭에만 남는다고 약속한다. 함께 쓰기를 켜신 동안에만 상자에 적고, 끄시면 상자에서 지운다. 고르신 말처럼 어디서나 통하는 것만 늘 적는다
const TAB = ['path'];
const here = globalThis.document?.currentScript?.src; // 카드의 모양과 글꼴, 움직임을 멈추는 calm.css는 이 파일 옆에 있다

const open = (win, name) => { try { const s = win[name]; s.getItem(PLACE); return s; } catch { return null; } };
const SHUT = { getItem: () => null, setItem: () => { throw new Error('저장이 막혀 있다'); }, removeItem: () => {} };
const keys = (store) => Array.from({ length: store?.length ?? 0 }, (_, i) => store.key(i));
/** 고르지 않으셨을 때 저절로 열리는 말 */
export const native = (nav) => [...(nav?.languages ?? []), nav?.language].map((l) => String(l ?? '').slice(0, 2).toLowerCase()).find((l) => ['ko', 'en', 'mn'].includes(l)) ?? 'en';
/** 지금 로그인하신 분. 로그인하지 않으셨으면 null이고, 칸은 있는데 읽지 못하면 undefined라 상자를 그대로 둔다 */
const asker = (local) => {
  let last = null, who = null;
  return () => {
    if (!local) return undefined;
    const raw = local.getItem(SESSION); if (raw === last) return who;
    last = raw; try { who = raw === null ? null : JSON.parse(raw).user.id || undefined; } catch { who = undefined; }
    return who;
  };
};

// 여기서 무엇이 잘못되든 앱은 멈추지 않는다. 까닭은 콘솔에 남기고, 앱에는 아는 것이 없을 때와 같은 답을 준다
const calmly = (f) => (...a) => { try { return f(...a); } catch (e) { console.error(e); return null; } };
const made = new WeakMap();
export const start = calmly((app, win = globalThis) => {
  if (!made.has(win)) made.set(win, {});
  return (made.get(win)[app] ??= Object.fromEntries(Object.entries(begin(app, win)).map(([k, f]) => [k, calmly(f)])));
});

function begin(app, win) {
  const now = () => Date.now(), local = open(win, 'localStorage'), whoIs = asker(local), doc = win.document;
  const desk = shelf(local ?? SHUT, tables, { now, stores: olds, old: (k) => local?.getItem(k) ?? null, ways: { device: native(win.navigator), round: (n) => rounds[n]?.[0] } });

  // 말, 소리, 움직임은 사람보다 기기를 따라간다. 로그인이나 로그아웃, 기록 지우기를 하셨다고 화면의 말이 바뀌지 않게, 지금 쓰이는 말씀을 옮겨 둔다
  const last = (id, from) => Object.entries(desk.box().rows).filter(([k, r]) => r.said && k.startsWith(from ? `${id}|${from}|` : `${id}|`)).sort(([, x], [, y]) => y.said.at - x.said.at)[0]; // 가장 나중에 하신 말씀. from을 주면 그 앱에서 하신 것만
  const settings = () => FREE.map((id) => last(id)).filter(Boolean);
  const put = (kept, at = 0) => kept.length && desk.change((b) => {
    for (const [k, r] of kept) {
      const id = [...k.split('|').slice(0, 2), b.dev].join('|'), had = b.rows[id], when = Math.max(at, r.said.at);
      if (!(had?.said?.at >= when)) b.rows[id] = { ...(had ?? { at: when, since: when, n: 0, sums: {} }), said: { ...r.said, at: when } };
    }
  });

  const shut = () => TAB.includes(app) && desk.box().open?.v !== true;
  let seen; const raw = () => local?.getItem(PLACE) ?? null, write = (fn) => { desk.change(fn); seen = raw(); }; // seen은 마지막으로 읽었거나 적은 상자
  const did = (e) => { if (!shut() || (e.act === 'pick' && FREE.includes(e.what))) write((b) => note(b, tables, { at: now(), ...e, app })); };
  const picked = {}; // 이 창에서 마지막으로 고르신 것(at)과 그 전에 이 앱에서 하셨던 말씀(back). 되돌리시면 back으로 돌아간다
  const has = (said, v) => said?.v === v || (!!said && 'base' in said && said.v[v] > 0); // 여럿을 고를 수 있는 것은 목록에 들어 있으면 같은 말씀이다
  // 이 기기를 함께 쓰시는 다른 분이 이 앱에서 이미 하신 말씀인가. LEVEL처럼 기기에 한 벌만 적어 두는 앱은 앞에 쓰시던 분의 것을 다시 알려 온다. 유학 앱은 계정마다 따로 적으니 보지 않는다
  const others = (what, v) => !TAB.includes(app) && keys(local).filter((k) => k.startsWith(`${PLACE}:@`) || k === `${PLACE}:guest`).some((k) => {
    try { return Object.entries(JSON.parse(local.getItem(k)).rows).some(([id, r]) => id.startsWith(`${what}|${app}|`) && has(r.said, v)); } catch { return false; }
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

  let since = null; // 재기 시작한 때. 가려진 동안과, 유학 앱에서 함께 쓰기를 켜지 않으신 동안은 비어 있다
  const run = () => { if (!doc || doc.hidden || shut()) since = null; else since ??= now(); };
  const stop = () => { const from = since; since = null; if (from === null || shut()) return; const all = visits(); keep({ ...all, [app]: { ms: (all[app]?.ms ?? 0) + now() - from, last: now() } }); };
  const visit = () => { if (shut() || visits()[app]) return; did({ act: 'open' }); keep({ ...visits(), [app]: { ms: 0, last: now() } }); };

  let filled, minute, still = null; const clock = () => Math.floor(now() / 60000);
  const value = (slot) => { const f = filled.find((x) => x.slot === slot); return f?.used ? f.value : null; }, calm = () => value('움직임') === 'reduced';
  const fill = () => {
    filled = fit(app, tables, desk.box(), now()); seen = raw(); minute = clock(); run();
    // 앱의 모양에서 움직이는 것은 여기서 한꺼번에 멈춘다. 스크립트로 움직이는 것은 앱이 me.calm()을 보고 멈춘다
    if (!calm()) { still?.remove(); still = null; } else if (!still && doc && here) { still = doc.createElement('link'); still.rel = 'stylesheet'; still.href = new URL('calm.css', here).href; doc.head.append(still); }
  };
  /** 상자의 주인을 지금 로그인하신 분으로 맞춘다. 바뀌었으면 참 */
  const swap = () => {
    const who = whoIs(), had = desk.box().who; if (who === undefined || (who ?? undefined) === had) return false;
    stop(); settle(true); // 앞에 쓰시던 분의 시간은 그분의 상자에 적고 바꾼다
    const kept = settings(); if (had) desk.leave();
    // 다른 분이 로그인하신 적이 있는 기기라면 로그인하시기 전의 것을 합치지 않는다. 그 상자는 로그아웃하실 때 제자리로 돌아온다
    if (who) desk.enter(who, !keys(local).some((k) => k.startsWith(`${PLACE}:@`) && k !== `${PLACE}:@${who}`));
    put(kept); desk.catchUp();
    return true;
  };
  // 채우는 것이 먼저, 여셨다고 적는 것이 나중이다. 거꾸로 하면 며칠 만에 오셨는지가 늘 0이 된다
  const look = () => { if (swap()) { fill(); visit(); } else if (raw() !== seen || clock() !== minute) fill(); }; // 분이 바뀌면 다시 셈한다. 열어 둔 사이 시험 날이 지났을 수 있다
  swap(); desk.catchUp(); settle(); fill(); visit();
  let met = desk.box().who, asked; // 앱이 알고 있는 주인, 카드로 여쭌 분
  if (doc) {
    doc.addEventListener('visibilitychange', () => { if (doc.hidden) stop(); else run(); });
    win.addEventListener('pagehide', stop); win.addEventListener('pageshow', run);
    // 다른 창에서 답하셨거나 다른 분이 로그인하셨으면 이 창의 카드도 거둔다
    win.addEventListener('storage', calmly((e) => { if (e.key && e.key !== PLACE && e.key !== SESSION) return; look(); const v = sharing(); if (v !== null || desk.box().who !== asked) answered(win, v); }));
  }

  const drop = (id) => { const kept = settings().filter(([k]) => k.split('|')[1] === id); desk.change((b) => forget(b, id, now())); put(kept, now() + 1); };
  const sharing = () => { const v = desk.box().open?.v; return v === true || v === false ? v : null; };
  const share = (v) => {
    look();
    desk.change((b) => {
      // 되돌려 닫아 두신 자리는 껐다가 다시 켜실 때 함께 열린다
      if (v && b.open?.v === false) for (const k of Object.keys(b.off)) if (b.off[k].v) b.off[k] = { v: false, at: now() };
      b.open = { v, at: now() };
    });
    if (!v) { TAB.forEach(drop); keep(Object.fromEntries(Object.entries(visits()).filter(([id]) => !TAB.includes(id)))); }
    fill(); visit();
  };
  return {
    lang: () => { look(); return value('화면 말'); },
    quiet: () => { look(); return value('소리') === false; },
    calm: () => { look(); return calm(); },
    pick(what, v) {
      look(); if (shut() && !FREE.includes(what)) return;
      const back = last(what, app)?.[1].said;
      if (v !== null || last(what)?.[0].split('|')[1] === app) did({ act: 'pick', what, pick: v, by: 'said' });
      else write((b) => { unsay(b, what, app); answer(b, filled.filter((f) => f.axis === what && f.changed), 'undid', now()); });
      picked[what] = { back, at: last(what, app)?.[1].said.at, who: desk.box().who }; fill();
    },
    unpick(what) {
      look(); const p = picked[what], at = last(what, app)?.[1].said.at; delete picked[what];
      if (p && at && at === p.at && desk.box().who === p.who) { write((b) => unsay(b, what, app, p.back)); fill(); }
    },
    tell(values, perTab = false) {
      look();
      for (const [what, v] of Object.entries(values)) {
        if (v === null || v === undefined) continue;
        const [key, row] = last(what) ?? [], mine = ours(tables, what, app, v), known = key && (perTab || key.split('|')[1] !== app || row.said.v === null || has(row.said, mine));
        if (!known && !others(what, mine)) did({ act: 'pick', what, pick: v, by: 'said' });
      }
      fill();
    },
    did(e) { look(); did(e); },
    seat(slot) {
      look(); const f = filled.find((x) => x.slot === slot);
      return f?.used && f.changed ? { value: f.value, from: f.from, why: (lang) => because(lang, f), undo() { look(); desk.change((b) => { answer(b, [f], 'undid', now()); }); fill(); } } : null;
    },
    sharing: () => { look(); return sharing(); },
    share,
    words: (lang) => { const { name, on, off, stop, join, undo } = SAY[lang] ?? SAY.en; return { name, on, off, stop, join, undo }; },
    /** slots는 이 화면에서 아직 비어 있는 자리와, 그 값이 들어오면 화면이 정말 달라지는지를 보는 함수. 다른 앱에서 온 값으로 달라질 때만 카드를 내고 참을 준다. 이미 답하셨으면 거짓.
     *  카드의 모양을 받는 사이 손수 고르시거나 다른 화면으로 가셨을 수 있어, 띄우기 직전에 slots를 한 번 더 부른다. 그때의 화면을 보고 답하게 적는다.
     *  lang은 이 앱의 지금 말이나 그것을 주는 함수, foot은 끄는 줄을 어디에 두었나(page 화면 맨 아래, menu 메뉴, set 설정, mine 내 정보), done은 답하신 뒤에 부를 것 */
    invite({ slots, lang = 'ko', foot = 'page', done = () => {} }) {
      if (!doc || !here) return false;
      const ask = () => {
        look(); asked = desk.box().who; if (sharing() !== null) return null;
        const b = desk.box(), would = fit(app, tables, { ...b, open: { v: true, at: 0 } }, now()).filter((f) => f.used && f.changed && f.from.length && slots[f.slot]?.(f.value));
        const f = would.sort((x, y) => (y.need.glad ?? 1) * y.trust - (x.need.glad ?? 1) * x.trust)[0]; if (!f) return null;
        const named = f.axis !== 'name' && !!last('name')?.[1].said.v; // 지우신 이름은 가져오지 않는다
        return { ...texts(typeof lang === 'function' ? lang() : lang, { axis: f.axis, from: f.from.length === 1 ? f.from[0] : null, foot, named }), calm: calm() };
      };
      // 카드가 떠 있는 사이 다른 분이 로그인하셨으면 그 답은 그분의 것이 아니다
      return card(win, here, ask, (yes) => { look(); if (yes !== null && sharing() === null && desk.box().who === asked) share(yes); done(sharing() === true); });
    },
    forget() { look(); drop(app); fill(); },
    meet() { look(); const { who } = desk.box(), moved = who !== met; met = who; return moved; },
  };
}
