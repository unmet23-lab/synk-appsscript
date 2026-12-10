// LAB 참여그래픽 「댓글한줄한글」 몽골어 23.6초 — 이미지 없이 글자와 한글 획순만으로 그린다.
// 디자인 바닥선: 대표 홈페이지 v13 — 순수 흑 ↔ 종이 장면 교차, 1px 선, SUIT · Inter Tight 300 대 800 · DM Mono. 포인트 #E11D48는 절제해서 쓴다.
// 움직임(정지 0%): 한 장면의 글은 0.05~0.30초에 함께 떠오르고, 그 뒤로 글 층 전체가 초당 16px로 위로 흐른다.
// 뒤에는 아주 옅은 가로선 층이 초당 24px로 흐르고, 위 진행 줄이 0%에서 100%로 찬다.
import { evolvePath } from '@remotion/paths';
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { FPS } from '../film/timeline';
import { LATIN } from '../lib/fonts';
import { BGM, BGM_FADE, BGM_HIGH, BGM_LOW, BGM_OPEN, BGM_RAMP, CUES } from './config';
import { BRAND, COPY, HANDLE } from './copy';
import { ACCENT, CASUAL, COL, NAT, SAFE, sceneAt, SCENES, SLOW, TOTAL, WHITE, WRITE } from './timeline';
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
/** 소진 발음 구간을 다섯 음절로 나눠 지금 몇째 음절인지(-1은 구간 밖) */
const sylAt = (t: number, win: readonly [number, number], n: number) =>
  t < win[0] || t >= win[1] ? -1 : Math.min(n - 1, Math.floor(((t - win[0]) / (win[1] - win[0])) * n));

type View = { s: Scene; t: number };

// 글 층 — 장면 가운데 때에 제 자리를 지나도록 초당 16px로 위로 흐른다(정지 구간 검사 0.5초 평균 0.15 기준을 넉넉히 넘긴다).
// will-change와 아주 작은 회전이 있어야 크롬이 글 자리를 정수 px로 맞추지 않아 움직임이 뚝뚝 끊기지 않는다.
const DRIFT = 16; // 초당 px
const Drift: React.FC<View & { children: React.ReactNode }> = ({ s, t, children }) => (
  <AbsoluteFill style={{ willChange: 'transform', transform: `translateY(${((s.from + s.to) / 2 - t) * DRIFT}px) rotate(0.01deg)` }}>{children}</AbsoluteFill>
);

// 배경 선 층 — 글이 적은 인용 장면과 획순이 끝난 뒤에도 화면이 멈춰 보이지 않게 아주 옅은 가로선이 계속 위로 흐른다(글 없음)
const FIELD_GAP = 160;
const Field: React.FC<{ t: number; dark: boolean }> = ({ t, dark }) => {
  const off = (t * 24) % FIELD_GAP;
  const color = dark ? 'rgba(255,255,255,0.05)' : 'rgba(10,10,10,0.05)';
  return (
    <AbsoluteFill style={{ willChange: 'transform', transform: `translateY(${-off}px) rotate(0.01deg)` }}>
      {Array.from({ length: Math.ceil(1920 / FIELD_GAP) + 2 }, (_, k) => (
        <div key={k} style={{ position: 'absolute', left: 0, width: 1080, top: k * FIELD_GAP, height: 1, background: color }} />
      ))}
    </AbsoluteFill>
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

// 1 · 훅
const Hook: React.FC<View> = ({ s, t }) => {
  const tone = toneOf(s.dark);
  const C = COPY.hook;
  const [q] = C.teaser.split(' → ');
  return (
    <>
      <Line top={850} color={tone.hair} grow={ramp(t, 0.1, 0.5)} />
      <Drift s={s} t={t}>
        <Row top={430} style={{ ...type('latin', 800, 80, 1.08), letterSpacing: '-0.02em', ...rise(t, 0.05) }}>{C.title}</Row>
        <Row top={890} style={{ ...type('latin', 300, 44, 1.2), ...rise(t, 0.15) }}>{C.sub}</Row>
        <Row top={1120} style={rise(t, 0.25)}>
          <div style={{ display: 'inline-block', border: `1px solid ${tone.hair}`, padding: '20px 28px', ...type('latin', 500, 44, 1.15) }}>
            {q}{' → '}<span style={{ color: ACCENT, fontWeight: 800 }}>?</span>
          </div>
        </Row>
      </Drift>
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

// 2 · 댓글 인용
const Quote: React.FC<View> = ({ s, t }) => {
  const tone = toneOf(s.dark);
  const C = COPY.quote;
  const bar = ramp(t, s.from + 0.15, 0.45);
  return (
    <>
      <Line top={540} color={tone.hair} grow={ramp(t, s.from + 0.05, 0.5)} />
      <Drift s={s} t={t}>
        <Row top={420} style={{ ...type('latin', 500, 30, 1.25), opacity: 0.72, ...rise(t, s.from + 0.05) }}>{C.head}</Row>
        <Row top={600} style={rise(t, s.from + 0.1)}>
          <div style={{ position: 'relative', background: WHITE, border: `1px solid ${tone.hair}`, padding: '48px 52px 52px 60px' }}>
            <div style={{ position: 'absolute', left: -1, top: -1, bottom: -1, width: 4, background: ACCENT, transformOrigin: 'center top', transform: `scaleY(${bar})` }} />
            <QuoteMark color={ACCENT} />
            <div style={{ ...type('latin', 700, 60, 1.16), letterSpacing: '-0.01em', marginTop: 24 }}>{C.main}</div>
            <div style={{ height: 1, background: tone.hair, marginTop: 30 }} />
            <div style={{ ...type('latin', 300, 34, 1.2), marginTop: 24, opacity: 0.8 }}>{C.sub}</div>
          </div>
        </Row>
      </Drift>
    </>
  );
};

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

// 키릴 발음을 음절(бо · го · ши · по · ё)로 나눠 강조한다 — 글자는 문구표 그대로 이어 붙는다
const CYRL_PARTS = COPY.write.cyrl.split(/([- ])/);

// 3 · 한글 획순 + 소진 2단 발음
const Write: React.FC<View> = ({ s, t }) => {
  const tone = toneOf(s.dark);
  const C = COPY.write;
  const n = WRITE.sylX.length;
  const slowK = sylAt(t, SLOW, n);
  const natK = sylAt(t, NAT, n);
  const active = natK >= 0 ? natK : slowK;
  const hot = natK >= 0;
  const cellTop = WRITE.cy - WRITE.s / 2;
  const done = ramp(t, 9.2, 0.3);
  const rows = [
    { label: C.speeds[0], win: SLOW, color: tone.fg },
    { label: C.speeds[1], win: NAT, color: ACCENT },
  ];
  let syl = -1;
  return (
    <>
      <Drift s={s} t={t}>
        <Row top={420} style={{ textAlign: 'center', ...type('latin', 300, 44, 1.2), ...rise(t, s.from + 0.05) }}>{C.recap}</Row>
        {/* 음절 강조 — 천천히는 흰 빛, 자연스럽게는 빨간 빛 */}
        {WRITE.sylX.map((x, k) => {
          const g = pulse(t, SLOW[0] + (k * (SLOW[1] - SLOW[0])) / n, SLOW[0] + ((k + 1) * (SLOW[1] - SLOW[0])) / n);
          const r = pulse(t, NAT[0] + (k * (NAT[1] - NAT[0])) / n, NAT[0] + ((k + 1) * (NAT[1] - NAT[0])) / n);
          return (
            <React.Fragment key={k}>
              <div style={{ position: 'absolute', left: x - WRITE.s / 2 - 8, top: cellTop - 8, width: WRITE.s + 16, height: WRITE.s + 16, background: `rgba(255,255,255,${0.1 * g})` }} />
              <div style={{ position: 'absolute', left: x - WRITE.s / 2 - 8, top: cellTop - 8, width: WRITE.s + 16, height: WRITE.s + 16, background: `rgba(225,29,72,${0.2 * r})`, boxShadow: `0 0 ${48 * r}px rgba(225,29,72,${0.45 * r})` }} />
              <div style={{ position: 'absolute', left: x - WRITE.s / 2, top: cellTop + WRITE.s + 22, width: WRITE.s, height: 3, background: r > g ? ACCENT : tone.fg, opacity: Math.max(g, r), transformOrigin: 'left center', transform: `scaleX(${Math.max(g, r)})` }} />
            </React.Fragment>
          );
        })}
        <Ink t={t} color={tone.fg} />
        <Row top={WRITE.cy + WRITE.s / 2 + 62} style={{ textAlign: 'center', ...type('latin', 500, 60, 1.1), letterSpacing: '0.01em', ...rise(t, 6.6) }}>
          {CYRL_PARTS.map((p, k) => {
            if (p === '-' || p === ' ') return <span key={k} style={{ opacity: 0.55 }}>{p}</span>;
            syl += 1;
            const on = syl === active;
            return <span key={k} style={{ color: on && hot ? ACCENT : undefined, opacity: active < 0 || on ? 1 : 0.5 }}>{p}</span>;
          })}
        </Row>
        {/* 2단 속도 표시 — 발음과 같은 때에 켜진다 */}
        <Line top={980} color={tone.hair} grow={ramp(t, s.from + 0.2, 0.5)} />
        {rows.map((r, k) => {
          const on = pulse(t, r.win[0], r.win[1], 0.04, 0.2);
          const fill = interpolate(t, [r.win[0], r.win[1]], [0, 1], clamp);
          const top = 980 + k * 116;
          return (
            <React.Fragment key={r.label}>
              <div style={{ position: 'absolute', left: SAFE.left, top: top + 1, width: 4, height: 114, background: r.color, transformOrigin: 'center top', transform: `scaleY(${on})` }} />
              <div style={{ position: 'absolute', left: SAFE.left + 32, top: top + 38, ...type('mono', 500, 40), color: on > 0.5 && k === 1 ? ACCENT : undefined, opacity: 0.45 + 0.55 * Math.max(on, done * 0.4), ...rise(t, s.from + 0.25 + k * 0.05) }}>{mixed(r.label)}</div>
              <div style={{ position: 'absolute', left: SAFE.right - 360, top: top + 57, width: 360, height: 2, background: tone.hair, opacity: ramp(t, s.from + 0.3, 0.4) }} />
              <div style={{ position: 'absolute', left: SAFE.right - 360, top: top + 56, width: 360 * fill, height: 4, background: r.color }} />
              <Line top={top + 116} color={tone.hair} grow={ramp(t, s.from + 0.25 + k * 0.05, 0.5)} />
            </React.Fragment>
          );
        })}
      </Drift>
    </>
  );
};

// 4 · 쓰임 팁 + 친한 친구 반말
const Tip: React.FC<View> = ({ s, t }) => {
  const tone = toneOf(s.dark);
  const C = COPY.tip;
  const k = ramp(t, CASUAL[0], 0.22);
  const card: React.CSSProperties = { position: 'relative', background: WHITE, border: `1px solid ${tone.hair}` };
  return (
    <Drift s={s} t={t}>
      <Row top={420} style={rise(t, s.from + 0.05)}>
        <div style={{ ...card, padding: '44px 48px' }}>
          <div style={{ ...type('ko', 800, 96, 1.1), letterSpacing: '-0.03em' }}>{C.polite.ko}</div>
          <div style={{ ...type('latin', 300, 40, 1.2), marginTop: 12 }}>{C.polite.cyrl}</div>
          <div style={{ height: 1, background: tone.hair, marginTop: 28 }} />
          <div style={{ ...type('latin', 400, 38, 1.3), marginTop: 24 }}>{C.polite.note}</div>
        </div>
      </Row>
      <Row top={860} style={rise(t, s.from + 0.2)}>
        <div style={{ ...card, padding: '40px 48px', transformOrigin: 'center center', transform: `scale(${1 + 0.025 * k})`, boxShadow: `0 ${18 * k}px ${48 * k}px rgba(10,10,10,${0.08 * k})` }}>
          <div style={{ position: 'absolute', left: -1, top: -1, bottom: -1, width: 4, background: ACCENT, transformOrigin: 'center top', transform: `scaleY(${k})` }} />
          <div style={type('latin', 500, 34, 1.2)}>{C.casual.label}</div>
          <div style={{ ...type('ko', 800, 120, 1.1), letterSpacing: '-0.03em', marginTop: 16 }}>{C.casual.ko}</div>
          <div style={{ ...type('latin', 300, 48, 1.2), marginTop: 12 }}>{C.casual.cyrl}</div>
        </div>
      </Row>
    </Drift>
  );
};

// 5 · CTA — 글은 모두 장면 시작에 함께 뜬다(@synk.mn 포함)
const Cta: React.FC<View> = ({ s, t }) => {
  const tone = toneOf(s.dark);
  const C = COPY.cta;
  const breath = Math.sin((t - s.from) * Math.PI * 1.6) * 6;
  const at0 = s.from + 0.05;
  const [ko, cyrl] = C.recap.split(' · ');
  return (
    <>
      <Line top={800} color={tone.hair} grow={ramp(t, at0, 0.5)} />
      <Drift s={s} t={t}>
        <Row top={420} style={rise(t, at0)}>
          <div style={{ display: 'inline-block', border: `1px solid ${tone.hair}`, padding: '16px 24px', ...type('ko', 700, 38, 1.15) }}>
            {ko}<span style={{ fontFamily: LATIN, fontWeight: 300 }}>{' · '}{cyrl}</span>
          </div>
        </Row>
        <Row top={540} style={{ ...type('latin', 800, 72, 1.08), letterSpacing: '-0.02em', ...rise(t, at0) }}>{C.question}</Row>
        <Row top={860} style={rise(t, at0)}>
          <div style={{ border: `2px solid ${ACCENT}`, padding: '28px 32px' }}>
            <div data-synk-line="" style={type('latin', 700, 44, 1.2)}>
              {C.action}{' '}<span style={{ display: 'inline-block', color: ACCENT, transform: `translateY(${breath}px)` }}>{C.arrow}</span>
            </div>
          </div>
        </Row>
        <Row top={1090} style={rise(t, at0)}><div style={{ ...type('latin', 300, 40, 1.25), opacity: 0.85 }}>{C.promise}</div></Row>
      </Drift>
      <Row top={1330} style={{ ...type('mono', 300, 28), ...rise(t, at0) }}>{HANDLE}</Row>
    </>
  );
};

const VIEW: Record<Scene['kind'], React.FC<View>> = { hook: Hook, quote: Quote, write: Write, tip: Tip, cta: Cta };

// 배경음 크기 — 말이 없는 호흡 구간에서만 0.46으로 올라갔다 내려오고, 마지막 0.8초에 0으로 잦아든다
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
      <Field t={t} dark={s.dark} />
      <Body s={s} t={t} />
      <Chrome s={s} t={t} />
      <Sound />
    </AbsoluteFill>
  );
};

