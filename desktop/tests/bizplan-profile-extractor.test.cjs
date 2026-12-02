'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  emptyProfile, makeFact, missingFact, validateProfile, normalizeText, maskSensitive, safeHttpsUrl
} = require('../src/bizplan-profile-schema.cjs');
const { extractProfile, enrichProfile } = require('../src/bizplan-profile-extractor.cjs');
const rooms = require('../src/bizplan-room-adapters.cjs');
const oss = require('../src/office-feature-oss.cjs');
const competitorStore = require('../src/office-competitors-store.cjs');
const { quoteFields } = require('../src/estimate-domain.cjs');

const fields = ['title', 'overview', 'industry', 'targetCustomers', 'products', 'pricing', 'delivery',
  'terms', 'differentiators', 'tone', 'techStack', 'comparisonPoints'];
const values = (profile, field) => profile.fields[field].filter(fact => fact.status === 'known').map(fact => fact.value).join('\n');
const known = value => makeFact(value, value);
const fixture = name => fs.readFileSync(path.join(__dirname, 'fixtures', 'bizplan-messy', name + '.md'), 'utf8');

function assertEvidence(profile, source) {
  assert.equal(validateProfile(profile), true);
  const facts = [...Object.values(profile.fields).flat(), ...profile.competitors.flatMap(Object.values)];
  for (const fact of facts) {
    assert.equal(fact.editable, true);
    assert.ok(['low', 'medium', 'high'].includes(fact.confidence));
    if (fact.status === 'known') {
      assert.ok(fact.value.trim().length > 0);
      assert.ok(fact.sourceSnippet.includes(fact.value), JSON.stringify(fact));
      assert.ok(source.includes(fact.sourceSnippet), fact.sourceSnippet);
    } else {
      assert.equal(fact.value, '');
    }
  }
}

test('v1 includes a distinct missing value for every declared field', () => {
  const profile = emptyProfile();
  assert.equal(profile.version, 1);
  assert.equal(validateProfile(profile), true);
  assert.deepEqual(Object.keys(profile.fields).sort(), fields.slice().sort());
  assert.deepEqual(profile.competitors, []);
  for (const name of fields) assert.deepEqual(profile.fields[name], [missingFact()]);
});

test('profiles and their missing facts do not share mutable state', () => {
  const profile = emptyProfile();
  profile.fields.overview[0].value = 'changed';
  assert.equal(profile.fields.pricing[0].value, '');
  assert.equal(emptyProfile().fields.overview[0].value, '');
});

const invalidChanges = [
  ['unknown schema version', p => { p.version = 2; }],
  ['unrecognized root key', p => { p.directory = '/tmp'; }],
  ['undeclared field', p => { p.fields.filePath = []; }],
  ['missing required field', p => { delete p.fields.pricing; }],
  ['field with no status at all', p => { p.fields.delivery = []; }],
  ['unrecognized status', p => { p.fields.pricing[0].status = 'probable'; }],
  ['unrecognized confidence', p => { p.fields.pricing[0].confidence = 1; }],
  ['non-editable fact', p => { p.fields.pricing[0].editable = false; }],
  ['additional fact key', p => { p.fields.pricing[0].secret = 'raw'; }],
  ['known fact without a source quote', p => { p.fields.title = [{ ...known('가게'), sourceSnippet: '' }]; }],
  ['ungrounded value', p => { p.fields.title = [{ ...known('가게'), sourceSnippet: '공방' }]; }],
  ['text attached to a missing value', p => { p.fields.title = [{ ...missingFact(), value: '가게' }]; }],
  ['raw control character', p => { p.fields.title = [{ ...known('가게'), value: '가\u0000게', sourceSnippet: '가\u0000게' }]; }],
  ['overlong value', p => { p.fields.title = [{ ...known('가게'), value: '가'.repeat(401), sourceSnippet: '가'.repeat(401) }]; }],
  ['overlong citation', p => { p.fields.title = [{ ...known('가'), sourceSnippet: '가'.repeat(601) }]; }],
  ['too many values', p => { p.fields.pricing = Array.from({length: 25}, (_, i) => known(i + '원')); }],
  ['incomplete competitor', p => { p.competitors = [{name: known('타사')}]; }],
  ['wrong list type', p => { p.competitors = {}; }]
];
for (const [name, change] of invalidChanges) {
  test('strict validator rejects ' + name, () => {
    const profile = emptyProfile();
    change(profile);
    assert.equal(validateProfile(profile), false);
  });
}

test('normalization strips invisible controls and enforces the requested UTF-16 ceiling', () => {
  const result = normalizeText(' \u0000오피스\u200B \t  상담 \r\n 서비스  ', 8);
  assert.ok(result.startsWith('오피스 상담'), result);
  assert.ok(result.length <= 8);
  assert.doesNotMatch(result, /[\u0000-\u001f\u200B]/u);
});

test('a clipping boundary does not leave a dangling surrogate', () => {
  const result = normalizeText('가😀방', 2);
  assert.ok(result.length <= 2);
  assert.equal(result.isWellFormed(), true);
});

for (const secret of ['010\t0000\t0000', '010\n0000\n0000', '000101  3000000']) {
  test('normalizing separators never reassembles sensitive digits ' + JSON.stringify(secret), () => {
    const cleaned = normalizeText('고객 연락처 ' + secret);
    assert.equal(cleaned.replace(/\D/gu, '').includes(secret.replace(/\D/gu, '')), false);
  });
}

test('an apostrophe in a local path does not expose the rest of the private filename', () => {
  const cleaned = normalizeText("첨부: C:\\Users\\O'Connor\\notes\\secret-plan.pdf");
  assert.doesNotMatch(cleaned, /Connor|notes|secret-plan|Users/iu);
});

for (const [field, label, businessValue] of [
  ['delivery', '납기', '2026-12-02 20:00'],
  ['pricing', '단가', '1만 원 /월, 부가세 별도'],
  ['targetCustomers', '고객층', '중소기업 100000곳'],
  ['pricing', '가격', '1500000000원']
]) {
  test('business numbers retain their units and context: ' + businessValue, () => {
    assert.equal(normalizeText(businessValue), businessValue);
    const source = label + ': ' + businessValue;
    const profile = extractProfile(source);
    assert.equal(values(profile, field), businessValue);
    assertEvidence(profile, source);
  });
}

test('adjacent email addresses in a compact table are masked on the first pass without losing columns', () => {
  const text = '고객|qa@example.com|office@example.org|다음 품목';
  assert.equal(maskSensitive(text), '고객|[가림]|[가림]|다음 품목');
  assert.equal(normalizeText(text), normalizeText(normalizeText(text)));
  const source = '| 품목 | 기준 단가 | 담당 | 문의 |\n|---|---|---|---|\n|인쇄|시간당 50,000원|qa@example.com|office@example.org|';
  const profile = extractProfile(source);
  assert.equal(validateProfile(profile), true);
  assert.equal(rooms.createEstimateDraft(profile).quoteInput.hourlyRate, 50000);
  assert.doesNotMatch(JSON.stringify(profile), /@example\./);
});

test('a structured price accepts one validated terms citation only with its known item', () => {
  const p = emptyProfile();
  const price = { ...known('시간당 50,000원'), appliesTo:known('탁상등 점검'), rowTerms:known('재료비 포함') };
  p.fields.pricing = [price];
  assert.equal(validateProfile(p), true);
  for (const invalid of [missingFact(), {...known('fake@example.com'), value:'fake@example.com', sourceSnippet:'fake@example.com'},
    {...known('포함'), rowTerms:known('포장 포함')}]) {
    assert.equal(validateProfile({...p, fields:{...p.fields, pricing:[{...price, rowTerms:invalid}]}}), false);
  }
  const unbound = { ...price };
  delete unbound.appliesTo;
  assert.equal(validateProfile({...p, fields:{...p.fields, pricing:[unbound]}}), false);
});

test('repeated standalone cells from different items leave room for a later distinct delivery and term', () => {
  const rows = Array.from({length:30}, (_, index) => ['제품 ' + index, '건당 3만 원', '3일 이내', '포장 포함']);
  rows.push(['다음 제품', '건당 5만 원', '5일 이내', '배송 별도']);
  const p = extractProfile({tables:[{cols:['품목','단가','납기','조건'],rows}]});
  assert.deepEqual(p.fields.delivery.map(fact => fact.value), ['3일 이내','5일 이내']);
  assert.deepEqual(p.fields.terms.map(fact => fact.value), ['포장 포함','배송 별도']);
});

test('structured source limits count original cell lengths before private paths are masked', () => {
  const localPath = 'C:\\' + 'a'.repeat(19997);
  const rows = Array.from({length:21}, () => ['선반 수리','시간당 30,000원',localPath]);
  rows.push(['한도 밖 상품','시간당 70,000원','']);
  const p = extractProfile({tables:[{cols:['품목','단가','자료'], rows}]});
  assert.equal(validateProfile(p), true);
  assert.deepEqual(p.fields.products.map(fact => fact.value), ['선반 수리']);
  assert.doesNotMatch(JSON.stringify(p), /70,000|한도 밖 상품|aaaaa/);
});

test('pasted symbols between an account label and its digits cannot expose a short number', () => {
  for (const bullet of ['+', '○', '■', '※', '▶']) {
    const text = '# 품목\n계좌번호:\n' + bullet + ' 12345678\n선반 수리';
    assert.doesNotMatch(normalizeText(text), /12345678/);
    const profile = extractProfile(text);
    assert.doesNotMatch(JSON.stringify(profile), /12345678/);
    assert.match(values(profile, 'products'), /선반 수리/);
  }
});

test('a payment method inside key/value rows does not turn the next deadline into private data', () => {
  const p = extractProfile('| 포함 조건 | 계좌 이체 |\n| 납기 | 2주 |');
  assert.equal(values(p, 'terms'), '계좌 이체');
  assert.equal(values(p, 'delivery'), '2주');
});

test('a wrapped contact is redacted across three paragraphs before any room sees the fragments', () => {
  const paragraphs = ['# 품목','예약 안내 010','1234','5678 영업팀'];
  for (const input of [paragraphs.join('\n'), {read:{paragraphs:paragraphs.map(text => ({text}))}}]) {
    const p = extractProfile(input);
    assert.equal(validateProfile(p), true);
    const about = rooms.createOssDraft(p).about.make;
    assert.match(about, /예약 안내/);
    assert.match(about, /영업팀/);
    assert.doesNotMatch(JSON.stringify([p, about]), /010|1234|5678/);
  }
});

test('independent numeric cells on adjacent source lines retain the explicitly labeled price', () => {
  const lines = ['단가: 1500','2500','3500'];
  for (const input of [lines.join('\n'), {read:{paragraphs:lines.map(text => ({text}))}}]) {
    const p = extractProfile(input);
    assert.equal(values(p, 'pricing'), '1500');
    assert.equal(p.fields.pricing[0].sourceSnippet, lines[0]);
  }
});

test('inline Markdown preserves neighboring emphasis while hiding labels and numbers split by it', () => {
  for (const raw of ['계좌**번**호:\n12345678','계좌번호:\n12**3456**78']) {
    assert.doesNotMatch(maskSensitive(raw), /12345678|3456/);
    assert.doesNotMatch(JSON.stringify(extractProfile('# 품목\n' + raw)), /12345678|3456/);
  }
  const adjacent = normalizeText('**예약**010-**1234**-5678**필수**');
  assert.ok(adjacent.startsWith('**예약**') && adjacent.endsWith('**필수**'));
  const nested = maskSensitive('**010-\x601234\x60-5678 예약 안내**');
  assert.ok(nested.startsWith('**') && nested.endsWith(' 예약 안내**'));
  assert.doesNotMatch(nested, /010|1234|5678/);
  assert.doesNotMatch(adjacent, /010|1234|5678/);
  assert.equal(makeFact('**010**-1234-5678','**010**-1234-5678').status, 'unknown');
});

test('a product model and the next row number stay separate in tables without outer pipes', () => {
  const lines = ['순번 | 품목','--- | ---','5677 | 부품 010-1234','5678 | 엽서'];
  for (const input of [lines.join('\n'), {read:{paragraphs:lines.map(text => ({text}))}}]) {
    const p = extractProfile(input);
    assert.deepEqual(p.fields.products.map(fact => fact.value), ['부품 010-1234','엽서']);
    assert.equal(p.fields.products[1].sourceSnippet, lines[3]);
  }
});

test('an amount cannot cite the numeric suffix of a different amount', () => {
  assert.notEqual(makeFact('100원','1100원').status, 'known');
  const forged = emptyProfile();
  forged.fields.pricing = [{...known('100원'), sourceSnippet:'가격: 1100원'}];
  assert.equal(validateProfile(forged), false);
});

test('a field array cannot supply validation or iteration behavior via a custom prototype', () => {
  const profile = emptyProfile();
  const custom = Object.create(Array.prototype);
  custom.some = () => false;
  Object.setPrototypeOf(profile.fields.pricing, custom);
  assert.equal(validateProfile(profile), false);
});

for (const [name, value, label] of [
  ['휴대전화', '010-0000-0000', '전화'], ['하이픈 없는 전화', '01000000000', '휴대폰'],
  ['국제 표기 전화', '+82 10 0000 0000', '연락처'], ['이메일', 'contact+qa@example.com', '메일'],
  ['주민등록번호', '000101-3000000', '주민등록번호'], ['계좌번호', '110-000-000000', '입금 계좌'],
  ['붙여 쓴 계좌번호', '110000000000', '계좌번호'], ['Windows 경로', 'D:\\Users\\demo\\quote.docx', '자료'],
  ['UNC 경로', '\\\\office-server\\share\\draft.pdf', '첨부'], ['macOS 경로', '/Users/demo/plan.pdf', '원본'],
  ['Linux 경로', '/home/demo/source.md', '자료'], ['로컬 파일 URL', 'file:///C:/private/quote.pdf', '자료']
]) {
  test('sensitive ' + name + ' is absent from both values and their evidence', () => {
    const input = '회사 소개: 소규모 공방. ' + label + ': ' + value;
    assert.equal(maskSensitive(input).includes(value), false);
    const profile = extractProfile(input);
    assert.equal(validateProfile(profile), true);
    const facts = [...Object.values(profile.fields).flat(), ...profile.competitors.flatMap(Object.values)];
    assert.ok(facts.every(fact => !fact.value.includes(value) && !fact.sourceSnippet.includes(value)));
    const unsafe = emptyProfile();
    unsafe.fields.overview = [{status:'known', value, sourceSnippet:input, confidence:'high', editable:true}];
    assert.equal(validateProfile(unsafe), false);
  });
}

for (const [name, url] of [
  ['plain HTTP', 'http://example.com/path'], ['FTP', 'ftp://example.com/path'], ['local file', 'file:///C:/plan.md'],
  ['scheme relative', '//example.com/shop'], ['embedded credentials', 'https://user:pw@example.com/'],
  ['non-web port', 'https://example.com:8080'], ['loopback IPv4', 'https://127.0.0.1/'], ['loopback IPv6', 'https://[::1]/'],
  ['private 10/8', 'https://10.1.2.3'], ['private 172/12', 'https://172.31.255.254'], ['private 192.168/16', 'https://192.168.12.3'],
  ['link local', 'https://169.254.169.254'], ['shared address space', 'https://100.64.1.2'],
  ['IPv6 unique local', 'https://[fd00::1]/'], ['IPv6 link local', 'https://[fe80::1]/'],
  ['IPv4 mapped private', 'https://[::ffff:192.168.1.1]/'], ['numeric loopback', 'https://2130706433/'],
  ['single-label host', 'https://printer'], ['localhost suffix', 'https://app.localhost'], ['mDNS', 'https://printer.local/'],
  ['empty', ''], ['oversized URL', 'https://example.com/' + 'x'.repeat(2050)]
]) {
  test('competitor URL rule blocks ' + name, () => assert.equal(safeHttpsUrl(url), ''));
}

for (const [name, source, exposed] of [
  ['nonbreaking hyphens in a phone number', '휴대폰은 010‑0000‑0000', /010\D?0000\D?0000/u],
  ['nine-digit bank account after a Korean particle', '계좌번호는 123456789', /123456789/u],
  ['an address on a single-label mail host', '문의 hello@intranet', /hello@intranet/u],
  ['a relative document path', '내부 자료 exports/notes/plan.pdf', /exports\/notes|plan\.pdf/u],
  ['an escaped POSIX path in a URL parameter', '자료 https://example.com/offer?src=%2Fhome%2Fdemo%2Fquote.md', /example\.com\/offer|quote\.md/iu],
  ['an escaped Windows path in a URL parameter', '자료 https://example.com/offer?file=C%3A%5CUsers%5Cdemo%5Cplan.md', /example\.com\/offer|plan\.md/iu]
]) {
  test('redaction covers ' + name + ' before quoting and sending optional evidence', async () => {
    const line = 'Our toolkit includes Gleam. ' + source;
    const masked = maskSensitive(line);
    assert.doesNotMatch(masked, exposed);
    assert.ok(masked.includes('Gleam'));
    let sent = '';
    const profile = await enrichProfile(line, {turn:async request => {
      sent = JSON.stringify(request.sources);
      return {candidates:[]};
    }});
    assert.ok(sent.includes('Gleam'));
    assert.doesNotMatch(sent, exposed);
    assert.equal(validateProfile(profile), true);
    assert.doesNotMatch(JSON.stringify(profile), exposed);
  });
}

for (const [input, output] of [
  ['https://Example.COM:443/', 'https://example.com/'],
  ['https://shop.example.com/menu/#intro', 'https://shop.example.com/menu'],
  ['https://shop.example.com/buy?size=small', 'https://shop.example.com/buy?size=small'],
  ['https://shop.example.com/home/pricing', 'https://shop.example.com/home/pricing'],
  ['https://shop.example.com/users/rates', 'https://shop.example.com/users/rates'],
  ['  https://shop.example.com/offer/  ', 'https://shop.example.com/offer'],
  ['https://도메인.com', new URL('https://도메인.com').href]
]) {
  test('canonical public URL ' + input, () => assert.equal(safeHttpsUrl(input), output));
}

for (const [name, url, secret] of [
  ['camel-case access credential', 'https://shop.example.com/?accessToken=fake-private-value', 'fake-private-value'],
  ['fragment with credential', 'https://shop.example.com/#access_token=fake-fragment-value', 'fake-fragment-value'],
  ['query with a space-separated personal phone', 'https://shop.example.com/?value=010+0000+0000', '010+0000+0000']
]) {
  test('sensitive URL ' + name + ' cannot reach a draft or its evidence', () => {
    assert.equal(safeHttpsUrl(url), '');
    assert.equal(maskSensitive(url).includes(secret), false);
    const profile = extractProfile('경쟁사: 잎새 ' + url);
    assert.equal(JSON.stringify(profile).includes(secret), false);
    assert.equal(rooms.createCompetitorDraft(profile).actions.length, 0);
  });
}

for (const [name, company, service, price, forbidden] of [
  ['반찬구독', '달빛찬방', /반찬/, /39,000원/, /5조|5,000만|17,500원/],
  ['동네수리', '뚝딱이웃', /수리/, /52,000원/, /12조|4,000만|1,500만/],
  ['농기계나눔', '논두렁나눔', /농기계/, /35,000원/, /8,000억|3,000만|4,500만/],
  ['방문돌봄_긴글', '꼬리마실', /돌봄/, /28,000원/, /4,200억|7,000만|45,000원/]
]) {
  test('fixture ' + name + ' extracts its actual service and customer price, with verifiable citations', () => {
    const source = fixture(name);
    const profile = extractProfile(source);
    assert.match(values(profile, 'title'), new RegExp(company, 'u'));
    assert.match(values(profile, 'overview'), new RegExp(company, 'u'));
    assert.match(values(profile, 'pricing'), price);
    assert.doesNotMatch(values(profile, 'pricing'), forbidden);
    assertEvidence(profile, source.replace(/\s+/gu, ' '));
    assert.deepEqual(extractProfile(source), profile);
    const recommended = rooms.createEstimateDraft(profile);
    assert.match(recommended.defaults.products, service);
    assert.match(recommended.defaults.pricing, price);
    assert.doesNotMatch(recommended.defaults.pricing, forbidden);
    assert.equal(recommended.quoteInput.hourlyRate, undefined);
    const another = rooms.createEstimateDraft(profile, {current:{products:'별도 사진 인화 서비스'}});
    assert.equal(another.defaults.pricing, '');
    assert.equal(another.quoteInput.hourlyRate, undefined);
    const previous = rooms.patchRoomDraft(recommended.state, {pricing:'새 계약마다 협의'});
    assert.equal(rooms.createEstimateDraft(profile, {previous}).defaults.pricing, '새 계약마다 협의');
  });
}

test('a blank price cell differs from a price the document never mentions', () => {
  const blank = extractProfile('서비스 소개: 종이 공방\n단가:');
  assert.equal(blank.fields.pricing[0].status, 'blank');
  assert.equal(extractProfile('서비스 소개: 종이 공방').fields.pricing[0].status, 'unknown');
});

test('explicitly undecided price cannot become a suggested amount', () => {
  const profile = extractProfile('서비스 소개: 종이 공방\n단가: 미정');
  assert.equal(profile.fields.pricing[0].status, 'unknown');
  assert.equal(values(profile, 'pricing'), '');
});

for (const [name, input] of [
  ['null', null], ['number', 7], ['empty string', ''], ['whitespace', '\r\n\t'], ['unknown envelope', {path:'C:\\secret.md'}],
  ['broken paragraph records', {paragraphs:[false, null, {text:42}]}]
]) {
  test('unsupported input ' + name + ' yields a valid unfilled draft', () => {
    const profile = extractProfile(input);
    assert.equal(validateProfile(profile), true);
    assert.equal(profile.competitors.length, 0);
    assert.ok(Object.values(profile.fields).flat().every(f => f.status !== 'known'));
  });
}

test('English and Korean labels can coexist in the same plan', () => {
  const profile = extractProfile('# 공방 허브\n업종: B2B SaaS\nTarget customers: 독립 목공소\nTech stack: Python, PostgreSQL');
  assert.match(values(profile, 'industry'), /B2B SaaS/);
  assert.match(values(profile, 'targetCustomers'), /독립 목공소/);
  assert.match(values(profile, 'techStack'), /Python/);
  assert.match(values(profile, 'techStack'), /PostgreSQL/);
});

test('markdown table distinguishes item names from prices', () => {
  const input = '| 품목 | 단가 |\n| --- | --- |\n| 현장 점검 | 1회 24,000원 |\n| 원격 상담 | 1회 12,000원 |';
  const profile = extractProfile(input);
  assert.match(values(profile, 'products'), /현장 점검/);
  assert.match(values(profile, 'products'), /원격 상담/);
  assert.match(values(profile, 'pricing'), /24,000원/);
  assert.match(values(profile, 'pricing'), /12,000원/);
});

test('a structured section preserves table cell contents and Korean units', () => {
  const input = {sections:[{title:'서비스', tables:[{cols:['품목','단가'],rows:[['점검','월 20,000원']]}]}]};
  const profile = extractProfile(input);
  assert.match(values(profile, 'products'), /점검/);
  assert.match(values(profile, 'pricing'), /20,000원/);
});

test('parsed document paragraphs take priority over a conflicting review suggestion', () => {
  const profile = extractProfile({
    read:{paragraphs:[{level:0, text:'종이 공방'},{level:null, text:'단가: 1장당 900원'}]},
    scores:{judges:[{status:'ok',scores:[{crit:'수익 구조', para:1, quote:'단가: 1장당 900원', why:'15,000원을 권합니다.'}]}]}
  });
  assert.match(values(profile, 'pricing'), /900원/);
  assert.doesNotMatch(JSON.stringify(profile), /15,000/);
});

test('a score-only envelope uses the quoted plan and excludes scores and reviewer commentary', () => {
  const score = {judges:[{status:'ok', scores:[{crit:'수익 구조', score:3, para:1, quote:'단가: 방문 1회 8,000원', why:'단가: 70,000원'}]}]};
  const profile = extractProfile(JSON.stringify(score));
  assert.match(values(profile, 'pricing'), /8,000원/);
  assert.doesNotMatch(JSON.stringify(profile), /70,000/);
});

test('a reviewer suggestion without any plan text cannot become a competitor', () => {
  const profile = extractProfile({judges:[{scores:[{quote:'',why:'경쟁사: 샘플 https://sample.example.com'}]}]});
  assert.deepEqual(profile.competitors, []);
});

// The fields below are the public selection, read and score records returned by
// office-feature-bizplan.snapshot after a different plan has just been selected.
function changedPlanSnapshot() {
  return {
    broken:false, list:{plan:{name:'배송.md',outline:[]},data:[],criteria:{mode:'default',text:''}},
    planChanged:true,
    read:{id:'old-read',status:'ok',plan:{name:'로고.md',kind:'md',canSaveCopy:true,samePlan:false},
      paragraphs:['품목: 로고 디자인','기준 단가: 시간당 90000원','경쟁사: 도안상점 https://old.example.com/design',
        'Our toolkit includes Gleam.'].map(text => ({text,level:null,toc:false,inTable:false})),
      sections:[],notes:[]},
    scores:{kind:'score',status:'ok',judges:[{status:'ok',scores:[{crit:'시장성',score:2,para:3,quote:'경쟁사: 예전업체 https://old-score.example.com/'}]}]}
  };
}

test('changing the selected plan prevents old read text and its score fallback from entering any draft', async () => {
  const snap = changedPlanSnapshot();
  const sameFile = {...snap.read,plan:{...snap.read.plan,name:'배송.md',samePlan:true}};
  for (const input of [
    snap, {planChanged:true,scores:snap.scores}, {...snap,read:{...snap.read,paragraphs:[]}}, {...snap,read:sameFile},
    {...snap,planChanged:false,read:{...sameFile,id:'new-read',paragraphs:[]},scores:{...snap.scores,readId:'old-read'}}
  ]) {
    let sent = '';
    const profile = await enrichProfile(input, {turn:async request => { sent = JSON.stringify(request.sources); return {candidates:[]}; }});
    assert.deepEqual(profile, emptyProfile());
    const drafts = [rooms.createOssDraft(profile),rooms.createEstimateDraft(profile),rooms.createCompetitorDraft(profile)];
    assert.doesNotMatch(JSON.stringify(drafts) + sent, /로고|도안상점|Gleam|90000|old(?:-score)?\.example/);
  }
});

test('a new explicit body supersedes stale snapshot evidence while manually saved terms survive', () => {
  const input = {...changedPlanSnapshot(),extractedText:
    '품목: 꽃 배송\n기준 단가: 시간당 40000원\n포함 조건: 포장 포함\n경쟁사: 꽃가게 https://current.example.com'};
  const profile = extractProfile(input);
  assert.doesNotMatch(JSON.stringify(profile), /로고|도안상점|Gleam|90000|old(?:-score)?\.example/);
  const saved = rooms.patchRoomDraft(rooms.createEstimateDraft(emptyProfile()).state, {terms:'파손 시 재배송'});
  const quote = rooms.createEstimateDraft(profile, {previous:saved});
  assert.equal(quote.quoteInput.scope, '꽃 배송');
  assert.equal(quote.quoteInput.hourlyRate, 40000);
  assert.equal(quote.quoteInput.terms, '파손 시 재배송');
  assert.equal(quote.state.cells.terms.origin, 'user');
  assert.equal(rooms.createCompetitorDraft(profile).actions[0].args.url, 'https://current.example.com/');
});

test('empty import placeholders preserve a current nested read and respect a changed selection', () => {
  const read = {id:'current', paragraphs:[{text:'품목: 꽃 배송'}]};
  const wrapper = {read:null, paragraphs:[], reviewResult:{read}};
  assert.equal(values(extractProfile(wrapper),'products'), '꽃 배송');
  assert.deepEqual(extractProfile({...wrapper, planChanged:true}), emptyProfile());
  const judged = {read:null, judges:[{status:'ok',scores:[{para:1,quote:'품목: 정기 배송'}]}]};
  assert.equal(values(extractProfile(judged),'products'), '정기 배송');
});

test('explicitly passing an individual read record still reads that document', () => {
  const read = changedPlanSnapshot().read;
  const profile = extractProfile(read);
  assert.match(values(profile, 'products'), /로고 디자인/);
  assert.equal(rooms.createEstimateDraft(profile).quoteInput.hourlyRate, 90000);
  assert.deepEqual(rooms.createCompetitorDraft(profile).actions.map(a => a.args.url), ['https://old.example.com/design']);
});

test('non-adjacent excerpts from reviewers cannot attach the seller website to a rival', () => {
  const input = {judges:[{status:'ok', scores:[
    {crit:'시장성',para:10,quote:'경쟁사: 노을'},
    {crit:'신뢰성',para:2,quote:'URL: https://seller.example.com/'}
  ]}]};
  const profile = extractProfile(input);
  const rival = profile.competitors.find(r => r.name.value === '노을');
  assert.ok(rival);
  assert.equal(rival.url.status, 'unknown');
  assert.deepEqual(rooms.createCompetitorDraft(profile).actions, []);
});

test('a rival comparison nested under one company never becomes the default for its neighbor', () => {
  const input = '## 경쟁사\n### 노을\nURL: https://noeul.example.com\n비교 포인트: 당일 배송\n### 새벽\nURL: https://dawn.example.com';
  const {rows} = rooms.createCompetitorDraft(extractProfile(input));
  assert.equal(rows.find(r => r.name === '노을').comparison, '당일 배송');
  assert.equal(rows.find(r => r.name === '새벽').comparison, '');
});

test('the link destination in a Markdown table becomes the rival page', () => {
  const url = 'https://vendor.example.com/menu';
  for (const caption of ['사이트','https://unrelated.example.com/list']) {
    const input = '| 경쟁사 | URL |\n| --- | --- |\n| 상점 | [' + caption + '](' + url + ') |';
    const profile = extractProfile(input);
    assert.equal(profile.competitors[0].url.value, url);
    const {actions} = rooms.createCompetitorDraft(profile);
    assert.equal(actions[0].args.url, url);
  }
});

test('a price label on its own line reads the next line as its value', () => {
  const source = '단가:\n월 50,000원';
  assert.equal(values(extractProfile(source),'pricing'), '월 50,000원');
});

test('new ranges keep their unit and both endpoints', () => {
  const profile = extractProfile('가격: 시간당 20,000원~30,000원');
  assert.match(values(profile, 'pricing'), /시간당 20,000원~30,000원/);
});

test('a markdown competitor table associates each site with its row', () => {
  const profile = extractProfile('## 경쟁사\n| 경쟁사 | URL | 비교 포인트 |\n| --- | --- | --- |\n| 노을 | https://noeul.example.com | 배송 기간 |\n| 새벽 | https://saebyeok.example.com | 정기권 |');
  const matches = profile.competitors.map(({name,url,comparison}) => [name.value,url.value,comparison.value]);
  assert.deepEqual(matches, [
    ['노을','https://noeul.example.com','배송 기간'],
    ['새벽','https://saebyeok.example.com','정기권']
  ]);
});

const unrecognizedStack = 'Our toolkit includes Gleam and Nix.';
const suggestion = (field, value, sourceSnippet) => ({candidates:[{field, value, sourceSnippet}]});

test('the optional turn can add a grounded tool absent from the deterministic pass', async () => {
  const base = extractProfile(unrecognizedStack);
  assert.doesNotMatch(values(base, 'techStack'), /Gleam/);
  let calls = 0;
  const result = await enrichProfile(unrecognizedStack, {turn: async request => {
    calls++;
    assert.ok(request.schema);
    assert.ok(JSON.stringify(request).includes(unrecognizedStack));
    return JSON.stringify(suggestion('techStack', 'Gleam', unrecognizedStack));
  }});
  assert.equal(calls, 1);
  assert.match(values(result, 'techStack'), /Gleam/);
  assertEvidence(result, unrecognizedStack);
});

test('enrichment may return an exact, independently identified price sentence', async () => {
  const source = 'Our standard rate is $90 for a group workshop.';
  assert.equal(values(extractProfile(source), 'pricing'), '');
  const result = await enrichProfile(source, {turn:async () => suggestion('pricing', source, source)});
  assert.equal(values(result, 'pricing'), source);
  assertEvidence(result, source);
});

test('reviewed price text cannot drop its billing unit or a qualifying condition', async () => {
  const source = 'Our standard rate is $90 for a group workshop.';
  let calls = 0;
  const result = await enrichProfile(source, {turn:async () => {
    calls++;
    return suggestion('pricing', '$90', source);
  }});
  assert.equal(calls, 1);
  assert.deepEqual(result, extractProfile(source));
});

test('the extractor keeps the rival section price out of the company pricing slot', () => {
  const profile = extractProfile('## 경쟁사\n경쟁사: 산들\n단가: 800원\n## 우리 일\n회사 소개: 목공소');
  assert.doesNotMatch(values(profile, 'pricing'), /800원/);
});

test('a cell labeled as excluded cannot become a bare included deliverable', () => {
  const profile = extractProfile({sections:[{title:'서비스',tables:[{cols:['품목','제외 조건'],rows:[['점검','부품비']]}]}]});
  assert.match(values(profile,'products'), /점검/);
  assert.notEqual(values(profile,'terms'), '부품비');
});

for (const [name, input, candidate] of [
  ['invented URL', '경쟁사: 고양이 공방', suggestion('overview', 'https://cat.example.com', '경쟁사: 고양이 공방')],
  ['invented number', '단가: 40,000원', suggestion('pricing','90,000원','단가: 40,000원')],
  ['invented snippet', unrecognizedStack, suggestion('techStack','Scala','Our toolkit uses Scala.')],
  ['unknown profile key', unrecognizedStack, suggestion('filePath','Gleam',unrecognizedStack)],
  ['borrowed competitor price', '경쟁사 가격: 앵두공방 월 30,000원', suggestion('pricing','30,000원','경쟁사 가격: 앵두공방 월 30,000원')],
  ['truncated price', '견적표에는 125,000원으로 적혀 있다.', suggestion('pricing','25,000원','견적표에는 125,000원으로 적혀 있다.')],
  ['incomplete URL', '가격 페이지는 https://shop.example.com/others 입니다.', suggestion('overview','https://shop.example.com','가격 페이지는 https://shop.example.com/others 입니다.')],
  ['number not present in an eligible passage', 'Our toolkit uses G6.', suggestion('techStack','G7','Our toolkit uses G6.')],
  ['part of a number in an eligible passage', 'Our toolkit uses Engine 125.', suggestion('techStack','25','Our toolkit uses Engine 125.')],
  ['part of an eligible passage URL', 'Our toolkit uses https://tools.example.com/app.', suggestion('techStack','https://tools.example.com','Our toolkit uses https://tools.example.com/app.')],
  ['crossing source passages', 'Our toolkit includes Nix.\nOur toolkit uses Gleam.', suggestion('techStack','Nix and Gleam','Our toolkit includes Nix and Gleam.')],
  ['malformed JSON', unrecognizedStack, '{unfinished'],
  ['wrong response type', unrecognizedStack, true],
  ['wrong candidates container', unrecognizedStack, {candidates:{field:'techStack',value:'Gleam'}}]
]) {
  test('optional enrichment rejects ' + name, async () => {
    // Make a real turn eligible even when the malicious candidate targets a known field.
    const source = input + '\n' + unrecognizedStack;
    let calls = 0;
    const result = await enrichProfile(source, {turn:async () => { calls++; return candidate; }});
    assert.equal(calls, 1);
    assert.deepEqual(result, extractProfile(source));
  });
}

test('an unavailable optional turn preserves the deterministic output', async () => {
  const result = await enrichProfile(unrecognizedStack, {turn:async () => { throw new Error('offline'); }});
  assert.deepEqual(result, extractProfile(unrecognizedStack));
});

test('a stalled model turn returns the deterministic result within the supplied deadline', {timeout:2000}, async () => {
  let calls = 0;
  const source = 'Our toolkit includes Gleam.';
  const baseline = extractProfile(source);
  const result = await enrichProfile(source, {timeoutMs:15, turn:() => {
    calls++;
    return new Promise(() => {});
  }});
  assert.equal(calls, 1);
  assert.deepEqual(result, baseline);
});

test('sensitive data is removed before invoking the supplied turn', async () => {
  const contact = 'qa.private@example.com';
  let request = '';
  const source = 'Our toolkit includes Gleam. 문의는 ' + contact + ' 로 보내세요.';
  await enrichProfile(source, {turn:async body => {
    request = JSON.stringify(body.sources);
    return {candidates:[]};
  }});
  assert.ok(request.includes('문의는'));
  assert.equal(request.includes(contact), false);
});

for (const next of ['4. 가격 정책','## 가격 정책']) {
  test('a plain competitor heading ends at the next explicit section ' + next, () => {
    const input = ['3. 경쟁사 분석','경쟁사: 노을 https://noeul.example.com','단가: 500원',next,'단가: 2,000원'].join('\n');
    const profile = extractProfile(input);
    assert.equal(values(profile,'pricing'), '2,000원');
    assert.equal(profile.competitors.length, 1);
  });
}

test('a real Markdown header with one recognizable column is never used as a sale item', () => {
  const profile = extractProfile('| 품목 | 설명 |\n| --- | --- |\n| 도시락 구독 | 주 2회 배송 |');
  assert.equal(values(profile,'products'), '도시락 구독');
  assert.equal(rooms.createEstimateDraft(profile).quoteInput.scope, '도시락 구독');
});

test('colon-separated tiers and a clock time keep their context under section headings', () => {
  const input = '## 가격 정책\n- 기본형: 월 39,000원\n- 고급형: 월 59,000원\n## 납기\n평일 오전 10:00 이전 주문 시 당일 출고';
  const profile = extractProfile(input);
  assert.match(values(profile,'pricing'), /기본형: 월 39,000원/);
  assert.match(values(profile,'pricing'), /고급형: 월 59,000원/);
  assert.equal(values(profile,'delivery'), '평일 오전 10:00 이전 주문 시 당일 출고');
});

test('Markdown emphasis inside a price retains the amount and its tax condition', () => {
  const input = '# **달빛찬방** 사업계획서\n**달빛찬방**은 반찬을 만듭니다.\n단가: **월 39,000원** (부가세 별도)';
  const profile = extractProfile(input);
  assert.equal(validateProfile(profile), true);
  for (const [field, expected] of [['title','달빛찬방 사업계획서'],['overview','달빛찬방은 반찬을 만듭니다.'],['pricing','월 39,000원 (부가세 별도)']]) {
    assert.ok(values(profile,field).replace(/\*\*/gu, '').includes(expected), field);
    assert.ok(profile.fields[field].some(f => input.replace(/\*\*/gu, '').includes(f.sourceSnippet.replace(/\*\*/gu, ''))));
  }
});

test('commentary and subheadings cannot occupy the available rival slots', () => {
  const input = ['## 경쟁사 분석','국내에는 노을, 새벽 등 여러 업체가 있다.', '### 시사점',
    ...Array.from({length:9}, (_,i) => '지역마다 매장 수는 ' + i + '곳 이상이다.'),
    '| 경쟁사 | URL |', '| --- | --- |','| 잎새 | https://leaf.example.com |'].join('\n');
  const profile = extractProfile(input);
  assert.ok(profile.competitors.some(r => r.name.value === '잎새' && r.url.value === 'https://leaf.example.com'));
  assert.doesNotMatch(profile.competitors.map(r => r.name.value).join(' '), /국내에는|업체가 있다|지역마다|시사점/);
});

test('prose punctuation around rival links never becomes part of a registered page', () => {
  const p = extractProfile('경쟁사: 노을 https://noeul.example.com/menu, 새벽 https://dawn.example.com/plan.');
  const {actions} = rooms.createCompetitorDraft(p);
  assert.deepEqual(actions.map(a => [a.args.name,a.args.url]), [
    ['노을','https://noeul.example.com/menu'],['새벽','https://dawn.example.com/plan']
  ]);
});

test('a public retail item ID is allowed in the path and query without weakening account protection', () => {
  const url = 'https://shop.example.com/products/5123456789?itemId=12345678901';
  assert.equal(safeHttpsUrl(url), url);
  const draft = rooms.createCompetitorDraft(extractProfile('경쟁사: 상점 ' + url));
  assert.equal(draft.actions[0].args.url, url);
  assert.equal(safeHttpsUrl(url.replace('itemId','account')), '');
});

test('an eligible source masks linked credentials immediately following a reference number', async () => {
  const secret = 'private-marker-synthetic';
  const input = 'Our toolkit includes Gleam. 참고1https://shop.example.com/#access_token=' + secret;
  assert.doesNotMatch(normalizeText(input), /private-marker-synthetic/);
  let sent = '';
  await enrichProfile(input, {turn:async request => { sent = JSON.stringify(request.sources); return {candidates:[]}; }});
  assert.ok(sent.includes('Gleam'));
  assert.equal(sent.includes(secret), false);
});

for (const query of ['productCode=desk-lamp','category_code=12','searchKey=led']) {
  test('a public shopping parameter remains usable: ' + query, () => {
    const url = 'https://shop.example.com/menu?' + query;
    assert.equal(safeHttpsUrl(url), url);
    const {actions} = rooms.createCompetitorDraft(extractProfile('경쟁사: 상점 ' + url));
    assert.equal(actions[0].args.url, url);
  });
}

test('locally typed prices support an ungrouped currency amount and per-period or per-person units', () => {
  for (const value of ['\\50000','\\50,000/월','10,000원 /명 (부가세 포함)']) {
    const profile = extractProfile('품목: 현장 점검\n단가: ' + value);
    assert.equal(values(profile, 'pricing').replace(/^₩/u,'\\'), value);
    assert.equal(rooms.createEstimateDraft(profile).defaults.pricing.replace(/^₩/u,'\\'), value);
  }
});

test('a key-value table with generic headers uses its row labels, not column titles', () => {
  const source = '| 항목 | 내용 |\n| --- | --- |\n| 회사명 | 새봄 공방 |\n| 기준 단가 | 건당 5만 원 |';
  const profile = extractProfile(source);
  assert.equal(values(profile,'title'), '새봄 공방');
  assert.equal(values(profile,'pricing'), '건당 5만 원');
});

test('markup surrounding a standard rate label does not break the single-item estimate', () => {
  for (const label of ['- 기준 단가:', '**단가**:', '3. 단가:', '**기준 단가:**']) {
    const profile = extractProfile('품목: 영상 편집\n' + label + ' 시간당 50000원');
    assert.equal(rooms.createEstimateDraft(profile).quoteInput.hourlyRate, 50000, label);
  }
});

test('a Korean business name ending in 과 before a branch name is one rival', () => {
  const profile = extractProfile('경쟁사: 연세치과 강남점 https://clinic.example.com');
  const draft = rooms.createCompetitorDraft(profile);
  assert.equal(draft.rows.length, 1);
  assert.equal(draft.actions[0].args.name, '연세치과 강남점');
});

test('an invalid rival link does not transfer its following comparison to another rival', () => {
  const source = '## 경쟁사\n### 노을\nURL: http://noeul.example.com\n비교 포인트: 당일 배송\n### 새벽\nURL: https://dawn.example.com';
  const rows = rooms.createCompetitorDraft(extractProfile(source)).rows;
  const first = rows.find(r => r.name === '노을');
  assert.equal(first.url, '');
  assert.equal(first.comparison, '당일 배송');
  assert.equal(rows.find(r => r.name === '새벽').comparison, '');
});

test('a named rival with a description and no URL remains an editable mention', () => {
  const input = '## 경쟁사\n- 마켓컬리 - 새벽배송 시장 1위 사업자이다.\n경쟁사: 노을 (특징: 저가)';
  const draft = rooms.createCompetitorDraft(extractProfile(input));
  assert.deepEqual(draft.rows.map(r => r.name), ['마켓컬리','노을']);
  assert.match(draft.rows[1].comparison, /저가/);
  assert.deepEqual(draft.actions, []);
});

test('unnamed shops on a common platform remain distinct owners after saving the first shop', () => {
  const p = emptyProfile();
  const urls = ['https://smartstore.naver.com/a','https://smartstore.naver.com/b'];
  p.competitors = urls.map(url => ({name:missingFact(),url:known(url),comparison:missingFact()}));
  const first = rooms.createCompetitorDraft(p);
  assert.equal(first.actions.length, 2);
  const saved = competitorStore.updateList(competitorStore.emptyList(), first.actions[0].action, first.actions[0].args, 0);
  const second = rooms.createCompetitorDraft(p, {existingList:saved});
  assert.equal(second.actions.length, 1);
  const add = second.actions[0];
  assert.equal(add.args.owner, undefined);
  const both = competitorStore.updateList(saved, add.action, add.args, 0);
  assert.deepEqual(both.rivals.map(r => r.pages.map(page => page.url)), [[urls[0]],[urls[1]]]);
});

test('general deposit and dispatch rules in a sent reply are reusable', () => {
  const terms = '계약 시 총액의 50% 선금, 납품 후 잔금';
  const delivery = '오후 3시 이전 주문 시 내일 배송';
  const {defaults} = rooms.createEstimateDraft(exampleProfile(), {replyHistory:[{
    outgoing:true,at:1,text:'기본 조건: ' + terms + '\n납기 기준: ' + delivery
  }]});
  assert.equal(defaults.terms, terms);
  assert.equal(defaults.delivery, delivery);
});

test('an item appearing under an exclusion header cannot own that row’s rate', () => {
  const text = ['품목: 영상 편집','품목: 로고 디자인','| 적용 제외 품목 | 기준 단가 |','| --- | --- |',
    '| 영상 편집 | 시간당 50000원 |','| 로고 디자인 | 시간당 70000원 |'].join('\n');
  const {quoteInput} = rooms.createEstimateDraft(extractProfile(text), {current:{products:'로고 디자인'}});
  assert.equal(quoteInput.scope, '로고 디자인');
  assert.equal(quoteInput.hourlyRate, undefined);
});

test('identical rates still have evidence for each of two distinct priced items', () => {
  const text = '| 품목 | 기준 단가 |\n| --- | --- |\n| 영상 편집 | 시간당 50000원 |\n| 로고 디자인 | 시간당 50000원 |';
  const profile = extractProfile(text);
  for (const products of ['영상 편집','로고 디자인']) {
    const {quoteInput} = rooms.createEstimateDraft(profile, {current:{products}});
    assert.equal(quoteInput.hourlyRate, 50000, products);
  }
});

test('duplicate mentions in different paragraphs leave space for a different subscription price', () => {
  const updates = Array.from({length:32}, (_, i) => '분기 ' + (i + 1) + ' 성과입니다. 월 구독료는 39,000원입니다.');
  const input = ['# 이웃식당 사업계획서', '이웃식당은 반찬을 만듭니다.', ...updates, '프리미엄 구독료는 59,000원입니다.'].join('\n');
  const p = extractProfile(input);
  assert.equal(validateProfile(p), true);
  const prices = p.fields.pricing.map(f => f.value);
  assert.equal(prices.filter(price => price.includes('39,000원')).length, 1);
  assert.ok(prices.some(price => price.includes('59,000원')));
});

test('identical prices retain both price-sheet rows when the included service differs', () => {
  const source = [
    '| 품목 | 기준 단가 | 포함 조건 |',
    '| --- | --- | --- |',
    '| 현장 점검 | 건당 50,000원 | 평일에는 기본 점검 포함 |',
    '| 현장 점검 | 건당 50,000원 | 주말에는 긴급 출동 포함 |'
  ].join('\n');
  const profile = extractProfile(source);
  const prices = profile.fields.pricing;
  assert.equal(prices.length, 2);
  assert.ok(prices.every(f => f.value === '건당 50,000원' && f.appliesTo?.value === '현장 점검'));
  assert.ok(prices.some(f => f.sourceSnippet.includes('평일에는 기본 점검 포함')));
  assert.ok(prices.some(f => f.sourceSnippet.includes('주말에는 긴급 출동 포함')));
});

for (const format of ['Markdown','structured table']) {
  test(format + ' shows the price but requires a choice when identical rates have different terms', () => {
    const cols = ['품목','단가','포함/제외 조건'];
    const firstRow = ['영상','시간당 50,000원','수정 포함'];
    const changedRow = ['영상','시간당 50,000원','수정 제외'];
    const inputFor = rows => format === 'Markdown'
      ? [cols,['---','---','---'],...rows].map(row => '| ' + row.join(' | ') + ' |').join('\n')
      : {tables:[{cols,rows}]};
    const profile = extractProfile(inputFor([firstRow,changedRow]));
    const ambiguous = rooms.createEstimateDraft(profile);
    assert.match(ambiguous.defaults.pricing, /시간당 50,000원/);
    assert.equal(ambiguous.quoteInput.hourlyRate, undefined);
    assert.equal(ambiguous.quoteInput.terms, undefined);
    const previous = rooms.patchRoomDraft(ambiguous.state, {pricing:'시간당 60000원',terms:'수정 1회 포함'});
    const chosen = rooms.createEstimateDraft(profile, {previous});
    assert.equal(chosen.quoteInput.hourlyRate, 60000);
    assert.equal(chosen.quoteInput.terms, '수정 1회 포함');
    for (const rows of [[firstRow],[firstRow, firstRow]]) {
      const agreed = rooms.createEstimateDraft(extractProfile(inputFor(rows)));
      assert.equal(agreed.quoteInput.hourlyRate, 50000);
      assert.equal(agreed.quoteInput.terms, '수정 포함');
    }
  });

  test(format + ' applies the selected product rate without importing a different product’s conditions', () => {
    const cols = ['품목','단가','포함/제외 조건'];
    const rows = [
      ['영상 편집','시간당 50,000원','수정 1회 포함'],
      ['로고 제작','시간당 70,000원','벡터 원본 별도']
    ];
    const input = format === 'Markdown'
      ? [cols,['---','---','---'],...rows].map(row => '| ' + row.join(' | ') + ' |').join('\n')
      : {tables:[{cols,rows}]};
    const {quoteInput} = rooms.createEstimateDraft(extractProfile(input), {current:{products:'영상 편집'}});
    assert.equal(quoteInput.scope, '영상 편집');
    assert.equal(quoteInput.hourlyRate, 50000);
    assert.doesNotMatch(quoteInput.terms ?? '', /벡터 원본 별도/);
    assert.equal(quoteInput.terms, '수정 1회 포함');
  });
}

test('repeated price-sheet rows retain a later distinct item in both Markdown and structured imports', () => {
  const cols = ['품목','기준 단가','포함/제외 조건','납기','비고'];
  const rows = Array.from({length:500}, (_, i) => ['부품 점검','시간당 50,000원','현장 점검 포함','접수 후 1일','자료 ' + (i + 1) + '행']);
  rows.push(['로고 인쇄','시간당 70,000원','인쇄 교정 1회 포함','접수 후 3일','새 품목']);
  const structured = {tables:[{cols,rows}]};
  const before = structuredClone(structured);
  const markdown = [cols,cols.map(() => '---'),...rows].map(row => '| ' + row.join(' | ') + ' |').join('\n');
  for (const input of [structured, markdown]) {
    const p = extractProfile(input);
    assert.equal(validateProfile(p), true);
    assert.deepEqual(p.fields.products.map(f => f.value), ['부품 점검','로고 인쇄']);
    const pricePairs = p.fields.pricing.map(f => [f.appliesTo?.value,f.value]);
    assert.deepEqual(pricePairs, [['부품 점검','시간당 50,000원'],['로고 인쇄','시간당 70,000원']]);
    assert.deepEqual(p.fields.terms.map(f => f.value), ['현장 점검 포함','인쇄 교정 1회 포함']);
    assert.deepEqual(p.fields.delivery.map(f => f.value), ['접수 후 1일','접수 후 3일']);
    const {quoteInput} = rooms.createEstimateDraft(p, {current:{products:'로고 인쇄'}});
    assert.equal(quoteInput.hourlyRate, 70000);
    assert.equal(quoteInput.terms, '인쇄 교정 1회 포함');
  }
  assert.deepEqual(structured, before);
});

test('adjoining tables with reordered headers preserve each quoted row and its own item rate', () => {
  const first = {cols:['순번','품목','단가','포함/제외 조건'],rows:Array.from({length:120}, (_, i) =>
    [String(i + 1),'일반 인쇄','시간당 30,000원','시안 1회 포함'])};
  const second = {cols:['단가','포함/제외 조건','품목','순번'],rows:[
    ['시간당 70,000원','파일 보정 포함','포스터 출력','1']
  ]};
  const toMarkdown = table => [table.cols,table.cols.map(() => '---'),...table.rows]
    .map(row => '| ' + row.join(' | ') + ' |').join('\n');
  const blocks = [first,second].map(toMarkdown);
  const excerpts = {judges:[{status:'ok',scores:blocks.map((quote, i) => ({para:i + 2,quote}))}]};
  for (const [input, quotedRows] of [[blocks.join('\n'),true],[excerpts,true],[{tables:[first,second]},false]]) {
    const profile = extractProfile(input);
    assert.equal(validateProfile(profile), true);
    assert.deepEqual(profile.fields.products.map(f => f.value), ['일반 인쇄','포스터 출력']);
    assert.deepEqual(profile.fields.pricing.map(f => [f.value,f.appliesTo.value]), [
      ['시간당 30,000원','일반 인쇄'],['시간당 70,000원','포스터 출력']
    ]);
    const fact = profile.fields.pricing[1];
    assert.equal(fact.sourceSnippet, quotedRows ? '| 시간당 70,000원 | 파일 보정 포함 | 포스터 출력 | 1 |' : '시간당 70,000원');
    const {quoteInput} = rooms.createEstimateDraft(profile, {current:{products:'포스터 출력'}});
    assert.equal(quoteInput.hourlyRate, 70000);
    assert.equal(quoteInput.terms, '파일 보정 포함');
  }
});

test('an irregular private table row cannot shift columns, poison the next row or replace a customer edit', () => {
  const source = [
    '| 품목 | 계좌번호 | 단가 | 포함/제외 조건 |','| --- | --- | --- | --- |',
    '| 책자 인쇄 | 12345678 | 시간당 30,000원 | 인쇄 교정 포함 |',
    '| 열이 빠진 행 | 23456789 | 시간당 90,000원 |',
    '| 열이 넘친 행 | 34567890 | 시간당 80,000원 | 추가 | 메모 |',
    '| 액자 인쇄 | 45678901 | 시간당 50,000원 | 포장 포함 |',
    '| 납기 | 품목 | 단가 |','| --- | --- | --- |',
    '| 접수 후 4일 | 엽서 제작 | 시간당 70,000원 |'
  ].join('\n');
  const p = extractProfile(source);
  assert.equal(validateProfile(p), true);
  assert.deepEqual(p.fields.products.map(f => f.value), ['책자 인쇄','액자 인쇄','엽서 제작']);
  const book = rooms.createEstimateDraft(p, {current:{products:'액자 인쇄'}});
  assert.equal(book.quoteInput.hourlyRate, 50000);
  assert.equal(book.quoteInput.terms, '포장 포함');
  const postcard = rooms.createEstimateDraft(p, {current:{products:'엽서 제작'}});
  assert.equal(postcard.quoteInput.hourlyRate, 70000);
  const saved = rooms.patchRoomDraft(postcard.state, {pricing:'시간당 65000원'});
  const changed = extractProfile(source.replace('70,000원','75,000원'));
  const refresh = rooms.createEstimateDraft(changed, {previous:saved});
  assert.equal(refresh.quoteInput.hourlyRate, 65000);
  assert.equal(refresh.state.cells.pricing.origin, 'user');
  assert.doesNotMatch(JSON.stringify([p,book,postcard,changed,refresh]), /12345678|23456789|34567890|45678901|90,000원|80,000원/);
});

test('an account label and eight digits pasted on separate lines are safe on the first normalization', () => {
  const raw = '계좌번호:\n12345678';
  const cleaned = normalizeText(raw);
  assert.doesNotMatch(cleaned, /12345678/);
  assert.equal(normalizeText(cleaned), cleaned);
  const state = rooms.patchRoomDraft(rooms.createEstimateDraft(emptyProfile()).state, {terms:raw});
  const restored = rooms.createEstimateDraft(emptyProfile(), {previous:structuredClone(state)});
  assert.equal(restored.defaults.terms, cleaned);
  assert.equal(restored.state.cells.terms.origin, 'user');
});

test('masking preserves line boundaries around a separately labeled bank account', () => {
  const lines = ['# 품목','계좌번호:','12345678','다음 물품'];
  const cleaned = maskSensitive(lines.join('\n')).split('\n');
  assert.equal(cleaned.length, lines.length);
  assert.equal(cleaned[0], lines[0]);
  assert.equal(cleaned[1].includes('계좌번호'), true);
  assert.equal(cleaned[3], lines[3]);
  assert.doesNotMatch(cleaned.join('\n'), /12345678/);
});

test('a formatted bank label masks full-width or bulleted digits without consuming the next product', () => {
  for (const block of ['계좌번호：\n１２３４５６７８','• 계좌번호:\n• 12345678','**계좌번호:**\n１２３４５６７８']) {
    const masked = maskSensitive(block);
    assert.equal(masked.split('\n').length, 2);
    for (const text of [masked, normalizeText(block)]) {
      assert.doesNotMatch(text.normalize('NFKC'), /12345678/);
    }
    const plan = extractProfile('# 품목\n' + block + '\n다음 물품');
    assert.doesNotMatch(JSON.stringify(plan).normalize('NFKC'), /12345678/);
    assert.match(values(plan, 'products'), /다음 물품/);
  }
});

for (const [format,phone] of [
  ['inline emphasis','010-**1234**-5678'],['Markdown line break','010-1234\n5678'],['read paragraphs','010-1234\n5678']
]) {
  test('phone redaction preserves surrounding business text across ' + format, async () => {
    const contact = '예약 안내 ' + phone + ' 영업팀';
    const source = '# 품목\n' + contact + '\n단가: **월 24,000원** (면세)\n# 개발\nOur toolkit includes Gleam. ' + contact;
    const input = format === 'read paragraphs' ? {read:{paragraphs:source.split('\n').map(text =>
      text.startsWith('# ') ? {text:text.slice(2),level:0} : {text,level:null})}} : source;
    const safeSource = maskSensitive(source);
    assert.doesNotMatch(safeSource, /010|1234|5678/);
    assert.ok(safeSource.includes('예약 안내') && safeSource.includes('영업팀'));
    assert.ok(safeSource.includes('**월 24,000원** (면세)'));
    let sent = '';
    const p = await enrichProfile(input, {turn:async request => {
      sent = JSON.stringify(request.sources);
      return {candidates:[]};
    }});
    assert.equal(validateProfile(p), true);
    assert.match(sent, /Gleam/);
    assert.match(sent, /예약 안내/);
    assert.doesNotMatch(sent, /010|1234|5678/);
    const product = values(p,'products');
    assert.ok(product.includes('예약 안내') && product.includes('영업팀'));
    assert.ok(p.fields.pricing.some(f => f.sourceSnippet.includes('**월 24,000원** (면세)')));
    const results = [p,rooms.createOssDraft(p),rooms.createEstimateDraft(p),rooms.createCompetitorDraft(p)];
    assert.doesNotMatch(JSON.stringify(results), /010|1234|5678/);
  });
}

test('a standalone account column cannot leak through a different column’s price citation', () => {
  const input = '| 품목 | 단가 | 계좌번호 |\n| --- | --- | --- |\n| 현장 점검 | 시간당 50,000원 | 12345678 |';
  const p = extractProfile(input);
  const estimate = rooms.createEstimateDraft(p);
  assert.equal(validateProfile(p), true);
  assert.match(values(p,'pricing'), /50,000원/);
  assert.doesNotMatch(JSON.stringify([p,estimate,rooms.createOssDraft(p),rooms.createCompetitorDraft(p)]), /12345678/);
});

test('serial numbers in a price sheet do not evict a distinct later product', () => {
  const input = ['| 행 번호 | 품목 | 단가 |','| --- | --- | --- |',
    ...Array.from({length:24}, (_,i) => '| ' + (i + 1) + ' | 현장 점검 | 시간당 50,000원 |'),
    '| 25 | 인쇄 교정 | 시간당 70,000원 |'].join('\n');
  const p = extractProfile(input);
  assert.deepEqual(p.fields.products.map(f => f.value), ['현장 점검','인쇄 교정']);
  assert.equal(rooms.createEstimateDraft(p, {current:{products:'인쇄 교정'}}).quoteInput.hourlyRate, 70000);
});

test('a premium subscription price cannot become the recommendation for an explicitly named basic plan', () => {
  const p = extractProfile('품목: 기본 요금제\n# 기타\n프리미엄 구독료는 59,000원입니다.');
  assert.match(values(p,'pricing'), /59,000원/);
  const estimate = rooms.createEstimateDraft(p);
  assert.equal(estimate.defaults.products, '기본 요금제');
  assert.equal(estimate.defaults.pricing, '');
  assert.equal(estimate.quoteInput.hourlyRate, undefined);
});

for (const format of ['Markdown','structured paragraphs']) {
  test(format + ' keeps a split account number out of every room and the optional turn', async () => {
    const lines = ['# 품목','계좌번호:','12345678','다음 물품','# 기타','계좌번호:','12345678. Our toolkit includes Gleam.'];
    const input = format === 'Markdown' ? lines.join('\n') : {paragraphs: lines.map(text =>
      text.startsWith('# ') ? {text:text.slice(2),level:0} : {text,level:null})};
    const baseline = extractProfile(input);
    let sent = '';
    const enriched = await enrichProfile(input, {turn:async request => {
      sent = JSON.stringify(request.sources);
      return {candidates:[]};
    }});
    assert.ok(sent.includes('Our toolkit includes Gleam.'), 'the text next to the account number must actually reach the turn');
    assert.doesNotMatch(sent, /12345678/);
    for (const profile of [baseline,enriched]) {
      assert.equal(validateProfile(profile), true);
      const ossDraft = rooms.createOssDraft(profile);
      const estimate = rooms.createEstimateDraft(profile);
      const competitors = rooms.createCompetitorDraft(profile);
      assert.doesNotMatch(JSON.stringify([profile,ossDraft,estimate,competitors]), /12345678/);
      assert.ok(ossDraft.about.make.includes('다음 물품'));
      assert.ok(estimate.defaults.products.includes('다음 물품'));
    }
  });
}

test('a structured pricing table binds each cell to the documented product in its own row', () => {
  const record = {sections:[{title:'서비스',tables:[{cols:['품목','기준 단가'],rows:[
    ['영상 편집','시간당 50,000원'], ['로고 디자인','시간당 70,000원']
  ]}]}]};
  const p = extractProfile(record);
  assert.equal(validateProfile(p), true);
  assert.deepEqual(p.fields.pricing.map(fact => [fact.value,fact.appliesTo?.value]), [
    ['시간당 50,000원','영상 편집'],['시간당 70,000원','로고 디자인']
  ]);
  for (const fact of p.fields.pricing) assert.ok(fact.appliesTo.sourceSnippet.includes(fact.appliesTo.value));
  const {quoteInput} = rooms.createEstimateDraft(p, {current:{products:'로고 디자인'}});
  assert.equal(quoteInput.hourlyRate, 70000);
});

test('pricing association cannot use raw private data as its cited product name', () => {
  const p = exampleProfile();
  const email = 'private+fake@example.com';
  p.fields.pricing[0].appliesTo = {...known('작업'), value:email, sourceSnippet:email};
  assert.equal(validateProfile(p), false);
});

test('a price cannot use an association nested inside another association', () => {
  const p = exampleProfile();
  p.fields.pricing[0].appliesTo = {...known('탁상등 점검'), appliesTo:known('별도 점검')};
  assert.equal(validateProfile(p), false);
});

test('only a known pricing fact accepts a product association', () => {
  const p = exampleProfile();
  p.fields.overview[0].appliesTo = known('탁상등 점검');
  assert.equal(validateProfile(p), false);
  const unfilled = emptyProfile();
  unfilled.fields.pricing[0].appliesTo = known('탁상등 점검');
  assert.equal(validateProfile(unfilled), false);
});

test('a slash in a single service name does not split its price in two', () => {
  const profile = extractProfile('품목: 촬영/편집 패키지\n기준 단가: 시간당 50000원');
  const {quoteInput} = rooms.createEstimateDraft(profile);
  assert.equal(quoteInput.scope, '촬영/편집 패키지');
  assert.equal(quoteInput.hourlyRate, 50000);
});

test('an escaped absolute local file path in the URL pathname never leaves the draft', () => {
  const url = 'https://shop.example.com/%2FUsers%2Fdemo%2Fplan.pdf';
  assert.equal(safeHttpsUrl(url), '');
  const profile = extractProfile('경쟁사: 공방 ' + url);
  assert.doesNotMatch(JSON.stringify(profile), /plan\.pdf/iu);
  assert.deepEqual(rooms.createCompetitorDraft(profile).actions, []);
});

test('a two-part account number with an abbreviated bank name is masked', () => {
  const source = '입금은 신한 110123-456789';
  assert.doesNotMatch(maskSensitive(source), /110123|456789/u);
  assert.doesNotMatch(JSON.stringify(extractProfile('회사 소개: ' + source)), /110123|456789/u);
});

test('a pasted tab in a real delivery date keeps the date and time intact', () => {
  const date = '2026-12-02\t20:00';
  assert.equal(normalizeText(date), '2026-12-02 20:00');
  const {state} = rooms.createEstimateDraft(emptyProfile());
  const edited = rooms.patchRoomDraft(state, {delivery:date});
  assert.equal(rooms.createEstimateDraft(emptyProfile(), {previous:edited}).defaults.delivery, '2026-12-02 20:00');
});

test('a deposit fraction is a reusable payment term while a dotted delivery date is order specific', () => {
  const terms = '계약금 1/3 선지급, 잔금은 납품 후';
  const {defaults} = rooms.createEstimateDraft(emptyProfile(), {replyHistory:[{
    outgoing:true,at:1,text:'기본 조건: ' + terms + '\n납기 기준: 12.10까지 납품'
  }]});
  assert.equal(defaults.terms, terms);
  assert.equal(defaults.delivery, '');
});

test('a rival subheading under a plain heading and all its pages keep one store owner', () => {
  const urls = ['https://noeul.example.com/menu','https://noeul.example.com/price'];
  const text = ['경쟁사','### 노을',...urls.map(url => 'URL: ' + url)].join('\n');
  const profile = extractProfile(text);
  assert.deepEqual(profile.competitors.map(r => [r.name.value,r.url.value]), urls.map(url => ['노을',url]));
  const first = rooms.createCompetitorDraft(profile);
  const stored = competitorStore.updateList(competitorStore.emptyList(), first.actions[0].action, first.actions[0].args, 0);
  const second = rooms.createCompetitorDraft(profile, {existingList:stored});
  assert.equal(second.actions.length, 1);
  const action = second.actions[0];
  assert.equal(action.args.owner, stored.rivals[0].id);
  const complete = competitorStore.updateList(stored, action.action, action.args, 0);
  assert.equal(complete.rivals.length, 1);
  assert.deepEqual(complete.rivals[0].pages.map(page => page.url), urls);
});

test('a clearly labeled business name ending like a sentence is still a name', () => {
  const text = '경쟁사: 맛있다 https://vendor.example.com/menu';
  const {actions} = rooms.createCompetitorDraft(extractProfile(text));
  assert.equal(actions.length, 1);
  assert.equal(actions[0].args.name, '맛있다');
});

test('a lowercase API key parameter never survives URL validation or redaction', () => {
  const url = 'https://shop.example.com/menu?apikey=demo-synthetic-marker';
  assert.equal(safeHttpsUrl(url), '');
  assert.doesNotMatch(maskSensitive(url), /demo-synthetic-marker/);
});

test('a public twelve-digit Naver blog article ID remains a valid rival source', () => {
  const url = 'https://blog.naver.com/solioqa/223123456789';
  assert.equal(safeHttpsUrl(url), url);
  const {actions} = rooms.createCompetitorDraft(extractProfile('경쟁사: 공방 ' + url));
  assert.equal(actions[0].args.url, url);
});

test('comma-separated named rivals retain their own URL and trailing comparison', () => {
  const p = extractProfile('경쟁사: A https://a.kr (빠른 배송), B https://b.kr (저가)');
  const rows = rooms.createCompetitorDraft(p).rows;
  assert.deepEqual(rows.map(({name,url,comparison}) => [name,url,comparison]), [
    ['A','https://a.kr/','빠른 배송'],['B','https://b.kr/','저가']
  ]);
});

test('a list of bare rival names assigns a URL only to the rival it follows', () => {
  const p = extractProfile('경쟁사: 서울치과, 바른치과 https://b.kr');
  assert.deepEqual(rooms.createCompetitorDraft(p).rows.map(({name,url}) => [name,url]), [
    ['서울치과',''],['바른치과','https://b.kr/']
  ]);
  const namesOnly = extractProfile('경쟁사: A사, B사');
  assert.deepEqual(namesOnly.competitors.map(r => r.name.value), ['A사','B사']);
});

test('an anonymous rejected link cannot set a comparison on the preceding accepted link', () => {
  const source = '## 경쟁사\nURL: https://a.kr\nURL: javascript:void(0)\n비교: 저가';
  const p = extractProfile(source);
  assert.equal(values(p,'comparisonPoints'), '');
  const rows = rooms.createCompetitorDraft(p).rows;
  assert.equal(rows.find(r => r.url === 'https://a.kr/').comparison, '');
});

test('rival subheadings after a plain section heading may begin with a comparison or bare link', () => {
  for (const detail of ['비교: 저가','https://b.kr','[사이트](https://b.kr)']) {
    const p = extractProfile('경쟁사\n### B상점\n' + detail);
    const row = rooms.createCompetitorDraft(p).rows.find(r => r.name === 'B상점');
    assert.ok(row, detail);
    assert.equal(values(p,'comparisonPoints'), '');
    if (detail.startsWith('비교')) assert.equal(row.comparison, '저가');
    else assert.equal(row.url, 'https://b.kr/');
  }
});

test('a slash date with a weekday, action, or a final-payment deadline cannot be reused', () => {
  const fields = [
    ['delivery','납기 기준: 3/15(금)까지'], ['delivery','납기 기준: 3/15일 납품'],
    ['delivery','납기 기준: 3/15 발송 예정'], ['terms','기본 조건: 잔금 3/15까지 입금']
  ];
  for (const [field,text] of fields) {
    const {defaults} = rooms.createEstimateDraft(emptyProfile(), {replyHistory:[{outgoing:true,at:1,text}]});
    assert.equal(defaults[field], '', text);
  }
  const policy = '계약금은 총액의 30%';
  const {defaults} = rooms.createEstimateDraft(emptyProfile(), {replyHistory:[{outgoing:true,at:1,text:'기본 조건: ' + policy}]});
  assert.equal(defaults.terms, policy);
});

test('won prices retain their per-sheet and per-week units', () => {
  for (const value of ['\\5000/장','\\30000/주']) {
    const p = extractProfile('품목: 인쇄\n단가: ' + value);
    assert.equal(values(p,'pricing').replace(/^₩/u,'\\'), value);
    assert.equal(rooms.createEstimateDraft(p).defaults.pricing.replace(/^₩/u,'\\'), value);
  }
});

test('a link cannot disclose credentials or a user directory written with escaped separators', () => {
  for (const key of ['servicekey','authkey','authtoken','sessionid']) {
    const secret = 'example-test-secret';
    const url = 'https://shop.example.com/?' + key + '=' + secret;
    assert.equal(safeHttpsUrl(url), '', key);
    assert.equal(maskSensitive(url).includes(secret), false, key);
  }
  const path = 'https://shop.example.com/Users%2Fdemo%2FDesktop%2Fplan.pdf';
  assert.equal(safeHttpsUrl(path), '');
  assert.doesNotMatch(maskSensitive(path), /Desktop|plan\.pdf/iu);
  const publicProduct = 'https://shop.example.com/menu?product_code=desk-lamp';
  assert.equal(safeHttpsUrl(publicProduct), publicProduct);
});

test('a short bank label still protects a two-part account number', () => {
  for (const [bank,account] of [['KB','123456-78901'],['NH','302-12345678']]) {
    const source = '회사 소개: 공방 운영, 입금은 ' + bank + ' ' + account;
    assert.equal(maskSensitive(source).includes(account), false, bank);
    assert.equal(JSON.stringify(extractProfile(source)).includes(account), false, bank);
  }
});

test('a won amount entered on a Korean keyboard survives extraction and manual editing', () => {
  const value = '\\50,000 (부가세 별도)';
  const profile = extractProfile('단가: ' + value);
  const pricing = values(profile, 'pricing');
  assert.match(pricing, /[\\₩]50,000 \(부가세 별도\)/u);
  const draft = rooms.createEstimateDraft(profile);
  const edited = rooms.patchRoomDraft(draft.state, {pricing:value});
  const refreshed = rooms.createEstimateDraft(emptyProfile(), {previous:edited});
  assert.equal(refreshed.defaults.pricing, pricing);
});

test('grouped numbers cannot make a persisted user edit invalid on the next read', () => {
  const value = '참고 1000\t2000  3000';
  const cleaned = normalizeText(value);
  assert.equal(normalizeText(cleaned), cleaned);
  assert.equal(cleaned.replace(/\D/gu, '').includes('100020003000'), false);
  const draft = rooms.createEstimateDraft(exampleProfile());
  const edited = rooms.patchRoomDraft(draft.state, {pricing:value});
  const refreshed = rooms.createEstimateDraft(emptyProfile(), {previous:edited});
  assert.equal(refreshed.defaults.pricing, cleaned);
  assert.equal(refreshed.state.cells.pricing.origin, 'user');
});

function exampleProfile(changes = {}) {
  const profile = emptyProfile();
  const data = {title:'새봄 공방', overview:'등을 수리하는 공방', industry:'생활 수리', targetCustomers:'동네 주민',
    products:'탁상등 점검', pricing:'방문당 20,000원', delivery:'접수 후 2영업일', terms:'부품 비용 별도',
    differentiators:'수리 과정 사진 공유', tone:'정중한 존댓말', techStack:'Python', ...changes};
  for (const [field,value] of Object.entries(data)) profile.fields[field] = [known(value)];
  return profile;
}

function rival(name, url, comparison = '배송 기간') {
  return {name:known(name), url:url ? known(url) : missingFact(), comparison:known(comparison)};
}

test('all OSS drafts use the real validList shape, also when the plan is empty', () => {
  for (const profile of [emptyProfile(), exampleProfile(), extractProfile(fixture('반찬구독'))]) {
    const {about} = rooms.createOssDraft(profile);
    assert.deepEqual(Object.keys(about).sort(), ['make','tools','work']);
    assert.equal(oss.validList({...oss.emptyList(), about}), true);
  }
  const {about} = rooms.createOssDraft(exampleProfile());
  assert.match(about.work, /수리/);
  assert.match(about.make, /탁상등/);
  assert.match(about.tools, /Python/);
});

test('OSS clips joined product facts to its actual 400-code-unit ceiling', () => {
  const profile = exampleProfile();
  profile.fields.products = ['가','나','다'].map(c => known(c.repeat(250)));
  const {about} = rooms.createOssDraft(profile);
  assert.ok(about.make.length <= 400 && about.make.length >= 250);
  assert.equal(oss.validList({...oss.emptyList(), about}), true);
});

test('a pre-existing OSS entry wins on the very first extraction', () => {
  const {about,state} = rooms.createOssDraft(exampleProfile(), {current:{tools:'Rust'}});
  assert.equal(about.tools, 'Rust');
  assert.equal(state.cells.tools.origin, 'user');
  assert.equal(state.cells.make.origin, 'plan');
});

test('a 900-character public product URL reaches the rival store intact', () => {
  const url = 'https://tools.example.com/catalog/' + 'a'.repeat(870);
  const profile = extractProfile('경쟁사: 공구상 ' + url);
  assert.equal(validateProfile(profile), true);
  assert.equal(profile.competitors[0].url.value, url);
  const {actions} = rooms.createCompetitorDraft(profile);
  assert.equal(actions[0].args.url, url);
  const list = competitorStore.updateList(competitorStore.emptyList(), actions[0].action, actions[0].args, 0);
  assert.equal(list.rivals[0].pages[0].url, url);
});

test('diff and patch identify field edits without locking its untouched neighbors', () => {
  const first = rooms.createOssDraft(exampleProfile());
  const edited = {...first.about, work:'수리 교육', tools:''};
  assert.deepEqual(rooms.diffRoomDraft(first.state, edited), {work:'수리 교육', tools:''});
  const after = rooms.patchRoomDraft(first.state, {work:'수리 교육', tools:''});
  const refreshed = rooms.createOssDraft(exampleProfile({products:'현장 점검', techStack:'Go'}), {previous:after});
  assert.equal(refreshed.about.work, '수리 교육');
  assert.equal(refreshed.about.tools, '');
  assert.match(refreshed.about.make, /현장 점검/);
  assert.match(first.about.tools, /Python/);
  assert.equal(first.state.cells.work.origin, 'plan');
});

test('explicitly re-entering the same value marks a user choice', () => {
  const first = rooms.createOssDraft(exampleProfile());
  const locked = rooms.patchRoomDraft(first.state, {tools:first.about.tools});
  assert.equal(locked.cells.tools.origin, 'user');
  assert.equal(rooms.createOssDraft(exampleProfile({techStack:'Go'}), {previous:locked}).about.tools, first.about.tools);
});

test('current room values reveal manual edits made outside the previous extraction', () => {
  const first = rooms.createOssDraft(exampleProfile());
  const result = rooms.createOssDraft(exampleProfile({products:'출장 점검', techStack:'Go'}),
    {current:{...first.about, tools:''}, previous:first.state});
  assert.equal(result.about.tools, '');
  assert.match(result.about.make, /출장 점검/);
});

test('rival actions pass the production store and preserve row-specific comparisons', () => {
  const profile = exampleProfile();
  profile.competitors = [rival('노을','https://NOEUL.example.com/shop/'), rival('새벽','https://dawn.example.com/','구독료')];
  const {rows,actions} = rooms.createCompetitorDraft(profile);
  assert.equal(rows.length, 2);
  assert.equal(rows.find(r => r.name === '새벽').comparison, '구독료');
  let list = competitorStore.emptyList();
  for (const {action,args} of actions) list = competitorStore.updateList(list, action, args, 0);
  assert.deepEqual(list.rivals.map(r => [r.name,r.pages[0].url]), [
    ['노을','https://noeul.example.com/shop'],['새벽','https://dawn.example.com/']
  ]);
});

test('a mentioned competitor with no public site is visible but creates no store action', () => {
  const p = exampleProfile();
  p.competitors = [rival('이웃 공방','')];
  const draft = rooms.createCompetitorDraft(p);
  assert.equal(draft.rows[0].name, '이웃 공방');
  assert.equal(draft.rows[0].url, '');
  assert.deepEqual(draft.actions, []);
});

test('a competitor URL alone can use the host name generated by the real store', () => {
  const url = 'https://store.example.com/catalog';
  const p = extractProfile('경쟁사: ' + url);
  assert.equal(validateProfile(p), true);
  assert.equal(p.competitors[0].name.status, 'unknown');
  assert.equal(p.competitors[0].url.value, url);
  const {actions} = rooms.createCompetitorDraft(p);
  assert.equal(actions.length, 1);
  assert.equal(actions[0].args.name, undefined);
  const list = competitorStore.updateList(competitorStore.emptyList(), actions[0].action, actions[0].args, 0);
  assert.equal(list.rivals[0].name, 'store');
  assert.equal(list.rivals[0].pages[0].url, url);
});

test('repeated equivalent public URLs produce at most one page-add', () => {
  const p = exampleProfile();
  p.competitors = [rival('노을','https://noeul.example.com/offer/'), rival('별칭','https://noeul.example.com/offer#about')];
  const {actions} = rooms.createCompetitorDraft(p);
  assert.equal(actions.length, 1);
  assert.doesNotThrow(() => competitorStore.updateList(competitorStore.emptyList(), actions[0].action, actions[0].args, 0));
});

test('a populated competitor list never receives an action for an existing page', () => {
  const p = exampleProfile();
  p.competitors = [rival('노을','https://noeul.example.com/offer')];
  const first = rooms.createCompetitorDraft(p);
  const list = competitorStore.updateList(competitorStore.emptyList(), first.actions[0].action, first.actions[0].args, 0);
  const snapshot = structuredClone(list);
  assert.deepEqual(rooms.createCompetitorDraft(p, {existingList:list}).actions, []);
  assert.deepEqual(list, snapshot);
});

test('the sixth rival cannot produce a page-add rejected by the existing store', () => {
  const p = exampleProfile();
  p.competitors = Array.from({length:6}, (_, i) => rival('매장 ' + i,'https://shop' + i + '.example.com/menu'));
  const {actions} = rooms.createCompetitorDraft(p);
  assert.equal(actions.length, 5);
  let list = competitorStore.emptyList();
  for (const {action,args} of actions) list = competitorStore.updateList(list, action, args, 0);
  assert.equal(list.rivals.length, 5);
});

test('moving a row preserves a manually changed competitor name at its original URL', () => {
  const p = exampleProfile();
  p.competitors = [rival('노을','https://noeul.example.com'), rival('새벽','https://dawn.example.com')];
  const first = rooms.createCompetitorDraft(p);
  const key = first.rows.find(r => r.name === '노을').key + '.name';
  const locked = rooms.patchRoomDraft(first.state, {[key]:'노을 제작소'});
  const reordered = {...p, competitors:p.competitors.slice().reverse()};
  const result = rooms.createCompetitorDraft(reordered, {previous:locked});
  assert.equal(result.rows.find(r => r.url === 'https://noeul.example.com/').name, '노을 제작소');
  assert.equal(result.rows.find(r => r.url === 'https://dawn.example.com/').name, '새벽');
});

test('all seven estimate recommendations retain their own meaning', () => {
  const profile = exampleProfile();
  const {defaults} = rooms.createEstimateDraft(profile);
  assert.deepEqual(Object.keys(defaults).sort(), ['introduction','products','pricing','delivery','terms','differentiators','tone'].sort());
  for (const [key,field] of Object.entries({introduction:'overview',products:'products',pricing:'pricing',delivery:'delivery',
    terms:'terms',differentiators:'differentiators',tone:'tone'})) {
    assert.ok(defaults[key].includes(values(profile,field)), key + '=' + defaults[key]);
  }
});

test('a per-visit estimate is not an hourly rate', () => {
  const {defaults,quoteInput} = rooms.createEstimateDraft(exampleProfile());
  assert.match(defaults.pricing, /방문당 20,000원/);
  assert.equal(quoteInput.hourlyRate, undefined);
  assert.equal(quoteInput.total, undefined);
});

test('selecting another item cannot transfer an hourly rate from the first table row', () => {
  const source = '| 품목 | 기준 단가 |\n| --- | --- |\n| 영상 편집 | 시간당 50000원 |\n| 로고 디자인 | 미정 |';
  const profile = extractProfile(source);
  assert.match(values(profile,'pricing'), /50000원/);
  const next = rooms.createEstimateDraft(profile, {current:{products:'로고 디자인'}});
  assert.equal(next.quoteInput.scope, '로고 디자인');
  assert.equal(next.quoteInput.hourlyRate, undefined);
  assert.doesNotMatch(next.defaults.pricing, /50000/);
});

test('a comma-grouped hourly rate for the selected item is a real calculator input', () => {
  const source = '주요 품목: 영상 편집\n기준 단가: 시간당 50,000원';
  const {quoteInput} = rooms.createEstimateDraft(extractProfile(source));
  assert.equal(quoteInput.scope, '영상 편집');
  assert.equal(quoteInput.hourlyRate, 50000);
});

test('selecting a priced item retrieves its own hourly rate from the same row', () => {
  const source = '| 품목 | 단가 |\n| --- | --- |\n| 영상 편집 | 시간당 50,000원 |\n| 로고 디자인 | 시간당 70,000원 |';
  const {defaults,quoteInput} = rooms.createEstimateDraft(extractProfile(source), {current:{products:'로고 디자인'}});
  assert.match(defaults.pricing, /70,000원/);
  assert.doesNotMatch(defaults.pricing, /50,000원/);
  assert.equal(quoteInput.hourlyRate, 70000);
});

test('a past sent reply outranks the plan only in the fields it supplies', () => {
  const {defaults,state} = rooms.createEstimateDraft(exampleProfile(), {
    replyHistory:[{outgoing:true,text:'기준 단가: 건당 5만 원',at:123}]
  });
  assert.match(defaults.pricing, /건당 5만 원/);
  assert.equal(state.cells.pricing.origin, 'history');
  assert.match(defaults.terms, /부품 비용 별도/);
});

test('a customer inquiry never sets the seller default price', () => {
  const {defaults,state} = rooms.createEstimateDraft(exampleProfile(), {
    replyHistory:[{outgoing:false,text:'기준 단가: 100원',at:456}]
  });
  assert.match(defaults.pricing, /방문당 20,000원/);
  assert.equal(state.cells.pricing.origin, 'plan');
});

for (const [field, text] of [
  ['delivery','납기 기준: 2024-05-09까지 배송'],
  ['delivery','납기 기준: 12월 4일 납품'],
  ['pricing','기준 단가: 총액 3,000,000원'],
  ['terms','기본 조건: 이번 계약의 총액 400만원'],
  ['pricing','기준 단가: ' + '특별 단가 '.repeat(85) + '200원'],
  ['terms','기본 조건: ' + '특별 조건 '.repeat(85) + '부품 제외']
]) {
  test('a past transaction or incomplete history field cannot become a standard: ' + text.slice(0,24), () => {
    const profile = exampleProfile();
    const past = {outgoing:true, at:1, text};
    const {defaults,state} = rooms.createEstimateDraft(profile, {replyHistory:[past]});
    assert.equal(defaults[field], values(profile,field));
    assert.equal(state.cells[field].origin, 'plan');
  });
}

for (const term of ['매월 15일','접수 후 5영업일']) {
  test('a reusable delivery policy in a reply remains available: ' + term, () => {
    const past = {outgoing:true, at:1, text:'납기 기준: ' + term};
    const {defaults,state} = rooms.createEstimateDraft(exampleProfile(), {replyHistory:[past]});
    assert.equal(defaults.delivery, term);
    assert.equal(state.cells.delivery.origin, 'history');
  });
}

test('a capped recommendation never drops the condition from its final price', () => {
  const profile = exampleProfile();
  const first = '기본 수리 ' + '가'.repeat(370) + ' 건당 3만원';
  const second = '긴급 진단은 5,000만원이 아니라 현장 점검 뒤 별도로 확정합니다.';
  profile.fields.pricing = [known(first), known(second)];
  const {defaults} = rooms.createEstimateDraft(profile);
  assert.equal(defaults.pricing, first);
});

test('a manually cleared estimate remains empty even after a newer reply', () => {
  const first = rooms.createEstimateDraft(exampleProfile());
  const previous = rooms.patchRoomDraft(first.state, {pricing:''});
  const refreshed = rooms.createEstimateDraft(exampleProfile(), {previous,
    replyHistory:[{outgoing:true,text:'기준 단가: 방문당 3만 원',at:456}]});
  assert.equal(refreshed.defaults.pricing, '');
  assert.equal(refreshed.state.cells.pricing.origin, 'user');
});

test('an explicitly remembered quote produces usable fields for the actual estimate calculator', () => {
  const quote = {scope:'작업대 점검', hourlyRate:50000, replyFormat:'items', repeatMethod:{id:'saved',unit:'건',includedRevisions:1},
    quantity:90, deadline:'2001-01-01', allocation:900000};
  const result = rooms.createEstimateDraft(exampleProfile(), {quotes:[quote],
    replyHistory:[{outgoing:true, text:'기준 단가: 시간당 70000원', at:1}]});
  assert.equal(result.quoteInput.hourlyRate, 50000);
  assert.equal(result.quoteInput.scope, quote.scope);
  assert.equal(result.quoteInput.replyFormat, 'items');
  assert.equal(result.quoteInput.deadline, undefined);
  assert.equal(result.quoteInput.allocation, undefined);
  assert.equal(result.quoteInput.quantity, undefined);
  // Quantity and effort must come from the current inquiry.
  const calculated = quoteFields({...result.quoteInput, title:'이번 점검', quantity:2, buildMinutes:30, revisionMinutes:0,
    directCost:0, subcontractCost:0, taxMode:'none', allocation:0}, null);
  assert.equal(calculated.total, 50000);
});

test('an ordinary quote cannot implicitly select a repeat method', () => {
  const quote = {scope:'이전 거래처 품목', hourlyRate:50000, replyFormat:'items'};
  const result = rooms.createEstimateDraft(exampleProfile(), {quotes:[quote]});
  assert.match(result.defaults.products, /탁상등/);
  assert.equal(result.quoteInput.hourlyRate, undefined);
});

test('a manually changed item cannot inherit the remembered hourly rate', () => {
  const quote = {scope:'작업대 점검', hourlyRate:50000, repeatMethod:{id:'saved',unit:'건',includedRevisions:1}};
  const result = rooms.createEstimateDraft(exampleProfile(), {quotes:[quote],current:{products:'새 선반 조립'}});
  assert.equal(result.defaults.products, '새 선반 조립');
  assert.equal(result.quoteInput.hourlyRate, undefined);
});

test('newest complete outgoing policy wins, independently of input order', () => {
  const earlier = {outgoing:true,at:1,text:'기준 단가: 건당 1만 원'};
  const later = {outgoing:true,at:2,text:'기준 단가: 건당 2만 원'};
  for (const replyHistory of [[earlier,later], [later,earlier]]) {
    const result = rooms.createEstimateDraft(exampleProfile(), {replyHistory});
    assert.equal(result.defaults.pricing, '건당 2만 원');
  }
});

test('equally dated applicable policies preserve original history order and ignore other products', () => {
  const generic = {outgoing:true,at:12,text:'기준 단가: 건당 3만 원'};
  const specific = {outgoing:true,at:12,text:'주요 품목: 탁상등 점검\n기준 단가: 건당 5만 원'};
  const other = {outgoing:true,at:20,text:'주요 품목: 별도 제품\n기준 단가: 건당 1만 원'};
  const obsolete = {outgoing:true,at:2,text:'기준 단가: 건당 2만 원'};
  for (const [first,second,expected] of [[generic,specific,'건당 3만 원'],[specific,generic,'건당 5만 원']]) {
    const history = [obsolete,first,other,second];
    const before = structuredClone(history);
    const {defaults} = rooms.createEstimateDraft(exampleProfile(), {current:{products:'탁상등 점검'},replyHistory:history});
    assert.equal(defaults.pricing, expected);
    assert.deepEqual(history, before);
  }
});

for (const flags of [{draft:true}, {partialBody:true}, {uncertain:true}, {automatic:true}]) {
  test('unreliable history with ' + Object.keys(flags)[0] + ' cannot seed a quote', () => {
    const message = {outgoing:true,at:2,text:'기준 단가: 한 건 100원', ...flags};
    assert.equal(rooms.createEstimateDraft(exampleProfile(), {replyHistory:[message]}).defaults.pricing, '방문당 20,000원');
  });
}

test('a removed competitor row stays removed upon re-extraction', () => {
  const p = exampleProfile();
  p.competitors = [rival('노을','https://noeul.example.com/'), rival('새벽','https://dawn.example.com/')];
  const first = rooms.createCompetitorDraft(p);
  const remaining = first.rows.filter(r => r.name === '새벽');
  const edited = rooms.createCompetitorDraft(p, {previous:first.state, current:remaining});
  const refreshed = rooms.createCompetitorDraft(p, {previous:edited.state});
  assert.deepEqual(refreshed.rows.map(row => row.name), ['새벽']);
  assert.deepEqual(refreshed.actions.map(action => action.args.name), ['새벽']);
});

test('a source-only edit never overwrites a manually changed comparison', () => {
  const p = exampleProfile();
  p.competitors = [rival('노을','https://noeul.example.com/')];
  const first = rooms.createCompetitorDraft(p);
  const key = first.rows[0].key + '.comparison';
  const edited = rooms.patchRoomDraft(first.state, {[key]:'사후 지원'});
  const refreshed = rooms.createCompetitorDraft({...p,competitors:[rival('노을','https://noeul.example.com/','가맹 비용')]}, {previous:edited});
  assert.equal(refreshed.rows[0].comparison, '사후 지원');
});

test('when a plan removes a rival, the manually edited comparison keeps its original name and page', () => {
  const p = exampleProfile();
  p.competitors = [rival('노을','https://noeul.example.com/')];
  const first = rooms.createCompetitorDraft(p);
  const key = first.rows[0].key;
  const edited = rooms.patchRoomDraft(first.state, {[key + '.comparison']:'사후 지원'});
  const next = rooms.createCompetitorDraft(emptyProfile(), {previous:edited});
  assert.deepEqual(next.rows, [{key,name:'노을',url:'https://noeul.example.com/',comparison:'사후 지원'}]);
  assert.equal(next.state.cells[key + '.name'].origin, 'plan');
  assert.equal(next.state.cells[key + '.url'].origin, 'plan');
  assert.equal(next.state.cells[key + '.comparison'].origin, 'user');
  const removed = rooms.patchRoomDraft(next.state, {[key + '.enabled']:''});
  const absent = rooms.createCompetitorDraft(emptyProfile(), {previous:removed});
  assert.deepEqual(absent.rows, []);
  assert.deepEqual(rooms.createCompetitorDraft(p, {previous:absent.state}).rows, []);
});

test('a private URL supplied as a manual patch cannot become a room action', () => {
  const p = exampleProfile();
  p.competitors = [rival('노을','https://noeul.example.com/')];
  const first = rooms.createCompetitorDraft(p);
  assert.throws(() => rooms.patchRoomDraft(first.state, {[first.rows[0].key + '.url']:'https://127.0.0.1'}), TypeError);
  assert.equal(first.rows[0].url, 'https://noeul.example.com/');
});

test('evidence near the end of a long line is retained within the citation ceiling', () => {
  const source = '기록 '.repeat(400) + '바느질 공방' + ' 확인'.repeat(300);
  const fact = makeFact('바느질 공방', source);
  assert.equal(fact.status, 'known');
  assert.ok(fact.sourceSnippet.length <= 600);
  assert.ok(fact.sourceSnippet.includes('바느질 공방'));
  assert.ok(source.includes(fact.sourceSnippet));
});

// P1-1, P3-1: price detection reads each amount once.
test('price detection stays linear on long runs of unit words, digits and dots', () => {
  for (const input of [
    '# 공방 사업계획서\n매출 1' + ' 만'.repeat(30) + ' 목표',
    '# 공방 사업계획서\n' + '1.'.repeat(10000),
    '# 공방 사업계획서\n## 가격 정책\n' + '1 만 '.repeat(4000),
    '# 공방 사업계획서\n단가:\n' + '1,'.repeat(9000),
  ]) {
    const started = performance.now();
    const profile = extractProfile(input);
    const elapsed = performance.now() - started;
    assert.ok(elapsed < 50, input.slice(0, 30) + ' took ' + elapsed.toFixed(1) + 'ms');
    assert.equal(validateProfile(profile), true);
    assert.equal(values(profile, 'pricing'), '');
  }
});

test('spaced, mixed and foreign amounts remain prices after the linear rewrite', () => {
  for (const value of ['1만 2,500원', '3.5 만 원', '1만5000원', '100만 2천원', '회원만 5,000원 할인', '30 USD', '₩50,000', '무료']) {
    assert.equal(values(extractProfile('품목: 인쇄\n단가:\n' + value), 'pricing'), value);
  }
  assert.equal(values(extractProfile('품목: 인쇄\n단가:\n1 만'), 'pricing'), '');
  assert.equal(values(extractProfile('# 공방 사업계획서\n탁상등 수리 가격은 1만 2,500원입니다.'), 'pricing'), '탁상등 수리 가격은 1만 2,500원입니다.');
});

// P1-2: a clipped normalization reads the same on its own.
test('a clipped OSS description reloads as saved when a year list meets the 400-character edge', () => {
  for (let length = 370; length <= 400; length++) {
    const profile = exampleProfile({overview:'가'.repeat(length), industry:'고객 2024 2025 2026년 확장'});
    const first = rooms.createOssDraft(profile);
    assert.ok(first.about.work.length <= 400);
    assert.equal(normalizeText(first.about.work, 400), first.about.work);
    assert.doesNotMatch(first.about.work, /\[가림\]/);
    const again = rooms.createOssDraft(profile, {previous:first.state});
    assert.equal(again.about.work, first.about.work, String(length));
  }
});

test('a rival comparison cut at the citation limit keeps a valid profile without inventing a mask', () => {
  for (let length = 570; length <= 600; length++) {
    const filler = '나라 '.repeat(300).slice(0, length - 8);
    const profile = extractProfile('## 경쟁사\n### 노을\n비교 포인트: ' + filler + ' 150000000000원 규모');
    assert.equal(validateProfile(profile), true, String(length));
    const {comparison} = profile.competitors[0];
    assert.equal(comparison.status, 'known');
    assert.ok(comparison.sourceSnippet.length <= 600);
    assert.doesNotMatch(comparison.sourceSnippet, /\[가림\]/);
  }
});

test('every clipped normalization is idempotent and never shows what the full text hides', () => {
  const source = '고객 2024 2025 2026년 확장, 매출 150000000000원, 연락처 010-1234-5678, 계좌번호: 12345678, ' +
    '메일 qa@example.com, 단가 30,000원 /1회, https://shop.example.com/menu/lamp 2026-12-02 20:00 자료 /Users/demo/plan.pdf';
  const full = normalizeText(source, 2000);
  const masks = text => (text.match(/\[가림\]/gu) || []).length;
  for (let limit = 0; limit <= source.length + 4; limit++) {
    const once = normalizeText(source, limit);
    assert.ok(once.length <= limit);
    assert.equal(normalizeText(once, limit), once, String(limit));
    assert.equal(normalizeText(once, 2000), once, String(limit));
    assert.doesNotMatch(once, /010|1234|5678|qa@|example\.com,|demo|plan\.pdf|\[(?:가림?)?$/u);
    assert.ok(!once.includes('https://') || once.includes('https://shop.example.com/menu/lamp'), once);
    assert.ok(masks(once) <= masks(full), once);
  }
});

// P1-3: one list of rival and market wording for the extractor and the estimate room.
test('a market, chain or rival rate under our price heading is never our price or estimate default', () => {
  const others = ['시장 평균 가격은 시간당 40,000원입니다.', '대형 프랜차이즈 요금은 시간당 55,000원입니다.', '경쟁 업체 단가는 시간당 45,000원입니다.'];
  const profile = extractProfile('품목: 탁상등 수리\n## 가격 정책\n' + others.join('\n'));
  assert.equal(values(profile, 'pricing'), '');
  const {defaults, quoteInput} = rooms.createEstimateDraft(profile);
  assert.equal(defaults.pricing, '');
  assert.equal(quoteInput.hourlyRate, undefined);
  // A profile saved before this rule cannot recommend the same sentences either.
  for (const sentence of others) {
    for (const fact of [known(sentence), makeFact(sentence, '탁상등 수리를 합니다. ' + sentence)]) {
      const saved = exampleProfile({products:'탁상등 수리'});
      saved.fields.pricing = [fact];
      assert.equal(validateProfile(saved), true);
      assert.equal(rooms.createEstimateDraft(saved).defaults.pricing, '', sentence);
    }
  }
  const own = exampleProfile({products:'탁상등 수리'});
  own.fields.pricing = [makeFact('수리 가격은 시간당 30,000원입니다.', '탁상등 수리를 합니다. 수리 가격은 시간당 30,000원입니다.')];
  assert.equal(rooms.createEstimateDraft(own).defaults.pricing, '수리 가격은 시간당 30,000원입니다.');
  assert.equal(values(extractProfile('# 공방 사업계획서\n고객은 대형 마트와 동네 식당입니다.'), 'targetCustomers'), '대형 마트와 동네 식당');
});

// P2-4: a slash before one word is a separator, not a root directory.
test('a Korean slash separator is business text while real local paths stay hidden', () => {
  for (const [field, label, value] of [
    ['pricing', '단가', '30,000원 /1회 (부가세 별도)'],
    ['products', '품목', '반찬 배송 /정기 구독 (월 4회), 단품 판매'],
  ]) {
    const source = label + ': ' + value;
    assert.equal(normalizeText(source), source);
    const profile = extractProfile(source);
    assert.equal(values(profile, field), value);
    assertEvidence(profile, source);
  }
  const priced = extractProfile('품목: 탁상등 수리\n단가: 30,000원 /1회 (부가세 별도)');
  assert.equal(rooms.createEstimateDraft(priced).defaults.pricing, '30,000원 /1회 (부가세 별도)');
  for (const local of ['/Users/demo/plan.pdf', '/home/demo/source.md', '/var/log/shop.log', '/etc/hosts', '/tmp/quote.pdf',
    '/opt/shop/config.json', '/tmp', '/srv/a/b', '/my notes/plan', '/private notes/plan.pdf', '/secret.pdf',
    'C:\\Users\\demo\\quote.docx', '\\\\office-server\\share\\draft.pdf']) {
    assert.equal(normalizeText('자료 ' + local + ' 참고'), '자료 [가림]', local);
  }
});

// P2-5: only an object envelope fails closed.
test('a plan opening with a brace placeholder is text, while a broken JSON envelope yields nothing', () => {
  for (const source of ['{공방명} 사업계획서\n품목: 탁상등 수리', '{{공방명}} 사업계획서\n품목: 탁상등 수리']) {
    const profile = extractProfile(source);
    assert.equal(values(profile, 'products'), '탁상등 수리');
    assert.match(values(profile, 'title'), /공방명\}+ 사업계획서$/u);
    assertEvidence(profile, source);
  }
  for (const broken of ['{"read":{"text":"품목: 탁상등 수리"', '{ read: { text: "품목: 탁상등 수리" }', '{\n  "scores": [']) {
    const profile = extractProfile(broken);
    assert.equal(validateProfile(profile), true);
    assert.ok(Object.values(profile.fields).flat().every(fact => fact.status !== 'known'), broken);
  }
});

// P2-6: a row with the wrong number of cells is skipped by itself.
test('one malformed row keeps the table header for the rows that follow', () => {
  const source = '| 품목 | 단가 |\n|---|---|\n| 탁상등 점검 | 시간당 30,000원 | 덤 |\n| 선반 수리 | 시간당 40,000원 |\n| 의자 수리 | 시간당 50,000원 |';
  const profile = extractProfile(source);
  assert.deepEqual(profile.fields.products.map(fact => fact.value), ['선반 수리', '의자 수리']);
  assert.deepEqual(profile.fields.pricing.map(fact => [fact.appliesTo.value, fact.value]),
    [['선반 수리', '시간당 40,000원'], ['의자 수리', '시간당 50,000원']]);
  assert.doesNotMatch(JSON.stringify(profile), /탁상등|30,000|덤/u);
  const labeled = extractProfile('| 품목 | 단가 | 납기 |\n|---|---|---|\n| 선반 수리 | 시간당 40,000원 | 3일 |\n| 조건 | 부가세 별도 |\n| 의자 수리 | 시간당 50,000원 | 5일 |');
  assert.equal(values(labeled, 'terms'), '부가세 별도');
  assert.equal(values(labeled, 'delivery'), '3일\n5일');
});

// P2-7: a numbered chapter after the rival chapter is ours again.
test('a numbered rival chapter ends at the next numbered chapter written without #', () => {
  for (const next of ['4. 가격 정책', '### 4. 가격 정책', '제4장 가격 정책']) {
    const profile = extractProfile('## 3. 경쟁사 분석\n경쟁사: 노을 https://noeul.example.com\n단가: 월 30,000원\n' + next + '\n단가: 월 39,000원');
    assert.equal(values(profile, 'pricing'), '월 39,000원', next);
    assert.equal(profile.competitors.length, 1);
  }
  // A lower number or a sub-number is a list inside the rival chapter.
  for (const item of ['1. 가격', '3.1 가격']) {
    const nested = extractProfile('## 3. 경쟁사 분석\n### 노을\n' + item + '\n월 30,000원\n4. 가격 정책\n단가: 월 39,000원');
    assert.equal(values(nested, 'pricing'), '월 39,000원', item);
  }
});
