// 「홈페이지 파일 130개 중 72개는 어느 페이지도 안 썼다」 본편(장부 Y115, 12-18 15시 회차 · 축 ② 실제 경험).
// 격자의 130칸은 12-07 실제 기록의 파일 130개 그대로다(files.ts — 크기 · 안 쓰던 것 여부). 회색 칸 72개도 기록 그대로다.
// 화면 결: 먹색 · 종이색 칸을 번갈아 두고 큰 흰 · 검정 글자(SUIT) + 버터 한 색. 안전 영역 x 65~920 · y 269~1428. 끝 2.2초는 고정 엔딩(tools/편틀).
import React from 'react';
import { Audio } from '@remotion/media';
import { Html5Audio } from 'remotion';
import { AbsoluteFill, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { Ending, ENDING_SECONDS } from '../lib/Ending';
import { KO } from '../lib/fonts';
import { clamp, OUT } from '../lib/motion';
import { FILES } from './files';
import { BGM, LEN, LEN_POST, SFX, SFX_END, T, TG, TXT, VO } from './timeline';

export type Ending_ = 'dm' | 'post';

export const FPS = 30;
export const F = (s: number) => Math.round(s * FPS);
export const TOTAL = F(LEN);
export const TOTAL_POST = F(LEN_POST);
export const SCENE_LEN = T.ask; // 핵심 장면(장면 심사) — 0초 130칸 격자부터 「무거워졌다」까지

const INK = '#0A0A0A';
const BUTTER = '#F5C445';
const PAPER = '#F2ECE1';
const WHITE = '#FFFFFF';
const GREY = '#4A4744';
const LEFT = 84;
const MASTER = 0.8;
const MAXW = 850;

const appear = (t: number, a: number, len = 0.22) => interpolate(t, [a, a + len], [0, 1], { ...clamp, easing: OUT });
const useT = (start: number) => useCurrentFrame() / FPS + start;

/** 글 폭 어림(em) — 한글 0.93 · 숫자 · 영문 0.6 · 빈칸 0.28. 안전 폭을 넘으면 글자를 줄인다. */
const estEm = (s: string) => [...s].reduce((a, c) => a + (/[가-힣]/.test(c) ? 0.93 : c === ' ' ? 0.28 : /[0-9A-Za-z]/.test(c) ? 0.6 : 0.42), 0);
const fit = (text: React.ReactNode, size: number, maxW = MAXW) => (typeof text === 'string' ? Math.min(size, Math.floor(maxW / estEm(text))) : size);

// ───────────────────────── 부품 ─────────────────────────

const Line: React.FC<{ t: number; at: number; text: React.ReactNode; top: number; size?: number; color?: string; out?: number; cx?: number; left?: number; shadow?: boolean; bg?: string }> = ({ t, at, text, top, size = 96, color = WHITE, out, cx, left = LEFT, shadow = true, bg }) => {
  const a = interpolate(t, [at, at + 0.12], [0, 1], clamp) * (out ? interpolate(t, [out - 0.06, out], [1, 0], clamp) : 1);
  if (a <= 0) return null;
  const pop = interpolate(t, [at, at + 0.1, at + 0.24], [0.88, 1.04, 1], clamp);
  const fs = fit(text, size, bg ? MAXW - 40 : MAXW);
  return (
    <div
      style={{
        position: 'absolute',
        top,
        ...(cx !== undefined ? { left: cx, transform: `translateX(-50%) scale(${pop})`, transformOrigin: '50% 60%' } : { left, transform: `scale(${pop})`, transformOrigin: '0% 60%' }),
        fontFamily: KO,
        fontSize: fs,
        fontWeight: 800,
        letterSpacing: '-0.045em',
        lineHeight: 1.12,
        whiteSpace: 'nowrap',
        color,
        opacity: a,
        textShadow: shadow ? '0 4px 18px rgba(10,10,10,0.55)' : undefined,
        ...(bg ? { background: bg, padding: '4px 20px 8px', borderRadius: 18 } : {}),
      }}
    >
      {text}
    </div>
  );
};

/** 파일 한 칸 — 영상 표시(▶)와 크기. g(0~1)만큼 회색으로 빠진다. hi면 버터 테두리. */
const Tile: React.FC<{ x: number; y: number; w: number; h: number; g?: number; hi?: number; mb?: number; showMb?: boolean; o?: number; k?: 'v' | 'i' | 'm'; col?: string }> = ({ x, y, w, h, g = 0, hi = 0, mb, showMb = false, o = 1, k = 'v', col }) => {
  const bg = col ?? (g > 0.5 ? GREY : WHITE);
  const fade = col ? 1 : 1 - 0.55 * g;
  const tri = Math.min(w, h) * 0.5;
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, borderRadius: Math.min(w, h) * 0.18, background: bg, opacity: o * fade, outline: hi > 0 ? `${Math.max(3, w * 0.06)}px solid rgba(245,196,69,${hi})` : g > 0.5 ? '2px dashed rgba(255,255,255,0.35)' : undefined, outlineOffset: -2, transform: `scale(${1 - 0.12 * g})`, boxShadow: g > 0.5 ? undefined : '0 3px 10px rgba(0,0,0,0.25)' }}>
      {k === 'v' ? (
        <svg width={tri} height={tri} viewBox="0 0 10 10" style={{ position: 'absolute', left: w / 2 - tri / 2, top: showMb ? h * 0.18 : h / 2 - tri / 2 }}>
          <path d="M2 1 L9 5 L2 9 Z" fill={g > 0.5 ? 'rgba(255,255,255,0.55)' : INK} />
        </svg>
      ) : (
        <div style={{ position: 'absolute', left: w * 0.28, top: h * 0.3, width: w * 0.44, height: h * 0.4, borderRadius: 4, border: `3px solid ${g > 0.5 ? 'rgba(255,255,255,0.55)' : INK}` }} />
      )}
      {showMb && mb !== undefined && (
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: h * 0.08, textAlign: 'center', fontFamily: KO, fontWeight: 800, fontSize: h * 0.22, color: g > 0.5 ? 'rgba(255,255,255,0.7)' : INK, letterSpacing: '-0.03em' }}>{mb}MB</div>
      )}
    </div>
  );
};

/** 130칸 격자(10열 × 13행). 안 쓰던 칸(o:1)이 차례로 회색이 된다. */
const COLS = 10;
const GX = 75, GY = 540, PX = 84, PY = 68, TW = 74, TH = 60;
const ORPHAN_ORDER = (() => {
  const idx: number[] = [];
  FILES.forEach((f, i) => f.o && idx.push(i));
  return idx;
})();
const greyAt = (i: number, start: number, span: number) => {
  const r = ORPHAN_ORDER.indexOf(i);
  return r < 0 ? Infinity : start + (span * r) / ORPHAN_ORDER.length;
};

const Grid: React.FC<{ t: number; greyStart: number; greySpan: number; scan?: number; showMb?: boolean }> = ({ t, greyStart, greySpan, scan, showMb = false }) => (
  <>
    {FILES.map((f, i) => {
      const c = i % COLS, r = Math.floor(i / COLS);
      const at = greyAt(i, greyStart, greySpan);
      const g = at === Infinity ? 0 : interpolate(t, [at, at + 0.18], [0, 1], clamp);
      const y = GY + r * PY;
      const hi = scan !== undefined ? interpolate(Math.abs(scan - (y + TH / 2)), [0, 70], [1, 0], clamp) : 0;
      return <Tile key={i} x={GX + c * PX} y={y} w={TW} h={TH} g={g} hi={hi} mb={f.mb} showMb={showMb} k={f.k} />;
    })}
  </>
);

/** 큰 도장 — 「218MB」. */
const Stamp: React.FC<{ t: number; at: number; text: string; x: number; y: number; size?: number; rot?: number; bg?: string; color?: string }> = ({ t, at, text, x, y, size = 150, rot = -6, bg = BUTTER, color = INK }) => {
  const p = appear(t, at, 0.18);
  if (p <= 0) return null;
  const s = interpolate(t, [at, at + 0.1, at + 0.26], [1.5, 0.94, 1], clamp);
  return (
    <div style={{ position: 'absolute', left: x, top: y, transform: `translate(-50%, -50%) rotate(${rot}deg) scale(${s})`, opacity: p, padding: '10px 40px 18px', borderRadius: 30, background: bg, color, fontFamily: KO, fontWeight: 900, fontSize: size, letterSpacing: '-0.05em', whiteSpace: 'nowrap', boxShadow: '0 18px 50px rgba(0,0,0,0.45)' }}>{text}</div>
  );
};

// ───────────────────────── 장면 ─────────────────────────

/** ① 훅 — 0프레임부터 130칸 격자, 0.25초부터 72칸이 회색으로 빠지고 1.6초 「218MB」 도장.
 *  소리 없이 0~2초만 봐도 「파일 대부분이 회색이 됐다 · 218MB」가 읽혀야 한다(12-04 개편 첫 3초 무음 관문). */
const Hook: React.FC = () => {
  const t = useT(0);
  const k = 1 + 0.03 * interpolate(t, [0, T.push], [0, 1], clamp) + 0.1 * interpolate(t, [T.push, T.push + 0.25], [0, 1], { ...clamp, easing: OUT }) + 0.04 * interpolate(t, [T.push + 0.25, T.heavy], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <AbsoluteFill style={{ transform: `scale(${k})`, transformOrigin: '50% 30%' }}>
        <Grid t={t} greyStart={T.grey} greySpan={1.2} />
      </AbsoluteFill>
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(10,10,10,0.95) 0, rgba(10,10,10,0.9) 500px, rgba(10,10,10,0) 600px)' }} />
      <Line t={t} at={-1} text={TXT.hook1} top={292} size={84} />
      <Line t={t} at={T.line2} text={TXT.hook2} top={398} size={116} color={BUTTER} />
      <Stamp t={t} at={T.stamp} text="218MB" x={540} y={1060} size={170} />
    </AbsoluteFill>
  );
};

/** ② 무거워짐 — 주소 없는 브라우저 판 안에 영상 칸이 쌓이고, 아래 무게 줄이 홈페이지 전체 1,609MB까지 찬다. */
const Heavy: React.FC = () => {
  const t = useT(T.heavy);
  const W = 860, H = 760, X = 110, Y = 560;
  const n = Math.round(interpolate(t, [T.heavy + 0.1, T.heavyHit], [12, 130], clamp));
  const hit = interpolate(t, [T.heavyHit, T.heavyHit + 0.1, T.heavyHit + 0.28], [1, 1.06, 1], clamp);
  const sag = interpolate(t, [T.heavyHit, T.heavyHit + 0.3], [0, 14], { ...clamp, easing: OUT });
  const drift = 1 + 0.05 * interpolate(t, [T.heavy, T.ask], [0, 1], clamp);
  const cols = 10, pw = 78, ph = 44;
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER }}>
      <Line t={t} at={T.heavy - 0.15} text={TXT.heavy1} top={290} size={84} color={INK} shadow={false} />
      <Line t={t} at={T.video} text={TXT.heavy2} top={398} size={104} color={INK} shadow={false} />
      <div style={{ position: 'absolute', left: X - 25, top: Y + sag, width: W, height: H, transform: `scale(${drift})`, transformOrigin: '50% 30%', opacity: appear(t, T.heavy - 0.15, 0.2) }}>
        <div style={{ position: 'absolute', inset: 0, borderRadius: 26, overflow: 'hidden', background: WHITE, boxShadow: '0 20px 60px rgba(60,40,0,0.25)' }}>
          <div style={{ height: 56, background: '#E6E1D8', display: 'flex', alignItems: 'center', gap: 12, paddingLeft: 22 }}>
            {['#E5675B', '#E9B949', '#62B860'].map((c) => <div key={c} style={{ width: 20, height: 20, borderRadius: 10, background: c }} />)}
          </div>
          {/* 칸이 위에서 떨어져 아래부터 차곡차곡 쌓인다(창 안에서만 보인다) */}
          <div style={{ position: 'absolute', left: 0, top: 56, width: W, height: H - 56, overflow: 'hidden' }}>
            {Array.from({ length: n }).map((_, i) => {
              const c = i % cols, r = Math.floor(i / cols);
              const born = T.heavy + 0.1 + ((T.heavyHit - T.heavy - 0.1) * i) / 130;
              const drop = interpolate(t, [born, born + 0.2], [-160, 0], { ...clamp, easing: OUT });
              return <Tile key={i} x={22 + c * (pw + 4)} y={H - 56 - 16 - ph - r * (ph + 4) + drop} w={pw} h={ph} k={FILES[i].k} />;
            })}
          </div>
        </div>
      </div>
      <div style={{ position: 'absolute', left: 85, top: 1350, width: 774, transform: `scale(${hit})`, transformOrigin: '0% 50%', opacity: appear(t, T.heavy, 0.2) }}>
        <div style={{ fontFamily: KO, fontWeight: 800, fontSize: 64, color: INK, letterSpacing: '-0.04em', display: 'flex', justifyContent: 'space-between' }}>
          <span>{TXT.heavyMeter}</span>
          <span style={{ color: t >= T.heavyHit ? '#C0392B' : INK }}>{n}개</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

/** ③ 한 줄 — 흰 요청 카드에 한 줄이 쳐지고, 「쓰는」 무렵 버터 줄이 격자를 위에서 아래로 훑는다. */
const Ask: React.FC = () => {
  const t = useT(T.ask);
  const req = TXT.askReq;
  const shown = Math.round(interpolate(t, [T.type, T.type + 1.3], [0, req.length], clamp));
  const scanY = interpolate(t, [T.scan, T.count - 0.1], [GY - 40, GY + 13 * PY + 40], clamp);
  const drift = 1 + 0.04 * interpolate(t, [T.ask, T.count], [0, 1], clamp);
  const counted = Math.round(interpolate(t, [T.scan, T.count - 0.1], [0, 130], clamp));
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <AbsoluteFill style={{ transform: `scale(${drift})`, transformOrigin: '50% 70%', opacity: appear(t, T.ask, 0.25) * interpolate(t, [T.scan - 0.72, T.scan], [0.35, 1], clamp) }}>
        <Grid t={t} greyStart={99} greySpan={1} scan={t >= T.scan ? scanY : undefined} />
      </AbsoluteFill>
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(10,10,10,0.96) 0, rgba(10,10,10,0.9) 520px, rgba(10,10,10,0) 640px)' }} />
      <Line t={t} at={T.ask - 0.15} text={TXT.ask1} top={290} size={76} />
      <div style={{ position: 'absolute', left: 75, top: 400, width: 860, minHeight: 150, padding: '26px 34px', boxSizing: 'border-box', borderRadius: 28, background: WHITE, fontFamily: KO, fontWeight: 800, fontSize: 64, lineHeight: 1.22, letterSpacing: '-0.04em', color: INK, opacity: appear(t, T.ask, 0.2), transform: `scale(${0.95 + 0.05 * appear(t, T.ask, 0.2)})`, boxShadow: '0 16px 50px rgba(0,0,0,0.5)' }}>
        {req.slice(0, Math.min(shown, 12))}
        {shown > 12 && <br />}
        {shown > 12 && req.slice(12, shown)}
        <span style={{ opacity: Math.floor(t * 3) % 2 === 0 && shown < req.length ? 1 : 0 }}>|</span>
        {t >= T.scan && <div style={{ position: 'absolute', right: 20, bottom: -92, fontSize: 52, color: BUTTER, background: INK, padding: '6px 22px 10px', borderRadius: 16, boxShadow: '0 8px 24px rgba(0,0,0,0.6)', opacity: appear(t, T.scan, 0.15) }}>세는 중 {counted} / 130</div>}
      </div>
    </AbsoluteFill>
  );
};

/** ④ 센 결과 — 섞인 칸이 「쓰는 58」 버터 묶음과 「안 쓰는 72」 회색 묶음으로 갈라지고, 「이백십팔」에 「218MB」 도장. */
const Count: React.FC = () => {
  const t = useT(T.count);
  const go = interpolate(t, [T.count + 0.05, T.used], [0, 1], { ...clamp, easing: OUT });
  const pw = 84, ph = 40, gx = 75;
  const usedTop = 640, orphTop = 1000;
  let ui = 0, oi = 0;
  const drift = 1 + 0.04 * interpolate(t, [T.count, T.keep], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER }}>
      <Line t={t} at={T.used} text={TXT.used} top={290} size={92} color={INK} shadow={false} />
      <Line t={t} at={T.orphan} text={TXT.orphan} top={398} size={104} color={INK} shadow={false} bg={BUTTER} />
      <AbsoluteFill style={{ transform: `scale(${drift})`, transformOrigin: '50% 55%' }}>
        {FILES.map((f, i) => {
          const c0 = i % COLS, r0 = Math.floor(i / COLS);
          const x0 = GX + c0 * PX, y0 = GY + r0 * PY;
          let x1: number, y1: number;
          if (f.o) { x1 = gx + (oi % 10) * pw; y1 = orphTop + Math.floor(oi / 10) * (ph + 6); oi++; } else { x1 = gx + (ui % 10) * pw; y1 = usedTop + Math.floor(ui / 10) * (ph + 6); ui++; }
          const x = x0 + (x1 - x0) * go, y = y0 + (y1 - y0) * go;
          const g = f.o ? interpolate(t, [T.orphan - 0.1 + oi * 0.004, T.orphan + 0.2 + oi * 0.004], [0, 1], clamp) : 0;
          const hi = f.o ? 0 : appear(t, T.used, 0.2);
          return <Tile key={i} x={x} y={y} w={TW + (pw - 10 - TW) * go} h={TH + (ph - TH) * go} g={g} hi={hi} k={f.k} />;
        })}
        <div style={{ position: 'absolute', left: 75, top: usedTop - 66, fontFamily: KO, fontWeight: 800, fontSize: 52, color: INK, opacity: appear(t, T.used, 0.2) }}>쓰는 58개 · 258MB</div>
        <div style={{ position: 'absolute', left: 75, top: orphTop - 66, fontFamily: KO, fontWeight: 800, fontSize: 52, color: INK, opacity: appear(t, T.orphan, 0.2) }}>어느 페이지도 안 씀 72개</div>
      </AbsoluteFill>
      <Stamp t={t} at={T.mb} text="218MB" x={560} y={1190} size={180} rot={-5} />
    </AbsoluteFill>
  );
};

/** ⑤ 보관 — 왼쪽 휴지통에 「지우지」 X, 회색 72칸이 오른쪽 보관 상자로 날아 들어간다. */
const Keep: React.FC = () => {
  const t = useT(T.keep);
  const box = { cx: 700, y: 1010, w: 420, h: 260 };
  const xOn = appear(t, T.noDel, 0.18);
  const boxed = appear(t, T.boxed, 0.2);
  const drift = 1 + 0.04 * interpolate(t, [T.keep, T.rule], [0, 1], clamp);
  const flown = Math.round(interpolate(t, [T.fly, T.fly + 1.0], [0, 72], clamp));
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Line t={t} at={T.keep - 0.15} text={TXT.keep1} top={290} size={92} />
      <Line t={t} at={T.fly} text={TXT.keep2} top={398} size={100} color={BUTTER} />
      <AbsoluteFill style={{ transform: `scale(${drift})`, transformOrigin: '50% 60%' }}>
        {/* 휴지통 + X — 「지우지 않고」 */}
        <div style={{ position: 'absolute', left: 120, top: 980, transform: `scale(${0.9 + 0.1 * appear(t, T.keep, 0.2)})`, opacity: appear(t, T.keep - 0.1, 0.2) * (1 - 0.5 * appear(t, T.fly, 0.3)) }}>
          <svg width={240} height={272} viewBox="0 0 100 113">
            <rect x="14" y="20" width="72" height="10" rx="3" fill={WHITE} />
            <rect x="38" y="10" width="24" height="10" rx="3" fill={WHITE} />
            <path d="M20 34 L80 34 L74 108 L26 108 Z" fill={WHITE} />
            {[38, 50, 62].map((x) => <rect key={x} x={x - 2.5} y="44" width="5" height="54" rx="2" fill={INK} />)}
          </svg>
          {xOn > 0 && (
            <svg width={280} height={280} viewBox="0 0 100 100" style={{ position: 'absolute', left: -20, top: -4, opacity: xOn, transform: `scale(${interpolate(t, [T.noDel, T.noDel + 0.1, T.noDel + 0.24], [1.4, 0.95, 1], clamp)})` }}>
              <path d="M16 16 L84 84 M84 16 L16 84" stroke="#E5675B" strokeWidth="12" strokeLinecap="round" />
            </svg>
          )}
          <div style={{ position: 'absolute', left: 0, top: 300, width: 240, textAlign: 'center', fontFamily: KO, fontWeight: 800, fontSize: 52, color: '#E5675B', opacity: xOn }}>지우기</div>
        </div>
        {/* 보관 상자 */}
        <div style={{ position: 'absolute', left: box.cx - box.w / 2, top: box.y, width: box.w, height: box.h, opacity: appear(t, T.keep + 0.1, 0.25), transform: `scale(${interpolate(t, [T.boxed, T.boxed + 0.1, T.boxed + 0.26], [1, 1.05, 1], clamp)})` }}>
          {/* 상자 안에 쌓인 칸(들어간 만큼) */}
          {Array.from({ length: Math.min(flown, 24) }).map((_, j) => (
            <Tile key={j} x={40 + (j % 6) * 58} y={-8 - Math.floor(j / 6) * 26} w={52} h={38} col="#8F8A84" />
          ))}
          <svg width={box.w} height={box.h} viewBox="0 0 130 80" style={{ position: 'absolute', left: 0, top: 0 }}>
            <path d="M6 22 L124 22 L118 78 L12 78 Z" fill="#C9A15A" />
            <path d="M0 10 L130 10 L126 24 L4 24 Z" fill="#E2BC72" />
            <rect x="45" y="36" width="40" height="8" rx="3" fill="rgba(10,10,10,0.35)" />
          </svg>
          <div style={{ position: 'absolute', left: -60, right: -60, top: box.h + 24, textAlign: 'center', fontFamily: KO, fontWeight: 800, fontSize: 58, color: WHITE, letterSpacing: '-0.04em', opacity: appear(t, T.fly + 0.3, 0.2) }}>
            보관 {flown}개{boxed > 0 ? ' · 218MB' : ''}
          </div>
        </div>
        {/* 회색 72칸이 위에서 상자로 */}
        {ORPHAN_ORDER.map((_, j) => {
          const a = T.fly + (j / 72) * 0.9;
          const p = interpolate(t, [a, a + 0.36], [0, 1], { ...clamp, easing: OUT });
          if (p <= 0 || p >= 1) return null;
          const sx = 100 + (j % 10) * 82, sy = 590 + Math.floor(j / 10) * 44;
          const ex = box.cx - 30 + ((j % 5) - 2) * 30, ey = box.y + 20;
          return <Tile key={j} x={sx + (ex - sx) * p} y={sy + (ey - sy) * p} w={70 - 18 * p} h={46 - 10 * p} col="#9A958E" />;
        })}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** ⑥ 한 줄 규칙(가장 센 말) — 「지우기 전에 / 쓰는 곳이 있나 / 부터 세기」를 크게, 아래 세 칸이 「쓰는 곳 3 · 1 · 0」을 달고 0인 칸만 보관으로. */
const Rule: React.FC = () => {
  const t = useT(T.rule);
  const drift = 1 + 0.055 * interpolate(t, [T.rule, T.cta], [0, 1], clamp);
  const cards = [
    { n: 3, at: T.rule + 0.02 },
    { n: 1, at: T.rule + 0.53 },
    { n: 0, at: T.rule + 1.03 },
  ];
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER, transform: `scale(${drift})`, transformOrigin: '50% 45%' }}>
      <Line t={t} at={T.rule - 0.15} text={TXT.rule1} top={290} size={92} color={INK} shadow={false} />
      <Line t={t} at={T.rule2} text={TXT.rule2} top={410} size={130} color={INK} shadow={false} bg={BUTTER} />
      <Line t={t} at={T.rule3} text={TXT.rule3} top={580} size={130} color={INK} shadow={false} />
      <div style={{ position: 'absolute', left: 90, top: 760, fontFamily: KO, fontWeight: 800, fontSize: 46, color: 'rgba(10,10,10,0.7)', letterSpacing: '-0.04em', opacity: appear(t, T.rule2, 0.2) }}>파일마다 이 파일을 쓰는 페이지 수</div>
      {cards.map((c, i) => {
        const p = appear(t, c.at, 0.2);
        const zero = c.n === 0;
        const z = zero ? appear(t, T.zero, 0.2) : 0;
        const x = 80 + i * 275;
        return (
          <div key={i} style={{ position: 'absolute', left: x, top: 850 + (1 - p) * 30 + z * 40, width: 260, opacity: p }}>
            <Tile x={20} y={0} w={220} h={170} g={zero ? z : 0} hi={zero ? 0 : 0.0} k="v" />
            <div style={{ position: 'absolute', left: 0, top: 200, width: 260, textAlign: 'center', fontFamily: KO, fontWeight: 800, fontSize: 52, letterSpacing: '-0.04em', color: zero ? '#C0392B' : INK }}>페이지 {c.n}곳</div>
            {zero && z > 0 && (
              <div style={{ position: 'absolute', left: 30, top: 280, width: 200, padding: '6px 0 10px', borderRadius: 16, background: INK, color: BUTTER, textAlign: 'center', fontFamily: KO, fontWeight: 800, fontSize: 48, opacity: z, transform: `scale(${interpolate(t, [T.zero, T.zero + 0.1, T.zero + 0.26], [1.3, 0.95, 1], clamp)})` }}>→ 보관</div>
            )}
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

/** ⑦ 자료 안내 — 「72개 · 218MB」를 제목 크기로 다시 두고, 요청 한 줄 카드 · 점검 세 줄 · 「댓글에 「파일」 / PDF로 드려요」(게시글판 「게시글 주소에서 / PDF로 받으세요」). */
const ROWS = ['쓰는 곳부터 세기', '0곳인 것만 먼저 보관', '옮긴 뒤 페이지 다시 열어 보기'];
const Cta: React.FC<{ ending: Ending_ }> = ({ ending }) => {
  const t = useT(T.cta);
  const post = ending === 'post';
  const drift = 1 + 0.04 * interpolate(t, [T.cta, T.cta + 4.2], [0, 1], clamp);
  const hit = interpolate(t, [post ? TG.word : T.word, (post ? TG.word : T.word) + 0.1, (post ? TG.word : T.word) + 0.26], [1, 1.04, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: INK, transform: `scale(${drift})`, transformOrigin: '50% 45%' }}>
      <div style={{ transform: `scale(${interpolate(t, [post ? TG.pdf : T.pdf, (post ? TG.pdf : T.pdf) + 0.1, (post ? TG.pdf : T.pdf) + 0.28], [1, 1.08, 1], clamp)})`, transformOrigin: '20% 330px', position: 'absolute', inset: 0 }}>
        <Line t={t} at={T.cta - 0.15} text={TXT.cta1} top={280} size={124} color={BUTTER} />
      </div>
      <Line t={t} at={T.cta + 0.1} text={TXT.cta2} top={440} size={64} />
      <div style={{ position: 'absolute', left: 75, top: 560, width: 860, padding: '22px 30px', boxSizing: 'border-box', borderRadius: 24, background: WHITE, fontFamily: KO, fontWeight: 800, fontSize: 46, lineHeight: 1.3, letterSpacing: '-0.04em', color: INK, opacity: appear(t, T.cta + 0.2, 0.2), transform: `scale(${hit})`, transformOrigin: '50% 50%' }}>
        이 파일들을 쓰는 페이지가 몇 곳인지 세어 줘.
        <br />
        0곳인 것만 먼저 따로 보관해 줘.
      </div>
      {ROWS.map((r, i) => {
        const at = T.cta + 0.45 + i * 0.16;
        const p = appear(t, at, 0.2);
        return (
          <div key={i} style={{ position: 'absolute', left: 75, top: 800 + i * 96 + (1 - p) * 16, width: 860, height: 82, opacity: p, borderRadius: 20, background: 'rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', fontFamily: KO, letterSpacing: '-0.04em' }}>
            <span style={{ flex: '0 0 90px', textAlign: 'center', fontSize: 50, fontWeight: 900, color: BUTTER }}>{i + 1}</span>
            <span style={{ fontSize: 48, fontWeight: 800, color: WHITE }}>{r}</span>
          </div>
        );
      })}
      <Line t={t} at={post ? TG.word : T.word} text={post ? TXT.pg1 : TXT.dm1} top={1120} size={104} color={BUTTER} cx={495} />
      <Line t={t} at={post ? TG.pdf : T.pdf} text={post ? TXT.pg2 : TXT.dm2} top={1250} size={80} cx={495} />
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
      {seq(0, T.heavy, '훅 · 130칸 중 72칸 회색', <Hook />)}
      {seq(T.heavy, T.ask, '무거워짐', <Heavy />)}
      {seq(T.ask, T.count, '한 줄 · 세기', <Ask />)}
      {seq(T.count, T.keep, '58 · 72 · 218MB', <Count />)}
      {seq(T.keep, T.rule, '지우지 않고 보관', <Keep />)}
      {seq(T.rule, T.cta, '쓰는 곳부터 세기', <Rule />)}
      <Sequence from={F(end)} durationInFrames={F(len) - F(end)} name="고정 엔딩">
        <Ending channel="yuhobuilds" voice={voice} />
      </Sequence>
      <Sequence from={F(T.cta)} durationInFrames={F(end) - F(T.cta) + 6} name="자료 안내">
        <Cta ending={ending} />
      </Sequence>

      {bgm && (
        <Sequence from={0} name="배경음">
          <Html5Audio src={staticFile(BGM.file)} trimBefore={F(BGM.skip)} volume={(f: number) => bgmVol(f)} />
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
