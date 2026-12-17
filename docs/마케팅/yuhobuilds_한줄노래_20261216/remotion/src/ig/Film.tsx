// yuhobuilds Y123 「출근하기 싫다고 썼더니 트로트가 됐다」 본편. 화면 결: 장면 위 그늘 + 큰 흰 글자(SUIT) · 버터 한 곳.
import React from 'react';
import { AbsoluteFill, Audio, Easing, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { KO } from '../lib/fonts';
import { Ending } from '../lib/Ending';
import { END, LEN, LYRIC, ONSET, SFX, SONG, T, TG, VO } from './timeline';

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
const TimeCtx = React.createContext(0);
const useT = () => useCurrentFrame() / FPS + React.useContext(TimeCtx);

const Head: React.FC<{ at: number; to?: number; text: string; butter?: boolean; top?: number; size?: number }> = ({ at, to = 99, text, butter, top = 290, size = 112 }) => {
  const t = useT();
  if (t < at || t >= to) return null;
  const p = interpolate(t, [at, at + 0.25], [0, 1], { ...clamp, easing: OUT });
  return (
    <p style={{ position: 'absolute', left: 84, top, margin: 0, fontFamily: KO, fontSize: size, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.12, whiteSpace: 'nowrap', color: butter ? BUTTER : '#fff', opacity: p, transform: `translateY(${(1 - p) * 28}px)`, textShadow: '0 4px 28px rgba(0,0,0,0.75), 0 0 4px rgba(0,0,0,0.5)' }}>{text}</p>
  );
};
const Shade: React.FC<{ to?: number }> = ({ to = 680 }) => (
  <AbsoluteFill style={{ background: `linear-gradient(180deg, rgba(10,10,10,0.78) 0px, rgba(10,10,10,0.5) ${to * 0.6}px, rgba(10,10,10,0) ${to}px)` }} />
);
const Shot: React.FC<{ id: string; skip?: number; rate?: number; z?: [number, number]; a: number; b: number }> = ({ id, skip = 0, rate = 1, z = [1.0, 1.06], a, b }) => {
  const t = useT();
  return (
    <AbsoluteFill style={{ transform: `scale(${interpolate(t, [a, b], z, clamp)})`, transformOrigin: '50% 66%' }}>
      <OffthreadVideo src={staticFile(`vid/${id}.mp4`)} trimBefore={F(skip)} playbackRate={rate} muted style={FULL} />
    </AbsoluteFill>
  );
};

// ① 0~4.2 이불 속 몽글 → 같은 몽글이 트로트 무대에서 실제로 나온 노래를 부름
const Hook: React.FC = () => {
  const t = useT();
  const w = interpolate(t, [T.wipe, T.wiped], [0, 100], { ...clamp, easing: IO });
  return (
    <AbsoluteFill style={{ background: INK }}>
      <Shot id="b2" skip={1.1} a={0} b={1.1} z={[1.08, 1.0]} />
      <AbsoluteFill style={{ clipPath: `inset(0 ${100 - w}% 0 0)` }}>
        <Shot id="s2" skip={0.1} a={T.wipe} b={T.web} z={[1.12, 1.0]} />
      </AbsoluteFill>
      {w > 0 && w < 100 && <div style={{ position: 'absolute', top: 0, left: `${w}%`, width: 8, height: 1920, marginLeft: -4, background: '#fff', boxShadow: '0 0 30px rgba(255,255,255,0.8)' }} />}
      <Shade />
      <Head at={-1} to={LYRIC[0].at} text="내일 출근하기 싫다" size={104} />
      {LYRIC.slice(0, 2).map((l) => <Head key={l.at} at={l.at} to={l.to} text={l.text} butter size={108} />)}
      <Head at={T.wiped} text="AI가 만든 트로트" top={430} size={76} />
    </AbsoluteFill>
  );
};

/** 실제 녹화에서 볼 자리만 판에 크게 — x · y는 녹화 속 왼쪽 위 자리 */
const Panel: React.FC<{ top: number; height: number; x: number; y: number; s: number; from: number; rate?: number; src?: string }> = ({ top, height, x, y, s, from, rate = 1, src = 'web' }) => (
  <div style={{ position: 'absolute', left: 84, top, width: 830, height, borderRadius: 34, overflow: 'hidden', background: '#0b0d12', boxShadow: '0 24px 80px rgba(0,0,0,0.6), 0 0 0 2px rgba(255,255,255,0.16)' }}>
    <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, transformOrigin: '0 0', transform: `scale(${s}) translate(${-x}px, ${-y}px)` }}>
      <OffthreadVideo src={staticFile(`vid/${src}.mp4`)} trimBefore={F(from)} playbackRate={rate} muted style={FULL} />
    </div>
  </div>
);
const Backdrop: React.FC<{ id: string }> = ({ id }) => (
  <AbsoluteFill style={{ background: INK }}>
    <AbsoluteFill style={{ filter: 'blur(26px) brightness(0.4)', transform: 'scale(1.12)' }}>
      <OffthreadVideo src={staticFile(`vid/${id}.mp4`)} muted style={FULL} />
    </AbsoluteFill>
  </AbsoluteFill>
);

// ② 4.2~8.6 실제 화면: 트로트 한 줄(위 칸) → 노랫말 여섯 줄(아래 칸)
const Web: React.FC = () => {
  const t = useT();
  // 녹화 속 화면이 거의 멈춰 있어(12-17 검사 4.5~8.5초 정지), 판이 박마다 천천히 다가가고 옆으로 흐른다
  const y = interpolate(t, [T.web, T.web + 1.8, T.web + 2.3, T.make], [380, 420, 846, 900], { ...clamp, easing: IO });
  const s = interpolate(t, [T.web, T.web + 1.85, T.web + 1.95, T.make], [1.42, 1.62, 1.46, 1.66], clamp);
  const x = interpolate(t, [T.web, T.web + 1.85, T.web + 1.95, T.make], [150, 196, 150, 204], clamp);
  return (
    <AbsoluteFill>
      <Backdrop id="b1" />
      <Panel top={700} height={540} x={x} y={y} s={s} from={8.3} />
      <Head at={T.web + 0.1} text="무료 웹 도구" size={88} />
      <Head at={T.web + 0.7} text="ACE Music" butter top={395} size={136} />
      <Head at={T.six} text="노랫말 여섯 줄 + 한 줄" top={580} size={80} />
      {/* 녹화 속 글은 작아서, 실제로 적은 것을 판 아래에 크게 받친다(아래 안전선 1428 안) */}
      <Head at={T.web + 0.5} to={T.web + 1.85} text="「신나는 트로트, 남자 가수」" top={1268} size={64} />
      <Head at={T.web + 1.95} to={T.make} text="「출근하기 싫어 싫어 …」" butter top={1268} size={64} />
    </AbsoluteFill>
  );
};

// ③ 8.6~11 단추 → 재생 막대가 움직임(실제 녹화)
const Make: React.FC = () => {
  const t = useT();
  const z = interpolate(t, [T.make, T.done, T.sing2], [1.0, 1.05, 1.12], clamp);
  return (
    <AbsoluteFill>
      <Backdrop id="s2" />
      <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: '40% 55%' }}>
        {t < T.done ? <Panel top={760} height={490} x={0} y={640} s={1.54} from={12.2} src="web_play" /> : (
          <Sequence from={F(T.done - T.make)} layout="none">
            <Panel top={760} height={490} x={0} y={640} s={1.54} from={51.6} rate={2.5} src="web_play" />
          </Sequence>
        )}
      </AbsoluteFill>
      <Head at={T.make + 0.15} text="단추 한 번에" size={112} />
      <Head at={T.one} text="25초 트로트" butter top={430} size={140} />
    </AbsoluteFill>
  );
};

// ④ 11~14.4 무대에서 이어 부름 / ⑤ 14.4~16.95 「발라드」로만 바꿈
const Sing2: React.FC = () => (
  <AbsoluteFill>
    <Shot id="s3" skip={1.2} rate={0.8} a={T.sing2} b={T.same} z={[1.16, 1.3]} />
    <Shade />
    {LYRIC.slice(2).map((l) => <Head key={l.at} at={l.at} to={l.to} text={l.text} butter size={128} />)}
  </AbsoluteFill>
);
const Swap: React.FC = () => {
  const t = useT();
  const p = interpolate(t, [T.only, T.only + 0.35], [0, 1], { ...clamp, easing: OUT });
  const line: React.CSSProperties = { position: 'absolute', left: 84, margin: 0, fontFamily: KO, fontWeight: 800, letterSpacing: '-0.045em', whiteSpace: 'nowrap', fontSize: 150 };
  // 글만 있는 칸이 멈춰 보이지 않게 뒤 화면이 다가가고 두 줄이 박마다 조금씩 떠오른다
  const bz = interpolate(t, [T.same, T.bal], [1.0, 1.22], clamp);
  const drift = interpolate(t, [T.same, T.bal], [0, -46], clamp);
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ transform: `scale(${bz})` }}><Backdrop id="r1" /></AbsoluteFill>
      <Head at={T.same + 0.1} text="같은 노랫말" size={112} />
      <AbsoluteFill style={{ transform: `translateY(${drift}px)` }}>
        <p style={{ ...line, top: 640, color: '#fff', opacity: 1 - p * 0.65 }}>신나는 트로트</p>
        <div style={{ position: 'absolute', left: 84, top: 728, width: 800 * p, height: 12, borderRadius: 6, background: '#fff' }} />
        <p style={{ ...line, top: 900, color: BUTTER, opacity: p, transform: `translateY(${(1 - p) * 60}px) scale(${1 + 0.06 * Math.sin(Math.max(0, t - T.only) * Math.PI * 2 / 0.85) * p})`, transformOrigin: '0 50%' }}>슬픈 발라드</p>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ⑥ 16.95~20.3 같은 노랫말 발라드 판
const Ballad: React.FC = () => (
  <AbsoluteFill>
    <Shot id="r2" skip={0.2} a={T.bal} b={T.but} z={[1.0, 1.1]} />
    <Shade />
    <Head at={T.bal + 0.1} to={T.bal2} text="출근하기" butter size={128} />
    <Head at={T.bal2} text="싫어… 싫어…" butter size={128} />
  </AbsoluteFill>
);

// ⑦ 20.3~23.8 다만: 일곱 곡에서 노래가 시작된 때(우리가 잰 값)
const Intro: React.FC = () => {
  const t = useT();
  // 막대가 다 자란 뒤에도 멈춰 보이지 않게 그래프가 천천히 다가가고, 늦게 시작한 곡 막대가 차례로 한 번씩 빛난다
  const cz = interpolate(t, [T.but, T.cta], [1.0, 1.04], clamp);
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ transform: `scale(${interpolate(t, [T.but, T.cta], [1.0, 1.2], clamp)})` }}><Backdrop id="r1" /></AbsoluteFill>
      <Head at={T.but} text="「전주 없이」라고 썼는데" size={84} />
      <Head at={T.five - 0.1} text="7곡 중 5곡은 전주부터" butter top={410} size={84} />
      <AbsoluteFill style={{ transform: `scale(${cz})`, transformOrigin: '84px 1380px' }}>
      <p style={{ position: 'absolute', left: 84, top: 535, margin: 0, fontFamily: KO, fontSize: 50, fontWeight: 700, color: '#fff', whiteSpace: 'nowrap', opacity: interpolate(t, [T.but + 0.2, T.but + 0.45], [0, 1], clamp) }}>곡마다 노래가 나오기 전 반주 길이</p>
      {ONSET.map((o, i) => {
        const grow = interpolate(t, [T.but + 0.25 + i * 0.16, T.but + 1.5 + i * 0.2], [0, 1], { ...clamp, easing: IO });
        const late = o > 5;
        const x = (o / 30) * 820;
        const k = ONSET.filter((v, j) => j < i && v > 5).length; // 늦은 곡 가운데 몇 번째
        const flashAt = T.but + 2.2 + k * 0.3;
        const flash = late ? interpolate(t, [flashAt, flashAt + 0.12, flashAt + 0.4], [0, 1, 0], clamp) : 0;
        return (
          <div key={o} style={{ position: 'absolute', left: 84, top: 620 + i * 108, width: 820, height: 74, borderRadius: 18, overflow: 'hidden', background: 'rgba(255,255,255,0.1)', boxShadow: `0 0 ${36 * flash}px rgba(245,196,69,${0.9 * flash})` }}>
            <div style={{ position: 'absolute', left: 0, top: 0, height: 74, width: x * grow, background: late ? BUTTER : 'rgba(255,255,255,0.35)', filter: `brightness(${1 + 0.35 * flash})` }} />
            <div style={{ position: 'absolute', left: x, top: 0, height: 74, width: (820 - x) * grow, background: 'rgba(255,255,255,0.82)' }} />
            {late && <p style={{ position: 'absolute', left: 18, top: 8, margin: 0, fontFamily: KO, fontSize: 46, fontWeight: 800, color: INK, whiteSpace: 'nowrap', opacity: grow }}>{o}초</p>}
          </div>
        );
      })}
      <div style={{ position: 'absolute', left: 84, top: 1356, fontFamily: KO, fontSize: 50, fontWeight: 700, color: '#fff', whiteSpace: 'nowrap' }}>
        <span style={{ color: BUTTER }}>■</span> 전주(반주만)&nbsp;&nbsp;&nbsp;□ 노래
      </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ⑧ 23.8~27.3 이불 속 ↔ 무대 반반, 선이 오감 + 자료 안내
const Cta: React.FC<{ ending: Post }> = ({ ending }) => {
  const t = useT();
  const post = ending === 'post';
  const w = interpolate(t, [T.cta, T.cta + 0.9, T.cta + 1.9, T.cta + 2.8, END], [90, 38, 62, 30, 46], { ...clamp, easing: IO });
  return (
    <AbsoluteFill style={{ background: INK }}>
      <Shot id="b1" skip={0.5} a={T.cta} b={END} />
      <AbsoluteFill style={{ clipPath: `inset(0 0 0 ${w}%)` }}>
        <Shot id="s3" skip={0} a={T.cta} b={END} />
      </AbsoluteFill>
      <div style={{ position: 'absolute', top: 0, left: `${w}%`, width: 8, height: 1920, marginLeft: -4, background: '#fff', boxShadow: '0 0 30px rgba(255,255,255,0.8)' }} />
      <Shade to={960} />
      <Head at={T.cta + 0.1} text="월요일이 무서우면" size={100} />
      <Head at={post ? TG.word : T.word} text={post ? '게시글 주소에서' : '댓글에 「출근송」'} butter top={415} size={118} />
      <Head at={post ? TG.gift : T.gift} text="만드는 순서 PDF" top={570} size={88} />
    </AbsoluteFill>
  );
};

export const Film: React.FC<{ bgm?: boolean; voice?: boolean; ending?: Post }> = ({ bgm = true, voice = true, ending = 'dm' }) => {
  const seq = (a: number, b: number, name: string, el: React.ReactNode) => (
    <Sequence from={F(a)} durationInFrames={F(b) - F(a)} name={name} layout="none">
      <TimeCtx.Provider value={F(a) / FPS}><AbsoluteFill>{el}</AbsoluteFill></TimeCtx.Provider>
    </Sequence>
  );
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {seq(0, T.web, '이불 → 무대', <Hook />)}
      {seq(T.web, T.make, '실제 화면 적기', <Web />)}
      {seq(T.make, T.sing2, '실제 화면 만들기', <Make />)}
      {seq(T.sing2, T.same, '오 분만 더', <Sing2 />)}
      {seq(T.same, T.bal, '트로트 → 발라드', <Swap />)}
      {seq(T.bal, T.but, '발라드', <Ballad />)}
      {seq(T.but, T.cta, '다만 전주', <Intro />)}
      {seq(T.cta, END, '자료 안내', <Cta ending={ending} />)}
      <Sequence from={F(END)} durationInFrames={TOTAL - F(END)} name="고정 엔딩"><Ending channel="yuhobuilds" voice={voice} /></Sequence>
      {bgm && SONG.map((g) => {
        const n = F(g.to) - F(g.at);
        const edge = (f: number) => interpolate(f, [0, 2, n - 3, n], [0, 1, 1, 0], clamp);
        const duck = (f: number) => (g.sung ? interpolate(f / FPS + g.at, [g.sung - 0.1, g.sung + 0.1], [0.9, 0.34], clamp) : 0.34);
        const tail = (f: number) => interpolate(f / FPS + g.at, [LEN - 0.6, LEN], [1, 0], clamp);
        return (
          <Sequence key={g.at} from={F(g.at)} durationInFrames={n} name={`반주 ${g.k}`}>
            <Audio src={staticFile(`song/${g.k}_inst.wav`)} trimBefore={F(g.from)} volume={(f) => duck(f) * edge(f) * tail(f)} />
          </Sequence>
        );
      })}
      {SONG.filter((g) => g.sung).map((g) => {
        const n = F(g.sung) - F(g.at);
        return (
          <Sequence key={`v${g.at}`} from={F(g.at)} durationInFrames={n} name={`노래 ${g.k}`}>
            <Audio src={staticFile(`song/${g.k}_vox.wav`)} trimBefore={F(g.from)} volume={(f) => interpolate(f, [0, 2, n - 6, n], [0, 1, 1, 0], clamp)} />
          </Sequence>
        );
      })}
      {voice && VO.map((v) => (
        <Sequence key={v.id} from={F(v.at)} name={`말 ${v.id}`}><Audio src={staticFile(`vo/${v.id === 'P2' && ending === 'post' ? 'P2G' : v.id}.wav`)} /></Sequence>
      ))}
      {SFX.map((s) => (
        <Sequence key={s.at} from={F(s.at)} name={`효과음 ${s.file}`}><Audio src={staticFile(`sfx/${s.file}.wav`)} volume={s.v} /></Sequence>
      ))}
    </AbsoluteFill>
  );
};
