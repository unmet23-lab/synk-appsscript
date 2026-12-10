// LAB 참여그래픽 「생일한국이름」 몽골어 22초 — 이미지 없이 글자와 한글 획순만으로 그린다.
// 디자인 바닥선: 순수 흑 ↔ 종이 장면 교차, 1px 선, SUIT · Inter Tight 300 대 800 · DM Mono. 포인트 #E11D48는 진행 줄과 예시 칸 표시 두 자리뿐.
// 움직임: 한 장면의 글은 0.05~0.30초에 함께 떠오르고, 그 뒤로는 글 층 전체가 아주 천천히 위로 흐른다(선과 칸은 제자리).
import { evolvePath } from '@remotion/paths';
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { FPS, fr } from '../film/timeline';
import { LATIN } from '../lib/fonts';
import { BGM, BGM_FADE, BGM_HIGH, BGM_LOW, BGM_OPEN, BGM_RAMP, CUES } from './config';
import { BRAND, COPY, DAY_PICK, DAYS, HANDLE, MONTH_PICK, MONTHS } from './copy';
import { ACCENT, COL, DAY_MARK, MONTH_MARK, NAME_DONE, SAFE, sceneAt, SCENES, TOTAL, WRITE } from './timeline';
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

// DM Mono에는 키릴과 화살표가 없다 — 그 글자만 Inter Tight로 보인다(다른 서체로 새지 않게)
const mixed = (text: string) => text.split(/(→|[А-Яа-яЁёӨөҮү]+(?: [А-Яа-яЁёӨөҮү]+)*)/).map((part, k) => (k % 2 ? <span key={k} style={{ fontFamily: LATIN }}>{part}</span> : part));

type View = { s: Scene; t: number };

// 글 층 — 장면 가운데 때에 제 자리를 지나도록 일정한 빠르기로 위로 흐른다. 정지 구간 검사(0.5초 평균 0.15)에 걸리지 않을 만큼만 움직인다.
// will-change와 아주 작은 회전이 있어야 크롬이 글 자리를 정수 px로 맞추지 않아 움직임이 뚝뚝 끊기지 않는다.
const DRIFT: Record<Scene['kind'], number> = { hook: 10, months: 11, days: 10, example: 17, cta: 10 }; // 초당 px
const Drift: React.FC<View & { children: React.ReactNode }> = ({ s, t, children }) => (
  <AbsoluteFill style={{ willChange: 'transform', transform: `translateY(${((s.from + s.to) / 2 - t) * DRIFT[s.kind]}px) rotate(0.01deg)` }}>{children}</AbsoluteFill>
);

const Chrome: React.FC<View> = ({ s, t }) => {
  const tone = toneOf(s.dark);
  return (
    <>
      <Row top={SAFE.top} style={{ display: 'flex', justifyContent: 'space-between', ...type('mono', 300, 24), letterSpacing: 4 }}>
        <div>{BRAND}</div>
        <div style={{ marginRight: -4 }}>{`${pad2(s.i + 1)} / ${pad2(SCENES.length)}`}</div>
      </Row>
      <Line top={196} color={tone.hair} />
      <div style={{ position: 'absolute', left: SAFE.left, top: 195, width: COL * Math.min(1, t / TOTAL), height: 2, background: ACCENT }} />
    </>
  );
};

const Hook: React.FC<View> = ({ s, t }) => {
  const { hair } = toneOf(s.dark);
  const C = COPY.hook;
  const bar = { top: 1130, h: 180 };
  return (
    <>
      <Line top={890} color={hair} grow={ramp(t, 0.1, 0.5)} />
      <Line top={bar.top} color={hair} grow={ramp(t, 0.15, 0.5)} />
      <Line top={bar.top + bar.h} color={hair} grow={ramp(t, 0.2, 0.5)} />
      <div style={{ position: 'absolute', left: SAFE.left + COL / 2, top: bar.top, width: 1, height: bar.h, background: hair, opacity: ramp(t, 0.2, 0.4) }} />
      <Drift s={s} t={t}>
        <Row top={390} style={{ ...type('mono', 500, 40), ...rise(t, 0.05) }}>{mixed(C.preview)}</Row>
        <Row top={498} style={{ ...type('latin', 800, 96, 1.05), letterSpacing: '-0.02em', ...rise(t, 0.05) }}>{C.title}</Row>
        <Row top={946} style={{ ...type('latin', 300, 44, 1.2), ...rise(t, 0.15) }}>{C.sub}</Row>
        {C.rules.map((r, k) => (
          <div key={r.no} style={{ position: 'absolute', left: SAFE.left + k * (COL / 2) + (k ? 28 : 0), top: bar.top + 40, width: COL / 2 - 28, ...rise(t, 0.2 + k * 0.05) }}>
            <div style={type('mono', 500, 28)}>{r.no}</div>
            <div style={{ ...type('latin', 300, 38, 1.2), marginTop: 22 }}>{r.text}</div>
          </div>
        ))}
      </Drift>
    </>
  );
};

// 두 칸 폭 격자 — 선과 예시 칸 표시는 제자리, 글만 글 층에서 흐른다
type GridProps = View & { top: number; rowH: number; rows: number; pick: number; mark: number; tint: number; cell: (k: number) => React.ReactNode };
const Grid: React.FC<GridProps> = ({ s, t, top, rowH, rows, pick, mark, tint, cell }) => {
  const { hair } = toneOf(s.dark);
  const w = COL / 2;
  const on = ramp(t, mark, 0.25);
  const place = (k: number) => ({ left: SAFE.left + (k % 2) * w, top: top + Math.floor(k / 2) * rowH });
  return (
    <>
      <div style={{ position: 'absolute', ...place(pick), width: w, height: rowH, background: `rgba(225,29,72,${tint * on})` }} />
      {Array.from({ length: rows + 1 }, (_, r) => <Line key={r} top={top + r * rowH} color={hair} grow={ramp(t, s.from + 0.05 + r * 0.04, 0.45)} />)}
      <div style={{ position: 'absolute', left: SAFE.left + w, top, width: 1, height: rows * rowH, background: hair, opacity: ramp(t, s.from + 0.05, 0.4) }} />
      <div style={{ position: 'absolute', ...place(pick), width: 4, height: rowH, background: ACCENT, transformOrigin: 'center top', transform: `scaleY(${on})` }} />
      <Drift s={s} t={t}>
        {Array.from({ length: rows * 2 }, (_, k) => (
          <div key={k} style={{ position: 'absolute', ...place(k), width: w, height: rowH, ...rise(t, s.from + 0.05 + (k / (rows * 2 - 1)) * 0.25) }}>{cell(k)}</div>
        ))}
      </Drift>
    </>
  );
};

const Head: React.FC<View & { title: string; sub: string; size: number; top: number }> = ({ s, t, title, sub, size, top }) => (
  <Drift s={s} t={t}>
    <Row top={top} style={{ ...type('latin', 800, size, 1.1), letterSpacing: '-0.015em', ...rise(t, s.from + 0.05) }}>{title}</Row>
    <Row top={top + size * 1.1 + 18} style={{ ...type('latin', 300, 34, 1.2), ...rise(t, s.from + 0.1) }}>{sub}</Row>
  </Drift>
);

const Months: React.FC<View> = ({ s, t }) => (
  <>
    <Head s={s} t={t} title={COPY.months.title} sub={COPY.months.sub} size={48} top={270} />
    <Grid s={s} t={t} top={440} rowH={330} rows={3} pick={MONTH_PICK} mark={MONTH_MARK} tint={0.06} cell={(k) => {
      const m = MONTHS[k];
      return (
        <>
          <div style={{ position: 'absolute', left: 24, top: 36, ...type('mono', 500, 28) }}>{m.label}</div>
          <div style={{ position: 'absolute', left: 0, right: 0, top: 96, textAlign: 'center', ...type('ko', 800, 128) }}>{m.ko}</div>
          <div style={{ position: 'absolute', left: 0, right: 0, top: 250, textAlign: 'center', ...type('latin', 500, 38) }}>{m.cyrl}</div>
        </>
      );
    }} />
  </>
);

const Days: React.FC<View> = ({ s, t }) => (
  <>
    <Head s={s} t={t} title={COPY.days.title} sub={COPY.days.sub} size={44} top={260} />
    <Grid s={s} t={t} top={410} rowH={220} rows={5} pick={DAY_PICK} mark={DAY_MARK} tint={0.12} cell={(k) => {
      const d = DAYS[k];
      return (
        <div style={{ position: 'absolute', inset: '20px 22px', display: 'flex', alignItems: 'center' }}>
          <div style={{ width: 48, flexShrink: 0, ...type('mono', 500, 34) }}>{d.digit}</div>
          <div style={{ width: 136, flexShrink: 0, ...type('ko', 800, 58), whiteSpace: 'nowrap', letterSpacing: '-0.02em' }}>{d.ko}</div>
          <div style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap' }}>
            <div style={type('latin', 600, 28, 1.2)}>{d.cyrl}</div>
            <div style={{ ...type('latin', 300, 24, 1.2), marginTop: 8, opacity: 0.78 }}>{d.meaning}</div>
          </div>
        </div>
      );
    }} />
  </>
);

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
  // 이름을 다 쓸 때까지 날짜와 공식이 아래에서 점점 느리게 올라와 자리를 잡는다 — 글 두 줄뿐인 앞 1초가 멈춰 보이지 않게
  const settle = interpolate(t, [s.from, NAME_DONE], [58, 0], { ...clamp, easing: Easing.out(Easing.quad) });
  const part = (x: { ko: string; cyrl: string }) => (
    <><span style={{ fontWeight: 700 }}>{x.ko}</span>{' '}<span style={type('latin', 300, 42)}>{x.cyrl}</span></>
  );
  return (
    <>
      <Line top={1140} color={tone.hair} grow={ramp(t, NAME_DONE, 0.45)} />
      <Drift s={s} t={t}>
        <div style={{ position: 'absolute', left: 0, top: settle }}>
          <Row top={360} style={{ ...center, ...type('mono', 300, 76), letterSpacing: 6, textIndent: 6, ...rise(t, s.from + 0.05) }}>{C.date}</Row>
          <Row top={484} style={{ ...center, ...type('ko', 300, 42, 1.2), ...rise(t, s.from + 0.15) }}>{part(C.family)}{'  +  '}{part(C.given)}</Row>
        </div>
        <Ink t={t} color={tone.fg} />
        <Row top={1212} style={{ ...center, ...type('latin', 800, 68, 1.1), letterSpacing: '-0.015em', ...rise(t, NAME_DONE) }}>{C.cyrl}</Row>
        <Row top={1308} style={{ ...center, ...type('latin', 300, 44, 1.2), ...rise(t, NAME_DONE) }}>{C.meaning}</Row>
      </Drift>
    </>
  );
};

const Cta: React.FC<View> = ({ s, t }) => {
  const { hair } = toneOf(s.dark);
  const C = COPY.cta;
  const breath = Math.sin((t - s.from) * Math.PI * 1.6) * 6;
  return (
    <>
      <Line top={486} color={hair} width={120} grow={ramp(t, s.from + 0.05, 0.4)} />
      <Line top={830} color={hair} grow={ramp(t, s.from + 0.15, 0.5)} />
      <Drift s={s} t={t}>
        <Row top={408} style={{ ...type('mono', 300, 30), ...rise(t, s.from + 0.05) }}>{mixed(C.recap)}</Row>
        <Row top={570} style={{ ...type('latin', 800, 78, 1.08), letterSpacing: '-0.02em', ...rise(t, s.from + 0.05) }}>{C.question}</Row>
        <Row top={892} style={rise(t, s.from + 0.2)}>
          <div data-synk-line="" style={type('latin', 700, 46, 1.18)}>
            {C.action}{' '}<span style={{ display: 'inline-block', transform: `translateY(${breath}px)` }}>{C.arrow}</span>
          </div>
        </Row>
        <Row top={984} style={rise(t, s.from + 0.25)}><div style={{ ...type('latin', 300, 38, 1.25), opacity: 0.82 }}>{C.share}</div></Row>
      </Drift>
      <Row top={1490} style={{ ...type('mono', 300, 28), ...rise(t, s.from + 0.3) }}>{HANDLE}</Row>
    </>
  );
};

const VIEW: Record<Scene['kind'], React.FC<View>> = { hook: Hook, months: Months, days: Days, example: Example, cta: Cta };

// 배경음 크기 — 말이 없는 구간에서만 올라갔다 내려오고, 마지막 0.8초에 0으로 잦아든다
const bgmVolume = (frame: number) => {
  const t = frame / FPS;
  const open = Math.max(...BGM_OPEN.map(([a, b]) => interpolate(t, [a, a + BGM_RAMP, b - BGM_RAMP, b], [0, 1, 1, 0], clamp)));
  return (BGM_LOW + (BGM_HIGH - BGM_LOW) * open) * interpolate(t, BGM_FADE, [1, 0], clamp);
};

const Sound: React.FC = () => (
  <>
    <Audio src={staticFile(BGM)} volume={bgmVolume} />
    {CUES.map((c) => (
      <Sequence key={`${c.file}@${c.at}`} from={fr(c.at)} layout="none"><Audio src={staticFile(c.file)} volume={c.vol} /></Sequence>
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
      <Body s={s} t={t} />
      <Chrome s={s} t={t} />
      <Sound />
    </AbsoluteFill>
  );
};
