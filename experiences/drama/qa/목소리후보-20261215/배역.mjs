// 2화 소리의 배역표(2026-12-15): 역마다 목소리 하나와 줄마다의 연기 꼬리표. 글은 여기 적지 않고 recordings-ep02.mjs(대본에서 뽑은 67줄)에서 가져온다.
//   · 줄[번호]의 첫 칸은 줄 머리에 붙는 꼬리표다. 그 뒤의 [찾을 글, 꼬리표]는 줄 안의 그 글 바로 앞에 꼬리표를 넣는다.
//   · 엔진 「공식」은 일레븐랩스 공식 API의 공유 목소리(우리 구독 안), 「힉스필드」는 1화에서 쓴 목소리가 있는 곳(크레딧을 사서 쓴다)이다.
//   · 「빠르게」는 구운 뒤에 말 빠르기만 올리는 배수다. 식당 이모 한 줄에만 쓴다.
// 고른 까닭은 고름.md에 있다. 한 역의 목소리를 바꾸려면 이 표에서 이름과 id만 바꾸고 굽기.mjs --실행 --역 <머리>를 돌린다.

export const 배역 = Object.freeze({
 harin: { 역: '하린', 엔진: '공식', 이름: 'Chaemong', id: 'DGDjWy2CQ8Ishu0meQte', 줄: {
  1: ['[out of breath] [surprised]'],
  2: ['[laughing] [cheerful]', ['어, 생일', '[curious]'], ['우리 동갑', '[playfully]']],
  3: ['[excited]', ['근데 너도', '[curious]']],
  4: ['[surprised]', ['몇 번까지', '[curious]']],
  5: ['[amazed]', ['그럼 토요일', '[happy]'], ['…아, 나 또', '[panicked]']],
  6: ['[bright] [confident]'],
  7: ['[curious]'],
  8: ['[apologetic] [friendly]'],
  9: ['[gently] [warmly]'],
 } },
 seoha: { 역: '서하', 엔진: '공식', 이름: 'Yimi', id: 'TLp6VWy7y0kTr5KDx4gQ', 줄: {
  1: ['[pleasantly surprised] [friendly]', ['구경 왔', '[warmly]']],
  2: ['[warmly]'],
  3: ['[politely] [curious]'],
  4: ['[friendly]'],
  5: ['[reassuring] [gently]'],
 } },
 jiho: { 역: '지호', 엔진: '공식', 이름: 'MJ', id: 'jctVgUrrEJoJjGpfN5Ef', 줄: {
  1: ['[casually] [friendly]'],
  2: ['[deadpan] [serious]'],
  3: ['[politely]'],
  4: ['[apologetic] [formal]'],
  5: ['[calm] [formal]'],
 } },
 jung: { 역: '정실장', 엔진: '공식', 이름: 'Kang', id: '8G6jifm9f1BhHXadvwOt', 줄: {
  1: ['[calm] [flatly]'],
  2: ['[calm] [flatly]'],
  3: ['[flatly] [businesslike]'],
  4: ['[calm]'],
  5: ['[flatly]'],
  6: ['[flatly] [enunciating]'],
  7: ['[reading aloud]', ['…그 역', '[calm] [curious]']],
  8: ['[calm]'],
  9: ['[flatly]'],
  10: ['[flatly]'],
  11: ['[flatly]'],
  12: ['[calm] [softly]'],
 } },
 imo: { 역: '이모', 엔진: '공식', 이름: 'Silver', id: 'o2pS1Iido98yuDF3M9ij', 빠르게: 1.5, 줄: { 1: ['[cheerful] [speaking quickly]'] } },
 assistant: { 역: '조교', 엔진: '공식', 이름: 'Klamon', id: 'dnZGOA54w68T7vLLPFTp', 줄: { 1: ['[politely] [friendly]'] } },
 store: { 역: '편의점', 엔진: '공식', 이름: 'Sung-ho', id: 'AgA5UKT9OrVg7jxVBZd4', 줄: { 1: ['[cheerful] [loudly]'] } },
 team: { 역: '조원', 엔진: '공식', 이름: 'Jun K', id: 'h5zZoRCl0rEZNbbsDXhE', 줄: {
  1: ['[shyly]'],
  2: ['[surprised]'],
  3: ['[apologetic]'],
  4: ['[friendly] [gently]'],
 } },
 'leader-rivet': { 역: '카린', 엔진: '공식', 이름: 'Jihyun', id: 'l9GzD9dSj1MfqaciIXaK', 줄: { 1: ['[calm] [cool]', ['무대는', '[quietly sincere]']] } },
 'leader-noctin': { 역: '태혁', 엔진: '공식', 이름: 'Suhyun', id: '6Xm2Zt2645PEKQsDN1aw', 줄: { 1: ['[calm] [low voice]', ['무대는', '[quietly sincere]']] } },

 // 아래 셋은 1화와 같은 사람이라 1화의 목소리를 그대로 쓴다. 힉스필드에만 있어 크레딧을 채운 뒤에 굽는다. 다른 목소리로 바꿔 채우지 않는다.
 senior: { 역: '선배', 엔진: '힉스필드', 이름: 'Julian', id: '95429266-c0ac-4137-a209-63b8812b0f23', 줄: {
  1: ['[friendly] [casually]'],
  2: ['[calling out] [friendly]', ['커피 산다는', '[playfully]']],
  3: ['[cheerful]', ['…어, 이 사진', '[curious]'], ['글씨 좋네요', '[softly] [sincerely]']],
  4: ['[softly] [warmly]', ['커피는 산', '[friendly]'], ['저기 창업', '[playfully]']],
 } },
 professor: { 역: '교수', 엔진: '힉스필드', 이름: 'Elena', id: 'ca83ca7f-c186-493d-bd69-0d765fa861b2', 줄: {
  1: ['[calm] [warmly]', ['그리고…', '[kindly]']],
  2: ['[warmly]'],
 } },
 model: { 역: '모범', 엔진: '힉스필드', 이름: 'Hana', id: 'c25f78a0-714e-42af-8da3-a399cef94968', 줄: {
  1: ['[politely] [excited]'],
  2: ['[friendly] [confident]'],
  3: ['[shyly] [warmly]'],
  4: ['[politely]'],
  5: ['[pleasantly surprised]'],
  6: ['[excited]'],
  7: ['[cheerful]'],
  8: ['[friendly]'],
  9: ['[politely] [friendly]'],
  10: ['[politely] [confident]'],
  11: ['[cheerful]'],
  12: ['[politely]'],
  13: ['[politely] [sincerely]'],
  14: ['[calm] [hopeful]'],
  15: ['[politely] [apologetic]', ['식사하셨', '[politely]']],
  16: ['[politely] [sincerely]'],
  17: ['[friendly]'],
  18: ['[friendly]'],
  19: ['[friendly]'],
  20: ['[politely] [apologetic]'],
  21: ['[politely] [curious]'],
 } },
});

/** 꼬리표를 붙인 굽기용 글. 찾을 글이 대본에서 사라졌으면 멈춘다(꼬리표가 엉뚱한 데 붙거나 조용히 빠지지 않게). */
export function 꼬리표글(글, 꼬리표) {
 const [머리, ...안] = 꼬리표;
 let 낸 = 글;
 for (const [찾을, 표] of 안) {
  if (!낸.includes(찾을)) throw new Error(`꼬리표를 붙일 글 「${찾을}」이 대본 줄에 없다: ${글}`);
  낸 = 낸.replace(찾을, () => `${표} ${찾을}`);
 }
 return `${머리} ${낸}`;
}

/** 한 역을 한 번에 이어 읽히는 글 묶음. 줄 끝의 쉼 꼬리표가 줄 사이를 1초쯤 벌려 자르기 쉽게 한다. */
export function 이어읽기(머리, 줄들) {
 const 역 = 배역[머리];
 if (!역) throw new Error(`모르는 역: ${머리}`);
 const 번호들 = Object.keys(역.줄).map(Number).sort((a, b) => a - b);
 if (줄들.length !== 번호들.length || 줄들.some((l, i) => l.n !== 번호들[i])) throw new Error(`${머리}: 대본은 ${줄들.length}줄인데 꼬리표는 ${번호들.length}줄이다`);
 return 줄들.map((l, i) => ({ text: 꼬리표글(l.text, 역.줄[l.n]) + (i < 줄들.length - 1 ? ' [long pause]' : ''), voice_id: 역.id }));
}
