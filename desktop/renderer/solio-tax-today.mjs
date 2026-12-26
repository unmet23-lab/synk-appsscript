/* 솔리오 「오늘」에 서는 가게 장부의 줄(2026-12-19). DOM이 없다.
   본체(solio-tax-desktop.cjs)의 요약 판과 화면이 쥔 값(ui)을 받아 줄 계약(solio-today-list.mjs)의 꼴로 짓는다. 자세히는 조각(work)이다.
   줄 일곱: 파일 넣기, 모르는 거래 정하기, 낼 부가세, 프리랜서에게 보내기, 뗀 세금 내기, 부가세 신고하기, 빠진 달 채우기.
   금액은 장부로 어림한 예상이라고 늘 함께 말한다. 신고는 사장님이나 세무사님이 하신다. 화면 글에는 가운뎃점과 줄표를 쓰지 않는다 */
import { cutTitle, hashText } from './solio-today-list.mjs';

export const num = n => Math.round(Number(n) || 0).toLocaleString('ko-KR');
export const won = n => `${num(n)}원`;
export const about = n => (n >= 10000 ? `약 ${num(Math.round(n / 1e4))}만 원` : won(n));
export const monthOf = d => Number(String(d).slice(5, 7));
export const dayKo = d => `${monthOf(d)}월 ${Number(String(d).slice(8, 10))}일`;
export const gap = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
/* 지난해의 날은 석 달이 넘으면, 올해의 날은 열 달이 넘으면 연도까지 말한다. 5월에 「11월 10일 기한이 지났습니다」라고만 하면 올 11월로 읽힌다 */
const yearKo = (d, today) => (gap(d, today) > (d.slice(0, 4) === today.slice(0, 4) ? 300 : 90) ? `${d.slice(0, 4)}년 ` : '');
export const dayIn = (d, today) => yearKo(d, today) + dayKo(d), monthIn = (m, today) => `${yearKo(m + '-28', today)}${monthOf(m)}월`;
/* 달들의 이름: 「1월과 2월」, 「1월부터 5월까지」, 「1월, 3월, 6월」 */
export function monthsKo(list) {
  const n = list.map(monthOf), run = n.length > 2 && n.every((v, i) => !i || v === n[i - 1] + 1);
  return run ? `${n[0]}월부터 ${n.at(-1)}월까지` : n.length === 2 ? `${n[0]}월과 ${n[1]}월` : n.map(v => v + '월').join(', ');
}
/* 적으신 금액. 쉼표와 빈칸, 「원」만 떼고 본다. 다른 글자나 소수점, 빼기가 섞였으면 짐작하지 않고 0을 준다 */
export const amountOf = v => { const t = String(v ?? '').replace(/[\s,원₩]/g, ''); return /^\d{1,11}$/.test(t) && Number(t) <= 1e10 ? Number(t) : 0; };
/* 받침이 있으면 앞 글, 없으면 뒤 글 */
export const toward = w => { const c = String(w).charCodeAt(String(w).length - 1) - 0xac00, t = c >= 0 && c <= 11171 ? c % 28 : 0; return t && t !== 8 ? '으로' : '로'; };
export const tail = (w, a, b) => { const c = String(w).charCodeAt(String(w).length - 1) - 0xac00; return c >= 0 && c <= 11171 && c % 28 ? a : b; };
export const halfWord = key => (key.endsWith('Y') ? `${key.slice(0, 4)}년` : key.endsWith('H2') ? '하반기' : '상반기');
/* 그 기간의 부가세를 부르는 말. 기한이 지났으면(late) 낼 달로 부르지 않는다 */
export const dueWord = h => (h.late ? `${halfWord(h.key)} 부가세` : `${monthOf(h.deadline)}월에 낼 부가세`);

export const FILE_KO = Object.freeze({ io: '매출 세금계산서', ii: '매입 세금계산서', card: '카드 매출', cash: '현금영수증 매출', biz: '사업용 카드로 쓴 돈', bank: '통장 거래내역', mail: '메일로 온 영수증' });
const DROP = Object.freeze([
  ['홈택스에서', [['io', '전자(세금)계산서 조회에서 매출'], ['ii', '전자(세금)계산서 조회에서 매입'], ['card', '신용카드 매출'], ['cash', '현금영수증 매출'], ['biz', '신용카드 매입의 사업용 신용카드']]],
  ['은행에서', [['bank', '쓰시는 은행의 거래내역']]],
]);
export const FAIL_KO = Object.freeze({
  LOCKED: '암호가 걸려 있습니다. 엑셀에서 암호를 풀고 저장한 뒤 다시 넣어 주세요.', LIMIT: '너무 큰 파일입니다. 기간을 나눠 받아 주세요.', FORMAT: '엑셀 표로 읽히지 않습니다. 다시 내려받아 주세요.',
  TYPE: '엑셀(xls, xlsx)과 CSV, 웹 문서(html)로 된 표만 읽습니다.', MISSING: '그 자리에 파일이 없습니다.', EMPTY: '표가 비어 있습니다.', NONE: '거래가 한 건도 없습니다.', DROPPED: '읽는 사이에 빼셔서 넣지 않았습니다.', LATER: '칸을 여쭐 표가 많이 밀려 있습니다. 앞의 표부터 알려 주신 뒤 다시 넣어 주세요.', OTHER: '다른 사업자의 자료라 넣지 않았습니다.', WHO: '우리 가게 것인지 알 수 없어 넣지 않았습니다. 가게 파일이면 이 창에 직접 놓아 주세요.',
  SIDE: '들어온 돈인지 나간 돈인지 적힌 칸이 없습니다. 입금과 출금이 나뉜 거래내역으로 받아 주세요.',
  UNKNOWN: '처음 보는 모양의 표입니다. 어느 칸인지 알려 주세요.', COLS: '처음 보는 모양의 표라 넣지 않았습니다. 가게 파일이면 이 창에 직접 놓아 주세요. 어느 칸인지 여쭙겠습니다.', UNREAD: '읽지 못했습니다. 다시 내려받아 넣어 주세요.',
});
/* 간이과세자의 업종별 부가가치율(부가가치세법 시행령 제111조) */
export const RATE_KO = Object.freeze([['15', '소매, 음식점 15%'], ['20', '제조, 농림어업, 소화물 운송 20%'], ['25', '숙박 25%'], ['30', '건설, 운수, 정보통신, 사진 촬영과 그 밖의 서비스 30%'], ['40', '전문 서비스, 임대, 부동산, 금융 관련 40%']]);

export const act = (id, label, kind, tax, more = {}) => ({ id, label, kind, go: false, consent: null, ends: false, undo: false, busy: false, disabled: false, run: { tax }, ...more });
export const inner = (id, label, kind, tax, more = {}) => act(id, label, kind, tax, { block: true, quiet: true, ...more });
export function item(key, { band = 'now', rank, title, line = '', meta = '', fp = [], head, lead = '', blocks, note = '', acts }) {
  const t = cutTitle(title);
  return { id: 'ops:' + key, src: 'ops', band, rank, title: t, line, meta, fp: hashText([key, ...fp].join('\u0001')), group: null, row: null, bot: 'money', detail: { kind: 'work', head: cutTitle(head || t), lead, blocks: blocks.filter(Boolean), table: [], draft: null, note, acts } };
}
/* 장부 보기. h를 주면 그 신고 기간의 거래만 보인다 */
const spanOf = h => (h ? { from: h.from, to: h.to } : {});
export const bookAct = (more = {}, h = null) => act('book', '장부 보기', 'open', { ui: 'book', ...spanOf(h) }, { quiet: true, ...more });
export const pickFiles = (label = '파일 고르기', more = { go: true }) => act('files', label, 'do', { do: 'files' }, more);
const watchBlock = on => ({ t: 'toggle', act: 'watch', line: on ? '켰습니다. 내려받기 폴더에 홈택스나 은행 파일이 생기면 바로 읽습니다. 매달 16일에 받으실 때라고 알려 드립니다.' : '내려받기 폴더에 이름이 홈택스나 은행 파일 같은 엑셀이 생기면 바로 읽습니다. 장부에 쓸 표가 아니면 아무것도 남기지 않고 닫습니다.' });
const watchAct = on => inner('watch', '다음부터는 알아서 읽기', 'do', { do: 'watch', on: !on }, { on });
export const SAFE = '파일은 이 컴퓨터 안에서만 읽습니다. 홈택스나 은행의 비밀번호와 인증서는 묻지 않습니다.';
const openOf = h => h.asks.filter(q => q.open);

/* ── 파일 넣기: 처음, 달마다, 읽는 중, 처음 보는 표, 다 읽은 뒤 ── */
function dropBlock(s) {
  const r = s.reading, done = new Map();
  for (const x of r?.done || []) if (x.ok && x.kind) done.set(x.kind, (done.get(x.kind) || 0) + x.n);
  return { t: 'drop', veil: '놓으면 읽습니다', rows: DROP.map(([name, items]) => ({ name, items: items.map(([k, where]) => {
    const have = s.have.find(h => h.kind === k);
    return { name: FILE_KO[k], where, on: done.has(k) || (!r && have?.n > 0), state: done.has(k) ? `${num(done.get(k))}줄` : !r && have?.n ? `${dayKo(have.to)}까지` : '' };
  }) })) };
}
const COLS = Object.freeze({ bank: [['date', '날짜'], ['desc', '내용이나 이름'], ['inn', '들어온 돈'], ['out', '나간 돈'], ['total', '금액 (한 칸일 때)']], biz: [['date', '날짜'], ['shop', '가게 이름'], ['total', '쓴 금액']], card: [['date', '날짜'], ['total', '매출 금액']], cash: [['date', '날짜'], ['total', '매출 금액']], io: [['date', '작성일자'], ['total', '합계 금액'], ['vat', '세액 (없으면 비워 두세요)']], ii: [['date', '작성일자'], ['total', '합계 금액'], ['vat', '세액 (없으면 비워 두세요)']] });
export const MAP_KINDS = Object.freeze(Object.keys(COLS));
export const mapCols = kind => (COLS[kind] || COLS.bank).map(([k]) => k);
/* 자료의 이름들: 「카드 매출」, 「카드 매출과 통장 거래내역」, 「카드 매출, 현금영수증 매출과 통장 거래내역」 */
const kindsKo = kinds => { const n = kinds.map(k => FILE_KO[k]); return n.length < 2 ? n[0] : `${n.slice(0, -1).join(', ')}${tail(n.at(-2), '과', '와')} ${n.at(-1)}`; };
/* 지금 고른 칸. 판 것인지 산 것인지만 모르는 표는 솔리오가 아는 칸을 먼저 골라 두고, 종류는 세금이 더 나오는 매출로 세워 둔다 */
export const mapNow = (u, ui) => { const m = { ...Object.fromEntries(Object.entries(u?.at || {}).map(([k, v]) => [k, String(v)])), ...ui.map[u?.id] }; return { ...m, kind: MAP_KINDS.includes(m.kind) ? m.kind : u?.either ? 'card' : 'bank' }; };
function mapRow(s, ui) {
  const u = s.unknown[0], m = mapNow(u, ui), kind = m.kind;
  const opts = [{ value: '', label: '고르지 않음' }, ...u.head.map((h, i) => ({ value: String(i), label: `${i + 1}번째 ${h || '이름 없음'}`.slice(0, 40) }))];
  return item('tax-files', { rank: 186, title: u.again ? '금액이 든 칸 다시 고르기' : '처음 보는 표의 칸 알려 주기', line: u.name, fp: [u.id, !!u.again], head: u.either ? '판 것인가요, 산 것인가요' : u.again ? '금액이 든 칸을 다시 골라 주세요' : '이 표의 칸을 알려 주세요', lead: u.again ? '지금 고른 칸은 솔리오가 읽은 칸입니다. 바꾸실 때까지는 앞에서 읽은 금액을 세금이 더 나오는 쪽으로 세어 둡니다.' : u.either ? '한 가게의 카드 내역인데, 우리 가게가 판 것인지 산 것인지 적혀 있지 않습니다. 무슨 표인지만 골라 주세요.' : '날짜와 금액이 어느 칸인지 한 번만 골라 주시면, 다음부터 같은 모양의 표는 저절로 읽습니다.',
    blocks: [{ t: 'say', text: u.name, strong: true }, { t: 'sheet', label: '받은 표의 앞부분', head: u.head.map((h, i) => `${i + 1}번째 ${h}`.trim()), rows: u.sample.map(r => u.head.map((_, i) => r[i] || '')) },
      { t: 'fields', id: `map:${u.id}:${kind}`, fields: [{ key: 'tax:map:kind', label: '무슨 표인가요', value: kind, options: MAP_KINDS.map(k => ({ value: k, label: FILE_KO[k] })) }, ...COLS[kind].map(([k, label]) => ({ key: 'tax:map:' + k, label, value: m[k] ?? '', options: opts }))] }],
    note: SAFE, acts: [act('map', '이 칸으로 읽기', 'do', { ui: 'map', id: u.id }, { go: true }), act('forget', u.again ? '장부에서 이 파일 빼기' : '이 표는 빼기', 'do', { do: 'forget', id: u.id })] });
}
/* 달마다 얼마로 읽었는지. 파일에 적힌 것과 다르면 바로 아실 수 있게 늘 보인다 */
const GOT = { ...FILE_KO, bank: '통장에 들어온 돈' }, MONTHS = 12, BOUGHT = ['biz', 'ii', 'mail'];
const monthsOf = list => { const many = new Set(list.map(m => m.month.slice(0, 4))).size > 1; return list.map(m => ({ ...m, word: `${m.tab ? `${m.tab}번째 표 ` : ''}${many ? `${m.month.slice(0, 4)}년 ` : ''}${Number(m.month.slice(5))}월` })); };
const monthsText = (list = []) => { const all = monthsOf(list); return [...new Set(all.map(m => m.kind))].map(k => { const l = all.filter(m => m.kind === k), more = l.length - MONTHS; return `${GOT[k] || ''} ${l.slice(0, MONTHS).map(m => `${m.word} ${won(m.g)}`).join(', ')}${more > 0 ? `, 그 밖에 ${more}달` : ''}`.trim(); }).join('. '); };
/* 처음 보는 꼴의 파일은 읽은 금액이 맞는지 한 번 여쭙는다 */
function sureRow(s) {
  const f = s.doubts[0], all = monthsOf(f.months), rest = all.slice(24), buy = f.months.some(m => BOUGHT.includes(m.kind)), sell = f.months.some(m => !BOUGHT.includes(m.kind)), n = s.doubts.length;
  return item('tax-files', { rank: 186, title: '읽은 금액이 맞는지 확인하기', line: f.name, meta: n > 1 ? `파일 ${n}개` : '', fp: [f.id, f.months], head: '읽은 금액이 맞나요',
    lead: `${f.off ? '솔리오가 더한 금액을 파일에 적힌 합계로 맞춰 보지 못했습니다.' : '솔리오가 처음 보는 모양의 파일입니다.'} 파일에 적힌 금액과 같은지 한 번만 봐 주세요.`,
    blocks: [{ t: 'say', text: f.name, strong: true }, { t: 'table', rows: [...all.slice(0, 24).map(m => [`${m.word} ${GOT[m.kind]}`, won(m.g)]), ...(rest.length ? [[`그 밖에 ${rest.length}${rest[0].tab ? '개' : '달'}`, won(rest.reduce((a, m) => a + m.g, 0))]] : [])] },
      { t: 'say', text: `확인하시기 전에는 세금이 더 나오는 쪽으로 계산합니다.${sell ? ' 매출은 모두 세었습니다.' : ''}${buy ? ' 지출에 든 부가세는 아직 빼지 않았습니다.' : ''}` }],
    note: f.off ? '' : '맞다고 하시면 같은 모양의 파일은 다음부터 여쭙지 않습니다.',
    acts: [act('sure', '네, 맞습니다', 'do', { ui: 'sure', id: f.id, ok: true }, { go: true }), act('wrong', '금액이 다릅니다', 'do', { ui: 'sure', id: f.id, ok: false })] });
}
function readRow(s, ui) {
  const files = ui.result.files, ok = files.filter(f => f.ok), bad = files.filter(f => !f.ok && f.code !== 'UNKNOWN'), fresh = ok.filter(f => f.code !== 'SAME'), t = s.tally, n = openOf(s.filing?.asks.length ? s.filing : s.now).length, lost = fresh.filter(f => f.skipped), thin = ok.filter(f => f.kept === false), moved = fresh.filter(f => f.moved), late = ok.filter(f => f.late);
  const p = s.pair, span = s.span;
  const badWord = bad.every(f => ['WHO', 'OTHER', 'COLS'].includes(f.code)) ? '넣지 않은 파일' : '읽지 못한 파일';
  const head = fresh.length ? (span > 1 ? `${span}개월치 장부가 채워졌습니다` : '장부가 채워졌습니다') : ok.length ? '이미 넣은 파일입니다' : `${badWord}이 있습니다`;
  return item('tax-files', { rank: 186, title: fresh.length ? `${ui.result.auto ? '알아서 ' : ''}읽은 파일 ${fresh.length}개 확인하기` : head, line: fresh.length ? `장부에 거래 ${num(t.entries)}건을 적어 두었습니다.` : bad[0]?.name || ok[0]?.name || '', fp: [ui.result.at], head,
    lead: fresh.length ? (ui.result.auto ? '내려받기 폴더에 새로 생긴 파일을 읽었습니다. ' : '') + '같은 거래가 여러 파일에 있으면 하나로 합쳤습니다. 매출과 지출을 두 번 세지 않습니다.' : ok.length ? '장부는 그대로 두었습니다. 새로 받은 파일이 있으면 넣어 주세요.' : '',
    blocks: [fresh.length ? { t: 'sums', rows: [{ name: '읽은 줄', text: num(t.total) }, { name: '겹쳐서 합친 줄', text: t.merged ? `-${num(t.merged)}` : '0' }, { name: '솔리오가 더한 것', text: t.calc ? `+${num(t.calc)}` : '0' }, { name: '장부에 적은 거래', text: num(t.entries), unit: '건' }] } : null,
      fresh.length ? { t: 'files', title: '달마다 읽은 금액', side: ui.result.auto ? '우리 가게 것이 아니면 장부에서 파일째 뺄 수 있습니다' : '', rows: fresh.map(f => ({ name: f.name, text: monthsText(f.months) || `${FILE_KO[f.kind] || ''} ${num(f.n)}줄`.trim(), long: true })) } : null,
      fresh.length && p ? { t: 'merge', title: '이렇게 합쳤습니다', from: p.from.map(x => ({ k: FILE_KO[x.kind], name: x.name, text: num(x.g) })), to: { k: '장부에는 한 건', name: `${dayKo(p.date)} ${p.name}`, text: num(p.g) } } : null,
      bad.length ? { t: 'files', title: badWord, side: `${bad.length}개`, rows: bad.map(f => ({ name: f.name, text: f.say || FAIL_KO[f.code] || FAIL_KO.UNREAD, bad: true })) } : null,
      lost.length ? { t: 'files', title: '넣지 않은 줄', side: `${num(lost.reduce((a, f) => a + f.skipped, 0))}줄`, rows: lost.map(f => ({ name: f.name, text: `날짜나 금액을 읽지 못했거나 취소와 합계가 맞지 않는 ${num(f.skipped)}줄은 장부에 넣지 않았습니다.`, bad: true })) } : null,
      moved.length ? { t: 'files', title: '값이 바뀐 거래', side: `${num(moved.reduce((a, f) => a + f.moved, 0))}건`, rows: moved.map(f => ({ name: f.name, text: '앞에서 읽은 거래의 값을 이 파일에 적힌 것으로 바꾸었습니다.' })) } : null,
      late.length ? { t: 'files', title: '아직 읽지 않은 시트', side: `${late.length}개`, rows: late.map(f => ({ name: f.name, text: ui.result.auto ? '처음 보는 모양의 시트가 들어 있습니다. 이 창에 직접 놓아 주시면 어느 칸인지 여쭙겠습니다.' : FAIL_KO.LATER, bad: true })) } : null,
      thin.length ? { t: 'files', title: '보관하지 못한 원본', side: `${thin.length}개`, rows: thin.map(f => ({ name: f.name, text: '장부에는 적었지만 세무사님께 드릴 원본을 보관하지 못했습니다. 저장 공간을 비우고 같은 파일을 다시 넣어 주세요.', bad: true })) } : null,
      s.unknown.length ? { t: 'say', text: '처음 보는 표도 함께 들어 있습니다. 「확인했어요」를 누르시면 어느 칸이 날짜와 금액인지 여쭙니다.' } : null,
      !s.unknown.length && s.doubts?.length ? { t: 'say', text: `${s.doubts.some(f => !f.off) ? '솔리오가 처음 보는 모양의 파일이 있습니다.' : '파일에 적힌 합계와 맞춰 보지 못한 파일이 있습니다.'} 「확인했어요」를 누르시면 읽은 금액이 맞는지 한 번 여쭙니다.` } : null,
      fresh.length ? watchBlock(s.watch) : null],
    acts: [...(n ? [act('asks', `모르는 거래 ${n}가지 정하기`, 'open', { ui: 'read', row: 'ops:tax-asks' }, { go: true, quiet: true })] : []), ...(s.on ? [bookAct({ go: !n && fresh.length > 0 })] : []), ...(fresh.length ? [] : [pickFiles('다른 파일 고르기', { go: !n })]),
      act('seen', '확인했어요', 'do', { ui: 'read' }, { ends: true, quiet: true }), ...(fresh.length ? [watchAct(s.watch)] : [])] });
}
function filesRow(s, ui) {
  if (s.reading) {
    return item('tax-files', { rank: 186, title: '파일을 읽고 있습니다', line: '다른 일을 하셔도 됩니다.', meta: `${s.reading.step} / ${s.reading.of}`, fp: ['reading'], head: '홈택스와 통장 파일 읽는 중', lead: '읽고 있습니다. 다른 일을 하셔도 됩니다.', blocks: [dropBlock(s)], note: SAFE, acts: [] });
  }
  if (ui.result) return readRow(s, ui);
  if (s.unknown.length) return mapRow(s, ui);
  if (s.doubts?.length) return sureRow(s);
  if (!s.need) return null;
  // need가 rest면 지난달의 자료가 있지만 달이 다 가기 전에 받으신 것이다. 무엇을 언제 받으셨는지는 since에 있다
  const first = s.need === 'first', before = monthOf(s.today) === 1 ? 12 : monthOf(s.today) - 1, rest = s.need === 'rest' ? s.since : null;
  // starting: 가게를 처음 켠 사람 누구에게나 서는 줄이다. 이 줄 하나로 첫날의 인사를 거르지 않는다(solio-today-deck.mjs)
  return { starting: first, ...item('tax-files', { rank: 186, title: first ? '홈택스와 통장 파일 넣기' : `${before}월 홈택스와 통장 파일 넣기`, line: first ? `한 번만 넣으면 ${halfWord(s.now.key)} 매출과 지출이 장부에 채워집니다.` : rest ? `${dayKo(rest.day)} 뒤의 ${rest.all ? '거래가' : `${kindsKo(rest.kinds)}${tail(FILE_KO[rest.kinds.at(-1)], '이', '가')}`} 아직 장부에 없습니다.` : `${before}월 거래가 아직 장부에 없습니다.`, fp: [s.need, s.today.slice(0, 7)],
    lead: rest ? `${before}월을 1일부터 말일까지로 다시 받아 이 창 아무 데나 놓으세요. 이미 넣은 거래와 겹쳐도 한 번만 셉니다.` : '홈택스와 은행에서 받은 엑셀을 이 창 아무 데나 놓으세요. 솔리오가 읽어서 장부에 적습니다.', blocks: [dropBlock(s), { t: 'say', text: '다 없어도 됩니다. 있는 것부터 넣으시면 됩니다.' }, first ? null : watchBlock(s.watch)], note: SAFE,
    acts: [pickFiles(), act('off', '이번 달은 넘기기', 'do', { do: 'skip', what: 'files' }, { ends: true }), ...(first ? [] : [watchAct(s.watch)])] }) };
}

/* ── 모르는 거래 정하기 ── */
export const ASK_PAGE = 12;
export function asksRow(s, ui) {
  const h = s.filing?.asks.length ? s.filing : s.now, all = h.asks, open = openOf(h).length;
  if (!all.length) return null;
  // 고를 때마다 차례가 바뀌지 않게, 처음 선 차례를 조정기가 쥔다
  const at = k => { const i = ui.order.indexOf(k); return i < 0 ? 1e6 : i; }, list = all.map((q, i) => [q, i]).sort(([a, i], [b, j]) => at(a.key) - at(b.key) || i - j).map(([q]) => q).slice(0, ASK_PAGE);
  const left = list.filter(q => q.open).length, vat = h.vat.kind !== 'free', cut = h.start - h.vat.due;
  const rows = [], acts = [];
  for (const q of list) {
    const id = 'q' + hashText(q.key), good = q.good === q.b[0] ? q.b[1] : q.a[1];
    rows.push({ title: q.title, text: num(q.sum), done: !q.open, a: id + '.a', b: id + '.b',
      why: q.open ? q.why : !vat ? '장부에 그렇게 적습니다.' : q.pick === q.good && q.save > 0 ? `부가세가 ${won(q.save)} 줄었습니다.` : '부가세는 그대로입니다.',
      gain: q.open && vat && q.save > 0 ? `${good}${tail(good, '이면', '면')} ${won(q.save)} 줄어듭니다.` : '' });
    for (const [side, x] of [['a', q.a], ['b', q.b]]) acts.push(inner(`${id}.${side}`, x[1], 'do', { do: 'pick', group: q.key, ans: x[0], mark: q.mark, key: h.key }, { on: q.pick === x[0] }));
  }
  const more = open - left;
  return item('tax-asks', { rank: 187, title: open ? `모르는 거래 ${open}가지 정하기` : '모르는 거래를 다 골랐습니다', line: open ? '솔리오가 혼자 정할 수 없던 것만 남겼습니다.' : '「다 골랐어요」를 누르시면 목록에서 내려갑니다.', fp: openOf(h).map(q => q.key).sort(),
    head: '모르는 거래 정하기', lead: vat ? `고르실 때마다 ${dueWord(h)}가 바로 바뀝니다. 아직 안 고른 것은 세금이 더 나오는 쪽으로 세어 두었습니다.` : '고르시는 대로 장부에 적습니다.',
    blocks: [vat ? { t: 'big', id: 'due', bar: true, label: `${dueWord(h)} 예상`, side: cut > 0 ? `${won(cut)} 줄었습니다` : '', n: h.vat.due, unit: '원' } : null,
      { t: 'say', strong: true, text: left === list.length ? `${left}가지가 남았습니다` : left ? `${list.length}가지 가운데 ${left}가지 남음` : more > 0 ? `여기 ${list.length}가지는 다 고르셨습니다. 다음에 ${more}가지가 더 나옵니다.` : `${list.length}가지를 모두 고르셨습니다.` },
      { t: 'picks', rows }, { t: 'toggle', small: true, act: 'rule' }],
    acts: [...(left ? [] : [act('asked', more > 0 ? '다음 거래 보기' : '다 골랐어요', 'do', { do: 'asked' }, { go: true, ends: more <= 0 })]), ...(open ? [{ ...act('later', '나중에 정하기', 'skip', null, { ends: true, undo: true }), run: { ledger: 'skip' } }] : []), bookAct({}, h),
      ...acts, inner('rule', '다음에 같은 곳이 나오면 묻지 않고 이렇게 적기', 'do', { do: 'rule', on: !s.rule }, { on: s.rule })] });
}

/* ── 낼 부가세 ── */
/* 낼 돈까지 깎여 내려가는 막대. 줄을 누르면 그 거래만 장부에서 보인다 */
function bars(h) {
  const v = h.vat, top = Math.max(1, v.out), W = n => Math.max(0, Math.min(100, Math.round(n / top * 10000) / 100)), simple = v.kind === 'simple';
  const steps = [['in', simple ? '매출로 계산한 부가세' : '받은 돈에 든 부가세', simple ? `받은 돈 ${won(v.outG)}의 ${v.rate / 10}%` : `매출 ${num(v.outN)}건`, v.out, 0],
    ['ded', simple ? '쓴 돈에서 빼 주는 금액' : '쓴 돈에서 빼 주는 부가세', simple ? '증빙이 있는 지출의 0.5%' : `가게 지출 ${num(v.innN)}건`, v.inn, 1],
    ...(v.credit ? [['slip', '카드와 현금영수증 매출 공제', v.capped ? '한도까지 빼 줍니다' : `그렇게 받은 돈의 ${Math.round(v.percent * 10) / 10}%`, v.credit, 1]] : []),
    ...(v.prepaid ? [['tax', '미리 낸 부가세', '예정고지', v.prepaid, 1]] : [])];
  let left = v.out;
  const rows = steps.map(([f, name, line, n, minus]) => {
    if (minus) left -= n;
    return { name, line, from: minus ? W(left) : 0, width: Math.max(.4, minus ? W(Math.min(n, left + n)) : W(n)), text: `${minus && n ? '-' : ''}${num(n)}`, act: 'bar.' + f };
  });
  rows.push({ sum: true, name: `${monthOf(h.deadline)}월에 낼 부가세`, line: v.due % 10 === 0 && v.due ? '10원 아래는 버립니다' : '', from: 0, width: W(v.due), n: v.due, unit: '원' });
  return { block: { t: 'bars', rows }, acts: steps.map(([f, name]) => inner('bar.' + f, name, 'open', { ui: 'book', filter: f, ...spanOf(h) })) };
}
/* 혼자 정한 것과 아직 안 정한 것을 숨기지 않고 말한다 */
const TOLD = [['ruled', n => `앞서 정하신 대로 적은 거래가 ${num(n)}건 있습니다. 다르면 장부에서 바꿔 주세요.`]];
/* 앞 해 매출이나 문을 연 달을 몰라 세금이 더 나오는 쪽으로 센 것 */
const heldRows = h => {
  const { held, fresh, early, when, prepaid } = h.vat, y = Number(h.key.slice(0, 4)), month = when && Number(when.slice(5)), gap = when && Number(when.slice(0, 4)) < y;
  return [...(held && fresh ? [{ text: when ? `사업자에게만 파는 간이과세자는 문을 여신 지 얼마 되지 않았거나 한 해 매출이 4,800만 원에 못 미칠 때만 카드 매출 공제가 있습니다. ${gap ? `${y - 1}년 ` : ''}${month}월에 문을 여셨으면 ${won(held)}까지 덜 내실 수 있습니다.` : `사업자에게만 파는 간이과세자의 상반기 카드 매출 공제는 ${y - 2}년 매출이 4,800만 원에 못 미쳤을 때만 있습니다. ${y - 2}년 매출 자료가 없어 ${won(held)}을 빼지 않고 계산했습니다.` }] : held ? [{ text: `${y - 1}년 매출이 10억 원을 넘은 가게는 카드 매출 공제가 없습니다. ${gap ? `${y - 1}년 ${month}월보다 앞의 매출이 없어, 자료가 빠진 것으로 보고 넘은 것으로 계산했습니다. 그달에 문을 여셨으면` : `${y - 1}년 자료가 모자라 넘은 것으로 보고 계산했습니다. 넘지 않으셨으면`} ${won(held)}을 덜 내십니다.` }] : []),
    ...(early ? [{ text: `${month}월에 처음 파셔서 그달에 문을 여신 것으로 보고 한 해 매출을 늘려 계산했습니다. 더 일찍 여셨으면 낼 부가세가 없${prepaid ? '거나 미리 내신 부가세를 더 돌려받으실' : '을'} 수도 있습니다.` }] : [])];
};
/* 읽은 금액을 아직 확인하지 않으신 파일. 낼 부가세와 신고하기 줄에서 함께 말한다 */
const unsureRows = s => (s.doubts?.length ? [{ text: `읽은 금액을 아직 확인하지 않으신 파일 ${s.doubts.length}개도 세금이 더 나오는 쪽으로 세었습니다.`, act: 'sure' }] : []);
/* 읽지 못해 빼고 센 갈래(solio-tax-part.mjs의 lost) */
const lostRows = s => (s.lost?.length ? [{ text: `${s.lost.join(', ')} 자료를 읽지 못해 빼고 계산했습니다. 솔리오를 다시 켜 주세요.` }] : []);
const unsureActs = s => (s.doubts?.length ? [inner('sure', '확인하러 가기', 'open', { ui: 'go', row: 'ops:tax-files' })] : []);
const toldRows = h => TOLD.filter(([k]) => h[k]).map(([k, text]) => ({ text: text(h[k]), act: k }));
const toldActs = h => TOLD.filter(([k]) => h[k]).map(([k]) => inner(k, '장부에서 보기', 'open', { ui: 'book', filter: k, ...spanOf(h) }));
const kindBlock = () => ({ t: 'choice', show: true, label: '과세 유형을 골라 주세요. 지금은 일반과세자로 계산했습니다.', acts: ['kind.normal', 'kind.simple'] });
const kindActs = () => [inner('kind.normal', '일반과세자', 'do', { do: 'kind', kind: 'normal' }, { on: false }), inner('kind.simple', '간이과세자', 'do', { do: 'kind', kind: 'simple' }, { on: false })];
const rateBlock = (s, h) => (h.vat.kind === 'simple' && !s.kind.rate ? { t: 'fields', id: 'rate', one: true, fields: [{ key: 'tax:rate', label: '업종을 골라 주세요. 지금은 가장 높은 40%로 계산했습니다.', value: '', options: [{ value: '', label: '고르기' }, ...RATE_KO.map(([value, label]) => ({ value, label }))] }] } : null);
/* 문을 연 달. 해만 있는 값은 그 해나 그 전이다 */
export const bornWord = v => (v.length === 7 ? `${v.slice(0, 4)}년 ${Number(v.slice(5))}월` : v ? `${v}년이나 그 전` : '');
/* 그 해 1월부터 last까지의 달과, 그보다 앞. now: 이미 고르신 값 */
export const bornOptions = (year, last, now = '') => {
  const list = [];
  for (let y = year, m = 1; list.length < 36; m === 12 ? (y++, m = 1) : m++) { const v = `${y}-${String(m).padStart(2, '0')}`; if (v > last) break; list.push(v); }
  list.push(String(year - 1));
  return [{ value: '', label: '고르기' }, ...(now && !list.includes(now) ? [now] : []).concat(list).map(value => ({ value, label: bornWord(value) }))];
};
/* 첫 자료보다 앞의 달이 비었으면(h.gaps.before) 문을 여신 달을 고르시게 한다. 고르시면 그 앞은 다시 말하지 않는다 */
const bornBlock = (h, s = null) => {
  const { before = [] } = h.gaps || {}, last = h.vat.when || (s && !s.kind.born && before.length ? `${h.key.slice(0, 4)}-${String(monthOf(before.at(-1)) + 1).padStart(2, '0')}` : '');
  return last ? { t: 'fields', id: 'born', one: true, fields: [{ key: 'tax:born', label: h.vat.when ? '사업자등록증에 적힌 개업한 달을 골라 주시면 바로 다시 계산합니다.' : '그 뒤에 문을 여셨으면 사업자등록증에 적힌 개업한 달을 골라 주세요.', value: '', options: bornOptions(Number(last.slice(0, 4)), last) }] } : null;
};
function vatRow(s) {
  if (!s.showVat) return null;
  const h = s.now, v = h.vat, m = monthOf(h.deadline), open = openOf(h).length, weeks = Math.floor(gap(s.today, h.deadline) / 7), weekly = weeks > 1 ? Math.ceil(v.due / weeks / 1000) * 1000 : 0, b = bars(h);
  const month = monthOf(s.today), next = month === 12 ? 1 : month + 1, lag = h.cards && h.cards < s.today.slice(0, 7);
  return item('tax-vat', { rank: 188, title: v.due ? `${m}월에 낼 부가세 ${about(v.due)}` : `${m}월에 낼 부가세 확인하기`, line: `${h.last ? `${dayKo(h.last)}까지 들어온 자료로` : '지금 장부로'} 계산한 예상 금액입니다.`, fp: [h.key, v.due], head: `${m}월에 낼 부가세, 지금 예상`,
    lead: v.due ? '' : v.exempt ? '한 해 매출이 4,800만 원에 못 미치는 간이과세자는 부가세를 내지 않습니다. 신고는 하셔야 합니다.' : '지금은 빼 주는 부가세가 더 많아 낼 돈이 없습니다.',
    blocks: [{ t: 'big', id: 'due', n: v.due, unit: '원', lines: [`${dayKo(h.deadline)}까지 ${v.due ? '냅니다' : '신고합니다'}`, ...(weekly ? [`한 주에 ${won(weekly)}씩 모아 두시면 ${weeks}주에 맞습니다`] : [])] }, b.block,
      open || lag || h.ruled || v.held || v.early || s.doubts?.length || s.lost?.length ? { t: 'alerts', rows: [...lostRows(s), ...(open ? [{ text: `아직 정하지 않은 거래 ${open}가지는 세금이 더 나오는 쪽으로 세었습니다.`, act: 'asks' }] : []), ...unsureRows(s), ...heldRows(h), ...toldRows(h), ...(lag ? [{ text: `${month}월 카드 자료는 ${next}월 15일쯤 홈택스에 올라옵니다. 그때 금액을 다시 맞춥니다.` }] : [])] } : null,
      s.kind.known ? null : kindBlock(), rateBlock(s, h), bornBlock(h)],
    note: '장부로 계산한 예상 금액입니다. 실제로 낼 금액은 신고할 때 홈택스에서 정해집니다.',
    acts: [act('seen', '확인했어요', 'do', { do: 'seen', key: h.key, due: v.due }, { go: true, ends: true }), bookAct({}, h), ...b.acts, ...toldActs(h), ...unsureActs(s), ...(open ? [inner('asks', '정하러 가기', 'open', { ui: 'go', row: 'ops:tax-asks' })] : []), ...(s.kind.known ? [] : kindActs())] });
}

/* ── 프리랜서에게 보내기 ── */
/* rate: 본체가 준 소득세율(%). 보낸 달로 정한다. 2026년까지 보낸 돈은 3, 2027년부터는 2다. 보험 모집처럼 그대로 3인 일은 본체가 keep으로 알려 준다. 의료보건 일(care)은 소득세가 1,000원이 안 되면 떼지 않는다 */
export function wageOf(pay, rate, keep) { const full = Math.floor(pay * rate / 1000) * 10, a = keep === 'care' && full < 1000 ? 0 : full, b = Math.floor(a / 100) * 10; return { a, b, all: a + b, send: pay - a - b, rate }; }
/* 2027년에도 3.3%를 떼는 일로 보이는가. 의료보건 일이면 care, 다른 일이면 keep이다. 보수를 적으실 때 일의 종류를 미리 골라 둘 뿐이고, 바꾸시면 바꾸신 대로 적는다 */
const SOLD = /보험\s*(?:모집|설계|판매|영업)|방문\s*판매|(?:음료|우유|요구르트|야쿠르트).*(?:배달|판매)/, CARE = /진료|왕진|간호|(?:물리|작업|언어)\s*치료|(?<![가-힣])(?:한|치과|수)?의사(?![가-힣])|조산사|안마사/;
export const wageHint = work => (/촬영|영상|사진|편집|디자인|홍보|광고|원고|번역|통역|개발|강의|교육|교재|자료|시험|검수|집필|인터뷰|정리/.test(work) ? '' : SOLD.test(work) ? 'keep' : CARE.test(work) ? 'care' : '');
export const wagePct = rate => `${rate * 11 / 10}%`;
export const payText = (p, w) => `${p.name}님, ${p.work ? `${p.work} ` : ''}고생하셨습니다. 약속드린 ${won(w.pay)}${w.all ? `에서 세금 ${wagePct(w.rate)} ${won(w.all)}을 떼고 ${won(w.send)}을 보내 드립니다. 뗀 세금은 제가 신고하고 냅니다.` : '을 보내 드립니다.'}`;
/* 지금 칸에 적힌 금액. 비었거나 숫자가 아니면 0 */
export const payNow = (p, ui) => { const t = ui.fields['tax:pay:' + p.id]; return t === undefined ? p.pay : amountOf(t); };
/* 보내신 날. 며칠 뒤에 적으실 때도 그날의 세율과 기한을 쓴다 */
const dayBack = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') - n * 86400000).toISOString().slice(0, 10);
export const sentOn = (s, ui, p) => { const d = ui.fields['tax:sent:' + p.id]; return d && d <= s.today ? d : s.today; };
/* 뗀 세금을 언제까지 낼지. 지난 날에 보내신 것을 적으시면 기한이 지났거나 며칠 안 남았을 수 있다. dueShort: 좁은 창의 알림에 두 줄로 다 들어가는 글 */
export const dueShort = (due, today) => (due < today ? '뗀 세금은 기한이 지나 오늘 내시는 편이 낫습니다.' : `뗀 세금은 ${dayKo(due)}까지 내시면 됩니다.`);
export const dueSay = (due, today) => (due < today ? `뗀 세금을 내실 ${dayKo(due)} 기한은 지났습니다. 오늘 내시는 편이 낫습니다.` : `뗀 세금은 ${dayKo(due)}까지 내시면 됩니다. ${gap(today, due) > 7 ? '일주일 전에 오늘 목록에 올려 드립니다.' : '오늘 목록에 함께 올려 둡니다.'}`);
function payRow(s, ui, p, at) {
  const on = sentOn(s, ui, p), { due, ...by } = s.wageMonths.find(x => x.month === on.slice(0, 7)) || s.wageMonths[0], rate = p.keep ? 3 : by.rate;
  const g = payNow(p, ui), w = { ...wageOf(g, rate, p.keep), pay: g }, none = p.keep === 'care' && !!g && !w.all, raw = ui.fields['tax:pay:' + p.id], text = ui.fields['tax:say:' + p.id] ?? (g ? payText(p, w) : ''), m = monthOf(due), moved = Number(due.slice(8)) !== 10;
  return item('tax-pay-' + p.id, { rank: 189 + at / 1000, title: p.work ? `${p.name}님 ${p.work} 보내기` : `${p.name}님 보수 보내기`, line: none ? `${won(g)}을 세금 없이 그대로 보냅니다.` : g ? `${won(g)}에서 세금을 떼고 ${won(w.send)}을 보냅니다.` : '보낼 금액을 숫자로 적어 주세요.', fp: [p.id],
    lead: none ? '의료보건 일은 한 번에 뗄 소득세가 1,000원이 안 되면 떼지 않습니다. 약속하신 금액을 그대로 보내시면 됩니다.' : `프리랜서에게 줄 때는 ${wagePct(rate)}를 떼고 보내고, 뗀 돈은 다음 달 10일까지 세무서에 냅니다. 계산과 기한은 솔리오가 챙깁니다.`,
    blocks: [{ t: 'fields', id: 'pay', one: true, fields: [{ key: 'tax:pay:' + p.id, label: '약속한 금액', value: raw ?? num(p.pay), max: 14, num: true, unit: '원' },
      { key: 'tax:sent:' + p.id, label: '보내는 날', value: on, options: Array.from({ length: 60 }, (_, i) => dayBack(s.today, i)).map((value, i) => ({ value, label: i ? dayKo(value) : `오늘, ${dayKo(value)}` })) }] },
      { t: 'table', rows: [[`소득세 ${w.rate}%`, won(w.a)], [`지방소득세 ${w.rate / 10}%`, won(w.b)], [`${p.name}님께 보낼 돈`, won(w.send), true]] },
      { t: 'fields', id: 'say', one: true, fields: [{ key: 'tax:say:' + p.id, label: '함께 보낼 글', side: '고쳐 쓰셔도 됩니다', value: text, max: 600, multi: true }] }],
    note: none ? '' : `${moved && due >= s.today ? `${m}월 10일이 쉬는 날이라 ` : ''}${dueSay(due, s.today)}`,
    acts: [act('copy', s.talk ? '복사하고 카카오톡 열기' : '글 복사', 'copy', { ui: 'talk', id: p.id, text }, { go: true, disabled: !text }), act('sent', '보냈어요', 'do', { ui: 'paySent', id: p.id }, { ends: true, disabled: !g }), act('drop', '지우기', 'do', { do: 'payDrop', id: p.id }, { ends: true })] });
}
/* ── 부가세 신고하기: 신고하는 달에만 ── */
/* 신고할 기간의 장부에서 빠진 것(solio-tax-reach.cjs의 gapsIn). 장부에 없는 거래는 금액에도 없으니, 그대로 신고하시기 전에 말한다 → [{text: 화면의 말, mail: 세무사님께 드릴 말}] */
function gapsKo(h) {
  const g = h.gaps, out = []; if (!g) return out;
  const { late, torn, thin, bills = [], until, empty, before, wait } = g, end = l => FILE_KO[l.at(-1).kinds.at(-1)], each = l => l.map(x => `${monthsKo(x.months)} ${kindsKo(x.kinds)}`).join(', '), once = '겹치는 거래는 한 번만 셉니다.', upload = `${monthOf(h.to)}월 카드 자료는 ${dayKo(wait || h.to)}쯤 홈택스에 올라옵니다. 그 뒤에 한 번에 받아 넣으시면 됩니다.`, put = (text, how, mail = '') => out.push({ text: `${text} ${how}`, mail });
  if (late) {
    const who = late.all ? '자료는' : `${kindsKo(late.kinds)}${tail(end([late]), '은', '는')}`, day = dayKo(late.day);
    put(`${late.all ? '넣어 주신 ' : ''}${who} ${day}에 받으신 것까지라 그 뒤의 거래가 장부에 없습니다.`, `${wait ? upload : `${dayKo(h.to)}까지로 다시 받아 넣어 주세요.`} ${once}`, `${who} ${day}에 받은 것까지라 그 뒤의 거래는 들어 있지 않습니다.`);
  }
  if (thin.length) put(`${each(thin)}${tail(end(thin), '이', '가')} 장부에 없습니다.`, wait && !late ? upload : '그달의 파일을 받아 넣어 주세요.', `${each(thin)}${tail(end(thin), '은', '는')} 아직 들어 있지 않습니다.`);
  if (torn.length) put(`${each(torn)}${tail(end(torn), '은', '는')} 달이 다 가기 전에 받으신 것뿐이라 남은 날의 거래가 장부에 없습니다.`, `그달을 말일까지로 다시 받아 넣어 주세요.${late ? '' : ` ${once}`}`, `${each(torn)}${tail(end(torn), '은', '는')} 달 가운데에 받은 것까지만 들어 있습니다.`);
  // 월말 날짜로 다음 달 10일까지 끊는 세금계산서. 매입 것이 빠지면 뺄 수 있는 부가세를 못 뺀다
  for (const x of bills) {
    const last = until && x.months.includes(h.to.slice(0, 7)), who = `${monthsKo(x.months)} ${kindsKo(x.kinds)}${tail(FILE_KO[x.kinds.at(-1)], '은', '는')}`;
    put(last && x.months.length === 1 ? `${who} ${dayKo(until)}까지 더 발급될 수 있습니다.` : `${who} 다음 달 10일이 지나기 전에 받으신 것이라 그 뒤에 발급된 것이 빠졌을 수 있습니다.`, `${last ? '그 뒤에' : '그달의 것을'} 다시 받아 넣어 주세요. ${once}`, `${who} 다음 달 10일이 지나기 전에 받은 것이라, 그 뒤에 발급된 것은 들어 있지 않습니다.`);
  }
  if (empty.length) { const which = `${monthsKo(empty)}${empty.length > 2 ? '의' : ''}`; put(`${which} 거래가 장부에 없습니다.`, '그때도 장사하셨으면 그달의 파일을 넣어 주세요.', `${which} 거래는 들어 있지 않습니다.`); }
  if (before.length && !h.vat.when) put(`${monthOf(before.at(-1)) + 1}월보다 앞의 거래는 장부에 없습니다.`, '그 전에도 장사하셨으면 그때의 파일을 넣어 주세요.');
  return out;
}
/* 백 원까지만 말해도 되는 어림 */
const roughly = n => won(n < 1000 ? n : Math.round(n / 100) * 100);
export function mailText(s) {
  const h = s.filing, v = h.vat, open = openOf(h).length, gone = gapsKo(h).map(x => x.mail && ' ' + x.mail).join('');
  return `안녕하세요${s.kind.name ? `, ${s.kind.name}입니다` : ''}. ${h.key.slice(0, 4)}년 ${h.key.endsWith('Y') ? '한 해' : halfWord(h.key)} 부가세 신고 자료를 보내 드립니다. 매출 ${num(v.outN)}건, 부가세를 빼는 지출 ${num(v.innN)}건이고, 장부로 계산해 본 금액은 ${won(v.due)}입니다.${gone}${open ? ` 아직 정하지 못한 거래 ${open}가지는 표에 적어 두었습니다.` : ''} 확인 부탁드립니다.`;
}
/* 기한이 지난 신고에 붙는 말. 낼 세금이 없으면 신고하지 않은 가산세도 없다 */
const lateKo = h => `${!h.vat.due ? '' : !h.late || h.late.days <= 7 ? '늦은 신고 가산세는 기한 뒤 일주일 안에 신고하시면 4분의 3을, 한 달 안이면 절반을 덜어 줍니다. ' : h.late.months <= 1 ? '늦은 신고 가산세는 기한 뒤 한 달 안에 신고하시면 절반을 덜어 줍니다. ' : '늦은 신고 가산세는 기한 뒤 석 달 안에 신고하시면 30%를 덜어 줍니다. '}홈택스에서는 「기한후신고」로 신고합니다.`;
function fileRow(s, ui) {
  const h = s.filing;
  if (!h || h.vat.kind === 'free') return null;
  const v = h.vat, open = openOf(h).length, days = gap(s.today, h.deadline), late = days < 0, self = ui.way === 'b', word = halfWord(h.key), text = ui.fields['tax:mail:text'] ?? mailText(s);
  // 빠진 자료가 있으면 신고보다 그것을 넣으시는 일이 먼저다. 카드 자료가 올라오기 전이면(wait) 그날까지 줄을 내려 두시는 단추가 먼저다: 그날이 되면 지문(fp)이 바뀌어 다시 선다
  const gone = gapsKo(h), hole = h.gaps?.sure === true, wait = hole && h.gaps.wait ? h.gaps.wait : '', put = hole && !wait;
  const common = [{ t: 'big', id: 'due', n: v.due, unit: '원', lines: late ? [`${dayKo(h.deadline)} 기한이 지났습니다`, ...(h.late?.fine ? [`오늘 신고하고 내시면 가산세가 약 ${roughly(h.late.fine)} 더 붙습니다`] : [])] : [days ? `${dayKo(h.deadline)}까지, ${days}일 남았습니다` : `오늘 ${dayKo(h.deadline)}까지입니다`] },
    late || gone.length || open || h.ruled || v.held || v.early || s.doubts?.length || s.lost?.length ? { t: 'alerts', rows: [...gone.map((x, i) => ({ text: x.text, ...(!put && !i ? { act: 'files' } : {}) })), ...(late ? [{ text: lateKo(h) }] : []), ...lostRows(s), ...(open ? [{ text: `아직 정하지 않은 거래 ${open}가지는 세금이 더 나오는 쪽으로 세었습니다.`, act: 'asks' }] : []), ...unsureRows(s), ...heldRows(h), ...toldRows(h)] } : null,
    s.kind.known ? null : kindBlock(), rateBlock(s, h), bornBlock(h, s), { t: 'choice', label: '신고하는 방법', acts: ['way.a', 'way.b'] }];
  const first = { go: !(self && ui.opened) }, files = put ? [pickFiles('파일 넣기', first)] : wait ? [{ ...act('later', `${dayKo(wait)}에 다시 보기`, 'skip', null, { ends: true, undo: true, said: `${dayKo(wait)}에 다시 올려 드립니다.`, ...first }), run: { ledger: 'skip' } }] : [], ways = [...(gone.length && !put ? [pickFiles('파일 넣기', { block: true, quiet: true })] : []), inner('way.a', '세무사님께 맡기기', 'do', { ui: 'way', way: 'a' }, { on: !self }), inner('way.b', '직접 신고하기', 'do', { ui: 'way', way: 'b' }, { on: self }), ...toldActs(h), ...unsureActs(s),
    ...(open ? [inner('asks', '정하러 가기', 'open', { ui: 'go', row: 'ops:tax-asks' })] : []), ...(s.kind.known ? [] : kindActs())];
  const cells = h.form || [];
  return item('tax-file', { rank: 35, title: late ? '부가세 신고 기한이 지났습니다' : '부가세 신고하기', line: late ? '이미 신고하셨으면 「신고했어요」를 눌러 주세요.' : wait ? `${monthOf(h.to)}월 카드 자료는 ${dayKo(wait)}쯤 올라옵니다.` : hole ? '빠진 자료를 넣으시면 낼 금액이 정해집니다.' : v.due ? `${dayKo(h.deadline)}까지 ${won(v.due)}을 내면 됩니다.` : `${dayKo(h.deadline)}까지 신고합니다.`, meta: late ? '기한 지남' : days ? `${days}일 남음` : '오늘까지', fp: [h.key, v.due, ...(late ? ['late'] : []), ...(hole ? [wait ? 'wait' : 'gone'] : [])], head: `${word} 부가세 신고하기`,
    lead: late ? `${h.part ? '간이과세자도 상반기에 세금계산서를 발급하셨으면 7월에 한 번 신고합니다. ' : ''}기한이 지나도 신고하실 수 있습니다. ${v.due ? '하루라도 빠를수록 가산세가 적습니다.' : '낼 부가세가 없어도 신고는 하셔야 합니다.'}` : h.part ? '간이과세자도 상반기에 세금계산서를 발급하셨으면 7월에 한 번 신고합니다. 이때 낸 부가세는 1월 신고에서 뺍니다.' : v.exempt ? '한 해 매출이 4,800만 원에 못 미쳐 낼 부가세는 없지만, 신고는 하셔야 합니다.' : v.due ? '세무사님께 맡기셔도 되고, 직접 신고하셔도 됩니다.' : '장부로는 낼 부가세가 없지만, 신고는 하셔야 합니다.',
    blocks: self ? [...common, { t: 'cells', title: '홈택스에 옮겨 적을 숫자', side: '단추를 누르면 세액이 복사됩니다', cols: ['홈택스 칸 이름', '금액', '세액'],
      rows: [...cells.map(([name, g, x], i) => ({ name, x: g === null ? '' : num(g), y: num(x), act: 'cell.' + i, done: ui.cells.includes(i) })), { sum: true, name: dueWord(h), x: '', y: num(v.due) }] }]
      : [...common, { t: 'fields', id: 'mail', fields: [{ key: 'tax:mail:name', label: '세무사님 이름', value: ui.fields['tax:mail:name'] ?? s.mail.name, hint: '사무소 이름도 됩니다', max: 40 }, { key: 'tax:mail:to', label: '메일 주소', value: ui.fields['tax:mail:to'] ?? s.mail.to, hint: 'name@example.com', max: 254 }] },
        { t: 'fields', id: 'text', one: true, fields: [{ key: 'tax:mail:text', label: '보낼 글', side: '고쳐 쓰셔도 됩니다', value: text, max: 2000, multi: true }] },
        { t: 'files', title: '함께 보낼 파일', side: '누르면 만들어 드립니다', rows: [{ name: '매출과 지출', text: '엑셀' }, { name: '부가세 계산', text: '엑셀' }, { name: '홈택스에서 받은 파일', text: 'zip' }] }, { t: 'say', text: '개인 돈으로 정하신 거래는 빼고 만듭니다. 통장 파일이나 개인 거래가 든 파일은 원본을 넣지 않습니다.' }],
    note: '홈택스가 미리 채워 둔 숫자와 다르면, 내시기 전에 장부에서 그 거래부터 확인해 주세요.',
    acts: self ? [...files, act('hometax', ui.cells.length || ui.opened ? '홈택스 다시 열기' : '홈택스 열기', 'open', { do: 'hometax', keep: true }, { go: !ui.opened && !hole }), act('filed', '신고했어요', 'do', { do: 'filed', key: h.key, way: 'b' }, { ends: true, go: ui.opened === true }), bookAct({}, h), ...ways, ...cells.map(([name, , x], i) => inner('cell.' + i, `${name} 세액 복사`, 'copy', { ui: 'cell', i, text: String(x) }))]
      : [...files, act('pack', '파일 만들고 메일 쓰기', 'do', { ui: 'pack', key: h.key, mark: h.mark, text }, { go: !hole }), late ? act('filed', '신고했어요', 'do', { do: 'filed', key: h.key, way: 'b' }, { ends: true }) : act('sent', '보냈어요', 'do', { do: 'filed', key: h.key, way: 'a' }, { ends: true }), bookAct({}, h), ...ways] });
}

/* ── 빠진 달 채우기: 종합소득세 앞, 1월부터 5월까지 ── */
function yearRow(s) {
  const y = s.year;
  if (!y) return null;
  const n = y.filled.length;
  return item('tax-year', { band: 'week', rank: 785, title: `${y.year}년 빠진 달 파일도 넣어 한 해 장부 만들기`, line: `5월 종합소득세에 쓸 간편장부가 ${n}달 채워졌습니다.`, fp: [y.year, n],
    lead: `빠진 달의 파일을 넣으시면 5월 종합소득세에 쓸 ${y.year}년 장부가 됩니다.`, blocks: [{ t: 'months', title: '채워진 달', side: `12개월 가운데 ${n}개월`, rows: Array.from({ length: 12 }, (_, i) => ({ name: `${i + 1}월`, on: y.filled.includes(i + 1) })) }], note: SAFE,
    acts: [pickFiles(), bookAct({}, { from: `${y.year}-01-01`, to: `${y.year}-12-31` }), act('off', '올해는 넘기기', 'do', { do: 'skip', what: 'year' }, { ends: true })] });
}

/* 지금 설 줄. 새 장부에 신고할 기간의 거래가 있으면(s.cover) 옛 부가세 줄은 본체의 오늘 자료에서 뺀다 */
export function taxRows(s, ui) {
  if (!s || s.ok !== true) return [];
  return [fileRow(s, ui), filesRow(s, ui), asksRow(s, ui), vatRow(s), ...s.pays.slice(0, 8).map((p, i) => payRow(s, ui, p, i)), yearRow(s)].filter(Boolean);
}
