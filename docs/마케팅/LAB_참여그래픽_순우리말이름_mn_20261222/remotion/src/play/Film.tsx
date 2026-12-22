// LAB 참여그래픽 조합표 몽골어 편 — 이미지 없이 글자와 1px 선만으로 그린다. 길이는 실측 음원에서 나온다(timeline.ts).
// 디자인 바닥선: 첫 장면(훅)은 위에 제목, 아래에 성과 이름 돌림판(Reel.tsx — 0초부터 돌다 1.05초 · 1.65초에 멎는다), 본문은 짙은 남색 한 바탕,
// 끝 장면은 편 색 2분할(위 54% · 아래 46%), 순백 글, 1px 헤어라인, SUIT · Inter Tight 400 대 800 · DM Mono. 강조색은 켜진 줄 · 예시 칸과 진행 표시뿐.
// 움직임(정지 0%): 장면 글 층 전체가 초당 9~14px로 위로 흐르고, 위 진행 줄이 0 → 100%로 늘고, 바탕 대각 결이 초당 18px로 옆으로 흐른다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { FPS } from '../film/timeline';
import { BGM } from './config';
import { BRAND, CTA, EX1, EX2, HANDLE, ROWS1, ROWS2, STEP1, STEP2 } from './copy';
import type { Example, Icon, Pick } from './copy';
import { MeaningIcon } from './icon';
import { SplitBg } from './poster';
import { ReelHook } from './Reel';
import {
  ACCENT, BGM_LEVEL, COL, CREAM, CTA_BOTTOM, CTA_SPLIT, CTA_TOP, CUES, DIM, EX_ON, EX_SAY, HAIR, HOOK_LINE, HOOK_TOP, INK,
  ROW1_AT, ROW2_AT, SAFE, sceneAt, sceneOf, TOTAL, VOICE_WIN, WHITE,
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

// 무대 색 — 훅과 끝 칸은 편 색 2분할, 나머지는 순수 흑. 머리글(브랜드 · 선 · 진행 줄)은 늘 위 덩이 위에 놓인다.
type Stage = { bg: string; fg: string; brand: string; hair: string; accent: string; grain: string };
const DARK: Stage = { bg: INK, fg: WHITE, brand: WHITE, hair: HAIR, accent: ACCENT, grain: 'rgba(255,255,255,0.035)' };
const HOOK: Stage = { bg: HOOK_TOP, fg: WHITE, brand: CREAM, hair: HAIR, accent: HOOK_LINE, grain: 'rgba(128,128,128,0.05)' };
const END: Stage = { bg: CTA_BOTTOM, fg: WHITE, brand: WHITE, hair: 'rgba(255,255,255,0.34)', accent: WHITE, grain: 'rgba(128,128,128,0.05)' };
const stageOf = (s: Scene): Stage => (s.kind === 'hook' ? HOOK : s.kind === 'cta' ? END : DARK);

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

/** 켜진 칸 — 옅은 강조 바탕 · 강조 테두리 · 왼쪽 막대 */
const Mark: React.FC<{ on: number; bar: number; color?: string }> = ({ on, bar, color = ACCENT }) => (
  <>
    <div style={{ position: 'absolute', inset: 0, background: color, opacity: 0.12 * on }} />
    <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `1px solid ${color}`, opacity: 0.8 * on }} />
    <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: bar, background: color, transformOrigin: 'center top', transform: `scaleY(${on})` }} />
  </>
);

// 훅 — 위 몽골어 제목, 아래 성과 이름 돌림판. 제목만 천천히 흐르고 돌림판은 제자리에서 돈다.
const Hook: React.FC<View> = ({ s, t }) => <ReelHook t={t} drift={((s.from + s.to) / 2 - t) * DRIFT.hook} />;

// 아래 안전선(1410) 밖은 글을 두지 않는 자리라, 지금 켜진 뜻의 큰 그림이나 성 글자(잘리지 않는 크기)를 깐다. 바뀔 때마다 아래에서 떠오른다.
const Ground: React.FC<{ t: number; t0: number; icon?: Icon; glyph?: string }> = ({ t, t0, icon, glyph }) => {
  const p = ramp(t, t0, 0.5);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 1436, bottom: 0, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 190, top: 20, width: 700, opacity: 0.94 * p, transform: `translateY(${(1 - p) * 220 - (t - t0) * 7}px) rotate(0.01deg)` }}>
        {icon ? <MeaningIcon kind={icon} size={700} t={t * 0.7} /> : <div style={{ ...type('ko', 800, 430, 1), textAlign: 'center', color: ACCENT }}>{glyph}</div>}
      </div>
    </div>
  );
};

// 해설이 첫 줄을 읽기 전 — 고를 네 값(성 글자나 뜻 그림)을 아래에 나란히 늘어놓는다. 첫 줄이 켜지면 그 값의 큰 그림에 자리를 내준다.
const Lineup: React.FC<{ t: number; from: number; to: number; items: readonly Pick[] }> = ({ t, from, to, items }) => (
  <>
    {items.map((x, k) => {
      const p = interpolate(t, [from + k * 0.1, from + 0.42 + k * 0.1], [0, 1], { ...clamp, easing: BACK });
      return (
        <div key={x.mn} style={{ position: 'absolute', left: 60 + k * 245, top: 1516, width: 216, textAlign: 'center', opacity: Math.min(1, p * 1.6) * (1 - ramp(t, to - 0.12, 0.16)), transform: `translateY(${(1 - p) * 150 + 12 * Math.sin((t - from) * 2.4 + k * 1.1)}px)` }}>
          {x.icon ? <MeaningIcon kind={x.icon} size={204} t={t + k} /> : <div style={{ ...type('ko', 800, 176, 1.1), color: ACCENT }}>{x.ko}</div>}
        </div>
      );
    })}
  </>
);
// 단계 — 표는 처음부터 옅게 다 놓여 있어 제 달과 날을 바로 찾을 수 있고, 해설이 그 줄을 읽을 때 하나씩 또렷해진다.
// 막 나온 줄은 다음 줄이 나올 때까지 켜져 있다(한 구성 4초 이하). 긴 뜻은 낱말에서 두 줄로 바꿔 36px 아래로 줄이지 않는다.
const TABLE = { top: 520, h: 186, gap: 16, koX: 372 };
const MN_W = TABLE.koX - 112;
const KO_W = COL - TABLE.koX - 28;
const MEAN_SIZE = 36;
const StepView: React.FC<View & { label: string; items: Pick[]; at: number[] }> = ({ s, t, label, items, at }) => {
  const mn = fitChip(items.map((x) => x.mn), MN_W, 46, 41, 46);
  const koSize = fit(items.map((x) => x.ko), KO_W, 84);
  // 지금 읽는 줄(다음 줄이 나올 때까지)
  const now = Math.max(0, at.filter((a) => t >= a - 0.08).length - 1);
  const cur = items[now];
  return (
    <>
    {t < at[0] - 0.08 ? <Lineup t={t} from={s.from} to={at[0] - 0.08} items={items} /> : <Ground key={now} t={t} t0={at[now] - 0.08} icon={cur.icon} glyph={cur.icon ? undefined : cur.ko} />}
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
            <div style={{ position: 'absolute', inset: 0, opacity: 0.86 + 0.14 * on }}>
              <div style={{ position: 'absolute', left: 36, width: MN_W, top: 0, bottom: 0, display: 'flex', alignItems: 'center', ...type('latin', 700, mn.size, 1.1), whiteSpace: mn.wrap ? 'normal' : 'nowrap' }}>
                {/* 두 줄로 바꿀 때는 네 줄 모두 낱말마다 줄을 바꿔 모양을 맞춘다 */}
                <div style={{ width: mn.wrap ? 'min-content' : undefined }}>{x.mn}</div>
              </div>
              <div style={{ position: 'absolute', inset: 0, opacity: 0.5 + 0.5 * Math.min(1, Math.max(0, p * 1.5)), transform: `scale(${0.97 + 0.03 * p})`, transformOrigin: `${TABLE.koX}px center` }}>
                <div style={{ position: 'absolute', left: TABLE.koX - 64, top: 0, bottom: 0, display: 'flex', alignItems: 'center', ...type('latin', 400, 40), color: on > 0.5 ? ACCENT : DIM }}>→</div>
                <div style={{ position: 'absolute', left: TABLE.koX, width: KO_W, top: 0, bottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 8 }}>
                  <div style={{ ...type('ko', 800, koSize, 1.08), letterSpacing: '-0.03em', whiteSpace: 'nowrap' }}>{x.ko}</div>
                  <div style={{ ...type('latin', 400, MEAN_SIZE, 1.1), color: on > 0.5 ? WHITE : DIM }}>{x.mean}</div>
                </div>
                {x.icon ? <div style={{ position: 'absolute', right: 24, top: (TABLE.h - 124) / 2, transform: `scale(${0.6 + 0.4 * Math.max(0, p)})` }}><MeaningIcon kind={x.icon} size={124} t={t} /></div> : null}
              </div>
            </div>
          </div>
        );
      })}
    </Drift>
    </>
  );
};
const Step1: React.FC<View> = (v) => <StepView {...v} label={STEP1} items={ROWS1} at={ROW1_AT} />;
const Step2: React.FC<View> = (v) => <StepView {...v} label={STEP2} items={ROWS2} at={ROW2_AT} />;

// 예시 카드 안의 두 조각 — 이름이 들리기 전에 「달 → 성」 「날 → 이름」을 차례로 띄우고, 들리는 순간 가운데로 모이며 이름 하나로 바뀐다
const partAt = (from: number, say: number, k: number) => from + 0.2 + k * Math.max(0.6, say - from) * 0.4;
const Parts: React.FC<{ t: number; from: number; say: number; ex: Example }> = ({ t, from, say, ex }) => {
  if (t >= say + 0.05) return null;
  const join = ramp(t, say - 0.22, 0.24);
  return (
    <>
      {ex.parts.map((row, k) => {
        const x = k ? ROWS2[row] : ROWS1[row];
        const p = ramp(t, partAt(from, say, k), 0.28);
        return (
          <div key={x.mn} style={{ position: 'absolute', left: k ? 372 : 48, top: 150, opacity: p * (1 - join), transform: `translateX(${(k ? -90 : 40) * join + (1 - p) * 36}px)`, whiteSpace: 'nowrap' }}>
            <div style={{ ...type('latin', 600, 40, 1.1), color: ACCENT }}>{x.mn}</div>
            <div style={{ ...type('ko', 800, 128, 1.12), letterSpacing: '-0.03em', marginTop: 8 }}>{x.ko}</div>
          </div>
        );
      })}
      <div style={{ position: 'absolute', left: 268, top: 212, ...type('latin', 400, 84, 1), color: DIM, opacity: ramp(t, partAt(from, say, 1), 0.28) * (1 - join) }}>+</div>
    </>
  );
};

// 예시 — 두 조합 카드를 위아래로 두고, 해설과 한국어 소리에 맞춰 하나씩 켠다(꺼진 카드는 한 걸음 물러난다)
const EXB = { top: 450, h: 390, gap: 30 };
const EX_KO = fit([EX1.ko, EX2.ko], COL - 96, 120);
const EX_MEAN = fit([EX1.mean, EX2.mean], COL - 80, 44);
const ExampleView: React.FC<View> = ({ s, t }) => {
  const exs: Example[] = [EX1, EX2];
  const show = exs.map((_, k) => partAt(EX_ON[k][0][0], EX_SAY[k], 1)); // 이름 조각이 뜨는 때
  const now = t >= show[1] ? 1 : 0;
  return (
    <>
    {t >= show[0] ? <Ground key={now} t={t} t0={show[now]} icon={exs[now].icon} /> : null}
    <Drift s={s} t={t}>
      {exs.map((x, k) => {
        const on = Math.max(...EX_ON[k].map((w) => lit(t, w)));
        return (
          <div key={x.ko} style={{ position: 'absolute', left: SAFE.left, top: EXB.top + k * (EXB.h + EXB.gap), width: COL, height: EXB.h, ...rise(t, s.from + 0.05 + k * 0.12) }}>
            <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `1px solid ${HAIR}` }} />
            <Mark on={on} bar={10} />
            <div style={{ position: 'absolute', inset: 0, opacity: 0.8 + 0.2 * on }}>
              <div style={{ position: 'absolute', left: 48, right: 32, top: 44, ...type('latin', 600, 44, 1.1), whiteSpace: 'nowrap' }}>{x.eq}</div>
              <div style={{ position: 'absolute', left: 48, right: 48, top: 124, height: 1, background: HAIR }} />
              <Parts t={t} from={EX_ON[k][0][0]} say={EX_SAY[k]} ex={x} />
              <div style={{ position: 'absolute', left: 48, top: 152 + (120 - EX_KO) / 2, opacity: ramp(t, EX_SAY[k] - 0.1, 0.2), ...type('ko', 800, EX_KO, 1.05), letterSpacing: '-0.03em', whiteSpace: 'nowrap', transformOrigin: 'left center', transform: `scale(${1 + 0.03 * on + 0.05 * bump(t, EX_SAY[k], 0.6)})` }}>{x.ko}</div>
              <div style={{ position: 'absolute', left: 48, right: 32, top: 304, opacity: ramp(t, EX_SAY[k] - 0.1, 0.25), ...type('latin', 400, EX_MEAN, 1.1), color: on > 0.5 ? WHITE : DIM, whiteSpace: 'nowrap' }}>{x.mean}</div>
              <div style={{ position: 'absolute', right: 40, top: 130, opacity: ramp(t, EX_SAY[k] - 0.1, 0.25), transform: `scale(${0.7 + 0.3 * ramp(t, EX_SAY[k] - 0.1, 0.3)})` }}><MeaningIcon kind={x.icon} size={190} t={t} /></div>
            </div>
          </div>
        );
      })}
    </Drift>
    </>
  );
};

// 끝 칸 — 위 덩이에 행동 질문과 대표 결과 배지 둘, 아래 덩이에 크림 테두리 댓글 박스와 SYNK LAB 서명. 장면 첫 순간에 한 덩이로 띄운다.
const BADGE = { w: (COL - 20) / 2, h: 128 };
const BADGE_SIZE = fit(CTA.badges, BADGE.w - 36, 60);
const CTA_SIZE = fit(CTA.act.split(' '), COL, 76);
const Cta: React.FC<View> = ({ s, t }) => {
  const breath = 0.6 + 0.4 * Math.sin((t - s.from) * Math.PI * 1.6);
  return (
    <>
    {/* 안전선 아래 — 이름 넷의 뜻 그림이 차례로 떠올라 출렁인다(글 없음) */}
    {ROWS2.map((x, k) => {
      const p = interpolate(t, [s.from + 0.15 + k * 0.12, s.from + 0.6 + k * 0.12], [0, 1], { ...clamp, easing: BACK });
      return <div key={x.mn} style={{ position: 'absolute', left: 60 + k * 245, top: 1500, opacity: Math.min(1, p * 1.6), transform: `translateY(${(1 - p) * 160 + 14 * Math.sin((t - s.from) * 2.4 + k * 1.1)}px)` }}>{x.icon ? <MeaningIcon kind={x.icon} size={216} t={t + k} /> : null}</div>;
    })}
    <Drift s={s} t={t}>
      <AbsoluteFill style={rise(t, s.from)}>
        {/* 질문과 배지를 한 기둥으로 쌓아 아래(경계 70px 위)에 붙인다 — 질문 줄 수가 늘어도 배지와 겹치지 않는다 */}
        <div style={{ position: 'absolute', left: SAFE.left, width: COL, bottom: 1920 - (CTA_SPLIT - 70), display: 'flex', flexDirection: 'column', gap: 44 }}>
          <div style={{ ...type('latin', 800, CTA_SIZE, 1.06), letterSpacing: '-0.025em', textWrap: 'balance', color: WHITE }}>{CTA.act}</div>
          <div style={{ display: 'flex', gap: 20 }}>
            {CTA.badges.map((ko, k) => (
              <div key={ko} style={{ width: BADGE.w, height: BADGE.h, background: WHITE, color: CTA_BOTTOM, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('ko', 800, BADGE_SIZE), letterSpacing: '-0.03em', whiteSpace: 'nowrap', transform: `scale(${1 + 0.04 * bump(t, s.from + 0.35 + k * 0.25, 0.5)})` }}>{ko}</div>
            ))}
          </div>
        </div>
        <div style={{ position: 'absolute', left: SAFE.left, top: CTA_SPLIT + 70, width: COL, boxSizing: 'border-box', border: `2px solid ${CREAM}`, padding: '30px 32px 30px 36px', display: 'flex', gap: 28, alignItems: 'stretch' }}>
          <div style={{ width: 8, background: CREAM, opacity: breath, flex: 'none' }} />
          <div style={{ ...type('latin', 500, 44, 1.2), textWrap: 'balance', color: WHITE }}>{CTA.sub}</div>
        </div>
        <Row top={1330} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', color: CREAM }}>
          <div style={{ ...type('mono', 500, 30), letterSpacing: 4 }}>{BRAND}</div>
          <div style={{ ...type('mono', 500, 30) }}>{HANDLE}</div>
        </Row>
      </AbsoluteFill>
    </Drift>
    </>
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
      {s === END_SCENE ? <SplitBg at={CTA_SPLIT} top={CTA_TOP} bottom={CTA_BOTTOM} /> : null}
      <Backdrop t={t} c={g.grain} />
      <Body s={s} t={t} />
      <Chrome s={s} t={t} />
      <Sound />
    </AbsoluteFill>
  );
};
