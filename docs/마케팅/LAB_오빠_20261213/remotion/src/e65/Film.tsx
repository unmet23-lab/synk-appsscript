// LAB 영어 E65 「오빠」 — M88 「가게 문 앞」 Film.tsx의 칸 · 소리 층과 말풍선을 가져와 돌로 굳는 번쩍임 · 맞음틀림 카드를 더했다.
// 글은 모두 가로 68~908 · 아래 1402 안. 등장 움직임은 1배를 넘지 않는다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { FROZEN, CARD, COVER, Cut, CUTS, FILM, FPS, fr, FREEZE, HEAD, RECAP, SAYS, SCENE_FROM, SCENE_TO, SFX, THAW, VO } from './data';
import { 글꼴뒤, 말풍선, 맞춤 } from './말풍선';

export { FPS };
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const BACK = '#1d1712';
const RED = '#D92D20';
const GREEN = '#0A9A66';
const CREAM = '#F5E6D3';
const INK = '#2B1B12';

// 돌로 굳는 순간의 짧은 흔들림(칸 첫 0.25초) — 칸 절반*(zoom-1)보다 작게
const 흔들림 = (frame: number, at: number) => {
  const t = frame - fr(at);
  if (t < 0 || t > 8) return 0;
  return Math.sin(t * 2.4) * 9 * (1 - t / 8);
};

const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const frame = useCurrentFrame();
  const z = c.zoom * interpolate(frame, [0, fr(c.len)], [1, 1.04], { ...clamp, easing: Easing.inOut(Easing.quad) });
  const 굳음 = FREEZE.some((t) => Math.abs(t - c.at) < 0.01);
  const dx = 굳음 ? 흔들림(frame, 0) : 0;
  return (
    <AbsoluteFill style={{ transform: `translateX(${dx}px) scale(${z * (굳음 ? 1.02 : 1)})`, transformOrigin: `${c.ox}% ${c.oy}%` }}>
      <OffthreadVideo src={staticFile(`vid/${c.vid}`)} muted startFrom={c.from ? fr(c.from) : 0} playbackRate={c.rate ?? 1} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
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

// 흰 번쩍임 — 굳을 때 0.2초
const Flash: React.FC<{ from?: number }> = ({ from = 0 }) => {
  const frame = useCurrentFrame() + fr(from);
  const o = Math.max(0, ...FREEZE.map((t) => interpolate(frame, [fr(t) - 1, fr(t), fr(t) + 2, fr(t) + 7], [0, 0.85, 0.6, 0], clamp)), interpolate(frame, [fr(THAW) - 1, fr(THAW), fr(THAW) + 2, fr(THAW) + 6], [0, 0.45, 0.3, 0], clamp));
  return o > 0 ? <AbsoluteFill style={{ backgroundColor: '#FFFFFF', opacity: o }} /> : null;
};

// 들고 나는 움직임 — 1배까지만
const 드나듦 = (frame: number, at: number, to: number, 축 = '0% 50%'): React.CSSProperties => {
  const p = interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const o = interpolate(frame, [fr(to) - 5, fr(to)], [1, 0], clamp);
  return { opacity: Math.min(1, p * 1.5) * o, transform: `scale(${0.92 + 0.08 * p})`, transformOrigin: 축 };
};

// 머리 글 — 짙은 TV 화면 꼴 띠(빨간 점 · 크림 글)
const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const 자리 = 740;
  return (
    <div style={{ position: 'absolute', left: 68, width: 840, top: HEAD.top, boxSizing: 'border-box', background: 'rgba(18,18,24,0.9)', border: '6px solid #3B3B46', borderRadius: 34, padding: '20px 40px 26px', textAlign: 'center', boxShadow: '0 8px 16px rgba(0,0,0,0.4)', whiteSpace: 'pre', ...드나듦(frame, HEAD.at, HEAD.to, '50% 50%') }}>
      <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 34, color: '#FF6B6B', letterSpacing: 2, lineHeight: 1.3 }}>{HEAD.eyebrow}</div>
      {HEAD.title.map((t) => (
        <div key={t} style={{ fontFamily: EN, fontWeight: 800, fontSize: 맞춤(t, 'en', '800', 70, 자리), color: CREAM, lineHeight: 1.15 }}>{t}</div>
      ))}
    </div>
  );
};

// 맞음틀림 한 줄 — 틀린 말 빨강 ✗ 취소선, 맞는 말 초록 ✓
const 줄: React.FC<{ ok: boolean; ko: string; mean: string; style: React.CSSProperties; 크: number }> = ({ ok, ko, mean, style, 크 }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 22, ...style }}>
    <div style={{ width: 크 * 1.05, height: 크 * 1.05, borderRadius: 999, background: ok ? GREEN : RED, color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: EN, fontWeight: 900, fontSize: 크 * 0.7, flex: 'none' }}>{ok ? '✓' : '✗'}</div>
    <div style={{ textAlign: 'left' }}>
      <div style={{ fontFamily: KO, fontWeight: 800, fontSize: 크, color: ok ? GREEN : RED, lineHeight: 1.1, textDecoration: ok ? 'none' : 'line-through', textDecorationThickness: 7 }}>{ko}</div>
      <div style={{ fontFamily: EN, fontWeight: 700, fontSize: 맞춤(mean, 'en', '700', 44, 620), color: INK, lineHeight: 1.25 }}>{mean}</div>
    </div>
  </div>
);

const RightWrongCard: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(CARD.at) || frame >= fr(CARD.to)) return null;
  const 둘째 = interpolate(frame, [fr(CARD.둘째), fr(CARD.둘째) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  return (
    <div style={{ position: 'absolute', left: 68, width: 840, top: 272, boxSizing: 'border-box', background: '#FFF8EC', border: `5px solid ${INK}`, borderRadius: 30, padding: '22px 40px', boxShadow: '0 8px 16px rgba(0,0,0,0.35)', ...드나듦(frame, CARD.at, CARD.to, '50% 0%') }}>
      <줄 ok={false} ko={CARD.wrong.ko} mean={CARD.wrong.mean} 크={86} style={{}} />
      <div style={{ height: 3, background: '#E5D3BC', margin: '22px 0' }} />
      <줄 ok ko={CARD.right.ko} mean={CARD.right.mean} 크={86} style={{ opacity: 둘째, transform: `translateY(${(1 - 둘째) * 18}px)` }} />
    </div>
  );
};

// 끝 1초 작은 다시 보기
const Frozen: React.FC = () => {
  const frame = useCurrentFrame();
  const z = FROZEN.find(x => frame >= fr(x.at) && frame < fr(x.to));
  if (!z) return null;
  const p = interpolate(frame, [fr(z.at), fr(z.at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 240, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5), transform: `scale(${0.92 + 0.08 * p})` }}>
      <div style={{ background: '#6E7681', color: '#FFFFFF', border: `5px solid ${INK}`, borderRadius: 999, padding: '12px 40px', fontFamily: EN, fontWeight: 800, fontSize: 60, boxShadow: '0 6px 12px rgba(0,0,0,0.3)' }}>{z.text}</div>
    </div>
  );
};

const Recap: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(RECAP.at) || frame >= fr(RECAP.to)) return null;
  const p = interpolate(frame, [fr(RECAP.at), fr(RECAP.at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 300, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5), transform: `scale(${0.92 + 0.08 * p})` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 22, background: '#FFF8EC', border: `5px solid ${INK}`, borderRadius: 999, padding: '14px 40px', boxShadow: '0 6px 12px rgba(0,0,0,0.3)' }}>
        <span style={{ fontFamily: KO, fontWeight: 800, fontSize: 64, color: RED, textDecoration: 'line-through', textDecorationThickness: 6 }}>✗ 오빠</span>
        <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 56, color: INK }}>→</span>
        <span style={{ fontFamily: KO, fontWeight: 800, fontSize: 64, color: GREEN }}>사장님 ✓</span>
      </div>
    </div>
  );
};

// 배경 음악 — 말할 때 0.09, 말이 없을 때 0.17. 끝 0.5초에 0으로 닫는다
const 음악크기 = (frame: number) => {
  const t = frame / FPS;
  const 말 = Math.max(0, ...VO.map(([at, , len]) => interpolate(t, [at - 0.3, at, at + len, at + len + 0.3], [0, 1, 1, 0], clamp)));
  const 끝 = interpolate(frame, [fr(FILM) - 15, fr(FILM) - 1], [1, 0], clamp);
  return (0.17 - 0.08 * 말) * 끝;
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
    <Flash from={SCENE_FROM} />
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

export const Film: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: BACK }}>
    <Cuts />
    <Flash />
    <글꼴뒤>
      <Head />
      <RightWrongCard />
      <Frozen />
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
      <div style={{ position: 'absolute', left: 68, width: 840, top: COVER.top, boxSizing: 'border-box', background: 'rgba(18,18,24,0.9)', border: '6px solid #3B3B46', borderRadius: 34, padding: '22px 40px 30px', textAlign: 'center', whiteSpace: 'pre' }}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 36, color: '#FF6B6B', letterSpacing: 2 }}>{COVER.eyebrow}</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 84, color: CREAM, lineHeight: 1.12 }}>{COVER.title[0]}</div>
        <div style={{ fontFamily: KO, fontWeight: 800, fontSize: 130, color: '#FF8A80', lineHeight: 1.1, textDecoration: 'line-through', textDecorationThickness: 9 }}>{COVER.title[1]}</div>
        <div style={{ fontFamily: KO, fontWeight: 800, fontSize: 60, color: '#7EE2B8', lineHeight: 1.3 }}>{COVER.sub[0]}</div>
      </div>
    </글꼴뒤>
  </AbsoluteFill>
);
