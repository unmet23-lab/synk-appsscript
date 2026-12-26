// 가게 안의 놀이 셋(부엌, 노래, 길)을 골목 위에 앉힌다. 놀이는 저마다의 폴더에 있고(experiences/synk-kitchen 같은), 가게에 들어갈 때 비로소 받는다.
// 약속은 experiences/synk-games/README.md: mount(el, { deck, skin, lang, calm, mute, best, onward, onEnd, onLeave }) → { pause, resume, leave }
import { get } from './art.mjs';
import { WORDS } from './words.mjs';

const HOME = '/games/';
/** 놀이의 코드와 말 묶음. hold는 앉자마자 혼자 시작하는 놀이라, 몽글이 다 들어갈 때까지 붙들어 둔다. font는 그 놀이가 앱에 기대는 온전한 글꼴이다. 골목의 글꼴은 골목에 나오는 글자만 남긴 것이다. porch는 나가는 단추가 없는 첫 화면에 아직 있는가 */
export const GAMES = {
  kitchen: { at: 'synk-kitchen/game.mjs', deck: 'synk-games/decks/hangul-w1.json', hold: true },
  song: { at: 'synk-beat/game.mjs', deck: 'synk-games/decks/hangul-w1.json', font: './fonts/suit-full.woff2' },
  road: { at: 'synk-rally/game.mjs', deck: 'synk-rally/decks/rally-1.json', porch: (api) => api?.phase === 'ready' },
};
/** 놀이의 끝 화면에서 골목으로 돌아오는 단추의 말 */
const ONWARD = { ko: '계속', mn: 'Үргэлжлүүлэх', en: 'Keep going' }, LEAVE = { ko: '나가기', mn: 'Гарах', en: 'Leave' };

/** 크롬은 한 번 못 받은 코드를 같은 주소로는 다시 받지 않는다. 놀이 폴더 이름의 글자를 %로 바꿔 적으면 서버에는 같은 자리이고 브라우저에는 새 주소라, 딸린 파일까지 새로 받는다. n은 몇 번 놓쳤는지 */
export const anew = (url, n) => url.replace(/(\/games\/)([^/]+)/, (_, home, name) => home + [...name].map((c, i) => ((n >> i) & 1 ? `%${c.charCodeAt(0).toString(16)}` : c)).join(''));
/** 한 자리에서 이어 한 판들은 한 결과다. 앞 판에 나온 말은 앞 판의 답이 처음 답이고, 묶음에 없는 말이나 꼴이 어긋난 칸은 읽지 않는다 */
export function joined(last, r, ids) {
  const before = last?.items ?? [], old = new Set(before.map((q) => q.id)), sec = Number(r?.seconds);
  const rows = (Array.isArray(r?.items) ? r.items : []).filter((q) => q && ids.has(q.id) && typeof q.right === 'boolean').map((q) => ({ id: q.id, right: q.right, first: q.first === true && !old.has(q.id) }));
  return { rounds: (last?.rounds ?? 0) + 1, seconds: (last?.seconds ?? 0) + (sec > 0 ? sec : 0), items: [...before, ...rows], keep: r?.keep ?? last?.keep ?? null };
}
/** 말마다 하나로 읽는다: 2는 처음에 스스로 알아들은 말, 1은 도움을 받아 알아들은 말, 0은 놓친 말 */
export function tally(items) { const out = new Map(); for (const q of items) { const was = out.get(q.id), now = q.right ? (q.first ? 2 : 1) : 0; out.set(q.id, was === undefined ? now : was === 2 || now === 2 ? 2 : Math.min(was, now)); } return out; }

/** 놀이에 들어갈 때 기록 한 칸을 쌓아 두면 휴대폰의 뒤로 단추가 앱을 닫지 않고 골목으로 데려온다. 보통으로 나오면 그 칸을 도로 뺀다. 되감는 데는 틈이 걸리니, 그사이 다른 놀이에 들어가면 다 되감긴 다음에 쌓는다 */
export function createBack(win = globalThis) {
  let on = null, put = false, skip = 0; const push = () => { try { win.history.pushState({ alley: 1 }, ''); put = true; } catch { /* 기록이 막힌 창 */ } }, unwind = () => { put = false; skip += 1; win.history.back(); };      // 쌓지 못했으면(put) 되감지도 않는다
  win.addEventListener?.('popstate', () => { if (skip) { skip -= 1; if (!skip && on && !put) push(); return; } const f = on; on = null; put = false; f?.(); });
  if (win.history?.state?.alley) unwind();      // 놀이 도중에 새로 고친 창에는 그 칸이 남아 있다
  return { open(f) { if (!on && !skip) push(); on = f; }, close() { if (!on) return; on = null; if (put) unwind(); } };
}
/** 놀이를 한 번만 놓아준다. 거두다 탈이 나도 골목은 그대로 돌아온다 */
const freed = new WeakSet(), free = (api) => { if (!api || freed.has(api)) return; freed.add(api); try { api.leave?.(); } catch (e) { console.warn(e); } };
const make = (tag, cls) => { const e = document.createElement(tag); e.className = cls; return e; };
/** 길은 출발하기 전 첫 화면에 나가는 단추가 없다. 부엌과 노래의 ✕가 있는 그 자리에 하나 얹어 두고, 차가 떠나면 거둔다. 그 뒤로는 놀이의 멈춤 단추가 그 자리를 쓴다 */
function porch(V, lang) {
  const still = GAMES[V.name].porch; if (!still?.(V.api)) return; const b = V.el.appendChild(make('button', 'leave')), key = (e) => { if (e.code === 'Escape') V.quit(); };
  b.type = 'button'; b.setAttribute('aria-label', LEAVE[lang] ?? LEAVE.en); b.addEventListener('click', V.quit); for (const k of ['keydown', 'keyup']) b.addEventListener(k, (e) => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); }); globalThis.addEventListener('keydown', key);      // 이 단추에서 누른 글쇠를 놀이가 「출발」로 듣지 않게 한다
  const look = () => { if (!V.gone && still(V.api)) requestAnimationFrame(look); else { b.remove(); globalThis.removeEventListener('keydown', key); } }; look();
}
const pages = (n) => new Promise((done) => { const step = () => { if ((n -= 1) < 0) done(); else requestAnimationFrame(step); }; step(); });

export function createArcade({ lang = 'en', keep, calm = () => false, muted = () => false, load = (url) => import(url), back = createBack() }) {
  const code = new Map(), files = new Map(), decks = new Map(), lost = new Map(); let live = null;
  const read = (k) => { try { const v = JSON.parse(keep.get(k)); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } }, write = (k, v) => keep.put(k, JSON.stringify(v));
  /** 한 번 놓친 것은 다음에 다시 받는다 */
  const once = (map, key, bring) => { if (!map.has(key)) { const p = bring(); map.set(key, p); p.catch(() => { if (map.get(key) === p) map.delete(key); }); } return map.get(key); };
  /** 이 놀이를 받다 놓쳤다. 다음에는 코드부터 새 주소로 받는다 */
  const drop = (name) => { lost.set(name, (lost.get(name) ?? 0) + 1); code.delete(name); files.delete(name); };
  const bring = (name) => once(code, name, () => load(anew(new URL(HOME + GAMES[name].at, location.href).href, lost.get(name) ?? 0)).catch((e) => { drop(name); throw e; }));
  /** 못 받아도 놀이는 연다. 빠진 글자만 기기의 글꼴로 보인다 */
  const type = (name) => (GAMES[name].font ? once(files, `${name}/font`, async () => { const f = new FontFace('SUIT', `url(${GAMES[name].font})`, { weight: '100 900' }); await f.load(); document.fonts.add(f); }).catch(() => {}) : null);
  const words = (name) => once(decks, GAMES[name].deck, async () => { const d = await (await get(HOME + GAMES[name].deck)).json(); if (!Array.isArray(d?.items)) throw new Error('말 묶음이 아니다'); return d; });
  const made = () => { try { return new Set(JSON.parse(keep.get('made'))); } catch { return new Set(); } };
  /** 이미 알아들은 말과 놓친 말을 함께 건넨다. 아는 말은 먼저 듣게 하고, 놓친 말은 더 자주 나온다. 골목에서 만들어 본 말도 아는 말이다. 글자가 같아도 뜻이 다르면(먹는 밤과 깜깜한 밤) 아니다 */
  const learnt = (deck) => { const h = read('heard'), mine = made(), ids = (f) => deck.items.filter(f).map((o) => o.id); return { ...deck, known: ids((o) => (h[o.id] === undefined ? mine.has(o.ko) && o.mean?.en === WORDS[o.ko]?.en : h[o.id] === 2)), weak: ids((o) => h[o.id] === 0) }; };
  const A = {
    /** 시험할 때만 덧붙이는 것(스스로 달리는 차 같은) */
    extra: {},
    get on() { return Boolean(live); }, get now() { return live; },
    /** 지난 판에서 이어 갈 것(점수, 지난 길, 열린 요리) */
    best: (name) => read('games')[name] ?? null,
    /** 다음에 권할 놀이: 지난번에 한 것의 다음 */
    turn: () => { const all = Object.keys(GAMES); return all[(all.indexOf(keep.get('played')) + 1) % all.length]; },
    /** 문이나 판을 열었을 때 미리 받아 둔다. 데이터를 아끼는 손님에게는 부르지 않고, 못 받아도 조용히 지나간다 */
    warm: (name) => { if (live || !GAMES[name] || globalThis.navigator?.connection?.saveData) return; Promise.all([bring(name), words(name), type(name)]).then(([m, deck]) => m.warm && once(files, name, async () => m.warm({ deck: learnt(deck), skin: 'hangul', lang }))).catch(() => {}); },
    /** 휴대폰의 뒤로 단추나 Esc: 놀이의 닫기를 누른 것과 같다 */
    leave: () => live?.quit(),
    /**
     * 놀이를 안 보이게 앉힌다. ready는 첫 그림이 다 그려졌는가(못 열었거나 그만두었으면 거짓), show()는 덮개를 띄우고 다 덮이면 끝난다, over는 놀이에서 나왔다, lift()는 덮개를 걷는다.
     * 덮개의 맨 밑(snap)에는 골목이 제 모습을 떠 둔다. 놀이가 떠난 자리에 까만 바탕 대신 그것이 보인다. ended(이번에 한 판들, 말마다의 답)는 한 판이 끝날 때마다 불린다
     */
    sit: (name, { ended = null } = {}) => {
      live?.quit(); let over = null, coming = null, early = null, nth = 0; const el = make('div', 'visit'), snap = el.appendChild(make('canvas', 'snap')), seat = el.appendChild(make('div', 'seat')), V = { name, el, snap, seat, api: null, on: false, gone: false, failed: false, result: null, over: new Promise((r) => { over = r; }) };
      live = V; el.dataset.game = name; el.inert = true; document.body.append(el);
      const done = () => { if (V.gone) return; V.gone = true; if (live === V) live = null; back.close(); over(); };
      V.quit = () => { if (V.gone) return; const api = V.api ?? early; done(); free(api); }; back.open(V.quit);
      const end = (deck, ids) => (r) => {
        if (V.gone) return; V.result = joined(V.result, r, ids); const heard = tally(V.result.items); write('heard', { ...read('heard'), ...Object.fromEntries(heard) }); if (r?.keep) write('games', { ...read('games'), [name]: r.keep }); keep.put('played', name);
        try { ended?.(V.result, heard); } catch (e) { console.warn(e); }
      };
      V.ready = (async () => {
        try {
          const got = await Promise.race([Promise.all([bring(name), words(name), type(name)]), V.over]); if (V.gone) return false; const [m, all] = got, deck = learnt(all), ids = new Set(deck.items.map((o) => o.id));
          for (let mute = null; mute !== muted();) {      // 놀이는 앉을 때 한 번만 소리를 켤지 묻는다. 기다리는 동안 손님이 소리를 껐거나 켰으면 놓아주고 다시 앉힌다
            const old = V.api, me = nth += 1; V.api = early = null; mute = muted(); if (old) { free(old); seat.replaceChildren(); }
            coming = Promise.resolve(m.mount(seat, { deck, skin: 'hangul', lang, calm: calm(), mute, best: A.best(name), onward: ONWARD[lang] ?? ONWARD.en, ...A.extra, onEnd: end(deck, ids), onLeave: () => { if (me === nth) done(); }, began: (h) => { if (me === nth) early = h; } })); const api = await Promise.race([coming, V.over]);      // 부엌은 첫 그림을 받기 전에 손잡이부터 준다(began). 그때 그만두어도 바로 놓아줄 수 있다
            if (V.gone) { coming.then(free, () => {}); return false; } V.api = api;
          }
          if (GAMES[name].hold) V.api.pause?.(); await pages(2); return !V.gone;
        } catch (e) { console.warn(e); coming?.then(free, () => {}); if (!V.gone) { V.failed = true; drop(name); done(); } return false; }
      })();
      V.show = async () => { if (V.gone) return; V.on = true; el.inert = false; el.dataset.on = ''; porch(V, lang); if (GAMES[name].hold) V.api.resume?.(); await new Promise((r) => { setTimeout(r, calm() ? 220 : 460); }); };
      V.lift = () => el.remove(); return V;
    },
  };
  return A;
}
