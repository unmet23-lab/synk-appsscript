// LAB 댓글참여 「혈액형 한국어 성격 단어」 몽골어 26초 — 이미지 없이 글자와 한글 획순만으로 그린다.
// 디자인 바닥선: 순수 흑 ↔ 종이 장면 교차, 1px 선, SUIT · Inter Tight 300 대 800 · DM Mono. 포인트 #E11D48는 켜진 혈액형 표시와 획순(붓끝 · 완성 밑줄)뿐.
// 움직임(정지 0%): 장면 글 층 전체가 초당 12~15px로 위로 흐르고, 위 진행 줄이 0 → 100%로 늘고, 바탕 대각 결이 천천히 옆으로 흐른다.
import { evolvePath } from '@remotion/paths';
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { at, FPS } from '../film/timeline';
import { KO } from '../lib/fonts';
import { BGM, BGM_FADE, BGM_HIGH, BGM_LOW, BGM_OPEN, BGM_RAMP, CUES } from './config';
import { BLOODS, COPY } from './copy';
import { ACCENT, COL, SAFE, sceneAt, SCENES, TOTAL, TOUR, WORD_DONE, WRITE } from './timeline';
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
/** [a, b] 동안 켜져 있는 정도 0~1 — 켜질 때와 꺼질 때 0.15초씩 부드럽게(다음 줄이 켜지는 동안 앞줄이 꺼진다) */
const lit = (t: number, [a, b]: readonly [number, number]) => ramp(t, a, 0.15) * (1 - ramp(t, b, 0.15));

type View = { s: Scene; t: number };

// 글 층 — 장면 가운데 때에 제 자리를 지나도록 위로 흐른다(정지 구간 0%). 가장 긴 장면(7.5초 × 12px)도 ±45px라 안전선 안이다.
// will-change와 아주 작은 회전이 있어야 크롬이 글 자리를 정수 px로 맞추지 않아 움직임이 끊기지 않는다.
const DRIFT: Record<Scene['kind'], number> = { hook: 14, grid: 12, example: 15, cta: 14 };
const Drift: React.FC<View & { children: React.ReactNode }> = ({ s, t, children }) => (
  <AbsoluteFill style={{ willChange: 'transform', transform: `translateY(${((s.from + s.to) / 2 - t) * DRIFT[s.kind]}px) rotate(0.01deg)` }}>{children}</AbsoluteFill>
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

// 머리글 — 왼쪽은 장면 이름, 오른쪽은 쪽 번호. 진행 줄은 글자색이다(포인트 색을 아낀다)
const Chrome: React.FC<View> = ({ s, t }) => {
  const tone = toneOf(s.dark);
  const head = COPY[s.kind].head;
  const brand = s.kind === 'hook' || s.kind === 'cta';
  return (
    <>
      <Row top={290} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <div style={brand ? { ...type('mono', 500, 28), letterSpacing: 4 } : type('latin', 700, 34)}>{head}</div>
        <div style={{ ...type('mono', 300, 28), letterSpacing: 2 }}>{`${pad2(s.i + 1)} / ${pad2(SCENES.length)}`}</div>
      </Row>
      <Line top={342} color={tone.hair} />
      <div style={{ position: 'absolute', left: SAFE.left, top: 341, width: COL * Math.min(1, t / TOTAL), height: 2, background: tone.fg }} />
    </>
  );
};

/** 켜진 혈액형 칸 — 옅은 바탕과 왼쪽 막대 */
const Mark: React.FC<{ on: number; bar: number }> = ({ on, bar }) => (
  <>
    <div style={{ position: 'absolute', inset: 0, background: ACCENT, opacity: 0.1 * on }} />
    <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: bar, background: ACCENT, transformOrigin: 'center top', transform: `scaleY(${on})`, opacity: on > 0 ? 1 : 0 }} />
  </>
);

const Hook: React.FC<View> = ({ s, t }) => {
  const { hair } = toneOf(s.dark);
  const C = COPY.hook;
  const chip = { top: 960, w: (COL - 20) / 2, h: 180, gap: 20 };
  return (
    <Drift s={s} t={t}>
      <Row top={410} style={{ ...type('latin', 800, 92, 1.05), letterSpacing: '-0.025em', ...rise(t, 0.05) }}>{C.title}</Row>
      <Row top={834} style={{ ...type('latin', 400, 36, 1.2), letterSpacing: '-0.005em', whiteSpace: 'nowrap', ...rise(t, 0.12) }}>{C.sub}</Row>
      {BLOODS.map((x, k) => (
        <div key={x.type} style={{ position: 'absolute', left: SAFE.left + (k % 2) * (chip.w + chip.gap), top: chip.top + Math.floor(k / 2) * (chip.h + chip.gap), width: chip.w, height: chip.h, ...rise(t, 0.18 + k * 0.05) }}>
          <div style={{ position: 'absolute', inset: 0, boxSizing: 'border-box', border: `1px solid ${hair}` }} />
          <Mark on={lit(t, TOUR[k])} bar={8} />
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('latin', 800, 84), letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>{x.label}</div>
        </div>
      ))}
    </Drift>
  );
};

// 네 줄 큰 카드 — 소진이 읽는 줄이 켜지고 나머지 줄은 한 걸음 물러난다
const ROWS = { top: 404, h: 238 };
const Grid: React.FC<View> = ({ s, t }) => {
  const { hair } = toneOf(s.dark);
  const focus = ramp(t, BLOODS[0].on[0], 0.2);
  return (
    <Drift s={s} t={t}>
      {BLOODS.map((x, k) => {
        const on = lit(t, x.on);
        return (
          <div key={x.type} style={{ position: 'absolute', left: SAFE.left, top: ROWS.top + k * ROWS.h, width: COL, height: ROWS.h, ...rise(t, s.from + 0.05 + k * 0.08) }}>
            <Mark on={on} bar={10} />
            <div style={{ opacity: 1 - 0.45 * focus * (1 - on) }}>
              <div style={{ position: 'absolute', left: 32, top: 40, ...type('latin', 800, 60, 1.1), letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>{x.label}</div>
              <div style={{ position: 'absolute', left: 272, top: 24, ...type('ko', 800, 92, 1.1), letterSpacing: '-0.03em', whiteSpace: 'nowrap', transformOrigin: 'left center', transform: `scale(${1 + 0.04 * on})` }}>{x.ko}</div>
              <div style={{ position: 'absolute', right: 24, top: 64, ...type('latin', 600, 38, 1.15), whiteSpace: 'nowrap' }}>{x.reading}</div>
              <div style={{ position: 'absolute', left: 276, top: 156, ...type('latin', 400, 40, 1.15), whiteSpace: 'nowrap' }}>{x.meaning}</div>
            </div>
          </div>
        );
      })}
      {[0, 1, 2, 3, 4].map((r) => <Line key={r} top={ROWS.top + r * ROWS.h} color={hair} grow={ramp(t, s.from + 0.05 + r * 0.04, 0.45)} />)}
    </Drift>
  );
};

// 획순 — 옅은 밑글씨 위에 획을 차례로 긋고, 쓰는 동안 붓끝에 빨간 점이 따라간다
const Ink: React.FC<{ t: number; color: string }> = ({ t, color }) => {
  const line = { fill: 'none', strokeWidth: WRITE.s * 0.1, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  const last = WRITE.strokes[WRITE.strokes.length - 1];
  const k = WRITE.strokes.filter((st) => t >= st.t[0]).length - 1;
  const writing = k >= 0 && t <= last.t[1];
  const now = WRITE.strokes[Math.max(0, k)];
  const tip = at(now.d, interpolate(t, [now.t[0], now.t[1]], [0, 1], { ...clamp, easing: PEN }));
  return (
    <svg width={1080} height={1920} style={{ position: 'absolute', inset: 0 }}>
      <g opacity={0.36}>{WRITE.strokes.map((st, i) => <path key={i} d={st.d} stroke={color} {...line} />)}</g>
      {WRITE.strokes.map((st, i) => {
        const p = interpolate(t, [st.t[0], st.t[1]], [0, 1], { ...clamp, easing: PEN });
        if (p <= 0) return null;
        const ev = evolvePath(p, st.d);
        return <path key={i} d={st.d} stroke={color} strokeDasharray={ev.strokeDasharray} strokeDashoffset={ev.strokeDashoffset} {...line} />;
      })}
      {writing ? <circle cx={tip[0]} cy={tip[1]} r={WRITE.s * 0.07} fill={ACCENT} /> : null}
    </svg>
  );
};

const Example: React.FC<View> = ({ s, t }) => {
  const tone = toneOf(s.dark);
  const C = COPY.example;
  const center = { textAlign: 'center' } as const;
  // 완성 순간(17.00초) — 글자가 한 번 살짝 커졌다 돌아오고, 빨간 밑줄이 그어지며 읽기 · 뜻이 함께 뜬다
  const pulse = Math.sin(Math.PI * interpolate(t, [WORD_DONE, WORD_DONE + 0.5], [0, 1], clamp));
  const under = ramp(t, WORD_DONE, 0.35);
  return (
    <Drift s={s} t={t}>
      <AbsoluteFill style={{ opacity: ramp(t, s.from + 0.05, 0.35), transformOrigin: `${SAFE.left + COL / 2}px ${WRITE.cy}px`, transform: `scale(${1 + 0.03 * pulse})` }}>
        <Ink t={t} color={tone.fg} />
      </AbsoluteFill>
      <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: WRITE.cy + WRITE.s / 2 + 44, height: 6, background: ACCENT, transform: `scaleX(${under})` }} />
      <Row top={980} style={{ ...center, ...type('latin', 800, 120, 1.1), letterSpacing: '-0.02em', ...rise(t, WORD_DONE) }}>{C.reading}</Row>
      <Row top={1146} style={{ ...center, ...type('latin', 400, 60, 1.2), ...rise(t, WORD_DONE) }}>{C.meaning}</Row>
    </Drift>
  );
};

const Cta: React.FC<View> = ({ s, t }) => {
  const { hair } = toneOf(s.dark);
  const C = COPY.cta;
  const breath = Math.sin((t - s.from) * Math.PI * 1.6) * 6;
  const chip = { top: 652, w: (COL - 20) / 2, h: 116, gap: 20 };
  // 질문 · 칩 넷 · 안내 · 보조 · 손잡이를 한 덩이로 묶어 장면 첫 순간에 함께 띄운다(뒤늦게 새 글이 뜨지 않게)
  return (
    <Drift s={s} t={t}>
      <AbsoluteFill style={rise(t, s.from)}>
        <Row top={404} style={{ ...type('latin', 800, 96, 1.05), letterSpacing: '-0.025em' }}>{C.question}</Row>
        {BLOODS.map((x, k) => (
          <div key={x.type} style={{ position: 'absolute', left: SAFE.left + (k % 2) * (chip.w + chip.gap), top: chip.top + Math.floor(k / 2) * (chip.h + chip.gap), width: chip.w, height: chip.h, boxSizing: 'border-box', border: `1px solid ${hair}`, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('latin', 800, 50), whiteSpace: 'pre' }}>
            {x.type}
            {' · '}
            <span style={{ fontFamily: KO }}>{x.ko}</span>
          </div>
        ))}
        <Row top={958} style={{ ...type('latin', 800, 54, 1.16), letterSpacing: '-0.015em' }}>
          {C.action}{' '}<span style={{ display: 'inline-block', transform: `translateY(${breath}px)` }}>{C.arrow}</span>
        </Row>
        <Row top={1132} style={type('latin', 400, 40, 1.25)}>
          {C.share.split(/(?<=\?) /).map((x, i) => <React.Fragment key={x}>{i ? ' ' : ''}<span style={{ display: 'inline-block' }}>{x}</span></React.Fragment>)}
        </Row>
        <Line top={1290} color={hair} />
        <Row top={1316} style={type('mono', 500, 34)}>{C.handle}</Row>
      </AbsoluteFill>
    </Drift>
  );
};

const VIEW: Record<Scene['kind'], React.FC<View>> = { hook: Hook, grid: Grid, example: Example, cta: Cta };

// 배경음 크기 — 말이 쉬는 구간에서만 0.44로 올라갔다 내려오고, 25.2~26.0초에 0으로 잦아든다
const bgmVolume = (frame: number) => {
  const t = frame / FPS;
  const open = Math.max(...BGM_OPEN.map(([a, b]) => interpolate(t, [a, a + BGM_RAMP, b - BGM_RAMP, b], [0, 1, 1, 0], clamp)));
  return (BGM_LOW + (BGM_HIGH - BGM_LOW) * open) * interpolate(t, BGM_FADE, [1, 0], clamp);
};

const Sound: React.FC = () => (
  <>
    {/* 배경음은 28초짜리를 처음부터 틀고 26초에서 끝난다 */}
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
