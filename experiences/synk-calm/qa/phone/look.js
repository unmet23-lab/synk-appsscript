// 휴대폰 시험에서만 쪽 맨 앞에 끼우는 대본. 앱이 하는 일은 바꾸지 않고, 오류와 소리 장치가 바뀐 때를 적어 두었다가 지금 모습을 읽어 준다: __look()
(() => {
  if (window.__look) return;
  const err = [];
  const ev = [];
  let stops = 0; // 소리 장치가 멎은 횟수
  const put = (...a) => ev.push([Math.round(performance.now()), ...a].join(' '));
  addEventListener('error', (e) => err.push(e.target && e.target !== window ? `못 받음 ${e.target.currentSrc || e.target.src || e.target.href || e.target.tagName}` : `${e.message} ${(e.filename || '').split('/').pop()}:${e.lineno}`), true);
  addEventListener('unhandledrejection', (e) => err.push(`약속 ${e.reason?.message || e.reason}`));
  const { error } = console;
  console.error = (...a) => { err.push(a.map(String).join(' ').slice(0, 300)); error.apply(console, a); };
  document.addEventListener('visibilitychange', () => put(document.visibilityState), true);
  for (const n of ['pagehide', 'pageshow', 'contextmenu']) addEventListener(n, () => put(n), true);
  addEventListener('click', (e) => put('누름 받음', e.target.closest('button,a,input')?.id || e.target.closest('[data-room]')?.dataset.room || e.target.id || e.target.tagName), true); // 시험 도구의 손길이 쪽까지 왔는지

  const Ctx = window.AudioContext;
  if (Ctx) window.AudioContext = class extends Ctx {
    constructor(...a) { super(...a); window.__ac = this; put('소리 장치 만듦', this.state); this.addEventListener('statechange', () => { put('소리 장치', this.state); if (this.state !== 'running') stops += 1; }); }
    resume() { put('깨우기', this.state, navigator.userActivation?.isActive ? '누름 안' : '누름 밖'); return super.resume(); }
    suspend() { put('재우기', this.state); return super.suspend(); }
  };
  let awake = 0;
  const lock = navigator.wakeLock;
  if (lock) {
    const ask = lock.request.bind(lock);
    try { lock.request = async (kind) => { try { const l = await ask(kind); awake = 1; put('화면 켜 둠'); l.addEventListener('release', () => { awake = 0; put('화면 켜 둠 풀림'); }); return l; } catch (e) { put('화면 켜 두기 막힘', e.name); throw e; } }; } catch (_) { /* 못 바꾸는 브라우저 */ }
  }

  /** 그 자리를 누르면 정말 그 단추가 눌릴 때만 자리를 준다. 메뉴와 시트는 다 펼쳐지기 전에도 자리는 재지지만 아직 손길을 받지 않는다 */
  const KEY = 'button,a,input,[role]';
  const mid = (sel) => {
    const el = document.querySelector(sel);
    const r = el?.getBoundingClientRect();
    if (!r || r.width <= 2 || r.height <= 2) return null;
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
    const hit = document.elementFromPoint(x, y);
    return hit && (hit.closest(KEY) || hit) === (el.closest(KEY) || el) ? [x, y, r.width, r.height].map(Math.round) : null;
  };
  const SPOTS = {
    curtain: '.way.curtain strong', strings: '.way.strings strong', noya: '.way.noya strong', records: '#recordsBtn',
    back: '#backBtn', more: '#moreBtn', mute: '#mute', begin: '#begin', pause: '#pause', stop: '#stop', again: '#again', homeBtn: '#homeBtn', answer: '#answer',
    openSound: '#moreMenu [data-open-sheet="sound"]', openRecords: '#moreMenu [data-open-sheet="records"]', rain: '[data-layer-key="rain"]', close: '.sheet.is-open .sheet-close',
    reset: '#scenes [data-id="reset"]', focus: '#scenes [data-id="focus"]', recover: '#scenes [data-id="recover"]', sleep: '#scenes [data-id="sleep"]',
  };
  function loud() {
    const tap = window.__synkCalmDebug.sound.graph?.analyser;
    if (!tap) return -99;
    const wave = new Float32Array(tap.fftSize);
    tap.getFloatTimeDomainData(wave);
    return Math.round(20 * Math.log10(Math.sqrt(wave.reduce((s, v) => s + v * v, 0) / wave.length) + 1e-5));
  }
  /** 이끄는 동안 숨이 갈릴 때마다 적힌 소리의 몫. 화면이 꺼진 사이에도 늘어야 한다 */
  window.__look = () => {
    const o = { wall: Date.now(), ready: 0, size: [innerWidth, innerHeight], path: location.pathname + location.search, hidden: document.hidden ? 1 : 0, stops, awakeLock: awake, err: err.slice(0, 6), ev: ev.splice(0) };
    const d = window.__synkCalmDebug;
    if (!d) return o;
    try {
      const { app, shell } = d;
      const { S } = shell;
      const s = d.getState();
      const t = d.getTelemetry();
      const say = document.querySelector('#say');
      const home = d.getView() === 'home';
      const covered = document.querySelector('.cover:not(.is-gone)');
      Object.assign(o, {
        view: d.getView(), step: home ? '-' : d.getStep(), room: home ? '-' : app.root.dataset.room, ready: !covered && (home ? app.root.classList.contains('is-lit') : shell.ready) ? 1 : 0,
        clips: [...document.querySelectorAll('.scene video')].map((v) => (v.paused ? '멈춤' : +v.currentTime.toFixed(1))).join(),
        words: say.classList.contains('on') ? [say.children[0].querySelector('.whole')?.textContent ?? say.children[0].textContent, say.children[1].textContent].filter(Boolean).join(' / ') : '',
        status: s.status, scene: s.protocolId, sec: +s.elapsedSec.toFixed(1), left: document.querySelector('#left').textContent, breath: S.b ? S.b.i : -1, turn: S.turn, amount: +S.breath.toFixed(2),
        read: shell.natural ? +shell.natural.period.toFixed(2) : 0, first: s.lastResult ? +s.lastResult.first.toFixed(1) : 0, last: s.lastResult ? +s.lastResult.last.toFixed(1) : 0,
        audio: t.contextState || '없음', engaged: t.engaged ? 1 : 0, beds: t.beds.join(), db: loud(), clock: window.__ac ? +window.__ac.currentTime.toFixed(1) : 0, kind: navigator.audioSession ? navigator.audioSession.type : '없음',
        frames: shell.frames, quality: +shell.pace.quality.toFixed(2), flat: S.flat ? 1 : 0, shown: app.root.dataset.awake === 'true' ? 1 : 0,
        sheet: d.getOpenDrawer() || '-', menu: d.isMenuOpen() ? 1 : 0, deep: history.state?.calm || 0, answer: document.querySelector('#answerSay').textContent, picked: String(getSelection()).slice(0, 20) || '-',
        fit: covered || !window.__fit ? [] : window.__fit(d.getView()), at: Object.fromEntries(Object.entries(SPOTS).map(([k, sel]) => [k, mid(sel)])),
      });
    } catch (e) { o.err.push(String(e)); }
    return o;
  };
})();
