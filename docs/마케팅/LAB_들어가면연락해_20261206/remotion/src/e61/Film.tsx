// LAB 영어 E61 「들어가면 연락해」 — M73 「택시」 Film.tsx의 칸 · 소리 층을 가져와, 머리 글을 두 판 꼬리표(드라마 자홍 금테 · 현실 지하철 초록)로,
// 기숙사 이름표 대신 폰 문자 상자(보낸 사람 머리 줄 — 교훈 L21)와 반전 칸의 뜻 줄(교훈 L03)을 더했다. 바탕 소리는 없다(실제 녹음만 — 합성 잡음 금지).
// 본보기 ShotLayer처럼 칸을 깔고 칸마다 10% 천천히 다가간다(제작 절차 lab-whole-video). 말풍선은 본보기 「온전한 말풍선」(lab-lettering · 표정먼저 0.3초).
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { Chat, CHATS, CUTS, Cut, FILM, FPS, fr, HEADS, MEANING, NAMETAG, SAYS, SCENE_FROM, SCENE_TO, SFX, VO } from './data';
import { 말풍선 } from './말풍선';

export { FPS };
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const INK = '#2B1B12';
const MEAN = '#2F4BA0';
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });

// 아직 받지 못한 샷(Flow가 막힌 때)은 그 샷의 시작 그림으로 칸을 메운다 — public/still(git 밖)
const 받은샷 = new Set(getStaticFiles().map((f) => f.name));

const Shot: React.FC<{ c: Cut }> = ({ c }) =>
  받은샷.has(`vid/${c.vid}`) ? (
    <OffthreadVideo src={staticFile(`vid/${c.vid}`)} muted startFrom={fr(c.from ?? 0)} playbackRate={c.rate ?? 1} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  ) : (
    <Img src={staticFile(`still/${c.vid.replace('.mp4', '.jpg')}`)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  );

const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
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

// 두 판 꼬리표 — 드라마 판은 자홍 바탕 금테 기울임 글, 현실 판은 지하철 초록 바탕 흰 글. 첫 꼬리표는 0초 훅이라 표정먼저 없이 바로 뜬다
const Heads: React.FC = () => {
  const frame = useCurrentFrame();
  const h = HEADS.find((x) => frame >= fr(x.at) && frame < fr(x.to));
  if (!h) return null;
  const p = pop(frame, h.at);
  const o = interpolate(frame, [fr(h.to) - 5, fr(h.to)], [1, 0], clamp);
  const 드라마 = h.꼴 === '드라마';
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 290, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateX(-48px) translateY(${(1 - p) * -30}px)` }}>
      <div
        style={{
          background: 드라마 ? 'linear-gradient(180deg, #8E1F5B 0%, #5E1240 100%)' : '#1F7A4D',
          border: 드라마 ? '6px solid #E9C46A' : '6px solid #FFFFFF',
          borderRadius: 드라마 ? 22 : 999,
          padding: 드라마 ? '14px 44px 18px' : '12px 48px 16px',
          boxShadow: '0 12px 24px rgba(0,0,0,0.4)',
        }}
      >
        <span style={{ fontFamily: EN, fontWeight: 800, fontStyle: 드라마 ? 'italic' : 'normal', fontSize: 66, color: 드라마 ? '#FFE9B0' : '#FFFFFF', whiteSpace: 'nowrap', letterSpacing: 드라마 ? 1 : 0 }}>{h.t}</span>
      </div>
    </div>
  );
};

// 폰 문자 상자 — 흰 둥근 상자, 위에 보낸 사람 머리 줄, 아래 꼬리가 폰 쪽(아래)으로. 몽글이 보낸 답장은 연한 산호색
const ChatBox: React.FC<{ c: Chat }> = ({ c }) => {
  const frame = useCurrentFrame();
  const 뜸 = c.at + (c.표정먼저 ?? 0.3);
  if (frame < fr(뜸) || frame >= fr(c.to)) return null;
  const p = pop(frame, 뜸);
  const o = interpolate(frame, [fr(c.to) - 4, fr(c.to)], [1, 0], clamp);
  const 바탕 = c.나 ? '#FFE3DC' : '#FFFFFF';
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: c.top, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateX(-48px) scale(${0.85 + 0.15 * p})`, transformOrigin: '50% 100%' }}>
      <div style={{ position: 'relative', filter: 'drop-shadow(0 12px 16px rgba(0,0,0,0.38))' }}>
        <div style={{ background: 바탕, border: `5px solid ${INK}`, borderRadius: 34, padding: '14px 44px 18px', textAlign: 'center', minWidth: 520 }}>
          <div style={{ fontFamily: EN, fontWeight: 700, fontSize: 48, color: '#6B5647', lineHeight: 1.25, whiteSpace: 'nowrap' }}>{c.머리}</div>
          <div style={{ height: 3, background: 'rgba(43,27,18,0.18)', borderRadius: 2, margin: '8px 6px 10px' }} />
          <div style={{ fontFamily: KO, fontWeight: 800, fontSize: 92, color: INK, lineHeight: 1.12, whiteSpace: 'nowrap' }}>{c.ko}</div>
          <div style={{ fontFamily: EN, fontWeight: 700, fontSize: 52, color: '#4A3A30', lineHeight: 1.2, whiteSpace: 'nowrap' }}>{c.read}</div>
          <div style={{ fontFamily: EN, fontWeight: 700, fontSize: 56, color: MEAN, lineHeight: 1.18, whiteSpace: 'nowrap' }}>{c.mean}</div>
        </div>
        <svg width={60} height={44} style={{ position: 'absolute', left: `calc(50% - 30px + ${c.꼬리x - 540}px)`, bottom: -38 }}>
          <path d="M 4 0 L 30 40 L 56 0 Z" fill={바탕} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
          <rect x={6} y={0} width={48} height={6} fill={바탕} />
        </svg>
      </div>
    </div>
  );
};

// 반전 칸 뜻 줄 — 짙은 알약에 노란 한국어 · 흰 영어(교훈 L03 — 겉뜻과 속뜻을 그 칸에서 잇는다)
const Meaning: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(MEANING.at) || frame >= fr(MEANING.to)) return null;
  const p = pop(frame, MEANING.at);
  const o = interpolate(frame, [fr(MEANING.to) - 5, fr(MEANING.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: MEANING.y, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateX(-48px) scale(${0.9 + 0.1 * p})` }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, background: 'rgba(43,27,18,0.9)', borderRadius: 34, padding: '14px 40px 18px', boxShadow: '0 10px 22px rgba(0,0,0,0.35)', whiteSpace: 'nowrap' }}>
        <span style={{ fontFamily: KO, fontWeight: 900, fontSize: 64, color: '#FFE45C', lineHeight: 1.15 }}>{MEANING.ko}</span>
        <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 52, color: '#FFFFFF', lineHeight: 1.2 }}>{MEANING.en}</span>
      </div>
    </div>
  );
};

// 이름표 — 크림 알약에 짙은 글, 아래로 향한 작은 세모가 인물을 가리킨다(이모지 없음 — 교훈 P34)
const NameTag: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(NAMETAG.at) || frame >= fr(NAMETAG.to)) return null;
  const p = pop(frame, NAMETAG.at);
  const o = interpolate(frame, [fr(NAMETAG.to) - 4, fr(NAMETAG.to)], [1, 0], clamp);
  const { x, y, 화살x, 화살y } = NAMETAG;
  return (
    <AbsoluteFill style={{ opacity: Math.min(1, p * 1.5) * o }}>
      <svg width={1080} height={1920} style={{ position: 'absolute', left: 0, top: 0 }}>
        <polygon points={`${화살x},${화살y} ${화살x - 20},${y + 30} ${화살x + 20},${y + 30}`} fill="#FFF8EC" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
      </svg>
      <div style={{ position: 'absolute', left: x, top: y - 42, transform: `translateX(-50%) scale(${0.9 + 0.1 * p})`, background: '#FFF8EC', border: `5px solid ${INK}`, borderRadius: 999, padding: '10px 34px 14px', boxShadow: '0 8px 16px rgba(0,0,0,0.3)', whiteSpace: 'nowrap' }}>
        <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 50, color: INK }}>{NAMETAG.t}</span>
      </div>
    </AbsoluteFill>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.16 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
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

// 한 장면 먼저(장면 심사) — 글 없이 그 장면의 소리째
export const SceneBare: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} />
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

export const Film: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts />
    <Heads />
    <NameTag />
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    {CHATS.map((c, i) => <ChatBox key={i} c={c} />)}
    <Meaning />
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

// 표지 — 빛나는 폰 너머로 올라온 몽글 눈 위에 한국어 한마디와 영어 약속. 인스타 격자는 가운데 3:4만 보여 y 240~1680 안에 둔다
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Img src={staticFile('still/s9.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920 }} />
    <div style={{ position: 'absolute', left: 0, right: 0, top: 320, display: 'flex', justifyContent: 'center', transform: 'translateX(-48px)' }}>
      <div style={{ background: '#FFFFFF', border: `6px solid ${INK}`, borderRadius: 36, padding: '22px 48px 26px', textAlign: 'center', boxShadow: '0 14px 28px rgba(0,0,0,0.4)' }}>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 96, color: INK, lineHeight: 1.12, whiteSpace: 'nowrap' }}>들어가면 연락해</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 52, color: MEAN, lineHeight: 1.25, marginTop: 8 }}>The Korean way to say “I care”</div>
      </div>
    </div>
  </AbsoluteFill>
);
