// 예약 사본이 지워진 뒤에도 남은 구현 가지를 추적한다. 읽기 전용이며 다른 회차의 커밋을 올리거나 정리하지 않는다.
import { execFileSync } from 'node:child_process';
const 보류시간=4*3600000;
const 시작=/^wsched\/origin-build-(shift|enter)-(?:[a-f0-9]{24}|\d{4}-\d{4}-\d+)$/;

export function 미반영확인(root,ms) {
  const 목록=[],seen=new Set();
  let 대기=0,누락=0;
  // Windows의 동시 작업으로 Git 한 번이 5초를 넘겨도 전체 조회 상한 안에서 기다린다.
  const 끝=performance.now()+45000;
  const git=(...args)=>execFileSync('git',['--no-replace-objects',...args],{cwd:root,
    encoding:'utf8',windowsHide:true,timeout:Math.min(15000,Math.max(1,Math.floor(끝-performance.now()))),maxBuffer:1024*1024,stdio:['ignore','pipe','ignore']}).trimEnd();
  try {
    const master=git('rev-parse','--verify','refs/remotes/origin/master^{commit}');
    const rows=git('for-each-ref','--no-merged='+master,'--sort=-committerdate','--format=%(refname:short) %(objectname) %(committerdate:unix)',
      'refs/heads/wsched/origin-build-*').split('\n').filter(Boolean);
    // 이미 반영된 다른 해시와 중복은 결과 상한에 넣지 않는다. 총 조회 시간과 결과 수는 제한한다.
    const branches=rows.filter(line=>시작.test(line.split(' ')[0]));
    for(const [i,line] of branches.entries()) {
      if (목록.length>=20 || performance.now()>=끝) { 누락+=branches.length-i; break; }
      const [ref,sha,초]=line.split(' '),줄기=시작.exec(ref)[1];
      if (!/^[0-9a-f]{40}$/.test(sha) || !/^\d+$/.test(초)) { 누락++; continue; }
      if (seen.has(sha)) continue;
      seen.add(sha);
      if (ms-Number(초)*1000<보류시간) { 대기++; continue; }
      try {
        const boards=git('diff','--name-only','--no-renames','-z',master+'...'+sha,'--','docs/오리진/판/')
          .split('\0').filter(p=>/^docs\/오리진\/판\/[A-Za-z0-9-]+\.md$/.test(p));
        if (!boards.length) { 목록.push({줄기,커밋:sha.slice(0,10),종류:'작업판 확인 필요'}); continue; }
        누락+=Math.max(0,boards.length-5);
        for(const file of boards.slice(0,5)) {
          if (performance.now()>=끝) { 누락++; break; }
          const local=git('show',sha+':'+file);
          const remote=git('ls-tree','--name-only',master,'--',file)?git('show',master+':'+file):'';
          const history=local.split(/^## 기록\s*$/m).at(1)?.split(/\r?\n/).filter(x=>/^- \d{4}-\d\d-\d\d /.test(x));
          const last=history?.at(-1);
          // 다른 해시로 이어 올렸거나 이후에 다른 회차가 기록을 더해도 같은 완료 줄을 두 번 알리지 않는다.
          const state=s=>/^- 상태:\s*([가-힣]+)/m.exec(s)?.[1]??'미확인';
          if (last && remote.split(/\r?\n/).includes(last) && state(remote)==='반영됨') continue;
          if (목록.length>=20) { 누락++; continue; }
          목록.push({줄기,커밋:sha.slice(0,10),작업:file.slice(file.lastIndexOf('/')+1,-3),
            로컬:state(local),원격:state(remote),종류:state(local)==='반영됨'?'완료 기록 대조':'후속 작업 확인'});
        }
      } catch { 누락++; }
    }
    return {상태:누락?'일부 확인 필요':'정상',대기,누락,목록};
  } catch { return {상태:'조회 실패',대기,누락,목록}; }
}

export function 미반영안내(보고,결과) {
  보고.미반영=결과;
  const 줄=결과.목록.map(x=>'오리진 예약 확인 '+x.커밋+'  '+(x.작업?x.작업+'  로컬 '+x.로컬+', 원격 '+x.원격:x.종류));
  if (결과.상태!=='정상') 줄.push('오리진 예약의 원격 반영 여부를 모두 확인하지 못했습니다.');
  보고.요점.push(...줄);
}
