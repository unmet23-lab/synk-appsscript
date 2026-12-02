#!/usr/bin/env node
'use strict';
/**
 * SYNK 통합 워크플로우, GitHub, 허깅페이스 계기판 CLI 겸 로컬 웹 서버.
 *
 * 사용법:
 *   node tools/워크플로우계기판.js --serve [--port 8795] [--저장소 <경로>]
 *   node tools/워크플로우계기판.js --json [--저장소 <경로>]
 *   node tools/워크플로우계기판.js --html <출력.html> [--저장소 <경로>]
 *   node tools/워크플로우계기판.js --동기화 [--실행] [--강제] [--저장소 <경로>]
 *
 * --동기화는 워크스페이스 관리자 더보기 서랍의 「워크플로우 계기판」에 올릴 마스킹 스냅샷을 만든다(2026-12-02).
 * --실행이 없으면 항목 수와 바이트 크기만 보이고 보내지 않는다. --실행이 있으면 작업실 자동화 자격으로 로그인해
 * POST /api/workflow-board/snapshot으로 스냅샷만 보내고 끝에 로그아웃한다. 폴더 열기용 실제 경로(allowedPaths)는 보내지 않는다.
 * Windows, Claude 또는 Codex 예약 등록부를 읽지 못한 스캔은 서버의 정상 판을 덮지 않게 보내지 않는다. 그래도 보내려면 --강제를 붙인다.
 * 서버가 판을 저장하지 않으면(더 새 판이 이미 있음) 종료 코드 1로 끝난다. 같은 판이 이미 있으면(reason: same) 0으로 끝난다.
 * --serve의 /api/snapshot은 스냅샷이 바뀔 때만 직렬화와 gzip 압축을 한 번 하고, If-None-Match가 맞으면 304로 답한다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { scanAll, SCHEDULE_SOURCE_LABELS } = require('./workflow-board/scanner.js');
const catalog = require('./workflow-board/board-catalog.js');

const UI_DIR = path.join(__dirname, 'workflow-board');
const DEFAULT_ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = { serve: false, port: 8795, json: false, html: '', repoRoot: DEFAULT_ROOT, sync: false, execute: false, force: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--serve') opts.serve = true;
    else if (a === '--동기화') opts.sync = true;
    else if (a === '--실행') opts.execute = true;
    else if (a === '--강제') opts.force = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--port') opts.port = Number(argv[++i]) || 8795;
    else if (a === '--html') opts.html = argv[++i] || '';
    else if (a === '--저장소') opts.repoRoot = path.resolve(argv[++i] || DEFAULT_ROOT);
  }
  return opts;
}

function isLocalHostHeader(req) {
  const host = String(req.headers.host || '').toLowerCase();
  const origin = String(req.headers.origin || '').toLowerCase();
  const hostOk = /^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(host);
  const originOk = !origin || /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(origin);
  return hostOk && originOk;
}

function buildStandaloneHtml(repoRoot = DEFAULT_ROOT) {
  const { snapshot } = scanAll({ repoRoot });
  const html = fs.readFileSync(path.join(UI_DIR, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(UI_DIR, 'style.css'), 'utf8')
    .replace(/@font-face\s*\{[^}]*\/asset\/[^}]*\}\s*/g, '');
  const adapterCode = fs.readFileSync(path.join(UI_DIR, 'solio-adapter.mjs'), 'utf8')
    .replace(/export\s+function\s+createWorkflowBoardAdapter/, 'function createWorkflowBoardAdapter');
  const appCode = fs.readFileSync(path.join(UI_DIR, 'board-app.mjs'), 'utf8')
    .replace(/^\s*import\s*\{[^}]*\}\s*from\s*['"]\.\/solio-adapter\.mjs['"];?\r?\n?/m, '');

  const safeJson = JSON.stringify(snapshot).replace(/<\/script/gi, '<\\/script');

  return html
    .replace('<link rel="stylesheet" href="/style.css">', `<style>\n${css}\n</style>`)
    .replace(
      '<script id="inline-snapshot" type="application/json">null</script>',
      `<script id="inline-snapshot" type="application/json">${safeJson}</script>`
    )
    .replace(
      '<script type="module" src="/board-app.mjs"></script>',
      `<script>\n(function(){\n${adapterCode}\n${appCode}\n})();\n</script>`
    );
}

/** 보낼 본문을 한 번만 압축하고 ETag(sha256 앞 16자, 약한 비교)를 붙여 둔다. */
function packBody(buf) {
  return {
    jsonBuf: buf,
    gzipBuf: zlib.gzipSync(buf),
    etag: `W/"${crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16)}"`,
  };
}

function acceptsGzip(req) {
  return String(req.headers['accept-encoding'] || '').split(',').some((part) => {
    const [name, ...params] = part.trim().toLowerCase().split(';').map((s) => s.trim());
    if (name !== 'gzip') return false;
    const q = params.find((p) => p.startsWith('q='));
    return !q || Number(q.slice(2)) > 0;
  });
}

function etagMatches(req, etag) {
  const header = String(req.headers['if-none-match'] || '').trim();
  if (!header) return false;
  const bare = (tag) => tag.trim().replace(/^W\//, '');
  return header.split(',').some((tag) => tag.trim() === '*' || bare(tag) === bare(etag));
}

/** 같은 판이면 304(본문 없음), gzip을 받는 쪽에는 미리 압축한 본문을 보낸다. */
function sendPacked(req, res, packed, { type, cacheControl = 'no-cache', revalidate = true } = {}) {
  const headers = { 'Cache-Control': cacheControl, ETag: packed.etag, Vary: 'Accept-Encoding' };
  if (revalidate && etagMatches(req, packed.etag)) {
    res.writeHead(304, headers);
    res.end();
    return;
  }
  const gzip = acceptsGzip(req);
  const body = gzip ? packed.gzipBuf : packed.jsonBuf;
  res.writeHead(200, { ...headers, 'Content-Type': type, 'Content-Length': body.length, ...(gzip ? { 'Content-Encoding': 'gzip' } : {}) });
  res.end(body);
}

const JSON_TYPE = 'application/json; charset=utf-8';
// 「다시 스캔」을 거의 동시에 여러 번 눌러도 스캔은 한 번만 하고, 끝난 뒤 이 시간 안에 온 요청은 같은 결과를 받는다.
const RESCAN_SHARE_MS = 500;

function createServer({ repoRoot = DEFAULT_ROOT, scanOptions = {}, scan = scanAll } = {}) {
  let state = scan({ repoRoot, ...scanOptions });
  // 스냅샷은 바뀔 때 한 번만 직렬화하고 압축한다. GET마다 JSON.stringify를 다시 하지 않는다.
  let packed = packBody(Buffer.from(JSON.stringify(state.snapshot), 'utf8'));
  const setState = (next) => {
    state = next;
    packed = packBody(Buffer.from(JSON.stringify(next.snapshot), 'utf8'));
  };

  let rescanning = null;
  const rescanOnce = () => {
    if (rescanning) return rescanning;
    const job = new Promise((resolve, reject) => {
      // 같은 순간에 들어온 요청이 이 스캔에 합류할 수 있게 한 차례 미룬 뒤 스캔한다.
      setImmediate(() => {
        try {
          setState(scan({ repoRoot, ...scanOptions }));
        } catch (error) {
          if (rescanning === job) rescanning = null;
          reject(error);
          return;
        }
        resolve(packed);
        const timer = setTimeout(() => { if (rescanning === job) rescanning = null; }, RESCAN_SHARE_MS);
        timer.unref?.();
      });
    });
    rescanning = job;
    return job;
  };

  const staticCache = new Map();
  const loadStatic = (file) => {
    const st = fs.statSync(file);
    const stamp = `${st.mtimeMs}:${st.size}`;
    const hit = staticCache.get(file);
    if (hit && hit.stamp === stamp) return hit.packed;
    const next = packBody(fs.readFileSync(file));
    staticCache.set(file, { stamp, packed: next });
    return next;
  };

  const fontFiles = {
    '/asset/suit': path.join(repoRoot, 'docs', '브랜드_폰트', 'SUIT', 'SUIT-Variable.woff2'),
    '/asset/inter': path.join(repoRoot, 'docs', '브랜드_폰트', 'InterTight', 'InterTight-Regular.ttf'),
    '/asset/inter-bold': path.join(repoRoot, 'docs', '브랜드_폰트', 'InterTight', 'InterTight-Bold.ttf'),
    '/asset/mono': path.join(repoRoot, 'docs', '브랜드_폰트', 'DM_Mono', 'DMMono-Regular.ttf'),
  };

  const staticFiles = {
    '/': { file: path.join(UI_DIR, 'index.html'), type: 'text/html; charset=utf-8' },
    '/index.html': { file: path.join(UI_DIR, 'index.html'), type: 'text/html; charset=utf-8' },
    '/style.css': { file: path.join(UI_DIR, 'style.css'), type: 'text/css; charset=utf-8' },
    '/board-app.mjs': { file: path.join(UI_DIR, 'board-app.mjs'), type: 'text/javascript; charset=utf-8' },
    '/solio-adapter.mjs': { file: path.join(UI_DIR, 'solio-adapter.mjs'), type: 'text/javascript; charset=utf-8' },
  };

  const sendJson = (res, code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  return http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = reqUrl.pathname;

    if (req.method === 'GET' && pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === 'GET' && staticFiles[pathname]) {
      try {
        const entry = staticFiles[pathname];
        // 고친 화면 파일은 ETag가 바뀌어 바로 보이고, 그대로면 304로 끝난다.
        sendPacked(req, res, loadStatic(entry.file), { type: entry.type });
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
      return;
    }

    if (req.method === 'GET' && fontFiles[pathname]) {
      try {
        const buf = fs.readFileSync(fontFiles[pathname]);
        const ext = path.extname(fontFiles[pathname]);
        res.writeHead(200, {
          'Content-Type': ext === '.woff2' ? 'font/woff2' : 'font/ttf',
          'Cache-Control': 'public, max-age=86400',
        });
        res.end(buf);
      } catch {
        res.writeHead(404);
        res.end('');
      }
      return;
    }

    if (req.method === 'GET' && pathname === '/api/snapshot') {
      sendPacked(req, res, packed, { type: JSON_TYPE });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/rescan') {
      if (!isLocalHostHeader(req)) {
        sendJson(res, 403, { ok: false, error: '허용되지 않은 요청 출처입니다.' });
        return;
      }
      rescanOnce().then(
        (fresh) => sendPacked(req, res, fresh, { type: JSON_TYPE, cacheControl: 'no-store', revalidate: false }),
        (error) => sendJson(res, 500, { ok: false, error: `다시 스캔하지 못했습니다. ${String(error?.message || error).slice(0, 200)}` }),
      );
      return;
    }

    if (req.method === 'POST' && pathname === '/api/open-folder') {
      if (!isLocalHostHeader(req)) {
        sendJson(res, 403, { ok: false, error: '허용되지 않은 요청 출처입니다.' });
        return;
      }
      let rawBody = '';
      req.on('data', (chunk) => {
        rawBody += chunk;
        if (rawBody.length > 4096) req.destroy();
      });
      req.on('end', () => {
        let parsed;
        try { parsed = JSON.parse(rawBody || '{}'); } catch { parsed = {}; }
        const targetPath = state.allowedPaths.get(String(parsed.id || ''));
        if (!targetPath || !fs.existsSync(targetPath)) {
          sendJson(res, 404, { ok: false, error: '허용된 자산 폴더를 찾지 못했습니다.' });
          return;
        }
        try {
          if (process.platform === 'win32') {
            const st = fs.statSync(targetPath);
            const args = st.isFile() ? [`/select,${targetPath}`] : [targetPath];
            const child = spawn('explorer.exe', args, { detached: true, stdio: 'ignore', windowsHide: true });
            child.unref();
          }
          sendJson(res, 200, { ok: true });
        } catch (err) {
          sendJson(res, 500, { ok: false, error: err.message });
        }
      });
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });
}

// ── 워크스페이스 동기화(2026-12-02) ──
// 서버 계약은 docs/마케팅/온라인마케팅지도/engagement/company/workflow-board.mjs다. 한도도 그쪽과 같다.
const SYNC_LIMITS = Object.freeze({ bytes: 2000000, workflows: 600, github: 300, huggingface: 300 });
const WORKFLOW_KEYS = ['id', 'name', 'actor', 'actorLabel', 'stage', 'stageLabel', 'status', 'statusLabel', 'schedule', 'model', 'lastRun', 'lastResult',
  'codePath', 'shortRole', 'description', 'whyNeeded', 'founderTip', 'isOneOff', 'sourceTag'];
const GITHUB_KEYS = ['id', 'kind', 'kindLabel', 'name', 'category', 'sourceUrl', 'sourceDisplay', 'localPathDisplay', 'sizeBytes', 'sizeLabel', 'updatedAt',
  'usedInWorkflow', 'usageLabel', 'shortRole', 'beginnerTip', 'licenseNote'];
const MODEL_KEYS = ['id', 'kind', 'kindLabel', 'task', 'name', 'sourceUrl', 'localPathDisplay', 'sizeBytes', 'sizeLabel', 'updatedAt', 'usedInWorkflow',
  'isOwnSpace', 'usageLabel', 'shortRole', 'beginnerTip'];
const STAGE_KEYS = ['id', 'order', 'name', 'shortName', 'role', 'beginnerTip', 'count', 'activeCount'];
const ACTOR_KEYS = ['id', 'name', 'subtitle', 'roleSummary', 'beginnerTip', 'count', 'activeCount'];
const RSI_KEYS = ['connected', 'hasHealthTool', 'hasSelfImproveJob', 'snapshotDate', 'snapshotCount', 'summaryText'];
const RSI_METRIC_KEYS = ['bloatedDocs', 'staleOldCount', 'expiredClauses', 'firstPassRate', 'totalSkips', 'tasteHitRate', 'collectionIssues',
  'repeatedReviews', 'autoFixCandidates', 'redesignCandidates'];

// 초보자와 1인 기업가 가이드. 로컬 화면(board-app.mjs)의 가이드 탭과 같은 내용을 스냅샷에 실어 웹에서도 같은 카드를 보인다.
const FOUNDER_GUIDE_STEPS = Object.freeze([
  { label: '1단계 수집 자동화', title: '맨땅에서 만들지 말고 시장 데이터를 먼저 모으세요', body: '인기 유튜브, 릴스, X 반응, 디자인 사이트, 최신 오픈소스를 정해진 시간에 자동 수집해 두면 AI가 촌스러운 기본 템플릿 대신 검증된 소재로 작업합니다.' },
  { label: '2단계 AI 비용 분리', title: '단순 반복은 AI 없이, 어려운 판단만 비싼 모델에 맡기세요', body: '파일 정리, 디스크 확인, 서버 상태 조회 같은 반복 작업은 AI 없이 스크립트와 Windows 예약으로 돌려 비용을 0원으로 묶고, AI 크레딧은 기획과 검수에만 씁니다.' },
  { label: '3단계 교차 검수 관문', title: '코드를 짠 AI와 검사하는 AI를 반드시 다른 회사로 나누세요', body: 'Claude가 만든 결과는 GPT나 Gemini가 검사하고, 개인정보 유출이나 파일 크기 폭주는 코드로 된 관문이 자동 차단하게 해야 무인 발행 사고가 나지 않습니다.' },
  { label: '4단계 로컬 자산 정리와 RSI', title: '외부 도구와 모델을 정리하고 지침 군살을 주기적으로 빼세요', body: 'GitHub 도구와 허깅페이스 모델을 실제 쓰는 것과 실험용으로 나눠 관리하고, 지침 문서가 길어지면 RSI 계기판으로 낡은 규칙을 덜어내야 품질이 유지됩니다.' },
]);
const FOUNDER_GUIDE_ROLES = Object.freeze([
  { name: '헤르메스', mission: '텔레그램 원격 지휘, 5분 감시', why: '외출 중에도 휴대폰 한 통으로 내 PC 작업을 확인하고 필요한 보고만 아침에 한 번 받기 위함입니다.' },
  { name: 'Claude', mission: '메인 제작, 다국어 판본, 최종 검수', why: '긴 맥락과 뉘앙스 이해가 뛰어나 실제 콘텐츠와 화면 제작, 그리고 다른 모델 검수의 최종 확인을 맡깁니다.' },
  { name: 'GPT / Codex', mission: '백엔드 구현, 깐깐한 교차 검수', why: '서버 로직, 결제와 데이터 검증, 그리고 Claude가 짠 코드나 영상 첫 컷의 허점을 잡는 데 강합니다.' },
  { name: 'Gemini / 카본', mission: '웹 딥리서치, 디자인과 영상 맹검', why: '방대한 웹 검색 요약과 시각 자료 평가에 강해 디자인 수집과 미학 맹검을 담당합니다.' },
  { name: 'Grok', mission: 'X 실시간 여론 및 공고 보충', why: '실시간 X 트렌드와 경쟁 계정 흐름을 가장 빠르게 읽어냅니다.' },
  { name: '로컬 모델 (HF/LoRA)', mission: '자막 인식, 음원 분리, 캐릭터 학습', why: 'Whisper 받아쓰기나 Demucs 음원 분리, LoRA 캐릭터 고정은 내 PC GPU로 돌리면 무료이고 빠릅니다.' },
]);

function buildFounderGuide() {
  return {
    title: '혼자서도 팀처럼 일하는 AI 자동화 순서',
    intro: '단순히 챗봇에게 묻는 수준을 넘어, 혼자서도 대기업 팀처럼 일하게 만드는 4단계 구축 순서입니다.',
    steps: FOUNDER_GUIDE_STEPS.map((step) => ({ ...step })),
    stages: catalog.STAGES.map((s) => ({ order: s.order, name: s.name, role: s.role, tip: s.beginnerTip })),
    roles: FOUNDER_GUIDE_ROLES.map((role) => ({ ...role })),
  };
}

// ── 올리기 전 가림(2026-12-02 검수 GC2·GC3·GC6·CC5) ──
// 서버(workflow-board.mjs의 workflowBoardMask, workflowBoardLink)도 한 번 더 가리지만, PC가 먼저 직접 가려서 보낸다.
// 사용자 폴더: 이름은 Windows 계정 이름에 못 쓰는 글자와 공백에서 끊고, 공백이 든 계정(C:\Users\Sample Account)은
// 뒤가 경로 구분자나 따옴표, 줄 끝, 글 끝일 때만 통째로 가린다. Git Bash(/c/Users), WSL(/mnt/c/Users), macOS(/Users), 리눅스(/home)도 같다.
const UPLOAD_HOME_RULES = [
  /[A-Za-z]:[\\/]+[Uu]sers[\\/]+[^\\/\s"'<>|:;,=+*?[\]]+(?:[ \t]+[^\\/\s"'<>|:;,=+*?[\]]+)*(?=[\\/"'<>|\r\n]|$)/g,
  /[A-Za-z]:[\\/]+[Uu]sers[\\/]+[^\\/\s"'<>|:;,=+*?[\]]+/g,
  /(?<![A-Za-z0-9._~-])(?:\/mnt)?\/[A-Za-z]\/[Uu]sers\/[^\\/\s"'<>|:;,=+*?[\]]+(?:[ \t]+[^\\/\s"'<>|:;,=+*?[\]]+)*(?=[\\/"'<>|\r\n]|$)/g,
  /(?<![A-Za-z0-9._~-])(?:\/mnt)?\/[A-Za-z]\/[Uu]sers\/[^\\/\s"'<>|:;,=+*?[\]]+/g,
  /(?<![A-Za-z0-9._~-])\/(?:Users|home)\/[^\\/\s"'<>|:;,=+*?[\]]+(?:[ \t]+[^\\/\s"'<>|:;,=+*?[\]]+)*(?=[\\/"'<>|\r\n]|$)/g,
  /(?<![A-Za-z0-9._~-])\/(?:Users|home)\/[^\\/\s"'<>|:;,=+*?[\]]+/g,
];
// 주소 쿼리에서 이 낱말이 든 칸은 비밀이다. 낱말로 나눠 맞추므로 keyword, design 같은 이름은 그대로 둔다.
const SECRET_PARAM_WORDS = new Set(['token', 'auth', 'key', 'apikey', 'secret', 'password', 'passwd', 'pwd', 'sig', 'signature', 'credential', 'credentials',
  'session', 'sessionid', 'accesstoken', 'authtoken', 'idtoken', 'refreshtoken', 'clientsecret', 'jwt']);
function isSecretParam(name) {
  const words = String(name || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return words.some((word) => SECRET_PARAM_WORDS.has(word)) || SECRET_PARAM_WORDS.has(words.join(''));
}
// 알려진 열쇠 모양. 허깅페이스 토큰은 hf_ 뒤에 밑줄 없는 영숫자 20자 이상만 본다(hf_transfer, hf_hub_download, hf_model_scan.py는 그대로).
const UPLOAD_SECRET_SHAPES = [
  /\b(?:sk-ant-[A-Za-z0-9_-]{8,}|sk-[A-Za-z0-9_-]{20,}|(?:ghp|gho|ghs|ghu|ghr)_[A-Za-z0-9_-]{8,}|github_pat_[A-Za-z0-9_-]{8,}|xox[abpr]-[A-Za-z0-9_-]{8,})/g,
  /\bhf_[A-Za-z0-9]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/g,
];
const UPLOAD_EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// 주소의 사용자 정보(https://user:pass!word@host)는 마지막 @까지 지운다. 메일 가림보다 먼저 해야 비밀번호 조각이 남지 않는다.
const UPLOAD_USERINFO = /\b([a-z][a-z0-9+.-]*:\/\/)[^/\s?#"'<>]*@/gi;
const UPLOAD_WEB_URL = /\bhttps?:\/\/[^\s"'<>\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]+/gi;
const UPLOAD_FLAG_SECRET = /(--(?:[A-Za-z0-9]+[-_])*(?:api[-_]?key|access[-_]?token|auth[-_]?token|token|secret|password|passwd|pwd|auth)(?:=|[ \t]+))(?!--)("[^"]*"|'[^']*'|[^\s"'&;,]+)/gi;
const UPLOAD_ENV_SECRET = /\b([A-Za-z0-9_]*(?:API[_-]?KEY|TOKEN|SECRET|PASSWORD|PASSWD)[ \t]*[=:][ \t]*)("[^"]*"|'[^']*'|[^\s"'&;,]+)/gi;
const UPLOAD_AUTH_HEADER = /(Authorization[ \t]*[:=][ \t]*)(?:(?:Bearer|Basic|Token)[ \t]+)?[^\s"',;]+/gi;
const UPLOAD_BEARER = /\b(Bearer)[ \t]+[A-Za-z0-9._~+/=-]{6,}/gi;
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 글 속 http(s) 주소는 # 뒤를 떼고 비밀 쿼리 값을 가린다.
function maskUrlInText(url) {
  const hash = url.indexOf('#');
  const bare = hash < 0 ? url : url.slice(0, hash);
  return bare.replace(/([?&;])([^=&#;?]+)=([^&#;]*)/g, (all, sep, name) => (isSecretParam(name) ? `${sep}${name}=[비공개키]` : all));
}

// 이 PC의 홈 폴더(정확한 글자 먼저), 다른 사용자 폴더, 주소 사용자 정보, 비밀 쿼리, 명령줄과 환경 변수의 비밀 값, 열쇠, 메일 주소를 가린다.
function maskUploadText(value, homeDir) {
  let text = String(value ?? '').replace(UPLOAD_USERINFO, '$1');
  if (homeDir && homeDir.length > 3) {
    const forms = new Set([homeDir.replace(/\//g, '\\'), homeDir.replace(/\\/g, '/')]);
    for (const form of forms) text = text.replace(new RegExp(escapeRegExp(form) + '(?=[\\\\/"\'<>|\\s]|$)', 'gi'), '~');
  }
  text = UPLOAD_HOME_RULES.reduce((out, rule) => out.replace(rule, '~'), text)
    .replace(UPLOAD_WEB_URL, maskUrlInText)
    .replace(UPLOAD_AUTH_HEADER, '$1[비공개키]').replace(UPLOAD_BEARER, '$1 [비공개키]')
    .replace(UPLOAD_FLAG_SECRET, '$1[비공개키]').replace(UPLOAD_ENV_SECRET, '$1[비공개키]');
  for (const shape of UPLOAD_SECRET_SHAPES) text = text.replace(shape, '[비공개키]');
  return text.replace(UPLOAD_EMAIL, '[계정]');
}

// 링크는 http(s)이고 자격 증명이 없을 때만 남긴다. 비밀 쿼리 칸과 # 뒤는 떼고,
// 남은 경로나 쿼리(퍼센트 인코딩을 푼 글 포함)에 사용자 폴더, 열쇠, 메일 주소가 있으면 빈 글이다.
const LINK_HOME = [/[A-Za-z]:[\\/]+[Uu]sers[\\/]/, /(?:^|[^A-Za-z0-9._~-])\/(?:mnt\/)?[A-Za-z]\/[Uu]sers\//, /(?:^|[^A-Za-z0-9._~-])\/(?:Users|home)\/[^/\s]+/];
const LINK_LEAKS = [...LINK_HOME, ...UPLOAD_SECRET_SHAPES, UPLOAD_EMAIL].map((rule) => new RegExp(rule.source, rule.flags.replace('g', '')));
function safeUploadLink(value) {
  let url;
  try {
    url = new URL(String(value || '').trim());
  } catch {
    return '';
  }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) return '';
  url.hash = '';
  for (const name of [...new Set(url.searchParams.keys())].filter(isSecretParam)) url.searchParams.delete(name);
  const rest = url.pathname + url.search;
  let decoded = rest;
  try { decoded = decodeURIComponent(rest); } catch { /* 깨진 인코딩은 원문만 본다 */ }
  if ([rest, decoded].some((text) => LINK_LEAKS.some((rule) => rule.test(text)))) return '';
  return url.href;
}
function cleanUploadValue(value, key, homeDir, depth = 0) {
  if (value === null || value === undefined) return value === null ? null : undefined;
  if (typeof value === 'string') return /(?:url|href|homepage)$/i.test(key) ? safeUploadLink(value) : maskUploadText(value, homeDir);
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return value;
  if (depth > 4 || typeof value !== 'object') return undefined;
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => cleanUploadValue(v, '', homeDir, depth + 1)).filter((v) => v !== undefined);
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    // 표시용으로 가린 경로 칸 밖의 경로 열쇠는 깊은 곳에 있어도 버린다(서버도 한 번 더 버린다)
    if (/(?:path|paths|dir|root)$/i.test(k) && !['localPathDisplay', 'codePath', 'pathDisplay', 'sourcePath'].includes(k)) continue;
    const next = cleanUploadValue(v, k, homeDir, depth + 1);
    if (next !== undefined) out[k] = next;
  }
  return out;
}
function pickUpload(item, keys, homeDir) {
  const out = {};
  for (const key of keys) {
    if (!item || !Object.hasOwn(item, key)) continue;
    const value = cleanUploadValue(item[key], key, homeDir);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

// 서버 상한(워크플로우 600개)을 넘으면 확인이 필요한 줄을 먼저 남긴다. 화면처럼 알 수 없는 상태도 확인 필요로 본다.
// 남긴 줄은 원래 순서를 지킨다.
const KNOWN_CALM_STATUS = new Set(['active', 'running', 'paused', 'one_off']);
function keepWorkflows(list) {
  const all = Array.isArray(list) ? list : [];
  if (all.length <= SYNC_LIMITS.workflows) return { kept: all, dropped: 0 };
  const urgent = (w) => (KNOWN_CALM_STATUS.has(w && w.status) ? 0 : 1);
  const chosen = new Set(all.map((w, i) => ({ w, i })).sort((a, b) => (urgent(b.w) - urgent(a.w)) || (a.i - b.i)).slice(0, SYNC_LIMITS.workflows).map((row) => row.i));
  const kept = all.filter((_, i) => chosen.has(i));
  return { kept, dropped: all.length - kept.length };
}
const isLive = (w) => w && (w.status === 'active' || w.status === 'running');

/**
 * 올릴 스냅샷의 모든 글에서 저장소 뿌리를 폴더 이름으로 바꾼다. 홈 아래 저장소는 홈 가림이 이미 ~로 바꿔 그대로 둔다.
 * 홈 밖에 둔 저장소(D: 작업 사본, CI의 /tmp)는 홈 가림에 걸리지 않아 스킬 폴더와 출처 칸에 실제 경로가 실렸다(12-02).
 */
function hideRepoRoot(upload, maskedRoot) {
  const root = String(maskedRoot || '').replace(/[\\/]+$/, '');
  if (root.length <= 3 || !/^(?:[A-Za-z]:[\\/]|[\\/])/.test(root)) return upload;
  const name = root.split(/[\\/]/).filter(Boolean).pop();
  const forms = new Set([root.replace(/\//g, '\\'), root.replace(/\\/g, '/')]);
  const rules = [...forms].map((form) => new RegExp(escapeRegExp(form) + '(?=[\\\\/"\'<>|\\s]|$)', 'gi'));
  const walk = (value) => {
    if (typeof value === 'string') return rules.reduce((out, rule) => out.replace(rule, () => name), value);
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, walk(item)]));
    return value;
  };
  return walk(upload);
}

/**
 * 스캐너 스냅샷을 서버가 받는 꼴로 바꾼다. 화면에 필요한 칸만 이름을 골라 옮기므로
 * rawPath, allowedPaths 같은 실제 경로는 처음부터 들어가지 않는다.
 * generatedAt은 스캔을 시작한 시각을 받는다(syncToWorkspace). 없으면 스캐너의 scannedAt이다.
 * 서버 상한을 넘겨 자른 목록이 있으면 summary의 건수를 자른 목록에 맞추고 summary.truncated에 뺀 수를 남긴다.
 */
function buildUploadSnapshot(snapshot, { homeDir = os.homedir(), generatedAt: startedAt } = {}) {
  const snap = snapshot || {};
  const summary = cleanUploadValue(snap.summary || {}, 'summary', homeDir) || {};
  const rsiSource = snap.rsi || {};
  const rsi = pickUpload(rsiSource, RSI_KEYS, homeDir);
  rsi.metrics = rsiSource.metrics ? pickUpload(rsiSource.metrics, RSI_METRIC_KEYS, homeDir) : null;
  const timeOf = (value) => (Number.isFinite(Date.parse(value || '')) ? new Date(Date.parse(value)).toISOString() : '');
  const generatedAt = timeOf(startedAt) || timeOf(snap.scannedAt) || new Date().toISOString();

  const { kept: workflows, dropped: droppedWorkflows } = keepWorkflows(snap.workflows);
  const githubAll = Array.isArray(snap.githubAssets) ? snap.githubAssets : [];
  const modelsAll = Array.isArray(snap.huggingfaceAssets) ? snap.huggingfaceAssets : [];
  const github = githubAll.slice(0, SYNC_LIMITS.github);
  const models = modelsAll.slice(0, SYNC_LIMITS.huggingface);
  const truncated = { workflows: droppedWorkflows, github: githubAll.length - github.length, huggingface: modelsAll.length - models.length };
  const cut = truncated.workflows + truncated.github + truncated.huggingface > 0;
  let stagesSource = snap.stages || [];
  let actorsSource = snap.actors || [];
  if (truncated.workflows) {
    Object.assign(summary, {
      totalWorkflows: workflows.length,
      activeWorkflows: workflows.filter(isLive).length,
      attentionWorkflows: workflows.filter((w) => w.status === 'attention').length,
      pausedWorkflows: workflows.filter((w) => w.status === 'paused').length,
      oneOffWorkflows: workflows.filter((w) => w.status === 'one_off').length,
    });
    const recount = (field) => (row) => {
      const mine = workflows.filter((w) => w[field] === row.id);
      return { ...row, count: mine.length, activeCount: mine.filter(isLive).length };
    };
    stagesSource = stagesSource.map(recount('stage'));
    actorsSource = actorsSource.map(recount('actor')).filter((row) => row.count > 0);
  }
  if (truncated.github) {
    Object.assign(summary, {
      githubTotal: github.length,
      githubExternalCount: github.filter((g) => g.kind !== 'own-repo').length,
      githubOwnRepoCount: github.filter((g) => g.kind === 'own-repo').length,
    });
  }
  if (truncated.huggingface) {
    Object.assign(summary, {
      hfTotal: models.length,
      hfModelsCount: models.filter((m) => m.kind === 'hf-model').length,
      hfSpacesCount: models.filter((m) => m.kind === 'hf-space').length,
      loraCount: models.filter((m) => m.kind === 'lora-model').length,
      ollamaCount: models.filter((m) => m.kind === 'ollama').length,
    });
  }
  if (cut) summary.truncated = truncated;
  return hideRepoRoot({
    version: 1,
    generatedAt,
    summary,
    workflows: workflows.map((w) => pickUpload(w, WORKFLOW_KEYS, homeDir)),
    github: github.map((g) => pickUpload(g, GITHUB_KEYS, homeDir)),
    huggingface: models.map((m) => pickUpload(m, MODEL_KEYS, homeDir)),
    rsi,
    stages: stagesSource.slice(0, 40).map((s) => pickUpload(s, STAGE_KEYS, homeDir)),
    actors: actorsSource.slice(0, 40).map((a) => pickUpload(a, ACTOR_KEYS, homeDir)),
    guide: buildFounderGuide(),
    scanMs: Number.isFinite(snap.scanDurationMs) ? Math.max(0, Math.round(snap.scanDurationMs)) : 0,
    sources: {
      repo: maskUploadText(snap.repoRootDisplay || '', homeDir),
      windowsTasks: Boolean(snap.summary?.windowsTaskApiConnected),
      rsi: Boolean(snap.rsi?.connected),
      scannedAtKst: String(snap.scannedAtKst || ''),
    },
  }, maskUploadText(snap.repoRootDisplay || '', homeDir));
}

/**
 * PC를 스캔해 마스킹 스냅샷을 워크스페이스에 올린다. dryRun이면 보내지 않고 크기와 항목 수만 돌려준다.
 * connect는 시험이 바꿔 끼운다. 기본은 작업실 자동화 자격으로 로그인하고, 끝에 반드시 로그아웃한다
 * (SYNK_WORKSPACE_SESSION으로 남의 세션을 빌려 쓸 때만 로그아웃하지 않는다).
 * generatedAt은 스캔을 시작하기 직전 시각이다. 먼저 시작해 느리게 끝난 옛 스캔이 나중에 시작한 새 스캔을 덮지 못한다.
 * 이 PC의 예약 등록부 조회에 실패하면 서버의 정상 판을 덮지 않게 force 없이는 보내지 않는다.
 */
async function syncToWorkspace({ repoRoot = DEFAULT_ROOT, scanOptions = {}, connect, dryRun = true, force = false, clock = () => new Date(), logout = !process.env.SYNK_WORKSPACE_SESSION } = {}) {
  const startedAt = clock().toISOString();
  const { snapshot } = scanAll({ repoRoot, ...scanOptions });
  const upload = buildUploadSnapshot(snapshot, { homeDir: scanOptions.homeDir || os.homedir(), generatedAt: startedAt });
  const bytes = Buffer.byteLength(JSON.stringify(upload), 'utf8');
  const counts = { workflows: upload.workflows.length, github: upload.github.length, huggingface: upload.huggingface.length };
  const missingSources = Object.entries(snapshot.summary.scheduleSources).filter(([, state]) => state === 'unavailable').map(([key]) => SCHEDULE_SOURCE_LABELS[key]);
  const incomplete = missingSources.length > 0;
  const base = { bytes, counts, generatedAt: upload.generatedAt, incomplete, missingSources, truncated: upload.summary.truncated || null };
  if (bytes > SYNC_LIMITS.bytes) {
    throw Object.assign(new Error(`계기판 스냅샷이 ${bytes.toLocaleString('en-US')}바이트라 서버 한도 ${SYNC_LIMITS.bytes.toLocaleString('en-US')}바이트를 넘습니다.`), { code: 'TOO_LARGE', ...base });
  }
  if (dryRun) return { sent: false, ...base };
  if (incomplete && !force) {
    throw Object.assign(new Error(`${missingSources.join(', ')} 목록을 읽지 못해 기존 계기판을 유지했습니다. 그래도 올리려면 --강제를 붙입니다.`), { code: 'INCOMPLETE_SCAN', ...base });
  }
  const open = connect || require('./작업실예약.js').connect;
  const ws = await open({});
  try {
    const result = await ws.post('/api/workflow-board/snapshot', upload);
    return { sent: true, ...base, result };
  } finally {
    if (logout) {
      try { await ws.post('/api/logout', {}); } catch { /* 세션은 서버 기한에 끝난다 */ }
    }
  }
}

// 서버 상한 때문에 뺀 항목을 한 줄로 알린다. 뺀 것이 없으면 빈 글이다.
function truncatedLine(truncated) {
  if (!truncated) return '';
  const parts = [
    truncated.workflows ? `워크플로우 ${truncated.workflows}개(확인 필요를 먼저 남김)` : '',
    truncated.github ? `GitHub ${truncated.github}개` : '',
    truncated.huggingface ? `허깅페이스와 로컬 모델 ${truncated.huggingface}개` : '',
  ].filter(Boolean);
  return parts.length ? `서버 상한을 넘어 빠진 항목: ${parts.join(', ')}` : '';
}

/**
 * --동기화 한 번을 돌리고 종료 코드를 돌려준다. 서버가 판을 저장하지 않았으면(stored가 true가 아니면) 1이다.
 * 예약 작업과 감시가 「보냈지만 저장되지 않음」을 성공으로 넘기지 않게 한다.
 * 다만 서버에 이미 같은 판이 있다는 응답(reason: 'same')은 할 일이 없었던 것이라 0이다. 'older'와 빈 응답은 그대로 1이다.
 */
async function runSync(opts, { sync = syncToWorkspace, log = console.log, warn = console.error } = {}) {
  const report = await sync({ repoRoot: opts.repoRoot, dryRun: !opts.execute, force: Boolean(opts.force) });
  const c = report.counts;
  const size = `${report.bytes.toLocaleString('en-US')}바이트(약 ${(report.bytes / 1024).toFixed(1)} KB)`;
  const cutLine = truncatedLine(report.truncated);
  if (!report.sent) {
    log(`미리보기, 보내지 않음: 워크플로우 ${c.workflows}개, GitHub ${c.github}개, 허깅페이스와 로컬 모델 ${c.huggingface}개, 크기 ${size}`);
    if (cutLine) log(cutLine);
    if (report.incomplete) log(`${report.missingSources.join(', ')} 목록을 읽지 못했습니다. 이대로는 --실행해도 올리지 않습니다(그래도 올리려면 --강제).`);
    log('올리려면 --실행을 붙입니다.');
    return 0;
  }
  const r = report.result || {};
  const stored = r.stored === true;
  log(JSON.stringify({ 보냄: true, 저장: stored, 사유: r.reason || null, 동기화시각: r.syncedAt || null, 항목: r.counts || c, 바이트: report.bytes, 빠진항목: report.truncated || null }));
  if (cutLine) log(cutLine);
  // 서버에 이미 같은 판이 있으면 저장할 것이 없을 뿐 실패가 아니다
  if (!stored && r.reason === 'same') {
    log('서버에 같은 판이 이미 있어 새로 저장하지 않았습니다.');
    return 0;
  }
  if (!stored) {
    warn('서버가 이 판을 저장하지 않았습니다. 더 새 판이 이미 있거나 서버 응답이 비었습니다.');
    return 1;
  }
  return 0;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.sync) {
    runSync(opts).then((code) => { process.exitCode = code; }, (error) => {
      // 알고 멈춘 경우(불완전 스캔, 크기 초과)는 까닭만 보인다
      console.error(['INCOMPLETE_SCAN', 'TOO_LARGE'].includes(error.code) ? error.message : (error.stack || error.message));
      process.exitCode = error.code === 'NO_CREDENTIAL' ? 3 : 1;
    });
    return;
  }
  if (opts.serve) {
    const server = createServer({ repoRoot: opts.repoRoot });
    server.listen(opts.port, '127.0.0.1', () => {
      console.log(`SYNK 워크플로우 계기판 실행 중: http://127.0.0.1:${opts.port}`);
    });
    return;
  }

  if (opts.html) {
    const outPath = path.resolve(opts.html);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, buildStandaloneHtml(opts.repoRoot), 'utf8');
    console.log(`HTML 생성 완료: ${outPath}`);
    return;
  }

  const { snapshot } = scanAll({ repoRoot: opts.repoRoot });
  if (opts.json) {
    console.log(JSON.stringify(snapshot, null, 2));
    return;
  }

  const s = snapshot.summary;
  console.log(`=== SYNK 워크플로우 계기판 (${snapshot.scannedAtKst}, ${snapshot.scanDurationMs}ms) ===`);
  console.log(`워크플로우: 전체 ${s.totalWorkflows}개 (가동 ${s.activeWorkflows}, 주의 ${s.attentionWorkflows}, 꺼짐 ${s.pausedWorkflows}, 1회성 ${s.oneOffWorkflows})`);
  console.log(`GitHub 자산: ${s.githubTotal}개 (외부 ${s.githubExternalCount}개 ${s.githubTotalSizeLabel}, 내 저장소 ${s.githubOwnRepoCount}개)`);
  console.log(`허깅페이스/로컬 AI: ${s.hfTotal}개 (총 ${s.hfTotalSizeLabel} | 모델 ${s.hfModelsCount}, 스페이스 ${s.hfSpacesCount}, 로컬/LoRA ${s.loraCount}, Ollama ${s.ollamaCount})`);
  console.log(`RSI 연동: ${snapshot.rsi.connected ? `연결됨 (${snapshot.rsi.snapshotDate})` : '스냅샷 대기 중'}`);
}

if (require.main === module) main();

module.exports = { createServer, buildStandaloneHtml, parseArgs, buildUploadSnapshot, syncToWorkspace, runSync, maskUploadText, safeUploadLink, SYNC_LIMITS };
