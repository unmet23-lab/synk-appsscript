// 살생부: 형제 저장소의 합본 L0와 마이그레이션 조각(봉인 c18 · 조각 경계 · 멱등화) 시험
// 공용 판과 파일을 나눈 자리는 tests/lib/살생부판.mjs 머리에 있다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  git, idempotentL0Bundle, makeL0Pair, makePair, run, runRetired, sealedSql, write, writeL0,
} from './lib/살생부판.mjs';

test('살생부: 합본 L0가 마이그레이션 조각의 정확한 이어 붙임이면 건너뛰고, 봉인 c18의 은퇴 토큰은 통과 · 신규 c19의 은퇴 토큰은 c19에서 차단', () => {
  const pair = makeL0Pair();
  let r = runRetired(pair);
  assert.equal(r.code, 0, JSON.stringify(r.violations, null, 1));
  assert.equal(r.stats.sealedSkipped, 4, '봉인 c18 셋과 합본 L0 하나');

  write(pair.talk, 'supabase/migrations/20261213000000_retired_cleanup_c19.sql', "-- retired-voice 원장을 정리한다\nselect current_setting('retired-voice.owner', true);\n");
  writeL0(pair.talk);
  git(pair.talk, 'add', '-A');
  r = runRetired(pair);
  assert.equal(r.code, 2);
  assert.deepEqual(r.violations.map((v) => [v.rule, v.repo, v.file]), [['boundary_token', 'talk', 'supabase/migrations/20261213000000_retired_cleanup_c19.sql']]);
});

test('살생부: 합본 L0에 조각 밖 바이트가 한 줄이라도 섞이면 L0 전체를 스캔해 차단', () => {
  const pair = makeL0Pair();
  fs.appendFileSync(path.join(pair.talk, 'supabase/L0_스키마.sql'), '-- retired-voice\n');
  git(pair.talk, 'add', '-A');
  const r = runRetired(pair);
  assert.equal(r.code, 2);
  assert.deepEqual(r.violations.map((v) => [v.rule, v.repo, v.file]), [['boundary_token', 'talk', 'supabase/L0_스키마.sql']]);
  assert.equal(r.violations[0].token, 'retired-voice');
});

test('살생부: 단순 이음 합본은 길이가 같아도 1바이트만 바뀌면 L0 전체를 스캔해 차단', () => {
  const pair = makeL0Pair();
  const file = path.join(pair.talk, 'supabase/L0_스키마.sql');
  const before = fs.readFileSync(file);
  const after = Buffer.from(before.toString('utf8').replace('select 1;', 'select 2;'));
  assert.equal(after.length, before.length);
  assert.equal(before.filter((b, i) => b !== after[i]).length, 1);
  fs.writeFileSync(file, after);
  git(pair.talk, 'add', '-A');
  const r = runRetired(pair);
  assert.equal(r.code, 2);
  assert.deepEqual(r.violations.map((v) => [v.rule, v.repo, v.file]), [['boundary_token', 'talk', 'supabase/L0_스키마.sql']]);
});

test('살생부: 대상 토큰이 마이그레이션 조각 경계에 걸치거나 글로 읽지 못하는 조각이 있으면 합본 전체를 스캔해 차단', () => {
  const cut = ["select 'experiences/solo-ba", "ckup/index.html';\n"];
  for (const [why, parts] of [
    ['두 조각', { 'a.sql': cut[0], 'b.sql': cut[1] }],
    ['짧은 조각 여럿', { 'a.sql': cut[0], 'b.sql': 'ck', 'c.sql': cut[1].slice(2) }],
    ['앞 조각이 긴 경우', { 'a.sql': `${'-- 채움\n'.repeat(400)}${cut[0]}`, 'b.sql': `${cut[1]}${'-- 채움\n'.repeat(400)}` }],
  ]) {
    const pair = makePair();
    git(pair.main, 'rm', '-r', '-q', 'experiences/solo-backup');
    for (const [name, sql] of Object.entries(parts)) write(pair.talk, `supabase/migrations/${name}`, sql);
    writeL0(pair.talk);
    git(pair.talk, 'add', '-A');
    const r = run(pair, { targets: ['experiences/solo-backup'] });
    assert.equal(r.code, 2, why);
    assert.deepEqual(r.violations.map((v) => [v.rule, v.repo, v.file]), [['boundary_token', 'talk', 'supabase/L0_스키마.sql']], why);
  }

  const pair = makeL0Pair();
  assert.equal(runRetired(pair).stats.sealedSkipped, 4);
  write(pair.talk, 'supabase/migrations/b.sql', Buffer.from([0, 1, 2, 0, 0, 3]));
  // 합본도 앞 8KB에 NUL이 없도록 채워, 조각만 글로 읽히지 않게 한다
  write(pair.talk, 'supabase/migrations/a.sql', '-- filler\n'.repeat(1000));
  writeL0(pair.talk);
  git(pair.talk, 'add', '-A');
  const r = runRetired(pair);
  assert.equal(r.code, 2);
  // GM3: 글로 읽지 못하는 마이그레이션 조각 자체도 조용히 건너뛰지 않는다
  assert.deepEqual(r.violations.map((v) => [v.rule, v.file]), [['boundary_token', 'supabase/L0_스키마.sql'], ['unreadable_blob', 'supabase/migrations/b.sql']]);
});

/** 규칙 ①·②·③이 모두 걸리는 조각 셋과, 형제 저장소 합본 도구의 멱등화 결과를 손으로 적은 정답 합본. */
function writeIdempotentL0(talk, eol = '\n') {
  const lines = (...a) => a.map((l) => `${l}${eol}`).join('');
  const create = lines(
    'create table if not exists engine.kept(id int);',
    'create table if not exists engine.retired(id int);',
    "create policy p on engine.retired using (owner = current_setting('retired-voice.owner', true)); -- 걷은 표에 기댄다",
    'alter table engine.kept',
    '  drop constraint if exists kept_c17,',
    '  add constraint kept_c18 check (id > 0);',
  );
  const history = lines(
    'insert into engine.schema_migrations(version, name, checksum)',
    "values ('20261202010000', 'retired_ledger', 'x');",
  );
  const drop = lines(
    'do $drop$', 'declare', "  migration_version constant text := '20261202015000';", 'begin',
    '  drop table if exists engine.retired;', 'end $drop$;',
  );
  const first = sealedSql(create + history).text;
  const second = sealedSql(drop).text;
  write(talk, 'supabase/migrations/20261202010000_retired_ledger_c18.sql', first);
  write(talk, 'supabase/migrations/20261202015000_retired_drop_c18.sql', second);
  const wrap = (condition, sql) => `do $synk_rerun$ begin if ${condition} then execute $synk_rerun_body$\n${sql}\n$synk_rerun_body$; end if; end $synk_rerun$;`;
  const swap = (text, from, to) => { assert.equal(text.split(from).length, 2, from); return text.split(from).join(to); };
  let expected = fs.readFileSync(writeL0(talk), 'utf8');
  expected = swap(expected, `  add constraint kept_c18`, `  drop constraint if exists kept_c18,${eol}  add constraint kept_c18`);
  expected = swap(expected, history, lines(
    "if not exists (select 1 from engine.schema_migrations where version = '20261202010000') then",
    '  insert into engine.schema_migrations(version, name, checksum)',
    "  values ('20261202010000', 'retired_ledger', 'x');",
    'end if;',
  ));
  const table = 'create table if not exists engine.retired(id int);';
  expected = swap(expected, table, wrap("not exists (select 1 from engine.schema_migrations where version = '20261202015000')", table));
  const policy = "create policy p on engine.retired using (owner = current_setting('retired-voice.owner', true));";
  expected = swap(expected, policy, wrap("to_regclass('engine.retired') is not null", policy));
  write(talk, 'supabase/L0_스키마.sql', expected);
  return expected;
}

test('살생부: 멱등화(제약 drop · 이력 가드 · 걷은 표 가드)된 합본 L0도 정확한 합본으로 인정하고, 1바이트라도 다르면 차단', () => {
  for (const eol of ['\n', '\r\n']) {
    const pair = makeL0Pair();
    git(pair.talk, 'config', 'core.autocrlf', 'false');
    const expected = writeIdempotentL0(pair.talk, eol);
    git(pair.talk, 'add', '-A');
    git(pair.talk, 'commit', '-q', '-m', '멱등화 합본');
    pair.heads.talk = git(pair.talk, 'rev-parse', 'HEAD');
    const ok = runRetired(pair);
    assert.equal(ok.code, 0, JSON.stringify(ok.violations, null, 1));
    assert.equal(ok.stats.sealedSkipped, 5, '봉인 c18 넷과 합본 L0 하나');

    for (const [why, bad] of [
      ['꼬리 한 줄', `${expected}-- retired-voice\n`],
      ['가드 한 줄 누락', expected.replace(/  drop constraint if exists kept_c18,\r?\n/u, '')],
      ['감싼 조건 변조', expected.replace("to_regclass('engine.retired') is not null", 'true')],
      ['길이가 같은 1바이트 변조', expected.replace('check (id > 0)', 'check (id > 1)')],
    ]) {
      if (why.startsWith('길이가 같은')) assert.equal(Buffer.byteLength(bad), Buffer.byteLength(expected), why);
      assert.notEqual(bad, expected, why);
      write(pair.talk, 'supabase/L0_스키마.sql', bad);
      git(pair.talk, 'add', '-A');
      const r = runRetired(pair);
      assert.equal(r.code, 2, why);
      assert.deepEqual(r.violations.map((v) => [v.rule, v.repo, v.file]), [['boundary_token', 'talk', 'supabase/L0_스키마.sql']], why);
    }
  }
});

test('살생부: 멱등화 범위를 정할 수 없는 조각(만든 적 없는 표를 지움)은 합본 전수 스캔으로 떨어진다', () => {
  // 순수 함수: 만든 적 없는 표를 지우는 SQL은 멱등화 범위를 정할 수 없어 던진다
  assert.throws(() => idempotentL0Bundle(Buffer.from('drop table if exists engine.never_made;\n')), /규칙 ③: engine\.never_made 를 만드는 문장을/u);
  const pair = makeL0Pair();
  git(pair.talk, 'config', 'core.autocrlf', 'false');
  const expected = writeIdempotentL0(pair.talk);
  git(pair.talk, 'add', '-A');
  git(pair.talk, 'commit', '-q', '-m', '멱등화 합본');
  pair.heads.talk = git(pair.talk, 'rev-parse', 'HEAD');
  assert.equal(runRetired(pair).code, 0);
  // 고아 삭제 조각(20261202016000)은 파일명 순서로 genie_quota(20261202020000) 앞에 온다. 정상 조각은 멱등화한 바이트로,
  // 고아 조각은 원문 바이트 그대로(여분 줄바꿈 없이) 제자리에 넣는다 — 고아 예외가 없다면 합본과 1바이트도 다르지 않은 꼴이다.
  const orphan = sealedSql('drop table if exists engine.never_made;').text;
  const quota = fs.readFileSync(path.join(pair.talk, 'supabase/migrations/20261202020000_genie_quota_c18.sql'), 'utf8');
  assert.ok(expected.endsWith(quota), '멱등화 합본의 끝은 손대지 않은 genie_quota 조각이다');
  write(pair.talk, 'supabase/migrations/20261202016000_orphan_drop_c18.sql', orphan);
  const bundle = Buffer.from(expected.slice(0, -quota.length) + orphan + quota, 'utf8');
  write(pair.talk, 'supabase/L0_스키마.sql', bundle);
  const dir = path.join(pair.talk, 'supabase/migrations');
  const raw = Buffer.concat(fs.readdirSync(dir).filter((n) => n.endsWith('.sql')).sort().map((n) => fs.readFileSync(path.join(dir, n))));
  assert.equal(raw.equals(bundle), false, '앞 조각들의 멱등화 때문에 단순 이음과는 다르다');
  assert.throws(() => idempotentL0Bundle(raw), /규칙 ③/u);
  git(pair.talk, 'add', '-A');
  const r = runRetired(pair);
  assert.equal(r.code, 2);
  assert.deepEqual(r.violations.map((v) => [v.rule, v.file]), [['boundary_token', 'supabase/L0_스키마.sql']]);
});

test('살생부: 멱등화는 한글 · 보조 평면 달러 태그를 한 덩어리로 보고, 하이픈이 든 $a-b$ · $-$는 태그로 보지 않는다', () => {
  for (const tag of ['$본문$', '$본문_2$', '$𝒳$', '$$']) {
    const table = 'create table engine.gone(id int);';
    const fn = `create function engine.f() returns int language sql as ${tag} select 1; select id from engine.gone; ${tag};`;
    const math = "select $a-b$;\nselect $-$;\n";
    const drop = "do $d$ declare migration_version constant text := '20261202015000'; begin drop table if exists engine.gone; end $d$;\n";
    const wrap = (condition, sql) => `do $synk_rerun$ begin if ${condition} then execute $synk_rerun_body$\n${sql}\n$synk_rerun_body$; end if; end $synk_rerun$;`;
    const want = `${wrap("not exists (select 1 from engine.schema_migrations where version = '20261202015000')", table)}\n${wrap("to_regclass('engine.gone') is not null", fn)}\n${math}${drop}`;
    assert.equal(idempotentL0Bundle(Buffer.from(`${table}\n${fn}\n${math}${drop}`)).toString('utf8'), want, tag);
  }
});
