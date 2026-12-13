// synkbrief B97 「실착 사진인 줄 알았는데 AI — 받아 보니 사진과 다른 옷」 본편 — 축 ② 실제 사건(12월 기사 사례 재연).
// 결(장부 머리말 「화면 결」): 재연 영상을 아래로 내리고 빈 위쪽은 같은 장면을 흐리게 깔아 채운 뒤 위 그늘, 그 위 큰 글(= 말). 검정 · 흰 + 버터 한 곳, SUIT 하나.
// 색 꼬리표 · 스티커 · 번호 동그라미 · 색 띠 · 색 상자 · 말풍선 없음. 위 작은 줄은 늘 「재연 | 12월 기사에 실린 실제 사례」.
// 얼굴은 나오지 않는다(손 · 옷 · 휴대폰). 상세페이지 사진과 받은 옷 사진은 우리가 구운 재연 그림이다. 끝 2.2초는 고정 엔딩(lib/Ending.tsx).
// 큰 글 · 칸 · 끝 카드 틀은 B64 병원안내문(synkbrief_병원안내문_20261211)의 장면 코드를 가져와 고쳤다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { KO } from './lib/fonts';
import { Ending } from './lib/Ending';
import { AGAIN_FROM, BEAT, BGM, CARD, CARD_FROM, CUTS, END_FROM, FPS, LINES, PHOTO_FROM, SCENE_DUR, SOUNDS, SOURCE, SPLIT_FROM, SPLIT_TO, STAT_FROM, STAT_TO, TAG, TAG_STAT, TAG_TIP, TOTAL, VO, type Cut } from './timeline';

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
const TAG_TOP = 294;
const MASTER = 0.8;

const TOP_SHADE = (h: number) => `linear-gradient(to bottom, rgba(${SHADE},0.94) 0px, rgba(${SHADE},0.9) 560px, rgba(${SHADE},0.55) ${Math.round(560 + (h - 560) * 0.5)}px, rgba(${SHADE},0) ${h}px)`;
const TopShade: React.FC<{ h?: number }> = ({ h = 860 }) => <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: h, background: TOP_SHADE(h), zIndex: 3 }} />;

// 칸 — 판을 폭 1080 × k로 놓고 y만큼 내린다. 뒤에는 같은 판을 화면 가득 흐리게 깔아 위 빈자리를 채운다
const Shot: React.FC<{ c: Cut }> = ({ c }) => {
  const f = useCurrentFrame();
  const dur = c.b - c.a;
  const p = interpolate(f, [0, sec(dur)], [0, 1], clamp);
  const z = (1 + (c.push ?? 0.05) * p) * interpolate(f, [0, 8], [1.03, 1], { ...clamp, easing: EASE_OUT });
  const w = 1080 * c.k;
  const h = 1920 * c.k;
  const left = c.x ?? (1080 - w) / 2;
  const layer = (style: React.CSSProperties) =>
    c.img ? <Img src={staticFile(`img/${c.img}.jpg`)} style={{ ...style, objectFit: 'cover' }} /> : <OffthreadVideo src={staticFile(`vid/${c.vid}.mp4`)} startFrom={sec(c.from)} playbackRate={c.rate ?? 1} muted style={style} />;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      {c.y > 0 || c.k < 1 ? layer({ position: 'absolute', left: -60, top: -60, width: 1200, height: 2133, filter: 'blur(34px) brightness(0.5)' }) : null}
      <div style={{ position: 'absolute', left, top: c.y, width: w, height: h, transform: `scale(${z})`, transformOrigin: `50% 45%` }}>
        {layer({ width: '100%', height: '100%' })}
        {c.y > 0 ? <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: 220, background: `linear-gradient(to bottom, rgba(${SHADE},0.85), rgba(${SHADE},0))` }} /> : null}
      </div>
      <TopShade h={c.shadeH ?? 860} />
    </AbsoluteFill>
  );
};

// 반전 칸만 「쿵」에 한 번 흔들린다
const Jolt: React.FC<{ at: number; from: number; children: React.ReactNode }> = ({ at, from, children }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const j = interpolate(t, [at - 0.02, at + 0.06, at + 0.24], [0, 1, 0], clamp);
  return <AbsoluteFill style={{ transform: `translateX(${j * 8}px) scale(${1 + j * 0.02})` }}>{children}</AbsoluteFill>;
};

const fit = (s: string, size: number) => {
  const plain = s.replace(/[[\]]/g, '');
  let em = 0;
  for (const ch of plain) em += /[가-힣]/.test(ch) ? 0.9 : ch === ' ' ? 0.28 : /[A-Z]/.test(ch) ? 0.66 : 0.58;
  return Math.min(size, Math.floor(MAX_W / Math.max(em, 1)));
};
const rich = (l: string) =>
  l.split(/(\[[^\]]+\])/).map((p, k) => (p.startsWith('[') ? <span key={k} style={{ color: BUTTER }}>{p.slice(1, -1)}</span> : <React.Fragment key={k}>{p}</React.Fragment>));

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

const Backdrop: React.FC<{ img: string; b?: number }> = ({ img, b = 0.38 }) => (
  <Img src={staticFile(`img/${img}.jpg`)} style={{ position: 'absolute', left: -60, top: -60, width: 1200, height: 2133, objectFit: 'cover', filter: `blur(28px) brightness(${b})` }} />
);

// 3.4~6.8 상세페이지 착용 사진(재연) — 천천히 다가가다 「AI로」에서 쿵, 사진이 살짝 식는다
const Photo: React.FC<{ t0?: number }> = ({ t0 = PHOTO_FROM }) => {
  const f = useCurrentFrame();
  const t = t0 + f / FPS;
  const drift = interpolate(t, [PHOTO_FROM, SPLIT_FROM], [0, 1], clamp);
  const cool = interpolate(t, [BEAT.twist - 0.05, BEAT.twist + 0.3], [0, 1], clamp);
  const w = 700;
  const h = Math.round(w * 1672 / 941);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <Backdrop img="i_hook" />
      <div style={{ position: 'absolute', left: (1080 - w) / 2, top: 660, width: w, height: h, borderRadius: 28, overflow: 'hidden', boxShadow: '0 30px 80px rgba(0,0,0,0.55)', transform: `scale(${1 + 0.06 * drift})`, transformOrigin: '50% 30%' }}>
        <Img src={staticFile('img/i_photo.jpg')} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: `saturate(${1 - 0.35 * cool}) brightness(${1 - 0.18 * cool})` }} />
      </div>
      <TopShade h={760} />
    </AbsoluteFill>
  );
};

// 사진 | 받은 옷 나란히 — 「단추」에서 둘 다 단추 · 꽈배기 자리로 당겨 들어간다. again = 21.3초 다시 부를 때(천천히만)
const PW = 456;
const PH = Math.round(PW * 1672 / 941);
const Panel: React.FC<{ img: string; label: string; left: number; z: number; o: string; bare?: boolean }> = ({ img, label, left, z, o, bare }) => (
  <>
    {bare ? null : <div style={{ position: 'absolute', left, top: 690, fontFamily: KO, fontWeight: 700, fontSize: 44, color: '#fff', letterSpacing: '-0.02em', zIndex: 4 }}>{label}</div>}
    <div style={{ position: 'absolute', left, top: 760, width: PW, height: PH, borderRadius: 22, overflow: 'hidden', boxShadow: '0 24px 60px rgba(0,0,0,0.5)' }}>
      <Img src={staticFile(`img/${img}.jpg`)} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${z})`, transformOrigin: o }} />
    </div>
  </>
);
const Split: React.FC<{ t0?: number; again?: boolean; bare?: boolean }> = ({ t0 = SPLIT_FROM, again = false, bare = false }) => {
  const f = useCurrentFrame();
  const t = t0 + f / FPS;
  const zin = again ? 1 + 0.2 * interpolate(f, [0, sec(CARD_FROM - AGAIN_FROM)], [0, 1], clamp) : 1 + 0.85 * interpolate(t, [BEAT.button, BEAT.button + 0.7], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) }) + 0.22 * interpolate(t, [BEAT.button + 0.7, SPLIT_TO], [0, 1], clamp); // 올리기 전 검사 「거의 멈춘 시간 18%」 → 당긴 뒤에도 계속 다가간다(0.05 → 0.22)
  // 12-13 최종 확인 미흡 「당김이 끝난 뒤 2초 넘게 그대로」 → 단추를 당긴 뒤 두 칸이 함께 위(목둘레 · 꽈배기)로 천천히 올라간다
  const pan = again ? 0 : interpolate(t, [BEAT.button + 0.7, SPLIT_TO], [0, 1], { ...clamp, easing: Easing.inOut(Easing.sin) });
  const oy = (base: number) => `50% ${Math.round(base - 22 * pan)}%`;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <Backdrop img="i_hook" b={0.3} />
      <Panel img="i_photo" label="사진" left={64} z={zin} o={oy(44)} bare={bare} />
      <Panel img="i_real" label="받은 옷" left={560} z={zin} o={oy(46)} bare={bare} />
      <TopShade h={700} />
    </AbsoluteFill>
  );
};

// 13.0~17.7 넷 가운데 하나 — 받은 옷 넷(2 × 2)이 흐리게 서 있다가 「네 명 중」에서 하나만 밝아진다
// 이해 시험 r1(셋 모두) 「썸네일이 작고 어둡다 · 출처가 작다」 → 한 줄 넷(190px)을 2 × 2(400px)로 키우고 밝기 · 출처 글을 올림
const Stat: React.FC = () => {
  const f = useCurrentFrame();
  const t = STAT_FROM + f / FPS;
  const on = interpolate(t, [BEAT.quarter - 0.05, BEAT.quarter + 0.25], [0, 1], { ...clamp, easing: EASE_OUT });
  const drift = interpolate(t, [STAT_FROM, STAT_TO], [0, 1], clamp);
  const w = 320;
  const h = 320;
  const gap = 30;
  const top = 750; // 출처 줄(636 — 「네 명 중 / 한 명」 두 줄 아래 끝 604와 띄움) 아래 2 × 2 — 아래 끝 1420(앱 글자 자리 1428 안)
  // 12-13 최종 확인 미흡 「네 칸이 3.5초 그대로」 → 말 박자에 맞춰 한 칸씩 올라온다(13.1 · 13.5 · 13.9 · 14.3초), 15초 둘째 줄, 16.5초 「한 명」이 밝아짐
  const enter = (i: number) => interpolate(t, [STAT_FROM + 0.1 + 0.4 * i, STAT_FROM + 0.45 + 0.4 * i], [0, 1], { ...clamp, easing: EASE_OUT });
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <Backdrop img="i_unbox" b={0.3} />
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + 0.12 * drift})`, transformOrigin: '50% 55%' }}>
        {[0, 1, 2, 3].map((i) => {
          const hit = i === 3;
          const e = enter(i);
          return (
            <div key={i} style={{ position: 'absolute', left: (1080 - 2 * w - gap) / 2 + (i % 2) * (w + gap), top: top + Math.floor(i / 2) * (h + gap), width: w, height: h, borderRadius: 20, overflow: 'hidden', opacity: e * (hit ? 0.62 + 0.38 * on : 0.62), transform: `translateY(${(1 - e) * 60}px) scale(${hit ? 1 + 0.06 * on : 1})`, boxShadow: hit ? `0 0 0 ${6 * on}px rgba(255,255,255,0.95)` : 'none', zIndex: hit ? 2 : 1 }}>
              <Img src={staticFile('img/i_real.jpg')} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 42%', filter: hit ? `grayscale(${1 - on}) brightness(${0.85 + 0.2 * on})` : 'grayscale(1) brightness(0.85)' }} />
            </div>
          );
        })}
      </div>
      <TopShade h={600} />
      {/* 출처 줄은 커지는 판 밖에 둔다 — 함께 커지면 왼쪽 끝이 안전선(65px) 밖으로 나감(올리기 전 검사) */}
      <div style={{ position: 'absolute', left: X, top: 636, width: 860, fontFamily: KO, fontWeight: 600, fontSize: 33, zIndex: 4, lineHeight: 1.3, color: 'rgba(255,255,255,0.9)', letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>{SOURCE}</div>
    </AbsoluteFill>
  );
};

const TagLine: React.FC<{ b: string; i: string; top?: number }> = ({ b, i, top = TAG_TOP }) => (
  <div style={{ position: 'absolute', left: X, top, fontFamily: KO, fontWeight: 700, fontSize: 40, letterSpacing: '0.01em', lineHeight: 1.2, color: '#fff', whiteSpace: 'nowrap', textShadow: '0 1px 5px rgba(0,0,0,0.6)', zIndex: 5 }}>
    {b}
    <span style={{ display: 'inline-block', width: 2, height: 30, margin: '0 20px', background: 'rgba(255,255,255,0.42)', verticalAlign: '-3px' }} />
    <span style={{ fontWeight: 500, opacity: 0.74 }}>{i}</span>
  </div>
);

// 저장 카드 — 공유 한마디(큰 글)와 옷 사기 전 석 줄. 뒤에는 이 편에서 가장 센 그림(사진 | 받은 옷)을 어둡게 다시 깐다
const Card: React.FC = () => {
  const f = useCurrentFrame();
  const rise = (from: number) => {
    const p = interpolate(f, [from, from + 9], [0, 1], { ...clamp, easing: Easing.bezier(0.22, 1, 0.36, 1) });
    return { opacity: p, transform: `translateY(${(1 - p) * 20}px)` };
  };
  const line = (top: number, size: number, extra: React.CSSProperties = {}): React.CSSProperties => ({ position: 'absolute', left: X, top, margin: 0, fontFamily: KO, fontSize: size, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.1, whiteSpace: 'nowrap', color: '#fff', ...extra });
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <div style={{ position: 'absolute', inset: 0, opacity: 0.6, transform: `translateY(440px) scale(${1.02 + (f / FPS) * 0.02})` }}><Split t0={SPLIT_TO} bare /></div>
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, rgba(10,10,10,1) 0px, rgba(10,10,10,0.95) 700px, rgba(10,10,10,0.55) 1300px, rgba(10,10,10,0.35) 100%)' }} />
      <p style={{ position: 'absolute', left: X, top: 292, margin: 0, fontFamily: KO, fontSize: 34, fontWeight: 700, letterSpacing: '0.01em', lineHeight: 1.2, whiteSpace: 'nowrap', color: '#fff' }}>
        SYNK 브리핑<span style={{ fontWeight: 500, opacity: 0.7, marginLeft: 16 }}>옷 사기 전 석 줄</span>
      </p>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + (f / FPS) * 0.015})`, transformOrigin: '84px 600px' }}>
        <div style={line(470, 92)}>{rich(CARD.head[0])}</div>
        <div style={line(470 + 104, fit(CARD.head[1], 92))}>{rich(CARD.head[1])}</div>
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
      <Seq key={i} a={c.a} b={c.b}><Shot c={c} /></Seq>
    ))}
    <Seq a={PHOTO_FROM} b={SPLIT_FROM}><Jolt at={BEAT.twist} from={PHOTO_FROM}><Photo /></Jolt></Seq>
    <Seq a={SPLIT_FROM} b={SPLIT_TO}><Split /></Seq>
    <Seq a={STAT_FROM} b={STAT_TO}><Stat /></Seq>
    <Seq a={AGAIN_FROM} b={CARD_FROM}><Split again /></Seq>
    <Big />
    <Seq a={0} b={STAT_FROM}><TagLine b={TAG.b} i={TAG.i} /></Seq>
    <Seq a={STAT_FROM} b={STAT_TO}><TagLine b={TAG_STAT.b} i={TAG_STAT.i} /></Seq>
    <Seq a={STAT_TO} b={CARD_FROM}><TagLine b={TAG_TIP.b} i={TAG_TIP.i} /></Seq>
    <Seq a={CARD_FROM} b={END_FROM}><Card /></Seq>
    <Seq a={END_FROM} b={TOTAL}><Ending channel="synkbrief" /></Seq>
    <Sound />
  </AbsoluteFill>
);

// 한 장면 심사용(말 없이) — 훅 2.4초 → 상세페이지 사진이 「AI」에서 쿵
const SC = 2.4;
export const Scene: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <Seq a={0} b={SC}><Shot c={{ ...CUTS[0], b: SC }} /></Seq>
    <Seq a={SC} b={SCENE_DUR}><Jolt at={BEAT.twist} from={BEAT.twist - 1.2}><Photo t0={BEAT.twist - 1.2} /></Jolt></Seq>
    <Seq a={0} b={SC}><BigBlock lines={['사진 보고 산 가디건', '받아 보니 [다른 옷]']} at={[0, 0]} size={100} from={0} /></Seq>
    <Seq a={SC} b={SCENE_DUR}><BigBlock lines={['그 착용 사진', '[AI]로 만든 거였죠']} at={[0, 0]} size={108} from={0} /></Seq>
    <TagLine b={TAG.b} i={TAG.i} />
    <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, [0, 8, sec(SCENE_DUR) - 15, sec(SCENE_DUR)], [0.1, 0.16, 0.16, 0], clamp) * MASTER} />
  </AbsoluteFill>
);

// 표지(1080x1920 한 장) — 위 출처 줄 · 큰 글 두 줄(버터 한 곳) · 아래 사진 | 받은 옷
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <Split t0={SPLIT_FROM} />
    <TagLine b={TAG.b} i={TAG.i} top={294} />
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: 92, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap', zIndex: 5 }}>
      <div>실착 사진인 줄 알았는데</div>
      <div><span style={{ color: BUTTER }}>AI</span>였어요</div>
    </div>
  </AbsoluteFill>
);
