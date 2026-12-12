// LAB 참여그래픽 「생일 끝자리 + 여행 스타일로 고르는 서울 동네」 몽골어 37.3초 — 이미지 없이 글자 · 1px 선 · 카드만으로 그린다.
// 무대: 훅(위 코발트 · 아래 쿨 화이트 2분할, 표지와 같음 → 2.8초부터 풀블리드 코발트 + 쿨 화이트 대형 카드) → 1단계 쿨 화이트 → 2단계 코발트 → 예시 쿨 화이트 → 끝(위 딥 틸 · 아래 코발트 2분할). 포인트 코랄은 켜진 줄 · 예시 칸과 진행 표시뿐.
// 움직임(정지 0%): 장면 글 층이 세모 물결(초당 15px, ±24px)로 쉬지 않고 오르내리고, 위 진행 줄이 0 → 100%로 늘고, 바탕 대각 결이 초당 18px로 옆으로 흐른다.
// 한 구성 4초 이하: 표 줄은 말에 맞춰 하나씩 튀어나오고, 예시 칸은 22.65 · 25.70 · 29.39 · 30.69초에 켜짐이 넘어간다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { FPS, fr } from '../film/timeline';
import { BGM, BGM_REST, BGM_SPEAK, BGM_TAIL, CUES, EX_ON, EX_SAY, HOOK_CUT, POP1, POP2, VO } from './config';
import { ARROW, BRAND, CTA, DIGITS, EX1, EX2, HANDLE, PLACES, STEP1, STEP2 } from './copy';
import type { Example, Pick } from './copy';
import { HookBg, HookCut, HookCutBg, HookPoster, SplitBg } from './poster';
import { COBALT, COL, COOL_WHITE, CORAL, CREAM, CTA_SPLIT, DEEP_TEAL, driftY, NAVY_INK, SAFE, sceneAt, TOTAL, WHITE } from './timeline';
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
const SPEECH = VO.map((c) => [c.at, c.at + c.sec] as const);

type View = { s: Scene; t: number };

// 무대 색 — 머리글(브랜드 · 선 · 진행 줄)은 늘 위 덩이 위에 놓인다
type Stage = { bg: string; fg: string; brand: string; hair: string; dim: string; accent: string; grain: string; card: string };
const LIGHT: Stage = { bg: COOL_WHITE, fg: NAVY_INK, brand: COBALT, hair: 'rgba(19,56,158,0.2)', dim: 'rgba(14,26,51,0.58)', accent: CORAL, grain: 'rgba(19,56,158,0.04)', card: WHITE };
const BLUE: Stage = { bg: COBALT, fg: WHITE, brand: CREAM, hair: 'rgba(255,255,255,0.26)', dim: 'rgba(255,255,255,0.7)', accent: CORAL, grain: 'rgba(255,255,255,0.04)', card: 'rgba(255,255,255,0.06)' };
const HOOK: Stage = { ...BLUE, grain: 'rgba(128,128,128,0.05)' };
const END: Stage = { ...BLUE, bg: DEEP_TEAL, brand: WHITE, hair: 'rgba(255,255,255,0.34)', accent: CREAM, grain: 'rgba(128,128,128,0.05)' };
const stageOf = (s: Scene): Stage => (s.kind === 'hook' ? HOOK : s.kind === 'cta' ? END : s.kind === 'step2' ? BLUE : LIGHT);

// 글 층 — 세모 물결로 쉬지 않고 오르내린다
const Drift: React.FC<View & { children: React.ReactNode }> = ({ s, t, children }) => (
  <AbsoluteFill style={{ willChange: 'transform', transform: `translateY(${driftY(t, s.from)}px) rotate(0.01deg)` }}>{children}</AbsoluteFill>
);

// 바탕 결 — 아주 옅은 대각 선이 초당 18px로 옆으로 흐른다
const Backdrop: React.FC<{ t: number; c: string }> = ({ t, c }) => (
  <AbsoluteFill
    style={{
      backgroundImage: `repeating-linear-gradient(135deg, ${c} 0px, ${c} 1px, transparent 1px, transparent 56px)`,
      backgroundPosition: `${(t * 18).toFixed(2)}px 0px`,
    }}
  />
);

// 머리글 — 왼쪽은 브랜드, 오른쪽은 단계 표시(1단계 · 2단계 장면만). 진행 줄은 0 → 100%
const Chrome: React.FC<View> = ({ s, t }) => {
  const step = s.kind === 'step1' ? '01 / 02' : s.kind === 'step2' ? '02 / 02' : '';
  const g = stageOf(s);
  return (
    <>
      <Row top={290} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', color: g.fg }}>
        <div style={{ ...type('mono', 500, 28), letterSpacing: 4, color: g.brand }}>{BRAND}</div>
        <div style={{ ...type('mono', 300, 28), letterSpacing: 2 }}>{step}</div>
      </Row>
      <Line top={342} color={g.hair} />
      <div style={{ position: 'absolute', left: SAFE.left, top: 341, width: COL * Math.min(1, t / TOTAL), height: 3, background: g.accent }} />
    </>
  );
};

/** 켜진 칸 — 옅은 코랄 바탕 · 코랄 테두리 · 왼쪽 막대 */
const Mark: React.FC<{ on: number; bar: number; color?: string }> = ({ on, bar, color = CORAL }) => (
  <>
    <div style={{ position: 'absolute', inset: 0, background: color, opacity: 0.12 * on }} />
    <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `2px solid ${color}`, opacity: 0.85 * on }} />
    <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: bar, background: color, transformOrigin: 'center top', transform: `scaleY(${on})` }} />
  </>
);

// 훅 — 앞부분(HOOK_CUT 전)은 표지와 같은 2분할 포스터, HOOK_CUT부터는 풀블리드 코발트 + 쿨 화이트 대형 카드의 두 번째 컷(한 구성 4초 이하)
const CUT_FRAME = fr(HOOK_CUT);
const inHookCut = (s: Scene, t: number) => s.kind === 'hook' && Math.round(t * FPS) >= CUT_FRAME;
const Hook: React.FC<View> = ({ s, t }) => (
  <Drift s={s} t={t}>
    {inHookCut(s, t) ? <HookCut t={t} from={CUT_FRAME / FPS} /> : <HookPoster t={t} />}
  </Drift>
);

// 표 — 제목 410(두 줄 ~542) · 줄 넷 600부터 194씩(끝 1362, 물결 ±24 넣어도 1386). 빈 줄 틀이 먼저 깔리고 말에 맞춰 줄 내용이 하나씩 튀어나온다.
const TABLE = { top: 600, h: 180, gap: 14, keyW: 300, arrowW: 70 };
const StepView: React.FC<View & { label: string; items: Pick[]; pops: number[] }> = ({ s, t, label, items, pops }) => {
  const g = stageOf(s);
  return (
    <Drift s={s} t={t}>
      <Row top={410} style={{ ...type('latin', 800, 58, 1.1), letterSpacing: '-0.02em', color: g.fg, ...rise(t, s.from + 0.05) }}>{label}</Row>
      {items.map((x, k) => {
        const t0 = pops[k];
        const p = interpolate(t, [t0 - 0.03, t0 + 0.3], [0, 1], { ...clamp, easing: BACK });
        const breathe = 1 + 0.008 * Math.sin((t - t0) * Math.PI * 1.3 + k);
        const top = TABLE.top + k * (TABLE.h + TABLE.gap);
        return (
          <div key={x.key} style={{ position: 'absolute', left: SAFE.left, top, width: COL, height: TABLE.h, ...rise(t, s.from + 0.25 + k * 0.06) }}>
            <div style={{ position: 'absolute', inset: 0, background: g.card, boxSizing: 'border-box', border: `1px solid ${g.hair}` }} />
            <div style={{ position: 'absolute', inset: 0, opacity: Math.min(1, p * 1.5), transform: `scale(${(0.86 + 0.14 * p) * (p >= 1 ? breathe : 1)})` }}>
              <Mark on={lit(t, [t0, t0 + 0.8])} bar={8} />
              <div style={{ position: 'absolute', left: 36, top: 0, bottom: 0, width: TABLE.keyW - 36, display: 'flex', alignItems: 'center', ...type('latin', 700, 40, 1.12), color: g.fg }}>{x.key}</div>
              <div style={{ position: 'absolute', left: TABLE.keyW, top: 0, bottom: 0, width: TABLE.arrowW, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('latin', 300, 48), color: g.dim }}>{ARROW}</div>
              <div style={{ position: 'absolute', left: TABLE.keyW + TABLE.arrowW + 10, right: 28, top: 0, bottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 10 }}>
                <div style={{ ...type('ko', 800, 72, 1.05), letterSpacing: '-0.03em', color: g.fg, whiteSpace: 'nowrap' }}>{x.ko}</div>
                <div style={{ ...type('latin', 400, 30, 1.15), color: g.dim }}>{x.mean}</div>
              </div>
            </div>
          </div>
        );
      })}
    </Drift>
  );
};
const Step1: React.FC<View> = (v) => <StepView {...v} label={STEP1} items={DIGITS} pops={POP1} />;
const Step2: React.FC<View> = (v) => <StepView {...v} label={STEP2} items={PLACES} pops={POP2} />;

// 예시 — 두 조합 카드를 위아래로 두고(450~840 · 870~1260, 물결 ±24 넣어도 1284), 해설과 한국어 소리에 맞춰 하나씩 켠다(꺼진 카드는 한 걸음 물러난다)
const EXB = { top: 450, h: 390, gap: 30 };
const ExampleView: React.FC<View> = ({ s, t }) => {
  const g = stageOf(s);
  const exs: Example[] = [EX1, EX2];
  return (
    <Drift s={s} t={t}>
      {exs.map((x, k) => {
        const on = Math.max(...EX_ON[k].map((w) => lit(t, w)));
        return (
          <div key={x.ko} style={{ position: 'absolute', left: SAFE.left, top: EXB.top + k * (EXB.h + EXB.gap), width: COL, height: EXB.h, ...rise(t, s.from + 0.05 + k * 0.12) }}>
            <div style={{ position: 'absolute', inset: 0, background: g.card, boxSizing: 'border-box', border: `1px solid ${g.hair}` }} />
            <Mark on={on} bar={10} />
            <div style={{ position: 'absolute', inset: 0, opacity: 0.45 + 0.55 * on, color: g.fg }}>
              <div style={{ position: 'absolute', left: 48, right: 32, top: 44, ...type('latin', 600, 44, 1.1), whiteSpace: 'nowrap' }}>{x.eq}</div>
              <div style={{ position: 'absolute', left: 48, right: 48, top: 124, height: 1, background: g.hair }} />
              <div style={{ position: 'absolute', left: 48, top: 156, ...type('ko', 800, 104, 1.05), letterSpacing: '-0.03em', whiteSpace: 'nowrap', transformOrigin: 'left center', transform: `scale(${1 + 0.03 * on + 0.05 * bump(t, EX_SAY[k], 0.6)})` }}>{x.ko}</div>
              <div style={{ position: 'absolute', left: 48, right: 32, top: 300, ...type('latin', 400, 44, 1.1), color: on > 0.5 ? CORAL : g.dim, whiteSpace: 'nowrap' }}>{x.mean}</div>
            </div>
          </div>
        );
      })}
    </Drift>
  );
};

// 끝 칸 — 위 딥 틸 덩이에 흰 큰 질문과 대표 결과 배지 둘, 아래 코발트 덩이에 크림 테두리 댓글 박스와 SYNK LAB / @synk.mn. 장면 첫 순간에 한 덩이로 띄운다.
const Cta: React.FC<View> = ({ s, t }) => {
  const breath = 0.6 + 0.4 * Math.sin((t - s.from) * Math.PI * 1.6);
  const badge = { w: (COL - 20) / 2, h: 128 };
  return (
    <Drift s={s} t={t}>
      <AbsoluteFill style={rise(t, s.from)}>
        <Row top={420} style={{ ...type('latin', 800, 76, 1.06), letterSpacing: '-0.025em', color: WHITE }}>{CTA.act}</Row>
        {CTA.badges.map((b, k) => (
          <div key={b} style={{ position: 'absolute', left: SAFE.left + k * (badge.w + 20), top: 770, width: badge.w, height: badge.h, background: WHITE, color: DEEP_TEAL, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('ko', 800, 56), letterSpacing: '-0.03em', whiteSpace: 'nowrap', transform: `scale(${1 + 0.04 * bump(t, s.from + 0.35 + k * 0.25, 0.5)})` }}>{b}</div>
        ))}
        <div style={{ position: 'absolute', left: SAFE.left, top: 1110, width: COL, boxSizing: 'border-box', border: `2px solid ${CREAM}`, padding: '30px 32px 30px 36px', display: 'flex', gap: 28, alignItems: 'stretch' }}>
          <div style={{ width: 8, background: CREAM, opacity: breath, flex: 'none' }} />
          <div style={{ ...type('latin', 500, 44, 1.2), color: WHITE }}>{CTA.sub}</div>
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

// 배경음 세기 — 목소리 동안 0.19, 쉬는 동안 0.30(0.15초로 부드럽게 넘김), 끝 0.6초는 0.6배까지만 낮춘다(꺼짐 없음)
const bgmVolume = (t: number) => {
  let speak = 0;
  for (const [a, b] of SPEECH) speak = Math.max(speak, interpolate(t, [a - 0.15, a, b, b + 0.15], [0, 1, 1, 0], clamp));
  const base = BGM_REST - (BGM_REST - BGM_SPEAK) * speak;
  return base * interpolate(t, [TOTAL - BGM_TAIL.sec, TOTAL], [1, BGM_TAIL.to], clamp);
};

const Sound: React.FC = () => (
  <>
    <Audio src={staticFile(BGM)} volume={(f) => bgmVolume(f / FPS)} />
    {CUES.map((c) => (
      <Sequence key={`${c.file}@${c.at}`} from={fr(c.at)} layout="none"><Audio src={staticFile(c.file)} volume={c.vol} /></Sequence>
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
      {s.kind === 'hook' ? (inHookCut(s, t) ? <HookCutBg /> : <HookBg />) : s.kind === 'cta' ? <SplitBg at={CTA_SPLIT} top={DEEP_TEAL} bottom={COBALT} /> : null}
      <Backdrop t={t} c={g.grain} />
      <Body s={s} t={t} />
      <Chrome s={s} t={t} />
      <Sound />
    </AbsoluteFill>
  );
};
