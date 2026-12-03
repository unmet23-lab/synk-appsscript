// LAB 공용 말자막 본보기 — 코믹 A(상자 없는 자막). 12-03 유호님 「코믹 A 감동 B 홍보 A」(만족 사례 장부 S76 · 글자 사전 글자CG.json 「코믹」 자막 「고르심」).
// 편에서는 이 파일을 src/film/코믹자막.tsx로 복사해 쓴다. 말풍선 · 튀는 글자를 놓을 자리가 없는 칸, 또는 편 전체 말자막을 한 꼴로 둘 때 쓴다.
//
// 꼴(글자 사전 그대로): 상자 없음 · SUIT Medium 68px · 흰 글(#FFFFFF) · 그림자 두 겹(짙고 좁은 것 + 넓고 옅은 것) · 강조 낱말 연노랑(#FFE66D).
// 자리: 세로 1920 기준 가운데 높이 64%(y 1228px — 아래 680px 앱 UI 위), 가로 안전선 65~920px 안. 컷마다 높이가 튀지 않게 늘 같은 자리다
//   (12-03 슬롭 점검표 44 「말자막의 자리(높이)가 편 내내 같은가 — 가림을 피한다고 그 컷만 옮기지 않았나」). 자막이 얼굴 · 손을 가리면 이 자리를
//   옮기지 말고 그 컷의 그림을 고친다.
// 크기: 줄이 840px 폭을 넘으면 최소 48px까지 저절로 줄이고, 접힌 줄을 더해 두 줄이 넘으면 28px까지 더 줄인다. 줄은 두 줄까지(셋째 줄부터는 버린다 — 나눠서 다음 자막으로 보낸다).
//   48px에서도 넘는 줄은 허용폭(maxWidth) 안에서 낱말 단위로 줄을 바꾼다 — 안전선을 뚫고 나가지 않는다.
// 때: 컷이 시작되면 인물 표정이 0.3초(표정먼저) 먼저 숨 쉬고 자막이 뜬다. 0초 훅 같은 예외는 표정먼저: 0. 뜨는 때가 늦어지는 만큼 to를 늦춘다.
// 나라 판본(베트남어 · 네팔어 · 우즈베크어 · 스페인어 · 포르투갈어 …): 글꼴 · 줄높이에 판본 글의 font · lineH를 넘긴다. 크기 맞춤은 그 글꼴의 첫 이름으로 잰다.
// 움직임은 짧게 나타나기(옅음 → 짙음) 하나뿐이다 — 튀거나 미끄러지지 않는다(큰 움직임 금지).
import React from 'react';
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { measureText } from '@remotion/layout-utils';
import { KO } from '../lib/fonts';

const WHITE = '#FFFFFF';
const KEY = '#FFE66D'; // 강조 낱말 연노랑
const SHADOW = '0 2px 6px rgba(0,0,0,0.67), 0 4px 16px rgba(0,0,0,0.45)';
const FPS = 30;
const fr = (s: number) => Math.round(s * FPS);
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const 기준폭 = 1080;
const 자리높이 = 0.64; // 가운데 높이(1228px / 1920)
const 왼 = 65;
const 오른 = 920;
const 글폭 = 840; // 안전선 안쪽에서 글이 쓰는 폭
const 표정먼저기본 = 0.3;

export type 코믹자막말 = {
  at: number; // 컷 시작 초
  to: number; // 끝 초
  줄: string[]; // 자막 줄(두 줄까지)
  강조?: string[]; // 연노랑으로 칠할 낱말(줄 안에 그대로 있는 글)
  표정먼저?: number; // 컷 시작 뒤 자막이 뜨기 전까지 초(안 적으면 0.3 — 0초 훅은 0)
  크기?: number; // 글자 크기(안 적으면 68 — 가로 판은 48을 적는다)
  최소?: number; // 줄일 때 가장 작은 크기(안 적으면 48까지 줄인 뒤 두 줄이 넘으면 28까지. 적으면 그 크기가 절대 하한 — 넘치는 줄은 두 줄에서 자른다)
  글꼴?: string; // 나라 판본 글꼴 줄(안 적으면 SUIT)
  줄높이?: number; // 줄 높이(안 적으면 1.28)
  굵기?: number; // 글자 굵기(안 적으면 500 — SUIT Medium)
};

// 글자 폭은 첫 글꼴 이름으로 잰다(var() · 여러 이름 줄은 measureText가 못 읽는다)
const 첫글꼴 = (f?: string) => (f ? f.replace(/var\([^,]*,\s*/, '').split(',')[0].replace(/['")]/g, '').trim() : 'SUIT') || 'SUIT';

/** 줄이 폭을 넘으면 줄인다 — 긴 외국어 두 줄도 840px 안에 든다(최소 크기 아래로는 줄이지 않는다) */
const 맞춘크기 = (줄: string[], 크기: number, 최소: number, 글꼴: string, 굵기: number, 폭: number) => {
  const 넓이 = Math.max(0, ...줄.map((t) => measureText({ text: t, fontFamily: 첫글꼴(글꼴), fontWeight: String(굵기), fontSize: 크기 }).width));
  // 12-04 r3 GPT P2 #6 · Claude P2: 요청 크기보다 커지지 않는다(최소 48이 요청 40보다 커도 40)
  return Math.min(크기, 넓이 > 폭 ? Math.max(최소, Math.floor((크기 * 폭) / 넓이)) : 크기);
};

// 12-04 r2(GPT 신규 P2): 두 줄 자막이 최소 크기(48px)에서도 줄마다 접혀 넷째 줄까지 그려지지 않게, 접힌 줄을 모두 더해 두 줄 이하가 될 때까지
// 28px까지 더 줄인다. 그래도 넘치면 아래 줄 자르기(WebkitLineClamp)로 화면에 보이는 줄을 모두 두 줄에 묶는다
const 비상최소 = 28;
// 12-04 r4 Claude P2 · GPT P2: 접힌 줄 수는 전체 폭 ÷ 줄폭이 아니라 말풍선.tsx와 같은 공백 단위 탐욕적 줄바꿈으로 센다 — 낱말이 줄 끝에 남긴
// 빈자리를 못 세면 실제 세 줄로 접히는 한 줄 자막을 두 줄로 보고 덜 줄여, 아래 줄 자르기에 끝 낱말이 잘렸다. 한 낱말이 줄폭보다 길면
// break-word처럼 한 줄에 드는 글자 수마다 자른다. 잴 때 1.04배 여유
export const 래핑줄수 = (text: string, 크기: number, 폭: number, 글꼴 = 'SUIT', 굵기 = 500) => {
  const 잼 = (t: string) => measureText({ text: t, fontFamily: 첫글꼴(글꼴), fontWeight: String(굵기), fontSize: 크기 }).width * 1.04;
  let 줄 = 1;
  let 지금 = '';
  for (const 낱말 of String(text).split(/ +/).filter((x) => x !== '')) {
    const 이어 = 지금 ? `${지금} ${낱말}` : 낱말;
    if (잼(이어) <= 폭) { 지금 = 이어; continue; }
    if (지금) 줄 += 1;
    const 글자 = Array.from(낱말);
    const 줄당 = Math.max(1, Math.floor(폭 / Math.max(1e-6, ...글자.map((c) => 잼(c)))));
    const 조각 = 잼(낱말) <= 폭 ? 1 : Math.ceil(글자.length / 줄당);
    줄 += 조각 - 1;
    지금 = 조각 > 1 ? 글자.slice((조각 - 1) * 줄당).join('') : 낱말;
  }
  return 줄;
};
const 접힌줄수 = (줄: string[], 크기: number, 글꼴: string, 굵기: number, 폭: number) =>
  줄.reduce((n, t) => n + 래핑줄수(t, 크기, 폭, 글꼴, 굵기), 0);
// 하한 — 12-04 r3 GPT P2 #6 · Claude P2: 호출자가 「최소」를 적었으면 그 크기(요청 크기보다 크면 요청 크기) 아래로 내려가지 않는다.
// 적지 않았을 때만 비상최소(28px)까지 줄인다. 하한에서도 넘치는 줄은 아래 줄 자르기(WebkitLineClamp)가 두 줄에 묶는다
const 두줄크기 = (줄: string[], 크기: number, 글꼴: string, 굵기: number, 폭: number, 하한 = 비상최소) => {
  let s = 크기;
  while (s > 하한 && 접힌줄수(줄, s, 글꼴, 굵기, 폭) > 2) s -= 1;
  return s;
};

/** 한 줄을 강조 낱말과 나머지로 가른다(먼저 나온 낱말부터, 겹치면 긴 낱말) */
const 조각들 = (줄: string, 강조: string[]): { 글: string; 강조: boolean }[] => {
  const 낱말 = [...new Set(강조.filter(Boolean))].sort((a, b) => b.length - a.length);
  const out: { 글: string; 강조: boolean }[] = [];
  let 남은 = 줄;
  while (남은) {
    let 자리 = -1;
    let 고른 = '';
    for (const k of 낱말) {
      const i = 남은.indexOf(k);
      if (i >= 0 && (자리 < 0 || i < 자리)) { 자리 = i; 고른 = k; }
    }
    if (자리 < 0) { out.push({ 글: 남은, 강조: false }); break; }
    if (자리 > 0) out.push({ 글: 남은.slice(0, 자리), 강조: false });
    out.push({ 글: 고른, 강조: true });
    남은 = 남은.slice(자리 + 고른.length);
  }
  return out;
};

export const 코믹자막: React.FC<{ w: 코믹자막말 }> = ({ w }) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const 뜸 = w.at + Math.max(0, w.표정먼저 ?? 표정먼저기본);
  if (f < fr(뜸) || f >= fr(w.to)) return null;
  const 줄 = w.줄.filter((t) => t && t.trim()).slice(0, 2);
  if (!줄.length) return null;
  const 비 = width / 기준폭; // 안전선 띠는 화면 폭 비율로(세로 1080 판에서 1). 글자 크기는 그대로 — 가로 판은 크기: 48을 적는다
  const 굵기 = w.굵기 ?? 500;
  const 글꼴 = w.글꼴 ?? KO;
  const 허용폭 = 글폭 * 비;
  const 기본크기 = w.크기 ?? 68;
  const 하한 = w.최소 === undefined ? 비상최소 : Math.min(기본크기, w.최소);
  const 크기 = 두줄크기(줄, 맞춘크기(줄, 기본크기, Math.max(하한, Math.min(기본크기, w.최소 ?? 48)), 글꼴, 굵기, 허용폭), 글꼴, 굵기, 허용폭, 하한);
  const 나타남 = interpolate(f, [fr(뜸), fr(뜸) + 4], [0, 1], clamp);
  const y = Math.round(height * 자리높이); // 세로 1920 판에서 1228px — 컷마다 같은 자리
  return (
    <div
      style={{
        position: 'absolute',
        left: 왼 * 비,
        width: (오른 - 왼) * 비,
        top: y,
        transform: 'translateY(-50%)',
        textAlign: 'center',
        background: 'transparent',
        opacity: 나타남,
        pointerEvents: 'none',
      }}
    >
      {줄.map((t, i) => (
        <div
          key={i}
          data-synk-line=""
          // 최소 크기(48px)에서도 허용폭을 넘는 긴 외국어 줄은 안전선 안에서 줄을 바꾼다(12-03 교차 검수 GA16). 화면에 보이는 줄은 모두 두 줄까지 —
          // 한 줄 자막은 두 줄까지 접고, 두 줄 자막은 줄마다 한 줄로 자른다(12-04 r2)
          style={{ fontFamily: 글꼴, fontWeight: 굵기, fontSize: 크기, lineHeight: w.줄높이 ?? 1.28, color: WHITE, textShadow: SHADOW, whiteSpace: 'pre-wrap', wordBreak: 'keep-all', overflowWrap: 'break-word', maxWidth: 허용폭, margin: '0 auto', letterSpacing: -0.3, display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 줄.length === 1 ? 2 : 1, overflow: 'hidden' }}
        >
          {조각들(t, w.강조 ?? []).map((c, k) => (
            <span key={k} style={c.강조 ? { color: KEY } : undefined}>{c.글}</span>
          ))}
        </div>
      ))}
    </div>
  );
};
