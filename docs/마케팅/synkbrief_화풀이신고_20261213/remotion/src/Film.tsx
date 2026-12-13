// synkbrief B100 「AI한테 화풀이 한 줄 — 8일 뒤 경찰이 문을 두드렸다」 본편 — 축 ② 실제 사건(12월 기사 사건 재연).
// 결(장부 머리말 「화면 결」): 재연 영상을 아래로 내리고 빈 위쪽은 같은 장면을 흐리게 깔아 채운 뒤 위 그늘, 그 위 큰 글(= 말). 검정 · 흰 + 버터 한 곳, SUIT 하나.
// 색 꼬리표 · 스티커 · 번호 동그라미 · 색 띠 · 색 상자 · 말풍선 없음. 얼굴은 나오지 않는다(손 · 문 · 휴대폰 · 뒷모습). 끝 2.2초는 고정 엔딩(lib/Ending.tsx).
// 큰 글 · 칸 · 끝 카드 틀은 B97 AI후기니트(synkbrief_AI후기니트_20261212)의 장면 코드를 가져와 고쳤다. 세 곳 칸(Chain)은 이 편에서 새로 짰다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { KO } from './lib/fonts';
import { Ending } from './lib/Ending';
import { BEAT, BGM, CARD, CARD_FROM, CHAIN, CHAIN_FROM, CHAIN_TO, CUTS, END_FROM, FPS, LINES, SCENE_DUR, SHARE_FROM, SOUNDS, TAGS, TOTAL, VO, type Cut } from './timeline';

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
  // 박자에 한 번 당겨 들어감(복도 끝 특공대)
  const zz = c.zoomAt ? interpolate(c.a + f / FPS, [c.zoomAt - 0.1, c.zoomAt + 0.6], [1, c.zoomTo ?? 1.3], { ...clamp, easing: Easing.inOut(Easing.cubic) }) : 1;
  const layer = (style: React.CSSProperties) => <OffthreadVideo src={staticFile(`vid/${c.vid}.mp4`)} startFrom={sec(c.from)} playbackRate={c.rate ?? 1} muted style={style} />;
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      {c.y > 0 || c.k < 1 ? layer({ position: 'absolute', left: -60, top: -60, width: 1200, height: 2133, filter: 'blur(34px) brightness(0.5)' }) : null}
      <div style={{ position: 'absolute', left, top: c.y, width: w, height: h, transform: `scale(${z * zz})`, transformOrigin: c.zoomO ?? `50% 45%` }}>
        {layer({ width: '100%', height: '100%' })}
        {c.y > 0 ? <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: 220, background: `linear-gradient(to bottom, rgba(${SHADE},0.85), rgba(${SHADE},0))` }} /> : null}
      </div>
      <TopShade h={c.shadeH ?? 860} />
    </AbsoluteFill>
  );
};

// 「폭파」 · 「특공대」에 화면이 한 번 흔들린다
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

// 8.5~12.95 세 곳 — 「AI 회사 → 미국 FBI → 한국 경찰청」이 말 박자에 하나씩 서고, 그 사이 선이 그어지며 점(대화)이 내려간다
const NODE_TOP = 720;
const NODE_GAP = 250;
const Chain: React.FC = () => {
  const f = useCurrentFrame();
  const t = CHAIN_FROM + f / FPS;
  const drift = interpolate(t, [CHAIN_FROM, CHAIN_TO], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ background: BG, overflow: 'hidden' }}>
      <Backdrop img="i_type" b={0.32} />
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + 0.05 * drift})`, transformOrigin: '30% 60%' }}>
        {CHAIN.map((n, i) => {
          const on = interpolate(t, [n.at - 0.05, n.at + 0.3], [0, 1], { ...clamp, easing: EASE_OUT });
          const top = NODE_TOP + i * NODE_GAP;
          const next = CHAIN[i + 1];
          // 다음 곳으로 가는 선 · 점: 다음 곳이 서기 0.6초 전부터 그어진다
          const draw = next ? interpolate(t, [next.at - 0.6, next.at - 0.02], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) }) : 0;
          const last = i === CHAIN.length - 1;
          const pulse = last ? interpolate(t, [n.at, n.at + 0.25, n.at + 0.6], [0, 1, 0], clamp) : 0;
          return (
            <React.Fragment key={i}>
              <div style={{ position: 'absolute', left: X + 8, top: top + 18, width: 28, height: 28, borderRadius: 14, background: '#fff', opacity: on, transform: `scale(${0.6 + 0.4 * on + 0.35 * pulse})`, boxShadow: `0 0 ${30 * pulse}px rgba(255,255,255,0.9)` }} />
              <div style={{ position: 'absolute', left: X + 70, top, fontFamily: KO, fontWeight: 800, fontSize: 64, letterSpacing: '-0.04em', color: last ? BUTTER : '#fff', opacity: on, transform: `translateX(${(1 - on) * 30}px)`, whiteSpace: 'nowrap' }}>{n.name}</div>
              {n.note ? <div style={{ position: 'absolute', left: X + 70, top: top + 84, fontFamily: KO, fontWeight: 600, fontSize: 36, letterSpacing: '-0.02em', color: 'rgba(255,255,255,0.8)', opacity: draw > 0 ? 1 : 0, whiteSpace: 'nowrap' }}>{n.note}</div> : null}
              {next ? (
                <>
                  <div style={{ position: 'absolute', left: X + 20, top: top + 56, width: 4, height: (NODE_GAP - 50) * draw, background: 'rgba(255,255,255,0.7)' }} />
                  {draw > 0 && draw < 1 ? <div style={{ position: 'absolute', left: X + 12, top: top + 50 + (NODE_GAP - 50) * draw - 10, width: 20, height: 20, borderRadius: 10, background: BUTTER }} /> : null}
                </>
              ) : null}
            </React.Fragment>
          );
        })}
      </div>
      <TopShade h={640} />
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

// 저장 카드 — 큰 두 줄과 「쓰지 않을 것 셋」. 뒤에는 이 편에서 가장 센 그림(문 앞 경찰)을 어둡게 깐다
const Card: React.FC = () => {
  const f = useCurrentFrame();
  const t = CARD_FROM + f / FPS;
  const rise = (at: number) => {
    const p = interpolate(t, [at, at + 0.3], [0, 1], { ...clamp, easing: Easing.bezier(0.22, 1, 0.36, 1) });
    return { opacity: p, transform: `translateY(${(1 - p) * 20}px)` };
  };
  const line = (top: number, size: number, extra: React.CSSProperties = {}): React.CSSProperties => ({ position: 'absolute', left: X, top, margin: 0, fontFamily: KO, fontSize: size, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.1, whiteSpace: 'nowrap', color: '#fff', ...extra });
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Img src={staticFile('img/i_door.jpg')} style={{ position: 'absolute', left: 0, top: 380, width: 1080, height: 1920, objectFit: 'cover', opacity: 0.55, transform: `scale(${1.04 + (f / FPS) * 0.02})` }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, rgba(10,10,10,1) 0px, rgba(10,10,10,0.95) 720px, rgba(10,10,10,0.6) 1300px, rgba(10,10,10,0.4) 100%)' }} />
      <p style={{ position: 'absolute', left: X, top: 292, margin: 0, fontFamily: KO, fontSize: 34, fontWeight: 700, letterSpacing: '0.01em', lineHeight: 1.2, whiteSpace: 'nowrap', color: '#fff' }}>
        이 사건이 남긴 것<span style={{ fontWeight: 500, opacity: 0.7, marginLeft: 16 }}>저장해 두세요</span>
      </p>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + (f / FPS) * 0.015})`, transformOrigin: '84px 600px' }}>
        <div style={line(400, 100)}>{rich(CARD.head[0])}</div>
        <div style={line(400 + 112, fit(CARD.head[1], 100))}>{rich(CARD.head[1])}</div>
        <div style={{ ...line(720, 40, rise(CARD_FROM + 0.7)), fontWeight: 700, color: 'rgba(255,255,255,0.78)' }}>{CARD.title}</div>
        {CARD.rows.map((r, i) => (
          <div key={i} style={{ ...line(800 + i * 96, 54, rise(CARD_FROM + 1.0 + i * 0.35)), fontWeight: 700, lineHeight: 1.3 }}>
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
        {i === 0 ? <Jolt at={BEAT.eight} from={c.a}><Shot c={c} /></Jolt> : c.vid === 'o_type' ? <Jolt at={BEAT.bomb} from={c.a}><Shot c={c} /></Jolt> : c.vid === 'o_hall' ? <Jolt at={BEAT.swat} from={c.a}><Shot c={c} /></Jolt> : <Shot c={c} />}
      </Seq>
    ))}
    <Seq a={CHAIN_FROM} b={CHAIN_TO}><Chain /></Seq>
    <Big />
    {TAGS.map((g, i) => (
      <Seq key={`t${i}`} a={g.a} b={g.b}><TagLine b={g.head} i={g.tail} /></Seq>
    ))}
    <Seq a={CARD_FROM} b={SHARE_FROM}><Card /></Seq>
    <Seq a={END_FROM} b={TOTAL}><Ending channel="synkbrief" /></Seq>
    <Sound />
  </AbsoluteFill>
);

// 한 장면 심사용(말 없이) — 문 앞 경찰 4.25초 → 세 곳 반전 앞부분
const SC = 4.25;
export const Scene: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <Seq a={0} b={SC}><Shot c={{ ...CUTS[0], b: SC }} /></Seq>
    <Seq a={SC} b={SCENE_DUR}><Shot c={{ ...CUTS[1], a: SC, b: SCENE_DUR }} /></Seq>
    <Seq a={0} b={BEAT.eight - 0.05}><BigBlock lines={['AI한테', '화풀이 한 줄']} at={[0, 0]} size={116} from={0} /></Seq>
    <Seq a={BEAT.eight - 0.05} b={SC}><BigBlock lines={['8일 뒤', '[경찰]이 왔다']} at={[0, 0]} size={116} from={0} /></Seq>
    <Seq a={SC} b={SCENE_DUR}><BigBlock lines={['‘본사를 찾아가', '[폭파]하겠다’']} at={[0, 0]} size={108} from={0} /></Seq>
    <Seq a={0} b={SC}><TagLine b={TAGS[0].head} i={TAGS[0].tail} /></Seq>
    <Seq a={SC} b={SCENE_DUR}><TagLine b={TAGS[1].head} i={TAGS[1].tail} /></Seq>
    <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, [0, 8, sec(SCENE_DUR) - 15, sec(SCENE_DUR)], [0.1, 0.16, 0.16, 0], clamp) * MASTER} />
  </AbsoluteFill>
);

// 표지(1080x1920 한 장) — 문 앞 경찰 + 큰 글 두 줄(버터 한 곳)
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <Img src={staticFile('img/i_door.jpg')} style={{ position: 'absolute', left: -60, top: -60, width: 1200, height: 2133, objectFit: 'cover', filter: 'blur(34px) brightness(0.5)' }} />
    <Img src={staticFile('img/i_door.jpg')} style={{ position: 'absolute', left: 0, top: 560, width: 1080, height: 1920, objectFit: 'cover' }} />
    <TopShade h={760} />
    <TagLine b="재연" i="12월 기사에 실린 실제 사건" />
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: 104, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap', zIndex: 5 }}>
      <div>AI한테 화풀이 한 줄</div>
      <div>8일 뒤 <span style={{ color: BUTTER }}>경찰</span>이 왔다</div>
    </div>
  </AbsoluteFill>
);
