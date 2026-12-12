// LAB 참여그래픽 「카톡 초성 줄임말 퀴즈」 몽골어 27.7초 — 이미지 없이 글자 · 말풍선 · 카드만으로 그린다.
// 훅(위 차콜 · 아래 순백 2분할, 표지와 같음 → 2.6초부터 풀스크린 카톡 옐로 + 대형 다크 채팅 버블 셋) → Q1 차콜(ㅇㅋ → 오케이!) → Q2 순백(ㅈㅅ → 죄송해요!) → Q3 차콜(ㄱㅅ = ?, 보기 셋, 답 강조 없음) → 끝(위 옐로 · 아래 차콜 2분할, 한꺼번에 등장).
// 움직임(정지 0%): 글 층이 세모 물결(초당 15px, ±24px)로 쉬지 않고 오르내리고, 위 진행 줄이 늘며, 입력 중 점 · 물음표 숨쉬기가 겹친다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { FPS, fr } from '../film/timeline';
import { BGM, BGM_REST, BGM_SPEAK, BGM_TAIL, CUES, HOOK_CUT, HOOK_CUT_POPS, HOOK_LIGHTS, HOOK_POPS, Q1_T, Q2_T, Q3_MOTION, Q3_T, VO } from './config';
import { BRAND, CTA, HANDLE, HOOK_CHIPS, PAGES, Q1, Q2, Q3 } from './copy';
import type { Reveal } from './copy';
import { HookBg, HookCut, HookCutBg, HookCutHeader, HookHeader, HookPoster, SplitBg } from './poster';
import { CHARCOAL, COL, CTA_SPLIT, CTA_YELLOW, driftY, INK, KAKAO, SAFE, sceneAt, TOTAL, WHITE } from './timeline';
import type { Scene } from './timeline';
import { Bubble, Header, Row, type } from './ui';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0, 0, 1);
const BACK = Easing.out(Easing.back(1.7));
const ramp = (t: number, t0: number, d: number) => interpolate(t, [t0, t0 + d], [0, 1], { ...clamp, easing: EASE });
const rise = (t: number, t0: number): React.CSSProperties => { const p = ramp(t, t0, 0.3); return { opacity: p, transform: `translateY(${(1 - p) * 24}px)` }; };
/** t0에서 한 번 살짝 부풀었다 돌아오는 정도 0~1~0 */
const bump = (t: number, t0: number, d = 0.5) => Math.sin(Math.PI * interpolate(t, [t0, t0 + d], [0, 1], clamp));
/** 물음표 숨쉬기 — 1.25초 한 번 */
const breath = (t: number) => 1 + 0.06 * Math.sin(t * Math.PI * 1.6);
const SPEECH = VO.map((c) => [c.at, c.at + c.sec] as const);

type Tone = { bg: string; fg: string; hair: string; dim: string; card: string };
const DARK: Tone = { bg: CHARCOAL, fg: WHITE, hair: 'rgba(255,255,255,0.22)', dim: 'rgba(255,255,255,0.6)', card: 'rgba(255,255,255,0.05)' };
const LIGHT: Tone = { bg: WHITE, fg: INK, hair: 'rgba(25,25,25,0.2)', dim: 'rgba(25,25,25,0.55)', card: 'rgba(25,25,25,0.04)' };

// 글 층 — 머리글은 제자리, 나머지는 세모 물결로 흐른다
const Drift: React.FC<{ t: number; from: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ t, from, children, style }) => (
  <AbsoluteFill style={{ willChange: 'transform', ...style, transform: `${style?.transform ?? ''} translateY(${driftY(t, from)}px) rotate(0.01deg)` }}>{children}</AbsoluteFill>
);

// 훅 — 앞부분(HOOK_CUT 전)은 표지와 같은 2분할 포스터, HOOK_CUT부터는 풀스크린 카톡 옐로 + 대형 다크 채팅 버블 셋(한 구성 4초 이하)
const CUT_FRAME = fr(HOOK_CUT);
const inHookCut = (frame: number) => frame >= CUT_FRAME;
const Hook: React.FC<{ t: number; frame: number }> = ({ t, frame }) => (
  inHookCut(frame) ? (
    <>
      <HookCutHeader />
      <Drift t={t} from={0}><HookCut t={t} pops={HOOK_CUT_POPS} lights={HOOK_LIGHTS} /></Drift>
    </>
  ) : (
    <>
      <HookHeader />
      <Drift t={t} from={0}><HookPoster t={t} pops={HOOK_POPS} lights={HOOK_LIGHTS} /></Drift>
    </>
  )
);

/** 입력 중 점 셋 — 뒤집기 전까지 말풍선 아래에서 깜빡인다 */
const Typing: React.FC<{ t: number; top: number; style?: React.CSSProperties }> = ({ t, top, style }) => (
  <div style={{ position: 'absolute', left: SAFE.left, top, display: 'flex', gap: 18, ...style }}>
    {[0, 1, 2].map((k) => (
      <div key={k} style={{ width: 22, height: 22, borderRadius: 11, background: KAKAO, opacity: 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * Math.PI * 2.4 - k * 0.9)) }} />
    ))}
  </div>
);

/** 진행 칩 줄 — 지금 문제는 옐로로 채우고, 나머지는 테두리만 */
const Progress: React.FC<{ tone: Tone; now: number; top: number; style?: React.CSSProperties }> = ({ tone, now, top, style }) => (
  <div style={{ position: 'absolute', left: SAFE.left, top, display: 'flex', gap: 24, ...style }}>
    {HOOK_CHIPS.map((c, k) => (
      <div key={c} style={{ width: 180, height: 100, borderRadius: 28, boxSizing: 'border-box', border: k === now ? 'none' : `2px solid ${tone.hair}`, background: k === now ? KAKAO : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('ko', 800, 54), color: k === now ? INK : tone.dim }}>{c}</div>
    ))}
  </div>
);

// Q1 · Q2 — 번호 410 · 말풍선 500~940 · 몽골어 뜻 1000 · 진행 칩 1250~1350(물결 ±24 넣어도 1374)
const RevealView: React.FC<{ t: number; tone: Tone; page: string; q: Reveal; at: { from: number; flip: number; say: number }; now: number }> = ({ t, tone, page, q, at, now }) => {
  const p = interpolate(t, [at.flip, at.flip + 0.5], [0, 1], { ...clamp, easing: EASE });
  const back = p >= 0.5;
  const sx = Math.max(0.02, Math.abs(Math.cos(Math.PI * p)));
  const pulse = bump(t, at.say, 0.55);
  return (
    <>
      <Header left={BRAND} right={page} fg={tone.fg} hair={tone.hair} bar={{ color: tone === DARK ? KAKAO : INK, p: t / TOTAL }} />
      <Drift t={t} from={at.from}>
        <Row top={410} style={{ ...type('mono', 500, 44), letterSpacing: 4, color: tone.dim, ...rise(t, at.from + 0.05) }}>{q.no}</Row>
        <AbsoluteFill style={rise(t, at.from + 0.15)}>
          <Bubble top={500} h={440} color={KAKAO} style={{ transform: `scaleX(${sx}) scale(${1 + 0.05 * pulse})` }}>
            {back
              ? <span style={{ ...type('ko', 800, 150), letterSpacing: '-0.03em', color: INK, whiteSpace: 'nowrap' }}>{q.ko}</span>
              : <span style={{ ...type('ko', 800, 230), letterSpacing: '-0.02em', color: INK, whiteSpace: 'nowrap' }}>{q.initial}</span>}
          </Bubble>
          {/* 말풍선이 한국어 소리에 맞춰 부풀 때 바깥 테 한 번 */}
          <div style={{ position: 'absolute', left: SAFE.left - 12, top: 488, width: COL + 24, height: 464, borderRadius: 66, boxSizing: 'border-box', border: `3px solid ${KAKAO}`, opacity: 0.8 * pulse, transform: `scale(${1 + 0.04 * pulse})` }} />
          <Typing t={t} top={1020} style={{ opacity: 1 - ramp(t, at.flip, 0.2) }} />
          <Row top={1000} style={{ ...type('latin', 800, 76, 1.08), color: tone.fg, ...rise(t, at.flip + 0.3) }}>{q.mn}</Row>
          <Progress tone={tone} now={now} top={1250} />
        </AbsoluteFill>
      </Drift>
    </>
  );
};

// Q3 — 번호 410 · 말풍선 480~740 · 시간 줄 768 · 보기 자리 800 · 970 · 1140(끝 1290, 물결 ±24 넣어도 1314). 정답 강조 없이 물음표가 끝까지 숨 쉰다.
// 앞부분 움직임(Q3_MOTION): 옐로 카드가 커지며 들어오고(15.25~16.5) → ㄱ · ㅅ 타일이 번갈아 갈라지며 튀고(16.45~18.85) → 빈 보기 자리 셋이 밀려 들어오고(16.7 · 17.3 · 17.9)
// → 보기 셋이 그 자리에서 뒤집히며 채워진다(19.06 · 19.90 · 20.81). 노란 시간 줄은 15.4~23.0초 동안 쉬지 않고 찬다.
const CARD = { top: 800, h: 150, gap: 20 };
const ASK_SIZE = 150;
const AskView: React.FC<{ t: number; tone: Tone }> = ({ t, tone }) => {
  const q = bump(t, Q3_T.ask, 0.6);
  const zoom = interpolate(t, Q3_MOTION.zoom, [0, 1], { ...clamp, easing: BACK });
  const zin = ramp(t, Q3_MOTION.zoom[0], 0.3);
  // ㄱ · ㅅ 타일 — 짝수 때는 ㄱ이 왼쪽으로, 홀수 때는 ㅅ이 오른쪽으로 갈라지며 튄다
  const kick = (side: 0 | 1) => Math.max(0, ...Q3_MOTION.pulses.map((p, i) => (i % 2 === side ? bump(t, p, 0.5) : 0)));
  const split = Math.max(kick(0), kick(1));
  const tile = (ch: string, side: 0 | 1) => {
    const k = kick(side);
    return (
      <span style={{ display: 'inline-block', ...type('ko', 800, ASK_SIZE), letterSpacing: '-0.02em', color: INK, transform: `translateX(${(side ? 1 : -1) * 34 * k}px) translateY(${-26 * k}px) scale(${1 + 0.22 * k})` }}>{ch}</span>
    );
  };
  const timer = interpolate(t, Q3_MOTION.timer, [0, 1], clamp);
  return (
    <>
      <Header left={BRAND} right={PAGES[2]} fg={tone.fg} hair={tone.hair} bar={{ color: KAKAO, p: t / TOTAL }} />
      <Drift t={t} from={Q3_T.from}>
        <Row top={410} style={{ ...type('mono', 500, 44), letterSpacing: 4, color: tone.dim, ...rise(t, Q3_T.from + 0.05) }}>{Q3.no}</Row>
        <Bubble top={480} h={260} color={KAKAO} style={{ opacity: zin, transform: `scale(${0.62 + 0.38 * zoom})`, transformOrigin: 'center center' }}>
          {tile(Q3.ask.slice(0, 1), 0)}
          <span style={{ display: 'inline-block', width: 12 + 40 * split }} />
          {tile(Q3.ask.slice(1, 2), 1)}
          <span style={{ ...type('ko', 800, ASK_SIZE), letterSpacing: '-0.02em', color: INK, whiteSpace: 'pre' }}>{Q3.ask.slice(2, -1)}</span>
          <span style={{ display: 'inline-block', ...type('ko', 800, ASK_SIZE), color: INK, transform: `scale(${breath(t) + 0.12 * q})` }}>{Q3.ask.slice(-1)}</span>
        </Bubble>
        {/* 시간 줄 — 말풍선 아래에서 0 → 100%로 쉬지 않고 찬다 */}
        <div style={{ position: 'absolute', left: SAFE.left, top: 764, width: COL, height: 12, borderRadius: 6, background: tone.card, boxSizing: 'border-box', border: `1px solid ${tone.hair}`, opacity: zin }} />
        <div style={{ position: 'absolute', left: SAFE.left, top: 764, width: COL * timer, height: 12, borderRadius: 6, background: KAKAO, opacity: zin }} />
        {Q3.opts.map((o, k) => {
          const t0 = Q3_T.opts[k];
          const slot = interpolate(t, [Q3_MOTION.slots[k] - 0.03, Q3_MOTION.slots[k] + 0.32], [0, 1], { ...clamp, easing: BACK });
          const f = interpolate(t, [t0 - 0.03, t0 + 0.4], [0, 1], { ...clamp, easing: EASE });
          const shown = f >= 0.5;
          const sy = Math.max(0.02, Math.abs(Math.cos(Math.PI * f)));
          const flash = bump(t, t0, 0.7);
          return (
            <div key={o.n} style={{ position: 'absolute', left: SAFE.left, top: CARD.top + k * (CARD.h + CARD.gap), width: COL, height: CARD.h, opacity: Math.min(1, slot * 1.5), transform: `translateX(${(1 - slot) * 220}px) scaleY(${sy}) scale(${1 + 0.012 * q})` }}>
              {shown ? (
                <>
                  <div style={{ position: 'absolute', inset: 0, borderRadius: 28, background: tone.card, boxSizing: 'border-box', border: `2px solid ${tone.hair}` }} />
                  <div style={{ position: 'absolute', left: 0, top: 24, bottom: 24, width: 8, borderRadius: 4, background: KAKAO, opacity: flash }} />
                  <div style={{ position: 'absolute', inset: 0, padding: '0 36px', display: 'flex', alignItems: 'center' }}>
                    <div style={{ width: 96, ...type('latin', 300, 72) }}>{o.n}</div>
                    <div style={{ ...type('ko', 800, 66), letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>{o.ko}</div>
                    <div style={{ marginLeft: 'auto', ...type('latin', 400, 38), color: tone.dim, whiteSpace: 'nowrap' }}>{o.mn}</div>
                  </div>
                </>
              ) : (
                <>
                  {/* 빈 보기 자리 — 어두운 바탕 · 점선 테 · 가운데 짧은 막대 */}
                  <div style={{ position: 'absolute', inset: 0, borderRadius: 28, background: 'rgba(0,0,0,0.28)', boxSizing: 'border-box', border: `3px dashed ${tone.hair}` }} />
                  <div style={{ position: 'absolute', left: 132, top: CARD.h / 2 - 9, width: 300, height: 18, borderRadius: 9, background: 'rgba(255,255,255,0.14)' }} />
                  <div style={{ position: 'absolute', right: 40, top: CARD.h / 2 - 7, width: 180, height: 14, borderRadius: 7, background: 'rgba(255,255,255,0.08)' }} />
                </>
              )}
            </div>
          );
        })}
      </Drift>
    </>
  );
};

// 끝 장면 — 위 54% 옐로 #F7D800에 먹색 질문과 「ㄱㅅ = ?」 칩, 아래 46% 차콜에 옐로 테두리 댓글 안내와 SYNK LAB / @synk.mn. 장면 첫 순간에 한 덩이로 띄운다.
const Cta: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const glow = 0.6 + 0.4 * Math.sin((t - s.from) * Math.PI * 1.6);
  return (
    <>
      <Header left={BRAND} fg={INK} hair="rgba(25,25,25,0.24)" bar={{ color: INK, p: t / TOTAL }} />
      <Drift t={t} from={s.from} style={rise(t, s.from)}>
        <Row top={420} style={{ ...type('latin', 800, 84, 1.06), letterSpacing: '-0.025em', color: INK }}>{CTA.act}</Row>
        <div style={{ position: 'absolute', left: SAFE.left, top: 770, height: 150, padding: '0 44px', borderRadius: 40, background: INK, display: 'flex', alignItems: 'center', transform: `scale(${1 + 0.04 * bump(t, s.from + 0.4, 0.5)})`, transformOrigin: 'left center' }}>
          <span style={{ ...type('ko', 800, 96), color: CTA_YELLOW, whiteSpace: 'pre' }}>{CTA.chip.slice(0, -1)}</span>
          <span style={{ display: 'inline-block', ...type('ko', 800, 96), color: CTA_YELLOW, transform: `scale(${breath(t)})` }}>{CTA.chip.slice(-1)}</span>
        </div>
        <div style={{ position: 'absolute', left: SAFE.left, top: 1110, width: COL, boxSizing: 'border-box', border: `3px solid ${KAKAO}`, borderRadius: 24, padding: '30px 32px 30px 36px', display: 'flex', gap: 28, alignItems: 'stretch' }}>
          <div style={{ width: 8, borderRadius: 4, background: KAKAO, opacity: glow, flex: 'none' }} />
          <div style={{ ...type('latin', 600, 48, 1.2), color: WHITE }}>{CTA.sub}</div>
        </div>
        <Row top={1340} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', color: KAKAO }}>
          <div style={{ ...type('mono', 500, 30), letterSpacing: 4 }}>{BRAND}</div>
          <div style={{ ...type('mono', 500, 30) }}>{HANDLE}</div>
        </Row>
      </Drift>
    </>
  );
};

// 배경음 세기 — 목소리 동안 0.19, 쉬는 동안 0.30(0.15초로 부드럽게 넘김), 끝 0.6초는 0.6배까지만 낮춘다(꺼짐 없음)
const bgmVolume = (t: number) => {
  let speak = 0;
  for (const [a, b] of SPEECH) speak = Math.max(speak, interpolate(t, [a - 0.15, a, b, b + 0.15], [0, 1, 1, 0], clamp));
  const base = BGM_REST - (BGM_REST - BGM_SPEAK) * speak;
  return base * interpolate(t, [TOTAL - BGM_TAIL.sec, TOTAL], [1, BGM_TAIL.to], clamp);
};

export const Film: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const s = sceneAt(frame);
  const tone = s.kind === 'q2' ? LIGHT : DARK;
  return (
    <AbsoluteFill style={{ backgroundColor: tone.bg, color: tone.fg }}>
      {s.kind === 'hook' ? (inHookCut(frame) ? <HookCutBg /> : <HookBg />) : s.kind === 'cta' ? <SplitBg at={CTA_SPLIT} top={CTA_YELLOW} bottom={CHARCOAL} /> : null}
      {s.kind === 'hook' ? <Hook t={t} frame={frame} />
        : s.kind === 'q1' ? <RevealView t={t} tone={DARK} page={PAGES[0]} q={Q1} at={Q1_T} now={0} />
          : s.kind === 'q2' ? <RevealView t={t} tone={LIGHT} page={PAGES[1]} q={Q2} at={Q2_T} now={1} />
            : s.kind === 'q3' ? <AskView t={t} tone={DARK} />
              : <Cta s={s} t={t} />}
      <Audio src={staticFile(BGM)} volume={(f) => bgmVolume(f / FPS)} />
      {CUES.map((c) => <Sequence key={`${c.file}@${c.at}`} from={fr(c.at)} layout="none"><Audio src={staticFile(c.file)} volume={c.vol} /></Sequence>)}
    </AbsoluteFill>
  );
};
