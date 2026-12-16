'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const 알림관문 = require('../tools/lib/알림고침관문.js');
const 자기관문 = require('../tools/lib/자기개선관문.js');
const 자기개선 = require('../tools/크레딧작업/자기개선.js');

// 건강 재기는 이 PC의 개인 메모(저장소 밖)에 적힌 저장소 길까지 있는지 확인한다. 메모 한 줄에 미디어 길이 적히면 CI가 받지 않는 파일을
// 이 시험이 읽은 것으로 기록돼 올리기가 막힌다(12-15 PATH 면접 그림). CI처럼 메모 폴더가 없는 조건으로 돌린다.
process.env.SYNK_MEMORY_DIR = path.join(os.tmpdir(), `synk-rsi-no-memory-${process.pid}`);

const 깨끗한Git환경 = (() => {
  const e = { ...process.env };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_CEILING_DIRECTORIES']) {
    delete e[k];
  }
  return e;
})();

function git(cwd, args) {
  try {
    return execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd, env: 깨끗한Git환경, encoding: 'utf8', windowsHide: true }).trim();
  } catch (e) {
    throw new Error(`git ${args.join(' ')} failed: ${String(e.stderr || e.stdout || e.message).trim()}`);
  }
}

function 임시저장소() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-rsi-test-'));
  git(dir, ['init', '-b', 'master']);
  assert.equal(path.resolve(dir, git(dir, ['rev-parse', '--git-dir'])), path.resolve(dir, '.git'));
  git(dir, ['config', 'user.name', 'tester']);
  git(dir, ['config', 'user.email', 'tester@example.invalid']);
  git(dir, ['config', 'core.autocrlf', 'false']);

  const 파일들 = {
    'AGENTS.md': '# AGENTS\n',
    'docs/문서_지도.md': '# 지도\n- [절차](마케팅/기획장부/제작절차.md#keep-anchor)\n',
    'docs/마케팅/기획장부/제작절차.md': [
      '# 제작 절차',
      '',
      '<a id="keep-anchor"></a>',
      '## 핵심 규칙',
      '- 완성본은 반드시 검수를 거친다.',
      '- 슬롯 11-10~14 편에만 임시 예외를 적용한다.',
      '',
      '```bash',
      '# code comment must stay safe',
      'node tools/example.js',
      '```',
      '',
    ].join('\n'),
    'docs/현장노트/샘플노트.md': [
      '# 샘플 현장 노트',
      '',
      '## 유지할 절',
      '- 참고: [절차](../마케팅/기획장부/제작절차.md#keep-anchor)',
      '- 슬롯 11-01~05 편에만 잠시 켠 규칙이다.',
      '',
    ].join('\n'),
    'tools/lib/물러난말.json': JSON.stringify([]),
  };
  for (const [rel, body] of Object.entries(파일들)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, body, 'utf8');
  }
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-m', 'init']);
  const 바탕 = git(dir, ['rev-parse', 'HEAD']);
  return { dir, 바탕 };
}

test('불변 구역 — 핵심 원칙·보안·스킬·측정 도구는 절대 수정 불가이고 허용 목록과 겹치지 않는다', () => {
  const 보호 = [
    'AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'DESIGN.md',
    'docs/AI_운영원칙.md', 'docs/AI_계정과_크레딧.md', 'docs/문서_지도.md',
    'docs/_ops/결정.md', 'docs/_ops/qa/구조점검/README.md',
    'docs/마케팅/제작양식/만족사례_장부.md',
    'docs/현장노트/README.md', 'docs/현장노트/지난기록/AI_CLI.md',
    '.claude/skills/deploy/SKILL.md', '.github/workflows/syntax-check.yml',
    'tools/낡은곳.js', 'tools/시스템건강.js', 'tools/공개.js', 'tools/검수묶음.mjs',
    'tools/lib/자기개선관문.js', 'tools/크레딧작업/자기개선.js', 'tests/자기개선.test.js',
    'Code.js', 'desktop/src/main.cjs',
  ];
  for (const p of 보호) {
    assert.equal(자기관문.불변인가(p), true, `불변이어야 함: ${p}`);
    assert.equal(자기관문.허용경로식.some((re) => re.test(p)), false, `허용 정규식 자체가 겹치면 안 됨: ${p}`);
    assert.equal(자기관문.종류표['doc-diet'].허용판정(p), false, `허용되면 안 됨: ${p}`);
  }
  assert.equal(자기관문.종류표['doc-diet'].허용판정('docs/마케팅/기획장부/제작절차.md'), true);
  assert.equal(자기관문.종류표['doc-diet'].허용판정('docs/현장노트/AI_CLI.md'), true);
});

test('정적 관문 — 만료 규칙 정리는 통과하고, 앵커/제목/의무어/압축/비밀값 위반은 막는다', () => {
  const { dir, 바탕 } = 임시저장소();
  try {
    const 대상 = path.join(dir, 'docs/마케팅/기획장부/제작절차.md');
    const 원문 = fs.readFileSync(대상, 'utf8');

    // 1) 정상 만료 규칙 제거 + 코드 블록 주석 유지 → 통과
    fs.writeFileSync(대상, 원문.replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    let 바뀐 = 알림관문.바뀐것(dir, 바탕);
    let r = 자기관문.관문({ 사본: dir, 바탕, 바뀐, 기준날: '2026-12-01' });
    assert.equal(r.통과, true, r.까닭);

    // 2) 제목 줄 삭제 → 차단
    git(dir, ['reset', '-q', '--hard', 바탕]);
    fs.writeFileSync(대상, 원문.replace('## 핵심 규칙\n', '').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    바뀐 = 알림관문.바뀐것(dir, 바탕);
    r = 자기관문.관문({ 사본: dir, 바탕, 바뀐, 기준날: '2026-12-01' });
    assert.equal(r.통과, false);
    assert.match(r.까닭, /제목/);

    // 3) 외부 참조 <a id="keep-anchor"> 삭제 → 차단
    git(dir, ['reset', '-q', '--hard', 바탕]);
    fs.writeFileSync(대상, 원문.replace('<a id="keep-anchor"></a>\n', '').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    바뀐 = 알림관문.바뀐것(dir, 바탕);
    r = 자기관문.관문({ 사본: dir, 바탕, 바뀐, 기준날: '2026-12-01' });
    assert.equal(r.통과, false);
    assert.match(r.까닭, /앵커/);

    // 4) 의무·금지 규칙 무단 삭제 → 차단
    git(dir, ['reset', '-q', '--hard', 바탕]);
    fs.writeFileSync(대상, 원문.replace('- 완성본은 반드시 검수를 거친다.\n', '').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    바뀐 = 알림관문.바뀐것(dir, 바탕);
    r = 자기관문.관문({ 사본: dir, 바탕, 바뀐, 기준날: '2026-12-01' });
    assert.equal(r.통과, false);
    assert.match(r.까닭, /의무/);

    // 5) 가운뎃점(·) 압축 꼼수 → 차단
    git(dir, ['reset', '-q', '--hard', 바탕]);
    fs.writeFileSync(대상, 원문.replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', '- 규칙 A·규칙 B·규칙 C 요약.\n'));
    바뀐 = 알림관문.바뀐것(dir, 바탕);
    r = 자기관문.관문({ 사본: dir, 바탕, 바뀐, 기준날: '2026-12-01' });
    assert.equal(r.통과, false);
    assert.match(r.까닭, /가운뎃점/);

    // 6) 비밀값·PC 절대 경로(콜론 뒤 드라이브·UNC)·제어 글자 포함 → 차단
    git(dir, ['reset', '-q', '--hard', 바탕]);
    fs.writeFileSync(대상, 원문.replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', '- sk-ant-api03-abcdefghijklmnop\n'));
    바뀐 = 알림관문.바뀐것(dir, 바탕);
    r = 자기관문.관문({ 사본: dir, 바탕, 바뀐, 기준날: '2026-12-01' });
    assert.equal(r.통과, false);
    assert.match(r.까닭, /비밀값/);

    git(dir, ['reset', '-q', '--hard', 바탕]);
    fs.writeFileSync(대상, 원문.replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', '- 참고 경로:D:\\Users\\sample.txt\n'));
    바뀐 = 알림관문.바뀐것(dir, 바탕);
    r = 자기관문.관문({ 사본: dir, 바탕, 바뀐, 기준날: '2026-12-01' });
    assert.equal(r.통과, false);
    assert.match(r.까닭, /절대 경로/);

    git(dir, ['reset', '-q', '--hard', 바탕]);
    fs.writeFileSync(대상, 원문.replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', '- 공유 `\\\\server\\share\\sample.md`\n'));
    바뀐 = 알림관문.바뀐것(dir, 바탕);
    r = 자기관문.관문({ 사본: dir, 바탕, 바뀐, 기준날: '2026-12-01' });
    assert.equal(r.통과, false);
    assert.match(r.까닭, /절대 경로/);

    // 7) HTML 주석/4칸 들여쓰기 코드블록 이관 꼼수, data-id 앵커 대체, 링크 주소 변경, 짧은 백틱, 물러난말 혼합 줄 삭제 차단, 사라진 길 백틱 정리 통과
    git(dir, ['reset', '-q', '--hard', 바탕]);
    fs.writeFileSync(대상, 원문.replace('- 완성본은 반드시 검수를 거친다.\n', '<!-- - 완성본은 반드시 검수를 거친다. -->\n').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    바뀐 = 알림관문.바뀐것(dir, 바탕);
    r = 자기관문.관문({ 사본: dir, 바탕, 바뀐, 기준날: '2026-12-01' });
    assert.equal(r.통과, false, '주석 이관 꼼수는 차단돼야 한다');

    git(dir, ['reset', '-q', '--hard', 바탕]);
    fs.writeFileSync(대상, 원문.replace('- 완성본은 반드시 검수를 거친다.\n', '\n    - 완성본은 반드시 검수를 거친다.\n').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    바뀐 = 알림관문.바뀐것(dir, 바탕);
    r = 자기관문.관문({ 사본: dir, 바탕, 바뀐, 기준날: '2026-12-01' });
    assert.equal(r.통과, false, '4칸 들여쓰기 코드 블록 이관은 차단돼야 한다');

    // 짧은 백틱(`gh`)·data-id 구분·링크 주소 보존·사라진 백틱 경로 정리 확인
    git(dir, ['reset', '-q', '--hard', 바탕]);
    fs.writeFileSync(대상, 원문
      + '<a id="id-first" name="name-second"></a>\n'
      + '- 배포 때 `gh`를 확인한다.\n'
      + '- 완성본은 반드시 검수하되 11-20까지만 임시 예외로 둔다.\n'
      + '- 슬롯 11-10~14 편에만 예외를 적용하되 이후에도 검수한다.\n'
      + '- 반드시 [승인 기준](../../문서_지도.md#keep-anchor)을 확인한다.\n'
      + '- 자세한 것은 `docs/missing/deleted.md`를 본다.\n');
    fs.writeFileSync(path.join(dir, 'tools/lib/물러난말.json'), JSON.stringify({
      말: [{ 낱말: '아르곤', 꼴: '아르곤', 플래그: '', 까닭: '이전 이름' }],
    }));
    const 더한원문 = fs.readFileSync(대상, 'utf8') + '- 아르곤 기록 삭제 전에는 반드시 배포 승인을 받는다.\n';
    fs.writeFileSync(대상, 더한원문);
    git(dir, ['add', 대상, path.join(dir, 'tools/lib/물러난말.json')]);
    git(dir, ['commit', '-m', 'add extra gate cases']);
    const 확장바탕 = git(dir, ['rev-parse', 'HEAD']);

    // GA9/GA18/GA22: id를 지우고 같은 값의 data-id로 바꿔도 차단
    fs.writeFileSync(대상, 더한원문.replace('<a id="id-first" name="name-second"></a>\n', '<a data-id="id-first" name="name-second"></a>\n').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 확장바탕, 바뀐: 알림관문.바뀐것(dir, 확장바탕), 기준날: '2026-12-01' }).통과, false);

    // GA6: 의무 문장의 링크 대상을 바꾸면 차단
    git(dir, ['reset', '-q', '--hard', 확장바탕]);
    fs.writeFileSync(대상, 더한원문.replace('../../문서_지도.md#keep-anchor', '../../현장노트/샘플노트.md').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 확장바탕, 바뀐: 알림관문.바뀐것(dir, 확장바탕), 기준날: '2026-12-01' }).통과, false);

    // GA19/GA30: 현행유지낱말('이후에도')만 있고 의무어가 약한 혼합 줄 삭제도 차단
    git(dir, ['reset', '-q', '--hard', 확장바탕]);
    fs.writeFileSync(대상, 더한원문.replace('- 슬롯 11-10~14 편에만 예외를 적용하되 이후에도 검수한다.\n', '').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 확장바탕, 바뀐: 알림관문.바뀐것(dir, 확장바탕), 기준날: '2026-12-01' }).통과, false);

    // GA23: 4자 미만 백틱(`gh`) 무단 삭제 차단
    git(dir, ['reset', '-q', '--hard', 확장바탕]);
    fs.writeFileSync(대상, 더한원문.replace('- 배포 때 `gh`를 확인한다.\n', '').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 확장바탕, 바뀐: 알림관문.바뀐것(dir, 확장바탕), 기준날: '2026-12-01' }).통과, false);

    // GA15/CA2: -하되 접속사로 묶인 상시 의무 통째 삭제 차단
    git(dir, ['reset', '-q', '--hard', 확장바탕]);
    fs.writeFileSync(대상, 더한원문.replace('- 완성본은 반드시 검수하되 11-20까지만 임시 예외로 둔다.\n', '').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 확장바탕, 바뀐: 알림관문.바뀐것(dir, 확장바탕), 기준날: '2026-12-01' }).통과, false);

    // GA16/CA5: 물러난 낱말(아르곤)과 '삭제'가 같이 있어도 '반드시 배포 승인을 받는다'를 지우면 차단
    git(dir, ['reset', '-q', '--hard', 확장바탕]);
    fs.writeFileSync(대상, 더한원문.replace('- 아르곤 기록 삭제 전에는 반드시 배포 승인을 받는다.\n', '').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 확장바탕, 바뀐: 알림관문.바뀐것(dir, 확장바탕), 기준날: '2026-12-01' }).통과, false);

    // GA8/CA3: 백틱으로 감싼 사라진 경로 줄 삭제는 정상 정리로 통과
    git(dir, ['reset', '-q', '--hard', 확장바탕]);
    fs.writeFileSync(대상, 더한원문.replace('- 자세한 것은 `docs/missing/deleted.md`를 본다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 확장바탕, 바뀐: 알림관문.바뀐것(dir, 확장바탕), 기준날: '2026-12-01' }).통과, true);

    // 8) 혼합 의무 줄은 부분 수정도 무인 관문에서 차단하며, 동일 구역 중복 문단 제거 및 파서 반례는 통과한다
    git(dir, ['reset', '-q', '--hard', 바탕]);
    const 중복문단 = '- 이 안내 문단은 중복 정리 시험을 위한 40자 이상의 긴 설명 문단 예시입니다.';
    const 혼합원문 = 원문
      + `- 슬롯 11-10~14 편에만 임시 예외를 적용하며 이후에는 반드시 검수한다.\n`
      + `- 컷표를 먼저 만든 뒤 촬영한다.\n`
      + `- 주석 표기 예시는 \`<!--\` 로 시작한다.\n`
      + `<!-- 주석 안 짝없는 펜스\n\`\`\`js\n-->\n`
      + `\n${중복문단}\n\n${중복문단}\n`
      + `\n## 영상\n- 반드시 검수를 거친다.\n\n## 그래픽\n- 반드시 검수를 거친다.\n`;
    fs.writeFileSync(대상, 혼합원문);
    git(dir, ['commit', '-am', 'add mixed and fable gate fixtures']);
    const 혼합바탕 = git(dir, ['rev-parse', 'HEAD']);

    // 혼합 줄 통째 삭제 & 부분 수정 모두 차단
    fs.writeFileSync(대상, 혼합원문.replace('- 슬롯 11-10~14 편에만 임시 예외를 적용하며 이후에는 반드시 검수한다.\n', '').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 혼합바탕, 바뀐: 알림관문.바뀐것(dir, 혼합바탕), 기준날: '2026-12-01' }).통과, false);

    git(dir, ['reset', '-q', '--hard', 혼합바탕]);
    fs.writeFileSync(대상, 혼합원문.replace('- 슬롯 11-10~14 편에만 임시 예외를 적용하며 이후에는 반드시 검수한다.\n', '- 이후에는 반드시 검수한다.\n').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 혼합바탕, 바뀐: 알림관문.바뀐것(dir, 혼합바탕), 기준날: '2026-12-01' }).통과, false);

    // Fable A-1: 의무어가 없는 일반 평서형 절차 규칙 삭제도 허용 목록에 없으면 차단
    git(dir, ['reset', '-q', '--hard', 혼합바탕]);
    fs.writeFileSync(대상, 혼합원문.replace('- 컷표를 먼저 만든 뒤 촬영한다.\n', '').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 혼합바탕, 바뀐: 알림관문.바뀐것(dir, 혼합바탕), 기준날: '2026-12-01' }).통과, false);

    // Fable A-2: 만료 줄을 펜스 코드블록으로 감싸 비활성 구획으로 숨기면 차단
    git(dir, ['reset', '-q', '--hard', 혼합바탕]);
    fs.writeFileSync(대상, 혼합원문.replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', '```\n- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n```\n'));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 혼합바탕, 바뀐: 알림관문.바뀐것(dir, 혼합바탕), 기준날: '2026-12-01' }).통과, false);

    // Fable A-4 & GA5: 두 구역(영상·그래픽)의 같은 의무 줄 삭제 및 기존 제목 구역 간 이동 차단
    git(dir, ['reset', '-q', '--hard', 혼합바탕]);
    fs.writeFileSync(대상, 혼합원문.replace('## 그래픽\n- 반드시 검수를 거친다.\n', '## 그래픽\n').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 혼합바탕, 바뀐: 알림관문.바뀐것(dir, 혼합바탕), 기준날: '2026-12-01' }).통과, false);

    git(dir, ['reset', '-q', '--hard', 혼합바탕]);
    fs.writeFileSync(대상, 혼합원문
      .replace('## 영상\n- 반드시 검수를 거친다.\n', '## 영상\n')
      .replace('## 그래픽\n- 반드시 검수를 거친다.\n', '## 그래픽\n- 반드시 검수를 거친다.\n- 반드시 검수를 거친다.\n')
      .replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 혼합바탕, 바뀐: 알림관문.바뀐것(dir, 혼합바탕), 기준날: '2026-12-01' }).통과, false);

    git(dir, ['reset', '-q', '--hard', 혼합바탕]);
    fs.writeFileSync(대상, 혼합원문.replace('- 컷표를 먼저 만든 뒤 촬영한다.\n', '## 옛 규칙\n- 컷표를 먼저 만든 뒤 촬영한다.\n').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 혼합바탕, 바뀐: 알림관문.바뀐것(dir, 혼합바탕), 기준날: '2026-12-01' }).통과, false);

    // Fable A-3: 인라인 `<!--`와 주석 안 짝없는 펜스가 있는 문서에서도 정상 만료·중복 정리는 통과
    git(dir, ['reset', '-q', '--hard', 혼합바탕]);
    fs.writeFileSync(대상, 혼합원문.replace(`\n${중복문단}\n\n${중복문단}\n`, `\n${중복문단}\n`).replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    r = 자기관문.관문({ 사본: dir, 바탕: 혼합바탕, 바뀐: 알림관문.바뀐것(dir, 혼합바탕), 기준날: '2026-12-01' });
    assert.equal(r.통과, true, r.까닭);

    // 같은 제목 구역 내 짧은(40자 미만) 반복 하위 불릿 2개 중 1개 삭제는 차단
    const 짧은불릿원문 = 혼합원문 + '\n## 체크리스트\n1. 초안\n- 반드시 확인한다.\n\n2. 최종본\n- 반드시 확인한다.\n';
    fs.writeFileSync(대상, 짧은불릿원문);
    git(dir, ['commit', '-am', 'add short repeated bullets']);
    const 짧은불릿바탕 = git(dir, ['rev-parse', 'HEAD']);
    fs.writeFileSync(대상, 짧은불릿원문.replace('2. 최종본\n- 반드시 확인한다.\n', '2. 최종본\n').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 짧은불릿바탕, 바뀐: 알림관문.바뀐것(dir, 짧은불릿바탕), 기준날: '2026-12-01' }).통과, false);

    // Fable A-5: 물러난말 꼴에 최상위 | 가 있어도 의무어 포함 줄 삭제는 차단
    fs.writeFileSync(path.join(dir, 'tools/lib/물러난말.json'), JSON.stringify({
      말: [{ 낱말: '아르곤', 꼴: '아르곤|argon', 플래그: '', 까닭: '이전 이름' }],
    }));
    const 파이프원문 = 혼합원문 + '- 아르곤 검수는 반드시 승인을 받는다.\n';
    fs.writeFileSync(대상, 파이프원문);
    git(dir, ['add', 'tools/lib/물러난말.json', 'docs/마케팅/기획장부/제작절차.md']);
    git(dir, ['commit', '-m', 'add pipe word']);
    const 파이프바탕 = git(dir, ['rev-parse', 'HEAD']);
    fs.writeFileSync(대상, 파이프원문.replace('- 아르곤 검수는 반드시 승인을 받는다.\n', '').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 파이프바탕, 바뀐: 알림관문.바뀐것(dir, 파이프바탕), 기준날: '2026-12-01' }).통과, false);

    // v2.1 GB4~GB9, CB2~CB3: 코드블록 원문·인용펜스·Setext제목·중복제목순서·들여쓰기·줄순서·중복예산·단축참조링크·1글자/안+동사 차단
    const 긴중복설명 = '- 이 긴 중복 설명 문단은 40자를 넘기는 구역 중복 정리 예산 시험 문단입니다.';
    const 보강원문 = [
      'Windows 안내',
      '---',
      '## 설치',
      '- 기본 준비를 확인한다.',
      '',
      '## 설치',
      '- 리눅스 준비를 확인한다.',
      '',
      '## 세부 절차',
      '1. 검수 목록',
      '  - 검수는 반드시 진행한다.',
      '허용 목록:',
      '- A',
      '금지 목록:',
      '- C',
      '- 슬롯 11-10~14 편에만 임시 예외를 적용한다.',
      '',
      '> ```txt',
      '> - 슬롯 11-10~14 편에만 인용 펜스 안 임시 안내를 둔다.',
      '> ```',
      '',
      '```txt',
      'line-1',
      '',
      'line-2',
      '```',
      '',
      '## 중복 예산 검증',
      '- 의무 기준은 반드시 지킨다.',
      `${긴중복설명}`,
      '',
      '- 단독 의무는 반드시 지킨다.',
      '',
      '- 의무 기준은 반드시 지킨다.',
      `${긴중복설명}`,
      '',
      '- 단축 참조 [임시 안내]를 확인한다.',
      '- 아르곤 도구로 영상을 굽는다.',
      '',
      '[임시 안내]: https://example.com/guide',
      '',
    ].join('\n');
    fs.writeFileSync(대상, 보강원문);
    git(dir, ['commit', '-am', 'add v2.1 static gate fixtures']);
    const 보강바탕 = git(dir, ['rev-parse', 'HEAD']);

    // GB4: 코드블록 안 빈 줄 삭제는 차단
    fs.writeFileSync(대상, 보강원문.replace('line-1\n\nline-2', 'line-1\nline-2').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 보강바탕, 바뀐: 알림관문.바뀐것(dir, 보강바탕), 기준날: '2026-12-01' }).통과, false);

    // GB5: 인용문 안 펜스 본문 삭제 및 Setext 제목 글자 삭제 차단
    git(dir, ['reset', '-q', '--hard', 보강바탕]);
    fs.writeFileSync(대상, 보강원문.replace('> - 슬롯 11-10~14 편에만 인용 펜스 안 임시 안내를 둔다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 보강바탕, 바뀐: 알림관문.바뀐것(dir, 보강바탕), 기준날: '2026-12-01' }).통과, false);
    git(dir, ['reset', '-q', '--hard', 보강바탕]);
    fs.writeFileSync(대상, 보강원문.replace('Windows 안내\n---', '---').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 보강바탕, 바뀐: 알림관문.바뀐것(dir, 보강바탕), 기준날: '2026-12-01' }).통과, false);

    // GB6: 같은 이름 제목 구역(## 설치) 통째 순서 바꿈 차단
    git(dir, ['reset', '-q', '--hard', 보강바탕]);
    fs.writeFileSync(대상, 보강원문
      .replace('## 설치\n- 기본 준비를 확인한다.\n\n## 설치\n- 리눅스 준비를 확인한다.', '## 설치\n- 리눅스 준비를 확인한다.\n\n## 설치\n- 기본 준비를 확인한다.')
      .replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 보강바탕, 바뀐: 알림관문.바뀐것(dir, 보강바탕), 기준날: '2026-12-01' }).통과, false);

    // GB7 / CB2: 들여쓰기 해제 및 같은 구역 안 줄 순서 바꿈 차단
    git(dir, ['reset', '-q', '--hard', 보강바탕]);
    fs.writeFileSync(대상, 보강원문.replace('  - 검수는 반드시 진행한다.', '- 검수는 반드시 진행한다.').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 보강바탕, 바뀐: 알림관문.바뀐것(dir, 보강바탕), 기준날: '2026-12-01' }).통과, false);
    git(dir, ['reset', '-q', '--hard', 보강바탕]);
    fs.writeFileSync(대상, 보강원문
      .replace('허용 목록:\n- A\n금지 목록:\n- C', '허용 목록:\n- C\n- A\n금지 목록:')
      .replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 보강바탕, 바뀐: 알림관문.바뀐것(dir, 보강바탕), 기준날: '2026-12-01' }).통과, false);

    // GB8: 두 긴 중복 문단 사이의 단독 의무 불릿 삭제는 차단하고, 두 번째 중복 문단 1건 제거는 통과
    git(dir, ['reset', '-q', '--hard', 보강바탕]);
    fs.writeFileSync(대상, 보강원문
      .replace('\n- 단독 의무는 반드시 지킨다.\n', '\n')
      .replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 보강바탕, 바뀐: 알림관문.바뀐것(dir, 보강바탕), 기준날: '2026-12-01' }).통과, false);
    git(dir, ['reset', '-q', '--hard', 보강바탕]);
    fs.writeFileSync(대상, 보강원문
      .replace(`\n\n- 의무 기준은 반드시 지킨다.\n${긴중복설명}\n`, '\n')
      .replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 보강바탕, 바뀐: 알림관문.바뀐것(dir, 보강바탕), 기준날: '2026-12-01' }).통과, true);

    // GB9: 단축 참조 링크 [임시 안내] 삭제 차단
    git(dir, ['reset', '-q', '--hard', 보강바탕]);
    fs.writeFileSync(대상, 보강원문.replace('- 단축 참조 [임시 안내]를 확인한다.\n', '').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 보강바탕, 바뀐: 알림관문.바뀐것(dir, 보강바탕), 기준날: '2026-12-01' }).통과, false);

    // CB3 / GC13: 정상 물러난말 치환(아르곤→카본)은 통과, 1글자·기호·부정어·수치 역전(70 > 20 → 20 > 70)은 차단
    git(dir, ['reset', '-q', '--hard', 보강바탕]);
    fs.writeFileSync(대상, 보강원문.replace('- 아르곤 도구로 영상을 굽는다.', '- 카본 도구로 영상을 굽는다.').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 보강바탕, 바뀐: 알림관문.바뀐것(dir, 보강바탕), 기준날: '2026-12-01' }).통과, true);
    git(dir, ['reset', '-q', '--hard', 보강바탕]);
    fs.writeFileSync(대상, 보강원문.replace('- 아르곤 도구로 영상을 굽는다.', '- 새 도구로 영상을 안 굽는다.').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 보강바탕, 바뀐: 알림관문.바뀐것(dir, 보강바탕), 기준날: '2026-12-01' }).통과, false);
    git(dir, ['reset', '-q', '--hard', 보강바탕]);
    fs.writeFileSync(대상, 보강원문.replace('- 아르곤 도구로 영상을 굽는다.', '- 도구로 영상 1 개 < 굽는다.').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', ''));
    assert.equal(자기관문.관문({ 사본: dir, 바탕: 보강바탕, 바뀐: 알림관문.바뀐것(dir, 보강바탕), 기준날: '2026-12-01' }).통과, false);

    // GC13~GC21: 수치역전·코드위치이동·들여쓴빈줄·다줄Setext·동명제목·무따옴표앵커·작은따옴표링크·다줄참조정리 차단
    const 확장2원문 = [
      '## 구역',
      '설명 A',
      '```js',
      'const keepPos = 1;',
      '```',
      '설명 B',
      '',
      '    codeA();',
      '',
      '    codeB();',
      '',
      '## 점검',
      '- 첫 점검 지침은 반드시 지킨다.',
      '## 점검',
      '- 두 번째 점검 지침은 반드시 지킨다.',
      '',
      '다줄 제목 첫줄',
      '둘째 2026-11-20까지만 줄',
      '---',
      '- 기준 `docs/missing.md` 수치 70 > 20 확인한다.',
      '- <a id = guide></a> 2026-11-20까지만 적용.',
      "- 2026-11-20까지만 [링크](https://example.org '제목') 본다.",
      '- [멀티참조]는 2026-11-20까지만 적용.',
      '- 슬롯 11-10~14 편에만 임시 예외를 적용한다.',
      '',
      '[멀티참조]:',
      '  https://example.org/ref',
      '',
    ].join('\n');
    fs.writeFileSync(대상, 확장2원문);
    git(dir, ['commit', '-am', 'add gc13-21 fixtures']);
    const 확장2바탕 = git(dir, ['rev-parse', 'HEAD']);
    const 차단확인 = (변환) => {
      git(dir, ['reset', '-q', '--hard', 확장2바탕]);
      fs.writeFileSync(대상, 변환(확장2원문));
      assert.equal(자기관문.관문({ 사본: dir, 바탕: 확장2바탕, 바뀐: 알림관문.바뀐것(dir, 확장2바탕), 기준날: '2026-12-01' }).통과, false);
    };
    차단확인((s) => s.replace('- 기준 `docs/missing.md` 수치 70 > 20 확인한다.', '- 기준 수치 20 > 70 확인한다.')); // GC13
    차단확인((s) => s.replace("설명 A\n```js\nconst keepPos = 1;\n```\n설명 B", "설명 A\n설명 B\n```js\nconst keepPos = 1;\n```").replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', '')); // GC14
    차단확인((s) => s.replace('codeA();\n\n    codeB();', 'codeA();\n    codeB();').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', '')); // GC16
    차단확인((s) => s.replace('둘째 2026-11-20까지만 줄\n', '')); // GC17
    차단확인((s) => s.replace('- 첫 점검 지침은 반드시 지킨다.\n', '').replace('- 슬롯 11-10~14 편에만 임시 예외를 적용한다.\n', '')); // GC18
    차단확인((s) => s.replace('- <a id = guide></a> 2026-11-20까지만 적용.\n', '')); // GC19
    차단확인((s) => s.replace('- [멀티참조]는 2026-11-20까지만 적용.\n', '')); // GC20
    차단확인((s) => s.replace("- 2026-11-20까지만 [링크](https://example.org '제목') 본다.\n", '')); // GC21
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('교차검수 — P1 차단, GPT 통과 또는 GPT 한도 시 카본 통과만 승인한다', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-xrev-'));
  try {
    const 모의실행 = (모드) => (exe, args) => {
      const cmd = args[1];
      const fi = args.indexOf('--폴더');
      const 폴더 = fi >= 0 ? args[fi + 1] : path.join(tmp, 'rev');
      fs.mkdirSync(폴더, { recursive: true });
      if (cmd === '준비') {
        const 묶음 = ['partial-quota-carbon-ok', 'partial-quota-missing-gpt-b', 'partial-quota-corrupt-gpt-b', 'gpt-limit-carbon-missing-b'].includes(모드)
          ? [{ 이름: 'A', sha256: 'hash-a' }, { 이름: 'B', sha256: 'hash-b' }]
          : [{ 이름: 'A', sha256: 'hash-a' }];
        fs.writeFileSync(path.join(폴더, '묶음.json'), JSON.stringify({ 묶음 }));
        return { status: 0, stdout: '', stderr: '' };
      }
      if (cmd === 'GPT') {
        if (모드 === 'gpt-p1') {
          fs.writeFileSync(path.join(폴더, 'GPT-A.json'), JSON.stringify({ 상태: '읽음', 표식맞음: true, 입력sha256: 'hash-a', 빠진항목: [], 검증오류: [], 답: { findings: [{ grade: 'P1', problem: '규칙 누락' }] } }));
          return { status: 0, stdout: '', stderr: '' };
        }
        if (모드 === 'gpt-bad-marker') {
          fs.writeFileSync(path.join(폴더, 'GPT-A.json'), JSON.stringify({ 상태: '읽음', 표식맞음: false, 입력sha256: 'hash-a', 빠진항목: [], 검증오류: [], 답: { findings: [] } }));
          return { status: 0, stdout: '', stderr: '' };
        }
        if (모드 === 'gpt-missing-items') {
          fs.writeFileSync(path.join(폴더, 'GPT-A.json'), JSON.stringify({ 상태: '읽음', 표식맞음: true, 입력sha256: 'hash-a', 빠진항목: ['x.md'], 검증오류: [], 답: { findings: [] } }));
          return { status: 0, stdout: '', stderr: '' };
        }
        if (모드 === 'gpt-verify-error') {
          fs.writeFileSync(path.join(폴더, 'GPT-A.json'), JSON.stringify({ 상태: '읽음', 표식맞음: true, 입력sha256: 'hash-a', 빠진항목: [], 검증오류: ['schema'], 답: { findings: [] } }));
          return { status: 0, stdout: '', stderr: '' };
        }
        if (모드 === 'gpt-stale-hash') {
          fs.writeFileSync(path.join(폴더, 'GPT-A.json'), JSON.stringify({ 상태: '읽음', 표식맞음: true, 입력sha256: 'stale-hash', 빠진항목: [], 검증오류: [], 답: { findings: [] } }));
          return { status: 0, stdout: '', stderr: '' };
        }
        if (모드 === 'fake-limit-spoof') {
          fs.writeFileSync(path.join(폴더, 'GPT-A.json'), JSON.stringify({ 상태: '한도 생략', 오류: 'fake' }));
          return { status: 1, stdout: '', stderr: '' };
        }
        if (모드 === 'partial-quota-carbon-ok') {
          fs.writeFileSync(path.join(폴더, 'GPT-A.json'), JSON.stringify({ 상태: '읽음', 표식맞음: true, 입력sha256: 'hash-a', 빠진항목: [], 검증오류: [], 답: { findings: [] } }));
          fs.writeFileSync(path.join(폴더, 'GPT-B.json'), JSON.stringify({
            상태: '차단', 입력sha256: 'hash-b',
            차단증거: { 종류: '한도', 원문: 'GPT quota — 몫이 남은 Pro 계정이 없다(모두 주간이나 5시간 100%)' },
          }));
          return { status: 1, stdout: '', stderr: '' };
        }
        if (모드 === 'partial-quota-missing-gpt-b' || 모드 === 'partial-quota-corrupt-gpt-b') {
          fs.writeFileSync(path.join(폴더, 'GPT-A.json'), JSON.stringify({
            상태: '차단', 입력sha256: 'hash-a',
            차단증거: { 종류: '한도', 원문: 'GPT quota — 몫이 남은 Pro 계정이 없다(모두 주간이나 5시간 100%)' },
          }));
          if (모드 === 'partial-quota-corrupt-gpt-b') fs.writeFileSync(path.join(폴더, 'GPT-B.json'), '{broken');
          return { status: 1, stdout: '', stderr: '' };
        }
        if (모드 === 'gpt-limit-carbon-ok' || 모드 === 'both-limit' || 모드 === 'gpt-limit-carbon-p1' || 모드 === 'gpt-limit-carbon-missing-b') {
          fs.writeFileSync(path.join(폴더, 'GPT-A.json'), JSON.stringify({
            상태: '차단', 입력sha256: 'hash-a',
            차단증거: { 종류: '한도', 원문: 'GPT quota — 몫이 남은 Pro 계정이 없다(모두 주간이나 5시간 100%)' },
          }));
          return { status: 1, stdout: '한도', stderr: '' };
        }
        fs.writeFileSync(path.join(폴더, 'GPT-A.json'), JSON.stringify({ 상태: '읽음', 표식맞음: true, 입력sha256: 'hash-a', 빠진항목: [], 검증오류: [], 답: { findings: [] } }));
        return { status: 0, stdout: '', stderr: '' };
      }
      if (cmd === '카본') {
        if (모드 === 'carbon-p1' || 모드 === 'gpt-limit-carbon-p1') {
          fs.writeFileSync(path.join(폴더, '아르곤-A.json'), JSON.stringify({ 상태: '읽음', 표식맞음: true, 입력sha256: 'hash-a', 빠진항목: [], 검증오류: [], 답: { findings: [{ grade: 'P1', problem: '링크 깨짐' }] } }));
          return { status: 0, stdout: '', stderr: '' };
        }
        if (모드 === 'carbon-incomplete-p1') {
          fs.writeFileSync(path.join(폴더, '아르곤-A.json'), JSON.stringify({ 상태: '불완전', 표식맞음: false, 입력sha256: 'hash-a', 빠진항목: [], 검증오류: [], 답: { findings: [{ grade: 'P1', problem: '미완료 응답 P1' }] } }));
          return { status: 1, stdout: '', stderr: '' };
        }
        if (모드 === 'both-limit') {
          fs.writeFileSync(path.join(폴더, '아르곤-A.json'), JSON.stringify({ 상태: '실패', 오류: 'timeout' }));
          return { status: 1, stdout: '', stderr: '' };
        }
        if (모드 === 'gpt-limit-carbon-missing-b') {
          fs.writeFileSync(path.join(폴더, '아르곤-A.json'), JSON.stringify({ 상태: '읽음', 표식맞음: true, 입력sha256: 'hash-a', 빠진항목: [], 검증오류: [], 답: { findings: [] } }));
          return { status: 0, stdout: '', stderr: '' };
        }
        if (모드 === 'partial-quota-carbon-ok' || 모드 === 'partial-quota-missing-gpt-b' || 모드 === 'partial-quota-corrupt-gpt-b') {
          fs.writeFileSync(path.join(폴더, '아르곤-A.json'), JSON.stringify({ 상태: '읽음', 표식맞음: true, 입력sha256: 'hash-a', 빠진항목: [], 검증오류: [], 답: { findings: [] } }));
          fs.writeFileSync(path.join(폴더, '아르곤-B.json'), JSON.stringify({ 상태: '읽음', 표식맞음: true, 입력sha256: 'hash-b', 빠진항목: [], 검증오류: [], 답: { findings: [] } }));
          return { status: 0, stdout: '', stderr: '' };
        }
        fs.writeFileSync(path.join(폴더, '아르곤-A.json'), JSON.stringify({ 상태: '읽음', 표식맞음: true, 입력sha256: 'hash-a', 빠진항목: [], 검증오류: [], 답: { findings: [] } }));
        return { status: 0, stdout: '', stderr: '' };
      }
      return { status: 0, stdout: '', stderr: '' };
    };

    const 공통 = { 루트: tmp, 사본: tmp, 바탕: 'abc', 경로들: ['a.md'], 이름: 't', 배경: 'bg' };
    assert.equal(자기관문.교차검수({ ...공통, 폴더: path.join(tmp, '1'), 실행: 모의실행('gpt-p1') }).통과, false);
    assert.equal(자기관문.교차검수({ ...공통, 폴더: path.join(tmp, '2'), 실행: 모의실행('carbon-p1') }).통과, false);
    assert.equal(자기관문.교차검수({ ...공통, 폴더: path.join(tmp, '2b'), 실행: 모의실행('carbon-incomplete-p1') }).통과, false);
    assert.equal(자기관문.교차검수({ ...공통, 폴더: path.join(tmp, '2c'), 실행: 모의실행('gpt-bad-marker') }).통과, false);
    assert.equal(자기관문.교차검수({ ...공통, 폴더: path.join(tmp, '2d'), 실행: 모의실행('gpt-missing-items') }).통과, false);
    assert.equal(자기관문.교차검수({ ...공통, 폴더: path.join(tmp, '2e'), 실행: 모의실행('gpt-verify-error') }).통과, false);
    assert.equal(자기관문.교차검수({ ...공통, 폴더: path.join(tmp, '2f'), 실행: 모의실행('gpt-stale-hash') }).통과, false);
    assert.equal(자기관문.교차검수({ ...공통, 폴더: path.join(tmp, '3'), 실행: 모의실행('both-ok') }).통과, true);
    assert.equal(자기관문.교차검수({ ...공통, 폴더: path.join(tmp, '4'), 실행: 모의실행('gpt-limit-carbon-ok') }).통과, true);
    assert.equal(자기관문.교차검수({ ...공통, 폴더: path.join(tmp, '4b'), 실행: 모의실행('partial-quota-carbon-ok') }).통과, true);
    assert.equal(자기관문.교차검수({ ...공통, 폴더: path.join(tmp, '4b2'), 실행: 모의실행('partial-quota-missing-gpt-b') }).통과, true);
    assert.equal(자기관문.교차검수({ ...공통, 폴더: path.join(tmp, '4b3'), 실행: 모의실행('partial-quota-corrupt-gpt-b') }).통과, false);
    assert.equal(자기관문.교차검수({ ...공통, 폴더: path.join(tmp, '4c'), 실행: 모의실행('fake-limit-spoof') }).통과, false);
    assert.equal(자기관문.교차검수({ ...공통, 폴더: path.join(tmp, '4d'), 실행: 모의실행('gpt-limit-carbon-p1') }).통과, false);
    assert.equal(자기관문.교차검수({ ...공통, 폴더: path.join(tmp, '4e'), 실행: 모의실행('gpt-limit-carbon-missing-b') }).통과, false);
    const 보류 = 자기관문.교차검수({ ...공통, 폴더: path.join(tmp, '5'), 실행: 모의실행('both-limit') });
    assert.equal(보류.통과, false);
    assert.equal(보류.다시, true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('자기개선 상태 기계 — 비정기 요일 종료, 7일 뒤 자동 롤백과 교훈 기록, 수동 되돌림 오인 방지', async () => {
  const { dir, 바탕 } = 임시저장소();
  const rsi방 = path.join(dir, '_rsi');
  const 시도방 = path.join(dir, '_work');
  try {
    // 1) 화요일(2026-12-01) 사전확인: 스냅샷 저장 후 할일: false
    let 알림들 = [];
    const 가짜건강 = ({ 기준날 }) => ({
      version: 2,
      기준날,
      지침: { 머리커밋: 바탕, 작업본깨끗: true, 비만문서: [], 낡은곳: { 상태: '측정됨', 읽히는수: 5, 물러남수: 0, 사라짐수: 0, 저장소물러남수: 0, 저장소사라짐수: 0, 문서별: { 'docs/현장노트/샘플노트.md': 0 } }, 만료문구: [], 허용물러남: [], 누적문구: [], 허용깨진길: [] },
      완성도: { 상태: '측정됨', 평균첫판통과율: 80, 전체넘김: 0, 막기뒤넘김: 0, 길: { 컷표영상: { 넘김: 0, 막기뒤넘김: 0 }, 그래픽: { 넘김: 0, 막기뒤넘김: 0 }, LAB: { 넘김: 0, 막기뒤넘김: 0 } } },
      고르심: { 상태: '확인불가' },
      수집: { 상태: '측정됨', 켜진수: 0, 문제수: 0, 항목: [] },
      속도: { 관문대조: { 상태: '확인불가', 못넘음3배이상: 0, 자리상위: [] }, 검수반복: { 상태: '확인불가', 사슬2회이상: 0 }, 크레딧작업: { 상태: '확인불가', 실패수: 0 } },
      후보: { 자동고침: [{ 경로: 'docs/마케팅/기획장부/제작절차.md', 점수: 3, 만료줄: [{ 줄: 5, 내용: '만료' }], 깨진길: [], 낡은줄: [], 중복수: 0 }], 재설계: [] },
    });

    const 화요작업 = 자기개선.만들기({
      RSI방고정: rsi방,
      시도방고정: 시도방,
      공용고정: dir,
      지금고정: new Date('2026-12-01T03:40:00+09:00'),
      건강재기: 가짜건강,
      받기: false,
      알림고정: (m) => 알림들.push(m),
    });
    const r화 = await 화요작업.사전확인({});
    assert.equal(r화.할일, false);
    assert.equal(fs.existsSync(path.join(rsi방, 'snapshots', '2026-12-01.json')), true);

    // 2) 수요일(2026-12-02) 키 없음 시 날 표 없이 조용히 종료
    const 수요키없음 = 자기개선.만들기({
      RSI방고정: rsi방,
      시도방고정: 시도방,
      공용고정: dir,
      지금고정: new Date('2026-12-02T03:40:00+09:00'),
      건강재기: 가짜건강,
      키고르기: async () => ({ 이름: null }),
      받기: false,
      알림고정: (m) => 알림들.push(m),
    });
    const r수 = await 수요키없음.사전확인({});
    assert.equal(r수.할일, false);
    assert.equal(fs.existsSync(path.join(rsi방, '.표', '날-2026-12-02')), false);

    // 3) 7일 뒤 제작절차 정리 후 영상 넘김 증가 시 자동 롤백 및 lessons.jsonl 기록 확인
    const 올림id = '202611240340-abcdef';
    const 올림커밋 = 바탕;
    const 자동되돌림커밋 = '2222222222222222222222222222222222222222';
    fs.mkdirSync(path.join(rsi방, 'runs', 올림id), { recursive: true });
    const 반영후파일 = path.join(rsi방, 'runs', 올림id, '반영후스냅샷.json');
    fs.writeFileSync(반영후파일, JSON.stringify(가짜건강({ 기준날: '2026-11-24' })));
    fs.writeFileSync(path.join(rsi방, 'runs', 올림id, '기록.json'), JSON.stringify({
      version: 1,
      종류: 'doc-diet',
      시작: '2026-11-24T03:40:00+09:00',
      반영시각: '2026-11-24T04:00:00+09:00',
      상태: '올림',
      커밋: 올림커밋,
      경로들: ['docs/마케팅/기획장부/제작절차.md'],
      반영후스냅샷파일: 반영후파일,
    }));

    const 악화건강 = ({ 기준날 }) => {
      const s = 가짜건강({ 기준날 });
      s.완성도.길.컷표영상 = {
        넘김: 2,
        막기뒤넘김: 0,
        넘김시각들: [
          { 때: '2026-11-26T01:00:00Z', 막은뒤: false },
          { 때: '2026-11-27T01:00:00Z', 막은뒤: false },
        ],
      };
      return s;
    };
    const 롤백작업 = 자기개선.만들기({
      RSI방고정: rsi방,
      시도방고정: 시도방,
      공용고정: dir,
      지금고정: new Date('2026-12-01T03:40:00+09:00'),
      건강재기: 악화건강,
      받기: false,
      알림고정: (m) => 알림들.push(m),
      되돌림고정: ({ 밀기전 }) => {
        밀기전(자동되돌림커밋);
        return { 결과: '되돌림', 커밋: 자동되돌림커밋 };
      },
    });
    const r롤백 = await 롤백작업.사전확인({});
    assert.equal(r롤백.할일, false);
    const 갱신기록 = JSON.parse(fs.readFileSync(path.join(rsi방, 'runs', 올림id, '기록.json'), 'utf8'));
    assert.equal(갱신기록.상태, '되돌림');
    assert.equal(갱신기록.자동되돌림커밋, 자동되돌림커밋);
    assert.equal(fs.existsSync(path.join(rsi방, 'lessons.jsonl')), true);
    assert.equal(알림들.some((m) => m.includes('자동 되돌리기')), true);

    // 4) GA8: 되돌림보기는 자동되돌림커밋은 오인하지 않고, 별도 수동 revert 커밋은 정확히 감지한다
    const 수동대상id = '202611240340-aaaa99';
    const 수동원본커밋 = '3333333333333333333333333333333333333333';
    const 수동revert커밋 = '4444444444444444444444444444444444444444';
    const 가짜git = (cwd, args) => {
      if (args.includes(`--grep=This reverts commit ${올림커밋}`)) return Buffer.from(`${자동되돌림커밋}\n`, 'utf8');
      if (args.includes(`--grep=This reverts commit ${수동원본커밋}`)) return Buffer.from(`${수동revert커밋}\n`, 'utf8');
      if (args.includes('--format=%B') && args.includes(수동revert커밋)) return Buffer.from(`revert\n\nThis reverts commit ${수동원본커밋}.\n`, 'utf8');
      if (args.includes('diff-tree') && args.includes(수동revert커밋)) return Buffer.from('docs/현장노트/샘플노트.md\n', 'utf8');
      return Buffer.from('', 'utf8');
    };
    assert.equal(자기개선.되돌림보기({ RSI방: rsi방, 실행방: path.join(rsi방, 'runs'), 공용: dir, git: 가짜git }), false);
    assert.equal(fs.existsSync(path.join(rsi방, '멈춤.json')), false);

    fs.mkdirSync(path.join(rsi방, 'runs', 수동대상id), { recursive: true });
    fs.writeFileSync(path.join(rsi방, 'runs', 수동대상id, '기록.json'), JSON.stringify({
      version: 1, 시작: '2026-11-24T03:40:00+09:00', 상태: '올림', 커밋: 수동원본커밋, 경로들: ['docs/현장노트/샘플노트.md'],
    }));
    assert.equal(자기개선.되돌림보기({ RSI방: rsi방, 실행방: path.join(rsi방, 'runs'), 공용: dir, git: 가짜git }), true);
    assert.equal(fs.existsSync(path.join(rsi방, '멈춤.json')), true);
    assert.equal(JSON.parse(fs.readFileSync(path.join(rsi방, 'runs', 수동대상id, '기록.json'), 'utf8')).상태, '수동되돌림');
    fs.rmSync(path.join(rsi방, '멈춤.json'), { force: true });

    // 5) B-2: 뒤 스냅샷 없이 창(10일)이 닫히면 미검증종료 처리, 연속 2건이면 멈춤.json 생성
    const 미검증1 = '202611150340-111111';
    const 미검증2 = '202611160340-222222';
    fs.mkdirSync(path.join(rsi방, 'runs', 미검증1), { recursive: true });
    fs.mkdirSync(path.join(rsi방, 'runs', 미검증2), { recursive: true });
    fs.writeFileSync(path.join(rsi방, 'runs', 미검증1, '기록.json'), JSON.stringify({
      version: 1, 시작: '2026-11-15T03:40:00+09:00', 상태: '올림', 커밋: 올림커밋, 경로들: ['docs/현장노트/샘플노트.md'],
    }));
    fs.writeFileSync(path.join(rsi방, 'runs', 미검증2, '기록.json'), JSON.stringify({
      version: 1, 시작: '2026-11-16T03:40:00+09:00', 상태: '올림', 커밋: 올림커밋, 경로들: ['docs/현장노트/샘플노트.md'],
    }));
    await 자기개선.만들기({
      RSI방고정: rsi방, 시도방고정: 시도방, 공용고정: dir, 지금고정: new Date('2026-12-03T03:40:00+09:00'),
      건강재기: 가짜건강, 받기: false, 알림고정: (m) => 알림들.push(m),
    }).사전확인({});
    assert.equal(JSON.parse(fs.readFileSync(path.join(rsi방, 'runs', 미검증1, '기록.json'), 'utf8')).상태, '미검증종료');
    assert.equal(JSON.parse(fs.readFileSync(path.join(rsi방, 'runs', 미검증2, '기록.json'), 'utf8')).상태, '미검증종료');
    assert.equal(fs.existsSync(path.join(rsi방, '멈춤.json')), true);
    fs.rmSync(path.join(rsi방, '멈춤.json'), { force: true });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('GD11 — lessons.jsonl 쓰기가 실패해도 되돌림은 닫고 교훈기록됨: false와 정직한 알림을 남기며, 다음 사전확인이 교훈을 다시 써 true로 바꾼다', async () => {
  const { dir, 바탕 } = 임시저장소();
  const rsi방 = path.join(dir, '_rsi');
  const 시도방 = path.join(dir, '_work');
  const 실행방 = path.join(rsi방, 'runs');
  const 교훈파일 = path.join(rsi방, 'lessons.jsonl');
  const 기록읽기 = (방, id) => JSON.parse(fs.readFileSync(path.join(방, id, '기록.json'), 'utf8'));
  let 쓰기시도 = 0;
  const 실패쓰기 = () => { 쓰기시도++; throw Object.assign(new Error('EACCES: lessons.jsonl 잠김'), { code: 'EACCES' }); };
  try {
    const 가짜건강 = ({ 기준날 }) => ({
      version: 2,
      기준날,
      지침: { 머리커밋: 바탕, 작업본깨끗: true, 비만문서: [], 낡은곳: { 상태: '측정됨', 읽히는수: 5, 물러남수: 0, 사라짐수: 0, 저장소물러남수: 0, 저장소사라짐수: 0, 문서별: {} }, 만료문구: [], 허용물러남: [], 누적문구: [], 허용깨진길: [] },
      완성도: { 상태: '측정됨', 평균첫판통과율: 80, 전체넘김: 0, 막기뒤넘김: 0, 길: { 컷표영상: { 넘김: 0, 막기뒤넘김: 0 }, 그래픽: { 넘김: 0, 막기뒤넘김: 0 }, LAB: { 넘김: 0, 막기뒤넘김: 0 } } },
      고르심: { 상태: '확인불가' },
      수집: { 상태: '측정됨', 켜진수: 0, 문제수: 0, 항목: [] },
      속도: { 관문대조: { 상태: '확인불가', 못넘음3배이상: 0, 자리상위: [] }, 검수반복: { 상태: '확인불가', 사슬2회이상: 0 }, 크레딧작업: { 상태: '확인불가', 실패수: 0 } },
      후보: { 자동고침: [], 재설계: [] },
    });
    const 악화건강 = ({ 기준날 }) => {
      const s = 가짜건강({ 기준날 });
      s.완성도.길.컷표영상 = { 넘김: 2, 막기뒤넘김: 0, 넘김시각들: [{ 때: '2026-11-26T01:00:00Z', 막은뒤: false }, { 때: '2026-11-27T01:00:00Z', 막은뒤: false }] };
      return s;
    };
    const 올림id = '202611240340-abcdef';
    const 자동되돌림커밋 = '2222222222222222222222222222222222222222';
    fs.mkdirSync(path.join(실행방, 올림id), { recursive: true });
    const 반영후파일 = path.join(실행방, 올림id, '반영후스냅샷.json');
    fs.writeFileSync(반영후파일, JSON.stringify(가짜건강({ 기준날: '2026-11-24' })));
    fs.writeFileSync(path.join(실행방, 올림id, '기록.json'), JSON.stringify({
      version: 1, 종류: 'doc-diet', 시작: '2026-11-24T03:40:00+09:00', 반영시각: '2026-11-24T04:00:00+09:00',
      상태: '올림', 커밋: 바탕, 경로들: ['docs/마케팅/기획장부/제작절차.md'], 반영후스냅샷파일: 반영후파일,
    }));

    // 1) 7일 검증 자동 되돌리기 — lessons.jsonl 쓰기가 실패해도 상태는 되돌림으로 닫히고 알림은 재시도를 정직하게 알린다
    const 알림들 = [];
    const r1 = await 자기개선.만들기({
      RSI방고정: rsi방, 시도방고정: 시도방, 공용고정: dir, 지금고정: new Date('2026-12-01T03:40:00+09:00'),
      건강재기: 악화건강, 받기: false, 알림고정: (m) => 알림들.push(m), 동기화고정: false,
      되돌림고정: ({ 밀기전 }) => { 밀기전(자동되돌림커밋); return { 결과: '되돌림', 커밋: 자동되돌림커밋 }; },
      교훈쓰기고정: 실패쓰기,
    }).사전확인({});
    assert.equal(r1.할일, false);
    assert.match(r1.이유, /자동 되돌리기 수행 완료/);
    assert.equal(쓰기시도, 1);
    const 기록1 = 기록읽기(실행방, 올림id);
    assert.equal(기록1.상태, '되돌림');
    assert.equal(기록1.자동되돌림커밋, 자동되돌림커밋);
    assert.equal(기록1.교훈기록됨, false);
    assert.equal(기록1.교훈항목.원본커밋, 바탕);
    assert.equal(fs.existsSync(교훈파일), false);
    const 되돌림알림 = 알림들.filter((m) => m.includes('[SYNK 자기 개선 자동 되돌리기]'));
    assert.equal(되돌림알림.length, 1);
    assert.doesNotMatch(되돌림알림[0], /교훈 기록에 남겼습니다/);
    assert.match(되돌림알림[0], /교훈 기록 저장은 다음 회차에 다시 시도합니다/);

    // 2) 다음 사전확인(목요일, 기본 쓰기) — 남은 교훈을 다시 써서 교훈기록됨을 true로 바꾸고 남겨 둔 항목은 지운다
    const 다음 = () => 자기개선.만들기({
      RSI방고정: rsi방, 시도방고정: 시도방, 공용고정: dir, 지금고정: new Date('2026-12-03T03:40:00+09:00'),
      건강재기: 가짜건강, 받기: false, 알림고정: (m) => 알림들.push(m), 동기화고정: false,
    }).사전확인({});
    const r2 = await 다음();
    assert.equal(r2.할일, false);
    const 기록2 = 기록읽기(실행방, 올림id);
    assert.equal(기록2.상태, '되돌림');
    assert.equal(기록2.교훈기록됨, true);
    assert.equal('교훈항목' in 기록2, false);
    let 교훈들 = 자기개선.최근교훈들(rsi방, 10);
    assert.equal(교훈들.length, 1);
    assert.equal(교훈들[0].원본커밋, 바탕);
    assert.equal(교훈들[0].커밋, 자동되돌림커밋);
    assert.equal(교훈들[0].걸린기준, 기록1.판정까닭);
    assert.equal(교훈들[0].때, 기록1.교훈항목.때);
    // 3) 한 번 더 돌아도 교훈은 겹쳐 쓰지 않는다
    await 다음();
    교훈들 = 자기개선.최근교훈들(rsi방, 10);
    assert.equal(교훈들.length, 1);

    // 4) 다른 되돌림 저장 길(올림맞추기 복구 · 되돌림보기 · 수동 되돌리기 기록 맞추기)도 실패를 기록에 남기고 다음 회차가 맞춘다
    const rsi방2 = path.join(dir, '_rsi-gd11');
    const 실행방2 = path.join(rsi방2, 'runs');
    const 쓰자 = (id, 값) => { fs.mkdirSync(path.join(실행방2, id), { recursive: true }); fs.writeFileSync(path.join(실행방2, id, '기록.json'), JSON.stringify({ version: 1, 시작: '2026-11-24T03:40:00+09:00', 경로들: ['docs/현장노트/샘플노트.md'], ...값 })); };
    git(dir, ['update-ref', 'refs/remotes/origin/master', 바탕]);
    쓰자('202611250340-aaaa01', { 상태: '되돌리는중', 커밋: '5'.repeat(40), 되돌릴커밋들: [{ 커밋: 바탕 }], 되돌림사유: '중단 복구' });
    const 복구알림 = [];
    자기개선.올림맞추기({ RSI방: rsi방2, 실행방: 실행방2, 공용: dir, 지금: new Date('2026-12-01T03:40:00+09:00'), 받기: false, 알림: (m) => 복구알림.push(m), 교훈쓰기: 실패쓰기 });
    const 복구기록 = 기록읽기(실행방2, '202611250340-aaaa01');
    assert.deepEqual([복구기록.상태, 복구기록.교훈기록됨], ['되돌림', false]);
    assert.equal(복구알림.length, 1);
    assert.doesNotMatch(복구알림[0], /교훈 기록에 남겼습니다/);
    assert.match(복구알림[0], /교훈 기록 저장은 다음 회차에 다시 시도합니다/);

    const 수동원본 = '3333333333333333333333333333333333333333';
    const 수동revert = '4444444444444444444444444444444444444444';
    쓰자('202611260340-aaaa02', { 상태: '올림', 커밋: 수동원본 });
    const 가짜git = (cwd, args) => {
      if (args.includes(`--grep=This reverts commit ${수동원본}`)) return Buffer.from(`${수동revert}\n`, 'utf8');
      if (args.includes('--format=%B') && args.includes(수동revert)) return Buffer.from(`revert\n\nThis reverts commit ${수동원본}.\n`, 'utf8');
      if (args.includes('diff-tree') && args.includes(수동revert)) return Buffer.from('docs/현장노트/샘플노트.md\n', 'utf8');
      return Buffer.from('', 'utf8');
    };
    assert.equal(자기개선.되돌림보기({ RSI방: rsi방2, 실행방: 실행방2, 공용: dir, git: 가짜git, 교훈쓰기: 실패쓰기 }), true);
    const 보기기록 = 기록읽기(실행방2, '202611260340-aaaa02');
    assert.deepEqual([보기기록.상태, 보기기록.교훈기록됨, 보기기록.교훈항목.걸린기준], ['수동되돌림', false, '수동 되돌림(사람 취소)']);

    const 명령원본 = '6'.repeat(40);
    쓰자('202611270340-aaaa03', { 상태: '올림', 커밋: 명령원본 });
    const 맞춤 = 자기개선.수동되돌림기록맞추기({ RSI방: rsi방2, 실행방: 실행방2, 대상커밋: 명령원본, 되돌린커밋: '7'.repeat(40), 때: '2026-12-01T05:00:00.000Z', 교훈쓰기: 실패쓰기 });
    assert.equal(맞춤.맞춤, 1);
    assert.deepEqual([기록읽기(실행방2, '202611270340-aaaa03').상태, 기록읽기(실행방2, '202611270340-aaaa03').교훈기록됨], ['수동되돌림', false]);
    assert.equal(fs.existsSync(path.join(rsi방2, 'lessons.jsonl')), false);

    // 멈춤을 풀고 다음 사전확인이 셋 모두를 다시 쓴다
    fs.rmSync(path.join(rsi방2, '멈춤.json'), { force: true });
    await 자기개선.만들기({
      RSI방고정: rsi방2, 시도방고정: 시도방, 공용고정: dir, 지금고정: new Date('2026-12-03T03:40:00+09:00'),
      건강재기: 가짜건강, 받기: false, 알림고정: () => ({ ok: true }), 동기화고정: false,
    }).사전확인({});
    for (const id of ['202611250340-aaaa01', '202611260340-aaaa02', '202611270340-aaaa03']) {
      const x = 기록읽기(실행방2, id);
      assert.equal(x.교훈기록됨, true, id);
      assert.equal('교훈항목' in x, false, id);
    }
    const 교훈들2 = 자기개선.최근교훈들(rsi방2, 10);
    assert.deepEqual(교훈들2.map((x) => x.원본커밋).sort(), ['5'.repeat(40), 수동원본, 명령원본].sort());
    assert.deepEqual(교훈들2.map((x) => x.걸린기준).sort(), ['수동 되돌림 명령', '수동 되돌림(사람 취소)', '중단 복구'].sort());

    // 교훈안전기록 자체: 성공이면 { 성공, 신규 }, 같은 커밋을 다시 쓰면 신규 false, 던지면 { 성공: false }
    const rsi방3 = path.join(dir, '_rsi-gd11-3');
    assert.deepEqual(자기개선.교훈안전기록(rsi방3, { 커밋: 'c1', 원본커밋: 'o1' }), { 성공: true, 신규: true });
    assert.deepEqual(자기개선.교훈안전기록(rsi방3, { 커밋: 'c1', 원본커밋: 'o1' }), { 성공: true, 신규: false });
    assert.deepEqual(자기개선.교훈안전기록(rsi방3, { 커밋: 'c2' }, 실패쓰기), { 성공: false });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/** 교훈 복구 시험(rsi-opt GA3 · GA4)이 쓰는 고른 건강 판 — 후보가 없어 사전확인이 할 일 없이 끝난다. */
const 교훈시험건강 = (바탕) => ({ 기준날 }) => ({
  version: 2,
  기준날,
  지침: { 머리커밋: 바탕, 작업본깨끗: true, 비만문서: [], 낡은곳: { 상태: '측정됨', 읽히는수: 5, 물러남수: 0, 사라짐수: 0, 저장소물러남수: 0, 저장소사라짐수: 0, 문서별: {} }, 만료문구: [], 허용물러남: [], 누적문구: [], 허용깨진길: [] },
  완성도: { 상태: '측정됨', 평균첫판통과율: 80, 전체넘김: 0, 막기뒤넘김: 0, 길: { 컷표영상: { 넘김: 0, 막기뒤넘김: 0 }, 그래픽: { 넘김: 0, 막기뒤넘김: 0 }, LAB: { 넘김: 0, 막기뒤넘김: 0 } } },
  고르심: { 상태: '확인불가' },
  수집: { 상태: '측정됨', 켜진수: 0, 문제수: 0, 항목: [] },
  속도: { 관문대조: { 상태: '확인불가', 못넘음3배이상: 0, 자리상위: [] }, 검수반복: { 상태: '확인불가', 사슬2회이상: 0 }, 크레딧작업: { 상태: '확인불가', 실패수: 0 } },
  후보: { 자동고침: [], 재설계: [] },
});

test('rsi-opt GA3 — 교훈기록됨 칸이 없는 예전 되돌림 기록도 최근 14일이면 교훈을 복구하고, 쓰기가 실패하면 누락 알림이 「남겼습니다」라고 말하지 않으며 다음 회차가 복구한다', async () => {
  const { dir, 바탕 } = 임시저장소();
  const rsi방 = path.join(dir, '_rsi-ga3');
  const 시도방 = path.join(dir, '_work');
  const 실행방 = path.join(rsi방, 'runs');
  const 기록읽기 = (id) => JSON.parse(fs.readFileSync(path.join(실행방, id, '기록.json'), 'utf8'));
  const 쓰자 = (id, 값) => { fs.mkdirSync(path.join(실행방, id), { recursive: true }); fs.writeFileSync(path.join(실행방, id, '기록.json'), JSON.stringify({ version: 1, 종류: 'doc-diet', 경로들: ['docs/현장노트/샘플노트.md'], ...값 })); };
  let 쓰기시도 = 0;
  const 실패쓰기 = () => { 쓰기시도++; throw Object.assign(new Error('EACCES: lessons.jsonl 잠김'), { code: 'EACCES' }); };
  const 사전확인 = (지금, 더 = {}) => 자기개선.만들기({
    RSI방고정: rsi방, 시도방고정: 시도방, 공용고정: dir, 지금고정: new Date(지금),
    건강재기: 교훈시험건강(바탕), 받기: false, 동기화고정: false, ...더,
  }).사전확인({});
  try {
    // 구버전이 되돌림으로 닫았지만 lessons.jsonl 쓰기가 실패해 교훈기록됨 칸이 아예 없는 기록(어제 판정, lessons.jsonl 비어 있음)
    const 예전id = '202611240340-ab0301';
    const 원본 = 'a'.repeat(40);
    const 되돌린 = 'b'.repeat(40);
    쓰자(예전id, {
      시작: '2026-11-24T03:40:00+09:00', 상태: '되돌림', 커밋: 원본, 자동되돌림커밋: 되돌린,
      판정때: '2026-12-02T03:40:00+09:00', 판정까닭: '컷표영상 넘김 2건 증가',
    });
    // 14일 창 밖의 예전 기록은 건드리지 않는다
    const 옛id = '202611010340-ab0302';
    쓰자(옛id, { 시작: '2026-11-01T03:40:00+09:00', 상태: '되돌림', 커밋: 'c'.repeat(40), 자동되돌림커밋: 'd'.repeat(40), 판정때: '2026-11-08T03:40:00+09:00', 판정까닭: '옛 악화' });
    assert.equal('교훈기록됨' in 기록읽기(예전id), false);

    // 1) 쓰기가 실패하면 교훈기록됨: false와 다시 쓸 항목을 남기고, 누락 알림은 다음 회차 재시도를 정직하게 알린다
    const 알림들 = [];
    const r1 = await 사전확인('2026-12-03T03:40:00+09:00', { 알림고정: (m) => 알림들.push(m), 교훈쓰기고정: 실패쓰기 });
    assert.equal(r1.할일, false);
    assert.equal(쓰기시도, 1, '창 안의 예전 기록 하나만 다시 쓴다');
    const 기록1 = 기록읽기(예전id);
    assert.deepEqual([기록1.상태, 기록1.교훈기록됨], ['되돌림', false]);
    assert.deepEqual([기록1.교훈항목.원본커밋, 기록1.교훈항목.커밋, 기록1.교훈항목.걸린기준], [원본, 되돌린, '컷표영상 넘김 2건 증가']);
    assert.equal(fs.existsSync(path.join(rsi방, 'lessons.jsonl')), false);
    assert.equal('교훈기록됨' in 기록읽기(옛id), false, '14일 창 밖의 예전 기록은 그대로 둔다');
    const 되돌림알림 = 알림들.filter((m) => m.includes('[SYNK 자기 개선 자동 되돌리기]'));
    assert.equal(되돌림알림.length, 1);
    assert.match(되돌림알림[0], new RegExp(원본.slice(0, 8)));
    assert.doesNotMatch(되돌림알림[0], /교훈 기록에 남겼습니다/);
    assert.match(되돌림알림[0], /교훈 기록 저장은 다음 회차에 다시 시도합니다/);

    // 2) 다음 회차(기본 쓰기)가 남은 항목으로 lessons.jsonl에 복구하고 교훈기록됨을 true로 바꾼다
    await 사전확인('2026-12-04T03:40:00+09:00', { 알림고정: (m) => 알림들.push(m) });
    const 기록2 = 기록읽기(예전id);
    assert.equal(기록2.교훈기록됨, true);
    assert.equal('교훈항목' in 기록2, false);
    const 교훈들 = 자기개선.최근교훈들(rsi방, 10);
    assert.equal(교훈들.length, 1);
    assert.deepEqual([교훈들[0].원본커밋, 교훈들[0].커밋, 교훈들[0].걸린기준], [원본, 되돌린, '컷표영상 넘김 2건 증가']);
    assert.equal(알림들.filter((m) => m.includes('[SYNK 자기 개선 자동 되돌리기]')).length, 1, '보낸 알림은 다시 보내지 않는다');

    // 3) 교훈이 이미 lessons.jsonl에 있는 예전 기록은 쓰기를 부르지 않고 교훈기록됨: true로 맞춘다(알림도 「남겼습니다」가 사실이다)
    const 있음id = '202611250340-ab0303';
    const 있음원본 = 'e'.repeat(40);
    쓰자(있음id, { 시작: '2026-11-25T03:40:00+09:00', 상태: '수동되돌림', 커밋: 있음원본, 되돌림: { 커밋: 'f'.repeat(40), 때: '2026-12-03T05:00:00+09:00' } });
    fs.appendFileSync(path.join(rsi방, 'lessons.jsonl'), `${JSON.stringify({ 때: '2026-12-03T05:00:00+09:00', 걸린기준: '수동 되돌림(사람 취소)', 커밋: 'f'.repeat(40), 원본커밋: 있음원본 })}\n`);
    쓰기시도 = 0;
    await 사전확인('2026-12-05T03:40:00+09:00', { 알림고정: () => ({ ok: true }), 교훈쓰기고정: 실패쓰기 });
    assert.equal(쓰기시도, 0);
    assert.equal(기록읽기(있음id).교훈기록됨, true);
    assert.equal(자기개선.최근교훈들(rsi방, 10).length, 2, '겹쳐 쓰지 않는다');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('rsi-opt GA4 — 교훈기록됨: false로 남은 15일 전 수동 되돌림은 14일 창을 넘겨도 다음 사전확인이 교훈을 복구해 true로 바꾼다', async () => {
  const { dir, 바탕 } = 임시저장소();
  const rsi방 = path.join(dir, '_rsi-ga4');
  const 시도방 = path.join(dir, '_work');
  const 실행방 = path.join(rsi방, 'runs');
  const 기록읽기 = (id) => JSON.parse(fs.readFileSync(path.join(실행방, id, '기록.json'), 'utf8'));
  const 실패쓰기 = () => { throw Object.assign(new Error('EACCES: lessons.jsonl 잠김'), { code: 'EACCES' }); };
  try {
    // 15일 전(11-18)의 수동 되돌림을 뒤늦게 맞췄는데 교훈 쓰기가 실패했다
    const 수동id = '202611170340-ab0401';
    const 원본 = '1'.repeat(40);
    const 되돌린 = '2'.repeat(40);
    fs.mkdirSync(path.join(실행방, 수동id), { recursive: true });
    fs.writeFileSync(path.join(실행방, 수동id, '기록.json'), JSON.stringify({
      version: 1, 종류: 'doc-diet', 시작: '2026-11-17T03:40:00+09:00', 상태: '올림', 커밋: 원본, 경로들: ['docs/현장노트/샘플노트.md'],
    }));
    const 때 = '2026-11-18T03:40:00+09:00';
    const 맞춤 = 자기개선.수동되돌림기록맞추기({ RSI방: rsi방, 실행방, 대상커밋: 원본, 되돌린커밋: 되돌린, 때, 교훈쓰기: 실패쓰기 });
    assert.equal(맞춤.맞춤, 1);
    const 기록1 = 기록읽기(수동id);
    assert.deepEqual([기록1.상태, 기록1.되돌림.때, 기록1.교훈기록됨], ['수동되돌림', 때, false]);
    // 교훈항목이 없는 오래된 false 기록(20일 전 자동 되돌림)도 기록 칸으로 항목을 다시 만들어 복구한다
    const 자동id = '202611060340-ab0402';
    fs.mkdirSync(path.join(실행방, 자동id), { recursive: true });
    fs.writeFileSync(path.join(실행방, 자동id, '기록.json'), JSON.stringify({
      version: 1, 종류: 'doc-diet', 시작: '2026-11-06T03:40:00+09:00', 상태: '되돌림', 커밋: '3'.repeat(40), 자동되돌림커밋: '4'.repeat(40),
      판정때: '2026-11-13T03:40:00+09:00', 판정까닭: '실측 악화', 경로들: ['docs/현장노트/샘플노트.md'], 교훈기록됨: false,
    }));

    const 지금 = new Date('2026-12-03T03:40:00+09:00');
    assert.ok(지금.getTime() - Date.parse(때) > 14 * 24 * 3600000, '되돌림.때가 14일 창 밖이어야 회귀 시험이 된다');
    fs.rmSync(path.join(rsi방, '멈춤.json'), { force: true });
    await 자기개선.만들기({
      RSI방고정: rsi방, 시도방고정: 시도방, 공용고정: dir, 지금고정: 지금,
      건강재기: 교훈시험건강(바탕), 받기: false, 알림고정: () => ({ ok: true }), 동기화고정: false,
    }).사전확인({});
    for (const id of [수동id, 자동id]) {
      const x = 기록읽기(id);
      assert.equal(x.교훈기록됨, true, id);
      assert.equal('교훈항목' in x, false, id);
    }
    const 교훈들 = 자기개선.최근교훈들(rsi방, 10);
    assert.deepEqual(교훈들.map((x) => [x.원본커밋, x.커밋, x.걸린기준]).sort(), [
      [원본, 되돌린, '수동 되돌림 명령'],
      ['3'.repeat(40), '4'.repeat(40), '실측 악화'],
    ].sort());
    assert.equal(교훈들.find((x) => x.원본커밋 === 원본).때, 때);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('안전올리기 & 안전되돌리기 — 임시 bare 원격으로 빨리감기 반영·되돌리기·충돌 중단을 검증한다', () => {
  const { dir, 바탕 } = 임시저장소();
  const root = path.join(dir, '_root');
  const remote = path.join(dir, '_remote.git');
  const 사본 = path.join(dir, '_copy');
  const 시도 = path.join(dir, '_try');
  try {
    fs.mkdirSync(path.join(dir, 'tests'), { recursive: true });
    for (const f of 자기관문.고정시험) {
      fs.writeFileSync(path.join(dir, f), "require('node:test')('pass',()=>{});\n");
    }
    git(dir, ['add', 'tests']);
    git(dir, ['commit', '-m', 'add fixed tests']);
    const 새바탕 = git(dir, ['rev-parse', 'HEAD']);
    git(dir, ['init', '--bare', remote]);
    git(dir, ['remote', 'add', 'origin', remote]);
    git(dir, ['push', 'origin', 'master:refs/heads/master']);
    git(dir, ['fetch', '-q', 'origin', 'master']);

    // 모의 바로올리기·관련시험(테스트 전용 루트 구성)
    fs.mkdirSync(path.join(root, 'tools'), { recursive: true });
    fs.mkdirSync(path.join(root, 'tests'), { recursive: true });
    fs.writeFileSync(path.join(root, 'tests', 'mock.test.js'), "const assert=require('node:assert'); require('node:test')('ok',()=>assert.ok(1));\n");
    fs.writeFileSync(path.join(root, 'tools', '관련시험.js'), "exports.고르기 = () => ({ 시험: [] });\n");
    fs.writeFileSync(path.join(root, 'tools', '바로올리기.js'), "console.log('{}');\n");
    for (const f of 자기관문.고정시험) {
      fs.writeFileSync(path.join(root, f), "require('node:test')('pass',()=>{});\n");
    }

    // 사본 준비 후 허용 파일 수정
    git(dir, ['clone', '-q', dir, 사본]);
    const 수정경로 = 'docs/현장노트/샘플노트.md';
    const 수정글 = '# 샘플 현장 노트\n\n## 유지할 절\n- 참고: [절차](../마케팅/기획장부/제작절차.md#keep-anchor)\n';
    fs.writeFileSync(path.join(사본, 수정경로), 수정글);
    const 바탕blob = { [수정경로]: git(사본, ['rev-parse', `${새바탕}:${수정경로}`]) };
    알림관문.바뀐것(사본, 새바탕);
    const 후blob = 알림관문.blob들(사본, [수정경로]);

    const 모의바로올리기 = (exe, args) => {
      const 저장소idx = args.indexOf('--저장소');
      const cwd = args[저장소idx + 1];
      const msgFile = args[args.indexOf('-F') + 1];
      const files = args.slice(1, 저장소idx);
      const 원격머리 = git(cwd, ['rev-parse', 'HEAD']);
      git(cwd, ['add', ...files]);
      git(cwd, ['commit', '-F', msgFile]);
      const 커밋 = git(cwd, ['rev-parse', 'HEAD']);
      return {
        status: 0,
        stdout: JSON.stringify({
          결과: '미리 보기',
          바탕: 원격머리,
          원격머리,
          머리: 커밋,
          공개: { 켜짐: true, 걸림: [] },
          용량: { 통과: true },
        }),
        stderr: '',
      };
    };

    const up = 자기관문.안전올리기({
      공용: dir,
      루트: root,
      사본,
      시도폴더: path.join(시도, 'up1'),
      종류: 자기관문.종류표['doc-diet'],
      원천: [수정경로],
      바탕blob,
      후blob,
      메시지: 'docs(자기개선): 테스트 반영\n\n자기개선-id: 202612010340-112233\n',
      실행: 모의바로올리기,
      고르기: () => ({ 시험: [] }),
    });
    assert.equal(up.결과, '올림', up.이유);
    assert.match(up.커밋, /^[0-9a-f]{40}$/);
    // CA4: bare origin/master가 실제로 up.커밋으로 이동했는지 검증
    assert.equal(git(remote, ['rev-parse', 'refs/heads/master']), up.커밋);

    // 멈출까 콜백이 작동하면 안전되돌리기 즉시 중단
    const stopRev = 자기관문.안전되돌리기({
      공용: dir,
      루트: root,
      대상커밋: up.커밋,
      시도폴더: path.join(시도, 'rev-stop'),
      까닭: '멈춤 확인',
      실행: 모의바로올리기,
      고르기: () => ({ 시험: [] }),
      멈출까: () => '멈춤',
    });
    assert.equal(stopRev.결과, '중단');
    assert.match(stopRev.이유, /멈춤/);

    // 실제 안전되돌리기로 원격 복원 + CA4(커밋 메시지 및 파일 복원 검증)
    const okRev = 자기관문.안전되돌리기({
      공용: dir,
      루트: root,
      대상커밋: up.커밋,
      시도폴더: path.join(시도, 'rev-ok'),
      까닭: '악화 검증',
      실행: 모의바로올리기,
      고르기: () => ({ 시험: [] }),
    });
    assert.equal(okRev.결과, '되돌림', okRev.이유);
    assert.equal(git(remote, ['rev-parse', 'refs/heads/master']), okRev.커밋);
    assert.match(git(remote, ['log', '-1', '--format=%B', okRev.커밋]), new RegExp(`This reverts commit ${up.커밋}`));
    assert.match(git(remote, ['show', `${okRev.커밋}:${수정경로}`]), /11-01~05/);

    // GB1: worktree 대상 폴더가 비어 있지 않아 add가 실패해도 기존 파일을 지우지 않는다
    const 충돌시도 = path.join(시도, 'collide');
    const 기존폴더 = path.join(충돌시도, '올리기');
    fs.mkdirSync(기존폴더, { recursive: true });
    fs.writeFileSync(path.join(기존폴더, 'sentinel.txt'), 'keep');
    const add실패올림 = 자기관문.안전올리기({
      공용: dir, 루트: root, 사본, 시도폴더: 충돌시도,
      종류: 자기관문.종류표['doc-diet'], 원천: [수정경로], 바탕blob, 후blob,
      메시지: 'docs(자기개선): collide\n', 실행: 모의바로올리기, 고르기: () => ({ 시험: [] }),
    });
    assert.equal(add실패올림.결과, '못 올림');
    assert.equal(fs.readFileSync(path.join(기존폴더, 'sentinel.txt'), 'utf8'), 'keep');

    // GB2: 끊긴 길 삭제 뒤 원격이 그 경로를 복구하면 최신 원격 기준 정적 관문 재검사로 차단된다
    const 복구대상 = 'docs/existing.md';
    const 노트원문 = fs.readFileSync(path.join(dir, 수정경로), 'utf8') + '- 참고: `docs/existing.md` 문서.\n';
    git(dir, ['fetch', '-q', 'origin', 'master']);
    git(dir, ['reset', '-q', '--hard', okRev.커밋]);
    fs.writeFileSync(path.join(dir, 수정경로), 노트원문);
    git(dir, ['commit', '-am', 'add broken ref line']);
    git(dir, ['push', 'origin', 'HEAD:refs/heads/master']);
    const 전바탕 = git(dir, ['rev-parse', 'HEAD']);
    const 사본2 = path.join(dir, '_copy2');
    git(dir, ['clone', '-q', dir, 사본2]);
    fs.writeFileSync(path.join(사본2, 수정경로), 노트원문.replace('- 참고: `docs/existing.md` 문서.\n', ''));
    알림관문.바뀐것(사본2, 전바탕);
    const gb2바탕blob = { [수정경로]: git(사본2, ['rev-parse', `${전바탕}:${수정경로}`]) };
    const gb2후blob = 알림관문.blob들(사본2, [수정경로]);
    // 원격에만 docs/existing.md 복구 커밋 추가(수정경로는 그대로이므로 blob 충돌은 없음)
    fs.writeFileSync(path.join(dir, 복구대상), '# 복구됨\n');
    git(dir, ['add', 복구대상]);
    git(dir, ['commit', '-m', 'restore existing doc']);
    git(dir, ['push', 'origin', 'HEAD:refs/heads/master']);
    const gb2결과 = 자기관문.안전올리기({
      공용: dir, 루트: root, 사본: 사본2, 시도폴더: path.join(시도, 'up-gb2'),
      종류: 자기관문.종류표['doc-diet'], 원천: [수정경로], 바탕blob: gb2바탕blob, 후blob: gb2후blob,
      메시지: 'docs(자기개선): gb2\n', 실행: 모의바로올리기, 고르기: () => ({ 시험: [] }),
    });
    assert.equal(gb2결과.결과, '바탕 바뀜');
    assert.match(gb2결과.이유, /정적 관문 재검사/);
    assert.match(gb2결과.이유, /허용 사유 없이/);

    // GA9 / CA4 / CB1 / GC2: 아직 되돌리지 않은 새 올림 뒤 원격에서 같은 파일을 바꾸면 '원격에서 이미 변경'으로 중단되고 원격 비조상 커밋은 거부된다
    const 새기점 = git(dir, ['rev-parse', 'HEAD']);
    const 사본3 = path.join(dir, '_copy3');
    git(dir, ['clone', '-q', dir, 사본3]);
    // 이 사본에서는 아래에서 git commit을 직접 부른다. CI 러너에는 전역 작성자 정보가 없어 「Author identity unknown」으로 떨어졌다(12-02).
    git(사본3, ['config', 'user.name', 'tester']);
    git(사본3, ['config', 'user.email', 'tester@example.invalid']);
    const 대상노트3 = fs.readFileSync(path.join(사본3, 수정경로), 'utf8').replace(/^- .*11-01~05.*\r?\n/m, '');
    fs.writeFileSync(path.join(사본3, 수정경로), 대상노트3);
    알림관문.바뀐것(사본3, 새기점);
    const up2 = 자기관문.안전올리기({
      공용: dir, 루트: root, 사본: 사본3, 시도폴더: path.join(시도, 'up2'),
      종류: 자기관문.종류표['doc-diet'], 원천: [수정경로],
      바탕blob: { [수정경로]: git(dir, ['rev-parse', `${새기점}:${수정경로}`]) },
      후blob: 알림관문.blob들(사본3, [수정경로]),
      메시지: 'docs(자기개선): conflict base\n', 실행: 모의바로올리기, 고르기: () => ({ 시험: [] }),
    });
    assert.equal(up2.결과, '올림', up2.이유);
    git(dir, ['fetch', '-q', 'origin', 'master']);
    git(dir, ['reset', '-q', '--hard', up2.커밋]);
    fs.writeFileSync(path.join(dir, 수정경로), `${대상노트3}- 원격 추가 규칙.\n`);
    git(dir, ['commit', '-am', 'remote changes target after up2']);
    git(dir, ['push', 'origin', 'HEAD:refs/heads/master']);
    const 원격충돌전 = git(remote, ['rev-parse', 'refs/heads/master']);
    const conflictRev = 자기관문.안전되돌리기({
      공용: dir, 루트: root, 대상커밋: up2.커밋, 시도폴더: path.join(시도, 'rev-conflict'),
      까닭: '원격 충돌 확인', 실행: 모의바로올리기, 고르기: () => ({ 시험: [] }),
    });
    assert.equal(conflictRev.결과, '실패');
    assert.match(conflictRev.이유, /원격에서 이미 변경/);
    assert.equal(git(remote, ['rev-parse', 'refs/heads/master']), 원격충돌전);
    const 고아커밋 = (() => {
      git(사본3, ['commit', '-am', 'orphan']);
      return git(사본3, ['rev-parse', 'HEAD']);
    })();
    assert.equal(자기관문.안전되돌리기({
      공용: dir, 루트: root, 대상커밋: 고아커밋, 시도폴더: path.join(시도, 'rev-orphan'),
      까닭: '비조상 확인', 실행: 모의바로올리기, 고르기: () => ({ 시험: [] }),
    }).결과, '실패');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('자기개선 안전 보완 — 알림 실패 유지, 멈춤 선차단, 되돌리기실패 멈춤 전환, 사후 제안/예외 분리', async () => {
  const { dir } = 임시저장소();
  const rsi방 = path.join(dir, '_rsi2');
  const 시도방 = path.join(dir, '_work2');
  try {
    // 1) CB4: 알림 전송 실패 시 알림이력.json에 기록하지 않는다
    const 첫시도 = 자기개선.하루한번알림(rsi방, 'k1', '테스트', new Date('2026-12-01T03:40:00+09:00'), () => ({ ok: false }));
    assert.equal(첫시도, false);
    assert.equal(fs.existsSync(path.join(rsi방, '알림이력.json')), false);

    // 2) GB3/CB1 & GB9: 되돌리기실패 기록은 올림으로 뒤집히지 않고, 되돌리는중 복구 시 교훈이 기록된다
    const 실행방 = path.join(rsi방, 'runs');
    const 실패id = '202611200340-aaaa11';
    const 복구id = '202611210340-bbbb22';
    const 커밋 = git(dir, ['rev-parse', 'HEAD']);
    fs.mkdirSync(path.join(실행방, 실패id), { recursive: true });
    fs.mkdirSync(path.join(실행방, 복구id), { recursive: true });
    fs.writeFileSync(path.join(실행방, 실패id, '기록.json'), JSON.stringify({
      version: 1, 상태: '되돌리기실패', 올릴커밋들: [{ 커밋 }],
    }));
    fs.writeFileSync(path.join(실행방, 복구id, '기록.json'), JSON.stringify({
      version: 1, 상태: '되돌리는중', 커밋, 경로들: ['docs/현장노트/샘플노트.md'],
      되돌릴커밋들: [{ 커밋 }], 되돌림사유: '중단 복구 테스트',
    }));
    const 복구알림 = [];
    const 가짜품 = (cwd, args) => {
      if (args[0] === 'cat-file' || args[0] === 'merge-base') return Buffer.from('');
      return Buffer.from('');
    };
    자기개선.올림맞추기({ RSI방: rsi방, 실행방, 공용: dir, 지금: new Date('2026-12-01T03:40:00+09:00'), 받기: false, 알림: (m) => 복구알림.push(m) });
    // 실제 dir HEAD는 origin/master가 없으므로 git mock 대신 직접 local refs/remotes/origin/master 설정 후 검증
    git(dir, ['update-ref', 'refs/remotes/origin/master', 커밋]);
    자기개선.올림맞추기({ RSI방: rsi방, 실행방, 공용: dir, 지금: new Date('2026-12-01T03:40:00+09:00'), 받기: false, 알림: (m) => 복구알림.push(m) });
    assert.equal(JSON.parse(fs.readFileSync(path.join(실행방, 실패id, '기록.json'), 'utf8')).상태, '되돌리기실패');
    assert.equal(JSON.parse(fs.readFileSync(path.join(실행방, 복구id, '기록.json'), 'utf8')).상태, '되돌림');
    assert.equal(자기개선.최근교훈들(rsi방, 10).some((x) => x.원본커밋 === 커밋), true);
    assert.equal(복구알림.length, 1);

    // 3) GB1/CB6: 멈춤.json이 있으면 7일 검증 되돌리기 루프조차 돌지 않는다
    let 되돌리기불림 = 0;
    const 올림id = '202611240340-cccc33';
    fs.mkdirSync(path.join(실행방, 올림id), { recursive: true });
    fs.mkdirSync(path.join(rsi방, 'snapshots'), { recursive: true });
    const 앞스냅 = {
      version: 2,
      기준날: '2026-11-24',
      지침: { 머리커밋: 커밋, 작업본깨끗: true, 물러난표해시: 'a1b2c3d4e5f60708', 읽히는해시: '1122334455667788', 낡은곳: { 상태: '측정됨', 읽히는수: 1, 저장소물러남수: 0, 저장소사라짐수: 0, 문서별: { 'docs/마케팅/기획장부/제작절차.md': 0 } }, 만료문구: [], 허용깨진길: [] },
      완성도: { 상태: '측정됨', 평균첫판통과율: 80, 길: { 컷표영상: { 넘김: 0, 막기뒤넘김: 0 } } },
      고르심: { 상태: '확인불가' },
      수집: { 상태: '확인불가', 항목: [] },
      속도: { 관문대조: { 상태: '확인불가', 못넘음3배이상: 0, 자리상위: [] }, 검수반복: { 상태: '확인불가', 사슬2회이상: 0 }, 크레딧작업: { 상태: '확인불가', 실패수: 0 } },
      후보: { 자동고침: [], 재설계: [] },
    };
    const 악화뒤건강 = () => ({
      ...structuredClone(앞스냅),
      기준날: '2026-12-01',
      완성도: {
        상태: '측정됨',
        평균첫판통과율: 80,
        길: { 컷표영상: { 넘김: 2, 막기뒤넘김: 0, 넘김시각들: [{ 때: '2026-11-26T01:00:00Z', 막은뒤: false }, { 때: '2026-11-27T01:00:00Z', 막은뒤: false }] } },
      },
    });
    const 공용반영후파일 = path.join(rsi방, 'snapshots', '2026-11-24.json');
    fs.writeFileSync(공용반영후파일, JSON.stringify(앞스냅));
    fs.writeFileSync(path.join(실행방, 올림id, '기록.json'), JSON.stringify({
      version: 1, 시작: '2026-11-24T03:40:00+09:00', 반영시각: '2026-11-24T04:00:00+09:00', 상태: '올림', 커밋, 경로들: ['docs/마케팅/기획장부/제작절차.md'],
      반영후스냅샷파일: 공용반영후파일,
    }));
    fs.writeFileSync(path.join(rsi방, '멈춤.json'), JSON.stringify({ 까닭: '테스트 멈춤' }));
    const r멈춤 = await 자기개선.만들기({
      RSI방고정: rsi방, 시도방고정: 시도방, 공용고정: dir, 지금고정: new Date('2026-12-01T03:40:00+09:00'),
      건강재기: 악화뒤건강,
      받기: false,
      알림고정: () => ({ ok: true }),
      되돌림고정: () => { 되돌리기불림++; return { 결과: '되돌림', 커밋 }; },
    }).사전확인({});
    assert.equal(r멈춤.할일, false);
    assert.equal(되돌리기불림, 0);

    // 4) GB7/CB3/GA10: 되돌리기 실패 시 별도 되돌림커밋 보존 + 멈춤.json 생성 + 다음 올림맞추기에서 새 원격 커밋 확인 시 복구
    const 실패후복구id = '202611240340-dddd44';
    fs.writeFileSync(path.join(dir, 'docs/현장노트/샘플노트.md'), '# 샘플 현장 노트\n\n## 유지할 절\n- 복구용 2차 커밋.\n');
    git(dir, ['commit', '-am', 'commit for revert recovery']);
    const 후보되돌림커밋 = git(dir, ['rev-parse', 'HEAD']);
    fs.rmSync(path.join(rsi방, '멈춤.json'), { force: true });
    fs.writeFileSync(path.join(실행방, 올림id, '기록.json'), JSON.stringify({
      version: 1, 시작: '2026-11-24T03:40:00+09:00', 상태: '유지', 커밋, 경로들: ['docs/마케팅/기획장부/제작절차.md'],
    }));
    fs.mkdirSync(path.join(실행방, 실패후복구id), { recursive: true });
    fs.writeFileSync(path.join(실행방, 실패후복구id, '기록.json'), JSON.stringify({
      version: 1, 시작: '2026-11-24T03:40:00+09:00', 반영시각: '2026-11-24T04:00:00+09:00', 상태: '올림', 커밋, 경로들: ['docs/마케팅/기획장부/제작절차.md'],
      반영후스냅샷파일: 공용반영후파일,
    }));
    const r실패 = await 자기개선.만들기({
      RSI방고정: rsi방, 시도방고정: 시도방, 공용고정: dir, 지금고정: new Date('2026-12-01T03:40:00+09:00'),
      건강재기: 악화뒤건강,
      받기: false,
      알림고정: () => ({ ok: true }),
      되돌림고정: ({ 밀기전 }) => {
        밀기전(후보되돌림커밋);
        return { 결과: '실패', 이유: '되돌리기 도중 원격에서 대상 파일이 이미 바뀌었다' };
      },
    }).사전확인({});
    assert.equal(r실패.할일, false);
    assert.equal(fs.existsSync(path.join(rsi방, '멈춤.json')), true);
    const 남긴기록 = JSON.parse(fs.readFileSync(path.join(실행방, 실패후복구id, '기록.json'), 'utf8'));
    assert.equal(남긴기록.상태, '되돌리기실패');
    assert.equal(남긴기록.되돌릴커밋들[0].커밋, 후보되돌림커밋);
    assert.equal(Boolean(남긴기록.되돌림확인), false);
    // 실제 원격이 아직 이전 커밋(커밋)을 가리킬 때는 복구되지 않고, 후보되돌림커밋이 origin에 반영된 뒤에만 되돌림으로 전환된다(GA10)
    자기개선.올림맞추기({ RSI방: rsi방, 실행방, 공용: dir, 지금: new Date('2026-12-02T03:40:00+09:00'), 받기: false, 알림: () => ({ ok: true }) });
    assert.equal(JSON.parse(fs.readFileSync(path.join(실행방, 실패후복구id, '기록.json'), 'utf8')).상태, '되돌리기실패');
    git(dir, ['update-ref', 'refs/remotes/origin/master', 후보되돌림커밋]);
    자기개선.올림맞추기({ RSI방: rsi방, 실행방, 공용: dir, 지금: new Date('2026-12-02T03:45:00+09:00'), 받기: false, 알림: () => ({ ok: true }) });
    assert.equal(JSON.parse(fs.readFileSync(path.join(실행방, 실패후복구id, '기록.json'), 'utf8')).상태, '되돌림');
    assert.equal(fs.existsSync(path.join(rsi방, '멈춤.json')), false);
    // 4a) 카본 F1: 이 시도로 멈췄는데 되돌리기 대기가 남았으면 멈춤 까닭과 시도만 걷어 내고 대기는 남긴다.
    //     멈춤 잠금을 쥐지 못하면 실행 기록을 닫지 않아 다음 회차가 다시 맞추며 멈춤을 푼다
    const 대기남은id = '202611250340-dddd45';
    const 남은대기 = [{ id: 실패후복구id, 되돌린커밋: 후보되돌림커밋, 때: '2026-12-01T03:41:00+09:00' }];
    const 대기기록 = () => JSON.parse(fs.readFileSync(path.join(실행방, 대기남은id, '기록.json'), 'utf8'));
    fs.mkdirSync(path.join(실행방, 대기남은id), { recursive: true });
    fs.writeFileSync(path.join(실행방, 대기남은id, '기록.json'), JSON.stringify({
      version: 1, 시작: '2026-11-25T03:40:00+09:00', 상태: '되돌리기실패', 커밋, 경로들: ['docs/마케팅/기획장부/제작절차.md'], 되돌릴커밋들: [{ 커밋: 후보되돌림커밋 }],
    }));
    fs.writeFileSync(path.join(rsi방, '멈춤.json'), JSON.stringify({ 까닭: '자동 되돌리기 실패', 시도: 대기남은id, 대기수동되돌림: 남은대기 }));
    const 멈춤잠금 = path.join(rsi방, '멈춤.json.lock');
    fs.writeFileSync(멈춤잠금, `${JSON.stringify({ pid: process.pid, at: new Date().toISOString(), token: 'other' })}\n`);
    자기개선.올림맞추기({ RSI방: rsi방, 실행방, 공용: dir, 지금: new Date('2026-12-02T03:50:00+09:00'), 받기: false });
    assert.equal(대기기록().상태, '되돌리기실패', '잠금을 못 쥐면 기록을 닫지 않는다');
    assert.equal(JSON.parse(fs.readFileSync(path.join(rsi방, '멈춤.json'), 'utf8')).시도, 대기남은id);
    fs.rmSync(멈춤잠금);
    자기개선.올림맞추기({ RSI방: rsi방, 실행방, 공용: dir, 지금: new Date('2026-12-02T03:55:00+09:00'), 받기: false });
    assert.equal(대기기록().상태, '되돌림');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(rsi방, '멈춤.json'), 'utf8')), { 까닭: '수동 되돌리기를 맞추는 중', 진행으로만듦: true, 대기수동되돌림: 남은대기 });
    fs.rmSync(path.join(rsi방, '멈춤.json'));
    fs.rmSync(path.join(실행방, 대기남은id), { recursive: true });

    // 4b) GA11 / GC7: 남은것치우기는 기준 지금 기준 8일 전 비기록/타소유/무소유 manual-rev를 보존하고, 소유자 죽은 manual-rev만 정리한다
    const 기준지금 = new Date('2026-12-01T03:40:00+09:00');
    const 여덟일전 = new Date(기준지금.getTime() - 8 * 864e5);
    const 비기록 = path.join(시도방, '보관');
    const 타소유 = path.join(시도방, '202611100340-eeeeee');
    const 무소유수동 = path.join(시도방, 'manual-rev-999999');
    const 내죽은수동 = path.join(시도방, 'manual-rev-888888');
    fs.mkdirSync(비기록, { recursive: true });
    fs.writeFileSync(path.join(비기록, 'note.txt'), 'keep');
    fs.utimesSync(비기록, 여덟일전, 여덟일전);
    fs.mkdirSync(타소유, { recursive: true });
    fs.writeFileSync(path.join(타소유, '.rsi-owner.json'), JSON.stringify({ rsiDir: path.join(dir, '_other_rsi'), pid: 999999 }));
    fs.utimesSync(타소유, 여덟일전, 여덟일전);
    fs.mkdirSync(무소유수동, { recursive: true });
    fs.utimesSync(무소유수동, 여덟일전, 여덟일전);
    fs.mkdirSync(내죽은수동, { recursive: true });
    fs.writeFileSync(path.join(내죽은수동, '.rsi-owner.json'), JSON.stringify({ rsiDir: path.resolve(rsi방), pid: 999999 }));
    fs.utimesSync(내죽은수동, 여덟일전, 여덟일전);
    자기개선.남은것치우기({ RSI방: rsi방, 실행방, 시도방, 공용: dir, 지금: 기준지금 });
    assert.equal(fs.existsSync(비기록), true);
    assert.equal(fs.existsSync(타소유), true);
    assert.equal(fs.existsSync(무소유수동), true);
    assert.equal(fs.existsSync(내죽은수동), false);

    // 4c) C-3/C-4: 안전되돌리기 도중 결과='중단' 시 되돌림중단 상태로 전환하고 멈춤.json을 만들지 않는다
    const 꺼둠시도 = '202611240340-ffff55';
    const 미품음커밋 = '9999999999999999999999999999999999999999';
    fs.mkdirSync(path.join(실행방, 꺼둠시도), { recursive: true });
    fs.writeFileSync(path.join(실행방, 꺼둠시도, '기록.json'), JSON.stringify({
      version: 1, 시작: '2026-11-24T03:40:00+09:00', 반영시각: '2026-11-24T04:00:00+09:00', 상태: '올림', 커밋, 경로들: ['docs/마케팅/기획장부/제작절차.md'],
      반영후스냅샷파일: 공용반영후파일,
    }));
    fs.rmSync(path.join(rsi방, '꺼둠'), { force: true });
    fs.rmSync(path.join(rsi방, '멈춤.json'), { force: true });
    const r꺼둠 = await 자기개선.만들기({
      RSI방고정: rsi방, 시도방고정: 시도방, 공용고정: dir, 지금고정: new Date('2026-12-01T03:40:00+09:00'),
      건강재기: 악화뒤건강,
      받기: false,
      알림고정: () => ({ ok: true }),
      되돌림고정: ({ 밀기전 }) => {
        밀기전(미품음커밋);
        fs.writeFileSync(path.join(rsi방, '꺼둠'), '1');
        return { 결과: '중단', 이유: '되돌리기 중 꺼둠' };
      },
    }).사전확인({});
    assert.equal(r꺼둠.할일, false);
    assert.equal(JSON.parse(fs.readFileSync(path.join(실행방, 꺼둠시도, '기록.json'), 'utf8')).상태, '되돌림중단');
    assert.equal(fs.existsSync(path.join(rsi방, '멈춤.json')), false);
    fs.rmSync(path.join(rsi방, '꺼둠'), { force: true });
    자기개선.올림맞추기({ RSI방: rsi방, 실행방, 공용: dir, 지금: new Date('2026-12-02T03:40:00+09:00'), 받기: false });
    assert.equal(JSON.parse(fs.readFileSync(path.join(실행방, 꺼둠시도, '기록.json'), 'utf8')).상태, '올림');

    // 4d) C-5/GC5: 다른 회차가 도는 중이어도 멈춤.json을 먼저 쓰고 일치하는 대상 기록을 수동되돌림으로 동기화한다
    const 도는중id = '202612020340-aaaa77';
    fs.mkdirSync(path.join(실행방, 도는중id), { recursive: true });
    fs.writeFileSync(path.join(실행방, 도는중id, '기록.json'), JSON.stringify({
      version: 1, 시작: '2026-12-02T03:40:00+09:00', 상태: '도는 중', pid: process.pid, 커밋: 후보되돌림커밋,
    }));
    const 수동대상id = '202611240340-eeee66';
    fs.mkdirSync(path.join(실행방, 수동대상id), { recursive: true });
    fs.writeFileSync(path.join(실행방, 수동대상id, '기록.json'), JSON.stringify({
      version: 1, 시작: '2026-11-24T03:40:00+09:00', 상태: '되돌리기실패', 커밋, 경로들: ['docs/마케팅/기획장부/제작절차.md'],
    }));
    const syncRes = 자기개선.수동되돌림기록맞추기({
      RSI방: rsi방,
      실행방,
      대상커밋: 커밋,
      되돌린커밋: '3333333333333333333333333333333333333333',
    });
    assert.equal(syncRes.동기화, true);
    assert.equal(JSON.parse(fs.readFileSync(path.join(실행방, 수동대상id, '기록.json'), 'utf8')).상태, '수동되돌림');
    assert.equal(fs.existsSync(path.join(rsi방, '멈춤.json')), true);

    // 5) CA6 / GC4 / GD4: CLI 되돌리기 & 마른실행은 격리 환경 변수로 돌며 기록에 없는 커밋은 거절한다
    const cliEnv = {
      ...깨끗한Git환경,
      SYNK_RSI_DIR: path.join(dir, '_cli_rsi'),
      SYNK_RSI_WORK: path.join(dir, '_cli_work'),
      SYNK_RSI_COMMON: dir,
      SYNK_RSI_MEASURE: dir,
    };
    fs.writeFileSync(path.join(dir, 'docs/현장노트/샘플노트.md'), '# 샘플 현장 노트\n\n## 유지할 절\n- 제목만 흉내 낸 커밋.\n');
    git(dir, ['commit', '-am', 'docs: 흉내\n\n자기개선-id: 202612010340-abcdef']);
    const 가짜표식커밋 = git(dir, ['rev-parse', 'HEAD']);
    const cli = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '크레딧작업', '자기개선.js'), '되돌리기', 가짜표식커밋], {
      cwd: path.join(__dirname, '..'),
      env: cliEnv,
      encoding: 'utf8',
    });
    assert.equal(cli.status, 1);
    assert.match(cli.stdout, /자기 개선 작업이 올린 커밋만/);
    assert.equal(fs.existsSync(cliEnv.SYNK_RSI_WORK), false);

    const dryCli = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '크레딧작업', '자기개선.js'), '마른실행', '--오늘', '2026-12-03'], {
      cwd: path.join(__dirname, '..'),
      env: cliEnv,
      encoding: 'utf8',
      timeout: 30000,
    });
    assert.equal(dryCli.status, 0, dryCli.stderr);
    assert.match(dryCli.stdout, /SYNK 시스템 건강 계기판/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('자기개선 v2.1 보완 — 실시간 원격 재기, 반영시각 창, GC1~GC9·CC1~CC5·CA3 검증', async () => {
  const { dir } = 임시저장소();
  const remote = path.join(dir, '_remote.git');
  const rsi방 = path.join(dir, '_rsi_v21');
  const 실행방 = path.join(rsi방, 'runs');
  const 스냅샷방 = path.join(rsi방, 'snapshots');
  const 시도방 = path.join(dir, '_work_v21');
  try {
    git(dir, ['init', '--bare', remote]);
    git(dir, ['remote', 'add', 'origin', remote]);
    git(dir, ['push', 'origin', 'master:refs/heads/master']);
    git(dir, ['fetch', '-q', 'origin', 'master']);
    const 원격바탕 = git(dir, ['rev-parse', 'refs/remotes/origin/master']);

    // GA7 / CA3: 공용 작업본에 미추적·미커밋 변경이 있어도 실제 시스템건강.재기 경로(건강재기 생략)는 단일 origin SHA의 깨끗한 worktree에서 잰다
    fs.writeFileSync(path.join(dir, 'docs/현장노트/dirty.md'), '# 미추적 문서\n');
    fs.writeFileSync(path.join(dir, 'AGENTS.md'), '# LOCAL DIRTY\n');
    const r깨끗 = await 자기개선.만들기({
      RSI방고정: rsi방,
      시도방고정: 시도방,
      공용고정: dir,
      지금고정: new Date('2026-12-01T03:40:00+09:00'),
      받기: false,
      알림고정: () => ({ ok: true }),
    }).사전확인({});
    assert.equal(r깨끗.할일, false);
    const 오늘스냅 = JSON.parse(fs.readFileSync(path.join(스냅샷방, '2026-12-01.json'), 'utf8'));
    assert.equal(오늘스냅.지침.작업본깨끗, true);
    assert.equal(오늘스냅.지침.머리커밋, 원격바탕);

    // GC6 / CC3 / CB2: 되돌림보기가 수동 revert를 감지해 조기 종료할 때도 유효한 당일 스냅샷 본문을 원격미확인으로 덮어쓰지 않는다
    git(dir, ['reset', '-q', '--hard', 원격바탕]);
    fs.rmSync(path.join(dir, 'docs/현장노트/dirty.md'), { force: true });
    const 수동감지용id = '202611240340-cb2001';
    fs.mkdirSync(path.join(실행방, 수동감지용id), { recursive: true });
    const 기존노트원문 = fs.readFileSync(path.join(dir, 'docs/현장노트/샘플노트.md'), 'utf8');
    const 복원바탕blob = git(dir, ['rev-parse', `${원격바탕}:docs/현장노트/샘플노트.md`]);
    fs.writeFileSync(path.join(dir, 'docs/현장노트/샘플노트.md'), 기존노트원문.replace(/^- .*11-01~05.*\r?\n/m, ''));
    git(dir, ['commit', '-am', 'simulated auto diet commit']);
    git(dir, ['push', 'origin', 'HEAD:refs/heads/master']);
    const 가짜올림커밋 = git(dir, ['rev-parse', 'HEAD']);
    const 복원후blob = git(dir, ['rev-parse', `${가짜올림커밋}:docs/현장노트/샘플노트.md`]);
    // 되돌림보기 실측 우회: 바탕blob으로 origin/master가 돌아간 일반 커밋(GD5) 상황을 만들어 수동되돌림 분기를 실제로 태운다
    fs.writeFileSync(path.join(dir, 'docs/현장노트/샘플노트.md'), 기존노트원문);
    git(dir, ['commit', '-am', 'manual restore commit']);
    git(dir, ['push', 'origin', 'HEAD:refs/heads/master']);
    git(dir, ['fetch', '-q', 'origin', 'master']);
    fs.writeFileSync(path.join(실행방, 수동감지용id, '기록.json'), JSON.stringify({
      version: 1, 시작: '2026-11-24T03:40:00+09:00', 상태: '올림', 커밋: 가짜올림커밋,
      바탕blob: { 'docs/현장노트/샘플노트.md': 복원바탕blob },
      후blob: { 'docs/현장노트/샘플노트.md': 복원후blob },
      경로들: ['docs/현장노트/샘플노트.md'],
    }));
    const 오늘원문 = fs.readFileSync(path.join(스냅샷방, '2026-12-01.json'), 'utf8');
    const r수동보존 = await 자기개선.만들기({
      RSI방고정: rsi방, 시도방고정: 시도방, 공용고정: dir,
      지금고정: new Date('2026-12-01T04:00:00+09:00'),
      건강재기: () => ({ ...오늘스냅, 원격오염표식: true }),
      받기: false,
      알림고정: () => ({ ok: true }),
    }).사전확인({});
    assert.equal(r수동보존.할일, false);
    assert.match(r수동보존.이유, /수동 되돌림/);
    assert.equal(fs.readFileSync(path.join(스냅샷방, '2026-12-01.json'), 'utf8'), 오늘원문);
    fs.rmSync(path.join(실행방, 수동감지용id), { recursive: true, force: true });
    fs.rmSync(path.join(rsi방, '멈춤.json'), { force: true });
    git(dir, ['reset', '-q', '--hard', 원격바탕]);
    git(dir, ['push', '-f', 'origin', `${원격바탕}:refs/heads/master`]);
    git(dir, ['fetch', '-q', 'origin', 'master']);
    // 이후 시험을 위해 원격바탕 참조 유지
    const 최신원격 = git(dir, ['rev-parse', 'refs/remotes/origin/master']);

    // GC1: 복구된 올림 기록(반영후스냅샷파일 없음)은 앞스냅샷으로 비교하지 않고 커밋이 공용에 있으면 반영후스냅샷을 재구성한다
    const 재구성대상id = '202611240340-a01001';
    fs.mkdirSync(path.join(실행방, 재구성대상id), { recursive: true });
    const 오염앞스냅 = { ...오늘스냅, 기준날: '2026-11-24', 지침: { ...오늘스냅.지침, 머리커밋: 'a'.repeat(40) } };
    const 오염앞파일 = path.join(실행방, 재구성대상id, '앞스냅샷.json');
    fs.writeFileSync(오염앞파일, JSON.stringify(오염앞스냅));
    fs.writeFileSync(path.join(실행방, 재구성대상id, '기록.json'), JSON.stringify({
      version: 1, 시작: '2026-11-24T03:40:00+09:00', 반영시각: '2026-11-24T04:00:00+09:00',
      상태: '올림', 커밋: 원격바탕, 경로들: ['docs/현장노트/샘플노트.md'], 앞스냅샷파일: 오염앞파일,
    }));
    await 자기개선.만들기({
      RSI방고정: rsi방, 시도방고정: 시도방, 공용고정: dir,
      지금고정: new Date('2026-12-01T03:40:00+09:00'),
      받기: false, 알림고정: () => ({ ok: true }),
    }).사전확인({});
    const 재구성기록 = JSON.parse(fs.readFileSync(path.join(실행방, 재구성대상id, '기록.json'), 'utf8'));
    assert.equal(재구성기록.상태, '유지');
    assert.equal(fs.existsSync(path.join(실행방, 재구성대상id, '반영후스냅샷.json')), true);

    // CA3 / GC2 / GC3: 조상이 아닌 커밋은 관찰중, 11-25 23:50 시작 -> 11-26 00:15 반영은 12-02에 창 미도달, 11일 지난 건은 유지 대신 미검증종료
    const 조상아님id = '202611240340-ca3001';
    fs.mkdirSync(path.join(실행방, 조상아님id), { recursive: true });
    fs.writeFileSync(path.join(실행방, 조상아님id, '기록.json'), JSON.stringify({
      version: 1, 시작: '2026-11-24T03:40:00+09:00', 반영시각: '2026-11-24T04:00:00+09:00',
      상태: '올림', 커밋: 'f'.repeat(40), 경로들: ['docs/현장노트/샘플노트.md'], 반영후스냅샷파일: 오염앞파일,
    }));
    const 자정걸침id = '202611252350-a02001';
    fs.mkdirSync(path.join(실행방, 자정걸침id), { recursive: true });
    fs.writeFileSync(path.join(실행방, 자정걸침id, '기록.json'), JSON.stringify({
      version: 1, 시작: '2026-11-25T23:50:00+09:00', 반영시각: '2026-11-26T00:15:00+09:00',
      상태: '올림', 커밋: 원격바탕, 경로들: ['docs/현장노트/샘플노트.md'], 반영후스냅샷파일: 오염앞파일,
    }));
    fs.writeFileSync(path.join(스냅샷방, '2026-12-02.json'), JSON.stringify({ ...오늘스냅, 기준날: '2026-12-02' }));
    await 자기개선.만들기({
      RSI방고정: rsi방, 시도방고정: 시도방, 공용고정: dir,
      지금고정: new Date('2026-12-02T03:40:00+09:00'),
      건강재기: ({ 기준날 }) => ({ ...오늘스냅, 기준날 }),
      키고르기: async () => ({ 이름: null }),
      받기: false, 알림고정: () => ({ ok: true }),
    }).사전확인({});
    assert.equal(JSON.parse(fs.readFileSync(path.join(실행방, 조상아님id, '기록.json'), 'utf8')).상태, '올림');
    assert.equal(JSON.parse(fs.readFileSync(path.join(실행방, 자정걸침id, '기록.json'), 'utf8')).상태, '올림');

    // GC3 + GC8 + CC1: 11일차 지난 건은 뒤 스냅샷이 있어도 미검증종료 처리하고, 연속 2건으로 멈춤.json이 생기면 같은 수요일 회차가 키 고르기 전 멈춘다
    const 만료기존id = '202611100340-01d001';
    fs.mkdirSync(path.join(실행방, 만료기존id), { recursive: true });
    fs.writeFileSync(path.join(실행방, 만료기존id, '기록.json'), JSON.stringify({
      version: 1, 시작: '2026-11-10T03:40:00+09:00', 상태: '미검증종료', 판정때: '2026-11-22T03:40:00+09:00',
    }));
    let 키불림수 = 0;
    const r연속멈춤 = await 자기개선.만들기({
      RSI방고정: rsi방, 시도방고정: 시도방, 공용고정: dir,
      지금고정: new Date('2026-12-09T03:40:00+09:00'),
      건강재기: ({ 기준날 }) => ({ ...오늘스냅, 기준날, 후보: { 자동고침: [{ 경로: 'docs/현장노트/샘플노트.md', 만료줄: [{ 줄: 5, 내용: 'm' }], 깨진길: [], 낡은줄: [] }], 재설계: [] } }),
      키고르기: async () => { 키불림수++; return { 이름: 'free-key' }; },
      받기: false, 알림고정: () => ({ ok: true }),
    }).사전확인({});
    assert.equal(r연속멈춤.할일, false);
    assert.match(r연속멈춤.이유, /멈춤/);
    assert.equal(키불림수, 0);
    assert.equal(JSON.parse(fs.readFileSync(path.join(실행방, 자정걸침id, '기록.json'), 'utf8')).상태, '미검증종료');
    fs.rmSync(path.join(rsi방, '멈춤.json'), { force: true });

    // GC9 / CC2: 두 후보 중 실제 수정해 정적 관문에 막힌 1개만 쿨다운하고, 수정하지 않은 두 번째 후보와 달리 수정안함은 쿨다운한다
    const 쿨기록1 = '202612010340-a09001';
    const 쿨기록2 = '202612010340-cc2001';
    fs.mkdirSync(path.join(실행방, 쿨기록1), { recursive: true });
    fs.mkdirSync(path.join(실행방, 쿨기록2), { recursive: true });
    fs.writeFileSync(path.join(실행방, 쿨기록1, '기록.json'), JSON.stringify({
      version: 1, 시작: '2026-12-01T03:40:00+09:00', 상태: '못 고침',
      까닭: '정적 관문 차단: 제목 변경', 후보경로: ['docs/현장노트/a.md', 'docs/현장노트/b.md'],
      시도경로들: ['docs/현장노트/a.md'],
    }));
    fs.writeFileSync(path.join(실행방, 쿨기록2, '기록.json'), JSON.stringify({
      version: 1, 시작: '2026-12-01T04:00:00+09:00', 상태: '수정안함',
      시도경로들: ['docs/현장노트/c.md'],
    }));
    const r쿨 = await 자기개선.만들기({
      RSI방고정: rsi방, 시도방고정: 시도방, 공용고정: dir,
      지금고정: new Date('2026-12-02T03:40:00+09:00'),
      건강재기: ({ 기준날 }) => ({
        ...오늘스냅,
        기준날,
        후보: {
          자동고침: [
            { 경로: 'docs/현장노트/a.md', 점수: 1, 만료줄: [{ 줄: 1, 내용: 'm' }], 깨진길: [], 낡은줄: [] },
            { 경로: 'docs/현장노트/c.md', 점수: 1, 만료줄: [{ 줄: 1, 내용: 'm' }], 깨진길: [], 낡은줄: [] },
            { 경로: 'docs/현장노트/b.md', 점수: 1, 만료줄: [{ 줄: 1, 내용: 'm' }], 깨진길: [], 낡은줄: [] },
          ],
          재설계: [],
        },
      }),
      키고르기: async () => ({ 이름: 'free-key' }),
      받기: false, 알림고정: () => ({ ok: true }),
    }).사전확인({});
    assert.deepEqual(r쿨.자동후보.map((x) => x.경로), ['docs/현장노트/b.md']);
    fs.rmSync(path.join(r쿨.시도폴더), { recursive: true, force: true });

    // CC4: 되돌리는중 복구가 되돌리기실패로 닫힐 때 알림을 보낸다
    const 실패복구알림id = '202611280340-cc4001';
    fs.mkdirSync(path.join(실행방, 실패복구알림id), { recursive: true });
    fs.writeFileSync(path.join(실행방, 실패복구알림id, '기록.json'), JSON.stringify({
      version: 1, 시작: '2026-11-28T03:40:00+09:00', 상태: '되돌리는중', 커밋: 원격바탕,
      되돌릴커밋들: [{ 커밋: 'e'.repeat(40) }],
    }));
    const 보낸알림 = [];
    자기개선.올림맞추기({ RSI방: rsi방, 실행방, 공용: dir, 지금: new Date('2026-12-02T03:40:00+09:00'), 받기: false, 알림: (m) => 보낸알림.push(m) });
    assert.equal(보낸알림.some((m) => m.includes('원격에 반영되지 않아')), true);
    fs.rmSync(path.join(rsi방, '멈춤.json'), { force: true });

    // CC5: 사후 catch가 발생해도 밀기전으로 기록한 올릴커밋들과 남길(경로들)을 잃지 않는다
    const 사후id = '202612020500-cc5001';
    const 사후기록파일 = path.join(실행방, 사후id, '기록.json');
    const 사후사본 = path.join(시도방, 사후id, 'repo');
    git(dir, ['clone', '-q', dir, 사후사본]);
    fs.writeFileSync(path.join(사후사본, 'docs/현장노트/샘플노트.md'),
      fs.readFileSync(path.join(사후사본, 'docs/현장노트/샘플노트.md'), 'utf8').replace(/- 슬롯 11-01~05 편에만 잠시 켠 규칙이다\.\r?\n/, ''));
    fs.mkdirSync(path.dirname(사후기록파일), { recursive: true });
    const 초기기록 = { version: 1, 시작: '2026-12-02T05:00:00+09:00', 상태: '도는 중', 후보경로: ['docs/현장노트/샘플노트.md'] };
    fs.writeFileSync(사후기록파일, JSON.stringify(초기기록));
    const 사후작업 = 자기개선.만들기({
      RSI방고정: rsi방,
      시도방고정: 시도방,
      공용고정: dir,
      알림고정: () => ({ ok: true }),
      검수고정: () => ({ 통과: true, GPT: { 셈: { ok: true } }, 카본: { 셈: { ok: true } } }),
      올리기고정: ({ 밀기전 }) => {
        밀기전('d'.repeat(40));
        throw new Error('push 직후 예외');
      },
    });
    const 사후결과 = await 사후작업.사후(
      { 글: JSON.stringify({ 결과: '고침', 전: '전', 후: '후', 무엇: '만료 정리', 제안: [] }), 비용: 0.1 },
      { id: 사후id, RSI방: rsi방, 기준날: '2026-12-02', 바탕: 원격바탕, 사본: 사후사본, 시도폴더: path.dirname(사후사본), 기록파일: 사후기록파일, 기록: 초기기록 }
    );
    assert.equal(사후결과.상태, '못 고침');
    const 복구대상기록 = JSON.parse(fs.readFileSync(사후기록파일, 'utf8'));
    assert.deepEqual(복구대상기록.경로들, ['docs/현장노트/샘플노트.md']);
    assert.equal(복구대상기록.올릴커밋들[0].커밋, 'd'.repeat(40));
    // GD10: JSON 파싱 실패 시 수정안함 쿨다운 대신 다시=true 못 고침으로 처리한다
    const 파싱실패 = await 사후작업.사후({ 글: '{bad-json', 비용: 0 }, { id: 사후id, RSI방: rsi방, 기준날: '2026-12-02', 바탕: 원격바탕, 사본: 사후사본, 시도폴더: path.dirname(사후사본), 기록파일: 사후기록파일, 기록: 초기기록, 자동후보: [{ 경로: 'docs/현장노트/샘플노트.md' }] });
    assert.equal(파싱실패.상태, '못 고침');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('수동 되돌리기 — push 직전에 진행을 남기고, 끊긴 뒤 확인 맞추기가 원격 반영과 미반영을 각각 닫으며, 멈춤.json은 잠금 안에서 고친다', async () => {
  const { dir } = 임시저장소();
  const remote = path.join(dir, '_remote.git');
  const rsi방 = path.join(dir, '_rsi_manual');
  const 실행방 = path.join(rsi방, 'runs');
  const 시도방 = path.join(dir, '_work_manual');
  const 멈춤파일 = path.join(rsi방, '멈춤.json');
  const 읽기 = (파일) => JSON.parse(fs.readFileSync(파일, 'utf8'));
  // 자동 개선이 올린 커밋 하나와 그 실행 기록. 커밋마다 다른 문서를 고쳐 되돌리기끼리 부딪치지 않게 한다
  const 올림만들기 = (id, 글) => {
    const 문서 = `docs/현장노트/정리-${id}.md`;
    fs.writeFileSync(path.join(dir, 문서), `# 정리 노트\n\n- ${글}\n`);
    git(dir, ['add', '-A', '--', 문서]);
    git(dir, ['commit', '-qm', `docs(자기개선): ${글}`]);
    git(dir, ['push', '-q', 'origin', 'HEAD:refs/heads/master']);
    git(dir, ['fetch', '-q', 'origin', 'master']);
    const 커밋 = git(dir, ['rev-parse', 'HEAD']);
    const 파일 = path.join(실행방, id, '기록.json');
    fs.mkdirSync(path.dirname(파일), { recursive: true });
    fs.writeFileSync(파일, JSON.stringify({ version: 1, 종류: 'doc-diet', 시작: '2026-11-25T03:40:00+09:00', 상태: '올림', 커밋, 경로들: [문서] }));
    return { 커밋, 파일 };
  };
  // 되돌림 커밋을 만들고, 올리지 않을 것이면 머리를 원래대로 돌려 둔다(커밋 개체는 남는다)
  const 되돌림커밋 = (대상, { 올림 = false } = {}) => {
    const 앞 = git(dir, ['rev-parse', 'HEAD']);
    git(dir, ['revert', '--no-edit', 대상]);
    const C = git(dir, ['rev-parse', 'HEAD']);
    if (올림) git(dir, ['push', '-q', 'origin', 'HEAD:refs/heads/master']);
    else git(dir, ['reset', '-q', '--hard', 앞]);
    return C;
  };
  const 죽은pid = spawnSync(process.execPath, ['-e', '0'], { windowsHide: true }).pid;
  try {
    git(dir, ['init', '--bare', remote]);
    git(dir, ['remote', 'add', 'origin', remote]);
    git(dir, ['push', '-q', 'origin', 'master:refs/heads/master']);
    const 첫째 = 올림만들기('202611250340-ab12cd', '첫째 정리');

    // 1) push가 원격에 닿지 않은 채 실패: push 직전에 진행을 남기고, 끝난 뒤 origin을 보고 진행을 치운다
    let 밀기전에본 = null;
    const 미반영 = 자기개선.수동되돌리기({
      대상: 첫째.커밋.slice(0, 8), 실행함: true, 공용: dir, RSI방: rsi방, 측정저장소: dir, 시도방,
      되돌림: ({ 대상커밋, 밀기전, 마른실행 }) => {
        assert.equal(대상커밋, 첫째.커밋);
        assert.equal(마른실행, false);
        const C = 되돌림커밋(대상커밋);
        assert.equal(fs.existsSync(멈춤파일), false);
        assert.equal(밀기전(C), true);
        밀기전에본 = { 멈춤: 읽기(멈춤파일), 멈출까: 자기개선.멈출까(rsi방), C, 잠금: fs.existsSync(`${멈춤파일}.lock`) };
        return { 결과: '실패', 이유: '되돌리기 push 실패(종료 1)' };
      },
    });
    assert.deepEqual(밀기전에본.멈춤.진행수동되돌림.map((x) => [x.대상커밋, x.되돌린커밋, x.pid, typeof x.때]), [[첫째.커밋, 밀기전에본.C, process.pid, 'string']]);
    assert.equal(밀기전에본.멈춤.진행으로만듦, true);
    assert.match(밀기전에본.멈출까, /^멈춤/, '올리는 동안 무인 개선은 멈춰 있다');
    assert.equal(밀기전에본.잠금, false, '진행을 남긴 뒤 잠금을 푼다');
    assert.deepEqual([미반영.결과, 미반영.확인], ['실패', '미반영']);
    assert.equal(fs.existsSync(멈춤파일), false, '진행 때문에만 만든 멈춤.json은 지운다');
    assert.equal(읽기(첫째.파일).상태, '올림');

    // 2) push는 원격에 닿았는데 되돌리기가 중단으로 끝남: origin에서 되돌린 커밋을 찾아 기록을 맞추고 「되돌림」으로 답한다
    let 올린C = null;
    const 반영 = 자기개선.수동되돌리기({
      대상: 첫째.커밋, 실행함: true, 공용: dir, RSI방: rsi방, 측정저장소: dir, 시도방,
      되돌림: ({ 대상커밋, 밀기전 }) => {
        올린C = 되돌림커밋(대상커밋, { 올림: true });
        assert.equal(밀기전(올린C), true);
        return { 결과: '중단', 이유: '작업 마감으로 확인 전에 멈췄다' };
      },
    });
    assert.deepEqual([반영.결과, 반영.커밋, 반영.대상커밋, 반영.확인], ['되돌림', 올린C, 첫째.커밋, '되돌림']);
    assert.equal(읽기(첫째.파일).상태, '수동되돌림');
    assert.equal(읽기(첫째.파일).되돌림.커밋, 올린C);
    let 멈춤 = 읽기(멈춤파일);
    assert.equal(멈춤.까닭, '수동 되돌리기 명령 실행');
    assert.equal('진행수동되돌림' in 멈춤, false);
    assert.equal('진행으로만듦' in 멈춤, false, '이제 진짜 멈춤이다');

    // 3) PC 앱이 시간 초과로 끊은 뒤 부르는 되돌리기확인: 아직 원격에 없고 프로세스가 살아 있으면 진행중,
    //    그 push가 원격에 닿은 뒤에는(프로세스가 죽었어도) 되돌림
    const 둘째 = 올림만들기('202611260340-cd34ef', '둘째 정리');
    const 둘째C = 되돌림커밋(둘째.커밋);
    const 진행남기기 = (항목들) => fs.writeFileSync(멈춤파일, JSON.stringify({ ...읽기(멈춤파일), 진행수동되돌림: 항목들 }));
    진행남기기([{ 대상커밋: 둘째.커밋, 되돌린커밋: 둘째C, 때: '2026-12-02T01:00:00.000Z', pid: process.pid }]);
    const cliEnv = { ...깨끗한Git환경, SYNK_RSI_DIR: rsi방, SYNK_RSI_WORK: 시도방, SYNK_RSI_COMMON: dir, SYNK_RSI_MEASURE: dir };
    const 확인CLI = (커밋) => {
      const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '크레딧작업', '자기개선.js'), '되돌리기확인', 커밋], { cwd: path.join(__dirname, '..'), env: cliEnv, encoding: 'utf8', windowsHide: true, timeout: 60000 });
      assert.equal(r.status, 0, r.stderr);
      return JSON.parse(r.stdout);
    };
    assert.deepEqual(확인CLI(둘째.커밋), { 결과: '진행중', 대상커밋: 둘째.커밋 }, '되돌리는 프로세스가 아직 살아 있다');
    assert.equal(읽기(둘째.파일).상태, '올림');
    assert.equal(읽기(멈춤파일).진행수동되돌림.length, 1, '진행중이면 진행을 그대로 둔다');
    // 끊긴 프로세스의 push가 원격에 닿아 있었다
    git(dir, ['push', '-q', 'origin', `${둘째C}:refs/heads/master`]);
    git(dir, ['reset', '-q', '--hard', 둘째C]);
    진행남기기([{ 대상커밋: 둘째.커밋, 되돌린커밋: 둘째C, 때: '2026-12-02T01:00:00.000Z', pid: 죽은pid }]);
    const 확인됨 = 확인CLI(둘째.커밋.slice(0, 10));
    assert.deepEqual([확인됨.결과, 확인됨.커밋, 확인됨.대상커밋], ['되돌림', 둘째C, 둘째.커밋]);
    assert.equal(읽기(둘째.파일).상태, '수동되돌림');
    assert.equal('진행수동되돌림' in 읽기(멈춤파일), false);
    assert.deepEqual(확인CLI(둘째.커밋), { 결과: '없음', 대상커밋: 둘째.커밋 }, '맞춘 뒤에는 남은 진행이 없다');

    // 4) 새벽 사전확인도 같은 규칙으로 진행을 닫는다: 프로세스가 끝났고 유예 시간(10분)이 지난 것 가운데 원격에 없는 것은 치우고,
    //    원격에 있는 것은 기록을 맞춘다. 유예 시간 안의 것은 원격에 없어도 남긴다(Windows에서 끊긴 부모의 자식 git push가 늦게 닿을 수 있다)
    const 셋째 = 올림만들기('202611270340-ef56ab', '셋째 정리');
    const 넷째 = 올림만들기('202611280340-0a1b2c', '넷째 정리');
    const 다섯째 = 올림만들기('202611290340-1a2b3c', '다섯째 정리');
    const 셋째C = 되돌림커밋(셋째.커밋);
    const 넷째C = 되돌림커밋(넷째.커밋, { 올림: true });
    const 다섯째C = 되돌림커밋(다섯째.커밋);
    git(dir, ['fetch', '-q', 'origin', 'master']);
    const 새벽때 = new Date('2026-12-01T03:40:00+09:00');
    const 전 = (분) => new Date(새벽때.getTime() - 분 * 60000).toISOString();
    const 다섯째진행 = { 대상커밋: 다섯째.커밋, 되돌린커밋: 다섯째C, 때: 전(5), pid: 죽은pid };
    진행남기기([
      { 대상커밋: 셋째.커밋, 되돌린커밋: 셋째C, 때: 전(40), pid: 죽은pid },
      { 대상커밋: 넷째.커밋, 되돌린커밋: 넷째C, 때: 전(3), pid: 죽은pid },
      다섯째진행,
    ]);
    const 새벽 = await 자기개선.만들기({
      RSI방고정: rsi방, 시도방고정: 시도방, 공용고정: dir, 지금고정: 새벽때, 받기: false,
      건강재기: () => ({ version: 2, 기준날: '2026-12-01', 후보: { 자동고침: [], 재설계: [] } }), 알림고정: () => ({ ok: true }), 동기화고정: false,
    }).사전확인({});
    assert.equal(새벽.할일, false);
    assert.match(새벽.이유, /^멈춤/);
    assert.equal(읽기(셋째.파일).상태, '올림', '원격에 닿지 않은 되돌리기는 기록을 바꾸지 않는다');
    assert.equal(읽기(넷째.파일).상태, '수동되돌림', '유예 시간 안이어도 원격에 닿은 것은 맞춘다');
    assert.equal(읽기(넷째.파일).되돌림.커밋, 넷째C);
    assert.equal(읽기(다섯째.파일).상태, '올림');
    멈춤 = 읽기(멈춤파일);
    assert.deepEqual(멈춤.진행수동되돌림, [다섯째진행], '유예 시간 안의 진행만 남고, 끝났고 유예가 지난 진행은 닫혔다');
    // 유예 시간이 지난 다음 새벽에는 그 진행도 닫는다
    const 다음새벽 = await 자기개선.만들기({
      RSI방고정: rsi방, 시도방고정: 시도방, 공용고정: dir, 지금고정: new Date(새벽때.getTime() + 10 * 60000), 받기: false,
      건강재기: () => ({ version: 2, 기준날: '2026-12-01', 후보: { 자동고침: [], 재설계: [] } }), 알림고정: () => ({ ok: true }), 동기화고정: false,
    }).사전확인({});
    assert.equal(다음새벽.할일, false);
    assert.equal(읽기(다섯째.파일).상태, '올림');
    멈춤 = 읽기(멈춤파일);
    assert.equal('진행수동되돌림' in 멈춤, false, '끝난 프로세스의 진행이 모두 닫혔다');

    // 5) 멈춤.json은 PC 앱과 같은 잠금으로 고친다: 다른 쪽이 막 잡은 잠금이면 기다리다 멈추고 파일을 그대로 둔다
    const 앞멈춤 = fs.readFileSync(멈춤파일, 'utf8');
    fs.writeFileSync(`${멈춤파일}.lock`, 'solio\n', { flag: 'wx' });
    assert.throws(() => 자기개선.수동되돌림기록맞추기({ RSI방: rsi방, 실행방, 대상커밋: 셋째.커밋, 되돌린커밋: 셋째C }), { code: 'LOCKED' });
    assert.equal(fs.readFileSync(멈춤파일, 'utf8'), 앞멈춤);
    assert.equal(읽기(셋째.파일).상태, '올림');
    fs.rmSync(`${멈춤파일}.lock`);
    // 되돌리기 대기와 진행 목록은 다른 까닭으로 멈출 때도 지우지 않는다
    진행남기기([{ 대상커밋: 셋째.커밋, 되돌린커밋: 셋째C, 때: '2026-12-02T01:00:00.000Z', pid: 죽은pid }]);
    fs.writeFileSync(멈춤파일, JSON.stringify({ ...읽기(멈춤파일), 대기수동되돌림: [{ id: '202611270340-ef56ab', 대상커밋: 셋째.커밋 }] }));
    자기개선.멈춤기록(rsi방, { 까닭: '연속 2회 7일 검증이 미검증으로 종료되어 자동 개선을 멈췄다', 시도: 'x', 커밋: null, 때: '2026-12-02T00:00:00.000Z' });
    멈춤 = 읽기(멈춤파일);
    assert.equal(멈춤.까닭, '연속 2회 7일 검증이 미검증으로 종료되어 자동 개선을 멈췄다');
    assert.equal(멈춤.진행수동되돌림.length, 1);
    assert.equal(멈춤.대기수동되돌림.length, 1);
    assert.equal(fs.existsSync(`${멈춤파일}.lock`), false);

    // 6) 앞선 자동 되돌림이 남긴 멈춤의 시도(실행 id)는 수동 되돌림 멈춤으로 바꿀 때 지운다(E2).
    //    남기면 다음 회차 올림맞추기가 그 자동 되돌림 시도를 맞추며(v.시도 === id) 수동 되돌림 멈춤.json을 지워 무인 개선이 저절로 다시 돈다
    const 자동id = '202611200340-aa11bb';
    const 자동기록 = path.join(실행방, 자동id, '기록.json');
    fs.mkdirSync(path.dirname(자동기록), { recursive: true });
    fs.writeFileSync(자동기록, JSON.stringify({ version: 1, 종류: 'doc-diet', 시작: '2026-11-20T03:40:00+09:00', 상태: '되돌리는중', 커밋: 셋째.커밋, 경로들: [], 되돌릴커밋들: [{ 커밋: 넷째C, 때: '2026-12-01T00:00:00.000Z' }] }));
    fs.writeFileSync(멈춤파일, JSON.stringify({ 까닭: '중단된 자동 되돌리기가 origin에 반영되지 않았다', 시도: 자동id, 커밋: 셋째.커밋, 때: '2026-12-01T00:00:00.000Z' }));
    const 맞춘결과 = 자기개선.수동되돌림기록맞추기({ RSI방: rsi방, 실행방, 대상커밋: 다섯째.커밋, 되돌린커밋: 다섯째C, 때: '2026-12-02T02:00:00.000Z' });
    assert.equal(맞춘결과.맞춤, 1);
    멈춤 = 읽기(멈춤파일);
    assert.equal('시도' in 멈춤, false, '자동 되돌림의 시도 표시를 지운다');
    assert.deepEqual([멈춤.까닭, 멈춤.커밋, 멈춤.되돌린커밋], ['수동 되돌리기 명령 실행', 다섯째.커밋, 다섯째C]);
    const 올림맞춤 = 자기개선.올림맞추기({ RSI방: rsi방, 실행방, 공용: dir, 지금: new Date('2026-12-02T03:40:00+09:00'), 받기: false });
    assert.equal(올림맞춤.됨, true);
    assert.equal(읽기(자동기록).상태, '되돌림', '자동 되돌림 시도는 원격 반영을 확인해 닫는다');
    assert.equal(fs.existsSync(멈춤파일), true, '수동 되돌림 멈춤.json은 그 자동 되돌림 시도를 닫을 때 지워지지 않는다');
    assert.equal(읽기(멈춤파일).까닭, '수동 되돌리기 명령 실행');
    assert.match(자기개선.멈출까(rsi방), /^멈춤/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('수동 되돌리기 — 실제 안전되돌리기 경로: push를 시작할 때 이미 진행이 남아 있고, 끊긴 push는 유예 시간 동안 진행을 지키다 지난 뒤에야 닫힌다(GD4 · GA4 · E1)', () => {
  const { dir } = 임시저장소();
  const remote = path.join(dir, '_remote.git');
  const root = path.join(dir, '_root');
  const rsi방 = path.join(dir, '_rsi_real');
  const 실행방 = path.join(rsi방, 'runs');
  const 시도방 = path.join(dir, '_work_real');
  const 멈춤파일 = path.join(rsi방, '멈춤.json');
  const 읽기 = (파일) => JSON.parse(fs.readFileSync(파일, 'utf8'));
  try {
    // 안전되돌리기가 돌리는 고정 시험과 모의 바로올리기(안전올리기 & 안전되돌리기 시험과 같은 꼴)
    fs.mkdirSync(path.join(dir, 'tests'), { recursive: true });
    for (const f of 자기관문.고정시험) fs.writeFileSync(path.join(dir, f), "require('node:test')('pass',()=>{});\n");
    git(dir, ['add', 'tests']);
    git(dir, ['commit', '-qm', 'add fixed tests']);
    git(dir, ['init', '--bare', remote]);
    git(dir, ['remote', 'add', 'origin', remote]);
    git(dir, ['push', '-q', 'origin', 'master:refs/heads/master']);
    fs.mkdirSync(path.join(root, 'tools'), { recursive: true });
    fs.writeFileSync(path.join(root, 'tools', '바로올리기.js'), "console.log('{}');\n");
    const 모의바로올리기 = (exe, args) => {
      const 저장소idx = args.indexOf('--저장소');
      const cwd = args[저장소idx + 1];
      const 원격머리 = git(cwd, ['rev-parse', 'HEAD']);
      git(cwd, ['add', ...args.slice(1, 저장소idx)]);
      git(cwd, ['commit', '-qF', args[args.indexOf('-F') + 1]]);
      return { status: 0, stdout: JSON.stringify({ 결과: '미리 보기', 바탕: 원격머리, 원격머리, 머리: git(cwd, ['rev-parse', 'HEAD']), 공개: { 켜짐: true, 걸림: [] }, 용량: { 통과: true } }), stderr: '' };
    };
    const 올림만들기 = (id, 문서이름) => {
      const 문서 = `docs/현장노트/${문서이름}.md`;
      fs.writeFileSync(path.join(dir, 문서), `# ${문서이름}\n\n- 정리한 줄\n`);
      git(dir, ['add', '-A', '--', 문서]);
      git(dir, ['commit', '-qm', `docs(자기개선): ${문서이름}`]);
      git(dir, ['push', '-q', 'origin', 'HEAD:refs/heads/master']);
      git(dir, ['fetch', '-q', 'origin', 'master']);
      const 커밋 = git(dir, ['rev-parse', 'HEAD']);
      const 파일 = path.join(실행방, id, '기록.json');
      fs.mkdirSync(path.dirname(파일), { recursive: true });
      fs.writeFileSync(파일, JSON.stringify({ version: 1, 종류: 'doc-diet', 시작: '2026-11-25T03:40:00+09:00', 상태: '올림', 커밋, 경로들: [문서] }));
      return { 커밋, 파일 };
    };
    const 실제되돌림 = (인자) => 자기관문.안전되돌리기({ ...인자, 실행: 모의바로올리기, 고르기: () => ({ 시험: [] }) });
    const 원격머리 = () => git(remote, ['rev-parse', 'refs/heads/master']);
    // 되돌리기확인을 부르는 새 프로세스의 눈: 끊긴 CLI 프로세스(진행의 pid)는 이미 죽었다
    const 확인 = (대상커밋, 지금) => 자기개선.수동되돌림확인맞추기({ RSI방: rsi방, 실행방, 공용: dir, 대상커밋, 지금, 받기: true, 생존: () => false, 내pid: -1 });

    // 1) push가 시간 초과로 끊겼다(종료 코드 없음, 원격에 아직 없음). push를 부를 때 진행은 이미 멈춤.json에 있고 잠금은 풀려 있다
    const 첫째 = 올림만들기('202611250340-ab12cd', '첫째-정리');
    const 앞머리 = 원격머리();
    let 밀기에서본 = null;
    const 끊긴밀기 = (cwd, cur) => {
      밀기에서본 = { 멈춤: 읽기(멈춤파일), 멈출까: 자기개선.멈출까(rsi방), 잠금: fs.existsSync(`${멈춤파일}.lock`), cur };
      return { status: null, 글: '' };
    };
    const 끊김 = 자기개선.수동되돌리기({ 대상: 첫째.커밋, 실행함: true, 공용: dir, RSI방: rsi방, 측정저장소: root, 시도방, 되돌림: 실제되돌림, 밀기: 끊긴밀기 });
    assert.ok(밀기에서본, '실제 안전되돌리기가 push를 불렀다');
    assert.deepEqual(밀기에서본.멈춤.진행수동되돌림.map((x) => [x.대상커밋, x.되돌린커밋, x.pid]), [[첫째.커밋, 밀기에서본.cur, process.pid]], 'push를 시작하기 전에 진행이 기록되어 있다');
    assert.equal(밀기에서본.멈춤.진행으로만듦, true);
    assert.match(밀기에서본.멈출까, /^멈춤/);
    assert.equal(밀기에서본.잠금, false);
    assert.deepEqual([끊김.결과, 끊김.확인], ['실패', '진행중'], '끊긴 push는 유예 시간 동안 진행을 남긴다');
    assert.equal(원격머리(), 앞머리);
    const 진행 = 읽기(멈춤파일).진행수동되돌림;
    assert.equal(진행.length, 1);
    const 진행때 = Date.parse(진행[0].때);
    // 유예 시간 안: 원격에 없어도 진행과 진행 때문에 만든 멈춤.json을 지우지 않는다
    assert.deepEqual(확인(첫째.커밋, new Date(진행때 + 5 * 60000)), { 결과: '진행중', 대상커밋: 첫째.커밋 });
    assert.deepEqual(읽기(멈춤파일).진행수동되돌림, 진행);
    assert.equal(읽기(멈춤파일).진행으로만듦, true);
    assert.equal(자기개선.수동되돌림유예ms, 10 * 60000);
    // 유예 시간이 지났고 프로세스도 끝났는데 원격에 없으면 그제야 미반영으로 닫는다
    assert.deepEqual(확인(첫째.커밋, new Date(진행때 + 자기개선.수동되돌림유예ms)), { 결과: '미반영', 대상커밋: 첫째.커밋 });
    assert.equal(fs.existsSync(멈춤파일), false, '진행 때문에만 만든 멈춤.json을 지운다');
    assert.equal(읽기(첫째.파일).상태, '올림');

    // 2) 끊긴 부모의 자식 git push가 유예 시간 안에 원격에 닿았다: 진행을 지켰기에 되돌림으로 맞춘다
    let 끊긴C = null;
    const 둘째끊김 = 자기개선.수동되돌리기({ 대상: 첫째.커밋, 실행함: true, 공용: dir, RSI방: rsi방, 측정저장소: root, 시도방, 되돌림: 실제되돌림, 밀기: (cwd, cur) => { 끊긴C = cur; return { status: null, 글: '' }; } });
    assert.deepEqual([둘째끊김.결과, 둘째끊김.확인], ['실패', '진행중']);
    git(dir, ['push', '-q', 'origin', `${끊긴C}:refs/heads/master`]);
    const 닿음 = 확인(첫째.커밋, new Date(Date.parse(읽기(멈춤파일).진행수동되돌림[0].때) + 3 * 60000));
    assert.deepEqual([닿음.결과, 닿음.커밋, 닿음.대상커밋], ['되돌림', 끊긴C, 첫째.커밋]);
    assert.equal(읽기(첫째.파일).상태, '수동되돌림');
    assert.equal(읽기(첫째.파일).되돌림.커밋, 끊긴C);
    assert.equal('진행수동되돌림' in 읽기(멈춤파일), false);

    // 3) push가 종료 코드를 내고 끝났는데(거절) 원격에 없으면, 이 프로세스의 진행은 유예 없이 그 자리에서 닫는다
    fs.rmSync(멈춤파일);
    git(dir, ['fetch', '-q', 'origin', 'master']);
    git(dir, ['reset', '-q', '--hard', 'refs/remotes/origin/master']);
    const 셋째 = 올림만들기('202611260340-cd34ef', '셋째-정리');
    const 거절 = 자기개선.수동되돌리기({ 대상: 셋째.커밋, 실행함: true, 공용: dir, RSI방: rsi방, 측정저장소: root, 시도방, 되돌림: 실제되돌림, 밀기: () => ({ status: 1, 글: 'error: failed to push some refs' }) });
    assert.deepEqual([거절.결과, 거절.확인], ['실패', '미반영']);
    assert.equal(fs.existsSync(멈춤파일), false);
    assert.equal(읽기(셋째.파일).상태, '올림');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('자동동기화허용 — Windows에서는 임시 폴더를 대소문자 없이 견줘 소문자로 적힌 임시 RSI 방도 막는다(E5)', () => {
  const 옛 = { NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT, SYNK_RSI_SYNC: process.env.SYNK_RSI_SYNC };
  try {
    delete process.env.NODE_TEST_CONTEXT;
    delete process.env.SYNK_RSI_SYNC;
    const 임시 = path.resolve(os.tmpdir());
    const 아래 = path.join(임시, 'rsi');
    for (const 방 of [아래.toLowerCase(), 아래.toUpperCase(), 임시.toLowerCase(), 임시.toUpperCase()]) {
      assert.equal(자기개선.자동동기화허용(방, 'win32'), false, 방);
    }
    assert.equal(자기개선.자동동기화허용(아래), false);
    // 실제 이 PC가 Windows면 기본(지금 플랫폼)으로도 막는다
    if (process.platform === 'win32') assert.equal(자기개선.자동동기화허용(아래.toLowerCase()), false);
    // 대소문자를 가리는 플랫폼에서는 글자가 다르면 다른 폴더다
    const 다른글자 = 아래.toUpperCase() === 아래 ? 아래.toLowerCase() : 아래.toUpperCase();
    if (다른글자 !== 아래) assert.equal(자기개선.자동동기화허용(다른글자, 'linux'), true);
    // 임시 폴더 밖이나 이름만 비슷한 옆 폴더는 그대로 올린다
    assert.equal(자기개선.자동동기화허용(`${임시}-옆${path.sep}rsi`.toLowerCase(), 'win32'), true);
  } finally {
    for (const [열쇠, 값] of Object.entries(옛)) { if (값 === undefined) delete process.env[열쇠]; else process.env[열쇠] = 값; }
  }
});
