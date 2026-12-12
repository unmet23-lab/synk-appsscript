// 「사이다 한 잔인데 똑같이 54,000원? — 영수증 세 장, 클로드에 각자 얼마」 시간표(초). 12-10 고침: 펠트 칸 s1 · s2는 입 없는 몽글 새 판(s1e · s2c), 시작 그림 i_party3 · i_receipts2. 말 낱말 시각(음성/범수/*.json, 빠르기 1.12 · 1.08)에 맞춘 자리다.
// 영수증 세 장은 예시 가게 · 예시 금액으로 만든 감열지 그림을 사진처럼 기울인 것(시안/영수증)이고, 숫자는 새 대화 세 번(claude -p · Sonnet 5.5)의 답 그대로다.
// 펠트 칸(송년회 · 영수증 더미 · 까몽 나감)은 GPT 시작 그림 → Flow Omni 1.2 Flash 판(받으면 public/vid) · 못 받으면 같은 그림을 움직여 쓴다.

// 12-10 고침: V1을 「영수증 세 장을 에이아이에 올렸더니」로 다시 읽어(1.466 → 1.693초) 접힘부터 뒤를 D만큼 민다.
export const D = 0.25;
const sh = (x: number) => Math.round((x + D) * 1000) / 1000;

export const LEN = sh(28.45);
export const LEN_POST = sh(28.45);
export const END = sh(26.25); // 고정 엔딩 시작

export const T = {
  // ① 훅 — V1 0.10 「영수증 세 장을 찍어 올렸더니,」 · 영수증 사진 세 장이 화면 가득
  hook: 0,
  fold: sh(1.25), // 세 장이 표 한 장으로 접혀 들어간다
  // ② V2 1.65 「사이다만 마신 몽글이, 오만 사천 원에서 이만 팔천오백 원이 됐어요.」 · 표: 똑같이 54,000 → 조건대로
  table: sh(1.55),
  mongle: sh(2.3), // 「몽글이」
  even: sh(2.98), // 「오만」 — 똑같이 나눈 줄
  flip: sh(3.78), // 「이만」 — 조건대로 나눈 숫자로 뒤집힘
  done: sh(4.62), // 「됐어요」
  // ③ V3 5.20 「송년회 끝에 똑같이 나누자는데, 몽글은 술을 한 방울도 안 마셨거든요.」 · 송년회 펠트 판
  party: sh(5.2),
  same: sh(5.76), // 「똑같이」
  zero: sh(6.89), // 「몽글은」
  drop: sh(7.42), // 「한 방울도」
  // ④ V4 8.75 「영수증은 세 장, 품목은 열세 줄. 손으로는 엄두가 안 났어요.」 · 영수증 더미에 묻힌 몽글
  pile: sh(8.75),
  lines13: sh(10.04), // 「열세」
  hand: sh(10.59), // 「손으로는」
  // ⑤ V5 11.90 「그래서 사진에 한 줄을 붙였어요. 안주는 있던 사람끼리, 술은 마신 사람끼리.」 · 붙인 한 줄
  ask: sh(11.9),
  line: sh(12.65), // 「한 줄을」
  food: sh(13.97), // 「안주는」
  booze: sh(15.16), // 「술은」
  // ⑥ V6 16.25 「새 대화로 세 번 물었는데, 세 번 다 합계가 딱 맞았어요.」 · 대화 셋, 합계 대조
  check: sh(16.25),
  three: sh(16.73), // 「세 번」
  all: sh(17.87), // 「세 번 다」
  match: sh(18.62), // 「딱」
  // ⑦ V7 19.50 「그런데 구만 오백 원이 나온 까몽이, 단톡방을 나갔어요.」 · 까몽이 문 밖으로
  leave: sh(19.5),
  ninety: sh(19.92), // 「구만」
  kkamong: sh(20.7), // 「까몽이」
  out: sh(21.25), // 「단톡방을」
  gone: sh(21.69), // 「나갔어요」
  // ⑧ 자료 안내 — P2 22.35 「이 한 줄, 저장해 두세요. 댓글에 정산 남기시면 조건 예시까지 보내 드려요.」
  cta: sh(22.35),
  save: sh(22.76), // 「저장해」
  word: sh(23.71), // 「댓글에」
  pdf: sh(24.93), // 「조건」
} as const;

export const TG = { word: sh(24.51), pdf: sh(23.84) } as const; // P2G 「이 한 줄, 저장해 두세요. 조건 예시는 게시글 주소에 올려 뒀어요.」 「게시글」 · 「조건」

export const VO: { id: string; at: number }[] = [
  { id: 'V1', at: 0.1 },
  { id: 'V2', at: sh(1.65) },
  { id: 'V3', at: sh(5.2) },
  { id: 'V4', at: sh(8.75) },
  { id: 'V5', at: sh(11.9) },
  { id: 'V6', at: sh(16.25) },
  { id: 'V7', at: sh(19.5) },
  { id: 'P2', at: sh(22.35) },
];

/** 새 대화 세 번의 답(시안/클로드답) — 세 번 모두 같은 몫 · 합계 */
export const SPLIT = [
  { name: '몽글', note: '술 안 마심 · 사이다', even: 54000, fair: 28500 },
  { name: '마린', note: '2차부터', even: 54000, fair: 43000 },
  { name: '까몽', note: '1차부터 끝까지', even: 54000, fair: 90500 },
];
export const TOTAL_WON = 162000;

export const SFX: { file: string; at: number; v: number }[] = [
  { file: 'paper', at: 0.05, v: 0.5 },
  { file: 'swish', at: sh(1.25), v: 0.32 },
  { file: 'tok', at: sh(1.6), v: 0.34 },
  { file: 'tick', at: sh(2.98), v: 0.3 },
  { file: 'thud', at: sh(3.78), v: 0.42 },
  { file: 'tok', at: sh(4.62), v: 0.32 },
  { file: 'swish', at: sh(5.2), v: 0.28 },
  { file: 'clink', at: sh(5.45), v: 0.34 },
  { file: 'tok', at: sh(6.89), v: 0.3 },
  { file: 'swish', at: sh(8.75), v: 0.28 },
  { file: 'paper', at: sh(9.0), v: 0.45 },
  { file: 'tick', at: sh(10.04), v: 0.32 },
  { file: 'thud', at: sh(10.59), v: 0.36 },
  { file: 'swish', at: sh(11.9), v: 0.3 },
  { file: 'tok', at: sh(12.65), v: 0.34 },
  { file: 'tok', at: sh(13.97), v: 0.32 },
  { file: 'tok', at: sh(15.16), v: 0.32 },
  { file: 'swish', at: sh(16.25), v: 0.3 },
  { file: 'tick', at: sh(16.73), v: 0.3 },
  { file: 'tick', at: sh(17.03), v: 0.3 },
  { file: 'tick', at: sh(17.33), v: 0.3 },
  { file: 'ding', at: sh(18.62), v: 0.4 },
  { file: 'swish', at: sh(19.5), v: 0.28 },
  { file: 'door', at: sh(19.7), v: 0.6 },
  { file: 'leave', at: sh(21.25), v: 0.5 },
  { file: 'swish', at: sh(22.35), v: 0.3 },
];

export const SFX_END: Record<'dm' | 'post', { file: string; at: number; v: number }[]> = {
  dm: [{ file: 'tok', at: sh(23.71), v: 0.36 }, { file: 'tok', at: sh(24.93), v: 0.32 }],
  post: [{ file: 'tok', at: sh(23.84), v: 0.32 }, { file: 'tok', at: sh(24.51), v: 0.36 }],
};

/** 배경음 — 보유곡 밝은_052의 0~28.5초(README 「빈 마디 없는 구간 0~29초」 · 지난 두 편 시티팝_147 · 01_Joyful과 다른 곡) */
export const BGM = { file: 'bgm.wav', vol: 0.26, duck: 0.14, fadeOut: 0.6 };
