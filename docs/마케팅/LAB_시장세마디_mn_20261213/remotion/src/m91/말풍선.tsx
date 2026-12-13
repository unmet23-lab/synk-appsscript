// M99 「케이크 살 때 네 마디」 말풍선을 그대로 가져왔다(M84 → M87 → M86 → M99로 이어진 꼴). 한 획 SVG 몸 + 꼬리 · 크림 종이.
// 자리를 바닥에서부터 잡아 몸 · 꼬리 · 등장 움직임이 모두 y 1402 위에 머문다. 모든 줄은 한 줄이고, 넘치면 글자를 줄인다.
// 말한 사람 이름표와 「1 / 3」 알약은 몸 위 테두리에 걸쳐 몸 높이를 아낀다. 알약은 오른쪽 위에 둔다.
import React, { useEffect, useState } from 'react';
import { continueRender, delayRender, Easing, interpolate, useCurrentFrame } from 'remotion';
import { measureText } from '@remotion/layout-utils';
import { EN, KO } from '../lib/fonts';

const INK = '#2B1B12';
const SUB = '#4A3A30';
const PAPER = '#FFF8EC';
const MEAN = '#2F4BA0';
const PILL = '#78350F'; // 배우는 말 차례 알약 — 흰 글자가 또렷한 진한 호박색 불투명 판
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const FPS = 30;
const fr = (s: number) => Math.round(s * FPS);

// 안전선 65~920 안쪽에 실제로 쓰는 자리
const 왼 = 68;
const 오른 = 908;
const 바닥 = 1410; // 꼬리 끝까지 포함한 가장 낮은 자리(1412 위 · 안전선 1428 위)

export type 말풍선말 = {
  key?: string; // 배우는 말(영상칸/계획.json _배우는말의 「말」) — 플로우영상 점검이 이 칸의 at · to를 잰다
  at: number;
  to: number;
  pill?: string; // 배우는 말 차례
  speaker?: string; // 말한 사람
  accent: string; // 이름표 색(배우는 말 알약은 PILL)
  ko: string;
  read?: string; // 읽기(키릴)
  mean: string; // 뜻 — 한 줄
  꼬리: '위' | '아래' | '없음'; // 말한 사람이 있는 쪽
  꼬리x: number;
  x?: number; // 몸 가운데(안 적으면 안전선 가운데)
};

const 글꼴이름 = { ko: "'SUIT', 'Inter Tight', sans-serif", en: "'Inter Tight', 'SUIT', sans-serif" };
const 폭 = (text: string, 꼴: 'ko' | 'en', fontWeight: string, fontSize: number) =>
  measureText({ text, fontFamily: 글꼴이름[꼴], fontWeight, fontSize }).width;
// 한 줄에 들도록 글자 크기를 줄인다(커지지는 않는다). 2%는 재는 오차 여유
export const 맞춤 = (text: string, 꼴: 'ko' | 'en', weight: string, 기본: number, 자리: number) => {
  const w = 폭(text, 꼴, weight, 기본) * 1.02;
  return w > 자리 ? Math.floor((기본 * 자리) / w) : 기본;
};

// 글꼴이 오기 전에 폭을 재면 다른 글꼴 폭이 measureText 캐시에 남는다 — 쓰는 글꼴이 모두 등록된 뒤에 글을 그린다
const 왔나 = () => {
  const 온 = new Set<string>();
  document.fonts.forEach((f) => {
    if (f.status === 'loaded') 온.add(`${f.family.replace(/['"]/g, '')} ${f.weight}`);
  });
  return ['SUIT 100 900', 'Inter Tight 600', 'Inter Tight 700 900'].every((n) => 온.has(n));
};
export const FontGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [준비, set준비] = useState(왔나);
  const [handle] = useState(() => (준비 ? null : delayRender('글자 폭을 잴 글꼴')));
  useEffect(() => {
    if (준비) {
      if (handle !== null) continueRender(handle);
      return undefined;
    }
    const id = setInterval(() => {
      if (왔나()) set준비(true);
    }, 20);
    return () => clearInterval(id);
  }, [준비, handle]);
  return 준비 ? <>{children}</> : null;
};

// 밝은 강조색 위에는 짙은 글씨, 짙은 강조색 위에는 흰 글씨
const 위글씨 = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 135 ? INK : '#FFFFFF';
};

export const SpeechBubble: React.FC<{ w: 말풍선말 }> = ({ w }) => {
  const f = useCurrentFrame();
  if (f < fr(w.at) || f >= fr(w.to)) return null;
  const 배움 = Boolean(w.key);
  const 표색 = 배움 ? PILL : w.accent;
  const 선 = 5;
  const 최대 = 오른 - 왼 - 선;
  const 자리 = 최대 - 64;
  const 크 = 맞춤(w.ko, 'ko', '800', 배움 ? 76 : 62, 자리);
  const 읽 = w.read ? 맞춤(w.read, 'en', '600', 48, 자리) : 0;
  const 뜻 = 맞춤(w.mean, 'en', '700', 배움 ? 46 : 44, 자리);
  const 표크 = 배움 ? 40 : 36;
  const 표높 = Math.round(표크 * 1.45);
  const 글폭 = Math.max(폭(w.ko, 'ko', '800', 크), w.read ? 폭(w.read, 'en', '600', 읽) : 0, 폭(w.mean, 'en', '700', 뜻));
  const W = Math.min(Math.ceil(글폭 * 1.02) + 64, 최대);
  const 위여백 = 표높 / 2 + 6;
  const H = Math.ceil(위여백 + 크 * 1.2 + 읽 * 1.25 + 뜻 * 1.25 + 16);
  const 꼬리 = 28;
  const left = Math.min(Math.max((w.x ?? (왼 + 오른) / 2) - W / 2, 왼 + 선 / 2), 오른 - 선 / 2 - W);
  const top = 바닥 - 꼬리 - H;
  const R = 36;
  const tx = Math.min(Math.max(w.꼬리x - left, R + 24), W - R - 24);
  const 윗변 = w.꼬리 === '위' ? `H ${tx - 22} L ${tx} ${-꼬리} L ${tx + 22} 0 ` : '';
  const 아랫변 = w.꼬리 === '아래' ? `H ${tx + 22} L ${tx} ${H + 꼬리 - 선} L ${tx - 22} ${H} ` : '';
  const d = `M ${R} 0 ${윗변}H ${W - R} Q ${W} 0 ${W} ${R} V ${H - R} Q ${W} ${H} ${W - R} ${H} ${아랫변}H ${R} Q 0 ${H} 0 ${H - R} V ${R} Q 0 0 ${R} 0 Z`;
  // 1배를 넘지 않는 움직임 — 등장할 때도 안전선 밖으로 나가지 않는다
  const p = interpolate(f, [fr(w.at), fr(w.at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  return (
    <div style={{ position: 'absolute', left, top, width: W, height: H, whiteSpace: 'pre', opacity: Math.min(1, p * 1.5), transform: `scale(${0.88 + 0.12 * p})`, transformOrigin: `${tx}px ${H}px` }}>
      <svg width={W} height={H} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', filter: 'drop-shadow(0 5px 6px rgba(0,0,0,0.3))' }}>
        <path d={d} fill={PAPER} stroke={INK} strokeWidth={선} strokeLinejoin="round" />
      </svg>
      <div style={{ position: 'absolute', left: 0, right: 0, top: -표높 / 2, display: 'flex', justifyContent: 배움 ? 'flex-end' : 'flex-start', padding: '0 34px' }}>
        <div style={{ height: 표높, display: 'flex', alignItems: 'center', boxSizing: 'border-box', background: 표색, color: 위글씨(표색), border: `4px solid ${INK}`, borderRadius: 999, padding: '0 24px', fontFamily: 배움 ? EN : KO, fontWeight: 800, fontSize: 표크, lineHeight: 1 }}>{w.pill ?? w.speaker}</div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 위여백, textAlign: 'center' }}>
        <div style={{ fontFamily: KO, fontWeight: 800, fontSize: 크, color: INK, lineHeight: 1.2 }}>{w.ko}</div>
        {w.read ? <div style={{ fontFamily: EN, fontWeight: 600, fontSize: 읽, color: SUB, lineHeight: 1.25 }}>{w.read}</div> : null}
        <div style={{ fontFamily: EN, fontWeight: 700, fontSize: 뜻, color: MEAN, lineHeight: 1.25 }}>{w.mean}</div>
      </div>
    </div>
  );
};
