'use strict';
// Git 반영과 작업본 따라가기만 맡는다. 운영 사본·장부 재시도는 호출자가 조율한다.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const 잠금도구 = require('../git잠금.js');
const 공개검사 = require('../공개검사.js');
/** push 전 짝 검사·관련 시험·CI 빨간불 경고 — 도구를 골라 복사해 도는 시험 사본처럼 파일이 없으면 그 검사만 건너뛴다. */
const 있으면 = (이름) => { try { return require(이름); } catch (e) { if (e && e.code === 'MODULE_NOT_FOUND' && String(e.message).includes(이름.slice(2))) return null; throw e; } };
const 짝검사 = 있으면('../짝검사.js');
const 관련시험 = 있으면('../관련시험.js');
const 일꾼시험 = 있으면('../일꾼시험.js'); // push 전 관련 시험을 일꾼 서버에서 먼저 돈다(11-26) — 못 쓰면 이 PC에서 돈다
const 좁히기도구 = 있으면('./올리기전좁히기.cjs'); // push 전에는 바꾼 파일과 직접 이어진 시험만 돌고, 몇 단계 건너 이어진 시험은 push 뒤 GitHub가 본다(12-19)
const ci빨간불 = 있으면('../ci빨간불.js');
const 낡은곳 = 있으면('../낡은곳.js');
const 검사이력 = 있으면('./검사이력.js'); // 편 검사이력 함께 담기(12-17, 편검사이력들) — 편인가 · HISTORY만 쓴다

const { 조각만들기, 고름읽기, 조각얹기, 줄끝맞추기, 줄나누기, 줄잇기, 줄차이, 공용문서인가, 패치분류 } = require('./git-commit-core.cjs');
const { 쌓기, 올릴판검사, 세판합치기, 검사멈춤이유 } = require('./git-commit-plan.cjs');
const { replaceFile } = require('./backup-primitives.cjs');
const 문서상한 = require('./문서상한.js');
const 비코드도구 = 있으면('./비코드푸시.cjs'); // 비코드·영상 편 푸시는 로컬 관련 시험을 생략한다(12-20) — 공개 검사·짝 검사는 그대로
const {
  git도구, 저장소찾기, 경로맞추기, 잠깐, 별도인덱스, 날차이읽기, 블롭, 블롭읽기, 블롭쓰기, 글아닌경로, 조상인가, git버전확인,
  잠금기다리기, 줄바꿈채우기, 줄셈, 뚜렷한줄, 글로, 바이트로, 보이게, 이진인가, 멈춤, 사용법오류,
  트리항목들, 고름맞추기, 조각보기, 메시지만들기, 남의스테이징, 통째담아대조, 인덱스차이, 원격받기,
} = require('./git-commit-core.cjs');

const 다시한도 = 5;
/** 가볍게가 빼는 폴더(10-20 origin 추적 크기: 캐릭터 1.35GB · 홍보물 0.56GB · 라디오 0.22GB, 전체 4.15GB). */
const 가볍게뺄 = ['docs/캐릭터', 'docs/홍보물', 'docs/라디오'];
/**
 * 폴더째가 아니라 소리·그림 파일만 빼는 곳(11-02 유호님 「세 가지 다 해」 — 사본이 하루 수십 GB씩 쌓임). docs/마케팅 추적 1.99GB 가운데
 * 이 확장자가 1.79GB다. 글·코드·json은 남겨 마케팅 문서·스크립트를 고치는 세션은 그대로 일한다. 다시 구운 파일은 올리기가 꺼내 올린다(가린자리꺼내기).
 */
const 가볍게미디어 = { 폴더: 'docs/마케팅', 확장자: ['wav', 'png', 'jpg', 'jpeg', 'webp', 'mp3', 'm4a', 'mp4', 'mov'] };
const 가볍게미디어식 = new RegExp(`^${가볍게미디어.폴더}/.+\\.(${가볍게미디어.확장자.join('|')})$`, 'i');
/** 가볍게가 작업본에서 빼는 자리인가(되살렸는지는 보지 않는다). */
const 가볍게가린자리 = (p) => 가볍게뺄.some((d) => p.startsWith(`${d}/`)) || 가볍게미디어식.test(p);
const 백업보관일 = 7;
/** 따라가기가 짝을 찾아 볼 「이 가지에만 있는 커밋」 수. 넘으면 짝을 찾지 않고 멈춘다. */
const 가지만한도 = 200;
/**
 * 3방향 바탕을 맞출 때 읽는 그 경로의 origin 판 수(새것부터). 60개로 자르니 반나절 막힌 공용 작업본(트랙 104판 뒤)에서 작업본이 받은 옛 판이 창
 * 밖이라 「쓰는 중인 줄」로 보여 멈췄다(10-22 저녁 WORLD TOPIK 줄). 시험은 SYNK_이력판한도로 줄여 잰다.
 */
const 이력판한도 = Number(process.env.SYNK_이력판한도) || 400;
const 환경수 = (이름, 기본) => { const v = process.env[이름]; return v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : 기본; };
/** 공용 작업본 따라가기: 이 초 안에 저장된 고치는 파일은 합치지 않고 다음 번으로 남긴다(세션이 쓰는 중일 수 있다). */
const 저장중초 = () => 환경수('SYNK_따라가기_저장중초', 20);
/** 공용 작업본 따라가기: 고치는 파일을 합쳐 보는 데 쓸 시간. 넘으면 나머지는 남긴다 — 남기는 것은 언제나 안전하고 다음 번에 잇는다. */
const 계획한도초 = () => 환경수('SYNK_따라가기_계획한도초', 420);
/** 이 줄 수를 넘는 글 파일은 공용 작업본에서 3방향으로 재지 않고 남긴다 — 생성 묶음의 줄 짝 맞추기가 수억 쌍까지 돌았다(10-28 WORLD 묶음 19,500 × 23,277줄). */
const 합칠줄한도 = 8000;
/** 다른 세션의 따라가기가 끊겼다고 보는 나이 */
const 따라가기잠금한도ms = 30 * 60000;
const 따라가기잠금참조 = 'refs/synk/따라가기잠금';
const 좋은결과 = new Set(['미리 보기', '올림', '올릴 것 없음', '따라감', '이미 최신', '가볍게 함', '되살림']);
/** 공용 작업본에 꼬리가 다시 생겼을 때(2026-10-20 정리 뒤 로컬 master에 커밋이 쌓임) 할 일 */
const 꼬리안내 = '꼬리 커밋은 먼저 `node tools/내커밋.js 올리기 <커밋…> --실행`으로 origin에 올리고, docs/현장노트/git_줄끝_잠금.md 「공용 작업본 꼬리 정리」대로 master를 origin의 조상으로 되돌린다';

// ── 맥락 ────────────────────────────────────────────────────────────────────

/**
 * 옵션: 저장소 · 원격 · 가지 · 시험용 잠깐(ms) · 잠금살피기() · 잠금한도ms · 시험고리 {push직전, 가지옮기기직전, 따라가기쓰기직전, 읽은나무직전, 색인재검사뒤}
 * 옮김표시 {적기(값), 지우기(), 장부인가(경로), 놓기(저장소, 경로, 원래, 결과)} — 운영 사본만 준다(tools/운영사본.js). 따라가기실행이 작업 파일을 건드리기 직전에 적고 다 옮기면
 * 지운다. 놓기가 있으면 겹친 파일과 장부를 작업본에서 떼지 않는다(떼지않을판들)
 */
function 맥락(옵션 = {}) {
  const 저장소 = 저장소찾기(옵션.저장소 || process.cwd());
  const git = git도구(저장소);
  git버전확인(git, [2, 43], 'merge-file --object-id');
  const [gitdir, 공용gitdir, 인덱스파일] = git.글(['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir', '--git-path', 'index']).split('\n');
  let 가지 = null;
  try { 가지 = git.글(['symbolic-ref', '-q', 'HEAD']) || null; } catch (_) {}
  const 잠금 = `${path.resolve(인덱스파일)}.lock`;
  return {
    저장소, 기준폴더: 옵션.저장소 ? 저장소 : process.cwd(), git,
    gitdir: path.resolve(gitdir), 공용gitdir: path.resolve(공용gitdir),
    /** 메인 작업본이면 공용(여러 세션이 같이 쓴다), 연결 작업본(워크트리)이면 그 세션 것 */
    공용: path.resolve(gitdir) === path.resolve(공용gitdir),
    가지, 원격: 옵션.원격 || 'origin', 원격가지: 옵션.가지 || 'master',
    잠깐: 옵션.잠깐 || 잠깐,
    잠금살피기: 옵션.잠금살피기 || (() => 잠금도구.살피기(저장소, { 잠금 })),
    한도: { 잠금: 20000, ...(옵션.잠금한도ms || {}) },
    고리: 옵션.시험고리 || {},
    옮김표시: 옵션.옮김표시 || null,
  };
}

const 받기 = (c) => 원격받기(c.git, c.원격, c.원격가지, { 쉬기: c.잠깐 });

function 머리(c) {
  return c.git.글(['rev-parse', '--verify', 'HEAD^{commit}']);
}

/** 공용 작업본 master에 origin에 없는 커밋(꼬리)이 있으면 그 수 */
function 꼬리수(c, B, O) {
  if (조상인가(c.git, B, O)) return 0;
  return Number(c.git.글(['rev-list', '--count', `${O}..${B}`]));
}

function 진행중작업(c) {
  for (const f of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply', 'BISECT_LOG']) {
    if (fs.existsSync(path.join(c.gitdir, f))) throw new 멈춤(`진행 중인 git 작업이 있다(${f}) — 끝난 뒤 다시 한다`);
  }
}

// ── 커밋 C 만들기(가지는 그대로) ─────────────────────────────────────────────

/**
 * B 바탕 별도 인덱스에 준 경로(모두면 바뀐 것 전부)를 얹어 커밋 C를 만든다. ref는 건드리지 않는다.
 * → {결과:'만듦', C, 바뀜, 조각보기} | {결과:'올릴 것 없음'|'멈춤', …}
 */
/**
 * 가볍게로 뺀 자리에 바뀌거나 새로 생긴 파일이 있으면 그 파일만 sparse 무늬에 더해 꺼낸다(덮어쓰지 않는다 — 11-02 재현).
 * 그러지 않으면 별도 인덱스의 `add -A`가 sparse 밖 경로를 소리 없이 건너뛰어, 다시 구운 vo wav가 커밋에서 빠진다(Fable 설계 검토 P1-2).
 * 경로들을 주면 그 안만 본다. 꺼낸 경로 목록을 돌려준다.
 */
function 가린자리꺼내기(git, 경로들) {
  const 켜짐 = git.돌리기(['config', '--bool', '--get', 'core.sparseCheckout'], { 허용: null });
  if (String(켜짐.stdout).trim() !== 'true') return [];
  const 범위 = 경로들 ? ['--', ...경로들] : [];
  const 꺼낼 = git(['--no-optional-locks', 'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all', ...범위]).toString('utf8')
    .split('\0').filter(Boolean).map((줄) => 줄.slice(3)).filter((p) => 가볍게가린자리(p) && !p.endsWith('/'));
  if (!꺼낼.length) return [];
  const 무늬 = 꺼낼.map((p) => `/${p.replace(/[[\]*?\\!#]/g, '\\$&')}`);
  const r = git.돌리기(['sparse-checkout', 'add', '--stdin'], { input: `${무늬.join('\n')}\n`, 허용: null });
  if (r.status !== 0) throw new 멈춤(`가볍게로 뺀 자리의 바뀐 파일 ${꺼낼.length}개를 꺼내지 못했다 — ${String(r.stderr).trim()} · \`node tools/바로올리기.js 가볍게 --되살림 <폴더> --실행\` 뒤 다시`);
  return 꺼낼;
}

function C만들기(c, 머리B, 일) {
  const { git } = c;
  const 저장 = c.저장;
  가린자리꺼내기(git, 일.모두 ? null : 일.경로들);
  const 남긴 = 남김바탕(c, 머리B, 일);
  const B = 남긴.바탕;
  const 인덱스 = 별도인덱스(git, B);
  try {
    const 통째 = 일.경로들.filter((p) => !일.조각.has(p) || 일.조각.get(p) === '전부');
    const 고른 = 일.경로들.filter((p) => 일.조각.has(p) && 일.조각.get(p) !== '전부');
    const 차이 = () => 인덱스차이(git, B, 인덱스.env);
    let 바뀜 = [];
    if (일.모두 || 통째.length) {
      바뀜 = 통째담아대조(git, B, 인덱스.env, 일.모두 ? null : 통째, 일.조각);
    }
    const 변환경로 = new Set(바뀜.filter(e => e.변환됨).map(e => e.경로));
    const 조각들 = [];
    const 바탕항 = 트리항목들(git, B, 고른);
    for (const p of 고른) {
      const 파일 = path.join(c.저장소, p);
      if (!fs.existsSync(파일) || !fs.statSync(파일).isFile()) throw new 멈춤(`${p}: 작업본에 파일이 없다 — 조각은 있는 파일에서만 고른다`);
      const 항 = 바탕항.get(p);
      const 바탕블롭 = 항 ? 블롭(git, 저장, 항.sha) : Buffer.alloc(0);
      const 새 = fs.readFileSync(파일);
      if (이진인가(새) || 이진인가(바탕블롭)) throw new 멈춤(`${p}: 바이너리라 조각을 고를 수 없다`);
      const { B: 바탕줄, N, 묶음 } = 조각만들기(글로(바탕블롭), 글로(새));
      const 고름 = 고름맞추기(일.조각.get(p), 묶음, p);
      let 글 = 줄잇기(조각얹기(바탕줄, N, 묶음, 고름));
      if (항 && !일.줄끝그대로) 글 = 줄끝맞추기(글로(바탕블롭), 글).글;
      const sha = 블롭쓰기(git, 저장, 바이트로(글));
      git(['update-index', '--add', '--cacheinfo', `${항 ? 항.모드 : '100644'},${sha},${p}`], { env: 인덱스.env });
      조각들.push(조각보기(p, 묶음, 바탕줄, N, 고름));
    }

    if (고른.length) 바뀜 = 차이();
    if (!일.모두) {
      const 밖 = 바뀜.filter((e) => !일.경로들.some((p) => e.경로 === p || e.경로.startsWith(`${p}/`)));
      if (밖.length) throw new 멈춤(`준 경로 밖이 섞였다: ${밖.map((e) => e.경로).join(', ')}`);
    }
    if (!바뀜.length) return { 결과: '올릴 것 없음', 이유: '준 경로가 바탕과 같다' };
    const 하위저장소 = 바뀜.filter((e) => e.옛모드 === '160000' || e.새모드 === '160000');
    if (하위저장소.length) throw new 멈춤(`하위 git 저장소(gitlink)가 섞였다 — 이 도구로 올리지 않는다: ${하위저장소.map((e) => e.경로).join(', ')}`);
    if (c.공용) {
      const 정확히 = new Set(일.경로들);
      const 폴더에서 = 바뀜.filter((e) => !정확히.has(e.경로));
      if (폴더에서.length && !일.폴더) {
        return {
          결과: '멈춤', 폴더파일: 폴더에서.map((e) => ({ 경로: e.경로, 상태: !e.옛 ? '추가' : !e.새 ? '지움' : '수정' })),
          이유: '공용 작업본에서 폴더 경로는 그 아래 남의 미커밋 수정·새 파일까지 올린다. 아래 파일 가운데 내 것만 하나씩 주거나, 모두 내 것이면 --폴더를 붙인다',
        };
      }
      블롭읽기묶음(c, 바뀜.flatMap((e) => [e.옛, e.새]));
      const 막힌 = [];
      for (const e of 바뀜) {
        if (!e.옛 || 일.조각.has(e.경로) || !공용문서인가(e.경로)) continue;
        const 파일 = path.join(c.저장소, e.경로);
        const 새 = e.새 && fs.existsSync(파일) ? fs.readFileSync(파일) : Buffer.alloc(0);
        const { B: 바탕줄, N, 묶음 } = 조각만들기(글로(블롭(git, 저장, e.옛)), 글로(새));
        막힌.push(조각보기(e.경로, 묶음, 바탕줄, N, null));
      }
      if (막힌.length) {
        return {
          결과: '멈춤', 조각보기: 막힌,
          이유: `공용 작업본에서 여러 세션이 같이 고치는 문서는 통째로 올리지 않는다(${막힌.map((x) => x.경로).join(', ')}) — 아래 조각 가운데 내 것만 --조각 <경로>=<조각>[,<조각>…]으로 고른다. 바뀐 곳이 모두 내 것이면 =전부`,
        };
      }
    }

    // 줄끝은 바탕 판을 따른다(통째로 올린 경로)
    const 글아님 = 글아닌경로(git, 바뀜.filter((e) => e.옛 && e.새).map((e) => e.경로));
    const 줄끝고침 = [];
    for (const e of 일.줄끝그대로 ? [] : 바뀜) {
      if (!e.옛 || !e.새 || (일.조각.has(e.경로) && 일.조각.get(e.경로) !== '전부')) continue;
      if (!/^100(644|755)$/.test(e.새모드) || 글아님.has(e.경로)) continue;
      const 바탕블롭 = 블롭(git, 저장, e.옛), 새블롭 = 블롭(git, 저장, e.새);
      if (이진인가(바탕블롭) || 이진인가(새블롭)) continue;
      const r = 줄끝맞추기(글로(바탕블롭), 글로(새블롭));
      if (!r.고친줄) continue;
      e.새 = 블롭쓰기(git, 저장, 바이트로(r.글));
      git(['update-index', '--cacheinfo', `${e.새모드},${e.새},${e.경로}`], { env: 인덱스.env });
      줄끝고침.push({ 경로: e.경로, 줄: r.고친줄 });
    }
    if (줄끝고침.length) {
      바뀜 = 차이();
      if (!바뀜.length) return { 결과: '올릴 것 없음', 이유: '줄끝만 바탕과 다르다 — 바탕 판의 줄끝을 따르면 바뀐 것이 없다(줄끝을 일부러 바꾸는 커밋이면 --줄끝그대로)' };
    }
    if (c.공용) {
      // 남긴 경로의 공용 인덱스 항목은 바탕이 아니라 HEAD 판이다 — 그 판은 남의 스테이징이 아니다
      const 걸림 = 남의스테이징(git, 바뀜.map((e) => (남긴.머리판.has(e.경로) ? { ...e, 옛: 남긴.머리판.get(e.경로) } : e)));
      if (걸림.length) return { 결과: '멈춤', 걸림, 이유: '공용 인덱스에 내 경로의 다른 스테이징이 있다 — 남이 올려 둔 것일 수 있어 손대지 않았다' };
    }
    const 트리 = git.글(['write-tree'], { env: 인덱스.env });
    const C = git.글(['commit-tree', 트리, '-p', B, '-F', '-'], { input: Buffer.from(일.메시지 || '(미리 보기)\n', 'utf8') });
    return { 결과: '만듦', C, 바뀜, 조각보기: 조각들, 줄끝고침, 변환경로 };
  } finally {
    인덱스.치우기();
  }
}

function 블롭읽기묶음(c, shas) {
  for (const s of shas) if (s) 블롭(c.git, c.저장, s);
}

// ── 따라가기 ────────────────────────────────────────────────────────────────

/** git status -z → 경로 → {x, y}. 옮긴 항목은 옛 경로도 지움으로 넣는다. */
function 상태읽기(git) {
  const 칸 = git(['--no-optional-locks', 'status', '--porcelain=v1', '-z', '--untracked-files=all', '--ignore-submodules=all']).toString('utf8').split('\0');
  const 결과 = new Map();
  for (let i = 0; i < 칸.length; i++) {
    const s = 칸[i];
    if (!s) continue;
    const x = s[0], y = s[1], p = s.slice(3);
    // 인덱스에서 지운 경로에 작업본 파일이 남으면 「D 」 뒤에 「??」가 또 나온다 — 미추적 줄이 스테이징을 가리지 않게 한다
    if (x === '?' && 결과.has(p)) continue;
    결과.set(p, { x, y });
    if (x === 'R' || x === 'C') {
      const 옛 = 칸[++i];
      if (옛 && x === 'R') 결과.set(옛, { x: 'D', y: ' ', 이름바꿈: true });
    }
  }
  return 결과;
}

function 파일읽기(파일) {
  try {
    const st = fs.lstatSync(파일);
    if (st.isDirectory()) return { 폴더: true };
    return { 바이트: fs.readFileSync(파일) };
  } catch (e) {
    if (e.code === 'ENOENT') return { 없음: true };
    if (e.code === 'ENOTDIR') return { 없음: true, 부모가파일: true };
    throw e;
  }
}

function 줄수세기(버퍼) {
  let n = 0;
  for (let i = 버퍼.indexOf(10); i !== -1; i = 버퍼.indexOf(10, i + 1)) n++;
  return n;
}

/** 작업본에 쓸 바이트(체크아웃과 같은 변환). 이 단계에서 꺼낸바이트미리로 묶어 읽어 둔 판이 있으면 그것을 쓴다. */
function 꺼낸바이트(c, sha, 경로) {
  const 미리 = c.꺼냄 ? c.꺼냄.get(`${sha} ${경로}`) : undefined;
  if (미리) return 미리;
  return c.git(['cat-file', `--path=${경로}`, '--filters', sha]);
}

/** 미리 묶어 읽는 blob 크기 한도(하나 · 한 번에) — 넘는 것은 전처럼 꺼낼 때 하나씩 읽는다(큰 미디어를 한꺼번에 메모리에 올리지 않는다). */
const 꺼냄하나한도 = 8 * 1024 * 1024, 꺼냄묶음한도 = 64 * 1024 * 1024;
/** 묶음 입력 한 줄(「<sha> <경로>」)로 그대로 넘길 수 있는 경로 — git이 앞뒤 공백을 다르게 볼 수 있는 경로 · 제어 문자 경로는 하나씩 읽는다. */
const 묶을경로 = (p) => typeof p === 'string' && p.length > 0 && p === p.trim() && !/[\u0000-\u001f]/.test(p);

/**
 * (sha, 경로) 쌍의 꺼낸 판을 `cat-file --batch --filters` 한 번으로 읽어 c.꺼냄에 둔다 — 경로마다 git을 띄우면 받은 새 경로 300개에 600번 · 4분이
 * 걸렸다(11-10 실측, 시험 「새 경로 목록이 Windows 명령 길이를 넘어도」). 필터는 그 순간 작업본 · 인덱스의 .gitattributes를 따르므로, 작업본을 바꾸는
 * 단계마다 그 단계 앞에서 새로 읽고(여기서 먼저 비운다) 단계가 끝나면 호출자가 비운다(c.꺼냄 = null). 묶음에 .gitattributes가 끼면 쓰는 차례에 따라
 * 뒤 파일의 변환이 달라질 수 있어 묶지 않는다. 큰 blob · 이상한 경로도 묶지 않는다. 무엇이든 어긋나면 묶음을 버린다 — 꺼낼 때 하나씩 읽는다(전과 같다).
 * 묶음 출력의 머리 크기는 필터 **전** 크기라(git 2.56 실측 — 「x\ny\n」 머리 4 · 내용 「x\r\ny\r\n」 6바이트) 크기로 내용 끝을 못 찾는다.
 * 그래서 쌍마다 없는 sha(이번 묶음의 무작위 값) 한 줄을 끼워, 그 「<값> missing」 줄을 끝 표시로 쓴다.
 */
function 꺼낸바이트미리(c, 쌍들) {
  c.꺼냄 = null;
  const 고유 = new Map();
  for (const [sha, p] of 쌍들) if (sha && 묶을경로(p)) 고유.set(`${sha} ${p}`, [sha, p]);
  if (고유.size < 2 || [...고유.values()].some(([, p]) => /(^|\/)\.gitattributes$/.test(p))) return;
  try {
    const 크기 = new Map();
    const shas = [...new Set([...고유.values()].map(([sha]) => sha))];
    for (const 줄 of c.git(['cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize)'], { input: `${shas.join('\n')}\n` }).toString('utf8').split('\n')) {
      const m = /^([0-9a-f]+) blob (\d+)$/.exec(줄);
      if (m) 크기.set(m[1], Number(m[2]));
    }
    const 묶음들 = [];
    let 지금 = [], 합 = 0;
    for (const [sha, p] of 고유.values()) {
      const n = 크기.get(sha);
      if (n === undefined || n > 꺼냄하나한도) continue;
      if (지금.length && 합 + n > 꺼냄묶음한도) { 묶음들.push(지금); 지금 = []; 합 = 0; }
      지금.push([sha, p]); 합 += n;
    }
    if (지금.length) 묶음들.push(지금);
    const 맵 = new Map();
    for (const 묶음 of 묶음들) {
      const 표 = crypto.randomBytes(20).toString('hex');
      const 끝표 = Buffer.from(`\n${표} missing\n`, 'utf8');
      const 출력 = c.git(['cat-file', '--batch', '--filters'], { input: Buffer.from(`${묶음.map(([sha, p]) => `${sha} ${p}\n${표} 끝\n`).join('')}`, 'utf8') });
      let q = 0;
      for (const [sha, p] of 묶음) {
        const 줄끝 = 출력.indexOf(0x0a, q);
        if (줄끝 < 0 || !new RegExp(`^${sha} blob \\d+$`).test(출력.subarray(q, 줄끝).toString('utf8'))) return;
        const 끝 = 출력.indexOf(끝표, 줄끝 + 1);
        if (끝 < 0) return;
        맵.set(`${sha} ${p}`, 출력.subarray(줄끝 + 1, 끝));
        q = 끝 + 끝표.length;
      }
      if (q !== 출력.length) return;
    }
    if (맵.size) c.꺼냄 = 맵;
  } catch (_) { c.꺼냄 = null; }
}

/** 이 경로로 git add 하면 생길 blob의 sha(줄끝 정규화 같은 clean 필터를 거친다). 객체는 쓰지 않는다. */
function 깨끗한sha(c, 경로, 바이트) {
  return c.git.글(['hash-object', `--path=${경로}`, '--stdin'], { input: 바이트 });
}

// ── 공용 작업본: 겹친 경로만 남기고 옮기기(2026-11-03) ──────────────────────────
//
// HEAD는 커밋 하나라 경로마다 다른 판에 둘 수 없다. 그래서 공용 작업본은 겹치지 않는 경로를 모두 옮기고, 겹친 경로는 작업본 바이트를 그대로 둔 채
// 「그 파일이 어느 판에서 나왔는가」(바탕 blob · 그때의 커밋)를 <git 폴더>/바로올리기-남김.json에 적는다. 그 경로의 공용 인덱스는 HEAD 판이라 상태는 « M»이다.
// 이 기록이 없으면 HEAD 대비 차이에 origin의 새 줄이 「지운 줄」로 보여, 그 파일을 올릴 때 origin의 줄을 지운다(10-21 사고). 그래서
//   따라가기: 남긴 경로를 바뀐 경로에 더해 기억한 바탕으로 다시 합쳐 본다 · 올리기: 기억한 바탕 위에 내 변경을 만든다(남김바탕) · 기록을 못 읽으면 멈춘다.
// 워크트리는 그 세션 것이라 전처럼 하나라도 겹치면 옮기지 않는다(세션이 바로 풀 수 있다). 운영 사본도 연결 작업본이라 그대로다.

const 남김파일 = (c) => path.join(c.gitdir, '바로올리기-남김.json');
const 따라가기기록파일 = (c) => path.join(c.gitdir, '바로올리기-따라가기.jsonl');

/** 경로 → {바탕: blob sha|null, 커밋, 이유, 때}. 기록이 깨졌으면 멈춘다 — 바탕을 모른 채 옮기거나 올리면 origin의 줄을 지운다. */
function 남김읽기(c) {
  if (!c.공용) return new Map();
  let 글;
  try { 글 = fs.readFileSync(남김파일(c), 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return new Map();
    throw new 멈춤(`남긴 경로 기록을 읽지 못했다(${남김파일(c)}) — ${e.message}`);
  }
  try { return new Map(Object.entries(JSON.parse(글).경로)); } catch (e) {
    throw new 멈춤(`남긴 경로 기록이 깨졌다(${남김파일(c)}) — 바탕을 몰라 옮기거나 올리지 않는다. 그 파일을 고치거나, 남긴 경로마다 작업본 바이트를 사본으로 두고 지운다`);
  }
}

function 남김쓰기(c, 맵) {
  if (!맵.size) { fs.rmSync(남김파일(c), { force: true }); return; }
  바꿔쓰기(남김파일(c), Buffer.from(`${JSON.stringify({ 경로: Object.fromEntries(맵) }, null, 2)}\n`, 'utf8'));
}

/** update-index -z --index-info 한 줄. sha가 없으면 지움. */
const 색인줄 = (모드, sha, p) => (sha ? `${모드} ${sha}\t${p}\0` : `0 ${'0'.repeat(40)}\t${p}\0`);

/** 올리기의 바탕: 이번에 올리는 경로에 남긴 경로가 있으면 HEAD에 그 경로만 기억한 바탕 판을 얹은 임시 커밋(어느 가지도 안 움직인다, push되지 않는다). */
function 남김바탕(c, 머리B, 일) {
  const 머리판 = new Map();
  const 남긴 = 남김읽기(c);
  const 닿는 = [...남긴].filter(([p]) => 일.경로들.some((q) => p === q || p.startsWith(`${q}/`)));
  if (!닿는.length) return { 바탕: 머리B, 머리판 };
  const { git } = c;
  const 머리항 = 트리항목들(git, 머리B, 닿는.map(([p]) => p));
  for (const [p] of 닿는) 머리판.set(p, 머리항.has(p) ? 머리항.get(p).sha : null);
  const 인덱스 = 별도인덱스(git, 머리B);
  try {
    git(['update-index', '--add', '--replace', '-z', '--index-info'], { env: 인덱스.env, input: 닿는.map(([p, x]) => 색인줄(x.모드 || (머리항.get(p) || {}).모드 || '100644', x.바탕, p)).join('') });
    const 트리 = git.글(['write-tree'], { env: 인덱스.env });
    const 바탕 = git.글(['commit-tree', 트리, '-p', 머리B, '-F', '-'], { input: Buffer.from('공용 작업본 남긴 경로의 바탕 판(임시, push되지 않는다)\n', 'utf8') });
    return { 바탕, 머리판 };
  } finally { 인덱스.치우기(); }
}

/** T에서 남길 경로만 HEAD(B) 판으로 돌린 나무 — read-tree가 그 경로의 인덱스 · 작업본을 건드리지 않게 한다. */
function 남긴나무(c, B, T, 남김) {
  if (!남김.length) return T;
  const { git } = c;
  const 경로들 = 남김.map((x) => x.경로);
  const B항 = 트리항목들(git, B, 경로들);
  const 인덱스 = 별도인덱스(git, T);
  try {
    git(['update-index', '--add', '--replace', '-z', '--index-info'], { env: 인덱스.env, input: 경로들.map((p) => { const h = B항.get(p); return 색인줄(h ? h.모드 : '100644', h ? h.sha : null, p); }).join('') });
    return git.글(['write-tree'], { env: 인덱스.env });
  } finally { 인덱스.치우기(); }
}

/**
 * 공용 작업본에서 도구가 통째로 다시 만드는 생성물(게시 성과 요약 · 실사 학습 한 장)의 바탕을 origin 판으로 옮긴다(2026-12-12, 서버자동화 받기).
 * 생성물은 줄 단위로 합치지 않는다 — 옛 바탕(남김) 위에서 다시 만든 요약은 origin이 그사이 바꾼 같은 줄과 겹쳐 「origin 위에 얹지 못한 경로」로
 * 장부 올리기까지 막았다(12-08 ~ 12-12, 장부 867줄이 공용 작업본에만 남음). 그래서 경로마다
 *   ① 작업본이 이미 origin 판 위(남김 바탕 또는 HEAD 판 = origin 판)면 그대로 둔다.
 *   ② 아니면 지킬것(경로, 작업본 바이트)이 false일 때만(도구가 쓴 그대로 — 사람 손 변경은 지킨다) 작업본을 origin 판 바이트로 바꾸고,
 *      남김 기록의 바탕을 origin 판(blob · 커밋)으로 적는다. 부른 쪽이 그 위에서 다시 만들어 올리면 올리기는 origin 판을 바탕으로 쌓는다.
 *      다시 만들기 전에 따라가기가 보면 작업본 = origin 판이라 「이미 같음」으로 풀린다.
 * 따라가기잠금 안에서 한다(남김 기록을 함께 고친다). 워크트리 · 운영 사본(공용 아님)에서는 하지 않는다.
 * 옵션: 저장소 · 경로들 · 지킬것(경로, 바이트) → bool · 기다림ms(따라가기잠금, 기본 120초) · 이유
 * → { 결과: '맞춤'|'그대로'|'바쁨'|'해당 없음', 바꿈: [경로], 건너뜀: [{경로, 이유}] }
 */
function 생성물바탕맞추기(옵션 = {}) {
  const c = 맥락({ 저장소: 옵션.저장소 });
  const 빈 = (결과) => ({ 결과, 바꿈: [], 건너뜀: [] });
  if (!c.공용) return 빈('해당 없음');
  const 잠금 = 따라가기잠금(c, Number.isFinite(옵션.기다림ms) ? 옵션.기다림ms : 120000);
  if (!잠금) return 빈('바쁨');
  try {
    진행중작업(c);
    const T = 받기(c);
    const B = 머리(c);
    const 경로들 = [...new Set((옵션.경로들 || []).map(String))];
    const T항 = 트리항목들(c.git, T, 경로들);
    const B항 = 트리항목들(c.git, B, 경로들);
    const 남김 = 남김읽기(c);
    const 바꿈 = [], 건너뜀 = [];
    try {
      for (const p of 경로들) {
        const t = T항.get(p);
        if (!t) { 건너뜀.push({ 경로: p, 이유: 'origin에 없는 경로' }); continue; }
        const e = 남김.get(p);
        const 바탕 = e ? e.바탕 : (B항.get(p) || {}).sha || null;
        if (바탕 === t.sha) continue;
        const 파일 = path.join(c.저장소, p);
        const 있음 = 파일읽기(파일);
        if (있음.폴더) { 건너뜀.push({ 경로: p, 이유: '작업본의 그 자리에 폴더가 있다' }); continue; }
        // 작업본에 없는 파일은 되살리지 않는다 — 사람이 지운 것일 수 있다(12-12 GPT GA3). 도구가 다시 만들면 그때 올리기가 겹침을 알린다.
        if (있음.없음) { 건너뜀.push({ 경로: p, 이유: '작업본에 파일이 없다 — 되살리지 않는다' }); continue; }
        const 지금 = 있음.바이트;
        if (typeof 옵션.지킬것 === 'function' && 옵션.지킬것(p, 지금)) { 건너뜀.push({ 경로: p, 이유: '사람이 고친 판으로 보여 지킨다' }); continue; }
        const 판 = 꺼낸바이트(c, t.sha, p);
        // 지킬것을 본 뒤 그사이 저장된 변경은 덮지 않는다 — 쓰기 직전에 한 번 더 읽어 본 바이트와 같을 때만 바꾼다
        const 다시 = 파일읽기(파일);
        if (다시.없음 || 다시.폴더 || !다시.바이트.equals(지금)) { 건너뜀.push({ 경로: p, 이유: '맞추는 사이 작업본 파일이 바뀌었다' }); continue; }
        if (!지금.equals(판)) 바꿔쓰기(파일, 판);
        남김.set(p, { 바탕: t.sha, 커밋: T, 이유: 옵션.이유 || '도구가 다시 만드는 생성물 — origin 판 위에서 다시 만든다(서버자동화 받기)', 때: new Date().toISOString(), 모드: t.모드 });
        바꿈.push(p);
      }
    } finally {
      // 뒤 경로에서 멈춰도 이미 origin 판으로 바꾼 파일의 바탕은 적어 둔다(12-12 GPT GA10 — 파일과 남김 바탕이 어긋나지 않게)
      if (바꿈.length) 남김쓰기(c, 남김);
    }
    return { 결과: 바꿈.length ? '맞춤' : '그대로', 바꿈, 건너뜀 };
  } finally { 잠금.풀기(); }
}

/** read-tree -m -u가 막은 경로(그 경로만 남기면 다시 할 수 있다) */
function 막힌경로(오류글) {
  return [...String(오류글).matchAll(/^error: (?:Entry|Untracked working tree file|Updating) '(.+?)' (?:not uptodate|would be overwritten|would be removed|would lose untracked)/gm)].map((m) => m[1]);
}

/**
 * 공용 작업본 따라가기를 한 번에 하나만 돌린다 — 계획이 몇 분 걸리는 날 세션마다 같은 계산을 겹쳐 돌리면 프로세스가 모자라 서로 실패했다(11-03 0xC0000142 ·
 * 0xC000012D). 잠금은 git ref 하나다: 값은 주인(pid · 시각 · 표)을 적은 blob이고 잡기 · 회수 · 풀기가 모두 update-ref의 비교 후 교체라, 다른 세션이 먼저 회수했거나
 * 새로 잡은 잠금을 건드릴 수 없다(파일 잠금은 끊긴 잠금을 치우는 자리에서 경쟁이 남았다 — 11-03 GPT 재현 셋). 주인 프로세스가 죽었거나 너무 오래된 잠금은 회수한다.
 * 기다림ms 안에 못 잡으면 null.
 */
function 따라가기잠금(c, 기다림ms = 0) {
  const { git } = c;
  const 값 = git.글(['hash-object', '-w', '--stdin'], { input: Buffer.from(`${process.pid} ${Date.now()} ${crypto.randomBytes(6).toString('hex')}\n`, 'utf8') });
  const 바꾸기 = (앞) => git.돌리기(['update-ref', 따라가기잠금참조, 값, 앞], { 허용: null }).status === 0;
  const 끝 = Date.now() + 기다림ms;
  for (;;) {
    const 지금 = git.돌리기(['rev-parse', '-q', '--verify', 따라가기잠금참조], { 허용: null });
    const 앞 = String(지금.stdout).trim();
    const 잡음 = !앞 ? 바꾸기('0'.repeat(40)) : (!잠금주인살았나(c, 앞) && 바꾸기(앞));
    if (잡음) return { 풀기() { git.돌리기(['update-ref', '-d', 따라가기잠금참조, 값], { 허용: null }); } };
    if (Date.now() >= 끝) return null;
    c.잠깐(500);
  }
}

function 잠금주인살았나(c, 값) {
  const 글 = c.git.돌리기(['cat-file', 'blob', 값], { 허용: null });
  const [pid, 때] = String(글.stdout).trim().split(' ').map(Number);
  if (!(pid > 0 && 때 > 0) || Date.now() - 때 >= 따라가기잠금한도ms) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

/**
 * 남긴 경로의 공용 인덱스를 새 HEAD 판으로 맞춘다. read-tree는 그 경로의 인덱스를 나무 판 그대로 두었으니 모드 · blob · 단계 가운데 하나라도 나무 판과 다르면 남이 스테이징한
 * 것이다(계획 뒤에 올렸어도). 그 항목과 폴더 · 파일로 겹치는 항목은 그대로 둔다. index.lock을 쥔 채 사본에서 다시 읽고 고쳐 바꿔 넣는다 — 재검사와 갱신 사이에 끝난 git add를 덮지 않게.
 * → 못 맞췄으면 까닭 글, 맞췄으면 null
 */
function 색인맞추기(c, 항목들) {
  const { git } = c;
  const 인덱스 = path.resolve(git.글(['rev-parse', '--path-format=absolute', '--git-path', 'index']));
  const 잠금파일 = `${인덱스}.lock`;
  const 끝 = Date.now() + c.한도.잠금;
  for (;;) {
    if (!잠금기다리기(c, Math.max(0, 끝 - Date.now())).풀림) return 'index.lock이 풀리지 않았다';
    try { fs.closeSync(fs.openSync(잠금파일, 'wx')); break; } catch (e) {
      if (e.code !== 'EEXIST') return e.message;
      if (Date.now() >= 끝) return 'index.lock이 풀리지 않았다';
      c.잠깐(100);
    }
  }
  const 사본 = `${인덱스}.baro-${process.pid}.tmp`;
  try {
    fs.copyFileSync(인덱스, 사본);
    const env = { GIT_INDEX_FILE: 사본 };
    const 지금 = new Map();
    for (const 줄 of git(['ls-files', '-s', '-z'], { env }).toString('utf8').split('\0')) {
      const 탭 = 줄.indexOf('\t');
      if (탭 > 0) { const p = 줄.slice(탭 + 1); 지금.set(p, [...(지금.get(p) || []), 줄.slice(0, 탭)]); }
    }
    const 기대 = (e) => (e.옛 ? [`${e.옛모드} ${e.옛} 0`] : []);
    const 올라간 = 항목들.filter((e) => (지금.get(e.경로) || []).join() !== 기대(e).join()).map((e) => e.경로);
    if (c.고리.색인재검사뒤) c.고리.색인재검사뒤();
    const 겹침 = (p) => 올라간.some((q) => p === q || p.startsWith(`${q}/`) || q.startsWith(`${p}/`));
    const 입력 = 항목들.filter((e) => !겹침(e.경로)).map((e) => 색인줄(e.새모드, e.새, e.경로)).join('');
    if (!입력) return null;
    git(['update-index', '--add', '--replace', '-z', '--index-info'], { env, input: 입력 });
    replaceFile(사본, 인덱스);
    return null;
  } catch (e) {
    return e.message;
  } finally {
    fs.rmSync(사본, { force: true });
    fs.rmSync(`${사본}.lock`, { force: true });
    fs.rmSync(잠금파일, { force: true });
  }
}

/** 공용 작업본 따라가기 결과 한 줄 — 왜 못 옮겼는지 나중에 볼 곳(11-02 ~ 11-03 하루 막힘은 세션 대화에서 찾아야 했다). 못 적어도 따라가기는 그대로다. */
function 따라가기기록(c, B, T, r) {
  if (!c.공용) return;
  try {
    const 남김 = (r.남김 || []).map((x) => x.경로);
    const 줄 = { 때: new Date().toISOString(), B, T, 결과: r.결과, ...(r.이유 ? { 이유: String(r.이유).slice(0, 300) } : {}), ...(r.주의 ? { 주의: String(r.주의).slice(0, 300) } : {}), 남김수: 남김.length, 남김: 남김.slice(0, 10) };
    const 파일 = 따라가기기록파일(c);
    try { if (fs.statSync(파일).size > 1024 * 1024) fs.renameSync(파일, `${파일}.1`); } catch (_) {}
    fs.appendFileSync(파일, `${JSON.stringify(줄)}\n`);
  } catch (_) {}
}

/**
 * B → T로 옮길 계획. 바탕들: 방금 올린 경로 → 3방향 바탕(blob sha 또는 null, 올린바탕들 — 대개 올린 내 판). B 판 대신 쓰고, 없는 경로는 여느 파일처럼 본다.
 * → {결과:'이미 최신'} | {결과:'멈춤', 걸림[]} | {결과:'계획', B, T, 경로[], 새판[], 고침[], 남김[]}
 * 공용 작업본은 겹친 경로에서 멈추지 않고 남김[](경로 · 이유 · 바탕 · 커밋)에 넣는다. 합쳐 보다 던져도, 계산 시간을 넘겨도 그 경로만 남긴다.
 */
function 따라가기계획(c, B, T, { 바탕들 = new Map() } = {}) {
  const { git } = c;
  const 남긴 = 남김읽기(c);
  if (B === T && !남긴.size) return { 결과: '이미 최신', B, T };
  const 짧은가지 = c.가지 && c.가지.startsWith('refs/heads/') ? c.가지.slice('refs/heads/'.length) : null;
  const 가지만 = git.글(['rev-list', `--max-count=${가지만한도 + 1}`, B, '--not', T, '--remotes', ...(짧은가지 ? [`--exclude=${짧은가지}`] : []), '--branches']).split('\n').filter(Boolean);
  const 안올라간 = 가지만.length > 가지만한도 ? 가지만 : 짝없는커밋(git, 가지만, T);
  if (안올라간.length) {
    return {
      결과: '멈춤', B, T,
      이유: `이 ${짧은가지 ? `가지(${짧은가지})` : 'HEAD'}에만 있고 origin에 올라가지 않은 커밋이 ${안올라간.length > 가지만한도 ? `${가지만한도}개 넘게` : `${안올라간.length}개`} 있다 — 옮기면 가지에서 빠진다. 먼저 올리거나(내커밋.js 올리기) 다른 가지에 남긴다`,
      걸림: 안올라간.slice(0, 5).map((h) => ({ 커밋: h })),
    };
  }
  const 경로 = [...new Set([...git(['diff', '--name-only', '-z', '--no-renames', B, T]).toString('utf8').split('\0').filter(Boolean), ...남긴.keys()])];
  const 상태 = 상태읽기(git);
  const 합침끝 = Date.now() + 계획한도초() * 1000;
  const 저장중ms = 저장중초() * 1000;
  const B항 = 트리항목들(git, B, 경로), T항 = 트리항목들(git, T, 경로);
  const 글아님 = 글아닌경로(git, 경로);
  const 새판 = [], 고침 = [], 걸림 = [], 비킬 = [];
  // 작업본 파일을 origin 판과 바이트로 견줄 경로(따라가기한경로의 「바탕에 없던 파일」 · 「origin이 지운 파일」)는 꺼낸 판을 미리 한 번에 읽는다
  꺼낸바이트미리(c, 경로.flatMap((p) => {
    const bh = B항.get(p), th = T항.get(p), 옛 = 남긴.get(p);
    const 바탕sha = 바탕들.has(p) ? 바탕들.get(p) : (옛 ? 옛.바탕 : (bh ? bh.sha : null));
    if (Boolean(th) === Boolean(바탕sha) || (!상태.has(p) && bh)) return [];
    try { if (!fs.lstatSync(path.join(c.저장소, p)).isFile()) return []; } catch (_) { return []; }
    return [[th ? th.sha : 바탕sha, p]];
  }));
  try {
    for (const p of 경로) {
      const 옛 = 남긴.get(p) || null;   // 앞서 남긴 경로면 그때의 바탕에서 다시 본다(방금 올렸으면 바탕은 올린 판, 이력은 그때부터)
      const bh = B항.get(p) || null, th = T항.get(p) || null;
      const 바탕sha = 바탕들.has(p) ? 바탕들.get(p) : (옛 ? 옛.바탕 : (bh ? bh.sha : null));
      const 바탕커밋 = 옛 ? 옛.커밋 : B;
      const 걸림표 = 걸림.length;
      try {
        따라가기한경로(c, { p, B, T, 상태, bh, th, 옛, 바탕sha, 바탕커밋, 바탕들, 글아님, 새판, 고침, 걸림, 비킬, 합침끝, 저장중ms });
      } catch (e) {
        if (!c.공용) throw e;
        걸림.length = 걸림표;
        걸림.push({ 경로: p, 이유: `합쳐 보지 못했다 — ${e.이유 || e.message}` });
      }
      // 공용 작업본은 이 경로만 남긴다. 바탕 · 커밋을 적어 두어야 다음 따라가기와 올리기가 이 파일을 제 바탕에서 본다
      if (걸림.length > 걸림표) Object.assign(걸림[걸림표], { 바탕: 바탕sha, 커밋: 바탕커밋, ...(th || bh ? { 모드: (th || bh).모드 } : {}) });
    }
  } finally { c.꺼냄 = null; }
  if (!c.공용 && 걸림.length) return { 결과: '멈춤', B, T, 이유: '작업본에서 아직 고치는 파일이 origin의 변경과 겹친다 — 아무것도 옮기지 않았다', 걸림 };
  return { 결과: '계획', B, T, 경로, 새판, 고침, 비킬, 남김: 걸림 };
}

/** 한 경로의 처리를 새판 · 고침 · 비킬 · 걸림 가운데 하나로 정한다. */
function 따라가기한경로(c, { p, B, T, 상태, bh, th, 옛, 바탕sha, 바탕커밋, 바탕들, 글아님, 새판, 고침, 걸림, 비킬, 합침끝, 저장중ms }) {
  const { git } = c;
  const st = 상태.get(p);
  const 파일 = path.join(c.저장소, p);
  const 있음 = 파일읽기(파일);
  const 덮을파일 = !bh && !있음.없음;          // T가 새로 넣는 경로에 작업본 파일(미추적·무시)이 이미 있다
  if (c.공용 && 있음.부모가파일) { 걸림.push({ 경로: p, 이유: '작업본에서 이 경로의 폴더 자리에 파일이 있다' }); return; }
  if (!st && !덮을파일) { 새판.push(p); return; }
  {
    // 인덱스에서 이미 지웠고(작업본에 남긴 파일은 무시·미추적) origin도 지운 경로 — 인덱스가 이미 T와 같으니 남의 스테이징이 아니라
    // 먼저 올라간 일이다. 막지 않고, 작업본에 남은 파일은 read-tree가 지우지 않게 잠깐 비켜 두었다가 되돌린다(10-21 붙여넣기 판 셋).
    // 이름 바꾸기(git mv)의 옛 경로는 남의 스테이징 그대로 멈춘다. 파일이 없는 지움도 넣어 둔다 — 실패 되돌리기에서 지움을 다시 맞춘다.
    if (!th && bh && st && st.x === 'D' && st.y === ' ' && !st.이름바꿈 && !있음.폴더) {
      비킬.push({ 경로: p, 바이트: 있음.없음 ? null : 있음.바이트, Bsha: bh.sha });
      return;
    }
    if (c.공용 && st && st.x !== ' ' && st.x !== '?') { 걸림.push({ 경로: p, 이유: '공용 인덱스에 스테이징이 있다(남의 것일 수 있다)' }); return; }
    if (있음.폴더) { 걸림.push({ 경로: p, 이유: '작업본의 그 자리에 폴더가 있다' }); return; }
    // 공용 작업본: 방금 저장된 파일은 쓰는 중일 수 있다 — 읽어 합치지 않고 다음 번으로 넘긴다. 시간을 넘겼으면 나머지도 그렇다.
    if (c.공용 && !바탕들.has(p) && !있음.없음) {
      if (저장중ms > 0 && Date.now() - fs.statSync(파일).mtimeMs < 저장중ms) { 걸림.push({ 경로: p, 이유: '방금 저장된 파일이다 — 쓰는 중일 수 있어 다음 따라가기에서 본다' }); return; }
      if (Date.now() > 합침끝) { 걸림.push({ 경로: p, 이유: '합쳐 볼 시간을 넘겼다 — 다음 따라가기에서 본다' }); return; }
    }
    const W = 있음.없음 ? null : 있음.바이트;
    const 고침항 = (sha, 방법) => 고침.push({ 경로: p, sha, 모드: th ? th.모드 : (bh ? bh.모드 : '100644'), 방법, 전: W, B있음: Boolean(bh), 바탕: 바탕sha, 바탕커밋 });
    if (W === null) {
      // 작업본에서 지웠다
      if (!th) 고침항(null, '양쪽 지움');
      else if (옛 && !바탕sha) 고침항(th.sha, '새 판');            // 남겨 둔 미추적 파일을 세션이 치웠다 — 지킬 것이 없다
      else if (바탕sha && th.sha === 바탕sha) 고침항(null, '내 지움');
      else 걸림.push({ 경로: p, 이유: '작업본에서 지운 파일을 origin이 고쳤다' });
      return;
    }
    if (!바탕sha) {
      // 바탕에 없던 파일이 작업본에 있다(미추적·새 파일). 줄끝만 다르면(작업본 LF · 체크아웃 CRLF) git add가 만들 blob이
      // origin 판과 같으니 같은 파일이다 — 백업 뒤 체크아웃 판으로 바뀐다(10-21, 미추적 끝난 작업물을 올렸을 때 공용 작업본이 못 따라가던 일).
      if (th && (W.equals(꺼낸바이트(c, th.sha, p)) || 깨끗한sha(c, p, W) === th.sha)) { 고침항(th.sha, '이미 같음'); return; }
      const 이유 = th ? 'origin이 새로 넣는 파일과 다른 파일이 작업본에 있다' : '바탕에 없는 파일이다';
      // 양쪽이 새로 만든 기록(편의 첫 게시결과 · 첫 판정)도 기록 합치기가 빈 바탕으로 합친다(Fable 설계 검토 P1-1)
      const r = th ? 기록합쳐보기(c, p, { B: 바탕커밋, T, 바탕바이트: null, W, Tsha: th.sha }) : null;
      if (!r) 걸림.push({ 경로: p, 이유 });
      else if (r.문제) 걸림.push({ 경로: p, 이유: `${이유} · 기록 합치기도 못 했다 — ${r.문제}` });
      else 고침항(블롭쓰기(git, c.저장, r.버퍼), `기록 합침 — ${r.방법}`);
      return;
    }
    const 바탕바이트 = 블롭(git, c.저장, 바탕sha);
    if (!th) {
      if (W.equals(꺼낸바이트(c, 바탕sha, p))) 고침항(null, '새 판(지움)');
      else 걸림.push({ 경로: p, 이유: '작업본에서 고치는 파일을 origin이 지웠다' });
      return;
    }
    const 이진 = 이진인가(W) || 이진인가(바탕바이트) || 이진인가(블롭(git, c.저장, th.sha)) || 글아님.has(p);
    let 내sha;
    if (이진) {
      내sha = W.equals(꺼낸바이트(c, 바탕sha, p)) ? 바탕sha : W.equals(꺼낸바이트(c, th.sha, p)) ? th.sha : 블롭쓰기(git, c.저장, W);
    } else {
      내sha = 블롭쓰기(git, c.저장, 바이트로(줄끝맞추기(글로(바탕바이트), 글로(W)).글));
    }
    if (내sha === th.sha) { 고침항(th.sha, '이미 같음'); return; }
    if (내sha === 바탕sha) { 고침항(th.sha, '새 판'); return; }
    if (이진) { 걸림.push({ 경로: p, 이유: '바이너리 파일을 양쪽이 고쳤다' }); return; }
    if (c.공용 && Math.max(줄수세기(W), 줄수세기(블롭(git, c.저장, th.sha))) > 합칠줄한도) { 걸림.push({ 경로: p, 이유: `${합칠줄한도}줄이 넘는 파일이라 합쳐 보지 않는다 — 생성물이면 그 세션이 다시 만들어 올린다` }); return; }
    // 작업본이 B보다 새 origin 판 위에 다시 짜였으면(공용 작업본에서 세션이 최신 판에 제 줄을 얹은 경우) 그 판을 바탕으로 3방향.
    // 바탕은 「B + 작업본이 이미 받은 origin 고침」으로 맞춘다(받은것만바탕).
    // 줄 단위로 못 합친 파일은 부른 쪽이 준 기록 합치기(운영 사본 갱신 — tools/운영사본/기록합치기.js)가 그 기록의 모양대로 합친다(11-29).
    // 규칙이 없는 파일이면 지금처럼 걸림이다. 합친 판도 아래 실행이 「그사이 바뀌지 않았을 때만 쓴다」를 그대로 지킨다.
    const 막힘 = (이유) => {
      const r = 기록합쳐보기(c, p, { B: 바탕커밋, T, 바탕바이트, W, Tsha: th.sha });
      if (!r) { 걸림.push({ 경로: p, 이유 }); return; }
      if (r.문제) { 걸림.push({ 경로: p, 이유: `${이유} · 기록 합치기도 못 했다 — ${r.문제}` }); return; }
      고침항(블롭쓰기(git, c.저장, r.버퍼), `기록 합침 — ${r.방법}`);
    };
    const 판들 = origin판들(c, 바탕커밋, T, p);
    const K = 바탕들.has(p) ? 바탕sha : 가까운바탕(c, 판들, 바탕sha, 글로(W));
    const 바탕 = 받은것만바탕(c, { 경로: p, 판들, K, 바탕sha, 바탕바이트, W, Tsha: th.sha });
    if (바탕.문제) { 막힘(바탕.문제); return; }
    if (내sha === 바탕) { 고침항(th.sha, '새 판'); return; }
    const m = 세판합치기(git, c.저장, p, th.sha, 바탕, 내sha);
    if (m.문제) { 막힘(m.문제); return; }
    고침항(블롭쓰기(git, c.저장, m.버퍼), m.방법);
  }
}

/**
 * push 거절 가운데 origin을 다시 받아 쌓으면 되는 것 — 그사이 남이 먼저 올렸다. 그 밖(규칙 위반 · 권한)은 다시 해도 같다.
 * GitHub은 같은 때 들어온 두 push 가운데 늦은 쪽을 「[remote rejected] … (cannot lock ref …)」로도 거절한다. 11-29 22:52 운영 사본의 남은 기록 79개가
 * 둘째 쌓기에서 힌트 없는 거절로 멈춘 것을 이 꼴로 본다(그때 이유에는 끝 세 줄만 남아 거절 줄을 직접 보지 못했다).
 */
function 다시할거절(출력) {
  return /non-fast-forward|fetch first|\[rejected\]|stale info/.test(출력)
    || /\[remote rejected\][^\n]*\((cannot lock ref|failed to update ref|incorrect old value|failed to lock)/i.test(출력);
}

/** 거절 까닭이 보이는 줄(--porcelain의 「!」 줄 · remote: error · error:)을 앞에, 끝 세 줄을 뒤에 — 끝 세 줄만으로는 어느 거절인지 몰랐다(11-29) */
function 거절글(출력) {
  const 줄 = 출력.split('\n').map((l) => l.trim());
  const 까닭 = 줄.filter((l) => /^!\s|\[(remote )?rejected\]|^remote: (error|fatal)|GH\d{3}/.test(l)).slice(0, 4);
  return [...new Set([...까닭, ...출력.trim().split('\n').slice(-3)])].join(' / ');
}

/**
 * 따라가기에 기록 합치기(옵션.기록합치기)를 준 경우에만 — 경로의 바탕(B 판) · 작업본 · origin(T 판)을 넘긴다. 형제(같은 편의 다른 경로)도 같은 셋으로 읽게 한다.
 * → null(규칙 없음 · 합치기 없음) | {버퍼, 방법} | {문제}
 */
function 기록합쳐보기(c, p, { B, T, 바탕바이트, W, Tsha }) {
  if (typeof c.기록합치기 !== 'function') return null;
  const 판읽기 = (커밋, q) => { const h = 트리항목들(c.git, 커밋, [q]).get(q); return h ? 블롭(c.git, c.저장, h.sha) : null; };
  const 형제 = (q) => {
    try {
      const 있음 = 파일읽기(path.join(c.저장소, q));
      return { 바탕: 판읽기(B, q), 내: 있음.바이트 || null, 원격: 판읽기(T, q) };
    } catch (_) { return null; }
  };
  try {
    const r = c.기록합치기(p, { 바탕: 바탕바이트, 내: W, 원격: 블롭(c.git, c.저장, Tsha) }, { 형제 });
    if (!r) return null;
    if (r.문제 || !Buffer.isBuffer(r.버퍼)) return { 문제: String(r.문제 || '합친 판이 없다') };
    return { 버퍼: r.버퍼, 방법: String(r.방법 || '모양대로') };
  } catch (e) {
    // 빈 메시지로 던져도 걸림으로 남긴다(GPT 검수 GA6)
    return { 문제: `기록 합치기가 던졌다${e && e.message ? ` — ${e.message}` : ''}` };
  }
}

/**
 * 이 가지에만 있는 커밋 가운데 origin(T의 내력)에 같은 작성자·작성 시각·제목의 짝이 없는 것.
 * 내커밋.js 올리기는 커밋을 origin 위에 다시 쌓으며 이 셋을 그대로 두므로, 짝이 있으면 이미 올라간 커밋이다.
 */
function 짝없는커밋(git, 커밋들, T) {
  if (!커밋들.length) return [];
  const 키 = (an, at, s) => `${an}\u001f${at}\u001f${s}`;
  const 내것 = 커밋들.map((h) => {
    const [an, at, s] = git.글(['log', '-1', '--format=%an%x1f%at%x1f%s', h]).split('\u001f');
    return { h, at: Number(at), 키: 키(an, at, s) };
  });
  const 가장이른 = Math.min(...내것.map((x) => x.at));
  const 원격 = new Set(git(['log', '-z', '--format=%an%x1f%at%x1f%s', `--since=${가장이른 - 2 * 86400}`, T]).toString('utf8').split('\0').filter(Boolean));
  return 내것.filter((x) => !원격.has(x.키)).map((x) => x.h);
}

/**
 * B..T 사이에 이 경로를 바꾼 커밋들(최근 이력판한도개)의 origin 판 blob — 새것부터 커밋 차례 그대로(되돌려 같은 판이 되풀이돼도 둔다 — ③이 실제
 * 전이를 본다). 그 경로가 없는 판은 뺀다.
 */
function origin판들(c, B, T, p) {
  const 커밋들 = c.git.글(['rev-list', `--max-count=${이력판한도}`, `${B}..${T}`, '--', p]).split('\n').filter(Boolean);
  if (!커밋들.length) return [];
  const 답 = c.git.글(['cat-file', '--batch-check=%(objectname) %(objecttype)'], { input: `${커밋들.map((h) => `${h}:${p}`).join('\n')}\n` });
  return 답.split('\n').map((l) => l.split(' ')).filter((x) => x.length === 2 && x[1] === 'blob').map((x) => x[0]);
}

/**
 * 고치던 파일의 3방향 바탕: B 판과 B..T 사이 origin 판들 가운데 작업본과 바뀐 줄 수가 가장 적은 판(같으면 B).
 * 작업본이 B에서 고쳐 온 것이면 B가, 더 새 origin 판에 줄을 얹은 것이면 그 판이 고른다(옛 master맞추기의 「가장 가까운 이력 판」).
 */
function 가까운바탕(c, 판들, 바탕sha, W글) {
  const 줄 = (글) => 글.replace(/\r\n/g, '\n').split('\n');
  const W줄 = 줄(W글);
  const 차이수 = (sha) => 줄차이(줄(글로(블롭(c.git, c.저장, sha))), W줄).filter((op) => op[0] !== '=').length;
  let 최선 = 바탕sha, 최선수 = 차이수(바탕sha);
  for (const sha of new Set(판들)) {
    if (sha === 바탕sha || 이진인가(블롭(c.git, c.저장, sha))) continue;
    const n = 차이수(sha);
    if (n < 최선수) { 최선 = sha; 최선수 = n; }
  }
  return 최선;
}

/** 작업본이 이미 받은 origin 줄을 작업본 자리로 바탕에 넣는 문서(장부 .jsonl은 장부 덧붙이기가 맡는다) */
const 받은줄넣을문서 = /\.(md|markdown|txt)$/i;

/** 자리(작업본 줄 번호)가 있는 바탕 줄 가운데 자리가 늘어나는 가장 긴 차례의 번호들 — 같은 작업본 줄을 두 바탕 줄이 잡았을 때 고른다. */
function 늘어나는차례(바탕줄) {
  const 끝값 = [], 끝번 = [], 앞 = new Map();
  바탕줄.forEach((x, n) => {
    if (x.자리 === undefined) return;
    let lo = 0, hi = 끝값.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (끝값[mid] < x.자리) lo = mid + 1; else hi = mid; }
    끝값[lo] = x.자리; 끝번[lo] = n; 앞.set(n, lo > 0 ? 끝번[lo - 1] : -1);
  });
  const 고른 = new Set();
  for (let n = 끝번.length ? 끝번[끝번.length - 1] : -1; n >= 0; n = 앞.get(n)) 고른.add(n);
  return 고른;
}

/** 줄 차이(줄차이 ops)를 덩어리로 — '='는 그대로 넘기고, 이어진 '-'·'+'를 [뺀 a번호들, 더한 b번호들, 다음 '='의 a번호(없으면 null)]로 부른다. */
function 덩어리마다(ops, 할일) {
  for (let i = 0; i < ops.length;) {
    if (ops[i][0] === '=') { i++; continue; }
    const 뺀 = [], 더한 = [];
    for (; i < ops.length && ops[i][0] !== '='; i++) (ops[i][0] === '-' ? 뺀 : 더한).push(ops[i][1]);
    할일(뺀, 더한, i < ops.length ? ops[i][1] : null);
  }
}

/**
 * 줄의 몸 — 목록·인용·제목 기호를 떼고, 표 행은 날짜 칸과 두 글자 이하 칸(성격·상태)을 뺀 칸들. 겹침·머리·열쇠는 몸으로 잰다 — 같은 날 결정 행은
 * 날짜·성격 칸만으로도 겹쳤다(10-22 검수 5차).
 */
function 줄몸(글) {
  const s = 보이게(글).trim();
  // 체크박스(`[ ]`·`[x]`)도 목록 기호다 — 항목 열쇠로 보면 할 일끼리 빈 열쇠가 같아 서로 다른 할 일을 짝지었다(10-22 검수 10차)
  if (!s.startsWith('|')) return s.replace(/^(?:[-*+>]\s+|#+\s+|\d+[.)]\s+)+(?:\[[ xX]\]\s+)?/, '');
  return s.split('|').map((x) => x.trim()).filter((x) => Array.from(x).length > 2 && !/^\d{2,4}(?:[-./]\d{1,2}){1,2}$/.test(x)).join(' | ');
}

const 낱말들 = (글) => new Set(글.split(/[\s,.·:;()[\]「」『』"'*|/—–]+/).filter(Boolean));
function 자카드(A, B) {
  let 같음 = 0;
  for (const x of A) if (B.has(x)) 같음++;
  return A.size + B.size - 같음 ? 같음 / (A.size + B.size - 같음) : 0;
}

/** 두 줄 몸의 낱말 겹침(자카드) — 같은 줄의 옛·새 판은 0.5를 넘는다(10-22 트랙 모두의창업 줄의 판끼리 0.86). */
const 낱말겹침 = (a, b) => 자카드(낱말들(줄몸(a)), 낱말들(줄몸(b)));

/** 몸의 첫 낱말(앞뒤 기호를 뗀다) — 항목의 머리. */
const 머리낱말 = (글) => (줄몸(글).split(/\s+/)[0] || '').replace(/^[*_`[(「『"']+|[*_`\])」』"':]+$/g, '');

/** 항목 열쇠 — 몸 맨 앞의 `[…]` 꼬리표(링크 글자는 빼고)나 `**…**` 굵은 머리. 없으면 null. */
function 항목열쇠(글) {
  const m = 줄몸(글).match(/^\[([^\]]{1,160})\](?!\()|^\*\*([^*]{1,200})\*\*/);
  const k = m ? (m[1] ?? m[2]) : null;
  return k !== null && k.trim() ? k : null;
}

/**
 * 같은 줄의 옛·새 판인가. 두 줄 다 항목 열쇠가 있으면 열쇠 낱말이 0.7 이상 겹칠 때만 같은 줄이다 — `[A]`·`[N]`처럼 열쇠가 다른 항목은 나머지가
 * 거의 같아도(0.82) 다른 줄이고(10-22 검수 5차), `기한 넷(…)`·`기한 셋(…)`처럼 열쇠가 조금 바뀐 판은 같은 줄이다. 열쇠가 없으면 낱말 겹침이 0.6
 * 이상이거나, 머리 낱말이 같고 겹침이 0.15 이상이다(10-22 검수 4차).
 */
function 같은줄판(a, b) {
  const ka = 항목열쇠(a), kb = 항목열쇠(b);
  if (ka !== null && kb !== null) return 자카드(낱말들(ka), 낱말들(kb)) >= 0.7;
  const 겹침 = 낱말겹침(a, b);
  return 겹침 >= 0.6 || (겹침 >= 0.15 && 머리낱말(a) !== '' && 머리낱말(a) === 머리낱말(b));
}

/**
 * 한 덩어리 안의 짝 — 같은 줄의 판끼리만(옛 줄마다 낱말이 가장 많이 겹치는 줄). 한 줄 대 한 줄이어도 같은 줄인지 본다 — origin이 줄을 지우고
 * 다른 줄을 넣은 덩어리를 고침으로 짝지으면 작업본의 고침이 숨는다(10-22 검수 4차). 자리 차례만으로 짝지으면 옮긴 줄·더한 줄이 섞인 덩어리에서
 * 다른 줄끼리 엇갈린다(10-22 검수 3차). 항목 열쇠가 똑같은 짝을 덩어리 전체에서 먼저 맺고(앞 줄이 차례대로 고르다 뒤 줄의 열쇠 같은 판을 가로챘다 —
 * 10-22 검수 8차), 나머지는 다른 옛 줄과 열쇠가 똑같은 새 줄을 빼고 고르며, 열쇠 있는 옛 줄은 후보가 하나이고 새 판(온판) 어디에도 그 열쇠의
 * 줄이 없을 때만 짝짓는다 — `[첫째 …]`의 고친 판보다 글이 덜 바뀐 `[둘째 …]`를 짝지어(7차), 고친 판이 다른 덩어리로 옮겨 가 남은 `[둘째 …]`와
 * 짝지어(8차) 작업본의 지움이 숨었다. 온판: 새 줄들이 든 새 판 전체(없으면 새글들). → [[옛 번호, 새 번호]…]
 */
function 판짝(옛글들, 새글들, 온판 = 새글들) {
  const 열쇠 = (글) => { const k = 항목열쇠(글); return k === null ? null : 보이게(k).replace(/\s+/g, ' ').trim(); };
  const 옛열쇠 = 옛글들.map(열쇠), 새열쇠 = 새글들.map(열쇠), 옛열쇠들 = new Set(옛열쇠.filter((k) => k !== null));
  let 온판열쇠 = null;   // 처음 필요할 때 센다
  const 온판에있음 = (k) => { if (온판열쇠 === null) 온판열쇠 = new Set(온판.map(열쇠).filter((x) => x !== null)); return 온판열쇠.has(k); };
  const 쓴 = new Set(), 짝지은 = new Set(), 짝 = [];
  const 맺기 = (i, 후보) => {
    let 고른 = -1, 최고 = -1;
    for (const k of 후보) {
      const 겹침 = 낱말겹침(옛글들[i], 새글들[k]);
      if (겹침 > 최고) { 최고 = 겹침; 고른 = k; }
    }
    if (고른 >= 0) { 쓴.add(고른); 짝지은.add(i); 짝.push([i, 고른]); }
  };
  옛글들.forEach((g, i) => {
    if (옛열쇠[i] !== null) 맺기(i, 새글들.map((x, k) => k).filter((k) => !쓴.has(k) && 새열쇠[k] === 옛열쇠[i]));
  });
  // 나머지는 쌍마다 낱말 겹침을 재어 큰 것부터 맺는다 — 앞 줄부터 고르면 겹침이 낮은 앞 줄이 뒤 줄의 판을 가로챘다(10-22 검수 9차). 같은 겹침으로 한
  // 줄을 두고 겨루는 쌍은 어느 쪽도 맺지 않는다.
  const 쌍 = [];
  옛글들.forEach((g, i) => {
    if (짝지은.has(i)) return;
    const 후보 = 새글들.map((x, k) => k).filter((k) => !쓴.has(k) && !(새열쇠[k] !== null && 옛열쇠들.has(새열쇠[k])) && 같은줄판(g, 새글들[k]));
    if (옛열쇠[i] !== null && (후보.length > 1 || 온판에있음(옛열쇠[i]))) return;
    for (const k of 후보) 쌍.push({ 겹침: 낱말겹침(g, 새글들[k]), i, k });
  });
  쌍.sort((a, b) => b.겹침 - a.겹침);
  const 막힌옛 = new Set(), 막힌새 = new Set();
  for (const p of 쌍) {
    if (짝지은.has(p.i) || 쓴.has(p.k) || 막힌옛.has(p.i) || 막힌새.has(p.k)) continue;
    const 겨룸 = 쌍.filter((q) => q !== p && q.겹침 === p.겹침 && (q.i === p.i || q.k === p.k) && !짝지은.has(q.i) && !쓴.has(q.k));
    if (겨룸.length) { for (const q of [p, ...겨룸]) { 막힌옛.add(q.i); 막힌새.add(q.k); } continue; }
    쓴.add(p.k); 짝지은.add(p.i); 짝.push([p.i, p.k]);
  }
  return 짝;
}

/**
 * 고치던 문서의 3방향 바탕을 「바탕 판(B 또는 방금 올린 내 판) + 작업본이 이미 받은 origin 고침」으로 맞춘다. 작업본은 바탕 판에서 나왔다.
 * 줄이 작업본에 있는지는 줄 글이 아니라 차이(바탕 → 작업본, K → 작업본)의 자리로 본다 — 파일 다른 곳에 같은 글의 줄(「- 다시 확인: 통과」·빈 줄)이
 * 있어도 덩어리 안의 줄로 가른다. 한 덩어리 안의 옛 줄·새 줄은 같은 줄의 판(앞뒤가 충분히 같은 줄)끼리만 짝짓는다.
 * ① K(작업본과 가장 가까운 origin 판)가 바탕 판이 아니면 바탕 → K 덩어리마다:
 *    - K 줄은 작업본에 있을 때만 남긴다 — 없으면 작업본이 지운 줄이 아니라 받은 적이 없는 줄이다(빈 줄 포함).
 *    - 짝지은 옛 줄(origin의 줄 고침)은 작업본에 있거나, 짝인 새 판도 작업본에 없으면(작업본이 달리 고쳤다 — 겹침이 드러나게) 남긴다.
 *    - 짝 없는 옛 줄은 작업본에 있거나, 덩어리의 새 줄을 다 받지는 못했거나, 덩어리 자리에 작업본이 새로 쓴 줄이 있으면 남긴다.
 *    - 어느 쪽이든 그 뚜렷한 옛 줄의 글이 작업본 어디에도 없는데 K에 있으면(origin이 옮긴 줄을 작업본은 지웠다) 남긴다 — 빼면 바탕이
 *      작업본과 같아져 옮긴 줄이 되살아난다.
 *    - 같은 작업본 줄을 두 바탕 줄이 잡으면(옮긴 줄 — 바탕 차이와 K 차이가 따로 맞춘다) 작업본 순서에 맞는 하나만 남긴다.
 * 「작업본에서 B 줄의 자리」는 B → 작업본 차이에서 그 줄 앞뒤로 작업본에 남은 가장 가까운 B 줄 사이다 — 다른 자리의 같은 글은 그 줄의 판이 아니다.
 * ③ (문서) 바탕 판·B..T origin 판을 실제 커밋 차례로 이어 본 차이의 짝(같은 줄의 판)을 따라가, 바탕에 남은 옛 B 줄(작업본에 없는 뚜렷한 줄)의
 *    판이 작업본의 그 자리에 하나 있으면 — 작업본이 그 고침을 받았다 — 옛 줄을 받은 판으로 바꾼다(이미 바탕에 있으면 옛 줄만 뺀다). T가 그 줄을
 *    되돌렸어도 바꾼다 — 3방향이 되돌림을 따른다. K보다 새 판을 받은 줄(여러 번 고쳐진 줄 포함)의 옛 판이 바탕에 남아 옆 줄 고침과 겹치지 않게.
 *    짝 없는 지움은 빼지 않는다 — 작업본이 그 줄을 고치는 중일 수 있다.
 * ② (문서) 그러고도 바탕에 없는, 작업본에 한 번만 있는 뚜렷한 줄 가운데 B..T origin 판에 나온 줄(이력에서 더해진 받은 줄)은 — 그 판에서 든 자리
 *    (앞뒤로 가장 가까운 B 줄 사이)가 작업본에서 든 자리와 겹칠 때만 — 바탕 → 작업본 차이의 그 덩어리 안에서 그 줄이나 그 뒤의 작업본 줄과 짝지은
 *    바탕 줄 앞(짝이 없으면 덩어리 끝)에 넣는다. 3방향이 그 줄을 작업본이 더한 줄로 보지 않고 origin이 한 대로 따른다.
 *    (문서) 작업본과 T 둘 다에 그대로 없는 뚜렷한 B 줄은 작업본의 그 자리를 보아, 작업본이 그 줄을 쓰는 중이거나(이력에 없는 같은 줄의 판) 받은
 *    판이 둘 이상이거나, 그 줄을 지웠는데 작업본에 없는 그 줄의 판이 T에 있으면 { 문제 }를 돌려 멈추게 한다 — 고침·고침, 고침·지움, 지움·고침의 겹침이다.
 * K를 그대로 쓰면 받은 적 없는 새 줄을 작업본이 지운 줄로 보아 T에서도 지우고(10-21 공용 작업본 문서 9개), 더해진 줄만 빼면 받지 못한 고침의
 * 옛 판이 작업본이 새로 쓴 줄로 보여 「옛·새 판」으로 멈추거나 둘 다 남고 받지 못한 지움은 되살아났다(10-22 트랙). ②가 없으면 세션들이 표 맨 위에
 * 붙이고 조각으로 올린 행이 origin에 다른 차례로 들어갔을 때 「두 번 들어간다」로(10-22 결정 표), ③이 없으면 K보다 새 판을 받은 줄의 옛 판이
 * 바탕에 남아 「내가 고친 줄이 원격 판에 그대로 없다」로 멈췄다(10-22 트랙 모두의창업 줄 — T보다 옛 판을 받은 줄도 같은 파일에 있어 K를 T로
 * 바꿔도 안 됐다). 바꿀 줄이 없으면 K 그대로.
 */
function 받은것만바탕(c, { 경로, 판들, K, 바탕sha, 바탕바이트, W, Tsha }) {
  const B줄 = 줄나누기(글로(바탕바이트));
  const W줄 = 줄나누기(글로(W)), W글 = W줄.map((l) => l.글);
  const 남은자리 = (줄들) => {
    const 자리 = new Map();
    for (const op of 줄차이(줄들.map((l) => l.글), W글)) if (op[0] === '=') 자리.set(op[1], op[2]);
    return 자리;
  };
  const 있음 = (x) => x.자리 !== undefined;
  const B남음 = 남은자리(B줄);
  const 판글 = 판들.map((sha) => 블롭(c.git, c.저장, sha)).filter((b) => !이진인가(b)).map((b) => 줄나누기(글로(b)).map((l) => l.글));   // 새것부터
  const 이력 = new Set(판글.flat());
  const b셈 = 줄셈(B줄), w셈 = 줄셈(W줄);
  let 바탕줄, 끝, 바뀜 = false;   // 바탕줄: [{줄, 자리, b}] — 자리는 작업본에서 맞춘 줄 번호(작업본에 없으면 undefined), b는 B 줄이면 그 B 번호
  if (K === 바탕sha) {
    바탕줄 = B줄.map((줄, i) => ({ 줄, 자리: B남음.get(i), b: i }));
    끝 = (B줄.find((l) => l.끝) || { 끝: '\n' }).끝;
  } else {
    const K줄 = 줄나누기(글로(블롭(c.git, c.저장, K))), K글 = K줄.map((l) => l.글), K남음 = 남은자리(K줄), k셈 = 줄셈(K줄);
    끝 = (K줄.find((l) => l.끝) || { 끝: '\n' }).끝;
    const 옛줄 = (b) => ({ 줄: { 글: B줄[b].글, 끝: B줄[b].끝 && 끝 }, 자리: B남음.get(b), b });
    const 새줄 = (k) => ({ 줄: K줄[k], 자리: K남음.get(k) });
    // 작업본은 지웠는데 origin은 K의 다른 자리로 옮긴 뚜렷한 줄
    const 옮겨진 = (x) => 뚜렷한줄(x.줄.글) && !w셈.has(x.줄.글) && k셈.has(x.줄.글);
    const ops = 줄차이(B줄.map((l) => l.글), K줄.map((l) => l.글));
    // ops마다 그 뒤 첫 공통 줄의 작업본 자리(모르면 더 뒤, 없으면 작업본 끝) — 덩어리 자리의 끝
    const 뒤자리 = new Array(ops.length + 1).fill(W줄.length);
    for (let i = ops.length - 1; i >= 0; i--) {
      const z = ops[i][0] === '=' ? (K남음.has(ops[i][2]) ? K남음.get(ops[i][2]) : B남음.get(ops[i][1])) : undefined;
      뒤자리[i] = z !== undefined ? z : 뒤자리[i + 1];
    }
    let 앞자리 = -1;   // 앞 공통 줄의 작업본 자리
    바탕줄 = [];
    for (let i = 0; i < ops.length;) {
      if (ops[i][0] === '=') {
        const [, b, k] = ops[i++];
        const 자리 = K남음.has(k) ? K남음.get(k) : B남음.get(b);
        바탕줄.push({ 줄: K줄[k], 자리, b });
        if (자리 !== undefined) 앞자리 = 자리;
        continue;
      }
      const 뺀 = [], 더한 = [];
      for (; i < ops.length && ops[i][0] !== '='; i++) (ops[i][0] === '-' ? 뺀 : 더한).push(ops[i][1]);
      const 옛들 = 뺀.map(옛줄), 새들 = 더한.map(새줄);
      const 짝 = new Map(판짝(옛들.map((x) => x.줄.글), 새들.map((x) => x.줄.글), K글));   // 옛 번호 → 새 번호
      const 잡은 = new Set([...옛들, ...새들].filter(있음).map((x) => x.자리));
      let 새로쓴 = 0;
      for (let j = 앞자리 + 1; j < 뒤자리[i]; j++) if (!잡은.has(j) && !b셈.has(W글[j]) && !이력.has(W글[j])) 새로쓴++;
      const 다받음 = 새들.every(있음) && !새로쓴;
      const 옛 = 옛들.filter((x, n) => 있음(x) || 옮겨진(x) || (짝.has(n) ? !있음(새들[짝.get(n)]) : !다받음));
      const 덩어리 = [...옛.filter((x) => !있음(x)), ...[...옛.filter(있음), ...새들.filter(있음)].sort((a, b) => a.자리 - b.자리)]
        .filter((x, n, 다) => n === 0 || !있음(x) || x.자리 !== 다[n - 1].자리);
      if (덩어리.length !== 더한.length || 덩어리.some((x, n) => x.줄 !== K줄[더한[n]])) 바뀜 = true;   // 되살린 옛 줄 · 뺀 새 줄
      바탕줄.push(...덩어리);
    }
    // 같은 작업본 줄을 두 바탕 줄이 잡으면 작업본 순서(자리가 늘어나는 가장 긴 차례)에 든 것을, 둘 다 안 들면 앞의 것을 남긴다
    const 셈자리 = new Map();
    for (const x of 바탕줄) if (있음(x)) 셈자리.set(x.자리, (셈자리.get(x.자리) || 0) + 1);
    if ([...셈자리.values()].some((n) => n > 1)) {
      const 차례 = 늘어나는차례(바탕줄), 남긴자리 = new Set();
      바탕줄.forEach((x, n) => { if (있음(x) && 셈자리.get(x.자리) > 1 && 차례.has(n)) 남긴자리.add(x.자리); });
      바탕줄 = 바탕줄.filter((x, n) => {
        if (!있음(x) || 셈자리.get(x.자리) === 1) return true;
        if (남긴자리.has(x.자리)) return 차례.has(n);
        남긴자리.add(x.자리);
        return true;
      });
      바뀜 = true;
    }
  }
  if (받은줄넣을문서.test(경로)) {
    const T글 = 줄나누기(글로(블롭(c.git, c.저장, Tsha))).map((l) => l.글), t셈 = 줄셈(T글.map((글) => ({ 글 })));
    const B글 = B줄.map((l) => l.글);
    const 차례판 = [B글, ...판글.slice().reverse()];   // 실제 커밋 차례(같은 판이 되풀이돼도 그대로 — 되돌리기 전이를 지킨다)
    // 판 사슬은 글이 아니라 자리로 잇는다 — 이웃한 두 판 차이의 같은 줄('=')과 같은 줄의 판 짝으로 다음 판의 줄 번호를 따라간다. 글로 이으면 다른 줄이
    // 같은 글을 거칠 때 그 줄의 뒤 판까지 이 줄의 판으로 섞였다(10-22 검수 7차). 같은 줄이 맞닿은 덩어리에 새로 든 같은 줄의 판과 겨루면 그 '='는 정체가
    // 모호하다 — 한 커밋이 줄을 고치며 옛 글을 곁에 더하면 차이가 옛 글끼리 맞춰 고친 판을 새 줄로 봤다(10-22 검수 9차).
    const 다음자리 = [], 모호자리 = [];   // 차례 v → Map(v판 번호 → v+1판 번호) · Set(정체가 모호한 v+1판 번호)
    for (let v = 1; v < 차례판.length; v++) {
      const a = 차례판[v - 1], b = 차례판[v], m = new Map(), ops = 줄차이(a, b), 짝지은새 = new Set(), 모호 = new Set();
      for (const op of ops) if (op[0] === '=') m.set(op[1], op[2]);
      덩어리마다(ops, (뺀, 더한) => {
        for (const [i, j] of 판짝(뺀.map((x) => a[x]), 더한.map((y) => b[y]), b)) { m.set(뺀[i], 더한[j]); 짝지은새.add(더한[j]); }
      });
      ops.forEach((op, n) => {
        if (op[0] !== '=' || !뚜렷한줄(a[op[1]])) return;
        const 곁 = [];
        for (let u = n - 1; u >= 0 && ops[u][0] !== '='; u--) if (ops[u][0] === '+') 곁.push(ops[u][1]);
        for (let u = n + 1; u < ops.length && ops[u][0] !== '='; u++) if (ops[u][0] === '+') 곁.push(ops[u][1]);
        if (곁.some((y) => !짝지은새.has(y) && 같은줄판(a[op[1]], b[y]))) 모호.add(op[2]);
      });
      다음자리.push(m);
      모호자리.push(모호);
    }
    const 사슬 = (i) => {   // B 번호 i 줄의 뒤 판 글들(B 글과 다른 것)과 T에 닿았는지 — 사슬이 끊기면(지움) 거기까지
      const 판 = new Set();
      let v = 0;
      for (let q = i; v < 다음자리.length && 다음자리[v].has(q); v++) {
        q = 다음자리[v].get(q);
        if (차례판[v + 1][q] !== B글[i]) 판.add(차례판[v + 1][q]);
      }
      return { 판, T닿음: v === 다음자리.length };
    };
    const 판사슬 = (i) => 사슬(i).판;
    // 줄 정체 — 차례판의 (판, 줄 번호)마다 사슬이 이어진 B 번호(`B${i}`)나 그 판에서 새로 든 자리(`N${v}:${q}`), 모호한 '='를 거쳤으면 앞에 `?`.
    // 글정체: 글마다 그 글을 지녔던 정체들(B 줄이 거쳐 간 글과 같은 글의 새 줄을 그 B 줄의 받은 판으로 봤다 — 10-22 검수 8차)
    const 정체들 = [B글.map((_, i) => `B${i}`)], 글정체 = new Map();
    for (let v = 1; v < 차례판.length; v++) {
      const 거꾸로 = new Map([...다음자리[v - 1]].map(([p, q]) => [q, p])), 앞 = 정체들[v - 1];
      정체들.push(차례판[v].map((_, q) => {
        if (!거꾸로.has(q)) return `N${v}:${q}`;
        const id = 앞[거꾸로.get(q)];
        return 모호자리[v - 1].has(q) && !id.startsWith('?') ? `?${id}` : id;
      }));
      차례판[v].forEach((글, q) => { if (!글정체.has(글)) 글정체.set(글, new Set()); 글정체.get(글).add(정체들[v][q]); });
    }
    // 자리의 닻 — B와 그 판에 한 번씩만 있는 뚜렷한 줄로 맞춘 것만 쓴다. 빈 줄·틀 줄·되풀이 줄은 차이가 아무 데나 맞춰 범위를 엉뚱하게 좁혔다(10-22
    // 실제 공용 작업본 PATH 초안 — 고쳐 쓴 목록 아래 빈 줄이 위쪽 빈 줄에 맞아 「8. 보낼 때」 줄의 범위가 한 줄이 됐다). 짝: B 번호 → 판 번호
    const 닻만 = (짝, 판셈) => new Map([...짝].filter(([b]) => 뚜렷한줄(B글[b]) && b셈.get(B글[b]) === 1 && 판셈.get(B글[b]) === 1));
    const W닻 = 닻만(B남음, w셈);
    // B 번호 i 줄이 작업본에서 들 수 있는 범위(열린 구간) — 앞뒤로 가장 가까운 닻의 작업본 자리 사이. 다른 자리의 같은 글은 이 줄의 판이 아니다
    // (이력에서 서로 다른 줄이 같은 글이 될 수 있다 — 10-22 검수 4·5차).
    const 창앞 = [], 창뒤 = [];
    for (let i = 0, z = -1; i < B줄.length; i++) { 창앞[i] = z; if (W닻.has(i)) z = W닻.get(i); }
    for (let i = B줄.length - 1, z = W글.length; i >= 0; i--) { 창뒤[i] = z; if (W닻.has(i)) z = W닻.get(i); }
    // 줄마다 앞·뒤로 가장 가까운 닻의 B 번호(닻: B 번호 → 줄 번호). 이력 판의 닻에서 작업본과 T 둘 다에서 사라진 B 줄은 뺀다 — 양쪽이 지운 줄은 자리를
    // 가르지 못한다(치면 받은 줄 옆 줄을 양쪽이 지운 뒤로 영영 멈췄다).
    const 틈 = (줄들, 닻) => {
      const 짝 = new Map([...닻].map(([b, q]) => [q, b])), 앞 = [], 뒤 = [];
      for (let q = 0, z = -1; q < 줄들.length; q++) { 앞[q] = z; if (짝.has(q)) z = 짝.get(q); }
      for (let q = 줄들.length - 1, z = B줄.length; q >= 0; q--) { 뒤[q] = z; if (짝.has(q)) z = 짝.get(q); }
      return { 앞, 뒤 };
    };
    const W틈 = 틈(W글, W닻);
    const 판틈 = new Map();   // 차례판 번호 → 틈
    const 틈얻기 = (v) => {
      if (!판틈.has(v)) {
        const 판 = 차례판[v], 짝 = new Map();
        for (const op of 줄차이(B글, 판)) if (op[0] === '=' && (w셈.has(B글[op[1]]) || t셈.has(B글[op[1]]))) 짝.set(op[1], op[2]);
        판틈.set(v, 틈(판, 닻만(짝, 줄셈(판.map((글) => ({ 글 }))))));
      }
      return 판틈.get(v);
    };
    // 작업본 j 줄의 정체 후보 — 그 글을 지닌 이력 판의 줄 가운데 그 판에서의 자리(앞뒤 닻 사이)가 작업본 자리와 겹치는 줄들의 정체. 다른 자리의 같은
    // 글은 빼고 가린다(10-22 검수 9차 — 다른 절에서 같은 글이었던 새 줄 때문에 되돌린 줄의 받은 판을 못 찾았다).
    const 정체후보 = (j) => {
      const 답 = new Set();
      for (let v = 1; v < 차례판.length; v++) {
        차례판[v].forEach((y, q) => {
          if (y !== W글[j]) return;
          const { 앞, 뒤 } = 틈얻기(v);
          if (Math.max(W틈.앞[j], 앞[q]) < Math.min(W틈.뒤[j], 뒤[q])) 답.add(정체들[v][q]);
        });
      }
      return 답;
    };
    // B 번호 i 줄의 판 가운데 작업본의 그 자리에 한 번 있고 B에는 없던 뚜렷한 줄(받은 판)의 작업본 번호들 — B에도 있던 글은 작업본이 원래 가진 줄이고,
    // 그 자리에서 이 줄 말고 다른 줄(또는 모호한 정체)도 지녔던 글은 받은 판으로 단정하지 않는다
    const 받은판들 = (i, 판 = 판사슬(i)) => {
      const 답 = [];
      for (let j = 창앞[i] + 1; j < 창뒤[i]; j++) {
        const w = W글[j];
        if (!판.has(w) || w셈.get(w) !== 1 || b셈.has(w) || !뚜렷한줄(w)) continue;
        const 후보 = 정체후보(j);
        if (후보.size === 1 && 후보.has(`B${i}`)) 답.push(j);
      }
      return 답;
    };
    // 받은 판은 하나 대 하나 — 작업본 줄 하나를 서로 다른 B 줄 둘의 받은 판으로 쓰면 두 옛 줄이 하나로 접혀 한쪽 지움이 숨었다(10-22 검수 6차)
    const 받은짝 = new Map(), 잡힌 = new Map();   // B 번호 → 받은 판의 작업본 번호들 · 작업본 번호 → 그 줄을 받은 판으로 잡은 B 줄 수
    for (let i = 0; i < B줄.length; i++) {
      if (!뚜렷한줄(B글[i]) || w셈.has(B글[i])) continue;
      const 답 = 받은판들(i);
      받은짝.set(i, 답);
      for (const j of 답) 잡힌.set(j, (잡힌.get(j) || 0) + 1);
    }
    for (const [j, n] of 잡힌) if (n > 1) return { 문제: `작업본 줄 하나가 B 줄 둘 이상의 받은 판으로 잡힌다 — 손으로 가른다: ${보이게(W글[j]).slice(0, 80)}` };
    // 순수 지움 — B → 그 판 차이에서 더한 줄이 모두 다른 옛 줄의 판으로 짝지어진 덩어리의 뺀 B 번호들(같은 줄로 못 알아본 고침이 없는 지움)
    const 순수지움 = (판) => {
      const 답 = new Set();
      덩어리마다(줄차이(B글, 판), (뺀, 더한) => {
        if (판짝(뺀.map((b) => B글[b]), 더한.map((y) => 판[y]), 판).length === 더한.length) for (const b of 뺀) 답.add(b);
      });
      return 답;
    };
    const T순수 = 순수지움(T글), W순수 = 순수지움(W글);
    // ③ 바탕에 남은 옛 B 줄의 받은 판이 작업본의 그 자리에 하나 있으면 옛 줄을 그 판으로 — T가 되돌렸어도 바꾼다(옛 줄을 두고 받은 판을 ②가 앞에
    //    넣으면 3방향이 두 줄을 다 지워 T의 되돌린 줄을 잃었다 — 10-22 검수 5차)
    const 바탕글셈 = 줄셈(바탕줄.map((x) => x.줄));
    const 새바탕 = [];
    for (const x of 바탕줄) {
      const 옛B줄 = x.b !== undefined && !있음(x) && 뚜렷한줄(x.줄.글) && !w셈.has(x.줄.글);
      const 받은 = 옛B줄 ? 받은짝.get(x.b) || [] : [];
      if (받은.length === 1) {
        const r = W글[받은[0]];
        바뀜 = true;
        if (!바탕글셈.has(r)) { 새바탕.push({ 줄: { 글: r, 끝 }, 자리: 받은[0] }); 바탕글셈.set(r, 1); }
        continue;
      }
      // 작업본도 T도 순수하게 지운(판 사슬이 T에 닿지 않고, 두 차이 모두 그 덩어리에 짝 없는 새 줄이 없는) 옛 B 줄은 바탕에서 뺀다 — 결과는 같고, 두면
      // 3방향이 이웃 줄 고침과 맞닿은 덩어리로 보아 멈췄다(10-22 검수 8차 재현). 같은 줄로 못 알아본 고침이 있는 덩어리면 남겨 3방향이 겹침을 잡게 한다
      // (빼면 그 고침이 조용히 들어왔다 — 10-22 검수 9차).
      if (옛B줄 && !받은.length && !t셈.has(x.줄.글) && !사슬(x.b).T닿음 && T순수.has(x.b) && W순수.has(x.b)) { 바뀜 = true; continue; }
      새바탕.push(x);
    }
    바탕줄 = 새바탕;
    // ② 이력에서 더해진 받은 줄을, 바탕 → 작업본 차이 덩어리 안에서 그 줄이나 그 뒤의 작업본 줄과 짝지은(같은 줄의 판) 바탕 줄 앞에 넣는다
    //    — 짝이 없으면 덩어리 끝에. 순번으로 짝지으면 작업본이 그 위아래에 줄을 더하거나 고칠 때 차례가 뒤집혔다(10-22 검수 4차).
    //    B 줄의 판이었던 글(정체에 B 번호가 든 글)은 ③이 받지 않았으면 넣지 않고 멈춘다 — 넣으면 옛 B 줄과 두 판이 함께 바탕에 들어 3방향이 둘 다
    //    지웠다(10-22 검수 9차). T에 남은 줄은 받은 줄로 본다(잘못 봐도 한 번은 남는다). T에서 지워진 줄은 작업본에서 든 자리(앞뒤로 가장 가까운 닻의
    //    B 번호 사이)가 이력 판 어느 하나에서 든 자리 안일 때만 받은 줄이고, 아니면 멈춘다 — 같은 글을 다른 자리에 새로 썼는지, 받은 줄을 옮겼거나 그
    //    사이 B 줄을 지웠는지 가릴 수 없다(받은 줄로 넣으면 새 줄이 사라지고, 새 줄로 두면 origin이 지운 줄이 되살아난다 — 10-22 검수 5·6차). 그 세션이
    //    올리면 풀린다.
    const 이력자리안 = (j) => {
      for (let v = 1; v < 차례판.length; v++) {
        const 판 = 차례판[v];
        for (let q = 0; q < 판.length; q++) {
          if (판[q] !== W글[j]) continue;
          const { 앞, 뒤 } = 틈얻기(v);
          if (W틈.앞[j] >= 앞[q] && W틈.뒤[j] <= 뒤[q]) return true;
        }
      }
      return false;
    };
    const B판이던글 = (글) => [...(글정체.get(글) || [])].some((x) => /^\??B/.test(x));
    const 받을만한 = (j) => w셈.get(W글[j]) === 1 && !b셈.has(W글[j]) && !바탕글셈.has(W글[j]) && 이력.has(W글[j]) && 뚜렷한줄(W글[j]);
    const 넣기 = [];   // [그 앞에 넣을 바탕 번호, 작업본 번호]
    let 모호줄 = null;
    덩어리마다(줄차이(바탕줄.map((x) => x.줄.글), W글), (뺀, 더한, 다음) => {
      const 짝 = new Map(판짝(뺀.map((b) => 바탕줄[b].줄.글), 더한.map((j) => W글[j]), W글).map(([i, t]) => [t, 뺀[i]]));   // 더한 순번 → 짝 바탕 번호
      더한.forEach((j, t) => {
        if (!받을만한(j)) return;
        if (B판이던글(W글[j]) || (!t셈.has(W글[j]) && !이력자리안(j))) { if (모호줄 === null) 모호줄 = j; return; }
        let 앞 = -1;
        for (let u = t; u < 더한.length && 앞 < 0; u++) if (짝.has(u)) 앞 = 짝.get(u);
        넣기.push([앞 >= 0 ? 앞 : (다음 ?? 바탕줄.length), j]);
      });
    });
    if (모호줄 !== null) {
      return { 문제: `작업본 줄이 이력의 어느 줄인지 가릴 수 없다(B 줄의 판이었거나 origin이 더했다 지운 줄과 글이 같은데 그 자리가 아니다) — 그 세션이 올리거나 정리한 뒤 따라간다: ${보이게(W글[모호줄]).slice(0, 80)}` };
    }
    넣기.sort((a, b) => b[0] - a[0] || b[1] - a[1]);   // 뒤에서부터 넣어 번호가 밀리지 않게 — 같은 자리는 작업본 차례가 늦은 것부터
    for (const [k, j] of 넣기) 바탕줄.splice(k, 0, { 줄: { 글: W글[j], 끝 }, 자리: j });
    if (넣기.length) 바뀜 = true;
    // 겹침 멈춤 — 작업본의 그 자리에 그대로 남지 않은 뚜렷한 B 줄마다 본다. 3방향은 바탕 줄 차례에 따라 이를 「지움 + 새 줄」로 보아 두 판을 함께 남기거나
    // 한쪽을 조용히 버릴 때가 있다(10-22 검수 4·5차).
    //  · 되풀이 글의 한 사본을 작업본이 지웠는데 origin도 그 글의 사본 수를 줄였으면 어느 사본을 고쳤는지 가릴 수 없어 멈춘다(10-22 검수 9차 — 남은 사본
    //    때문에 지운 사본의 검사를 건너뛰었다). 그대로면 넘어간다.
    //  · T에 그 글이 그대로 있으면 넘어간다(작업본의 고침·지움을 3방향이 따른다).
    //  · 받은 판이 하나면 넘어간다(③이 바탕을 그 판으로 바꿨다 — 그 자리의 비슷한 새 줄은 다른 줄이다). 둘 이상이면 멈춘다.
    //  · 그 자리에 쓰는 중인 같은 줄의 판(이력에 없는 줄)이 있다 — origin도 그 줄을 고쳤거나 지웠다. 받은 판을 다시 고치는 중일 수도 있지만 가릴 수 없다.
    //  · 판이 없다(작업본이 지웠다) — 작업본에 없는 그 줄의 판(이력의 판이나 같은 줄의 판)이 T 어디에든 있으면 origin이 고쳐(옮겨) 두었다.
    const 쓰는줄 = (w) => 뚜렷한줄(w) && !b셈.has(w) && !이력.has(w);
    // T가 B와 작업본보다 사본을 더 가진 글 — origin이 새로 넣은 줄이다. 있는지만 보면 고친 판의 글이 B·작업본의 다른 줄에도 있을 때 놓쳤다(10-22 검수 10차)
    const 남은T = [...t셈].filter(([y, n]) => n > Math.max(w셈.get(y) || 0, b셈.get(y) || 0) && 뚜렷한줄(y)).map(([y]) => y);
    for (let i = 0; i < B줄.length; i++) {
      const g = B글[i];
      if (!뚜렷한줄(g) || B남음.has(i)) continue;
      if (w셈.has(g)) {
        if ((t셈.get(g) || 0) < (b셈.get(g) || 0)) return { 문제: `되풀이 줄(또는 옮긴 줄)의 한 사본을 작업본이 지웠고 origin도 그 사본 수를 바꿨다 — 손으로 가른다: ${보이게(g).slice(0, 80)}` };
        continue;
      }
      if (t셈.has(g)) continue;
      const 받은 = (받은짝.get(i) || []).length;
      if (받은 > 1) return { 문제: `작업본의 한 자리에 같은 줄의 받은 판이 둘 이상 있다 — 손으로 가른다: ${보이게(g).slice(0, 80)}` };
      if (받은 === 1) continue;
      const 판 = 판사슬(i), 판들 = [g, ...판];
      for (let j = 창앞[i] + 1; j < 창뒤[i]; j++) {
        if (쓰는줄(W글[j]) && 판들.some((y) => 같은줄판(y, W글[j]))) {
          return { 문제: `origin이 바꾼 줄을 작업본도 고치는 중이다 — 그 세션이 올리거나 정리한 뒤 따라간다: ${보이게(W글[j]).slice(0, 80)}` };
        }
      }
      if (남은T.some((y) => 판.has(y) || 판들.some((z) => 같은줄판(z, y)))) {
        return { 문제: `origin이 고친 줄을 작업본이 지웠다 — 그 세션이 정리한 뒤 따라간다: ${보이게(g).slice(0, 80)}` };
      }
    }
  }
  if (!바뀜) return K;
  return 블롭쓰기(c.git, c.저장, 바이트로(줄잇기(줄바꿈채우기(바탕줄.map((x) => x.줄)))));
}

function 백업정리(폴더) {
  let 목록 = [];
  try { 목록 = fs.readdirSync(폴더); } catch (_) { return; }
  const 한계 = Date.now() - 백업보관일 * 86400000;
  for (const 이름 of 목록) {
    const p = path.join(폴더, 이름);
    try { if (fs.statSync(p).mtimeMs < 한계) fs.rmSync(p, { recursive: true, force: true }); } catch (_) {}
  }
}

/** 그대로인가가 있으면 다시 하기 전마다 묻고, 거짓이면(기다리는 사이 남이 그 파일을 새로 썼다) 덮지 않고 REPLACE_TARGET_CHANGED로 멈춘다. */
function 바꿔쓰기(파일, 바이트, 그대로인가 = null) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.baro-${process.pid}.tmp`;
  try {
    fs.writeFileSync(임시, 바이트);
    // 편집기·색인·백신·다른 세션 도구가 그 파일을 잠깐 잡으면 rename이 EPERM·EACCES·EBUSY로 진다 — replaceFile이 약 9.5초까지 다시 한다
    // (10-23 따라가기가 가지를 옮긴 뒤 EPERM 한 번에 공용 작업본 트랙의 남의 미커밋 한 줄이 빠졌다).
    replaceFile(임시, 파일, { beforeRetry: 그대로인가 });
  } catch (e) {
    fs.rmSync(임시, { force: true });
    throw e;
  }
}

/** 가지를 옮긴 뒤라 되돌리지 않는다 — 쓰려던 3방향 결과(작업본 미커밋을 얹은 판)를 백업의 `결과/<차례>`에 남기고 할 일을 알린다. */
function 결과못씀(백업, 차례, x, e, 바이트) {
  let 남김 = null;
  if (바이트) {
    const 파일 = path.join(백업, '결과', String(차례));
    try { fs.mkdirSync(path.dirname(파일), { recursive: true }); fs.writeFileSync(파일, 바이트); 남김 = 파일; } catch (_) {}
  }
  const 판 = 남김 ? `쓰려던 판은 ${남김}` : '바꾸기 전 파일은 백업의 목록.json에 있다';
  if (e.code === 'REPLACE_TARGET_CHANGED') return `${x.경로}: 그사이 누가 써서 3방향 결과를 쓰지 않았다 — ${판}(백업 ${백업})`;
  if (x.sha === null) return `${x.경로}: 지울 파일을 지우지 못했다(${e.code || e.message})(백업 ${백업})`;
  return `${x.경로}: 미커밋을 얹은 결과를 쓰지 못했다(${e.code || e.message}) — 지금 파일은 origin 판이라 그 미커밋이 빠졌다. ${남김 ? `파일이 풀리면 ${남김}을 그 자리에 복사한다` : 판}(백업 ${백업})`;
}

function 되돌리기(c, 계획, 백업목록) {
  const 못함 = [];
  for (const x of 백업목록) {
    const 파일 = path.join(c.저장소, x.경로);
    try {
      if (x.바이트 === null) fs.rmSync(파일, { force: true });
      else 바꿔쓰기(파일, x.바이트);
    } catch (e) { 못함.push(`${x.경로}: ${e.message}`); }
  }
  return 못함;
}

/**
 * 운영 사본(옮김표시가 있다)에서 작업본을 떼지 않고 옮길 파일 → 경로마다 { 모드 · sha: T 판, 원래 · 결과: 작업본 바이트(파일이 없는 것이면 null), 원래sha · 결과sha: 알면 그 blob }.
 * 운영 사본에서는 예약들이 갱신 잠금 없이 기록을 읽고 쓴다. 겹친 파일을 잠시 B 판으로 돌려 두면 그사이 덧붙은 줄이 사라지고, 도중에 죽으면 다음 회차까지 예약들이 아직 올리지 않은
 * 줄이 빠진 기록을 읽는다(12-26 검수). 그래서 공용실행처럼 한순간도 떼지 않는다 — 인덱스를 먼저 T 판으로 맞추면 read-tree는 그 파일을 건드리지 않고, HEAD를 옮긴 뒤 결과를 한 번 쓴다.
 * 장부는 겹치지 않았어도 그렇게 한다 — git이 옛 판을 지우고 새 판을 쓰는 사이 덧붙은 줄도 남게. 작업본에 앞 판이 그대로 놓이지 않은 것(sparse로 뺐거나 줄끝이 다르다)은 read-tree에 맡긴다
 */
function 떼지않을판들(c, 계획, T항) {
  const 판들 = new Map();
  if (!c.옮김표시?.놓기) return 판들;
  // 앞 판에 없고 결과가 새 판 그대로면 지킬 내용이 없으니 read-tree에 맡긴다. 이름의 대소문자만 바뀐 파일도 여기 든다(Windows에서는 옛 이름을 지우면 새 이름도 함께 사라진다)
  const 겹친 = 계획.고침.filter((x) => T항.has(x.경로) && (x.B있음 || x.sha !== T항.get(x.경로).sha));
  const 장부 = new Map();
  if (계획.새판.some(c.옮김표시.장부인가)) {
    const 새판 = new Set(계획.새판.filter(c.옮김표시.장부인가));
    for (const e of 날차이읽기(c.git(['diff-tree', '-r', '--no-renames', '--no-abbrev', '-z', 계획.B, 계획.T]))) {
      if (새판.has(e.경로) && e.옛 && e.새 && e.옛모드 === e.새모드) 장부.set(e.경로, e);
    }
  }
  꺼낸바이트미리(c, [...겹친.map((x) => [x.sha, x.경로]), ...[...장부].flatMap(([p, e]) => [[e.옛, p], [e.새, p]])]);
  try {
    for (const x of 겹친) 판들.set(x.경로, { ...T항.get(x.경로), 원래: x.전, 결과: x.sha === null ? null : 꺼낸바이트(c, x.sha, x.경로), 결과sha: x.sha });
    for (const [p, e] of 장부) {
      const 원래 = 꺼낸바이트(c, e.옛, p);
      if (파일읽기(path.join(c.저장소, p)).바이트?.subarray(0, 원래.length).equals(원래)) 판들.set(p, { 모드: e.새모드, sha: e.새, 원래, 원래sha: e.옛, 결과: 꺼낸바이트(c, e.새, p), 결과sha: e.새 });
    }
  } finally { c.꺼냄 = null; }
  return 판들;
}

/** 계획대로 옮긴다. → {결과:'따라감'|'멈춤'|'실패', …} */
function 따라가기실행(c, 계획) {
  const { git } = c;
  if (c.공용) return 공용실행(c, 계획);
  const { B, T } = 계획;
  const 잠금 = 잠금기다리기(c, c.한도.잠금);
  if (!잠금.풀림) return { 결과: '멈춤', 이유: `index.lock이 풀리지 않아 옮기지 않았다 — ${잠금.이유}` };
  if (머리(c) !== B) return { 결과: '멈춤', 이유: '그사이 HEAD가 움직였다 — 다시 돌린다' };
  const 비킬 = 계획.비킬 || [];
  const 합친항목 = 계획.고침.filter((x) => /^기록 합침/.test(x.방법 || ''));
  const T항 = 트리항목들(git, T, 계획.고침.map((x) => x.경로));
  const 둘판 = 떼지않을판들(c, 계획, T항);
  const 고침 = 계획.고침.filter((x) => !둘판.has(x.경로));      // 잠시 B 판으로 돌려 두는 것
  // 작업 파일을 건드리다 프로세스가 죽으면 두 판이 섞인 채 남는다 — 부른 쪽이 B · T를 적어 두게 해 다음 회차가 푼다(12-26, tools/운영사본.js 끊긴따라가기풀기).
  // 겹친 파일의 원래 판과 쓸 결과도 작업본 바이트 그대로의 blob으로 넘긴다. 적지 못하면 아무것도 옮기지 않는다.
  // 파일이 그대로인지 아래에서 보기 전에 적는다 — 담느라 git을 여러 번 띄우는 사이 예약이 덧붙인 줄을 덮지 않게
  if (c.옮김표시) {
    // 줄끝을 바꿔 꺼내지 않았으면 그 blob 그대로다 — 장부 수십 개마다 git을 띄우지 않는다
    const 그blob = (바이트, sha) => Boolean(sha) && crypto.createHash('sha1').update(`blob ${바이트.length}\0`).update(바이트).digest('hex') === sha;
    const 담기 = (바이트, sha = null) => (바이트 === null ? null : 그blob(바이트, sha) ? sha : 블롭쓰기(git, c.저장, 바이트));
    const 합친 = new Set(합친항목.map((x) => x.경로));
    const 항목 = (경로, 원래, 결과) => ({ 경로, 원래, 결과, ...(둘판.has(경로) ? { 둠: true } : {}), ...(합친.has(경로) ? { 합침: true } : {}) });
    try {
      c.옮김표시.적기({ B, T, 고침: [
        ...[...둘판].map(([p, x]) => 항목(p, 담기(x.원래, x.원래sha), 담기(x.결과, x.결과sha))),
        ...고침.map((x) => 항목(x.경로, 담기(x.전), x.sha === null ? null : 담기(꺼낸바이트(c, x.sha, x.경로), x.sha))),
        ...비킬.map((v) => { const sha = 담기(v.바이트, v.Bsha); return 항목(v.경로, sha, sha); }),
      ] });
    } catch (e) {
      return { 결과: '멈춤', 이유: `옮기는 중이라는 표시를 적지 못해 옮기지 않았다 — ${(e && e.message) || e}` };
    }
  }
  const 표시지우기 = () => { if (c.옮김표시) { try { c.옮김표시.지우기(); } catch (_) {} } };   // 못 지워도 다음 회차가 HEAD를 보고 치운다
  const 그대로 = (p, 전) => { const 지금 = 파일읽기(path.join(c.저장소, p)); return 전 === null ? Boolean(지금.없음) : Boolean(지금.바이트 && 지금.바이트.equals(전)); };
  for (const x of [...고침, ...비킬.map((v) => ({ 경로: v.경로, 전: v.바이트 }))]) {
    if (!그대로(x.경로, x.전)) { 표시지우기(); return { 결과: '멈춤', 이유: `그사이 작업본 파일이 바뀌었다(${x.경로}) — 다시 돌린다` }; }
  }
  // 바이트 백업
  const 백업뿌리 = path.join(c.gitdir, '바로올리기');
  백업정리(백업뿌리);
  const 시각 = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');
  const 백업 = path.join(백업뿌리, `${시각}-${B.slice(0, 9)}-${T.slice(0, 9)}`);
  const 비킬파일 = 비킬.filter((v) => v.바이트);               // 작업본에 파일이 남은 지움 — 비켜 두었다가 되돌린다
  const 백업목록 = [...계획.고침.map((x) => ({ 경로: x.경로, 바이트: x.전 })), ...비킬파일.map((v) => ({ 경로: v.경로, 바이트: v.바이트 }))];
  if (백업목록.length) {
    fs.mkdirSync(path.join(백업, '파일'), { recursive: true });
    const 목록 = 백업목록.map((x, i) => {
      if (x.바이트 !== null) fs.writeFileSync(path.join(백업, '파일', String(i)), x.바이트);
      return { 경로: x.경로, 파일: x.바이트 === null ? null : String(i), sha256: x.바이트 === null ? null : crypto.createHash('sha256').update(x.바이트).digest('hex') };
    });
    fs.writeFileSync(path.join(백업, '목록.json'), `${JSON.stringify({ B, T, 가지: c.가지, 경로: 목록 }, null, 2)}\n`);
  }
  // 기록 합침 경로는 작업본을 옮기기 전에 부른 쪽에 알린다 — 합친 판 · 원래 작업본 판의 blob과 B · T를 넘겨, 어디서 끊겨도 다음 회차가
  // 그 경로를 보류로 넘길 수 있게(Fable 설계 검토 P2-2 · GPT 검수 GA2 · 다시 검수 GA6). 적지 못하면 아무것도 옮기지 않는다(셋째 검수 GA7)
  if (합친항목.length && typeof c.합친경로먼저 === 'function') {
    try {
      c.합친경로먼저(합친항목.map((x) => ({ 경로: x.경로, sha: x.sha, 전sha: x.전 === null ? null : 블롭쓰기(git, c.저장, x.전), 둠: 둘판.has(x.경로) })), { B, T });
    } catch (e) {
      표시지우기();
      return { 결과: '멈춤', 이유: `합친 기록을 대기 목록에 먼저 적지 못해 옮기지 않았다 — ${(e && e.message) || e}`, 백업 };
    }
  }
  const 되돌릴것 = 백업목록.filter((x) => !둘판.has(x.경로));
  /** 떼지 않을 파일의 인덱스 항목을 그 판으로 — 인덱스가 갈 판과 같으면 read-tree -m은 그 파일을 보지도 쓰지도 않는다 */
  const 인덱스맞춤 = (항) => { if (둘판.size) git(['update-index', '-z', '--index-info'], { input: [...둘판.keys()].map((p) => 색인줄(항.get(p)?.모드, 항.get(p)?.sha, p)).join('') }); };
  // 고치는 파일을 B 판으로(추적 파일은 checkout, 바탕에 없는 파일은 치운다)
  const B에있는 = 고침.filter((x) => x.B있음).map((x) => x.경로);
  const B에없는 = 고침.filter((x) => !x.B있음).map((x) => x.경로);
  try {
    인덱스맞춤(둘판);
    if (B에있는.length) {
      git(['--literal-pathspecs', 'checkout', B, '--pathspec-from-file=-', '--pathspec-file-nul'], { input: `${B에있는.join('\0')}\0` });
    }
    if (B에없는.length) {
      // 경로 수가 많아도 Windows 명령 길이를 넘지 않게 인덱스를 한 번 읽고 정확한 경로만 고른다.
      const 새경로집합 = new Set(B에없는);
      const 올라간 = git(['ls-files', '-z']).toString('utf8').split('\0').filter((p) => 새경로집합.has(p));
      if (올라간.length) git(['--literal-pathspecs', 'rm', '-q', '--cached', '--ignore-unmatch', '--pathspec-from-file=-', '--pathspec-file-nul'], { input: `${올라간.join('\0')}\0` });
      for (const p of B에없는) fs.rmSync(path.join(c.저장소, p), { force: true });
    }
    for (const v of 비킬파일) fs.rmSync(path.join(c.저장소, v.경로), { force: true });   // 백업에 있다 — 따라간 뒤 되돌린다
  } catch (e) {
    const 못함 = 되돌리기(c, 계획, 되돌릴것);
    return { 결과: '실패', 이유: `고치는 파일을 바탕 판으로 돌리지 못했다 — ${e.message}${못함.length ? ` / 되돌리지 못함: ${못함.join('; ')}` : ' (되돌림)'}`, 백업 };
  }
  // 인덱스의 낡은 시각을 맞춘다 — status는 내용까지 보아 깨끗하다고 하지만(--no-optional-locks라 인덱스에 적지 않는다) read-tree -u는 시각만 보고
  // 「not uptodate」로 멈춰 전체가 되돌아갔다(10-26 · 10-28 재현, 시각만 바뀐 파일 하나로 충분하다).
  git.돌리기(['update-index', '-q', '--refresh'], { 허용: null });
  if (c.고리.읽은나무직전) c.고리.읽은나무직전();
  const rt = git.돌리기(['read-tree', '-m', '-u', B, T], { 허용: null });
  if (rt.status !== 0) {
    const 못함 = 되돌리기(c, 계획, 되돌릴것);
    return { 결과: '실패', 이유: `read-tree가 멈췄다 — ${String(rt.stderr).trim()}${못함.length ? ` / 되돌리지 못함: ${못함.join('; ')}` : ' (되돌림)'}`, 백업 };
  }
  const 참조 = c.가지 || 'HEAD';
  if (c.고리.가지옮기기직전) c.고리.가지옮기기직전();
  // 떼지 않은 글을 그사이 도구가 다시 썼으면 결과가 옛것이다 — 앞 판으로 돌아가고 다음 회차가 지금 글로 다시 합친다(장부에 덧붙은 줄은 결과 뒤에 이으면 되니 그대로 간다)
  const 다시쓴 = [...둘판].find(([p, x]) => !c.옮김표시.장부인가(p) && !그대로(p, x.원래));
  const ur = 다시쓴 ? { status: 1 } : git.돌리기(['update-ref', ...(c.가지 ? [] : ['--no-deref']), '-m', `바로올리기: 따라가기 ${B.slice(0, 9)} → ${T.slice(0, 9)}`, 참조, T, B], { 허용: null });
  // 실패해도 HEAD가 이미 T면 같은 사본을 따라간 다른 프로세스가 먼저 옮긴 것이다 — 되돌리지 않고 잇는다. 다른 판으로 갔으면 B가 아니라 그 판에 맞춘다.
  // B로 되돌리면 HEAD는 새 판인데 인덱스 · 작업본만 앞 판으로 남아 모든 파일이 고친 것으로 보인다(11-04 운영 사본 181경로로 멈춤).
  const 지금머리 = ur.status === 0 ? T : 머리(c);
  if (지금머리 !== T) {
    인덱스맞춤(트리항목들(git, 지금머리, [...둘판.keys()]));
    const 뒤로 = git.돌리기(['read-tree', '-m', '-u', T, 지금머리], { 허용: null });
    if (뒤로.status !== 0) 인덱스맞춤(둘판);                   // 인덱스가 통째로 T면 운영 사본의 다음 회차가 HEAD를 마저 옮긴다
    // 되돌린 read-tree가 지움 경로에 B 판 항목과 파일을 다시 넣었다 — 처음처럼 인덱스에서 지운 채로 두고, 파일이 없던 경로는
    // 그 B 판 파일만 치운다(그사이 남이 쓴 파일은 두고). 파일이 있던 경로는 아래 되돌리기가 비켜 둔 판을 다시 쓴다.
    if (비킬.length) {
      git.돌리기(['--literal-pathspecs', 'rm', '-q', '--cached', '--ignore-unmatch', '--pathspec-from-file=-', '--pathspec-file-nul'], { input: `${비킬.map((v) => v.경로).join('\0')}\0`, 허용: null });
      for (const v of 비킬) {
        if (v.바이트) continue;
        const 지금 = 파일읽기(path.join(c.저장소, v.경로));
        if (지금.바이트 && 지금.바이트.equals(꺼낸바이트(c, v.Bsha, v.경로))) fs.rmSync(path.join(c.저장소, v.경로), { force: true });
      }
    }
    const 못함 = 되돌리기(c, 계획, 되돌릴것);
    return { 결과: '실패', 이유: `${다시쓴 ? `그사이 작업본 파일이 바뀌었다(${다시쓴[0]}) — 다시 돌린다` : '가지를 옮기지 못했다(그사이 움직임)'} — 작업본을 되돌렸다${뒤로.status !== 0 ? `(read-tree 되돌리기 실패: ${String(뒤로.stderr).trim()})` : ''}${못함.length ? ` / 되돌리지 못함: ${못함.join('; ')}` : ''}`, 백업 };
  }
  if (c.고리.따라가기쓰기직전) c.고리.따라가기쓰기직전();
  const 주의 = ur.status === 0 ? [] : ['같은 판으로 다른 프로세스가 먼저 옮겼다'];
  let 덜씀 = false;
  for (const [p, x] of 둘판) {
    let 까닭 = '그사이 도구가 고쳐 써서 덮지 않았다';
    try { if (c.옮김표시.놓기(c.저장소, p, x.원래, x.결과)) continue; } catch (e) { 까닭 = `새 판을 쓰지 못했다(${e.code || e.message})`; }
    덜씀 = true;
    주의.push(`${p}: ${까닭}`);
  }
  // 3방향 결과·지움 쓰기. read-tree가 쓴 T 판이 그대로일 때만 덮는다.
  // 견줄 T 판과 쓸 결과의 꺼낸 판을 한 번에 읽는다(꺼낸바이트미리) — read-tree 뒤라 지금 .gitattributes를 따른다
  꺼낸바이트미리(c, 고침.flatMap((x) => { const th = T항.get(x.경로); return x.sha === (th ? th.sha : null) ? [] : [...(th ? [[th.sha, x.경로]] : []), ...(x.sha !== null ? [[x.sha, x.경로]] : [])]; }));
  try {
    for (const [차례, x] of 계획.고침.entries()) {
      if (둘판.has(x.경로)) continue;
      const 파일 = path.join(c.저장소, x.경로);
      const th = T항.get(x.경로) || null;
      if (x.sha === (th ? th.sha : null)) continue;              // T 판 그대로가 결과다
      const 기대 = th ? 꺼낸바이트(c, th.sha, x.경로) : null;
      // 쓰기 전과, 잠긴 파일을 다시 쓰기 전마다 본다 — 그사이 남이 쓴 판은 덮지 않는다(다시 하기를 기다리는 동안 저장된 편집기 판 포함).
      const 그대로인가 = () => { const 지금 = 파일읽기(파일); return 기대 === null ? Boolean(지금.없음) : Boolean(지금.바이트 && 지금.바이트.equals(기대)); };
      let 결과 = null;
      try {
        if (x.sha !== null) 결과 = 꺼낸바이트(c, x.sha, x.경로);
        if (!그대로인가()) throw Object.assign(new Error('그사이 바뀜'), { code: 'REPLACE_TARGET_CHANGED' });
        if (x.sha === null) fs.rmSync(파일, { force: true });
        else 바꿔쓰기(파일, 결과, 그대로인가);
      } catch (e) { 주의.push(결과못씀(백업, 차례, x, e, 결과)); }
    }
  } finally { c.꺼냄 = null; }
  // 비켜 둔 파일(인덱스에서 지운 채 작업본에 남긴 판)을 제자리에 — 백업 목록에서 계획.고침 뒤 차례다
  for (const [j, v] of 비킬파일.entries()) {
    const 파일 = path.join(c.저장소, v.경로);
    const 비었나 = () => Boolean(파일읽기(파일).없음);
    try {
      if (!비었나()) throw Object.assign(new Error('그사이 생김'), { code: 'REPLACE_TARGET_CHANGED' });
      바꿔쓰기(파일, v.바이트, 비었나);
    } catch (e) {
      주의.push(e.code === 'REPLACE_TARGET_CHANGED'
        ? `${v.경로}: 그사이 그 자리에 파일이 생겨 비켜 둔 판을 되돌리지 않았다(백업 ${백업})`
        : `${v.경로}: 비켜 둔 판을 되돌리지 못했다(${e.code || e.message}) — 그 판은 ${path.join(백업, '파일', String(계획.고침.length + j))}에 있다`);
    }
  }
  const r = {
    결과: '따라감', B, T, 경로: 계획.경로.length, 새판: 계획.새판.length,
    고침: 계획.고침.map((x) => ({ 경로: x.경로, 방법: x.방법 })), ...(비킬파일.length ? { 지킨파일: 비킬파일.map((v) => v.경로) } : {}),
    ...(백업목록.length ? { 백업 } : {}),
    // 합친 판의 blob — 부른 쪽이 작업본이 그 판인지(그사이 남이 써서 못 썼는지) 보고 다시 합친다
    ...(합친항목.length ? { 기록합침: 합친항목.map((x) => ({ 경로: x.경로, sha: x.sha })) } : {}),
  };
  if (주의.length) r.주의 = 주의.join(' / ');
  // 파일을 건드린 뒤에는 다 옮겼을 때만 지운다 — 중간에 멈췄거나 결과를 덜 썼으면 부른 쪽이 표시를 보고 푼다
  if (!덜씀) 표시지우기();
  return r;
}

/**
 * 공용 작업본 실행. 세션이 고치는 파일은 어느 순간에도 작업본에서 그 바이트를 떼지 않는다 — 합칠 파일도 남길 파일처럼 read-tree에서 빼고, 가지를 옮긴 뒤 「지금 파일이
 * 계획 때 바이트와 같을 때만」 합친 결과를 한 번 쓴다. 어디서 죽어도 작업본에는 세션 바이트나 합친 결과가 있고, 바탕은 가지를 옮기기 전에 적어 두었으니 다음 따라가기가 잇는다
 * (이전 차례 — B 판으로 돌리고 → read-tree → 결과 쓰기 — 는 그 사이 작업본에 세션 줄이 없어 읽어-고쳐-쓰는 세션이 줄을 잃었다. 11-03 Fable 설계 검토).
 */
function 공용실행(c, 계획) {
  const { git } = c;
  const { B, T } = 계획;
  const 잠금 = 잠금기다리기(c, c.한도.잠금);
  if (!잠금.풀림) return { 결과: '멈춤', 이유: `index.lock이 풀리지 않아 옮기지 않았다 — ${잠금.이유}` };
  if (머리(c) !== B) return { 결과: '멈춤', 이유: '그사이 HEAD가 움직였다 — 다시 돌린다' };
  const 비킬 = 계획.비킬 || [];
  const 남김 = [...(계획.남김 || [])];
  let 고침들 = [...계획.고침];
  const 고침남기기 = (x, 이유) => {
    남김.push({ 경로: x.경로, 이유, 바탕: x.바탕, 커밋: x.바탕커밋, 모드: x.모드 });
    고침들 = 고침들.filter((y) => y !== x);
  };
  const 그대로파일 = (경로, 전) => {
    const 지금 = 파일읽기(path.join(c.저장소, 경로));
    return 전 === null ? Boolean(지금.없음) : Boolean(지금.바이트 && 지금.바이트.equals(전));
  };
  const 틈 = '다음 따라가기에서 본다';
  for (const x of 계획.고침) {
    if (x.모드 === '120000') 고침남기기(x, `심볼릭 링크는 합친 결과를 쓰지 않는다 — ${틈}`);
    else if (!그대로파일(x.경로, x.전)) 고침남기기(x, `계획을 세운 뒤 작업본에서 바뀌었다 — ${틈}`);
  }
  // 계획에 몇 분이 걸리는 날이 있다 — 그사이 저장된 깨끗한 파일도 남긴다
  const 다룸 = new Set([...고침들, ...비킬, ...남김].map((x) => x.경로));
  const 남은 = 계획.경로.filter((p) => !다룸.has(p));
  const 지금상태 = 상태읽기(git), 남은항 = 트리항목들(git, B, 남은);
  for (const p of 남은) {
    const h = 남은항.get(p);
    if (!지금상태.get(p) && (h || 파일읽기(path.join(c.저장소, p)).없음)) continue;
    남김.push({ 경로: p, 이유: `계획을 세운 뒤 작업본에서 바뀌었다 — ${틈}`, 바탕: h ? h.sha : null, 커밋: B, ...(h ? { 모드: h.모드 } : {}) });
  }
  // 인덱스의 낡은 시각을 맞춘다(따라가기실행과 같다)
  git.돌리기(['update-index', '-q', '--refresh'], { 허용: null });
  const 옛남김 = 남김읽기(c);
  const 지금시각 = new Date().toISOString();
  const 표로 = (목록) => 목록.map((x) => [x.경로, { 바탕: x.바탕, 커밋: x.커밋, 이유: x.이유, 때: (옛남김.get(x.경로) || {}).때 || 지금시각, ...(x.모드 ? { 모드: x.모드 } : {}) }]);
  const 남김표 = () => new Map(표로(남김));
  // 합칠 파일의 바탕도 함께 적는다 — 결과를 쓰기 전에 끊기면 그 파일은 남긴 것과 같다
  const 먼저적기 = () => 남김쓰기(c, new Map([...옛남김, ...표로(고침들.map((x) => ({ 경로: x.경로, 이유: `합치던 중 끊겼다 — ${틈}`, 바탕: x.바탕, 커밋: x.바탕커밋, 모드: x.모드 }))), ...남김표()]));
  const 남김보기 = () => (남김.length ? { 남김: 남김.map((x) => ({ 경로: x.경로, 이유: x.이유 })) } : {});
  if (B === T && !고침들.length && !비킬.length) {
    남김쓰기(c, 남김표());
    return { 결과: '이미 최신', B, T, ...남김보기() };
  }
  먼저적기();
  // 바이트 백업 — 작업본에서 떼지는 않지만 합친 결과가 틀렸을 때 볼 원본이다
  const 백업뿌리 = path.join(c.gitdir, '바로올리기');
  백업정리(백업뿌리);
  const 시각 = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');
  const 백업 = path.join(백업뿌리, `${시각}-${B.slice(0, 9)}-${T.slice(0, 9)}`);
  if (고침들.length) {
    fs.mkdirSync(path.join(백업, '파일'), { recursive: true });
    const 목록 = 고침들.map((x, i) => {
      if (x.전 !== null) fs.writeFileSync(path.join(백업, '파일', String(i)), x.전);
      return { 경로: x.경로, 파일: x.전 === null ? null : String(i), sha256: x.전 === null ? null : crypto.createHash('sha256').update(x.전).digest('hex') };
    });
    fs.writeFileSync(path.join(백업, '목록.json'), `${JSON.stringify({ B, T, 가지: c.가지, 경로: 목록 }, null, 2)}\n`);
  }
  const 실패로 = (글) => { try { 남김쓰기(c, 옛남김); } catch (_) {} return { 결과: '실패', 이유: 글, ...(고침들.length ? { 백업 } : {}) }; };
  // 세션이 고치는 경로를 뺀 나무로 깨끗한 경로만 옮긴다. read-tree가 어떤 경로를 막으면(그사이 저장됨) 그 경로만 남기고 다시 한다.
  let 나무 = T, 색인맞출 = [];
  if (B !== T) {
    const 뺄 = () => [...남김, ...고침들, ...비킬].map((x) => ({ 경로: x.경로 }));
    for (let 차례 = 0; ; 차례++) {
      let rt;
      try {
        나무 = 남긴나무(c, B, T, 뺄());
        if (c.고리.읽은나무직전 && 차례 === 0) c.고리.읽은나무직전();
        rt = git.돌리기(['read-tree', '-m', '-u', B, 나무], { 허용: null });
      } catch (e) { return 실패로(`옮길 나무를 만들지 못했다 — ${e.message} (작업본 그대로)`); }
      if (rt.status === 0) break;
      const 막힌 = 차례 < 20 ? 막힌경로(rt.stderr).filter((p) => !남김.some((x) => x.경로 === p)) : [];
      if (!막힌.length) return 실패로(`read-tree가 멈췄다 — ${String(rt.stderr).trim()} (작업본 그대로)`);
      const 막힌항 = 트리항목들(git, B, 막힌);
      for (const p of 막힌) {
        const h = 막힌항.get(p);
        남김.push({ 경로: p, 이유: `옮기는 사이 작업본에서 바뀌었다 — ${틈}`, 바탕: h ? h.sha : null, 커밋: B, ...(h ? { 모드: h.모드 } : {}) });
      }
      먼저적기();
    }
    // 여기부터 깨끗한 경로는 T 판이다. 가지를 옮기기 전에 던지면 그 경로만 B 판으로 돌린다 — 세션 파일은 손대지 않았다.
    const 나무되돌리기 = (글) => {
      const 뒤로 = git.돌리기(['read-tree', '-m', '-u', 나무, B], { 허용: null });
      return 실패로(`${글}${뒤로.status !== 0 ? `(read-tree 되돌리기 실패: ${String(뒤로.stderr).trim()})` : ''}`);
    };
    try {
      if (나무 !== T) {
        // 세션 경로 때문에 T와 달라진 곳 전부(파일 ↔ 폴더로 바뀌면 그 아래 경로도 밀려난다) — 밀려난 경로도 남긴다
        색인맞출 = 날차이읽기(git(['diff-tree', '-r', '--no-renames', '--no-abbrev', '-z', 나무, T]));
        const 있던 = new Set(뺄().map((x) => x.경로));
        for (const e of 색인맞출) {
          if (!있던.has(e.경로)) 남김.push({ 경로: e.경로, 이유: '남긴 경로와 파일 · 폴더 자리가 겹친다', 바탕: e.옛, 커밋: B, 모드: e.옛모드 !== '000000' ? e.옛모드 : e.새모드 });
        }
        먼저적기();
      }
    } catch (e) { return 나무되돌리기(`남길 경로를 적지 못했다 — ${e.message} — 작업본을 되돌렸다`); }
    if (c.고리.가지옮기기직전) c.고리.가지옮기기직전();
    const ur = git.돌리기(['update-ref', ...(c.가지 ? [] : ['--no-deref']), '-m', `바로올리기: 따라가기 ${B.slice(0, 9)} → ${T.slice(0, 9)}`, c.가지 || 'HEAD', T, B], { 허용: null });
    if (ur.status !== 0) return 나무되돌리기('가지를 옮기지 못했다(그사이 움직임) — 작업본을 되돌렸다');
  }
  // 가지를 옮겼다 — 여기부터는 되돌리지 않는다. 못 쓴 파일은 남긴다(바탕은 위에 적혀 있다).
  const 주의 = [];
  if (색인맞출.length) {
    const 못함 = 색인맞추기(c, 색인맞출);
    if (못함) 주의.push(`세션 경로의 인덱스를 맞추지 못했다 — 그 경로가 스테이징으로 보인다. \`git reset -q HEAD -- <경로>\`로 푼다(${못함})`);
  }
  if (c.고리.따라가기쓰기직전) c.고리.따라가기쓰기직전();
  // 쓸 결과의 꺼낸 판을 한 번에 읽는다(꺼낸바이트미리) — 나무를 옮기고 인덱스를 맞춘 뒤라 지금 .gitattributes를 따른다
  꺼낸바이트미리(c, 고침들.filter((x) => x.sha !== null).map((x) => [x.sha, x.경로]));
  try {
    for (const x of [...고침들]) {
      const 파일 = path.join(c.저장소, x.경로);
      const 그대로인가 = () => 그대로파일(x.경로, x.전);
      try {
        const 결과 = x.sha === null ? null : 꺼낸바이트(c, x.sha, x.경로);
        if (결과 === null ? x.전 === null : Boolean(x.전 && 결과.equals(x.전))) continue;     // 이미 그 바이트다
        if (!그대로인가()) throw Object.assign(new Error('그사이 바뀜'), { code: 'REPLACE_TARGET_CHANGED' });
        if (결과 === null) fs.rmSync(파일, { force: true });
        else {
          바꿔쓰기(파일, 결과, 그대로인가);
          if (x.모드 === '100755') { try { fs.chmodSync(파일, 0o755); } catch (_) {} }
        }
      } catch (e) {
        if (e.code === 'REPLACE_TARGET_CHANGED') 고침남기기(x, `합친 결과를 쓰기 직전에 작업본에서 바뀌었다 — ${틈}`);
        else {
          고침남기기(x, `합친 결과를 쓰지 못했다(${e.code || e.message}) — ${틈}`);
          주의.push(`${x.경로}: 합친 결과를 쓰지 못해 작업본 그대로 남겼다(${e.code || e.message})`);
        }
      }
    }
  } finally { c.꺼냄 = null; }
  // 비켜 둔 파일은 없다 — 스테이징된 지움은 나무에서 빠져 인덱스 · 작업본이 그대로다
  try { 남김쓰기(c, 남김표()); } catch (e) { 주의.push(`남긴 경로 기록을 정리하지 못했다(${e.code || e.message})`); }
  const r = {
    결과: '따라감', B, T, 경로: 계획.경로.length, 새판: 계획.새판.length,
    고침: 고침들.map((x) => ({ 경로: x.경로, 방법: x.방법 })), ...(비킬.some((v) => v.바이트) ? { 지킨파일: 비킬.filter((v) => v.바이트).map((v) => v.경로) } : {}),
    ...(고침들.length ? { 백업 } : {}), ...남김보기(),
  };
  if (주의.length) r.주의 = 주의.join(' / ');
  return r;
}

/**
 * 따라가기잠금을 쥔 뒤에 읽는 공용 작업본의 시작점(HEAD)과 갈 곳. 올리기는 시험을 돌고 잠금을 기다리는 사이, 따라가기 명령은 잠금을 기다리는 사이 다른 세션이
 * 이 작업본을 옮긴다 — 그 전에 읽은 HEAD로 계산하면 잠금을 쥔 채 몇 분을 쓰고 「그사이 HEAD가 움직였다」로 버린다(12-15 ~ 12-24에 2,504번 가운데 358번).
 * 이미 T를 품은 앞자리면 그 자리가 갈 곳이다 — 뒤로 가지 않고 남긴 경로만 다시 본다. 앞자리가 origin에 있는지는 받아 둔 참조(refs/remotes)로 가리지 않는다 —
 * 늦게 끝난 push가 그 참조를 제 커밋으로 되돌려 놓을 수 있다(올리기의 update-ref). 올리지 않은 커밋이 쌓였어도 여기서는 그대로 두고, 다음 올리기와 따라가기가 알린다.
 * T로 이어지지 않는 자리(T를 품지 않은 채 올리지 않은 커밋이 쌓였다)면 꼬리에 까닭을 준다 — 다른 가지에 같은 커밋이 있어도 공용 작업본에서 빼지 않는다.
 */
function 옮겨진자리(c, T) {
  const B = 머리(c);
  if (B === T || 조상인가(c.git, B, T)) return { B, T };
  if (조상인가(c.git, T, B)) return { B, T: B };
  return { B, T, 꼬리: `공용 작업본 ${c.원격가지}에 origin에 없는 커밋(꼬리)이 있다 — 따라가지 않았다. ${꼬리안내}` };
}

/**
 * 방금 올린 경로 가운데 올린 판에서 바탕을 정할 것 → 3방향 바탕 blob. T는 올린 커밋. 올린 판(e.새)은 C를 지을 때의 판(e.옛)에 내 변경을 얹은 것이다.
 * 그 뒤 다른 세션이 이 작업본을 옮기며 그 파일을 새 origin 판(밑) 위로 합쳐 두었으면, 내 변경도 그 판 위에 다시 얹어 바탕으로 쓴다 — 올린 판을 그대로 쓰면
 * 합쳐 둔 origin 줄이 작업본이 더한 줄로 보여, origin이 그 줄을 또 고쳤을 때 옛 줄이 새 줄 곁에 되살아난다(12-24 무작위 165판 가운데 4판).
 * 넣지 않은 경로는 여느 파일처럼 본다(남긴 때의 판이나 HEAD 판이 바탕이고, 방금 저장된 파일은 읽지 않는다):
 *   밑이 이미 T를 품은 커밋의 판이다 — 내 변경도 그 안에 있다. 다시 얹으면 origin이 뺀 내 줄이 바탕에 살아나, origin이 도로 넣은 줄이나 세션이 새로 쓴 파일을 지운다.
 *   밑 위에 다시 얹을 수 없다(새 파일 · 지움 · 겹침).
 */
function 올린바탕들(c, B, T, 바뀜) {
  if (!c.공용) return new Map(바뀜.map((e) => [e.경로, e.새]));   // 워크트리는 그 세션만 옮긴다
  const 남긴 = 남김읽기(c), B항 = 트리항목들(c.git, B, 바뀜.map((e) => e.경로)), 품음 = new Map();
  const 품었나 = (커밋) => { if (!품음.has(커밋)) 품음.set(커밋, Boolean(커밋) && 조상인가(c.git, T, 커밋)); return 품음.get(커밋); };
  return new Map(바뀜.flatMap((e) => {
    const 옛 = 남긴.get(e.경로), 밑 = 옛 ? 옛.바탕 : (B항.get(e.경로) || {}).sha || null;
    if (품었나(옛 ? 옛.커밋 : B)) return [];
    if (밑 === e.옛 || 밑 === e.새) return [[e.경로, e.새]];
    const m = 밑 && e.옛 && e.새 ? 세판합치기(c.git, c.저장, e.경로, 밑, e.옛, e.새, { 옛판아님: true }) : null;
    return m && !m.문제 ? [[e.경로, 블롭쓰기(c.git, c.저장, m.버퍼)]] : [];
  }));
}

/** 메인 작업본(공용)을 T로 따라가게 한다. 꼬리가 있거나 겹치면 건너뛴다. */
function 공용따라가기(c, T) {
  const 줄 = c.git.글(['worktree', 'list', '--porcelain']).split('\n');
  const 첫 = 줄.find((l) => l.startsWith('worktree '));
  if (!첫) return { 결과: '건너뜀', 이유: '공용 작업본을 찾지 못했다' };
  const 메인 = path.resolve(첫.slice('worktree '.length));
  if (메인 === path.resolve(c.저장소)) return null;
  let m;
  try { m = 맥락({ 저장소: 메인, 원격: c.원격, 가지: c.원격가지 }); } catch (e) { return { 결과: '건너뜀', 이유: `공용 작업본을 열지 못했다 — ${e.이유 || e.message}` }; }
  m.저장 = c.저장;
  if (m.가지 !== `refs/heads/${c.원격가지}`) return { 결과: '건너뜀', 이유: `공용 작업본이 ${c.원격가지} 가지가 아니다` };
  const 잠금 = 따라가기잠금(m);
  // 돌고 있는 쪽이 끝나면서 그사이 올라온 커밋까지 받는다(아래) — 기다리지 않는다. push한 세션을 몇 분씩 붙잡지 않게.
  if (!잠금) return { 결과: '건너뜀', 이유: '다른 세션이 공용 작업본을 따라가는 중이다 — 그쪽이 끝나면서 최신까지 받는다' };
  try {
    let 목표 = T, r = null;
    for (let 차례 = 0; 차례 < 3; 차례++) {
      const 곳 = 옮겨진자리(m, 목표), B = 곳.B;
      목표 = 곳.T;
      if (곳.꼬리) return 건너뜀기록(m, B, 목표, 곳.꼬리);
      const 계획 = 따라가기계획(m, B, 목표);
      if (계획.결과 === '멈춤') return { ...건너뜀기록(m, B, 목표, 계획.이유), 걸림: 계획.걸림 };
      if (계획.결과 !== '계획') { r = r || { 결과: 계획.결과 }; } else {
        const 이번 = 따라가기실행(m, 계획);
        따라가기기록(m, B, 목표, 이번);
        if (이번.결과 !== '따라감' && 이번.결과 !== '이미 최신') return { 결과: '건너뜀', 이유: 이번.이유 };
        r = 회차합치기(r, 이번);
      }
      const 최신 = m.git.글(['rev-parse', '--verify', `refs/remotes/${m.원격}/${m.원격가지}^{commit}`]);
      if (최신 === 목표 || !조상인가(m.git, 목표, 최신)) break;
      목표 = 최신;
    }
    return r;
  } catch (e) {
    return 건너뜀기록(m, null, T, e.이유 || e.message);
  } finally {
    잠금.풀기();
  }
}

/** 앞 회차에 옮겼으면 그 시작점 · 경로 수를 잇고, 남긴 경로는 마지막 회차 그대로 보인다. */
function 회차합치기(앞, 이번) {
  if (!앞 || 앞.결과 !== '따라감') return 이번;
  const { 남김: _앞남김, ...앞만 } = 앞;
  if (이번.결과 !== '따라감') return { ...앞만, ...(이번.남김 ? { 남김: 이번.남김 } : {}) };
  return { ...이번, B: 앞.B, 경로: 앞.경로 + 이번.경로, 새판: 앞.새판 + 이번.새판, 고침: [...앞.고침, ...이번.고침] };
}

function 건너뜀기록(m, B, T, 이유) {
  따라가기기록(m, B, T, { 결과: '건너뜀', 이유 });
  return { 결과: '건너뜀', 이유 };
}

// ── 명령 ────────────────────────────────────────────────────────────────────

/** 옵션: 저장소 · 경로들[] · 모두 · 조각 · 메시지 · 메시지파일 · 실행 · 폴더 · 자세히 · 줄끝그대로 · 옛판아님 · 공용안따라감 · 운영안따라감 ·
 *  시험건너뜀 · 무관실패 · 무관까닭 · 짝검사건너뜀 · 짝검사표(시험이 주는 짝 검사 표 — 없으면 tools/짝검사.js 기본표) */
// ── 관련 시험·CI 빨간불(push 전, 2026-10-21) ─────────────────────────────────────

/** 커밋 메시지 끝 트레일러(Co-Authored-By 꼴) 앞에 한 문단을 넣는다 — 뒤에 붙이면 트레일러가 끝 문단이 아니게 된다. */
function 트레일러앞에(메시지, 문단) {
  if (!메시지 || !문단) return 메시지;
  const 문단들 = 메시지.replace(/\s+$/, '').split(/\n[ \t]*\n/);
  const 끝 = 문단들[문단들.length - 1];
  if (문단들.length > 1 && 끝.split('\n').every((l) => /^[A-Za-z][A-Za-z-]*: \S/.test(l))) 문단들.splice(문단들.length - 1, 0, 문단);
  else 문단들.push(문단);
  return `${문단들.join('\n\n')}\n`;
}

/** --무관실패 값(쉼표로 이은 글 · 글 배열) → 저장소 기준 시험 파일 목록(겹침 없이, 준 차례). 빈 칸은 버린다. */
function 무관목록읽기(값) {
  const 낱 = (Array.isArray(값) ? 값 : [값]).flatMap((v) => String(v ?? '').split(','));
  return [...new Set(낱.map((v) => v.trim().replace(/\\/g, '/').replace(/^(?:\.\/)+/, '')).filter(Boolean))];
}

/**
 * --무관실패 판정(순수 함수, 12-14 장 261212-ALL-push-named-unrelated-failures). 관련 시험은 평소대로 고르고 돌린 뒤 판정에서만 쓴다.
 * 시험결과: tools/관련시험.js 돌리기 결과 · 목록: 무관목록읽기 결과 · 고른시험: 이번에 고른 시험 파일.
 * → { 덮음: true, 깨짐, 통과, 안고름, 나머지통과 }  깨진 파일이 모두 목록에 있다(통과했으면 깨짐이 빈 배열)
 *   { 덮음: false, 목록밖? , 까닭 }               지금과 같은 판정을 쓴다. 목록밖은 목록에 없는데 깨진 파일이다.
 * 시간 넘김 · TAP 오류 · CI 희소 걸림(올릴 커밋에 없는 파일 · CI가 받지 않는 파일) · 끝까지 못 본 파일 · 파일 칸이 없거나
 * TAP에 실패 줄 없이 지어낸 실패(띄우지 못함 · 신호 · 몰이 고장)는 덮지 않는다 — 깨진 파일을 가를 수 없으면 옵션이 없을 때와 같다.
 */
function 무관실패판정(시험결과, 목록, { 고른시험 = [] } = {}) {
  const 적음 = new Set(목록 || []);
  const 고름 = [...new Set(고른시험 || [])];
  const 고른표 = new Set(고름);
  if (!적음.size) return { 덮음: false, 까닭: '--무관실패가 없다' };
  if (!시험결과 || typeof 시험결과 !== 'object') return { 덮음: false, 까닭: '시험 결과를 읽지 못했다' };
  const 통과목록 = (깨짐) => [...적음].filter((f) => 고른표.has(f) && !깨짐.has(f));
  const 안고름 = [...적음].filter((f) => !고른표.has(f));
  if (시험결과.통과함) return { 덮음: true, 깨짐: [], 통과: 통과목록(new Set()), 안고름, 나머지통과: 고름.length };
  if (시험결과.시간넘김) return { 덮음: false, 까닭: '시간 넘김' };
  if (시험결과.TAP오류) return { 덮음: false, 까닭: 'TAP 오류' };
  if (시험결과.희소 && Array.isArray(시험결과.희소.걸림) && 시험결과.희소.걸림.length) return { 덮음: false, 까닭: 'CI 희소 체크아웃 걸림' };
  if (시험결과.못봄) return { 덮음: false, 까닭: '끝까지 못 본 파일이 있다' };
  const 실패 = Array.isArray(시험결과.실패) ? 시험결과.실패 : [];
  if (!실패.length) return { 덮음: false, 까닭: '깨진 시험이 결과에 없다' };
  if (실패.some((x) => !x || typeof x.파일 !== 'string' || !x.파일)) return { 덮음: false, 까닭: '깨진 시험의 파일 칸이 없다' };
  if (실패.some((x) => x.기록없음)) return { 덮음: false, 까닭: 'TAP에 실패 줄 없이 깨졌다(띄우지 못함 · 신호 · 몰이 고장)' };
  // 깨지거나 취소된 시험 수보다 파일을 가른 실패가 적으면 가르지 못한 실패가 있다 — 덮지 않는다(검수 GA1)
  const 셈 = (Number(시험결과.실패수) || 0) + (Number(시험결과.취소) || 0);
  if (셈 > 실패.length) return { 덮음: false, 까닭: `깨지거나 취소된 시험 ${셈}개 가운데 ${실패.length}개만 파일을 가렸다` };
  const 깨짐 = new Set(실패.map((x) => x.파일.replace(/\\/g, '/')));
  const 목록밖 = [...깨짐].filter((f) => !적음.has(f)).sort();
  if (목록밖.length) return { 덮음: false, 목록밖, 까닭: '--무관실패에 적지 않은 파일이 깨졌다' };
  const 깨진목록 = [...깨짐].sort();
  return { 덮음: true, 깨짐: 깨진목록, 통과: 통과목록(깨짐), 안고름, 나머지통과: 고름.filter((f) => !깨짐.has(f)).length };
}

/** 덮은 판정 → 커밋 글 한 줄(깨진 파일이 없으면 빈 글). */
function 무관실패줄(판, 까닭) {
  if (!판 || !판.덮음 || !판.깨짐.length) return '';
  return `관련 시험 무관 실패: ${판.깨짐.join(', ')} — ${까닭} (나머지 ${판.나머지통과}개 통과)`;
}

/** 커밋 글만 바꾼 같은 커밋(나무 · 부모 · 지은이 그대로). */
function 글바꾼커밋(git, 커밋, 메시지) {
  const [트리, 부모줄, 이름, 메일, 날짜] = git(['log', '-1', '--format=%T%x00%P%x00%an%x00%ae%x00%ad', '--date=raw', 커밋]).toString('utf8').replace(/\n+$/, '').split('\0');
  const 부모 = 부모줄.split(' ').filter(Boolean).flatMap((x) => ['-p', x]);
  return git.글(['commit-tree', 트리, ...부모, '-F', '-'], {
    input: Buffer.from(메시지, 'utf8'), env: { GIT_AUTHOR_NAME: 이름, GIT_AUTHOR_EMAIL: 메일, GIT_AUTHOR_DATE: 날짜 },
  });
}

/**
 * 짝 검사나 관련 시험을 고르다 난 오류를 요약에 싣는 꼴 → { 못고름: 까닭 한 줄, 고치는법?: 줄들 }.
 * 오류에 글이 없어도 못고름은 비우지 않는다 — 비면 「고른 것 0개」와 같아 보여 아무것도 확인하지 않은 채 올라간다(12-20).
 * 오류가 고치는법을 들고 왔으면 그대로 싣고, 꾸러미를 못 찾은 오류에는 이 도구가 있는 작업본(뿌리)을 고치는 법을 붙인다. node_modules가
 * 없는 워크트리에서 나는 꼴이다.
 */
function 못고른요약(e, { 뿌리 = path.resolve(__dirname, '..', '..'), 플랫폼 = process.platform } = {}) {
  const 못고름 = String(e?.message ?? e ?? '').trim().split(/\r?\n/)[0].slice(0, 300) || '까닭을 알 수 없는 오류';
  const 꾸러미 = e && e.code === 'MODULE_NOT_FOUND' ? (/^Cannot find module '([^'./\\:][^'\\:]*)'/.exec(못고름) || [])[1] : null;
  if (!꾸러미) return { 못고름, ...(Array.isArray(e?.고치는법) ? { 고치는법: e.고치는법 } : {}) };
  const 따옴 = (p) => `'${p.replaceAll("'", "''")}'`; // PowerShell 작은따옴표 글
  const 이을곳 = path.join(뿌리, 'node_modules'), 공용것 = path.join(require('./공용작업본.js').공용작업본(뿌리), 'node_modules');
  let 설치할곳 = null; // node_modules가 있으면 그것이 실제로 있는 작업본 — 링크를 둔 사본에서 npm ci를 돌리면 공용 작업본 것을 지운다
  try { 설치할곳 = path.dirname(fs.realpathSync(이을곳)); } catch { /* node_modules가 없다 */ }
  if (설치할곳 || 플랫폼 !== 'win32' || !fs.existsSync(path.join(공용것, 꾸러미))) {
    return { 못고름, 고치는법: [`${꾸러미} 꾸러미가 깔려 있지 않다. ${설치할곳 || 뿌리}에서 package-lock.json대로 설치하고 같은 명령을 다시 돌린다`] };
  }
  return { 못고름, 고치는법: [
    `이 도구가 있는 작업본에 node_modules가 없다. 공용 작업본 것을 잇고 같은 명령을 다시 돌린다(PowerShell): New-Item -ItemType Junction -Path ${따옴(이을곳)} -Target ${따옴(공용것)}`,
    `이 작업본을 지우기 전에는 그 링크부터 끊는다(PowerShell): [System.IO.Directory]::Delete(${따옴(이을곳)}, $false)`,
  ] };
}

/** 짝 검사 표에서 이번 push의 경로가 걸리는 줄을 고른다(옵션.짝검사표는 시험이 주는 표). SYNK_짝검사=끔이면 안 고른다. */
function 짝검사고르기(c, 만든, 옵션) {
  if (!짝검사 || process.env.SYNK_짝검사 === '끔') return null;
  try {
    const 고름 = 짝검사.고르기({ root: c.저장소, 바뀐: 만든.바뀜.map((e) => e.경로), 표: 옵션.짝검사표 || null });
    return { 고름, 요약: { 수: 고름.length, 검사: 고름.map((x) => x.줄.이름) } };
  } catch (e) {
    return { 고름: [], 요약: { 수: 0, 검사: [], ...못고른요약(e) } };
  }
}

/** 고른 짝 검사를 작업본에서 돌린다. 작업본 대조에 쓸 것 — 통째로 올리는 경로(조각으로 일부만 올리는 경로는 뺀다)·새 파일·
 *  작업본의 바뀐 경로·바탕과 origin 사이에 origin이 바꾼 경로. */
async function 짝검사돌리기(c, 만든, 판, B, O, 조각, 머리) {
  const 조각경로 = new Set([...조각].filter(([, v]) => v !== '전부').map(([p]) => p));
  const 더러운 = [...상태읽기(c.git)].map(([경로, s]) => ({ 경로, 추적: s.x !== '?' }));
  let 뒤처진 = [];
  if (B !== O) {
    try { 뒤처진 = c.git(['diff', '--name-only', '--no-renames', '-z', B, O]).toString('utf8').split('\0').filter(Boolean); } catch (_) { 뒤처진 = []; }
  }
  return 짝검사.돌리기({
    root: c.저장소, 고름: 판.고름, 공용: c.공용, 더러운, 뒤처진,
    올린: 만든.바뀜.map((e) => e.경로).filter((p) => !조각경로.has(p)),
    새파일: 만든.바뀜.filter((e) => !e.옛 && e.새).map((e) => e.경로),
    올릴판글: 올릴판읽기(c.git, 머리, [...new Set(판.고름.filter((x) => x.줄.올릴판).flatMap((x) => x.줄.원천))]),
  });
}

/**
 * 올릴 커밋(머리)의 글을 읽는 함수(경로 → 글). 그 커밋에 일반 파일로 없으면(없음 · 링크 · 폴더) null이다.
 * 작업본 디스크의 미커밋과 Windows 줄끝이 섞이지 않는다. 처음 부를 때 볼 경로들을 git 두 번으로 모두 읽고, 부르지 않으면 git도 안 부른다.
 */
function 올릴판읽기(git, 머리, 경로들) {
  let 글들 = null;
  const 읽기 = () => {
    const sha들 = new Map();
    for (const 줄 of git(['ls-tree', '-z', 머리, '--', ...경로들]).toString('utf8').split('\0')) {
      const m = /^100\d{3} blob ([0-9a-f]+)\t([^]*)$/.exec(줄);
      if (m) sha들.set(m[2], m[1]);
    }
    const 블롭들 = 블롭읽기(git, new Map(), [...sha들.values()]);
    return new Map([...sha들].map(([p, sha]) => [p, 블롭들.get(sha).toString('utf8')]));
  };
  return (경로) => (글들 ??= 읽기()).get(경로) ?? null;
}

/**
 * 올릴 커밋(머리)의 트리에 상대경로가 정규 파일(blob 100644 · 100755)로 있나 — 비코드 판정의 편 표식 확인(12-20 r2 GA2·A2).
 * 작업본 디스크나 미커밋 표식은 보지 않는다. 심볼릭 링크(120000) · 트리 · 없음 · 오류는 모두 false.
 */
function 커밋정규파일있나(git, 머리) {
  const 메모 = new Map();
  return (상대경로) => {
    if (!머리 || typeof 상대경로 !== 'string' || !상대경로) return false;
    if (메모.has(상대경로)) return 메모.get(상대경로);
    let 있음 = false;
    try {
      const r = git.돌리기(['ls-tree', '-z', 머리, '--', 상대경로], { 허용: null });
      if (r.status === 0) {
        for (const 줄 of String(r.stdout || '').split('\0')) {
          const 탭 = 줄.indexOf('\t');
          if (탭 < 0) continue;
          const [모드, 종류] = 줄.slice(0, 탭).split(' ');
          if (줄.slice(탭 + 1) === 상대경로 && 종류 === 'blob' && (모드 === '100644' || 모드 === '100755')) { 있음 = true; break; }
        }
      }
    } catch { 있음 = false; }
    메모.set(상대경로, 있음);
    return 있음;
  };
}

async function 관련시험고르기(c, 만든, 실행, { 앞, 머리, 건너뜀 = null, 덧글 = null, 시험강제 = false } = {}) {
  // SYNK_비코드시험생략=끔은 「로컬 시험을 꼭 돌라」는 뜻이라 SYNK_관련시험=끔보다 앞선다(12-20 r3 GA5).
  const 생략끔 = process.env.SYNK_비코드시험생략 === '끔';
  if (!관련시험 || (!시험강제 && !생략끔 && process.env.SYNK_관련시험 === '끔')) return null;
  try {
    // 미리 보기는 받아 둔 지도로만 고른다(지도 받기는 6시간마다, --실행 때만).
    const 바뀐 = 만든.바뀜.map((e) => e.경로);
    if (typeof 관련시험.기록전용인가 === 'function' && 관련시험.기록전용인가(c.저장소, 바뀐)) {
      return { 고름: { 시험: [], 까닭: {}, 기록전용: true, 지도: null }, 요약: { 수: 0, 시험: [], 기록전용: true, 지도: null } };
    }
    // 비코드·영상 편 푸시(tools/lib/비코드푸시.cjs, 12-20)는 로컬 관련 시험을 생략한다 — 전체 시험은 GitHub CI가 돈다.
    // 편 표식은 올릴 커밋 트리의 정규 파일로만 본다(작업본 디스크는 보지 않는다). --시험강제 · SYNK_비코드시험생략=끔이면 생략하지 않는다.
    if (!시험강제 && !생략끔) {
      let 비코드 = null;
      try { if (비코드도구 && typeof 비코드도구.비코드푸시판정 === 'function') 비코드 = 비코드도구.비코드푸시판정(바뀐, { 표식확인: 커밋정규파일있나(c.git, 머리) }); } catch { 비코드 = null; }
      if (비코드 && 비코드.생략 === true) {
        // 판정한 커밋(머리)을 싣는다 — push 거절 뒤 다시 쌓아 머리가 바뀌면 올리기가 다시 판정한다(12-20 r3 GA2).
        return {
          머리,
          고름: { 시험: [], 까닭: {}, 기록전용: false, 비코드생략: true, 비코드분류: 비코드.분류, 지도: null },
          요약: { 수: 0, 시험: [], 기록전용: false, 비코드생략: true, 비코드분류: 비코드.분류, 지도: null },
        };
      }
    }
    const 모두 = 관련시험.고르기({ root: c.저장소, 바뀐, 받기: Boolean(실행) });
    // 미리 보기는 GitHub에 묻지 않으니 좁히지 않고 몇 단계 건너 이어진 시험 수만 알린다. 시험을 건너뛰는 판은 가를 것이 없다.
    // --시험강제면 미루지 않고 고른 시험을 모두 돈다.
    const { 고름, 미룸, 못미룸 } = 좁히기도구 && 실행 && !건너뜀 && !시험강제
      ? await 좁히기도구.좁히기({ root: c.저장소, 고름: 모두, 바뀐, 앞, 머리, 가지: c.원격가지, 원격: c.원격, 덧글 }) : { 고름: 모두 };
    return { 고름, 미룸, 요약: { 수: 고름.시험.length, 시험: 고름.시험.slice(0, 8), 기록전용: 고름.기록전용, 지도: 고름.지도,
      ...(!실행 && !건너뜀 && !시험강제 && 모두.간접?.length ? { 건너이어짐: 모두.간접.length } : {}),
      ...(미룸 ? { 미룸: { 수: 미룸.수, 시험: 미룸.시험.slice(0, 8) } } : {}), ...(못미룸 ? { 못미룸 } : {}) } };
  } catch (e) {
    return { 고름: { 시험: [], 까닭: {} }, 요약: { 수: 0, 시험: [], ...못고른요약(e) } };
  }
}

/**
 * 짝 검사나 관련 시험을 고르지 못해 올리면 안 되는 push인가 → 무엇을 왜 못 골랐는지 한 줄, 아니면 null.
 * 까닭을 적고 건너뛴 쪽은 부르는 쪽이 null로 준다. 기록 전용 push는 CI도 무거운 검사를 띄우지 않으니 짝 검사를 못 골라도 지나간다
 * (관련 시험은 고르기 전에 기록 전용과 비코드 push를 가르므로 여기까지 오지 않는다). 기록 전용인지는 작업본이 아니라 올릴 커밋(머리)의
 * 규칙으로 본다 — 다시 쌓는 사이 남이 규칙을 바꿨을 수 있다. 못 읽으면 기록 전용이 아니라고 본다.
 */
function 못고른것(c, 만든, 머리, 짝판, 시험판) {
  const 짝못 = 짝판?.요약.못고름, 시험못 = 시험판?.요약.못고름;
  const 기록만 = () => {
    try { return 관련시험.기록전용인가(c.저장소, 만든.바뀜.map((e) => e.경로), c.git.글(['show', `${머리}:.github/workflows/syntax-check.yml`])); }
    catch { return false; }
  };
  return [짝못 && !기록만() && `짝 검사를 고르지 못했다(${짝못})`, 시험못 && `관련 시험을 고르지 못했다(${시험못})`].filter(Boolean).join(' · ') || null;
}

/**
 * 공용 작업본에서 깨진 시험이 남의 미커밋을 읽었을 수 있나 — 그런 경로들(없으면 빈 배열 = 내 변경 탓으로 보고 막는다).
 * 시험은 커밋할 트리가 아니라 작업본 파일로 돈다. 그래서 「막는다」는 깨진 시험이 남이 고치는 파일을 하나도 안 읽는다고
 * 보일 때만이다(아르곤 10-22 P1): 지도에 있는 시험은 지도의 세 기준(읽음·폴더·무늬)을 다 보고, 지도에 없는 시험(이번 push로 처음
 * 넣은 시험·지도 뒤에 생긴 시험·지도를 못 받음)은 그 시험이 불러오는 파일(관련시험.불러오는파일 — 그 시험과 require·import로 닿는
 * 모듈)로 본다. 10-30까지는 지도에 없으면 섞였다고 봐서, 공용 작업본에서 처음 넣은 시험이 깨진 채 올라갔다(840a50cad).
 * 후보에는 --조각으로 일부만 올린 내 경로도 든다(작업본에는 남의 조각이 남아 있다).
 * 면제는 「보인 실패 하나하나가 남의 미커밋 탓일 수 있다」를 말할 뿐이다. 실패 목록이 모자랄 수 있거나 실패의 주인을 모르면 따지지 않는다
 * (11-26 GPT 검수 세 회차 — 끝나지 않은 시험 · 빈 실패 목록 · 하나만 읽어도 전부 면제 — 뒤 Fable 5.2 면제 설계 검토). 그래서 막는다:
 *   기록을 믿을 수 없을 때(TAP오류), 끊기지 않았는데 끝까지 못 본 파일이 있을 때(몰이가 죽었다 — 끊긴 실행의 못봄은 시간 넘김과 같은 뜻이다),
 *   실패가 없거나 그 시험 파일을 모르거나 고른 시험 밖일 때, TAP 없이 지어낸 실패(기록없음 — 띄우지 못함 · 신호 · 종료 코드만)일 때,
 *   깨진 시험 가운데 하나라도 남의 미커밋을 안 읽을 때. 실패의 파일은 그 실패가 나온 시험 파일이다(관련시험.돌리기가 파일마다 돌려 붙인다).
 */
function 남의미커밋섞임(c, 만든, 결과, 고른시험, 조각경로들 = []) {
  const 내것 = new Set(만든.바뀜.map((e) => e.경로));
  const 후보 = [...new Set([...[...상태읽기(c.git).keys()].filter((p) => !내것.has(p)), ...조각경로들])];
  const 실패 = 결과.실패 || [];
  if (!후보.length) return [];
  if (결과.TAP오류 || (결과.못봄 && !결과.시간넘김) || !실패.length) return [];
  if (실패.some((x) => !x.파일 || x.기록없음 || !고른시험.includes(x.파일))) return [];
  const 깨진시험 = [...new Set(실패.map((x) => x.파일))];
  let 지도 = null;
  try { 지도 = 관련시험.지도읽기(c.저장소, { 받기: false }); } catch { 지도 = null; }
  const 찾기 = 관련시험.불러오는파일찾기(c.저장소);
  const 판정 = new Map(깨진시험.map((t) => {
    const 칸 = 지도 && 지도.시험[t];
    if (칸) return [t, (p) => Boolean(관련시험.읽나(칸, p))];
    const 파일들 = 찾기(t);
    return [t, (p) => !파일들 || 파일들.has(p)];
  }));
  const 읽은 = 깨진시험.map((t) => 후보.filter((p) => t === p || 판정.get(t)(p)));
  return 읽은.some((목록) => !목록.length) ? [] : [...new Set(읽은.flat())];
}

function CI경고(c) {
  if (!ci빨간불 || process.env.SYNK_관련시험 === '끔') return null;
  try { return ci빨간불.빠른경고글(ci빨간불.빠른상태({ sh: ci빨간불.실행기(c.저장소) })); } catch { return null; }
}

// ── 늘 읽는 문서 크기 알림(2026-10-24 경량화 2차, 막지 않음) ─────────────────────────
// 늘 읽는 문서가 상한을 넘겨 커지거나 결정·트랙에 2KB 넘는 줄이 새로 들어오면 결과에 알림만 붙인다(이 push가 바꾼 경로만 본다).
// 숫자는 문서상한.js 한 곳에, 까닭은 docs/_ops/크기_상한.md에 있다.
const KB = (n) => `${(n / 1024).toFixed(1)}KB`;

function 크기알림(git, O, 머리, 바뀐) {
  const 알림 = [];
  const 크기 = (rev, p) => { try { return Number(git.글(['cat-file', '-s', `${rev}:${p}`])); } catch { return null; } };
  for (const [p, 상한] of Object.entries(문서상한.바이트)) {
    if (!바뀐.has(p)) continue;
    const 앞 = 크기(O, p), 뒤 = 크기(머리, p);
    // 이미 넘은 문서를 줄이는 push는 조용하다 — 커질 때만 알린다.
    if (뒤 != null && 뒤 > 상한 && (앞 == null || 뒤 > 앞)) 알림.push(`${p} ${KB(뒤)} — 상한 ${KB(상한)}을 넘겨 커졌다(전 ${앞 == null ? '없음' : KB(앞)})`);
  }
  for (const [p, 상한] of Object.entries(문서상한.새줄바이트)) {
    if (!바뀐.has(p)) continue;
    let 글;
    try { 글 = git(['diff', '--no-color', '--no-ext-diff', '--no-renames', '-U0', O, 머리, '--', p]).toString('utf8'); } catch { continue; }
    const 긴 = [];
    let 덩어리안 = false;   // 머리(diff --git·+++)를 지나 @@ 뒤부터가 내용 줄이다
    for (const l of 글.split('\n')) {
      if (l.startsWith('@@')) { 덩어리안 = true; continue; }
      if (덩어리안 && l.startsWith('+')) {
        const 줄 = l.slice(1).replace(/\r$/, '');
        if (Buffer.byteLength(줄) > 상한) 긴.push(줄);
      }
    }
    if (긴.length) 알림.push(`${p}에 ${KB(상한)} 넘는 줄 ${긴.length}개 — ${긴.slice(0, 3).map((줄) => `「${[...줄].slice(0, 30).join('')}…」 ${KB(Buffer.byteLength(줄))}`).join(' · ')}${긴.length > 3 ? ' …' : ''}`);
  }
  return 알림.length ? 알림 : null;
}

/** 재실행 결과(재)를 앞 판 결과(앞)에 합친다(12-07 설계 검토 P2-④) — 다시 돈 시험(대상)의 앞 실패 · 셈은 새것으로 바꾸고, 다시 돌지 않은 시험의
 *  실패(남의 미커밋 면제를 받은 실패 포함)와 셈은 보존한다. 파일별 셈(앞셈)이 있으면 다시 돈 파일의 앞 셈을 빼고, 없으면 빼지 않는다(보수적 합산).
 *  시간넘김 · 면제없음은 둘 중 하나라도면 남긴다. */
function 원본합치기(앞 = {}, 재 = {}, 대상 = [], 앞셈 = null) {
  const 대상집합 = new Set(대상);
  const 앞실패 = (앞.실패 || []).filter((x) => !대상집합.has(x.파일));
  const 합친실패 = [...앞실패, ...(재.실패 || [])];
  let 시험 = 앞.시험 || 0, 통과 = 앞.통과 || 0;
  for (const t of 대상) {
    const 셈 = 앞셈 && 앞셈[t];
    if (셈) { 시험 -= 셈.시험 || 0; 통과 -= 셈.통과 || 0; }
  }
  시험 = Math.max(0, 시험) + (재.시험 || 0);
  통과 = Math.max(0, 통과) + (재.통과 || 0);
  // 앞 판이 다시 돈 시험의 실패만으로 깨졌던 것이면(끊김 · 기록 오류 없음) 앞 판은 이제 통과로 본다
  const 앞통과 = Boolean(앞.통과함) || (!앞.시간넘김 && !앞.TAP오류 && !앞.못봄 && !앞실패.length && (앞.실패 || []).length > 0);
  const 시간넘김 = Boolean(앞.시간넘김 || 재.시간넘김), 면제없음 = Boolean(앞.면제없음 || 재.면제없음);
  const TAP오류 = 앞.TAP오류 || 재.TAP오류 || null;
  const 끝난시험 = [...new Set([...(Array.isArray(앞.끝난시험) ? 앞.끝난시험.filter((t) => !대상집합.has(t)) : []), ...(Array.isArray(재.끝난시험) ? 재.끝난시험 : [])])].sort();
  const 이유 = [...new Set([앞.이유, 재.이유].filter(Boolean))].join(' · ');
  const 결과 = { ...앞, 시험, 통과, 실패: 합친실패, 실패수: 합친실패.length, 통과함: 앞통과 && Boolean(재.통과함) && !합친실패.length,
    초: (앞.초 || 0) + (재.초 || 0), 끝난시험 };
  delete 결과.시간넘김; delete 결과.면제없음; delete 결과.TAP오류; delete 결과.이유;
  if (시간넘김) 결과.시간넘김 = true;
  if (면제없음) 결과.면제없음 = true;
  if (TAP오류) 결과.TAP오류 = TAP오류;
  if (이유) 결과.이유 = 이유;
  return 결과;
}

/**
 * 관련 시험이 깨져 멈출 때의 안내(12-14). 깨진 파일을 가를 수 있으면 그 이름을 채운 --무관실패 명령을 먼저 권한다.
 * --시험건너뜀은 시험이 시간 안에 돌지 못할 때만 쓴다(동작과 커밋 글은 그대로).
 */
function 시험멈춤안내(시험결과, 고른시험, 무관) {
  const 고치기 = '고쳐서 다시 올린다';
  const 건너뜀글 = '--시험건너뜀 "<까닭>"은 시험이 시간 안에 돌지 못할 때만 쓴다';
  const 덮지않음 = 무관 && !무관.덮음 ? ` 이번 실패(${무관.까닭})는 --무관실패가 덮지 않는다.` : '';
  const 깨진 = [...new Set((시험결과.실패 || []).map((x) => x && x.파일).filter((f) => typeof f === 'string' && f).map((f) => f.replace(/\\/g, '/')))].sort();
  if (무관 && 무관.목록밖) {
    return `--무관실패에 적지 않은 파일이 깨졌다: ${무관.목록밖.join(', ')}. ${고치기}. 그 파일도 이 push와 무관하면 --무관실패 "${깨진.join(',')}" --무관까닭 "<까닭>"으로 다시 올린다. ${건너뜀글}`;
  }
  const 시범 = 깨진.length ? 무관실패판정(시험결과, 깨진, { 고른시험 }) : null;
  if (!무관 && 시범 && 시범.덮음) {
    return `${고치기}. 깨진 시험이 이 push와 무관하면 --무관실패 "${깨진.join(',')}" --무관까닭 "<까닭>"을 붙인다(나머지 관련 시험은 그대로 돈다). ${건너뜀글}`;
  }
  return `${고치기}.${덮지않음} ${건너뜀글}`;
}

/**
 * 관련 시험을 시작하지 않고 멈출 때의 글(12-18, 관련시험.js 미리멈춤판) — 일꾼 서버를 못 써 고른 파일이 모두 이 PC 몫이 됐는데
 * 이 PC가 한도 안에 다 돌 수 없을 때다. 까닭(일꾼을 못 쓴 까닭과, 한 번 더 돌아 봤는지)과 할 일을 적는다.
 */
function 미리멈춤글(시험결과) {
  const m = 시험결과.미리멈춤 || {};
  const 일꾼 = 시험결과.일꾼 || {};
  const 다시 = 일꾼.다시 ? ` 일꾼이 처음에 되돌아(${일꾼.다시}) 한 번 더 돌았지만 또 되돌았다.` : '';
  return `관련 시험을 시작하지 않았다 — 일꾼 서버를 못 써(${일꾼.까닭 || '까닭 모름'}) 고른 파일 ${m.파일}개가 모두 이 PC 몫이 됐는데, `
    + `이 PC가 ${m.한도분}분 안에 돌 수 있는 ${m.감당}개쯤을 넘어 끝까지 돌 수 없다.${다시} 아무것도 올리지 않았다. `
    + '일꾼 서버 상태를 node tools/일꾼서버.js로 보고(켜져 있는데 대답이 없으면 --다시켜기) 같은 명령으로 다시 올린다. '
    + `일꾼이 오래 돌아오지 않으면 PC가 한가할 때 SYNK_일꾼=끔을 붙여 이 PC에서 다 돌릴 수 있다(${m.한도분}분 한도는 그대로다).`;
}

// 이어올리기에서는 작업 파일과 색인을 읽어 새 커밋을 만들지 않는다. 매 커밋의 경로를 검사 대상으로 합친다.
function 남은커밋(c, B, O) {
  const { git } = c;
  const 범위 = O + '..' + B;
  if (git.글(['rev-list','--merges',범위])) return { 결과: '멈춤', 이유: '병합 커밋은 수동으로 확인한다' };
  const 커밋들 = git.글(['rev-list','--reverse','--cherry-pick','--right-only','--no-merges',O+'...'+B]).split('\n').filter(Boolean);
  if (!커밋들.length) return { 결과: '올릴 것 없음', 이미반영: true };
  const 경로 = new Map();
  for (const sha of 커밋들) {
    for (const e of 날차이읽기(git(['diff-tree','-r','--no-renames','--no-abbrev','-z',sha+'^',sha]))) 경로.set(e.경로, e);
  }
  return { 결과: '만듦', C: B, 커밋들, 바뀜: [...경로.values()], 조각보기: [], 줄끝고침: [], 변환경로: new Set() };
}

function 안전이동(c, B, T) {
  const { git } = c;
  // reset --keep도 스테이징을 풀 수 있으므로 색인이 달라졌을 때는 사본을 그대로 둔다.
  if (머리(c) !== B || git.글(['symbolic-ref','HEAD']) !== c.가지 ||
      git.돌리기(['diff','--cached','--quiet',B], { 허용: null }).status !== 0 ||
      git.돌리기(['reset','--keep',T], { 허용: null }).status !== 0) {
    return { 결과: '보존', 이유: '작업 중인 파일이나 색인이 있어 사본을 그대로 두었다' };
  }
  return { 결과: '따라감' };
}

/**
 * 편 검사이력 함께 담기(12-17) — 준 경로가 편 폴더(게시/준비.json · 컷표.json · 컷순서.json이 있는 폴더, 위로 여섯 층까지) 안이면 그 편의
 * 바뀐 게시/검사이력.jsonl도 올릴 경로에 더한다. 검사 도구(최종본검사 · 컷연속성검사 · 받은뒤검사 · 올리기전검사)는 돌 때마다 그 장부에
 * 한 줄씩 덧붙이는데(tools/lib/검사이력.js) 장부만 따로 올리는 회차가 없어, 공용 작업본에 미커밋으로 쌓였다(12-17 정리 b264aabf4e로 56곳,
 * 같은 날 잔고증명서 편에서 다시). 그래서 편을 올리는 회차가 그 편의 장부를 함께 싣는다.
 * 담지 않는 것: 이미 준 경로에 든 장부 · 공용 작업본 인덱스에 스테이징된 장부(남이 올려 둔 것일 수 있다) · 작업본에서 지운 장부 ·
 * 바탕 판(공용 작업본이 남긴 경로면 그 바탕, 아니면 HEAD) 뒤에 줄만 더한 꼴이 아닌 장부(옛 판이면 남이 올린 줄을 지운다). 못 담은 것은 까닭과
 * 함께 돌려줘 화면에 알린다. 장부 줄 합치기는 쌓기의 장부 덧붙임(git-commit-plan.cjs)이 맡는다.
 * → { 담음: [경로…], 못담음: [{ 경로, 까닭 }] }
 */
function 편검사이력들(c, 경로들) {
  const 결과 = { 담음: [], 못담음: [] };
  if (!검사이력 || typeof 검사이력.편인가 !== 'function' || !경로들.length) return 결과;
  const { git } = c;
  const 편메모 = new Map();
  const 편인가 = (d) => {
    if (!편메모.has(d)) 편메모.set(d, Boolean(검사이력.편인가(path.join(c.저장소, ...d.split('/')))));
    return 편메모.get(d);
  };
  const 장부들 = new Set();
  for (const p of 경로들) {
    if (/(^|\/)tests\/fixtures(\/|$)/.test(p)) continue;   // 검사이력.js 편찾기와 같다 — 시험 픽스처에는 장부를 쓰지 않는다
    let d;
    try { d = fs.statSync(path.join(c.저장소, p)).isDirectory() ? p : path.posix.dirname(p); } catch { d = path.posix.dirname(p); }
    for (let i = 0; i < 6 && d && d !== '.'; i++) {
      if (편인가(d)) { 장부들.add(`${d}/게시/${검사이력.HISTORY || '검사이력.jsonl'}`); break; }
      if (path.posix.basename(d) === '마케팅') break;
      d = path.posix.dirname(d);
    }
  }
  const 후보 = [...장부들].filter((h) => !경로들.some((q) => h === q || h.startsWith(`${q}/`)));
  if (!후보.length) return 결과;
  const 상태 = git(['--no-optional-locks', 'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all', '--', ...후보]).toString('utf8')
    .split('\0').filter(Boolean).map((줄) => ({ x: 줄[0], y: 줄[1], 경로: 줄.slice(3) })).filter((s) => 후보.includes(s.경로));
  if (!상태.length) return 결과;
  const 남긴 = c.공용 ? 남김읽기(c) : new Map();
  // HEAD에 있는 장부 판 — 미추적(??)으로 보이는 장부도 본다. git rm으로 지운 자리에 검사 도구가 새 장부를 만들면 옛 줄을 지우게 된다(검수 GA2).
  const 머리항 = new Map();
  for (const 줄 of git(['ls-tree', '-z', 'HEAD', '--', ...new Set(상태.map((s) => s.경로))]).toString('utf8').split('\0')) {
    if (!줄) continue;
    const 탭 = 줄.indexOf('\t');
    const [, 종류, sha] = 줄.slice(0, 탭).split(' ');
    if (종류 === 'blob') 머리항.set(줄.slice(탭 + 1), sha);
  }
  // 한 경로가 「D 」와 「??」로 두 번 나올 수 있다(지운 뒤 새로 생김) — 경로마다 한 번만 판정하고, 지운 쪽이 있으면 담지 않는다(검수 GA2)
  const 경로별 = new Map();
  for (const s of 상태) { if (!경로별.has(s.경로)) 경로별.set(s.경로, []); 경로별.get(s.경로).push(s); }
  for (const [경로, 항들] of 경로별) {
    const 못 = (까닭) => 결과.못담음.push({ 경로, 까닭 });
    const 바탕sha = 남긴.has(경로) ? 남긴.get(경로).바탕 : 머리항.get(경로);
    if (항들.some((s) => s.x === 'D' || s.y === 'D')) { 못('작업본에서 지워졌다(그 자리에 새 장부가 생겼어도 올리면 옛 줄을 지운다)'); continue; }
    if (항들.length > 1) { 못(`작업본 상태가 덧붙임이 아니다(${항들.map((s) => `${s.x}${s.y}`).join(' · ')})`); continue; }
    const s = 항들[0];
    if (s.x === '?') {
      // 새 장부 — origin에도 새로 생겼으면 쌓기가 양쪽 줄을 합친다. 바탕에 같은 경로가 있으면(지웠다 새로 만듦) 옛 줄을 지우니 담지 않는다.
      if (바탕sha) 못('바탕에 있던 장부가 지워지고 새 장부가 생겼다 — 올리면 옛 줄을 지운다. 손으로 보고 올린다');
      else 결과.담음.push(경로);
      continue;
    }
    if (c.공용 && s.x !== ' ') { 못('공용 작업본 인덱스에 스테이징돼 있다 — 남이 올려 둔 것일 수 있다'); continue; }
    if (!/^[ MA]$/.test(s.x) || !/^[ M]$/.test(s.y)) { 못(`작업본 상태가 덧붙임이 아니다(${s.x}${s.y})`); continue; }
    try {
      if (!바탕sha) { 결과.담음.push(경로); continue; }
      const 바탕 = 블롭(git, c.저장, 바탕sha), 새 = fs.readFileSync(path.join(c.저장소, 경로));
      if (이진인가(바탕) || 이진인가(새)) { 못('바이너리다'); continue; }
      const 옛줄 = 줄나누기(글로(바탕)), 새줄 = 줄나누기(글로(새));
      // 바탕의 마지막 줄은 줄바꿈 없이 끝났어도 같은 줄로 본다(그 뒤에 줄바꿈과 새 줄이 붙는다). 줄이 하나도 늘지 않았으면(마지막 줄바꿈만
      // 지움 · 모드만 바뀜) 덧붙임이 아니다(검수 GA4). 커밋에 실제로 든 판은 C를 지은 뒤 장부다시보기가 바이트로 다시 본다(검수 GA1).
      const 앞이같다 = 새줄.length >= 옛줄.length && 옛줄.every((l, i) => l.글 === 새줄[i].글);
      if (앞이같다 && 새줄.length > 옛줄.length) 결과.담음.push(경로);
      else if (앞이같다) 못('바탕 판 뒤에 더한 줄이 없다 — 마지막 줄바꿈이나 파일 모드만 바뀌었다. 손으로 보고 올린다');
      else 못('바탕 판 뒤에 줄만 더한 꼴이 아니다 — 옛 판이면 남이 올린 줄을 지운다. 손으로 보고 올린다');
    } catch (e) { 못(`읽지 못했다 — ${String(e.message || e).slice(0, 80)}`); }
  }
  return 결과;
}

// 바탕 바이트 뒤에 줄만 더했나(12-17 검수 GA1 · GA4) — 새 판이 바탕 바이트 그대로로 시작하고, 그 뒤에 글자가 있는 줄을 하나 이상 더했다.
// 바탕이 줄바꿈 없이 끝났으면 더한 쪽은 줄바꿈부터여야 한다(아니면 바탕의 마지막 줄이 바뀐다).
function 덧붙인바이트인가(옛, 새) {
  if (!Buffer.isBuffer(옛) || !Buffer.isBuffer(새) || 새.length <= 옛.length || !새.subarray(0, 옛.length).equals(옛)) return false;
  const 더함 = 새.subarray(옛.length).toString('utf8');
  if (옛.length && 옛[옛.length - 1] !== 0x0a && !/^\r?\n/.test(더함)) return false;
  return /[^\r\n]/.test(더함);
}

/**
 * 함께 담은 편 장부를 커밋에 실제로 든 판으로 다시 본다(12-17 검수 GA1) — 편검사이력들이 고른 때와 C를 지은 때 사이(fetch, 다시 짓기)에
 * 남이 장부를 바꿨을 수 있다. C의 바탕(e.옛) 바이트 뒤에 줄만 더했고(덧붙인바이트인가) 모드가 같아야 싣는다. 못 실을 장부를 { 경로, 까닭 }으로 준다.
 */
function 장부다시보기(c, 바뀜, 담음) {
  const 뺄 = [];
  for (const p of 담음) {
    const e = 바뀜.find((x) => x.경로 === p);
    if (!e) continue;                       // 바탕과 같아 커밋에 들지 않았다
    const 못 = (까닭) => 뺄.push({ 경로: p, 까닭 });
    if (!e.새) { 못('커밋을 지을 때 보니 작업본에서 지워졌다'); continue; }
    if (!e.옛) continue;                    // 새 장부 — 지울 옛 줄이 없다
    if (e.옛모드 !== e.새모드) { 못(`커밋을 지을 때 보니 파일 모드가 바뀌었다(${e.옛모드} → ${e.새모드})`); continue; }
    try {
      if (!덧붙인바이트인가(블롭(c.git, c.저장, e.옛), 블롭(c.git, c.저장, e.새))) {
        못('커밋을 지을 때 보니 바탕 판 뒤에 줄만 더한 꼴이 아니다 — 고른 뒤 장부가 바뀌었다. 손으로 보고 올린다');
      }
    } catch (err) { 못(`커밋에 든 판을 읽지 못했다 — ${String(err.message || err).slice(0, 80)}`); }
  }
  return 뺄;
}

async function 올리기(옵션 = {}) {
  // 재실행용 격리 사본 — 같은 올리기 안의 재시도는 하나를 다시 쓰고, 끝나면 치운다(12-07 3차 GA1)
  let 격리사본 = null;
  try {
    const c = 맥락(옵션);
    c.저장 = new Map();
    const { git } = c;
    const 이어 = 옵션.이어올리기 === true;
    if (이어 && (c.공용 || !c.가지 || ['시험건너뜀','짝검사건너뜀','계획표건너뜀','무관실패','옛판아님'].some(k => 옵션[k] !== undefined))) {
      throw new 사용법오류('이어올리기는 검사 생략 없이 가지가 있는 연결 작업본에서만 쓴다');
    }
    const 조각 = new Map();
    for (const [p, v] of (옵션.조각 instanceof Map ? [...옵션.조각] : (옵션.조각 || []))) {
      const 경로 = 경로맞추기(c.저장소, p, c.기준폴더);
      const 고름 = typeof v === 'string' ? 고름읽기(v) : v;
      const 있던 = 조각.get(경로);
      if (있던 === '전부' || 고름 === '전부') { 조각.set(경로, '전부'); continue; }
      if (있던) for (const [id, 줄] of 고름) 있던.set(id, 있던.get(id) === true || 줄 === true ? true : new Set([...(있던.get(id) || []), ...줄]));
      else 조각.set(경로, 고름);
    }
    const 경로들 = [...new Set([...(옵션.경로들 || []).map((p) => 경로맞추기(c.저장소, p, c.기준폴더)), ...조각.keys()])];
    const 모두 = Boolean(옵션.모두);
    if (모두 && c.공용) throw new 사용법오류('--모두는 워크트리에서만 쓴다 — 공용 작업본에는 남의 미커밋이 섞인다');
    if (모두 && 경로들.length) throw new 사용법오류('--모두와 경로를 함께 주지 않는다');
    if (!이어 && !모두 && !경로들.length) throw new 사용법오류('올릴 경로를 준다(워크트리에서 바뀐 것을 모두 올리려면 --모두)');
    const 건너뜀 = 옵션.시험건너뜀 ? String(옵션.시험건너뜀).trim() : '';
    const 시험강제 = Boolean(옵션.시험강제);
    if (시험강제 && 건너뜀) throw new 사용법오류('--시험강제와 --시험건너뜀을 함께 주지 않는다');
    if (옵션.시험건너뜀 !== undefined && !건너뜀) throw new 사용법오류('--시험건너뜀 뒤에 까닭을 적는다(커밋 메시지에 남는다)');
    // --무관실패와 --무관까닭은 함께 준다(12-14). 깨진 시험 가운데 적은 파일만 판정에서 빼고 나머지 관련 시험은 그대로 돈다.
    const 무관목록 = 옵션.무관실패 !== undefined ? 무관목록읽기(옵션.무관실패) : [];
    const 무관까닭 = 옵션.무관까닭 !== undefined ? String(옵션.무관까닭).replace(/\s+/g, ' ').trim() : '';   // 커밋 글 한 줄이 갈라지지 않게 줄바꿈을 띄어쓰기로(검수 GA5)
    if ((옵션.무관실패 !== undefined) !== (옵션.무관까닭 !== undefined)) throw new 사용법오류('--무관실패와 --무관까닭은 함께 준다(깨진 시험 파일과 그 까닭)');
    if (옵션.무관실패 !== undefined && !무관목록.length) throw new 사용법오류('--무관실패 뒤에 저장소 기준 시험 파일을 적는다(여럿이면 쉼표로)');
    if (옵션.무관까닭 !== undefined && !무관까닭) throw new 사용법오류('--무관까닭 뒤에 까닭을 적는다(커밋 메시지에 남는다)');
    if (무관목록.length && 건너뜀) throw new 사용법오류('--무관실패와 --시험건너뜀을 함께 주지 않는다');
    const 짝건너뜀 = 옵션.짝검사건너뜀 ? String(옵션.짝검사건너뜀).trim() : '';
    if (옵션.짝검사건너뜀 !== undefined && !짝건너뜀) throw new 사용법오류('--짝검사건너뜀 뒤에 까닭을 적는다(커밋 메시지에 남는다)');
    const 계획표건너뜀 = 옵션.계획표건너뜀 ? String(옵션.계획표건너뜀).trim() : '';
    if (옵션.계획표건너뜀 !== undefined && !계획표건너뜀) throw new 사용법오류('--계획표건너뜀 뒤에 까닭을 적는다(커밋 메시지에 남는다)');
    const 메시지 = 트레일러앞에(트레일러앞에(트레일러앞에(메시지만들기({ ...옵션, 기준폴더: c.기준폴더 }), 짝건너뜀 ? `짝 검사 건너뜀: ${짝건너뜀}` : ''),
      건너뜀 ? `관련 시험 건너뜀: ${건너뜀}` : ''), 계획표건너뜀 ? `계획표 검사 건너뜀: ${계획표건너뜀}` : '');
    const 실행 = Boolean(옵션.실행);
    if (!이어 && 실행 && !메시지) throw new 사용법오류('커밋 메시지가 없다(-m "…" 또는 -F 파일)');
    // 편 검사이력 함께 담기(12-17) — 준 경로가 편 안이면 검사 도구가 덧붙인 그 편의 장부도 싣는다(편검사이력들). --모두는 이미 다 담는다.
    const 함께 = !모두 && !이어 ? 편검사이력들(c, 경로들) : { 담음: [], 못담음: [] };
    경로들.push(...함께.담음);
    const 함께보기 = 함께.담음.length || 함께.못담음.length ? { 편검사이력: 함께 } : {};
    const 일 = { 경로들, 조각, 모두, 폴더: Boolean(옵션.폴더), 줄끝그대로: Boolean(옵션.줄끝그대로), 메시지 };
    진행중작업(c);

    let 만든 = null;
    let 짝판 = null, 짝결과 = null, 짝잰머리 = null, 시험판 = null, 시험결과 = null, 시험주의 = null, CI판 = undefined, 낡은판 = undefined;
    // 첫 판 관련 시험의 CI 희소 판정 재료(관련시험.희소기록표) — push가 거절돼 다시 쌓으면 새 커밋 기준으로 다시 판정한다(12-07 GA1)
    let 희소기록 = null;
    // 첫 판 관련 시험이 윈도우 CI 몫으로 이 PC에서 돌지 않은 파일({ 뺀 }) — 재실행이 시험결과.일꾼을 갈아도 남게 따로 둔다.
    // push 바로 앞에서 실제로 올릴 커밋의 push가 그 파일을 모두 덮는지 다시 센다(12-17 검수, tools/lib/윈도우CI덮음.cjs 덮음확인)
    let 덮음기록 = null;
    // --무관실패로 덮은 판정이 커밋 글에 더할 줄 — 시험 판정 뒤에 정해지니 그때 커밋 글만 바꿔 다시 짓는다(다시 쌓아도 같은 줄)
    let 무관줄 = '';
    for (let 차례 = 1; 차례 <= 다시한도; 차례++) {
      const O = 받기(c);
      const B = 머리(c);
      const 요약 = {
        작업본: c.공용 ? '공용' : '워크트리', 가지: c.가지 ? c.가지.replace(/^refs\/heads\//, '') : '(분리된 HEAD)',
        원격: `${c.원격}/${c.원격가지}`, 바탕: B, 원격머리: O, ...(차례 > 1 ? { 다시한수: 차례 - 1 } : {}), ...함께보기,
      };
      if (c.공용) {
        const 꼬리 = 꼬리수(c, B, O);
        if (꼬리) return { 결과: '멈춤', 이유: `공용 작업본 ${요약.가지}에 origin에 없는 커밋(꼬리)이 ${꼬리}개 있다 — 아무것도 올리지 않았다. ${꼬리안내}`, ...요약 };
      }
      if (이어 || !만든 || 만든.B !== B) {
        let 지음 = 0;
        const 짓기 = () => { if (c.고리.C만들기직전) c.고리.C만들기직전(차례, 지음++); return C만들기(c, B, 일); };
        let m = 이어 ? 남은커밋(c, B, O) : 짓기();
        // 함께 담은 편 장부는 커밋에 실제로 든 판으로 다시 본다(검수 GA1) — 고른 뒤(fetch, 다시 짓는 동안) 남이 장부를 바꿨으면 그 장부만 빼고
        // 다시 짓는다. 준 경로는 그대로 올라가고, 뺀 장부는 못 담음으로 알린다. 다시 지은 커밋도 같은 확인을 거친다 — 그 사이 남은 장부가 또
        // 바뀌었을 수 있다(다시 검수 ledger-fold-1217-2 GA1). 한 번에 하나 이상 빼니 담은 장부 수만큼 돌면 끝난다.
        const 다시볼것 = () => (!이어 && m.결과 === '만듦' && 함께.담음.length ? 장부다시보기(c, m.바뀜, 함께.담음) : []);
        for (let 뺄 = 다시볼것(); 뺄.length; 뺄 = 다시볼것()) {
          for (const x of 뺄) {
            함께.못담음.push(x);
            함께.담음.splice(함께.담음.indexOf(x.경로), 1);
            경로들.splice(경로들.indexOf(x.경로), 1);
          }
          m = 짓기();
        }
        if (이어 && m.이미반영 && 실행 && B !== O) m.따라가기 = 안전이동(c, B, O);
        if (m.결과 !== '만듦') return { ...m, ...요약 };
        // 준 경로는 그대로이고 함께 담은 편 장부만 바뀌었으면 올리지 않는다 — 커밋 글이 장부와 맞지 않는다. 그 편의 다른 파일을 올릴 때 실린다.
        if (함께.담음.length && m.바뀜.every((e) => 함께.담음.includes(e.경로))) {
          return { 결과: '올릴 것 없음', 이유: '준 경로가 바탕과 같다 — 함께 담은 편 검사이력만 바뀌었다(그 편을 올릴 때 함께 올라간다. 장부만 올리려면 장부 경로를 직접 준다)', ...요약 };
        }
        만든 = { ...m, B };
      }
      let 계획 = 쌓기(git, c.저장, O, 만든.커밋들 || [만든.C], { 줄끝그대로: 일.줄끝그대로, 옛판아님: Boolean(옵션.옛판아님) });
      let 검사 = 계획.문제.length || 계획.머리 === O ? null : await 올릴판검사(git, c.저장, c.저장소, O, 계획, { 줄끝그대로: 일.줄끝그대로 });
      if (계획.그대로 && 검사 && 검사.문제.length && 검사.문제.every((x) => x.줄끝)) {
        계획 = 쌓기(git, c.저장, O, 만든.커밋들 || [만든.C], { 다시쌓기: true, 옛판아님: Boolean(옵션.옛판아님) });
        검사 = 계획.문제.length || 계획.머리 === O ? null : await 올릴판검사(git, c.저장, c.저장소, O, 계획);
      }
      const 경로보기 = 계획.경로.map((x) => ({ 경로: x.경로, 방법: x.방법, ...(x.자리 ? { 자리: x.자리 } : {}) }));
      Object.assign(요약, { 경로: 경로보기, ...(만든.조각보기.length ? { 조각보기: 만든.조각보기 } : {}), ...(만든.줄끝고침.length ? { 줄끝고침: 만든.줄끝고침 } : {}) });
      if (계획.문제.length) return { 결과: '멈춤', 이유: 'origin 위에 얹지 못한 경로가 있다 — 아무것도 올리지 않았다', 문제: 계획.문제, ...요약 };
      if (계획.머리 === O) {
        // 내용이 이미 origin에 있다. 실행이면 작업본만 origin으로 따라가게 한다.
        const r = { 결과: '올릴 것 없음', 이유: '준 경로의 바뀐 내용이 이미 origin에 다 있다', ...요약 };
        if (실행 && B !== O) r.따라가기 = 이어 ? 안전이동(c, B, O) : 따라가기한번(c, B, O, 만든.바뀜);
        return r;
      }
      if (검사.공개) 요약.공개 = 검사.공개;
      if (검사.문제.length) return { 결과: '멈춤', 이유: 검사멈춤이유(검사.문제), 문제: 검사.문제, 용량: 검사.용량, ...요약 };
      요약.머리 = 계획.머리;
      요약.수 = 줄수(git, O, 계획.머리);
      // origin 위에 다시 쌓으니 origin과 다른 것이 함께 담은 편 장부뿐이면 올리지 않는다(검수 GA3) — 준 경로의 변경은 이미 origin에 있어,
      // 이 커밋 글로 장부만 올라가게 된다. 그 편을 다시 올릴 때 실리고, 장부만 올리려면 장부 경로를 직접 준다.
      if (함께.담음.length && 요약.수.length && 요약.수.every((항) => 함께.담음.includes(항.경로))) {
        return { 결과: '올릴 것 없음', 이유: '준 경로의 바뀐 내용이 이미 origin에 있다 — 다시 쌓으니 함께 담은 편 검사이력만 남았다(장부만 올리려면 장부 경로를 직접 준다)', ...요약 };
      }
      for (const 항 of 요약.수) if (만든.변환경로.has(항.경로)) 항.변환됨 = true;
      요약.용량 = 검사.용량;
      const 크기 = 크기알림(git, O, 계획.머리, new Set(요약.수.map((x) => x.경로)));
      if (크기) 요약.크기알림 = 크기;
      // 낡은 곳(tools/낡은곳.js, 11-15): 새 결정 행이 옛 모습으로 남긴 줄 · 물러난 낱말 · 사라진 길은 알림만, 설계 문서 계획 표의 머리 줄은 막는다.
      // 올릴 판(계획.머리)의 글을 읽는다. 내 경로의 내용은 다시 쌓아도 같으니 한 번만 돈다. 도구 자체가 던지면 막지 않는다(짝 검사를 돌리다 던질 때와 같다).
      if (낡은판 === undefined) {
        try { 낡은판 = 낡은곳 ? 낡은곳.push검사({ git: (a) => git.글(a), O, 머리: 계획.머리 }) : null; }
        catch (e) { 낡은판 = { 알림: [`(낡은 곳을 보지 못했다: ${String(e.message).slice(0, 80)})`], 막음: [] }; }
      }
      if (낡은판 && 낡은판.알림.length) 요약.낡은곳 = 낡은판.알림;
      if (낡은판 && 낡은판.막음.length) {
        요약.계획표 = { 막음: 낡은판.막음, ...(계획표건너뜀 ? { 건너뜀: 계획표건너뜀 } : {}) };
        if (!계획표건너뜀) return { 결과: '멈춤', 이유: `설계 문서의 계획 표에 「이 표는 ○월 ○일의 계획이다」 머리 줄이 없다 — 아무것도 올리지 않았다. ${낡은곳.계획머리안내}. 이 push와 무관하면 --계획표건너뜀 "<까닭>"`, ...요약 };
      }
      if (!짝판) 짝판 = 짝검사고르기(c, 만든, 옵션);
      if (짝판 && (짝판.요약.수 || 짝판.요약.못고름)) 요약.짝검사 = { ...짝판.요약, ...(짝건너뜀 ? { 건너뜀: 짝건너뜀 } : {}), ...(짝결과 ? { 결과: 짝결과 } : {}) };
      // 올릴 커밋의 글을 재는 줄(올릴판)이 있으면 push가 거절돼 다시 쌓은 머리로 다시 잰다 — 남이 같은 문서에 더한 글까지 합쳐진 판이 올라간다.
      const 다시잼 = 짝결과 && 짝잰머리 !== 계획.머리 && 짝판.고름.some((x) => x.줄.올릴판);
      if (짝판 && 짝판.고름.length && !짝건너뜀 && (!짝결과 || 다시잼)) {
        // 작업본의 파일로 돈다 — origin이 움직여 다시 쌓아도 내 경로의 내용은 같으니 한 번만 돌린다(관련 시험과 같다).
        // 검사 도구 자체가 던지면 막지 않는다 — 모든 세션의 push가 그 고장에 묶이지 않게(CI가 같은 검사를 다시 돈다).
        try { 짝결과 = await 짝검사돌리기(c, 만든, 짝판, B, O, 조각, 계획.머리); } catch (e) { 짝결과 = { 결과: [], 막음: [], 초: 0, 오류: e.message }; }
        짝잰머리 = 계획.머리;
        요약.짝검사.결과 = 짝결과;
        if (짝결과.막음.length) {
          return { 결과: '멈춤', 이유: `짝 파일이 원천과 어긋난다(${짝결과.막음.join(' · ')}) — 아무것도 올리지 않았다. 아래 고치는 명령을 돌리고 결과물을 경로에 더해 다시 올린다. 이 push와 무관하면 --짝검사건너뜀 "<까닭>"`, ...요약 };
        }
      }
      // 비코드 생략 판정은 올릴 커밋 트리(머리)의 편 표식에 기대므로, push 거절 뒤 새 원격 위에 다시 쌓아 머리가 바뀌면 다시 판정한다(12-20 r3 GA2).
      if (!시험판 || (시험판.고름?.비코드생략 && 시험판.머리 !== 계획.머리)) {
        시험판 = await 관련시험고르기(c, 만든, 실행, { 앞: O, 머리: 계획.머리, 건너뜀, 덧글: 무관까닭, 시험강제 });
      }
      if (시험판) 요약.관련시험 = { ...시험판.요약, ...(건너뜀 ? { 건너뜀 } : {}), ...(무관목록.length ? { 무관실패: { 목록: 무관목록, 까닭: 무관까닭 } } : {}), ...(시험결과 ? { 결과: 시험결과 } : {}) };
      // 무엇을 확인해야 하는지 고르지 못했으면 push 전에 멈춘다(12-20). 예전에는 고른 것 0개로 보고 짝 검사와 시험을 하나도 돌지 않은 채 올렸다.
      // 다시 쌓는 차례마다 본다 — 시험을 다시 고르는 판이 그때 던져도 같다. --무관실패는 깨진 시험을 덮는 것이라 여기서는 쓰이지 않는다.
      const 못고름 = 못고른것(c, 만든, 계획.머리, 짝건너뜀 ? null : 짝판, 건너뜀 ? null : 시험판);
      if (못고름) 요약.실행멈춤 = 못고름;
      if (실행 && 못고름) return { 결과: '멈춤', 이유: `${못고름} — 아무것도 올리지 않았다. 아래 까닭을 고치고 같은 명령을 다시 돌린다`, ...요약 };
      if (CI판 === undefined) CI판 = CI경고(c);
      if (CI판) 요약.CI빨강 = CI판;
      // 작업본의 파일로 돈다 — origin이 움직여 다시 쌓아도 내 경로의 내용은 같으니 한 번만 돌린다(시험용으로 옵션.관련시험돌리기).
      // 일꾼 서버를 쓸 수 있으면 이번에 올릴 커밋(계획.머리 = O 위의 내 변경) 그대로 거기서 먼저 돈다(tools/일꾼시험.js · 관련시험.js 돌리기).
      // 따로 준 시험 실행기(운영 사본의 운영시험 · 시험의 가짜)에는 붙이지 않는다 — 운영 사본은 갱신 잠금 아래 짧게 돌아야 한다(GPT 11-26 GA7).
      // push가 거절돼 새 O 위에 다시 쌓아도 시험은 다시 돌지 않는다 — 일꾼을 쓴 판도 일꾼 이전처럼 첫 판의 결과로 올린다(일꾼 이전과 같다).
      // 11-27 첫 실제 push에서 「거절되면 멈춤」은 이 PC 몫이 자리를 기다리다 15분을 채우는 사이 origin이 움직여 push가 멈췄다 — 바쁜 때에는
      // 같은 명령을 다시 돌려도 또 멈춘다. 일꾼 결과의 머리는 일꾼이 시험한 커밋이다(다시 쌓은 커밋과 다를 수 있다).
      // 옵션.일꾼준비는 시험이 끼우는 가짜 준비다(tests/바로올리기_시간넘김.test.js).
      const 일꾼준비 = 옵션.일꾼준비 || (일꾼시험 && !옵션.관련시험돌리기 ? 일꾼시험.준비 : null);
      const 처음시험 = !시험결과;
      const 바뀐경로목록 = Array.isArray(만든?.바뀜) ? 만든.바뀜.map((e) => e.경로) : [];
      const 일꾼건너뜀 = (!옵션.일꾼준비 || 옵션.일꾼생략검사) && 일꾼생략대상(바뀐경로목록, { 시험수: 시험판?.고름?.시험?.length ?? 0 });
      let 일꾼 = null;
      if (실행 && 시험판 && !건너뜀 && 처음시험 && 시험판.고름.시험.length && 일꾼준비) {
        if (일꾼건너뜀) 일꾼 = { 생략: '문서·내부 도구 변경' };
        else { try { 일꾼 = await 일꾼준비({ root: c.저장소, 머리: 계획.머리, 바탕: O, 원격: c.원격 }); } catch (e) { 일꾼 = { 못씀: e.message }; } }
      }
      // 관련 시험 결과로 막을지 · 주의만 남길지 가른다 — 첫 판과 다시 쌓아 희소 판정을 새로 한 판이 같이 쓴다. 막으면 멈춤 결과를 돌려준다.
      const 시험판정 = () => {
        시험주의 = null;
        무관줄 = '';
        요약.관련시험.결과 = 시험결과;
        const 고른시험 = 시험판.고름.시험;
        // 일꾼 서버를 못 써 이 PC가 한도 안에 다 돌 수 없는 판은 시작하지 않았다(관련시험.js 미리멈춤판, 12-18). 돈 시험이 없으니
        // --무관실패로 덮지도, 시간 넘김 주의로 올리지도 않고 까닭과 할 일을 알리며 멈춘다.
        if (시험결과 && 시험결과.미리멈춤) return { 결과: '멈춤', 이유: 미리멈춤글(시험결과), ...요약 };
        // --무관실패: 통과했거나 적은 파일만 깨졌을 때 덮는다. 덮지 못한 판정은 아래의 지금 판정 그대로다.
        const 무관 = 무관목록.length ? 무관실패판정(시험결과, 무관목록, { 고른시험 }) : null;
        if (무관 && 무관.덮음) {
          요약.관련시험.무관 = { 깨짐: 무관.깨짐, 통과: 무관.통과, 안고름: 무관.안고름, 나머지통과: 무관.나머지통과 };
          무관줄 = 무관실패줄(무관, 무관까닭);
          return null;
        }
        // 면제없음: 서버에서 실제로 깨진 판을 이 PC가 끝까지 통과로 뒤집지 못했다 — 시간 넘김 주의도 남의 미커밋 면제도 쓰지 않는다(관련시험.js 돌리기)
        if (!시험결과.면제없음 && 관련시험.시간만넘김(시험결과)) {
          // 10-22 PC가 바쁠 때(CPU 100%) 관련 시험 넷이 15분을 넘겨 push가 막혔다 — 따로 돌리니 다 통과했다.
          // 바쁜 날 모든 세션의 push가 15분씩 묶였다 실패하지 않게, 깨진 것이 보이지 않았으면 올리고 CI(빨간불 알림)에 맡긴다.
          시험주의 = `관련 시험이 ${시험결과.이유}(${시험결과.초}초까지 깨진 시험 없음) — PC가 바쁜 탓으로 보고 막지 않았다. 같은 시험은 CI가 다시 돈다`;
        } else if (!시험결과.통과함) {
          const 조각경로들 = [...조각].filter(([, v]) => v !== '전부').map(([p]) => p);
          const 섞임 = c.공용 && !시험결과.면제없음 ? 남의미커밋섞임(c, 만든, 시험결과, 시험판.고름.시험, 조각경로들) : [];
          if (!섞임.length) {
            // 한도에 끊긴 TAP에는 요약 줄(# tests·# fail)이 없다 — 그때는 읽은 실패 수만 보인다.
            const 셈글 = 시험결과.시간넘김 ? `${시험결과.실패.length}개 깨짐 · 끝까지 못 봄` : `${시험결과.실패수 || '?'}/${시험결과.시험}`;
            if (무관 && 무관.목록밖) 요약.관련시험.무관 = { 목록밖: 무관.목록밖 };
            return { 결과: '멈춤', 이유: `관련 시험이 깨졌다(${셈글}${시험결과.이유 ? ` · ${시험결과.이유}` : ''}) — 아무것도 올리지 않았다. ${시험멈춤안내(시험결과, 고른시험, 무관)}`, ...요약, ...(시험주의 ? { 주의: 시험주의 } : {}) };
          }
          시험주의 = `관련 시험이 깨졌지만 그 시험이 공용 작업본의 남의 미커밋(${섞임.slice(0, 3).join(', ')}${섞임.length > 3 ? ' …' : ''})을 읽어 막지 않았다 — 내 경로가 원인인지 워크트리에서 다시 본다`;
        }
        return null;
      };
      const 기록꺼내기 = (결과, 받은) => 받은 || (관련시험 && 관련시험.희소기록표 && 결과 && 결과[관련시험.희소기록표]) || null;
      // 읽기 기록이 낡은 시험(재실행대상 — 올릴 커밋의 CI가 실제로 도는 오래됨)을 올릴 커밋(계획.머리) 그대로 다시 돌려 기록을 갈아 끼우고 다시 판정한다
      // (12-07 3차 GA1 · 설계 검토). 첫 판(작업본이 origin보다 뒤처져 만든.C ≠ 계획.머리)과 push가 거절돼 다시 쌓은 판이 같이 쓴다.
      // 1순위는 일꾼 서버, 못 쓰면(꺼 둠 · 건너뜀 · 되돌림) 2순위로 이 PC의 격리 사본(일꾼시험.격리희소시험 — 커밋 그대로 꺼낸 임시 클론)이다.
      // 운영 사본(격리재실행: false)은 갱신 잠금을 쥔 짧은 길이라 다시 돌지 않고 멈춘다 — 다음 회차에 다시 한다.
      // 격리 사본을 준비하다 환경 때문에 실패하면(npm ci · 디스크) 못봄으로 적고 막지 않는다(CI가 다시 본다). 돌려준 값: 멈춤 결과 또는 null.
      const 재실행처리 = async (재실행대상) => {
        if (!재실행대상.length || !관련시험 || typeof 관련시험.희소합치기 !== 'function') return null;
        if (옵션.격리재실행 === false) {
          return { 결과: '멈춤', 이유: `다시 쌓은 커밋에서 시험·의존 파일이 바뀌어 운영 사본 잠금 안에서 재실행할 수 없다 — 다음 회차에 다시 한다(시험 ${재실행대상.length}개: ${재실행대상.slice(0, 3).join(', ')}${재실행대상.length > 3 ? ' …' : ''})`, ...요약 };
        }
        const 기존일꾼 = 시험결과 && 시험결과.일꾼;
        const 새파일 = 만든.바뀜.filter((e) => !e.옛 && e.새).map((e) => e.경로);
        let 새일꾼결과 = null, 격리판 = null, 못봄글 = null, 일꾼원본통과 = true;
        let 남은대상 = [...재실행대상];
        const 병합하기 = (재결과, 재기록, 대상) => {
          if (!재결과 || !희소기록) return;
          // 셈과 다시 돌지 않은 시험의 실패를 보존해 합친다(12-07 설계 검토 P2-④)
          const 재원본 = (재기록 && 재기록.원본) || 재결과;
          const 합친원본 = 원본합치기(희소기록.원본 || 시험결과, 재원본, 대상, 희소기록.파일셈);
          const 바탕 = 재기록 ? 관련시험.희소합치기(희소기록, 재기록, 대상) : 희소기록;
          let 받은 = null;
          시험결과 = 관련시험.희소다시판정({ ...바탕, 원본: 합친원본 }, { root: c.저장소, 커밋: 계획.머리, 희소기록받기: (v) => { 받은 = v; } });
          희소기록 = 기록꺼내기(시험결과, 받은) || 희소기록;
        };
        if (일꾼준비 && !일꾼건너뜀 && typeof 옵션.격리재실행 !== 'function') {
          let 새일꾼 = null;
          try { 새일꾼 = await 일꾼준비({ root: c.저장소, 머리: 계획.머리, 바탕: O, 원격: c.원격 }); } catch (e) { 새일꾼 = { 못씀: e.message }; }
          if (새일꾼 && typeof 새일꾼.실행 === 'function') {
            let 받은 = null;
            const r = (옵션.관련시험돌리기 || 관련시험.돌리기)({ root: c.저장소, 시험: 재실행대상, 워크트리: !c.공용, 새파일, 머리: 계획.머리, 측정바탕: 만든.C,
              희소기록받기: (v) => { 받은 = v; }, 일꾼: 새일꾼 });
            // 일꾼이 시험을 돌지 못하고 이 PC 작업본으로 되돌았으면(못 씀) 올릴 커밋을 잰 것이 아니다 — 격리 사본으로 넘어간다
            if (!(r && r.일꾼 && r.일꾼.결과 === '못 씀')) {
              const 재기록 = 기록꺼내기(r, 받은);
              const 재원본 = (재기록 && 재기록.원본) || r;
              일꾼원본통과 = Boolean(재원본 && 재원본.통과함);
              병합하기(r, 재기록, 재실행대상);
              if (r && r.일꾼) 새일꾼결과 = { ...r.일꾼, 머리: 계획.머리, 다시돈시험: 재실행대상 };
              // 서버가 통과했더라도 이PC전용 · 건너뛴 시험은 서버에서 확정되지 않는다 — 그 남은 시험만 격리 사본에서 커밋 그대로 확인한다
              const 확정 = (재기록 && (재기록.확정커밋 || 재기록.서버커밋)) || {};
              남은대상 = 재실행대상.filter((t) => 확정[t] !== 계획.머리);
            }
          }
        }
        if (남은대상.length && 일꾼원본통과) {
          const 격리 = typeof 옵션.격리재실행 === 'function' ? 옵션.격리재실행
            : 일꾼시험 && typeof 일꾼시험.격리희소시험 === 'function'
              ? (입력) => { if (!격리사본) 격리사본 = 일꾼시험.격리사본만들기(입력.root); return 일꾼시험.격리희소시험({ ...입력, 사본: 격리사본 }); }
              : null;
          if (!격리) 못봄글 = `CI 희소 읽기 못 봄(막지 않음): 격리 사본 도구가 없어 올릴 커밋에서 시험 ${남은대상.length}개를 다시 돌리지 못했다`;
          else {
            try {
              const 받음 = await 격리({ root: c.저장소, 커밋: 계획.머리, 시험: 남은대상, 새파일 });
              const 재결과 = (받음 && 받음.결과) || null;
              const 재기록 = (받음 && 받음.희소기록) || 기록꺼내기(재결과, null);
              if (재결과) 격리판 = { 결과: 재결과.통과함 ? '통과' : 관련시험.시간만넘김(재결과) ? '시간 넘김' : '깨짐', 초: 재결과.초, 머리: 계획.머리, 다시돈시험: 남은대상 };
              병합하기(재결과, 재기록, 남은대상);
            } catch (e) {
              못봄글 = `CI 희소 읽기 못 봄(막지 않음): 올릴 커밋의 격리 사본에서 시험 ${남은대상.length}개를 다시 돌리지 못했다(${String(e && e.message).slice(0, 300)}) — CI가 다시 본다`;
            }
          }
        }
        if (새일꾼결과) 시험결과 = { ...시험결과, 일꾼: 새일꾼결과 };
        else if (기존일꾼) 시험결과 = { ...시험결과, 일꾼: 기존일꾼 };
        if (격리판) 시험결과 = { ...시험결과, 격리재실행: 격리판 };
        if (못봄글) 시험결과 = { ...시험결과, 이유: [시험결과.이유, 못봄글].filter(Boolean).join(' · ') };
        return null;
      };
      if (실행 && 시험판 && !건너뜀 && 처음시험 && 시험판.고름.시험.length) {
        const 새파일 = 만든.바뀜.filter((e) => !e.옛 && e.새).map((e) => e.경로);
        // 희소기록받기: 시험 실행기를 감싼 쪽(운영사본.운영시험)이 결과를 펼쳐 기호 칸을 잃어도 재료를 받는다(12-07 GA4)
        // 측정바탕: 이 PC 작업본은 만든.C(B 위의 내 변경)를 잰다 — 올릴 커밋(O 위)과 다르면 그 사이 바뀐 파일에 걸린 시험을 오래됨으로 가른다(설계 검토 P1-①)
        let 받은희소기록 = null;
        시험결과 = (옵션.관련시험돌리기 || 관련시험.돌리기)({ root: c.저장소, 시험: 시험판.고름.시험, 워크트리: !c.공용, 새파일, 머리: 계획.머리, 측정바탕: 만든.C,
          희소기록받기: (v) => { 받은희소기록 = v; },
          // 올릴바탕 · 올릴가지 · 올릴원격: 이번 push에 GitHub 윈도우 CI가 뜨는지 가른다 — 뜨면 그 CI가 파일째 도는 시험을 이 PC 몫에서 뺀다(12-17, tools/lib/윈도우CI덮음.cjs)
          ...(일꾼 && 일꾼.실행 ? { 일꾼, 가까운: 시험판.고름.가까운, 바뀐: 만든.바뀜.map((e) => e.경로), 올릴바탕: O, 올릴가지: c.원격가지, 올릴원격: c.원격 } : {}),
          // 일꾼을 다시 해 볼 만한 까닭으로 못 썼으면(서버를 못 켬 · 멎음 · 꾸러미 올리기 실패) 넘긴다 — 이 PC가 한도 안에 다 돌 수 없는 판이면
          // 관련시험.js가 시작하지 않고 멈춘다(12-18 미리멈춤판). 늘못씀(꺼 둠 · 열쇠 없음 · 다른 저장소 · 너무 큰 꾸러미)은 전처럼 이 PC에서 다 돈다.
          ...(일꾼 && 일꾼.못씀 && !일꾼.늘못씀 ? { 일꾼못씀: String(일꾼.못씀) } : {}) });
        const 뺀창 = 시험결과 && 시험결과.일꾼 ? 시험결과.일꾼.윈도우CI : undefined;
        // 뺀 목록(뺀)과 수(파일)를 받은 그대로 적는다 — 수가 정수가 아니거나 목록이 배열이 아닌 기록을 「뺀 것 없음」으로 고쳐 담으면 push 직전
        // 확인을 건너뛴다. 건너뛰는 것은 뺀이 없거나 빈 배열이고 수가 없거나 0인 판뿐이고, 그 밖은 덮음확인이 가르고 멈춘다(12-17 검수 · 설계 검토)
        const 기록 = 뺀창 !== null && typeof 뺀창 === 'object' && !Array.isArray(뺀창) ? { 뺀: 뺀창.뺀, 수: 뺀창.파일 } : 뺀창;
        덮음기록 = require('./윈도우CI덮음.cjs').뺀없음(기록) ? null : 기록;
        희소기록 = 받은희소기록 || (관련시험.희소기록표 && 시험결과 && 시험결과[관련시험.희소기록표]) || null;
        if (일꾼 && 일꾼.생략 && !시험결과.일꾼) 시험결과 = { ...시험결과, 일꾼: { 결과: '생략', 까닭: 일꾼.생략 } };
        if (일꾼 && 일꾼.못씀 && !시험결과.일꾼) 시험결과 = { ...시험결과, 일꾼: { 결과: '못 씀', 까닭: 일꾼.못씀 } };
        if (시험결과.일꾼 && 시험결과.일꾼.결과 !== '못 씀' && 시험결과.일꾼.결과 !== '생략') 시험결과 = { ...시험결과, 일꾼: { ...시험결과.일꾼, 머리: 계획.머리 } };
        const 첫재실행 = 희소기록 && Array.isArray(희소기록.재실행대상) ? 희소기록.재실행대상 : [];
        if (첫재실행.length) {
          const 멈춤 = await 재실행처리(첫재실행);
          if (멈춤) return 멈춤;
        }
        const 멈춤판 = 시험판정();
        if (멈춤판) return 멈춤판;
      } else if (실행 && 시험판 && !건너뜀 && !처음시험 && 희소기록 && 희소기록.커밋 !== 계획.머리 && typeof 관련시험.희소다시판정 === 'function') {
        // 다시 쌓은 커밋은 워크플로 · 등록부가 바뀌었을 수 있다 — 첫 판의 읽기 기록을 새 커밋의 희소 규칙에 다시 댄다(12-07 GA1)
        const 기존일꾼 = 시험결과.일꾼;
        let 받은 = null;
        시험결과 = 관련시험.희소다시판정(희소기록, { root: c.저장소, 커밋: 계획.머리, 희소기록받기: (v) => { 받은 = v; } });
        희소기록 = 기록꺼내기(시험결과, 받은) || { ...희소기록, 커밋: 계획.머리 };
        if (기존일꾼) 시험결과 = { ...시험결과, 일꾼: 기존일꾼 };
        // 다시 쌓는 사이 시험 · 의존 파일이 바뀐 시험(오래됨 가운데 이 커밋의 CI가 도는 것)은 낡은 기록을 쓰지 않고 다시 돈다(12-07 GA2 · 3차 GA1).
        // 공용 작업본에서 앞 커밋의 확정 기록이 새 커밋 규칙에 걸렸는데 아직 새 커밋 확정이 없으면(면제없음 없음), 새 커밋에서 다시 확인해
        // 남의 미커밋 면제로 빠져나가지 않게 한다(12-07 GA2)
        const 확정표 = 희소기록.확정커밋 || 희소기록.서버커밋 || {};
        const 재확인 = c.공용 && !시험결과.면제없음 && Array.isArray(시험결과.희소?.걸림)
          ? 시험결과.희소.걸림.filter((x) => !x.커밋없음 && 확정표[x.시험] && 확정표[x.시험] !== 계획.머리).map((x) => x.시험)
          : [];
        const 재실행대상 = [...new Set([...(Array.isArray(희소기록.재실행대상) ? 희소기록.재실행대상 : []), ...재확인])];
        if (재실행대상.length) {
          const 멈춤 = await 재실행처리(재실행대상);
          if (멈춤) return 멈춤;
        }
        const 멈춤판 = 시험판정();
        if (멈춤판) return 멈춤판;
      }
      // --무관실패로 덮은 판정이면 커밋 글에 「관련 시험 무관 실패:」 줄을 넣는다. 나무 · 부모는 그대로 두고 글만 바꿔 다시 짓고,
      // 바뀐 커밋 글을 공개 검사에 다시 댄다. 다시 쌓는 판은 일.메시지로 C를 지으니 같은 줄이 따라간다.
      if (실행) {
        const 바랄글 = 트레일러앞에(메시지, 무관줄);
        if (!이어 && 바랄글 !== 일.메시지) {
          일.메시지 = 바랄글;
          만든 = { ...만든, C: 글바꾼커밋(git, 만든.C, 바랄글) };
          계획 = { ...계획, 머리: 글바꾼커밋(git, 계획.머리, 바랄글) };
          요약.머리 = 계획.머리;
          const 다시검사 = await 올릴판검사(git, c.저장, c.저장소, O, 계획, { 줄끝그대로: 일.줄끝그대로 });
          if (다시검사.공개) 요약.공개 = 다시검사.공개;
          if (다시검사.문제.length) return { 결과: '멈춤', 이유: 검사멈춤이유(다시검사.문제), 문제: 다시검사.문제, 용량: 다시검사.용량, ...요약 };
        }
      }
      // 요약은 차례마다 새로 만든다 — push가 거절돼 다시 쌓아도 시험 주의가 빠지지 않게 여기서 붙인다.
      if (시험주의) 요약.주의 = 시험주의;
      if (!실행) {
        const 미리 = 따라가기계획(c, B, 계획.머리, { 바탕들: 올린바탕들(c, B, 계획.머리, 만든.바뀜) });
        return { 결과: '미리 보기', ...요약, 따라가기: 계획요약(미리) };
      }
      // 첫 판 관련 시험이 윈도우 CI 몫으로 이 PC에서 돌지 않은 파일이 있으면, 실제로 올릴 커밋(다시 쌓았거나 글을 바꿨을 수 있다)과 이번 바탕의
      // push에서도 그 CI가 그 파일을 모두 도는지 저장소 상태를 새로 물어 다시 센다. 하나라도 빠지면 아무도 안 본 시험이 생기니 올리지 않는다(12-17 검수)
      if (덮음기록 !== null) {
        const 확인 = (옵션.윈도우CI확인 || require('./윈도우CI덮음.cjs').덮음확인)({ root: c.저장소, 기록: 덮음기록, 앞: O, 머리: 계획.머리, 가지: c.원격가지, 원격: c.원격 });
        if (!확인 || !확인.맞음) {
          // 기록이 이상하면 빠진 목록이 비거나 수를 못 믿는다 — 아는 만큼만 적는다
          const 빠짐 = 확인 && Array.isArray(확인.빠짐) && 확인.빠짐.length ? 확인.빠짐
            : (덮음기록 && Array.isArray(덮음기록.뺀) ? 덮음기록.뺀.filter((p) => typeof p === 'string') : []);
          const 몇 = 빠짐.length ? `${빠짐.length}개: ${빠짐.slice(0, 3).join(', ')}${빠짐.length > 3 ? ' …' : ''}`
            : 덮음기록 && Number.isInteger(덮음기록.수) && 덮음기록.수 > 0 ? `${덮음기록.수}개` : '몇 개인지 모름';
          return { 결과: '멈춤', 이유: `윈도우 CI 몫으로 이 PC에서 돌지 않은 시험(${몇})을 이번 push의 윈도우 CI가 모두 돈다고 확인하지 `
            + `못했다(${(확인 && 확인.까닭) || '확인 실패'}) — 아무것도 올리지 않았다. 다시 올리면 그때의 윈도우 CI로 다시 가르고, 못 덮으면 이 PC가 돈다`, ...요약 };
        }
      }
      // GitHub에 미룬 시험(12-19)도 실제로 올릴 커밋과 새로 물은 저장소 상태로 다시 본다 — 시험을 고른 뒤 커밋 글이 바뀌었거나(--무관까닭의 [skip ci]
      // 따위) 워크플로가 꺼졌으면 아무도 안 본 시험이 생기니 올리지 않는다
      if (시험판 && 시험판.미룸) {
        const 까닭 = await 좁히기도구.미룸확인({ root: c.저장소, 미룬: 시험판.미룸.시험, 목록: 시험판.미룸.목록, 바뀐: 만든.바뀜.map((e) => e.경로), 앞: O, 머리: 계획.머리, 가지: c.원격가지, 원격: c.원격 });
        if (까닭) {
          return { 결과: '멈춤', 이유: `GitHub에 미룬 시험 ${시험판.미룸.수}개를 이번 push 뒤에 GitHub가 돈다고 확인하지 못했다(${까닭}) — 아무것도 올리지 않았다. `
            + '다시 올리면 그때의 상태로 다시 가르고, 못 맡기면 올리기 전에 모두 돈다', ...요약 };
        }
      }
      if (이어 && (머리(c) !== B || git.글(['symbolic-ref','HEAD']) !== c.가지)) return { 결과: '멈춤', 이유: '작업 중 가지나 커밋이 바뀌었다' };
      if (c.고리.push직전) c.고리.push직전(차례);
      const p = git.돌리기(['push', '--porcelain', c.원격, `${계획.머리}:refs/heads/${c.원격가지}`], { 허용: null });
      const 출력 = `${p.stdout}\n${p.stderr}`;
      if (p.status !== 0) {
        if (다시할거절(출력) && 차례 < 다시한도) continue;
        return { 결과: '멈춤', 이유: `push가 거절됐다 — ${거절글(출력)}`, ...요약 };
      }
      // 여기부터는 push가 끝난 뒤다. 따라가기가 막혀도 결과는 「올림」이다.
      const r = { 결과: '올림', ...요약 };
      // 올라간 push의 낡은 곳 알림 줄만 남긴다 — 나중에 그 줄이 고쳐졌는지 재서 알림이 소음인지 본다(낡은곳.js 재기). 못 적어도 막지 않는다.
      // push 앞에 적으면 거절된 후보의 줄이 원격에 없어 「고쳐짐」으로 세어진다(GPT 다시 검수 r3 GA1).
      if (낡은판 && 낡은판.항목 && 낡은판.항목.length && 낡은곳 && 낡은곳.알림남기기) 낡은곳.알림남기기(낡은판.항목, { 머리: 계획.머리 });
      try {
        r.원격확인 = git.글(['ls-remote', c.원격, `refs/heads/${c.원격가지}`]).split(/\s/)[0] === 계획.머리;
      } catch (e) { r.주의 = [r.주의, `push는 됐지만 ls-remote로 다시 확인하지 못했다 — ${e.message}`].filter(Boolean).join(' / '); }
      git.돌리기(['update-ref', `refs/remotes/${c.원격}/${c.원격가지}`, 계획.머리], { 허용: null });
      if (이어 && !r.원격확인) {
        const 최신 = 받기(c);
        if (!조상인가(git, 계획.머리, 최신)) return { ...r, 결과: '멈춤', 이유: 'push 뒤 원격 확인 실패' };
        r.원격확인 = true;
      }
      r.따라가기 = 이어 ? 안전이동(c, B, 계획.머리) : 따라가기한번(c, B, 계획.머리, 만든.바뀜);
      if (!c.공용 && !옵션.공용안따라감) {
        try { const s = 공용따라가기(c, 계획.머리); if (s) r.공용따라가기 = s; } catch (e) { r.공용따라가기 = { 결과: '건너뜀', 이유: e.이유 || e.message }; }
      }
      return r;
    }
    return { 결과: '멈춤', 이유: `origin이 계속 움직여 ${다시한도}번 모두 올리지 못했다(아무것도 바뀌지 않음)` };
  } catch (e) {
    if (e instanceof 멈춤) return { 결과: '멈춤', 이유: e.이유, ...e.덧 };
    throw e;
  } finally {
    if (격리사본) 격리사본.닫기();
  }
}

/** 올린 뒤(또는 올릴 것이 이미 origin에 있을 때) 이 작업본을 T로 옮긴다. 바뀜: 방금 올린 커밋의 [{경로, 옛, 새}] */
function 따라가기한번(c, B, T, 바뀜) {
  // 공용 작업본에서 올린 뒤라면 방금 올린 경로의 바탕(올린바탕들)을 넘겨야 하니 조금 기다린다.
  const 잠금 = c.공용 ? 따라가기잠금(c, 120000) : null;
  if (c.공용 && !잠금) return { 결과: '건너뜀', 이유: '다른 세션이 공용 작업본을 따라가는 중이다 — push는 됐고 다음 따라가기가 받는다' };
  let 곳 = { B, T };
  try {
    if (c.공용) 곳 = 옮겨진자리(c, T);
    if (곳.꼬리) return { 결과: '건너뜀', 이유: 곳.꼬리 };
    const 계획 = 따라가기계획(c, 곳.B, 곳.T, { 바탕들: 올린바탕들(c, 곳.B, T, 바뀜) });
    if (계획.결과 !== '계획') return 계획요약(계획);
    const r = 따라가기실행(c, 계획);
    따라가기기록(c, 곳.B, 곳.T, r);
    return r;
  } catch (e) {
    const r = { 결과: '실패', 이유: e.이유 || e.message };
    따라가기기록(c, 곳.B, 곳.T, r);
    return r;
  } finally {
    if (잠금) 잠금.풀기();
  }
}

function 계획요약(계획) {
  if (계획.결과 !== '계획') return { 결과: 계획.결과, ...(계획.이유 ? { 이유: 계획.이유 } : {}), ...(계획.걸림 ? { 걸림: 계획.걸림 } : {}) };
  return {
    결과: '계획', B: 계획.B, T: 계획.T, 경로: 계획.경로.length, 새판: 계획.새판.length, 고침: 계획.고침.map((x) => ({ 경로: x.경로, 방법: x.방법 })),
    ...(계획.비킬 && 계획.비킬.some((v) => v.바이트) ? { 지킬파일: 계획.비킬.filter((v) => v.바이트).map((v) => v.경로) } : {}),
    ...(계획.남김 && 계획.남김.length ? { 남김: 계획.남김.map((x) => ({ 경로: x.경로, 이유: x.이유 })) } : {}),
  };
}

function 줄수(git, 앞, 뒤) {
  const 수 = [];
  for (const 줄 of git(['diff', '--numstat', '--no-renames', '-z', 앞, 뒤]).toString('utf8').split('\0')) {
    const m = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(줄);
    if (m) 수.push({ 경로: m[3], 더함: m[1] === '-' ? null : Number(m[1]), 뺌: m[2] === '-' ? null : Number(m[2]) });
  }
  return 수;
}

/**
 * 옵션: 저장소 · 실행 → push 없이 이 작업본을 origin 최신으로 옮긴다.
 * 기록합치기(경로, {바탕, 내, 원격}, {형제}) — 줄 단위로 못 합친 파일을 부른 쪽 규칙으로 합친다(운영 사본 갱신만 준다). 결과의 고침[]에 방법 「기록 합침 — …」으로,
 * 기록합침[]에 {경로, sha(합친 판 blob)}로 남는다. 합친경로먼저([{경로, sha, 전sha}], {B, T}) — 작업본을 옮기기 전에 부른다(비공용 실행만). sha = 합친 판, 전sha = 원래 작업본 판의 blob.
 */
async function 따라가기(옵션 = {}) {
  try {
    const c = 맥락(옵션);
    c.저장 = new Map();
    c.기록합치기 = typeof 옵션.기록합치기 === 'function' ? 옵션.기록합치기 : null;
    c.합친경로먼저 = typeof 옵션.합친경로먼저 === 'function' ? 옵션.합친경로먼저 : null;
    진행중작업(c);
    const O = 받기(c);
    const B = 머리(c);
    if (c.공용 && !조상인가(c.git, B, O)) {
      return { 결과: '멈춤', 이유: `공용 작업본에 origin에 없는 커밋(꼬리)이 ${꼬리수(c, B, O)}개 있다 — 따라가지 않았다. ${꼬리안내}`, B, T: O };
    }
    if (!옵션.실행) {
      const 미리 = 따라가기계획(c, B, O);
      return 미리.결과 === '계획' ? { ...계획요약(미리), 결과: '미리 보기' } : 계획요약(미리);
    }
    const 잠금 = c.공용 ? 따라가기잠금(c, 120000) : null;
    if (c.공용 && !잠금) return { 결과: '멈춤', 이유: '다른 세션이 공용 작업본을 따라가는 중이다 — 끝난 뒤 다시 본다', B, T: O };
    try {
      const 곳 = c.공용 ? 옮겨진자리(c, O) : { B, T: O };
      if (곳.꼬리) return { 결과: '멈춤', 이유: 곳.꼬리, B: 곳.B, T: O };
      const 계획 = 따라가기계획(c, 곳.B, 곳.T);
      if (계획.결과 !== '계획') return 계획요약(계획);
      const r = 따라가기실행(c, 계획);
      따라가기기록(c, 곳.B, 곳.T, r);
      return r;
    } finally {
      if (잠금) 잠금.풀기();
    }
  } catch (e) {
    if (e instanceof 멈춤) return { 결과: '멈춤', 이유: e.이유, ...e.덧 };
    throw e;
  }
}

/** 옵션: 저장소 · 실행 · 되살림 → 워크트리에서 큰 미디어 폴더를 sparse-checkout으로 뺀다. */
/**
 * D: Claude 세션 사본 자리인가. 앱 · 예약 회차가 쓰는 `…/SYNK-worktrees/SYNK-appsscript/<이름>`만 전체로 둔다(결정 11-04 · 12-01).
 * GPT(Codex)의 `…/SYNK-worktrees/codex/<이름>[/<저장소>]`는 12-01 유호님 「1+2단계」 확정으로 `가볍게`
 * (docs/캐릭터 · docs/홍보물 · docs/라디오 폴더와 docs/마케팅 미디어 확장자 제외, 필요 시 `--되살림`으로 복원)를 허용한다.
 * 바깥 사본 `Documents/SYNK-worktrees/<이름>`은 아니다.
 */
function D세션사본인가(폴더) {
  const p = String(폴더);
  return /[\\/]SYNK-worktrees[\\/]SYNK-appsscript[\\/][^\\/]+[\\/]?$/i.test(p);
}

async function 가볍게(옵션 = {}) {
  try {
    const c = 맥락(옵션);
    if (c.공용) throw new 멈춤('공용 작업본은 가볍게 하지 않는다 — 예약 작업이 그 파일을 읽는다. 워크트리에서만 쓴다');
    const { git } = c;
    const 켜짐 = git.돌리기(['config', '--bool', '--get', 'core.sparseCheckout'], { 허용: null });
    const 지금켜짐 = String(켜짐.stdout).trim() === 'true';
    if (옵션.되살림) {
      if (!지금켜짐) return { 결과: '되살림', 이유: '이미 전체 작업본이다' };
      // 폴더를 주면 그 폴더만 다시 꺼낸다. 무늬는 stdin으로 넘긴다 — Git Bash는 「/docs/…」 인자를 프로그램 폴더 경로로 바꾼다.
      const 폴더들 = (옵션.폴더들 || []).map((p) => 경로맞추기(c.저장소, p, c.기준폴더).replace(/\/+$/, ''));
      const 할일 = 폴더들.length ? `git sparse-checkout add — ${폴더들.join(' · ')}만 다시 꺼낸다` : 'git sparse-checkout disable — 뺀 폴더를 모두 다시 꺼낸다';
      if (!옵션.실행) return { 결과: '미리 보기', 할일 };
      // `/<폴더>/`만으로는 파일 무늬 제외(`!/docs/마케팅/**/*.wav`)를 못 이긴다 — 폴더 무늬는 파일에 대지 않아서다(Fable 설계 검토 P1-1).
      // `/<폴더>/**`를 함께 더해 안쪽 파일마다 뒤 무늬가 이기게 한다. 파일 하나를 줘도 `/<파일>`이 맞는다.
      const r = 폴더들.length
        ? git.돌리기(['sparse-checkout', 'add', '--stdin'], { input: `${폴더들.flatMap((p) => [`/${p}`, `/${p}/**`]).join('\n')}\n`, 허용: null })
        : git.돌리기(['sparse-checkout', 'disable'], { 허용: null });
      if (r.status !== 0) throw new 멈춤(`되살리지 못했다 — ${String(r.stderr).trim()}`);
      return { 결과: '되살림', 할일 };
    }
    // 11-09: 옛 안내(「다른 자리의 워크트리는 시작할 때 가볍게」)를 읽은 세션도 D: 사본을 비우지 않게 도구가 막는다 — 자리가 넉넉하고 제작 품질 때문에 전체로 둔다(결정 11-04).
    if (D세션사본인가(c.저장소)) return { 결과: '멈춤', 이유: 'D: 세션 사본은 빼지 않는다 — 자리가 넉넉하고 제작 품질 때문에 전체로 둔다(AGENTS · 결정 11-04)' };
    const 뺄곳 = [...가볍게뺄, 가볍게미디어.폴더];
    const 고침 = git(['--no-optional-locks', 'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all', '--', ...뺄곳]).toString('utf8')
      .split('\0').filter(Boolean).filter((줄) => 가볍게가린자리(줄.slice(3)));
    if (고침.length) return { 결과: '멈춤', 이유: `뺄 자리에 아직 커밋하지 않은 파일이 ${고침.length}개 있다 — 먼저 올리거나 옮긴다`, 걸림: 고침.slice(0, 10) };
    let 바이트 = 0, 수 = 0;
    for (const 줄 of git(['-c', 'core.quotepath=off', 'ls-tree', '-r', '-l', '-z', 'HEAD', '--', ...뺄곳]).toString('utf8').split('\0')) {
      const m = /^\d+ blob [0-9a-f]+\s+(\d+)\t(.*)$/s.exec(줄);
      if (m && 가볍게가린자리(m[2])) { 바이트 += Number(m[1]); 수++; }
    }
    // sparse 무늬도 위 /i 파일 판정과 맞춘다. core.ignorecase=false인 Linux에서 .PNG·.PnG도 포함한다.
    const 무늬 = ['/*', ...가볍게뺄.map((p) => `!/${p}/`), ...가볍게미디어.확장자.map((e) => `!/${가볍게미디어.폴더}/**/*.${e.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`)}`)];
    const 요약 = { 뺄폴더: 가볍게뺄, 뺄미디어: 가볍게미디어, 파일: 수, 바이트, 무늬 };
    if (!옵션.실행) return { 결과: '미리 보기', ...요약 };
    const r = git.돌리기(['sparse-checkout', 'set', '--no-cone', '--stdin'], { input: `${무늬.join('\n')}\n`, 허용: null });
    if (r.status !== 0) throw new 멈춤(`가볍게 하지 못했다 — ${String(r.stderr).trim()}`);
    const 범위 = git.글(['config', '--show-scope', '--get', 'core.sparseCheckout']);
    return { 결과: '가볍게 함', ...요약, 설정: 범위 };
  } catch (e) {
    if (e instanceof 멈춤) return { 결과: '멈춤', 이유: e.이유, ...e.덧 };
    throw e;
  }
}

const 일꾼생략허용경로 = /^(?:docs|tools|tests|\.claude)\//;
const 일꾼생략제외경로 = [
  /^docs\/마케팅\/온라인마케팅지도\/engagement\/company\//,
  /^docs\/_ops\/돈장부\.json$/,
  /^tools\/(?:검수\.mjs|공개\.js|deploy-security-check\.js|배포판점검\.js|바로올리기\.js|내커밋올리기\.js|운영사본\.js|관련시험\.js|ci넓은시험\.js|ci빨간불\.js|ci읽기대조\.cjs)$/,
  /^tools\/lib\/(?:검수[^/]*\.mjs|핵심경로\.cjs|GPT검수모델\.js|제미나이구독호출\.js|git-publish-core\.cjs|git-commit-core\.cjs|관련시험몰이\.cjs)$/,
  /^tools\/(?:company-messenger|company-release|conditional-qa|검수지시문)\//,
  /^tests\/.*(?:conditional-qa|바로올리기|내커밋|배포판|git-publish|company-release|company-messenger|검수|공개|운영사본|관련시험|ci넓은시험|ci빨간불|ci읽기대조|deploy|clasp)/i,
  /^\.claude\/hooks\//,
  /(?:auth|secret|backup|migration|supabase|security|clasp)/i,
  /(?:인증|비밀|백업|보안|결제|돈)/,
];
// 이보다 큰 push는 이 PC를 오래 잡으므로 내부 도구만 바뀌었어도 일꾼 서버에서 먼저 돈다(12-04).
const 일꾼생략최대경로 = 10;
const 일꾼생략최대시험 = 3;
/** 변경 경로가 모두 문서 · 내부 도구(제품 코드 · 회사 서버 · 배포/검수/push 관문 · 보안/인증/백업 제외)이면 GCP 일꾼 VM 부팅을 생략한다(12-01 워크플로우 다이어트). */
function 일꾼생략대상(경로들, 옵션 = {}) {
  if (!Array.isArray(경로들) || 경로들.length > 일꾼생략최대경로) return false;
  if (옵션 && Number.isFinite(옵션.시험수) && 옵션.시험수 > 일꾼생략최대시험) return false;
  return 경로들.length > 0 && 경로들.every((p) => {
    if (typeof p !== 'string' || !p) return false;
    const norm = p.replace(/\\/g, '/');
    return 일꾼생략허용경로.test(norm) && !일꾼생략제외경로.some((re) => re.test(norm));
  });
}

// ── 명령줄 ──────────────────────────────────────────────────────────────────


module.exports = { 못고른요약, 무관목록읽기, 무관실패판정, 무관실패줄, 시험멈춤안내, 패치분류, 따라가기잠금, 생성물바탕맞추기, 올리기, 올릴판읽기, 원본합치기, 따라가기, 가볍게, D세션사본인가, 가볍게뺄, 가볍게미디어, 가볍게가린자리, 좋은결과, 따라가기계획, 따라가기실행, 공용따라가기, 상태읽기, 맥락, origin판들, 가까운바탕, 받은것만바탕, 꺼낸바이트, 꺼낸바이트미리, 다시할거절, 거절글, 일꾼생략대상, 비코드푸시판정: 비코드도구 ? 비코드도구.비코드푸시판정 : null };
