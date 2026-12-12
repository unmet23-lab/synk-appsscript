// LAB 댓글참여 「한국인 속마음 번역기」 몽골어 24.4초 — 이미지 없이 글자와 1px 선만으로 그린다.
// 디자인 바닥선: 순수 흑 #0A0A0A 한 바탕, 순백 글, 1px 헤어라인, SUIT · Inter Tight 400 대 800 · DM Mono. 포인트 코랄은 속뜻 칸과 진행 표시뿐.
// 움직임(정지 0%): 장면 글 층 전체가 초당 16px로 위로 흐르고, 위 진행 줄이 0 → 100%로 늘고, 바탕 대각 결이 초당 18px로 옆으로 흐른다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { FPS } from '../film/timeline';
import { BGM, BGM_FADE, BGM_VOL, CUES, FLIP } from './config';
import { BRAND, C1, C2, CTA, HANDLE, SUB, TITLE } from './copy';
import type { Card } from './copy';
import { ACCENT, COL, DIM, HAIR, INK, SAFE, sceneAt, TOTAL, WHITE } from './timeline';
import type { Scene } from './timeline';
import { Line, Row, type } from './ui';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0, 0, 1);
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

// 글 층 — 장면 가운데 때에 제 자리를 지나도록 초당 16px로 위로 흐른다(정지 구간 0%). 가장 긴 장면(8.7초)도 ±70px라 안전선 안이다.
const DRIFT = 16;
const Drift: React.FC<View & { children: React.ReactNode }> = ({ s, t, children }) => (
  <AbsoluteFill style={{ willChange: 'transform', transform: `translateY(${((s.from + s.to) / 2 - t) * DRIFT}px) rotate(0.01deg)` }}>{children}</AbsoluteFill>
);

// 바탕 결 — 아주 옅은 대각 선이 초당 18px로 옆으로 흐른다
const Backdrop: React.FC<{ t: number }> = ({ t }) => {
  const c = 'rgba(255,255,255,0.035)';
  return (
    <AbsoluteFill
      style={{
        backgroundImage: `repeating-linear-gradient(135deg, ${c} 0px, ${c} 1px, transparent 1px, transparent 56px)`,
        backgroundPosition: `${(t * 18).toFixed(2)}px 0px`,
      }}
    />
  );
};

// 머리글 — 왼쪽은 브랜드, 오른쪽은 카드 번호(카드 장면만). 진행 줄은 코랄로 0 → 100%
const Chrome: React.FC<View> = ({ s, t }) => {
  const card = s.kind === 'c1' ? C1 : s.kind === 'c2' ? C2 : null;
  return (
    <>
      <Row top={290} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <div style={{ ...type('mono', 500, 28), letterSpacing: 4 }}>{BRAND}</div>
        <div style={{ ...type('mono', 300, 28), letterSpacing: 2 }}>{card ? `${card.no} / 02` : ''}</div>
      </Row>
      <Line top={342} color={HAIR} />
      <div style={{ position: 'absolute', left: SAFE.left, top: 341, width: COL * Math.min(1, t / TOTAL), height: 2, background: ACCENT }} />
    </>
  );
};

// 훅 — 제목 · 부제 아래에 두 카드의 한국어 말을 미리 보여 주고, 하나씩 훑어 켠다
const Hook: React.FC<View> = ({ s, t }) => {
  const box = { top: 790, h: 210, gap: 24 };
  const tour: readonly (readonly [number, number])[] = [[1.0, 2.25], [2.3, 3.6]];
  return (
    <Drift s={s} t={t}>
      <Row top={410} style={{ ...type('latin', 800, 96, 1.05), letterSpacing: '-0.025em', ...rise(t, 0.05) }}>{TITLE}</Row>
      <Row top={668} style={{ ...type('latin', 400, 40, 1.2), color: DIM, ...rise(t, 0.15) }}>{SUB}</Row>
      {[C1, C2].map((c, k) => {
        const on = lit(t, tour[k]);
        return (
          <div key={c.no} style={{ position: 'absolute', left: SAFE.left, top: box.top + k * (box.h + box.gap), width: COL, height: box.h, ...rise(t, 0.3 + k * 0.12) }}>
            <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `1px solid ${HAIR}` }} />
            <div style={{ position: 'absolute', inset: 0, background: ACCENT, opacity: 0.1 * on }} />
            <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 8, background: ACCENT, transformOrigin: 'center top', transform: `scaleY(${on})` }} />
            <div style={{ position: 'absolute', left: 40, top: 30, ...type('mono', 300, 28), letterSpacing: 2, color: DIM }}>{c.no}</div>
            <div style={{ position: 'absolute', left: 40, right: 40, top: 86, ...type('ko', 800, 68, 1.1), letterSpacing: '-0.03em', whiteSpace: 'nowrap', transformOrigin: 'left center', transform: `scale(${1 + 0.03 * on})` }}>{c.ko}</div>
          </div>
        );
      })}
    </Drift>
  );
};

// 카드 — 한국어 말 → 읽기 → 겉뜻, chime 순간 속뜻 칸이 위로 뒤집혀 열리고 겉뜻은 줄이 그어지며 물러난다
const CARD = { ko: 410, read: 736, rule: 826, lit: 856, real: 1076 };
const CardView: React.FC<View & { c: Card; voice: number; flip: number }> = ({ s, t, c, voice, flip }) => {
  const f = ramp(t, flip, 0.45);
  const glow = f * (0.85 + 0.15 * Math.sin((t - flip) * Math.PI * 1.4));
  const dot = (k: number) => 0.3 + 0.5 * (0.5 + 0.5 * Math.sin((t - s.from) * Math.PI * 1.8 - k * 0.9));
  return (
    <Drift s={s} t={t}>
      <Row top={CARD.ko} style={{ height: 300, display: 'flex', alignItems: 'center', ...rise(t, s.from + 0.05) }}>
        <div style={{ ...type('ko', 800, 100, 1.12), letterSpacing: '-0.03em', transformOrigin: 'left center', transform: `scale(${1 + 0.035 * bump(t, voice, 0.6)})` }}>{c.ko}</div>
      </Row>
      <Row top={CARD.read} style={{ ...type('latin', 500, 44, 1.15), color: DIM, ...rise(t, s.from + 0.15) }}>{c.read}</Row>
      <Line top={CARD.rule} color={HAIR} grow={ramp(t, s.from + 0.1, 0.5)} />
      <Row top={CARD.lit} style={{ height: 180, display: 'flex', alignItems: 'center', ...rise(t, s.from + 0.33) }}>
        <div style={{ position: 'relative', opacity: 1 - 0.55 * f }}>
          <div style={{ ...type('latin', 700, 62, 1.12), letterSpacing: '-0.015em' }}>{c.lit}</div>
          <div style={{ position: 'absolute', left: 0, right: 0, top: '52%', height: 3, background: WHITE, transformOrigin: 'left center', transform: `scaleX(${f})` }} />
        </div>
      </Row>
      <div style={{ position: 'absolute', left: SAFE.left, top: CARD.real, width: COL, height: 250, perspective: 1200, ...rise(t, s.from + 0.4) }}>
        {/* 뒤집기 전 — 빈 칸에 점 셋이 숨 쉰다 */}
        <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `1px solid ${HAIR}`, opacity: 1 - f, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 22 }}>
          {[0, 1, 2].map((k) => (
            <div key={k} style={{ width: 18, height: 18, borderRadius: 9, background: WHITE, opacity: dot(k) }} />
          ))}
        </div>
        {/* 뒤집은 뒤 — 코랄 속뜻 칸 */}
        <div style={{ position: 'absolute', inset: 0, transformOrigin: 'center top', transform: `rotateX(${(1 - f) * 90}deg) scale(${1 + 0.025 * bump(t, flip + 0.35, 0.5)})`, opacity: f > 0 ? 1 : 0 }}>
          <div style={{ position: 'absolute', inset: 0, background: ACCENT, opacity: 0.14 }} />
          <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `1px solid ${ACCENT}`, opacity: 0.6 }} />
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 10, background: ACCENT, opacity: glow }} />
          <div style={{ position: 'absolute', left: 44, right: 32, top: 0, bottom: 0, display: 'flex', alignItems: 'center', ...type('latin', 800, 58, 1.14), letterSpacing: '-0.015em' }}>{c.real}</div>
        </div>
      </div>
    </Drift>
  );
};

const Card1: React.FC<View> = (v) => <CardView {...v} c={C1} voice={184 / FPS} flip={FLIP[0]} />;
const Card2: React.FC<View> = (v) => <CardView {...v} c={C2} voice={374 / FPS} flip={FLIP[1]} />;

// 끝 칸 — 질문 · 두 말 되짚기 · 안내 · 손잡이를 한 덩이로 장면 첫 순간에 함께 띄운다
const Cta: React.FC<View> = ({ s, t }) => {
  const breath = 0.6 + 0.4 * Math.sin((t - s.from) * Math.PI * 1.6);
  const chip = { top: 744, h: 104, gap: 18 };
  return (
    <Drift s={s} t={t}>
      <AbsoluteFill style={rise(t, s.from)}>
        <Row top={410} style={{ ...type('latin', 800, 84, 1.06), letterSpacing: '-0.025em' }}>{CTA.ask}</Row>
        {[C1, C2].map((c, k) => (
          <div key={c.no} style={{ position: 'absolute', left: SAFE.left, top: chip.top + k * (chip.h + chip.gap), width: COL, height: chip.h, boxSizing: 'border-box', border: `1px solid ${HAIR}`, display: 'flex', alignItems: 'center', paddingLeft: 36 }}>
            <span style={{ ...type('ko', 700, 48), letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>{c.ko}</span>
          </div>
        ))}
        <div style={{ position: 'absolute', left: SAFE.left, top: 1016, width: 8, height: 180, background: ACCENT, opacity: breath }} />
        <Row top={1016} style={{ paddingLeft: 36, boxSizing: 'border-box', ...type('latin', 700, 52, 1.16), letterSpacing: '-0.01em' }}>{CTA.act}</Row>
        <Line top={1262} color={HAIR} />
        <Row top={1288} style={type('mono', 500, 34)}>{HANDLE}</Row>
      </AbsoluteFill>
    </Drift>
  );
};

const VIEW: Record<Scene['kind'], React.FC<View>> = { hook: Hook, c1: Card1, c2: Card2, cta: Cta };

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
  return (
    <AbsoluteFill style={{ backgroundColor: INK, color: WHITE }}>
      <Backdrop t={t} />
      <Body s={s} t={t} />
      <Chrome s={s} t={t} />
      <Sound />
    </AbsoluteFill>
  );
};
