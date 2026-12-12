// v13 에디토리얼 표지 한 장(1080×1920) — 첫 편(LAB_참여그래픽_생일한국이름_mn_20261210) 표지를 공용 틀로 올렸다.
// 순수 흑 바탕 · 1px 선 · SUIT · Inter Tight 300 대 800 · DM Mono, 포인트 #E11D48는 위 짧은 막대 하나. 글은 모두 안전선 x 72~908 · y 150~1580 안.
//   npx remotion still src/index.ts cover-<언어> ../게시/<판 폴더>/cover.png
// 가운데 칸은 포맷마다: 생일한국이름 = 예시 날짜 + 한국 이름 + 읽기 · 뜻, 3초발음퀴즈 = 보기 셋(정답은 내지 않는다), 그 밖 = 이 편 한국어 + 발음 · 풀이.
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { KO, LATIN, MONO } from '../lib/fonts';
import { CONFIG } from './config';
import { ACCENT, COL, COPY, EXAMPLE, EXAMPLE_DATE, INK, KOREAN_TEXT, SAFE, WHITE } from './timeline';

const HAIR = 'rgba(255,255,255,0.24)';
const LOCAL = CONFIG.lang === 'ja' ? KO : LATIN;
const WIDE = /[ᄀ-ᇿ　-ヿ㐀-鿿가-힯豈-﫿＀-￯]/;
const units = (text: string) => [...text].reduce((n, c) => n + (WIDE.test(c) ? 1 : /\s/.test(c) ? 0.28 : 0.56), 0);
const fit = (text: string, base: number, min: number, lines = 1, maxW = COL) => Math.max(min, Math.min(base, Math.floor((maxW * lines * 0.9) / Math.max(1, units(text)))));
const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n));

const Row: React.FC<{ top: number; style?: React.CSSProperties; children: React.ReactNode }> = ({ top, style, children }) => (
  <div style={{ position: 'absolute', left: SAFE.left, width: COL, top, ...style }}>{children}</div>
);
const Line: React.FC<{ top: number }> = ({ top }) => <div style={{ position: 'absolute', left: SAFE.left, top, width: COL, height: 1, background: HAIR }} />;

/** 표지 가운데 칸(y 920~1400) */
const Middle: React.FC = () => {
  if (CONFIG.format === '생일한국이름') {
    const sub = [EXAMPLE.reading, EXAMPLE.meaning].filter(Boolean).join(' · ');
    return (
      <>
        <Row top={920} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <div style={{ fontFamily: MONO, fontWeight: 300, fontSize: 76, lineHeight: 1, letterSpacing: 2, whiteSpace: 'pre' }}>{EXAMPLE_DATE}</div>
          <div style={{ fontFamily: KO, fontWeight: 800, fontSize: 148, lineHeight: 1, letterSpacing: '-0.03em' }}>{EXAMPLE.name}</div>
        </Row>
        {sub ? <Row top={1110} style={{ fontFamily: LOCAL, fontWeight: 300, fontSize: fit(sub, 42, 30, 1), lineHeight: 1.2, textAlign: 'right' }}>{sub}</Row> : null}
      </>
    );
  }
  if (CONFIG.format === '3초발음퀴즈' && CONFIG.options.length) {
    return (
      <Row top={930} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        {CONFIG.options.slice(0, 3).map((o, k) => (
          <div key={k} style={{ display: 'flex', alignItems: 'baseline', gap: 18 }}>
            <span style={{ fontFamily: MONO, fontWeight: 500, fontSize: 44, lineHeight: 1 }}>{k + 1}</span>
            <span style={{ fontFamily: KO, fontWeight: 800, fontSize: fit(o, 132, 72, 1, COL / 3 - 70), lineHeight: 1, letterSpacing: '-0.03em' }}>{o}</span>
          </div>
        ))}
      </Row>
    );
  }
  const below = (CONFIG.format === '댓글사연풀이' ? CONFIG.note : CONFIG.romaji).trim();
  return (
    <>
      {KOREAN_TEXT ? <Row top={920} style={{ fontFamily: KO, fontWeight: 800, fontSize: fit(KOREAN_TEXT, 148, 72, 1), lineHeight: 1.05, letterSpacing: '-0.03em' }}>{KOREAN_TEXT}</Row> : null}
      {below ? <Row top={1110} style={{ fontFamily: CONFIG.format === '댓글사연풀이' ? LOCAL : MONO, fontWeight: 300, fontSize: fit(below, 42, 28, 3), lineHeight: 1.2, textAlign: 'right' }}>{below}</Row> : null}
    </>
  );
};

// 댓글사연풀이 표지(12-13) — 훅 문구 · 「배고파요 · Бэгопаё」 · 핵심 답 한 줄 · 물음. 글은 모두 y 285~1520 안(위 브랜드 줄만 기존 자리)
const SayeonBody: React.FC = () => {
  const rom = CONFIG.romaji.trim();
  const answer = (CONFIG.answerLine ?? '').trim();
  return (
    <>
      <Row top={330} style={{ fontFamily: LOCAL, fontWeight: 800, fontSize: fit(COPY.hook, 96, 64, 3), lineHeight: 1.05, letterSpacing: '-0.02em', textWrap: 'balance' } as React.CSSProperties}>{COPY.hook}</Row>
      <Line top={720} />
      {KOREAN_TEXT ? (
        <Row top={790} style={{ lineHeight: 1, whiteSpace: 'nowrap' }}>
          <span style={{ fontFamily: KO, fontWeight: 800, fontSize: fit(KOREAN_TEXT, 148, 80, 1, COL - 320), letterSpacing: '-0.03em' }}>{KOREAN_TEXT}</span>
          {rom ? <span style={{ fontFamily: LOCAL, fontWeight: 700, fontSize: 60, letterSpacing: '-0.01em' }}>{`  ·  ${rom}`}</span> : null}
        </Row>
      ) : null}
      {answer ? (
        <div style={{ position: 'absolute', left: SAFE.left, width: COL, top: 1010 }}>
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, background: ACCENT }} />
          <div style={{ paddingLeft: 40, fontFamily: LOCAL, fontWeight: 800, fontSize: fit(answer, 60, 44, 3, COL - 40), lineHeight: 1.12, letterSpacing: '-0.015em', textWrap: 'balance' } as React.CSSProperties}>{answer}</div>
        </div>
      ) : null}
      <Line top={1330} />
      <Row top={1366} style={{ fontFamily: LOCAL, fontWeight: 300, fontSize: fit(COPY.sub, 40, 28, 1), lineHeight: 1.2, whiteSpace: 'nowrap' }}>{COPY.sub}</Row>
    </>
  );
};

export const Cover: React.FC = () => {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(CONFIG.slotDate);
  const right = CONFIG.format === '생일한국이름' ? EXAMPLE_DATE : m ? `${m[1]} · ${m[2]}` : `${pad2(1)} · ${pad2(1)}`;
  if (CONFIG.format === '댓글사연풀이') {
    return (
      <AbsoluteFill style={{ backgroundColor: INK, color: WHITE }}>
        <Row top={170} style={{ display: 'flex', justifyContent: 'space-between', fontFamily: MONO, fontWeight: 300, fontSize: 30, lineHeight: 1, letterSpacing: 4, whiteSpace: 'pre' }}>
          <div>SYNK LAB</div>
          <div style={{ marginRight: -4 }}>{right}</div>
        </Row>
        <Line top={228} />
        <div style={{ position: 'absolute', left: SAFE.left, top: 227, width: 240, height: 2, background: ACCENT }} />
        <SayeonBody />
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ backgroundColor: INK, color: WHITE }}>
      <Row top={170} style={{ display: 'flex', justifyContent: 'space-between', fontFamily: MONO, fontWeight: 300, fontSize: 30, lineHeight: 1, letterSpacing: 4, whiteSpace: 'pre' }}>
        <div>SYNK LAB</div>
        <div style={{ marginRight: -4 }}>{right}</div>
      </Row>
      <Line top={228} />
      <div style={{ position: 'absolute', left: SAFE.left, top: 227, width: 240, height: 2, background: ACCENT }} />
      <Row top={340} style={{ fontFamily: LOCAL, fontWeight: 800, fontSize: fit(COPY.hook, 96, 64, 4), lineHeight: 1.05, letterSpacing: '-0.02em', textWrap: 'balance' } as React.CSSProperties}>{COPY.hook}</Row>
      <Line top={860} />
      <Middle />
      <Line top={1460} />
      <Row top={1492} style={{ fontFamily: LOCAL, fontWeight: 300, fontSize: fit(COPY.sub, 32, 24, 1), lineHeight: 1.2, whiteSpace: 'nowrap' }}>{COPY.sub}</Row>
    </AbsoluteFill>
  );
};
