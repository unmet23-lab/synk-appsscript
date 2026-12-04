// 「PDF 세 개 합치려다 결제 창 — 클로드에 한 줄」 본편 — 수요 장부 yuhobuilds 3(유료 구독 대신 쓰는 무료 도구, 장부 Y94, 11-30 · 완전 초보 개편 전후 편).
// 처음 막힘 · 되묻는 말 반응 · 끝 안내는 몽글이 Omni 1.2 Flash 샷(영상칸/ — 제작 절차 「정지 그림 칸은 Omni 영상으로」), 가운데는 범수 보이스오버와 실제 화면이다.
// 실제 화면은 2026-11-30 클로드 웹(휴대폰 폭 430px)에 꾸민 예시 PDF 셋과 한 줄을 보내 받은 화면(시안/실험/)이고, 서류 쪽 그림은 올린 PDF와 받은 PDF를 그대로 그렸다.
// 화면 결: 위 큰 글자가 곧 말 · 검정 · 흰 + 버터 한 곳 · SUIT 하나. 안전 영역 x 65~920 · y 269~1428. 끝 2.2초는 고정 엔딩(tools/편틀).
import React from 'react';
import { Audio } from '@remotion/media';
import { AbsoluteFill, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { KO } from '../lib/fonts';
import { Ending, ENDING_SECONDS } from '../lib/Ending';
import { clamp, IN_OUT, OUT } from '../lib/motion';
import { ANSWER, ASKBACK, ASKBACK_VEIL, BGM, IMG, IN, LEN, LEN_CLIP, LEN_POST, NAMES, NUM, OUT_PAGES, P2G_AT, SFX, SFX_END, T, TCLIP, TG, VO } from './timeline';

export type Ending_ = 'dm' | 'post' | 'clip';

export const FPS = 30;
export const F = (s: number) => Math.round(s * FPS);
export const TOTAL = F(LEN);
export const TOTAL_POST = F(LEN_POST);
export const TOTAL_CLIP = F(LEN_CLIP);

const INK = '#0A0A0A';
const WHITE = '#FFFFFF';
const BUTTER = '#F5C445';
const SOFT = 'rgba(255,255,255,0.78)';
const CLAUDE_BG = '#1F1F1E';
const LEFT = 79;
const MASTER = 0.8;

const inWin = (t: number, a: number, b: number) => t >= a && t < b;
const appear = (t: number, a: number, len = 0.22) => interpolate(t, [a, a + len], [0, 1], { ...clamp, easing: OUT });

// ───────────────────────── 부품 ─────────────────────────

const Tag: React.FC<{ o?: number; clip?: boolean }> = ({ o = 1, clip = false }) => (
  <div style={{ position: 'absolute', left: 84, top: 286, opacity: o, fontFamily: KO, fontSize: 34, fontWeight: 700, letterSpacing: '0.01em', lineHeight: 1.2, color: WHITE, whiteSpace: 'nowrap' }}>
    {clip ? (
      <>
        SYNK SHIFT<span style={{ fontWeight: 500, opacity: 0.7, marginLeft: 16 }}>AI 실전교육</span>
      </>
    ) : (
      <>
        yuhobuilds<span style={{ fontWeight: 500, opacity: 0.7, marginLeft: 16 }}>AI와 회사 만들기</span>
      </>
    )}
  </div>
);

/** 공정위 추천·보증 심사지침(2026-06-01) 및 12-04 얼굴 규칙 「다」 — 몽글(AI 캐릭터) 등장 구간 상시 표시. 안전 영역(x ≤ 920 · y ≥ 269) 안. */
const AiBadge: React.FC = () => (
  <div style={{ position: 'absolute', right: 168, top: 286, padding: '8px 18px', borderRadius: 999, backgroundColor: 'rgba(10,10,10,0.72)', border: '1px solid rgba(255,255,255,0.28)', fontFamily: KO, fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.15, color: WHITE, whiteSpace: 'nowrap' }}>
    AI 캐릭터(가상인물)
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

/** 실제 화면 한 장을 w 폭으로, 원본의 sy부터 sh 높이만 보인다(원본 px). */
const Card: React.FC<{ src: string; nat: { w: number; h: number }; w: number; sy?: number; sh?: number; style?: React.CSSProperties; children?: React.ReactNode }> = ({ src, nat, w, sy = 0, sh, style, children }) => {
  const k = w / nat.w;
  const h = Math.round((sh ?? nat.h - sy) * k);
  return (
    <div style={{ position: 'absolute', width: w, height: h, overflow: 'hidden', borderRadius: 16, backgroundColor: CLAUDE_BG, boxShadow: '0 12px 40px rgba(0,0,0,0.55)', outline: '1px solid rgba(255,255,255,0.22)', ...style }}>
      <Img src={staticFile(src)} style={{ position: 'absolute', left: 0, top: -sy * k, width: w }} />
      {children}
    </div>
  );
};

/** 원본 px 상자를 카드 안 자리로 — 버터 테. */
const Box: React.FC<{ p: number; k: number; sy: number; r: { x: number; y: number; w: number; h: number }; pad?: number }> = ({ p, k, sy, r, pad = 6 }) =>
  p <= 0 ? null : (
    <div style={{ position: 'absolute', left: r.x * k - pad, top: (r.y - sy) * k - pad, width: r.w * k + pad * 2, height: r.h * k + pad * 2, border: `6px solid ${BUTTER}`, borderRadius: 12, opacity: p, transform: `scale(${1.05 - 0.05 * p})` }} />
  );

/** 서류 한 쪽(받은 PDF · 올린 PDF를 그대로 그린 그림). */
const Page: React.FC<{ src: string; w: number; style?: React.CSSProperties }> = ({ src, w, style }) => (
  <div style={{ position: 'absolute', width: w, height: Math.round((w * IMG.page.h) / IMG.page.w), borderRadius: 6, overflow: 'hidden', backgroundColor: WHITE, boxShadow: '0 8px 26px rgba(0,0,0,0.5)', ...style }}>
    <Img src={staticFile(src)} style={{ width: '100%', height: '100%' }} />
  </div>
);

/** 화면 칸 뒤 바탕 — 몽글이 책상(시작 그림 i_open)을 흐리고 어둡게. 펠트 장면과 실제 화면이 한 세계로 이어지게(장면 심사 v2 「펠트에서 까만 평면으로 갑자기」). */
const FeltBg: React.FC<{ t: number }> = ({ t }) => (
  <AbsoluteFill style={{ overflow: 'hidden' }}>
    <Img src={staticFile('img/felt_bg.jpg')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(18px) brightness(0.42) saturate(0.9)', transform: `scale(${1.12 + 0.02 * Math.min(1, t / 3)})` }} />
  </AbsoluteFill>
);

/** 펠트 태블릿 화면으로 다가가며 어두워진다 — 다음 칸(실제 화면)으로 잇는 다리. */
const TAB = { x: 280, y: 1080 };
const zoomIn = (t: number, end: number) => interpolate(t, [end - 0.38, end], [0, 1], { ...clamp, easing: IN_OUT });

// ───────────────────────── 장면 ─────────────────────────

/** ① 결과 먼저 — 올린 PDF 셋이 가운데로 모여(영수증이 맨 위) 클로드가 보낸 파일의 실제 미리보기로 바뀐다(같은 틀 · 같은 크기 · 같은 자리).
 * 미리보기는 높이 FH에 맞추고, 셋이 모인 묶음의 맨 위 쪽은 미리보기 속 첫 쪽(영수증)과 같은 자리 · 같은 크기다. */
const FX = 90;
const FY = 585;
const FW = 900;
const FH = 770;
const PK = FH / IMG.preview.h; // 미리보기 축척
const PV_W = Math.round(IMG.preview.w * PK);
const PV_X = Math.round((FW - PV_W) / 2);
const PG = { x: PV_X + 48 * PK, y: 184 * PK, w: 1147 * PK }; // 미리보기 속 첫 쪽 자리(원본 px 48 · 184 · 폭 1147)
export const Hook: React.FC<{ t: number; bare?: boolean; clip?: boolean }> = ({ t, bare = false, clip = false }) => {
  const s = interpolate(t, [T.slide, T.slide + 0.55], [0, 1], { ...clamp, easing: IN_OUT });
  const p = interpolate(t, [T.wipe, T.wipe + 0.8], [0, 1], { ...clamp, easing: OUT });
  const push = interpolate(t, [0, T.stuck], [0, 1], clamp);
  // 밀어 바꾼 뒤 3.3초까지 받은 파일 쪽으로 천천히 다가간다(올리기 전 검사 11-30 「2.5~3.0초 멈춤」) — 틀은 그대로, 안만
  const late = interpolate(t, [T.wipe + 0.75, T.stuck], [0, 1], { ...clamp, easing: Easing.in(Easing.quad) });
  const W0 = 400;
  const xs0 = [24, 252, 480];
  const ys0 = [52, 100, 148];
  const fan = [-5, 3, 0];
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <FeltBg t={t} />
      {!bare && <Tag clip={clip} />}
      {!bare && (
        <Big t={t} at={0} top={350} size={80}>
          PDF 세 개가
        </Big>
      )}
      {!bare && (
        <Big t={t} at={T.sec} top={444} size={96}>
          <Gold>17초</Gold> 만에 한 파일로
        </Big>
      )}
      <div style={{ position: 'absolute', left: FX, top: FY, width: FW, height: FH, borderRadius: 18, overflow: 'hidden', backgroundColor: CLAUDE_BG, boxShadow: '0 12px 40px rgba(0,0,0,0.55)', transform: `scale(${1 + 0.03 * push})`, transformOrigin: '50% 50%' }}>
        <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + 0.07 * late})`, transformOrigin: '50% 30%' }}>
        {IN.map((src, i) => {
          const w = W0 + (PG.w - W0) * s;
          const x = xs0[i] + (PG.x - xs0[i]) * s;
          const y = ys0[i] + (PG.y - ys0[i]) * s;
          return <Page key={src} src={src} w={w} style={{ left: x, top: y, transform: `rotate(${fan[i] * s}deg)`, zIndex: i }} />;
        })}
        <div style={{ position: 'absolute', inset: 0, clipPath: `inset(0 ${(1 - p) * 100}% 0 0)`, backgroundColor: CLAUDE_BG, zIndex: 5 }}>
          <Img src={staticFile(IMG.preview.src)} style={{ position: 'absolute', left: PV_X, top: 0, width: PV_W, height: FH }} />
        </div>
        </div>
        {p > 0.01 && p < 0.97 && <div style={{ position: 'absolute', left: p * FW - 3, top: 0, width: 6, height: FH, backgroundColor: WHITE, boxShadow: '0 0 18px rgba(0,0,0,0.45)', zIndex: 6 }} />}
      </div>
      {!bare && (
        <Small t={t} at={0.1} out={T.wipe + 0.05} top={FY + FH + 26} size={36}>
          올린 PDF 셋 — 견적서 · 계약서 · 영수증
        </Small>
      )}
      {!bare && (
        <Small t={t} at={T.wipe + 0.2} top={FY + FH + 26} size={36} color={BUTTER}>
          보내고 17초 뒤, 클로드가 보낸 파일 하나
        </Small>
      )}
    </AbsoluteFill>
  );
};

/** ② 막힘 — 몽글이가 펠트 태블릿(화면에 결제 카드)을 두 번 밀다가 털썩, 땀방울(Omni o1). */
const Stuck: React.FC<{ vid: string; from: number; clip?: boolean }> = ({ vid, from, clip = false }) => {
  const t = useCurrentFrame() / FPS + T.stuck;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <AbsoluteFill style={{ transform: `scale(${1 + 2.2 * zoomIn(t, T.send)})`, transformOrigin: `${TAB.x}px ${TAB.y}px` }}>
        <Shot vid={vid} from={from} zoom={1.08 + 0.05 * interpolate(t, [T.stuck, T.send], [0, 1], clamp)} ox={420} oy={1250} />
      </AbsoluteFill>
      <AbsoluteFill style={{ backgroundColor: INK, opacity: zoomIn(t, T.send) }} />
      <TopShade solid={420} fade={660} />
      {clip && <AiBadge />}
      <Big t={t} at={T.stuck + 0.1} top={300} size={84}>
        합치기를 누르면
      </Big>
      <Big t={t} at={T.pay} top={402} size={92}>
        꼭 <Gold>결제 창</Gold>부터
      </Big>
    </AbsoluteFill>
  );
};

/** ③ 보낸 것 — 클로드 웹(휴대폰) 입력 칸의 실제 화면: PDF 셋 + 보낸 한 줄. 그 한 줄을 아래에 크게. */
const ASK = ['이 PDF 세 개를', '한 파일로 합쳐 줘.', '영수증을 맨 앞으로.'];
const SEND_FILES = { x: 80, y: 52, w: 1136, h: 368 }; // send.png 속 올린 PDF 셋(원본 px)
const SEND_BUTTON = { x: 1132, y: 576, w: 88, h: 88 }; // send.png 속 보내기 단추
const SEND_AT = { files: 7.19, button: 8.86 }; // 말 V3 「세 파일을」 · 「보냈어요」
const Send: React.FC<{ t: number; clip?: boolean }> = ({ t, clip = false }) => {
  const total = ASK.join('').length;
  const typed = Math.floor(interpolate(t, [T.type, T.type + 0.6], [0, total], clamp));
  let left = typed;
  const cw = 900;
  const ck = cw / IMG.send.w;
  const push = interpolate(t, [T.send, T.result], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Small t={t} at={T.send + 0.05} top={286} size={48} color={WHITE}>
        클로드에 보낸 것
      </Small>
      <Card src={IMG.send.src} nat={IMG.send} w={cw} style={{ left: 90, top: 372 + (1 - appear(t, T.send + 0.1, 0.3)) * 30, opacity: appear(t, T.send + 0.1, 0.3), transform: `scale(${1 + 0.05 * push})`, transformOrigin: '50% 0' }}>
        {/* 말 「세 파일을」에 올린 PDF 셋, 「보냈어요」에 보내기 단추 — 박마다 하나씩(올리기 전 검사 11-30 「7.0 · 8.5~9.5초 멈춤」) */}
        <Box p={appear(t, SEND_AT.files, 0.3) * (1 - appear(t, T.type, 0.2))} k={ck} sy={0} r={SEND_FILES} pad={4} />
        <Box p={appear(t, SEND_AT.button, 0.25)} k={ck} sy={0} r={SEND_BUTTON} pad={4} />
      </Card>
      <div style={{ position: 'absolute', left: LEFT, top: 372 + Math.round(IMG.send.h * ck) + 70, fontFamily: KO, fontSize: 80, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.16, color: WHITE, whiteSpace: 'nowrap' }}>
        {t >= T.type &&
          ASK.map((line, i) => {
            const n = Math.max(0, Math.min(line.length, left));
            left -= line.length;
            const s = line.slice(0, n);
            return <div key={i}>{i === 2 ? <Gold>{s}</Gold> : s}{n === 0 ? ' ' : ''}</div>;
          })}
      </div>
      {clip && (
        <Small t={t} at={T.send + 0.15} top={1272} size={28} color={SOFT}>
          ※ 가상 예시 서류 · 계좌·주민번호·사내 기밀은 가리고 사용
        </Small>
      )}
    </AbsoluteFill>
  );
};

/** 쪽 목록 — 받은 파일의 쪽을 차례대로 한 줄씩(쪽 그림 + 「n쪽 이름」). order는 OUT_PAGES 번호의 차례. */
const ROW_H = 214;
const ROW_W = 141;
const PageList: React.FC<{ t: number; top: number; order: number[]; at: number; gold?: number; moveAt?: number; from?: number[]; stagger?: number; rowH?: number }> = ({ t, top, order, at, gold, moveAt, from, stagger = 0.15, rowH = ROW_H }) => {
  // 자리 옮기기: 옮기는 줄(gold)은 오른쪽으로 빠졌다가(0~0.35) 아래로 내려가(0.35~0.65) 다시 들어온다(0.65~1). 나머지 줄은 0.3~0.7에 한 칸씩 올라간다 — 글자끼리 겹치지 않게.
  const m = moveAt === undefined ? 1 : interpolate(t, [moveAt, moveAt + 0.8], [0, 1], clamp);
  const ease = (a: number, b: number) => interpolate(m, [a, b], [0, 1], { ...clamp, easing: IN_OUT });
  return (
    <>
      {order.map((pi, slot) => {
        const a = appear(t, at + slot * stagger, 0.25);
        const prev = from ? from.indexOf(pi) : slot;
        const mover = moveAt !== undefined && pi === gold;
        const k = mover ? ease(0.35, 0.65) : ease(0.3, 0.7);
        const y = top + (prev + (slot - prev) * k) * rowH;
        const dx = mover ? 560 * (ease(0, 0.35) - ease(0.65, 1)) : 0;
        // 옮기는 줄의 글은 빠져 있는 동안 숨긴다 — 오른쪽 끝에서 「4쪽 견」으로 잘리지 않게(미학 맹검 11-30 K5). 쪽 번호는 숨은 동안 바뀐다.
        const textOp = mover ? 1 - ease(0.02, 0.22) + ease(0.72, 0.92) : 1;
        const isGold = pi === gold && (moveAt === undefined || m > 0);
        return (
          <div key={pi} style={{ position: 'absolute', left: 120 + dx, top: y + (1 - a) * 20, opacity: a, width: 820, height: rowH - 14 }}>
            <Page src={OUT_PAGES[pi]} w={ROW_W} style={{ left: 0, top: 0 }} />
            <div style={{ position: 'absolute', left: ROW_W + 44, top: (rowH - 14) / 2 - 40, fontFamily: KO, fontSize: 64, fontWeight: 800, letterSpacing: '-0.04em', color: isGold ? BUTTER : WHITE, whiteSpace: 'nowrap', opacity: textOp }}>
              <span style={{ color: SOFT, fontWeight: 700, marginRight: 22 }}>{(k >= 0.5 ? slot : prev) + 1}쪽</span>
              {NAMES[pi]}
            </div>
          </div>
        );
      })}
    </>
  );
};

/** ④ 받은 파일 — 클로드가 보낸 merged.pdf의 실제 미리보기(첫 쪽 영수증 · 「페이지 1 / 4」), 이어 쪽 목록 1 → 4. */
const BADGE = { x: 901, y: 1700, w: 272, h: 84 }; // 미리보기의 「페이지 1 / 4」(원본 px)
const RESULT_ROW_AT = 12.05; // V4가 11.9초에 끝난 뒤
const Result: React.FC<{ t: number }> = ({ t }) => {
  const listAt = T.pages + 0.35;
  const cw = 640;
  const k = cw / IMG.preview.w;
  const cardOut = interpolate(t, [listAt - 0.25, listAt], [1, 0], clamp);
  const push = interpolate(t, [T.result, listAt], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Big t={t} at={T.result + 0.05} top={286} size={76} out={listAt}>
        영수증이 맨 앞
      </Big>
      <Big t={t} at={T.pages} top={listAt <= t ? 286 : 378} size={listAt <= t ? 84 : 96}>
        <Gold>{NUM.pages}쪽</Gold> 한 파일
      </Big>
      {cardOut > 0 && (
        <Card src={IMG.preview.src} nat={IMG.preview} w={cw} style={{ left: 220, top: 500, opacity: cardOut, transform: `scale(${1 + 0.04 * push})`, transformOrigin: '50% 40%' }}>
          <Box p={appear(t, T.pages, 0.25)} k={k} sy={0} r={BADGE} pad={4} />
        </Card>
      )}
      {t >= listAt - 0.1 && <PageList t={t} top={430} order={[0, 1, 2, 3]} at={listAt} gold={0} />}
      {/* 목록이 다 선 뒤 1쪽 영수증에 테(올리기 전 검사 11-30 「12.0~12.5초 멈춤」) */}
      <Box p={appear(t, RESULT_ROW_AT, 0.3)} k={1} sy={0} r={{ x: 108, y: 420, w: 560, h: ROW_H - 14 + 20 }} pad={0} />
    </AbsoluteFill>
  );
};

/** ⑤ 덧붙인 말 — 받은 답의 실제 화면. 덧붙인 문장(견적서 · 계약서 순서는 말이 없어서 이렇게 정했다)에 테. */
const TWIST_BOX_AT = 13.94; // 말 V5 「덧붙였어요」
const Twist: React.FC<{ t: number; bare?: boolean }> = ({ t, bare = false }) => {
  const cw = 840;
  const cx = 110;
  const k = cw / IMG.answer.w;
  // 테는 말 「덧붙였어요」에, 다가감은 「나머지」 앞에서(올리기 전 검사 11-30 「14.0~15.0초 멈춤」). 다가가는 중심은 답 글의 오른쪽 끝 —
  // 글이 오른쪽 단추 자리(x 920)를 넘지 않게(같은 검사 「15.0초 오른쪽 끝 937px」)
  const box = appear(t, TWIST_BOX_AT, 0.3);
  const zoom = interpolate(t, [T.rest - 0.4, T.rest + 0.5], [1, 1.07], { ...clamp, easing: IN_OUT });
  const cy = 480 + (ASKBACK.y + ASKBACK.h / 2) * k;
  const ox = cx + (ASKBACK.x + ASKBACK.w) * k;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {!bare && (
        <Big t={t} at={T.twist + 0.05} top={286} size={80}>
          근데 클로드가 <Gold>덧붙인 말</Gold>
        </Big>
      )}
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${zoom})`, transformOrigin: `${ox}px ${cy}px` }}>
        <Card src={IMG.answer.src} nat={IMG.answer} w={cw} sy={ANSWER.y} sh={ANSWER.h} style={{ left: cx, top: 480 }}>
          {box > 0 && <div style={{ position: 'absolute', left: ASKBACK_VEIL.x * k, top: ASKBACK_VEIL.y * k, width: ASKBACK_VEIL.w * k, height: ASKBACK_VEIL.h * k, backgroundColor: CLAUDE_BG, opacity: 0.72 * box }} />}
          <Box p={box} k={k} sy={0} r={ASKBACK} pad={6} />
        </Card>
      </div>
    </AbsoluteFill>
  );
};

/** ⑤-2 반응 — 몽글이가 묶인 서류 앞에서 「아차」(Omni m1). */
const React_: React.FC<{ vid: string; from: number; clip?: boolean }> = ({ vid, from, clip = false }) => {
  const t = useCurrentFrame() / FPS + T.react;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid={vid} from={from} zoom={1.3} ox={560} oy={1200} />
      <TopShade solid={430} fade={660} />
      {clip && <AiBadge />}
      <Big t={t} at={T.react + 0.05} top={300} size={80}>
        나머지 순서는
      </Big>
      <Big t={t} at={T.self} top={404} size={96}>
        <Gold>자기가</Gold> 정했대요
      </Big>
    </AbsoluteFill>
  );
};

/** ⑥ 한 줄 더 — 이어 보낸 「견적서를 맨 뒤로 옮겨 줘.」(실제 화면의 말풍선), 쪽 목록에서 견적서가 맨 뒤로(받은 파일의 실제 차례). */
// follow.png에서 보낸 말풍선 자리(원본 px) — 말풍선만 잘라 원본 크기 그대로 보인다(미학 맹검 11-30 C010 「깨알 같은 글씨」 · 폭 900에 통째로 줄이면 0.7배).
const FOLLOW_CROP = { x: 560, y: 0, w: 680, h: 160 };
const FOLLOW_ROW = 206; // 넷째 줄 글이 아래 앱 글자 자리(y 1428)를 넘지 않게(올리기 전 검사 11-30 「18.5초 아래 끝 1439px」)
const FOLLOW_BOX_AT = 19.15; // 말 V6 「뒤로」
const Follow: React.FC<{ t: number }> = ({ t }) => {
  const fa = appear(t, T.follow + 0.05, 0.3);
  const fTop = 486;
  const listTop = fTop + FOLLOW_CROP.h + 22;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Big t={t} at={T.follow + 0.1} top={286} size={84}>
        한 줄 더 보내니
      </Big>
      <Big t={t} at={T.move} top={384} size={84}>
        <Gold>견적서</Gold>가 맨 뒤로
      </Big>
      <div style={{ position: 'absolute', left: 270, top: fTop + (1 - fa) * 24, width: FOLLOW_CROP.w, height: FOLLOW_CROP.h, overflow: 'hidden', borderRadius: 16, backgroundColor: CLAUDE_BG, boxShadow: '0 12px 40px rgba(0,0,0,0.55)', outline: '1px solid rgba(255,255,255,0.22)', opacity: fa }}>
        <Img src={staticFile(IMG.follow.src)} style={{ position: 'absolute', left: -FOLLOW_CROP.x, top: -FOLLOW_CROP.y, width: IMG.follow.w }} />
      </div>
      <PageList t={t} top={listTop} order={[0, 2, 3, 1]} from={[0, 1, 2, 3]} at={T.follow} stagger={0} gold={1} moveAt={T.move} rowH={FOLLOW_ROW} />
      {/* 말 「뒤로」에 맨 뒤로 간 견적서 줄에 테(올리기 전 검사 11-30 「19.0~19.5초 멈춤」) */}
      <Box p={appear(t, FOLLOW_BOX_AT, 0.3)} k={1} sy={0} r={{ x: 108, y: listTop + 3 * FOLLOW_ROW - 10, w: 560, h: FOLLOW_ROW - 14 + 20 }} pad={0} />
    </AbsoluteFill>
  );
};

/** ⑦ 전후를 다시 크게 — 올린 PDF 셋과 받은 파일 하나를 나란히(끝 앞 가장 센 장면), 「17초」. */
const Again: React.FC<{ t: number }> = ({ t }) => {
  const push = interpolate(t, [T.again, T.cta], [0, 1], clamp);
  const a = appear(t, T.again + 0.03, 0.25);
  const b = appear(t, T.again + 0.35, 0.3);
  const W = 410;
  const H = Math.round(IMG.preview.h * (W / IMG.preview.w));
  const TOP = 620;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <FeltBg t={t - T.again} />
      <Big t={t} at={T.again + 0.03} top={300} size={92}>
        PDF 세 개가 한 파일로
      </Big>
      <Big t={t} at={T.again + 0.5} top={404} size={120} color={BUTTER}>
        {NUM.sec}초
      </Big>
      <Small t={t} at={T.again + 0.6} top={452} left={300} size={44} color={WHITE}>
        보내고 받기까지
      </Small>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + 0.08 * push})`, transformOrigin: `540px ${TOP + H / 2}px` }}>
        {IN.map((src, i) => (
          <Page key={src} src={src} w={250} style={{ left: 96 + i * 46, top: TOP + 70 + i * 52 + (1 - a) * 30, opacity: a, transform: `rotate(${-6 + i * 5}deg)`, zIndex: i }} />
        ))}
        <Card src={IMG.preview.src} nat={IMG.preview} w={W} style={{ left: 560, top: TOP + (1 - b) * 30, opacity: b }} />
      </div>
      <Small t={t} at={T.again + 0.2} top={TOP + H + 30} left={96} size={36}>
        올린 PDF 셋
      </Small>
      <Small t={t} at={T.again + 0.45} top={TOP + H + 30} left={560} size={36} color={BUTTER}>
        받은 파일 하나 · 4쪽
      </Small>
    </AbsoluteFill>
  );
};

/** ⑧ 자료 안내 — 몽글이(Omni e1)가 웃으며 통통. 받는 것을 쪽지에 또렷이, 오른쪽에 자료 PDF 첫 장. */
const NOTE = ['보낸 두 줄 그대로', '순서 바꾸는 말', '계좌 · 주민번호 가리기'];
const Cta: React.FC<{ ending: Ending_; vid: string; from: number }> = ({ ending, vid, from }) => {
  const t = useCurrentFrame() / FPS + T.cta;
  const len = ending === 'clip' ? LEN_CLIP : ending === 'post' ? LEN_POST : LEN;
  const end = len - ENDING_SECONDS;
  const note = appear(t, T.cta + 0.3, 0.3);
  const word = ending === 'clip' ? TCLIP.word : ending === 'post' ? TG.word : T.word;
  const arrow = ending === 'clip' ? appear(t, word + 0.08, 0.25) : 0;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Shot vid={vid} from={from} rate={Math.min(1, (4 - from) / (end - T.cta + 0.05))} dy={240} zoom={1 + 0.08 * interpolate(t, [T.cta, end], [0, 1], clamp)} />
      <TopShade solid={660} fade={860} />
      {ending === 'clip' && <AiBadge />}
      <Big t={t} at={T.cta + 0.05} top={286} size={ending === 'clip' ? 60 : 66}>
        보낸 두 줄과 가릴 것
      </Big>
      <Big t={t} at={word} top={378} size={ending === 'clip' ? 80 : 88}>
        {ending === 'clip' ? (
          <>
            <Gold>아래 블로그</Gold>에 정리했어요
          </>
        ) : ending === 'post' ? (
          <>
            <Gold>게시글</Gold>에 적어 뒀어요
          </>
        ) : (
          <>
            댓글에 <Gold>「합치기」</Gold>
          </>
        )}
      </Big>
      <div style={{ position: 'absolute', left: LEFT, top: 500 + (1 - note) * 20, width: 841, opacity: note, backgroundColor: '#FBF7EE', borderRadius: 14, padding: '18px 28px 22px', boxSizing: 'border-box', boxShadow: '0 10px 30px rgba(0,0,0,0.45)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontFamily: KO, fontSize: 30, fontWeight: 700, letterSpacing: '-0.02em', color: '#6B6B6B' }}>{ending === 'clip' ? '연결된 블로그 글에 정리한 것' : ending === 'post' ? '게시글에 적어 둔 것' : 'DM으로 받는 PDF'}</div>
          <div style={{ marginTop: 6, fontFamily: KO, fontSize: 40, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.25, color: INK, whiteSpace: 'nowrap' }}>
            {NOTE.map((l) => (
              <div key={l}>{l}</div>
            ))}
          </div>
        </div>
        <Img src={staticFile('img/pdf1.png')} style={{ width: 104, height: 185, borderRadius: 6, boxShadow: '0 4px 14px rgba(0,0,0,0.35)' }} />
      </div>
      {ending === 'clip' && arrow > 0 && (
        <div style={{ position: 'absolute', left: LEFT, top: 844 + (1 - arrow) * 14, opacity: arrow, padding: '12px 24px', borderRadius: 999, backgroundColor: 'rgba(10,10,10,0.82)', border: `2px solid ${BUTTER}`, fontFamily: KO, fontSize: 32, fontWeight: 800, letterSpacing: '-0.03em', color: BUTTER, whiteSpace: 'nowrap', boxShadow: '0 8px 24px rgba(0,0,0,0.45)', display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 4v14m0 0l-6-6m6 6l6-6" stroke={BUTTER} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>아래 블로그 버튼에서 바로 복사</span>
        </div>
      )}
    </AbsoluteFill>
  );
};

/** SYNK SHIFT 네이버 클립 전용 고정 엔딩(2.2초) — Ending.tsx 원천을 건드리지 않고 같은 A 틀로 닫는다. */
const ClipEnd: React.FC<{ voice?: boolean }> = ({ voice = true }) => {
  const frame = useCurrentFrame();
  const enter = interpolate(frame, [0, 6], [0, 1], clamp);
  const rise = (from: number) => {
    const p = interpolate(frame, [from, from + 9], [0, 1], { ...clamp, easing: OUT });
    return { opacity: p, transform: `translateY(${(1 - p) * 20}px)` };
  };
  return (
    <AbsoluteFill style={{ backgroundColor: INK, opacity: enter }}>
      <Tag clip />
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

/** 고른 몽글이 판(영상칸/받음에서 띠로 보고 고른 것을 remotion/public/vid/<이름>.mp4로 넣었다)과 쓰기 시작하는 초. */
export const PICK = { stuck: { vid: 'o1.mp4', from: 0.8 }, react: { vid: 'm1.mp4', from: 0.5 }, cta: { vid: 'e1.mp4', from: 0.2 } };

export const Film: React.FC<{ bgm?: boolean; voice?: boolean; ending?: Ending_ }> = ({ bgm = true, voice = true, ending = 'dm' }) => {
  const t = useCurrentFrame() / FPS;
  const isClip = ending === 'clip';
  const len = isClip ? LEN_CLIP : ending === 'post' ? LEN_POST : LEN;
  const end = len - ENDING_SECONDS;
  const vo = VO.map((v) =>
    v.id === 'P2' && isClip
      ? { ...v, id: 'P2CLIP', at: P2G_AT }
      : v.id === 'P2' && ending === 'post'
        ? { ...v, id: 'P2G', at: P2G_AT }
        : v,
  );
  const sfx = [...SFX, ...SFX_END[ending]];
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {inWin(t, 0, T.stuck) && <Hook t={t} clip={isClip} />}
      <Sequence from={F(T.stuck)} durationInFrames={F(T.send) - F(T.stuck)} name="막힘 · 몽글이">
        <Stuck {...PICK.stuck} clip={isClip} />
      </Sequence>
      {inWin(t, T.send, T.result) && <Send t={t} clip={isClip} />}
      {inWin(t, T.result, T.twist) && <Result t={t} />}
      {inWin(t, T.twist, T.react) && <Twist t={t} />}
      <Sequence from={F(T.react)} durationInFrames={F(T.follow) - F(T.react)} name="반응 · 몽글이">
        <React_ {...PICK.react} clip={isClip} />
      </Sequence>
      {inWin(t, T.follow, T.again) && <Follow t={t} />}
      {inWin(t, T.again, T.cta) && <Again t={t} />}
      <Sequence from={F(T.cta)} durationInFrames={F(end) - F(T.cta)} name="자료 안내 · 몽글이">
        <Cta ending={ending} {...PICK.cta} />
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

/** 핵심 장면만(장면 심사용 · 제목 없이) — 몽글이가 결제 카드 화면 앞에서 털썩(o1 끝 1.5초) → 올린 PDF 셋이 모여 받은 파일 하나(「페이지 1 / 4」)로, 쪽 목록 1 → 4. */
export const SCENE_PRE = 1.5;
export const SCENE_LEN = SCENE_PRE + T.stuck + 1.0;
export const Scene: React.FC = () => {
  const t = useCurrentFrame() / FPS - SCENE_PRE;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {t < 0 ? (<><AbsoluteFill style={{ transform: `scale(${1 + 2.2 * zoomIn(t, 0)})`, transformOrigin: `${TAB.x}px ${TAB.y}px` }}><Shot vid={PICK.stuck.vid} from={1.45} zoom={1.12} ox={420} oy={1250} /></AbsoluteFill><AbsoluteFill style={{ backgroundColor: INK, opacity: zoomIn(t, 0) }} /></>) : t < T.stuck ? <Hook t={t} bare /> : <PageList t={t} top={430} order={[0, 1, 2, 3]} at={T.stuck} gold={0} />}
      <Sequence from={F(SCENE_PRE + 0.3)} name="말 P1">
        <Audio src={staticFile('vo/P1.wav')} volume={MASTER} />
      </Sequence>
      {SFX.filter((x) => x.at < T.stuck).map((x, i) => (
        <Sequence key={i} from={F(SCENE_PRE + x.at)} name={`효과음 ${x.file}`}>
          <Audio src={staticFile(`sfx/${x.file}.wav`)} volume={MASTER * x.v} />
        </Sequence>
      ))}
      <Sequence from={0} durationInFrames={F(SCENE_PRE)} name="효과음 털썩">
        <Audio src={staticFile('sfx/thud.wav')} volume={MASTER * 0.4} />
      </Sequence>
    </AbsoluteFill>
  );
};
