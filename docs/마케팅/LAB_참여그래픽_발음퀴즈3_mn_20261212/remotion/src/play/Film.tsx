// LAB 참여그래픽 「3초 듣기 시험」 3편 몽골어 31.6초 — 이미지 없이 목소리 파형과 글자만으로 그린다(발음퀴즈2 엔진).
// 종이(훅) → 흑(01 자다 · 짜다 · 차다, 3 · 2 · 1 뒤 정답 공개) → 종이(02 개다 · 깨다 · 캐다, 3 · 2 · 1 뒤 답은 「?」) → 흑(댓글, 모든 글 동시 등장).
// 움직임: 글 층은 세모 물결(초당 15px, ±24px)로 쉬지 않고 오르내리고, 파형 숨쉬기 · 3초 바 · 숫자 맥박 · 「?」 숨쉬기가 겹친다(정지 0%).
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { FPS, fr } from '../film/timeline';
import { BGM, BGM_FADE, BGM_REST, BGM_SPEAK, CTA_FROM, CUES, HOOK, R1, R2, VO } from './config';
import { BRAND, COPY, HANDLE, HIDDEN, NUMS, PAGES } from './copy';
import type { Opt } from './copy';
import { ACCENT, COL, driftY, SAFE, TOTAL, WHITE } from './timeline';
import { Header, Line, Row, toneOf, type } from './ui';
import type { Tone } from './ui';
import { WAVE } from './wave';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0, 0, 1);
const ramp = (t: number, t0: number, d: number) => interpolate(t, [t0, t0 + d], [0, 1], { ...clamp, easing: EASE });
const rise = (t: number, t0: number): React.CSSProperties => { const p = ramp(t, t0, 0.3); return { opacity: p, transform: `translateY(${(1 - p) * 24}px)` }; };
const SPEECH = VO.map((c) => [c.at, c.at + c.sec] as const);
const PLAYS = VO.filter((c) => c.file.startsWith('vo_ko/')).map((c) => ({ at: c.at, key: c.file.includes('q3_2') ? 'q3_2' : 'q3_1' }));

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

// 글 층 — 머리글과 선은 제자리, 나머지는 세모 물결로 흐른다
const Drift: React.FC<{ t: number; from: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ t, from, children, style }) => (
  <AbsoluteFill style={{ willChange: 'transform', ...style, transform: `${style?.transform ?? ''} translateY(${driftY(t, from)}px) rotate(0.01deg)` }}>{children}</AbsoluteFill>
);

/** 「?」 숨쉬기 — 1.25초 한 번 */
const breath = (t: number) => 1 + 0.05 * Math.sin(t * Math.PI * 1.6);

const Hook: React.FC<{ t: number; tone: Tone }> = ({ t, tone }) => {
  const box = 150;
  return (
    <>
      <Header left={BRAND} right={PAGES[0]} tone={tone} />
      <Drift t={t} from={HOOK.from}>
        <Row top={420} style={{ ...type('latin', 800, 96, 1.02), letterSpacing: '-0.03em', whiteSpace: 'normal', ...rise(t, 0) }}>{COPY.title}</Row>
        <Row top={690} style={{ ...type('latin', 300, 56, 1.15), whiteSpace: 'normal', ...rise(t, 0.9) }}>{COPY.ask}</Row>
        <Line top={850} color={tone.hair} grow={ramp(t, 0.9, 0.6)} />
        <Wave t={t} top={880} h={150} color={ACCENT} />
        <div style={{ position: 'absolute', left: SAFE.left, top: 1090, width: COL, height: box, display: 'flex', alignItems: 'center', gap: 28, ...rise(t, 1.8) }}>
          {NUMS.map((n) => (
            <div key={n} style={{ width: box, height: box, boxSizing: 'border-box', border: `1px solid ${tone.fg}`, display: 'flex', alignItems: 'center', justifyContent: 'center', ...type('latin', 300, 76) }}>{n}</div>
          ))}
          <div style={{ marginLeft: 20, display: 'inline-block', ...type('latin', 800, 120), transform: `scale(${breath(t)})` }}>{HIDDEN}</div>
        </div>
      </Drift>
    </>
  );
};

// 문제 장면 자리 — 번호 376 · 질문 410(두 줄까지 531) · 파형 548~652 · 바 668 · 카드 700부터 156씩 · 띠 1176~1260 · 풀이 1280~1362(물결 ±24 넣어도 1386)
const NO_TOP = 376, HEAD_TOP = 410, WAVE_TOP = 548, WAVE_H = 104, BAR_TOP = 668, CARD_TOP = 700, CARD_H = 144, CARD_GAP = 12, BAND_TOP = 1176, BAND_H = 84, HINT_TOP = 1280;

const Card: React.FC<{ o: Opt; n: string; top: number; tone: Tone; hit: number; dimmed: number }> = ({ o, n, top, tone, hit, dimmed }) => (
  <div style={{ position: 'absolute', left: SAFE.left, width: COL, top, height: CARD_H, boxSizing: 'border-box', border: `1px solid ${tone.hair}` }}>
    <div style={{ position: 'absolute', inset: -1, border: `3px solid ${ACCENT}`, opacity: hit }} />
    <div style={{ position: 'absolute', inset: 0, padding: '0 32px', display: 'flex', alignItems: 'center', opacity: 1 - 0.6 * dimmed }}>
      <div style={{ width: 92, ...type('latin', 300, 64) }}>{n}</div>
      <div style={{ ...type('ko', 800, 100), letterSpacing: '-0.03em', whiteSpace: 'nowrap' }}>{o.ko}</div>
      <div style={{ flex: 1, textAlign: 'right', ...type('latin', 600, 46), whiteSpace: 'nowrap' }}>{o.mn}</div>
    </div>
  </div>
);

/** 3초 바 — 세기 전에는 빈 줄, 3 · 2 · 1 동안 빨간 바가 줄어든다 */
const Bar: React.FC<{ t: number; tone: Tone; span: [number, number] }> = ({ t, tone, span }) => {
  const w = t < span[0] ? 0 : 1 - interpolate(t, span, [0, 1], clamp);
  return (
    <>
      <div style={{ position: 'absolute', left: SAFE.left, top: BAR_TOP, width: COL, height: 10, background: tone.hair }} />
      <div style={{ position: 'absolute', left: SAFE.left, top: BAR_TOP, width: COL * w, height: 10, background: ACCENT }} />
    </>
  );
};

/** 띠 자리 — 세기 전후는 「?」가 숨 쉬고, 세는 동안은 3 · 2 · 1이 한 칸마다 튀어 오른다 */
const Slot: React.FC<{ t: number; tone: Tone; span: [number, number]; style?: React.CSSProperties }> = ({ t, tone, span, style }) => {
  const counting = t >= span[0] && t < span[1];
  const k = Math.floor(t - span[0]);
  const frac = t - span[0] - k;
  const label = counting ? NUMS[2 - k] : HIDDEN;
  const scale = counting ? 1 + 0.14 * Math.max(0, 1 - frac / 0.35) : breath(t);
  return (
    <div style={{ position: 'absolute', left: SAFE.left, top: BAND_TOP, width: COL, height: BAND_H, boxSizing: 'border-box', border: `1px solid ${counting ? ACCENT : tone.hair}`, display: 'flex', alignItems: 'center', justifyContent: 'center', ...style }}>
      <span style={{ display: 'inline-block', ...type('latin', 800, 68), color: counting ? ACCENT : tone.fg, transform: `scale(${scale})` }}>{label}</span>
    </div>
  );
};

type Reveal = { at: number; right: number; answer: string; hint: string; hintAt: number };
const Quiz: React.FC<{ t: number; tone: Tone; page: string; from: number; no: string; head: string; opts: Opt[]; count: [number, number]; reveal?: Reveal }> = ({ t, tone, page, from, no, head, opts, count, reveal }) => {
  const r = reveal ? ramp(t, reveal.at, 0.3) : 0;
  const cardsAt = from + 0.9;
  return (
    <>
      <Header left={BRAND} right={page} tone={tone} />
      <Drift t={t} from={from}>
        <Row top={NO_TOP} style={{ ...type('mono', 500, 32), letterSpacing: 4, color: tone.dim, ...rise(t, from + 0.05) }}>{no}</Row>
        <Row top={HEAD_TOP} style={{ ...type('latin', 800, 56, 1.08), letterSpacing: '-0.02em', whiteSpace: 'normal', ...rise(t, from + 0.05) }}>{head}</Row>
        <Wave t={t} top={WAVE_TOP} h={WAVE_H} color={ACCENT} />
        <AbsoluteFill style={rise(t, cardsAt)}>
          <Bar t={t} tone={tone} span={count} />
          {opts.map((o, k) => {
            const right = reveal !== undefined && k === reveal.right;
            return <Card key={o.ko} o={o} n={NUMS[k]} top={CARD_TOP + k * (CARD_H + CARD_GAP)} tone={tone} hit={right ? r : 0} dimmed={reveal && !right ? r : 0} />;
          })}
          <Slot t={t} tone={tone} span={count} style={{ opacity: 1 - r }} />
        </AbsoluteFill>
        {reveal ? (
          <>
            <div style={{ position: 'absolute', left: SAFE.left, top: BAND_TOP, width: COL, height: BAND_H, background: ACCENT, color: WHITE, display: 'flex', alignItems: 'center', justifyContent: 'center', transformOrigin: 'left center', transform: `scaleX(${r})` }}>
              <span style={{ ...type('latin', 700, 46), opacity: ramp(t, reveal.at + 0.15, 0.25) }}>{reveal.answer}</span>
            </div>
            <Row top={HINT_TOP} style={{ ...type('latin', 400, 34, 1.2), whiteSpace: 'normal', ...rise(t, reveal.hintAt) }}>{reveal.hint}</Row>
          </>
        ) : null}
      </Drift>
    </>
  );
};

// 끝 장면 — 둘째 질문 · 보기 셋 · 댓글 유도 · 보조 · 핸들이 25.6초에 한꺼번에 뜬다(연쇄 등장 없음)
const Cta: React.FC<{ t: number; tone: Tone }> = ({ t, tone }) => {
  const row = 96;
  const under = 0.5 + 0.5 * Math.sin((t - CTA_FROM) * Math.PI * 1.2);
  return (
    <>
      <Header left={BRAND} right={PAGES[3]} tone={tone} />
      <Drift t={t} from={CTA_FROM} style={rise(t, CTA_FROM)}>
        <Row top={400} style={{ ...type('latin', 800, 72, 1.06), letterSpacing: '-0.02em', whiteSpace: 'normal' }}>{COPY.r2.head}</Row>
        <Row top={590} style={{ borderBottom: `1px solid ${tone.hair}` }}>
          {COPY.r2.opts.map((o, k) => (
            <div key={o.ko} style={{ height: row, boxSizing: 'border-box', borderTop: `1px solid ${tone.hair}`, display: 'flex', alignItems: 'center' }}>
              <div style={{ width: 88, ...type('latin', 300, 48) }}>{NUMS[k]}</div>
              <div style={{ ...type('ko', 800, 54), letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>{o.ko}</div>
            </div>
          ))}
        </Row>
        <Row top={930} style={{ ...type('latin', 700, 58, 1.12), whiteSpace: 'normal' }}>{COPY.cta.act}</Row>
        <div style={{ position: 'absolute', left: SAFE.left, top: 1078, width: COL * (0.25 + 0.75 * under), height: 3, background: tone.fg }} />
        <Row top={1120} style={{ ...type('latin', 300, 42, 1.22), whiteSpace: 'normal', color: tone.dim }}>{COPY.cta.where}</Row>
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
      {i === 0 ? <Hook t={t} tone={tone} />
        : i === 1 ? <Quiz t={t} tone={tone} page={PAGES[1]} from={R1.from} no={COPY.r1.no} head={COPY.r1.head} opts={COPY.r1.opts} count={R1.count}
          reveal={{ at: R1.reveal, right: COPY.r1.right, answer: COPY.r1.answer, hint: COPY.r1.hint, hintAt: R1.hint }} />
          : i === 2 ? <Quiz t={t} tone={tone} page={PAGES[2]} from={R2.from} no={COPY.r2.no} head={COPY.r2.head} opts={COPY.r2.opts} count={R2.count} />
            : <Cta t={t} tone={tone} />}
      <Audio src={staticFile(BGM)} volume={(f) => bgmVolume(f / FPS)} />
      {CUES.map((c) => <Sequence key={`${c.file}@${c.at}`} from={fr(c.at)} layout="none"><Audio src={staticFile(c.file)} volume={c.vol} /></Sequence>)}
    </AbsoluteFill>
  );
};
