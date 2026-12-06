// LAB 몽골 M62 「집에 가고 싶어」 — 「한입만」(M85) Film.tsx에서 가져와 게이지를 빼고 생각 풍선 · 표 꼬리표 · 장소 띠를 더했다.
// 본보기(영상시험_20261125/본보기_Film.tsx)의 ShotLayer로 칸을 깔고 칸마다 12% 천천히 다가간다(제작 절차 lab-whole-video). 말풍선은 본보기 「온전한 말풍선」(lab-lettering).
// 12-06 판본 틀로 옮김(밤 판본 회차): Film은 판본 글 꾸러미 p(판본.ts LocPack)를 받아 글 자리와 글꼴만 바꾼다. 그림 · 소리 · 박자 · 카메라는 그대로다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { KO } from '../lib/fonts';
import { BAND, CUTS, Cut, END, FILM, FPS, fr, HEAD, SAYS, SCENE_FROM, SCENE_TO, SFX, TAG, THOUGHTS, VO, 생각 } from './data';
import { LocPack } from './판본';
import { 말풍선 } from './말풍선';

export { FPS };
export const TOTAL_FRAMES = fr(FILM);
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const INK = '#2B1B12';
const PAPER = '#FFF8EC';
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });

// 아직 받지 못한 샷(Flow가 막힌 날)은 그 샷의 시작 그림으로 칸을 메운다 — public/still(git 밖)
const 받은샷 = new Set(getStaticFiles().map((f) => f.name));

const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const z = (c.zoom ?? 1) * interpolate(t, [0, c.len], [1, 1.12], { ...clamp, easing: Easing.inOut(Easing.quad) });
  const sk = c.shake != null ? c.shake - c.at : null;
  const dx = sk != null && t >= sk && t < sk + 0.4 ? Math.sin(t * 70) * 9 * (1 - (t - sk) / 0.4) : 0;
  return (
    <AbsoluteFill style={{ transform: `translateX(${dx}px) scale(${z})`, transformOrigin: `${c.ox ?? 50}% ${c.oy ?? 50}%` }}>
      {받은샷.has(`vid/${c.vid}`) ? (
        <OffthreadVideo src={staticFile(`vid/${c.vid}`)} muted startFrom={fr(c.from ?? 0)} playbackRate={c.rate ?? 1} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: c.flip ? 'scaleX(-1)' : undefined }} />
      ) : (
        <Img src={staticFile(`still/${c.vid.replace('.mp4', '.jpg')}`)} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: c.flip ? 'scaleX(-1)' : undefined }} />
      )}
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

// 머리 글 — 첫 줄 한국어 크게, 둘째 줄 몽골어 물음(교훈 L02 — 「네 마디」 머리 글 꼴을 쓰지 않는다)
// 머리 글과 끝 줄 — 책상에 붙인 노란 쪽지 한 장(이해 시험 v1 haiku · GPT 「「한입만」과 머리 글 꼴이 같다」 → 흰 가운데 상자 대신).
// 처음 쪽지가 묻고(「집에 가고 싶어」 = 몽골로?) 끝 쪽지가 답한다(집 = 지금 사는 곳 / 고향 = 태어난 곳).
const NOTE = '#FFE48A';
const Note: React.FC<{ tilt: number; children: React.ReactNode }> = ({ tilt, children }) => (
  <div style={{ position: 'relative', display: 'inline-block', background: NOTE, borderRadius: 10, padding: '30px 34px 24px', boxShadow: '0 12px 24px rgba(0,0,0,0.38)', transform: `rotate(${tilt}deg)`, textAlign: 'left' }}>
    <div style={{ position: 'absolute', left: '50%', top: -18, width: 170, height: 40, marginLeft: -85, background: 'rgba(255,255,255,0.62)', borderRadius: 4, transform: 'rotate(-3deg)', boxShadow: '0 2px 4px rgba(0,0,0,0.12)' }} />
    {children}
  </div>
);

// 둘째 줄은 판본 글 head(글꼴 font · 크기 headSize · 줄 바꿈 문자로 두 줄까지)
const Head: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 80, right: 170, top: 300, opacity: o, transform: `scale(${0.9 + 0.1 * p})`, transformOrigin: '20% 0%' }}>
      <Note tilt={-2.5}>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 86, color: INK, lineHeight: 1.12 }}>{HEAD.l1}</div>
        <div style={{ fontFamily: pk.font, fontWeight: 800, fontSize: pk.headSize, color: '#2F4BA0', lineHeight: Math.max(1.2, pk.lineH), whiteSpace: 'pre-line', marginTop: 4 }}>{pk.head}</div>
      </Note>
    </div>
  );
};

// 구름 테두리 — 둥근 네모 둘레를 따라 혹을 잇는다(장면 심사 v1 「생각 풍선이 사진을 붙인 것 같다」 → 둥근 판 대신 구름 꼴)
const cloudPath = (w: number, h: number, r: number) => {
  const m = r * 0.9;
  const pts: [number, number][] = [];
  const seg = (x0: number, y0: number, x1: number, y1: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.round(len / (r * 1.5)));
    for (let i = 0; i < n; i++) pts.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  };
  seg(m, m, w - m, m);
  seg(w - m, m, w - m, h - m);
  seg(w - m, h - m, m, h - m);
  seg(m, h - m, m, m);
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i <= pts.length; i++) {
    const [x, y] = pts[i % pts.length];
    d += ` A ${r} ${r} 0 0 1 ${x} ${y}`;
  }
  return d + ' Z';
};

// 생각 풍선 — 구름 꼴 크림 판 안에 서울 원룸 침대 그림(가장자리를 녹여 꿈처럼), 아래에 이름표. 작은 원 둘이 생각하는 몽글 쪽으로(빽빽한 점이 아니다 — 둘뿐)
// 이름표는 판본 글 thought(글꼴 font · 크기 thoughtSize). 이름이 빈 글이면(장면 심사) 이름표 자리 없이 그린다
type 이름표 = { 이름: string; font?: string; size?: number; lineH?: number };
const Thought: React.FC<{ g: 생각; n: 이름표 }> = ({ g, n }) => {
  const frame = useCurrentFrame();
  if (frame < fr(g.at - 0.24) || frame >= fr(g.to)) return null;
  const p = pop(frame, g.at);
  const t = frame / FPS;
  const bob = Math.sin(t * 2.4) * 6;
  const W = g.크기 + 110;
  const H = g.크기 + (n.이름 ? 150 : 96);
  return (
    <>
      {g.꼬리.map(([x, y], i) => {
        const q = pop(frame, g.at - 0.24 + 0.12 * (g.꼬리.length - 1 - i));
        const s = i ? 26 : 42;
        return <div key={i} style={{ position: 'absolute', left: x - s / 2, top: y - s / 2 + bob * 0.5, width: s, height: s, borderRadius: 999, background: PAPER, border: `5px solid ${INK}`, opacity: Math.min(1, q * 1.5), transform: `scale(${0.6 + 0.4 * q})`, boxShadow: '0 6px 12px rgba(0,0,0,0.3)' }} />;
      })}
      <div style={{ position: 'absolute', left: g.x - 37, top: g.y - 37 + bob, width: W, height: H, opacity: Math.min(1, p * 1.5), transform: `scale(${0.75 + 0.25 * p})`, transformOrigin: '30% 100%' }}>
        <svg width={W} height={H} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', filter: 'drop-shadow(0 10px 14px rgba(0,0,0,0.35))' }}>
          <path d={cloudPath(W, H, 34)} fill={PAPER} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
        </svg>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 42, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <Img
            src={staticFile('img/bed.jpg')}
            style={{ width: g.크기, height: g.크기 - 30, objectFit: 'cover', display: 'block', filter: 'saturate(1.05) contrast(1.06)', WebkitMaskImage: 'radial-gradient(ellipse at center, black 68%, transparent 84%)', maskImage: 'radial-gradient(ellipse at center, black 68%, transparent 84%)' }}
          />
          {n.이름 ? <div style={{ fontFamily: n.font, fontWeight: 800, fontSize: n.size, color: INK, lineHeight: Math.max(1.2, n.lineH ?? 0), marginTop: 2, whiteSpace: 'nowrap' }}>{n.이름}</div> : null}
        </div>
      </div>
    </>
  );
};

// 표 꼬리표 — 어디 가는 표인지 한 줄(판본 글 ticket · 크기 ticketSize)
const Tag: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  if (frame < fr(TAG.at) || frame >= fr(TAG.to)) return null;
  const p = pop(frame, TAG.at);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: TAG.y, textAlign: 'center', opacity: Math.min(1, p * 1.5), transform: `scale(${0.85 + 0.15 * p})` }}>
      <span style={{ display: 'inline-block', background: '#2F4BA0', color: '#fff', fontFamily: pk.font, fontWeight: 800, fontSize: pk.ticketSize, lineHeight: Math.max(1.15, pk.lineH), padding: '8px 28px 12px', borderRadius: 999, border: `5px solid ${INK}`, boxShadow: '0 8px 18px rgba(0,0,0,0.35)' }}>{pk.ticket}</span>
    </div>
  );
};

// 장소가 바뀌는 칸의 위 띠(교훈 L05) — 판본 글 band(크기 bandSize)
const Band: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  if (frame < fr(BAND.at) || frame >= fr(BAND.to)) return null;
  const p = pop(frame, BAND.at);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 300, textAlign: 'center', opacity: Math.min(1, p * 1.5) }}>
      <span style={{ display: 'inline-block', background: PAPER, color: INK, fontFamily: pk.font, fontWeight: 800, fontSize: pk.bandSize, lineHeight: Math.max(1.2, pk.lineH), padding: '12px 34px 16px', borderRadius: 28, border: `5px solid ${INK}`, boxShadow: '0 8px 20px rgba(0,0,0,0.3)' }}>{pk.band}</span>
    </div>
  );
};

// 끝 쪽지 두 줄 — 판본 글 endLine(검은 글자) · endSub(파란 글자, 0.8초 뒤). 두 줄 모두 글꼴 endFont(몽골판은 한국어 글꼴 SUIT가 먼저인 줄)
const End: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  if (frame < fr(END.at) || frame >= fr(END.to)) return null;
  const p = pop(frame, END.at);
  const p2 = pop(frame, END.at + 0.8);
  return (
    <div style={{ position: 'absolute', left: 70, right: 160, top: 285, transform: `scale(${0.85 + 0.15 * p})`, transformOrigin: '20% 0%', opacity: Math.min(1, p * 1.5) }}>
      <Note tilt={-1.5}>
        <div style={{ fontFamily: pk.endFont, fontWeight: 900, fontSize: pk.endSize, color: INK, lineHeight: Math.max(1.25, pk.lineH), whiteSpace: 'nowrap' }}>{pk.endLine}</div>
        <div style={{ fontFamily: pk.endFont, fontWeight: 900, fontSize: pk.endSubSize, color: '#2F4BA0', lineHeight: Math.max(1.25, pk.lineH), whiteSpace: 'nowrap', opacity: Math.min(1, p2 * 1.5) }}>{pk.endSub}</div>
      </Note>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.16 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
    {/* 방 바탕(합성 잡음)은 두지 않는다 — 11-27 결정 「바탕 소리는 실제 녹음만」 */}
    {VO.filter(([t]) => t >= from - 0.01 && t < to).map(([t, v, vol]) => (
      <Sequence key={v} from={fr(t - from)} layout="none">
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

// 한 장면 먼저(장면 심사) — 글 없이 그 장면의 소리째. 생각 풍선은 그림이라 이름표 없이 둔다.
const SceneThought: React.FC<{ g: 생각 }> = ({ g }) => <Thought g={{ ...g, at: g.at - SCENE_FROM, to: g.to - SCENE_FROM }} n={{ 이름: '' }} />;
export const SceneBare: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} />
    {THOUGHTS.filter((g) => g.at >= SCENE_FROM && g.at < SCENE_TO).map((g, i) => <SceneThought key={i} g={g} />)}
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

// p = 판본 글(MN 몽골 정본 · 그 밖의 나라) — 글만 바뀌고 그림 · 소리 · 박자는 같다.
// 옮기기 전에는 글 자리마다 EN(lib/fonts — --kids-font가 없으면 'Inter Tight', 'SUIT')을 썼다. 이제 판본 글 font를 직접 준다(몽골판 font는 EN이 풀리는 줄 그대로).
export const Film: React.FC<{ p: LocPack }> = ({ p }) => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts />
    <Head pk={p} />
    {THOUGHTS.map((g, i) => <Thought key={i} g={g} n={{ 이름: p.thought, font: p.font, size: p.thoughtSize, lineH: p.lineH }} />)}
    {SAYS.map((s, i) => <말풍선 key={i} w={{ ...s, read: p.reads[i], mean: p.means[i], 읽기크기: p.readSizes[i], 뜻크기: p.meanSizes[i], 글꼴: p.font, lh: p.lineH }} />)}
    <Tag pk={p} />
    <Band pk={p} />
    <End pk={p} />
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);
