// PULSE 캐스팅북에서 고객 앱으로 공개 선택지와 라벨만 투영한다.
// 기본값은 비교다. --실행은 권리 원장과 명단이 일치할 때 앱 자료 파일 하나만 바꾼다.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parse } from 'acorn';
import { checkRosterSync, validateLedger } from './lib/인물권리원장규칙.mjs';

const app = fileURLToPath(new URL('../docs/마케팅/온라인마케팅지도/engagement/company/public/pulse-app/casting-catalog.mjs', import.meta.url));
const book = new URL('../docs/마케팅/PULSE_AI모델_캐스팅_20260930/', import.meta.url);

export function inputs() {
  const read = name => JSON.parse(fs.readFileSync(new URL(name + '.json', book), 'utf8'));
  return { catalog: read('catalog'), roster: read('roster-v2'), ledger: read('ip-rights-ledger') };
}

function check(condition, detail) {
  if (!condition) throw Error('PULSE 자료 불일치 ' + detail);
}

// 앱 표기 생성은 카본 구현. 문법 해석은 저장소의 Acorn을 사용한다.
function formatIds(ids) {
  if (!Array.isArray(ids) || ids.length === 0) throw new Error('Invalid ids');
  const seen = new Set();
  const out = [];
  for (const id of ids) {
    if (typeof id !== 'string' || !/^[FM]\d{2}$/.test(id) || seen.has(id)) throw new Error('Invalid id');
    seen.add(id);
    out.push(`'${id}'`);
  }
  return `[${out.join(', ')}]`;
}

function labelText(row, slug) {
  const BS = String.fromCharCode(92);
  const SQ = String.fromCharCode(39);
  function validateCleanText(val) {
    if (typeof val !== 'string' || val.length === 0) {
      throw new Error('Expected non-empty string');
    }
    for (let idx = 0; idx < val.length; idx++) {
      const c = val.charCodeAt(idx);
      if (c <= 0x1f || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029) {
        throw new Error('Control character or newline is not allowed');
      }
    }
  }

  function formatQuoted(val) {
    validateCleanText(val);
    return SQ + val.split(BS).join(BS + BS).split(SQ).join(BS + SQ) + SQ;
  }

  function formatK(val) {
    return 'k(' + formatQuoted(val) + ')';
  }

  const nextHair = '[' + row.hair.map(formatK).join(', ') + ']';
  const nextPhotos =
    'photos(' +
    formatQuoted(slug) +
    ', [' +
    row.looks.map(formatK).join(', ') +
    '], ' +
    formatK(row.scene) +
    ')';

  return { nextHair, nextPhotos };
}

function field(model, key) {
  check(model?.type === 'ObjectExpression' && model.properties.every(p =>
    p.type === 'Property' && p.kind === 'init' && !p.computed && !p.method), key);
  const fields = model.properties.filter(p => (p.key.name ?? p.key.value) === key);
  check(fields.length === 1, key);
  return fields[0].value;
}

export function project(source, { catalog, roster, ledger }) {
  check(validateLedger(ledger).ok && checkRosterSync(ledger, catalog, roster).ok, '권리 원장');
  const models = new Map(roster.models.map(r => [r.code, r]));
  const groups = new Map(catalog.groups.map(g => [g.id, g.members.filter(r => !r.retired).map(r => r.code)]));
  const solos = catalog.solos.filter(r => !r.retired).map(r => r.code);
  const active = [...groups.values()].flat().concat(solos);
  check(active.length === new Set(active).size && active.every(id =>
    models.has(id) && ledger.entries.some(e => e.id === id && e.status === 'active' && id !== 'M03')), '현역');
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module' });
  function array(name) {
    const decl = ast.body.filter(n => n.type === 'ExportNamedDeclaration')
      .flatMap(n => n.declaration?.declarations || []).find(v => v.id.name === name);
    const call = decl?.init;
    check(call?.callee?.object?.name === 'Object' && call.callee.property?.name === 'freeze' &&
      call.arguments.length === 1 && call.arguments[0].type === 'ArrayExpression', name);
    return call.arguments[0];
  }
  const edits = [];
  function replace(node, text) { edits.push({ start:node.start, end:node.end, text }); }
  for (const team of array('IDOL_TEAMS').elements) {
    const id = field(team, 'id').value;
    check(groups.has(id), id);
    replace(field(team, 'members'), formatIds(groups.get(id)));
    groups.delete(id);
  }
  check(groups.size === 0, '팀');
  replace(array('SOLO_MODEL_IDS'), formatIds(solos));
  for (const model of array('CASTING_MODELS').elements) {
    const id = field(model, 'id').value;
    check(models.has(id), id);
    const current = models.get(id);
    models.delete(id);
    const row = { hair: current.hair.map(h => h.label), looks: current.looks.map(l => l.label),
      scene: catalog.models[id].shotLabels.context };
    const hair = field(model, 'hairLabels'), photos = field(model, 'photos');
    const slug = photos.arguments?.[0]?.value;
    const labels = node => node?.type === 'ArrayExpression' && node.elements.every(n =>
      n?.callee?.name === 'k' && n.arguments.length === 1 && typeof n.arguments[0]?.value === 'string');
    check(photos.callee?.name === 'photos' && photos.arguments.length === 3 && slug === id.toLowerCase() &&
      labels(hair) && labels(photos.arguments[1]) && photos.arguments[2]?.callee?.name === 'k', id);
    check(row.hair.length === hair.elements.length && row.looks.length === photos.arguments[1].elements.length, id);
    const { nextHair, nextPhotos } = labelText(row, slug);
    replace(hair, nextHair);
    replace(photos, nextPhotos);
  }
  check(models.size === 0, '등록 누락');
  for (const e of edits.sort((a,b) => b.start - a.start)) {
    source = source.slice(0, e.start) + e.text + source.slice(e.end);
  }
  return source;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== '--실행')) throw Error('허용 인수는 --실행 하나입니다.');
  check(fs.lstatSync(app).isFile(), '앱 파일');
  const original = fs.readFileSync(app, 'utf8');
  const updated = project(original, inputs());
  if (updated === original) console.log('캐스팅북과 앱이 일치합니다.');
  else if (!args.length) { console.error('앱의 선택지나 라벨을 갱신해야 합니다.'); process.exitCode = 1; }
  else {
    const tmp = app + '.' + randomUUID() + '.tmp';
    fs.writeFileSync(tmp, updated, { flag:'wx' });
    try {
      check(project(updated, inputs()) === updated && fs.readFileSync(app, 'utf8') === original, '동시 변경');
      fs.renameSync(tmp, app);
      console.log('앱의 선택지와 라벨을 갱신했습니다.');
    } finally { fs.rmSync(tmp, { force: true }); }
  }
}
