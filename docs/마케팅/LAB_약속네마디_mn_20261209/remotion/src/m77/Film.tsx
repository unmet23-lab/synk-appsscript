// LAB 몽골 M77 「약속 네 마디」 — M80 Film.tsx의 칸 · 정지 그림 판 · 소리 층을 그대로 가져와 머리 글을 남색 펠트 여행 꼬리표
// (금빛 바늘땀 + 왼쪽 놋쇠 고리 구멍 + 흰 글씨)로 바꾸고, 장소 알약 자리에 같은 남색 바늘땀 띠(쓰임 · 문법 한 줄)를 두었다.
// 말풍선은 본보기 「온전한 말풍선」(안전선 65 · 920). 자막에 노란 낱말 따라 칠하기는 넣지 않는다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { measureText } from '@remotion/layout-utils';
import { EN, KO } from '../lib/fonts';
import { COVER, CUTS, Cut, FILM, FPS, fr, HEAD, SAYS, SCENE_FROM, SCENE_TO, SFX, TOPLINES, VO } from './data';
import { 말풍선, 래핑줄수 } from './말풍선';

export { FPS };
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const PAPER = '#FFFFFF';
const CREAM = '#FFF3C4';
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });

// 아직 받지 못한 샷(Flow가 막힌 날)은 그 샷의 시작 그림으로 칸을 메운다 — public/still(git 밖)
const 받은샷 = new Set(getStaticFiles().map((f) => f.name));

const Shot: React.FC<{ c: Cut }> = ({ c }) =>
  받은샷.has(`vid/${c.vid}`) ? (
    <OffthreadVideo src={staticFile(`vid/${c.vid}`)} muted startFrom={fr(c.from ?? 0)} playbackRate={c.rate ?? 1} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  ) : (
    <Img src={staticFile(`still/${c.still ?? c.vid.replace('.mp4', '')}.jpg`)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  );

const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const t = useCurrentFrame() / FPS;
  const z = (c.zoom ?? 1) * interpolate(t, [0, c.len], c.pull ? [1.14, 0.98] : [1, 1.1], { ...clamp, easing: Easing.inOut(Easing.quad) });
  return (
    <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: `${c.ox ?? 50}% ${c.oy ?? 50}%` }}>
      <Shot c={c} />
    </AbsoluteFill>
  );
};

const Cuts: React.FC<{ from?: number; to?: number }> = ({ from = 0, to = FILM }) => (
  <>
    {CUTS.filter((c) => c.at < to && c.at + c.len > from).map((c, i) => (
      <Sequence key={i} from={fr(c.at - from)} durationInFrames={fr(c.len)} layout="none">
        <CutLayer c={c} />
      </Sequence>
    ))}
  </>
);

// 남색 펠트 여행 꼬리표 — 왼쪽 두 모서리를 비스듬히 깎은 꼬리표 꼴 + 안쪽 금빛 바늘땀 + 왼쪽 놋쇠 고리 구멍. 왼쪽 68 · 폭 840(안전선 65~920)
const NAVY = '#162642';
const NAVY_EDGE = '#0B1426';
const STITCH = '#EAB308';
const STITCH_HI = '#FDE68A';
const TAG_W = 840;
const TAG_TEXT_LEFT = 104; // 고리 구멍 오른쪽부터 글자리
const TAG_TEXT_RIGHT = 40;

const tagPath = (w: number, h: number, inset: number) => {
  const c = Math.min(48, h * 0.34) - inset * 0.4;
  const r = Math.max(6, 22 - inset);
  const L = inset;
  const T = inset;
  const R = w - inset;
  const B = h - inset;
  return `M ${L + c} ${T} H ${R - r} Q ${R} ${T} ${R} ${T + r} V ${B - r} Q ${R} ${B} ${R - r} ${B} H ${L + c} L ${L} ${B - c} V ${T + c} Z`;
};

const Tag: React.FC<{ w?: number; h: number; children: React.ReactNode }> = ({ w = TAG_W, h, children }) => (
  <div style={{ position: 'relative', width: w, height: h }}>
    <svg width={w} height={h} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', filter: 'drop-shadow(0 12px 18px rgba(0,0,0,0.38))' }}>
      <defs>
        <radialGradient id="m77-felt" cx="30%" cy="20%" r="90%">
          <stop offset="0%" stopColor="#22365A" />
          <stop offset="60%" stopColor={NAVY} />
          <stop offset="100%" stopColor="#101C33" />
        </radialGradient>
        <radialGradient id="m77-brass" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor={STITCH_HI} />
          <stop offset="55%" stopColor={STITCH} />
          <stop offset="100%" stopColor="#8A5A06" />
        </radialGradient>
      </defs>
      <path d={tagPath(w, h, 0)} fill="url(#m77-felt)" stroke={NAVY_EDGE} strokeWidth={4} strokeLinejoin="round" />
      <path d={tagPath(w, h, 7)} fill="none" stroke={STITCH_HI} strokeOpacity={0.35} strokeWidth={1.5} strokeLinejoin="round" />
      <path d={tagPath(w, h, 13)} fill="none" stroke={STITCH} strokeWidth={3} strokeDasharray="13 8" strokeLinecap="round" strokeLinejoin="round" />
      {/* 놋쇠 고리 구멍 */}
      <circle cx={54} cy={h / 2} r={23} fill="url(#m77-brass)" stroke="#6B4504" strokeWidth={2.5} />
      <circle cx={54} cy={h / 2} r={11} fill={NAVY_EDGE} />
      <circle cx={47} cy={h / 2 - 9} r={4} fill="#FFFBEB" fillOpacity={0.75} />
    </svg>
    <div style={{ position: 'absolute', left: TAG_TEXT_LEFT, right: TAG_TEXT_RIGHT, top: 0, bottom: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
      {children}
    </div>
  </div>
);

// 글이 글자리를 넘으면 줄인다(최소까지) — 글자 폭은 첫 글꼴 이름으로 잰다(var()는 measureText가 못 읽는다)
const 맞춤 = (lines: string[], family: string, weight: string, 기본: number, 자리: number, 최소: number) => {
  const 넓 = Math.max(0, ...lines.map((t) => measureText({ text: t, fontFamily: family, fontWeight: weight, fontSize: 기본 }).width * 1.04));
  return 넓 > 자리 ? Math.max(최소, Math.floor((기본 * 자리) / 넓)) : 기본;
};
const TAG_TEXT_W = TAG_W - TAG_TEXT_LEFT - TAG_TEXT_RIGHT;

const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  // 꼬리표가 고리에 매달린 듯 처음 0.6초 동안 살짝 흔들리다 멈춘다
  const t = frame / FPS;
  const sway = t < 0.6 ? 2.2 * Math.sin((Math.PI * 2 * t) / 0.3) * (1 - t / 0.6) : 0;
  const size = 맞춤(HEAD.lines, 'Inter Tight', '800', 46, TAG_TEXT_W, 36);
  return (
    <div style={{ position: 'absolute', left: 68, top: HEAD.top, opacity: Math.min(1, p * 1.5) * o, transform: `translateY(${(1 - p) * -30}px) rotate(${sway}deg)`, transformOrigin: '54px 50%' }}>
      <Tag h={136}>
        {HEAD.lines.map((line, i) => (
          <div key={i} style={{ fontFamily: EN, fontWeight: 800, fontSize: size, color: PAPER, lineHeight: 1.16, whiteSpace: 'nowrap', textShadow: '0 3px 0 rgba(0,0,0,0.3)' }}>{line}</div>
        ))}
      </Tag>
    </div>
  );
};

// 위 띠 — 남색 바탕 + 금빛 바늘땀 + 크림 글씨. 위 가운데(안전선 65~920 안, 두 줄까지). 배우는 말 말풍선은 y 367 아래에 뜬다
const STRIP_MAX = 840;
const STRIP_PAD_X = 34;
const TopLine: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const l = TOPLINES.find((x) => t >= x.at && t < x.to);
  if (!l) return null;
  const p = pop(frame, l.at);
  const o = interpolate(frame, [fr(l.to) - 5, fr(l.to)], [1, 0], clamp);
  const 자리 = STRIP_MAX - STRIP_PAD_X * 2;
  let size = 44;
  while (size > 32 && 래핑줄수(l.t, size, 자리, 'Inter Tight', '800') > 2) size -= 2;
  return (
    <div style={{ position: 'absolute', left: 68, width: STRIP_MAX, top: 250, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `scale(${0.9 + 0.1 * p})` }}>
      <div style={{ position: 'relative', maxWidth: STRIP_MAX, boxSizing: 'border-box', background: `linear-gradient(180deg, #1D3050 0%, ${NAVY} 100%)`, border: `3px solid ${NAVY_EDGE}`, borderRadius: 26, padding: `12px ${STRIP_PAD_X}px 14px`, boxShadow: '0 10px 20px rgba(0,0,0,0.34)' }}>
        <div style={{ position: 'absolute', inset: 6, borderRadius: 20, border: `2.5px dashed ${STITCH}` }} />
        <div style={{ position: 'relative', fontFamily: EN, fontWeight: 800, fontSize: size, color: CREAM, lineHeight: 1.18, textAlign: 'center', whiteSpace: 'pre-wrap', wordBreak: 'keep-all', overflowWrap: 'break-word' }}>{l.t}</div>
      </div>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.2 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
    {VO.filter(([t]) => t >= from - 0.01 && t < to).map(([t, v, vol]) => (
      <Sequence key={`${t}-${v}`} from={fr(t - from)} layout="none">
        <Audio src={staticFile(`vo/${v}.wav`)} volume={MASTER * (vol ?? 1)} />
      </Sequence>
    ))}
    {SFX.filter(([t]) => t >= from - 0.01 && t < to).map(([t, f, v]) => (
      <Sequence key={`${t}-${f}`} from={fr(t - from)} layout="none">
        <Audio src={staticFile(`sfx/${f}`)} volume={v * MASTER} />
      </Sequence>
    ))}
  </>
);

// 한 장면 먼저(장면 심사) — 글 없이 그 장면의 소리째
export const SceneBare: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#14110f' }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} />
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

export const Film: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#14110f' }}>
    <Cuts />
    <Head />
    <TopLine />
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

// 표지 — 빵빵한 남색 가방 위에 할머니와 몽글이 나란히 올라앉은 끝 장면(s10) 위에 남색 꼬리표.
// 인스타 3:4 격자 y 240~1680 · x 65~920 안, 인물 머리 위(y 345~640)
export const Cover: React.FC = () => {
  const ko = 맞춤([COVER.ko], 'SUIT', '900', 124, TAG_TEXT_W, 84);
  const sub = 맞춤(COVER.lines, 'Inter Tight', '800', 42, TAG_TEXT_W, 34);
  return (
    <AbsoluteFill style={{ backgroundColor: '#14110f' }}>
      <Img src={staticFile('still/s10.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920 }} />
      <div style={{ position: 'absolute', left: 68, top: 345 }}>
        <Tag h={295}>
          <div style={{ fontFamily: KO, fontWeight: 900, fontSize: ko, color: CREAM, lineHeight: 1.08, whiteSpace: 'nowrap', textShadow: '0 5px 0 rgba(0,0,0,0.3)' }}>{COVER.ko}</div>
          <div style={{ marginTop: 6 }}>
            {COVER.lines.map((line, i) => (
              <div key={i} style={{ fontFamily: EN, fontWeight: 800, fontSize: sub, color: PAPER, lineHeight: 1.18, whiteSpace: 'nowrap', textShadow: '0 3px 0 rgba(0,0,0,0.28)' }}>{line}</div>
            ))}
          </div>
        </Tag>
      </div>
    </AbsoluteFill>
  );
};
