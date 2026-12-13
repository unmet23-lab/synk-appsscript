// LAB 댓글참여 「한국어 응원 한 마디」 몽골어 편 — 이미지 없이 글자와 면만으로 그린다. 길이는 실측 음원에서 나온다(plan.ts).
// 무대: 훅 = 2분할 포스터 → 풀블리드 딥 포레스트 + 대형 카드, 응원 1~2 = 오프화이트, 응원 3~4 = 딥 포레스트, 끝 = 2분할.
// 응원 카드: 몽골어 해설 동안은 그 카드의 뜻을 짚고(라임 테두리 · 뜻 칸), 한국어 소리가 나면 카드 전체가 라임 골드로 켜진다.
// 움직임(정지 0%): 글 층이 초당 12~14px로 위로 흐르고, 진행 줄이 0 → 100%로 늘고, 바탕 대각 결이 초당 18px로 흐른다.
import React from 'react';
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { FPS } from '../film/timeline';
import { BGM, HOOK_CUT } from './config';
import { BRAND, CTA, HANDLE, PAIR1, PAIR1_HEADER, PAIR2, PAIR2_HEADER } from './copy';
import type { Cheer } from './copy';
import { bump, clamp, lit, ramp, rise } from './motion';
import { HookBg, HookCut, HookCutBg, HookPoster, SplitBg } from './poster';
import {
  BGM_LEVEL, COL, CREAM, CTA_BOTTOM, CTA_SPLIT, CTA_TOP, CUES, FOREST, HAIR, LIME, PAIR_TIME, PAPER, PAPER_HAIR, SAFE,
  sceneAt, TOTAL, VOICE_WIN, WHITE,
} from './timeline';
import type { CardTime, Scene } from './timeline';
import { fit, Line, Row, type } from './ui';

type View = { s: Scene; t: number };

// 무대 색 — 머리글(브랜드 · 선 · 진행 줄)은 늘 위 덩이 위에 놓인다
type Stage = { bg: string; fg: string; brand: string; hair: string; bar: string; card: string; grain: string };
const DARK: Stage = { bg: FOREST, fg: WHITE, brand: CREAM, hair: HAIR, bar: LIME, card: 'rgba(255,255,255,0.05)', grain: 'rgba(255,255,255,0.035)' };
const LIGHT: Stage = { bg: PAPER, fg: FOREST, brand: FOREST, hair: PAPER_HAIR, bar: FOREST, card: WHITE, grain: 'rgba(13,43,34,0.045)' };
const STAGE: Record<Scene['kind'], Stage> = { hook: DARK, pair1: LIGHT, pair2: DARK, cta: { ...DARK, bg: CTA_BOTTOM } };

// 글 층 — 장면 가운데 때에 제 자리를 지나도록 위로 흐른다. 가장 긴 장면도 ±44px 안이라 안전선 안이다.
const DRIFT: Record<Scene['kind'], number> = { hook: 14, pair1: 12, pair2: 12, cta: 14 };
const Drift: React.FC<View & { children: React.ReactNode }> = ({ s, t, children }) => (
  <AbsoluteFill style={{ willChange: 'transform', transform: `translateY(${((s.from + s.to) / 2 - t) * DRIFT[s.kind]}px) rotate(0.01deg)` }}>{children}</AbsoluteFill>
);

const Backdrop: React.FC<{ t: number; c: string }> = ({ t, c }) => (
  <AbsoluteFill
    style={{
      backgroundImage: `repeating-linear-gradient(135deg, ${c} 0px, ${c} 1px, transparent 1px, transparent 56px)`,
      backgroundPosition: `${(t * 18).toFixed(2)}px 0px`,
    }}
  />
);

// 머리글 — 브랜드와 진행 줄(0 → 100%)
const Chrome: React.FC<View> = ({ s, t }) => {
  const g = STAGE[s.kind];
  return (
    <>
      <Row top={290} style={{ ...type('mono', 500, 28), letterSpacing: 4, color: g.brand }}>{BRAND}</Row>
      <Line top={342} color={g.hair} />
      <div style={{ position: 'absolute', left: SAFE.left, top: 341, width: COL * Math.min(1, t / TOTAL), height: 2, background: g.bar }} />
    </>
  );
};

const CUT_FRAME = Math.round(HOOK_CUT * FPS);
const inHookCut = (s: Scene, t: number) => s.kind === 'hook' && Math.round(t * FPS) >= CUT_FRAME;
const Hook: React.FC<View> = ({ s, t }) => (
  <Drift s={s} t={t}>{inHookCut(s, t) ? <HookCut t={t} from={CUT_FRAME / FPS} /> : <HookPoster t={t} />}</Drift>
);

// 응원 카드 — 위 칸: 번호 · 한국어 · 읽는 소리, 아래 칸: 몽골어 뜻. 카드 크기와 글 크기는 네 카드가 모두 같다.
const CARD = { top: 516, h: 400, gap: 30, pad: 36, koX: 200, meanTop: 272 };
const ALL = [...PAIR1, ...PAIR2];
const KO_W = COL - CARD.koX - CARD.pad;
const KO_SIZE = fit(ALL.map((c) => c.ko), KO_W, 124);
const PRON_SIZE = fit(ALL.map((c) => c.pron), KO_W, 48);
const MEAN_SIZE = fit(ALL.map((c) => c.mean), COL - CARD.pad * 2, 54);

const CheerCard: React.FC<{ c: Cheer; at: CardTime; top: number; t: number; g: Stage }> = ({ c, at, top, t, g }) => {
  const meanOn = lit(t, at.mean);
  const sayOn = lit(t, at.say);
  const on = Math.max(meanOn, sayOn);
  const ink = sayOn > 0.5 ? FOREST : g.fg;
  const hair = sayOn > 0.5 ? PAPER_HAIR : g.hair;
  const meanInk = on > 0.5 ? FOREST : g.fg;
  const p = ramp(t, at.in, 0.35);
  return (
    <div style={{ position: 'absolute', left: SAFE.left, top, width: COL, height: CARD.h }}>
      {/* 빈 칸은 장면 처음부터 자리를 잡아 두고, 글은 제 차례에 들어온다 */}
      <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', background: g.card, border: `1px solid ${g.hair}` }} />
      <div style={{ position: 'absolute', inset: 0, background: LIME, opacity: sayOn }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: CARD.meanTop, bottom: 0, background: LIME, opacity: meanOn }} />
      <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `4px solid ${LIME}`, opacity: on }} />
      <div style={{ position: 'absolute', inset: 0, opacity: p * (0.6 + 0.4 * on), transform: `translateY(${(1 - p) * 24}px)` }}>
        <div style={{ position: 'absolute', left: CARD.pad, top: 56, width: 128, height: 128, background: sayOn > 0.5 || g.fg === FOREST ? FOREST : LIME, color: sayOn > 0.5 || g.fg === FOREST ? LIME : FOREST, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('latin', 800, 92) }}>{c.num}</div>
        <div style={{ position: 'absolute', left: CARD.koX, top: 36, height: 136, display: 'flex', alignItems: 'center', ...type('ko', 800, KO_SIZE, 1.08), letterSpacing: '-0.03em', color: ink, whiteSpace: 'nowrap', transformOrigin: 'left center', transform: `scale(${1 + 0.03 * bump(t, at.say[0] + 0.05, 0.6)})` }}>{c.ko}</div>
        <div style={{ position: 'absolute', left: CARD.koX + 4, top: 186, ...type('latin', 500, PRON_SIZE, 1.15), color: ink, whiteSpace: 'nowrap' }}>{c.pron}</div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: CARD.meanTop, height: 1, background: hair }} />
        <div style={{ position: 'absolute', left: CARD.pad, top: CARD.meanTop, bottom: 0, display: 'flex', alignItems: 'center', ...type('latin', 700, MEAN_SIZE, 1.1), letterSpacing: '-0.015em', color: meanInk, whiteSpace: 'nowrap' }}>{c.mean}</div>
      </div>
    </div>
  );
};

const Pair: React.FC<View & { header: string; cards: readonly [Cheer, Cheer]; times: readonly [CardTime, CardTime] }> = ({ s, t, header, cards, times }) => (
  <Drift s={s} t={t}>
    <Row top={412} style={{ ...type('latin', 800, 60, 1.05), letterSpacing: '-0.02em', ...rise(t, s.from) }}>{header}</Row>
    {cards.map((c, k) => (
      <CheerCard key={c.num} c={c} at={times[k]} top={CARD.top + k * (CARD.h + CARD.gap)} t={t} g={STAGE[s.kind]} />
    ))}
  </Drift>
);
const Pair1: React.FC<View> = (v) => <Pair {...v} header={PAIR1_HEADER} cards={PAIR1} times={PAIR_TIME.pair1} />;
const Pair2: React.FC<View> = (v) => <Pair {...v} header={PAIR2_HEADER} cards={PAIR2} times={PAIR_TIME.pair2} />;

// 끝 칸 — 위 덩이에 질문과 번호 배지 2 × 2(하나씩 라임으로 켜진다), 아래 덩이에 댓글 박스와 서명
const BADGE = { w: (COL - 18) / 2, h: 108 };
const BADGE_SIZE = fit(CTA.badges, BADGE.w - 36, 56);
const ACT_SIZE = fit(CTA.act.split(' '), COL, 70);
const Cta: React.FC<View> = ({ s, t }) => {
  const breath = 0.6 + 0.4 * Math.sin((t - s.from) * Math.PI * 1.6);
  return (
    <Drift s={s} t={t}>
      <AbsoluteFill style={rise(t, s.from)}>
        {/* 질문과 배지를 한 기둥으로 쌓아 아래(경계 64px 위)에 붙인다 — 질문 줄 수가 늘어도 배지와 겹치지 않는다 */}
        <div style={{ position: 'absolute', left: SAFE.left, width: COL, bottom: 1920 - (CTA_SPLIT - 64), display: 'flex', flexDirection: 'column', gap: 40 }}>
          <div style={{ ...type('latin', 800, ACT_SIZE, 1.06), letterSpacing: '-0.025em', textWrap: 'balance', color: WHITE }}>{CTA.act}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18 }}>
            {CTA.badges.map((label, k) => {
              const a = s.from + 0.6 + k * 1.1;
              const on = lit(t, [a, k === 3 ? s.to + 1 : a + 1.1]);
              return (
                <div key={label} style={{ position: 'relative', width: BADGE.w, height: BADGE.h, background: PAPER, transform: `scale(${1 + 0.03 * bump(t, a, 0.5)})` }}>
                  <div style={{ position: 'absolute', inset: 0, background: LIME, opacity: on }} />
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('ko', 800, BADGE_SIZE), letterSpacing: '-0.03em', color: FOREST, whiteSpace: 'nowrap' }}>{label}</div>
                </div>
              );
            })}
          </div>
        </div>
        <div style={{ position: 'absolute', left: SAFE.left, top: CTA_SPLIT + 66, width: COL, boxSizing: 'border-box', border: `2px solid ${CREAM}`, padding: '28px 32px 28px 36px', display: 'flex', gap: 28, alignItems: 'stretch' }}>
          <div style={{ width: 8, background: LIME, opacity: breath, flex: 'none' }} />
          <div style={{ ...type('latin', 500, 44, 1.2), textWrap: 'balance', color: WHITE }}>{CTA.sub}</div>
        </div>
        <Row top={1326} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', color: CREAM }}>
          <div style={{ ...type('mono', 500, 30), letterSpacing: 4 }}>{BRAND}</div>
          <div style={{ ...type('mono', 500, 30) }}>{HANDLE}</div>
        </Row>
      </AbsoluteFill>
    </Drift>
  );
};

const VIEW: Record<Scene['kind'], React.FC<View>> = { hook: Hook, pair1: Pair1, pair2: Pair2, cta: Cta };

// 배경음 — 말이 나오는 동안 0.19, 말 없는 틈은 0.30(0.15초에 걸쳐 오르내림), 마지막 0.5초에 0으로 잦아든다
const voiceOn = (t: number) => Math.max(0, ...VOICE_WIN.map(([a, b]) => ramp(t, a - 0.15, 0.15) * (1 - ramp(t, b, 0.2))));
const bgmVolume = (frame: number) => {
  const t = frame / FPS;
  const v = BGM_LEVEL.rest + (BGM_LEVEL.voice - BGM_LEVEL.rest) * voiceOn(t);
  return v * interpolate(t, [TOTAL - 0.5, TOTAL], [1, 0], clamp);
};
const Sound: React.FC = () => (
  <>
    <Audio src={staticFile(BGM)} trimBefore={0} volume={bgmVolume} />
    {CUES.map((c) => (
      <Sequence key={`${c.file}@${c.from}`} from={c.from} layout="none"><Audio src={staticFile(c.file)} volume={c.vol} /></Sequence>
    ))}
  </>
);

const Background: React.FC<View> = ({ s, t }) => {
  if (s.kind === 'hook') return inHookCut(s, t) ? <HookCutBg /> : <HookBg />;
  return s.kind === 'cta' ? <SplitBg at={CTA_SPLIT} top={CTA_TOP} bottom={CTA_BOTTOM} /> : null;
};
export const Film: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const s = sceneAt(frame);
  const Body = VIEW[s.kind];
  const g = STAGE[s.kind];
  return (
    <AbsoluteFill style={{ backgroundColor: g.bg, color: g.fg }}>
      <Background s={s} t={t} />
      <Backdrop t={t} c={g.grain} />
      <Body s={s} t={t} />
      <Chrome s={s} t={t} />
      <Sound />
    </AbsoluteFill>
  );
};
