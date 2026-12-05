// LAB 몽골 M60 「-어라 · 또 와라」(11-17 07시 회차) — 판 일곱 장(판/_판짜기.py가 1080×1920으로 짠 판), 칸마다 밀어 들어가는 고정 카메라.
// 화면 글: 말은 말하는 이의 머리 위 말풍선(한글 + 키릴 읽기 + 몽골 뜻 세 줄), 위 빈 벽 자리에 「-어라」 카드와 「돌아가는 날」 한 줄.
// 11-26 판본 틀: 그 나라 글(말풍선의 읽는 법 · 뜻, 이름표의 「= 뜻」 줄, 공항 한 줄)과 글꼴 · 글자 크기 · 줄 높이 하한은 판본 꾸러미 p(./판본/<KEY>.json — ./판본.ts)에서 받는다.
// 그림 · 한국어 · 소리 · 박자 · 카메라는 그대로다(옛 data.ts MN은 판본 MN.json으로 옮겼다). 말풍선 · 이름표 글은 원래대로 한 줄(nowrap)이고,
// 공항 한 줄만 줄 바꿈 문자와 폭 760px 자동 줄 바꿈을 받는다(pre-line · maxWidth — 판본 지도 상자와 같은 셈, 몽골판 두 줄은 760px보다 좁아 화면이 같다).
// 12-05 원본 고칠 것: 이름표 2.2초 · 공항 한 줄 1.8초로 늘리고(data.ts T), 판본 글이 채운 판본만 첫 칸 상황 줄(sit, 0~3.7초)과
// 이름표 보기 넷의 뜻 줄(cardExMeans — 「먹어라 = …」 한 줄씩)을 낸다. 두 칸이 빈 판본(몽골판 포함)은 옛 화면 그대로다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, random, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { KO } from '../lib/fonts';
import { CELLS, FPS, KO_CARD_EX, KO_LINES, KO_TEXT, SFX, SHAKES, T, TOTAL, VO } from './data';
import { LocPack } from './판본';

const fr = (sec: number) => Math.round(sec * FPS);
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const MASTER = 0.8;
const HALL = 11.6; // 공항 소리(sfx/hall.wav) 길이 — 12-05 공항이 9.8초로 밀려 끝 0.2초가 모자라 0.2초 겹쳐 한 번 더 잇는다
export const TOTAL_FRAMES = fr(TOTAL);
export { FPS };

const INK = '#2A2230';
const WARM = '#D2452A';
const PAPER = '#FFF8EE';
const GREY = '#5E5566';

const cellAt = (sec: number) => {
  let i = 0;
  CELLS.forEach((c, k) => {
    if (sec >= c.at) i = k;
  });
  return i;
};

const pop = (frame: number, at: number) => interpolate(frame, [fr(at), fr(at) + 6], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.7)) });

// 말풍선 — 말하는 이 머리 위, 꼬리가 그 머리를 가리킨다(tail = 꼬리 자리 비율). 키릴 읽기 줄은 52px(미학 맹검 11-17 카본 「휴대폰에서 뭉개질 만큼 작은 발음 줄」로 46px에서 키움)
// k = 말풍선 차례(data.ts KO_LINES · 판본 reads · means). 한글 줄은 정본, 읽는 법 · 뜻은 판본 글(글꼴 · 크기 · 줄 높이 하한까지)
const Bubble: React.FC<{ p: LocPack; k: number; at: number; to: number; x: number; bottom: number; tail?: number; koSize?: number; soft?: boolean }> = ({ p, k, at, to, x, bottom, tail = 0.5, koSize = 92, soft }) => {
  const frame = useCurrentFrame();
  if (frame < fr(at) || frame >= fr(to)) return null;
  const a = pop(frame, at);
  return (
    <div style={{ position: 'absolute', left: x, top: bottom, transform: `translate(-${tail * 100}%, -100%) scale(${0.85 + 0.15 * a})`, transformOrigin: `${tail * 100}% 100%`, opacity: Math.min(1, a * 1.5) }}>
      <div style={{ position: 'relative', background: PAPER, borderRadius: soft ? 46 : 34, padding: '16px 34px 18px', textAlign: 'center', boxShadow: '0 10px 26px rgba(0,0,0,0.35)', border: `5px solid ${INK}` }}>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: koSize, color: INK, lineHeight: 1.08, whiteSpace: 'nowrap' }}>{KO_LINES[k]}</div>
        <div style={{ fontFamily: p.font, fontWeight: 600, fontSize: p.readSizes[k], color: GREY, lineHeight: Math.max(1.15, p.lineH), marginTop: 4, whiteSpace: 'nowrap' }}>{p.reads[k]}</div>
        <div style={{ fontFamily: p.font, fontWeight: 800, fontSize: p.meanSizes[k], color: WARM, lineHeight: Math.max(1.15, p.lineH), marginTop: 2, whiteSpace: 'nowrap' }}>{p.means[k]}</div>
        <div style={{ position: 'absolute', left: `${tail * 100}%`, bottom: -26, width: 0, height: 0, transform: 'translateX(-50%)', borderLeft: '20px solid transparent', borderRight: '20px solid transparent', borderTop: `26px solid ${INK}` }} />
      </div>
    </div>
  );
};

// 이름표 — 「-어라 = -аарай」와 이 편의 네 말(검은 바탕 · 꼬리가 말하는 할머니를 가리킨다). 한국어 두 줄은 정본, 「= 뜻」 줄은 판본 글
// 12-05: 판본 글 cardExMeans 넷이 모두 찬 판본은 보기 줄을 넷으로 나눠 「먹어라 = (그 나라 뜻)」을 한 줄씩 쌓는다(이름표가 위로 자란다)
const Label: React.FC<{ p: LocPack; at: number; to: number; x: number; bottom: number; tail?: number }> = ({ p, at, to, x, bottom, tail = 0.5 }) => {
  const frame = useCurrentFrame();
  if (frame < fr(at) || frame >= fr(to)) return null;
  const a = pop(frame, at);
  const rows = p.cardExMeans.length === KO_CARD_EX.length && p.cardExMeans.every((m) => m.trim());
  return (
    <div style={{ position: 'absolute', left: x, top: bottom, transform: `translate(-${tail * 100}%, -100%) scale(${0.85 + 0.15 * a})`, transformOrigin: `${tail * 100}% 100%`, opacity: Math.min(1, a * 1.5) }}>
      <div style={{ position: 'relative', background: INK, borderRadius: 30, padding: '16px 36px 18px', textAlign: 'center', boxShadow: '0 10px 26px rgba(0,0,0,0.4)' }}>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 92, color: PAPER, lineHeight: 1.05, whiteSpace: 'nowrap' }}>{KO_TEXT.cardBig}</div>
        <div style={{ fontFamily: p.font, fontWeight: 800, fontSize: p.cardEqSize, color: '#FFB27A', lineHeight: Math.max(1.1, p.lineH), marginTop: 4, whiteSpace: 'nowrap' }}>{p.cardEq}</div>
        {rows ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'auto auto auto', columnGap: 14, rowGap: 2, justifyContent: 'center', alignItems: 'baseline', marginTop: 10 }}>
            {KO_CARD_EX.map((ko, i) => (
              <React.Fragment key={ko}>
                <div style={{ fontFamily: KO, fontWeight: 700, fontSize: 46, color: '#D9D0E0', lineHeight: 1.2, textAlign: 'right', whiteSpace: 'nowrap' }}>{ko}</div>
                <div style={{ fontFamily: KO, fontWeight: 700, fontSize: 40, color: '#D9D0E0', lineHeight: 1.2 }}>=</div>
                <div style={{ fontFamily: p.font, fontWeight: 800, fontSize: p.cardExMeanSize, color: PAPER, lineHeight: Math.max(1.15, p.lineH), textAlign: 'left', whiteSpace: 'nowrap' }}>{p.cardExMeans[i]}</div>
              </React.Fragment>
            ))}
          </div>
        ) : (
          <div style={{ fontFamily: KO, fontWeight: 700, fontSize: 46, color: '#D9D0E0', lineHeight: 1.2, marginTop: 8, whiteSpace: 'nowrap' }}>{KO_TEXT.cardEx}</div>
        )}
        <div style={{ position: 'absolute', left: `${tail * 100}%`, bottom: -24, width: 0, height: 0, transform: 'translateX(-50%)', borderLeft: '20px solid transparent', borderRight: '20px solid transparent', borderTop: `26px solid ${INK}` }} />
      </div>
    </div>
  );
};

const Card: React.FC<{ at: number; to: number; top?: number; children: React.ReactNode }> = ({ at, to, top = 150, children }) => {
  const frame = useCurrentFrame();
  if (frame < fr(at) || frame >= fr(to)) return null;
  const p = pop(frame, at);
  return (
    <div style={{ position: 'absolute', top, left: 60, width: 960, display: 'flex', justifyContent: 'center', opacity: Math.min(1, p * 1.4), transform: `scale(${0.9 + 0.1 * p})`, transformOrigin: '50% 0%' }}>
      <div style={{ background: PAPER, border: `6px solid ${INK}`, borderRadius: 36, padding: '20px 44px 24px', textAlign: 'center', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>{children}</div>
    </div>
  );
};

const Sound: React.FC = () => (
  <>
    {/* 낮 음악 → 공항(T.cap)에서 저녁 음악. 12-05 이름표를 늘려 공항이 9.3 → 9.8초로 밀렸다 — 낮 음악(9.8초) · 방 소리(9.8초)는 파일 끝에서 맞물리고,
        저녁 음악(11.8초)은 공항부터 끝까지 꼭 맞으며, 공항 소리(11.6초)는 끝에서 0.2초 겹쳐(앞 판은 줄이고 뒤 판은 키움) 2초 자리부터 한 번 더 이어 끝까지 빈틈이 없다 */}
    <Audio src={staticFile('bgm_day.wav')} volume={(i) => 0.22 * MASTER * interpolate(i, [fr(T.cap - 0.45), fr(T.cap)], [1, 0], clamp)} endAt={fr(T.cap)} />
    <Sequence from={fr(T.cap)} layout="none">
      <Audio src={staticFile('bgm_dusk.wav')} volume={(i) => 0.26 * MASTER * interpolate(i, [0, 8, fr(TOTAL - T.cap) - 24, fr(TOTAL - T.cap)], [0, 1, 1, 0], clamp)} />
    </Sequence>
    <Audio src={staticFile('sfx/room.wav')} volume={MASTER * 0.3} endAt={fr(T.cap)} />
    <Sequence from={fr(T.cap)} layout="none">
      <Audio src={staticFile('sfx/hall.wav')} volume={(i) => MASTER * 0.3 * interpolate(i, [fr(HALL) - 6, fr(HALL)], [1, 0], clamp)} />
    </Sequence>
    <Sequence from={fr(T.cap + HALL) - 6} layout="none">
      <Audio src={staticFile('sfx/hall.wav')} startFrom={fr(2)} volume={(i) => MASTER * 0.3 * interpolate(i, [0, 6], [0, 1], clamp)} />
    </Sequence>
    {VO.map(([t, v]) => (
      <Sequence key={`${t}-${v}`} from={fr(t)} layout="none">
        <Audio src={staticFile(`${v}.wav`)} volume={MASTER} />
      </Sequence>
    ))}
    {SFX.map(([t, f, v]) => (
      <Sequence key={`${t}-${f}`} from={fr(t)} layout="none">
        <Audio src={staticFile(`sfx/${f}`)} volume={v * MASTER} />
      </Sequence>
    ))}
  </>
);

// p = 판본 글(./판본/<KEY>.json). 장면 심사용(bare)에는 위 글 · 카드를 빼고 그림 · 말풍선 · 소리만 남긴다
export const Film: React.FC<{ p: LocPack; bare?: boolean }> = ({ p, bare }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const i = cellAt(t);
  const cell = CELLS[i];
  const next = i + 1 < CELLS.length ? CELLS[i + 1].at : TOTAL;
  const range = cell.push || [1.0, 1.04];
  const push = interpolate(t, [cell.at, next], range, { ...clamp, easing: Easing.inOut(Easing.quad) });
  const panX = cell.pan ? interpolate(t, [cell.at, next], cell.pan, { ...clamp, easing: Easing.inOut(Easing.sin) }) : 0;
  let dx = 0;
  let dy = 0;
  for (const s of SHAKES) {
    if (t >= s.at && t < s.at + s.dur) {
      const k = 1 - (t - s.at) / s.dur;
      dx = (random(`sx-${frame}`) - 0.5) * 2 * s.px * k;
      dy = (random(`sy-${frame}`) - 0.5) * 2 * s.px * k;
    }
  }
  return (
    <AbsoluteFill style={{ backgroundColor: '#efe2d0', overflow: 'hidden' }}>
      <AbsoluteFill style={{ transformOrigin: cell.origin || '50% 60%', transform: `translate(${dx + panX}px, ${dy}px) scale(${push})` }}>
        <Img src={staticFile(`img/${cell.img}`)} style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920 }} />
      </AbsoluteFill>
      {/* 첫 칸 상황 줄(12-05 · 선택) — 판본 글 sit가 찬 판본만, 위 빈 벽 자리의 흰 카드(공항 한 줄과 같은 꼴 · 첫 말풍선 위 끝보다 위) */}
      {!bare && p.sit.trim() ? (
        <Card at={T.sit} to={T.sitTo} top={290}>
          <div style={{ fontFamily: p.font, fontWeight: 800, fontSize: p.sitSize, color: INK, lineHeight: Math.max(1.15, p.lineH), whiteSpace: 'pre-line', maxWidth: 760 }}>{p.sit}</div>
        </Card>
      ) : null}
      {/* 하숙집 잔소리 셋 — 할머니 머리 위 */}
      <Bubble p={p} k={0} at={T.h1} to={T.h1To} x={800} bottom={830} tail={0.6} />
      <Bubble p={p} k={1} at={T.h2} to={T.h2To} x={780} bottom={820} tail={0.6} />
      <Bubble p={p} k={2} at={T.h3} to={T.h3To} x={720} bottom={800} tail={0.62} />
      {/* 「-어라」 이름표(원본 7.7초 팻말 자리) — 장면을 덮지 않고 할머니 머리 위에 단다(이해 시험 v2 「카드가 이야기를 끊음」 · haiku 「지난 편 뜻 카드와 같은 순서」, GPT 두 번 「가라 · 와라와 어떻게 이어지나」) */}
      {!bare ? <Label p={p} at={T.card} to={T.cardTo} x={560} bottom={780} tail={0.72} /> : null}
      {/* 공항 — 돌아가는 날 한 줄 */}
      {!bare ? (
        <Card at={T.cap} to={T.capTo} top={290}>
          <div style={{ fontFamily: p.font, fontWeight: 800, fontSize: p.capSize, color: INK, lineHeight: Math.max(1.15, p.lineH), whiteSpace: 'pre-line', maxWidth: 760 }}>{p.cap}</div>
        </Card>
      ) : null}
      <Bubble p={p} k={3} at={T.h4} to={T.h4To} x={300} bottom={560} tail={0.35} koSize={110} />
      <Bubble p={p} k={4} at={T.h5} to={T.h5To} x={330} bottom={760} tail={0.3} koSize={100} />
      <Bubble p={p} k={5} at={T.h6} to={T.h6To} x={420} bottom={520} tail={0.3} soft />
      <Bubble p={p} k={6} at={T.m1} to={T.m1To} x={800} bottom={740} tail={0.5} soft />
      <Bubble p={p} k={7} at={T.h7} to={TOTAL + 1} x={380} bottom={700} tail={0.3} />
      <Sound />
    </AbsoluteFill>
  );
};
