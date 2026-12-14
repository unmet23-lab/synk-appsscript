// LAB 영어 E66 「무인」 — E65 「오빠」 Film.tsx의 칸 · 소리 층과 말풍선을 가져와, 머리 글을 네온 간판 꼴로 바꾸고 낱말 카드(맞음틀림 없음)를 얹었다.
// 글은 모두 가로 68~908 · 아래 1402 안. 등장 움직임은 1배를 넘지 않는다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { CARD, COVER, Cut, CUTS, FILM, FPS, fr, HEAD, NOTES, RECAP, SAYS, SCENE_FROM, SCENE_TO, SFX, VO } from './data';
import { 글꼴뒤, 말풍선, 맞춤 } from './말풍선';

export { FPS };
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const BACK = '#14161f';
const NAVY = 'rgba(16,20,44,0.92)';
const NEON_PINK = '#FF7AB6';
const NEON_CYAN = '#7FE7FF';
const INK = '#2B1B12';
const BLUE = '#2F4BA0';

const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const frame = useCurrentFrame();
  const z = c.zoom * interpolate(frame, [0, fr(c.len)], [1, 1.05], { ...clamp, easing: Easing.inOut(Easing.quad) });
  return (
    <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: `${c.ox}% ${c.oy}%` }}>
      <OffthreadVideo src={staticFile(`vid/${c.vid}`)} muted startFrom={c.from ? fr(c.from) : 0} playbackRate={c.rate ?? 1} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      {c.간판 ? (
        <div style={{ position: 'absolute', left: c.간판.x, top: c.간판.y, transform: `translate(-50%, -50%) rotate(${c.간판.돌림}deg)`, fontFamily: KO, fontWeight: 800, fontSize: c.간판.크기, letterSpacing: 14, color: '#5A2E17', whiteSpace: 'nowrap', textShadow: '0 2px 0 rgba(255,236,205,0.7)', filter: c.간판.흐림 ? `blur(${c.간판.흐림}px)` : undefined, opacity: c.간판.켜짐 ? interpolate(frame, [fr(c.간판.켜짐), fr(c.간판.켜짐) + 5], [0, 0.92], clamp) : 0.92 }}>무인</div>
      ) : null}
    </AbsoluteFill>
  );
};

const Cuts: React.FC<{ from?: number; to?: number }> = ({ from = 0, to = FILM }) => (
  <>
    {CUTS.filter((c) => c.at < to && c.at + c.len > from).map((c) => (
      <Sequence key={`${c.vid}-${c.at}`} from={fr(c.at - from)} durationInFrames={fr(c.len)} layout="none">
        <CutLayer c={c} />
      </Sequence>
    ))}
  </>
);

// 들고 나는 움직임 — 1배까지만
const 드나듦 = (frame: number, at: number, to: number, 축 = '0% 50%'): React.CSSProperties => {
  const p = interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const o = interpolate(frame, [fr(to) - 5, fr(to)], [1, 0], clamp);
  return { opacity: Math.min(1, p * 1.5) * o, transform: `scale(${0.92 + 0.08 * p})`, transformOrigin: 축 };
};

// 머리 글 — 남색 밤 간판 꼴(분홍 네온 머리 줄 · 하늘 네온 물음)
const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const 자리 = 740;
  return (
    <div style={{ position: 'absolute', left: 68, width: 840, top: HEAD.top, boxSizing: 'border-box', background: NAVY, border: `5px solid ${NEON_PINK}`, borderRadius: 26, padding: '20px 40px 26px', textAlign: 'center', boxShadow: `0 0 22px rgba(255,122,182,0.55), 0 8px 16px rgba(0,0,0,0.4)`, whiteSpace: 'pre', ...드나듦(frame, HEAD.at, HEAD.to, '50% 50%') }}>
      <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 46, color: NEON_PINK, letterSpacing: 3, lineHeight: 1.25, textShadow: '0 0 12px rgba(255,122,182,0.8)' }}>{HEAD.eyebrow}</div>
      {HEAD.title.map((t) => (
        <div key={t} style={{ fontFamily: EN, fontWeight: 800, fontSize: 맞춤(t, 'en', '800', 66, 자리), color: NEON_CYAN, lineHeight: 1.18, textShadow: '0 0 10px rgba(127,231,255,0.6)' }}>{t}</div>
      ))}
    </div>
  );
};

// 낱말 카드 — 무인 · 읽기 · 뜻, 0.8초 뒤 쓰임 두 줄
const WordCard: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(CARD.at) || frame >= fr(CARD.to)) return null;
  const 둘째 = interpolate(frame, [fr(CARD.둘째), fr(CARD.둘째) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  return (
    <div style={{ position: 'absolute', left: 68, width: 750, top: 250, boxSizing: 'border-box', background: '#FFF8EC', border: `5px solid ${INK}`, borderRadius: 30, padding: '22px 40px 26px', boxShadow: '0 8px 16px rgba(0,0,0,0.35)', textAlign: 'center', ...드나듦(frame, CARD.at, CARD.to, '50% 0%') }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 26 }}>
        <span style={{ fontFamily: KO, fontWeight: 800, fontSize: 110, color: INK, lineHeight: 1.05 }}>{CARD.ko}</span>
        <span style={{ fontFamily: EN, fontWeight: 700, fontSize: 52, color: '#6B5A4E' }}>{CARD.read}</span>
      </div>
      <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 62, color: BLUE, lineHeight: 1.2 }}>{CARD.mean}</div>
      <div style={{ height: 3, background: '#E5D3BC', margin: '16px 0' }} />
      <div style={{ opacity: 둘째, transform: `translateY(${(1 - 둘째) * 18}px)` }}>
        {CARD.use.map((t) => (
          <div key={t} style={{ fontFamily: EN, fontWeight: 700, fontSize: 맞춤(t, 'en', '700', 48, 650), color: INK, lineHeight: 1.3 }}>{t}</div>
        ))}
      </div>
    </div>
  );
};

// 칸 안내 한 줄 — 머리 글과 같은 남색 네온 꼴
const Notes: React.FC = () => {
  const frame = useCurrentFrame();
  const n = NOTES.find((x) => frame >= fr(x.at) && frame < fr(x.to));
  if (!n) return null;
  return (
    <div style={{ position: 'absolute', left: 68, width: 840, top: 270, display: 'flex', justifyContent: n.왼쪽 ? 'flex-start' : 'center', ...드나듦(frame, n.at, n.to, '50% 50%') }}>
      <div style={{ background: NAVY, border: `5px solid ${NEON_PINK}`, borderRadius: 26, padding: '16px 40px 20px', fontFamily: EN, fontWeight: 800, fontSize: 64, lineHeight: 1.2, color: NEON_CYAN, whiteSpace: 'nowrap', boxShadow: '0 0 22px rgba(255,122,182,0.55), 0 8px 16px rgba(0,0,0,0.4)' }}>{n.text}</div>
    </div>
  );
};

// 끝 1초 작은 다시 보기
const Recap: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(RECAP.at) || frame >= fr(RECAP.to)) return null;
  const p = interpolate(frame, [fr(RECAP.at), fr(RECAP.at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 290, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5), transform: `scale(${0.92 + 0.08 * p})` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 22, background: '#FFF8EC', border: `5px solid ${INK}`, borderRadius: 999, padding: '14px 40px', boxShadow: '0 6px 12px rgba(0,0,0,0.3)' }}>
        <span style={{ fontFamily: KO, fontWeight: 800, fontSize: 64, color: INK }}>{RECAP.ko}</span>
        <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 52, color: BLUE }}>{RECAP.mean}</span>
      </div>
    </div>
  );
};

// 배경 음악 — 말할 때 0.09, 말이 없을 때 0.17. 끝 0.5초에 0으로 닫는다
const 음악크기 = (frame: number) => {
  const t = frame / FPS;
  const 말 = Math.max(0, ...VO.map(([at, , len]) => interpolate(t, [at - 0.3, at, at + len, at + len + 0.3], [0, 1, 1, 0], clamp)));
  const 끝 = interpolate(frame, [fr(FILM) - 15, fr(FILM) - 1], [1, 0], clamp);
  // 원곡이 3.0~4.75초에서 성기고 두 외침 사이 줄임까지 겹쳐 15dB 꺼졌다(12-14 음악층) — 그 구간만 올린다
  const 받침 = interpolate(t, [2.7, 3.0, 4.75, 5.1], [1, 3, 3, 1], clamp);
  return Math.min(0.6, (0.17 - 0.06 * 말) * 받침) * 끝;
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={음악크기} endAt={fr(to - from)} /> : null}
    {VO.filter(([t]) => t >= from - 0.01 && t < to).map(([t, v]) => (
      <Sequence key={`${t}-${v}`} from={fr(t - from)} layout="none">
        <Audio src={staticFile(`vo/${v}.wav`)} volume={1.0} />
      </Sequence>
    ))}
    {SFX.filter(([t]) => t >= from - 0.01 && t < to).map(([t, f, v]) => (
      <Sequence key={`${t}-${f}`} from={fr(t - from)} layout="none">
        <Audio src={staticFile(`sfx/${f}`)} volume={v} />
      </Sequence>
    ))}
  </>
);

// 한 장면 먼저(장면 심사) — 글 없이 그 장면의 소리째
export const SceneBare: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: BACK }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} />
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

export const Film: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: BACK }}>
    <Cuts />
    <글꼴뒤>
      <Head />
      <WordCard />
      <Notes />
      <Recap />
      {SAYS.map((s) => <말풍선 key={s.at} w={s} />)}
    </글꼴뒤>
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

// 표지 — 글은 위 카드에만 둔다
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: BACK }}>
    <Img src={staticFile(COVER.still)} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, objectFit: 'cover' }} />
    <글꼴뒤>
      <div style={{ position: 'absolute', left: 68, width: 840, top: COVER.top, boxSizing: 'border-box', background: NAVY, border: `5px solid ${NEON_PINK}`, borderRadius: 30, padding: '22px 40px 30px', textAlign: 'center', whiteSpace: 'pre', boxShadow: '0 0 22px rgba(255,122,182,0.55)' }}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 44, color: NEON_PINK, letterSpacing: 3 }}>{COVER.eyebrow}</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 76, color: NEON_CYAN, lineHeight: 1.12 }}>{COVER.title[0]}</div>
        <div style={{ fontFamily: KO, fontWeight: 800, fontSize: 150, color: '#FFFFFF', lineHeight: 1.1 }}>{COVER.title[1]}</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 52, color: NEON_CYAN, lineHeight: 1.3 }}>{COVER.sub[0]}</div>
      </div>
    </글꼴뒤>
  </AbsoluteFill>
);
