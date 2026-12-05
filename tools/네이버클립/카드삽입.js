#!/usr/bin/env node
'use strict';
/**
 * 네이버 클립 1단계 영구 자동화 — 공개 시각이 지난 클립의 공식 공유 주소(naver.me)를 짝꿍 블로그 도입부 아래에 링크 카드로 넣는다.
 *
 *   node tools/네이버클립/카드삽입.js [--드라이런] [--채널 shift|brief] [--id <항목>] [--무음] [--지금 <ISO 시각>]
 *
 * 대상: 장부(자동화_장부.json)에서 status === 'clip_scheduled'이고 scheduledAt이 지난 항목.
 * 한 채널에 밀린 항목이 여럿이면 늦게 예약된 것부터 처리한다(그리드 맨 앞의 새 클립이 가장 늦게 공개된 편이므로).
 * 끝나면 비로그인으로 공개 글을 다시 읽어 카드와 공유 주소를 확인한 뒤에만 장부를 card_embedded로 바꾼다.
 *
 * 종료 코드: 0 성공 또는 할 일 없음 · 1 하나라도 실패 · 2 인자/설정 오류 · 3 다른 실행이 잠금을 쥠
 */
const S = require('./lib/설정.js');
const G = require('./lib/스크립트생성.js');

function channelInfo(accounts, ch) {
  return accounts && accounts[ch] ? accounts[ch] : S.CHANNEL_DEFAULTS[ch];
}

function pickTargets(ledger, { now, channel, id }) {
  return ledger.items
    .filter((it) => it.status === 'clip_scheduled')
    .filter((it) => it.scheduledAt && new Date(it.scheduledAt) <= now)
    .filter((it) => !channel || it.channel === channel)
    .filter((it) => !id || it.id === id)
    .sort((a, b) => (a.channel === b.channel
      ? new Date(b.scheduledAt) - new Date(a.scheduledAt)
      : a.channel.localeCompare(b.channel)));
}

function criteria(it, info) {
  return {
    id: it.id,
    channel: it.channel,
    title: it.title,
    scheduledAt: it.scheduledAt,
    blogId: info.blogId,
    blogLogNo: it.blogLogNo,
    clipHandle: info.clipHandle,
    introEnd: it.introEnd || '',
    minSectionTitles: it.expectedSectionTitles || 1,
    minImages: it.expectedImages || 0,
  };
}

async function main() {
  let args;
  try {
    args = S.parseArgs(process.argv.slice(2), ['채널', 'id', '지금', '장부']);
  } catch (e) {
    console.error(e.message);
    return 2;
  }
  if (args.채널 && !S.CHANNELS.includes(args.채널)) {
    console.error(`--채널은 ${S.CHANNELS.join(' 또는 ')}만 됩니다`);
    return 2;
  }
  const now = args.지금 ? new Date(args.지금) : new Date();
  if (Number.isNaN(now.getTime())) { console.error('--지금 시각을 읽지 못했습니다'); return 2; }
  const ledgerPath = args.장부 || S.LEDGER_PATH;
  const ledger = S.loadLedger(ledgerPath);
  const targets = pickTargets(ledger, { now, channel: args.채널, id: args.id });

  if (!targets.length) {
    console.log('카드 삽입 대기 항목 없음');
    return 0;
  }

  if (args.드라이런) {
    const out = {
      mode: 'dry-run',
      now: now.toISOString(),
      count: targets.length,
      targets: targets.map((it) => criteria(it, S.CHANNEL_DEFAULTS[it.channel])),
      checks: '공개 PostView: HTTP 200 · 소제목 ≥ minSectionTitles · 이미지 ≥ minImages · 링크 카드(og+oembed) ≥ 1 · 〔그림 0 · 공유 주소 포함',
    };
    console.log(`카드 삽입 대상 ${targets.length}건 (드라이런, 실제 변경 없음)`);
    console.log(JSON.stringify(out, null, 2));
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
      for (const it of targets) {
        const info = channelInfo(accounts, it.channel);
        if (!accounts[it.channel]) {
          results.push({ id: it.id, ok: false, error: `계정 설정에 ${it.channel} 채널이 없습니다` });
          continue;
        }
        const c = criteria(it, info);
        const fresh = S.loadLedger(ledgerPath);
        const known = fresh.items.map((x) => x.clipShareUrl).filter(Boolean);
        const script = G.buildShareAndEmbedScript({
          clipHandle: info.clipHandle,
          knownShareUrls: known,
          blogId: info.blogId,
          logNo: it.blogLogNo,
          introEnd: c.introEnd,
          minSectionTitles: c.minSectionTitles,
          minImages: c.minImages,
          titleNeedle: String(it.title || '').slice(0, 14),
        });
        console.log(`[${it.id}] 공유 주소 찾기와 카드 넣기 시작`);
        const run = await S.runAsideScript({
          accountId: info.asideAccount,
          sessionsRoot: info.sessionsRoot,
          scriptText: script,
          log: (s) => process.stdout.write(s),
        });
        const shareUrl = G.readMarker(run.stdout, 'EMBEDDED_OK');
        if (run.code !== 0 || !/^https:\/\/naver\.me\/\w+$/.test(shareUrl)) {
          const why = run.timedOut ? '시간 초과' : (run.stderr.trim().split('\n').pop() || `종료 코드 ${run.code}`);
          results.push({ id: it.id, ok: false, error: `Aside 실행 실패: ${why}` });
          continue;
        }
        if (known.includes(shareUrl)) {
          results.push({ id: it.id, ok: false, error: `이미 장부에 있는 공유 주소: ${shareUrl}` });
          continue;
        }
        const v = await S.verifyBlogPublic(info.blogId, it.blogLogNo, {
          expectOgLink: true,
          expectShareUrl: shareUrl,
          minImages: c.minImages,
          minSectionTitles: c.minSectionTitles,
        });
        if (!v.ok) {
          results.push({ id: it.id, ok: false, shareUrl, error: `공개 글 확인 실패: ${v.problems.join(', ')}` });
          continue;
        }
        const latest = S.loadLedger(ledgerPath);
        const row = latest.items.find((x) => x.id === it.id);
        row.status = 'card_embedded';
        row.clipShareUrl = shareUrl;
        row.embeddedAt = new Date().toISOString();
        S.saveLedgerAtomic(latest, ledgerPath);
        results.push({ id: it.id, ok: true, shareUrl, url: `https://blog.naver.com/${info.blogId}/${it.blogLogNo}` });
        console.log(`[${it.id}] 완료: ${shareUrl}`);
      }
    });
  } catch (e) {
    if (e.code === 'LOCKED') { console.log(e.message); return 3; }
    results.push({ id: '(전체)', ok: false, error: e.message });
  }

  const okN = results.filter((r) => r.ok).length;
  const lines = [`네이버 클립 카드 넣기: 완료 ${okN}건, 실패 ${results.length - okN}건`];
  for (const r of results) lines.push(r.ok ? `· ${r.id} 완료 ${r.url} (${r.shareUrl})` : `· ${r.id} 실패: ${r.error}`);
  const summary = lines.join('\n');
  console.log(summary);
  if (!args.무음) await S.notifyTelegram(summary);
  return results.every((r) => r.ok) ? 0 : 1;
}

if (require.main === module) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(e.stack || e.message); process.exitCode = 1; });
}

module.exports = { pickTargets, criteria };
