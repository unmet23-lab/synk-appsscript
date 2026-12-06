// LAB 몽골 M104 「편찮으세요」 — M73 「택시」 Film.tsx의 칸 · 소리 층을 가져와 머리 글을 살짝 기운 크림 레시피 카드로 바꾸고(교훈 L02 — 지난 편의 지붕등 · 수험표 · 남색 띠와 다른 꼴),
// 이름표 · 위 한 줄 대신 끝 줄 카드(누구에게 무엇을 — 교훈 L07 · L11)를 더했다. 교실 바탕 소리는 깔지 않는다(합성 잡음 금지 — 검사 ㉔, 맞는 실제 녹음이 창고에 없다).
// 본보기 ShotLayer처럼 칸을 깔고 칸마다 10% 천천히 다가간다(제작 절차 lab-whole-video). 말풍선은 본보기 「온전한 말풍선」(lab-lettering · 표정먼저 0.3초 · 안전선 65 · 920).
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { CUTS, Cut, END, FILM, FPS, fr, HEAD, PEPPER_TAG, SAYS, SCENE_FROM, SCENE_TO, SFX, VO } from './data';
import { 말풍선, OK } from './말풍선';

export { FPS };
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const INK = '#2B1B12';
const CARD = '#FFF8EC';
const TOMATO = '#E0573C';
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });

// 아직 받지 못한 샷(Flow가 막힌 날)은 그 샷의 시작 그림으로 칸을 메운다 — public/still(git 밖)
const 받은샷 = new Set(getStaticFiles().map((f) => f.name));

const 정지 = (c: Cut) => !받은샷.has(`vid/${c.vid}`);
const Shot: React.FC<{ c: Cut }> = ({ c }) => {
  const t = useCurrentFrame() / FPS;
  const 그림 = c.end2 && c.swap2 != null && t >= c.swap2 ? c.end2 : c.end && c.swap != null && t >= c.swap ? c.end : c.still ?? c.vid.replace('.mp4', '');
  return 받은샷.has(`vid/${c.vid}`) ? (
    <OffthreadVideo src={staticFile(`vid/${c.vid}`)} muted startFrom={fr(c.from ?? 0)} playbackRate={c.rate ?? 1} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  ) : (
    <Img src={staticFile(`still/${그림}.jpg`)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  );
};

const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  let z = (c.zoom ?? 1) * interpolate(t, [0, c.len], c.pull ? [1.14, 0.98] : [1, 1.1], { ...clamp, easing: Easing.inOut(Easing.quad) });
  let dx = 0;
  let dy = 0;
  if (정지(c)) {
    // 튐 — 0.25초 동안 1 → 1.05 → 1
    for (const p of [...(c.punch ?? []), ...(c.end && c.swap != null ? [c.swap] : []), ...(c.end2 && c.swap2 != null ? [c.swap2] : [])]) {
      const u = (t - p) / 0.25;
      if (u >= 0 && u <= 1) z *= 1 + 0.05 * Math.sin(Math.PI * u);
    }
    // 흔들기 — 재채기 순간부터 0.35초, 줄어드는 좌우 · 위아래(당김 1.06배 넘게라 가장자리가 안 보인다 — 칸 절반 × (배율 − 1) > 이동폭)
    if (c.shake && c.swap != null) {
      const u = t - c.swap;
      if (u >= 0 && u <= 0.35) {
        const k = 1 - u / 0.35;
        dx = 18 * k * Math.sin(u * 70);
        dy = 10 * k * Math.cos(u * 55);
        z = Math.max(z, 1.06);
      }
    }
  }
  return (
    <AbsoluteFill style={{ transform: `translate(${dx}px, ${dy}px) scale(${z})`, transformOrigin: `${c.ox ?? 50}% ${c.oy ?? 50}%` }}>
      <Shot c={c} />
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

// 크림 레시피 카드 — 위쪽 가운데에서 왼편으로, -3도 기울임 · 위 끝 토마토색 띠 한 줄. 0초 훅이라 표정먼저 없이 바로 뜬다
const Head: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: HEAD.top, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateX(-50px) translateY(${(1 - p) * -40}px) rotate(-3deg)` }}>
      <div style={{ background: CARD, border: `5px solid ${INK}`, borderRadius: 18, overflow: 'hidden', boxShadow: '0 14px 22px rgba(0,0,0,0.32)', textAlign: 'center' }}>
        <div style={{ height: 22, background: TOMATO }} />
        <div style={{ padding: '16px 40px 20px' }}>
          <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 54, color: INK, lineHeight: 1.15, whiteSpace: 'nowrap' }}>{HEAD.l1}</div>
          <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 52, color: '#3A2A12', lineHeight: 1.2, whiteSpace: 'nowrap', marginTop: 6 }}>
            {HEAD.l2.split('"아파?"').map((x, i, a) => (
              <React.Fragment key={i}>
                {x}
                {i < a.length - 1 ? <span style={{ fontFamily: KO, fontWeight: 900, color: TOMATO }}>"아파?"</span> : null}
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

// 끝 줄 카드 — 끝 반응 칸 위, 누구에게 무엇을 두 줄(한국어 낱말은 초록 — 맞는 말)
const EndCard: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < fr(END.at) || frame >= fr(END.to)) return null;
  const p = pop(frame, END.at);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 300, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5), transform: `translateX(-50px) scale(${0.9 + 0.1 * p})` }}>
      <div style={{ background: CARD, border: `5px solid ${INK}`, borderRadius: 18, padding: '18px 40px', boxShadow: '0 14px 22px rgba(0,0,0,0.32)', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {END.rows.map((r, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'baseline', gap: 18, whiteSpace: 'nowrap' }}>
            <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 54, color: INK }}>{r.mn}</span>
            <span style={{ fontFamily: KO, fontWeight: 900, fontSize: 74, color: OK }}>{r.ko}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

// 후추 이름표 — 짙은 알약에 한글 · 몽골어, 위로 향한 세모가 그라인더를 가리킨다(이모지 없음 — 교훈 P34)
const PepperTag: React.FC = () => {
  const frame = useCurrentFrame();
  const g = PEPPER_TAG;
  if (frame < fr(g.at) || frame >= fr(g.to)) return null;
  const p = pop(frame, g.at);
  const o = interpolate(frame, [fr(g.to) - 5, fr(g.to)], [1, 0], clamp);
  return (
    <AbsoluteFill style={{ opacity: Math.min(1, p * 1.5) * o }}>
      <svg width={1080} height={1920} style={{ position: 'absolute', left: 0, top: 0 }}>
        <polygon points={g.화살y > g.y ? `${g.화살x},${g.화살y} ${g.화살x - 22},${g.y + 50} ${g.화살x + 22},${g.y + 50}` : `${g.화살x},${g.화살y} ${g.화살x - 22},${g.y - 34} ${g.화살x + 22},${g.y - 34}`} fill="#E0A85C" stroke="#2B1B12" strokeWidth={4} strokeLinejoin="round" />
      </svg>
      <div style={{ position: 'absolute', left: g.x, top: g.y - 40, transform: `translateX(-50%) scale(${0.9 + 0.1 * p})`, display: 'flex', alignItems: 'baseline', gap: 14, background: 'rgba(43,27,18,0.92)', border: '5px solid #E0A85C', borderRadius: 14, padding: '10px 28px 12px', boxShadow: '0 8px 16px rgba(0,0,0,0.3)', whiteSpace: 'nowrap' }}>
        <span style={{ fontFamily: KO, fontWeight: 900, fontSize: 66, color: '#FFE45C' }}>{g.ko}</span>
        <span style={{ fontFamily: EN, fontWeight: 800, fontSize: 54, color: '#FFFFFF' }}>{g.mn}</span>
      </div>
    </AbsoluteFill>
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

// 한 장면 먼저(장면 심사) — 글 없이 그 장면의 소리째
export const SceneBare: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} />
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

export const Film: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts />
    <Head />
    <PepperTag />
    {SAYS.map((s, i) => <말풍선 key={i} w={s} />)}
    <EndCard />
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

// 표지 — 꽃이 된 선생님 눈 대신 가장 센 장면(깊이 숙인 몽글) 위에 레시피 카드(한국어 한마디 + 몽골어 물음). 인스타 격자는 가운데 3:4만 보여 y 240~1680 안에 둔다
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Img src={staticFile('still/s6.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920 }} />
    <div style={{ position: 'absolute', left: 0, right: 0, top: 320, display: 'flex', justifyContent: 'center', transform: 'translateX(-50px) rotate(-3deg)' }}>
      <div style={{ background: CARD, border: `5px solid ${INK}`, borderRadius: 18, overflow: 'hidden', boxShadow: '0 14px 22px rgba(0,0,0,0.32)', textAlign: 'center' }}>
        <div style={{ height: 24, background: TOMATO }} />
        <div style={{ padding: '18px 34px 22px' }}>
          <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 92, color: OK, lineHeight: 1.12, whiteSpace: 'nowrap' }}>편찮으세요?</div>
          <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 44, color: INK, lineHeight: 1.2, marginTop: 8, whiteSpace: 'nowrap' }}>Багшдаа "아파?" гэж хэлж болохгүй</div>
        </div>
      </div>
    </div>
  </AbsoluteFill>
);
