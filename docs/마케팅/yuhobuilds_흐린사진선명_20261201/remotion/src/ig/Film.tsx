// 「작고 흐린 사진이 4배 선명하게 — Kandinsky ImageSR 2.0」 본편 — 완전 초보 개편 두 번째 도구 소개 편(장부 Y97, 12-01 07시 회차).
// 한 문장 · 반전 반응은 몽글이 Omni 1.2 Flash 샷(영상칸/ — 제작 절차 「정지 그림 칸은 Omni 영상으로」), 나머지는 범수 보이스오버와 실제 도구 화면 · 실제 결과다.
// 실제 화면은 2026-12-01 허깅페이스 웹 데모 kandinskylab/Kandinsky-ImageSR-2.0-Demo 녹화(시안/녹화/rec_sr.cjs · r2)이고, 결과 사진은 도구가 낸 것을 손대지 않았다.
// 화면 결: 위 큰 글자가 곧 말 · 검정 · 흰 + 버터 한 곳 · SUIT 하나. 안전 영역 x 65~920 · y 269~1428. 끝 2.2초는 고정 엔딩(tools/편틀).
import React from 'react';
import { Audio } from '@remotion/media';
import { AbsoluteFill, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { KO } from '../lib/fonts';
import { Ending, ENDING_SECONDS } from '../lib/Ending';
import { clamp, IN_OUT, OUT } from '../lib/motion';
import { BGM, LEN, LEN_CLIP, LEN_POST, P2G_AT, PHOTO, REC, SFX, SFX_END, T, TCLIP, TG, VO } from './timeline';

export type Ending_ = 'dm' | 'post' | 'clip';

export const FPS = 30;
export const F = (s: number) => Math.round(s * FPS);
export const TOTAL = F(LEN);
export const TOTAL_POST = F(LEN_POST);
export const TOTAL_CLIP = F(LEN_CLIP);
const lenOf = (ending: Ending_) => (ending === 'clip' ? LEN_CLIP : ending === 'post' ? LEN_POST : LEN);

const INK = '#0A0A0A';
const WHITE = '#FFFFFF';
const BUTTER = '#F5C445';
const SOFT = 'rgba(255,255,255,0.78)';
const UI = '#0b1513'; // 도구 화면 바탕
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

const Small: React.FC<{ t: number; at: number; top: number; left?: number; size?: number; color?: string; out?: number; pill?: boolean; children: React.ReactNode }> = ({ t, at, top, left = LEFT, size = 42, color = SOFT, out, pill = false, children }) => {
  const p = appear(t, at) * (out ? interpolate(t, [out - 0.08, out], [1, 0], clamp) : 1);
  if (p <= 0) return null;
  return (
    <div style={{ position: 'absolute', left, top: top + (1 - appear(t, at)) * 14, opacity: p, fontFamily: KO, fontSize: size, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.2, color, whiteSpace: 'nowrap', ...(pill ? { padding: '10px 22px', borderRadius: 14, backgroundColor: 'rgba(10,10,10,0.72)' } : {}) }}>
      {children}
    </div>
  );
};

const Gold: React.FC<{ children: React.ReactNode }> = ({ children }) => <span style={{ color: BUTTER }}>{children}</span>;

/** 오른쪽 화살표 — SUIT의 「→」가 「>」처럼 보여 「3,500 > 3,900」(크다)으로 읽힐 수 있어 그림으로 그린다. */
const Arrow: React.FC<{ size?: number; flip?: boolean }> = ({ size = 0.8, flip = false }) => (
  <svg viewBox="0 0 24 24" style={{ width: `${size}em`, height: `${size}em`, margin: '0 0.18em', verticalAlign: '-0.08em', transform: flip ? 'scaleX(-1)' : undefined }} fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 12h17M13 5l7 7-7 7" />
  </svg>
);

/** SYNK SHIFT 네이버 클립 판 — 엔딩 머리 줄 · 몽글이 칸의 AI 캐릭터 배지(우상단 안전 영역) · 실제 화면 위 안전 자막. 원천 첫 장면에는 계정 머리 줄이 없어 첫 장면은 그대로 둔다. */
const ShiftTag: React.FC<{ o?: number }> = ({ o = 1 }) => (
  <div style={{ position: 'absolute', left: 84, top: 286, opacity: o, fontFamily: KO, fontSize: 34, fontWeight: 700, letterSpacing: '0.01em', lineHeight: 1.2, color: WHITE, whiteSpace: 'nowrap' }}>
    SYNK SHIFT<span style={{ fontWeight: 500, opacity: 0.7, marginLeft: 16 }}>AI 실전교육</span>
  </div>
);

const AiBadge: React.FC<{ top: number }> = ({ top }) => (
  <div style={{ position: 'absolute', right: 168, top, padding: '8px 18px', borderRadius: 999, backgroundColor: 'rgba(10,10,10,0.74)', border: '1px solid rgba(255,255,255,0.28)', fontFamily: KO, fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.15, color: WHITE, whiteSpace: 'nowrap' }}>
    AI 캐릭터(가상인물)
  </div>
);

const SafeNote: React.FC<{ top: number; o?: number }> = ({ top, o = 1 }) => (
  <div style={{ position: 'absolute', left: LEFT, top, opacity: o, padding: '10px 20px', borderRadius: 12, backgroundColor: 'rgba(245,196,69,0.14)', border: `1.5px solid ${BUTTER}`, fontFamily: KO, fontSize: 27, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.2, color: WHITE, whiteSpace: 'nowrap' }}>
    ※ 가상 예시 사진 · 사람 얼굴과 개인정보는 가리고 사용
  </div>
);

const TopShade: React.FC<{ solid: number; fade: number }> = ({ solid, fade }) => (
  <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, rgba(10,10,10,0.9) 0, rgba(10,10,10,0.82) ${solid}px, rgba(10,10,10,0) ${fade}px)` }} />
);

/** 몽글이 Omni 샷(720×1280을 화면 가득). */
const Shot: React.FC<{ vid: string; rate?: number; from?: number; zoom?: number; ox?: number; oy?: number }> = ({ vid, rate = 1, from = 0, zoom = 1, ox = 540, oy = 1150 }) => (
  <AbsoluteFill style={{ transform: `scale(${zoom})`, transformOrigin: `${ox}px ${oy}px` }}>
    <OffthreadVideo src={staticFile(`vid/${vid}`)} muted playbackRate={rate} trimBefore={Math.round(from * FPS)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  </AbsoluteFill>
);

/** 실제 화면 카드 — 도구 화면이 어두워 테두리 한 줄과 그림자. */
const Card: React.FC<{ w: number; h: number; style?: React.CSSProperties; children?: React.ReactNode }> = ({ w, h, style, children }) => (
  <div style={{ position: 'absolute', width: w, height: h, overflow: 'hidden', borderRadius: 18, backgroundColor: UI, boxShadow: '0 14px 44px rgba(0,0,0,0.6)', outline: '2px solid rgba(255,255,255,0.22)', ...style }}>{children}</div>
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

/** 사진 한 장(540×724)을 화면 폭 가득 — 위 472부터 아래 끝까지(1080×1448). zoom은 (ox, oy) 둘레로. */
const PTOP = 472;
const PK = 1080 / PHOTO.w; // 2배
const Photo: React.FC<{ src: string; zoom?: number; ox?: number; oy?: number; clip?: string }> = ({ src, zoom = 1, ox = 540, oy = 1200, clip }) => (
  <AbsoluteFill style={{ overflow: 'hidden', clipPath: clip }}>
    <div style={{ position: 'absolute', inset: 0, transform: `scale(${zoom})`, transformOrigin: `${ox}px ${oy}px` }}>
      <Img src={staticFile(src)} style={{ position: 'absolute', left: 0, top: PTOP, width: 1080, height: PHOTO.h * PK }} />
    </div>
  </AbsoluteFill>
);

/** 흐린 쪽 · 선명한 쪽을 같은 자리에 겹치고 세로선(p = 0~1, 화면 x)으로 가른다 — 선 왼쪽이 선명(지나간 자리), 오른쪽이 흐림. */
const Split: React.FC<{ p: number; zoom?: number; ox?: number; oy?: number; line?: boolean }> = ({ p, zoom = 1, ox, oy, line = true }) => (
  <AbsoluteFill style={{ backgroundColor: INK }}>
    <Photo src="img/sharp.png" zoom={zoom} ox={ox} oy={oy} />
    <Photo src="img/blur.jpg" zoom={zoom} ox={ox} oy={oy} clip={`inset(0 0 0 ${p * 100}%)`} />
    {line && p > 0.005 && p < 0.995 && <div style={{ position: 'absolute', left: p * 1080 - 4, top: PTOP, width: 8, height: 1920 - PTOP, backgroundColor: WHITE, boxShadow: '0 0 22px rgba(0,0,0,0.5)' }} />}
  </AbsoluteFill>
);

// ───────────────────────── 장면 ─────────────────────────

/** 사진(540×724)을 카메라로 — (x, y) 사진 점이 화면 (540, cy)에 오고 s배. */
type Cam = { x: number; y: number; s: number; cy: number };
const FULLCAM: Cam = { x: 270, y: 362, s: 1920 / PHOTO.h, cy: 960 }; // 화면 가득(높이에 맞춤, 양옆을 조금 자름)
const ROW_W = 800;
const ROWK = ROW_W / PHOTO.kimbap.w; // 띠 폭 800 — 1.06배로 커져도 글자 안전선 x 65~920 안(가운데 492)
const BOARDCAM: Cam = { x: PHOTO.board.x + PHOTO.board.w / 2, y: PHOTO.board.y + PHOTO.board.h / 2, s: 1000 / PHOTO.board.w, cy: 531 }; // 메뉴판이 폭 1000으로 — 사진 위 끝이 화면 위 끝에 닿아 검은 띠가 없다(첫 컷 판정 v1 「위쪽 1/4이 검다」)
const lerpCam = (a: Cam, b: Cam, u: number): Cam => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, s: a.s * Math.pow(b.s / a.s, u), cy: a.cy + (b.cy - a.cy) * u });
const CamImg: React.FC<{ src: string; cam: Cam; clip?: string; opacity?: number }> = ({ src, cam, clip, opacity = 1 }) => (
  <AbsoluteFill style={{ overflow: 'hidden', clipPath: clip, opacity }}>
    <Img src={staticFile(src)} style={{ position: 'absolute', left: 0, top: 0, width: PHOTO.w, height: PHOTO.h, transformOrigin: '0 0', transform: `translate(${540 - cam.x * cam.s}px, ${cam.cy - cam.y * cam.s}px) scale(${cam.s})` }} />
  </AbsoluteFill>
);

/** 김밥 줄 띠 — 사진의 그 줄만 잘라 폭 1000으로(ROWCAM과 같은 배율 · 같은 자리). */
const ROW_H = PHOTO.kimbap.h * ROWK;
const RowStrip: React.FC<{ src: string; top: number; a: number; label: string; good?: boolean; ring?: number }> = ({ src, top, a, label, good = false, ring = 0 }) => (
  <div style={{ position: 'absolute', left: 492 - ROW_W / 2, top: top + (1 - a) * 20, opacity: a }}>
    <div style={{ fontFamily: KO, fontSize: 40, fontWeight: 800, letterSpacing: '-0.03em', color: good ? BUTTER : WHITE, marginBottom: 10, textShadow: '0 2px 12px rgba(0,0,0,0.8)' }}>{label}</div>
    <div style={{ width: ROW_W, height: ROW_H, borderRadius: 16, overflow: 'hidden', position: 'relative', boxShadow: '0 10px 30px rgba(0,0,0,0.55)', outline: good ? `7px solid ${BUTTER}` : '3px solid rgba(255,255,255,0.55)' }}>
      <Img src={staticFile(src)} style={{ position: 'absolute', left: -PHOTO.kimbap.x * ROWK, top: -PHOTO.kimbap.y * ROWK, width: PHOTO.w * ROWK, height: PHOTO.h * ROWK }} />
      {/* 값 자리(줄의 오른쪽 40%)에 버터 동그라미 */}
      {ring > 0 && <div style={{ position: 'absolute', left: ROW_W * 0.59, top: 8, width: ROW_W * 0.392, height: ROW_H - 16, borderRadius: 999, border: `8px solid ${BUTTER}`, opacity: ring, transform: `scale(${1.08 - 0.08 * ring})` }} />}
    </div>
  </div>
);

/** ① 결과 먼저 — 화면 가득한 흐린 분식집 사진 위로 선이 0.4초에 밀리며 선명해지고(같은 자리 · 같은 크기), 곧바로 메뉴판 김밥 줄로 다가가
 * 줄이기 전 원래 사진의 같은 줄(3,500)과 AI가 키운 줄(3,900)을 화면 가득 위아래로 세운다(장면 심사 v1 답 4). */
export const Hook: React.FC<{ t: number; bare?: boolean }> = ({ t, bare = false }) => {
  const p = interpolate(t, [T.wipe, T.wipe + 0.4], [0, 1], { ...clamp, easing: IN_OUT });
  const u = interpolate(t, [T.zoom, T.zoom + 0.5], [0, 1], { ...clamp, easing: IN_OUT });
  const cam = lerpCam(FULLCAM, BOARDCAM, u);
  const st = appear(t, T.strips, 0.25);
  // 띠 둘의 자리 — 본편은 제목 아래(위 띠 라벨 560부터), 심사용은 화면 가운데
  const top1 = bare ? 960 - ROW_H - 85 : 560;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <CamImg src="img/sharp.png" cam={cam} opacity={1 - 0.9 * st} />
      <CamImg src="img/blur.jpg" cam={cam} clip={`inset(0 0 0 ${p * 100}%)`} opacity={1 - 0.9 * st} />
      {p > 0.005 && p < 0.995 && <div style={{ position: 'absolute', left: p * 1080 - 4, top: 0, width: 8, height: 1920, backgroundColor: WHITE, boxShadow: '0 0 22px rgba(0,0,0,0.5)' }} />}
      {!bare && <TopShade solid={330} fade={520} />}
      {st > 0 && (
        <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + 0.06 * interpolate(t, [T.strips, T.o1], [0, 1], clamp)})`, transformOrigin: `492px ${top1 + ROW_H + 85 + 40 + ROW_H / 2}px` }}>
          <RowStrip src="img/orig.png" top={top1} a={st} label="줄이기 전 원래 사진" />
          <RowStrip src="img/sharp.png" top={top1 + ROW_H + 85} a={appear(t, T.strips + 0.12, 0.25)} label="AI로 4배 키운 사진" good ring={appear(t, T.kimbap, 0.2)} />
        </div>
      )}
      {!bare && (
        <Big t={t} at={T.kimbap + 0.15} top={1190} left={0} size={120}>
          <div style={{ width: 1080, textAlign: 'center' }}>
            3,500<Arrow />
            <Gold>3,900</Gold>
          </div>
        </Big>
      )}
      {!bare && (
        <Big t={t} at={0.1} top={286} size={80}>
          흐린 사진 <Gold>4배</Gold> 키웠더니
        </Big>
      )}
      {!bare && (
        <Big t={t} at={T.kimbap} top={382} size={92}>
          김밥 값이 <Gold>올랐다</Gold>?!
        </Big>
      )}
      {!bare && (
        <Small t={t} at={0} out={T.strips} top={1300} size={46} color={WHITE} pill>
          가로 135픽셀 흐린 사진
          <Arrow />
          <span style={{ color: BUTTER }}>AI로 4배</span>
        </Small>
      )}
    </AbsoluteFill>
  );
};

/** ② 한 문장 — 몽글이가 탁자 위 흐린 사진 카드를 실눈으로 들여다보다 땀방울(Omni o1). */
const OneLine: React.FC<{ vid: string; from: number; clip?: boolean }> = ({ vid, from, clip = false }) => {
  const t = useCurrentFrame() / FPS + T.o1;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid={vid} from={from} zoom={1.1 + 0.06 * interpolate(t, [T.o1, T.use], [0, 1], clamp)} ox={560} oy={1260} />
      <TopShade solid={640} fade={900} />
      <Big t={t} at={T.o1 + 0.06} top={292} size={80}>
        칸딘스키라는
      </Big>
      <Big t={t} at={T.free} top={386} size={96}>
        <Gold>무료</Gold> 도구
      </Big>
      <Small t={t} at={T.o1 + 0.3} top={506} size={40} color={SOFT}>
        Kandinsky ImageSR 2.0 · <span style={{ color: WHITE }}>사진 키우는 AI</span>
      </Small>
      <Small t={t} at={T.noinst} top={566} size={48} color={WHITE}>
        설치도 로그인도 없이 웹에서
      </Small>
      {clip && <AiBadge top={652} />}
    </AbsoluteFill>
  );
};

/** ③ 쓰는 법 — 실제 녹화: 열고 「Upload」로 사진을 올리고 → 「Upscale ×4」를 누르고 → 몇 초 뒤 결과(막대가 선 비교 화면). */
const RUN_K = 830 / REC.run.w; // 단추 둘레를 1.32배로(이해 시험 Y92 r1 「단추 글자가 작다」)
const Use: React.FC<{ t: number; clip?: boolean }> = ({ t, clip = false }) => {
  const ku = 760 / REC.upload.w;
  const kw = 855 / REC.wait.w;
  // 클립 판은 제목 아래에 안전 자막 한 줄을 두고 올리기 카드를 40px 내린다(카드 높이를 줄여 아래 주소 칸과 띄움)
  const upTop = clip ? 560 : 520;
  const upH = clip ? 600 : 640;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {clip && <SafeNote top={494} o={appear(t, T.use + 0.05, 0.25)} />}
      {inWin(t, T.use, T.wait) && (
        <>
          <Big t={t} at={T.use + 0.06} top={286} size={84} out={T.wait}>
            사진 올리고
          </Big>
          <Big t={t} at={T.run} top={384} size={92} out={T.wait}>
            <Gold>Upscale ×4</Gold> 한 번
          </Big>
        </>
      )}
      {inWin(t, T.use, T.feat) && (
        <>
          <Small t={t} at={T.use + 0.1} top={1176} size={40} color={BUTTER}>
            들어가는 주소
          </Small>
          {/* 주소 칸 — 이해 시험 r2 s · G 「주소가 작아 일부만 읽음」으로 세 줄 · 44px */}
          <div style={{ position: 'absolute', left: 65, top: 1232, width: 855, height: 192, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.16)', opacity: appear(t, T.use + 0.15, 0.25), display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontFamily: KO, fontSize: 50, fontWeight: 800, letterSpacing: '-0.01em', lineHeight: 1.2, color: WHITE }}>
            <div>huggingface.co/spaces/</div>
            <div>kandinskylab/</div>
            <div>Kandinsky-ImageSR-2.0-Demo</div>
          </div>
        </>
      )}
      {inWin(t, T.use, T.run) && (
        <Card w={760} h={upH} style={{ left: 160, top: upTop + (1 - appear(t, T.use, 0.25)) * 30, opacity: appear(t, T.use, 0.25) }}>
          {/* 장 0~56(3.2초)에서 올리기 둘레 — 1.0초부터 2배로 */}
          <div style={{ position: 'absolute', left: 0, top: -560 * ku }}>
            <OffthreadVideo src={staticFile(REC.upload.src)} muted playbackRate={2} trimBefore={F(1.0)} style={{ width: 760, height: REC.upload.h * ku }} />
            <Box p={appear(t, T.use + 0.2, 0.25)} k={ku} r={REC.upload.upload} pad={4} />
            <Tap t={t} at={T.use + 0.45} x={(REC.upload.upload.x + REC.upload.upload.w / 2) * ku} y={(REC.upload.upload.y + REC.upload.upload.h / 2) * ku} />
          </div>
        </Card>
      )}
      {inWin(t, T.run, T.wait) && (
        <Card w={830} h={REC.run.h * RUN_K} style={{ left: 77, top: 670 - 50 * interpolate(t, [T.run, T.wait], [0, 1], { ...clamp, easing: IN_OUT }), transform: `scale(${1 + 0.03 * interpolate(t, [T.run, T.wait], [0, 1], clamp)})` }}>
          <OffthreadVideo src={staticFile(REC.run.src)} muted playbackRate={1} style={{ width: 830, height: REC.run.h * RUN_K }} />
          <Box p={appear(t, T.run + 0.1, 0.25)} k={RUN_K} r={REC.run.btn} pad={2} />
          <Tap t={t} at={T.tap} x={415} y={(REC.run.btn.y + REC.run.btn.h / 2) * RUN_K} />
        </Card>
      )}
      {inWin(t, T.wait, T.feat) && (
        <>
          <Big t={t} at={T.wait} top={286} size={84}>
            <Gold>몇 초</Gold> 만에
          </Big>
          <Big t={t} at={T.wait + 0.55} top={384} size={84}>
            선명한 사진 도착
          </Big>
          {/* 누르고 3.9초 뒤 결과(실제 시간) — 칸(1.49초)에 맞춰 3.2배로 */}
          <Card w={855} h={REC.wait.h * kw} style={{ left: 65, top: 560 + (1 - appear(t, T.wait, 0.25)) * 30, opacity: appear(t, T.wait, 0.25) }}>
            <OffthreadVideo src={staticFile(REC.wait.src)} muted playbackRate={3.2} style={{ width: 855, height: REC.wait.h * kw }} />
          </Card>
        </>
      )}
    </AbsoluteFill>
  );
};

/** ④ 기능 셋 — ① 크기(×1 · ×2 · ×4 단추 녹화 + 넣은 사진과 결과의 실제 크기) ② 막대 끌기(비교 화면 녹화) ③ 창의성 막대(4 → 8 녹화). 칸마다 구도를 바꾼다(흠 장부 #50). */
const Feat: React.FC<{ t: number }> = ({ t }) => {
  const ks = 855 / REC.scale.w;
  const kd = 880 / REC.drag.h; // 카드 높이 880
  const kc = 830 / REC.crea.w;
  const Label: React.FC<{ n: string; at: number; children: React.ReactNode }> = ({ n, at, children }) => (
    <Big t={t} at={at} top={286} size={84}>
      <span style={{ color: BUTTER, marginRight: 22 }}>{n}</span>
      {children}
    </Big>
  );
  // 실제 크기 견줌 — 넣은 사진 135×181과 결과 540×724를 같은 배율(0.62)로
  const SZ = 0.62;
  const a1 = appear(t, T.feat + 0.35, 0.25);
  const a2 = appear(t, T.feat + 0.6, 0.3);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {inWin(t, T.feat, T.drag) && (
        <>
          <Label n="①" at={T.feat + 0.05}>
            크기 고르기
          </Label>
          <Big t={t} at={T.feat + 0.2} top={384} size={72} color={SOFT}>
            ×1 · ×2 · <Gold>×4</Gold>
          </Big>
          <Card w={855} h={REC.scale.h * ks} style={{ left: 65, top: 520 }}>
            <OffthreadVideo src={staticFile(REC.scale.src)} muted playbackRate={1.6} trimBefore={F(0.25)} style={{ width: 855, height: REC.scale.h * ks }} />
            <Box p={appear(t, T.feat + 0.5, 0.2)} k={ks} r={{ x: REC.scale.btn[2].x, y: REC.scale.btn[2].y, w: REC.scale.bw, h: REC.scale.bh }} pad={3} />
          </Card>
          {/* 넣은 사진과 결과 — 같은 배율로 놓아 네 배를 눈으로 */}
          <div style={{ position: 'absolute', left: 230, top: 1290 - 181 * SZ, opacity: a1 }}>
            <div style={{ width: 135 * SZ * 4 * 0.25, height: 181 * SZ, overflow: 'hidden', borderRadius: 6, outline: '3px solid rgba(255,255,255,0.6)' }}>
              <Img src={staticFile('img/blur.jpg')} style={{ width: 135 * SZ, height: 181 * SZ }} />
            </div>
            <div style={{ marginTop: 10, fontFamily: KO, fontSize: 34, fontWeight: 800, color: WHITE }}>135×181</div>
          </div>
          <div style={{ position: 'absolute', left: 420, top: 1290 - 181 * SZ * 4 + (1 - a2) * 20, opacity: a2 }}>
            <div style={{ width: 540 * SZ, height: 724 * SZ, overflow: 'hidden', borderRadius: 10, outline: `6px solid ${BUTTER}`, boxShadow: '0 10px 30px rgba(0,0,0,0.55)' }}>
              <Img src={staticFile('img/sharp.png')} style={{ width: 540 * SZ, height: 724 * SZ }} />
            </div>
            <div style={{ marginTop: 10, fontFamily: KO, fontSize: 34, fontWeight: 800, color: BUTTER }}>540×724 · 가로세로 네 배</div>
          </div>
        </>
      )}
      {inWin(t, T.drag, T.crea) && (
        <>
          <Label n="②" at={T.drag + 0.05}>
            막대로 전후 비교
          </Label>
          <Card w={REC.drag.w * kd} h={REC.drag.h * kd} style={{ left: (1080 - REC.drag.w * kd) / 2, top: 480, transform: `scale(${1 + 0.04 * interpolate(t, [T.drag, T.crea], [0, 1], clamp)})` }}>
            <OffthreadVideo src={staticFile(REC.drag.src)} muted playbackRate={REC.drag.dur / (T.crea - T.drag)} style={{ width: REC.drag.w * kd, height: REC.drag.h * kd }} />
          </Card>
          <Small t={t} at={T.drag + 0.15} top={500} left={205} size={44} color={WHITE} pill>
            전 · 넣은 사진
          </Small>
          <Small t={t} at={T.drag + 0.25} top={500} left={600} size={44} color={BUTTER} pill>
            후 · AI 결과
          </Small>
        </>
      )}
      {inWin(t, T.crea, T.twist) && (
        <>
          <Label n="③" at={T.crea + 0.05}>
            창의성 고르기
          </Label>
          <Big t={t} at={T.crea + 0.15} top={384} size={66}>
            AI가 <Gold>새로 그려 넣는</Gold> 정도
          </Big>
          <Card w={830} h={REC.crea.h * kc} style={{ left: 77, top: 680 - 70 * interpolate(t, [T.crea, T.twist], [0, 1], { ...clamp, easing: IN_OUT }), transform: `scale(${1 + 0.03 * interpolate(t, [T.crea, T.twist], [0, 1], clamp)})` }}>
            {/* 막대가 움직이는 0.1~1.45초만 칸 길이에 맞춰 늘려 튼다(올리기 전 검사 정지 13.5~15초) */}
            <OffthreadVideo src={staticFile(REC.crea.src)} muted trimBefore={3} playbackRate={1.35 / (T.twist - T.crea - 0.05)} style={{ width: 830, height: REC.crea.h * kc }} />
            <Box p={appear(t, T.crea + 0.15, 0.2)} k={kc} r={REC.crea.bar} pad={4} />
          </Card>
          <Small t={t} at={T.crea + 0.3} top={960} left={90} size={48} color={WHITE}>
            <Arrow flip />
            그대로
          </Small>
          <Small t={t} at={T.crea + 0.45} top={960} left={530} size={48} color={BUTTER}>
            많이 그려 넣음
            <Arrow />
          </Small>
          <Small t={t} at={T.crea + 0.6} top={1050} left={0} size={40} color={SOFT}>
            <div style={{ width: 1080, textAlign: 'center' }}>숫자가 클수록 더 그려 넣어요 · 처음엔 4</div>
          </Small>
        </>
      )}
    </AbsoluteFill>
  );
};

/** ⑤ 까닭 — 메뉴판 전체를 줄이기 전 원래 사진과 AI가 키운 사진으로 나란히: 값 하나만이 아니라 메뉴 이름도 뭉개졌다. */
const B = PHOTO.board;
const BW = 390;
const BK = BW / B.w;
const BH = B.h * BK;
const Board: React.FC<{ src: string; left: number; top: number; a: number; label: string; good?: boolean }> = ({ src, left, top, a, label, good = false }) => (
  <div style={{ position: 'absolute', left, top: top + (1 - a) * 24, opacity: a }}>
    <div style={{ fontFamily: KO, fontSize: 40, fontWeight: 800, letterSpacing: '-0.03em', color: good ? BUTTER : WHITE, marginBottom: 12 }}>{label}</div>
    <div style={{ width: BW, height: BH, borderRadius: 16, overflow: 'hidden', position: 'relative', boxShadow: '0 10px 30px rgba(0,0,0,0.55)', outline: good ? `7px solid ${BUTTER}` : '3px solid rgba(255,255,255,0.55)' }}>
      <Img src={staticFile(src)} style={{ position: 'absolute', left: -B.x * BK, top: -B.y * BK, width: PHOTO.w * BK, height: PHOTO.h * BK }} />
    </div>
  </div>
);
const Twist: React.FC<{ t: number }> = ({ t }) => {
  const push = interpolate(t, [T.twist, T.react], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Big t={t} at={T.twist + 0.05} top={286} size={80}>
        사진은 선명해졌는데
      </Big>
      <Big t={t} at={T.blurtext} top={382} size={88}>
        흐린 <Gold>글자는 지어냈어요</Gold>
      </Big>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + 0.05 * push})`, transformOrigin: '492px 820px' }}>
        <Board src="img/orig.png" left={88} top={560} a={appear(t, T.twist + 0.15, 0.25)} label="줄이기 전 원래 사진" />
        <Board src="img/sharp.png" left={503} top={560} a={appear(t, T.twist + 0.4, 0.25)} label="AI가 키운 사진" good />
      </div>
      <Small t={t} at={T.blurtext + 0.2} top={1150} left={0} size={42} color={WHITE}>
        <div style={{ width: 1080, textAlign: 'center' }}>
          이름 글자가 뭉개지고 <Gold>값도 바뀌었어요</Gold>
        </div>
      </Small>
    </AbsoluteFill>
  );
};

/** ⑥ 반응 — 몽글이 눈이 동그래지며 놀란다(Omni m1). 위에 「흐린 글자는 AI가 지어낸다」. */
const React_: React.FC<{ vid?: string; still?: string; from: number; clip?: boolean }> = ({ vid, still, from, clip = false }) => {
  const t = useCurrentFrame() / FPS + T.react;
  const z = 1.18 + 0.06 * interpolate(t, [T.react, T.again], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {vid ? (
        <Shot vid={vid} from={from} zoom={z} ox={620} oy={1200} />
      ) : (
        <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: '620px 1200px' }}>
          <Img src={staticFile(still ?? 'img/i_rev.jpg')} style={{ width: 1080, height: 1920 }} />
        </AbsoluteFill>
      )}
      <TopShade solid={520} fade={760} />
      <Big t={t} at={T.react + 0.02} top={296} size={84}>
        값 · 이름은
      </Big>
      <Big t={t} at={T.orig} top={394} size={96}>
        <Gold>원래 사진</Gold>과 견주기
      </Big>
      <Small t={t} at={T.orig + 0.5} top={532} size={46} color={WHITE}>
        흐려서 안 읽히던 글자는 믿지 않기
      </Small>
      {clip && <AiBadge top={614} />}
    </AbsoluteFill>
  );
};

/** ⑦ 전후를 다시 크게 — 같은 자리에서 막대가 오가며 흐린 쪽 · 선명한 쪽을 견준다(끝 앞 가장 센 장면). */
const Again: React.FC<{ t: number }> = ({ t }) => {
  const u = interpolate(t, [T.again, T.cta], [0, 1], clamp);
  // 0.08 → 0.92 → 0.5 로 오간다
  const p = u < 0.55 ? interpolate(u, [0, 0.55], [0.06, 0.94], { ...clamp, easing: IN_OUT }) : interpolate(u, [0.55, 1], [0.94, 0.5], { ...clamp, easing: IN_OUT });
  const zoom = 1.04 + 0.1 * u;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Split p={p} zoom={zoom} ox={540} oy={1300} />
      <TopShade solid={420} fade={600} />
      <Big t={t} at={T.again + 0.03} top={290} size={84}>
        작고 흐린 사진도
      </Big>
      <Big t={t} at={T.again + 0.5} top={386} size={96} color={BUTTER}>
        4배 크고 선명하게
      </Big>
      <Small t={t} at={T.again + 0.2} top={1300} left={70} size={46} color={BUTTER} pill>
        선명 · 결과
      </Small>
      <Small t={t} at={T.again + 0.2} top={1300} left={590} size={46} color={WHITE} pill>
        흐림 · 넣은 사진
      </Small>
    </AbsoluteFill>
  );
};

/** ⑧ 자료 안내 — 선명해진 사진이 천천히 다가가는 위에 받는 것 쪽지와 자료 PDF 첫 장. */
const NOTE = ['글자가 바뀌는 크기', '창의성 고르는 법', '결과 저장하는 길'];
/** 클립 판 쪽지 — 말 「무료 도구 주소랑 숫자가 틀리는 함정은」에 맞춘다. */
const NOTE_CLIP = ['무료 도구 여는 주소', '숫자가 틀리는 크기', '원래 사진과 견주는 법'];
const Cta: React.FC<{ ending: Ending_ }> = ({ ending }) => {
  const t = useCurrentFrame() / FPS + T.cta;
  const isClip = ending === 'clip';
  const len = lenOf(ending);
  const end = len - ENDING_SECONDS;
  const note = appear(t, T.cta + 0.3, 0.3);
  const word = isClip ? TCLIP.word : ending === 'post' ? TG.word : T.word;
  const arrow = isClip ? appear(t, word + 0.08, 0.25) : 0;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {/* 몽글이가 선명한 사진 카드 옆에서 통통(Omni e1) — 전후 다시 칸과 같은 사진이 잇달아 서지 않게(올리기 전 검사 「같은 구도@22.92」) */}
      <AbsoluteFill style={{ transform: 'translateY(300px)' }}>
        {PICK.end.vid ? (
          <Shot vid={PICK.end.vid} from={PICK.end.from} zoom={1 + 0.04 * interpolate(t, [T.cta, end], [0, 1], clamp)} ox={540} oy={1150} />
        ) : (
          <AbsoluteFill style={{ transform: `scale(${1 + 0.04 * interpolate(t, [T.cta, end], [0, 1], clamp)})`, transformOrigin: '540px 1150px' }}>
            <Img src={staticFile(PICK.end.still ?? 'img/i_end.jpg')} style={{ width: 1080, height: 1920 }} />
          </AbsoluteFill>
        )}
      </AbsoluteFill>
      {/* 위 300px은 영상을 내려 빈 자리 — 420px까지 막힌 검정으로 이음매를 덮는다 */}
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(10,10,10,1) 0, rgba(10,10,10,1) 420px, rgba(10,10,10,0.82) 900px, rgba(10,10,10,0) 1180px)' }} />
      <Big t={t} at={T.cta + 0.05} top={286} size={72}>
        {isClip ? '도구 주소와 숫자 함정' : '글자 있는 사진 맡기는 법'}
      </Big>
      <Big t={t} at={word} top={382} size={88}>
        {isClip ? (
          <>
            <Gold>아래 블로그</Gold>에 정리
          </>
        ) : ending === 'post' ? (
          <>
            <Gold>게시글</Gold>에 적어 뒀어요
          </>
        ) : (
          <>
            댓글에 <Gold>「선명」</Gold> 남기면
          </>
        )}
      </Big>
      <div style={{ position: 'absolute', left: LEFT, top: 540 + (1 - note) * 20, opacity: note }}>
        <div style={{ fontFamily: KO, fontSize: 34, fontWeight: 700, letterSpacing: '-0.02em', color: SOFT }}>{isClip ? '블로그에 정리한 것' : ending === 'post' ? '게시글의 자료 주소에 담은 것' : 'DM으로 받는 PDF'}</div>
        <div style={{ marginTop: 10, fontFamily: KO, fontSize: 50, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.3, color: WHITE, whiteSpace: 'nowrap', textShadow: '0 2px 18px rgba(0,0,0,0.6)' }}>
          {(isClip ? NOTE_CLIP : NOTE).map((l) => (
            <div key={l}>{l}</div>
          ))}
        </div>
      </div>
      <div style={{ position: 'absolute', left: 660, top: 520 + (1 - note) * 30, opacity: note, transform: 'rotate(4deg)', width: 250, height: 444, borderRadius: 10, overflow: 'hidden', boxShadow: '0 14px 40px rgba(0,0,0,0.6)', outline: '2px solid rgba(255,255,255,0.5)' }}>
        <Img src={staticFile('img/pdf1.png')} style={{ width: 250, height: 444 }} />
      </div>
      {isClip && <AiBadge top={992} />}
      {isClip && arrow > 0 && (
        <div style={{ position: 'absolute', left: '50%', top: 1068 + (1 - arrow) * 14, transform: 'translateX(-50%)', opacity: arrow, padding: '13px 26px', borderRadius: 999, backgroundColor: INK, border: `2px solid ${BUTTER}`, fontFamily: KO, fontSize: 31, fontWeight: 800, letterSpacing: '-0.03em', color: BUTTER, whiteSpace: 'nowrap', boxShadow: '0 10px 26px rgba(10,10,10,0.35)', display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 4v14m0 0l-6-6m6 6l6-6" stroke={BUTTER} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>아래 블로그 버튼에서 바로 보기</span>
        </div>
      )}
    </AbsoluteFill>
  );
};

/** SYNK SHIFT 네이버 클립 전용 고정 엔딩(2.2초) — Ending.tsx 원천을 건드리지 않고 같은 A 틀로 닫는다(회차 3 · 4와 같은 칸). */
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

/** 고른 몽글이 판(영상칸/받음에서 띠로 보고 고른 것을 remotion/public/vid/<이름>.mp4로 넣었다)과 쓰기 시작하는 초. m1이 없으면 시작 그림(i_rev)을 정지로 쓴다. */
export const PICK: { one: { vid: string; from: number }; react: { vid?: string; still?: string; from: number }; end: { vid?: string; still?: string; from: number } } = {
  one: { vid: 'o1.mp4', from: 0.35 },
  react: { vid: 'm1.mp4', from: 0.6 }, // m1_a(12-01 12:53 unmet23) — 입이 「오」로 열리고 땀방울. m1b_a보다 입이 처음부터 깔끔
  end: { vid: 'e1.mp4', from: 0.3 }, // e1_a(12-01 13:02 unmet23) — 웃는 눈 · 볼터치로 두 번 통통. e1b_a보다 뛰는 모양이 분명
};

export const Film: React.FC<{ bgm?: boolean; voice?: boolean; ending?: Ending_ }> = ({ bgm = true, voice = true, ending = 'dm' }) => {
  const t = useCurrentFrame() / FPS;
  const isClip = ending === 'clip';
  const len = lenOf(ending);
  const end = len - ENDING_SECONDS;
  const vo = VO.map((v) => (v.id === 'P2' && isClip ? { ...v, id: 'P2CLIP' } : v.id === 'P2' && ending === 'post' ? { ...v, id: 'P2G', at: P2G_AT } : v));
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
      <Sequence from={F(T.cta)} durationInFrames={F(end) - F(T.cta)} name="자료 안내">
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

/** 핵심 장면만(장면 심사용 · 제목 없이) — 흐린 분식집 사진이 선명해지자마자 김밥 줄로 다가가 원래 사진의 같은 줄(3,500)과 AI가 키운 줄(3,900)을 세운다(소리째). */
export const SCENE_LEN = 3.6;
export const Scene: React.FC = () => {
  const t = useCurrentFrame() / FPS;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Hook t={t} bare />
      <Sequence from={F(0.15)} name="말 P1">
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
