// LAB 영어 E56 「ㄱ ㄴ ㅁ ㅅ ㅇ」 — E60 「계란 · 달걀」 Film.tsx의 칸 깔기(천천히 다가감 · 반전 칸 흔들림)와 위 한 줄을 가져오고,
// 이 편만의 층(칠판 다섯 자 · 튀어나와 목록으로 날아가는 글자 다섯 · 목록 판 · 쌓이는 ㅁ 판 · 큰 ㅇ · 끝 이름표 「입」)을 더했다.
// 정지 그림 판(public/still — git 밖): 12-06 Flow 두 계정 「비정상적인 활동」으로 영상 샷을 굽지 못했다. 받은 영상(public/vid/<칸>.mp4)이 생기면 그 칸은 영상으로 깐다.
// 말풍선은 본보기 「온전한 말풍선」(lab-lettering · 표정먼저 0.3초). 글자는 배우는 낱말 노랑(#FFD84A)에 먹색 테두리(가변 글꼴이라 WebkitTextStroke 대신 그림자 테두리).
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { BIG_O, BOARD, CUTS, Cut, FILM, FPS, fr, LETTERS, LIST, SAYS, SCENE_FROM, SCENE_TO, SFX, TILES, TOPS, VO, WORD } from './data';
import type { 글자, 판, 선 } from './data';
import { 말풍선 } from './말풍선';

export { FPS };
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const INK = '#2B1B12';
const PAPER = '#FFF8EC';
const MEAN = '#2F4BA0';
const KEY = '#FFD84A';
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });
// 먹색 그림자 테두리(가변 글꼴 SUIT에 WebkitTextStroke를 쓰지 않는다 — 현장 카드 VID-ED-04)
const 테두리 = (w: number, c = INK) => {
  const s: string[] = [];
  for (let a = 0; a < 16; a++) {
    const r = (a / 16) * Math.PI * 2;
    s.push(`${(Math.cos(r) * w).toFixed(1)}px ${(Math.sin(r) * w).toFixed(1)}px 0 ${c}`);
  }
  s.push(`0 ${Math.round(w * 1.6)}px ${Math.round(w * 2)}px rgba(0,0,0,0.35)`);
  return s.join(', ');
};

const 받은샷 = new Set(getStaticFiles().map((f) => f.name));

const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const z = interpolate(t, [0, c.len], [c.z0 ?? 1, c.z1 ?? 1.12], { ...clamp, easing: Easing.inOut(Easing.quad) });
  const sk = c.shake != null ? c.shake - c.at : null;
  const dx = sk != null && t >= sk && t < sk + 0.4 ? Math.sin(t * 70) * 10 * (1 - (t - sk) / 0.4) : 0;
  const o = c.fade ? interpolate(t, [0, c.fade], [0, 1], clamp) : 1;
  const vid = `vid/${c.img}.mp4`;
  return (
    <AbsoluteFill style={{ opacity: o, transform: `translateX(${dx}px) scale(${z})`, transformOrigin: `${c.ox ?? 50}% ${c.oy ?? 50}%` }}>
      {받은샷.has(vid) ? (
        <OffthreadVideo src={staticFile(vid)} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        <Img src={staticFile(`still/${c.img}.jpg`)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      )}
      {c.chalk ? <Board /> : null}
      {c.lines ? <Lines c={c} lines={c.lines} /> : null}
    </AbsoluteFill>
  );
};

// 따라 그리는 선 — 그림 좌표(1080×1920)라 칸 층 안에서 그림과 함께 다가간다. 0.35초에 그려지고 칸 끝까지 은은히 남는다
const Lines: React.FC<{ c: Cut; lines: 선[] }> = ({ c, lines }) => {
  const frame = useCurrentFrame();
  const t = c.at + frame / FPS;
  return (
    <svg viewBox="0 0 1080 1920" style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', overflow: 'visible' }}>
      {lines.map((l, i) => {
        if (t < l.at) return null;
        const k = interpolate(t, [l.at, l.at + (l.dur ?? 0.35)], [0, 1], { ...clamp, easing: Easing.out(Easing.quad) });
        const 빛 = 0.7 + 0.3 * Math.sin((t - l.at) * 9);
        return (
          <g key={i}>
            <path d={l.d} pathLength={1} fill="none" stroke={INK} strokeWidth={22} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={1} strokeDashoffset={1 - k} opacity={0.55} />
            <path d={l.d} pathLength={1} fill="none" stroke={KEY} strokeWidth={13} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={1} strokeDashoffset={1 - k} style={{ filter: `drop-shadow(0 0 ${Math.round(10 * 빛)}px rgba(255,216,74,0.95))` }} />
          </g>
        );
      })}
    </svg>
  );
};

const Cuts: React.FC<{ from?: number; to?: number }> = ({ from = 0, to = FILM }) => (
  <>
    {CUTS.filter((c) => c.at < to && c.at + c.len > from).map((c, i) => {
      // 이어 바꾸는 칸(fade)은 앞 칸 위에 겹쳐 깔리도록 앞 칸을 그만큼 늘린다
      const 다음 = CUTS[CUTS.indexOf(c) + 1];
      const 늘림 = 다음?.fade ? 다음.fade : 0;
      const 시작 = Math.max(c.at, from);
      return (
        <Sequence key={i} from={fr(시작 - from)} durationInFrames={fr(c.at + c.len + 늘림 - 시작)} layout="none">
          <Sequence from={-fr(시작 - c.at)} layout="none">
            <CutLayer c={c} />
          </Sequence>
        </Sequence>
      );
    })}
  </>
);

const Top: React.FC<{ w: (typeof TOPS)[number] }> = ({ w }) => {
  const frame = useCurrentFrame();
  if (frame < fr(w.at) || frame >= fr(w.to)) return null;
  const p = pop(frame, w.at);
  const o = interpolate(frame, [fr(w.to) - 5, fr(w.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 60, right: 60, top: 284, textAlign: 'center', opacity: o, transform: `scale(${0.9 + 0.1 * p})` }}>
      <div style={{ display: 'inline-block', background: PAPER, border: `6px solid ${INK}`, borderRadius: 30, padding: '12px 36px 16px', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 70, color: INK, lineHeight: 1.14 }}>{w.l1}</div>
        {w.l2 ? <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 70, color: MEAN, lineHeight: 1.14 }}>{w.l2}</div> : null}
      </div>
    </div>
  );
};

// 칠판 다섯 자 — 분필 글씨(칠판 위 · 흰빛)
const 분필 = '0 0 6px rgba(255,255,255,0.35), 0 4px 10px rgba(0,0,0,0.35)';
const Board: React.FC = () => {
  const frame = useCurrentFrame(); // 칸 층 안 — 칸 시작이 0
  const o = interpolate(frame, [fr(BOARD.to - BOARD.at) - 5, fr(BOARD.to - BOARD.at)], [1, 0], clamp);
  const p1 = interpolate(frame, [0, 6], [0, 1], clamp);
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, opacity: 0.95 * o }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: BOARD.y1 - 46, textAlign: 'center', opacity: p1 }}>
        <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 74, color: '#F3F0E4', textShadow: 분필 }}>{BOARD.l1}</span>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: BOARD.y2 - 46, textAlign: 'center', opacity: p1 }}>
        <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 74, color: '#FFE38A', textShadow: 분필 }}>{BOARD.l2}</span>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: BOARD.y - BOARD.size * 0.62, textAlign: 'center' }}>
        <span style={{ fontFamily: KO, fontWeight: 800, fontSize: BOARD.size, color: '#F3F0E4', letterSpacing: 18, textShadow: 분필 }}>{BOARD.text}</span>
      </div>
    </div>
  );
};

// 목록 판의 줄 자리(글자가 날아가 닿는 곳)
const 줄자리 = (i: number) => ({ x: LIST.left + 30 + LIST.letter * 0.55, y: LIST.top + 30 + LIST.row * i + LIST.row / 2 });

// 글자 하나 — 튀어나와(0.25초) 머물고(fly까지) 목록 줄로 날아간다(0.4초)
const Letter: React.FC<{ g: 글자; i: number }> = ({ g, i }) => {
  const frame = useCurrentFrame();
  const 닿음 = g.fly + 0.4;
  if (frame < fr(g.at) || frame >= fr(닿음)) return null;
  const p = interpolate(frame, [fr(g.at), fr(g.at) + 8], [0, 1], { ...clamp, easing: Easing.out(Easing.back(2.2)) });
  const f = interpolate(frame, [fr(g.fly), fr(닿음)], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const 끝 = 줄자리(i);
  const x = g.x + (끝.x - g.x) * f;
  const y = g.y + (끝.y - g.y) * f - Math.sin(f * Math.PI) * 120;
  const size = g.size + (LIST.letter - g.size) * f;
  const 빛 = 0.55 + 0.45 * Math.sin((frame - fr(g.at)) / 4);
  return (
    <div style={{ position: 'absolute', left: x - size, top: y - size * 0.62, width: size * 2, textAlign: 'center', transform: `scale(${0.4 + 0.6 * p}) rotate(${g.flip ? interpolate(frame, [fr(g.at), fr(g.at) + 9], [180, 0], { ...clamp, easing: Easing.out(Easing.back(1.4)) }) : 0}deg)`, opacity: Math.min(1, p * 1.6) }}>
      <span style={{ fontFamily: KO, fontWeight: 900, fontSize: size, color: KEY, lineHeight: 1, textShadow: `${테두리(Math.max(2.5, size * 0.022))}, 0 0 ${Math.round(size * 0.18 * 빛)}px rgba(255,216,74,0.85)` }}>{g.ch}</span>
    </div>
  );
};

// 목록 판 — 글자가 닿을 때마다 한 줄씩(ㅁ = closed lips …)
const List: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(LIST.at) || frame >= fr(LIST.to)) return null;
  const 판p = pop(frame, LIST.at);
  if (!LETTERS.some((g) => frame >= fr(g.fly + 0.4))) return null;
  const o = interpolate(frame, [fr(LIST.to) - 5, fr(LIST.to)], [1, 0], clamp);
  const 찬 = LETTERS.filter((g) => frame >= fr(g.fly + 0.4));
  return (
    <div style={{ position: 'absolute', left: LIST.left, top: LIST.top, opacity: Math.min(1, 판p * 1.5) * o, transform: `scale(${0.92 + 0.08 * 판p})`, transformOrigin: 'left top' }}>
      <div style={{ background: 'rgba(255,248,236,0.94)', border: `5px solid ${INK}`, borderRadius: 24, padding: '8px 24px 8px 18px', boxShadow: '0 10px 24px rgba(0,0,0,0.3)' }}>
        {찬.map((g, i) => {
          const q = pop(frame, g.fly + 0.4);
          return (
            <div key={i} style={{ height: LIST.row, display: 'flex', alignItems: 'center', gap: 16, opacity: Math.min(1, q * 1.5) }}>
              <span style={{ fontFamily: KO, fontWeight: 900, fontSize: LIST.letter, color: KEY, lineHeight: 1, width: LIST.letter * 1.1, textAlign: 'center', textShadow: 테두리(2.5) }}>{g.ch}</span>
              <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 46, color: INK, lineHeight: 1 }}>= {g.line}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ㅁ 판 — 수업 글자와 같은 노란 빛 글자(몽글에게서 뽁 나와 머리 위로, 쿵 쌓이고, 큰 ㅇ에 날아간다). 12-06 장면 심사 「흰 네모가 글자 깨짐 □처럼 보인다」로 크림색에서 바꿈
const Tile: React.FC<{ t: 판 }> = ({ t }) => {
  const frame = useCurrentFrame();
  if (frame < fr(t.at) || frame >= fr(t.to)) return null;
  const 오름 = t.fromX != null || t.fromY != null;
  const r = interpolate(frame, [fr(t.at), fr(t.at) + (t.thud ? 7 : 9)], [0, 1], { ...clamp, easing: t.thud ? Easing.in(Easing.quad) : Easing.out(Easing.back(1.7)) });
  let x = 오름 ? (t.fromX ?? t.x) + (t.x - (t.fromX ?? t.x)) * r : t.x;
  let y = 오름 ? (t.fromY ?? t.y) + (t.y - (t.fromY ?? t.y)) * r : t.y;
  let rot = t.rot ?? 0;
  let s = 오름 && !t.thud ? 0.35 + 0.65 * r : 1;
  // 쿵 — 닿는 순간 살짝 눌렸다 편다
  if (t.thud) {
    const 눌림 = interpolate(frame, [fr(t.at) + 7, fr(t.at) + 9, fr(t.at) + 13], [1, 0.86, 1], clamp);
    s = 눌림;
  }
  // 흔들림 — 탑에 있는 동안 아주 조금
  rot += Math.sin(frame / 6 + t.y) * 1.2;
  if (t.fly && frame >= fr(t.fly.at)) {
    const k = interpolate(frame, [fr(t.fly.at), fr(t.fly.at) + 12], [0, 1], { ...clamp, easing: Easing.out(Easing.quad) });
    x += t.fly.dx * k;
    y += t.fly.dy * k;
    rot += t.fly.rot * k;
  }
  return (
    <div style={{ position: 'absolute', left: x - t.size, top: y - t.size * 0.62, width: t.size * 2, textAlign: 'center', transform: `rotate(${rot}deg) scaleY(${s})`, transformOrigin: '50% 80%' }}>
      <span style={{ fontFamily: KO, fontWeight: 900, fontSize: t.size, color: KEY, lineHeight: 1, textShadow: `${테두리(Math.max(3, t.size * 0.03))}, 0 ${Math.round(t.size * 0.06)}px 0 #B8860B, 0 0 ${Math.round(t.size * 0.15)}px rgba(255,216,74,0.75)` }}>ㅁ</span>
    </div>
  );
};

// 큰 ㅇ — 처음 열린 입에서 튀어나와 커진다
const BigO: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(BIG_O.at) || frame >= fr(BIG_O.to)) return null;
  const k = interpolate(frame, [fr(BIG_O.at), fr(BIG_O.at) + 8], [0.15, 1], { ...clamp, easing: Easing.out(Easing.back(1.8)) });
  const o = interpolate(frame, [fr(BIG_O.to) - 4, fr(BIG_O.to)], [1, 0], clamp);
  const size = BIG_O.size;
  const y = interpolate(frame, [fr(BIG_O.at), fr(BIG_O.at) + 10], [BIG_O.y, BIG_O.toY], { ...clamp, easing: Easing.out(Easing.cubic) });
  const bx = interpolate(frame, [fr(BIG_O.at), fr(BIG_O.at) + 10], [BIG_O.x, BIG_O.toX], { ...clamp, easing: Easing.out(Easing.cubic) });
  return (
    <div style={{ position: 'absolute', left: bx - size, top: y - size * 0.62, width: size * 2, textAlign: 'center', transform: `scale(${k})`, opacity: o }}>
      <span style={{ fontFamily: KO, fontWeight: 900, fontSize: size, color: KEY, lineHeight: 1, textShadow: `${테두리(14)}, 0 0 60px rgba(255,216,74,0.8)` }}>ㅇ</span>
    </div>
  );
};

// 끝 이름표 — 배운 낱말 「입」(한글 크게 · 읽기와 뜻 한 줄)
const Word: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(WORD.at) || frame >= fr(WORD.to)) return null;
  const p = pop(frame, WORD.at);
  return (
    <div style={{ position: 'absolute', left: WORD.x - 170, width: 340, top: WORD.y - 80, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5), transform: `scale(${0.85 + 0.15 * p})` }}>
      <div style={{ background: PAPER, border: `5px solid ${INK}`, borderRadius: 24, padding: '2px 26px 8px', boxShadow: '0 8px 20px rgba(0,0,0,0.32)', textAlign: 'center' }}>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 92, color: INK, lineHeight: 1.08 }}>{WORD.ko}</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 48, color: MEAN, lineHeight: 1.05 }}>{WORD.read}</div>
      </div>
    </div>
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

const 글층: React.FC = () => (
  <>
    {TOPS.map((w, i) => <Top key={i} w={w} />)}
    <List />
    {LETTERS.map((g, i) => <Letter key={i} g={g} i={i} />)}
    {TILES.map((t, i) => <Tile key={i} t={t} />)}
    <BigO />
    <Word />
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
  </>
);

// 한 장면 먼저(장면 심사) — 그 장면의 그림 · 글자 판(ㅁ) · 소리째(말풍선 · 목록은 뺀다)
export const SceneBare: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1f2433' }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} />
    <Sequence from={-fr(SCENE_FROM)} layout="none">
      {TILES.map((t, i) => <Tile key={i} t={t} />)}
    </Sequence>
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

export const Film: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1f2433' }}>
    <Cuts />
    <글층 />
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

// 표지 — 다문 입술(s3) 위에 큰 ㅁ과 머리 글
// 굽기: npx remotion still src/index.ts e56-cover ../게시/01-youtube-en/cover.png --frame=0
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1f2433' }}>
    <Img src={staticFile('still/s3.jpg')} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
    <div style={{ position: 'absolute', left: 50, right: 50, top: 290, textAlign: 'center' }}>
      <div style={{ display: 'inline-block', background: PAPER, border: `7px solid ${INK}`, borderRadius: 40, padding: '16px 46px 20px', boxShadow: '0 12px 30px rgba(0,0,0,0.35)' }}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 72, color: INK, lineHeight: 1.14 }}>5 Korean letters</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 72, color: MEAN, lineHeight: 1.14 }}>= MOUTH shapes</div>
      </div>
    </div>
    <div style={{ position: 'absolute', left: 540 - 360, top: 1300 - 223, width: 720, textAlign: 'center' }}>
      <span style={{ fontFamily: KO, fontWeight: 900, fontSize: 360, color: KEY, lineHeight: 1, textShadow: `${테두리(13)}, 0 0 60px rgba(255,216,74,0.8)` }}>ㅁ</span>
    </div>
  </AbsoluteFill>
);
