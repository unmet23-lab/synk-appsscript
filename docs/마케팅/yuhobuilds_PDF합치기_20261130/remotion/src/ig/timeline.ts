// 「PDF 세 개 합치려다 결제 창 — 클로드에 한 줄」 시간표(초). 말 낱말 시각(음성/범수/*.json)에 맞춘 자리다.
// 실제 화면과 잰 값은 2026-11-30 10:30~10:37 클로드 웹 실험 세 번(시안/실험/)에서 왔다.

/** 인스타 판(키워드 DM) 길이 · 게시글판 길이 · 네이버 클립판 길이 — 끝 2.2초는 고정 엔딩. 원본 34.1초의 82% · 80% · 82%(나란히 70~140%). */
export const LEN = 28.0;
export const LEN_POST = 27.2;
export const LEN_CLIP = 27.8;

export const T = {
  // ① 결과 먼저 — P1 0.30 「PDF 세 개가, 17초 만에 한 파일이 됐어요」
  slide: 0.7, // 세 장이 가운데로 모임 — 말 「세 개가」 0.68(올리기 전 검사 11-30 「0.5~1.0초 멈춤」으로 0.95에서 당김)
  sec: 1.3, // 말 「17초」 0.3 + 1.0
  wipe: 1.6, // 모인 묶음이 받은 파일 미리보기로
  one: 1.88, // 말 「한 파일이」 0.3 + 1.58
  stuck: 3.3,
  // ② 막힘 — V2 3.40 「합치기를 누르면, 꼭 결제 창부터 뜨잖아요」
  pay: 4.73, // 말 「결제」 3.4 + 1.33
  send: 6.4,
  // ③ 보낸 것 — V3 6.50 「그래서 클로드에 세 파일을 올리고, 이 한 줄만 보냈어요」
  type: 7.75, // 말 「이 한 줄만」 6.5 + 1.86 앞 — 셋째 줄까지 1.25초 넘게 둔다(화면글검사 r3 「0.5초만」)
  result: 9.6,
  // ④ 받은 파일 — V4 9.70 「영수증이 맨 앞에 온, 네 쪽짜리 파일이 왔어요」
  pages: 10.82, // 말 「네 쪽짜리」 9.7 + 1.12
  twist: 12.95,
  // ⑤ 덧붙인 말 — V5 13.05 「근데 클로드가 한마디 덧붙였어요. 나머지 순서는, 말이 없어서 자기가 정했대요」(이해 시험 r1 s · G · Opus 「되묻네요」가 화면 답과 어긋남 → 말을 바꿔 다시 삼)
  rest: 14.82, // 말 「나머지」 13.05 + 1.77
  react: 15.9, // 몽글이 아차(Omni m1) — 말 「자기가」 13.05 + 3.08 = 16.13 앞
  self: 16.13,
  follow: 17.25,
  // ⑥ 한 줄 더 — V6 17.35 「한 줄 더 보냈더니, 견적서가 맨 뒤로 갔어요」. 견적서 자리 옮기기를 말보다 조금 먼저 끝내고 바뀐 차례를 1.3초 넘게 둔다(이해 시험 r1 s · G · Opus 「18초에 견적서가 여전히 2쪽」)
  move: 17.75,
  again: 19.95, // V6가 19.78에 끝나면 곧 전후를 다시 크게
  cta: 21.45,
  // ⑦ 자료 안내 — P2 21.55 「보낸 두 줄이랑 올리기 전에 가릴 것, 댓글에 합치기 남기시면 PDF로 보내 드려요」
  word: 23.44, // 말 「댓글에」 21.55 + 1.89
} as const;

/** 키워드 DM이 없는 판의 끝 — 말 P2G 「보낸 두 줄이랑 올리기 전에 가릴 것, 게시글에 적어 뒀어요」. */
export const P2G_AT = 21.55;
export const TG = { word: 23.57 } as const; // 21.55 + 2.02
/** 네이버 클립판의 끝 — 말 P2CLIP 「보낸 두 줄이랑 올리기 전에 가릴 것, 아래 블로그 버튼에 정리해 두었어요」. */
export const TCLIP = { word: 23.605 } as const; // 21.55 + 2.055

export const VO: { id: string; at: number }[] = [
  { id: 'P1', at: 0.3 },
  { id: 'V2', at: 3.4 },
  { id: 'V3', at: 6.5 },
  { id: 'V4', at: 9.7 },
  { id: 'V5', at: 13.05 },
  { id: 'V6', at: 17.35 },
  { id: 'P2', at: 21.55 },
];

/** 잰 값 — run1(영상에 쓴 화면)의 응답 16.8초, run2 14.0초, run3 17.4초. 받은 파일은 4쪽(영수증 · 견적서 · 계약서 2쪽). */
export const NUM = { sec: 17, pages: 4 };

/** 실제 화면(remotion/public/img) — 원본 px 크기. 휴대폰 폭 430px를 3배로 찍어 잘랐다(시안/실험/). 서류 쪽 그림은 받은 PDF를 그대로 그렸다. */
export const IMG = {
  send: { src: 'img/send.png', w: 1290, h: 710 },
  answer: { src: 'img/answer.png', w: 1290, h: 1205 },
  preview: { src: 'img/preview.png', w: 1290, h: 1812 },
  follow: { src: 'img/follow.png', w: 1290, h: 880 },
  page: { w: 909, h: 1287 },
} as const;

/** 넣은 서류 셋(올린 차례) · 받은 파일의 쪽(run1) · 순서를 바꿔 받은 파일의 쪽(run3 이어 보냄). */
export const IN = ['img/in_quote.png', 'img/in_contract.png', 'img/in_receipt.png'];
export const OUT_PAGES = ['img/m1.png', 'img/m2.png', 'img/m3.png', 'img/m4.png'];
export const NAMES = ['영수증', '견적서', '계약서', '계약서'];

/** 받은 답(answer.png)에서 되묻는 문장(「견적서와 계약서 순서는 따로 말씀이 없어서 … 말씀해 주세요.」)의 자리(원본 px). */
export const ASKBACK = { x: 88, y: 800, w: 1115, h: 140 };
/** 상자 안 셋째 줄 앞머리 「두 4쪽입니다.」 — 되묻는 문장이 아니라서 옅게 가린다(값은 바꾸지 않는다). */
export const ASKBACK_VEIL = { x: 84, y: 800, w: 270, h: 72 };
/** 받은 답에서 보일 자리 — 보낸 말풍선부터 파일 카드까지. */
export const ANSWER = { y: 0, h: 1205 };

export const SFX: { file: string; at: number; v: number }[] = [
  { file: 'swish', at: 0.7, v: 0.34 },
  { file: 'tok', at: 1.3, v: 0.4 },
  { file: 'swish', at: 1.6, v: 0.32 },
  { file: 'swish', at: 3.3, v: 0.3 },
  { file: 'thud', at: 4.73, v: 0.42 },
  { file: 'swish', at: 6.4, v: 0.34 },
  { file: 'tok', at: 7.75, v: 0.4 },
  { file: 'swish', at: 9.6, v: 0.34 },
  { file: 'tick', at: 10.85, v: 0.22 },
  { file: 'tick', at: 11.0, v: 0.22 },
  { file: 'tick', at: 11.15, v: 0.22 },
  { file: 'tok', at: 11.3, v: 0.4 },
  { file: 'swish', at: 12.95, v: 0.3 },
  { file: 'tok', at: 14.82, v: 0.38 },
  { file: 'swish', at: 15.9, v: 0.3 },
  { file: 'swish', at: 17.25, v: 0.34 },
  { file: 'swish', at: 17.75, v: 0.3 },
  { file: 'tok', at: 18.55, v: 0.4 },
  { file: 'swish', at: 19.95, v: 0.36 },
  { file: 'thud', at: 20.45, v: 0.45 },
  { file: 'swish', at: 21.45, v: 0.36 },
];

/** 끝 효과음 — 판마다 말 박자가 달라 따로 둔다. */
export const SFX_END: Record<'dm' | 'post' | 'clip', { file: string; at: number; v: number }[]> = {
  dm: [{ file: 'tok', at: 23.44, v: 0.42 }],
  post: [{ file: 'tok', at: 23.57, v: 0.42 }],
  clip: [{ file: 'tok', at: 23.605, v: 0.42 }],
};

export const BGM = { file: 'bgm.wav', vol: 0.36, fadeOut: 0.6 };
