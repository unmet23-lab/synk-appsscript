// 「아빠 목소리 10초로 잠자리 동화 — 무료 웹 데모 OmniVoice, 다만 선풍기 소리까지 따라 한다」 본편 — 12-04 반응 회복 개편 축 ①(오디오 전후) 도구 편(장부 Y109, 12-11).
// 아빠 목소리는 모두 도구가 실제로 낸 소리다: aud/ref10은 같은 도구의 목소리 만들기(Voice Design)로 만든 AI 예시 녹음 10.24초, aud/story는 그 녹음으로 읽힌 동화 49.46초,
// aud/story_fan은 실제 천장 선풍기 방 녹음을 섞은 녹음으로 읽힌 동화다. rec/web은 공식 웹 데모에 글 · 녹음을 넣고 누르는 실제 녹화다.
// 몽글 칸은 GPT 시작 그림에서 구운 Omni 1.2 Flash 샷(vid/). 파형은 소리 파일에서 잰 값(src/peaks.json)으로 그린다.
// 화면 결: 원래 장면 위 그늘 + 큰 흰 SUIT 글자 · 짚는 곳 하나만 버터. 안전 영역 x 65~920 · y 269~1428. 끝 2.2초는 고정 엔딩(tools/편틀).
import React from 'react';
import { Audio } from '@remotion/media';
import { AbsoluteFill, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { Ending, ENDING_SECONDS } from '../lib/Ending';
import { KO } from '../lib/fonts';
import { clamp, IN_OUT, OUT } from '../lib/motion';
import { BGM, CTA_END, DAD, T, VO, WEB } from './timeline';
import PEAKS from '../peaks.json';

export type Ending_ = 'dm' | 'post';
export const FPS = 30;
export const F = (s: number) => Math.round(s * FPS);
const lenOf = (e: Ending_) => CTA_END[e] + ENDING_SECONDS;
export const TOTAL = F(lenOf('dm'));
export const TOTAL_POST = F(lenOf('post'));
export const SCENE_F = F(T.tool);

const INK = '#0A0A0A';
const WHITE = '#FFFFFF';
const BUTTER = '#F5C445';
const MASTER = 0.8;
const LEFT = 84;
const WEB_LEFT = 120;

// 몽글 샷(넣기로 고른 판) — 잠드는 판 둘, 깨는 판 하나
const SLEEP_A = 'vid/sleep_d.mp4'; // sleep_a는 눈을 감을 때 입이 생겨 버림, sleep_c는 4K 받기가 막혀(크레딧만 빠짐) 같은 지시문 새 판 sleep_d
const SLEEP_B = 'vid/sleep_b.mp4';
const WAKE = 'vid/wake_c.mp4'; // wake_a 입 · wake_b 흰자 · wake_d 몸 옆 돌기로 버림. wake_c도 1.9~2.5초 옷단 돌기가 보여 그 구간을 건너뛴다

const useT = () => useCurrentFrame() / FPS;
const appear = (t: number, a: number, len = 0.2) => interpolate(t, [a, a + len], [0, 1], { ...clamp, easing: OUT });

// ───────── 부품 ─────────

const TopShade: React.FC<{ h?: number; o?: number }> = ({ h = 620, o = 1 }) => (
  <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: h, opacity: o, background: `linear-gradient(180deg, rgba(10,10,10,0.82) 0, rgba(10,10,10,0.6) ${h * 0.55}px, rgba(10,10,10,0) ${h}px)` }} />
);
const BottomShade: React.FC<{ h?: number }> = ({ h = 640 }) => (
  <div style={{ position: 'absolute', left: 0, bottom: 0, width: 1080, height: h, background: `linear-gradient(0deg, rgba(10,10,10,0.85) 0, rgba(10,10,10,0.55) ${h * 0.5}px, rgba(10,10,10,0) ${h}px)` }} />
);
const SolidShade: React.FC<{ h?: number }> = ({ h = 720 }) => (
  <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: h, background: `linear-gradient(180deg, rgba(10,10,10,1) 0, rgba(10,10,10,1) ${h * 0.78}px, rgba(10,10,10,0) ${h}px)` }} />
);

const Title: React.FC<{ t: number; at: number; lines: string[]; top?: number; size?: number; gap?: number; out?: number; left?: number }> = ({ t, at, lines, top = 300, size = 104, gap = 0.12, out, left = LEFT }) => (
  <>
    {lines.map((s, i) => {
      const a = appear(t, at + i * gap, 0.14) * (out ? interpolate(t, [out - 0.08, out], [1, 0], clamp) : 1);
      if (a <= 0) return null;
      const pop = interpolate(t, [at + i * gap, at + i * gap + 0.1, at + i * gap + 0.22], [0.88, 1.04, 1], clamp);
      return (
        <div key={i} style={{ position: 'absolute', left, top: top + i * size * 1.18, fontFamily: KO, fontWeight: 900, fontSize: size, lineHeight: 1.1, color: WHITE, letterSpacing: -3, opacity: a, transform: `scale(${pop})`, transformOrigin: '0% 60%', textShadow: '0 4px 18px rgba(10,10,10,0.55)', whiteSpace: 'nowrap' }}>
          {s}
        </div>
      );
    })}
  </>
);

const Chip: React.FC<{ t: number; at: number; text: string; top: number; left?: number; size?: number; out?: number }> = ({ t, at, text, top, left = LEFT, size = 64, out }) => {
  const a = appear(t, at, 0.16) * (out ? interpolate(t, [out - 0.08, out], [1, 0], clamp) : 1);
  if (a <= 0) return null;
  const pop = interpolate(t, [at, at + 0.1, at + 0.22], [0.85, 1.05, 1], clamp);
  return (
    <div style={{ position: 'absolute', left, top, padding: `${size * 0.22}px ${size * 0.42}px`, background: BUTTER, color: INK, fontFamily: KO, fontWeight: 900, fontSize: size, lineHeight: 1.1, letterSpacing: -2, borderRadius: 18, opacity: a, transform: `scale(${pop})`, transformOrigin: '0% 50%', whiteSpace: 'nowrap', boxShadow: '0 6px 22px rgba(10,10,10,0.35)' }}>
      {text}
    </div>
  );
};

const Tag: React.FC<{ t: number; at: number; text: string; top: number; left?: number; out?: number; size?: number }> = ({ t, at, text, top, left = LEFT, out, size = 58 }) => {
  const a = appear(t, at, 0.12) * (out ? interpolate(t, [out - 0.06, out], [1, 0], clamp) : 1);
  if (a <= 0) return null;
  return (
    <div style={{ position: 'absolute', left, top, padding: '12px 28px', background: WHITE, color: INK, fontFamily: KO, fontWeight: 900, fontSize: size, borderRadius: 999, opacity: a, whiteSpace: 'nowrap', boxShadow: '0 4px 16px rgba(10,10,10,0.3)' }}>
      {text}
    </div>
  );
};

const Vid: React.FC<{ src: string; from?: number; rate?: number; style?: React.CSSProperties }> = ({ src, from = 0, rate = 1, style }) => (
  <OffthreadVideo src={staticFile(src)} startFrom={F(from)} playbackRate={rate} muted style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 1920, objectFit: 'cover', ...style }} />
);

/** 소리 파형 — 막대마다 잰 크기(0~1). played(0~1)까지는 color, 나머지는 흐리게. */
const Wave: React.FC<{ peaks: number[]; width: number; height: number; color?: string; played?: number; gap?: number }> = ({ peaks, width, height, color = WHITE, played = 1, gap = 0.35 }) => {
  const n = peaks.length;
  const w = width / n;
  return (
    <svg width={width} height={height} style={{ display: 'block' }}>
      {peaks.map((p, i) => {
        const h = Math.max(6, p * height);
        return <rect key={i} x={i * w + (w * gap) / 2} y={(height - h) / 2} width={Math.max(2, w * (1 - gap))} height={h} rx={Math.min(6, (w * (1 - gap)) / 2)} fill={color} opacity={i / n <= played ? 1 : 0.35} />;
      })}
    </svg>
  );
};

// ───────── 칸 ─────────

/** 1 결과 먼저(0~3.6초): 침대 속 몽글 위로 「아빠 녹음 10초」 짧은 파형 → 1.6초에 화면 가득 「동화 49초」 긴 파형으로 늘어나고 몽글이 잠든다. */
const STRETCH = 1.6;
const Hook: React.FC<{ title?: boolean }> = ({ title = true }) => {
  const t = useT();
  const k = interpolate(t, [STRETCH - 0.05, STRETCH + 0.45], [0, 1], { ...clamp, easing: IN_OUT });
  const shortW = Math.round((10.24 / 49.46) * 912);
  const w = shortW + (912 - shortW) * k;
  const playedRef = interpolate(t, [0.1, 1.55], [0, 1], clamp);
  const playedStory = interpolate(t, [STRETCH + 0.05, 3.6], [0, 1.95 / 49.46], clamp);
  const box = appear(t, 0, 0.12);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <Vid src={SLEEP_A} from={0} rate={0.8} />
      {title && <TopShade h={720} />}
      {title && <Title t={t} at={0.05} lines={['아빠 목소리 10초로', '동화 한 편']} top={290} size={100} />}
      <div style={{ position: 'absolute', left: 84, top: 570, width: w, height: 225, borderRadius: 28, background: 'rgba(10,10,10,0.62)', opacity: box, overflow: 'hidden', boxShadow: '0 8px 30px rgba(10,10,10,0.4)' }}>
        <div style={{ position: 'absolute', left: 0, top: 25, opacity: 1 - k }}>
          <Wave peaks={PEAKS.ref} width={shortW} height={175} played={playedRef} gap={0.3} />
        </div>
        {k > 0 && (
          <div style={{ position: 'absolute', left: 0, top: 25, opacity: k }}>
            <Wave peaks={PEAKS.story} width={912} height={175} color={BUTTER} played={playedStory + 0.002} gap={0.3} />
          </div>
        )}
      </div>
      <Tag t={t} at={0.05} text="아빠 녹음 10초" top={812} out={STRETCH} />
      <Chip t={t} at={STRETCH + 0.15} text="동화 49초" top={812} size={64} />
      <div style={{ position: 'absolute', left: 84, top: 1330, fontFamily: KO, fontWeight: 800, fontSize: 46, color: 'rgba(255,255,255,0.88)', textShadow: '0 2px 10px rgba(10,10,10,0.8)', opacity: box }}>아빠 목소리는 AI로 만든 예시예요</div>
    </AbsoluteFill>
  );
};

/** 2 한 문장(3.6~6.75초): 웹 데모 실제 첫 화면 + 이름. */
const Tool: React.FC = () => {
  const t = useT();
  const z = interpolate(t, [0, 3.2], [1.18, 1.26], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: WHITE }}>
      <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: '50% 62%' }}>
        <Vid src="rec/web.mp4" from={0} rate={0.5} style={{ top: 300 }} />
      </AbsoluteFill>
      <SolidShade h={720} />
      <Title t={t} at={0.05} lines={['설치 없이', '무료 웹 도구']} top={290} size={100} left={WEB_LEFT} />
      <Chip t={t} at={0.45} text="OmniVoice" top={1150} left={WEB_LEFT} size={80} />
      <Chip t={t} at={0.7} text="huggingface.co/spaces/k2-fsa/OmniVoice" top={1300} left={70} size={40} />
    </AbsoluteFill>
  );
};

/** 3 쓰는 법(6.75~9.6초): 실제 녹화 — 동화 글을 넣고, 녹음 10초를 넣고, 아래 단추로. */
const Use: React.FC = () => {
  const t = useT();
  return (
    <AbsoluteFill style={{ backgroundColor: '#14161C' }}>
      <div style={{ position: 'absolute', left: 70, top: 600, width: 940, height: 820, borderRadius: 36, overflow: 'hidden', background: WHITE, boxShadow: '0 18px 50px rgba(0,0,0,0.55)' }}>
        <div style={{ position: 'absolute', left: -290, top: -560, width: 1520, height: 2702, transform: 'scale(1)' }}>
          <OffthreadVideo src={staticFile('rec/web.mp4')} startFrom={F(WEB.type)} playbackRate={2.0} muted style={{ width: 1520, height: 2702 }} />
        </div>
      </div>
      <Title t={t} at={0.05} lines={['동화 글 넣고']} top={290} size={100} left={WEB_LEFT} />
      <Title t={t} at={(WEB.upload - WEB.type) / 2.0} lines={['녹음 10초 넣고']} top={410} size={100} left={WEB_LEFT} />
    </AbsoluteFill>
  );
};

/** 4 결과(9.6~11.7초): 누르면 → 실제 결과 「0:49」. */
const Result: React.FC = () => {
  const t = useT();
  const rate = 8;
  const doneAt = (WEB.done - WEB.gen) / rate;
  const z = interpolate(t, [doneAt, doneAt + 0.5], [1.0, 1.25], { ...clamp, easing: IN_OUT });
  return (
    <AbsoluteFill style={{ backgroundColor: WHITE }}>
      <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: '1010px 1330px' }}>
        <Vid src="rec/web.mp4" from={WEB.gen} rate={rate} style={{ top: 120 }} />
      </AbsoluteFill>
      <SolidShade h={680} />
      <Title t={t} at={0.05} lines={['누르면']} top={290} size={100} left={WEB_LEFT} />
      <Chip t={t} at={doneAt + 0.1} text="49초짜리 동화 완성" top={430} left={WEB_LEFT} size={74} />
    </AbsoluteFill>
  );
};

/** 5 들어 보기(11.7~14.4초): 아빠 목소리 동화가 흐르고 몽글이 잠들어 있다. */
const Listen: React.FC = () => {
  const t = useT();
  const played = interpolate(t, [0.05, 2.7], [41.15 / 49.46, 43.8 / 49.46], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <AbsoluteFill style={{ transform: `scale(${interpolate(t, [0, 2.7], [1.55, 1.68], clamp)})`, transformOrigin: '44% 60%' }}>
        <Vid src={SLEEP_B} from={1.3} />
      </AbsoluteFill>
      <TopShade h={700} />
      <Title t={t} at={0.05} lines={['진짜 아빠가', '읽어 주는 것처럼']} top={290} size={96} />
      <div style={{ position: 'absolute', left: 84, top: 640, width: 912, height: 170, borderRadius: 28, background: 'rgba(10,10,10,0.6)', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: 0, top: 20 }}>
          <Wave peaks={PEAKS.story} width={912} height={130} color={BUTTER} played={played} gap={0.3} />
        </div>
      </div>
    </AbsoluteFill>
  );
};

/** 6 다만(14.4~18.4초): 선풍기 방 녹음으로 만든 동화가 흐르자 몽글이 깬다. */
const Fan: React.FC = () => {
  const t = useT();
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {t < 1.85 ? (
        <Vid src={WAKE} from={0} />
      ) : (
        <AbsoluteFill style={{ transform: `scale(${interpolate(t, [1.85, 4], [1.28, 1.36], clamp)})`, transformOrigin: '46% 50%' }}>
          <Sequence from={F(1.85)}>
            <Vid src={WAKE} from={2.6} rate={0.65} />
          </Sequence>
        </AbsoluteFill>
      )}
      <TopShade h={700} />
      <Title t={t} at={0.05} lines={['다만 선풍기 방에서', '녹음했더니']} top={290} size={96} />
      <Chip t={t} at={0.6} text="동화 내내 위이잉" top={560} size={72} />
      {/* 12-11 15시: 16.5초부터 깬 몽글이 1.5초 넘게 멎어(검사 ⑳ 구간굳음) — 지금 흐르는 선풍기 방 동화의 파형이 박마다 차오르게 둔다 */}
      <div style={{ position: 'absolute', left: 84, top: 676, width: 912, height: 112, borderRadius: 24, background: 'rgba(10,10,10,0.55)', overflow: 'hidden', opacity: appear(t, 0.3, 0.2) }}>
        <div style={{ position: 'absolute', left: 0, top: 11 }}>
          <Wave peaks={PEAKS.fanSeg} width={912} height={90} color="#C9CED8" played={interpolate(t, [0.05, 3.5], [0, 1], clamp)} gap={0.25} />
        </div>
      </div>
      <Tag t={t} at={0.1} text="선풍기 방 녹음으로 만든 동화" top={1300} out={1.85} />
    </AbsoluteFill>
  );
};

/** 7 견주기(18.4~21.3초): 같은 줄, 조용한 방 녹음 / 선풍기 방 녹음 — 말 사이 바닥이 차오른다. */
const Compare: React.FC = () => {
  const t = useT();
  const a = appear(t, 0.1, 0.2);
  const b = appear(t, 0.55, 0.2);
  const ring = appear(t, 1.1, 0.2);
  return (
    <AbsoluteFill style={{ backgroundColor: '#14161C' }}>
      <Title t={t} at={0.05} lines={['동화에도', '선풍기 소리가']} top={290} size={100} />
      <div style={{ position: 'absolute', left: 84, top: 640, opacity: a }}>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 66, color: WHITE, marginBottom: 18 }}>조용한 방 녹음으로</div>
        <div style={{ width: 912, height: 220, borderRadius: 28, background: 'rgba(255,255,255,0.08)', paddingTop: 20 }}>
          <Wave peaks={PEAKS.cleanSeg} width={912} height={180} gap={0.25} />
        </div>
      </div>
      <div style={{ position: 'absolute', left: 84, top: 1010, opacity: b }}>
        <div style={{ fontFamily: KO, fontWeight: 900, fontSize: 66, color: WHITE, marginBottom: 18 }}>선풍기 방 녹음으로</div>
        <div style={{ width: 912, height: 220, borderRadius: 28, background: 'rgba(255,255,255,0.08)', paddingTop: 20, position: 'relative' }}>
          <Wave peaks={PEAKS.fanSeg} width={912} height={180} color="#C9CED8" gap={0.25} />
          {ring > 0 && <div style={{ position: 'absolute', left: -12, top: 70, width: 936, height: 80, border: `8px solid ${BUTTER}`, borderRadius: 30, opacity: ring }} />}
        </div>
      </div>
      <Chip t={t} at={1.2} text="말 사이에도 위이잉" top={1300} size={66} />
    </AbsoluteFill>
  );
};

/** 8 전후 다시(21.3~23.6초): 잠든 몽글 + 깨끗한 긴 파형 — 조용한 곳에서, 내 목소리로만. */
const Again: React.FC = () => {
  const t = useT();
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <AbsoluteFill style={{ transform: `scale(${interpolate(t, [0, 3.6], [1.1, 1.0], clamp)})`, transformOrigin: '45% 60%' }}>
        <Vid src={SLEEP_A} from={1.25} rate={0.75} />
      </AbsoluteFill>
      <TopShade h={720} />
      <Title t={t} at={0.05} lines={['조용한 곳에서 10초']} top={290} size={96} />
      <Chip t={t} at={0.55} text="꼭 내 목소리로만" top={420} size={84} />
      <div style={{ position: 'absolute', left: 84, top: 640, width: 912, height: 170, borderRadius: 28, background: 'rgba(10,10,10,0.6)', overflow: 'hidden', opacity: appear(t, 0.2, 0.2) }}>
        <div style={{ position: 'absolute', left: 0, top: 20 }}>
          <Wave peaks={PEAKS.story} width={912} height={130} color={BUTTER} played={interpolate(t, [0.2, 3.6], [0, 1], clamp)} gap={0.3} />
        </div>
      </div>
    </AbsoluteFill>
  );
};

/** 9 자료 안내(23.6초~엔딩 직전) */
const Cta: React.FC<{ ending: Ending_ }> = ({ ending }) => {
  const t = useT();
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <AbsoluteFill style={{ transform: `scale(${interpolate(t, [0, 4], [1.25, 1.35], clamp)})`, transformOrigin: '45% 60%' }}>
        <Vid src={SLEEP_B} from={1.0} rate={0.75} style={{ opacity: 0.6 }} />
      </AbsoluteFill>
      <TopShade h={760} />
      <BottomShade h={700} />
      <Title t={t} at={0.05} lines={['녹음 잘 하는 법', '동화 글 예시']} top={300} size={88} />
      <Title t={t} at={0.55} lines={['PDF로 보내 드려요']} top={580} size={88} />
      {ending === 'dm' ? <Chip t={t} at={1.2} text="댓글에 「동화」" top={1250} size={84} /> : <Chip t={t} at={1.2} text="게시글 주소에서 PDF" top={1250} size={76} />}
    </AbsoluteFill>
  );
};

/** 장면 심사용 핵심 장면 — 첫 칸 그대로(아빠 목소리 포함). */
export const Scene: React.FC = () => (
  <AbsoluteFill>
    <Hook />
    {DAD.filter((d) => d.at < T.tool).map((d, i) => (
      <Sequence key={i} from={F(d.at)} durationInFrames={F(d.to - d.from)}>
        <Audio src={staticFile(d.src)} trimBefore={F(d.from)} volume={MASTER * d.vol} />
      </Sequence>
    ))}
  </AbsoluteFill>
);

export const Film: React.FC<{ bgm?: boolean; voice?: boolean; ending?: Ending_ }> = ({ bgm = true, voice = true, ending = 'dm' }) => {
  const len = lenOf(ending);
  const end = CTA_END[ending];
  const vo = VO.map((v) => (v.id === 'P2' && ending === 'post' ? { ...v, id: 'P2G' } : v));
  const sec = (a: number, b: number, name: string, el: React.ReactNode) => (
    <Sequence from={F(a)} durationInFrames={F(b) - F(a)} name={name}>
      {el}
    </Sequence>
  );
  // 아빠 목소리가 나오는 동안 곡을 낮춘다
  const duck = (f: number) => {
    const s = f / FPS;
    const on = DAD.some((d) => s >= d.at - 0.15 && s <= d.at + (d.to - d.from) + 0.15);
    return on ? 0.62 : 1;
  };
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {sec(0, T.tool, '결과 먼저 · 녹음 10초 → 동화 49초', <Hook />)}
      {sec(T.tool, T.use, '한 문장 · 웹 데모 첫 화면', <Tool />)}
      {sec(T.use, T.result, '쓰는 법 · 글과 녹음 넣기', <Use />)}
      {sec(T.result, T.listen, '결과 · 0:49', <Result />)}
      {sec(T.listen, T.fan, '들어 보기 · 아빠 목소리 동화', <Listen />)}
      {sec(T.fan, T.compare, '다만 · 선풍기 방 녹음', <Fan />)}
      {sec(T.compare, T.again, '다만 · 파형 견주기', <Compare />)}
      {sec(T.again, T.cta, '전후 다시 · 내 목소리로만', <Again />)}
      <Sequence from={F(end)} durationInFrames={F(len) - F(end)} name="고정 엔딩">
        <Ending channel="yuhobuilds" voice={voice} />
      </Sequence>
      <Sequence from={F(T.cta)} durationInFrames={F(end) - F(T.cta) + 6} name="자료 안내">
        <Cta ending={ending} />
      </Sequence>
      {bgm && <Audio src={staticFile(BGM.file)} volume={(f: number) => MASTER * BGM.vol * duck(f) * interpolate(f, [F(end - 0.3), F(end + 0.6)], [1, 0.6], clamp) * interpolate(f, [F(len - BGM.fadeOut), F(len)], [1, 0], clamp)} />}
      {voice &&
        DAD.map((d, i) => (
          <Sequence key={`dad${i}`} from={F(d.at)} durationInFrames={F(d.to - d.from)} name={`아빠 ${i}`}>
            <Audio src={staticFile(d.src)} trimBefore={F(d.from)} volume={MASTER * d.vol} />
          </Sequence>
        ))}
      {voice &&
        vo.map((v) => (
          <Sequence key={v.id} from={F(v.at)} name={`말 ${v.id}`}>
            <Audio src={staticFile(`vo/${v.id}.wav`)} volume={MASTER} />
          </Sequence>
        ))}
    </AbsoluteFill>
  );
};
