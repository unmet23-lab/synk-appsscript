// LAB 영어 E60 「계란 · 달걀」 — E55 「방 · 빵 · 팡」 Film.tsx(본보기 영상시험_20261125/본보기_Film.tsx의 ShotLayer)를 가져와 칸을 깔고, 말풍선 · 위 한 줄 · 이름표 · 끝 줄 · 소리를 얹는다.
// 칸마다 12% 천천히 다가가고 반전 칸만 짧게 흔든다(제작 절차 lab-whole-video · 「더 먹어」 S74). 말풍선은 본보기 「온전한 말풍선」(lab-lettering).
// E55와 다른 것: 맞음틀림이 없는 편이라 낱말 꼬리표(빨강 ✗ · 초록 ✓) 대신 물건 위에 붙는 이름표(LABELS — 상자 · 달걀 · 에그타르트)를 쓰고, 끝은 정리 카드 대신 이름표 셋 + 한 줄.
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { AMB, CUTS, Cut, END, FILM, FPS, fr, LABELS, SAYS, SCENE_FROM, SCENE_TO, SFX, TOPS, VO } from './data';
import { 말풍선 } from './말풍선';

export { FPS };
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const INK = '#2B1B12';
const PAPER = '#FFF8EC';
const MEAN = '#2F4BA0';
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

const Top: React.FC<{ w: (typeof TOPS)[number] }> = ({ w }) => {
  const frame = useCurrentFrame();
  if (frame < fr(w.at) || frame >= fr(w.to)) return null;
  const p = pop(frame, w.at);
  const o = interpolate(frame, [fr(w.to) - 5, fr(w.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 60, right: 60, top: 280, textAlign: 'center', opacity: o, transform: `scale(${0.9 + 0.1 * p})` }}>
      <div style={{ display: 'inline-block', background: PAPER, border: `6px solid ${INK}`, borderRadius: 30, padding: '14px 34px 18px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 74, color: INK, lineHeight: 1.16 }}>{w.l1}</div>
        {w.l2 ? <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 66, color: INK, lineHeight: 1.16 }}>{w.l2}</div> : null}
      </div>
    </div>
  );
};

// 이름표 — 상자 뚜껑 · 달걀 흰자 위에 스티커처럼 붙는 크림색 판(한글 크게 · 읽기). x · y = 판 가운데
const Label: React.FC<{ w: (typeof LABELS)[number] }> = ({ w }) => {
  const frame = useCurrentFrame();
  if (frame < fr(w.at) || frame >= fr(w.to)) return null;
  const p = pop(frame, w.at);
  return (
    <div style={{ position: 'absolute', left: w.x - 160, width: 320, top: w.y - 72, height: 144, display: 'flex', justifyContent: 'center', alignItems: 'center', opacity: Math.min(1, p * 1.5), transform: `scale(${0.85 + 0.15 * p})` }}>
      <div style={{ background: PAPER, border: `5px solid ${INK}`, borderRadius: 22, padding: '0 22px 6px', boxShadow: '0 8px 20px rgba(0,0,0,0.32)', textAlign: 'center' }}>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 72, color: INK, lineHeight: 1.12 }}>{w.ko}</div>
        <div style={{ fontFamily: EN, fontWeight: 700, fontSize: 48, color: '#4A3A30', lineHeight: 1.05 }}>{w.read}</div>
      </div>
    </div>
  );
};

// 끝 카드 — 위 빈 벽에 세 이름이 한 칸씩(0.8초 간격) 차고, 셋째와 함께 아랫줄 「All three = EGG」
const End: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(END.at) || frame >= fr(END.to)) return null;
  const last = END.at + END.step * (END.rows.length - 1);
  const pl = pop(frame, last);
  return (
    <div style={{ position: 'absolute', left: 60, right: 60, top: 300, display: 'flex', justifyContent: 'center' }}>
      <div style={{ background: PAPER, border: `6px solid ${INK}`, borderRadius: 32, padding: '10px 34px 16px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)', textAlign: 'center' }}>
        <div style={{ display: 'flex', gap: 34, justifyContent: 'center' }}>
          {END.rows.map(([ko, read], i) => {
            const at = END.at + END.step * i;
            const p = pop(frame, at);
            return (
              <div key={ko} style={{ minWidth: 190, opacity: frame < fr(at) ? 0 : Math.min(1, p * 1.5), transform: `scale(${0.85 + 0.15 * p})` }}>
                <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 96, color: INK, lineHeight: 1.1 }}>{ko}</div>
                <div style={{ fontFamily: EN, fontWeight: 700, fontSize: 48, color: '#4A3A30', lineHeight: 1.1 }}>{read}</div>
              </div>
            );
          })}
        </div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 64, color: MEAN, lineHeight: 1.2, marginTop: 6, opacity: frame < fr(last) ? 0 : Math.min(1, pl * 1.5) }}>{END.line}</div>
      </div>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.16 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
    {AMB.filter(([a, b]) => b > from && a < to).map(([a, b, f, v]) => (
      <Sequence key={`${a}-${f}`} from={fr(Math.max(a, from) - from)} durationInFrames={fr(Math.min(b, to) - Math.max(a, from))} layout="none">
        <Audio src={staticFile(`sfx/${f}`)} loop volume={MASTER * v} />
      </Sequence>
    ))}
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
  <AbsoluteFill style={{ backgroundColor: '#2a1f17' }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} />
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

export const Film: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#2a1f17' }}>
    <Cuts />
    {TOPS.map((w, i) => <Top key={i} w={w} />)}
    {LABELS.map((w, i) => <Label key={i} w={w} />)}
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    <End />
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

// 표지 — 팬 속 똑같은 두 알(s4 시작 그림) 위에 이름표 둘과 머리 글
// 굽기: cp ../영상칸/시작/s4.jpg public/still/cover_s4.jpg && npx remotion still src/index.ts e60-cover ../게시/01-youtube-en/cover.png --frame=0 — 굽고 나서 public/still/cover_s4.jpg는 지운다
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#2a1f17' }}>
    <Img src={staticFile('still/cover_s4.jpg')} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
    <div style={{ position: 'absolute', left: 50, right: 50, top: 290, textAlign: 'center' }}>
      <div style={{ display: 'inline-block', background: PAPER, border: `7px solid ${INK}`, borderRadius: 40, padding: '16px 46px 20px', boxShadow: '0 12px 30px rgba(0,0,0,0.35)' }}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 70, color: INK, lineHeight: 1.16 }}>Same egg.</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 70, color: MEAN, lineHeight: 1.16 }}>Two names?</div>
      </div>
    </div>
    {LABELS.filter((l) => l.at === 5.75).map((w, i) => (
      <div key={i} style={{ position: 'absolute', left: w.x - 160, width: 320, top: w.y - 72, height: 144, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ background: PAPER, border: `5px solid ${INK}`, borderRadius: 22, padding: '0 22px 6px', boxShadow: '0 8px 20px rgba(0,0,0,0.32)', textAlign: 'center' }}>
          <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 72, color: INK, lineHeight: 1.12 }}>{w.ko}</div>
          <div style={{ fontFamily: EN, fontWeight: 700, fontSize: 48, color: '#4A3A30', lineHeight: 1.05 }}>{w.read}</div>
        </div>
      </div>
    ))}
  </AbsoluteFill>
);
