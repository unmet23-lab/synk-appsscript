(function () {
  'use strict';
  const C = {
    "micro": {
      "yes": "예",
      "no": "아니요",
      "reset": "처음부터 다시 선택하기",
      "checkTeacher": "AI 강사 1기 사전 진단하기",
      "checkOwner": "사장님 실습 사전 진단하기",
      "applyT": "AI 강사 1기 신청하기",
      "apply3": "사장님 3회반 사전 신청하기",
      "apply1": "사장님 1회반 사전 신청하기",
      "tryFirst": "가상 공고 선별 먼저 체험하기",
      "example": "가상 업종별 공고 선별 예시",
      "diagnosis": "이 사전 진단은 신청 접수나 선발 점수에 반영되지 않으며, 본인에게 맞는 과정을 확인해 보는 참고용입니다.",
      "conditions": "지원 조건 점검(1번부터 6번)",
      "learning": "과정에서 익힐 역량(7번부터 10번)",
      "ready": "지원 준비를 위한 여섯 가지 질문에 모두 '예'라고 답하셨습니다.",
      "practice": "아래 학습 영역은 12주 과정 안에서 함께 연습해 나가실 수 있습니다.",
      "notyet": "아직 충족되지 않은 지원 조건이 있습니다. 아래 보완 안내를 참고해 먼저 준비해 보시기를 권합니다.",
      "incomplete": "모든 항목에 예 또는 아니요로 답해 주시면 결과를 안내해 드립니다.",
      "pickMissing": "표시된 목록에서 항목을 골라 주십시오.",
      "bothMissing": "표시된 항목을 고른 뒤 남은 질문에 예나 아니요로 답해 주십시오.",
      "privacy": "이 화면에서 선택하신 응답은 저장되거나 외부로 전송되지 않습니다.",
      "late": "신청 마감 시각이 지났습니다. 한국 시간 기준으로 마감 이후에는 접수가 어렵습니다.",
      "help": "한 분당 한 과정만 신청하실 수 있으며 신청만으로 참여가 확정되지는 않습니다. 안내된 수업 일정은 모두 한국 시간 기준이며 아직 확정되지 않았습니다.",
      "task": "연습해 보고 싶은 업무를 선택해 주십시오.",
      "sector": "현재 운영 중인 업종을 선택해 주십시오.",
      "working": "현재 실제로 사업을 운영 중인 1인 사업자이신가요?",
      "willing": "노트북과 본인 AI 계정 준비, 수업 참관, 실제 고객정보 사용 금지, 실습 7일과 14일 뒤 회신(3회반은 첫 수업과 세 번째 수업 각각)에 모두 동의하실 수 있나요?",
      "firstTime": "사장님 무료 실습에 처음 참여하시나요?",
      "available1": "네 번 열리는 화요일 수업 중 하루 14시부터 17시까지 참석 가능하신가요?",
      "available3": "화요일 14시부터 17시까지, 첫 번째와 두 번째 수업에 모두 참석하시고 세 번째 수업은 조별로 다른 화요일에 하루 참석 가능하신가요?",
      "another": "그 밖의 업무에 맞춘 별도 출강",
      "recommend": "나에게 맞는 과정 보기",
      "more": "맞춤 출강 안내 보기",
      "summary": "신청 전 준비 확인",
      "select": "선택해 주십시오",
      "new": "3회반에 참여할 수 없다면 공고 선별만 배우는 1회반으로 다른 업무를 대신할 수는 없습니다.",
      "change": "신청서 작성 중에는 입력한 내용이 바뀌지 않도록 신청서에서 과정을 직접 확인해 주십시오."
    },
    "questions": [
      "최근 4주 안에 같은 업무를 서로 다른 두 날에 자동으로 실행한 기록과 결과물을 보여주실 수 있나요?",
      "자동화를 실행하다 오류가 났을 때 원인을 찾아 직접 수정한 사례를 설명하실 수 있나요?",
      "2027년 2월 첫 수업 필수 참석을 포함해 총 12회, 매주 화요일 14시부터 17시까지 실시간 온라인 수업에 참여하실 수 있나요?",
      "매주 약 2시간의 과제와 12주 동안 총 3회, 30분씩 진행하는 개인 지도 시간을 따로 확보하실 수 있나요?",
      "이 과정이 132만 원 유료 교육이며 채용, 자격, 수입, 일감을 보장하지 않는다는 점을 확인하셨나요?",
      "실제 고객정보나 개인정보가 들어 있지 않은 자료로 10분 시연을 진행하실 수 있나요?",
      "학습자가 막혔을 때 질문으로 기다리며 스스로 자료에서 근거를 찾아 대답하도록 이끌어 보신 경험이 있으신가요?",
      "수업 중 도구가 멈추거나 오류가 발생했을 때 학습자와 함께 단계를 되짚어 복구해 본 경험이 있으신가요?",
      "본인이 해본 자동화 방식을 다른 업종의 업무 상황에 맞게 바꾸어 설명해 보신 경험이 있으신가요?",
      "수업이 끝난 뒤 7일과 14일 시점에 학습자의 적용 상태를 확인하고 피드백을 주고받은 경험이 있으신가요?"
    ],
    "advice": [
      "같은 업무를 서로 다른 두 날에 자동으로 실행한 기록과 결과물을 준비해 주십시오. 개인정보는 가리고 두 날짜가 모두 최근 4주 이내인지 확인해 주십시오.",
      "자동화 실행 중 겪었던 작은 오류라도 원인과 고친 순서, 다시 정상 작동한 결과를 세 줄 정도로 미리 정리해 두시면 설명하시기 수월합니다.",
      "첫날 수업은 4명 모두 필수로 참석해야 하며 매주 화요일 14시부터 17시까지 실시간 참여가 필요합니다. 일정 조율이 어렵다면 이번 기수는 보류하시고 다음 일정을 기다려 주십시오.",
      "매주 과제 2시간과 12주 동안 총 3회, 30분씩 진행하는 개인 지도가 교안 완성의 핵심입니다. 주간 일정표에서 미리 고정 학습 시간을 비워 둘 수 있는지 먼저 점검해 보시길 권합니다.",
      "수강료 132만 원과 개강 확정 전 미수납 원칙, 그리고 채용과 자격, 수입, 일감을 보장하지 않으며 외부 배정은 별도 심사와 합의로 빨라도 2028년 1월부터 검토한다는 안내를 먼저 꼼꼼히 읽어 주십시오.",
      "시연에 쓸 파일에서 이름, 연락처, 주문 내역 같은 실제 개인정보를 모두 지우고 가상 데이터로 교체한 뒤 10분 분량으로 미리 한 번 연습해 보시기 바랍니다.",
      "지금 익숙하지 않으셔도 괜찮으며 12주 과정에서 중점적으로 연습하는 영역입니다. 신청 전에는 평소 설명할 때 결론을 말하기 전 질문 하나를 먼저 던지는 습관부터 가볍게 시도해 보세요.",
      "오류 복구 진행법은 수업 중 시범 수업과 피드백으로 함께 익히실 수 있습니다. 평소에 오류가 났을 때 바로 고쳐 드리기 전에 어느 단계에서 멈췄는지 소리 내어 짚는 연습을 해 보시면 도움이 됩니다.",
      "다른 업종으로 옮겨 적용하는 설계는 교안 수정과 사장님 실습 참관 과정에서 직접 배우게 됩니다. 본인의 자동화 흐름을 입력과 조건, 결과 세 단계로 나누어 적어 보시면 전이 연습이 한결 쉬워집니다.",
      "사후 확인과 회신 점검 방식은 12주 과정 안에서 실제 실습과 함께 익히실 수 있습니다. 수업 뒤 7일과 14일 시점에 무엇을 확인하면 좋을지 간단한 점검 질문 두 가지만 미리 떠올려 보셔도 좋습니다."
    ],
    "owner": {
      "jobs": [
        "지원사업 공고 선별",
        "사업계획서 한 장",
        "반복 업무 예약과 중지",
        "가상 주간 주문표 검산"
      ],
      "shops": [
        "카페",
        "음식점",
        "미용실",
        "꽃집",
        "베이커리",
        "기타"
      ],
      "examples": [
        "가상 동네 1인 카페 사례에서는 소상공인 시설 개선 공고의 업력 기준과 카페 업종 포함 여부를 공고문에서 직접 찾아 지원 가능 여부를 확인합니다.",
        "가상 수원 1인 식당 사례에서는 직원 3명 이상 소매업 대상 공고에서 업종과 상시 근로자 수 조건을 대조해 제외 근거를 스스로 정리합니다.",
        "가상 1인 미용실 사례에서는 지역 생활밀착형 지원 공고의 사업장 소재지 조건과 대표자 1인 운영 기준을 확인해 신청 대상인지 판단합니다.",
        "가상 소규모 꽃집 사례에서는 소상공인 판로개척 지원 공고의 업종 코드 요건과 최근 연매출 상한 기준을 확인해 신청 대상인지 판단합니다.",
        "가상 동네 베이커리 사례에서는 외식업 시설개선 지원 공고의 영업신고증 보유 여부와 상시근로자 수 기준을 확인해 신청 대상인지 판단합니다.",
        "가상 1인 공방 사례에서는 제조업과 서비스업 구분 기준 및 타 지원사업 중복 수혜 제한 조항을 확인해 우선 검토할 공고를 선별합니다."
      ],
      "steps": [
        "가상 사업 조건을 기준으로 지원사업 공고문에서 대상 업종, 인원, 지역, 제외 조건을 직접 찾아 지원 가능 여부를 근거와 함께 정리합니다.",
        "가게의 현재 과제와 실행 계획, 필요한 항목을 사업계획서 한 장 분량으로 압축해 초안을 작성하고 빠진 정보를 점검합니다.",
        "정기적으로 반복하는 요청을 예약 실행해 보고 원할 때 중지하는 절차를 연습합니다. 예약 기능을 지원하지 않는 계정은 수동으로 같은 순서를 실습합니다.",
        "실제 고객정보가 없는 가상 주간 주문표에서 품목별 수량과 단가, 주간 합계의 오류를 찾아내고 다시 검산하는 흐름을 연습합니다."
      ],
      "one": "지원사업 공고 선별 한 가지에 집중해 체험해 보실 수 있는 1회반을 추천합니다. 네 번 열리는 화요일 수업 중 하루 14시부터 17시까지 실시간 온라인으로 참여하시며 한 분당 한 과정만 사전 신청하실 수 있습니다.",
      "three": "지원사업 공고 선별과 사업계획서 한 장, 반복 업무 예약과 중지, 가상 주간 주문표 검산까지 네 가지를 모두 다루는 3회반을 추천합니다. 화요일 14시부터 17시까지 실시간 온라인으로 첫 번째와 두 번째 수업에 모두 참석한 뒤, 세 번째 수업은 조별로 다른 화요일에 하루 참여합니다.",
      "custom": "이번 무료 사장님 실습 주제와 다르거나 별도 맞춤 과정이 필요하신 경우 2월 이후 별도로 운영하는 맞춤 출강 10개 주제 안내 대상에 해당합니다. 이 무료 실습과는 별개 과정이며 사전 동의 없이 일정이나 공지를 확약하지 않습니다.",
      "hold": "현재 실제 운영 중인 1인 사업자 조건이나 일정, 노트북과 본인 AI 계정 준비, 참관 및 7일과 14일 후 회신 조건을 모두 맞추기 어려우시다면 이번 신청은 보류하시길 권합니다. 여건이 준비되었을 때 다시 검토해 주십시오."
    },
    "cautions": [
      "사장님 실습은 실제 운영 중인 1인 사업자 18명을 대상으로 하며 지금은 마감 없이 사전 신청을 받습니다.",
      "수업료는 0원이며 별도 구매나 광고 동의 조건은 없습니다.",
      "실시간 온라인 실습을 위해 노트북과 본인 AI 계정을 준비해 주셔야 하며, 유료 AI 가입 조건은 없고 예약 기능을 지원하지 않는 계정은 수동으로 연습합니다.",
      "실습 중에는 실제 고객정보를 사용하실 수 없으며 수업 참관에 동의해 주셔야 합니다.",
      "수업 뒤 적용 확인 회신도 필수이며, 3회반은 1회차와 3회차 종료 후 각각 7일과 14일 뒤에, 1회반은 수업 종료 후 7일과 14일 뒤에 회신해 주셔야 합니다.",
      "한 분당 한 과정만 신청 가능하고 사전 신청만으로 참석이 확정되지는 않으며, 날짜가 정해지면 최종 일정과 개강 여부를 개별 이메일로 안내해 드립니다.",
      "이 실습은 2월 이후 별도로 진행하는 맞춤 출강 10개 주제와는 다른 과정이며 동의 전에 공지나 일정을 확약하지 않습니다."
    ]
  };
  const M = C.micro;
  const d = document;
  // 마감 시각은 신청서의 data-close 값 한곳에서 읽는다. 비어 있으면 NaN이라 마감으로 보지 않는다.
  const closeAt = function (name) {
    const apply = d.getElementById('apply');
    return Date.parse(apply && apply.getAttribute('data-close-' + name) || '');
  };
  const CLOSE = { instructor: closeAt('instructor'), owner: closeAt('owner') };
  const syncers = [];
  const resets = [];
  let touched = false;
  let switching = false;
  let timer = null;

  function el(tag, attrs, text) {
    const n = d.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function list(items) {
    const ul = el('ul');
    items.forEach(function (item) {
      const li = el('li');
      if (Array.isArray(item)) li.append(el('strong', null, item[0]), d.createTextNode(item[1]));
      else li.textContent = item;
      ul.appendChild(li);
    });
    return ul;
  }

  function question(name, text) {
    const box = el('fieldset', { class: 'pr-q', id: name });
    const row = el('div', { class: 'pr-answers' });
    ['yes', 'no'].forEach(function (v) {
      const label = el('label', { for: name + '-' + v });
      label.append(el('input', { type: 'radio', id: name + '-' + v, name: name, value: v, autocomplete: 'off' }), el('span', null, M[v]));
      row.appendChild(label);
    });
    box.append(el('legend', null, text), row);
    return {
      box: box,
      text: text,
      first: row.querySelector('input'),
      value: function () {
        const picked = row.querySelector('input:checked');
        return picked ? picked.value : '';
      }
    };
  }

  function picker(id, text, options) {
    const box = el('div', { class: 'field' });
    const select = el('select', { id: id, autocomplete: 'off' });
    select.appendChild(el('option', { value: '' }, M.select));
    options.forEach(function (o) { select.appendChild(el('option', { value: o[0] }, o[1])); });
    box.append(el('label', { for: id }, text), select);
    return { box: box, first: select, value: function () { return select.value; } };
  }

  function formIsEmpty() {
    const form = d.getElementById('apply');
    if (!form || touched) return false;
    return Array.from(form.querySelectorAll('input, select, textarea')).every(function (n) {
      if (n.type === 'hidden' || n.id === 'source-pick') return true;
      if (n.type === 'checkbox' || n.type === 'radio') return !n.checked;
      return n.value === '';
    });
  }

  function goApply(e, course) {
    if (Date.now() >= CLOSE[course === 'instructor' ? 'instructor' : 'owner']) {
      e.preventDefault();
      syncDeadlines();
      return;
    }
    if (e.button !== 0 || e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return;
    // 일반 클릭은 다시 불러오지 않고 이 페이지의 신청서로만 옮긴다.
    e.preventDefault();
    const radio = d.getElementById('pick-' + course);
    if (radio && !radio.checked && !radio.disabled && formIsEmpty()) {
      switching = true;
      radio.checked = true;
      radio.dispatchEvent(new Event('change', { bubbles: true }));
      switching = false;
    }
    if (location.hash !== '#apply-start') location.hash = 'apply-start';
    else {
      const target = d.getElementById('apply-start');
      if (target) target.scrollIntoView({ block: 'start' });
    }
    const heading = d.getElementById('apply-heading');
    if (heading) {
      setTimeout(function () {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      }, 0);
    }
  }

  // 새 탭이나 링크 복사에서도 추천 과정이 고정되도록 과정과 유입 값만 주소에 남긴다.
  function applyHref(course) {
    const q = new URLSearchParams();
    q.set('course', course);
    try {
      const now = new URLSearchParams(location.search);
      ['via', 'from'].forEach(function (k) {
        now.getAll(k).forEach(function (v) { q.append(k, v); });
      });
    } catch (err) {}
    return '?' + q.toString() + '#apply-start';
  }

  // 신청 버튼 자리는 마감 시각이 지나면 안내 문구로 바뀐다.
  function applySlot(course, label) {
    const slot = el('div', { class: 'pr-apply' });
    const link = el('a', { href: applyHref(course), class: 'od-cta', 'data-course': course }, label);
    link.addEventListener('click', function (e) { goApply(e, course); });
    slot.append(link, el('p', null, M.change));
    return slot;
  }

  function buildCheck(opt) {
    const body = d.getElementById(opt.id + '-body');
    const note = el('p', { class: 'status-box', hidden: '' }, M.late);
    const error = el('p', { class: 'pr-error', id: opt.id + '-error', role: 'alert' });
    const actions = el('div', { class: 'pr-actions' });
    const show = el('button', { type: 'button', class: 'od-btn', id: opt.id + '-show' }, opt.button);
    const again = el('button', { type: 'button', class: 'od-btn', id: opt.id + '-reset' }, M.reset);
    const result = el('div', { class: 'pr-result', id: opt.id + '-result', role: 'region', 'aria-labelledby': opt.id + '-result-title', hidden: '' });
    const controls = el('div', { class: 'pr-controls' });
    controls.append.apply(controls, opt.nodes);
    actions.append(show, again);
    body.replaceChildren(note, el('p', null, M.diagnosis), el('p', null, M.privacy), controls, error, actions, result);

    let checked = false;

    function clearMarks() {
      error.textContent = '';
      opt.fields.forEach(function (f) {
        f.box.removeAttribute('data-missing');
        f.first.removeAttribute('aria-invalid');
        f.first.removeAttribute('aria-describedby');
      });
    }

    function clearResult() {
      result.hidden = true;
      result.replaceChildren();
    }

    // 지금 고를 문항 가운데 빈 것만 다시 표시한다. 선택에서 빠진 문항의 표시는 지운다.
    function markMissing() {
      clearMarks();
      const missing = opt.required().filter(function (f) { return !f.value(); });
      if (!missing.length) {
        checked = false;
        return missing;
      }
      missing.forEach(function (f) {
        f.box.setAttribute('data-missing', '');
        f.first.setAttribute('aria-invalid', 'true');
        f.first.setAttribute('aria-describedby', error.id);
      });
      const picks = missing.filter(function (f) { return f.first.tagName === 'SELECT'; }).length;
      error.textContent = !picks ? M.incomplete : (picks === missing.length ? M.pickMissing : M.bothMissing);
      return missing;
    }

    function reset() {
      controls.querySelectorAll('input').forEach(function (n) { n.checked = false; });
      controls.querySelectorAll('select').forEach(function (n) { n.value = ''; });
      checked = false;
      clearMarks();
      clearResult();
      if (opt.onChange) opt.onChange();
    }

    controls.addEventListener('change', function () {
      clearResult();
      if (opt.onChange) opt.onChange();
      // 결과를 한 번 요청한 뒤에만 빈 문항을 다시 짚고, 처음에는 미리 지적하지 않는다.
      if (checked) markMissing();
      else clearMarks();
    });

    show.addEventListener('click', function () {
      clearResult();
      checked = true;
      const missing = markMissing();
      if (missing.length) {
        missing[0].first.focus();
        return;
      }
      const made = opt.result();
      const title = el('h3', { id: opt.id + '-result-title', tabindex: '-1' }, made.title);
      result.replaceChildren.apply(result, [title].concat(made.nodes));
      result.hidden = false;
      syncDeadlines();
      title.focus();
    });

    again.addEventListener('click', function () {
      reset();
      opt.fields[0].first.focus();
    });

    resets.push(reset);
    syncers.push(function (now) {
      const closed = now >= CLOSE[opt.deadline];
      note.hidden = !closed;
      const slot = result.querySelector('.pr-apply');
      if (!closed || !slot || !slot.querySelector('a')) return;
      const focused = slot.contains(d.activeElement);
      slot.replaceChildren(el('p', null, M.late));
      if (focused) result.querySelector('h3').focus();
    });
  }

  function buildTeacher() {
    const qs = C.questions.map(function (text, i) { return question('pr-t' + (i + 1), (i + 1) + '. ' + text); });
    const boxes = qs.map(function (q) { return q.box; });

    function advice(from, to) {
      const items = [];
      for (let i = from; i < to; i++) {
        if (qs[i].value() === 'no') items.push([qs[i].text, C.advice[i]]);
      }
      return items;
    }

    buildCheck({
      id: 'teacher-check',
      deadline: 'instructor',
      button: M.summary,
      fields: qs,
      nodes: [el('h3', null, M.conditions)].concat(boxes.slice(0, 6), [el('h3', { class: 'pr-group' }, M.learning)], boxes.slice(6)),
      required: function () { return qs; },
      result: function () {
        const prep = advice(0, 6);
        const learn = advice(6, 10);
        const nodes = [el('h4', null, M.conditions), el('p', null, prep.length ? M.notyet : M.ready)];
        if (prep.length) nodes.push(list(prep));
        if (learn.length) nodes.push(el('h4', null, M.learning), el('p', null, M.practice), list(learn));
        if (!prep.length) nodes.push(applySlot('instructor', M.applyT));
        return { title: M.summary, nodes: nodes };
      }
    });
  }

  function buildOwner() {
    const O = C.owner;
    const shop = picker('pr-shop', M.sector, O.shops.map(function (s, i) { return [String(i), s]; }));
    const job = picker('pr-job', M.task, O.jobs.map(function (s, i) { return [String(i), s]; }).concat([['custom', M.another]]));
    const working = question('pr-working', M.working);
    const willing = question('pr-willing', M.willing);
    const first = question('pr-first', M.firstTime);
    const one = question('pr-one', M.available1);
    const three = question('pr-three', M.available3);
    const qs = [working, willing, first, one, three];
    const group = el('div');
    group.append.apply(group, qs.map(function (q) { return q.box; }));

    function yes(q) { return q.value() === 'yes'; }

    function choose() {
      if (!yes(working) || !yes(willing)) return 'hold';
      if (job.value() === '0' && yes(first) && yes(one)) return 'owner1';
      return yes(three) ? 'owner3' : 'hold';
    }

    buildCheck({
      id: 'owner-check',
      deadline: 'owner',
      button: M.recommend,
      fields: [shop, job].concat(qs),
      nodes: [shop.box, job.box, group],
      onChange: function () { group.hidden = job.value() === 'custom'; },
      required: function () { return job.value() === 'custom' ? [job] : [shop, job].concat(qs); },
      result: function () {
        if (job.value() === 'custom') {
          const more = el('p');
          more.appendChild(el('a', { href: '/ai/owners/', target: '_blank', rel: 'noopener noreferrer' }, M.more + ' (새 창)'));
          return { title: M.another, nodes: [el('p', null, O.custom), more] };
        }
        const pick = choose();
        const grants = job.value() === '0';
        const nodes = [];
        if (pick === 'hold') {
          nodes.push(el('p', null, O.hold));
          if (!grants && !yes(three)) nodes.push(el('p', null, M.new));
          const relevant = grants ? qs : [working, willing, three];
          nodes.push(list(relevant.filter(function (q) { return !yes(q); }).map(function (q) { return [M.no, q.text]; })));
        } else {
          nodes.push(el('p', null, pick === 'owner1' ? O.one : O.three));
        }
        nodes.push(
          el('h4', null, O.jobs[Number(job.value())]),
          el('p', null, O.steps[Number(job.value())]),
          el('h4', null, M.example),
          el('p', null, O.examples[Number(shop.value())])
        );
        const trial = el('p');
        trial.appendChild(el('a', { href: '#trial' }, M.tryFirst));
        nodes.push(trial);
        if (pick !== 'hold') {
          nodes.push(el('h4', null, M.summary), list(C.cautions), applySlot(pick, pick === 'owner1' ? M.apply1 : M.apply3));
        }
        return { title: pick === 'hold' ? M.summary : (pick === 'owner1' ? '사장님 1회반' : '사장님 3회반'), nodes: nodes };
      }
    });
  }

  function syncDeadlines() {
    const now = Date.now();
    syncers.forEach(function (fn) { fn(now); });
    clearTimeout(timer);
    const next = [CLOSE.instructor, CLOSE.owner].find(function (t) { return t > now; });
    if (next) timer = setTimeout(syncDeadlines, Math.min(next - now + 50, 2147483000));
  }

  function reveal(hash) {
    if (['#mentor', '#teacher-check', '#owner-check'].indexOf(hash) < 0) return;
    const sec = d.querySelector(hash);
    const box = sec.querySelector('details[data-pr-open]');
    if (box) box.open = true;
    requestAnimationFrame(function () {
      sec.scrollIntoView({ block: 'start' });
      sec.querySelector('h2').focus({ preventScroll: true });
    });
  }

  function init() {
    if (!d.getElementById('teacher-check-body') || !d.getElementById('owner-check-body')) return;
    buildTeacher();
    buildOwner();
    d.querySelectorAll('[data-pr-ready]').forEach(function (n) { n.hidden = false; });

    const wrap = d.getElementById('apply-wrap');
    if (wrap) {
      ['input', 'change'].forEach(function (type) {
        wrap.addEventListener(type, function () { if (!switching) touched = true; });
      });
    }

    d.addEventListener('click', function (e) {
      if (e.button !== 0 || e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return;
      const link = e.target.closest('a[href^="#"]');
      // 주소가 이미 같으면 hashchange가 나지 않으므로 여기서 다시 연다.
      if (link && link.hash === location.hash) reveal(link.hash);
    });
    window.addEventListener('hashchange', function () { reveal(location.hash); });
    window.addEventListener('focus', syncDeadlines);
    d.addEventListener('visibilitychange', function () { if (!d.hidden) syncDeadlines(); });
    window.addEventListener('pageshow', function (e) {
      if (e.persisted) {
        touched = false;
        resets.forEach(function (fn) { fn(); });
      }
      syncDeadlines();
    });
    syncDeadlines();
    reveal(location.hash);
  }

  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', init);
  else init();
})();
