// LAB 참여그래픽 · 댓글참여 틀(2026-12-09) — 이미지 · 영상 생성 없이 타이포 모션과 한글 획순 엔진만으로 16~20초 세로 영상을 그린다.
// 디자인 바닥선: 대표 홈페이지 v13 에디토리얼 — 순수 흑 #0A0A0A ↔ 종이 #FAF8F4 장면 교차, 1px 헤어라인, SUIT · Inter Tight 300 대 800 · DM Mono,
// 글은 순백 · 순흑 단색, 포인트 #E11D48는 시간(위 진행 줄 · 3초 막대) 한 역할만. 유리 구슬 · 네온 글로우 · 그러데이션 · 알약 · 카드 겹침 · 노란 자막 없음.
// 문구는 copy.ts(확정 문구표) · 장면은 plan.ts · 편 내용은 config.ts. 안전선: x <= 908 · y 150~1580.
import { evolvePath } from '@remotion/paths';
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { fr } from '../film/timeline';
import { KO, LATIN, MONO } from '../lib/fonts';
import { CONFIG } from './config';
import { ACCENT, COL, COPY, EXAMPLE, INK, KOREAN_TEXT, PAPER, SAFE, SCENES, sceneOf, TOTAL, WHITE, WRITE } from './timeline';
import type { Scene } from './timeline';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.2, 0, 0, 1);
const sec = (f: number) => f / 30;
const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n)); // tsconfig lib가 es2015라 문자열 채우기 함수를 직접 둔다
const rise = (t: number, t0: number, d = 0.35): React.CSSProperties => {
  const p = interpolate(t, [t0, t0 + d], [0, 1], { ...clamp, easing: EASE });
  return { opacity: p, transform: `translateY(${(1 - p) * 24}px)` };
};
// 전각 1.0 — 한글 자모 · 히라가나 · 가타카나 · CJK · 한글 음절 · 호환 한자 · 전각 문장부호. 반각(- 등)은 0.56(2026-12-09 B1)
const WIDE = /[\u1100-\u11FF\u3000-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]/;
const units = (text: string) => [...text].reduce((n, c) => n + (WIDE.test(c) ? 1 : /\s/.test(c) ? 0.28 : 0.56), 0);
/** 글자 수로 크기를 정한다 — 줄 수(lines) 안에 폭 maxW로 들어가게, base ~ min 사이 */
export const fit = (text: string, base: number, min: number, lines = 1, maxW = COL) => Math.max(min, Math.min(base, Math.floor((maxW * lines * 0.9) / Math.max(1, units(text)))));
const LOCAL = CONFIG.lang === 'ja' ? KO : LATIN; // 현지어 글 서체(일본어는 SUIT 줄, 그 밖은 Inter Tight 줄)
const BALANCE = { textWrap: 'balance' } as React.CSSProperties;

type Tone = { bg: string; fg: string; hair: string };
const toneOf = (s: Scene): Tone => (s.dark ? { bg: INK, fg: WHITE, hair: 'rgba(255,255,255,0.28)' } : { bg: PAPER, fg: INK, hair: 'rgba(10,10,10,0.22)' });

const Hair: React.FC<{ top: number; tone: Tone; t: number; t0: number; left?: number; width?: number }> = ({ top, tone, t, t0, left = SAFE.left, width = COL }) => (
  <div style={{ position: 'absolute', left, top, width, height: 1, background: tone.hair, transformOrigin: 'left center', transform: `scaleX(${interpolate(t, [t0, t0 + 0.5], [0, 1], { ...clamp, easing: EASE })})` }} />
);

// 위 띠 — 브랜드 표기 · 장면 번호 · 1px 선 · 진행 줄(포인트 색은 시간 한 역할)
const Chrome: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const tone = toneOf(s);
  const mono = { fontFamily: MONO, fontWeight: 300, fontSize: 24, letterSpacing: 4, lineHeight: 1, color: tone.fg } as const;
  return (
    <>
      <div style={{ position: 'absolute', left: SAFE.left, top: SAFE.top, ...mono }}>SYNK LAB</div>
      <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: SAFE.top, textAlign: 'right', ...mono }}>{`${pad2(s.i + 1)} / ${pad2(SCENES.length)}`}</div>
      <div style={{ position: 'absolute', left: SAFE.left, top: 196, width: COL, height: 1, background: tone.hair }} />
      <div style={{ position: 'absolute', left: SAFE.left, top: 195, width: COL * Math.min(1, t / TOTAL), height: 2, background: ACCENT }} />
    </>
  );
};

const Hook: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const tone = toneOf(s);
  return (
    <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 420 }}>
      <div style={{ fontFamily: LOCAL, fontWeight: 800, fontSize: fit(COPY.hook, 104, 64, 3), lineHeight: 1.04, letterSpacing: '-0.02em', color: tone.fg, ...BALANCE, ...rise(t, s.from + 0.05) }}>{COPY.hook}</div>
      <div style={{ position: 'relative', height: 1, margin: '56px 0 40px' }}><Hair top={0} left={0} tone={tone} t={t} t0={s.from + 0.3} /></div>
      <div style={{ fontFamily: LOCAL, fontWeight: 300, fontSize: fit(COPY.sub, 52, 34, 2), lineHeight: 1.2, letterSpacing: '-0.01em', color: tone.fg, ...BALANCE, ...rise(t, s.from + 0.45) }}>{COPY.sub}</div>
    </div>
  );
};

const Header: React.FC<{ s: Scene; t: number; text: string }> = ({ s, t, text }) => (
  <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 260, fontFamily: LOCAL, fontWeight: 300, fontSize: fit(text, 46, 32, 1), lineHeight: 1.15, color: toneOf(s).fg, ...rise(t, s.from + 0.05) }}>{text}</div>
);

// 생일한국이름 — 달 12칸(4 × 3) · 날 31칸(5 × 7). 칸 사이는 1px 선만(카드 없음)
const Grid: React.FC<{ s: Scene; t: number; cells: string[]; cols: number; top: number; rowH: number; ko: number; num: number }> = ({ s, t, cells, cols, top, rowH, ko, num }) => {
  const tone = toneOf(s);
  const w = COL / cols;
  const rows = Math.ceil(cells.length / cols);
  return (
    <>
      {Array.from({ length: rows + 1 }, (_, r) => <Hair key={`h${r}`} top={top + r * rowH} tone={tone} t={t} t0={s.from + 0.1 + r * 0.04} />)}
      {Array.from({ length: cols - 1 }, (_, c) => <div key={`v${c}`} style={{ position: 'absolute', left: SAFE.left + (c + 1) * w, top, width: 1, height: rows * rowH, background: tone.hair, opacity: interpolate(t, [s.from + 0.1, s.from + 0.5], [0, 1], clamp) }} />)}
      {cells.map((v, k) => {
        const x = SAFE.left + (k % cols) * w;
        const y = top + Math.floor(k / cols) * rowH;
        return (
          <div key={k} style={{ position: 'absolute', left: x, top: y, width: w, height: rowH, ...rise(t, s.from + 0.2 + k * (1.6 / cells.length)) }}>
            <div style={{ position: 'absolute', left: 14, top: 12, fontFamily: MONO, fontWeight: 300, fontSize: num, lineHeight: 1, color: tone.fg }}>{pad2(k + 1)}</div>
            <div style={{ position: 'absolute', left: 0, right: 0, bottom: rowH * 0.16, textAlign: 'center', fontFamily: KO, fontWeight: 800, fontSize: ko, lineHeight: 1, letterSpacing: '-0.03em', color: tone.fg }}>{v}</div>
          </div>
        );
      })}
    </>
  );
};

const Ink: React.FC<{ t: number; color: string }> = ({ t, color }) => {
  const w = WRITE;
  if (!w) return null;
  return (
    <svg width={1080} height={1920} style={{ position: 'absolute', inset: 0 }}>
      {w.strokes.map((st, k) => {
        const p = interpolate(t, [st.t[0], st.t[1]], [0, 1], { ...clamp, easing: Easing.bezier(0.35, 0.05, 0.4, 1) });
        if (p <= 0) return null;
        const ev = evolvePath(p, st.d);
        return <path key={k} d={st.d} fill="none" stroke={color} strokeWidth={w.s * 0.1} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={ev.strokeDasharray} strokeDashoffset={ev.strokeDashoffset} />;
      })}
    </svg>
  );
};
const inkBottom = () => { const w = WRITE; return w ? Math.max(...w.sylY) + w.s / 2 : 900; };

const Example: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const tone = toneOf(s);
  const mm = pad2(EXAMPLE.month);
  const dd = pad2(EXAMPLE.day);
  return (
    <>
      <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 330, textAlign: 'center', fontFamily: MONO, fontWeight: 300, fontSize: 72, letterSpacing: 6, lineHeight: 1, color: tone.fg, ...rise(t, s.from + 0.05) }}>{`${mm} · ${dd}`}</div>
      <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 450, textAlign: 'center', fontFamily: KO, fontWeight: 300, fontSize: 52, lineHeight: 1, color: tone.fg, ...rise(t, s.from + 0.2) }}>{`${CONFIG.months[EXAMPLE.month - 1] ?? ''} + ${CONFIG.days[EXAMPLE.day - 1] ?? ''}`}</div>
      <Ink t={t} color={tone.fg} />
      <Hair top={inkBottom() + 70} tone={tone} t={t} t0={(WRITE?.end ?? s.from) + 0.1} />
    </>
  );
};

const Quote: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const tone = toneOf(s);
  const text = CONFIG.local.trim();
  return (
    <>
      <div style={{ position: 'absolute', left: SAFE.left, top: 330, fontFamily: LATIN, fontWeight: 800, fontSize: 180, lineHeight: 1, color: tone.fg, ...rise(t, s.from + 0.05) }}>“</div>
      <div style={{ position: 'absolute', left: SAFE.left, top: 540, width: 1, height: 620, background: tone.hair }} />
      {text ? <div style={{ position: 'absolute', left: SAFE.left + 44, width: COL - 44, top: 560, fontFamily: LOCAL, fontWeight: 300, fontSize: fit(text, 84, 44, 5, COL - 44), lineHeight: 1.16, letterSpacing: '-0.01em', color: tone.fg, ...BALANCE, ...rise(t, s.from + 0.25) }}>{text}</div> : null}
    </>
  );
};

// 획순은 한글 음절만 쓰므로, 쓰기가 끝나면 문장부호까지 담은 원문(KOREAN_TEXT — 「괜찮아요?」 · 「괜찮아요.」)을 한 줄로 보인다(GB8)
const Write: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const tone = toneOf(s);
  const rom = CONFIG.romaji.trim();
  const after = (WRITE?.end ?? s.from) + 0.15;
  const koSize = KOREAN_TEXT ? fit(KOREAN_TEXT, 64, 40, 1) : 0;
  const romTop = inkBottom() + 100 + (KOREAN_TEXT ? koSize * 1.1 + 28 : 0);
  return (
    <>
      <Ink t={t} color={tone.fg} />
      <Hair top={inkBottom() + 60} tone={tone} t={t} t0={after} />
      {KOREAN_TEXT ? <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: inkBottom() + 100, textAlign: 'center', fontFamily: KO, fontWeight: 800, fontSize: koSize, letterSpacing: '-0.02em', lineHeight: 1.1, color: tone.fg, ...rise(t, after) }}>{KOREAN_TEXT}</div> : null}
      {rom ? <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: romTop, textAlign: 'center', fontFamily: MONO, fontWeight: 300, fontSize: fit(rom, 52, 30, 1), letterSpacing: 2, lineHeight: 1.1, color: tone.fg, ...rise(t, after + 0.1) }}>{rom}</div> : null}
    </>
  );
};

const Options: React.FC<{ s: Scene; t: number; compact?: boolean }> = ({ s, t, compact = false }) => {
  const tone = toneOf(s);
  const top = compact ? 280 : 480;
  const rowH = compact ? 160 : 250;
  return (
    <>
      {compact ? null : <Header s={s} t={t} text={COPY.sub} />}
      {CONFIG.options.slice(0, 3).map((o, k) => {
        const hangul = /^[가-힣\s]+$/.test(o);
        const font = hangul ? KO : LOCAL;
        const size = hangul ? fit(o, compact ? 96 : 132, 56, 1, COL - 200) : fit(o, compact ? 56 : 72, 34, 2, COL - 200);
        return (
          <React.Fragment key={k}>
            <Hair top={top + k * rowH} tone={tone} t={t} t0={s.from + 0.1 + k * 0.08} />
            <div style={{ position: 'absolute', left: SAFE.left, top: top + k * rowH, width: COL, height: rowH, display: 'flex', alignItems: 'center', ...rise(t, s.from + 0.15 + k * 0.12) }}>
              <div style={{ width: 200, fontFamily: LATIN, fontWeight: 800, fontSize: compact ? 88 : 120, lineHeight: 1, letterSpacing: '-0.04em', color: tone.fg }}>{k + 1}</div>
              <div style={{ flex: 1, fontFamily: font, fontWeight: 800, fontSize: size, lineHeight: 1.08, letterSpacing: hangul ? '-0.03em' : '-0.01em', color: tone.fg }}>{o}</div>
            </div>
          </React.Fragment>
        );
      })}
      <Hair top={top + 3 * rowH} tone={tone} t={t} t0={s.from + 0.34} />
    </>
  );
};

const Countdown: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const tone = toneOf(s);
  const left = Math.max(0, s.to - t);
  const n = Math.min(3, Math.max(1, Math.ceil(left)));
  const k = t - (s.from + (3 - n));
  const pop = interpolate(k, [0, 0.25], [0, 1], { ...clamp, easing: EASE });
  return (
    <>
      <Options s={s} t={t} compact />
      <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 880, textAlign: 'center', fontFamily: LATIN, fontWeight: 800, fontSize: 380, lineHeight: 1, letterSpacing: '-0.05em', color: tone.fg, opacity: pop, transform: `scale(${1.06 - 0.06 * pop})` }}>{n}</div>
      <div style={{ position: 'absolute', left: SAFE.left, top: 1360, width: COL, height: 1, background: tone.hair }} />
      <div style={{ position: 'absolute', left: SAFE.left, top: 1358, width: COL * Math.min(1, left / Math.max(0.01, s.to - s.from)), height: 5, background: ACCENT }} />
      <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 1400, textAlign: 'center', fontFamily: LOCAL, fontWeight: 300, fontSize: fit(COPY.sub, 44, 30, 1), lineHeight: 1.15, color: tone.fg }}>{COPY.sub}</div>
    </>
  );
};

const Note: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const tone = toneOf(s);
  const note = CONFIG.note.trim();
  const ko = KOREAN_TEXT; // 문장부호까지 원문 그대로(GB8)
  return (
    <>
      <Header s={s} t={t} text={COPY.sub} />
      {ko ? <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 420, fontFamily: KO, fontWeight: 800, fontSize: fit(ko, 110, 64, 1), lineHeight: 1, letterSpacing: '-0.03em', color: tone.fg, ...rise(t, s.from + 0.15) }}>{ko}</div> : null}
      <Hair top={600} tone={tone} t={t} t0={s.from + 0.3} />
      {note ? <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 650, fontFamily: LOCAL, fontWeight: 800, fontSize: fit(note, 80, 44, 5), lineHeight: 1.12, letterSpacing: '-0.015em', color: tone.fg, ...BALANCE, ...rise(t, s.from + 0.4) }}>{note}</div> : null}
    </>
  );
};

const Cta: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const tone = toneOf(s);
  return (
    <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 600 }}>
      <div style={{ fontFamily: LOCAL, fontWeight: 800, fontSize: fit(COPY.cta, 112, 64, 3), lineHeight: 1.04, letterSpacing: '-0.02em', color: tone.fg, ...BALANCE, ...rise(t, s.from + 0.05) }}>{COPY.cta}</div>
      <div style={{ position: 'relative', height: 1, marginTop: 64 }}><Hair top={0} left={0} tone={tone} t={t} t0={s.from + 0.35} /></div>
    </div>
  );
};

const SceneView: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  switch (s.kind) {
    case 'hook': return <Hook s={s} t={t} />;
    case 'months': return <><Header s={s} t={t} text={COPY.sub} /><Grid s={s} t={t} cells={CONFIG.months} cols={4} top={480} rowH={260} ko={120} num={28} /></>;
    case 'days': return <><Header s={s} t={t} text={COPY.sub} /><Grid s={s} t={t} cells={CONFIG.days} cols={5} top={380} rowH={160} ko={58} num={24} /></>;
    case 'example': return <Example s={s} t={t} />;
    case 'quote': return <Quote s={s} t={t} />;
    case 'write': return <Write s={s} t={t} />;
    case 'options': return <Options s={s} t={t} />;
    case 'countdown': return <Countdown s={s} t={t} />;
    case 'note': return <Note s={s} t={t} />;
    case 'cta': return <Cta s={s} t={t} />;
    default: return null;
  }
};

const Vo: React.FC<{ file: string; at: number; vol?: number }> = ({ file, at, vol = 1 }) => (file ? <Sequence from={fr(at)} layout="none"><Audio src={staticFile(file)} volume={vol} /></Sequence> : null);

// 소리 — config.vo의 파일이 있을 때만(빈 글이면 넣지 않는다 · 소리 없이도 렌더된다)
const Sound: React.FC = () => {
  const cta = sceneOf('cta');
  const opts = sceneOf('options');
  const ko = CONFIG.format === '3초발음퀴즈' && opts ? [opts.from + 0.6, opts.from + 2.8] : WRITE ? [WRITE.end + 0.1] : [];
  return (
    <>
      {CONFIG.vo.bgm ? <Audio src={staticFile(CONFIG.vo.bgm)} volume={(i) => 0.32 * interpolate(i, [fr(TOTAL) - 24, fr(TOTAL)], [1, 0], clamp)} /> : null}
      <Vo file={CONFIG.vo.hook} at={0.1} />
      {ko.map((at, k) => <Vo key={k} file={CONFIG.vo.ko} at={at} />)}
      {cta ? <Vo file={CONFIG.vo.cta} at={cta.from + 0.1} /> : null}
    </>
  );
};

/** 3초발음퀴즈는 정답 발음 소리가 없으면 맞힐 수 없다 — 소리 없는 불량 렌더를 막는다(2026-12-09 GPT r1 GB7) */
export const VOICE_REQUIRED_ERROR = '3초발음퀴즈는 정답 발음 오디오(vo.ko)가 필요합니다 — 음성 파일을 배치한 뒤 렌더하세요.';

export const Film: React.FC = () => {
  if (CONFIG.format === '3초발음퀴즈' && !CONFIG.vo.ko) throw new Error(VOICE_REQUIRED_ERROR);
  const t = sec(useCurrentFrame());
  const s = SCENES.find((x) => t < x.to) ?? SCENES[SCENES.length - 1];
  return (
    <AbsoluteFill style={{ backgroundColor: toneOf(s).bg }}>
      <SceneView s={s} t={t} />
      <Chrome s={s} t={t} />
      <Sound />
    </AbsoluteFill>
  );
};
