// 한글 음절을 마커 획(SVG 경로)으로 — 자모마다 획 순서대로, 음절 꼴(옆 모음 · 아래 모음 · 섞인 모음 · 받침 · 겹받침)에 따라 자리를 나눈다.
// 초성 19 · 중성 21을 모두 적었다(2026-12-07 교차 검수 GA3). 겹받침 11종은 받침 칸을 좌우 반으로 나눠 두 자음을 나란히 쓴다.
// 새편.mjs 「획점검」이 이 파일의 JAMO 열쇠 · CLUSTER 표 · 꼴 오류 문구를 읽어 렌더 전에 모자란 자리를 알린다.
import { handPath, Pt } from './geo';

type Stroke = { pts: Pt[]; sharp?: boolean };
type Box = { x: number; y: number; w: number; h: number };

// 0~1 칸 안의 획. 손글씨 순서(위→아래, 왼→오른).
const JAMO: Record<string, Stroke[]> = {
  ㄱ: [{ pts: [[0.08, 0.14], [0.9, 0.14], [0.86, 0.92]], sharp: true }],
  ㄲ: twin([{ pts: [[0.08, 0.14], [0.9, 0.14], [0.86, 0.92]], sharp: true }]),
  ㄴ: [{ pts: [[0.12, 0.08], [0.12, 0.88], [0.92, 0.88]], sharp: true }],
  ㄷ: [
    { pts: [[0.12, 0.12], [0.88, 0.12]], sharp: true },
    { pts: [[0.12, 0.12], [0.12, 0.88], [0.92, 0.88]], sharp: true },
  ],
  ㄸ: twin([
    { pts: [[0.12, 0.12], [0.88, 0.12]], sharp: true },
    { pts: [[0.12, 0.12], [0.12, 0.88], [0.92, 0.88]], sharp: true },
  ]),
  ㄹ: [
    { pts: [[0.1, 0.1], [0.88, 0.1], [0.88, 0.47]], sharp: true },
    { pts: [[0.1, 0.47], [0.88, 0.47]], sharp: true },
    { pts: [[0.1, 0.47], [0.1, 0.9], [0.92, 0.9]], sharp: true },
  ],
  ㅁ: [
    { pts: [[0.12, 0.12], [0.12, 0.9]], sharp: true },
    { pts: [[0.12, 0.12], [0.88, 0.12], [0.88, 0.9]], sharp: true },
    { pts: [[0.12, 0.9], [0.88, 0.9]], sharp: true },
  ],
  ㅂ: [
    { pts: [[0.14, 0.08], [0.14, 0.92]], sharp: true },
    { pts: [[0.86, 0.08], [0.86, 0.92]], sharp: true },
    { pts: [[0.14, 0.48], [0.86, 0.48]], sharp: true },
    { pts: [[0.14, 0.92], [0.86, 0.92]], sharp: true },
  ],
  ㅃ: twin([
    { pts: [[0.14, 0.08], [0.14, 0.92]], sharp: true },
    { pts: [[0.86, 0.08], [0.86, 0.92]], sharp: true },
    { pts: [[0.14, 0.48], [0.86, 0.48]], sharp: true },
    { pts: [[0.14, 0.92], [0.86, 0.92]], sharp: true },
  ]),
  ㅅ: [
    { pts: [[0.52, 0.06], [0.42, 0.42], [0.06, 0.92]] },
    { pts: [[0.46, 0.44], [0.68, 0.74], [0.95, 0.9]] },
  ],
  ㅆ: twin([
    { pts: [[0.52, 0.06], [0.42, 0.42], [0.06, 0.92]] },
    { pts: [[0.46, 0.44], [0.68, 0.74], [0.95, 0.9]] },
  ]),
  ㅇ: [{ pts: circle() }],
  ㅈ: [
    { pts: [[0.1, 0.14], [0.84, 0.14], [0.06, 0.92]], sharp: true },
    { pts: [[0.47, 0.52], [0.95, 0.92]], sharp: true },
  ],
  ㅉ: twin([
    { pts: [[0.1, 0.14], [0.84, 0.14], [0.06, 0.92]], sharp: true },
    { pts: [[0.47, 0.52], [0.95, 0.92]], sharp: true },
  ]),
  ㅊ: [
    { pts: [[0.44, 0.0], [0.56, 0.12]], sharp: true },
    { pts: [[0.1, 0.26], [0.84, 0.26], [0.06, 0.94]], sharp: true },
    { pts: [[0.47, 0.6], [0.95, 0.94]], sharp: true },
  ],
  ㅋ: [
    { pts: [[0.08, 0.12], [0.88, 0.12], [0.84, 0.92]], sharp: true },
    { pts: [[0.12, 0.5], [0.86, 0.5]], sharp: true },
  ],
  ㅌ: [
    { pts: [[0.1, 0.1], [0.88, 0.1]], sharp: true },
    { pts: [[0.12, 0.5], [0.84, 0.5]], sharp: true },
    { pts: [[0.12, 0.1], [0.12, 0.9], [0.92, 0.9]], sharp: true },
  ],
  ㅍ: [
    { pts: [[0.08, 0.12], [0.92, 0.12]], sharp: true },
    { pts: [[0.32, 0.12], [0.28, 0.88]], sharp: true },
    { pts: [[0.68, 0.12], [0.72, 0.88]], sharp: true },
    { pts: [[0.04, 0.88], [0.96, 0.88]], sharp: true },
  ],
  ㅎ: [
    { pts: [[0.42, 0.0], [0.58, 0.08]], sharp: true },
    { pts: [[0.14, 0.22], [0.86, 0.22]], sharp: true },
    { pts: circle(0.5, 0.64, 0.28) },
  ],
  // ── 옆 모음(세로획이 오른쪽) ──
  ㅏ: [
    { pts: [[0.35, 0.04], [0.35, 0.96]], sharp: true },
    { pts: [[0.35, 0.5], [0.82, 0.5]], sharp: true },
  ],
  ㅐ: [
    { pts: [[0.3, 0.06], [0.3, 0.94]], sharp: true },
    { pts: [[0.3, 0.48], [0.6, 0.48]], sharp: true },
    { pts: [[0.78, 0.02], [0.78, 0.98]], sharp: true },
  ],
  ㅑ: [
    { pts: [[0.35, 0.04], [0.35, 0.96]], sharp: true },
    { pts: [[0.35, 0.34], [0.82, 0.34]], sharp: true },
    { pts: [[0.35, 0.66], [0.82, 0.66]], sharp: true },
  ],
  ㅒ: [
    { pts: [[0.3, 0.06], [0.3, 0.94]], sharp: true },
    { pts: [[0.3, 0.36], [0.6, 0.36]], sharp: true },
    { pts: [[0.3, 0.62], [0.6, 0.62]], sharp: true },
    { pts: [[0.78, 0.02], [0.78, 0.98]], sharp: true },
  ],
  ㅓ: [
    { pts: [[0.18, 0.5], [0.65, 0.5]], sharp: true },
    { pts: [[0.65, 0.04], [0.65, 0.96]], sharp: true },
  ],
  ㅔ: [
    { pts: [[0.04, 0.48], [0.4, 0.48]], sharp: true },
    { pts: [[0.4, 0.1], [0.4, 0.9]], sharp: true },
    { pts: [[0.8, 0.02], [0.8, 0.98]], sharp: true },
  ],
  ㅕ: [
    { pts: [[0.18, 0.34], [0.65, 0.34]], sharp: true },
    { pts: [[0.18, 0.66], [0.65, 0.66]], sharp: true },
    { pts: [[0.65, 0.04], [0.65, 0.96]], sharp: true },
  ],
  ㅖ: [
    { pts: [[0.04, 0.36], [0.4, 0.36]], sharp: true },
    { pts: [[0.04, 0.62], [0.4, 0.62]], sharp: true },
    { pts: [[0.4, 0.1], [0.4, 0.9]], sharp: true },
    { pts: [[0.8, 0.02], [0.8, 0.98]], sharp: true },
  ],
  ㅣ: [{ pts: [[0.5, 0.04], [0.5, 0.96]], sharp: true }],
  // ── 아래 모음(가로획이 아래) ──
  ㅗ: [
    { pts: [[0.5, 0.06], [0.5, 0.58]], sharp: true },
    { pts: [[0.04, 0.62], [0.96, 0.62]], sharp: true },
  ],
  ㅛ: [
    { pts: [[0.34, 0.08], [0.34, 0.58]], sharp: true },
    { pts: [[0.66, 0.08], [0.66, 0.58]], sharp: true },
    { pts: [[0.04, 0.62], [0.96, 0.62]], sharp: true },
  ],
  ㅜ: [
    { pts: [[0.04, 0.32], [0.96, 0.32]], sharp: true },
    { pts: [[0.5, 0.32], [0.5, 0.96]], sharp: true },
  ],
  ㅠ: [
    { pts: [[0.04, 0.32], [0.96, 0.32]], sharp: true },
    { pts: [[0.34, 0.32], [0.3, 0.94]], sharp: true },
    { pts: [[0.66, 0.32], [0.7, 0.94]], sharp: true },
  ],
  ㅡ: [{ pts: [[0.04, 0.5], [0.96, 0.5]], sharp: true }],
  // ── 섞인 모음(음절 칸 전체 기준: 아래 가로획 + 오른쪽 세로획, 첫소리는 왼쪽 위) ──
  ㅘ: [
    { pts: [[0.32, 0.5], [0.32, 0.66]], sharp: true },
    { pts: [[0.04, 0.68], [0.64, 0.68]], sharp: true },
    { pts: [[0.78, 0.04], [0.78, 0.96]], sharp: true },
    { pts: [[0.78, 0.46], [0.94, 0.46]], sharp: true },
  ],
  ㅙ: [
    { pts: [[0.28, 0.5], [0.28, 0.66]], sharp: true },
    { pts: [[0.04, 0.68], [0.56, 0.68]], sharp: true },
    { pts: [[0.66, 0.06], [0.66, 0.94]], sharp: true },
    { pts: [[0.66, 0.46], [0.8, 0.46]], sharp: true },
    { pts: [[0.9, 0.02], [0.9, 0.98]], sharp: true },
  ],
  ㅚ: [
    { pts: [[0.34, 0.5], [0.34, 0.66]], sharp: true },
    { pts: [[0.04, 0.68], [0.68, 0.68]], sharp: true },
    { pts: [[0.84, 0.04], [0.84, 0.96]], sharp: true },
  ],
  ㅝ: [
    { pts: [[0.04, 0.58], [0.58, 0.58]], sharp: true },
    { pts: [[0.3, 0.58], [0.3, 0.86]], sharp: true },
    { pts: [[0.62, 0.42], [0.8, 0.42]], sharp: true },
    { pts: [[0.8, 0.04], [0.8, 0.96]], sharp: true },
  ],
  ㅞ: [
    { pts: [[0.04, 0.58], [0.5, 0.58]], sharp: true },
    { pts: [[0.26, 0.58], [0.26, 0.86]], sharp: true },
    { pts: [[0.54, 0.42], [0.68, 0.42]], sharp: true },
    { pts: [[0.68, 0.06], [0.68, 0.94]], sharp: true },
    { pts: [[0.9, 0.02], [0.9, 0.98]], sharp: true },
  ],
  ㅟ: [
    { pts: [[0.04, 0.58], [0.66, 0.58]], sharp: true },
    { pts: [[0.34, 0.58], [0.34, 0.86]], sharp: true },
    { pts: [[0.84, 0.04], [0.84, 0.96]], sharp: true },
  ],
  ㅢ: [
    { pts: [[0.04, 0.66], [0.68, 0.66]], sharp: true },
    { pts: [[0.84, 0.04], [0.84, 0.96]], sharp: true },
  ],
};

// 겹받침 — 받침 칸을 좌우 반으로 나눠 두 자음을 나란히(왼쪽 먼저)
const CLUSTER: Record<string, [string, string]> = {
  ㄳ: ['ㄱ', 'ㅅ'],
  ㄵ: ['ㄴ', 'ㅈ'],
  ㄶ: ['ㄴ', 'ㅎ'],
  ㄺ: ['ㄹ', 'ㄱ'],
  ㄻ: ['ㄹ', 'ㅁ'],
  ㄼ: ['ㄹ', 'ㅂ'],
  ㄽ: ['ㄹ', 'ㅅ'],
  ㄾ: ['ㄹ', 'ㅌ'],
  ㄿ: ['ㄹ', 'ㅍ'],
  ㅀ: ['ㄹ', 'ㅎ'],
  ㅄ: ['ㅂ', 'ㅅ'],
};

// ㅇ: 위에서 시작해 시계 반대 방향으로 한 바퀴(끝이 시작을 살짝 넘는다). ry를 주면 납작한 칸에서도 둥글게 그린다
function circle(cx = 0.5, cy = 0.5, r = 0.42, ry = r): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= 14; i += 1) {
    const a = -Math.PI / 2 - (i / 13) * Math.PI * 2;
    pts.push([cx + r * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return pts;
}

// 쌍자음 — 같은 자음을 칸 왼쪽 반 · 오른쪽 반에 좁혀 두 번
function twin(strokes: Stroke[]): Stroke[] {
  const squeeze = (x0: number) => strokes.map((st) => ({ ...st, pts: st.pts.map(([u, w]) => [x0 + u * 0.48, w] as Pt) }));
  return [...squeeze(0), ...squeeze(0.52)];
}

const L = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const V = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const F = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const BELOW = 'ㅗㅛㅜㅠㅡ';
const MIXED = 'ㅘㅙㅚㅝㅞㅟㅢ';
const WIDE = 'ㅐㅒㅔㅖ'; // 세로획이 둘인 옆 모음 — 칸을 넓게

const split = (ch: string) => {
  const c = ch.charCodeAt(0) - 0xac00;
  if (c < 0 || c > 11171) throw new Error(`한글 음절이 아니다: ${ch}`);
  return { l: L[Math.floor(c / 588)], v: V[Math.floor((c % 588) / 28)], f: F[c % 28] };
};

// 받침 자리 — 겹받침이면 좌우 반으로 나눈다
const finalBoxes = (f: string, b: Box): [string, Box][] => {
  const pair = CLUSTER[f];
  if (!pair) return [[f, b]];
  const half = b.w * 0.48;
  return [[pair[0], { x: b.x, y: b.y, w: half, h: b.h }], [pair[1], { x: b.x + b.w - half, y: b.y, w: half, h: b.h }]];
};

// 키 큰 칸에 쓰는 ㅎ — 꼭지, 가로획, 둥근 ㅇ이 서로 떨어진다
const TALL_H = 'ㅎ+';
JAMO[TALL_H] = [
  { pts: [[0.43, 0.0], [0.57, 0.07]], sharp: true },
  { pts: [[0.12, 0.267], [0.88, 0.267]], sharp: true },
  { pts: circle(0.5, 0.716, 0.2, 0.24) },
];

/** 펜 굵기(칸 한 변의 몫) — 아래 모음에 받침까지 있는 글자가 하나라도 있으면 가늘게 잡는다. 한 이름은 한 굵기로 쓴다 */
export const inkRatio = (name: string) => ([...name].some((ch) => { const { v, f } = split(ch); return Boolean(f) && (BELOW.includes(v) || MIXED.includes(v)); }) ? 0.086 : 0.115);

// 음절 칸(0~1) 안에서 자모 자리 — 옆 모음 · 아래 모음 · 섞인 모음 각각 받침 있고 없고 모두
const layout = (l: string, v: string, f: string): [string, Box][] => {
  if (MIXED.includes(v)) {
    if (f) {
      return [
        [l, { x: 0.06, y: 0.02, w: 0.46, h: 0.3 }],
        [v, { x: 0.02, y: 0.0, w: 0.96, h: 0.62 }],
        ...finalBoxes(f, { x: 0.12, y: 0.66, w: 0.6, h: 0.3 }),
      ];
    }
    return [[l, { x: 0.06, y: 0.04, w: 0.5, h: 0.42 }], [v, { x: 0.02, y: 0.02, w: 0.96, h: 0.96 }]];
  }
  if (BELOW.includes(v)) {
    if (f && l === 'ㅎ') {
      // 꼭지 · 가로획 · ㅇ · 모음 · 받침이 한 칸에 쌓이는 「훌 · 홍 · 흥」 — 첫소리를 키우고 모음과 받침 사이를 고르게 나눈다(2026-12-22 검수: 뭉쳐 보임)
      const vb = v === 'ㅜ' || v === 'ㅠ' ? { y: 0.52, h: 0.13 } : v === 'ㅡ' ? { y: 0.5, h: 0.15 } : { y: 0.48, h: 0.2 };
      return [
        [TALL_H, { x: 0.2, y: 0.03, w: 0.6, h: 0.45 }],
        [v, { x: 0.04, w: 0.92, ...vb }],
        ...finalBoxes(f, { x: 0.18, y: 0.7025, w: 0.64, h: 0.275 }),
      ];
    }
    if (f) {
      return [
        [l, { x: 0.2, y: 0.02, w: 0.6, h: 0.32 }],
        [v, { x: 0.04, y: 0.34, w: 0.92, h: 0.24 }],
        ...finalBoxes(f, { x: 0.18, y: 0.62, w: 0.64, h: 0.34 }),
      ];
    }
    return [[l, { x: 0.16, y: 0.04, w: 0.68, h: 0.52 }], [v, { x: 0.04, y: 0.52, w: 0.92, h: 0.3 }]];
  }
  const wide = WIDE.includes(v);
  if (f) {
    return [
      [l, wide ? { x: 0.04, y: 0.04, w: 0.42, h: 0.44 } : { x: 0.08, y: 0.04, w: 0.46, h: 0.44 }],
      [v, wide ? { x: 0.5, y: 0.0, w: 0.46, h: 0.58 } : { x: 0.58, y: 0.0, w: 0.3, h: 0.56 }],
      ...finalBoxes(f, { x: 0.2, y: 0.62, w: 0.6, h: 0.34 }),
    ];
  }
  if (wide) return [[l, { x: 0.02, y: 0.2, w: 0.46, h: 0.6 }], [v, { x: 0.5, y: 0.04, w: 0.46, h: 0.92 }]];
  return [[l, { x: 0.04, y: 0.2, w: 0.52, h: 0.6 }], [v, { x: 0.6, y: 0.04, w: 0.32, h: 0.92 }]];
};

/** 이름 하나를 가운데 (cx, cy)에 한 변 s인 음절 칸으로 늘어놓은 획 경로들(쓰는 순서). syl = 그 획이 몇째 음절인지.
 * wobble: 떨림 크기(칸 한 변의 몫) — 화면 가득 크게 쓸 때는 작게 준다(같은 몫이면 선이 구불거려 보인다). */
export const nameStrokes = (name: string, cx: number, cy: number, s: number, gap: number, seed: string, wobble = 0.012) => {
  const chars = [...name];
  const total = chars.length * s + (chars.length - 1) * gap;
  const out: { d: string; syl: number; j: string }[] = [];
  chars.forEach((ch, i) => {
    const { l, v, f } = split(ch);
    const sx = cx - total / 2 + i * (s + gap);
    const sy = cy - s / 2;
    layout(l, v, f).forEach(([j, b], k) => {
      const strokes = JAMO[j];
      if (!strokes) throw new Error(`획을 적지 않은 자모: ${j}`);
      strokes.forEach((st, n) => {
        const pts: Pt[] = st.pts.map(([u, w]) => [sx + (b.x + u * b.w) * s, sy + (b.y + w * b.h) * s]);
        out.push({ d: handPath(pts, { sharp: st.sharp, seed: `${seed}-${i}-${k}-${n}`, jitter: s * wobble }), syl: i, j: j === TALL_H ? 'ㅎ' : j });
      });
    });
  });
  return { strokes: out, total, sylX: chars.map((_, i) => cx - total / 2 + i * (s + gap) + s / 2) };
};

/** 물음표(끝 화면 빈 이름표) — 고리 하나 + 점. */
export const questionStrokes = (cx: number, cy: number, s: number) => {
  const p = (u: number, w: number): Pt => [cx + u * s, cy + w * s];
  return [
    handPath([p(-0.26, -0.26), p(-0.14, -0.44), p(0.06, -0.48), p(0.24, -0.36), p(0.24, -0.16), p(0.06, -0.02), p(0, 0.1), p(0, 0.2)], { seed: 'q1', jitter: 1.5 }),
    handPath([p(0, 0.4), p(0.01, 0.44)], { sharp: true, seed: 'q2', jitter: 0 }),
  ];
};
