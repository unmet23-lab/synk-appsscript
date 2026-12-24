'use strict';
// 시작할 때 읽는 문서의 링크와 앵커가 살아 있는지 본다. 문서를 줄이거나 옮기다 끊긴 곳을 여기서 잡는다.
// 돌리기: node --test tests/문서링크.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const 뿌리 = path.join(__dirname, '..');
const git = (인자, input) => execFileSync('git', 인자, { cwd: 뿌리, input, maxBuffer: 1 << 28, windowsHide: true });

// 있는지는 디스크가 아니라 git 색인으로 본다. CI와 가벼운 사본은 그림과 일부 폴더를 꺼내지 않는다.
const 파일들 = new Set(git(['ls-files', '-z']).toString('utf8').split('\0').filter(Boolean));
const 폴더들 = new Set();
for (const 파일 of 파일들) {
  for (let 폴더 = path.posix.dirname(파일); !폴더들.has(폴더); 폴더 = path.posix.dirname(폴더)) 폴더들.add(폴더);
}

const 묶음 = [
  'AGENTS.md', 'DESIGN.md',
  'docs/AI_운영원칙.md', 'docs/AI_계정과_크레딧.md', 'docs/문서_지도.md', 'docs/자료안내/상세_색인.md',
  'docs/디자인/말씀_원문.md', 'docs/디자인/제품별_원문.md', 'docs/디자인/참고사이트/README.md',
  'docs/마케팅/기획장부/제작절차.md', 'docs/현장노트/README.md', 'docs/_ops/배포와_되돌리기.md',
  ...[...파일들].filter(파일 => /^\.claude\/skills\/[^/]+\/SKILL\.md$/.test(파일)),
];

const 글 = new Map();
function 읽기(파일) {
  if (!글.has(파일)) {
    const 디스크 = path.join(뿌리, 파일);
    글.set(파일, fs.existsSync(디스크) ? fs.readFileSync(디스크, 'utf8') : git(['show', ':' + 파일]).toString('utf8'));
  }
  return 글.get(파일);
}

const 빈칸으로 = m => m.replace(/[^\n]/g, ' ');
/** 줄 수를 지킨 채 코드 울타리와 주석을 지운다. 울타리는 인용문과 목록 안에서도 열린다. 목록 안쪽은 네 칸을 들여 써도 글이라, 들여 쓴 코드로 보지 않는다. */
const 글만 = 본문 => 본문.replace(/\r\n/g, '\n').replace(/^(?:[ >]|[-*+] |\d+[.)] )*(`{3,}|~{3,}).*\n(?:.*\n)*?[ >]*\1[`~]* *$/gm, 빈칸으로).replace(/<!--[\s\S]*?-->/g, 빈칸으로);
const 코드뺌 = 글 => 글.replace(/(`+)([^\n]*?)\1/g, 빈칸으로);

/** GitHub가 만드는 자리 이름들. 제목은 소문자로 바꿔 기호를 빼고 빈칸을 -로 잇는다. 같은 제목이 또 나오면 -1, -2가 붙는다. */
function 자리들(본문) {
  const 자리 = new Set([...코드뺌(글만(본문)).matchAll(/\b(?:id|name)="([^"]+)"/g)].map(m => m[1]));
  const 센 = new Map();
  for (const 줄 of 글만(본문).split('\n')) {
    if (!/^ {0,3}#{1,6}\s/.test(줄)) continue;
    const 이름 = 줄.replace(/^ *#+\s+/, '').replace(/\s*#*\s*$/, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/`[^`]*`|<[^>]+>/g, m => m[0] === '`' ? m : '')
      .trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
    const 몇째 = 센.get(이름) || 0;
    센.set(이름, 몇째 + 1);
    자리.add(몇째 ? `${이름}-${몇째}` : 이름);
  }
  return 자리;
}

const 링크꼴 = /\]\((?:<([^>\n]+)>|([^)\s<>]+))(?:\s+(?:"[^"]*"|'[^']*'))?\)|^ {0,3}\[(?!\^)[^\]\n]+\]:\s*(?:<([^>\n]+)>|(\S+))/g;
const 풀기 = 주소 => { try { return decodeURIComponent(주소); } catch { return 주소; } };
function 끊긴곳(문서, 본문) {
  const 끊김 = [];
  for (const [i, 줄] of 코드뺌(글만(본문)).split('\n').entries()) {
    for (const [, ...꼴들] of 줄.matchAll(링크꼴)) {
      const 주소 = 꼴들.find(Boolean);
      if (/^(?:[a-z][a-z\d+.-]*:|#local_)/i.test(주소)) continue; // 바깥 주소와, 앱이 여는 세션 링크의 본보기
      const [길, 자리] = 풀기(주소).split('#');
      const 대상 = 길 ? path.posix.join(path.posix.dirname(문서), 길).replace(/\/$/, '') : 문서;
      if (대상.startsWith('../')) continue; // 이웃 저장소는 CI에 없다
      if (길 && !파일들.has(대상) && !폴더들.has(대상)) 끊김.push(`${문서}:${i + 1} 없는 파일 ${길}`);
      else if (자리 && 대상.endsWith('.md') && !자리들(대상 === 문서 ? 본문 : 읽기(대상)).has(자리)) 끊김.push(`${문서}:${i + 1} ${길 || '이 문서'}에 없는 자리 #${자리}`);
    }
  }
  return 끊김;
}

test('시작할 때 읽는 문서의 링크와 앵커가 모두 살아 있다', () => {
  const 끊김 = 묶음.flatMap(문서 => 끊긴곳(문서, 읽기(문서)));
  assert.deepEqual(끊김, [], '끊긴 링크가 있다. 새로 만든 문서라면 git add를 먼저 한다.');
});

test('끊긴 파일과 앵커를 잡고, 코드와 바깥 주소는 넘긴다', () => {
  const 본문 = [
    '# 첫 제목', '## 같은 제목', '## 같은 제목', '<a id="정한-자리"></a>',
    '[있음](AI_운영원칙.md#역할) [빈칸](<컴퓨터를 잃어버렸을 때.md>) [풀어 씀](컴퓨터를%20잃어버렸을%20때.md) [폴더](마케팅/)',
    '[안](#첫-제목) [안](#같은-제목-1) [안](#정한-자리) [바깥](https://example.com/없음.md) [이웃](../../SYNK-website/없음.md) `[보기](없음.md)`',
    '[파일](없음.md) [자리](AI_운영원칙.md#없는-자리) [안](#같은-제목-2)',
  ].join('\n');
  assert.deepEqual(끊긴곳('docs/표본.md', 본문), [
    'docs/표본.md:7 없는 파일 없음.md', 'docs/표본.md:7 AI_운영원칙.md에 없는 자리 #없는-자리', 'docs/표본.md:7 이 문서에 없는 자리 #같은-제목-2',
  ]);
  const 표 = [ // [글, 끊겼나]
    ['## `<편>` 규칙\n[안](#편-규칙)', false],
    ['## `--곳 <경로>` 적기\n[안](#--곳-경로-적기)', false],
    ['  ## 들여 쓴 제목\n[안](#들여-쓴-제목)', false],
    ['<!-- [지운 줄](없음.md) -->', false],
    ['- 묶음\n    - [안쪽 항목](없음.md)', true],
    ["[작은따옴표 설명](없음.md '설명')", true],
    ['[참조][가]\n\n[가]: 없음.md', true],
    ['```html\n<a id="보기"></a>\n```\n[안](#보기)', true],
    ['[퍼센트](100%.md)', true],
    ['```md\r\n[윈도우 줄끝](없음.md)\r\n```\r\n', false],
    ['> ```md\n> [인용문 속 코드](없음.md)\n> ```', false],
    ['1. ```md\n   [목록 속 코드](없음.md)\n   ```', false],
    ['본문[^1]\n\n[^1]: 각주는 링크가 아니다.', false],
  ];
  assert.deepEqual(표.map(([글]) => [글, 끊긴곳('docs/표본.md', 글).length > 0]), 표);
});

test('문서 지도는 한 줄에 문서 하나이고, 같은 찾는 말이 두 줄에 없으며, 찾기 도구가 여는 자리만 가리킨다', () => {
  const 지도 = 'docs/문서_지도.md';
  const 행들 = 읽기(지도).split('\n').filter(줄 => /^\| (?!하려는 일)/.test(줄));
  const 말들 = 행들.flatMap(행 => 행.split('|')[1].split(',').map(말 => 말.toLowerCase().replace(/\s/g, '')));
  assert.deepEqual(말들.filter((말, i) => 말들.indexOf(말) !== i), [], '같은 말이 두 줄에 있으면 어느 문서를 열지 다시 골라야 한다.');
  for (const 행 of 행들) {
    const 링크 = [...행.matchAll(링크꼴)].map(([, ...꼴들]) => 풀기(꼴들.find(Boolean)).split('#'));
    assert.equal(링크.length, 1, 행);
    const [길, 자리] = 링크[0];
    if (!자리) continue;
    // tools/기록찾기.js는 혼자 한 줄을 쓰는 앵커와 제목만 연다. 글과 한 줄에 있는 앵커를 적으면 그 낱말을 찾다가 멈춘다.
    const 본문 = 읽기(path.posix.join('docs', 길)).replace(/^(?=.*<a\s)(?!\s*<a\s[^>]*>\s*<\/a>\s*$).*$/gm, '');
    assert.ok(자리들(본문).has(자리), `${행}\n앵커 앞뒤에 글이 있다. 그 절의 제목이나 혼자 선 앵커를 적는다.`);
  }
});
