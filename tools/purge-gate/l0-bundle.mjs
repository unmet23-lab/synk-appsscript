/**
 * SYNK-talk supabase/L0_스키마.sql 합본의 결정론 변환.
 *
 * SYNK-talk tools/마이그레이션_합본.js 의 `멱등화(Buffer)`(안에서 `걷은표가드` 호출)를 바이트까지 같게 옮긴 순수 함수다.
 * 형제 저장소의 코드를 불러 실행하지 않는다(검사 대상이 검사기 안에서 돌면 안 된다). 저쪽 규칙이 바뀌면 결과가 달라져
 * 합본이 전수 스캔으로 떨어질 뿐이고(Fail-Closed), 그때 이 파일을 함께 고친다.
 *
 * 규칙 ① 제약 사슬: drop constraint가 있는 여러 줄 alter table의 add constraint 앞에 자기 이름 drop을 끼운다.
 * 규칙 ② 이력 기록: 가드 없는 engine.schema_migrations insert를 if not exists … end if; 로 감싼다.
 * 규칙 ③ 걷은 표: 뒤 조각이 지운 표·함수에 기대는 앞 조각의 최상위 문장을 $synk_rerun$ do 블록으로 감싼다.
 */

const ALTER_START = /^\s*alter table\b/;
const STATEMENT_END = /;\s*\r?$/;
const DROP_CONSTRAINT = /^\s*drop constraint if exists ([A-Za-z0-9_]+),\s*\r?$/;
const ADD_CONSTRAINT = /^(\s*)add constraint ([A-Za-z0-9_]+)\b/;
const HISTORY_INSERT = /^(\s*)insert into engine\.schema_migrations\(version, name, checksum\)\s*\r?$/;
const HISTORY_VALUES = /^\s*values \('(\d{14})'.*;\s*\r?$/;
const HISTORY_GUARD = /if not exists .*schema_migrations where version = '(\d{14})'/;

function lastNonBlank(lines) {
  for (let i = lines.length - 1; i >= 0; i -= 1) if (lines[i].trim() !== '') return lines[i];
  return '';
}

/** 규칙 ①·② (줄 단위). */
function guardLines(text) {
  const lines = text.split('\n');
  const out = [];
  let chain = null; // 여러 줄 alter 문이 열려 있는 동안 그 문이 지운 제약 이름들
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const cr = line.endsWith('\r') ? '\r' : '';
    if (chain === null) {
      if (ALTER_START.test(line) && !STATEMENT_END.test(line)) { chain = new Set(); out.push(line); continue; }
      const insert = HISTORY_INSERT.exec(line);
      const values = insert && i + 1 < lines.length ? HISTORY_VALUES.exec(lines[i + 1]) : null;
      if (values && !HISTORY_GUARD.test(lastNonBlank(out))) {
        const indent = insert[1];
        out.push(`${indent}if not exists (select 1 from engine.schema_migrations where version = '${values[1]}') then${cr}`);
        out.push(`  ${line}`, `  ${lines[i + 1]}`, `${indent}end if;${cr}`);
        i += 1;
        continue;
      }
      out.push(line);
      continue;
    }
    const drop = DROP_CONSTRAINT.exec(line);
    if (drop) chain.add(drop[1]);
    const add = ADD_CONSTRAINT.exec(line);
    if (add && chain.size > 0 && !chain.has(add[2])) {
      out.push(`${add[1]}drop constraint if exists ${add[2]},${cr}`);
      chain.add(add[2]);
    }
    if (STATEMENT_END.test(line)) chain = null;
    out.push(line);
  }
  return out.join('\n');
}

const DOLLAR_TAG = /^\$(?:[A-Za-z_\u0080-\u{10ffff}][A-Za-z0-9_\u0080-\u{10ffff}]*)?\$/u;

/** 중첩 블록 주석의 끝 다음 자리. */
function skipBlockComment(s, start) {
  let depth = 1;
  let i = start + 2;
  while (i < s.length && depth > 0) {
    if (s[i] === '/' && s[i + 1] === '*') { depth += 1; i += 2; }
    else if (s[i] === '*' && s[i + 1] === '/') { depth -= 1; i += 2; }
    else i += 1;
  }
  return i;
}

/** 최상위 문장 가르기: { head: 주석·공백 뒤 첫 글자(없으면 -1), end: ';' 다음 }. */
function topLevelStatements(text) {
  const statements = [];
  const n = text.length;
  let i = 0;
  let head = -1;
  while (i < n) {
    const c = text[i];
    if (c === '-' && text[i + 1] === '-') {
      const j = text.indexOf('\n', i);
      i = j < 0 ? n : j + 1;
      continue;
    }
    if (c === '/' && text[i + 1] === '*') { i = skipBlockComment(text, i); continue; }
    if (head < 0 && !/\s/.test(c)) head = i;
    if (c === "'" || c === '"') {
      i += 1;
      while (i < n) {
        if (text[i] !== c) { i += 1; continue; }
        if (text[i + 1] !== c) { i += 1; break; }
        i += 2;
      }
      continue;
    }
    if (c === '$') {
      const m = DOLLAR_TAG.exec(text.slice(i, i + 80));
      if (m) {
        const close = text.indexOf(m[0], i + m[0].length);
        if (close < 0) throw new Error(`닫히지 않은 달러 인용 ${m[0]} (offset=${i})`);
        i = close + m[0].length;
        continue;
      }
    }
    i += 1;
    if (c === ';') { statements.push({ head, end: i }); head = -1; }
  }
  return statements;
}

/** 판정용 글: 주석을 문자열 안팎 가리지 않고 벗긴다. */
function stripComments(s) {
  let out = '';
  let i = 0;
  while (i < s.length) {
    if (s[i] === '-' && s[i + 1] === '-') {
      const j = s.indexOf('\n', i);
      i = j < 0 ? s.length : j;
    } else if (s[i] === '/' && s[i + 1] === '*') {
      i = skipBlockComment(s, i);
      out += ' ';
    } else {
      out += s[i];
      i += 1;
    }
  }
  return out;
}

const NAME = '[A-Za-z_][A-Za-z0-9_]*';
const DROP_TABLE = new RegExp(`\\bdrop\\s+table\\s+(?:if\\s+exists\\s+)?((?:${NAME}\\.\\w+\\s*,\\s*)*${NAME}\\.\\w+)`, 'giu');
const DROP_FUNCTION = new RegExp(`\\bdrop\\s+function\\s+(?:if\\s+exists\\s+)?(${NAME})\\.(\\w+)\\s*\\(`, 'giu');
const DROP_SCHEMA = new RegExp(`\\bdrop\\s+schema\\s+(?:if\\s+exists\\s+)?(${NAME})\\b`, 'giu');
const MIGRATION_VERSION = /\bmigration_version\s+constant\s+text\s*:=\s*'(\d{14})'/u;
const NEVER_WRAP = /^(?:do|begin|commit)\b/iu;
const escapeDots = (name) => name.replace(/\./g, '\\.');
const createTable = (table) => new RegExp(`\\bcreate\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?${escapeDots(table)}\\b`, 'iu');

/** `drop table` 한 문장이 한 무리다. */
function dropGroups(bodies) {
  const groups = [];
  bodies.forEach((body, at) => {
    const tableSets = [...body.matchAll(DROP_TABLE)].map((m) => [...new Set(m[1].split(',').map((t) => t.trim().toLowerCase()))]);
    if (!tableSets.length) return;
    const functions = [...new Set([...body.matchAll(DROP_FUNCTION)].map((m) => `${m[1]}.${m[2]}`.toLowerCase()))];
    const schemas = [...new Set([...body.matchAll(DROP_SCHEMA)].map((m) => m[1].toLowerCase()))];
    const version = (MIGRATION_VERSION.exec(body) || [])[1] || null;
    for (const tables of tableSets) {
      const own = new Set(tables.map((t) => t.split('.')[0]));
      groups.push({ at, tables, version, functions: functions.filter((f) => own.has(f.split('.')[0])), schemas: schemas.filter((s) => own.has(s)) });
    }
  });
  return groups;
}

/** 규칙 ③. 감쌀 범위를 정할 수 없으면 원본 도구처럼 던진다. */
function guardDroppedTables(text) {
  const statements = topLevelStatements(text);
  const bodies = statements.map((s) => stripComments(text.slice(s.head < 0 ? s.end : s.head, s.end)).trim());
  const wraps = new Map(); // 문장 자리 → { tables: 있을 때만, versions: 그 판이 아직 안 섰을 때만 }
  const addWrap = (k, { tables = [], versions = [] }) => {
    const prev = wraps.get(k) || { tables: [], versions: [] };
    wraps.set(k, { tables: [...new Set([...prev.tables, ...tables])], versions: [...new Set([...prev.versions, ...versions])] });
  };
  for (const { at, tables, version, functions, schemas } of dropGroups(bodies)) {
    const names = new RegExp(`\\b(?:${[...tables, ...functions].map(escapeDots).join('|')})\\b`, 'iu');
    const creators = tables.map(createTable);
    const createdAt = creators.map((re) => bodies.findIndex((b) => re.test(b)));
    if (createdAt.some((k) => k < 0 || k > at)) throw new Error(`규칙 ③: ${tables.join(', ')} 를 만드는 문장을 지우는 문장 앞에서 못 찾았다`);
    const lastCreate = Math.max(...createdAt);
    for (let k = 0; k < at; k += 1) {
      if (NEVER_WRAP.test(bodies[k]) || !names.test(bodies[k])) continue;
      if (creators.some((re) => re.test(bodies[k]))) {
        if (!version) throw new Error(`규칙 ③: ${tables.join(', ')} 를 지우는 조각의 판번호를 못 읽었다`);
        addWrap(k, { versions: [version] });
        continue;
      }
      if (k <= lastCreate) throw new Error(`규칙 ③: 표를 만들기 전에 걸리는 최상위 문장이 있다(offset=${statements[k].head})`);
      addWrap(k, { tables });
    }
    for (const schema of schemas) {
      const re = new RegExp(`\\b(?:${schema}\\.|schema\\s+${schema}\\b)`, 'iu');
      for (let k = 0; k < at; k += 1) {
        if (NEVER_WRAP.test(bodies[k]) || wraps.has(k) || !re.test(bodies[k])) continue;
        throw new Error(`규칙 ③: 지우는 스키마 ${schema} 를 가리키는데 감쌀 근거가 없는 문장이 있다(offset=${statements[k].head})`);
      }
    }
  }

  let cursor = 0;
  let out = '';
  for (const k of [...wraps.keys()].sort((a, b) => a - b)) {
    const { head, end } = statements[k];
    const source = text.slice(head, end);
    if (source.includes('$synk_rerun')) throw new Error(`규칙 ③: 감쌀 문장 안에 재실행 태그가 이미 있다(offset=${head})`);
    const { tables, versions } = wraps.get(k);
    const condition = [
      ...tables.map((t) => `to_regclass('${t}') is not null`),
      ...versions.map((v) => `not exists (select 1 from engine.schema_migrations where version = '${v}')`),
    ].join(' and ');
    out += `${text.slice(cursor, head)}do $synk_rerun$ begin if ${condition} then execute $synk_rerun_body$\n${source}\n$synk_rerun_body$; end if; end $synk_rerun$;`;
    cursor = end;
  }
  return out + text.slice(cursor);
}

/**
 * 조각을 이어 붙인 바이트 → SYNK-talk 도구가 쓰는 합본 바이트.
 * UTF-8이 아니거나 규칙 ③의 범위를 정할 수 없으면 던진다(부르는 쪽이 전수 스캔으로 처리한다).
 */
export function idempotentL0Bundle(raw) {
  const text = raw.toString('utf8');
  if (!Buffer.from(text, 'utf8').equals(raw)) throw new Error('UTF-8 SQL만 허용한다');
  return Buffer.from(guardDroppedTables(guardLines(text)), 'utf8');
}
