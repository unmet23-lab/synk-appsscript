// 잠금과 통째로 바꿔 쓰기 — 같은 파일을 고치는 도구(검수 반영 · 소리 굽기 · 그림 만들기 · 빌드)가 서로의 결과를 지우지 않게 하나씩 돈다.
// 문항 묶음(data/parts)을 쓰는 도구는 모두 withPartsLock 안에서 최신 파일을 다시 읽고 자기 칸만 바꾼다.
// 잠금 파일에는 쥔 프로세스 번호가 있다. 그 프로세스가 이미 끝났으면 이어받고, 살아 있으면 기다리다가 알리고 멈춘다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** 그 번호의 프로세스가 살아 있는가(다른 사용자의 프로세스는 EPERM이라 산 것으로 본다). */
function alive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
}
const read = file => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };
/** 없는 것을 확인한 파일만 null이다. 읽다 다른 오류(윈도우가 지우는 중인 파일에 내는 EACCES 등)가 나면 모른다(undefined). */
const look = file => { try { return fs.readFileSync(file, 'utf8'); } catch (error) { return error.code === 'ENOENT' ? null : undefined; } };
const ownerOf = text => { try { return JSON.parse(text); } catch { return null; } };

// 끝난 프로세스가 남긴 잠금을 치운다. 같은 잠금을 둘이 함께 치우면 뒤엣것이 새 잠금을 지우므로, 그 잠금의 표(token)로 치울 차례(표식 파일)를 먼저 잡는다.
// 치우던 프로세스가 표식만 남기고 끝났으면 그 표식은 지우지 않고, 그 표식의 표로 이어지는 다음 차례를 잡는다. 남은 표식을 지우고 같은 자리를 다시 잡으면
// 그사이 다른 실행이 잡은 차례까지 지워 둘이 함께 치우게 된다. 지나온 끝난 표식은 그 잠금이 이미 치워진 뒤에만 지운다(그 뒤로는 차례를 잡아도 치울 것이 없다).
function retire(file, text) {
  const owner = ownerOf(text);
  if (!owner?.token || alive(owner.pid)) return;
  const mark = `${JSON.stringify({ pid: process.pid, token: randomUUID() })}\n`, passed = [];
  let turn = `${file}.${owner.token}`;
  for (;;) {
    try { fs.writeFileSync(turn, mark, { flag: 'wx' }); break; } catch (error) {
      if (error.code !== 'EEXIST') return;
      const seen = read(turn), left = ownerOf(seen ?? '');
      // 막 쓰는 중이라 읽지 못했거나 차례를 쥔 실행이 살아 있으면 이번에는 치우지 않는다(잠금을 기다리며 다시 본다).
      if (!Number.isInteger(left?.pid) || alive(left.pid) || passed.length >= 8) return;
      passed.push([turn, seen]);
      turn = `${turn}.${left.token ?? `pid${left.pid}`}`;
    }
  }
  try { if (read(file) === text) fs.rmSync(file, { force: true }); } finally {
    if (read(turn) === mark) fs.rmSync(turn, { force: true });
    // 끝난 잠금이 치워진 것(없거나 다른 잠금)을 읽어서 확인했을 때만 지운다. 읽지 못했으면 아직 남아 있을 수 있으니 표식을 둔다.
    const now = look(file);
    if (now !== undefined && now !== text) for (const [old, seen] of passed.reverse()) if (read(old) === seen) fs.rmSync(old, { force: true });
  }
}

/** 잠금을 쥐고 푸는 함수를 돌려준다. waitMs 안에 못 쥐면 멈춘다. */
export function acquire(file, { waitMs = 0, what = '같은 파일을 쓰는 다른 도구' } = {}) {
  const text = `${JSON.stringify({ pid: process.pid, token: randomUUID(), at: new Date().toISOString() })}\n`;
  const until = Date.now() + waitMs;
  for (;;) {
    try { fs.writeFileSync(file, text, { flag: 'wx' }); break; } catch (error) {
      // 윈도우는 지우는 중인 파일에 EPERM · EACCES · EBUSY를 낸다. 잠금이 있는 것과 똑같이 기다린다.
      if (!['EEXIST', 'EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
      const held = read(file);
      if (held !== null) retire(file, held);
      if (Date.now() >= until) {
        if (!fs.existsSync(file)) { if (error.code === 'EEXIST') continue; throw error; }
        throw new Error(`${what}가 도는 중이다(${file}, 프로세스 ${ownerOf(held || '')?.pid ?? '모름'}). 멈춘 것이 남긴 잠금이면 지우고 다시 한다`);
      }
      sleep(40);
    }
  }
  return () => { if (read(file) === text) fs.rmSync(file, { force: true }); };
}
export function withLock(file, work, options) {
  const release = acquire(file, options);
  try { return work(); } finally { release(); }
}

/** 문항 묶음 폴더 하나의 잠금. 반영 · 소리 · 그림 도구가 함께 쓴다. */
export const partsLockFile = dir => path.join(os.tmpdir(), `topik-mock-반영-${createHash('sha256').update(path.resolve(dir)).digest('hex').slice(0, 8)}.lock`);
export const withPartsLock = (dir, work, { waitMs = 15_000 } = {}) => withLock(partsLockFile(dir), work, { waitMs, what: '문항 묶음을 쓰는 다른 도구' });

export const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
/** 다 쓴 임시 파일로 바꿔치기한다: 쓰다 멈춰도 앞 파일이 그대로 남는다. 여럿이면 모두 다 쓴 뒤에 바꾸고,
 *  바꾸는 도중 하나가 실패하면 이미 바꾼 파일을 앞 내용으로 되돌려(없던 파일은 지워) 묶음 전체가 앞 판으로 남게 한다(소리와 문항 묶음의 ready 기록이 어긋나지 않게). */
export function replaceFiles(entries, { move = moveOver } = {}) {
  const staged = [], before = [], moved = [];
  try {
    for (const [file, content] of entries) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
      staged.push([tmp, file]);
      fs.writeFileSync(tmp, content);
    }
    for (const [, file] of staged) {
      try { before.push(fs.readFileSync(file)); } catch (error) { if (error.code !== 'ENOENT') throw error; before.push(null); }
    }
    staged.forEach(([tmp, file], i) => { move(tmp, file); moved.push(i); });
  } catch (error) {
    const stuck = [];
    for (const i of moved.reverse()) {
      const [, file] = staged[i];
      let back = null;
      try {
        if (before[i] === null) fs.rmSync(file, { force: true });
        else { back = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.back`; fs.writeFileSync(back, before[i]); moveOver(back, file); back = null; }
      } catch { stuck.push(file); if (back) fs.rmSync(back, { force: true }); }
    }
    for (const [tmp] of staged) fs.rmSync(tmp, { force: true });
    if (stuck.length) error.message += ` — 앞 내용으로 되돌리지 못한 파일: ${stuck.join(', ')}`;
    throw error;
  }
}
/** 이름 바꾸기. 윈도우에서 누가 잠깐 읽고 있으면(EPERM · EACCES · EBUSY) 몇 번 더 해 본다. */
export function moveOver(from, to, { tries = 20, rename = fs.renameSync } = {}) {
  for (let i = 1; ; i += 1) {
    try { rename(from, to); return; } catch (error) {
      if (i >= tries || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
      sleep(50);
    }
  }
}
export const jsonText = value => `${JSON.stringify(value, null, 2)}\n`;
export const writeJson = (file, value) => replaceFiles([[file, jsonText(value)]]);
