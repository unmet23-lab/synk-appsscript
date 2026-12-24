import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { SOLIO_PLANS } from './solio-plans.mjs';
import { MODELS } from './solio-work-models.mjs';

const ALG = 'aes-256-gcm', AAD = Buffer.from('solio-work-pack/v1');
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const only = (x, keys) => object(x) && Object.keys(x).every(k => keys.includes(k));
const positive = x => Number.isSafeInteger(x) && x > 0;
const text = x => typeof x === 'string' && !!x.trim();
const names = xs => Array.isArray(xs) && xs.every(text) && new Set(xs).size === xs.length;
const types = ['object', 'array', 'string', 'number', 'integer', 'boolean', 'null'];

function schemaOk(s) {
  if (!object(s) || (s.type !== undefined && ![s.type].flat().every(t => types.includes(t)))) return false;
  if (s.properties !== undefined && (!object(s.properties) || !Object.values(s.properties).every(schemaOk))) return false;
  if (s.required !== undefined && !names(s.required)) return false;
  if (s.enum !== undefined && (!Array.isArray(s.enum) || !s.enum.length)) return false;
  return s.items === undefined || schemaOk(s.items);
}

// 세 모델 모두 엄격한 답 꼴로 부르므로 모든 객체가 다른 칸을 막고 모든 칸을 꼭 쓰게 한다.
function strictOk(s) {
  if ([s.type].flat().includes('object')) {
    const keys = Object.keys(s.properties ?? {});
    if (s.additionalProperties !== false || !Array.isArray(s.required) || s.required.length !== keys.length
      || !keys.every(k => s.required.includes(k))) return false;
  }
  return Object.values(s.properties ?? {}).every(strictOk) && (s.items === undefined || strictOk(s.items));
}

// 손님 문의를 읽는 답. 칸 이름은 답 확인(solio-work-check)과 앱의 셈(solio-ask-lines)이 함께 쓰는 넷뿐이다.
const READ = ['lines', 'rules', 'date', 'human'];
const readOk = (c, { properties = {} }) => only(c, ['kind', 'max']) && positive(c.max) && Object.keys(properties).length === READ.length
  && READ.every(k => Object.hasOwn(properties, k)) && [['lines', 'count'], ['rules', 'times']].every(([k, n]) => properties[k].type === 'array'
    && Object.keys(properties[k].items?.properties ?? {}).sort().join() === [n, 'n'].sort().join());

function checkOk(c, rows) {
  if (c?.kind === 'rows') {
    return rows && only(c, ['kind', 'list', 'index', 'max']) && text(c.list) && text(c.index) && positive(c.max);
  }
  if (c?.kind !== 'text' || !only(c, ['kind', 'facts', 'both', 'plain', 'must', 'unless', 'lens'])) return false;
  const { facts = [], both = [], plain = [], must = [], unless, lens = {} } = c;
  if (![facts, both, plain, must].every(names) || !object(lens) || !Object.values(lens).every(positive)) return false;
  const fields = [...facts, ...both, ...plain];
  if (!names(fields) || fields.includes('__proto__') || !must.every(k => fields.includes(k))) return false;
  return unless === undefined || (only(unless, ['field', 'is']) && text(unless.field) && Object.hasOwn(unless, 'is'));
}

export function validatePack(pack) {
  if (!only(pack, ['v', 'jobs']) || pack.v !== 1 || !object(pack.jobs) || !Object.keys(pack.jobs).length) {
    throw new Error('꾸러미의 판과 일 목록을 확인해 주세요.');
  }
  for (const [name, job] of Object.entries(pack.jobs)) {
    if (!/^[a-z][a-z0-9]{0,15}$/.test(name) || !only(job, ['quota', 'models', 'system', 'user', 'input', 'out', 'effort', 'schema', 'check'])) {
      throw new Error('일 이름과 항목을 확인해 주세요.');
    }
    const { quota, models, system, user, input, out, effort = {}, schema, check } = job;
    if (typeof quota !== 'string' || !Object.hasOwn(SOLIO_PLANS.ultra.quotas, quota)
      || !names(models) || !models.length || !models.every(m => MODELS.includes(m))) throw new Error('몫과 모델을 확인해 주세요.');
    if (!text(system) || !text(user) || !positive(out) || !only(effort, ['luna', 'haiku'])
      || !Object.values(effort).every(text) || models.some(m => m !== 'deepseek' && !text(effort[m]))) {
      throw new Error('질문문과 답 설정을 확인해 주세요.');
    }
    // 그 자리에서 부르는 몫에는 값 줄, 규칙 줄, 손님 글을 함께 받는 일만 둔다.
    const read = check?.kind === 'read', rows = object(input) && Object.hasOwn(input, 'rows');
    const part = x => only(x, ['max', 'chars']) && positive(x.max) && positive(x.chars);
    if (read !== !!SOLIO_PLANS.ultra.quotas[quota].now) throw new Error('몫과 답 확인의 종류를 맞춰 주세요.');
    if (!only(input, ['store', 'rows', 'doc', ...(read ? ['rules'] : [])]) || !positive(input.store) || (!read && rows === Object.hasOwn(input, 'doc'))
      || !(read ? part(input.rows) && part(input.rules) && positive(input.doc) : rows ? part(input.rows) : positive(input.doc))) {
      throw new Error('재료의 종류와 길이를 확인해 주세요.');
    }
    if (schema?.type !== 'object' || !schemaOk(schema) || !strictOk(schema) || !(read ? readOk(check, schema) : checkOk(check, rows))) throw new Error('답의 꼴과 확인할 칸을 살펴봐 주세요.');
  }
  return pack;
}

function decode(value, size) {
  if (typeof value === 'string' && value.length) {
    const bytes = Buffer.from(value, 'base64');
    if ((!size || bytes.length === size) && bytes.toString('base64') === value) return bytes;
  }
  throw new Error('열쇠나 암호문의 형식을 확인해 주세요.');
}

export function sealPack(pack, key) {
  validatePack(pack);
  const iv = randomBytes(12), cipher = createCipheriv(ALG, decode(key, 32), iv);
  cipher.setAAD(AAD);
  const data = Buffer.concat([cipher.update(JSON.stringify(pack)), cipher.final()]);
  return { v: 1, alg: ALG, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') };
}

export function openPack(sealed, key) {
  try {
    if (!only(sealed, ['v', 'alg', 'iv', 'tag', 'data']) || sealed.v !== 1 || sealed.alg !== ALG) return null;
    const cipher = createDecipheriv(ALG, decode(key, 32), decode(sealed.iv, 12));
    cipher.setAAD(AAD);
    cipher.setAuthTag(decode(sealed.tag, 16));
    const data = Buffer.concat([cipher.update(decode(sealed.data)), cipher.final()]);
    return validatePack(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data)));
  } catch { return null; }
}

export function renderJob(job, input, today) {
  const invalid = () => { throw Object.assign(new Error('INVALID_INPUT'), { status: 400 }); };
  const long = () => { throw Object.assign(new Error('TOO_LONG'), { status: 413 }); };
  function read(value, max) {
    if (!text(value)) invalid();
    if (value.length > max) long();
    return value;
  }
  function numbered(list, { max, chars }) {
    if (!Array.isArray(list)) invalid();
    if (list.length > max) long();
    return list.map((row, i) => {
      const line = read(row, chars).replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ');
      if (!line.trim()) invalid();
      return (i + 1) + '. ' + line;
    }).join('\n');
  }
  const spec = job.input, both = !!spec.rules;
  const values = { today, weekday: '', store: read(input.store, spec.store), rows: '', rules: '', doc: '' };
  if (spec.rows) {
    if (Object.hasOwn(input, 'doc') !== both || !Array.isArray(input.rows) || !input.rows.length) invalid();
    values.rows = numbered(input.rows, spec.rows);
    if (both) {
      // 값표에 규칙이 하나도 없는 가게도 있다.
      values.rules = numbered(input.rules, spec.rules) || '없음';
      values.doc = read(input.doc, spec.doc);
      values.weekday = '일월화수목금토'[new Date(today + 'T00:00:00Z').getUTCDay()] + '요일';
    }
  } else {
    if (Object.hasOwn(input, 'rows')) invalid();
    values.doc = read(input.doc, spec.doc);
  }
  // 치환 함수로 한 번만 지나가야 재료 안의 달러 기호와 중괄호가 그대로 남는다.
  const fill = template => template.replace(/\{\{(today|weekday|store|rows|rules|doc)\}\}/g, (_, k) => values[k]);
  return { ...job, system: fill(job.system), user: fill(job.user) };
}
