// LAB 몽골 M73 「택시에서 네 마디」 — M67 「계산할때」 Film.tsx의 칸 · 소리 층을 가져와 머리 글을 노란 택시 지붕등 꼴로 바꾸고(교훈 L02 — 지난 편의 하얀 영수증 · 민트 수험표와 다른 꼴),
// 회상 칸 대신 7칸의 기숙사 이름표(기획 점검 2차)와 차 안 바탕 소리(실제 녹음 — 달릴 때 크고 섰을 때 작게)를 더했다.
// 본보기 ShotLayer처럼 칸을 깔고 칸마다 10% 천천히 다가간다(제작 절차 lab-whole-video). 말풍선은 본보기 「온전한 말풍선」(lab-lettering · 표정먼저 0.3초).
// 12-13 판본 틀로 옮김(밤 판본 회차 — 집에가고싶어 · 덥다뜨겁다를 본뜸): Film은 판본 글 꾸러미 p(판본.ts LocPack)를 받아 글과 글꼴 · 글자 크기만 바꾼다. 그림 · 소리 · 박자 · 카메라는 그대로다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { AMB, CUTS, Cut, DORM_TAGS, FILM, FPS, fr, HEAD, READ_OF, SAYS, SCENE_FROM, SCENE_TO, SFX, TOPLINES, VO } from './data';
import { LocPack } from './판본';
import { 말풍선 } from './말풍선';

export { FPS };
export const TOTAL_FRAMES = fr(FILM);
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const INK = '#2B1B12';
const PAPER = '#FFFFFF';
const LAMP = '#FFD23F';
const LAMP_EDGE = '#E0A800';
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });

// 아직 받지 못한 샷(Flow가 막힌 날)은 그 샷의 시작 그림으로 칸을 메운다 — public/still(git 밖)
const 받은샷 = new Set(getStaticFiles().map((f) => f.name));

const Shot: React.FC<{ c: Cut }> = ({ c }) =>
  받은샷.has(`vid/${c.vid}`) ? (
    <OffthreadVideo src={staticFile(`vid/${c.vid}`)} muted startFrom={fr(c.from ?? 0)} playbackRate={c.rate ?? 1} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  ) : (
    <Img src={staticFile(`still/${c.vid.replace('.mp4', '.jpg')}`)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  );

const CutLayer: React.FC<{ c: Cut }> = ({ c }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const z = (c.zoom ?? 1) * interpolate(t, [0, c.len], c.pull ? [1.14, 0.98] : [1, 1.1], { ...clamp, easing: Easing.inOut(Easing.quad) });
  return (
    <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: `${c.ox ?? 50}% ${c.oy ?? 50}%` }}>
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

// 노란 택시 지붕등 — 위쪽 가운데, 둥근 윗머리의 노란 등에 짙은 받침 띠. 0초 훅이라 표정먼저 없이 바로 뜬다
// 첫 줄은 판본 글 head(크기 headSize), 네 줄 목록은 headList(크기 listSize) — 글꼴 font, 줄 높이는 원래 값(1.12 · 1.22)보다 lineH가 클 때만 lineH
const Head: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const p = pop(frame, HEAD.at);
  const o = interpolate(frame, [fr(HEAD.to) - 5, fr(HEAD.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: HEAD.top, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateX(-48px) translateY(${(1 - p) * -40}px)` }}>
      <div style={{ filter: 'drop-shadow(0 12px 14px rgba(0,0,0,0.38))', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ background: LAMP, border: `5px solid ${LAMP_EDGE}`, borderRadius: '44px 44px 14px 14px', padding: '18px 34px 18px', textAlign: 'center' }}>
          <div style={{ fontFamily: pk.font, fontWeight: 800, fontSize: pk.headSize, color: INK, lineHeight: Math.max(1.12, pk.lineH), whiteSpace: 'nowrap' }}>{pk.head}</div>
          <div style={{ height: 4, background: 'rgba(43,27,18,0.35)', borderRadius: 2, margin: '12px 10px 10px' }} />
          {pk.headList.map((l, i) => (
            <div key={i} style={{ fontFamily: pk.font, fontWeight: 700, fontSize: pk.listSize, color: '#3A2A12', lineHeight: Math.max(1.22, pk.lineH), whiteSpace: 'nowrap', textAlign: 'left' }}>{l}</div>
          ))}
        </div>
        <div style={{ width: '62%', height: 16, background: '#2B2B2B', borderRadius: '0 0 8px 8px' }} />
      </div>
    </div>
  );
};

// 기숙사 이름표 — 크림 알약에 한글 · 몽골어, 위로 향한 작은 세모가 민트 지붕을 가리킨다(이모지 없음 — 교훈 P34)
// 둘째 줄은 판본 글 dorm(크기 dormSize · 글꼴 font)
const DormTag: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  const DORM_TAG = DORM_TAGS.find((g) => frame >= fr(g.at) && frame < fr(g.to));
  if (!DORM_TAG) return null;
  const p = pop(frame, DORM_TAG.at);
  const o = interpolate(frame, [fr(DORM_TAG.to) - 5, fr(DORM_TAG.to)], [1, 0], clamp);
  const { x, y, 화살x, 화살y } = DORM_TAG;
  return (
    <AbsoluteFill style={{ opacity: Math.min(1, p * 1.5) * o }}>
      <svg width={1080} height={1920} style={{ position: 'absolute', left: 0, top: 0 }}>
        <polygon points={`${화살x},${화살y} ${화살x - 22},${y - 34} ${화살x + 22},${y - 34}`} fill="#7FD3B8" stroke="#1E302C" strokeWidth={4} strokeLinejoin="round" />
      </svg>
      <div style={{ position: 'absolute', left: x, top: y - 40, transform: `translateX(-50%) scale(${0.9 + 0.1 * p})`, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, background: 'rgba(30,48,44,0.92)', border: '5px solid #7FD3B8', borderRadius: 14, padding: '10px 30px 12px', boxShadow: '0 8px 16px rgba(0,0,0,0.3)', whiteSpace: 'nowrap' }}>
        <span style={{ fontFamily: KO, fontWeight: 900, fontSize: 66, color: '#FFE45C' }}>{DORM_TAG.ko}</span>
        <span style={{ fontFamily: pk.font, fontWeight: 800, fontSize: pk.dormSize, color: '#FFFFFF' }}>{pk.dorm}</span>
      </div>
    </AbsoluteFill>
  );
};

// 위 한 줄 — 짙은 알약에 흰 글. 글은 판본 글 tops[i](크기 topSizes[i] · 글꼴 font)
const TopLine: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const i = TOPLINES.findIndex((x) => t >= x.at && t < x.to);
  if (i < 0) return null;
  const l = TOPLINES[i];
  const p = pop(frame, l.at);
  const o = interpolate(frame, [fr(l.to) - 5, fr(l.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 300, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `translateX(-48px) scale(${0.9 + 0.1 * p})` }}>
      <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(43,27,18,0.88)', borderRadius: 999, padding: '14px 40px', boxShadow: '0 10px 20px rgba(0,0,0,0.3)' }}>
        <span style={{ fontFamily: pk.font, fontWeight: 800, fontSize: pk.topSizes[i], color: PAPER, whiteSpace: 'nowrap' }}>{pk.tops[i]}</span>
      </div>
    </div>
  );
};

// 차 안 바탕 크기 — AMB 점을 이어 그 프레임의 크기를 낸다
const ambAt = (t: number) => {
  for (let i = 1; i < AMB.length; i++) {
    if (t <= AMB[i][0]) return interpolate(t, [AMB[i - 1][0], AMB[i][0]], [AMB[i - 1][1], AMB[i][1]], clamp);
  }
  return AMB[AMB.length - 1][1];
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.16 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
    <Audio src={staticFile('sfx/amb.wav')} startFrom={fr(from)} endAt={fr(to)} volume={(i) => MASTER * ambAt(from + i / FPS)} />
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

// p = 판본 글(MN 몽골 정본 · 그 밖의 나라) — 글만 바뀌고 그림 · 소리 · 박자는 같다.
// 옮기기 전에는 글 자리마다 EN(lib/fonts — --kids-font가 없으면 'Inter Tight', 'SUIT')을 썼다. 이제 판본 글 font를 직접 준다(몽골판 font는 EN이 풀리는 줄 그대로).
// 말풍선 줄 높이는 원래 값 1.18보다 lineH가 클 때만 lineH. 읽는 법은 배우는 말 칸만(READ_OF).
export const Film: React.FC<{ p: LocPack }> = ({ p }) => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts />
    <Head pk={p} />
    <DormTag pk={p} />
    <TopLine pk={p} />
    {SAYS.map((s, i) => (
      <말풍선
        key={i}
        w={{ ...s, read: READ_OF[i] >= 0 ? p.reads[READ_OF[i]] : undefined, 읽크기: READ_OF[i] >= 0 ? p.readSizes[READ_OF[i]] : undefined, mean: p.means[i], 뜻크기: p.meanSizes[i], 글꼴: p.font, 줄높이: Math.max(1.18, p.lineH) }}
      />
    ))}
    <Sound from={0} to={FILM} music />
  </AbsoluteFill>
);

// 표지 — 눈 감고 쑥스러운 몽글 뒤로 기숙사가 지나가는 장면 위에 노란 지붕등(한국어 한마디 + 몽골어 약속). 인스타 격자는 가운데 3:4만 보여 y 240~1680 안에 둔다
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Img src={staticFile('still/s6.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920 }} />
    <div style={{ position: 'absolute', left: 0, right: 0, top: 300, display: 'flex', justifyContent: 'center', transform: 'translateX(-48px)' }}>
      <div style={{ filter: 'drop-shadow(0 12px 14px rgba(0,0,0,0.38))', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ background: LAMP, border: `5px solid ${LAMP_EDGE}`, borderRadius: '44px 44px 14px 14px', padding: '20px 40px 22px', textAlign: 'center' }}>
          <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 84, color: INK, lineHeight: 1.12, whiteSpace: 'nowrap' }}>여기서 세워 주세요!</div>
          <div style={{ height: 4, background: 'rgba(43,27,18,0.35)', borderRadius: 2, margin: '12px 10px 10px' }} />
          <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 52, color: INK, lineHeight: 1.2 }}>Таксинд хэлэх 4 хэллэг</div>
        </div>
        <div style={{ width: '62%', height: 18, background: '#2B2B2B', borderRadius: '0 0 8px 8px' }} />
      </div>
    </div>
  </AbsoluteFill>
);
