/* 솔리오 「오늘」의 사업 점검 읽기(2026-12-15, docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 3-3절 ③). DOM이 없다.
   사업 점검 엔진(본체 solio-ops-*.cjs)은 카드마다 제목과 여러 줄 설명을 글로 낸다. 설명은 건번호, 어디까지 보았는지 같은 고정 줄로 시작하고,
   「찾은 것이 없다」는 결과와 「자료를 채워 달라」는 안내도 카드로 온다. 이 모듈은 그 글을 목록 한 줄(제목, 둘째 줄, 오른쪽 값)과
   자세히의 머리 글, 표, 확인한 내용으로 가르고, 사람이 할 일이 아닌 카드를 가려낸다. 모르는 글은 고치지 않고 그대로 보인다.
   엔진의 글이 바뀌어 알아보지 못하게 되면 tests/solio-today-ops.test.mjs가 실제 엔진을 돌려 알린다 */
const str = v => (typeof v === 'string' ? v : v == null ? '' : String(v));
const flat = v => str(v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
const linesOf = v => str(v).split(/\r?\n/).map(s => s.trim()).filter(Boolean);

/* 사업 점검이 쓴 날짜(2026-12-14)와 달(2026-12)을 읽는 말(12월 14일, 12월)로. 올해가 아니면 해도 적는다.
   날짜 적는 법을 알려 주는 줄(「2026-12-14처럼 적으세요」), 파일 이름이 든 줄(「견적서.pdf」, 납품 파일 줄), 쉼표로 이은 보기 글은 그대로 둔다.
   없는 달과 날(2026-00-01, 1020-35-89)은 날짜로 읽지 않는다(카본 화면 검수 E2) */
const DAY_KEEP = /처럼|예\)|적으세요|적습니다|적어 주세요|\.[A-Za-z][A-Za-z0-9]{1,4}\b|\(\d[\d,]*바이트, [0-9a-f]{6,}\)/;
const DAY_END = '(?=$|[\\s)]|[.,](?![0-9A-Za-z])|[가-힣])';
const DAY_RE = new RegExp(`(^|[\\s(])(\\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])${DAY_END}`, 'g');
const MONTH_RE = new RegExp(`(^|[\\s(])(\\d{4})-(0[1-9]|1[0-2])${DAY_END}`, 'g');
export function dayWords(text, now = Date.now()) {
  const year = new Date(now).getFullYear(), yr = y => (Number(y) === year ? '' : `${y}년 `);
  return str(text).split('\n').map(line => (DAY_KEEP.test(line) ? line
    : line.replace(DAY_RE, (_, pre, y, m, d) => `${pre}${yr(y)}${Number(m)}월 ${Number(d)}일`)
      .replace(MONTH_RE, (_, pre, y, m) => `${pre}${yr(y)}${Number(m)}월`))).join('\n');
}

/* ── 할 일인가 ──
   누를 것(초안, 고르기)이 없는 막힌 카드 가운데 할 일이 아닌 결과: 찾은 것이 없다, 자료를 연결하거나 채워 달라, 아직 청구할 수 없다, 다음 안내가 필요 없다.
   모르는 종류와 모르는 글은 남긴다(새 점검이 말없이 사라지지 않게). 뺀 카드는 사업 점검 창에 그대로 있다 */
const CUSTOMER_PANEL = new Set(['customer-practice', 'customer-board', 'customer-style']);
const RESULT = Object.freeze({
  lead: t => /대상에서 제외했습니다$/.test(t),
  balance: (t, d) => (/견적 확인 필요$/.test(t) && /확정한 견적이 없어/.test(d)) || (/정산 확인$/.test(t) && !/^초과 입금 /m.test(d)),
  delivery: t => /목록을 입력하세요$/.test(t),
  wait: (t, d) => /안내를 멈췄습니다$/.test(t) && !/확인하세요|겹칩니다/.test(d),
  tax: (_t, d) => /대조할 자료가 없습니다/.test(d),
  faq: t => !/답을 확인해 주세요$/.test(t),
  work: (_t, d) => /^이번에 준비할 자료가 없습니다/.test(d),
});
export function opsTask(card) {
  const title = flat(card?.title), detail = str(card?.detail).trim(), kind = str(card?.kind);
  if (kind === 'shop' && /안내를 점검했습니다$/.test(title)) return false;
  // 주문 비서 칸 셋(답장 연습, 주문 한눈에 보기, 답장 말투)은 사업 점검 창에서 쓰는 체험, 요약, 설정이다. 할 일이 아니어서 오늘 줄로 세우지 않는다
  if (CUSTOMER_PANEL.has(str(card?.id))) return false;
  if (card?.blocked !== true) return true;
  if (/확인 결과$|자료를 연결하세요$/.test(title)) return false;
  return !(Object.hasOwn(RESULT, kind) && RESULT[kind](title, detail));
}
/* 오늘 급한 막힌 카드가 아니라 자료를 고치면 되는 것: 시트에 적은 값이 어긋난 문의와 견적. 초과 입금과 손님의 추가 요청은 오늘 그대로다 */
export function opsDataError(card) {
  if (card?.blocked !== true) return false;
  return (card.kind === 'lead' && str(card.id).startsWith('sales-')) || (card.kind === 'balance' && /(?:견적 확인 필요|번호를 확인하세요)$/.test(flat(card.title)));
}

/* ── 글 가르기 ── */
const REF = /^(?:건번호|자리번호) +(\S.*)$/;
/* 어느 카드에나 서는 줄(무엇을 어디까지 보았는지). 둘째 줄과 머리 글로 쓰지 않고 「확인한 내용」에만 둔다 */
const ROUTINE = /^확정 견적 \d+판|목록을 대조했습니다\.$|기준\. 원본과 공개 화면은 변경하지 않습니다\.$|고객 메시지 [\d,]+건을 살폈습니다|^개인 보관용 백업 |^목록에 없는 파일은 제외합니다|^직접 확인하지 않은 공유주소는/;
const MAIL_TIP = /^견적 비서에서 마지막으로 동기화한 메일입니다/;
const FACTS_MAX = 12, FILES_MAX = 8;
/* 엔진은 이름과 값 사이를 빈칸 둘로 띄운다(「카드거래 2행  파일 경로를 확인해 주세요」). 화면에서는 빈칸이 하나로 접히므로 쌍점으로 가른다 */
const sayLine = s => flat(str(s).trim().replace(/ {2,}/g, ': '));
const pickOf = (body, re) => { for (const s of body) { const m = re.exec(s); if (m) return m[1]; } return ''; };
const sizeWords = n => (n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : n >= 1024 ? `${Math.round(n / 1024)}KB` : `${n}바이트`);
const moneyWords = v => { const m = /^(-?\d+) KRW$/.exec(v); return m ? `${Number(m[1]).toLocaleString('ko-KR')}원` : v; };

/* 종류마다 알아보는 글. r: { title, line, meta, lead, table, body, facts, preview }. 알아보지 못하면 손대지 않는다 */
const READ = Object.freeze({
  /* 잔금: 확정한 견적, 받은 돈, 받을 돈을 표로 세우고 받을 돈을 줄 오른쪽에 보인다 */
  balance(r) {
    const total = pickOf(r.body, /^확정 합계 (.+)$/), paid = pickOf(r.body, /^환불과 취소를 뺀 입금액 (.+?) \([\d,]+건 대조\)$/) || pickOf(r.body, /직접 확인한 누적 입금액 (.+)$/);
    const due = pickOf(r.body, /^잔금 (.+)$/), over = pickOf(r.body, /^초과 입금 (.+) 확인 필요$/);
    if (total && paid && (due || over)) {
      r.table = [['확정한 견적', total], ['받은 돈', paid], [over ? '더 받은 돈' : '받을 돈', over || due]];
      r.meta = over || (/잔금/.test(r.title) ? due : '');
      r.lead = over ? '받은 돈이 확정한 견적보다 많습니다.' : '확정한 견적과 받은 돈을 맞춰 봤습니다.';
      if (over) r.line = r.lead;
      r.facts = r.body.filter(s => !/^확정 합계 |^환불과 취소를 뺀 입금액 |직접 확인한 누적 입금액 |^잔금 |^초과 입금 /.test(s));
      return;
    }
    const miss = r.body.find(s => /입금 기록을 확인하지 못했습니다\.$/.test(s));
    if (!miss) return;
    const tip = r.body.find(s => /받은 금액이 전혀 없을 때만/.test(s)) || '';
    r.line = miss;
    r.lead = [miss, tip].filter(Boolean).join(' ');
    r.facts = r.body.filter(s => s !== miss && s !== tip);
  },
  /* 빈자리: 자리와 순서를 표로, 남은 말을 머리 글로 */
  wait(r) {
    const when = r.body.find(s => /\d{1,2}:\d{2}~\d{1,2}:\d{2}$/.test(s));
    if (!when) return;
    const turn = pickOf(r.body, /^대기 (\d+번 .+)$/), until = pickOf(r.body, /^응답 기한 (.+)$/);
    const rest = r.body.filter(s => s !== when && !/^대기 \d+번 /.test(s) && !/^응답 기한 /.test(s));
    r.table = [['자리', when], ...(turn ? [['순서', turn]] : []), ...(until ? [['응답 기한', until]] : [])];
    r.line = turn ? when : rest[0] || when;
    r.lead = rest[0] || '';
    r.facts = rest.slice(1);
  },
  /* 납품: 보낼 파일을 표로, 손님께 갈 글은 따로 미리 보기로 */
  delivery(r, card) {
    const files = [], rest = [];
    for (const s of r.body) {
      const f = /^(.+) → (.+) \(([\d,]+)바이트, [0-9a-f]{6,}\)$/.exec(s), j = /^납품 +(\S+) +\S/.exec(s);
      if (f) { const size = sizeWords(Number(f[3].replace(/,/g, ''))); files.push([f[2], f[1] === f[2] ? size : `원래 이름 ${f[1]}, ${size}`]); } else if (j) r.ref = r.ref || j[1]; else rest.push(s);
    }
    if (files.length > FILES_MAX) files.splice(FILES_MAX - 1, files.length, ['그 밖에', `${files.length - FILES_MAX + 1}개`]);
    const first = rest.find(s => !ROUTINE.test(s)) || '', m = /^(.+?)님? 납품 (파일 [\d,]+개|문구 확인)$/.exec(r.title);
    if (m) r.title = `${m[1]}님 납품 ${m[2]}${/개$/.test(m[2]) ? (str(card.draft).trim() ? ' 보내기' : ' 확인하기') : '하기'}`;
    r.table = files;
    r.line = r.lead = first;
    r.facts = rest.filter(s => s !== first);
  },
  tax(r, card) {
    // 메일에서 찾은 결제 한 건: 날짜, 가맹점, 금액, 파일
    if (str(card.id).startsWith('receipt-') && r.body.length >= 3) {
      const [day, shop, amount] = r.body, money = moneyWords(amount);
      r.title = `${shop} 결제 확인`;
      r.line = `${day}, ${money}`;
      r.lead = '메일에서 찾은 결제입니다. 내 사업에 쓴 돈이 맞으면 정산에 넣어 주세요.';
      r.table = [['결제한 날', day], ['가맹점', shop], ['금액', money]];
      r.facts = r.body.slice(3);
      return;
    }
    const sum = r.body.find(s => /^미확인 [\d,]+행, 중복 의심 [\d,]+행$/.test(s));
    if (!sum) return;
    const [left, twice] = sum.match(/[\d,]+(?=행)/g).map(v => Number(v.replace(/,/g, '')));
    r.line = r.lead = [left && `짝을 찾지 못한 것 ${left}건`, twice && `겹쳐 보이는 것 ${twice}건`].filter(Boolean).join(', ') || '카드거래와 영수증이 모두 맞습니다.';
    const m = /^(.*월) 증빙 (\S+건) 대조$/.exec(r.title);
    if (m) r.title = left + twice ? `${m[1]} 증빙 ${left + twice}건 확인하기` : `${m[1]} 증빙 ${m[2]} 정리하기`;
    r.facts = r.body.filter(s => s !== sum);
  },
  /* 가게 안내: 고칠 곳 하나면 그 이름을 제목으로, 여럿이면 곳마다 한 줄 */
  shop(r) {
    const fixes = [], rest = [];
    let place = '';
    for (const s of r.body) {
      const m = /^(.+?)의 (.+?) {2}(.+) → (.+)$/.exec(s);
      if (m) fixes.push({ at: m[1].replace(/ \([^()]*번째 기록\)$/, ''), what: m[2], was: m[3], to: m[4] });
      else if (/^수정 위치 {2}/.test(s)) place = place || s.replace(/^수정 위치 +/, '');
      else rest.push(s);
    }
    if (!fixes.length) return;
    const one = fixes.length === 1 ? fixes[0] : null;
    r.title = one ? `${one.at} ${one.what} 고치기` : `가게 안내 ${fixes.length}곳 고치기`;
    r.line = one ? `지금 ${one.was}, 기준 ${one.to}` : fixes.slice(0, 3).map(f => `${f.at} ${f.what}`).join(', ');
    r.lead = '공개된 안내를 확인한 기준과 맞춰 봤습니다. 아래 글로 바꿔 주세요.';
    r.table = one ? [[`${one.at}에 보이는 글`, one.was], ['확인한 기준', one.to], ...(place ? [['고칠 곳', place]] : [])]
      : fixes.slice(0, FILES_MAX).map(f => [`${f.at} ${f.what}`, `${f.was} → ${f.to}`]);
    r.facts = rest;
  },
  /* 만들어 둔 자료: 첫 줄은 무엇을 만들었는지, 나머지는 그 내용이다 */
  work(r, card, at) {
    if (!/^work-\d+$/.test(str(card.id)) || card.blocked === true) return;
    const raw = str(card.detail).trim(), cut = raw.indexOf('\n');
    r.title = `${r.title} 저장하기`;
    if (cut < 0) return;
    r.line = r.lead = flat(dayWords(raw.slice(0, cut), at));
    r.preview = { label: '저장할 내용', text: raw.slice(cut + 1).trim() };
    r.facts = [];
  },
  /* 문의: 엔진의 기록 말투를 풀고, 메일 문의에 늘 붙는 안내는 쪽글로 뺀다 */
  lead(r) {
    const plain = s => s.replace(/^(.+일) 수신 기록을 확인했습니다\.$/, '$1에 받은 문의입니다.').replace(/^(.+일) 발신 기록을 확인했습니다\.$/, '$1에 마지막으로 연락했습니다.');
    const tip = r.body.find(s => MAIL_TIP.test(s)) || '';
    const body = r.body.filter(s => s !== tip).map(plain);
    r.tip = tip;
    r.body = body;
    r.line = r.lead = body.find(s => !ROUTINE.test(s)) || tip;
    r.facts = body.filter(s => s !== r.line);
  },
});
/* 초안 상자의 이름 */
export const OPS_DRAFT = Object.freeze({ balance: '안내문 초안', wait: '안내문 초안', delivery: '보낼 글 초안', shop: '바꿀 글', faq: '안내 글 초안' });
const NEEDS_REF = /^(?:견적|문의|취소자리|납품) 확인 필요$/;
/* 제목을 할 일의 이름으로(2026-12-15). 오늘의 줄은 모두 「~하기」로 끝난다. 여기서 알아보지 못한 제목은 엔진의 말 그대로 선다 */
const TITLE_DO = Object.freeze([
  [/^(.+)님 잔금 안내$/, '$1님께 잔금 안내하기'],
  [/^(.+)님에게 빈자리 안내$/, '$1님께 빈자리 안내하기'],
  [/^(.+)님에게 다시 연락하기$/, '$1님께 다시 연락하기'],
  [/^(.+)님 문의에 답변이 필요합니다$/, '$1님 문의에 답하기'],
  [/^(.+)님 응답 대기$/, '$1님 답 기다리기'],
  [/^(.+)님 기한 경과$/, '$1님 답 기한 지난 것 정하기'],
  [/^확인 대기 (.+)$/, '$1 문의 확인하기'],
  [/^(최신 원문|주문 원문) 확인 (.+)$/, '$2 $1 확인하기'],
  [/^(자주 묻는 질문 .+)의 답을 확인해 주세요$/, '$1의 답 확인하기'],
  [/^반복 질문 \S+ 중 (.+) 안내가 준비됐습니다$/, '자주 묻는 질문 $1 안내하기'],
  [/^(.+)(?:을|를) 확인하세요$/, '$1 확인하기'],
  [/^(.+)(?:을|를) 다시 확인하세요$/, '$1 다시 확인하기'],
  [/ 확인 필요$/, ' 확인하기'],
  [/ (정산|동의|예약금|결제|결제 메일) 확인$/, ' $1 확인하기'],
  [/^결제 메일 확인$/, '결제 메일 확인하기'],
]);
const doTitle = t => { for (const [re, to] of TITLE_DO) if (re.test(t)) return t.replace(re, to); return t; };

export function readOps(card, at = Date.now()) {
  const raw = str(card?.detail), kind = str(card?.kind);
  const cut = kind === 'delivery' ? raw.search(/(?:^|\n)문안 미리보기\n/) : -1;
  const all = linesOf(dayWords(cut < 0 ? raw : raw.slice(0, cut), at));
  const refLine = all.find(s => REF.test(s)) || '';
  const body = all.filter(s => s !== refLine);
  const first = body.find(s => !ROUTINE.test(s)) || '';
  const r = { title: flat(dayWords(card?.title, at)), line: first, lead: first, meta: '', table: [], body, facts: body.filter(s => s !== first),
    ref: refLine ? REF.exec(refLine)[1] : '', refLine, tip: '', preview: cut < 0 ? null : { label: '문안 미리보기', text: raw.slice(cut).replace(/^\n?문안 미리보기\n/, '').trim() } };
  if (Object.hasOwn(READ, kind)) READ[kind](r, card, at);
  // 「A04 확인 필요」는 무엇의 확인인지, 「견적 확인 필요」는 어느 건의 확인인지를 말한다
  if (kind === 'delivery' && /^\S+ 확인 필요$/.test(r.title) && r.title !== '납품 확인 필요') r.title = r.title.replace(/ 확인 필요$/, ' 납품 확인 필요');
  if (NEEDS_REF.test(r.title) && r.ref) r.title = `${r.ref} ${r.title}`;
  const facts = [...r.facts, ...(refLine ? [refLine] : [])].map(sayLine).filter(Boolean);
  if (facts.length > FACTS_MAX) facts.splice(FACTS_MAX - 1, facts.length, `그 밖에 ${facts.length - FACTS_MAX + 1}줄은 사업 점검에서 볼 수 있습니다.`);
  return { title: doTitle(r.title), line: sayLine(r.line), lead: sayLine(r.lead), meta: flat(r.meta), table: r.table.map(([a, b]) => [flat(a), flat(b)]), facts,
    said: r.body.filter(s => !ROUTINE.test(s)).map(sayLine).join('\n'), ref: refLine, tip: r.tip, preview: r.preview && r.preview.text ? r.preview : null };
}
