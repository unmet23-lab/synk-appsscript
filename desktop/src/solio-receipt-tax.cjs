'use strict';
// 종이 영수증 한 장이 장부에서 무엇이 되는가(2026-12-24). 부가세를 빼 주는 증빙인지, 비용으로만 적는지, 가산세가 붙을 수 있는지를 가른다. 사진과 파일, 화면은 모른다.
// 조문은 2026-12-24에 국가법령정보센터 본문에서 확인했다. 부가가치세법 법률 제22149호(2027-01-01 시행), 같은 법 시행령 대통령령 제36133호, 소득세법 법률 제22151호(2027-01-01 시행), 같은 법 시행령 대통령령 제36878호, 시행규칙 재정경제부령 제33호, 국세기본법 법률 제21987호.
//
// 부가세를 빼 주는 영수증(부가가치세법 제46조 제3항): 부가세가 따로 적힌 신용카드매출전표 등이다. 직불카드와 결제대행 전표, 현금영수증도 든다(같은 법 시행령 제88조 제4항). 카드가 누구 이름인지는 가리지 않는다.
//   빼 주지 않는 것: 영수증만 끊는 간이과세자에게 산 것(같은 항), 미용과 목욕, 여객운송, 입장권, 미용 목적의 진료, 동물 진료, 무도학원과 자동차운전학원(시행령 제88조 제5항), 사업과 관계없는 것, 승용차, 접대, 면세사업에 쓴 것(법 제39조 제1항 제4호부터 제7호까지).
//   가맹점의 사업자번호가 없는 카드 전표도 빼지 않는다. 홈택스에 등록하지 않은 카드는 수령명세서에 가맹점의 번호마다 나눠 적어 내야 하는데(시행규칙 별지 제16호서식(1)), 솔리오는 어느 카드인지 모른다. 지출증빙 현금영수증은 합계만 적어 낸다.
//   종이 세금계산서는 파는 곳의 사업자번호가 빠지면 공제되지 않는다(법 제32조 제1항, 제39조 제1항 제2호). 그런 것은 solio-receipt.cjs의 wrongIn이 받지 않는다.
//   차와 식사는 장부가 어떤 차인지, 누구와 드셨는지 한 번 여쭌 뒤에 정한다(solio-tax-answers.cjs).
// 간이영수증은 부가세를 빼 주는 증빙이 아니다. 비용으로는 적되, 한 번에 3만 원이 넘으면 그 금액의 2%가 종합소득세에 가산세로 붙을 수 있다(소득세법 제81조의6, 시행령 제208조의2 제1항).
//   3만 원은 부가세까지 더한 금액이다. 그해 새로 시작했거나 지난해 수입이 4,800만 원에 못 미친 가게에는 붙지 않는다(시행령 제132조 제4항, 제147조 제1항). 그것은 종합소득세 갈래가 본다.
//   접대는 3만 원이 넘으면 카드나 현금영수증, 계산서가 있어야 비용이 된다(소득세법 제35조 제2항, 시행령 제83조 제2항). 경조금 20만 원은 여쭙지 않아 여기서 세지 않는다.
const {catOf, mallOf} = require('./solio-tax-words.cjs');
const {inVat} = require('./solio-tax-papers.cjs');

/* 해마다 바뀔 수 있는 값. from: 그 값이 걸리는 첫날. plain: 이보다 큰 간이영수증에 가산세가 붙을 수 있다, treat: 이보다 큰 접대는 카드나 현금영수증이 있어야 한다, fine: 가산세(%), keep: 신고 기한 뒤로 종이를 두는 해.
   2026년과 2027년에 시행되는 판의 값이 같다 */
const RULES = Object.freeze([
  {from: '2026-01-01', plain: 30000, treat: 30000, fine: 2, keep: 5},
  {from: '2027-01-01', plain: 30000, treat: 30000, fine: 2, keep: 5},
]);
const ruleAt = date => RULES.findLast(r => r.from <= date) || RULES[0];

/* 영수증의 종류. card: 카드 전표, proof: 지출증빙 현금영수증, home: 소득공제 현금영수증, plain과 sent: 간이영수증(현금으로 냄, 계좌로 보냄), bill: 종이 세금계산서, note: 종이 계산서 */
const PAYS = Object.freeze(['card', 'proof', 'home', 'plain', 'sent', 'bill', 'note']);
const isPlain = pay => pay === 'plain' || pay === 'sent';
/* 카드로 내도 부가세를 빼 주지 않는 곳(시행령 제88조 제5항). 택시와 기차, 비행기는 장부가 「교통」으로 알아본다.
   CARE: 목욕, 이발, 미용. 거기에 재료와 용품을 대는 곳은 아니다. SHOW: 입장권을 파는 곳, 부가세가 붙는 진료와 동물 진료, 운전학원과 무도학원.
   이름만으로는 다 알 수 없다. 무엇을 하는 곳인지 모르면 셈에 look을 달아 화면이 한마디 덧붙인다 */
const CARE = /미용실|미용원|뷰티\s*(?:살롱|샵|숍)|에스테틱|피부\s*(?:관리|케어|샵|숍)|두피\s*(?:관리|케어)|속눈썹|반영구|헤어(?!밴드|핀)|이발(?:소|관|원)|이용원|바버(?:샵|숍)|(?<!스)네일|왁싱|목욕|사우나|찜질방|온천(?![장동천로역])|(?<![가-힣])스파(?![가-힣])/i, SUPPLY = /재료|용품|도매|유통|자재|기기|화장품|코스메틱|상사|몰(?![가-힣])/;
const SHOW = /영화관|시네마(?!\s*(?:렌탈|장비|툴|기어|카메라))|cgv|메가박스|아쿠아리움|박물관|미술관|동물원|식물원|수목원|에버랜드|롯데월드(?!몰)|서울랜드|레고랜드|캐리비안|놀이공원|테마파크|워터파크|성형외과|피부과|치과(?!재료|기공)|의원|(?<!(?:컴퓨터|노트북|폰|자동차|시계|구두|가방|옷|가전|골프)\s*)병원|동물의료|운전(?:전문|면허)?\s*학원|자동차\s*학원|댄스\s*학원|무도(?:학원|장)/i;
const never = name => SHOW.test(name) || (CARE.test(name) && !SUPPLY.test(name));

/* 영수증에 든 부가세. 산 영수증은 적혀 있을 때만 빼 준다. 돌려받은 전표에 적혀 있지 않으면 합계에 들었다고 본다. 0원으로 두면 앞서 산 것에서 뺀 부가세가 그대로 남아 세금을 적게 내게 된다. 0원이라고 적으신 것은 그대로 듣는다 */
const vatOf = x => x.vat ?? (x.back ? inVat(x.g - (x.free || 0)) : 0);
/* 짐작한 부가세를 장부가 도로 더했을 때 화면에 설 말 */
const GUESSED = '돌려받은 전표에 부가세가 적혀 있지 않아 합계의 11분의 1로 보았습니다.';
/* 비용으로만 적은 것을 돌려받으셨을 때 화면에 설 말 */
const FLAT = '사실 때 부가세를 빼지 않은 것이라 도로 더하지 않습니다.';

/* 식당이나 카페의 영수증에 적을 업종. 장부가 이 말로 식사를 알아보고, 직원과 드신 것인지 한 번 여쭌다 */
const EAT = '식당';

/* → {as: 'line' 카드 줄 | 'bill' 계산서 | 'spend' 비용만 | 'none' 장부에 세지 않음, vat: 낼 부가세에서 뺄 금액, type, deduct: 장부의 줄에 적을 말, why: 부가세 칸에 설 까닭, fine: 가산세가 붙을 수 있는가, ask: 장부가 더 여쭙는 갈래인가(앞서 답하셨으면 장부가 그 답을 쓴다), look: 빼 주지 않는 업종인지 솔리오가 모르는가, say: 부가세를 빼지 않을 때 화면에 설 말}
   x: {date, name, no, g, vat(적혀 있지 않으면 undefined), pay, cat, seller, free, eat, back, flat(돌려받은 것인데 산 영수증을 비용으로만 적었는가. solio-receipt.cjs의 settle)}. kind: 그날 사장님 가게의 과세 종류 */
function fateOf(x, kind = 'normal') {
  const rule = ruleAt(x.date), out = {as: 'line', vat: 0, type: '', deduct: '', why: '', fine: false, ask: false, look: false};
  const off = (why, say, more) => ({...out, why, say, ...more});
  if (isPlain(x.pay) || x.pay === 'home') {
    // 소득공제용 현금영수증은 사업자의 지출증빙이 아니라 부가세를 빼지 않는다. 현금영수증이라 3만 원이 넘어도 가산세는 세지 않는다
    if (x.cat === '접대' && x.g > rule.treat) return off('접대', '3만 원이 넘는 접대는 카드나 지출증빙 현금영수증이 있어야 비용이 됩니다. 이 영수증은 장부에 세지 않습니다.', {as: 'none'});
    if (x.pay === 'home') return off('소득공제용 현금영수증', '소득공제용으로 끊은 현금영수증이라 부가세는 빼지 않고 비용으로만 적습니다. 다음에는 사업자 지출증빙용으로 끊어 달라고 하세요.', {as: 'spend'});
    const fine = x.g > rule.plain;
    return off('간이영수증', `간이영수증은 부가세를 빼 주지 않아 비용으로만 적습니다.${fine ? ` 3만 원이 넘어 종합소득세를 낼 때 가산세 ${rule.fine}%가 붙을 수 있습니다. 다음에는 카드나 지출증빙 현금영수증으로 받아 두세요.` : ''}`, {as: 'spend', fine});
  }
  const paper = x.pay === 'bill' || x.pay === 'note', as = paper ? 'bill' : 'line', cat = catOf(x.name, x.eat ? EAT : ''), word = x.pay === 'bill' ? '세금계산서' : '영수증', vat = vatOf(x);
  // 접대에 쓴 돈의 부가세는 무엇으로 냈든 빼 주지 않는다(부가가치세법 제39조 제1항 제6호). 분류까지 남게 비용으로 더하고, 돌려받은 것만 카드 줄로 덜어 낸다
  if (x.cat === '접대') return off('접대', '접대에 쓴 돈이라 부가세는 빼지 않고 비용으로 적습니다.', x.back ? {as, deduct: 'no'} : {as: 'spend'});
  // 부가세를 적으셨으면 전부 면세인 것이 아니다. 면세 금액을 잘못 읽었을 수 있다
  if (x.pay === 'note' || x.seller === 'free' || (x.free > 0 && x.free === x.g && !(x.vat > 0))) return off('면세', '면세로 산 것이라 뺄 부가세가 없습니다. 비용으로 적습니다.', {as, type: 'free'});
  if (!paper && x.seller === 'simple') return off('간이과세자', '간이과세 가게의 영수증이라 부가세는 빼지 않고 비용으로 적습니다.', {as, type: 'simple'});
  if (x.back && x.flat) return off('부가세를 뺀 적 없음', FLAT, {as, deduct: 'no'});
  // 세액이 0원이면 deduct가 무엇이든 빼 주지 않는다. 「CU」처럼 영문뿐인 이름을 장부가 해외 결제로 보지 않게 yes로 적는다
  if (!(vat > 0)) return off('부가세 0원', `${word}에 부가세가 따로 적혀 있지 않아 빼지 않고 비용으로 적습니다.`, {as, deduct: 'yes'});
  // 전세버스처럼 세금계산서를 끊어 주는 곳은 빼 준다
  if (!paper && cat === '교통') return off('교통 요금', '교통 요금은 부가세를 빼 주지 않습니다. 비용으로 적습니다.', {as});
  if (!paper && never(x.name)) return off('공제되지 않는 업종', '카드로 내셔도 부가세를 빼 주지 않는 업종입니다. 비용으로 적습니다.', {as, deduct: 'no'});
  if (kind === 'free') return off('', '면세 사업이라 부가세는 따로 없고 비용으로 적습니다.', {as, deduct: 'yes', vat: 0});
  // 돌려받은 전표는 앞서 산 것을 따라간다. 번호가 없어도 뺐던 부가세를 도로 더하는 쪽으로 둔다
  if (x.pay === 'card' && !x.no && !x.back) return off('사업자번호 없음', '산 곳의 사업자번호가 없어 부가세는 빼지 않고 비용으로 적습니다. 영수증에 번호가 있으면 적어 주세요.', {as, deduct: 'no'});
  if (cat === '차량' || (!paper && (cat === '식사' || mallOf(x.name)))) return off('', '', {as, deduct: 'yes', ask: true});
  return {...out, as, deduct: 'yes', vat, look: !paper && !cat && !x.back, say: ''};
}
/* 장부에 적히면 어떻게 되는지를 말하는 한 줄. f: fateOf의 답, how: 장부가 그 거래에 입힌 것 {own: 개인 돈인가, open: 여쭐 것이 남았는가, word: 앞서 고르신 답, treat: 접대로 정하신 곳인가, off: 그래서 부가세를 빼지 않는가, once: 카드 내역의 결제와 한 건인가, maybe: 무엇을 하는 곳인지 아직 모르는가}. 모르는 것은 비워 둔다.
   {vat}와 {g}는 화면이 칸의 부가세와 합계로 바꾼다. 둘 가운데 하나가 든 말은 부가세를 빼 준다는 말이고, MORE는 장부가 더 여쭙는다는 말이다 */
const MORE = '장부에 적고, 부가세를 뺄 수 있는지 한 가지만 더 여쭙니다.', josa = w => ((w.charCodeAt(w.length - 1) - 0xac00) % 28 > 0 ? '이라고' : '라고');
function sayOf(f, kind, how = {}) {
  const as = how.word ? `앞서 「${how.word}」${josa(how.word)} 정하신 대로 ` : '';
  if (f.as === 'none') return f.say;
  if (how.own) return as ? `${as}개인 돈으로 적습니다. 가게 비용으로는 세지 않습니다.` : '앞서 개인 돈으로 정하신 곳이라 가게 비용으로는 세지 않습니다.';
  if (!f.ask && !(f.vat > 0)) return f.say;
  if (how.open ?? f.ask) return MORE;
  if (how.off) return `${as || (how.treat ? '앞서 접대로 정하신 곳이라 ' : '')}부가세는 빼지 않고 비용으로 적습니다.`;
  if (how.once) return kind === 'simple' ? '낼 부가세에서 {g}의 0.5%를 한 번만 뺍니다.' : '낼 부가세에서 {vat}을 한 번만 뺍니다.';
  return `${as || (how.maybe ? '부가세를 빼 주는 곳이면 ' : '')}낼 부가세에서 ${kind === 'simple' ? '{g}의 0.5%를' : '{vat}을'} 뺍니다.`;
}

/* 해마다의 합계. list: 장부에 센 영수증과 접대라서 세지 않은 영수증, [값, 셈] 짝. 개인 돈이라고 정하신 것은 셈에 own을 달아 준다. → {'2026': {n, g, own, plain, over, fine, treat}}
   own: 개인 돈이라 비용으로 세지 않은 것, plain: 간이영수증, over: 그 가운데 한 번에 3만 원이 넘는 것, fine: 그 금액에 붙을 수 있는 가산세, treat: 비용으로 세지 않은 접대. 시골의 간이과세 가게나 농부에게 바로 산 것처럼 가산세가 붙지 않는 까닭은 솔리오가 모르니 모두 붙는 쪽으로 센다 */
function yearsOf(list) {
  const out = {}, add = (at, g) => { at.n++; at.g += g; };
  for (const [x, f] of list) {
    const y = out[x.date.slice(0, 4)] ||= {n: 0, g: 0, own: {n: 0, g: 0}, plain: {n: 0, g: 0}, over: {n: 0, g: 0}, fine: 0, treat: {n: 0, g: 0}};
    if (f.own) { add(y.own, x.g); continue; }
    if (f.as === 'none') { add(y.treat, x.g); continue; }
    add(y, x.back ? -x.g : x.g); if (isPlain(x.pay)) add(y.plain, x.g);
    if (f.fine) add(y.over, x.g);
  }
  for (const [y, v] of Object.entries(out)) v.fine = Math.floor(v.over.g * ruleAt(y + '-12-31').fine / 100);
  return out;
}
/* 그해의 종이를 언제까지 두어야 하는가. 신고 기한부터 다섯 해다(소득세법 제160조의2 제1항, 국세기본법 제85조의3 제2항). 신고는 다음 해 5월 31일까지지만, 성실신고확인서를 내는 큰 가게는 6월 30일까지다(소득세법 제70조의2 제2항). 어느 가게인지 솔리오가 모르니 늦은 날로 말한다.
   사진 같은 전자 문서는 공인전자문서센터에 맡긴 것만 종이를 대신한다(같은 조 제4항). 그래서 사진이 있어도 종이를 버리지 마시라고 말한다. 부가세의 보관 기한(부가가치세법 제71조 제3항)은 이보다 이르다 */
const keepUntil = year => `${Number(year) + 1 + ruleAt(year + '-12-31').keep}-06-30`;

module.exports = {RULES, ruleAt, PAYS, EAT, MORE, GUESSED, FLAT, isPlain, never, vatOf, fateOf, sayOf, yearsOf, keepUntil};
