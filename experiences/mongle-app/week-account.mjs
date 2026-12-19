// SYNK HANGUL 365 — SYNK ID로 이어 쓰기: 계정 상태와 계정 화면 (2026-12-19)
//
// week.mjs에서 떼어 왔다(계정 잇기 설계 9절 「켜기 전에 할 구조 정리」, docs/디자인/몽글앱_계정잇기_20261218/README.md, D3 · D4 · D5 · D7).
//   - 계정 상태는 값 하나(mode)다. 바꾸는 곳은 to() 하나이고, 바꿀 때마다 새 값이 선다.
//       손님        { kind: 'guest' }
//       동의 안내 중 { kind: 'notice', who, handle, run } — 동의나 learningSync 꺼짐 안내. 그 안내가 지금 화면(run)일 때만 이 상태로 본다
//       계정        { kind: 'account', who, handle, up } — 진도는 그 계정 칸에, 사건은 계정 코치에 쌓인다. up은 계정 칸 올리기
//       놓는 중      { kind: 'leaving', who, handle, msg } — 로그아웃, 저장 끄기, 세션 끊김의 정리. 손님으로 설 때까지 계정 칸과 계정 코치는 그대로다.
//                   msg는 그 까닭의 알림 글이다(놓기가 다른 길로 먼저 끝나도 그 글로 알린다)
//   - 기다림(await) 뒤에는 상태가 그 값 그대로인지 다시 본다. 그사이 다른 길이 상태를 바꿨으면 그 길을 따르고 이 길은 물러난다.
//     그래서 놓는 중에 늦게 끝난 다시 읽기나 다시 잇기가 계정을 되살리지 않는다.
//   - 사건 넷(다른 탭 로그아웃, 판 오름, 세대 오름, 세션 끊김)을 상태마다 어떻게 받는지는 설계 9절의 상태표다.
//     tests/mongle-week-account.test.mjs가 칸마다 끝 상태(계정, 올리기, 안내, 화면)를 본다.
//   - week.mjs는 다시 서기(rebuild), 홈(home), 판(screen), 알림(toast)과 진도 다리(turn, adopt, settle, coach)만 넘겨준다.
import * as Lib from './lib/account.mjs';
import * as C from './lib/course.mjs';

const COACH_WAIT = 10000; // 엔진이 서기를 기다리는 한도(week.mjs의 COACH_WAIT와 같다)
const pause = (ms) => new Promise((r) => { setTimeout(r, Math.max(0, ms)); });
// 엔진이 이 앱의 책 옮기기를 아는지(D5). 모르면 옮기기를 묻지 않고, 옮기다 만 책을 가릴 엔진 꼬리도 읽지 않는다
export const canMove = (c) => { try { return c?.capabilities?.()?.appMove === true; } catch { return false; } };

// host: { env, turn, adopt, rebuild, reconcile, settle, coach, coaching, endSet, home, toast, t, ta, go, screen }
//   screen: { take, now, tone, hud, paper, $, esc, goButton, ICON, until, unlock } — take는 화면을 맡으며 길 번호를 올리고 그 번호를 준다
// A: 계정 라이브러리(lib/account.mjs). 시험은 같은 꼴의 대역을 준다
export function createAccount(host, A = Lib) {
  const { env } = host;
  const S = host.screen;
  const ta = () => host.ta();
  const guest = () => ({ kind: 'guest' });
  let mode = guest();
  const to = (next) => { mode = next; return next; };
  const holds = (m) => m.kind === 'account' || m.kind === 'leaving';
  const who = () => (holds(mode) ? mode.who : null);
  const handle = () => (holds(mode) ? mode.handle : null);
  const noticeNow = () => mode.kind === 'notice' && mode.run === S.now();

  /* ── 들어가기 ── */
  // SYNK ID 로그인으로 간다(D2). 이 기기에 「다시 확인」 표시가 있으면 계정 화면이 다시 로그인 길로 보낸다(D3)
  // 로그인 주소를 받는 사이 다른 길(권유의 「나중에」, 첫 화면의 손님 시작, 설정 닫기)로 화면이 바뀌었으면 늦게 받은 주소로 가지 않는다(GPT 화면 GA5)
  async function login() {
    const at = S.now();
    let url = null;
    try {
      const kit = await env.kit();
      const config = kit ? await kit.loadConfig().catch(() => null) : null;
      if (config) url = await kit.startMongleLogin({ config, storage: env.tab, local: env.local });
    } catch (e) { console.warn(e); }
    if (S.now() !== at) return;
    if (url) host.go(url); else host.toast(ta().offline);
  }
  // 이 탭에 세션이 있으면 계정을 읽어 어디로 열지 정한다(D3 · D4). 세션이 없거나 계정을 못 읽으면 손님으로 쓰고 다음에 열 때 다시 본다
  let starting = null;
  function start() {
    if (starting) return starting;
    starting = (async () => {
      const r = await A.openSession(env);
      if (r.mode === 'lost') host.toast(ta().relogin);
      // 세션은 있는데 계정을 못 읽었다 — 손님으로 쓰고 다음에 열 때 다시 보되, 계정에 이어지지 않았다는 것을 한 줄로 알린다(GPT 화면 GA8)
      else if (r.mode === 'offline') host.toast(ta().offline);
      else if (r.mode === 'consent') note(r.who, r.link, 'consent');
      else if (r.mode === 'sync-off') note(r.who, r.link, 'off');
      else if (r.mode === 'account') await enter(r.who, r.link);
    })().catch((e) => console.warn(e)).finally(() => { starting = null; });
    return starting;
  }
  // 로그인을 이어 둔다(D3 · D6 「열 때의 차례」) — 서버의 세대와 문서를 먼저 읽어 그 계정 칸을 맞춘 뒤 그 칸과 계정 코치로 다시 서고, 계정 칸을 올린다.
  // 받기가 안 되면 잇지 않고 손님처럼 쓴다. 읽는 사이 다른 길이 상태를 바꿨으면(로그아웃, 다른 탭의 로그아웃, 더 새로 이은 계정) 그 길을 따른다
  async function enter(w, h) {
    const from = mode;
    const r = await A.link(env, w, h, host.settle());
    if (mode !== from) return;
    if (!r.ok) {
      // 이미 계정으로 선 탭이 판이 올라 다시 잇다 실패하면 계정 모드를 정리한다. 끊긴 것이면 지금 업로더를 그대로 두어 다음 올리기가 다시
      // 읽게 한다(카본 화면 B3)
      if (holds(mode)) {
        if (r.why === 'auth') await lost(); else if (r.why === 'signed-out') drop(); else if (r.why === 'off') await turnOff();
        return;
      }
      if (r.why === 'auth') { await A.sessionLost(env, w.id, h); host.toast(ta().relogin); } else if (r.why === 'off') note(w, h, 'off');
      // 계정을 읽는 사이 다른 탭이 로그아웃했다. 이 세션은 그 앞의 것이라 지우고 폐기를 부르며 손님으로 이어 간다(GPT 화면 GA3)
      else if (r.why === 'signed-out') await A.dropStale(env, w, h);
      // 계정 문서를 받지 못했다 — 손님으로 쓰고 다음에 열 때 다시 본다(GPT 화면 GA8)
      else host.toast(ta().offline);
      return;
    }
    if (mode.kind === 'account') mode.up.stop();
    const m = { kind: 'account', who: { ...w, cleared: r.clearedRevision }, handle: h, up: null };
    // 올리기의 알림은 그 올리기를 만든 이 계정 상태가 지금일 때만 받는다. 멈춘 올리기의 늦은 답(인증 오류, 409, 403, 합친 문서)이 새로 이은
    // 계정이나 놓는 중을 건드리지 않는다(GPT 화면 GA3)
    const mine = (f) => (...a) => { if (mode === m) f(...a); };
    m.up = A.uploader(env, w, h, host.turn, { onGen: () => setTimeout(mine(onGen), 0), onOff: () => setTimeout(mine(onRevision), 0), onAuth: () => setTimeout(mine(onLost), 0), onDoc: mine(serverDoc) });
    to(m);
    await host.rebuild(r.gen);
    if (mode !== m) return;
    m.up.kick({ now: true });
    await offerMove();
  }
  // 올리다 서버 문서와 합쳤다(D6) — 이 탭이 그 뒤로 바꾼 것은 두고 합친 문서를 새 바탕으로 삼는다
  function serverDoc(doc) {
    const w = who();
    if (!w || C.readFloor(env.local, w.id) !== host.turn()) return;
    host.adopt(doc);
  }

  /* ── 돌아옴 물음(D5) ── */
  // 정하지 않은 손님 책이 있으면 요약을 보이고 묻는다. 자물쇠가 없거나 엔진이 이 개정을 모르면 묻지 않고 다음에 본다. 놓는 중에는 묻지 않는다
  async function offerMove() {
    const c = host.coach();
    if (mode.kind !== 'account' || !env.locks || !c || !canMove(c)) return false;
    const m = mode;
    const turn = C.readFloor(env.local), doc = C.load(env.local, turn);
    if (!C.undecided(doc)) return false;
    let read = null;
    try { read = await c.books(); } catch (e) { console.warn(e); return false; }
    const sum = mode === m && c === host.coach() ? A.summaryOf(doc, read?.current, m.who, host.turn()) : null;
    if (!sum) return false;
    askMove(sum, turn);
    return true;
  }
  // 이 기기의 손님 기록을 요약하고 옮길 계정을 가린 이메일로 함께 보인다. 답은 책 전체에 대한 둘이다(옮기기, 이 기기에만 두기)
  function askMove(sum, turn) {
    const run = S.take(), m = mode;
    // 답을 기다리는 사이 계정이 바뀌었거나 다른 길이 화면을 맡았으면(세대가 올라 다시 섰다) 늦은 답이 그 화면을 덮지 않는다(계정 떼기 카본 A2)
    const here = () => mode === m && S.now() === run;
    S.tone(true);
    S.hud(`<button class="ic" data-x aria-label="${S.esc(host.t().close)}">${S.ICON.x}</button>`);
    let keeping = false, busy = false;
    const draw = () => {
      const T = ta(), esc = S.esc;
      const facts = [sum.day >= 1 ? T.moveDay(sum.day) : T.moveStarted, sum.name ? T.moveName : null].filter(Boolean);
      const p = S.paper(`<p class="say" style="font-size:30px">${esc(T.moveAsk)}</p><p class="body" style="margin-top:16px;font-weight:700">${esc(facts.join(', '))}</p>${sum.email ? `<p class="body soft" style="margin-top:8px">${esc(T.moveTo(sum.email))}</p>` : ''}<div class="push"></div>${keeping
        ? `<p class="body" style="margin-bottom:12px">${esc(T.keepAsk)}</p><div class="two"><button class="go ghost" data-back>${esc(T.back)}</button><button class="go" data-keepyes>${esc(T.keepYes)}</button></div>`
        : `<div class="two"><button class="go ghost" data-keep>${esc(T.keep)}</button><button class="go" data-move>${esc(T.move)}</button></div>`}`);
      if (busy) p.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      const x = S.$('#hud [data-x]'); if (x) x.disabled = busy;
      const on = (q, f) => { const b = S.$(q, p); if (b) b.onclick = f; };
      on('[data-keep]', () => { keeping = true; draw(); });
      on('[data-back]', () => { keeping = false; draw(); });
      // 다시 요약해 묻는다(요지가 바뀌었다). 이미 정해진 책이면 묻지 않고 길로 돌아간다. 옮기기가 받은 서버 세대가 이 탭의 세대와 다르면(다른
      // 기기가 비웠다) 그 세대로 먼저 다시 선 뒤 묻는다 — 그러지 않으면 같은 옛 세대로 요약해 「다시 보여 드려요」만 되풀이된다(Fable 화면 F3)
      const again = async (gist) => {
        if (Number.isSafeInteger(gist?.gen) && gist.gen !== host.turn()) {
          const m = mode;
          await onGen(); await Promise.race([Promise.resolve(host.coaching()).catch(() => null), pause(COACH_WAIT)]); // 엔진이 서기를 10초까지 기다린다
          if (mode !== m) return;
        }
        host.home(); if (await offerMove()) host.toast(ta().changed);
      };
      on('[data-move]', async () => {
        if (busy || !here()) return;
        busy = true; draw();
        const c = host.coach();
        let r;
        try { r = await A.moveBook(env, m.who, m.handle, turn, sum.gist, { guest: null, account: c && canMove(c) ? c : null }, host.settle()); } catch (e) { console.warn(e); r = { ok: false, why: 'failed' }; }
        busy = false;
        if (mode !== m) return;
        if (r.ok) {
          // 옮긴 책은 화면이 넘어갔어도 이 계정의 진도로 받는다. 홈으로 가는 것은 아직 이 물음에 있을 때뿐이다
          host.adopt(C.load(env.local, host.turn(), m.who.id));
          if (here()) host.home();
          host.toast(r.moved ? ta().moved : ta().moving);
          m.up.kick({ now: true });
          return;
        }
        if (!here()) return;
        if (r.why === 'changed') { await again(r.gist); return; }
        // 다른 탭이 로그아웃했다. 이 탭도 그 알림으로 손님으로 돌아가니 물음만 닫는다(GPT 화면 GA4)
        if (r.why === 'signed-out') { host.home(); return; }
        draw();
        host.toast(r.why === 'offline' ? ta().offline : r.why === 'moving' ? ta().movingElsewhere : ta().moveFail);
      });
      on('[data-keepyes]', async () => {
        if (busy || !here()) return;
        busy = true; draw();
        let r;
        try { r = await C.keepBook({ storage: env.local, locks: env.locks }, turn, A.withoutGen(sum.gist), host.settle()); } catch (e) { console.warn(e); r = { ok: false, why: 'moving' }; }
        busy = false;
        if (!here()) return;
        if (r.ok || r.why === 'empty' || r.why === 'unsupported') { host.home(); return; }
        if (r.why === 'changed') { await again(); return; }
        draw();
        host.toast(ta().movingElsewhere);
      });
    };
    draw();
  }

  /* ── 학습 기록 저장이 꺼진 계정(D4) ── */
  // 「저장하기」는 동의를 켜고 잇는다. 「나중에」와 learningSync가 꺼진 계정은 로그인을 이어 두지 않고 손님으로 이어 간다.
  // 두 안내 아래의 작은 줄은 켜져 있던 동안 이 계정에 올라간 이 앱 기록을 지운다(손님 책은 지우지 않는다)
  function note(w, h, kind) {
    const run = S.take();
    S.tone(true);
    S.hud('');
    // 이 안내가 떠 있는 동안 다른 탭이 로그아웃하면 이 세션도 그 앞의 것이라 함께 정리한다(onSignedOut, GPT 화면 GB4)
    const m = to({ kind: 'notice', who: w, handle: h, run });
    let busy = false, sure = false;
    const draw = () => {
      const T = ta(), t = host.t(), esc = S.esc;
      const head = kind === 'consent' ? `<p class="say" style="font-size:30px">${esc(T.consent)}</p><p class="body" style="margin-top:14px">${esc(T.consentBody)}</p>` : `<p class="say" style="font-size:28px">${esc(T.syncOff)}</p>`;
      const act = kind === 'consent' ? `<div class="two"><button class="go ghost" data-later>${esc(T.notNow)}</button><button class="go" data-yes>${esc(T.consentYes)}</button></div>` : S.goButton(esc(T.ok), 'data-later');
      // 계정에 남은 이 앱 기록 지우기는 어느 계정의 무엇을 지우는지 보이고 한 번 더 묻는다. 설정의 계정 비우기와 같은 글과 단추다(GPT 화면 GB6)
      const clear = sure
        ? `${w.email ? `<p class="body soft" style="margin-bottom:8px">${esc(T.signedInAs(w.email))}</p>` : ''}<p class="body${busy ? ' soft' : ''}" style="margin-bottom:12px"${busy ? ' role="status"' : ''}>${esc(busy ? t.wipeWorking : T.wipeAccountAsk)}</p><div class="two"><button class="go ghost" data-clearno>${esc(t.no)}</button><button class="go" data-clearyes>${esc(t.yes)}</button></div>`
        : `${act}<button class="txt" data-clear style="margin-top:6px;font-size:14px;font-weight:600">${esc(T.clearServer)}</button>`;
      const p = S.paper(`${head}<div class="push"></div>${clear}`);
      if (busy) p.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      const on = (q, f) => { const b = S.$(q, p); if (b) b.onclick = f; };
      const asGuest = async (msg) => { if (mode === m) to(guest()); try { await A.later(env, w, h, host.settle()); } catch (e) { console.warn(e); } host.home(); if (msg) host.toast(msg); };
      on('[data-later]', async () => { if (busy) return; busy = true; draw(); await asGuest(kind === 'consent' ? ta().later : null); });
      on('[data-yes]', async () => {
        if (busy) return;
        busy = true; draw();
        const next = await A.enableLearning(w, h);
        busy = false;
        // 기다리는 사이 다른 탭의 로그아웃으로 이 안내를 닫았거나 다른 화면이 안내를 가렸으면(다른 탭이 책을 옮겨 다시 섰다) 그 세션으로 잇지도
        // 다시 묻지도 않는다. 켠 동의는 서버에 남아 다음에 열 때 계정으로 잇는다(GPT 화면 GA4)
        if (mode !== m || m.run !== S.now()) return;
        if (!next) { draw(); host.toast(ta().offline); return; }
        if (!next.sync) { note(next, h, 'off'); return; }
        to(guest());
        host.home();
        await enter(next, h);
      });
      on('[data-clear]', () => { if (busy) return; sure = true; draw(); });
      on('[data-clearno]', () => { if (busy) return; sure = false; draw(); });
      on('[data-clearyes]', async () => {
        if (busy) return;
        busy = true; draw();
        const r = await A.clearServerApp(env, w, h, who() ? null : host.coach(), host.settle());
        busy = false;
        // 기다리는 사이 안내를 닫았거나 가렸으면 닫힌 안내를 다시 그리지도, 그 세션으로 손님 정리를 다시 하지도 않는다(GPT 화면 GA2)
        if (mode !== m || m.run !== S.now()) return;
        if (r.ok) { await asGuest(ta().clearServerDone); return; }
        if (r.why === 'auth') { if (mode === m) to(guest()); await A.sessionLost(env, w.id, h); host.home(); host.toast(ta().relogin); return; }
        draw();
        host.toast(ta().clearServerFail);
      });
    };
    draw();
  }

  /* ── 놓기: 로그아웃, 저장 끄기, 세션 끊김, 다른 탭의 로그아웃 ── */
  // 계정 코치와 계정 칸을 놓고 손님 칸과 손님 코치로 다시 선다
  function backToGuest(msg) {
    host.rebuild(C.readFloor(env.local));
    if (msg) host.toast(msg);
  }
  // 놓는 중으로 바꾸고 일을 마친 뒤 손님으로 선다. 그사이 다른 길(다른 탭의 로그아웃)이 먼저 손님으로 세웠으면 조용히 끝난다
  async function release(work, msg) {
    const { who: w, handle: h } = mode;
    const m = to({ kind: 'leaving', who: w, handle: h, msg });
    try { await work(w, h); } catch (e) { console.warn(e); }
    if (mode !== m) return;
    to(guest());
    backToGuest(msg);
  }
  // 로그아웃(D3) — 1 표지, 2 올려 보기, 3 탭 세션 지우기와 폐기, 4 서버가 받은 만큼만 진도 지우기, 5 이은 기기 표지 지우기 뒤 손님으로 돌아간다
  function signOut() {
    if (mode.kind !== 'account') return Promise.resolve();
    const up = mode.up;
    host.endSet();
    return release((w, h) => A.logout(env, w, h, up, { settle: host.settle() }), ta().signedOut);
  }
  // 열린 탭에서 이 계정의 학습 기록 저장이 꺼졌다(D4) — 계정 코치를 닫고 로그아웃의 1, 3, 4, 5를 밟는다(올리지 않고 진도는 남긴다)
  function turnOff() {
    if (mode.kind !== 'account') return Promise.resolve();
    const up = mode.up;
    host.endSet();
    return release((w, h) => A.logout(env, w, h, up, { settle: host.settle(), keep: true }), ta().turnedOff);
  }
  // 이 탭의 세션이 끊겼다(D3, 5-A7) — 그 계정의 로그인 표시와 이름 카드를 지우고 탭 세션을 지운 뒤 손님으로 돌아가 다시 로그인을 알린다
  function lost() {
    if (mode.kind !== 'account') return Promise.resolve();
    mode.up.stop();
    return release((w, h) => A.sessionLost(env, w.id, h), ta().relogin);
  }
  // 다른 탭이 로그아웃했거나 이 탭의 저장이 그 로그아웃에 막혔다(D3) — 같은 탭 정리(계정 코치 닫기, 메모리 버리기, 자기 탭 세션 지우기와 폐기
  // 부르기) 뒤 손님으로 돌아간다. 놓는 중이었으면 그 일은 조용히 끝나고, 알림은 놓던 까닭의 글로 한다 — 저장 끄기 정리가 먼저 적은 로그아웃
  // 표지에 이 탭의 걸음 저장이 막혀 여기로 와도 「로그아웃했어요」로 까닭을 바꿔 알리지 않는다(Fable 화면 F4)
  function drop() {
    if (!holds(mode)) return;
    const { who: w, handle: h } = mode;
    const msg = mode.kind === 'leaving' && mode.msg ? mode.msg : ta().signedOut;
    if (mode.kind === 'account') mode.up.stop();
    to(guest());
    const session = h?.session?.() ?? A.readSession(env.tab);
    A.dropSession(env.tab); h?.drop?.();
    A.revoke(h?.kit, h?.config, session, w.sessionId); // 기다리지 않는다
    backToGuest(msg);
  }

  /* ── 사건 넷(설계 9절 상태표) ── */
  // 다른 탭 로그아웃 — 계정과 놓는 중은 손님으로, 동의 안내 중은 이 세션도 그 앞의 것이라 지우고 폐기를 부르며 안내를 닫는다. 안내가 다른
  // 화면에 가려졌으면(다른 탭이 책을 옮겨 다시 섰다) 그 화면은 두고 세션만 정리한다(GPT 화면 GA4)
  function onSignedOut() {
    if (holds(mode)) { drop(); return; }
    if (mode.kind !== 'notice') return;
    const n = mode, shown = noticeNow();
    to(guest());
    A.dropStale(env, n.who, n.handle).catch((err) => console.warn(err));
    if (shown) { host.home(); host.toast(ta().signedOut); }
  }
  // 한 번에 하나만 돌리되, 도는 사이 새 알림이 오면 끝난 뒤 한 번 더 돈다. 다시 이은 새 올리기가 그사이 받은 403이나 409를 잃지 않는다(GPT 화면 GA6)
  const single = (work) => {
    let running = null, again = false;
    return () => {
      if (mode.kind !== 'account') return running;
      if (running) { again = true; return running; }
      running = (async () => { do { again = false; await work(); } while (again && mode.kind === 'account'); })()
        .catch((e) => console.warn(e)).finally(() => { running = null; });
      return running;
    };
  };
  // 판 오름(엔진의 계정 알림, 올리기의 403) — 계정을 다시 읽어 저장이 꺼졌으면 손님으로 이어 가고, 판만 올랐으면 새 판으로 다시 잇는다.
  // 같은 판에서 켜져 있으면 그대로 둔다(엔진이 다시 올려 본다)
  const onRevision = single(async () => {
    const m = mode;
    let data;
    try { data = await m.handle.client.load(); } catch (e) { if (mode === m && (e?.code === 'AUTH_REQUIRED' || e?.status === 401)) await lost(); return; }
    if (mode !== m) return;
    if (data?.account?.synk_user_id !== m.who.id) { drop(); return; }
    if (data.learning?.enabled !== true || data.capabilities?.learningSync !== true) { await turnOff(); return; }
    const revision = Number.isSafeInteger(data.learning?.revision) ? data.learning.revision : m.who.revision;
    if (revision === m.who.revision) return;
    const { cleared, ...rest } = m.who;
    await enter({ ...rest, revision }, m.handle); // 올리기는 다시 이은 뒤에 enter가 바꾼다
  });
  // 세대 오름(다른 기기의 비우기, 앱 문서의 409 APP_GEN, 엔진의 비운 알림 — D7 「다른 기기」) — 서버의 세대와 문서를 다시 받아 따라잡고 그 칸으로
  // 다시 선다. 세대가 그대로면 대조로 기록을 다시 잇는다
  const onGen = single(async () => {
    const m = mode;
    const r = await A.link(env, m.who, m.handle, host.settle(), { again: true });
    if (mode !== m) return;
    if (!r.ok) {
      if (r.why === 'auth') await lost(); else if (r.why === 'signed-out') drop(); else if (r.why === 'off') await onRevision();
      return;
    }
    if (r.gen !== host.turn()) host.rebuild(r.gen); else { host.adopt(r.doc); host.reconcile(); }
    m.up.kick({ now: true });
  });
  // 세션 끊김 — 계정이면 놓고 다시 로그인을 알린다. 놓는 중이면 그 일이 끝나며 손님으로 선다
  const onLost = () => lost();

  // 다른 탭의 저장소 사건 — 그 계정의 로그인 표시가 지워졌거나 「다시 확인」 표시가 적혔으면 다른 탭 로그아웃으로 받는다. 받았으면 true
  function onStorage(e) {
    if (!holds(mode) && mode.kind !== 'notice') return false;
    if (!A.signedOutBy(e, mode.who.id)) return false;
    onSignedOut();
    return true;
  }
  // 계정 코치의 알림 — 세션이 끊겼으면 손님으로 돌아가고(D3), 판이나 쓰기 허용이 바뀌었으면 계정을 다시 읽는다(D4 「열린 탭에서 꺼지면」). 받았으면 true
  function onEngine(d) {
    if (!holds(mode)) return false;
    if (d?.kind === 'auth') { setTimeout(onLost, 0); return true; }
    if (['account', 'writes', 'switch', 'other'].includes(d?.kind)) { setTimeout(onRevision, 0); return true; }
    return false;
  }

  /* ── 설정의 계정 비우기(D7) ── */
  // 계정 코치로 서버부터 비우고 이 기기의 그 계정 몫을 지운다. → A.clearAccountApp의 결과 또는 null(그사이 계정 상태가 바뀌었다)
  async function clearApp() {
    if (mode.kind !== 'account') return null;
    const m = mode;
    host.endSet();
    if (!host.coach()) await Promise.race([host.coaching() ?? Promise.resolve(), pause(COACH_WAIT)]);
    let r = { ok: false, why: 'server' };
    const c = host.coach();
    if (mode === m && c?.capabilities?.()?.appReset === true) { try { r = await A.clearAccountApp(env, m.who, c, { settle: host.settle() }); } catch (e) { console.warn(e); } }
    return mode === m ? r : null;
  }

  /* ── 계정 권유 한 장(D4) ── */
  // 「SYNK ID로 저장하기」는 로그인으로 가고, 「나중에」는 길로 돌아간다
  function invite() {
    return S.until((done) => {
      S.tone(true);
      S.hud('');
      const T = ta(), esc = S.esc;
      const p = S.paper(`<p class="say" style="font-size:30px">${esc(T.invite)}</p><p class="body" style="margin-top:14px">${esc(T.inviteBody)}</p><div class="push"></div>${S.goButton(esc(T.save), 'data-login')}<button class="txt" data-later style="margin-top:6px">${esc(T.notNow)}</button>`);
      S.$('[data-login]', p).onclick = () => { S.unlock(); login(); };
      S.$('[data-later]', p).onclick = () => done();
    });
  }

  return {
    get mode() { return mode; },
    who,
    handle,
    kick: (o) => { if (mode.kind === 'account') mode.up.kick(o); },
    start,
    login,
    signOut,
    invite,
    clearApp,
    onStorage,
    onEngine,
    onSignedOut,
    onRevision,
    onGen,
    onLost,
  };
}
