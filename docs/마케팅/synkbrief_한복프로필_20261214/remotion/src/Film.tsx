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
const Sweep: React.FC<{ from: number; a: string; b: string; sweep: [number, number]; v: View; drift?: number; pop?: boolean; jolt?: number }> = ({ from, a, b, sweep, v, drift = 0.02, pop = false, jolt }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const z = pop ? interpolate(f, [0, 8], [1.035, 1], { ...clamp, easing: EASE_OUT }) : 1;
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

// 세 번 해 봐도 — 얼굴 자리 고정, 받은 사진이 박마다 바뀐다(바뀔 때 살짝 번쩍)
const Flips: React.FC<{ from: number; flips: [number, string][] }> = ({ from, flips }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const key = flips.filter(([x]) => t >= x).map(([, k]) => k).pop() ?? flips[0][1];
  const flash = flips.slice(1).reduce((m, [x]) => Math.max(m, interpolate(t, [x - 0.01, x + 0.03, x + 0.14], [0, 1, 0], clamp)), 0);
  const pop = interpolate(f, [0, 8], [1.035, 1], { ...clamp, easing: EASE_OUT });
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <PhotoAt n={key} v={drifted({ ...FACEV, k: FACEV.k * pop }, f, 0.025)} />
      <div style={{ position: 'absolute', inset: 0, background: `rgba(255,255,255,${0.12 * flash})` }} />
      <TopShade />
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
    <Seq a={S.a} b={S.b}><Sweep from={S.a} a="before" b="r2" sweep={S.aSweep} v={LOW} drift={0.045} /></Seq>
    {/* 보낸 셀카와 한 줄 → 「느낌으로」 뒤 받은 사진 */}
    <Seq a={S.b} b={S.c}><Sweep from={S.b} a="before" b="r2" sweep={S.bSweep} v={FACEV} pop drift={0.03} /></Seq>
    {/* 세 번 해 봐도 같은 얼굴 */}
    <Seq a={S.c} b={S.d}><Flips from={S.c} flips={S.cFlip} /></Seq>
    {/* 반전(원본 뼈대 7.2초 · 약 70% 자리) — 바꾼 프로필 위 「어디 사진관이야?」 → 「사실은」에 쿵, 선이 밀려 원래 사무실 셀카 */}
    <Seq a={S.d} b={S.g}><Sweep from={S.d} a="r2" b="before" sweep={S.dSweep} v={LOW} pop jolt={S.dThud} /></Seq>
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
