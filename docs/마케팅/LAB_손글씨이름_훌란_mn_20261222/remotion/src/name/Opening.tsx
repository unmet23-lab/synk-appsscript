// 손글씨이름 여는 장면 셋(2026-12-22) — 시간표와 고르는 칸은 timeline.ts(OPENING · T.open), 편마다 고르는 일은 새편.mjs(--여는장면)가 한다.
// 이름표를 화면 가득 당겨 찍은 그림이 무대다(위는 머리띠, 가운데 흰 종이, 아래 띠 — 좌우는 화면 밖까지). 물음과 이름 말풍선은 이름표 장면과 같은 자리라 넘어갈 때 글이 튀지 않는다.
// 이 파일은 Film.tsx와 서로 읽는다(Top3Film.tsx와 같은 꼴) — 맨 위에서 Film.tsx의 값을 쓰지 않고 컴포넌트 안에서만 쓴다.
import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { EN } from '../lib/fonts';
import type { Pt } from '../film/geo';
import { inkRatio, nameStrokes } from '../film/hangul';
import { CONFIG } from './config';
import { along, Bubble, C, clamp, HI, Ink, InkDefs, Piece, prog, sec, Sfx, TIP } from './Film';
import { at, DOUBLE, len, NAME, OPENING, PAIR, T, Timed, W } from './timeline';

const SEED = CONFIG.mongolian.toLowerCase();
const CX = 492; // 오른쪽 단추 안전선(920px) 안쪽 가운데 — 이름표 장면과 같다
const WIDE = 800; // 글자가 쓰는 폭(x 92~892)
const WOBBLE = 0.004; // 크게 쓰는 글씨는 떨림을 줄인다
const chars = [...CONFIG.hangul];
const PEN = inkRatio(CONFIG.hangul) / 0.115; // 획이 빽빽한 이름은 큰 글씨도 가늘게 쓴다

type Stroke = { d: string; syl: number };
type Band = { top: number; bottom: number; cy: number };
// 흰 종이 띠 — 담는 것의 높이에 맞춰 늘고, 위아래로 이름표 색이 남는다
const bandOf = (content: number): Band => {
  const top = 640;
  const h = Math.max(820, content + 300);
  return { top, bottom: top + h, cy: top + h / 2 };
};
// 이름 전체를 크게 — 세 글자까지 한 줄, 넷부터 두 줄
const rowsOf = (count: number) => (count <= 3 ? [count] : [Math.ceil(count / 2), Math.floor(count / 2)]);

const BigTag: React.FC<{ band: Band; children?: React.ReactNode; transform?: string }> = ({ band, children, transform }) => (
  <AbsoluteFill style={{ background: C.red }}>
    <AbsoluteFill style={{ transform, transformOrigin: `${CX}px ${band.cy}px` }}>
      <div style={{ position: 'absolute', left: -200, right: -200, top: -200, bottom: -200, background: 'linear-gradient(168deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0) 38%, rgba(20,8,4,0.26) 100%)' }} />
      <div style={{ position: 'absolute', left: -200, right: -200, top: band.top, bottom: 1920 - band.bottom, background: `linear-gradient(158deg, #FFFFFF 0%, ${C.paper} 46%, #EFEAE0 100%)`, boxShadow: 'inset 0 8px 16px rgba(40,20,10,0.22), inset 0 -4px 10px rgba(40,20,10,0.10)' }} />
      {children}
    </AbsoluteFill>
  </AbsoluteFill>
);

const BigMarker: React.FC<{ tip: Pt; lift: number; scale: number }> = ({ tip, lift, scale }) => (
  <Img
    src={staticFile('img/marker.png')}
    style={{
      position: 'absolute',
      left: tip[0] - TIP[0] * scale,
      top: tip[1] - TIP[1] * scale,
      width: 1066 * scale,
      height: 1047 * scale,
      transformOrigin: `${TIP[0] * scale}px ${TIP[1] * scale}px`,
      transform: `scale(${1 + 0.03 * lift})`,
      filter: `drop-shadow(${14 + 26 * lift}px ${22 + 34 * lift}px ${14 + 14 * lift}px rgba(40,25,10,${0.34 - 0.1 * lift}))`,
    }}
  />
);

// 펜 끝을 따라가는 눈 — 획 사이에서 튀지 않게 앞뒤 0.3초를 고르게 섞는다
const follow = (t: number, tipAt: (t: number) => Pt): Pt => {
  let x = 0, y = 0;
  const N = 9;
  for (let i = 0; i < N; i += 1) {
    const p = tipAt(Math.max(0, t + ((i - (N - 1) / 2) / N) * 0.6));
    x += p[0] / N;
    y += p[1] / N;
  }
  return [x, y];
};

// ① 쓰기먼저 — 첫 글자를 화면 가득. 획의 때는 이름표 장면의 첫 글자와 같아서(W.strokes) 넘어가면 그 글자가 이미 써져 있다
const S1 = 690;
const BAND1 = bandOf(S1);
const FIRST: Stroke[] = nameStrokes(chars[0], CX - 12, BAND1.cy, S1, 0, SEED, WOBBLE).strokes;
const WriteFirst: React.FC = () => {
  const t = sec(useCurrentFrame());
  const times = W.strokes.filter((s) => s.syl === 0);
  const big: Timed[] = FIRST.map((s, i) => ({ ...s, t: times[i].t }));
  const rest: Pt = [900, 1520];
  const pos = along(t, big, 0, 99, rest);
  const eye = follow(t, (u) => along(u, big, 0, 99, rest).tip);
  const z = interpolate(t, [0, T.open], [1.1, 1.0], { ...clamp, easing: Easing.inOut(Easing.quad) });
  return (
    <BigTag band={BAND1} transform={`translate(${(CX - eye[0]) * 0.09}px, ${(BAND1.cy - eye[1]) * 0.07}px) scale(${z})`}>
      <svg width={1080} height={1920} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
        <InkDefs />
        {big.map((s, k) => <Ink key={k} d={s.d} p={prog(t, s.t)} w={S1 * 0.1 * PEN} />)}
      </svg>
      <BigMarker tip={pos.tip} lift={1 - pos.down} scale={1.12} />
    </BigTag>
  );
};

// ② 완성먼저 — 다 쓴 이름이 보이고, 펜이 획을 거꾸로 되짚으며 지워 빈 종이로 돌아간다
const REWIND: readonly [number, number] = [0.8, 1.88];
const bigName = () => {
  const rows = rowsOf(chars.length);
  const gap = 20;
  const s = Math.min(390, Math.floor((WIDE - (rows[0] - 1) * gap) / rows[0]));
  const lead = s + 46;
  const band = bandOf(s + (rows.length - 1) * lead);
  const strokes: Stroke[] = [];
  let from = 0;
  rows.forEach((count, r) => {
    const cy = band.cy + (r - (rows.length - 1) / 2) * lead;
    nameStrokes(chars.slice(from, from + count).join(''), CX, cy, s, gap, `${SEED}-${r}`, WOBBLE).strokes.forEach((x) => strokes.push({ d: x.d, syl: from + x.syl }));
    from += count;
  });
  return { strokes, band, s };
};
const RewindName: React.FC = () => {
  const t = sec(useCurrentFrame());
  const { strokes, band, s } = React.useMemo(bigName, []);
  const n = strokes.length;
  const back = React.useMemo(() => {
    // 뒤에서부터 지운다 — 긴 획일수록 조금 더 걸린다
    const w = strokes.map((x) => 40 + len(x.d));
    const sum = w.reduce((a, b) => a + b, 0);
    const out: (readonly [number, number])[] = new Array(n);
    let u = REWIND[0];
    for (let i = n - 1; i >= 0; i -= 1) {
      const d = ((REWIND[1] - REWIND[0]) * w[i]) / sum;
      out[i] = [u, u + d];
      u += d;
    }
    return out;
  }, [strokes, n]);
  const inkOf = (i: number, u: number) => {
    const gone = interpolate(u, [back[i][0], back[i][1]], [0, 1], clamp);
    const drawn = i === n - 1 ? interpolate(u, [-0.2, 0.16], [0, 1], clamp) : 1;
    return drawn * (1 - gone);
  };
  const last = strokes[n - 1];
  const rest: Pt = [Math.min(at(last.d, 1)[0] + 90, 900), at(last.d, 1)[1] + 130];
  const tipAt = (u: number): Pt => {
    if (u <= 0.16) return at(last.d, inkOf(n - 1, u));
    if (u < REWIND[0]) {
      const p = interpolate(u, [0.16, 0.38, 0.6, REWIND[0]], [0, 1, 1, 0], { ...clamp, easing: Easing.inOut(Easing.quad) });
      const e = at(last.d, 1);
      return [e[0] + (rest[0] - e[0]) * p, e[1] + (rest[1] - e[1]) * p];
    }
    if (u >= REWIND[1]) return at(strokes[0].d, 0);
    const i = back.findIndex(([a, b]) => u >= a && u < b);
    return i < 0 ? at(strokes[0].d, 0) : at(strokes[i].d, inkOf(i, u));
  };
  // 획에서 획으로 건너뛸 때 펜이 순간이동하지 않게 앞뒤를 섞는다
  const mix = (u: number): Pt => {
    const ps = [-0.05, -0.025, 0, 0.025, 0.05].map((d) => tipAt(Math.max(0, u + d)));
    return [ps.reduce((a, p) => a + p[0], 0) / 5, ps.reduce((a, p) => a + p[1], 0) / 5];
  };
  const tip = t < 0.1 ? tipAt(t) : mix(t);
  const touching = t <= 0.16 || (t >= REWIND[0] && t < REWIND[1]);
  const z = interpolate(t, [0, T.open], [1.0, 1.06], clamp);
  const beat = 1 + 0.045 * Math.sin(Math.PI * interpolate(t, [0.14, 0.46], [0, 1], clamp));
  return (
    <BigTag band={band} transform={`scale(${z})`}>
      <svg width={1080} height={1920} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
        <InkDefs />
        <g transform={beat === 1 ? undefined : `translate(${CX} ${band.cy}) scale(${beat}) translate(${-CX} ${-band.cy})`}>
          {strokes.map((x, i) => <Ink key={i} d={x.d} p={inkOf(i, t)} w={s * 0.112 * PEN} />)}
        </g>
      </svg>
      <BigMarker tip={tip} lift={touching ? 0 : 1} scale={Math.min(1, s / 300)} />
    </BigTag>
  );
};

// ③ 조립 — 원래 말 조각(키릴 · 라틴 · 가나)을 적은 패가 하나씩 뒤집혀 한글이 되고, 끝에 한 이름으로 붙는다
const flipStart = (k: number) => 0.26 + k * Math.min(0.42, 1.26 / chars.length);
const FLIP = 0.3;
const JOIN = flipStart(chars.length - 1) + FLIP + 0.1;
// 두 번 적는 소리(DOUBLE) — 붙은 뒤 두 자리를 차례로 물들이고 「Л × 2?」를 띄운다
const LIT = JOIN + 0.16;
const ASK = LIT + 0.22;
const TileFlip: React.FC = () => {
  const t = sec(useCurrentFrame());
  const rows = rowsOf(chars.length);
  const join = interpolate(t, [JOIN, JOIN + 0.2], [0, 1], { ...clamp, easing: Easing.out(Easing.back(2.2)) });
  const wide = 24;
  const gap = wide - 18 * join;
  const w = Math.min(330, Math.floor((WIDE - (rows[0] - 1) * wide) / rows[0]));
  const h = Math.round(w * (rows.length > 1 ? 1.06 : 1.2));
  const band = bandOf(h * rows.length + wide * (rows.length - 1));
  const z = interpolate(t, [0, T.open], [1.0, 1.05], clamp) * (1 + 0.03 * Math.sin(Math.PI * interpolate(t, [JOIN, JOIN + 0.3], [0, 1], clamp)));
  let from = 0;
  return (
    <BigTag band={band} transform={`scale(${z})`}>
      {rows.flatMap((count, r) => {
        const base = from;
        from += count;
        const cy = band.cy + (r - (rows.length - 1) / 2) * (h + gap);
        return Array.from({ length: count }, (_, i) => {
          const k = base + i;
          const cx = CX + (i - (count - 1) / 2) * (w + gap);
          const settle = interpolate(t, [k * 0.03, k * 0.03 + 0.24], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
          const f0 = flipStart(k);
          const turn = interpolate(t, [f0, f0 + FLIP], [0, 180], { ...clamp, easing: Easing.inOut(Easing.cubic) });
          const jump = Math.sin(Math.PI * interpolate(t, [f0, f0 + FLIP + 0.1], [0, 1], clamp));
          const s = w * 0.72;
          const ink = nameStrokes(chars[k], w / 2, h / 2, s, 0, `${SEED}-${k}`, WOBBLE).strokes;
          const hot = NAME.hot[k];
          const face: React.CSSProperties = { position: 'absolute', inset: 0, borderRadius: 34, backfaceVisibility: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' };
          const piece = NAME.src[k];
          return (
            <div key={k} style={{ position: 'absolute', left: cx - w / 2, top: cy - h / 2, width: w, height: h, perspective: 1400, transform: `translateY(${-70 * (1 - settle) - 34 * jump}px) rotate(${(1 - settle) * (k % 2 ? 7 : -7)}deg)` }}>
              <div style={{ position: 'absolute', inset: 0, transformStyle: 'preserve-3d', transform: `rotateY(${turn}deg)` }}>
                <div style={{ ...face, background: hot ? C.red : C.brown, boxShadow: `0 ${14 + 16 * jump}px ${26 + 18 * jump}px rgba(40,25,10,0.30)` }}>
                  <span style={{ fontFamily: EN, fontWeight: 900, fontSize: Math.min(w * 0.5, (w * 0.78) / Math.max(1, [...piece].length * 0.62)), lineHeight: 1, color: '#FFFFFF' }}><Piece k={k} /></span>
                </div>
                <div style={{ ...face, background: '#FFFFFF', border: `7px solid ${hot ? C.red : C.brown}`, transform: 'rotateY(180deg)', boxShadow: `0 ${14 + 16 * jump}px ${26 + 18 * jump}px rgba(40,25,10,0.24)` }}>
                  <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: 'absolute', left: -7, top: -7, overflow: 'visible' }}>
                    {ink.map((x, q) => {
                      const a = f0 + FLIP * 0.5 + (q / ink.length) * 0.2;
                      return <Ink key={q} d={x.d} p={prog(t, [a, a + 0.12])} w={s * 0.118 * PEN} />;
                    })}
                    {ink.map((x, q) => {
                      const o = PAIR.get(`${k}-${q}`);
                      const a = LIT + (o ? o.side * 0.2 + o.q * 0.06 : 0);
                      return o ? <Ink key={`c${q}`} d={x.d} p={prog(t, [a, a + 0.12])} w={s * 0.118 * PEN} color={HI} /> : null;
                    })}
                  </svg>
                </div>
              </div>
            </div>
          );
        });
      })}
      {DOUBLE && t >= ASK ? (
        <div style={{ position: 'absolute', left: CX - 200, width: 400, top: band.cy - (h * rows.length + gap * (rows.length - 1)) / 2 - 138, display: 'flex', justifyContent: 'center' }}>
          <span style={{ background: HI, color: '#FFFFFF', fontFamily: EN, fontWeight: 900, fontSize: 68, lineHeight: 1, padding: '18px 40px 22px', borderRadius: 999, whiteSpace: 'nowrap', boxShadow: '0 12px 24px rgba(40,25,10,0.28)', transform: `scale(${interpolate(t, [ASK, ASK + 0.22], [0.5, 1], { ...clamp, easing: Easing.out(Easing.back(2.4)) })})` }}>{`${DOUBLE.mark.toUpperCase()} × 2?`}</span>
        </div>
      ) : null}
    </BigTag>
  );
};

export const Opening: React.FC = () => (
  <AbsoluteFill>
    <svg width={0} height={0} style={{ position: 'absolute' }}><InkDefs /></svg>
    {OPENING === '쓰기먼저' ? <WriteFirst /> : OPENING === '완성먼저' ? <RewindName /> : <TileFlip />}
    <Bubble at={0}>{NAME.mn}</Bubble>
  </AbsoluteFill>
);

// 여는 장면 소리 — 있는 효과음만 쓴다. 현지어 물음(0.05초~)보다 작게 둔다
export const OpeningSound: React.FC = () => {
  if (OPENING === null) return null;
  return (
    <>
      <Sfx src="sfx_cc0/whoosh.wav" at={T.open - 0.08} vol={0.22} />
      {OPENING === '완성먼저' ? (
        <>
          <Sfx src="sfx_cc0/pop.wav" at={0.14} vol={0.2} />
          <Sfx src="sfx/pencil_b.wav" at={REWIND[0]} from={0.5} dur={REWIND[1] - REWIND[0]} vol={0.24} />
        </>
      ) : null}
      {OPENING === '조립' ? (
        <>
          {chars.map((_, k) => <Sfx key={k} src="sfx_cc0/pop.wav" at={flipStart(k) + FLIP * 0.5} vol={0.22} />)}
          <Sfx src="sfx_cc0/sparkle.wav" at={JOIN + 0.06} vol={0.14} />
          {DOUBLE ? [LIT + 0.04, LIT + 0.24, ASK].map((x, k) => <Sfx key={`d${k}`} src="sfx_cc0/pop.wav" at={x} vol={k === 2 ? 0.22 : 0.16} />) : null}
        </>
      ) : null}
    </>
  );
};
