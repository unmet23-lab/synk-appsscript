'use strict';

// 네온(agy) 예약 회차에만 주는 명령 허락 규칙. `--settings`로 그 회차에만 넘기고 사용자 설정 파일에는 쓰지 않는다.
// 유호님 12-20 「허락할게」의 범위: 우리 저장소 도구(tools/), 브라우저(ego-browser), 작업 폴더의 Git 명령. 나머지는 agy 자동 방식의 확인을 그대로 거친다.
// 악의 있는 모델을 가두는 벽은 아니다(브라우저 명령은 스크립트를 받고, 회차는 작업 폴더에 파일을 쓴다). 허락한 범위 밖의 명령이 실수로 묻지 않고 도는 길을 막는다.
//
// Windows의 PowerShell 명령은 앞부분만 맞는 command(node) 규칙이 통하지 않고 줄 전체가 맞아야 한다(agy 1.5.8부터, 12-20 실측).
// 그래서 변수 · 파이프 · 괄호 · 백틱이 없는 줄만 정규식 하나로 허락한다. agy는 Go 정규식이라 앞뒤보기를 쓰지 않고, 명령줄 한도(32,767자)가 있어 짧게 적는다.
const path = require('node:path');
const r = String.raw;

// 따옴표 안의 줄바꿈은 받지 않는다. 주석(#)이나 --%와 섞이면 따옴표가 열리지 않은 채 다음 줄이 명령이 된다. 둥근 따옴표도 PowerShell은 따옴표로 읽는다.
const 안 = r`\x00-\x1F\x85\x{2018}-\x{201F}\x{2028}\x{2029}`;
const 따옴 = r`(?:'[^'${안}]*'|"[^"$\x60${안}]*")`;
// 따옴표 밖에서는 PowerShell이 따로 읽는 글자를 받지 않는다: 주석 #, 펼치기 @, 멈춤 표식의 %, 유니코드 빈칸, 긴 줄표와 둥근 따옴표.
const 맨글 = r`[^\x00-\x20\x85\xA0\x{1680}\x{2000}-\x{206F}\x{3000};|&$\x60(){}<>"'#@%]+`;
// 낱말은 맨글, 따옴표 하나, --옵션="값" 셋뿐이다. 조각을 이어 붙여 옵션 이름을 숨기는 꼴(--승''인)은 받지 않는다.
const 낱말 = r`(?:${맨글}|${따옴}|--?[\w가-힣-]+=${따옴})`;
const 글 = r`(?:${따옴}|[\w가-힣=*!.:/][\w가-힣=*!.:/-]*)`;

const 글자로 = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const 폴더꼴 = (p) => (path.resolve(p).startsWith('/') ? '/' : '') + path.resolve(p).split(/[\\/]+/).filter(Boolean).map(글자로).join(r`[\\/]`);

/** 우리 저장소 안의 파일 경로. 점으로 시작하는 칸은 `.tmp`만 받는다(`..` 없음). 짧은 이름(~), 흐름 이름(:), 배열이 되는 쉼표도 받지 않는다. */
function 저장소경로(뿌리들, 앞, 확장) {
  const 칸 = r`[\w가-힣][\w가-힣.-]*`;
  const 길 = r`(?:\.[\\/]|(?i:${뿌리들.map(폴더꼴).join('|')})[\\/])?${앞}(?:(?:${칸}|\.tmp)[\\/])*${칸}\.${확장}`;
  return r`(?:"${길}"|'${길}'|${길})`;
}

/** Git에 주는 가지, 커밋, 경로. 옵션(-), 드라이브(C:), 맨 앞의 /와 ~, 부모 폴더 칸(..)은 받지 않는다. 범위(a..b)와 `HEAD:경로`는 된다. 글자들은 줄표로 시작한다. */
function 깃말(글자들) {
  const 뒤 = r`(?:\.*[${글자들}:]|\.?[\\/])*`;
  return r`(?:[\w가-힣*^](?:(?:\.*[${글자들}]|\.?[\\/])${뒤})?|\.[${글자들}\\/]${뒤}|)\.?`;
}
const 깃넓은말 = 깃말(r`-\w가-힣^~*=+ ,%()&!·`);
const 깃낱말 = r`(?:${깃말(r`-\w가-힣^~*=+`)}|'${깃넓은말}'|"${깃넓은말}")`;

// Git 옵션은 여기 적은 것만 받는다(--output은 작업 폴더 밖에 파일을 쓰고, --ext-diff 같은 것은 프로그램을 돌리고, add -f는 무시한 파일까지 담고, commit -n은 커밋 검사를 건너뛴다).
const 깃옵션 = [
  '--', r`-\d+`, r`-n[ \t]*\d+`, r`-U\d+`, '-uno', '-uall', '-sb', '-[pqrsuvwz]',
  '--(?:oneline|stat|short|branch|porcelain(?:=v[12])?|name-only|name-status|numstat|shortstat|cached|staged|all|follow|graph|decorate|patch|quiet|verify|no-color|no-patch|no-renames|no-merges|first-parent|reverse|others|modified|deleted|ignored|exclude-standard|error-unmatch|show-toplevel|show-current|is-inside-work-tree|abbrev-ref|is-ancestor|full-index|untracked-files=(?:no|normal|all))',
  r`--(?:format|pretty|date|since|until|after|before|author|grep|diff-filter|max-count|abbrev)=[\w가-힣.:/%+-]*${따옴}?`,
].join('|');
const 담기옵션 = r`--|-[Aaquv]|--(?:all|quiet)|(?:-a?m[ \t]+|--message=)${따옴}`; // add와 commit

function 허락정규식(뿌리들, cwd) {
  const 글파일 = r`(?i:Get-Content(?:[ \t]+-(?:Raw|LiteralPath|Path|Encoding[ \t]+UTF8))*)[ \t]+${저장소경로(뿌리들, '', '(?:md|txt|jsonl?|[cm]?js)')}(?i:[ \t]+-(?:Raw|Encoding[ \t]+UTF8))*`;
  const 하나 = [
    r`(?:${글파일}[ \t]*\|[ \t]*)?(?:(?:(?i:node(?:\.exe)?)|python(?:[ \t]+-(?:I|X[ \t]+utf8))*)[ \t]+${저장소경로(뿌리들, r`tools[\\/]`, '(?:[cm]?js|py)')}|ego-browser)(?:[ \t]+${낱말})*`,
    r`git[ \t]+(?:status|log|show|diff|rev-parse|ls-files|ls-tree|merge-base|check-ignore)(?:[ \t]+(?:${깃옵션}|${깃낱말}))*`,
    r`git[ \t]+(?:add|commit)(?:[ \t]+(?:${담기옵션}|(?:-F[ \t]+|--file=)${저장소경로([cwd], '', '(?:md|txt)')}|${깃낱말}))*`,
    r`git[ \t]+fetch(?:[ \t]+-q)?[ \t]+origin(?:[ \t]+master)?`,
    // 도구 사이에 끼워 쓰는 시각 보기와 글 내보내기
    r`(?i:Get-Date(?:[ \t]+-Format[ \t]+${글})?)`,
    r`(?i:Write-Output|Write-Host|echo)(?:[ \t]+(?:${글}|\$LASTEXITCODE|"[^"$\x60${안}]*\$LASTEXITCODE"))*`,
  ].join('|');
  const 끝붙임 = r`(?:[ \t]+2>&1)?(?:[ \t]*\|[ \t]*(?i:Select-Object[ \t]+-(?:First|Last)[ \t]+\d+|Select-String[ \t]+(?:-Pattern[ \t]+)?${따옴}))?`;
  // 명령 하나 뒤에는 `;`나 줄바꿈, 또는 글의 끝이 온다.
  return r`(?:(?:${하나})${끝붙임}(?:[ \t]*(?:;|\r?\n)[ \t\r\n]*|[ \t]*$))+`;
}

// 예약이 스스로 못 하는 일. 막는 규칙은 허락보다 먼저고, 이 규칙에 걸리면 그 명령만 거절되고 회차는 이어진다.
// Windows는 파일 이름의 대소문자를 가리지 않아 파일 이름은 (?i:)로 본다.
const 막는것 = [
  r`(?i:sns-발행\.js)[\s\S]*--(?:승인|공개)`, // 게시글 최종 승인과 공개 전환은 유호님 몫
  r`공개\.(?i:js)[\s\S]*--허용`, // AI 도구 이름 검사 예외는 유호님 몫
  r`(?i:deploy-security-check\.js|clasp(?:\.cmd)?[\s"'])`, // Apps Script 라이브
  r`크레딧실행\.(?i:js)`, // 유료 API
].map((x) => r`[\s\S]*${x}[\s\S]*`);
// 남의 커밋을 지우는 올리기. 커밋 글에 적힌 예시는 걸리지 않게 명령의 첫머리부터 본다.
막는것.push(r`(?:[\s\S]*[;&|(\r\n])?[ \t]*(?i:git(?:\.exe)?)(?:[ \t]+-[^; \t]*(?:[ \t]+[^-; \t][^; \t]*)?)*[ \t]+["']?push["']?[^;\r\n]*(?:--force|--mirror|[ \t]["']?(?:-[a-zA-Z]*f|\+))[\s\S]*`);

/** agy `--settings`에 줄 값. cwd는 이번 회차의 작업 사본, 뿌리들은 도구를 부를 수 있는 우리 저장소 사본이다. */
function 회차설정({ cwd, 뿌리들 = [] }) {
  const 모두 = [...new Set([cwd, ...뿌리들].map((p) => path.resolve(p)))];
  return { permissions: {
    allow: [`command(regex:${허락정규식(모두, 모두[0])})`, `read_file(${path.join(path.resolve(cwd), '.git')})`],
    deny: 막는것.map((x) => `command(regex:${x})`),
  } };
}

/** 시험에서 같은 판정을 보려고 Go 정규식 글을 자바스크립트로 옮긴다. */
function 판정(설정, 명령) {
  const 옮김 = (규칙) => {
    const m = /^command\(regex:([\s\S]*)\)$/.exec(규칙);
    return m && new RegExp(`^(?:${m[1].replace(/\\x\{([0-9A-Fa-f]+)\}/g, '\\u$1')})$`);
  };
  const 맞나 = (목록) => 목록.map(옮김).some((x) => x && x.test(명령));
  return 맞나(설정.permissions.deny) ? '막음' : 맞나(설정.permissions.allow) ? '허락' : '확인';
}

const 쓰는법 = [
  '- 사람이 없어 묻는 명령은 저절로 거절된다. 묻지 않고 도는 것은 우리 도구(`node tools/…`, `python -I -X utf8 tools/…`), `ego-browser …`, 작업 폴더의 `git status · log · show · diff · add · commit · fetch origin master`다. 이 명령은 변수, 반복문, 조건문, 괄호 계산, 파이프, `#` 주석과 섞지 말고 경로를 그대로 적어 한 줄에 하나씩 부른다(`;`로 잇는 것은 된다). 따옴표 안에서 줄을 바꾸지 않는다. 긴 커밋 글은 작업 폴더의 `.tmp`에 파일로 쓰고 `git commit -F .tmp/<파일>.txt`로 준다. 도구에 글을 넣을 때도 파일로 쓰고 `Get-Content -Raw -Encoding UTF8 .tmp/<파일>.txt | node tools/…` 꼴로 준다.',
  '- 파일 복사나 정리처럼 그 밖의 명령은 따로 부른다. 거절되면 다른 도구나 스크립트로 돌려 하지 말고 그 일을 건너뛴 뒤 보고에 적는다.',
];

const 이어가기 = '허락을 물어야 하는 명령이 있어 차례가 끊겼다. 거절된 명령은 실행되지 않았다. 우리 도구, ego-browser, 작업 폴더의 Git 명령을 변수나 파이프와 섞어 쓴 것이었다면 안내에 적힌 꼴로 그 명령만 한 줄에 그대로 적어 다시 부른다. 그 밖의 명령이었다면 다른 도구나 스크립트로 돌려 하지 말고 건너뛴다. 이미 마친 일, 전송, 게시는 되풀이하지 말고 기록으로 확인한 뒤 남은 일을 이어서 마쳐라. 필수 단계가 허락 때문에 막혔으면 SYNK_RESULT=blocked로 끝낸다. 마지막 줄 규칙은 처음 지시와 같다.';

module.exports = { 회차설정, 판정, 쓰는법, 이어가기, 막는것 };
