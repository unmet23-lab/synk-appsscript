// LAB 댓글참여 「댓글사연풀이」 몽골어 2-р хэсэг 27.6초 — 이미지 없이 글자와 한글 획순만으로 그린다.
// 디자인 바닥선: 대표 홈페이지 v13 — 종이 ↔ 순수 흑 장면 교차(첫 장면은 종이 바탕 + 큰 흑 인용 카드, 끝 장면 흑), 1px 선, SUIT · Inter Tight · DM Mono. 포인트 #E11D48는 절제해서 쓴다.
// 움직임(정지 0%): 장면의 첫 글은 장면 시작에 함께 떠오르고, 다음 글은 0.83초 넘게 띄운다. 글 층 전체는 초당 12px(획순 장면은 18px)로 위로 흐르고,
// 뒤에는 옅은 가로선 층이 초당 24px로 흐르며(획순 장면은 조금 더 또렷하게), 위 진행 줄이 0%에서 100%로 찬다. 끝 장면의 글은 모두 한꺼번에 뜬다.
import { evolvePath } from '@remotion/paths';
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { at, FPS } from '../film/timeline';
import { LATIN } from '../lib/fonts';
import { BGM, BGM_FADE, BGM_HIGH, BGM_LOW, BGM_OPEN, BGM_RAMP, CUES } from './config';
import { HANDLE, COPY } from './copy';
import { ACCENT, CASUAL, CASUAL_ON, COL, DONE_AT, driftOf, INK, NAT, SAFE, sceneAt, SCENES, SLOW, TOTAL, WHITE, WRITE } from './timeline';
import type { Scene } from './timeline';
import { Line, mixed, Row, toneOf, type } from './ui';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0, 0, 1);
const PEN = Easing.bezier(0.35, 0.05, 0.4, 1);
const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n)); // tsconfig lib가 es2015라 문자열 채우기 함수를 직접 둔다
const ramp = (t: number, t0: number, d: number) => interpolate(t, [t0, t0 + d], [0, 1], { ...clamp, easing: EASE });
const rise = (t: number, t0: number): React.CSSProperties => {
  const p = ramp(t, t0, 0.35);
  return { opacity: p, transform: `translateY(${(1 - p) * 24}px)` };
};
/** 구간 [a, b] 안에서 켜졌다 꺼지는 세기(0~1) */
const pulse = (t: number, a: number, b: number, lead = 0.05, tail = 0.12) =>
  interpolate(t, [a - lead, a, b, b + tail], [0, 1, 1, 0], clamp);

type View = { s: Scene; t: number };

// 글 층 — 장면 가운데 때에 제 자리를 지나도록 초당 12px(획순 장면은 18px)로 위로 흐른다. 흐름 폭(±장면 길이/2 × 12px)까지 넣어 안전선 안에 자리를 잡았다.
// will-change와 아주 작은 회전이 있어야 크롬이 글 자리를 정수 px로 맞추지 않아 움직임이 뚝뚝 끊기지 않는다.
const Drift: React.FC<View & { children: React.ReactNode }> = ({ s, t, children }) => (
  <AbsoluteFill style={{ willChange: 'transform', transform: `translateY(${((s.from + s.to) / 2 - t) * driftOf(s)}px) rotate(0.01deg)` }}>{children}</AbsoluteFill>
);

// 배경 선 층 — 글이 적은 때에도 화면이 멈춰 보이지 않게 옅은 가로선이 초당 24px로 계속 위로 흐른다(글 없음).
// 획이 천천히 그려지는 획순 장면(bold)은 선을 0.09로 조금 더 또렷하게 둔다.
const FIELD_GAP = 160;
const Field: React.FC<{ t: number; dark: boolean; bold?: boolean }> = ({ t, dark, bold = false }) => {
  const off = (t * 24) % FIELD_GAP;
  const a = bold ? 0.09 : 0.05;
  const color = dark ? `rgba(255,255,255,${a})` : `rgba(10,10,10,${a})`;
  return (
    <AbsoluteFill style={{ willChange: 'transform', transform: `translateY(${-off}px) rotate(0.01deg)` }}>
      {Array.from({ length: Math.ceil(1920 / FIELD_GAP) + 2 }, (_, k) => (
        <div key={k} style={{ position: 'absolute', left: 0, width: 1080, top: k * FIELD_GAP, height: 1, background: color }} />
      ))}
    </AbsoluteFill>
  );
};

// 머리글 — 왼쪽은 장면 이름(문구표), 오른쪽은 쪽수. 글 위 끝 290(>= 285).
const Chrome: React.FC<View> = ({ s, t }) => {
  const tone = toneOf(s.dark);
  return (
    <>
      <Row top={290} style={{ display: 'flex', justifyContent: 'space-between', ...type('mono', 300, 24), letterSpacing: 4 }}>
        <div>{mixed(COPY.heads[s.i])}</div>
        <div style={{ marginRight: -4 }}>{`${pad2(s.i + 1)} / ${pad2(SCENES.length)}`}</div>
      </Row>
      <Line top={334} color={tone.hair} />
      <div style={{ position: 'absolute', left: SAFE.left, top: 333, width: COL * Math.min(1, t / TOTAL), height: 2, background: ACCENT }} />
    </>
  );
};

// 따옴표 장식 — 글자가 아닌 도형(화면 글 검사에 잡히지 않게)
const QuoteMark: React.FC<{ color: string }> = ({ color }) => {
  const one = 'M0 46 C0 18 10 4 30 0 L32 10 C20 14 15 22 15 30 L30 30 L30 60 L0 60 Z';
  return (
    <svg width={74} height={60} viewBox="0 0 74 60" style={{ display: 'block' }}>
      <path d={one} fill={color} />
      <path d={one} fill={color} transform="translate(40 0)" />
    </svg>
  );
};

// 1 · 훅(종이 바탕 + 가운데 큰 흑 인용 카드, 반전 매거진) — 카드는 y 400~1330, 안전선 폭 전부를 채운다(흐름 ±33px를 더해도 367~1363).
// 카드와 라벨 · 인용은 함께, 보조 글은 0.95초 뒤. 왼쪽 굵은 빨간 세로 막대가 위에서 아래로 그어진다.
const HOOK_CARD = { top: 400, h: 930 };
const Hook: React.FC<View> = ({ s, t }) => {
  const ink = toneOf(true);
  const C = COPY.hook;
  const bar = ramp(t, s.from + 0.1, 0.5);
  return (
    <Drift s={s} t={t}>
      <Row top={HOOK_CARD.top} style={rise(t, s.from)}>
        <div style={{ position: 'relative', height: HOOK_CARD.h, boxSizing: 'border-box', background: INK, color: WHITE, padding: '72px 56px 72px 76px', display: 'flex', flexDirection: 'column' }}>
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 12, background: ACCENT, transformOrigin: 'center top', transform: `scaleY(${bar})` }} />
          <div style={{ ...type('latin', 500, 36, 1.25), opacity: 0.78 }}>{C.label}</div>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <QuoteMark color={ACCENT} />
            <div style={{ ...type('latin', 800, 84, 1.1), letterSpacing: '-0.02em', marginTop: 28 }}>{C.quote}</div>
          </div>
          <div style={{ height: 1, background: ink.hair, marginBottom: 28, transformOrigin: 'left center', transform: `scaleX(${ramp(t, s.from + 0.95, 0.5)})` }} />
          <div style={{ ...type('latin', 300, 44, 1.22), ...rise(t, s.from + 0.95) }}>{C.sub}</div>
        </div>
      </Row>
    </Drift>
  );
};

const Ink: React.FC<{ t: number; color: string; guide: number }> = ({ t, color, guide }) => (
  <svg width={1080} height={1920} style={{ position: 'absolute', inset: 0 }}>
    {/* 따라 쓰기 밑글씨 — 같은 획을 0.14로 깔아 두고 그 위에 획순이 덧쓴다 */}
    <g opacity={0.14 * guide}>
      {WRITE.strokes.map((st, k) => (
        <path key={`g${k}`} d={st.d} fill="none" stroke={color} strokeWidth={WRITE.s * 0.13} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </g>
    {WRITE.strokes.map((st, k) => {
      const p = interpolate(t, [st.t[0], st.t[1]], [0, 1], { ...clamp, easing: PEN });
      if (p <= 0) return null;
      const ev = evolvePath(p, st.d);
      return <path key={k} d={st.d} fill="none" stroke={color} strokeWidth={WRITE.s * 0.13} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={ev.strokeDasharray} strokeDashoffset={ev.strokeDashoffset} />;
    })}
    {/* 펜 끝 — 지금 쓰는 획의 끝에만 작은 빨간 점(획순 포인트) */}
    {WRITE.strokes.map((st, k) => {
      if (t < st.t[0] || t > st.t[1]) return null;
      const p = interpolate(t, [st.t[0], st.t[1]], [0, 1], { ...clamp, easing: PEN });
      const [x, y] = at(st.d, p);
      return <circle key={`tip${k}`} cx={x} cy={y} r={WRITE.s * 0.055} fill={ACCENT} />;
    })}
  </svg>
);

// 2 · 한글 획순 + 소진 2단 발음(흑). 키릴 발음 · 뜻 · 두 배지는 완성(10.25초)에 함께 뜨고, 배지는 발음과 같은 때에 켜진다.
// 키릴 발음은 장면 끝까지 한 덩이 한 색으로 둔다(음절마다 색 · 크기를 바꾸면 글자 검사가 음절을 짧게 머무는 다른 글로 읽는다).
// 발음 진행은 아래 Удаан · Жирийн 바에만 보인다.
const Write: React.FC<View> = ({ s, t }) => {
  const tone = toneOf(s.dark);
  const C = COPY.write;
  const cellTop = WRITE.cy - WRITE.s / 2;
  const cells = ramp(t, s.from + 0.05, 0.5);
  const done = ramp(t, DONE_AT, 0.35);
  const rows = [
    { label: C.badges[0], win: SLOW, color: tone.fg },
    { label: C.badges[1], win: NAT, color: ACCENT },
  ];
  return (
    <Drift s={s} t={t}>
      {/* 쓰기 칸 — 글자가 아닌 1px 칸. 장면 시작에 그려지고 완성되면 옅어진다 */}
      {WRITE.sylX.map((x, k) => (
        <div key={`cell${k}`} style={{ position: 'absolute', left: x - WRITE.s / 2, top: cellTop, width: WRITE.s, height: WRITE.s, border: `1px solid ${tone.hair}`, opacity: cells * (1 - 0.6 * done), transform: `scale(${0.96 + 0.04 * cells})` }} />
      ))}
      <Ink t={t} color={tone.fg} guide={cells} />
      <Row top={770} style={{ textAlign: 'center', ...type('latin', 600, 72, 1.1), letterSpacing: '0.01em', ...rise(t, DONE_AT) }}>{C.cyrl}</Row>
      <Row top={870} style={{ textAlign: 'center', ...type('latin', 300, 42, 1.2), opacity: 0.85, ...rise(t, DONE_AT) }}>{C.meaning}</Row>
      {/* 2단 발음 배지 — 함께 뜨고, 발음과 같은 때에 켜진다 */}
      <Line top={980} color={tone.hair} grow={ramp(t, s.from + 0.2, 0.5)} />
      {rows.map((r, k) => {
        const on = pulse(t, r.win[0], r.win[1], 0.04, 0.2);
        const fill = interpolate(t, [r.win[0], r.win[1]], [0, 1], clamp);
        const top = 980 + k * 116;
        const lit = on > 0.5;
        return (
          <React.Fragment key={r.label}>
            <div style={{ position: 'absolute', left: SAFE.left, top: top + 1, width: 4, height: 114, background: r.color, transformOrigin: 'center top', transform: `scaleY(${on})` }} />
            <div style={{ position: 'absolute', left: SAFE.left + 32, top: top + 30, ...rise(t, DONE_AT) }}>
              <div style={{ display: 'inline-block', border: `1px solid ${lit ? r.color : tone.hair}`, background: lit ? r.color : 'transparent', color: lit ? (k === 1 ? WHITE : tone.bg) : tone.fg, padding: '8px 20px', ...type('latin', 600, 36, 1.2), opacity: 0.55 + 0.45 * Math.max(on, done * 0.5) }}>{r.label}</div>
            </div>
            <div style={{ position: 'absolute', left: SAFE.right - 360, top: top + 57, width: 360, height: 2, background: tone.hair, opacity: ramp(t, s.from + 0.3, 0.4) }} />
            <div style={{ position: 'absolute', left: SAFE.right - 360, top: top + 56, width: 360 * fill, height: 4, background: r.color }} />
            <Line top={top + 116} color={tone.hair} grow={ramp(t, s.from + 0.25 + k * 0.05, 0.5)} />
          </React.Fragment>
        );
      })}
    </Drift>
  );
};

// 3 · 쓰임 · 반말(종이) — 정중형은 밝은 카드, 반말은 흑 카드. 정중형 카드는 장면 시작, 반말 카드는 1.0초 뒤 옅게 뜨고 17.8초부터 빨간 테두리로 강조, 20.05초 반말 발음에 맞춰 켜진다.
// 강조 테두리와 빛은 카드 안쪽(inset)에 그려 x 72~908 안전선을 넘지 않는다.
const Note: React.FC<View> = ({ s, t }) => {
  const tone = toneOf(s.dark);
  const C = COPY.note;
  const k = ramp(t, CASUAL_ON, 0.3);
  const say = pulse(t, CASUAL[0], CASUAL[1], 0.05, 0.2);
  const card: React.CSSProperties = { position: 'relative', background: tone.card, border: `1px solid ${tone.hair}` };
  return (
    <Drift s={s} t={t}>
      <Row top={400} style={rise(t, s.from)}>
        <div style={{ ...card, padding: '40px 48px' }}>
          <div style={{ ...type('latin', 500, 30, 1.2), opacity: 0.7 }}>{C.polite.label}</div>
          <div style={{ ...type('ko', 800, 96, 1.1), letterSpacing: '-0.03em', marginTop: 14 }}>{C.polite.ko}</div>
          <div style={{ ...type('latin', 300, 40, 1.2), marginTop: 10 }}>{C.polite.cyrl}</div>
          <div style={{ height: 1, background: tone.hair, marginTop: 26 }} />
          <div style={{ ...type('latin', 400, 36, 1.3), marginTop: 22 }}>{C.polite.note}</div>
        </div>
      </Row>
      <Row top={890} style={rise(t, s.from + 1.0)}>
        <div style={{ ...card, background: INK, color: WHITE, border: `1px solid ${INK}`, opacity: 0.5 + 0.5 * k, padding: '36px 48px', transform: `translateY(${-10 * k}px)`, boxShadow: `inset 0 0 0 ${2 * k}px rgba(225,29,72,${k}), inset 0 0 ${48 * say}px rgba(225,29,72,${0.28 * say})` }}>
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, background: ACCENT, transformOrigin: 'center top', transform: `scaleY(${k})` }} />
          <div style={type('latin', 500, 32, 1.2)}>{C.casual.label}</div>
          <div style={{ ...type('ko', 800, 120, 1.1), letterSpacing: '-0.03em', marginTop: 12, color: say > 0.5 ? ACCENT : undefined }}>{C.casual.ko}</div>
          <div style={{ ...type('latin', 300, 48, 1.2), marginTop: 8 }}>{C.casual.cyrl}</div>
        </div>
      </Row>
    </Drift>
  );
};

// 4 · 끝화면(흑 · 6.0초) — 글은 모두 장면 시작에 함께 뜬다(@synk.mn 포함). 0.83초 미만 연쇄 등장 없음.
const Cta: React.FC<View> = ({ s, t }) => {
  const tone = toneOf(s.dark);
  const C = COPY.cta;
  const breath = Math.sin((t - s.from) * Math.PI * 1.6) * 6;
  const at0 = s.from;
  const head = C.action.slice(0, -1); // 끝 화살표 앞(띄어쓰기 포함) — 화살표만 숨 쉬듯 움직인다
  const arrow = C.action.slice(-1);
  return (
    <Drift s={s} t={t}>
      <Row top={410} style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 14, ...rise(t, at0) }}>
        {C.chips.map((chip) => {
          const [ko, cyrl] = chip.split(' · ');
          return (
            <div key={chip} style={{ border: `1px solid ${tone.hair}`, padding: '12px 22px', ...type('ko', 700, 36, 1.15) }}>
              {ko}<span style={{ fontFamily: LATIN, fontWeight: 300 }}>{' · '}{cyrl}</span>
            </div>
          );
        })}
      </Row>
      <Row top={610} style={{ ...type('latin', 800, 68, 1.1), letterSpacing: '-0.02em', ...rise(t, at0) }}>{C.question}</Row>
      <Row top={880} style={rise(t, at0)}>
        <div style={{ border: `2px solid ${ACCENT}`, padding: '26px 30px' }}>
          <div data-synk-line="" style={type('latin', 700, 42, 1.22)}>
            {head}<span style={{ display: 'inline-block', color: ACCENT, transform: `translateY(${breath}px)` }}>{arrow}</span>
          </div>
        </div>
      </Row>
      <Row top={1090} style={{ ...type('latin', 300, 40, 1.25), opacity: 0.85, ...rise(t, at0) }}>{C.promise}</Row>
      <Line top={1260} color={tone.hair} grow={ramp(t, at0, 0.5)} />
      <Row top={1290} style={{ ...type('mono', 300, 28), ...rise(t, at0) }}>{HANDLE}</Row>
    </Drift>
  );
};

const VIEW: Record<Scene['kind'], React.FC<View>> = { hook: Hook, write: Write, note: Note, cta: Cta };

// 배경음 크기 — 말이 없는 쉬는 구간에서만 0.44로 올라갔다 내려오고, 마지막 0.8초에 0으로 잦아든다
const bgmVolume = (frame: number) => {
  const t = frame / FPS;
  const open = Math.max(...BGM_OPEN.map(([a, b]) => interpolate(t, [a, a + BGM_RAMP, b - BGM_RAMP, b], [0, 1, 1, 0], clamp)));
  return (BGM_LOW + (BGM_HIGH - BGM_LOW) * open) * interpolate(t, BGM_FADE, [1, 0], clamp);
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
  const t = frame / FPS;
  const s = sceneAt(frame);
  const tone = toneOf(s.dark);
  const Body = VIEW[s.kind];
  return (
    <AbsoluteFill style={{ backgroundColor: tone.bg, color: tone.fg }}>
      <Field t={t} dark={s.dark} bold={s.kind === 'write'} />
      <Body s={s} t={t} />
      <Chrome s={s} t={t} />
      <Sound />
    </AbsoluteFill>
  );
};
