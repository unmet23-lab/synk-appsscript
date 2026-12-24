// 1분 맞춤 제안서 + 강사 증거 카드 + 표준 견적서(A4 3쪽 자립형 HTML).
import {
  lectureById, LECTURE_IDS, AUDIENCE_IDS, DURATION_IDS, TIER_IDS, SAMPLES,
  detailFor, checklistFor, parsePeople, nameOf, fitNotes, modeFor, isSchoolContext,
  audienceLabel, durationLabel, INSTRUCTOR_CARD, PRICING_GUIDE, PRICING_NOTICE, AFTERCARE_POLICY, LINKS,
  todayKst, isYmd, won, supportsDuration, supportedDurations,
} from './catalog.mjs';
import { esc, htmlDocument, sampleBanner } from './html-pdf.mjs';

const SAMPLE_FOR = Object.freeze({ talk: 'prompt', report: 'prompt', automation: 'prompt', literacy: 'prompt', maker: 'tool', video: 'ad', promo: 'ad', pilot: null });

const clean = (v, max = 120) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** 청구 시간. 하루는 7시간 기준(점심시간 별도), 2시간 안쪽 강의는 실제 수업 길이(예: 90분 = 1.5시간)로 센다. */
export function billableHours(lecture, duration) {
  if (duration === 'day') return 7;
  if (duration === '4h') return 4;
  return lecture.totalMinutes && lecture.totalMinutes <= 120 ? lecture.totalMinutes / 60 : 2;
}

/** 견적 계산. customRate가 있으면 그 단가로 투명하게 산출한다. classes가 2 이상이면 1반 금액과 권장 반 수 합계를 따로 적는다. */
export function quoteFor({ tier, hours, customRate = null, classes = 1 }) {
  const guide = PRICING_GUIDE[tier];
  if (!guide) throw new Error(`알 수 없는 단가 기준입니다: ${tier} (쓸 수 있는 값: ${TIER_IDS.join(', ')})`);
  const rate = customRate ?? guide.ratePerHour;
  const base = {
    tier, tierLabel: customRate ? `개별 협의 단가(${guide.label} 대신)` : guide.label,
    hours, conditions: [...guide.conditions], notice: PRICING_NOTICE,
    vat: '부가세 별도', travel: '원거리 교통비 실비', finalNote: '최종 금액은 협의해 확정합니다.',
  };
  const n = Number.isInteger(classes) && classes > 1 ? classes : 1;
  if (rate == null) {
    const split = n > 1 ? { classes: n, perClass: null, perClassText: guide.rateText, total: null, totalText: `${guide.rateText} × ${n}반` } : null;
    return { ...base, ratePerHour: null, rateText: guide.rateText, subtotal: null, subtotalText: guide.rateText, split };
  }
  const subtotal = Math.round(rate * hours);
  const split = n > 1 ? { classes: n, perClass: subtotal, perClassText: won(subtotal), total: subtotal * n, totalText: won(subtotal * n) } : null;
  return { ...base, ratePerHour: rate, rateText: `시간당 ${won(rate)}`, subtotal, subtotalText: won(subtotal), split };
}

function parseCustomRate(v) {
  if (v == null || v === '') return null;
  const text = String(v).replace(/[,\s원]/g, '');
  if (!/^\d+$/.test(text) || Number(text) <= 0 || !Number.isSafeInteger(Number(text))) {
    throw new Error(`customRate는 양의 정수(원/시간)여야 합니다: ${String(v)}`);
  }
  return Number(text);
}

export function buildProposalData(opts = {}) {
  if (!LECTURE_IDS.includes(opts.lecture)) throw new Error(`lecture는 ${LECTURE_IDS.join('|')} 중 하나여야 합니다: ${String(opts.lecture ?? '')}`);
  const lecture = lectureById(opts.lecture);
  const org = clean(opts.org, 60);
  if (!org) throw new Error('org(기관 이름)는 꼭 넣어야 합니다.');
  const audience = opts.audience ?? lecture.audiences[0];
  if (!AUDIENCE_IDS.includes(audience)) throw new Error(`audience는 ${AUDIENCE_IDS.join('|')} 중 하나여야 합니다: ${String(audience)}`);
  const duration = opts.duration ?? lecture.durations[0];
  if (!DURATION_IDS.includes(duration)) throw new Error(`duration은 ${DURATION_IDS.join('|')} 중 하나여야 합니다: ${String(duration)}`);
  if (!supportsDuration(lecture, duration)) {
    throw new Error(`duration ${duration}은 ${nameOf(lecture)}에서 받지 않는 길이입니다. 이 과정은 ${supportedDurations(lecture).join(', ')}만 됩니다(강의 길이: ${lecture.durationText}).`);
  }
  let people = null;
  if (opts.people != null && opts.people !== '') {
    people = parsePeople(opts.people);
    if (!people) throw new Error(`people은 1~500 사이 정수여야 합니다: ${String(opts.people)}`);
  }
  if (opts.date && !isYmd(opts.date)) throw new Error(`date는 YYYY-MM-DD 형식이어야 합니다: ${String(opts.date)}`);
  const issuedAt = opts.issuedAt ?? todayKst();
  if (!isYmd(issuedAt)) throw new Error(`issuedAt은 YYYY-MM-DD 형식이어야 합니다: ${String(issuedAt)}`);
  const tier = opts.tier ?? (audience === 'school' || audience === 'public' ? 'public_scale' : 'standard');
  if (!TIER_IDS.includes(tier)) throw new Error(`tier는 ${TIER_IDS.join('|')} 중 하나여야 합니다: ${String(tier)}`);
  const customRate = parseCustomRate(opts.customRate);

  const detail = detailFor(lecture, { headcount: people });
  const mode = modeFor(lecture, people);
  const checklist = checklistFor(lecture, { orgType: audience, headcount: people });
  const hours = billableHours(lecture, duration);
  const school = isSchoolContext(lecture, audience);
  const sampleId = SAMPLE_FOR[lecture.id];
  const sample = sampleId ? SAMPLES.find((s) => s.id === sampleId) ?? null : null;
  const durationNotes = [];
  if (duration === 'day') durationNotes.push('하루 과정은 점심시간을 빼고 오전과 오후에 강의를 하나씩 이어 7시간 진행합니다. 시간표는 함께 짜고 청구 기준은 7시간입니다.');
  else if (duration === '4h' && detail.totalMinutes < 240 && detail.extra) durationNotes.push(detail.extra);
  if (detail.steps.some((s) => s.minutes == null)) durationNotes.push(detail.extra || '분 단위 시간표는 협의할 때 함께 보내 드립니다.');

  return {
    isSample: !!opts.isSample,
    org, contact: clean(opts.contact, 60), note: clean(opts.note, 300),
    issuedAt, date: opts.date || '', audience, audienceText: audienceLabel(audience, 'long'),
    duration, durationText: duration === 'day' ? `하루 ${hours}시간` : durationLabel(duration), people,
    lecture: { id: lecture.id, name: nameOf(lecture), title: lecture.title, kind: lecture.kind, durationText: lecture.durationText },
    detail, mode, checklist, school, sample,
    fitWarnings: fitNotes(lecture, { orgType: audience, duration }),
    durationNotes,
    instructor: INSTRUCTOR_CARD,
    quote: quoteFor({ tier, hours, customRate, classes: mode.kind === 'split' ? mode.groups : 1 }),
    aftercare: { qna: school ? AFTERCARE_POLICY.qnaSchool : AFTERCARE_POLICY.qna, report: AFTERCARE_POLICY.report },
  };
}

// 2쪽(증거 카드 + 적합 기준 + 견본)을 한 장에 담는다.
const COMPACT_CSS = `
.compact { font-size: 9.4pt; line-height: 1.45; }
.compact h2 { margin: 3mm 0 1.6mm; font-size: 12pt; }
.compact h3 { margin: 1.2mm 0 0.8mm; }
.compact .box { padding: 2.2mm 3.2mm; margin-bottom: 1.8mm; }
.compact li { margin-bottom: 0.5mm; }
.compact th, .compact td { padding: 0.9mm 2mm; }
.compact table { margin-bottom: 1.6mm; }
.compact p { margin-bottom: 1.2mm; }
.compact .sample-banner { margin-bottom: 2mm; }
/* 1쪽은 요청 메모(최대 300자)와 긴 시간표가 함께 와도 한 장에 들어가도록 조금 촘촘하게 둔다. */
.p1 { font-size: 9.8pt; line-height: 1.45; }
.p1 h1 { font-size: 18pt; }
.p1 .lead { font-size: 10.5pt; }
.p1 h2 { margin: 4mm 0 1.8mm; }
.p1 h3 { margin: 1.5mm 0 1mm; }
.p1 th, .p1 td { padding: 1mm 2mm; }
.p1 .box { padding: 2.2mm 3.2mm; margin-bottom: 2.2mm; }
.p1 li { margin-bottom: 0.5mm; }
.brand b { white-space: nowrap; margin-right: 4mm; }
.brand span { text-align: right; }
.p1 .note-box p { margin: 0; }
`;

const li = (items) => items.map((x) => `<li>${esc(x)}</li>`).join('');

function renderSample(sample) {
  if (!sample) {
    return '<p class="muted">이 과정은 학생이 직접 만든 결과물이 견본이라, 수업 뒤 공개에 동의한 작품만 따로 보여 드립니다.</p>';
  }
  let inner = '';
  if (sample.rows) inner += `<table>${sample.rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}${sample.result ? `<tr class="total"><th>${esc(sample.result[0])}</th><td>${esc(sample.result[1])}</td></tr>` : ''}</table>`;
  if (sample.checks) inner += `${sample.checkTitle ? `<h3>${esc(sample.checkTitle)}</h3>` : ''}<ol>${li(sample.checks)}</ol>`;
  return `<div class="box"><p><span class="tag">${esc(sample.label)}</span><b>${esc(sample.title)}</b></p>${inner}<p class="muted">견본 출처: ${esc(sample.from)} · 모두 가상 예시입니다.</p></div>`;
}

export function renderProposalHtml(d) {
  const shortOrg = d.org.length > 24 ? `${d.org.slice(0, 23)}…` : d.org;
  const brand = (page) => `<div class="brand"><b>SYNK SHIFT</b><span>${esc(shortOrg)} 맞춤 제안서 · ${page}/3</span></div>`;
  const steps = d.detail.steps.map((s, i) => `<tr><td class="num">${i + 1}</td><td class="num">${s.minutes == null ? '—' : `${s.minutes}분`}</td><td>${esc(s.text)}</td></tr>`).join('');
  const people = d.people ? `${d.people}명` : '협의';
  const modeText = d.mode.note || `${d.detail.capacityText} 기준으로 진행합니다.`;
  const q = d.quote;
  const quoteRows = q.ratePerHour == null
    ? `<tr><th>강사료${q.split ? '(1반 기준)' : ''}</th><td colspan="2">${esc(q.rateText)}</td></tr>${q.split ? `<tr class="total"><th>권장 반 수</th><td colspan="2">${q.split.classes}반 (반마다 같은 기준으로 협의)</td></tr>` : ''}`
    : `<tr><th>단가</th><td colspan="2">${esc(q.rateText)}</td></tr>
       <tr><th>시간</th><td colspan="2">${esc(String(q.hours))}시간</td></tr>
       ${q.split
    ? `<tr><th>1반 기준 강사료</th><td class="num" colspan="2">${esc(q.split.perClassText)}</td></tr>
       <tr class="total"><th>권장 ${q.split.classes}반 기준 합계(제안 기준)</th><td class="num" colspan="2">${esc(q.split.totalText)} <span class="muted">(1반 ${esc(q.split.perClassText)} × ${q.split.classes}반)</span></td></tr>`
    : `<tr class="total"><th>강사료 합계(제안 기준)</th><td class="num" colspan="2">${esc(q.subtotalText)}</td></tr>`}`;

  const page1 = `<section class="page p1">
${sampleBanner(d.isSample)}${brand(1)}
<h1>${esc(d.lecture.name)}</h1>
<p class="lead">${esc(d.org)}에 드리는 SYNK SHIFT 맞춤 제안서</p>
<table>
<tr><th>기관</th><td>${esc(d.org)}</td><th>담당자</th><td>${esc(d.contact || '협의')}</td></tr>
<tr><th>제안일</th><td>${esc(d.issuedAt)}</td><th>희망일</th><td>${esc(d.date || '협의')}</td></tr>
<tr><th>과정</th><td>${esc(d.lecture.kind)} · ${esc(d.lecture.title)}</td><th>대상</th><td>${esc(d.audienceText)}</td></tr>
<tr><th>시간</th><td>${esc(d.durationText)} (${esc(d.duration === 'day' ? '점심시간 별도' : `강의 길이: ${d.lecture.durationText}`)})</td><th>인원</th><td>${esc(people)}</td></tr>
<tr><th>진행 방식</th><td colspan="3">${esc(modeText)}</td></tr>
</table>
${d.fitWarnings.length ? `<div class="box warn"><ul>${li(d.fitWarnings)}</ul></div>` : ''}
<h2>한눈에 보는 기대 결과물</h2>
<div class="grid2">
<div class="box green"><h3>가져가는 것</h3><ul>${li(d.detail.takeaways)}</ul></div>
<div class="box"><h3>스스로 확인하는 법</h3><p>${esc(d.detail.selfCheck)}</p></div>
</div>
<h2>${esc(d.detail.planLabel)} 시간표</h2>
<table><tr><th class="num">단계</th><th class="num">시간</th><th>활동</th></tr>${steps}</table>
<p class="muted">총 ${esc(String(d.detail.totalMinutes))}분${d.detail.breakMinutes ? `(쉬는 시간 ${d.detail.breakMinutes}분 포함)` : ''}.</p>
${d.durationNotes.length ? `<ul class="muted">${li(d.durationNotes)}</ul>` : ''}
${d.note ? `<div class="box note-box"><b>요청하신 내용</b><p>${esc(d.note)}</p></div>` : ''}
</section>`;

  const c = d.instructor;
  const page2 = `<section class="page compact">
${sampleBanner(d.isSample)}${brand(2)}
<h2>강사 소개</h2>
<div class="box green avoid"><h3>${esc(c.display)}</h3><ol>${li(c.evidence)}</ol></div>
<h2>사내 보안과 안전, 이렇게 지킵니다</h2>
<div class="box avoid"><ol>${li(c.safety)}</ol>
<h3>이 과정에서 지키는 선</h3><ul>${li(d.detail.boundaries)}</ul></div>
<h2>솔직한 적합 기준</h2>
<div class="grid2">
<div class="box green"><h3>이런 경우 잘 맞습니다</h3><ul>${li(c.fitsWell)}</ul></div>
<div class="box"><h3>이런 경우 다른 방식을 권합니다</h3><ul>${li(c.fitsPoorly)}</ul></div>
</div>
<h2>실습 견본 미리보기</h2>
${renderSample(d.sample)}
</section>`;

  const page3 = `<section class="page">
${sampleBanner(d.isSample)}${brand(3)}
<h2>교육 담당자 사전 점검</h2>
<div class="box"><ol>${li(d.checklist)}</ol></div>
<h2>표준 견적서</h2>
<table>
<tr><th>과정</th><td colspan="2">${esc(d.lecture.name)} · ${esc(d.durationText)}</td></tr>
<tr><th>단가 기준</th><td colspan="2">${esc(q.tierLabel)}</td></tr>
${quoteRows}
<tr><th>부가세</th><td colspan="2">${esc(q.vat)}</td></tr>
<tr><th>교통비</th><td colspan="2">${esc(q.travel)}</td></tr>
</table>
${q.split ? `<p class="muted">${esc(d.mode.note)} 한 반으로 진행하면 1반 기준 금액, 권장대로 ${q.split.classes}반으로 나누면 합계 금액입니다.</p>` : ''}
${q.conditions.length ? `<div class="box"><ul>${li(q.conditions)}</ul></div>` : ''}
<p class="muted">${esc(q.notice)}. ${esc(q.finalNote)}</p>
<h2>일정 변경과 사후 지원</h2>
<ul>
<li>일정 변경이나 취소는 확정 전후 언제든 먼저 말씀해 주시면 가능한 날짜를 함께 다시 잡습니다. 세부 조건은 계약할 때 정합니다.</li>
<li>${esc(d.aftercare.qna)}</li>
<li>${esc(d.aftercare.report)}</li>
<li>수업 다음 날 3문항 후기를 받고, 공개는 동의한 분의 내용만 씁니다.</li>
</ul>
<footer class="note">SYNK SHIFT · 강의 안내 ${esc(LINKS.lectures)} · 업무 하나 시간 기록 ${esc(LINKS.oneTask)}</footer>
</section>`;

  return htmlDocument({ title: `${d.isSample ? '[가상 예시] ' : ''}${d.org} SHIFT 맞춤 제안서`, body: [page1, page2, page3].join('\n'), extraCss: COMPACT_CSS });
}
