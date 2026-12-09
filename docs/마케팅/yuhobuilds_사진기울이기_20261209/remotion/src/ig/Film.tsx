// 「사진을 기울이면 뒤가 따로 움직인다 — 무료 웹 도구 img-auto-parallax, 다만 세게 기울이면 번진다」 본편 — 12-04 반응 회복 개편 축 ①(시각 전후) 도구 편(장부 Y106, 12-09).
// 사진 칸은 모두 도구가 실제로 낸 화면이다: rec/mid · def · max은 같은 도구(공개 패키지 0.3.2)를 이 PC 크롬 WebGPU에서 1080×1920으로 띄워
// 기울임 값만 프레임마다 정해 찍은 것, rec/pg는 공식 놀이터(img-auto-parallax.vercel.app)에 사진을 넣는 실제 녹화다. 넣은 사진은 그림 모델로 만든 사진 꼴 그림이다.
// 화면 결: 원래 장면 위 그늘 + 큰 흰 SUIT 글자 · 짚는 곳 하나만 버터. 안전 영역 x 65~920 · y 269~1428. 끝 2.2초는 고정 엔딩(tools/편틀).
import React from 'react';
import { Audio } from '@remotion/media';
import { AbsoluteFill, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { Ending, ENDING_SECONDS } from '../lib/Ending';
import { KO } from '../lib/fonts';
import { clamp, IN_OUT, OUT } from '../lib/motion';
import { BGM, CTA_END, PG, T, VO } from './timeline';

export type Ending_ = 'dm' | 'post';
export const FPS = 30;
export const F = (s: number) => Math.round(s * FPS);
const lenOf = (e: Ending_) => CTA_END[e] + ENDING_SECONDS;
export const TOTAL = F(lenOf('dm'));
export const TOTAL_POST = F(lenOf('post'));
export const SCENE_F = F(T.tool);

const INK = '#0A0A0A';
const WHITE = '#FFFFFF';
const BUTTER = '#F5C445';
const MASTER = 0.8;
const LEFT = 84;

const useT = () => useCurrentFrame() / FPS;
const appear = (t: number, a: number, len = 0.2) => interpolate(t, [a, a + len], [0, 1], { ...clamp, easing: OUT });

// ───────── 부품 ─────────

const TopShade: React.FC<{ h?: number; o?: number }> = ({ h = 620, o = 1 }) => (
  <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: h, opacity: o, background: `linear-gradient(180deg, rgba(10,10,10,0.82) 0, rgba(10,10,10,0.6) ${h * 0.55}px, rgba(10,10,10,0) ${h}px)` }} />
);
const BottomShade: React.FC<{ h?: number }> = ({ h = 640 }) => (
  <div style={{ position: 'absolute', left: 0, bottom: 0, width: 1080, height: h, background: `linear-gradient(0deg, rgba(10,10,10,0.85) 0, rgba(10,10,10,0.55) ${h * 0.5}px, rgba(10,10,10,0) ${h}px)` }} />
);

/** 큰 머리 글 두 줄. 줄마다 들어올 때 한 번 튀어 오른다. */
const Title: React.FC<{ t: number; at: number; lines: string[]; top?: number; size?: number; gap?: number; out?: number }> = ({ t, at, lines, top = 300, size = 104, gap = 0.12, out }) => (
  <>
    {lines.map((s, i) => {
      const a = appear(t, at + i * gap, 0.14) * (out ? interpolate(t, [out - 0.08, out], [1, 0], clamp) : 1);
      if (a <= 0) return null;
      const pop = interpolate(t, [at + i * gap, at + i * gap + 0.1, at + i * gap + 0.22], [0.88, 1.04, 1], clamp);
      return (
        <div key={i} style={{ position: 'absolute', left: LEFT, top: top + i * size * 1.18, fontFamily: KO, fontWeight: 900, fontSize: size, lineHeight: 1.1, color: WHITE, letterSpacing: -3, opacity: a, transform: `scale(${pop})`, transformOrigin: '0% 60%', textShadow: '0 4px 18px rgba(10,10,10,0.55)', whiteSpace: 'nowrap' }}>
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

/** 작은 이름표(흰 바탕 검정 글) — 전후를 가른다. */
const Tag: React.FC<{ t: number; at: number; text: string; top: number; left?: number; out?: number }> = ({ t, at, text, top, left = LEFT, out }) => {
  const a = appear(t, at, 0.12) * (out ? interpolate(t, [out - 0.06, out], [1, 0], clamp) : 1);
  if (a <= 0) return null;
  return (
    <div style={{ position: 'absolute', left, top, padding: '14px 30px', background: WHITE, color: INK, fontFamily: KO, fontWeight: 900, fontSize: 62, borderRadius: 999, opacity: a, whiteSpace: 'nowrap', boxShadow: '0 4px 16px rgba(10,10,10,0.3)' }}>
      {text}
    </div>
  );
};

const Vid: React.FC<{ src: string; from?: number; rate?: number; style?: React.CSSProperties }> = ({ src, from = 0, rate = 1, style }) => (
  <OffthreadVideo src={staticFile(src)} startFrom={F(from)} playbackRate={rate} muted style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, objectFit: 'cover', ...style }} />
);

// ───────── 칸 ─────────

/** 1 결과 먼저(0~3.3초): 0.5초까지 멈춘 사진(「그냥 사진」) → 같은 자리에서 기울기 시작, 배와 산이 따로 움직인다. */
const Hook: React.FC<{ title?: boolean }> = ({ title = true }) => {
  const t = useT();
  const live = t >= 0.9;
  // 도구가 낸 깊이 지도가 앞 0.35~0.8초에 왼쪽부터 덮고, 0.8~1.25초에 다시 걷힌다(가까운 배 하얗게 · 먼 산 까맣게)
  const inX = interpolate(t, [0.25, 0.55], [0, 1080], { ...clamp, easing: IN_OUT });
  const outX = interpolate(t, [0.6, 0.9], [0, 1080], { ...clamp, easing: IN_OUT });
  const showDepth = t >= 0.25 && t < 0.9;
  // 처음 자리 사진을 반투명으로 겹친다 — 기울이면 배만 두 겹으로 어긋나고 산은 거의 겹친다(멈춘 장면으로도 「따로 움직인다」가 보이게)
  const ghost = interpolate(t, [0.9, 1.1, 2.9, 3.2], [0, 0.42, 0.42, 0], clamp);
  const g = appear(t, 0.9, 0.15);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {live ? (
        <Sequence from={F(0.9)}>
          <Vid src="rec/hook.mp4" rate={1.8} />
        </Sequence>
      ) : (
        <Img src={staticFile('rec/mid_0.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, objectFit: 'cover' }} />
      )}
      {showDepth && (
        <div style={{ position: 'absolute', left: outX, top: 0, width: Math.max(0, inX - outX), height: 1920, overflow: 'hidden' }}>
          <Img src={staticFile('rec/depth.jpg')} style={{ position: 'absolute', left: -outX, top: 0, width: 1080, height: 1920, objectFit: 'cover' }} />
        </div>
      )}
      {ghost > 0 && <Img src={staticFile('rec/mid_0.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, objectFit: 'cover', opacity: ghost }} />}
      {showDepth && <div style={{ position: 'absolute', left: (t < 0.58 ? inX : outX) - 5, top: 0, width: 10, height: 1920, background: BUTTER }} />}
      {title && <TopShade h={700} />}
      {/* 처음 자리 기준선 — 기울이면 배는 선에서 크게, 산은 조금 벗어난다 */}
      <div style={{ position: 'absolute', left: 712, top: 600, width: 0, height: 420, borderLeft: '8px dashed rgba(255,255,255,0.95)', opacity: g }} />
      <div style={{ position: 'absolute', left: 555, top: 1180, width: 0, height: 520, borderLeft: '8px dashed rgba(255,255,255,0.95)', opacity: g }} />
      <Tag t={t} at={0.9} text="산" top={1030} left={668} />
      <Tag t={t} at={0.9} text="배" top={1620} left={600} />
      {title && <Title t={t} at={0.05} lines={['사진을 기울이면', '뒤가 따로 움직인다']} top={290} size={100} />}
      <Tag t={t} at={0} text="그냥 사진" top={1290} out={0.25} />
      <Tag t={t} at={0.25} text="AI가 거리를 재면" top={1290} out={0.88} />
      <Tag t={t} at={0.9} text="기울이면 ↔" top={1290} />
    </AbsoluteFill>
  );
};

/** 2 한 문장(3.3~5.3초): 도구의 실제 첫 화면 + 이름. */
const Tool: React.FC = () => {
  const t = useT();
  // 놀이터의 결과 칸(꽃 사진)으로 다가간 화면 — 다음 칸에서 같은 자리에 배 사진이 들어온다(개발자 설치 화면은 보이지 않게)
  const scale = 1.95;
  const tx = 540 - 524;
  const ty = 1180 - 1594;
  return (
    <AbsoluteFill style={{ backgroundColor: WHITE }}>
      <AbsoluteFill style={{ transform: `translate(${tx}px, ${ty}px) scale(${scale})`, transformOrigin: '524px 1594px' }}>
        <Vid src="rec/pg.mp4" from={PG.useFrom - 0.6} />
      </AbsoluteFill>
      <TopShade h={680} />
      <Title t={t} at={0.05} lines={['설치 없이', '이 사이트에서']} top={290} size={100} />
      <Chip t={t} at={0.4} text="img-auto-parallax.vercel.app" top={1330} left={60} size={50} />
    </AbsoluteFill>
  );
};

/** 3 쓰는 법(5.3~8.4초): 실제 놀이터에 사진을 넣는다 → 결과 칸으로 다가간다(0.4초 만에 준비, 마우스로 기울임). */
const Use: React.FC = () => {
  const t = useT();
  const pgT = PG.useFrom + t; // 녹화 시각
  const k = 1 + 0 * pgT;
  const scale = 1 + 0.95 * k;
  // 결과 칸 가운데(녹화 1080×1920 좌표): x 524 · y 1594 → 화면 가운데 아래쪽(y 1180)으로 옮긴다
  const tx = (540 - 524) * k;
  const ty = (1180 - 1594) * k;
  return (
    <AbsoluteFill style={{ backgroundColor: WHITE }}>
      <AbsoluteFill style={{ transform: `translate(${tx}px, ${ty}px) scale(${scale})`, transformOrigin: '524px 1594px' }}>
        <Vid src="rec/pg.mp4" from={PG.useFrom} />
      </AbsoluteFill>
      <TopShade h={680} />
      <Title t={t} at={0.05} lines={['사진을 넣으면']} top={300} size={100} />
      <Chip t={t} at={PG.ready - PG.useFrom + 0.15} text="0.4초 만에 준비" top={445} size={72} />
    </AbsoluteFill>
  );
};

/** 4 기능(8.4~10.9초): 사진 → 깊이 지도로 넘어간다(가까운 배는 하얗게, 먼 산은 까맣게). */
const Depth: React.FC = () => {
  const t = useT();
  const w = interpolate(t, [0.35, 1.15], [0, 1080], { ...clamp, easing: IN_OUT });
  const z = interpolate(t, [0, 2.5], [1.0, 1.12], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <AbsoluteFill style={{ transform: `scale(${z})` }}>
        <Img src={staticFile('rec/mid_0.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, objectFit: 'cover' }} />
        <div style={{ position: 'absolute', left: 0, top: 0, width: w, height: 1920, overflow: 'hidden' }}>
          <Img src={staticFile('rec/depth.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, objectFit: 'cover' }} />
        </div>
        <div style={{ position: 'absolute', left: w - 4, top: 0, width: 8, height: 1920, background: BUTTER, opacity: w > 4 && w < 1076 ? 1 : 0 }} />
      </AbsoluteFill>
      <TopShade h={640} />
      <Title t={t} at={0.05} lines={['AI가 거리를 잰다']} top={300} size={100} />
      <Tag t={t} at={1.0} text="가까운 배 = 하얗게" top={1130} left={300} />
      <Tag t={t} at={1.35} text="먼 산 = 까맣게" top={560} left={470} />
    </AbsoluteFill>
  );
};

/** 5 기능(10.9~13.0초): 사진은 밖으로 안 나간다 — 넣은 뒤 페이지가 보낸 요청 0. */
const Priv: React.FC = () => {
  const t = useT();
  const z = interpolate(t, [0, 2.1], [1.0, 1.1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: '50% 60%' }}>
        <Vid src="rec/def.mp4" from={0.4} />
      </AbsoluteFill>
      <TopShade h={700} />
      <Title t={t} at={0.05} lines={['사진은 내 컴퓨터', '밖으로 안 나간다']} top={290} size={96} />
      <Chip t={t} at={0.55} text="사진 보낸 횟수 0" top={560} size={66} />
    </AbsoluteFill>
  );
};

/** 6 다만(13.0~16.2초): 세기를 끝까지 올려 기울이면 → 배 옆 물이 세로 줄무늬로 번진다(그 자리로 다가가 테를 두른다). */
const Limit: React.FC = () => {
  const t = useT();
  const still = t >= 1.5;
  const k = interpolate(t, [1.5, 2.1], [0, 1], { ...clamp, easing: IN_OUT });
  const scale = 1 + 1.8 * k + 0.12 * interpolate(t, [2.1, 3.2], [0, 1], clamp);
  // 번지는 자리(max45 좌표 — 배 앞머리 오른쪽 물 x 1010~1080 · y 1470~1770)는 사진 오른쪽 끝이라,
  // 오른쪽 끝(x 1080)을 축으로 키워 사진 가장자리가 화면 안으로 들어오지 않게 한다(옮기면 검은 빈 칸이 생겼다).
  const ox = 1080, oy = 1920;
  const tx = 0;
  const ty = 0;
  const ring = appear(t, 2.15, 0.18);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <AbsoluteFill style={{ transform: `translate(${tx}px, ${ty}px) scale(${scale})`, transformOrigin: `${ox}px ${oy}px` }}>
        {still ? (
          <Img src={staticFile('rec/max45.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920 }} />
        ) : (
          <Vid src="rec/max.mp4" />
        )}
      </AbsoluteFill>
      {ring > 0 && (
        <div style={{ position: 'absolute', left: 880, top: 1000, width: 190, height: 440, border: `10px solid ${BUTTER}`, borderRadius: 40, opacity: ring, transform: `scale(${interpolate(ring, [0, 1], [1.2, 1])})` }} />
      )}
      <TopShade h={680} />
      <Title t={t} at={0.05} lines={['다만 세게 기울이면']} top={300} size={96} />
      <Title t={t} at={2.15} lines={['배 옆 물이 줄무늬로']} top={420} size={96} />
      <Tag t={t} at={0.1} text="세게 기울이면" top={1300} out={1.5} />
    </AbsoluteFill>
  );
};

/** 7 전후 다시(16.2~18.4초): 같은 사진 · 같은 자리 — 멈춘 사진에서 살짝 기울인 판으로 선이 지나간다. */
const Again: React.FC = () => {
  const t = useT();
  const x = interpolate(t, [0.25, 1.1], [0, 1080], { ...clamp, easing: IN_OUT });
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Vid src="rec/def.mp4" from={0.6} />
      <div style={{ position: 'absolute', left: x, top: 0, width: 1080 - x, height: 1920, overflow: 'hidden' }}>
        <Img src={staticFile('rec/mid_0.jpg')} style={{ position: 'absolute', left: -x, top: 0, width: 1080, height: 1920, objectFit: 'cover' }} />
      </div>
      <div style={{ position: 'absolute', left: x - 4, top: 0, width: 8, height: 1920, background: WHITE, opacity: x > 4 && x < 1076 ? 1 : 0 }} />
      <TopShade h={680} />
      <Title t={t} at={0.05} lines={['살짝만 기울이면', '진짜 같다']} top={290} size={100} />
      <Tag t={t} at={0.0} text="그냥 사진" top={1290} left={600} out={0.9} />
      <Tag t={t} at={0.9} text="살짝 기울이면" top={1290} />
    </AbsoluteFill>
  );
};

/** 8 자료 안내(18.4초~엔딩 직전) */
const Cta: React.FC<{ ending: Ending_ }> = ({ ending }) => {
  const t = useT();
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <AbsoluteFill style={{ transform: `scale(${interpolate(t, [0, 4], [1.3, 1.42], clamp)})`, transformOrigin: '50% 75%' }}>
        <Vid src="rec/hook.mp4" from={0.3} rate={1.3} style={{ opacity: 0.6 }} />
      </AbsoluteFill>
      <TopShade h={760} />
      <BottomShade h={700} />
      <Title t={t} at={0.05} lines={['잘 되는 사진 고르는 법', '폰에서 기울이는 법']} top={300} size={82} />
      <Title t={t} at={0.55} lines={['PDF로 보내 드려요']} top={560} size={82} />
      {ending === 'dm' ? (
        <Chip t={t} at={1.2} text="댓글에 「기울여」" top={1250} size={84} />
      ) : (
        <Chip t={t} at={1.2} text="게시글 주소에서 PDF" top={1250} size={76} />
      )}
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
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {sec(0, T.tool, '결과 먼저 · 그냥 사진 → 기울이면', <Hook />)}
      {sec(T.tool, T.use, '한 문장 · 도구 첫 화면', <Tool />)}
      {sec(T.use, T.depth, '쓰는 법 · 놀이터에 사진 넣기', <Use />)}
      {sec(T.depth, T.priv, '기능 · 깊이 지도', <Depth />)}
      {sec(T.priv, T.limit, '기능 · 사진은 밖으로 안 나감', <Priv />)}
      {sec(T.limit, T.again, '다만 · 세게 기울이면 번짐', <Limit />)}
      {sec(T.again, T.cta, '전후 다시', <Again />)}
      <Sequence from={F(end)} durationInFrames={F(len) - F(end)} name="고정 엔딩">
        <Ending channel="yuhobuilds" voice={voice} />
      </Sequence>
      <Sequence from={F(T.cta)} durationInFrames={F(end) - F(T.cta) + 6} name="자료 안내">
        <Cta ending={ending} />
      </Sequence>
      {bgm && <Audio src={staticFile(BGM.file)} volume={(f: number) => MASTER * BGM.vol * interpolate(f, [F(end - 0.3), F(end + 0.6)], [1, 0.6], clamp) * interpolate(f, [F(len - BGM.fadeOut), F(len)], [1, 0], clamp)} />}
      {voice &&
        vo.map((v) => (
          <Sequence key={v.id} from={F(v.at)} name={`말 ${v.id}`}>
            <Audio src={staticFile(`vo/${v.id}.wav`)} volume={MASTER} />
          </Sequence>
        ))}
    </AbsoluteFill>
  );
};
