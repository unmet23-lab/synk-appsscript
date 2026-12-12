// 이 편의 값 — LAB 참여그래픽 「AB투표 2편」 몽골어(2026-12-19 09:00 KST 칸). 문구는 copy.ts, 장면은 plan.ts.
export const CONFIG = {
  lang: 'mn',
  kind: '참여그래픽',
  format: 'AB투표',
  slotDate: '2026-12-19',
} as const;

// 소리 — remotion/public/ 아래 파일과 시작 프레임(30fps) · 크기. 파일은 로컬에서 놓는다.
// 괄호 안은 시작 초와 실측 길이다. 프레임은 초 × 30을 반올림했다.
export type Cue = { file: string; from: number; vol: number };
const cues = (file: string, vol: number, froms: number[]): Cue[] => froms.map((from) => ({ file, from, vol }));
export const BGM = 'bgm.wav';
export const CUES: Cue[] = [
  { file: 'vo_mn/ab2_v1.wav', from: 3, vol: 1 }, // 0.10초 · 4.734초
  { file: 'vo_mn/ab2_v2.wav', from: 149, vol: 1 }, // 4.98초 · 4.681초
  { file: 'vo_mn/ab2_v3.wav', from: 347, vol: 1 }, // 11.58초 · 4.514초
  { file: 'vo_mn/ab2_v4.wav', from: 530, vol: 1 }, // 17.68초 · 3.772초
  { file: 'vo_mn/ab2_v5.wav', from: 693, vol: 1 }, // 23.10초 · 3.783초
  { file: 'vo_ko/ab2_1a.wav', from: 293, vol: 1 }, // 9.75초 · 0.834초 한국 드라마
  { file: 'vo_ko/ab2_1b.wav', from: 320, vol: 1 }, // 10.65초 · 0.800초 케이팝
  { file: 'vo_ko/ab2_2a.wav', from: 485, vol: 1 }, // 16.18초 · 0.659초 치킨
  { file: 'vo_ko/ab2_2b.wav', from: 507, vol: 1 }, // 16.90초 · 0.624초 매운 라면
  { file: 'vo_ko/ab2_3a.wav', from: 646, vol: 1 }, // 21.52초 · 0.640초 명동
  { file: 'vo_ko/ab2_3b.wav', from: 667, vol: 1 }, // 22.22초 · 0.726초 홍대
  ...cues('sfx_cc0/whoosh.wav', 0.24, [0, 146, 344, 527, 689]),
  ...cues('sfx_cc0/pop.wav', 0.26, [292, 319, 484, 506, 645, 666]),
  ...cues('sfx_cc0/chime.wav', 0.28, [691]),
];

// 배경음 — 말이 있는 동안 0.26(0.24~0.28 사이), 장면이 바뀌는 짧은 쉼에서만 0.44, 26.80~27.60초에 0으로 잦아든다.
// BGM_OPEN은 앞 내레이션 · 한국어가 끝난 프레임 ~ 다음 내레이션이 시작하는 프레임이다. 쉼이 3~4프레임뿐이라 오르내림은
// 쉼 길이에 맞춰 줄여(Film.tsx bgmVolume) 말과 겹치지 않게 한다.
export const BGM_LOW = 0.26;
export const BGM_HIGH = 0.44;
export const BGM_RAMP = 2;
export const BGM_OPEN: readonly (readonly [number, number])[] = [[145, 149], [344, 347], [526, 530], [689, 693]];
export const BGM_FADE: readonly [number, number] = [804, 828];
