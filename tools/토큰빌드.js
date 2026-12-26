#!/usr/bin/env node
// 토큰빌드 — 디자인 토큰 정본(docs/디자인_토큰.json)에서 CSS 변수 파일을 파생시킨다.
//
// 왜 있나: Coral 하나가 55개 파일·180곳에 손복사돼 있었다(2026-08-06 실측).
//   복사본은 언젠가 갈라지고, 갈라지는 방향은 조용하다. 값의 원천을 JSON 하나로 좁히고
//   소비 파일은 전부 여기서 「생성」한다 — 어긋날 수 있는 구조 자체를 없앤다(CLAUDE.md 신뢰성 3번째).
//   동결된 구 산출물은 소급하지 않는다. 재질 지면과 캐릭터 재질을 새로 만들거나 고칠 때 이 통로를 쓴다.
//
// 사용법:
//   node tools/토큰빌드.js            # docs/tools/synk-tokens.css 생성
//   node tools/토큰빌드.js --check    # 생성물이 정본과 어긋나면 exit 1 (CI·테스트용)
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
/* 표기 접기 정의는 저장소에 하나뿐이다(`tests/lib/소스검사.js`) — 손으로 접으면 CRLF 축만 막히고
 * 줄끝 공백은 샌다(도구층 실측 08-17: 12벌 전부 그 반쪽 · #Q101). */
const { 표기접기 } = require('../tests/lib/소스검사.js');
const 토큰 = require(path.join(ROOT, 'docs', '디자인_토큰.json'));
/** 산출 경로 — 환경변수가 이음매다(테스트가 실파일 안 건드리고 --check 탐지력을 잰다). */
const OUT = process.env.SYNK_토큰_OUT
  ? path.resolve(process.env.SYNK_토큰_OUT)
  : path.join(ROOT, 'docs', 'tools', 'synk-tokens.css');

const slug = (이름) => 이름.toLowerCase().replace(/\s+/g, '-');
/* `_` 접두는 이 파일 전체의 «메타» 규약이다(_정본·_규약·_킷주·_주). 시맨틱 블록 안에도 설명을
 * 달 수 있어야 하는데 빌더만 그 규약을 몰라서, 주석 한 줄이 「킷에 없는 이름」으로 죽었다(실측 08-20). */
const 값칸 = (o) => Object.entries(o).filter(([k]) => !k.startsWith('_'));

// 시맨틱 값은 킷 「이름」 참조다 — 모르는 이름이면 조용히 넘기지 않고 죽는다.
const 킷맵 = Object.fromEntries(토큰.색.킷.map((c) => [c.이름, c.hex]));
function hexOf(이름, 자리) {
  if (!킷맵[이름]) throw new Error(`시맨틱 「${자리}」가 킷에 없는 이름을 참조한다: ${이름}`);
  return 킷맵[이름];
}

function build() {
  const L = [];
  L.push('/* 자동 생성 — 손으로 고치지 말 것. 원천 = docs/디자인_토큰.json · 빌드 = node tools/토큰빌드.js */');
  L.push('/* 색의 용도와 배경 기준의 정본 = DESIGN.md — 변수는 값만 나른다. */');
  L.push('/* 재질용 색 표다. 화면 색은 DESIGN.md 2절에 있다. */');
  /* 낫표 교정은 «본문스택보다 먼저» 서야 한다 — @font-face 가 없으면 스택 맨 앞 가족이 그냥 건너뛰어진다. */
  L.push('/* 낫표 「 」 교정 — 까닭은 docs/디자인_토큰.json 「서체.낫표교정_까닭」이 쥔다(유호 확정 08-31). */');
  L.push(토큰.서체.낫표교정);
  L.push(':root{');
  for (const c of 토큰.색.킷) L.push(`  --synk-${slug(c.이름)}:${c.hex}; /* ${c.직책} */`);
  L.push('  /* 스티치·자수 선택색 — 2027 실 4계열의 밝음·기본·그늘 */');
  for (const 실 of 토큰.색.스티치.계열) {
    for (const [단계, 접미] of [['기본', ''], ['밝음', '-soft'], ['그늘', '-deep']]) {
      L.push(`  --synk-stitch-${slug(실.기본)}${접미}:${hexOf(실[단계], `스티치.${실.기본}.${단계}`)};`);
    }
  }
  const 라 = 토큰.색.시맨틱.라이트;
  L.push('  /* 시맨틱(라이트 기본) */');
  for (const [k, v] of 값칸(라)) L.push(`  --synk-${slug(k)}:${hexOf(v, `라이트.${k}`)}; /* = ${v} */`);
  L.push(`  --synk-font:${토큰.서체.본문스택};`);
  L.push(`  --synk-font-mono:${토큰.서체.모노스택};`);
  L.push(`  --synk-mn-scale:${토큰.서체.몽골어보정};`);
  L.push('}');
  L.push('/* 다크 — 앱·반전면. 근거 = 컨셉 정본 코랄 5단 다크 열 + Lime 운용 */');
  L.push('[data-synk-theme="dark"]{');
  for (const [k, v] of 값칸(토큰.색.시맨틱.다크)) L.push(`  --synk-${slug(k)}:${hexOf(v, `다크.${k}`)}; /* = ${v} */`);
  L.push('}');
  return L.join('\n') + '\n';
}

if (require.main === module) {
  const css = build();
  if (process.argv.includes('--check')) {
    const 현재 = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    // ⚠ 줄끝 표기는 내용이 아니다 — Windows 새 체크아웃(워크트리·CI 격리 사본)은 autocrlf 가 CRLF 로
    //   내려놓아 바이트 비교가 전부 거짓 적색이 됐다(2026-08-07 실측 · git diff 는 0건이었다).
    // 🔑 **양쪽을 같은 문으로 접는다** — 한쪽만 접으면 그 비대칭이 곧 다음 거짓 적색이다.
    if (표기접기(현재) !== 표기접기(css)) {
      console.error(`[토큰빌드] ${path.relative(ROOT, OUT)} 가 정본과 어긋난다 — node tools/토큰빌드.js 로 재생성하라.`);
      process.exit(1);
    }
    console.log('[토큰빌드] 정합 OK');
  } else {
    fs.writeFileSync(OUT, css);
    console.log(`[토큰빌드] ${path.relative(ROOT, OUT)} 생성 (킷 ${토큰.색.킷.length}색 + 시맨틱 + 서체)`);
  }
}

module.exports = { build, slug };
