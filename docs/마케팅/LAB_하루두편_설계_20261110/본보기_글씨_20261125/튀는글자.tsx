// LAB 말 글씨 본보기 — 튀어나와 바로 서는 글자. 유호님 11-25 「B로 가자」 → 11-26 「나 버전이 제일 좋은것같아. 그리고 말풍선 계속 짤리니까 말풍선 아예 빼줘」. 절차는 제작 절차 「말 글씨」다.
// 편에서는 이 파일을 src/film/튀는글자.tsx로 복사해 쓴다. 말풍선(Bubble) 대신 놓는다. 머리 글 · 뜻 카드 · 시간 줄은 그대로다.
// 나라 판본: 바뀌는 것은 한글 층뿐이다. 읽기 · 뜻 줄은 판본 글을 그대로 넣고, 한글 · 읽기 · 뜻 모두 폭에 맞춰 저절로 줄어든다.
// 표정 먼저(12-03): 컷이 시작되면 인물 표정과 움직임이 0.3초(표정먼저) 먼저 숨 쉬고, 그다음 글자가 박자에 맞춰 뜬다. 뜻 줄은 한글보다 0.15초(뜻지연) 늦게.
//   0초 훅처럼 글이 바로 떠야 하는 칸은 표정먼저: 0을 적는다. 글이 뜨는 때가 늦어지는 만큼 화면에 머무는 시간이 줄어드니 to를 그만큼 늦춘다.
// 안전선(12-03): 세로 1080 폭에서 글자 덩어리는 가로 65~920px 안(폭 840px)에 든다 — 오른쪽 앱 단추 자리(x 920 넘게)를 덮지 않는다.
//   교차 검수(CA8 · GA14): 화면 폭 · 높이로 안전선을 잡고(세로는 폭/1080 비율, 가로는 폭의 5%~95%), 실제로 그린 덩어리 폭으로 가운데 x를 안전선 안에 묶는다.
import React from 'react';
import { interpolate, random, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { measureText } from '@remotion/layout-utils';
import { EN, KO } from '../lib/fonts';

const INK = '#2B1B12';
const PAPER = '#FFF8EC';
const KEY = '#FFD84A'; // 배우는 낱말만. 맞는 말 초록 · 틀린 말 빨강과 섞지 않는다
const READ = '#FFE9B8';

// 감정 여덟 — 튀어나오는 모양에만 쓴다. 0.75초부터는 모두 똑바로 선다. 감정이 없으면 「담담」
export type 감정 = '기쁨' | '당황' | '웃음' | '놀람' | '슬픔' | '화남' | '졸림' | '담담';
export type 말 = {
  at: number; // 시작 초
  to: number; // 끝 초(1.2초 넘게 — 제작 절차 「화면 글은 읽을 만큼」 · 배우는 말 칸은 3.5초 넘게)
  ko: string[]; // 한글 줄(두 줄까지)
  key?: string; // 배우는 낱말(있을 때만 노랑)
  read?: string; // 읽기(키릴 · 로마자)
  mean: string; // 뜻 — 배우는 말 칸은 한 줄만(제작 절차 lab-learn-pace)
  x: number; // 글자 덩어리 가운데 x
  y: number; // 글자 덩어리 아래 y
  감정: 감정;
  크기?: number; // 한글 크기(안 적으면 130, 두 줄 118)
  폭?: number; // 한글 · 읽기 · 뜻 최대 폭(안 적으면 840 — 안전선 65~920px. 더 크게 적어도 840을 넘지 않는다)
  그림?: '눈송이'; // 배우는 낱말 위에 얹는 뜻 그림(안 적으면 없음)
  표정먼저?: number; // 컷 시작(at) 뒤 글자가 뜨기 전까지 표정 · 움직임만 보이는 초(안 적으면 0.3 — 0초 훅은 0)
  뜻지연?: number; // 한글이 뜬 뒤 읽기 · 뜻 줄이 뜨기까지 초(안 적으면 0.15)
};

const FPS = 30;
const fr = (s: number) => Math.round(s * FPS);
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const 안전폭 = 840; // 세로 안전선 65~920px 안쪽 폭(오른쪽 앱 단추 자리를 뺀다)
const 표정먼저기본 = 0.3;
const 뜻지연기본 = 0.15;

// 글자 폭은 첫 글꼴 이름으로 잰다(var() · 여러 이름 줄은 measureText가 못 읽는다)
const 첫글꼴 = (f: string) => f.replace(/var\([^,]*,\s*/, '').split(',')[0].replace(/['")]/g, '').trim() || 'SUIT';

/** 줄들 가운데 가장 넓은 줄의 폭(테두리 두께 포함) */
const 줄넓이 = (줄: string[], 크기: number, 글꼴 = 'SUIT', 굵기 = '900', 테두리 = 0.14) =>
  Math.max(0, ...줄.map((t) => measureText({ text: t, fontFamily: 첫글꼴(글꼴), fontWeight: 굵기, fontSize: 크기 }).width + 크기 * 테두리));

/** 줄이 폭을 넘으면 줄인다 — 판본에서 긴 문장이 와도 화면을 넘지 않는다(테두리 두께만큼 폭을 덜 쓴다).
 *  12-04 r3: 요청 크기보다 커지지 않는다(최소가 요청보다 커도 요청 크기를 넘지 않는다) */
const 맞춘크기 = (줄: string[], 크기: number, 폭: number, 글꼴 = 'SUIT', 굵기 = '900', 최소 = 60, 테두리 = 0.14) => {
  const 넓이 = 줄넓이(줄, 크기, 글꼴, 굵기, 테두리);
  return Math.min(크기, 넓이 > 폭 ? Math.max(최소, Math.floor((크기 * 폭) / 넓이)) : 크기);
};

// 한글 줄 — 두 줄 이상이면 마지막 줄을 그릴 때처럼 1.15배로 잰다(12-04 r2 CA8 · GA14: 재는 크기와 그리는 크기가 달라 마지막 줄이 안전선을 넘었다)
// 12-04 r4 Claude P1-1: 「당황」은 글자마다 오른쪽 여백(크기 × 0.05)이 붙는다 — 줄 폭에 더해 재야 0.6초 동안 끝 글자가 다음 줄로 접혔다 풀리지 않는다
const 한글넓이 = (줄: string[], 크기: number, 당황 = false) =>
  Math.max(0, ...줄.map((ln, li) => {
    const s = li === 줄.length - 1 && 줄.length > 1 ? Math.round(크기 * 1.15) : 크기;
    return 줄넓이([ln], s) + (당황 ? Array.from(ln).length * s * 0.05 : 0);
  }));
const 한글맞춘크기 = (줄: string[], 크기: number, 폭: number, 최소 = 60, 당황 = false) => {
  const 넓이 = 한글넓이(줄, 크기, 당황);
  return Math.min(크기, 넓이 > 폭 ? Math.max(최소, Math.floor((크기 * 폭) / 넓이)) : 크기);
};

// 안전선 — 화면 방향에 맞춘다(12-03 교차 검수 CA8). 세로(높이 ≥ 폭)는 1080 폭의 65~920px을 폭 비율로, 가로는 SMPTE 90%(폭의 5%~95%)
export const 안전선 = (width: number, height: number) => {
  if (height >= width) {
    const 비 = width / 1080;
    return { 안전왼: Math.round(65 * 비), 안전오른: Math.round(920 * 비) };
  }
  return { 안전왼: Math.round(width * 0.05), 안전오른: Math.round(width * 0.95) };
};

// 뜻 그림 — 배우는 낱말의 뜻을 낱말에 붙여 보인다(유호님 11-26 「손 시려 할때 "시려"에 눈송이같은 아이콘」). 글자와 같은 먹 테두리
const 눈송이: React.FC<{ size: number }> = ({ size }) => {
  const 가지 = 'M50 50 L50 8 M50 23 L37 12 M50 23 L63 12 M50 36 L41 28 M50 36 L59 28';
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" style={{ overflow: 'visible', display: 'block' }}>
      {[INK, '#CFEBFF'].map((c, k) => (
        <g key={k} stroke={c} strokeWidth={k === 0 ? 20 : 9} strokeLinecap="round" fill="none">
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <path key={a} d={가지} transform={`rotate(${a} 50 50)`} />
          ))}
        </g>
      ))}
    </svg>
  );
};

const 글자하나: React.FC<{ ch: string; i: number; n: number; 줄: number; w: 말; size: number; fill: string; 그림?: 말['그림'] }> = ({ ch, i, n, 줄, w, size, fill, 그림 }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const 뜸 = w.at + Math.max(0, w.표정먼저 ?? 표정먼저기본); // 표정이 먼저 숨 쉰 뒤 글자가 뜨는 때
  const t0 = fr(뜸) + 줄 * 5 + i * 2;
  const sp = spring({ frame: f - t0, fps, config: { damping: w.감정 === '놀람' ? 8 : 11, mass: 0.5, stiffness: 190 } });
  const t = (f - fr(뜸)) / FPS;
  const m = n > 1 ? i / (n - 1) : 0.5;
  const 그림커짐 = 그림 ? spring({ frame: f - fr(뜸) - 12, fps, config: { damping: 9, mass: 0.5, stiffness: 160 } }) : 0;
  let y = 0;
  let rot = 0;
  let sc = sp;
  let gap = 0;
  if (w.감정 === '기쁨') {
    y = -Math.sin(m * Math.PI) * 26;
    rot = (m - 0.5) * 16;
  } else if (w.감정 === '당황') {
    y = i * 7 + (random(`${i}-${Math.floor(f / 3)}`) - 0.5) * 5;
    rot = -4;
    sc = sp * (1 - i * 0.045);
    gap = size * 0.05;
  } else if (w.감정 === '웃음') {
    y = Math.sin(t * 9 - i * 0.9) * 13 * Math.exp(-t * 0.6);
    rot = Math.sin(t * 9 - i * 0.9) * 3;
  } else if (w.감정 === '놀람') {
    rot = (m - 0.5) * 22 + (random(`r${i}`) - 0.5) * 8;
    y = -Math.abs(m - 0.5) * 24;
    sc = sp * (1.12 - 0.12 * Math.min(1, t / 0.35));
  } else if (w.감정 === '슬픔') {
    y = i * 5;
    rot = -2;
    sc = sp * (1 - i * 0.03);
  } else if (w.감정 === '화남') {
    y = (random(`${i}-${Math.floor(f / 2)}`) - 0.5) * 5;
    rot = (random(`a${i}`) - 0.5) * 8;
  } else if (w.감정 === '졸림') {
    y = Math.sin(t * 2 - i * 0.5) * 6 + i * 3;
    rot = -3;
  }
  // 바로 선다 — 초보가 한글 모양을 그대로 읽게 감정 모양은 0.3~0.75초에 사라진다
  const 남음 = interpolate(t, [0.3, 0.75], [1, 0], clamp);
  y *= 남음;
  rot *= 남음;
  gap *= 남음;
  sc = sp * (1 + (sc / Math.max(sp, 0.001) - 1) * 남음);
  return (
    <span style={{ display: 'inline-block', fontFamily: KO, fontWeight: 900, fontSize: size, lineHeight: 1.05, color: fill, marginRight: gap, transform: `translateY(${y}px) rotate(${rot}deg) scale(${sc})`, transformOrigin: '50% 80%', WebkitTextStroke: `${size * 0.14}px ${INK}`, paintOrder: 'stroke fill', whiteSpace: 'pre', position: 'relative' }}>
      {ch}
      {그림 === '눈송이' ? (
        <span style={{ position: 'absolute', left: '56%', top: '-52%', transform: `scale(${그림커짐}) rotate(${10 + 5 * Math.sin(t * 2.4)}deg)`, transformOrigin: '50% 50%' }}>
          <눈송이 size={size * 0.86} />
        </span>
      ) : null}
    </span>
  );
};

export const 튀는글자: React.FC<{ w: 말 }> = ({ w }) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const 뜸 = w.at + Math.max(0, w.표정먼저 ?? 표정먼저기본);
  if (f < fr(뜸) || f >= fr(w.to)) return null;
  const { 안전왼, 안전오른 } = 안전선(width, height);
  const 판안전폭 = Math.min(안전폭, 안전오른 - 안전왼);
  const 기본 = w.크기 ?? (w.ko.length > 1 ? 118 : 130);
  const 기본폭 = Math.min(w.폭 ?? 판안전폭, 판안전폭);
  const 당황 = w.감정 === '당황';
  const size = 한글맞춘크기(w.ko, 기본, 기본폭, 60, 당황);
  // 읽기 · 뜻 줄(긴 외국어 번역)도 폭을 넘으면 줄인다 — 뜻 54 → 최소 34, 읽기 44 → 최소 30
  const 뜻줄 = w.mean.split(/\r?\n/);
  const 읽기줄 = w.read ? w.read.split(/\r?\n/) : [];
  const 뜻크기 = 맞춘크기(뜻줄, 54, 기본폭, EN, '800', 34, 0.4);
  const 읽기크기 = w.read ? 맞춘크기(읽기줄, 44, 기본폭, EN, '700', 30, 0.4) : 44;
  // 실제로 그리는 덩어리 폭(한글 · 읽기 · 뜻 가운데 가장 넓은 줄 — 두 줄 판의 마지막 한글 줄은 1.15배)으로 가운데를 안전선 안에 묶는다
  // (12-03 교차 검수 GA14 — x 540에 800px 뜻 줄이 와도 오른쪽 끝이 920px을 넘지 않는다)
  // 읽기 · 뜻 줄은 최소 크기(34 · 30px)에서도 넘으면 가로안전폭 안에서 접히니(pre-wrap) 그 폭을 넘지 않는다
  const 가로안전폭 = 기본폭;
  // 12-04 r3: 한글 줄도 최소 크기(60px)에서 넘으면 가로안전폭 안에서 접히니 그 폭을 넘지 않는다
  const 한글폭 = Math.min(가로안전폭, 한글넓이(w.ko, size, 당황));
  const 실제폭 = Math.max(한글폭, Math.min(가로안전폭, 줄넓이(뜻줄, 뜻크기, EN, '800', 0.4)), w.read ? Math.min(가로안전폭, 줄넓이(읽기줄, 읽기크기, EN, '700', 0.4)) : 0);
  const 접는줄 = { maxWidth: 가로안전폭, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginLeft: 'auto', marginRight: 'auto' } as const;
  // 12-04 r4 GPT P2: 눈송이는 배우는 낱말 끝 글자 오른쪽으로 뻗는다 — 그 여유 폭(크기 × 0.7)까지 오른쪽 안전선 안에 묶는다(x 920에서도 눈송이가 넘지 않게)
  const 그림여유 = w.그림 === '눈송이' && w.key ? Math.round(size * 0.7) : 0;
  const 왼반 = 실제폭 / 2;
  const 오른반 = Math.max(실제폭 / 2, 한글폭 / 2 + 그림여유);
  const cx = 왼반 + 오른반 >= 안전오른 - 안전왼 ? (안전왼 + 왼반 + 안전오른 - 오른반) / 2 : Math.min(Math.max(w.x, 안전왼 + 왼반), 안전오른 - 오른반);
  const 뜻뜸 = fr(뜸 + Math.max(0, w.뜻지연 ?? 뜻지연기본));
  const 나타남 = interpolate(f, [뜻뜸, 뜻뜸 + 6], [0, 1], clamp);
  return (
      // 12-04 r3 Claude P1 #1: 덩어리 폭을 글 폭(max-content)으로 — 절대 위치 div는 기본으로 「1080 − cx」까지만 넓어져, 자식의 maxWidth(가로안전폭)가
      // 840px이 아니라 남은 화면 폭 기준으로 접혔다
      <div style={{ position: 'absolute', left: cx, top: w.y, width: 'max-content', transform: 'translate(-50%, -100%)', textAlign: 'center', filter: 'drop-shadow(0 8px 10px rgba(0,0,0,0.35))' }}>
        {w.ko.map((ln, li) => {
          const 마지막 = li === w.ko.length - 1 && w.ko.length > 1;
          return (
            // 한글 줄도 최소 크기에서 넘치면 가로안전폭 안에서 접는다(12-04 r3 GPT P2 #3 · Claude P2)
            <div key={li} data-synk-line="" style={{ ...접는줄, marginBottom: -4 }}>
              {Array.from(ln).map((ch, i) => {
                const 안 = w.key && ln.includes(w.key) && i >= ln.indexOf(w.key) && i < ln.indexOf(w.key) + w.key.length;
                return <글자하나 key={i} ch={ch} i={i} n={Array.from(ln).length} 줄={li} w={w} size={마지막 ? Math.round(size * 1.15) : size} fill={안 ? KEY : PAPER} 그림={안 && w.key && i === ln.indexOf(w.key) + w.key.length - 1 ? w.그림 : undefined} />;
              })}
            </div>
          );
        })}
        <div style={{ opacity: 나타남, marginTop: 14 }}>
          {w.read ? <div style={{ fontFamily: EN, fontWeight: 700, fontSize: 읽기크기, color: READ, WebkitTextStroke: `${Math.round(읽기크기 * 0.2)}px ${INK}`, paintOrder: 'stroke fill', ...접는줄, marginBottom: 2 }}>{w.read}</div> : null}
          <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 뜻크기, color: '#fff', WebkitTextStroke: `${Math.round(뜻크기 * 0.2)}px ${INK}`, paintOrder: 'stroke fill', ...접는줄, letterSpacing: -0.5 }}>{w.mean}</div>
        </div>
      </div>
  );
};
