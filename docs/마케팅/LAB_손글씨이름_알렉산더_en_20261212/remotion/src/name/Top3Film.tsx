// 손글씨이름 TOP3 변주 화면(2026-12-09) — 댓글 요청 세 이름을 카운트다운(3 · 2 · 1)과 함께 차례로 한글로 쓰고, 끝에 댓글 안내.
// 테마 · 이름표 · 펜 · 소리 부품은 Film.tsx와 같은 것을 쓴다(색 · 문구 바꿈은 Film.tsx THEMES · locale.ts 한 곳에서).
// 소리: vo_<언어>/<언어>_hook.wav · _cta.wav, 이름마다 vo/pick/t<차례>_s<음절>.wav · vo/pick/t<차례>_full.wav
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { EN } from '../lib/fonts';
import { fr } from '../film/timeline';
import { CONFIG } from './config';
import {
  along, BGM_BASE, BGM_DUCKED, Bubble, C, clamp, fitSize, hop, Ink, InkDefs, LANG, MASTER, MK_SCALE, Pill, PopIn, prog, sec, Sfx, Sticker, SYL_LINE_MAX, sylLineSize,
  sylLines, THEME, TIP, TXT, VariantBadge, VoKo, VoMn,
} from './Film';
import { STICKER } from './timeline';
import { QMARK3, SLOTS, slotAt, T3 } from './top3';

const NameRun: React.FC = () => {
  const t = sec(useCurrentFrame());
  const x = slotAt(t);
  if (!x) return null;
  const N = x.sylX.length;
  const chip = N >= 5 ? { half: 54, fontSize: 28, padding: '4px 10px 5px' } : { half: 70, fontSize: 34, padding: '5px 16px 6px' };
  const dot = N >= 6 ? 44 : 54;
  const src = x.item.syllables.map((h, k) => x.item.pieces[k] ?? h);
  const out = interpolate(t, [x.end - 0.22, x.end], [1, 0], clamp);
  return (
    <AbsoluteFill style={{ opacity: out }}>
      <svg width={1080} height={1920} style={{ position: 'absolute', inset: 0 }}>
        <InkDefs />
        {x.sylX.map((sx, i) => {
          const b = hop(t, x.syl[i] - 0.02, 0.17) * hop(t, x.full + 0.05 + i * 0.17);
          return (
            <g key={i} transform={b === 1 ? undefined : `translate(${sx} ${T3.cy}) scale(${b}) translate(${-sx} ${-T3.cy})`}>
              {x.strokes.filter((s) => s.syl === i).map((s, k) => <Ink key={k} d={s.d} p={prog(t, s.t)} w={x.s * 0.115} />)}
            </g>
          );
        })}
      </svg>
      {x.sylX.map((sx, k) => (
        <PopIn key={`s${k}`} at={Math.max(x.start + 0.2, x.sylStart[k] - 0.2)} style={{ position: 'absolute', left: sx - chip.half, width: chip.half * 2, top: STICKER.y + STICKER.band + 10, textAlign: 'center' }}>
          <span style={{ display: 'inline-block', background: x.item.hot[k] ? C.red : C.cream, color: x.item.hot[k] ? '#FFFFFF' : C.brown, fontFamily: EN, fontWeight: 900, fontSize: chip.fontSize, lineHeight: 1, padding: chip.padding, borderRadius: 999, border: x.item.hot[k] ? 'none' : `2px solid ${C.rom}` }}>{src[k]}</span>
        </PopIn>
      ))}
      {x.sylX.map((sx, k) => (
        <PopIn key={`n${k}`} at={x.syl[k]} style={{ position: 'absolute', left: sx - dot / 2, top: T3.cy + x.s / 2 + 12, width: dot, height: dot, borderRadius: dot / 2, background: x.item.hot[k] ? C.red : C.coral, color: '#FFFFFF', fontFamily: EN, fontWeight: 900, fontSize: N >= 6 ? 30 : 36, lineHeight: `${dot}px`, textAlign: 'center' }}>{k + 1}</PopIn>
      ))}
    </AbsoluteFill>
  );
};

// 카운트다운 숫자 — 이름표 왼쪽 위 모서리(x 60~180, 오른쪽 안전선과 멀다)에 붙는다
const Rank: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = sec(f);
  const x = slotAt(t);
  if (!x) return null;
  const sp = spring({ frame: f - fr(x.start), fps, config: { damping: 12, stiffness: 210, mass: 0.6 } });
  const out = interpolate(t, [x.end - 0.22, x.end], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: STICKER.x - 32, top: STICKER.y - 64, width: 128, height: 128, borderRadius: 64, background: C.brown, color: '#FFFFFF', fontFamily: EN, fontWeight: 900, fontSize: 84, lineHeight: '128px', textAlign: 'center', opacity: out * interpolate(sp, [0, 0.4], [0, 1], clamp), transform: `scale(${1.5 - 0.5 * sp})`, boxShadow: '0 10px 22px rgba(40,25,10,0.3)' }}>{x.rank}</div>
  );
};

const NameBubble: React.FC = () => {
  const t = sec(useCurrentFrame());
  const x = slotAt(t);
  if (!x) return null;
  return <Bubble key={x.rank} at={x.start}>{x.item.display ?? x.item.name}</Bubble>;
};

const Pills3: React.FC = () => {
  const t = sec(useCurrentFrame());
  const x = slotAt(t);
  if (!x) return null;
  const k = SLOTS.indexOf(x);
  // 일본어는 화면에 쓴 원명 글자 수(りょう = 3)로 센다(GA2)
  const [three, five] = sylLines(LANG === 'ja' ? [...(x.item.display ?? x.item.name)].length : x.item.origSyllables.length, x.item.syllables.length);
  const line = `${three}: ${x.item.origSyllables.join(' · ')}`;
  return (
    <div key={k} style={{ position: 'absolute', left: STICKER.x, width: STICKER.w, top: STICKER.y + STICKER.h + 14, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
      <PopIn at={x.start + 0.1} until={x.end}><Pill bg="#FFFFFF" size={sylLineSize(line)} weight={800} maxWidth={SYL_LINE_MAX}>{line}</Pill></PopIn>
      <PopIn at={x.full + 0.35} until={x.end}><Pill bg={C.coral} color="#FFFFFF" size={fitSize(five, 46)} weight={900}>{five}</Pill></PopIn>
    </div>
  );
};

const End3: React.FC = () => {
  const t = sec(useCurrentFrame());
  if (t < T3.end - 0.01) return null;
  const p = interpolate(t, [T3.end, T3.end + T3.slap], [0, 1], { ...clamp, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  const caret = Math.floor((t - T3.end) * 2.2) % 2 === 0;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ opacity: interpolate(p, [0, 0.35], [0, 1], clamp), transform: `scale(${1.09 - 0.09 * p})`, transformOrigin: `${T3.cx}px ${STICKER.y + STICKER.h / 2}px` }}>
        <svg width={1080} height={1920} style={{ position: 'absolute', inset: 0 }}>
          <InkDefs />
          {QMARK3.map((q, k) => <Ink key={k} d={q.d} p={prog(t, q.t)} w={186 * 0.115} />)}
        </svg>
      </AbsoluteFill>
      <Bubble at={T3.end + 0.1}>
        <span>{TXT.yourName}<span style={{ opacity: caret ? 1 : 0, color: C.coral }}>|</span></span>
      </Bubble>
      <div style={{ position: 'absolute', left: STICKER.x, width: STICKER.w, top: STICKER.y + STICKER.h + 14, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
        <PopIn at={T3.comment}><Pill bg={C.coral} color="#FFFFFF" size={fitSize(TXT.comment, 44)} weight={900}>{TXT.comment}</Pill></PopIn>
        <PopIn at={T3.link}><Pill bg="#FFFFFF" size={40} weight={800}>{TXT.link}</Pill></PopIn>
      </div>
    </AbsoluteFill>
  );
};

const Marker3: React.FC = () => {
  const t = sec(useCurrentFrame());
  const x = slotAt(t);
  const pos = x
    ? along(t, x.strokes, x.start + 0.1, x.end, [Math.min(x.sylX[x.sylX.length - 1] + x.s / 2 + 40, 900), T3.cy + 150])
    : along(t, QMARK3, T3.end, 999, [T3.cx + 300, T3.cy + 50]);
  const lift = 1 - pos.down;
  return (
    <Img
      src={staticFile('img/marker.png')}
      style={{
        position: 'absolute', left: pos.tip[0] - TIP[0] * MK_SCALE, top: pos.tip[1] - TIP[1] * MK_SCALE, width: 1066 * MK_SCALE, height: 1047 * MK_SCALE,
        transformOrigin: `${TIP[0] * MK_SCALE}px ${TIP[1] * MK_SCALE}px`, transform: `scale(${1 + 0.04 * lift})`,
        filter: `drop-shadow(${6 + 16 * lift}px ${10 + 22 * lift}px ${6 + 6 * lift}px rgba(40,25,10,${0.32 - 0.1 * lift}))`,
      }}
    />
  );
};

const Title3: React.FC = () => {
  const t = sec(useCurrentFrame());
  const lines = t >= T3.end ? TXT.ask : TXT.title;
  const s = t >= T3.end ? 1 + 0.03 * Math.max(0, Math.sin((t - T3.end) * 3.4)) : 1;
  return (
    <div style={{ position: 'absolute', left: STICKER.x, width: STICKER.w, top: 268, display: 'flex', justifyContent: 'center' }}>
      <div style={{ transform: `scale(${s})`, background: C.brown, color: '#FFFFFF', fontFamily: EN, fontWeight: 900, fontSize: 48, lineHeight: 1.14, textAlign: 'center', padding: '16px 30px 18px', borderRadius: 24, boxShadow: '0 10px 22px rgba(40,25,10,0.3)' }}>
        {lines.map((l) => <div key={l}>{l}</div>)}
      </div>
    </div>
  );
};

const Sound3: React.FC = () => {
  const duck: [number, number][] = [[T3.hook, T3.hook + CONFIG.vo.hook], ...SLOTS.map((x) => [x.syl[0], x.full + x.fullVo] as [number, number]), [T3.cta, T3.cta + CONFIG.vo.cta]];
  return (
    <>
      <Audio
        src={staticFile('bgm.wav')}
        volume={(i) => {
          const t = i / 30;
          const speaking = duck.some(([a, b]) => t >= a - 0.1 && t <= b + 0.1);
          return (speaking ? BGM_DUCKED : BGM_BASE) * MASTER * interpolate(i, [fr(T3.total) - 24, fr(T3.total)], [1, 0], clamp);
        }}
      />
      <VoMn file={`${LANG}_hook.wav`} at={T3.hook} />
      <VoMn file={`${LANG}_cta.wav`} at={T3.cta} />
      {SLOTS.map((x, i) => (
        <React.Fragment key={i}>
          <Sfx src="sfx_cc0/whoosh.wav" at={x.start - 0.05} vol={0.24} />
          {x.sylX.map((_, k) => {
            const ss = x.strokes.filter((s) => s.syl === k);
            return (
              <React.Fragment key={k}>
                <Sfx src={k % 2 ? 'sfx/pencil_b.wav' : 'sfx/pencil_a.wav'} at={ss[0].t[0]} from={0.4 + k * 0.9} dur={ss[ss.length - 1].t[1] - ss[0].t[0]} vol={0.22} />
                <VoKo id={`t${i + 1}_s${k + 1}`} at={x.syl[k]} />
                <Sfx src="sfx_cc0/pop.wav" at={x.syl[k]} vol={0.2} />
              </React.Fragment>
            );
          })}
          <VoKo id={`t${i + 1}_full`} at={x.full} />
          <Sfx src="sfx_cc0/sparkle.wav" at={x.full + 0.35} vol={0.24} />
        </React.Fragment>
      ))}
      <Sfx src="sfx/pencil_b.wav" at={QMARK3[0].t[0]} from={2.0} dur={QMARK3[1].t[1] - QMARK3[0].t[0]} vol={0.22} />
      <Sfx src="sfx_cc0/pop.wav" at={T3.comment} vol={0.2} />
      <Sfx src="sfx_cc0/chime.wav" at={T3.link} vol={0.2} />
    </>
  );
};

export const Top3Film: React.FC = () => {
  const t = sec(useCurrentFrame());
  const push = 1 + 0.004 * (t >= T3.end ? t - T3.end : t);
  const cam = `translate(${5 * Math.sin(t * 1.1)}px, ${6 * Math.sin(t * 0.8 + 1.3)}px) scale(${push})`;
  return (
    <AbsoluteFill style={{ backgroundColor: THEME.bg }}>
      <AbsoluteFill style={{ transform: cam, transformOrigin: `${T3.cx}px ${STICKER.y + STICKER.h / 2}px` }}>
        <Img src={staticFile('img/desk.jpg')} style={{ position: 'absolute', left: -60, top: -110, width: 1200, height: 2133, transform: THEME.deskFlip ? 'scaleX(-1)' : undefined, filter: THEME.deskFilter !== 'none' ? THEME.deskFilter : undefined }} />
        {t < T3.end ? <Sticker /> : <Sticker top={TXT.endTop} sub={TXT.endSub} />}
        <NameRun />
        <End3 />
        <Marker3 />
        <Pills3 />
        <Rank />
        <NameBubble />
      </AbsoluteFill>
      <VariantBadge />
      <Title3 />
      <Sound3 />
    </AbsoluteFill>
  );
};
