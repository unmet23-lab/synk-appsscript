// 숨을 이끌지 않는 방의 껍데기. 방은 빈 칸 하나를 받아 되풀이와 손끝과 글을 스스로 갖고, 여기서는 들고 나기와 소리와 위 줄만 맡는다.
// 방(rooms/)이 내놓는 것: id, edge(화면 위아래 끝의 빛깔), ear, shaders, warm(), prepare(), voice(소리 장치, 나갈 곳), open(칸, 도구)
//   open은 곧바로 { ready, leave, close, see, key, focus, flat }을 돌려준다. ready는 첫 장을 그린 때를 알리는 약속이고, 나머지는 여기서 때에 맞춰 부른다
import { DEFAULT_LAYERS } from '../core/index.mjs';
import { frost } from '../rooms/window.mjs';
import { pause, rehearse } from '../rooms/gl.mjs';
import { hang, readView } from '../rooms/seats.mjs';

const KINDS = { window: frost };
const EAR_SEC = 0.032; // 소리 단추의 선은 1초에 30장이면 된다
/** 지금까지 바뀐 것이 화면에 나간 뒤. 숨은 화면에는 장이 나가지 않으니 오래 기다리지 않는다 */
const shown = () => Promise.race([new Promise((done) => { requestAnimationFrame(() => setTimeout(done)); }), pause(150)]);

export function createOwn(app) {
  const { root, sound, session, shell } = app;
  const stage = root.querySelector('#stage');
  let kind = null;
  let room = null;
  let place = null;
  let flat = false;
  let visit = 0; // 방에 든 차례. 늦게 열린 방이 다른 방 위에 놓이지 않게 한다
  let raf = 0;
  let before = 0;

  /** 지금 이 껍데기의 방에 들어와 있는지. 아직 열리는 중인 방도 친다 */
  const active = () => app.view !== 'home' && root.dataset.step === 'own';

  /** 소리 단추의 선 */
  function listen(now) {
    raf = requestAnimationFrame(listen);
    const dt = now / 1000 - before;
    if (dt < EAR_SEC) return;
    before = now / 1000;
    shell.ear.draw(Math.min(0.1, dt), sound.on && !app.still ? sound.tap : null, sound.muted);
  }

  /** 멈춘 그림을 방이 그림을 놓을 자리에 건다 */
  function lay() {
    if (!flat || !room) return;
    const { left, top, width, height } = hang(kind.id, readView(root));
    Object.assign(place.style, { backgroundImage: `url(${app.home.stillOf(kind.id)})`, backgroundPosition: `${left}px ${top}px`, backgroundSize: `${width}px ${height}px` });
  }

  /** 방이 쓰는 것. grown은 첫 화면의 그림이 자라며 들어올 때다 */
  const tools = (grown, mine) => ({
    root, grown,
    get still() { return app.still; },
    /** 첫 화면의 그림이 아직 덮고 있는지 */
    get covered() { return app.home.covered; },
    /** 방의 소리. 장치가 잠들어 있어도 준다. 그때 낸 소리는 깨어나는 순간 한꺼번에 나니, 내기 전에 live를 본다 */
    get voice() { return sound.room; },
    get live() { return sound.on && !sound.resting && !sound.muted; },
    /** 손님이 끄지 않았는데 소리가 나지 않는지 */
    get silent() { return !sound.on && !sound.resting && !sound.muted; },
    stir: () => { shell.stir(); },
    /** 손을 대기 시작했다. 무음 스위치를 켠 아이폰에서도 들리게 한다 */
    claim: () => { sound.engage(true); shell.stir(); },
    buzz: (ms) => { if (!app.still) app.device.buzz(ms); },
    awake: (on) => { app.device.stay(on); },
    edge: (head, foot) => { app.paint([head, foot]); },
    /** 끝내 그리지 못한다. 떠난 방에서 늦게 온 소식은 지금 방의 일이 아니다 */
    fail: (error) => { if (mine === visit) fail(error); },
  });

  /** 끝내 그리지 못하는 기기에서는 멈춘 그림을 깐다 */
  function fail(error) {
    console.error(error);
    flat = true;
    room.flat();
    lay();
  }

  function clear() {
    visit += 1; // 아직 열리던 방도 여기서 멈춘다
    if (!room) return;
    cancelAnimationFrame(raf);
    app.device.stay(false);
    root.dataset.ready = 'false';
    room.close();
    place.remove();
    room = place = null;
  }

  /** 방에 들어선다. 소리를 열 수 있는 것은 손님이 누른 그 순간뿐이라, 첫 await 앞에서 소리 길부터 연다 */
  async function enter(id, { grown = false } = {}) {
    sound.open();
    clear();
    const mine = visit;
    kind = KINDS[id];
    flat = false;
    session.reset();
    kind.prepare().catch(() => {}); // 못 받았으면 소리 없이 열린다
    Object.assign(root.dataset, { room: id, step: 'own', tone: 'dark', ready: 'false' });
    for (const name of ['--fg', '--soft', '--faint']) root.style.removeProperty(name);
    shell.ear.shape(kind.ear);
    app.setView('room');
    app.paint(kind.edge);
    await shown();
    if (mine !== visit) return false;
    const { protocol, mix } = session.getState();
    // 주소로 바로 열린 방은 손이 닿기 전까지 조용하다. 소리를 그냥 내주는 브라우저에서도 골라 둔 곁 소리는 첫 손길부터 난다
    sound.enter(kind.voice, protocol, grown ? mix : { ...mix, binauralEnabled: false, layers: { ...DEFAULT_LAYERS, breathWave: mix.layers.breathWave } });
    if (!grown) for (const name of ['pointerdown', 'keydown']) window.addEventListener(name, () => { if (mine === visit) sound.setMix(session.getState().mix); }, { capture: true, once: true });
    if (document.hidden) sound.rest(0); // 여는 사이에 다른 앱으로 갔다
    await pause();
    if (mine !== visit) return false;
    place = document.createElement('div');
    place.className = 'own';
    stage.append(place);
    room = kind.open(place, tools(grown, mine));
    try { await room.ready; } catch (error) {
      if (mine !== visit) return false;
      fail(error);
    }
    if (mine !== visit) return false;
    root.dataset.ready = 'true';
    raf = requestAnimationFrame(listen);
    await shown();
    if (mine !== visit) return false;
    app.paint();
    if (!document.hidden) shell.stir(); // 손이 없으면 소리를 거둘 때를 잰다
    return true;
  }

  /** 방을 나선다. 그림판은 첫 화면이 다시 덮은 뒤 놓는다 */
  function leave() {
    visit += 1;
    const mine = visit;
    if (!room) return;
    cancelAnimationFrame(raf);
    app.device.stay(false);
    sound.leave();
    room.leave();
    setTimeout(() => { if (mine === visit) clear(); }, 600);
  }

  window.addEventListener('resize', lay);

  return {
    enter, leave, clear,
    has: (id) => id in KINDS,
    /** 첫 화면이 한가할 때 하나씩 해 둘 일 */
    chores: () => Object.values(KINDS).flatMap((k) => [k.warm, () => rehearse(k.shaders)]),
    /** 화면이 숨거나 다시 보인다. 숨으면 소리도 곧바로 물러난다 */
    seen(yes) {
      room?.see(yes);
      if (!active()) return;
      if (yes) shell.stir(); else sound.rest(0);
    },
    key(e) { if (e.key === 'Escape') app.goBack(); else if (!flat) room?.key(e); },
    focus() { room?.focus(); },
    get active() { return active(); },
    get room() { return room; },
    get flat() { return flat; },
  };
}
