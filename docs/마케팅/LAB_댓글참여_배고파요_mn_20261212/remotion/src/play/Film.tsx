// LAB 참여그래픽 · 댓글참여 틀(2026-12-09) — 이미지 · 영상 생성 없이 타이포 모션과 한글 획순 엔진만으로 16~20초 세로 영상을 그린다.
// 디자인 바닥선: 대표 홈페이지 v13 에디토리얼 — 순수 흑 #0A0A0A ↔ 종이 #FAF8F4 장면 교차, 1px 헤어라인, SUIT · Inter Tight 300 대 800 · DM Mono,
// 글은 순백 · 순흑 단색, 포인트 #E11D48는 시간(위 진행 줄 · 3초 막대)과 생일한국이름 예시 칸 표시에만. 유리 구슬 · 네온 글로우 · 그러데이션 · 알약 · 카드 겹침 · 노란 자막 없음.
// 문구는 copy.ts(확정 문구표) · 장면은 plan.ts · 편 내용은 config.ts. 안전선: x <= 908 · y 150~1580.
// 움직임(2026-12-10 첫 편 승격): 글은 장면 처음 0.05~0.45초에 떠오르고, 그 뒤 글 층 전체가 초당 10~14px로 아주 천천히 위로 흘러 멈춘 구간이 없다(tools/정지구간.js 0%).
// 소리: vo(hook · ko · cta · bgm) + 장면별 해설(months · days · example) · 한국어 여러 번 읽기(koClips) · CC0 효과음(sfx), 배경음은 duckWindows로 말 사이에만 올라간다.
import { evolvePath } from '@remotion/paths';
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { fr } from '../film/timeline';
import { KO, LATIN, MONO } from '../lib/fonts';
import { BGM_HIGH, BGM_LOW, CONFIG } from './config';
import { ACCENT, COL, COPY, DAY_DIGITS, DRIFT, EXAMPLE, EXAMPLE_DATE, INK, KOREAN_TEXT, markAt, MONTH_PAIRS, PAPER, SAFE, SCENES, sceneOf, TOTAL, WHITE, WRITE, WRITE_DONE } from './timeline';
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
// 댓글사연풀이(12-13 최종 확인 미흡 8항목 반영) — 장면마다 배울 말을 크게 다시 보이고, 풀이는 핵심 답 한 줄로 닫는다
const SAYEON = CONFIG.format === '댓글사연풀이';
const READING = [CONFIG.romaji.trim(), (CONFIG.meaningShort ?? '').trim()].filter(Boolean).join(' · ');
const BALANCE = { textWrap: 'balance' } as React.CSSProperties;

type Tone = { bg: string; fg: string; hair: string };
const toneOf = (s: Scene): Tone => (s.dark ? { bg: INK, fg: WHITE, hair: 'rgba(255,255,255,0.28)' } : { bg: PAPER, fg: INK, hair: 'rgba(10,10,10,0.22)' });

// 글 층 — 장면 가운데 때에 제 자리를 지나도록 일정한 빠르기로 위로 흐른다(선 · 칸 표시는 밖에 두어 제자리).
// will-change와 아주 작은 회전이 있어야 크롬이 글 자리를 정수 px로 맞추지 않아 움직임이 뚝뚝 끊기지 않는다.
// 댓글사연풀이는 장면 끝 때에 제 자리에 닿는다 — 적어 둔 y가 가장 높은 자리라 위 안전선(285)을 넘지 않고, 아래로는 장면 길이 × 빠르기(최대 83px)만 내려와 있다
const driftAnchor = (s: Scene) => (SAYEON ? s.to : (s.from + s.to) / 2);
const Drift: React.FC<{ s: Scene; t: number; children: React.ReactNode }> = ({ s, t, children }) => (
  <AbsoluteFill style={{ willChange: 'transform', transform: `translateY(${(driftAnchor(s) - t) * DRIFT[s.kind]}px) rotate(0.01deg)` }}>{children}</AbsoluteFill>
);
// 자리 잡기 — 글이 적은 장면(인용 · 획순 앞)이 멈춰 보이지 않게, 글 덩이가 d px 아래에서 점점 느리게 올라와 자리를 잡는다(첫 편 예시 장면과 같은 셈)
const Settle: React.FC<{ t: number; from: number; to: number; d?: number; children: React.ReactNode }> = ({ t, from, to, d = 48, children }) => (
  <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, transform: `translateY(${interpolate(t, [from, Math.max(from + 0.5, to)], [d, 0], { ...clamp, easing: Easing.out(Easing.quad) })}px)` }}>{children}</div>
);
// 머리글 — 인용 · 획순 장면 위에 훅 문구를 작게 둔다(잡지 머리 제목). 짧은 댓글 원문에서도 장면이 비어 멈춰 보이지 않는다
const RunningHead: React.FC<{ s: Scene; t: number; maxH?: number }> = ({ s, t, maxH = 120 }) => (
  <div data-synk-line="head" style={{ position: 'absolute', left: SAFE.left, width: COL, top: SAYEON ? 295 : 270, maxHeight: maxH, overflow: 'hidden', fontFamily: LOCAL, fontWeight: SAYEON ? 400 : 300, fontSize: fit(COPY.hook, 46, 32, 2), lineHeight: 1.2, letterSpacing: '-0.01em', color: toneOf(s).fg, ...BALANCE, ...rise(t, s.from + 0.05) }}>{COPY.hook}</div>
);
const BIRTH = CONFIG.format === '생일한국이름';
// 생일한국이름 예시 「07 · 15 → 한시우」 — 숫자는 DM Mono, 한글은 SUIT(DM Mono에 없는 글자가 다른 서체로 새지 않게)
const Preview: React.FC<{ arrow: string; size: number; reading?: boolean }> = ({ arrow, size, reading = false }) => (
  <>
    <span style={{ fontFamily: MONO, fontWeight: 500 }}>{EXAMPLE_DATE}</span>
    <span style={{ fontFamily: LATIN, fontWeight: 300 }}>{`  ${arrow}  `}</span>
    <span style={{ fontFamily: KO, fontWeight: 800, letterSpacing: '-0.02em' }}>{EXAMPLE.name}</span>
    {reading && EXAMPLE.reading ? <span style={{ fontFamily: LOCAL, fontWeight: 300, fontSize: size * 0.9 }}>{` · ${EXAMPLE.reading}`}</span> : null}
  </>
);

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

// 훅(댓글사연풀이) — 위 훅 문구, 1px 선, 가운데 배울 말 미리보기(한국어 + 읽기 · 뜻), 1px 선, 아래 물음. 첫 3초에 무엇을 배우는지 보인다
const SayeonHook: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const tone = toneOf(s);
  return (
    <>
      <div data-synk-line="hook" style={{ position: 'absolute', left: SAFE.left, width: COL, top: 310, fontFamily: LOCAL, fontWeight: 800, fontSize: fit(COPY.hook, 76, 52, 2), lineHeight: 1.06, letterSpacing: '-0.02em', color: tone.fg, ...BALANCE, ...rise(t, s.from + 0.05) }}>{COPY.hook}</div>
      <Hair top={590} tone={tone} t={t} t0={s.from + 0.25} />
      {KOREAN_TEXT ? <div data-synk-line="hook-ko" style={{ position: 'absolute', left: SAFE.left, width: COL, top: 760, fontFamily: KO, fontWeight: 800, fontSize: fit(KOREAN_TEXT, 132, 80, 1), lineHeight: 1, letterSpacing: '-0.03em', color: tone.fg, ...rise(t, s.from + 0.05) }}>{KOREAN_TEXT}</div> : null}
      {READING ? <div data-synk-line="hook-reading" style={{ position: 'absolute', left: SAFE.left, width: COL, top: 940, fontFamily: LOCAL, fontWeight: 600, fontSize: fit(READING, 46, 34, 1), lineHeight: 1.15, letterSpacing: '-0.01em', color: tone.fg, ...rise(t, s.from + 0.05) }}>{READING}</div> : null}
      <Hair top={1160} tone={tone} t={t} t0={s.from + 0.25} />
      <div data-synk-line="hook-sub" style={{ position: 'absolute', left: SAFE.left, width: COL, top: 1240, fontFamily: LOCAL, fontWeight: 400, fontSize: fit(COPY.sub, 56, 36, 1), lineHeight: 1.15, letterSpacing: '-0.01em', color: tone.fg, ...rise(t, s.from + 0.05) }}>{COPY.sub}</div>
    </>
  );
};

const Hook: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const tone = toneOf(s);
  if (SAYEON) return <SayeonHook s={s} t={t} />;
  return (
    <>
    {BIRTH && EXAMPLE.name ? <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 310, fontSize: 40, lineHeight: 1, color: tone.fg, whiteSpace: 'pre', ...rise(t, s.from + 0.05) }}><Preview arrow="→" size={40} /></div> : null}
    <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 420 }}>
      <div style={{ fontFamily: LOCAL, fontWeight: 800, fontSize: fit(COPY.hook, 104, 64, 3), lineHeight: 1.04, letterSpacing: '-0.02em', color: tone.fg, ...BALANCE, ...rise(t, s.from + 0.05) }}>{COPY.hook}</div>
      <div style={{ position: 'relative', height: 1, margin: '56px 0 40px' }}><Hair top={0} left={0} tone={tone} t={t} t0={s.from + 0.3} /></div>
      <div style={{ fontFamily: LOCAL, fontWeight: 300, fontSize: fit(COPY.sub, 52, 34, 2), lineHeight: 1.2, letterSpacing: '-0.01em', color: tone.fg, ...BALANCE, ...rise(t, s.from + 0.45) }}>{COPY.sub}</div>
    </div>
    </>
  );
};

const Header: React.FC<{ s: Scene; t: number; text: string }> = ({ s, t, text }) => (
  <div data-synk-line="header" style={{ position: 'absolute', left: SAFE.left, width: COL, top: SAYEON ? 295 : 260, fontFamily: LOCAL, fontWeight: SAYEON ? 400 : 300, fontSize: fit(text, 46, 32, 1), lineHeight: 1.15, color: toneOf(s).fg, ...rise(t, s.from + 0.05) }}>{text}</div>
);

// 생일한국이름 격자 — 칸 사이는 1px 선만(카드 없음). 선과 예시 칸 표시(옅은 바탕 + 왼쪽 포인트 막대)는 제자리, 글만 글 층에서 흐른다.
// 두 달 묶음 성 6칸(2 × 3) · 끝자리 이름 10칸(2 × 5) — 없으면 옛 달 12칸(4 × 3) · 날 31칸(5 × 7)
type GridProps = { s: Scene; t: number; count: number; cols: number; top: number; rowH: number; pick: number; tint: number; cell: (k: number, w: number) => React.ReactNode };
const Grid: React.FC<GridProps> = ({ s, t, count, cols, top, rowH, pick, tint, cell }) => {
  const tone = toneOf(s);
  const w = COL / cols;
  const rows = Math.ceil(count / cols);
  const on = interpolate(t, [markAt(s), markAt(s) + 0.25], [0, 1], { ...clamp, easing: EASE });
  const place = (k: number) => ({ left: SAFE.left + (k % cols) * w, top: top + Math.floor(k / cols) * rowH });
  const picked = pick >= 0 && pick < count;
  return (
    <>
      {picked ? <div style={{ position: 'absolute', ...place(pick), width: w, height: rowH, background: s.dark ? `rgba(225,29,72,${tint * 1.6 * on})` : `rgba(225,29,72,${tint * on})` }} /> : null}
      {Array.from({ length: rows + 1 }, (_, r) => <Hair key={`h${r}`} top={top + r * rowH} tone={tone} t={t} t0={s.from + 0.05 + r * 0.04} />)}
      {Array.from({ length: cols - 1 }, (_, c) => <div key={`v${c}`} style={{ position: 'absolute', left: SAFE.left + (c + 1) * w, top, width: 1, height: rows * rowH, background: tone.hair, opacity: interpolate(t, [s.from + 0.05, s.from + 0.45], [0, 1], clamp) }} />)}
      {picked ? <div style={{ position: 'absolute', ...place(pick), width: 4, height: rowH, background: ACCENT, transformOrigin: 'center top', transform: `scaleY(${on})` }} /> : null}
      <Drift s={s} t={t}>
        {Array.from({ length: count }, (_, k) => (
          <div key={k} style={{ position: 'absolute', ...place(k), width: w, height: rowH, color: tone.fg, ...rise(t, s.from + 0.05 + (k / Math.max(1, count - 1)) * (count > 12 ? 1.2 : 0.3)) }}>{cell(k, w)}</div>
        ))}
      </Drift>
    </>
  );
};
const Months: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const P = MONTH_PAIRS;
  if (!P) {
    return (
      <>
        <Drift s={s} t={t}><Header s={s} t={t} text={COPY.sub} /></Drift>
        <Grid s={s} t={t} count={CONFIG.months.length} cols={4} top={480} rowH={260} pick={EXAMPLE.monthPick} tint={0.08} cell={(k) => (
          <>
            <div style={{ position: 'absolute', left: 14, top: 12, fontFamily: MONO, fontWeight: 300, fontSize: 28, lineHeight: 1 }}>{pad2(k + 1)}</div>
            <div style={{ position: 'absolute', left: 0, right: 0, bottom: 260 * 0.16, textAlign: 'center', fontFamily: KO, fontWeight: 800, fontSize: 120, lineHeight: 1, letterSpacing: '-0.03em' }}>{CONFIG.months[k]}</div>
          </>
        )} />
      </>
    );
  }
  return (
    <>
      <Drift s={s} t={t}><Header s={s} t={t} text={COPY.sub} /></Drift>
      <Grid s={s} t={t} count={P.length} cols={2} top={440} rowH={330} pick={EXAMPLE.monthPick} tint={0.06} cell={(k, w) => (
        <>
          <div style={{ position: 'absolute', left: 24, top: 36, fontFamily: MONO, fontWeight: 500, fontSize: 28, lineHeight: 1, whiteSpace: 'pre' }}>{P[k].label}</div>
          <div style={{ position: 'absolute', left: 0, right: 0, top: 96, textAlign: 'center', fontFamily: KO, fontWeight: 800, fontSize: 128, lineHeight: 1 }}>{P[k].ko}</div>
          <div style={{ position: 'absolute', left: 0, right: 0, top: 250, textAlign: 'center', fontFamily: LOCAL, fontWeight: 500, fontSize: fit(P[k].reading, 38, 26, 1, w - 48), lineHeight: 1, whiteSpace: 'nowrap' }}>{P[k].reading}</div>
        </>
      )} />
    </>
  );
};
const Days: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const D = DAY_DIGITS;
  if (!D) {
    return (
      <>
        <Drift s={s} t={t}><Header s={s} t={t} text={COPY.sub} /></Drift>
        <Grid s={s} t={t} count={CONFIG.days.length} cols={5} top={380} rowH={160} pick={EXAMPLE.dayPick} tint={0.1} cell={(k) => (
          <>
            <div style={{ position: 'absolute', left: 14, top: 12, fontFamily: MONO, fontWeight: 300, fontSize: 24, lineHeight: 1 }}>{pad2(k + 1)}</div>
            <div style={{ position: 'absolute', left: 0, right: 0, bottom: 160 * 0.16, textAlign: 'center', fontFamily: KO, fontWeight: 800, fontSize: 58, lineHeight: 1, letterSpacing: '-0.03em' }}>{CONFIG.days[k]}</div>
          </>
        )} />
      </>
    );
  }
  return (
    <>
      <Drift s={s} t={t}><Header s={s} t={t} text={COPY.sub} /></Drift>
      <Grid s={s} t={t} count={D.length} cols={2} top={410} rowH={220} pick={EXAMPLE.dayPick} tint={0.12} cell={(k, w) => {
        const textW = w - 44 - 48 - 136;
        return (
          <div style={{ position: 'absolute', inset: '20px 22px', display: 'flex', alignItems: 'center' }}>
            <div style={{ width: 48, flexShrink: 0, fontFamily: MONO, fontWeight: 500, fontSize: 34, lineHeight: 1 }}>{D[k].digit}</div>
            <div style={{ width: 136, flexShrink: 0, fontFamily: KO, fontWeight: 800, fontSize: 58, lineHeight: 1, whiteSpace: 'nowrap', letterSpacing: '-0.02em' }}>{D[k].ko}</div>
            <div style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap' }}>
              <div style={{ fontFamily: LOCAL, fontWeight: 600, fontSize: fit(D[k].reading, 28, 20, 1, textW), lineHeight: 1.2 }}>{D[k].reading}</div>
              <div style={{ fontFamily: LOCAL, fontWeight: 300, fontSize: fit(D[k].meaning, 24, 18, 1, textW), lineHeight: 1.2, marginTop: 8, opacity: 0.78 }}>{D[k].meaning}</div>
            </div>
          </div>
        );
      }} />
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

// 예시 — 날짜와 「성 + 이름」 공식이 이름을 다 쓸 때까지 아래에서 점점 느리게 올라와 자리를 잡고(앞 1초가 멈춰 보이지 않게),
// 이름을 다 쓰면 읽기(현지 글자)와 뜻이 뜬다
const Example: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const tone = toneOf(s);
  const done = WRITE ? WRITE_DONE : s.from + 0.6;
  const settle = interpolate(t, [s.from, Math.max(s.from + 0.5, done)], [58, 0], { ...clamp, easing: Easing.out(Easing.quad) });
  const part = (ko: string, reading: string) => (
    <><span style={{ fontWeight: 700 }}>{ko}</span>{reading ? <span style={{ fontFamily: LOCAL, fontWeight: 300, fontSize: 40 }}>{` (${reading})`}</span> : null}</>
  );
  const line = inkBottom() + 70;
  return (
    <>
      <Hair top={line} tone={tone} t={t} t0={done} />
      <Drift s={s} t={t}>
        <div style={{ position: 'absolute', left: 0, top: settle, width: 1080, height: 1 }}>
          <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 330, textAlign: 'center', fontFamily: MONO, fontWeight: 300, fontSize: 76, letterSpacing: 6, textIndent: 6, lineHeight: 1, color: tone.fg, whiteSpace: 'pre', ...rise(t, s.from + 0.05) }}>{EXAMPLE_DATE}</div>
          <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 454, textAlign: 'center', fontFamily: KO, fontWeight: 300, fontSize: 44, lineHeight: 1.2, color: tone.fg, whiteSpace: 'pre', ...rise(t, s.from + 0.15) }}>{part(EXAMPLE.family, EXAMPLE.familyReading)}{'  +  '}{part(EXAMPLE.given, EXAMPLE.givenReading)}</div>
        </div>
        <Ink t={t} color={tone.fg} />
        {EXAMPLE.reading ? <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: line + 72, textAlign: 'center', fontFamily: LOCAL, fontWeight: 800, fontSize: fit(EXAMPLE.reading, 68, 44, 1), lineHeight: 1.1, letterSpacing: '-0.015em', color: tone.fg, ...rise(t, done) }}>{EXAMPLE.reading}</div> : null}
        {EXAMPLE.meaning ? <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: line + 168, textAlign: 'center', fontFamily: LOCAL, fontWeight: 300, fontSize: fit(EXAMPLE.meaning, 44, 30, 1), lineHeight: 1.2, color: tone.fg, ...rise(t, done + 0.05) }}>{EXAMPLE.meaning}</div> : null}
      </Drift>
    </>
  );
};

const Quote: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const tone = toneOf(s);
  const text = CONFIG.local.trim();
  if (SAYEON) {
    // 실제 물음을 가운데(580~1240)에 크게, 아래 1px 마감선과 물음(왜 그렇게 말할까)으로 화면 아래 절반까지 채운다
    return (
      <Settle t={t} from={s.from} to={s.to}>
        <RunningHead s={s} t={t} />
        <div style={{ position: 'absolute', left: SAFE.left, top: 440, fontFamily: LATIN, fontWeight: 800, fontSize: 160, lineHeight: 1, color: tone.fg, ...rise(t, s.from + 0.05) }}>“</div>
        <div style={{ position: 'absolute', left: SAFE.left, top: 600, width: 1, height: 640, background: tone.hair }} />
        {text ? <div data-synk-line="quote" style={{ position: 'absolute', left: SAFE.left + 44, width: COL - 44, top: 620, fontFamily: LOCAL, fontWeight: 500, fontSize: fit(text, 92, 44, 4, COL - 44), lineHeight: 1.16, letterSpacing: '-0.01em', color: tone.fg, ...BALANCE, ...rise(t, s.from + 0.25) }}>{text}</div> : null}
        <Hair top={1290} tone={tone} t={t} t0={s.from + 0.5} />
        <div data-synk-line="quote-sub" style={{ position: 'absolute', left: SAFE.left, width: COL, top: 1320, fontFamily: LOCAL, fontWeight: 300, fontSize: fit(COPY.sub, 48, 34, 1), lineHeight: 1.15, color: tone.fg, ...rise(t, s.from + 0.7) }}>{COPY.sub}</div>
      </Settle>
    );
  }
  return (
    <Settle t={t} from={s.from} to={s.to}>
      <RunningHead s={s} t={t} />
      <div style={{ position: 'absolute', left: SAFE.left, top: 390, fontFamily: LATIN, fontWeight: 800, fontSize: 180, lineHeight: 1, color: tone.fg, ...rise(t, s.from + 0.05) }}>“</div>
      <div style={{ position: 'absolute', left: SAFE.left, top: 600, width: 1, height: 620, background: tone.hair }} />
      {text ? <div style={{ position: 'absolute', left: SAFE.left + 44, width: COL - 44, top: 620, fontFamily: LOCAL, fontWeight: 300, fontSize: fit(text, 120, 44, 5, COL - 44), lineHeight: 1.16, letterSpacing: '-0.01em', color: tone.fg, ...BALANCE, ...rise(t, s.from + 0.25) }}>{text}</div> : null}
    </Settle>
  );
};

// 획순은 한글 음절만 쓰므로, 쓰기가 끝나면 문장부호까지 담은 원문(KOREAN_TEXT — 「괜찮아요?」 · 「괜찮아요.」)을 한 줄로 보인다(GB8)
const Write: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const tone = toneOf(s);
  const rom = CONFIG.romaji.trim();
  // 댓글사연풀이는 다 쓴 글귀 · 읽기 · 뜻이 곧바로(0.05초 간격) 떠 장면 끝까지 2초 넘게 머문다
  const after = (WRITE?.end ?? s.from) + (SAYEON ? 0.05 : 0.15);
  const koSize = KOREAN_TEXT ? fit(KOREAN_TEXT, 64, 40, 1) : 0;
  const romTop = inkBottom() + 100 + (KOREAN_TEXT ? koSize * 1.1 + 28 : 0);
  const romSize = SAYEON ? fit(rom, 64, 40, 1) : fit(rom, 52, 30, 1);
  const mean = SAYEON ? (CONFIG.meaningShort ?? '').trim() : '';
  // 머리글 — 쓰기 장면이 빈 화면으로 시작하지 않게 훅 문구를 위에 두고, 획이 시작될 때까지 자리를 잡는다
  const inkTop = WRITE ? Math.min(...WRITE.sylY) - WRITE.s / 2 : 700;
  return (
    <>
      <Settle t={t} from={s.from} to={WRITE?.end ?? s.to}>
        <RunningHead s={s} t={t} maxH={Math.max(60, inkTop - (SAYEON ? 335 : 310))} />
      </Settle>
      <Ink t={t} color={tone.fg} />
      <Hair top={inkBottom() + 60} tone={tone} t={t} t0={after} />
      {KOREAN_TEXT ? <div data-synk-line="write-ko" style={{ position: 'absolute', left: SAFE.left, width: COL, top: inkBottom() + 100, textAlign: 'center', fontFamily: KO, fontWeight: 800, fontSize: koSize, letterSpacing: '-0.02em', lineHeight: 1.1, color: tone.fg, ...rise(t, after) }}>{KOREAN_TEXT}</div> : null}
      {rom ? (SAYEON
        // 키릴 읽기는 크고 선명하게(Inter Tight 700 · 64px · 불투명), 그 아래 뜻 한 토막
        ? <div data-synk-line="write-reading" style={{ position: 'absolute', left: SAFE.left, width: COL, top: romTop, textAlign: 'center', fontFamily: LOCAL, fontWeight: 700, fontSize: romSize, letterSpacing: '-0.01em', lineHeight: 1.1, color: tone.fg, ...rise(t, after + 0.05) }}>{rom}</div>
        : <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: romTop, textAlign: 'center', fontFamily: MONO, fontWeight: 300, fontSize: romSize, letterSpacing: 2, lineHeight: 1.1, color: tone.fg, ...rise(t, after + 0.1) }}>{rom}</div>) : null}
      {mean ? <div data-synk-line="write-meaning" style={{ position: 'absolute', left: SAFE.left, width: COL, top: romTop + romSize * 1.1 + 22, textAlign: 'center', fontFamily: LOCAL, fontWeight: 400, fontSize: fit(mean, 44, 30, 1), lineHeight: 1.15, color: tone.fg, opacity: 0.85 }}><div style={rise(t, after + 0.05)}>{mean}</div></div> : null}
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
  if (SAYEON) {
    // 물음 머리글 → 한국어 + 키릴 읽기 다시 보이기 → 1px 선 → 낱말 분해 두 줄 → (장면 1.3초 뒤 = 12.8초) 둘을 합친 핵심 답 한 줄
    const lines = note.split('\n');
    const noteSize = Math.min(...lines.map((l) => fit(l, 72, 44, 1)));
    const answer = (CONFIG.answerLine ?? '').trim();
    const answerAt = s.from + 1.3;
    const on = interpolate(t, [answerAt, answerAt + 0.3], [0, 1], { ...clamp, easing: EASE });
    return (
      <>
        <Header s={s} t={t} text={COPY.sub} />
        {ko ? (
          <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 400, display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 36, color: tone.fg }}>
            <div data-synk-line="note-ko" style={{ fontFamily: KO, fontWeight: 800, fontSize: fit(ko, 116, 64, 1, COL - 300), lineHeight: 1, letterSpacing: '-0.03em', ...rise(t, s.from + 0.15) }}>{ko}</div>
            {CONFIG.romaji.trim() ? <div data-synk-line="note-reading" style={{ fontFamily: LOCAL, fontWeight: 700, fontSize: 52, lineHeight: 1, letterSpacing: '-0.01em', ...rise(t, s.from + 0.25) }}>{CONFIG.romaji.trim()}</div> : null}
          </div>
        ) : null}
        <Hair top={620} tone={tone} t={t} t0={s.from + 0.3} />
        {note ? <div data-synk-line="note" style={{ position: 'absolute', left: SAFE.left, width: COL, top: 670, fontFamily: LOCAL, fontWeight: 800, fontSize: noteSize, lineHeight: 1.22, letterSpacing: '-0.015em', color: tone.fg, whiteSpace: 'pre-line', ...rise(t, s.from + 0.4) }}>{note}</div> : null}
        {answer ? (
          <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 980, height: 400, display: 'flex', alignItems: 'center' }}>
            <div style={{ position: 'relative', width: '100%', padding: '56px 44px 56px 52px', background: `rgba(225,29,72,${(s.dark ? 0.14 : 0.08) * on})` }}>
              <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, background: ACCENT, transformOrigin: 'center top', transform: `scaleY(${on})` }} />
              <div data-synk-line="note-answer" style={{ fontFamily: LOCAL, fontWeight: 800, fontSize: fit(answer, 64, 56, 3, COL - 96), lineHeight: 1.12, letterSpacing: '-0.015em', color: tone.fg, ...BALANCE, ...rise(t, answerAt) }}>{answer}</div>
            </div>
          </div>
        ) : null}
      </>
    );
  }
  return (
    <>
      <Header s={s} t={t} text={COPY.sub} />
      {ko ? <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 420, fontFamily: KO, fontWeight: 800, fontSize: fit(ko, 110, 64, 1), lineHeight: 1, letterSpacing: '-0.03em', color: tone.fg, ...rise(t, s.from + 0.15) }}>{ko}</div> : null}
      <Hair top={600} tone={tone} t={t} t0={s.from + 0.3} />
      {note ? <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 650, fontFamily: LOCAL, fontWeight: 800, fontSize: fit(note, 80, 44, 5), lineHeight: 1.12, letterSpacing: '-0.015em', color: tone.fg, ...BALANCE, ...rise(t, s.from + 0.4) }}>{note}</div> : null}
    </>
  );
};

// 끝 — 생일한국이름은 예시 요약(07 · 15 = 한시우 · 읽기)을 위에 두고, 문구 끝 화살표(↓)만 숨 쉬듯 오르내린다(글자는 확정 문구 그대로)
const Cta: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  const tone = toneOf(s);
  const m = /^([\s\S]*?)(\s*)(↓)$/.exec(COPY.cta);
  const breath = Math.sin((t - s.from) * Math.PI * 1.6) * 6;
  const arrowLine = m ? <>{m[1]}{m[2]}<span style={{ display: 'inline-block', transform: `translateY(${breath}px)` }}>{m[3]}</span></> : COPY.cta;
  if (SAYEON) {
    // 끝 — 위 기억 칸(16.05초: 배고파요 + 읽기 · 뜻 + 써 보라는 한 줄, 16.25초 소진 「배고파요.」) · 1px 선(930) · 아래 댓글 부탁(같은 카드로 16.05초에 함께, 화살표 숨쉬기)
    const sub = (CONFIG.ctaSub ?? '').trim();
    return (
      <>
        {KOREAN_TEXT ? <div data-synk-line="cta-ko" style={{ position: 'absolute', left: SAFE.left, width: COL, top: 440, fontFamily: KO, fontWeight: 800, fontSize: fit(KOREAN_TEXT, 136, 80, 1), lineHeight: 1, letterSpacing: '-0.03em', color: tone.fg, ...rise(t, s.from + 0.05) }}>{KOREAN_TEXT}</div> : null}
        {READING ? <div data-synk-line="cta-reading" style={{ position: 'absolute', left: SAFE.left, width: COL, top: 616, fontFamily: LOCAL, fontWeight: 600, fontSize: fit(READING, 46, 34, 1), lineHeight: 1.15, letterSpacing: '-0.01em', color: tone.fg, ...rise(t, s.from + 0.15) }}>{READING}</div> : null}
        {sub ? <div data-synk-line="cta-sub" style={{ position: 'absolute', left: SAFE.left, width: COL, top: 700, fontFamily: LOCAL, fontWeight: 400, fontSize: fit(sub, 38, 30, 1), lineHeight: 1.2, color: tone.fg, ...rise(t, s.from + 0.25) }}>{sub}</div> : null}
        <Hair top={930} tone={tone} t={t} t0={s.from + 0.55} />
        <div data-synk-line="cta" style={{ position: 'absolute', left: SAFE.left, width: COL, top: 990, fontFamily: LOCAL, fontWeight: 800, fontSize: fit(COPY.cta, 84, 60, 4), lineHeight: 1.08, letterSpacing: '-0.02em', color: tone.fg, ...BALANCE, ...rise(t, s.from + 0.05) }}>{arrowLine}</div>
      </>
    );
  }
  return (
    <>
      {BIRTH && EXAMPLE.name ? (
        <>
          <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 420, fontSize: 32, lineHeight: 1.2, color: tone.fg, whiteSpace: 'pre-wrap', ...rise(t, s.from + 0.05) }}><Preview arrow="=" size={32} reading /></div>
          <Hair top={500} tone={tone} t={t} t0={s.from + 0.1} width={120} />
        </>
      ) : null}
      <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 600 }}>
        <div style={{ fontFamily: LOCAL, fontWeight: 800, fontSize: fit(COPY.cta, 112, 64, 3), lineHeight: 1.04, letterSpacing: '-0.02em', color: tone.fg, ...BALANCE, ...rise(t, s.from + 0.05) }}>
          {arrowLine}
        </div>
        <div style={{ position: 'relative', height: 1, marginTop: 64 }}><Hair top={0} left={0} tone={tone} t={t} t0={s.from + 0.35} /></div>
      </div>
    </>
  );
};

// 장면 몸 — 격자 · 예시 장면은 선을 제자리에 두고 글 층만 흘리고, 나머지 장면은 몸 전체가 글 층으로 흐른다(정지 0%)
const Body: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  switch (s.kind) {
    case 'hook': return <Hook s={s} t={t} />;
    case 'quote': return <Quote s={s} t={t} />;
    case 'write': return <Write s={s} t={t} />;
    case 'options': return <Options s={s} t={t} />;
    case 'countdown': return <Countdown s={s} t={t} />;
    case 'note': return <Note s={s} t={t} />;
    case 'cta': return <Cta s={s} t={t} />;
    default: return null;
  }
};
const SceneView: React.FC<{ s: Scene; t: number }> = ({ s, t }) => {
  switch (s.kind) {
    case 'months': return <Months s={s} t={t} />;
    case 'days': return <Days s={s} t={t} />;
    case 'example': return <Example s={s} t={t} />;
    default: return <Drift s={s} t={t}><Body s={s} t={t} /></Drift>;
  }
};

const Vo: React.FC<{ file: string; at: number; vol?: number }> = ({ file, at, vol = 1 }) => (file ? <Sequence from={fr(at)} layout="none"><Audio src={staticFile(file)} volume={vol} /></Sequence> : null);

// 배경음 크기 — duckWindows(말 없는 읽기 구간)에서만 BGM_HIGH(0.42)로 올라갔다 내려오고(오르내림 0.2초는 구간 안), 나머지는 BGM_LOW(0.14), 마지막 0.8초에 0으로 잦아든다
// 두 값은 config.ts에 둔다(12-13: 0.30 → 0.14로 낮춰 말과 배경음 바닥 차 10dB 이상)
export { BGM_HIGH, BGM_LOW };
export const BGM_RAMP = 0.2;
export const BGM_FADE = 0.8;
const bgmVolume = (frame: number) => {
  const t = sec(frame);
  const open = (CONFIG.vo.duckWindows ?? []).reduce((m, [a, b]) => {
    if (!(b - a > 0.05)) return m;
    const r = Math.min(BGM_RAMP, (b - a) / 3);
    return Math.max(m, interpolate(t, [a, a + r, b - r, b], [0, 1, 1, 0], clamp));
  }, 0);
  return (BGM_LOW + (BGM_HIGH - BGM_LOW) * open) * interpolate(t, [TOTAL - BGM_FADE, TOTAL], [1, 0], clamp);
};

// 소리 — config.vo의 파일이 있을 때만(빈 글이면 넣지 않는다 · 소리 없이도 렌더된다)
const Sound: React.FC = () => {
  const cta = sceneOf('cta');
  const opts = sceneOf('options');
  const ko = CONFIG.format === '3초발음퀴즈' && opts ? [opts.from + 0.6, opts.from + 2.8] : WRITE ? [WRITE.end + 0.1] : [];
  const scenes: [string | undefined, ReturnType<typeof sceneOf>][] = [[CONFIG.vo.months, sceneOf('months')], [CONFIG.vo.days, sceneOf('days')], [CONFIG.vo.example, sceneOf('example')]];
  return (
    <>
      {CONFIG.vo.bgm ? <Audio src={staticFile(CONFIG.vo.bgm)} volume={bgmVolume} /> : null}
      <Vo file={CONFIG.vo.hook} at={0.15} />
      {scenes.map(([file, sc], k) => (file && sc ? <Vo key={`s${k}`} file={file} at={sc.from + 0.15} /> : null))}
      {ko.map((at, k) => <Vo key={k} file={CONFIG.vo.ko} at={at} />)}
      {(CONFIG.vo.koClips ?? []).map((c, k) => <Vo key={`k${k}`} file={c.file} at={c.at} vol={c.vol ?? 1} />)}
      {(CONFIG.vo.sfx ?? []).map((c, k) => <Vo key={`x${k}`} file={c.file} at={c.at} vol={c.vol ?? 0.25} />)}
      {cta ? <Vo file={CONFIG.vo.cta} at={cta.from + 0.15} /> : null}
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
