// 「고양이 사진을 움직였더니 다른 고양이 — 무료 웹 도구로 사진 한 장 움직이기(LTX-2.5)」 본편 — 12-04 반응 회복 개편 축 ①(시각 전후) 도구 편(장부 Y101, 12-06).
// 몽글이는 Omni 1.2 Flash 샷(영상칸/ — 받기 전에는 시작 그림), 나머지는 범수 보이스오버와 실제 도구 화면 · 도구가 낸 영상 그대로다.
// 화면 결: 위 큰 글자가 곧 말(GPT 이미지가 그린 손글씨) · 크림 바탕 + 검정 · 버터 한 곳. 안전 영역 x 65~920 · y 269~1428. 끝 2.2초는 고정 엔딩(tools/편틀).
// 칸마다 Sequence로 감싸 안의 영상이 칸 시작에 0초부터 돈다(조건으로만 띄우면 편 처음 시각으로 돌아 끝 장에 멈춘다 — 12-06).
import React from 'react';
import { Audio } from '@remotion/media';
import { AbsoluteFill, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { Ending, ENDING_SECONDS } from '../lib/Ending';
import { clamp, IN_OUT, OUT } from '../lib/motion';
import { HAND } from './hand';
import { BGM, FACE, LEN, LEN_POST, REC, SFX, SFX_END, T, TG, V, VO } from './timeline';

export type Ending_ = 'dm' | 'post';

export const FPS = 30;
export const F = (s: number) => Math.round(s * FPS);
export const TOTAL = F(LEN);
export const TOTAL_POST = F(LEN_POST);
const lenOf = (ending: Ending_) => (ending === 'post' ? LEN_POST : LEN);
const ctaEnd = (ending: Ending_) => lenOf(ending) - ENDING_SECONDS;

const INK = '#0A0A0A';
const WHITE = '#FFFFFF';
const BUTTER = '#F5C445';
const CREAM = '#F3EEE4';
const LEFT = 79;
const MASTER = 0.8;

const appear = (t: number, a: number, len = 0.22) => interpolate(t, [a, a + len], [0, 1], { ...clamp, easing: OUT });

// ───────────────────────── 부품 ─────────────────────────

/** 큰 머리 글 — GPT 이미지로 그린 손글씨(public/hand). h는 글자 높이, 폭이 maxW를 넘으면 줄인다. 들어올 때 한 번 튀어 오른다. */
const Hand: React.FC<{ t: number; at: number; n: string; top: number; left?: number; h?: number; color?: 'ink' | 'white' | 'butter'; out?: number; center?: boolean; maxW?: number; cx?: number }> = ({ t, at, n, top, left = LEFT - 6, h = 104, color = 'ink', out, center = false, maxW = 846, cx = 492 }) => {
  const [w0, h0] = HAND[n];
  const k = Math.min(h / h0, maxW / w0);
  const a = interpolate(t, [at, at + 0.12], [0, 1], clamp) * (out ? interpolate(t, [out - 0.06, out], [1, 0], clamp) : 1);
  if (a <= 0) return null;
  const pop = interpolate(t, [at, at + 0.1, at + 0.24], [0.86, 1.05, 1], clamp);
  const w = w0 * k;
  return (
    <Img
      src={staticFile(`hand/${n}_${color}.png`)}
      style={{ position: 'absolute', left: center ? cx - w / 2 : left, top: top + (h - h0 * k) / 2, width: w, height: h0 * k, opacity: a, transform: `scale(${pop})`, transformOrigin: center ? '50% 60%' : '0% 60%', filter: color === 'ink' ? undefined : 'drop-shadow(0 4px 14px rgba(10,10,10,0.55))' }}
    />
  );
};

const TopShade: React.FC<{ solid: number; fade: number; o?: number }> = ({ solid, fade, o = 1 }) => (
  <div style={{ position: 'absolute', inset: 0, opacity: o, background: `linear-gradient(180deg, rgba(10,10,10,0.8) 0, rgba(10,10,10,0.62) ${solid}px, rgba(10,10,10,0) ${fade}px)` }} />
);

/** 크림 바탕 위 글 자리를 덮는 띠(사진 · 영상이 위로 올라와도 글이 묻히지 않게). */
const CreamTop: React.FC<{ h: number }> = ({ h }) => (
  <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: h + 50, background: `linear-gradient(180deg, ${CREAM} 0, ${CREAM} ${h}px, rgba(243,238,228,0) ${h + 50}px)` }} />
);

/** 몽글이 Omni 샷(720×1280을 화면 가득). 받은 판이 없으면 시작 그림을 쓴다. */
const Shot: React.FC<{ vid?: string; still: string; from?: number; zoom?: number; ox?: number; oy?: number }> = ({ vid, still, from = 0, zoom = 1, ox = 540, oy = 1150 }) => (
  <AbsoluteFill style={{ transform: `scale(${zoom})`, transformOrigin: `${ox}px ${oy}px` }}>
    {vid ? <OffthreadVideo src={staticFile(`vid/${vid}`)} muted trimBefore={Math.round(from * FPS)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Img src={staticFile(still)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
  </AbsoluteFill>
);

/** 실제 화면 카드 — 도구 화면이 밝아 그림자만. */
const Card: React.FC<{ w: number; h: number; style?: React.CSSProperties; children?: React.ReactNode }> = ({ w, h, style, children }) => (
  <div style={{ position: 'absolute', width: w, height: h, overflow: 'hidden', borderRadius: 22, backgroundColor: '#f7f7f6', boxShadow: '0 14px 44px rgba(40,30,10,0.38)', ...style }}>{children}</div>
);

/** 원본 px 상자를 카드 안 자리로 — 버터 테. */
const Box: React.FC<{ p: number; k: number; r: { x: number; y: number; w: number; h: number }; pad?: number }> = ({ p, k, r, pad = 6 }) =>
  p <= 0 ? null : <div style={{ position: 'absolute', left: r.x * k - pad, top: r.y * k - pad, width: r.w * k + pad * 2, height: r.h * k + pad * 2, border: `9px solid ${BUTTER}`, borderRadius: 18, opacity: p, transform: `scale(${1.05 - 0.05 * p})` }} />;

/** 누르는 자리 — 손가락 끝(버터 점)이 내려와 한 번 눌린다. 고리 · 퍼지는 원은 쓰지 않는다. */
const Tap: React.FC<{ t: number; at: number; x: number; y: number }> = ({ t, at, x, y }) => {
  const a = interpolate(t, [at - 0.25, at - 0.05], [0, 1], clamp) * interpolate(t, [at + 0.35, at + 0.5], [1, 0], clamp);
  const s = interpolate(t, [at - 0.05, at, at + 0.12], [1, 0.78, 1], clamp);
  if (a <= 0) return null;
  return <div style={{ position: 'absolute', left: x - 34, top: y - 34, width: 68, height: 68, borderRadius: 34, backgroundColor: BUTTER, boxShadow: '0 6px 18px rgba(10,10,10,0.45)', opacity: a, transform: `scale(${s})` }} />;
};

/** 도구가 낸 영상(832×1472)을 화면 가득 — dy만큼 내린다. */
const VK = 1920 / V.h; // 1.304
const ToolVid: React.FC<{ src: string; from?: number; rate?: number; vol?: number | ((f: number) => number); muted?: boolean; dy?: number; zoom?: number }> = ({ src, from = 0, rate = 1, vol = 1, muted = false, dy = 0, zoom = 1 }) => (
  <AbsoluteFill style={{ transform: `translateY(${dy}px) scale(${zoom})`, transformOrigin: '540px 900px' }}>
    <OffthreadVideo src={staticFile(src)} muted={muted} volume={vol} playbackRate={rate} trimBefore={Math.round(from * FPS)} style={{ position: 'absolute', left: 540 - (V.w * VK) / 2, top: 0, width: V.w * VK, height: 1920 }} />
  </AbsoluteFill>
);
const ToolImg: React.FC<{ src: string; dy?: number; zoom?: number }> = ({ src, dy = 0, zoom = 1 }) => (
  <AbsoluteFill style={{ transform: `translateY(${dy}px) scale(${zoom})`, transformOrigin: '540px 900px' }}>
    <Img src={staticFile(src)} style={{ position: 'absolute', left: 540 - (V.w * VK) / 2, top: 0, width: V.w * VK, height: 1920 }} />
  </AbsoluteFill>
);

/** 빈 위쪽을 같은 영상으로 채우는 흐린 바탕(크게 · 흐리게). */
const Blur: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill style={{ transform: 'scale(1.35)', transformOrigin: '540px 0px', filter: 'blur(26px) brightness(0.8)' }}>{children}</AbsoluteFill>
);
/** 강아지가 펄쩍 뛰면 머리가 위로 올라와(12-06 첫 컷 검사 v1 #5) 강아지 영상은 DY만큼 내린다. 고양이 4초 판은 끝에 얼굴이 크게 다가와 CY만큼 내린다. */
const DY = 260;
const CY = 150;

/** 얼굴 정사각 조각 — 832×1472 그림의 (x, y, s) 자리를 size 칸에. */
const Face: React.FC<{ f: { src: string; x: number; y: number; s: number }; size: number }> = ({ f, size }) => {
  const k = size / f.s;
  return (
    <div style={{ position: 'relative', width: size, height: size, overflow: 'hidden', borderRadius: 24, boxShadow: '0 14px 40px rgba(40,30,10,0.4)' }}>
      <Img src={staticFile(f.src)} style={{ position: 'absolute', left: -f.x * k, top: -f.y * k, width: V.w * k, height: V.h * k }} />
    </div>
  );
};

/** 처음 얼굴과 나중 얼굴을 나란히 — 이름표 손글씨 둘. */
const Pair: React.FC<{ t: number; at: number; right: { src: string; x: number; y: number; s: number }; label: string; labelLeft: number }> = ({ t, at, right, label, labelLeft }) => {
  const S = 460;
  const l = appear(t, at, 0.2);
  const r = appear(t, at + 0.3, 0.2);
  return (
    <>
      <div style={{ position: 'absolute', left: 40, top: 640 + (1 - l) * 26, opacity: l }}>
        <Face f={FACE.first} size={S} />
      </div>
      <div style={{ position: 'absolute', left: 540, top: 640 + (1 - r) * 26, opacity: r }}>
        <Face f={right} size={S} />
      </div>
      <Hand t={t} at={at} n="lb_first" top={1124} left={200} h={84} />
      <Hand t={t} at={at + 0.3} n={label} top={1124} left={labelLeft} h={84} />
    </>
  );
};

/** 칸 안의 한 토막 — 칸이 a초에 시작했을 때 x~y초. 안의 영상은 x초에 0초부터 돈다. */
const Part: React.FC<{ a: number; x: number; y: number; name: string; children: React.ReactNode }> = ({ a, x, y, name, children }) => (
  <Sequence from={F(x - a)} durationInFrames={Math.max(1, F(y) - F(x))} name={name}>
    {children}
  </Sequence>
);

// ───────────────────────── 장면 ─────────────────────────

/** ① 결과 먼저 — 반반: 왼쪽은 넣은 고양이 사진(「처음」, 멈춤), 오른쪽은 4초 판 c1이 고개를 돌렸다 돌아온다(「4초 뒤」, 1.8배).
 *  1.25초에 두 쪽 모두 얼굴로 다가가 눈가 검은 얼룩이 사라진 것이 보인다(장면 심사 v3 「얼굴이 바뀌는 순간을 첫 컷부터 반반으로 크게」). */
const HALF = 540;
const SIDE = {
  // 얼굴 가운데(832×1472 그림의 px)와 다가간 배율 — 4초 판 끝은 카메라가 다가가 얼굴이 더 커서 덜 키운다
  first: { fx: 410, fy: 540, z: 1.85 },
  four: { fx: 372, fy: 470, z: 1.22 }, // 얼굴이 나눔선에 걸려(첫 컷 검사 r1) 오른쪽으로 옮김
};
const HY = 120; // 두 쪽 모두 얼굴이 글 자리(위 그늘) 아래에 오게 내림
const Half: React.FC<{ left: number; side: { fx: number; fy: number; z: number }; zoom: number; drift?: number; children: React.ReactNode }> = ({ left, side, zoom, drift = 0, children }) => {
  const ox = HALF / 2 - side.fx * VK; // 얼굴 가운데가 반쪽 가운데에 오게
  const cy = side.fy * VK + HY;
  const z = (1 + (side.z - 1) * zoom) * (1 + drift);
  return (
    <div style={{ position: 'absolute', left, top: 0, width: HALF, height: 1920, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: HALF, height: 1920, transform: `scale(${z})`, transformOrigin: `${HALF / 2}px ${cy}px` }}>
        <div style={{ position: 'absolute', left: ox, top: HY, width: V.w * VK, height: 1920 }}>{children}</div>
      </div>
    </div>
  );
};
export const Hook: React.FC<{ bare?: boolean }> = ({ bare = false }) => {
  const t = useCurrentFrame() / FPS;
  const zoom = interpolate(t, [T.zoom, T.zoom + 0.45], [0, 1], { ...clamp, easing: IN_OUT });
  // 다가간 뒤에도 두 얼굴로 천천히 더 다가간다(왼쪽은 사진, 오른쪽은 1.34초에 끝 장이라 2.0~2.5초가 멈춤으로 재어짐 · 올리기 전 검사 ②)
  const drift = 0.06 * interpolate(t, [T.zoom + 0.45, T.huh], [0, 1], clamp);
  const fill = { position: 'absolute' as const, left: 0, top: 0, width: V.w * VK, height: 1920 };
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Half left={0} side={SIDE.first} zoom={zoom} drift={drift}>
        <Img src={staticFile('img/cat_still.png')} style={fill} />
      </Half>
      <Half left={HALF} side={SIDE.four} zoom={zoom} drift={drift}>
        {/* 4초 판의 1.6초부터 1.8배 — 1.36초에 끝 장(얼룩이 사라진 얼굴)에 닿고 그 뒤로는 끝 장 그대로 */}
        <Img src={staticFile('img/cat_4s_end.png')} style={fill} />
        <Sequence from={0} durationInFrames={F(1.34)} name="4초 판 · 돌아오는 얼굴" layout="none">
          <OffthreadVideo src={staticFile('vid/cat_4s.mp4')} muted playbackRate={1.8} trimBefore={F(1.6)} style={fill} />
        </Sequence>
      </Half>
      <div style={{ position: 'absolute', left: HALF - 4, top: 0, width: 8, height: 1920, backgroundColor: WHITE }} />
      {/* 두 얼굴의 같은 자리(왼쪽 눈가)에 버터 테 — 왼쪽은 검은 얼룩, 오른쪽은 흰 털(최종본 2.5초 장면에서 잰 자리) */}
      {[{ x: 18, y: 676, w: 214, h: 226 }, { x: 563, y: 681, w: 214, h: 226 }].map((r, i) => { // 두 테를 같은 크기로(미학 맹검 C079)
        const p = appear(t, T.gone + 0.15 + i * 0.12, 0.2);
        return p <= 0 ? null : <div key={i} style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, border: `9px solid ${BUTTER}`, borderRadius: 22, opacity: p, transform: `scale(${1.06 - 0.06 * p})` }} />;
      })}
      <TopShade solid={250} fade={440} />
      {/* 제목 자리만 짙게(미학 맹검 K5 — 밝은 창빛과 겹쳐 안 읽힘). 위 그늘 전체는 첫 컷 검사대로 옅게 둔다 */}
      <div style={{ position: 'absolute', left: 0, top: 240, width: 1080, height: 260, background: 'linear-gradient(180deg, rgba(10,10,10,0) 0, rgba(10,10,10,0.55) 60px, rgba(10,10,10,0.55) 200px, rgba(10,10,10,0) 260px)' }} />
      <div style={{ position: 'absolute', left: 0, top: 1380, width: 1080, height: 540, background: 'linear-gradient(0deg, rgba(10,10,10,0.75) 0, rgba(10,10,10,0) 540px)' }} />
      {/* 이름표 밑판(흰 가슴털 위 흰 글 대비) */}
      <div style={{ position: 'absolute', left: 150, top: 1300, width: 240, height: 112, borderRadius: 24, backgroundColor: 'rgba(10,10,10,0.55)' }} />
      <div style={{ position: 'absolute', left: 620, top: 1300, width: 300, height: 112, borderRadius: 24, backgroundColor: 'rgba(10,10,10,0.55)' }} />
      {!bare && (
        <>
          <Hand t={t} at={-1} n="cat1" top={272} h={92} color="white" center maxW={820} out={T.gone} />
          <Hand t={t} at={-1} n="cat2" top={372} h={96} color="white" center maxW={760} out={T.gone} />
          <Hand t={t} at={T.gone + 0.07} n="gone" top={300} h={112} color="white" center maxW={900} />
        </>
      )}
      <Hand t={t} at={-1} n="lb_first" top={1310} left={170} h={92} color="white" />
      <Hand t={t} at={-1} n="lb_4s" top={1310} left={650} h={92} color="white" />
    </AbsoluteFill>
  );
};

/** ①-3 몽글이가 액자 속 얼룩 고양이를 보며 갸웃(Omni h1) — 「다른 고양이?」. */
const Huh: React.FC<{ vid?: string; from: number }> = ({ vid, from }) => {
  const t = useCurrentFrame() / FPS + T.huh;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid={vid} still="img/i_huh.jpg" from={from} zoom={1.08 + 0.04 * interpolate(t, [T.huh, T.tool], [0, 1], clamp)} ox={540} oy={1150} />
      <Hand t={t} at={T.huh + 0.08} n="other" top={300} h={140} color="ink" center maxW={760} />
    </AbsoluteFill>
  );
};

/** ② 한 문장 — 도구의 실제 첫 화면(PC 크롬). */
const Tool: React.FC = () => {
  const t = useCurrentFrame() / FPS + T.tool;
  const w = 960;
  const k = w / REC.open.w;
  return (
    <AbsoluteFill style={{ backgroundColor: CREAM }}>
      <Card w={w} h={1000 * k} style={{ left: 540 - w / 2, top: 548 + (1 - appear(t, T.tool, 0.25)) * 40, opacity: appear(t, T.tool, 0.25), transform: `scale(${1 + 0.035 * interpolate(t, [T.tool, T.use], [0, 1], clamp)})`, transformOrigin: '380px 200px' }}>
        <OffthreadVideo src={staticFile(REC.open.src)} muted style={{ width: w, height: REC.open.h * k }} />
      </Card>
      <CreamTop h={520} />
      <Hand t={t} at={T.tool + 0.03} n="tool1" top={282} h={108} />
      <Hand t={t} at={T.free} n="tool2" top={398} h={118} />
      {/* 찾아갈 이름(이해 시험 r1 GPT 「접속할 곳은 모름」) — 버터 밑판 */}
      {appear(t, T.tool + 0.45) > 0 && <div style={{ position: 'absolute', left: 195, top: 1290, width: 690, height: 120, borderRadius: 24, backgroundColor: BUTTER, opacity: appear(t, T.tool + 0.45), boxShadow: '0 10px 30px rgba(40,30,10,0.3)' }} />}
      <Hand t={t} at={T.tool + 0.45} n="hf" top={1304} h={92} center maxW={640} cx={540} />
    </AbsoluteFill>
  );
};

/** ③ 쓰는 법 — 실제 녹화 b1: 사진을 올리고 → 한 줄을 치고 → 주황 단추 → 처리 중 → 결과(로그인 없이 받은 a1 영상). */
const Use: React.FC = () => {
  const t = useCurrentFrame() / FPS + T.use;
  const a = T.use;
  const uw = 700;
  const ku = uw / REC.up.w;
  const tw = 855;
  const kt = tw / REC.type.w;
  const ZT = 1.5;
  const rw = 940;
  const kr = rw / REC.run.w;
  const resW = 620;
  return (
    <AbsoluteFill style={{ backgroundColor: CREAM }}>
      <Part a={a} x={T.use} y={T.type} name="올리기">
        <Card w={uw} h={REC.up.h * ku} style={{ left: 540 - uw / 2, top: 540 + (1 - appear(t, T.use, 0.2)) * 30, opacity: appear(t, T.use, 0.2) }}>
          <OffthreadVideo src={staticFile(REC.up.src)} muted playbackRate={1.6} trimBefore={F(REC.up.show - 0.3)} style={{ width: uw, height: REC.up.h * ku }} />
        </Card>
      </Part>
      <Part a={a} x={T.type} y={T.wait} name="한 줄 치기 · 누르기">
        {/* 글 칸(녹화 x 100~713 · y 70~324)을 1.5배로 — 친 글(x 129~696) 전부가 휴대폰에서 읽히게 */}
        <Card w={920} h={(324 - 70) * ZT} style={{ left: 32, top: 640, transform: `scale(${1 + 0.03 * interpolate(t, [T.type, T.tap], [0, 1], clamp)})` }}>
          <OffthreadVideo src={staticFile(REC.type.src)} muted playbackRate={5.2} style={{ position: 'absolute', left: -100 * ZT, top: -70 * ZT, width: REC.type.w * ZT, height: REC.type.h * ZT }} />
        </Card>
        {/* 주황 단추 — 같은 녹화의 단추 줄(y 540~684)만 */}
        <Card w={855} h={(684 - 540) * kt} style={{ left: 65, top: 1120 }}>
          <OffthreadVideo src={staticFile(REC.type.src)} muted playbackRate={5.2} style={{ position: 'absolute', left: 0, top: -540 * kt, width: tw, height: REC.type.h * kt }} />
          <Tap t={t} at={T.tap} x={720} y={(609 - 540) * kt} />
        </Card>
      </Part>
      <Part a={a} x={T.wait} y={T.result} name="처리 중">
        <Card w={rw} h={REC.run.h * kr} style={{ left: 540 - rw / 2, top: 560 }}>
          <OffthreadVideo src={staticFile(REC.run.src)} muted playbackRate={9} trimBefore={F(0.3)} style={{ width: rw, height: REC.run.h * kr }} />
        </Card>
      </Part>
      <Part a={a} x={T.result} y={T.bark} name="결과">
        <Card w={resW} h={(resW * V.h) / V.w} style={{ left: 492 - resW / 2, top: 548 + (1 - appear(t, T.result, 0.22)) * 30, opacity: appear(t, T.result, 0.22) }}>
          <OffthreadVideo src={staticFile('vid/dog_a1.mp4')} volume={0.45} trimBefore={F(0.45)} style={{ width: resW, height: (resW * V.h) / V.w }} />
        </Card>
      </Part>
      <CreamTop h={516} />
      <Hand t={t} at={T.use + 0.03} n="steps" top={282} h={104} />
      <Hand t={t} at={T.result} n="anon" top={398} h={98} color="ink" />
    </AbsoluteFill>
  );
};

/** ④ 기능 — 강아지가 짖는다(같은 사진 · 같은 한 줄로 받은 다른 판 b1, 짖는 소리 그대로 0.3 · 1.1 · 1.5초). 결과 카드의 a1과 같은 판 · 같은 구도가 되풀이되지 않게(첫 컷 검사 r1 #50) 머리 쪽으로 1.6배 다가간다(뛰어도 머리 맨 위가 글 아래 594px에 남는다). */
const Bark: React.FC = () => {
  const t = useCurrentFrame() / FPS + T.bark;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Blur>
        <ToolVid src="vid/dog_b1.mp4" muted />
      </Blur>
      <AbsoluteFill style={{ transform: `scale(${1.6 + 0.04 * interpolate(t, [T.bark, T.wow], [0, 1], clamp)})`, transformOrigin: '540px 520px' }}>
        <ToolVid src="vid/dog_b1.mp4" dy={DY} vol={(f: number) => interpolate(f, [F(0.45), F(0.6)], [0.95, 0.5], clamp)} />
      </AbsoluteFill>
      <TopShade solid={230} fade={420} />
      <Hand t={t} at={T.sound} n="sound" top={278} h={112} color="white" center maxW={760} />
    </AbsoluteFill>
  );
};

/** ④-2 몽글이가 휴대폰 속 강아지에 깜짝 놀라 뒤로(Omni w1). */
const Wow: React.FC<{ vid?: string; from: number }> = ({ vid, from }) => {
  const t = useCurrentFrame() / FPS + T.wow;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid={vid} still="img/i_wow.jpg" from={from} zoom={1.12 + 0.05 * interpolate(t, [T.wow, T.why], [0, 1], clamp)} ox={600} oy={1150} />
    </AbsoluteFill>
  );
};

/** 설정 칸 Duration 줄(실제 화면) — 숫자 칸 쪽(가로 cx~cx+cw)만 크게 잘라 보이고 숫자 칸에 버터 테(올리기 전 검사: 줌하면 왼쪽 글이 가장자리에 걸림). */
const DurCard: React.FC<{ t: number; at: number; d: { src: string; w: number; h: number; num: { x: number; y: number; w: number; h: number }; cx: number; cw: number }; mark: number; top?: number }> = ({ t, at, d, mark, top = 700 }) => {
  const w = 900;
  const k = w / d.cw;
  const a = appear(t, at, 0.22);
  // 숫자 칸으로 천천히 다가간다(미학 맹검 C010 — 1초 내내 정지 그림). 숫자 쪽만 자른 판이라 다가가도 글이 가장자리에 걸리지 않는다
  const zp = interpolate(t, [mark - 0.1, mark + 0.8], [0, 1], { ...clamp, easing: IN_OUT });
  const z = 1 + 0.6 * zp; // 카드 전체(항목 이름)를 먼저 보이고 숫자 칸으로 1.6배 다가가며 숫자를 화면 가운데로 옮긴다(아래 얼굴 · 위 글과 안 겹치게)
  const ox = (d.num.x - d.cx + d.num.w / 2) * k;
  const oy = (d.num.y + d.num.h / 2) * k;
  return (
    <div style={{ position: 'absolute', left: 90, top: top + (1 - a) * 30, opacity: a, transform: `translateX(${-(90 + ox - 540) * zp}px) scale(${z})`, transformOrigin: `${ox}px ${oy}px` }}>
      <Card w={w} h={d.h * k} style={{ position: 'relative' }}>
        <Img src={staticFile(d.src)} style={{ position: 'absolute', left: -d.cx * k, top: 0, width: d.w * k, height: d.h * k }} />
        {/* 녹화 a2는 입력칸에 도구 자체의 주황 테가 있어 우리 테를 겹치지 않는다(미학 맹검 K8 「이중 노란 테」) */}
        {d.src !== 'img/dur4.png' && <Box p={appear(t, mark, 0.2)} k={k} r={{ ...d.num, x: d.num.x - d.cx }} pad={6} />}
      </Card>
    </div>
  );
};

/** ⑤ 까닭 — 「얼룩이 사라진 범인은」 + 처음 · 4초 뒤 얼굴을 다시 → 「길이를」에 실제 설정 칸 Duration 4(녹화 a2)로 넘어가 숫자로 다가간다(이해 시험 r1 「설정 화면이 어느 고양이 얘기인지 안 이어짐」). */
const Why: React.FC = () => {
  const t = useCurrentFrame() / FPS + T.why;
  const down = interpolate(t, [T.len - 0.05, T.len + 0.3], [0, 1], { ...clamp, easing: IN_OUT });
  return (
    <AbsoluteFill style={{ backgroundColor: CREAM }}>
      {/* 이름표가 앱 글자 안전선(1428px) 위에 오게 0.82배로 줄이며 280px 내린다(올리기 전 검사 ⑪) */}
      <div style={{ position: 'absolute', inset: 0, transform: `translateY(${down * 280}px) scale(${1 - 0.18 * down})`, transformOrigin: '540px 640px' }}>
        <Pair t={t} at={T.why + 0.05} right={FACE.four} label="lb_4s" labelLeft={660} />
      </div>
      {t >= T.len - 0.05 && <DurCard t={t} at={T.len} d={REC.dur4} mark={T.four - 0.1} top={600} />}
      <Hand t={t} at={T.why + 0.03} n="culprit2" top={290} h={112} />
      <Hand t={t} at={T.four} n="len4" top={420} h={104} />
    </AbsoluteFill>
  );
};

/** ⑥ 고치는 법 — 실제 설정 칸 Duration 2(기본 · 녹화 a1) · 「기본 2초로 두니」 → 처음 · 2초 뒤 얼굴 나란히: 무늬 그대로. */
const Fix: React.FC = () => {
  const t = useCurrentFrame() / FPS + T.fix;
  return (
    <AbsoluteFill style={{ backgroundColor: CREAM }}>
      {t < T.cmp2 + 0.25 && (
        <AbsoluteFill style={{ opacity: interpolate(t, [T.cmp2, T.cmp2 + 0.2], [1, 0], clamp) }}>
          <DurCard t={t} at={T.fix + 0.05} d={REC.dur2} mark={T.fix + 0.35} />
        </AbsoluteFill>
      )}
      {t >= T.cmp2 && (
        <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + 0.08 * interpolate(t, [T.cmp2, T.again], [0, 1], clamp)})`, transformOrigin: '540px 900px' }}> {/* 두 얼굴 사진이 1.5초 멈춤으로 재어져(올리기 전 검사 ②) 다가감을 키움 */}
          <Pair t={t} at={T.cmp2} right={FACE.two} label="lb_2s" labelLeft={668} />
        </div>
      )}
      {t < T.same + 0.05 && <Hand t={t} at={T.fix + 0.03} n="short" top={290} h={110} out={T.same + 0.03} />}
      <Hand t={t} at={T.same + 0.07} n="same" top={296} h={124} />
    </AbsoluteFill>
  );
};

/** ⑦ 전후를 다시 크게 — 넣은 고양이 사진이 화면 가득, 선이 지나가며 같은 자리 · 같은 크기에서 살아나 하품한다(2초 판 k3 · 무늬 그대로) · 「2초면 무늬 그대로」. */
const Again: React.FC = () => {
  const t = useCurrentFrame() / FPS + T.again;
  const p = interpolate(t, [T.wipe, T.wipe + 0.5], [0, 1], { ...clamp, easing: IN_OUT });
  const z = 1 + 0.04 * interpolate(t, [T.again, T.cta], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Blur>
        <ToolImg src="img/cat_still.png" />
      </Blur>
      <AbsoluteFill style={{ clipPath: `inset(0 ${(1 - p) * 100}% 0 0)` }}>
        <Part a={T.again} x={T.wipe} y={T.cta} name="살아난 사진(2초 판)">
          <AbsoluteFill style={{ transform: 'scale(1.7)', transformOrigin: '540px 860px' }}>
            <ToolVid src="vid/cat_yawn.mp4" muted dy={CY} zoom={z} from={0.1} />
          </AbsoluteFill>
        </Part>
      </AbsoluteFill>
      {p < 1 && (
        <AbsoluteFill style={{ clipPath: `inset(0 0 0 ${p * 100}%)`, transform: 'scale(1.7)', transformOrigin: '540px 860px' }}>
          <ToolImg src="img/cat_still.png" dy={CY} zoom={z} />
        </AbsoluteFill>
      )}
      {p > 0.005 && p < 0.995 && <div style={{ position: 'absolute', left: p * 1080 - 4, top: 0, width: 8, height: 1920, backgroundColor: WHITE, boxShadow: '0 0 22px rgba(0,0,0,0.5)' }} />}
      <TopShade solid={230} fade={420} />
      <Hand t={t} at={T.again + 0.03} n="cat1" top={282} h={104} color="white" center maxW={820} out={T.wipe + 0.3} />
      <Hand t={t} at={T.wipe + 0.3} n="two_same" top={278} h={112} color="white" center maxW={820} />
    </AbsoluteFill>
  );
};

/** ⑧ 자료 안내 — 2초 판 고양이 둘(k4 하품 · k1 고개 돌렸다 옴, 둘 다 무늬 그대로)이 이어지는 위에 받는 것 두 줄, 아래 버터 밑판에 받는 길과 PDF.
 *  이해 시험 r1(haiku · GPT 「흐지부지 — 고양이 이야기의 여운이 끊긴다」)로 몽글이 대신 결말 장면을 엔딩 직전까지 둔다. */
const Cta: React.FC<{ ending: Ending_ }> = ({ ending }) => {
  const t = useCurrentFrame() / FPS + T.cta;
  const end = ctaEnd(ending);
  const word = ending === 'post' ? TG.word : T.word;
  const pdf = ending === 'post' ? TG.pdf : T.pdf;
  const z = 1 + 0.03 * interpolate(t, [T.cta, end], [0, 1], clamp);
  const s1 = 22.5 - T.cta; // 원본 끝 자리(22.5초)에 판이 바뀐다 — k4 → k1 → k2(셋 다 기본 2초 · 무늬 그대로)
  // 게시글판은 길이가 0.2초 길어 원본 끝 자리(길이에 맞추면 24.4~25.8초)에 판 바꿈이 오도록 「게시글」 밑판이 뜨는 박자에 k2로 넘긴다(올리기 전 검사 「뼈대 자리」)
  const s2 = (ending === 'post' ? TG.word : 24.3) - T.cta;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Blur>
        <ToolImg src="img/cat_still.png" />
      </Blur>
      <Sequence from={0} durationInFrames={F(s1)} name="2초 판 k4" layout="none">
        <ToolVid src="vid/cat_yawn2.mp4" muted dy={CY} zoom={z} from={0.3} />
      </Sequence>
      <Sequence from={F(s1)} durationInFrames={F(s2) - F(s1)} name="2초 판 k1(얼굴로 당김)" layout="none">
        {/* 같은 구도로 이어 붙이면 되풀이로 튀어 보여(미학 맹검 C123) 이 판만 얼굴 쪽 1.35배로 당긴다 */}
        <AbsoluteFill style={{ transform: 'scale(1.35)', transformOrigin: '540px 760px' }}>
          <ToolVid src="vid/cat_2s.mp4" muted dy={CY} zoom={z} />
        </AbsoluteFill>
      </Sequence>
      <Sequence from={F(s2)} name="2초 판 k2" layout="none">
        <ToolVid src="vid/cat_2s_b.mp4" muted dy={CY} zoom={z} />
      </Sequence>
      <TopShade solid={420} fade={640} />
      <div style={{ position: 'absolute', left: 0, top: 1000, width: 1080, height: 920, background: 'linear-gradient(0deg, rgba(10,10,10,0.85) 0, rgba(10,10,10,0.62) 560px, rgba(10,10,10,0) 920px)' }} />
      <Hand t={t} at={T.cta + 0.05} n="pick" top={282} h={92} color="white" />
      <Hand t={t} at={T.cta + 0.45} n="lines5" top={390} h={92} color="white" />
      {ending !== 'post' && appear(t, pdf) > 0 && (() => {
        const [w0, h0] = HAND.pdf;
        const tw = w0 * (92 / h0);
        return <div style={{ position: 'absolute', left: LEFT - 26, top: 1136, width: tw + 46, height: 120, borderRadius: 24, backgroundColor: 'rgba(10,10,10,0.55)', opacity: appear(t, pdf) }} />;
      })()}
      {ending !== 'post' && <Hand t={t} at={pdf} n="pdf" top={1150} h={92} color="white" />}
      {appear(t, word) > 0 && (() => {
        const n = ending === 'post' ? 'postpdf' : 'dm';
        const [w0, h0] = HAND[n];
        const tw = w0 * (112 / h0);
        const pop = interpolate(t, [word, word + 0.1, word + 0.24], [0.9, 1.04, 1], clamp);
        return <div style={{ position: 'absolute', left: LEFT - 26, top: 1262, width: tw + 52, height: 150, borderRadius: 26, backgroundColor: BUTTER, opacity: appear(t, word), transform: `scale(${pop})`, transformOrigin: '0% 50%' }} />;
      })()}
      <Hand t={t} at={word} n={ending === 'post' ? 'postpdf' : 'dm'} top={1278} h={112} color="ink" />
    </AbsoluteFill>
  );
};

// ───────────────────────── 본편 ─────────────────────────

/** 고른 몽글이 판(영상칸/받음에서 띠로 보고 고른 것을 remotion/public/vid/<이름>.mp4로 넣었다)과 쓰기 시작하는 초. 받기 전에는 vid 없이 시작 그림. */
export const PICK: { huh: { vid?: string; from: number }; wow: { vid?: string; from: number } } = {
  huh: { vid: 'h1b.mp4', from: 0.3 }, // Omni 1.2 Flash · unmet23 · 두 판(h1 · h1b) 가운데 액자 쪽으로 기울어 눈을 질끈 감았다 물러나는 h1b
  wow: { vid: 'w1b.mp4', from: 0.3 }, // 두 판(w1 · w1b) 가운데 0.5초에 펄쩍 뛰는 w1b
};

export const Film: React.FC<{ bgm?: boolean; voice?: boolean; ending?: Ending_ }> = ({ bgm = true, voice = true, ending = 'dm' }) => {
  const len = lenOf(ending);
  const end = ctaEnd(ending);
  const vo = VO.map((v) => (v.id === 'P2' && ending === 'post' ? { ...v, id: 'P2G' } : v));
  const sfx = [...SFX, ...SFX_END[ending]];
  const sec = (a: number, b: number, name: string, el: React.ReactNode) => (
    <Sequence from={F(a)} durationInFrames={F(b) - F(a)} name={name}>
      {el}
    </Sequence>
  );
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {sec(0, T.huh, '결과 먼저 · 처음과 4초 뒤 반반', <Hook />)}
      {sec(T.huh, T.tool, '반응 · 몽글이 갸웃', <Huh {...PICK.huh} />)}
      {sec(T.tool, T.use, '한 문장 · 도구 첫 화면', <Tool />)}
      {sec(T.use, T.bark, '쓰는 법', <Use />)}
      {sec(T.bark, T.wow, '기능 · 짖는 소리까지', <Bark />)}
      {sec(T.wow, T.why, '반응 · 몽글이 놀람', <Wow {...PICK.wow} />)}
      {sec(T.why, T.fix, '까닭 · 길이 4초', <Why />)}
      {sec(T.fix, T.again, '고치는 법 · 기본 2초', <Fix />)}
      {sec(T.again, T.cta, '전후 다시', <Again />)}
      <Sequence from={F(end)} durationInFrames={F(len) - F(end)} name="고정 엔딩">
        <Ending channel="yuhobuilds" voice={voice} />
      </Sequence>
      {/* 엔딩 첫 장이 빈 검정이라 자료 칸을 그 위에 0.2초 더 두고, 글이 선 뒤에 넘긴다(Y100 이해 시험 r1) */}
      <Sequence from={F(T.cta)} durationInFrames={F(end) - F(T.cta) + 6} name="자료 안내">
        <Cta ending={ending} />
      </Sequence>

      {bgm && <Audio src={staticFile(BGM.file)} volume={(f: number) => MASTER * BGM.vol * interpolate(f, [F(T.bark), F(T.bark + 0.1), F(T.bark + 0.9), F(T.bark + 1.2)], [1, 0.5, 0.5, 1], clamp) * interpolate(f, [F(end - 0.3), F(end + 0.6)], [1, 0.45], clamp) * interpolate(f, [F(len - BGM.fadeOut), F(len)], [1, 0], clamp)} />}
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

/** 핵심 장면만(장면 심사용) — 처음 사진 · 4초 뒤 영상 반반 → 얼굴로 다가감 → 몽글이 갸웃(소리째). */
export const SCENE_LEN = 3.7;
export const Scene: React.FC<{ title?: boolean }> = ({ title = false }) => (
  <AbsoluteFill style={{ backgroundColor: INK }}>
    <Sequence from={0} durationInFrames={F(T.huh)} name="결과 먼저">
      <Hook bare={!title} />
    </Sequence>
    <Sequence from={F(T.huh)} name="반응">
      <Huh {...PICK.huh} />
    </Sequence>
    <Sequence from={F(0.3)} name="말 P1">
      <Audio src={staticFile('vo/P1.wav')} volume={MASTER} />
    </Sequence>
    {SFX.filter((x) => x.at < T.tool).map((x, i) => (
      <Sequence key={i} from={F(x.at)} name={`효과음 ${x.file}`}>
        <Audio src={staticFile(`sfx/${x.file}.wav`)} volume={MASTER * x.v} />
      </Sequence>
    ))}
  </AbsoluteFill>
);
