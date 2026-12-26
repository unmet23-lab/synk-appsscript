'use strict';

// 「보내기」를 누른 답장의 장부. 견적 비서 금고(work.sqlite)의 표 셋이고, 받는 주소와 글은 다른 표처럼 암호화한다.
// replies는 손님 글마다 한 줄이다. 줄의 열쇠(id)를 메일함과 그 글로 만들어, 두 번 눌러도 앱을 다시 켜도 같은 글에 두 번 나가지 않는다.
//   queued   눌렀다. 아직 되돌릴 수 있다
//   sending  메일 서버에 글을 넘기기 바로 앞에 적는다
//   sent     서버가 받았다고 했다
//   failed   나가지 않은 것이 분명하다. 다시 누를 수 있다
//   unknown  넘긴 뒤 답이 끊겼다. 스스로 다시 보내지 않고 사장님이 정한다
// 어찌 되었는지 정해지지 않은 답장(queued, sending, unknown)은 한 대화에 하나뿐이다. 그사이 손님이 새 글을 보내도, 원래 메일이 지워지거나 그 대화가 닫혀도 그 답장이 남아 정하실 때까지 대화를 맡는다.
//
// tries는 누를 때마다 한 줄이다(token). 보낸 글 번호(mail), 함께 적은 견적(quote), 그 누름이 나갔는지(fate)를 따로 적는다. 다시 누르면 새 줄이라 늦게 닿은 앞의 되돌리기나 보내기는 듣지 않고,
// 안 간 줄 알았던 앞의 편지가 뒤늦게 보낸메일함에 보여도 어느 누름의 것인지 안다. 그러면 그 글은 답한 것으로 닫고 새로 누른 것은 보내지 않는다.
//   fate  '' 아직 모른다   sent 나갔다   lost 나가지 않았다
//   kept  1  그 견적이 가게 장부에 있다   0  거뒀다. 나갔는데 거둔 견적은 되살리고(back), 나가지 않았는데 남은 견적은 거둔다(spare)
// covers는 한 번 누른 답장이 답하는 글들이다: 누르신 글과, 함께 닫기로 한 같은 글.
//
// 표 asks에는 아직 답하지 않은 손님 글을 담는다. 금고의 대화에는 한 줄 발췌만 남아, 그것만으로는 품목과 날짜를 읽거나 답을 쓸 수 없다.
// 답하기 전에 글이 둘 이상 왔으면 모두 담는다. 마지막 글만 보면 앞에서 하신 문의가 사라진다(문의 뒤에 온 「생크림으로요」, 글 없이 사진만 붙인 편지).
// 덧붙인 말은 그 글만 보아서는 문의인지 모르므로 훑는 동안에는 사람이 보낸 최근 글을 모두 담고, 답했거나 문의가 아니면 끝날 때 지운다. 견적 비서 창에는 주지 않는다.
//
// 표 drafts에는 사장님이 고쳐 적었지만 나가지 않은 글과, 적어 주신 한 개 값을 담는다. 앱을 껐다 켜도 그대로 돌려 드린다. 누르면 그 글은 누름이 맡고, 되돌렸거나 못 보냈으면 여기로 돌아온다.
// 그사이 손님이 새 글을 보내면 적던 글은 새 글로 옮겨 두고(late) 다시 보시게 한다. 받는 분이 다르면 옮기지 않는다. 값은 앞 글의 상품에 적은 것이라 옮기지 않는다.
const { randomBytes, randomUUID } = require('node:crypto');
const { headerAddresses, fault, textValue, latestBody, asksSomething } = require('./estimate-domain.cjs');
const { addressOK, bodyOK, mailId, replySubject, LIMIT } = require('./mail-letter.cjs');
const { guestAsk, says } = require('./solio-copy-read.cjs');

const KEEP = 90 * 86400000, FRESH = 60 * 86400000, OLD = 10 * 60000, WORDS = 2000, READ = 5;
const SCHEMA = `CREATE TABLE IF NOT EXISTS replies(id TEXT PRIMARY KEY,box TEXT NOT NULL,thread TEXT NOT NULL,same TEXT NOT NULL,state TEXT NOT NULL,code TEXT NOT NULL,token TEXT NOT NULL,at INTEGER NOT NULL,upto INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS reply_same ON replies(same);
  CREATE INDEX IF NOT EXISTS reply_thread ON replies(thread);
  CREATE TABLE IF NOT EXISTS tries(token TEXT PRIMARY KEY,reply TEXT NOT NULL,box TEXT NOT NULL,mail TEXT NOT NULL,quote TEXT NOT NULL,kept INTEGER NOT NULL,fate TEXT NOT NULL,begun INTEGER NOT NULL,at INTEGER NOT NULL,v BLOB NOT NULL);
  CREATE INDEX IF NOT EXISTS try_mail ON tries(box,mail);
  CREATE INDEX IF NOT EXISTS try_quote ON tries(quote);
  CREATE TABLE IF NOT EXISTS covers(token TEXT NOT NULL,id TEXT NOT NULL,box TEXT NOT NULL,thread TEXT NOT NULL,evidence TEXT NOT NULL,upto INTEGER NOT NULL,PRIMARY KEY(token,id));
  CREATE INDEX IF NOT EXISTS cover_thread ON covers(box,thread);
  CREATE TABLE IF NOT EXISTS asks(id TEXT PRIMARY KEY,box TEXT NOT NULL,thread TEXT NOT NULL,at INTEGER NOT NULL,shut INTEGER NOT NULL DEFAULT 0,v BLOB NOT NULL);
  CREATE INDEX IF NOT EXISTS ask_box ON asks(box);
  CREATE INDEX IF NOT EXISTS ask_thread ON asks(thread);
  CREATE TABLE IF NOT EXISTS drafts(id TEXT PRIMARY KEY,box TEXT NOT NULL,thread TEXT NOT NULL,at INTEGER NOT NULL,v BLOB NOT NULL);
  CREATE INDEX IF NOT EXISTS draft_box ON drafts(box);`;

// 사람이 읽지 않는 주소
const SILENT = /^(?:(?:no|not|do[-_.]?not)[-_.]?reply|mailer[-_.]?daemon|postmaster|bounces?|notifications?)(?:$|[-_.+\d])|[-_.+](?:no[-_.]?reply|bounces?)$/i;
const NOT_A_PERSON = ['outgoing', 'draft', 'excluded', 'copied', 'bulk', 'automatic', 'generated', 'possibleSelf', 'directionUncertain', 'unreadable', 'uncertain'];
// 답장을 어디로 보내는가. 보낸 사람이 한 사람으로 분명할 때만 낸다. 광고, 자동 답장, 함께 받은 편지, 내 주소에는 내지 않는다
function envelopeOf(m, account) {
  if (!m || NOT_A_PERSON.some(k => m[k])) return null;
  const from = headerAddresses(m.from), back = headerAddresses(m.replyTo);
  if (from.length !== 1 || back.length > 1 || m.replyTo && !back.length) return null;
  const address = back[0] || from[0];
  if (address === String(account || '').trim().toLowerCase() || !addressOK(address) || SILENT.test(address.split('@')[0])) return null;
  const parents = (Array.isArray(m.parents) ? m.parents : []).filter(mailId);
  return {
    address, name: textValue(address === from[0] ? m.senderName : m.replyName, 60),
    messageId: mailId(m.messageId) ? m.messageId : '',
    // 첫 글과 가까운 글 아홉이면 대화로 묶기에 넉넉하다
    parents: parents.length > 10 ? [parents[0], ...parents.slice(-9)] : parents,
  };
}

// 앞 글을 뺀 이번 글 전체. ask는 묻는 말이 있는가이고, order는 묻지 않아도 가게에 부탁하는 글로 보이는가다. 낱말로 못 알아본 글은 복사한 문의를 가리는 눈(solio-copy-read.cjs)으로 한 번 더 본다.
// 주문을 적는 말은 끝이 없다. 제목에 문의라고 적으셨거나, 사거나 하겠다고 정하신 말(buys)이 있거나, 받을 때와 함께 수량이나 정하신 말(하려고 합니다)이 있거나, 때나 수량을 적고 물건 이름으로 맺으셨으면(named) 낱말을 몰라도 부탁으로 본다. 잘못 세운 카드는 한 번 눌러 끝내시면 되지만 지운 주문은 아무도 모른다
// whole은 다 읽었는가다. 서비스가 앞부분만 주었거나(미리보기) 읽지 못한 데가 있으면 짧아도 다 읽은 것이 아니다. 글 없이 파일만 붙인 편지는 읽을 글이 없으니 다 읽은 것이고, files가 열어 보시라고 알린다
const ORDER = /주문|예약|구매|구입|신청|의뢰|견적|제작|맞춤|픽업|수령|찾으러|찾을게|받을게|가져갈|갈게요|배송|택배|포장|시안|인쇄|번역|촬영|청소|수리|설치|수강|상담|방문|맡기|맡길|필요|사고\s*싶|\b(?:would like|want|place|make) (?:to )?(?:an? )?(?:order|buy|book|reserv|purchase)/iu, SETTLED = /게요|겠습니다|겠어요|려고|고자|결정|정했|하나|둘/u;
/* 사거나 하겠다고 정하신 말(「하나 사겠습니다」, 「1호로 할게요」). 「제가 할게요」, 「연락 하겠습니다」처럼 보내신 분이 하실 일은 아니다 */
const BUYS = /(?<![가-힣])(?:(?:사|받으|맞추|고르)(?:려고|려구|려는|려\s?[합해]|고자|겠[습어])|(?<!잘\s?)살[게께래]요|(?:받을|맞출|고를)[게께래]요)|골랐|로\s?(?:결정했|정했)/u;
const DOES = /(?:제가|저희가|그렇게|이렇게|그리|잘|꼭|다시|먼저|나중에|이따|빨리|얼른|곧|바로|열심히|조심히?|(?:연락|전화|통화|문자|답장|답변|회신|확인|검토|참석|참고|발송|전달|제출|공유|처리|안내|감사|노력|최선|양해|수고|준비|반영|진행|송금|입금|이체|보고|협조|응원|기도|생각|말씀|인사|공부|정리|마무리|출근|퇴근|출발|도착)[을를은도]?)$/u;
const buys = text => BUYS.test(text) || [...text.matchAll(/(\S{1,20}?)(?:\s+|(?<=로))(?:하겠[습어]|할[게께래]요|하려[고구])/gu)].some(m => !DOES.test(m[1]));
/* 물건 이름으로 맺으신 글(「내일 두 시에 딸기 케이크요」, 「토요일 꽃다발」). 움직임이나 인사로 맺은 말, 알림의 제목은 아니다 */
const VERBAL = /[아어여해세네데나까지죠고구든래게걸군에예와워봐봬뵈줘져겨려셔돼가서라러]$/u, CLOSED = /(?:[다요죠까네음슴임됨게고서며면지니라자냐나래어아해야에로은는을를이가도만중전후뒤길기]|안내|공지|알림|소식|회의|미팅|약속|모임|일정|자료|보고서?|결과|완료|발행|휴[무가]|마감|이벤트|행사|세일|뉴스|레터|초대장?|참석|영수증|명세서|계산서|청구서|고지서|내역|확인|승인|로그인|인증|번호|코드|점검|업데이트|출시|오픈|날씨|[파화]이팅|출근|퇴근|아침|점심|저녁|밤|하루|주말|오늘|내일)$/u;
function named(text) {
  const end = text.replace(/[\s.!~^♡ㅎㅋㅠㅜ)]+$/u, ''), said = /(?:이요|이에요|예요|이용|요)$/u.exec(end), word = /[가-힣A-Za-z0-9]+$/u.exec(said ? end.slice(0, said.index) : end)?.[0];
  return !!word && text.length <= 300 && !(said ? VERBAL : CLOSED).test(word);
}
function wordsOf(m) {
  const text = latestBody(m.text, m.senderName, true), ask = !!text && asksSomething(text), files = m.hasAttachments === true;
  return { at: m.at, text: text.slice(0, WORDS), whole: text.length <= WORDS && !m.readingReason && (!text && files || !m.partialBody && m.bodySource !== 'snippet'),
    files, ask, order: ask || ORDER.test(text) || ORDER.test(m.subject || '') || /문의/.test(m.subject || '') || says(text, '때') && (says(text, '수') || SETTLED.test(text)) || buys(text) || (says(text, '때') || says(text, '수')) && named(text) || !!guestAsk(text) };
}

/* 금고(estimate-store.cjs)가 넘기는 것
     target(대화 번호)    지금 답할 대화 {thread, box, to, source, since, same, asks}. 답할 대화가 아니면 null. since는 우리가 마지막으로 편지를 보낸 때, asks는 묻는 말이 있는 글인가다
     waiting()            답할 대화 모두(최신부터)
     current(번호)        끝나지 않은 대화의 마지막 손님 글 {source: 원문의 번호, since, to: 답장 받을 주소}. 끝난 대화면 null
     quotes()             견적 비서에서 셈해 둔 견적(최신부터)
     close(번호, 근거)    답한 것으로 적는다. 그사이 새 글이 왔으면 그대로 둔다 */
function createOutbox({ db, seal, unseal, transaction, fingerprint, target, waiting, current, quotes = () => [], close, boxById, saveBox, now }) {
  const byId = id => db.prepare('SELECT * FROM replies WHERE id=?').get(id), tryOf = token => db.prepare('SELECT * FROM tries WHERE token=?').get(String(token || ''));
  const inside = t => unseal('try:' + t.token, t.v), fill = (token, value) => db.prepare('UPDATE tries SET v=? WHERE token=?').run(seal('try:' + token, value), token);
  const keyOf = (box, source) => fingerprint(['reply', box, source]);
  const mailOf = (box, id) => fingerprint(['reply-mail', box, id]);
  const coversOf = token => db.prepare('SELECT * FROM covers WHERE token=?').all(token);
  function put(r) {
    db.prepare(`INSERT INTO replies(id,box,thread,same,state,code,token,at,upto) VALUES(?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET box=excluded.box,thread=excluded.thread,same=excluded.same,state=excluded.state,code=excluded.code,token=excluded.token,at=excluded.at,upto=excluded.upto`)
      .run(r.id, r.box, r.thread, r.same, r.state, r.code, r.token, r.at, r.upto);
  }
  const cancelled = () => fault('CANCELLED', '되돌렸거나 이미 끝난 답장이에요.');
  /* 지금 누른 답장. 앞서 누른 것이 그사이 간 것으로 드러났으면 그렇게 알린다 */
  function mine(token, state) {
    const t = tryOf(token), r = t && byId(t.reply);
    if (r && r.token === t.token && r.state === state) return { r, t, v: inside(t) };
    if (r?.state === 'sent' && r.token !== t.token) throw fault('EARLIER', '앞서 보낸 답장이 이미 간 것으로 확인돼 다시 보내지 않았어요.');
    throw cancelled();
  }
  const LOOSE = "SELECT * FROM replies WHERE state IN ('queued','sending','unknown')";
  /* 어찌 되었는지 정해지지 않은 답장을, 그 답장이 맡은 글과 대화마다 찾아 준다 */
  function undecided() {
    const found = new Map();
    for (const r of db.prepare(LOOSE).all()) for (const { id, thread } of coversOf(r.token)) { found.set(id, r); found.set(thread, r); }
    return found;
  }
  function settledFirst(held, ...keys) {
    const r = keys.map(k => held.get(k)).find(Boolean);
    if (r?.state === 'unknown') throw fault('UNSURE', '앞서 누른 답장이 나갔는지 먼저 확인해 주세요.');
    if (r) throw fault('ALREADY', '지금 보내고 있는 답장이에요.');
  }
  // 누를 때 본 글이 지금도 그 대화의 마지막 글인가. 함께 닫을 같은 글도 본다
  function still(list) {
    for (const { thread, evidence } of list) {
      const t = target(thread);
      if (!t) throw fault('ANSWERED', '다른 곳에서 답장했거나 메일함에서 상태가 바뀐 문의예요.');
      if (t.thread.evidenceId !== evidence) throw fault('CHANGED', '그사이 손님이 새 글을 보냈어요. 다시 확인해 주세요.');
    }
  }
  /* 그 누름이 나갔는지 적는다. 정해지면 보낸 글과 손님 글은 더 쓸 데가 없어 지운다. 다음에 올 답을 알아볼 받는 분과 여쭌 말, 맡아 둔 견적만 남긴다 */
  function decide(t, fate) {
    const { to, asked, order } = inside(t);
    fill(t.token, { to, asked, order });
    db.prepare('UPDATE tries SET fate=? WHERE token=?').run(fate, t.token);
  }
  /* 그 누름이 나갔다. 안 간 줄 알았거나 그 뒤에 다시 누르셨어도 그 글은 답한 것으로 닫고, 아직 넘기지 않은 새 누름은 보내지 않는다.
     답한 때는 넘기기 시작한 때(begun)다. 나갔는지 나중에 알았어도 누를 때 본 글(upto) 뒤에 온 손님 글은 아직 답하지 않은 글이다 */
  function went(t, code) {
    const r = byId(t.reply), at = t.begun || now();
    decide(t, 'sent');
    // 거두면서 맡겨 둔 주문이 없으면(연결을 지웠다 다시 이은 메일함) 되살릴 것도 없다
    if (!inside(t).order) db.prepare('UPDATE tries SET kept=1 WHERE token=?').run(t.token);
    if (r?.state === 'sent') return;
    if (r?.state === 'queued' && r.token !== t.token) decide(tryOf(r.token), 'lost');
    for (const c of coversOf(t.token)) {
      const own = byId(c.id), first = c.id === t.reply;
      // 함께 닫는 글에 따로 나간 답장이 있으면 그 기록은 그대로 둔다
      if (first || !own || own.state === 'failed') put({ id: c.id, box: t.box, thread: c.thread, same: first ? r?.same || '' : '', state: 'sent', code, token: first ? t.token : '', at, upto: c.upto });
      // 답한 글과, 그 글과 함께 읽은 앞 글을 지운다. 그사이 온 새 글은 그대로 있다
      db.prepare('DELETE FROM asks WHERE thread=? AND at<=?').run(c.thread, c.upto);
      db.prepare('DELETE FROM drafts WHERE id=?').run(c.id);
      close(c.thread, c.evidence);
    }
  }
  /* 나가지 않은 것이 분명하다 */
  function fail(r, t, code) {
    put({ ...r, state: 'failed', code, at: now() });
    giveBack(t);
    decide(t, 'lost');
  }
  const words = r => unseal('ask:' + r.id, r.v), answeredIn = thread => db.prepare("SELECT max(upto) AS upto,count(*) AS n FROM replies WHERE thread=? AND state='sent'").get(thread);
  // 이 대화에서 아직 답하지 않은 손님 글(오래된 것부터). id는 마지막 글이다. 우리가 마지막으로 답한 글까지와, 사장님이 끝냈다고 표시한 글은 빼고 센다.
  // 이 PC의 시계로 적은 때는 쓰지 않는다. 메일 서버의 시계와 어긋나면 답한 뒤에 온 글이 답한 글로 보인다
  function unread(thread, id, since) {
    const rows = db.prepare('SELECT * FROM asks WHERE thread=? ORDER BY at,id').all(thread), last = rows.find(r => r.id === id), from = Math.max(since, answeredIn(thread).upto || 0);
    return last ? [...rows.filter(r => r !== last && !r.shut && r.at > from && r.at <= last.at), last] : [];
  }
  // 한 대화에 두 사람이 적었으면 답장을 받을 분의 글만 함께 읽는다. 여러 통이면 뒤의 다섯 통까지이고, 그 앞에 더 있거나 잘린 글이 있으면 다 읽은 것(whole)이 아니다
  function letters(thread, id, since) {
    const rows = unread(thread, id, since), all = rows.map(words), own = all.filter(w => w.from === all.at(-1).from), said = own.slice(-READ);
    return { said, whole: said.length > 0 && said.length === own.length && said.every(w => w.whole), upto: rows.at(-1)?.at || 0 };
  }
  const textsOf = said => said.map(w => w.text).filter(Boolean);
  const penned = id => { const row = db.prepare('SELECT v FROM drafts WHERE id=?').get(id); return row ? unseal('draft:' + id, row.v) : null; };
  // 남길 것이 없으면 줄을 지운다. 그러면 앱이 쓴 글이 다시 보인다. to는 그 글을 받을 분의 주소다
  function pen({ id, box, thread }, { text = '', price = 0, late = false, to = '' }) {
    if (!text.trim()) text = '';
    if (!text && !price) return void db.prepare('DELETE FROM drafts WHERE id=?').run(id);
    db.prepare('INSERT INTO drafts(id,box,thread,at,v) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET thread=excluded.thread,at=excluded.at,v=excluded.v')
      .run(id, box, thread, now(), seal('draft:' + id, { text, price, to, ...(late ? { late: true } : {}) }));
  }
  // 그 대화에서 지금 답할 글의 번호. 끝난 대화면 비운다
  const nextOf = ({ box, thread }, c = current(thread)) => (c ? keyOf(box, c.source) : '');
  /* 적던 글을 지금 답할 새 글로 옮긴다. 받는 분이 같을 때만이고, 새 글에 이미 적고 계신 글이 있으면 그대로 둔다. 옮겼는지 돌려준다 */
  function carry(row, { text, to }) {
    const c = current(row.thread), next = nextOf(row, c);
    if (!next || next === row.id || !text || !to || c.to !== to || penned(next)?.text) return false;
    pen({ ...row, id: next }, { ...penned(next), text, to, late: true });
    return true;
  }
  /* 고쳐 누르셨지만 나가지 않은 글을 적던 글로 돌려 드린다. 그사이 손님이 새 글을 보냈으면 새 글의 적던 글이 된다. 금고를 여는 동안에는 대화를 볼 수 없어 제자리에 두고, 다음에 다 읽은 때(tidy) 옮긴다 */
  function giveBack(t, opening = false) {
    const v = inside(t), { thread } = coversOf(t.token).find(c => c.id === t.reply), row = { id: t.reply, box: t.box, thread }, mine = { text: v.text, to: v.to?.address };
    if (v.edited && (opening || !carry(row, mine))) pen(row, { ...penned(t.reply), ...mine });
  }
  // 이 대화에서 앱이 그분께 앞서 보낸 답장. 견적을 보냈거나 빠진 것을 여쭌 뒤에 온 답인지 본체가 이것으로 안다.
  // quotes는 최근에 보낸 답장들의 견적 번호(최신부터)다. 견적을 보낸 뒤 다른 물음에 답했어도 「그대로 할게요」가 어느 주문의 답인지 안다
  function before(thread, id, to) {
    const rows = thread && to ? db.prepare("SELECT t.*,r.at AS told FROM replies r JOIN tries t ON t.token=r.token WHERE r.thread=? AND r.state='sent' AND r.id<>? ORDER BY r.at DESC LIMIT 20").all(thread, id) : [];
    const told = rows.map(t => ({ ...inside(t), at: t.told, quoteId: t.quote })).filter(v => v.to?.address === to).slice(0, 5);
    return told.length ? { at: told[0].at, asked: told[0].asked || [], quotes: told.map(v => v.quoteId).filter(Boolean) } : null;
  }
  // 지금 답할 대화. 정해지지 않은 답장이 맡은 글과 대화는 그 답장의 카드가 맡으므로 세우지 않는다. 같은 손님이 같은 제목과 글을 두 번 보냈으면 최신 하나만 세우고 나머지는 거기에 붙인다.
  // 파일을 붙인 글은 파일까지 같은지 모르므로 따로 세운다
  function open(all, held) {
    const newest = new Map(), list = [];
    for (const t of all) {
      const id = keyOf(t.box.id, t.source), r = byId(id);
      if (held.has(id) || held.has(t.thread.id) || r?.state === 'sent') continue;
      const { said, whole, upto } = letters(t.thread.id, id, t.since), same = said.length > 1 || said.some(w => w.files) ? '' : t.same, one = same && newest.get(same);
      const x = { ...t, id, r, said, whole, upto: upto || Number(t.thread.lastAt) || 0, asks: t.asks || said.some(w => w.ask), same, twins: [] };
      if (one) { one.twins.push(x); continue; }
      if (same) newest.set(same, x);
      list.push(x);
    }
    return list;
  }

  transaction(() => {
    // 붙잡고 있다가 꺼진 것은 보내지 않은 것이고, 넘기다가 꺼진 것은 보냈는지 모르는 것이다
    for (const r of db.prepare("SELECT * FROM replies WHERE state='queued'").all()) {
      const t = tryOf(r.token);
      put({ ...r, state: 'failed', code: 'CLOSED', at: now() });
      giveBack(t, true);
      decide(t, 'lost');
    }
    db.prepare("UPDATE replies SET state='unknown',code='CLOSED' WHERE state='sending'").run();
    // 오래된 답장은 주소와 글을 지우고, 같은 글에 다시 보내지 않게 하는 표시만 남긴다. 거두거나 되살릴 견적이 남은 누름은 그 일이 끝날 때까지 견적만 쥐고 있는다
    const old = now() - KEEP;
    db.prepare("DELETE FROM replies WHERE state='failed' AND at<?").run(old);
    db.prepare("UPDATE replies SET thread='',same='',token='' WHERE state='sent' AND at<?").run(old);
    for (const t of db.prepare(`SELECT * FROM tries WHERE at<? AND token NOT IN (SELECT token FROM replies WHERE state='unknown')`).all(old)) {
      if (t.quote && (t.fate === 'lost' && t.kept || t.fate === 'sent' && !t.kept)) fill(t.token, { order: inside(t).order });
      else db.prepare('DELETE FROM tries WHERE token=?').run(t.token);
    }
    db.prepare('DELETE FROM covers WHERE token NOT IN (SELECT token FROM tries)').run();
  });

  return {
    /* 보내기를 누른 것. text는 견적 주소를 뺀 글이고, first는 이 메일함에서 처음 보낼 때의 확인이다.
       more는 빠진 것이나 다른 시각을 여쭙는 답장인가다. 그러면 손님이 이미 한 말을 남겨, 다음 답과 합쳐 읽는다.
       edited는 사장님이 고쳐 적은 글인가다. 되돌리거나 못 보냈으면 그 글을 그대로 돌려 드린다.
       quote는 견적을 함께 보내는가이고, shown은 그때 화면에 보인 견적(이름과 합계)이다. 견적 번호는 가게 장부에 적기 전에 여기 먼저 남긴다. 적은 바로 뒤 꺼져도 어느 견적을 거둘지 안다 */
    queue({ threadId, evidenceId, text, first = false, more = false, edited = false, quote = false, shown = null }) {
      if (!bodyOK(text)) throw fault('VALUE', '답장 글을 확인해 주세요. 3,000자까지 보낼 수 있어요.');
      return transaction(() => {
        const held = undecided();
        settledFirst(held, threadId);
        still([{ thread: threadId, evidence: evidenceId }]);
        const t = open(waiting(), held).find(x => x.thread.id === threadId);
        if (!t) throw fault('CHANGED', '그사이 손님이 같은 글을 다시 보냈어요. 다시 확인해 주세요.');
        if (!t.to) throw fault('NO_ADDRESS', '답장 받을 주소가 분명하지 않아요. 원래 메일함에서 답장해 주세요.');
        if (!t.box.replyOk && first !== true) throw fault('FIRST', '이 메일함에서 처음 보내는 답장이에요. 보내는 주소를 확인해 주세요.');
        const token = randomUUID(), messageId = '<' + randomUUID() + '@' + t.box.label.split('@')[1] + '>', quoteId = quote === true ? randomBytes(8).toString('hex') : '', at = now(), box = t.box.id;
        const asked = more === true ? [...before(threadId, t.id, t.to.address)?.asked || [], ...textsOf(t.said)].slice(-4) : [];
        db.prepare("INSERT INTO tries(token,reply,box,mail,quote,kept,fate,begun,at,v) VALUES(?,?,?,?,?,1,'',0,?,?)").run(token, t.id, box, mailOf(box, messageId), quoteId, at, seal('try:' + token, {
          from: t.box.label, to: { address: t.to.address, name: t.to.name }, title: t.thread.subject, subject: replySubject(t.thread.subject), text, messageId, inReplyTo: t.to.messageId, references: t.to.parents,
          asked, edited: edited === true, first: !t.box.replyOk, shown: quoteId ? shown : null, asks: t.asks, said: textsOf(t.said), files: t.said.some(w => w.files),
        }));
        for (const x of [t, ...t.twins]) db.prepare('INSERT INTO covers(token,id,box,thread,evidence,upto) VALUES(?,?,?,?,?,?)').run(token, x.id, box, x.thread.id, x.thread.evidenceId, x.upto);
        put({ id: t.id, box, thread: threadId, same: t.same, state: 'queued', code: '', token, at, upto: t.upto });
        // 고친 글은 이제 이 누름이 맡는다. 적어 주신 값은 되돌리거나 못 보냈을 때 견적을 다시 쓰는 데 필요해 남긴다
        pen({ id: t.id, box, thread: threadId }, { price: penned(t.id)?.price, to: t.to.address });
        if (!t.box.replyOk) { t.box.replyOk = at; saveBox(t.box); }
        return { token, provider: t.box.provider, quoteId };
      });
    },
    /* 누른 뒤의 새 훑기가 끝난 다음에 본다 */
    check(token) { mine(token, 'queued'); still(coversOf(token)); },
    /* 글을 넘기기 바로 앞. 여기서 적지 못하면 보내지 않는다. 누른 뒤 컴퓨터가 잠들었다 깨는 사이 오래 지난 답장도 보내지 않는다 */
    begin(token) {
      transaction(() => {
        const { r } = mine(token, 'queued'), at = now();
        if (at - r.at > OLD) throw fault('CLOSED', '누른 지 오래 지나 보내지 않았어요. 다시 눌러 주세요.');
        still(coversOf(token));
        put({ ...r, state: 'sending', at });
        db.prepare('UPDATE tries SET begun=? WHERE token=?').run(at, token);
      });
    },
    /* 어찌 되었는지 적고, 적은 상태와 까닭을 돌려준다. state를 주지 않으면 보내기를 그만둔 것이다. 그때는 장부가 정한다: 아직 넘기기 전이었으면 나가지 않은 것이고, 넘기던 중이었으면 모르는 것이다.
       워커가 바뀐 뒤에 늦게 닿은 결과도 받는다. 이미 정해진 답장은 확실한 결과(sent, failed)로만 바꾸고, 나갔다고 정해진 답장은 바꾸지 않는다 */
    finish(token, { state, code = '' }) {
      if (state !== undefined && !['sent', 'failed', 'unknown'].includes(state)) throw fault('VALUE', '답장의 결과를 확인하지 못했어요.');
      return transaction(() => {
        const t = tryOf(token), r = t && byId(t.reply);
        if (!t) throw cancelled();
        if (state === 'sent') went(t, '');
        if (state === 'sent' || t.fate === 'sent') return { state: 'sent', code: '' };
        if (r?.token !== t.token) {
          if (r?.state !== 'sent') throw cancelled();
          // 앞서 누른 답장이 그사이 간 것으로 드러났다. 이것을 넘기던 중이었으면 이것도 갔는지 모르지만, 그 글의 답은 이미 나갔다
          if (t.begun && state !== 'failed') return { state: 'sent', code: '' };
          decide(t, 'lost');
          return { state: 'failed', code: 'EARLIER' };
        }
        const loose = r.state === 'queued' || r.state === 'sending';
        if (!loose && (state !== 'failed' || r.state === 'failed')) return { state: r.state, code: r.code };
        const next = state || (r.state === 'queued' ? 'failed' : 'unknown'), why = textValue(code, 40);
        if (next === 'failed') fail(r, t, why); else put({ ...r, state: next, code: why, at: now() });
        return { state: next, code: why };
      });
    },
    /* 되돌리기. 아직 넘기지 않은 것만 거두고, 누르기 전의 모습으로 돌아간다 */
    cancel(token) {
      transaction(() => {
        const { r, t, v } = mine(token, 'queued'), box = boxById(r.box);
        db.prepare('DELETE FROM replies WHERE id=?').run(r.id);
        giveBack(t);
        decide(t, 'lost');
        if (v.first && box) { delete box.replyOk; saveBox(box); }
      });
    },
    /* 보냈는지 모르는 답장을 사장님이 정한다. 갔으면 답한 것으로, 안 갔으면 다시 누를 수 있게. 그 답장의 견적 번호를 돌려준다 */
    settle(id, yes) {
      return transaction(() => {
        const r = byId(String(id || ''));
        if (r?.state !== 'unknown') throw fault('STALE', '답장의 상태가 바뀌었어요. 다시 확인해 주세요.');
        const t = tryOf(r.token);
        if (yes) went(t, 'OWNER'); else fail(r, t, 'OWNER');
        return { quoteId: t.quote };
      });
    },
    /* 함께 적은 견적을 본체가 거두거나 되살린 것을 적는다. order는 거두기 바로 앞에 맡기는 그 주문이다. 손님이 받은 견적 주소에 그 값이 모두 들어 있어, 뒤늦게 나간 것으로 드러나면 한 글자도 다르지 않게 되살려야 한다 */
    quote({ id, order, kept }) {
      transaction(() => {
        const t = id && db.prepare('SELECT * FROM tries WHERE quote=?').get(String(id));
        if (!t) return;
        if (order) fill(t.token, { ...inside(t), order });
        // 되살렸으면 맡아 둔 주문은 더 쓸 데가 없다
        if (kept === true) { const { order: _done, ...rest } = inside(t); fill(t.token, rest); }
        if (kept !== undefined) db.prepare('UPDATE tries SET kept=? WHERE token=?').run(kept ? 1 : 0, t.token);
      });
    },
    /* 고쳐 적는 글이나 적어 주신 값을 남긴다. 주지 않은 칸은 그대로 두고, 빈 글이면 앱이 쓴 글로 돌아간다. 누른 뒤에 늦게 닿은 것은 받지 않는다 */
    draft({ threadId, evidenceId, text, price, late = false }) {
      transaction(() => {
        const held = undecided(), already = () => fault('ALREADY', '이미 보냈거나 지금 보내고 있는 답장이에요.');
        if (held.has(threadId)) throw already();
        still([{ thread: threadId, evidence: evidenceId }]);
        const { box, source, to } = target(threadId), id = keyOf(box.id, source), was = penned(id) || {};
        if (held.has(id) || byId(id)?.state === 'sent') throw already();
        // late: 적으시는 사이 새 글이 왔는데 아직 보셨다고 하지 않았다. 앱을 다시 켜도 그 말이 남는다
        pen({ id, box: box.id, thread: threadId }, { text: text ?? was.text, price: price ?? was.price, late: late === true, to: to?.address });
      });
    },
    /* 보낼 글을 지을 값 */
    letter(token) {
      const { r, v: { from, to, subject, text, messageId, inReplyTo, references } } = mine(token, 'queued');
      return { boxId: r.box, from, to: to.address, subject, text, messageId, inReplyTo, references };
    },
    /* 정해지지 않은 답장의 메일함. 원래 메일이 지워졌어도 보낸메일함을 열어 볼 수 있게 한다 */
    boxOf(id) { const r = byId(String(id || '')); return r ? boxById(r.box) : null; },
    /* 본체에만 준다. 견적 비서 창과, 창을 닫은 뒤 남기는 목록에는 주소와 손님 글이 가지 않는다.
       targets는 정해지지 않은 답장과 지금 답할 대화다. 정해지지 않은 답장은 누른 때의 모습 그대로다: 받는 분, 보낸 글, 그때 본 손님 글(said), 견적(shown). newer는 그 뒤에 손님이 새 글을 보냈는가다.
       spare는 나가지 않은 답장의 견적 번호이고(가게 장부에 남아 있으면 본체가 거둔다) back은 거둔 뒤에 나간 것으로 드러난 견적이다(본체가 되살린다).
       said는 아직 답하지 않은 손님 글들이다(오래된 것부터). 담아 둔 글이 없으면 비어 있고, 다 읽지 못했으면 whole이 거짓이다. mine은 사장님이 적어 두신 글과 값이고, since는 앱에서 처음 답장을 보낸 때다 */
    list() {
      const all = waiting(), held = undecided(), twice = db.prepare("SELECT max(at) AS at FROM replies WHERE same=? AND state='sent'"), priced = quotes();
      // 이 글을 보고 셈한 견적만 쓴다. 새 글이 오면 다시 셈하셔야 한다
      const quoted = t => String(priced.find(q => q.threadId === t.id && q.evidenceId === t.evidenceId)?.replyDraft || '').slice(0, LIMIT.body);
      const common = (box, to) => ({ provider: box.provider, from: box.label, first: !box.replyOk, to: to && { address: to.address, name: to.name } });
      const pressed = db.prepare(LOOSE + ' ORDER BY at DESC').all().map(r => {
        const box = boxById(r.box);
        if (!box) return null;
        const t = tryOf(r.token), v = inside(t), covers = coversOf(r.token), next = nextOf(r);
        // 연결을 지웠다 다시 이은 메일함이면 주소와 글이 지워져 있다. 그 메일이 그대로 있으면 거기서 읽는다
        const same = v.to ? null : all.find(x => keyOf(x.box.id, x.source) === r.id), to = v.to || same?.to || null;
        return {
          id: r.id, threadId: r.thread, evidenceId: covers.find(c => c.id === r.id).evidence, ...common(box, to), title: v.title || '', lastAt: r.upto,
          asks: v.asks === true, quote: '', shown: v.shown || null, said: v.said || (same ? textsOf(letters(r.thread, r.id, same.since).said) : []), whole: true, files: v.files === true, after: before(r.thread, r.id, to?.address),
          state: r.state, code: r.code, at: r.at, text: v.text || '', edited: v.edited === true, newer: !!next && !covers.some(c => c.id === next), quoteId: t.quote,
          mine: { text: '', price: penned(r.id)?.price || 0, late: false }, twins: covers.filter(c => c.id !== r.id).map(c => c.thread), answeredAt: 0,
        };
      });
      return {
        targets: [...pressed.filter(Boolean), ...open(all, held).map(({ id, r, thread, box, to, same, asks, said, whole, twins }) => {
          const own = penned(id);
          return {
            id, threadId: thread.id, evidenceId: thread.evidenceId, ...common(box, to), asks, quote: quoted(thread), said: textsOf(said), whole, files: said.some(w => w.files), after: before(thread.id, id, to?.address),
            state: r?.state || '', code: r?.code || '', at: r?.at || 0, text: '', edited: false, newer: false, quoteId: '',
            mine: { text: own?.text || '', price: own?.price || 0, late: own?.late === true }, twins: twins.map(x => x.thread.id), answeredAt: same && twice.get(same).at || 0,
          };
        })],
        since: db.prepare("SELECT min(at) AS at FROM replies WHERE state='sent'").get().at || 0,
        spare: db.prepare("SELECT quote FROM tries WHERE fate='lost' AND quote<>'' AND kept=1 ORDER BY at").all().map(t => t.quote),
        back: db.prepare("SELECT * FROM tries WHERE fate='sent' AND quote<>'' AND kept=0 ORDER BY at").all().map(t => ({ id: t.quote, ...inside(t).order })),
      };
    },
    /* 앱에서 이미 답한 글인가. 메일함을 처음부터 다시 읽거나, 보낸메일함에 답장이 남지 않는 서비스에서도 카드가 다시 서지 않는다 */
    answered: (box, source) => byId(keyOf(box, source))?.state === 'sent',
    /* 보낸메일함에서 우리가 넣은 글 번호를 봤다. 어느 누름의 것이든, 그때 무엇으로 알고 있었든 나간 것이다. 훑기의 저장(한 번에 적기) 안에서 부른다 */
    arrived(box, messageId) {
      const t = mailId(messageId) && db.prepare("SELECT * FROM tries WHERE box=? AND mail=? AND fate<>'sent'").get(box, mailOf(box, messageId));
      if (t) went(t, 'FOUND');
    },
    /* 읽은 손님 글(wordsOf)을 담는다. from은 보낸 분의 주소다 */
    heard(box, thread, source, said, from) {
      if (!said || !source || said.at < now() - FRESH) return;
      const id = keyOf(box, source), { at, ...value } = said;
      db.prepare('INSERT INTO asks(id,box,thread,at,v) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET thread=excluded.thread,at=excluded.at,v=excluded.v')
        .run(id, box, thread, at, seal('ask:' + id, { ...value, from }));
    },
    /* 견적 비서에서 끝냈다고 표시했거나 되돌린 대화. 끝낸 글은 그 뒤에 온 새 글과 함께 읽지 않는다.
       마지막에 끝낸 글이 1이고 그 앞에 끝낸 글은 2다. 되돌리시면 마지막에 끝낸 글만 다시 선다. 며칠 전에 끝낸 말까지 살아나면 거기에 또 답하게 된다 */
    shut(thread, done) {
      if (done) db.prepare('UPDATE asks SET shut=2 WHERE thread=? AND shut=1').run(thread);
      db.prepare('UPDATE asks SET shut=? WHERE thread=? AND shut=?').run(done ? 1 : 0, thread, done ? 0 : 1);
    },
    /* 메일함을 끝까지 읽은 다음. 끝난 대화와 이미 답한 글, 문의로 보이지 않는 대화의 글은 지운다. 적던 글은 답할 새 글이 있으면 그리로 옮긴다.
       끝냈다고 하신 글은 두 달이 지날 때까지 그 표시와 함께 둔다. 되돌리시면 그대로 다시 서야 하고, Gmail은 새 글이 오면 그 대화를 처음부터 다시 읽으므로 표시가 없으면 끝낸 말에 또 답하게 된다 */
    tidy(box) {
      const drop = db.prepare('DELETE FROM asks WHERE id=?'), old = now() - FRESH;
      for (const { thread } of db.prepare('SELECT DISTINCT thread FROM asks WHERE box=?').all(box)) {
        const c = current(thread), rows = c ? unread(thread, keyOf(box, c.source), c.since) : [], fresh = rows.length > 0 && rows.at(-1).at >= old;
        const keep = new Set(fresh && (answeredIn(thread).n || rows.some(r => words(r).order)) ? rows.map(r => r.id) : []);
        for (const { id, shut, at } of db.prepare('SELECT id,shut,at FROM asks WHERE thread=?').all(thread)) if (!keep.has(id) && (!shut || at < old)) drop.run(id);
      }
      for (const row of db.prepare('SELECT id,box,thread FROM drafts WHERE box=?').all(box)) {
        if (nextOf(row) === row.id) continue;
        const own = penned(row.id);
        db.prepare('DELETE FROM drafts WHERE id=?').run(row.id);
        carry(row, own);
      }
    },
    moved(box, from, to) {
      for (const name of ['replies', 'covers', 'asks', 'drafts']) db.prepare(`UPDATE ${name} SET thread=? WHERE box=? AND thread=?`).run(to, box, from);
    },
    /* 메일함 연결을 지울 때. 주소와 글은 지운다. 나갔거나 나갔을 수 있는 것은 다시 연결해도 같은 글에 보내지 않게 하는 표시를, 거두거나 되살릴 견적은 그 번호와 주문을 남긴다 */
    forget(box) {
      for (const name of ['asks', 'drafts']) db.prepare(`DELETE FROM ${name} WHERE box=?`).run(box);
      db.prepare("UPDATE tries SET fate='lost' WHERE token IN (SELECT token FROM replies WHERE box=? AND state='queued')").run(box);
      db.prepare("DELETE FROM replies WHERE box=? AND state IN ('queued','failed')").run(box);
      db.prepare("UPDATE replies SET state='unknown' WHERE box=? AND state='sending'").run(box);
      db.prepare("UPDATE replies SET same='' WHERE box=?").run(box);
      for (const t of db.prepare('SELECT * FROM tries WHERE box=?').all(box)) fill(t.token, t.fate === 'sent' && !t.kept ? { order: inside(t).order } : {});
    },
  };
}

module.exports = { SCHEMA, createOutbox, envelopeOf, wordsOf };
