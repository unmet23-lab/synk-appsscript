// PULSE 모델 고르기(캐스팅북)의 판단 함수 시험: 분류·거르기·브리프 추천·문의 글
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const dir = path.join(__dirname, '..', 'docs', '마케팅', 'PULSE_AI모델_캐스팅_20260930');
const L = require(path.join(dir, 'site-src', 'casting-logic.js'));
const catalog = require(path.join(dir, 'catalog.json'));
const { models: roster } = require(path.join(dir, 'roster-v2.json'));

const TAX = { industries: catalog.industries, moods: catalog.moods };
// 화면이 받는 모양과 같게: 명단 + 분류 + (있으면) 업종이 붙은 사진
const models = roster.map((m) => {
  const extra = catalog.models[m.code] || {};
  const tagged = Object.entries(extra.shotTags || {}).map(([k, tags]) => ({ ref: `shot:${k}`, label: k, tags }));
  for (const s of (extra.scenes || {}).items || []) tagged.unshift({ ref: `scene:${s.id}`, label: s.place, tags: s.tags });
  // 그룹 멤버(11-02)는 빌드처럼 group(그룹 id) · position · memberColor를 붙인다
  const team = (catalog.groups || []).find((g) => g.members.some((x) => x.code === m.code));
  const member = team && team.members.find((x) => x.code === m.code);
  const pub = { ...m, hair: m.hair.map((h) => ({ label: h.label })), tagged, // 11-03부터 견본 목소리(voices)는 화면 자료에 없다
    ...(team ? { group: team.id, position: member.position, memberColor: { label: member.color, hex: member.hex } } : {}) };
  return Object.assign(pub, L.tagModel(pub, TAX));
});
const byCode = (c) => models.find((m) => m.code === c);

test('명단의 업종 문구와 인상이 분류 id로 바뀐다', () => {
  // 12-09 옛 스톡모델 12명을 지운 뒤 현역 17명 기준: 미아 「음료·디저트 · 여행·항공 · 스킨케어 · 캐주얼 패션 · 음악·엔터」
  assert.deepEqual(byCode('F10').industries, ['food', 'beauty', 'fashion', 'travel', 'ent']);
  assert.deepEqual(byCode('F10').moods, ['fresh', 'friendly']);
  assert.ok(byCode('M14').industries.includes('finance'), '도하의 「금융·IT」는 금융·기업에도 든다');
  assert.ok(byCode('M11').industries.includes('auto'), '태혁의 「프리미엄 자동차」는 자동차');
  for (const m of models) assert.ok(m.industries.length && m.moods.length, `${m.code}는 업종·분위기가 하나 이상`);
});

test('제품 설명의 낱말은 긴 낱말부터 찾고 영문은 낱말 경계에서만 찾는다', () => {
  const entries = catalog.industries.flatMap((i) => i.words.map((word) => ({ word, id: i.id })));
  const ids = (t) => [...new Set(L.findWords(t, entries).map((e) => e.id))].sort();
  assert.deepEqual(ids('딸기 아이스크림'), ['food'], '아이스크림 안의 크림은 뷰티로 잡지 않는다');
  assert.deepEqual(ids('수분 크림'), ['beauty']);
  assert.deepEqual(ids('OUTFIT 브랜드'), [], 'OUTFIT의 IT는 테크가 아니다');
  assert.deepEqual(ids('신규 IT 솔루션'), ['finance', 'tech']);
  assert.deepEqual(ids('기술 블로그'), [], '기술의 술을 주류로 잡지 않는다');
});

test('거르기는 고른 조건만 보고, 업종·키 구간도 거른다', () => {
  assert.equal(L.filterModels(models, { gender: '전체', age: '전체', concept: '전체', height: '전체', industry: '' }).length, models.length);
  // 윤슬 「음료·카페」 · 미아 「음료·디저트」 · 소이 「음료·디저트」 · 루이 「음료·간식」 · 보니 「음료·디저트」는 식음료, 세린 · 카린 · 레아는 아니다
  assert.deepEqual(L.filterModels(models, { gender: '여', industry: 'food' }).map((m) => m.code), ['F08', 'F10', 'F11', 'F14', 'F15'], '성별과 업종을 함께 거른다');
  // 소이 「댄스·운동」, 재윤 「운동화·스트리트 패션」 · 「스포츠」, 루이 「운동화·스포츠」가 스포츠
  assert.deepEqual(L.filterModels(models, { industry: 'sports' }).map((m) => m.code), ['F11', 'M09', 'F14'], '재윤이 스포츠의 남자 자리');
  assert.deepEqual(L.filterModels(models, { industry: 'travel' }).map((m) => m.code), ['F08', 'F10', 'M07', 'F13', 'M12'], '「여행」 · 「항공」 · 「라이프스타일」 문구');
  assert.deepEqual(L.filterModels(models, { height: '180cm대' }).map((m) => m.code).sort(), ['M03', 'M07', 'M08', 'M11', 'M12'], '유호 180 · 노아 183 · 시우 181 · 태혁 185 · 카일 183');
  assert.deepEqual(L.filterModels(models, { group: 'RIVET' }).map((m) => m.code), ['F08', 'F12', 'F13', 'F14'], '그룹 거르기(12-15 RIVET — 윤슬 편입, 보니 퇴역. 차례는 명단 순서)');
  assert.deepEqual(L.filterModels(models, { group: 'RIVET', height: '170cm대' }).map((m) => m.code), ['F12'], 'RIVET 카린 172cm');
  assert.deepEqual(L.filterModels(models, { group: 'NOCTIN' }).map((m) => m.code), ['M11', 'M12', 'M13', 'M14'], '그룹 거르기(12-08 NOCTIN)');
  assert.deepEqual(L.filterModels(models, { group: 'NOCTIN', height: '170cm대' }).map((m) => m.code), ['M13', 'M14'], 'NOCTIN 제이든 179 · 도하 178');
  assert.deepEqual(L.filterModels(models, { group: 'OPALIN' }), [], '해체된 팀 OPALIN은 그룹 거르기에서 비어 있다');
  assert.deepEqual(L.filterModels(models, { group: 'SWELL' }), [], '해체된 팀 SWELL은 그룹 거르기에서 비어 있다');
  assert.equal(L.filterModels(models, { group: '전체' }).length, models.length);
  assert.equal(L.heightBand(165), '160cm대');
  assert.equal(L.heightBand(null), '');
});

test('브리프 추천: 업종·분위기가 겹치는 모델이 위로, 이유와 근거 사진이 붙는다', () => {
  const recs = L.recommend(models, { industry: 'food', product: '딸기 라떼 신메뉴', moods: ['fresh'] }, TAX, 3);
  assert.equal(recs[0].model.code, 'F08', '같은 점수(윤슬 · 미아 · 노아)면 명단 순서');
  assert.ok(recs[0].strong);
  assert.ok(recs[0].reasons.some((r) => r.kind === 'industry' && r.text.includes('음료·카페')));
  // 현역 모델은 장면 사진(scene)이 아직 없어 식음료가 붙은 광고 장면 컷(shot:context)이 근거로 나온다
  assert.ok(recs[0].evidence && recs[0].evidence.ref === 'shot:context' && recs[0].evidence.tags.includes('food'), '그 업종이 붙은 사진이 근거');
  assert.deepEqual(recs.map((r) => r.model.code).slice(0, 2).sort(), ['F08', 'F10']);
});

test('브리프 추천: 제품 설명의 세부 분야와 성별 낱말', () => {
  const T = { ...TAX, genderWords: catalog.genderWords };
  const top = (product) => L.recommend(models, { product }, T, 3).map((r) => r.model.code);
  const recAll = (product) => L.recommend(models, { product }, T, models.length);
  assert.equal(top('딸기 아이스크림')[0], 'F10', '디저트 문구와 식음료 사진이 있는 미아가 맨 위');
  assert.ok(recAll('딸기 아이스크림').filter((r) => r.model.code === 'F08').every((r) => r.reasons.every((x) => x.kind !== 'industry')), '음료·카페 윤슬은 디저트 설명에서 업종 이유가 붙지 않는다(상큼한 인상으로만)');
  // 현역에는 주류 문구 모델이 없다 — 위스키 설명은 분위기(프리미엄)로만 고르고, 음료 모델에게 업종 이유를 붙이지 않는다
  assert.ok(recAll('프리미엄 위스키').every((r) => r.reasons.every((x) => x.kind !== 'industry')), '주류 문구가 없으면 위스키를 업종으로 잡지 않는다');
  assert.equal(top('가계부')[0], 'M14', '금융 낱말(가계부)이 맞는 도하가 맨 위');
  assert.ok(recAll('가계부 앱').some((r) => r.model.code === 'M14'), '앱 문구가 없어도 금융으로 오른다');
  // 시우 · 카일은 향수 근거 사진(fragrance)이 있어 3.5점, 사진 없는 태혁 · 도하(3점)보다 위
  assert.deepEqual(top('남성 향수'), ['M08', 'M12', 'M11'], '설명에 남성이 있으면 남자 모델만');
  assert.ok(!recAll('남성 향수').some((r) => r.model.code === 'M07'), '그루밍 문구 노아는 향수 세부 분야에 오르지 않는다');
  assert.ok(top('여성 니트').every((c) => c.startsWith('F')));
  const it = L.recommend(models, { product: 'IT 솔루션 소개 영상' }, T, 1)[0];
  assert.equal(it.model.code, 'M14');
  assert.equal(new Set(it.reasons.map((r) => r.text)).size, it.reasons.length, '같은 이유를 두 번 쓰지 않는다');
});

test('브리프 추천: 확장 업종(건강식품·생활/주방·육아·가전/인테리어·스포츠/다이어트)과 세부 분야', () => {
  const T = { ...TAX, genderWords: catalog.genderWords };
  const top = (product, list = models) => L.recommend(list, { product }, T, 3).map((r) => r.model.code);
  assert.equal(top('단백질 쉐이크')[0], 'F11', '다이어트 낱말은 스포츠 문구의 소이 · 재윤 · 루이(명단 순서)');
  assert.deepEqual(top('여성 레깅스'), ['F11', 'F14'], '운동복 낱말은 스포츠로, 성별 낱말 안에서');
  assert.deepEqual(top('남성 면도기'), ['M07'], '그루밍 세부 분야는 「남성 그루밍」 문구의 노아만');
  assert.deepEqual(top('공기청정기'), ['M10', 'M14'], '가전 세부 분야는 「가전·테크」 문구의 유찬 · 도하');
  assert.deepEqual(top('소파'), [], '가전 문구만 있는 모델은 인테리어(소파)에 오르지 않는다 — 가전·인테리어를 세부 분야로 가른다(Fable 10-21 P2)');
  assert.deepEqual(L.recommend(models, { product: '캠핑 의자' }, T, models.length).map((r) => r.model.code), ['F08', 'F10', 'M07', 'M12'], '여행 문구 모델만, 「라이프스타일」만 있는 레아는 캠핑에 오르지 않는다');
  assert.deepEqual(top('선크림'), ['F09', 'M08', 'M12'], '선크림은 스킨케어 문구 모델(근거 사진이 있는 순)');
  for (const w of ['아웃도어', '글램핑', '트레킹', '미니밴']) assert.ok(L.readBrief({ product: w }, T).inds.size, `${w}는 혼자 적어도 업종이 잡힌다`);
  // 현역 17명에 건강식품 · 육아 · 생활/주방 · 인테리어 · 안티에이징 문구 모델이 없어, 그 업종의 판단은 시험용 모델로 본다
  const extra = [
    { code: 'X3', name: '셋', gender: '여', ageBand: '30대', concept: '리얼', impression: [], fits: ['건강기능식품', '주방 가전'], hair: [], sizes: {} },
    { code: 'X4', name: '넷', gender: '남', ageBand: '30대', concept: '리얼', impression: [], fits: ['캠핑·아웃도어', '패밀리 자동차', '육아', '인테리어'], hair: [], sizes: {} },
    { code: 'X6', name: '여섯', gender: '여', ageBand: '40대', concept: '우아', impression: [], fits: ['스킨케어·안티에이징', '간편식'], hair: [], sizes: {} },
  ];
  for (const m of extra) Object.assign(m, L.tagModel(m, T));
  const ext = [...models, ...extra];
  assert.deepEqual(top('유산균 영양제', ext), ['X3'], '건강식품');
  assert.deepEqual(top('편의점 도시락', ext), ['X6'], '건강기능식품 문구가 식음료(간편식)로 새지 않는다');
  assert.deepEqual(top('건강 기능 식품', ext), ['X3'], '「식품」만 보고 식음료로 새지 않는다');
  assert.deepEqual(top('아기 기저귀', ext), ['X4'], '육아');
  assert.equal(top('캠핑 의자', ext)[0], 'X4', '캠핑·아웃도어 문구에 낱말이 그대로 있는 모델이 맨 위');
  assert.deepEqual(top('패밀리 SUV', ext), ['X4'], '패밀리 세부 분야는 패밀리 자동차 문구가 있는 모델만');
  assert.equal(top('주름 개선 크림', ext)[0], 'X6', '주름 · 크림 둘 다 맞는 안티에이징 문구가 크림만 맞는 모델보다 위');
  assert.deepEqual(top('세제', ext), [], '세제는 생활 분야 — 주방 가전 문구는 오르지 않는다');
  assert.deepEqual(top('소파', ext), ['X4'], '인테리어');
  // 한 낱말이 세부 분야 여럿에 들어 있어도(커피 → 음료·카페) 같은 근거를 두 번 세지 않는다(10-21 아르곤 P1)
  const both = { code: 'X1', name: '둘', gender: '여', ageBand: '20대', concept: '상큼', impression: [], fits: ['음료·카페'], hair: [], sizes: {} };
  const one = { ...both, code: 'X2', name: '하나', fits: ['음료'] };
  for (const m of [both, one]) Object.assign(m, L.tagModel(m, T));
  const sc = L.recommend([both, one], { product: '커피' }, T, 2).map((r) => r.score);
  assert.equal(sc[0], sc[1], '음료·카페 둘 다 맞아도 커피 한 낱말은 한 번');
  // 시우 업종 문구의 「카페·디저트」: 커피·카페 설명에서 시우도 나오고, 음료 문구가 있는 윤슬 · 노아보다 앞서지는 않는다
  const all = (product) => L.recommend(models, { product }, T, models.length).map((r) => r.model.code);
  for (const w of ['카페 커피', '캔커피', '콜드브루', '동네 카페 홍보']) assert.ok(all(w).includes('M08'), `${w}에 시우`);
  assert.deepEqual(all('카페 커피').slice(0, 2), ['F08', 'M07']);
  assert.ok(!all('맥주').includes('M08') && !all('생수').includes('M08'), '카페 문구가 주류·음료 전체로 새지 않는다');
  // 한 줄 캐릭터·맡는 역할·피할 것은 모든 모델에(10-22 유호님), 한 줄은 서로 겹치지 않는다
  for (const m of models) assert.ok(m.tagline && (m.roles || []).length && (m.avoid || []).length, `${m.code} 한 줄 캐릭터·역할·피할 것`);
  assert.equal(new Set(models.map((m) => m.tagline)).size, models.length, '한 줄 캐릭터가 겹치지 않는다');
  // 유호 인상 「힙한 · 4차원」(10-23 유호님): 분위기는 개성·힙만 — 지적·친근 설명에서는 빠지고 「4차원」 설명에서는 앞선다(같은 점수면 명단 맨 앞)
  assert.deepEqual(byCode('M03').moods, ['unique']);
  assert.ok(!all('지적인 금융 앱 광고').includes('M03') && !all('친근하고 편안한 일상 브이로그').includes('M03'));
  assert.equal(all('4차원 캐릭터 광고')[0], 'M03');
  assert.equal(all('사차원 캐릭터 광고')[0], 'M03', '한글로 적은 「사차원」도 알아듣는다');
});

test('브리프 추천: 재윤 · 루이가 음료·운동·간식을, 남자 모델이 게임·스킨케어를 받는다', () => {
  const T = { ...TAX, genderWords: catalog.genderWords };
  const top = (product) => L.recommend(models, { product }, T, 3).map((r) => r.model.code);
  const all = (product) => L.recommend(models, { product }, T, models.length).map((r) => r.model.code);
  assert.deepEqual(byCode('M09').industries, ['food', 'fashion', 'tech', 'sports']);
  assert.deepEqual(byCode('M09').moods, ['fresh', 'unique']);
  assert.equal(top('남성 스포츠 음료')[0], 'M09', '음료와 운동이 둘 다 맞는 재윤이 남자 맨 위');
  assert.deepEqual(top('스포츠 음료'), ['F11', 'M09', 'F14'], '음료 · 운동 둘 다 맞는 소이 · 재윤 · 루이');
  assert.deepEqual(top('남성 운동복'), ['M09'], '운동화·스트리트 패션 · 스포츠 문구의 재윤');
  assert.ok(top('남성 사이다').includes('M09'), '사이다·드링크도 음료로 읽는다');
  assert.ok(top('남성 에너지 드링크').includes('M09'));
  assert.ok(top('남성 게임').includes('M10') && top('남성 로션').includes('M08'));
  assert.deepEqual(L.recommend(models, { industry: 'food', gender: '남', moods: ['fresh'] }, T, 2).map((r) => r.model.code), ['M07', 'M09'], '남자 상큼 음료 광고는 노아 · 재윤');
  // 업종 문구 「음료·간식」인 루이가 간식 설명에서 빠지지 않는다(10-24 Fable P2 — 간식·과자가 「디저트」 세부 분야에만 있었다)
  assert.equal(top('간식')[0], 'F14', '문구에 「간식」이 그대로 있는 루이가 맨 위');
  for (const w of ['편의점 간식', '과자', '스낵', '에너지바']) assert.ok(top(w).includes('F14'), `${w}에 루이`);
  assert.ok(top('과자').includes('F10') && top('딸기 아이스크림')[0] === 'F10', '디저트 미아는 그대로');
  assert.ok(!all('딸기 아이스크림').includes('F14'), '아이스크림은 디저트 — 간식 문구로 새지 않는다');
});

test('업종 낱말 표: 세부 분야 낱말은 혼자 적어도 잡히고, 띄어 쓴 낱말은 붙여 쓴 꼴과 같게 읽는다(10-24 Fable P3)', () => {
  const T = { ...TAX, genderWords: catalog.genderWords };
  const all = (product) => L.recommend(models, { product }, T, models.length).map((r) => r.model.code);
  // 세부 분야에만 있고 업종 낱말에 없으면 혼자 적었을 때 아무도 안 나온다(초콜릿·쿠키가 그랬다). 다른 낱말과 함께 쓰는 꾸밈말만 남긴다
  const onlySub = new Set();
  for (const i of catalog.industries) for (const ws of Object.values(i.sub || {})) for (const w of ws) if (!i.words.includes(w)) onlySub.add(w);
  assert.deepEqual([...onlySub].sort(), ['가족', '등산', '패밀리'], '패밀리 SUV·가족 자동차·등산 여행처럼 꾸밈말로만 쓴다');
  // 업종 문구에 「디저트」·「간식」이 있는 미아 · 노아 · 루이 · 소이 · 시우 · 유찬 · 보니(food 근거 사진이 있으면 +0.5점)
  assert.deepEqual(all('초콜릿'), ['F10', 'M07', 'F14', 'F11', 'M08', 'M10', 'F15'], '디저트 미아 · 간식 루이');
  assert.deepEqual(all('쿠키'), ['F10', 'M07', 'F14', 'F11', 'M08', 'M10', 'F15']);
  // 띄어 쓴 꼴(세 글자 넘는 낱말): 붙여 쓴 꼴과 같은 추천
  for (const [spaced, joined] of [['에너지 바', '에너지바'], ['아이스 크림', '아이스크림'], ['건강 기능 식품', '건강기능식품'], ['공기 청정기', '공기청정기'], ['커피 머신', '커피머신'], ['콜드 브루', '콜드브루'], ['스킨 케어', '스킨케어'], ['닭 가슴살', '닭가슴살'], ['전기 차', '전기차']]) {
    assert.deepEqual(all(spaced), all(joined), `${spaced} = ${joined}`);
  }
  assert.deepEqual(all('에너지 바'), ['F14']);
  // 디저트 문구 모델만 서고, 뷰티 전용 모델(세린 · 카린 등)은 나오지 않는다
  assert.deepEqual(all('아이스 크림'), ['F10', 'M07', 'F11', 'M08', 'M10', 'F15'], '「크림」만 보고 뷰티 모델로 새지 않는다');
  assert.deepEqual(all('건강 기능 식품'), [], '「식품」만 보고 식음료 모델로 새지 않는다(현역에 건강식품 모델이 없다)');
  assert.deepEqual([...L.readBrief({ product: '건강 기능 식품' }, T).inds.keys()], ['health'], '건강식품으로만 읽는다');
  assert.deepEqual(all('에너지 바를 먹는 장면'), ['F14'], '조사가 붙어도 낱말이 끝난 것으로 본다');
  assert.deepEqual(L.readBrief({ product: '여름 선 크림' }, T).subs.get('beauty'), ['스킨케어', '선케어']);
  // 띄어 쓴 꼴은 앞뒤가 낱말 경계일 때만 받는다 — 다른 낱말로 이어지는 글은 지금처럼 읽는다
  assert.deepEqual(all('패밀리 카페 홍보'), all('카페 홍보'), '패밀리 카페는 카페 — 패밀리카(자동차)가 아니다');
  assert.deepEqual(all('친구 사이 다정한 분위기'), all('친구 다정한 분위기'), '「사이 다정한」은 사이다가 아니다');
  for (const p of ['가계 부담 줄이는 마트', '건강 보조금 안내', '에너지 바우처 안내']) assert.deepEqual(all(p), [], `${p}는 가계부·건강보조·에너지바가 아니다`);
  assert.equal(L.readBrief({ product: '피부 우선 케어' }, T).subs.get('beauty'), undefined, '「우선 케어」의 「선 케어」를 선케어로 읽지 않는다');
  assert.deepEqual([...L.readBrief({ product: '에너지 바' }, T).inds.get('food').words], ['에너지바'], '알아들은 낱말은 표의 꼴로 보인다');
});

// 화면은 1440·390 캡처로 확인하고(10-24 검수), 여기서는 그 고침이 되돌아가지 않게만 본다.
// 12-08 리디자인: 모델 북 스펙(.spec dd) · 컴프 카드(.cc-spec dd) 칸, 모델 북 「키 비교」 탭의 전체 16명 띠가 지금 모델을 가운데로 민다.
test('화면 원고: 수치 칸은 길면 줄을 바꾸고, 프로필 키 띠는 지금 모델을 가운데로 민다(10-24 Fable P2)', () => {
  const fs = require('node:fs');
  const css = fs.readFileSync(path.join(dir, 'site-src', 'style.css'), 'utf8'), app = fs.readFileSync(path.join(dir, 'site-src', 'app.js'), 'utf8');
  for (const sel of ['.spec dd', '.cc-spec dd']) {
    const rule = (css.match(new RegExp('^' + sel.replace(/\./g, '\\.') + '\\{([^}]*)\\}', 'm')) || [])[1];
    assert.ok(rule, `${sel} 규칙`);
    assert.doesNotMatch(rule, /nowrap|ellipsis/, `${sel}: 칸보다 긴 값(「햇볕에 그을린 피부」)을 자르지 않는다`);
  }
  const fit = app.slice(app.indexOf('function fitLineup('), app.indexOf('function watchLineups('));
  assert.match(fit, /\$\('\.lu-fig\.on', lu\)[\s\S]*scrollLeft = on\.offsetLeft \+ on\.offsetWidth \/ 2 - sc\.clientWidth \/ 2/, '맞출 때마다 지금 모델을 띠 가운데로');
  assert.match(app, /lineupHTML\(list, \{ current: m\.code, maxH: 350, minK: vw\.lu === 'all' \? 1 : 0 \}\)/, '모델 북 키 비교 띠만 지금 모델(current)이 있다');
  assert.match(app, /lineupHTML\(list, \{ maxH: 440, minK: f === 'all' \? 1 : 0 \}\)/, '전체 키 비교 화면은 지금 모델 없이 그대로');
});

test('브리프 추천: 성별 조건과 빈 브리프', () => {
  const men = L.recommend(models, { industry: 'fragrance', gender: '남' }, TAX, 3);
  assert.ok(men.length && men.every((r) => r.model.gender === '남'));
  assert.equal(men[0].model.code, 'M08', '향수 근거 사진이 있는 시우 · 카일이 같은 점수면 명단 순서');
  assert.deepEqual(L.recommend(models, { industry: '', product: '  ', moods: [] }, TAX), []);
  assert.deepEqual(L.recommend(models, { industry: 'auto', gender: '여' }, TAX).map((r) => r.model.code), ['F13'], '12-08 RIVET 레아(자동차·라이프스타일)');
  assert.deepEqual(L.recommend(models, { industry: 'baby', gender: '여', age: '20대' }, TAX), [], '맞는 모델이 없으면 빈 목록');
});

test('정보가 일부만 있는 새 모델도 거르기·추천·문의 글에서 깨지지 않는다', () => {
  // 가짜 코드는 명단에 없는 F99(11-02 F10 새봄이 실제 모델로 들어왔다)
  const partial = { code: 'F99', name: '예시', gender: '여', ageBand: '10대', concept: '상큼', impression: ['상큼한'], fits: ['음료'], hair: [{ label: '기본' }], sizes: {} };
  Object.assign(partial, L.tagModel(partial, TAX));
  const list = [...models, partial];
  assert.deepEqual(L.filterModels(list, { age: '10대' }).map((m) => m.code), ['F99']);
  const recs = L.recommend(list, { industry: 'food', moods: ['fresh'], age: '10대' }, TAX);
  assert.equal(recs[0].model.code, 'F99');
  assert.equal(recs[0].evidence, null, '사진이 없으면 근거 사진 없이 추천한다');
  const text = L.inquiryText({ picks: [{ code: 'F99', hair: 0, memo: '' }], models: list, brief: null, compare: [], taxonomy: TAX });
  assert.match(text, /F99 예시 \(여 · 10대 · 상큼\)/);
  assert.match(text, /헤어 1번 기본/);
  assert.doesNotMatch(text, /목소리/, '11-03부터 문의 글에 목소리 줄이 없다');
  assert.equal(L.rankAmong(list, partial, (m) => m.height), null, '키가 없으면 순위를 내지 않는다');
});

test('문의 글: 고른 모델·헤어·메모, 손댄 브리프만, 함께 비교한 모델', () => {
  // 전 판에 저장된 목소리 번호(voice)가 남아 있어도 글에는 목소리 줄이 없다(11-03)
  const picks = [{ code: 'F10', hair: 1, voice: 0, memo: '헤어는 조금\n더 밝게' }];
  const brief = { industry: 'food', product: '딸기 라떼', moods: ['fresh'], touched: true };
  const kmong = L.inquiryText({ picks, models, brief, compare: ['F10', 'F08'], taxonomy: TAX, format: 'kmong' });
  assert.match(kmong, /1\. F10 미아 \(여 · 20대 초반 · 아이돌 · 167cm\)/);
  assert.match(kmong, /\n   헤어 2번 하이 포니테일\n/);
  assert.doesNotMatch(kmong, /목소리/);
  assert.match(kmong, /메모: 헤어는 조금 더 밝게/);
  assert.match(kmong, /\[함께 비교한 모델\] F08 윤슬/);
  assert.match(kmong, /업종: 식음료\n제품·서비스: 딸기 라떼\n분위기: 상큼·발랄/);
  const untouched = L.inquiryText({ picks, models, brief: { ...brief, touched: false }, compare: [], taxonomy: TAX });
  assert.doesNotMatch(untouched, /광고 내용/, '예시 브리프는 글에 넣지 않는다');
  const onlyCompare = L.inquiryText({ picks: [], models, brief: null, compare: ['M07', 'M03'], taxonomy: TAX });
  assert.doesNotMatch(onlyCompare, /\n\n\n/, '덩어리 사이 빈 줄은 하나');
  assert.match(onlyCompare, /\[함께 비교한 모델\] M07 노아, M03 유호/);
  const order = L.inquiryText({ picks, models, brief, compare: [], taxonomy: TAX, format: 'order' });
  assert.equal(order.split('\n')[0], '[모델 1] F10 미아 (여 · 20대 초반 · 아이돌 · 167cm)');
  assert.match(order, /\[광고\] 식음료 · 딸기 라떼 · 상큼·발랄/);
  assert.doesNotMatch(order, /목소리/);
});

test('같은 성별 안에서의 위치와 조사', () => {
  const r = L.rankAmong(models, byCode('F10'), (m) => m.height);
  // 명단의 여자 여덟 명(퇴역 포함) F08~F11(164 · 169 · 167 · 161) + F12~F15(172 · 169 · 166 · 161) — 가장 작은 키는 소이 · 보니 161, 가장 큰 키는 카린 172
  assert.deepEqual([r.min, r.max, r.count, r.lowest], [161, 172, 8, false], '여자 여덟 명 가운데 미아는 가장 작지 않다');
  const e = L.rankAmong(models, byCode('F11'), (m) => m.height);
  assert.deepEqual([e.min, e.count, e.lowest], [161, 8, true], '소이 161cm가 가장 작다');
  assert.equal(L.rankAmong(models, byCode('F12'), (m) => m.height).highest, true, '카린 172cm가 가장 크다');
  assert.equal(L.josa('윤슬', '을', '를'), '을');
  assert.equal(L.josa('미아', '을', '를'), '를');
  assert.equal(L.josa('M03', '을', '를'), '을(를)');
});

// 명세서를 아직 만들지 못한 모델 — 까닭을 적어 두고, 명세서가 생기면 지운다(아래 시험이 알려 준다)
const SPEC_PENDING = new Map(); // 11-03: F11 새 얼굴(W4b) 명세서가 생겨 비움
test('명단의 모든 모델에 명세서(몸 비율·색)와 얼굴 기준·연출이 있다', () => {
  const fs = require('node:fs');
  const specDir = path.join(dir, '명세서');
  const specs = fs.readdirSync(specDir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(specDir, f), 'utf8')));
  for (const [code, why] of SPEC_PENDING) {
    assert.ok(roster.some((m) => m.code === code), `${code}는 명단에 없는데 명세서 대기에 적혀 있다`);
    assert.ok(!specs.some((x) => x['코드'] === code), `${code} 명세서가 생겼으니 대기 목록에서 지운다(${why})`);
  }
  for (const m of roster) {
    const s = specs.find((x) => x['코드'] === m.code);
    const extra = catalog.models[m.code];
    if (SPEC_PENDING.has(m.code)) { assert.ok(extra.face && extra.face.length >= 3 && extra.direction && extra.direction.fit.length, `${m.code} 명세서는 대기여도 얼굴 기준·연출은 있다`); continue; }
    assert.ok(s, `${m.code} 명세서`);
    // 11-02 아이돌 두 팀은 명세서의 키 · 이름 · 그룹이 명단 · 그룹 표와 같다(F08~F10은 가칭 「리더」 등에서 고쳤다)
    const team = (catalog.groups || []).find((g) => g.members.some((x) => x.code === m.code));
    if (team) {
      assert.deepEqual([s['키'], s['이름']], [m.code, m.name], `${m.code} 명세서 키 · 이름`);
      assert.ok(s['그룹']['이름'].startsWith(team.name), `${m.code} 명세서 그룹`);
      assert.equal(s['그룹']['포지션'], team.members.find((x) => x.code === m.code).position, `${m.code} 명세서 포지션`);
      assert.equal(s['그룹']['멤버_색'], team.members.find((x) => x.code === m.code).color, `${m.code} 명세서 멤버 색`);
    }
    // 11-03 옛 M07 사이즈가 명세서만 바뀌어 화면(roster)과 두 값이 됐다 — 키 · 사이즈는 두 원본이 같아야 한다
    const size = s['몸']['사이즈'] || {};
    assert.equal(m.height, s['몸']['키_cm'], `${m.code} 키(명단 ↔ 명세서)`);
    assert.deepEqual([m.sizes.top, m.sizes.bottom, m.sizes.shoe], [size['상의'], size['하의'], size['신발']], `${m.code} 사이즈(명단 ↔ 명세서)`);
    const body = s['몸']['측정_전신기준'];
    for (const k of ['등신_머리카락포함', '어깨_얼굴폭_비', '다리비율_골반관절에서바닥']) assert.equal(typeof body[k], 'number', `${m.code} ${k}`);
    for (const k of ['머리', '피부', '입술']) assert.match(s['색'][k], /^#[0-9A-F]{6}$/, `${m.code} ${k}`);
    assert.ok(extra.face && extra.face.length >= 3, `${m.code} 얼굴 기준`);
    assert.ok(extra.direction && extra.direction.fit.length, `${m.code} 연출`);
    assert.ok(!extra.body, `${m.code} 몸 비율은 명세서 한 곳에만`);
  }
});

// 12-15 메인 2팀(RIVET F12 · F13 · F14 · F08, NOCTIN M11~M14) + 전속 솔로 모델 2인(M07 노아 · M08 시우) = 10명 확정(F15 보니 포함 퇴역 6명 제외)
test('그룹과 솔로: 그룹은 RIVET · NOCTIN 2팀, 솔로는 M07 · M08 2인이며 겹치지 않는다', () => {
  const fs = require('node:fs');
  const groups = catalog.groups || [];
  assert.deepEqual(groups.map((g) => g.id), ['RIVET', 'NOCTIN']);
  assert.deepEqual(groups.map((g) => g.members.map((m) => m.code)), [['F12', 'F13', 'F14', 'F08'], ['M11', 'M12', 'M13', 'M14']]);
  const seen = new Set();
  for (const g of groups) {
    assert.match(g.id, /^[A-Z][A-Z0-9]{2,}$/, `${g.id}: 주소에 「-」가 들어가면 #g-… 를 나눌 때 깨진다`);
    assert.doesNotMatch(g.id, /^[A-Z]\d\d$/, `${g.id}: 옛 주소 #F02 꼴과 겹치지 않게`);
    for (const k of ['name', 'nameKo', 'line', 'why', 'look']) assert.ok(g[k], `${g.id} ${k}`);
    assert.ok(Array.isArray(g.cuts), `${g.id} 단체 컷 칸(아직 없으면 빈 칸 — 화면이 멤버 대표로 대신)`);
    for (const c of g.cuts) assert.ok(c.src && c.place, `${g.id} 단체 컷 원본 · 장소`);
    assert.equal(g.members.length, 4, `${g.id} 넷`);
    const gender = new Set(g.members.map((x) => byCode(x.code) && byCode(x.code).gender));
    assert.equal(gender.size, 1, `${g.id} 한 성별`);
    for (const x of g.members) {
      assert.ok(byCode(x.code), `${x.code}는 명단에 있다`);
      assert.ok(!seen.has(x.code), `${x.code}는 한 팀에만`); seen.add(x.code);
      assert.match(x.hex, /^#[0-9A-F]{6}$/, `${x.code} 멤버 색`);
      assert.ok(x.position && x.color, `${x.code} 포지션 · 멤버 색 이름`);
      assert.equal(byCode(x.code).ageBand, '20대', `${x.code} 전원 성인`);
    }
  }
  const solos = catalog.solos || [];
  assert.deepEqual(solos.map((s) => s.code), ['M07', 'M08']);
  for (const s of solos) {
    assert.ok(byCode(s.code), `${s.code} 솔로는 명단에 있다`);
    assert.ok(!seen.has(s.code), `${s.code} 솔로는 그룹과 겹치지 않는다`); seen.add(s.code);
    assert.match(s.hex, /^#[0-9A-F]{6}$/, `${s.code} 솔로 색`);
    assert.ok(s.role && s.color, `${s.code} 역할 · 색 이름`);
    assert.equal(byCode(s.code).ageBand, '20대', `${s.code} 성인`);
  }
  assert.equal(seen.size, 10, '현역 10명');
  for (const retired of ['F09', 'F10', 'F11', 'F15', 'M09', 'M10']) assert.ok(!seen.has(retired), `${retired} 퇴역 모델은 활성 그룹·솔로에 없다`);
  const app = fs.readFileSync(path.join(dir, 'site-src', 'app.js'), 'utf8'), build = fs.readFileSync(path.join(dir, 'build-site.cjs'), 'utf8');
  // 12-09 개편: 구판 주소 #g-<id>는 활성 팀이면 그 팀으로, 해체된 OPALIN · SWELL이면 솔로 모델 구역(#solo)으로 연다
  assert.match(app, /h\.match\(\/\^g-\(\.\+\)\$\/\)/, '#g-<id> 주소를 읽는다');
  assert.match(app, /if \(groupOf\(id\)\) return show\('roster', \{ team: id \}\);/, '#g-<id>로 로스터의 그 팀을 연다');
  assert.match(app, /show\('roster', \{ anchor: 'solo' \}\)/, '해체된 팀은 솔로 모델 구역(#solo)으로 연다');
  assert.match(app, /data-act="team-add">팀 4명 한 번에 담기</, '팀 4명 한 번에 담기');
  assert.match(build, /img\/groups\/\$\{g\.id\}\/\$\{i \+ 1\}/, '단체 컷은 img/groups/<id>/<n>으로 굽는다');
  // 옛 콘셉트 룩(청람 갑주 25 · 28 · 29 · 30)은 11-02 콘셉트가 바뀌어 보통 장면 — 새 콘셉트 컷이 나오면 concept: true로 더한다
  for (const [code, extra] of Object.entries(catalog.models)) for (const s of (extra.scenes || {}).items || []) assert.doesNotMatch(s.label, /콘셉트 룩/, `${code} ${s.id}`);
});

test('설정 파일: 분류 id가 겹치지 않고, 모델별 자료가 명단과 분류를 가리킨다', () => {
  const ids = catalog.industries.map((i) => i.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(catalog.moods.map((m) => m.id)).size, catalog.moods.length);
  for (const [code, extra] of Object.entries(catalog.models)) {
    assert.ok(byCode(code), `${code}는 명단에 있다`);
    for (const tags of Object.values(extra.shotTags || {})) for (const t of tags) assert.ok(ids.includes(t), `${code} ${t}`);
    for (const s of (extra.scenes || {}).items || []) for (const t of s.tags) assert.ok(ids.includes(t), `${code} ${s.id} ${t}`);
  }
  const text = JSON.stringify(catalog);
  for (const banned of ['Gemini', 'Nano Banana', 'Higgsfield', 'LoRA', 'pls_f0']) {
    // 화면에 나가는 칸(label·place·text·note)에는 도구 이름이 없어야 한다. 원본 경로(dir·src)는 화면에 나가지 않는다
    const visible = text.replace(/"(dir|src)":"[^"]*"/g, '');
    assert.ok(!visible.includes(banned), banned);
  }
});

test('문의 글: 손님 글에는 코드 줄이 없고, 「누구로 진행할까요?」에서 고른 모델이 맨 위', () => {
  const picks = [{ code: 'F10', hair: 1, voice: 0, memo: '' }, { code: 'F08', hair: 0, voice: 2, memo: '' }];
  assert.equal(L.castingCode(picks), 'F10.1.0~F08.0.0', '공유 주소용 코드는 「코드.헤어.0」 — 셋째 자리(옛 목소리 번호)는 11-03부터 늘 0');
  const kmong = L.inquiryText({ picks, models, brief: null, compare: [], taxonomy: TAX, format: 'kmong', lead: 'F08' });
  assert.doesNotMatch(kmong, /캐스팅북 코드|F10\.1\.0/, '손님이 보는 글에 기계 글이 없다');
  assert.match(kmong, /\[진행하고 싶은 모델\]\n1\. F08 윤슬[^\n]*\n   헤어 1번 [^\n/]*\n\n\[함께 고민 중인 모델\]\n2\. F10 미아/);
  assert.match(kmong, /상담에서 함께 정하고 싶은 것: 사용 매체와 기간/, '고른 모델이 있으면 「진행할 모델」은 상담 거리가 아니다');
  const open = L.inquiryText({ picks, models, brief: null, compare: [], taxonomy: TAX, format: 'kmong' });
  assert.match(open, /\[고른 모델\]\n1\. F10 미아[\s\S]*\n2\. F08 윤슬/);
  assert.match(open, /상담에서 함께 정하고 싶은 것: 진행할 모델, 사용 매체와 기간/, '여럿을 담고 고르지 않았으면 상담에서 정한다');
  const one = L.inquiryText({ picks: picks.slice(0, 1), models, brief: null, compare: [], taxonomy: TAX, format: 'kmong' });
  assert.doesNotMatch(one, /진행할 모델,/, '한 명만 담았으면 상담 거리에 넣지 않는다');
  const order = L.inquiryText({ picks, models, brief: null, compare: [], taxonomy: TAX, format: 'order', lead: 'F08' });
  assert.deepEqual(order.split('\n').filter((x) => x.startsWith('[')), ['[진행할 모델] F08 윤슬 (여 · 20대 초반 · 아이돌 · 164cm)', '[함께 고민 중인 모델] F10 미아 (여 · 20대 초반 · 아이돌 · 167cm)']);
  const orderOpen = L.inquiryText({ picks, models, brief: null, compare: [], taxonomy: TAX, format: 'order' });
  assert.equal(orderOpen.split('\n').at(-1), '[상담] 진행할 모델은 상담에서 정하고 싶어요');
  assert.match(L.inquiryText({ picks, models, brief: null, compare: [], taxonomy: TAX, lead: 'M07' }), /\[고른 모델\]/, '담지 않은 모델을 고르면 고르지 않은 것과 같다');
  assert.equal(L.castingCode([{ code: 'F10', hair: '2', voice: undefined }, { code: '<x>', hair: 0, voice: 0 }, null]), 'F10.2.0');
});

// 11-03 「우리 광고 문장으로 듣기」를 뺐다 — 전 판에 저장된 문장(line)이 남아 있어도 글에 넣지 않는다
test('문의 글: 들어 보고 싶은 문장 · 대사 줄은 쓰지 않는다', () => {
  const picks = [{ code: 'M11', hair: 0, voice: 0, memo: '', line: '오늘 밤,\n한 잔의 깊이를' }];
  for (const format of ['kmong', 'order']) {
    const text = L.inquiryText({ picks, models, brief: null, compare: [], taxonomy: TAX, format });
    assert.doesNotMatch(text, /문장|대사|목소리|한 잔의 깊이/, format);
    assert.match(text, /헤어:? 1번 /, format);
  }
});

// 12-07 SWELL(M07~M10) · 12-08 OPALIN v5(F08~F11) · RIVET(F12~F15) · NOCTIN(M11~M14)은 새 얼굴이라 아직 움직이는 사진이 없다 — 옛 영상 참조 금지(새로 만들면 여기서 뺀다)
const LOOP_PENDING = new Set(['F08', 'F09', 'F10', 'F11', 'M07', 'M08', 'M09', 'M10', 'F12', 'F13', 'F14', 'F15', 'M11', 'M12', 'M13', 'M14']);
test('움직이는 사진: 명단의 모델이 loop/<코드>.mp4를 가리키고, 루프 대기 모델은 loop 칸이 없다', () => {
  for (const m of roster) {
    if (LOOP_PENDING.has(m.code)) { assert.equal('loop' in catalog.models[m.code], false, `${m.code} 옛 영상 참조 없음`); continue; }
    assert.equal((catalog.models[m.code].loop || {}).src, `loop/${m.code}.mp4`, m.code);
  }
});

// 10-22 모델은 사진만(유호님 「모델별 이런 참고영상은 지금 전부 기각」): 모델 북에 「움직임」 탭과 옛 5초 샘플을 두지 않는다.
// 보드에서 도는 움직이는 사진(루프)은 10-22 공개 때 「루프는 지금 판 그대로」라 남긴다.
test('모델 북은 사진만: 움직임 탭도, 모델별 참고 영상 자료도 없다', () => {
  const fs = require('node:fs');
  for (const m of roster) assert.equal('motion' in catalog.models[m.code], false, `${m.code}에 motion 자료가 없다`);
  const app = fs.readFileSync(path.join(dir, 'site-src', 'app.js'), 'utf8'), build = fs.readFileSync(path.join(dir, 'build-site.cjs'), 'utf8');
  assert.doesNotMatch(app, /\['motion', '움직임'|tab === 'motion'|m\.motion/);
  const oldTabs = (app.match(/const OLD_TABS = (\{[^}]*\});/) || [])[1];
  assert.ok(oldTabs, '구판 모델 북 탭 주소 표');
  assert.doesNotMatch(oldTabs, /motion/, '움직임 탭은 표에 없다');
  assert.match(app, /const tabOf = \(t\) => OLD_TABS\[t\] \|\| 'photo';/, '옛 #m-…-motion 주소(모르는 탭)는 화보 탭으로 연다');
  assert.match(app, /h\.match\(\/\^m-\(\[A-Z\]\\d\\d\)\(\?:-\(\[a-z\]\+\)\)\?\$\/\)/, '#m-<code>-<탭> 주소를 읽는다');
  assert.doesNotMatch(build, /extra\.motion|F02-(?:ad|runway)-motion/);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'site-src', 'style.css'), 'utf8'), /\.motions/);
});

// 10-26 광고주 문의 길: synk.im에는 크몽 · 발주서로 가는 길이 없어, 문의 글은 synk.im 문의 양식(유형 PULSE · 글 채움)과 hello@synk.im으로 보낸다.
test('문의 글은 문의 양식과 hello@synk.im으로 보내고, 크몽 · 발주서 안내와 글 모양 고르기가 없다', () => {
  const fs = require('node:fs');
  const app = fs.readFileSync(path.join(dir, 'site-src', 'app.js'), 'utf8');
  const code = app.replace(/\/\/[^\n]*/g, ''); // 주석의 옛 안내 설명은 뺀다
  assert.doesNotMatch(code, /크몽|발주서|data-act="format"/);
  assert.match(app, /form: 'https:\/\/docs\.google\.com\/forms\/d\/e\/1FAIpQLSc4Z1BdhPxMi0bWP7enSganI4xCIsTcCxRJ8EpxiWRxyVfsIg\/viewform'/);
  assert.match(app, /type: \['entry\.1425474537', 'PULSE · 제작 협업·작품 이용·광고'\], text: 'entry\.1372278933'/);
  assert.match(app, /email: 'hello@synk\.im'/);
  for (const id of ['inq-form', 'inq-mail']) assert.match(app, new RegExp(`id="${id}"`));
  assert.match(app, /format: 'kmong', lead: leadNow\(\) \}\)/, '화면은 담당자 칸이 읽는 편지 꼴 하나만 쓴다');
  assert.match(app, /\.replace\(\/\^안녕하세요\\\. PULSE 모델 캐스팅북을 보고 문의드려요\\\.\/, HELLO\)/, '첫 인사 줄만 새 이름으로 바꾼다');
  assert.match(app, /const HELLO = '안녕하세요\. SYNK PULSE 캐스팅북을 보고 문의합니다\.';/);
  assert.match(app, /const FORM_MAX = 6000, MAIL_MAX = 1800;/, 'mailto는 Windows 메일 앱이 자르지 않게 더 짧게');
  assert.match(code, /문의 양식은 위 문의 글이 채워진 채 새 창으로 열립니다\. 답장 받을 이메일을 적고 개인정보 동의에 표시한 뒤 보내 주세요\. 이메일은 hello@synk\.im으로 연결됩니다\./, '양식의 필수 칸(이메일 · 개인정보 동의)을 그대로 안내한다');
});

// 11-03 유호님 「둘 다 전부 빼기」: 견본 목소리(기존 열세 명 · 아이돌 여덟 명)는 광고 장면마다 연기로 따로 만드는 실제 목소리와
// 같게 들릴 수 없어 캐스팅북에서 모두 뺐다. 듣기 단추 · 목소리 고르기 · 「우리 광고 문장으로 듣기」가 없고, 빌드는 voices.json을 읽지 않으며
// (voices.json · voice/*.wav 원본과 say-server.cjs 파일은 보관), 모델 북의 목소리 자리에는 안내 한 줄만 있다.
test('견본 목소리는 사이트에 없다: 듣기 · 고르기 · 문장 듣기 없이 안내 한 줄만(11-03)', () => {
  const fs = require('node:fs');
  const read = (p) => fs.readFileSync(path.join(dir, p), 'utf8');
  const app = read('site-src/app.js'), build = read('build-site.cjs'), tpl = read('site-src/template.html'), css = read('site-src/style.css');
  const code = (s) => s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, ''); // 주석의 경위 설명은 뺀다
  for (const re of [/data-act="(?:voice|vsel|say)"/, /new Audio\(/, /\.voices\b/, /sayApi|\/api\/say|D\.say/, /목소리 고르기|고른 목소리|광고 문장으로 듣기/]) assert.doesNotMatch(code(app), re, `화면 원고: ${re}`);
  assert.match(app, /const VOICE_LINE = '목소리는 캠페인 장면과 언어에 맞춰 연기로 제작하며 시안 단계에서 직접 확인하실 수 있습니다\.';/);
  assert.match(app, /<div class="voice"><p class="field-lab">목소리 연출<\/p><p>\$\{E\(VOICE_LINE\)\}<\/p><\/div>/, '모델 북(헤어 시안 탭)의 목소리 자리는 안내 한 줄');
  for (const re of [/voices\.json/, /ffmpeg/, /voice\/\$\{/, /PULSE_SAY_API|catalog\.say/, /voices: vs/]) assert.doesNotMatch(code(build), re, `빌드: ${re}`);
  assert.match(build, /견본 목소리는 11-03에 뺐는데 페이지에 남아 있다/, '페이지에 소리 파일 · 듣기 단추가 다시 들어가면 빌드가 멈춘다');
  assert.doesNotMatch(tpl, /샘플 문장|톤을 들어|톤을 비교|얼굴과 목소리/, '사용 안내가 견본 목소리를 약속하지 않는다');
  assert.match(tpl, /목소리 연출과 다국어 대응은 상담에서 확정하며, 목소리는 시안 단계에서 직접 듣고 확인하실 수 있습니다/);
  assert.doesNotMatch(code(css), /\.voices\{|\.play\b|\.say\b/, '듣기 단추 · 문장 칸 꾸밈은 뺐다(.voice는 안내 한 줄 칸)');
  // 공유 주소 셋째 자리(옛 목소리 번호)는 읽지 않는다 — 옛 링크 #p-F12.0.2도 헤어만 살린다
  assert.match(app, /const \[code, h\] = t\.split\('\.'\)/);
  // 원본은 보관: voices.json과 voice/*.wav는 그대로 있다(빌드만 안 읽는다). 남은 명세서(M03 등)의 목소리 칸은 「없음 — …」
  assert.ok(Array.isArray(JSON.parse(read('voices.json'))), 'voices.json은 지우지 않고 둔다');
  const specDir = path.join(dir, '명세서');
  for (const f of fs.readdirSync(specDir).filter((x) => /^(F0[1-7]|M0[1-6])_.+\.json$/.test(x))) {
    assert.match(String(JSON.parse(fs.readFileSync(path.join(specDir, f), 'utf8'))['목소리']), /^없음 — 목소리는 광고 장면에 맞춰 연기로 만들고, 시안 단계에서 들려 드린다\(11-03/, `${f} 목소리 칸`);
  }
});
