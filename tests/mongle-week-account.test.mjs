// SYNK HANGUL 365 계정 상태표 시험(experiences/mongle-app/week-account.mjs, 계정 잇기 설계 9절 「켜기 전에 할 구조 정리」)
// 상태 넷(손님, 동의 안내 중, 계정, 놓는 중) × 사건 넷(다른 탭 로그아웃, 판 오름, 세대 오름, 세션 끊김)의 열여섯 칸마다 끝 상태를 본다.
//   계정: 상태의 종류와 계정 판 · 올리기: 계정 칸 올리기가 멈췄는지, 몇 번 올렸는지 · 안내: 안내 판과 알림 글 · 화면: 다시 서기와 홈
// 계정 라이브러리와 화면은 대역이다. 기다림은 손으로 푸는 약속으로 붙잡아, 전이 도중에 사건을 넣는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccount } from '../experiences/mongle-app/week-account.mjs';
import { RELOGIN_KEY, signedOutBy, summaryOf } from '../experiences/mongle-app/lib/account.mjs';
import * as C from '../experiences/mongle-app/lib/course.mjs';

const ID = '0b6f3c1e-9d2a-4b7c-8e1f-2a3b4c5d6e7f';
const WHO = { id: ID, revision: 3, learning: true, sync: true, sessionId: 's1', email: 's•••@e•••' };
const memory = () => {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => { map.set(k, String(v)); }, removeItem: (k) => { map.delete(k); } };
};
const held = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };
const tick = async (n = 8) => { for (let i = 0; i < n; i += 1) await new Promise((r) => { setTimeout(r, 0); }); };
// 화면 글은 열쇠 이름 그대로 돌려받는다(알림을 열쇠로 견준다)
const COPY = new Proxy({}, { get: (_, k) => (['moveDay', 'moveTo', 'signedInAs'].includes(k) ? (x) => `${k}:${x}` : k) });
const OUT = { key: C.onKey(ID), newValue: null }; // 다른 탭이 이 계정의 로그인 표시를 지웠다
const AGAIN = { key: RELOGIN_KEY, newValue: '{"at":9}' }; // 같은 로그아웃이 「다시 확인」 표시도 적었다

// 판: 그린 글에서 단추를 뽑아 data- 이름으로 찾고 누른다
function panelOf(html) {
  const buttons = [...html.matchAll(/<button\b([^>]*)>/g)].map((m) => ({ attrs: m[1], disabled: false, onclick: null }));
  return {
    html,
    querySelectorAll: (q) => (q === 'button' ? buttons : []),
    find(q) { const name = /^\[(data-[a-z]+)\]$/.exec(q)?.[1]; return name ? buttons.find((b) => new RegExp(`(^|\\s)${name}(\\s|$|=)`).test(b.attrs)) ?? null : null; },
  };
}

// session: 처음 열 때 이 탭의 세션이 주는 것(guest · offline · consent · sync-off · account). kit: 로그인 주소를 짓는 계정 입구. coach: 계정 코치
// locks: 탭 자물쇠(돌아옴 물음은 자물쇠가 있어야 묻는다). settle: 옮기다 만 책을 마저 넘길 때 읽는 엔진 꼬리(두기가 요지를 견줄 때도 읽는다)
function rig({ session = 'account', kit = null, coach = null, locks = null, settle = null } = {}) {
  let run = 0;
  const log = [], calls = [], panels = [], uploaders = [], gates = {};
  // link: 처음 잇기의 답을 바꿀 때만 준다(없으면 이어진다). move: 책 옮기기의 답
  const reply = { revision: 4, learning: true, sync: true, gen: 0, again: 1, enable: { sync: true }, clear: { ok: true }, link: null, move: { ok: false, why: 'failed' } };
  const hold = async (name) => { if (gates[name]) await gates[name].p; };
  const handle = {
    client: { load: async () => { calls.push('load'); await hold('load'); return { account: { synk_user_id: ID }, learning: { enabled: reply.learning, revision: reply.revision }, capabilities: { learningSync: reply.sync } }; } },
    session: () => ({ access_token: 't' }), drop: () => calls.push('drop'), kit: null, config: null,
  };
  const A = {
    signedOutBy,
    openSession: async () => (['guest', 'offline'].includes(session) ? { mode: session } : { mode: session === 'consent' ? 'consent' : session === 'sync-off' ? 'sync-off' : 'account', who: { ...WHO, learning: session !== 'consent', sync: session !== 'sync-off' }, link: handle }),
    link: async (env, who, h, settle, o = {}) => {
      const name = o.again ? 'link-again' : 'link';
      calls.push(name); await hold(name);
      if (!o.again && reply.link) return reply.link;
      return { ok: true, gen: o.again ? reply.again : reply.gen, doc: { v: 1 }, clearedRevision: 0 };
    },
    uploader: (env, who, h, turn, hooks) => { const u = { who, hooks, kicks: 0, stopped: false, kick() { this.kicks += 1; }, stop() { this.stopped = true; } }; uploaders.push(u); return u; },
    logout: async (env, who, h, up, o) => { calls.push(o.keep ? 'logout-keep' : 'logout'); log.lastLogoutUp = up; await hold('logout'); },
    sessionLost: async () => { calls.push('sessionLost'); await hold('sessionLost'); },
    dropStale: async () => { calls.push('dropStale'); },
    later: async () => { calls.push('later'); },
    enableLearning: async (who) => { calls.push('enableLearning'); await hold('enableLearning'); return { ...who, learning: true, revision: who.revision + 1, ...reply.enable }; },
    readSession: () => null,
    dropSession: () => { calls.push('dropSession'); },
    revoke: async () => { calls.push('revoke'); return false; },
    clearServerApp: async () => { calls.push('clearServerApp'); await hold('clearServerApp'); return reply.clear; },
    // 요약은 라이브러리 그대로 쓴다(정하지 않은 손님 책이 없으면 null이라 묻지 않는다)
    summaryOf,
    withoutGen: ({ gen, ...rest }) => rest,
    moveBook: async () => { calls.push('moveBook'); await hold('moveBook'); return reply.move; },
    clearAccountApp: async () => { calls.push('clearAccountApp'); return { ok: false, why: 'server' }; },
  };
  const host = {
    env: { local: memory(), tab: memory(), locks, now: () => 1, uuid: () => 'u', kit: async () => kit },
    turn: () => 0,
    adopt: () => log.push('adopt'),
    rebuild: (view) => { log.push(`rebuild:${view}`); run += 1; return gates.rebuild ? gates.rebuild.p : Promise.resolve(); },
    reconcile: () => { log.push('reconcile'); return Promise.resolve(); },
    settle: () => settle,
    coach: () => coach,
    coaching: () => null,
    endSet: () => log.push('endSet'),
    home: () => { log.push('home'); run += 1; },
    toast: (m) => log.push(`toast:${m}`),
    t: () => COPY,
    ta: () => COPY,
    go: (u) => log.push(`go:${u}`),
    screen: {
      take: () => { run += 1; return run; }, now: () => run, tone() {}, hud() {},
      paper: (html) => { const p = panelOf(html); panels.push(p); return p; },
      $: (q, p) => p?.find(q) ?? null, esc: String, goButton: (label, attr) => `<button class="go" ${attr}>${label}</button>`, ICON: { x: 'x' },
      until: (make) => new Promise((res) => make(res)), unlock() {},
    },
  };
  const account = createAccount(host, A);
  const r = {
    account, host, log, calls, panels, uploaders, gates, reply,
    run: () => run,
    notice: () => account.mode.kind === 'notice' && account.mode.run === run,
    mark() { r.at = log.length; r.callAt = calls.length; },
    since: () => log.slice(r.at),
    calledSince: () => calls.slice(r.callAt),
    click: async (q) => { const b = panels.at(-1)?.find(q); assert.ok(b?.onclick, `누를 단추 ${q}`); await b.onclick(); },
  };
  return r;
}

// 상태 넷과 사건 넷은 시험이 만드는 칸과 따로 고정해 둔다. 사건을 하나 지우면 칸 수 시험이 먼저 깨진다(계정 떼기 검수 GPT GB2)
const STATES = ['손님', '동의 안내 중', '계정', '놓는 중'];
const REQUIRED = ['다른 탭 로그아웃', '판 오름', '세대 오름', '세션 끊김'];
// 엔진 알림은 계정 코치가 있는 상태(계정, 놓는 중)에서만 받는다. 그때는 받았다고 답해야 하고, 그 밖에서는 받지 않고 받는 쪽을 바로 불러도
// 아무 일이 없어야 한다 — 알림 줄이 끊겼는데 받는 쪽을 바로 불러 시험이 지나가지 않게 한다(계정 떼기 검수 GPT GB1)
const viaEngine = (r, d, direct) => {
  const coached = ['account', 'leaving'].includes(r.account.mode.kind);
  assert.equal(r.account.onEngine(d), coached, `엔진 알림(${d.kind})은 계정과 놓는 중에서만 받는다 — 지금 ${r.account.mode.kind}`);
  if (!coached) direct();
};
const EVENTS = {
  '다른 탭 로그아웃': (r) => r.account.onStorage(OUT),
  // 판 오름은 계정 코치의 계정 알림(올리기의 403도 같은 길)으로 온다
  '판 오름': (r) => viaEngine(r, { kind: 'account' }, () => r.account.onRevision()),
  // 세대 오름은 계정 칸 올리기의 409로 온다(멈춘 올리기의 늦은 답도 같은 길이다)
  '세대 오름': (r) => (r.uploaders.at(-1) ? r.uploaders.at(-1).hooks.onGen() : r.account.onGen()),
  '세션 끊김': (r) => viaEngine(r, { kind: 'auth' }, () => r.account.onLost()),
};

// 그 상태로 세운다. 놓는 중은 로그아웃(또는 저장 끄기, 세션 끊김 정리)을 붙잡아 둔 채로 둔다
async function into(state, { by = 'signOut', ...o } = {}) {
  const r = rig({ session: state === '손님' ? 'guest' : state === '동의 안내 중' ? 'consent' : 'account', ...o });
  if (state !== '손님') await r.account.start();
  await tick();
  if (state === '놓는 중') {
    r.gates.logout = held(); r.gates.sessionLost = held();
    if (by === 'turnOff') { r.reply.learning = false; r.account.onEngine({ kind: 'writes' }); } else if (by === 'lost') r.account.onEngine({ kind: 'auth' }); else r.signing = r.account.signOut();
    await tick();
  }
  const want = { 손님: 'guest', '동의 안내 중': 'notice', 계정: 'account', '놓는 중': 'leaving' }[state];
  assert.equal(r.account.mode.kind, want, `${state}으로 섰다`);
  r.mark();
  return r;
}
const finish = async (r) => { r.gates.logout?.open(); r.gates.sessionLost?.open(); await tick(); };
const LEFT = { signOut: 'toast:signedOut', turnOff: 'toast:turnedOff', lost: 'toast:relogin' };

const TABLE = {
  손님: Object.fromEntries(REQUIRED.map((e) => [e, async (r) => {
    assert.equal(r.account.mode.kind, 'guest');
    assert.deepEqual(r.since(), [], '화면은 그대로');
    assert.deepEqual(r.calledSince(), [], '계정 쪽을 부르지 않는다');
  }])),
  '동의 안내 중': {
    '다른 탭 로그아웃': async (r) => {
      assert.equal(r.account.mode.kind, 'guest', '손님으로');
      assert.deepEqual(r.calledSince(), ['dropStale'], '그 앞의 세션을 지우고 폐기를 부른다');
      assert.deepEqual(r.since(), ['home', 'toast:signedOut'], '안내를 닫고 로그아웃을 알린다');
      assert.equal(r.notice(), false);
    },
    ...Object.fromEntries(['판 오름', '세대 오름', '세션 끊김'].map((e) => [e, async (r) => {
      assert.equal(r.notice(), true, '안내가 그대로 떠 있다');
      assert.deepEqual(r.since(), [], '알림 없음');
      assert.deepEqual(r.calledSince(), [], '계정을 읽거나 잇지 않는다');
    }])),
  },
  계정: {
    '다른 탭 로그아웃': async (r) => {
      assert.equal(r.account.mode.kind, 'guest', '손님으로');
      assert.equal(r.uploaders[0].stopped, true, '계정 칸 올리기를 멈춘다');
      assert.deepEqual(r.calledSince(), ['dropSession', 'drop', 'revoke'], '자기 탭 세션을 지우고 폐기를 부른다');
      assert.deepEqual(r.since(), ['rebuild:0', 'toast:signedOut'], '손님 칸으로 다시 서고 알린다');
    },
    '판 오름': async (r) => {
      assert.equal(r.account.mode.kind, 'account');
      assert.equal(r.account.who().revision, 4, '새 판으로 다시 이었다');
      assert.equal(r.uploaders.length, 2);
      assert.equal(r.uploaders[0].stopped, true, '앞 판의 올리기는 멈춘다');
      assert.equal(r.uploaders[1].kicks, 1, '새 판의 올리기가 바로 올린다');
      assert.deepEqual(r.calledSince(), ['load', 'link'], '계정을 다시 읽고 다시 잇는다');
      assert.deepEqual(r.since(), ['rebuild:0'], '그 칸으로 다시 선다');
    },
    '세대 오름': async (r) => {
      assert.equal(r.account.mode.kind, 'account');
      assert.deepEqual(r.calledSince(), ['link-again'], '서버의 세대와 문서를 다시 받는다');
      assert.deepEqual(r.since(), ['rebuild:1'], '서버 세대의 칸으로 따라잡는다');
      assert.equal(r.uploaders.length, 1);
      assert.equal(r.uploaders[0].kicks, 2, '따라잡은 칸을 바로 올린다');
    },
    '세션 끊김': async (r) => {
      assert.equal(r.account.mode.kind, 'guest', '손님으로');
      assert.equal(r.uploaders[0].stopped, true);
      assert.deepEqual(r.calledSince(), ['sessionLost'], '로그인 표시와 이름 카드, 탭 세션을 지운다');
      assert.deepEqual(r.since(), ['rebuild:0', 'toast:relogin'], '다시 로그인을 알린다');
    },
  },
  '놓는 중': {
    // 알림은 놓던 까닭의 글이다(로그아웃, 저장 꺼짐, 다시 로그인 — 계정 떼기 Fable F4)
    '다른 탭 로그아웃': async (r, by) => {
      assert.equal(r.account.mode.kind, 'guest', '바로 손님으로');
      assert.ok(r.calledSince().includes('revoke'));
      assert.deepEqual(r.since(), ['rebuild:0', LEFT[by]]);
      await finish(r);
      assert.equal(r.account.mode.kind, 'guest');
      assert.deepEqual(r.since(), ['rebuild:0', LEFT[by]], `놓기(${by})는 조용히 끝난다 — 두 번 서거나 두 번 알리지 않는다`);
    },
    ...Object.fromEntries(['판 오름', '세대 오름', '세션 끊김'].map((e) => [e, async (r, by) => {
      assert.equal(r.account.mode.kind, 'leaving', '놓는 중 그대로');
      assert.deepEqual(r.calledSince(), [], '다시 읽지도 다시 잇지도 않는다');
      assert.deepEqual(r.since(), []);
      await finish(r);
      assert.equal(r.account.mode.kind, 'guest', '놓기가 끝나면 손님으로');
      assert.deepEqual(r.since(), ['rebuild:0', LEFT[by]]);
    }])),
  },
};

test('상태표의 열여섯 칸이 모두 시험에 있다', () => {
  assert.equal(STATES.length * REQUIRED.length, 16);
  assert.deepEqual(Object.keys(EVENTS).sort(), [...REQUIRED].sort(), '사건 넷을 모두 일으킬 수 있다');
  assert.deepEqual(Object.keys(TABLE).sort(), [...STATES].sort(), '상태 넷이 모두 표에 있다');
  for (const s of STATES) for (const e of REQUIRED) assert.equal(typeof TABLE[s]?.[e], 'function', `${s} × ${e}`);
});

for (const s of STATES) {
  for (const e of REQUIRED) {
    const ways = s === '놓는 중' ? ['signOut', 'turnOff', 'lost'] : ['signOut'];
    for (const by of ways) {
      test(`상태표: ${s}${s === '놓는 중' ? `(${by})` : ''} × ${e}`, async () => {
        const r = await into(s, { by });
        EVENTS[e](r);
        await tick();
        await TABLE[s][e](r, by);
      });
    }
  }
}

test('계정 × 판 오름: 저장이 꺼졌으면 올리지 않고 진도를 남긴 채 손님으로 간다(D4 「열린 탭에서 꺼지면」)', async () => {
  const r = await into('계정');
  r.reply.learning = false;
  EVENTS['판 오름'](r);
  await tick();
  assert.equal(r.account.mode.kind, 'guest');
  assert.deepEqual(r.calledSince(), ['load', 'logout-keep']);
  assert.equal(r.log.lastLogoutUp, r.uploaders[0], '그 올리기를 놓기에 넘긴다');
  assert.deepEqual(r.since(), ['endSet', 'rebuild:0', 'toast:turnedOff']);
});

test('계정 × 판 오름: 같은 판이면 그대로 둔다', async () => {
  const r = await into('계정');
  r.reply.revision = 3;
  const before = r.account.mode;
  EVENTS['판 오름'](r);
  await tick();
  assert.equal(r.account.mode, before);
  assert.deepEqual(r.calledSince(), ['load']);
  assert.deepEqual(r.since(), []);
});

test('계정 × 세대 오름: 세대가 그대로면 문서만 합치고 대조로 기록을 다시 잇는다', async () => {
  const r = await into('계정');
  r.reply.again = 0;
  const before = r.account.mode;
  EVENTS['세대 오름'](r);
  await tick();
  assert.equal(r.account.mode, before);
  assert.deepEqual(r.since(), ['adopt', 'reconcile']);
  assert.equal(r.uploaders[0].kicks, 2);
});

test('동의 안내 중: 저장하기는 동의를 켠 계정을 새로 받아 그 판으로 잇는다', async () => {
  const r = await into('동의 안내 중');
  await r.click('[data-yes]');
  await tick();
  assert.equal(r.account.mode.kind, 'account');
  assert.equal(r.account.who().revision, 4);
  assert.deepEqual(r.calledSince(), ['enableLearning', 'link']);
  assert.deepEqual(r.since(), ['home', 'rebuild:0']);
});

test('동의 안내 중: 계정 기록 지우기가 세션 끊김을 만나면 다시 로그인을 알리고 손님으로 간다', async () => {
  const r = await into('동의 안내 중');
  r.reply.clear = { ok: false, why: 'auth' };
  await r.click('[data-clear]');
  await r.click('[data-clearyes]');
  await tick();
  assert.equal(r.account.mode.kind, 'guest');
  assert.deepEqual(r.calledSince(), ['clearServerApp', 'sessionLost']);
  assert.deepEqual(r.since(), ['home', 'toast:relogin']);
});

test('동의 안내 중: 「나중에」는 표시를 적고 탭 세션을 지운 뒤 손님으로 이어 간다', async () => {
  const r = await into('동의 안내 중');
  await r.click('[data-later]');
  await tick();
  assert.equal(r.account.mode.kind, 'guest');
  assert.deepEqual(r.calledSince(), ['later']);
  assert.deepEqual(r.since(), ['home', 'toast:later']);
});

test('안내가 다른 화면에 가려진 뒤 다른 탭이 로그아웃하면, 그 화면은 두고 안내의 세션만 정리한다(계정 떼기 검수 GPT GA4)', async () => {
  const r = await into('동의 안내 중');
  r.host.home(); // 다른 탭의 비우기로 다시 서서 홈이 화면을 맡았다
  r.mark();
  assert.equal(r.notice(), false);
  assert.equal(r.account.who(), null, '손님처럼 쓴다');
  assert.equal(r.account.onStorage(OUT), true);
  await tick();
  assert.equal(r.account.mode.kind, 'guest');
  assert.deepEqual(r.calledSince(), ['dropStale'], '그 앞의 세션을 지우고 폐기를 부른다');
  assert.deepEqual(r.since(), [], '홈을 다시 그리거나 알리지 않는다');
});

test('동의 저장하기를 기다리는 사이 다른 화면이 안내를 가리면, 늦은 동의 답으로 잇지도 다시 묻지도 않는다(계정 떼기 검수 GPT GA4)', async () => {
  for (const enable of [{ sync: true }, { sync: false }]) {
    const r = await into('동의 안내 중');
    r.reply.enable = enable;
    r.gates.enableLearning = held();
    const clicking = r.click('[data-yes]');
    await tick();
    r.host.home(); // 다른 탭이 책을 옮겨 다시 서서 홈이 화면을 맡았다
    const drawn = r.panels.length;
    r.gates.enableLearning.open();
    await clicking;
    await tick();
    assert.deepEqual(r.calledSince(), ['enableLearning'], '그 세션으로 잇지 않는다');
    assert.equal(r.panels.length, drawn, '안내를 다시 띄우지 않는다');
    assert.deepEqual(r.since(), ['home'], '가린 화면 그대로');
  }
});

test('동의 안내의 계정 기록 지우기를 기다리는 사이 다른 탭이 로그아웃하면, 닫힌 안내를 다시 그리거나 손님 정리를 다시 하지 않는다(계정 떼기 검수 GPT GA2)', async () => {
  for (const clear of [{ ok: false, why: 'server' }, { ok: true }]) {
    const r = await into('동의 안내 중');
    r.reply.clear = clear;
    r.gates.clearServerApp = held();
    await r.click('[data-clear]');
    const clicking = r.click('[data-clearyes]');
    await tick();
    r.account.onStorage(OUT);
    await tick();
    assert.equal(r.account.mode.kind, 'guest');
    const drawn = r.panels.length, shown = r.since().length;
    r.gates.clearServerApp.open();
    await clicking;
    await tick();
    assert.equal(r.panels.length, drawn, `닫힌 안내를 다시 그리지 않는다(${clear.ok ? '지움' : '못 지움'})`);
    assert.equal(r.since().length, shown, '알림을 더 띄우지 않는다');
    assert.ok(!r.calledSince().includes('later'), '「다시 확인」 표시를 다시 적지 않는다');
  }
});

test('멈춘 올리기의 늦은 알림(인증 오류, 409, 403, 합친 문서)은 새로 이은 계정을 건드리지 않는다(계정 떼기 검수 GPT GA3)', async () => {
  const r = await into('계정');
  EVENTS['판 오름'](r);
  await tick();
  assert.equal(r.uploaders.length, 2);
  assert.equal(r.uploaders[0].stopped, true);
  r.mark();
  const old = r.uploaders[0].hooks;
  old.onAuth(); old.onGen(); old.onOff(); old.onDoc({ v: 9 });
  await tick();
  assert.equal(r.account.mode.kind, 'account');
  assert.equal(r.uploaders[1].stopped, false, '새 올리기는 그대로');
  assert.deepEqual(r.calledSince(), [], '세션을 지우거나 다시 읽거나 다시 잇지 않는다');
  assert.deepEqual(r.since(), [], '화면도 그대로');
  // 지금 올리기의 알림은 받는다
  r.uploaders[1].hooks.onAuth();
  await tick();
  assert.equal(r.account.mode.kind, 'guest');
  assert.deepEqual(r.calledSince(), ['sessionLost']);
});

test('판 오름으로 다시 잇는 사이 새 올리기가 저장 꺼짐을 받으면, 끝난 뒤 계정을 한 번 더 읽어 저장을 끈다(계정 떼기 검수 GPT GA6)', async () => {
  const r = await into('계정');
  r.gates.rebuild = held();
  EVENTS['판 오름'](r);
  await tick();
  assert.equal(r.uploaders.length, 2, '새 판으로 이어 새 올리기가 섰다');
  r.reply.learning = false;
  r.uploaders[1].hooks.onOff(); // 새 올리기가 403을 받았다
  await tick();
  assert.deepEqual(r.calledSince(), ['load', 'link'], '다시 서는 동안에는 겹쳐 읽지 않는다');
  r.gates.rebuild.open();
  await tick();
  assert.equal(r.account.mode.kind, 'guest', '한 번 더 읽어 저장을 끈다');
  assert.deepEqual(r.calledSince(), ['load', 'link', 'load', 'logout-keep']);
  assert.ok(r.since().includes('toast:turnedOff'));
});

test('로그인 주소를 받는 사이 다른 길로 화면이 바뀌면 늦게 받은 주소로 가지 않는다(계정 떼기 검수 GPT GA5)', async () => {
  let gate = held();
  const kit = { loadConfig: async () => ({}), startMongleLogin: async () => { await gate.p; return 'https://id.example/login'; } };
  const r = rig({ session: 'guest', kit });
  const going = r.account.login();
  await tick();
  r.host.home(); // 권유의 「나중에」로 홈이 화면을 맡았다
  gate.open();
  await going;
  assert.ok(!r.log.some((x) => x.startsWith('go:')), '로그인 주소로 가지 않는다');
  assert.ok(!r.log.some((x) => x.startsWith('toast:')), '알리지도 않는다');
  // 화면이 그대로면 간다
  gate = held();
  const s = rig({ session: 'guest', kit });
  const going2 = s.account.login();
  gate.open();
  await going2;
  assert.deepEqual(s.log, ['go:https://id.example/login']);
  // 계정 입구를 못 부르면 알린다
  const n = rig({ session: 'guest' });
  await n.account.login();
  assert.deepEqual(n.log, ['toast:offline']);
});

test('세션은 있는데 계정을 못 읽으면 손님으로 쓰고 한 줄로 알린다(계정 떼기 검수 GPT GA8)', async () => {
  const r = rig({ session: 'offline' });
  await r.account.start();
  assert.equal(r.account.mode.kind, 'guest');
  assert.deepEqual(r.log, ['toast:offline']);
  // 동의를 켠 뒤 계정 문서를 받지 못해도 같다
  const n = await into('동의 안내 중');
  n.reply.link = { ok: false, why: 'offline' };
  await n.click('[data-yes]');
  await tick();
  assert.equal(n.account.mode.kind, 'guest');
  assert.deepEqual(n.calledSince(), ['enableLearning', 'link']);
  assert.deepEqual(n.since(), ['home', 'toast:offline']);
});

test('다른 탭의 로그아웃 알림이 둘(로그인 표시 지움, 「다시 확인」 적기) 와도 한 번만 정리한다', async () => {
  const r = await into('계정');
  r.account.onStorage(OUT);
  r.account.onStorage(AGAIN);
  await tick();
  assert.equal(r.account.mode.kind, 'guest');
  assert.deepEqual(r.calledSince(), ['dropSession', 'drop', 'revoke']);
  assert.deepEqual(r.since(), ['rebuild:0', 'toast:signedOut']);
  const n = await into('동의 안내 중');
  n.account.onStorage(AGAIN);
  n.account.onStorage(OUT);
  await tick();
  assert.deepEqual(n.calledSince(), ['dropStale']);
  assert.deepEqual(n.since(), ['home', 'toast:signedOut']);
});

test('다른 계정의 표시가 지워진 저장소 사건은 받지 않는다', async () => {
  const r = await into('계정');
  assert.equal(r.account.onStorage({ key: C.onKey('7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f'), newValue: null }), false);
  await tick();
  assert.equal(r.account.mode.kind, 'account');
  assert.deepEqual(r.since(), []);
});

/* ── 전이 도중에 온 사건(기다림 뒤에 상태를 다시 본다) ── */

// 아래 셋은 로그아웃을 붙잡아 둔 채(놓는 중) 늦은 답을 푼다. 로그아웃이 다 끝난 뒤에 풀면 손님이라 어차피 물러나므로 막이를 보지 못한다
test('판 오름으로 계정을 다시 읽는 사이 로그아웃하면, 놓는 중에 온 새 판으로 다시 잇지 않는다', async () => {
  const r = await into('계정');
  r.gates.load = held(); r.gates.logout = held();
  EVENTS['판 오름'](r);
  await tick();
  assert.deepEqual(r.calledSince(), ['load']);
  const signing = r.account.signOut();
  await tick();
  assert.equal(r.account.mode.kind, 'leaving');
  r.gates.load.open(); // 놓는 중에 새 판이 왔다
  await tick();
  assert.equal(r.account.mode.kind, 'leaving', '계정으로 돌아가지 않는다');
  assert.deepEqual(r.calledSince(), ['load', 'logout'], '다시 잇지 않는다');
  assert.equal(r.uploaders.length, 1, '새 올리기를 만들지 않는다');
  r.gates.logout.open();
  await signing;
  await tick();
  assert.equal(r.account.mode.kind, 'guest');
  assert.deepEqual(r.since(), ['endSet', 'rebuild:0', 'toast:signedOut']);
});

test('세대를 다시 받는 사이 로그아웃하면, 놓는 중에 온 세대로 다시 서지 않는다', async () => {
  const r = await into('계정');
  r.gates['link-again'] = held(); r.gates.logout = held();
  EVENTS['세대 오름'](r);
  await tick();
  const signing = r.account.signOut();
  await tick();
  r.gates['link-again'].open(); // 놓는 중에 세대가 왔다
  await tick();
  assert.ok(!r.since().includes('rebuild:1'), '그 세대로 다시 서지 않는다');
  assert.equal(r.uploaders[0].kicks, 1, '놓는 계정의 올리기를 다시 부르지 않는다');
  r.gates.logout.open();
  await signing;
  await tick();
  assert.equal(r.account.mode.kind, 'guest');
  assert.deepEqual(r.since(), ['endSet', 'rebuild:0', 'toast:signedOut']);
});

test('다시 이은 계정이 화면을 다시 세우는 사이 로그아웃하면, 다 선 뒤에 올리거나 옮기기를 묻지 않는다', async () => {
  const r = await into('계정');
  r.gates.rebuild = held(); r.gates.logout = held();
  EVENTS['판 오름'](r);
  await tick();
  assert.equal(r.account.who().revision, 4);
  const signing = r.account.signOut();
  await tick();
  assert.equal(r.account.mode.kind, 'leaving');
  r.gates.rebuild.open(); // 놓는 중에 화면이 다 섰다
  await tick();
  assert.equal(r.uploaders[1].kicks, 0, '놓는 계정의 올리기를 부르지 않는다');
  r.gates.logout.open();
  await signing;
  await tick();
  assert.equal(r.account.mode.kind, 'guest');
});

test('동의 안내의 저장하기를 기다리는 사이 다른 탭이 로그아웃하면, 그 세션으로 잇지도 다시 묻지도 않는다', async () => {
  const r = await into('동의 안내 중');
  r.gates.enableLearning = held();
  r.reply.enable = { sync: false };
  const clicking = r.click('[data-yes]');
  await tick();
  r.account.onStorage(OUT);
  await tick();
  assert.equal(r.account.mode.kind, 'guest');
  const drawn = r.panels.length;
  r.gates.enableLearning.open();
  await clicking;
  await tick();
  assert.equal(r.account.mode.kind, 'guest', '손님 그대로');
  assert.equal(r.panels.length, drawn, '꺼짐 안내를 다시 띄우지 않는다');
  assert.ok(!r.calledSince().includes('link'));
});

test('세션 끊김을 정리하는 사이 로그아웃을 눌러도 두 번 놓지 않는다', async () => {
  const r = await into('계정');
  r.gates.sessionLost = held();
  EVENTS['세션 끊김'](r);
  await tick();
  assert.equal(r.account.mode.kind, 'leaving');
  await Promise.race([r.account.signOut(), tick()]);
  assert.ok(!r.calledSince().includes('logout'), '로그아웃을 따로 하지 않는다');
  r.gates.sessionLost.open();
  await tick();
  assert.equal(r.account.mode.kind, 'guest');
  assert.deepEqual(r.since(), ['rebuild:0', 'toast:relogin']);
});

test('설정의 계정 비우기는 계정일 때만 계정 코치로 비우고, 놓는 중에는 부르지 않는다(계정 떼기 검수 GPT GB3)', async () => {
  const COACH = { capabilities: () => ({ appReset: true }) };
  const r = await into('계정', { coach: COACH });
  assert.deepEqual(await r.account.clearApp(), { ok: false, why: 'server' });
  assert.deepEqual(r.calledSince(), ['clearAccountApp']);
  const l = await into('놓는 중', { coach: COACH });
  assert.equal(await l.account.clearApp(), null);
  assert.deepEqual(l.calledSince(), [], '놓는 중에는 비우기를 부르지 않는다');
  await finish(l);
});

test('놓는 중에 이 탭의 걸음 저장이 그 정리의 로그아웃 표지에 막혀도, 알림은 놓던 까닭의 글이다(계정 떼기 Fable F4)', async () => {
  for (const by of ['turnOff', 'lost', 'signOut']) {
    const r = await into('놓는 중', { by });
    r.account.onSignedOut(); // week.mjs의 저장이 'signed-out'으로 막혀 부른다
    await tick();
    assert.equal(r.account.mode.kind, 'guest');
    assert.deepEqual(r.since(), ['rebuild:0', LEFT[by]], `${by}: 그 까닭으로 알린다`);
    await finish(r);
    assert.deepEqual(r.since(), ['rebuild:0', LEFT[by]], '놓기는 조용히 끝난다');
  }
});

/* ── 돌아옴 물음(D5): 옮기기 성공, 옮기는 사이 로그아웃, 요지 바뀜, 이 기기에만 두기(계정 떼기 Fable F3) ── */
const T0 = Date.UTC(2027, 0, 4, 3);
const fakeLocks = () => {
  let tail = Promise.resolve();
  return { request(name, fn) { const run = tail.then(() => fn()); tail = run.catch(() => {}); return run; } };
};
// 정하지 않은 손님 책(Day 1을 마쳤다)이 있는 기기에서, 책 옮기기를 아는 엔진으로 계정이 선다 → 옮길지 묻는다
async function asked() {
  const current = { count: 3, last: 'e9' };
  const books = async () => ({ current });
  const r = rig({ coach: { capabilities: () => ({ appMove: true }), books }, locks: fakeLocks(), settle: { books } });
  const local = r.host.env.local;
  C.save(local, { ...C.finish(C.load(local, 0), 1, T0), book: 'book-0001' }, 0);
  await r.account.start();
  await tick();
  assert.equal(r.account.mode.kind, 'account');
  assert.ok(r.panels.at(-1)?.find('[data-move]'), '옮길지 묻는다');
  r.mark();
  return r;
}

test('돌아옴 물음: 정하지 않은 손님 책이 없거나 엔진이 옮기기를 모르면 묻지 않는다', async () => {
  const r = rig({ coach: { capabilities: () => ({ appMove: true }), books: async () => ({ current: null }) }, locks: fakeLocks() });
  await r.account.start();
  await tick();
  assert.equal(r.panels.length, 0, '빈 기기');
  const n = rig({ coach: { capabilities: () => ({}), books: async () => ({ current: null }) }, locks: fakeLocks() });
  C.save(n.host.env.local, { ...C.finish(C.load(n.host.env.local, 0), 1, T0), book: 'book-0001' }, 0);
  await n.account.start();
  await tick();
  assert.equal(n.panels.length, 0, '옮기기를 모르는 엔진');
});

test('돌아옴 물음: 옮기기가 끝나면 계정 문서로 합치고 홈과 알림을 보인 뒤 계정 칸을 바로 올린다', async () => {
  const r = await asked();
  r.reply.move = { ok: true, moved: true };
  await r.click('[data-move]');
  await tick();
  assert.equal(r.account.mode.kind, 'account');
  assert.deepEqual(r.calledSince(), ['moveBook']);
  assert.deepEqual(r.since(), ['adopt', 'home', 'toast:moved']);
  assert.equal(r.uploaders[0].kicks, 2, '이을 때 한 번, 옮긴 뒤 한 번');
});

test('돌아옴 물음: 옮기는 사이 다른 탭이 로그아웃하면 그 알림으로 손님이 되고, 늦은 옮기기 답은 조용히 물러난다', async () => {
  const r = await asked();
  r.gates.moveBook = held();
  const clicking = r.click('[data-move]');
  await tick();
  r.account.onStorage(OUT);
  await tick();
  r.reply.move = { ok: false, why: 'signed-out' };
  r.gates.moveBook.open();
  await clicking;
  await tick();
  assert.equal(r.account.mode.kind, 'guest');
  assert.deepEqual(r.since(), ['rebuild:0', 'toast:signedOut'], '손님 칸으로 한 번 서고 한 번 알린다(옮기기 쪽 홈이나 알림 없음)');
});

test('돌아옴 물음: 그사이 다른 기기가 비워 세대가 바뀌었으면 그 세대로 다시 선 뒤 다시 요약해 묻는다', async () => {
  const r = await asked();
  const drawn = r.panels.length;
  r.reply.move = { ok: false, why: 'changed', gist: { gen: 1 } };
  await r.click('[data-move]');
  await tick();
  assert.equal(r.account.mode.kind, 'account');
  assert.deepEqual(r.calledSince(), ['moveBook', 'link-again'], '서버의 세대와 문서를 다시 받는다');
  assert.deepEqual(r.since(), ['rebuild:1', 'home', 'toast:changed']);
  assert.equal(r.panels.length, drawn + 2, '누른 판을 막아 다시 그린 뒤 새 물음을 그린다');
  assert.ok(r.panels.at(-1).find('[data-move]'), '다시 묻는다');
});

test('돌아옴 물음: 이 기기에만 두기를 다시 확인하면 책을 두기로 정하고 길로 돌아간다(다시 묻지 않는다)', async () => {
  const r = await asked();
  await r.click('[data-keep]');
  assert.ok(r.panels.at(-1).find('[data-keepyes]'), '한 번 더 확인한다');
  await r.click('[data-keepyes]');
  await tick();
  assert.equal(C.load(r.host.env.local, 0).kept, true, '책을 두기로 정했다');
  assert.equal(r.account.mode.kind, 'account', '로그인은 그대로');
  assert.deepEqual(r.calledSince(), [], '옮기지 않는다');
  assert.deepEqual(r.since(), ['home']);
});

// 답을 기다리는 사이 세대가 올라 화면이 다시 섰으면 늦은 답은 그 화면을 덮지 않는다(계정 떼기 카본 A2)
test('돌아옴 물음: 두기를 정하는 사이 세대가 올라 다시 섰으면, 두기는 남고 늦은 답이 새 화면을 덮지 않는다', async () => {
  const r = await asked();
  await r.click('[data-keep]');
  const lock = held();
  r.host.env.locks.request('다른 탭', () => lock.p); // 다른 탭이 쥔 자물쇠 뒤에서 두기가 기다린다
  const clicking = r.click('[data-keepyes]');
  await tick();
  r.uploaders[0].hooks.onGen();
  await tick();
  assert.deepEqual(r.since(), ['rebuild:1'], '그사이 새 세대로 다시 섰다');
  const drawn = r.panels.length;
  lock.open();
  await clicking;
  await tick();
  assert.equal(C.load(r.host.env.local, 0).kept, true, '두기로 정한 것은 남는다');
  assert.deepEqual(r.since(), ['rebuild:1'], '홈으로 다시 보내거나 알리지 않는다');
  assert.equal(r.panels.length, drawn, '물음을 다시 그리지 않는다');
});

test('돌아옴 물음: 옮기는 사이 세대가 올라 다시 섰으면, 옮긴 진도는 받되 홈으로 보내지 않고 안 된 답은 조용히 물러난다', async () => {
  for (const [move, after] of [[{ ok: true, moved: true }, ['rebuild:1', 'adopt', 'toast:moved']], [{ ok: false, why: 'failed' }, ['rebuild:1']]]) {
    const r = await asked();
    r.gates.moveBook = held();
    const clicking = r.click('[data-move]');
    await tick();
    r.uploaders[0].hooks.onGen();
    await tick();
    const drawn = r.panels.length;
    r.reply.move = move;
    r.gates.moveBook.open();
    await clicking;
    await tick();
    assert.equal(r.account.mode.kind, 'account');
    assert.deepEqual(r.since(), after, move.ok ? '옮긴 진도를 받고 알린다' : '새 화면을 건드리지 않는다');
    assert.equal(r.panels.length, drawn, '물음을 다시 그리지 않는다');
  }
});
