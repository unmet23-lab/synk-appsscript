// 수업 전후 4단계(D-7, D-1, D+1, D+14) 안내 메일. 제목과 첫 문장은 「내일」 · 「어제」 대신 강의일(절대 날짜)로 쓴다(언제 보내도 틀리지 않게).
// 받는 사람은 교육 담당자이고, 수강생께 전할 부분을 따로 묶는다.
import {
  lectureById, detailFor, parsePeople, nameOf, isSchoolContext, studentsOnly, audienceLabel, durationLabel,
  AUDIENCE_IDS, DURATION_IDS, AFTERCARE_POLICY, LINKS, addDays, isYmd,
} from './catalog.mjs';
import { esc } from './html-pdf.mjs';

export const STAGES = Object.freeze([
  { stage: 'D-7', offsetDays: -7, column: 'sent_d7' },
  { stage: 'D-1', offsetDays: -1, column: 'sent_d1' },
  { stage: 'D+1', offsetDays: 1, column: 'sent_d1_followup' },
  { stage: 'D+14', offsetDays: 14, column: 'sent_d14' },
]);

const LINK_PENDING = '(링크는 따로 보내 드립니다)';

// D-1 학교 안내. 학생이 직접 만드는 시범 수업(pilot)은 학교가 준비한 계정으로 실습하고,
// 그 밖의 학교 수업(literacy 등)은 학생 계정 없이 강사 화면과 활동지로 한다.
export const SCHOOL_D1_DIRECT = '학생은 학교 관리 계정이나 나이 조건을 확인한 계정으로 직접 실습합니다(주최 측 확인에 적힌 계정과 기기). 만 14세 미만 학생은 AI를 직접 쓰지 않고 강사 시연과 활동지로 함께합니다.';
export const SCHOOL_D1_NO_ACCOUNT = '학생은 개인 계정 없이 강사 화면과 활동지로 진행합니다. 만 14세 미만 학생은 AI를 직접 쓰지 않습니다.';
export const schoolD1Line = (lecture) => (studentsOnly(lecture) ? SCHOOL_D1_DIRECT : SCHOOL_D1_NO_ACCOUNT);
const clean = (v, max = 80) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const safeUrl = (u) => (/^https:\/\/[^\s<>"']+$/i.test(String(u ?? '').trim()) ? String(u).trim() : '');

function toHtml(text) {
  return `<div style="font-family:'Apple SD Gothic Neo','Malgun Gothic',sans-serif;font-size:15px;line-height:1.7;color:#10131a">${
    text.split('\n\n').map((para) => `<p>${esc(para).replace(/\n/g, '<br>').replace(/(https:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')}</p>`).join('')
  }</div>`;
}

export function buildLifecycleEmails({
  org, contact = '', lectureId, date, people = null, audience, duration, formUrls = {},
  senderName = 'SYNK SHIFT 유호', senderEmail = '', isSample = false,
} = {}) {
  const lecture = lectureById(lectureId);
  const orgName = clean(org, 60);
  if (!orgName) throw new Error('org(기관 이름)는 꼭 넣어야 합니다.');
  if (!isYmd(date)) throw new Error(`date(강의일)는 YYYY-MM-DD 형식의 실제 날짜여야 합니다: ${String(date ?? '')}`);
  const aud = audience ?? lecture.audiences[0];
  if (!AUDIENCE_IDS.includes(aud)) throw new Error(`audience는 ${AUDIENCE_IDS.join('|')} 중 하나여야 합니다: ${aud}`);
  const dur = duration ?? lecture.durations[0];
  if (!DURATION_IDS.includes(dur)) throw new Error(`duration은 ${DURATION_IDS.join('|')} 중 하나여야 합니다: ${dur}`);
  const n = parsePeople(people);
  const detail = detailFor(lecture, { headcount: n });
  const school = isSchoolContext(lecture, aud);
  const urls = { intake: safeUrl(formUrls.intake), review: safeUrl(formUrls.review), followup: safeUrl(formUrls.followup) };
  const who = clean(contact, 30);
  const hello = `${orgName} ${who ? `${who} 담당자님` : '교육 담당자님'}, 안녕하세요. SYNK SHIFT입니다.`;
  const sign = [`${clean(senderName, 40) || 'SYNK SHIFT'}`, clean(senderEmail, 80), LINKS.lectures].filter(Boolean).join('\n');
  const tagged = (s) => (isSample ? `[가상 예시] ${s}` : s);
  const head = isSample ? '※ 가상 예시 메일입니다. 실제 기관에 보내지 않습니다.\n\n' : '';
  const name = nameOf(lecture);
  const facts = `과정: ${name}\n강의일: ${date}\n대상: ${audienceLabel(aud, 'long')} · 길이: ${durationLabel(dur)}${n ? ` · 인원: ${n}명` : ''}`;
  const attendeeBring = detail.isDemo || !detail.attendeePrepare.length ? '따로 준비할 것이 없습니다.' : detail.attendeePrepare.map((x) => `- ${x}`).join('\n');
  const modeLine = detail.isDemo ? `\n${detail.modeNote}` : '';
  const qna = school ? AFTERCARE_POLICY.qnaSchool : AFTERCARE_POLICY.qna;

  const bodies = {
    'D-7': {
      subject: `[SYNK SHIFT] ${orgName} ${date} ${name} 사전 안내와 환경 점검 부탁`,
      text: [hello, `${date} 수업 준비를 위해 미리 확인할 것을 정리해 보내 드립니다.`, facts + modeLine,
        `주최 측에서 준비해 주실 것\n${detail.hostPrepare.map((x) => `- ${x}`).join('\n')}`,
        `수강생께 전해 주실 사전 환경 점검(2분)\n${urls.intake || LINK_PENDING}\n기기, AI 계정, 가장 귀찮은 반복 업무를 물어 실습 예시를 ${orgName}에 맞춥니다. 이름과 연락처는 묻지 않습니다.`,
        `수업에서 지키는 선\n${detail.boundaries.map((x) => `- ${x}`).join('\n')}`,
        '사내에서 막힌 AI 도구가 있거나 보안 기준이 있으면 회신으로 알려 주세요. 그 기준에 맞춰 진행합니다.', sign],
    },
    'D-1': {
      subject: `[SYNK SHIFT] ${date} ${name} 수업 준비물 안내`,
      text: [hello, `${date} 수업 전에 마지막으로 확인할 것입니다.`, facts + modeLine,
        `수강생께 전해 주실 준비물\n${attendeeBring}`,
        `주최 측 확인\n${detail.hostPrepare.map((x) => `- ${x}`).join('\n')}`,
        school ? schoolD1Line(lecture)
          : '고객 개인정보, 공개 전 계약·재무 자료, 사내 비밀은 실습에 쓰지 않습니다. 실습은 강사가 준비한 가상 연습 자료로 합니다.',
        sign],
    },
    'D+1': {
      subject: `[SYNK SHIFT] ${date} 수업 고맙습니다. 3문항 후기 부탁드립니다`,
      text: [hello, `${date} ${name} 수업에 함께해 주셔서 고맙습니다.`,
        `수강생께 전해 주실 3문항 후기(1분)\n${urls.review || LINK_PENDING}\n① 처음에 걱정했던 것 ② 직접 만든 결과물 ③ 가장 도움이 된 진행을 묻습니다.`,
        '후기 공개는 고르신 대로만 합니다. 「비공개」는 강사만 보고, 「익명 공개」는 직무만, 「이름 공개」는 적어 주신 이름으로 싣습니다. 고르지 않으면 비공개로 둡니다.',
        `${qna} 수업 뒤 ${AFTERCARE_POLICY.qnaDays}일까지입니다.`, sign],
    },
    'D+14': {
      subject: `[SYNK SHIFT] ${date} 수업 현업 적용도 1분 체크`,
      text: [hello, `${date} 수업 뒤 실제 업무에 써 보셨는지 1분만 확인 부탁드립니다.`,
        `수강생께 전해 주실 링크\n- 1분 적용도 체크: ${urls.followup || LINK_PENDING}\n- 업무 하나 시간 기록: ${LINKS.oneTask}`,
        '맡긴 업무, AI 전과 후에 걸린 분, 일주일에 몇 번 하는지, 지금도 쓰는지, 막힌 점을 묻습니다. 모인 응답만으로 1페이지 보고서를 만들어 보내 드리고, 응답하지 않은 분의 결과는 추정해 넣지 않습니다.',
        `${qna} 막힌 점이 있으면 회신으로 알려 주세요.`, sign],
    },
  };

  const emails = STAGES.map(({ stage, offsetDays, column }) => {
    const b = bodies[stage];
    const text = head + b.text.join('\n\n');
    return { stage, offsetDays, column, sendDate: addDays(date, offsetDays), subject: tagged(b.subject), text, html: toHtml(text) };
  });
  return { isSample, org: orgName, lectureId: lecture.id, lectureName: name, date, isDemo: detail.isDemo, school, emails };
}
