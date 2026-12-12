// 표지 한 장(1080×1920) — 종이 #FAF8F4 바탕(라이트 에디토리얼). 글은 모두 x 83~897 · y 292~1400 안.
// 차례: SYNK LAB · 01 / 03 → 제목 → 큰 A VS B → 대표 매치업 떡볶이 VS 삼겹살 → Жишээ нь: A · B · B
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { A, B, BRAND, COVER, ROUNDS, VS } from './copy';
import { ACCENT, COL, LEFT, WHITE } from './timeline';
import { Bar, LetterBox, Line, Row, toneOf, type, VsBadge } from './ui';

const tone = toneOf(false);
const CARD_LINE = 'rgba(10,10,10,0.14)';
const PICK = { top: 960, h: 300 };

export const Cover: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: tone.bg, color: tone.fg }}>
    <Row top={292} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
      <div style={{ ...type('mono', 500, 30), letterSpacing: 4 }}>{BRAND}</div>
      <div style={{ ...type('mono', 500, 30), letterSpacing: 4, marginRight: -4 }}>{`${COVER.pick.title.slice(0, 2)} / 0${ROUNDS.length}`}</div>
    </Row>
    <Line top={344} color={tone.hair} />
    <Row top={380} style={{ ...type('latin', 800, 84, 1.05), letterSpacing: '-0.025em' }}>{COVER.title}</Row>
    <Row top={690} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <LetterBox size={230} fg={tone.fg} bg={tone.bg} fill={1}>{A}</LetterBox>
      <VsBadge size={120} bg={ACCENT} fg={WHITE} border={ACCENT}>{VS}</VsBadge>
      <LetterBox size={230} fg={tone.fg} bg={tone.bg}>{B}</LetterBox>
    </Row>
    <div style={{ position: 'absolute', left: LEFT, top: PICK.top, width: COL, height: PICK.h, background: tone.card, boxSizing: 'border-box', border: `1px solid ${CARD_LINE}` }}>
      <Bar width={6} />
      <div style={{ position: 'absolute', left: 44, top: 22, ...type('ko', 800, 112), letterSpacing: '-0.04em', whiteSpace: 'nowrap' }}>{COVER.pick.a.ko}</div>
      <div style={{ position: 'absolute', left: 44, top: 160, ...type('ko', 800, 112), letterSpacing: '-0.04em', whiteSpace: 'nowrap' }}>{COVER.pick.b.ko}</div>
      <div style={{ position: 'absolute', right: 40, top: PICK.h / 2 - 36 }}><VsBadge size={72} bg={tone.card} fg={tone.fg} border={tone.fg}>{VS}</VsBadge></div>
    </div>
    <Line top={1300} color={tone.hair} />
    <Row top={1326} style={{ ...type('latin', 800, 56), letterSpacing: '-0.01em' }}>{COVER.answer}</Row>
  </AbsoluteFill>
);
