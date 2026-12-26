// 「부엌」: 손님이 말한 대로 만들면 그 맛이 난다. 앱은 mount 하나만 부른다(약속은 experiences/synk-games/README.md).
import { Night } from './core/night.mjs';
import { LINES, NIGHTS, nightFor } from './core/orders.mjs';
import { ITEMS, WORDS, finder, meaning } from './core/words.mjs';
import { byHand, printOf, letterOf, nameOf, rare } from './core/note.mjs';
import { FOOD, LATER, Scene, redOf } from './view/scene.mjs';
import { platesOf } from './view/stage.mjs';
import { isWide } from './view/wide.mjs';
import { filesOf } from './view/guest.mjs';
import { Hud } from './view/hud.mjs';
import { Wall } from './view/wall.mjs';
import { Sound } from './sound.mjs';
import { ALWAYS, drop, stock, take } from './net.mjs';

/** 그림이 준비된 손님 */
export const READY = ['yuzu', 'solio', 'moru', 'mongle', 'bito', 'noya', 'phone'];
const TOP = ['mn', 'en', 'ko'], COUNT = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟'], TAIL = ['이에요', '이요', '예요', '개요', '도요', '하고', '요', '도', '은', '는', '이', '가', '을', '를', '만', '의', '에', '에는', '에서', '으로', '보다', '만큼', '까지', '밖에', '부터', '한테', '처럼'];

/** 말 속의 한 어절에서 뜻을 찾을 낱말: 「어묵도」 → 어묵, 「네」「개」 → 네 개 */
export function wordIn(p, i, parts, find = null) {
  if (p === '저,') return null;          // 말을 꺼내는 소리이지 「나」가 아니다
  if (p === '제가') return '저';
  const bare = (x) => (x ?? '').replace(/[^가-힣]/g, ''), a = bare(p), next = bare(parts[i + 1]), prev = bare(parts[i - 1]), has = (w) => WORDS[w] || find?.(w), cut = (w) => TAIL.filter((t) => w.length > t.length && w.endsWith(t)).map((t) => w.slice(0, -t.length));
  if (COUNT.includes(a) && a && /^개/.test(next) && has(a + ' 개')) return a + ' 개'; if (/^개/.test(a) && COUNT.includes(prev) && prev && has(prev + ' 개')) return prev + ' 개'; for (const [x, y] of [['안', next === '안' ? bare(parts[i + 2]) : next], ['또', next]]) if (a === x && has(`${x} ${y}`)) return `${x} ${y}`; for (const x of ['안', '또']) if (prev === x && has(`${x} ${a}`)) return `${x} ${a}`;
  for (const [x, y] of PAIRS) if (has(`${x} ${y}`) && ((a === x && next.startsWith(y)) || (prev === x && a.startsWith(y)))) return `${x} ${y}`;
  if (has(a)) return a; const one = cut(a); return one.find(has) ?? one.flatMap(cut).find(has) ?? STEMS.find(([stem]) => a.startsWith(stem))?.[1] ?? null;
}
/** 둘이 붙어 한 뜻인 말 */
const PAIRS = [['두', '배'], ['한', '명'], ['사람', '수'], ['이십', '분'], ['바로', '앞'], ['조금도', '못']];
/** 모양이 바뀐 말: 앞머리 → 뜻을 적어 둔 꼴 */
const STEMS = [['포장', '포장하다'], ['모자라', '모자라다'], ['매운', '맵다'], ['매워', '맵다'], ['못', '못'], ['반면', '-는 반면'], ['대로', '-는 대로'], ['남기', '남기다'], ['남', '남다'], ['가져가', '가져가다'], ['가지고', '가져가다'], ['담아', '담다'], ['담겨', '담다'], ['찾으러', '찾다'], ['시키', '시키다'], ['시켰', '시키다'], ['시킨', '시키다'], ['돼', '되다'], ['됐', '되다'], ['되는', '되다'], ['온대', '오다'], ['가야', '가다'], ['갈게', '가다'], ['불었', '불다'], ['넣', '넣다'], ['빼', '빼다'], ['안 먹', '먹다'], ['먹', '먹다'], ['주문', '주문하다'], ['좋아하', '좋아하다'], ['물어', '물어보다'], ['부탁', '부탁하다'], ['끝나', '끝나다']];

const RADIO = 1.45;          // 골목 라디오의 크기. 손님이 말하면 물러나고 냄비가 끓으면 묻힌다

/** 그림과 소리가 있는 곳 */
const HOME = new URL('./assets', import.meta.url).href;
/** 글꼴의 이름과 파일. 앱이 이미 갖고 있는 것은 받지 않는다 */
const FONTS = [['SUIT Variable', 'suit'], ['Inter Tight Variable', 'inter']], fontsHere = () => new Set([...document.fonts].map((f) => f.family.replace(/"/g, '')));
/** 문이 열리고 첫 손님이 오기까지 나는 소리 */
const EARLY = { white: ['day', 'ring', 'pickup'], night: ['bulb', 'night', 'cloth'] };
const isWhite = (skin, deck) => (skin ?? deck?.app) === 'level', faceOf = (o) => o.pic ?? o.who, plateOf = (white, w, h) => (white ? 'w' : '') + (isWide(w, h) ? 'l' : 'p');

let asked = 0;          // 미리 받기의 차례. 게임이 앉기 시작하면 하나 올라가고, 미리 받던 쪽은 더 청하지 않고 물러난다
/**
 * 앱이 게임을 고르는 화면에서 부른다. 첫 손님을 맞을 때까지 드는 파일을 첫 그림, 목소리, 재료의 차례로 받아만 둔다(3MB 아래). 뒤에 오는 mount가 그대로 꺼내 쓰고, 오는 중인 것도 이어받는다.
 * 화면과 그림판과 소리판은 건드리지 않는다. 못 받은 것이 있어도 조용히 끝나고, 그것은 mount가 제 손으로 받는다.
 */
export async function warm({ deck = null, skin = null, base = HOME } = {}) {
  const mine = ++asked, white = isWhite(skin, deck), read = async (url, as) => { const b = mine === asked ? await stock(url) : null; if (!b) throw new Error('물러난다: ' + url); return new Response(b)[as](); }, all = (list) => Promise.all(list.map((f) => (mine === asked ? stock(`${base}/${f}`) : null)));
  try {
    const first = nightFor(deck, null).orders[0], guest = filesOf(white ? 'phone' : faceOf(first)), key = plateOf(white, innerWidth, innerHeight), [plate] = await Promise.all([read(`${base}/${key}.json`, 'json'), all(['lut.bin', ...(white ? guest : [])])]), { want, extra } = platesOf(plate); await all([...want, ...extra].map((n) => `${key}_${n}.webp`));
    const snd = new Sound({ base, get: read }); await snd.load(EARLY[white ? 'white' : 'night']); await snd.more([first.who]); const has = fontsHere(); await all([...FOOD, ...(white ? [] : guest), ...FONTS.filter(([n]) => !has.has(n)).map(([, f]) => `font/${f}.woff2`)]);
  } catch { /* 줄이 끊겼거나 게임이 먼저 앉았다 */ }
}

/**
 * 게임을 앉힌다. 첫 그림이 화면에 오른 뒤에 손잡이 { pause, resume, leave }를 준다. 못 앉으면 붙인 것을 모두 치우고 까닭을 던진다.
 * 앉는 사이에 나가기를 누르면 그 자리에서 치우고 onLeave를 부른다. 그때 주는 손잡이는 눌러도 아무 일도 하지 않는다.
 * tries는 첫 그림을 몇 번까지 다시 받을지, began은 앉기 시작하자마자 손잡이를 받을 함수다(그림판을 잃고 다시 설 때 쓴다).
 */
export async function mount(el, options) { const undo = []; try { return await sit(el, undo, options); } catch (e) { for (const f of undo) try { f(); } catch (x) { console.error(x); } throw e; } }
async function sit(el, undo, { deck = null, skin = null, lang = 'mn', calm = false, mute = false, best = null, onward = null, me = null, onEnd = () => {}, onLeave = () => {}, orders = null, auto = !!navigator.userActivation?.hasBeenActive, base = HOME, tries = 4, began = () => {} } = {}) {
  asked++; const level = isWhite(skin, deck), L = lang === 'ko' ? 'en' : lang, find = finder(deck); let plan = { ...nightFor(deck, best), menu: best?.menu ?? [] }; const night0 = () => (orders ?? plan.orders).filter((o) => READY.includes(faceOf(o))), who = [...new Set(night0().map((o) => o.who))], pics = [...new Set(night0().map(faceOf))];
  let night = null, scene = null, wall = null, ro = null, live = true, paused = false, held = false, last = 0, raf = 0, dpr = 1, slow = 0, frames = 0, falls = 0, photo = null, ended = false, heir = null, gone = false, left = false, kept = best, set = false, due = false, here = el.isConnected; const shots = [], hands = new Map(), lit = new Map(), off = new AbortController(), get = (url, as, n) => take(url, as, n, off.signal);
  const gloss = (p, i, parts) => { const ko = wordIn(p, i, parts, find), mean = ko && meaning(ko, L, find); return mean ? { ko, mean } : null; };
  const hud = new Hud(el, { lang, gloss, mute, ink: level, onWord: (ko) => { night?.peek(ko); snd.play('pick', { gain: 0.4 }); }, onLeave: () => leave(), onMute: (m) => snd.setMute(m) }), snd = new Sound({ base, mute, phone: level, get });
  // 멈추고 나가기. 첫 그림을 받는 동안에도 나가기 단추는 떠 있으니 맨 먼저 갖춘다. 앱이 멈춘 것(held)과 화면이 가려진 것은 따로여서, 둘 다 풀려야 다시 흐른다
  const sync = () => { const p = held || document.hidden; if (p === paused || !live) return; paused = p; if (p) { snd.pause(); return; } last = performance.now(); if (night?.opened) snd.resume(); else if (due) open(); };
  const pause = () => { held = true; if (heir) heir.pause(); else sync(); }, resume = () => { held = false; if (heir) heir.resume(); else sync(); };
  /** 앉고 노는 동안의 시계는 이것으로만 건다. shot이면 다음 그림이 먼저 와도 끝난다. 나가면 함께 거두고, 기다리던 쪽은 그 자리에서 돌려보낸다 */
  const naps = new Set(), nap = (ms, shot = false) => new Promise((ok) => { let r = 0; const end = () => { naps.delete(end); clearTimeout(id); cancelAnimationFrame(r); ok(); }, id = setTimeout(end, ms); naps.add(end); if (shot) r = requestAnimationFrame(end); }), rouse = () => { for (const f of [...naps]) f(); };
  // still은 손과 시계와 소리를 멈추고, bare는 화면에 남은 그림을 걷는다
  const still = () => { if (!live) return false; live = false; off.abort(); drop(); rouse(); cancelAnimationFrame(raf); ro?.disconnect(); for (const f of [sync, revive]) document.removeEventListener('visibilitychange', f); snd.close(); if (scene) scene.gone = true; return true; }, bare = () => { wall?.hide(); hud.remove(); scene?.close(); };
  const shut = () => { if (still()) bare(); }; undo.push(shut);
  /** 나간다고 앱에 알린다. 앱이 약속을 돌려주면 마지막 그림을 그때까지(길어야 1.5초) 세워 두었다가 걷고, 아니면 바로 걷는다 */
  const leave = () => {
    if (left) return; if (heir) { heir.leave(); return; } left = true; const mine = still(); rouse(); hud.root.inert = true;
    let till, late; const clear = () => { clearTimeout(late); if (mine) bare(); }; try { till = onLeave(); } finally { if (till?.then) Promise.race([till, new Promise((ok) => { late = setTimeout(ok, 1500); })]).then(clear, clear); else clear(); }
  };
  /** 앉는 차례의 한 걸음(job). 이미 나갔으면 시작하지도 않는다. 못 하면 치우고 까닭을 던진다. 그사이 나갔거나 앱이 자리를 치웠으면 거짓이다 */
  const seat = async (job) => { if (!live) return false; try { await job(); } catch (e) { if (live) { shut(); throw e; } } if (live && here && !el.isConnected) shut(); return live; };
  const api = { pause, resume, leave, get set() { return heir ? heir.set : set; }, get scene() { return heir?.scene ?? scene; }, get hud() { return heir?.hud ?? hud; }, get snd() { return heir?.snd ?? snd; }, get wall() { return heir?.wall ?? wall; }, redOf, get night() { return heir?.night ?? night; }, set night(v) { night = v; } };
  document.addEventListener('visibilitychange', sync); sync();
  if (auto) { snd.unlock(); if (paused) snd.pause(); }          // 앱에서 누르고 들어온 그 손길로 소리를 연다. 기다린 뒤에 열면 아이폰이 막고, 문이 열리는 순간 화면이 멈칫한다
  /** 가장 키 큰 손님, 유주의 잎 끝 높이(세상 자리). 다른 손님은 1.16을 넘지 않는다 */
  const LEAF = 1.32, panOf = (x) => (x ?? 0) * 0.7;

  // ───── 화면에서 일어난 일에 소리를 붙인다
  let drops = false;          // 파는 두 조각에 한 번만 소리를 낸다. 조각마다 내면 콩 쏟아지는 소리가 된다
  const heard = {
    pick: (d) => snd.play(d.item === 'gochu' ? 'scoop' : 'pick', { gain: 0.8 }), put: () => snd.play('pick', { gain: 0.5, rate: 0.9 }), pluck: () => snd.play('stir', { gain: 0.5 }),
    land: (d) => { const wet = d.item === 'pa', dry = d.item === 'ramyeon'; if (dry) snd.play('noodle', { gain: 0.8, pan: panOf(d.x) }); if (!wet || (drops = !drops)) snd.play(d.item === 'gochu' ? 'blob' : d.item === 'eomuk' ? 'flop' : wet ? 'drip' : d.big ? 'plunge' : 'plop', { gain: wet ? 0.45 : dry ? 0.45 : 0.95, pan: panOf(d.x), rate: d.item === 'egg' ? 0.92 : d.item === 'tteok' ? 0.94 : 1, vary: wet ? 0.12 : 0.09 }); if (d.hot && !wet) snd.play('sizzle', { gain: 0.5 }); night.add(d.item); if (d.item !== 'pa') buzz(8); },
    board: () => snd.play('board', { gain: 0.8 }), chop: (d) => { snd.play('chop', { gain: (d.i % 2 ? 0.72 : 0.98), rate: (d.i % 2 ? 1.05 : 0.97) + 0.006 * d.i, vary: 0.09 }); buzz(5); }, stir: () => snd.play('stir', { gain: 0.24 }), pour: () => snd.play('pour', { gain: 0.9 }), kettle: () => snd.play('lid', { gain: 0.30, rate: 1.22 }), sweep: () => snd.play('sweep', { gain: 0.9 }), crack: () => snd.play('egg', { gain: 1 }), dip: () => snd.play('dip', { gain: 0.5 }), scoop: () => snd.play('dip', { gain: 0.66 }), clink: (d) => snd.play('clink', { gain: 0.6 * d.k, vary: 0.07 }), lift: () => snd.play('drip', { gain: 0.5 }), fill: () => snd.play('ladle', { gain: 0.58, vary: 0.08 }), plate: (d) => { if (d.item !== 'pa') snd.play(d.item === 'eomuk' ? 'flop' : 'plop', { gain: 0.30, rate: 1.10, vary: 0.08 }); },
    cover: () => { snd.play('lid', { gain: 0.8, rate: 0.86 }); buzz(8); }, uncover: () => { snd.play('lid', { gain: 0.42, rate: 1.04 }); snd.play('hiss', { gain: 0.16, rate: 0.8 }); }, ring: (d) => { snd.play('ring', { gain: 0.9, vary: 0 }); if (d.n) buzz(12); }, hangup: () => snd.play('hangup', { gain: 0.8 }),
    tap: () => snd.play('tap', { gain: 0.7 }), bowl: (d) => snd.play(level ? 'paperbowl' : 'bowl', { gain: d.empty ? 0.9 : 0.6 }), slide: () => snd.play('slide', { gain: 0.5 }), munch: () => snd.play('munch', { gain: 0.62, vary: 0.07 }), chew: (d) => snd.play('chew', { gain: [0.60, 0.46, 0.52][d.n], vary: 0.10 }), low: () => snd.play('knob', { gain: 0.45, rate: 0.96 }), stab: () => snd.play('pick', { gain: 0.42, rate: 1.18, vary: 0.10 }), tick: () => snd.play('bowl', { gain: 0.20, rate: 1.85 }), cup: () => snd.play('cup', { gain: 0.7 }), gulp: () => snd.play('gulp', { gain: 0.9 }), hiss: () => snd.play('hiss', { gain: 1 }), fire: () => snd.play('fire', { gain: 1 }),
  };
  const buzz = (ms) => { if (!calm) navigator.vibrate?.(ms); };
  scene = new Scene(hud.canvas, { calm, base, get, on: (type, d) => { heard[type]?.(d ?? {}); if (type === 'plate') plated++; } }); let plated = 0, simmer = 0, heardAt = 0;          // simmer: 끓는 소리는 거품보다 한 박자 늦게 차오른다. heardAt: 라디오가 지금 얼마나 들리나
  const shape = () => plateOf(level, el.clientWidth, el.clientHeight), KEEP = { p: [0.125, 0, 0.875, 1], l: [0.10, 0.03, 0.90, 1], wp: [0.125, 0, 0.875, 1], wl: [0.10, 0.02, 0.90, 0.98] };

  // 글꼴: 앱이 이미 갖고 있으면 그것을 쓰고, 없으면 여기 것을 부른다. 손글씨는 팻말을 드는 손님이 있을 때만
  const has = fontsHere(), face = (name, file, o) => (has.has(name) ? document.fonts.load(`700 20px "${name}"`, 'Маргааш орой 떡볶이').catch(() => {}) : get(`${base}/font/${file}.woff2`, 'arrayBuffer', ALWAYS).then((b) => new FontFace(name, b, o).load()).then((f) => { document.fonts.add(f); }).catch(() => {}));
  let hand = null, extra = null; const pen = () => (hand ??= level ? Promise.resolve() : face('KT Pen', 'pen', {})), rarer = () => (extra ??= face('KT Name', 'name', {}));
  /** 벽에 적을 글꼴. 드문 글자의 글꼴은 커서, 팻말로 말하는 모루가 기다리지 않게 pen과 따로 받는다 */
  const inks = () => Promise.all([pen(), !level && onward && rare(onward) ? rarer() : null]);
  /** 지금 손글씨로 적을 수 있는 글인가. 글꼴이 와 있고 그 글자가 다 있어야 한다 */
  const inked = (t) => { const f = fontsHere(); return !level && byHand(t) && f.has('KT Pen') && (!rare(t) || f.has('KT Name')); };
  /** 편지에 이름을 적을 글꼴을 받는다. 답은 어느 글씨로 적을지다(손글씨 pen, 화면 글꼴이면 그 이름들). 없는 글자가 하나라도 있으면 이름을 통째로 기기의 글꼴(plain)로 적는다 */
  const called = nameOf(me); let named = null; const naming = () => (named ??= (async () => {
    if (!called) return null; if (!level) { await Promise.all([pen(), rare(called) ? rarer() : null]); return inked(called) ? 'pen' : 'plain'; }
    // 흰 부엌은 화면 글꼴로 적는다. 게임에 주어진 글꼴에 드문 글자가 없으면 앉은 자리의 본문 글꼴까지 살핀다(앱은 드문 한글을 거기로만 준다)
    const here = fontsHere(), own = ['SUIT Variable', 'Inter Tight Variable', ...getComputedStyle(el).fontFamily.split(',').map((f) => f.trim().replace(/["']/g, ''))].filter((f) => here.has(f)); await Promise.all(own.map((f) => document.fonts.load(`800 20px "${f}"`, called).catch(() => {})));
    const g = document.createElement('canvas').getContext('2d'); return printOf(called, own, (c, f) => { g.font = `800 100px ${f && `"${f}",`}serif`; const m = g.measureText(c); return [m.width, m.actualBoundingBoxLeft, m.actualBoundingBoxRight, m.actualBoundingBoxAscent, m.actualBoundingBoxDescent].join(); });
  })());
  // 휴대폰에서 다른 앱에 다녀오면 그림판이 날아갈 수 있다. 까만 화면으로 멈추지 않고, 돌아왔을 때 이 밤을 처음부터 다시 연다
  async function revive() {
    if (!live || heir) return; if (document.hidden) { document.addEventListener('visibilitychange', revive, { once: true }); return; } const quiet = snd.mute; shut();
    for (let i = 0; i < 5 && !left; i++) { try { await mount(el, { deck, skin, lang, calm, mute: quiet, best: kept, onward, me, onEnd, onLeave: () => { if (!left) { left = true; return onLeave(); } }, orders, auto: auto || !!night?.opened, base, tries: ALWAYS, began: (h) => { heir = h; if (held) h.pause(); } }); return; } catch (e) { console.error(e); heir = null; if (!left) await nap(1500); } }
    leave();
  }
  let stood = false; hud.canvas.addEventListener('webglcontextlost', (e) => { if (!live) return; e.preventDefault(); gone = true; if (stood && !ended) revive(); });          // 아직 앉는 중이면 받던 것을 마저 받고 그 자리에서 다시 연다
  began(api); if (!(await seat(() => scene.load({ key: shape(), who: level ? ['phone'] : [], tries }).catch((e) => { if (!gone) throw e; })))) return api; if (gone) { await revive(); return api; }          // 여기까지가 첫 그림이다. 나머지는 rest가 받는다
  wall = new Wall(hud.root, { base, calm, get, ink: level, on: (type, d) => { if (type === 'clip') { snd.play(level ? 'stamp' : 'clip', { gain: 0.8 }); buzz(5); } else if (type === 'photo') { const cues = snd.words(d.who, d.key); snd.say(d.who, d.key); if (level) hud.say(d.line, { cues, seconds: snd.seconds(d.who, d.key) ?? 4, keep: false }); } else if (type === 'letter') { snd.play('cloth', { gain: 0.3 }); if (d.key) snd.say(d.who, d.key); } else if (type === 'next') { if (onward) leave(); else again(); } } });
  /** 첫 그림 뒤에 마저 받는다. 첫 손님에게 필요한 것(국물과 재료, 얼굴과 목소리, 글꼴)이 먼저이고, 나머지는 노는 동안 차례로 온다 */
  const rest = async () => {
    const wide = { weight: '100 900' }; const heard1 = snd.load(EARLY[level ? 'white' : 'night']).then(() => snd.more(who.slice(0, 1))); await Promise.all([scene.fill(level ? [] : pics.slice(0, 1)), mute ? null : heard1, ...FONTS.map(([n, f]) => face(n, f, wide)), pics[0] === 'moru' ? pen() : null]); if (!live) return; set = true; slow = frames = 0; await heard1; await snd.rest();          // 소리를 끄고 연 판은 소리를 기다리지 않는다
    for (const w of who.slice(1)) { if (!live) return; await Promise.all([level ? null : scene.more([w]), snd.more([w]), w === 'moru' ? pen() : null]); } await Promise.all([inks(), naming(), wall.load().catch(() => {}), snd.list().then(() => Promise.all([snd.rest(), snd.more(who)]))]);          // 끝내 못 받은 소리가 있으면 여기서 한 번 더 받는다
  };

  // ───── 손님이 하는 일
  const said = { ok: () => { const g = scene.guest; g.set('on'); g.hop(0.55); }, hot: () => { scene.burn(1); }, more: () => scene.guest.hop(0.5), extra: () => scene.guest.hop(0.5), less: () => scene.guest.set('dim') };
  const react = level ? Object.fromEntries(Object.entries(said).map(([k, f]) => [k, (d) => { lifted(true); f(d); if (k === 'hot') scene.after(0.9, () => shot(true)); }])) : {
    ok: () => { const g = scene.guest; g?.set('joy'); g?.arms('up', 'up'); if (g) { g.wave = 0.6; g.leafUp = 0.45; g.hop(0.9); scene.after(0.42, () => g.hop(0.7)); scene.after(1.5, () => { g.arms('rest', 'rest'); g.leafUp = 0; }); } scene.flash = 1; scene.after(0.30, () => shot(false)); },
    hot: (d) => { scene.burn(d.much); scene.after(1.25, () => shot(true)); }, tears: () => { scene.burn(1); scene.after(1.25, () => shot(true)); },
    more: () => { const g = scene.guest; if (g) { g.set('wow'); g.fat.to = 1; g.squash.kick(3); scene.after(0.5, () => { g.set('line'); shot(true); }); } }, extra: (d) => { const g = scene.guest; g?.set('line'); g?.look(-0.004, -0.006); scene.after(0.3, () => { g?.nod(-0.8); throwBack(d.item); shot(true); }); },
    less: ({ last }) => { const g = scene.guest; g?.set('droop'); if (g) { g.leafUp = -0.7; g.nod(0.8); g.look(0.004, -0.010); g.sad = !!last; } if (last) scene.after(0.45, () => shot(true)); },
  };
  /** 수화기를 들고 내린다. 말이 다 끝나면 스스로 내린다 */
  let line = 0; const lifted = (k) => { const g = scene.guest; if (!g?.still) return; if (k) { line++; if (!g.lift.to) { scene.pickup(); snd.play('pickup', { gain: 0.8 }); } } else if (g.lift.to) scene.hangup(); }, hangWhen = (sec) => { const n = ++line; scene.after(sec, () => { if (n === line) lifted(false); }); };
  const throwBack = (item) => { const s = scene, B = s.bowlAt, t = s.st.s.trays.find((q) => q.name === item); if (!t) return; for (let i = 0; i < 2; i++) s.after(i * 0.14, () => { const f = { item, kind: item, p: [B[0], B[1], B[2] + 0.12], r: [0, 0, i], s: 1, n: ++s.count, vi: i, coat: 0.8, tint: [0.45, 0.68, 0.3] }; f.r0 = [...f.r]; f.spin = [3, 1, 2]; s.fly.push(f); s.back(f); f.h = 0.55; f.dur = 0.6; }); };
  const shot = (funny, dish = false) => { if (!photo?.funny || funny) photo = { funny, dish, want: true }; };
  const spot = (name, wait, i) => { const id = Symbol(name); lit.set(name, id); scene.after(wait, () => { if (lit.get(name) !== id) return; if (i != null && night.count(name) > 0 && !night.g?.helped) { lit.delete(name); return; } scene.spot(name, 1); if (i != null) night.hinted(i); const call = () => { if (lit.get(name) !== id) return; scene.nudge(name); scene.after(3.6, call); }; scene.after(1.9, call); }); }, unspot = (name) => { lit.delete(name); scene.spot(name, 0); };

  const on = {
    pickup: () => { unspot('phone'); lifted(true); }, soup: () => {}, hush: () => { talks++; snd.hush(); scene.guest?.hush(); },
    arrive: ({ order }) => { hud.hide(); snd.voices(order.who); scene.come(faceOf(order)); if (level && first) { first = false; scene.after(0.12, () => night.pick()); } if (scene.guest?.s.parts.hide_l) scene.after(0.66, () => scene.guest?.arms('hide', 'hide'));          // 겁 많은 친구는 손 뒤에 숨어 들어온다
      shots.cur = { who: order.who, order }; photo = null; if (!level) { snd.play('cloth', { gain: 1.5, rate: 0.86 }); scene.after(0.24, () => snd.play('cloth', { gain: 1.0, rate: 0.98 })); } for (const x of order.want) openLid(x.item); if (order.after) for (const x of order.after.want) openLid(x.item); },
    say: (d) => {
      if (level) lifted(true); const g = scene.guest, cues = snd.words(d.who, d.line), mine = ++talks; if (d.read) { g?.sign(d.text); snd.play('sign', { gain: 0.6 }); } else { snd.say(d.who, d.line); g?.speak(snd.shape(d.who, d.line), cues, d.seconds); } if (g) { g.look(0, 0); const words = d.text.split(' '), free = !g.still && !g.armless && !d.read && !d.count && g.armL.pose === 'rest' && g.armR.pose === 'rest' && night.g?.phase === 'order'; if (free) { scene.after(cues?.[0] ?? 0.05, () => { if (scene.guest === g && g.armR.pose === 'rest') { g.arms('rest', 'up'); g.wave = 0.7; } }); scene.after(Math.max(0.5, d.seconds - 0.25), () => { if (g.armR.pose === 'up' && night.g?.phase === 'order') { g.arms('rest', 'rest'); g.wave = 0; } }); } for (let k = 0; k < (cues ? cues.length / 2 : 2); k++) scene.after(cues ? cues[k * 2] : k * 0.4, () => { if (scene.guest !== g || talks !== mine) return; g.squash.kick(1.5); g.leaf.kick(k % 2 ? 3.8 : -3.8); g.tilt.kick(k % 2 ? 0.52 : -0.52); g.y.kick(0.07); if (/!$/.test(words[k] ?? '')) g.hop(0.32); else if (/^(주세요|주실래요|할게요)/.test(words[k] ?? '')) g.nod(0.85); }); }
      if (d.count) { count(d.text); return; } const o = shots.cur?.order; if (d.read && g && !d.again) hud.quiet(d.text); else hud.say(d.text, { cues, seconds: d.seconds, keep: d.line !== 'bye' && (o?.level === 1 || !!d.fix && !level || !!d.read) }); if (level && d.fix) scene.anew(); if (level) { hangWhen(d.seconds + (night.g?.phase === 'order' && !d.again ? 1.6 : 0.9)); return; } if (shots.cur) shots.cur.last = d; if (d.fix || (d.ask && !d.again)) { scene.lowTo = 0; scene.near.to = 1; scene.handBack(); } if (d.fire) spot('knob', 1.6); if (d.fix) spot(d.fix === 'any' ? 'tteok' : d.fix, 1.4);
      if (g && !/^(hot|tears|extra|ok|bye|water)$|less|more/.test(d.line)) { g.set(g.faceB === 'droop' ? 'warm' : g.first); g.leafUp = 0; }
    },
    hint: ({ item, wait, i }) => spot(item, wait + (d2(i) ?? 0), i), added: ({ item }) => { unspot(item); scene.lowTo = 0; const g = scene.guest; g?.look(item === 'gochu' || item === 'tteok' ? -0.006 : 0.004, -0.011); scene.after(0.5, () => g?.look(0, 0)); }, taken: () => {},
    fire: ({ on: k }) => { scene.heatOn = k; scene.turn.to = k ? 90 : 0; unspot('knob'); snd.play(k ? 'ignite' : 'knob', { gain: k ? 0.9 : 0.6 }); if (k) scene.after(0.45, () => { if (scene.heatOn && !serving) scene.showLadle(true); }); }, serve: () => { for (const k of [...lit.keys()]) unspot(k); const g = scene.guest; if (g && !g.still) { g.set('wow'); g.look(0.006, -0.010); g.leafUp = 0.25; } },
    eat: (d) => { hud.hide(); scene.showLadle(false); scene.eat(d.seconds); }, send: () => { hud.hide(); scene.showLadle(false); lifted(false); if (!shots.cur.sent) scene.after(scene.cup.fill > 0.05 ? 0.52 : 0.24, () => shot(false, true)); shots.cur.sent = true; scene.send(() => { const g = scene.guest; if (!g) return; g.ring(true); g.ringAt = g.t; g.rang = -1; }); }, judge: () => {}, react: (d) => react[d.kind]?.(d), thirst: () => { scene.near.to = Math.min(scene.near.to, 1.12); spot('cup', 0.9); }, drink: () => { unspot('cup'); scene.water(() => { const g = scene.guest; if (g) { g.arms('rest', 'rest'); g.wave = 0; g.leafUp = 0; scene.after(0.35, () => g.set('joy')); } }); },
    leave: () => { scene.showLadle(false); scene.after(0.50, () => scene.fresh()); const c = shots.cur; if (c && photo?.pic) { const line = night.g?.word ?? ''; shots.push({ who: c.who, order: c.order.id, dish: c.order.dish, funny: photo.funny, pic: photo.pic, line, label: line, key: Object.entries(LINES[c.who] ?? {}).find(([, t]) => t === line)?.[0] }); } if (level) { hangWhen(0.05); hud.hide(); return; } scene.guest?.fat && (scene.guest.fat.to *= 0.9); scene.go(); },
    end: (r) => { ended = true; scene.heatOn = false; scene.turn.to = 0; scene.after(0.5, () => close(r)); },
  };
  const d2 = () => 0;
  /** 하나, 둘 세는 말은 자막을 밀어내지 않고 손님 곁에 잠깐 뜬다 */
  let counted = null; const count = (text) => { counted?.remove(); const p = scene.st.toScreen([(scene.guest?.seat ?? 0) + 0.52, 1.5, 0.98]), e = counted = document.createElement('div'); e.textContent = text; e.lang = 'ko'; e.style.cssText = `position:absolute;left:${p[0]}px;top:${p[1]}px;transform:translate(-50%,-50%);font-weight:800;font-size:calc(var(--fs)*1.06);letter-spacing:-.02em;color:#fff;pointer-events:none;text-shadow:0 1px 12px rgba(3,6,16,.8)`; hud.root.append(e); e.animate([{ opacity: 0, scale: 0.6, translate: '0 10px' }, { opacity: 1, scale: 1.12, translate: '0 0', offset: 0.18 }, { opacity: 1, scale: 1, offset: 0.7 }, { opacity: 0, translate: '0 -14px' }], { duration: 1050, easing: 'ease-out' }).finished.then(() => e.remove(), () => e.remove()); };
  const openLid = (name) => { if (!(name in scene.lids) || scene.lids[name] > 0) return; scene.lids[name] = 0.001; const wait = 0.10 * (openLid.n = ((openLid.n ?? 0) + 1) % 4); scene.after(wait, () => { snd.play('lid', { gain: 0.24, rate: 1.08, vary: 0.08 }); scene.tween(0.5, (t) => { scene.lids[name] = Math.max(0.001, t); }); }); };

  let first = level, talks = 0;          // talks: 몇 번째 말인가. 말이 바뀌거나 끊기면 앞말의 들썩임을 거둔다
  let dimTo = 1; const start = () => { dimTo = 1; first = level; hands.clear(); lit.clear(); shots.length = 0; ended = false; wall.hide(); scene.reset(true); if (!level && !calm) scene.dry(); scene.dim = 1; for (const t in scene.lids) scene.lids[t] = LATER.has(t) ? 0 : 1; night = new Night({ orders: night0(), at: plan.at, menu: plan.menu, deck, can: (w) => { const x = level ? 'phone' : w; return set && (mute || snd.got.has(w)) && scene.guests[x] !== undefined && scene.guests[x] !== null && !scene.filling; }, seconds: (w, l) => snd.seconds(w, l), emit: (type, d) => on[type]?.(d) }); api.night = night; };
  /** 문을 연다: 알전구가 하나씩 켜진다 */
  const open = () => { if (night.opened) return; snd.unlock(); night.open(); scene.pourIn(); if (!level) [0, 1, 2].forEach((i) => scene.after(0.02 + i * 0.26, () => { scene.bulb(i); snd.play('bulb', { gain: 0.9, pan: [-0.5, 0.5, 0][i], rate: 1 + i * 0.04 }); buzz(5); })); };
  /** 하루를 닫는다: 불빛이 잦아들고 사진이 하나씩 집힌다. 마지막 집게에는 내일 첫 손님의 쪽지가 달린다 */
  const close = (r) => {
    if (!level) dimTo = 0.20; hud.hide(); snd.loop('boil_low', 0); snd.loop('boil_high', 0); const to = nightFor(deck, r.keep), dish = (orders ?? to.orders)[0].dish, top = (level ? { mn: 'Дараагийн захиалга', en: 'Next order', ko: '다음 주문' } : { mn: 'Маргааш орой', en: 'Tomorrow night', ko: '내일 밤' })[TOP.includes(lang) ? lang : 'en'];
    kept = r.keep; plan = { ...to, menu: r.keep.menu }; const late = nap(2000).then(() => 'plain');          // 글꼴이 아직이면 두 초만 기다리고 있는 것으로 적는다
    Promise.all([Promise.race([naming(), late]), Promise.race([inks(), late])]).then(([hand]) => {
      if (!live || !ended) return; const n = shots.length, i = shots.findIndex((s) => s.funny), note = letterOf(called, r.keep, level); wall.show([...shots, ...(note ? [{ ...note, hand, type: level || !fontsHere().has('KT Pen') }] : [])], onward ? { top: '', word: onward, label: onward, plain: true, hand: inked(onward) } : { top, word: dish, label: `${top}, ${dish}` }, onward ? { text: `${top}, ${dish}`, go: again } : null); if (level && n) scene.after(1.6 + n * 0.27, () => { if (wall.open && !wall.touched) wall.tap(wall.cards[i < 0 ? n - 1 : i]); }); }); onEnd(r);
  };
  const again = () => { if (gone) { revive(); return; } start(); scene.bulbTo = [0, 0, 0]; if (level) { first = false; scene.call('phone'); } open(); };

  // ───── 손
  const at = (e) => { const r = hud.canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  /** 재료가 움직이는 중인가. 두 손가락이 함께 눌러도 맞게 답하도록 그때그때 잰다 */
  const engaged = () => scene.busy || serving || [...hands.values()].some((h) => h.f?.mode === 'held'), cooks = () => !!night.g && ['order', 'cook', 'fix'].includes(night.g.phase) && !serving;
  const down = (e) => {
    if (e.button > 0 || paused || !live) return; e.preventDefault(); snd.unlock(); const [x, y] = at(e); if (!night.opened) return open(); if (ended) return; hud.canvas.setPointerCapture?.(e.pointerId); hud.hideGloss(); const h = scene.hit(x, y), H = { x, y, x0: x, y0: y, t: performance.now(), type: h.type, vx: 0, vy: 0, lt: performance.now(), gt: scene.t }; hands.set(e.pointerId, H); night.busy = engaged(); const g = night.g, cooking = cooks();
    if (h.type === 'tray') { if (!cooking || scene.lids[h.item] < 0.6) { if (scene.lids[h.item] < 0.001) snd.play('lid', { gain: 0.25 }); return; } if (h.item === 'pa') { if (!room('pa')) return full(); scene.openBoard(); H.board = true; H.cut = scene.t + 0.12; return; } if (!room(h.item)) return full(); H.f = scene.grab(h.item, x, y); }
    else if (h.type === 'board') { H.board = true; H.cut = scene.t + 0.22; if (cooking) slice(); }
    else if (h.type === 'knob') { if (g) night.knob(); }
    else if (h.type === 'pot' || (h.type === 'ladle' && !night.ready())) { if (night.ready()) return ladle(); H.type = 'pot'; H.p = h.p; H.piece = cooking && h.p && !night.done ? scene.pieceAt(h.p) : null; }          // 끓기 전에는 누른 재료가 통으로 돌아가고, 다 끓으면 냄비 어디를 눌러도 담긴다
    else if (h.type === 'ladle' || h.type === 'bowl') { if (night.ready()) ladle(); else if (h.type === 'bowl') { scene.bowl.hop.kick(0.45); snd.play('bowl', { gain: 0.4 }); } }
    else if (h.type === 'cup' && level) { if (!serving && night.ready() && night.soup()) { serving = true; night.busy = true; scene.soup(() => { serving = false; }); } else { scene.cup.hop.kick(0.45); snd.play('cup', { gain: 0.35 }); } }
    else if (h.type === 'cup') { if (g?.phase === 'thirst') night.water(); else { scene.cup.hop.kick(0.45); snd.play('cup', { gain: 0.35 }); } }
    else if (h.type === 'guest' && level) { if (night.pick()) return; scene.guest.hop(0.3); if (!night.again()) snd.play('hangup', { gain: 0.3 }); }
    else if (h.type === 'guest') { scene.guest?.hop(0.7); if (!night.again()) snd.play('cloth', { gain: 0.3 }); }
  };
  const REST = 0.09;          // 손끝이 이만큼(초) 멈췄으면 던지는 것이 아니다
  const move = (e) => { const H = hands.get(e.pointerId); if (!H) return; const [x, y] = at(e), now = performance.now(), dt = Math.max(1, now - H.lt) / 1000, keep = dt > REST || scene.t - H.gt > REST ? 0 : 0.6; H.vx = keep * H.vx + 0.4 * (x - H.x) / dt; H.vy = keep * H.vy + 0.4 * (y - H.y) / dt; const moved = Math.hypot(x - H.x0, y - H.y0) > 9; if (moved) H.moved = true;
    if (H.f && H.moved) scene.drag(H.f, x, y); else if (H.board) { if (y - H.y0 < -46 && scene.board.slices.length) { scene.sweep(); H.board = false; } }
    else if (H.type === 'pot' && H.moved) { const P = scene.st.s.pan, a = scene.st.onPlane(H.x, H.y, P.floor + scene.pot.level), b = scene.st.onPlane(x, y, P.floor + scene.pot.level); scene.stir(b[0] - P.x, b[1] - P.y, (b[0] - a[0]) / dt, (b[1] - a[1]) / dt); const far = Math.hypot(b[0] - a[0], b[1] - a[1]); night.stir(far); H.stir = (H.stir ?? 0) + far; if (H.stir > 0.35) { H.stir = 0; snd.play('stir', { gain: 0.24, vary: 0.10 }); } }
    H.x = x; H.y = y; H.lt = now; H.gt = scene.t; };
  const up = (e) => { const H = hands.get(e.pointerId); if (!H) return; hands.delete(e.pointerId); const still = performance.now() - H.lt > REST * 1000 || scene.t - H.gt > REST; if (H.f) scene.release(H.f, { tap: !H.moved, vx: still ? 0 : H.vx, vy: still ? 0 : H.vy }); else if (H.type === 'pot' && !H.moved) { const q = H.piece; if (q && scene.heap.items.includes(q)) { for (const x of q.kind === 'pa' ? [q, scene.mate(q)] : [q]) if (x && night.take(x.kind)) scene.pluck(x); } else if (!scene.swirl() && H.p) { scene.pot.ripple(H.p[0], H.p[1], 0.09, -0.020); snd.play('drip', { gain: 0.4 }); } } };
  /** 전화가 오거나 화면이 넘어가 누름이 거두어졌다. 집은 재료는 통으로 돌아가고 아무 일도 일어나지 않는다 */
  const cancel = (e) => { const H = hands.get(e.pointerId); hands.delete(e.pointerId); if (H?.f?.mode === 'held') scene.back(H.f); };
  const slice = () => room('pa') && scene.chop();
  const room = (item) => night.count(item) + scene.fly.filter((f) => f.item === item && !f.dish && f.mode !== 'back' && f.mode !== 'nudge' && !f.landed).length + (item === 'pa' ? scene.board.slices.length : 0) < ITEMS[item].max, full = () => { snd.play('tap', { gain: 0.5, rate: 0.8 }); scene.guest?.nod(-0.6); };

  // 국자: 한 번 누르면 한 국자. 가만히 두면 이어서 담는다
  let serving = false, turnsLeft = 0, dipping = false;
  const ladle = () => { if (serving) { if (!dipping) dip(); return; } if (!night.serve()) return; serving = true; night.busy = true; unspot('bowl'); const n = scene.heap.items.length, big = scene.heap.items.filter((q) => q.kind !== 'pa').length; turnsLeft = scene.scoops = big > 9 ? 3 : big > 3 || n > 8 ? 2 : 1; hud.hide(); dip(); };
  const dip = () => { if (dipping || !turnsLeft) return; dipping = true; turnsLeft--; const lastOne = !turnsLeft; scene.scoop(lastOne, () => { dipping = false; if (lastOne) { scene.after(0.12, () => { serving = false; }); return; } const k = turnsLeft; scene.after(0.04, () => { if (turnsLeft === k) dip(); }); }); scene.scoops = Math.max(1, turnsLeft); };

  const cv = hud.canvas; cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', cancel); cv.addEventListener('contextmenu', (e) => e.preventDefault());
  const keys = (e) => { if (e.key === ' ' || e.key === 'Enter') { if (e.target !== cv) return; e.preventDefault(); if (!night.opened) open(); else if (night.pick()) return; else if (night.ready()) ladle(); else if (night.g?.phase === 'thirst') night.water(); else night.again(); } }; hud.root.addEventListener('keydown', keys);

  /** 판 하나를 지금 화면에 맞춘다. 글자리(seat)는 창이 아니라 판을 따라간다. 창이 판보다 넓어도 말은 손님 곁에 선다 */
  const fit = (k) => { const w = el.clientWidth, h = el.clientHeight, { st } = scene, wide = k.endsWith('l'); st.resize(w, h, ratio(), KEEP[k]); const seat = wide ? w : w * Math.max(Math.min(1, st.fit[0] * 0.75), Math.min(1, 0.71 + (st.fit[0] - 0.95) * 2.08)), at = (x) => (w - seat) / 2 / w + x * seat / w; hud.size(w, h, { wide, seat, ...(wide ? (level ? { left: 0.20, right: 0.20, top: st.rowY(0.938), tall: h * 0.165 * Math.min(1, st.fit[1]) } : { left: 0.60, right: 0.04, top: st.rowY(0.815) }) : level ? { left: at(0.075), right: at(0.075), top: 54, tall: h * 0.205 } : { left: at(0.165), right: at(0.150) }) }); if (!wide && !level) { const leaf = st.toScreen([0, 1.6, LEAF])[1], end = st.toScreen([0, scene.trayEnd, 0])[1], down = Math.max(0, Math.min(h - end - 8, hud.foot + 5 - leaf)); if (down > 0.5) st.resize(w, h, ratio(), KEEP[k], down); } for (const H of hands.values()) if (H.f && H.moved) scene.drag(H.f, H.x, H.y); wall.size(); };
  /** 그림판은 크기를 바꾸는 순간 지워진다. 바꾼 그 자리에서 다시 그려야 까만 장이 나가지 않는다. 멈춰 둔 동안에는 그려 줄 걸음도 없다. 걸음 안에서 바꿨으면(walking) 그 걸음이 이어서 그린다 */
  let walking = false; const repaint = () => { if (!stood || walking) return; scene.st.zoom(scene.near.x, scene.nearAt); draw(0); };
  // 휴대폰을 처음 눕히면 가로 그림을 받아야 한다. 받는 동안은 지금 그림을 새 크기에 맞춰 두고, 그사이 다시 세웠으면 뒤늦게 온 그림을 쓰지 않는다
  let turns = 0; const size = async () => { const n = ++turns; if (!el.clientWidth || !el.clientHeight) return; const k = shape(); if (!scene.st.sets[k]) { fit(scene.st.key); repaint(); await scene.st.load(k, base, ALWAYS); if (!live || n !== turns) return; } scene.layout(k); fit(k); repaint(); }, sized = () => { size().catch((e) => { if (live) console.error(e); }); };
  // 곱기 1인 큰 모니터에서는 냄비 속 가장자리가 자글거린다. 한 번 반 곱게 그려 줄여 보이되 화소 수를 넘기지 않는다
  const cap = () => { const d = devicePixelRatio || 1, want = matchMedia('(pointer:coarse)').matches ? Math.min(d, 2) : Math.min(2, Math.max(1.5, d)); return Math.min(want, Math.max(Math.min(d, 1), Math.sqrt(4.4e6 / Math.max(1, el.clientWidth * el.clientHeight)))); }, ratio = () => cap() * dpr; ro = new ResizeObserver(sized); ro.observe(el);

  /** 문을 열기 전: 접촉이 나쁜 전구가 자꾸 껌벅인다 */
  const flicker = () => { if (night.opened || level) return; const t = scene.t % 1.5; scene.bulbNow[0] = t < 0.05 || (t > 0.11 && t < 0.24) ? 0.75 : t > 0.24 && t < 0.62 ? 0.42 * (1 - (t - 0.24) / 0.38) : 0; };
  /** 다 넣고도 불을 켜지 않으면 손잡이에 불빛이 간다 */
  const unlit = () => { const g = night.g; if (!g || night.fire || g.lamp || !['cook', 'fix'].includes(g.phase) || g.idle < 1.2 || g.talk > 0 || night.busy || !Object.values(night.pot).some((n) => n > 0)) return; g.lamp = true; spot('knob', 0); };
  let wasReady = false, shown = 0;
  const step = (dt) => {
    if (scene.dim > dimTo) scene.dim = Math.max(dimTo, scene.dim - dt * 0.89); flicker(); night.busy = engaged(); night.tick(dt); scene.ready = night.ready(); scene.heat = night.heat; scene.cook = night.cook; for (const H of hands.values()) if (H.board && scene.board.open && scene.t - H.cut > 0.19 && scene.t - (scene.board.up ?? 0) > 0.30 && cooks()) { H.cut = scene.t; slice(); } unlit(); scene.update(dt); if (!live) return; /* 결과를 받은 앱이 그 자리에서 나갔다 */ hud.tick(dt); const r = night.ready() && !serving; if (r !== wasReady) { wasReady = r; if (r) { scene.showLadle(true); spot('bowl', 1.4); if (level && night.g && !night.g.bowl.soup) spot('cup', 1.75); } else if (level) { unspot('cup'); unspot('bowl'); } else if (!serving && !night.g) scene.showLadle(false); }
    const b = scene.pot.boil * (scene.heatOn ? 1 : 0.5); wall.tick(dt); if (snd.ctx) { snd.loop('gas', scene.heatOn ? 0.55 - 0.25 * scene.low : 0); simmer += (b - simmer) * (1 - Math.exp(-dt / (b > simmer ? 2.1 : 0.45))); const hush = 1 - 0.45 * scene.low; snd.loop('boil_low', simmer > 0.15 ? 0.78 * ((simmer - 0.15) / 0.85) ** 1.4 * hush : 0, 1, 0.40); snd.loop('boil_high', Math.max(0, simmer - 0.50) * 1.10 * hush, 1, 0.6); snd.loop(level ? 'day' : 'night', level ? (night.opened ? 1.2 : 0.8) : 1.25 - 0.55 * Math.min(1, simmer), 1, 0.6); if (!level) { const u = !night.opened ? 0 : (night.g?.talk > 0 ? 0.45 : 1) * (1 - 0.42 * Math.min(1, simmer)); snd.loop('radio', RADIO * u, 1, u < heardAt ? 0.10 : 0.9); heardAt = u; } }
  };
  const draw = (dt) => { if (!scene.st.fit) return; scene.draw(dt); wall.draw(); if (photo?.want) { photo.want = false; photo.pic = scene.photo(480, photo.dish); } };
  /** 버거운 기기에서는 그림을 조금 성기게 그린다. 세 번 버거웠으면 다시 올리지 않는다 */
  const ease = (dt) => { slow += (dt * 1000 - slow) * 0.06; if (++frames <= 70) return; if (slow > 25 && dpr > 0.6) { dpr = Math.max(0.6, dpr * 0.86); falls++; } else if (slow < 13 && dpr < 1 && falls < 3) dpr = Math.min(1, dpr * 1.08); else return; frames = 0; walking = true; sized(); walking = false; };
  const frame = (now) => { if (!live) return; if (el.isConnected) here = true; else if (here) { shut(); return; } raf = requestAnimationFrame(frame); if (paused) { last = now; return; } const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now; ease(dt); step(dt); if (!live) return; draw(dt); api.frames = ++shown; };
  scene.ruled = true; start(); if (level) scene.call('phone'); sized(); step(1 / 60); draw(1 / 60); hud.root.classList.add('lit'); Object.assign(api, { step, draw }); stood = true; if (gone) { await revive(); return api; } if (!(await seat(() => nap(100, true)))) return api;          // 첫 그림이 화면에 오른 뒤에 앱에 알린다
  last = performance.now(); raf = requestAnimationFrame(frame); rest().catch((e) => { if (live) console.error(e); }); if (auto) nap(480).then(() => { due = true; if (live && !paused) open(); }); return api;
}
