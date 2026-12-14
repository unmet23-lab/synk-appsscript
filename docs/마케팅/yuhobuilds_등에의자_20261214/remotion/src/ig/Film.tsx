// 「사진 속 사람 등에 의자가 붙어 있었다」 본편(장부 Y118, 12-14 15시 회차 · 축 ② 실제 경험).
// 사진은 모두 실제 파일(public/still/before.webp — 고치기 전, after.webp — 12-10에 의자만 지운 판)이다. 다시 그리지 않는다.
// 화면 결: 원래 장면 위 그늘 + 큰 흰 글자(SUIT) · 검정 · 흰 + 버터 한 색. 안전 영역 x 65~920 · y 269~1428. 끝 2.2초는 고정 엔딩(tools/편틀).
// 칸 바탕은 사진 칸과 먹색 · 종이색 칸을 번갈아 둔다(같은 구도 잇달아 붙이지 않기).
import React from 'react';
import { Audio } from '@remotion/media';
import { AbsoluteFill, Img, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { Ending, ENDING_SECONDS } from '../lib/Ending';
import { KO } from '../lib/fonts';
import { clamp, OUT } from '../lib/motion';
import { BGM, LEN, LEN_POST, SFX, SFX_END, SPOT, T, TG, TXT, VO } from './timeline';

export type Ending_ = 'dm' | 'post';

export const FPS = 30;
export const F = (s: number) => Math.round(s * FPS);
export const TOTAL = F(LEN);
export const TOTAL_POST = F(LEN_POST);
export const SCENE_LEN = T.page; // 핵심 장면(장면 심사) — 0초 의자 붙은 사진부터 확대 두 장까지

const INK = '#0A0A0A';
const BUTTER = '#F5C445';
const PAPER = '#F2ECE1';
const WHITE = '#FFFFFF';
const LEFT = 84;
const MASTER = 0.8;
const PW = 1200;
const PH = 896;

const appear = (t: number, a: number, len = 0.22) => interpolate(t, [a, a + len], [0, 1], { ...clamp, easing: OUT });
const useT = (start: number) => useCurrentFrame() / FPS + start;

type R = { x: number; y: number; w: number; h: number };

// ───────────────────────── 부품 ─────────────────────────

const Line: React.FC<{ t: number; at: number; text: React.ReactNode; top: number; size?: number; color?: string; out?: number; cx?: number; left?: number; shadow?: boolean }> = ({ t, at, text, top, size = 96, color = WHITE, out, cx, left = LEFT, shadow = true }) => {
  const a = interpolate(t, [at, at + 0.12], [0, 1], clamp) * (out ? interpolate(t, [out - 0.06, out], [1, 0], clamp) : 1);
  if (a <= 0) return null;
  const pop = interpolate(t, [at, at + 0.1, at + 0.24], [0.88, 1.04, 1], clamp);
  return (
    <div
      style={{
        position: 'absolute',
        top,
        ...(cx !== undefined ? { left: cx, transform: `translateX(-50%) scale(${pop})`, transformOrigin: '50% 60%' } : { left, transform: `scale(${pop})`, transformOrigin: '0% 60%' }),
        fontFamily: KO,
        fontSize: size,
        fontWeight: 800,
        letterSpacing: '-0.045em',
        lineHeight: 1.12,
        whiteSpace: 'nowrap',
        color,
        opacity: a,
        textShadow: shadow ? '0 4px 18px rgba(10,10,10,0.55)' : undefined,
      }}
    >
      {text}
    </div>
  );
};

const TopShade: React.FC<{ solid: number; fade: number; o?: number }> = ({ solid, fade, o = 1 }) => (
  <div style={{ position: 'absolute', inset: 0, opacity: o, background: `linear-gradient(180deg, rgba(10,10,10,0.78) 0, rgba(10,10,10,0.6) ${solid}px, rgba(10,10,10,0) ${fade}px)` }} />
);

/** 사진의 한 점(px, py)이 화면의 (sx, sy)에 오게 k배로 놓는다. */
const Photo: React.FC<{ src: string; k: number; px: number; py: number; sx?: number; sy?: number; clipX?: number }> = ({ src, k, px, py, sx = 540, sy = 960, clipX }) => (
  <Img
    src={staticFile(`still/${src}`)}
    style={{ position: 'absolute', left: sx - px * k, top: sy - py * k, width: PW * k, height: PH * k, ...(clipX !== undefined ? { clipPath: `inset(0 ${Math.max(0, PW * k - (clipX - (sx - px * k)))}px 0 0)` } : {}) }}
  />
);

/** 사진 속 자리(R)를 화면 좌표로 — Photo와 같은 셈. */
const toScreen = (r: R, k: number, px: number, py: number, sx = 540, sy = 960) => ({ x: sx - px * k + r.x * k, y: sy - py * k + r.y * k, w: r.w * k, h: r.h * k });

/** 버터 고리 — p(0~1)만큼 그려진다. */
const Ring: React.FC<{ r: { x: number; y: number; w: number; h: number }; p: number; pulse?: number; width?: number }> = ({ r, p, pulse = 1, width = 10 }) => {
  if (p <= 0) return null;
  const pad = 18;
  const rx = (r.w + pad * 2) / 2, ry = (r.h + pad * 2) / 2;
  const per = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  return (
    <svg style={{ position: 'absolute', left: r.x - pad, top: r.y - pad, overflow: 'visible', transform: `scale(${pulse})`, transformOrigin: `${rx}px ${ry}px` }} width={rx * 2} height={ry * 2}>
      <ellipse cx={rx} cy={ry} rx={rx} ry={ry} fill="none" stroke={BUTTER} strokeWidth={width} strokeLinecap="round" strokeDasharray={per} strokeDashoffset={per * (1 - p)} style={{ filter: 'drop-shadow(0 3px 10px rgba(0,0,0,0.5))' }} />
    </svg>
  );
};

const Tag: React.FC<{ text: string; p: number; color?: string; bg?: string; style?: React.CSSProperties }> = ({ text, p, color = WHITE, bg = 'rgba(10,10,10,0.78)', style }) => (
  <div style={{ position: 'absolute', left: 14, top: 12, padding: '6px 16px', borderRadius: 12, background: bg, color, fontFamily: KO, fontWeight: 800, fontSize: 44, letterSpacing: '-0.03em', opacity: p, ...style }}>{text}</div>
);

/** 사진의 한 자리(crop)를 폭 w로 잘라 둔 판. */
const Crop: React.FC<{ src: string; crop: R; w: number; zoom?: number; style?: React.CSSProperties; children?: React.ReactNode }> = ({ src, crop, w, zoom = 1, style, children }) => {
  const k = w / crop.w;
  return (
    <div style={{ position: 'absolute', width: w, height: crop.h * k, overflow: 'hidden', borderRadius: 24, backgroundColor: INK, ...style }}>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${zoom})`, transformOrigin: '50% 50%' }}>
        <Img src={staticFile(`still/${src}`)} style={{ position: 'absolute', left: -crop.x * k, top: -crop.y * k, width: PW * k, height: PH * k }} />
      </div>
      {children}
    </div>
  );
};

// ───────────────────────── 장면 ─────────────────────────

/** 사진 속 사람 · 의자를 크게 잡는 기준 — 훅과 고침 칸이 같은 자리라 「의자만 사라짐」이 그대로 보인다. */
const FOCUS = { px: 790, py: 470, sx: 540, sy: 1080 };

/** ① 훅 — 0프레임부터 의자가 등에 붙은 사람을 크게. 0.35초 버터 고리가 의자를 감싸고 0.5초 「등에 의자가 붙었다」.
 *  소리 없이 0~2초만 봐도 「사람 등에 의자가 붙어 있다」가 읽혀야 한다(12-04 개편 첫 3초 무음 관문). */
const Hook: React.FC = () => {
  const t = useT(0);
  // 시험 r1(무음 「넘김 — 움직임이 약함」): 1.0초에 의자가 붙은 자리로 한 번 확 다가간다.
  const k = 1.72 + 0.05 * interpolate(t, [0, 1], [0, 1], clamp) + 0.62 * interpolate(t, [T.push, T.push + 0.22], [0, 1], { ...clamp, easing: OUT }) + 0.08 * interpolate(t, [T.push + 0.22, T.close], [0, 1], clamp);
  const ring = toScreen(SPOT.chair, k, FOCUS.px, FOCUS.py, FOCUS.sx, FOCUS.sy);
  const pulse = interpolate(t, [T.chair, T.chair + 0.1, T.chair + 0.26], [1, 1.06, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Photo src="before.webp" k={k} {...FOCUS} />
      <TopShade solid={260} fade={720} o={0.9} />
      <Ring r={ring} p={interpolate(t, [T.ring, T.ring + 0.45], [0, 1], { ...clamp, easing: OUT })} pulse={pulse} width={12} />
      <Line t={t} at={-1} text={TXT.hook1} top={292} size={84} />
      <Line t={t} at={0.5} text={TXT.hook2} top={398} size={118} color={BUTTER} />
    </AbsoluteFill>
  );
};

/** ② 한 몸 — 어깨에 붙은 의자 등판 → 등 뒤로 매달린 의자 다리, 두 자리를 화면 가득. */
const Close: React.FC = () => {
  const t = useT(T.close);
  const first = t < T.closeB;
  const crop = first ? SPOT.top : SPOT.legs;
  const a = first ? T.close : T.closeB;
  const zoom = 1 + 0.14 * interpolate(t, [a, a + 1.8], [0, 1], clamp);
  const pin = appear(t, a - 0.05, 0.18);
  const hit = interpolate(t, [T.oneBody, T.oneBody + 0.1, T.oneBody + 0.26], [1, 1.04, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER }}>
      <Line t={t} at={T.close - 0.2} text={TXT.close1} top={290} size={84} color={INK} shadow={false} />
      <Line t={t} at={T.oneBody} text={TXT.close2} top={398} size={112} color={INK} shadow={false} />
      <div style={{ position: 'absolute', left: 75, top: 560, opacity: pin, transform: `scale(${(0.94 + 0.06 * pin) * hit})`, transformOrigin: '50% 50%' }}>
        <Crop src="before.webp" crop={crop} w={930} zoom={zoom} style={{ left: 0, top: 0, outline: t >= T.oneBody ? `8px solid ${BUTTER}` : undefined, outlineOffset: -7 }}>
          <Tag text={first ? '확대 ① 어깨' : '확대 ② 등 뒤'} p={appear(t, a + 0.1, 0.18)} style={{ fontSize: 56, left: 18, top: 16 }} />
        </Crop>
      </div>
    </AbsoluteFill>
  );
};

/** ③ 그대로 걸림 — 주소 없는 브라우저 판 안에 고치기 전 사진 그대로. */
const Page: React.FC = () => {
  const t = useT(T.page);
  const W = 900;
  const k = W / PW;
  const s = 1 + 0.12 * interpolate(t, [T.page, T.fix], [0, 1], clamp);
  const inP = appear(t, T.page - 0.15, 0.25);
  const ring = { x: SPOT.chair.x * k, y: 56 + SPOT.chair.y * k, w: SPOT.chair.w * k, h: SPOT.chair.h * k };
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Line t={t} at={T.page - 0.2} text={TXT.page1} top={290} size={84} />
      <Line t={t} at={T.pageHang} text={TXT.page2} top={398} size={112} color={BUTTER} />
      <div style={{ position: 'absolute', left: 90, top: 600 + (1 - inP) * 40, width: W, height: 56 + PH * k, borderRadius: 26, overflow: 'visible', opacity: inP, transform: `scale(${s})`, transformOrigin: '50% 30%' }}>
        <div style={{ position: 'absolute', inset: 0, borderRadius: 26, overflow: 'hidden', background: WHITE, boxShadow: '0 20px 60px rgba(0,0,0,0.5)' }}>
          <div style={{ height: 56, background: '#E6E1D8', display: 'flex', alignItems: 'center', gap: 12, paddingLeft: 22 }}>
            {['#E5675B', '#E9B949', '#62B860'].map((c) => <div key={c} style={{ width: 20, height: 20, borderRadius: 10, background: c }} />)}
          </div>
          <Img src={staticFile('still/before.webp')} style={{ width: W, height: PH * k, display: 'block' }} />
        </div>
        <Ring r={ring} p={interpolate(t, [T.pageHang + 0.1, T.pageHang + 0.55], [0, 1], { ...clamp, easing: OUT })} width={9} />
      </div>
    </AbsoluteFill>
  );
};

/** ④ 고침 — 훅과 같은 자리에서 가운데 선을 밀어 「고친 뒤」를 드러낸다. 의자만 사라지고 나머지는 그대로. */
const Fix: React.FC = () => {
  const t = useT(T.fix);
  const k = 1.72 + 0.06 * interpolate(t, [T.fix, T.check], [0, 1], clamp);
  const wx = interpolate(t, [T.wipe, T.wipe + 0.85], [0, 1080], { ...clamp, easing: OUT });
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Photo src="before.webp" k={k} {...FOCUS} />
      {wx > 0 && <Photo src="after.webp" k={k} {...FOCUS} clipX={wx} />}
      {wx > 0 && wx < 1080 && <div style={{ position: 'absolute', left: wx - 5, top: 0, width: 10, height: 1920, background: BUTTER, boxShadow: '0 0 24px rgba(0,0,0,0.5)' }} />}
      {/* 시험 r1(둘 「캡처로 짚고」가 화면에 없음): 말 「캡처로」에 셔터처럼 번쩍이고 의자를 네모로 짚는다 */}
      {(() => { const c = toScreen(SPOT.chair, k, FOCUS.px, FOCUS.py, FOCUS.sx, FOCUS.sy); const p = appear(t, T.snap + 0.05, 0.18) * interpolate(t, [T.wipe - 0.1, T.wipe + 0.2], [1, 0], clamp); return p > 0 ? (<div style={{ position: 'absolute', left: c.x - 24, top: c.y - 24, width: c.w + 48, height: c.h + 48, border: `8px dashed ${BUTTER}`, borderRadius: 18, opacity: p }}><div style={{ position: 'absolute', left: -8, top: -72, padding: '4px 16px', borderRadius: 12, background: BUTTER, color: INK, fontFamily: KO, fontWeight: 800, fontSize: 48 }}>화면 캡처</div></div>) : null; })()}
      <AbsoluteFill style={{ background: WHITE, opacity: interpolate(t, [T.snap, T.snap + 0.04, T.snap + 0.3], [0, 0.85, 0], clamp) }} />
      <TopShade solid={420} fade={820} o={1} />
      <Line t={t} at={T.fix - 0.2} text={TXT.fix1} top={292} size={84} />
      <Line t={t} at={T.sameDay} text={TXT.fix2} top={398} size={112} color={BUTTER} />
      <Tag text={wx >= 540 ? TXT.after : TXT.before} p={1} color={wx >= 540 ? INK : WHITE} bg={wx >= 540 ? BUTTER : 'rgba(10,10,10,0.78)'} style={{ left: 84, top: 1330, fontSize: 52 }} />
    </AbsoluteFill>
  );
};

/** ⑤ 볼 곳 셋 — 시험 r1(셋 「돋보기가 작아 안 보임」): 고친 사진을 크게 보인 뒤, 말 「손 · 등 · 뒤 배경」마다 그 자리를 화면 폭 가득 확대한다.
 *  「확대해서」에 세 자리를 큰 판 셋으로 모아 둔다. */
const ZOOMS: { r: R; label: string }[] = [
  { r: { x: 520, y: 500, w: 240, h: 200 }, label: '손' },
  { r: { x: 600, y: 300, w: 270, h: 225 }, label: '등' },
  { r: { x: 770, y: 290, w: 260, h: 216 }, label: '뒤 배경' },
];
const Check: React.FC = () => {
  const t = useT(T.check);
  const ats = [T.hand, T.back, T.bg];
  const cur = t >= T.zoom ? -1 : t >= T.bg ? 2 : t >= T.back ? 1 : t >= T.hand ? 0 : -2;
  const W = 930;
  const k = W / PW;
  const s = 1 + 0.12 * interpolate(t, [T.check, T.hand], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER }}>
      <Line t={t} at={T.check - 0.2} text={TXT.check1} top={300} size={70} cx={540} color={INK} shadow={false} />
      {cur === -2 && (
        <div style={{ position: 'absolute', left: 75, top: 520, width: W, height: PH * k, borderRadius: 24, overflow: 'hidden', opacity: appear(t, T.check - 0.2, 0.2), transform: `scale(${s})` }}>
          <Img src={staticFile('still/after.webp')} style={{ width: W, height: PH * k }} />
        </div>
      )}
      {cur >= 0 && (() => {
        const z = ZOOMS[cur];
        const p = appear(t, ats[cur], 0.16);
        const zoom = 1 + 0.12 * interpolate(t, [ats[cur], ats[cur] + 1.0], [0, 1], clamp);
        return (
          <div style={{ position: 'absolute', left: 75, top: 500, opacity: p, transform: `scale(${0.92 + 0.08 * p})`, transformOrigin: '50% 50%' }}>
            <Crop src="after.webp" crop={z.r} w={930} zoom={zoom} style={{ left: 0, top: 0, outline: `8px solid ${BUTTER}`, outlineOffset: -7 }}>
              <Tag text={`${cur + 1}. ${z.label}`} p={1} color={INK} bg={BUTTER} style={{ fontSize: 64, left: 22, top: 20 }} />
            </Crop>
          </div>
        );
      })()}
      {cur === -1 &&
        ZOOMS.map((z, i) => {
          const p = appear(t, T.zoom + i * 0.08, 0.18);
          const w = 260;
          return (
            <div key={i} style={{ position: 'absolute', left: 90 + i * (w + 30), top: 560 + (1 - p) * 20, opacity: p }}>
              <Crop src="after.webp" crop={z.r} w={w} style={{ left: 0, top: 0, outline: `6px solid ${BUTTER}`, outlineOffset: -5 }} />
              <div style={{ position: 'absolute', left: 0, top: z.r.h * (w / z.r.w) + 20, width: w, textAlign: 'center', fontFamily: KO, fontWeight: 800, fontSize: 60, color: INK, letterSpacing: '-0.04em' }}>{z.label}</div>
            </div>
          );
        })}
    </AbsoluteFill>
  );
};
/** ⑥ 자료 안내 — 전후 두 판을 다시 크게 · 점검 세 줄 · 「댓글에 「의자」 / PDF로 드려요」(게시글판 「게시글 주소에서 / PDF로 받으세요」). */
const PAIR: R = { x: 600, y: 230, w: 400, h: 470 };
const ROWS: [string, string][] = [
  ['손', '손가락 수 · 쥔 물건'],
  ['등', '몸에 붙은 물건'],
  ['뒤 배경', '사람 · 글자 · 기둥'],
];
const Cta: React.FC<{ ending: Ending_ }> = ({ ending }) => {
  const t = useT(T.cta);
  const post = ending === 'post';
  const zoom = 1 + 0.16 * interpolate(t, [T.cta, T.cta + 4], [0, 1], clamp);
  const hit = interpolate(t, [T.word, T.word + 0.1, T.word + 0.26], [1, 1.04, 1], clamp);
  const drift = 1 + 0.035 * interpolate(t, [T.cta, T.cta + 4], [0, 1], clamp); // 올리기 전 검사 「거의 멈춘 시간 15%」 — 자료 안내 칸 전체를 천천히 다가가게
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER, transform: `scale(${drift})`, transformOrigin: '50% 45%' }}>
      <Line t={t} at={T.cta - 0.2} text={TXT.cta1} top={286} size={80} color={INK} shadow={false} />
      <div style={{ position: 'absolute', left: 66, top: 396, opacity: appear(t, T.cta - 0.2, 0.2) }}>
        <Crop src="before.webp" crop={PAIR} w={405} zoom={zoom} style={{ left: 0, top: 0, transform: `scale(${hit})` }}>
          <Tag text={TXT.before} p={1} />
        </Crop>
      </div>
      <svg width={70} height={90} viewBox="0 0 70 90" style={{ position: 'absolute', left: 476, top: 396 + 238 - 45, opacity: appear(t, T.cta - 0.1, 0.2) }}>
        <path d="M14 12 L52 45 L14 78" fill="none" stroke={INK} strokeWidth={14} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div style={{ position: 'absolute', left: 515, top: 396, opacity: appear(t, T.cta - 0.05, 0.2), transform: `scale(${hit})` }}>
        <Crop src="after.webp" crop={PAIR} w={405} zoom={zoom} style={{ left: 0, top: 0, outline: `7px solid ${BUTTER}`, outlineOffset: -6 }}>
          <Tag text={TXT.after} p={1} color={INK} bg={BUTTER} />
        </Crop>
      </div>
      {ROWS.map((r, i) => {
        const at = T.cta + 0.35 + i * 0.16;
        const p = appear(t, at, 0.2);
        const y = 950 + i * 88;
        return (
          <div key={i} style={{ position: 'absolute', left: 70, top: y + (1 - p) * 16, width: 850, height: 80, opacity: p, borderRadius: 20, background: WHITE, boxShadow: '0 8px 24px rgba(60,40,0,0.14)', display: 'flex', alignItems: 'center', fontFamily: KO, letterSpacing: '-0.04em' }}>
            <span style={{ flex: '0 0 250px', paddingLeft: 30, fontSize: 48, fontWeight: 800, color: INK }}>{r[0]}</span>
            <span style={{ fontSize: 46, fontWeight: 700, color: 'rgba(10,10,10,0.7)' }}>{r[1]}</span>
          </div>
        );
      })}
      <Line t={t} at={post ? TG.word : T.word} text={post ? TXT.pg1 : TXT.dm1} top={1232} size={84} color={INK} shadow={false} cx={495} />
      <Line t={t} at={post ? TG.pdf : T.pdf} text={post ? TXT.pg2 : TXT.dm2} top={1334} size={72} color={INK} shadow={false} cx={495} />
    </AbsoluteFill>
  );
};

// ───────────────────────── 본편 ─────────────────────────

export const Film: React.FC<{ bgm?: boolean; voice?: boolean; ending?: Ending_ }> = ({ bgm = true, voice = true, ending = 'dm' }) => {
  const len = ending === 'post' ? LEN_POST : LEN;
  const end = len - ENDING_SECONDS;
  const vo = VO.map((v) => (v.id === 'P2' && ending === 'post' ? { ...v, id: 'P2G' } : v));
  const sfx = [...SFX, ...SFX_END[ending]];
  const seq = (a: number, b: number, name: string, el: React.ReactNode) => (
    <Sequence from={F(a)} durationInFrames={F(b) - F(a)} name={name}>{el}</Sequence>
  );
  const bgmVol = (f: number) => {
    const s = f / FPS;
    const fadeIn = interpolate(s, [0, 0.4], [0.4, 1], clamp);
    const tail = interpolate(s, [end - 0.3, end + 0.6], [1, 0.45], clamp) * interpolate(s, [len - BGM.fadeOut, len], [1, 0], clamp);
    return MASTER * BGM.vol * fadeIn * tail;
  };
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {seq(0, T.close, '훅 · 등에 의자', <Hook />)}
      {seq(T.close, T.page, '한 몸으로', <Close />)}
      {seq(T.page, T.fix, '그대로 걸림', <Page />)}
      {seq(T.fix, T.check, '고침 · 같은 날', <Fix />)}
      {seq(T.check, T.cta, '볼 곳 셋', <Check />)}
      <Sequence from={F(end)} durationInFrames={F(len) - F(end)} name="고정 엔딩">
        <Ending channel="yuhobuilds" voice={voice} />
      </Sequence>
      <Sequence from={F(T.cta)} durationInFrames={F(end) - F(T.cta) + 6} name="자료 안내">
        <Cta ending={ending} />
      </Sequence>

      {bgm && (
        <Sequence from={0} name="배경음">
          <Audio src={staticFile(BGM.file)} trimBefore={F(BGM.skip)} volume={(f: number) => bgmVol(f)} />
        </Sequence>
      )}
      {voice &&
        vo.map((v) => (
          <Sequence key={v.id} from={F(v.at)} name={`말 ${v.id}`}>
            <Audio src={staticFile(`vo/${v.id}.wav`)} volume={MASTER} />
          </Sequence>
        ))}
      {sfx.map((s, i) => (
        <Sequence key={`sfx-${i}`} from={F(s.at)} name={`효과음 ${s.file}`}>
          <Audio src={staticFile(`sfx/${s.file}.wav`)} volume={MASTER * s.v} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

export const Scene: React.FC = () => <Film />;
