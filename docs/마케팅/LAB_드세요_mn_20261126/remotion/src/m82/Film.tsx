// LAB 몽골 M82 「드세요」 — 본보기(영상시험_20261125/본보기_Film.tsx)의 ShotLayer로 칸을 깔고, 말풍선 · 머리 글 · 끝 줄 · 소리를 얹는다.
// 칸마다 12% 천천히 다가가고 반전 칸만 짧게 흔든다(제작 절차 lab-whole-video · 「더 먹어」 S74). 말풍선은 본보기 「온전한 말풍선」(lab-lettering).
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
// 12-06 판본 틀로 옮김: Film은 판본 글 꾸러미 p(판본.ts LocPack)를 받아 글 자리와 글꼴만 바꾼다. 그림 · 소리 · 박자 · 카메라는 그대로다.
import { CUTS, Cut, END, FILM, FPS, fr, HEAD, SAYS, SCENE_FROM, SCENE_TO, SFX, VO } from './data';
import { LocPack } from './판본';
import { 말풍선, OK } from './말풍선';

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
          <OffthreadVideo src={staticFile(`vid/${c.vid}`)} muted startFrom={fr(c.from ?? 0)} playbackRate={c.rate ?? 1} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        <Img src={staticFile(`still/${c.vid.replace('.mp4', '.jpg')}`)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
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

// 머리 글 — 얻는 것의 약속(원본 성함 · 계세요의 위 한 줄 자리). 첫 줄 head1(글꼴 font) · 둘째 줄 head2(「“먹어”」가 섞임 — 글꼴 head2Font)
const Head: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 70, right: 70, top: 285, textAlign: 'center', opacity: o, transform: `scale(${0.9 + 0.1 * p})` }}>
      <div style={{ display: 'inline-block', background: PAPER, border: `6px solid ${INK}`, borderRadius: 30, padding: '14px 34px 18px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
        <div style={{ fontFamily: pk.font, fontWeight: 800, fontSize: pk.head1Size, color: INK, lineHeight: Math.max(1.15, pk.lineH) }}>{pk.head1}</div>
        <div style={{ fontFamily: pk.head2Font, fontWeight: 900, fontSize: pk.head2Size, color: INK, lineHeight: Math.max(1.12, pk.lineH) }}>{pk.head2}</div>
      </div>
    </div>
  );
};

// 끝 줄 — 판본 글 endLine(글꼴 endFont · 크기 endSize). 「드세요」 한 번이 꼭 들어 있고 그 낱말만 초록이다(판본.ts 빈칸이 확인)
const End: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  if (frame < fr(END.at) || frame >= fr(END.to)) return null;
  const p = pop(frame, END.at);
  return (
    <div style={{ position: 'absolute', left: 50, right: 50, top: 240, textAlign: 'center', transform: `scale(${0.85 + 0.15 * p})`, opacity: Math.min(1, p * 1.5) }}>
      <span style={{ display: 'inline-block', background: PAPER, border: `6px solid ${INK}`, borderRadius: 34, padding: '16px 36px 20px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)', fontFamily: pk.endFont, fontWeight: 900, fontSize: pk.endSize, color: INK, lineHeight: 1.12 }}>
        {pk.endLine.split('드세요')[0]}<span style={{ color: OK }}>드세요</span>{pk.endLine.split('드세요')[1]}
      </span>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.16 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
    {/* 11-27: 바탕 거리 소리(sfx/street.wav)는 뺐다 — 고르게 쉬익거리는 합성 잡음이라 화이트노이즈로 들렸다(유호님 11-27 「서비스」 지적 → 「응, 고쳐」, 올리기 전 검사 ㉔) */}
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

export const SceneBare: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d2238' }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} />
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

// p = 판본 글(MN 몽골 정본 · CN 간체 · MM 버마어 · 그 밖의 나라) — 글만 바뀌고 그림 · 소리 · 박자는 같다.
// 옮기기 전에는 두 채널 판 글꼴을 --kids-font(lib/fonts EN)로 깔았다. 이제 글 자리마다 판본 글 font를 직접 준다(몽골판 font는 EN이 풀리는 줄 그대로).
// 말풍선 알약 · 읽기 · 뜻은 data.ts SAYS의 「알약」.i · 「읽기」 · 차례 번호로 판본 글 pills · reads · means를 찾는다.
export const Film: React.FC<{ p: LocPack }> = ({ p }) => (
  <AbsoluteFill style={{ backgroundColor: '#1d2238' }}>
    <Cuts />
    <Head pk={p} />
    {SAYS.map(({ 읽기, 알약, ...s }, i) => (
      <말풍선
        key={i}
        w={{
          ...s,
          pill: 알약 ? { t: p.pills[알약.i], c: 알약.c } : undefined,
          read: 읽기 != null ? p.reads[읽기] : undefined,
          읽기크기: 읽기 != null ? p.readSizes[읽기] : undefined,
          mean: p.means[i],
          뜻크기: p.meanSizes[i],
          글꼴: p.font,
          lh: p.lineH,
        }}
      />
    ))}
    <End pk={p} />
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);
