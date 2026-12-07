'use strict';
/**
 * PULSE 실사 학습 git 밖 상태(12-07 v2 확인 검수 GA8 · CB5 · CD1 · GD14 · GC5 · CA3) — 공개 JSON(PULSE_실사학습.json)의 바이트는
 * 내용이 같으면 그대로 두고, 「마지막으로 수집을 확인한 시각」과 「도구가 마지막으로 쓴 바이트의 SHA-256」만 git 밖(.tmp/)에 적는다.
 *
 *   <뿌리>/.tmp/실사학습_마지막수집.json  { "<출력 키>": { "마지막수집시각": ISO } }
 *   <뿌리>/.tmp/실사학습_마지막쓰기.json  { "<출력 키>": { "sha256": "<64 hex>", "시각": ISO } }
 *
 * 출력 키 = 뿌리 기준 상대경로(/ 구분, 예: docs/마케팅/제작양식/PULSE_실사학습.json). 뿌리 밖이면 절대경로(/ 구분).
 * 읽기는 파일이 없거나 깨져도 예외 없이 null, 쓰기는 임시 파일 → rename으로 바꾼다(실패는 예외 — 부르는 쪽이 비차단으로 감싼다).
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { OS잠금 } = require('./OS잠금.js');

const 수집파일 = '.tmp/실사학습_마지막수집.json';
const 쓰기파일 = '.tmp/실사학습_마지막쓰기.json';

function 출력키(뿌리, 출력) {
  const 절대 = path.resolve(뿌리, 출력);
  const 상대 = path.relative(path.resolve(뿌리), 절대);
  const 안 = 상대 && !상대.startsWith('..') && !path.isAbsolute(상대);
  return (안 ? 상대 : 절대).split(path.sep).join('/');
}

function 표읽기(파일) {
  try {
    const v = JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^﻿/, ''));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

function 표쓰기(파일, 표) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 키들 = Object.keys(표).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)); // 코드포인트 정렬(Windows · Linux 같음)
  const 정렬 = Object.fromEntries(키들.map((k) => [k, 표[k]]));
  const 임시 = `${파일}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(임시, JSON.stringify(정렬, null, 2) + '\n', 'utf8');
  fs.renameSync(임시, 파일);
}

// 상태 파일마다 OS 잠금(<상태 파일>.lock.sqlite) 안에서 읽기 → 고치기 → 원자 교체 — 다른 출력(A · B)을 동시에 고쳐도
// 서로의 키를 지우지 않는다(12-07 v3 확인 검수 GD5). 5초 안에 못 잡으면 예외(부르는 쪽이 비차단으로 감싼다)
const 상태잠금기다림ms = 5000;
function 고치기(뿌리, 이름, 키, 값) {
  const 파일 = path.join(뿌리, 이름);
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 잠금 = OS잠금(`${파일}.lock.sqlite`, { 기다림ms: 상태잠금기다림ms });
  if (잠금.busy) throw new Error(`${path.basename(파일)}을(를) 다른 쪽이 고치는 중이다(${상태잠금기다림ms / 1000}초 기다림)`);
  try {
    const 표 = 표읽기(파일);
    표[키] = 값;
    잠금.지키기();
    표쓰기(파일, 표);
  } finally { 잠금.풀기(); }
}

const sha256 = (버퍼) => crypto.createHash('sha256').update(버퍼).digest('hex');
function 파일sha256(파일) { try { return sha256(fs.readFileSync(파일)); } catch { return null; } }

/** 마지막 수집 확인 시각(ISO) | null */
function 마지막수집읽기(뿌리, 출력) {
  const v = 표읽기(path.join(뿌리, 수집파일))[출력키(뿌리, 출력)];
  const t = v && typeof v.마지막수집시각 === 'string' ? v.마지막수집시각 : null;
  return t && Number.isFinite(Date.parse(t)) ? t : null;
}
function 마지막수집기록(뿌리, 출력, 시각 = new Date()) {
  const iso = (시각 instanceof Date ? 시각 : new Date(시각)).toISOString();
  고치기(뿌리, 수집파일, 출력키(뿌리, 출력), { 마지막수집시각: iso });
  return iso;
}

/** 도구가 마지막으로 쓴 공개 JSON 해시 | null */
function 마지막쓰기읽기(뿌리, 출력) {
  const v = 표읽기(path.join(뿌리, 쓰기파일))[출력키(뿌리, 출력)];
  return v && /^[0-9a-f]{64}$/.test(String(v.sha256 || '')) ? { sha256: v.sha256, 시각: v.시각 || null } : null;
}
function 마지막쓰기기록(뿌리, 출력, 해시 = null, 시각 = new Date()) {
  const h = 해시 || 파일sha256(path.resolve(뿌리, 출력));
  if (!h) return null;
  고치기(뿌리, 쓰기파일, 출력키(뿌리, 출력), { sha256: h, 시각: (시각 instanceof Date ? 시각 : new Date(시각)).toISOString() });
  return h;
}
/** 지금 디스크의 공개 JSON이 도구가 마지막으로 쓴 그대로인가 */
function 도구가쓴그대로인가(뿌리, 출력) {
  const 기록 = 마지막쓰기읽기(뿌리, 출력);
  const 지금 = 파일sha256(path.resolve(뿌리, 출력));
  return Boolean(기록 && 지금 && 기록.sha256 === 지금);
}

module.exports = { 수집파일, 쓰기파일, 출력키, sha256, 파일sha256, 마지막수집읽기, 마지막수집기록, 마지막쓰기읽기, 마지막쓰기기록, 도구가쓴그대로인가 };
