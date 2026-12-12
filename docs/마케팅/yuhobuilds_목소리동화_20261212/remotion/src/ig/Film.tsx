// 「목소리 8초로 잠자리 동화 — 무료 웹 데모 OmniVoice, 다만 TV 켜고 녹음하면 웅웅」 본편 — 12-04 반응 회복 개편 축 ①(오디오 전후) 도구 편(장부 Y109, 12-12).
// 파형 막대는 모두 실제 소리에서 뽑은 값이다(src/wave.json — 넣은 목소리 8.48초, 웹 데모가 낸 결과 159.99초, 같은 줄을 조용한 방 판 · TV 켜고 판으로 낸 소리).
// rec/demo.mp4는 웹 데모(k2-fsa/OmniVoice)를 실제로 써 본 녹화, vid/s*.mp4는 몽글 펠트 장면(Flow Omni 1.2 Flash · GPT 시작 그림).
// 화면 결: 원래 장면 위 그늘 + 큰 흰 SUIT 글자 · 짚는 곳 하나만 버터. 안전 영역 x 65~920 · y 269~1428. 끝 2.2초는 고정 엔딩(tools/편틀).
import React from 'react';
import { Audio } from '@remotion/media';
import { AbsoluteFill, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { Ending, ENDING_SECONDS } from '../lib/Ending';
import { KO } from '../lib/fonts';
import { clamp, IN_OUT, OUT } from '../lib/motion';
import { BGM, CTA_END, REAL, REC, T, VO } from './timeline';
import WAVE from '../wave.json';

export type Ending_ = 'dm' | 'post';
export const FPS = 30;
export const F = (s: number) => Math.round(s * FPS);
const lenOf = (e: Ending_) => CTA_END[e] + ENDING_SECONDS;
export const TOTAL = F(lenOf('dm'));
export const TOTAL_POST = F(lenOf('post'));
export const SCENE_F = F(T.tool);

const INK = '#0A0A0A';
const NIGHT = '#0D1526';
const WHITE = '#FFFFFF';
const BUTTER = '#F5C445';
const MASTER = 0.8;
const LEFT = 84;

const useT = () => useCurrentFrame() / FPS;
const appear = (t: number, a: number, len = 0.2) => interpolate(t, [a, a + len], [0, 1], { ...clamp, easing: OUT });

// ───────── 부품 ─────────

const TopShade: React.FC<{ h?: number; o?: number }> = ({ h = 620, o = 1 }) => (
  <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: h, opacity: o, background: `linear-gradient(180deg, rgba(10,10,10,0.84) 0, rgba(10,10,10,0.62) ${h * 0.55}px, rgba(10,10,10,0) ${h}px)` }} />
);
const BottomShade: React.FC<{ h?: number }> = ({ h = 640 }) => (
  <div style={{ position: 'absolute', left: 0, bottom: 0, width: 1080, height: h, background: `linear-gradient(0deg, rgba(10,10,10,0.85) 0, rgba(10,10,10,0.55) ${h * 0.5}px, rgba(10,10,10,0) ${h}px)` }} />
);
/** 웹 화면 위 머리 글 그늘 — 뒤의 영어 글자가 비치지 않게 글 자리까지는 불투명으로 덮는다. */
const SolidShade: React.FC<{ h?: number }> = ({ h = 640 }) => (
  <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: h, background: `linear-gradient(180deg, rgba(10,10,10,1) 0, rgba(10,10,10,1) ${h * 0.8}px, rgba(10,10,10,0) ${h}px)` }} />
);

/** 큰 머리 글. 줄마다 들어올 때 한 번 튀어 오른다. */
const Title: React.FC<{ t: number; at: number; lines: string[]; top?: number; size?: number; gap?: number; out?: number; left?: number; color?: string[] }> = ({ t, at, lines, top = 300, size = 100, gap = 0.12, out, left = LEFT, color = [] }) => (
  <>
    {lines.map((s, i) => {
      const a = appear(t, at + i * gap, 0.14) * (out ? interpolate(t, [out - 0.08, out], [1, 0], clamp) : 1);
      if (a <= 0) return null;
      const pop = interpolate(t, [at + i * gap, at + i * gap + 0.1, at + i * gap + 0.22], [0.88, 1.04, 1], clamp);
      return (
        <div key={i} style={{ position: 'absolute', left, top: top + i * size * 1.18, fontFamily: KO, fontWeight: 900, fontSize: size, lineHeight: 1.1, color: color[i] ?? WHITE, letterSpacing: -3, opacity: a, transform: `scale(${pop})`, transformOrigin: '0% 60%', textShadow: '0 4px 18px rgba(10,10,10,0.55)', whiteSpace: 'nowrap' }}>
          {s}
        </div>
      );
    })}
  </>
);

/** 버터 밑판 한 곳(짚는 곳). */
const Chip: React.FC<{ t: number; at: number; text: string; top: number; left?: number; size?: number; out?: number }> = ({ t, at, text, top, left = LEFT, size = 64, out }) => {
  const a = appear(t, at, 0.16) * (out ? interpolate(t, [out - 0.08, out], [1, 0], clamp) : 1);
  if (a <= 0) return null;
  const pop = interpolate(t, [at, at + 0.1, at + 0.22], [0.85, 1.05, 1], clamp);
  return (
    <div style={{ position: 'absolute', left, top, padding: `${size * 0.22}px ${size * 0.42}px`, background: BUTTER, color: INK, fontFamily: KO, fontWeight: 900, fontSize: size, lineHeight: 1.1, letterSpacing: -2, borderRadius: 18, opacity: a, transform: `scale(${pop})`, transformOrigin: '0% 50%', whiteSpace: 'nowrap', boxShadow: '0 6px 22px rgba(10,10,10,0.35)' }}>
      {text}
    </div>
  );
};

/** 작은 이름표(흰 바탕 검정 글). */
const Tag: React.FC<{ t: number; at: number; text: string; top: number; left?: number; out?: number; size?: number }> = ({ t, at, text, top, left = LEFT, out, size = 60 }) => {
  const a = appear(t, at, 0.12) * (out ? interpolate(t, [out - 0.06, out], [1, 0], clamp) : 1);
  if (a <= 0) return null;
  return (
    <div style={{ position: 'absolute', left, top, padding: '14px 30px', background: WHITE, color: INK, fontFamily: KO, fontWeight: 900, fontSize: size, borderRadius: 999, opacity: a, whiteSpace: 'nowrap', boxShadow: '0 4px 16px rgba(10,10,10,0.3)' }}>
      {text}
    </div>
  );
};

const Vid: React.FC<{ src: string; from?: number; rate?: number; style?: React.CSSProperties }> = ({ src, from = 0, rate = 1, style }) => (
  <OffthreadVideo src={staticFile(src)} startFrom={F(from)} playbackRate={rate} muted style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, objectFit: 'cover', ...style }} />
);

/** 웹 녹화를 (cx, cy) 둘레로 s배 당겨 화면 (540, ty)에 둔다. */
const Rec: React.FC<{ from: number; cx: number; cy: number; s: number; ty?: number; rate?: number }> = ({ from, cx, cy, s, ty = 1150, rate = 1 }) => (
  <AbsoluteFill style={{ transform: `translate(${540 - cx}px, ${ty - cy}px) scale(${s})`, transformOrigin: `${cx}px ${cy}px` }}>
    <Vid src="rec/demo.mp4" from={from} rate={rate} />
  </AbsoluteFill>
);

/** 실제 소리 파형 막대 한 줄. bars는 0~1(실제 소리의 40ms 남짓 구간 세기, dB 눈금). */
const Bars: React.FC<{ bars: number[]; x: number; y: number; w: number; h: number; color?: string; dim?: string; play?: number; gap?: number }> = ({ bars, x, y, w, h, color = WHITE, dim, play = -1, gap = 0.34 }) => {
  const bw = w / bars.length;
  return (
    <>
      {bars.map((v, i) => {
        const hh = Math.max(6, v * h);
        const done = play >= 0 && i / bars.length <= play;
        return <div key={i} style={{ position: 'absolute', left: x + i * bw + (bw * gap) / 2, top: y + (h - hh) / 2, width: bw * (1 - gap), height: hh, borderRadius: 99, background: dim && !done && play >= 0 ? dim : color }} />;
      })}
    </>
  );
};

/** 2분 40초 결과를 여러 줄로 깐 파형. reveal 0~1에 따라 줄이 차례로 써진다. */
const ROWS = 8;
const LongWave: React.FC<{ reveal: number; top: number; rowH: number; color?: string; play?: number }> = ({ reveal, top, rowH, color = BUTTER, play = -1 }) => {
  const per = Math.floor(WAVE.out.bars.length / ROWS);
  return (
    <>
      {Array.from({ length: ROWS }, (_, r) => {
        const k = interpolate(reveal, [r / ROWS, (r + 1) / ROWS], [0, 1], clamp);
        if (k <= 0) return null;
        const rowBars = WAVE.out.bars.slice(r * per, (r + 1) * per);
        const p = play < 0 ? -1 : interpolate(play * ROWS - r, [0, 1], [0, 1], clamp);
        return (
          <div key={r} style={{ position: 'absolute', left: 60, top: top + r * rowH, width: 960 * k, height: rowH, overflow: 'hidden' }}>
            <Bars bars={rowBars} x={0} y={rowH * 0.1} w={960} h={rowH * 0.8} color={color} dim="rgba(245,196,69,0.45)" play={p} />
          </div>
        );
      })}
    </>
  );
};

// ───────── 칸 ─────────

/** 1 결과 먼저(0~3.0초): 넣은 목소리 「0:08」 한 줄 → 0.45초부터 같은 화면이 「2:40」 결과 파형 여덟 줄로 가득 찬다. */
const GROW = 0.45;
const Hook: React.FC<{ title?: boolean; big?: boolean }> = ({ title = true, big = false }) => {
  const t = useT();
  const reveal = interpolate(t, [GROW, GROW + 1.0], [0, 1], { ...clamp, easing: IN_OUT });
  const strip = interpolate(t, [GROW - 0.05, GROW + 0.25], [1, 0], clamp);
  const play = interpolate(t, [GROW + 1.0, 3.0], [0, 0.14], clamp);
  const top = big ? 640 : 680;
  const rowH = big ? 102 : 96;
  return (
    <AbsoluteFill style={{ background: `radial-gradient(120% 80% at 50% 55%, #1B2A47 0%, ${NIGHT} 55%, ${INK} 100%)` }}>
      {/* 넣은 목소리 8초 — 가운데 한 줄 */}
      {strip > 0 && (
        <div style={{ opacity: strip }}>
          <Bars bars={WAVE.ref.bars} x={300} y={1020} w={480} h={150} color={WHITE} />
        </div>
      )}
      <Tag t={t} at={0} text="목소리 0:08" top={1220} left={330} out={GROW + 0.1} />
      <LongWave reveal={reveal} top={top} rowH={rowH} play={play} />
      <Tag t={t} at={GROW + 0.7} text="동화 2:40" top={top + ROWS * rowH + 40} left={LEFT} />
      {title && <Title t={t} at={0.05} lines={['목소리 8초로', '동화 2분 40초']} top={290} size={104} gap={0.4} color={[WHITE, BUTTER]} />}
    </AbsoluteFill>
  );
};

/** 2 한 문장(3.0~5.3초): 웹 데모 첫 화면 + 이름. */
const Tool: React.FC = () => {
  const t = useT();
  const s = interpolate(t, [0, 2.3], [1.32, 1.4], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: WHITE }}>
      <Rec from={REC.top} cx={420} cy={250} s={s} ty={980} />
      <SolidShade h={640} />
      <Title t={t} at={0.05} lines={['설치 없이', '무료 웹 데모']} top={290} size={100} />
      <Chip t={t} at={0.45} text="OmniVoice" top={1330} size={84} />
    </AbsoluteFill>
  );
};

/** 3 쓰는 법 ①(5.3~6.6초): 읽을 글을 붙인다. */
const UseA: React.FC = () => {
  const t = useT();
  return (
    <AbsoluteFill style={{ backgroundColor: WHITE }}>
      <Rec from={REC.text} cx={540} cy={1000} s={interpolate(t, [0, 1.3], [1.25, 1.34], clamp)} ty={1140} />
      <SolidShade h={560} />
      <Title t={t} at={0.05} lines={['① 읽을 글 붙이고']} top={320} size={96} />
    </AbsoluteFill>
  );
};

/** 3 쓰는 법 ②(6.6~7.9초): 목소리 8초를 올린다 — 파형과 「0:08」이 그려진다. */
const UseB: React.FC = () => {
  const t = useT();
  const ring = appear(t, 0.55, 0.18);
  return (
    <AbsoluteFill style={{ backgroundColor: WHITE }}>
      <Rec from={REC.voice} cx={540} cy={1640} s={interpolate(t, [0, 1.3], [1.45, 1.55], clamp)} ty={1150} />
      <SolidShade h={560} />
      <Title t={t} at={0.05} lines={['② 목소리 올리고']} top={320} size={96} />
      {ring > 0 && <div style={{ position: 'absolute', left: 50, top: 930, width: 980, height: 330, border: `12px solid ${BUTTER}`, borderRadius: 40, opacity: ring, transform: `scale(${interpolate(ring, [0, 1], [1.08, 1])})` }} />}
    </AbsoluteFill>
  );
};

/** 3 쓰는 법 ③(7.9~8.9초): Generate를 누른다. */
const UseC: React.FC = () => {
  const t = useT();
  const press = REC.press;
  const click = 13.26 - press; // 녹화에서 누른 때
  const ring = appear(t, click - 0.1, 0.14);
  return (
    <AbsoluteFill style={{ backgroundColor: WHITE }}>
      <Rec from={press} cx={540} cy={1620} s={interpolate(t, [0, 1.0], [1.5, 1.62], clamp)} ty={1150} />
      <SolidShade h={560} />
      <Title t={t} at={0.05} lines={['③ 누르면']} top={320} size={96} />
      {ring > 0 && <div style={{ position: 'absolute', left: 30, top: 1010, width: 1020, height: 180, border: `12px solid ${BUTTER}`, borderRadius: 40, opacity: ring, transform: `scale(${interpolate(t, [click - 0.1, click + 0.1, click + 0.3], [1.1, 0.96, 1], clamp)})` }} />}
    </AbsoluteFill>
  );
};

/** 4 결과(8.9~11.2초): 웹 데모 결과 칸 「2:40」 · Done — 결과 첫머리 소리가 실제로 나온다.
 *  녹화 좌표: 결과 파형 y 1365 · 「2:40」 (966, 1412). 「2:40」이 안전선(x 920) 안에 오게 x 700을 가운데로 둔다. */
const Result: React.FC = () => {
  const t = useT();
  const ring = appear(t, 0.35, 0.18);
  const s = interpolate(t, [0, 2.3], [1.12, 1.18], clamp);
  const rx = 540 + (966 - 700) * s, ry = 1150 + (1412 - 1400) * s;
  return (
    <AbsoluteFill style={{ backgroundColor: WHITE }}>
      <AbsoluteFill style={{ transform: `translate(${540 - 700}px, ${1150 - 1400}px) scale(${s})`, transformOrigin: '700px 1400px' }}>
        <Vid src="rec/demo.mp4" from={REC.done} />
      </AbsoluteFill>
      <SolidShade h={560} />
      <Title t={t} at={0.05} lines={['2분 40초 동화 완성']} top={320} size={92} />
      <Tag t={t} at={0.5} text="길이 0:08 → 2:40" top={1500} left={LEFT} size={64} />
      {ring > 0 && <div style={{ position: 'absolute', left: rx - 115, top: ry - 60, width: 230, height: 120, border: `12px solid ${BUTTER}`, borderRadius: 32, opacity: ring, transform: `scale(${interpolate(ring, [0, 1], [1.15, 1])})` }} />}
    </AbsoluteFill>
  );
};

/** 5 잠자리(11.2~13.6초): 몽글이 이불 속에서 그 목소리를 듣다 스르르 잠든다(Omni s1). */
const Bed: React.FC = () => {
  const t = useT();
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <AbsoluteFill style={{ transform: `scale(${interpolate(t, [0, 2.4], [1.0, 1.06], clamp)})`, transformOrigin: '50% 55%' }}>
        <Vid src="vid/s1.mp4" from={0.2} />
      </AbsoluteFill>
      <TopShade h={680} />
      <Title t={t} at={0.05} lines={['그 목소리 들으며', '스르르']} top={290} size={100} />
    </AbsoluteFill>
  );
};

/** 6 조용한 방 판(13.6~16.3초): 잠든 몽글 위, 조용한 방에서 녹음한 판의 실제 소리 — 말 사이가 바닥까지 내려간다. */
const Quiet: React.FC = () => {
  const t = useT();
  const play = interpolate(t, [0.1, 2.8], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <AbsoluteFill style={{ transform: `scale(${interpolate(t, [0, 2.7], [1.12, 1.2], clamp)})`, transformOrigin: '50% 50%' }}>
        <Vid src="vid/s1c.mp4" from={1.4} rate={0.9} style={{ filter: 'brightness(0.55)' }} />
      </AbsoluteFill>
      <TopShade h={640} />
      <BottomShade h={760} />
      <Title t={t} at={0.05} lines={['조용한 방에서', '녹음한 판']} top={290} size={100} />
      <Bars bars={WAVE.clean.bars} x={60} y={1180} w={960} h={240} color={WHITE} dim="rgba(255,255,255,0.35)" play={play} />
      <Tag t={t} at={0.6} text="말 사이 = 조용" top={1460} />
    </AbsoluteFill>
  );
};

/** 7 다만(16.3~19.1초): TV를 켜고 녹음한 판 — 같은 줄인데 말 사이 바닥이 웅웅 소리로 차 있다(두 판 나란히). */
const Limit: React.FC = () => {
  const t = useT();
  const tv = appear(t, 0.9, 0.25);
  const ring = appear(t, 1.6, 0.18);
  return (
    <AbsoluteFill style={{ background: `linear-gradient(180deg, ${INK} 0%, #1A1A1A 100%)` }}>
      <Title t={t} at={0.05} lines={['다만 TV 켜고', '녹음하면']} top={290} size={100} />
      <Tag t={t} at={0.2} text="조용한 방" top={640} size={50} />
      <Bars bars={WAVE.clean.bars} x={60} y={740} w={960} h={200} color="rgba(255,255,255,0.75)" />
      {tv > 0 && (
        <div style={{ opacity: tv }}>
          <Tag t={t} at={0.9} text="TV 켜고" top={1010} size={50} />
          <Bars bars={WAVE.tv.bars} x={60} y={1110} w={960} h={200} color={BUTTER} />
        </div>
      )}
      {/* 말 사이(첫 문장 끝 1.2초 언저리) — 조용한 판은 바닥, TV 판은 막대가 서 있다 */}
      {ring > 0 && <div style={{ position: 'absolute', left: 405, top: 700, width: 170, height: 650, border: `12px solid ${BUTTER}`, borderRadius: 36, opacity: ring, transform: `scale(${interpolate(ring, [0, 1], [1.12, 1])})` }} />}
      <Chip t={t} at={1.75} text="말 사이에 웅웅" top={1360} size={72} />
    </AbsoluteFill>
  );
};

/** 8 깸(19.1~20.6초): TV 켜고 판 「잘 자, 별들아」가 나오자 몽글이 벌떡(Omni s2). */
const Wake: React.FC = () => {
  const t = useT();
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <AbsoluteFill style={{ transform: `scale(${interpolate(t, [0, 1.5], [1.04, 1.1], clamp)})`, transformOrigin: '50% 52%' }}>
        <Vid src="vid/s2.mp4" from={0} />
      </AbsoluteFill>
      <TopShade h={600} />
      <Title t={t} at={0.05} lines={['웅웅…?!']} top={300} size={110} />
      <Tag t={t} at={0.15} text="TV 켜고 녹음한 판" top={1330} />
    </AbsoluteFill>
  );
};

/** 9 전후 다시(20.6~22.9초): 0:08 → 2:40을 한 번 더, 크게. */
const Again: React.FC = () => <Hook title={false} big />;
const AgainTitle: React.FC = () => {
  const t = useT();
  return (
    <AbsoluteFill>
      <Title t={t} at={0.05} lines={['조용한 방에서', '내 목소리로만']} top={290} size={100} color={[WHITE, BUTTER]} />
    </AbsoluteFill>
  );
};

/** 10 자료 안내(22.9초~엔딩 직전) */
const Cta: React.FC<{ ending: Ending_ }> = ({ ending }) => {
  const t = useT();
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <AbsoluteFill style={{ transform: `scale(${interpolate(t, [0, 4], [1.18, 1.28], clamp)})`, transformOrigin: '50% 58%' }}>
        <Vid src="vid/s1.mp4" from={2.4} rate={0.6} style={{ filter: 'brightness(0.5)' }} />
      </AbsoluteFill>
      <TopShade h={760} />
      <BottomShade h={700} />
      <Title t={t} at={0.05} lines={['녹음 잘 하는 법', '동화 글 예시']} top={300} size={86} />
      <Title t={t} at={0.55} lines={['PDF로 보내 드려요']} top={560} size={86} />
      {ending === 'dm' ? <Chip t={t} at={1.2} text="댓글에 「동화」" top={1250} size={84} /> : <Chip t={t} at={1.2} text="게시글 주소에서 PDF" top={1250} size={76} />}
    </AbsoluteFill>
  );
};

/** 장면 심사용 핵심 장면 — 첫 칸 그대로. */
export const Scene: React.FC = () => <Hook />;

export const Film: React.FC<{ bgm?: boolean; voice?: boolean; ending?: Ending_ }> = ({ bgm = true, voice = true, ending = 'dm' }) => {
  const len = lenOf(ending);
  const end = CTA_END[ending];
  const vo = VO.map((v) => (v.id === 'P2' && ending === 'post' ? { ...v, id: 'P2G' } : v));
  const sec = (a: number, b: number, name: string, el: React.ReactNode) => (
    <Sequence from={F(a)} durationInFrames={F(b) - F(a)} name={name}>
      {el}
    </Sequence>
  );
  // 실제 결과 소리가 나오는 동안 배경음을 낮춘다(소리 차이를 들려주는 편)
  const duck = (f: number) => {
    let k = 1;
    for (const r of REAL) {
      const a = F(r.at), b = F(r.at + 2.8);
      k = Math.min(k, interpolate(f, [a - 6, a, b, b + 6], [1, 0.35, 0.35, 1], clamp));
    }
    return k;
  };
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {sec(0, T.tool, '결과 먼저 · 목소리 0:08 → 동화 2:40', <Hook />)}
      {sec(T.tool, T.useA, '한 문장 · 웹 데모 첫 화면', <Tool />)}
      {sec(T.useA, T.useB, '쓰는 법 ① 글', <UseA />)}
      {sec(T.useB, T.useC, '쓰는 법 ② 목소리', <UseB />)}
      {sec(T.useC, T.result, '쓰는 법 ③ 누름', <UseC />)}
      {sec(T.result, T.bed, '결과 2:40 · Done', <Result />)}
      {sec(T.bed, T.quiet, '잠자리 · 몽글 스르르', <Bed />)}
      {sec(T.quiet, T.limit, '조용한 방 판 소리', <Quiet />)}
      {sec(T.limit, T.wake, '다만 · TV 켜고 판', <Limit />)}
      {sec(T.wake, T.again, '몽글 벌떡', <Wake />)}
      {sec(T.again, T.cta, '전후 다시', <><Again /><AgainTitle /></>)}
      <Sequence from={F(end)} durationInFrames={F(len) - F(end)} name="고정 엔딩">
        <Ending channel="yuhobuilds" voice={voice} />
      </Sequence>
      <Sequence from={F(T.cta)} durationInFrames={F(end) - F(T.cta) + 6} name="자료 안내">
        <Cta ending={ending} />
      </Sequence>
      {bgm && <Audio src={staticFile(BGM.file)} volume={(f: number) => MASTER * BGM.vol * duck(f) * interpolate(f, [F(end - 0.3), F(end + 0.6)], [1, 0.6], clamp) * interpolate(f, [F(len - BGM.fadeOut), F(len)], [1, 0], clamp)} />}
      {voice &&
        vo.map((v) => (
          <Sequence key={v.id} from={F(v.at)} name={`말 ${v.id}`}>
            <Audio src={staticFile(`vo/${v.id}.wav`)} volume={MASTER} />
          </Sequence>
        ))}
      {voice &&
        REAL.map((r) => (
          <Sequence key={r.file} from={F(r.at)} name={`실제 결과 소리 ${r.file}`}>
            <Audio src={staticFile(r.file)} volume={MASTER * r.vol} />
          </Sequence>
        ))}
    </AbsoluteFill>
  );
};
