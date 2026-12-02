import test from 'node:test';
import assert from 'node:assert/strict';
import { POSTS } from './channel-data.mjs';
import { renderPost } from './channel-ui.mjs';
import { renderWorkHours } from './work-hours-ui.mjs';
import { calculateWorkHours } from './work-hours.mjs';

const undergraduate = {
  visa: 'D-2-2', course: 'undergraduate', period: 'semester', year: '3',
  permitGranted: 'yes', topik: '4', equivalentKorean: 'no', certified: 'no', recognizedExcellence: 'no'
};
const show = (workHours, lang = 'ko') => renderWorkHours({ workHours, lang });

test('취업 허가 글 한 편에만 조건 선택과 공식 근거가 붙는다', () => {
  const article = postId => renderPost({ posts: POSTS, postId, now: new Date('2026-12-03T00:00:00Z') });
  const html = article('jobs-parttime-d2-d4');
  assert.match(html, /id="work-visa"/);
  assert.match(html, /data-work-result="needs-check"/);
  const { policy, announcement } = calculateWorkHours();
  for (const source of [...policy.sources, announcement]) {
    assert.ok(html.includes(source.url.replaceAll('&', '&amp;')));
  }
  assert.ok(html.includes(announcement.announcedOn));
  assert.ok(html.includes(policy.checkedAt));
  assert.doesNotMatch(article('jobs-jobseeker-d10'), /id="work-visa"/);
});

test('근거 설명은 다시 그려도 열린 채 남고, 새 탭 링크는 새 탭에서 열린다고 읽어 준다', () => {
  for (const [lang, said] of [['ko', '새 탭에서 열림'], ['en', 'opens in new tab']]) {
    const html = show(undergraduate, lang);
    assert.match(html, /<details data-fold="work-hours-rules">/);
    const links = html.match(/<a [^>]*target="_blank"[^>]*>[\s\S]*?<\/a>/g) || [];
    assert.ok(links.length >= 2);
    for (const link of links) assert.ok(link.endsWith(`<span class="sr-only"> (${said})</span></a>`), link);
  }
});

test('빈 입력, 없음과 허가 전을 서로 다른 결과로 표시한다', () => {
  assert.match(show({ ...undergraduate, topik: '' }), /data-work-result="needs-check"/);
  assert.match(show({ ...undergraduate, topik: '0', equivalentKorean: '' }), /data-work-result="needs-check"/);
  assert.match(show({ ...undergraduate, topik: '0' }), /data-work-result="limited"/);
  assert.match(show({ ...undergraduate, certified: '' }), /data-work-result="needs-check"/);
  assert.match(show({ ...undergraduate, permitGranted: '' }), /data-work-result="needs-check"/);
  assert.match(show({ ...undergraduate, permitGranted: 'no' }), /data-work-result="blocked"/);
});

test('학기 중 주중 상한, 방학 상한 없음, 교환학생 확인 필요가 구분된다', () => {
  const semester = show(undergraduate, 'en');
  assert.match(semester, /data-work-result="limited"/);
  assert.match(semester, /25[^<]{0,40}(?:hour|hr)/i);
  assert.match(semester, /weekday/i);
  assert.match(semester, /weekend/i);
  assert.match(show({ ...undergraduate, certified: 'yes' }, 'en'), /30[^<]{0,40}(?:hour|hr)/i);
  assert.match(show({ ...undergraduate, period: 'vacation' }), /data-work-result="uncapped"/);
  assert.match(show({ ...undergraduate, visa: 'D-2-6' }), /data-work-result="needs-check"/);
});

test('어학연수 자격 취득 후 경과 달 수를 모를 때와 5개월, 6개월을 구분한다', () => {
  const language = { ...undergraduate, visa: 'D-4-1', course: 'language' };
  assert.match(show(language), /id="work-monthsSinceStatus"/);
  assert.match(show(language), /data-work-result="needs-check"/);
  assert.match(show({ ...language, monthsSinceStatus: '5' }), /data-work-result="blocked"/);
  assert.match(show({ ...language, monthsSinceStatus: '6' }), /data-work-result="limited"/);
});
