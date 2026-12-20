// synkbrief B102 「휴대폰 화면 하나 보여 줬을 뿐인데 — 게임기 두 대」 본편 — 축 ② 실제 사건(2026년 11월 미국 사건 재연).
// 결(장부 머리말 「화면 결」): 재연 영상을 아래로 내리고 빈 위쪽은 같은 장면을 흐리게 깔아 채운 뒤 위 그늘, 그 위 큰 글(= 말). 검정 · 흰 + 버터 한 곳, SUIT 하나.
// 색 꼬리표 · 스티커 · 번호 동그라미 · 색 띠 · 색 상자 · 말풍선 없음. 얼굴은 나오지 않는다(손 · 몸통 · 뒷모습). 끝 2.2초는 고정 엔딩(lib/Ending.tsx).
// 큰 글 · 칸 · 끝 카드 틀은 B63 잔고증명서(synkbrief_잔고증명서_20261215)의 장면 코드를 가져와 고쳤고, 화면 금(Crack)을 더했다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { KO } from './lib/fonts';
import { Ending } from './lib/Ending';
import { BEAT, BGM, CARD, CARD_FROM, CRACKS, CUTS, END_FROM, FPS, LINES, SCENE_DUR, SHARE_FROM, SOUNDS, TAGS, TOTAL, VO, type Cut } from './timeline';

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
  const z = 1 + (c.push ?? 0.05) * p;
  const w = 1080 * c.k;
  const h = 1920 * c.k;
  const left = c.x ?? (1080 - w) / 2;
  // 박자에 한 번 당겨 들어감(9억 증명서 · 조회 화면의 빨간 줄)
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

// 「아무도」에 화면이 한 번 흔들린다
const Jolt: React.FC<{ at: number; from: number; children: React.ReactNode }> = ({ at, from, children }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const j = interpolate(t, [at - 0.02, at + 0.06, at + 0.24], [0, 1, 0], clamp);
  return <AbsoluteFill style={{ transform: `translateX(${j * 8}px) scale(${1 + j * 0.02})` }}>{children}</AbsoluteFill>;
};


// 화면 금 — at에 한 점에서 갈라져 0.35초 만에 퍼지고, 칸 끝까지 남는다(유리 금 · 흰 선 · 아주 옅은 그늘).
// 화면 전체 번쩍임은 가짜 컷 경계로 읽혀 뺐고, 갈라지는 순간 중심점에만 얇은 충격 링을 둔다. 금은 위 큰 글 자리(y < 780)에 들어가지 않는다
const RAYS: [number, number][] = [[-160, -10], [-120, 60], [-40, 110], [-75, 170], [20, 160], [70, 210], [130, 260], [-10, 300], [100, 330], [-140, 250], [160, 30], [-100, 330]];
export const Crack: React.FC<{ from: number; at: number; cx: number; cy: number; scale: number }> = ({ from, at, cx, cy, scale }) => {
  const f = useCurrentFrame();
  const t = from + f / FPS;
  const p = interpolate(t, [at, at + 0.35], [0, 1], { ...clamp, easing: EASE_OUT });
  if (p <= 0) return null;
  const len = 520 * scale;
  const clipId = `crack-clip-${Math.round(from * 100)}`;
  const ringR = interpolate(t, [at, at + 0.32], [18 * scale, Math.min(176, 168 * scale)], { ...clamp, easing: EASE_OUT });
  const ringO = interpolate(t, [at, at + 0.05, at + 0.32], [0, 0.52, 0], clamp);
  return (
    <AbsoluteFill style={{ zIndex: 4, pointerEvents: 'none' }}>
      <svg width={1080} height={1920} style={{ position: 'absolute', inset: 0 }}>
        <defs>
          <clipPath id={clipId}>
            <rect x={0} y={780} width={1080} height={1140} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`}>
          {RAYS.map(([deg, l], i) => {
            const a = ((deg - 90) * Math.PI) / 180;
            const L = (len * (0.45 + (l % 200) / 300)) * p;
            const mx = cx + Math.cos(a) * L * 0.5 + (i % 2 ? 14 : -12) * scale;
            const my = cy + Math.sin(a) * L * 0.5 + (i % 3 ? -10 : 12) * scale;
            const ex = cx + Math.cos(a) * L;
            const ey = cy + Math.sin(a) * L;
            return <polyline key={i} points={`${cx},${cy} ${mx},${my} ${ex},${ey}`} fill="none" stroke="rgba(255,255,255,0.92)" strokeWidth={(i % 3 ? 5 : 8) * scale} strokeLinejoin="miter" style={{ filter: 'drop-shadow(0 0 3px rgba(0,0,0,0.65))' }} />;
          })}
          {[60, 120].map((r, i) => (
            <circle key={`r${i}`} cx={cx} cy={cy} r={r * scale * p} fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth={2 * scale} strokeDasharray={`${18 * scale} ${26 * scale}`} />
          ))}
          {ringO > 0 ? <circle cx={cx} cy={cy} r={ringR} fill="none" stroke={`rgba(255,255,255,${ringO})`} strokeWidth={2.2 * scale} /> : null}
        </g>
      </svg>
    </AbsoluteFill>
  );
};

// 「AI로 만든 가짜 같다」(13.85~17.35초) — 재연 영상 대신 어두운 폰 한 대. 확인 체크가 「AI로」에 일곱 조각으로 갈라져 흩어지고,
// 빈 점선 원과 작은 회색 한 줄만 남는다. 위(y < 760)는 꼬리말과 큰 글 자리로 비우고, 그림은 모두 y 790 아래 · x 84~920 안에 둔다.
// 색은 먹(#0A0A0A) · 화면(#121212) · 테(#2B2B2B) · 흰/회색 · 초록 체크(#19C838)뿐(버터는 위 큰 글 한 곳에만)
const FAKE_FROM = 13.85;
const FAKE_TO = 17.35;
const PHONE = { left: 292, top: 845, w: 496, h: 870, r: 54 };
const ICON = { cx: 540, cy: 1205, r: 104 };
const CHECK_GREEN = '#19C838';
const SPLIT = { x: -6, y: 6 }; // 원 안의 균열점(아이콘 중심 기준)
// 조각 경계 각(SVG 좌표, 90° = 아래). 아래 90°에서 나뉘어 아래 두 조각은 좌우 대각 아래로 갈라진다
const SHARD_EDGES = [30, 90, 150, 200, 255, 300, 345, 390];
const SHARDS = SHARD_EDGES.slice(0, -1).map((a0, i) => {
  const a1 = SHARD_EDGES[i + 1];
  const rad = (d: number) => (d * Math.PI) / 180;
  const pt = (d: number, r: number) => `${SPLIT.x + Math.cos(rad(d)) * r},${SPLIT.y + Math.sin(rad(d)) * r}`;
  const mid = (a0 + a1) / 2;
  const dir = i === 0 ? 26 : i === 1 ? 154 : mid; // 아래 두 조각은 더 옆으로 비켜 아래 한 줄을 가리지 않게
  const gx = SPLIT.x + Math.cos(rad(mid)) * 66;
  const gy = SPLIT.y + Math.sin(rad(mid)) * 66;
  return {
    poly: `${SPLIT.x},${SPLIT.y} ${pt(a0, 230)} ${pt(mid, 230)} ${pt(a1, 230)}`,
    edges: [a0, a1].map((d) => ({ x: SPLIT.x + Math.cos(rad(d)) * 112, y: SPLIT.y + Math.sin(rad(d)) * 112 })),
    ux: Math.cos(rad(dir)),
    uy: Math.sin(rad(dir)),
    gx,
    gy,
    drift: 105 + ((i * 37) % 31), // 105~135px
    spin: (i % 2 ? -1 : 1) * (14 + ((i * 29) % 21)), // 14°~34°
  };
});

const CheckIcon: React.FC = () => (
  <>
    <circle cx={0} cy={0} r={ICON.r} fill={CHECK_GREEN} />
    <polyline points="-46,2 -14,34 50,-34" fill="none" stroke="#fff" strokeWidth={18} strokeLinecap="round" strokeLinejoin="round" />
  </>
);

const FakeAppBreak: React.FC = () => {
  const f = useCurrentFrame();
  const t = FAKE_FROM + f / FPS;
  const u = interpolate(t, [FAKE_FROM, FAKE_TO], [0, 1], clamp);
  const el = t - FAKE_FROM;
  const broken = t >= BEAT.ai;
  const dt = Math.max(0, t - BEAT.ai);
  const tail = FAKE_TO - BEAT.ai;
  // 폰 전체가 3.5초 내내 고르게 다가온다
  const zoom = 0.96 + 0.1 * u;
  const lift = 10 - 20 * u;
  // 화면 안 격자와 스캔 선 — 멈추지 않고 흐른다
  const GRID = 31;
  const off = (el * 22) % GRID;
  const scanY = ((el * 290) % (PHONE.h + 120)) - 60;
  // 갈라지기 전 떨림 — 「AI로」에 가까울수록 커진다
  const amp = broken ? 0 : interpolate(t, [FAKE_FROM + 0.55, BEAT.ai], [0, 4.5], { ...clamp, easing: Easing.in(Easing.quad) });
  const jx = Math.sin(t * 53) * amp;
  const jy = Math.cos(t * 41) * amp;
  const slices = amp > 0.6 ? [0, 1, 2] : [];
  // 갈라진 뒤 — 0.35초 첫 분리 + 끝까지 이어지는 선형 흐름 · 회전
  const split = interpolate(dt, [0, 0.35], [0, 45], { ...clamp, easing: EASE_OUT });
  const flow = interpolate(dt, [0, tail], [0, 1], clamp);
  const shardO = interpolate(dt, [0, tail], [1, 0.55], clamp);
  const ghostO = interpolate(dt, [0.1, 0.6], [0, 1], { ...clamp, easing: EASE_OUT });
  const noteP = interpolate(dt, [0.35, 0.85], [0, 1], { ...clamp, easing: EASE_OUT });
  return (
    <AbsoluteFill style={{ backgroundColor: INK, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, transform: `translateY(${lift}px) scale(${zoom})`, transformOrigin: `540px ${PHONE.top + PHONE.h / 2}px` }}>
        <div style={{ position: 'absolute', left: PHONE.left, top: PHONE.top, width: PHONE.w, height: PHONE.h, borderRadius: PHONE.r, border: '1.5px solid #2B2B2B', background: '#121212', overflow: 'hidden', boxSizing: 'border-box' }}>
          <svg width={PHONE.w} height={PHONE.h} style={{ position: 'absolute', inset: 0 }}>
            {Array.from({ length: Math.ceil(PHONE.w / GRID) + 2 }, (_, i) => (
              <line key={`v${i}`} x1={i * GRID - off} y1={0} x2={i * GRID - off} y2={PHONE.h} stroke="rgba(255,255,255,0.065)" strokeWidth={1} />
            ))}
            {Array.from({ length: Math.ceil(PHONE.h / GRID) + 2 }, (_, i) => (
              <line key={`h${i}`} x1={0} y1={i * GRID + off - GRID} x2={PHONE.w} y2={i * GRID + off - GRID} stroke="rgba(255,255,255,0.065)" strokeWidth={1} />
            ))}
            <line x1={0} y1={scanY} x2={PHONE.w} y2={scanY} stroke="rgba(255,255,255,0.18)" strokeWidth={1} />
            <rect x={PHONE.w / 2 - 44} y={22} width={88} height={8} rx={4} fill="#2B2B2B" />
          </svg>
        </div>
        <svg width={1080} height={1920} style={{ position: 'absolute', inset: 0 }}>
          <defs>
            <clipPath id="fab-safe">
              <rect x={0} y={780} width={1080} height={1140} />
            </clipPath>
            <clipPath id="fab-circle">
              <circle cx={0} cy={0} r={ICON.r} />
            </clipPath>
            {SHARDS.map((s, i) => (
              <clipPath key={`sc${i}`} id={`fab-shard-${i}`}>
                <polygon points={s.poly} />
              </clipPath>
            ))}
            {slices.map((k) => (
              <clipPath key={`bc${k}`} id={`fab-band-${k}`}>
                <rect x={-140} y={(((el * 0.9 + k * 0.37) % 1) * 240) - 120} width={280} height={7 + k * 3} />
              </clipPath>
            ))}
          </defs>
          <g clipPath="url(#fab-safe)">
          {!broken ? (
            <g transform={`translate(${ICON.cx + jx},${ICON.cy + jy})`}>
              <circle cx={0} cy={0} r={128} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth={1} />
              <CheckIcon />
              {slices.map((k) => (
                <g key={`b${k}`} clipPath={`url(#fab-band-${k})`}>
                  <g transform={`translate(${Math.sin(t * 31 + k * 2.1) * amp * 4},0)`}>
                    <rect x={-140} y={-140} width={280} height={280} fill="#121212" />
                    <CheckIcon />
                  </g>
                </g>
              ))}
            </g>
          ) : (
            <>
              <g transform={`translate(${ICON.cx},${ICON.cy}) rotate(${dt * 14})`} opacity={ghostO}>
                <circle cx={0} cy={0} r={102} fill="none" stroke="rgba(255,255,255,0.34)" strokeWidth={2} strokeDasharray="9 10" />
              </g>
              {SHARDS.map((s, i) => {
                const d = split + s.drift * flow;
                const x = ICON.cx + s.ux * d;
                const y = ICON.cy + s.uy * d;
                const rot = s.spin * flow + (s.spin > 0 ? 3 : -3) * (split / 45);
                return (
                  <g key={`s${i}`} opacity={shardO} transform={`translate(${x},${y}) translate(${s.gx},${s.gy}) rotate(${rot}) translate(${-s.gx},${-s.gy})`}>
                    <g clipPath={`url(#fab-shard-${i})`}>
                      <CheckIcon />
                    </g>
                    <g clipPath="url(#fab-circle)">
                      {s.edges.map((e, j) => (
                        <line key={j} x1={SPLIT.x} y1={SPLIT.y} x2={e.x} y2={e.y} stroke="rgba(255,255,255,0.38)" strokeWidth={1.5} />
                      ))}
                    </g>
                  </g>
                );
              })}
            </>
          )}
          </g>
        </svg>
        {broken ? (
          <div style={{ position: 'absolute', left: PHONE.left, top: 1384, width: PHONE.w, textAlign: 'center', fontFamily: KO, fontSize: 30, fontWeight: 500, lineHeight: 1.3, color: 'rgba(255,255,255,0.45)', whiteSpace: 'nowrap', opacity: noteP, transform: `translateY(${(1 - noteP) * 12}px)` }}>
            확인 안 된 가짜 화면
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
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

const TagLine: React.FC<{ b: string; i: string; top?: number }> = ({ b, i, top = TAG_TOP }) => (
  <div style={{ position: 'absolute', left: X, top, fontFamily: KO, fontWeight: 700, fontSize: 40, letterSpacing: '0.01em', lineHeight: 1.2, color: '#fff', whiteSpace: 'nowrap', textShadow: '0 1px 5px rgba(0,0,0,0.6)', zIndex: 5 }}>
    {b}
    <span style={{ display: 'inline-block', width: 2, height: 30, margin: '0 20px', background: 'rgba(255,255,255,0.42)', verticalAlign: '-3px' }} />
    <span style={{ fontWeight: 500, opacity: 0.74 }}>{i}</span>
  </div>
);

// 저장 카드 — 큰 두 줄과 확인 석 줄. 뒤에는 창구에서 주문 번호를 넣는 그림을 어둡게 깐다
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
      <Img src={staticFile('img/i_lookup.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, objectFit: 'cover', opacity: 0.55, transform: `scale(${1.04 + (f / FPS) * 0.02})` }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, rgba(10,10,10,1) 0px, rgba(10,10,10,0.95) 720px, rgba(10,10,10,0.6) 1300px, rgba(10,10,10,0.4) 100%)' }} />
      <p style={{ position: 'absolute', left: X, top: 292, margin: 0, fontFamily: KO, fontSize: 34, fontWeight: 700, letterSpacing: '0.01em', lineHeight: 1.2, whiteSpace: 'nowrap', color: '#fff' }}>
        우리 가게에서 막으려면<span style={{ fontWeight: 500, opacity: 0.7, marginLeft: 16 }}>저장해 두세요</span>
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
        {c.a <= BEAT.nobody && BEAT.nobody < c.b ? <Jolt at={BEAT.nobody} from={c.a}><Shot c={c} /></Jolt> : <Shot c={c} />}
      </Seq>
    ))}
    <Seq a={FAKE_FROM} b={FAKE_TO}><FakeAppBreak /></Seq>
    {CRACKS.map((k, i) => (
      <Seq key={`k${i}`} a={k.a} b={k.b}><Crack from={k.a} at={k.at} cx={k.cx} cy={k.cy} scale={k.scale} /></Seq>
    ))}
    <Big />
    {TAGS.map((g, i) => (
      <Seq key={`t${i}`} a={g.a} b={g.b}><TagLine b={g.head} i={g.tail} /></Seq>
    ))}
    <Seq a={CARD_FROM} b={SHARE_FROM}><Card /></Seq>
    <Seq a={END_FROM} b={TOTAL}><Ending channel="synkbrief" /></Seq>
    <Sound />
  </AbsoluteFill>
);

// 한 장면 심사용(말 없이) — 폰 체크 · 엄지 · 금 3.6초 → 상자 챙김
const SC = 3.6;
export const Scene: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <Seq a={0} b={SC}><Shot c={CUTS[0]} /></Seq>
    <Seq a={SC} b={SCENE_DUR}><Shot c={{ ...CUTS[1], a: SC, b: SCENE_DUR }} /></Seq>
    <Seq a={0} b={SC}><Crack from={0} at={BEAT.crack} cx={CRACKS[0].cx} cy={CRACKS[0].cy} scale={1} /></Seq>
    <Seq a={0} b={LINES[0].to}><BigBlock lines={LINES[0].lines} at={[0]} size={LINES[0].size} from={0} /></Seq>
    <Seq a={LINES[1].from} b={SC}><BigBlock lines={LINES[1].lines} at={[0, 0]} size={LINES[1].size} from={0} /></Seq>
    <Seq a={SC} b={SCENE_DUR}><BigBlock lines={LINES[2].lines} at={[0, 0]} size={LINES[2].size} from={0} /></Seq>
    <Seq a={0} b={SC}><TagLine b={TAGS[0].head} i={TAGS[0].tail} /></Seq>
    <Seq a={SC} b={SCENE_DUR}><TagLine b={TAGS[1].head} i={TAGS[1].tail} /></Seq>
    <Audio src={staticFile('bgm.wav')} volume={(fr) => interpolate(fr, [0, 8, sec(SCENE_DUR) - 15, sec(SCENE_DUR)], [0.1, 0.16, 0.16, 0], clamp) * MASTER} />
  </AbsoluteFill>
);

// 표지(1080x1920 한 장) — 폰 체크 · 엄지 · 상자 + 큰 글 두 줄(버터 한 곳)
export const Cover: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <Img src={staticFile('img/i_counter.jpg')} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, objectFit: 'cover' }} />
    <TopShade h={760} />
    <TagLine b="AI 재연 장면" i="2026년 11월 미국 실제 사건" />
    <div style={{ position: 'absolute', left: X, top: TEXT_TOP, fontFamily: KO, fontWeight: 800, fontSize: 108, letterSpacing: '-0.045em', lineHeight: 1.1, color: '#fff', whiteSpace: 'nowrap', zIndex: 5 }}>
      <div>휴대폰 화면 하나로</div>
      <div>게임기 <span style={{ color: BUTTER }}>두 대</span></div>
    </div>
  </AbsoluteFill>
);
