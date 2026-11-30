'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildCards } = require('../tools/PULSE영업사례.cjs');
const { renderCaseBook } = require('../tools/lib/pulse-case-sheet.cjs');

const workTitle = '숲의 편지';
const award = {
  claim: '가상 단편 애니메이션 공모 당선',
  basis: '2026-11-06 최종 선정(사무국 메일)',
  sourceUrl: 'https://synk.im/pulse/#work-1',
  ledgerHeading: '가상 단편 애니메이션 「숲의 편지」',
  contest: '가상 공고 제2026-0001호',
};

function showcaseWork(key = 'forest', title = workTitle) {
  return {
    key,
    appId: key + '-film',
    title: '「' + title + '」',
    final: key + '/film.mp4',
    alt: '커다란 나무와 돌담이 있는 장면.',
    sales: {
      industries: ['문화'],
      moods: ['잔잔한'],
      sentences: ['한 소녀가 숲에서 편지를 받는 단편을 만들었습니다.', '나뭇잎이 바람에 흔들리는 장면을 종이 인형으로 표현했습니다.'],
    },
  };
}

function finishedFilm(key = 'forest', title = workTitle) {
  return {
    id: key + '-film',
    kind: 'animation',
    title,
    finished: '2026년 11월',
    poster: './assets/films/' + key + '-poster-v1.webp',
    full: { src: './assets/films/' + key + '-v1.mp4', duration: '1분' },
  };
}

function evidence(heading = award.ledgerHeading, citedTitle = workTitle) {
  return [
    '### ' + heading,
    '| 항목 | 내용 |',
    '|---|---|',
    '| 공모 | 가상 단편 애니메이션 공모 (' + award.contest + ') |',
    '| 결과 | ' + award.basis + '. |',
    '| 공개 이력에 쓰는 말 | 「' + award.claim + ' 「' + citedTitle + '」」 |',
    '| 내부 확인 | 담당자용 비공개 메모. |',
  ].join('\n');
}

function fixture() {
  const work = showcaseWork();
  work.sales.award = { ...award };
  return {
    catalog: { works: [work], down: [] },
    films: [finishedFilm()],
    ledger: evidence(),
    applications: [{ name: award.contest + ' 가상 단편 애니메이션 공모', stage: '선정' }],
    loadMedia: async (film) => ({
      workUrl: new URL(film.full.src, 'https://example.org/pulse/').href,
      posterUrl: new URL(film.poster, 'https://example.org/pulse/').href,
    }),
  };
}

test('현재 진열 중인 완성작에 작업 설명 두 문장과 확인된 당선 근거를 담는다', async () => {
  const inputs = fixture();
  const { cards, issues } = await buildCards(inputs);
  assert.deepEqual(issues, []);
  assert.deepEqual(cards.map((card) => card.key), ['forest']);
  assert.equal(cards[0].award.claim, award.claim);
  assert.equal(cards[0].award.basis, award.basis);
  assert.equal(cards[0].award.sourceUrl, award.sourceUrl);
  for (const sentence of inputs.catalog.works[0].sales.sentences) {
    assert.ok(JSON.stringify(cards[0]).includes(sentence));
  }
  assert.doesNotMatch(JSON.stringify(cards), /담당자용 비공개 메모/);
});

test('내린 작품과 앱에만 남아 있는 작품은 검색 카드가 되지 않는다', async () => {
  const inputs = fixture();
  inputs.catalog.down = [inputs.catalog.works.pop()];
  assert.deepEqual((await buildCards(inputs)).cards, []);
  inputs.catalog.works = [showcaseWork('lake', '호수의 빛')];
  assert.deepEqual((await buildCards(inputs)).cards, [], '완성작 목록에 없는 작품');
});

test('진열과 내림에 같은 작품이 함께 있으면 내림 판정을 따른다', async () => {
  const inputs = fixture();
  inputs.catalog.down = [structuredClone(inputs.catalog.works[0])];
  assert.deepEqual((await buildCards(inputs)).cards, []);
});

test('매체를 확인할 수 없는 편은 빼고 다른 완성작은 그대로 카드로 만든다', async () => {
  const inputs = fixture();
  const originalLoadMedia = inputs.loadMedia;
  inputs.catalog.works.unshift(showcaseWork('lake', '호수의 빛'));
  inputs.films.unshift(finishedFilm('lake', '호수의 빛'));
  inputs.loadMedia = async (film) => {
    if (film.id === 'lake-film') throw new Error('모의 대표 컷 누락');
    return originalLoadMedia(film);
  };
  const { cards, issues } = await buildCards(inputs);
  assert.deepEqual(cards.map((card) => card.key), ['forest']);
  assert.ok(issues.length > 0);
});

test('영업 설명을 적지 않은 작품은 기존 작품 소개에서 수상 문구를 가져오지 않는다', async () => {
  const inputs = fixture();
  delete inputs.catalog.works[0].sales;
  inputs.catalog.works[0].text = '공모 대상을 받았습니다. 관객상을 받았습니다.';
  const { cards, issues } = await buildCards(inputs);
  assert.deepEqual(cards, []);
  assert.ok(issues.length > 0);
});

test('수상 근거가 어긋나면 수상 칸만 빠지고 작품은 계속 쓸 수 있다', async (t) => {
  for (const [name, change] of [
    ['장부 없음', (inputs) => { inputs.ledger = ''; }],
    ['다른 작품의 절', (inputs) => { inputs.ledger = evidence('가상 단편 애니메이션 「호수의 빛」'); }],
    ['공개 문구가 다른 작품을 명시', (inputs) => { inputs.ledger = evidence(award.ledgerHeading, '호수의 빛'); }],
    ['같은 작품의 다른 절에만 나온 결과', (inputs) => {
      inputs.ledger = evidence().replace('| 결과 |', '### 다른 공모\n\n| 결과 |');
    }],
    ['신청 기록 없음', (inputs) => { inputs.applications = []; }],
    ['같은 공모명으로 번호가 다른 신청이 선정됨', (inputs) => {
      inputs.applications[0].name = inputs.applications[0].name.replace('0001호', '0002호');
    }],
    ['신청은 맞지만 수상 장부가 다른 공고를 기록함', (inputs) => {
      inputs.ledger = inputs.ledger.replace('0001호', '0002호');
    }],
    ['신청 기록에 같은 공고가 두 번 있음', (inputs) => {
      inputs.applications.push({ ...inputs.applications[0] });
    }],
    ['선정 발표 대기', (inputs) => { inputs.applications[0].stage = '결과 기다림'; }],
    ['해당 공고는 발표 대기이고 이웃 번호의 공고만 선정됨', (inputs) => {
      inputs.applications.push({ name: inputs.applications[0].name.replace('0001호', '00010호'), stage: '선정' });
      inputs.applications[0].stage = '결과 기다림';
    }],
  ]) {
    await t.test(name, async () => {
      const inputs = fixture();
      change(inputs);
      const { cards } = await buildCards(inputs);
      assert.deepEqual(cards.map((card) => card.key), ['forest']);
      assert.ok(!cards[0].award);
      assert.ok(!JSON.stringify(cards).includes(award.claim));
    });
  }
});

test('수상 근거를 대조하기 전에 작업 설명으로 수상 이력이 새지 않는다', async () => {
  const inputs = fixture();
  inputs.ledger = '';
  inputs.catalog.works[0].sales.sentences[1] = '가상 단편 애니메이션 공모에서 당선되었습니다.';
  const { cards } = await buildCards(inputs);
  assert.doesNotMatch(JSON.stringify(cards), /당선되었습니다/);
});

test('수상 이력은 업종, 분위기, 대표 컷 설명에 넣어도 노출되지 않는다', async (t) => {
  for (const [name, change] of [
    ['업종', (work) => { work.sales.industries.push('공모전 당선'); }],
    ['분위기', (work) => { work.sales.moods.push('공모전 당선'); }],
    ['대표 컷 설명', (work) => { work.alt = '공모전 당선 작품의 첫 장면.'; }],
  ]) {
    await t.test(name, async () => {
      const inputs = fixture();
      delete inputs.catalog.works[0].sales.award;
      change(inputs.catalog.works[0]);
      assert.doesNotMatch(JSON.stringify((await buildCards(inputs)).cards), /공모전 당선/);
    });
  }
});

test('카드와 견적 복사문에 대표의 공개 이력이 들어간다', async () => {
  const sourceUrl = 'https://synk.im/founder/#career';
  const inputs = fixture();
  inputs.catalog.works[0].sales.award.sourceUrl = sourceUrl;
  inputs.loadMedia = async () => ({workUrl: 'https://example.org/forest.mp4', posterUrl: 'data:image/webp;base64,V0VCUA=='});
  const { cards } = await buildCards(inputs);
  assert.equal(cards[0].award.sourceUrl, sourceUrl);
  const html = renderCaseBook(cards);
  assert.ok(html.includes('href="' + sourceUrl + '"'));
  assert.ok(html.includes(sourceUrl + '</textarea>'));
});

test('심사용 비공개 주소는 카드에 실리지 않는다', async () => {
  const inputs = fixture();
  inputs.catalog.works[0].sales.award.sourceUrl = 'https://example.org/review-only/proof';
  const { cards } = await buildCards(inputs);
  assert.deepEqual(cards.map((card) => card.key), ['forest']);
  assert.doesNotMatch(JSON.stringify(cards), /review-only/);
});

test('손님 의뢰서와 직원 요약의 선택어로 같은 작품을 찾는다', async () => {
  const inputs = fixture();
  inputs.requestData = await import('../docs/마케팅/온라인마케팅지도/engagement/company/public/pulse-app/request-data.mjs');
  const { KINDS, GROUPS, WIN, FEEL_LABELS } = inputs.requestData;
  const sales = inputs.catalog.works[0].sales;
  sales.requestKind = 'brand';
  sales.requestWin = 'story';
  const impact = showcaseWork('lake', '호수의 빛');
  impact.sales.requestWin = 'impact';
  inputs.catalog.works.push(impact);
  inputs.films.push(finishedFilm('lake', '호수의 빛'));
  const { cards, issues } = await buildCards(inputs);
  assert.deepEqual(issues, []);
  const [storyCard, impactCard] = cards;
  for (const expected of [
    KINDS.find(item => item.id === 'brand').label,
    GROUPS.find(item => item.kinds.includes('brand')).label,
    WIN.find(item => item.id === 'story').label, FEEL_LABELS.story,
  ]) assert.ok(storyCard.aliases.includes(expected), expected);
  assert.ok(impactCard.aliases.includes(FEEL_LABELS.impact));
  assert.ok(!impactCard.aliases.includes(FEEL_LABELS.story));
  assert.ok(cards.every(card => !card.aliases.includes(FEEL_LABELS.laugh)));
});

test('의뢰서 선택 항목을 읽을 수 없으면 작품과 증빙을 보존하고 경고한다', async () => {
  const inputs = fixture();
  inputs.catalog.works[0].sales.requestWin = 'missing';
  const { cards, issues } = await buildCards(inputs);
  assert.deepEqual(cards[0].aliases, []);
  assert.equal(cards[0].award.claim, award.claim);
  assert.ok(issues.length);
});

test('견적에 복사할 내용은 작품 소개와 공개 링크, 대조가 끝난 수상 표기만 담는다', async () => {
  const inputs = fixture();
  const workUrl = 'https://example.org/forest.mp4';
  inputs.loadMedia = async () => ({workUrl, posterUrl: 'data:image/webp;base64,V0VCUA=='});
  const base = [inputs.catalog.works[0].title, inputs.catalog.works[0].sales.sentences.join(' '), workUrl];
  for (const hasEvidence of [true, false]) {
    if (!hasEvidence) inputs.ledger = '';
    const { cards } = await buildCards(inputs);
    const html = renderCaseBook(cards);
    const quoted = html.match(/<textarea\b[^>]*class="copy-text"[^>]*>([\s\S]*?)<\/textarea>/);
    assert.ok(quoted, '권한이 없어도 같은 텍스트를 직접 선택할 수 있다');
    const expected = hasEvidence ? [...base, award.claim, award.sourceUrl] : base;
    assert.deepEqual(quoted[1].split('\n'), expected);
  }
});
