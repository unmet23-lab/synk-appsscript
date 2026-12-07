#!/usr/bin/env node
'use strict';
/**
 * SHIFT 출강 안내(experiences/shift-lectures)의 글꼴을 넣고 공개해도 되는지 본다.
 *
 *   node tools/build-shift-lectures.js --fonts   정본 글꼴을 고치지 않고 assets/에 복사하고 지문(SHA-256)을 대조한다
 *   node tools/build-shift-lectures.js --check   강의 자료, 공개 금지어, 인라인 코드, 글꼴을 점검한다(흠이 있으면 종료 코드 1)
 *
 * SUIT는 예약 이름이 있는 글꼴이라 줄이거나 고친 판을 같은 이름으로 쓰지 않는다. 점검은 Node만으로 하고 건너뛰지 않는다.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'experiences', 'shift-lectures');
const ASSETS = path.join(OUT_DIR, 'assets');
const SUIT_DIR = path.join(ROOT, 'docs', '브랜드_폰트', 'SUIT');
const INTER_DIR = path.join(ROOT, 'docs', '브랜드_폰트', 'InterTight');
const WEB_DIR = path.join(ROOT, 'docs', '브랜드_폰트', '플랫폼_웹');
const PAGES = ['index.html', 'style.css', 'app.js', 'core.mjs', 'data.mjs'];
// sha256은 정본의 지문이다. 정본을 바꾸면 여기도 확인하고 고친다.
const FONTS = [
  { source: path.join(SUIT_DIR, 'SUIT-Variable.woff2'), file: 'SUIT-Variable.woff2', hangul: true, sha256: 'aa894a204d5a6fbae259dac6868d350cbd373a390caee0313f92946af741df23' },
  { source: path.join(WEB_DIR, 'InterTight-SemiBold.woff2'), file: 'InterTight-SemiBold.woff2', hangul: false, sha256: '354af8ae232a7132e66a4d023e18b1fbb6e36e0793976cffbe09e82891101f55' },
  { source: path.join(WEB_DIR, 'InterTight-Regular.woff2'), file: 'InterTight-Regular.woff2', hangul: false, sha256: '141691dedbf7ae404140c4666a7f654c5c9dceb3d9e7f1a3ba5aef84a6b093d5' },
];
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// 공개 파일에 남기지 않는 것. tools/공개.js의 규칙에 이 화면의 금지어를 더했다.
const RULES = [
  ['AI 도구 이름', /\b(?:chatgpt|openai|claude|anthropic|gemini|gpt(?:-?[0-9][\w.]*)?|codex|copilot|opus|sonnet|fable|argon|carbon|flow|capcut|vrew|midjourney|suno|veo|canva|nano ?banana|higgsfield|kling|seedance|elevenlabs)\b/i],
  ['AI 도구 한글 이름', /챗지피티|챗GPT|지피티|제미나이|클로드|미드저니|캡컷|코파일럿|앤[트스]로픽|오픈 ?AI|(?<![가-힣])(?:제미니|수노|코덱스|페이블|아르곤|클링)/i],
  ['AI 제작 표시 글', /AI ?생성|AI로 만든|AI가 만든|AI-generated|(?:generated|made) (?:by|with) AI/i],
  ['이 컴퓨터 경로', /\b[A-Za-z]:[\\/]{1,2}(?:Users|SYNK)|\/c\/Users|\bAppData\b|SYNK-worktrees|synk-vendor|SYNK-보관함|원본창고|\.claude[\\/]|(?<![\w.-])\.tmp[\\/]/],
  ['미확인 주장', /강사 다수|\d+ ?% ?(?:절감|단축|감소|향상)|절감 ?보장|효과 ?보장|누적 ?\d|출강 ?\d+ ?(?:회|곳)|만족도 ?\d/],
  ['강의료 숫자', /\d[\d,]* ?(?:만 ?)?원/],
];
const CODE_RULES = [
  ['인라인 style', /\sstyle\s*=|setAttribute\(\s*['"]style|cssText/i],
  ['인라인 이벤트', /<[^>]+\son[a-z]+\s*=/i],
  ['HTML 문자열 넣기', /innerHTML|outerHTML|insertAdjacentHTML|\beval\(|new Function/],
];

/** 글 하나의 흠을 [종류, 걸린 글]로 돌려준다. */
function inspect(text) {
  const out = [];
  for (const [name, re] of [...RULES, ...CODE_RULES]) {
    const m = re.exec(text);
    if (m) out.push([name, m[0].trim()]);
  }
  return out;
}

const read = (f) => fs.readFileSync(path.join(OUT_DIR, f), 'utf8');

const CSP_NEED = {
  'default-src': "'none'", 'img-src': "'self' data:", 'script-src': "'self'", 'style-src': "'self'", 'font-src': "'self'", 'base-uri': "'none'", 'form-action': "'none'",
};

/** 실제로 적용되는 보안 정책(CSP) 값의 흠. 주석 속 태그는 세지 않는다. */
function inspectCsp(html) {
  const metas = (html.replace(/<!--[\s\S]*?-->/g, '').match(/<meta\b[^>]*>/gi) ?? [])
    .filter((m) => /\shttp-equiv\s*=\s*["']?Content-Security-Policy["'\s/>]/i.test(m));
  if (metas.length !== 1) return [`index.html: 보안 정책(CSP) 태그가 ${metas.length}개`];
  const value = (/\scontent\s*=\s*"([^"]*)"/i.exec(metas[0])?.[1] ?? '').trim();
  if (!value) return ['index.html: 보안 정책(CSP)이 비어 있음'];
  const bad = [];
  const rules = new Map();
  for (const part of value.split(';')) {
    const [name, ...rest] = part.trim().split(/\s+/);
    // 같은 지시어가 두 번 나오면 브라우저는 앞의 것을 쓴다.
    if (name && !rules.has(name.toLowerCase())) rules.set(name.toLowerCase(), rest.join(' '));
  }
  for (const [name, want] of Object.entries(CSP_NEED)) if (rules.get(name) !== want) bad.push(`index.html: 보안 정책(CSP) ${name} ${want} 아님`);
  if (/unsafe-/i.test(value)) bad.push('index.html: 보안 정책(CSP)에 unsafe- 있음');
  return bad;
}

// 고객에게 보이는 글의 말투(2026-12-07 유호님 확정: 담백한 합니다체, 억지 순우리말과 해요체 금지)와 가운뎃점, 줄표.
const TONE_RULES = [
  // 「어떠세요?」 같은 손님 말 견본과 「필요」, 「중요」, 「주요」, 「소요」 같은 이름씨는 빼고, 글자 뒤에 바로 붙은 「요」가
  // 문장 부호, 따옴표, 태그 닫힘(<), 줄 끝 앞에 오면 해요체로 본다(<button>다시 골라요</button>도 잡는다).
  // 「요약」, 「요청」, 「요금」, 「요구」처럼 요 뒤에 글자가 이어지면 걸리지 않는다.
  ['해요체 말투', /해요|드려요|봐요|돼요|거예요|예요|이에요|(?<=[가-힣])(?<![세니필중수개소주강])요(?=[.,!?'"`」)<]|$)/m],
  ['억지 순우리말', /강의 일곱|쪽 안 길|듣는 분|어디로 답드릴지|손에 남아요|챙겨 드려요|견줘/],
  ['가운뎃점이나 줄표', /[·—]/],
];
const TONE_FILES = ['index.html', 'app.js', 'core.mjs', 'data.mjs'];
// 이 화면에서 나가는 바깥 주소는 이것만 쓴다.
const EXTERNAL_LINKS = new Set([
  'https://synk.im/shift/ai-one-task/', 'https://synk.im/ai/', 'https://synk.im/shift/lectures/',
  'https://www.instagram.com/synk.mn/', 'https://www.facebook.com/synkworld', 'https://www.facebook.com/profile.php?id=61596436391833',
  'mailto:hello@synk.im',
]);

/** 말투와 문장 부호의 흠. */
function inspectTone(files = TONE_FILES, readFile = read) {
  const bad = [];
  for (const f of files) {
    const text = readFile(f);
    for (const [name, re] of TONE_RULES) {
      const m = re.exec(text);
      if (m) bad.push(`${f}: ${name} 「${text.slice(Math.max(0, m.index - 12), m.index + m[0].length + 12).replace(/\s+/g, ' ')}」`);
    }
  }
  return bad;
}

/** 링크와 그림 주소의 흠: 폴더 밖 상대 경로, 없는 파일, 허용하지 않은 바깥 주소. */
function inspectLinks(dir = OUT_DIR) {
  const bad = [];
  const rd = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
  const urls = [];
  const html = rd('index.html').replace(/<!--[\s\S]*?-->/g, '');
  // 큰따옴표와 작은따옴표 주소를 모두 본다(src='./x.mjs'도 빠지지 않게).
  for (const m of html.matchAll(/\s(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) urls.push(['index.html', m[1] ?? m[2]]);
  for (const f of ['app.js', 'data.mjs', 'core.mjs']) {
    for (const m of rd(f).matchAll(/['"`]((?:\.\.?\/|https?:\/\/|mailto:)[^'"`\s]*)['"`]/g)) urls.push([f, m[1]]);
  }
  for (const m of rd('style.css').matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) urls.push(['style.css', m[1]]);
  for (const [f, raw] of urls) {
    const u = raw.replace(/&amp;/g, '&');
    if (u.startsWith('#') || u.startsWith('data:')) continue;
    if (/^(?:https?:|mailto:)/i.test(u)) {
      if (!EXTERNAL_LINKS.has(u.startsWith('mailto:') ? u.split('?')[0] : u)) bad.push(`${f}: 허용하지 않은 바깥 주소 「${u}」`);
      continue;
    }
    if (/^\.\.\//.test(u) || u.includes('/../')) { bad.push(`${f}: 폴더 밖 상대 경로 「${u}」`); continue; }
    const local = u.split(/[?#]/)[0];
    if (!local || local === './') continue;
    if (!fs.existsSync(path.join(dir, local))) bad.push(`${f}: 없는 파일 「${u}」`);
  }
  return bad;
}

function inspectPages() {
  const bad = [];
  for (const f of PAGES) for (const [name, hit] of inspect(read(f))) bad.push(`${f}: ${name} 「${hit}」`);
  bad.push(...inspectTone(), ...inspectLinks());
  const html = read('index.html');
  if (/<style\b/i.test(html)) bad.push('index.html: <style> 덩어리');
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/\ssrc=/.test(m[1]) || m[2].trim()) bad.push('index.html: 인라인 <script>');
  }
  bad.push(...inspectCsp(html));
  if (html.includes('visit-count.js')) bad.push('index.html: 방문 제외 쪽에 방문 태그가 있음');
  if (!/<head>[\s\S]*<meta name="synk-visit-scope" content="excluded">[\s\S]*<\/head>/.test(html)) bad.push('index.html: 방문 측정 범위(synk-visit-scope) 없음');
  return bad;
}

/** 강의 자료의 흠. 시험에서는 바꾼 자료를 넘겨 본다. */
async function inspectData(changed = {}) {
  const { LECTURES, PILOT, TRAP, COMPARE_JOBS, SLOTS, AUDIENCES, DURATIONS, GOALS, WORRY, PROGRAM_FORMATS, INSTRUCTORS } = { ...await import(pathToFileURL(path.join(OUT_DIR, 'data.mjs')).href), ...changed };
  const bad = [];
  if (LECTURES.length !== 7) bad.push(`강의가 일곱이 아니다: ${LECTURES.length}`);
  const ids = (list) => new Set(list.map((x) => x.id));
  LECTURES.forEach((l, i) => { if (l.no !== i + 1) bad.push(`${l.id}: 번호`); });
  for (const l of [...LECTURES, PILOT]) {
    for (const k of ['title', 'kind', 'takeaway', 'selfCheck', 'durationText', 'capacityText', 'audienceText', 'accountText', 'planLabel']) if (!l[k]) bad.push(`${l.id}: ${k} 비었음`);
    for (const k of ['takeaways', 'steps', 'hostPrepare', 'boundaries']) if (!l[k]?.length) bad.push(`${l.id}: ${k} 비었음`);
    // 수강생은 빈손으로 와도 되는 수업이 있다. 빈 목록은 되지만 목록 자체는 있어야 한다.
    if (!Array.isArray(l.attendeePrepare)) bad.push(`${l.id}: attendeePrepare 없음`);
    if (l.attendeePrepare?.some((x) => /프로젝터|큰 화면|인쇄|허용/.test(x))) bad.push(`${l.id}: 주최 측 준비가 수강생 준비물에 있음`);
    if (!l.audiences?.length || !l.durations?.length) bad.push(`${l.id}: 대상이나 길이가 비었음`);
    else if (l.audiences.some((a) => !ids(AUDIENCES).has(a)) || l.durations.some((d) => !ids(DURATIONS).has(d))) bad.push(`${l.id}: 모르는 대상이나 길이`);
    const mins = l.steps.map((s) => s.minutes);
    if (mins.every((m) => m !== null) && mins.reduce((a, b) => a + b, 0) + l.breakMinutes !== l.totalMinutes) bad.push(`${l.id}: 수업 시간 합이 ${l.totalMinutes}분이 아니다`);
    // 화면이 과정마다 고민 한 줄을 그린다. 없으면 그 과정을 누르는 순간 빈 줄이 나온다.
    if (!WORRY?.[l.id]) bad.push(`${l.id}: WORRY 없음`);
    if (!Array.isArray(l.goals) || !Array.isArray(l.related)) bad.push(`${l.id}: goals나 related 없음`);
    else {
      // goals와 related는 둘 다 목표(GOALS) id다(core의 추천 점수가 l.related.includes(goal)로 본다).
      for (const g of [...l.goals, ...l.related]) if (!ids(GOALS).has(g)) bad.push(`${l.id}: 모르는 목표 ${g}`);
    }
  }
  bad.push(...inspectFormats({ PROGRAM_FORMATS, LECTURES, PILOT, AUDIENCES, DURATIONS }));
  const lead = INSTRUCTORS?.[0];
  // 화면의 수상 명판과 출강 운영 도구(tools/shift-ops/lib/catalog.mjs)가 lead.awards를 바로 자르므로 빈 목록이나 다른 모양은 흠이다.
  if (!Array.isArray(lead?.awards) || lead.awards.length === 0) bad.push('첫 강사의 수상 목록(awards)이 없거나 비었음');
  for (const a of Array.isArray(lead?.awards) ? lead.awards : []) {
    // month, result, text는 출강 운영 도구의 증거 카드가, org, title, sub는 화면의 수상 명판이 쓴다.
    for (const k of ['month', 'result', 'text', 'org', 'title', 'sub']) if (!a[k]) bad.push(`수상 ${a.title || a.text || '?'}: ${k} 비었음`);
  }
  if (TRAP.sentences.filter((s) => s.trap).length !== 3) bad.push('틀린 문장이 셋이 아니다');
  if (COMPARE_JOBS.length !== 3 || COMPARE_JOBS.some((j) => j.five.ask.length !== SLOTS.length)) bad.push('요청 비교 예시');
  return bad;
}

/**
 * 진행 형태 넷의 흠. 연계 과정(from)은 대표 과정 id나 시범 수업이어야 하고, 이름표에 그 과정 제목이 있어야 한다.
 * 「이 포맷으로 문의하기」가 쓰는 대상(inquiryAud)과 소요 시간(inquiryDur)은 문의 양식에 있는 값이어야 하고,
 * 그 둘에 맞는 연계 과정이 하나는 있어야 양식이 과정을 미리 고를 수 있다(하루는 4시간 판이 있는 과정이 맞는다).
 */
function inspectFormats({ PROGRAM_FORMATS, LECTURES, PILOT, AUDIENCES, DURATIONS }) {
  const bad = [];
  if (!Array.isArray(PROGRAM_FORMATS) || PROGRAM_FORMATS.length !== 4) return [`진행 형태가 넷이 아니다: ${PROGRAM_FORMATS?.length ?? '없음'}`];
  const all = [...LECTURES, PILOT];
  const seen = new Set();
  PROGRAM_FORMATS.forEach((f, i) => {
    const at = f.id || `#${i + 1}`;
    if (!f.id || seen.has(f.id)) bad.push(`진행 형태 ${at}: id가 비었거나 겹침`);
    seen.add(f.id);
    if (f.no !== String(i + 1).padStart(2, '0')) bad.push(`진행 형태 ${at}: 번호 ${f.no}`);
    for (const k of ['title', 'duration', 'tag', 'summary', 'audience', 'capacity', 'highlightLabel', 'highlight']) if (!f[k]) bad.push(`진행 형태 ${at}: ${k} 비었음`);
    if (!AUDIENCES.some((a) => a.id === f.inquiryAud)) bad.push(`진행 형태 ${at}: 모르는 문의 대상 ${f.inquiryAud}`);
    if (!DURATIONS.some((d) => d.id === f.inquiryDur)) bad.push(`진행 형태 ${at}: 모르는 소요 시간 ${f.inquiryDur}`);
    if (!f.links?.length) { bad.push(`진행 형태 ${at}: 연계 과정 없음`); return; }
    for (const k of f.links) {
      const l = all.find((x) => x.id === k.from);
      if (!l) bad.push(`진행 형태 ${at}: 모르는 과정 ${k.from}`);
      else if (!k.label?.includes(l.no ? l.title : '시범')) bad.push(`진행 형태 ${at}: ${k.from} 이름표가 과정 제목과 다름`);
    }
    const fits = f.links.some((k) => {
      const l = all.find((x) => x.id === k.from);
      return l?.audiences?.includes(f.inquiryAud) && l.durations?.includes(f.inquiryDur === 'day' ? '4h' : f.inquiryDur);
    });
    if (!fits) bad.push(`진행 형태 ${at}: 문의 대상과 소요 시간에 맞는 연계 과정 없음`);
  });
  return bad;
}

function fonts() {
  fs.mkdirSync(ASSETS, { recursive: true });
  for (const { source, file, sha256: want } of FONTS) {
    const bytes = fs.readFileSync(source);
    if (sha256(bytes) !== want) throw new Error(`정본 글꼴의 지문이 다름: ${source}`);
    const out = path.join(ASSETS, file);
    if (!fs.existsSync(out) || !bytes.equals(fs.readFileSync(out))) fs.copyFileSync(source, out);
    if (sha256(fs.readFileSync(out)) !== want) throw new Error(`복사한 글꼴의 지문이 다름: ${file}`);
    console.log(`글꼴: ${file} ${bytes.length.toLocaleString()} 바이트(정본과 같음)`);
  }
  fs.writeFileSync(path.join(ASSETS, 'OFL.txt'), licenseText());
}

/** 두 글꼴의 저작권 안내와 같은 라이선스 본문. */
function licenseText() {
  const lf = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  const inter = lf(path.join(INTER_DIR, 'OFL.txt')).split('\n')[0];
  return `Inter Tight (InterTight-Regular.woff2, InterTight-SemiBold.woff2):\n${inter}\n\nSUIT (SUIT-Variable.woff2):\n${lf(path.join(SUIT_DIR, 'LICENSE_OFL.txt'))}`;
}

// WOFF2 표준의 표 이름 가운데 여기서 쓰는 번호.
const TAG_CMAP = 0;
const TAG_GLYF = 10;
const TAG_LOCA = 11;

/**
 * WOFF2를 실제로 푼다. 흠이 있으면 던지고, 없으면 { data, tables }를 준다.
 * 글자 윤곽 표(glyf, loca)는 모양을 바꿔 담을 수 있다. 그래서 푼 크기는 저장 길이의 합과,
 * 적힌 totalSfntSize는 원래 길이(4바이트 맞춤)의 합과 견준다.
 */
function unpackWoff2(buf) {
  if (buf.length < 48) throw new Error('머리말이 잘림');
  if (buf.subarray(0, 4).toString('latin1') !== 'wOF2') throw new Error('WOFF2가 아님');
  if (buf.readUInt32BE(8) !== buf.length) throw new Error(`적힌 길이 ${buf.readUInt32BE(8)}와 실제 길이 ${buf.length}가 다름`);
  const count = buf.readUInt16BE(12);
  if (count === 0) throw new Error('글꼴 표가 없음');
  let at = 48;
  const byte = () => {
    if (at >= buf.length) throw new Error('글꼴 표 목록이 잘림');
    return buf[at++];
  };
  const base128 = () => {
    let n = 0;
    for (let i = 0; i < 5; i++) {
      const b = byte();
      if (i === 0 && b === 0x80) break;
      n = n * 128 + (b & 127);
      if (n > 0xffffffff) break;
      if (!(b & 128)) return n;
    }
    throw new Error('글꼴 표 길이를 읽을 수 없음');
  };
  const tables = [];
  let stored = 0;
  let sfnt = 12 + 16 * count;
  for (let i = 0; i < count; i++) {
    const flags = byte();
    const index = flags & 63;
    if (index === 63) for (let k = 0; k < 4; k++) byte();
    const original = base128();
    const version = flags >> 6;
    const transformed = index === TAG_GLYF || index === TAG_LOCA ? version !== 3 : version !== 0;
    const length = transformed ? base128() : original;
    tables.push({ index, offset: stored, length });
    stored += length;
    sfnt += Math.ceil(original / 4) * 4;
  }
  if (buf.readUInt32BE(16) !== sfnt) throw new Error(`적힌 전체 크기 ${buf.readUInt32BE(16)}와 표 길이의 합 ${sfnt}가 다름`);
  const end = at + buf.readUInt32BE(20);
  if (end > buf.length) throw new Error('압축된 자료가 잘림');
  let data;
  let used;
  try {
    const r = zlib.brotliDecompressSync(buf.subarray(at, end), { maxOutputLength: stored + 1, info: true });
    data = r.buffer;
    used = r.engine.bytesWritten;
  } catch { throw new Error('압축을 풀 수 없음'); }
  // 속을 0으로 덮어도 길이만큼은 풀릴 수 있다. 압축된 자료를 끝까지 다 썼는지도 본다.
  if (used !== end - at) throw new Error(`압축된 자료 ${end - at} 가운데 ${used}만 풀림`);
  if (data.length !== stored) throw new Error(`푼 크기 ${data.length}와 표 길이의 합 ${stored}가 다름`);
  return { data, tables };
}

/** WOFF2 속까지 온전한지. 흠이 없으면 빈 글. */
function inspectWoff2(buf) {
  try { unpackWoff2(buf); return ''; } catch (e) { return e.message; }
}

/** 글꼴에 없는 글자. 유니코드 글자표(cmap 4, 12 형식)를 직접 읽는다. */
function missingChars(buf, chars) {
  const { data, tables } = unpackWoff2(buf);
  const cmap = tables.find((t) => t.index === TAG_CMAP);
  if (!cmap) return [...chars];
  const d = data.subarray(cmap.offset, cmap.offset + cmap.length);
  const has = [];
  for (let i = 0; i < d.readUInt16BE(2); i++) {
    const platform = d.readUInt16BE(4 + i * 8);
    if (platform !== 0 && platform !== 3) continue;
    const s = d.subarray(d.readUInt32BE(8 + i * 8));
    const format = s.readUInt16BE(0);
    if (format === 12) {
      const groups = s.readUInt32BE(12);
      has.push((c) => {
        for (let g = 0; g < groups; g++) {
          const start = s.readUInt32BE(16 + g * 12);
          if (c >= start && c <= s.readUInt32BE(20 + g * 12)) return s.readUInt32BE(24 + g * 12) + c - start !== 0;
        }
        return false;
      });
    } else if (format === 4) {
      const x2 = s.readUInt16BE(6);
      has.push((c) => {
        for (let g = 0; g < x2; g += 2) {
          if (c > s.readUInt16BE(14 + g)) continue;
          const start = s.readUInt16BE(16 + x2 + g);
          if (c < start) return false;
          const delta = s.readUInt16BE(16 + 2 * x2 + g);
          const pos = 16 + 3 * x2 + g;
          const range = s.readUInt16BE(pos);
          const raw = range ? s.readUInt16BE(pos + range + 2 * (c - start)) : c;
          return (range && raw === 0 ? 0 : (raw + delta) & 0xffff) !== 0;
        }
        return false;
      });
    }
  }
  return [...chars].filter((ch) => !has.some((f) => f(ch.codePointAt(0))));
}

function inspectFonts(dir = ASSETS) {
  const bad = [];
  const hangul = new Set();
  for (const f of PAGES) for (const ch of read(f)) if (/[가-힣]/.test(ch)) hangul.add(ch);
  for (const font of FONTS) {
    const p = path.join(dir, font.file);
    if (!fs.existsSync(p)) { bad.push(`글꼴 없음: ${font.file}`); continue; }
    const buf = fs.readFileSync(p);
    const broken = inspectWoff2(buf);
    if (broken) { bad.push(`글꼴 깨짐: ${font.file} (${broken})`); continue; }
    if (sha256(buf) !== font.sha256 || !fs.existsSync(font.source) || sha256(fs.readFileSync(font.source)) !== font.sha256) {
      bad.push(`글꼴이 정본과 다름: ${font.file} (--fonts로 다시 넣기)`);
      continue;
    }
    const missing = font.hangul ? missingChars(buf, hangul) : [];
    if (missing.length) bad.push(`글꼴에 없는 글자: ${missing.join('')}`);
  }
  return bad;
}

/** 글꼴 저작권 안내가 전문 그대로인지. 줄끝 차이만 봐준다. */
function inspectLicense(file = path.join(ASSETS, 'OFL.txt')) {
  if (!fs.existsSync(file)) return ['글꼴 저작권 안내가 빠짐: OFL.txt'];
  return fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') === licenseText() ? [] : ['글꼴 저작권 안내가 전문과 다름: OFL.txt (--fonts로 다시 넣기)'];
}

async function check() {
  const bad = [...inspectPages(), ...await inspectData(), ...inspectFonts(), ...inspectLicense()];
  if (bad.length) {
    console.error(`고칠 것 ${bad.length}개\n- ${bad.join('\n- ')}`);
    process.exitCode = 1;
    return;
  }
  console.log('점검 통과: 과정 7개와 시범 수업 1개, 진행 형태 4개, 공개 금지어 0건, 말투와 문장 부호 0건, 인라인 코드 0건, 링크 정상, 글꼴 정상');
}

module.exports = { inspect, inspectTone, inspectLinks, TONE_RULES, EXTERNAL_LINKS, inspectPages, inspectCsp, inspectData, inspectFormats, inspectLicense, inspectWoff2, inspectFonts, missingChars, FONTS, PAGES, ASSETS, OUT_DIR };

if (require.main === module) {
  const args = process.argv.slice(2);
  const known = args.every((a) => ['--fonts', '--check'].includes(a));
  if (!args.length || !known) {
    console.error('쓰기: node tools/build-shift-lectures.js --fonts | --check');
    process.exitCode = 1;
  } else {
    if (args.includes('--fonts')) fonts();
    if (args.includes('--check')) check().catch((e) => { console.error(e); process.exitCode = 1; });
  }
}
