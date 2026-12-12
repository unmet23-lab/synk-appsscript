// 표지(1080×1920, 종이 #FAF8F4) — 글 · 카드 모두 x 72~908 · y 280~1410 안
// 차례: SYNK LAB · 01 → 제목 → 첫 문제 질문 → 보기 셋(1 이 잔 · 2 두 잔 · 3 둘 잔)
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { BRAND, COPY, NUMS } from './copy';
import { ACCENT, SAFE } from './timeline';
import { Line, Row, toneOf, type } from './ui';

const tone = toneOf(false);
const ROW_H = 150;

export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: tone.bg, color: tone.fg }}>
    <Row top={296} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
      <span style={{ ...type('mono', 500, 32), letterSpacing: 4 }}>{BRAND}</span>
      <span style={{ ...type('mono', 300, 32), letterSpacing: 2 }}>{COPY.r1.no}</span>
    </Row>
    <Line top={356} color={tone.hair} />
    <Row top={410} style={{ ...type('latin', 800, 104, 1.02), letterSpacing: '-0.03em', whiteSpace: 'normal' }}>{COPY.title}</Row>
    <Row top={660} style={{ ...type('latin', 300, 50, 1.15), whiteSpace: 'normal' }}>{COPY.r1.head}</Row>
    <div style={{ position: 'absolute', left: SAFE.left, top: 800, width: 180, height: 4, background: ACCENT }} />
    <Row top={850} style={{ borderBottom: `1px solid ${tone.hair}` }}>
      {COPY.r1.opts.map((o, k) => (
        <div key={o.ko} style={{ height: ROW_H, boxSizing: 'border-box', borderTop: `1px solid ${tone.hair}`, display: 'flex', alignItems: 'center' }}>
          <div style={{ width: 110, ...type('latin', 300, 72) }}>{NUMS[k]}</div>
          <div style={{ ...type('ko', 800, 104), letterSpacing: '-0.03em', whiteSpace: 'nowrap' }}>{o.ko}</div>
        </div>
      ))}
    </Row>
  </AbsoluteFill>
);
