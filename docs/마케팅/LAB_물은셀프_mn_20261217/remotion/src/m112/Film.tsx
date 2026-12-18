// LAB 몽골 M112 「물은 셀프」(12-19) — M110 「잠시만요」 Film.tsx의 칸 · 소리 층 · 위 띠 · 판본 틀을 가져와
// 머리 글을 붉은 식당 메뉴판(나무 판 위 흰 붓글씨)으로 바꾸고, 벽의 빈 빨간 팻말에 「물은 셀프」 글을 샷마다 얹었다(SIGN — 카메라 밀기와 함께 움직인다).
// 끝 칸(사장님 반응)은 같은 4K 판을 크게 당겨 쓴다(Cut.focus).
import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { CUTS, Cut, FILM, FPS, fr, HEAD, PILL_OF, READ_OF, SAYS, SCENE_FROM, SCENE_TO, SFX, SIGN, TOPLINES, VO } from './data';
import { 말풍선 } from './말풍선';
import { LocPack } from './판본';

export { FPS };
export const TOTAL_FRAMES = fr(FILM);
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const PAPER = '#FFFFFF';
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });

// 벽 팻말 글 — 빨간 판 안에 흰 한글 「물은 셀프」와 그 아래 작은 몽골어 줄
const SignText: React.FC<{ b: [number, number, number, number]; sub: string; font: string }> = ({ b, sub, font }) => {
  const [x0, y0, x1, y1] = b;
  const w = x1 - x0;
  const h = y1 - y0;
  const ko = Math.min(h * 0.46, w * 0.2);
  return (
    <div style={{ position: 'absolute', left: x0, top: y0, width: w, height: h, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      <div style={{ fontFamily: KO, fontWeight: 900, fontSize: ko, color: '#FFF7EE', lineHeight: 1.05, whiteSpace: 'nowrap', textShadow: '0 2px 0 rgba(90,10,6,0.55)' }}>물은 셀프</div>
      <div style={{ fontFamily: font, fontWeight: 800, fontSize: ko * 0.36, color: '#FFE9DA', lineHeight: 1.15, whiteSpace: 'nowrap', marginTop: ko * 0.08, textShadow: '0 2px 0 rgba(90,10,6,0.5)' }}>{sub}</div>
    </div>
  );
};

const CutLayer: React.FC<{ c: Cut; pk?: LocPack }> = ({ c, pk }) => {
  const t = useCurrentFrame() / FPS;
  const b = SIGN[c.vid];
  const sign = b && pk ? <SignText b={b} sub={pk.sign} font={pk.font} /> : null;
  const video = <OffthreadVideo src={staticFile(`vid/${c.vid}`)} muted startFrom={fr(c.from ?? 0)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />;
  if (c.focus) {
    const f = c.focus;
    const z = f.z * interpolate(t, [0, c.len], [1, 1.06], { ...clamp, easing: Easing.inOut(Easing.quad) });
    return (
      <AbsoluteFill style={{ transform: `scale(${z}) translate(${(0.5 - f.x) * 100}%, ${(0.5 - f.y) * 100}%)`, transformOrigin: '50% 50%' }}>
        {video}
        {sign}
      </AbsoluteFill>
    );
  }
  const z = (c.zoom ?? 1) * interpolate(t, [0, c.len], c.pull ? [1.14, 0.98] : [1, 1.1], { ...clamp, easing: Easing.inOut(Easing.quad) });
  return (
    <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: `${c.ox ?? 50}% ${c.oy ?? 50}%` }}>
      {video}
      {sign}
    </AbsoluteFill>
  );
};

const Cuts: React.FC<{ from?: number; to?: number; pk?: LocPack }> = ({ from = 0, to = FILM, pk }) => (
  <>
    {CUTS.filter((c) => c.at < to && c.at + c.len > from).map((c, i) => (
      <Sequence key={i} from={fr(c.at - from)} durationInFrames={fr(c.len)} layout="none">
        <CutLayer c={c} pk={pk} />
      </Sequence>
    ))}
  </>
);

// 붉은 식당 메뉴판 — 짙은 나무 테두리 안 붉은 판, 흰 굵은 글씨. 왼쪽 68 · 폭 840 안(안전선 65~920)
const BOARD = '#B3261E';
const WOOD = '#5A3416';

const Board: React.FC<{ children: React.ReactNode; pad?: string }> = ({ children, pad = '22px 40px 24px' }) => (
  <div style={{ position: 'relative', background: BOARD, border: `10px solid ${WOOD}`, borderRadius: 18, padding: pad, boxShadow: '0 14px 26px rgba(0,0,0,0.38), inset 0 0 0 3px rgba(255,220,180,0.35)', textAlign: 'center', maxWidth: 840, boxSizing: 'border-box' }}>
    {[14, 'calc(100% - 26px)'].map((l, i) => (
      <div key={i} style={{ position: 'absolute', top: 10, left: l, width: 12, height: 12, borderRadius: '50%', background: '#E8C88E', boxShadow: '0 1px 0 rgba(0,0,0,0.4)' }} />
    ))}
    {children}
  </div>
);

// 머리 글 — 첫 줄 한글은 data.ts HEAD.ko, 둘째 줄 번역은 판본 글 head
const Head: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = HEAD.at === 0 ? 1 : pop(frame, HEAD.at); // 0초 첫 프레임부터 물음이 보인다(새 쇼츠 첫 화면 규칙)
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 68, width: 840, top: HEAD.top, display: 'flex', justifyContent: 'center', opacity: p * o }}>
      <Board>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 76, color: PAPER, lineHeight: 1.12, whiteSpace: 'nowrap', textShadow: '0 3px 0 rgba(60,8,4,0.45)' }}>{HEAD.ko}</div>
        <div style={{ fontFamily: pk.font, fontWeight: 800, fontSize: pk.headSize, color: '#FFE7D6', lineHeight: Math.max(1.2, pk.lineH), whiteSpace: 'nowrap', marginTop: 6, textShadow: '0 3px 0 rgba(60,8,4,0.4)' }}>{pk.head}</div>
      </Board>
    </div>
  );
};

// 위 전환 띠 — 가운데 y 700(이 칸은 팻말이 화면 위를 차지해 그 아래로), 앱 단추 자리를 피해 -48px, 모래빛 바탕 + 흰 글씨(사막이 된 칸)
const TopLine: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const i = TOPLINES.findIndex((x) => t >= x.at && t < x.to);
  if (i < 0) return null;
  const l = TOPLINES[i];
  const p = pop(frame, l.at);
  const o = interpolate(frame, [fr(l.to) - 5, fr(l.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 700, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateX(-48px) scale(${0.9 + 0.1 * p})` }}>
      <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(120,72,20,0.92)', border: `4px solid ${PAPER}`, borderRadius: 999, padding: '10px 40px', boxShadow: '0 10px 20px rgba(0,0,0,0.3)', maxWidth: 770, boxSizing: 'border-box' }}>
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

// 한 장면 먼저(장면 심사) — 말풍선 없이 그 장면의 소리째(팻말 글은 그림의 일부라 둔다)
export const SceneBare: React.FC<{ p: LocPack }> = ({ p }) => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} pk={p} />
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

export const Film: React.FC<{ p: LocPack }> = ({ p }) => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts pk={p} />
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

// 표지 — 비토가 정수기를 껴안고 온 끝 장면(s10t 1.0초) 위에 붉은 메뉴판 카드(몽골판). 인스타 3:4 격자 y 240~1680 · x 65~920 안
export const Cover: React.FC<{ p: LocPack }> = ({ p }) => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <AbsoluteFill>
      <OffthreadVideo src={staticFile('vid/s10t.mp4')} muted startFrom={30} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      <SignText b={SIGN['s10t.mp4']} sub={p.sign} font={p.font} />
    </AbsoluteFill>
    <div style={{ position: 'absolute', left: 68, top: 300, width: 840, display: 'flex', justifyContent: 'center' }}>
      <Board pad="26px 48px 28px">
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 96, color: PAPER, lineHeight: 1.1, whiteSpace: 'nowrap' }}>물은 셀프?!</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 46, color: '#FFE7D6', lineHeight: 1.2, whiteSpace: 'nowrap', marginTop: 8 }}>{p.cover}</div>
      </Board>
    </div>
  </AbsoluteFill>
);
