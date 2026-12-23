// LAB 몽골 M115 「됐어요」 — M112 「물은 셀프」 Film.tsx의 칸 · 소리 층 · 판본 틀을 가져와
// 머리 글을 흰 영수증(감열지 톱니)으로, 위 띠를 되감기 표시로 바꾸고, 우유 상자의 빈 노란 딱지에 「공짜」를 샷마다 얹었다(SIGN).
// 첫 칸은 핵심 장면(과자 탑)을 먼저 보이고 짧게 거꾸로 돌려 1분 전으로 돌아간다(Cut.되감기).
import React from 'react';
import { measureText } from '@remotion/layout-utils';
import { AbsoluteFill, Audio, Easing, Freeze, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { ANSWER, CUTS, Cut, FILM, FPS, fr, HEAD, READ_OF, SAYS, SCENE_FROM, SCENE_TO, SFX, SIGN, TOPLINES, VO } from './data';
import { NG, OK, 말풍선 } from './말풍선';
import { LocPack } from './판본';

export { FPS };
export const TOTAL_FRAMES = fr(FILM);
const MASTER = 0.8;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const PAPER = '#FBFAF6';
const INK = '#1E1A16';
const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });

// 상자 딱지 글 — 노란 별 딱지 안 「공짜」. 크게 보이는 칸(뜻)에만 그 나라 말을 한 줄 더 적는다
const SignText: React.FC<{ s: { b: [number, number, number, number]; 흐림?: number; 뜻?: boolean }; sub: string; font: string }> = ({ s, sub, font }) => {
  const [x0, y0, x1, y1] = s.b;
  const w = x1 - x0;
  const ko = w * (s.뜻 ? 0.32 : 0.35);
  return (
    <div style={{ position: 'absolute', left: x0, top: y0, width: w, height: y1 - y0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', transform: 'rotate(-4deg)', filter: s.흐림 ? `blur(${s.흐림}px)` : undefined }}>
      <div style={{ fontFamily: KO, fontWeight: 900, fontSize: ko, color: INK, lineHeight: 1, letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>공짜</div>
      {s.뜻 ? <div style={{ fontFamily: font, fontWeight: 800, fontSize: ko * 0.42, color: INK, lineHeight: 1.05, whiteSpace: 'nowrap', marginTop: ko * 0.06 }}>{sub}</div> : null}
    </div>
  );
};

const CutLayer: React.FC<{ c: Cut; pk?: LocPack; dir: string }> = ({ c, pk, dir }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const s = SIGN[c.vid];
  const sign = s && pk ? <SignText s={s} sub={pk.sign} font={pk.font} /> : null;
  const src = staticFile(`${dir}/${c.vid}.mp4`);
  const 꼴 = { width: '100%', height: '100%', objectFit: 'cover' } as const;
  const n = fr(c.len);
  // 되감기: from에서 1초 앞까지 이 칸 길이 안에 거꾸로 돌린다
  const video = c.되감기 ? (
    <Freeze frame={Math.max(0, fr(c.from ?? 0) - Math.round((Math.min(frame, n - 1) / Math.max(1, n - 1)) * FPS))}>
      <OffthreadVideo src={src} muted style={꼴} />
    </Freeze>
  ) : c.토막 ? (
    <>
      {c.토막.map((p, i, 다) => {
        const a = 다.slice(0, i).reduce((합, q) => 합 + q.len, 0);
        return (
          <Sequence key={i} from={fr(a)} durationInFrames={fr(a + p.len) - fr(a)} layout="none">
            <OffthreadVideo src={src} muted startFrom={fr(p.from)} playbackRate={p.rate} style={꼴} />
          </Sequence>
        );
      })}
    </>
  ) : (
    <OffthreadVideo src={src} muted startFrom={fr(c.from ?? 0)} playbackRate={c.rate ?? 1} style={꼴} />
  );
  if (c.focus) {
    const f = c.focus;
    return (
      <AbsoluteFill style={{ transform: `scale(${f.z}) translate(${(0.5 - f.x) * 100}%, ${(0.5 - f.y) * 100}%)`, transformOrigin: '50% 50%' }}>
        {video}
        {sign}
      </AbsoluteFill>
    );
  }
  const z0 = c.zoom ?? 1;
  const 길 = c.배율 ?? [[0, z0], [c.len, c.to ?? z0 * 1.05]];
  const z = interpolate(t, 길.map((k) => k[0]), 길.map((k) => k[1]), { ...clamp, easing: Easing.inOut(Easing.quad) });
  return (
    <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: `${c.ox ?? 50}% ${c.oy ?? 50}%` }}>
      {video}
      {sign}
    </AbsoluteFill>
  );
};

const Cuts: React.FC<{ from?: number; to?: number; pk?: LocPack; dir: string }> = ({ from = 0, to = FILM, pk, dir }) => (
  <>
    {CUTS.filter((c) => c.at < to - 0.001 && c.at + c.len > from + 0.001).map((c, i) => (
      <Sequence key={i} from={fr(c.at) - fr(from)} durationInFrames={fr(c.at + c.len) - fr(c.at)} layout="none">
        <CutLayer c={c} pk={pk} dir={dir} />
      </Sequence>
    ))}
  </>
);

// 흰 영수증 — 위아래가 톱니로 뜯긴 감열지. 바코드 줄은 장식(글 아님)
const W = 850; // 안전선 65~920 안을 꽉 채운다
const 톱니 = (w: number, h: number, 폭 = 28, 깊이 = 13) => {
  const n = Math.round(w / 폭);
  const s = w / n;
  const 위 = Array.from({ length: n }, (_, i) => `L ${(i + 0.5) * s} 0 L ${(i + 1) * s} ${깊이}`).join(' ');
  const 아래 = Array.from({ length: n }, (_, i) => `L ${w - (i + 0.5) * s} ${h} L ${w - (i + 1) * s} ${h - 깊이}`).join(' ');
  return `M 0 ${깊이} ${위} L ${w} ${h - 깊이} ${아래} Z`;
};
const 바코드 = [5, 2, 3, 6, 2, 2, 7, 3, 2, 5, 2, 6, 3, 2, 2, 5, 7, 2, 3, 2, 6, 2, 5, 3, 2, 7, 2, 3, 5, 2, 2, 6, 3, 2, 5, 2, 7, 3];

const Receipt: React.FC<{ h: number; children: React.ReactNode }> = ({ h, children }) => {
  let x = 0;
  return (
    <div style={{ position: 'relative', width: W, height: h }}>
      <svg width={W} height={h} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', filter: 'drop-shadow(0 12px 16px rgba(30,20,10,0.34))' }}>
        <path d={톱니(W, h)} fill={PAPER} />
        <g transform={`translate(${W / 2 - 바코드.reduce((a, b) => a + b, 0)}, ${h - 52})`} fill={INK} opacity={0.86}>
          {바코드.map((b, i) => {
            const r = i % 2 === 0 ? <rect key={i} x={x * 2} y={0} width={b * 2} height={24} /> : null;
            x += b;
            return r;
          })}
        </g>
      </svg>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 44, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>{children}</div>
    </div>
  );
};

// 머리 글 — 한 줄. 앞은 data.ts HEAD.ko(한글), 뒤는 판본 글 head
const Head: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  if (frame < fr(HEAD.at) || frame >= fr(HEAD.to)) return null;
  const o = interpolate(frame, [fr(HEAD.to) - 3, fr(HEAD.to)], [1, 0], clamp); // 0초 첫 프레임부터 물음이 보인다(새 쇼츠 첫 화면 규칙)
  return (
    <div style={{ position: 'absolute', left: 492 - W / 2, top: HEAD.top, opacity: o }}>
      <Receipt h={206}>
        <div style={{ whiteSpace: 'nowrap', color: INK, lineHeight: 1.1 }}>
          <span style={{ fontFamily: KO, fontWeight: 900, fontSize: 80 }}>{HEAD.ko}</span>
          <span style={{ fontFamily: pk.font, fontWeight: 800, fontSize: pk.headSize, marginLeft: 20 }}>{pk.head}</span>
        </div>
      </Receipt>
    </div>
  );
};

// 7칸 풀이 — 첫 화면의 영수증이 같은 자리에 다시 와서 스스로 답한다. 처음 글(네?)에 빨간 줄이 그어지고, 맞는 뜻이 초록으로 바뀌어 남는다
const Answer: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  if (frame < fr(ANSWER.at) || frame >= fr(ANSWER.to)) return null;
  const p = pop(frame, ANSWER.at);
  const 줄 = interpolate(frame, [fr(ANSWER.줄), fr(ANSWER.줄) + 5], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const 답 = frame >= fr(ANSWER.답);
  const q = pop(frame, ANSWER.답);
  const 앞 = 80;
  const 폰트 = pk.font.split(',')[0].replace(/['"]/g, '').trim();
  const 자리 = W - 64 - measureText({ text: HEAD.ko, fontFamily: 'SUIT', fontWeight: '900', fontSize: 앞 }).width - 20;
  const 크 = Math.min(pk.headSize, Math.floor((pk.headSize * 자리) / measureText({ text: pk.answer, fontFamily: 폰트, fontWeight: '800', fontSize: pk.headSize }).width));
  return (
    <div style={{ position: 'absolute', left: 492 - W / 2, top: HEAD.top - 14, opacity: Math.min(1, p * 1.5), transform: `translateY(${(1 - p) * -40}px)` }}>
      <Receipt h={206}>
        <div style={{ display: 'flex', alignItems: 'center', whiteSpace: 'nowrap', color: INK, lineHeight: 1.1 }}>
          <span style={{ fontFamily: KO, fontWeight: 900, fontSize: 앞 }}>{HEAD.ko}</span>
          {답 ? (
            <span style={{ fontFamily: pk.font, fontWeight: 800, fontSize: 크, marginLeft: 20, color: OK, transform: `scale(${0.84 + 0.16 * q})`, transformOrigin: '0% 50%', display: 'inline-block' }}>{pk.answer}</span>
          ) : (
            <span style={{ position: 'relative', fontFamily: pk.font, fontWeight: 800, fontSize: pk.headSize, marginLeft: 20, display: 'inline-block' }}>
              {pk.head}
              <span style={{ position: 'absolute', left: -8, right: -8, top: '54%', height: 10, borderRadius: 5, background: NG, transform: `scaleX(${줄})`, transformOrigin: '0% 50%' }} />
            </span>
          )}
        </div>
      </Receipt>
    </div>
  );
};

// 위 전환 띠 — 되감기 삼각형 둘과 「1분 전」. 말풍선 위 y 300, 앱 단추 자리를 피해 가운데 x 492
const TopLine: React.FC<{ pk: LocPack }> = ({ pk }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const i = TOPLINES.findIndex((x) => t >= x.at && t < x.to);
  if (i < 0) return null;
  const l = TOPLINES[i];
  const p = pop(frame, l.at);
  const o = interpolate(frame, [fr(l.to) - 5, fr(l.to)], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 0, width: 984, top: 300, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.5) * o, transform: `scale(${0.9 + 0.1 * p})` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 20, background: 'rgba(30,26,22,0.92)', borderRadius: 18, padding: '12px 38px 14px', boxShadow: '0 10px 20px rgba(0,0,0,0.28)' }}>
        <svg width={54} height={40} viewBox="0 0 54 40"><path d="M26 2 L2 20 L26 38 Z M52 2 L28 20 L52 38 Z" fill="#FFFFFF" /></svg>
        <span style={{ fontFamily: pk.font, fontWeight: 800, fontSize: pk.topSizes[i], color: '#FFFFFF', whiteSpace: 'nowrap' }}>{pk.tops[i]}</span>
      </div>
    </div>
  );
};

const Sound: React.FC<{ from: number; to: number; music: boolean }> = ({ from, to, music }) => (
  <>
    {music ? <Audio src={staticFile('bgm.wav')} volume={(i) => MASTER * 0.2 * interpolate(i, [fr(to - from) - 15, fr(to - from)], [1, 0], clamp)} endAt={fr(to - from)} /> : null}
    {VO.filter(([t]) => t >= from - 0.01 && t < to).map(([t, v, vol]) => (
      <Sequence key={`${t}-${v}`} from={fr(t - from)} layout="none">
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

// 한 장면 먼저(장면 심사) — 말풍선 없이 그 장면의 소리째(딱지 글은 그림의 일부라 둔다)
export const SceneBare: React.FC<{ p: LocPack }> = ({ p }) => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts from={SCENE_FROM} to={SCENE_TO} pk={p} dir="vid" />
    <Sound from={SCENE_FROM} to={SCENE_TO} music={false} />
  </AbsoluteFill>
);

// 미리보기: true면 시작 그림을 멈춘 영상으로 이어 본다(public/still — 굽기 전 이야기 확인용)
export const Film: React.FC<{ p: LocPack; 미리보기?: boolean }> = ({ p, 미리보기 }) => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <Cuts pk={p} dir={미리보기 ? 'still' : 'vid'} />
    <Head pk={p} />
    <TopLine pk={p} />
    <Answer pk={p} />
    {SAYS.map(({ 구름, ...s }, i) => (
      <말풍선
        key={i}
        w={{
          ...s,
          koParts: 구름 ? [[{ t: `${HEAD.ko} ` }, { t: p.yes }]] : s.koParts,
          read: READ_OF[i] >= 0 ? p.reads[READ_OF[i]] : undefined,
          읽크기: READ_OF[i] >= 0 ? p.readSizes[READ_OF[i]] : undefined,
          mean: p.means[i],
          뜻크기: p.meanSizes[i],
          글꼴: p.font,
          줄높이: Math.max(1.18, p.lineH),
        }}
      />
    ))}
    <Sound from={0} to={FILM} music={!미리보기} />
  </AbsoluteFill>
);

// 표지 — 과자 탑을 인 몽글과 놀란 직원(s5 1.0초) 위에 영수증 카드. 인스타 3:4 격자 y 240~1680 · x 65~920 안
export const Cover: React.FC<{ p: LocPack }> = ({ p }) => (
  <AbsoluteFill style={{ backgroundColor: '#1d1712' }}>
    <OffthreadVideo src={staticFile('vid/s5.mp4')} muted startFrom={fr(1.0)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
    <div style={{ position: 'absolute', left: 492 - W / 2, top: 290 }}>
      <Receipt h={262}>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 104, color: INK, lineHeight: 1.08, whiteSpace: 'nowrap' }}>됐어요?!</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 50, color: INK, lineHeight: 1.2, whiteSpace: 'nowrap', marginTop: 4 }}>{p.cover}</div>
      </Receipt>
    </div>
  </AbsoluteFill>
);
