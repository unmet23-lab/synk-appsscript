#!/usr/bin/env node
'use strict';
/**
 * 네이버 클립 2단계 영구 자동화 — 최종 확인을 통과한 완성 편을 짝꿍 블로그로 공개 발행하고, PC 클립 스튜디오에 다음 19:00 공개 예약을 건다.
 *
 *   node tools/네이버클립/자동예약.js [--드라이런] [--채널 shift|brief] [--최대 <N>] [--제작포함] [--무음] [--지금 <ISO 시각>]
 *
 * 후보: ① 장부에서 status가 queued · blog_published인 항목(이어 하기) ② docs/마케팅/yuhobuilds_*(shift) · synkbrief_*(brief) 중
 *       게시/최종확인.json이 통과이고 excludePrefixes에 걸리지 않으며 장부에 없는 편.
 * 준비: 클립 꾸러미 폴더(기획 폴더 안, 클립_업로드_패키지.md가 그 편의 sourceDir을 가리키는 곳)에
 *       최종_클립판.mp4 · 블로그글_*.md · 〔그림N〕 파일이 모두 있어야 한다.
 *       --제작포함이면 꾸러미가 없는 편은 node tools/원격오푸스워커.js --로컬대체로 만들기를 맡긴 뒤 다시 본다.
 * 순서: ① 블로그 공개 발행 → 비로그인 확인 → 장부 blog_published 즉시 저장(중간에 끊겨도 이어 하기)
 *       ② 클립 19:00 공개 예약 → 장부 clip_scheduled · scheduledAt · draftId 저장 ③ 텔레그램 1통
 *
 * 종료 코드: 0 성공 또는 할 일 없음 · 1 하나라도 실패 · 2 인자/설정 오류 · 3 다른 실행이 잠금을 쥠
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const S = require('./lib/설정.js');
const G = require('./lib/스크립트생성.js');

const PLAN_ABS = path.join(S.REPO_ROOT, ...S.PLAN_DIR_REL.split('/'));

function abs(rel) { return path.join(S.REPO_ROOT, ...String(rel).split('/')); }

/** 기획 폴더에서 sourceDir을 가리키는 클립 꾸러미 폴더를 찾는다(장부에 이미 쓰인 꾸러미는 뺀다). */
function findPackageDirFor(sourceDir, ledger) {
  const used = new Set(ledger.items.map((it) => S.normRel(it.packageDir)));
  let dirs = [];
  try { dirs = fs.readdirSync(PLAN_ABS, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return ''; }
  for (const d of dirs.sort()) {
    const rel = `${S.PLAN_DIR_REL}/${d}`;
    if (used.has(rel)) continue;
    const pkg = path.join(PLAN_ABS, d, '클립_업로드_패키지.md');
    let text = '';
    try { text = fs.readFileSync(pkg, 'utf8'); } catch { continue; }
    if (text.includes(sourceDir)) return rel;
  }
  return '';
}

/** 꾸러미 준비 상태를 본다. */
function inspectPackage(packageDir) {
  const r = { packageDir, mp4: false, blogMd: '', images: {}, missingImages: [], pkg: null, blog: null, ready: false, problems: [] };
  if (!packageDir) { r.problems.push('클립 꾸러미 없음'); return r; }
  const dir = abs(packageDir);
  r.mp4 = fs.existsSync(path.join(dir, '최종_클립판.mp4'));
  if (!r.mp4) r.problems.push('최종_클립판.mp4 없음');
  let names = [];
  try { names = fs.readdirSync(dir); } catch { r.problems.push('꾸러미 폴더 없음'); return r; }
  const md = names.find((n) => /^블로그글_.*\.md$/.test(n));
  if (md) {
    r.blogMd = `${packageDir}/${md}`;
    r.blog = S.parseBlogMarkdown(fs.readFileSync(path.join(dir, md), 'utf8'));
  } else {
    r.problems.push('블로그글_*.md 없음');
  }
  const pkgPath = path.join(dir, '클립_업로드_패키지.md');
  if (fs.existsSync(pkgPath)) {
    r.pkg = S.parseUploadPackage(fs.readFileSync(pkgPath, 'utf8'));
    if (!r.pkg.description) r.problems.push('클립 설명란 없음');
  } else {
    r.problems.push('클립_업로드_패키지.md 없음');
  }
  if (r.blog) {
    for (const b of r.blog.blocks.filter((x) => x.type === 'image')) {
      const rel = r.pkg && r.pkg.images[String(b.slotIndex)];
      if (rel && fs.existsSync(abs(rel))) r.images[b.slotIndex] = rel;
      else r.missingImages.push(b.slotIndex);
    }
    if (r.missingImages.length) r.problems.push(`그림 파일 없음: ${r.missingImages.map((n) => `〔그림${n}〕`).join(', ')}`);
  }
  r.ready = r.problems.length === 0;
  return r;
}

/** 도입부 끝 문구: 첫 소제목 앞, 「안내:」가 아닌 마지막 문단의 끝 두 낱말. */
function deriveIntroEnd(blocks) {
  const firstHead = blocks.findIndex((b) => b.type === 'heading');
  const intro = blocks.slice(0, firstHead < 0 ? blocks.length : firstHead)
    .filter((b) => b.type === 'para' && !/^안내\s*[:：]/.test(b.text));
  const last = intro[intro.length - 1];
  if (!last) return '';
  const words = last.text.trim().split(/\s+/);
  return words.slice(-2).join(' ');
}

function nextItemId(ledger, channel) {
  let max = 0;
  for (const it of ledger.items) {
    const m = new RegExp(`^${channel}-(\\d+)$`).exec(it.id || '');
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${channel}-${String(max + 1).padStart(2, '0')}`;
}

function withHashtags(description, hashtags) {
  if (!hashtags || !hashtags.length || /(^|\s)#\S/.test(description)) return description;
  return `${description}\n\n${hashtags.join(' ')}`;
}

/** 채널별 할 일 계획(드라이런과 실제 실행이 같은 계획을 쓴다). */
function buildPlan(ledger, { now, channel, max }) {
  const candidates = S.findReadyCandidates(S.REPO_ROOT, ledger);
  const excluded = S.findExcluded(S.REPO_ROOT, ledger);
  const work = JSON.parse(JSON.stringify(ledger));
  const plan = {};
  for (const ch of S.CHANNELS) {
    if (channel && ch !== channel) continue;
    const resumable = ledger.items
      .filter((it) => it.channel === ch && (it.status === 'queued' || it.status === 'blog_published'))
      .map((it) => ({ kind: 'ledger', id: it.id, sourceDir: it.sourceDir, packageDir: it.packageDir, status: it.status, blogLogNo: it.blogLogNo || '' }));
    const fresh = candidates
      .filter((c) => c.channel === ch)
      .map((c) => ({ kind: 'new', id: '', sourceDir: c.sourceDir, packageDir: findPackageDirFor(c.sourceDir, ledger), status: 'new', blogLogNo: '' }));
    const all = [...resumable, ...fresh].map((x) => ({ ...x, readiness: inspectPackage(x.packageDir) }));
    // 이어 하기 → 준비된 새 편 → 준비 안 된 편 순서로 슬롯을 준다.
    const ordered = [...all.filter((x) => x.readiness.ready), ...all.filter((x) => !x.readiness.ready)];
    const chosen = [];
    for (const x of ordered) {
      if (chosen.length >= max) break;
      const slot = S.nextScheduleSlot(work, ch, now);
      work.items.push({ channel: ch, scheduledAt: slot.iso });
      chosen.push({ ...x, slot });
    }
    plan[ch] = { all, chosen };
  }
  return { plan, excluded, candidatesTotal: candidates.length };
}

function readinessLine(r) {
  return {
    packageDir: r.packageDir || null,
    mp4: r.mp4,
    blogMd: r.blogMd || null,
    images: Object.keys(r.images).length,
    missingImages: r.missingImages,
    ready: r.ready,
    problems: r.problems,
  };
}

function requestProduction(x, channel) {
  const dir = path.join(S.REPO_ROOT, '.tmp', 'naver-clip-auto');
  fs.mkdirSync(dir, { recursive: true });
  const name = path.basename(x.sourceDir);
  const file = path.join(dir, `지시문_${name}.md`);
  fs.writeFileSync(file, [
    `네이버 클립 ${channel} 채널용 클립 꾸러미를 만들어 주세요.`,
    `원천 편: ${x.sourceDir}`,
    `만들 곳: ${S.PLAN_DIR_REL}/ 아래 새 폴더(앞선 회차 폴더와 같은 짜임)`,
    '필요한 것: 최종_클립판.mp4, 블로그글_<번호>_<이름>.md(〔그림1〕 〔그림2〕 표시 포함), 클립_업로드_패키지.md(원천 편 경로, 〔그림N〕 파일 경로, 클립 제목, 클립 설명란 코드블록, 해시태그 5개)',
    '앞선 회차(회차05_흐린사진선명, 회차06_배경지우기)의 꾸러미를 본보기로 삼고, 게시와 커밋은 하지 마세요.',
    '',
  ].join('\n'));
  const r = spawnSync(process.execPath, [path.join(S.REPO_ROOT, 'tools', '원격오푸스워커.js'), '--로컬대체', '--지시문', file], {
    cwd: S.REPO_ROOT, stdio: 'inherit', timeout: 3 * 3600 * 1000,
  });
  return r.status === 0;
}

async function publishBlog(x, info, readiness, ledgerPath) {
  const blog = readiness.blog;
  const markerName = `synk-clip-blog-${Date.now()}.marker`;
  const imageFiles = Object.entries(readiness.images).map(([slot, rel]) => ({
    slotIndex: Number(slot),
    srcPath: abs(rel),
    dstName: `blog_img${slot}${path.extname(rel) || '.jpg'}`,
  }));
  const script = G.buildBlogPublishScript({
    blogId: info.blogId,
    title: blog.title,
    blocks: blog.blocks,
    imageFiles,
    category: info.blogCategory,
    tags: (readiness.pkg && readiness.pkg.hashtags.length ? readiness.pkg.hashtags : blog.tags).map((t) => t.replace(/^#/, '')),
    markerName,
  });
  const run = await S.runAsideScript({
    accountId: info.asideAccount,
    sessionsRoot: info.sessionsRoot,
    scriptText: script,
    stageFiles: imageFiles.map((f) => ({ markerName, srcPath: f.srcPath, dstName: f.dstName })),
    log: (s) => process.stdout.write(s),
  });
  const logNo = G.readMarker(run.stdout, 'PUBLISHED_LOG_NO');
  if (run.code !== 0 || !/^\d+$/.test(logNo)) {
    throw new Error(`블로그 발행 실패: ${run.timedOut ? '시간 초과' : (run.stderr.trim().split('\n').pop() || `종료 코드 ${run.code}`)}`);
  }
  const minSectionTitles = blog.blocks.filter((b) => b.type === 'heading').length;
  const minImages = imageFiles.length;
  const v = await S.verifyBlogPublic(info.blogId, logNo, { minImages, minSectionTitles });
  if (!v.ok) throw new Error(`블로그 공개 확인 실패(logNo ${logNo}): ${v.problems.join(', ')}`);
  const latest = S.loadLedger(ledgerPath);
  const row = latest.items.find((it) => it.id === x.id);
  Object.assign(row, {
    status: 'blog_published',
    blogLogNo: logNo,
    blogPublishedAt: new Date().toISOString(),
    introEnd: row.introEnd || deriveIntroEnd(blog.blocks),
    expectedSectionTitles: minSectionTitles,
    expectedImages: minImages,
  });
  S.saveLedgerAtomic(latest, ledgerPath);
  return logNo;
}

async function scheduleClip(x, info, readiness, slot, ledgerPath) {
  const mp4Src = path.join(abs(x.packageDir), '최종_클립판.mp4');
  const mp4Name = `clip_${Date.now()}.mp4`;
  const markerName = `synk-clip-mp4-${Date.now()}.marker`;
  const script = G.buildClipScheduleScript({
    mp4Name,
    mp4Size: fs.statSync(mp4Src).size,
    markerName,
    description: withHashtags(readiness.pkg.description, readiness.pkg.hashtags),
    blogTitleNeedle: readiness.blog.title.slice(0, 20),
    clipCat1: info.clipCat1,
    clipCat2: info.clipCat2,
    dateLabel: slot.dateLabel,
    dateText: slot.dateText,
    hour: slot.hour,
    min: slot.min,
  });
  const run = await S.runAsideScript({
    accountId: info.asideAccount,
    sessionsRoot: info.sessionsRoot,
    scriptText: script,
    stageFiles: [{ markerName, srcPath: mp4Src, dstName: mp4Name }],
    log: (s) => process.stdout.write(s),
  });
  const ok = G.readMarker(run.stdout, 'SCHEDULED_OK');
  const draftId = G.readMarker(run.stdout, 'DRAFT_ID');
  if (run.code !== 0 || !ok) {
    throw new Error(`클립 예약 실패${draftId ? `(드래프트 ${draftId}, 스튜디오에서 확인 필요)` : ''}: ${run.timedOut ? '시간 초과' : (run.stderr.trim().split('\n').pop() || `종료 코드 ${run.code}`)}`);
  }
  const latest = S.loadLedger(ledgerPath);
  const row = latest.items.find((it) => it.id === x.id);
  Object.assign(row, {
    status: 'clip_scheduled',
    scheduledAt: slot.iso,
    draftId,
    clipShareUrl: '',
    clipScheduledAt: new Date().toISOString(),
  });
  S.saveLedgerAtomic(latest, ledgerPath);
  return draftId;
}

async function main() {
  let args;
  try {
    args = S.parseArgs(process.argv.slice(2), ['채널', '최대', '지금', '장부']);
  } catch (e) {
    console.error(e.message);
    return 2;
  }
  if (args.채널 && !S.CHANNELS.includes(args.채널)) {
    console.error(`--채널은 ${S.CHANNELS.join(' 또는 ')}만 됩니다`);
    return 2;
  }
  const max = args.최대 === undefined ? 1 : Number(args.최대);
  if (!Number.isInteger(max) || max < 1 || max > 7) { console.error('--최대는 1~7 사이 정수여야 합니다'); return 2; }
  const now = args.지금 ? new Date(args.지금) : new Date();
  if (Number.isNaN(now.getTime())) { console.error('--지금 시각을 읽지 못했습니다'); return 2; }
  const ledgerPath = args.장부 || S.LEDGER_PATH;
  let ledger = S.loadLedger(ledgerPath);
  let { plan, excluded, candidatesTotal } = buildPlan(ledger, { now, channel: args.채널, max });

  if (args.드라이런) {
    const out = { mode: 'dry-run', now: now.toISOString(), maxPerChannel: max, candidatesTotal, excludedManual: excluded, channels: {} };
    for (const [ch, p] of Object.entries(plan)) {
      out.channels[ch] = {
        nextSlots: p.chosen.map((c) => ({ sourceDir: c.sourceDir, slot: c.slot.iso, dateLabel: c.slot.dateLabel })),
        nextSlotIfAny: S.nextScheduleSlot(ledger, ch, now).iso,
        candidates: p.all.map((c) => ({ kind: c.kind, id: c.id || null, status: c.status, sourceDir: c.sourceDir, readiness: readinessLine(c.readiness) })),
      };
    }
    console.log(`자동 예약 드라이런: 후보 ${candidatesTotal}편, 제외된 수동 편 ${excluded.length}편 (실제 변경 없음)`);
    for (const [ch, p] of Object.entries(plan)) {
      const ready = p.all.filter((c) => c.readiness.ready).length;
      console.log(`- ${ch}: 후보 ${p.all.length}편 중 준비됨 ${ready}편, 다음 19:00 슬롯 ${S.nextScheduleSlot(ledger, ch, now).dateLabel}`);
    }
    console.log(JSON.stringify(out, null, 2));
    return 0;
  }

  if (args.제작포함) {
    let asked = false;
    for (const [ch, p] of Object.entries(plan)) {
      for (const c of p.chosen) {
        if (!c.readiness.ready && c.kind === 'new' && !c.packageDir) {
          console.log(`[${ch}] ${c.sourceDir} 클립 꾸러미 만들기 맡김`);
          requestProduction(c, ch);
          asked = true;
        }
      }
    }
    if (asked) {
      ledger = S.loadLedger(ledgerPath);
      ({ plan, excluded, candidatesTotal } = buildPlan(ledger, { now, channel: args.채널, max }));
    }
  }

  const todo = [];
  for (const [ch, p] of Object.entries(plan)) for (const c of p.chosen) todo.push({ ...c, channel: ch });
  const readyTodo = todo.filter((c) => c.readiness.ready);
  const skipped = todo.filter((c) => !c.readiness.ready);
  if (!readyTodo.length) {
    console.log('자동 예약할 준비된 편 없음');
    for (const s of skipped) console.log(`- ${s.channel} ${s.sourceDir}: ${s.readiness.problems.join(', ')}`);
    return 0;
  }

  let accounts;
  try {
    accounts = S.loadAccounts();
  } catch (e) {
    console.error(e.message);
    return 2;
  }

  const results = [];
  try {
    await S.withClipLock(async () => {
      await S.ensureAsideReady();
      for (const c of readyTodo) {
        const info = accounts[c.channel];
        if (!info) { results.push({ ref: c.sourceDir, ok: false, error: `계정 설정에 ${c.channel} 채널이 없습니다` }); continue; }
        try {
          // 새 편은 장부에 queued로 먼저 올린다.
          if (c.kind === 'new') {
            const l = S.loadLedger(ledgerPath);
            c.id = nextItemId(l, c.channel);
            l.items.push({
              id: c.id,
              channel: c.channel,
              title: (c.readiness.pkg && c.readiness.pkg.title) || c.readiness.blog.title,
              sourceDir: c.sourceDir,
              packageDir: c.packageDir,
              status: 'queued',
              scheduledAt: '',
              blogLogNo: '',
              clipShareUrl: '',
              queuedAt: new Date().toISOString(),
            });
            S.saveLedgerAtomic(l, ledgerPath);
          }
          const current = S.loadLedger(ledgerPath).items.find((it) => it.id === c.id);
          let logNo = current.blogLogNo;
          if (current.status !== 'blog_published' || !logNo) {
            console.log(`[${c.id}] 짝꿍 블로그 발행 시작`);
            logNo = await publishBlog(c, info, c.readiness, ledgerPath);
          }
          // 다른 실행이 그사이 장부를 바꿨을 수 있으니 슬롯을 다시 계산한다.
          const l2 = S.loadLedger(ledgerPath);
          const others = { ...l2, items: l2.items.filter((it) => it.id !== c.id) };
          const slot = S.nextScheduleSlot(others, c.channel, now);
          console.log(`[${c.id}] 클립 ${slot.dateLabel} 19:00 공개 예약 시작`);
          const draftId = await scheduleClip(c, info, c.readiness, slot, ledgerPath);
          results.push({ ref: c.id, ok: true, logNo, draftId, slot: slot.iso, blog: `https://blog.naver.com/${info.blogId}/${logNo}` });
        } catch (e) {
          results.push({ ref: c.id || c.sourceDir, ok: false, error: e.message });
        }
      }
    });
  } catch (e) {
    if (e.code === 'LOCKED') { console.log(e.message); return 3; }
    results.push({ ref: '(전체)', ok: false, error: e.message });
  }

  const okN = results.filter((r) => r.ok).length;
  const lines = [`네이버 클립 자동 예약: 완료 ${okN}건, 실패 ${results.length - okN}건, 준비 안 됨 ${skipped.length}건`];
  for (const r of results) {
    lines.push(r.ok ? `· ${r.ref} 블로그 ${r.blog} · 클립 ${r.slot.slice(0, 10)} 19:00 예약(드래프트 ${r.draftId || '?'})` : `· ${r.ref} 실패: ${r.error}`);
  }
  for (const s of skipped) lines.push(`· ${path.basename(s.sourceDir)} 준비 안 됨: ${s.readiness.problems.join(', ')}`);
  const summary = lines.join('\n');
  console.log(summary);
  if (!args.무음) await S.notifyTelegram(summary);
  return results.every((r) => r.ok) ? 0 : 1;
}

if (require.main === module) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(e.stack || e.message); process.exitCode = 1; });
}

module.exports = { buildPlan, inspectPackage, deriveIntroEnd, findPackageDirFor, nextItemId, withHashtags };
