'use strict';
/**
 * 셸 글에서 실제로 실행되는 명령의 머리만 남긴다. 머리는 「프로그램 대본 부명령」이고 한 줄에 하나씩이다.
 *
 * 왜: 현장 카드 훅이 명령 글 전체에서 낱말을 찾아, 히어독 본문, 따옴표 속 커밋 글, 주석, `rg`로 찾는 낱말, `cat`으로 여는
 *   경로에 걸려 엉뚱한 카드를 꽂았다(12-24 조사에서 발동의 46%). 낱말이 어디에 있든 도는 것은 프로그램과 대본뿐이다.
 *
 *   cd x && node tools/공개.js 올리기 -m "바로올리기 고침"   → node tools/공개.js 올리기
 *   rg -n ffmpeg docs | head                                → rg, head
 *
 * Rust 판은 tools/field-cards-hook/src/command.rs이고 parity.cjs가 둘의 답을 대조한다. 한쪽만 고치지 않는다.
 */

// 뒤에 오는 말이 진짜 명령인 앞말. timeout과 xargs는 제 깃발과 숫자까지 벗긴다.
const 앞말 = new Set(['then', 'do', 'else', 'elif', 'if', 'while', 'until', '!', 'time', 'env', 'nohup', 'exec', 'sudo', 'command', '.', 'source']);
const 감싼말 = new Set(['timeout', 'xargs', 'nice', 'stdbuf']);
const 대본부름 = new Set(['node', 'python', 'python3', 'py', 'bash', 'sh', 'pwsh', 'powershell', 'deno', 'bun', 'npx', 'tsx', 'uv', 'uvx']);
const 값받는깃발 = new Set(['-X', '-W', '-r', '--require', '--import', '--loader', '--env-file', '-File', '-ExecutionPolicy', '--with', '--package']);
// 파일을 돌리지 않고 끝나는 깃발. 뒤의 대본 이름은 도는 것이 아니다.
const 끝깃발 = new Set(['-', '-c', '-e', '-p', '--eval', '--print', '--test', '--check', '--version']);
const 주소부름 = new Set(['curl', 'wget', 'iwr', 'irm', 'invoke-webrequest', 'invoke-restmethod']);
// PowerShell은 $x, "글", 200, [math]::Round, .Count, -join처럼 이름이 아닌 것으로 시작하면 부르지 않고 값으로 읽는다.
const 파워셸이름 = /^(?:[a-z가-힣_%?~\\]|\.{1,2}[\\/])/i;

const 빈칸 = (c) => c === ' ' || c === '\t' || c === '\r' || c === '\n';

/** 셸 글 → 명령마다의 낱말들. 히어독 본문, 주석, 넘겨 쓰는 파일 이름은 버리고 `$( … )` 안의 명령은 따로 센다. */
function 명령나누기(글, 파워셸) {
  const 결과 = [];
  const 쌓임 = [];
  const 새틀 = (자료) => ({ 낱말들: [], 말: null, 큰따옴표: false, 버림: false, 자료 });
  let 틀 = 새틀(false);
  let 본문끝 = [];

  const 말열기 = (인용) => { if (!틀.말) 틀.말 = { 글: '', 빈칸: false, 인용 }; return 틀.말; };
  const 명령끝 = () => {
    말끝();
    틀.버림 = false;
    if (틀.낱말들.length && !틀.자료) 결과.push(틀.낱말들);
    틀.낱말들 = [];
  };
  const 말끝 = () => {
    const w = 틀.말;
    틀.말 = null;
    if (!w) return;
    if (틀.버림) { 틀.버림 = false; return; }
    if (!파워셸 && !w.인용 && (w.글 === '{' || w.글 === '}')) { 명령끝(); return; }
    틀.낱말들.push(w);
  };
  const 쌓기 = (자료 = false) => { 쌓임.push(틀); 틀 = 새틀(자료); };
  const 셈인가 = (i) => !파워셸 && 글[i + 2] === '(';   // $((1 + 2)) 안에는 도는 것이 없다
  // 연 적 없는 )는 case의 갈래 이름을 닫는 것이라 그 앞은 명령이 아니다.
  const 내리기 = () => { if (!쌓임.length) { 틀.말 = null; 틀.낱말들 = []; } 명령끝(); if (쌓임.length) 틀 = 쌓임.pop(); };
  const 찾기 = (낱, 부터) => { const j = 글.indexOf(낱, 부터); return j < 0 ? 글.length : j; };

  for (let i = 0; i < 글.length; i += 1) {
    const c = 글[i];
    const 다음 = 글[i + 1];

    if (틀.큰따옴표) {
      const w = 말열기(true);
      if (c === '"') {
        if (파워셸 && 다음 === '"') { w.글 += '"'; i += 1; } else 틀.큰따옴표 = false;
      } else if (파워셸 ? c === '`' : c === '\\' && (다음 === '"' || 다음 === '\\' || 다음 === '$' || 다음 === '`')) {
        w.글 += 다음 || ''; i += 1;
      } else if (c === '$' && 다음 === '(') { 쌓기(셈인가(i)); i += 1; } else {
        w.글 += c;
        if (빈칸(c)) w.빈칸 = true;
      }
      continue;
    }

    if (c === '\n') {
      명령끝();
      for (const { 끝말, 탭 } of 본문끝) {
        while (i < 글.length) {
          const 끝 = 찾기('\n', i + 1);
          let 줄 = 글.slice(i + 1, 끝).replace(/\r$/, '');
          if (탭) 줄 = 줄.replace(/^\t+/, '');
          i = 끝;
          if (줄 === 끝말) break;
        }
      }
      본문끝 = [];
    } else if (빈칸(c)) 말끝();
    else if (c === '#' && !틀.말) i = 찾기('\n', i) - 1;
    else if (파워셸 && c === '<' && 다음 === '#') i = 찾기('#>', i + 2) + 1;
    else if (파워셸 && c === '@' && !틀.말 && (다음 === "'" || 다음 === '"') && /^\r?\n/.test(글.slice(i + 2, i + 4))) {
      말열기(true).빈칸 = true;
      i = 찾기(`\n${다음}@`, i + 2) + 2;
    } else if (c === "'") {
      const 뒤집음 = !파워셸 && 글[i - 1] === '$';   // $'…' 안에서는 \'가 글자다
      let j = i + 1;
      while (j < 글.length && (글[j] !== "'" || (파워셸 && 글[j + 1] === "'"))) j += (글[j] === "'" || (뒤집음 && 글[j] === '\\')) ? 2 : 1;
      const w = 말열기(true);
      const 안 = 글.slice(i + 1, j);
      w.글 += 안;
      if ([...안].some(빈칸)) w.빈칸 = true;
      i = j;
    } else if (c === '"') { 말열기(true); 틀.큰따옴표 = true; } else if (c === (파워셸 ? '`' : '\\')) {
      if (다음 === '\n') i += 1;
      else if (다음 === '\r' && 글[i + 2] === '\n') i += 2;
      else { 말열기(false).글 += 파워셸 ? 다음 || '' : c + (다음 || ''); i += 1; }
    } else if (c === '$' && 다음 === '(') { 말열기(false); 쌓기(셈인가(i)); i += 1; } else if (c === '(') 쌓기(!파워셸 && (틀.자료 || Boolean(틀.말 && 틀.말.글.endsWith('='))));
    else if (c === ')') 내리기();
    else if (파워셸 && c === '{') { 말끝(); 쌓기(); }
    else if (파워셸 && c === '}') 내리기();
    else if (c === ';' || c === '|') 명령끝();
    else if (c === '&') {
      if (다음 === '>') { 말끝(); continue; }
      명령끝();
      if (다음 === '&') i += 1;
      else if (파워셸) { 말열기(false).글 = '&'; 말끝(); }
    } else if (c === '>' || c === '<') {
      if (틀.말 && !틀.말.인용 && /^\d+$/.test(틀.말.글)) 틀.말 = null; else 말끝();   // 2>의 번호
      if (다음 === '(') { 쌓기(); i += 1; continue; }
      if (!파워셸 && c === '<' && 다음 === '<' && 글[i + 2] !== '<') {
        let j = i + 2;
        const 탭 = 글[j] === '-';
        if (탭) j += 1;
        while (글[j] === ' ' || 글[j] === '\t') j += 1;
        const 따옴표 = 글[j] === "'" || 글[j] === '"' ? 글[j] : '';
        const 시작 = 따옴표 ? j + 1 : j;
        let 끝 = 시작;
        while (끝 < 글.length && (따옴표 ? 글[끝] !== 따옴표 : !빈칸(글[끝]) && !';|&<>()'.includes(글[끝]))) 끝 += 1;
        const 끝말 = 글.slice(시작, 끝).replace(/\\/g, '');
        if (끝말 && !/^\d/.test(끝말)) 본문끝.push({ 끝말, 탭 });   // $((1 << 20))의 숫자는 히어독의 끝말이 아니다
        i = 따옴표 ? 끝 : 끝 - 1;
        continue;
      }
      while (글[i + 1] === c || 글[i + 1] === '&' || (c === '>' && 글[i + 1] === '|')) i += 1;
      틀.버림 = true;
    } else 말열기(false).글 += c;
  }
  for (;;) {
    명령끝();
    if (!쌓임.length) break;
    틀 = 쌓임.pop();
  }
  return 결과;
}

const 부명령 = (w) => (w && !w.빈칸 && /^[a-z가-힣][a-z0-9가-힣_-]*$/i.test(w.글) ? ` ${w.글}` : '');

function 대본머리(이름, 뒤) {
  const 파워셸 = 이름 === 'pwsh' || 이름 === 'powershell';
  const 셸 = 파워셸 || 이름 === 'bash' || 이름 === 'sh';
  for (let i = 0; i < 뒤.length; i += 1) {
    const t = 뒤[i].글;
    const 다음 = 뒤[i + 1];
    if (셸 && /^-(?:c|lc|command)$/i.test(t)) {
      const 안 = !다음 ? '' : 다음.빈칸 ? 도는명령(다음.글, 파워셸) : 머리(뒤.slice(i + 1), 파워셸);
      return 안 ? `${이름}\n${안}` : 이름;
    }
    if (끝깃발.has(t)) return `${이름} ${t}`;
    if (t === '-m') return `${이름} -m${부명령(다음)}`;
    if (t.startsWith('-')) { if (값받는깃발.has(t)) i += 1; continue; }
    // 기록찾기 뒤에 오는 것은 찾는 낱말이다.
    return /기록찾기\.js$/.test(t) ? '' : `${이름} ${t}${부명령(다음)}`;
  }
  return 이름;
}

// 바꾸지 않고 보기만 하는 git의 꼴: 뒤에 아무것도 없거나, 첫말이 list 같은 말이거나, 아래 깃발이 있는 것.
const 홀로보는깃 = new Set(['branch', 'remote', 'tag']);
const 보는말 = new Set(['list', 'show', 'status', 'get', 'get-url']);
const 보는깃발 = {
  branch: ['-a', '-r', '-v', '-vv', '--all', '--remotes', '--list', '--show-current', '--contains', '--merged', '--no-merged', '--format', '--sort'],
  config: ['-l', '--list', '--get', '--get-all', '--get-regexp'],
  remote: ['-v', '--verbose'],
  tag: ['-l', '--list', '--contains', '--points-at'],
};

function 깃머리(뒤) {
  let i = 0;
  while (i < 뒤.length && 뒤[i].글.startsWith('-')) i += 뒤[i].글 === '-C' || 뒤[i].글 === '-c' ? 2 : 1;
  const 말 = 부명령(뒤[i]).trim();
  const 인자 = 뒤.slice(i + 1).map((w) => w.글.split('=')[0]);
  const 보기만 = 말 === 'merge-base' || (인자.length ? 보는말.has(인자[0]) || (Object.hasOwn(보는깃발, 말) && 보는깃발[말].some((f) => 인자.includes(f))) : 홀로보는깃.has(말));
  return 보기만 ? '' : `git ${말}`.trim();
}

function 머리(낱말들, 파워셸) {
  let 부름 = !파워셸;   // PowerShell도 앞에 &가 있으면 값을 부른다
  let k = 0;
  for (; k < 낱말들.length && !낱말들[k].인용; k += 1) {
    const 글 = 낱말들[k].글;
    if (글 === '&') 부름 = true;
    else if (감싼말.has(글)) {
      while (k + 1 < 낱말들.length && /^(?:-|\d|\{\})/.test(낱말들[k + 1].글)) k += 1;
    } else if (파워셸 && 낱말들[k + 1]?.글 === '=') k += 1;   // $x = …, @{ 이름 = … }
    else if (!앞말.has(글) && !/^[A-Za-z_]\w*\+?=/.test(글)) break;
  }
  const 첫 = 낱말들[k];
  if (!첫 || (!부름 && (첫.인용 || !파워셸이름.test(첫.글)))) return '';
  const 이름 = 첫.글.slice(Math.max(첫.글.lastIndexOf('/'), 첫.글.lastIndexOf('\\')) + 1).toLowerCase().replace(/\.(?:exe|cmd)$/, '');
  if (!이름 || 이름.includes('=')) return '';
  const 뒤 = 낱말들.slice(k + 1);
  if (이름 === 'git') return 깃머리(뒤);
  if (이름 === 'ego') return `ego${부명령(뒤[0])}`;
  if (대본부름.has(이름)) return 대본머리(이름, 뒤);
  if (주소부름.has(이름)) return [이름, ...뒤.map((w) => w.글).filter((t) => /^https?:\/\//i.test(t))].join(' ');
  return 읽는명령.has(이름) ? 이름 : 첫.글;   // /usr/bin/grep과 rg.exe도 grep과 rg로 적는다
}

/** 실행되는 명령의 머리를 한 줄에 하나씩 적은 글. 도는 것이 없으면 ''. */
function 도는명령(글, 파워셸 = false) {
  return 명령나누기(String(글 || ''), 파워셸).map((w) => 머리(w, 파워셸)).filter(Boolean).join('\n');
}

// 찾고 읽고 찍기만 하는 명령과 그것들을 잇는 말. PowerShell은 이름 앞의 동사가 하는 일을 말해 준다.
const 읽는명령 = new Set(['grep', 'egrep', 'fgrep', 'zgrep', 'rg', 'ls', 'cat', 'zcat', 'head', 'tail', 'wc', 'sed', 'awk', 'find', 'sort', 'uniq', 'diff', 'cmp', 'cut', 'tr', '[', '[[', 'test', 'echo', 'printf', 'stat', 'du', 'df', 'file', 'date',
  'cd', 'pushd', 'popd', 'for', 'done', 'fi', 'case', 'esac',
  'read', 'nl', 'tac', 'rev', 'less', 'more', 'column', 'paste', 'comm', 'fold', 'od', 'xxd', 'strings', 'jq', 'tree', 'pwd', 'basename', 'dirname', 'realpath', 'readlink', 'cygpath',
  'which', 'type', 'seq', 'expr', 'let', 'sleep', 'wait', 'true', 'false', ':', 'export', 'local', 'declare', 'unset', 'set', 'shopt', 'shift', 'mapfile', 'readarray', 'printenv', 'md5sum', 'sha1sum', 'sha256sum', 'cksum',
  'ps', 'pgrep', 'id', 'whoami', 'hostname', 'uname', 'nproc', 'uptime', 'free',
  'foreach', 'function', 'param', 'elseif', 'try', 'catch', 'finally', 'break', 'continue', 'return', 'exit', 'throw',
  'foreach-object', '%', '?', 'select', 'measure', 'out-string', 'out-null', 'out-host', 'out-default', 'set-location', 'push-location', 'pop-location', 'start-sleep', 'gc', 'gci', 'dir', 'sls', 'ft', 'fl', 'tasklist', 'findstr', 'where']);
const 읽는동사 = /^(?:get|select|where|sort|group|measure|format|test|compare|convertfrom|convertto|join|split|resolve|write)-[a-z]+$/;
const 읽는깃 = /^git (?:log|show|diff|grep|ls-files|ls-tree|ls-remote|rev-parse|status|cat-file|blame|describe|rev-list|name-rev|shortlog|reflog|show-ref|for-each-ref|diff-tree|check-ignore|merge-tree)$/;

/** 도는 명령이 모두 읽기만 하는가. 머리들은 도는명령이 낸 글이다. */
const 읽기만하나 = (머리들) => 머리들.toLowerCase().split('\n').every((h) => !h || 읽는명령.has(h) || 읽는깃.test(h) || 읽는동사.test(h));

module.exports = { 도는명령, 읽기만하나 };
