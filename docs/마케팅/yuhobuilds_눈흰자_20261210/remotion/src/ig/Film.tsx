// 「몽글이 눈에 흰자가 생겼다 — AI 영상에 '눈 굴려' 한마디의 값」 본편(장부 Y110, 12-10 07시 회차 · 축 ② 실제 경험).
// 몽글이 화면은 모두 실제로 받은 AI 영상이다(public/vid — 12-02 Y100 양말 칸 o1 · o1b, 12-10 이 편이 새 장면에서 다시 구운 w1~w3 · k1~k3).
// 화면 결: 원래 장면 위 그늘 + 큰 흰 글자(SUIT) · 검정 · 흰 + 버터 한 색. 안전 영역 x 65~920 · y 269~1428. 끝 2.2초는 고정 엔딩(tools/편틀).
// 칸 바탕은 장면 칸과 먹색 · 종이색 칸을 번갈아 둔다(같은 구도 잇달아 붙이지 않기).
import React from 'react';
import { Audio } from '@remotion/media';
import { AbsoluteFill, Img, interpolate, Loop, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { Ending, ENDING_SECONDS } from '../lib/Ending';
import { KO } from '../lib/fonts';
import { clamp, OUT } from '../lib/motion';
import { BGM, CROP, EYE, LEN, LEN_POST, NUM, SFX, SFX_END, T, TG, TXT, VO } from './timeline';

export type Ending_ = 'dm' | 'post';

export const FPS = 30;
export const F = (s: number) => Math.round(s * FPS);
export const TOTAL = F(LEN);
export const TOTAL_POST = F(LEN_POST);
export const SCENE_LEN = T.count; // 핵심 장면(장면 심사) — 0초부터 구슬 눈이 흰자 눈이 되는 데까지

const INK = '#0A0A0A';
const BUTTER = '#F5C445';
const PAPER = '#F2ECE1';
const WHITE = '#FFFFFF';
const LEFT = 84;
const MASTER = 0.8;
const HOOK_DY = 165; // 훅 장면을 내려 두 줄 글자 아래에 눈송이가 오게 한다
const PW = 410; // 나란히 두 판의 폭 — 70~480 · 510~920(안전선 65~920)
const PX = [70, 510];

const appear = (t: number, a: number, len = 0.22) => interpolate(t, [a, a + len], [0, 1], { ...clamp, easing: OUT });
/** 시퀀스 안에서 지금 시각(초, 편 전체 기준). */
const useT = (start: number) => useCurrentFrame() / FPS + start;

type R = { x: number; y: number; w: number; h: number };

// ───────────────────────── 부품 ─────────────────────────

/** 큰 글 한 줄(SUIT 800). 들어올 때 한 번 튀어 오른다. */
const Line: React.FC<{ t: number; at: number; text: React.ReactNode; top: number; size?: number; color?: string; out?: number; cx?: number; left?: number; weight?: number; shadow?: boolean }> = ({ t, at, text, top, size = 96, color = WHITE, out, cx, left = LEFT, weight = 800, shadow = true }) => {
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
        fontWeight: weight,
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
  <div style={{ position: 'absolute', inset: 0, opacity: o, background: `linear-gradient(180deg, rgba(10,10,10,0.72) 0, rgba(10,10,10,0.55) ${solid}px, rgba(10,10,10,0) ${fade}px)` }} />
);

/** 받은 판(720×1280)을 화면 가득 — 소리는 끈다. zoom은 (ox, oy)를 기준으로 키운다. */
const Shot: React.FC<{ vid: string; from?: number; rate?: number; zoom?: number; ox?: number; oy?: number; dy?: number }> = ({ vid, from = 0, rate = 1, zoom = 1, ox = 540, oy = 960, dy = 0 }) => (
  <AbsoluteFill style={{ transform: `translateY(${dy}px) scale(${zoom})`, transformOrigin: `${ox}px ${oy}px` }}>
    <OffthreadVideo src={staticFile(`vid/${vid}`)} muted playbackRate={rate} trimBefore={Math.round(from * FPS)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  </AbsoluteFill>
);

/** 받은 판의 한 자리(crop, 720×1280 기준 px)를 폭 w로 잘라 움직이는 채로. loop(초)를 주면 from부터 그 길이만 되풀이한다. */
const VidCrop: React.FC<{ vid: string; from: number; crop: R; w: number; loop?: number; rate?: number; style?: React.CSSProperties; children?: React.ReactNode }> = ({ vid, from, crop, w, loop, rate = 1, style, children }) => {
  const k = w / crop.w;
  const video = <OffthreadVideo src={staticFile(`vid/${vid}`)} muted playbackRate={rate} trimBefore={Math.round(from * FPS)} style={{ position: 'absolute', left: -crop.x * k, top: -crop.y * k, width: 720 * k, height: 1280 * k }} />;
  return (
    <div style={{ position: 'absolute', width: w, height: crop.h * k, overflow: 'hidden', borderRadius: 22, backgroundColor: INK, ...style }}>
      {loop ? <Loop durationInFrames={Math.round((loop / rate) * FPS)} layout="none">{video}</Loop> : video}
      {children}
    </div>
  );
};

/** 작은 이름표(판 위) */
const Tag: React.FC<{ text: string; p: number; color?: string; bg?: string }> = ({ text, p, color = WHITE, bg = 'rgba(10,10,10,0.72)' }) => (
  <div style={{ position: 'absolute', left: 14, top: 12, padding: '6px 14px', borderRadius: 12, background: bg, color, fontFamily: KO, fontWeight: 800, fontSize: 40, letterSpacing: '-0.03em', opacity: p }}>{text}</div>
);

// ───────────────────────── 장면 ─────────────────────────

/** ① 훅 — 「"눈을 굴려" 했더니」 · 까만 구슬 눈 몽글이(w1 0초 — 0.5초까지 구슬 눈)가 눈을 굴리는 순간 사람 흰자 눈이 된다.
 *  1.2초에 눈 자리로 다가가 흰자를 크게. 소리 없이 0~2초만 봐도 「구슬 눈 → 흰자 눈」이 읽혀야 한다(12-04 개편 첫 3초 무음 관문). */
const Hook: React.FC = () => {
  const t = useT(0);
  // 장면 심사 v2 「흰자 변화가 작고 뒤 2초는 카메라만 다가감 — 넘김 · 2」로 v3: 0초부터 두 눈을 크게 잡고, 세 판의 흰자 순간을 1초 남짓씩 잇는다.
  const z = (a: number, b: number, z0: number) => z0 + 0.1 * interpolate(t, [a, b], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {t < T.close ? (
        <Shot vid="w1.mp4" from={0} zoom={z(0, T.close, 1.85)} ox={EYE.w1.x} oy={EYE.w1.y} dy={HOOK_DY} />
      ) : t < T.cut3 ? (
        <Sequence from={F(T.close)} layout="none">
          <Shot vid="w2.mp4" from={0.5} zoom={z(T.close, T.cut3, 2.0)} ox={EYE.w2.x} oy={EYE.w2.y} dy={HOOK_DY} />
        </Sequence>
      ) : (
        <Sequence from={F(T.cut3)} layout="none">
          <Shot vid="w3.mp4" from={0.5} zoom={z(T.cut3, T.count, 2.1)} ox={EYE.w2.x} oy={EYE.w2.y - 10} dy={HOOK_DY} />
        </Sequence>
      )}
      <TopShade solid={230} fade={760} o={0.78} />
      <Line t={t} at={-1} text={TXT.hook1} top={300} size={92} />
      <Line t={t} at={T.white} text={TXT.hook2} top={420} size={128} color={BUTTER} />
      <Line t={t} at={T.white} text={'첫 번째 영상'} top={1330} size={88} out={T.close} cx={540} />
      <Line t={t} at={T.close} text={'두 번째 영상도'} top={1330} size={88} out={T.cut3} cx={540} />
      <Line t={t} at={T.cut3} text={'세 번째 영상도'} top={1330} size={88} cx={540} />
    </AbsoluteFill>
  );
};

/** ② 다섯 번 다 — 12-02(양말 칸) 두 판과 12-10(눈송이 칸) 세 판의 눈 자리만 잘라 흰자가 생긴 구간을 되풀이. 하나씩 튀어 오른다. */
const Count: React.FC = () => {
  const t = useT(T.count);
  const cells = CROP.count;
  const all = 1 + 0.015 * interpolate(t, [T.count, T.why], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Line t={t} at={T.count - 0.2} text={TXT.count1} top={290} size={76} />
      <Line t={t} at={T.countAll} text={TXT.count2} top={398} size={112} color={BUTTER} />
      {cells.map((c, i) => {
        const at = T.pops[i];
        const p = appear(t, at, 0.18);
        if (p <= 0) return null;
        // 윗줄: 12월 2일 양말 장면 두 판(넓게) · 아랫줄: 12월 10일 눈송이 장면 세 판
        const top = i < 2;
        const w = top ? PW : 265;
        const h = w * (c.crop.h / c.crop.w);
        const x = top ? PX[i] : 70 + (i - 2) * (265 + 27);
        const y = top ? 640 : 1010;
        const pop = interpolate(t, [at, at + 0.1, at + 0.22], [0.82, 1.05, 1], clamp) * interpolate(t, [T.countAll, T.countAll + 0.1, T.countAll + 0.24], [1, 1.05, 1], clamp) * all;
        return (
          <React.Fragment key={i}>
            {(i === 0 || i === 2) && (
              <div style={{ position: 'absolute', left: 74, top: y - 66, fontFamily: KO, fontWeight: 800, fontSize: 48, color: top ? 'rgba(255,255,255,0.85)' : BUTTER, letterSpacing: '-0.03em', opacity: p }}>{c.label}</div>
            )}
            <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, opacity: p, transform: `scale(${pop})`, transformOrigin: '50% 60%' }}>
              <Sequence from={F(at - T.count)} layout="none">
                <VidCrop vid={c.vid} from={c.from} loop={c.loop} crop={c.crop} w={w} style={{ left: 0, top: 0 }} />
              </Sequence>
            </div>
          </React.Fragment>
        );
      })}
    </AbsoluteFill>
  );
};

/** ③ 왜 — 시작 그림의 구슬 눈 ↔ 받은 판의 흰자 눈을 크게 나란히. 「굴리는 걸 보이려고」 · 「사람 눈을 그렸다」. */
const Why: React.FC = () => {
  const t = useT(T.why);
  const S = PW;
  const H = CROP.why.h * (S / CROP.why.w);
  const aIn = appear(t, T.why - 0.2, 0.2), bIn = appear(t, T.whyB, 0.2);
  const drift = 1 + 0.015 * interpolate(t, [T.why, T.fix], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER }}>
      <Line t={t} at={T.why - 0.2} text={TXT.why1} top={290} size={84} color={INK} shadow={false} />
      <Line t={t} at={T.whyB} text={TXT.why2} top={398} size={112} color={INK} shadow={false} />
      <div style={{ position: 'absolute', left: PX[0], top: 600 + (1 - aIn) * 24, width: S, height: H, opacity: aIn, transform: `scale(${drift})` }}>
        <div style={{ position: 'absolute', inset: 0, borderRadius: 26, overflow: 'hidden' }}>
          <Img src={staticFile('still/start.jpg')} style={{ position: 'absolute', left: -CROP.why.x * (S / CROP.why.w), top: -CROP.why.y * (S / CROP.why.w), width: 720 * (S / CROP.why.w), height: 1280 * (S / CROP.why.w) }} />
        </div>
        <div style={{ position: 'absolute', left: 0, top: H + 18, width: S, textAlign: 'center', fontFamily: KO, fontWeight: 800, fontSize: 52, color: INK, letterSpacing: '-0.04em' }}>{TXT.whyA}</div>
      </div>
      <div style={{ position: 'absolute', left: PX[1], top: 600 + (1 - aIn) * 24, width: S, height: H, opacity: aIn, transform: `scale(${drift})` }}>
        {/* 말 「사람 눈을」 앞까지는 같은 판의 0~0.5초(구슬 눈)를 천천히, 그 뒤는 흰자 구간 — 같은 자리에서 바뀌는 것이 보이게 */}
        {t < T.whyB ? (
          <VidCrop vid="w1.mp4" from={0} rate={0.32} crop={CROP.why} w={S} style={{ left: 0, top: 0 }} />
        ) : (
          <Sequence from={F(T.whyB) - F(T.why)} layout="none">
            <VidCrop vid="w1.mp4" from={EYE.w1.whiteFrom} loop={EYE.w1.whiteLoop} crop={CROP.why} w={S} style={{ left: 0, top: 0, outline: `7px solid ${BUTTER}`, outlineOffset: -6, transform: `scale(${1 + 0.05 * (1 - bIn)})` }} />
          </Sequence>
        )}
        <div style={{ position: 'absolute', left: 0, top: H + 18, width: S, textAlign: 'center', fontFamily: KO, fontWeight: 800, fontSize: 52, color: INK, letterSpacing: '-0.04em' }}>{TXT.whyB}</div>
      </div>
    </AbsoluteFill>
  );
};

/** ④ 고침 — 눈 연기 말을 지우고 「두 눈은 끝까지 까만 구슬 그대로」 한 줄 · k1 받은 판(몸만 움찔 · 눈은 구슬 그대로)을 화면 가득. */
const Fix: React.FC = () => {
  const t = useT(T.fix);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid="k1.mp4" from={0} zoom={1.35 + 0.06 * interpolate(t, [T.fix, T.side], [0, 1], clamp)} ox={EYE.k1.x} oy={EYE.k1.y} />
      <TopShade solid={170} fade={760} o={0.66} />
      <Line t={t} at={T.fix - 0.2} text={TXT.fix1} top={290} size={80} />
      <Line t={t} at={T.fixLine} text={TXT.fix2} top={392} size={92} color={BUTTER} />
      <Line t={t} at={T.fixLine + 0.12} text={TXT.fix3} top={498} size={92} color={BUTTER} />
    </AbsoluteFill>
  );
};

/** ⑤ 전후 나란히 — 왼쪽 「눈을 굴려」 판(흰자 구간 되풀이) ↔ 오른쪽 「구슬 그대로」 판. 판 아래 숫자 「흰자 5/5」 · 「흰자 0/3」. */
const Side: React.FC = () => {
  const t = useT(T.side);
  const ph = CROP.side.h * (PW / CROP.side.w);
  const PY = 560;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Line t={t} at={T.side - 0.2} text={TXT.side1} top={290} size={84} />
      <Line t={t} at={T.rule} text={TXT.side2} top={398} size={104} color={BUTTER} />
      <div style={{ position: 'absolute', left: PX[0], top: PY, opacity: appear(t, T.side - 0.25, 0.2) }}>
        <VidCrop vid="w1.mp4" from={EYE.w1.whiteFrom} loop={EYE.w1.whiteLoop} crop={CROP.side} w={PW} style={{ left: 0, top: 0, outline: '5px solid rgba(255,255,255,0.22)', outlineOffset: -6 }}>
          <Tag text={TXT.sideA} p={appear(t, T.side + 0.15, 0.2)} />
        </VidCrop>
      </div>
      <div style={{ position: 'absolute', left: PX[1], top: PY, opacity: appear(t, T.side - 0.1, 0.2) }}>
        <VidCrop vid="k2.mp4" from={0.3} loop={2.4} crop={CROP.side} w={PW} style={{ left: 0, top: 0, outline: `7px solid ${BUTTER}`, outlineOffset: -6 }}>
          <Tag text={TXT.sideB} p={appear(t, T.side + 0.3, 0.2)} color={INK} bg={BUTTER} />
        </VidCrop>
      </div>
      <Line t={t} at={T.side + 0.45} text={NUM.white} top={PY + ph + 30} size={88} cx={PX[0] + PW / 2} />
      <Line t={t} at={T.side + 0.6} text={NUM.bead} top={PY + ph + 30} size={88} cx={PX[1] + PW / 2} color={BUTTER} />
    </AbsoluteFill>
  );
};

/** ⑥ 자료 안내 — 「눈 대신 쓸 몸 동작 표」 · 표의 세 줄(실제로 넣어 본 말) · 「댓글에 「눈」 / PDF로 드려요」(게시글판 「게시글 주소에서 / PDF로 받으세요」). */
const Cta: React.FC<{ ending: Ending_ }> = ({ ending }) => {
  const t = useT(T.cta);
  const post = ending === 'post';
  const rows = TXT.table;
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER }}>
      <Line t={t} at={T.cta - 0.2} text={TXT.cta1} top={286} size={88} color={INK} shadow={false} />
      {/* 전후 두 판을 다시 — 「눈을 굴려」(흰자 구간 되풀이) → 「구슬 그대로」 */}
      <div style={{ position: 'absolute', left: 70, top: 396, opacity: appear(t, T.cta - 0.2, 0.2) }}>
        <VidCrop vid="w3.mp4" from={EYE.w2.whiteFrom} loop={EYE.w2.whiteLoop} crop={CROP.ctaPair} w={385} style={{ left: 0, top: 0 }}>
          <Tag text={TXT.sideA} p={appear(t, T.cta + 0.2, 0.2)} />
        </VidCrop>
      </div>
      <svg width={70} height={90} viewBox="0 0 70 90" style={{ position: 'absolute', left: 460, top: 396 + 192 - 45, opacity: appear(t, T.cta - 0.1, 0.2) }}>
        <path d="M14 12 L52 45 L14 78" fill="none" stroke={INK} strokeWidth={14} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div style={{ position: 'absolute', left: 535, top: 396, opacity: appear(t, T.cta - 0.1, 0.2) }}>
        <VidCrop vid="k1.mp4" from={0.2} crop={CROP.ctaPair} w={385} style={{ left: 0, top: 0, outline: `7px solid ${BUTTER}`, outlineOffset: -6 }}>
          <Tag text={TXT.sideB} p={appear(t, T.cta + 0.4, 0.2)} color={INK} bg={BUTTER} />
        </VidCrop>
      </div>
      <Line t={t} at={T.cta - 0.2} text={NUM.white} top={806} size={78} color={INK} shadow={false} cx={262} />
      <Line t={t} at={T.cta - 0.1} text={NUM.bead} top={806} size={78} color={'#B07D00'} shadow={false} cx={727} />
      {rows.map((r, i) => {
        const at = T.cta + 0.35 + i * 0.16;
        const p = appear(t, at, 0.2);
        const y = 920 + i * 92;
        return (
          <div key={i} style={{ position: 'absolute', left: 70, top: y + (1 - p) * 16, width: 850, height: 80, opacity: p, borderRadius: 20, background: '#FFFFFF', boxShadow: '0 8px 24px rgba(60,40,0,0.14)', display: 'flex', alignItems: 'center', fontFamily: KO, letterSpacing: '-0.04em' }}>
            <span style={{ flex: '0 0 380px', paddingLeft: 30, fontSize: 46, fontWeight: 700, color: 'rgba(10,10,10,0.55)', textDecoration: 'none' }}>{r[0]}</span>
            <svg width={60} height={50} viewBox="0 0 60 50"><path d="M8 25 L46 25 M32 10 L48 25 L32 40" fill="none" stroke={INK} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" /></svg>
            <span style={{ paddingLeft: 22, fontSize: 46, fontWeight: 800, color: INK }}>{r[1]}</span>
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
    const duck = 1 - (1 - BGM.duck / BGM.vol) * interpolate(s, [T.white - 0.05, T.white + 0.1, T.close + 0.4, T.close + 0.7], [0, 1, 1, 0], clamp) * 0.5;
    const tail = interpolate(s, [end - 0.3, end + 0.6], [1, 0.45], clamp) * interpolate(s, [len - BGM.fadeOut, len], [1, 0], clamp);
    return MASTER * BGM.vol * fadeIn * duck * tail;
  };
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {seq(0, T.count, '훅 · 흰자가 생겼다', <Hook />)}
      {seq(T.count, T.why, '다섯 번 다', <Count />)}
      {seq(T.why, T.fix, '왜 · 사람 눈을 그렸다', <Why />)}
      {seq(T.fix, T.side, '고침 · 구슬 그대로', <Fix />)}
      {seq(T.side, T.cta, '전후 나란히', <Side />)}
      <Sequence from={F(end)} durationInFrames={F(len) - F(end)} name="고정 엔딩">
        <Ending channel="yuhobuilds" voice={voice} />
      </Sequence>
      {/* 엔딩 첫 장이 빈 검정이라 자료 칸을 그 위에 0.2초 더 두고 넘긴다(Y88 · Y111과 같다) */}
      <Sequence from={F(T.cta)} durationInFrames={F(end) - F(T.cta) + 6} name="자료 안내">
        <Cta ending={ending} />
      </Sequence>

      {bgm && (
        <Sequence from={F(BGM.from)} name="배경음">
          <Audio src={staticFile(BGM.file)} trimBefore={F(BGM.skip)} volume={(f: number) => bgmVol(f + F(BGM.from))} />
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

/** 핵심 장면(장면 심사) — 시청자가 보는 그대로 0초부터. */
export const Scene: React.FC = () => <Film />;
