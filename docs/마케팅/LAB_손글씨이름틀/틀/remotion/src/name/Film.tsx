// LAB 손글씨이름 틀(09:00 몽골 칸) — 첫 편 LAB_몽골이름한글2_mn_20261207(Батбаяр → 바트바야르)의 검증된 한글 획순 엔진.
// 이름 · 음절 · 해설 글은 ./config.ts 하나에서 온다(docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs가 편마다 찍는다).
// 네이티브 몽골어(mn-MN) 해설 + 한국어 음절 발음 + CC0 SFX 사전 + 대사 덕킹
// 2026-12-09: 다국어(vi · ja · uz · pt-BR · en — locale.ts LOCALE_UI 확정 문구)와 변주(단독 · TOP3 · 뜻풀이). mn 단독은 화면 · 소리 모두 그대로다.
// TOP3는 Top3Film.tsx가 그린다(여기 부품을 함께 쓴다). 해설 소리는 public/vo_<언어>/<언어>_hook · _rule · _cta.wav(mn은 예전 그대로 vo_mn/mn_*.wav).
import { evolvePath } from '@remotion/paths';
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { EN } from '../lib/fonts';
import type { Pt } from '../film/geo';
import { inkRatio } from '../film/hangul';
import { CONFIG } from './config';
import { LOCALE_UI, VARIANT_BADGE } from './locale';
import type { Lang, Variant } from './locale';
import { Opening, OpeningSound } from './Opening';
import { at, CARD, BIG_PAIR, DOUBLE, fr, NAME, OPENING, PAIR, PAIR_CARD, PAIR_SYL, QMARK, STICKER, SYL_ID, T, Timed, VO, W, WRITE } from './timeline';

// 연일 같은 화면으로 걸리지 않게 6종 테마를 돌린다 — 짝수는 밝음 · 책상 정방향, 홀수는 어두움 · 책상 좌우반전.
// 엔드카드 몽골어 문구(yourName · ask · comment)는 확정 문구표다. 새편.mjs의 끝줄 문구표와 같이 고친다.
export type Theme = {
  bg: string;
  deskFilter: string;
  deskFlip: boolean;
  red: string;
  coral: string;
  brown: string;
  cream: string;
  rom: string;
  yourName: string;
  ask: [string, string];
  comment: string;
  endTop: string;
  endSub: string;
};
export const THEMES: Theme[] = [
  { bg: '#D9BE95', deskFilter: 'none', deskFlip: false, red: '#C82921', coral: '#F96859', brown: '#2B1A14', cream: '#FFF8EC', rom: '#7A6458', yourName: 'Таны нэр', ask: ['Таны нэр', 'хэдэн үе болох бол?'], comment: 'Нэрээ сэтгэгдэлд бичээрэй ↓', endTop: 'САЙН УУ', endSub: 'миний нэр' },
  { bg: '#1E293B', deskFilter: 'brightness(0.32) saturate(0.25) contrast(1.15)', deskFlip: true, red: '#C2410C', coral: '#B45309', brown: '#431407', cream: '#FFF8EC', rom: '#7A6458', yourName: 'Өөрийн нэр?', ask: ['Энэ удаад хэний нэрийг', 'бичүүлэх вэ?'], comment: 'Доор бичээд үлдээгээрэй ↓', endTop: 'ДАРААГИЙНХ', endSub: 'таны нэр' },
  { bg: '#EDE9FE', deskFilter: 'brightness(1.12) saturate(0.45) hue-rotate(220deg)', deskFlip: false, red: '#7C3AED', coral: '#9333EA', brown: '#2E1065', cream: '#F5F3FF', rom: '#6D28D9', yourName: 'Дараагийн нэр?', ask: ['Таны нэр солонгосоор', 'яаж бичигдэх бол?'], comment: 'Нэрээ доор үлдээгээрэй ↓', endTop: 'ТАНЫ ЭЭЛЖ', endSub: 'солонгосоор' },
  { bg: '#1C1917', deskFilter: 'brightness(0.38) saturate(0.55) hue-rotate(-15deg) contrast(1.18)', deskFlip: true, red: '#1D4ED8', coral: '#2563EB', brown: '#172554', cream: '#EFF6FF', rom: '#3B82F6', yourName: 'Хэний нэр?', ask: ['Дараагийн дугаарт', 'таны нэр орох уу?'], comment: 'Сэтгэгдэлд нэрээ бичээрэй ↓', endTop: 'ХЭНИЙ НЭР?', endSub: 'бичүүлэх үү?' },
  { bg: '#DCFCE7', deskFilter: 'brightness(1.08) saturate(0.55) hue-rotate(95deg)', deskFlip: false, red: '#0F766E', coral: '#0D9488', brown: '#134E4A', cream: '#F0FDFA', rom: '#0F766E', yourName: 'Шинэ нэр?', ask: ['Солонгос үсгээр нэрээ', 'харж үзмээр байна уу?'], comment: 'Доор нэрээ бичээрэй ↓', endTop: 'ШИНЭ НЭР', endSub: 'захиалах' },
  { bg: '#18181B', deskFilter: 'brightness(0.30) saturate(0.40) hue-rotate(280deg) contrast(1.2)', deskFlip: true, red: '#BE123C', coral: '#E11D48', brown: '#4C0519', cream: '#FFF1F2', rom: '#9F1239', yourName: 'Миний нэр?', ask: ['Таны нэр хэдэн', 'үсгээр бичигдэх вэ?'], comment: 'Нэрээ коммент дээр бичээрэй ↓', endTop: 'СЭТГЭГДЭЛ', endSub: 'нэрээ үлдээ' },
];
// theme 숫자가 있으면 그 값, 없으면 slotDate(YYYY-MM-DD)의 UTC 일수(1970-01-01 기준)로 고른다(월·연 경계 포함 연속 중복 0). 음수도 안전하게 접는다.
export const pickTheme = (slotDate?: string, theme?: number): Theme => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(slotDate ?? '');
  const dayIndex = m ? Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000) : 0;
  const base = typeof theme === 'number' && Number.isFinite(theme) ? Math.trunc(theme) : dayIndex;
  const n = THEMES.length;
  return THEMES[((base % n) + n) % n];
};
export const THEME = pickTheme(CONFIG.slotDate, (CONFIG as { theme?: number }).theme);
export const LANG: Lang = ((CONFIG.lang ?? 'mn') in VARIANT_BADGE ? CONFIG.lang ?? 'mn' : 'mn') as Lang;
export const VARIANT: Variant = (CONFIG.variant === 'TOP3' || CONFIG.variant === '뜻풀이' ? CONFIG.variant : '단독') as Variant;
const LOC = LANG === 'mn' ? null : LOCALE_UI[LANG];

export const TXT = {
  title: ['Монгол нэрээ', 'солонгос үсгээр бичвэл?'],
  rule: NAME.rule,
  hello: 'САЙН УУ',
  myName: 'миний нэр',
  three: `Монгол хэлээр ${NAME.mnSyl.length} үе`,
  five: `→ Солонгос үсгээр ${NAME.src.length} үе!`,
  yourName: THEME.yourName,
  ask: THEME.ask,
  comment: THEME.comment,
  link: 'synk.im/name',
  endTop: THEME.endTop,
  endSub: THEME.endSub,
  badge: VARIANT_BADGE[LANG][VARIANT],
  // mn 밖 언어는 위 몽골어 문구 대신 locale.ts 확정 문구(색 · 책상은 THEMES 6종을 그대로 돌린다)
  ...(LOC
    ? {
        title: LOC.title,
        rule: NAME.hot.some(Boolean) ? LOC.ruleHot : LOC.rulePlain,
        hello: LOC.hello,
        myName: LOC.myName,
        // 일본어는 화면에 쓴 원명 글자 수(りょう = 3)로 센다 — 요음 묶음(['りょ', 'う'] = 2)으로 세면 「日本語 2文字」로 틀린다(GA2)
        three: LOC.origSyl(LANG === 'ja' ? [...NAME.mn].length : NAME.mnSyl.length),
        five: LOC.koSyl(NAME.src.length),
        yourName: LOC.yourName,
        ask: LOC.ask,
        comment: LOC.comment,
        link: LOC.link,
        endTop: LOC.endTop,
        endSub: LOC.endSub,
      }
    : {}),
};
// 음절 수 두 줄(원래 말 N 음절 · 한글 M 글자) — TOP3가 이름마다 다시 셈한다(mn은 TXT.three · TXT.five와 같은 글)
export const sylLines = (orig: number, ko: number): [string, string] => (LOC ? [LOC.origSyl(orig), LOC.koSyl(ko)] : [`Монгол хэлээр ${orig} үе`, `→ Солонгос үсгээр ${ko} үе!`]);
// mn 밖 언어의 긴 문구만 폭(740px) 안으로 줄인다 — mn은 예전 크기 그대로.
// 글자 폭은 전각(한글 · 가나 · 한자 · 전각 기호)을 1.0em, 그 밖(라틴 · 키릴 · 숫자 · 기호)을 0.6em으로 센다(2026-12-09 Fable 검토 P2-1)
export const WIDE_CHAR = /[\u1100-\u11FF\u3000-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]/;
// 반각만 있는 글은 예전 셈(글자 수 × 0.6)과 같은 값이 나오게 전각 수 + 반각 수 × 0.6으로 더한다
export const textEm = (text: string) => { const chars = [...text]; const wide = chars.filter((ch) => WIDE_CHAR.test(ch)).length; return wide + (chars.length - wide) * 0.6; };
// mn은 기본 폭(740px) 알약에서만 예전 값 그대로 — 좁은 폭을 명시한 자리(뜻 카드 672px · 이름표 머리 글)는 mn 긴 이름도 줄인다(A3)
export const fitSize = (text: string, base: number, max = 740) => (LANG === 'mn' && max >= 740 ? base : Math.min(base, Math.floor(max / Math.max(1, textEm(text)))));

export const C = {
  coral: THEME.coral,
  red: THEME.red,
  brown: THEME.brown,
  ink: '#161414',
  paper: '#FBFAF6',
  cream: THEME.cream,
  rom: THEME.rom,
};
export const MASTER = 0.85;
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const EASE_IO = Easing.bezier(0.65, 0, 0.35, 1);
const INK_W = WRITE.s * inkRatio(CONFIG.hangul);

export const sec = (f: number) => f / 30;
export const prog = (t: number, [a, b]: readonly [number, number]) => interpolate(t, [a, b], [0, 1], { ...clamp, easing: Easing.bezier(0.35, 0.05, 0.4, 1) });
export const hop = (t: number, t0: number, amp = 0.14) => 1 + amp * Math.sin(Math.PI * interpolate(t, [t0, t0 + 0.26], [0, 1], clamp));

export const InkDefs: React.FC = () => (
  <defs>
    <filter id="ink" filterUnits="userSpaceOnUse" x="0" y="0" width="1080" height="1920">
      <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="2" seed="11" result="n" />
      <feDisplacementMap in="SourceGraphic" in2="n" scale="2.4" xChannelSelector="R" yChannelSelector="G" />
    </filter>
  </defs>
);

export const Ink: React.FC<{ d: string; p: number; w?: number; color?: string }> = ({ d, p, w = INK_W, color = C.ink }) => {
  if (p <= 0) return null;
  const ev = evolvePath(p, d);
  return <path d={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={ev.strokeDasharray} strokeDashoffset={ev.strokeDashoffset} opacity={0.95} filter="url(#ink)" />;
};

export const Sticker: React.FC<{ top?: string; sub?: string }> = ({ top = TXT.hello, sub = TXT.myName }) => (
  <div style={{ position: 'absolute', left: STICKER.x, top: STICKER.y, width: STICKER.w, height: STICKER.h, borderRadius: 34, background: C.red, boxShadow: '0 18px 30px rgba(60,35,15,0.28), 0 3px 6px rgba(60,35,15,0.25)' }}>
    <div style={{ position: 'absolute', left: 0, right: 0, top: top.length > 8 ? 24 : 18, textAlign: 'center', fontFamily: EN, fontWeight: 900, fontSize: fitSize(top, top.length > 8 ? 78 : 96, STICKER.w - 40), whiteSpace: 'nowrap', lineHeight: 1, letterSpacing: top.length > 8 ? 2 : 4, color: '#FFFFFF', textShadow: '0 2px 6px rgba(45,8,5,0.45)' }}>{top}</div>
    <div style={{ position: 'absolute', left: 0, right: 0, top: 118, textAlign: 'center', fontFamily: EN, fontWeight: 600, fontSize: 40, lineHeight: 1, letterSpacing: 1, color: '#FFFFFF', textShadow: '0 1px 4px rgba(45,8,5,0.35)' }}>{sub}</div>
    <div style={{ position: 'absolute', left: 24, right: 24, top: STICKER.band, bottom: STICKER.foot, borderRadius: 12, background: C.paper, boxShadow: 'inset 0 2px 5px rgba(0,0,0,0.12)' }} />
  </div>
);

export const Bubble: React.FC<{ at: number; children: React.ReactNode }> = ({ at: t0, children }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sp = spring({ frame: f - fr(t0), fps, config: { damping: 14, stiffness: 190, mass: 0.6 } });
  const s = t0 <= 0 ? 1 : sp;
  return (
    <div style={{ position: 'absolute', left: STICKER.x, width: STICKER.w, top: 492, display: 'flex', justifyContent: 'center' }}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 18, padding: '16px 44px 18px 44px', borderRadius: 34, background: '#FFFFFF', boxShadow: '0 10px 22px rgba(60,35,15,0.22)', transform: `scale(${0.65 + 0.35 * s})`, opacity: interpolate(s, [0, 0.4], [0, 1], clamp) }}>
        <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 70, lineHeight: 1, color: C.brown, letterSpacing: -0.5 }}>{children}</span>
        <div style={{ position: 'absolute', left: '50%', bottom: -20, marginLeft: -18, width: 0, height: 0, borderLeft: '18px solid transparent', borderRight: '18px solid transparent', borderTop: '22px solid #FFFFFF' }} />
      </div>
    </div>
  );
};

export const PopIn: React.FC<{ at: number; until?: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ at: t0, until, children, style }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (f < fr(t0)) return null;
  if (until !== undefined && f >= fr(until)) return null;
  const sp = t0 <= 0 ? 1 : spring({ frame: f - fr(t0), fps, config: { damping: 13, stiffness: 200, mass: 0.6 } });
  return <div style={{ opacity: interpolate(sp, [0, 0.4], [0, 1], clamp), transform: `translateY(${(1 - sp) * 24}px) scale(${0.85 + 0.15 * sp})`, ...style }}>{children}</div>;
};

export const Pill: React.FC<{ children: React.ReactNode; bg?: string; color?: string; size?: number; weight?: number; maxWidth?: number }> = ({ children, bg = C.cream, color = C.brown, size = 46, weight = 700, maxWidth }) => (
  <span style={{ display: 'inline-block', background: bg, color, fontFamily: EN, fontWeight: weight, fontSize: size, lineHeight: 1.1, padding: '13px 32px 15px', borderRadius: 999, boxShadow: '0 6px 14px rgba(60,35,15,0.18)', whiteSpace: 'nowrap', ...(maxWidth ? { maxWidth, boxSizing: 'border-box' as const, overflow: 'hidden' } : {}) }}>{children}</span>
);

// 몽골어 음절 설명 줄 — 긴 이름은 글자를 줄여 폭 740px(중앙 492px → x <= 862px, SNS 단추 안전선 920px 안) 안에 둔다(2026-12-07 GA7 · CA1)
export const SYL_LINE_MAX = 740;
export const sylLineSize = (text: string) => Math.min(40, Math.floor(SYL_LINE_MAX / Math.max(1, text.length * 0.62)));

const slap = (t: number, tin: number) => {
  if (tin < 0) return { o: 1, s: 1 };
  const p = interpolate(t, [tin, tin + T.slap], [0, 1], { ...clamp, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  return { o: interpolate(p, [0, 0.35], [0, 1], clamp), s: 1.09 - 0.09 * p };
};

// 두 번 적는 소리(DOUBLE)를 짚는 색 — 테마 색은 초록 · 빨강 계열이 섞여 있어 맞음 · 틀림 색과 헷갈리지 않는 파랑 하나로 둔다
export const HI = '#2563EB';
/** 원래 말 조각에서 두 번 적는 글자만 네모 바탕으로 도드라지게 한다(DOUBLE이 없으면 글 그대로) */
export const Piece: React.FC<{ k: number }> = ({ k }) => {
  const text = NAME.src[k];
  const mark = DOUBLE && PAIR_SYL && PAIR_SYL.includes(k) ? DOUBLE.mark : null;
  if (!mark) return <>{text}</>;
  return <>{[...text].map((ch, i) => (ch === mark ? <span key={i} style={{ background: HI, color: '#FFFFFF', borderRadius: '0.2em', padding: '0 0.14em 0.04em', margin: '0 0.03em' }}>{ch}</span> : ch))}</>;
};

const NameLayer: React.FC = () => {
  const f = useCurrentFrame();
  const t = sec(f);
  if (t > (PAIR_CARD ? T.right + 0.1 : T.end + T.slap + 0.05)) return null;
  const covered = t >= T.end;
  const gone = PAIR_CARD ? interpolate(t, [T.right, T.right + 0.1], [1, 0], clamp) : 1; // 견주는 카드가 놓이면 이름판을 치운다
  const N = W.sylX.length;
  // 발음 칩은 이름표 띠 아래 10px, 번호 동그라미는 칸 아래 12px — 한글 획과 21px 넘게 띄우고 5~6음절도 가로가 겹치지 않게 줄인다
  const chip = BIG_PAIR ? { half: 105, fontSize: 56, padding: '5px 20px 9px', top: 10 } : N >= 5 ? { half: 54, fontSize: 28, padding: '4px 10px 5px', top: 10 } : N <= 3 ? { half: 95, fontSize: 40, padding: '4px 18px 6px', top: 6 } : { half: 70, fontSize: 34, padding: '5px 16px 6px', top: 10 };
  const dot = N >= 6 ? 44 : 54;
  const scale = (k: number) => {
    const rulePulse = NAME.hot[k] && t >= T.rule && t < T.end ? 1 + 0.08 * Math.sin((t - T.rule) * 7.0) : 1;
    const side = PAIR_SYL ? PAIR_SYL.indexOf(k) : -1;
    const paintPulse = side >= 0 ? hop(t, T.paint[side] + 0.06, 0.09) : 1;
    return hop(t, T.syl[k] - 0.02, N <= 3 ? 0.13 : 0.17) * hop(t, T.full + 0.05 + k * 0.17) * rulePulse * paintPulse;
  };
  // 두 번 적는 소리 — 다 쓴 글자 위에 그 자모의 획만 색으로 한 번 더 긋는다
  const repaint = (i: number, k: number) => {
    const o = PAIR.get(`${i}-${k}`);
    return o ? prog(t, [T.paint[o.side] + o.q * 0.1, T.paint[o.side] + o.q * 0.1 + 0.16]) : 0;
  };
  return (
    <AbsoluteFill style={gone === 1 ? undefined : { opacity: gone }}>
      <AbsoluteFill style={{ transformOrigin: `${WRITE.cx}px ${STICKER.y + STICKER.h / 2}px` }}>
        <Sticker />
        <svg width={1080} height={1920} style={{ position: 'absolute', inset: 0 }}>
          <InkDefs />
          {W.sylX.map((x, i) => {
            const b = scale(i);
            return (
              <g key={i} transform={b === 1 ? undefined : `translate(${x} ${WRITE.cy}) scale(${b}) translate(${-x} ${-WRITE.cy})`}>
                {W.strokes.filter((s) => s.syl === i).map((s, k) => <Ink key={k} d={s.d} p={prog(t, s.t)} />)}
                {PAIR_SYL && t >= T.paint[0] ? W.strokes.filter((s) => s.syl === i).map((s, k) => <Ink key={`c${k}`} d={s.d} p={repaint(i, k)} color={HI} />) : null}
              </g>
            );
          })}
        </svg>
        {W.sylX.map((sx, k) => (
          <PopIn key={`s${k}`} at={Math.max(0.2, T.sylStart[k] - 0.2)} style={{ position: 'absolute', left: sx - chip.half, width: chip.half * 2, top: STICKER.y + STICKER.band + chip.top, textAlign: 'center' }}>
            <span style={{ display: 'inline-block', background: NAME.hot[k] ? C.red : C.cream, color: NAME.hot[k] ? '#FFFFFF' : C.brown, fontFamily: EN, fontWeight: 900, fontSize: chip.fontSize, lineHeight: 1, padding: chip.padding, borderRadius: 999, border: NAME.hot[k] ? 'none' : `2px solid ${C.rom}`, transform: `scale(${scale(k)})` }}><Piece k={k} /></span>
          </PopIn>
        ))}
        {BIG_PAIR ? null : W.sylX.map((sx, k) => (
          <PopIn key={`n${k}`} at={T.syl[k]} style={{ position: 'absolute', left: sx - dot / 2, top: WRITE.cy + WRITE.s / 2 + 12, width: dot, height: dot, borderRadius: dot / 2, background: NAME.hot[k] ? C.red : C.coral, color: '#FFFFFF', fontFamily: EN, fontWeight: 900, fontSize: N >= 6 ? 30 : 36, lineHeight: `${dot}px`, textAlign: 'center' }}>{k + 1}</PopIn>
        ))}
      </AbsoluteFill>
      {covered || t < T.open ? null : <Bubble at={0}>{NAME.mn}</Bubble>}
    </AbsoluteFill>
  );
};

// 두 번 적는 소리 — 큰 카드 두 장으로 견준다. 맞는 짝은 초록과 ✓, 틀린 짝은 빨강과 ✗에 취소선(제작 절차 「맞는 말 · 틀린 말」). 읽히는 소리는 갈리는 글자 하나만 같은 색으로 짚는다.
// 위 카드에는 이름판의 글자가 그대로 옮겨 오고, 아래 카드에는 한 번만 적은 글자를 펜이 새로 쓴다(2026-12-22 검사: 작은 줄 두 개가 이름판 밑에 5초 동안 한 구성으로 서 있었다)
const OK = '#0A9A66';
const NG = '#D92D20';
const Badge: React.FC<{ ok: boolean }> = ({ ok }) => (
  <div style={{ width: 84, height: 84, borderRadius: 42, background: ok ? OK : NG, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
    <svg width={52} height={52} viewBox="0 0 24 24">
      <path d={ok ? 'M4 12.8 L9.6 18.4 L20 6.4' : 'M5.5 5.5 L18.5 18.5 M18.5 5.5 L5.5 18.5'} fill="none" stroke="#FFFFFF" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </div>
);
const CompareCards: React.FC = () => {
  const t = sec(useCurrentFrame());
  const D = DOUBLE;
  if (!D || !PAIR_CARD || t < T.right || t >= T.end + 0.12) return null;
  const { o, s } = slap(t, T.right);
  const land = interpolate(t, [T.right, T.right + 0.26], [0, 1], { ...clamp, easing: EASE_IO });
  const pen = inkRatio(CONFIG.hangul);
  const { right: up, wrong: low } = PAIR_CARD;
  const card = (ok: boolean) => {
    const k = ok ? 0 : 1;
    const word = ok ? up : low;
    const read = (ok ? D.right : D.wrong)[1];
    const other = [...(ok ? D.wrong : D.right)[1]];
    const tone = ok ? OK : NG;
    const shown = ok ? T.right + 0.14 : T.misread;
    return (
      <div style={{ position: 'absolute', left: CARD.x, top: CARD.top[k], width: CARD.w, height: CARD.h, boxSizing: 'border-box', borderRadius: 34, background: C.paper, border: `8px solid ${t >= shown ? tone : '#D8D3CA'}`, boxShadow: '0 18px 30px rgba(40,25,10,0.28), 0 3px 6px rgba(40,25,10,0.22)' }}>
        <PopIn at={T.right + 0.14} style={{ position: 'absolute', left: 22, top: 20 }}>
          <span style={{ display: 'inline-block', background: HI, color: '#FFFFFF', fontFamily: EN, fontWeight: 900, fontSize: 52, lineHeight: 1, padding: '12px 28px 15px', borderRadius: 999, whiteSpace: 'nowrap' }}>{`${D.mark.toUpperCase()} × ${ok ? 2 : 1}`}</span>
        </PopIn>
        <PopIn at={shown} style={{ position: 'absolute', right: 22, top: 18 }}><Badge ok={ok} /></PopIn>
        <PopIn at={shown} style={{ position: 'absolute', left: 30 + 352 + 12, right: 18, top: word.cy - CARD.top[k] - 8 - 60, height: 120, display: 'flex', alignItems: 'center', gap: 14 }}>
          <svg width={46} height={40} viewBox="0 0 46 40" style={{ flexShrink: 0 }}><path d="M4 20 H40 M27 7 L41 20 L27 33" fill="none" stroke={C.brown} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" /></svg>
          <span style={{ fontFamily: EN, fontWeight: 900, fontSize: Math.min(96, Math.floor(310 / ([...read].length * 0.64))), lineHeight: 1, letterSpacing: -1, color: C.brown, whiteSpace: 'nowrap' }}>{[...read].map((ch, i) => (ch !== other[i] ? <span key={i} style={{ color: tone }}>{ch}</span> : ch))}</span>
        </PopIn>
      </div>
    );
  };
  const strike = `M ${low.cx - 162} ${low.cy + 30} L ${low.cx + 158} ${low.cy - 26}`;
  const cut = evolvePath(prog(t, [T.misread + 0.12, T.misread + 0.34]), strike);
  return (
    <AbsoluteFill style={{ opacity: o * interpolate(t, [T.end, T.end + 0.12], [1, 0], clamp), transform: `scale(${s})`, transformOrigin: `${WRITE.cx}px 896px` }}>
      {card(true)}
      {card(false)}
      <svg width={1080} height={1920} style={{ position: 'absolute', inset: 0 }}>
        <InkDefs />
        <g transform={land >= 1 ? undefined : `translate(${up.cx + (WRITE.cx - up.cx) * (1 - land)} ${up.cy + (WRITE.cy - up.cy) * (1 - land)}) scale(${1 + (WRITE.s / up.s - 1) * (1 - land)}) translate(${-up.cx} ${-up.cy})`}>
          {up.strokes.map((x, i) => <Ink key={i} d={x.d} p={1} w={up.s * pen} color={x.hi ? HI : C.ink} />)}
        </g>
        {low.strokes.map((x, i) => <Ink key={`w${i}`} d={x.d} p={prog(t, x.t)} w={low.s * pen} />)}
        {t >= T.misread + 0.12 ? <path d={strike} fill="none" stroke={NG} strokeWidth={12} strokeLinecap="round" opacity={0.85} strokeDasharray={cut.strokeDasharray} strokeDashoffset={cut.strokeDashoffset} /> : null}
      </svg>
    </AbsoluteFill>
  );
};

const Pills: React.FC = () => {
  const t = sec(useCurrentFrame());
  if (t >= T.end) return null;
  if (PAIR_CARD && t >= T.right) return null; // 견주는 카드(CompareCards)가 이 자리까지 쓴다
  if (VARIANT === '뜻풀이' && t >= T.rule) return null; // 뜻풀이는 규칙 구간에 이름 뜻 카드가 이 자리를 쓴다
  if (DOUBLE) {
    // 원래 말 음절(Ху · лан)은 발음 칩(хул · лан)과 다르게 쪼개져 헷갈린다 — 그 자리에 여는 장면의 물음을 답이 나올 때까지 둔다(2026-12-22 검수)
    const solved = t >= T.paint[1] + 0.2;
    return (
      <div style={{ position: 'absolute', left: STICKER.x, width: STICKER.w, top: STICKER.y + STICKER.h + 18, display: 'flex', justifyContent: 'center' }}>
        <PopIn at={0}><span style={{ display: 'inline-block', transform: `scale(${hop(t, T.paint[0] + 0.06, 0.08) * hop(t, T.paint[1] + 0.06, 0.12)})` }}><Pill bg={HI} color="#FFFFFF" size={60} weight={900}>{`${DOUBLE.mark.toUpperCase()} × 2${solved ? '!' : '?'}`}</Pill></span></PopIn>
      </div>
    );
  }
  const sylLine = `${TXT.three}: ${NAME.mnSyl.join(' · ')}`;
  return (
    <div style={{ position: 'absolute', left: STICKER.x, width: STICKER.w, top: STICKER.y + STICKER.h + 14, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
      <PopIn at={0}><Pill bg="#FFFFFF" size={sylLineSize(sylLine)} weight={800} maxWidth={SYL_LINE_MAX}>{sylLine}</Pill></PopIn>
      <PopIn at={T.five}><Pill bg={C.coral} color="#FFFFFF" size={fitSize(TXT.five, 46)} weight={900}>{TXT.five}</Pill></PopIn>
    </div>
  );
};

// 끝 화면이 커서만 깜박이며 멈춰 있지 않게 — 「Хэний нэр?」(누구 이름?)를 지우고 「Миний нэр!」(내 이름!)로 답을 쳐 넣는다(mn · 2026-12-22 검수: 끝이 멈춰 보임)
const YOURS = LANG === 'mn' && TXT.yourName !== 'Таны нэр' ? [...'Миний нэр!'] : null;
const TYPE_AT = T.link + 0.6;
const TYPE_ON = TYPE_AT + [...TXT.yourName].length * 0.03 + 0.1;
const typedName = (t: number) => {
  if (!YOURS || t < TYPE_AT) return TXT.yourName;
  const ask = [...TXT.yourName];
  const left = ask.length - Math.floor((t - TYPE_AT) / 0.03);
  if (left > 0) return ask.slice(0, left).join('');
  return YOURS.slice(0, Math.max(0, Math.floor((t - TYPE_ON) / 0.075) + 1)).join('');
};

const EndCard: React.FC = () => {
  const f = useCurrentFrame();
  const t = sec(f);
  if (t < T.end - 0.01) return null;
  const { o, s } = slap(t, T.end);
  const typing = YOURS !== null && t >= TYPE_AT && t < TYPE_ON + YOURS.length * 0.075;
  const caret = typing || Math.floor((t - T.end) * 2.2) % 2 === 0;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ opacity: o, transform: `scale(${s})`, transformOrigin: `${WRITE.cx}px ${STICKER.y + STICKER.h / 2}px` }}>
        <Sticker top={TXT.endTop} sub={TXT.endSub} />
        <svg width={1080} height={1920} style={{ position: 'absolute', inset: 0 }}>
          <InkDefs />
          {QMARK.map((q, k) => <Ink key={k} d={q.d} p={prog(t, q.t)} w={186 * 0.115} />)}
        </svg>
      </AbsoluteFill>
      <Bubble at={T.end + 0.1}>
        <span>{typedName(t)}<span style={{ opacity: caret ? 1 : 0, color: C.coral }}>|</span></span>
      </Bubble>
      <div style={{ position: 'absolute', left: STICKER.x, width: STICKER.w, top: STICKER.y + STICKER.h + 14, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
        <PopIn at={T.comment}><Pill bg={C.coral} color="#FFFFFF" size={fitSize(TXT.comment, 44)} weight={900}>{TXT.comment}</Pill></PopIn>
        <PopIn at={T.link}><Pill bg="#FFFFFF" size={40} weight={800}>{TXT.link}</Pill></PopIn>
      </div>
    </AbsoluteFill>
  );
};

// 뜻풀이 — 규칙 구간(T.rule..T.end)에 이름 → 한글과 현지어 뜻(--뜻) 카드. 뜻이 없으면 이름 → 한글만 보인다(문구를 지어 넣지 않는다)
const MeaningCard: React.FC = () => {
  const t = sec(useCurrentFrame());
  if (VARIANT !== '뜻풀이' || t < T.rule || t >= T.end) return null;
  const meaning = typeof CONFIG.meaning === 'string' ? CONFIG.meaning.trim() : '';
  const head = `${NAME.mn} → ${CONFIG.hangul}`;
  const below = STICKER.y + STICKER.h + 14;
  return (
    <div style={{ position: 'absolute', left: STICKER.x, width: STICKER.w, top: below, display: 'flex', justifyContent: 'center' }}>
      <PopIn at={T.rule}>
        <div style={{ maxWidth: SYL_LINE_MAX, boxSizing: 'border-box', background: '#FFFFFF', color: C.brown, borderRadius: 24, padding: '20px 34px 24px', textAlign: 'center', boxShadow: '0 10px 22px rgba(60,35,15,0.18)' }}>
          <div style={{ fontFamily: EN, fontWeight: 900, fontSize: fitSize(head, 44, 672), lineHeight: 1.1 }}>{head}</div>
          {meaning ? <div style={{ marginTop: 12, fontFamily: EN, fontWeight: 700, fontSize: Math.min(44, Math.max(30, Math.floor(1300 / Math.max(1, [...meaning].length * 0.6)))), lineHeight: 1.18, color: C.red }}>{meaning}</div> : null}
        </div>
      </PopIn>
    </div>
  );
};

// 변주 머리표(TOP3 · 뜻풀이) — 제목 위 y 196(상단 안전선 150 아래). 단독은 빈 글이라 그리지 않는다
export const VariantBadge: React.FC = () => {
  if (!TXT.badge) return null;
  return (
    <div style={{ position: 'absolute', left: STICKER.x, width: STICKER.w, top: 196, display: 'flex', justifyContent: 'center' }}>
      <span style={{ background: C.red, color: '#FFFFFF', fontFamily: EN, fontWeight: 800, fontSize: fitSize(TXT.badge, 34, 700), letterSpacing: 3, lineHeight: 1, padding: '10px 22px 11px', borderRadius: 10 }}>{TXT.badge}</span>
    </div>
  );
};

export const MK_SCALE = 0.42;
export const TIP: Pt = [9, 5];
export const OFF: Pt = [1260, 2180];
const lerp = (a: Pt, b: Pt, p: number): Pt => [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p];
const move = (t: number, a: Pt, b: Pt, [s0, s1]: readonly [number, number]) => lerp(a, b, interpolate(t, [s0, s1], [0, 1], { ...clamp, easing: EASE_IO }));

export const along = (t: number, strokes: readonly Timed[], tin: number, tout: number, rest: Pt): { tip: Pt; down: number } => {
  const first = strokes[0], last = strokes[strokes.length - 1];
  if (t < first.t[0]) return { tip: move(t, OFF, at(first.d, 0), [tin, first.t[0]]), down: 0 };
  for (let i = 0; i < strokes.length; i += 1) {
    const s = strokes[i];
    if (t <= s.t[1]) {
      if (t >= s.t[0]) return { tip: at(s.d, prog(t, s.t)), down: 1 };
      const p = strokes[i - 1];
      return { tip: move(t, at(p.d, 1), at(s.d, 0), [p.t[1], s.t[0]]), down: 0 };
    }
  }
  const settled = move(t, at(last.d, 1), rest, [last.t[1], last.t[1] + 0.3]);
  if (t < tout - 0.3) return { tip: [settled[0] + Math.sin(t * 3.1) * 4, settled[1] + Math.cos(t * 2.3) * 3], down: 0 };
  return { tip: move(t, rest, OFF, [tout - 0.3, tout]), down: 0 };
};

const REST: Pt = [Math.min(W.sylX[W.sylX.length - 1] + WRITE.s / 2 + 40, 930), WRITE.cy + 150];
// 견주는 카드 — 이름판 옆에 쉬던 펜이 아래 카드로 옮겨 가 한 번만 적은 글자를 쓰고, 글을 가리지 않게 카드 밑으로 물러난다
const pairPen = (t: number, strokes: readonly Timed[]): { tip: Pt; down: number } =>
  t < strokes[0].t[0]
    ? { tip: move(t, REST, at(strokes[0].d, 0), [T.right + 0.05, strokes[0].t[0]]), down: 0 }
    : along(t, strokes, 0, T.end, [CARD.x + 560, CARD.top[1] + CARD.h + 34]);

const Marker: React.FC = () => {
  const f = useCurrentFrame();
  const t = sec(f);
  const pos = t < T.end
    ? PAIR_CARD && t >= T.right ? pairPen(t, PAIR_CARD.wrong.strokes) : along(t, W.strokes, OPENING ? T.open - 0.6 : 1.3, PAIR_CARD ? 999 : T.end, REST)
    : along(t, QMARK, T.end, 999, [WRITE.cx + 300, WRITE.cy + 50]);
  const lift = 1 - pos.down;
  return (
    <Img
      src={staticFile('img/marker.png')}
      style={{
        position: 'absolute',
        left: pos.tip[0] - TIP[0] * MK_SCALE,
        top: pos.tip[1] - TIP[1] * MK_SCALE,
        width: 1066 * MK_SCALE,
        height: 1047 * MK_SCALE,
        transformOrigin: `${TIP[0] * MK_SCALE}px ${TIP[1] * MK_SCALE}px`,
        transform: `scale(${1 + 0.04 * lift})`,
        filter: `drop-shadow(${6 + 16 * lift}px ${10 + 22 * lift}px ${6 + 6 * lift}px rgba(40,25,10,${0.32 - 0.1 * lift}))`,
      }}
    />
  );
};

export const Title: React.FC = () => {
  const f = useCurrentFrame();
  const t = sec(f);
  const lines = t >= T.end ? TXT.ask : t >= T.rule ? TXT.rule : TXT.title;
  const s = t >= T.end ? 1 + 0.03 * Math.max(0, Math.sin((t - T.end) * 3.4)) : hop(t, T.rule, 0.06);
  return (
    <div style={{ position: 'absolute', left: STICKER.x, width: STICKER.w, top: 268, display: 'flex', justifyContent: 'center' }}>
      <div style={{ transform: `scale(${s})`, background: C.brown, color: '#FFFFFF', fontFamily: EN, fontWeight: 900, fontSize: 48, lineHeight: 1.14, textAlign: 'center', padding: '16px 30px 18px', borderRadius: 24, boxShadow: '0 10px 22px rgba(40,25,10,0.3)' }}>
        {lines.map((l) => <div key={l}>{l}</div>)}
      </div>
    </div>
  );
};

export const VoKo: React.FC<{ id: string; at: number; vol?: number }> = ({ id, at: t, vol = 1 }) => (
  <Sequence from={fr(t)} layout="none">
    <Audio src={staticFile(`vo/pick/${id}.wav`)} volume={vol * MASTER} />
  </Sequence>
);

// 현지어 해설(mn은 vo_mn/mn_*.wav 그대로, 그 밖은 vo_<언어>/<언어>_*.wav)
export const VoMn: React.FC<{ file: string; at: number; vol?: number }> = ({ file, at: t, vol = 1.05 }) => (
  <Sequence from={fr(t)} layout="none">
    <Audio src={staticFile(`vo_${LANG}/${file}`)} volume={vol * MASTER} />
  </Sequence>
);

export const Sfx: React.FC<{ src: string; at: number; vol: number; from?: number; dur?: number }> = ({ src, at: t, vol, from = 0, dur }) => (
  <Sequence from={Math.max(0, fr(t))} durationInFrames={dur ? Math.max(2, fr(dur)) : undefined} layout="none">
    <Audio
      src={staticFile(src)}
      startFrom={fr(from) + (t < 0 ? fr(-t) : 0)}
      volume={(i) => vol * MASTER * (dur ? interpolate(i, [0, 2, Math.max(3, fr(dur) - 4), Math.max(4, fr(dur))], [0, 1, 1, 0], clamp) : 1)}
    />
  </Sequence>
);

// BGM 기본 0.62, 대사 중에는 실제 -10dB(0.62 × 10^(-10/20) ≈ 0.196)로 낮춘다(2026-12-09 검수 보정 · 2026-12-07 GA14)
export const BGM_BASE = 0.62;
export const BGM_DUCKED = BGM_BASE * Math.pow(10, -10 / 20);

const Sound: React.FC = () => {
  // 대사 구간 자동 덕킹(몽골어 3줄 · 한국어 음절 발음 구간에 BGM -10dB 감쇠)
  const duckRanges: [number, number][] = [
    [T.hook, T.hook + VO.hook],
    [T.syl[0], T.full + VO.full],
    [T.rule, T.rule + VO.rule],
    [T.cta, T.cta + VO.cta],
  ];
  return (
    <>
      <Audio
        src={staticFile('bgm.wav')}
        volume={(i) => {
          const t = i / 30;
          const speaking = duckRanges.some(([a, b]) => t >= a - 0.1 && t <= b + 0.1);
          const fadeOut = interpolate(i, [fr(T.total) - 24, fr(T.total)], [1, 0], clamp);
          return (speaking ? BGM_DUCKED : BGM_BASE) * MASTER * fadeOut;
        }}
      />
      {/* 네이티브 몽골어 해설 3줄 */}
      <VoMn file={`${LANG}_hook.wav`} at={T.hook} />
      <VoMn file={`${LANG}_rule.wav`} at={T.rule} />
      <VoMn file={`${LANG}_cta.wav`} at={T.cta} />

      {/* 획 긋기 + 한국어 음절 발음 + CC0 SFX 사전 */}
      {W.sylX.map((_, k) => {
        const ss = W.strokes.filter((s) => s.syl === k);
        return (
          <React.Fragment key={k}>
            <Sfx src={k % 2 ? 'sfx/pencil_b.wav' : 'sfx/pencil_a.wav'} at={ss[0].t[0]} from={0.4 + k * 0.9} dur={ss[ss.length - 1].t[1] - ss[0].t[0]} vol={0.22} />
            <VoKo id={SYL_ID[k]} at={T.syl[k]} />
            <Sfx src="sfx_cc0/pop.wav" at={T.syl[k]} vol={0.2} />
          </React.Fragment>
        );
      })}
      <OpeningSound />
      <VoKo id="full" at={T.full} />
      <Sfx src="sfx_cc0/sparkle.wav" at={T.five} vol={0.24} />
      {DOUBLE ? (
        <>
          {T.paint.map((p, k) => <Sfx key={k} src="sfx_cc0/pop.wav" at={p + 0.06} vol={0.2} />)}
          <Sfx src="sfx_cc0/whoosh.wav" at={T.right - 0.05} vol={0.2} />
          <Sfx src="sfx_cc0/chime.wav" at={T.right + 0.14} vol={0.12} />
          {PAIR_CARD ? <Sfx src="sfx/pencil_a.wav" at={PAIR_CARD.wrong.strokes[0].t[0]} from={1.1} dur={0.7} vol={0.22} /> : null}
          <Sfx src="sfx_cc0/pop.wav" at={T.misread} vol={0.22} />
        </>
      ) : null}
      <Sfx src="sfx_cc0/whoosh.wav" at={T.end - 0.05} vol={0.28} />
      <Sfx src="sfx/pencil_b.wav" at={QMARK[0].t[0]} from={2.0} dur={QMARK[1].t[1] - QMARK[0].t[0]} vol={0.22} />
      <Sfx src="sfx_cc0/pop.wav" at={T.comment} vol={0.2} />
      <Sfx src="sfx_cc0/chime.wav" at={T.link} vol={0.2} />
      {YOURS ? <Sfx src="sfx_cc0/pop.wav" at={TYPE_ON + YOURS.length * 0.075} vol={0.16} /> : null}
    </>
  );
};

const SEGS = PAIR_CARD ? [0, T.right, T.end, T.total] : [0, T.end, T.total];
export const camera = (t: number) => {
  const k = SEGS.slice(1, -1).filter((s) => t >= s).length;
  // 필기 구간(T.syl[0]..T.full)에서 위로 살짝 당겨 펜 끝에 시선을 모으고, 규칙 구간(T.rule..T.end)에서 다시 당겨 한 구성 7초 초과를 방지(우측 920px 안전선 준수)
  const wStart = T.syl[0];
  const wEnd = T.full;
  const writeBeat = t >= wStart && t < wEnd && wEnd > wStart + 0.5
    ? interpolate(t, [wStart, wStart + 0.3, wEnd - 0.2, wEnd], [0, 1, 1, 0], clamp)
    : 0;
  const zStart = T.rule;
  const zEnd = PAIR_CARD ? T.right : T.end; // 견주는 카드는 아래 안전선까지 자리를 다 써서 당기지 않는다
  const zMid = Math.min(zStart + 0.35, zEnd - 0.05);
  const ruleZoom = t >= zStart && t < zEnd && zMid > zStart && zEnd > zMid
    ? interpolate(t, [zStart, zMid, zEnd], [0, 0.04, 0.05], clamp)
    : 0;
  // 여는 장면에서 이름표로 넘어온 자리는 가까이 들어왔다가 물러난다
  const cutIn = OPENING && t < T.reveal + 0.45 ? 0.14 * (1 - interpolate(t, [T.reveal, T.reveal + 0.45], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) })) : 0;
  const push = 1 + 0.004 * (t - SEGS[k]) + 0.045 * writeBeat + ruleZoom + cutIn;
  const x = 5 * Math.sin(t * 1.1) + 2 * Math.sin(t * 2.3 + 0.7);
  // 위로 18px까지만 — 더 올리면 카메라 밖에 서 있는 제목 상자에 이름 말풍선이 붙는다
  const y = 6 * Math.sin(t * 0.8 + 1.3) + 3 * Math.sin(t * 1.9) - 18 * writeBeat;
  return `translate(${x}px, ${y}px) scale(${push})`;
};

export const Film: React.FC = () => {
  const f = useCurrentFrame();
  const opening = OPENING !== null && f < fr(T.open);
  const stage = !opening || f >= fr(T.reveal); // 완성먼저는 종이가 쓸려 나가는 동안 밑에 이름표 장면이 함께 보인다
  return (
    <AbsoluteFill style={{ backgroundColor: THEME.bg }}>
      {stage ? <AbsoluteFill style={{ transform: camera(sec(f)), transformOrigin: `${WRITE.cx}px ${STICKER.y + STICKER.h / 2}px` }}>
        <Img src={staticFile('img/desk.jpg')} style={{ position: 'absolute', left: -60, top: -110, width: 1200, height: 2133, transform: THEME.deskFlip ? 'scaleX(-1)' : undefined, filter: THEME.deskFilter !== 'none' ? THEME.deskFilter : undefined }} />
        <NameLayer />
        <CompareCards />
        <EndCard />
        <Marker />
        <Pills />
        <MeaningCard />
      </AbsoluteFill> : null}
      {opening ? <Opening /> : null}
      <VariantBadge />
      <Title />
      <Sound />
    </AbsoluteFill>
  );
};

// Root.tsx는 이 파일 하나만 읽는다(옛 몽골 편 Film.tsx와 섞여도 Root가 깨지지 않게 — 2026-12-09 GPT r1 GA2).
// Top3Film.tsx도 이 파일을 읽는 순환이지만, Top3Film.tsx는 모듈 맨 위에서 이 파일의 값을 쓰지 않고 컴포넌트 안에서만 쓴다 — 맨 위에서 쓰게 바꾸지 않는다.
export { Top3Film } from './Top3Film';
export { TOP3_FRAMES } from './top3';
