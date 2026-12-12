// LAB 참여그래픽 조합표 나라 판본(언어는 config.ts CONFIG.lang) — 이미지 없이 글자와 1px 선만으로 그린다. 길이는 실측 음원에서 나온다(timeline.ts).
// 디자인 바닥선: 첫 장면(훅)은 편 색 2분할(위 48% · 경계 4px 강조 줄 · 아래 52% 밝은 바탕) → HOOK_CUT부터 풀블리드 딥 컬러 + 밝은 대형 카드, 본문은 순수 흑 #0A0A0A 한 바탕,
// 끝 장면은 편 색 2분할(위 54% · 아래 46%), 순백 글, 1px 헤어라인, SUIT · Inter Tight 400 대 800 · DM Mono. 강조색은 켜진 줄 · 예시 칸과 진행 표시뿐.
// 움직임(정지 0%): 훅 글 층은 초당 16px로 위로 흐르고, 본문 · 끝 장면 글 층은 ±18px 안에서 늘 초당 20px로 오르내리며,
// 위 진행 줄이 0 → 100%로 늘고, 바탕 대각 결이 초당 40px로 옆으로 흐르고, 켜진 표 줄의 왼쪽 막대와 빛이 숨 쉰다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { FPS } from '../film/timeline';
import { BGM } from './config';
import { BRAND, CTA, EX1, EX2, HANDLE, ROWS1, ROWS2, STEP1, STEP2 } from './copy';
import type { Example, Pick } from './copy';
import { HookBg, HookCut, HookCut3, HookCutBg, HookPoster, SplitBg } from './poster';
import {
  ACCENT, BGM_LEVEL, COL, CREAM, CTA_BOTTOM, CTA_SPLIT, CTA_TOP, CUES, DIM, EX_ON, EX_SAY, HAIR, HOOK_BOUNDS, HOOK_LINE, HOOK_TOP, INK,
  ROW1_AT, ROW2_AT, SAFE, sceneAt, sceneOf, TOTAL, VOICE_WIN, WHITE,
} from './timeline';
import type { Scene } from './timeline';
import { brk, fit, Line, pieces, Row, type } from './ui';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0, 0, 1);
const BACK = Easing.out(Easing.back(1.7));
const ramp = (t: number, t0: number, d: number) => interpolate(t, [t0, t0 + d], [0, 1], { ...clamp, easing: EASE });
const rise = (t: number, t0: number): React.CSSProperties => {
  const p = ramp(t, t0, 0.35);
  return { opacity: p, transform: `translateY(${(1 - p) * 24}px)` };
};
/** t0에서 한 번 살짝 부풀었다 돌아오는 정도 0~1~0 */
const bump = (t: number, t0: number, d = 0.5) => Math.sin(Math.PI * interpolate(t, [t0, t0 + d], [0, 1], clamp));
/** [a, b] 동안 켜져 있는 정도 0~1 */
const lit = (t: number, [a, b]: readonly [number, number]) => ramp(t, a, 0.2) * (1 - ramp(t, b, 0.2));

type View = { s: Scene; t: number };

// 무대 색 — 훅과 끝 칸은 편 색 2분할, 나머지는 순수 흑. 머리글(브랜드 · 선 · 진행 줄)은 늘 위 덩이 위에 놓인다.
type Stage = { bg: string; fg: string; brand: string; hair: string; accent: string; grain: string };
const DARK: Stage = { bg: INK, fg: WHITE, brand: WHITE, hair: HAIR, accent: ACCENT, grain: 'rgba(255,255,255,0.035)' };
const HOOK: Stage = { bg: HOOK_TOP, fg: WHITE, brand: CREAM, hair: HAIR, accent: HOOK_LINE, grain: 'rgba(128,128,128,0.05)' };
const END: Stage = { bg: CTA_BOTTOM, fg: WHITE, brand: WHITE, hair: 'rgba(255,255,255,0.34)', accent: WHITE, grain: 'rgba(128,128,128,0.05)' };
const stageOf = (s: Scene): Stage => (s.kind === 'hook' ? HOOK : s.kind === 'cta' ? END : DARK);

// 글 층 — 훅(컷 4초 이하)은 컷 가운데 때에 제 자리를 지나도록 위로 흐른다.
// 본문(1단계 · 2단계 · 예시)과 끝 장면은 길어도 느려지지 않게, 제 자리에서 ±18px 안을 늘 초당 20px로 오르내린다(삼각 왕복).
// 사인 왕복은 꼭짓점에서 멈칫해 0.5초 칸이 정지로 잡히므로 쓰지 않는다. 폭이 ±18px라 안전선 280~1410 안이다.
const HOOK_DRIFT = 16;
const SWAY = { amp: 18, speed: 20 } as const;
/** 0에서 출발해 +amp → -amp → 0으로 늘 같은 속도로 오가는 자리(px) */
const sway = (u: number) => {
  const q = (4 * SWAY.amp) / SWAY.speed; // 한 바퀴 3.6초
  const x = (((u / q) % 1) + 1) % 1;
  return SWAY.amp * (x < 0.25 ? 4 * x : x < 0.75 ? 2 - 4 * x : 4 * x - 4);
};
const Drift: React.FC<View & { span?: readonly [number, number]; children: React.ReactNode }> = ({ s, t, span, children }) => {
  const [a, b] = span ?? [s.from, s.to];
  const y = s.kind === 'hook' ? ((a + b) / 2 - t) * Math.min(HOOK_DRIFT, 48 / Math.max(0.001, (b - a) / 2)) : -sway(t - s.from);
  return <AbsoluteFill style={{ willChange: 'transform', transform: `translateY(${y.toFixed(3)}px) rotate(0.01deg)` }}>{children}</AbsoluteFill>;
};

// 바탕 결 — 아주 옅은 대각 선이 초당 40px로 옆으로 흐른다
const Backdrop: React.FC<{ t: number; c: string }> = ({ t, c }) => (
  <AbsoluteFill
    style={{
      backgroundImage: `repeating-linear-gradient(135deg, ${c} 0px, ${c} 1px, transparent 1px, transparent 56px)`,
      backgroundPosition: `${(t * 40).toFixed(2)}px 0px`,
    }}
  />
);

// 머리글 — 왼쪽은 브랜드, 오른쪽은 단계 표시(1단계 · 2단계 장면만). 진행 줄은 0 → 100%
const Chrome: React.FC<View> = ({ s, t }) => {
  const step = s.kind === 'step1' ? '01 / 02' : s.kind === 'step2' ? '02 / 02' : '';
  const g = stageOf(s);
  return (
    <>
      <Row top={290} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <div style={{ ...type('mono', 500, 28), letterSpacing: 4, color: g.brand }}>{BRAND}</div>
        <div style={{ ...type('mono', 300, 28), letterSpacing: 2 }}>{step}</div>
      </Row>
      <Line top={342} color={g.hair} />
      <div style={{ position: 'absolute', left: SAFE.left, top: 341, width: COL * Math.min(1, t / TOTAL), height: 2, background: g.accent }} />
    </>
  );
};

/** 켜진 칸 — 옅은 강조 바탕 · 강조 테두리 · 왼쪽 막대. breath(0~1)를 주면 바탕과 막대 빛이 미세하게 숨 쉰다 */
const Mark: React.FC<{ on: number; bar: number; color?: string; breath?: number }> = ({ on, bar, color = ACCENT, breath }) => {
  const b = breath ?? 0.5;
  const glow = breath === undefined ? 'none' : `0 0 ${(10 + 16 * b).toFixed(2)}px ${color}`;
  return (
    <>
      <div style={{ position: 'absolute', inset: 0, background: color, opacity: (0.09 + 0.06 * b) * on }} />
      <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `1px solid ${color}`, opacity: (0.7 + 0.2 * b) * on }} />
      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: bar, background: color, boxShadow: glow, opacity: 0.8 + 0.2 * b, transformOrigin: 'center top', transform: `scaleY(${on})` }} />
    </>
  );
};
/** 1.6초 주기로 0~1을 오가는 숨 */
const breathe = (t: number) => 0.5 + 0.5 * Math.sin((t * Math.PI * 2) / 1.6);

// 훅 — 앞부분(HOOK_CUT 전)은 표지와 같은 2분할 포스터(위 제목 · 아래 한국어 8단어 미니 칩과 대표 조합 카드),
// HOOK_CUT부터는 풀블리드 딥 컬러 무대 + 가운데 밝은 대형 카드의 두 번째 컷, 훅이 긴 편은 HOOK_CUT2부터
// 1단계 · 2단계 칩 띠와 대표 조합의 세 번째 컷으로 바꾼다(컷 하나 4초 이하 — timeline.ts HOOK_BOUNDS가 막는다).
const CUT_FRAMES = HOOK_BOUNDS.slice(1, -1).map((b) => Math.round(b * FPS));
/** 훅 안의 몇 번째 컷인지(0부터) — 훅이 아니면 -1 */
const hookCutOf = (s: Scene, t: number) => (s.kind === 'hook' ? CUT_FRAMES.filter((f) => Math.round(t * FPS) >= f).length : -1);
const Hook: React.FC<View> = ({ s, t }) => {
  const c = hookCutOf(s, t);
  const from = c === 0 ? 0 : CUT_FRAMES[c - 1] / FPS;
  const to = c < CUT_FRAMES.length ? CUT_FRAMES[c] / FPS : s.to;
  const chipEnd = CUT_FRAMES.length > 1 ? CUT_FRAMES[1] / FPS : s.to;
  return (
    <Drift s={s} t={t} span={[from, to]}>
      {c === 0 ? <HookPoster t={t} end={chipEnd} /> : c === 1 ? <HookCut t={t} from={from} end={chipEnd} /> : <HookCut3 t={t} from={from} />}
    </Drift>
  );
};

// 단계 — 제목 아래 표 네 줄이 해설에 맞춰 하나씩 나오고, 막 나온 줄이 다음 줄이 나올 때까지 켜져 있다(한 구성 4초 이하)
const TABLE = { top: 520, h: 186, gap: 16, koX: 372 };
const StepView: React.FC<View & { label: string; items: Pick[]; at: number[] }> = ({ s, t, label, items, at }) => {
  const mnSize = fit(items.map((x) => x.mn), TABLE.koX - 116, 46);
  const koSize = fit(items.map((x) => x.ko), COL - TABLE.koX - 28, 76);
  const meanSize = fit(items.map((x) => x.mean), COL - TABLE.koX - 28, 34);
  return (
    <Drift s={s} t={t}>
      <Row top={412} style={{ ...type('latin', 800, fit([label], COL, 68), 1.05), letterSpacing: '-0.02em', ...rise(t, s.from + 0.05) }}>{label}</Row>
      {items.map((x, k) => {
        const t0 = at[k];
        const p = interpolate(t, [t0 - 0.03, t0 + 0.3], [0, 1], { ...clamp, easing: BACK });
        const on = lit(t, [t0, k < 3 ? at[k + 1] : s.to + 1]);
        return (
          <div key={x.mn} style={{ position: 'absolute', left: SAFE.left, top: TABLE.top + k * (TABLE.h + TABLE.gap), width: COL, height: TABLE.h, opacity: Math.min(1, p * 1.5), transform: `translateX(${(1 - p) * 40}px) scale(${1 + 0.015 * on})`, transformOrigin: 'left center' }}>
            <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `1px solid ${HAIR}` }} />
            <Mark on={on} bar={8} breath={breathe(t - t0)} />
            <div style={{ position: 'absolute', inset: 0, opacity: 0.55 + 0.45 * on }}>
              <div style={{ position: 'absolute', left: 36, top: 0, bottom: 0, display: 'flex', alignItems: 'center', ...type('latin', 700, mnSize, 1.1), whiteSpace: 'nowrap' }}>{x.mn}</div>
              <div style={{ position: 'absolute', left: TABLE.koX - 64, top: 0, bottom: 0, display: 'flex', alignItems: 'center', ...type('latin', 400, 40), color: on > 0.5 ? ACCENT : DIM }}>→</div>
              <div style={{ position: 'absolute', left: TABLE.koX, right: 28, top: 30, ...type('ko', 800, koSize, 1.08), letterSpacing: '-0.03em', whiteSpace: 'nowrap' }}>{x.ko}</div>
              <div style={{ position: 'absolute', left: TABLE.koX, right: 28, top: 128, ...type('latin', 400, meanSize, 1.1), color: on > 0.5 ? WHITE : DIM, whiteSpace: 'nowrap' }}>{x.mean}</div>
            </div>
          </div>
        );
      })}
    </Drift>
  );
};
const Step1: React.FC<View> = (v) => <StepView {...v} label={STEP1} items={ROWS1} at={ROW1_AT} />;
const Step2: React.FC<View> = (v) => <StepView {...v} label={STEP2} items={ROWS2} at={ROW2_AT} />;

// 예시 — 두 조합 카드를 위아래로 두고, 해설과 한국어 소리에 맞춰 하나씩 켠다(꺼진 카드는 한 걸음 물러난다)
const EXB = { top: 450, h: 390, gap: 30 };
const EX_KO = fit([EX1.ko, EX2.ko], COL - 96, 120);
const EX_MEAN = fit([EX1.mean, EX2.mean], COL - 80, 44);
const EX_EQ = fit([EX1.eq, EX2.eq], COL - 80, 44);
const ExampleView: React.FC<View> = ({ s, t }) => {
  const exs: Example[] = [EX1, EX2];
  return (
    <Drift s={s} t={t}>
      {exs.map((x, k) => {
        const on = Math.max(...EX_ON[k].map((w) => lit(t, w)));
        return (
          <div key={x.ko} style={{ position: 'absolute', left: SAFE.left, top: EXB.top + k * (EXB.h + EXB.gap), width: COL, height: EXB.h, ...rise(t, s.from + 0.05 + k * 0.12) }}>
            <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `1px solid ${HAIR}` }} />
            <Mark on={on} bar={10} />
            <div style={{ position: 'absolute', inset: 0, opacity: 0.5 + 0.5 * on }}>
              <div style={{ position: 'absolute', left: 48, right: 32, top: 44, ...type('latin', 600, EX_EQ, 1.1), whiteSpace: 'nowrap' }}>{x.eq}</div>
              <div style={{ position: 'absolute', left: 48, right: 48, top: 124, height: 1, background: HAIR }} />
              <div style={{ position: 'absolute', left: 48, top: 152 + (120 - EX_KO) / 2, ...type('ko', 800, EX_KO, 1.05), letterSpacing: '-0.03em', whiteSpace: 'nowrap', transformOrigin: 'left center', transform: `scale(${1 + 0.03 * on + 0.05 * bump(t, EX_SAY[k], 0.6)})` }}>{x.ko}</div>
              <div style={{ position: 'absolute', left: 48, right: 32, top: 304, ...type('latin', 400, EX_MEAN, 1.1), color: on > 0.5 ? WHITE : DIM, whiteSpace: 'nowrap' }}>{x.mean}</div>
            </div>
          </div>
        );
      })}
    </Drift>
  );
};

// 끝 칸 — 위 덩이에 행동 질문과 대표 결과 배지 둘, 아래 덩이에 크림 테두리 댓글 박스와 SYNK LAB 서명. 장면 첫 순간에 한 덩이로 띄운다.
const BADGE = { w: (COL - 20) / 2, h: 128 };
const BADGE_SIZE = fit(CTA.badges, BADGE.w - 36, 60);
const CTA_SIZE = fit(pieces(CTA.act), COL, 76);
// 아래 댓글 박스 글 — 두 줄 안에 들어가는 크기(박스 아래 끝이 서명 줄 1330 위에 머문다)
const CTA_SUB_W = COL - 36 - 32 - 8 - 28 - 4;
const CTA_SUB = Math.max(34, Math.min(44, fit([CTA.sub], CTA_SUB_W * 1.8, 44)));
const Cta: React.FC<View> = ({ s, t }) => {
  const breath = 0.6 + 0.4 * Math.sin((t - s.from) * Math.PI * 1.6);
  return (
    <Drift s={s} t={t}>
      <AbsoluteFill style={rise(t, s.from)}>
        {/* 질문과 배지를 한 기둥으로 쌓아 아래(경계 70px 위)에 붙인다 — 질문 줄 수가 늘어도 배지와 겹치지 않는다 */}
        <div style={{ position: 'absolute', left: SAFE.left, width: COL, bottom: 1920 - (CTA_SPLIT - 70), display: 'flex', flexDirection: 'column', gap: 44 }}>
          <div style={{ ...type('latin', 800, CTA_SIZE, 1.06), letterSpacing: '-0.025em', color: WHITE }}>{brk(CTA.act)}</div>
          <div style={{ display: 'flex', gap: 20 }}>
            {CTA.badges.map((ko, k) => (
              <div key={ko} style={{ width: BADGE.w, height: BADGE.h, background: WHITE, color: CTA_BOTTOM, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('ko', 800, BADGE_SIZE), letterSpacing: '-0.03em', whiteSpace: 'nowrap', transform: `scale(${1 + 0.04 * bump(t, s.from + 0.35 + k * 0.25, 0.5)})` }}>{ko}</div>
            ))}
          </div>
        </div>
        <div style={{ position: 'absolute', left: SAFE.left, top: CTA_SPLIT + 70, width: COL, boxSizing: 'border-box', border: `2px solid ${CREAM}`, padding: '30px 32px 30px 36px', display: 'flex', gap: 28, alignItems: 'stretch' }}>
          <div style={{ width: 8, background: CREAM, opacity: breath, flex: 'none' }} />
          <div style={{ ...type('latin', 500, CTA_SUB, 1.2), color: WHITE, minWidth: 0 }}>{brk(CTA.sub)}</div>
        </div>
        <Row top={1330} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', color: CREAM }}>
          <div style={{ ...type('mono', 500, 30), letterSpacing: 4 }}>{BRAND}</div>
          <div style={{ ...type('mono', 500, 30) }}>{HANDLE}</div>
        </Row>
      </AbsoluteFill>
    </Drift>
  );
};

const VIEW: Record<Scene['kind'], React.FC<View>> = { hook: Hook, step1: Step1, step2: Step2, example: ExampleView, cta: Cta };

// 배경음 — 말이 나오는 동안 0.25, 말 없는 틈은 0.36(0.15초에 걸쳐 오르내림), 마지막 0.5초에 0으로 잦아든다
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

const END_SCENE = sceneOf('cta');
export const Film: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const s = sceneAt(frame);
  const Body = VIEW[s.kind];
  const g = stageOf(s);
  return (
    <AbsoluteFill style={{ backgroundColor: g.bg, color: g.fg }}>
      {s.kind === 'hook' ? (hookCutOf(s, t) > 0 ? <HookCutBg /> : <HookBg />) : s === END_SCENE ? <SplitBg at={CTA_SPLIT} top={CTA_TOP} bottom={CTA_BOTTOM} /> : null}
      <Backdrop t={t} c={g.grain} />
      <Body s={s} t={t} />
      <Chrome s={s} t={t} />
      <Sound />
    </AbsoluteFill>
  );
};
