// 솔리오 앱에서 요금제나 충전을 고르면 열리는 카드 등록 쪽이다. 카드 번호는 결제사 창에만 들어가고,
// 이 쪽은 이용표와 등록 결과만 SYNK 서버에 보낸다. 값과 날짜는 모두 서버가 준 것을 보인다.

const NAMES = { basic: '기본', ultra: '울트라' };
const WORKS = { basic: '매일 밤', ultra: '하루 세 번' };
// 이름표는 제 칸만 읽는다(constructor 같은 글로 물려받은 값을 꺼내 글로 옮기지 않는다)
const own = (map, key) => typeof key === 'string' && Object.hasOwn(map, key) ? map[key] : '';
// 약관 칸은 링크의 주소로 바로 쓰니 서버가 정한 꼴(https 주소)만 받는다
const TERMS = /^https:\/\/[\w.-]+\/\S*$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
// 날짜 칸은 글일 때만 읽는다(배열 같은 값은 글로 바뀌어 꼴 검사를 지나도 읽을 수 없다)
const isDay = v => typeof v === 'string' && DAY.test(v);
const TICKET = /^[\w.-]{32,200}$/;
const ATTEMPT = /^[\da-f-]{36}$/;
export const CARD_KEY = /^[\w-]{8,200}$/;

export const won = n => `${Number(n).toLocaleString('ko-KR')}원`;
export function dayWords(day) {
  if (!isDay(day)) return '';
  const [y, m, d] = day.split('-').map(Number);
  return `${y}년 ${m}월 ${d}일`;
}
export function clockWords(ms) {
  const d = new Date(ms + 9 * 3600000), h = d.getUTCHours(), m = d.getUTCMinutes();
  return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}시${m ? ` ${m}분` : ''}`;
}
/** 주소의 # 뒤에 온 이용표. 꼴이 아니면 빈 글 */
export function readTicket(hash) {
  const text = String(hash || '').replace(/^#/, '');
  return TICKET.test(text) ? text : '';
}
/** 휴대폰에서는 결제사 화면에 다녀온 결과가 주소에 붙는다. attempt는 카드 창을 열 때 이 쪽이 붙인 일회용 표시다 */
export function readReturn(search) {
  const q = new URLSearchParams(search || '');
  const key = q.get('billingKey') || '', code = q.get('code') || '', attempt = q.get('try') || '';
  if (code) return { attempt, key: '', code, message: q.get('message') || '' };
  return CARD_KEY.test(key) ? { attempt, key, code: '', message: '' } : null;
}
const num = n => Number.isSafeInteger(n) && n >= 0;
const STATES = ['ready', 'waiting', 'done', 'declined', 'full', 'later', 'closed', 'changed', 'expired', 'unverified'];
// 서버가 보이는 카드(이름과 끝 네 자리). 없으면 null이다. 꼴이 다른 값은 카드를 받았다는 표시로 읽지 않는다
const shownCard = c => c == null || (typeof c === 'object' && !Array.isArray(c) && typeof c.name === 'string' && c.name.length <= 60 &&
  typeof c.last4 === 'string' && /^(\d{4})?$/.test(c.last4));
/** 서버가 준 결과의 꼴. 모르는 답은 결과로 치지 않고 다시 묻는다(남겨 둔 카드는 그대로 둔다) */
export function validResult(o) {
  return !!o && o.ok === true && o.version === 1 && STATES.includes(o.state) && typeof o.swapped === 'boolean' &&
    [o.until, o.again, o.last].every(v => v === '' || isDay(v)) && shownCard(o.card);
}
/** 서버 답이 보일 수 있는 꼴인지. 카드 창은 아직 쓰지 않은 이용표에서만 연다 */
export function validOpen(o) {
  return validResult(o) && ['join', 'card', 'credits'].includes(o.for) && num(o.won) && num(o.monthly) && num(o.credits) &&
    // 요금제 칸은 글일 때만 이름표에서 찾는다(배열은 글로 바뀌어 이름표를 지나고, 글로 바꿀 수 없는 값은 따지다 멈춘다). 들기 표가 아니면 비어 있어도 된다
    typeof o.test === 'boolean' && typeof o.plan === 'string' && (Object.hasOwn(NAMES, o.plan) || (o.for !== 'join' && o.plan === '')) &&
    (o.termsUrl == null || o.termsUrl === '' || (typeof o.termsUrl === 'string' && TERMS.test(o.termsUrl))) &&
    [o.fullUntil, o.readerUntil].every(v => v == null || v === '' || isDay(v)) &&
    (o.state !== 'ready' || (num(o.leftMs) && (o.for !== 'join' || (isDay(o.until) && isDay(o.fullUntil))) && !!o.issue &&
      [o.issue.storeId, o.issue.channelKey, o.issue.customerId, o.issue.issueName].every(v => typeof v === 'string' && v.length > 0 && v.length <= 200)));
}

// 이 창의 주소를 가진 사람은 누구나 열 수 있다. 다른 사람이 보낸 주소로 카드를 넣지 않도록 먼저 알린다.
const OPEN_ROW = { term: '여는 곳', text: '솔리오 앱의 「내 가게」에서 직접 여신 창에서만 카드를 넣어 주세요. 다른 사람이 보낸 주소라면 이 창을 닫아 주세요.' };
const CARD_ROW = { term: '카드', text: '카드 번호는 결제사 창에만 입력하시고 SYNK는 받지 않습니다. SYNK에는 카드 이름과 끝 네 자리, 그리고 이 카드로 결제할 때 쓰는 열쇠를 암호화해 보관합니다.' };

/** 쪽에 보일 글 */
export function viewOf(o) {
  const name = own(NAMES, o.plan), until = dayWords(o.until), reader = dayWords(o.readerUntil);
  if (o.for === 'credits') {
    return {
      thin: '크레딧', bold: `${o.credits.toLocaleString('ko-KR')}개`, price: won(o.won), label: '한 번 결제',
      lead: '오늘부터 1년 동안 쓰실 수 있습니다.',
      sums: [['매달 나가는 돈', '없음'], ['오늘 결제', won(o.won)]],
      rows: [
        { term: '돌려받기', text: '쓰지 않고 남은 크레딧은 앱에서 산 값 그대로 돌려받으실 수 있습니다.' },
        { ...CARD_ROW, text: `${CARD_ROW.text} 다음 충전 때도 이 카드를 쓰고, 앱에서 언제든 지우실 수 있습니다.` },
        OPEN_ROW,
      ],
      agree: '이용과 환불 안내를 읽었고 동의합니다.', button: `카드 등록하고 ${won(o.won)} 결제하기`,
    };
  }
  if (o.for === 'card') {
    const late = o.won > 0, old = [o.card?.name, o.card?.last4].filter(Boolean).join(' ');
    return {
      thin: '카드', bold: '바꾸기', price: late ? won(o.won) : '', label: late ? '밀린 이번 달 요금' : '',
      lead: late ? `새 카드를 등록하면 밀린 요금을 바로 결제하고 ${name} 요금제를 이어 쓰십니다.`
        : o.monthly ? '새 카드를 등록하면 다음 결제부터 이 카드로 나갑니다.' : '새 카드를 등록하면 다음 충전부터 이 카드를 씁니다.',
      sums: [...(o.monthly && until ? [['다음 결제일', until], ['그날 나갈 돈', won(o.monthly)]] : []), ['오늘 결제', late ? won(o.won) : '없음']],
      rows: [{ term: '쓰던 카드', text: old ? `${old}입니다. 새 카드가 확인되면 지웁니다.` : '새 카드가 확인되면 쓰던 카드는 지웁니다.' }, CARD_ROW, OPEN_ROW],
      agree: late ? '밀린 요금이 이 카드로 바로 결제되는 것에 동의합니다.' : '앞으로 이 카드로 결제되는 것에 동의합니다.',
      button: late ? `카드 등록하고 ${won(o.won)} 결제하기` : '새 카드 등록하기',
    };
  }
  return {
    thin: '솔리오', bold: name, price: won(o.won), label: '한 달',
    lead: `봇이 ${own(WORKS, o.plan)} 일하고, 크레딧 ${o.credits.toLocaleString('ko-KR')}개가 매달 들어옵니다.`,
    note: !reader ? '' : o.plan === 'basic'
      ? `책 독자 특전으로 ${reader}까지는 결제하지 않아도 기본으로 쓰실 수 있습니다. 그 뒤에 시작하셔도 됩니다.`
      : `책 독자 특전으로 쓰시는 기본이 ${reader}까지 남아 있습니다. ${name}는 오늘부터 요금이 나갑니다.`,
    sums: [['다음 결제일', until], ['그 뒤로 매달', won(o.monthly)], ['오늘 결제', won(o.won)]],
    rows: [
      { term: '그만 쓸 때', text: `앱의 「내 가게」에서 끊으시면 됩니다. ${until} 전에 끊으시면 더 결제되지 않고, 그날까지는 그대로 쓰십니다.` },
      { term: '돌려받기', text: o.plan === 'ultra'
        ? `${dayWords(o.fullUntil)}까지 딸린 크레딧과 할인, 사람 점검을 쓰지 않으셨으면 모두 돌려드립니다. 그 뒤에는 남은 날만큼의 값에서 쓰신 크레딧과 받으신 할인, 사람 점검 값을 빼고 돌려드립니다.`
        : `${dayWords(o.fullUntil)}까지 딸린 크레딧을 쓰지 않으셨으면 모두 돌려드립니다. 그 뒤에는 남은 날만큼의 값에서 쓰신 크레딧 값을 빼고 돌려드립니다.` },
      CARD_ROW,
      OPEN_ROW,
    ],
    agree: `매달 ${won(o.monthly)}이 이 카드로 결제되는 것과 이용, 환불 안내에 동의합니다.`,
    button: `카드 등록하고 ${won(o.won)} 결제하기`,
  };
}

/** 끝난 뒤나 열 수 없을 때의 글. 날짜(until, again, last)는 결과와 함께 서버가 정해 준 것만 쓴다 */
export function endOf(state, o) {
  const name = own(NAMES, o?.plan), until = dayWords(o?.until);
  // 카드 바꾸기 표의 결과. 열어 둔 시간이 지나 표를 열지 못한 채 받아 온 카드를 보냈으면 무엇을 위한 표인지 모르니,
  // 서버가 카드를 바꿨다고 한 것(swapped)으로 안다
  if (o?.for === 'card' || o?.swapped) {
    const again = dayWords(o.again), last = dayWords(o.last);
    const rest = `${again ? `밀린 요금은 ${again}에 이 카드로 다시 결제합니다. ` : ''}${last ? `${last}까지 결제되지 않으면 요금제가 끝납니다. ` : ''}`;
    if (state === 'done') return { title: '새 카드로 바꿨습니다', text: `${o.won > 0 ? '밀린 요금도 결제됐습니다. ' : ''}${until ? `다음 결제일은 ${until}입니다. ` : ''}이 창은 닫으셔도 됩니다.` };
    // 카드는 이미 바뀌었고 밀린 요금만 아직 결제되지 않은 때
    if (o.swapped && state === 'declined') return { title: '밀린 요금이 결제되지 않았습니다', text: `새 카드로 바꿨지만 이번 결제는 거절됐습니다. 나간 돈은 없습니다. ${rest}다른 카드로 하시려면 앱의 「내 가게」에서 다시 열어 주세요.` };
    if (o.swapped && ['later', 'closed'].includes(state)) return { title: '새 카드로 바꿨습니다', text: `${rest || '밀린 요금의 결과는 앱에 보입니다. '}이 창은 닫으셔도 됩니다.` };
    if (state === 'later') return { title: '지금은 카드를 바꾸지 못합니다', text: '바뀐 것은 없습니다. 잠시 뒤 앱의 「내 가게」에서 다시 열어 주세요.' };
  }
  if (state === 'done' && o?.for === 'credits') return { title: `크레딧 ${o.credits.toLocaleString('ko-KR')}개가 들어왔습니다`, text: '앱으로 돌아가시면 바로 쓰실 수 있습니다. 이 창은 닫으셔도 됩니다.' };
  if (state === 'declined') return { title: '카드가 거절됐습니다', text: '나간 돈은 없습니다. 다른 카드로 하시려면 앱의 「내 가게」에서 다시 열어 주세요.' };
  // 열어 둔 시간이 지난 표로 받아 온 카드를 서버가 마쳤다고 하면 어떤 요금제인지 모르니 이름 없이 말한다
  if (state === 'done') return { title: name ? `이제 솔리오 ${name}입니다` : '등록을 마쳤습니다', text: `앱으로 돌아가시면 바로 바뀌어 있습니다.${until ? ` 다음 결제일은 ${until}입니다.` : ''} 이 창은 닫으셔도 됩니다.` };
  return {
    loading: { title: '확인하고 있습니다', text: '' },
    waiting: { title: '카드사의 답을 기다리고 있습니다', text: '보통 몇 초면 끝납니다. 창을 닫으셔도 결제는 이어지고 결과는 앱에 보입니다.' },
    checking: { title: '서버와 다시 연결하고 있습니다', text: '카드가 접수됐는지 확인하는 중이니 이 창을 닫지 말아 주세요. 같은 결제가 두 번 나가지는 않습니다.' },
    slow: { title: '답이 늦어지고 있습니다', text: '같은 결제가 두 번 나가지는 않습니다. 결과가 오면 앱에 바로 보이니 이 창은 닫으셔도 됩니다.' },
    changed: { title: '그사이 요금이 바뀌었습니다', text: '결제하지 않았습니다. 앱에서 새 요금을 확인하고 다시 열어 주세요.' },
    full: { title: '울트라 자리가 모두 찼습니다', text: '결제하지 않았습니다. 앱에서 기본으로 시작하실 수 있습니다.' },
    closed: { title: '이 창으로는 더 진행할 수 없습니다', text: '앱의 「내 가게」에서 다시 열어 주세요. 이미 결제된 것은 앱에 그대로 보입니다.' },
    later: { title: '지금은 결제를 받지 못합니다', text: '결제하지 않았습니다. 잠시 뒤 앱의 「내 가게」에서 다시 열어 주세요.' },
    expired: { title: '열어 둔 시간이 지났습니다', text: '앱의 「내 가게」에서 다시 열어 주세요. 이미 결제된 것은 앱에 그대로 보입니다.' },
    unverified: { title: '카드를 확인하지 못했습니다', text: '나간 돈은 없습니다. 앱의 「내 가게」에서 다시 열어 다른 카드로 해 주세요.' },
    unsent: { title: '카드를 등록하지 못했습니다', text: '카드 정보가 SYNK에 닿지 않아 결제하지 않았고, 나간 돈은 없습니다. 「다시 등록하기」를 누르시거나 앱의 「내 가게」에서 다시 열어 주세요.', again: '다시 등록하기' },
    lost: { title: '결과를 확인하지 못했습니다', text: '인터넷 연결을 확인하고 「다시 확인」을 눌러 주세요. 같은 결제가 두 번 나가지는 않습니다.', again: '다시 확인' },
    none: { title: '솔리오 앱에서 열어 주세요', text: '앱의 「내 가게」에서 요금제나 충전을 고르시면 이 쪽이 열립니다.' },
    offline: { title: '서버에 닿지 못했습니다', text: '인터넷 연결을 확인하고 다시 해 주세요.', again: '다시 확인' },
  }[state];
}

/** 카드 창을 마치지 못했을 때의 한 줄. 결제사가 준 글은 짧게 잘라 그대로 보인다 */
export function windowWords(code, message) {
  if (/cancel|취소/i.test(`${code} ${message}`)) return '카드 등록을 마치지 않으셨습니다. 나간 돈은 없습니다.';
  const said = String(message || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  return `카드를 등록하지 못했습니다. 나간 돈은 없습니다.${said ? ` (${said})` : ''}`;
}

const KEEP = 'solio-plan-ticket', SDK = 'https://cdn.portone.io/v2/browser-sdk.js', LIMIT = 600000, MOVE = 15000;
// 서버가 받지 못한 카드를 다시 보내기 전에 두는 틈(앞 카드의 답이 온 때부터). 결제사가 잠깐 답하지 못할 때 곧바로 거듭 보내지 않는다
const GAPS = [3000, 15000, 45000];
const OVER = ['done', 'declined', 'full', 'later', 'closed', 'changed', 'expired', 'unverified'];
// 끝난 상태 가운데 표가 정한 결과(결제됨, 거절, 확인 못 함)와 지난 시간. 서버는 이것을 새로 연 쪽과 카드를 들고 묻는 쪽에 똑같이 답한다
const SETTLED = ['done', 'declined', 'expired', 'unverified'];

export function start({ window: win, document: doc, now = () => Date.now() }) {
  const $ = id => doc.getElementById(id);
  const api = /(^|\.)synk\.im$/.test(win.location.hostname) ? 'https://workspace.synk.im' : win.location.origin;
  // 결제사 화면에 다녀오는 동안 이 창에만 남기는 기억(이용표, 일회용 시도, 휴대폰에서 받아 와 아직 서버에 전하지 못한 카드).
  // 적은 것이 그대로 읽힐 때만 참이다
  const keep = {
    get() {
      try {
        const v = JSON.parse(win.sessionStorage.getItem(KEEP)), text = (value, form) => typeof value === 'string' && form.test(value) ? value : '';
        const key = text(v?.key, CARD_KEY);
        return { ticket: readTicket(v?.ticket), attempt: text(v?.attempt, ATTEMPT), key, stop: !!key && v?.stop === true };
      } catch { return { ticket: '', attempt: '', key: '', stop: false }; }
    },
    // stop: 다시 보내기를 멈춘 카드다. 새로 고쳐도 저절로 보내지 않고 「다시 등록하기」를 누르셔야 보낸다
    set(attempt, key = '', stop = false) {
      try {
        const text = JSON.stringify({ ticket, attempt, key, ...(stop && key ? { stop: true } : {}) });
        win.sessionStorage.setItem(KEEP, text);
        return win.sessionStorage.getItem(KEEP) === text;
      } catch { return false; }
    },
    drop() { try { win.sessionStorage.removeItem(KEEP); } catch { /* 지우지 못해도 이용표는 서버에서 닫힌다 */ } },
  };
  // 주소에 #가 있으면(# 뒤가 비었거나 꼴이 틀려도) 거기 붙은 이용표만 쓴다. 이 창에 남은 앞의 표(다른 계정의 것일 수 있다)로 열지 않는다.
  // 휴대폰에서 결제사 화면에 다녀오면 주소에 #가 없으니 이 창에 남긴 표를 쓴다.
  const saved = keep.get(), fresh = readTicket(win.location.hash);
  const ticket = String(win.location.href || '').includes('#') ? fresh : saved.ticket;
  // 이 창에 남긴 기억(시도와 받아 온 카드)이 지금 여는 표의 것인지
  const same = !!saved.ticket && saved.ticket === ticket;
  // 휴대폰에서 결제사 화면에 다녀온 결과는 이 창에서 이 표로 동의하고 연 바로 그 시도일 때만 쓴다. 다른 때 등록한 카드가 새 이용표에 섞여 들어가지 않게 한다
  const returned = readReturn(win.location.search);
  const ours = !!returned && same && !!saved.attempt && returned.attempt === saved.attempt;
  // 받아 온 카드를 서버에 전하기 전에 창을 새로 고쳤으면 이 창에 남겨 둔 그 카드로 잇는다. 다른 시도의 결과가 와도 그 카드는 그대로 보낸다
  // 다시 보내기를 멈춘 카드는 같은 시도, 같은 카드의 결과가 다시 와도(결제사 화면에서 뒤로 갔다 온 때) 멈춘 채로 둔다
  let back = ours ? { ...returned, stop: saved.stop && saved.key === returned.key }
    : same && saved.key ? { attempt: saved.attempt, key: saved.key, code: '', message: '', stop: saved.stop } : null;
  let stray = !!returned && !ours;
  // tried: 지금 카드의 시도 표시(이 창에 카드를 남길 때 함께 적는다).
  // known: 받아 온 카드를 전하기 전에 표가 이미 낸 결과(마침, 거절 따위). 그 카드를 전하지 못하면 이 결과를 보인다
  let open = null, busy = false, shut = 0, last = '', resent = 0, heard = false, stop = 0, answered = 0, tried = '', known = null;
  win.history.replaceState(null, '', win.location.pathname);

  const show = id => { for (const part of ['pay', 'end']) $(part).hidden = part !== id; };
  // held: 이 창에 남긴 카드를 아직 전하지 못했다. 끝난 표의 결과를 보여도 그 카드는 지우지 않고 다음에 열 때 전한다
  function end(state, about = open, held = false) {
    const words = endOf(state, about);
    $('end-title').textContent = words.title;
    $('end-text').textContent = words.text;
    $('again').hidden = !words.again;
    $('again').textContent = words.again || '';
    $('end').dataset.state = state;
    show('end');
    if (OVER.includes(state) && !held) keep.drop();
    if (state !== 'loading') $('end').focus({ preventScroll: true });
  }
  const say = (text, bad = false) => { $('say').textContent = text; $('say').dataset.bad = String(bad); };
  const sync = () => { $('agree').disabled = busy; $('go').disabled = busy || !$('agree').checked; $('go').setAttribute('aria-busy', String(busy)); };

  async function ask(path, body, ms) {
    let res, data;
    try {
      res = await win.fetch(`${api}/api/store/solio-plan/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: 1, ...body }), credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
        signal: (win.AbortSignal || AbortSignal).timeout(ms) });
      data = await res.json();
    } catch { return { state: 'offline' }; }
    if (res.status === 403) return { state: 'expired' };
    // 꼴을 따지다 멈추는 답도 모르는 답으로 보고 다시 묻는다(확인하는 중인 화면에 멈춰 있지 않게)
    try { if (res.ok && (path === 'open' ? validOpen : validResult)(data)) return data; } catch { /* 아래에서 모르는 답으로 본다 */ }
    return { state: 'offline' };
  }

  // 미리 받기와 누르기가 겹쳐도 결제사 스크립트는 한 번만 붙인다. 받지 못했으면 다음에 누를 때 다시 받는다.
  let loading = null;
  function sdk() {
    if (win.PortOne?.requestIssueBillingKey) return Promise.resolve(win.PortOne);
    loading ||= new Promise((done, fail) => {
      const tag = doc.createElement('script'), timer = win.setTimeout(() => fail(new Error('SDK')), 15000);
      tag.src = SDK; tag.async = true; tag.referrerPolicy = 'no-referrer';
      tag.onload = () => { win.clearTimeout(timer); win.PortOne?.requestIssueBillingKey ? done(win.PortOne) : fail(new Error('SDK')); };
      tag.onerror = () => { win.clearTimeout(timer); fail(new Error('SDK')); };
      doc.head.append(tag);
    }).catch(error => {
      loading = null;
      throw error;
    });
    return loading;
  }

  function draw() {
    const v = viewOf(open);
    $('thin').textContent = v.thin; $('bold').textContent = v.bold;
    $('price').textContent = v.price; $('price-label').textContent = v.label; $('price-row').hidden = !v.price;
    $('lead').textContent = v.lead;
    $('note').textContent = v.note || ''; $('note').hidden = !v.note;
    $('sums').replaceChildren(...v.sums.map(([term, text], i) => pair(term, text, i === v.sums.length - 1 ? 'sum is-now' : 'sum')));
    $('rows').replaceChildren(...v.rows.map(row => pair(row.term, row.text, 'row')));
    $('agree-text').textContent = v.agree; $('go').textContent = v.button; $('agree').checked = false;
    $('terms').hidden = !open.termsUrl; if (open.termsUrl) $('terms').href = open.termsUrl;
    $('until').textContent = `이 창은 ${clockWords(shut)}까지 열려 있습니다.`;
    doc.title = `${v.thin} ${v.bold} · SYNK SHIFT`;
    say(''); show('pay'); sync();
  }
  function pair(term, text, cls) {
    const box = doc.createElement('div'), dt = doc.createElement('dt'), dd = doc.createElement('dd');
    box.className = cls; dt.textContent = term; dd.textContent = text; box.append(dt, dd);
    return box;
  }

  /** 서버가 준 결과를 화면으로. 이용표 하나에는 카드 하나만 보낸다 */
  async function settle(data) {
    // 표가 이미 낸 결과는 그 뒤 첫 답까지만 쓴다
    const before = known;
    known = null;
    // 받아 온 카드를 전하지 못했어도 표가 이미 낸 결과는 잃지 않고 보인다(결과를 모른다고 기다리지 않는다)
    if (data.state === 'offline') return before ? end(before.state, before, true) : wait();
    if (data.state === 'ready' && last) {
      // 서버가 카드를 아직 받지 못했다(결제사에 카드를 확인하지 못했다). 누른 뒤 기다리는 동안에만, 틈을 늘려 가며 같은 카드를 다시 보낸다.
      // 같은 카드가 두 번 결제되지는 않는다
      if (resent < GAPS.length && now() < stop) {
        if (now() - answered < GAPS[resent]) return wait();
        resent += 1;
        // 마지막으로 저절로 보내는 카드는 보내기 전에 멈춘 것으로 적어 둔다. 그 답을 잃은 채 창을 새로 고쳐도 다시 보내지 않는다
        if (resent === GAPS.length) keep.set(tried, last, true);
        return send(last);
      }
      // 그래도 받지 못했으면 카드를 지우지 않고 멈춘다. 서버는 이 표로 처음 받은 이 카드만 이어서 받으니 「다시 등록하기」는 이 카드를 다시 보낸다.
      // 멈춘 것을 이 창의 기억에도 적어, 새로 고쳐도 누르시기 전에는 다시 보내지 않는다
      keep.set(tried, last, true);
      return end('unsent');
    }
    // 서버가 카드를 받아 결제를 시작했으면 답에 그 카드가 실려 온다. 결제사에 카드를 확인하는 동안의 기다림에는 카드가 없고,
    // 확인이 끊기면 서버가 같은 카드를 다시 달라고 하니, 그때는 창을 닫아도 된다고 하지 않고 남겨 둔 카드도 지우지 않는다
    if (data.state === 'waiting' && !data.card) return wait();
    // 서버가 보낸 카드의 결과를 말했거나 더는 보내지 않기로 했으니, 남겨 둔 카드를 지워 창을 새로 고쳐도 다시 보내지 않는다
    if (last) keep.set('');
    if (data.state === 'waiting') { heard = true; return wait(); }
    // 보낸 카드 없이 서버가 카드를 받지 못했다고 하면 「다시 등록하기」로 처음부터 연다
    if (data.state === 'ready') return end('unsent');
    // 열어 둔 시간이 지나 표를 열지 못한 채 받아 온 카드를 보냈으면 open이 없다. 그래도 서버가 정한 날짜와 카드를 바꿨는지를 그대로 말한다
    const told = { until: data.until, again: data.again, last: data.last, swapped: data.swapped };
    if (open) Object.assign(open, told);
    end(data.state, open || told);
  }
  async function wait() {
    stop ||= now() + LIMIT;
    end(heard ? 'waiting' : 'checking');
    while (now() < stop) {
      await new Promise(done => win.setTimeout(done, Math.min(3000, stop - now()))); // 끝 시각을 넘겨 쉬지 않는다
      if (now() >= stop) break; // 기다린 뒤마다 끝 시각을 다시 본다
      const data = await ask('look', { ticket }, Math.min(15000, stop - now()));
      if (data.state === 'waiting') {
        // 서버가 카드를 받은 것을 확인한 뒤에만(답에 그 카드가 실려 온다) 창을 닫아도 된다고 말하고 남겨 둔 카드를 지운다
        if (!heard && data.card) {
          heard = true;
          if (last) keep.set('');
          end('waiting');
        }
      } else if (data.state !== 'offline') return settle(data);
    }
    end(heard ? 'slow' : 'lost');
  }
  async function send(key) {
    last = key; busy = true; sync(); say('카드를 확인하고 있습니다.');
    stop ||= now() + LIMIT; // 기다리는 끝 시각은 처음 보낼 때 한 번만 정한다
    // 다시 보내는 요청도 그 끝 시각을 넘겨 기다리지 않는다
    if (now() >= stop) return end(heard ? 'slow' : 'lost');
    const data = await ask('card', { ticket, key }, Math.min(90000, stop - now()));
    answered = now(); // 다시 보낼 틈은 앞 카드의 답이 온 때부터 센다
    return settle(data);
  }
  /** 「다시 확인」과 「다시 등록하기」. 서버가 받지 못했다고 한 카드는 카드 창을 다시 열지 않고 그 카드를 다시 보낸다.
   *  결과를 모르는 카드는 결과를 묻기만 하고(서버가 받지 못했다고 하면 「다시 등록하기」로 멈춘다), 보낸 카드가 없으면 처음부터 연다 */
  async function again() {
    if (!last) return begin();
    if ($('end').dataset.state === 'unsent') {
      restart();
      end('checking');
      keep.set(tried, last);
      // 손으로 다시 보낼 때도 앞 카드의 답이 온 때부터 첫 틈만큼은 띄운다(같은 카드를 잇달아 보내지 않는다)
      const rest = answered + GAPS[0] - now();
      if (rest > 0) await new Promise(done => win.setTimeout(done, rest));
      return send(last);
    }
    stop = now() + LIMIT; resent = GAPS.length;
    end('checking');
    return settle(await ask('look', { ticket }, 15000));
  }
  async function card() {
    if (busy || !$('agree').checked) return;
    if (now() >= shut) return end('expired');
    // 휴대폰에서는 결제사 화면으로 넘어갔다 돌아온다. 그때 이 창의 기억을 읽지 못하면 등록을 마칠 수 없으니 먼저 확인한다
    const attempt = win.crypto.randomUUID();
    tried = attempt;
    if (!keep.set(attempt)) return say('브라우저가 이 사이트의 저장을 막고 있어 카드 등록을 마칠 수 없습니다. 쿠키 차단을 풀고 앱에서 다시 열어 주세요.', true);
    busy = true; sync(); say('카드 등록 창을 열었습니다.');
    let got;
    try {
      const pay = await sdk();
      // 결제사 스크립트를 기다리는 사이 열어 둔 시간이 지났으면 카드 창을 열지 않는다
      if (now() >= shut) return end('expired');
      const { storeId, channelKey, customerId, issueName } = open.issue;
      got = await pay.requestIssueBillingKey({ storeId, channelKey, billingKeyMethod: 'CARD', issueName, customer: { customerId },
        redirectUrl: `${win.location.origin}${win.location.pathname}?try=${attempt}` });
    } catch { got = null; }
    if (got === undefined) {
      // 휴대폰에서는 결제사 화면으로 넘어가며 답이 비어 온다. 넘어가는 동안 다시 눌러 새 시도를 만들지 않게 단추를 잠가 두고 시도도 남겨 둔다.
      // 한참 기다려도 넘어가지 않았을 때만 다시 누를 수 있게 한다
      say('결제사 화면으로 넘어가고 있습니다.');
      win.setTimeout(() => {
        if (!busy || $('pay').hidden) return;
        busy = false; sync();
        say('카드 등록 창이 열리지 않았습니다. 다시 눌러 주세요.', true);
      }, MOVE);
      return;
    }
    // 카드 열쇠는 글일 때만 받는다(배열은 글로 바뀌어 꼴 검사를 지나도 그대로 서버에 가지 않게)
    const key = got && !got.code && typeof got.billingKey === 'string' && CARD_KEY.test(got.billingKey) ? got.billingKey : '';
    // 받은 카드는 휴대폰에서 받아 온 카드처럼 서버가 답할 때까지 이 창의 기억에 남겨, 보내는 사이 창을 새로 고쳐도 그 카드를 보낸다
    keep.set(key ? attempt : '', key);
    if (!key) {
      // 이 창의 카드 창을 마치지 못했어도 같은 표를 연 다른 창에서 먼저 마쳤을 수 있다. 나간 돈이 없다고 말하기 전에 이 표의 지금 결과를 묻는다
      const data = got ? await ask('look', { ticket }, 15000) : { state: 'ready' };
      busy = false; sync();
      if (data.state === 'offline') return end('offline');
      if (data.state !== 'ready') return settle(data);
      return say(got ? windowWords(got.code, got.message) : '카드 등록 창을 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.', true);
    }
    restart();
    return send(key);
  }

  const restart = () => { stop = 0; resent = 0; heard = false; busy = false; };
  async function begin() {
    restart();
    // 이용표 없이 열렸거나 꼴이 틀린 이용표가 붙어 왔으면, 이 창에 남은 앞의 표(다른 계정의 것일 수 있다)를 지워 새로 고쳐도 그 표로 열지 않는다
    if (!ticket) { keep.drop(); return end('none'); }
    end('loading');
    // 이 표로 연 시도의 결과는 한 번 읽으면 지운다. 다만 받아 온 카드는 서버가 받을 때까지 남겨, 그사이 창을 새로 고쳐도 그 카드를 보낸다.
    // 결과가 아직 오지 않은 이 표의 시도(결제사 화면에서 뒤로 돌아와 새로 고친 때)와 다른 시도의 결과가 온 때에는 남긴 것을 그대로 둔다.
    // 다른 표로 열었으면 앞의 표의 기억을 지운다
    const held = back?.key ? back : null;
    if (held) {
      tried = held.attempt;
      keep.set(held.attempt, held.key, !!held.stop);
    }
    else if (back || !same) keep.set('');
    const asked = now(), data = await ask('open', { ticket }, 15000);
    if (data.ok) { open = data; $('test').hidden = !data.test; }
    // 연결이 끊긴 때에는 받아 온 카드를 그대로 두었다가 「다시 확인」에서 표를 다시 열고 잇는다
    if (data.state === 'offline') return end('offline');
    // 다시 보내기를 멈춘 카드는 표를 새로 열어도 저절로 보내지 않는다. 서버는 카드를 받아 본 표를 새로 연 쪽에 기다림(결제사에 확인하는 중), 닫힘(확인이 끊긴 뒤),
    // 표를 쓸 수 없다는 답(바뀜, 자리 없음, 나중에)으로 답해도 같은 카드는 아직 받을 수 있으니, 카드를 들고 묻는 길로 다시 물어 가른다.
    // 표가 정한 결과와 지난 시간(SETTLED)은 다시 물어도 그대로라 묻지 않는다. 그 물음이 끊겨 이미 들은 결과를 잃지 않게 한다(GL4)
    const latest = held?.stop && data.state !== 'ready' && !SETTLED.includes(data.state) ? await ask('look', { ticket }, 15000) : data;
    if (latest.state === 'offline') return end('offline');
    const result = back, other = stray;
    back = null; stray = false;
    // 받아 온 카드는 그사이 표가 끝났어도(시간이 지났거나, 닫혔거나, 다른 창에서 먼저 마쳤거나) 서버에 보낸다.
    // 서버는 이 계정의 카드인지 확인한 뒤, 쓸 수 없는 표로 온 카드는 거두지 않고 지울 목록에 넣는다
    if (held && data.state !== 'ready') {
      // 서버가 멈춘 카드를 다시 달라고 하면 멈춘 화면으로 두고(「다시 등록하기」를 누르셔야 보낸다), 확인하거나 결제하는 중이면 결과만 기다린다.
      // 끝난 표로 보내는 카드는 결제를 시작하지 않으니 멈춘 카드도 보내 지울 목록에 넣게 한다
      if (held.stop && !OVER.includes(latest.state)) {
        last = held.key; resent = GAPS.length; answered = now();
        return settle(latest);
      }
      known = latest.ok && OVER.includes(latest.state) ? latest : null;
      return send(held.key);
    }
    if (!data.ok) return end(data.state);
    if (data.state !== 'ready') return settle(data);
    // 열어 둔 시간은 서버에 물은 때부터 센다. 답이 늦게 와도 그만큼 늘리지 않는다
    shut = asked + data.leftMs;
    draw();
    // 다시 보내기를 멈춘 카드는 결과만 물은 뒤 멈춘 화면으로 둔다. 「다시 등록하기」를 누르셔야 보낸다
    if (held?.stop) {
      // 손으로 다시 보낼 때의 첫 틈은 앞 카드의 답이 온 때부터 센다. 새로 고친 창은 그때를 모르니 그보다 늦은 지금부터 센다
      last = held.key;
      answered = now();
      return end('unsent');
    }
    if (held) return send(held.key);
    if (result) say(windowWords(result.code, result.message), true);
    // 이 창에서 이 표로 연 시도가 아닌 결과다. 그 결제가 됐는지는 이 표로 알 수 없으니 나간 돈이 없다고 말하지 않는다
    else if (other && !fresh) say('카드 등록을 확인하지 못했습니다. 이미 결제된 것은 앱에 그대로 보입니다. 다시 눌러 주세요.', true);
    sdk().catch(() => {}); // 누르기 전에 미리 받아 둔다
  }

  $('agree').addEventListener('change', sync);
  $('go').addEventListener('click', card);
  $('again').addEventListener('click', again);
  // 같은 창에서 주소의 # 뒤만 바뀌면 문서를 새로 불러오지 않는다. 앞 표의 결제 정보로 카드를 넣지 않게 단추를 잠그고 새로 연다
  win.addEventListener('hashchange', () => { busy = true; sync(); win.location.reload(); });
  return begin();
}

if (typeof document !== 'undefined' && document.getElementById('pay')) start({ window, document });
