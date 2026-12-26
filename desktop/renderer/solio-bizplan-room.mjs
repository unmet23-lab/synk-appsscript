/* 솔리오 「사업계획서 원클릭」 가 한 장의 상태와 장면(시안 docs/디자인/솔리오_사업계획서_원클릭_20261201, 결정 12-01). DOM이 없다.
   api: window.synkDesktop.solioBizplan { snapshot(), act(action, args), dropFiles(files), onChanged(cb) }. 본체(main의 solio-bizplan.cjs)가 파일을 고르고 읽고 쓴다.
   화면은 경로를 보내지 않는다. 끌어 놓은 파일의 경로는 preload가 그 파일에서 직접 읽는다.
   장면 차례: 심사 중 → 처음 놓을 때(동의) → 못 읽는 파일 → 무료를 다 씀 → 받은 뒤 → 결과 → 놓기 전 */
import { bizplanOneClick, bizplanHumanItems, countWord, eunneun, iga, eul, reasonText, privacyLine, MARKS } from './office-bizplan-model.mjs';

const FREE_LIMIT = 3;
const pad = n => String(n).padStart(2, '0');
const stampOf = t => { const d = new Date(t); return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const sizeOf = b => (!Number.isFinite(b) ? '' : b < 1024 ? `${b}B` : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))}KB` : `${(b / 1024 / 1024).toFixed(1)}MB`);
const charsOf = n => Number(n || 0).toLocaleString('ko-KR');
const ADJ = ['', '', '두', '세', '네', '다섯'];
const extOf = name => (/\.([^.]+)$/.exec(String(name || '')) || [])[1]?.toLowerCase() || '';
// 본체가 아직 읽지 못하는 계획서 형식. 한글(.hwpx, .hwp)과 PDF는 12-02부터 읽는다(커밋 136276d545)
const LOCKED_EXT = new Set(['doc', 'docm']);

/* 무료 심사를 이미 쓴 실패의 꼬리. 회사 서버는 심사가 첫 답을 돌려준 때 무료 1번으로 세고, 서버가 직접 겪은 공급자 쪽 실패만 되돌린다(회사 서버 ee2a860f58).
   그래서 첫 답을 받은 뒤 멈추거나 끊기면 1번을 쓴다. 본체가 서버의 finish 답(counted)을 알림에 싣고, 남은 수는 판의 free로 말한다 */
export function usedFreeLine(free) {
  const left = Number.isInteger(free?.left) ? free.left : null;
  return '이미 심사가 시작돼 무료 심사 1번을 썼습니다.' + (left === null ? '' : left > 0 ? ` 남은 무료 심사는 ${left}번입니다.` : ' 무료 심사를 모두 썼습니다.');
}
/* 알림 code → 놓는 자리 아래 한 줄. 무료 심사를 썼는지(n.counted)를 함께 말한다. 서버에 닿기 전에 막힌 알림은 counted가 없어 「그대로」다 */
export function noticeText(n, free = null) {
  if (!n || !n.code) return '';
  const name = n.names?.[0] ? `「${n.names[0]}」` : '계획서';
  const used = n.counted === true;
  // 같은 까닭이라도 무료 심사를 썼으면 쓴 사실과 남은 수를, 아니면 그대로라고 말한다
  const tail = (keep = '무료 심사는 그대로입니다.') => (used ? usedFreeLine(free) : keep);
  switch (n.code) {
    // 글자 수를 다 센 때는 그 수를, 읽는 쪽이 20만 자에서 세기를 멈춘 한글 · PDF · 긴 Word는 넘은 선을 말한다. 어느 쪽이든 할 일을 붙인다
    case 'FREE_TOO_LONG': return Number.isFinite(n.chars) && n.chars > 0
      ? `무료 심사는 계획서 5만 자까지 받습니다. ${eunneun(name)} ${charsOf(n.chars)}자라 보내지 않았고, 무료 심사도 그대로입니다. 붙임 자료를 빼고 본문만 5만 자 안으로 줄여 다시 놓아 주세요.`
      : `무료 심사는 계획서 5만 자까지 받습니다. ${eunneun(name)} ${charsOf(n.over || 200000)}자가 넘어 세기를 멈췄고 보낸 것은 없습니다. 무료 심사도 그대로입니다. 붙임 자료를 빼고 본문만 5만 자 안으로 줄여 다시 놓아 주세요.`;
    case 'PLAN_FORMAT': return '계획서는 Word(.docx), 한글(.hwpx, .hwp), PDF, 마크다운(.md), 글(.txt) 파일을 놓아 주세요. 보낸 것은 없습니다.';
    // 한글 · PDF를 읽다가 막힌 까닭. 서버에 보내기 전이라 무료 심사는 그대로다(다시 검수 P1)
    case 'HWP_ENCRYPTED': case 'HWPX_ENCRYPTED': case 'PDF_ENCRYPTED': return `${name}에 암호가 걸려 열지 못했습니다. 암호를 풀고 다시 저장한 뒤 놓아 주세요. 보낸 것은 없습니다.`;
    case 'HWP_DISTRIBUTION': return `${eunneun(name)} 배포용 문서라 글을 꺼내지 못했습니다. 배포용으로 저장하기 전의 원본 파일을 놓아 주세요. 보낸 것은 없습니다.`;
    case 'PDF_SCANNED': return `${eunneun(name)} 종이를 스캔한 PDF라 글을 읽지 못했습니다. 글이 든 원본(Word나 한글 파일)을 놓아 주세요. 보낸 것은 없습니다.`;
    case 'PDF_LIMIT': return `${eunneun(name)} 쪽이 너무 많아 읽지 못했습니다. 계획서 부분만 따로 저장해 놓아 주세요. 보낸 것은 없습니다.`;
    case 'HWP_INVALID': case 'HWP_ENCODING': case 'HWPX_INVALID': case 'HWPX_UNSAFE': case 'PDF_INVALID': case 'PDF_ENCODING':
      return `${eul(name)} 읽지 못했습니다. 파일이 깨졌거나 낯선 방식으로 저장됐을 수 있습니다. 한글이나 Word에서 다시 저장한 뒤 놓아 주세요. 보낸 것은 없습니다.`;
    case 'PLAN_READ_ONLY': return '한글(.hwp) 파일, PDF, 서명된 문서에는 고친 문장을 바로 넣지 못합니다. 아래 「직접 정할 것」에 모은 고친 문장을 원본 파일에 직접 옮겨 주세요.';
    case 'PLAN_EMPTY': return `${name} 본문에서 글을 찾지 못했습니다. 글상자에만 쓴 양식이면 본문에 옮겨 주세요.`;
    case 'PLAN_READ': case 'PLAN_LOCKED': return `${eul(name)} 열지 못했습니다. 암호가 걸렸거나 다른 프로그램이 쓰는 중인지 봐 주세요.`;
    case 'CANCELLED': return `심사를 멈췄습니다. ${tail('무료 심사는 쓰지 않았습니다.')}`;
    case 'LOGIN': return `SYNK 로그인이 풀려 심사하지 못했습니다. 다시 로그인한 뒤 놓아 주세요. ${tail()}`;
    case 'NOT_CONFIGURED': return '무료 심사를 아직 열지 못했습니다. 준비되면 이 자리에서 바로 됩니다. 보낸 것은 없습니다.';
    case 'DAILY_LIMIT': return `오늘은 심사를 여러 번 열어 잠시 쉽니다. 내일 다시 놓아 주세요. ${tail()}`;
    case 'NETWORK': case 'TICKET': return used ? `SYNK 서버와 연결이 끊겨 심사를 마치지 못했습니다. 인터넷 연결을 본 뒤 다시 놓아 주세요. ${tail()}`
      : 'SYNK 서버에 닿지 못해 심사하지 못했습니다. 인터넷 연결을 본 뒤 다시 놓아 주세요. 무료 심사는 그대로입니다.';
    case 'BUSY': return '이미 심사하고 있습니다.';
    case 'SAVE': return '고친 파일을 저장하지 못했습니다. 원본 폴더에 쓸 수 있는지 봐 주세요. 원본은 그대로입니다.';
    case 'PLAN_CHANGED': return '계획서가 심사한 뒤에 바뀌었습니다. 바뀐 파일을 다시 놓으면 그 판으로 심사합니다.';
    case 'NOTHING': return '바꿀 문장이 없어 새 파일을 만들지 않았습니다.';
    case 'STALE_CONSENT':
    case 'CONSENT_CHANGED': return '동의하시는 사이 놓은 파일이 바뀌었습니다. 아래 새 목록을 보시고 다시 동의해 주세요. 보낸 것은 없습니다.';
    // 누름이 본체에 닿지 못했다. 보낸 것이 없으니 다시 놓으면 된다
    case 'VALUE': case 'NOT_AVAILABLE': return '심사를 시작하지 못했습니다. 계획서를 다시 놓아 주세요. 보낸 것은 없습니다.';
    case 'CONSENT_SAVE': return '동의하신 것을 이 PC에 저장하지 못해 심사를 시작하지 않았습니다. 저장 공간이 남아 있는지 보시고 다시 눌러 주세요. 보낸 것은 없습니다.';
    case 'FREE_USED_UP': return '';
    case 'JUDGES_FAILED': return used ? `심사위원이 답을 주지 못해 결과를 내지 못했습니다. ${tail()}` : '심사위원이 답을 주지 못해 심사로 세지 않았습니다. 무료 심사는 그대로입니다.';
    default: return `${reasonText(n.code, { provider: 'claude' }).replace(/다시 읽기로 다시 할 수 있습니다\.$/, '다시 놓으면 다시 심사합니다.')} ${tail('무료 심사는 쓰지 않았습니다.')}`;
  }
}

/* 고친 문장을 바로 넣지 못하는 계획서(한글 .hwp, PDF, 서명된 문서)의 결과 한 장: 받기 단추 대신 서는 글. 고친 문장은 「직접 정할 것」에 있다 */
function readOnlyLine(read) {
  if (read?.plan?.canSaveCopy !== false) return '';
  const what = read.plan.kind === 'pdf' ? 'PDF' : read.plan.kind === 'hwp' ? '한글(.hwp) 파일' : '서명된 문서';
  return `${what}에는 고친 문장을 바로 넣지 못해 새 파일을 만들지 않습니다. 고칠 문장은 아래 「직접 정할 것」에 모았습니다.`;
}

/* 받기 · 열기 · 폴더에서 보기 · 고르기가 실패했을 때 알림 줄의 글. 무료 심사와 상관없는 동작이라 횟수는 말하지 않는다 */
export function actText(code, action = '') {
  switch (code) {
    case 'OPEN': return '고친 파일을 열지 못했습니다. 파일을 옮기거나 지우지 않았는지 봐 주세요.';
    // 받기 · 고르기의 NOT_FOUND는 심사 기록이 없는 때다. 열기 · 폴더에서 보기는 받은 파일이 없는 때다(다시 검수 P2)
    case 'NOT_FOUND': return ['save', 'choose'].includes(action) ? '심사 결과를 찾지 못했습니다. 계획서를 다시 놓아 주세요.' : '고친 파일을 찾지 못했습니다. 「추천대로 고친 새 파일 받기」로 다시 받아 주세요.';
    case 'PLAN_MISSING': return '원본 계획서를 찾지 못했습니다. 옮겼다면 그 파일을 다시 놓아 주세요.';
    case 'VALUE': case 'NOT_AVAILABLE': return '이 PC에서는 지금 이 일을 할 수 없습니다.';
    default: return noticeText({ code }).replace(/ 무료 심사는 쓰지 않았습니다\.$/, '');
  }
}

/* 심사 중 걸음: 묶음 읽기, 평가 항목, 심사위원 둘. 본체의 진행(part/total/title)으로 지금 걸음을 고른다 */
function judgingSteps(busy) {
  const total = Number(busy?.total) || 0, part = Number(busy?.part) || 0;
  const chunks = total > 3 ? total - 3 : 0, data = (busy?.data || []).length > 0;
  const stepOf = () => {
    if (!total || busy?.stage === 'open') return 0;
    if (part <= chunks) return 0;
    if (part === chunks + 1) return 1;
    return part === chunks + 2 ? 2 : 3;
  };
  const now = stepOf();
  const lines = [
    chunks > 1 ? `계획서를 묶음 ${countWord(chunks)}로 나눠 ${data ? '회사 자료와 맞춰 ' : ''}읽습니다` : `계획서를 ${data ? '회사 자료와 맞춰 ' : ''}읽습니다`,
    '평가 항목마다 빠진 곳을 봅니다',
    '첫째 심사위원이 투자자의 눈으로 표시합니다',
    '둘째 심사위원이 공공기관 심사위원의 눈으로 표시합니다',
  ];
  return lines.map((text, i) => ({ text, state: i < now ? 'done' : i === now ? 'now' : 'wait',
    more: i === 0 && i === now && chunks > 1 && part > 0 ? `${part}/${chunks}` : i < now ? '마침' : '' }));
}

/* 장면. snap: main의 solioBizplan.snapshot() 답, ui: 방이 가진 화면 상태 */
export function solioBizplanScene(snap, ui = {}) {
  if (!snap) return { kind: 'loading' };
  if (snap.ok === false) {
    const say = snap.code === 'SIGN_IN_REQUIRED' ? 'SYNK ID로 로그인한 뒤 쓸 수 있습니다.' : snap.code === 'LAUNCHER_ONLY' ? '솔리오 PC 앱에서 쓸 수 있습니다.' : '지금은 AI 심사를 열지 못했습니다. 잠시 뒤 다시 열어 주세요.';
    return { kind: 'closed', head: 'AI 심사', say };
  }
  const free = snap.free && Number.isInteger(snap.free.left) ? snap.free : null;
  const view = snap.view || {}, read = view.read || null;
  const freeLine = free ? `무료 심사 ${free.left}번 남음` : '';
  const settings = ui.settings ? settingsScene(snap) : null;
  const base = { free, freeLine, settings, privacy: privacyLine('solio') };
  const planName = read?.plan?.name || '';
  if (snap.busy) {
    const b = snap.busy, steps = judgingSteps(b);
    return { ...base, kind: 'judging', crumb: { name: b.plan?.name || planName, when: '심사 중' },
      head: '심사위원 둘이 계획서를 읽고 있습니다.', sub: '3분쯤 걸립니다. 다른 방에 가셔도 심사는 이어집니다.',
      files: [b.plan ? { name: b.plan.name, meta: ['계획서', sizeOf(b.plan.size), b.plan.chars ? `${charsOf(b.plan.chars)}자` : ''].filter(Boolean).join(', ') } : null,
        ...(b.data || []).map(d => ({ name: d.name, meta: ['회사 자료', sizeOf(d.size)].filter(Boolean).join(', ') }))].filter(Boolean),
      steps, bar: steps.map(s => s.state), stop: { label: '멈추기', note: b.answered ? '이미 심사가 시작돼 멈춰도 무료 심사 1번을 씁니다' : '지금 멈추면 무료 심사는 쓰지 않습니다' } };
  }
  const empty = emptyScene(snap, base);
  // 동의가 없거나, 함께 보내는 회사 자료가 지난 동의 때와 달라졌으면(reconsent) 목록 전부를 다시 보이고 묻는다(사람 멘토 설계 2.2 1번)
  // 동의하셨지만 서버에 닿지 못해 시작하지 못한 목록(agreed)도 그 창에 둔다. 창이 닫히면 까닭이 뒤쪽 화면에만 남고 파일을 다시 놓아야 한다(2026-12-26)
  if (snap.pending && (!snap.consent || snap.pending.reconsent || snap.pending.agreed)) return { ...empty, crumb: { name: snap.pending.plan.name, when: '' }, consent: consentScene(snap.pending, free, snap.notice?.code === 'NETWORK' ? empty.notice.replace('다시 놓아', '다시 눌러') : empty.notice) };
  const n = snap.notice;
  // 못 읽는 형식(옛 Word)만 이 장면이다. 암호가 걸린 .docx 같은 PLAN_LOCKED는 놓는 자리 아래 알림으로 말한다(검수 B4)
  const lockedNames = n?.code === 'PLAN_LOCKED' ? (n.names || []).filter(x => LOCKED_EXT.has(extOf(x))) : [];
  if (lockedNames.length) {
    const names = lockedNames;
    return { ...base, kind: 'locked', crumb: { name: names[0] || '', when: '' },
      head: '옛 Word 파일(.doc)은 아직 읽지 못합니다.',
      sub: `${names.map(x => `「${x}」`).join(', ')} 파일은 보내지 않았고, 무료 심사도 그대로입니다.`,
      how: 'Word에서 「다른 이름으로 저장」을 눌러 Word 문서(.docx)로 저장해 놓아 주세요.',
      main: { label: '파일 고르기', act: 'pick' } };
  }
  const usedUp = n?.code === 'FREE_USED_UP' || (free && free.left === 0 && !read);
  if (usedUp && !ui.past) {
    return { ...base, kind: 'used-up', crumb: { name: planName, when: '' }, head: `무료 심사 ${free?.limit || FREE_LIMIT}번을 다 썼습니다.`,
      sub: '지난 심사 결과와 고친 파일은 그대로 볼 수 있습니다. 내 Claude나 ChatGPT 구독을 이어 내 사용량으로 계속 심사하는 길은 준비하고 있습니다.',
      main: read && ['ok', 'partial'].includes(read.status) ? { label: '지난 결과 보기', act: 'past' } : null,
      fine: '고친 파일 받기와 미리 보기는 무료 심사와 따로 셉니다. AI를 다시 부르지 않기 때문입니다.',
      // 마지막 무료 심사가 멈춤 · 끊김으로 끝나 다 쓴 때도 왜 끝났는지와 1번을 쓴 사실을 함께 말한다(검수 B1)
      notice: n?.code === 'FREE_USED_UP' ? '' : noticeText(n, free) };
  }
  const result = read && ['ok', 'partial'].includes(read.status) ? bizplanOneClick(view, { free }) : null;
  if (result && view.saved && snap.saved && !ui.back) {
    const s = snap.saved, fixes = result.fixes.filter(f => !f.kept);
    return { ...base, kind: 'saved', crumb: { name: planName, when: stampOf(view.saved.at || s.at) },
      head: '고친 파일을 만들었습니다.', sub: '원본 옆에 새 이름으로 두었습니다. 원본은 그대로입니다. 고친 판으로 다시 심사받으면 ✕가 얼마나 줄었는지 보여 드립니다.',
      file: { name: s.name, meta: ['원본 옆', sizeOf(s.size), `고친 문장 ${Math.max(0, fixes.length - (s.skipped || 0))}곳`].filter(Boolean).join(', ') },
      acts: [{ label: '파일 열기', act: 'open', main: true }, { label: '폴더에서 보기', act: 'reveal' }, ...(free?.left === 0 ? [] : [{ label: '고친 판으로 다시 심사받기', act: 'rescore' }])],
      note: free ? (free.left ? `다시 심사받으면 고친 판이 같은 길로 한 번 더 갑니다. 무료 심사 ${free.left}번 남음.` : '무료 심사를 다 써서 다시 심사는 하지 못합니다.') : '다시 심사받으면 고친 판이 같은 길로 한 번 더 갑니다.',
      diffs: fixes.map(f => ({ where: [f.where ? `${f.where} 장` : '', f.label].filter(Boolean).join(', '), from: f.from, to: f.to })),
      back: { label: '심사 결과 보기', act: 'back' }, notice: noticeText(n, free) };
  }
  if (result) {
    const fixes = result.fixes;
    return { ...base, kind: 'result', crumb: { name: planName, when: stampOf(read.at) }, id: read.id,
      head: result.head, sub: result.sub, tally: result.tally.map(([m, k]) => ({ mark: m, t: MARKS[m].t, n: k })), lab: result.lab,
      give: result.give ? { label: '추천대로 고친 새 파일 받기', act: 'save', line: result.give.line, detail: result.give.detail,
        preview: { label: ui.preview ? '미리 보기 접기' : `바꿀 문장 ${result.fixes.filter(f => !f.kept).length}곳 미리 보기`, open: !!ui.preview,
          rows: fixes.map(f => ({ key: f.key, where: [f.where ? `${f.where} 장` : '', f.label].filter(Boolean).join(', '), from: f.from, to: f.to, kept: f.kept,
            act: f.kept ? { label: '고친 문장으로 바꾸기', act: 'choose', arg: f.key + '|undo' } : { label: '그대로 두기', act: 'choose', arg: f.key + '|keep' } })) } }
        : { none: readOnlyLine(read) || '추천대로 바꿀 문장이 없습니다. 고칠 곳은 아래 「직접 정할 것」에 있습니다.' },
      todo: result.todo ? { line: result.todo.line, names: result.todo.names, label: ui.human ? '접기' : '여기서 하나씩 보기', open: !!ui.human,
        // 바꿔 넣지 못하는 문장(PDF · 한글 .hwp · 서명된 문서, Word에서 고칠 문장)은 원래 문장과 고친 문장 전문을 두 줄로 보인다. 손님이 옮겨 적을 곳이 여기뿐이다(검수 F1)
        items: result.human.map(h => (h.edit ? { key: h.k, say: h.say, then: '', from: h.quote, to: h.fix, on: ui.focus === h.k } : { key: h.k, say: h.say, then: h.then, on: ui.focus === h.k })) } : null,
      board: { label: ui.board ? '심사표 접기' : '심사표 보기', open: !!ui.board, cols: result.cols, rows: result.rows },
      fine: result.fine, again: { label: '다른 계획서 심사받기', act: 'pick' }, notice: noticeText(n, free), partial: read.status === 'partial' ? '계획서 일부 묶음을 읽지 못해 읽은 곳만 심사했습니다.' : '' };
  }
  if (read?.status === 'failed' && !n) return { ...empty, notice: noticeText({ code: read.reason || 'READ_FAILED', names: [planName] }) };
  return empty;
}
function emptyScene(snap, base) {
  return { ...base, kind: 'empty', crumb: null, head: '사업계획서를 놓으면 바로 심사합니다.',
    sub: '심사위원 둘이 일곱 항목에 ○ △ ✕를 매기고, 고친 문장을 넣은 새 파일을 만들어 드립니다. 평가 기준과 심사위원은 추천대로 정해 두었습니다.',
    drop: { title: '계획서 파일을 여기에 놓으세요', hint: '매출 장부 같은 회사 자료도 함께 놓으면 숫자까지 맞춰 봅니다.', main: { label: '파일 고르기', act: 'pick' },
      reads: [['읽는 파일', 'Word(.docx), 한글(.hwpx, .hwp), PDF, 마크다운(.md), 글(.txt). 계획서 하나에 5만 자까지 무료로 심사합니다. 한글(.hwp)과 PDF는 고친 새 파일 대신 고칠 문장을 보여 드립니다.'],
        ['아직 못 읽는 파일', '옛 Word(.doc). Word에서 「다른 이름으로 저장」을 눌러 Word 문서(.docx)로 저장해 넣어 주세요.']],
      tell: '놓으면 계획서가 SYNK 서버를 거쳐 Claude를 만든 회사로 갑니다. 처음 한 번은 보내기 전에 여쭙니다.' },
    notice: noticeText(snap.notice, base.free) };
}
/* why: 이 창이 덮는 알림 줄의 글. 누른 것이 막힌 까닭을 창 안에서도 말한다 */
function consentScene(p, free, why = '') {
  const files = [{ role: '계획서', name: p.plan.name, what: `본문 글 ${charsOf(p.plan.chars)}자 전부` }, ...(p.data || []).map(d => ({ role: '회사 자료', name: d.name, what: '계획서 숫자와 겹치는 줄부터, 짧은 파일은 전부' }))];
  const k = files.length;
  return {
    title: k === 1 ? '이 파일을 SYNK 서버를 거쳐 Claude를 만든 회사로 보냅니다.' : `이 ${ADJ[k] || countWord(k)} 파일을 SYNK 서버를 거쳐 Claude를 만든 회사로 보냅니다.`,
    path: ['이 PC', 'SYNK 서버', 'Claude를 만든 회사(Anthropic)'], files,
    promises: [
      `솔리오가 내는 무료 심사라 내 Claude 구독 사용량은 쓰지 않습니다. 이번 심사로 무료 ${free?.limit || FREE_LIMIT}번 가운데 1번을 씁니다.`,
      'SYNK 서버는 계획서를 AI 회사에 전하고 답을 받아 올 뿐 저장하지 않습니다.',
      '심사 결과와 고친 파일은 이 PC에만 남습니다.',
      'AI 회사가 받은 글을 다루는 법은 그 회사의 약관을 따릅니다.',
    ],
    why, skipped: (p.skipped || []).length ? `${p.skipped.map(x => `「${x}」`).join(', ')} 파일은 읽지 못해 보내지 않습니다.` : '',
    again: p.reconsent ? '지난번 동의 때와 함께 보내는 회사 자료가 달라져 다시 여쭙니다. 아래 목록이 이번에 보내는 파일 전부입니다.' : '',
    foot: '동의하면 같은 회사 자료로 심사할 때는 다시 묻지 않습니다. 회사 자료가 바뀌면 그때마다 다시 여쭙니다. 설정에서 언제든 거둘 수 있습니다.',
    cancel: { label: '그만두기', act: 'cancel' }, ok: { label: '동의하고 심사받기', act: 'consent' },
  };
}
function settingsScene(snap) {
  const c = snap.consent;
  const d = c ? new Date(c.at) : null;
  // 서랍 이름은 여는 단추(「심사 설정」)와 같다. 앱 공용 설정과 헷갈리지 않게 한다(GPT 2차 검수 GA9)
  return {
    title: '심사 설정', sub: '처음부터 추천대로 정해 두었습니다.',
    rows: [
      { name: '평가 기준', rec: '추천은 창업 지원사업 기준', say: '문제 인식, 현실성, 신뢰성, 시장성, 수익 구조, 팀 역량, 읽기 쉬움 일곱 항목으로 봅니다.' },
      { name: '표시 방식', rec: '추천은 세 단계', say: '○ 갖춤, △ 보완, ✕ 빠짐으로 보입니다.' },
      { name: '다른 회사 심사위원', rec: '추천은 부르지 않음', say: '무료 심사에는 Claude 심사위원 둘만 앉습니다. GPT 심사위원은 내 ChatGPT 구독을 이은 뒤 켤 수 있습니다.',
        pick: [{ label: '부르지 않음', on: true }, { label: 'GPT 심사위원도 부르기', on: false, locked: true }] },
      { name: '보내기 동의', say: c ? `${d.getMonth() + 1}월 ${d.getDate()}일에 동의하셨습니다. 계획서와 고른 자료는 SYNK 서버를 거쳐 Claude를 만든 회사로 갑니다.` : '아직 동의하지 않았습니다. 처음 계획서를 놓을 때 보내기 전에 여쭙니다.',
        act: c ? { label: '동의 거두기', act: 'revoke' } : null },
    ],
    close: { label: '닫기', act: 'settings-close' },
  };
}

/* 방: 판을 읽고, 본체 알림이 오면 다시 읽고, 누름을 본체 동작으로 옮긴다. 늦게 온 판은 버린다 */
export function createSolioBizplanRoom({ api = null, changed = () => {}, setTimer = globalThis.setTimeout, clearTimer = globalThis.clearTimeout } = {}) {
  let snap = null, gen = 0, poll = null, off = null, opened = false;
  const ui = { settings: false, preview: false, human: false, board: false, focus: null, past: false, back: false, acting: null, live: '', said: '' };
  const call = (name, ...a) => { try { return typeof api?.[name] === 'function' ? Promise.resolve(api[name](...a)) : Promise.resolve({ ok: false, code: 'NOT_AVAILABLE' }); } catch { return Promise.resolve({ ok: false, code: 'NOT_AVAILABLE' }); } };
  async function load() {
    const my = ++gen;
    const next = await call('snapshot');
    if (my !== gen || !opened) return;
    const was = snap?.busy;
    snap = next;
    if (was && !snap?.busy) { ui.back = false; ui.past = false; ui.live = snap?.view?.read ? '심사를 마쳤습니다.' : ''; }
    armPoll();
    changed();
  }
  // 심사하는 동안은 본체 알림이 없어도 2초마다 다시 읽는다(진행 걸음)
  function armPoll() { if (poll) clearTimer(poll); poll = null; if (opened && snap?.busy) poll = setTimer(() => { poll = null; void load(); }, 2000); }
  async function act(action, arg) {
    // 멈추기는 언제나 듣는다. 고르기 · 동의 부름은 본체가 표를 여는 동안(길면 20초) 끝나지 않는데, 화면은 이미 심사 중 장면과 멈추기를 보인다(검수 F4)
    // 그만두기도 그렇다. 동의를 누른 뒤 본체가 원본을 다시 읽는 사이에 눌러도 바로 창을 닫고 보내지 않는다(2026-12-26)
    if (['stop', 'cancel'].includes(action) && ui.acting) {
      if (action === 'cancel' && snap) { gen++; snap = { ...snap, pending: null, notice: null }; ui.said = ui.live = ''; changed(); }
      await call('act', action); await load(); return;
    }
    if (ui.acting && !['settings', 'settings-close', 'preview', 'human', 'board', 'focus', 'past', 'back'].includes(action)) return;
    switch (action) {
      case 'settings': ui.settings = true; changed(); return;
      case 'settings-close': ui.settings = false; changed(); return;
      case 'preview': ui.preview = !ui.preview; changed(); return;
      case 'human': ui.human = !ui.human; changed(); return;
      case 'board': ui.board = !ui.board; changed(); return;
      case 'focus': ui.human = true; ui.focus = arg || null; changed(); return;
      case 'past': ui.past = true; changed(); return;
      case 'back': ui.back = true; changed(); return;
      default: break;
    }
    const map = { pick: ['pick'], consent: ['consent'], cancel: ['cancel'], stop: ['stop'], revoke: ['revoke'], save: ['save'], open: ['open'], reveal: ['reveal'], rescore: ['rescore'], dismiss: ['dismiss'] };
    let res;
    ui.said = ui.live = '';
    ui.acting = action; changed();
    try {
      if (action === 'choose') { const [key, kind] = String(arg || '').split('|'); res = await call('act', 'choose', { key, kind }); }
      // 동의는 화면에 띄워 둔 목록의 지문과 함께 보낸다. 그사이 다른 놓기로 목록이 바뀌었으면 본체가 STALE_CONSENT로 돌려준다(2차 검수 GB1)
      else if (action === 'consent') res = await call('act', 'consent', { dataSignature: snap?.pending?.dataSignature });
      else if (map[action]) res = await call('act', ...map[action]);
      else return;
    } finally { ui.acting = null; }
    if (action === 'save' && res?.ok) { ui.back = false; ui.live = '고친 파일을 만들었습니다.'; }
    if (['pick', 'rescore'].includes(action)) { ui.back = false; ui.past = false; ui.preview = false; }
    if (res && res.ok === false && res.code !== 'CANCELLED' && action !== 'cancel') {
      ui.live = noticeText({ code: res.code }) || '';
      // 본체가 알림을 남기지 않는 동작(받기 · 열기 · 폴더에서 보기 · 고르기)은 까닭을 눈에 보이는 알림 줄에도 둔다(검수 F3)
      if (['save', 'open', 'reveal', 'choose'].includes(action)) ui.said = actText(res.code, action);
      // 동의하는 사이 놓인 파일이 바뀌었으면 아래 load()가 새 목록으로 다시 묻는다. 까닭은 알림 줄에 둔다
      if (action === 'consent' && (res.code === 'STALE_CONSENT' || res.code === 'CONSENT_CHANGED')) ui.said = ui.live;
    }
    await load();
    if (['pick', 'consent', 'rescore'].includes(action)) tell(res);
  }
  async function drop(files) {
    if (ui.acting || snap?.busy) return;
    // 화면이 받은 FileList는 앱의 다리를 건너면 빈 값이 된다. 배열로 펴서 건넨다(2026-12-26)
    const given = [...files || []];
    let res;
    ui.acting = 'drop'; ui.back = false; ui.past = false; ui.said = ui.live = ''; changed();
    try { res = await call('dropFiles', given); } finally { ui.acting = null; }
    await load();
    tell(res);
  }
  /* 본체가 알림을 남기지 않고 돌려보낸 일도 조용히 지나가지 않는다. 본체가 남긴 까닭이 있으면(파일 이름이 든다) 그 말을 그대로 둔다 */
  function tell(res) {
    if (!opened || ui.said || res?.ok !== false || res.code === 'CANCELLED') return;
    const sc = solioBizplanScene(snap, ui);
    if (!('notice' in sc) || sc.notice) return;
    ui.said = ui.live = noticeText({ code: res.code });
    changed();
  }
  return {
    open() { if (opened) return; opened = true; if (typeof api?.onChanged === 'function') { try { off = api.onChanged(() => { void load(); }); } catch { off = null; } } void load(); },
    close() { opened = false; gen++; if (poll) clearTimer(poll); poll = null; try { off?.(); } catch {} off = null; },
    /* 첫 화면의 「한 번에 처리」 카드에서 연 그 줄(bizplanTodoItems의 run.bizplan.open) */
    // 첫 화면 카드에서 온 줄은 결과 한 장의 그 줄로 바로 간다. 받은 뒤 화면 · 무료를 다 쓴 화면 · 설정 칸에 막히지 않는다(검수 B2)
    focus(key) { ui.human = true; ui.focus = typeof key === 'string' ? key : null; ui.back = true; ui.past = true; ui.settings = false; changed(); },
    refresh: load, act, drop,
    get snap() { return snap; },
    get ui() { return { ...ui }; },
    scene() {
      const sc = solioBizplanScene(snap, ui), said = ui.said && 'notice' in sc, why = sc.consent ? (said ? ui.said : sc.consent.why) : '';
      return { ...sc, ...(said ? { notice: ui.said } : {}), ...(sc.consent ? { consent: { ...sc.consent, why } } : {}), acting: ui.acting, live: (ui.live && why) || ui.live };
    },
    humanItems: () => bizplanHumanItems(snap?.view),
  };
}
