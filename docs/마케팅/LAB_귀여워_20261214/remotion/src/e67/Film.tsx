// LAB 영어 E67 「ㄱㅇㅇ = 귀여워」 — 몽글 칸(Flow 샷 s1~s5)과 화면 가득 메신저 칸(Remotion)을 번갈아 깐다.
// 글은 모두 가로 65~920 · 위 269 · 아래 1428 안. 이모지 없음, 「=」 대신 means(교훈 L11).
// 몽글 칸은 data.ts SHOTS의 vid가 있으면 4K 영상, 없으면 시작 그림(still)으로 자리를 잡는다 — 다음 회차가 고른 판을 넣고 vid를 채운다.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { EN, KO } from '../lib/fonts';
import { BG, Bubble, ChatTop, INK, ME, MessengerScene, T as T56 } from './Messenger';

export const FPS = 30;
export const fr = (s: number) => Math.round(s * FPS);
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

// 칸 — at · len(초). kind 'shot'은 몽글 샷, 'chat'은 메신저
export type Shot = { at: number; len: number; still: string; vid?: string; from?: number; zoom: number; ox: number; oy: number };
export const SHOTS: Record<string, Shot> = {
  s1: { at: 0, len: 2.0, still: 's1.jpg', vid: 's1.mp4', from: 0.3, zoom: 1.0, ox: 50, oy: 60 },
  s2: { at: 4.2, len: 2.0, still: 's2.jpg', vid: 's2.mp4', from: 0.3, zoom: 1.0, ox: 50, oy: 45 },
  s3: { at: 6.2, len: 2.2, still: 's3.jpg', vid: 's3.mp4', from: 0.3, zoom: 1.0, ox: 50, oy: 55 },
  s4: { at: 15.0, len: 2.4, still: 's4.jpg', vid: 's4.mp4', from: 0.3, zoom: 1.0, ox: 50, oy: 60 },
  s5: { at: 20.1, len: 2.9, still: 's5.jpg', vid: 's5.mp4', from: 0.3, zoom: 1.0, ox: 55, oy: 60 },
};
export const CHAT1 = { at: 2.0, len: 2.2 }; // 2칸 셀카 → ㄱㅇㅇ
export const CHAT56 = { at: 8.4, len: T56.end }; // 5 · 6칸(한 장면 — Messenger.tsx)
export const CHAT4 = { at: 17.4, len: 2.7 }; // 12-14 15시: ㄱㅅ 뜻 줄이 0.5초뿐이라 2.2 → 2.7, 뜻 줄을 ㄱㅅ와 함께 1.25초에 // 8칸 감사 → ㄱㅅ
export const FILM = SHOTS.s5.at + SHOTS.s5.len; // 23.0초

const ShotLayer: React.FC<{ s: Shot }> = ({ s }) => {
  const frame = useCurrentFrame();
  const z = s.zoom * interpolate(frame, [0, fr(s.len)], [1, 1.1], { ...clamp, easing: Easing.inOut(Easing.quad) });
  return (
    <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: `${s.ox}% ${s.oy}%`, background: '#000' }}>
      {s.vid ? (
        <OffthreadVideo src={staticFile(`vid/${s.vid}`)} muted startFrom={s.from ? fr(s.from) : 0} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        <Img src={staticFile(`still/${s.still}`)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      )}
    </AbsoluteFill>
  );
};

// 메신저 칸이 멈춰 보이지 않게(12-14 15시: 거의 멈춘 시간 22%) — 칸 내내 천천히 다가간다
const Drift: React.FC<{ len: number; children: React.ReactNode }> = ({ len, children }) => {
  const frame = useCurrentFrame();
  const z = interpolate(frame, [0, fr(len)], [1, 1.06], clamp);
  return <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: '50% 45%' }}>{children}</AbsoluteFill>;
};

const 뜸 = (frame: number, at: number, fps: number) => spring({ frame: frame - fr(at), fps, config: { damping: 14, stiffness: 170 } });

// 1칸 머리 글 — 메신저 알림 띠 꼴(E66 네온 간판 · E65 TV 띠와 다르게)
const Head: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = 뜸(frame, 0.1, fps);
  const p2 = 뜸(frame, 0.7, fps);
  return (
    <div style={{ position: 'absolute', left: 80, width: 820, top: 300, transform: `translateY(${(1 - p) * -60}px)`, opacity: Math.min(1, p * 1.5) }}>
      <div style={{ background: 'rgba(255,255,255,0.95)', borderRadius: 34, padding: '22px 30px 24px', boxShadow: '0 10px 28px rgba(0,0,0,0.3)', display: 'flex', gap: 22, alignItems: 'center' }}>
        <Img src={staticFile('still/kkamong.jpg')} style={{ width: 96, height: 96, borderRadius: 999, objectFit: 'cover' }} />
        <div>
          <div style={{ fontFamily: EN, fontWeight: 700, fontSize: 40, color: '#6B5A4E' }}>Sent my Korean friend a selfie.</div>
          <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 54, color: INK, opacity: Math.min(1, p2 * 1.5), lineHeight: 1.15 }}>She replied… 3 letters?!</div>
        </div>
      </div>
    </div>
  );
};

// 2칸 — 셀카 아래 친구 답 「ㄱㅇㅇ」
const Chat1: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <ChatTop />
    <Bubble at={0.5} y={790} size={120}>ㄱㅇㅇ</Bubble>
  </AbsoluteFill>
);

// 3칸 작은 글 / 4칸 옆으로 누운 ㄱㅇㅇ가 얼굴로
const SmallLine: React.FC<{ text: string; top: number }> = ({ text, top }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = 뜸(frame, 0.3, fps);
  return (
    <div style={{ position: 'absolute', left: 65, width: 855, top, textAlign: 'center', opacity: Math.min(1, p * 1.5), transform: `scale(${0.9 + 0.1 * p})` }}>
      <span style={{ display: 'inline-block', background: 'rgba(43,34,48,0.82)', color: '#fff', fontFamily: EN, fontWeight: 800, fontSize: 60, borderRadius: 28, padding: '12px 30px 16px' }}>{text}</span>
    </div>
  );
};

const FaceLetters: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = 뜸(frame, 0.15, fps);
  // 한 줄 ㄱㅇㅇ(0.5초까지) → ㅇㅇ는 위로 올라가 두 눈, ㄱ은 아래 가운데로 내려가 코(1.4초) — 몽글이 몸을 기울이는 박자와 함께
  const t = interpolate(frame, [fr(0.5), fr(1.4)], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const q = 뜸(frame, 0.9, fps);
  const parts: { ch: string; from: [number, number]; to: [number, number] }[] = [
    { ch: 'ㄱ', from: [-190, 0], to: [0, 120] },
    { ch: 'ㅇ', from: [0, 0], to: [-120, -70] },
    { ch: 'ㅇ', from: [190, 0], to: [120, -70] },
  ];
  return (
    <>
      <div style={{ position: 'absolute', left: 540, top: 560, transform: `scale(${p})` }}>
        {/* 얼굴 테두리 — 다 모였을 때만 흐리게 */}
        <div style={{ position: 'absolute', left: -230, top: -230, width: 460, height: 460, borderRadius: 999, border: '8px dashed rgba(255,255,255,0.85)', opacity: t }} />
        {parts.map((x, i) => (
          <div key={i} style={{ position: 'absolute', left: x.from[0] + (x.to[0] - x.from[0]) * t - 90, top: x.from[1] + (x.to[1] - x.from[1]) * t - 100, width: 180, height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: KO, fontWeight: 900, fontSize: 180, color: '#fff', textShadow: '0 6px 18px rgba(0,0,0,0.45)' }}>
            {x.ch}
          </div>
        ))}
      </div>
      {frame >= fr(0.9) ? (
        <div style={{ position: 'absolute', left: 65, width: 855, top: 840, textAlign: 'center', opacity: Math.min(1, q * 1.5) }}>
          <span style={{ display: 'inline-block', background: 'rgba(255,255,255,0.94)', color: INK, fontFamily: EN, fontWeight: 800, fontSize: 58, borderRadius: 28, padding: '12px 30px 16px' }}>A secret face…?</span>
        </div>
      ) : null}
    </>
  );
};

// 7칸 배우는 말 — 몽글 말풍선 「귀여워…?!」(표정 먼저 0.3초)
const SayCute: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = 뜸(frame, 0.3, fps);
  if (frame < fr(0.3)) return null;
  return (
    <div style={{ position: 'absolute', left: 140, width: 800, top: 330, display: 'flex', justifyContent: 'center', transform: `scale(${0.85 + 0.15 * p})`, opacity: Math.min(1, p * 1.5) }}>
      <div style={{ position: 'relative', background: '#FFFDF7', border: `6px solid ${INK}`, borderRadius: 48, padding: '18px 48px 22px', textAlign: 'center' }}>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 104, color: ME, lineHeight: 1.05 }}>귀여워…?!</div>
        <div style={{ fontFamily: EN, fontWeight: 700, fontSize: 50, color: '#1D5FBF', marginTop: 6 }}>gwi-yeo-wo · “so cute?!”</div>
        <div style={{ position: 'absolute', left: '50%', bottom: -34, width: 0, height: 0, borderLeft: '22px solid transparent', borderRight: '22px solid transparent', borderTop: `34px solid ${INK}`, transform: 'translateX(-50%)' }} />
      </div>
    </div>
  );
};

// 8칸 — 입력창에 「감사」, 모음이 빠져 「ㄱㅅ」만 남아 보냄
const Chat4: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const out = fr(0.75);
  const sent = fr(1.25);
  const drop = interpolate(frame, [out, out + 8], [0, 1], { ...clamp, easing: Easing.in(Easing.quad) });
  const typed = frame < out ? '감사' : 'ㄱㅅ';
  const sp = 뜸(frame, 1.25, fps);
  const mp = 뜸(frame, 1.25, fps);
  return (
    <AbsoluteFill style={{ background: BG }}>
      <ChatTop />
      <Bubble at={-1} y={790} size={96}>귀여워!!</Bubble>
      {/* 입력창 */}
      {frame < sent ? (
        <div style={{ position: 'absolute', left: 90, width: 800, top: 1180, height: 150, background: '#fff', borderRadius: 75, border: '4px solid #EADFCF', display: 'flex', alignItems: 'center', paddingLeft: 50 }}>
          <span style={{ fontFamily: KO, fontWeight: 800, fontSize: 96, color: INK }}>{typed}</span>
          {frame >= out ? (
            <>
              <span style={{ position: 'absolute', left: 120, top: 10 + drop * 260, fontFamily: KO, fontWeight: 900, fontSize: 80, color: '#FFB020', opacity: 1 - drop }}>ㅏ</span>
              <span style={{ position: 'absolute', left: 215, top: 10 + drop * 300, fontFamily: KO, fontWeight: 900, fontSize: 80, color: '#FFB020', opacity: 1 - drop }}>ㅏ</span>
            </>
          ) : null}
        </div>
      ) : (
        <div style={{ position: 'absolute', right: 180, top: 960, transform: `scale(${0.6 + 0.4 * sp})`, transformOrigin: '100% 100%' }}>
          <div style={{ background: ME, color: '#fff', fontFamily: KO, fontWeight: 900, fontSize: 130, lineHeight: 1, padding: '22px 44px 26px', borderRadius: 44 }}>ㄱㅅ</div>
        </div>
      )}
      {frame >= fr(1.25) ? (
        <div style={{ position: 'absolute', right: 180, top: 1150, opacity: Math.min(1, mp * 1.5), fontFamily: EN, fontWeight: 800, fontSize: 52, color: INK }}>
          <span style={{ fontFamily: KO }}>ㄱㅅ</span> means <span style={{ fontFamily: KO, color: ME }}>감사</span> · thanks
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

// 9칸 끝 새 사건 — 친구가 자음만 한 줄 가득 쏟아낸다
const BURST = ['ㅇㅋ', 'ㅎㅎ', 'ㄱㄱ', 'ㄱㅇㅇ', 'ㅂㅂ'];
const Burst: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <>
      {BURST.map((b, i) => {
        const at = 0.1 + i * 0.16;
        if (frame < fr(at)) return null;
        const p = 뜸(frame, at, fps);
        const x = i < 3 ? 80 + i * 280 : 170 + (i - 3) * 380;
        const y = i < 3 ? 300 + (i % 2) * 30 : 500;
        return (
          <div key={b + i} style={{ position: 'absolute', left: x, top: y, transform: `scale(${0.5 + 0.5 * p}) rotate(${(i % 2 ? 4 : -4) * (1 - p)}deg)`, opacity: Math.min(1, p * 1.5) }}>
            <div style={{ background: '#fff', color: INK, fontFamily: KO, fontWeight: 900, fontSize: 92, lineHeight: 1, padding: '18px 30px 22px', borderRadius: 40, boxShadow: '0 6px 16px rgba(0,0,0,0.25)' }}>{b}</div>
          </div>
        );
      })}
    </>
  );
};

// 끝 1초 작은 다시 보기
const RECAP_AT = FILM - 1.3;
const Recap: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (frame < fr(RECAP_AT)) return null;
  const p = 뜸(frame, RECAP_AT, fps);
  return (
    <div style={{ position: 'absolute', left: 65, width: 855, top: 1220, textAlign: 'center', opacity: Math.min(1, p * 1.5) }}>
      <span style={{ display: 'inline-block', background: '#FFFDF7', border: `5px solid ${INK}`, borderRadius: 30, padding: '12px 30px 16px', fontFamily: EN, fontWeight: 800, fontSize: 56, color: INK }}>
        <span style={{ fontFamily: KO }}>ㄱㅇㅇ</span> means <span style={{ fontFamily: KO, color: ME }}>귀여워</span> · so cute
      </span>
    </div>
  );
};

// 소리 — 효과음 · 목소리
const SFX: [number, string, number][] = [
  [0.95, 'click.wav', 0.5], // 셀카 찰칵
  [2.5, 'dingdong.wav', 0.35],
  [4.3, 'tick.wav', 0.4],
  [6.7, 'whoosh.wav', 0.35],
  [17.4 + 1.25, 'pop.wav', 0.5],
  [17.4 + 0.75, 'click.wav', 0.35],
];
const BURST_SFX = BURST.map((_, i) => [SHOTS.s5.at + 0.1 + i * 0.16, 'tick.wav', 0.35] as [number, string, number]);

// 배경 음악(보유곡 밝은_052 0~23초) — 평소 0.15, 몽글 목소리 동안 0.09, 끝 0.5초에 닫는다
const 음악크기 = (frame: number) => {
  const t = frame / 30;
  const vo = SHOTS.s4.at + 0.3;
  const 말 = interpolate(t, [vo - 0.3, vo, vo + 0.9, vo + 1.2], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const 끝 = interpolate(t, [FILM - 0.5, FILM], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (0.15 - 0.06 * 말) * 끝;
};

export const Film: React.FC = () => (
  <AbsoluteFill style={{ background: '#000' }}>
    <Audio src={staticFile('bgm.wav')} volume={음악크기} endAt={fr(FILM)} />
    {Object.entries(SHOTS).map(([k, s]) => (
      <Sequence key={k} from={fr(s.at)} durationInFrames={fr(s.len)} layout="none">
        <ShotLayer s={s} />
      </Sequence>
    ))}
    <Sequence from={0} durationInFrames={fr(SHOTS.s1.len)} layout="none"><Head /></Sequence>
    <Sequence from={fr(CHAT1.at)} durationInFrames={fr(CHAT1.len)} layout="none"><Drift len={CHAT1.len}><Chat1 /></Drift></Sequence>
    <Sequence from={fr(SHOTS.s2.at)} durationInFrames={fr(SHOTS.s2.len)} layout="none"><SmallLine text="…what?" top={1180} /></Sequence>
    <Sequence from={fr(SHOTS.s3.at)} durationInFrames={fr(SHOTS.s3.len)} layout="none"><FaceLetters /></Sequence>
    <Sequence from={fr(CHAT56.at)} durationInFrames={fr(CHAT56.len)} layout="none"><Drift len={CHAT56.len}><MessengerScene /></Drift></Sequence>
    <Sequence from={fr(SHOTS.s4.at)} durationInFrames={fr(SHOTS.s4.len)} layout="none"><SayCute /></Sequence>
    <Sequence from={fr(SHOTS.s4.at + 0.3)} durationInFrames={fr(1.5)}><Audio src={staticFile('vo/m7.wav')} /></Sequence>
    <Sequence from={fr(CHAT4.at)} durationInFrames={fr(CHAT4.len)} layout="none"><Drift len={CHAT4.len}><Chat4 /></Drift></Sequence>
    <Sequence from={fr(SHOTS.s5.at)} durationInFrames={fr(SHOTS.s5.len)} layout="none"><Burst /></Sequence>
    <Recap />
    {[...SFX, ...BURST_SFX].map(([t, f, v], i) => (
      <Sequence key={i} from={fr(t)} durationInFrames={fr(1.2)}><Audio src={staticFile(`sfx/${f}`)} volume={v} /></Sequence>
    ))}
  </AbsoluteFill>
);

// 표지 — 셀카에 온 답 「ㄱㅇㅇ」(첫 2초와 같은 물음)
export const Cover: React.FC = () => (
  <AbsoluteFill>
    <Img src={staticFile('still/s1.jpg')} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
    <div style={{ position: 'absolute', left: 65, width: 855, top: 330, textAlign: 'center' }}>
      <div style={{ display: 'inline-block', background: '#fff', borderRadius: 48, padding: '26px 56px 34px', boxShadow: '0 10px 28px rgba(0,0,0,0.3)' }}>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 54, color: '#6B5A4E' }}>My Korean friend replied</div>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 210, color: INK, lineHeight: 1.05, letterSpacing: 12 }}>ㄱㅇㅇ</div>
        <div style={{ fontFamily: EN, fontWeight: 800, fontSize: 64, color: ME }}>…what does it mean?!</div>
      </div>
    </div>
  </AbsoluteFill>
);
