// LAB 참여그래픽 조합표 몽골어 편 — 이미지 없이 글자와 1px 선만으로 그린다. 길이는 실측 음원에서 나온다(timeline.ts).
// 디자인 바닥선: 첫 장면(훅)은 2분할(위 48% 크림 · 에스프레소 글씨 · 경계 4px 앰버 줄 · 아래 52% 체스트넛 · 크림 글씨) → HOOK_CUT부터 풀블리드 체스트넛 + 크림 대형 카드,
// 본문은 순수 흑 #0A0A0A 한 바탕, 끝 장면은 크림 풀블리드 + 가운데 체스트넛 대형 카드(크림 글씨 · 앰버 배지) + 아래 에스프레소 테두리 댓글 박스, 1px 헤어라인, SUIT · Inter Tight 400 대 800 · DM Mono. 강조색은 켜진 줄 · 예시 칸과 진행 표시뿐.
// 움직임(정지 0%): 장면 글 층 전체가 초당 9~14px로 위로 흐르고, 위 진행 줄이 0 → 100%로 늘고, 바탕 대각 결이 초당 18px로 옆으로 흐른다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { FPS } from '../film/timeline';
import { BGM, BGM_SKIP, HOOK_CUT } from './config';
import { BRAND, CTA, EX1, EX2, HANDLE, ROWS1, ROWS2, STEP1, STEP2 } from './copy';
import type { Example, Pick } from './copy';
import { HookBg, HookCut, HookCutBg, HookPoster } from './poster';
import {
  ACCENT, BGM_LEVEL, COL, CREAM, CUES, DEEP, DIM, EX_ON, EX_SAY, HAIR, HOOK_LINE, INK, PAPER, PAPER_HAIR, PAPER_INK,
  ROW1_AT, ROW2_AT, SAFE, sceneAt, TOTAL, VOICE_WIN, WHITE,
} from './timeline';
import type { Scene } from './timeline';
import { fit, fitChip, Line, Row, type } from './ui';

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

// 훅 두 번째 컷이 시작하는 프레임
const CUT_FRAME = Math.round(HOOK_CUT * FPS);
const inHookCut = (s: Scene, t: number) => s.kind === 'hook' && Math.round(t * FPS) >= CUT_FRAME;

// 무대 색 — 훅 앞부분은 위 크림 덩이(머리글이 놓이는 곳), 훅 두 번째 컷은 체스트넛, 끝 칸은 크림, 나머지는 순수 흑.
type Stage = { bg: string; fg: string; brand: string; hair: string; accent: string; grain: string };
const DARK: Stage = { bg: INK, fg: WHITE, brand: WHITE, hair: HAIR, accent: ACCENT, grain: 'rgba(255,255,255,0.035)' };
const HOOK: Stage = { bg: PAPER, fg: PAPER_INK, brand: PAPER_INK, hair: PAPER_HAIR, accent: HOOK_LINE, grain: 'rgba(128,128,128,0.05)' };
const HOOK_CUT_STAGE: Stage = { bg: DEEP, fg: WHITE, brand: CREAM, hair: HAIR, accent: HOOK_LINE, grain: 'rgba(128,128,128,0.05)' };
const END: Stage = { bg: PAPER, fg: PAPER_INK, brand: PAPER_INK, hair: PAPER_HAIR, accent: HOOK_LINE, grain: 'rgba(128,128,128,0.05)' };
const stageOf = (s: Scene, t: number): Stage => (s.kind === 'hook' ? (inHookCut(s, t) ? HOOK_CUT_STAGE : HOOK) : s.kind === 'cta' ? END : DARK);

// 글 층 — 장면 가운데 때에 제 자리를 지나도록 위로 흐른다(정지 구간 0%). 가장 긴 장면도 ±69px 안이라 안전선 안이다.
const DRIFT: Record<Scene['kind'], number> = { hook: 12, step1: 9, step2: 11, example: 12, cta: 14 };
const Drift: React.FC<View & { children: React.ReactNode }> = ({ s, t, children }) => (
  <AbsoluteFill style={{ willChange: 'transform', transform: `translateY(${((s.from + s.to) / 2 - t) * DRIFT[s.kind]}px) rotate(0.01deg)` }}>{children}</AbsoluteFill>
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
  const g = stageOf(s, t);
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

/** 켜진 칸 — 옅은 강조 바탕 · 강조 테두리 · 왼쪽 막대 */
const Mark: React.FC<{ on: number; bar: number; color?: string }> = ({ on, bar, color = ACCENT }) => (
  <>
    <div style={{ position: 'absolute', inset: 0, background: color, opacity: 0.12 * on }} />
    <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `1px solid ${color}`, opacity: 0.8 * on }} />
    <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: bar, background: color, transformOrigin: 'center top', transform: `scaleY(${on})` }} />
  </>
);

// 훅 — 앞부분(HOOK_CUT 전)은 표지와 같은 2분할 포스터(위 몽골어 제목 · 아래 한국어 8단어 미니 칩과 대표 조합 카드),
// HOOK_CUT부터는 풀블리드 딥 컬러 무대 + 가운데 밝은 대형 카드의 두 번째 컷으로 바꾼다(한 구성 4초 이하).
const Hook: React.FC<View> = ({ s, t }) => (
  <Drift s={s} t={t}>
    {inHookCut(s, t) ? <HookCut t={t} from={CUT_FRAME / FPS} end={s.to} /> : <HookPoster t={t} end={s.to} />}
  </Drift>
);

// 단계 — 제목과 왼쪽 열(달 · 날씨)은 처음부터 놓여 있고, 한국어와 뜻은 해설이 그 줄을 읽을 때 하나씩 들어온다.
// 막 나온 줄은 다음 줄이 나올 때까지 켜져 있다(한 구성 4초 이하). 긴 뜻은 낱말에서 두 줄로 바꿔 36px 아래로 줄이지 않는다.
const TABLE = { top: 520, h: 186, gap: 16, koX: 372 };
const MN_W = TABLE.koX - 112;
const KO_W = COL - TABLE.koX - 28;
const MEAN_SIZE = 36;
const StepView: React.FC<View & { label: string; items: Pick[]; at: number[] }> = ({ s, t, label, items, at }) => {
  const mn = fitChip(items.map((x) => x.mn), MN_W, 46, 41, 46);
  const koSize = fit(items.map((x) => x.ko), KO_W, 68);
  return (
    <Drift s={s} t={t}>
      <Row top={412} style={{ ...type('latin', 800, fit([label], COL, 68), 1.05), letterSpacing: '-0.02em', ...rise(t, s.from) }}>{label}</Row>
      {items.map((x, k) => {
        const t0 = at[k] - 0.08;
        const p = interpolate(t, [t0, t0 + 0.3], [0, 1], { ...clamp, easing: BACK });
        const on = lit(t, [t0, k < 3 ? at[k + 1] - 0.08 : s.to + 1]);
        return (
          <div key={x.mn} style={{ position: 'absolute', left: SAFE.left, top: TABLE.top + k * (TABLE.h + TABLE.gap), width: COL, height: TABLE.h, ...rise(t, s.from) }}>
            <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `1px solid ${HAIR}` }} />
            <Mark on={on} bar={8} />
            <div style={{ position: 'absolute', inset: 0, opacity: 0.6 + 0.4 * on }}>
              <div style={{ position: 'absolute', left: 36, width: MN_W, top: 0, bottom: 0, display: 'flex', alignItems: 'center', ...type('latin', 700, mn.size, 1.1), whiteSpace: mn.wrap ? 'normal' : 'nowrap' }}>
                {/* 두 줄로 바꿀 때는 네 줄 모두 낱말마다 줄을 바꿔 모양을 맞춘다 */}
                <div style={{ width: mn.wrap ? 'min-content' : undefined }}>{x.mn}</div>
              </div>
              <div style={{ position: 'absolute', inset: 0, opacity: Math.min(1, Math.max(0, p * 1.5)), transform: `translateX(${(1 - p) * 40}px)` }}>
                <div style={{ position: 'absolute', left: TABLE.koX - 64, top: 0, bottom: 0, display: 'flex', alignItems: 'center', ...type('latin', 400, 40), color: on > 0.5 ? ACCENT : DIM }}>→</div>
                <div style={{ position: 'absolute', left: TABLE.koX, width: KO_W, top: 0, bottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 8 }}>
                  <div style={{ ...type('ko', 800, koSize, 1.08), letterSpacing: '-0.03em', whiteSpace: 'nowrap' }}>{x.ko}</div>
                  <div style={{ ...type('latin', 400, MEAN_SIZE, 1.1), color: on > 0.5 ? WHITE : DIM }}>{x.mean}</div>
                </div>
              </div>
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
              <div style={{ position: 'absolute', left: 48, top: 152 + (120 - EX_KO) / 2, ...type('ko', 800, EX_KO, 1.05), letterSpacing: '-0.03em', whiteSpace: 'nowrap', transformOrigin: 'left center', transform: `scale(${1 + 0.03 * on + 0.05 * bump(t, EX_SAY[k], 0.6)})` }}>{x.ko}</div>
              <div style={{ position: 'absolute', left: 48, right: 32, top: 304, ...type('latin', 400, EX_MEAN, 1.1), color: on > 0.5 ? WHITE : DIM, whiteSpace: 'nowrap' }}>{x.mean}</div>
            </div>
          </div>
        );
      })}
    </Drift>
  );
};

// 끝 칸 — 크림 풀블리드 위 가운데에 체스트넛 대형 카드(행동 질문 · 앰버 대표 결과 배지 둘), 그 아래 에스프레소 테두리 댓글 박스와 SYNK LAB 서명.
// 카드와 박스를 한 기둥으로 쌓아 위(y 430)부터 놓는다 — 질문 줄 수가 늘어도 서로 겹치지 않는다. 장면 첫 순간에 한 덩이로 띄운다.
const END_CARD = { top: 430, pad: 44 };
const END_IN = COL - END_CARD.pad * 2;
const BADGE = { w: (END_IN - 20) / 2, h: 124 };
const BADGE_SIZE = fit(CTA.badges, BADGE.w - 36, 58);
// 행동 질문은 두 문장(물음 · 할 일)을 따로 쌓는다 — 물음은 한 줄로 앉히고(「таарсан бэ?」만 끊겨 남지 않게), 할 일은 같은 크기로 이어 쓴다. 글은 그대로다.
const CTA_LINES = CTA.act.split(/(?<=\?) /);
const CTA_SIZE = Math.min(fit([CTA_LINES[0]], END_IN, 70), fit(CTA_LINES.slice(1).join(' ').split(' '), END_IN, 70));
const Cta: React.FC<View> = ({ s, t }) => {
  const breath = 0.6 + 0.4 * Math.sin((t - s.from) * Math.PI * 1.6);
  return (
    <Drift s={s} t={t}>
      <AbsoluteFill style={rise(t, s.from)}>
        <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: END_CARD.top, display: 'flex', flexDirection: 'column', gap: 40 }}>
          <div style={{ background: DEEP, padding: END_CARD.pad, display: 'flex', flexDirection: 'column', gap: 40, borderTop: `10px solid ${HOOK_LINE}` }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {CTA_LINES.map((line, k) => (
                <div key={line} style={{ ...type('latin', 800, CTA_SIZE, 1.1), letterSpacing: '-0.02em', textWrap: 'balance', whiteSpace: k ? 'pre-wrap' : 'nowrap', color: k ? CREAM : WHITE }}>{line}</div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 20 }}>
              {CTA.badges.map((ko, k) => (
                <div key={ko} style={{ width: BADGE.w, height: BADGE.h, background: HOOK_LINE, color: PAPER_INK, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('ko', 800, BADGE_SIZE), letterSpacing: '-0.03em', whiteSpace: 'nowrap', transform: `scale(${1 + 0.04 * bump(t, s.from + 0.35 + k * 0.25, 0.5)})` }}>{ko}</div>
              ))}
            </div>
          </div>
          <div style={{ boxSizing: 'border-box', border: `2px solid ${PAPER_INK}`, padding: '30px 32px 30px 36px', display: 'flex', gap: 28, alignItems: 'stretch' }}>
            <div style={{ width: 8, background: HOOK_LINE, opacity: breath, flex: 'none' }} />
            <div style={{ ...type('latin', 600, 44, 1.2), textWrap: 'balance', color: PAPER_INK }}>{CTA.sub}</div>
          </div>
        </div>
        <Row top={1330} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', color: PAPER_INK }}>
          <div style={{ ...type('mono', 500, 30), letterSpacing: 4 }}>{BRAND}</div>
          <div style={{ ...type('mono', 500, 30) }}>{HANDLE}</div>
        </Row>
      </AbsoluteFill>
    </Drift>
  );
};

const VIEW: Record<Scene['kind'], React.FC<View>> = { hook: Hook, step1: Step1, step2: Step2, example: ExampleView, cta: Cta };

// 배경음 — 말이 나오는 동안 0.19, 말 없는 틈은 0.30(0.15초에 걸쳐 오르내림), 마지막 0.5초에 0으로 잦아든다
const voiceOn = (t: number) => Math.max(0, ...VOICE_WIN.map(([a, b]) => ramp(t, a - 0.15, 0.15) * (1 - ramp(t, b, 0.2))));
const bgmVolume = (frame: number) => {
  const t = frame / FPS;
  const v = BGM_LEVEL.rest + (BGM_LEVEL.voice - BGM_LEVEL.rest) * voiceOn(t);
  return v * interpolate(t, [TOTAL - 0.5, TOTAL], [1, 0], clamp);
};

// 곡 안 빈 마디(원곡 28.80~30.05초, 1.25초 멈춤)를 건너뛴다 — 타격에서 다음 타격으로 바로 잇는다(음악층 꺼짐 0)
const SKIP_F = Math.round(BGM_SKIP.at * FPS);
const RESUME_F = Math.round(BGM_SKIP.resume * FPS);
const Sound: React.FC = () => (
  <>
    <Sequence from={0} durationInFrames={SKIP_F} layout="none">
      <Audio src={staticFile(BGM)} trimBefore={0} volume={bgmVolume} />
    </Sequence>
    <Sequence from={SKIP_F} layout="none">
      <Audio src={staticFile(BGM)} trimBefore={RESUME_F} volume={(f) => bgmVolume(f + SKIP_F)} />
    </Sequence>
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
  const g = stageOf(s, t);
  return (
    <AbsoluteFill style={{ backgroundColor: g.bg, color: g.fg }}>
      {s.kind === 'hook' ? (inHookCut(s, t) ? <HookCutBg /> : <HookBg />) : null}
      <Backdrop t={t} c={g.grain} />
      <Body s={s} t={t} />
      <Chrome s={s} t={t} />
      <Sound />
    </AbsoluteFill>
  );
};
