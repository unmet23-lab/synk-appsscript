// 체험 모드 생성기: 외부 네트워크 없이 같은 입력이면 언제나 같은 결과를 낸다.
// - 2막 A/B 시안 3라운드(1R 말투, 2R 밀도, 3R 트레이드오프)와 5축 점수
// - 4막 블라인드 증명용 새 검증 과제와 일반 답 대 지니 답 쌍(같은 사실, 같은 자리표시자)
// - /api/refine용 한 줄 정정 파서(여러 절, 방향어와 부정어를 읽는다)
// 정본: docs/지니/설계_v1.md §2-3, §3-1.

import {
  AXES, DOMAINS, REJECT_TAGS, buildTradeoffPairSpec, charCount, clipExcerpt,
} from '../../../packages/genie/src/index.mjs';

export const AB_MIN = 160;
export const AB_MAX = 220;
const TOPIC_MAX = 20;
/** 주제를 문장에 넣기 어색할 때 대신 쓰는 말. */
export const TOPIC_FALLBACK = '이 일';

// ─── 글 도구 ────────────────────────────────────────────────────────

function oneLine(value) {
  return String(value ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
}

function hash32(text) {
  let h = 0x811c9dc5;
  const s = String(text);
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

function lastChar(word) {
  return String(word).trim().replace(/[\])」』"'.,!?…\s]+$/u, '').slice(-1);
}

function hasBatchim(word) {
  const ch = lastChar(word);
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 !== 0;
  if (/[0-9]/.test(ch)) return '013678'.includes(ch);
  return false;
}

/** 받침이 ㄹ인가(숫자 1·7·8은 일·칠·팔이라 ㄹ로 읽는다). */
function endsWithRieul(word) {
  const ch = lastChar(word);
  if (/[178]/.test(ch)) return true;
  const code = ch.charCodeAt(0);
  return code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 === 8;
}

/** 받침에 맞는 조사. pair는 '은/는', '이/가', '을/를', '과/와', '으로/로'. */
export function josa(word, pair) {
  const [withB, withoutB] = pair.split('/');
  if (pair === '으로/로') return hasBatchim(word) && !endsWithRieul(word) ? withB : withoutB;
  return hasBatchim(word) ? withB : withoutB;
}

/** 주제를 문장 안에 넣기 좋게 낱말 경계에서 줄인다(말줄임표 없이). */
export function shortTopic(topic, max = TOPIC_MAX) {
  const text = oneLine(topic).replace(/[「」『』"]/g, '');
  if (!text) return TOPIC_FALLBACK;
  const chars = [...text];
  if (chars.length <= max) return text;
  const head = chars.slice(0, max).join('');
  const cut = head.lastIndexOf(' ');
  return (cut >= 6 ? head.slice(0, cut) : head).trim();
}

const REQUEST_TAIL = /\s*(?:을|를)?\s*(?:좀\s*)?(?:써|짜|만들어|정리해|알려|세워|잡아|도와|봐|해)\s*(?:줘요|줘|주세요|주실래요|줄래)$/u;
const GERUND_TAIL = /\s+(?:쓰기|정리|정리하기|잡기|세우기|만들기|짜기|하기|작성|작성하기)$/u;
/** 명사구가 아니라 문장으로 끝난 입력(「정리함」「막막해요」「하고 싶다」). */
const SENTENCE_END = /(?:습니다|니다|어요|아요|해요|에요|예요|네요|죠|해|함|됨|싶다|한다|된다|있다|없다|같다|좋다|렵다|겠다|했다|였다|줘)$/u;
const ODD_CHARS = /[^가-힣A-Za-z0-9\s+%·.,()-]/u;

/**
 * 주제를 문장 속 명사구로 다듬는다. 끝 문장부호, 「~써 줘」 같은 요청 꼬리, 「쓰기·정리·세우기」 같은
 * 동명사 꼬리를 떼고, 그래도 어색하거나 길면 「이 일」로 받는다.
 */
export function topicPhrase(topic, max = TOPIC_MAX) {
  let t = oneLine(topic).replace(/[「」『』"'“”‘’]/g, '').replace(/[?!.。…~,]+$/u, '').trim();
  t = t.replace(REQUEST_TAIL, '').trim();
  for (let i = 0; i < 2; i += 1) t = t.replace(GERUND_TAIL, '').trim();
  t = t.replace(/[?!.。…~,]+$/u, '').trim();
  if (!t) return TOPIC_FALLBACK;
  if ([...t].length > max) return TOPIC_FALLBACK;
  if (ODD_CHARS.test(t)) return TOPIC_FALLBACK;
  if (SENTENCE_END.test(t)) return TOPIC_FALLBACK;
  return t;
}

/** 템플릿의 {T}, {T은/는} 같은 자리를 주제로 채운다. */
function fill(template, topic) {
  return template.replace(/\{T(?:([^}]+))?\}/g, (_, pair) => `${topic}${pair ? josa(topic, pair) : ''}`);
}

// ─── 2막 A/B 시안 템플릿 ────────────────────────────────────────────
// 라운드마다 다루는 장면이 다르다(1R 어디서 시작할지, 2R 초안 짜기, 3R 마무리 점검).
// 한 라운드 안에서 두 시안은 같은 사실과 같은 행동 단계를 담고, 대비하는 축만 다르다.
// 본문은 말투에 맞춰 합니다체(d)와 해요체(w) 두 꼴을 둔다. 따뜻한 글은 처음부터 끝까지 해요체다.

const T = Object.freeze({
  work: {
    1: {
      open: {
        directness: '결론부터 말할게요. {T은/는} 목적 한 줄부터 정하면 풀립니다.',
        warmth: '{T을/를} 앞에 두고 막막하셨죠. 처음엔 누구나 그래요. 목적 한 줄부터 같이 정해 봐요.',
      },
      body: {
        d: '이 글을 읽을 사람이 누구인지, 다 읽고 나서 무엇을 하길 바라는지 한 문장으로 적으면 나머지 순서가 따라옵니다.',
        w: '이 글을 읽을 사람이 누구인지, 다 읽고 나서 무엇을 하길 바라는지 한 문장으로 적어 보면 나머지 순서가 따라와요.',
      },
      close: {
        directness: '오늘은 이 한 줄만 정하고 바로 다음 단계로 넘어가세요.',
        warmth: '오늘은 이 한 줄만 정해 두면 돼요. 그다음은 한결 가벼워질 거예요.',
      },
    },
    2: {
      open: {
        directness: '{T을/를} 위한 초안은 고민하지 말고 이 순서로 짜면 됩니다.',
        warmth: '처음 쓰는 초안은 엉성해도 괜찮아요. {T을/를} 위한 초안도 이 순서로 차근차근 채우면 돼요.',
      },
      evidence: {
        d: '첫 문단에는 누가, 언제, 무엇을 하는지 세 가지를 넣고 숫자 하나를 꼭 붙이세요. 예를 들어 「참가 기업 120곳」처럼 구체적인 숫자 하나가 긴 꾸밈말 세 줄보다 힘이 셉니다.',
        w: '첫 문단에는 누가, 언제, 무엇을 하는지 세 가지를 넣고 숫자 하나를 붙여 보세요. 예를 들어 「참가 기업 120곳」처럼 구체적인 숫자 하나가 긴 꾸밈말 세 줄보다 힘이 세요.',
      },
      conciseness: {
        d: '첫 줄에 핵심, 둘째 줄에 근거, 셋째 줄에 다음 할 일. 세 줄에 들지 않는 문장은 지워도 됩니다.',
        w: '첫 줄에 핵심, 둘째 줄에 근거, 셋째 줄에 다음 할 일. 세 줄에 들지 않는 문장은 지워도 괜찮아요.',
      },
      close: {
        directness: '이 틀대로 오늘 바로 써 보세요. 고치는 건 다 쓴 다음입니다.',
        warmth: '쓰다가 막히면 그 자리에서 잠깐 쉬어 가도 괜찮아요.',
      },
    },
    3: {
      open: {
        directness: '{T을/를} 마무리할 때는 결론이 첫 문장에 있는지부터 확인하세요.',
        warmth: '{T을/를} 여기까지 끌고 오느라 애쓰셨어요. 마무리할 때는 결론이 첫 문장에 있는지부터 같이 볼게요.',
      },
      evidence: {
        d: '이어서 읽는 사람이 3초 안에 요점을 말할 수 있는지, 숫자와 날짜가 원래 자료와 맞는지 확인하세요. 예를 들어 동료 한 명에게 30초만 읽혀 보면 빈 곳이 바로 보입니다.',
        w: '이어서 읽는 사람이 3초 안에 요점을 말할 수 있는지, 숫자와 날짜가 원래 자료와 맞는지 살펴봐요. 예를 들어 동료 한 명에게 30초만 읽혀 보면 빈 곳이 바로 보여요.',
      },
      conciseness: {
        d: '그다음엔 빼도 뜻이 통하는 문장이 남아 있는지만 확인하세요.',
        w: '그다음엔 빼도 뜻이 통하는 문장이 남아 있는지만 같이 살펴봐요.',
      },
      close: {
        directness: '기준에 안 맞는 문장은 과감히 빼세요.',
        warmth: '지금 모습으로도 잘 전해질 거예요. 걸리는 문장만 살짝 덜어 내요.',
      },
    },
  },
  creative: {
    1: {
      open: {
        directness: '결론부터 말하면, {T은/는} 첫 문장 하나로 승부가 납니다.',
        warmth: '{T을/를} 붙잡고 빈 화면만 보고 계셨다면 답답하셨겠어요. 쓰는 사람이라면 다 아는 마음이에요. 첫 문장 하나부터 같이 잡아 봐요.',
      },
      body: {
        d: '먼저 이 글을 읽을 한 사람을 정하고, 그 사람이 마지막 줄에서 느꼈으면 하는 감정 하나를 적어 두세요. 첫 장면은 그 감정에서 거꾸로 고르면 됩니다.',
        w: '먼저 이 글을 읽을 한 사람을 정하고, 그 사람이 마지막 줄에서 느꼈으면 하는 감정 하나를 적어 봐요. 첫 장면은 그 감정에서 거꾸로 골라도 돼요.',
      },
      close: {
        directness: '오늘은 첫 문장만 세 가지 버전으로 써 보세요.',
        warmth: '오늘은 첫 문장을 세 가지 버전으로 가볍게 써 보는 걸로 충분해요.',
      },
    },
    2: {
      open: {
        directness: '{T을/를} 위한 초안은 고민하지 말고 이 순서로 쓰면 됩니다.',
        warmth: '첫 초안은 아무에게도 보여 주지 않는 글이라 생각하면 마음이 편해요. {T을/를} 위한 초안도 이 순서로 시작해 봐요.',
      },
      evidence: {
        d: '첫 장면에는 소리 하나, 냄새 하나, 인물의 행동 하나를 넣으세요. 예를 들어 「젖은 우산을 세 번 털었다」처럼 구체적인 동작 하나가 감정 형용사 다섯 개보다 많이 전합니다.',
        w: '첫 장면에는 소리 하나, 냄새 하나, 인물의 행동 하나를 넣어 봐요. 예를 들어 「젖은 우산을 세 번 털었다」처럼 구체적인 동작 하나가 감정 형용사 다섯 개보다 많이 전해요.',
      },
      conciseness: {
        d: '장면 하나, 인물 하나, 인물이 바라는 것 하나. 이 셋만 정하고 바로 쓰세요.',
        w: '장면 하나, 인물 하나, 인물이 바라는 것 하나. 이 셋만 정하고 바로 써 봐요.',
      },
      close: {
        directness: '고치는 건 끝까지 다 쓴 다음입니다.',
        warmth: '쓰다가 막혀도 괜찮아요. 거기까지 쓴 것만으로도 잘한 거예요.',
      },
    },
    3: {
      open: {
        directness: '{T을/를} 다듬을 때는 첫 문장과 마지막 문장부터 확인하세요.',
        warmth: '{T을/를} 여기까지 써 오느라 애쓰셨어요. 다듬을 때는 첫 문장과 마지막 문장부터 같이 봐요.',
      },
      evidence: {
        d: '소리 내어 한 번 읽으면서 숨이 막히는 문장에 표시하고, 같은 낱말이 세 번 넘게 나오는지 세어 보세요. 예를 들어 「그리고」가 한 문단에 네 번이면 그 자리에서 글이 늘어집니다.',
        w: '소리 내어 한 번 읽으면서 숨이 막히는 문장에 표시하고, 같은 낱말이 세 번 넘게 나오는지 세어 봐요. 예를 들어 「그리고」가 한 문단에 네 번이면 그 자리에서 글이 늘어져요.',
      },
      conciseness: {
        d: '그다음엔 빼도 뜻이 통하는 문장이 남아 있는지만 확인하세요.',
        w: '그다음엔 빼도 뜻이 통하는 문장이 남아 있는지만 같이 살펴봐요.',
      },
      close: {
        directness: '둘 중 하나라도 약하면 그 문장부터 다시 쓰세요.',
        warmth: '지금 모습으로도 이미 당신다운 글이에요.',
      },
    },
  },
  growth: {
    1: {
      open: {
        directness: '결론부터 말할게요. {T은/는} 목표를 숫자로 바꾸는 데서 시작합니다.',
        warmth: '{T을/를} 마음먹기까지도 쉽지 않으셨죠. 시작이 막막한 건 의지가 약해서가 아니에요. 목표를 숫자로 바꾸는 데서 같이 시작해 봐요.',
      },
      body: {
        d: '언제까지, 무엇을, 얼마나 할지 한 문장으로 바꿔 적으세요. 막연한 결심이 오늘 할 일 하나로 바뀌는 순간부터 몸이 움직이기 시작합니다.',
        w: '언제까지, 무엇을, 얼마나 할지 한 문장으로 바꿔 적어 봐요. 막연한 결심이 오늘 할 일 하나로 바뀌는 순간부터 몸이 움직이기 시작해요.',
      },
      close: {
        directness: '오늘 안에 그 한 문장을 적고 첫 할 일을 끝내세요.',
        warmth: '조금씩 해도 괜찮아요. 꾸준히 이어 가는 것만으로 대단한 거예요.',
      },
    },
    2: {
      open: {
        directness: '{T}에 쓸 하루 틀은 고민하지 말고 이렇게 짜면 됩니다.',
        warmth: '계획을 세우려는 것 자체가 벌써 좋은 출발이에요. {T}에 쓸 하루 틀도 무리 없는 속도로 짜 봐요.',
      },
      evidence: {
        d: '하루 30분을 복습 10분, 새 내용 15분, 기록 5분으로 나누고, 일주일에 한 번 지난주와 비교할 숫자 하나를 정해 두세요. 예를 들어 맞힌 문제 수처럼 셀 수 있는 것이 좋습니다.',
        w: '하루 30분을 복습 10분, 새 내용 15분, 기록 5분으로 나누고, 일주일에 한 번 지난주와 비교할 숫자 하나를 정해 둬요. 예를 들어 맞힌 문제 수처럼 셀 수 있는 것이 좋아요.',
      },
      conciseness: {
        d: '하루 한 가지, 같은 시간, 같은 자리. 이 세 가지만 지키세요.',
        w: '하루 한 가지, 같은 시간, 같은 자리. 이 세 가지만 지켜 봐요.',
      },
      close: {
        directness: '이 틀대로 내일 아침부터 시작하세요. 조정은 일주일 뒤에 합니다.',
        warmth: '계획이 조금 어긋나도 괜찮아요. 다시 돌아오면 되니까요.',
      },
    },
    3: {
      open: {
        directness: '{T을/를} 점검할 때는 계획이 아니라 지난 한 주의 기록부터 보세요.',
        warmth: '{T을/를} 여기까지 이어 오신 것만으로도 잘하고 계신 거예요. 점검할 때는 지난 한 주의 기록부터 같이 봐요.',
      },
      evidence: {
        d: '일주일 중 실제로 한 날이 며칠인지 세고, 5일 미만이면 하루 분량을 절반으로 줄이세요. 예를 들어 30분 계획을 3일만 지켰다면 다음 주는 15분으로 시작합니다.',
        w: '일주일 중 실제로 한 날이 며칠인지 세어 보고, 5일 미만이면 하루 분량을 절반으로 줄여 봐요. 예를 들어 30분 계획을 3일만 지켰다면 다음 주는 15분으로 시작해요.',
      },
      conciseness: {
        d: '확인할 것은 이번 주에 몇 번 했는지 하나뿐입니다.',
        w: '확인할 것은 이번 주에 몇 번 했는지 하나뿐이에요.',
      },
      close: {
        directness: '안 지킨 항목은 줄이고 지킨 항목만 남기세요.',
        warmth: '완벽하게 지키지 못했어도 괜찮아요. 돌아본 것 자체가 다음 걸음이에요.',
      },
    },
  },
});

/** 길이가 모자랄 때만 맺음 앞에 넣는 말투 문장(사실을 더하지 않는다). */
const FILLERS = Object.freeze({
  directness: ['고민은 손을 움직이면서 해도 늦지 않습니다.', '막히는 곳은 표시만 하고 다음 줄로 넘어가세요.', '완벽을 기다리지 마세요.', '머뭇거릴 이유는 없습니다.'],
  warmth: ['작은 걸음이어도 의미가 있어요.', '여기까지 온 것만으로도 잘하고 있는 거예요.', '천천히 해도 돼요.'],
});

// ─── 5축 측정 ───────────────────────────────────────────────────────
// 글에서 결정적으로 세는 표지어 기반 점수(0~1). 생성 의도(사전값)와 실제 글의 측정값을 반씩 섞어
// 라이브 모델이 만든 글도 같은 잣대로 잰다.

const MARKERS = Object.freeze({
  directness: ['결론부터', '바로', '하세요', '됩니다', '확인하세요', '과감히', '부터 정하면', '이 순서', '이렇게', '끝내세요', '빼세요'],
  warmth: ['막막', '누구나', '괜찮아요', '애쓰셨', '천천히', '마음', '같이', '셨죠', '거예요', '해 봐요', '봐요', '돼요'],
  evidence: ['예를 들어', '처럼', '구체적', '세어', '나누고'],
  conciseness: ['세 줄', '한 줄', '하나만', '하나.', '핵심', '지워도', '만 정하고', '만 지키'],
  boldness: ['과감', '당장', '!', '승부', '단 하나'],
});

function saturate(count) {
  return 1 - Math.exp(-0.6 * count);
}

function countMarkers(text, list) {
  return list.reduce((n, m) => n + (text.split(m).length - 1), 0);
}

const r2 = (v) => Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;

/** 글 하나의 5축 측정값(0~1, 소수 둘째 자리). */
export function measureAxes(text) {
  const t = String(text);
  const len = charCount(t);
  const digits = (t.match(/[0-9]+/g) ?? []).length;
  const sentences = Math.max(1, (t.match(/[.!?]/g) ?? []).length);
  const avgSentence = len / sentences;
  return {
    directness: r2(saturate(countMarkers(t, MARKERS.directness))),
    warmth: r2(saturate(countMarkers(t, MARKERS.warmth))),
    evidence: r2(saturate(countMarkers(t, MARKERS.evidence) + digits)),
    boldness: r2(saturate(countMarkers(t, MARKERS.boldness))),
    conciseness: r2(0.5 * saturate(countMarkers(t, MARKERS.conciseness)) + 0.5 * Math.min(1, Math.max(0, (60 - avgSentence) / 40))),
  };
}

/**
 * 한 라운드 두 시안의 축 점수. 대비 축은 「생성 의도 사전값(0.8 대 0.2)」과 측정값을 반씩 섞고,
 * 대비하지 않는 축은 두 시안이 같은 값(측정 평균)을 갖게 해 단일 축 대비를 지킨다.
 */
export function controlledAxes(textA, textB, contrastAxes, intentA, intentB) {
  const mA = measureAxes(textA);
  const mB = measureAxes(textB);
  const a = {};
  const b = {};
  for (const axis of AXES) {
    if (contrastAxes.includes(axis)) {
      const priorA = axis === intentA ? 0.8 : 0.2;
      const priorB = axis === intentB ? 0.8 : 0.2;
      a[axis] = r2((priorA + mA[axis]) / 2);
      b[axis] = r2((priorB + mB[axis]) / 2);
    } else {
      const shared = r2((mA[axis] + mB[axis]) / 2);
      a[axis] = shared;
      b[axis] = shared;
    }
  }
  return { a, b };
}

// ─── 시안 조립 ──────────────────────────────────────────────────────

const join = (list) => list.filter(Boolean).join(' ');

function assemble(sentences, tone) {
  const parts = [...sentences];
  const fillers = FILLERS[tone] ?? FILLERS.directness;
  let fi = 0;
  while (charCount(join(parts)) < AB_MIN && fi < fillers.length) {
    parts.splice(parts.length - 1, 0, fillers[fi]);
    fi += 1;
  }
  let text = join(parts);
  if (charCount(text) > AB_MAX && parts.length > 2) {
    // 맺음 문장을 빼고 다시 잰다.
    const trimmed = parts.slice(0, -1);
    if (charCount(join(trimmed)) >= AB_MIN) text = join(trimmed);
  }
  return text;
}

/**
 * 시안 하나를 조립한다. 주제를 넣어 길이가 넘치면 「이 일」로 받아 다시 조립하고,
 * 길이 검사는 조립이 끝난 글로 한다.
 * @param {{ domain, topic, round: 1|2|3, tone: 'directness'|'warmth', density?: 'evidence'|'conciseness'|null }} spec
 */
export function composeOption({ domain, topic, round, tone, density = null }) {
  const set = T[DOMAINS.includes(domain) ? domain : 'work'][round];
  const register = tone === 'warmth' ? 'w' : 'd';
  const body = round === 1 || !density ? (set.body ?? set.evidence)[register] : set[density][register];
  const build = (t) => assemble([fill(set.open[tone], t), body, fill(set.close[tone], t)], tone);
  let text = build(topicPhrase(topic));
  if (charCount(text) > AB_MAX) text = build(TOPIC_FALLBACK);
  if (charCount(text) > AB_MAX) text = clipExcerpt(text, AB_MAX);
  return text;
}

function option(id, text, axes) {
  return { id, text, excerpt: clipExcerpt(text, 160), axes };
}

/**
 * 라운드 계획(라이브 생성 프롬프트와 체험 생성이 같은 계획을 쓴다).
 * 3라운드는 buildTradeoffPairSpec으로만 만들며 사용자 프로필을 받지 않는다.
 */
export function planRound({ roundIndex, round1Winner, round2Winner }) {
  if (roundIndex === 1) {
    return {
      roundIndex: 1,
      axis: 'directness_vs_warmth',
      contrastAxes: ['directness', 'warmth'],
      a: { tone: 'directness', density: null, focus: 'directness' },
      b: { tone: 'warmth', density: null, focus: 'warmth' },
      tradeoffSpec: null,
    };
  }
  if (roundIndex === 2) {
    const tone = round1Winner === 'warmth' ? 'warmth' : 'directness';
    return {
      roundIndex: 2,
      axis: 'evidence_vs_conciseness',
      contrastAxes: ['evidence', 'conciseness'],
      a: { tone, density: 'evidence', focus: 'evidence' },
      b: { tone, density: 'conciseness', focus: 'conciseness' },
      tradeoffSpec: null,
    };
  }
  const spec = buildTradeoffPairSpec(round1Winner, round2Winner);
  return {
    roundIndex: 3,
    axis: 'tradeoff',
    contrastAxes: [...AXES],
    a: { tone: spec.optionA.tone, density: spec.optionA.density, focus: spec.optionA.key, brief: spec.optionA.brief },
    b: { tone: spec.optionB.tone, density: spec.optionB.density, focus: spec.optionB.key, brief: spec.optionB.brief },
    tradeoffSpec: spec,
  };
}

/** 계획과 두 글로 응답용 시안 쌍을 만든다(체험과 라이브 공용). */
export function buildPairFromTexts(plan, textA, textB) {
  let axesA;
  let axesB;
  if (plan.roundIndex === 3) {
    // 3라운드 축 점수는 트레이드오프 명세의 벡터 그대로(정확한 0/1 조합).
    axesA = { ...plan.tradeoffSpec.optionA.axes };
    axesB = { ...plan.tradeoffSpec.optionB.axes };
  } else {
    const { a, b } = controlledAxes(textA, textB, plan.contrastAxes, plan.a.focus, plan.b.focus);
    axesA = a;
    axesB = b;
  }
  return {
    roundIndex: plan.roundIndex,
    axis: plan.axis,
    optionA: { ...option('A', textA, axesA), focus: plan.a.focus },
    optionB: { ...option('B', textB, axesB), focus: plan.b.focus },
    tradeoffSpec: plan.tradeoffSpec,
  };
}

/** 체험 모드 A/B 시안 생성(결정적). */
export function generateAbPair({ domain, topic, roundIndex, round1Winner, round2Winner }) {
  const plan = planRound({ roundIndex, round1Winner, round2Winner });
  const textA = composeOption({ domain, topic, round: roundIndex, tone: plan.a.tone, density: plan.a.density });
  const textB = composeOption({ domain, topic, round: roundIndex, tone: plan.b.tone, density: plan.b.density });
  return buildPairFromTexts(plan, textA, textB);
}

// ─── 4막 블라인드 증명 ──────────────────────────────────────────────
// 두 답은 같은 사실과 같은 자리표시자([거래처명] 같은 칸)를 쓴다. 일반 답은 무난하지만 평범한 완성 답이고,
// 지니 답은 같은 내용을 프로필 신호(말투, 밀도, 선택지 꼴, 협업 방식, 정정)에 맞춰 짠다.
// 결과물과 덧붙임 한마디는 빈 줄로 나누고, 두 답 모두 같은 꼴(덧붙임:)을 써서 겉모양으로 출처가 드러나지 않게 한다.

const PROOF_TASKS = Object.freeze({
  work: [
    {
      id: 'work-notice',
      prompt: '다음 주부터 바뀌는 주간 회의 시간을 팀원들에게 알리는 공지 글을 써 줘',
      title: '주간 회의 시간 변경 안내',
      generic: '안녕하세요, 팀원 여러분.\n\n다음 주부터 주간 회의 시간이 변경되어 안내드립니다. 기존 화요일 오전 10시에서 수요일 오후 2시로 바뀌며, 첫 회의는 12월 9일 수요일입니다. 장소는 3층 큰 회의실로 동일하고 진행 시간도 50분으로 같습니다.\n\n화요일 오전에는 고객 문의가 많아 지난달 회의 네 번 중 세 번이 늦게 시작되어 시간을 조정하게 되었습니다. 일정에 참고해 주시기 바랍니다. 감사합니다.',
      warmOpen: '일정이 바뀌면 다들 조금 번거로우실 텐데, 미리 알려 드리려고 짧게 적습니다.',
      conclusion: '다음 주부터 주간 회의를 화요일 오전 10시에서 수요일 오후 2시로 옮깁니다.',
      evidence: '첫 회의는 12월 9일 수요일 오후 2시, 3층 큰 회의실이고 진행 시간은 그대로 50분입니다. 화요일 오전에 고객 문의가 몰려 회의가 자주 늦게 시작됐기 때문입니다.',
      example: '실제로 지난달에는 회의 네 번 중 세 번이 15분 넘게 늦게 시작했습니다.',
      concise: '장소와 진행 시간은 그대로이고, 첫 회의는 12월 9일입니다. 화요일 오전 고객 문의와 겹쳐 회의가 자주 늦어졌기 때문입니다.',
      jargon: '각자 캘린더의 리커링 일정만 새 슬롯으로 옮겨 주시면 됩니다.',
      jargonIn: 'body',
      single: '알리는 방법은 팀 메신저 공지 하나로 충분합니다.',
      compare: '알리는 방법은 두 가지입니다. 메신저 공지만 보내면 빠르고, 캘린더 초대까지 함께 보내면 놓치는 사람이 없습니다.',
      teacher: '보내기 전에 하나만 짚으면, 바뀐 이유가 빠지면 「또 바뀌었네」로 읽히기 쉬우니 이유 문장은 꼭 남기세요.',
      friend: '바뀐 이유를 솔직하게 적은 문장이 이 공지의 장점이니 그대로 살리세요.',
      comforter: '공지 하나에도 신경 쓸 게 많으셨을 텐데, 이 정도면 잘 전해집니다.',
      speed: '이대로 오늘 보내고, 질문이 오면 그때 덧붙이세요.',
      quality: '보내기 전에 날짜와 장소를 캘린더와 한 번 더 대조해 보세요.',
      baseNote: '회사 분위기에 맞게 인사말과 맺음말을 조금씩 바꿔 쓰셔도 됩니다.',
      defaultNote: '날짜와 장소만 한 번 더 확인하고 보내세요.',
    },
    {
      id: 'work-delay',
      prompt: '거래처에 납품이 일주일 늦어진다고 알리는 메일 초안을 써 줘',
      title: '납품 일정 변경 안내 (12월 18일)',
      alwaysTitle: true,
      greeting: '안녕하세요, [거래처명] 담당자님.',
      signoff: '[보내는 사람] 드림',
      generic: '제목: 납품 일정 지연 안내\n\n안녕하세요, [거래처명] 담당자님.\n\n항상 협조해 주셔서 감사합니다. 다름이 아니라 12월 11일로 예정되어 있던 납품이 일주일 늦어진 12월 18일로 변경되어 안내드립니다. 부품 공급처의 출고가 5일가량 지연되면서 일정에 영향이 생겼습니다. 수량과 조건은 기존과 같습니다.\n\n불편을 드려 대단히 죄송합니다. 너그러운 양해 부탁드리며, 문의 사항은 언제든 연락 주시기 바랍니다.\n\n감사합니다.\n[보내는 사람] 드림',
      warmOpen: '기다리고 계셨을 일정이라 이 소식을 전하는 마음이 무겁습니다.',
      conclusion: '12월 11일 금요일로 약속드린 납품이 일주일 늦은 12월 18일 금요일이 됩니다.',
      evidence: '부품 공급처의 출고가 5일 밀리면서 조립 일정이 함께 늦어졌습니다. 수량과 조건은 처음 약속과 같습니다.',
      example: '예를 들어 18일 오전 입고가 어려우시면 편하신 시간대를 알려 주세요.',
      concise: '부품 공급처의 출고가 늦어진 탓이며, 수량과 조건은 그대로입니다.',
      jargon: '이번 건은 리드타임이 5일 늘어난 것으로 보시면 됩니다.',
      jargonIn: 'body',
      single: '답장에서는 새 일정에 동의하시는지만 여쭤 한 번에 정리하는 쪽을 권합니다.',
      compare: '답을 받는 방법은 두 가지입니다. 메일 회신은 기록이 남고, 전화는 바로 조율할 수 있습니다.',
      teacher: '보내기 전에 하나만 짚으면, 사과가 길고 새 날짜가 뒤에 있으면 상대가 가장 궁금한 답을 늦게 찾게 되니 날짜를 맨 앞에 두세요.',
      friend: '새 날짜를 첫 문장에 둔 점이 이 메일의 가장 좋은 부분이니 그대로 살리세요.',
      comforter: '나쁜 소식을 전하는 메일은 쓰는 사람도 힘들죠. 이 정도면 성의가 잘 전해집니다.',
      speed: '이대로 오늘 오후에 보내고, 답이 오면 일정을 함께 맞추세요.',
      quality: '보내기 전에 새 날짜를 생산팀과 한 번 더 맞춰 보세요.',
      baseNote: '[ ] 부분은 실제 이름으로 바꿔서 보내시면 됩니다.',
      defaultNote: '[ ] 부분만 실제 이름으로 채워 보내세요.',
    },
    {
      id: 'work-minutes',
      prompt: '오늘 회의에서 정한 일을 담당자별로 정리하는 회의록을 써 줘',
      title: '회의록: 오늘 정한 일과 담당자',
      generic: '회의록\n\n오늘 회의에서 논의한 내용을 정리해 공유드립니다.\n\n1. 고객 설문 결과 정리: 고객 조사 담당자, 12월 11일까지\n2. 견적서 재발송: 영업 담당자, 12월 10일까지\n3. 점검 회의 일정 잡기: 회의 진행자, 12월 14일 오전 10시\n\n예산 문제는 다음 회의에서 다시 논의하기로 했습니다. 각자 맡은 업무를 확인 부탁드립니다.',
      warmOpen: '긴 회의 끝에 각자 맡은 일이 헷갈리지 않도록 한 장으로 정리했어요.',
      conclusion: '오늘 정한 일은 세 가지이고, 모두 담당자와 마감일이 정해졌습니다.',
      evidence: '고객 조사 담당자는 12월 11일 금요일까지 고객 설문 결과 30건을 표로 정리하고, 영업 담당자는 12월 10일 목요일까지 견적서 두 건을 다시 보냅니다. 회의 진행자는 12월 14일 월요일 오전 10시로 점검 회의를 잡습니다. 정하지 못한 예산 문제는 다음 회의 첫 안건입니다.',
      example: '예를 들어 설문 표에는 응답 수와 가장 많이 나온 불만 세 가지만 넣어도 점검 회의에서 바로 쓸 수 있습니다.',
      concise: '설문 정리는 고객 조사 담당자(11일), 견적서 재발송은 영업 담당자(10일), 점검 회의 잡기는 회의 진행자(14일 오전 10시)가 맡습니다. 예산 문제는 다음 회의 첫 안건입니다.',
      jargon: '세 항목은 모두 액션 아이템이고, 오너와 데드라인이 정해진 상태입니다.',
      jargonIn: 'body',
      single: '공유는 팀 메신저 공지 하나로 하는 쪽을 권합니다.',
      compare: '공유 방법은 두 가지입니다. 메일로 보내면 기록이 남고, 메신저 공지로 올리면 바로 확인됩니다.',
      teacher: '하나만 짚으면, 담당자 없이 「검토 필요」로 끝난 항목은 아무도 하지 않으니 이름과 날짜를 꼭 붙이세요.',
      friend: '정해진 일만 먼저 모은 점이 이 회의록의 장점이니 그대로 살리세요.',
      comforter: '긴 회의를 정리하는 일은 생각보다 힘이 많이 들죠. 이 정도면 팀이 한결 편해집니다.',
      speed: '이대로 오늘 퇴근 전에 공유하고, 빠진 내용은 답글로 받으세요.',
      quality: '공유하기 전에 담당자 세 분께 마감일이 맞는지 먼저 확인해 보세요.',
      baseNote: '필요에 따라 참석자와 회의 일시를 위에 덧붙여 쓰세요.',
      defaultNote: '참석자와 회의 일시만 위에 덧붙이면 됩니다.',
    },
    {
      id: 'work-request',
      prompt: '다른 팀에 자료 협조를 부탁하는 메신저 메시지를 써 줘',
      title: '3분기 지역별 매출 자료 부탁드립니다',
      generic: '안녕하세요. 바쁘신 와중에 연락드려 죄송합니다. 3분기(7~9월) 지역별 매출 자료를 요청드리고자 연락드렸습니다. 서울, 부산, 대구 세 지역의 월별 매출 자료가 필요하며, 금요일 임원 보고 자료에 활용할 예정입니다. 이번 주 목요일까지 공유해 주시면 감사하겠습니다. 잘 부탁드립니다.',
      warmOpen: '연말이라 다들 바쁘실 텐데, 꼭 필요한 부분만 짧게 부탁드릴게요.',
      conclusion: '3분기(7~9월) 지역별 매출 자료를 이번 주 목요일까지 받을 수 있을까요?',
      evidence: '필요한 건 서울, 부산, 대구 세 지역의 월별 매출 엑셀 한 장입니다. 금요일 오후 2시 임원 보고에 들어갈 표 하나를 만드는 데 쓰고, 보고 자료에는 출처로 팀 이름을 적겠습니다.',
      example: '예를 들어 지역별로 7월, 8월, 9월 숫자만 있는 표여도 됩니다.',
      concise: '서울, 부산, 대구의 월별 매출 엑셀 한 장이면 되고, 금요일 임원 보고에 씁니다.',
      jargon: '원본 데이터가 아니라 지역별 월 합계 집계 값만 있으면 됩니다.',
      jargonIn: 'body',
      single: '받는 방법은 파일 한 장으로 받는 쪽을 권합니다.',
      compare: '받는 방법은 두 가지입니다. 원본 파일을 받으면 직접 정리할 수 있고, 요약 숫자만 받으면 상대의 품이 덜 듭니다.',
      teacher: '하나만 짚으면, 마감일 없이 「가능하실 때」로 부탁하면 우선순위에서 밀리니 날짜를 꼭 적으세요.',
      friend: '쓰임새를 솔직하게 밝힌 점이 이 메시지의 가장 좋은 부분이니 그대로 살리세요.',
      comforter: '다른 팀에 부탁하는 말은 늘 조심스럽죠. 필요한 것만 분명히 적으면 받는 쪽도 편하게 도와줄 수 있어요.',
      speed: '이대로 보내고, 답이 늦으면 내일 오전에 한 번만 다시 물어보세요.',
      quality: '보내기 전에 필요한 기간과 지역이 맞는지 한 번 더 확인해 보세요.',
      baseNote: '상대 팀과의 관계에 맞게 인사말을 조절해서 쓰세요.',
      defaultNote: '보내기 전에 기간과 지역만 한 번 더 확인하세요.',
    },
  ],
  creative: [
    {
      id: 'creative-bakery',
      prompt: '동네 빵집 개업 소식을 알리는 인스타그램 글을 써 줘',
      title: '망원동 골목 빵집, 12월 5일 문을 엽니다',
      generic: '🎉 드디어 오픈합니다! 🎉\n\n12월 5일 토요일, 망원동에 작은 빵집이 문을 엽니다. 매일 아침 정성껏 구운 빵을 준비하고 있으며, 대표 메뉴는 크루아상입니다. 개업 첫 주에는 아침 일찍 방문해 주시는 분들께 작은 선물도 드립니다.\n\n많은 관심과 방문 부탁드립니다! 감사합니다. 🥐',
      warmOpen: '골목에 빵 굽는 냄새가 나기 시작했다면, 그게 저희예요.',
      conclusion: '12월 5일 토요일, 망원동 골목 끝에 작은 빵집을 엽니다.',
      evidence: '매일 아침 7시에 첫 판을 굽고, 대표 빵은 버터를 48시간 숙성한 크루아상입니다. 개업 첫 주에는 아침 8시 전에 오신 분께 우유 식빵 반 덩이를 드려요.',
      example: '예를 들어 출근길에 들르시면 막 나온 크루아상을 가장 따뜻할 때 드실 수 있어요.',
      concise: '매일 아침 7시 첫 판, 대표 빵은 크루아상. 첫 주에는 작은 선물도 준비했어요.',
      jargon: '크루아상은 버터를 접어 넣는 라미네이션을 여러 겹으로 해 결이 살아 있어요.',
      jargonIn: 'body',
      single: '첫 게시물에는 크루아상 사진 한 장만 곁들이는 쪽을 권합니다.',
      compare: '사진은 두 가지로 갈 수 있습니다. 빵 사진은 맛을, 가게 앞 사진은 위치를 잘 전합니다.',
      teacher: '올리기 전에 하나만 짚으면, 가게 위치가 사진에만 있으면 지나치기 쉬우니 글 첫 줄에 골목 이름을 꼭 넣으세요.',
      friend: '빵 굽는 시간을 적은 부분이 이 글의 매력이니 그대로 살리세요.',
      comforter: '개업 준비로 정신없으셨을 텐데, 이 글만으로도 가게의 따뜻함이 잘 전해져요.',
      speed: '오늘 이대로 올리고, 첫 주 반응을 보며 다음 글을 다듬으세요.',
      quality: '올리기 전에 빵 사진을 아침 햇빛에서 다시 찍어 보세요.',
      baseNote: '해시태그는 지역명과 메뉴 이름으로 몇 개 덧붙이면 좋습니다.',
      defaultNote: '해시태그는 동네 이름 하나만 덧붙이면 됩니다.',
    },
    {
      id: 'creative-story',
      prompt: '비 오는 버스 정류장에서 시작하는 짧은 소설 첫 문단을 써 줘',
      title: '막차와 우산',
      generic: '비가 내리는 밤, 지원은 버스 정류장에 서 있었다. 막차는 이미 떠났고, 우산도 사무실에 두고 왔다. 휴대폰 배터리는 3%밖에 남지 않았다. 그때 맞은편 편의점 앞에서 같은 회사 이름표를 단 남자가 젖은 우산을 털고 있었다. 지원은 왠지 모르게 그에게서 눈을 뗄 수 없었다.',
      warmOpen: '비 오는 밤의 정류장은 늘 조금 쓸쓸하고 조금 다정했다.',
      conclusion: '막차를 놓친 건 처음이 아니었지만, 우산을 두고 온 건 처음이었다.',
      evidence: '정류장 지붕 끝에서 떨어지는 물줄기를 세며 지원은 휴대폰 배터리 3%를 아꼈다. 맞은편 편의점 불빛 아래, 같은 회사 이름표를 단 남자가 젖은 우산을 세 번 털었다.',
      example: '물줄기는 아홉 번째에서 굵어졌고, 지원은 거기서 세기를 그만두었다.',
      concise: '지붕 끝에서 물이 떨어졌다. 지원은 남은 배터리를 아꼈다. 맞은편에서 같은 회사 이름표를 단 남자가 우산을 털었다.',
      jargon: '시점은 3인칭 제한 시점으로, 지원의 감각에만 붙어 가도록 썼습니다.',
      jargonIn: 'note',
      single: '다음 문단은 우산을 턴 남자와 눈이 마주치는 장면으로 바로 잇는 쪽을 권합니다.',
      compare: '다음 문단은 두 갈래로 갈 수 있습니다. 남자가 먼저 말을 걸면 이야기가 빨라지고, 지원이 먼저 알아보면 긴장이 오래갑니다.',
      teacher: '하나만 짚으면, 첫 문장의 「처음이 아니었지만」이 인물의 성격을 말해 주니 뒤에서 같은 설명을 반복하지 마세요.',
      friend: '우산을 두고 온 작은 실수에서 시작한 점이 이 문단의 가장 좋은 부분이니 그 결을 끝까지 살려 보세요.',
      comforter: '첫 문단은 누구에게나 어려워요. 이 정도면 다음 장면이 궁금해지는 시작입니다.',
      speed: '이 문단은 그대로 두고 다음 장면을 먼저 이어 쓰세요.',
      quality: '다음 장면으로 가기 전에 이 문단을 소리 내어 두 번 읽고 걸리는 낱말을 바꿔 보세요.',
      baseNote: '원하는 분위기에 맞게 인물의 이름이나 배경을 바꿔 보세요.',
      defaultNote: '다음 문단에서 두 사람이 마주치게 이어 가면 됩니다.',
    },
    {
      id: 'creative-podcast',
      prompt: '새로 시작하는 팟캐스트 첫 회 오프닝 멘트를 써 줘',
      title: '첫 회: 회사 밖 두 번째 일',
      greeting: '안녕하세요, [진행자 이름]입니다.',
      generic: '안녕하세요, 여러분! [진행자 이름]입니다. 드디어 저희 팟캐스트가 첫 방송을 시작합니다. 이 방송에서는 매주 회사 밖에서 두 번째 일을 시작한 분들을 만나 이야기를 나눌 예정입니다. 오늘 첫 손님은 3년 동안 그림을 그려 첫 전시를 여신 회계사님입니다. 한 회는 25분 정도로 진행됩니다. 그럼 시작해 볼까요?',
      warmOpen: '출근길이든 설거지 중이든, 지금 이 목소리를 들어 주셔서 반가워요.',
      conclusion: '이 방송은 매주 한 번, 회사 밖에서 두 번째 일을 시작한 사람을 한 명씩 만납니다.',
      evidence: '첫 손님은 퇴근 뒤 두 시간씩 3년 동안 그림을 그려 첫 전시를 연 회계사입니다. 한 회는 25분이고, 끝나기 전 5분은 손님이 실제로 쓴 하루 시간표를 그대로 읽어 드립니다.',
      example: '예를 들어 오늘은 「밤 9시부터 11시까지 그림, 11시 반 잠자리」 같은 시간표가 나옵니다.',
      concise: '매주 한 명, 회사 밖 두 번째 일을 시작한 사람. 오늘은 3년 만에 첫 전시를 연 회계사이고, 한 회는 25분입니다.',
      jargon: '인트로 앞에 콜드 오픈으로 손님 목소리 10초를 먼저 틀어도 좋습니다.',
      jargonIn: 'note',
      single: '첫 회는 손님 소개 한 문장으로 바로 들어가는 쪽을 권합니다. 듣는 사람에게 가장 오래 남습니다.',
      compare: '오프닝은 두 갈래로 갈 수 있습니다. 진행자 소개부터 하면 친근하고, 손님 이야기로 바로 들어가면 흡입력이 셉니다.',
      teacher: '하나만 짚으면, 첫 30초에 이 방송을 왜 들어야 하는지가 없으면 대부분 넘기니 그 한 문장을 맨 앞에 두세요.',
      friend: '두 번째 일이라는 주제를 고른 점이 이 방송의 가장 큰 매력이니 그대로 살리세요.',
      comforter: '첫 녹음은 누구나 떨려요. 이 정도 오프닝이면 듣는 사람에게 진심이 전해집니다.',
      speed: '이 멘트로 오늘 첫 녹음을 해 보고, 다시 들으며 어색한 곳만 고치세요.',
      quality: '녹음 전에 소리 내어 세 번 읽고 숨이 막히는 문장을 둘로 나눠 보세요.',
      baseNote: '말하는 속도에 맞춰 문장을 조금씩 다듬어 쓰세요.',
      defaultNote: '녹음 전에 한 번 소리 내어 읽어 보세요.',
    },
    {
      id: 'creative-blog',
      prompt: '제주도 혼자 여행 다녀온 블로그 글 첫머리를 써 줘',
      title: '버스로만 다닌 제주 동쪽 하루',
      generic: '안녕하세요! 오늘은 혼자 다녀온 제주도 3박 4일 여행 이야기를 해 보려고 합니다. 이번 여행은 렌터카 없이 버스로만 다녔는데, 특히 동쪽 바닷가에서 보낸 하루가 가장 기억에 남았어요. 성산에서 세화까지 버스를 타고 이동했고, 세화 해변 앞 작은 책방에도 들렀습니다. 그럼 지금부터 자세한 여행기를 시작할게요!',
      warmOpen: '혼자 떠나는 여행이 망설여지는 분께 먼저 말하고 싶다. 생각보다 괜찮았다.',
      conclusion: '3박 4일 혼자 제주에서 가장 오래 기억에 남은 건 계획에 없던 동쪽 바닷가 하루였다.',
      evidence: '렌터카 없이 버스 201번만 타고 성산에서 세화까지 움직였고, 하루 교통비는 8,000원이 넘지 않았다. 세화 해변 앞 작은 책방에서 두 시간을 앉아 있다가 해 지는 시각 오후 5시 20분을 그대로 바다에서 맞았다.',
      example: '예를 들어 책방 창가 자리에서는 버스가 오는 길과 바다가 한 화면에 들어왔다.',
      concise: '렌터카 없이 버스로, 계획 없이 동쪽 바다로. 세화 해변 앞 책방에서 보낸 두 시간이 이번 여행의 전부였다.',
      jargon: '검색으로 들어오는 분을 생각하면 제목에 「제주 뚜벅이 여행」 같은 키워드를 넣어 두세요.',
      jargonIn: 'note',
      single: '첫머리는 바닷가 하루 한 장면으로 시작하고, 일정표는 글 끝에 붙이는 쪽을 권합니다.',
      compare: '첫머리는 두 가지로 쓸 수 있습니다. 일정 요약부터 쓰면 정보를 찾는 사람에게 좋고, 한 장면부터 쓰면 끝까지 읽힙니다.',
      teacher: '하나만 짚으면, 첫 문단에 「정말 좋았다」만 있으면 다른 여행기와 구별되지 않으니 그날만의 숫자나 장면을 하나 넣으세요.',
      friend: '버스로만 다닌 점이 이 글만의 개성이니 그대로 살리세요.',
      comforter: '여행 글은 다녀온 기분을 다 담지 못해 답답할 때가 많죠. 이 정도면 그날의 공기가 잘 전해져요.',
      speed: '이 첫머리로 오늘 바로 올리고, 사진은 반응을 보며 더 붙이세요.',
      quality: '올리기 전에 사진 순서를 글 순서에 맞춰 다시 골라 보세요.',
      baseNote: '사진을 중간중간 넣으면 더 읽기 좋은 글이 됩니다.',
      defaultNote: '사진은 글 순서에 맞춰 넣으면 됩니다.',
    },
  ],
  growth: [
    {
      id: 'growth-english',
      prompt: '하루 30분으로 영어 회화 실력을 늘리는 4주 계획을 짜 줘',
      title: '하루 30분 영어 회화 4주 계획',
      generic: '영어 회화 4주 계획을 세워 드릴게요.\n\n1주 차: 자기소개 표현 익히기\n2주 차: 길 묻기와 안내하기\n3주 차: 식당에서 쓰는 표현\n4주 차: 회사에서 쓰는 대화\n\n매일 30분씩 듣고 따라 말하는 연습을 하고, 말한 것을 녹음해 보세요. 주말에는 한 주 동안 배운 표현을 복습하면 좋습니다. 꾸준히 하는 것이 가장 중요합니다.',
      warmOpen: '하루 30분을 떼어 놓기로 한 것만으로도 이미 절반은 시작하신 거예요.',
      conclusion: '4주 동안 매일 30분, 한 주에 한 가지 상황만 집중해서 말하는 연습을 하세요.',
      evidence: '1주는 자기소개, 2주는 길 묻기, 3주는 식당, 4주는 회사 대화입니다. 하루 30분은 듣고 따라 하기 15분, 혼자 말해 녹음하기 10분, 틀린 표현 적기 5분으로 나눕니다. 주말마다 녹음 길이가 늘었는지 초 단위로 비교하세요.',
      example: '예를 들어 1주 차 첫날은 「Hi, I\'m [이름] and I work in [하는 일].」 한 문장을 열 번 따라 말하는 데서 시작합니다.',
      concise: '한 주에 상황 하나(자기소개, 길 묻기, 식당, 회사 대화), 매일 따라 말하고 녹음하기. 주말에 녹음을 비교하면 됩니다.',
      jargon: '하루 15분은 섀도잉, 10분은 스피킹 녹음, 5분은 오답 노트로 보시면 됩니다.',
      jargonIn: 'body',
      single: '시작은 자기소개 녹음 1분으로 하세요. 실력 변화가 가장 잘 보입니다.',
      compare: '방법은 두 가지입니다. 혼자 녹음하면 매일 할 수 있고, 화상 회화 수업은 횟수가 적어도 바로 고쳐 줍니다.',
      teacher: '하나만 짚으면, 매일 새 표현만 늘리면 입에 붙지 않으니 같은 문장을 사흘 이상 반복하는 날을 꼭 넣으세요.',
      friend: '하루 30분으로 정한 점이 이 계획의 가장 큰 힘이니 그대로 지키세요.',
      comforter: '영어는 오래 붙잡아도 늘지 않는 것 같아 지치기 쉬워요. 30분을 지킨 날은 그것만으로 잘한 날입니다.',
      speed: '내일 아침 1주 차부터 바로 시작하고, 주말에 맞지 않는 부분만 고치세요.',
      quality: '시작하기 전에 지금 실력으로 자기소개를 1분 녹음해 두면 4주 뒤 차이를 정확히 볼 수 있습니다.',
      baseNote: '자신의 수준에 맞게 주제와 시간을 조절해 보세요.',
      defaultNote: '주말마다 녹음 한 번만 비교하면 됩니다.',
    },
    {
      id: 'growth-cert',
      prompt: '한 달 남은 자격증 시험 공부 계획을 세워 줘',
      title: '한 달 기출 중심 공부 계획',
      generic: '한 달 동안의 자격증 공부 계획을 세워 드릴게요.\n\n1주 차: 최근 기출문제를 풀며 실력 점검\n2~3주 차: 부족한 과목 집중 공부\n4주 차: 모의고사로 실전 연습\n\n매일 일정한 시간을 정해 공부하고, 틀린 문제는 꼭 다시 확인하세요. 컨디션 관리도 잊지 마세요.',
      warmOpen: '한 달 남았다는 말에 마음이 급해지셨을 텐데, 한 달이면 해 볼 만한 시간이에요.',
      conclusion: '남은 30일은 기출문제를 중심에 두고, 개념 공부는 틀린 문제에서만 하세요.',
      evidence: '1주 차에 최근 5회 기출을 한 번씩 풀어 과목별 점수를 적고, 60점 미만 과목에 2주와 3주를 씁니다. 마지막 주에는 실제 시험 시간에 맞춰 모의고사 3회를 풀고 틀린 문제만 다시 봅니다.',
      example: '예를 들어 1주 차 점수가 법규 45점, 실무 72점이라면 2주와 3주는 법규에 하루 두 시간을 씁니다.',
      concise: '1주 기출로 점검, 2~3주 약한 과목, 마지막 주 실전 모의고사 3회. 개념은 틀린 문제에서만 보세요.',
      jargon: '개념서 회독 대신 기출 회독으로 출제 빈도가 높은 단원부터 잡는 방식입니다.',
      jargonIn: 'body',
      single: '오늘은 가장 최근 기출 한 회를 시간을 재고 풀어 보세요. 그 점수가 계획의 출발점입니다.',
      compare: '두 가지 방법이 있습니다. 약한 과목부터 하면 합격선을 넘기기 쉽고, 처음부터 순서대로 하면 빠진 곳이 없습니다.',
      teacher: '하나만 짚으면, 기출을 풀고 채점만 하고 넘어가면 같은 문제를 또 틀리니 틀린 이유를 한 줄씩 꼭 적으세요.',
      friend: '한 달 전에 계획을 세우려는 점이 이미 큰 장점이니 그 마음을 살리세요.',
      comforter: '시험이 다가오면 불안한 게 당연해요. 오늘 계획을 세운 것만으로 한 걸음 나아간 겁니다.',
      speed: '오늘 바로 기출 한 회로 시작하고, 계획은 그 점수를 보고 고치세요.',
      quality: '시작하기 전에 시험 범위표와 기출 출제 비율을 먼저 정리해 보세요.',
      baseNote: '시험 종류에 따라 과목 비중을 조절해 쓰세요.',
      defaultNote: '첫 기출 점수가 나오면 과목 비중만 다시 맞추면 됩니다.',
    },
    {
      id: 'growth-reading',
      prompt: '한 달에 책 두 권 읽는 습관을 만드는 방법을 알려 줘',
      title: '한 달 두 권 읽기 계획',
      generic: '독서 습관을 만드는 방법을 알려 드릴게요.\n\n한 달에 두 권을 읽으려면 하루에 20쪽 정도 읽으면 됩니다. 출퇴근 시간이나 자기 전처럼 매일 읽을 시간을 정해 두세요. 읽은 양을 기록하면 꾸준히 이어 가는 데 도움이 됩니다. 처음에는 관심 있는 분야의 책부터 시작해 보세요.',
      warmOpen: '읽고 싶은 책이 쌓여만 가면 괜히 마음이 무거워지죠. 두 권이면 해 볼 만한 목표예요.',
      conclusion: '한 달에 두 권은 하루 20쪽이면 됩니다. 시간을 정하지 말고 쪽수를 정하세요.',
      evidence: '보통 책 한 권이 280쪽 안팎이라 하루 20쪽이면 14일에 한 권입니다. 출근 지하철 15분에 12쪽, 자기 전 10분에 8쪽으로 나누고, 다 읽은 날은 달력에 쪽수만 적어 두세요.',
      example: '예를 들어 일주일에 하루를 쉬어도 한 달에 두 권은 그대로 채워집니다.',
      concise: '하루 20쪽, 지하철과 자기 전 두 번에 나눠 읽기. 달력에 쪽수만 적으세요.',
      jargon: '목표를 시간이 아니라 쪽수 단위의 핵심 지표로 잡는 방식입니다.',
      jargonIn: 'body',
      single: '첫 책은 집에 있는 책 가운데 가장 얇은 것으로 고르세요.',
      compare: '고르는 방법은 두 가지입니다. 종이책은 집중이 잘 되고, 전자책은 지하철에서 꺼내기 쉽습니다.',
      teacher: '하나만 짚으면, 재미없는 책을 끝까지 붙잡으면 습관이 먼저 끊기니 50쪽까지 읽고 아니다 싶으면 바꾸세요.',
      friend: '두 권이라는 현실적인 목표를 잡은 점이 이미 큰 장점이니 그대로 지키세요.',
      comforter: '바쁜 날에는 책을 펼 힘도 없죠. 그런 날은 한 쪽만 읽어도 이어 간 거예요.',
      speed: '오늘 밤 자기 전 10분부터 바로 시작하고, 한 주 뒤에 쪽수를 조정하세요.',
      quality: '시작하기 전에 한 달 동안 읽을 두 권을 미리 골라 두세요.',
      baseNote: '자신의 생활 패턴에 맞게 읽는 시간을 정해 보세요.',
      defaultNote: '달력에 쪽수만 꾸준히 적으면 됩니다.',
    },
    {
      id: 'growth-coding',
      prompt: '퇴근 후 코딩을 처음 배우는 3개월 공부 계획을 짜 줘',
      title: '퇴근 후 파이썬 3개월 계획',
      generic: '코딩을 처음 배우는 3개월 계획입니다.\n\n1개월 차: 파이썬 기초 문법 익히기\n2개월 차: 간단한 프로그램 만들어 보기\n3개월 차: 작은 프로젝트 완성하기\n\n퇴근 후 일주일에 4일, 하루 40분 정도 꾸준히 공부해 보세요. 온라인 강의를 활용하고, 배운 내용은 직접 코드로 쳐 보는 것이 중요합니다.',
      warmOpen: '퇴근하고 나서 새로운 걸 배우겠다고 마음먹은 것만으로도 대단한 시작이에요.',
      conclusion: '3개월 동안 파이썬 하나만, 매달 작은 프로그램 하나를 끝까지 만드는 방식으로 가세요.',
      evidence: '1개월 차는 주 4일 하루 40분씩 기초 문법을 배우고 계산기를 만듭니다. 2개월 차는 엑셀 파일을 읽어 합계를 내는 프로그램, 3개월 차는 매일 날씨를 받아 알려 주는 프로그램을 만듭니다. 주말마다 만든 것을 깃허브에 한 번씩 올리세요.',
      example: '예를 들어 첫 주 목표는 숫자 두 개를 입력받아 더해 주는 다섯 줄짜리 프로그램입니다.',
      concise: '파이썬 하나, 주 4일 40분, 달마다 계산기와 엑셀 합계와 날씨 알림을 하나씩. 주말에 깃허브에 올리세요.',
      jargon: '3개월 차 프로그램은 날씨 API를 호출해 JSON 응답을 파싱하는 구조입니다.',
      jargonIn: 'body',
      single: '언어는 파이썬 하나로 정하세요. 처음 3개월은 고르는 시간보다 만드는 시간이 중요합니다.',
      compare: '배우는 길은 두 가지입니다. 영상 강의는 따라 하기 쉽고, 책은 원리를 오래 기억하게 합니다.',
      teacher: '하나만 짚으면, 강의만 보고 직접 치지 않으면 3개월 뒤에도 빈 화면 앞에서 멈추니 강의 하나에 직접 만들기 하나를 꼭 붙이세요.',
      friend: '퇴근 후 시간을 쪼개 보려는 점이 가장 큰 힘이니 주 4일만 지키세요.',
      comforter: '퇴근 후에는 머리가 잘 안 돌아가서 자책하기 쉬워요. 오늘 한 줄이라도 쳤다면 잘한 날입니다.',
      speed: '오늘 밤 파이썬을 설치하고 첫 줄을 출력해 보는 것부터 시작하세요.',
      quality: '시작하기 전에 석 달 동안 만들 세 가지 프로그램을 먼저 정해 두세요.',
      baseNote: '본인의 목표에 맞는 언어와 강의를 골라 시작해 보세요.',
      defaultNote: '주말에 한 번씩 올리는 것만 지키면 됩니다.',
    },
  ],
});

function normalize(text) {
  return oneLine(text).toLowerCase().replace(/\s+/g, '');
}

function overlaps(a, b) {
  const x = normalize(a);
  const y = normalize(b);
  if (!x || !y) return false;
  return x.includes(y) || y.includes(x);
}

/**
 * 4막 블라인드 증명용 같은 분야의 새 검증 과제. 1막 주제와 겹치지 않는 과제를 고른다.
 * index를 바꾸면 다음 과제(「새 질문으로 다시 비교」)를 준다.
 */
export function defaultProofTask(domain, act1Topic = '', index = 0) {
  const list = PROOF_TASKS[DOMAINS.includes(domain) ? domain : 'work'];
  const start = hash32(normalize(act1Topic)) % list.length;
  const candidates = [];
  for (let i = 0; i < list.length; i += 1) {
    const task = list[(start + i) % list.length];
    if (!overlaps(task.prompt, act1Topic)) candidates.push(task);
  }
  const pool = candidates.length ? candidates : list;
  const task = pool[Math.abs(index) % pool.length];
  return { id: task.id, prompt: task.prompt, domain: DOMAINS.includes(domain) ? domain : 'work', count: pool.length, position: (Math.abs(index) % pool.length) + 1 };
}

export function proofTaskCount(domain) {
  return PROOF_TASKS[DOMAINS.includes(domain) ? domain : 'work'].length;
}

function findProofTask(taskPrompt) {
  const all = DOMAINS.flatMap((d) => PROOF_TASKS[d]);
  return all.find((t) => normalize(t.prompt) === normalize(taskPrompt)) ?? null;
}

/** 사용자가 직접 바꾼 과제에 쓰는 일반 재료(결정적). 두 답 모두 같은 재료에서 나온다. */
function customTask(domain, taskPrompt) {
  const p = topicPhrase(taskPrompt);
  return {
    id: 'custom',
    prompt: taskPrompt,
    title: p === TOPIC_FALLBACK ? '이번 일의 첫 판' : `${p}의 첫 판`,
    generic: `${p}${josa(p, '을/를')} 잘 해내려면 몇 가지를 챙기면 좋습니다. 먼저 목적을 분명히 하고, 필요한 정보를 빠짐없이 모은 뒤, 읽는 사람의 입장에서 한 번 더 살펴보세요. 마지막으로 전체 흐름을 점검하면 완성도를 높일 수 있습니다.`,
    warmOpen: `${p}${josa(p, '을/를')} 앞에 두고 고민이 많으셨을 것 같아요.`,
    conclusion: `${p}${josa(p, '은/는')} 끝났을 때 무엇이 달라져야 하는지 한 문장으로 먼저 정하면 나머지가 따라옵니다.`,
    evidence: '그 한 문장을 첫 줄에 적고, 날짜나 숫자처럼 확인할 수 있는 정보를 두 개 이상 붙이세요. 다 쓴 뒤에는 그 한 문장과 상관없는 내용을 지우세요.',
    example: '예를 들어 「금요일까지 팀장님이 승인할 수 있게 한다」처럼 누가, 언제, 무엇을 하는지가 들어간 문장이면 됩니다.',
    concise: '목적 한 줄, 필요한 정보 두 개, 다음 할 일 한 줄이면 됩니다.',
    jargon: '목적 한 줄은 완료 기준, 정보 두 개는 근거 지표로 보시면 됩니다.',
    jargonIn: 'body',
    single: '먼저 목적 한 줄부터 적어 보세요. 그게 가장 빠른 출발점입니다.',
    compare: '시작하는 방법은 두 가지입니다. 목적부터 정하면 방향이 빨리 잡히고, 자료부터 모으면 빠진 곳이 적습니다.',
    teacher: '하나만 짚으면, 목적이 두 개 이상 섞이면 어느 쪽도 전해지지 않으니 하나만 남기세요.',
    friend: '이 일을 직접 해 보려는 점이 가장 큰 장점이니 그 마음을 살리고, 첫 줄만 정하면 됩니다.',
    comforter: '해야 할 일이 막막하게 느껴질 때는 그 자체로 지치기 쉬워요. 지금 여기까지 생각한 것만으로 잘하고 있어요.',
    speed: '오늘 80점짜리 첫 판을 먼저 만들고, 반응을 보며 고치세요.',
    quality: '첫 판을 내기 전에 목적 한 줄과 맞는지 한 번 더 대조해 보세요.',
    baseNote: '상황에 맞게 순서와 분량을 조절해서 쓰세요.',
    defaultNote: '목적 한 줄부터 적으면 됩니다.',
  };
}

const SIGNAL_ENUMS = Object.freeze({
  tone: ['directness', 'warmth'],
  density: ['evidence', 'conciseness'],
  pace: ['speed', 'quality'],
  collab: ['teacher', 'friend', 'comforter'],
  format: ['single', 'compare'],
});

/** 체험 지니 답이 실제로 바꿔 보여 줄 수 있는 정정 키. */
export const DEMO_APPLICABLE_KEYS = Object.freeze([
  'pref:allow_emoji', 'pref:no_example', 'pref:use_jargon', 'pref:title',
  'tag:emoji_overuse', 'tag:too_long', 'tag:too_short', 'tag:too_vague', 'tag:cliche_intro', 'tag:jargon',
  'tag:too_cold', 'tag:too_stiff', 'tag:over_hedging', 'tag:too_many_options', 'tag:too_flattering', 'tag:list_overuse',
  'axis:tone', 'dilemma:dilemma_voice_format',
]);

/** 클라이언트가 보낸 프로필 신호를 허용된 값만 남긴다. */
export function sanitizeSignals(raw = {}) {
  const s = {};
  for (const [k, allowed] of Object.entries(SIGNAL_ENUMS)) s[k] = allowed.includes(raw?.[k]) ? raw[k] : null;
  s.tags = Array.isArray(raw?.tags) ? [...new Set(raw.tags.filter((t) => Object.hasOwn(REJECT_TAGS, t)))].slice(0, 12) : [];
  s.fixes = Array.isArray(raw?.fixes) ? [...new Set(raw.fixes.filter((t) => typeof t === 'string').map((t) => t.slice(0, 80)))].slice(0, 20) : [];
  s.fixTexts = Array.isArray(raw?.fixTexts)
    ? [...new Set(raw.fixTexts.filter((t) => typeof t === 'string').map((t) => oneLine(t).slice(0, 80)).filter(Boolean))].slice(0, 10)
    : [];
  return s;
}

/** 무난하지만 평범한 일반 AI 답(체험 모드). 지니 답과 같은 사실을 쓴다. */
export function buildBaselineAnswer(task) {
  return `${task.generic}\n\n덧붙임: ${task.baseNote}`;
}

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu;
const EMOJI_PAIRS = Object.freeze({ work: ['📌', '🙏'], creative: ['✨', '🙂'], growth: ['📚', '💪'] });

function domainOf(task) {
  for (const d of DOMAINS) if (PROOF_TASKS[d].some((t) => t.id === task.id)) return d;
  return 'work';
}

/** 정정 문장이 제목을 요구하는가(자유 규칙 가운데 체험 답이 바꿔 줄 수 있는 것). */
export function asksForTitle(text) {
  return /제목/.test(String(text ?? '')) && !/제목\s*(?:은|는)?\s*(?:빼|없이|필요\s*없|지워)/.test(String(text ?? ''));
}

/** 컴파일된 프로필 신호가 드러나는 지니 답(체험 모드). */
export function buildGenieAnswer(task, rawSignals) {
  const s = sanitizeSignals(rawSignals);
  const has = (key) => s.fixes.includes(key) || (key.startsWith('tag:') && s.tags.includes(key.slice(4)));
  let tone = s.tone ?? 'directness';
  if (has('tag:too_cold') || has('tag:too_stiff')) tone = 'warmth';
  if (has('tag:over_hedging')) tone = 'directness';
  let density = s.density ?? 'evidence';
  if (has('tag:too_vague') || has('tag:too_short')) density = 'evidence';
  if (has('tag:too_long')) density = 'conciseness';
  const noIntro = has('tag:cliche_intro');
  const format = has('tag:too_many_options') ? 'single' : s.format;
  const noExample = has('pref:no_example');
  const addExample = !noExample && (has('tag:too_vague') || has('tag:too_short'));
  const emoji = has('pref:allow_emoji') && !has('tag:emoji_overuse');
  const jargon = has('pref:use_jargon') && !has('tag:jargon');
  const wantsTitle = task.alwaysTitle || has('pref:title') || s.fixTexts.some(asksForTitle);
  const short = has('tag:too_long');

  const deliverable = [];
  if (wantsTitle) deliverable.push(`제목: ${task.title}`);
  if (task.greeting) deliverable.push(task.greeting);
  const conclusion = emoji ? `${EMOJI_PAIRS[domainOf(task)][0]} ${task.conclusion}` : task.conclusion;
  const opening = [];
  if (tone === 'warmth' && !noIntro && !short) opening.push(task.warmOpen, conclusion);
  else if (tone === 'warmth' && !short) opening.push(conclusion, task.warmOpen);
  else opening.push(conclusion);
  deliverable.push(opening.join(' '));
  const body = [density === 'evidence' ? task.evidence : task.concise];
  // 「너무 길어요」를 고친 뒤에는 예시를 붙이지 않는다(나중에 고친 쪽이 앞선 「뜬구름」 태그보다 앞선다).
  if (!short && ((density === 'evidence' && !noExample) || addExample)) body.push(task.example);
  if (jargon && task.jargonIn === 'body') body.push(task.jargon);
  deliverable.push(body.join(' '));
  if (task.signoff) deliverable.push(task.signoff);
  if (emoji) deliverable[deliverable.length - 1] = `${deliverable.at(-1)} ${EMOJI_PAIRS[domainOf(task)][1]}`;

  const note = [];
  if (format) note.push(format === 'single' ? task.single : task.compare);
  if (!short) {
    if (s.collab === 'teacher') note.push(task.teacher);
    else if (s.collab === 'friend' && !has('tag:too_flattering')) note.push(task.friend);
    else if (s.collab === 'comforter' && !has('tag:too_flattering')) note.push(task.comforter);
  }
  if (s.pace && !short) note.push(s.pace === 'speed' ? task.speed : task.quality);
  if (jargon && task.jargonIn === 'note') note.push(task.jargon);
  if (!note.length && !short) note.push(task.defaultNote);

  let text = deliverable.filter(Boolean).join('\n\n');
  if (note.length) text += `\n\n덧붙임: ${note.join(' ')}`;
  if (!emoji) text = text.replace(EMOJI_RE, '').replace(/ {2,}/g, ' ').replace(/ +\n/g, '\n');
  return text;
}

/**
 * 블라인드 비교 쌍(체험 모드). 같은 과제에 대해 일반 답과 지니 답을 만든다.
 * custom은 사용자가 과제를 직접 바꿔 체험 조립이 예시 구조로 답했다는 표시다.
 */
export function generateBeforeAfter({ domain, taskPrompt, signals }) {
  const prompt = oneLine(taskPrompt);
  const known = findProofTask(prompt);
  const task = known ?? customTask(domain, prompt);
  return {
    taskPrompt: prompt,
    taskId: task.id,
    custom: !known,
    baseline: { text: buildBaselineAnswer(task) },
    genie: { text: buildGenieAnswer(task, signals) },
  };
}

// ─── /api/refine: 한 줄 정정 파서 ───────────────────────────────────
// 한 줄을 쉼표와 접속사로 여러 절로 나누고, 절마다 대상(이모지, 예시, 용어, 길이 …)과 방향(넣기, 빼기)을 읽는다.
// 「A 말고 B」는 A를 부정한 절로 읽는다. 사전에 없는 절은 원문을 그대로 살린 자유 규칙(fix:)이 된다.

const FROM_TAG = (tag) => ({
  key: tag,
  targetLayer: 'styleRules',
  canonicalKey: `tag:${tag}`,
  ruleText: REJECT_TAGS[tag].ruleText,
  shortText: REJECT_TAGS[tag].shortText,
  label: REJECT_TAGS[tag].label,
  tag,
});

const PREF_RULES = Object.freeze({
  allow_emoji: {
    key: 'allow_emoji',
    targetLayer: 'styleRules',
    canonicalKey: 'pref:allow_emoji',
    ruleText: '이모지를 모두 빼는 대신 어울리는 자리에 한두 개 곁들인다 (글에 가벼운 표정이 있으면 좋겠다고 했기 때문)',
    shortText: '어울리는 자리에 이모지를 한두 개 곁들인다.',
    label: '이모지 한두 개 넣기',
  },
  no_example: {
    key: 'no_example',
    targetLayer: 'styleRules',
    canonicalKey: 'pref:no_example',
    ruleText: '예시를 덧붙이는 대신 핵심 내용만 바로 쓴다 (예시는 빼 달라고 했기 때문)',
    shortText: '예시 없이 핵심 내용만 바로 쓴다.',
    label: '예시 빼기',
  },
  use_jargon: {
    key: 'use_jargon',
    targetLayer: 'styleRules',
    canonicalKey: 'pref:use_jargon',
    ruleText: '쉬운 말로 풀어 쓰는 대신 그 분야의 전문 용어를 그대로 쓴다 (정확한 용어가 더 빨리 읽히기 때문)',
    shortText: '쉬운 말로 풀지 않고 전문 용어를 그대로 쓴다.',
    label: '전문 용어 쓰기',
  },
  directness: {
    key: 'directness',
    targetLayer: 'voice',
    canonicalKey: 'axis:tone',
    ruleText: '돌려 말하는 대신 첫 문장에 결론을 단호하게 말한다 (비교한 답을 보고 직접 고쳐 달라고 했기 때문)',
    shortText: '돌려 말하지 않고 첫 문장에 결론을 단호하게 말한다.',
    label: '단호한 말투',
    polarity: 1,
  },
  warmth: {
    key: 'warmth',
    targetLayer: 'voice',
    canonicalKey: 'axis:tone',
    ruleText: '딱딱한 통보 대신 상황을 먼저 짚는 따뜻한 말투로 쓴다 (비교한 답을 보고 직접 고쳐 달라고 했기 때문)',
    shortText: '딱딱한 통보 대신 상황을 먼저 짚는 따뜻한 말투로 쓴다.',
    label: '따뜻한 말투',
    polarity: -1,
  },
  compare: {
    key: 'compare',
    targetLayer: 'voice',
    canonicalKey: 'dilemma:dilemma_voice_format',
    ruleText: '하나만 밀어붙이는 대신 두 가지 안을 장단점과 함께 나란히 비교한다 (직접 견주어 보고 고르고 싶기 때문)',
    shortText: '결정이 필요하면 두 가지 안을 장단점과 함께 나란히 비교한다.',
    label: '두 안 비교',
    polarity: -1,
  },
});

const NEGATIVE = /(빼|없이|없애|말고|줄여|그만|쓰지\s*마|넣지\s*마|붙이지\s*마|많아|많다|많고|과하|과해|싫|자제|금지|덜|필요\s*없|생략|지워|거슬)/;
const POSITIVE = /(넣어|써\s*줘|써줘|써\s*주|추가|붙여|살려|곁들|많이|더\s*넣|있으면|좋겠)/;
// 서술어 자체를 부정하는 말(「싫어」「~지 마」「~지 말고」「안 써」). 대상을 빼는 「빼」「줄여」와 달리 원하는 방향을 뒤집는다.
const DENY = /(싫|지\s*마|지\s*말|지\s*않|그만|필요\s*없|자제|(?:^|\s)안\s*(?:해|했|하지|하면|써|쓰|넣|붙|줘|돼|되|좋))/u;
// 빼기를 부정한 이중부정(「빼지 마」「빼지 말고」)은 남기거나 넣으라는 뜻이다.
const DOUBLE_NEG = /(빼|없애|지우|지워|생략하|줄이)지\s*(?:마|말|않)/u;

/** 절 하나에서 대상별 규칙을 찾는다. negated는 「A 말고」의 A처럼 이름씨가 부정된 절. */
function clauseRules(clause, negated) {
  const out = [];
  const dbl = DOUBLE_NEG.test(clause);
  const deny = !dbl && (negated || DENY.test(clause));
  const neg = !dbl && (negated || NEGATIVE.test(clause) || DENY.test(clause));
  const pos = dbl || (!negated && POSITIVE.test(clause));
  let object = false;

  if (/(이모지|이모티콘)/.test(clause)) {
    object = true;
    // 「이모지 좀 넣어 줘」「이모지 빼지 마」는 넣기, 「이모지 빼 줘」「이모지가 많아」는 빼기. 방향어가 없으면 불만으로 읽는다.
    out.push(pos && !neg ? PREF_RULES.allow_emoji : FROM_TAG('emoji_overuse'));
  }
  if (/(예시|예를|사례)/.test(clause)) {
    object = true;
    out.push(neg ? PREF_RULES.no_example : FROM_TAG('too_vague'));
  }
  if (/(전문\s*용어|전문용어|업계\s*용어)/.test(clause)) {
    object = true;
    out.push(neg ? FROM_TAG('jargon') : PREF_RULES.use_jargon);
  } else if (/(쉬운\s*말|쉽게)/.test(clause)) {
    object = true;
    // 「쉬운 말 말고」「쉽게 풀지 마」는 쉬운 말을 부정했으니 전문 용어 쪽이다.
    out.push(deny ? PREF_RULES.use_jargon : FROM_TAG('jargon'));
  } else if (/(어려운\s*말|어려운\s*용어|용어가\s*어려|어려워)/.test(clause)) {
    object = true;
    out.push(FROM_TAG('jargon'));
  }
  if (/(목록|글머리|번호\s*매기|나열)/.test(clause)) {
    object = true;
    out.push(FROM_TAG('list_overuse'));
  }
  if (/(서론|인사말|인사\s*빼|도입이|도입부|결론부터|결론\s*먼저|요점부터|본론부터|핵심부터)/.test(clause)) {
    out.push(FROM_TAG('cliche_intro'));
  }
  // 길이: 불만(「너무 길어」「너무 짧아」)은 그대로, 바람(「자세히」「짧게」)은 부정되면 반대쪽으로 읽는다.
  if (/(너무\s*짧)/.test(clause)) out.push(FROM_TAG('too_short'));
  else if (/(더\s*길게|길게|자세히|자세하게|더\s*설명|이유도|이유를|풍부)/.test(clause)) out.push(FROM_TAG(deny ? 'too_long' : 'too_short'));
  else if (/(짧게|간단히|간단하게|간결|압축|요약해)/.test(clause)) out.push(FROM_TAG(deny ? 'too_short' : 'too_long'));
  else if (/(길어|길다|길고|장황|분량)/.test(clause) || (!object && /(줄여)/.test(clause))) out.push(FROM_TAG('too_long'));
  if (/(딱딱|문어체|보고서\s*말투|기계적)/.test(clause)) out.push(FROM_TAG('too_stiff'));
  if (/(차갑|건조|냉정|정이\s*없)/.test(clause)) out.push(FROM_TAG('too_cold'));
  if (/(단호|직설|딱\s*잘라)/.test(clause)) out.push(deny ? PREF_RULES.warmth : PREF_RULES.directness);
  else if (/(돌려\s*말|애매|얼버무|확실하게|분명하게)/.test(clause)) out.push(FROM_TAG('over_hedging'));
  if (/(칭찬|아부|듣기\s*좋은|비위)/.test(clause)) out.push(FROM_TAG('too_flattering'));
  if (/(하나만|추천안|하나로|골라\s*줘|골라줘)/.test(clause) && !/(이모지|예시)/.test(clause)) out.push(deny ? PREF_RULES.compare : FROM_TAG('too_many_options'));
  if (/(비교|두\s*가지\s*안|두\s*안|장단점)/.test(clause)) out.push(deny ? FROM_TAG('too_many_options') : PREF_RULES.compare);
  if (/(부드럽|따뜻|다정|공감)/.test(clause)) out.push(deny ? PREF_RULES.directness : PREF_RULES.warmth);
  return out;
}

const SPLIT_RE = /(,|，|\/|그리고|하고|빼고|는데|지만|말고|[.!?;\n])/u;
// 「~지 말고」의 「~지」는 서술어 부정이다. 「이모지·메시지」처럼 「지」로 끝나는 이름씨는 빼고 본다.
const VERB_JI = /[가-힣]지$/u;
const NOUN_JI = /(이모지|메시지|페이지|이미지)$/u;

/**
 * 한 줄을 절로 나눈다. 「빼고」와 「~지 말고」는 앞 절에 붙여 그 절의 서술어 부정으로 읽고,
 * 「A 말고」처럼 이름씨 바로 뒤의 「말고」만 앞 절을 부정된 절(negated)로 표시한다.
 */
export function splitClauses(line) {
  const tokens = String(line).split(SPLIT_RE);
  const clauses = [];
  for (let i = 0; i < tokens.length; i += 2) {
    let text = oneLine(tokens[i]);
    const sep = tokens[i + 1] ?? '';
    let negated = false;
    if (sep === '빼고' && text) text = `${text} 빼고`;
    else if (sep === '말고' && text) {
      if (VERB_JI.test(text) && !NOUN_JI.test(text)) text = `${text} 말고`;
      else negated = true;
    }
    if (text) clauses.push({ text, negated });
  }
  return clauses;
}

// 「이모지 빼지 말고 넣어 줘」의 「넣어 줘」처럼 대상 없이 방향만 되풀이한 절은 자유 규칙으로 만들지 않는다.
const BARE_DIRECTION = /^(?:(?:그냥|대신|좀|더|꼭)\s*)*(?:넣어|써|살려|붙여|남겨|둬|해|골라|그대로\s*둬)\s*(?:줘요|줘|주세요|요|라)?$/u;

function freeRule(clause, reason) {
  const quoted = clipExcerpt(clause, 60);
  const sentence = /[.!?]$/.test(quoted) ? quoted : `${quoted}.`;
  const title = asksForTitle(clause);
  return {
    key: 'fix',
    targetLayer: 'styleRules',
    canonicalKey: `fix:${hash32(normalize(clause)).toString(16).padStart(8, '0')}`,
    ruleText: `지난 답의 아쉬운 점 대신 이렇게 고친다: ${sentence.replace(/\.$/, '')} (블라인드 비교 뒤 직접 고쳐 달라고 했기 때문)`,
    shortText: sentence,
    label: quoted,
    reason,
    matched: 'free_text',
    axisHint: null,
    demoApplicable: title,
    freeText: clause,
  };
}

const AXIS_HINT = Object.freeze({
  too_long: 'conciseness', too_short: 'evidence', too_vague: 'evidence', no_example: 'conciseness',
  directness: 'directness', warmth: 'warmth', too_cold: 'warmth', too_stiff: 'warmth', over_hedging: 'directness', cliche_intro: 'directness',
});

/**
 * 사용자 한 줄 정정을 구조화 규칙 목록으로 바꾼다(결정적).
 * 하위 호환을 위해 첫 규칙의 필드(rule, key, ruleText, shortText, axisHint, label)도 맨 위에 함께 싣는다.
 * @returns {{ ok: true, rules: object[], rule: object, key, ruleText, shortText, axisHint, label } | { ok: false, error }}
 */
export function parseCorrection(text) {
  const line = oneLine(text).slice(0, 200);
  if (!line) return { ok: false, error: 'empty_feedback' };
  const reason = `블라인드 비교 뒤 직접 고친 말: ${clipExcerpt(line, 60)}`;
  const rules = [];
  const seen = new Set();
  const pushRule = (made) => {
    // 같은 기억 칸(canonicalKey)에는 마지막에 읽은 방향 하나만 남긴다.
    const id = made.canonicalKey;
    if (seen.has(id)) {
      const idx = rules.findIndex((r) => r.canonicalKey === id);
      if (idx >= 0) rules.splice(idx, 1);
    }
    seen.add(id);
    rules.push(made);
  };
  for (const clause of splitClauses(line)) {
    const found = clauseRules(clause.text, clause.negated);
    if (found.length) {
      for (const made of found) {
        const rule = {
          key: made.key,
          targetLayer: made.targetLayer,
          canonicalKey: made.canonicalKey,
          ruleText: made.ruleText,
          shortText: made.shortText,
          label: made.label,
          reason,
          matched: made.tag ?? made.key,
          axisHint: AXIS_HINT[made.key] ?? null,
          demoApplicable: DEMO_APPLICABLE_KEYS.includes(made.canonicalKey),
        };
        // 방향이 정해진 정정(말투, 선택지 꼴)은 방향을 함께 실어 모순 감지와 체험 답에 쓰게 한다.
        if (made.polarity === 1 || made.polarity === -1) rule.polarity = made.polarity;
        pushRule(rule);
      }
    } else if (!clause.negated && !BARE_DIRECTION.test(clause.text) && [...clause.text.replace(/\s/g, '')].length >= 3) {
      pushRule(freeRule(clause.text, reason));
    }
  }
  if (!rules.length) rules.push(freeRule(line, reason));
  const first = rules[0];
  return {
    ok: true,
    rules,
    rule: first,
    key: first.key,
    ruleText: first.ruleText,
    shortText: first.shortText,
    axisHint: first.axisHint,
    label: first.label,
  };
}

/** 예전 이름(호환). */
export const parseFeedback = parseCorrection;
