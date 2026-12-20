// 6화부터 8화까지의 배역표(2026-12-20): 역마다 목소리 하나와 줄마다의 연기 꼬리표. 글은 여기 적지 않고 녹음 목록(pilot/_src/recordings-ep06.mjs, recordings-ep07.mjs)에서 가져온다.
// 칸의 뜻(줄, 길, 묶음, 음색, 읽기글, 받아쓰기허용)과 꼬리표 규칙은 앞 배역표(experiences/drama/qa/4화5화재생-20261219/목소리/배역.mjs)의 머리말과 같다.
//   · 앞 화에 나온 사람은 앞 배역표의 목소리를 그대로 쓴다. 리벳의 막내는 윤슬(F08)이고 목소리는 보이스 프로필 v5의 Yoori다.
//   · 상대역은 같은 목소리를 존댓말 줄과 반말 줄 두 묶음으로 나눠 이어 읽힌다. 한 번에 이어 읽히는 글이 길면 뒤로 갈수록 결이 흐려지고, 두 말투가 섞이면 말끝이 서로 끌린다.
//   · 7화의 교수는 1화 녹음 기록의 목소리(KC)다. 새 목소리는 축제 위원장 하나이고 후보를 견주어 골랐다.
//   · 6화의 새 목소리는 영화감독 하나다. 5화 무대감독을 고를 때 여섯 줄을 모두 대본대로 읽고 둘째로 높은 값을 받은 Dan(사람 같음 9.50, 역에 맞음 9.15)을 쓴다.

export const 대화설정 = Object.freeze({ stability: 0.5 });
export const 한줄설정 = Object.freeze({ stability: 0.8, similarity_boost: 0.75 });

const 같음 = (표) => Object.freeze(Object.fromEntries(Object.entries(표).map(([k, v]) => [k, Object.freeze(v)])));

export const 배역 = Object.freeze({
 'ep06-leader-rivet': { 역: '카린', 길: '대화', 이름: 'Jihyun', id: 'l9GzD9dSj1MfqaciIXaK', 줄: {
  1: ['[warmly] [casually]'],
  2: ['[warmly] [calm]'],
  3: ['[gently] [reassuring]'],
  4: ['[warmly] [casually]'],
  5: ['[gently] [warmly]'],
  6: ['[gently] [curious]'],
  7: ['[warmly] [softly]'],
  8: ['[curious] [casually]'],
  9: ['[gently] [casually]'],
  10: ['[gently] [warmly]'],
 },
  받아쓰기허용: { 4: { 글: ['오늘은 여기까지. 5시 같이 밥 먹으러 가자.', '오늘은 여기까지. 5시에 같이 밥 먹으러 가자.'], 까닭: '「다섯이 같이」는 소리 이음이 「다섯 시 같이」와 거의 같아 받아쓰기 귀가 시각으로 적는다' } },
 },
 'ep06-leader-noctin': { 역: '태혁', 길: '대화', 이름: 'Suhyun', id: '6Xm2Zt2645PEKQsDN1aw', 줄: {
  1: ['[warmly] [casually]'],
  2: ['[warmly] [calm]'],
  3: ['[gently] [reassuring]'],
  4: ['[warmly] [casually]'],
  5: ['[gently] [warmly]'],
  6: ['[gently] [curious]'],
  7: ['[warmly] [softly]'],
  8: ['[curious] [casually]'],
  9: ['[gently] [casually]'],
  10: ['[gently] [warmly]'],
 },
  받아쓰기허용: { 4: { 글: ['오늘은 여기까지. 5시 같이 밥 먹으러 가자.', '오늘은 여기까지. 다섯 시에 같이 밥 먹으러 가자.'], 까닭: '「다섯이 같이」는 소리 이음이 「다섯 시 같이」와 거의 같아 받아쓰기 귀가 시각으로 적는다' } },
 },
 'ep06-visual-rivet': { 역: '루이', 길: '대화', 이름: 'Song Minji', id: 'p2xZkzkFxWKwxEX7emTj', 줄: {
  1: ['[firmly] [flatly]'],
  2: ['[firmly] [flatly]'],
  3: ['[calm] [firmly]'],
  4: ['[calm] [firmly]'],
  5: ['[calm] [sincerely]'],
  6: ['[flatly]'],
  7: ['[firmly] [calm]'],
  8: ['[calm] [firmly]'],
 },
  받아쓰기허용: {
   3: { 글: ['봐주면서 하면 가을 무대 못 써. 내일까지 내 박자 찾아와.', '봐주면서 하면 가을 무대 못 써. 내일까지 네 박자 찾아와.'], 까닭: '「못 서」의 된소리 [몯써]를 받아쓰기 귀가 「못 써」로 적고, 「네」는 「내」와 소리가 같다' },
   4: { 글: ['봐주면서 하면 가을 무대 못 써. 내일까지 내 호흡 찾아와.', '봐주면서 하면 가을 무대 못 써. 내일까지 네 호흡 찾아와.'], 까닭: '「못 서」의 된소리 [몯써]를 받아쓰기 귀가 「못 써」로 적고, 「네」는 「내」와 소리가 같다' },
  },
 },
 'ep06-visual-noctin': { 역: '카일', 길: '대화', 이름: 'Hanul', id: '9wRywvNDV9ZqRYcUarba', 줄: {
  1: ['[firmly] [flatly]'],
  2: ['[firmly] [flatly]'],
  3: ['[calm] [firmly]'],
  4: ['[calm] [firmly]'],
  5: ['[calm] [sincerely]'],
  6: ['[flatly]'],
  7: ['[firmly] [calm]'],
  8: ['[calm] [firmly]'],
 },
  받아쓰기허용: {
   3: { 글: ['봐주면서 하면 가을 무대 못 써. 내일까지 내 박자 찾아와.', '봐주면서 하면 가을 무대 못 써. 내일까지 네 박자 찾아와.'], 까닭: '「못 서」의 된소리 [몯써]를 받아쓰기 귀가 「못 써」로 적고, 「네」는 「내」와 소리가 같다' },
   4: { 글: ['봐주면서 하면 가을 무대 못 써. 내일까지 내 호흡 찾아와.', '봐주면서 하면 가을 무대 못 써. 내일까지 네 호흡 찾아와.'], 까닭: '「못 서」의 된소리 [몯써]를 받아쓰기 귀가 「못 써」로 적고, 「네」는 「내」와 소리가 같다' },
  },
 },
 'ep06-maknae-rivet': { 역: '윤슬', 길: '대화', 이름: 'Yoori', id: 'Tidwm4B0bzuRBhn59G2P', 줄: {
  1: ['[playfully] [casually]'],
  2: ['[teasing] [casually]'],
  3: ['[warmly] [casually]'],
  4: ['[cheerful] [excited]'],
  5: ['[cheerful] [casually]'],
  6: ['[surprised] [casually]'],
  7: ['[apologetic] [casually]'],
  8: ['[gently] [cheerful]'],
 } },
 'ep06-maknae-noctin': { 역: '제이든', 길: '대화', 이름: 'Mr.J', id: '4tnmdm623RXdJI9qJ3yn', 줄: {
  1: ['[playfully] [casually]'],
  2: ['[teasing] [casually]'],
  3: ['[warmly] [casually]'],
  4: ['[cheerful] [excited]'],
  5: ['[cheerful] [casually]'],
  6: ['[surprised] [casually]'],
  7: ['[apologetic] [casually]'],
  8: ['[gently] [cheerful]'],
 } },
 'ep06-partner-rivet': { 역: '레아', 길: '대화',
  묶음: [
   { 사람: '레아', 이름: 'Sora', id: 'Z7pHpgc8e1eHDCZ8QfSX', 번호: [1, 2, 3, 4, 5, 6, 7, 15, 16, 17, 18, 19, 20, 21, 23, 24, 25, 26] },   // 주원의 존댓말
   { 사람: '레아', 이름: 'Sora', id: 'Z7pHpgc8e1eHDCZ8QfSX', 번호: [8, 9, 10, 11, 12, 13, 14, 22, 27, 28, 29] },   // 주원의 반말
  ],
  줄: {
  1: ['[sincerely] [warmly]'],
  2: ['[gently] [curious]'],
  3: ['[curious] [softly]'],
  4: ['[amused] [warmly]'],
  5: ['[amused] [warmly]'],
  6: ['[amused] [warmly]'],
  7: ['[friendly] [shyly]'],
  8: ['[shyly] [hesitant]'],
  9: ['[casually] [warmly]'],
  10: ['[surprised] [casually]'],
  11: ['[softly] [sincerely]'],
  12: ['[curious] [quietly]'],
  13: ['[quietly] [amused]'],
  14: ['[quietly] [sincerely]'],
  15: ['[gently] [friendly]'],
  16: ['[casually] [warmly]'],
  17: ['[surprised] [friendly]'],
  18: ['[softly] [sincerely]'],
  19: ['[curious] [quietly]'],
  20: ['[quietly] [amused]'],
  21: ['[quietly] [sincerely]'],
  22: ['[teasing] [softly]'],
  23: ['[surprised] [amused]'],
  24: ['[curious]'],
  25: ['[apologetic] [friendly]'],
  26: ['[gently] [friendly]'],
  27: ['[curious] [casually]'],
  28: ['[apologetic] [casually]'],
  29: ['[gently] [casually]'],
 } },
 'ep06-partner-noctin': { 역: '도하', 길: '대화',
  묶음: [
   { 사람: '도하', 이름: 'Jaemok', id: 'nuOT4mQEuQlPQtsIYH0a', 번호: [1, 2, 3, 4, 5, 6, 7, 15, 16, 17, 18, 19, 20, 21, 23, 24, 25, 26] },   // 주원의 존댓말
   { 사람: '도하', 이름: 'Jaemok', id: 'nuOT4mQEuQlPQtsIYH0a', 번호: [8, 9, 10, 11, 12, 13, 14, 22, 27, 28, 29] },   // 주원의 반말
  ],
  줄: {
  1: ['[sincerely] [warmly]'],
  2: ['[gently] [curious]'],
  3: ['[curious] [softly]'],
  4: ['[amused] [warmly]'],
  5: ['[amused] [warmly]'],
  6: ['[amused] [warmly]'],
  7: ['[friendly] [shyly]'],
  8: ['[shyly] [hesitant]'],
  9: ['[casually] [warmly]'],
  10: ['[surprised] [casually]'],
  11: ['[softly] [sincerely]'],
  12: ['[curious] [quietly]'],
  13: ['[quietly] [amused]'],
  14: ['[quietly] [sincerely]'],
  15: ['[gently] [friendly]'],
  16: ['[casually] [warmly]'],
  17: ['[surprised] [friendly]'],
  18: ['[softly] [sincerely]'],
  19: ['[curious] [quietly]'],
  20: ['[quietly] [amused]'],
  21: ['[quietly] [sincerely]'],
  22: ['[teasing] [softly]'],
  23: ['[surprised] [amused]'],
  24: ['[curious]'],
  25: ['[apologetic] [friendly]'],
  26: ['[gently] [friendly]'],
  27: ['[curious] [casually]'],
  28: ['[apologetic] [casually]'],
  29: ['[gently] [casually]'],
 } },
 'ep06-jiho': { 역: '지호', 길: '대화', 이름: 'MJ', id: 'jctVgUrrEJoJjGpfN5Ef', 줄: {
  1: ['[flatly] [formal]'],
  2: ['[deadpan] [calm]'],
  3: ['[calm] [formal]'],
 } },
 'ep06-chair': { 역: '회장', 길: '대화', 이름: 'Jivin', id: 'Lg25ckkY3fUgahqDoAud', 줄: {
  1: ['[deadpan] [flatly]'],
  2: ['[calm] [deadpan]'],
 } },
 'ep06-harin': { 역: '하린', 길: '대화', 이름: 'Chaemong', id: 'DGDjWy2CQ8Ishu0meQte', 줄: {
  1: ['[quietly] [flatly]'],
  2: ['[amused] [softly]'],
  3: ['[quietly] [seriously]'],
  4: ['[casually]'],
  5: ['[casually] [softly]'],
 } },
 'ep06-senior': { 역: '선배', 길: '대화', 이름: 'Lij', id: 'u5V9D9qTP25lmjepYOSC',
  음색: { 기준: ['ep01-senior-01.mp3', 'ep01-senior-02.mp3', 'ep01-senior-03.mp3', 'ep01-senior-04.mp3', 'ep01-senior-05.mp3', 'ep01-senior-06.mp3', 'ep01-senior-07.mp3'], 세기: 0.9, 까닭: '1화 태오 녹음 결에 맞춘 음색 보정(세기 0.9)' },
  줄: {
  1: ['[calm] [softly]'],
 } },
 'ep06-filmmaker': { 역: '영화감독', 길: '대화', 이름: 'Dan', id: 'yUhh6u2RvOjeCsWPEaEg', 줄: {
  1: ['[calm] [firmly]'],
  2: ['[calm] [casually]'],
  3: ['[calm] [friendly]'],
  4: ['[pleased] [briskly]'],
  5: ['[excited] [loudly]'],
 } },
 'ep06-jung': { 역: '정실장', 길: '대화', 이름: 'Kang', id: '8G6jifm9f1BhHXadvwOt', 줄: {
  1: ['[calm] [warmly]'],
 } },
 'ep06-model': { 역: '모범', 길: '한줄', 이름: 'Emma', id: '9vTWeZwjAkqIiZJdCarV', 줄: {
  1: ['[apologetic] [sincerely]'],
  2: ['[politely] [calm]'],
  3: ['[grateful] [cheerful]'],
  4: ['[friendly] [cheerful]'],
  5: ['[carefully] [quietly]'],
  6: ['[curious] [amused]'],
  7: ['[casually] [cheerful]'],
  8: ['[politely] [friendly]'],
  9: ['[politely] [friendly]'],
  10: ['[politely] [friendly]'],
  11: ['[nervously] [honestly]'],
  12: ['[nervously] [honestly]'],
  13: ['[nervously] [honestly]'],
  14: ['[amazed] [happy]'],
  15: ['[friendly] [amused]'],
  16: ['[friendly] [amused]'],
  17: ['[friendly] [amused]'],
  18: ['[surprised] [amused]'],
  19: ['[friendly] [casually]'],
  20: ['[politely] [shyly]'],
  21: ['[casually]'],
  22: ['[casually]'],
  23: ['[curious] [casually]'],
  24: ['[cheerful] [casually]'],
  25: ['[friendly] [casually]'],
  26: ['[warmly] [sincerely]'],
  27: ['[quietly] [sincerely]'],
  28: ['[quietly] [sincerely]'],
  29: ['[excited] [sincerely]'],
  30: ['[excited] [sincerely]'],
  31: ['[politely] [casually]'],
  32: ['[politely] [casually]'],
  33: ['[curious] [politely]'],
  34: ['[cheerful] [politely]'],
  35: ['[friendly] [politely]'],
  36: ['[warmly] [sincerely]'],
  37: ['[quietly] [sincerely]'],
  38: ['[quietly] [sincerely]'],
  39: ['[excited] [sincerely]'],
  40: ['[excited] [sincerely]'],
  41: ['[friendly] [cheerful]'],
  42: ['[politely] [apologetic]'],
  43: ['[excited] [politely]'],
  44: ['[friendly] [casually]'],
  45: ['[grateful] [apologetic]'],
  46: ['[politely] [amused]'],
 } },
 'ep07-jung': { 역: '정실장', 길: '대화', 이름: 'Kang', id: '8G6jifm9f1BhHXadvwOt', 줄: {
  1: ['[flatly] [calm]'],
  2: ['[flatly] [calm]'],
  3: ['[calm] [politely]'],
  4: ['[calm] [politely]'],
  5: ['[calm] [politely]'],
  6: ['[calm] [curious]'],
  7: ['[calm] [curious]'],
  8: ['[calm] [relieved]'],
 } },
 'ep07-festival': { 역: '위원장', 길: '대화', 이름: 'Dong', id: 'LS3HmRGCXV8wxCAhUbTt', 줄: {
  1: ['[warmly] [relaxed]'],
  2: ['[amused] [relaxed]'],
  3: ['[warmly] [relaxed]'],
  4: ['[curious] [relaxed]'],
  5: ['[friendly] [relaxed]'],
  6: ['[warmly] [relaxed]'],
 } },
 'ep07-maknae-rivet': { 역: '윤슬', 길: '대화', 이름: 'Yoori', id: 'Tidwm4B0bzuRBhn59G2P', 줄: {
  1: ['[surprised] [casually]'],
  2: ['[worried] [casually]'],
 } },
 'ep07-leader-rivet': { 역: '카린', 길: '대화', 이름: 'Jihyun', id: 'l9GzD9dSj1MfqaciIXaK', 줄: {
  1: ['[warmly] [calm]'],
  2: ['[gently] [casually]'],
  3: ['[gently] [calm]'],
  4: ['[calm] [sincerely]'],
  5: ['[warmly] [calm]'],
  6: ['[warmly] [softly]'],
 } },
 'ep07-visual-rivet': { 역: '루이', 길: '대화', 이름: 'Song Minji', id: 'p2xZkzkFxWKwxEX7emTj', 줄: {
  1: ['[casually] [firmly]'],
  2: ['[quietly] [firmly]'],
  3: ['[flatly] [casually]'],
 } },
 'ep07-partner-rivet': { 역: '레아', 길: '대화', 이름: 'Sora', id: 'Z7pHpgc8e1eHDCZ8QfSX', 줄: {
  1: ['[curious] [softly]'],
  2: ['[gently] [casually]'],
  3: ['[gently] [warmly]'],
 } },
 'ep07-maknae-noctin': { 역: '제이든', 길: '대화', 이름: 'Mr.J', id: '4tnmdm623RXdJI9qJ3yn', 줄: {
  1: ['[surprised] [casually]'],
  2: ['[worried] [casually]'],
 } },
 'ep07-leader-noctin': { 역: '태혁', 길: '대화', 이름: 'Suhyun', id: '6Xm2Zt2645PEKQsDN1aw', 줄: {
  1: ['[warmly] [calm]'],
  2: ['[gently] [casually]'],
  3: ['[gently] [calm]'],
  4: ['[calm] [sincerely]'],
  5: ['[warmly] [calm]'],
  6: ['[warmly] [softly]'],
 } },
 'ep07-visual-noctin': { 역: '카일', 길: '대화', 이름: 'Hanul', id: '9wRywvNDV9ZqRYcUarba', 줄: {
  1: ['[casually] [firmly]'],
  2: ['[quietly] [firmly]'],
  3: ['[flatly] [casually]'],
 } },
 'ep07-partner-noctin': { 역: '도하', 길: '대화', 이름: 'Jaemok', id: 'nuOT4mQEuQlPQtsIYH0a', 줄: {
  1: ['[gently] [curious]'],
  2: ['[gently] [casually]'],
  3: ['[gently] [warmly]'],
 } },
 'ep07-professor': { 역: '교수', 길: '대화', 이름: 'KC', id: 'ksGr5ZY5F2lqnzvPRiPg', 줄: {
  1: ['[calm] [serious]'],
  2: ['[serious] [calm]'],
  3: ['[calm] [firmly]'],
  4: ['[calm] [gently]'],
  5: ['[calm]'],
  6: ['[calm] [softly]'],
 }, 받아쓰기허용: { 1: { 글: ['안 자요. 요즘 수업에서 얼굴을 못 봤어요.'], 까닭: '「앉아요」와 「안 자요」는 소리가 [안자요]로 똑같아 받아쓰기 귀가 가리지 못한다' } } },
 'ep07-seoha': { 역: '서하', 길: '대화', 이름: 'Yimi', id: 'TLp6VWy7y0kTr5KDx4gQ', 줄: {
  1: ['[quietly] [deadpan]'],
  2: ['[quietly] [apologetic]'],
 } },
 'ep07-harin': { 역: '하린', 길: '대화', 이름: 'Chaemong', id: 'DGDjWy2CQ8Ishu0meQte', 줄: {
  1: ['[quietly] [casually]'],
  2: ['[quietly] [softly]'],
  3: ['[quietly] [hurt]'],
  4: ['[softly] [worried]'],
  5: ['[softly] [quietly]'],
  6: ['[softly] [quietly]'],
  7: ['[softly] [quietly]'],
  8: ['[quietly] [curious]'],
  9: ['[quietly]'],
  10: ['[softly] [gently]'],
 } },
 'ep07-model': { 역: '모범', 길: '한줄', 이름: 'Emma', id: '9vTWeZwjAkqIiZJdCarV', 줄: {
  1: ['[politely] [formal]'],
  2: ['[politely] [sincerely]'],
  3: ['[politely] [calm]'],
  4: ['[politely] [carefully]'],
  5: ['[casually] [amused]'],
  6: ['[apologetic] [cheerful]'],
  7: ['[quietly] [determined]'],
  8: ['[quietly] [honestly]'],
  9: ['[apologetic] [sincerely]'],
  10: ['[politely] [determined]'],
  11: ['[quietly] [honestly]'],
  12: ['[quietly] [carefully]'],
  13: ['[carefully] [politely]'],
  14: ['[politely] [calm]'],
  15: ['[quietly] [hurt]'],
  16: ['[quietly] [apologetic]'],
  17: ['[quietly] [honestly]'],
  18: ['[quietly] [worried]'],
  19: ['[quietly] [tired]'],
  20: ['[politely] [formal]'],
  21: ['[politely] [friendly]'],
  22: ['[politely] [apologetic]'],
  23: ['[apologetic] [sincerely]'],
  24: ['[politely] [curious]'],
  25: ['[politely] [friendly]'],
 } },
 // 8화. 국제처 담당자(Sujin)와 무대감독(Kyung Hoon)은 5화, 엄마(Hyuny)는 4화, 이모(Silver)는 2화의 목소리다. 새 목소리는 라디오 진행자, 입구 스태프, 객석이다.
 // 다른 팀 리더(other)의 rivet은 리벳 학생이 듣는 녹틴 리더 태혁이고, noctin은 그 반대다.
 'ep08-office': { 역: '담당자', 길: '대화', 이름: 'Sujin', id: 'oGV8pbtfEm7fbDPdSfrx', 줄: {
  1: ['[politely] [calm]'],
  2: ['[calm] [politely]'],
  3: ['[calm] [curious]'],
  4: ['[calm] [serious]'],
  5: ['[calm] [firmly]'],
  6: ['[politely]'],
  7: ['[apologetic] [politely]'],
  8: ['[gently] [reassuring]'],
 } },
 'ep08-chair': { 역: '회장', 길: '대화', 이름: 'Jivin', id: 'Lg25ckkY3fUgahqDoAud', 줄: {
  1: ['[quietly] [gruffly]'],
  2: ['[quietly] [casually]'],
  3: ['[gently] [casually]'],
 } },
 'ep08-professor': { 역: '교수', 길: '대화', 이름: 'KC', id: 'ksGr5ZY5F2lqnzvPRiPg', 줄: {
  1: ['[calm] [serious]'],
  2: ['[serious] [deadpan]'],
 } },
 'ep08-junior': { 역: '후배', 길: '대화', 이름: 'Jinho', id: 'nrHAD53jYEGsNyVoQiv6', 줄: {
  1: ['[politely] [friendly]'],
 } },
 'ep08-senior': { 역: '선배', 길: '대화', 이름: 'Lij', id: 'u5V9D9qTP25lmjepYOSC',
  음색: { 기준: ['ep01-senior-01.mp3', 'ep01-senior-02.mp3', 'ep01-senior-03.mp3', 'ep01-senior-04.mp3', 'ep01-senior-05.mp3', 'ep01-senior-06.mp3', 'ep01-senior-07.mp3'], 세기: 0.9, 까닭: '1화 태오 녹음 결에 맞춘 음색 보정(세기 0.9)' },
  줄: {
  1: ['[playfully] [warmly]'],
 } },
 'ep08-host': { 역: '진행자', 길: '대화', 이름: 'Ryu', id: 'MBl9MljwhAX4ujkgRKvb', 줄: {
  1: ['[brightly] [friendly]'],
  2: ['[brightly] [friendly]'],
  3: ['[curious] [brightly]'],
  4: ['[curious] [brightly]'],
  5: ['[confused] [friendly]'],
  6: ['[brightly]'],
  7: ['[excited] [curious]'],
  8: ['[softly] [friendly]'],
  9: ['[curious] [friendly]'],
  10: ['[apologetic] [friendly]'],
  11: ['[friendly] [reassuring]'],
 } },
 'ep08-jung': { 역: '정실장', 길: '대화', 이름: 'Kang', id: '8G6jifm9f1BhHXadvwOt', 줄: {
  1: ['[flatly] [calm]'],
  2: ['[calm] [relieved]'],
 } },
 'ep08-harin': { 역: '하린', 길: '대화', 이름: 'Chaemong', id: 'DGDjWy2CQ8Ishu0meQte', 줄: {
  1: ['[proudly] [casually]'],
  2: ['[amused] [casually]'],
  3: ['[amused] [softly]'],
  4: ['[quietly] [casually]'],
  5: ['[softly] [sincerely]'],
  6: ['[calm] [quietly]'],
  7: ['[whispers] [firmly]'],
  8: ['[casually]'],
  9: ['[softly] [reassuring]'],
 }, 받아쓰기허용: { 6: { 글: ['소리는 껐어. 불빛도 안 세게 가릴게.'], 까닭: '「새게」와 「세게」는 지금 서울말에서 소리가 같아 받아쓰기 귀가 가리지 못한다' } } },
 'ep08-jiho': { 역: '지호', 길: '대화', 이름: 'MJ', id: 'jctVgUrrEJoJjGpfN5Ef', 줄: {
  1: ['[flatly] [firmly]'],
  2: ['[flatly] [softly]'],
  3: ['[politely]'],
  4: ['[politely] [flatly]'],
  5: ['[politely] [calm]'],
 } },
 'ep08-other-rivet': { 역: '태혁', 길: '대화', 이름: 'Suhyun', id: '6Xm2Zt2645PEKQsDN1aw', 줄: {
  1: ['[brightly] [loudly]'],
 } },
 'ep08-other-noctin': { 역: '카린', 길: '대화', 이름: 'Jihyun', id: 'l9GzD9dSj1MfqaciIXaK', 줄: {
  1: ['[brightly] [loudly]'],
 } },
 'ep08-leader-rivet': { 역: '카린', 길: '대화', 이름: 'Jihyun', id: 'l9GzD9dSj1MfqaciIXaK', 줄: {
  1: ['[warmly] [softly]'],
  2: ['[brightly] [loudly]'],
  3: ['[brightly] [warmly]'],
  4: ['[excited] [loudly]'],
  5: ['[brightly] [excited]'],
  6: ['[brightly] [curious]'],
  7: ['[brightly] [curious]'],
  8: ['[brightly] [warmly]'],
  9: ['[excited] [loudly]'],
  10: ['[brightly] [excited]'],
  11: ['[brightly] [curious]'],
  12: ['[brightly] [loudly]'],
  13: ['[warmly] [casually]'],
  14: ['[softly] [surprised]'],
 }, 받아쓰기허용: { 14: { 글: ['어머니셔? 그럼 오늘은 어머니랑 먹어. 우리도 오늘은 집에 갈게. 밥은 내일 5시 다 같이 먹자.', '어머니셔? 그럼 오늘은 어머니랑 먹어. 우리도 오늘은 집에 갈게. 밥은 내일 다섯 시 다 같이 먹자.'], 까닭: '「다섯이 다 같이」는 소리 이음이 「다섯 시 다 같이」와 거의 같아 받아쓰기 귀가 시각으로 적는다' } } },
 'ep08-leader-noctin': { 역: '태혁', 길: '대화', 이름: 'Suhyun', id: '6Xm2Zt2645PEKQsDN1aw', 줄: {
  1: ['[warmly] [softly]'],
  2: ['[brightly] [loudly]'],
  3: ['[brightly] [warmly]'],
  4: ['[excited] [loudly]'],
  5: ['[brightly] [excited]'],
  6: ['[brightly] [curious]'],
  7: ['[brightly] [curious]'],
  8: ['[brightly] [warmly]'],
  9: ['[excited] [loudly]'],
  10: ['[brightly] [excited]'],
  11: ['[brightly] [curious]'],
  12: ['[brightly] [loudly]'],
  13: ['[warmly] [casually]'],
  14: ['[softly] [surprised]'],
 }, 받아쓰기허용: { 14: { 글: ['어머니셔? 그럼 오늘은 어머니랑 먹어. 우리도 오늘은 집에 갈게. 밥은 내일 5시 다 같이 먹자.', '어머니셔? 그럼 오늘은 어머니랑 먹어. 우리도 오늘은 집에 갈게. 밥은 내일 다섯 시 다 같이 먹자.'], 까닭: '「다섯이 다 같이」는 소리 이음이 「다섯 시 다 같이」와 거의 같아 받아쓰기 귀가 시각으로 적는다' } } },
 'ep08-partner-rivet': { 역: '레아', 길: '대화', 이름: 'Sora', id: 'Z7pHpgc8e1eHDCZ8QfSX', 줄: {
  1: ['[gently] [softly]'],
  2: ['[brightly] [warmly]'],
  3: ['[brightly] [amused]'],
 } },
 'ep08-partner-noctin': { 역: '도하', 길: '대화', 이름: 'Jaemok', id: 'nuOT4mQEuQlPQtsIYH0a', 줄: {
  1: ['[gently] [softly]'],
  2: ['[brightly] [warmly]'],
  3: ['[brightly] [amused]'],
 } },
 'ep08-audience': { 역: '관객', 길: '대화',
  // 대본 「여러 사람 소리를 겹친다」. 1~3번(팀 이름과 사랑해)은 맨 먼저 외치는 한 사람이고, 놓은 뒤 객석합치기.mjs가 여러 목소리와 함성을 겹친다.
  묶음: [
   { 사람: '맨 먼저 외치는 사람', 이름: 'Coco', id: '3TK0lmDCrufIhGmmRUMO', 번호: [1, 2, 3] },
   { 사람: '손을 든 사람', 이름: 'Aria', id: 'O2KReOFLpoR65nz6C9Se', 번호: [4] },
   { 사람: '되묻는 사람', 이름: 'Haeun', id: 'nMMuB1GJKX8pVED6FALk', 번호: [5, 6, 7] },
  ],
  줄: {
  1: ['[shouting] [excited]'],
  2: ['[shouting] [excited]'],
  3: ['[shouting] [excited]'],
  4: ['[shyly] [politely]'],
  5: ['[confused] [loudly]'],
  6: ['[loudly] [friendly]'],
  7: ['[loudly] [warmly]'],
 } },
 'ep08-visual-rivet': { 역: '루이', 길: '대화', 이름: 'Song Minji', id: 'p2xZkzkFxWKwxEX7emTj', 줄: {
  1: ['[calm] [warmly]'],
  2: ['[calm] [warmly]'],
  3: ['[warmly] [amused]'],
  4: ['[warmly] [amused]'],
 } },
 'ep08-visual-noctin': { 역: '카일', 길: '대화', 이름: 'Hanul', id: '9wRywvNDV9ZqRYcUarba', 줄: {
  1: ['[calm] [warmly]'],
  2: ['[calm] [warmly]'],
  3: ['[warmly] [amused]'],
  4: ['[warmly] [amused]'],
 }, 받아쓰기허용: { 4: { 글: ['찾았네, 내 호흡.'], 까닭: '「네」와 「내」는 지금 서울말에서 소리가 같아 받아쓰기 귀가 가리지 못한다' } } },
 'ep08-maknae-rivet': { 역: '윤슬', 길: '대화', 이름: 'Yoori', id: 'Tidwm4B0bzuRBhn59G2P', 줄: {
  1: ['[excited] [loudly]'],
  2: ['[excited] [amused]'],
  3: ['[embarrassed] [excited]'],
  4: ['[excited] [happy]'],
 } },
 'ep08-maknae-noctin': { 역: '제이든', 길: '대화', 이름: 'Mr.J', id: '4tnmdm623RXdJI9qJ3yn', 줄: {
  1: ['[excited] [loudly]'],
  2: ['[excited] [amused]'],
  3: ['[embarrassed] [excited]'],
  4: ['[excited] [happy]'],
 } },
 'ep08-stage': { 역: '무대감독', 길: '대화', 이름: 'Kyung Hoon', id: 'JsyP5NIpAZhfPw5mwSP0', 줄: {
  1: ['[quietly] [warmly]'],
 } },
 'ep08-mom': { 역: '엄마', 길: '대화', 이름: 'Hyuny', id: 'R4CQThNSazjDsmiKjOXa', 줄: {
  1: ['[softly] [tenderly]'],
  2: ['[softly] [quietly]'],
  3: ['[politely] [carefully]'],
  4: ['[politely] [carefully]'],
 } },
 'ep08-imo': { 역: '이모', 길: '대화', 이름: 'Silver', id: 'o2pS1Iido98yuDF3M9ij', 줄: {
  1: ['[warmly] [slowly]'],
  2: ['[gruffly] [warmly]'],
  3: ['[warmly] [slowly]'],
 } },
 'ep08-model': { 역: '모범', 길: '한줄', 이름: 'Emma', id: '9vTWeZwjAkqIiZJdCarV', 줄: {
  1: ['[politely] [formal]'],
  2: ['[sincerely] [formal]'],
  3: ['[politely] [calm]'],
  4: ['[excited] [softly]'],
  5: ['[politely] [formal]'],
  6: ['[curious] [formal]'],
  7: ['[politely] [formal]'],
  8: ['[curious] [amused]'],
  9: ['[politely] [sincerely]'],
  10: ['[politely] [honestly]'],
  11: ['[politely] [quietly]'],
  12: ['[warmly] [firmly]'],
  13: ['[politely] [sincerely]'],
  14: ['[quietly] [hopeful]'],
  15: ['[politely] [sincerely]'],
  16: ['[amused] [casually]'],
  17: ['[casually] [amused]'],
  18: ['[apologetic] [quietly]'],
  19: ['[carefully] [casually]'],
  20: ['[politely] [calm]'],
  21: ['[brightly] [loudly]'],
  22: ['[brightly] [loudly]'],
  23: ['[grateful] [brightly]'],
  24: ['[grateful] [warmly]'],
  25: ['[brightly] [loudly]'],
  26: ['[amused] [grateful]'],
  27: ['[politely] [grateful]'],
  28: ['[softly] [casually]'],
  29: ['[apologetic] [formal]'],
  30: ['[politely] [apologetic]'],
  31: ['[politely] [formal]'],
  32: ['[casually]'],
  33: ['[grateful] [formal]'],
  34: ['[grateful] [warmly]'],
 } },
});

/** 굽는 글에서만 바꿔 읽히는 자리: 머리 → { 번호: [[대본 글, 읽는 글]] }. */
export const 읽기글 = 같음({
 'ep06-jiho': { 3: [['10월', '시월']] },
 'ep07-professor': { 2: [['F예요', '에프예요'], ['3월', '삼월']] },
 'ep07-model': { 18: [['F래', '에프래']] },
 'ep08-harin': { 7: [['5초', '오 초'], ['3번', '삼 번']] },
 'ep08-partner-rivet': { 2: [['1화', '일화']] },
 'ep08-partner-noctin': { 2: [['1화', '일화']] },
 'ep08-visual-rivet': { 2: [['1화', '일화']] },
 'ep08-visual-noctin': { 2: [['1화', '일화']] },
});

/** 새 역을 고를 때 견줄 목소리(6화 영화감독은 앞 화에서 견준 값으로 골랐다). */
export const 후보 = Object.freeze({
 'ep08-host': Object.freeze([
  { 이름: 'Ryu', id: 'MBl9MljwhAX4ujkgRKvb' },
  { 이름: 'Miri', id: 'P6N2WRWYH6YwD58bCopQ' },
 ]),
 // 견주려는 것이 아니라 객석합치기.mjs가 「맨 먼저 외치는 사람」 뒤에 겹칠 목소리들이다(모두 앞 화에서 듣고 고르거나 견준 목소리).
 'ep08-audience': Object.freeze([
  { 이름: 'Miri', id: 'P6N2WRWYH6YwD58bCopQ', 묶음: 0 },
  { 이름: 'Haeun', id: 'nMMuB1GJKX8pVED6FALk', 묶음: 0 },
  { 이름: 'Aria', id: 'O2KReOFLpoR65nz6C9Se', 묶음: 0 },
  { 이름: 'Ryu', id: 'MBl9MljwhAX4ujkgRKvb', 묶음: 0 },
  { 이름: 'Dong', id: 'LS3HmRGCXV8wxCAhUbTt', 묶음: 0 },
  { 이름: 'Harry', id: 'fLvpMIGwcTmxzsUF4z1U', 묶음: 0 },
 ]),
 'ep07-festival': Object.freeze([
  { 이름: 'Sung-ho', id: 'AgA5UKT9OrVg7jxVBZd4' },
  { 이름: 'Dong', id: 'LS3HmRGCXV8wxCAhUbTt' },
  { 이름: 'Harry', id: 'fLvpMIGwcTmxzsUF4z1U' },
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
