// LAB 참여그래픽 「한국 밸런스 게임 A vs B 3라운드」 몽골어 25.8초 — 이미지 없이 글자와 카드만으로 그린다.
// 디자인 바닥선: 백 → 흑 → 백 → 흑 → 백 장면 교차, 1px 선, SUIT · Inter Tight · DM Mono.
// 움직임: 한 장면의 글은 첫 프레임부터 모두 보이고, 글 층 전체가 천천히 위로 흐른다. 라운드는 VS 선이 남은 시간을 채우고, 한국어가 들릴 때 그 카드가 켜진다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { FPS } from '../film/timeline';
import { BGM, BGM_FADE, BGM_HIGH, BGM_LOW, BGM_OPEN, BGM_RAMP, CUES } from './config';
import { BRAND, CTA, HANDLE, HOOK, ROUNDS, VS } from './copy';
import type { Choice } from './copy';
import { SCENES } from './plan';
import type { Scene, Span } from './plan';
import { ACCENT, COL, DRIFT, LEFT, sceneAt, SPOT_SCALE, TOTAL_FRAMES } from './timeline';
import { Badge, Bar, Line, Row, toneOf, type, VsBadge } from './ui';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0, 0, 1);
const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n));

// 글 층 — 장면이 열릴 때 16px 아래에서 자리를 잡고, 그 뒤로 일정한 빠르기로 흐른다.
// will-change와 아주 작은 회전이 있어야 크롬이 글 자리를 정수 px로 맞추지 않아 움직임이 뚝뚝 끊기지 않는다.
const Drift: React.FC<{ s: Scene; frame: number; children: React.ReactNode }> = ({ s, frame, children }) => {
  const flow = (((s.from + s.to) / 2 - frame) / FPS) * DRIFT;
  const settle = interpolate(frame, [s.from, s.from + 12], [16, 0], { ...clamp, easing: EASE });
  return <AbsoluteFill style={{ willChange: 'transform', transform: `translateY(${flow + settle}px) rotate(0.01deg)` }}>{children}</AbsoluteFill>;
};

const Chrome: React.FC<{ s: Scene; frame: number }> = ({ s, frame }) => (
  <>
    <Row top={286} style={{ display: 'flex', justifyContent: 'space-between', ...type('mono', 500, 26), letterSpacing: 4 }}>
      <div>{BRAND}</div>
      <div style={{ marginRight: -4 }}>{`${pad2(SCENES.indexOf(s) + 1)} / ${pad2(SCENES.length)}`}</div>
    </Row>
    <Line top={329} color={toneOf(s.dark).hair} />
    <div style={{ position: 'absolute', left: LEFT, top: 328, width: (COL * frame) / (TOTAL_FRAMES - 1), height: 3, background: ACCENT }} />
  </>
);

const Hook: React.FC<{ s: Scene }> = ({ s }) => {
  const { hair } = toneOf(s.dark);
  const list = { top: 986, h: 108 };
  return (
    <>
      {/* нэгийг нь л은 한 덩이로 읽히게 줄이 갈라지지 않는다 */}
      <Row top={400} style={{ ...type('latin', 800, 112, 1.04), letterSpacing: '-0.025em' }}>
        {HOOK.title.split(HOOK.keep)[0]}<span style={{ whiteSpace: 'nowrap' }}>{HOOK.keep}</span>{HOOK.title.split(HOOK.keep)[1]}
      </Row>
      <Row top={894} style={type('latin', 400, 46, 1.2)}>{HOOK.sub}</Row>
      {HOOK.preview.map((p, k) => (
        <Row key={p.no} top={list.top + k * list.h} style={{ height: list.h, boxSizing: 'border-box', borderTop: `1px solid ${hair}`, display: 'flex', alignItems: 'center' }}>
          <div style={{ width: 110, ...type('mono', 500, 34) }}>{p.no}</div>
          <div style={{ ...type('ko', 700, 58), letterSpacing: '-0.02em' }}>{p.pair}</div>
        </Row>
      ))}
      <Line top={list.top + 3 * list.h} color={hair} />
    </>
  );
};

const CARD_H = 370;
/** 켜짐 0~1 — 4프레임에 켜지고 끝 4프레임에 꺼진다 */
const lit = (frame: number, [a, b]: Span) => interpolate(frame, [a, a + 4, b - 4, b], [0, 1, 1, 0], { ...clamp, easing: EASE });

const Card: React.FC<{ c: Choice; top: number; on: number; dark: boolean }> = ({ c, top, on, dark }) => {
  const tone = toneOf(dark);
  return (
    <div style={{ position: 'absolute', left: LEFT, top, width: COL, height: CARD_H, background: tone.card, transform: `scale(${1 + (SPOT_SCALE - 1) * on})` }}>
      <div style={{ position: 'absolute', inset: 0, border: `1px solid ${tone.hair}` }} />
      <div style={{ position: 'absolute', inset: 0, border: `2px solid ${tone.fg}`, opacity: on }} />
      <Bar width={12} on={on} />
      <div style={{ position: 'absolute', right: 30, top: 30 }}><Badge color={tone.fg}>{c.badge}</Badge></div>
      <div style={{ position: 'absolute', left: 40, top: 28, ...type('ko', 800, 208), letterSpacing: '-0.04em', whiteSpace: 'nowrap' }}>{c.ko}</div>
      <div style={{ position: 'absolute', left: 44, top: 252, ...type('latin', 700, 48) }}>{c.cyrl}</div>
      <div style={{ position: 'absolute', left: 44, top: 314, ...type('latin', 400, 38), whiteSpace: 'nowrap' }}>{c.meaning}</div>
    </div>
  );
};

const Round: React.FC<{ s: Extract<Scene, { kind: 'round' }>; frame: number }> = ({ s, frame }) => {
  const tone = toneOf(s.dark);
  const R = ROUNDS[s.round];
  const topA = 490;
  const topB = 956;
  const mid = (topA + CARD_H + topB) / 2;
  const passed = interpolate(frame, [s.from, s.to - 1], [0, 1], clamp);
  return (
    <>
      <Row top={400} style={{ ...type('latin', 800, 58), letterSpacing: '-0.02em' }}>{R.title}</Row>
      {/* VS 선이 그 라운드의 타이머다 — 왼쪽에서 오른쪽으로 차오르고, 배지가 그 위에 앉는다 */}
      <Line top={mid} color={tone.hair} />
      <div style={{ position: 'absolute', left: LEFT, top: mid - 3, width: COL * passed, height: 6, background: tone.fg }} />
      <div style={{ position: 'absolute', left: LEFT + COL / 2 - 36, top: mid - 36 }}><VsBadge size={72} bg={tone.bg} fg={tone.fg} border={tone.fg}>{VS}</VsBadge></div>
      <Card c={R.a} top={topA} on={lit(frame, s.spot.a)} dark={s.dark} />
      <Card c={R.b} top={topB} on={lit(frame, s.spot.b)} dark={s.dark} />
    </>
  );
};

const Cta: React.FC<{ s: Scene; frame: number }> = ({ s, frame }) => {
  const { hair } = toneOf(s.dark);
  const breath = Math.sin(((frame - s.from) / FPS) * Math.PI * 1.6) * 6;
  return (
    <>
      <Row top={396} style={{ display: 'flex', justifyContent: 'space-between' }}>
        {CTA.chips.map((c) => (
          <div key={c} style={{ width: 264, height: 76, boxSizing: 'border-box', border: `1px solid ${hair}`, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('ko', 600, 27), whiteSpace: 'nowrap', letterSpacing: '-0.02em' }}>{c}</div>
        ))}
      </Row>
      <Row top={548} style={{ ...type('latin', 800, 96, 1.06), letterSpacing: '-0.025em' }}>{CTA.question}</Row>
      <Row top={822} style={{ boxSizing: 'border-box', border: `3px solid ${ACCENT}`, padding: '32px 34px', ...type('latin', 500, 54, 1.28) }}>
        {CTA.example[0]}<span style={{ fontWeight: 800, whiteSpace: 'nowrap' }}>{CTA.example[1]}</span>{CTA.example[2]}
        <span style={{ display: 'inline-block', transform: `translateY(${breath}px)` }}>{CTA.arrow}</span>
      </Row>
      <Row top={1094} style={{ ...type('latin', 400, 46, 1.25), textWrap: 'balance' }}>{CTA.share}</Row>
      <Row top={1280} style={type('mono', 500, 36)}>{HANDLE}</Row>
    </>
  );
};

// 배경음 크기 — 라운드가 바뀌는 호흡에서만 올라갔다 내려오고, 마지막 0.8초에 0으로 잦아든다
const bgmVolume = (frame: number) => {
  const open = Math.max(...BGM_OPEN.map(([a, b]) => interpolate(frame, [a, a + BGM_RAMP, b - BGM_RAMP, b], [0, 1, 1, 0], clamp)));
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
        {s.kind === 'hook' ? <Hook s={s} /> : s.kind === 'round' ? <Round s={s} frame={frame} /> : <Cta s={s} frame={frame} />}
      </Drift>
      <Chrome s={s} frame={frame} />
      <Sound />
    </AbsoluteFill>
  );
};
