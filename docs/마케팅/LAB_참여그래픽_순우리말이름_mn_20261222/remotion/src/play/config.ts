// 이 편의 값 — LAB 참여그래픽 「태어난 달 + 날로 뽑는, 뜻이 있는 순우리말 이름」 몽골어 편(2026-12-25 13:00 칸). 12-14 판에서 첫 장면을 돌림판으로 새로 만들었다.
// 문구는 copy.ts, 장면 길이와 소리 자리는 plan.ts · timeline.ts가 아래 실측 길이로 계산한다.
export const CONFIG = { lang: 'mn', kind: '참여그래픽', format: '조합표참여', slotDate: '2026-12-25' } as const;

// 실측 음원 길이(초, ffprobe) — 음원을 다시 구우면 여기를 고친다.
export const VO = { v1: 2.899, v2: 1.786, v3: 2.299, v4: 2.161, v4b: 1.774, v5: 2.813, n1: 0.458, n2: 0.555, n3: 0.563, n4: 0.580, ex1: 0.670, ex2: 0.774 } as const;
export const file = (id: keyof typeof VO) => `${id.startsWith('v') ? 'vo_mn' : 'vo_ko'}/${id}.wav`;

// 소리 — 배경음은 말이 나오는 동안 0.19, 말이 없는 틈에는 0.30
export const BGM = 'bgm.wav';
export const BGM_VOL = { voice: 0.19, rest: 0.3 } as const;
export const SFX = { whoosh: 'sfx_cc0/whoosh.wav', pop: 'sfx_cc0/pop.wav', chime: 'sfx_cc0/chime.wav', sparkle: 'sfx_cc0/sparkle.wav' } as const;

// 이 편만의 색 — 밤하늘 남색 · 별빛 노랑 · 미색 종이, 끝 장면은 새벽 보라
export const PALETTE = {
  hookTop: '#16204A', hookLine: '#F4B93A', hookBottom: '#F6F2E6',
  ctaTop: '#4B3C8C', ctaBottom: '#16204A', cream: '#EDE6F5', accent: '#F4B93A',
} as const;

// 첫 장면 돌림판이 멎는 때(초) — 성이 먼저, 이름이 뒤
export const REEL = { surname: 1.05, given: 1.65 } as const;
