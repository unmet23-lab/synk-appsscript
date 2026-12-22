import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, iso, isoRepo, write } from './lib/살생부판.mjs';

test('공용 웹 도구를 통하는 코드에서 사내 업무 배정으로 연결되지 않는다', () => {
  const root = isoRepo();
  const entry = 'experiences/synk-park/tools/제미나이조각굽기.js';
  const web = 'tools/아르곤웹.js';
  const internal = 'tools/lib/오리진배정.js';
  for (const file of [entry, web, internal]) write(root, file, fs.readFileSync(path.join(ROOT, file)));
  const common = 'tools/lib/웹후보정렬.js';
  write(root, common, fs.readFileSync(path.join(ROOT, common)));
  const crossing = () => iso.checkSourceIsolation(root).violations.filter(v =>
    v.file === entry && v.rule === 'transitive_hard_forbidden');
  assert.deepEqual(crossing(), []);
  // 같은 진입점과 정책에서 이전 연결을 복원하면 반드시 탐지해야 한다.
  write(root, web, "require('./lib/오리진배정.js');\n");
  assert.ok(crossing().some(v => v.resolved === internal && v.viaFile === web));
});

