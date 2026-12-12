// 이 편의 값 — LAB 참여그래픽 「AB투표 3편」 몽골어(2026-12-22 09:00 KST 칸). 문구는 copy.ts, 장면은 plan.ts.
// AB투표2(LAB_참여그래픽_AB투표2_mn_20261211) 엔진을 따른다 — 첫 장면 · 표지 종이 #FAF8F4, 종이 ↔ 흑 교차.
import { fr } from '../film/timeline';

export const CONFIG = {
  lang: 'mn',
  kind: '참여그래픽',
  format: 'AB투표',
  slotDate: '2026-12-22',
} as const;

// 소리 — remotion/public/ 아래 파일 · 시작 초(at) · 실측 길이(sec) · 크기. 프레임은 초 × 30을 반올림한다.
// 클립 사이는 모두 0.25초 넘게 띄웠다(겹침 0.0초). 지시문 시간표에서 0.25초가 안 되던 한국어 네 자리만 밀었다:
// 떡볶이 10.15→10.20 · 삼겹살 11.10→11.21 · 눈 오는 서울 18.15→18.22 · 벚꽃 서울 19.35→19.49.
export type Cue = { file: string; at: number; vol: number; sec: number; from: number };
const cue = (file: string, at: number, vol: number, sec: number): Cue => ({ file, at, vol, sec, from: fr(at) });
export const BGM = 'bgm.wav';
export const VO: Cue[] = [
  cue('vo_mn/v1.wav', 0.2, 1, 4.089),
  cue('vo_mn/v2.wav', 4.65, 1, 5.296),
  cue('vo_ko/ab3_1.wav', 10.2, 1, 0.755), // 떡볶이
  cue('vo_ko/ab3_2.wav', 11.21, 1, 0.792), // 삼겹살
  cue('vo_mn/v3.wav', 12.35, 1, 5.611),
  cue('vo_ko/ab3_3.wav', 18.22, 1, 1.013), // 눈 오는 서울
  cue('vo_ko/ab3_4.wav', 19.49, 1, 0.903), // 벚꽃 서울
  cue('vo_mn/v4.wav', 20.65, 1, 5.275),
  cue('vo_mn/v5.wav', 26.55, 1, 4.282),
];
const sfx = (file: string, vol: number, froms: number[]): Cue[] => froms.map((from) => ({ file, at: from / 30, vol, sec: 0, from }));
// 효과음 — 장면 넘김 whoosh, 카드가 켜질 때 pop, 끝 장면 chime
export const SFX: Cue[] = [
  ...sfx('sfx_cc0/whoosh.wav', 0.24, [0, 133, 364, 613, 790]),
  ...sfx('sfx_cc0/pop.wav', 0.26, [305, 335, 546, 584, 735, 763]),
  ...sfx('sfx_cc0/chime.wav', 0.28, [794]),
];
export const CUES: Cue[] = [...VO, ...SFX];

// 배경음 — 말이 나는 동안 0.26(0.24~0.28 사이), 쉬는 동안 0.44(0.15초로 넘김), 끝 0.8초에 0으로 잦아든다
export const BGM_LOW = 0.26;
export const BGM_HIGH = 0.44;
export const BGM_FADE = 0.8;
export const SPEECH: readonly (readonly [number, number])[] = VO.map((c) => [c.at, c.at + c.sec] as const);
