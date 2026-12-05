// 「손으로 쓴 가계부 한 장 — 클로드가 엑셀 파일로」 본편 — 수요 장부 yuhobuilds 1의 다른 일(장부 Y91, 11-29 · 완전 초보 개편 전후 편).
// 처음 막힘 · 반전 반응 · 끝 안내는 몽글이 Omni 1.2 Flash 샷(영상칸/ — 제작 절차 「정지 그림 칸은 Omni 영상으로」), 가운데는 범수 보이스오버와 실제 화면이다.
// 실제 화면은 2026-11-29 클로드 웹(휴대폰 폭 430px)에 꾸민 예시 가계부 사진과 한 줄을 보내 받은 화면(시안/실험/)이고, 우리는 테 · 숫자 · 제목만 얹는다.
// 화면 결: 위 큰 글자가 곧 말 · 검정 · 흰 + 버터 한 곳 · SUIT 하나. 안전 영역 x 65~920 · y 269~1428. 끝 2.2초는 고정 엔딩(tools/편틀).
import React from 'react';
import { Audio } from '@remotion/media';
import { AbsoluteFill, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { KO } from '../lib/fonts';
import { Ending, ENDING_SECONDS } from '../lib/Ending';
import { clamp, OUT } from '../lib/motion';
import { BGM, CHART, IMG, LEN, LEN_CLIP, LEN_POST, NUM, P2G_AT, SFX, SFX_END, SHEET, T, TCLIP, TG, VO } from './timeline';

export type Ending_ = 'dm' | 'post' | 'clip';

export const FPS = 30;
export const F = (s: number) => Math.round(s * FPS);
export const TOTAL = F(LEN);
export const TOTAL_POST = F(LEN_POST);
export const TOTAL_CLIP = F(LEN_CLIP);
const lenOf = (ending: Ending_) => (ending === 'clip' ? LEN_CLIP : ending === 'post' ? LEN_POST : LEN);

const INK = '#0A0A0A';
const WHITE = '#FFFFFF';
const BUTTER = '#F5C445';
const SOFT = 'rgba(255,255,255,0.78)';
const LEFT = 79;
/** 받은 표에서 1 → 16줄을 짚는 데 걸리는 초 — 말 「열여섯 줄이」 안에 끝낸다(이해 시험 r1 s · G가 12초의 「15줄」을 말과 다르다고 짚음). */
const ROWS_DUR = 0.7;
const MASTER = 0.8;

const inWin = (t: number, a: number, b: number) => t >= a && t < b;
const appear = (t: number, a: number, len = 0.22) => interpolate(t, [a, a + len], [0, 1], { ...clamp, easing: OUT });
const won = (n: number) => Math.round(n).toLocaleString('en-US');

// ───────────────────────── 부품 ─────────────────────────

const Tag: React.FC<{ o?: number }> = ({ o = 1 }) => (
  <div style={{ position: 'absolute', left: 84, top: 286, opacity: o, fontFamily: KO, fontSize: 34, fontWeight: 700, letterSpacing: '0.01em', lineHeight: 1.2, color: WHITE, whiteSpace: 'nowrap' }}>
    yuhobuilds<span style={{ fontWeight: 500, opacity: 0.7, marginLeft: 16 }}>AI와 회사 만들기</span>
  </div>
);

/** SYNK SHIFT 네이버 클립 판 — 계정 머리 줄 · 몽글이 칸의 AI 캐릭터 배지(우상단 안전 영역) · 실제 화면 위 안전 자막. */
const ShiftTag: React.FC<{ o?: number }> = ({ o = 1 }) => (
  <div style={{ position: 'absolute', left: 84, top: 286, opacity: o, fontFamily: KO, fontSize: 34, fontWeight: 700, letterSpacing: '0.01em', lineHeight: 1.2, color: WHITE, whiteSpace: 'nowrap' }}>
    SYNK SHIFT<span style={{ fontWeight: 500, opacity: 0.7, marginLeft: 16 }}>AI 실전교육</span>
  </div>
);

const AiBadge: React.FC<{ top?: number }> = ({ top = 520 }) => (
  <div style={{ position: 'absolute', right: 168, top, padding: '8px 18px', borderRadius: 999, backgroundColor: 'rgba(10,10,10,0.74)', border: '1px solid rgba(255,255,255,0.28)', fontFamily: KO, fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.15, color: WHITE, whiteSpace: 'nowrap' }}>
    AI 캐릭터(가상인물)
  </div>
);

const SafeNote: React.FC<{ top: number; o?: number }> = ({ top, o = 1 }) => (
  <div style={{ position: 'absolute', left: LEFT, top, opacity: o, padding: '10px 20px', borderRadius: 12, backgroundColor: 'rgba(245,196,69,0.14)', border: `1.5px solid ${BUTTER}`, fontFamily: KO, fontSize: 27, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.2, color: WHITE, whiteSpace: 'nowrap' }}>
    ※ 가상 예시 가계부 · 카드번호·계좌·이름은 가리고 사용
  </div>
);

const Big: React.FC<{ t: number; at: number; top: number; size: number; color?: string; left?: number; out?: number; children: React.ReactNode }> = ({ t, at, top, size, color = WHITE, left = LEFT, out, children }) => {
  const p = appear(t, at) * (out ? interpolate(t, [out - 0.08, out], [1, 0], clamp) : 1);
  if (p <= 0) return null;
  return (
    <div style={{ position: 'absolute', left, top: top + (1 - appear(t, at)) * 26, opacity: p, fontFamily: KO, fontSize: size, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.1, color, whiteSpace: 'nowrap', textShadow: '0 2px 24px rgba(10,10,10,0.45)' }}>
      {children}
    </div>
  );
};

const Small: React.FC<{ t: number; at: number; top: number; left?: number; size?: number; color?: string; out?: number; children: React.ReactNode }> = ({ t, at, top, left = LEFT, size = 42, color = SOFT, out, children }) => {
  const p = appear(t, at) * (out ? interpolate(t, [out - 0.08, out], [1, 0], clamp) : 1);
  if (p <= 0) return null;
  return <div style={{ position: 'absolute', left, top: top + (1 - appear(t, at)) * 14, opacity: p, fontFamily: KO, fontSize: size, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.2, color, whiteSpace: 'nowrap' }}>{children}</div>;
};

const Gold: React.FC<{ children: React.ReactNode }> = ({ children }) => <span style={{ color: BUTTER }}>{children}</span>;

const TopShade: React.FC<{ solid: number; fade: number }> = ({ solid, fade }) => (
  <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, rgba(10,10,10,0.9) 0, rgba(10,10,10,0.82) ${solid}px, rgba(10,10,10,0) ${fade}px)` }} />
);

const Shot: React.FC<{ vid: string; rate?: number; from?: number; zoom?: number; ox?: number; oy?: number; dy?: number }> = ({ vid, rate = 1, from = 0, zoom = 1, ox = 540, oy = 1150, dy = 0 }) => (
  <AbsoluteFill style={{ transform: `translateY(${dy}px) scale(${zoom})`, transformOrigin: `${ox}px ${oy}px` }}>
    <OffthreadVideo src={staticFile(`vid/${vid}`)} muted playbackRate={rate} trimBefore={Math.round(from * FPS)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  </AbsoluteFill>
);

/** 실제 화면 한 장을 w 폭으로, 원본의 (sx, sy)부터 sh 높이만 보인다(원본 px). 옅은 그림자와 테로 검은 바탕에서 떠 보이게. */
const Card: React.FC<{ src: string; nat: { w: number; h: number }; w: number; vw?: number; sy?: number; sh?: number; style?: React.CSSProperties; children?: React.ReactNode }> = ({ src, nat, w, vw, sy = 0, sh, style, children }) => {
  const k = w / nat.w;
  const h = Math.round((sh ?? nat.h - sy) * k);
  return (
    <div style={{ position: 'absolute', width: vw ?? w, height: h, overflow: 'hidden', borderRadius: 14, backgroundColor: WHITE, boxShadow: '0 12px 40px rgba(0,0,0,0.55)', outline: '1px solid rgba(255,255,255,0.22)', ...style }}>
      <Img src={staticFile(src)} style={{ position: 'absolute', left: 0, top: -sy * k, width: w }} />
      {children}
    </div>
  );
};

/** 원본 px 상자(x, y, w, h)를 카드 안 자리로 — 버터 테. */
const Box: React.FC<{ p: number; k: number; sy: number; r: { x: number; y: number; w: number; h: number }; pad?: number }> = ({ p, k, sy, r, pad = 6 }) =>
  p <= 0 ? null : (
    <div style={{ position: 'absolute', left: r.x * k - pad, top: (r.y - sy) * k - pad, width: r.w * k + pad * 2, height: r.h * k + pad * 2, border: `6px solid ${BUTTER}`, borderRadius: 10, opacity: p, transform: `scale(${1.05 - 0.05 * p})` }} />
  );

// ───────────────────────── 장면 ─────────────────────────

/** ① 결과 먼저 — 찍은 가계부 사진이 가운데 선이 밀리며 받은 엑셀 표로 바뀐다(같은 틀 · 같은 크기 · 같은 자리). */
const FW = 900;
const FH = 760;
const FX = 90;
const FY = 560;
export const Hook: React.FC<{ t: number; bare?: boolean; clip?: boolean }> = ({ t, bare = false, clip = false }) => {
  const p = interpolate(t, [T.wipe, T.wipe + 0.9], [0, 1], { ...clamp, easing: OUT });
  const push = interpolate(t, [0, T.mong], [0, 1], clamp);
  const sk = FW / IMG.sheet.w;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {!bare && (clip ? <ShiftTag /> : <Tag />)}
      {!bare && (
        <Big t={t} at={0} top={334} size={76}>
          손으로 쓴 가계부 한 쪽이
        </Big>
      )}
      {!bare && (
        <Big t={t} at={T.wipe + 0.35} top={424} size={110} color={BUTTER}>
          엑셀 파일로
        </Big>
      )}
      <div style={{ position: 'absolute', left: FX, top: FY, width: FW, height: FH, borderRadius: 18, overflow: 'hidden', backgroundColor: WHITE, boxShadow: '0 12px 40px rgba(0,0,0,0.55)', transform: `scale(${1 + 0.05 * push})`, transformOrigin: '50% 50%' }}>
        <Img src={staticFile(IMG.ledger.src)} style={{ position: 'absolute', left: 0, top: 0, width: FW, height: FH, objectFit: 'cover', objectPosition: '50% 32%' }} />
        <div style={{ position: 'absolute', inset: 0, clipPath: `inset(0 ${(1 - p) * 100}% 0 0)`, backgroundColor: WHITE }}>
          <Img src={staticFile(IMG.sheet.src)} style={{ position: 'absolute', left: 0, top: -SHEET.hookY * sk, width: FW }} />
          <div style={{ position: 'absolute', left: Math.round(FW * 0.955), top: 0, width: FW, height: FH, backgroundColor: WHITE }} />
        </div>
        {p > 0 && p < 1 && <div style={{ position: 'absolute', left: p * FW - 3, top: 0, width: 6, height: FH, backgroundColor: WHITE, boxShadow: '0 0 18px rgba(0,0,0,0.45)' }} />}
      </div>
      {!bare && (
        <Small t={t} at={0.1} out={T.wipe + 0.5} top={FY + FH + 40} size={36}>
          찍은 사진
        </Small>
      )}
      {!bare && (
        <Small t={t} at={T.wipe + 0.6} top={FY + FH + 40} size={36} color={BUTTER}>
          클로드가 보낸 엑셀 파일
        </Small>
      )}
    </AbsoluteFill>
  );
};

/** ② 막힘 — 몽글이가 펼친 가계부 앞에서 눈을 질끈 감고 땀방울(Omni o1b). */
const Stuck: React.FC<{ clip?: boolean }> = ({ clip = false }) => {
  const t = useCurrentFrame() / FPS + T.mong;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid="o1b.mp4" from={0.4} zoom={1 + 0.04 * interpolate(t, [T.mong, T.send], [0, 1], clamp)} />
      <TopShade solid={420} fade={660} />
      <Big t={t} at={T.mong + 0.05} top={300} size={84}>
        엑셀로 옮기려면
      </Big>
      <Big t={t} at={T.again1} top={402} size={84}>
        한 줄씩 <Gold>다시</Gold> 치기
      </Big>
      {clip && <AiBadge top={524} />}
    </AbsoluteFill>
  );
};

/** ③ 보낸 것 — 클로드 웹(휴대폰) 입력 칸의 실제 화면: 가계부 사진 + 보낸 한 줄. 그 한 줄을 아래에 크게. */
const ASK = ['이 가계부 사진을', '엑셀 파일로 만들어 줘'];
const Send: React.FC<{ t: number; clip?: boolean }> = ({ t, clip = false }) => {
  const total = ASK.join('').length;
  const typed = Math.floor(interpolate(t, [T.type, T.type + 0.6], [0, total], clamp));
  let left = typed;
  const cw = 760;
  const ck = cw / IMG.send.w;
  const push = interpolate(t, [T.send, T.result], [0, 1], clamp);
  const top = clip ? 440 : 370; // 클립 판은 위에 안전 자막 한 줄을 두고 카드를 내린다
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Small t={t} at={T.send + 0.05} top={286} size={48} color={WHITE}>
        클로드에 보낸 것
      </Small>
      {clip && <SafeNote top={358} o={appear(t, T.send + 0.05, 0.25)} />}
      <Card src={IMG.send.src} nat={IMG.send} w={cw} sy={SHEET.sendY} sh={SHEET.sendH} style={{ left: 160, top: top + (1 - appear(t, T.send + 0.1, 0.3)) * 30, opacity: appear(t, T.send + 0.1, 0.3), transform: `scale(${1 + 0.04 * push})`, transformOrigin: '50% 0' }} />
      <div style={{ position: 'absolute', left: LEFT, top: top + Math.round(SHEET.sendH * ck) + 60, fontFamily: KO, fontSize: 84, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.16, color: WHITE, whiteSpace: 'nowrap' }}>
        {t >= T.type &&
          ASK.map((line, i) => {
            const n = Math.max(0, Math.min(line.length, left));
            left -= line.length;
            const s = line.slice(0, n);
            return <div key={i}>{i === 1 ? <><Gold>{s.slice(0, 5)}</Gold>{s.slice(5)}</> : s}{n === 0 ? ' ' : ''}</div>;
          })}
      </div>
    </AbsoluteFill>
  );
};

/** ④ 받은 표 — 클로드가 보낸 엑셀 파일의 실제 미리보기. 줄을 차례로 짚으며 1 → 16. */
export const Result: React.FC<{ t: number; bare?: boolean }> = ({ t, bare = false }) => {
  const cw = 880;
  const k = cw / IMG.sheet.w;
  const n = Math.round(interpolate(t, [T.rows, T.rows + ROWS_DUR], [0, NUM.rows], clamp));
  const row = SHEET.rows[Math.max(0, Math.min(SHEET.rows.length - 1, n - 1))];
  const push = interpolate(t, [T.result, T.twist], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {!bare && (
        <Big t={t} at={T.result + 0.05} top={286} size={64}>
          30초쯤 뒤
        </Big>
      )}
      {!bare && n > 0 && (
        <Big t={t} at={T.rows} top={364} size={132} color={BUTTER}>
          {n}줄
        </Big>
      )}
      {!bare && (
        <Big t={t} at={T.right} top={386} left={420} size={60}>
          한 칸도 안 틀리고
        </Big>
      )}
      <Card src={IMG.sheet.src} nat={IMG.sheet} w={cw} vw={Math.round(cw * 0.955)} sy={SHEET.tableY} sh={SHEET.tableH} style={{ left: 60, top: 540, transform: `scale(${1 + 0.05 * push})`, transformOrigin: '0 0' }}>
        {n > 0 && n < NUM.rows && <Box p={1} k={k} sy={SHEET.tableY} r={row} pad={2} />}
        {n >= NUM.rows && <Box p={appear(t, T.rows + ROWS_DUR, 0.25)} k={k} sy={SHEET.tableY} r={{ x: SHEET.rows[0].x, y: SHEET.rows[0].y, w: SHEET.rows[0].w, h: SHEET.rows[15].y + SHEET.rows[15].h - SHEET.rows[0].y }} pad={4} />}
      </Card>
    </AbsoluteFill>
  );
};

/** ⑤ 반전 — 몽글이가 펠트 그래프 카드와 커피잔 사이에서 쳐다보고(Omni m1의 앞 0.55초), 받은 막대그래프(실제 화면)로 넘어가
 * 11월 1일부터 25일까지 가계부 차례대로 막대를 쌓는다 — 장보기가 먼저 앞서고, 4,800원짜리가 쌓인 카페가 11/22에 장보기를 넘어선다.
 * 막대의 끝 높이 · 값 · 이름은 실제 그림 그대로이고, 쌓는 차례와 금액은 사진의 16줄(= 받은 파일) 그대로다. 이어 같은 몽글이 영상이 이어지며 놀란다.
 * 장면 심사 v1(Opus · 넘김 · 2): 그래프가 작음 · 막대가 이미 다 솟음 · 첫 칸이 검은 화면 · 몽글이가 멈춤 → v2(막대 부분만 크게 · 같은 빠르기로 솟음).
 * v2(Opus · 넘김 · 2): 첫 2.5초에 멈출 거리가 없음 · 막대가 함께 올라 추월하는 맛이 없음 → v3(몽글이로 열고, 날짜 차례대로 쌓아 카페가 마지막에 추월). */
const PX_PER_WON = (CHART.base - CHART.bars[0].top) / NUM.cafe;
const Look: React.FC<{ t: number; bare?: boolean; clip?: boolean }> = ({ t, bare = false, clip = false }) => (
  <AbsoluteFill style={{ backgroundColor: INK }}>
    <Shot vid="m1.mp4" from={0} zoom={1.45} ox={1000} oy={1150} />
    <TopShade solid={400} fade={620} />
    {!bare && (
      <Big t={t} at={T.twist + 0.05} top={286} size={84}>
        막대그래프를 보니
      </Big>
    )}
    {clip && <AiBadge top={410} />}
  </AbsoluteFill>
);
export const Twist: React.FC<{ t: number; bare?: boolean; clip?: boolean }> = ({ t, bare = false, clip = false }) => {
  if (t < T.chart) return <Look t={t} bare={bare} clip={clip} />;
  const Z = CHART.zoom;
  const cw = 855;
  const k = cw / Z.w;
  const box = appear(t, T.boxAt, 0.3);
  const push = interpolate(t, [T.chart, T.react], [0, 1], clamp);
  // 가계부 16줄을 날짜 차례대로 쌓는다 — 앞 14줄은 0.05초마다, 카페가 장보기를 넘는 11/22 · 11/25 두 줄은 천천히(v3 심사 「갑자기 가장 높다」)
  const n = CHART.entries.length;
  const step = (T.overtake - 0.15 - T.raceAt) / (n - 3);
  const at = (i: number): [number, number] => (i < n - 2 ? [T.raceAt + i * step, 0.07] : i === n - 2 ? [T.overtake, 0.32] : [T.overtake + 0.36, 0.14]);
  const sum = CHART.bars.map(() => 0);
  CHART.entries.forEach(([bar, won], i) => {
    const [a, len] = at(i);
    sum[bar] += won * interpolate(t, [a, a + len], [0, 1], { ...clamp, easing: OUT });
  });
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {!bare && (
        <Big t={t} at={T.twist + 0.05} top={286} size={84}>
          막대그래프를 보니
        </Big>
      )}
      {!bare && (
        <Big t={t} at={T.coffee} top={392} size={76}>
          <Gold>카페</Gold>가 장 본 돈보다 많다
        </Big>
      )}
      <div style={{ position: 'absolute', left: 65, top: 520, width: cw, height: Math.round(Z.h * k), overflow: 'hidden', borderRadius: 14, backgroundColor: WHITE, boxShadow: '0 12px 40px rgba(0,0,0,0.55)', transform: `scale(${1 + 0.03 * push})`, transformOrigin: '30% 80%' }}>
        <Img src={staticFile(IMG.chart.src)} style={{ position: 'absolute', left: -Z.x * k, top: -Z.y * k, width: IMG.chart.w * k }} />
        {CHART.bars.map((b, i) => {
          const cur = Math.max(b.top, CHART.base - sum[i] * PX_PER_WON); // 지금 막대 꼭대기(원본 px)
          if (cur <= b.top + 0.5) return null;
          return <div key={i} style={{ position: 'absolute', left: (b.x - Z.x) * k - 2, top: (b.top - Z.y) * k - 2, width: b.w * k + 4, height: (cur - b.top) * k + 2, backgroundColor: WHITE }} />;
        })}
        <Box p={box} k={k} sy={Z.y} r={{ ...CHART.cafe, x: CHART.cafe.x - Z.x }} />
      </div>
    </AbsoluteFill>
  );
};

const React_: React.FC<{ clip?: boolean }> = ({ clip = false }) => {
  const t = useCurrentFrame() / FPS + T.react;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid="m1.mp4" from={0.55} rate={1.2} zoom={1.45} ox={1000} oy={1150} />
      <TopShade solid={430} fade={660} />
      <Big t={t} at={T.react + 0.05} top={300} size={88} color={BUTTER}>
        카페 {NUM.cafeN}번 {won(NUM.cafe)}원
      </Big>
      <Big t={t} at={T.react + 0.4} top={410} size={70}>
        장보기 {NUM.groceryN}번 {won(NUM.grocery)}원
      </Big>
      {clip && <AiBadge top={524} />}
    </AbsoluteFill>
  );
};

/** ⑥ 전후를 다시 크게 · 끝 한마디 — 찍은 사진과 받은 그래프를 같은 크기로 나란히(끝 앞 가장 센 장면), 카페 막대에 다시 테. */
const Again: React.FC<{ t: number }> = ({ t }) => {
  const WL = 300; // 찍은 사진
  const HL = Math.round(IMG.ledger.h * (WL / IMG.ledger.w));
  const W = 457; // 받은 그래프
  const k = W / IMG.chart.w;
  const H = Math.round(IMG.chart.h * k);
  const TOP = 640;
  const XL = 104;
  const XC = XL + WL + 20;
  const push = interpolate(t, [T.again, T.cta], [0, 1], clamp);
  const a = appear(t, T.again + 0.03, 0.25);
  const b = appear(t, T.again + 0.12, 0.25);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Big t={t} at={T.againWord} top={300} size={92}>
        이번 달은
      </Big>
      <Big t={t} at={T.cut} top={412} size={92}>
        <Gold>카페부터</Gold> 줄이기
      </Big>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + 0.1 * push})`, transformOrigin: `492px ${TOP + H / 2}px` }}>
        <div style={{ position: 'absolute', left: XL, top: TOP + H - HL + (1 - a) * 30, width: WL, height: HL, opacity: a, borderRadius: 14, overflow: 'hidden', boxShadow: '0 12px 40px rgba(0,0,0,0.55)' }}>
          <Img src={staticFile(IMG.ledger.src)} style={{ width: WL, height: HL }} />
        </div>
        <Card src={IMG.chart.src} nat={IMG.chart} w={W} style={{ left: XC, top: TOP + (1 - b) * 30, opacity: b }}>
          <Box p={appear(t, T.cut, 0.3)} k={k} sy={0} r={CHART.cafe} pad={4} />
        </Card>
      </div>
      <Small t={t} at={T.again + 0.25} top={TOP + H + 44} left={XL} size={36}>
        찍은 사진
      </Small>
      <Small t={t} at={T.again + 0.3} top={TOP + H + 44} left={XC} size={36} color={BUTTER}>
        받은 막대그래프
      </Small>
    </AbsoluteFill>
  );
};

/** ⑦ 자료 안내 — 몽글이(Omni e1b)가 웃으며 통통. 받는 것을 쪽지에 또렷이(이해 시험 r1 s · h 「댓글로 무엇을 받는지」), 오른쪽에 자료 PDF 첫 장. */
const NOTE = ['보낸 한 줄 그대로', '가계부 사진 잘 찍는 법', '받은 표에서 확인할 것'];
/** 클립 판 쪽지 — 말 「보낸 한 줄이랑 가릴 항목은」에 맞춘다. */
const NOTE_CLIP = ['보낸 한 줄 그대로', '사진에서 가릴 항목', '받은 표에서 확인할 것'];
const Cta: React.FC<{ ending: Ending_ }> = ({ ending }) => {
  const t = useCurrentFrame() / FPS + T.cta;
  const isClip = ending === 'clip';
  const len = lenOf(ending);
  const end = len - ENDING_SECONDS;
  const note = appear(t, T.cta + 0.3, 0.3);
  const word = isClip ? TCLIP.word : ending === 'post' ? TG.word : T.word;
  const arrow = isClip ? appear(t, word + 0.08, 0.25) : 0;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid="e1b.mp4" from={0.2} rate={3.6 / (end - T.cta + 0.05)} dy={220} zoom={1 + 0.08 * interpolate(t, [T.cta, end], [0, 1], clamp)} />
      <TopShade solid={640} fade={840} />
      <Big t={t} at={T.cta + 0.05} top={286} size={66}>
        {isClip ? '보낸 한 줄과 가릴 항목' : '보낸 한 줄과 잘 찍는 법'}
      </Big>
      <Big t={t} at={word} top={378} size={88}>
        {isClip ? (
          <>
            <Gold>아래 블로그</Gold>에 정리
          </>
        ) : ending === 'post' ? (
          <>
            <Gold>게시글</Gold>에 적어 뒀어요
          </>
        ) : (
          <>
            댓글에 <Gold>「가계부」</Gold>
          </>
        )}
      </Big>
      <div style={{ position: 'absolute', left: LEFT, top: 500 + (1 - note) * 20, width: 841, opacity: note, backgroundColor: '#FBF7EE', borderRadius: 14, padding: '18px 28px 22px', boxSizing: 'border-box', boxShadow: '0 10px 30px rgba(0,0,0,0.45)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontFamily: KO, fontSize: 30, fontWeight: 700, letterSpacing: '-0.02em', color: '#6B6B6B' }}>{isClip ? '블로그에 정리한 것' : ending === 'post' ? '게시글에 적어 둔 것' : 'DM으로 받는 PDF'}</div>
          <div style={{ marginTop: 6, fontFamily: KO, fontSize: 40, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.25, color: INK, whiteSpace: 'nowrap' }}>
            {(isClip ? NOTE_CLIP : NOTE).map((l) => (
              <div key={l}>{l}</div>
            ))}
          </div>
        </div>
        <Img src={staticFile('img/pdf1.png')} style={{ width: 104, height: 185, borderRadius: 6, boxShadow: '0 4px 14px rgba(0,0,0,0.35)' }} />
      </div>
      {isClip && <AiBadge top={770} />}
      {isClip && arrow > 0 && (
        <div style={{ position: 'absolute', left: '50%', top: 1300 + (1 - arrow) * 14, transform: 'translateX(-50%)', opacity: arrow, padding: '13px 26px', borderRadius: 999, backgroundColor: INK, border: `2px solid ${BUTTER}`, fontFamily: KO, fontSize: 31, fontWeight: 800, letterSpacing: '-0.03em', color: BUTTER, whiteSpace: 'nowrap', boxShadow: '0 10px 26px rgba(10,10,10,0.35)', display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 4v14m0 0l-6-6m6 6l6-6" stroke={BUTTER} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>아래 블로그 버튼에서 바로 보기</span>
        </div>
      )}
    </AbsoluteFill>
  );
};

/** SYNK SHIFT 네이버 클립 전용 고정 엔딩(2.2초) — Ending.tsx 원천을 건드리지 않고 같은 A 틀로 닫는다(회차 3 잡음 지우기와 같은 칸). */
const ClipEnd: React.FC<{ voice?: boolean }> = ({ voice = true }) => {
  const frame = useCurrentFrame();
  const enter = interpolate(frame, [0, 6], [0, 1], clamp);
  const rise = (from: number) => {
    const p = interpolate(frame, [from, from + 9], [0, 1], { ...clamp, easing: OUT });
    return { opacity: p, transform: `translateY(${(1 - p) * 20}px)` };
  };
  return (
    <AbsoluteFill style={{ backgroundColor: INK, opacity: enter }}>
      <ShiftTag />
      <div style={{ position: 'absolute', left: 84, top: 760, fontFamily: KO, fontSize: 96, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.1, color: WHITE, whiteSpace: 'nowrap', ...rise(0) }}>
        AI 실전 활용은,
      </div>
      <div style={{ position: 'absolute', left: 84, top: 884, fontFamily: KO, fontSize: 112, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.1, color: WHITE, whiteSpace: 'nowrap', ...rise(5) }}>
        <Gold>SYNK SHIFT</Gold>에서
      </div>
      {voice && (
        <Sequence from={2} layout="none" name="엔딩 말 SHIFT">
          <Audio src={staticFile('vo/END_SHIFT.wav')} volume={MASTER} />
        </Sequence>
      )}
    </AbsoluteFill>
  );
};

// ───────────────────────── 본편 ─────────────────────────

export const Film: React.FC<{ bgm?: boolean; voice?: boolean; ending?: Ending_ }> = ({ bgm = true, voice = true, ending = 'dm' }) => {
  const t = useCurrentFrame() / FPS;
  const isClip = ending === 'clip';
  const len = lenOf(ending);
  const end = len - ENDING_SECONDS;
  const vo = VO.map((v) => (v.id === 'P2' && isClip ? { ...v, id: 'P2CLIP' } : v.id === 'P2' && ending === 'post' ? { ...v, id: 'P2G', at: P2G_AT } : v));
  const sfx = [...SFX, ...SFX_END[ending]];
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {inWin(t, 0, T.mong) && <Hook t={t} clip={isClip} />}
      <Sequence from={F(T.mong)} durationInFrames={F(T.send) - F(T.mong)} name="막힘 · 몽글이">
        <Stuck clip={isClip} />
      </Sequence>
      {inWin(t, T.send, T.result) && <Send t={t} clip={isClip} />}
      {inWin(t, T.result, T.twist) && <Result t={t} />}
      {inWin(t, T.twist, T.react) && <Twist t={t} clip={isClip} />}
      <Sequence from={F(T.react)} durationInFrames={F(T.again) - F(T.react)} name="반전 · 몽글이">
        <React_ clip={isClip} />
      </Sequence>
      {inWin(t, T.again, T.cta) && <Again t={t} />}
      <Sequence from={F(T.cta)} durationInFrames={F(end) - F(T.cta)} name="자료 안내 · 몽글이">
        <Cta ending={ending} />
      </Sequence>
      <Sequence from={F(end)} durationInFrames={F(len) - F(end)} name="고정 엔딩">
        {isClip ? <ClipEnd voice={voice} /> : <Ending channel="yuhobuilds" voice={voice} />}
      </Sequence>

      {bgm && <Audio src={staticFile(BGM.file)} volume={(f: number) => MASTER * BGM.vol * interpolate(f, [F(end - 0.3), F(end + 0.6)], [1, 0.45], clamp) * interpolate(f, [F(len - BGM.fadeOut), F(len)], [1, 0], clamp)} />}
      {voice &&
        vo.map((v) => (
          <Sequence key={v.id} from={F(v.at)} name={`말 ${v.id}`}>
            <Audio src={staticFile(`vo/${v.id}.wav`)} volume={MASTER} />
          </Sequence>
        ))}
      {voice &&
        sfx.map((x, i) => (
          <Sequence key={i} from={F(x.at)} name={`효과음 ${x.file}`}>
            <Audio src={staticFile(`sfx/${x.file}.wav`)} volume={MASTER * x.v} />
          </Sequence>
        ))}
    </AbsoluteFill>
  );
};

/** 핵심 장면만(장면 심사용 · 제목 없이) — 받은 막대그래프가 솟고 카페 막대가 짚히고 몽글이가 놀라기까지(13.6~18.6초). */
export const SCENE_A: [number, number] = [13.6, 18.6];
export const SCENE_LEN = SCENE_A[1] - SCENE_A[0];
export const Scene: React.FC = () => {
  const t = useCurrentFrame() / FPS + T.twist;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {t < T.react ? <Twist t={t} bare /> : null}
      <Sequence from={F(T.react - T.twist)} name="반전 · 몽글이">
        <React_ />
      </Sequence>
      <Sequence from={0} name="말 V5">
        <Audio src={staticFile('vo/V5.wav')} volume={MASTER} />
      </Sequence>
    </AbsoluteFill>
  );
};
