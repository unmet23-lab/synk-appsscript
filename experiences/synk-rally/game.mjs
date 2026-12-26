// 앱이 부르는 문. 화면 하나를 통째로 맡아 한 바퀴를 달리고, 끝나면 onEnd를 한 번 부른다.
//   mount(el, { deck, skin, lang, calm, mute, best, onward, onEnd, onLeave }) → { pause, resume, leave }
//   warm({ skin }) 고르는 화면에서 첫 그림에 드는 것을 미리 받아 둔다. 안 불러도 된다
// mount는 첫 그림이 다 그려진 뒤에 끝난다. 목소리는 그 뒤에 마저 받고, leave는 벌여 놓은 것을 모두 거둔다. 같은 자리에 몇 번이고 다시 앉힐 수 있다.
// 흐름: 첫 장면(두 친구의 얼굴) → 출발(눈이 뒤로 돌아간다) → 한 바퀴 → 지도
import { TURN, clamp, smooth } from './road.mjs';
import { TICK, share, start, step } from './sim.mjs';
import { robot } from './robots.mjs';
import { input } from './input.mjs';

const Ctx = globalThis.AudioContext ?? globalThis.webkitAudioContext, SKIN = { hangul: () => [import('./skin.mjs'), import('./view/art.mjs')], level: () => [import('./level/skin.mjs'), import('./level/view/art.mjs')] };          // 입은 옷만 받는다. 뒤엣것(그림과 글꼴과 겉모양)은 나머지 코드를 기다리지 않고 먼저 부른다

const WAIT = 12, BACK = 4000;          // 누른 뒤 이만큼(초) 기다려도 목소리가 안 오면 글로 먼저 달린다 · 그림판을 되찾다 그림을 못 받으면 이만큼(ms) 쉬고 다시 받는다
const nap = (ms) => new Promise((ok) => setTimeout(ok, ms, false));
/** 이만큼(ms)만 기다린다. 먼저 끝났으면 시계도 거둔다 */
const within = (p, ms) => { let id; return Promise.race([p, new Promise((ok) => { id = setTimeout(ok, ms, false); })]).finally(() => clearTimeout(id)); };
/** 지난번의 기억. 다른 옷을 입고 달린 기억이면 길과 기록은 두고, 배운 말과 고른 빠르기와 소리만 이어받는다 */
export const recall = (best, skin) => (best?.skin && best.skin !== skin ? { known: best.known, pace: best.pace, mute: best.mute } : best);
/** 지난 판에서 모두 알아들었나 */
export const cleared = (k) => !!k?.lit?.length && k.lit.every((v) => v > 0.3);
/** 다음 길을 편다. 문형이 몇 없는 묶음에서는 씨앗이 달라도 같은 길이 나올 때가 있어, 방금 달린 길이 아닌 길이 나올 때까지 넘긴다 */
export const onto = (K, deck, keep) => { const was = keep.at ?? K.road(deck, keep).id; for (let i = 0; i < 12; i++) { K.onward(keep); if (K.road(deck, keep).id !== was) return; } };
/** 벌여 놓은 것을 나중 것부터 거둔다 */
const clear = (bin) => { for (const f of bin.splice(0).reverse()) try { f(); } catch (e) { console.warn('거두다 걸렸다', e); } };
/** 지금까지 시킨 그림이 그래픽 칩에서 다 끝날 때까지 기다린다 */
const drawn = async (gl) => { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); for (let i = 0; f && i < 120 && !gl.isContextLost() && gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED; i++) await nap(12); gl.deleteSync(f); };

/** 고르는 화면에서 앱이 한 번 부른다. 첫 그림에 드는 파일과 코드를 받아만 두고, 뒤에 앉힐 때 그대로 쓴다. 그림판도 소리판도 열지 않고, 못 받으면 조용히 지나간다. 코드는 그림을 받아 망이 트인 것을 본 다음에 부른다 */
export async function warm({ skin = 'hangul' } = {}) { try { const dress = SKIN[skin] ? skin : 'hangul'; await (await import(dress === 'level' ? './level/view/art.mjs' : './view/art.mjs')).warm(); await Promise.all(SKIN[dress]()); } catch { /* 앉힐 때 다시 받는다 */ } }

/** 게임을 앉힌다. 여는 도중에 틀어지면 벌여 놓은 것을 치우고 앱에 알린다 */
export async function mount(el, o = {}) { const bin = [], seen = []; try { return await seat(el, o, bin, seen); } catch (e) { clear(bin); clear(seen); throw e; } }
/** 나간다고 앱에 알린다. 앱이 약속을 돌려주면 마지막 그림을 그때까지(길어야 1.5초) 세워 두었다가 걷고, 아니면 바로 걷는다 */
const bow = (tell, bare) => { let till, late; const done = () => { clearTimeout(late); bare(); }; try { till = tell?.(); } finally { if (till?.then) Promise.race([till, new Promise((r) => { late = setTimeout(r, 1500); })]).then(done, done); else bare(); } };
/** 아이폰의 소리 자리. 무음 단추를 눌러 둔 전화에서도 들리게 한다. 놀이 셋이 한 곳에서 함께 세어, 앞 놀이의 소리가 줄어드는 사이 다음 놀이가 앉아도 마지막 놀이가 놓을 때만 앱이 쓰던 자리로 되돌린다. 그사이 앱이 다른 자리로 바꾸었으면 그대로 두고, 그 뒤에 앉는 놀이는 바뀐 자리를 돌려줄 자리로 적는다. 답은 놓는 손잡이다 */
function soundSeat() {
  const s = globalThis.navigator?.audioSession; if (!s) return () => {}; const all = globalThis[Symbol.for('synk.games.sound')] ??= { n: 0, was: null }; let mine = true;
  try { if (!all.n || s.type !== 'playback') all.was = s.type; s.type = 'playback'; } catch { /* 바꾸지 못하는 기기 */ } all.n += 1;
  return () => { if (!mine) return; mine = false; all.n -= 1; try { if (!all.n && s.type === 'playback') s.type = all.was; } catch { /* 바꾸지 못하는 기기 */ } };
}

async function seat(place, { deck = null, skin = 'hangul', lang = 'mn', calm, mute, best = null, onward: ahead = '', onEnd, onLeave, seed = 0, rung, bot = '', at = 0, manual = false, audio = null, music = true, alone = false }, bin, seen) {          // seen: 화면에 남는 것. 다른 것을 다 거둔 뒤에 걷는다
  // 앱이 준 자리(place)에는 아무 이름도 붙이지 않는다. 그 안에 제 자리를 하나 두고 겉모양도 손도 거기에만 건다. 나가며 마지막 그림을 세워 둔 사이 같은 자리에 다른 놀이가 앉아도 서로 물들지 않는다
  const el = document.createElement('div'); el.style.visibility = 'hidden'; place.append(el); seen.push(() => el.remove());          // 첫 그림이 다 될 때까지는 앱의 자리를 가리지 않는다. 앞 판이 서 있으면 그 위에 선다
  const listen = (who, type, fn) => { who.addEventListener(type, fn); bin.push(() => who.removeEventListener(type, fn)); };
  if (!SKIN[skin]) skin = 'hangul'; let fresh = !best; best = recall(best, skin);
  calm ??= globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false; const [suit, brush] = SKIN[skin](), first = brush.then((m) => m.art()), type = brush.then((m) => m.faces()).then(() => true, () => false), coat = brush.then((m) => m.style(el)); for (const q of [suit, first]) q.catch(() => {}); seen.push(await coat); const K = await suit;
  const canvas = document.createElement('canvas'), dict = K.dictionary(deck, lang), keep = { kind: 'map', seed: 1, rung: 0, ...(best ?? {}), skin, pace: best?.pace ?? 'normal', mute: mute ?? best?.mute ?? false, known: { ...best?.known } }; el.append(canvas);
  const H = K.hud(el, { lang, calm, dict }), cue = K.prompter({ hud: H, dict, calm }); seen.push(() => H.free());
  if (!seed && rung === undefined && cleared(best)) onto(K, deck, keep); if (seed) keep.seed = seed; if (rung !== undefined) keep.rung = rung;          // 지난번에 모두 알아들었으면, 「계속」으로 나갔다 돌아온 사람에게도 다음 길을 편다
  // 느린 망에서는 첫 그림과 글꼴부터 다 받고, 그다음에 소리를 받는다. 글꼴이 유난히 늦으면 조금만 기다리고 먼저 연다
  let set = null, lost = false, round = 0, sized = ''; const view = new Proxy({}, { get: (_, k) => set[k], set: (_, k, v) => { set[k] = v; return true; } }), lettered = first.then(() => within(type, 1200)), loading = lettered.then(() => K.load({ music })); loading.catch(() => {}); const pics = await first, dressed = await lettered; seen.push(() => { if (set) set.free(); else canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); }); /* 무대를 짓다 넘어졌어도 연 그림판은 놓는다 */ set = await K.stage(canvas, { art: pics, sharp: 2, face: dressed ? K.FACE : 'sans-serif' }); const hand = input(el, { onTap: () => tap() }); bin.push(() => hand.free());
  let D = null, S = null, ctx = null, deaf = false, lap, g, C, team = null, take = () => null, phase = 'ready', T = 0, began = 0, left = 0, over = 0, bank = 0, last = 0, live = true, paused = false, sharp = 2, drive = bot ? robot(bot) : null, end = null, stat = null; const bag = [], trail = [], teach = { taught: K.taught(deck, dict), quiet: () => !!g?.talk?.still };
  const rouse = () => { if (!audio) ctx?.resume?.()?.catch?.(() => {}); }, doze = () => { if (!audio) ctx?.suspend?.()?.catch?.(() => {}); };          // 소리 판을 깨우고 재운다. 나가느라 끊긴 약속은 흘려보낸다
  // 소리가 나는 채로 나가면 0.6초쯤에 걸쳐 줄이고 닫는다. 가려진 화면이거나 자고 있던 소리 판은 바로 닫는다
  const shush = [], quiet = () => { if (!audio) ctx?.close?.()?.catch?.(() => {}); clear(shush); };
  bin.push(() => { const slow = ctx?.state === 'running' && !document.hidden; S?.end(slow ? 0.2 : undefined); if (slow) setTimeout(quiet, 900); else quiet(); }); seen.push(() => end?.close());

  /** 새 판을 편다. 불을 다 켤 때까지는 같은 동네를 다시 달린다. */
  function deal(from = 0) {
    lap = K.road(deck, keep); if (typeof from === 'string') from = (lap.zones.find((z) => z.id === from)?.from ?? 0) + 6;
    take = D ? K.taker(D.vm) : () => null; C = K.coach(keep.known, { ...teach, fresh }); g = start(lap, { hand: K.HAND[keep.pace] ?? K.HAND.normal, at: from, heard: (call, part, q) => K.heard(D, take, call, part, q) });
    team = alone ? null : K.crew(lap, g, keep);
    if (!lost) view.build(lap); H.line(lap, team ? K.CREW : []); cue.deal(lap); bag.length = trail.length = 0; bank = 0; end?.close(); end = null;
  }
  const fit = (force = false) => { if (lost) return false; const w = el.clientWidth || 390, h = el.clientHeight || 844, d = globalThis.devicePixelRatio || 1, now = `${w} ${h} ${Math.min(d, sharp)}`; if (now === sized && !force) return false; sized = now; view.resize(w, h, d, sharp); return true; }, ro = new ResizeObserver(() => { if (fit()) frame(1e-4); }); ro.observe(el);          // 크기가 바뀌면 그림판이 비니, 화면에 나가기 전에 그 자리에서 한 장 다시 그린다
  bin.push(() => ro.disconnect()); fit(); deal(at);
  if (!dressed) type.then((ok) => { if (ok && live) view.letter(K.FACE); });          // 글꼴이 늦으면 먼저 열고, 온 뒤에 간판을 다시 새긴다
  let late = null; const shops = (p, mine = round) => p.then((a) => { if (live && mine === round) late = a; }).catch(() => {}), full = shops(loading.catch(() => {}).then(() => pics.later()));          // 가게들은 소리 다음에 받아, 멈칫해도 모를 때 붙인다. 소리를 못 받았어도 받는다
  loading.then((d) => { D = d; take = K.taker(d.vm); }).catch((e) => { deaf = true; console.warn('소리를 못 받았다', e); }).then(() => { if (!live || phase === 'ready') return; tune(); if (phase === 'go') S?.go(); else if (phase === 'run') S?.wait(); });          // 지도까지 와서야 온 목소리도 등을 누르면 들린다

  /** 다른 앱을 오래 쓰다 돌아오면 휴대폰이 그림판을 거둬 간 뒤일 수 있다. 잃으면 멈추고, 되찾으면 무대를 다시 짓는다 */
  const drop = (e) => { e.preventDefault(); lost = true; round++; late = null; set.drop(); if (phase === 'run' || phase === 'go') api.pause(); };
  /** 되찾는 사이에 「처음부터」를 눌렀으면 새 길(lap)로 짓고, 지난 판의 글은 옮기지 않는다. 그림을 못 받으면 신호가 돌아올 때까지 쉬었다 다시 받는다. 되찾는 사이에 또 잃었으면(round) 새로 되찾는 쪽에 맡긴다 */
  const back = async () => {
    const mine = round, word = set.word, page = lap; for (;;) {
      try { const a = await K.art(); if (!live || mine !== round) return; const next = await K.stage(canvas, { art: a, sharp, face: K.FACE }); if (!live || mine !== round) return; set = next; lost = false; fit(true); view.build(lap); if (word && page === lap) set.say(word); frame(1 / 240); set.rest(); shops(a.later()); return; }
      catch (e) { if (!live || mine !== round) return; lost = true; console.warn('무대를 다시 짓다 걸렸다', e); await new Promise((ok) => { const id = setTimeout(ok, BACK); bin.push(() => clearTimeout(id)); }); if (!live || mine !== round) return; }
    }
  };
  listen(canvas, 'webglcontextlost', drop); listen(canvas, 'webglcontextrestored', back);

  /** 소리를 연다. 손을 대기 전에는 휴대폰이 소리를 막으니, 앱에서 이미 손을 댄 뒤에만 첫 화면부터 들린다. 목소리가 아직이면 손을 댄 이 순간에 문만 열어 둔다 */
  function tune() { if (S || !live) return; ctx ??= audio?.ctx ?? speaker(); paused || document.hidden ? doze() : rouse(); if (D) S = K.sound(ctx, D, { now: audio?.now, mute: keep.mute }); }
  /** 소리 판을 하나 연다. audioSession은 아이폰에만 있다. 무음 단추를 눌러 둔 전화에서도 말이 들린다. 깨우는 중에 재우라고 하면 흘려듣고 뒤늦게 깨어나는 때가 있어, 쉬는 중에 깨어났으면 다시 재운다 */
  function speaker() {
    shush.push(soundSeat()); const c = new Ctx({ latencyHint: 'interactive' }); c.addEventListener('statechange', () => { if (c.state === 'running' && (paused || document.hidden)) doze(); }); return c;
  }
  /** 누르면 곧바로 떠난다. 손을 댄 채 앱이 나갔으면 뒤늦게 뗀 손으로는 떠나지 않는다. 목소리가 아직이면 눈만 차 뒤로 돌아가고, 차는 목소리가 오는 대로 달린다. 너무 늦으면 글로 먼저 달리고, 오는 대로 소리를 켠다 */
  function go() { if (!live || phase !== 'ready' || paused) return; phase = 'go'; began = T; left = performance.now(); H.phase('run', T); tune(); S?.go(); }
  /** 달리는 동안 톡 누르면 뜻을 보이고 다시 말해 준다 */
  function tap() { if (phase === 'run' && !paused && C.ask(!!g.talk?.take && !still()) && g.talk?.take) S?.say(g.talk.take, { strong: true }); }

  /** 달리고 있거나 바로 앞에 둔 커브. 알아들은 뒤에만 준다 */
  const bent = () => { const p = lap.parts.find((q) => g.s < q.s1 - 6); return p?.kind === 'turn' && g.result[p.index].level > 0.3 ? { dir: p.dir, need: TURN[p.n].need } : null; };
  /** 지금 시작하는 말이 귀에 들리지 않는가. 말마다 시작할 때 정해 두어, 소리가 도중에 와도 못 들은 말은 끝까지 글로 보인다 */
  const still = () => keep.mute || !S || (!audio && ctx.state !== 'running');
  function tick(dt) { bank += Math.min(dt, 0.1); while (bank >= TICK && !g.done) { step(g, drive ? drive(g) : hand.read(TICK, bent())); bank -= TICK; for (const e of g.events) { if (e.type === 'call' && g.talk) g.talk.still = still() || !D?.vm[g.talk.take]; bag.push(e); } team?.step(g, TICK, bag); if (g.t * 2 >= trail.length) trail.push([Math.round(g.s * 10) / 10, Math.round(g.x * 10) / 10]); } }

  function screen(dt) {
    const show = cue.step({ coach: C, now: C.step(g, bag), g, bag, T, dt, phase, sound: S, view, hold: hand.out.down }) ?? {};
    for (const e of bag) { if (e.type === 'light' && e.level > 0.4) navigator.vibrate?.(14); if (e.type === 'bump') navigator.vibrate?.(28); }
    S?.step(g, dt, bag, team); H.step(T, g, team); return show;
  }

  function finish() {
    phase = 'end'; over = T; fresh = false; const full = share(g), lit = g.result.map((r) => +(r.level > 0.3 ? r.level : 0).toFixed(2)), same = best?.at === lap.id && best.time ? best : null, time = +g.t.toFixed(1);
    const items = K.items(C.log, dict, deck), all = lit.every((v) => v > 0.3), better = !same || time < (same.record ?? same.time);
    const next = { ...keep, known: { ...keep.known }, full: +full.toFixed(3), lit, time, record: better ? time : same.record ?? same.time, ghost: better ? trail.slice() : same.ghost, at: lap.id, mean: +((lap.finish - lap.begin) / g.t).toFixed(1), place: team ? team.place(g) : 1, clear: (keep.clear ?? 0) + (all ? 1 : 0) };
    H.phase('end', T); end = K.ending(el, { lap, g, lang, hud: H, view, calm, dict, sound: () => S, all, time, before: same?.time ?? null, ahead, onAgain: again, onLeave: onLeave || ahead ? () => api.leave() : null, keyed: () => keyed }); best = next; try { onEnd?.({ game: 'rally', deck: deck?.id, seconds: Math.max(1, Math.round(g.t)), items, keep: next }); } catch (e) { globalThis.reportError?.(e); }          // 앱이 저장하다 걸려도 끝 장면은 이어진다
  }
  const reset = () => { if (!live) return; S?.end(); S = null; phase = 'ready'; deal(); go(); };
  /** 한 번 더. 모두 알아들었으면 다음 길로 넘어간다. */
  function again() { if (!live) return; const all = cleared(best); Object.assign(keep, best, { known: { ...best?.known } }); if (all) onto(K, deck, keep); reset(); }

  function frame(dt) {
    if (lost) return stat; if (late && (phase === 'ready' || lap.zones[lap.zone[clamp(Math.floor(g.s), 0, lap.length - 1)]].id !== 'namsan') && view.join(late)) late = null;
    T += dt; if (phase === 'ready') { if (!S && D && (audio || globalThis.navigator?.userActivation?.hasBeenActive)) { tune(); S?.wait?.(); } H.step(T, g); return (stat = view.draw(g, dt, { front: 1, friends: team, calm, hold: hand.out.down || H.held ? 1 : 0 })); }
    if (phase === 'end') {                                            // 도착: 차가 서서히 서고 눈이 앞으로 돌아온다
      g.t += dt; g.v *= Math.exp(-dt * 1.1); g.s = Math.min(g.s + g.v * dt, lap.length - 24); g.st *= Math.exp(-dt * 5); g.x *= Math.exp(-dt * 1.2); g.u = 0; g.yaw *= Math.exp(-dt * 4); g.slip *= Math.exp(-dt * 6); g.boost *= Math.exp(-dt * 2); S?.step(g, dt, bag, team); bag.length = 0; team?.step(g, dt);
      const u = T - over; if (!end.covered) stat = view.draw(g, dt, { front: calm ? 0 : smooth(clamp((u - 0.35) / 1.7, 0, 1)), joy: true, friends: team, calm, mouth: S?.mouth, ...end.scene }); end.step(u, dt); return stat;
    }
    const u = T - began, sung = D || deaf || u > WAIT; if (phase === 'go' && u > 1.6 && sung) phase = 'run'; if (u > 0.42 && sung) tick(dt); H.late(!sung && u > 1.6); const show = screen(dt);
    stat = view.draw(g, dt, { front: calm ? 0 : 1 - smooth(clamp((u - 0.1) / 1.45, 0, 1)), calm, events: bag, friends: team, mouth: S?.mouth, ...show }); bag.length = 0; if (g.done) { bag.push({ type: 'finish' }); finish(); } return stat;
  }
  // 장당 시간이 길면 그림의 곱기를 조금씩 낮춘다. 낮춰도 그대로면 화면의 빠르기 탓이니 되돌리고 그만둔다
  const pace = { sum: 0, n: 0, was: 0, stop: false };
  function mind(ms) {
    if (pace.stop || ms > 90 || phase === 'ready') return; pace.sum += ms; if (++pace.n < 48) return; const avg = pace.sum / pace.n; pace.sum = pace.n = 0;
    if (pace.was) { if (avg > pace.was * 0.94) { sharp = Math.min(2, sharp / 0.84); pace.stop = true; fit(); return; } pace.was = 0; }
    if (avg > 20.5 && sharp > 1.05) { pace.was = avg; sharp = Math.max(1, sharp * 0.84); fit(); }
  }
  let raf = 0; bin.push(() => cancelAnimationFrame(raf)); const loop = (now) => { if (!live) return; raf = requestAnimationFrame(loop); const ms = now - last; last = now; if (!paused) { mind(ms); frame(Math.min(0.05, ms / 1000 || 0.016)); } };

  const menu = () => H.rest({ pace: keep.pace, mute: keep.mute, leave: !!(onLeave || ahead), keyed, onResume: () => api.resume(), onRestart: () => { api.resume(); reset(); }, onPace: (p) => { keep.pace = p; g.hand = K.HAND[p]; }, onMute: (m) => { keep.mute = m; S?.mute(m); }, onLeave: () => api.leave() });
  const away = () => { if (document.hidden) { if (phase === 'run' || phase === 'go') api.pause(); doze(); } else if (!paused) rouse(); }, wake = () => { if (!paused && ctx?.state !== 'running') rouse(); };
  let keyed = false, pressed = false; const keys = (e) => { keyed = true; if (e.code === 'Escape' && (phase === 'run' || phase === 'go')) { paused ? api.resume() : api.pause(); e.preventDefault(); } else if (phase === 'ready' && !e.repeat && /^Arrow|^Space$|^Enter$/.test(e.code)) { go(); e.preventDefault(); } };
  // 첫 화면은 톡 눌러도, 꾹 눌러도, 밀어도 떠난다. 길게 누르거나 민 손가락은 클릭이 되지 않으니 손을 떼는 때를 듣는다. 그 손가락을 뒤따라온 클릭이 쉬기 단추에 떨어지면 흘려보낸다. 쉬기 단추를 누른 적이 없는 클릭이다
  H.start.addEventListener('pointerup', (e) => { if (!(e.button > 0)) go(); }); H.start.addEventListener('click', go); H.pause.addEventListener('pointerdown', () => { pressed = true; }); H.pause.addEventListener('click', (e) => { const mine = pressed || !e.detail || performance.now() - left > 700; pressed = false; if (mine) api.pause(); });
  listen(document, 'visibilitychange', away); listen(window, 'keydown', keys); listen(el, 'pointerup', () => { keyed = false; wake(); }); listen(el, 'touchend', wake); listen(el, 'click', wake); listen(el, 'contextmenu', (e) => e.preventDefault());

  const api = {
    pause() { if (paused || !live) return; paused = true; hand.rest(true); doze(); if (phase === 'run' || phase === 'go') menu(); },
    resume() { if (!paused || !live) return; paused = false; hand.rest(false); last = performance.now(); H.menu.hidden = true; rouse(); if (keep.mute && g.talk) g.talk.still = true; },          // 소리를 끈 채로 돌아왔으면 하던 말의 나머지는 글로 보인다
    leave() { if (!live) return; live = false; clear(bin); el.inert = true; end?.still(); bow(onLeave, () => clear(seen)); },
    // 아래는 시험과 영상 뽑기에 쓴다
    get g() { return g; }, get phase() { return phase; }, get team() { return team; }, get coach() { return C; }, get sound() { return S; }, get stat() { return stat; }, set stat(v) { stat = v; }, get sharp() { return sharp; }, get end() { return end; }, get data() { return D; }, set drive(k) { drive = k ? robot(k) : null; }, view, hud: H, tick, frame, go, loading, full,
  };
  // 첫 그림이 다 그려진 뒤에 보이고 앱에 돌려준다. 까만 화면도 불러오는 표시도 보이지 않는다. 가려 둔 그림판에 그린 것은 화면에 나가지 않으니, 보이는 그 자리에서 한 장 더 그린다
  frame(1 / 240); await drawn(view.gl); el.style.visibility = ''; frame(1e-4); view.rest(); if (!manual && live) raf = requestAnimationFrame((now) => { last = now; loop(now); }); return api;
}
