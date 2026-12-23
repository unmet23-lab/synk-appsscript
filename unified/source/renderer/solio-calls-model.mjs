/* 솔리오가 휴대폰 통화 녹음에서 손님이 물은 것을 읽는 일의 화면 글(2026-12-19 3판). DOM이 없다.
   본체(solio-phone-calls.cjs의 view)의 판 하나가 원천이다. 「내 가게」의 「전화 문의」 구역, 오늘 목록의 점검 봇 줄, 영업 봇 일지의 글만 정한다.
   판에는 상태와 수만 있다. 손님 번호, 받아쓴 글, 주제 줄은 오지 않는다.
   이 모듈의 고정 글에는 가운뎃점과 줄표를 쓰지 않는다 */

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const count = v => (Number.isSafeInteger(v) && v > 0 ? v : 0);

/* 켤 때 본 안내의 판. 본체(CALLS_CONSENT)와 같아야 켜진다(tests/solio-calls-model.test.mjs) */
export const CALLS_CONSENT = 2;

export const CALLS_TEXT = Object.freeze({
  name: '전화 문의',
  off: '꺼져 있습니다. 켜면 연락처에 없던 번호와의 통화 녹음을 이 PC에서 받아써, 손님이 자주 묻는 것에 맞춰 안내 글을 준비합니다.',
  open: '켜기', confirm: '이대로 켜기', close: '닫기', stop: '끄기',
  stopLead: '끄면 이 PC에 적어 둔 내용과 받아쓰기 파일도 함께 지웁니다. 다시 켜면 파일을 다시 내려받고 30일 안의 녹음을 처음부터 읽습니다.',
  read: '읽는 것', readLine: '갤럭시 자동 녹음 가운데 통화할 때 연락처에 없던 번호의 녹음입니다. 그 뒤에 저장한 번호도 저장 전 녹음은 읽습니다.',
  where: '받아쓰는 곳', whereLine: '이 PC 안에서만 받아씁니다. 녹음과 받아쓴 글을 어디로도 보내지 않습니다.',
  get: '내려받는 것', getLine: '휴대폰이 연결되면 받아쓰기 파일 약 190MB를 인터넷에서 한 번 내려받습니다. 몇 분 걸릴 수 있습니다.',
  keep: '남기는 것', keepLine: '손님이 물은 주제만 30일 동안 둡니다. 받아쓴 문장과 전화번호는 남기지 않습니다.',
  ready: '휴대폰 준비', readyLine: '갤럭시 휴대폰을 Windows와 연결하고, 전화 앱에서 통화 자동 녹음을 저장되지 않은 번호로 켜 주세요.',
  phone: '휴대폰', stt: '받아쓰기', heard: '최근 30일', wait: '기다리는 녹음',
  sttGet: '받아쓰기 파일을 내려받는 중입니다', sttBusy: '통화를 받아쓰는 중입니다',
  heardNone: '아직 받아쓴 통화가 없습니다',
  checking: '휴대폰 녹음을 찾아보는 중입니다.',
  lost: '이 PC의 전화 문의 기록을 읽거나 지우지 못했습니다. 다음 점검에서 다시 해 봅니다.',
  look: '내 가게에서 보기',
  onSaid: '전화 문의를 켰습니다. 휴대폰 녹음을 찾아봅니다.', offSaid: '전화 문의를 껐습니다.',
});
const PHONE = Object.freeze({
  ready: '연결되어 있습니다', getting: '연결되어 있습니다', 'no-stt': '연결되어 있습니다', 'stt-offline': '연결되어 있습니다', 'stt-space': '연결되어 있습니다', checking: '확인하는 중입니다',
  'no-link': '파일 탐색기에 보이지 않습니다', 'no-folder': '통화 녹음 폴더를 찾지 못했습니다', 'other-account': '이 PC의 다른 솔리오 계정이 읽고 있습니다',
  storage: '이 PC에 저장하지 못했습니다',
});
/* 받아쓰기 파일을 쓸 수 없는 까닭 */
const STT = Object.freeze({ 'no-stt': '이 PC에서 열리지 않습니다', 'stt-offline': '받아쓰기 파일을 내려받지 못했습니다', 'stt-space': '저장 공간이 모자라 내려받지 못했습니다' });
/* 본체가 거절한 까닭 */
const SIGNED_OUT = '로그인이 풀렸습니다. 다시 로그인해 주세요.';
const FAIL = Object.freeze({
  NOT_AVAILABLE: '지금은 켤 수 없습니다.',
  SIGN_IN_REQUIRED: SIGNED_OUT, LOGIN: SIGNED_OUT,
  AUTH_CHANGED: '로그인한 계정이 바뀌어 저장하지 않았습니다.',
  CONSENT: '안내가 바뀌었습니다. 다시 읽고 켜 주세요.',
  STORAGE: '이 PC에 저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
});
const FAIL_ELSE = '하지 못했습니다. 잠시 뒤 다시 눌러 주세요.';
export const callsFailSay = code => (typeof code === 'string' && Object.hasOwn(FAIL, code) ? FAIL[code] : FAIL_ELSE);

/* 켜 둔 계정이 손봐야 할 상태. 오늘 목록에 점검 봇의 줄로 선다 */
const TROUBLE = Object.freeze({
  'no-link': Object.freeze({ title: '휴대폰이 PC에 보이지 않습니다', line: '휴대폰에서 Windows와 연결을 켜 주세요.',
    lead: '휴대폰이 파일 탐색기에 보이지 않아 통화 녹음을 읽지 못하고 있습니다. 휴대폰에서 Windows와 연결을 다시 켜 주세요. 휴대폰이 잠들어 있으면 잠시 뒤 저절로 다시 보일 수 있습니다.' }),
  'no-folder': Object.freeze({ title: '휴대폰에서 통화 녹음을 찾지 못했습니다', line: '전화 앱에서 통화 자동 녹음을 켜 주세요.',
    lead: '휴대폰은 보이지만 통화 녹음 폴더가 없습니다. 전화 앱의 설정에서 통화 자동 녹음을 켜 주세요. 녹음이 한 통 생기면 다음 점검부터 읽습니다.' }),
  'no-stt': Object.freeze({ title: '이 PC에서 통화를 받아쓸 수 없습니다', line: '받아쓰기 프로그램이 열리지 않습니다.',
    lead: '받아쓰기 프로그램이 이 PC에서 열리지 않아 통화 녹음을 읽지 못하고 있습니다. 백신 프로그램이 막았는지 확인하고, 아니라면 솔리오를 다시 설치해 주세요. 녹음은 휴대폰에 그대로 있고, 열리면 30일 안의 녹음부터 읽습니다.' }),
  'stt-offline': Object.freeze({ title: '받아쓰기 파일을 내려받지 못했습니다', line: '인터넷 연결을 확인해 주세요.',
    lead: '통화를 받아쓰는 데 필요한 파일을 인터넷에서 내려받지 못했습니다. 인터넷이 연결되면 솔리오가 이어서 내려받습니다.' }),
  'stt-space': Object.freeze({ title: '저장 공간이 모자랍니다', line: '받아쓰기 파일 약 190MB를 둘 자리가 필요합니다.',
    lead: '이 PC의 저장 공간이 모자라 받아쓰기 파일을 내려받지 못했습니다. 자리를 비우면 솔리오가 이어서 내려받습니다.' }),
  'other-account': Object.freeze({ title: '휴대폰 녹음을 다른 계정이 읽고 있습니다', line: '이 PC의 다른 솔리오 계정이 읽고 있습니다.',
    lead: '이 PC의 휴대폰 통화 녹음은 처음 켠 솔리오 계정 하나만 읽습니다. 그 계정에서 전화 문의를 끄면 이 계정에서 읽을 수 있습니다.' }),
  storage: Object.freeze({ title: '전화 문의 기록을 저장하지 못했습니다', line: '다음 점검에서 다시 해 봅니다.',
    lead: '이 PC에 저장하지 못해 통화 녹음을 읽지 못하고 있습니다. 다음 점검에서 다시 해 봅니다.' }),
});

/* ── 「내 가게」의 「전화 문의」 구역 ──
   form: { open, busy, note, fail }. 꺼져 있으면 펼친 자리에 안내 표와 「이대로 켜기」가, 켜져 있으면 끄는 까닭 한 줄과 「끄기」가 선다 */
export function callsSection(snap, { form = null } = {}) {
  if (!isObj(snap)) return null;
  const base = { key: 'calls', title: CALLS_TEXT.name, rows: [], say: '', note: '', act: null, form: null };
  // 저장소 문제로 켰는지 껐는지 모를 때는 한 줄만 둔다. 방금 누른 단추의 실패 글은 그 아래에 남긴다(카본 A3)
  if (snap.ok !== true) {
    if (snap.code !== 'STORAGE') return null;
    const said = typeof form?.note === 'string' && form.note ? form.note : '';
    return { ...base, say: CALLS_TEXT.lost, ...(said ? { form: { fields: [], table: [], note: said, fail: form.fail === true, busy: form.busy === true, acts: [] } } : {}) };
  }
  const on = snap.on === true;
  if (form?.open === true) {
    const busy = form.busy === true, note = typeof form.note === 'string' ? form.note : '';
    return { ...base, say: on ? CALLS_TEXT.stopLead : '', act: { label: CALLS_TEXT.close, arg: 'calls:close', name: `${CALLS_TEXT.name} ${CALLS_TEXT.close}` },
      form: { fields: [], table: on ? [] : consentTable(), note, fail: form.fail === true, busy,
        acts: [on ? { label: CALLS_TEXT.stop, arg: 'calls:off', go: false } : { label: CALLS_TEXT.confirm, arg: 'calls:on', go: true }] } };
  }
  if (!on) return { ...base, say: CALLS_TEXT.off, act: { label: CALLS_TEXT.open, arg: 'calls:open', name: `${CALLS_TEXT.name} ${CALLS_TEXT.open}` } };
  const state = typeof snap.state === 'string' ? snap.state : 'checking', heard = count(snap.read), wait = count(snap.pending);
  const percent = Number.isInteger(snap.percent) && snap.percent >= 0 && snap.percent <= 99 ? ` ${snap.percent}%` : '';
  const stt = state === 'getting' ? CALLS_TEXT.sttGet + percent : STT[state] || (state === 'ready' && snap.busy === true ? CALLS_TEXT.sttBusy : '');
  return { ...base, act: { label: CALLS_TEXT.stop, arg: 'calls:open', name: `${CALLS_TEXT.name} ${CALLS_TEXT.stop}` },
    say: state === 'checking' ? CALLS_TEXT.checking : '',
    rows: [
      { k: 'phone', label: CALLS_TEXT.phone, text: PHONE[state] || PHONE.checking, ...(TROUBLE[state] && !STT[state] ? {} : { dim: true }) },
      ...(stt ? [{ k: 'stt', label: CALLS_TEXT.stt, text: stt, ...(STT[state] ? {} : { dim: true }) }] : []),
      { k: 'heard', label: CALLS_TEXT.heard, text: heard ? `통화 ${heard}통을 받아썼습니다` : CALLS_TEXT.heardNone, dim: true },
      ...(wait && (stt || state === 'ready') ? [{ k: 'wait', label: CALLS_TEXT.wait, text: `${wait}통`, ...(STT[state] ? {} : { dim: true }) }] : []),
    ] };
}
const consentTable = () => [[CALLS_TEXT.read, CALLS_TEXT.readLine], [CALLS_TEXT.where, CALLS_TEXT.whereLine], [CALLS_TEXT.get, CALLS_TEXT.getLine], [CALLS_TEXT.keep, CALLS_TEXT.keepLine], [CALLS_TEXT.ready, CALLS_TEXT.readyLine]];

/* ── 오늘 목록의 점검 봇 줄 ── 켜 둔 계정이 손봐야 할 상태일 때만 하나. 지문은 상태와 그 상태가 시작된 때(since)다.
   같은 일이 이어지는 동안 「나중에 하기」로 넘긴 줄은 다시 서지 않고, 풀렸다가 다시 생기거나 다른 상태로 바뀌면 다시 선다 */
export function callsTodayRow(snap) {
  if (!isObj(snap) || snap.ok !== true || snap.on !== true) return null;
  const t = TROUBLE[snap.state];
  const since = Number.isSafeInteger(snap.since) && snap.since > 0 ? String(snap.since) : '';
  return t ? { key: 'calls-' + snap.state, state: snap.state, title: t.title, line: t.line, lead: t.lead, fp: ['calls', snap.state, since] } : null;
}

/* ── 영업 봇 일지 ── 본체가 한 통 이상 받아쓰고 끝낸 마지막 회차. 같은 회차는 같은 때라 일지가 한 번만 적는다 */
export function callsJournalRow(snap) {
  const last = isObj(snap) && snap.ok === true && snap.on === true && isObj(snap.last) ? snap.last : null;
  const n = count(last?.n), at = last && Number.isFinite(last.at) && last.at > 0 ? last.at : 0;
  return n && at ? { b: 'guest', at, k: 'calls', n } : null;
}
export const callsJournalText = n => `휴대폰 통화 ${n}통을 이 PC에서 받아썼습니다.`;

/* 화면 글 검사용(가운뎃점, 줄표) */
export const allCallsStrings = () => [...Object.values(CALLS_TEXT), ...Object.values(PHONE), ...Object.values(STT), ...Object.values(FAIL), FAIL_ELSE,
  ...Object.values(TROUBLE).flatMap(t => [t.title, t.line, t.lead]), callsJournalText(3)];
