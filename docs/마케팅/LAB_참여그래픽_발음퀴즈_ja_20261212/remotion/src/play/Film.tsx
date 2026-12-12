// LAB 참여그래픽 「3초발음퀴즈」 ja — 이미지 없이 실제 목소리 파형과 글자만으로 그린다.
// 첫 소리(딸)로 바로 열고 → 01 달 · 딸 · 탈(3초 세고 정답) → 02 불 · 뿔 · 풀(3초 세고 답은 비움) → 댓글.
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { FPS, fr } from '../film/timeline';
import { BGM, BGM_VOL, CTA_FROM, CUES, R1, R2 } from './config';
import { COPY, HANDLE } from './copy';
import type { Opt } from './copy';
import { ACCENT, COL, OK, SAFE, TOTAL } from './timeline';
import { Line, Row, toneOf, type } from './ui';
import { WAVE } from './wave';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0, 0, 1);
const ramp = (t: number, t0: number, d: number) => interpolate(t, [t0, t0 + d], [0, 1], { ...clamp, easing: EASE });
const rise = (t: number, t0: number): React.CSSProperties => { const p = ramp(t, t0, 0.3); return { opacity: p, transform: `translateY(${(1 - p) * 24}px)` }; };
const PLAYS = CUES.filter((c) => c.file.startsWith('vo_ko/')).map((c) => ({ at: c.at, key: c.file.includes('pul') ? 'pul' : 'ttal' }));

// 파형 — 소리가 나는 동안 실제 파형이 왼쪽부터 솟았다 가라앉고, 쉬는 동안은 낮게 숨 쉰다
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

// 글 층은 아주 천천히 흐른다(정지 구간 없음) — 선은 제자리
const Drift: React.FC<{ t: number; mid: number; v?: number; children: React.ReactNode }> = ({ t, mid, v = 9, children }) => (
  <AbsoluteFill style={{ willChange: 'transform', transform: `translateY(${(mid - t) * v}px) rotate(0.01deg)` }}>{children}</AbsoluteFill>
);

const Hook: React.FC<{ t: number }> = ({ t }) => {
  const { fg, hair } = toneOf(true);
  return (
    <>
      <Wave t={t} top={300} h={380} color={fg} />
      <Line top={740} color={hair} grow={ramp(t, 0, 0.4)} />
      <Drift t={t} mid={R1.from / 2}>
        <Row top={800} style={{ ...type('latin', 800, 80, 1.03), letterSpacing: '-0.025em', whiteSpace: 'normal' }}>{COPY.title}</Row>
        <Row top={1070} style={{ display: 'flex', justifyContent: 'space-between', ...type('ko', 800, 190, 1.1), letterSpacing: '-0.03em' }}>
          {COPY.r1.opts.map((o) => <span key={o.ko}>{o.ko}</span>)}
        </Row>
        <Row top={1316} style={{ ...type('latin', 300, 56, 1.15), ...rise(t, 1.6) }}>{COPY.ask}</Row>
      </Drift>
    </>
  );
};

type Q = typeof R1;
const Quiz: React.FC<{ t: number; q: Q; no: string; head: string; opts: Opt[]; right?: number; answer?: string; hint?: string; dark: boolean }> = ({ t, q, no, head, opts, right, answer, hint, dark }) => {
  const { fg, hair } = toneOf(dark);
  const top = 640, rowH = 225;
  const counting = t >= q.count && t < q.count + 3;
  const left = q.count + 3 - t;
  const n = Math.min(3, Math.max(1, Math.ceil(left)));
  const pop = ramp(t, q.count + (3 - n), 0.22);
  const shown = right !== undefined && t >= q.reveal;
  const r = right !== undefined ? ramp(t, q.reveal, 0.25) : 0;
  return (
    <Drift t={t} mid={(q.from + q.to) / 2} v={11}>
      <Row top={292} style={{ display: 'flex', alignItems: 'baseline', gap: 26, ...rise(t, q.from) }}>
        <span style={type('mono', 500, 40)}>{no}</span><span style={type('latin', 700, 52, 1.1)}>{head}</span>
      </Row>
      {counting
        ? <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 352, textAlign: 'center', ...type('latin', 800, 260), letterSpacing: '-0.05em', opacity: 0.25 + 0.75 * pop, transform: `scale(${1.22 - 0.22 * pop - 0.05 * (1 - (left % 1))})` }}>{n}</div>
        : shown && answer
          ? <Row top={390} style={{ textAlign: 'center', ...rise(t, q.reveal) }}><div style={{ color: OK, ...type('latin', 800, 92), letterSpacing: '-0.02em' }}>{answer}</div><div style={{ marginTop: 34, ...type('latin', 500, 48) }}><span style={type('ko', 800, 52)}>딸</span>: {hint}</div></Row>
          : <Wave t={t} top={356} h={250} color={fg} />}
      {[0, 1, 2, 3].map((k) => <Line key={k} top={top + k * rowH} color={hair} grow={ramp(t, q.from + k * 0.05, 0.4)} />)}
      {shown ? <div style={{ position: 'absolute', left: SAFE.left, top: top + (right as number) * rowH, width: COL * r, height: rowH, background: 'rgba(10,154,102,0.12)' }} /> : null}
        {opts.map((o, k) => {
          const hit = shown && k === right;
          return (
            <div key={o.ko} style={{ position: 'absolute', left: SAFE.left, width: COL, top: top + k * rowH, height: rowH, ...rise(t, q.from + 0.05 + k * 0.06) }}>
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', color: hit ? OK : fg, opacity: shown && !hit ? 1 - 0.7 * r : 1 }}>
                <div style={{ width: 150, ...type('latin', 300, 104) }}>{k + 1}</div>
                <div style={{ width: 250, ...type('ko', 800, 158), letterSpacing: '-0.03em' }}>{o.ko}</div>
                <div style={{ flex: 1, textAlign: 'right', ...type('latin', 500, 50, 1.05) }}>{o.mn}{hit ? '  ✓' : ''}</div>
              </div>
            </div>
          );
        })}
      <div style={{ position: 'absolute', left: SAFE.left, top: 1356, width: COL, height: 12, background: hair, opacity: ramp(t, q.count - 0.2, 0.2) }} />
      <div style={{ position: 'absolute', left: SAFE.left, top: 1356, width: t < q.count ? 0 : COL * interpolate(t, [q.count, q.count + 3], [1, 0], clamp), height: 12, background: ACCENT }} />
    </Drift>
  );
};

const Cta: React.FC<{ t: number }> = ({ t }) => {
  const { fg, hair } = toneOf(false);
  const o = COPY.r2.opts;
  return (
    <Drift t={t} mid={(CTA_FROM + TOTAL) / 2} v={12}>
      <Wave t={t} top={280} h={260} color={fg} />
      <Line top={590} color={hair} grow={ramp(t, CTA_FROM, 0.4)} />
      <div style={{ position: 'absolute', left: SAFE.left, top: 620, width: COL, display: 'flex', ...rise(t, CTA_FROM) }}>
        {o.map((x, k) => <div key={x.ko} style={{ flex: 1, textAlign: 'center' }}><div style={type('latin', 300, 56)}>{k + 1}</div><div style={{ ...type('ko', 800, 150, 1.15), letterSpacing: '-0.03em' }}>{x.ko}</div></div>)}
      </div>
      <Line top={900} color={hair} grow={ramp(t, CTA_FROM + 0.1, 0.4)} />
        <Row top={960} style={{ ...type('latin', 800, 84, 1.06), letterSpacing: '-0.02em', whiteSpace: 'normal', wordBreak: 'keep-all', ...rise(t, CTA_FROM + 0.1) }}>{COPY.cta.act.split(/(?=コメント)/).map((s) => <span key={s} style={{ display: 'inline-block' }}>{s}</span>)}{' '}<span style={{ display: 'inline-block', transform: `translateY(${Math.sin(t * 5) * 7}px)` }}>↓</span></Row>
        <Row top={1200} style={{ ...type('latin', 300, 46, 1.2), ...rise(t, CTA_FROM + 1.0) }}>{COPY.cta.where}</Row>
        <Row top={1330} style={{ ...type('mono', 300, 32), ...rise(t, CTA_FROM + 0.2) }}>{HANDLE}</Row>
    </Drift>
  );
};

export const Film: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const i = frame < fr(R1.from) ? 0 : frame < fr(R2.from) ? 1 : frame < fr(CTA_FROM) ? 2 : 3;
  const tone = toneOf(i % 2 === 0);
  return (
    <AbsoluteFill style={{ backgroundColor: tone.bg, color: tone.fg }}>
      {i === 0 ? <Hook t={t} /> : i === 1 ? <Quiz t={t} q={R1} dark={false} {...COPY.r1} /> : i === 2 ? <Quiz t={t} q={R2} dark {...COPY.r2} /> : <Cta t={t} />}
      <Line top={216} color={tone.hair} />
      <div style={{ position: 'absolute', left: SAFE.left, top: 214, width: COL * Math.min(1, t / TOTAL), height: 3, background: ACCENT }} />
      <Audio src={staticFile(BGM)} volume={(f) => BGM_VOL * interpolate(f / FPS, [TOTAL - 0.6, TOTAL], [1, 0], clamp)} />
      {CUES.map((c) => <Sequence key={`${c.file}@${c.at}`} from={fr(c.at)} layout="none"><Audio src={staticFile(c.file)} volume={c.vol} /></Sequence>)}
    </AbsoluteFill>
  );
};
