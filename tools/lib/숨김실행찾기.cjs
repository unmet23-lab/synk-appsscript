'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { 설치경로 } = require('../hidden-run/install.cjs');

const EXE_NAME = process.platform === 'win32' ? 'synk-hidden-run.exe' : 'synk-hidden-run';

/**
 * 실제 일반 파일인지 확인한다(디렉터리·심볼릭 링크·없는 경로는 false).
 */
function isRegularFile(filePath) {
  if (!filePath || typeof filePath !== 'string') return false;
  try {
    return fs.lstatSync(filePath).isFile();
  } catch {
    return false;
  }
}

/**
 * synk-hidden-run 기본 설치 경로를 반환한다.
 * env에 LOCALAPPDATA가 명시되어 있으면 그 값을 우선 사용한다.
 */
function defaultHiddenRunExe(env = process.env) {
  if (env && env !== process.env && Object.prototype.hasOwnProperty.call(env, 'LOCALAPPDATA')) {
    if (!env.LOCALAPPDATA) return '';
    return path.join(env.LOCALAPPDATA, 'SYNK', 'hidden-run', EXE_NAME);
  }
  return 설치경로();
}

/**
 * 기본 pythonw.exe 경로를 반환한다.
 */
function defaultPythonwPath(env = process.env) {
  const base = (env && env.LOCALAPPDATA) || '';
  return path.join(base, 'Python', 'pythoncore-3.14-64', 'pythonw.exe');
}

function assertSafePath(value, label) {
  if (!value || typeof value !== 'string') {
    throw new Error(`${label} 경로가 비어 있습니다.`);
  }
  if (/["\r\n]/.test(value)) {
    throw new Error(`${label} 경로에 따옴표나 줄바꿈을 넣을 수 없습니다: ${value}`);
  }
  if (value.endsWith('\\')) {
    throw new Error(`${label} 경로는 역슬래시로 끝날 수 없습니다: ${value}`);
  }
}

function normalizeScriptArgs(scriptArgs) {
  if (scriptArgs === undefined || scriptArgs === null) return '';
  const text = Array.isArray(scriptArgs)
    ? scriptArgs.filter((v) => v !== undefined && v !== null && String(v).length > 0).map(String).join(' ')
    : String(scriptArgs);
  if (/[\r\n]/.test(text)) {
    throw new Error('scriptArgs에 줄바꿈을 넣을 수 없습니다.');
  }
  return text.trim();
}

/**
 * Windows 작업 스케줄러의 숨김 실행 액션을 결정한다.
 * 1) SYNK_HIDDEN_RUN_LEGACY !== '1' 이고 synk-hidden-run.exe가 실제 파일(심볼릭 링크 제외)로 있으면 Rust 런처(mode: 'rust')
 * 2) 아니면 기존 pythonw.exe -X utf8 -B "<repoRoot>/tools/숨김실행.py" 폴백(mode: 'python')
 */
function resolveHiddenRunAction({
  repoRoot,
  scriptPath,
  limitSeconds = 0,
  scriptArgs = '',
  pythonwPath,
  hiddenRunExe,
  env = process.env,
} = {}) {
  if (!repoRoot || typeof repoRoot !== 'string') {
    throw new Error('repoRoot 경로가 비어 있습니다.');
  }
  if (/["\r\n]/.test(repoRoot)) {
    throw new Error(`repoRoot 경로에 따옴표나 줄바꿈을 넣을 수 없습니다: ${repoRoot}`);
  }
  assertSafePath(scriptPath, 'scriptPath');

  let limit = 0;
  if (limitSeconds !== undefined && limitSeconds !== null && limitSeconds !== 0 && limitSeconds !== '') {
    limit = Number(limitSeconds);
    if (!Number.isInteger(limit) || limit <= 0) {
      throw new Error(`limitSeconds는 양의 정수여야 합니다: ${limitSeconds}`);
    }
  }

  const trimmedArgs = normalizeScriptArgs(scriptArgs);
  const pathMod = /^[A-Za-z]:\\/.test(repoRoot) ? path.win32 : path;
  const normalizedRepoRoot = pathMod.resolve(repoRoot);
  const legacyLauncher = pathMod.join(normalizedRepoRoot, 'tools', '숨김실행.py');
  assertSafePath(legacyLauncher, 'legacyLauncher');

  const rustExe = hiddenRunExe !== undefined && hiddenRunExe !== null
    ? String(hiddenRunExe)
    : defaultHiddenRunExe(env);

  const tailParts = [];
  if (limit > 0) tailParts.push('--한도', String(limit));
  tailParts.push(`"${scriptPath}"`);
  if (trimmedArgs) tailParts.push(trimmedArgs);
  const tail = tailParts.join(' ');

  const forceLegacy = Boolean(env && String(env.SYNK_HIDDEN_RUN_LEGACY) === '1');
  if (!forceLegacy && isRegularFile(rustExe)) {
    return {
      mode: 'rust',
      execute: rustExe,
      arguments: tail,
      launcher: rustExe,
      legacyLauncher,
      rustExe,
      scriptPath,
    };
  }

  const py = pythonwPath !== undefined && pythonwPath !== null && String(pythonwPath).trim() !== ''
    ? String(pythonwPath)
    : defaultPythonwPath(env);
  const pyArgs = `-X utf8 -B "${legacyLauncher}" ${tail}`;
  return {
    mode: 'python',
    execute: py,
    arguments: pyArgs,
    launcher: legacyLauncher,
    legacyLauncher,
    rustExe,
    scriptPath,
  };
}

module.exports = {
  isRegularFile,
  defaultHiddenRunExe,
  defaultPythonwPath,
  resolveHiddenRunAction,
};
