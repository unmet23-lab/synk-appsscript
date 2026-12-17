// 3화 소리의 배역표(2026-12-17): 역마다 목소리 하나와 줄마다의 연기 꼬리표. 글은 여기 적지 않고 recordings-ep03.mjs(대본에서 뽑은 38줄)에서 가져온다.
//   · 줄[번호]의 첫 칸은 줄 머리에 붙는 꼬리표다. 그 뒤의 [찾을 글, 꼬리표]는 줄 안의 그 글 바로 앞에 꼬리표를 넣는다.
//     꼬리표는 대본 지문에서 왔다. 한 줄 안에서는 가까운 결끼리만 바꾼다(멀리 바꾸면 앞뒤 크기가 7~10dB 갈린다, docs/일레븐랩스_기능표.md 8).
//   · 길 「대화」는 일레븐랩스 공식 API의 text-to-dialogue로 한 역의 줄을 한 번에 이어 읽힌다(2화와 같다, 안정 0.5).
//     「한줄」은 text-to-speech로 줄마다 따로 굽는다. 모범 읽기는 1화와 2화가 이 길로 구웠다(Emma, 안정 0.8, 닮음 0.75).
//   · 서하, 하린, 정 실장, 두 리더, 모범 읽기는 2화와 같은 목소리다(장 261217-LIFE-seoul-drama-ep3-play 「정해진 결정과 어긋나는 곳」 4).
//     회장과 손님은 새로 골랐다. 고른 까닭과 견준 후보는 고름.md에 있다.
//   · 읽기글은 굽는 글에서만 숫자를 읽는 말로 푼다. 녹음 기록의 「말」은 대본 그대로다.
//   · 빠르게[번호]는 구운 뒤 그 줄의 말 빠르기만 올리는 배수다(음높이는 그대로). v4는 speed 설정을 듣지 않고 [speaking quickly]도
//     지문만큼 빠르지 않아서, 2화 이모처럼 손님의 「아주 빠르게」 한 줄에만 쓴다. 느리게 하는 값은 쓰지 않는다.
//   · 받아쓰기허용[번호]는 받아 적은 글이 대본과 달라도 놓는 줄이다. 들은 귀가 모두 「글」 가운데 하나와 같게 적었을 때만 놓고,
//     「까닭」을 녹음 기록의 「인정」 칸에 남긴다. 다른 꼴로 틀리게 들리면 여전히 놓지 않는다.
// 한 역의 목소리를 바꾸려면 이 표에서 이름과 id만 바꾸고 굽기.mjs --실행 --역 <머리>를 돌린다.

export const 대화설정 = Object.freeze({ stability: 0.5 });
export const 한줄설정 = Object.freeze({ stability: 0.8, similarity_boost: 0.75 });

export const 배역 = Object.freeze({
 seoha: { 역: '서하', 길: '대화', 이름: 'Yimi', id: 'TLp6VWy7y0kTr5KDx4gQ', 줄: {
  1: ['[calm] [friendly]'],
  2: ['[reassuring] [warmly]'],
  3: ['[whispering]'],
  4: ['[whispering] [amused]'],
 } },
 customer: { 역: '손님', 길: '대화', 이름: 'Jaewon', id: 'CcEnHvRQWqsfDDMt24RK', 빠르게: { 1: 1.5 },
  받아쓰기허용: { 1: { 글: ['아, 둘, 뜨아 하나요.'], 까닭: '이 판의 「아아」를 받아쓰기 귀 셋(large-v3, scribe_v2, 줄임말 「아아 · 뜨아」를 알려 준 scribe_v2)이 모두 감탄사 「아,」로 적었다. '
   + '손님 후보 넷의 시험 판과 이 목소리로 더 구운 판 넷, 여덟 판 모두에서 그랬다. 이 판의 「아아」는 구운 소리에서 0.5초쯤 끊김 없이 이어진 긴 모음 하나(200Hz 언저리)이고, '
   + '같은 꼴로 끊김 없이 이어 읽은 모범 읽기 2번 「아아는 메뉴에 없는데요.」는 large-v3가 「아아는」으로 맞게 적었다. 귀가 소리보다 뒤에 오는 말을 보고 적은 것으로 보아 놓았다. '
   + '「뜨아」는 세 귀 모두 맞게 들었고, 화면에는 대본 글 「아아 둘, 뜨아 하나요.」가 그대로 뜬다' } },
  줄: {
  // 1번은 판 e를 놓는다. 같은 글로 구운 판 a는 「뜨아」가 「다」로 뭉개졌고, 꼬리표를 [distracted]만 둔 판 b는 또렷했지만 쉼이 길어 1.5배로도
  // 다른 줄보다 빠르지 않았다(1초에 4.7자). b를 1.8배로 하면 large-v3가 「뜨아」를 놓쳤다. 판 c(b와 같은 글)는 다시 뭉개졌고, 굽는 글에서만 「둘. 뜨아」로
  // 끊어 본 판 d는 귀 둘이 「뜨아」를 놓쳤다. 판 e는 세 귀가 모두 「뜨아」를 맞게 들었고 1.5배로 1초에 5.6자다.
  1: ['[distracted] [speaking quickly]'],
  2: ['[matter-of-fact]'],
  3: ['[casually]', ['아, 뜨아는', '[remembering]']],
  4: ['[distracted] [confused]'],
  5: ['[apologetic]'],
  6: ['[relaxed] [friendly]'],
 } },
 chair: { 역: '회장', 길: '대화', 이름: 'Jivin', id: 'Lg25ckkY3fUgahqDoAud', 줄: {
  1: ['[calling out] [flatly]'],
  2: ['[deadpan]'],
  3: ['[solemnly] [deadpan]'],
  4: ['[flatly]'],
  5: ['[flatly]'],
  6: ['[deadpan] [calm]'],
 } },
 jung: { 역: '정실장', 길: '대화', 이름: 'Kang', id: '8G6jifm9f1BhHXadvwOt', 줄: {
  1: ['[calm] [flatly]'],
  2: ['[deadpan] [dryly]'],
  3: ['[calm] [businesslike]'],
 } },
 harin: { 역: '하린', 길: '대화', 이름: 'Chaemong', id: 'DGDjWy2CQ8Ishu0meQte', 줄: {
  1: ['[out of breath] [cheerful]'],
  2: ['[laughing] [playfully]'],
  3: ['[hurried] [excited]', ['오늘은 진짜', '[insistent]']],
 } },
 'leader-rivet': { 역: '카린', 길: '대화', 이름: 'Jihyun', id: 'l9GzD9dSj1MfqaciIXaK', 줄: { 1: ['[brightly] [calling out]'] } },
 'leader-noctin': { 역: '태혁', 길: '대화', 이름: 'Suhyun', id: '6Xm2Zt2645PEKQsDN1aw', 줄: { 1: ['[brightly] [calling out]'] } },
 model: { 역: '모범', 길: '한줄', 이름: 'Emma', id: '9vTWeZwjAkqIiZJdCarV', 줄: {
  1: ['[nervously]'],
  2: ['[politely] [seriously]'],
  3: ['[embarrassed] [carefully]'],
  4: ['[apologetic] [politely]'],
  5: ['[delighted]'],
  6: ['[calling out loudly] [hurried] [confident]'],
  7: ['[calm] [politely]'],
  8: ['[confused] [seriously]'],
  9: ['[grateful] [cheerful]'],
  10: ['[politely]'],
  11: ['[softly] [politely]'],
  12: ['[friendly] [politely]'],
  13: ['[respectfully] [warmly]'],
  14: ['[friendly]'],
 } },
});

/** 굽는 글에서만 바꿔 읽히는 자리: 머리 → { 번호: [[대본 글, 읽는 글]] }. 정 실장의 「3시」를 「삼 시」로 읽지 않게 한다. */
export const 읽기글 = Object.freeze({ jung: Object.freeze({ 3: Object.freeze([['3시', '세 시']]) }) });

/** 회장과 손님을 고를 때 같은 줄로 견준 공유 목소리. 고른 까닭은 고름.md에 있다. */
export const 후보 = Object.freeze({
 chair: Object.freeze([
  { 이름: 'Jivin', id: 'Lg25ckkY3fUgahqDoAud' },
  { 이름: 'Han Dong-kyun', id: 'wTXdkXzGU9ms1BO1l9Vj' },
  { 이름: 'Mott', id: 'C0l1SX0ePHQUHLr8V8dF' },
  { 이름: 'Choi', id: '4ySQjOPepASis9vZYFrP' },
 ]),
 customer: Object.freeze([
  { 이름: 'Joon', id: 'AKF7f2y1L8ktV5vxXILw' },
  { 이름: 'Jaewon', id: 'CcEnHvRQWqsfDDMt24RK' },
  { 이름: 'Silvenell', id: '1RPHItpSy0zdfJLFC4ZN' },
  { 이름: 'Sehee', id: 'jtpXJKfc8wz06n9OW6cG' },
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

/** 대본 줄 수와 꼬리표 수가 같은지 본다. */
export function 줄맞추기(머리, 줄들) {
 const 역 = 배역[머리];
 if (!역) throw new Error(`모르는 역: ${머리}`);
 const 번호들 = Object.keys(역.줄).map(Number).sort((a, b) => a - b);
 if (줄들.length !== 번호들.length || 줄들.some((l, i) => l.n !== 번호들[i])) throw new Error(`${머리}: 대본은 ${줄들.length}줄인데 꼬리표는 ${번호들.length}줄이다`);
}

/** 한 역을 한 번에 이어 읽히는 글 묶음(길 「대화」). 줄 끝의 쉼 꼬리표가 줄 사이를 1초쯤 벌려 자르기 쉽게 한다. voice는 후보를 시험할 때만 바꾼다. */
export function 이어읽기(머리, 줄들, { voice } = {}) {
 줄맞추기(머리, 줄들);
 const id = voice || 배역[머리].id;
 if (!id) throw new Error(`${머리}의 목소리가 아직 정해지지 않았다. 후보를 먼저 견준다(굽기.mjs --후보)`);
 return 줄들.map((l, i) => ({ text: 굽는글(머리, l) + (i < 줄들.length - 1 ? ' [long pause]' : ''), voice_id: id }));
}

/** 줄마다 따로 굽는 글(길 「한줄」). */
export function 한줄씩(머리, 줄들, 선택 = {}) {
 줄맞추기(머리, 줄들);
 return 줄들.map((l) => ({ text: 굽는글(머리, l, 선택), voice_id: 배역[머리].id }));
}
