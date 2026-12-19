// LAB 몽골 M118 「어떻게 오셨어요?」(12-19) — 다 왔어요(M117) Film.tsx의 칸 · 정지 그림 판 · 소리 층 · 위 띠를 가져와 머리 글을 따뜻한 민트 미용실 간판 띠 표지판으로 바꿨다.
// 판본 틀(다 왔어요 m117을 본뜸): Film은 판본 글 꾸러미 p(판본.ts LocPack)를 받아 글과 글꼴 · 글자 크기만 바꾼다. 그림 · 소리 · 박자 · 카메라는 그대로다.
// 말풍선은 본보기 「온전한 말풍선」(안전선 가로 65 · 920, 세로 269 · 1428).
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { CUTS, Cut, FILM, FPS, fr, HEAD, PILL_OF, READ_OF, SAYS, SCENE_FROM, SCENE_TO, SFX, TOPLINES, VO } from './data';
import { 말풍선 } from './말풍선';
import { LocPack } from './판본';

export { FPS };
export const TOTAL_FRAMES = fr(FILM);
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const PAPER = '#FFFFFF';
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });

// 아직 받지 못한 샷(Flow 4K 반입 전)은 그 샷의 시작 그림으로 칸을 메운다 — public/still(git 밖). 받으면 바로 영상으로 그린다
const 받은샷 = new Set(getStaticFiles().map((f) => f.name));

const Shot: React.FC<{ c: Cut }> = ({ c }) =>
  받은샷.has(`vid/${c.vid}`) ? (
    <OffthreadVideo src={staticFile(`vid/${c.vid}`)} muted startFrom={fr(c.from ?? 0)} playbackRate={c.rate ?? 1} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  ) : (
    <Img src={staticFile(`still/${c.still ?? c.vid.replace('.mp4', '')}.jpg`)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  );

const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const t = useCurrentFrame() / FPS;
  const z = (c.zoom ?? 1) * interpolate(t, [0, c.len], c.pull ? [1.14, 0.98] : [1, 1.1], { ...clamp, easing: Easing.inOut(Easing.quad) });
  return (
    <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: `${c.ox ?? 50}% ${c.oy ?? 50}%` }}>
      <Shot c={c} />
    </AbsoluteFill>
  );
};

const Cuts: React.FC<{ from?: number; to?: number }> = ({ from = 0, to = FILM }) => (
  <>
    {CUTS.filter((c) => c.at < to && c.at + c.len > from).map((c, i) => (
      <Sequence key={i} from={fr(c.at - from)} durationInFrames={fr(c.len)} layout="none">
        <CutLayer c={c} />
      </Sequence>
    ))}
  </>
);

// 민트 미용실 간판 띠 표지판 — 짙은 청록 테두리 판 위쪽에 연민트 띠와 가운데 작은 가위 점, 흰 굵은 글씨. 왼쪽 68 · 폭 840 안(안전선 65~920)
const LINE = '#148F77';
const LINE_EDGE = '#0B5345';
const CREAM = '#E8F8F5';

const Sign: React.FC<{ children: React.ReactNode; pad?: string }> = ({ children, pad = '20px 40px 22px' }) => (
  <div style={{ position: 'relative', background: LINE, border: `6px solid ${LINE_EDGE}`, borderRadius: 26, padding: pad, boxShadow: '0 14px 26px rgba(0,0,0,0.34)', textAlign: 'center', maxWidth: 840, boxSizing: 'border-box', overflow: 'hidden' }}>
    {/* 미용실 간판 띠 — 표지판 위쪽 연민트 띠와 가운데 작은 민트 점(가위 날 둘이 엇갈린 꼴) */}
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 12, background: 'rgba(232,248,245,0.95)' }} />
    <div style={{ position: 'absolute', left: '50%', top: -2, width: 18, height: 18, marginLeft: -9, borderRadius: '50%', background: LINE, border: `4px solid ${LINE_EDGE}`, boxSizing: 'content-box' }}>
      <div style={{ position: 'absolute', left: 8, top: 2, width: 2, height: 14, background: CREAM, borderRadius: 1, transform: 'rotate(35deg)' }} />
      <div style={{ position: 'absolute', left: 8, top: 2, width: 2, height: 14, background: CREAM, borderRadius: 1, transform: 'rotate(-35deg)' }} />
    </div>
    <div style={{ position: 'relative', paddingTop: 10 }}>{children}</div>
  </div>
);

// 머리 글 — 첫 줄 한글은 data.ts HEAD.ko, 둘째 줄 번역은 판본 글 head(크기 headSize · 글꼴 font)
const Head: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 68, width: 840, top: HEAD.top, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateY(${(1 - p) * -32}px)` }}>
      <Sign>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 54, color: PAPER, lineHeight: 1.12, whiteSpace: 'nowrap' }}>{HEAD.ko}</div>
        <div style={{ fontFamily: pk.font, fontWeight: 800, fontSize: pk.headSize, color: CREAM, lineHeight: Math.max(1.2, pk.lineH), whiteSpace: 'nowrap', marginTop: 6, textShadow: '0 3px 0 rgba(0,0,0,0.22)' }}>{pk.head}</div>
      </Sign>
    </div>
  );
};

// 위 전환 띠 — 위 가운데(오른쪽 앱 단추 자리를 피해 -48px), 짙은 바탕 + 흰 글씨. 글은 판본 글 tops[i](크기 topSizes[i] · 글꼴 font)
const TopLine: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const i = TOPLINES.findIndex((x) => t >= x.at && t < x.to);
  if (i < 0) return null;
  const l = TOPLINES[i];
  const p = pop(frame, l.at);
  const o = interpolate(frame, [fr(l.to) - 5, fr(l.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 280, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateX(-48px) scale(${0.9 + 0.1 * p})` }}>
      <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(11,83,69,0.92)', border: `4px solid ${PAPER}`, borderRadius: 999, padding: '12px 40px', boxShadow: '0 10px 20px rgba(0,0,0,0.3)', maxWidth: 770, boxSizing: 'border-box' }}>
        <span style={{ fontFamily: pk.font, fontWeight: 800, fontSize: pk.topSizes[i], color: PAPER, whiteSpace: 'nowrap' }}>{pk.tops[i]}</span>
      </div>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.2 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
    {VO.filter(([t]) => t >= from - 0.01 && t < to).map(([t, v, vol]) => (
      <Sequence key={`${t}-${v}`} from={fr(t - from)} layout="none">
        <Audio src={staticFile(`vo/${v}.wav`)} volume={MASTER * (vol ?? 1)} />
      </Sequence>
    ))}
    {SFX.filter(([t]) => t >= from - 0.01 && t < to).map(([t, f, v]) => (
      <Sequence key={`${t}-${f}`} from={fr(t - from)} layout="none">
        <Audio src={staticFile(`sfx/${f}`)} volume={v * MASTER} />
      </Sequence>
    ))}
  </>
);

// 한 장면 먼저(장면 심사) — 글 없이 그 장면의 소리째
export const SceneBare: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} />
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

// p = 판본 글(MN 몽골 정본 · 그 밖의 나라) — 글만 바뀌고 그림 · 소리 · 박자는 같다.
// 말풍선 줄 높이는 원래 값 1.18보다 lineH가 클 때만 lineH. 읽는 법은 배우는 말 칸만(READ_OF), 알약 글은 알약 칸만(PILL_OF — 색은 data.ts).
export const Film: React.FC<{ p: LocPack }> = ({ p }) => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts />
    <Head pk={p} />
    <TopLine pk={p} />
    {SAYS.map((s, i) => (
      <말풍선
        key={i}
        w={{
          ...s,
          pill: s.pill && PILL_OF[i] >= 0 ? { t: p.pills[PILL_OF[i]], c: s.pill.c } : undefined,
          read: READ_OF[i] >= 0 ? p.reads[READ_OF[i]] : undefined,
          읽크기: READ_OF[i] >= 0 ? p.readSizes[READ_OF[i]] : undefined,
          mean: p.means[i],
          뜻크기: p.meanSizes[i],
          글꼴: p.font,
          줄높이: Math.max(1.18, p.lineH),
        }}
      />
    ))}
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

// 표지 — 미용실 문을 연 하린이 맞이하는 첫 장면(s1) 위에 민트 미용실 간판 표지판 카드(몽골판). 아래 줄은 판본 글의 배우는 말 뜻(MN means[6]).
// 인스타 3:4 격자 y 240~1680 · x 65~920 안
export const Cover: React.FC<{ p?: LocPack }> = ({ p }) => {
  const READ_KEY = READ_OF.findIndex((x) => x >= 0);
  const 아래 = p && READ_KEY >= 0 ? p.means[READ_KEY] : '';
  return (
    <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
      <Img src={staticFile('still/s1.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920 }} />
      <div style={{ position: 'absolute', left: 68, top: 295, width: 840, display: 'flex', justifyContent: 'center' }}>
        <Sign pad="26px 48px 28px">
          <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 88, color: PAPER, lineHeight: 1.1, whiteSpace: 'nowrap' }}>어떻게 오셨어요?</div>
          {아래 ? <div style={{ fontFamily: p?.font ?? EN, fontWeight: 800, fontSize: 46, color: CREAM, lineHeight: 1.2, whiteSpace: 'nowrap', marginTop: 8, textShadow: '0 3px 0 rgba(0,0,0,0.22)' }}>{아래}</div> : null}
        </Sign>
      </div>
    </AbsoluteFill>
  );
};
