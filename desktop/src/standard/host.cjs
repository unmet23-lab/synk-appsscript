'use strict';
/* 솔리오 표준을 앱에 꽂는 자리. 등록부가 준 ctx와 본체가 넘긴 바깥 것(main.cjs의 std-host)으로 카드를 짓고 한 길을 세운다.
   여기에는 판단이 없다. 인터넷, 강도와 시각, 여는 단계, 기록, 화면 알림을 이어 줄 뿐이다 */
const path = require('node:path');
const {createStandard} = require('./solio-standard.cjs'), {createTrail} = require('./solio-trail.cjs');
const {createChecker} = require('../site-check.cjs'), writeGuard = require('../write-guard.cjs');
const loadCards = require('../cards/index.cjs'), {levelOf, clockOf} = require('../cards/bot-hours.cjs');

const HOURS = 'bot-hours', MIN = 6e4;
/* 정말 인터넷이 되는지는 이 둘에 물어 본다. 하나라도 답하면 된다. 우리 주소만 보면 그것이 멈춘 날 모두가 끊겼다고 말하게 된다 */
const SURE = Object.freeze(['https://synk.im/', 'https://www.naver.com/']);

/* probe, cards, now와 세 시간은 시험이 바꿔 끼운다 */
function create(ctx, {probe = createChecker(), cards = loadCards, now = Date.now, gatherMs = 200, afterMs = 1500, settleMs} = {}) {
  const {userData} = ctx, out = ctx.needs['std-host'], env = out.env(), trail = createTrail({dir: path.join(userData, 'SolioTrail')});
  const log = l => trail.log({at: now(), app: env.version, ...l});
  /* 동기 함수도 등록부가 준 것으로. realpathSync만 회원 파일 부품이 고르게 둔다(Windows에서는 native가 말하는 자리라야 맞다).
     앱을 끄는 길에는 등록부가 ctx를 먼저 거두어 그것으로는 쓰지 못한다. 그때만 쓰기 확인으로 바로 적는다. 적지 못해 외워 둔 것이 거기서 사라지지 않게 한다 */
  let ending = false;
  const io = new Proxy(ctx.fsp, {get: (fsp, name) => (ending ? writeGuard.fsp : fsp)[name] ?? (name === 'realpathSync' ? undefined : (ending ? writeGuard.fs : ctx.fs)[name])});

  /* 화면 알림. 바뀐 이름을 계정마다 모아 한 번에 보낸다. 타이머는 그 일을 시작한 계정의 맥락 안에서 돌아야 등록부가 받아 준다 */
  const waiting = new Map();
  function onChanged(id) {
    const key = writeGuard.current()?.key;
    if (!key?.member) return;
    const at = key.generation + ':' + key.member, all = id === HOURS ? [id, ...std.cards().filter(c => c.prepare).map(c => c.id)] : [id]; // 쉬게 하시거나 강도를 바꾸시면 기능마다 다음에 볼 때도 달라진다
    if (waiting.has(at)) { for (const x of all) waiting.get(at).add(x); return; }
    waiting.set(at, new Set(all));
    setTimeout(() => { const ids = [...waiting.get(at)]; waiting.delete(at); ctx.notify('changed', {ids}); }, gatherMs).unref();
  }

  /* 싸게 볼 때는 PC가 이어져 있는지만, sure면 정말 답이 오는지. 같은 때의 물음은 함께 받고 외우지는 않는다 */
  let asking = null;
  const answers = () => (asking ??= new Promise(yes => {
    const c = new AbortController();
    void Promise.all(SURE.map(url => probe(url, c.signal).then(v => { if (v.http !== null) { yes(true); c.abort(); } }))).then(() => yes(false), () => yes(false));
  }).finally(() => { asking = null; }));
  const online = async (sure = false) => out.online() && (!sure || answers());

  /* 여는 단계. 운영 계정 명단은 1분 외운다 */
  let known = {member: null, at: 0, list: ['public']};
  async function stages() {
    const {member} = ctx.liveKey();
    if (known.member !== member || Math.abs(now() - known.at) >= MIN) known = {member, at: now(), list: member && out.owner(member) ? ['public', 'owner', ...(env.packaged ? [] : ['dev'])] : ['public']};
    return known.list;
  }

  /* 봇이 일하는 때. 두 벌이 모두 깨졌으면 비우고 새로 시작한다. 화면이 줄이 없는 것을 보고 쓰시던 값을 다시 넘겨 적는다 */
  const hours = () => std.peek(HOURS).catch(async error => { if (error.why !== 'BROKEN') throw error; await std.answer(HOURS, 'restart'); return std.peek(HOURS); });

  const std = createStandard({
    cards: cards({probe, open: out.open}, (id, error) => log({id, step: '카드', ok: false, why: 'OURS', raw: error?.code ?? error?.name})),
    userData, io, env, now, settleMs, app: env.version, log, onChanged, online, stages,
    /* 토큰을 새로 받는 몇 초 동안에도 회원은 그대로다. 그래서 로그인 상태가 아니라 회원과 세대로 본다 */
    getAuthState: () => { const {member, generation} = ctx.liveKey(); return {signedIn: !!member, account: member ? {synk_user_id: member} : null, sessionGeneration: generation}; },
    level: async bot => levelOf(await hours(), bot), clock: async bot => clockOf(await hours(), bot),
  });

  /* 적으시거나 되돌리신 뒤 잠깐 있다가 그것을 따라 다시 본다. 다른 건이 나갔는지 몰라 서 있어도(UNSURE) 이번에 적으신 것은 적혔다 */
  let later = null;
  const drop = () => { clearTimeout(later); later = null; }; // 앞 회원이 적으신 것을 잇는 점검은 다음 회원에게 가지 않는다. 계정이 바뀔 때 등록부는 늘 wiped부터 부른다
  const after = f => { if (f.ok || f.why?.key === 'UNSURE') { drop(); later = setTimeout(() => out.round('edit'), afterMs); later.unref(); } return f; };
  return {
    ...std,
    edit: async (...args) => after(await std.edit(...args)), undo: async (...args) => after(await std.undo(...args)),
    wiped() { drop(); std.wiped(); },
    async quit() { drop(); ending = true; const last = std.quit(); await std.idle(); await last; await trail.flush(); },
  };
}

module.exports = {create, SURE};
