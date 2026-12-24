#!/usr/bin/env node
/**
 * 클라우드 런 배포 — gcloud CLI 없이 Google REST API만으로 서울 Cloud Run(asia-northeast3, synk-id-unmet23)에
 * 솔리오·지니·PATH 대외 API 서비스를 Scale-to-zero(유휴 0원)로 원클릭 빌드·배포·관리한다.
 *
 * 사용법:
 *   node tools/클라우드런배포.mjs 목록
 *   node tools/클라우드런배포.mjs 상태 <서비스명>
 *   node tools/클라우드런배포.mjs 배포 <서비스명> --소스 <폴더> [--포트 8080] [--메모리 512Mi] [--CPU 1] [--최소인스턴스 0] [--최대인스턴스 5] [--공개] [--환경변수 KEY=VAL] [--미리보기] [--되돌림풀기 <판 이름>]
 *       손님이 어느 판에 묶여 있으면(되돌리기를 했거나 누가 콘솔에서 묶었거나) 짓기 전에 멈춘다. 되돌린 까닭을 모르는 배포가 같은 문제를 다시 내보내지 않게 하려는 것이다.
 *       그 문제를 고친 판이면 멈출 때 알려 준 판 이름으로 --되돌림풀기 <판 이름>을 붙인다. 새 판이 다 뜬 뒤에 손님을 옮기므로, 새 판이 못 뜨면 손님은 묶여 있던 판에 그대로 있다.
 *   node tools/클라우드런배포.mjs 삭제 <서비스명> --확인
 *   node tools/클라우드런배포.mjs 되돌리기 <서비스명> [--판 <리비전>] [--지금 <리비전>] [--확인]
 *       트래픽을 바로 앞에 손님을 받던 판으로 옮긴다. 새로 짓지 않아 몇 초면 끝난다. --확인이 없으면 어느 판으로 가는지와 실행할 한 줄만 보인다.
 *       앞 판은 배포할 때 새 판에 적어 둔 기록으로만 안다. 기록이 없는 판(2026-12-24 전에 낸 것)이면 고를 판을 보이고 --판을 받는다.
 *       --지금을 주면 그 판이 트래픽을 모두 받고 있을 때만 옮긴다. 그사이 나간 다른 배포를 덮지 않는다. 여러 판에 나눠 둔 서비스는 옮기지 않는다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const PROJECT = 'synk-id-unmet23';
export const REGION = 'asia-northeast3';
export const AR_REPO = 'synk-services';
export const BUILD_BUCKET = `${PROJECT}-cloudbuild`;
const SERVICE_NAME_RE = /^[a-z][a-z0-9-]{1,48}[a-z0-9]$/;
const ENV_KEY_RE = /^[A-Z][A-Z0-9_]{0,63}$/;
const MEMORY_RE = /^(?:256Mi|512Mi|1Gi|2Gi|4Gi)$/;
const CPU_RE = /^(?:1|2|4)$/;
const MEMORY_MIB = { '256Mi': 256, '512Mi': 512, '1Gi': 1024, '2Gi': 2048, '4Gi': 4096 };
// Cloud Run 공식 CPU-메모리 최소 조합: 1 vCPU ≥ 256Mi, 2 vCPU ≥ 512Mi, 4 vCPU ≥ 2Gi
const MIN_MEMORY_MIB_BY_CPU = { '1': 256, '2': 512, '4': 2048 };

export function validateServiceName(name) {
  const s = String(name || '').trim();
  if (!SERVICE_NAME_RE.test(s)) {
    throw new Error(`유효하지 않은 Cloud Run 서비스명이다(소문자·숫자·하이픈 3~50자): ${name}`);
  }
  return s;
}

export function parseEnvEntries(rawList) {
  const out = [];
  const seen = new Set();
  for (const item of rawList || []) {
    const idx = String(item).indexOf('=');
    if (idx <= 0) throw new Error('환경변수는 KEY=VALUE 형식이어야 한다');
    const name = item.slice(0, idx).trim();
    const value = item.slice(idx + 1);
    if (!ENV_KEY_RE.test(name)) throw new Error(`유효하지 않은 환경변수 이름이다: ${name}`);
    if (seen.has(name)) throw new Error(`중복된 환경변수 이름이다: ${name}`);
    seen.add(name);
    out.push({ name, value });
  }
  return out;
}

const HARD_SECRET_SEGMENT_RE = /^(?:\.git|node_modules|\.tmp|secrets|\.env(?:\..+)?|.*\.(?:key|pem|p12|pfx)|.*(?:service-account|credentials).*\.json)$/i;

function dockerIgnorePatternToRegex(pattern) {
  let p = String(pattern || '').trim().replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
  if (!p || p.includes('..') || p.includes('\0')) return null;
  let re = '^';
  for (let i = 0; i < p.length; i++) {
    const ch = p[i];
    if (ch === '*' && p[i + 1] === '*') {
      if (p[i + 2] === '/') { re += '(?:.*/)?'; i += 2; }
      else { re += '.*'; i += 1; }
    } else if (ch === '*') {
      re += '[^/]*';
    } else if (ch === '?') {
      re += '[^/]';
    } else {
      re += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  re += '(?:/.*)?$';
  return new RegExp(re);
}

/**
 * Docker 공식 규칙(Dockerfile.dockerignore > .dockerignore, 순차 매칭 + ! 부정 재포함,
 * Dockerfile/ignore 파일 항상 보존, 비밀 파일 하드 차단)에 따라 실제 업로드할 상대 파일 목록을 선별한다.
 */
export function collectBuildSourceFiles(sourceDir) {
  const absRoot = path.resolve(sourceDir);
  const dockerSpecific = path.join(absRoot, 'Dockerfile.dockerignore');
  const genericIgnore = path.join(absRoot, '.dockerignore');
  const ignorePath = fs.existsSync(dockerSpecific) ? dockerSpecific : genericIgnore;
  const rules = [];
  if (fs.existsSync(ignorePath)) {
    for (const raw of fs.readFileSync(ignorePath, 'utf8').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const negate = line.startsWith('!');
      const body = negate ? line.slice(1).trim() : line;
      const rx = dockerIgnorePatternToRegex(body);
      if (rx) rules.push({ negate, rx });
    }
  }
  const files = [];
  function walk(curDir, relDir) {
    for (const ent of fs.readdirSync(curDir, { withFileTypes: true })) {
      const rel = relDir ? `${relDir}/${ent.name}` : ent.name;
      if (HARD_SECRET_SEGMENT_RE.test(ent.name)) continue;
      if (ent.isSymbolicLink()) continue;
      if (ent.isDirectory()) {
        // 하위 파일에 ! 재포함 규칙이 걸릴 수 있으므로, 하드 비밀 폴더 외에는 디렉터리 내부까지 평가한다.
        walk(path.join(curDir, ent.name), rel);
      } else if (ent.isFile()) {
        const alwaysKeep = /^(?:Dockerfile|Dockerfile\.dockerignore|\.dockerignore)$/i.test(rel);
        let excluded = false;
        if (!alwaysKeep) {
          for (const rule of rules) {
            if (rule.rx.test(rel)) excluded = !rule.negate;
          }
        }
        if (!excluded) files.push(rel);
      }
    }
  }
  walk(absRoot, '');
  return files.sort();
}

export function buildSourceExcludes(sourceDir = null) {
  const base = [
    '--exclude=node_modules',
    '--exclude=.git',
    '--exclude=.env',
    '--exclude=.env.*',
    '--exclude=*.key',
    '--exclude=*.pem',
    '--exclude=*.p12',
    '--exclude=*.pfx',
    '--exclude=secrets',
    '--exclude=*service-account*.json',
    '--exclude=*credentials*.json',
    '--exclude=.tmp',
  ];
  if (sourceDir) {
    const dockerSpecific = path.join(sourceDir, 'Dockerfile.dockerignore');
    const genericIgnore = path.join(sourceDir, '.dockerignore');
    const ignorePath = fs.existsSync(dockerSpecific) ? dockerSpecific : genericIgnore;
    if (fs.existsSync(ignorePath)) {
      const lines = fs.readFileSync(ignorePath, 'utf8').split(/\r?\n/).map((l) => l.trim());
      const hasNegation = lines.some((l) => l.startsWith('!'));
      if (!hasNegation) {
        const seen = new Set(base);
        for (const line of lines) {
          if (!line || line.startsWith('#')) continue;
          const cleaned = line.replace(/^\/+/, './').replace(/\/+$/, '');
          if (!cleaned || cleaned === '*' || cleaned === '.' || cleaned === './*' || cleaned.includes('..') || cleaned.includes('\0')) continue;
          if (/^(?:\.\/)?(?:Dockerfile|Dockerfile\.dockerignore|\.dockerignore)$/i.test(cleaned)) continue;
          const flag = `--exclude=${cleaned}`;
          if (!seen.has(flag)) {
            seen.add(flag);
            base.push(flag);
          }
        }
      }
    }
  }
  return base;
}

export function buildServiceSpec({ image, port = 8080, memory = '512Mi', cpu = '1', minInstances = 0, maxInstances = 5, env = [] }) {
  if (!MEMORY_RE.test(String(memory))) throw new Error(`허용되지 않는 메모리 값: ${memory}`);
  if (!CPU_RE.test(String(cpu))) throw new Error(`허용되지 않는 CPU 값: ${cpu}`);
  if (MEMORY_MIB[String(memory)] < MIN_MEMORY_MIB_BY_CPU[String(cpu)]) {
    throw new Error(`Cloud Run CPU ${cpu}에는 최소 ${MIN_MEMORY_MIB_BY_CPU[String(cpu)]}Mi 메모리가 필요하다(현재: ${memory})`);
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`포트 오류: ${port}`);
  if (!Number.isInteger(minInstances) || minInstances < 0 || minInstances > 2) throw new Error('최소 인스턴스는 0~2 사이만 허용한다(비용 보호)');
  if (!Number.isInteger(maxInstances) || maxInstances < 1 || maxInstances > 20 || maxInstances < minInstances) {
    throw new Error('최대 인스턴스는 1~20 사이이며 최소 이상이어야 한다(비용 보호)');
  }
  return {
    ingress: 'INGRESS_TRAFFIC_ALL',
    scaling: { minInstanceCount: minInstances, maxInstanceCount: maxInstances },
    template: {
      scaling: { minInstanceCount: minInstances, maxInstanceCount: maxInstances },
      maxInstanceRequestConcurrency: 80,
      timeout: '60s',
      containers: [{
        image,
        ports: [{ containerPort: port }],
        resources: {
          limits: { cpu: String(cpu), memory: String(memory) },
          cpuIdle: true,
        },
        ...(env.length ? { env } : {}),
      }],
    },
  };
}

export function mergeExistingServiceSpec(existingSvc, newSpec, { replaceEnv = false, explicit = {} } = {}) {
  if (!existingSvc || typeof existingSvc !== 'object') return newSpec;
  const exTpl = existingSvc.template || {};
  const exContainers = Array.isArray(exTpl.containers) ? exTpl.containers : [];
  // 사이드카가 0번이고 포트 노출 컨테이너가 뒤에 있는 경우 포트 노출 컨테이너를 주 컨테이너로 선택한다.
  const primaryIdx = exContainers.length > 1
    ? Math.max(0, exContainers.findIndex((c) => Array.isArray(c?.ports) && c.ports.length > 0))
    : 0;
  const exContainer = exContainers[primaryIdx] || {};
  const newContainer = newSpec.template.containers[0];

  let mergedEnv = [];
  if (replaceEnv) {
    mergedEnv = [...(newContainer.env || [])];
  } else {
    const byName = new Map();
    for (const item of exContainer.env || []) {
      if (item && item.name) byName.set(item.name, item);
    }
    for (const item of newContainer.env || []) {
      if (item && item.name) byName.set(item.name, item);
    }
    mergedEnv = [...byName.values()];
  }

  const exLimits = exContainer.resources?.limits || {};
  const newLimits = newContainer.resources?.limits || {};
  const mergedCpu = explicit.cpu ? newLimits.cpu : (exLimits.cpu || newLimits.cpu);
  const mergedMemory = explicit.memory ? newLimits.memory : (exLimits.memory || newLimits.memory);
  if (MEMORY_MIB[String(mergedMemory)] && MIN_MEMORY_MIB_BY_CPU[String(mergedCpu)] && MEMORY_MIB[String(mergedMemory)] < MIN_MEMORY_MIB_BY_CPU[String(mergedCpu)]) {
    throw new Error(`Cloud Run CPU ${mergedCpu}에는 최소 ${MIN_MEMORY_MIB_BY_CPU[String(mergedCpu)]}Mi 메모리가 필요하다(병합 결과: ${mergedMemory})`);
  }

  const mergedPorts = explicit.port
    ? newContainer.ports
    : (Array.isArray(exContainer.ports) && exContainer.ports.length ? exContainer.ports : newContainer.ports);

  const mergedResources = {
    ...(exContainer.resources || {}),
    limits: { ...exLimits, cpu: String(mergedCpu), memory: String(mergedMemory) },
    cpuIdle: typeof exContainer.resources?.cpuIdle === 'boolean' ? exContainer.resources.cpuIdle : newContainer.resources.cpuIdle,
  };

  const mergedContainer = {
    ...exContainer,
    ...newContainer,
    ports: mergedPorts,
    resources: mergedResources,
    ...(mergedEnv.length ? { env: mergedEnv } : {}),
  };
  if (!mergedEnv.length) delete mergedContainer.env;

  // 서비스 전체 scaling과 리비전 template.scaling을 섞지 않고 각자 독립 보존한다.
  const exTplScaling = exTpl.scaling || {};
  const mergedTplScaling = {
    ...exTplScaling,
    minInstanceCount: explicit.minInstances
      ? newSpec.template.scaling.minInstanceCount
      : (Number.isInteger(exTplScaling.minInstanceCount) ? exTplScaling.minInstanceCount : newSpec.template.scaling.minInstanceCount),
    maxInstanceCount: explicit.maxInstances
      ? newSpec.template.scaling.maxInstanceCount
      : (Number.isInteger(exTplScaling.maxInstanceCount) ? exTplScaling.maxInstanceCount : newSpec.template.scaling.maxInstanceCount),
  };
  const exSvcScaling = existingSvc.scaling || {};
  const mergedSvcScaling = {
    ...exSvcScaling,
    ...(explicit.minInstances ? { minInstanceCount: newSpec.scaling.minInstanceCount } : {}),
    ...(explicit.maxInstances ? { maxInstanceCount: newSpec.scaling.maxInstanceCount } : {}),
  };

  const mergedContainers = exContainers.length
    ? exContainers.map((c, idx) => (idx === primaryIdx ? mergedContainer : c))
    : [mergedContainer];
  const { revision: _ignoredRevision, ...preservedTpl } = exTpl;
  const mergedTemplate = {
    ...preservedTpl,
    scaling: mergedTplScaling,
    containers: mergedContainers,
  };

  return {
    ...(existingSvc.etag ? { etag: existingSvc.etag } : {}),
    ingress: existingSvc.ingress || newSpec.ingress,
    ...(Object.keys(mergedSvcScaling).length ? { scaling: mergedSvcScaling } : {}),
    template: mergedTemplate,
  };
}

const revisionName = (name) => String(name || '').split('/').pop();
const PIN_REVISION = 'TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION';
const FOLLOW_LATEST = 'TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST';

const PREV_NOTE = 'synk.im/prev-revision'; // 판에 적는다: 이 판을 낼 때 손님을 받던 판

/** 지금 손님을 받는 판들 → [{ revision, percent }] */
const servingRevisions = (service) => (service?.trafficStatuses || []).filter((t) => Number(t.percent) > 0).map((t) => ({ revision: revisionName(t.revision || service.latestReadyRevision), percent: t.percent }));

/** 지금 손님을 모두 받는 판 하나의 이름. 여러 판에 나뉘어 있으면 누가 일부러 나눈 것이라 까닭을 말하고 멈춘다. */
export function currentRevision(service, expected = null) {
  if (service?.reconciling) throw new Error('구글이 앞의 변경을 아직 적용하는 중이라 손님이 어느 판에 있는지 알 수 없다. 잠깐 뒤에 다시 한다');
  const serving = servingRevisions(service), names = [...new Set(serving.map((t) => t.revision))];
  if (names.length > 1) throw new Error(`손님이 여러 판에 나뉘어 있다(${serving.map((t) => `${t.revision} ${t.percent}%`).join(', ')}). 일부러 나눈 배분을 없애지 않게 옮기지 않는다`);
  if (!names[0]) throw new Error('지금 트래픽을 받는 판을 못 찾았다');
  if (expected && revisionName(expected) !== names[0]) throw new Error(`준비할 때는 ${revisionName(expected)}이었는데 지금은 ${names[0]}이 트래픽을 받는다. 그사이 다른 배포가 나갔으니 옮기지 않는다`);
  return names[0];
}

/** 시험용 주소(tag)가 달린 배분. 트래픽을 한 판으로 모을 때 주소는 남기고 손님만 받지 않게 한다. */
export const keepTagged = (service) => (service?.traffic || []).filter((t) => t.tag).map((t) => ({ ...t, percent: 0 }));

/** 새 판을 내기 전에 손님이 어디 있는지 본다 → { prev: 지금 손님을 모두 받는 판이나 null, pinned: 손님이 묶여 있는 판들. 새 판이 저절로 손님을 받을 자리면 비어 있다 }
 *  일부만 묶여 있어도 묶인 것이다. 새 판을 내도 그만큼의 손님은 옛 판에 남는다.
 *  만든 때로 앞 판을 짐작하지 않는다. A에서 B로, 다시 A로 되돌린 뒤 C를 냈으면 C의 앞 판은 B가 아니라 A다. */
export function planDeployTraffic(service) {
  let prev = null;
  try { prev = currentRevision(service); } catch { /* 나뉘어 있으면 적지 않는다. 되돌릴 때 고르게 한다 */ }
  return { prev, pinned: [...new Set((service?.traffic || []).filter((t) => Number(t.percent) > 0 && t.type !== FOLLOW_LATEST).map((t) => revisionName(t.revision)))].sort() };
}

/** 서비스의 맨 위 판이 이 이미지로 도나. 사이드카가 앞에 있는 서비스는 0번 컨테이너가 내 것이 아니다. */
const runsImage = (service, image) => (service?.template?.containers || []).some((c) => c.image === image);

/** 손님을 모두 한쪽으로 옮긴다. to는 어느 판에 묶을지(PIN_REVISION과 판 이름), 늘 최신 판을 따르게 할지(FOLLOW_LATEST)다. */
async function moveTraffic(call, url, service, to) {
  // etag를 함께 보내면, 읽은 뒤에 누가 서비스를 바꿨을 때 구글이 거절한다
  const r = await call('PATCH', `${url}?updateMask=traffic`, { ...(service.etag && { etag: service.etag }), traffic: [{ ...to, percent: 100 }, ...keepTagged(service)] });
  if (!r.ok) throw new Error(`손님을 옮기지 못했다(${r.status}): ${JSON.stringify(r.j).slice(0, 400)}`);
  if (r.j?.name) await waitLro(`https://run.googleapis.com/v2/${r.j.name}`, 180000);
}

/** 되돌아갈 판을 정한다. read(경로)는 서비스 아래의 것을 읽어 { ok, status, j }를 준다 → { service, current, target, targetCreated } */
export async function planRollback(read, { revision = null, current: expected = null } = {}) {
  const get = async (what, path) => { const r = await read(path); if (!r.ok) throw new Error(`${what} 조회 실패(${r.status}): ${JSON.stringify(r.j).slice(0, 200)}`); return r.j; };
  const isReady = (r) => (r.conditions || []).some((c) => c.type === 'Ready' && c.state === 'CONDITION_SUCCEEDED');
  const service = await get('서비스', ''), current = currentRevision(service, expected);
  const target = revisionName(revision || (await get('지금 판', `/revisions/${current}`)).annotations?.[PREV_NOTE]);
  if (!target) {
    const list = ((await get('판 목록', '/revisions?pageSize=50')).revisions || []).filter((r) => isReady(r) && revisionName(r.name) !== current).sort((a, b) => Date.parse(b.createTime) - Date.parse(a.createTime));
    throw new Error(`${current}에는 그 전에 어느 판이 손님을 받았는지 적혀 있지 않다. 돌아갈 판을 --판으로 고른다\n${list.slice(0, 6).map((r) => `  ${revisionName(r.name)} (${r.createTime})`).join('\n') || '  (고를 수 있는 판이 없다)'}`);
  }
  if (target === current) throw new Error(`이미 ${target}이 트래픽을 받고 있다`);
  const found = await get(`돌아갈 판 ${target}`, `/revisions/${target}`);
  if (!isReady(found)) throw new Error(`정상으로 뜬 판이 아니라 돌아갈 수 없다: ${target}`);
  return { service, current, target, targetCreated: found.createTime };
}

export function parseArgs(argv) {
  const cmd = argv[0];
  if (!['목록', '상태', '배포', '삭제', '되돌리기'].includes(cmd)) {
    throw new Error('사용법: node tools/클라우드런배포.mjs <목록|상태|배포|삭제|되돌리기> ...');
  }
  const opt = {
    cmd,
    service: null,
    source: null,
    port: 8080,
    memory: '512Mi',
    cpu: '1',
    minInstances: 0,
    maxInstances: 5,
    explicit: {
      port: false,
      memory: false,
      cpu: false,
      minInstances: false,
      maxInstances: false,
    },
    isPublic: false,
    makePrivate: false,
    replaceEnv: false,
    skipHealth: false,
    preview: false,
    releasePin: null,
    confirm: false,
    revision: null,
    current: null,
    rawEnv: [],
  };
  let i = 1;
  if (cmd !== '목록') {
    opt.service = validateServiceName(argv[1]);
    i = 2;
  }
  for (; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} 뒤에 값이 없다`);
      return argv[++i];
    };
    if (cmd === '되돌리기' && !['--판', '--지금', '--미리보기', '--확인'].includes(a)) throw new Error(`되돌리기가 쓰지 않는 인자다: ${a}`);
    if (a === '--소스') opt.source = path.resolve(val());
    else if (a === '--포트') { opt.port = Number(val()); opt.explicit.port = true; }
    else if (a === '--메모리') { opt.memory = val(); opt.explicit.memory = true; }
    else if (a === '--CPU') { opt.cpu = val(); opt.explicit.cpu = true; }
    else if (a === '--최소인스턴스') { opt.minInstances = Number(val()); opt.explicit.minInstances = true; }
    else if (a === '--최대인스턴스') { opt.maxInstances = Number(val()); opt.explicit.maxInstances = true; }
    else if (a === '--공개') opt.isPublic = true;
    else if (a === '--비공개') opt.makePrivate = true;
    else if (a === '--환경변수초기화') opt.replaceEnv = true;
    else if (a === '--헬스건너뛰기') opt.skipHealth = true;
    else if (a === '--미리보기') opt.preview = true;
    else if (a === '--되돌림풀기' && cmd === '배포') opt.releasePin = val();
    else if (a === '--확인') opt.confirm = true;
    else if (a === '--판' && cmd === '되돌리기') opt.revision = validateServiceName(val());
    else if (a === '--지금' && cmd === '되돌리기') opt.current = validateServiceName(val());
    else if (a === '--환경변수') opt.rawEnv.push(val());
    else throw new Error(`알 수 없는 인자: ${a}`);
  }
  if (opt.isPublic && opt.makePrivate) throw new Error('--공개와 --비공개는 동시에 지정할 수 없다');
  if (cmd === '되돌리기' && opt.preview && opt.confirm) throw new Error('되돌리기에 --미리보기와 --확인을 함께 줄 수 없다. --확인을 빼면 미리 보기다');
  opt.env = parseEnvEntries(opt.rawEnv);
  if (cmd === '배포' && !opt.source) throw new Error('배포에는 --소스 <폴더>가 필요하다');
  if (cmd === '삭제' && !opt.confirm && !opt.preview) throw new Error('삭제에는 --확인 플래그가 필요하다');
  return opt;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 아침 점검의 상담 읽기(tools/lib/상담묶음.mjs)도 이 토큰을 쓴다. */
export async function getAccessToken() {
  const credPath = path.join(os.homedir(), '.clasprc.json');
  const j = JSON.parse(fs.readFileSync(credPath, 'utf8'));
  const t = (j.tokens && j.tokens.default) || j;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: t.client_id,
      client_secret: t.client_secret,
      refresh_token: t.refresh_token,
      grant_type: 'refresh_token',
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const d = await r.json().catch(() => ({}));
  if (!d.access_token) throw new Error(`unmet23 OAuth 토큰 갱신 실패(${r.status})`);
  return d.access_token;
}

async function api(method, url, body, extraHeaders = {}) {
  const tok = await getAccessToken();
  const isBin = body instanceof Uint8Array || Buffer.isBuffer(body);
  const r = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${tok}`,
      'x-goog-user-project': PROJECT,
      ...(body && !isBin ? { 'Content-Type': 'application/json' } : {}),
      ...extraHeaders,
    },
    body: isBin ? body : body ? JSON.stringify(body) : undefined,
  });
  const txt = await r.text();
  let j = null;
  try { j = txt ? JSON.parse(txt) : null; } catch { j = { raw: txt.slice(0, 300) }; }
  return { ok: r.ok, status: r.status, j };
}

async function waitLro(opUrl, timeoutMs = 600000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const r = await api('GET', opUrl);
    if (!r.ok && r.status >= 400 && r.status < 500 && r.status !== 429) {
      throw new Error(`작업 상태 조회 실패(${r.status}): ${JSON.stringify(r.j).slice(0, 300)}`);
    }
    if (r.ok && r.j?.done) {
      if (r.j.error) throw new Error(`작업 실패: ${JSON.stringify(r.j.error).slice(0, 500)}`);
      return r.j;
    }
    await sleep(4000);
  }
  throw new Error(`작업 시간 초과: ${opUrl}`);
}

async function waitBuild(buildId, timeoutMs = 600000) {
  const url = `https://cloudbuild.googleapis.com/v1/projects/${PROJECT}/locations/${REGION}/builds/${encodeURIComponent(buildId)}`;
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const r = await api('GET', url);
    if (!r.ok && r.status >= 400 && r.status < 500 && r.status !== 429) {
      throw new Error(`빌드 조회 실패(${r.status}): ${JSON.stringify(r.j).slice(0, 300)}`);
    }
    const st = r.j?.status;
    if (st === 'SUCCESS') return r.j;
    if (['FAILURE', 'INTERNAL_ERROR', 'TIMEOUT', 'CANCELLED', 'EXPIRED'].includes(st)) {
      throw new Error(`Cloud Build 실패(${st}): ${r.j?.statusDetail || ''}`);
    }
    await sleep(4000);
  }
  throw new Error(`Cloud Build 시간 초과: ${buildId}`);
}

async function ensureBuildBucket() {
  const g = await api('GET', `https://storage.googleapis.com/storage/v1/b/${BUILD_BUCKET}`);
  if (g.ok) {
    const ownedList = await api('GET', `https://storage.googleapis.com/storage/v1/b?project=${PROJECT}&prefix=${encodeURIComponent(BUILD_BUCKET)}`);
    if (!ownedList.ok) {
      throw new Error(`프로젝트 버킷 소유 검증 실패(${ownedList.status}): ${JSON.stringify(ownedList.j).slice(0, 200)}`);
    }
    const owned = (ownedList.j?.items || []).find((b) => b.name === BUILD_BUCKET);
    if (!owned) {
      throw new Error(`빌드 버킷(${BUILD_BUCKET})이 현재 프로젝트(${PROJECT}) 소유가 아니다 — 소스를 올리지 않는다`);
    }
    const pap = g.j?.iamConfiguration?.publicAccessPrevention;
    const ubla = g.j?.iamConfiguration?.uniformBucketLevelAccess?.enabled;
    if (pap !== 'enforced' || ubla !== true) {
      throw new Error(`빌드 버킷(${BUILD_BUCKET}) 보안 정책이 안전하지 않다(publicAccessPrevention=${pap}, uniformBucketLevelAccess=${ubla}) — 소스를 올리지 않는다`);
    }
    return;
  }
  if (g.status !== 404) throw new Error(`빌드 버킷 조회 실패(${g.status})`);
  const c = await api('POST', `https://storage.googleapis.com/storage/v1/b?project=${PROJECT}`, {
    name: BUILD_BUCKET,
    location: REGION.toUpperCase(),
    storageClass: 'STANDARD',
    iamConfiguration: { uniformBucketLevelAccess: { enabled: true }, publicAccessPrevention: 'enforced' },
    lifecycle: { rule: [{ action: { type: 'Delete' }, condition: { age: 7 } }] },
  });
  if (!c.ok) throw new Error(`빌드 버킷 생성 실패(${c.status}): ${JSON.stringify(c.j).slice(0, 300)}`);
}

async function buildAndPushImage(service, sourceDir) {
  if (!fs.existsSync(path.join(sourceDir, 'Dockerfile'))) {
    throw new Error(`소스 폴더에 Dockerfile이 없다: ${sourceDir}`);
  }
  await ensureBuildBucket();
  // .dockerignore의 부정(!) 규칙과 하드 비밀 차단을 정확히 적용한 화이트리스트 스테이징 후 아카이브 생성
  const allowedFiles = collectBuildSourceFiles(sourceDir);
  const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cr-src-'));
  let tar;
  try {
    for (const rel of allowedFiles) {
      const src = path.join(sourceDir, rel);
      const dst = path.join(stageDir, rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      try { fs.linkSync(src, dst); } catch { fs.copyFileSync(src, dst); }
    }
    tar = spawnSync('tar', ['-czf', '-', '-C', stageDir, '.'], {
      maxBuffer: 256 * 1024 * 1024,
      timeout: 120000,
      windowsHide: true,
    });
  } finally {
    try { fs.rmSync(stageDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
  if (tar.status !== 0) throw new Error(`소스 압축 실패: ${String(tar.stderr || '').slice(0, 300)}`);
  const hash = crypto.createHash('sha256').update(tar.stdout).digest('hex').slice(0, 12);
  const tag = `${new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14)}-${hash}`;
  const objName = `sources/${service}-${tag}.tar.gz`;
  const up = await api(
    'POST',
    `https://storage.googleapis.com/upload/storage/v1/b/${BUILD_BUCKET}/o?uploadType=media&name=${encodeURIComponent(objName)}`,
    tar.stdout,
    { 'Content-Type': 'application/gzip' }
  );
  if (!up.ok) throw new Error(`소스 업로드 실패(${up.status}): ${JSON.stringify(up.j).slice(0, 300)}`);

  const image = `${REGION}-docker.pkg.dev/${PROJECT}/${AR_REPO}/${service}:${tag}`;
  console.error(`[클라우드런] Cloud Build 시작 → ${image}`);
  const buildReq = await api('POST', `https://cloudbuild.googleapis.com/v1/projects/${PROJECT}/locations/${REGION}/builds`, {
    source: { storageSource: { bucket: BUILD_BUCKET, object: objName } },
    steps: [{ name: 'gcr.io/cloud-builders/docker', args: ['build', '-t', image, '.'] }],
    images: [image],
    options: { logging: 'CLOUD_LOGGING_ONLY' },
  });
  if (!buildReq.ok) throw new Error(`Cloud Build 요청 실패(${buildReq.status}): ${JSON.stringify(buildReq.j).slice(0, 400)}`);
  const buildId = buildReq.j?.metadata?.build?.id;
  if (buildId) {
    await waitBuild(buildId, 600000);
  } else if (buildReq.j?.name) {
    await waitLro(`https://cloudbuild.googleapis.com/v1/${buildReq.j.name}`, 600000);
  }
  return image;
}

/** 새 판을 낸다 → 끝 코드. call과 build는 시험에서만 바꿔 끼운다. */
export async function deployService(opt, { call = api, build = buildAndPushImage } = {}) {
  const previewSpec = buildServiceSpec({
    image: `${REGION}-docker.pkg.dev/${PROJECT}/${AR_REPO}/${opt.service}:<build-tag>`,
    port: opt.port,
    memory: opt.memory,
    cpu: opt.cpu,
    minInstances: opt.minInstances,
    maxInstances: opt.maxInstances,
    env: opt.env.map((e) => ({ name: e.name, value: '<REDACTED>' })),
  });
  if (opt.preview) {
    console.log(JSON.stringify({
      mode: 'preview',
      project: PROJECT,
      region: REGION,
      service: opt.service,
      publicAccess: opt.isPublic,
      spec: previewSpec,
    }, null, 2));
    return 0;
  }

  const parent = `projects/${PROJECT}/locations/${REGION}`;
  const svcPath = `${parent}/services/${opt.service}`, svcUrl = `https://run.googleapis.com/v2/${svcPath}`;
  const readService = async () => {
    const r = await call('GET', svcUrl);
    if (!r.ok && r.status !== 404) throw new Error(`서비스 조회 실패(${r.status}): ${JSON.stringify(r.j).slice(0, 300)}`);
    const plan = planDeployTraffic(r.ok ? r.j : null), { pinned } = plan;
    // 어느 판에 묶인 것을 보고 푸는지까지 맞아야 한다. 그사이 다른 세션이 또 다른 판으로 되돌렸거나, 먼저 풀고 새 판을 냈으면 멈추고 다시 보게 한다
    if (!pinned.length && opt.releasePin) throw new Error(`손님이 묶여 있지 않은데 --되돌림풀기 ${opt.releasePin}을 받아 새 판을 내지 않았다. 그사이 다른 세션이 풀고 새 판을 냈을 수 있다. 지금 판을 보고, 그 위에 낼 것이면 --되돌림풀기를 빼고 다시 부른다: node tools/클라우드런배포.mjs 상태 ${opt.service}`);
    if (pinned.join() !== (opt.releasePin || '')) throw new Error(`손님이 ${pinned.join(', ')}에 묶여 있어 새 판을 내지 않았다. 문제가 생겨 되돌려 두었거나 누가 일부러 묶은 것이다. 그 문제를 고친 판이면 같은 명령에 --되돌림풀기 ${pinned.join()}을 붙인다`);
    return { ...r, ...plan };
  };
  await readService(); // 이미지를 짓느라 몇 분을 쓰기 전에 먼저 본다

  const image = await build(opt.service, opt.source);
  const spec = buildServiceSpec({
    image,
    port: opt.port,
    memory: opt.memory,
    cpu: opt.cpu,
    minInstances: opt.minInstances,
    maxInstances: opt.maxInstances,
    env: opt.env,
  });

  const exists = await readService(); // 짓는 사이에 누가 되돌렸거나 서비스를 바꿨을 수 있다

  // 기존 서비스 병합·조합 검증을 IAM 변경 전에 먼저 완료해 잘못된 사양으로 기존 IAM만 끊기는 사고를 막는다.
  const mergedSpec = exists.ok
    ? mergeExistingServiceSpec(exists.j, spec, { replaceEnv: opt.replaceEnv, explicit: opt.explicit })
    : null;

  // --비공개 재배포 시 새 리비전이 단 1초라도 익명 요청을 받지 않도록 PATCH 전에 먼저 allUsers를 제거한다.
  if (exists.ok && opt.makePrivate) {
    const preIam = await call('GET', `https://run.googleapis.com/v2/${svcPath}:getIamPolicy`);
    if (!preIam.ok) throw new Error(`사전 IAM 정책 조회 실패(${preIam.status}): ${JSON.stringify(preIam.j).slice(0, 300)}`);
    let preBindings = Array.isArray(preIam.j?.bindings) ? preIam.j.bindings.map((b) => ({ ...b, members: [...(b.members || [])] })) : [];
    const preInv = preBindings.find((b) => b.role === 'roles/run.invoker');
    if (preInv?.members?.includes('allUsers')) {
      preInv.members = preInv.members.filter((m) => m !== 'allUsers');
      preBindings = preBindings.filter((b) => b.members.length > 0);
      const preSet = await call('POST', `https://run.googleapis.com/v2/${svcPath}:setIamPolicy`, {
        policy: { ...preIam.j, bindings: preBindings },
      });
      if (!preSet.ok) throw new Error(`사전 비공개 전환 실패(${preSet.status}): ${JSON.stringify(preSet.j).slice(0, 300)}`);
    }
  }

  let op;
  if (exists.status === 404) {
    console.error(`[클라우드런] 새 서비스 생성: ${opt.service}`);
    const cr = await call('POST', `https://run.googleapis.com/v2/${parent}/services?serviceId=${opt.service}`, spec);
    if (!cr.ok) throw new Error(`서비스 생성 실패(${cr.status}): ${JSON.stringify(cr.j).slice(0, 400)}`);
    op = cr.j;
  } else {
    console.error(`[클라우드런] 기존 서비스 갱신(미지정 자원·스케일링·사이드카·환경변수·ingress 보존): ${opt.service}`);
    // 옛 판에서 물려받은 기록은 버리고, 지금 손님을 받는 판을 새로 적는다. 되돌리기가 이것으로 돌아갈 곳을 안다
    mergedSpec.template.annotations = { ...mergedSpec.template.annotations, [PREV_NOTE]: exists.prev || undefined };
    const mask = mergedSpec.scaling ? 'ingress,scaling,template' : 'ingress,template';
    const pa = await call('PATCH', `${svcUrl}?updateMask=${mask}`, mergedSpec);
    if (!pa.ok) throw new Error(`서비스 갱신 실패(${pa.status}): ${JSON.stringify(pa.j).slice(0, 400)}`);
    op = pa.j;
  }
  if (op?.name) await waitLro(`https://run.googleapis.com/v2/${op.name}`, 300000);
  // 손님과 공개 설정을 바꾸기 전에, 지금 맨 위에 있는 판이 내가 낸 것인지 본다. 남이 그사이 낸 판을 내 것으로 알고 열면 안 된다
  const now = await call('GET', svcUrl), made = revisionName(now.j?.latestCreatedRevision);
  if (!now.ok) throw new Error(`배포 후 서비스 조회 실패(${now.status}): ${JSON.stringify(now.j).slice(0, 300)}`);
  if (!runsImage(now.j, image)) throw new Error(`그사이 다른 세션이 새 판 ${made}을 또 내서, 손님 배분과 공개 설정은 건드리지 않고 멈췄다. 지금 상태를 본다: node tools/클라우드런배포.mjs 상태 ${opt.service}`);
  if (exists.pinned.length) {
    // 묶어 둔 손님은 새 판이 다 뜬 뒤에 옮긴다. 구글의 「최신 판」은 준비가 끝난 최신 판이라, 먼저 풀면 새 판이 뜨는 동안 손님이 되돌렸던 나쁜 판으로 간다
    if (revisionName(now.j.latestReadyRevision) !== made || planDeployTraffic(now.j).pinned.join() !== exists.pinned.join()) {
      throw new Error(`새 판 ${made}이 아직 준비되지 않았거나 그사이 누가 손님 배분을 바꿔, 손님을 옮기지 않았다. 살펴본 뒤 옮긴다: node tools/클라우드런배포.mjs 되돌리기 ${opt.service} --판 ${made}`);
    }
    console.error(`[클라우드런] 새 판이 떴다. ${exists.pinned.join(', ')}에 묶여 있던 손님을 새 판으로 옮긴다`);
    await moveTraffic(call, svcUrl, now.j, { type: FOLLOW_LATEST });
  }

  const iam = await call('GET', `https://run.googleapis.com/v2/${svcPath}:getIamPolicy`);
  if (!iam.ok) throw new Error(`IAM 정책 조회 실패(${iam.status}): ${JSON.stringify(iam.j).slice(0, 300)}`);
  let bindings = Array.isArray(iam.j?.bindings) ? iam.j.bindings.map((b) => ({ ...b, members: [...(b.members || [])] })) : [];
  let iamChanged = false;
  if (opt.isPublic) {
    const inv = bindings.find((b) => b.role === 'roles/run.invoker');
    if (!inv?.members?.includes('allUsers')) {
      if (inv) inv.members.push('allUsers');
      else bindings.push({ role: 'roles/run.invoker', members: ['allUsers'] });
      iamChanged = true;
    }
  } else if (opt.makePrivate) {
    const inv = bindings.find((b) => b.role === 'roles/run.invoker');
    if (inv?.members?.includes('allUsers')) {
      inv.members = inv.members.filter((m) => m !== 'allUsers');
      bindings = bindings.filter((b) => b.members.length > 0);
      iamChanged = true;
    }
  }
  if (iamChanged) {
    const set = await call('POST', `https://run.googleapis.com/v2/${svcPath}:setIamPolicy`, {
      policy: { ...iam.j, bindings },
    });
    if (!set.ok) throw new Error(`접근 권한 설정 실패(${set.status}): ${JSON.stringify(set.j).slice(0, 300)}`);
    bindings = Array.isArray(set.j?.bindings) ? set.j.bindings : bindings;
  }
  const allUsersBound = bindings.some((b) => b.role === 'roles/run.invoker' && Array.isArray(b.members) && b.members.includes('allUsers'));

  const finalSvc = await call('GET', svcUrl);
  if (!finalSvc.ok) throw new Error(`배포 후 서비스 조회 실패(${finalSvc.status}): ${JSON.stringify(finalSvc.j).slice(0, 300)}`);
  const uri = finalSvc.j?.uri || null;
  const latestReadyRevision = finalSvc.j?.latestReadyRevision?.split('/').pop() || null;
  const imageMatches = runsImage(finalSvc.j, image);
  const actualIngress = finalSvc.j?.ingress || 'INGRESS_TRAFFIC_ALL';
  const actualPublic = allUsersBound && actualIngress === 'INGRESS_TRAFFIC_ALL';
  const actualScaling = finalSvc.j?.template?.scaling || finalSvc.j?.scaling || { minInstanceCount: opt.minInstances, maxInstanceCount: opt.maxInstances };

  let health = null;
  let healthOk = true;
  if (uri && allUsersBound && !opt.skipHealth) {
    if (actualIngress !== 'INGRESS_TRAFFIC_ALL') {
      health = { skipped: 'non_public_ingress', ingress: actualIngress };
    } else {
      healthOk = false;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const hr = await fetch(`${uri}/health`, { signal: AbortSignal.timeout(15000) });
          health = { status: hr.status, body: (await hr.text()).slice(0, 200), attempts: attempt };
          if (hr.status >= 200 && hr.status < 300) {
            healthOk = true;
            break;
          }
          if (![403, 502, 503, 504].includes(hr.status) || attempt === 3) break;
        } catch (e) {
          health = { error: e.message, attempts: attempt };
          if (attempt === 3) break;
        }
        await sleep(3000);
      }
    }
  }
  const deployedEnvKeys = (finalSvc.j?.template?.containers?.[0]?.env || []).map((e) => e.name).filter(Boolean);
  // 새 판이 떠도 손님이 일부라도 다른 판에 있으면 배포된 것이 아니다
  const serving = servingRevisions(finalSvc.j), newServing = serving.length > 0 && serving.every((t) => t.revision === revisionName(finalSvc.j?.latestCreatedRevision));
  const overallOk = Boolean(uri && latestReadyRevision && imageMatches && healthOk && newServing);
  console.log(JSON.stringify({
    ok: overallOk,
    project: PROJECT,
    region: REGION,
    service: opt.service,
    uri,
    latestReadyRevision,
    image,
    imageMatches,
    serving,
    ingress: actualIngress,
    scaling: { min: actualScaling.minInstanceCount ?? 0, max: actualScaling.maxInstanceCount ?? opt.maxInstances },
    publicAccess: actualPublic,
    allUsersBound,
    envKeys: deployedEnvKeys,
    health,
  }, null, 2));
  if (!newServing) console.error(`[클라우드런] 새 판은 만들었지만 손님이 모두 새 판에 있지는 않다(${serving.map((t) => `${t.revision} ${t.percent}%`).join(', ') || '없음'}). 그사이 누가 되돌렸을 수 있으니 살펴본다`);
  return overallOk ? 0 : 1;
}

/** 트래픽을 앞 판으로 옮긴다. 이미 지어 둔 판이라 새로 짓지 않는다. */
async function rollbackService(opt, base) {
  const url = `${base}/${opt.service}`;
  const plan = await planRollback((path) => api('GET', `${url}${path}`), opt);
  if (!opt.confirm) {
    console.log(JSON.stringify({ mode: 'preview', action: 'rollback', service: opt.service, from: plan.current, to: plan.target, toCreated: plan.targetCreated }, null, 2));
    console.error(`\n실행할 한 줄:\n  node tools/클라우드런배포.mjs 되돌리기 ${opt.service} --판 ${plan.target} --지금 ${plan.current} --확인`);
    return 0;
  }
  const started = Date.now();
  await moveTraffic(api, url, plan.service, { type: PIN_REVISION, revision: plan.target });
  const after = await api('GET', url);
  if (!after.ok) throw new Error(`되돌린 뒤 서비스 조회 실패(${after.status})`);
  const serving = servingRevisions(after.j);
  const ok = serving.length === 1 && serving[0].revision === plan.target;
  console.log(JSON.stringify({ ok, action: 'rollback', service: opt.service, from: plan.current, to: plan.target, serving, uri: after.j?.uri, seconds: Math.round((Date.now() - started) / 1000) }, null, 2));
  return ok ? 0 : 1;
}

async function main(argv) {
  const opt = parseArgs(argv);
  const base = `https://run.googleapis.com/v2/projects/${PROJECT}/locations/${REGION}/services`;
  if (opt.cmd === '목록') {
    const r = await api('GET', base);
    if (!r.ok) throw new Error(`목록 조회 실패(${r.status})`);
    const list = (r.j?.services || []).map((s) => ({
      name: s.name.split('/').pop(),
      uri: s.uri,
      revision: s.latestReadyRevision?.split('/').pop(),
      updateTime: s.updateTime,
    }));
    console.log(JSON.stringify({ project: PROJECT, region: REGION, services: list }, null, 2));
    return 0;
  }
  if (opt.cmd === '상태') {
    const r = await api('GET', `${base}/${opt.service}`);
    if (!r.ok) throw new Error(`상태 조회 실패(${r.status}): ${JSON.stringify(r.j).slice(0, 200)}`);
    console.log(JSON.stringify({
      name: opt.service,
      uri: r.j.uri,
      latestReadyRevision: r.j.latestReadyRevision?.split('/').pop(),
      scaling: r.j.template?.scaling,
      updateTime: r.j.updateTime,
    }, null, 2));
    return 0;
  }
  if (opt.cmd === '되돌리기') return rollbackService(opt, base);
  if (opt.cmd === '삭제') {
    if (opt.preview) {
      console.log(JSON.stringify({ mode: 'preview', action: 'delete', project: PROJECT, region: REGION, service: opt.service }, null, 2));
      return 0;
    }
    const r = await api('DELETE', `${base}/${opt.service}`);
    if (!r.ok) throw new Error(`삭제 실패(${r.status}): ${JSON.stringify(r.j).slice(0, 200)}`);
    if (r.j?.name) await waitLro(`https://run.googleapis.com/v2/${r.j.name}`, 180000);
    console.log(JSON.stringify({ ok: true, deleted: opt.service }));
    return 0;
  }
  return deployService(opt);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }).catch((e) => {
    console.error(`\n🔴 [클라우드런] ${e.message}\n`);
    process.exitCode = 1;
  });
}
