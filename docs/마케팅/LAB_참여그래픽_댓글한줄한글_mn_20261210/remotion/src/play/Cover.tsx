// 표지 한 장(1080×1920) — 순수 흑 바탕. 글은 모두 x 72~908 · y 285~1400 안.
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { KO } from '../lib/fonts';
import { BRAND, COPY, HANDLE } from './copy';
import { ACCENT, SAFE } from './timeline';
import { Line, mixed, Row, toneOf, type } from './ui';

const tone = toneOf(true);
const C = COPY.cover;

export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: tone.bg, color: tone.fg }}>
    <Row top={292} style={{ display: 'flex', justifyContent: 'space-between', ...type('mono', 300, 28), letterSpacing: 4 }}>
      <div>{BRAND}</div>
      <div style={{ marginRight: -4 }}>{mixed(C.tag)}</div>
    </Row>
    <Line top={346} color={tone.hair} />
    <div style={{ position: 'absolute', left: SAFE.left, top: 345, width: 240, height: 2, background: ACCENT }} />
    <Row top={420}>
      <div style={{ display: 'inline-block', border: `1px solid ${tone.hair}`, padding: '22px 28px', ...type('latin', 500, 40, 1.22) }}>{C.quote}</div>
    </Row>
    <Row top={700}>
      <div style={{ position: 'relative', background: tone.card, padding: '60px 52px 56px 60px' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, background: ACCENT }} />
        <div style={{ ...type('ko', 800, 108, 1.1), whiteSpace: 'nowrap', letterSpacing: '-0.03em' }}>{C.ko}</div>
        <div style={{ ...type('latin', 300, 48, 1.2), marginTop: 20 }}>{C.cyrl}</div>
        <div style={{ height: 1, background: tone.hair, marginTop: 40 }} />
        <div style={{ ...type('latin', 400, 36, 1.2), marginTop: 32 }}>
          {C.miniLabel}{' '}<span style={{ fontFamily: KO, fontWeight: 700 }}>{C.miniKo}</span>
        </div>
      </div>
    </Row>
    <Line top={1250} color={tone.hair} />
    <Row top={1280} style={type('latin', 300, 36, 1.2)}>{C.foot}</Row>
    <Row top={1348} style={type('mono', 300, 28)}>{HANDLE}</Row>
  </AbsoluteFill>
);
