'use strict';
/* 카드: 내 사이트(점검 솔리오). 적어 두신 주소가 손님께도 잘 열리는지, 보안 인증서가 언제 끝나는지 본다.
   어떻게 여는지는 ../site-check.cjs가 하고, 여기서는 본 것을 어떻게 알릴지만 정한다 */
const crypto = require('node:crypto');
const {checkUrl, typedUrl, cleanLabel, labelHasSecret, hostOf, readable, LIMITS, SAFE_ID} = require('../site-check.cjs');
const {why, josa} = require('../standard/solio-why.cjs');

const AT_ONCE = 4, DAY = 864e5;
const ASK = '맡기신 곳이 있으면 이 화면을 그대로 보여 주세요.', CERT = '손님 화면에는 위험하다는 경고가 뜹니다. 호스팅 회사의 관리 화면에서 보안 인증서를 확인해 주세요.';
/* 열리지 않는 까닭마다 온전한 한 문장 */
const DOWN = Object.freeze({
  DNS: '주소를 찾을 수 없습니다. 도메인 기간이 끝났거나 연결 설정이 바뀌었을 수 있으니, 도메인을 사신 곳에서 확인해 주세요.',
  REFUSED: `서버가 접속을 받지 않습니다. 서버가 꺼져 있을 수 있습니다. ${ASK}`,
  HTTP_STATUS: `서버가 오류로 답합니다. ${ASK}`,
  TOO_MANY_REDIRECTS: `주소가 자꾸 다른 곳으로 넘어가기만 하고 열리지 않습니다. ${ASK}`,
  NO_ANSWER: `여러 번 물어도 답이 없습니다. 서버가 멈췄거나 아주 느릴 수 있습니다. ${ASK}`,
});
const TLS = Object.freeze({
  SSL_EXPIRED: `보안 인증서 기간이 끝났습니다. ${CERT}`,
  SSL_MISMATCH: `보안 인증서가 이 주소의 것이 아닙니다. ${CERT}`,
  SSL_UNTRUSTED: `보안 인증서를 믿을 수 없다고 나옵니다. ${CERT}`,
  SSL_ERROR: `보안 연결이 맺어지지 않습니다. ${CERT}`,
});
const SOON = ['SSL_EXPIRING', 'SSL_ENDING'], BLIND = Object.freeze({
  SHUT: '서버는 답하고 있습니다. 로그인이 필요하거나 자동 점검을 막아 둔 곳이라 화면까지는 보지 못합니다.',
  ODD: '서버는 답하고 있습니다. 답하는 방식이 여느 곳과 달라 화면까지는 보지 못합니다.',
  BLOCKED: '공개된 주소가 아닌 곳으로 이어져 따라가 보지 않았습니다.',
});
const REASONS = Object.freeze({ok: [null], warn: [...SOON, 'SSL_CHAIN'], guarded: Object.keys(BLIND), error: [...Object.keys(DOWN), ...Object.keys(TLS), 'SECRET_IN_URL']}); // 상태마다 있을 수 있는 까닭

/* 저장된 항목 하나. 읽을 수 없으면 null(그 항목만 따로 둔다). 이름이 이상하다고 주소까지 버리지는 않는다. 비밀값이 든 옛 이름은 그대로 두고, 보일 때 가린다(nameOf) */
function item(it) {
  try {
    if (typeof it?.id !== 'string' || !SAFE_ID.test(it.id)) return null;
    const url = checkUrl(it.url, {forStorage: false}); let label;
    try { label = cleanLabel(it.label, url, {forStorage: false}); } catch { label = cleanLabel('', url); }
    return {...it, url: url.href, label};
  } catch { return null; }
}
/* 옛 판에서 비밀값이 든 채 저장된 주소. 열어 보지 않고, 도메인만 보인다. 그 값이 도메인 자체에 들어 있으면 도메인도 가린다 */
function secret(it) { try { checkUrl(it.url); return false; } catch { return true; } }
function host(it, hidden = '가린 주소') { const h = hostOf(new URL(it.url)); return secret(it) && labelHasSecret(h) ? hidden : h; }
/* 화면에 보이는 주소. 사람이 읽는 꼴이고, 방식을 적지 않으셨으면 적으신 대로 방식 없이 보인다. 비밀값이 든 옛 주소는 도메인까지만 보인다 */
function shown(it) {
  const u = new URL(it.url), h = host(it);
  if (secret(it)) return h === hostOf(u) ? `${u.protocol}//${h}` : h;
  return it.guess ? readable(u).replace(/^https:\/\//, '').replace(/^([^/?#]*)\/$/, '$1') : readable(u);
}
const bareOf = url => url.replace(/^https:/, 'http:'), gone = v => v.http === 404 || v.http === 410;
/* 이 주소를 여는 길. 방식을 적지 않으신 곳(guess)이 http로 물어서 답한 곳(plain)이면 http로 연다. 그 밖에는 적으신 대로나 보안 연결이다. 경고가 뜬다고 말씀드린 곳을 http로 열어 드리면 그 경고를 보실 수 없다 */
const wayOf = (it, v) => (it.guess && v?.plain ? bareOf(it.url) : it.url);
const nameOf = it => (secret(it) || labelHasSecret(it.label) ? host(it, '가려 둔 곳') : it.label), short = s => ([...s].length > 24 ? [...s].slice(0, 23).join('') + '…' : s);
const daysTo = (day, now) => Math.round((new Date(day + 'T00:00:00') - new Date(now).setHours(0, 0, 0, 0)) / DAY);

module.exports = io => ({
  id: 'site-watch', name: '내 사이트', bot: 'guard',
  when: {low: ['daily own', 'open 6h', 'bad 15m'], mid: ['daily own', 'open 6h', 'bad 15m'], high: ['daily own', 'open 6h', 'every 60m', 'bad 15m']}, start: '지금 모두 점검',
  reads: [{say: '내 사이트 주소', word: '주소 적기 전', must: true, has: d => d.items.length > 0}], door: 'visits',
  makes: '주소마다 지금 열리는지와 보안 인증서가 끝나는 날', many: true,
  good: v => typeof v?.status === 'string' && Object.hasOwn(REASONS, v.status) && REASONS[v.status].includes(v.reason) && (v.http === null || Number.isInteger(v.http)) && (v.certUntil === null ? !SOON.includes(v.reason) && !v.ending : /^\d{4}-\d\d-\d\d$/.test(v.certUntil)) && (v.ending === undefined || SOON.includes(v.ending)),
  /* 이름 풀이나 거절처럼 한 번에 아는 것은 바로 말하되, 이 PC의 인터넷이 잠깐 끊긴 탓이 아닌지 보고 한 번 더 본 것으로 말한다.
     늦은 답은 세 번, 잘 열리던 곳이 갑자기 막는 것은 두 번, 까닭이 이리저리 바뀌면 다섯 번 이어질 때까지 「못 봄」으로 두고 앞서 본 것을 지킨다.
     opened는 이 점검으로 정말 열어 본 적이 있는 곳이라는 표시다. 처음부터 막아 둔 곳이 잠깐 고장 났다 돌아와도 「갑자기 막습니다」라고 하지 않는다. ending은 막힌 곳의 인증서까지 끝나 갈 때 함께 적는다.
     방식을 적지 않으신 주소는 브라우저처럼 보안 연결부터 해 보고, 맺어지지 않으면 http로 물은 답이 그 사이트의 답이다(plain). 그 답이 늦으면 고장이 아니라 늦은 것이고, 다른 주소의 보안 연결로 옮겨 주어도 적으신 주소에 보안 연결이 생긴 것은 아니다.
     한 번이라도 적으신 주소가 보안 연결로 열린 곳(secure)이 깨진 것과 기간이 끝난 인증서는 손님께 경고가 뜨는 일이라 그대로 말한다 */
  async prepare({signal, only, old, online, progress}, {items}) {
    const list = items.filter(i => !only || only.includes(i.id)), out = new Array(list.length); let next = 0, done = 0;
    const one = async it => {
      const was = old.get(it.id), last = was?.value ?? null, long = (was?.row ?? 0) >= 4, again = stop => (was?.stop === stop ? was.times : 0), miss = missed => ({key: it.id, missed, name: short(nameOf(it)), where: short(nameOf(it))});
      if (secret(it)) return {key: it.id, value: {status: 'error', reason: 'SECRET_IN_URL', http: null, certUntil: null}};
      let plain = false; // 이번 답이 http로 물어서 받은 것인가
      const ask = async () => {
        const r = await io.probe(it.url, signal); plain = false;
        if (!it.guess || last?.secure || r.http !== null || !['error', 'unknown'].includes(r.status) || ['DNS', 'SSL_EXPIRED'].includes(r.reason)) return r;
        progress(done, list.length); const bare = await io.probe(bareOf(it.url), signal);
        plain = bare.reason !== 'REFUSED' || last?.plain === true; // http까지 거절하면 보안 연결의 까닭을 말한다. http로 열리던 곳이면 손님이 들어오시던 그 길이 막힌 것이 까닭이다
        return plain ? bare : r;
      };
      let r = await ask();
      if (r.http === null && ['error', 'warn'].includes(r.status) && r.reason !== last?.reason) {
        progress(done, list.length);
        if (!(await online())) throw why('OFFLINE');
        progress(done, list.length); r = await ask();
      }
      const {status, reason, http, certUntil, shut} = r, opened = status === 'ok' || (status === 'warn' && http !== null && !shut) || last?.opened === true || last?.status === 'ok';
      const secure = !!it.guess && (last?.secure === true || (!plain && http !== null)), v = {status, reason, http, certUntil, ...(opened ? {opened} : {}), ...(secure ? {secure} : {}), ...(plain ? {plain} : {})}; // 정해 둔 칸만 담는다
      if (status === 'unknown') return last?.reason === 'NO_ANSWER' || again('SLOW') >= 2 || long ? {key: it.id, value: {...v, status: 'error', reason: 'NO_ANSWER', http: null, certUntil: null}} : miss('SLOW');
      if (!opened || reason === 'ODD' || (status !== 'guarded' && !shut)) return {key: it.id, value: v};
      return last?.turned || again('REFUSED') || long ? {key: it.id, value: {...v, turned: true, ...(shut ? {status: 'guarded', reason: 'SHUT', ending: reason} : {})}} : miss('REFUSED');
    };
    await Promise.all(Array.from({length: AT_ONCE}, async () => { while (next < list.length) { const i = next++; out[i] = await one(list[i]); progress(++done, list.length); } }));
    if (out.some((o, n) => o.value?.http && /^http:/.test(wayOf(list[n], o.value))) && !(await online())) throw why('OFFLINE'); // http로 물은 답은 카페 와이파이의 로그인 화면이 대신 했을 수 있다. 제 인증서를 단 화면으로 옮겨 놓기도 한다. 앞과 같은 답이어도 본 것으로 치기 전에 확인한다
    return out;
  },
  place: 'today',
  calls: v => (v.status === 'guarded' && !v.turned ? null : v.status === 'ok' ? 0 : v.reason === 'SSL_ENDING' || v.ending === 'SSL_ENDING' ? 2 : v.status !== 'error' || v.reason === 'SECRET_IN_URL' ? 1 : 2), // 사흘 안에 끝나는 인증서(SSL_ENDING)는 미루시면 손님께 경고가 뜬다
  kind: v => (v.reason === 'DNS' ? 'dns' : gone(v) ? 'gone' : Object.hasOwn(DOWN, v.reason) ? 'down' : Object.hasOwn(TLS, v.reason) ? 'tls' : v.status === 'guarded' ? 'shut' + (v.ending ? ' ' + v.ending : '') : v.reason ?? 'ok'), // 인증서가 사흘 안으로 다가오면(SSL_ENDING) 넘기셨어도 한 번 더 말씀드린다. 잠깐의 서버 오류를 넘기신 뒤 도메인이 끝나거나(dns) 페이지가 없어진 것(gone)도 다른 문제다
  over: v => (v.status === 'guarded' && !v.turned ? true : undefined), // 서버가 다시 답하니 앞의 고장은 끝난 것이다
  says(v, {key, data, now}) {
    const it = data.items.find(i => i.id === key);
    if (!it) return null; // 방금 지우신 주소다
    const name = short(nameOf(it)), rows = [['주소', host(it)], ...(v?.http ? [['서버의 답', String(v.http)]] : []), ...(v?.certUntil ? [['보안 인증서', `${v.certUntil}까지`]] : v?.http && /^http:/.test(wayOf(it, v)) ? [['보안 연결', '없음']] : [])], tell = (title, line = null) => ({title, line, rows});
    if (!v) return tell(`${josa(name, '을')} 아직 확인하지 못했습니다`);
    if (v.reason === 'SECRET_IN_URL') return tell(`${name} 주소를 바꿔 주세요`, '주소에 비밀번호나 열쇠처럼 보이는 값이 들어 있어 열어 보지 않았습니다. 그 값을 뺀 주소로 다시 적어 주세요.');
    const n = v.certUntil ? daysTo(v.certUntil, now) : null, [, month, day] = (v.certUntil ?? '').split('-').map(Number), soon = n > 1 ? `${n}일 뒤` : n === 1 ? '내일' : '오늘';
    if (SOON.includes(v.reason)) return n < 0 ? tell(`${name}의 보안 인증서를 다시 확인해 주세요`, `${month}월 ${day}일에 끝나기로 되어 있었는데, 그 뒤로 점검하지 않아 연장됐는지 아직 모릅니다. 다시 점검해 주세요.`)
      : tell(`${name}의 보안 인증서가 곧 끝납니다`, `${soon} 끝나면 손님 화면에 위험하다는 경고가 뜹니다. 호스팅 회사의 관리 화면에서 연장되는지 확인해 주세요.`);
    if (v.reason === 'SSL_CHAIN') return tell(`${name}의 보안 인증서에 빠진 것이 있습니다`, '대부분의 브라우저에서는 열리지만 어떤 휴대폰이나 앱에서는 경고가 뜰 수 있고, 이 점검도 화면까지는 보지 못합니다. 호스팅 회사에 「중간 인증서까지 함께 넣어 달라」고 말씀해 주세요.');
    if (v.status === 'guarded') return v.turned ? tell(`${josa(name, '이')} 갑자기 접속을 막습니다`, `전에는 볼 수 있던 곳인데 이제는 열어 주지 않습니다. 손님께도 막혀 있는지 사이트를 열어 확인해 주세요.${!v.ending ? '' : n < 0 ? ` 보안 인증서도 ${month}월 ${day}일에 끝나기로 되어 있었으니 함께 확인해 주세요.` : ` 보안 인증서도 ${soon} 끝나니 함께 확인해 주세요.`}`)
      : tell(`${josa(name, '은')} 점검으로는 볼 수 없는 곳입니다`, BLIND[v.reason]);
    if (Object.hasOwn(TLS, v.reason)) return tell(`${josa(name, '을')} 열면 위험 경고가 뜹니다`, TLS[v.reason]);
    if (v.status === 'error') return tell(`${josa(name, '이')} 열리지 않습니다`, gone(v) ? '없는 페이지라고 답합니다. 주소가 바뀌었거나 페이지가 지워졌는지 확인해 주세요.' : DOWN[v.reason]);
    return tell(`${josa(name, '이')} 잘 열립니다`);
  },
  /* 옛 비밀값은 화면에도 다른 기능에도 내보내지 않는다 */
  show: d => ({limit: LIMITS.urls, items: d.items.map(it => ({id: it.id, label: nameOf(it), url: shown(it), ...(nameOf(it) !== it.label || secret(it) ? {secretMasked: true} : {}), ...(it.defaultSeed ? {defaultSeed: true} : {})}))}),
  button: {say: v => (v.reason === 'SECRET_IN_URL' ? '주소 고치기' : '사이트 열기')},
  goes: 'open', from: (key, d) => d.items.find(i => i.id === key)?.url ?? null,
  async press({mine}, v, key) {
    const it = mine.items.find(i => i.id === key);
    if (!it) throw why('GONE');
    if (secret(it)) return {open: {to: 'visits', at: key}};
    await io.open(checkUrl(wayOf(it, v)).href);
  },
  outside: {make: '내 사이트'}, limitMs: 20000, // 한 걸음이 끝날 때마다 다시 센다. 한 곳을 보는 데 길어야 18초다(../site-check.cjs의 allMs)
  keeps: {
    legacy: {root: 'SolioSiteProbe'}, v: 1, vOf: d => d.version ?? 1, empty: () => ({version: 1, seedRemoved: false, items: []}),
    good(d) {
      if (!Array.isArray(d.items)) return null;
      const items = [], aside = [], seen = new Set();
      for (const raw of d.items) { const it = item(raw); if (it && !seen.has(it.id) && items.length < LIMITS.urls) { seen.add(it.id); items.push(it); } else aside.push(raw); }
      return {data: {...d, items}, aside};
    },
  },
  edits: {
    add(d, input, {now}) {
      const {value, guess} = typedUrl(input?.url); let url, label;
      try { url = checkUrl(value); label = cleanLabel(input.label, url); if (labelHasSecret(label)) throw Object.assign(new Error('이름'), {code: 'SECRET_IN_URL'}); }
      catch (e) { throw why('BAD_VALUE', {what: url ? (e.code === 'SECRET_IN_URL' ? '비밀값이 든 이름' : '사이트 이름') : {SECRET_IN_URL: '비밀번호나 열쇠가 든 주소', BLOCKED: '공개되지 않은 주소', TOO_LONG: '너무 긴 주소'}[e.code] ?? '주소'}, e); }
      if (d.items.some(it => it.url === url.href || ((guess || it.guess) && bareOf(it.url) === bareOf(url.href)))) return d; // 이미 있는 주소를 또 넣은 것은 잘못이 아니다. 방식을 적지 않으신 것은 어느 방식과도 같은 곳이다
      if (d.items.length >= LIMITS.urls) throw why('FULL');
      return {...d, items: [...d.items, {id: 'u' + crypto.randomBytes(8).toString('hex'), url: url.href, label, ...(guess ? {guess} : {}), addedAt: now}]};
    },
    remove(d, input, {forget}) {
      const it = d.items.find(i => i.id === input?.id);
      if (it && (secret(it) || labelHasSecret(it.label))) forget(); // 비밀값이 든 옛 주소는 되돌리기에도 남기지 않는다
      return {...d, seedRemoved: d.seedRemoved === true || it?.defaultSeed === true, items: d.items.filter(i => i !== it)};
    },
  },
  stops: ['OFFLINE', 'SLOW', 'REFUSED', 'BAD_VALUE'],
  undo: {no: '사이트를 여는 일이라 되돌릴 것이 없습니다. 지우신 주소는 「지운 주소 되돌리기」로 돌아옵니다.'},
});
/* 가게 업무 봇이 읽는 꼴(solio-ops-sources.cjs의 fromApp). 이번에 보지 못한 곳은 앞의 값을 말하지 않고 모른다고 한다. seen은 이 카드를 peek한 것 */
module.exports.sitesOf = seen => ({ok: !!seen, items: (seen?.data.items ?? []).map(it => {
  const r = seen.items.find(i => i.key === it.id), hide = secret(it);
  return {url: hide ? shown(it) : wayOf(it, r?.value), label: nameOf(it), secretMasked: hide, defaultSeed: it.defaultSeed === true, result: {status: r?.value && !r.stop ? r.value.status : 'unknown'}};
})});
