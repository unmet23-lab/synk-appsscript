'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');

const 맡기기표 = /(?:^|[/\\])(?:단계별_맡기기\.md|컨셉주전\.json)$/;
const 컷표 = /(?:^|[/\\])컷표\.json$/;
const 영상파일 = /\.(?:mp4|mov|webm|m4v)$/i;
const 회차 = /^(굽기전|마감)(?:_|$)/;

// 로그의 셸 명령은 실행하지 않는다. 따옴표 안의 예시나 echo/검색/쓰기 인자를 호출로 세지 않는다.
function* 명령분리(글) {
  let 낱말 = [];
  let 끝 = -1;
  // 셸이 표준 입력이나 파일에 넘기는 여러 줄짜리 본문은 감사 명령이 아니다.
  const 명령 = 글.replace(/<<-?\s*['"]?(\w+)['"]?[^\n]*\n[\s\S]*?^\s*\1\s*$/gm, '')
    .replace(/@(["'])\r?\n[\s\S]*?^\1@/gm, '').replace(/^\s*#.*$/gm, '');
  for (const m of 명령.matchAll(/"([^"]*)"|'([^']*)'|(&&|\|\||[;|\n&])|([^\s"';&|]+)/g)) {
    if (m[3]) {
      if (낱말.length) yield 낱말;
      낱말 = [];
    } else {
      const 값 = m[1] ?? m[2] ?? m[4];
      // --옵션="공백 있는 값"은 한 인자다.
      if (낱말.length && m.index === 끝) 낱말[낱말.length - 1] += 값;
      else 낱말.push(값);
      끝 = m.index + m[0].length;
    }
  }
  if (낱말.length) yield 낱말;
}

const 실행이름 = 값 => path.win32.basename(값).toLowerCase().replace(/\.exe$/, '');

// 별도 인자를 받는 옵션만 적는다. -oL, --with=패키지처럼 붙여 쓴 값은 한 토큰이다.
const 래퍼값옵션 = {
  env: ['-u', '--unset', '-C', '--chdir', '-S', '--split-string', '-a', '--argv0'],
  timeout: ['-k', '--kill-after', '-s', '--signal'],
  time: ['-f', '--format', '-o', '--output'],
  nohup: [], winpty: [], call: [],
  nice: ['-n', '--adjustment'],
  stdbuf: ['-i', '--input', '-o', '--output', '-e', '--error'],
  uv: ['--with', '-w', '--with-editable', '--with-requirements', '--python', '-p', '--package',
    '--project', '--directory', '--env-file', '--extra', '--group', '--no-group', '--only-group',
    '--index', '--default-index', '--index-url', '-i', '--extra-index-url', '--config-file', '--cache-dir'],
};

function 래퍼제거(낱말) {
  let i = 0;
  while (i < 낱말.length) {
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(낱말[i])) { i++; continue; }
    const 이름 = 실행이름(낱말[i]);
    if (!Object.hasOwn(래퍼값옵션, 이름)) break;
    if (이름 === 'uv' && 낱말[i + 1] !== 'run') break;
    i += 이름 === 'uv' ? 2 : 1;
    while (낱말[i]?.startsWith('-')) {
      const 옵션 = 낱말[i++];
      if (옵션 === '--') break;
      if (래퍼값옵션[이름].includes(옵션)) i++;
    }
    if (이름 === 'timeout') i++; // 제한 시간
  }
  return 낱말.slice(i);
}

const 셸명령옵션 = {
  powershell: /^-(?:command|c)$/i, pwsh: /^-(?:command|c)$/i,
  bash: /^-l?c$/, sh: /^-l?c$/, cmd: /^\/c$/i,
};

function* 명령묶음(글, 펼치기 = true) {
  for (const 원본 of 명령분리(글)) {
    const 낱말 = 래퍼제거(원본);
    if (!낱말.length) continue;
    const 셸 = 실행이름(낱말[0]);
    const 옵션 = 펼치기 && Object.hasOwn(셸명령옵션, 셸) && 셸명령옵션[셸];
    const 위치 = 옵션 ? 낱말.findIndex(x => 옵션.test(x)) : -1;
    if (위치 < 0) yield 낱말;
    else if (낱말[위치 + 1]) {
      const 안쪽 = 낱말.slice(위치 + 1);
      if (안쪽.length > 1 && !/\s/.test(안쪽[0])) {
        const 명령 = 래퍼제거(안쪽);
        if (명령.length) yield 명령;
      } else yield* 명령묶음(안쪽[0], false);
    }
  }
}

// python -c, -m이나 다른 스크립트의 인자에 적힌 파일명은 실행 대상이 아니다.
function 파이썬위치(낱말) {
  if (낱말[0].endsWith('.py')) return 0;
  if (!/^(?:python(?:3(?:\.\d+)?)?|py)$/.test(실행이름(낱말[0]))) return -1;
  let i = 1;
  for (; i < 낱말.length; i++) {
    const 값 = 낱말[i];
    if (값 === '--') return i + 1;
    if (!값.startsWith('-')) return i;
    if (/^-[cm]/.test(값) || 값 === '-') return -1;
    if (['-X', '-W', '--check-hash-based-pycs'].includes(값)) i++;
  }
  return -1;
}

const 값옵션 = /^--(?:받을곳|해상도|동시|소리|컷표|보정|크기|걸림무시|첫컷건너뜀|키파일|대기분|상한|계정|캔버스|모델)$/;

function* 위치인자(뒤) {
  let 옵션끝 = false;
  for (let i = 0; i < 뒤.length; i++) {
    const 값 = 뒤[i];
    if (/^\d*(?:>>?|<)$/.test(값)) { i++; continue; }
    if (!옵션끝 && 값 === '--') { 옵션끝 = true; continue; }
    if (!옵션끝 && 값옵션.test(값)) { i++; continue; }
    if (옵션끝 || !값.startsWith('-')) yield 값;
  }
}

function 로컬경로(이름, cwd) {
  if (!이름 || /[\x00-\x1f<>"$*?|]/.test(이름)) return null;
  if (/^file:/i.test(이름)) {
    try { 이름 = fileURLToPath(이름); } catch { return null; }
  }
  if (/[\x00-\x1f]/.test(이름) || /^(?:[/\\]{2}|[a-z]+:\/\/)/i.test(이름)) return null;
  if (process.platform === 'win32' && /^\/[a-z]:\//i.test(이름)) 이름 = 이름.slice(1);
  if (!path.isAbsolute(이름) && (!cwd || !path.isAbsolute(cwd))) return null;
  const 절대 = path.resolve(cwd || '.', 이름);
  return /^[/\\]{2}/.test(절대) ? null : 절대;
}

function 편표식(폴더) {
  return fs.existsSync(path.join(폴더, '컷표.json')) || fs.existsSync(path.join(폴더, 'episode_state.json'));
}

function 경로의편(폴더, 알려진편) {
  // 꾸러미와 완성본은 편 바로 아래에도, 게시/ 또는 remotion/out/에도 있다.
  for (let d = 폴더; ; d = path.dirname(d)) {
    if (알려진편.has(d) || 편표식(d)) return d;
    if (d === path.dirname(d)) break;
  }
  // 컷표가 없는 편도 있다. 결과 파일에 인접한 검수 폴더만 대조한다. 공용 .tmp/검수는 여러 작업이 함께 쓴다.
  let 인접편 = 폴더;
  if (/[/\\]remotion[/\\]out$/i.test(폴더)) 인접편 = path.dirname(path.dirname(폴더));
  else if (/^(?:결과|제출|render|shorts|게시)$/i.test(path.basename(폴더))) 인접편 = path.dirname(폴더);
  if (path.basename(인접편) !== '.tmp' && fs.existsSync(path.join(인접편, '검수'))) return 인접편;
  // 표식도 없는 마케팅 편에 완성본을 바로 올린 경우.
  const 편경로 = /^(.*[/\\]docs[/\\]마케팅[/\\][^/\\]+)(?:[/\\]|$)/i.exec(폴더);
  return 편경로?.[1] || null;
}

function 관문파일(편) {
  const 기록 = { 굽기전: [], 마감: [], 마감교차검수보고서: [] };
  const 검수 = path.join(편, '검수');
  let 항목;
  try {
    항목 = fs.readdirSync(검수, { withFileTypes: true });
  } catch (e) {
    if (e.code === 'ENOENT' && fs.statSync(편, { throwIfNoEntry: false })?.isDirectory()) return 기록;
    return null;
  }
  for (const d of 항목) {
    if (!d.isDirectory()) continue;
    if (d.name === '마감교차검수') {
      try {
        기록.마감교차검수보고서 = fs.readdirSync(path.join(검수, d.name), { withFileTypes: true })
          .filter(f => f.isFile() && /\.md$/i.test(f.name) && !/^readme\.md$/i.test(f.name))
          .map(f => f.name).sort();
      } catch { 기록.마감교차검수보고서 = null; }
      continue;
    }
    const 종류 = 회차.exec(d.name)?.[1];
    if (!종류) continue;
    if (fs.statSync(path.join(검수, d.name, '결과.json'), { throwIfNoEntry: false })?.isFile()) 기록[종류].push(d.name);
  }
  return 기록;
}

// 워크트리를 새로 만들면 파일 mtime이 바뀐다. 표준 회차 이름에 들어 있는 한국 시각을 쓴다.
function 선언때있음(회차들, 때) {
  return 회차들.some(이름 => {
    const m = /_(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/.exec(이름);
    return !m || !때 || Date.parse(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':00+09:00') <= Date.parse(때);
  });
}

function 편의경고(편, 기록, 시각들) {
  const 관문 = ['굽기전', '마감'];
  const 선언별누락 = [];
  for (const 때 of 시각들) {
    const 누락 = 기록 ? 관문.filter(k => !선언때있음(기록[k], 때)) : [];
    if (!기록 || 누락.length) 선언별누락.push({ 때, 누락 });
  }
  if (!선언별누락.length) return null;
  const 누락 = 관문.filter(k => 선언별누락.some(x => x.누락.includes(k)));
  const 경고 = { 편, 때: 선언별누락[0].때, 사유: 기록 ? '관문 누락' : '편 폴더 확인 필요', 누락 };
  if (선언별누락.length > 1) 경고.선언별누락 = 선언별누락;
  return 경고;
}

// 대상과 동사가 붙어 있어야 한다. '영상 세션 테스트를 완료했습니다'는 영상 완료가 아니다.
const 영상대상 = /(?:최종\s*(?:영상|본)|완성\s*(?:영상|본)|영상|본편)(?:\s*(?:제작|편집|렌더링|작업))?[을를이가은는도]?\s*/;
const 완료동사 = /(?:(?:제출|전달|첨부|공유|완성|완료|마무리)[을를]?\s*(?:했(?:습니다|어요)|하였습니다|됐습니다|되었습니다|마쳤습니다|합니다|드립니다|드렸습니다)|(?:제작|준비)[을를]?\s*(?:했(?:습니다|어요)|하였습니다|됐습니다|되었습니다|마쳤습니다|완료)|(?:제출\s*)?완료$|(?:올렸|마쳤|끝났|보냈)습니다|드립니다)/;
const 영상완료 = new RegExp(영상대상.source + /(?:(?:아래(?:에)?|링크로|모두)\s*)?/.source + 완료동사.source);
const 영어완료 = /\b(?:the final (?:video|cut) is (?:ready|complete)|(?:delivered|submitted|finished) the (?:final )?video)\b/i;

// 제출 준비와 공개 예약을 제외하고 이미 끝난 동작만 센다. 뒤에 다른 쇼츠의 예정이 이어질 수 있다.
const 완료수식 = /^(?:[을를이가]|까지)?\s*(?:(?:모두|전부|100\s*%)\s*)?/;
const 끝난서술 = /^(?:완료\s*)?(?:했|하였|됐|되었|마쳤|끝냈)(?:습니다|어요|으며|고|다)(?=$|[\s,.!:：()])/;
const 완료표시 = /^완료\s*(?:$|[,.!:：]|\[)/;
function 출품게시보고(본) {
  if (!/(?:출품|공개(?:로)?\s*게시)/.test(본)) return null;
  for (const 줄 of 본.split(/\n|[.](?=\s|$)|(?<=[!?？。])\s+/)) {
    if (/(?:예시|예문|예를 들어|가정하면)/.test(줄) || /[?？]\s*$/.test(줄)) continue;
    for (const m of 줄.matchAll(/출품(?:작[을를]?)?(?:\s*제출)?|(?<!비)공개(?:로)?\s*게시/g)) {
      const 뒤 = 줄.slice(m.index + m[0].length).replace(완료수식, '');
      if (!끝난서술.test(뒤) && !완료표시.test(뒤)) continue;
      if (m[0].startsWith('출품')) return '출품';
      // '본편(ID)의 썸네일과 자막까지 붙여서 공개 게시'도 본편의 게시 보고다.
      if (/(?:본편|영상|완성본|최종본)/.test(줄.slice(0, m.index))) return '공개';
    }
  }
  return null;
}

function 완성보고(본, 영상) {
  const 보고 = 출품게시보고(본);
  if (보고) return 보고;
  const 전달 = 본.split(/[\n!?。]|[.](?=\s|$)/).some(줄 => {
    if (/(?:않았|않습|못했|미완성|아직|예정|계획|이제|지금부터|시작(?:합|하겠|합니다)|가정|예시|경우|하면|하려면|후에|해야|할\s*때)|\b(?:if|when|until|not|never)\b/i.test(줄)) return false;
    if (영어완료.test(줄)) return true;
    const 링크 = /\[[^\]]*(?:최종|완성|final)[^\]]*\]\([^)\n]+\.(?:mp4|mov|webm|m4v)>?\)/i.test(줄);
    if (링크) return true;
    if (!영상) return false;
    return 영상완료.test(줄.trim()) || /(?:최종\s*(?:영상|본)|완성\s*(?:영상|본))(?:입니다|이에요)/.test(줄)
      || /(?:최종본|완성본|최종 영상)\s*[:：].*\.(?:mp4|mov|webm|m4v)\b/i.test(줄);
  });
  return 전달 ? '전달' : null;
}

const 참고안내 = /(?:참고(?:용)?|이전|원본|초안|본보기|(?:지난|이전|다른)\s*(?:회차|편)(?:에서?|의)?(?:\s*(?:전달|안내|게시|제출)한)?)\s*(?:(?:본편|영상|파일|경로|편)\s*)*[은는]?\s*[:：]?\s*$/;

// 같은 답에서 건넨 영상과 제출 서류를 편에 연결한다. 영상 링크 없이 접수증·신청서만 든 출품 보고도 있다.
function 안내한편(본, cwd, 알려진편, 보고) {
  const 대상 = new Set();
  if (!/\.(?:mp4|mov|webm|m4v|hwpx?|pdf|png|jpe?g)\b/i.test(본)) return 대상;
  const 출품첨부 = new Set();
  const 본편경로 = new Set();
  const 경로식 = /\[([^\]\n]*)\]\(<?((?:[^()<>\n]|\([^()\n]*\))+)>?\)|\x60([^\x60\n]+)\x60|((?:https?:\/\/|file:\/\/\/|[a-z]:[/\\]|\/|docs[/\\])[^\s"'<>]+\.(?:mp4|mov|webm|m4v|hwpx?|pdf|png|jpe?g))\b/gi;
  for (const 줄 of 본.split('\n')) {
    if (!/\.(?:mp4|mov|webm|m4v|hwpx?|pdf|png|jpe?g)\b/i.test(줄)) continue;
    for (const m of 줄.matchAll(경로식)) {
      const 표기 = m[1] || '';
      const 앞 = 줄.slice(0, m.index);
      if (/(?:참고|이전|원본|초안|본보기|reference|draft)/i.test(표기) || 참고안내.test(앞)) continue;
      if (보고 === '공개' && /(?:다음\s*(?:편|회차)|예정)\s*[:：]/.test(앞)) continue;
      let 이름 = m[2] || m[3] || m[4];
      if (/^https?:\/\//i.test(이름)) {
        if (보고 && 영상파일.test(이름)) 대상.add(null);
        continue;
      }
      if (!/^file:/i.test(이름)) {
        try { 이름 = decodeURI(이름); } catch { continue; }
      }
      const 파일 = 로컬경로(이름, cwd);
      const 제출첨부 = 보고 === '출품' && 파일 && /[/\\]제출[/\\]/.test(파일) && /\.(?:hwpx?|pdf|png|jpe?g)$/i.test(파일);
      if (!제출첨부 && !영상파일.test(이름)) continue;
      // 아직 완료를 말하지 않았다면 실제 본편·결과 파일을 안내한 문맥만 뒤의 게시 보고에 이어 쓴다.
      if (!보고 && !/(?:본편|최종|완성|결과\s*파일|숏폼|쇼츠|final)/i.test(앞 + 표기)) continue;
      const 편 = 파일 ? 경로의편(path.dirname(파일), 알려진편) : null;
      // 문장 속 파일 이름만으로 앞서 확인한 절대 경로를 덮지 않는다.
      if (!편 && !/[/\\]/.test(이름) && !m[2]) continue;
      if (제출첨부) 출품첨부.add(편);
      else {
        대상.add(편);
        if (/본편/.test(표기) || /(?:본편|episode_16x9)/i.test(path.basename(파일 || 이름))
          || /본편\s*(?:파일|경로|파일\s*경로)?\s*[:：]?\s*$/.test(앞)) 본편경로.add(편);
      }
    }
  }
  if (출품첨부.size) return 출품첨부;
  if ((!보고 || 보고 === '공개') && 본편경로.size) return 본편경로;
  return 대상;
}

class 세션관문 {
  constructor() {
    this.영상기준호출 = false;
    this.표읽기 = new Set();
    this.편들 = new Set();
    this.표시경로 = new Map();
    this.작업편 = new Set();
    this.최근안내 = null; // { 편, cwd }. 어느 편인지 가릴 수 없는 안내는 편이 null이다.
    this.선언횟수 = 0;
    this.편별선언시각 = new Map();
  }

  // 같은 폴더의 연결 경로나 대소문자 표기는 처음 확인한 경로로 표시한다.
  편경로(편) {
    if (!편 || this.편들.has(편)) return 편;
    let 실제;
    try { 실제 = fs.realpathSync.native(편); } catch { return 편; }
    if (!this.표시경로.has(실제)) this.표시경로.set(실제, 편);
    return this.표시경로.get(실제);
  }

  작업(편) {
    편 = this.편경로(편);
    this.편들.add(편);
    this.작업편.add(편);
    if (this.최근안내?.편 !== 편) this.최근안내 = null;
  }

  파일(이름, cwd, 도구, 호출id) {
    if (도구 === 'Read' && 맡기기표.test(이름)) this.표읽기.add(호출id);
    if (컷표.test(이름)) {
      const 파일 = 로컬경로(이름, cwd);
      if (파일) {
        const 편 = path.dirname(파일);
        if (도구 === 'Write' || 도구 === 'Edit') this.작업(편);
        else this.편들.add(this.편경로(편)); // 참고 컷표도 읽는다. 읽기만 한 편을 경로 없는 선언의 대상으로 삼지 않는다.
      }
    } else if (도구 === 'Write' && 영상파일.test(이름)) {
      const 파일 = 로컬경로(이름, cwd);
      const 편 = 파일 && 경로의편(path.dirname(파일), this.편들);
      if (편) this.작업(편);
    }
  }

  명령(글, cwd, 호출id) {
    if (!/영상기준\.js|새편\.js|단계별_맡기기\.md|컨셉주전\.json|컷표\.json|크레딧내기\.py|드리미나내기\.py|해피완내기\.py|오리지널5종제작\.py|ffmpeg/i.test(글)) return;
    for (const 낱말 of 명령묶음(글)) {
      const [실행, ...인자] = 낱말;
      const 도구 = path.basename(실행).toLowerCase();
      if (['cd', 'set-location', 'pushd'].includes(도구)) {
        cwd = 로컬경로(인자.at(-1), cwd);
        continue;
      }
      const 스크립트 = 인자[0] && 로컬경로(인자[0], cwd);
      if (['node', 'node.exe'].includes(도구) && /(?:^|[/\\])tools[/\\](?:영상기준|새편)\.js$/i.test(스크립트 || 인자[0])) {
        if (인자[0].endsWith('영상기준.js')) this.영상기준호출 = true;
        const 편인자 = 인자.find((값, i) => i > 0 && !값.startsWith('-') && 인자[i - 1] !== '--종류');
        if (편인자 && !['LAB', '그래픽', '컷표영상', '부품'].includes(편인자)) {
          const 편 = 로컬경로(편인자, cwd);
          if (편) this.작업(컷표.test(편) ? path.dirname(편) : 편);
        }
        continue;
      }
      if (/^ffmpeg(?:\.exe)?$/.test(도구) && 인자.length) this.파일(인자.at(-1), cwd, 'Write', 호출id);
      const 위치 = 파이썬위치(낱말);
      const 이름 = 낱말[위치];
      if (/(?:^|[/\\])오리지널5종제작\.py$/.test(이름)) {
        const 뒤 = 낱말.slice(위치 + 1);
        const 시작 = 뒤.indexOf('submit-happywan');
        if (시작 >= 0) {
          const 옵션 = 뒤.indexOf('--폴더');
          let 값 = 옵션 >= 0 ? 뒤[옵션 + 1] : 뒤.find(x => x.startsWith('--폴더='))?.slice(5);
          if (!값) for (let i = 시작 + 1; i < 뒤.length; i++) {
            if (['--키파일', '--최대참조', '--대기분'].includes(뒤[i])) { i++; continue; }
            if (!뒤[i].startsWith('-')) { 값 = 뒤[i]; break; }
          }
          const 경로 = 로컬경로(값, cwd);
          if (경로) {
            const 폴더 = /\.json$/i.test(경로) ? path.dirname(경로) : 경로;
            this.작업(경로의편(폴더, this.편들) || 폴더);
          }
        }
      } else if (/(?:^|[/\\])(?:크레딧내기|드리미나내기|해피완내기)\.py$/.test(이름)) {
        for (const 값 of 위치인자(낱말.slice(위치 + 1))) {
          const 폴더 = 로컬경로(값, cwd);
          if (!폴더) continue;
          let 상태;
          try { 상태 = fs.statSync(폴더, { throwIfNoEntry: false }); } catch { continue; }
          if (상태 ? !상태.isDirectory() : !/꾸러미$|[/\\]/.test(값)) continue;
          const 기본편 = path.basename(폴더) === '꾸러미' ? path.dirname(폴더) : 폴더;
          this.작업(경로의편(폴더, this.편들) || 기본편);
        }
      }
      const 읽기 = ['cat', 'get-content', 'gc', 'type', 'head', 'tail', 'less'].includes(도구);
      if (읽기 || 위치 >= 0 || /^node(?:\.exe)?$/.test(도구)) {
        for (const 값 of 인자) {
          if (값.includes('>')) break;
          this.파일(값, cwd, 읽기 ? 'Read' : 도구, 호출id);
        }
      }
    }
  }

  답(글, cwd, 때, 영상문맥) {
    const 본 = 글.replace(/~~~[\s\S]*?(?:~~~|$)|\x60{3}[\s\S]*?(?:\x60{3}|$)/g, '').replace(/^\s*>.*$/gm, '').replace(/\*\*/g, '');
    const 영상 = 영상문맥 || this.영상기준호출 || this.표읽기.size > 0 || this.편들.size > 0
      || /(?:영상|본편)|\.(?:mp4|mov|webm|m4v)\b/i.test(본);
    const 보고 = 완성보고(본, 영상);
    const 대상 = new Set(Array.from(안내한편(본, cwd, this.편들, 보고), 편 => this.편경로(편)));
    // '출품 제출 완료'는 다른 종류의 공모에도 쓰인다. 본문에 영상 근거가 없으면 실제 편 표식으로 확인한다.
    if (보고 === '출품' && !영상 && !(cwd && 편표식(cwd)) && ![...대상].some(편 => 편 && 편표식(편))) return;
    if (대상.size) {
      for (const 편 of 대상) if (편) this.작업(편);
      this.최근안내 = { 편: 대상.size === 1 ? [...대상][0] : null, cwd };
    }
    if (!보고) return;
    if (!대상.size) {
      if (cwd && cwd !== this.최근안내?.cwd && 편표식(cwd)) 대상.add(this.편경로(cwd));
      else if (this.최근안내) 대상.add(this.최근안내.편);
      else 대상.add(this.작업편.size === 1 ? [...this.작업편][0] : null);
    }
    this.선언횟수++;
    for (const 편 of 대상) {
      if (!this.편별선언시각.has(편)) this.편별선언시각.set(편, []);
      this.편별선언시각.get(편).push(때);
    }
  }

  결과() {
    const 편별관문 = [];
    const 경고 = [];
    // 완료 보고가 있으면 그 보고의 대상만 대조한다. 다른 편을 읽거나 작업한 이력이 섞여도 대신 통과하지 않는다.
    const 대상 = this.선언횟수 ? this.편별선언시각.keys() : (this.작업편.size ? this.작업편 : this.편들);
    for (const 편 of 대상) {
      const 시각들 = this.편별선언시각.get(편) || [];
      if (!편) {
        // 실제 편이 같은지 확인할 수 없는 선언들은 각각 확인 대상으로 둔다.
        for (const 때 of 시각들) 경고.push({ 편, 때, 사유: '편 폴더 확인 필요', 누락: [] });
        continue;
      }
      let 기록;
      try { 기록 = 관문파일(편); } catch { 기록 = null; }
      const 편경고 = 편의경고(편, 기록, 시각들);
      if (편경고) 경고.push(편경고);
      편별관문.push({
        편, 굽기전: 기록 && 기록.굽기전.length > 0, 마감: 기록 && 기록.마감.length > 0,
        마감교차검수보고서: 기록 && 기록.마감교차검수보고서,
        완성선언: 시각들.length > 0, 선언횟수: 시각들.length, 경고건수: 편경고 ? 1 : 0,
      });
    }
    return {
      영상기준호출: this.영상기준호출, 맡기기표확인: this.표읽기.size > 0, 완성선언: this.선언횟수 > 0,
      선언횟수: this.선언횟수, 경고건수: 경고.length, 편별관문, 경고,
    };
  }
}

module.exports = { 세션관문, 명령묶음, 파이썬위치 };
