// LAB 참여그래픽 「3초발음퀴즈」 2편 몽골어 — 이미지 없이 목소리 파형과 글자만으로 그린다.
// 종이(훅) → 흑(01 방 · 빵 · 팡, 정답 공개) → 종이(02 굴 · 꿀 · 쿨, 3초 세고 답은 「?」) → 흑(댓글, 모든 글 동시 등장).
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { FPS, fr } from '../film/timeline';
import { BGM, BGM_FADE, BGM_REST, BGM_SPEAK, CTA_FROM, CUES, HOOK, R1, R2, VO } from './config';
import { BRAND, COPY, HANDLE } from './copy';
import type { Opt } from './copy';
import { ACCENT, COL, DRIFT, SAFE, TOTAL, WHITE } from './timeline';
import { Header, Line, Row, toneOf, type } from './ui';
import type { Tone } from './ui';
import { WAVE } from './wave';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0, 0, 1);
const ramp = (t: number, t0: number, d: number) => interpolate(t, [t0, t0 + d], [0, 1], { ...clamp, easing: EASE });
const rise = (t: number, t0: number): React.CSSProperties => { const p = ramp(t, t0, 0.3); return { opacity: p, transform: `translateY(${(1 - p) * 24}px)` }; };
const PLAYS = VO.filter((c) => c.file.startsWith('vo_ko/')).map((c) => ({ at: c.at, key: c.file.includes('kkul') ? 'kkul' : 'ppang' }));
const SPEECH = VO.map((c) => [c.at, c.at + c.sec] as const);

// 파형 — 소리가 나는 동안 파형이 왼쪽부터 솟았다 가라앉고, 쉬는 동안은 낮게 숨 쉰다
const Wave: React.FC<{ t: number; top: number; h: number; color: string }> = ({ t, top, h, color }) => {
  const n = 48, gap = COL / n;
  return (
    <div style={{ position: 'absolute', left: SAFE.left, top, width: COL, height: h }}>
      {Array.from({ length: n }, (_, i) => {
        let v = 0.05 + 0.05 * (1 + Math.sin(t * 6 + i * 0.55));
        for (const p of PLAYS) {
          const w = WAVE[p.key]; const hit = p.at + (i / n) * w.sec;
          const up = interpolate(t, [hit - 0.04, hit + 0.04, hit + 0.2, hit + 0.75], [0, 1, 0.85, 0], clamp);
          v = Math.max(v, Math.max(0.06, w.a[i]) * up);
        }
        return <div key={i} style={{ position: 'absolute', left: i * gap + gap * 0.22, width: gap * 0.56, top: h / 2 - (v * h) / 2, height: v * h, background: color }} />;
      })}
    </div>
  );
};

// 글 층은 아주 천천히 흐른다(정지 구간 없음) — 머리글과 선은 제자리
const Drift: React.FC<{ t: number; from: number; to: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ t, from, to, children, style }) => (
  <AbsoluteFill style={{ willChange: 'transform', ...style, transform: `${style?.transform ?? ''} translateY(${((from + to) / 2 - t) * DRIFT}px) rotate(0.01deg)` }}>{children}</AbsoluteFill>
);

const Hook: React.FC<{ t: number; tone: Tone }> = ({ t, tone }) => (
  <>
    <Header left={BRAND} right={COPY.hook.page} tone={tone} />
    <Drift t={t} from={HOOK.from} to={HOOK.to}>
      <Row top={420} style={{ ...type('latin', 800, 92, 1.04), letterSpacing: '-0.025em', whiteSpace: 'normal', ...rise(t, 0) }}>{COPY.hook.title}</Row>
      <Row top={770} style={{ ...type('latin', 300, 52, 1.15), whiteSpace: 'normal', ...rise(t, 0.35) }}>{COPY.hook.sub}</Row>
      <Line top={950} color={tone.hair} grow={ramp(t, 0.5, 0.5)} />
      {COPY.hook.teaser.map((s, k) => (
        <Row key={s} top={995 + k * 175} style={{ textAlign: 'center', ...type('ko', 800, 140, 1.1), letterSpacing: '-0.02em', ...rise(t, 0.7 + k * 0.25) }}>{s}</Row>
      ))}
    </Drift>
  </>
);

// 문제 장면 자리 — 파형 400~570 · 바 588 · 카드 630부터 176씩 · 띠 1232~1328(드리프트 ±44px 넣어도 1372)
const WAVE_TOP = 400, WAVE_H = 170, BAR_TOP = 588, CARD_TOP = 630, CARD_H = 176, CARD_GAP = 18, BAND_TOP = 1232, BAND_H = 96;

const Card: React.FC<{ o: Opt; top: number; tone: Tone; hit: number; dimmed: number; style: React.CSSProperties }> = ({ o, top, tone, hit, dimmed, style }) => (
  <div style={{ position: 'absolute', left: SAFE.left, width: COL, top, height: CARD_H, boxSizing: 'border-box', border: `1px solid ${tone.hair}`, ...style }}>
    <div style={{ position: 'absolute', inset: -1, border: `3px solid ${ACCENT}`, opacity: hit }} />
    <div style={{ position: 'absolute', inset: 0, padding: '0 32px', display: 'flex', alignItems: 'center', opacity: 1 - 0.6 * dimmed }}>
      <div style={{ width: 84, ...type('latin', 300, 64) }}>{o.no}</div>
      <div style={{ width: 200, ...type('ko', 800, 120), letterSpacing: '-0.03em' }}>{o.ko}</div>
      <div style={{ flex: 1, textAlign: 'right' }}>
        <div style={{ ...type('mono', 500, 38), color: tone.dim }}>{o.read}</div>
        <div style={{ marginTop: 14, ...type('latin', 600, 44, 1.05) }}>{o.mn}</div>
      </div>
    </div>
  </div>
);

const Bar: React.FC<{ t: number; tone: Tone; span: [number, number]; fill: 'up' | 'down' }> = ({ t, tone, span, fill }) => {
  const p = interpolate(t, span, [0, 1], clamp);
  const w = t < span[0] ? 0 : fill === 'up' ? p : 1 - p;
  return (
    <>
      <div style={{ position: 'absolute', left: SAFE.left, top: BAR_TOP, width: COL, height: 10, background: tone.hair }} />
      <div style={{ position: 'absolute', left: SAFE.left, top: BAR_TOP, width: COL * w, height: 10, background: ACCENT }} />
    </>
  );
};

const Quiz1: React.FC<{ t: number; tone: Tone }> = ({ t, tone }) => {
  const r = ramp(t, R1.reveal, 0.3);
  return (
    <>
      <Header left={COPY.r1.head} right={COPY.r1.page} tone={tone} leftFamily="latin" />
      <Drift t={t} from={R1.from} to={R1.to}>
        <Wave t={t} top={WAVE_TOP} h={WAVE_H} color={ACCENT} />
        <Bar t={t} tone={tone} span={R1.bar} fill="up" />
        {COPY.r1.opts.map((o, k) => {
          const hit = k === COPY.r1.right ? r : 0;
          return <Card key={o.ko} o={o} top={CARD_TOP + k * (CARD_H + CARD_GAP)} tone={tone} hit={hit} dimmed={k === COPY.r1.right ? 0 : r} style={rise(t, R1.from + 0.1 + k * 0.08)} />;
        })}
        <div style={{ position: 'absolute', left: SAFE.left, top: BAND_TOP, width: COL, height: BAND_H, background: ACCENT, color: WHITE, display: 'flex', alignItems: 'center', justifyContent: 'center', transformOrigin: 'left center', transform: `scaleX(${r})` }}>
          <span style={{ ...type('latin', 700, 46), opacity: ramp(t, R1.reveal + 0.15, 0.25) }}>{COPY.r1.answer}</span>
        </div>
      </Drift>
    </>
  );
};

const Quiz2: React.FC<{ t: number; tone: Tone }> = ({ t, tone }) => {
  const counting = t >= R2.bar[0] && t < R2.bar[1];
  const pulse = counting ? 1 + 0.06 * Math.sin((t - R2.bar[0]) * Math.PI * 2) : 1;
  return (
    <>
      <Header left={COPY.r2.head} right={COPY.r2.page} tone={tone} leftFamily="latin" />
      <Drift t={t} from={R2.from} to={R2.to}>
        <Wave t={t} top={WAVE_TOP} h={WAVE_H} color={ACCENT} />
        <Bar t={t} tone={tone} span={R2.bar} fill="down" />
        {COPY.r2.opts.map((o, k) => (
          <Card key={o.ko} o={o} top={CARD_TOP + k * (CARD_H + CARD_GAP)} tone={tone} hit={0} dimmed={0} style={rise(t, R2.from + 0.1 + k * 0.08)} />
        ))}
        <div style={{ position: 'absolute', left: SAFE.left, top: BAND_TOP, width: COL, height: BAND_H, boxSizing: 'border-box', border: `1px solid ${tone.hair}`, display: 'flex', alignItems: 'center', justifyContent: 'center', ...rise(t, R2.from + 0.4) }}>
          <span style={{ display: 'inline-block', ...type('latin', 800, 68), transform: `scale(${pulse})` }}>{COPY.r2.hidden}</span>
        </div>
      </Drift>
    </>
  );
};

// 끝 장면 — 질문 · 칩 셋 · CTA · 보조 · 핸들이 17.2초에 한꺼번에 뜬다(연쇄 등장 없음)
const Cta: React.FC<{ t: number; tone: Tone }> = ({ t, tone }) => {
  const act = COPY.cta.act.slice(0, -1);
  const arrow = COPY.cta.act.slice(-1);
  const chipW = (COL - 2 * 24) / 3;
  return (
    <>
      <Header left={BRAND} right={COPY.cta.page} tone={tone} />
      <Drift t={t} from={CTA_FROM} to={TOTAL} style={rise(t, CTA_FROM)}>
        <Row top={400} style={{ ...type('latin', 800, 76, 1.06), letterSpacing: '-0.02em', whiteSpace: 'normal' }}>{COPY.cta.ask}</Row>
        {COPY.cta.chips.map((c, k) => (
          <div key={c} style={{ position: 'absolute', left: SAFE.left + k * (chipW + 24), top: 680, width: chipW, height: 140, boxSizing: 'border-box', border: `1px solid ${tone.hair}`, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('ko', 800, 72), letterSpacing: '-0.02em' }}>{c}</div>
        ))}
        <Line top={870} color={tone.hair} />
        <Row top={910} style={{ ...type('latin', 700, 56, 1.12), whiteSpace: 'normal' }}>
          {act}<span style={{ display: 'inline-block', transform: `translateY(${Math.sin(t * 5) * 7}px)` }}>{arrow}</span>
        </Row>
        <Row top={1100} style={{ ...type('latin', 300, 42, 1.22), whiteSpace: 'normal', color: tone.dim }}>{COPY.cta.more}</Row>
        <Row top={1300} style={type('mono', 300, 32)}>{HANDLE}</Row>
      </Drift>
    </>
  );
};

// 배경음 세기 — 목소리가 나는 동안 0.26, 쉬는 동안 0.44(0.15초로 부드럽게 넘김), 끝 0.8초 페이드아웃
const bgmVolume = (t: number) => {
  let speak = 0;
  for (const [a, b] of SPEECH) speak = Math.max(speak, interpolate(t, [a - 0.15, a, b, b + 0.15], [0, 1, 1, 0], clamp));
  const base = BGM_REST - (BGM_REST - BGM_SPEAK) * speak;
  return base * interpolate(t, [TOTAL - BGM_FADE, TOTAL], [1, 0], clamp);
};

export const Film: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const i = frame < fr(R1.from) ? 0 : frame < fr(R2.from) ? 1 : frame < fr(CTA_FROM) ? 2 : 3;
  const tone = toneOf(i % 2 === 1); // 첫 장면 종이 #FAF8F4 → 흑 → 종이 → 흑
  return (
    <AbsoluteFill style={{ backgroundColor: tone.bg, color: tone.fg }}>
      {i === 0 ? <Hook t={t} tone={tone} /> : i === 1 ? <Quiz1 t={t} tone={tone} /> : i === 2 ? <Quiz2 t={t} tone={tone} /> : <Cta t={t} tone={tone} />}
      <Audio src={staticFile(BGM)} volume={(f) => bgmVolume(f / FPS)} />
      {CUES.map((c) => <Sequence key={`${c.file}@${c.at}`} from={fr(c.at)} layout="none"><Audio src={staticFile(c.file)} volume={c.vol} /></Sequence>)}
    </AbsoluteFill>
  );
};
