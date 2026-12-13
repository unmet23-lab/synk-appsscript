// 이름 뜻 그림 — 하늘(구름과 해) · 바다(물결) · 한별(큰 별) · 가을(단풍잎). 100×100 벡터, 켜지면 살짝 움직인다.
import React from 'react';
import type { Icon } from './copy';
export const MeaningIcon: React.FC<{ kind: Icon; size: number; t: number }> = ({ kind, size, t }) => {
  const s = Math.sin(t * 2.6);
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" style={{ display: 'block', overflow: 'visible' }}>
      {kind === 'sky' ? (<><circle cx={66} cy={36} r={19} fill="#F4B93A" /><g transform={`translate(${s * 3} 0)`}><circle cx={34} cy={62} r={17} fill="#BFE0FF" /><circle cx={54} cy={54} r={21} fill="#BFE0FF" /><circle cx={74} cy={64} r={15} fill="#BFE0FF" /><rect x={32} y={60} width={44} height={19} rx={9} fill="#BFE0FF" /></g></>) : null}
      {kind === 'sea' ? [0, 1, 2].map((k) => <path key={k} transform={`translate(${s * (k % 2 ? -4 : 4)} ${k * 21})`} d="M6 34 q11 -15 22 0 t22 0 t22 0 t22 0" fill="none" stroke={['#7CC7FF', '#3F9BEA', '#2E76C9'][k]} strokeWidth={9} strokeLinecap="round" />) : null}
      {kind === 'star' ? <path transform={`rotate(${s * 6} 50 52) translate(50 52) scale(${1 + 0.04 * s})`} d="M0 -44 L12.9 -15.2 L43.7 -12.6 L20.4 8 L27.4 38.4 L0 22.4 L-27.4 38.4 L-20.4 8 L-43.7 -12.6 L-12.9 -15.2 Z" fill="#F4B93A" strokeLinejoin="round" stroke="#F4B93A" strokeWidth={5} /> : null}
      {kind === 'leaf' ? <g transform={`rotate(${s * 8} 50 88)`}><path d="M50 6 L58 26 L74 18 L70 40 L92 38 L78 56 L84 68 L56 68 L52 72 L48 72 L44 68 L16 68 L22 56 L8 38 L30 40 L26 18 L42 26 Z" fill="#E8622C" strokeLinejoin="round" stroke="#E8622C" strokeWidth={4} /><path d="M50 94 L50 34" stroke="#B5431A" strokeWidth={4} strokeLinecap="round" /></g> : null}
    </svg>
  );
};
