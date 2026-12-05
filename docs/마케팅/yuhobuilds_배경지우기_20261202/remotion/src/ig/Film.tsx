// 「나눔할 신발 사진, 배경만 지우기 — BRIA RMBG 3.0」 본편 — 완전 초보 개편 세 번째 도구 소개 편(장부 Y100, 12-02 15시 회차).
// 몽글이는 Omni 1.2 Flash 샷(영상칸/), 나머지는 범수 보이스오버와 실제 도구 화면 · 도구가 내려 준 그림 그대로다(투명한 자리에 노란 바탕만 깔았다).
// 화면 결: 위 큰 글자가 곧 말 · 검정 · 흰 + 버터 한 색 · SUIT 하나. 안전 영역 x 65~920 · y 269~1428. 끝 2.2초는 고정 엔딩(tools/편틀).
import React from 'react';
import { Audio } from '@remotion/media';
import { AbsoluteFill, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { KO } from '../lib/fonts';
import { Ending, ENDING_SECONDS } from '../lib/Ending';
import { clamp, IN_OUT, OUT } from '../lib/motion';
import { HAND } from './hand';
import { BGM, LEN, LEN_CLIP, LEN_POST, P2CLIP_AT, P2G_AT, PH, PX, REC, SFX, SFX_END, T, TCLIP, TG, VO } from './timeline';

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
const SOFT = 'rgba(255,255,255,0.8)';
const LEFT = 79;
const MASTER = 0.8;

const inWin = (t: number, a: number, b: number) => t >= a && t < b;
const appear = (t: number, a: number, len = 0.22) => interpolate(t, [a, a + len], [0, 1], { ...clamp, easing: OUT });

// ───────────────────────── 부품 ─────────────────────────

/** 큰 머리 글 — GPT 이미지로 그린 손글씨(public/hand). h는 글자 높이, 폭이 maxW를 넘으면 줄인다. 들어올 때 한 번 튀어 오른다. */
const Hand: React.FC<{ t: number; at: number; n: string; top: number; left?: number; h?: number; color?: 'ink' | 'white' | 'butter'; out?: number; center?: boolean; maxW?: number; style?: React.CSSProperties }> = ({ t, at, n, top, left = LEFT - 6, h = 104, color = 'ink', out, center = false, maxW = 846, style }) => {
  const [w0, h0] = HAND[n];
  const k = Math.min(h / h0, maxW / w0);
  const a = interpolate(t, [at, at + 0.12], [0, 1], clamp) * (out ? interpolate(t, [out - 0.06, out], [1, 0], clamp) : 1);
  if (a <= 0) return null;
  const pop = interpolate(t, [at, at + 0.1, at + 0.24], [0.86, 1.05, 1], clamp);
  const w = w0 * k;
  return (
    <Img
      src={staticFile(`hand/${n}_${color}.png`)}
      style={{ position: 'absolute', left: center ? 492 - w / 2 : left, top: top + (h - h0 * k) / 2, width: w, height: h0 * k, opacity: a, transform: `scale(${pop})`, transformOrigin: center ? '50% 60%' : '0% 60%', filter: color === 'ink' ? undefined : 'drop-shadow(0 4px 14px rgba(10,10,10,0.55))', ...style }}
    />
  );
};

const Small: React.FC<{ t: number; at: number; top: number; left?: number; size?: number; color?: string; out?: number; pill?: boolean; children: React.ReactNode }> = ({ t, at, top, left = LEFT, size = 42, color = SOFT, out, pill = false, children }) => {
  const p = appear(t, at) * (out ? interpolate(t, [out - 0.08, out], [1, 0], clamp) : 1);
  if (p <= 0) return null;
  return (
    <div style={{ position: 'absolute', left, top: top + (1 - appear(t, at)) * 14, opacity: p, fontFamily: KO, fontSize: size, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.2, color, whiteSpace: 'nowrap', ...(pill ? { padding: '10px 22px', borderRadius: 14, backgroundColor: 'rgba(10,10,10,0.78)' } : {}) }}>
      {children}
    </div>
  );
};

const TopShade: React.FC<{ solid: number; fade: number; o?: number }> = ({ solid, fade, o = 1 }) => (
  <div style={{ position: 'absolute', inset: 0, opacity: o, background: `linear-gradient(180deg, rgba(10,10,10,0.92) 0, rgba(10,10,10,0.84) ${solid}px, rgba(10,10,10,0) ${fade}px)` }} />
);

/** SYNK SHIFT 네이버 클립 판 — 몽글이 칸의 AI 캐릭터 배지(우상단 안전 영역) · 실제 화면 위 안전 자막 · 엔딩 머리 줄. */
const AiBadge: React.FC<{ top?: number }> = ({ top = 480 }) => (
  <div style={{ position: 'absolute', right: 168, top, padding: '8px 18px', borderRadius: 999, backgroundColor: 'rgba(10,10,10,0.74)', border: '1px solid rgba(255,255,255,0.28)', fontFamily: KO, fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.15, color: WHITE, whiteSpace: 'nowrap' }}>
    AI 캐릭터(가상인물)
  </div>
);

const SafeNote: React.FC<{ top: number; o?: number }> = ({ top, o = 1 }) => (
  <div style={{ position: 'absolute', left: LEFT, top, opacity: o, padding: '10px 20px', borderRadius: 12, backgroundColor: 'rgba(10,10,10,0.86)', fontFamily: KO, fontSize: 27, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.2, color: WHITE, whiteSpace: 'nowrap' }}>
    ※ 가상 예시 사진 · 사람 얼굴과 개인정보는 가리고 사용
  </div>
);

const ShiftTag: React.FC<{ o?: number }> = ({ o = 1 }) => (
  <div style={{ position: 'absolute', left: 84, top: 286, opacity: o, fontFamily: KO, fontSize: 34, fontWeight: 700, letterSpacing: '0.01em', lineHeight: 1.2, color: WHITE, whiteSpace: 'nowrap' }}>
    SYNK SHIFT<span style={{ fontWeight: 500, opacity: 0.7, marginLeft: 16 }}>AI 실전교육</span>
  </div>
);

/** 몽글이 Omni 샷(720×1280을 화면 가득). 받은 판이 없으면 시작 그림을 쓴다. */
const Shot: React.FC<{ vid?: string; still: string; rate?: number; from?: number; zoom?: number; ox?: number; oy?: number }> = ({ vid, still, rate = 1, from = 0, zoom = 1, ox = 540, oy = 1150 }) => (
  <AbsoluteFill style={{ transform: `scale(${zoom})`, transformOrigin: `${ox}px ${oy}px` }}>
    {vid ? <OffthreadVideo src={staticFile(`vid/${vid}`)} muted playbackRate={rate} trimBefore={Math.round(from * FPS)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Img src={staticFile(still)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
  </AbsoluteFill>
);

/** 실제 화면 카드 — 도구 화면이 밝아 그림자만. */
const Card: React.FC<{ w: number; h: number; style?: React.CSSProperties; children?: React.ReactNode }> = ({ w, h, style, children }) => (
  <div style={{ position: 'absolute', width: w, height: h, overflow: 'hidden', borderRadius: 22, backgroundColor: '#f6f5fb', boxShadow: '0 14px 44px rgba(0,0,0,0.6)', ...style }}>{children}</div>
);

/** 원본 px 상자를 카드 안 자리로 — 버터 테. */
const Box: React.FC<{ p: number; k: number; r: { x: number; y: number; w: number; h: number }; pad?: number }> = ({ p, k, r, pad = 6 }) =>
  p <= 0 ? null : <div style={{ position: 'absolute', left: r.x * k - pad, top: r.y * k - pad, width: r.w * k + pad * 2, height: r.h * k + pad * 2, border: `9px solid ${BUTTER}`, borderRadius: 18, opacity: p, transform: `scale(${1.05 - 0.05 * p})` }} />;

/** 누르는 자리 — 손가락 끝 동그라미가 한 번 눌리고 퍼진다(커서는 화면에 찍히지 않아 편집에서 그린다 · 누른 자리는 events.json). */
const Tap: React.FC<{ t: number; at: number; x: number; y: number }> = ({ t, at, x, y }) => {
  const a = interpolate(t, [at - 0.25, at], [0, 1], clamp);
  const s = interpolate(t, [at, at + 0.35], [0, 1], { ...clamp, easing: OUT });
  if (a <= 0) return null;
  return (
    <>
      <div style={{ position: 'absolute', left: x - 36, top: y - 36, width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(10,10,10,0.6)', border: `5px solid ${WHITE}`, opacity: a * (1 - 0.4 * s), transform: `scale(${1 - 0.15 * s})` }} />
      {s > 0 && s < 1 && <div style={{ position: 'absolute', left: x - 36 - 40 * s, top: y - 36 - 40 * s, width: 72 + 80 * s, height: 72 + 80 * s, borderRadius: 999, border: `6px solid ${BUTTER}`, opacity: 1 - s }} />}
    </>
  );
};

/** 사진(1086×1448)을 카메라로 — (x, y) 사진 점이 화면 (540, cy)에 오고 s배. */
type Cam = { x: number; y: number; s: number; cy: number };
const lerpCam = (a: Cam, b: Cam, u: number): Cam => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, s: a.s * Math.pow(b.s / a.s, u), cy: a.cy + (b.cy - a.cy) * u });
const CamImg: React.FC<{ src: string; cam: Cam; w?: number; h?: number; clip?: string; opacity?: number }> = ({ src, cam, w = PH.w, h = PH.h, clip, opacity = 1 }) => (
  <AbsoluteFill style={{ overflow: 'hidden', clipPath: clip, opacity }}>
    <Img src={staticFile(src)} style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, transformOrigin: '0 0', transform: `translate(${540 - cam.x * cam.s}px, ${cam.cy - cam.y * cam.s}px) scale(${cam.s})` }} />
  </AbsoluteFill>
);

// ───────────────────────── 장면 ─────────────────────────

const HK = 1080 / PH.w;

/** ① 결과 먼저 — 빨래가 널린 방의 신발 사진에서 배경만 사라지고(0.6초) 빨래 건조대가 신발과 함께 노란 바탕에 남는다. */
export const Hook: React.FC<{ t: number; bare?: boolean }> = ({ t, bare = false }) => {
  const p = interpolate(t, [T.wipe, T.wipe + 0.5], [0, 1], { ...clamp, easing: IN_OUT });
  const s = 1 + 0.02 * interpolate(t, [T.wipe + 0.5, T.o1], [0, 1], clamp) + 0.1 * interpolate(t, [1.2, 1.4], [0, 1], { ...clamp, easing: OUT }); // 「배경만」에서 한 번 다가간다(위 끝을 붙잡아 제목에 안 겹친다)
  const pic = (src: string) => (
    <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, transformOrigin: '540px 0px', transform: `scale(${s})` }}>
      <Img src={staticFile(src)} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: PH.h * HK }} />
    </div>
  );
  return (
    <AbsoluteFill style={{ backgroundColor: BUTTER }}>
      <AbsoluteFill style={{ clipPath: `inset(0 ${(1 - p) * 100}% 0 0)` }}>{pic('img/room_cut.png')}</AbsoluteFill>
      {p < 1 && <AbsoluteFill style={{ clipPath: `inset(0 0 0 ${p * 100}%)`, backgroundColor: INK }}>{pic('img/room_before.jpg')}</AbsoluteFill>}
      {p > 0.005 && p < 0.995 && <div style={{ position: 'absolute', left: p * 1080 - 4, top: 0, width: 8, height: 1920, backgroundColor: WHITE, boxShadow: '0 0 22px rgba(0,0,0,0.5)' }} />}
      {!bare && <Hand t={t} at={-1} n="h1" top={282} h={138} color="ink" center maxW={840} />}
    </AbsoluteFill>
  );
};

/** ①-2 반응 — 몽글이가 양말을 뒤집어쓴 채 굳는다(Omni o1). 「양말까지 나눔할 뻔」. */
export const Sock: React.FC<{ vid?: string; from: number; clip?: boolean }> = ({ vid, from, clip = false }) => {
  const t = useCurrentFrame() / FPS + T.o1;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid={vid} still="img/i_sock.jpg" from={from} zoom={1.24 + 0.06 * interpolate(t, [T.o1, T.tool], [0, 1], clamp)} ox={540} oy={1180} />
      <Hand t={t} at={T.o1 + 0.05} n="h2" top={300} h={150} color="ink" center maxW={850} />
      {clip && <AiBadge top={486} />}
    </AbsoluteFill>
  );
};

/** ② 한 문장 — 도구의 실제 첫 화면(로그인 없이 연 PC 크롬). */
const Tool: React.FC<{ t: number }> = ({ t }) => {
  const k = 855 / 1080;
  return (
    <AbsoluteFill style={{ backgroundColor: BUTTER }}>
      <Hand t={t} at={T.tool + 0.03} n="o1" top={278} h={112} />
      <Hand t={t} at={T.free} n="o2" top={396} h={122} />
      <Card w={855} h={960 * k} style={{ left: 65, top: 556 + (1 - appear(t, T.tool, 0.25)) * 40, opacity: appear(t, T.tool, 0.25), transform: `scale(${1 + 0.035 * interpolate(t, [T.tool, T.use], [0, 1], clamp)})`, transformOrigin: '427px 200px' }}>
        <OffthreadVideo src={staticFile(REC.open.src)} muted style={{ width: 855, height: 1500 * k }} />
      </Card>
      <Small t={t} at={T.nolog} top={1352} size={54} color={INK}>
        로그인 없이 열고 바로 썼어요
      </Small>
    </AbsoluteFill>
  );
};

/** ③ 쓰는 법 — 실제 녹화(s1 · 로그인 없이): 사진을 올리고 → 단추를 누르고 → 13.9초 뒤 결과(막대를 끈다). */
const Use: React.FC<{ t: number; clip?: boolean }> = ({ t, clip = false }) => {
  // 클립 판은 손글씨 아래에 안전 자막 한 줄을 두고, 카드를 그만큼 내리며 조금 줄여 아래 주소와 겹치지 않게 한다
  const dy = clip ? 58 : 0;
  const uw = clip ? 560 : 600;
  const rw = clip ? 690 : 740;
  const ku = uw / REC.upload.w;
  const kr = 855 / REC.run.w;
  const kw = rw / REC.result.w;
  return (
    <AbsoluteFill style={{ backgroundColor: BUTTER }}>
      {inWin(t, T.use, T.wait) && (
        <>
          <Hand t={t} at={T.use + 0.03} n="u1" top={278} h={112} out={T.wait} />
          <Hand t={t} at={T.run} n="u2" top={396} h={118} out={T.wait} />
        </>
      )}
      {inWin(t, T.use, T.run) && (
        <Card w={uw} h={REC.upload.h * ku} style={{ left: 492 - uw / 2, top: 536 + dy + (1 - appear(t, T.use, 0.2)) * 30, opacity: appear(t, T.use, 0.2) }}>
          {t < T.use + 0.3 ? <OffthreadVideo src={staticFile('rec/ui_upA.mp4')} muted style={{ width: uw, height: REC.upload.h * ku }} /> : <OffthreadVideo src={staticFile('rec/ui_upB.mp4')} muted style={{ width: uw, height: REC.upload.h * ku }} />}
          <Box p={interpolate(t, [T.use, T.use + 0.12, T.use + 0.3, T.use + 0.4], [0, 1, 1, 0], clamp)} k={ku} r={REC.upload.box} pad={2} />
        </Card>
      )}
      {inWin(t, T.run, T.wait) && (
        <Card w={855} h={REC.run.h * kr} style={{ left: 65, top: 620 + dy, transform: `scale(${1 + 0.04 * interpolate(t, [T.run, T.wait], [0, 1], clamp)})` }}>
          <OffthreadVideo src={staticFile(REC.run.src)} muted playbackRate={1} style={{ width: 855, height: REC.run.h * kr }} />
          <Box p={appear(t, T.run + 0.08, 0.2)} k={kr} r={REC.run.btn} pad={4} />
          <Tap t={t} at={T.tap} x={427} y={(REC.run.btn.y + REC.run.btn.h / 2) * kr} />
        </Card>
      )}
      {inWin(t, T.wait, T.feat) && (
        <>
          <Hand t={t} at={T.wait} n="u3" top={278} h={108} />
          <Hand t={t} at={T.secs} n="u4" top={392} h={128} />
          <Card w={rw} h={REC.result.h * kw} style={{ left: 492 - rw / 2, top: 528 + dy + (1 - appear(t, T.wait, 0.25)) * 30, opacity: appear(t, T.wait, 0.25) }}>
            <OffthreadVideo src={staticFile(REC.result.src)} muted playbackRate={2.4} trimBefore={F(0.5)} style={{ width: rw, height: REC.result.h * kw }} />
          </Card>
        </>
      )}
      {clip && <SafeNote top={530} o={appear(t, T.use + 0.05, 0.25)} />}
      <Small t={t} at={T.use + 0.1} top={1272} size={38} color={INK}>
        들어가는 주소
      </Small>
      <Small t={t} at={T.use + 0.15} top={1318} size={46} color={INK}>
        huggingface.co/spaces/
        <br />
        briaai/BRIA-RMBG-3.0
      </Small>
    </AbsoluteFill>
  );
};

/** ④ 기능 — 털 인형: 귀 가까이에서 선이 밀리며 배경만 사라지고 털끝이 남는다 · 유리병: 전후를 나란히, 유리 속에 부엌이 남은 자리. */
const FURA: Cam = { x: 545, y: 700, s: 0.98, cy: 1180 };
const FURB: Cam = { x: 300, y: 210, s: 2.6, cy: 1010 };
const Fur: React.FC<{ t: number }> = ({ t }) => {
  const p = interpolate(t, [T.feat + 0.25, T.feat + 0.7], [0, 1], { ...clamp, easing: IN_OUT });
  const u = interpolate(t, [T.fur - 0.1, T.fur + 0.45], [0, 1], { ...clamp, easing: IN_OUT });
  const cam = lerpCam(FURA, FURB, u);
  const c2 = { ...cam, s: cam.s * (1 + 0.04 * interpolate(t, [T.feat, T.glass], [0, 1], clamp)) };
  return (
    <AbsoluteFill style={{ backgroundColor: BUTTER }}>
      <CamImg src="img/plush_before.jpg" w={PX.w} h={PX.h} cam={c2} clip={`inset(0 0 0 ${p * 100}%)`} opacity={p >= 1 ? 0 : 1} />
      <CamImg src="img/plush_cut.png" w={PX.w} h={PX.h} cam={c2} clip={`inset(0 ${(1 - p) * 100}% 0 0)`} />
      {p > 0.005 && p < 0.995 && <div style={{ position: 'absolute', left: p * 1080 - 4, top: 0, width: 8, height: 1920, backgroundColor: WHITE, boxShadow: '0 0 22px rgba(0,0,0,0.5)' }} />}
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 560, background: `linear-gradient(180deg, ${BUTTER} 0, ${BUTTER} 500px, rgba(245,196,69,0) 560px)` }} />
      <Hand t={t} at={T.feat + 0.03} n="f1" top={270} h={104} />
      <Hand t={t} at={T.fur} n="f2" top={382} h={112} />
    </AbsoluteFill>
  );
};
const GW = 380;
const GK = GW / 560; // 사진에서 유리병 둘레 560px 폭을 380으로
const GX = 255;
const GY = 150;
const GH = 1150 * GK;
const GlassCard: React.FC<{ src: string; left: number; a: number; label: string; children?: React.ReactNode }> = ({ src, left, a, label, children }) => (
  <div style={{ position: 'absolute', left, top: 526 + (1 - a) * 24, opacity: a }}>
    <div style={{ width: GW, height: GH, borderRadius: 18, overflow: 'hidden', position: 'relative', backgroundColor: WHITE, boxShadow: '0 12px 34px rgba(60,40,0,0.35)' }}>
      <Img src={staticFile(src)} style={{ position: 'absolute', left: -GX * GK, top: -GY * GK, width: PX.w * GK, height: PX.h * GK }} />
      {children}
    </div>
    <div style={{ marginTop: 14, fontFamily: KO, fontSize: 42, fontWeight: 800, letterSpacing: '-0.03em', color: INK }}>{label}</div>
  </div>
);
const Glass: React.FC<{ t: number }> = ({ t }) => {
  const push = interpolate(t, [T.glass, T.crop], [0, 1], clamp);
  const ring = appear(t, T.kitchen, 0.2);
  return (
    <AbsoluteFill style={{ backgroundColor: BUTTER }}>
      <Hand t={t} at={T.glass + 0.03} n="g1" top={282} left={90} h={98} />
      <Hand t={t} at={T.kitchen} n="g2" top={390} left={90} h={108} />
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + 0.02 * push})`, transformOrigin: '492px 900px' }}>
        <GlassCard src="img/glass_before.jpg" left={96} a={appear(t, T.glass, 0.2)} label="넣은 사진" />
        <GlassCard src="img/glass_cut.png" left={494} a={appear(t, T.glass + 0.25, 0.25)} label="배경 지운 결과">
          {ring > 0 && <div style={{ position: 'absolute', left: (324 - GX) * GK - 8, top: (430 - GY) * GK, width: 430 * GK + 14, height: 560 * GK, borderRadius: 40, border: `9px solid ${INK}`, opacity: ring, transform: `scale(${1.06 - 0.06 * ring})` }} />}
        </GlassCard>
      </div>
    </AbsoluteFill>
  );
};

/** ⑤ 고치는 법 — 같은 방 사진 위에 자르는 틀이 신발만 남게 오므라들고, 그 자리로 카메라가 들어간다. */
const CROPFULL: Cam = { x: 470, y: 900, s: 0.66, cy: 1010 };
const C = PH.crop;
const CROPIN: Cam = { x: C.x + C.s / 2, y: C.y + C.s / 2, s: 820 / C.s, cy: 980 };
const Crop: React.FC<{ t: number }> = ({ t }) => {
  const f = interpolate(t, [T.frame - 0.45, T.frame + 0.35], [0, 1], { ...clamp, easing: IN_OUT }); // 틀이 오므라든다
  const u = interpolate(t, [T.cut, T.cut + 0.4], [0, 1], { ...clamp, easing: IN_OUT });
  const cam = lerpCam(CROPFULL, CROPIN, u);
  const X = (x: number) => 540 + (x - cam.x) * cam.s;
  const Y = (y: number) => cam.cy + (y - cam.y) * cam.s;
  const l = X(C.x * f), r = X(PH.w + (C.x + C.s - PH.w) * f), tp = Y(C.y * f), b = Y(PH.h + (C.y + C.s - PH.h) * f);
  return (
    <AbsoluteFill style={{ backgroundColor: BUTTER }}>
      <AbsoluteFill style={{ filter: 'brightness(0.42)' }}>
        <CamImg src="img/room_before.jpg" cam={cam} />
      </AbsoluteFill>
      <CamImg src="img/room_before.jpg" cam={cam} clip={`inset(${Math.max(0, tp)}px ${Math.max(0, 1080 - r)}px ${Math.max(0, 1920 - b)}px ${Math.max(0, l)}px)`} />
      <div style={{ position: 'absolute', left: l - 5, top: tp - 5, width: r - l + 10, height: b - tp + 10, border: `9px solid ${WHITE}`, borderRadius: 10 }} />
      {/* 손가락이 오른쪽 아래 모서리를 잡아 끈다 */}
      {f > 0 && u < 0.3 && <div style={{ position: 'absolute', left: r - 46, top: b - 46, width: 92, height: 92, borderRadius: 46, backgroundColor: 'rgba(10,10,10,0.62)', border: `7px solid ${WHITE}`, opacity: 1 - u / 0.3 }} />}
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 540, background: `linear-gradient(180deg, ${BUTTER} 0, ${BUTTER} 496px, rgba(245,196,69,0) 540px)` }} />
      <Hand t={t} at={T.crop + 0.03} n="c1" top={270} h={104} />
      <Hand t={t} at={T.frame - 0.05} n="c2" top={382} h={108} />
      <div style={{ position: 'absolute', left: 0, top: 1346, width: 984, textAlign: 'center', opacity: appear(t, T.crop + 0.5) }}>
        <span style={{ fontFamily: KO, fontSize: 46, fontWeight: 800, letterSpacing: '-0.035em', color: WHITE, backgroundColor: 'rgba(10,10,10,0.82)', borderRadius: 16, padding: '12px 26px' }}>휴대폰 사진 앱의 「자르기」면 돼요</span>
      </div>
    </AbsoluteFill>
  );
};

/** ⑥ 결과 — 실제 화면(s2): 신발만 자른 사진의 결과에서 막대를 끈다 · 위에 「빨래 5개 → 0개」. */
const Ok: React.FC<{ t: number }> = ({ t }) => {
  const W = 408, H = 520;
  const k = 590 / REC.ok.w;
  const l = appear(t, T.ok, 0.2);
  const r = appear(t, T.gone - 0.2, 0.2);
  const lab = (txt: string, n: string) => (
    <div style={{ marginTop: 16, fontFamily: KO, fontWeight: 800, letterSpacing: '-0.035em', color: INK }}>
      <div style={{ fontSize: 42 }}>{txt}</div>
      <div style={{ fontSize: 76, letterSpacing: '-0.05em', lineHeight: 1.1 }}>{n}</div>
    </div>
  );
  return (
    <AbsoluteFill style={{ backgroundColor: BUTTER }}>
      <Hand t={t} at={T.ok + 0.03} n="k1" top={300} h={124} />
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + 0.03 * interpolate(t, [T.ok, T.m1], [0, 1], clamp)})`, transformOrigin: '492px 800px' }}>
        <div style={{ position: 'absolute', left: 74, top: 520 + (1 - l) * 30, opacity: l }}>
          <div style={{ width: W, height: H, borderRadius: 20, overflow: 'hidden', position: 'relative', backgroundColor: WHITE, boxShadow: '0 12px 34px rgba(60,40,0,0.35)' }}>
            <Img src={staticFile('img/room_cut.png')} style={{ position: 'absolute', left: -50, top: -190, width: 510, height: (510 * PH.h) / PH.w }} />
          </div>
          {lab('그냥 올렸을 때', '빨래 5개')}
        </div>
        <div style={{ position: 'absolute', left: 502, top: 520 + (1 - r) * 30, opacity: r }}>
          <div style={{ width: W, height: H, borderRadius: 20, overflow: 'hidden', position: 'relative', backgroundColor: WHITE, boxShadow: '0 12px 34px rgba(60,40,0,0.35)' }}>
            <OffthreadVideo src={staticFile(REC.ok.src)} muted playbackRate={1.75} trimBefore={F(0.9)} style={{ position: 'absolute', left: -91, top: -13, width: 590, height: REC.ok.h * k }} />
          </div>
          {lab('잘라서 올렸을 때', '빨래 0개')}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/** ⑥-2 몽글이가 기뻐 뛴다(Omni m1) — 신발만 남은 깨끗한 바닥. */
const Joy: React.FC<{ vid?: string; from: number; clip?: boolean }> = ({ vid, from, clip = false }) => {
  const t = useCurrentFrame() / FPS + T.m1;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid={vid} still="img/i_ok.jpg" from={from} zoom={1.1 + 0.05 * interpolate(t, [T.m1, T.card], [0, 1], clamp)} ox={560} oy={1300} />
      <Hand t={t} at={T.m1} n="joy" top={312} h={150} color="ink" center maxW={800} />
      {clip && <AiBadge top={496} />}
    </AbsoluteFill>
  );
};

/** ⑦ 이걸로 만든 것 — 나눔 글 사진 한 장(지운 그림 + 민트 바탕 + 글 두 줄은 우리가 얹음). */
const MINT = '#CFE8DC';
const Made: React.FC<{ t: number }> = ({ t }) => {
  const a = appear(t, T.card, 0.28);
  const s = 1 + 0.03 * interpolate(t, [T.card, T.again], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: BUTTER }}>
      <Hand t={t} at={T.card + 0.03} n="m1" top={270} h={106} />
      <Hand t={t} at={T.end7 - 0.3} n="m2" top={384} h={122} />
      <div style={{ position: 'absolute', left: 122, top: 536 + (1 - a) * 40, width: 740, height: 860, opacity: a, transform: `scale(${s})`, transformOrigin: '370px 430px', borderRadius: 28, overflow: 'hidden', backgroundColor: MINT, boxShadow: '0 16px 44px rgba(60,40,0,0.4)' }}>
        <div style={{ position: 'absolute', left: 48, top: 48, fontFamily: KO, fontSize: 58, fontWeight: 800, letterSpacing: '-0.045em', color: INK }}>흰 운동화 나눔합니다</div>
        {/* 그림자 — 신발 아래 부드러운 타원 */}
        <div style={{ position: 'absolute', left: 130, top: 690, width: 480, height: 70, borderRadius: 999, background: 'radial-gradient(closest-side, rgba(10,10,10,0.28), rgba(10,10,10,0))' }} />
        <Img src={staticFile('img/crop_cut.png')} style={{ position: 'absolute', left: 30, top: 130, width: 680, height: 680, transform: `translateY(${(1 - appear(t, T.card + 0.2, 0.3)) * 30}px)`, opacity: appear(t, T.card + 0.12, 0.2) }} />
      </div>
    </AbsoluteFill>
  );
};

/** ⑧ 전후를 다시 크게 — 어질러진 방 사진(넣은 것)이 화면 가득, 선이 지나가며 같은 자리 · 같은 크기의 신발만 남는다. */
const AGCAM: Cam = { x: C.x + C.s / 2, y: C.y + C.s / 2, s: 2.12, cy: 1080 };
const Again: React.FC<{ t: number }> = ({ t }) => {
  const u = interpolate(t, [T.again, T.cta], [0, 1], clamp);
  const p = interpolate(t, [T.again + 0.6, T.again + 1.15], [0, 1], { ...clamp, easing: IN_OUT });
  const cam = { ...AGCAM, s: AGCAM.s * (1 + 0.07 * u) };
  // 지운 그림(620×620)은 자른 자리(C)에 그대로 놓는다 — 같은 자리 · 같은 크기
  const cut: Cam = { ...cam, x: cam.x - C.x, y: cam.y - C.y };
  return (
    <AbsoluteFill style={{ backgroundColor: BUTTER }}>
      <CamImg src="img/crop_cut.png" w={C.s} h={C.s} cam={cut} clip={`inset(0 ${(1 - p) * 100}% 0 0)`} />
      <CamImg src="img/room_before.jpg" cam={cam} clip={`inset(0 0 0 ${p * 100}%)`} opacity={p >= 1 ? 0 : 1} />
      {p > 0.005 && p < 0.995 && <div style={{ position: 'absolute', left: p * 1080 - 4, top: 0, width: 8, height: 1920, backgroundColor: WHITE, boxShadow: '0 0 22px rgba(0,0,0,0.5)' }} />}
      <TopShade solid={400} fade={600} o={1 - p} />
      <Hand t={t} at={T.again + 0.02} n="a1" top={278} h={108} color="white" out={T.again + 0.75} />
      <Hand t={t} at={T.again + 0.8} n="a2" top={278} h={108} color="ink" />
      <Hand t={t} at={T.again + 1.1} n="a3" top={392} h={124} color="ink" />
    </AbsoluteFill>
  );
};

/** ⑨ 자료 안내 — 나눔 상자 옆 몽글이(Omni e1) 위에 받는 것 세 줄(크게). */
const NOTE = ['뒤에 물건까지 남을 때', '유리 속에 부엌이 남을 때', '나눔 글 쓰는 요청문'];
/** 클립 판 세 줄 — 말 「무료 배경 지우기 주소랑 잘 되는 사진 기준은」에 맞춘다. */
const NOTE_CLIP = ['무료 배경 지우기 주소', '잘 되는 사진 기준', '뒤에 물건이 남을 때 고치는 법'];
const Cta: React.FC<{ ending: Ending_ }> = ({ ending }) => {
  const t = useCurrentFrame() / FPS + T.cta;
  const isClip = ending === 'clip';
  const len = lenOf(ending);
  const end = len - ENDING_SECONDS;
  const word = isClip ? TCLIP.word : ending === 'post' ? TG.word : T.word;
  const arrow = isClip ? appear(t, word + 0.08, 0.25) : 0;
  return (
    <AbsoluteFill style={{ backgroundColor: BUTTER }}>
      <AbsoluteFill style={{ transform: 'translateY(330px)' }}>
        <Shot vid={PICK.end.vid} still="img/i_box.jpg" from={PICK.end.from} zoom={1 + 0.04 * interpolate(t, [T.cta, end], [0, 1], clamp)} ox={540} oy={1150} />
      </AbsoluteFill>
      <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, ${BUTTER} 0, ${BUTTER} 700px, rgba(245,196,69,0) 1010px)` }} />
      <Hand t={t} at={T.cta + 0.05} n="t1" top={274} h={104} />
      {isClip ? (
        // 「아래 블로그」 손글씨 판이 없어 클립 판만 SUIT로 둔다(손글씨 t1과 같은 검정 · 굵기)
        <Small t={t} at={word} top={396} size={86} color={INK}>
          <span style={{ fontWeight: 800, letterSpacing: '-0.05em' }}>아래 블로그에 정리</span>
        </Small>
      ) : (
        <Hand t={t} at={word} n={ending === 'post' ? 't3' : 't2'} top={388} h={112} />
      )}
      <div style={{ position: 'absolute', left: LEFT, top: 552, fontFamily: KO, fontSize: 50, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.36, color: INK, whiteSpace: 'nowrap' }}>
        {(isClip ? NOTE_CLIP : NOTE).map((l, i) => (
          <div key={l} style={{ opacity: appear(t, T.cta + 0.3 + i * 0.22), transform: `translateX(${(1 - appear(t, T.cta + 0.3 + i * 0.22)) * -18}px)` }}>
            {l}
          </div>
        ))}
        {!isClip && <div style={{ marginTop: 6, fontSize: 38, fontWeight: 700, opacity: appear(t, word) }}>{ending === 'post' ? '자료 주소는 게시글에' : 'PDF 한 장을 DM으로 보내 드려요'}</div>}
      </div>
      {isClip && <AiBadge top={796} />}
      {isClip && arrow > 0 && (
        <div style={{ position: 'absolute', left: LEFT, top: 784 + (1 - arrow) * 14, opacity: arrow, padding: '13px 26px', borderRadius: 999, backgroundColor: INK, border: `2px solid ${BUTTER}`, fontFamily: KO, fontSize: 31, fontWeight: 800, letterSpacing: '-0.03em', color: BUTTER, whiteSpace: 'nowrap', boxShadow: '0 10px 26px rgba(10,10,10,0.35)', display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 4v14m0 0l-6-6m6 6l6-6" stroke={BUTTER} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>아래 블로그 버튼에서 바로 보기</span>
        </div>
      )}
    </AbsoluteFill>
  );
};

/** SYNK SHIFT 네이버 클립 전용 고정 엔딩(2.2초) — Ending.tsx 원천을 건드리지 않고 같은 A 틀로 닫는다(회차 4 가계부 엑셀과 같은 칸). */
const Gold: React.FC<{ children: React.ReactNode }> = ({ children }) => <span style={{ color: BUTTER }}>{children}</span>;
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
export const PICK: { one: { vid?: string; from: number }; joy: { vid?: string; from: number }; end: { vid?: string; from: number } } = {
  one: { vid: 'o1c.mp4', from: 0.4 },
  joy: { vid: 'm1.mp4', from: 0.25 },
  end: { vid: 'e1.mp4', from: 0.2 },
};

export const Film: React.FC<{ bgm?: boolean; voice?: boolean; ending?: Ending_ }> = ({ bgm = true, voice = true, ending = 'dm' }) => {
  const t = useCurrentFrame() / FPS;
  const isClip = ending === 'clip';
  const len = lenOf(ending);
  const end = len - ENDING_SECONDS;
  const vo = VO.map((v) => (v.id === 'P2' && isClip ? { ...v, id: 'P2CLIP', at: P2CLIP_AT } : v.id === 'P2' && ending === 'post' ? { ...v, id: 'P2G', at: P2G_AT } : v));
  const sfx = [...SFX, ...SFX_END[ending]];
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {inWin(t, 0, T.o1) && <Hook t={t} />}
      <Sequence from={F(T.o1)} durationInFrames={F(T.tool) - F(T.o1)} name="반응 · 양말 쓴 몽글이">
        <Sock {...PICK.one} clip={isClip} />
      </Sequence>
      {inWin(t, T.tool, T.use) && <Tool t={t} />}
      {inWin(t, T.use, T.feat) && <Use t={t} clip={isClip} />}
      {inWin(t, T.feat, T.glass) && <Fur t={t} />}
      {inWin(t, T.glass, T.crop) && <Glass t={t} />}
      {inWin(t, T.crop, T.ok) && <Crop t={t} />}
      {inWin(t, T.ok, T.m1) && <Ok t={t} />}
      <Sequence from={F(T.m1)} durationInFrames={F(T.card) - F(T.m1)} name="해냄 · 몽글이">
        <Joy {...PICK.joy} clip={isClip} />
      </Sequence>
      {inWin(t, T.card, T.again) && <Made t={t} />}
      {inWin(t, T.again, T.cta) && <Again t={t} />}
      <Sequence from={F(end)} durationInFrames={F(len) - F(end)} name="고정 엔딩">
        {isClip ? <ClipEnd voice={voice} /> : <Ending channel="yuhobuilds" voice={voice} />}
      </Sequence>
      {/* 엔딩 첫 장이 빈 검정이라(이해 시험 r1 h · G 「26초에 화면이 빈다」) 자료 칸을 그 위에 0.2초 더 두고, 글이 선 뒤에 넘긴다 */}
      <Sequence from={F(T.cta)} durationInFrames={F(end) - F(T.cta) + 6} name="자료 안내">
        <Cta ending={ending} />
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

/** 핵심 장면만(장면 심사용) — 배경만 사라지고 빨래가 남음 → 양말 쓴 몽글이(소리째). */
export const SCENE_LEN = 3.5;
export const Scene: React.FC<{ title?: boolean }> = ({ title = false }) => {
  const t = useCurrentFrame() / FPS;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {t < T.o1 && <Hook t={t} bare={!title} />}
      <Sequence from={F(T.o1)} name="반응">
        <Sock {...PICK.one} />
      </Sequence>
      <Sequence from={F(0.1)} name="말 P1">
        <Audio src={staticFile('vo/P1.wav')} volume={MASTER} />
      </Sequence>
      {SFX.filter((x) => x.at < T.tool).map((x, i) => (
        <Sequence key={i} from={F(x.at)} name={`효과음 ${x.file}`}>
          <Audio src={staticFile(`sfx/${x.file}.wav`)} volume={MASTER * x.v} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
