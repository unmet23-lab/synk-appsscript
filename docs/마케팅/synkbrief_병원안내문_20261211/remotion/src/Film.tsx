// synkbrief B64 「엄마가 받아 온 병원 안내문 — 맨 윗줄은 AI에게 쓴 지시문이었다」 본편 — 축 ② 실제 사건(2026-06 국내 통증의학과 안내문 재연).
// 결(장부 머리말 「화면 결」): 재연 영상을 아래로 내리고 빈 위쪽은 같은 장면을 흐리게 깔아 채운 뒤 위 그늘, 그 위 큰 글(= 말). 검정 · 흰 + 버터 한 곳, SUIT 하나.
// 색 꼬리표 · 스티커 · 번호 동그라미 · 색 띠 · 색 상자 · 말풍선 없음. 위 작은 줄은 늘 「재연 | 올해 6월 국내에서 실제로 있었던 일」.
// 얼굴은 나오지 않는다(손 · 종이 · 물건). 안내문은 우리가 다시 짠 종이이고 낮춰 부른 말은 흐린 막대로만 둔다. 끝 2.2초는 고정 엔딩(lib/Ending.tsx).
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { KO } from './lib/fonts';
import { Ending } from './lib/Ending';
import { BEAT, BGM, CARD, CARD_FROM, CUTS, DOC, DOC_FROM, DOC_TO, END_FROM, FPS, LINES, SCENE_DUR, SOUNDS, TAG, TOTAL, VO, type Cut } from './timeline';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
const sec = (s: number) => Math.round(s * FPS);
const BG = 'rgb(12,12,12)';
const SHADE = '10,10,10';
const INK = '#0A0A0A';
const BUTTER = '#F5C445';
const X = 84;
const MAX_W = 836; // 릴스 안전 영역 x 84~920
const TEXT_TOP = 340;
const TAG_TOP = 294; // 검사 r1 「15.5초 위 작은 줄 윗끝 253px(안전선 269)」 — 286 → 294
const MASTER = 0.8;

// 위 그늘 — 위 작은 줄(286px)과 큰 글 두 줄(332~560) 뒤는 거의 검게
const TOP_SHADE = (h: number) => `linear-gradient(to bottom, rgba(${SHADE},0.94) 0px, rgba(${SHADE},0.9) 560px, rgba(${SHADE},0.55) ${Math.round(560 + (h - 560) * 0.5)}px, rgba(${SHADE},0) ${h}px)`;
const TopShade: React.FC<{ h?: number }> = ({ h = 860 }) => <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: h, background: TOP_SHADE(h), zIndex: 3 }} />;

// 칸 — 판(720×1280)을 폭 1080 × k로 놓고 y만큼 내린다. 뒤에는 같은 판을 화면 가득 흐리게 깔아 위 · 옆 빈자리를 채운다(같은 장면 윗부분이 비친다)
const Shot: React.FC<{ c: Cut }> = ({ c }) => {
  const f = useCurrentFrame();
  const dur = c.b - c.a;
  const p = interpolate(f, [0, sec(dur)], [0, 1], clamp);
  // zoom: 한 컷 안에서 at초부터 d초(기본 0.6) 동안 당겨 들어간다(끊김으로 읽히지 않게) — 같은 판을 끊어 잇지 않는다
  const q = c.zoom ? interpolate(f, [sec(c.zoom.at), sec(c.zoom.at + (c.zoom.d ?? 0.6))], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) }) : 0;
  const mix = (a0: number, a1: number) => a0 + (a1 - a0) * q;
  const k = c.zoom ? mix(c.k, c.zoom.k) : c.k;
  const push = c.zoom ? mix(c.push ?? 0.05, c.zoom.push) : (c.push ?? 0.05);
  const z = (1 + push * p) * interpolate(f, [0, 8], [1.03, 1], { ...clamp, easing: EASE_OUT });
  const w = 1080 * k;
  const h = 1920 * k;
  const left0 = c.x ?? (1080 - 1080 * c.k) / 2;
  const left = c.zoom ? mix(left0, c.zoom.x) : left0;
  const top = c.zoom ? mix(c.y, c.zoom.y) : c.y;
  const src = staticFile(`vid/${c.vid}.mp4`);
  // 렌더마다 새 부품 형을 만들면 영상이 매 장 다시 붙으니, 부품이 아니라 JSX를 돌려주는 함수로 둔다
  const layer = (style: React.CSSProperties) =>
    c.img ? <Img src={staticFile(`img/${c.img}.jpg`)} style={style} /> : <OffthreadVideo src={src} startFrom={sec(c.from)} muted style={style} />;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      {c.y > 0 || c.k < 1 ? layer({ position: 'absolute', left: -60, top: -60, width: 1200, height: 2133, filter: 'blur(34px) brightness(0.5)' }) : null}
      <div style={{ position: 'absolute', left, top, width: w, height: h, transform: `scale(${z})`, transformOrigin: `${((540 - left) / w) * 100}% 45%` }}>
        {layer({ width: '100%', height: '100%' })}
        {top > 0 ? <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: 220, background: `linear-gradient(to bottom, rgba(${SHADE},0.85), rgba(${SHADE},0))` }} /> : null}
      </div>
      <TopShade />
    </AbsoluteFill>
  );
};

// 반전 칸만 「쿵」에 한 번 흔들린다(칸 절반 * (배율-1) > 이동폭)
const Jolt: React.FC<{ at: number; from: number; children: React.ReactNode }> = ({ at, from, children }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const j = interpolate(t, [at - 0.02, at + 0.06, at + 0.24], [0, 1, 0], clamp);
  return <AbsoluteFill style={{ transform: `translateX(${j * 8}px) scale(${1 + j * 0.02})` }}>{children}</AbsoluteFill>;
};

// 줄이 안전 영역(836px)에 들게 글자 크기를 고른다 — 한글 0.9em · 빈칸 0.28em · 영문 0.62em으로 어림
const fit = (s: string, size: number) => {
  const plain = s.replace(/[[\]]/g, '');
  let em = 0;
  for (const ch of plain) em += /[가-힣]/.test(ch) ? 0.9 : ch === ' ' ? 0.28 : /[A-Z]/.test(ch) ? 0.66 : 0.58;
  return Math.min(size, Math.floor(MAX_W / Math.max(em, 1)));
};
const rich = (l: string) =>
  l.split(/(\[[^\]]+\])/).map((p, k) => (p.startsWith('[') ? <span key={k} style={{ color: BUTTER }}>{p.slice(1, -1)}</span> : <React.Fragment key={k}>{p}</React.Fragment>));

// 큰 글자가 곧 말 — 첫 줄은 구성 첫 프레임부터, 다음 줄부터 28px 올라오며 뜬다
const BigBlock: React.FC<{ lines: string[]; at: number[]; size: number; from: number }> = ({ lines, at, size, from }) => {
  const f = useCurrentFrame();
  const first = sec(from);
  const s = Math.min(...lines.map((l) => fit(l, size)));
  return (
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: s, letterSpacing: '-0.045em', lineHeight: s >= 100 ? 1.1 : 1.16, color: '#fff', whiteSpace: 'nowrap', textShadow: '0 2px 18px rgba(0,0,0,0.45)', zIndex: 5 }}>
      {lines.map((l, k) => {
        const a = sec(at[k]);
        const p = a <= first ? 1 : interpolate(f, [a - 2, a + 4], [0, 1], { ...clamp, easing: EASE_OUT });
        return <div key={k} style={{ opacity: p, transform: `translateY(${(1 - p) * 28}px)` }}>{rich(l)}</div>;
      })}
    </div>
  );
};
const Big: React.FC = () => {
  const f = useCurrentFrame();
  const l = LINES.find((x) => f >= sec(x.from) && f < sec(x.to));
  return l ? <BigBlock lines={l.lines} at={l.at} size={l.size} from={l.from} /> : null;
};


// 안내문 카드 — 뒤에 엄마가 건넨 식탁 장면을 흐리게 깔고, 우리가 다시 짠 A4 한 장. t0 = 이 칸이 시작하는 본편 초(장면 심사 판은 앞을 건너뛴다)
// 7.1초 「맨 윗줄은」에서 맨 윗줄로 당겨 들어가고, 「지시문」(BEAT.twist)에서 나머지 종이가 어두워지며 맨 윗줄만 남는다.
const PAPER = { left: 110, top: 660, w: 860 };
const TOPLINE_Y = PAPER.top + 64;
const Bars: React.FC<{ n: number; w?: number[]; gap?: number; h?: number; c?: string }> = ({ n, w = [100, 92, 97, 70], gap = 22, h = 14, c = 'rgba(30,30,30,0.22)' }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap }}>
    {Array.from({ length: n }, (_, i) => <div key={i} style={{ width: `${w[i % w.length]}%`, height: h, borderRadius: 3, background: c }} />)}
  </div>
);
export const Doc: React.FC<{ t0?: number; still?: boolean }> = ({ t0 = DOC_FROM, still = false }) => {
  const f = useCurrentFrame();
  const t = still ? BEAT.twist + 0.8 : t0 + f / FPS;
  const zin = interpolate(t, [BEAT.zoom, BEAT.zoom + 0.8], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const dim = interpolate(t, [BEAT.twist - 0.05, BEAT.twist + 0.25], [0, 1], clamp);
  const drift = interpolate(t, [DOC_FROM, DOC_TO], [0, 1], clamp);
  const k = (1 + 0.04 * drift) * (1 + 0.35 * zin) * (1 + 0.03 * interpolate(t, [BEAT.twist, DOC_TO], [0, 1], clamp));
  const ox = PAPER.left + 40; // 맨 윗줄 왼끝이 화면 안에 남게
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <Img src={staticFile('img/i_hand.jpg')} style={{ position: 'absolute', left: -60, top: -60, width: 1200, height: 2133, filter: 'blur(26px) brightness(0.42)' }} />
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${k})`, transformOrigin: `${ox}px ${TOPLINE_Y}px` }}>
        <div style={{ position: 'absolute', left: PAPER.left, top: PAPER.top, width: PAPER.w, height: PAPER.w * 1.414, background: '#F7F5F0', borderRadius: 6, boxShadow: '0 30px 80px rgba(0,0,0,0.55)', transform: 'rotate(-1.2deg)', padding: '44px 56px', boxSizing: 'border-box', fontFamily: KO, color: '#1A1A1A' }}>
          {/* 맨 윗줄 — 앞 낱말만 읽히고 낮춰 부른 말 자리는 흐린 막대 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 28, fontWeight: 700, color: '#2A2A2A', whiteSpace: 'nowrap', letterSpacing: '-0.02em' }}>
            <span style={{ display: 'inline-block', width: 74, height: 19, borderRadius: 3, background: 'rgba(40,40,40,0.6)', filter: 'blur(4px)' }} />
            <span style={{ display: 'inline-block', width: 56, height: 19, borderRadius: 3, background: 'rgba(40,40,40,0.6)', filter: 'blur(4px)' }} />
            <span>{DOC.prompt}</span>
          </div>
          <div>
            <div style={{ height: 1, background: 'rgba(0,0,0,0.12)', margin: '26px 0 30px' }} />
            <div style={{ fontSize: 37, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.25 }}>{DOC.title}</div>
            {DOC.heads.map((hd, i) => (
              <div key={i} style={{ marginTop: i === 0 ? 46 : 40 }}>
                <div style={{ fontSize: 27, fontWeight: 700, marginBottom: 18 }}>{hd}</div>
                <Bars n={i === 1 ? 5 : 4} />
              </div>
            ))}
          </div>
          {/* 「지시문」에서 맨 윗줄 아래만 어두워진다 — 맨 윗줄 하나가 남는다 */}
          <div style={{ position: 'absolute', left: 0, right: 0, top: 96, bottom: 0, borderRadius: '0 0 6px 6px', background: `rgba(${SHADE},${dim * 0.62})` }} />
        </div>
      </div>
      <TopShade h={720} />
    </AbsoluteFill>
  );
};

// 13.55~16.3 「올해 6월, 국내에서 실제로」 — 맨 윗줄만 남은 안내문을 다시, 천천히 다가가며(멈춘 화면이 되지 않게)
const Revisit: React.FC = () => {
  const f = useCurrentFrame();
  const p = interpolate(f, [0, sec(2.75)], [0, 1], clamp);
  return <AbsoluteFill style={{ transform: `scale(${1 + 0.06 * p}) translateY(${-24 * p}px)`, transformOrigin: '8% 40%' }}><Doc still /></AbsoluteFill>;
};

const TagLine: React.FC<{ b: string; i: string; top?: number }> = ({ b, i, top = TAG_TOP }) => (
  <div style={{ position: 'absolute', left: X, top, fontFamily: KO, fontWeight: 700, fontSize: 40, letterSpacing: '0.01em', lineHeight: 1.2, color: '#fff', whiteSpace: 'nowrap', textShadow: '0 1px 5px rgba(0,0,0,0.6)', zIndex: 5 }}>
    {b}
    <span style={{ display: 'inline-block', width: 2, height: 30, margin: '0 20px', background: 'rgba(255,255,255,0.42)', verticalAlign: '-3px' }} />
    <span style={{ fontWeight: 500, opacity: 0.74 }}>{i}</span>
  </div>
);

// 점검 카드 — 엔딩과 같은 검정 · 머리 줄 · 글자 자리. 공유 한마디(큰 글)와 AI로 만든 글 내보내기 전 석 줄
const Card: React.FC = () => {
  const f = useCurrentFrame();
  const rise = (from: number) => {
    const p = interpolate(f, [from, from + 9], [0, 1], { ...clamp, easing: Easing.bezier(0.22, 1, 0.36, 1) });
    return { opacity: p, transform: `translateY(${(1 - p) * 20}px)` };
  };
  const line = (top: number, size: number, extra: React.CSSProperties = {}): React.CSSProperties => ({ position: 'absolute', left: X, top, margin: 0, fontFamily: KO, fontSize: size, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.1, whiteSpace: 'nowrap', color: '#fff', ...extra });
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {/* 끝 3초는 이 편에서 가장 센 그림(맨 윗줄만 남은 안내문)을 어둡게 다시 깐다(11-16 「끝 3초는 가장 센 장면을 다시」) */}
      <div style={{ position: 'absolute', inset: 0, opacity: 0.4, transform: `translateY(260px) scale(${1.02 + (f / FPS) * 0.02})` }}><Doc still /></div>
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, rgba(10,10,10,1) 0px, rgba(10,10,10,0.95) 700px, rgba(10,10,10,0.55) 1300px, rgba(10,10,10,0.35) 100%)' }} />
      <p style={{ position: 'absolute', left: X, top: 292, margin: 0, fontFamily: KO, fontSize: 34, fontWeight: 700, letterSpacing: '0.01em', lineHeight: 1.2, whiteSpace: 'nowrap', color: '#fff' }}>
        SYNK 브리핑<span style={{ fontWeight: 500, opacity: 0.7, marginLeft: 16 }}>AI로 만든 글 내보내기 전 석 줄</span>
      </p>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + (f / FPS) * 0.015})`, transformOrigin: '84px 600px' }}>
                <div style={line(470, 92)}>{rich(CARD.head[0])}</div>
        <div style={line(470 + 104, 92)}>{rich(CARD.head[1])}</div>
        {CARD.rows.map((r, i) => (
          <div key={i} style={{ ...line(800 + i * 96, 50, rise(10 + i * 4)), fontWeight: 700, lineHeight: 1.3 }}>
            <span style={{ display: 'inline-block', width: 28, height: 4, background: 'rgba(255,255,255,0.55)', margin: '0 22px 14px 0', verticalAlign: 'middle' }} />
            {r}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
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
    {CUTS.map((c, i) => (
      <Seq key={i} a={c.a} b={c.b}>
        {c.a <= BEAT.twist && BEAT.twist < c.b ? <Jolt at={BEAT.twist} from={c.a}><Shot c={c} /></Jolt> : <Shot c={c} />}
      </Seq>
    ))}
    <Seq a={DOC_FROM} b={DOC_TO}><Jolt at={BEAT.twist} from={DOC_FROM}><Doc /></Jolt></Seq>
    <Seq a={13.55} b={16.3}><Revisit /></Seq>
    <Big />
    <Seq a={0} b={CARD_FROM}><TagLine b={TAG.b} i={TAG.i} /></Seq>
    <Seq a={CARD_FROM} b={END_FROM}><Card /></Seq>
    <Seq a={END_FROM} b={TOTAL}><Ending channel="synkbrief" /></Seq>
    <Sound />
  </AbsoluteFill>
);

// 한 장면 심사용(말 없이 5.8초) — 맨 윗줄에서 멈춘 손가락 2.4초 → 안내문 카드가 맨 윗줄로 당겨 들어가 「지시문」에서 어두워진다
const SC_DOC = 2.4;
export const Scene: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <Seq a={0} b={SC_DOC}><Shot c={{ ...CUTS[0], b: SC_DOC }} /></Seq>
    <Seq a={SC_DOC} b={SCENE_DUR}><Jolt at={BEAT.twist} from={BEAT.zoom - 0.3}><Doc t0={BEAT.zoom - 0.3} /></Jolt></Seq>
    <Seq a={0} b={SC_DOC}><BigBlock lines={LINES[0].lines} at={[0, 0]} size={LINES[0].size} from={0} /></Seq>
    <Seq a={SC_DOC} b={SCENE_DUR}><BigBlock lines={['맨 윗줄은', '의사가 AI에게 쓴 [지시문]']} at={[0, 0]} size={96} from={0} /></Seq>
    <TagLine b={TAG.b} i={TAG.i} />
    <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, [0, 8, sec(SCENE_DUR) - 15, sec(SCENE_DUR)], [0.1, 0.16, 0.16, 0], clamp) * MASTER} />
  </AbsoluteFill>
);

// 표지(1080x1920 한 장) — 계정 표지 A 틀의 결: 위 출처 줄 · 큰 글 두 줄(버터 한 곳) · 아래 맨 윗줄만 남은 안내문
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <Doc still />
    <TagLine b={TAG.b} i={TAG.i} top={294} />
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: 104, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap', zIndex: 5 }}>
      <div>병원 안내문 맨 윗줄,</div>
      <div><span style={{ color: BUTTER }}>AI에게 쓴</span> 지시문</div>
    </div>
  </AbsoluteFill>
);
