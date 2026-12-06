// 「팔 없는 몽글이에게 결제 단추를 막아 — 팔이 자라서 눌렀다」 본편(장부 Y111, 12-05 07시 회차 · 축 ② 실제 경험).
// 몽글이 화면은 모두 실제로 받은 판이다(public/vid — 12-04 Y88 막기 칸 · 11-27 LAB_종점 · 11-29 LAB_알바첫날). 새로 구운 영상은 없다.
// 화면 결: 위 큰 글자가 곧 말(GPT 이미지 손글씨 · public/hand) · 검정 · 흰 + 버터 한 색. 안전 영역 x 65~920 · y 269~1428. 끝 2.2초는 고정 엔딩(tools/편틀).
// 칸 바탕은 먹색 칸과 종이색 칸을 번갈아 둔다(같은 구도 잇달아 붙이지 않기).
import React from 'react';
import { Audio } from '@remotion/media';
import { AbsoluteFill, Img, interpolate, Loop, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { Ending, ENDING_SECONDS } from '../lib/Ending';
import { clamp, OUT } from '../lib/motion';
import { HAND } from './hand';
import { BGM, BTN, CROP, LEN, LEN_POST, SFX, SFX_END, T, TG, VO } from './timeline';

export type Ending_ = 'dm' | 'post';

export const FPS = 30;
export const F = (s: number) => Math.round(s * FPS);
export const TOTAL = F(LEN);
export const TOTAL_POST = F(LEN_POST);
export const SCENE_LEN = T.card; // 핵심 장면(장면 심사) — 0~3.75초 팔이 돋아 단추를 누르는 데까지

const INK = '#0A0A0A';
const BUTTER = '#F5C445';
const PAPER = '#F2ECE1';
const LEFT = 79;
const MASTER = 0.8;

const appear = (t: number, a: number, len = 0.22) => interpolate(t, [a, a + len], [0, 1], { ...clamp, easing: OUT });
/** 시퀀스 안에서 지금 시각(초, 편 전체 기준). */
const useT = (start: number) => useCurrentFrame() / FPS + start;

type R = { x: number; y: number; w: number; h: number };

// ───────────────────────── 부품 ─────────────────────────

/** 손글씨(public/hand) — h는 글자 높이, 폭이 maxW를 넘으면 줄인다. 들어올 때 한 번 튀어 오른다. cx를 주면 그 x를 가운데로 둔다. */
const Hand: React.FC<{ t: number; at: number; n: string; top: number; left?: number; h?: number; color?: 'ink' | 'white' | 'butter'; out?: number; center?: boolean; cx?: number; maxW?: number }> = ({ t, at, n, top, left = LEFT - 6, h = 104, color = 'ink', out, center = false, cx, maxW = 846 }) => {
  const [w0, h0] = HAND[n];
  const k = Math.min(h / h0, maxW / w0);
  const a = interpolate(t, [at, at + 0.12], [0, 1], clamp) * (out ? interpolate(t, [out - 0.06, out], [1, 0], clamp) : 1);
  if (a <= 0) return null;
  const pop = interpolate(t, [at, at + 0.1, at + 0.24], [0.86, 1.05, 1], clamp);
  const w = w0 * k;
  const mid = cx ?? (center ? 492 : null);
  return (
    <Img
      src={staticFile(`hand/${n}_${color}.png`)}
      style={{ position: 'absolute', left: mid !== null ? mid - w / 2 : left, top: top + (h - h0 * k) / 2, width: w, height: h0 * k, opacity: a, transform: `scale(${pop})`, transformOrigin: mid !== null ? '50% 60%' : '0% 60%', filter: color === 'ink' ? undefined : 'drop-shadow(0 4px 14px rgba(10,10,10,0.6))' }}
    />
  );
};

const TopShade: React.FC<{ solid: number; fade: number; o?: number }> = ({ solid, fade, o = 1 }) => (
  <div style={{ position: 'absolute', inset: 0, opacity: o, background: `linear-gradient(180deg, rgba(10,10,10,0.72) 0, rgba(10,10,10,0.55) ${solid}px, rgba(10,10,10,0) ${fade}px)` }} />
);

/** 받은 판(720×1280)을 화면 가득 — 소리는 끈다. zoom은 (ox, oy)를 기준으로 키운다. */
const Shot: React.FC<{ vid: string; from?: number; rate?: number; zoom?: number; ox?: number; oy?: number }> = ({ vid, from = 0, rate = 1, zoom = 1, ox = 540, oy = 960 }) => (
  <AbsoluteFill style={{ transform: `scale(${zoom})`, transformOrigin: `${ox}px ${oy}px` }}>
    <OffthreadVideo src={staticFile(`vid/${vid}`)} muted playbackRate={rate} trimBefore={Math.round(from * FPS)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  </AbsoluteFill>
);

/** 받은 판의 한 자리(crop, 720×1280 기준 px)를 상자(box) 크기로 잘라 움직이는 채로 보인다.
 *  loop(초)를 주면 from부터 그 길이만 되풀이한다 — 팔 · 다리가 붙은 구간만 보이게(12-06 최종 확인 「팔이 붙기 전으로 돌아가 구별이 안 됨」). */
const VidCrop: React.FC<{ vid: string; from: number; crop: R; w: number; loop?: number; rate?: number; style?: React.CSSProperties; children?: React.ReactNode }> = ({ vid, from, crop, w, loop, rate = 1, style, children }) => {
  const k = w / crop.w;
  const video = <OffthreadVideo src={staticFile(`vid/${vid}`)} muted playbackRate={rate} trimBefore={Math.round(from * FPS)} style={{ position: 'absolute', left: -crop.x * k, top: -crop.y * k, width: 720 * k, height: 1280 * k }} />;
  return (
    <div style={{ position: 'absolute', width: w, height: crop.h * k, overflow: 'hidden', borderRadius: 22, backgroundColor: INK, boxShadow: '0 14px 36px rgba(40,30,0,0.32)', ...style }}>
      {loop ? <Loop durationInFrames={Math.round((loop / rate) * FPS)} layout="none">{video}</Loop> : video}
      {children}
    </div>
  );
};

// ───────────────────────── 장면 ─────────────────────────

/** 받은 판(720×1280) 안의 자리를 Shot(zoom, ox, oy)이 그린 화면 자리로 옮긴다 — 화면 가득은 1.5배. */
const onScreen = (r: R, zoom: number, ox: number, oy: number) => {
  const x0 = ox + zoom * (r.x * 1.5 - ox), y0 = oy + zoom * (r.y * 1.5 - oy);
  return { x: x0, y: y0, w: r.w * 1.5 * zoom, h: r.h * 1.5 * zoom };
};

/** ① 훅 — 「결제 막으랬더니」 · 팔 없는 몽글이(o_block 0.3초부터)가 휴대폰 앞으로 뛰어 내려앉는 순간 몸에 팔이 붙어 파란 결제 단추를 누른다
 *  (받은 판 1.08초 한 장에 붙는다). 1.2초에 팔과 단추를 크게, 3.0초 「눌러」에 몽글이가 놀라 굳는다(o_freeze 0.8초부터). 단추에는 버터 테와 「결제」. */
const Hook: React.FC = () => {
  const t = useT(0);
  const isClose = t >= T.close;
  const zoom = isClose ? 1.3 + 0.06 * interpolate(t, [T.close, T.react], [0, 1], clamp) : 1.22 + 0.03 * interpolate(t, [0, T.close], [0, 1], clamp);
  const ox = isClose ? 760 : 600, oy = isClose ? 1240 : 1100; // 넓게 칸도 1.22배 — 어제 편(Y88)의 넓은 책상 첫 장면과 다르게(이해 시험 r1 둘 「같아 보임」)
  const btn = onScreen(BTN, zoom, ox, oy);
  const boxIn = isClose ? 0 : appear(t, 0.15, 0.2) * interpolate(t, [T.armIn - 0.1, T.armIn + 0.1], [1, 0], clamp); // 팔이 단추에 닿으면 테는 뺀다(미학 맹검 K27)
  const pulse = 1 + 0.05 * Math.max(0, Math.sin((t - 0.15) * Math.PI * 2.2));
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {t < T.react ? (
        <>
          <Shot vid="o_block_a.mp4" from={0.3} zoom={zoom} ox={ox} oy={oy} />
          <div style={{ position: 'absolute', left: btn.x - 12, top: btn.y - 12, width: btn.w + 24, height: btn.h + 24, border: `7px solid ${BUTTER}`, borderRadius: 18, opacity: boxIn, transform: `scale(${pulse})`, boxShadow: '0 0 0 3px rgba(10,10,10,0.35)' }} />
          <Hand t={t} at={isClose ? T.close + 0.05 : 0.15} n="m2" top={btn.y + btn.h + 22} h={70} cx={Math.min(btn.x + btn.w / 2, 850)} color="butter" />
        </>
      ) : (
        <Sequence from={F(T.react)} layout="none">
          <Shot vid="o_freeze_a.mp4" from={0.8} zoom={1.2 + 0.05 * interpolate(t, [T.react, T.card], [0, 1], clamp)} ox={420} oy={0} />
        </Sequence>
      )}
      <TopShade solid={150} fade={640} o={0.6} />
      <Hand t={t} at={-1} n="m1" top={280} h={104} color="white" out={T.close} />
      <Hand t={t} at={T.armIn} n="h2" top={396} h={124} color="butter" out={T.close} />
      <Hand t={t} at={T.close - 0.02} n="h2" top={280} h={112} color="white" />
      <Hand t={t} at={T.press - 0.12} n="m4" top={404} h={124} color="butter" />
    </AbsoluteFill>
  );
};

/** ② 증거 — Y88의 실제 시작 그림(팔 없음)을 카드로. 「「팔 없음」이라고 썼는데」. */
const Card: React.FC = () => {
  const t = useT(T.card);
  const pIn = appear(t, T.card - 0.05, 0.2);
  const W = 720, H = (W * 1920) / 1080 * 0.66;
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER }}>
      <Hand t={t} at={T.noArm} n="s1" top={286} h={96} maxW={860} />
      <div style={{ position: 'absolute', left: 520 - W / 2, top: 440 + (1 - pIn) * 30, width: W, height: H, opacity: pIn, borderRadius: 24, overflow: 'hidden', boxShadow: '0 16px 40px rgba(60,40,0,0.3)', transform: `scale(${1 + 0.04 * interpolate(t, [T.card, T.again], [0, 1], clamp)})` }}>
        <Img src={staticFile('img/i_desk.jpg')} style={{ position: 'absolute', left: -W * 0.03, top: -H * 0.3, width: W * 1.06, display: 'block' }} />
      </div>
      <Hand t={t} at={T.card + 0.1} n="k3" top={440 + H + 24} h={66} cx={520} />
    </AbsoluteFill>
  );
};

/** ②-2 또 — 「만지지 마」까지 더한 둘째 판(o_block2 0초부터 — 1.0~2.0초에 팔). */
const Again: React.FC = () => {
  const t = useT(T.again);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid="o_block2_a.mp4" from={0} zoom={1.12 + 0.05 * interpolate(t, [T.again, T.grid], [0, 1], clamp)} ox={600} oy={1150} />
      <TopShade solid={150} fade={640} o={0.6} />
      <Hand t={t} at={T.dontTouch} n="s2" top={286} h={96} color="white" maxW={860} />
      <Hand t={t} at={T.more} n="s3" top={406} h={150} color="butter" />
    </AbsoluteFill>
  );
};

/** ③ 기록 — 11-25~12-04 열흘 동안 받은 판 가운데 팔다리가 돋은 여덟 판을 모두(움직이는 채로) 하나씩 튀어 오르게. 「열흘 동안 만든 영상 / 팔다리 돋은 영상 8개」.
 *  12-06 최종 확인 「큰 글은 다른 날 · 8개인데 조각은 넷이고 첫 조각이 0초의 그 판」으로 넷 → 여덟(날짜 차례 — 서비스 · 종점 · 알바첫날 · 그리고 12-04 Y88 둘). */
const Grid: React.FC = () => {
  const t = useT(T.grid);
  const W = 300, G = 20;
  const col3 = (c: number) => 70 + c * (W + G);
  const col2 = (c: number) => 230 + c * (W + G);
  const row = (r: number) => 548 + r * (W + 14);
  const cells: { vid: string; from: number; crop: R; label: string; x: number; y: number; loop?: number }[] = [
    { vid: 's2_a.mp4', from: 1.3, loop: 1.7, crop: CROP.s2a, label: 'lb_arm', x: col3(0), y: row(0) },
    { vid: 's1_b.mp4', from: 2.45, crop: CROP.s1b, label: 'lb_leg', x: col3(1), y: row(0) },
    { vid: 'z7_a.mp4', from: 2.4, crop: CROP.z7, label: 'lb_arm', x: col3(2), y: row(0) },
    { vid: 'z8_a.mp4', from: 1.4, crop: CROP.z8, label: 'lb_leg', x: col3(0), y: row(1) },
    { vid: 'z8_c.mp4', from: 1.6, crop: CROP.z8c, label: 'lb_leg', x: col3(1), y: row(1) },
    { vid: 'a7_b.mp4', from: 3.2, crop: CROP.a7, label: 'lb_arm', x: col3(2), y: row(1) },
    { vid: 'o_block_a.mp4', from: 1.2, crop: CROP.oBlock, label: 'lb_arm', x: col2(0), y: row(2) },
    { vid: 'o_block2_a.mp4', from: 1.25, loop: 0.75, crop: CROP.oBlock2, label: 'lb_arm', x: col2(1), y: row(2) },
  ];
  const all = 1 + 0.05 * interpolate(t, [T.grid, T.fix], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER }}>
      <Hand t={t} at={T.grid + 0.05} n="k6" top={282} h={100} maxW={860} />
      <Hand t={t} at={T.eight} n="k2" top={396} h={124} maxW={860} />
      {cells.map((c, i) => {
        const at = T.pops[i];
        const p = appear(t, at, 0.18);
        if (p <= 0) return null;
        const again = T.limbs + (i % 4) * 0.06, third = T.sprouted + (3 - (i % 4)) * 0.06;
        const pop = interpolate(t, [at, at + 0.1, at + 0.22], [0.8, 1.05, 1], clamp) * interpolate(t, [again, again + 0.1, again + 0.24], [1, 1.06, 1], clamp) * interpolate(t, [third, third + 0.12, third + 0.3], [1, 0.95, 1], clamp) * all;
        return (
          <div key={i} style={{ position: 'absolute', left: c.x, top: c.y, width: W, height: W, opacity: p, transform: `scale(${pop})`, transformOrigin: '50% 60%' }}>
            {/* 판은 칸이 뜨는 순간부터 돈다(칸마다 팔다리가 돋은 구간이 보이게) */}
            <Sequence from={F(at - T.grid)} layout="none">
              <VidCrop vid={c.vid} from={c.from} loop={c.loop} crop={c.crop} w={W} style={{ left: 0, top: 0 }} />
            </Sequence>
            <Hand t={t} at={at + 0.1} n={c.label} top={14} left={14} h={62} color="white" />
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

/** ⑤ 바꿈 — 「막아」 대신 「고개를 저어」(o_block2b 0.4초부터 0.7배 — 단호한 얼굴로 고개를 젓는 데까지, 뛰기 전). */
const Fix: React.FC = () => {
  const t = useT(T.fix);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid="o_block2b_a.mp4" from={0.4} rate={0.7} zoom={1.55 + 0.06 * interpolate(t, [T.fix, T.side], [0, 1], clamp)} ox={360} oy={1260} /> {/* 얼굴 가까이 — 0초 훅(같은 책상 · 같은 시작 그림)과 다른 크기(올리기 전 검사 「같은 그림 0.0 · 11.0초」) */}
      <TopShade solid={150} fade={640} o={0.6} />
      <Hand t={t} at={T.insteadOf} n="f1" top={280} h={104} color="white" />
      <Hand t={t} at={T.shake} n="f2" top={396} h={124} color="butter" />
    </AbsoluteFill>
  );
};

/** 나란히 놓는 판 하나 — 받은 판의 몽글이 자리(CROP.wide)를 움직이는 채로. loop(초)를 주면 from부터 그만큼만 되풀이한다. */
const Panel: React.FC<{ vid: string; from: number; rate?: number; loop?: number; x: number; y: number; w: number; p: number; box: boolean }> = ({ vid, from, rate = 1, loop, x, y, w, p, box }) => {
  const c = CROP.wide;
  const k = w / c.w;
  const video = <OffthreadVideo src={staticFile(`vid/${vid}`)} muted playbackRate={rate} trimBefore={Math.round(from * FPS)} style={{ position: 'absolute', left: -c.x * k, top: -c.y * k, width: 720 * k, height: 1280 * k }} />;
  return (
    <div style={{ position: 'absolute', left: x, top: y + (1 - p) * 30, width: w, height: c.h * k, opacity: p, borderRadius: 24, overflow: 'hidden', backgroundColor: INK, boxShadow: '0 16px 40px rgba(0,0,0,0.5)', outline: box ? `7px solid ${BUTTER}` : '5px solid rgba(255,255,255,0.22)', outlineOffset: -6 }}>
      {loop ? <Loop durationInFrames={Math.round((loop / rate) * FPS)} layout="none">{video}</Loop> : video}
    </div>
  );
};

/** 팔이 붙은 구간 — o_block2 받은 판 1.25~2.0초(그 앞은 뛰어오르는 중, 뒤는 팔이 들어간다). 나란히 · 자료 안내 칸의 왼쪽 판은 이 구간만 되풀이한다
 *  (12-06 최종 확인 「왼쪽 조각이 팔이 붙기 전으로 돌아가는데 이름표는 계속 팔이 자랐다」). */
const ARM = { from: 1.22, loop: 0.8 } as const;

/** ⑥ 전후 나란히 — 왼쪽 팔이 자란 판(o_block2 팔 구간 되풀이) ↔ 오른쪽 고개를 젓는 판(o_block2b). 위 「팔 없이 고개만」(V4 「팔 없이 고개만 저었어요」). */
const Side: React.FC = () => {
  const t = useT(T.side);
  const PW = 500;
  const ph = CROP.wide.h * (PW / CROP.wide.w);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Hand t={t} at={T.noNo} n="g2" top={290} h={128} left={92} color="butter" maxW={840} />
      <Panel vid="o_block2_a.mp4" from={ARM.from} loop={ARM.loop} x={25} y={480} w={PW} p={appear(t, T.side - 0.05, 0.2)} box={false} />
      <Panel vid="o_block2b_a.mp4" from={0.4} x={555} y={480} w={PW} p={appear(t, T.side + 0.12, 0.2)} box />
      <Hand t={t} at={T.side + 0.2} n="h2" top={480 + ph + 24} h={68} cx={280} color="white" />
      <Hand t={t} at={T.side + 0.35} n="q5" top={480 + ph + 24} h={68} cx={800} color="butter" />
    </AbsoluteFill>
  );
};

/** ⑦ 한마디 — 다른 날의 둘째 증거(11-27 LAB_종점): 위 「내려앉아」로 다리가 돋은 첫 판(z8_a) ↔ 아래 「밑단이 땅에 붙고 몸만 기울인다」로
 *  고쳐 다리 없이 받은 둘째 판(z8_b, 버터 테). 위 「손이 필요한 말 말고 / 몸으로 하는 동작」.
 *  12-06 최종 확인 「아래 조각에 이름표가 없고 둘이 멈춰 같은 그림 두 장」으로 — 두 판을 520px로 키워 세로 가운데까지 쓰고, 오른쪽에 「요청 말 → 결과」 이름표,
 *  다리가 돋는 순간 · 내려앉아 몸을 기울이는 순간을 되풀이(다리 자리 테는 판이 뛰고 내려앉는 사이 자리가 바뀌어 뺐다). */
const Rule: React.FC = () => {
  const t = useT(T.rule);
  const W = 520;
  const aIn = appear(t, T.rule - 0.02, 0.2), bIn = appear(t, T.rule + 0.3, 0.2);
  const drift = 1 + 0.05 * interpolate(t, [T.rule, T.cta], [0, 1], clamp);
  const AY = 548, BY = 1088;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Hand t={t} at={T.hands} n="r1" top={280} h={104} color="white" maxW={860} />
      <Hand t={t} at={T.body} n="r2" top={396} h={124} color="butter" maxW={860} />
      <div style={{ position: 'absolute', left: 50, top: AY + (1 - aIn) * 24, width: W, height: W, opacity: aIn, transform: `scale(${drift})`, transformOrigin: '50% 50%' }}>
        <VidCrop vid="z8_a.mp4" from={0.3} loop={1.6} crop={CROP.z8legs} w={W} style={{ left: 0, top: 0 }} />
      </div>
      <Hand t={t} at={T.rule + 0.15} n="q2" top={AY + 110} h={66} left={600} color="white" maxW={420} />
      <Hand t={t} at={T.rule + 0.3} n="lb_leg" top={AY + 200} h={92} left={604} color="butter" />
      <div style={{ position: 'absolute', left: 50, top: BY + (1 - bIn) * 24, width: W, height: W, opacity: bIn, transform: `scale(${drift})`, transformOrigin: '50% 50%' }}>
        <VidCrop vid="z8_b.mp4" from={0.15} loop={2.0} crop={CROP.z8b} w={W} style={{ left: 0, top: 0, outline: `7px solid ${BUTTER}`, outlineOffset: -6 }} />
      </div>
      <Hand t={t} at={T.rule + 0.45} n="q3" top={BY + 70} h={62} left={600} color="white" maxW={430} />
      <Hand t={t} at={T.rule + 0.6} n="q4" top={BY + 160} h={80} left={604} color="butter" maxW={420} />
    </AbsoluteFill>
  );
};

/** ⑧ 자료 안내 — 「동작 바꿔 쓰기 표」 · 두 판(팔이 자란 판 ↔ 고개 젓는 판)과 그 아래 이름표 「막아」 → 「고개를 저어」 ·
 *  「댓글에 「팔」 / PDF로 드려요」(게시글판 「게시글 주소에서 / PDF로 받으세요」). 이해 시험 r1 셋 다 「흐지부지」 · 둘 「PDF 미리보기가 작다」로 바꿨다.
 *  12-06 최종 확인 「21초 무렵 두 조각이 둘 다 팔 없는 몽글이」로 — 왼쪽은 팔이 붙은 구간만 되풀이, 이름표를 조각 바로 아래로, 조각을 400px로. */
const Cta: React.FC<{ ending: Ending_ }> = ({ ending }) => {
  const t = useT(T.cta);
  const post = ending === 'post';
  const pdfAt = post ? TG.pdf : T.pdf;
  const PW = 400;
  const ph = CROP.wide.h * (PW / CROP.wide.w);
  const PY = 430;
  const arrowIn = appear(t, T.cta + 0.4, 0.2);
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER }}>
      <Hand t={t} at={T.cta + 0.03} n="cta" top={280} h={112} maxW={860} />
      <Panel vid="o_block2_a.mp4" from={ARM.from} loop={ARM.loop} x={70} y={PY} w={PW} p={appear(t, T.cta + 0.15, 0.2)} box={false} />
      <Panel vid="o_block2b_a.mp4" from={0.3} rate={0.62} x={610} y={PY} w={PW} p={appear(t, T.cta + 0.4, 0.2)} box />
      {/* 「막아」 → 「고개를 저어」 — 두 판 사이 버터 화살표 */}
      <svg width={70} height={90} viewBox="0 0 70 90" style={{ position: 'absolute', left: 505, top: PY + ph / 2 - 45, opacity: arrowIn }}>
        <path d="M14 12 L52 45 L14 78" fill="none" stroke={BUTTER} strokeWidth={16} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <Hand t={t} at={T.cta + 0.25} n="q1" top={PY + ph + 20} h={76} cx={270} />
      <Hand t={t} at={T.cta + 0.5} n="f2" top={PY + ph + 22} h={70} cx={768} maxW={470} />
      <Hand t={t} at={post ? TG.word : T.word} n={post ? 'pg1' : 'dm1'} top={1070} h={104} cx={492} maxW={760} />
      <Hand t={t} at={pdfAt} n={post ? 'pg2' : 'dm2'} top={1192} h={96} cx={492} maxW={760} />
    </AbsoluteFill>
  );
};

// ───────────────────────── 본편 ─────────────────────────

export const Film: React.FC<{ bgm?: boolean; voice?: boolean; ending?: Ending_ }> = ({ bgm = true, voice = true, ending = 'dm' }) => {
  const len = ending === 'post' ? LEN_POST : LEN;
  const end = len - ENDING_SECONDS;
  const vo = VO.map((v) => (v.id === 'P2' && ending === 'post' ? { ...v, id: 'P2G' } : v));
  const sfx = [...SFX, ...SFX_END[ending]];
  const seq = (a: number, b: number, name: string, el: React.ReactNode) => (
    <Sequence from={F(a)} durationInFrames={F(b) - F(a)} name={name}>{el}</Sequence>
  );
  const bgmVol = (f: number) => {
    const s = f / FPS;
    const fadeIn = interpolate(s, [0, 0.4], [0.4, 1], clamp);
    const duck = 1 - (1 - BGM.duck / BGM.vol) * interpolate(s, [T.react - 0.05, T.react + 0.1, T.card - 0.1, T.card + 0.1], [0, 1, 1, 0], clamp) * 0.5;
    const tail = interpolate(s, [end - 0.3, end + 0.6], [1, 0.45], clamp) * interpolate(s, [len - BGM.fadeOut, len], [1, 0], clamp);
    return MASTER * BGM.vol * fadeIn * duck * tail;
  };
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {seq(0, T.card, '훅 · 팔이 자랐다', <Hook />)}
      {seq(T.card, T.again, '증거 · 시작 그림', <Card />)}
      {seq(T.again, T.grid, '또 · 만지지 마', <Again />)}
      {seq(T.grid, T.fix, '기록 · 여덟 판', <Grid />)}
      {seq(T.fix, T.side, '바꿈 · 고개를 저어', <Fix />)}
      {seq(T.side, T.rule, '전후 나란히 · 팔 없이 안 돼', <Side />)}
      {seq(T.rule, T.cta, '한마디 · 몸으로 하는 동작', <Rule />)}
      <Sequence from={F(end)} durationInFrames={F(len) - F(end)} name="고정 엔딩">
        <Ending channel="yuhobuilds" voice={voice} />
      </Sequence>
      {/* 엔딩 첫 장이 빈 검정이라 자료 칸을 그 위에 0.2초 더 두고 넘긴다(Y88 · Y103과 같다) */}
      <Sequence from={F(T.cta)} durationInFrames={F(end) - F(T.cta) + 6} name="자료 안내">
        <Cta ending={ending} />
      </Sequence>

      {bgm && (
        <Sequence from={F(BGM.from)} name="배경음">
          <Audio src={staticFile(BGM.file)} volume={(f: number) => bgmVol(f + F(BGM.from))} />
        </Sequence>
      )}
      {voice &&
        vo.map((v) => (
          <Sequence key={v.id} from={F(v.at)} name={`말 ${v.id}`}>
            <Audio src={staticFile(`vo/${v.id}.wav`)} volume={MASTER} />
          </Sequence>
        ))}
      {sfx.map((s, i) => (
        <Sequence key={`sfx-${i}`} from={F(s.at)} name={`효과음 ${s.file}`}>
          <Audio src={staticFile(`sfx/${s.file}.wav`)} volume={MASTER * s.v} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

/** 핵심 장면(장면 심사) — 시청자가 보는 그대로 0~3.75초. */
export const Scene: React.FC = () => <Film />;
