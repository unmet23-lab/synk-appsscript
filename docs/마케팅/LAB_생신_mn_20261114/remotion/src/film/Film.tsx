// LAB 몽골 M50 「생일 · 생신」(11-14) — 원본 우리 편 M11 「미안 · 죄송합니다」 v9의 Film.tsx를 옮겼다(고정 카메라 · 칸마다 같은 몽글의 자세만 바뀜 · 반전 9.3 · 끝 12.5).
// 그림은 칸마다 기준 판(g1)을 참고로 구운 한 장(누끼 · 얹기 없음)을 판/_판짜기.py가 1080×1920 화면 판으로 미리 짠 것 — 카메라는 고정, 칸은 박자에 바로 바뀐다.
// 화면 글은 원본과 같은 몽글의 흰 말풍선(꼬리가 몽글을 가리킴)에 단계 알약 · 몽골 뜻 · 한글 · 키릴 읽기 · 꼬리 — 할머니 얼굴(왼쪽 위)을 비켜 아래 나무판 자리에 둔다.
// 판본 틀(11-10): 뜻 · 읽는 법 · 꼬리 · 단계 · 상황 줄 · 할머니 이름표와 끝 카드 · 끝 질문은 판본/<KEY>.json(판본.ts)에서 읽는다 — 그림 · 한국어 · 목소리 · 박자는 그대로.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { CAM, CELLS, END_AT, END_HOLD, FPS, SFX, TOTAL } from './data';
import { LocPack } from './판본';

const fr = (sec: number) => Math.round(sec * FPS);
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const MASTER = 0.8; // Remotion은 소리를 16비트로 더해 넘치면 자른다 — 모든 볼륨에 같은 값을 곱한다(현장 노트)
export const TOTAL_FRAMES = fr(TOTAL);
// 12-01: 끝 카드 · 끝 질문이 있는 판본은 끝 카드를 크림 얼굴 칸 뒤(END_AT 12.5초)로 늦춘 만큼 END_HOLD초 길다 — 마지막 그림이 그대로 머물고 배경음은 원곡에서 그만큼 더 자른 bgm.wav(앞 13.9초는 옛 파일과 같은 바이트)
const hasEnd = (L: LocPack) => Boolean((L.endCard && L.endCard.trim()) || (L.ask && L.ask.trim()));
export const filmSec = (L: LocPack) => TOTAL + (hasEnd(L) ? END_HOLD : 0);
export const filmFrames = (L: LocPack) => fr(filmSec(L));
export { FPS };

const INK = '#2B2522';
const CORAL = '#E8503D';
// 맞는 말 · 틀린 말 색(11-19 유호님 「맞았을때 표현이랑 틀렸을때 표현이랑 글씨 색이 똑같아서 … 헷갈리거든」) — 맞는 말은 초록 + ✓, 틀린 말은 빨강 + ✗. 색만으로 가르지 않는다(제작 절차 「맞는 말 · 틀린 말」)
const OK = '#0A9A66';
const NG = '#D92D20';
const MEAN = '#B23A26'; // 뜻 줄 — 흰 말풍선 위 진한 산호
const BUBBLE_TOP = 1000; // 말풍선 위 끝(px) — 상 앞판 위쪽(상 앞 모서리 약 970px 바로 아래)
const TAIL_TIP: [number, number] = [790, 915]; // 꼬리 끝 — 상 위 몽글 자리(서 있을 때 밑단 가운데 · 엎드려도 몸 아래)

// 12-18 원본 고칠 것: 판본 softEnd면 끝 두 박(케이크에 뛰어듦 g10 · 크림 범벅 g11)을 g9(볼에 크림 살짝 · 케이크는 그대로) 한 장으로 잇는다
const SOFT_SWAP: Record<string, string> = { 'g10.jpg': 'g9.jpg', 'g11.jpg': 'g9.jpg' };
const imgOf = (k: number, soft?: boolean) => (soft && SOFT_SWAP[CELLS[k].img]) || CELLS[k].img;
// 같은 그림이 이어지는 칸은 다가감을 처음 칸부터 이어 센다(그림이 같을 때 1.035 → 1로 튀지 않게)
const runStart = (k: number, soft?: boolean) => {
  let j = k;
  while (j > 0 && imgOf(j - 1, soft) === imgOf(k, soft) && !CELLS[j - 1].cam === !CELLS[k].cam) j--;
  return j;
};
const runEnd = (k: number, soft?: boolean) => {
  let j = k;
  while (j + 1 < CELLS.length && imgOf(j + 1, soft) === imgOf(k, soft) && !CELLS[j + 1].cam === !CELLS[k].cam) j++;
  return j + 1 < CELLS.length ? CELLS[j + 1].at : TOTAL;
};

const cellAt = (sec: number) => {
  let i = 0;
  CELLS.forEach((c, k) => {
    if (sec >= c.at) i = k;
  });
  return i;
};

// 판은 이미 1080×1920(판/_판짜기.py — 구운 판 1.18배 · 왼쪽 40px · 위 280px 자름, 모자란 아래는 나무 앞판을 거울로) — 카메라는 고정, 칸 안에서만 아주 천천히 다가간다
// 12-03: cam이 있는 칸(큰절 세 칸)은 판의 창 하나를 화면에 채우고, 칸 안의 다가감은 창 가운데(몽글)를 중심으로 한다
const Plate: React.FC<{ src: string; push: number; cam?: { x: number; y: number; z: number } }> = ({ src, push, cam }) => (
  <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: '#2a1d16' }}>
    <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, transformOrigin: '0 0', transform: cam ? `scale(${cam.z}) translate(${-cam.x}px, ${-cam.y}px)` : undefined }}>
      <Img
        src={staticFile(`img/${src}`)}
        style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, transformOrigin: cam ? `${cam.x + 540 / cam.z}px ${cam.y + 800 / cam.z}px` : '45% 32%', transform: `scale(${push})` }}
      />
    </div>
  </AbsoluteFill>
);

// 단계 알약 글 — 판본 level의 {n} 자리에 단계 수
const levelText = (L: LocPack, n: number | string) => L.level.split('{n}').join(String(n));

const Bubble: React.FC<{ i: number; L: LocPack }> = ({ i, L }) => {
  const frame = useCurrentFrame();
  const c = CELLS[i];
  // 판본 글(판본/<KEY>.json): 뜻 · 꼬리는 말풍선 차례 c.b로, 읽는 법은 배울 세 낱말(단계 1~3)만
  const read = typeof c.level === 'number' && c.level <= L.reads.length ? L.reads[c.level - 1] : undefined;
  const mean = L.means[c.b];
  const meanSize = L.meanSizes[c.b];
  const tag = L.tags[c.b] || undefined;
  const tip = c.tail ?? TAIL_TIP;
  // 칸이 바뀔 때 말풍선만 4프레임 살짝 튀어나온다(그림은 바로 바뀜)
  const p = c.cont ? 1 : interpolate(frame, [fr(c.at), fr(c.at) + 4], [0.9, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const enFont = L.font;
  // 귀퉁이 도장 — 배울 세 낱말(단계 1~3)은 ✓, 할머니께 반말(단계 0)은 ✗. 그 말풍선이 처음 뜬 0.35초 뒤에 찍힌다(잇는 칸에서 다시 튀지 않게 첫 칸 기준)
  const stamp: 'ok' | 'ng' | undefined = c.zero ? 'ng' : typeof c.level === 'number' && c.level <= 3 ? 'ok' : undefined;
  const firstAt = (CELLS.find((x) => x.b === c.b) ?? c).at;
  const sq = interpolate(frame, [fr(firstAt) + 10, fr(firstAt) + 15], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.8)) });
  // 목소리 박자대로 밝아지는 줄 — v5부터 줄 전체가 처음부터 흐리게 보이고, 말한 낱말만 진해진다(3.2초 동안 끝 낱말까지 읽히게)
  const koLine = c.words ? (
    <div style={{ fontFamily: KO, fontWeight: 800, fontSize: c.koSize, color: INK, lineHeight: 1.16 }}>
      {c.words.map(([w, t, hot], k) => {
        if (w === '\n') return <br key={k} />;
        const at = fr(c.voAt + t);
        const q = interpolate(frame, [at, at + 3], [0, 1], clamp);
        return (
          <span key={k} style={{ display: 'inline-block', opacity: 0.55 + 0.45 * q, // v6: 아직 말 안 한 낱말을 0.32 → 0.55로(이해 시험 v6 「흐린 글씨 연출의 의도를 모름」)
            transform: `scale(${1 + 0.06 * q * (1 - q) * 4})`, color: hot && q > 0.5 ? OK : INK, marginRight: 18 }}>
            {w}
          </span>
        );
      })}
    </div>
  ) : (
    <div style={{ fontFamily: KO, fontWeight: 800, fontSize: c.koSize, color: c.zero ? NG : typeof c.level === 'number' && c.level <= 3 ? OK : INK, lineHeight: 1.16, whiteSpace: 'pre-line' }}>
      {c.hot && c.ko.includes(c.hot)
        ? c.ko.split(c.hot).map((part, k, all) => (
            <React.Fragment key={k}>
              {part}
              {k < all.length - 1 ? <span style={{ background: 'linear-gradient(transparent 60%, #FFE27A 60%)', padding: '0 6px' }}>{c.hot}</span> : null}
            </React.Fragment>
          ))
        : c.ko}
    </div>
  );
  return (
    <>
      {/* 할머니 얼굴(왼쪽 위)을 비켜 아래 나무판 자리 — 꼬리 자리(760~816px)가 늘 말풍선 안에 들게 가장 좁아도 560px */}
      <div style={{ position: 'absolute', top: BUBBLE_TOP, left: 140, width: 800, display: 'flex', justifyContent: 'center' }}>
        <div
          style={{
            display: 'inline-block',
            position: 'relative',
            minWidth: 560,
            maxWidth: 760,
            textAlign: 'center',
            background: '#FFFDF7',
            border: `6px solid ${INK}`,
            borderRadius: 48,
            padding: '14px 40px 16px',
            boxShadow: '0 10px 28px rgba(0,0,0,0.28)',
            transform: `scale(${p})`,
            transformOrigin: '60% 0%',
          }}
        >
          {stamp ? (
            <div style={{ position: 'absolute', left: -46, top: -42, width: 100, height: 100, borderRadius: 999, background: stamp === 'ng' ? NG : OK, border: '7px solid #FFFDF7', boxShadow: '0 6px 14px rgba(0,0,0,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: sq, transform: `scale(${0.6 + 0.4 * sq}) rotate(${stamp === 'ng' ? 8 : -8}deg)` }}>
              <svg width={56} height={56} viewBox="0 0 58 58">
                {stamp === 'ng' ? <path d="M12 12 L46 46 M46 12 L12 46" stroke="#fff" strokeWidth={10} strokeLinecap="round" fill="none" /> : <path d="M9 31 L23 45 L49 14" stroke="#fff" strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" fill="none" />}
              </svg>
            </div>
          ) : null}
          {c.zero ? (
            <div style={{ marginBottom: 4 }}>
              <span style={{ display: 'inline-block', background: NG, color: '#fff', fontFamily: enFont, fontWeight: 800, fontSize: 44, lineHeight: 1, padding: '10px 24px 12px', borderRadius: 999 }}>
                {levelText(L, 0)}
                <svg width={30} height={30} viewBox="0 0 30 30" style={{ marginLeft: 12, verticalAlign: -3 }}>
                  <path d="M4 4 L26 26 M26 4 L4 26" stroke="#fff" strokeWidth={6} strokeLinecap="round" fill="none" />
                </svg>
              </span>
              {/* 12-14: 판본 zeroWhy가 있으면 알약 바로 아래에 왜 틀렸는지 한 줄(빨강 글 · 크림 띠) — 없으면 옛 화면 그대로 */}
              {L.zeroWhy && L.zeroWhy.trim() ? (
                <div style={{ marginTop: 8 }}>
                  <span style={{ display: 'inline-block', background: '#FFF4D6', border: `4px solid ${NG}`, borderRadius: 999, color: NG, fontFamily: enFont, fontWeight: 800, fontSize: 40, lineHeight: 1, padding: '6px 20px 8px', whiteSpace: 'nowrap' }}>
                    {L.zeroWhy}
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}
          {c.level ? (
            <div style={{ marginBottom: 4, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: '6px 14px' }}>
              <span style={{ display: 'inline-block', background: OK, color: '#fff', fontFamily: enFont, fontWeight: 800, fontSize: 44, lineHeight: 1, padding: '10px 24px 12px', borderRadius: 999 }}>
                {/* 12-01: 큰절 「MAX」는 판본 levelMax가 있으면 그 나라 낱말로(원본 고칠 것 — 비라틴 판본에 로마자가 섞임) */}
                {levelText(L, c.level === 'MAX' && L.levelMax && L.levelMax.trim() ? L.levelMax : c.level)}
              </span>
              {/* 12-12: 바뀌기 전 낱말(취소선 · 회색)과 바뀐 낱말(초록)을 한 화면에 나란히 — 판본 글이 아니라 한국어 그대로라 모든 판본에 같다 */}
              {c.swap ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, background: '#FFF4D6', border: `4px solid ${INK}`, borderRadius: 999, padding: '4px 20px 6px', fontFamily: KO, fontWeight: 800, fontSize: 44, lineHeight: 1 }}>
                  <span style={{ position: 'relative', color: '#8A7B70' }}>
                    {c.swap[0]}
                    <span style={{ position: 'absolute', left: -4, right: -4, top: '52%', height: 6, marginTop: -3, borderRadius: 3, background: INK }} />
                  </span>
                  <svg width={40} height={28} viewBox="0 0 40 28" style={{ display: 'block' }}>
                    <path d="M3 14 H31 M22 5 L33 14 L22 23" stroke={INK} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                  </svg>
                  <span style={{ color: OK }}>{c.swap[1]}</span>
                </span>
              ) : null}
            </div>
          ) : null}
          <div style={{ fontFamily: enFont, fontWeight: 800, fontSize: meanSize, color: MEAN, lineHeight: Math.max(1.16, L.lineH), marginBottom: 8, whiteSpace: 'pre-line' }}>
            {mean}
          </div>
          {koLine}
          {/* v5: 읽기 44 → 50px · 꼬리 40 → 44px(이해 시험 v4 셋이 「작은 줄을 못 읽음」) */}
          {/* 두 채널 판(11-14): 로마자 「saeng-sin chu-ka-deu-ryeo-yo」(28자)는 50px로 말풍선 안 폭(680px)을 넘어 「yo」만 줄이 넘어갔다 — 긴 읽기만 44px 한 줄 */}
          {read ? <div style={{ fontFamily: EN, fontWeight: 800, fontSize: read.length > 22 ? 44 : 50, whiteSpace: 'nowrap', color: '#4F3F33', lineHeight: 1.15, marginTop: 2 }}>{read}</div> : null}
          {tag ? <div style={{ marginTop: 8, fontFamily: enFont, fontWeight: 800, fontSize: 44, color: '#4F3F33', lineHeight: Math.max(1.15, L.lineH) }}>→ {tag}</div> : null}
        </div>
      </div>
      {/* 꼬리 — 말풍선 위 끝에서 상 위 몽글로(큰절 세 칸은 가까이 잡은 몽글의 몸 아래로 — 12-03) */}
      <svg width={1080} height={1920} style={{ position: 'absolute', left: 0, top: 0, opacity: p }}>
        <path
          d={`M ${tip[0] - 30} ${BUBBLE_TOP + 8} L ${tip[0] + 26} ${BUBBLE_TOP + 8} L ${tip[0]} ${tip[1]} Z`}
          fill="#FFFDF7"
          stroke={INK}
          strokeWidth={6}
          strokeLinejoin="round"
        />
        <rect x={tip[0] - 27} y={BUBBLE_TOP + 5} width={50} height={9} fill="#FFFDF7" />
      </svg>
    </>
  );
};

// softEnd 판본은 뛰어듦 「철퍽」(squish)을 빼고 크림을 살짝 찍는 「톡」으로 — 꿀꺽은 그대로(크림 맛보기)
const sfxOf = (soft?: boolean): [number, string, number][] => (soft ? SFX.map(([t, f, v]) => (f === 'squish.wav' ? [t, 'tok.wav', 0.2] : [t, f, v])) : SFX);
const Sound: React.FC<{ end: number; soft?: boolean }> = ({ end, soft }) => (
  <>
    <Audio src={staticFile('bgm.wav')} volume={(i) => 0.19 * MASTER * interpolate(i, [fr(end) - 20, fr(end)], [1, 0], clamp)} endAt={fr(end)} />
    {CELLS.filter((c) => c.vo).map((c) => (
      <Sequence key={c.vo} from={fr(c.voAt)} layout="none">
        <Audio src={staticFile(`vo/${c.vo}.wav`)} volume={MASTER} startFrom={c.voFrom ? fr(c.voFrom) : undefined} endAt={c.voTo ? fr(c.voTo) : undefined} />
      </Sequence>
    ))}
    {sfxOf(soft).map(([t, f, v]) => (
      <Sequence key={`${t}-${f}`} from={fr(t)} layout="none">
        <Audio src={staticFile(`sfx/${f}`)} volume={v * MASTER} endAt={f === 'wind.wav' ? fr(0.9) : undefined} />
      </Sequence>
    ))}
  </>
);

// 끝 카드 · 끝 질문(판본 endCard · ask, 선택) — 마지막 칸 말 뒤(END_AT) 할머니 얼굴 오른쪽, 0~4.4초 상황 줄과 같은 자리 · 같은 꼴.
// 둘 다 비우면 그리지 않는다(몽골판 그대로). 오른쪽 끝 900px — 오른쪽 단추 자리(920px) 안.
const EndCard: React.FC<{ L: LocPack }> = ({ L }) => {
  const frame = useCurrentFrame();
  if (frame < fr(END_AT) || (!L.endCard && !L.ask)) return null;
  const p = interpolate(frame, [fr(END_AT), fr(END_AT) + 5], [0.86, 1], { ...clamp, easing: Easing.out(Easing.back(2)) });
  return (
    <div style={{ position: 'absolute', left: 360, top: 290, maxWidth: 540, textAlign: 'left', transform: `scale(${p})`, transformOrigin: '0% 0%' }}>
      <span style={{ display: 'inline-block', background: '#FFFDF7', color: INK, border: `4px solid ${INK}`, boxShadow: '0 6px 16px rgba(0,0,0,0.3)', fontFamily: L.font, fontWeight: 800, lineHeight: Math.max(1.2, L.lineH), padding: '10px 22px 12px', borderRadius: 22, whiteSpace: 'pre-line' }}>
        {L.endCard ? <span style={{ display: 'block', fontSize: L.endSize, color: OK }}>{L.endCard}</span> : null}
        {L.ask ? <span style={{ display: 'block', fontSize: L.askSize, color: '#4F3F33', marginTop: L.endCard ? 6 : 0 }}>{L.ask}</span> : null}
      </span>
    </div>
  );
};

// L = 판본 글(판본/<KEY>.json) — Root가 판본마다 컴포지션 saengsin-<KEY>로 넘긴다
// bare = 장면 심사용(제목 · 이름표 · 말풍선 · 끝 카드 없이 그림과 소리만 — 제작 절차 「한 장면 먼저」 ①)
export const Film: React.FC<{ L: LocPack; bare?: boolean }> = ({ L, bare }) => {
  const frame = useCurrentFrame();
  const i = cellAt(frame / FPS);
  return (
    <AbsoluteFill style={{ backgroundColor: '#2a1d16' }}>
      {/* 칸 안의 아주 느린 다가감 + 핵심 장면 카메라(CAM — 「근데…」부터 끝까지 다가가고, 「후우~!」에 바람으로 살짝 흔들림) */}
      <AbsoluteFill
        style={{
          transformOrigin: '45% 30%',
          transform: `translateX(${frame >= fr(CAM.shakeFrom) && frame < fr(CAM.shakeTo) ? Math.sin(frame * 2.1) * 5 : 0}px) scale(${1 + CAM.zoom * interpolate(frame, [fr(CAM.from), fr(CAM.to)], [0, 1], { ...clamp, easing: Easing.inOut(Easing.quad) })})`,
        }}
      >
        {L.softEnd ? (
          <Plate src={imgOf(i, true)} cam={CELLS[i].cam} push={interpolate(frame, [fr(CELLS[runStart(i, true)].at), fr(runEnd(i, true))], [1, 1.06], clamp)} />
        ) : (
          <Plate src={CELLS[i].img} cam={CELLS[i].cam} push={interpolate(frame, [fr(CELLS[i].at), fr(i + 1 < CELLS.length ? CELLS[i + 1].at : TOTAL)], [1, 1.035], clamp)} />
        )}
      </AbsoluteFill>
      {/* 할머니 옆 상황 한 줄 — 무슨 날인지(0~4.4초) · 판본의 첫 2초 카드 */}
      {!bare && frame < fr(CELLS[3].at) ? (
        <div style={{ position: 'absolute', left: 340, top: 290, maxWidth: 600, textAlign: 'left' }}>
          <span style={{ display: 'inline-block', whiteSpace: 'nowrap', background: '#FFFDF7', color: INK, border: `4px solid ${INK}`, boxShadow: '0 6px 16px rgba(0,0,0,0.3)', fontFamily: L.font, fontWeight: 800, fontSize: L.sceneSize, lineHeight: Math.max(1.2, L.lineH), padding: '10px 22px 12px', borderRadius: 22 }}>{L.scene}</span>
        </div>
      ) : null}
      {/* 할머니 이름표(0~2.3초) — 할머니 가디건 위, 「👆」가 얼굴을 가리킨다 */}
      {/* v8: 할머니 이름표는 그리지 않는다 — 카본 맹검 「이름표가 할머니 팔 · 국그릇을 덮고 템플릿 티」, 상황 줄과 그림만으로 할머니가 읽힌다(판본 boss 칸은 틀 호환으로 남김) */}
      {false && !bare && frame < fr(CELLS[2].at) ? (
        <div style={{ position: 'absolute', left: 50, top: 730, opacity: interpolate(frame, [0, 4], [0, 1], clamp) }}>
          <span style={{ display: 'inline-block', background: '#FFFDF7', color: INK, border: `5px solid ${INK}`, fontFamily: L.font, fontWeight: 800, fontSize: 52, lineHeight: 1, padding: '10px 24px 12px', borderRadius: 999, boxShadow: '0 6px 16px rgba(0,0,0,0.3)' }}>👆 {L.boss}</span>
        </div>
      ) : null}
      {bare ? null : <Bubble i={i} L={L} />}
      {bare ? null : <EndCard L={L} />}
      <Sound end={bare ? TOTAL : filmSec(L)} soft={L.softEnd} />
    </AbsoluteFill>
  );
};
