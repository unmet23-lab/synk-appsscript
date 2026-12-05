// 시작, 행동 보내기, 저장, 타이머(홀 박자, 기다림). 엔진은 순수하고, 시계와 저장과 소리는 여기만 만진다.
import { reduce, newGame, restoreState, isValidState, usualWaitMs, CONTENT_VERSION } from '../core/cafe-engine.mjs';
import { view, notebook } from '../core/cafe-view.mjs';
import { createStore, saveKeyFor } from '../core/cafe-store.mjs';
import { validateContent } from '../core/cafe-validate.mjs';
import { findHost } from './cafe-host.mjs';
import { mount, paint, placeJellies, measureFlip, playFlip, playCounts, resetCounts, subsDuration } from './cafe-render.mjs';
import { createSound } from './cafe-sound.mjs';
import { LANGS } from './cafe-i18n.mjs';

const params = new URLSearchParams(location.search);
const FAST = params.has('fast'); // 화면 확인용: 홀 박자와 자막을 짧게
const WORD_MS = FAST ? 12 : 110; // 자막 낱말이 하나씩 나오는 간격
const PREF_KEY = 'synk.campusCafe.ui';
const reducedMq = globalThis.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const reduced = () => !!reducedMq?.matches;

function readPrefs() {
  try {
    return JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {};
  } catch {
    return {};
  }
}
function writePrefs(p) {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(p));
  } catch {
    /* 화면 설정은 못 남겨도 된다 */
  }
}

async function boot() {
  const root = document.getElementById('app');
  const problems = validateContent();
  if (problems.length) console.error('[campus-cafe] 내용 검사', problems);

  const host = await findHost(window);
  const prefs = readPrefs();
  // 화면 언어: 바깥 앱이 준 말 → 주소의 ?lang= → 이 기기에서 고른 말 → 브라우저 말(한국어, 몽골어가 아니면 영어)
  const known = (l) => (LANGS.includes(l) ? l : null);
  const device = (navigator.language || '').toLowerCase();
  let lang = host.lang || known(params.get('lang')) || known(prefs.lang)
    || (device.startsWith('ko') ? 'ko' : device.startsWith('mn') ? 'mn' : 'en');
  const sound = createSound({ on: prefs.sound !== false });
  // 확인 도구 판(?qa)은 손님 저장과 다른 열쇠를 쓰고, 저장 지우기(?new)도 그 판에서만 받는다.
  // 손님 저장은 「처음부터 다시 하기」 확인을 거쳐서만 새로 시작한다.
  const QA = params.has('qa');
  const store = createStore({ backend: host.storage, key: `${saveKeyFor(host.owner)}${QA ? '.qa' : ''}`, validate: isValidState });
  if (QA && params.has('new')) store.clear();

  let notice = host.persistent ? null : 'saveOff';
  let state = null;
  let cleanRestore = false;
  const loaded = await store.load();
  if (loaded.state) {
    const r = restoreState(loaded.state, { contentVersion: loaded.contentVersion, ctx: host.dramaContext() });
    if (r) {
      state = r.state;
      // 「문 열기부터 다시」 알림은 정말 그날 아침으로 되감았을 때만 띄운다(꾸미기, 한 주 정리는 그 자리에 둔다).
      // 고친 판은 다시 저장해야 하므로 깨끗하게 이은 판(cleanRestore)으로 치지 않는다.
      if (r.repaired && r.rewound) notice = 'repaired';
      else if (loaded.source === 'backup') notice = 'fromBackup';
      else if (!r.repaired) cleanRestore = true;
    }
  }
  if (!state) state = newGame({ seed: params.get('seed') || String(Date.now()), ctx: host.dramaContext() });

  const ui = { meaning: {}, hallMeaning: false, build: {}, notebook: false, confirm: null };
  const els = mount(root);

  /* ---------------------------------------------------------- 행동 */

  function save(replaceBackup = false) {
    store.save(state, { savedAt: Date.now(), contentVersion: CONTENT_VERSION, replaceBackup });
  }

  function dispatch(action, { replaceBackup = false } = {}) {
    const prev = state;
    const a = action.type === 'endDay' || action.type === 'restart' ? { ...action, ctx: host.dramaContext() } : action;
    const next = reduce(prev, a);
    if (next === prev) return false;
    state = next;
    const since = Number.isInteger(prev.logSeq) ? prev.logSeq : 0;
    for (const e of next.log) if (e.seq > since) host.learningEvent(e);
    save(replaceBackup);
    soundFor(prev, next, a);
    if (prev.phase !== next.phase) {
      ui.hallMeaning = false;
      ui.confirm = null;
      ui.build = {};
    }
    if (prev.day !== next.day) ui.meaning = {};
    repaint({ transition: prev.phase !== next.phase });
    return true;
  }

  function soundFor(prev, next, a) {
    if (next.phase === 'arrival' && prev.phase !== 'arrival') sound.chime();
    if (a.type === 'openShop') sound.chime();
    if (prev.current && !prev.current.finished && next.current?.finished) sound.cup();
    if (a.type === 'buy') sound.cup();
    if (a.type === 'writeBlank' || a.type === 'finishWriting' || a.type === 'skipWriting') sound.paper();
  }

  /* ---------------------------------------------------------- 그리기 */

  let stepShownAt = performance.now();

  function makeCtx() {
    return {
      lang,
      ui,
      notice,
      reduced: reduced(),
      wordMs: WORD_MS,
      soundOn: sound.on,
      act: (a) => dispatch(a),
      setLang,
      toggleSound() {
        sound.set(!sound.on);
        prefs.sound = sound.on;
        writePrefs(prefs);
        repaint();
      },
      openNotebook() {
        ui.notebook = true;
        ui.confirm = null;
        repaint();
      },
      closeNotebook() {
        ui.notebook = false;
        ui.confirm = null;
        repaint();
      },
      toggleMeaning(key, action) {
        ui.meaning[key] = !ui.meaning[key];
        if (ui.meaning[key] && action && dispatch(action)) return;
        repaint();
      },
      toggleHallMeaning() {
        ui.hallMeaning = !ui.hallMeaning;
        if (ui.hallMeaning && dispatch({ type: 'readHelp', what: 'meaning' })) return;
        repaint();
      },
      setConfirm(c) {
        ui.confirm = c;
        repaint();
      },
      erase(who) {
        ui.confirm = null;
        if (!dispatch({ type: 'eraseMemory', who }, { replaceBackup: true })) repaint();
      },
      restart() {
        ui.confirm = null;
        ui.meaning = {};
        resetCounts();
        dispatch({ type: 'restart' }, { replaceBackup: true });
      },
      dismissNotice() {
        notice = null;
        repaint();
      },
      buildFor: (key) => ui.build[key] || [],
      setBuild(key, arr) {
        ui.build = { [key]: arr };
        repaint();
      },
      // 자막이 다 나오기 전에 답하면 기다림이 없던 것이라 1ms로 적는다(엔진은 0 이하를 버린다).
      answerMs: () => Math.max(1, Math.round(performance.now() - stepShownAt)),
      notebook: () => notebook(state),
    };
  }

  // 화면 전환(view transition)의 그리기 콜백은 한두 장면 늦게 불린다. 그 사이 다른 그리기가 끼어들어도
  // 늦게 온 콜백이 옛 화면을 덮어쓰지 않도록, 그리기는 언제나 「지금 상태」로 한다.
  let vtActive = false;

  function repaint({ transition = false } = {}) {
    const active = document.activeElement;
    const focusKey = root.contains(active) || els.dialog.contains(active) ? active?.dataset?.k : null;
    const before = measureFlip(root);
    let painted = false;
    const run = () => {
      painted = true;
      const v = view(state);
      paint(els, v, makeCtx());
      placeJellies(root, reduced());
      playFlip(root, before, reduced());
      playCounts(root, lang, reduced());
      restoreFocus(focusKey, transition);
    };
    // 전환 중에 또 전환을 걸지 않고, 가려진 탭이나 움직임 줄이기에서는 바로 그린다.
    if (transition && document.startViewTransition && !reduced() && !document.hidden && !vtActive) {
      try {
        vtActive = true;
        const vt = document.startViewTransition(run);
        for (const p of [vt.ready, vt.updateCallbackDone]) p?.catch?.(() => {});
        vt.finished.catch(() => {}).finally(() => {
          vtActive = false;
        });
        // 화면이 그려지지 않는 동안(뒤에 깔린 창) 전환 콜백이 오지 않으면 그대로 그려 둔다. 나중에 온 콜백은 같은 상태를 한 번 더 그릴 뿐이다.
        setTimeout(() => {
          if (!painted) run();
        }, 400);
      } catch {
        vtActive = false;
        run();
      }
    } else {
      run();
    }
    // 타이머와 소리는 그리기를 기다리지 않는다(전환 콜백이 늦어도 홀 박자와 기다림은 제때 간다).
    const v = view(state);
    schedule(v);
    sound.rain(v.weather.id === 'rain' && ['hall', 'arrival', 'counter'].includes(v.phase));
  }

  function restoreFocus(key, phaseChanged) {
    const scope = ui.notebook ? els.dialog : root;
    // 손님이 오면(내 차례) 맞이하기로 초점을 옮긴다. 그동안 판은 inert라 거기 남은 초점은 쓸 수 없다.
    // 이 창이 초점을 가진 때만 옮겨, 드라마 앱 같은 바깥 화면에서 초점을 빼앗지 않는다.
    if (phaseChanged && !ui.notebook && document.hasFocus()) {
      const greet = root.querySelector('.arrival:not([hidden]) button');
      if (greet) {
        greet.focus({ preventScroll: true });
        return;
      }
    }
    let el = key ? scope.querySelector(`[data-k="${CSS.escape(key)}"]`) : null;
    if (el && el.disabled) el = null;
    // 누른 단추가 사라지면(차례가 바뀜, 지운 단골 카드) 초점을 몸통으로 떨어뜨리지 않고 가까운 자리로 옮긴다.
    if (!el && key) {
      el = ui.notebook
        ? scope.querySelector('[data-k^="erase:"]:not([disabled])') || scope.querySelector('[data-k="nb:close"]')
        : (phaseChanged && scope.querySelector('.btn-primary:not([disabled])'))
          || scope.querySelector('.panel .p-title, .panel .task')
          || scope.querySelector('.btn-primary:not([disabled])');
    }
    if (el) {
      if (!el.matches('button, [href], input, select, textarea')) el.setAttribute('tabindex', '-1');
      el.focus({ preventScroll: true });
    }
  }

  /**
   * 화면 언어를 바꾼다. 손님이 고르면(by 'guest') 바깥 앱에 알리고, 바깥 앱이 맡지 않으면 이 기기의 화면 설정에 남긴다.
   * 바깥 앱이 바꾼 말(by 'host')은 되돌려 알리지도 남기지도 않는다. 앱 언어가 정본이라서다.
   */
  function setLang(l, by = 'guest') {
    if (!LANGS.includes(l) || l === lang) return;
    lang = l;
    if (by === 'guest' && !host.pickLang(l)) {
      prefs.lang = l;
      writePrefs(prefs);
    }
    els.arrival.dataset.sig = ''; // 자막은 한국어 줄이 그대로라 다시 그리지 않고 뜻 줄만 바꾼다(읽던 문장이 사라지지 않게)
    repaint();
  }

  /* ---------------------------------------------------------- 타이머 */

  let hallTimer = null;
  let hallKey = '';
  let subsMs = 0; // 지금 자막이 다 나오는 데 걸리는 시간
  let idleTimer = null;
  let idleKey = '';

  function schedule(v) {
    subsMs = subsDuration(v, WORD_MS);
    if (v.phase === 'hall') {
      const key = `${state.day}:${state.today.done.length}`;
      if (key !== hallKey) {
        clearTimeout(hallTimer);
        hallKey = key;
        const ms = FAST ? 350 : Math.max(2500, subsMs + 1800);
        hallTimer = setTimeout(() => {
          hallTimer = null;
          hallKey = '';
          if (state.phase === 'hall') dispatch({ type: 'advanceHall' });
        }, ms);
      }
    } else {
      clearTimeout(hallTimer);
      hallTimer = null;
      hallKey = '';
    }
    const cur = state.current;
    const waiting = (state.phase === 'counter' || state.phase === 'afterhours') && cur && !cur.finished && !cur.say;
    if (waiting) {
      const key = `${cur.conv}:${cur.i}:${cur.attempt}`;
      if (key !== idleKey) {
        idleKey = key;
        restartIdle();
      } else if (cur.idle) {
        clearTimeout(idleTimer);
        idleTimer = null;
      }
    } else {
      clearTimeout(idleTimer);
      idleTimer = null;
      idleKey = '';
    }
  }

  // 손님이 말을 다 한 뒤부터 잰다. 탭이 가려지면 멈추고, 돌아오면 처음부터 다시 잰다(설계 13-8).
  function restartIdle() {
    clearTimeout(idleTimer);
    idleTimer = null;
    const lead = subsMs;
    stepShownAt = performance.now() + lead;
    const cur = state.current;
    if (!cur || cur.idle || document.hidden) return;
    const wait = FAST ? 1500 : usualWaitMs(state);
    idleTimer = setTimeout(() => {
      idleTimer = null;
      if (!document.hidden) dispatch({ type: 'idle' });
    }, lead + wait);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearTimeout(idleTimer);
      idleTimer = null;
    } else if (idleKey) {
      subsMs = 0; // 돌아왔을 때 자막은 이미 다 나와 있다
      restartIdle();
    }
  });

  /* ---------------------------------------------------------- 바깥과 다른 탭 */

  if (host.usesLocalStorage) {
    window.addEventListener('storage', async (e) => {
      if (e.key !== store.key || e.newValue == null) return;
      const r = await store.load();
      if (!r.state) return;
      const res = restoreState(r.state, { contentVersion: r.contentVersion, ctx: host.dramaContext() });
      if (!res) return;
      state = res.state; // 두 탭은 마지막 저장이 이긴다
      ui.build = {};
      repaint();
    });
  }

  els.dialog.addEventListener('close', () => {
    if (!ui.notebook) return;
    ui.notebook = false;
    ui.confirm = null;
    repaint();
  });
  // 글꼴이 늦게 오거나 창 크기와 방향이 바뀌면 고른 칸의 자리와 너비가 달라진다. 흰 알약을 움직임 없이 다시 맞춘다.
  const refit = () => placeJellies(root, true);
  document.fonts?.ready?.then?.(refit);
  document.fonts?.addEventListener?.('loadingdone', refit);
  window.addEventListener('resize', refit);
  const wake = () => sound.wake();
  root.addEventListener('pointerdown', wake, { capture: true });
  root.addEventListener('keydown', wake, { capture: true });

  // 바깥 앱은 여기서 읽은 판을 본다(계정에서 받은 판을 들였는지). 그래서 처음 저장(아래 save)보다 먼저 부른다.
  host.ready({
    abandonArrival: () => dispatch({ type: 'abandonArrival' }),
    setLang: (l) => setLang(l, 'host'),
    state: () => structuredClone(state),
  });

  if (params.has('qa')) {
    window.__cafe = { get state() { return state; }, view: () => view(state), dispatch, store };
  }

  // 새 판, 고친 판, 앞 저장에서 이은 판은 바로 저장해 둔다. 그대로 이은 판은 다시 쓸 일이 없다.
  if (!cleanRestore) save();
  repaint();
}

boot().catch((err) => {
  console.error('[campus-cafe] 시작 실패', err);
  const root = document.getElementById('app');
  if (root) root.textContent = 'Campus Cafe could not start. Please reload.';
});
