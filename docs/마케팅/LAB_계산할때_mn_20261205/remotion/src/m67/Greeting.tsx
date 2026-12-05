// M67(12-05)이 M100 Greeting.tsx를 그대로 가져왔다 — 몽골 인사 카드 시범(12-04 유호님 「한번 테스트를 열어둬보자」 — 인사카드/README 「몽골 2편 시범 테스트」 2편) — 훅 앞에 인사 장면 한 장을 두고,
// 그 뒤로 원본 Film이 한 프레임도 안 바뀐 채 밀려 시작한다. Film.tsx에 합치지 않고 여기서만 붙인다 — 나중에 다른 나라 판본으로 옮길 때 몽골 인사가 섞이지 않게.
// 그림 · 목소리는 tools/인사카드자동.js --키 MN이 public/greet/MN.jpg · MN.wav(+ pop.wav)로 넣는다. 화면 글꼴로 얹는 글은 없다(글자는 그림에 구웠다).
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { Film, FPS } from './Film';

const MASTER = 0.8; // Film.tsx와 같은 값
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const fr = (sec: number) => Math.round(sec * FPS);

// 인사 길이(초) — 인사카드자동.js가 낸 helloSec(목소리 길이 + 한 박). 바꾸면 Root의 길이도 같이 바뀐다
export const GREET_SEC = 1.35;
export const GREET_KEY = 'MN';

const GreetCard: React.FC<{ k: string; sec: number }> = ({ k, sec }) => {
  const t = useCurrentFrame() / FPS;
  // 나라 이름을 말하는 박(목소리 0.5초쯤)에 한 번 톡 다가간다. 축은 글자 윗변 · 안전 영역 가운데(화면 492, 300)
  const punch = interpolate(t, [0.46, 0.56, 0.95], [0, 1, 0], { ...clamp, easing: Easing.bezier(0.65, 0, 0.35, 1) });
  const z = interpolate(t, [0, sec], [1.0, 1.02], clamp) * (1 + 0.02 * punch);
  return (
    <AbsoluteFill style={{ backgroundColor: '#2a1d16' }}>
      <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: '492px 300px' }}>
        <Img src={staticFile(`greet/${k}.jpg`)} style={{ position: 'absolute', inset: 0, width: 1080, height: 1920, objectFit: 'cover' }} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const FilmGreet: React.FC = () => {
  const n = fr(GREET_SEC);
  return (
    <AbsoluteFill style={{ backgroundColor: '#2a1d16' }}>
      <Sequence durationInFrames={n}>
        <GreetCard k={GREET_KEY} sec={GREET_SEC} />
      </Sequence>
      <Audio src={staticFile('greet/pop.wav')} volume={0.16 * MASTER} />
      {/* 음악층 검사 「꺼짐」(인사 1.3초 동안 음악 없음) — 인사 동안 곡 앞부분을 조금 작게 틀고, 본편은 그 뒤부터 이어 튼다 */}
      <Audio src={staticFile('bgm.wav')} volume={0.12 * MASTER} endAt={n} />
      <Sequence from={fr(0.06)} layout="none">
        <Audio src={staticFile(`greet/${GREET_KEY}.wav`)} volume={MASTER} />
      </Sequence>
      <Sequence from={n}>
        <Film 음악앞={GREET_SEC} />
      </Sequence>
    </AbsoluteFill>
  );
};
