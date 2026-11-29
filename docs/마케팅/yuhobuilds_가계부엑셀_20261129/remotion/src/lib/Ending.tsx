// 고정 엔딩 — synkbrief · yuhobuilds 모든 새 편의 마지막 화면과 말(2026-11-27 유호님 「마지막에는 ai활용은 이곳에서 같은 느낌의 엔딩」, 시안 승인 「시안대로 바꿔」).
// 이 파일의 원천은 tools/편틀/src/lib/Ending.tsx다 — 편에서 고치지 않는다(tests/편틀.test.js가 원천과 견준다, 12-01 편부터).
// 화면은 계정 표지 A 틀(docs/마케팅/계정개편_시안_20261120/표지.html)의 검정 · 흰 글자 · 버터 강조 · 머리 줄을 그대로 쓴다.
// 움직임은 글이 한 번 20px 올라오며 나타나는 것뿐이고, 계정 이름은 0.5초에 멈춰 끝까지 서 있다(큰 움직임 · 밑줄 · 형광펜 · 점 무늬 없음).
// 말은 public/ending/<채널>.wav(범수 · 진행 목소리와 같은 설정, 원고는 tools/편틀/엔딩음성.json).
//
// 편에서 쓰는 법(30fps 기준, 편의 끝에 붙인다):
//   import { Ending, endingFrames } from './lib/Ending';
//   const END = endingFrames(30, { word: 'PDF' });
//   <Sequence from={TOTAL - END} durationInFrames={END} name="엔딩"><Ending channel="synkbrief" cta={{ word: 'PDF', voice: 'vo/N9.wav' }} voice={voice} /></Sequence>
// 자료 안내가 없으면 cta를 빼고 endingFrames(30)만 쓴다. 자료 안내의 말은 편마다 달라서 편이 구운 파일을 cta.voice로 준다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { KO } from './fonts';

export type EndingChannel = 'synkbrief' | 'yuhobuilds';

export type EndingCta = {
  /** 댓글에 남길 낱말(「」 없이). 예: 'PDF' · '프로필' */
  word: string;
  /** 받는 것. 기본 'PDF' → 「남기면 PDF 보내 드려요」 */
  gift?: string;
  /** 자료 안내 말 — 편이 구운 파일의 public 기준 경로(예: 'vo/N9.wav'). 없으면 글만 */
  voice?: string;
  /** 자료 안내 칸의 길이(초). 기본 1.5. 안내 말이 더 길면 그 길이에 맞춘다 */
  seconds?: number;
};

/** 엔딩 칸(자료 안내 뒤)의 길이 — 두 채널 같다. 말은 0.07초에 시작해 1.73초(synkbrief) · 1.96초(yuhobuilds)에 끝난다 */
export const ENDING_SECONDS = 2.2;
export const CTA_SECONDS = 1.5;

/** 엔딩 전체(자료 안내 + 엔딩)의 프레임 수 */
export const endingFrames = (fps: number, cta?: Partial<EndingCta> | null): number =>
  Math.round(ENDING_SECONDS * fps) + (cta ? Math.round((cta.seconds ?? CTA_SECONDS) * fps) : 0);

const INK = '#0A0A0A';
const WHITE = '#FFFFFF';
const BUTTER = '#F5C445';
const LEFT = 84; // 표지 A 틀의 왼쪽 줄
const MAX_W = 836; // 릴스 안전 영역 x 84~920(오른쪽 160은 단추 자리)

const CHANNEL: Record<EndingChannel, { tag: string; sub: string; lead: string; name: string; voice: string }> = {
  synkbrief: { tag: 'SYNK 브리핑', sub: '따라 하는 AI', lead: 'AI 활용은,', name: 'synkbrief', voice: 'ending/synkbrief.wav' },
  yuhobuilds: { tag: 'yuhobuilds', sub: 'AI와 회사 만들기', lead: 'AI로 만드는 건,', name: 'yuhobuilds', voice: 'ending/yuhobuilds.wav' },
};

/** 한 줄이 MAX_W 안에 들게 글자 크기를 고른다 — 한글 · 전각 1em, 영문 · 숫자 0.6em, 빈칸 0.3em으로 넉넉히 어림한다(SUIT 800 · 자간 −0.045em) */
const fitSize = (text: string, max: number): number => {
  let em = 0;
  for (const ch of text) em += /[\u3000-\u303f\u3130-\u318f\uac00-\ud7a3\uff00-\uffef]/.test(ch) ? 1 : ch === ' ' ? 0.3 : /[A-Z]/.test(ch) ? 0.68 : 0.6;
  return Math.min(max, Math.floor(MAX_W / Math.max(em - 0.045 * text.length, 1)));
};

const OUT = Easing.bezier(0.22, 1, 0.36, 1);
/** 한 번 나타나기 — from 프레임부터 9프레임(0.3초) 동안 투명도 0→1, 아래 20px에서 제자리로 */
const rise = (frame: number, from: number) => {
  const p = interpolate(frame, [from, from + 9], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: OUT });
  return { opacity: p, transform: `translateY(${(1 - p) * 20}px)` };
};

const line = (top: number, size: number, extra: React.CSSProperties = {}): React.CSSProperties => ({
  position: 'absolute',
  left: LEFT,
  top,
  margin: 0,
  fontFamily: KO,
  fontSize: size,
  fontWeight: 800,
  letterSpacing: '-0.045em',
  lineHeight: 1.1,
  whiteSpace: 'nowrap',
  color: WHITE,
  ...extra,
});

/** 표지 A의 머리 줄 — 자료 안내와 엔딩 내내 움직이지 않는다 */
const Tag: React.FC<{ channel: EndingChannel }> = ({ channel }) => (
  <p style={{ position: 'absolute', left: LEFT, top: 292, margin: 0, fontFamily: KO, fontSize: 34, fontWeight: 700, letterSpacing: '0.01em', lineHeight: 1.2, whiteSpace: 'nowrap', color: WHITE }}>
    {CHANNEL[channel].tag}
    <span style={{ fontWeight: 500, opacity: 0.7, marginLeft: 16 }}>{CHANNEL[channel].sub}</span>
  </p>
);

/** 자료 안내 칸 — 「댓글에 「낱말」」 · 「남기면 ○○ 보내 드려요」. 끝 6프레임에 제자리에서 옅어진다 */
const CtaPart: React.FC<{ cta: EndingCta; frames: number }> = ({ cta, frames }) => {
  const frame = useCurrentFrame();
  const out = interpolate(frame, [frames - 6, frames], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const head = `댓글에 「${cta.word}」`;
  const sub = `남기면 ${cta.gift ?? 'PDF'} 보내 드려요`;
  const headSize = fitSize(head, 120);
  return (
    <AbsoluteFill style={{ opacity: out }}>
      <div style={line(740, headSize, rise(frame, 0))}>
        댓글에 <span style={{ color: BUTTER }}>「{cta.word}」</span>
      </div>
      <div style={line(740 + Math.round(headSize * 1.1) + 28, fitSize(sub, 68), { fontWeight: 700, ...rise(frame, 4) })}>{sub}</div>
    </AbsoluteFill>
  );
};

/** 엔딩 칸 — 「AI 활용은,」 다음 줄에 버터색 계정 이름 + 「에서」. 0.5초 뒤로는 움직이지 않는다 */
const EndPart: React.FC<{ channel: EndingChannel }> = ({ channel }) => {
  const frame = useCurrentFrame();
  const c = CHANNEL[channel];
  const leadSize = 96;
  const nameSize = fitSize(`${c.name}에서`, 132);
  return (
    <AbsoluteFill>
      <div style={line(760, leadSize, rise(frame, 0))}>{c.lead}</div>
      <div style={line(760 + Math.round(leadSize * 1.1) + 18, nameSize, rise(frame, 5))}>
        <span style={{ color: BUTTER }}>{c.name}</span>에서
      </div>
    </AbsoluteFill>
  );
};

/**
 * 고정 엔딩. 편의 맨 끝 Sequence 안에 놓는다(그 Sequence의 길이는 endingFrames로 잰다).
 * - channel: 'synkbrief' | 'yuhobuilds'
 * - cta: 자료 안내(선택). 주면 엔딩 앞에 그 칸이 붙는다
 * - voice: false면 말을 넣지 않는다(음악층 · 무음 판). 기본 true
 * - volume: 엔딩 말 · 자료 안내 말의 크기(기본 1 — 파일이 이미 −17 LUFS로 다듬어져 있다)
 */
export const Ending: React.FC<{ channel: EndingChannel; cta?: EndingCta | null; voice?: boolean; volume?: number }> = ({ channel, cta = null, voice = true, volume = 1 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ctaFrames = cta ? Math.round((cta.seconds ?? CTA_SECONDS) * fps) : 0;
  const endFrames = Math.round(ENDING_SECONDS * fps);
  // 앞 장면에서 넘어올 때 6프레임(0.2초) 동안 검은 바탕이 차오른다
  const enter = interpolate(frame, [0, 6], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ backgroundColor: INK, opacity: enter }}>
      <Tag channel={channel} />
      {cta ? (
        <Sequence durationInFrames={ctaFrames} name="자료 안내" layout="none">
          <CtaPart cta={cta} frames={ctaFrames} />
          {voice && cta.voice ? <Audio src={staticFile(cta.voice)} volume={volume} /> : null}
        </Sequence>
      ) : null}
      <Sequence from={ctaFrames} durationInFrames={endFrames} name="엔딩" layout="none">
        <EndPart channel={channel} />
        {voice ? (
          <Sequence from={2} layout="none" name="엔딩 말">
            <Audio src={staticFile(CHANNEL[channel].voice)} volume={volume} />
          </Sequence>
        ) : null}
      </Sequence>
    </AbsoluteFill>
  );
};
