// yuhobuilds Y119 「먼저 나온 19번」 본편. 화면 결: 장면 위 그늘 + 큰 흰 글자(SUIT) · 버터 한 곳. 번호 화면은 AI가 만든 HTML을 크롬에서 눌러 찍은 것 그대로다.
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
const RED = 'rgb(179,38,30)'; // 실제 화면의 바탕색
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const OUT = Easing.bezier(0.22, 1, 0.36, 1);
const IO = Easing.bezier(0.45, 0, 0.55, 1);
type Post = 'dm' | 'post';

const TimeCtx = React.createContext(0);
const useT = () => useCurrentFrame() / FPS + React.useContext(TimeCtx);
const ease = (t: number, a: number, d = 0.3) => interpolate(t, [a, a + d], [0, 1], { ...clamp, easing: OUT });

const Head: React.FC<{ at: number; to?: number; text: string; butter?: boolean; top?: number; size?: number; left?: number }> = ({ at, to = 99, text, butter, top = 286, size = 104, left = 84 }) => {
  const t = useT();
  if (t < at || t >= to) return null;
  const p = ease(t, at);
  return (
    <p style={{ position: 'absolute', left, top, margin: 0, fontFamily: KO, fontSize: size, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.12, whiteSpace: 'nowrap', color: butter ? BUTTER : '#fff', opacity: p, transform: `translateY(${(1 - p) * 28}px)`, textShadow: '0 4px 24px rgba(0,0,0,0.55)' }}>{text}</p>
  );
};

const LowShade: React.FC<{ from?: number; o?: number }> = ({ from = 1330, o = 1 }) => (
  <AbsoluteFill style={{ opacity: o, background: `linear-gradient(180deg, rgba(10,10,10,0) ${from}px, rgba(10,10,10,0.94) ${from + 110}px, ${INK} 1920px)` }} />
);

/** 펠트 칸 — Flow Omni 판 */
const Felt: React.FC<{ file: string; from: number; to: number; skip?: number; rate?: number; push?: [number, number]; origin?: string; dy?: number }> = ({ file, from, to, skip = 0, rate = 1, push = [1.02, 1.1], origin = '50% 58%', dy = 0 }) => {
  const t = useT();
  const s = interpolate(t, [from, to], push, clamp);
  return (
    <AbsoluteFill style={{ background: INK }}>
      <OffthreadVideo src={staticFile(`vid/${file}.mp4`)} trimBefore={F(skip)} playbackRate={rate} muted style={{ width: 1080, height: 1920, objectFit: 'cover', transform: `translateY(${dy}px) scale(${s})`, transformOrigin: origin }} />
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(10,10,10,0.6) 0%, rgba(10,10,10,0.2) 24%, rgba(10,10,10,0) 34%)' }} />
    </AbsoluteFill>
  );
};

const Blur: React.FC<{ src: string; dim?: number }> = ({ src, dim = 0.4 }) => (
  <AbsoluteFill>
    <Img src={staticFile(`still/${src}.jpg`)} style={{ width: 1080, height: 1920, objectFit: 'cover', filter: `blur(22px) brightness(${dim})`, transform: 'scale(1.12)' }} />
  </AbsoluteFill>
);

/** 실제 번호 화면(세로로 연 첫 대화 판) — 위아래는 같은 바탕색으로 잇는다. pop이면 번호가 바뀌는 순간 */
const Screen: React.FC<{ n: 16 | 17 | 18; pop?: number; zoom?: number }> = ({ n, pop = -9, zoom = 1 }) => {
  const t = useT();
  const b = interpolate(t, [pop, pop + 0.08, pop + 0.32], [0, 1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: RED }}>
      <Img src={staticFile(`real/a${n}v.png`)} style={{ position: 'absolute', left: 0, top: 380, width: 1080, height: 1256, transform: `scale(${zoom + b * 0.07})`, transformOrigin: '50% 56%' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 540, background: `linear-gradient(180deg, ${RED} 90%, rgba(179,38,30,0) 100%)` }} />
      {/* 화면 맨 아래 작은 안내 줄은 릴스 글 자리라 같은 바탕색으로 덮는다 */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 1500, bottom: 0, background: RED }} />
    </AbsoluteFill>
  );
};

/** 누른 자리 */
const Tap: React.FC<{ at: number; x: number; y: number; size?: number }> = ({ at, x, y, size = 150 }) => {
  const t = useT();
  if (t < at - 0.3 || t > at + 0.5) return null;
  const come = interpolate(t, [at - 0.3, at], [0, 1], { ...clamp, easing: OUT });
  const wave = interpolate(t, [at, at + 0.5], [0, 1], clamp);
  return (
    <>
      <div style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: size, background: 'rgba(255,255,255,0.5)', border: '5px solid #fff', boxSizing: 'border-box', opacity: come * (1 - wave), transform: `scale(${1.6 - 0.8 * come})` }} />
      <div style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: size, border: '7px solid #fff', boxSizing: 'border-box', opacity: t >= at ? 0.9 * (1 - wave) : 0, transform: `scale(${1 + wave * 2.2})` }} />
    </>
  );
};

// ① 0~2.45 진동벨 더미 → 화면 한 장
const Hook: React.FC = () => {
  const t = useT();
  const p = interpolate(t, [T.swap - 0.06, T.swap + 0.24], [0, 1], { ...clamp, easing: IO });
  return (
    <AbsoluteFill>
      <Felt file="b1" skip={0.25} from={0} to={T.swap + 0.3} push={[1.02, 1.1]} origin="45% 60%" />
      <AbsoluteFill style={{ transform: `translateY(${(1 - p) * 1920}px)`, boxShadow: '0 -30px 80px rgba(0,0,0,0.5)' }}>
        <Screen n={16} pop={T.swap + 0.24} zoom={interpolate(t, [T.swap, T.ask], [1, 1.06], clamp)} />
      </AbsoluteFill>
      <Head at={-1} to={T.swap + 0.08} text="진동벨 대신" />
      <Head at={T.swap + 0.1} text="화면 한 장" />
    </AbsoluteFill>
  );
};

// ② 2.45~7.35 한 줄 → 누르면 다음 번호 → 딩동
const Ask: React.FC = () => {
  const t = useT();
  const p = ease(t, T.ask - 0.2);
  if (t < T.tap1 - 0.32)
    return (
      <AbsoluteFill>
        <Blur src="i_bells" dim={0.42} />
        <Head at={T.ask} text="AI 대화창에 한 줄" />
        <p style={{ position: 'absolute', left: 84, top: 560, margin: 0, fontFamily: KO, fontSize: 88, fontWeight: 800, lineHeight: 1.26, letterSpacing: '-0.045em', color: '#fff', opacity: p, transform: `translateY(${(1 - p) * 30}px) scale(${interpolate(t, [T.ask, T.tap1], [1, 1.05], clamp)})`, transformOrigin: '0 0', textShadow: '0 4px 24px rgba(0,0,0,0.6)' }}>
          「누르면
          <br />
          다음 번호가
          <br />
          크게 떠야 해」
        </p>
        <LowShade />
      </AbsoluteFill>
    );
  const after = t >= T.tap1 + 0.1;
  const ring = [0, 0.18, 0.36];
  return (
    <AbsoluteFill>
      <Screen n={after ? 17 : 16} pop={T.tap1 + 0.1} zoom={interpolate(t, [T.tap1 - 0.3, T.chime, T.chime + 0.2, T.first], [1, 1.05, 1.12, 1.18], clamp)} />
      {t >= T.chime &&
        ring.map((d) => {
          const w = interpolate((t - T.chime - d) % 1.1, [0, 1], [0, 1], clamp);
          return t < T.chime + d ? null : <div key={d} style={{ position: 'absolute', left: 540 - 330, top: 1050 - 330, width: 660, height: 660, borderRadius: 660, border: '6px solid rgba(255,255,255,0.75)', boxSizing: 'border-box', opacity: 0.8 * (1 - w), transform: `scale(${0.75 + w * 0.9})` }} />;
        })}
      <Tap at={T.tap1} x={540} y={1060} size={190} />
      <Head at={T.tap1 - 0.3} to={T.chime} text="누르면 다음 번호" />
      <Head at={T.chime} text="딩동은 알아서 넣음" butter size={98} />
    </AbsoluteFill>
  );
};

/** 이름 대신 번호 — 손님 머리 위 */
const Tag: React.FC<{ at: number; x: number; y: number; text: string; butter?: boolean }> = ({ at, x, y, text, butter }) => {
  const p = ease(useT(), at);
  return <p style={{ position: 'absolute', left: x - 170, width: 340, top: y, margin: 0, textAlign: 'center', fontFamily: KO, fontSize: 58, whiteSpace: 'nowrap', fontWeight: 800, letterSpacing: '-0.04em', color: butter ? BUTTER : '#fff', opacity: p, transform: `translateY(${(1 - p) * 20}px)`, textShadow: '0 4px 18px rgba(0,0,0,0.85)' }}>{text}</p>;
};

// ③ 7.35~10.95 떡볶이는 19번이 먼저, 눌러도 18번
const First: React.FC = () => {
  const t = useT();
  const p = ease(t, T.tap2 - 0.42, 0.34);
  const after = t >= T.tap2 + 0.1;
  const b = interpolate(t, [T.tap2 + 0.1, T.tap2 + 0.18, T.tap2 + 0.42], [0, 1, 0], clamp);
  return (
    <AbsoluteFill>
      <Felt file="f1" skip={0.1} from={T.first} to={T.more} push={[1.02, 1.09]} origin="50% 62%" dy={10} />
      <Tag at={T.first + 0.25} x={232} y={590} text="까몽 18번" />
      <Tag at={T.first + 0.95} x={730} y={590} text="마린 19번" butter />
      <Head at={T.first + 0.2} to={T.tap2 - 0.4} text="먼저 나온 건 19번" size={100} />
      {t > T.tap2 - 0.42 && (
        <div style={{ position: 'absolute', left: 84, top: 240, width: 836, height: 340, borderRadius: 26, overflow: 'hidden', background: RED, opacity: p, transform: `translateY(${(1 - p) * -60}px)`, boxShadow: '0 24px 60px rgba(0,0,0,0.55)' }}>
          <Img src={staticFile(`real/a${after ? 18 : 17}.png`)} style={{ position: 'absolute', left: -52, top: -135, width: 940, transform: `scale(${1 + b * 0.06})`, transformOrigin: '50% 52%' }} />
        </div>
      )}
      <Tap at={T.tap2} x={502} y={410} />
      <LowShade from={1250} o={0.95} />
      <Head at={T.tap2 + 0.15} text="눌러도 18번" top={1306} size={108} />
    </AbsoluteFill>
  );
};

// ④ 10.95~14.1 한 줄 더
const More: React.FC = () => {
  const t = useT();
  const z = interpolate(t, [T.more, T.pick], [1, 1.06], clamp);
  const row = (at: number) => ({ opacity: ease(t, at), transform: `translateY(${(1 - ease(t, at)) * 30}px)` });
  return (
    <AbsoluteFill>
      <OffthreadVideo src={staticFile('vid/f1.mp4')} trimBefore={F(0.6)} muted style={{ width: 1080, height: 1920, objectFit: 'cover', filter: 'blur(9px) brightness(0.42)', transform: `scale(${1.1 * z})` }} />
      <Head at={T.more} text="한 줄 더" />
      <div style={{ position: 'absolute', left: 84, top: 560, transform: `scale(${z})`, transformOrigin: '0 0', fontFamily: KO, fontSize: 96, fontWeight: 800, lineHeight: 1.28, letterSpacing: '-0.045em', color: '#fff', textShadow: '0 4px 24px rgba(0,0,0,0.6)' }}>
        <div style={row(T.more + 0.35)}>「먼저 나온 번호를</div>
        <div style={{ ...row(T.more + 0.65), color: BUTTER }}>골라서</div>
        <div style={row(T.more + 0.95)}>부를 수 있게 해 줘」</div>
      </div>
      <LowShade />
    </AbsoluteFill>
  );
};

// ⑤ 14.1~17.85 19를 누르면 19 → 새 대화 세 번 다
const Pick: React.FC = () => {
  const t = useT();
  if (t < T.three - 0.06) {
    const after = t >= T.call - 0.1;
    const b = interpolate(t, [T.call - 0.1, T.call, T.call + 0.26], [0, 1, 0], clamp);
    const z = interpolate(t, [T.pick, T.three], [1, 1.04], clamp);
    // 첫 대화의 둘째 화면을 위(큰 번호 칸) · 아래(조리 중 단추 칸)로 나눠 쌓는다
    return (
      <AbsoluteFill style={{ background: '#2a2a2a' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 930, background: RED, overflow: 'hidden' }}>
          <Img src={staticFile(`real/b${after ? 19 : 17}_big.png`)} style={{ position: 'absolute', left: 140, top: 320, width: 800, transform: `scale(${z + b * 0.07})`, transformOrigin: '50% 48%' }} />
        </div>
        <div style={{ position: 'absolute', left: 0, top: 930, width: 1080, height: 990, overflow: 'hidden' }}>
          <Img src={staticFile(`real/b${after ? 19 : 17}_wait.png`)} style={{ position: 'absolute', left: 0, top: -74, width: 1080 }} />
        </div>
        <Tap at={T.tap3} x={400} y={1030} size={140} />
        <Head at={T.pick} to={T.call - 0.1} text="19번을 누르면" />
        <Head at={T.call - 0.1} text="바로 19번" butter />
        <LowShade from={1240} />
      </AbsoluteFill>
    );
  }
  const cards = ['b19_big', 'c19', 'd19'];
  return (
    <AbsoluteFill>
      <Blur src="i_first" dim={0.3} />
      <Head at={T.three} text="새로 세 번 시켜도 19번" butter size={86} top={262} />
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${interpolate(t, [T.three, T.eat], [1, 1.04], clamp)})`, transformOrigin: '46% 45%' }}>
        {cards.map((c, k) => {
          const p = ease(t, T.three + k * 0.25);
          // 큰 번호 둘레만 보이게 — 첫 대화 판은 1534×1600, 나머지는 1280×800
          const w = k === 0 ? 640 : 960;
          return (
            <div key={c} style={{ position: 'absolute', left: 100, top: 410 + k * 330, width: 800, height: 300, borderRadius: 24, overflow: 'hidden', background: k === 0 ? RED : INK, opacity: p, transform: `translateX(${(1 - p) * 120}px)`, boxShadow: '0 20px 50px rgba(0,0,0,0.5)' }}>
              <Img src={staticFile(`real/${c}.png`)} style={{ position: 'absolute', left: (800 - w) / 2, top: [-172, -152, -147][k], width: w }} />
              <span style={{ position: 'absolute', left: 30, top: 24, fontFamily: KO, fontSize: 42, fontWeight: 800, letterSpacing: '-0.04em', color: k === 1 ? INK : '#fff' }}>새 대화 {k + 1}</span>
            </div>
          );
        })}
      </div>
      <LowShade from={1400} />
    </AbsoluteFill>
  );
};

// ⑥ 17.85~20.95 마린은 받았고 까몽은 아직
const Eat: React.FC = () => (
  <AbsoluteFill>
    <Felt file="e2" skip={0.3} rate={1.12} from={T.eat} to={T.cta} push={[1.02, 1.12]} origin="62% 60%" dy={60} />
    <Head at={T.eat + 0.1} to={T.wait} text="19번 마린은 먹는 중" size={98} />
    <Head at={T.wait} text="18번 까몽은 아직" butter />
    <LowShade o={0.85} />
  </AbsoluteFill>
);

// ⑦ 20.95~25.05 자료 안내
const Cta: React.FC<{ ending: Post }> = ({ ending }) => {
  const t = useT();
  const post = ending === 'post';
  const z = interpolate(t, [T.cta, END], [1, 1.07], clamp);
  const row = (n: number, at: number, a: string, b: string) => {
    const p = ease(t, at);
    return (
      <div style={{ display: 'flex', gap: 34, alignItems: 'flex-start', marginBottom: 56, opacity: p, transform: `translateY(${(1 - p) * 30}px)` }}>
        <span style={{ fontSize: 76, color: '#b9b9b9' }}>{n}</span>
        <span style={{ fontSize: 76, color: '#fff', lineHeight: 1.24 }}>
          {a}
          <br />
          {b}
        </span>
      </div>
    );
  };
  return (
    <AbsoluteFill>
      <OffthreadVideo src={staticFile('vid/e2.mp4')} trimBefore={F(0.2)} playbackRate={0.85} muted style={{ width: 1080, height: 1920, objectFit: 'cover', filter: 'blur(5px) brightness(0.5)', transform: `translateY(60px) scale(${1.12 * z})`, transformOrigin: '50% 60%' }} />
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(10,10,10,0.5) 0%, rgba(10,10,10,0.28) 60%, rgba(10,10,10,0.55) 100%)' }} />
      <Head at={T.cta + 0.05} text="이 두 줄" />
      <div style={{ position: 'absolute', left: 84, top: 500, transform: `scale(${z})`, transformOrigin: '0 0', fontFamily: KO, fontWeight: 800, letterSpacing: '-0.045em', textShadow: '0 4px 24px rgba(0,0,0,0.6)' }}>
        {row(1, T.cta + 0.2, '화면을 누르면', '다음 번호가 크게')}
        {row(2, T.cta + 0.45, '먼저 나온 번호를 골라', '남은 번호는 그대로')}
      </div>
      <Head at={post ? TG.word - 0.1 : T.word - 0.1} text={post ? '게시글 주소에서' : '댓글에 「번호」'} butter top={1150} size={110} />
      <Head at={post ? TG.gift : T.gift} text="그대로 붙일 글 PDF" top={1292} size={68} />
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
      {seq(0, T.ask, '진동벨 더미 → 화면 한 장', <Hook />)}
      {seq(T.ask, T.first, '한 줄 → 누르면 다음 번호 → 딩동', <Ask />)}
      {seq(T.first, T.more, '19번이 먼저 · 눌러도 18번', <First />)}
      {seq(T.more, T.pick, '한 줄 더', <More />)}
      {seq(T.pick, T.eat, '19를 누르면 19 · 세 번 다', <Pick />)}
      {seq(T.eat, T.cta, '마린은 받고 까몽은 아직', <Eat />)}
      {seq(T.cta, END, '자료 안내', <Cta ending={ending} />)}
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
