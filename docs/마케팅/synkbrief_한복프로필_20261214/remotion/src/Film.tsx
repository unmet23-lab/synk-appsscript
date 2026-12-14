// synkbrief B101 「패딩 셀카 한 장 — 새해 프로필은 한복으로」 본편 — 수요 장부 synkbrief 2(셀카 한 장으로 새해 프로필 사진을 바꾸는 한 가지 일).
// 12-04 개편 축 ① 1초 시각 전후: 0.2초부터 형광등 밑 패딩 셀카 위로 선이 밀려 가며 같은 얼굴 한복 사진이 드러난다(소리 없이도 읽힌다).
// 결(장부 머리말 「화면 결」): 받은 사진(판)을 아래에 두고 위에는 그늘 위 큰 글자. 큰 글자가 곧 말이다. 검정 · 흰 + 버터 한 곳, SUIT 하나.
// 색 꼬리표 · 스티커 · 번호 동그라미 · 색 띠 · 색 상자 · 말풍선은 더하지 않는다(「어디 사진관이야?」도 말풍선이 아니라 큰 글).
// 사진은 모두 2026-12-14 GPT 그림 실험 그대로다(손으로 고친 곳 없음 — 크기만). 셀카는 PULSE 모델 F08 윤슬로 구운 예시.
// 본보기: synkbrief_안경테_20261211(B95)의 사진 구도 · 선 밀기 · 큰 글 · 자료 안내 부품. 끝 2.2초는 고정 엔딩(lib/Ending.tsx).
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { KO } from './lib/fonts';
import { Ending } from './lib/Ending';
import { S, VO, TAGS, LINES, SOUNDS, BGM, FPS, CTA_FROM, END_FROM, TOTAL, SCENE, SCENE_DUR } from './timeline';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
const EASE_IO = Easing.bezier(0.65, 0, 0.35, 1);
const sec = (s: number) => Math.round(s * FPS);
const BG = 'rgb(12,12,12)';
const SHADE = '10,10,10';
const INK = '#0A0A0A';
const BUTTER = '#F5C445';
const X = 84;
const TEXT_TOP = 332;
const TAG_TOP = 286;
const MASTER = 0.8;
const img = (n: string) => staticFile(`img/${n}.png`);
const TOP_SHADE = (h: number) => `linear-gradient(to bottom, rgba(${SHADE},0.95) 0px, rgba(${SHADE},0.9) 560px, rgba(${SHADE},0.55) ${Math.round(560 + (h - 560) * 0.5)}px, rgba(${SHADE},0) ${h}px)`;
const TopShade: React.FC<{ h?: number }> = ({ h = 760 }) => <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: h, background: TOP_SHADE(h), zIndex: 3 }} />;

// ── 사진(1080 × 1620 — 보낸 셀카 · 받은 사진 셋이 같은 크기 · 같은 얼굴 자리) — 사진 점 (px, py)를 화면 (sx, sy)에 배율 k로 ──
const PW = 1080;
const PH = 1620;
type View = { k: number; px: number; py: number; sx: number; sy: number };
// 사진을 200px 내려 얼굴이 큰 글 아래에 오게 한다 — 아래 200px(옷 끝)은 화면 밖
const LOW: View = { k: 1, px: 540, py: PH / 2, sx: 540, sy: 300 + PH / 2 + 200 };
// 얼굴 가까이(얼굴 · 깃 · 고름이 화면 가운데) — 「세 번 해 봐도」 견줌
const FACEV: View = { k: 1.32, px: 540, py: 820, sx: 540, sy: 1240 };
// 끝 3초 — 같은 전후를 더 크게
const BIGV: View = { k: 1.16, px: 540, py: 860, sx: 540, sy: 1260 };
const drifted = (v: View, f: number, d = 0.02): View => ({ ...v, k: v.k * (1 + (f / FPS) * d) });
const PhotoAt: React.FC<{ n: string; v: View; clip?: string }> = ({ n, v, clip }) => (
  <Img src={img(n)} style={{ position: 'absolute', left: v.sx - v.px * v.k, top: v.sy - v.py * v.k, width: PW * v.k, height: PH * v.k, clipPath: clip }} />
);

// 사진 윗변을 바탕색으로 녹인다(그늘 안에서 딱딱한 가로 선이 보이지 않게)
const PhotoEdge: React.FC<{ v: View }> = ({ v }) => {
  const top = v.sy - v.py * v.k;
  if (top <= 0) return null;
  return <div style={{ position: 'absolute', left: 0, top: top - 2, width: 1080, height: 220, background: `linear-gradient(to bottom, ${BG} 0px, rgba(12,12,12,0) 220px)`, zIndex: 2 }} />;
};

// 선 밀기 — a를 깔고, sweep 동안 왼쪽부터 b가 드러난다(같은 구도 · 같은 얼굴 자리). jolt가 있으면 그때 화면이 한 번 흔들린다
const Sweep: React.FC<{ from: number; a: string; b: string; sweep: [number, number]; v: View; drift?: number; pop?: boolean; jolt?: number; punch?: number[] }> = ({ from, a, b, sweep, v, drift = 0.02, pop = false, jolt, punch = [] }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const z0 = pop ? interpolate(f, [0, 8], [1.035, 1], { ...clamp, easing: EASE_OUT }) : 1;
  // 박 — 말의 둘째 마디에 맞춰 한 번 다가간다(사진이 멎어 보이지 않게)
  const z = punch.reduce((m, x) => m * interpolate(t, [x - 0.02, x + 0.14, x + 0.9], [1, 1.06, 1.04], { ...clamp, easing: EASE_OUT }), z0);
  const dv = drifted({ ...v, k: v.k * z }, f, drift);
  const p = interpolate(t, sweep, [0, 1], { ...clamp, easing: EASE_IO });
  const L = dv.sx - dv.px * dv.k;
  const xLine = Math.round(1080 * p);
  const j = jolt === undefined ? 0 : interpolate(t, [jolt - 0.02, jolt + 0.06, jolt + 0.22], [0, 1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden', transform: `translateX(${j * 8}px)` }}>
      <PhotoAt n={a} v={dv} />
      {p > 0 ? <PhotoAt n={b} v={dv} clip={p < 1 ? `inset(0 ${Math.max(0, PW * dv.k - (xLine - L))}px 0 0)` : undefined} /> : null}
      <PhotoEdge v={dv} />
      {p > 0 && p < 1 ? <div style={{ position: 'absolute', left: xLine - 4, top: 600, width: 8, height: 1320, background: 'rgba(255,255,255,0.92)' }} /> : null}
      <TopShade />
    </AbsoluteFill>
  );
};

// 보낸 셀카 — 휴대폰 사진 한 장 크기의 카드로 들어와 얼굴 가까이까지 다가가고(박마다 크기가 바뀐다), 「느낌으로」 뒤 선이 밀려 받은 사진(r3)
const SentGrow: React.FC<{ from: number; sweep: [number, number] }> = ({ from, sweep }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const g = interpolate(t, [from, from + 3.4], [0, 1], { ...clamp, easing: Easing.bezier(0.3, 0.2, 0.5, 1) });
  const enter = interpolate(f, [0, 9], [0, 1], { ...clamp, easing: EASE_OUT });
  const cw = interpolate(g, [0, 1], [640, 1080]);
  const ch = interpolate(g, [0, 1], [960, 1920]);
  const ctop = interpolate(g, [0, 1], [760, 0]) + (1 - enter) * 60;
  const rad = interpolate(g, [0, 1], [28, 0]);
  const rot = interpolate(g, [0, 1], [-2.2, 0]) * (1 - g);
  const k0 = 640 / PW;
  const v: View = drifted({ k: interpolate(g, [0, 1], [k0, FACEV.k]), px: 540, py: interpolate(g, [0, 1], [810, FACEV.py]), sx: 540, sy: interpolate(g, [0, 1], [1240, 1380]) + (1 - enter) * 60 }, Math.max(0, f - sec(3.4)), 0.05);
  const p = interpolate(t, sweep, [0, 1], { ...clamp, easing: EASE_IO });
  const L = v.sx - v.px * v.k;
  const xLine = Math.round(1080 * p);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: (1080 - cw) / 2, top: ctop, width: cw, height: ch, borderRadius: rad, overflow: 'hidden', opacity: enter, transform: `rotate(${rot}deg)`, transformOrigin: '540px 1240px' }}>
        <div style={{ position: 'absolute', left: -(1080 - cw) / 2, top: -ctop, width: 1080, height: 1920 }}>
          <PhotoAt n="before" v={v} />
          {p > 0 ? <PhotoAt n="r3" v={v} clip={p < 1 ? `inset(0 ${Math.max(0, PW * v.k - (xLine - L))}px 0 0)` : undefined} /> : null}
          {p > 0 && p < 1 ? <div style={{ position: 'absolute', left: xLine - 4, top: 600, width: 8, height: 1320, background: 'rgba(255,255,255,0.92)' }} /> : null}
          {g > 0.6 ? <div style={{ opacity: (g - 0.6) / 0.4 }}><PhotoEdge v={v} /></div> : null}
        </div>
      </div>
      <TopShade />
    </AbsoluteFill>
  );
};

// 세 번 해 봐도 — 받은 사진 셋이 박마다 한 장씩 나란히 서고, 끝 박에 세 눈높이를 잇는 선이 지나간다(같은 얼굴)
const Triptych: React.FC<{ from: number; at: number[]; line: number }> = ({ from, at, line }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const names = ['r1', 'r2', 'r3'];
  const M = 24;
  const GAP = 12;
  const W = (1080 - 2 * M - 2 * GAP) / 3;
  const TOP = 690;
  const H = 1060;
  const k = 0.74;
  const cy = TOP + 470;
  const lp = interpolate(t, [line, line + 0.5], [0, 1], { ...clamp, easing: EASE_IO });
  const eyeY = cy + (640 - 700) * k;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      {names.map((n, i) => {
        const a = interpolate(t, [at[i] - 0.02, at[i] + 0.22], [0, 1], { ...clamp, easing: EASE_OUT });
        const kk = k * (1 + Math.max(0, t - at[i]) * 0.09) * (1.06 - 0.06 * a);
        const dy = Math.max(0, t - at[i]) * 26 * (i % 2 === 0 ? 1 : -1);
        const left = M + i * (W + GAP);
        return (
          <div key={n} style={{ position: 'absolute', left, top: TOP + (1 - a) * 70, width: W, height: H, overflow: 'hidden', borderRadius: 14, opacity: a }}>
            <Img src={img(n)} style={{ position: 'absolute', left: W / 2 - 540 * kk, top: cy - TOP - 700 * kk + dy, width: PW * kk, height: PH * kk }} />
          </div>
        );
      })}
      {lp > 0 ? <div style={{ position: 'absolute', left: M, top: eyeY - 2, width: (1080 - 2 * M) * lp, height: 4, background: 'rgba(255,255,255,0.9)' }} /> : null}
      <TopShade h={680} />
    </AbsoluteFill>
  );
};

// 반전 앞 — 바꾼 프로필(동그란 사진)이 화면 가득까지 커진 뒤 「사실은」에 선이 밀려 원래 사무실 셀카
const ProfileGrow: React.FC<{ from: number; grow: [number, number]; children: React.ReactNode }> = ({ from, grow, children }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const r = interpolate(t, grow, [330, 1500], { ...clamp, easing: Easing.bezier(0.33, 0.5, 0.45, 1) });
  return (
    <AbsoluteFill style={{ background: BG }}>
      <AbsoluteFill style={{ clipPath: `circle(${r}px at 540px 1200px)` }}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};

// 자료 안내 속 전후 한 장 — 0.4~1.2초 패딩 셀카 → 한복, 2.0~2.8초 다시 패딩 셀카(선이 오간다)
const CtaSweep: React.FC<{ f: number; style: React.CSSProperties }> = ({ f, style }) => {
  const t = f / FPS;
  const W = 912;
  const H = 700;
  const k = (W / PW) * 1.25;
  const cy = 760;
  const p1 = interpolate(t, [0.4, 1.2], [0, 1], { ...clamp, easing: EASE_IO });
  const p2 = interpolate(t, [2.0, 2.8], [0, 1], { ...clamp, easing: EASE_IO });
  const back = p2 > 0;
  const x = Math.round(W * (back ? p2 : p1));
  const moving = (p1 > 0 && p1 < 1) || (p2 > 0 && p2 < 1);
  const im: React.CSSProperties = { position: 'absolute', left: W / 2 - 540 * k, top: H / 2 - cy * k, width: PW * k, height: PH * k };
  return (
    <div style={{ position: 'absolute', left: 84, width: W, height: H, overflow: 'hidden', borderRadius: 18, ...style }}>
      <Img src={img(back ? 'r2' : 'before')} style={im} />
      <Img src={img(back ? 'before' : 'r2')} style={{ ...im, clipPath: `inset(0 ${W - x}px 0 0)` }} />
      {moving ? <div style={{ position: 'absolute', left: x - 4, top: 0, width: 8, height: H, background: 'rgba(255,255,255,0.92)' }} /> : null}
    </div>
  );
};

// 자료 안내 — 엔딩과 같은 검정 · 머리 줄 · 글자 자리. @synkbrief는 키워드 DM이 없어 「영상 아래 글」로 안내한다
const CTA_PROMPT = ['“얼굴은 그대로, 옷만 한복으로.', '새해 사진관 느낌으로.”'];
const CtaPart: React.FC = () => {
  const f = useCurrentFrame();
  const rise = (from: number) => {
    const p = interpolate(f, [from, from + 9], [0, 1], { ...clamp, easing: Easing.bezier(0.22, 1, 0.36, 1) });
    return { opacity: p, transform: `translateY(${(1 - p) * 20}px)` };
  };
  const line = (top: number, size: number, extra: React.CSSProperties = {}): React.CSSProperties => ({ position: 'absolute', left: 84, top, margin: 0, fontFamily: KO, fontSize: size, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.1, whiteSpace: 'nowrap', color: '#fff', ...extra });
  const enter = interpolate(f, [0, 6], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: INK, opacity: enter }}>
      <p style={{ position: 'absolute', left: 84, top: 292, margin: 0, fontFamily: KO, fontSize: 34, fontWeight: 700, letterSpacing: '0.01em', lineHeight: 1.2, whiteSpace: 'nowrap', color: '#fff' }}>
        SYNK 브리핑<span style={{ fontWeight: 500, opacity: 0.7, marginLeft: 16 }}>따라 하는 AI</span>
      </p>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + (f / FPS) * 0.02})`, transformOrigin: '84px 600px' }}>
        <div style={line(420, 84, rise(2))}>한 줄이랑 색 고르는 말,</div>
        <div style={line(420 + 96, 84, rise(8))}><span style={{ color: BUTTER }}>영상 아래 글</span>에</div>
        <div style={line(420 + 192, 84, rise(14))}>적어 뒀어요</div>
        <div style={{ ...line(740, 54, rise(18)), fontWeight: 700, lineHeight: 1.25, opacity: 0.95 * (rise(18).opacity as number) }}>{CTA_PROMPT.map((l, k) => <div key={k}>{l}</div>)}</div>
      </div>
      <CtaSweep f={f} style={{ ...rise(4), top: 930 }} />
    </AbsoluteFill>
  );
};

// 줄 안의 [ ] = 버터 글자
const rich = (l: string) =>
  l.split(/(\[[^\]]+\])/).map((p, k) => (p.startsWith('[') ? <span key={k} style={{ color: BUTTER }}>{p.slice(1, -1)}</span> : <React.Fragment key={k}>{p}</React.Fragment>));

// 큰 글자가 곧 말 — 첫 줄은 구성 첫 프레임부터 서 있고, 다음 줄부터 28px 올라오며 뜬다
const BigBlock: React.FC<{ lines: string[]; at: number[]; size: number; from: number }> = ({ lines, at, size, from }) => {
  const f = useCurrentFrame();
  const first = sec(from);
  return (
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: size, letterSpacing: '-0.045em', lineHeight: size >= 104 ? 1.1 : 1.16, color: '#fff', whiteSpace: 'nowrap', textShadow: '0 2px 18px rgba(0,0,0,0.45)', zIndex: 5 }}>
      {lines.map((s, k) => {
        const a = sec(at[k]);
        const p = a <= first ? 1 : interpolate(f, [a - 2, a + 4], [0, 1], { ...clamp, easing: EASE_OUT });
        return <div key={k} style={{ opacity: p, transform: `translateY(${(1 - p) * 28}px)` }}>{rich(s)}</div>;
      })}
    </div>
  );
};
const Big: React.FC = () => {
  const f = useCurrentFrame();
  const l = LINES.find((x) => f >= sec(x.from) && f < sec(x.to));
  return l ? <BigBlock lines={l.lines} at={l.at} size={l.size} from={l.from} /> : null;
};

const TagLine: React.FC<{ b: string; i: string; top?: number }> = ({ b, i, top = TAG_TOP }) => (
  <div style={{ position: 'absolute', left: X, top, fontFamily: KO, fontWeight: 700, fontSize: 40, letterSpacing: '0.01em', lineHeight: 1.2, color: '#fff', whiteSpace: 'nowrap', textShadow: '0 1px 5px rgba(0,0,0,0.6)', zIndex: 5 }}>
    {b}
    <span style={{ display: 'inline-block', width: 2, height: 30, margin: '0 20px', background: 'rgba(255,255,255,0.42)', verticalAlign: '-3px' }} />
    <span style={{ fontWeight: 500, opacity: 0.74 }}>{i}</span>
  </div>
);
const Tag: React.FC = () => {
  const f = useCurrentFrame();
  const g = TAGS.find((x) => f >= sec(x.from) && f < sec(x.to));
  return g ? <TagLine b={g.b} i={g.i} /> : null;
};

const Sound: React.FC = () => (
  <>
    <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, BGM.t.map(sec), BGM.v, clamp) * MASTER} />
    {VO.map((o, i) => (
      <Sequence key={i} from={sec(o.t)}>
        <Audio src={staticFile(`vo/${o.id}.wav`)} volume={MASTER} />
      </Sequence>
    ))}
    {SOUNDS.map((s, i) => (
      <Sequence key={`s${i}`} from={Math.max(0, sec(s.t))} durationInFrames={45}><Audio src={staticFile(s.src)} volume={s.vol * MASTER} /></Sequence>
    ))}
  </>
);

const Seq: React.FC<{ a: number; b: number; children: React.ReactNode }> = ({ a, b, children }) => (
  <Sequence from={sec(a)} durationInFrames={sec(b) - sec(a)}>{children}</Sequence>
);

export const Film: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    {/* 훅 — 0프레임에 화면 가득 형광등 밑 패딩 셀카, 0.2초부터 같은 자리에서 선이 밀려 가며 한복 사진 */}
    <Seq a={S.a} b={S.b}><Sweep from={S.a} a="before" b="r2" sweep={S.aSweep} v={LOW} drift={0.06} punch={[S.aPunch]} /></Seq>
    {/* 보낸 셀카와 한 줄 → 「느낌으로」 뒤 받은 사진 */}
    <Seq a={S.b} b={S.c}><SentGrow from={S.b} sweep={S.bSweep} /></Seq>
    {/* 세 번 해 봐도 같은 얼굴 */}
    <Seq a={S.c} b={S.d}><Triptych from={S.c} at={S.cFlip.slice(0, 3).map(([x]) => x as number)} line={S.cFlip[3][0] as number} /></Seq>
    {/* 반전(원본 뼈대 7.2초 · 약 70% 자리) — 바꾼 프로필 위 「어디 사진관이야?」 → 「사실은」에 쿵, 선이 밀려 원래 사무실 셀카 */}
    <Seq a={S.d} b={S.g}><ProfileGrow from={S.d} grow={S.dGrow}><Sweep from={S.d} a="r2" b="before" sweep={S.dSweep} v={LOW} drift={0.06} jolt={S.dThud} punch={[S.dPunch]} /></ProfileGrow></Seq>
    {/* 끝 3초 — 가장 센 장면(패딩 셀카 → 한복)을 더 크게 다시 */}
    <Seq a={S.g} b={CTA_FROM}><Sweep from={S.g} a="before" b="r2" sweep={S.gSweep} v={BIGV} pop drift={0.025} /></Seq>
    <Big />
    <Tag />
    <Seq a={CTA_FROM} b={END_FROM}><CtaPart /></Seq>
    <Seq a={END_FROM} b={TOTAL}><Ending channel="synkbrief" /></Seq>
    <Sound />
  </AbsoluteFill>
);

// 한 장면 심사용(말 없이 5초): 패딩 셀카 → 같은 얼굴 한복 → 「어디 사진관이야?」 → 쿵, 선이 밀려 원래 사무실 셀카
export const Scene: React.FC = () => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const second = t >= SCENE.cut;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <Sequence durationInFrames={sec(SCENE.cut)}>
        <Sweep from={0} a="before" b="r2" sweep={SCENE.sweep} v={LOW} />
      </Sequence>
      <Sequence from={sec(SCENE.cut)}>
        <Sweep from={SCENE.cut} a="r2" b="before" sweep={SCENE.back} v={LOW} pop jolt={SCENE.thud} />
      </Sequence>
      <TagLine b={second ? '예시 이야기' : 'ChatGPT 그림'} i={second ? '바꾼 프로필 · 원래 셀카' : '셀카 한 장 · 받은 사진'} />
      {second
        ? <BigBlock lines={['“어디 사진관이야?”', '사실은 [사무실 형광등 밑]']} at={[0, SCENE.thud - SCENE.cut - 0.05]} size={92} from={0} />
        : <BigBlock lines={['사무실 패딩 셀카,', '[한복 사진]이 됐어요']} at={[0, 0]} size={104} from={0} />}
      <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, [0, 8, sec(SCENE_DUR) - 20, sec(SCENE_DUR)], [0.1, 0.15, 0.15, 0], clamp) * MASTER} />
      <Sequence from={sec(SCENE.sweep[0] - 0.03)} durationInFrames={45}><Audio src={staticFile('sfx/swish.wav')} volume={0.18 * MASTER} /></Sequence>
      <Sequence from={sec(SCENE.thud - 0.02)} durationInFrames={45}><Audio src={staticFile('sfx/thud.wav')} volume={0.24 * MASTER} /></Sequence>
    </AbsoluteFill>
  );
};

// 표지(1080x1920 한 장) — 위 출처 줄 · 큰 글 두 줄(버터 한 곳) · 아래 받은 한복 사진
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <PhotoAt n="r2" v={LOW} />
    <PhotoEdge v={LOW} />
    <TopShade />
    <TagLine b="ChatGPT 그림" i="셀카 한 장으로" top={278} />
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: 108, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap', zIndex: 5 }}>
      <div>패딩 셀카 한 장,</div>
      <div><span style={{ color: BUTTER }}>새해 한복</span> 프로필</div>
    </div>
  </AbsoluteFill>
);
