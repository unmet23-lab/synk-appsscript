// LAB 참여그래픽 「한국 밸런스 게임 A vs B 2편」 몽골어 27.6초 — 이미지 없이 글자와 카드만으로 그린다.
// 디자인 바닥선: 백 → 흑 → 백 → 흑 → 백 장면 교차, 1px 선, SUIT · Inter Tight · DM Mono. #E11D48는 VS 배지와 켜진 카드 막대에만.
// 움직임: 글 층 전체가 초당 12px로 천천히 위로 흐르고(정지 0%), 훅의 А · Б 상자와 라운드 카드는 부드럽게 들어온다.
// 훅은 А · Б가 번갈아 켜지고, 라운드는 VS 선이 남은 시간을 채우다 한국어가 들릴 때 그 카드가 켜진다. 끝 장면은 모든 글이 한 번에 뜬다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { FPS } from '../film/timeline';
import { BGM, BGM_FADE, BGM_HIGH, BGM_LOW, BGM_OPEN, BGM_RAMP, CUES } from './config';
import { A, B, BRAND, CTA, HANDLE, HOOK, ROUNDS, VS } from './copy';
import type { Choice } from './copy';
import { SCENES } from './plan';
import type { Scene, Span } from './plan';
import { ACCENT, COL, DRIFT, LEFT, sceneAt, SPOT_SCALE, TOTAL_FRAMES, WHITE } from './timeline';
import { Bar, KeepTogether, LetterBox, Line, Row, toneOf, type, VsBadge } from './ui';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0, 0, 1);
const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n));
/** 들어오기 0~1 — start부터 len프레임 */
const enter = (frame: number, start: number, len = 12) => interpolate(frame, [start, start + len], [0, 1], { ...clamp, easing: EASE });

// 글 층 — 장면이 열릴 때 16px 아래에서 자리를 잡고, 그 뒤로 일정한 빠르기로 흐른다.
// will-change와 아주 작은 회전이 있어야 크롬이 글 자리를 정수 px로 맞추지 않아 움직임이 뚝뚝 끊기지 않는다.
const Drift: React.FC<{ s: Scene; frame: number; children: React.ReactNode }> = ({ s, frame, children }) => {
  const flow = (((s.from + s.to) / 2 - frame) / FPS) * DRIFT;
  const settle = interpolate(frame, [s.from, s.from + 12], [16, 0], { ...clamp, easing: EASE });
  return <AbsoluteFill style={{ willChange: 'transform', transform: `translateY(${flow + settle}px) rotate(0.01deg)` }}>{children}</AbsoluteFill>;
};

// 머리글 — 훅 · 끝은 SYNK LAB, 라운드는 그 라운드 제목. 오른쪽은 장면 번호, 아래 1px 선 위로 전체 진행 줄이 찬다.
const Chrome: React.FC<{ s: Scene; frame: number }> = ({ s, frame }) => {
  const tone = toneOf(s.dark);
  return (
    <>
      <Row top={286} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        {s.kind === 'round'
          ? <div style={{ ...type('latin', 700, 32), letterSpacing: '-0.01em' }}>{ROUNDS[s.round].title}</div>
          : <div style={{ ...type('mono', 500, 26), letterSpacing: 4 }}>{BRAND}</div>}
        <div style={{ ...type('mono', 500, 26), letterSpacing: 4, marginRight: -4 }}>{`${pad2(SCENES.indexOf(s) + 1)} / ${pad2(SCENES.length)}`}</div>
      </Row>
      <Line top={333} color={tone.hair} />
      <div style={{ position: 'absolute', left: LEFT, top: 332, width: (COL * frame) / (TOTAL_FRAMES - 1), height: 3, background: tone.fg }} />
    </>
  );
};

const Hook: React.FC<{ s: Scene; frame: number }> = ({ s, frame }) => {
  const tone = toneOf(s.dark);
  const box = 248;
  const vs = 124;
  // А · Б가 1.2초마다 번갈아 켜진다(들어오기가 끝난 뒤부터)
  const t = Math.max(0, frame - s.from - 30) / FPS;
  const swing = 0.5 - 0.5 * Math.cos((t * Math.PI) / 1.2);
  const live = enter(frame, s.from + 26, 10);
  const fillA = live * (1 - swing);
  const fillB = live * swing;
  const pop = (start: number) => {
    const p = enter(frame, s.from + start, 14);
    return { opacity: p, transform: `translateY(${(1 - p) * 28}px) scale(${0.92 + 0.08 * p})` };
  };
  return (
    <Row top={392} style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ ...type('latin', 800, 94, 1.04), letterSpacing: '-0.025em' }}>
        <KeepTogether text={HOOK.title} keep={HOOK.keep} />
      </div>
      <div style={{ marginTop: 36, ...type('latin', 400, 46, 1.2) }}>{HOOK.sub}</div>
      <div style={{ marginTop: 64, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={pop(0)}><LetterBox size={box} fg={tone.fg} bg={tone.bg} fill={fillA}>{A}</LetterBox></div>
        <div style={pop(3)}><VsBadge size={vs} bg={ACCENT} fg={WHITE} border={ACCENT}>{VS}</VsBadge></div>
        <div style={pop(6)}><LetterBox size={box} fg={tone.fg} bg={tone.bg} fill={fillB}>{B}</LetterBox></div>
      </div>
    </Row>
  );
};

const CARD_H = 400;
/** 켜짐 0~1 — 4프레임에 켜지고 끝 4프레임에 꺼진다 */
const lit = (frame: number, [a, b]: Span) => interpolate(frame, [a, a + 4, b - 4, b], [0, 1, 1, 0], { ...clamp, easing: EASE });
/** 한글 글자 크기 — 카드 안쪽 664px에 들게, 한 라운드의 두 카드는 같은 크기로 */
const koWidthEm = (ko: string) => [...ko].reduce((w, ch) => w + (ch === ' ' ? 0.3 : 0.96), 0);
const koSize = (r: { a: Choice; b: Choice }) => Math.min(200, Math.floor(664 / Math.max(koWidthEm(r.a.ko), koWidthEm(r.b.ko))));

const Card: React.FC<{ c: Choice; top: number; on: number; inn: number; size: number; dark: boolean }> = ({ c, top, on, inn, size, dark }) => {
  const tone = toneOf(dark);
  return (
    <div style={{ position: 'absolute', left: LEFT, top, width: COL, height: CARD_H, background: tone.card, opacity: inn, transform: `translateY(${(1 - inn) * 32}px) scale(${1 + (SPOT_SCALE - 1) * on})` }}>
      <div style={{ position: 'absolute', inset: 0, border: `1px solid ${tone.hair}` }} />
      <div style={{ position: 'absolute', inset: 0, border: `2px solid ${tone.fg}`, opacity: on }} />
      <Bar width={12} on={on} />
      {/* А · Б는 키릴이라 DM Mono 대신 Inter Tight로 쓴다 */}
      <div style={{ position: 'absolute', right: 30, top: 30, width: 64, height: 64, boxSizing: 'border-box', border: `1px solid ${tone.fg}`, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('latin', 700, 36) }}>{c.badge}</div>
      <div style={{ position: 'absolute', left: 40, top: 24, height: 224, display: 'flex', alignItems: 'center', ...type('ko', 800, size), letterSpacing: '-0.04em', whiteSpace: 'nowrap' }}>{c.ko}</div>
      <div style={{ position: 'absolute', left: 44, top: 264, ...type('latin', 700, 50) }}>{c.cyrl}</div>
      <div style={{ position: 'absolute', left: 44, top: 334, ...type('latin', 400, 38), whiteSpace: 'nowrap' }}>{c.meaning}</div>
    </div>
  );
};

const Round: React.FC<{ s: Extract<Scene, { kind: 'round' }>; frame: number }> = ({ s, frame }) => {
  const tone = toneOf(s.dark);
  const R = ROUNDS[s.round];
  const topA = 420;
  const topB = topA + CARD_H + 96;
  const mid = (topA + CARD_H + topB) / 2;
  const passed = interpolate(frame, [s.from, s.to - 1], [0, 1], clamp);
  const size = koSize(R);
  const vsIn = enter(frame, s.from + 6, 12);
  return (
    <>
      {/* VS 선이 그 라운드의 타이머다 — 왼쪽에서 오른쪽으로 차오르고, 빨간 VS 배지가 그 위에 앉는다 */}
      <Line top={mid} color={tone.hair} />
      <div style={{ position: 'absolute', left: LEFT, top: mid - 3, width: COL * passed, height: 6, background: tone.fg }} />
      <Card c={R.a} top={topA} on={lit(frame, s.spot.a)} inn={enter(frame, s.from)} size={size} dark={s.dark} />
      <Card c={R.b} top={topB} on={lit(frame, s.spot.b)} inn={enter(frame, s.from + 4)} size={size} dark={s.dark} />
      <div style={{ position: 'absolute', left: LEFT + COL / 2 - 40, top: mid - 40, opacity: vsIn, transform: `scale(${0.8 + 0.2 * vsIn})` }}>
        <VsBadge size={80} bg={ACCENT} fg={WHITE} border={ACCENT}>{VS}</VsBadge>
      </div>
    </>
  );
};

// 끝 장면 — 모든 글이 장면 첫 프레임에 한 번에 뜬다(연쇄 등장 없음). 움직임은 글 층 흐름과 화살표 숨쉬기뿐이다.
const Cta: React.FC<{ s: Scene; frame: number }> = ({ s, frame }) => {
  const tone = toneOf(s.dark);
  const breath = Math.sin(((frame - s.from) / FPS) * Math.PI * 1.6) * 6;
  const row = 78;
  return (
    <Row top={392} style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ ...type('latin', 800, 92, 1.06), letterSpacing: '-0.025em' }}>{CTA.question}</div>
      <div style={{ marginTop: 40, borderBottom: `1px solid ${tone.hair}` }}>
        {CTA.summary.map((p) => (
          <div key={p.no} style={{ height: row, boxSizing: 'border-box', borderTop: `1px solid ${tone.hair}`, display: 'flex', alignItems: 'center' }}>
            <div style={{ width: 96, ...type('mono', 500, 32) }}>{p.no}</div>
            <div style={{ ...type('ko', 700, 46), letterSpacing: '-0.02em' }}>{p.pair}</div>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 44, boxSizing: 'border-box', border: `3px solid ${tone.fg}`, padding: '30px 34px', ...type('latin', 500, 50, 1.28) }}>
        {CTA.example[0]}<span style={{ fontWeight: 800, whiteSpace: 'nowrap' }}>{CTA.example[1]}</span>{CTA.example[2]}
        <span style={{ display: 'inline-block', transform: `translateY(${breath}px)` }}>{CTA.arrow}</span>
      </div>
      <div style={{ marginTop: 36, ...type('latin', 400, 44, 1.25), textWrap: 'balance' }}>{CTA.share}</div>
      <div style={{ marginTop: 36, ...type('mono', 500, 36) }}>{HANDLE}</div>
    </Row>
  );
};

// 배경음 크기 — 장면이 바뀌는 짧은 쉼에서만 올라갔다 내려오고, 마지막 0.8초에 0으로 잦아든다.
// 쉼이 3~4프레임이라 오르내림은 쉼 길이의 절반 아래로 줄인다(interpolate 입력은 늘 올라가야 한다).
const bgmVolume = (frame: number) => {
  const open = Math.max(...BGM_OPEN.map(([a, b]) => {
    const r = Math.min(BGM_RAMP, Math.floor((b - a - 1) / 2));
    return r < 1 ? 0 : interpolate(frame, [a, a + r, b - r, b], [0, 1, 1, 0], clamp);
  }));
  return (BGM_LOW + (BGM_HIGH - BGM_LOW) * open) * interpolate(frame, BGM_FADE, [1, 0], clamp);
};

const Sound: React.FC = () => (
  <>
    <Audio src={staticFile(BGM)} volume={bgmVolume} />
    {CUES.map((c) => (
      <Sequence key={`${c.file}@${c.from}`} from={c.from} layout="none"><Audio src={staticFile(c.file)} volume={c.vol} /></Sequence>
    ))}
  </>
);

export const Film: React.FC = () => {
  const frame = useCurrentFrame();
  const s = sceneAt(frame);
  const tone = toneOf(s.dark);
  return (
    <AbsoluteFill style={{ backgroundColor: tone.bg, color: tone.fg }}>
      <Drift s={s} frame={frame}>
        {s.kind === 'hook' ? <Hook s={s} frame={frame} /> : s.kind === 'round' ? <Round s={s} frame={frame} /> : <Cta s={s} frame={frame} />}
      </Drift>
      <Chrome s={s} frame={frame} />
      <Sound />
    </AbsoluteFill>
  );
};
