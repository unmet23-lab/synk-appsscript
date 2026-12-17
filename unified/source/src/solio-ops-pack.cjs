'use strict';

const path = require('node:path').posix;
const {hash, key, safe, ext, indexFiles, archive, inspect} = require('./solio-ops-pack-files.cjs');
const {taxCard} = require('./solio-ops-pack-tax.cjs');

const schemas = {
  납품:['건번호','고객','약속파일','최종파일','원본파일','참조파일','사용안내','정산안내','공유주소','공유확인'],
  카드거래:['거래번호','날짜','가맹점','금액','통화'],
  영수증:['거래번호','날짜','가맹점','금액','통화','파일'],
};
const guide = {
  납품:[
    '건번호는 고객마다 구분하고, 약속한 파일마다 한 줄씩 적으세요. 예를 들어 건번호가 A01이면 납품/A01/표지3.png를 넣고 최종파일에 표지3.png, 약속파일에는 고객에게 보일 표지.png를 씁니다.',
    '원본파일은 원본/A01/ 안의 파일명입니다. 비우면 이름을 바꾸기 전 최종파일을 백업합니다. 참조파일은 함께 전달할 약속파일의 경로입니다. 여러 개면 |로 구분하세요. 하위 폴더는 /로 구분합니다.',
    '사용안내는 파일별로, 정산안내는 건별로 고객에게 알릴 내용만 적으세요. 공유주소는 해당 고객의 접근 권한을 직접 확인한 https 주소만 적고 같은 줄의 공유확인에 예를 쓰세요. 비워 두면 첨부용 문안을 만듭니다.',
    '최종본은 TXT, MD, JSON, DOCX, XLSX, HWP, HWPX, PDF, PNG, JPG, WEBP, MP4, MOV를 지원합니다. 글은 UTF-8로 저장하세요. 이미지, PDF, 영상은 파일 구조를 검사하므로 내용은 직접 확인해 주세요.',
  ].join('\n'),
  카드거래:'거래번호는 다른 달과도 겹치지 않게 적으세요. 예를 들어 T101, 2026-12-14, 종이상점, 12000, KRW 순입니다. 환불은 별도 거래번호로 음수를 적으세요. 통화는 KRW, USD 등 세 글자로 적고 원화는 정수로 적습니다.',
  영수증:'영수증 한 장마다 카드거래와 같은 항목을 적고 마지막 칸에 증빙/ 아래 파일 경로를 적으세요. 예를 들어 증빙/12월/종이상점.pdf라면 12월/종이상점.pdf입니다. PDF, PNG, JPG, WEBP, UTF-8 TXT를 지원합니다. 거래번호를 비우면 날짜, 가맹점, 금액, 통화가 유일하게 맞는 경우만 연결합니다. 영수증을 직접 열어 입력값을 확인해 주세요.',
};

const list = value => value ? value.split('|').map(s => s.trim()) : [];
const typo = text => text.match(/\b(?:TODO|FIXME|TBD)\b|\{\{[^{}\n]*\}\}|\[(?:고객명|회사명|이름|금액|날짜)\]|#(?:REF!|DIV\/0!|NAME\?)|됬|됍니다|안되요|감사함니다|연락드리겠읍니다|있읍니다|없읍니다|뵈요|(?:합니다|입니다)(?:합니다|입니다)/i)?.[0];

function missingRefs(name, text, promised, warnings) {
  const missing = [];
  const refs = /!?\[[^[\]\n]*\]\([ \t]*<?([^)\n>]+)>?\)|\b(?:src|href)\s*=\s*["']([^'"\n]+)["']|(?:^|\n)[ \t]*(?:참조|첨부)(?:파일)?[ \t]*[:：][ \t]*([^\n]+)/gi;
  for (const m of text.matchAll(refs)) {
    if (missing.length >= 5) break;
    let ref = (m[1] || m[2] || m[3]).trim().split(/[?#]/)[0];
    if (!ref || /^(?:https?:|mailto:|tel:|data:)/i.test(ref)) continue;
    if (ref.startsWith('/') || ref.length > 2048) continue;
    ref = ref.replace(/\s+"[^"]*"$/,'');
    try { ref = decodeURIComponent(ref); } catch { continue; }
    // 공문의 참조 부서, 첨부 부수, 웹사이트 경로까지 파일명으로 간주하지 않는다.
    if (!/\.[a-z0-9]{1,12}$/i.test(ref)) continue;
    const dest = path.join(path.dirname(name),ref);
    if (safe(dest) && promised.has(dest)) continue;
    if (m[1] && ext(name)==='.md') missing.push(ref.slice(0,220));
    else if (warnings.length < 10) warnings.push(name + '  본문에 적은 파일을 함께 보낼지 확인하세요. ' + ref.slice(0,220));
  }
  return missing;
}

async function delivery(rows, ctx, lookup) {
  const {건번호:job, 고객:customer} = rows[0];
  const id = 'pack-delivery-' + hash(key(job)).slice(0,24);
  const card = {id, kind:'delivery'};
  const warn = detail => ({...card, title:(job || '납품') + ' 확인 필요', detail, blocked:true});
  if (!safe(job) || job.includes('/') || job.length>50 || !customer || customer.length>100 ||
      /[\p{Cc}\p{Cf}]/u.test(customer) || rows.some(r=>r.고객!==customer || r.건번호!==job)) {
    return warn('사업자료.xlsx의 납품 시트에서 건번호와 고객을 확인하세요. 건번호 하나에는 고객 한 명의 파일만 연결할 수 있습니다.');
  }
  const issues = [], warnings = [], finals = [], originals = new Map(), seen = new Set();
  const promised = new Set(rows.map(r=>r.약속파일));
  const names = new Set(rows.map(r=>key(r.약속파일)));
  if (names.size !== rows.length) issues.push('약속파일의 이름이 중복됩니다.');
  const settlement = new Set(rows.map(r=>r.정산안내).filter(Boolean));
  if (settlement.size > 1) issues.push('이 건의 정산안내가 서로 다릅니다.');
  const links = new Set();
  for (const row of rows) {
    const {최종파일:source, 약속파일:name} = row;
    if (!safe(name) || !safe(source) || ext(name)!==ext(source)) {
      issues.push('약속파일과 최종파일의 경로 및 확장자를 확인하세요. ' + (source || name || '빈칸'));
      continue;
    }
    for (let dir = path.dirname(name); dir !== '.'; dir = path.dirname(dir)) {
      if (names.has(key(dir))) issues.push(dir + ' 이름이 파일과 폴더에 겹칩니다.');
    }
    const file = lookup('납품/' + job + '/' + source);
    if (file.error) { issues.push(source + '  ' + file.error); continue; }
    if (seen.has(file.digest)) { issues.push(source + '  최종파일 내용이 중복됩니다.'); continue; }
    seen.add(file.digest);
    const {text, error} = await inspect(file,false,ctx.signal);
    if (error) { issues.push(source + '  ' + error); continue; }
    const problem = typo([text, row.사용안내, row.정산안내].join('\n'));
    if (problem) warnings.push(source + '  오타나 미완성 문구인지 확인하세요. ' + problem.slice(0,40));
    const refs = list(row.참조파일).filter(ref=>!promised.has(ref) || ref===name);
    refs.push(...missingRefs(name,text,promised,warnings));
    if (refs.length) issues.push(source + '  참조파일이 빠졌습니다. ' + refs.join(', '));
    finals.push({...file, name});
    if (row.원본파일) {
      for (const ref of list(row.원본파일)) {
        const original = lookup('원본/' + job + '/' + ref);
        if (original.error) issues.push('원본 ' + ref + '  ' + original.error);
        else originals.set(original.name, {...original, name:'원본/' + ref});
      }
    } else originals.set(file.name, {...file, name:'납품/' + source});
    if (row.공유확인 === '예') {
      const url = URL.parse(row.공유주소);
      if (!/^https:\/\//i.test(row.공유주소) || url?.protocol !== 'https:' || url.username || url.password || /[\s\\]/.test(row.공유주소)) {
        issues.push('고객에게 전달할 공유주소가 올바른 https 주소인지 확인하세요.');
      } else links.add(row.공유주소);
    }
  }
  if (links.size>1 || (links.size && rows.some(r=>r.공유주소 && (r.공유확인 !== '예' || !links.has(r.공유주소))))) {
    issues.push('이 건의 공유주소 또는 확인 기록이 서로 다릅니다.');
  }
  if (rows.some(r=>[r.정산안내,r.사용안내].some(s=>/https?:\/\//i.test(s)))) {
    issues.push('안내문 안의 주소는 공유주소 칸으로 옮기고 고객이 접근할 수 있는지 확인하세요.');
  }
  if (issues.length) return warn([...new Set(issues)].join('\n'));
  const backup = [...originals.values()];
  const [url] = links;
  const zipName = job + '-납품.zip';
  const files = rows.map(r=>r.약속파일).join(', ');
  const usage = ['압축을 푼 뒤 폴더 구조를 그대로 유지해 주세요.',
    ...rows.map(r=>r.약속파일 + (r.사용안내 ? '\n' + r.사용안내 : ''))].join('\n\n');
  const note = [...settlement][0] || '정산 내역이나 결제 일정에 관해 확인하실 사항이 있으면 회신 부탁드립니다.';
  const mail = ['제목  ' + customer + '님께 최종 파일을 보내드립니다', '',
    customer + '님, 안녕하세요.', '약속드린 파일 ' + finals.length + '개를 보내드립니다.',
    url ? '아래 주소에서 내려받으실 수 있습니다.\n' + url : '첨부한 ' + zipName + ' 파일을 열어 주세요.',
    files, '', '함께 보내드린 사용 안내를 참고해 주세요. 감사합니다.'].join('\n');
  const value = hash(JSON.stringify([rows, finals.map(f=>f.digest), backup.map(f=>f.digest), warnings]));
  const approved = ctx.state?.[id] === value;
  const detail = ['납품  ' + job + '  ' + customer,
    ...finals.map((f,i)=>rows[i].최종파일 + ' → ' + f.name + ' (' + f.bytes.length.toLocaleString('ko') + '바이트, ' + f.digest.slice(0,10) + ')'),
    '개인 보관용 백업  ' + backup.map(f=>f.name).join(', '),
    '목록에 없는 파일은 제외합니다. 사진, PDF, 영상의 내용은 직접 확인해 주세요.',
    !url && rows.some(r=>r.공유주소) && '직접 확인하지 않은 공유주소는 메일에서 제외했습니다.',
    approved ? '고객용 ZIP과 개인용 백업을 따로 저장합니다. 메일은 직접 보내세요.' : '고객과 파일을 확인하면 ZIP을 만들 수 있습니다.',
  ].filter(Boolean).join('\n');
  if (warnings.length && !approved && ctx.state?.[id] !== 'reviewed-' + value) {
    return {...card,title:customer + ' 납품 문구 확인',detail:[...warnings,
      '의도한 표현이라면 확인한 뒤 최종본을 선택하세요.', '',detail].join('\n'),
      choices:[{id:'review',label:'표시된 내용 확인했어요',key:id,value:'reviewed-' + value}]};
  }
  const choices = [approved ? {id:'undo', label:'최종본 확인 취소', key:id, value:null} :
    {id:'approve', label:'고객과 최종본 확인', key:id, value}];
  const result = {...card, title:customer + ' 납품 파일 ' + finals.length + '개', detail, choices};
  const draft = mail + '\n\n사용 안내\n' + usage + '\n\n정산 안내\n' + note;
  // 호스트는 draft가 있으면 일괄 내보내기에 포함한다. 승인 전에는 미리보기만 둔다.
  if (!approved) return {...result,detail:detail + '\n\n문안 미리보기\n' + draft};
  return {...result, draft, label:'납품 ZIP과 백업 만들기', make:async()=>[
    {name:'고객전달/' + zipName, bytes:archive(finals)},
    {name:'고객전달/사용안내.txt', bytes:usage},
    {name:'개인보관/' + job + '-백업.zip', bytes:archive(backup)},
    {name:'작성문/전달메일.txt', bytes:mail},
    {name:'작성문/정산안내.txt', bytes:note},
  ]};
}

async function build(ctx) {
  const lookup = indexFiles(ctx.files || []);
  const groups = Map.groupBy(ctx.tables.납품 || [], row=>key(row.건번호));
  const cards = [];
  for (const rows of groups.values()) cards.push(await delivery(rows,ctx,lookup));
  if (!cards.length) cards.push({id:'pack-delivery', kind:'delivery', blocked:true,
    title:ctx.tables.납품 ? '납품 목록을 입력하세요' : '납품 자료를 연결하세요',
    detail:'사업자료.xlsx의 납품 시트에 고객과 약속한 파일을 적고 납품 폴더 아래 건번호별로 최종본을 넣어 주세요.'});
  cards.push(await taxCard(ctx,lookup));
  return cards;
}

module.exports = {schemas, guide, build};
