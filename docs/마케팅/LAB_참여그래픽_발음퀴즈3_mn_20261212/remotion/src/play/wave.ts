// 파형(48칸, 0~1) — 소진 목소리 길이는 실측(짜다 0.577초 · 캐다 0.521초).
// 칸 값은 두 음절 모양(첫 된소리 · 거센소리 막힘 → 「아 · 애」 봉우리 → 「다」 둘째 봉우리 → 줄어듦)으로 그린 근사다.
const N = 48;
const two = (attack: number, p1: number, dip: number, p2: number, tail: number) =>
  Array.from({ length: N }, (_, i) => {
    const x = i / (N - 1);
    if (x < attack) return 0;
    if (x < p1) return Math.round(((x - attack) / (p1 - attack)) ** 0.6 * 100) / 100;
    if (x < dip) return Math.round((1 - 0.55 * ((x - p1) / (dip - p1))) * 100) / 100;
    if (x < p2) return Math.round((0.45 + 0.4 * ((x - dip) / (p2 - dip))) * 100) / 100;
    return Math.round(Math.max(0, 0.85 * Math.exp(-(x - p2) / tail)) * 100) / 100;
  });

export const WAVE: Record<string, { sec: number; a: number[] }> = {
  q3_1: { sec: 0.577, a: two(0.08, 0.24, 0.5, 0.62, 0.16) },
  q3_2: { sec: 0.521, a: two(0.1, 0.26, 0.5, 0.6, 0.15) },
};
