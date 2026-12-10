// 표지 한 장(1080×1920) — 백 바탕(라이트 에디토리얼). 카드는 흰 바탕 + 1px 먹선, A 카드만 왼쪽 빨간 막대. 글은 모두 x 72~908 · y 285~1400 안.
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { BRAND, COVER, HANDLE, ROUNDS, VS } from './copy';
import type { Choice } from './copy';
import { ACCENT, COL, LEFT, WHITE } from './timeline';
import { Badge, Bar, Line, Row, toneOf, type, VsBadge } from './ui';

const tone = toneOf(false);
const CARD_LINE = 'rgba(10,10,10,0.14)';
const CARD_H = 250;
const TOP_A = 664;
const TOP_B = TOP_A + CARD_H + 40;

const Card: React.FC<{ c: Choice; top: number; picked?: boolean }> = ({ c, top, picked = false }) => (
  <div style={{ position: 'absolute', left: LEFT, top, width: COL, height: CARD_H, background: tone.card, boxSizing: 'border-box', border: `1px solid ${CARD_LINE}` }}>
    {picked ? <Bar width={4} /> : null}
    <div style={{ position: 'absolute', right: 26, top: 26 }}><Badge color={tone.fg}>{c.badge}</Badge></div>
    <div style={{ position: 'absolute', left: 36, top: 26, ...type('ko', 800, 152), letterSpacing: '-0.04em', whiteSpace: 'nowrap' }}>{c.ko}</div>
    <div style={{ position: 'absolute', left: 40, top: 190, ...type('latin', 600, 40) }}>{c.cyrl}</div>
  </div>
);

export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: tone.bg, color: tone.fg }}>
    <Row top={292} style={{ display: 'flex', justifyContent: 'space-between' }}>
      <div style={{ ...type('mono', 500, 30), letterSpacing: 4 }}>{BRAND}</div>
      <div style={{ ...type('latin', 600, 30), letterSpacing: 3, marginRight: -3 }}>{COVER.tag}</div>
    </Row>
    <Line top={344} color={tone.hair} />
    <Row top={378} style={{ ...type('latin', 800, 84, 1.05), letterSpacing: '-0.025em' }}>{COVER.title}</Row>
    <Card c={ROUNDS[0].a} top={TOP_A} picked />
    <Card c={ROUNDS[0].b} top={TOP_B} />
    <div style={{ position: 'absolute', left: LEFT + COL / 2 - 40, top: TOP_A + CARD_H + 20 - 40 }}><VsBadge size={80} bg={ACCENT} fg={WHITE} border={ACCENT}>{VS}</VsBadge></div>
    <Row top={1238} style={type('latin', 500, 40)}>{COVER.sub}</Row>
    <Line top={1308} color={tone.hair} />
    <Row top={1340} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <div style={type('latin', 800, 44)}>{COVER.answer}</div>
      <div style={type('mono', 500, 32)}>{HANDLE}</div>
    </Row>
  </AbsoluteFill>
);
