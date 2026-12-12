// LAB 참여그래픽 「계절 + 음료로 짓는 한국어 성격 별명」 몽골어 29.4초 — 이미지 없이 글자와 1px 선만으로 그린다.
// 디자인 바닥선: 첫 장면(훅)은 위 순흑 #0B0B0D · 아래 종이 #FAF8F4 2분할에 4px 레드 #D93829 경계, 본문은 순수 흑 #0A0A0A 한 바탕, 끝 장면은 위 딥 레드 #B5231B · 아래 순흑 2분할, 순백 글, 1px 헤어라인, SUIT · Inter Tight 400 대 800 · DM Mono. 포인트 코랄은 켜진 카드 · 예시 칸과 진행 표시뿐.
// 움직임(정지 0%): 장면 글 층 전체가 초당 15~16px로 위로 흐르고, 위 진행 줄이 0 → 100%로 늘고, 바탕 대각 결이 초당 18px로 옆으로 흐른다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { FPS } from '../film/timeline';
import { BGM, BGM_FADE, BGM_VOL, CUES, EX_ON, EX_SAY, POP1, POP2 } from './config';
import { BRAND, CTA, DRINKS, EX1, EX2, HANDLE, SEASONS, STEP1, STEP2 } from './copy';
import type { Example, Pick } from './copy';
import { HookBg, HookPoster, SplitBg } from './poster';
import { ACCENT, COL, CREAM, CTA_RED, CTA_SPLIT, DIM, HAIR, INK, SAFE, sceneAt, SPLIT_INK, SPLIT_RED, TOTAL, WHITE } from './timeline';
import type { Scene } from './timeline';
import { Line, Row, type } from './ui';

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

// 무대 색 — 훅은 흑 · 종이 2분할, 끝 칸은 레드 · 흑 2분할, 나머지는 순수 흑. 머리글(브랜드 · 선 · 진행 줄)은 늘 위 덩이 위에 놓인다.
type Stage = { bg: string; fg: string; brand: string; hair: string; accent: string; grain: string };
const DARK: Stage = { bg: INK, fg: WHITE, brand: WHITE, hair: HAIR, accent: ACCENT, grain: 'rgba(255,255,255,0.035)' };
const HOOK: Stage = { bg: SPLIT_INK, fg: WHITE, brand: CREAM, hair: HAIR, accent: SPLIT_RED, grain: 'rgba(128,128,128,0.05)' };
const END: Stage = { bg: SPLIT_INK, fg: WHITE, brand: WHITE, hair: 'rgba(255,255,255,0.34)', accent: WHITE, grain: 'rgba(128,128,128,0.05)' };
const stageOf = (s: Scene): Stage => (s.kind === 'hook' ? HOOK : s.kind === 'cta' ? END : DARK);

// 글 층 — 장면 가운데 때에 제 자리를 지나도록 위로 흐른다(정지 구간 0%). 가장 긴 예시 장면(10.4초 × 15px)도 ±78px라 안전선 안이다.
const DRIFT: Record<Scene['kind'], number> = { hook: 16, step1: 16, step2: 16, example: 15, cta: 16 };
const Drift: React.FC<View & { children: React.ReactNode }> = ({ s, t, children }) => (
  <AbsoluteFill style={{ willChange: 'transform', transform: `translateY(${((s.from + s.to) / 2 - t) * DRIFT[s.kind]}px) rotate(0.01deg)` }}>{children}</AbsoluteFill>
);

// 바탕 결 — 아주 옅은 대각 선이 초당 18px로 옆으로 흐른다
const Backdrop: React.FC<{ t: number; c: string }> = ({ t, c }) => {
  return (
    <AbsoluteFill
      style={{
        backgroundImage: `repeating-linear-gradient(135deg, ${c} 0px, ${c} 1px, transparent 1px, transparent 56px)`,
        backgroundPosition: `${(t * 18).toFixed(2)}px 0px`,
      }}
    />
  );
};

// 머리글 — 왼쪽은 브랜드, 오른쪽은 단계 표시(1단계 · 2단계 장면만). 진행 줄은 코랄로 0 → 100%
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

/** 켜진 칸 — 옅은 코랄 바탕 · 코랄 테두리 · 왼쪽 막대 */
const Mark: React.FC<{ on: number; bar: number; color?: string }> = ({ on, bar, color = ACCENT }) => (
  <>
    <div style={{ position: 'absolute', inset: 0, background: color, opacity: 0.12 * on }} />
    <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `1px solid ${color}`, opacity: 0.7 * on }} />
    <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: bar, background: color, transformOrigin: 'center top', transform: `scaleY(${on})` }} />
  </>
);

// 훅 — 위 순흑 덩이에 몽골어 제목, 아래 종이 덩이에 한국어 8단어 미리보기(줄마다 한 칸씩 훑어 켠다)와 대표 조합 카드
const Hook: React.FC<View> = ({ s, t }) => (
  <Drift s={s} t={t}>
    <HookPoster t={t} />
  </Drift>
);

// 단계 — 제목 아래 2 × 2 카드가 pop 소리마다 하나씩 튀어나오고, 나온 카드는 잠깐 켜졌다가 숨 쉰다
const GRID = { top: 530, w: (COL - 20) / 2, h: 380, gap: 20 };
const StepView: React.FC<View & { label: string; items: Pick[]; pops: number[] }> = ({ s, t, label, items, pops }) => (
  <Drift s={s} t={t}>
    <Row top={412} style={{ ...type('latin', 800, 68, 1.05), letterSpacing: '-0.02em', ...rise(t, s.from + 0.05) }}>{label}</Row>
    {items.map((x, k) => {
      const t0 = pops[k] / FPS;
      const p = interpolate(t, [t0 - 0.03, t0 + 0.3], [0, 1], { ...clamp, easing: BACK });
      const breathe = 1 + 0.01 * Math.sin((t - t0) * Math.PI * 1.3 + k);
      return (
        <div key={x.mn} style={{ position: 'absolute', left: SAFE.left + (k % 2) * (GRID.w + GRID.gap), top: GRID.top + Math.floor(k / 2) * (GRID.h + GRID.gap), width: GRID.w, height: GRID.h, opacity: Math.min(1, p * 1.5), transform: `scale(${(0.7 + 0.3 * p) * breathe})` }}>
          <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `1px solid ${HAIR}` }} />
          <Mark on={lit(t, [t0, t0 + 0.6])} bar={8} />
          <div style={{ position: 'absolute', left: 32, right: 24, top: 36, ...type('latin', 700, 40, 1.1), whiteSpace: 'nowrap' }}>{x.mn}</div>
          <div style={{ position: 'absolute', left: 32, right: 32, top: 106, height: 1, background: HAIR }} />
          <div style={{ position: 'absolute', left: 0, right: 0, top: 150, textAlign: 'center', ...type('ko', 800, 104, 1.05), letterSpacing: '-0.03em', whiteSpace: 'nowrap' }}>{x.ko}</div>
          <div style={{ position: 'absolute', left: 0, right: 0, top: 302, textAlign: 'center', ...type('latin', 400, 36, 1.1), color: DIM, whiteSpace: 'nowrap' }}>{x.mean}</div>
        </div>
      );
    })}
  </Drift>
);
const Step1: React.FC<View> = (v) => <StepView {...v} label={STEP1} items={SEASONS} pops={POP1} />;
const Step2: React.FC<View> = (v) => <StepView {...v} label={STEP2} items={DRINKS} pops={POP2} />;

// 예시 — 두 조합 카드를 위아래로 두고, 해설과 한국어 소리에 맞춰 하나씩 켠다(꺼진 카드는 한 걸음 물러난다)
const EXB = { top: 450, h: 390, gap: 30 };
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
              <div style={{ position: 'absolute', left: 48, right: 32, top: 44, ...type('latin', 600, 44, 1.1), whiteSpace: 'nowrap' }}>{x.eq}</div>
              <div style={{ position: 'absolute', left: 48, right: 48, top: 124, height: 1, background: HAIR }} />
              <div style={{ position: 'absolute', left: 48, top: 152, ...type('ko', 800, 120, 1.05), letterSpacing: '-0.03em', whiteSpace: 'nowrap', transformOrigin: 'left center', transform: `scale(${1 + 0.03 * on + 0.05 * bump(t, EX_SAY[k], 0.6)})` }}>{x.ko}</div>
              <div style={{ position: 'absolute', left: 48, right: 32, top: 304, ...type('latin', 400, 44, 1.1), color: on > 0.5 ? WHITE : DIM, whiteSpace: 'nowrap' }}>{x.mean}</div>
            </div>
          </div>
        );
      })}
    </Drift>
  );
};

// 끝 칸 — 위 딥 레드 덩이에 행동 질문과 대표 결과 배지 둘, 아래 순흑 덩이에 크림 테두리 댓글 미리보기와 SYNK LAB 서명. 장면 첫 순간에 한 덩이로 띄운다.
const Cta: React.FC<View> = ({ s, t }) => {
  const breath = 0.6 + 0.4 * Math.sin((t - s.from) * Math.PI * 1.6);
  const badge = { w: (COL - 20) / 2, h: 128 };
  return (
    <Drift s={s} t={t}>
      <AbsoluteFill style={rise(t, s.from)}>
        <Row top={420} style={{ ...type('latin', 800, 84, 1.06), letterSpacing: '-0.025em', color: WHITE }}>{CTA.act}</Row>
        {[EX1, EX2].map((x, k) => (
          <div key={x.ko} style={{ position: 'absolute', left: SAFE.left + k * (badge.w + 20), top: 770, width: badge.w, height: badge.h, background: WHITE, color: SPLIT_INK, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('ko', 800, 60), letterSpacing: '-0.03em', whiteSpace: 'nowrap', transform: `scale(${1 + 0.04 * bump(t, s.from + 0.35 + k * 0.25, 0.5)})` }}>{x.ko}</div>
        ))}
        <div style={{ position: 'absolute', left: SAFE.left, top: 1110, width: COL, boxSizing: 'border-box', border: `2px solid ${CREAM}`, padding: '30px 32px 30px 36px', display: 'flex', gap: 28, alignItems: 'stretch' }}>
          <div style={{ width: 8, background: CREAM, opacity: breath, flex: 'none' }} />
          <div style={{ ...type('latin', 500, 44, 1.2), color: WHITE }}>{CTA.sub}</div>
        </div>
        <Row top={1316} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', color: CREAM }}>
          <div style={{ ...type('mono', 500, 30), letterSpacing: 4 }}>{BRAND}</div>
          <div style={{ ...type('mono', 500, 30) }}>{HANDLE}</div>
        </Row>
      </AbsoluteFill>
    </Drift>
  );
};

const VIEW: Record<Scene['kind'], React.FC<View>> = { hook: Hook, step1: Step1, step2: Step2, example: ExampleView, cta: Cta };

const bgmVolume = (frame: number) => BGM_VOL * interpolate(frame / FPS, BGM_FADE, [1, 0], clamp);

const Sound: React.FC = () => (
  <>
    <Audio src={staticFile(BGM)} trimBefore={0} volume={bgmVolume} />
    {CUES.map((c) => (
      <Sequence key={`${c.file}@${c.from}`} from={c.from} layout="none"><Audio src={staticFile(c.file)} volume={c.vol} /></Sequence>
    ))}
  </>
);

export const Film: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const s = sceneAt(frame);
  const Body = VIEW[s.kind];
  const g = stageOf(s);
  return (
    <AbsoluteFill style={{ backgroundColor: g.bg, color: g.fg }}>
      {s.kind === 'hook' ? <HookBg /> : s.kind === 'cta' ? <SplitBg at={CTA_SPLIT} top={CTA_RED} bottom={SPLIT_INK} /> : null}
      <Backdrop t={t} c={g.grain} />
      <Body s={s} t={t} />
      <Chrome s={s} t={t} />
      <Sound />
    </AbsoluteFill>
  );
};
