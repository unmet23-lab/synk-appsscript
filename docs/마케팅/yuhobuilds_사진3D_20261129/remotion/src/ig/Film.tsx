// 「사진 한 장이 돌려 보는 3D로 — TRELLIS.2」 본편 — 완전 초보 개편 첫 도구 소개 편(장부 Y92, 12-01 녹화 회차).
// 처음 한 문장 · 반전 반응 · 끝 안내는 몽글이 Omni 1.2 Flash 샷(영상칸/ — 제작 절차 「정지 그림 칸은 Omni 영상으로」), 나머지는 범수 보이스오버와 실제 도구 화면이다.
// 실제 화면은 2026-12-01 허깅페이스 웹 데모 microsoft/TRELLIS.2를 여덟 번 돌린 녹화(시안/녹화/ · timeline.ts 머리말)이고, 3D는 도구가 낸 결과를 손대지 않았다.
// 화면 결: 위 큰 글자가 곧 말 · 검정 · 흰 + 버터 한 곳 · SUIT 하나. 안전 영역 x 65~920 · y 269~1428. 끝 2.2초는 고정 엔딩(tools/편틀).
import React from 'react';
import { Audio } from '@remotion/media';
import { AbsoluteFill, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { KO } from '../lib/fonts';
import { Ending, ENDING_SECONDS } from '../lib/Ending';
import { clamp, IN_OUT, OUT } from '../lib/motion';
import { BGM, LEN, LEN_CLIP, LEN_POST, MODE_NAMES, MODES, NUM, P2G_AT, REC, SFX, SFX_END, T, TCLIP, TG, TRIES, TRY_GOOD, VO } from './timeline';

export type Ending_ = 'dm' | 'post' | 'clip';

export const FPS = 30;
export const F = (s: number) => Math.round(s * FPS);
export const TOTAL = F(LEN);
export const TOTAL_POST = F(LEN_POST);
export const TOTAL_CLIP = F(LEN_CLIP);

const INK = '#0A0A0A';
const WHITE = '#FFFFFF';
const BUTTER = '#F5C445';
const SOFT = 'rgba(255,255,255,0.78)';
const VIEW = '#404040'; // 도구 3D 보기의 바탕(clear_color 0.25)
const LEFT = 79;
const MASTER = 0.8;

const inWin = (t: number, a: number, b: number) => t >= a && t < b;
const appear = (t: number, a: number, len = 0.22) => interpolate(t, [a, a + len], [0, 1], { ...clamp, easing: OUT });

// ───────────────────────── 부품 ─────────────────────────

const Big: React.FC<{ t: number; at: number; top: number; left?: number; size?: number; color?: string; out?: number; children: React.ReactNode }> = ({ t, at, top, left = LEFT, size = 96, color = WHITE, out, children }) => {
  const p = appear(t, at) * (out ? interpolate(t, [out - 0.08, out], [1, 0], clamp) : 1);
  if (p <= 0) return null;
  return (
    <div style={{ position: 'absolute', left, top: top + (1 - appear(t, at)) * 26, opacity: p, fontFamily: KO, fontSize: size, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.1, color, whiteSpace: 'nowrap', textShadow: '0 2px 24px rgba(10,10,10,0.45)' }}>
      {children}
    </div>
  );
};

const Small: React.FC<{ t: number; at: number; top: number; left?: number; size?: number; color?: string; out?: number; children: React.ReactNode }> = ({ t, at, top, left = LEFT, size = 42, color = SOFT, out, children }) => {
  const p = appear(t, at) * (out ? interpolate(t, [out - 0.08, out], [1, 0], clamp) : 1);
  if (p <= 0) return null;
  return <div style={{ position: 'absolute', left, top: top + (1 - appear(t, at)) * 14, opacity: p, fontFamily: KO, fontSize: size, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.2, color, whiteSpace: 'nowrap' }}>{children}</div>;
};

const Gold: React.FC<{ children: React.ReactNode }> = ({ children }) => <span style={{ color: BUTTER }}>{children}</span>;

const AiBadge: React.FC = () => (
  <div style={{ position: 'absolute', right: 168, top: 286, padding: '8px 18px', borderRadius: 999, backgroundColor: 'rgba(10,10,10,0.72)', border: '1px solid rgba(255,255,255,0.28)', fontFamily: KO, fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.15, color: WHITE, whiteSpace: 'nowrap' }}>
    AI 캐릭터(가상인물)
  </div>
);

const ShiftTag: React.FC = () => (
  <div style={{ position: 'absolute', left: 84, top: 286, fontFamily: KO, fontSize: 34, fontWeight: 700, letterSpacing: '0.01em', lineHeight: 1.2, color: WHITE, whiteSpace: 'nowrap' }}>
    SYNK SHIFT<span style={{ fontWeight: 500, opacity: 0.7, marginLeft: 16 }}>AI 실전교육</span>
  </div>
);

const TopShade: React.FC<{ solid: number; fade: number }> = ({ solid, fade }) => (
  <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, rgba(10,10,10,0.9) 0, rgba(10,10,10,0.82) ${solid}px, rgba(10,10,10,0) ${fade}px)` }} />
);

/** 몽글이 Omni 샷. */
const Shot: React.FC<{ vid: string; rate?: number; from?: number; zoom?: number; ox?: number; oy?: number; dy?: number }> = ({ vid, rate = 1, from = 0, zoom = 1, ox = 540, oy = 1150, dy = 0 }) => (
  <AbsoluteFill style={{ transform: `translateY(${dy}px) scale(${zoom})`, transformOrigin: `${ox}px ${oy}px` }}>
    <OffthreadVideo src={staticFile(`vid/${vid}`)} muted playbackRate={rate} trimBefore={Math.round(from * FPS)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  </AbsoluteFill>
);

/** 실제 화면 카드 — 흰 웹 화면이라 테 없이 그림자만. 안의 것은 원본 px 기준(k = 폭 / 원본 폭). */
const Card: React.FC<{ w: number; h: number; style?: React.CSSProperties; children?: React.ReactNode; bg?: string }> = ({ w, h, style, children, bg = WHITE }) => (
  <div style={{ position: 'absolute', width: w, height: h, overflow: 'hidden', borderRadius: 18, backgroundColor: bg, boxShadow: '0 14px 44px rgba(0,0,0,0.6)', ...style }}>{children}</div>
);

/** 원본 px 상자를 카드 안 자리로 — 버터 테. */
const Box: React.FC<{ p: number; k: number; r: { x: number; y: number; w: number; h: number }; pad?: number }> = ({ p, k, r, pad = 6 }) =>
  p <= 0 ? null : (
    <div style={{ position: 'absolute', left: r.x * k - pad, top: r.y * k - pad, width: r.w * k + pad * 2, height: r.h * k + pad * 2, border: `7px solid ${BUTTER}`, borderRadius: 14, opacity: p, transform: `scale(${1.05 - 0.05 * p})` }} />
  );

/** 누르는 자리 — 손가락 끝 동그라미가 한 번 눌리고 퍼진다(커서는 화면에 찍히지 않아 편집에서 그린다 · 누른 자리는 events.json). */
const Tap: React.FC<{ t: number; at: number; x: number; y: number }> = ({ t, at, x, y }) => {
  const a = interpolate(t, [at - 0.25, at], [0, 1], clamp);
  const s = interpolate(t, [at, at + 0.35], [0, 1], { ...clamp, easing: OUT });
  if (a <= 0) return null;
  return (
    <>
      <div style={{ position: 'absolute', left: x - 34, top: y - 34, width: 68, height: 68, borderRadius: 34, backgroundColor: 'rgba(10,10,10,0.55)', border: `5px solid ${WHITE}`, opacity: a * (1 - 0.4 * s), transform: `scale(${1 - 0.15 * s})` }} />
      {s > 0 && s < 1 && <div style={{ position: 'absolute', left: x - 34 - 40 * s, top: y - 34 - 40 * s, width: 68 + 80 * s, height: 68 + 80 * s, borderRadius: 999, border: `5px solid ${BUTTER}`, opacity: 1 - s }} />}
    </>
  );
};

/** 도구가 낸 3D(r4 .glb, 같은 Gradio 보기 · 2배)가 돈다 — 정사각 틀 안에 가운데를 채운다. */
const Spin: React.FC<{ size: number; from?: number; rate?: number }> = ({ size, from = 0, rate = 1 }) => {
  const k = size / REC.spin.w;
  const h = REC.spin.h * k;
  return (
    <div style={{ position: 'absolute', inset: 0, backgroundColor: VIEW, overflow: 'hidden' }}>
      <OffthreadVideo src={staticFile(REC.spin.src)} muted playbackRate={rate} trimBefore={Math.round(from * FPS)} style={{ position: 'absolute', left: 0, top: -(h - size) * 0.42, width: size, height: h }} />
    </div>
  );
};

// ───────────────────────── 장면 ─────────────────────────

/** ① 결과 먼저 — 화면 가득한 넣은 사진 위로 선이 0.3초에 밀리고(같은 크기 · 같은 자리), 손가락이 닿자마자 도구가 낸 3D가 0.7초 만에 옆면까지 확 돈다.
 * 장면 심사 v1 「바뀐 뒤에도 놀랄 일이 없다」 · v2 「화면 절반이 검은 여백 · 1초 안에 옆으로 확 꺾어」를 따라 화면을 채우고 첫 돌림을 빠르게 했다.
 * 3D = rec/hero_fast.mp4(r4 .glb를 같은 Gradio 보기에서 돌려 찍은 장) — 출력 장 n의 원래 장: n<18 → 0(정면), n<39 → 8+3(n−18)(빠른 첫 돌림), 그 뒤 69+(n−39). */
const HERO = { src: 'rec/hero_fast.mp4', w: 948, h: 1384 };
const heroSrc = (n: number) => (n < 18 ? 0 : n < 39 ? 8 + 3 * (n - 18) : 69 + (n - 39));
/** 3D돌려찍기.cjs가 끈 구간(원래 장 번호) — 한 번에 61장 끌고 6장 관성. */
const DRAGS = [8, 75, 142, 209];
/** 화면 가득(1080×1920) — 3D 장(948×1384)을 높이에 맞춰 키운다(1.387배, 양옆을 자른다). 인형 가운데 (549, 971), 높이 약 940px. */
const FULL_K = 1920 / HERO.h;
const FULL_W = HERO.w * FULL_K;
/** 넣은 사진(1254²)의 인형(가운데 627, 660 · 높이 540px)을 3D의 인형과 같은 자리 · 비슷한 크기로 — 1.6배. */
const PH_K = 1.6;
const PH = { size: 1254 * PH_K, left: 549 - 627 * PH_K, top: 971 - 660 * PH_K };

const FullHero: React.FC<{ from?: number }> = ({ from = 0 }) => (
  <AbsoluteFill style={{ backgroundColor: VIEW, overflow: 'hidden' }}>
    <OffthreadVideo src={staticFile(HERO.src)} muted trimBefore={Math.round(from * FPS)} style={{ position: 'absolute', left: -(FULL_W - 1080) / 2, top: 0, width: FULL_W, height: 1920 }} />
  </AbsoluteFill>
);

/** 손가락 끝 — 원래 장이 끄는 구간에 있을 때만, 끈 자리(캔버스 폭 20%→80%)를 화면 자리로 옮겨 그린다(실제로는 마우스로 끌었다). */
const FingerAt: React.FC<{ n: number }> = ({ n }) => {
  const src = heroSrc(n);
  const d = DRAGS.find((s0) => src >= s0 && src <= s0 + 60);
  if (d === undefined) return null;
  const u = (src - d) / 60;
  const x = -(FULL_W - 1080) / 2 + (0.2 + 0.6 * u) * HERO.w * FULL_K;
  const y = 1180;
  return (
    <>
      <div style={{ position: 'absolute', left: -(FULL_W - 1080) / 2 + 0.2 * HERO.w * FULL_K, top: y - 5, width: Math.max(0, x - (-(FULL_W - 1080) / 2 + 0.2 * HERO.w * FULL_K)), height: 10, borderRadius: 5, background: 'linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.6))' }} />
      <div style={{ position: 'absolute', left: x - 46, top: y - 46, width: 92, height: 92, borderRadius: 46, backgroundColor: 'rgba(10,10,10,0.42)', border: `7px solid ${WHITE}`, boxShadow: '0 4px 18px rgba(0,0,0,0.5)' }} />
    </>
  );
};

export const Hook: React.FC<{ t: number; bare?: boolean }> = ({ t, bare = false }) => {
  // 선 밀기 0.45초 — 0.5초 칸에 선이 화면 가운데를 지난다(첫 컷 판정 v3 「세로선이 0.50초 칸 끝에만 잡혀 가로지르는 동작을 확인할 수 없다」)
  const p = interpolate(t, [T.wipe, T.wipe + 0.45], [0, 1], { ...clamp, easing: IN_OUT });
  const n = Math.round(t * FPS);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <FullHero />
      <AbsoluteFill style={{ clipPath: `inset(0 0 0 ${p * 100}%)`, overflow: 'hidden' }}>
        <Img src={staticFile('img/in_vinyl.jpg')} style={{ position: 'absolute', left: PH.left, top: PH.top, width: PH.size, height: PH.size }} />
      </AbsoluteFill>
      {p > 0.01 && p < 0.99 && <div style={{ position: 'absolute', left: p * 1080 - 4, top: 0, width: 8, height: 1920, backgroundColor: WHITE, boxShadow: '0 0 22px rgba(0,0,0,0.45)' }} />}
      <FingerAt n={n} />
      {!bare && <TopShade solid={300} fade={560} />}
      {!bare && (
        <Big t={t} at={0} top={290} size={84}>
          사진 한 장이
        </Big>
      )}
      {!bare && (
        <Big t={t} at={T.say3d} top={390} size={100}>
          돌려 보는 <Gold>3D</Gold>로
        </Big>
      )}
      {!bare && (
        <Small t={t} at={0} out={T.wipe + 0.2} top={1336} size={40} color={WHITE}>
          넣은 그림 — AI로 그린 인형 사진
        </Small>
      )}
      {!bare && (
        <Small t={t} at={T.wipe + 0.45} top={1336} size={44} color={WHITE}>
          도구가 낸 3D — 끌어서 돌려요
        </Small>
      )}
    </AbsoluteFill>
  );
};

/** ② 한 문장 — 몽글이가 탁자 위 납작한 제 사진을 보고 갸웃, 땀방울(Omni o1). */
const OneLine: React.FC<{ vid: string; from: number; clip?: boolean }> = ({ vid, from, clip = false }) => {
  const t = useCurrentFrame() / FPS + T.o1;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid={vid} from={from} zoom={1.12 + 0.06 * interpolate(t, [T.o1, T.use], [0, 1], clamp)} ox={420} oy={1250} />
      <TopShade solid={700} fade={920} />
      {clip && <AiBadge />}
      <Big t={t} at={T.o1 + 0.08} top={300} size={80}>
        마이크로소프트가
      </Big>
      <Big t={t} at={T.free} top={396} size={92}>
        <Gold>무료</Gold>로 푼 도구
      </Big>
      <Big t={t} at={T.free + 0.5} top={520} size={76} color={WHITE}>
        이름은 <Gold>TRELLIS.2</Gold>
      </Big>
      <Small t={t} at={T.noinst} top={626} size={50} color={WHITE}>
        설치 없이 웹에서
      </Small>
    </AbsoluteFill>
  );
};

/** ③ 쓰는 법 — 실제 녹화: 사진을 올리면 배경이 지워지고 → Generate를 누르고 → 기다림(실제 걸린 시간을 빨리 감기) → 미리보기. */
/** Generate 단추 둘레 — ui_generate.jpg(1080×540)를 900 폭의 1.35배로, 단추(가운데 y 260)가 카드 가운데에 오게. */
const GEN_K = (900 / 1080) * 1.35;
const GEN_H = 330;
const GEN_OX = 450 - 540 * GEN_K;
const GEN_OY = GEN_H / 2 - 260 * GEN_K;
const Use: React.FC<{ t: number; clip?: boolean }> = ({ t, clip = false }) => {
  const cw = 900;
  const cx = 90;
  // 올리기(0.93초) — 녹화 35장을 그 길이에 맞춰
  const upRate = REC.upload.frames / FPS / (T.gen - T.use);
  const ku = cw / REC.upload.w;
  const kp = 560 / REC.preview.w;
  const sec = interpolate(t, [T.wait + 0.05, T.pv - 0.1], [0, NUM.genSec], clamp);
  const mm = Math.floor(sec / 60);
  const ss = Math.floor(sec % 60);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Big t={t} at={T.use + 0.08} top={286} size={84} out={T.wait}>
        사진 올리고
      </Big>
      <Big t={t} at={T.gen} top={384} size={92} out={T.wait}>
        <Gold>Generate</Gold> 한 번
      </Big>
      {clip && inWin(t, T.use, T.wait) && (
        <div style={{ position: 'absolute', left: cx, top: 494, width: cw, padding: '8px 16px', borderRadius: 12, backgroundColor: 'rgba(245,196,69,0.16)', border: '1px solid rgba(245,196,69,0.55)', fontFamily: KO, fontSize: 27, fontWeight: 700, letterSpacing: '-0.02em', color: WHITE, textAlign: 'center', boxSizing: 'border-box', whiteSpace: 'nowrap' }}>
          ※ AI 예시 그림 · 사람 얼굴·개인정보 사진은 올리지 않기
        </div>
      )}
      {inWin(t, T.use, T.feat) && (
        <>
          <Small t={t} at={T.use + 0.1} top={1296} size={42} color={WHITE}>
            <span style={{ color: BUTTER, fontWeight: 800 }}>허깅페이스</span> · AI 도구 모음 사이트
          </Small>
          {/* 주소 칸 — 이해 시험 r2 G 「웹주소가 작아 못 읽음」 · h 「무슨 사이트인지 모름」 */}
          <div style={{ position: 'absolute', left: 60, top: 1352, width: 960, height: 62, borderRadius: 31, backgroundColor: 'rgba(255,255,255,0.14)', opacity: appear(t, T.use + 0.15, 0.25), display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: KO, fontSize: 36, fontWeight: 700, letterSpacing: '-0.01em', color: WHITE }}>
            huggingface.co/spaces/microsoft/TRELLIS.2
          </div>
        </>
      )}
      {inWin(t, T.use, T.gen) && (
        <Card w={cw} h={REC.upload.h * ku} style={{ left: cx, top: 560 + (1 - appear(t, T.use, 0.25)) * 30, opacity: appear(t, T.use, 0.25) }}>
          <OffthreadVideo src={staticFile(REC.upload.src)} muted playbackRate={upRate} style={{ width: cw, height: REC.upload.h * ku }} />
        </Card>
      )}
      {inWin(t, T.gen, T.wait) && (
        <Card w={cw} h={GEN_H} style={{ left: cx, top: 600, transform: `scale(${1 + 0.04 * interpolate(t, [T.gen, T.wait], [0, 1], clamp)})` }}>
          {/* 단추 둘레만 1.35배로 — 이해 시험 r1 s · h 「Generate 단추 글자가 작다」 */}
          <div style={{ position: 'absolute', left: GEN_OX, top: GEN_OY }}>
            <Img src={staticFile(REC.generate.src)} style={{ width: REC.generate.w * GEN_K }} />
            <Box p={appear(t, T.gen + 0.1, 0.25)} k={GEN_K} r={REC.generate.button} pad={4} />
            <Tap t={t} at={T.tap} x={(REC.generate.button.x + REC.generate.button.w / 2) * GEN_K} y={(REC.generate.button.y + REC.generate.button.h / 2) * GEN_K} />
          </div>
        </Card>
      )}
      {inWin(t, T.wait, T.pv) && (
        <>
          <Big t={t} at={T.wait} top={286} size={84}>
            기다리면
          </Big>
          <Big t={t} at={T.min2} top={384} size={104}>
            <Gold>1~2분</Gold> 뒤
          </Big>
          <div style={{ position: 'absolute', left: 140, top: 900, width: 800, height: 18, borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}>
            <div style={{ width: `${(sec / NUM.genSec) * 100}%`, height: '100%', backgroundColor: BUTTER }} />
          </div>
          <div style={{ position: 'absolute', left: 0, width: 1080, top: 600, textAlign: 'center', fontFamily: KO, fontSize: 220, fontWeight: 800, letterSpacing: '-0.02em', color: WHITE, textShadow: '0 4px 30px rgba(0,0,0,0.8)', fontVariantNumeric: 'tabular-nums' }}>
            {mm}:{String(ss).padStart(2, '0')}
          </div>
          <Small t={t} at={T.wait + 0.1} top={950} left={0} size={40} color={WHITE}>
            <div style={{ width: 1080, textAlign: 'center' }}>이번에 걸린 시간(빨리 감기)</div>
          </Small>
        </>
      )}
      {inWin(t, T.pv, T.feat) && (
        <>
          <Big t={t} at={T.pv} top={286} size={84}>
            3D 미리보기 도착
          </Big>
          <Card w={560} h={REC.preview.h * kp} style={{ left: 260, top: 410 + (1 - appear(t, T.pv, 0.25)) * 40, opacity: appear(t, T.pv, 0.25) }}>
            <Img src={staticFile(REC.preview.src)} style={{ width: 560 }} />
          </Card>
        </>
      )}
    </AbsoluteFill>
  );
};

/** ④ 기능 셋 — ① 막대를 끌면 돈다(실제 녹화) ② 보는 방식 셋(실제 미리보기 석 장) ③ Extract GLB → 3D 파일. 칸마다 구도가 다르다(흠 장부 #50). */
const Feat: React.FC<{ t: number }> = ({ t }) => {
  const kp = 600 / REC.slider.w;
  const slRate = REC.slider.frames / FPS / (T.modes - T.feat);
  const ke = 900 / REC.extract.w;
  const kb = 560 / REC.glb.w;
  const Label: React.FC<{ n: string; at: number; out?: number; children: React.ReactNode }> = ({ n, at, out, children }) => (
    <Big t={t} at={at} top={286} size={84} out={out}>
      <span style={{ color: BUTTER, marginRight: 22 }}>{n}</span>
      {children}
    </Big>
  );
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {inWin(t, T.feat, T.modes) && (
        <>
          <Label n="①" at={T.feat + 0.05}>
            끌면 돌아가요
          </Label>
          <Card w={600} h={REC.slider.h * kp} style={{ left: 240, top: 420 }}>
            <OffthreadVideo src={staticFile(REC.slider.src)} muted playbackRate={slRate} style={{ width: 600 }} />
            <Box p={appear(t, T.feat + 0.15, 0.25)} k={kp} r={REC.slider.bar} pad={4} />
          </Card>
        </>
      )}
      {inWin(t, T.modes, T.extract) && (
        <>
          <Label n="②" at={T.modes + 0.05}>
            <Gold>모양만</Gold> 보기
          </Label>
          {MODES.map((src, i) => {
            const at = T.modes + 0.1 + i * 0.25;
            const a = appear(t, at, 0.22);
            return (
              <div key={src} style={{ position: 'absolute', left: 80 + i * 480, top: 470 + (1 - a) * 30, opacity: a }}>
                <div style={{ width: 440, height: 440, borderRadius: 18, overflow: 'hidden', backgroundColor: '#000', boxShadow: '0 10px 30px rgba(0,0,0,0.55)', outline: i === 1 ? `6px solid ${BUTTER}` : 'none' }}>
                  <Img src={staticFile(src)} style={{ width: 440, height: 440 }} />
                </div>
                <div style={{ marginTop: 18, width: 440, textAlign: 'center', fontFamily: KO, fontSize: 52, fontWeight: 800, letterSpacing: '-0.03em', color: i === 1 ? BUTTER : WHITE }}>{MODE_NAMES[i]}</div>
              </div>
            );
          })}
          <Small t={t} at={T.modes + 0.35} top={1010} size={42} color={WHITE}>
            단추 하나로 색을 빼고 생김새만 봐요
          </Small>
        </>
      )}
      {inWin(t, T.extract, T.twist) && (
        <>
          <Label n="③" at={T.extract + 0.05}>
            <Gold>3D 파일</Gold>(.glb)로 받기
          </Label>
          <Small t={t} at={T.extract + 0.1} top={1352} left={0} size={46} color={WHITE}>
            <div style={{ width: 1080, textAlign: 'center' }}>블렌더 같은 3D 앱에서 열려요</div>
          </Small>
          {t < T.glb ? (
            <Card w={900} h={REC.extract.h * ke} style={{ left: 90, top: 560 }}>
              <Img src={staticFile(REC.extract.src)} style={{ width: 900 }} />
              <Box p={appear(t, T.extract + 0.08, 0.2)} k={ke} r={REC.extract.button} pad={4} />
              <Tap t={t} at={T.extract + 0.15} x={450} y={(REC.extract.button.y + REC.extract.button.h / 2) * ke} />
            </Card>
          ) : (
            <>
              <Card w={560} h={REC.glb.h * kb} style={{ left: 260, top: 400 + (1 - appear(t, T.glb, 0.25)) * 30, opacity: appear(t, T.glb, 0.25), transform: `scale(${1 + 0.07 * interpolate(t, [T.glb, T.twist], [0, 1], clamp)})`, transformOrigin: '50% 30%' }}>
                <Img src={staticFile(REC.glb.src)} style={{ width: 560 }} />
                <Box p={appear(t, T.glb + 0.25, 0.25)} k={kb} r={REC.glb.button} pad={2} />
              </Card>
            </>
          )}
        </>
      )}
    </AbsoluteFill>
  );
};

/** ⑤ 반전 — 같은 비닐 사진으로 돌린 다섯 판(실제 미리보기 · 같은 각도 · 같은 보기)이 박마다 하나씩. 제 색은 한 판. */
const TILE = 260;
const TILE_POS = [
  [362, 470],
  [640, 470],
  [84, 790],
  [362, 790],
  [640, 790],
];
const IN_POS = [84, 470];
/** 반전의 첫 칸 — 넣은 그림(이름표 「넣은 그림」). */
const InTile: React.FC<{ t: number }> = ({ t }) => {
  const a = appear(t, T.twist + 0.1, 0.2);
  return (
    <div style={{ position: 'absolute', left: IN_POS[0], top: IN_POS[1] + (1 - a) * 24, opacity: a, width: TILE, height: TILE, borderRadius: 16, overflow: 'hidden', boxShadow: '0 10px 30px rgba(0,0,0,0.55)', outline: `5px solid ${WHITE}` }}>
      <Img src={staticFile('img/in_vinyl.jpg')} style={{ width: TILE, height: TILE }} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '6px 12px', backgroundColor: 'rgba(10,10,10,0.7)', fontFamily: KO, fontSize: 32, fontWeight: 800, color: WHITE }}>넣은 그림</div>
    </div>
  );
};
const Twist: React.FC<{ t: number }> = ({ t }) => {
  const push = interpolate(t, [T.twist, T.react], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Big t={t} at={T.twist + 0.05} top={286} size={80} out={T.diff}>
        같은 사진인데
      </Big>
      <InTile t={t} />
      <Big t={t} at={T.diff} top={286} size={80}>
        누를 때마다 <Gold>색이</Gold> 달라요
      </Big>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + 0.03 * push})`, transformOrigin: '540px 760px' }}>
        {TRIES.map((src, i) => {
          const at = T.tiles + i * 0.25;
          const a = appear(t, at, 0.2);
          const good = i === TRY_GOOD && t >= T.diff;
          return (
            <div key={src} style={{ position: 'absolute', left: TILE_POS[i][0], top: TILE_POS[i][1] + (1 - a) * 24, opacity: a, width: TILE, height: TILE, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000', boxShadow: '0 10px 30px rgba(0,0,0,0.55)', outline: good ? `7px solid ${BUTTER}` : 'none' }}>
              <Img src={staticFile(src)} style={{ width: TILE, height: TILE }} />
              <div style={{ position: 'absolute', left: 14, top: 10, fontFamily: KO, fontSize: 34, fontWeight: 800, color: good ? BUTTER : SOFT }}>{i + 1}번째</div>
            </div>
          );
        })}
      </div>
      <Small t={t} at={T.diff + 0.15} top={1100} size={40} color={WHITE}>
        다섯 번 눌러 — 넣은 그림 색은 <Gold>2번째 한 번</Gold>
      </Small>
    </AbsoluteFill>
  );
};

/** ⑤-2 반응 — 몽글이 놀라 몸을 기울인다(Omni m1b). */
const React_: React.FC<{ vid: string; from: number; clip?: boolean }> = ({ vid, from, clip = false }) => {
  const t = useCurrentFrame() / FPS + T.react;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid={vid} from={from} zoom={1.32} ox={600} oy={1150} />
      <TopShade solid={420} fade={640} />
      {clip && <AiBadge />}
      <Big t={t} at={T.react} top={300} size={80}>
        누를 때마다
      </Big>
      <Big t={t} at={T.react + 0.1} top={396} size={96}>
        <Gold>색</Gold>이 달라져요
      </Big>
    </AbsoluteFill>
  );
};

/** ⑥ 전후를 다시 크게 — 넣은 사진과 도구가 낸 3D(돌아감)를 나란히(끝 앞 가장 센 장면). */
const Again: React.FC<{ t: number }> = ({ t }) => {
  const a = appear(t, T.again + 0.03, 0.25);
  const b = appear(t, T.again + 0.3, 0.3);
  const S = 430;
  const TOP = 620;
  const push = interpolate(t, [T.again, T.cta], [0, 1], clamp); // 정지 검사 17~18.5초 칸 0.11~0.13 — 다가감 0.06 → 0.12
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Big t={t} at={T.again + 0.03} top={296} size={92}>
        사진 한 장 →
      </Big>
      <Big t={t} at={T.again + 0.6} top={404} size={120} color={BUTTER}>
        돌려 보는 3D
      </Big>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + 0.12 * push})`, transformOrigin: `540px ${TOP + S / 2}px` }}>
        <div style={{ position: 'absolute', left: 90, top: TOP + (1 - a) * 30, opacity: a, width: S, height: S, borderRadius: 18, overflow: 'hidden', boxShadow: '0 12px 40px rgba(0,0,0,0.55)' }}>
          <Img src={staticFile('img/in_vinyl.jpg')} style={{ width: S, height: S, transform: 'scale(1.33)', transformOrigin: '50% 60%' }} />
        </div>
        <div style={{ position: 'absolute', left: 560, top: TOP + (1 - b) * 30, opacity: b, width: S, height: S, borderRadius: 18, overflow: 'hidden', boxShadow: '0 12px 40px rgba(0,0,0,0.55)', outline: `5px solid ${BUTTER}` }}>
          <Spin size={S} from={2.2} rate={1.6} />
        </div>
      </div>
      <Small t={t} at={T.again + 0.2} top={TOP + S + 30} left={90} size={36}>
        넣은 그림 · AI로 그린 인형
      </Small>
      <Small t={t} at={T.again + 0.45} top={TOP + S + 30} left={560} size={36} color={BUTTER}>
        도구가 낸 3D
      </Small>
    </AbsoluteFill>
  );
};

/** ⑦ 자료 안내 — 첫 장면의 3D(r4)가 화면 아래에서 다시 돈다(이해 시험 r2 h · G 「끝이 흐지부지」). 받는 것을 쪽지에 또렷이, 오른쪽에 자료 PDF 첫 장. */
const CTA_K = 0.86; // 3D 장(1315 폭)이 화면 폭보다 넓게 — 줄이면 장 테두리가 상자로 보인다
const CTA_DY = 300;
const NOTE = ['잘 나오는 재질', '색이 빠질 때', '하루 무료 한도'];
const Cta: React.FC<{ ending: Ending_ }> = ({ ending }) => {
  const t = useCurrentFrame() / FPS + T.cta;
  const isClip = ending === 'clip';
  const len = isClip ? LEN_CLIP : ending === 'post' ? LEN_POST : LEN;
  const end = len - ENDING_SECONDS;
  const note = appear(t, T.cta + 0.3, 0.3);
  const word = isClip ? TCLIP.word : ending === 'post' ? TG.word : T.word;
  const arrow = isClip ? appear(t, word + 0.08, 0.25) : 0;
  return (
    <AbsoluteFill style={{ backgroundColor: VIEW }}>
      <AbsoluteFill style={{ transform: `translateY(${CTA_DY}px) scale(${CTA_K * (1 + 0.05 * interpolate(t, [T.cta, end], [0, 1], clamp))})`, transformOrigin: '540px 971px' }}>
        <FullHero from={1.6} />
      </AbsoluteFill>
      <TopShade solid={900} fade={1160} />
      <Big t={t} at={T.cta + 0.05} top={286} size={isClip ? 66 : 72}>
        잘 되는 사진 찍는 법
      </Big>
      <Big t={t} at={word} top={isClip ? 378 : 382} size={isClip ? 80 : 88}>
        {isClip ? (
          <>
            <Gold>아래 블로그</Gold>에 정리했어요
          </>
        ) : ending === 'post' ? (
          <>
            <Gold>게시글</Gold>에 적어 뒀어요
          </>
        ) : (
          <>
            댓글에 <Gold>「3D」</Gold> 남기면
          </>
        )}
      </Big>
      <div style={{ position: 'absolute', left: LEFT, top: 516 + (1 - note) * 20, opacity: note }}>
        <div style={{ fontFamily: KO, fontSize: 34, fontWeight: 700, letterSpacing: '-0.02em', color: SOFT }}>{isClip ? '연결된 블로그 글에 정리한 것' : ending === 'post' ? '게시글에 적어 둔 것' : 'DM으로 받는 PDF 한 장'}</div>
        <div style={{ marginTop: 10, fontFamily: KO, fontSize: isClip ? 48 : 52, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.28, color: WHITE, whiteSpace: 'nowrap', textShadow: '0 2px 18px rgba(0,0,0,0.6)' }}>
          {NOTE.map((l) => (
            <div key={l}>{l}</div>
          ))}
        </div>
      </div>
      <div style={{ position: 'absolute', left: 640, top: 500 + (1 - note) * 30, opacity: note, transform: 'rotate(4deg)', width: 250, height: 444, borderRadius: 10, overflow: 'hidden', boxShadow: '0 14px 40px rgba(0,0,0,0.6)', outline: '2px solid rgba(255,255,255,0.5)' }}>
        <Img src={staticFile('img/pdf1.png')} style={{ width: 250, height: 444 }} />
      </div>
      {isClip && arrow > 0 && (
        <div style={{ position: 'absolute', left: LEFT, top: 822 + (1 - arrow) * 14, opacity: arrow, padding: '12px 22px', borderRadius: 999, backgroundColor: 'rgba(10,10,10,0.84)', border: `2px solid ${BUTTER}`, fontFamily: KO, fontSize: 29, fontWeight: 800, letterSpacing: '-0.03em', color: BUTTER, whiteSpace: 'nowrap', boxShadow: '0 8px 24px rgba(0,0,0,0.45)', display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 4v14m0 0l-6-6m6 6l6-6" stroke={BUTTER} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>아래 블로그 버튼에서 바로 보기</span>
        </div>
      )}
    </AbsoluteFill>
  );
};

/** SYNK SHIFT 네이버 클립 전용 고정 엔딩(2.2초) — Ending.tsx 원천을 건드리지 않고 같은 A 틀로 닫는다. */
const ClipEnd: React.FC<{ voice?: boolean }> = ({ voice = true }) => {
  const frame = useCurrentFrame();
  const enter = interpolate(frame, [0, 6], [0, 1], clamp);
  const rise = (from: number) => {
    const p = interpolate(frame, [from, from + 9], [0, 1], { ...clamp, easing: OUT });
    return { opacity: p, transform: `translateY(${(1 - p) * 20}px)` };
  };
  return (
    <AbsoluteFill style={{ backgroundColor: INK, opacity: enter }}>
      <ShiftTag />
      <div style={{ position: 'absolute', left: 84, top: 760, fontFamily: KO, fontSize: 96, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.1, color: WHITE, whiteSpace: 'nowrap', ...rise(0) }}>
        AI 실전 활용은,
      </div>
      <div style={{ position: 'absolute', left: 84, top: 884, fontFamily: KO, fontSize: 112, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.1, color: WHITE, whiteSpace: 'nowrap', ...rise(5) }}>
        <Gold>SYNK SHIFT</Gold>에서
      </div>
      {voice && (
        <Sequence from={2} layout="none" name="엔딩 말 SHIFT">
          <Audio src={staticFile('vo/END_SHIFT.wav')} volume={MASTER} />
        </Sequence>
      )}
    </AbsoluteFill>
  );
};

// ───────────────────────── 본편 ─────────────────────────

/** 고른 몽글이 판(영상칸/받음에서 띠로 보고 고른 것을 remotion/public/vid/<이름>.mp4로 넣었다)과 쓰기 시작하는 초. */
export const PICK = { one: { vid: 'o1.mp4', from: 0.4 }, react: { vid: 'm1b.mp4', from: 1.0 } }; // e1(자료 안내 몽글이)은 r2 뒤 3D 다시 돌기로 바꿔 쓰지 않는다

export const Film: React.FC<{ bgm?: boolean; voice?: boolean; ending?: Ending_ }> = ({ bgm = true, voice = true, ending = 'dm' }) => {
  const t = useCurrentFrame() / FPS;
  const isClip = ending === 'clip';
  const len = isClip ? LEN_CLIP : ending === 'post' ? LEN_POST : LEN;
  const end = len - ENDING_SECONDS;
  const vo = VO.map((v) =>
    v.id === 'P2' && isClip
      ? { ...v, id: 'P2CLIP', at: P2G_AT }
      : v.id === 'P2' && ending === 'post'
        ? { ...v, id: 'P2G', at: P2G_AT }
        : v,
  );
  const sfx = [...SFX, ...SFX_END[ending]];
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {inWin(t, 0, T.o1) && <Hook t={t} />}
      <Sequence from={F(T.o1)} durationInFrames={F(T.use) - F(T.o1)} name="한 문장 · 몽글이">
        <OneLine {...PICK.one} clip={isClip} />
      </Sequence>
      {inWin(t, T.use, T.feat) && <Use t={t} clip={isClip} />}
      {inWin(t, T.feat, T.twist) && <Feat t={t} />}
      {inWin(t, T.twist, T.react) && <Twist t={t} />}
      <Sequence from={F(T.react)} durationInFrames={F(T.again) - F(T.react)} name="반응 · 몽글이">
        <React_ {...PICK.react} clip={isClip} />
      </Sequence>
      {inWin(t, T.again, T.cta) && <Again t={t} />}
      <Sequence from={F(T.cta)} durationInFrames={F(end) - F(T.cta)} name="자료 안내 · 몽글이">
        <Cta ending={ending} />
      </Sequence>
      <Sequence from={F(end)} durationInFrames={F(len) - F(end)} name="고정 엔딩">
        {isClip ? <ClipEnd voice={voice} /> : <Ending channel="yuhobuilds" voice={voice} />}
      </Sequence>

      {bgm && <Audio src={staticFile(BGM.file)} volume={(f: number) => MASTER * BGM.vol * interpolate(f, [F(end - 0.3), F(end + 0.6)], [1, 0.45], clamp) * interpolate(f, [F(len - BGM.fadeOut), F(len)], [1, 0], clamp)} />}
      {voice &&
        vo.map((v) => (
          <Sequence key={v.id} from={F(v.at)} name={`말 ${v.id}`}>
            <Audio src={staticFile(`vo/${v.id}.wav`)} volume={MASTER} />
          </Sequence>
        ))}
      {voice &&
        sfx.map((x, i) => (
          <Sequence key={i} from={F(x.at)} name={`효과음 ${x.file}`}>
            <Audio src={staticFile(`sfx/${x.file}.wav`)} volume={MASTER * x.v} />
          </Sequence>
        ))}
    </AbsoluteFill>
  );
};

/** 핵심 장면만(장면 심사용 · 제목 없이) — 넣은 사진 위로 선이 밀리며 도구가 낸 3D가 돌아간다(소리째). */
export const SCENE_LEN = 4.6;
export const Scene: React.FC = () => {
  const t = useCurrentFrame() / FPS;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Hook t={t} bare />
      <Sequence from={F(0.2)} name="말 P1">
        <Audio src={staticFile('vo/P1.wav')} volume={MASTER} />
      </Sequence>
      {SFX.filter((x) => x.at < T.o1).map((x, i) => (
        <Sequence key={i} from={F(x.at)} name={`효과음 ${x.file}`}>
          <Audio src={staticFile(`sfx/${x.file}.wav`)} volume={MASTER * x.v} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
