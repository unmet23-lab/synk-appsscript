// yuhobuilds Y112 「거실 뛰는 강아지 영상, 배경만 지우기」 본편. 화면 결: 장면 위 그늘 + 큰 흰 글자(SUIT) · 버터 한 곳.
// vid/r1.mp4 = BEN3에 넣은 영상 그대로(720p), vid/dog.webm = BEN3가 낸 투명 영상, vid/web.mp4 = 데모 화면 실제 녹화, vid/s1.mp4 = 몽글이 앉은 눈길(Omni 4K).
import React from 'react';
import { AbsoluteFill, Audio, Easing, Freeze, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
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
const FULL: React.CSSProperties = { position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, objectFit: 'cover' };
const CHECKER = 'repeating-conic-gradient(#cfcfcf 0 25%, #f2f2f2 0 50%) 0 0 / 72px 72px';

const TimeCtx = React.createContext(0);
const useT = () => useCurrentFrame() / FPS + React.useContext(TimeCtx);
const ease = (t: number, a: number, d = 0.3) => interpolate(t, [a, a + d], [0, 1], { ...clamp, easing: OUT });

const Head: React.FC<{ at: number; to?: number; text: string; butter?: boolean; top?: number; size?: number; left?: number }> = ({ at, to = 99, text, butter, top = 300, size = 112, left = 84 }) => {
  const t = useT();
  if (t < at || t >= to) return null;
  const p = ease(t, at);
  return (
    <p style={{ position: 'absolute', left, top, margin: 0, fontFamily: KO, fontSize: size, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.12, whiteSpace: 'nowrap', color: butter ? BUTTER : '#fff', opacity: p, transform: `translateY(${(1 - p) * 28}px)`, textShadow: '0 4px 28px rgba(0,0,0,0.75), 0 0 4px rgba(0,0,0,0.5)' }}>{text}</p>
  );
};

const TopShade: React.FC<{ to?: number; o?: number }> = ({ to = 640, o = 1 }) => (
  <AbsoluteFill style={{ opacity: o, background: `linear-gradient(180deg, rgba(10,10,10,0.74) 0px, rgba(10,10,10,0.45) ${to * 0.6}px, rgba(10,10,10,0) ${to}px)` }} />
);

/** 넣은 영상(거실) — 도구에 올린 파일 그대로 */
const Room: React.FC<{ skip?: number }> = ({ skip = 0 }) => <OffthreadVideo src={staticFile('vid/r1.mp4')} trimBefore={F(skip)} muted style={FULL} />;
/** 도구가 낸 투명 강아지 */
const Dog: React.FC<{ skip?: number; rate?: number }> = ({ skip = 0, rate = 1 }) => (
  <OffthreadVideo src={staticFile('vid/dog.webm')} transparent trimBefore={F(skip)} playbackRate={rate} muted style={FULL} />
);
/** 몽글이 앉은 눈길 + 투명 강아지 = 연말 영상 카드 */
const Card: React.FC<{ skip?: number; plate?: number }> = ({ skip = 0, plate = 0 }) => (
  <AbsoluteFill>
    <OffthreadVideo src={staticFile('vid/s1.mp4')} trimBefore={F(plate)} muted style={FULL} />
    <Dog skip={skip} />
  </AbsoluteFill>
);

// ① 0~2.7 어지러운 거실 → 같은 강아지가 눈길을 뜀(밀어 바꿈)
const Hook: React.FC = () => {
  const t = useT();
  const w = interpolate(t, [T.wipe, T.wiped], [0, 100], { ...clamp, easing: IO });
  const z = interpolate(t, [0, T.web], [1.0, 1.05], clamp);
  return (
    <AbsoluteFill style={{ background: INK }}>
      <AbsoluteFill style={{ transform: `scale(${z})` }}>
        <Room />
        <AbsoluteFill style={{ clipPath: `inset(0 ${100 - w}% 0 0)` }}>
          <Card />
        </AbsoluteFill>
        {w > 0 && w < 100 && <div style={{ position: 'absolute', top: 0, left: `${w}%`, width: 8, height: 1920, marginLeft: -4, background: '#fff', boxShadow: '0 0 30px rgba(255,255,255,0.8)' }} />}
      </AbsoluteFill>
      <TopShade />
      <Head at={-1} to={T.bg - 0.05} text="거실 강아지 영상" />
      <Head at={T.bg - 0.05} text="배경만 쏙" butter size={150} />
    </AbsoluteFill>
  );
};

/** 뒤에 깔리는 거실 영상(흐리게) — 실제 화면 판이 떠 있는 바탕 */
const Backdrop: React.FC<{ skip?: number }> = ({ skip = 0 }) => (
  <AbsoluteFill style={{ background: INK }}>
    <AbsoluteFill style={{ filter: 'blur(26px) brightness(0.42)', transform: 'scale(1.12)' }}>
      <Room skip={skip} />
    </AbsoluteFill>
  </AbsoluteFill>
);

/** 실제 녹화에서 볼 자리만 판에 크게 — x · y는 녹화 속 왼쪽 위 자리, s는 배율 */
const Panel: React.FC<{ top: number; height: number; x: number; y: number; s: number; children: React.ReactNode }> = ({ top, height, x, y, s, children }) => (
  <div style={{ position: 'absolute', left: 84, top, width: 830, height, borderRadius: 34, overflow: 'hidden', background: '#fff', boxShadow: '0 24px 80px rgba(0,0,0,0.5)' }}>
    <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, transformOrigin: '0 0', transform: `scale(${s}) translate(${-x}px, ${-y}px)` }}>{children}</div>
  </div>
);

// ② 2.7~6.6 데모 화면 실제 녹화: 영상 올리는 중(녹화 2.3초~) → 단추 누름(녹화 6.48초) → 올린 영상이 보임
const Web: React.FC = () => {
  const t = useT();
  const push = interpolate(t, [T.click - 0.08, T.click, T.click + 0.14], [1, 0.93, 1], clamp);
  const s1 = interpolate(t, [T.web, T.up], [0.9, 1.0], clamp);
  const y2 = interpolate(t, [T.up, T.up + 0.45, T.click + 0.45, T.click + 0.95], [470, 1120, 1150, 440], { ...clamp, easing: IO });
  return (
    <AbsoluteFill>
      <Backdrop />
      {t < T.up ? (
        <Panel top={720} height={690} x={78} y={420} s={s1}>
          <OffthreadVideo src={staticFile('vid/web.mp4')} trimBefore={F(2.3)} muted style={FULL} />
        </Panel>
      ) : (
        <Sequence from={F(T.up - T.web)} layout="none">
          <AbsoluteFill style={{ transform: `scale(${push})`, transformOrigin: '46% 62%' }}>
            <Panel top={720} height={690} x={78} y={y2} s={0.93}>
              <OffthreadVideo src={staticFile('vid/web.mp4')} trimBefore={F(5.6)} muted style={FULL} />
            </Panel>
          </AbsoluteFill>
        </Sequence>
      )}
      <Head at={T.web} text="무료 웹 도구" top={290} size={92} />
      <Head at={T.web + 0.2} text="BEN3" butter top={400} size={140} />
      <Head at={T.free} text="가입 없이 · 단추 하나" top={580} size={80} />
    </AbsoluteFill>
  );
};

// ③ 6.6~9.2 결과: 「Done · 7.8s」 실제 줄 → 투명 강아지를 크게(바둑판은 투명하다는 뜻)
const Result: React.FC = () => {
  const t = useT();
  // 7.2~7.8 한 동작으로 파고들기: 판 속 작은 강아지 자리(ORG)로 카메라가 밀고 들어가며 그 강아지가 그대로 크게 된다(점프 컷 대신, 점검표 50)
  const ORG = '497px 1197px'; // 판 속 강아지 가운데
  const PC = { x: 456, y: 1014 }; // 투명 영상 속 강아지 가운데
  const push = interpolate(t, [T.clear - 0.2, T.clear + 0.4], [0, 1], { ...clamp, easing: IO });
  const big = ease(t, T.clear, 0.35);
  const dogIn = ease(t, T.clear, 0.2);
  const z = t < T.clear + 0.4 ? interpolate(push, [0, 1], [0.42, 1.1]) : interpolate(t, [T.clear + 0.4, T.card], [1.1, 1.0], clamp);
  const s = interpolate(t, [T.done, T.clear + 0.3], [0.93, 0.98], clamp);
  return (
    <AbsoluteFill>
      <Backdrop skip={1.2} />
      <AbsoluteFill style={{ transform: `scale(${1 + 1.6 * push})`, transformOrigin: ORG, opacity: 1 - big }}>
        <Panel top={580} height={830} x={72} y={350} s={s}>
          <OffthreadVideo src={staticFile('vid/web.mp4')} trimBefore={F(16.0)} muted style={FULL} />
        </Panel>
      </AbsoluteFill>
      <AbsoluteFill style={{ opacity: big, background: CHECKER }} />
      <AbsoluteFill style={{ opacity: dogIn, transform: `scale(${z}) translate(${(1 - push) * (497 - PC.x)}px, ${(1 - push) * (1197 - PC.y)}px)`, transformOrigin: ORG }}>
        <Dog skip={0.4} />
      </AbsoluteFill>
      <AbsoluteFill style={{ opacity: big }}>
        <TopShade to={720} />
      </AbsoluteFill>
      <Head at={T.sec} text="8초 만에" butter top={290} size={150} />
      <Head at={T.clear + 0.05} text="강아지만 남은 영상" top={480} size={96} />
    </AbsoluteFill>
  );
};

// ④ 9.2~12.4 그대로 눈길에 얹기 → 연말 영상 카드(몽글이 바라봄)
const Made: React.FC = () => {
  const t = useT();
  const z = interpolate(t, [T.card, T.but], [1.12, 1.0], { ...clamp, easing: OUT });
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: '50% 60%' }}>
        <Card skip={0.2} plate={0.2} />
      </AbsoluteFill>
      <TopShade />
      <Head at={T.card} to={T.xmas - 0.05} text="눈 오는 거리에 얹기" />
      <Head at={T.xmas - 0.05} text="연말 영상 카드" butter size={140} />
    </AbsoluteFill>
  );
};

// ⑤ 12.4~15.75 다만: 꼬리 끝 확대 — 뒤에 걸린 검은 빨래 색이 묻어 남음(도구가 낸 그대로, 천천히)
const Tail: React.FC = () => {
  const t = useT();
  const z = interpolate(t, [T.but, T.tail + 0.3, T.reprise], [1, 2.8, 3.3], { ...clamp, easing: IO });
  // 꼬리 끝(검은 털 자국 자리, 화면 약 200 · 770)을 글 아래 가운데(540 · 1150)로 끌어온다
  const pan = interpolate(t, [T.but, T.tail + 0.3], [0, 1], { ...clamp, easing: IO });
  return (
    <AbsoluteFill style={{ background: '#f2f2f2' }}>
      <AbsoluteFill style={{ transform: `translate(${340 * pan}px, ${380 * pan}px) scale(${z})`, transformOrigin: '200px 770px', background: CHECKER }}>
        {/* 1.17초부터 0.2배속으로 흐르다 자막이 뜨는 순간 검은 털 자국이 가장 또렷한 1.333초 장면(도구가 낸 그대로)에서 멈추고 확대만 이어간다 */}
        {t < T.tail + 0.5 ? <Dog skip={1.17} rate={0.2} /> : <Freeze frame={0}><Dog skip={1.3334} /></Freeze>}
      </AbsoluteFill>
      <TopShade to={720} />
      <Head at={T.but} text="다만, 꼬리 끝에" />
      <Head at={T.tail + 0.5} text="검은 빨래 색이 묻음" butter top={440} size={120} />
    </AbsoluteFill>
  );
};

// ⑥ 15.75~19.2 끝 — 거실과 눈길을 한 화면에 반씩 두고 선이 오간다(가장 센 전후를 다시), 자료 안내
const Cta: React.FC<{ ending: Post }> = ({ ending }) => {
  const t = useT();
  const post = ending === 'post';
  const w = interpolate(t, [T.reprise, T.reprise + 0.9, T.reprise + 1.8, T.reprise + 2.6, END], [12, 62, 34, 70, 50], { ...clamp, easing: IO });
  return (
    <AbsoluteFill style={{ background: INK }}>
      <AbsoluteFill style={{ transform: `scale(${interpolate(t, [T.reprise, END], [1.07, 1.0], clamp)})`, transformOrigin: '70% 62%' }}>
        <Room />
        <AbsoluteFill style={{ clipPath: `inset(0 0 0 ${w}%)` }}>
          <Card />
        </AbsoluteFill>
        <div style={{ position: 'absolute', top: 0, left: `${w}%`, width: 8, height: 1920, marginLeft: -4, background: '#fff', boxShadow: '0 0 30px rgba(255,255,255,0.8)' }} />
      </AbsoluteFill>
      <TopShade to={980} />
      <Head at={T.reprise + 0.1} text="따라 해 보실래요?" size={100} />
      <Head at={post ? TG.word - 0.1 : T.word - 0.12} text={post ? '게시글 주소에서' : '댓글에 「눈길」'} butter top={430} size={130} />
      <Head at={post ? TG.gift : T.gift - 0.1} text="순서 PDF 받기" top={590} size={92} />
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
      {seq(0, T.web, '거실 → 눈길', <Hook />)}
      {seq(T.web, T.done, '데모 화면 실제 녹화', <Web />)}
      {seq(T.done, T.card, '8초 만에 투명 영상', <Result />)}
      {seq(T.card, T.but, '눈길 연말 카드', <Made />)}
      {seq(T.but, T.reprise, '다만 꼬리 끝', <Tail />)}
      {seq(T.reprise, END, '카드 다시 · 자료 안내', <Cta ending={ending} />)}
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
