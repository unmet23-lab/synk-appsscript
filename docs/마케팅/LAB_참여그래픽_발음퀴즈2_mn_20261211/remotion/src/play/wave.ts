// 파형(48칸, 0~1) — 소진 목소리 길이는 실측(빵 0.516초 · 꿀 0.472초).
// 칸 값은 아직 파일이 public/에 없어 된소리 모양(첫머리 짧은 막힘 → 모음 봉우리 → 받침 ㅇ · ㄹ로 길게 줄어듦)으로 그린 근사다.
// 렌더 직전 vo_ko/를 복사한 뒤 1편처럼 실제 파일에서 잰 48칸으로 바꿔 넣으면 더 정확하다.
const N = 48;
const shape = (attack: number, peak: number, tail: number) =>
  Array.from({ length: N }, (_, i) => {
    const x = i / (N - 1);
    if (x < attack) return 0;
    if (x < peak) return Math.round(((x - attack) / (peak - attack)) ** 0.6 * 100) / 100;
    return Math.round(Math.max(0, Math.exp(-(x - peak) / tail)) * 100) / 100;
  });

export const WAVE: Record<string, { sec: number; a: number[] }> = {
  ppang: { sec: 0.516, a: shape(0.06, 0.22, 0.28) },
  kkul: { sec: 0.472, a: shape(0.07, 0.25, 0.22) },
};
