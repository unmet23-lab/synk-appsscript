// 4화와 5화 소리의 배역표(2026-12-19): 역마다 목소리 하나와 줄마다의 연기 꼬리표. 3화 배역표(experiences/drama/qa/3화재생-20261217/목소리/배역.mjs)를 두 화에 맞게 고쳤다.
// 글은 여기 적지 않고 녹음 목록(pilot/story/recordings-ep04.mjs 61줄, pilot/_src/recordings-ep05.mjs 78줄)에서 가져온다.
//   · 머리는 녹음 기록 이름 그대로다(ep04-harin → s1/소리/ep04-harin.json). 같은 사람도 화마다 줄이 달라 화마다 따로 적는다.
//   · 줄[번호]의 첫 칸은 줄 머리에 붙는 꼬리표다. 그 뒤의 [찾을 글, 꼬리표]는 줄 안의 그 글 바로 앞에 꼬리표를 넣는다.
//     꼬리표는 대본 지문에서 왔다. 한 줄 안에서는 가까운 결끼리만 바꾼다(멀리 바꾸면 앞뒤 크기가 7~10dB 갈린다, docs/일레븐랩스_기능표.md 8).
//   · 길 「대화」는 일레븐랩스 공식 API의 text-to-dialogue로 한 역의 줄을 한 번에 이어 읽힌다(2화와 3화와 같다, 안정 0.5).
//     「한줄」은 text-to-speech로 줄마다 따로 굽는다. 모범 읽기만 이 길이다(Emma, 안정 0.8, 닮음 0.75, 3화와 같다).
//   · 묶음은 한 기록 안에서 줄마다 다른 사람이 말하는 역이다(5화 관객: 대본 「줄마다 다른 사람」). 묶음마다 따로 이어 읽힌다.
//   · 음색은 놓기 전에 그 역의 줄 결을 기준 녹음 쪽으로 옮기는 보정이다. 태오만 쓴다(2화와 같은 「1화 태오 녹음 결에 맞춘 음색 보정, 세기 0.9」).
//   · 읽기글은 굽는 글에서만 숫자나 로마자를 읽는 말로 푼다. 녹음 기록의 「말」은 대본 그대로다.
//     받아 적은 글은 대본 글과 견주고, 숫자나 로마자를 푼 줄은 푼 글과도 견준다(「3시」를 「세 시」로 적어도 같다).
//   · 받아쓰기허용[번호]는 받아 적은 글이 대본과 달라도 놓는 줄이다. 들은 귀가 모두 「글」 가운데 하나와 같게 적었을 때만 놓고,
//     「까닭」을 녹음 기록의 「인정」 칸에 남긴다. 하린 4번(발음 표기 「익쑤캐지겓쬬」)이 이 줄이다.
// 앞 화에서 이어 쓰는 목소리: 태오 Lij(2화), 서하 Yimi, 하린 Chaemong, 지호 MJ, 정 실장 Kang(2화), 회장 Jivin, 부스 손님 Jaewon(3화),
// 카린 Jihyun, 태혁 Suhyun(2화), 모범 읽기 Emma(2화와 3화). 두 팀의 상대역, 비주얼, 막내는 2화가 두 리더에 쓴 방법 그대로
// PULSE 보이스 프로필 v5(docs/마케팅/PULSE_AI모델_캐스팅_20260930/아이돌_보이스프로필_v5.json)에 적힌 일레븐랩스 목소리를 쓴다.
// 엄마, 의사, 약사, 무대감독, 관객, 어르신, 국제처 담당자는 새로 골랐다. 고른 까닭과 견준 후보는 고름.md에 있다.
// 한 역의 목소리를 바꾸려면 이 표에서 이름과 id만 바꾸고 굽기.mjs --실행 --역 <머리>를 돌린다.

export const 대화설정 = Object.freeze({ stability: 0.5 });
export const 한줄설정 = Object.freeze({ stability: 0.8, similarity_boost: 0.75 });

const 같음 = (표) => Object.freeze(Object.fromEntries(Object.entries(표).map(([k, v]) => [k, Object.freeze(v)])));

export const 배역 = Object.freeze({
 // ── 4화 ──
 'ep04-mom': { 역: '엄마', 길: '대화', 이름: 'Hyuny', id: 'R4CQThNSazjDsmiKjOXa', 줄: {
  1: ['[playfully] [enunciating]'],
 } },
 'ep04-doctor': { 역: '의사', 길: '대화', 이름: 'Darae', id: 'dtMRFtN5a08FfwTiGG0n', 줄: {
  1: ['[calm] [kindly]'],
  2: ['[calm]'],
  3: ['[politely] [curious]'],
  4: ['[gently] [reassuring]'],
  5: ['[gently] [kindly]'],
 } },
 'ep04-senior': { 역: '선배', 길: '대화', 이름: 'Lij', id: 'u5V9D9qTP25lmjepYOSC',
  음색: { 기준: ['ep01-senior-01.mp3', 'ep01-senior-02.mp3', 'ep01-senior-03.mp3', 'ep01-senior-04.mp3', 'ep01-senior-05.mp3', 'ep01-senior-06.mp3', 'ep01-senior-07.mp3'], 세기: 0.9, 까닭: '1화 태오 녹음 결에 맞춘 음색 보정(세기 0.9)' },
  줄: {
  1: ['[friendly] [casually]'],
  2: ['[softly] [playfully]'],
 } },
 'ep04-pharmacist': { 역: '약사', 길: '대화', 이름: 'Jake', id: 'q5opP0zJPCcJBRD3F5Ay', 줄: {
  1: ['[friendly] [clearly]'],
  2: ['[kindly] [caring]'],
  3: ['[politely]'],
  4: ['[apologetic] [politely]'],
  5: ['[gently] [kindly]'],
 } },
 'ep04-jung': { 역: '정실장', 길: '대화', 이름: 'Kang', id: '8G6jifm9f1BhHXadvwOt', 줄: {
  1: ['[flatly] [dryly]'],
  2: ['[calm] [flatly]'],
  3: ['[flatly] [businesslike]'],
  4: ['[calm] [businesslike]'],
  5: ['[calm] [flatly]'],
  6: ['[calm] [firmly]'],
  7: ['[calm] [flatly]'],
 } },
 'ep04-partner-rivet': { 역: '레아', 길: '대화', 이름: 'Sora', id: 'Z7pHpgc8e1eHDCZ8QfSX', 줄: { 1: ['[politely] [calm]'] } },
 'ep04-partner-noctin': { 역: '도하', 길: '대화', 이름: 'Jaemok', id: 'nuOT4mQEuQlPQtsIYH0a', 줄: { 1: ['[politely] [calm]'] } },
 'ep04-harin': { 역: '하린', 길: '대화', 이름: 'Chaemong', id: 'DGDjWy2CQ8Ishu0meQte',
  받아쓰기허용: { 4: { 글: ['익숙해지겠죠.'], 까닭: '대본 글 「익쑤캐지겓쬬.」는 「익숙해지겠죠」를 소리 나는 대로 적은 발음 표기다. 굽는 글은 표준 표기로 주어 그 발음으로 읽혔고, 받아쓰기 귀는 소리를 표준 표기로 적는다' } },
  줄: {
  1: ['[thinking] [unsure]', ['…아마도', '[hesitant]']],
  2: ['[playfully]', ['근데 나 늦으면', '[teasing]']],
  3: ['[determined]'],
  4: ['[slowly] [enunciating]'],
  5: ['[casually] [flatly]'],
  6: ['[out of breath] [excited]'],
  7: ['[gently] [warmly]'],
  8: ['[quietly] [softly]'],
 } },
 'ep04-visual-rivet': { 역: '루이', 길: '대화', 이름: 'Song Minji', id: 'p2xZkzkFxWKwxEX7emTj', 줄: { 1: ['[firmly] [flatly]'] } },
 'ep04-visual-noctin': { 역: '카일', 길: '대화', 이름: 'Hanul', id: '9wRywvNDV9ZqRYcUarba', 줄: { 1: ['[firmly] [flatly]'] } },
 'ep04-maknae-rivet': { 역: '윤슬', 길: '대화', 이름: 'Yoori', id: 'Tidwm4B0bzuRBhn59G2P', 줄: { 1: ['[frustrated] [loudly]'], 2: ['[cheerful] [excited]'] } },
 'ep04-maknae-noctin': { 역: '제이든', 길: '대화', 이름: 'Mr.J', id: '4tnmdm623RXdJI9qJ3yn', 줄: { 1: ['[frustrated] [loudly]'], 2: ['[cheerful] [excited]'] } },
 'ep04-leader-rivet': { 역: '카린', 길: '대화', 이름: 'Jihyun', id: 'l9GzD9dSj1MfqaciIXaK', 줄: { 1: ['[warmly] [casually]'] } },
 'ep04-leader-noctin': { 역: '태혁', 길: '대화', 이름: 'Suhyun', id: '6Xm2Zt2645PEKQsDN1aw', 줄: { 1: ['[warmly] [casually]'] } },
 'ep04-chair': { 역: '회장', 길: '대화', 이름: 'Jivin', id: 'Lg25ckkY3fUgahqDoAud', 줄: {
  1: ['[flatly] [deadpan]'],
  2: ['[deadpan]'],
  3: ['[flatly]'],
  4: ['[deadpan] [flatly]'],
  5: ['[deadpan] [calm]'],
  6: ['[calm] [deadpan]'],
 } },
 'ep04-model': { 역: '모범', 길: '한줄', 이름: 'Emma', id: '9vTWeZwjAkqIiZJdCarV', 줄: {
  1: ['[casually]'],
  2: ['[weakly] [slowly]'],
  3: ['[weakly]'],
  4: ['[surprised] [curious]'],
  5: ['[worried]'], // 판 a, b는 [quietly] [worried]로 구웠는데 두 판 모두 「어떻게 해요」를 「어떡해요」로 줄여 읽었다
  6: ['[thinking] [matter-of-fact]'],
  7: ['[seriously] [firmly]'],
  8: ['[firmly] [playfully]'],
  9: ['[calling out] [warmly]'],
  10: ['[gently] [thoughtfully]'],
  11: ['[brightly] [cheerful]'],
  12: ['[excited]'],
  13: ['[tired] [politely]'],
  14: ['[casually] [tired]'],
  15: ['[politely] [friendly]'],
  16: ['[apologetic] [sincerely]'],
  17: ['[politely] [curious]'],
 } },

 // ── 5화 ──
 'ep05-jiho': { 역: '지호', 길: '대화', 이름: 'MJ', id: 'jctVgUrrEJoJjGpfN5Ef', 줄: {
  1: ['[calm] [formal]'],
  2: ['[curious] [politely]'],
  3: ['[flatly] [formal]'],
  4: ['[deadpan] [quietly]'],
 } },
 'ep05-chair': { 역: '회장', 길: '대화', 이름: 'Jivin', id: 'Lg25ckkY3fUgahqDoAud', 줄: {
  1: ['[deadpan] [solemnly]'],
  2: ['[deadpan] [flatly]'],
 } },
 'ep05-harin': { 역: '하린', 길: '대화', 이름: 'Chaemong', id: 'DGDjWy2CQ8Ishu0meQte', 줄: {
  1: ['[warmly] [confident]'],
  2: ['[sincerely] [surprised]'],
  3: ['[gently] [slowly]'],
  4: ['[quietly] [warmly]'],
  5: ['[curious] [softly]'],
 } },
 'ep05-jung': { 역: '정실장', 길: '대화', 이름: 'Kang', id: '8G6jifm9f1BhHXadvwOt', 줄: {
  1: ['[calm] [curious]'],
  2: ['[calm]'],
  3: ['[calm] [businesslike]'],
  4: ['[calm] [businesslike]'],
  5: ['[calm] [businesslike]'],
  6: ['[calm] [warmly]'],
  7: ['[politely] [businesslike]'],
  8: ['[calm] [businesslike]'],
  9: ['[calm] [businesslike]'],
  10: ['[warmly] [calm]'],
 },
  받아쓰기허용: { 4: { 글: ['연기 보고 팀에서 먼저 물어 왔어요. 멤버로도 설레요?'], 까닭: '대본의 「설래요」는 「서다」에 「-ㄹ래요」가 붙은 말(멤버로도 무대에 서겠느냐)이다. 「설레요」와 소리가 같아 받아쓰기 귀는 더 흔한 낱말로 적는다' } },
 },
 'ep05-seoha': { 역: '서하', 길: '대화', 이름: 'Yimi', id: 'TLp6VWy7y0kTr5KDx4gQ', 줄: {
  1: ['[calm] [friendly]'],
  2: ['[quietly] [pleased]'],
 } },
 'ep05-customer': { 역: '부스손님', 길: '대화', 이름: 'Jaewon', id: 'CcEnHvRQWqsfDDMt24RK', 줄: {
  1: ['[curious]'],
  2: ['[amazed] [delighted]'],
 } },
 'ep05-stage': { 역: '무대감독', 길: '대화', 이름: 'Kyung Hoon', id: 'JsyP5NIpAZhfPw5mwSP0', 줄: {
  1: ['[firmly] [briskly]'],
  2: ['[apologetic] [formal]'],
  3: ['[calm] [casually]'],
  4: ['[politely] [briskly]'],
  5: ['[casually] [briskly]'],
  6: ['[casually] [calm]'],
 } },
 'ep05-audience': { 역: '관객', 길: '대화',
  // 대본 「줄마다 다른 사람」. 1번은 옆 줄에서 목소리를 높이는 손님, 2번과 3번은 표를 집에 두고 온 다음 손님(규칙대로 말하면 휴대폰 표를 찾는다),
  // 되묻기 4~6번은 학생이 처음 표를 확인해 주는 입구 손님이다(학생의 「오후 다섯 시 공연 표 맞죠?」를 듣는 사람).
  묶음: [
   { 사람: '옆 줄 손님', 이름: 'Lee Beom-woo', id: 'b2frZ2qBvod01w9phlVH', 번호: [1] },
   { 사람: '표를 두고 온 손님', 이름: 'Haeun', id: 'nMMuB1GJKX8pVED6FALk', 번호: [2, 3] },
   { 사람: '입구 손님', 이름: 'Coco', id: '3TK0lmDCrufIhGmmRUMO', 번호: [4, 5, 6] },
  ],
  줄: {
  1: ['[angry] [loudly]'],
  2: ['[pleading]'],
  3: ['[relieved] [excited]'],
  4: ['[confused]'],
  5: ['[apologetic]'],
  6: ['[kindly] [reassuring]'],
 } },
 'ep05-elder': { 역: '어르신', 길: '대화', 이름: 'Bongpal', id: 'PLfpgtLkFW07fDYbUiRJ', 줄: {
  1: ['[slowly] [tired]'],
  2: ['[confused] [loudly]'],
  3: ['[apologetic] [slowly]'],
  4: ['[warmly] [slowly]'],
 } },
 'ep05-office': { 역: '담당자', 길: '대화', 이름: 'Sujin', id: 'oGV8pbtfEm7fbDPdSfrx', 줄: {
  1: ['[politely] [businesslike]'],
  2: ['[calm]'],
  3: ['[calm] [slowly]'],
  4: ['[kindly] [politely]'],
  5: ['[politely]'],
  6: ['[apologetic] [politely]'],
  7: ['[gently] [reassuring]'],
 } },
 'ep05-model': { 역: '모범', 길: '한줄', 이름: 'Emma', id: '9vTWeZwjAkqIiZJdCarV', 줄: {
  1: ['[excited] [cheerful]'],
  2: ['[politely] [carefully]'],
  3: ['[calm] [matter-of-fact]'],
  4: ['[warmly] [cheerful]'],
  5: ['[warmly] [sincerely]'],
  6: ['[cheerful] [playfully]'],
  7: ['[embarrassed]'], // 판 a, b는 [embarrassed] [amused]로 구웠는데 두 판 모두 첫 「아,」가 웃음에 묻혀 귀 둘이 듣지 못했다
  8: ['[warmly] [politely]'],
  9: ['[grateful] [cheerful]'],
  10: ['[politely] [clearly]'],
  11: ['[apologetic] [politely]'],
  12: ['[politely] [calm]'],
  13: ['[kindly] [politely]'],
  14: ['[sincerely] [enunciating]'],
  15: ['[friendly] [shyly]'],
  16: ['[friendly] [shyly]'],
  17: ['[friendly] [shyly]'],
  18: ['[friendly] [shyly]'],
  19: ['[nervously] [cheerful]'],
  20: ['[sincerely] [seriously]'],
  21: ['[sincerely] [seriously]'],
  22: ['[sincerely] [seriously]'],
  23: ['[friendly] [eager]'],
  24: ['[friendly] [eager]'],
  25: ['[friendly] [eager]'],
  26: ['[friendly] [cheerful]'],
  27: ['[politely] [friendly]'],
  28: ['[confident] [friendly]'],
  29: ['[friendly] [casually]'],
  30: ['[grateful] [warmly]'],
 } },
});

/** 굽는 글에서만 바꿔 읽히는 자리: 머리 → { 번호: [[대본 글, 읽는 글]] }. 숫자를 읽는 말로, 로마자를 우리말 소리로 푼다. */
export const 읽기글 = 같음({
 'ep04-pharmacist': { 1: [['30분', '삼십 분']] },
 'ep04-jung': { 4: [['2차는', '이 차는']], 7: [['예비 3번', '예비 삼 번']] },
 'ep04-harin': { 3: [['3시 15분', '세 시 십오 분']], 4: [['익쑤캐지겓쬬', '익숙해지겠죠']], 6: [['1분', '일 분']] },
 'ep04-maknae-rivet': { 2: [['2차', '이 차']] },
 'ep04-maknae-noctin': { 2: [['2차', '이 차']] },
 'ep04-model': { 8: [['3시 15분', '세 시 십오 분']] },
 'ep05-jung': { 3: [['3분', '삼 분']], 7: [['PULSE', '펄스']], 9: [['1화', '일 화']] },
 'ep05-model': { 7: [['아, 저는', '아... 저는']], 15: [['3시', '세 시']], 16: [['3시', '세 시']], 17: [['3시', '세 시']], 18: [['3시', '세 시']] },
});

/** 새 역을 고를 때 같은 줄로 견준 공유 목소리. 묶음이 있는 역은 후보마다 맡을 묶음 차례(묶음)가 있다. 고른 까닭은 고름.md에 있다. */
export const 후보 = Object.freeze({
 'ep04-mom': Object.freeze([
  { 이름: 'Sunja', id: 'WgprsrXyIhhsM0RgsoEI' },
  { 이름: 'Eunhye', id: 'ZubHeGTOAkECknc02Zmo' },
  { 이름: 'Hyuny', id: 'R4CQThNSazjDsmiKjOXa' },
 ]),
 'ep04-doctor': Object.freeze([
  { 이름: 'Aroma', id: 'MQOgFGDKQWQ7HTjsC169' },
  { 이름: 'Yuna Kim', id: 'JguuvPsf0F2TNXefsblh' },
  { 이름: 'Darae', id: 'dtMRFtN5a08FfwTiGG0n' },
 ]),
 'ep04-pharmacist': Object.freeze([
  { 이름: 'Sammy', id: 'hp3u3xWyyDK3Zr5h8Ltt' },
  { 이름: 'Jake', id: 'q5opP0zJPCcJBRD3F5Ay' },
  { 이름: 'Rowan', id: '5LbhUNiU0e2s8EafwnT5' },
 ]),
 'ep05-stage': Object.freeze([
  { 이름: 'Kyung Hoon', id: 'JsyP5NIpAZhfPw5mwSP0' },
  { 이름: 'Jinho', id: 'nrHAD53jYEGsNyVoQiv6' },
  { 이름: 'Ryu', id: 'MBl9MljwhAX4ujkgRKvb' },
  { 이름: 'Dan', id: 'yUhh6u2RvOjeCsWPEaEg' },
 ]),
 'ep05-audience': Object.freeze([
  { 이름: 'Lee Beom-woo', id: 'b2frZ2qBvod01w9phlVH', 묶음: 0 },
  { 이름: 'Supwayb', id: 'QzNbwe6PI5pPYz1odH4j', 묶음: 0 },
  { 이름: 'Haeun', id: 'nMMuB1GJKX8pVED6FALk', 묶음: 1 },
  { 이름: 'Aria', id: 'O2KReOFLpoR65nz6C9Se', 묶음: 1 },
  { 이름: 'Miri', id: 'P6N2WRWYH6YwD58bCopQ', 묶음: 2 },
  { 이름: 'Coco', id: '3TK0lmDCrufIhGmmRUMO', 묶음: 2 },
 ]),
 'ep05-elder': Object.freeze([
  { 이름: 'MJay', id: 'SrkN8J8D7m8bAtmS0uiq' },
  { 이름: 'Bongpal', id: 'PLfpgtLkFW07fDYbUiRJ' },
  { 이름: 'Baek San', id: 'UUeYkdN1qaI7Ihjcb3zW' },
 ]),
 'ep05-office': Object.freeze([
  { 이름: 'Suri', id: '6yh8zsNIy3q3oI4ztsmm' },
  { 이름: 'Sujin', id: 'oGV8pbtfEm7fbDPdSfrx' },
  { 이름: 'Hyerim', id: 'Tmo9d2579FXr2wO9aMqa' },
  { 이름: 'Momo', id: 'rbKgwH3kYRuQJ6ZJRFGP' },
 ]),
});

/** 꼬리표를 붙인 굽기용 글. 찾을 글이 대본에서 사라졌으면 멈춘다(꼬리표가 엉뚱한 데 붙거나 조용히 빠지지 않게). */
export function 꼬리표글(글, 꼬리표, { 꼬리표없이 = false } = {}) {
 const [머리, ...안] = 꼬리표;
 let 낸 = 글;
 for (const [찾을, 표] of 안) {
  if (!낸.includes(찾을)) throw new Error(`꼬리표를 붙일 글 「${찾을}」이 대본 줄에 없다: ${글}`);
  if (!꼬리표없이) 낸 = 낸.replace(찾을, () => `${표} ${찾을}`);
 }
 return 꼬리표없이 ? 낸 : `${머리} ${낸}`;
}

/** 대본 글을 굽는 글로: 읽기글을 풀고 꼬리표를 붙인다. */
export function 굽는글(머리, 줄, 선택 = {}) {
 const 역 = 배역[머리];
 let 글 = 줄.text;
 for (const [대본, 읽기] of 읽기글[머리]?.[줄.n] || []) {
  if (!글.includes(대본)) throw new Error(`읽기글 「${대본}」이 대본 줄에 없다: ${줄.text}`);
  글 = 글.replace(대본, () => 읽기);
 }
 // 꼬리표의 찾을 글은 대본 글에서 찾으므로 읽기글이 그 자리를 바꾸면 안 된다.
 return 꼬리표글(글, 역.줄[줄.n], 선택);
}

/** 대본 줄 수와 꼬리표 수가 같은지, 묶음이 모든 줄을 한 번씩 덮는지 본다. */
export function 줄맞추기(머리, 줄들) {
 const 역 = 배역[머리];
 if (!역) throw new Error(`모르는 역: ${머리}`);
 const 번호들 = Object.keys(역.줄).map(Number).sort((a, b) => a - b);
 if (줄들.length !== 번호들.length || 줄들.some((l, i) => l.n !== 번호들[i])) throw new Error(`${머리}: 대본은 ${줄들.length}줄인데 꼬리표는 ${번호들.length}줄이다`);
 if (역.묶음) {
  const 덮은 = 역.묶음.flatMap((g) => g.번호).sort((a, b) => a - b);
  if (JSON.stringify(덮은) !== JSON.stringify(번호들)) throw new Error(`${머리}: 묶음이 줄을 한 번씩 덮지 않는다(${덮은.join(',')})`);
 }
}

/** 한 번에 이어 읽힐 단위. 묶음이 없으면 역 하나가 한 단위, 있으면 묶음마다 한 단위다. 키는 기록과 파일 이름에 붙는다. */
export function 부름단위(머리, 줄들) {
 줄맞추기(머리, 줄들);
 const 역 = 배역[머리];
 if (!역.묶음) return [{ 키: '', 이름: 역.이름, id: 역.id, 사람: null, 줄들 }];
 return 역.묶음.map((g, k) => ({ 키: `g${k}`, 이름: g.이름, id: g.id, 사람: g.사람, 줄들: 줄들.filter((l) => g.번호.includes(l.n)) }));
}

/** 한 단위의 줄을 한 번에 이어 읽히는 글 묶음(길 「대화」). 줄 끝의 쉼 꼬리표가 줄 사이를 1초쯤 벌려 자르기 쉽게 한다. voice는 후보를 시험할 때만 바꾼다. */
export function 이어읽기(머리, 단위줄들, id) {
 if (!id) throw new Error(`${머리}의 목소리가 아직 정해지지 않았다. 후보를 먼저 견준다(굽기.mjs --후보)`);
 return 단위줄들.map((l, i) => ({ text: 굽는글(머리, l) + (i < 단위줄들.length - 1 ? ' [long pause]' : ''), voice_id: id }));
}

/** 줄마다 따로 굽는 글(길 「한줄」). */
export function 한줄씩(머리, 줄들, 선택 = {}) {
 줄맞추기(머리, 줄들);
 return 줄들.map((l) => ({ text: 굽는글(머리, l, 선택), voice_id: 배역[머리].id }));
}
