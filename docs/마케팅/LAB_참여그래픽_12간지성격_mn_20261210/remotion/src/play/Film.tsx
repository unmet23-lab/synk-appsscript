// LAB 참여그래픽 「12간지성격」 몽골어 24초 — 이미지 없이 글자와 한글 획순만으로 그린다.
// 디자인 바닥선: 순수 흑 ↔ 종이 장면 교차, 1px 선, SUIT · Inter Tight 300 대 800 · DM Mono. 포인트 #E11D48는 진행 줄 · 예시 Луу 칸 · 예시 밑줄뿐.
// 움직임(정지 0%): 장면 글 층 전체가 초당 14px로 위로 흐르고, 위 진행 줄이 0 → 100%로 늘고, 바탕 대각 결이 천천히 옆으로 흐른다.
import { evolvePath } from '@remotion/paths';
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { FPS } from '../film/timeline';
import { KO } from '../lib/fonts';
import { BGM, BGM_FADE, BGM_HIGH, BGM_LOW, BGM_OPEN, BGM_RAMP, CUES } from './config';
import { BACK, BRAND, COPY, FRONT, FRONT_PICK, HANDLE } from './copy';
import type { Sign } from './copy';
import { ACCENT, COL, LUU_MARK, SAFE, sceneAt, SCENES, TOTAL, WORD_DONE, WRITE } from './timeline';
import type { Scene } from './timeline';
import { Line, Row, toneOf, type } from './ui';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0, 0, 1);
const PEN = Easing.bezier(0.35, 0.05, 0.4, 1);
const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n)); // tsconfig lib가 es2015라 문자열 채우기 함수를 직접 둔다
const ramp = (t: number, t0: number, d: number) => interpolate(t, [t0, t0 + d], [0, 1], { ...clamp, easing: EASE });
const rise = (t: number, t0: number): React.CSSProperties => {
  const p = ramp(t, t0, 0.35);
  return { opacity: p, transform: `translateY(${(1 - p) * 24}px)` };
};
const Ko: React.FC<{ children: React.ReactNode; weight?: number }> = ({ children, weight }) => (
  <span style={{ fontFamily: KO, fontWeight: weight }}>{children}</span>
);

type View = { s: Scene; t: number };

// 글 층 — 장면 가운데 때에 제 자리를 지나도록 초당 14px로 위로 흐른다(정지 구간 0%). 가장 긴 장면(6초)도 ±42px라 안전선 안이다.
// will-change와 아주 작은 회전이 있어야 크롬이 글 자리를 정수 px로 맞추지 않아 움직임이 끊기지 않는다.
const DRIFT = 14;
const Drift: React.FC<View & { children: React.ReactNode }> = ({ s, t, children }) => (
  <AbsoluteFill style={{ willChange: 'transform', transform: `translateY(${((s.from + s.to) / 2 - t) * DRIFT}px) rotate(0.01deg)` }}>{children}</AbsoluteFill>
);

// 바탕 결 — 아주 옅은 대각 선이 초당 16px로 옆으로 흐른다
const Backdrop: React.FC<View> = ({ s, t }) => {
  const c = s.dark ? 'rgba(255,255,255,0.035)' : 'rgba(10,10,10,0.035)';
  return (
    <AbsoluteFill
      style={{
        backgroundImage: `repeating-linear-gradient(135deg, ${c} 0px, ${c} 1px, transparent 1px, transparent 56px)`,
        backgroundPosition: `${(t * 16).toFixed(2)}px 0px`,
      }}
    />
  );
};

const Chrome: React.FC<View> = ({ s, t }) => {
  const tone = toneOf(s.dark);
  return (
    <>
      <Row top={290} style={{ display: 'flex', justifyContent: 'space-between', ...type('mono', 300, 24), letterSpacing: 4 }}>
        <div>{BRAND}</div>
        <div style={{ marginRight: -4 }}>{`${pad2(s.i + 1)} / ${pad2(SCENES.length)}`}</div>
      </Row>
      <Line top={334} color={tone.hair} />
      <div style={{ position: 'absolute', left: SAFE.left, top: 333, width: COL * Math.min(1, t / TOTAL), height: 2, background: ACCENT }} />
    </>
  );
};

const Hook: React.FC<View> = ({ s, t }) => {
  const { hair } = toneOf(s.dark);
  const C = COPY.hook;
  const card = { top: 1020, row: 100 };
  return (
    <Drift s={s} t={t}>
      <Row top={400} style={{ ...type('latin', 800, 88, 1.05), letterSpacing: '-0.02em', ...rise(t, 0.05) }}>{C.title}</Row>
      <Row top={830} style={{ ...type('latin', 300, 40, 1.2), ...rise(t, 0.12) }}>{C.sub}</Row>
      <Line top={card.top} color={hair} grow={ramp(t, 0.15, 0.5)} />
      {C.teaser.map((x, k) => (
        <React.Fragment key={x.animal}>
          <Row top={card.top + k * card.row + 26} style={{ display: 'flex', alignItems: 'baseline', ...rise(t, 0.18 + k * 0.05) }}>
            <div style={{ width: 70, ...type('mono', 500, 26) }}>{pad2(k + 1)}</div>
            <div style={{ ...type('latin', 300, 40, 1.2) }}>
              {x.animal}
              {' → '}
              <Ko weight={800}>{x.ko}</Ko>
            </div>
          </Row>
          <Line top={card.top + (k + 1) * card.row} color={hair} grow={ramp(t, 0.2 + k * 0.05, 0.5)} />
        </React.Fragment>
      ))}
    </Drift>
  );
};

// 2열 × 3행 큰 칸 — 제목 · 선 · 칸 · 예시 표시가 한 층으로 함께 흐른다
const GRID = { top: 500, rowH: 290 };
const Board: React.FC<View & { title: string; sub: string; signs: Sign[]; pick: number | null }> = ({ s, t, title, sub, signs, pick }) => {
  const { hair } = toneOf(s.dark);
  const w = COL / 2;
  const on = ramp(t, LUU_MARK, 0.3);
  const place = (k: number) => ({ left: SAFE.left + (k % 2) * w, top: GRID.top + Math.floor(k / 2) * GRID.rowH });
  return (
    <Drift s={s} t={t}>
      <Row top={360} style={{ ...type('latin', 800, 52, 1.1), letterSpacing: '-0.015em', ...rise(t, s.from + 0.05) }}>{title}</Row>
      <Row top={436} style={{ ...type('latin', 300, 30, 1.2), ...rise(t, s.from + 0.1) }}>{sub}</Row>
      {pick === null ? null : (
        <>
          <div style={{ position: 'absolute', ...place(pick), width: w, height: GRID.rowH, background: `rgba(225,29,72,${0.07 * on})`, boxShadow: `inset 0 0 0 2px rgba(225,29,72,${on})` }} />
          <div style={{ position: 'absolute', ...place(pick), width: 6, height: GRID.rowH, background: ACCENT, transformOrigin: 'center top', transform: `scaleY(${on})` }} />
        </>
      )}
      {[0, 1, 2, 3].map((r) => <Line key={r} top={GRID.top + r * GRID.rowH} color={hair} grow={ramp(t, s.from + 0.05 + r * 0.04, 0.45)} />)}
      <div style={{ position: 'absolute', left: SAFE.left + w, top: GRID.top, width: 1, height: 3 * GRID.rowH, background: hair, opacity: ramp(t, s.from + 0.05, 0.4) }} />
      {signs.map((x, k) => (
        <div key={x.no} style={{ position: 'absolute', ...place(k), width: w, height: GRID.rowH, ...rise(t, s.from + 0.05 + (k / 5) * 0.25) }}>
          <div style={{ position: 'absolute', left: 28, right: 20, top: 26, display: 'flex', alignItems: 'baseline', whiteSpace: 'nowrap' }}>
            <div style={{ width: 52, ...type('mono', 500, 24) }}>{x.no}</div>
            <div style={type('latin', 600, 32, 1.1)}>{x.animal}</div>
          </div>
          <div style={{ position: 'absolute', left: 28, right: 20, top: 84, ...type('ko', 800, 74, 1.1), letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>{x.ko}</div>
          <div style={{ position: 'absolute', left: 28, right: 20, top: 186, ...type('latin', 500, 28, 1.15), whiteSpace: 'nowrap' }}>{x.reading}</div>
          <div style={{ position: 'absolute', left: 28, right: 20, top: 226, ...type('latin', 300, 26, 1.15), opacity: 0.78, whiteSpace: 'nowrap' }}>{x.meaning}</div>
        </div>
      ))}
    </Drift>
  );
};

const Front: React.FC<View> = (v) => <Board {...v} title={COPY.front.title} sub={COPY.front.sub} signs={FRONT} pick={FRONT_PICK} />;
const Back: React.FC<View> = (v) => <Board {...v} title={COPY.back.title} sub={COPY.back.sub} signs={BACK} pick={null} />;

const Ink: React.FC<{ t: number; color: string }> = ({ t, color }) => (
  <svg width={1080} height={1920} style={{ position: 'absolute', inset: 0 }}>
    {WRITE.strokes.map((st, k) => {
      const p = interpolate(t, [st.t[0], st.t[1]], [0, 1], { ...clamp, easing: PEN });
      if (p <= 0) return null;
      const ev = evolvePath(p, st.d);
      return <path key={k} d={st.d} fill="none" stroke={color} strokeWidth={WRITE.s * 0.1} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={ev.strokeDasharray} strokeDashoffset={ev.strokeDashoffset} />;
    })}
  </svg>
);

const Example: React.FC<View> = ({ s, t }) => {
  const tone = toneOf(s.dark);
  const C = COPY.example;
  const center = { textAlign: 'center' } as const;
  // 완성 순간(15.25초) — 글자가 한 번 살짝 커졌다 돌아오고, 빨간 밑줄이 그어진 뒤 한 번 더 숨 쉰다
  const pulse = Math.sin(Math.PI * interpolate(t, [WORD_DONE, WORD_DONE + 0.5], [0, 1], clamp));
  const under = ramp(t, WORD_DONE, 0.35);
  const underPulse = 1 + 0.6 * Math.sin(Math.PI * interpolate(t, [WORD_DONE + 0.3, WORD_DONE + 0.9], [0, 1], clamp));
  const underY = WRITE.cy + WRITE.s / 2 + 34;
  const cardTop = 1030;
  return (
    <Drift s={s} t={t}>
      <Row top={410} style={{ ...center, ...type('latin', 500, 40, 1.2), letterSpacing: 1, ...rise(t, s.from + 0.05) }}>{C.label}</Row>
      <Line top={480} color={tone.hair} left={SAFE.left + COL / 2 - 60} width={120} grow={ramp(t, s.from + 0.1, 0.4)} />
      <AbsoluteFill style={{ transformOrigin: `540px ${WRITE.cy}px`, transform: `scale(${1 + 0.045 * pulse})` }}>
        <Ink t={t} color={tone.fg} />
      </AbsoluteFill>
      <div style={{ position: 'absolute', left: SAFE.left + 60, width: COL - 120, top: underY, height: 6 * underPulse, marginTop: -3 * underPulse, background: ACCENT, transformOrigin: 'center center', transform: `scaleX(${under})` }} />
      <Line top={cardTop} color={tone.hair} grow={ramp(t, s.from + 0.15, 0.5)} />
      <Row top={cardTop + 40} style={{ ...center, ...type('latin', 800, 64, 1.1), letterSpacing: '-0.01em', ...rise(t, s.from + 0.15) }}>{C.reading}</Row>
      <Row top={cardTop + 132} style={{ ...center, ...type('latin', 300, 42, 1.2), ...rise(t, s.from + 0.2) }}>{C.meaning}</Row>
      <Line top={cardTop + 220} color={tone.hair} grow={ramp(t, s.from + 0.2, 0.5)} />
    </Drift>
  );
};

const Cta: React.FC<View> = ({ s, t }) => {
  const { hair } = toneOf(s.dark);
  const C = COPY.cta;
  const breath = Math.sin((t - s.from) * Math.PI * 1.6) * 6;
  // 리캡 · 질문 · 안내 · 공유 · 손잡이(@synk.mn)를 장면 첫 순간에 모두 함께 띄운다(뒤늦게 새 글이 뜨지 않게)
  const t0 = s.from + 0.03;
  return (
    <Drift s={s} t={t}>
      <Row top={400} style={rise(t, t0)}>
        <div style={{ display: 'inline-block', padding: '14px 22px', border: `1px solid ${hair}`, borderLeft: `4px solid ${ACCENT}`, ...type('latin', 400, 32, 1.2) }}>
          {C.recap.lead}
          <Ko weight={800}>{C.recap.ko}</Ko>
          {C.recap.tail}
        </div>
      </Row>
      <Row top={540} style={{ ...type('latin', 800, 76, 1.08), letterSpacing: '-0.02em', ...rise(t, t0) }}>{C.question}</Row>
      <Line top={850} color={hair} grow={ramp(t, t0, 0.5)} />
      <Row top={890} style={rise(t, t0)}>
        <div data-synk-line="" style={type('latin', 700, 46, 1.18)}>
          {C.action}{' '}<span style={{ display: 'inline-block', transform: `translateY(${breath}px)` }}>{C.arrow}</span>
        </div>
      </Row>
      <Row top={1050} style={rise(t, t0)}><div style={{ ...type('latin', 300, 38, 1.25), opacity: 0.82 }}>{C.share}</div></Row>
      <Row top={1320} style={{ ...type('mono', 300, 28), ...rise(t, t0) }}>{HANDLE}</Row>
    </Drift>
  );
};

const VIEW: Record<Scene['kind'], React.FC<View>> = { hook: Hook, front: Front, back: Back, example: Example, cta: Cta };

// 배경음 크기 — 말이 없는 읽기 구간에서만 0.48로 올라갔다 내려오고, 23.2~24.0초에 0으로 잦아든다
const bgmVolume = (frame: number) => {
  const t = frame / FPS;
  const open = Math.max(...BGM_OPEN.map(([a, b]) => interpolate(t, [a, a + BGM_RAMP, b - BGM_RAMP, b], [0, 1, 1, 0], clamp)));
  return (BGM_LOW + (BGM_HIGH - BGM_LOW) * open) * interpolate(t, BGM_FADE, [1, 0], clamp);
};

const Sound: React.FC = () => (
  <>
    {/* 배경음은 0프레임부터 처음(0초)부터 끝까지 */}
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
  const tone = toneOf(s.dark);
  const Body = VIEW[s.kind];
  return (
    <AbsoluteFill style={{ backgroundColor: tone.bg, color: tone.fg }}>
      <Backdrop s={s} t={t} />
      <Body s={s} t={t} />
      <Chrome s={s} t={t} />
      <Sound />
    </AbsoluteFill>
  );
};
