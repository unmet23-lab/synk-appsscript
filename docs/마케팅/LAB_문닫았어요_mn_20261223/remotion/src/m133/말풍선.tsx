// 12-22 됐어요(M115): 물은 셀프(M112) 말풍선을 그대로 가져왔다.
// 12-16 잠시만요 · 아아주세요: 꿀잠(M103) 말풍선을 그대로 가져와 세로 안전선(위 269 · 아래 1428px) 묶기만 더했다.
// M104 「편찮으세요」(12-06)가 M73 「택시」 말풍선을 가져와 둘을 더했다 — 한글 줄 조각(koParts: 맞는 말 초록 #0A9A66 · 틀린 말 빨강 #D92D20 줄 그음, 제작 절차 「맞는 말과 틀린 말」)과
//   누구에게 하는 말인지 적는 알약(pill: ok 초록 · ng 빨강 · lv 짙은 갈색 — 교훈 L11). M97 「드릴게요」 말풍선의 두 칸과 같은 꼴이다.
// M67 「계산할때」(12-05)가 M100 「하얘졌어」 말풍선.tsx를 그대로 가져왔다. M100(12-04): 본보기_말풍선_20261126/말풍선.tsx를 복사해 셋만 더했다 — key(배우는 말 칸 표식 · 플로우영상 점검이 at · to를 잰다),
//   꼬리위(아주 가까운 칸에서 몽글이 위를 다 채워 말풍선을 몸 아래쪽에 두고 꼬리를 위로 — 얼굴은 비킨다), 읽크기(읽기 줄 — 교훈 L09 47px 넘게).
//   뜻이 빈 칸(말이 안 나오는 빈 말풍선 「……」)은 뜻 줄을 그리지 않는다.
// LAB 말 글씨 본보기 — 온전한 말풍선. 유호님 11-26 「아까처럼 말풍선이 조각나서 꺠져보이지만않으면 돼」 → 「서비스」 화면을 보시고 「이런 식으로 안짤리고 잘 나오는거는 이렇게 써줘도 좋을것같아」. 절차는 제작 절차 lab-lettering.
// 몸과 꼬리를 한 획의 SVG 길로 그린다 — 꼬리가 몸에서 떨어지거나 글자 뒤에 묻히지 않는다. 안전선(가로 65~920px) 밖으로 나가면 안쪽으로 밀고, 꼬리는 말한 사람 쪽(꼬리x)에 남는다.
// 12-03 교차 검수(CA7 · GA15): 안전선은 화면 방향에 맞춘다 — 세로는 폭/1080 비율로 65~920px, 가로는 SMPTE 90%(폭의 5%~95%). 한글 줄도 글자리를 넘으면
//   최소 42px까지 줄이고, 몸 폭 W는 끝내 안전선 폭을 넘지 않는다(그래도 넘치는 줄은 몸 안에서 줄을 바꾼다).
// 12-03: 컷이 시작되면 인물 표정이 0.3초(표정먼저) 먼저 숨 쉰 뒤 말풍선이 뜬다(0초 훅은 표정먼저: 0). 말풍선 폭은 최대폭(820) 안 — 긴 외국어 뜻 줄은 최소 34px까지
//   저절로 줄고, 오른쪽 앱 단추 자리(x 920 넘게)를 덮지 않는다. 몸이 안전선 폭(855px)보다 넓으면 안전선 가운데에 놓는다.
import React from 'react';
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { measureText } from '@remotion/layout-utils';
import { EN, KO } from '../lib/fonts';

const INK = '#2B1B12';
const SUB = '#4A3A30'; // 읽기 · 뜻 둘째 줄 — M100 이해 시험 v1 셋이 흐린 읽기 줄을 못 읽어 한 단계 진하게(본보기 #6B5647)
const PAPER = '#FFF8EC';
const MEAN = '#2F4BA0';
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const FPS = 30;
const fr = (s: number) => Math.round(s * FPS);

export const OK = '#0A9A66';
export const NG = '#D92D20';
export type 조각 = { t: string; c?: 'ok' | 'ng' };
const 색 = (c?: 'ok' | 'ng' | 'lv' | 'cream') => (c === 'ok' ? OK : c === 'ng' ? NG : c === 'lv' ? '#5C3D2A' : c === 'cream' ? '#EFE1C6' : INK);
export type 말풍선말 = {
  key?: string; // 배우는 말(영상칸/계획.json _배우는말의 「말」) — 플로우영상 점검이 이 칸의 at · to를 잰다
  생각?: boolean; // 생각 구름(꼬리 대신 작은 동그라미 셋 — 2칸 몽글 속마음)
  꼬리위?: boolean; // 말풍선을 y 아래에 두고 꼬리를 위(y)로 — 몽글이 위를 다 채운 아주 가까운 칸
  읽크기?: number; // 읽기 줄 크기(안 적으면 56 — 교훈 L09 · 이해 시험 v1)
  at: number; // 시작 초
  to: number; // 끝 초
  ko?: string[]; // 한글 줄(두 줄까지)
  koParts?: 조각[][]; // 한글 줄을 조각으로(색칠) — 있으면 ko 대신
  pill?: { t: string; c: 'ok' | 'ng' | 'lv' | 'cream' }; // 누구에게 하는 말인지 · cream은 크림색 중립 알약
  read?: string; // 읽기(키릴 · 로마자)
  mean: string; // 뜻 — 배우는 말 칸은 한 줄만(제작 절차 lab-learn-pace)
  x: number; // 말풍선 가운데 x
  y: number; // 꼬리 끝 y
  꼬리x: number; // 꼬리 끝 x(말한 사람 쪽)
  크기?: number; // 한글 크기(안 적으면 86)
  뜻크기?: number; // 뜻 크기(안 적으면 한글이 있을 때 52, 없을 때 58). 뜻 둘째 줄부터는 0.8배 · 밤색
  글꼴?: string; // 읽기 · 뜻 글꼴(나라 판본 — 안 적으면 EN)
  줄높이?: number; // 읽기 · 뜻 줄 높이(나라 판본 — 안 적으면 1.18)
  한문장?: boolean; // 뜻 여러 줄이 한 문장일 때(끝 속말) — 둘째 줄도 같은 크기 · 색
  따라?: [number, number][]; // [초, 아래로 내려갈 px] — 말한 이의 몸이 꺼질 때 말풍선이 정수리를 따라 내려간다(안전선 안에서만)
  표정먼저?: number; // 컷 시작(at) 뒤 말풍선이 뜨기 전까지 표정 · 움직임만 보이는 초(안 적으면 0.3 — 0초 훅은 0). 뜨는 때가 늦은 만큼 to도 늦춘다
  최대폭?: number; // 말풍선 몸 최대 폭(안 적으면 820 — 세로 안전선 65~920px 안쪽). 뜻 · 읽기 줄이 넘으면 글자를 줄인다
  알크기?: number; // 알약 글자 크기(안 적으면 54). 알약 폭(좌우 패딩 포함)이 글자리를 넘으면 최소 32px까지 저절로 줄인다
};

const 표정먼저기본 = 0.3;
const 최대폭기본 = 820;
const 뜻최소 = 34;
const 읽최소 = 28;
const 한글최소 = 42;
const 알최소 = 32;
const 알여백 = 56; // 알약 좌우 패딩 26px씩 + 크림 알약 테두리 여유

// 안전선 — 화면 방향에 맞춘다(12-03 교차 검수 CA7). 세로(높이 ≥ 폭)는 1080 폭의 65~920px(오른쪽 앱 단추 자리 앞)을 폭 비율로,
// 가로는 SMPTE 90%(폭의 5%~95%)
export const 안전선 = (width: number, height: number) => {
  if (height >= width) {
    const 비 = width / 1080;
    const 높비 = height / 1920;
    return { 안전왼: Math.round(65 * 비), 안전오른: Math.round(920 * 비), 안전위: Math.round(269 * 높비), 안전아래: Math.round(1428 * 높비), 비 };
  }
  return { 안전왼: Math.round(width * 0.05), 안전오른: Math.round(width * 0.95), 안전위: Math.round(height * 0.05), 안전아래: Math.round(height * 0.95), 비: 1 };
};

// 글자 폭은 첫 글꼴 이름으로 잰다(var() · 여러 이름 줄은 measureText가 못 읽는다)
const 첫글꼴 = (f?: string) => (f ? f.replace(/var\([^,]*,\s*/, '').split(',')[0].replace(/['")]/g, '').trim() : 'Inter Tight');
const 폭 = (t: string, f: string, w: string, s: number) => measureText({ text: t, fontFamily: f, fontWeight: w, fontSize: s }).width;
// 줄이 글자리를 넘으면 줄인다 — 최소 크기까지, 그러나 요청 크기보다 커지지는 않는다(12-04 r3 GPT P2 #4 · Claude P2: 최소가 요청보다 크면 요청을 넘었다)
const 맞춘크기 = (기본: number, 넓이: number, 자리: number, 최소: number) => Math.min(기본, 넓이 > 자리 ? Math.max(최소, Math.floor((기본 * 자리) / 넓이)) : 기본);
// 접힌 줄 수 — 공백 단위 탐욕적 줄바꿈(pre-wrap · keep-all과 같은 방식). 전체 폭 ÷ 줄폭은 낱말이 줄 끝에 남긴 빈자리를 못 세어 라틴 문장의 줄 수를
// 적게 셌다(12-04 r3 GPT P2 #5). 한 낱말이 줄폭보다 길면 break-word로 그 낱말을 줄폭마다 자른다. 잴 때 1.08배 여유는 몸 폭 셈과 같다
export const 래핑줄수 = (text: string, size: number, maxW: number, f = 'SUIT', wt = '800') => {
  const 잼 = (t: string) => 폭(t, f, wt, size) * 1.08;
  let 줄 = 1;
  let 지금 = '';
  for (const 낱말 of String(text).split(/ +/).filter((x) => x !== '')) {
    const 이어 = 지금 ? `${지금} ${낱말}` : 낱말;
    if (잼(이어) <= maxW) { 지금 = 이어; continue; }
    if (지금) 줄 += 1;
    // 12-04 r4 GPT P2: 줄폭을 넘는 낱말은 글자 단위로 잘리니 폭 비(낱말 폭 ÷ 줄폭)가 아니라 한 줄에 실제로 드는 글자 수로 센다
    // (「internationalization」 · 줄폭 60 · 글자 하나 24px이면 두 자씩 열 줄 — 폭 비로는 여덟 줄로 적게 셌다)
    const 글자 = Array.from(낱말);
    const 줄당 = Math.max(1, Math.floor(maxW / Math.max(1e-6, ...글자.map((c) => 잼(c)))));
    const 조각 = 잼(낱말) <= maxW ? 1 : Math.max(1, Math.ceil(글자.length / 줄당));
    줄 += 조각 - 1;
    // 잘린 낱말은 마지막 조각이 그 줄에 남아 다음 낱말이 이어 붙을 수 있다
    지금 = 조각 > 1 ? 글자.slice((조각 - 1) * 줄당).join('') : 낱말;
  }
  return 줄;
};

export const 말풍선: React.FC<{ w: 말풍선말 }> = ({ w }) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const 뜸 = w.at + Math.max(0, w.표정먼저 ?? 표정먼저기본); // 표정이 먼저 숨 쉰 뒤 말풍선이 뜨는 때
  if (f < fr(뜸) || f >= fr(w.to)) return null;
  const ko = w.koParts ? w.koParts.map((l) => l.map((x) => x.t).join('')) : w.ko ?? [];
  const 높 = w.줄높이 ?? 1.18;
  const 글 = 첫글꼴(w.글꼴);
  const 뜻줄 = w.mean ? w.mean.split('\n') : [];
  const { 안전왼, 안전오른, 안전위, 안전아래, 비 } = 안전선(width, height);
  const 오른끝 = 안전오른;
  const 최대 = Math.min(w.최대폭 ?? Math.round(최대폭기본 * 비), 오른끝 - 안전왼);
  const 글자리 = (최대 - 72) / 1.08; // 몸 폭 W = 글폭 × 1.08 + 72가 최대폭 안에 들게
  // 한글 줄도 글자리를 넘으면 줄인다 — 최소 42px(12-03 교차 검수 GA15)
  const 크기본 = w.크기 ?? 86;
  const 한글넓이 = Math.max(0, ...ko.map((t) => 폭(t, 'SUIT', '800', 크기본)));
  const 크 = 맞춘크기(크기본, 한글넓이, 글자리, 한글최소);
  // 뜻 · 읽기 줄(긴 외국어 번역)이 글자리를 넘으면 줄인다 — 뜻 최소 34px, 읽기 최소 28px
  const 뜻기본 = w.뜻크기 ?? (ko.length ? 52 : 58);
  const 뜻크기본 = (i: number, 기준: number) => (i === 0 || w.한문장 ? 기준 : Math.round(기준 * 0.8));
  const 뜻넓이 = Math.max(0, ...뜻줄.map((t, i) => 폭(t, 글, '700', 뜻크기본(i, 뜻기본))));
  const 뜻 = 맞춘크기(뜻기본, 뜻넓이, 글자리, 뜻최소);
  const 읽기본 = w.읽크기 ?? 56; // M100 이해 시험 v1 — 50 → 56
  const 읽넓이 = w.read ? 폭(w.read, 글, '600', 읽기본) : 0;
  const 읽 = 맞춘크기(읽기본, 읽넓이, 글자리, 읽최소);
  const 뜻크 = (i: number) => 뜻크기본(i, 뜻);
  // 알약도 글자리를 넘으면 줄인다 — 패딩은 고정이라 글자 몫(글자리 − 알여백)에 맞춰 최소 32px까지. 좁은 말풍선(최대폭 455)에서 알약이 몸 밖으로 삐져나오지 않게
  const 알기본 = w.알크기 ?? 54; // 이해 시험 v1 sonnet · GPT · haiku 「알약 · 라벨이 작아 못 읽을 뻔」 — 48 → 54
  const 알글넓이 = w.pill ? 폭(w.pill.t, 글, '800', 알기본) : 0;
  const 알 = 알글넓이 + 알여백 > 글자리 ? Math.min(알기본, Math.max(알최소, Math.floor((알기본 * Math.max(1, 글자리 - 알여백)) / 알글넓이))) : 알기본;
  const 글폭 = Math.max(0, ...ko.map((t) => 폭(t, 'SUIT', '800', 크)), ...뜻줄.map((t, i) => 폭(t, 글, '700', 뜻크(i))), w.read ? 폭(w.read, 글, '600', 읽) : 0, w.pill ? 폭(w.pill.t, 글, '800', 알) + 56 : 0);
  // 몸 폭은 최대폭(과 안전선 폭에서 외곽선 · 그림자 여유를 뺀 폭)을 끝내 넘지 않는다 — 최소 크기에서도 넘치는 줄은 몸 안에서 줄을 바꾼다(아래 글 줄 pre-wrap)
  // 12-04 r2 GA15: 접힌 줄 수만큼 몸 높이 H를 키운다 — 최소 크기에서 여러 줄로 접혀도 글이 테두리를 넘지 않는다
  const 외곽 = 8;
  // 몸 폭도 접힘 셈과 같은 1.08배 여유로 잡는다 — 꽉 맞는 한 줄을 두 줄로 세지 않게
  const W = Math.min(Math.ceil(글폭 * 1.08) + 72, 최대, 안전오른 - 안전왼 - 외곽);
  const 최대줄폭 = Math.max(1, W - 72); // 좌우 안쪽 여백 36px씩
  const 접힘 = (t: string, f: string, wt: string, s: number) => 래핑줄수(t, s, 최대줄폭, f, wt);
  const 읽줄 = w.read ? w.read.split('\n') : [];
  const H = Math.ceil(
    (w.pill ? 알 * 1.55 : 0) +
    ko.reduce((s, t) => s + 접힘(t, 'SUIT', '800', 크) * 크 * 1.12, 0) +
      읽줄.reduce((s, t) => s + 접힘(t, 글, '600', 읽) * 읽 * 높, 0) +
      뜻줄.reduce((s, t, i) => s + 접힘(t, 글, '700', 뜻크(i)) * 뜻크(i) * 높, 0) +
      34,
  );
  const 꼬리 = 40;
  // 안전선 안 — 가로 65 ~ min(화면 폭 − 160, 920). 몸이 안전선 폭보다 넓으면(한글 줄이 긴 판) 안전선 가운데에 둔다
  // 12-04 r3 GPT P2 #4 · Claude P2: SVG 외곽선은 몸 경계 밖으로 굵기 절반만큼 나간다 — 그만큼(3px 이상) 안쪽으로 묶어 x 920에 붙여도 외곽선까지 안전선 안
  const 선두께 = 5;
  const 반선 = Math.max(3, 선두께 / 2);
  const left = W > 오른끝 - 안전왼 - 2 * 반선 ? (안전왼 + 오른끝) / 2 - W / 2 : Math.min(Math.max(w.x - W / 2, 안전왼 + 반선), 오른끝 - 반선 - W);
  const 위 = !!w.꼬리위;
  // 꼬리위: 꼬리 끝(y)에서 아래로 꼬리 40px 뒤 몸. 12-16 세로 안전선(269~1428px) — 몸이 길어져 위아래로 넘으면 안쪽으로 민다(안 넘으면 그대로)
  const 원top = 위 ? w.y : w.y - 꼬리 - H;
  const 내림 = w.따라 ? interpolate(f, w.따라.map(([t]) => t * FPS), w.따라.map(([, d]) => d), clamp) : 0;
  const top = Math.max(안전위 + 반선, Math.min(원top + 내림, 안전아래 - 반선 - (H + 꼬리)));
  const R = 38;
  const tx = Math.min(Math.max(w.꼬리x - left, 12), W - 12); // 꼬리 끝
  const tb = Math.min(Math.max(tx, R + 26), W - R - 26); // 꼬리 밑동
  const d = w.생각
    ? 위
      ? `M ${R} ${꼬리} H ${W - R} Q ${W} ${꼬리} ${W} ${꼬리 + R} V ${꼬리 + H - R} Q ${W} ${꼬리 + H} ${W - R} ${꼬리 + H} H ${R} Q 0 ${꼬리 + H} 0 ${꼬리 + H - R} V ${꼬리 + R} Q 0 ${꼬리} ${R} ${꼬리} Z`
      : `M ${R} 0 H ${W - R} Q ${W} 0 ${W} ${R} V ${H - R} Q ${W} ${H} ${W - R} ${H} H ${R} Q 0 ${H} 0 ${H - R} V ${R} Q 0 0 ${R} 0 Z`
    : 위
      ? `M ${R} ${꼬리} H ${tb - 24} L ${tx} 0 L ${tb + 24} ${꼬리} H ${W - R} Q ${W} ${꼬리} ${W} ${꼬리 + R} V ${꼬리 + H - R} Q ${W} ${꼬리 + H} ${W - R} ${꼬리 + H} H ${R} Q 0 ${꼬리 + H} 0 ${꼬리 + H - R} V ${꼬리 + R} Q 0 ${꼬리} ${R} ${꼬리} Z`
      : `M ${R} 0 H ${W - R} Q ${W} 0 ${W} ${R} V ${H - R} Q ${W} ${H} ${W - R} ${H} H ${tb + 24} L ${tx} ${H + 꼬리} L ${tb - 24} ${H} H ${R} Q 0 ${H} 0 ${H - R} V ${R} Q 0 0 ${R} 0 Z`;
  const p = interpolate(f, [fr(뜸), fr(뜸) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });
  return (
    <div style={{ position: 'absolute', left, top, width: W, height: H + 꼬리, opacity: Math.min(1, p * 1.5), transform: `scale(${0.85 + 0.15 * p})`, transformOrigin: `${tx}px ${위 ? 0 : H + 꼬리}px` }}>
      <svg width={W} height={H + 꼬리} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', filter: 'drop-shadow(0 10px 13px rgba(0,0,0,0.3))' }}>
        <path d={d} fill={PAPER} stroke={INK} strokeWidth={선두께} strokeLinejoin="round" strokeDasharray={w.생각 ? '14 8' : undefined} />
        {w.생각 ? (
          <>
            <circle cx={tb} cy={위 ? 꼬리 - 16 : H + 16} r={11} fill={PAPER} stroke={INK} strokeWidth={4} />
            <circle cx={tb + (tx - tb) * 0.45} cy={위 ? 꼬리 - 34 : H + 34} r={7.5} fill={PAPER} stroke={INK} strokeWidth={3.5} />
            <circle cx={tx} cy={위 ? 꼬리 - 48 : H + 48} r={4.5} fill={PAPER} stroke={INK} strokeWidth={3} />
          </>
        ) : null}
      </svg>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 위 ? 꼬리 : 0, height: H, padding: '0 36px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'center' }}>
        {w.pill ? (
          <div style={{ alignSelf: 'center', display: 'inline-block', background: 색(w.pill.c), color: w.pill.c === 'cream' ? '#5A3820' : '#fff', border: w.pill.c === 'cream' ? '3px solid #9E734E' : undefined, fontFamily: w.글꼴 ?? EN, fontWeight: 800, fontSize: 알, lineHeight: 1.2, padding: '2px 26px 4px', borderRadius: 999, marginBottom: 6, whiteSpace: 'nowrap' }}>{w.pill.t}</div>
        ) : null}
        {ko.map((t, i) => (
          <div key={i} style={{ fontFamily: KO, fontWeight: 800, fontSize: 크, color: INK, lineHeight: 1.12, whiteSpace: 'pre-wrap', wordBreak: 'keep-all', overflowWrap: 'break-word' }}>
            {w.koParts
              ? w.koParts[i].map((x, j) => (
                  <span key={j} style={{ color: x.c ? 색(x.c) : undefined, textDecoration: x.c === 'ng' ? 'line-through' : undefined, textDecorationThickness: x.c === 'ng' ? 8 : undefined, textDecorationColor: NG }}>{x.t}</span>
                ))
              : t}
          </div>
        ))}
        {w.read ? <div style={{ fontFamily: w.글꼴 ?? EN, fontWeight: 800, fontSize: 읽, color: '#382117', lineHeight: 높, whiteSpace: 'pre-wrap', wordBreak: 'keep-all', overflowWrap: 'break-word' }}>{w.read}</div> : null}
        {뜻줄.map((t, i) => (
          <div key={i} style={{ fontFamily: w.글꼴 ?? EN, fontWeight: 700, fontSize: 뜻크(i), color: i > 0 && !w.한문장 ? SUB : ko.length ? MEAN : INK, lineHeight: 높, whiteSpace: 'pre-wrap', wordBreak: 'keep-all', overflowWrap: 'break-word' }}>{t}</div>
        ))}
      </div>
    </div>
  );
};
