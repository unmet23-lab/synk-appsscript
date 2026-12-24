'use strict';
// 솔리오 장부 시험에 쓰는 지어낸 파일. 이름, 번호, 금액은 모두 만든 값이다. 칸 차례는 홈택스 내려받기와 은행 거래내역의 모양을 따른다.

/* chart: 첫 시트 안에 값이 든 차트를 끼워 넣는다. merge: 첫 시트에서 아래로 합친 칸 [첫 줄, 끝 줄, 칸]. 참·거짓은 그대로, 참·거짓을 내는 수식은 {calc: 값}, 날짜는 {date: 일련번호}, 「2026년 5월」로 보이는 날짜는 {month: 일련번호} */
/* 옛 엑셀(.xls) 한 권을 짓는다: OLE 겉 + BIFF8 속. split이면 함께 쓰는 글 표를 CONTINUE로 쪼갠다 */
function xls(sheets, {split = 0, locked = false, merge = [], chart = false, names = []} = {}) {
  const rec = (type, data) => { const h = Buffer.alloc(4); h.writeUInt16LE(type, 0); h.writeUInt16LE(data.length, 2); return Buffer.concat([h, data]); };
  const u16 = (...v) => { const b = Buffer.alloc(v.length * 2); v.forEach((x, i) => b.writeUInt16LE(x, i * 2)); return b; };
  const strings = [], index = new Map(), idx = s => { if (!index.has(s)) { index.set(s, strings.length); strings.push(s); } return index.get(s); };
  const bof = kind => rec(0x0809, u16(0x0600, kind, 0x0DBB, 0x07CC, 0, 0, 0, 0)), eof = rec(0x000A, Buffer.alloc(0));
  const bodies = sheets.map((rows, no) => {
    const out = [bof(0x10)];
    rows.forEach((row, r) => row.forEach((v, c) => {
      if (v === '' || v === null || v === undefined) return;
      if (typeof v === 'number') { const b = Buffer.alloc(14); b.writeUInt16LE(r, 0); b.writeUInt16LE(c, 2); b.writeUInt16LE(v > 40000 && v < 60000 && !Number.isInteger(v * 1) ? 1 : 0, 4); b.writeDoubleLE(v, 6); out.push(rec(0x0203, b)); return; }
      if (typeof v === 'boolean') { out.push(rec(0x0205, Buffer.concat([u16(r, c, 0), Buffer.from([v ? 1 : 0, 0])]))); return; }
      if (v && typeof v === 'object' && 'calc' in v) { const b = Buffer.alloc(22); b.writeUInt16LE(r, 0); b.writeUInt16LE(c, 2); b[6] = 1; b[8] = v.calc ? 1 : 0; b.writeUInt16LE(0xFFFF, 12); out.push(rec(0x0006, b)); return; }
      if (v && typeof v === 'object') { const b = Buffer.alloc(14); b.writeUInt16LE(r, 0); b.writeUInt16LE(c, 2); b.writeUInt16LE('month' in v ? 2 : 1, 4); b.writeDoubleLE(v.date ?? v.month, 6); out.push(rec(0x0203, b)); return; }
      const b = Buffer.alloc(10); b.writeUInt16LE(r, 0); b.writeUInt16LE(c, 2); b.writeUInt32LE(idx(v), 6); out.push(rec(0x00FD, b));
    }));
    if (!no && chart) { const b = Buffer.alloc(14); b.writeUInt16LE(2, 0); b.writeUInt16LE(2, 2); b.writeDoubleLE(777, 6); out.push(bof(0x20), rec(0x0203, b), eof); }
    if (!no && merge.length) out.push(rec(0x00E5, u16(merge.length, ...merge.flatMap(([a, z, c]) => [a, z, c, c]))));
    out.push(eof);
    return Buffer.concat(out);
  });
  const sstBody = [Buffer.alloc(8)]; sstBody[0].writeUInt32LE(strings.length, 0); sstBody[0].writeUInt32LE(strings.length, 4);
  const sst = [];
  let cur = Buffer.concat(sstBody);
  for (const s of strings) {
    const head = Buffer.alloc(3); head.writeUInt16LE(s.length, 0); head[2] = 1;
    if (split && cur.length + 3 + s.length * 2 > split && s.length > 2) {
      // 글 한가운데서 끊고, 이어지는 조각의 첫 바이트에 글자 폭을 다시 적는다
      sst.push(Buffer.concat([cur, head, Buffer.from(s.slice(0, 2), 'utf16le')])); cur = Buffer.concat([Buffer.from([1]), Buffer.from(s.slice(2), 'utf16le')]);
    } else cur = Buffer.concat([cur, head, Buffer.from(s, 'utf16le')]);
  }
  sst.push(cur);
  const xf = id => { const b = Buffer.alloc(20); b.writeUInt16LE(id, 2); return rec(0x00E0, b); };
  const head = [bof(0x05), ...(locked ? [rec(0x002F, Buffer.alloc(6))] : []), xf(0), xf(14), rec(0x041E, Buffer.concat([u16(170, 8), Buffer.from([1]), Buffer.from('yyyy"년"m', 'utf16le')])), xf(170)];
  const sheetRec = (at, name) => { const n = Buffer.from(name, 'utf16le'), b = Buffer.alloc(8 + n.length); b.writeUInt32LE(at, 0); b[6] = name.length; b[7] = 1; n.copy(b, 8); return rec(0x0085, b); };
  const nameOf = i => names[i] || 'Sheet' + (i + 1);
  const tail = [...sst.map((b, i) => rec(i ? 0x003C : 0x00FC, b)), eof], fixed = Buffer.concat([...head, ...sheets.map((_, i) => sheetRec(0, nameOf(i))), ...tail]).length;
  let at = fixed;
  const bounds = bodies.map((b, i) => { const r = sheetRec(at, nameOf(i)); at += b.length; return r; });
  return ole('Workbook', Buffer.concat([...head, ...bounds, ...tail, ...bodies]));
}
/* 한 흐름만 든 OLE 복합 파일(512바이트 칸). 4096바이트보다 짧으면 채워서 큰 흐름으로 둔다 */
function ole(name, data) {
  const S = 512, size = Math.max(data.length, 4096), body = Buffer.concat([data, Buffer.alloc(Math.ceil(size / S) * S - data.length)]), n = body.length / S;
  const fatSectors = Math.ceil((n + 2 + 8) / 128), total = n + 1 + fatSectors, fat = Buffer.alloc(fatSectors * S, 0xFF);
  for (let i = 0; i < n; i++) fat.writeUInt32LE(i === n - 1 ? 0xFFFFFFFE : i + 1, i * 4);
  fat.writeUInt32LE(0xFFFFFFFE, n * 4);
  for (let i = 0; i < fatSectors; i++) fat.writeUInt32LE(0xFFFFFFFD, (n + 1 + i) * 4);
  const dir = Buffer.alloc(S), entry = (at, nm, type, start, len) => { const b = Buffer.from(nm, 'utf16le'); b.copy(dir, at); dir.writeUInt16LE(b.length + 2, at + 64); dir[at + 66] = type; dir.writeUInt32LE(0xFFFFFFFF, at + 68); dir.writeUInt32LE(0xFFFFFFFF, at + 72); dir.writeUInt32LE(type === 5 ? 1 : 0xFFFFFFFF, at + 76); dir.writeUInt32LE(start, at + 116); dir.writeUInt32LE(len, at + 120); };
  entry(0, 'Root Entry', 5, 0xFFFFFFFE, 0); entry(128, name, 2, 0, size);
  const h = Buffer.alloc(S); Buffer.from('d0cf11e0a1b11ae1', 'hex').copy(h); h.writeUInt16LE(0x3E, 24); h.writeUInt16LE(3, 26); h.writeUInt16LE(0xFFFE, 28); h.writeUInt16LE(9, 30); h.writeUInt16LE(6, 32);
  h.writeUInt32LE(fatSectors, 44); h.writeUInt32LE(n, 48); h.writeUInt32LE(4096, 56); h.writeUInt32LE(0xFFFFFFFE, 60); h.writeUInt32LE(0xFFFFFFFE, 68); h.fill(0xFF, 76);
  for (let i = 0; i < fatSectors; i++) h.writeUInt32LE(n + 1 + i, 76 + i * 4);
  void total;
  return Buffer.concat([h, body, dir, fat]);
}

const ME = '123-45-67890';
const INVOICE = ['작성일자', '승인번호', '발급일자', '전송일자', '공급자사업자등록번호', '종사업장번호', '상호', '대표자명', '주소', '공급받는자사업자등록번호', '종사업장번호', '상호', '대표자명', '주소', '합계금액', '공급가액', '세액', '전자세금계산서 분류', '전자세금계산서종류', '발급유형', '비고', '영수/청구 구분', '공급자 이메일', '공급받는자 이메일1', '공급받는자 이메일2', '수탁사업자등록번호', '상호', '품목일자', '품목명'];
/* 홈택스 세금계산서 목록. rows: [날짜, 승인번호, 상대 번호, 상대 상호, 공급가액, 세액, 품목] */
function invoices(side, rows, {free = false, me = ME} = {}) {
  const won = n => n.toLocaleString('en-US'), drop = r => (free ? r.filter((_, i) => i !== 16) : r);
  const body = rows.map(([d, ap, no, name, s, v, item]) => {
    const r = Array(29).fill(''); r[0] = d; r[1] = ap; r[2] = d; r[3] = d;
    const [mine, other] = side === 'io' ? [4, 9] : [9, 4];
    r[mine] = me; r[mine + 2] = '만든 사진관'; r[mine + 3] = '김가상'; r[other] = no; r[other + 2] = name; r[other + 3] = '이가상';
    r[14] = won(s + v); r[15] = won(s); r[16] = won(v); r[17] = free ? '전자계산서' : '전자세금계산서'; r[18] = '일반'; r[28] = item || '';
    return drop(r);
  });
  const S = i => rows.reduce((n, r) => n + r[i], 0);
  return [['사업자 등록번호', me, '', '', '상호', '만든 사진관', '대표자 명', '김가상'], [], ['총 합계금액', won(S(4) + S(5)), '', '총 공급가액', won(S(4)), '', ...(free ? [] : ['총 세액', won(S(5))])], [],
    [`${side === 'io' ? '매출' : '매입'} 전자(수정) ${free ? '계산서' : '세금계산서'} 목록조회`], drop(INVOICE), ...body];
}
/* 홈택스 사업용 신용카드 사용내역. rows: [날짜, 가맹점, 번호, 공급가액, 세액, 공제여부, 가맹점유형] */
const bizCards = rows => [['승인일자', '카드사', '카드번호', '가맹점 사업자번호', '가맹점명', '공급가액', '세액', '봉사료', '합계금액', '가맹점유형', '업태', '업종', '공제여부결정', '비고'],
  ...rows.map(([d, name, no, s, v, de = '공제', ty = '일반과세자']) => [d, '만든카드', '1234-****-****-5678', no, name, s.toLocaleString('en-US'), v.toLocaleString('en-US'), '0', (s + v).toLocaleString('en-US'), ty, '', '', de, ''])];
/* 현금영수증 매출내역. rows: [일시, 총금액, 승인번호, 거래구분] */
const cashes = rows => [['현금영수증 매출내역 조회'], ['매출일시', '공급가액', '부가세', '봉사료', '총금액', '승인번호', '발급수단', '거래구분', '비고'],
  ...rows.map(([d, g, ap, st = '승인거래']) => { const v = Math.round(g / 11); return [d, String(g - v), String(v), '0', String(g), ap, '010-****-0000', st, '']; })];
/* 카드 매출: 달마다 합계(홈택스) */
const cardMonths = rows => [['신용카드·판매(결제)대행 매출자료 조회'], ['승인년월', '건수', '매출액계', '신용카드 결제', '구매전용카드 결제', '봉사료'], ...rows.map(([m, n, g]) => [m, String(n), g.toLocaleString('en-US'), g.toLocaleString('en-US'), '0', '0'])];
/* 카드 매출: 건마다(카드 조회 서비스). rows: [일자, 시각, 카드사, 승인번호, 금액] */
const cardSales = rows => [['카드 매출 승인내역'], ['거래일자', '거래시간', '카드사', '승인번호', '승인금액', '거래구분'], ...rows.map(([d, t, c, ap, g]) => [d, t, c, ap, String(g), g < 0 ? '취소' : '승인'])];
/* 은행 거래내역. rows: [일시, 내용, 출금, 입금, 잔액] */
const bank = (rows, {no = '111-222-333444', head = ['거래일시', '적요', '내용', '출금액(원)', '입금액(원)', '거래후잔액(원)', '거래점']} = {}) => [['거래내역조회'], ['계좌번호', no, '', '예금주명', '김가상'], head,
  ...rows.map(([d, name, o, i, left]) => [d, '이체', name, o ? o.toLocaleString('en-US') : '0', i ? i.toLocaleString('en-US') : '0', (left ?? 0).toLocaleString('en-US'), '만든지점'])];
const csv = rows => rows.map(r => r.map(v => (/[",\n]/.test(v) ? '"' + String(v).replaceAll('"', '""') + '"' : v)).join(',')).join('\r\n');
/* 화면이 답과 함께 보내는 물음의 표. 장부에서 고른 거래(id)면 그 줄의 것, 아니면 오늘 목록이 보인 물음의 것이다 */
async function markOf(tax, {group, key, id}) {
  const all = await tax.snapshot();
  if (id === undefined) return [all.now, all.filing].find(h => h?.key === key)?.asks.find(q => q.key === group)?.mark || '없음';
  for (const year of (await tax.ledger({})).years || []) { const r = (await tax.ledger({year})).rows.find(x => x.id === id); if (r) return r.mark || '없음'; }
  return '없음';
}

module.exports = {xls, invoices, bizCards, cashes, cardMonths, cardSales, bank, csv, markOf, ME};
