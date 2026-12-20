'use strict';

const fs = require('node:fs');
const path = require('node:path');

// 서버 보고를 덮지 않는다. PC 기본 계정이 같은 후보에서 추가로 고른 제안만 보고한다.
function 추가추천(folder) {
  try {
    const read = name => JSON.parse(fs.readFileSync(path.join(folder, name+'.json'),'utf8'));
    const report = read('합침'), pc = read('답_sol');
    if (!report.답세션?.some(s=>s.누가==='carbon' && s.결과==='받음') ||
        pc.모델출처 !== '기본' || pc.결과 !== '받음' || pc.누가 !== 'sol') return [];
    const seen = new Set(report.fit.map(x=>x.id));
    const known = new Set(read('후보').후보.map(x=>x.id));
    return pc.고른답.fit.filter(x=>{
      if (!known.has(x.id) || seen.has(x.id) || !/^(gh:|hf:)[\w.:/-]{1,150}$/.test(x.id)) return false;
      seen.add(x.id);
      return true;
    });
  } catch { return []; }
}

function 전날실적(root, now, local, oss = path.join(path.dirname(root),'SYNK-보관함','오픈소스조사')) {
  const 전날 = new Date(now.getTime() - 15 * 3600000).toISOString().slice(0, 10);
  const 날짜 = (t) => Number.isFinite(Date.parse(t)) ? new Date(Date.parse(t) + 9 * 3600000).toISOString().slice(0, 10) : '';
  const 읽기 = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
  const 결과 = [];
  const 대기 = Object.values(읽기(path.join(local, 'telegram-actions', 'state.json'))?.items || {});
  const 회신 = 대기.filter(x => x?.kind === 'inquiry-reply' && x.status === 'pending').length;
  if (회신) 결과.push({ id: 'inquiry-approval', title: '문의 답장 승인 대기 ' + 회신 + '건' });
  const 마지막 = new Map(), 단계 = new Set();
  try {
    for (const line of fs.readFileSync(path.join(root,'.tmp','수집','기록.jsonl'),'utf8').split('\n')) {
      let r;
      try { r = JSON.parse(line); } catch { continue; }
      if (typeof r?.회차 === 'string' && r.회차.startsWith(전날 + ' ') && r.id) 마지막.set(r.id + ' ' + r.회차, r);
    }
  } catch { /* 기록이 없으면 결과를 추정하지 않는다 */ }
  const 일부 = [...마지막.values()].filter(r => r.결과 === '받음' && Number.isInteger(r.요약?.성공) && r.요약.성공 < r.요약.전체);
  for (const r of 일부) {
    for (const d of Array.isArray(r.요약.단계) ? r.요약.단계 : []) {
      if (['실패','막힘'].includes(d?.상태) && /^[가-힣a-zA-Z0-9-]{1,24}$/.test(d.이름)) 단계.add(d.이름);
    }
  }
  if (일부.length) 결과.push({id:'collect-incomplete', title:'어제 수집한 자료 중 일부 단계 미완료 ' + 일부.length + '회', detail:[...단계].join(', ')});
  const 상태 = 읽기(path.join(local, 'claude-sched','state.json'))?.tasks || {};
  const 기획 = 상태['synk-monday-trend-scan-2'];
  if (날짜(기획?.lastRunAt) === 전날 && ['failed','timeout','all_limited','push_failed'].includes(기획.lastStatus)
    && 읽기(path.join(root,'.tmp','수요스캔',전날,'기획인계.json'))?.날짜 === 전날) {
    결과.push({id:'trend-incomplete',title:'어제 수요 자료의 기획 작업이 멈췄어요',detail:'기존 기획인계.json에서 이어갈 수 있습니다.'});
  }
  const 영업 = path.join(root,'.tmp','레이더');
  if (fs.existsSync(영업)) {
    const jobs = require('../수집서버/목록.json').jobs;
    const 누락 = [['pulse-briefs-grok','PULSE'],['shift-b2b-leads-grok','SHIFT']]
      .filter(([id]) => jobs.find(j=>j.id===id)?.schedule.times.some(t=>
        !fs.existsSync(path.join(영업,전날,'서버_'+id+'-'+t.replace(':','')+'.json')))).map(([,name])=>name);
    if (누락.length) 결과.push({id:'sales-source-missing',title:전날+' '+누락.join(', ')+' 영업 조사 결과가 도착하지 않았습니다.',detail:'제안 대기 건수와 별도로 수집 서버의 실행 상태를 확인하세요.'});
  }
  const 검토위치 = path.join(root,'.tmp','수요스캔',전날,'기획검토.md');
  let 검토 = '';
  if (fs.existsSync(검토위치)) {
    const n = fs.readFileSync(검토위치,'utf8').match(/^- \[/gm)?.length || 0;
    검토 = ', 기획 검토 원본 ' + n + '개';
  }
  const 게시대기 = 읽기(path.join(root,'.tmp','서버자동화','post-perf-pending.json'));
  if (게시대기?.pushPending === true && 게시대기.ledgerPushed === true && now.getTime()-Date.parse(게시대기.at)>3*3600000)
    결과.push({id:'perf-summary-pending',title:'게시 성과 장부를 반영했지만 요약을 아직 올리지 못했어요'});
  const 완료 = Object.entries(상태).filter(([id, v]) => /^synk-daily-(lab|lab-versions|synkbrief|yuhobuilds|threads)$/.test(id) && 날짜(v?.lastSuccessAt) === 전날).length;
  const 받은수 = [...마지막.values()].filter(r => r.결과 === '받음').length;
  const 목록 = 추가추천(path.join(oss,전날));
  const 보충 = 목록.length ? '\n오픈소스 추가 추천 ' + 목록.length + '건  ' + 목록[0].id.slice(0,55) +
    '  ' + String(목록[0].where || '').replace(/[\r\n<>]/g,' ').slice(0,44) + ' (답_sol.json)' : '';
  const 실적 = (마지막.size || 완료 || 검토 ? '어제 진행 결과  수집 ' + 받은수 + '/' + 마지막.size + '회 수신, 제작 예약 ' + 완료 + '종 성공' + 검토 : '') + 보충;
  return { 실적, 결과: 결과.map(e => ({ ...e, kind:'automation_results', needs_attention:true, notify:true })) };
}

// 이미 작성된 로컬 초안만 연결한다. 원격 자료에서 받은 임의 경로와 링크 문법은 허용하지 않는다.
function 영업목록(folder, radar) {
  const rows = [];
  const root = fs.realpathSync(folder);
  for (const [name, list] of [['제안초안',radar?.pendingBriefs],['해외리드초안',radar?.pendingLeads]]) {
    for (const item of Array.isArray(list) ? list : []) {
      if (typeof item?.draft !== 'string') continue;
      let p;
      try { p = fs.realpathSync(item.draft); } catch { continue; }
      const rel = path.relative(root,p).split(path.sep);
      if (rel.length !== 3 || rel[0] !== name || !/^\d{4}-\d{2}-\d{2}$/.test(rel[1]) || !/\.md$/i.test(p)) continue;
      const title = String(item.title || name).replace(/[\r\n<>\[\]\\]/g,' ').slice(0,140);
      const link = rel.map(s=>encodeURIComponent(s).replace(/\(/g,'%28').replace(/\)/g,'%29')).join('/');
      rows.push('- ' + rel[1] + ' [' + title + '](' + link + ')');
    }
  }
  if (!rows.length) return 0;
  const dest = path.join(root, '영업검토.md');
  const tmp = dest + '.' + process.pid + '.tmp';
  const board = path.join(require('node:os').homedir(),'Documents','SYNK-보관함','홍보마케팅','뮤즈','수주목록.md');
  const ongoing = fs.existsSync(board) ? '[이전 초안과 진행 중인 의뢰, 제출 후속 목록]('+require('node:url').pathToFileURL(board).href+')\n\n' : '';
  fs.writeFileSync(tmp,'# 검토할 영업 초안\n\n'+ongoing+'아래는 새 알림입니다. 발송 전 공고 마감과 외주 가능 여부를 확인하세요.\n\n' + rows.sort().join('\n') + '\n',{flag:'wx'});
  fs.renameSync(tmp,dest);
  return rows.length;
}
module.exports = { 전날실적, 영업목록, 추가추천 };
