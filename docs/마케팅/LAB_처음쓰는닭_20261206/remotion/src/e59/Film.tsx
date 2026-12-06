// LAB 영어 E59 「처음 쓰는 닭」 — E56 「ㄱ ㄴ ㅁ ㅅ ㅇ」 Film.tsx의 칸 깔기(천천히 다가감 · 흔들림)와 말풍선을 가져오고,
// 이 편만의 층(공책에 긋는 「닭」 획과 연필 · 받침 빛 · 튀어나옴 번쩍임 · 종이 띠 머리 글 · 이름표 · 전단 이름표 「닭갈비 → 달갈비」)을 더했다.
// 정지 그림 판(public/still — git 밖): Flow를 못 써 영상 샷이 없다. 받은 영상(public/vid/<칸>.mp4)이 생기면 그 칸은 영상으로 깐다.
// 말풍선은 본보기 「온전한 말풍선」(lab-lettering · 표정먼저 0.3초).
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { PEN } from '../lib/편서체';
import { CUTS, Cut, FILM, FPS, fr, HEAD, MENU10, SAYS, SCENE_FROM, SCENE_TO, SFX, STROKES, TAGS, VO, WRITE_DONE } from './data';
import type { 칸글자, 번쩍, 이름표, 획 } from './data';
import { 말풍선 } from './말풍선';

export { FPS };
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const INK = '#2B1B12';
const PAPER = '#FFF8EC';
const MEAN = '#2F4BA0';
const KEY = '#FFD84A';
const GRAPHITE = '#34302E';
const MENU_RED = '#B3261E';
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });

const 받은샷 = new Set(getStaticFiles().map((f) => f.name));

// 획 하나의 길이(칸 0~1 좌표 × 칸 크기)
const 길이 = (p: [number, number][], w: number, h: number) => {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += Math.hypot((p[i][0] - p[i - 1][0]) * w, (p[i][1] - p[i - 1][1]) * h);
  return s;
};
// 획을 k(0~1)만큼 그은 끝점
const 끝점 = (p: [number, number][], w: number, h: number, k: number): [number, number] => {
  const L = 길이(p, w, h) * k;
  let acc = 0;
  for (let i = 1; i < p.length; i++) {
    const seg = Math.hypot((p[i][0] - p[i - 1][0]) * w, (p[i][1] - p[i - 1][1]) * h);
    if (acc + seg >= L) {
      const u = seg ? (L - acc) / seg : 0;
      return [(p[i - 1][0] + (p[i][0] - p[i - 1][0]) * u) * w, (p[i - 1][1] + (p[i][1] - p[i - 1][1]) * u) * h];
    }
    acc += seg;
  }
  const z = p[p.length - 1];
  return [z[0] * w, z[1] * h];
};

// 공책의 「닭」 — 그림 좌표 칸 안에 연필 획으로(쓰기 칸은 획순대로 그어지고, 다 쓰면 받침 빛)
const Word: React.FC<{ c: Cut; g: 칸글자 }> = ({ c, g }) => {
  const frame = useCurrentFrame();
  const t = c.at + frame / FPS;
  const [bx, by, bw, bh] = g.box;
  const sw = Math.max(5, bw * 0.05);
  const 빛 = 0.65 + 0.35 * Math.sin(t * 8);
  const 빛켬 = g.쓰기 ? interpolate(t, [WRITE_DONE, WRITE_DONE + 0.25], [0, 1], clamp) : 1;
  const d = (s: 획) => s.p.map(([x, y], i) => `${i ? 'L' : 'M'} ${(bx + x * bw).toFixed(1)} ${(by + y * bh).toFixed(1)}`).join(' ');
  return (
    <svg viewBox="0 0 1080 1920" style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', overflow: 'visible' }}>
      {STROKES.map((s, i) => {
        const 가림 = g.가림?.includes(s.자모 as 'ㄹ');
        if (가림 && !g.지움) return null;
        // 지움 — 그때까지는 온전히, 지우는 동안 흔들리며 옅어져 사라진다
        const 지움k = 가림 && g.지움 ? interpolate(t, [g.지움.at, g.지움.at + g.지움.dur], [0, 1], clamp) : 0;
        const k = g.쓰기 ? interpolate(t, [s.at, s.at + s.dur], [0, 1], clamp) : 1;
        if (k <= 0) return null;
        const glow = g.빛?.includes(s.자모 as 'ㄹ' | 'ㄱ') ? 빛켬 : 0;
        return (
          <g key={i}>
            {glow > 0 ? (
              <path d={d(s)} pathLength={1} fill="none" stroke={KEY} strokeWidth={sw * 2.6} strokeLinecap="round" strokeLinejoin="round" opacity={0.55 * glow} style={{ filter: `drop-shadow(0 0 ${Math.round(sw * 1.6 * 빛)}px rgba(255,216,74,0.95))` }} />
            ) : null}
            <path d={d(s)} pathLength={1} fill="none" stroke={GRAPHITE} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={1} strokeDashoffset={1 - k} opacity={0.93 * (1 - 0.72 * 지움k)} transform={지움k > 0 ? `translate(${(Math.sin(t * 70) * 5).toFixed(1)} 0)` : undefined} />
          </g>
        );
      })}
      {g.지움 && t >= g.지움.at && t < g.지움.at + g.지움.dur + 0.5
        ? [0, 1, 2, 3, 4, 5].map((i) => {
            const w = g.지움!;
            const u = interpolate(t, [w.at + i * 0.05, w.at + w.dur + 0.45], [0, 1], clamp);
            const x = bx + bw * (0.18 + 0.05 * i);
            const y = by + bh * (0.9 + u * 0.35);
            return <rect key={`c${i}`} x={x} y={y} width={10} height={8} rx={3} fill="#E89AA8" opacity={1 - u} />;
          })
        : null}
    </svg>
  );
};

// 연필 — 첫 칸에서 긋는 획의 끝을 따라간다(그림 좌표). 그림은 왼쪽 위가 연필 끝(E29 pencil.png)
const PENCIL_SCALE = 0.3;
const Pencil: React.FC<{ c: Cut; g: 칸글자 }> = ({ c, g }) => {
  const frame = useCurrentFrame();
  const t = c.at + frame / FPS;
  const [bx, by, bw, bh] = g.box;
  const 첫 = STROKES[0];
  const 끝 = STROKES[STROKES.length - 1];
  let tip: [number, number];
  let down = 0;
  const 들어옴 = 첫.at - 0.2;
  if (t < 첫.at) {
    const a = 끝점(첫.p, bw, bh, 0);
    const u = interpolate(t, [들어옴, 첫.at], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
    tip = [bx + a[0] + (1 - u) * 220, by + a[1] + (1 - u) * 260];
  } else if (t >= 끝.at + 끝.dur) {
    const a = 끝점(끝.p, bw, bh, 1);
    const u = interpolate(t, [끝.at + 끝.dur, 끝.at + 끝.dur + 0.35], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });
    tip = [bx + a[0] + u * 260, by + a[1] + u * 300];
    if (u >= 1) return null;
  } else {
    let cur = STROKES[0];
    let k = 0;
    for (let i = 0; i < STROKES.length; i++) {
      const s = STROKES[i];
      if (t >= s.at) {
        cur = s;
        k = interpolate(t, [s.at, s.at + s.dur], [0, 1], clamp);
      }
    }
    // 획 사이에서는 다음 획 시작으로 들어 옮긴다
    const 다음 = STROKES[STROKES.indexOf(cur) + 1];
    if (k >= 1 && 다음) {
      const a = 끝점(cur.p, bw, bh, 1);
      const b = 끝점(다음.p, bw, bh, 0);
      const u = interpolate(t, [cur.at + cur.dur, 다음.at], [0, 1], clamp);
      tip = [bx + a[0] + (b[0] - a[0]) * u, by + a[1] + (b[1] - a[1]) * u];
      down = 0;
    } else {
      const a = 끝점(cur.p, bw, bh, k);
      tip = [bx + a[0], by + a[1]];
      down = 1;
    }
  }
  const lift = (1 - down) * 10;
  return (
    <Img
      src={staticFile('img/pencil.png')}
      style={{ position: 'absolute', left: tip[0] - 3 * PENCIL_SCALE, top: tip[1] - 3 * PENCIL_SCALE - lift, width: 1072 * PENCIL_SCALE, height: 1061 * PENCIL_SCALE, filter: 'drop-shadow(10px 14px 10px rgba(0,0,0,0.35))' }}
    />
  );
};

// 번쩍임 — 튀어나오는 것 위를 크림빛으로 덮었다가 터지듯 걷는다(칸 시작 = 튀어나오는 때)
const Flash: React.FC<{ c: Cut; f: 번쩍 }> = ({ c, f }) => {
  const frame = useCurrentFrame();
  const t = c.at + frame / FPS;
  const dur = f.dur ?? 0.28;
  if (t >= f.at + dur) return null;
  const k = interpolate(t, [f.at, f.at + dur], [0, 1], { ...clamp, easing: Easing.out(Easing.quad) });
  const r = f.r * (0.7 + 0.9 * k);
  return (
    <div
      style={{
        position: 'absolute', left: f.x - r, top: f.y - r, width: r * 2, height: r * 2, borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(255,250,232,1) 0%, rgba(255,243,200,0.92) 38%, rgba(255,232,150,0.45) 62%, rgba(255,232,150,0) 74%)',
        opacity: 1 - k * k,
      }}
    />
  );
};

// 솟아오름 — 오려 낸 것(닭)이 공책 위 끝(clipY) 뒤에서 튀어 올라 제자리에 선다. 앞 그림(pre)이 깔린 동안만 — 그 뒤는 본 그림에 같은 자리로 있다
const Rise: React.FC<{ c: Cut }> = ({ c }) => {
  const frame = useCurrentFrame();
  const t = c.at + frame / FPS;
  const r = c.rise!;
  const 끝 = c.pre ? c.pre.until : c.at + c.len;
  // 까딱 — 배우는 말 둘째 번(「닥.」)에 닭이 제자리에서 한 번 튄다
  if (r.hop != null && t >= r.hop && t < r.hop + 0.45) {
    const u = (t - r.hop) / 0.45;
    const up = Math.sin(u * Math.PI) * 26;
    const sq = 1 - 0.06 * Math.sin(u * Math.PI * 2);
    return (
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920 }}>
        <Img src={staticFile(r.src)} style={{ position: 'absolute', left: r.x, top: r.y - up, width: r.w, height: r.h, transform: `scaleY(${sq})`, transformOrigin: '50% 100%' }} />
      </div>
    );
  }
  if (t < r.at || t >= 끝) return null;
  const k = interpolate(t, [r.at, r.at + 0.26], [0, 1], { ...clamp, easing: Easing.out(Easing.back(2.0)) });
  const dy = (1 - k) * (r.h * 0.95);
  const 눌림 = interpolate(t, [r.at + 0.26, r.at + 0.32, r.at + 0.4], [1, 0.92, 1], clamp);
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: r.clipY, overflow: 'hidden' }}>
      <Img src={staticFile(r.src)} style={{ position: 'absolute', left: r.x, top: r.y + dy, width: r.w, height: r.h, transform: `scaleY(${눌림})`, transformOrigin: '50% 100%' }} />
    </div>
  );
};

const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  let z = interpolate(t, [0, c.len], [c.z0 ?? 1, c.z1 ?? 1.08], { ...clamp, easing: Easing.inOut(Easing.quad) });
  // 튐 — 튀어나오는 칸의 첫 0.3초에 화면이 확 다가갔다 돌아온다
  if (c.punch != null) {
    const p = t - (c.punch - c.at);
    if (p >= 0 && p < 0.35) z *= 1 + 0.07 * Math.sin((p / 0.35) * Math.PI);
  }
  const sk = c.shake != null ? c.shake - c.at : null;
  const dx = sk != null && t >= sk && t < sk + 0.4 ? Math.sin(t * 70) * 10 * (1 - (t - sk) / 0.4) : 0;
  const vid = `vid/${c.img}.mp4`;
  return (
    <AbsoluteFill style={{ transform: `translateX(${dx}px) scale(${z})`, transformOrigin: `${c.ox ?? 50}% ${c.oy ?? 50}%` }}>
      {c.pre && c.at + t < c.pre.until ? (
        <Img src={staticFile(`still/${c.pre.img}.jpg`)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : 받은샷.has(vid) ? (
        <OffthreadVideo src={staticFile(vid)} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        <Img src={staticFile(`still/${c.img}.jpg`)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      )}
      {c.글자 ? <Word c={c} g={c.글자} /> : null}
      {c.글자?.쓰기 ? <Pencil c={c} g={c.글자} /> : null}
      {c.img === 's10' || c.img === 's10e' ? <Menu10 c={c} /> : null}
      {c.rise ? <Rise c={c} /> : null}
      {c.flash ? <Flash c={c} f={c.flash} /> : null}
    </AbsoluteFill>
  );
};

const Cuts: React.FC<{ from?: number; to?: number }> = ({ from = 0, to = FILM }) => (
  <>
    {CUTS.filter((c) => c.at < to && c.at + c.len > from).map((c, i) => {
      const 시작 = Math.max(c.at, from);
      return (
        <Sequence key={i} from={fr(시작 - from)} durationInFrames={fr(c.at + c.len - 시작)} layout="none">
          <Sequence from={-fr(시작 - c.at)} layout="none">
            <CutLayer c={c} />
          </Sequence>
        </Sequence>
      );
    })}
  </>
);

// 9칸 전단 이름표는 뺐다 — 몽글 몸 아랫자락에 붙어 보였다(12-06 최종 확인 P2-3). 위 이름표 「닭갈비 = spicy chicken dish」가 맡는다

// 전단 이름표 — 10칸은 크게(전단 위 여백, s10 · s10e 같은 구도). 글은 「닭갈비」 한 덩어리로 두고, 지우개가 「닭」의 받침 ㄱ 자리만
// 전단 여백 색으로 지운다 — ㄱ을 지우면 실제로 「달」이 남는다(12-06 화면 글 검사: 「닭」 · 「달」을 따로 그리면 0.4초 글 · 낱말 「갈비」가 따로 셈)
const Menu10: React.FC<{ c: Cut }> = ({ c }) => {
  const frame = useCurrentFrame();
  const t = c.at + frame / FPS;
  if (t < MENU10.at) return null;
  const p = interpolate(t, [MENU10.at, MENU10.at + 0.2], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });
  const s = MENU10.size;
  const e = MENU10.지우개;
  // 지우개 길: 0.12초에 ㄱ 자리로 내려가 0.18초 문지르고 0.1초에 돌아온다(최종 확인 P2-1 — 지우개 닿은 자리와 지워진 자리를 맞춤)
  const 내림 = interpolate(t, [MENU10.rub, MENU10.rub + 0.12, MENU10.done - 0.1, MENU10.done], [0, 1, 1, 0], { ...clamp, easing: Easing.inOut(Easing.quad) });
  const 문지름 = t > MENU10.rub + 0.12 && t < MENU10.done - 0.1 ? Math.sin(t * 55) * 12 : 0;
  const 지움 = t >= (MENU10.rub + MENU10.done) / 2; // 지우개가 ㄱ 위에 있는 동안 「닭」 → 「달」
  const 글자 = { fontFamily: KO, fontWeight: 900, fontSize: s, color: MENU_RED, lineHeight: 1, whiteSpace: 'nowrap', letterSpacing: s * 0.04 } as const;
  return (
    <>
      <div style={{ position: 'absolute', left: MENU10.x - 300, top: MENU10.y - s * 0.6, width: 600, display: 'flex', justifyContent: 'center', transform: `scale(${0.7 + 0.3 * p})`, opacity: Math.min(1, p * 1.5) }}>
        <div style={{ position: 'relative', display: 'inline-block' }}>
          <span style={글자}>닭갈비</span>
          {지움 ? (
            <>
              <div style={{ position: 'absolute', left: -s * 0.04, top: -s * 0.02, width: s * 1.06, height: s * 1.06, background: MENU10.바탕, borderRadius: s * 0.1, boxShadow: `0 0 ${Math.round(s * 0.05)}px ${Math.round(s * 0.03)}px ${MENU10.바탕}` }} />
              <span style={{ ...글자, position: 'absolute', left: 0, top: 0 }}>달</span>
            </>
          ) : null}
          {/* 지운 자리 노란 빛 · 지우개 가루 */}
          {t >= MENU10.rub && t < MENU10.done + 0.45 ? (
            <div style={{ position: 'absolute', left: s * 0.5, top: s * 0.5, width: s * 0.5, height: s * 0.5, borderRadius: '50%', background: 'radial-gradient(circle, rgba(255,226,120,0.75) 0%, rgba(255,226,120,0) 70%)', opacity: interpolate(t, [MENU10.rub, MENU10.done, MENU10.done + 0.45], [0, 1, 0], clamp) }} />
          ) : null}
          {[0, 1, 2, 3, 4, 5, 6].map((i) => {
            if (t < MENU10.rub || t > MENU10.done + 0.5) return null;
            const u = interpolate(t, [MENU10.rub + i * 0.05, MENU10.done + 0.4], [0, 1], clamp);
            return <span key={i} style={{ position: 'absolute', left: s * (0.45 + 0.08 * i), top: s * (0.95 + u * 0.45), width: 10, height: 8, borderRadius: 3, background: '#E89AA8', opacity: 1 - u }} />;
          })}
        </div>
      </div>
      {/* 지우개 — 제자리 가리개 위에 오려 낸 지우개를 그 길로 옮긴다 */}
      {내림 > 0 ? <Img src={staticFile(e.가리개)} style={{ position: 'absolute', left: e.x, top: e.y, width: e.w, height: e.h, opacity: Math.min(1, 내림 * 3) }} /> : null}
      {내림 > 0 ? <Img src={staticFile(e.src)} style={{ position: 'absolute', left: e.x + e.dx * 내림 + 문지름, top: e.y + e.dy * 내림, width: e.w, height: e.h, filter: 'drop-shadow(4px 8px 6px rgba(0,0,0,0.25))' }} /> : null}
    </>
  );
};

// 종이 띠 머리 글 — 연필 손글씨(첫 칸)
const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 75, width: 835, top: 290, display: 'flex', justifyContent: 'center', opacity: o, transform: `rotate(-2deg) scale(${0.92 + 0.08 * p})` }}>
      <div style={{ background: '#FBF4E4', borderRadius: 10, padding: '12px 30px 16px', boxShadow: '0 10px 24px rgba(0,0,0,0.35)', backgroundImage: 'linear-gradient(transparent 92%, rgba(120,160,220,0.35) 92%)', backgroundSize: '100% 74px', textAlign: 'center' }}>
        <div style={{ fontFamily: PEN, fontSize: 72, color: GRAPHITE, lineHeight: 1.0, whiteSpace: 'nowrap' }}>
          {HEAD.l1.split('닭')[0]}
          <span style={{ fontFamily: KO, fontWeight: 900, fontSize: 84, color: INK }}>닭</span>
          {HEAD.l1.split('닭')[1]}
        </div>
        <div style={{ fontFamily: PEN, fontSize: 72, color: GRAPHITE, lineHeight: 1.0, whiteSpace: 'nowrap' }}>{HEAD.l2}</div>
      </div>
    </div>
  );
};

// 이름표 — 한글 크게 · 영어 한 줄
const Tag: React.FC<{ w: 이름표 }> = ({ w }) => {
  const frame = useCurrentFrame();
  if (frame < fr(w.at) || frame >= fr(w.to)) return null;
  const p = pop(frame, w.at);
  const o = interpolate(frame, [fr(w.to) - 4, fr(w.to)], [1, 0], clamp);
  const s = w.size ?? 72;
  return (
    <div style={{ position: 'absolute', left: Math.max(65, Math.min(920 - 855, w.x - 427)), width: 855, top: w.y - s, display: 'flex', justifyContent: w.x < 400 ? 'flex-start' : 'center', opacity: Math.min(1, p * 1.5) * o, transform: `scale(${0.85 + 0.15 * p})` }}>
      <div style={{ background: PAPER, border: `5px solid ${INK}`, borderRadius: 26, padding: '6px 28px 10px', boxShadow: '0 8px 20px rgba(0,0,0,0.32)', textAlign: 'center' }}>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: s, color: INK, lineHeight: 1.12 }}>{w.ko}</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: Math.max(48, s * 0.72), color: MEAN, lineHeight: 1.1 }}>{w.en}</div>
      </div>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.16 * interpolate(i, [fr(to - from) - 18, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
    {VO.filter(([t]) => t >= from - 0.01 && t < to).map(([t, v, vol]) => (
      <Sequence key={v} from={fr(t - from)} layout="none">
        <Audio src={staticFile(`vo/${v}.wav`)} volume={MASTER * (vol ?? 1)} />
      </Sequence>
    ))}
    {SFX.filter(([t]) => t >= from - 0.01 && t < to).map(([t, f, v, len]) => (
      <Sequence key={`${t}-${f}`} from={fr(t - from)} durationInFrames={len ? fr(len) : undefined} layout="none">
        <Audio src={staticFile(`sfx/${f}`)} volume={(i) => v * MASTER * (len ? interpolate(i, [fr(len) - 4, fr(len)], [1, 0], clamp) : 1)} />
      </Sequence>
    ))}
  </>
);

const 글층: React.FC = () => (
  <>
    <Head />
    {TAGS.map((w, i) => <Tag key={i} w={w} />)}
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
  </>
);

// 한 장면 먼저(장면 심사) — 그 장면의 그림 · 공책 글씨 · 소리째(말풍선 · 이름표는 뺀다)
export const SceneBare: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1f2433' }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} />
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

// 표지 — 닭이 튀어나온 공책(s7) 위에 종이 띠 머리 글
// 굽기: npx remotion still src/index.ts e59-cover ../게시/01-youtube-en/cover.png --frame=0
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1f2433' }}>
    <Img src={staticFile('still/s7.jpg')} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scale(1.08)', transformOrigin: '50% 0%' }} />
    {/* 공책 칸(s7 426~694 · 856~1114, 1.08배)에 연필색 「닭」 — 받침 두 글자에 노란 빛 */}
    <div style={{ position: 'absolute', left: 562 - 160, top: 1063 - 150, width: 320, textAlign: 'center', fontFamily: KO, fontWeight: 700, fontSize: 230, lineHeight: 1.1, color: GRAPHITE, opacity: 0.92, textShadow: '0 0 18px rgba(255,216,74,0.55)' }}>닭</div>
    <div style={{ position: 'absolute', left: 75, width: 835, top: 276, display: 'flex', justifyContent: 'center', transform: 'rotate(-2deg)' }}>
      <div style={{ background: '#FBF4E4', borderRadius: 12, padding: '10px 36px 14px', boxShadow: '0 12px 28px rgba(0,0,0,0.38)', textAlign: 'center' }}>
        <div style={{ fontFamily: PEN, fontSize: 84, color: GRAPHITE, lineHeight: 1.0, whiteSpace: 'nowrap' }}>POV: your first <span style={{ fontFamily: KO, fontWeight: 900, fontSize: 88, color: INK }}>닭</span></div>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 52, color: MEAN, lineHeight: 1.15, marginTop: 4, whiteSpace: 'nowrap' }}>TWO letters at the bottom?!</div>
      </div>
    </div>
  </AbsoluteFill>
);
