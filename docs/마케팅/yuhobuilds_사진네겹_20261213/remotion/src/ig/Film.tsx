// yuhobuilds Y122 「사진 한 장이 네 겹으로」 본편. 화면 결: 장면 위 그늘 + 큰 흰 글자(SUIT) · 버터 한 곳.
// 겹 그림(img/L1~L4)과 영상(vid/tool.mp4)은 banana3-25d-parallax가 이 PC에서 낸 그대로다. vid/card.mp4는 같은 렌더러에 몽글 겹 하나를 더해 다시 구운 것.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { KO } from '../lib/fonts';
import { Ending } from '../lib/Ending';
import { BGM, END, LEN, SFX, T, TG, VO } from './timeline';

export const FPS = 30;
const F = (s: number) => Math.round(s * FPS);
export const TOTAL = F(LEN);

const INK = '#0A0A0A';
const BUTTER = '#F5C445';
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const OUT = Easing.bezier(0.22, 1, 0.36, 1);
const IO = Easing.bezier(0.45, 0, 0.55, 1);
type Post = 'dm' | 'post';

const TimeCtx = React.createContext(0);
const useT = () => useCurrentFrame() / FPS + React.useContext(TimeCtx);
const ease = (t: number, a: number, d = 0.3) => interpolate(t, [a, a + d], [0, 1], { ...clamp, easing: OUT });

const Head: React.FC<{ at: number; to?: number; text: string; butter?: boolean; top?: number; size?: number; left?: number }> = ({ at, to = 99, text, butter, top = 300, size = 112, left = 84 }) => {
  const t = useT();
  if (t < at || t >= to) return null;
  const p = ease(t, at);
  return (
    <p style={{ position: 'absolute', left, top, margin: 0, fontFamily: KO, fontSize: size, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.12, whiteSpace: 'nowrap', color: butter ? BUTTER : '#fff', opacity: p, transform: `translateY(${(1 - p) * 28}px)`, textShadow: '0 4px 28px rgba(0,0,0,0.7)' }}>{text}</p>
  );
};

const TopShade: React.FC<{ to?: number; o?: number }> = ({ to = 620, o = 1 }) => (
  <AbsoluteFill style={{ opacity: o, background: `linear-gradient(180deg, rgba(10,10,10,0.72) 0px, rgba(10,10,10,0.42) ${to * 0.6}px, rgba(10,10,10,0) ${to}px)` }} />
);

const Layer: React.FC<{ n: 1 | 2 | 3 | 4; style?: React.CSSProperties }> = ({ n, style }) => (
  <Img src={staticFile(`img/L${n}.png`)} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, ...style }} />
);

/** 네 겹을 앞뒤로 벌려 비스듬히 본 판 — p 0이면 평평한 사진 한 장, 1이면 네 장이 앞뒤로 떨어져 있다 */
const Stack: React.FC<{ p: number; turn?: number; lift?: number }> = ({ p, turn = 0, lift = 0 }) => {
  const gap = 300 * p;
  return (
    <AbsoluteFill style={{ perspective: 2600, perspectiveOrigin: '50% 45%' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, transformStyle: 'preserve-3d', transform: `translateX(${-45 * p}px) translateY(${lift}px) scale(${1 - 0.4 * p}) rotateY(${-34 * p + turn}deg) rotateX(${7 * p}deg)` }}>
        {([1, 2, 3, 4] as const).map((n, i) => (
          <div key={n} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, transform: `translateZ(${(i - 1.5) * gap}px)`, transformStyle: 'preserve-3d', outline: `4px solid rgba(255,255,255,${0.75 * p})`, background: n === 1 ? 'transparent' : `rgba(255,255,255,${0.07 * p})`, boxShadow: p > 0.05 ? `0 30px 90px rgba(0,0,0,${0.45 * p})` : 'none' }}>
            <Layer n={n} />
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};

const Video: React.FC<{ file: string; from: number; to: number; skip?: number; push?: [number, number] }> = ({ file, from, to, skip = 0, push = [1, 1.04] }) => {
  const t = useT();
  const s = interpolate(t, [from, to], push, clamp);
  return <OffthreadVideo src={staticFile(`vid/${file}.mp4`)} trimBefore={F(skip)} muted style={{ width: 1080, height: 1920, objectFit: 'cover', transform: `scale(${s})` }} />;
};

// ① 0~2.35 사진 한 장 → 네 겹 → 도구 영상으로
const Hook: React.FC = () => {
  const t = useT();
  const open = interpolate(t, [T.split, T.four + 0.1], [0, 1], { ...clamp, easing: OUT });
  const close = interpolate(t, [T.dive, T.tool], [0, 1], { ...clamp, easing: IO });
  const p = open * (1 - close);
  const turn = interpolate(t, [T.four, T.dive], [0, -6], clamp);
  const zoom = interpolate(t, [0, T.split], [1.0, 1.03], clamp);
  return (
    <AbsoluteFill style={{ background: INK }}>
      <AbsoluteFill style={{ transform: `scale(${zoom})` }}>
        <Stack p={p} turn={turn} lift={80 * p} />
      </AbsoluteFill>
      <AbsoluteFill style={{ opacity: close }}>
        <Video file="tool" from={T.dive} to={T.tool} />
      </AbsoluteFill>
      <TopShade o={1} />
      <Head at={-1} to={T.four - 0.02} text="사진 한 장" />
      <Head at={T.four - 0.02} to={T.tool} text="네 겹으로" butter size={140} />
    </AbsoluteFill>
  );
};

// ② 2.35~7.2 도구가 낸 실제 영상
const Tool: React.FC = () => {
  return (
    <AbsoluteFill>
      <Video file="tool" from={T.tool} to={T.cut} skip={T.tool - T.dive} push={[1, 1.03]} />
      <TopShade to={700} />
      <Head at={T.tool} to={T.line - 0.05} text="깃허브 무료 도구" />
      <Head at={T.tool + 0.25} to={T.line - 0.05} text="banana3-25d-parallax" top={445} size={80} />
      <Head at={T.line - 0.05} to={T.cam} text="「입체 영상으로" />
      <Head at={T.line + 0.1} to={T.cam} text="만들어 줘」 한 줄" top={440} />
      <Head at={T.cam} text="카메라가 방 안으로" />
    </AbsoluteFill>
  );
};

// ③ 7.2~12.1 트리 · 소파 · 탁자를 따로 오려 어두운 바탕에 → 셋이 빠지면 빈 방(트리가 있던 자리 뒤 벽까지 새로 그림)
const Piece: React.FC<{ n: 2 | 3 | 4; at: number; dx: number; dy: number; s: number }> = ({ n, at, dx, dy, s }) => {
  const t = useT();
  const come = interpolate(t, [at - 0.12, at + 0.28], [0, 1], { ...clamp, easing: OUT });
  const go = interpolate(t, [T.empty - 0.1, T.empty + 0.45], [0, 1], { ...clamp, easing: IO });
  const drift = interpolate(t, [at, T.empty], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ opacity: come * (1 - go), transform: `translate(${dx * (1 - go) + (dx >= 0 ? 1 : -1) * 1500 * go}px, ${dy + (1 - come) * 120 - 14 * drift}px) scale(${s * (0.92 + 0.08 * come) * (1 + 0.03 * drift)})`, transformOrigin: '50% 50%', filter: 'drop-shadow(0 30px 50px rgba(0,0,0,0.7))' }}>
      <Layer n={n} />
    </AbsoluteFill>
  );
};

const Cut: React.FC = () => {
  const t = useT();
  const room = interpolate(t, [T.empty - 0.05, T.empty + 0.5], [0, 1], { ...clamp, easing: OUT });
  const z = interpolate(t, [T.empty, T.but], [1.12, 1.0], clamp);
  const lbl = (at: number) => interpolate(t, [at - 0.05, at + 0.2], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ background: '#141210' }}>
      <AbsoluteFill style={{ opacity: room, transform: `scale(${z})`, transformOrigin: '30% 55%' }}>
        <Layer n={1} />
      </AbsoluteFill>
      <Piece n={2} at={T.cut} dx={260} dy={-120} s={1.15} />
      <Piece n={3} at={T.sofa} dx={-200} dy={-40} s={1.05} />
      <Piece n={4} at={T.table} dx={0} dy={-260} s={0.95} />
      <TopShade />
      {t < T.empty && (
        <p style={{ position: 'absolute', left: 84, top: 300, margin: 0, fontFamily: KO, fontSize: 120, fontWeight: 800, letterSpacing: '-0.045em', color: '#fff', whiteSpace: 'nowrap', textShadow: '0 4px 28px rgba(0,0,0,0.7)' }}>
          <span style={{ opacity: lbl(T.cut) }}>트리</span>
          <span style={{ opacity: lbl(T.sofa) }}> · 소파</span>
          <span style={{ opacity: lbl(T.table) }}> · 탁자</span>
        </p>
      )}
      <Head at={T.empty} text="트리가 있던 자리" />
      <Head at={T.wall} text="벽까지 새로" top={430} butter />
    </AbsoluteFill>
  );
};

// ④ 12.1~17.45 다만 설치 · 한 편 3분
const Install: React.FC = () => {
  const t = useT();
  const z = interpolate(t, [T.but, T.card], [1.05, 1.14], clamp);
  const row = (n: number, at: number, a: string) => {
    const p = ease(t, at, 0.28);
    const dim = t >= T.min ? 0.8 : 1;
    return (
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 30, opacity: p * dim, transform: `translateX(${(1 - p) * 60}px)`, marginBottom: 64 }}>
        <span style={{ fontSize: 88, color: BUTTER, fontWeight: 800 }}>{n}</span>
        <span style={{ fontSize: 96, color: '#fff' }}>{a}</span>
      </div>
    );
  };
  const big = ease(t, T.min - 0.05, 0.25);
  return (
    <AbsoluteFill style={{ background: INK }}>
      <AbsoluteFill style={{ transform: `scale(${z})` }}>
        <OffthreadVideo src={staticFile('vid/tool.mp4')} trimBefore={F(1.5)} muted style={{ width: 1080, height: 1920, objectFit: 'cover', filter: 'blur(5px) brightness(0.62)' }} />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(10,10,10,0.6) 0%, rgba(10,10,10,0.45) 45%, rgba(10,10,10,0.2) 75%, rgba(10,10,10,0.5) 100%)' }} />
      <Head at={T.but} text="다만, 설치가 필요" />
      <div style={{ position: 'absolute', left: 52, top: 530, width: 900, height: 470, borderRadius: 36, background: 'rgba(10,10,10,0.5)', opacity: ease(t, T.s1 - 0.1, 0.3) }} />
      <div style={{ position: 'absolute', left: 84, top: 560, fontFamily: KO, fontWeight: 800, letterSpacing: '-0.045em', textShadow: '0 4px 24px rgba(0,0,0,0.85), 0 0 4px rgba(0,0,0,0.6)' }}>
        {row(1, T.s1, '구글 안티그래비티')}
        {row(2, T.s2, '도구 폴더 넣기')}
        {row(3, T.s3, '파이썬 · FFmpeg')}
      </div>
      {t >= T.min - 0.05 && (
        <p style={{ position: 'absolute', left: 84, top: 1080, margin: 0, fontFamily: KO, fontWeight: 800, fontSize: 200, letterSpacing: '-0.05em', color: BUTTER, opacity: big, transform: `scale(${0.9 + 0.1 * big})`, transformOrigin: '0 50%', textShadow: '0 6px 30px rgba(0,0,0,0.6)' }}>한 편 3분</p>
      )}
    </AbsoluteFill>
  );
};

// ⑤ 17.45~20.55 몽글 겹 하나 더 → 연말 카드
const Card: React.FC = () => {
  const t = useT();
  const z = interpolate(t, [T.card, T.card + 1.1], [1.55, 1.0], { ...clamp, easing: IO });
  return (
  <AbsoluteFill>
    <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: '56% 66%' }}>
      <Video file="card" from={T.card} to={T.reprise} skip={0.4} push={[1, 1.03]} />
    </AbsoluteFill>
    <TopShade to={700} />
    <Head at={T.card} to={T.xmas - 0.05} text="내 캐릭터도" />
    <Head at={T.mongle - 0.1} to={T.xmas - 0.05} text="겹 하나로 쏙" butter top={440} />
    <AbsoluteFill style={{ background: INK, opacity: interpolate(t, [T.card, T.card + 0.3], [1, 0], clamp), pointerEvents: 'none' }} />
    <Head at={T.xmas - 0.05} text="연말 카드" butter top={450} size={140} />
  </AbsoluteFill>
  );
};

// ⑥ 20.55~24.35 끝 — 가장 센 그림(몽글이 낀 연말 카드)을 밝게 이어 두고 자료 안내를 크게
const Cta: React.FC<{ ending: Post }> = ({ ending }) => {
  const t = useT();
  const post = ending === 'post';
  return (
    <AbsoluteFill style={{ background: INK }}>
      <Video file="card" from={T.reprise} to={END} skip={0.4 + (T.reprise - T.card)} push={[1.03, 1.08]} />
      <TopShade to={900} />
      <div style={{ position: 'absolute', left: 52, top: 270, width: 900, height: 470, borderRadius: 36, background: 'rgba(10,10,10,0.55)', opacity: interpolate(t, [T.reprise, T.reprise + 0.3], [0, 1], clamp) }} />
      <Head at={T.reprise} text="설치 순서 한 장" size={100} />
      <Head at={post ? TG.word - 0.1 : T.word - 0.12} text={post ? '게시글 주소에서' : '댓글에 「네겹」'} butter top={430} size={140} />
      <Head at={post ? TG.gift : T.gift - 0.1} text="PDF로 받기" top={600} size={96} />
    </AbsoluteFill>
  );
};

const Abs: React.FC<{ at: number; children: React.ReactNode }> = ({ at, children }) => (
  <TimeCtx.Provider value={at}>
    <AbsoluteFill>{children}</AbsoluteFill>
  </TimeCtx.Provider>
);

export const Film: React.FC<{ bgm?: boolean; voice?: boolean; ending?: Post }> = ({ bgm = true, voice = true, ending = 'dm' }) => {
  const seq = (a: number, b: number, name: string, el: React.ReactNode) => (
    <Sequence from={F(a)} durationInFrames={F(b) - F(a)} name={name} layout="none">
      <Abs at={F(a) / FPS}>{el}</Abs>
    </Sequence>
  );
  const bgmVol = (f: number) => {
    const s = f / FPS;
    return BGM.vol * interpolate(s, [END - 0.3, END + 0.6], [1, 0.75], clamp) * interpolate(s, [LEN - BGM.fadeOut, LEN], [1, 0], clamp);
  };
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {seq(0, T.tool, '사진 한 장 → 네 겹', <Hook />)}
      {seq(T.tool, T.cut, '도구가 낸 영상', <Tool />)}
      {seq(T.cut, T.but, '트리 · 소파 · 탁자 → 빈 자리', <Cut />)}
      {seq(T.but, T.card, '다만 설치 · 한 편 3분', <Install />)}
      {seq(T.card, T.reprise, '몽글 겹 → 연말 카드', <Card />)}
      {seq(T.reprise, END, '네 겹 다시 · 자료 안내', <Cta ending={ending} />)}
      <Sequence from={F(END)} durationInFrames={TOTAL - F(END)} name="고정 엔딩">
        <Ending channel="yuhobuilds" voice={voice} />
      </Sequence>
      {bgm && <Audio src={staticFile(BGM.file)} volume={bgmVol} />}
      {voice &&
        VO.map((v) => (
          <Sequence key={v.id} from={F(v.at)} name={`말 ${v.id}`}>
            <Audio src={staticFile(`vo/${v.id === 'P2' && ending === 'post' ? 'P2G' : v.id}.wav`)} />
          </Sequence>
        ))}
      {SFX.map((s, i) => (
        <Sequence key={i} from={F(s.at)} name={`효과음 ${s.file}`}>
          <Audio src={staticFile(`sfx/${s.file}.wav`)} volume={s.v} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
