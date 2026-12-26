var App = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // <stdin>
  var stdin_exports = {};
  __export(stdin_exports, {
    count: () => count,
    find: () => find,
    read: () => read
  });

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/old-safari.mjs
  var TIMES = /(?:([*+?])|\{(\d+)(?:(,)(\d*))?\})(\??)/y;
  var GROUP = /\((?:\?(?:([:=!])|<([=!])|<([A-Za-z_$][\w$]*)>))?/y;
  var EDGE = /\^|\$|\\[bB]/y;
  var ONE = /\\(?:u[\da-f]{4}|x[\da-f]{2}|c[a-z]|[^])|\[(?:\\[^]|[^\]\\])*\]|[^]/iy;
  var ONE_U = /\\(?:u\{[\da-f]+\}|u[\da-f]{4}|x[\da-f]{2}|c[a-z]|p\{[^}]*\}|[^])|\[(?:\\[^]|[^\]\\])*\]|[^]/iuy;
  function compile(Native, src, flags) {
    const u = flags.includes("u"), lines3 = flags.includes("m"), each = flags.replace(/[gmy]/g, "");
    const bad = () => new SyntaxError(`Invalid regular expression: /${src}/${flags}`);
    if (/[dv]/.test(flags)) throw bad();
    let text = "", end = 0, at = 0, count2 = 0;
    const from = [], to = [], open = [], names = [], cuts = [];
    const high = (i) => (text.charCodeAt(i) & 64512) === 55296, low = (i) => (text.charCodeAt(i) & 64512) === 56320;
    const step = (i, back) => back ? i <= 0 ? -1 : i - (u && low(i - 1) && high(i - 2) ? 2 : 1) : i >= text.length ? -1 : i + (u && high(i) && low(i + 1) ? 2 : 1);
    const hold = (a, b) => b > a ? [from.slice(a + 1, b + 1), to.slice(a + 1, b + 1)] : null;
    const put = (a, held) => {
      if (held) for (let j = 0; j < held[0].length; j++) {
        from[a + 1 + j] = held[0][j];
        to[a + 1 + j] = held[1][j];
      }
    };
    const take = (re) => {
      re.lastIndex = at;
      const got = re.exec(src);
      if (got) at = re.lastIndex;
      return got;
    };
    function tester(raw) {
      if (raw.length === 1 && !each.includes("i") && !".*+?{}]".includes(raw)) return (c) => c === raw;
      const re = new Native(`^(?:${raw})$`, each), seen = /* @__PURE__ */ new Map();
      return (c) => {
        let hit2 = seen.get(c);
        if (hit2 === void 0) seen.set(c, hit2 = re.test(c));
        return hit2;
      };
    }
    const isWord = tester("\\w"), word = (i) => i >= 0 && i < text.length && isWord(text[i]);
    const atEnd = (i) => lines3 && /[\n\r\u2028\u2029]/.test(text[i]);
    const edges = { "^": (i) => i === 0 || atEnd(i - 1), $: (i) => i === text.length || atEnd(i), "\\b": (i) => word(i - 1) !== word(i), "\\B": (i) => word(i - 1) === word(i) };
    function ways() {
      const list = [row()];
      while (src[at] === "|") {
        at++;
        list.push(row());
      }
      if (list.length === 1) return list[0];
      return (k, back) => {
        const all = list.map((way) => way(k, back));
        return (i) => {
          for (const way of all) if (way(i)) return true;
          return false;
        };
      };
    }
    function row() {
      const list = [];
      while (at < src.length && src[at] !== "|" && src[at] !== ")") list.push(piece());
      return (k, back) => (back ? list : [...list].reverse()).reduce((next, part) => part(next, back), k);
    }
    function piece() {
      const start = at, first = count2, cut = cuts.length, edge = take(EDGE);
      if (edge) {
        const is = edges[edge[0]];
        return (k) => (i) => is(i) && k(i);
      }
      const group = take(GROUP);
      if (!group) {
        const raw = take(u ? ONE_U : ONE)[0];
        if (/^\\[1-9k]/.test(raw)) throw bad();
        return repeat(one(tester(raw)), first);
      }
      const [, ahead, behind, name] = group;
      if (src[at] === "?") throw bad();
      const no = ahead || behind ? 0 : ++count2;
      if (name) names.push([name, no]);
      const body = ways();
      if (src[at++] !== ")") throw bad();
      if (behind || ahead === "!" && cuts.length > cut) cuts.splice(cut, Infinity, [start, at]);
      if (behind) return look(body, behind === "!", true, first, count2);
      return repeat(no ? capture(body, no) : ahead === ":" ? body : look(body, ahead === "!", false, first, count2), first);
    }
    function one(is) {
      const part = (k, back) => (i) => {
        const j = step(i, back);
        return j >= 0 && is(back ? text.slice(j, i) : text.slice(i, j)) && k(j);
      };
      return Object.assign(part, { is });
    }
    function capture(body, no) {
      return (k, back) => {
        const run2 = body((j) => {
          const f = from[no], t = to[no], i = open[no];
          from[no] = back ? j : i;
          to[no] = back ? i : j;
          if (k(j)) return true;
          from[no] = f;
          to[no] = t;
          return false;
        }, back);
        return (i) => {
          const was = open[no];
          open[no] = i;
          if (run2(i)) return true;
          open[no] = was;
          return false;
        };
      };
    }
    function look(body, not, behind, a, b) {
      return (k) => {
        const run2 = body(() => true, behind);
        return (i) => {
          const held = hold(a, b);
          if (run2(i) !== not && k(i)) return true;
          put(a, held);
          return false;
        };
      };
    }
    function repeat(part, first) {
      const times = take(TIMES);
      if (!times) return part;
      const [, sign, least, comma2, most, lazy] = times, last = count2, { is } = part;
      const min = sign ? Number(sign === "+") : Number(least), max = sign ? sign === "?" ? 1 : Infinity : !comma2 ? min : most ? Number(most) : Infinity;
      if (is) return (k, back) => (i) => {
        let n = 0;
        const more2 = () => {
          const j = n < max ? step(i, back) : -1;
          if (j < 0 || !is(back ? text.slice(j, i) : text.slice(i, j))) return false;
          i = j;
          n++;
          return true;
        };
        while (n < min) if (!more2()) return false;
        if (lazy) {
          while (!k(i)) if (!more2()) return false;
          return true;
        }
        while (more2()) ;
        while (!k(i)) {
          if (n-- <= min) return false;
          i = step(i, !back);
        }
        return true;
      };
      return (k, back) => {
        let n = 0, begun = -1;
        const again = part((j) => !(n > min && j === begun) && turn(j), back);
        const turn = (i) => {
          const was = n, before = begun;
          if (lazy && was >= min && k(i)) return true;
          if (was < max) {
            const held = hold(first, last);
            for (let c = first + 1; c <= last; c++) from[c] = to[c] = void 0;
            n = was + 1;
            begun = i;
            if (again(i)) return true;
            n = was;
            begun = before;
            put(first, held);
          }
          return !lazy && was >= min && k(i);
        };
        return (i) => {
          const was = n, before = begun;
          n = 0;
          begun = -1;
          if (turn(i)) return true;
          n = was;
          begun = before;
          return false;
        };
      };
    }
    const whole = ways();
    if (at < src.length) throw bad();
    const run = whole((i) => {
      end = i;
      return true;
    }, false);
    const loose = cuts.reduceRight((s, [a, b]) => s.slice(0, a) + "(?:)" + s.slice(b), src);
    return {
      src,
      loose,
      next: new Native(loose, `${each}${lines3 ? "m" : ""}g`),
      here: new Native(loose, `${each}${lines3 ? "m" : ""}y`),
      match(s, i) {
        text = s;
        for (let c = 1; c <= count2; c++) from[c] = to[c] = void 0;
        if (u && low(i) && high(i - 1) || !run(i)) return null;
        const out = [s.slice(i, end)];
        for (let c = 1; c <= count2; c++) out.push(from[c] === void 0 ? void 0 : s.slice(from[c], to[c]));
        const groups = names.length ? Object.assign(/* @__PURE__ */ Object.create(null), Object.fromEntries(names.map(([name, no]) => [name, out[no]]))) : void 0;
        return { out: Object.assign(out, { index: i, input: s, groups }), end };
      }
    };
  }
  function withLookbehind(Native) {
    const made = /* @__PURE__ */ new Map();
    const programOf = (src, flags) => {
      const key = `${flags}/${src}`;
      if (!made.has(key)) made.set(key, compile(Native, src, flags));
      return made.get(key);
    };
    class Lookbehind extends Native {
      constructor(p, f) {
        const flags = String(f ?? p.flags ?? ""), program = programOf(String(p.source ?? p), flags);
        super(program.loose, flags);
        Object.defineProperty(this, "program", { value: program });
      }
      get source() {
        return this.program.src;
      }
      exec(value) {
        const s = String(value), { program, sticky } = this, keep = sticky || this.global, find2 = sticky ? program.here : program.next;
        for (let i = keep ? this.lastIndex : 0; i <= s.length; ) {
          find2.lastIndex = i;
          const near2 = find2.exec(s);
          if (!near2) break;
          const got = program.match(s, near2.index);
          if (got) {
            if (keep) this.lastIndex = got.end;
            return got.out;
          }
          if (sticky) break;
          i = near2.index + (this.unicode && s.codePointAt(near2.index) > 65535 ? 2 : 1);
        }
        if (keep) this.lastIndex = 0;
        return null;
      }
    }
    const build = (p, f) => {
      if (p instanceof Lookbehind) return new Lookbehind(p, f);
      try {
        return new Native(p, f);
      } catch (error) {
        if (!/\(\?<[=!]/.test(p?.source ?? p)) throw error;
        return new Lookbehind(p, f);
      }
    };
    return new Proxy(Native, {
      construct: (_, [p, f]) => build(p, f),
      apply: (_, __, [p, f]) => p instanceof Native && f === void 0 ? p : build(p, f)
    });
  }
  var knows = true;
  try {
    knows = new RegExp("(?<!a)b").test("cb");
  } catch {
    knows = false;
  }
  if (!knows) globalThis.RegExp = withLookbehind(RegExp);

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/study-shape.mjs
  var MAX_TOPIK = 6;
  var EDUCATION_IDS = Object.freeze(["graduated", "expected", "none"]);
  var CONSENT_LANGS = Object.freeze(["ko", "en", "mn"]);
  var MAX_STUDY_DOCUMENT_BYTES = 64 * 1024;
  var isDay = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z")) && (/* @__PURE__ */ new Date(v + "T00:00:00Z")).toISOString().slice(0, 10) === v;

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/study-data.mjs
  var RULE_STATUS = Object.freeze(["in-force", "announced"]);
  var LEVELS = Object.freeze(["language", "undergraduate"]);
  var REGIONS = Object.freeze(["local", "metro"]);
  var VISAS = Object.freeze(["D-2", "D-4"]);
  var IMAGE_IDS = Object.freeze(["univ-a", "univ-b", "univ-c"]);
  var TONES = Object.freeze(["lapis", "meadow", "ink", "coral"]);
  var MOJ_2026 = Object.freeze({
    title: Object.freeze({ ko: "법무부 2026-10-07 보도자료", en: "Ministry of Justice press release, 2026-10-07" }),
    url: "https://www.moj.go.kr/bbs/moj/182/611170/artclView.do"
  });
  var KVAC_D2 = Object.freeze({
    title: Object.freeze({ ko: "주몽골대사관 비자신청센터 유학(D-2) 안내", en: "Korea Visa Application Center in Mongolia, Study (D-2) guide" }),
    url: "https://www.visaforkorea.mn/ko/study-visa-d-2-1d-2-4"
  });
  var KVAC_D4 = Object.freeze({
    title: Object.freeze({ ko: "주몽골대사관 비자신청센터 어학연수(D-4-1) 안내", en: "Korea Visa Application Center in Mongolia, Language trainee (D-4-1) guide" }),
    url: "https://www.visaforkorea.mn/ko/korean-language-trainee-d-4-1"
  });
  var RULES = Object.freeze([
    { id: "finance-d2-local", kind: "finance", visa: "D-2", region: "local", won: 16e6, status: "in-force", basis: "2023-07-03", inCurrentGuide: true, source: MOJ_2026, checkedAt: "2026-12-25" },
    { id: "finance-d2-metro", kind: "finance", visa: "D-2", region: "metro", won: 2e7, status: "in-force", basis: "2023-07-03", inCurrentGuide: true, source: MOJ_2026, checkedAt: "2026-12-25" },
    { id: "finance-d4-local", kind: "finance", visa: "D-4", region: "local", won: 8e6, status: "in-force", basis: "2023-07-03", inCurrentGuide: true, source: KVAC_D4, checkedAt: "2026-12-25" },
    { id: "finance-d4-metro", kind: "finance", visa: "D-4", region: "metro", won: 1e7, status: "in-force", basis: "2023-07-03", inCurrentGuide: true, source: KVAC_D4, checkedAt: "2026-12-25" },
    // 몽골에서 신청할 때 잔고 증명서를 내는 방법. 대조에는 쓰지 않고 재정 칸 아래 안내로 보인다.
    { id: "finance-proof-mn-d2", kind: "finance-proof", visa: "D-2", issuedWithinDays: 14, heldDays: 30, status: "in-force", basis: "2026-11-21", source: KVAC_D2, checkedAt: "2026-12-25" },
    { id: "finance-proof-mn-d4", kind: "finance-proof", visa: "D-4", issuedWithinDays: 14, heldDays: 30, status: "in-force", basis: "2026-11-21", source: KVAC_D4, checkedAt: "2026-12-25" },
    // 계획 발표: 대조에는 쓰지 않고 안내 글로만 보인다. 시행일이 정해지면 in-force 규칙으로 바꾼다.
    { id: "finance-topik4-waiver", kind: "finance-waiver", topik: 4, status: "announced", basis: "2026-10-07", source: MOJ_2026, checkedAt: "2026-12-25" }
  ].map(Object.freeze));
  var L = (ko, en) => Object.freeze({ ko, en });
  var ACCREDIT_STATUS = Object.freeze(["top", "certified", "unlisted", "restricted"]);
  var ACCREDIT_2025 = Object.freeze({
    title: L("교육부 · 법무부 2026-02-12 보도자료(2025년 교육국제화역량 인증 결과)", "Ministry of Education and Ministry of Justice press release, 2026-02-12 (2025 accreditation results)"),
    url: "https://www.moj.go.kr/bbs/moj/182/603491/artclView.do"
  });
  var accredited = (status) => Object.freeze({ id: "accreditation-2025", status, round: 2025, source: ACCREDIT_2025, checkedAt: "2026-12-04" });
  var ACCREDIT_COURSE = Object.freeze({ language: L("어학연수과정", "language program"), undergraduate: L("학위과정", "degree program") });
  function accreditationLine(p) {
    const a = p && p.accreditation;
    if (!a) return null;
    const c = ACCREDIT_COURSE[p.level] || ACCREDIT_COURSE.undergraduate;
    if (a.status === "top") return L(`교육부와 법무부의 ${a.round}년 평가에서 우수 인증 대학으로 뽑혔어요(${c.ko}).`, `Top-certified by the Ministries of Education and Justice in the ${a.round} review (${c.en}).`);
    if (a.status === "certified") return L(`교육부와 법무부가 인증한 대학이에요(${a.round}년 평가, ${c.ko}). 우수 인증 대학은 아니에요.`, `Certified by the Ministries of Education and Justice (${a.round} review, ${c.en}). Not a top-certified university.`);
    if (a.status === "restricted") return L(`${a.round}년 평가에서 비자정밀 심사대학으로 정해져 1년 동안 비자 발급이 원칙적으로 막혀요.`, `Named a visa-restricted university in the ${a.round} review: as a rule, no student visas are issued for one year.`);
    return L(`${a.round}년 인증 대학 명단(${c.ko})에 없어요. 비자 심사에서 대학의 관리 능력과 내 학력 · 재정을 더 따져요.`, `Not on the ${a.round} certified list (${c.en}). Visa screening looks more closely at the school and at your education and finances.`);
  }
  var ACCREDIT_STALE_DAYS = 90;
  function accreditationStale(a, now2 = /* @__PURE__ */ new Date(), days = ACCREDIT_STALE_DAYS) {
    if (!a || typeof a.checkedAt !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(a.checkedAt)) return false;
    const t = now2 instanceof Date ? now2.getTime() : new Date(now2).getTime();
    return Math.floor((t + 9 * 36e5) / 864e5) - Date.parse(a.checkedAt + "T00:00:00Z") / 864e5 > days;
  }
  var AFTER_NOTES = Object.freeze(["interview", "result", "pay", "letter", "visa", "start"]);
  var after = (starts, rounds, notes = {}, payAbout = null) => Object.freeze({
    starts,
    payAbout,
    notes: Object.freeze(notes),
    rounds: Object.freeze(rounds.map(([round, interview, result, pay, letter = null]) => Object.freeze({
      round,
      interview: interview && Object.freeze(interview),
      result,
      pay: pay && Object.freeze(pay),
      letter
    })))
  });
  var MONEY_PERIODS = Object.freeze(["perSemester", "perYear", "oneTime"]);
  var YEARLY_COSTS = Object.freeze({ tuition: "perYear", dorm: "perYear", living: "perYear" });
  var ENTRY_AWARDS = Object.freeze({ ...YEARLY_COSTS, won: "perSemester", tuitionRate: "perSemester" });
  var EXAMPLE_AWARDS = Object.freeze({ ...YEARLY_COSTS, won: "oneTime", tuitionRate: "perSemester" });
  var ONE_TIME_LABELS = Object.freeze({
    application: L("전형료", "Application fee"),
    "application-and-books": L("전형료와 교재비", "Application and textbooks"),
    insurance: L("보험료", "Insurance")
  });
  var JBNU_LANGUAGE_FEE_NOTICE = Object.freeze({
    title: L("전북대학교 한국어 연수과정 등록금 및 전형료 인상 안내", "Jeonbuk National University Korean language tuition and application fee increase"),
    url: "https://wz3.jbnu.ac.kr/bbs/lec_korean/1603/400331/artclView.do"
  });
  function annualizeWon(won2, period, { semestersPerYear, paidSemesters } = {}) {
    if (!Number.isSafeInteger(won2) || won2 < 0 || !MONEY_PERIODS.includes(period)) {
      throw new TypeError("Invalid study data: amount or period");
    }
    if (period !== "perSemester") {
      if (paidSemesters !== void 0) throw new TypeError("Invalid study data: paidSemesters for " + period);
      return won2;
    }
    const count2 = paidSemesters === void 0 ? semestersPerYear : paidSemesters;
    if (!Number.isSafeInteger(semestersPerYear) || semestersPerYear < 1 || !Number.isSafeInteger(count2) || count2 < 1 || count2 > semestersPerYear || !Number.isSafeInteger(won2 * count2)) {
      throw new TypeError("Invalid study data: semester count or amount");
    }
    return won2 * count2;
  }
  var MNT_RATE = Object.freeze({ perWon: 2.71, rateDate: "2026-12-24", source: Object.freeze({ title: L("몽골은행 공식 환율", "Bank of Mongolia official exchange rate"), url: "https://www.mongolbank.mn/en/currency-rates" }) });
  var MNT_PER_WON_RANGE = Object.freeze([1, 6]);
  var PROGRAMS = Object.freeze([
    {
      id: "example-a-ug",
      example: true,
      name: L("예시대학 A", "Example University A"),
      place: L("전북 전주", "Jeonju, Jeonbuk"),
      region: "local",
      level: "undergraduate",
      visa: "D-2",
      majors: L("경영 · 컴퓨터 · 간호", "Business · Computing · Nursing"),
      image: "univ-a",
      requires: { education: "highschool", gradePct: 70, topik: 3 },
      periods: EXAMPLE_AWARDS,
      semestersPerYear: 2,
      tuitionBySemester: "equal",
      scholarshipTerms: 2,
      costs: { tuition: 64e5, dorm: 18e5, living: 6e6 },
      scholarship: [{ topik: 3, tuitionRate: 0.3 }, { topik: 4, tuitionRate: 0.5 }],
      applyOpens: "2027-01-21",
      accreditation: null,
      source: null,
      checkedAt: null
    },
    {
      id: "example-b-lang",
      example: true,
      name: L("예시대학 B 한국어교육원", "Example University B Korean Language Institute"),
      place: L("전북 익산", "Iksan, Jeonbuk"),
      region: "local",
      level: "language",
      visa: "D-4",
      majors: L("한국어 과정 1년", "One-year Korean language program"),
      image: "univ-b",
      requires: { education: "highschool", gradePct: 60, topik: 0 },
      periods: YEARLY_COSTS,
      costs: { tuition: 52e5, dorm: 16e5, living: 54e5 },
      scholarship: [],
      applyOpens: "2026-12-31",
      accreditation: null,
      source: null,
      checkedAt: null
    },
    {
      id: "example-c-ug",
      example: true,
      name: L("예시대학 C", "Example University C"),
      place: L("충남 천안", "Cheonan, Chungnam"),
      region: "local",
      level: "undergraduate",
      visa: "D-2",
      majors: L("기계 · 호텔 · 디자인", "Mechanical · Hospitality · Design"),
      image: "univ-c",
      requires: { education: "highschool", gradePct: 75, topik: 4 },
      periods: EXAMPLE_AWARDS,
      semestersPerYear: 2,
      tuitionBySemester: "equal",
      scholarshipTerms: 2,
      costs: { tuition: 68e5, dorm: 2e6, living: 66e5 },
      scholarship: [{ topik: 4, tuitionRate: 0.4 }, { topik: 5, tuitionRate: 0.6 }],
      applyOpens: "2027-02-04",
      accreditation: null,
      source: null,
      checkedAt: null
    },
    // ── 대학이 공개한 모집 요강에서 옮긴 실제 과정(2026-11-21 확인). 협약 대학이 아니다(partner: false). ──
    // 금액 · 일정 · 조건은 요강 원문에서 직접 읽은 값이다. 원문에 없는 값(생활비 등)은 null로 둔다.
    {
      id: "jbnu-ug",
      example: false,
      partner: false,
      name: L("전북대학교", "Jeonbuk National University"),
      place: L("전북 전주", "Jeonju, Jeonbuk"),
      region: "local",
      level: "undergraduate",
      visa: "D-2",
      majors: L("신입학 · 외국인 전형", "Freshman · international admission"),
      intake: "2027-spring",
      term: L("2027년 3월 입학", "March 2027 intake"),
      image: null,
      tone: "lapis",
      requires: { education: "highschool", gradePct: 0, topik: 2 },
      requiresNote: L(
        "TOPIK 2급으로 입학하면 입학 직후 전북대 한국어연수과정 2개 학기를 꼭 들어야 해요. 국내 한국어학당 4급반 수료나 전북대 자체시험 2급으로도 지원할 수 있어요. 고교 성적의 최저 기준은 없고 서류와 면접 총점 60점 이상이 합격 기준이에요. 검정고시는 인정하지 않아요. 졸업하려면 TOPIK 4급이 필요해요.",
        "If you enter with TOPIK level 2, you must complete two terms of the university’s Korean language program right after admission. Completing level 4 at a Korean language institute in Korea, or level 2 on the university’s own test, also qualifies. There is no minimum school grade; you need 60 points or more across document review and interview. School-leaving equivalency exams are not accepted. TOPIK level 4 is required to graduate."
      ),
      periods: ENTRY_AWARDS,
      semestersPerYear: 2,
      tuitionBySemester: "equal",
      scholarshipTerms: 1,
      costs: { tuition: annualizeWon(2016e3, "perSemester", { semestersPerYear: 2 }), dorm: annualizeWon(1377240, "perSemester", { semestersPerYear: 2 }), living: null },
      dormLabel: L("두 학기 · 3인실 · 평일 세 끼 포함", "Two semesters · triple room · weekday meals included"),
      oneTimeCosts: [{ kind: "application", won: 8e4, period: "oneTime" }],
      costsNote: L(
        "등록금은 인문 · 사회과학 · 경상대학 기준이에요(한 학기 2,016,000원). 공과대학은 한 학기 2,704,000원, 예술대학은 2,779,000원이에요. 기숙사는 2027년 1학기 참빛관 3인실, 평일 세 끼 포함 한 학기 1,377,240원 기준이에요(관리비 661,200원, 식비 716,040원). 남학생은 식사 없는 대동관 2인실(한 학기 595,000원)도 신청할 수 있어요. 이 금액은 전북대 생활관 누리집(likehome.jbnu.ac.kr) 공지에 있고 학사일정에 따라 조금 바뀔 수 있어요. 등록금은 2026학년도 2학기 금액이라 2027년에는 달라질 수 있어요.",
        "Tuition is for humanities, social sciences and commerce (₩2,016,000 per semester). Engineering is ₩2,704,000 and arts ₩2,779,000 per semester. The dormitory figure is Chambit Hall for spring 2027, triple room with three weekday meals, ₩1,377,240 per semester (room ₩661,200, meals ₩716,040). Male students can also apply for a double room in Daedong Hall without meals (₩595,000 per semester). These fees are posted on the dormitory site (likehome.jbnu.ac.kr) and may shift slightly. Tuition is for the second semester of 2026 and may change in 2027."
      ),
      scholarship: [{ topik: 5, won: 820500 }, { topik: 6, won: 2016e3 }],
      scholarshipNote: L(
        "신입생 장학금은 첫 학기에만 줘요. TOPIK 5급은 수업료2의 50%(인문 계열 820,500원), 6급은 첫 학기 등록금 전액이에요. 그 밖의 급수는 예산 범위 안에서 수업료1(375,000원)을 면제받을 수 있어요. 3월 입학은 2026-12-23까지 성적표를 낸 학생만 받을 수 있고, 이 기한은 지났어요.",
        "Freshman scholarships apply to the first semester only. TOPIK level 5 waives 50% of Tuition 2 (₩820,500 for humanities); level 6 waives the full first-semester tuition. Other levels may have Tuition 1 (₩375,000) waived within the budget. For March entry, only students who submitted a score report by 2026-12-23 can receive it, and that deadline has passed."
      ),
      applyOpens: null,
      applyRounds: [["2026-09-21", "2026-10-02"], ["2026-11-09", "2026-11-20"]],
      applyNote: L("2027년 3월 입학 접수는 2026-11-20에 끝났어요. 9월 입학 요강은 아직 나오지 않았어요.", "Applications for March 2027 closed on 2026-11-20. The guide for September entry has not been published yet."),
      afterApply: after("2027-03-02", [
        ["2026-09-21", ["2026-10-29", "2026-10-30"], "2026-11-13", null],
        ["2026-11-09", ["2026-12-17", "2026-12-18"], "2027-01-06", null]
      ], {
        interview: L("외국에 있으면 전화나 화상으로 봐요. 시간은 며칠 앞서 이메일과 전북대 누리집으로 알려 줘요.", "If you are abroad, it is by phone or video call. The time is announced a few days earlier by email and on the university website."),
        result: L("이메일과 전북대 누리집으로 알려 줘요.", "Announced by email and on the university website."),
        pay: L("1월 중순에 낼 예정이에요. 정확한 날짜는 대학이 12월에 알려 줘요.", "Expected in mid-January. The university announces the exact dates in December."),
        letter: L("등록금을 내고 원본 서류를 모두 낸 뒤에 받아요. 졸업예정자는 졸업증명서와 학력인증서를 낸 뒤에 받아요.", "You get it after paying tuition and submitting every original document. If you are about to graduate, after submitting the graduation certificate and diploma verification."),
        visa: L("외국에 있는 합격자는 1월에서 2월 사이에 신청해요.", "Admitted students abroad apply between January and February.")
      }, "2027-01-20"),
      accreditation: accredited("certified"),
      checkedAt: "2026-12-25",
      postedAt: "2026-11-21",
      source: { title: L("전북대학교 2027학년도 전기 학부 외국인특별전형 모집요강", "Jeonbuk National University, Spring 2027 undergraduate international admissions guide"), url: "https://ioffice.jbnu.ac.kr/bbs/ioffice/5310/401304/artclView.do" }
    },
    {
      id: "jbnu-lang",
      example: false,
      partner: false,
      name: L("전북대학교 한국어학당", "Jeonbuk National University Korean Language Institute"),
      place: L("전북 전주", "Jeonju, Jeonbuk"),
      region: "local",
      level: "language",
      visa: "D-4",
      majors: L("한 학기 10주", "10 weeks per term"),
      intake: "2027-spring",
      term: L("2027년 봄학기", "Spring term 2027"),
      image: null,
      tone: "lapis",
      requires: { education: "highschool", gradePct: 0, topik: 0 },
      requiresNote: L(
        "한국어를 전혀 몰라도 지원할 수 있고 배치시험으로 반을 정해요. 고등학교 졸업(예정) 이상이면 돼요. 2개 학기 이상 등록하면 어학연수(D-4) 비자를 신청할 수 있어요.",
        "You can apply with no Korean at all; a placement test decides your class. A high school diploma (or expected graduation) is enough. Registering for two or more terms lets you apply for the language training (D-4) visa."
      ),
      periods: YEARLY_COSTS,
      semestersPerYear: 4,
      costs: { tuition: annualizeWon(14e5, "perSemester", { semestersPerYear: 4 }), dorm: null, living: null },
      oneTimeCosts: [{ kind: "application", won: 7e4, period: "oneTime", source: JBNU_LANGUAGE_FEE_NOTICE }],
      costsNote: L(
        "수업료는 한 학기 1,400,000원이고 한 해 네 학기예요(2027년 봄학기부터 오른 금액). 전형료는 70,000원이에요. 기숙사비는 3인실, 평일 세 끼 포함 「1학기 약 100만 원」이라고만 안내해 한 해 금액을 알 수 없어서 합계에 넣지 않았어요.",
        "Tuition is ₩1,400,000 per term, four terms a year (raised from spring 2027). The application fee is ₩70,000. The institute only says the dormitory is “about ₩1,000,000 per term” for a triple room with three weekday meals, so the yearly cost is unknown and not included in the total."
      ),
      scholarship: [],
      applyOpens: null,
      applyRounds: [["2026-11-30", "2026-12-11"], ["2026-12-12", "2026-12-25"]],
      applyNote: L("봄학기 접수는 2026-11-30부터 12-25까지예요. 수업은 2027-03-02에 시작해요. 이번 접수를 놓치면 여름학기(2027-06-02 개강) 접수가 2027-03-01부터 03-26까지예요. 일정은 바뀔 수 있어요.", "Spring term applications opened on 2026-11-30, and the last deadline is 12-25. Classes start on 2027-03-02. If you miss it, the summer term (classes from 2027-06-02) takes applications from 2027-03-01 to 03-26. Dates may change."),
      afterApply: after("2027-03-02", [
        ["2026-11-30", null, "2026-12-23", ["2026-12-23", "2026-12-30"]],
        ["2026-12-12", null, "2027-01-06", ["2027-01-06", "2027-01-13"]]
      ], {
        interview: L("면접 없이 서류로 뽑아요.", "There is no interview; places are decided on documents."),
        result: L("지원한 사람마다 따로 알려 줘요.", "Each applicant is told individually."),
        letter: L("등록금을 낸 것을 확인한 뒤에 줘요.", "Issued after your tuition payment is confirmed."),
        visa: L("이 비자는 나오는 데 한 달 넘게 걸려요. 여유를 두고 신청하세요.", "This visa takes a month or more, so apply early.")
      }),
      accreditation: accredited("certified"),
      checkedAt: "2026-12-25",
      postedAt: "2026-11-21",
      source: { title: L("전북대학교 한국어학당 한국어 연수과정 안내", "Jeonbuk National University Korean Language Institute program guide"), url: "https://wz3.jbnu.ac.kr/lec_korean/10877/subview.do" }
    },
    {
      id: "wku-ug",
      example: false,
      partner: false,
      name: L("원광대학교", "Wonkwang University"),
      place: L("전북 익산", "Iksan, Jeonbuk"),
      region: "local",
      level: "undergraduate",
      visa: "D-2",
      majors: L("신입학 · 외국인 전형", "Freshman · international admission"),
      intake: "2027-spring",
      term: L("2027년 3월 입학", "March 2027 intake"),
      image: null,
      tone: "meadow",
      requires: { education: "highschool", gradePct: 0, topik: 0 },
      requiresNote: L(
        "입학할 때 TOPIK은 필수가 아니에요(성적이 있는 사람만 내요). 졸업하려면 TOPIK 4급(예체능 3급) 이상이나 그에 맞는 조건 하나를 채워야 해요. 고교 성적의 최저 기준은 없고 서류와 면접 총점 60점 이상이 합격 기준이에요.",
        "TOPIK is not required for admission (submit a score only if you have one). To graduate you need TOPIK level 4 (level 3 for arts and sports) or one equivalent condition. There is no minimum school grade; you need 60 points or more across document review and interview."
      ),
      periods: ENTRY_AWARDS,
      semestersPerYear: 2,
      tuitionBySemester: Object.freeze([3248e3, 3131e3]),
      scholarshipTerms: 1,
      costs: { tuition: 6379e3, dorm: annualizeWon(833e3, "perSemester", { semestersPerYear: 2 }), living: null },
      dormLabel: L("두 학기 · 2인실 · 식비 별도", "Two semesters · double room · meals extra"),
      oneTimeCosts: [{ kind: "application", won: 1e5, period: "oneTime" }],
      costsNote: L(
        "등록금은 인문 · 사회 계열 기준이에요(첫 학기 3,248,000원, 다음 학기 3,131,000원). 공학 · 예능 계열은 첫 학기 4,375,000원이에요. 기숙사는 2027년 1학기 학생생활관 2인실 관리비 한 학기 833,000원 기준이고 식비는 따로예요(하루 세 끼 한 학기 1,107,000원). 이 금액은 학생생활관 누리집(dorm.wku.ac.kr) 공지에 있어요. 등록금은 2026학년도 금액이라 2027년에는 오를 수 있어요.",
        "Tuition is for humanities and social sciences (₩3,248,000 for the first semester, ₩3,131,000 after). Engineering and arts are ₩4,375,000 for the first semester. The dormitory figure is the residence hall double room fee for spring 2027, ₩833,000 per semester; meals are extra (₩1,107,000 per semester for three meals a day). These fees are posted on the residence hall site (dorm.wku.ac.kr). Tuition is for 2026 and may rise in 2027."
      ),
      scholarship: [{ topik: 3, won: 1624e3 }, { topik: 4, won: 1948800 }, { topik: 5, won: 3248e3 }],
      scholarshipNote: L(
        "4년제 신입학 기준이에요. TOPIK 3급 이상은 등록금의 50%, 4급 이상은 60%, 5급 이상은 100%를 깎아 줘요. 요강에 기간이 적혀 있지 않아 첫 학기 등록금으로만 계산했어요. 재학생 장학금은 직전 학기 성적과 TOPIK 기준이 따로 있어요.",
        "For four-year freshman admission. TOPIK level 3 or higher waives 50% of tuition, level 4 or higher 60%, level 5 or higher 100%. The guide does not state the period, so this is calculated on the first semester only. Scholarships for continuing students have separate grade and TOPIK criteria."
      ),
      applyOpens: null,
      applyRounds: [["2026-11-23", "2026-11-27"], ["2026-12-28", "2026-12-31"]],
      applyNote: L(
        "1차 접수(2026-11-23~11-27)는 끝났어요. 2차는 2026-12-28부터 12-31까지예요. 방문이나 우편으로 접수해요. 요강 파일 이름에 「(안)」이 붙어 있어 일정이 바뀔 수 있어요.",
        "Round 1 (2026-11-23 to 11-27) has closed. Round 2 runs 2026-12-28 to 12-31. Apply in person or by post. The guide file is marked as a draft, so dates may change."
      ),
      afterApply: after("2027-03-02", [
        ["2026-11-23", ["2026-12-04", "2026-12-04"], "2026-12-11", ["2027-01-25", "2027-01-27"], "2027-01-29"],
        ["2026-12-28", ["2027-01-08", "2027-01-08"], "2027-01-15", ["2027-01-25", "2027-01-27"], "2027-01-29"]
      ], {
        interview: L("한국에 있으면 직접 가서, 외국에 있으면 전화나 화상으로 봐요. 시간과 장소는 따로 알려 주지 않고 원광대 누리집에 올려요.", "In person if you are in Korea, by phone or video call if you are abroad. The time and place are posted on the university website; you are not contacted individually."),
        result: L("따로 연락하지 않아요. 원광대 누리집(www.wku.ac.kr)에서 확인하세요.", "You are not contacted individually. Check the university website (www.wku.ac.kr)."),
        pay: L("이 기간에 내지 않으면 합격이 취소돼요.", "If you do not pay in this period, you lose your place."),
        letter: L("대학이 잔고증명서를 확인한 뒤에 줘요.", "Issued after the university checks your bank balance certificate.")
      }),
      accreditation: accredited("certified"),
      checkedAt: "2026-12-25",
      postedAt: "2026-11-21",
      source: { title: L("원광대학교 2027학년도 1학기(3월) 외국인 학부 신(편)입학 모집요강", "Wonkwang University, Spring 2027 undergraduate international admissions guide"), url: "https://ipsi.wku.ac.kr/detail.do?menuurl=qBExJT7yxTZkr1QAFxkj1g%3D%3D&board_seq=9786" }
    },
    {
      id: "wku-lang",
      example: false,
      partner: false,
      name: L("원광대학교 한국문화교육센터", "Wonkwang University Korean Culture Education Center"),
      place: L("전북 익산", "Iksan, Jeonbuk"),
      region: "local",
      level: "language",
      visa: "D-4",
      majors: L("한 학기 10주", "10 weeks per term"),
      intake: "2027-spring",
      term: L("2027년 봄학기", "Spring term 2027"),
      image: null,
      tone: "meadow",
      requires: { education: "highschool", gradePct: 0, topik: 0 },
      requiresNote: L(
        "고등학교 졸업 이상이면 지원할 수 있고 한국어 조건은 없어요. 어학연수(D-4-1) 비자를 받으려면 두 학기 이상 등록해야 해요.",
        "A high school diploma is enough and there is no Korean requirement. To get the language training (D-4-1) visa you must register for at least two terms."
      ),
      periods: YEARLY_COSTS,
      semestersPerYear: 4,
      costs: { tuition: annualizeWon(11e5, "perSemester", { semestersPerYear: 4 }), dorm: null, living: null },
      oneTimeCosts: [
        { kind: "application-and-books", won: 1e5, period: "oneTime" },
        { kind: "insurance", won: 1e5, period: "oneTime" }
      ],
      costsNote: L(
        "수강료는 한 학기 1,100,000원이고 한 해 네 학기예요. 처음 한 번 전형료 · 교재비 100,000원과 보험료 100,000원을 더 내요(요강의 한 해 합계 4,600,000원). 기숙사 2인실 관리비는 대학 정규 학기(방학 제외) 한 학기에 833,000원이고 식비는 따로예요(한 학기 하루 한 끼 491,000원, 세 끼 1,107,000원). 이 금액은 학생생활관 누리집(dorm.wku.ac.kr) 공지에 있어요. 연수는 방학에도 이어져 한 해 기숙사비를 알 수 없어서 합계에 넣지 않았어요.",
        "Tuition is ₩1,100,000 per term, four terms a year. You also pay a one-time ₩100,000 for application and textbooks and ₩100,000 for insurance (the guide’s yearly total is ₩4,600,000). The double-room dormitory fee is ₩833,000 per regular university semester (excluding vacations), with meals extra (₩491,000 per semester for one meal a day, ₩1,107,000 for three), as posted on the residence hall site (dorm.wku.ac.kr). Language terms continue through vacations, so the yearly dormitory cost is unknown and not included in the total."
      ),
      scholarship: [],
      scholarshipNote: L(
        "연수 과정 자체의 장학금은 요강에 없어요. 두 학기 이상 수료하고 원광대 학부에 들어가면 첫 학기 등록금을 100% 깎아 줘요.",
        "The guide lists no scholarship for the language program itself. If you complete two or more terms and enter Wonkwang University as an undergraduate, the first semester’s tuition is fully waived."
      ),
      applyOpens: null,
      applyRounds: [["2026-12-01", "2026-12-28"]],
      applyNote: L(
        "봄학기 서류 접수는 2026-12-01부터 12-28까지예요. 수업은 2027-03-02에 시작해요. 이번 접수를 놓치면 여름학기(2027-06-02 개강) 접수가 2027-03-02부터 03-30까지예요. 일정은 바뀔 수 있어요.",
        "Documents for the spring term are accepted from 2026-12-01 to 12-28. Classes start on 2027-03-02. If you miss it, the summer term (classes from 2027-06-02) takes applications from 2027-03-02 to 03-30. Dates may change."
      ),
      afterApply: after("2027-03-02", [
        ["2026-12-01", ["2026-12-30", "2026-12-31"], "2027-01-05", ["2027-01-05", "2027-01-10"]]
      ], {
        interview: L("서류평가(12-28~12-29) 다음에 봐요. 본인이 직접 봐야 하고, 대리 면접이나 유학원과 함께 본 것이 드러나면 합격이 취소돼요.", "Held after document review (12-28 to 12-29). You must take it yourself; a stand-in or an agency sitting in cancels the admission."),
        letter: L("등록금을 낸 뒤에 줘요.", "Issued after you pay tuition."),
        start: L("개강하고 7일 안에 한국에 들어오지 못하면 등록이 취소돼요(전쟁 같은 특별한 경우는 빼고).", "If you cannot enter Korea within 7 days of the first class, your registration is cancelled (except in special cases such as war).")
      }),
      accreditation: accredited("certified"),
      checkedAt: "2026-12-25",
      postedAt: "2026-11-21",
      source: { title: L("2027학년도 원광대학교 한국문화교육센터 모집요강", "Wonkwang University Korean Culture Education Center admissions guide, 2027"), url: "https://kocult.wku.ac.kr/?page_id=842" }
    },
    {
      id: "jj-ug",
      example: false,
      partner: false,
      name: L("전주대학교", "Jeonju University"),
      place: L("전북 전주", "Jeonju, Jeonbuk"),
      region: "local",
      level: "undergraduate",
      visa: "D-2",
      majors: L("신입학 · 외국인 전형", "Freshman · international admission"),
      intake: "2027-spring",
      term: L("2027년 3월 입학", "March 2027 intake"),
      image: null,
      tone: "ink",
      requires: { education: "highschool", gradePct: 0, topik: 2 },
      requiresNote: L(
        "TOPIK 2급이 없어도 세종학당 초급2 이상, 사회통합프로그램 2단계, 전주대 한국어학당 3급 이상 수료, 대학 자체 시험(JJ-TOPIK) 합격 같은 조건 가운데 하나로 지원할 수 있어요. TOPIK 2급 이하로 입학하면 두 학기, 3급이면 한 학기 동안 한국어 집중교육을 꼭 들어야 해요. 고교 성적의 최저 기준은 없고 서류평가 60점 이상이 합격 기준이에요. 졸업 전까지 TOPIK 4급을 따야 하고, 따지 못하면 국제처가 정한 기준을 채워야 졸업할 수 있어요.",
        "Without TOPIK level 2 you can still apply through one of several alternatives, such as King Sejong Institute Beginner 2 or higher, KIIP level 2, completing level 3 at the university’s Korean language institute, or passing the university’s own test (JJ-TOPIK). Entering with TOPIK level 2 or lower requires two semesters of intensive Korean; level 3 requires one. There is no minimum school grade; you need 60 points or more in document review. You need TOPIK level 4 before graduating; without it you can graduate only by meeting criteria set by the Office of International Affairs."
      ),
      periods: ENTRY_AWARDS,
      semestersPerYear: 2,
      tuitionBySemester: "equal",
      scholarshipTerms: 1,
      costs: { tuition: annualizeWon(3665e3, "perSemester", { semestersPerYear: 2 }), dorm: annualizeWon(869e3, "perSemester", { semestersPerYear: 2 }), living: null },
      dormLabel: L("두 학기 · 2인실 · 식비 별도", "Two semesters · double room · meals extra"),
      oneTimeCosts: [{ kind: "application", won: 12e4, period: "oneTime" }],
      costsNote: L(
        "등록금은 인문 · 사회과학 · 경영 계열 기준이에요(한 학기 3,665,000원). 관광 · 의과학 · 체육 계열은 한 학기 4,302,000원, 공학 · 디자인 · 소프트웨어 계열은 4,788,000원이에요. 보험료와 기타경비는 들어 있지 않아요. 기숙사는 스타빌 2인실 한 학기(16주) 869,000원 기준이고 식비는 들어 있지 않아요. 모두 2026학년도 금액이라 달라질 수 있어요.",
        "Tuition is for humanities, social sciences and business (₩3,665,000 per semester). Tourism, medical sciences and sports are ₩4,302,000 and engineering, design and software ₩4,788,000 per semester. Insurance and other fees are not included. The dormitory figure is a Star Ville double room, ₩869,000 per 16-week semester, without meals. All amounts are for 2026 and may change."
      ),
      scholarship: [{ topik: 0, won: 1466e3 }, { topik: 3, won: 1832500 }, { topik: 4, won: 2565500 }, { topik: 5, won: 3665e3 }],
      scholarshipNote: L(
        "입학하는 학기에만 주는 장학금이에요. 신입생은 모두 등록금의 40%를 깎아 주고, TOPIK 3급은 50%, 4급은 70%, 5급 이상은 100%예요. 다음 학기부터는 TOPIK 급수와 직전 학기 성적으로 25%에서 100%까지 정해요.",
        "These apply to the entry semester only. Every freshman gets 40% off tuition; TOPIK level 3 gets 50%, level 4 gets 70%, and level 5 or higher gets 100%. From the next semester, 25% to 100% is decided by TOPIK level and the previous semester’s grades."
      ),
      applyOpens: null,
      applyRounds: [["2026-10-12", "2026-10-21"], ["2026-12-01", "2026-12-11"], ["2027-01-04", "2027-01-13"]],
      applyNote: L("1차 접수는 끝났어요. 2차는 2026-12-01부터 12-11까지, 3차는 2027-01-04부터 01-13까지예요. 서류는 기한까지 국제처에 도착해야 해요.", "Round 1 has closed. Round 2 runs 2026-12-01 to 12-11 and round 3 runs 2027-01-04 to 01-13. Documents must arrive at the international office by the deadline."),
      afterApply: after("2027-03-02", [
        ["2026-10-12", null, "2026-11-11", ["2026-11-16", "2026-11-20"]],
        ["2026-12-01", null, "2027-01-06", ["2027-01-11", "2027-01-15"]],
        ["2027-01-04", null, "2027-01-20", ["2027-01-21", "2027-01-25"]]
      ], {
        interview: L("원서와 함께 올린 면접 동영상으로 봐요. 따로 나가지 않아요.", "Based on the interview video you upload with the application. There is no separate interview."),
        result: L("원서를 낸 사이트(oia.jj.ac.kr)에 로그인해서 확인하세요.", "Log in to the application site (oia.jj.ac.kr) to check."),
        pay: L("내는 방법은 같은 사이트의 공지에 올라와요.", "How to pay is posted on the same site."),
        letter: L("등록금과 재정 서류를 확인한 뒤 차례로 보내 줘요.", "Sent in turn after your tuition and financial documents are checked.")
      }),
      accreditation: accredited("certified"),
      checkedAt: "2026-12-25",
      postedAt: "2026-11-21",
      source: { title: L("2027학년도 전주대학교 전기 외국인 신 · 편입학 특별전형 모집요강", "Jeonju University, Spring 2027 international admissions guide"), url: "https://www.jj.ac.kr/global/admission/guidelines.do" }
    }
  ].map((p) => Object.freeze({
    ...p,
    requires: Object.freeze(p.requires),
    costs: Object.freeze(p.costs),
    scholarship: Object.freeze(p.scholarship.map(Object.freeze)),
    // 요강 하나의 수치를 옮긴 항목은 그 과정의 근거와 확인일을 함께 갱신한다.
    oneTimeCosts: Object.freeze((p.oneTimeCosts ?? []).map((item2) => Object.freeze({
      source: p.source,
      checkedAt: p.checkedAt,
      label: ONE_TIME_LABELS[item2.kind],
      ...item2
    })))
  })));
  var isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  var isText = (v) => typeof v === "string" && v.trim().length > 0 && v.length <= 200;
  var isPair = (v) => isObj(v) && isText(v.ko) && isText(v.en);
  var isLong = (v) => typeof v === "string" && v.trim().length > 0 && v.length <= 600;
  var isNote = (v) => isObj(v) && isLong(v.ko) && isLong(v.en);
  var isWon = (v) => Number.isSafeInteger(v) && v >= 0 && v <= 1e9;
  var isLevel = (v) => Number.isInteger(v) && v >= 0 && v <= MAX_TOPIK;
  var isHttps = (v) => {
    try {
      const u = new URL(v);
      return u.protocol === "https:" && !u.username && !u.password;
    } catch {
      return false;
    }
  };
  var isSource = (v) => isObj(v) && isPair(v.title) && isHttps(v.url);
  var isAccreditation = (a, example) => a === null || !example && isObj(a) && isText(a.id) && ACCREDIT_STATUS.includes(a.status) && Number.isInteger(a.round) && a.round >= 2012 && a.round <= 2100 && isSource(a.source) && isDay(a.checkedAt);
  var fail = (m) => {
    throw new TypeError("Invalid study data: " + m);
  };
  var isSpan = (v) => Array.isArray(v) && v.length === 2 && v.every(isDay) && v[0] <= v[1];
  function isAfterApply(a, p) {
    if (!isObj(a) || !isDay(a.starts) || !isObj(a.notes) || !Array.isArray(a.rounds) || !Array.isArray(p.applyRounds)) return false;
    if (!Object.entries(a.notes).every(([k, v]) => AFTER_NOTES.includes(k) && isNote(v))) return false;
    if (a.rounds.length !== p.applyRounds.length) return false;
    if (a.payAbout !== null && !(isDay(a.payAbout) && a.payAbout < a.starts && a.rounds.every((r) => r && r.pay === null && r.result < a.payAbout))) return false;
    return a.rounds.every((r, i) => {
      const [opens, closes] = p.applyRounds[i];
      if (!isObj(r) || r.round !== opens || !isDay(r.result)) return false;
      if (!(r.interview === null || isSpan(r.interview)) || !(r.pay === null || isSpan(r.pay)) || !(r.letter === null || isDay(r.letter))) return false;
      const days = [closes, ...r.interview || [], r.result, ...r.pay || [], ...r.letter ? [r.letter] : [], a.starts];
      return days.every((d, j) => j === 0 || days[j - 1] <= d);
    });
  }
  function financeRule(rules2, visa, region) {
    return rules2.find((r) => r.kind === "finance" && r.status === "in-force" && r.visa === visa && r.region === region) || null;
  }
  function scholarshipPeriod(program, step) {
    return Object.hasOwn(step, "period") ? step.period : program.periods?.[step.won !== void 0 ? "won" : "tuitionRate"];
  }
  function scholarshipAmount(program, step) {
    const { semestersPerYear, scholarshipTerms, tuitionBySemester, costs } = program;
    if (!isObj(step) || !isWon(costs?.tuition)) fail("scholarship amount " + program.id);
    const fixed = step.won !== void 0;
    if (fixed) {
      if (!isWon(step.won) || step.won <= 0 || step.won > costs.tuition || step.tuitionRate !== void 0) {
        fail("scholarship amount " + program.id);
      }
    } else if (typeof step.tuitionRate !== "number" || !(step.tuitionRate > 0 && step.tuitionRate <= 1)) {
      fail("scholarship rate " + program.id);
    }
    const period = scholarshipPeriod(program, step);
    if (period !== "perSemester") {
      if (!fixed && period !== "perYear") fail("scholarship rate period " + program.id);
      return annualizeWon(fixed ? step.won : Math.round(costs.tuition * step.tuitionRate), period);
    }
    if (!Number.isSafeInteger(scholarshipTerms) || scholarshipTerms < 1 || scholarshipTerms > semestersPerYear) {
      fail("scholarship terms " + program.id);
    }
    const atTuition = (tuition) => {
      if (!isWon(tuition) || fixed && step.won > tuition) fail("scholarship exceeds semester tuition " + program.id);
      return fixed ? step.won : Math.round(tuition * step.tuitionRate);
    };
    if (tuitionBySemester === "equal") {
      return annualizeWon(atTuition(costs.tuition / semestersPerYear), period, { semestersPerYear, paidSemesters: scholarshipTerms });
    }
    if (!Array.isArray(tuitionBySemester) || tuitionBySemester.length !== semestersPerYear) fail("tuition schedule " + program.id);
    return tuitionBySemester.slice(0, scholarshipTerms).reduce((sum, tuition) => sum + atTuition(tuition), 0);
  }
  function validateStudyData(rules2, programs2) {
    if (!Array.isArray(rules2) || !Array.isArray(programs2)) fail("lists");
    const ruleIds = /* @__PURE__ */ new Set();
    for (const r of rules2) {
      if (!isObj(r) || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(r.id) || ruleIds.has(r.id)) fail("rule id");
      ruleIds.add(r.id);
      if (!RULE_STATUS.includes(r.status) || !isDay(r.basis) || !isDay(r.checkedAt) || !isSource(r.source)) fail("rule source " + r.id);
      if (r.kind === "finance") {
        if (!VISAS.includes(r.visa) || !REGIONS.includes(r.region) || !isWon(r.won) || typeof r.inCurrentGuide !== "boolean") fail("finance rule " + r.id);
      } else if (r.kind === "finance-waiver") {
        if (!isLevel(r.topik)) fail("waiver rule " + r.id);
      } else if (r.kind === "finance-proof") {
        if (!VISAS.includes(r.visa) || ![r.issuedWithinDays, r.heldDays].every((d) => Number.isInteger(d) && d > 0 && d <= 366)) fail("proof rule " + r.id);
      } else fail("rule kind " + r.id);
    }
    const seenFinance = /* @__PURE__ */ new Set();
    for (const r of rules2) if (r.kind === "finance" && r.status === "in-force") {
      const key = r.visa + "/" + r.region;
      if (seenFinance.has(key)) fail("duplicate finance rule " + key);
      seenFinance.add(key);
    }
    const ids = /* @__PURE__ */ new Set();
    for (const p of programs2) {
      if (!isObj(p) || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(p.id) || ids.has(p.id)) fail("program id");
      ids.add(p.id);
      if (typeof p.example !== "boolean" || !isPair(p.name) || !isPair(p.place) || !isPair(p.majors)) fail("program text " + p.id);
      if (!REGIONS.includes(p.region) || !LEVELS.includes(p.level) || !VISAS.includes(p.visa)) fail("program kind " + p.id);
      if (p.example ? !IMAGE_IDS.includes(p.image) : !(p.image === null || IMAGE_IDS.includes(p.image))) fail("program image " + p.id);
      if (!(p.tone === void 0 || TONES.includes(p.tone))) fail("program tone " + p.id);
      for (const key of ["term", "requiresNote", "costsNote", "scholarshipNote", "applyNote", "dormLabel"]) if (!(p[key] === void 0 || p[key] === null || isNote(p[key]))) fail("program " + key + " " + p.id);
      if (!(p.partner === void 0 || typeof p.partner === "boolean") || p.example && p.partner) fail("program partner " + p.id);
      if (p.semestersPerYear !== void 0 && !(Number.isSafeInteger(p.semestersPerYear) && p.semestersPerYear > 0)) fail("program semesters per year " + p.id);
      if (p.scholarshipTerms !== void 0 && !(Number.isSafeInteger(p.scholarshipTerms) && p.scholarshipTerms > 0 && p.scholarshipTerms <= p.semestersPerYear)) fail("program scholarship terms " + p.id);
      if (p.level === "language" !== (p.visa === "D-4")) fail("program visa " + p.id);
      const q = p.requires;
      if (!isObj(q) || q.education !== "highschool" || !Number.isInteger(q.gradePct) || q.gradePct < 0 || q.gradePct > 100 || !isLevel(q.topik)) fail("program requires " + p.id);
      const c = p.costs;
      const known = (v) => isWon(v) || !p.example && v === null;
      if (!isObj(c) || !isWon(c.tuition) || !known(c.dorm) || !known(c.living)) fail("program costs " + p.id);
      if (!Array.isArray(p.oneTimeCosts)) fail("one-time costs " + p.id);
      const chargeKinds = /* @__PURE__ */ new Set();
      for (const item2 of p.oneTimeCosts) {
        if (!isObj(item2) || !Object.hasOwn(ONE_TIME_LABELS, item2.kind) || chargeKinds.has(item2.kind) || !isPair(item2.label) || !isWon(item2.won) || item2.period !== "oneTime" || !isSource(item2.source) || !isDay(item2.checkedAt)) {
          fail("one-time cost " + p.id);
        }
        chargeKinds.add(item2.kind);
      }
      if (chargeKinds.has("application") && chargeKinds.has("application-and-books")) fail("duplicate application fee " + p.id);
      if (!isObj(p.periods) || Object.keys(YEARLY_COSTS).some((key) => p.periods[key] !== "perYear")) fail("annual cost period " + p.id);
      for (const kind of ["won", "tuitionRate"]) {
        if (Object.hasOwn(p.periods, kind) && !MONEY_PERIODS.includes(p.periods[kind])) fail("scholarship period " + p.id);
      }
      if (p.tuitionBySemester === "equal") {
        if (!Number.isInteger(c.tuition / p.semestersPerYear)) fail("unequal semester tuition " + p.id);
      } else if (p.tuitionBySemester !== void 0) {
        const fees = p.tuitionBySemester;
        if (!Array.isArray(fees) || fees.length !== p.semestersPerYear || !Array.from(fees).every(isWon) || fees.reduce((sum, fee) => sum + fee, 0) !== c.tuition) fail("tuition schedule " + p.id);
      }
      if (!Array.isArray(p.scholarship)) fail("program scholarship " + p.id);
      let last = -1, lastAmount = 0;
      for (const s of p.scholarship) {
        if (!isObj(s)) fail("scholarship steps " + p.id);
        if (!isLevel(s.topik) || s.topik <= last || s.topik !== 0 && s.topik < q.topik) fail("scholarship steps " + p.id);
        const amount = scholarshipAmount(p, s);
        if (!(amount > lastAmount && amount <= c.tuition)) fail("scholarship steps " + p.id);
        last = s.topik;
        lastAmount = amount;
      }
      if (!(p.applyOpens === null || isDay(p.applyOpens))) fail("program dates " + p.id);
      if (!isAccreditation(p.accreditation, p.example)) fail("program accreditation " + p.id);
      if (!(p.applyCloses === void 0 || p.applyCloses === null || isDay(p.applyCloses) && (!p.applyOpens || p.applyCloses >= p.applyOpens))) fail("program close date " + p.id);
      if (p.applyRounds !== void 0) {
        let prev = "";
        if (!Array.isArray(p.applyRounds) || !p.applyRounds.length || p.applyOpens !== null) fail("program rounds " + p.id);
        for (const r of p.applyRounds) {
          if (!Array.isArray(r) || r.length !== 2 || !isDay(r[0]) || !isDay(r[1]) || r[1] < r[0] || r[0] <= prev) fail("program rounds " + p.id);
          prev = r[1];
        }
      }
      if (p.afterApply !== void 0 && (p.example || !isAfterApply(p.afterApply, p))) fail("program schedule after applying " + p.id);
      if (!p.example && (!isSource(p.source) || !isDay(p.checkedAt))) fail("real program needs a source " + p.id);
      if (!p.example && !isDay(p.postedAt)) fail("real program needs postedAt " + p.id);
      if (p.example && p.postedAt !== void 0) fail("example program has postedAt " + p.id);
      if (!seenFinance.has(p.visa + "/" + p.region)) fail("no finance rule for " + p.id);
    }
    return true;
  }
  function staleItems(rules2, programs2, now2 = /* @__PURE__ */ new Date(), days = 90) {
    const t = now2 instanceof Date ? now2.getTime() : new Date(now2).getTime();
    const old = (d) => accreditationStale({ checkedAt: d }, t, days);
    return [
      ...rules2.filter((r) => old(r.checkedAt)).map((r) => ({ type: "rule", id: r.id, checkedAt: r.checkedAt })),
      ...programs2.filter((p) => !p.example && old(p.checkedAt)).map((p) => ({ type: "program", id: p.id, checkedAt: p.checkedAt })),
      // 인증 결과는 과정의 확인일과 따로 낡는다(같은 결과를 쓰는 과정이 여럿이라 결과마다 한 줄). 화면과 같은 셈(accreditationStale, 한국 날짜)이다.
      ...new Map(programs2.filter((p) => !p.example && p.accreditation && accreditationStale(p.accreditation, t, days)).map(({ accreditation: a }) => [a.id, { type: "accreditation", id: a.id, checkedAt: a.checkedAt }])).values()
    ];
  }
  function rulesAt(rules2, now2 = /* @__PURE__ */ new Date(), days = 90) {
    const old = new Set(staleItems(rules2, [], now2, days).map((x) => x.id));
    return rules2.map((r) => old.has(r.id) ? { ...r, stale: true } : r);
  }
  function programsFor(programs2, publicWeb) {
    const real = programs2.filter((p) => !p.example);
    return real.length ? real : publicWeb ? [] : [...programs2];
  }
  validateStudyData(RULES, PROGRAMS);

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/docs-data.mjs
  var L2 = (ko, en) => Object.freeze({ ko, en });
  var freeze = (o) => Object.freeze(o);
  var DOC_STAGES = Object.freeze(["apply", "admitted", "visa"]);
  var KVAC_D22 = freeze({ title: L2("KVAC 몽골 「유학(D-2-1~D-2-4)」 서류 목록", "KVAC Mongolia student visa (D-2) document list"), url: "https://www.visaforkorea.mn/ko/study-visa-d-2-1d-2-4" });
  var KVAC_D42 = freeze({ title: L2("KVAC 몽골 「한국어연수(D-4-1)」 서류 목록", "KVAC Mongolia language trainee visa (D-4-1) document list"), url: "https://www.visaforkorea.mn/ko/korean-language-trainee-d-4-1" });
  var doc = (id, stage, name, extra = {}) => freeze({ id, stage, name, from: null, when: null, note: null, unclear: null, only: null, paper: null, due: null, brief: null, ...extra });
  var only = (ko, en) => freeze({ cond: L2(ko, en) });
  var ORIGINAL = L2("원본", "Original");
  var COPY = L2("사본", "Copy");
  var BOTH = L2("원본과 사본", "Original and copy");
  var SCAN = L2("원본을 스캔", "Scan of the original");
  var APOSTILLE = L2("아포스티유는 서류를 뗀 나라의 정부가 진짜라고 확인해 주는 인증이에요.", "An apostille is the issuing country’s official proof that a document is genuine.");
  var tag = (ko, en) => freeze([L2(ko, en)]);
  var JBNU_UG = freeze({
    source: freeze({ title: L2("전북대학교 2027학년도 전기 학부 외국인특별전형 모집요강", "Jeonbuk National University, Spring 2027 undergraduate international admissions guide"), url: "https://ioffice.jbnu.ac.kr/bbs/ioffice/5310/401304/artclView.do" }),
    id: "docs-jbnu-ug",
    intake: "2027-spring",
    checkedAt: "2026-12-25",
    term: L2("2027학년도 전기 요강 기준", "Based on the Spring 2027 guide"),
    ask: L2("전북대 국제협력과(admissionu@jbnu.ac.kr, 요강 15쪽)", "JBNU Office of International Affairs (admissionu@jbnu.ac.kr, guide p. 15)"),
    // 공개허용: 대학이 공개 요강에 적은 입학 업무 연락처
    how: L2("UWAY에서 온라인으로 접수하고(성적증명서와 사진 파일을 올려요), 서류는 우편이나 방문으로 국제협력과에 내요. 전형료는 80,000원이에요.", "Apply online on UWAY (you upload your transcript and photo), then send the documents to the Office of International Affairs by post or in person. The application fee is ₩80,000."),
    howShort: L2("UWAY에서 온라인으로 접수하고 서류는 우편이나 방문으로 내요.", "Apply online on UWAY, then send the documents by post or in person."),
    mail: L2("54896 전북 전주시 덕진구 백제대로 567 JBNU 인터내셔널센터 3층 국제협력과", "Office of International Affairs, 3rd Floor, JBNU International Center, 567 Baekje-daero, Deokjin-gu, Jeonju-si, Jeollabuk-do 54896, Republic of Korea"),
    rules: [
      L2("원본을 내는 것이 원칙이에요. 원본을 다시 받을 수 없으면 발급기관의 원본대조필 사본이나 공증본 원본을 내요.", "Originals are the rule. If you cannot get another original, submit a copy certified by the issuing office or a notarized copy."),
      L2("한국어나 영어가 아닌 서류는 번역본이 꼭 필요해요. 공증받지 않은 번역본에는 번역자확인서와 번역자 졸업증을 더 내요.", "Documents not in Korean or English need a translation. An unnotarized translation also needs the translator confirmation form and the translator’s diploma.")
    ],
    unclear: [L2("번역 형식이 요강의 두 곳에서 달라요. 앞쪽은 공증 없는 번역에 번역자확인서를 붙이면 된다고 하고, 서류 표는 「번역회사의 번역본」을 말해요. 개인 번역을 받아 주는지 대학에 먼저 물어보세요.", "The guide describes translations in two ways: one part accepts an unnotarized translation with the translator form, the document table asks for a translation by a translation company. Ask the university whether a personal translation is accepted.")],
    docs: [
      doc("jbnu-ug-forms", "apply", L2("입학지원서, 유학경비부담서약서, 개인정보이용동의서", "Application form, financial guarantee pledge, privacy consent"), { note: L2("온라인 접수에서 작성한 뒤 출력해 서명해요.", "Fill them in during online application, then print and sign.") }),
      doc("jbnu-ug-grad", "apply", L2("고등학교 졸업(예정)증명서", "High school (expected) graduation certificate"), {
        paper: ORIGINAL,
        brief: L2("졸업예정자는 졸업예정증명서를 먼저 내고, 졸업증명서는 2월 19일까지 내요.", "If you are about to graduate, submit the expected-graduation certificate first and the graduation certificate by Feb 19."),
        note: L2("원본이 원칙이에요. 졸업예정자는 졸업예정증명서를 먼저 내고, 졸업증명서는 2027-02-19까지 내요.", "Original as a rule. If you are about to graduate, submit the expected-graduation certificate first and the graduation certificate by 2027-02-19."),
        unclear: L2("졸업증명서에도 아포스티유를 받아야 하는지, 아래 학력인증서만 내면 되는지 모집요강에 없어요.", "The guide does not say whether the graduation certificate itself needs an apostille or whether the diploma verification below is enough.")
      }),
      doc("jbnu-ug-transcript", "apply", L2("고등학교 전 과정 성적증명서", "High school transcript (all years)"), {
        paper: L2("원본과 번역본", "Original and translation"),
        brief: L2("온라인 접수 때 파일로도 올려요. 졸업예정자는 지금까지의 성적표를 먼저 내고, 졸업한 뒤 최종본을 더 내요.", "Also upload it during online application. If you are about to graduate, submit your current transcript first and the final one after graduation."),
        note: L2("원본과 번역회사 번역본, 또는 공증받은 사본이에요. 온라인 접수 때 파일로도 올려요. 졸업예정자는 지금까지의 성적표를 내고 졸업 뒤 최종본을 더 내요.", "The original with a translation company’s translation, or a notarized copy. Also upload it during online application. If you are about to graduate, submit your current transcript and the final one after graduation."),
        unclear: L2("성적증명서에도 아포스티유가 필요한지 모집요강의 두 곳이 달라요. 서류 표에는 없고 학력인증 안내에는 있어요.", "The guide differs on whether the transcript needs an apostille: the document table does not mention it, but the verification section does.")
      }),
      doc("jbnu-ug-verify", "apply", L2("고등학교 졸업 학력인증서(아포스티유)", "High school diploma verification (apostille)"), {
        paper: ORIGINAL,
        brief: L2(`${APOSTILLE.ko} 졸업예정자는 2월 19일까지 내요.`, `${APOSTILLE.en} If you are about to graduate, submit it by Feb 19.`),
        note: L2("원본을 내요. 몽골은 아포스티유 협약국이라 아포스티유 확인서를 받아요. 졸업예정자는 2027-02-19까지 내요.", "Submit the original. Mongolia is an apostille country, so you get an apostille certificate. If you are about to graduate, submit it by 2027-02-19.")
      }),
      doc("jbnu-ug-family", "apply", L2("가족관계증명서와 부모 여권 사본", "Family relation certificate and parents’ passport copies"), { paper: L2("증명서는 원본과 번역본", "Certificate: original and translation"), brief: L2("부모 두 사람의 여권 사본을 내요. 여권이 없으면 신분증 사본을 내요. 본인과 부모의 이름과 국적이 보여야 해요.", "Copies of both parents’ passports, or ID cards if they have no passport. Your and your parents’ names and nationalities must be visible."), note: L2("증명서는 원본과 번역회사 번역본, 또는 공증받은 사본이에요. 부모 두 사람의 여권 사본(여권이 없으면 신분증 사본)을 내고, 본인과 부모의 이름과 국적이 보여야 해요.", "The certificate as an original with a translation company’s translation, or a notarized copy. Add copies of both parents’ passports (or ID cards if they have no passport); names and nationalities must be visible.") }),
      doc("jbnu-ug-language", "apply", L2("한국어 성적 서류(TOPIK 성적표나 한국어학당 수료증)", "Language proof (TOPIK score report or language institute certificate)"), {
        due: tag("최근 2년 안 발급", "Issued within two years"),
        brief: L2("한국어 트랙은 TOPIK 2급 이상 같은 조건이 있어요. 시험에 접수만 했으면 접수증을 먼저 내고 성적표는 2월 19일까지 내요. 장학금은 12월 23일까지 낸 성적만 반영해요(이미 지났어요).", "The Korean track needs TOPIK level 2 or similar. If you have only registered for the test, submit the registration slip first and the score report by Feb 19. Scholarships count only scores submitted by Dec 23, which has passed."),
        when: L2("원서 접수일 기준 최근 2년 안에 발급된 것", "Issued within the last two years as of the application date"),
        note: L2("한국어 트랙은 TOPIK 2급 이상 같은 조건이 있어요. 시험에 접수만 했으면 접수증을 먼저 내고 성적표는 2027-02-19까지 내요. 장학금은 2026-12-23까지 낸 성적만 반영해요(이미 지났어요).", "The Korean track needs TOPIK level 2 or similar. If you have only registered for the test, submit the registration slip first and the score report by 2027-02-19. Scholarships count only scores submitted by 2026-12-23, which has passed.")
      }),
      doc("jbnu-ug-bank", "apply", L2("은행잔고증명서", "Bank balance certificate"), {
        paper: ORIGINAL,
        due: tag("제출 전 30일 안 발급", "Issued within 30 days"),
        brief: L2("본인이나 부모 계좌로 1,600만 원 이상이에요. 합격한 뒤에 내도 되지만 비자를 신청하기 전에는 내야 해요.", "From your own or a parent’s account, ₩16,000,000 or more. You may submit it after admission, but before the visa application."),
        when: L2("제출일 기준 30일 안에 발급된 것", "Issued within 30 days of submission"),
        note: L2("원본이에요. 본인이나 부모 계좌로 1,600만 원(약 13,000달러) 이상이에요. 원서를 낼 때나 합격 뒤에 내도 되고, 늦어도 비자 신청 전에 내요. 비자 묶음의 예치증명서와는 명의 · 기한 · 부수가 다를 수 있어요.", "Original, from your own or a parent’s account, ₩16,000,000 (about USD 13,000) or more. You may submit it with the application or after admission, but before the visa application at the latest. Owner, validity and copies can differ from the visa deposit certificate.")
      }),
      doc("jbnu-ug-passport", "apply", L2("여권 사본", "Passport copy")),
      doc("jbnu-ug-arc", "apply", L2("외국인등록증 사본", "Residence card copy"), { only: only("한국에 살고 있는 사람만", "Only if you live in Korea") }),
      doc("jbnu-ug-portfolio", "apply", L2("작품집(포트폴리오, USB 등)", "Portfolio (USB etc.)"), { only: only("예술대학 지원자만", "Only for College of Arts applicants") })
    ],
    // 서류 기한은 그 차수(시작 날)에 매단다: 날짜가 바뀌어도 id가 그대로라 넣어 둔 학생은 「날짜가 바뀌었어요」를 본다. anyRound는 어느 차수에 냈든 같은 기한이다.
    deadlines: [
      freeze({ round: "2026-11-09", key: "docs", start: "2026-11-27", label: L2("2차 서류 제출 마감(2차 원서를 낸 사람만)", "Round 2 document deadline (only if you applied in round 2)"), say: L2("서류를 대학에 내요.", "Submit your documents to the university.") }),
      freeze({ round: "2026-11-09", key: "originals", anyRound: true, start: "2027-02-19", label: L2("아직 내지 않은 원본, 졸업 서류, 어학 성적표 마감", "Remaining originals, graduation documents and test scores due"), say: L2("아직 내지 않은 원본, 졸업 서류, 어학 성적표가 있으면 이날까지 내요.", "Submit any originals, graduation documents or test scores you have not sent yet.") })
    ]
  });
  var JBNU_LANG = freeze({
    source: freeze({ title: L2("전북대학교 한국어학당 입학신청 · 제출서류", "Jeonbuk National University Korean Language Institute: application and documents"), url: "https://wz3.jbnu.ac.kr/lec_korean/10899/subview.do" }),
    id: "docs-jbnu-lang",
    intake: "2027-spring",
    checkedAt: "2026-12-25",
    term: L2("2027 봄학기 접수 기준(학당 누리집)", "Based on the spring 2027 intake (institute pages)"),
    how: L2("온라인으로 접수하고 서류는 스캔해서 올려요. 전형료는 70,000원이에요(2027년 봄학기부터 오른 금액). 낸 서류와 전형료는 돌려주지 않아요.", "Apply online and upload scanned documents. The application fee is ₩70,000 (raised from spring 2027). Documents and the fee are not returned."),
    howShort: L2("온라인으로 접수하고 서류는 스캔해서 올려요.", "Apply online and upload scanned documents."),
    site: "https://wz3.jbnu.ac.kr/sites/lec_korean/index.do",
    rules: [L2("모든 서류에 국문이나 영문 번역본, 또는 공증본을 붙여요. 번역본이면 번역자 확인서를 더 내요.", "Attach a Korean or English translation, or a notarized copy, to every document. With a translation, add the translator confirmation form.")],
    unclear: [],
    docs: [
      doc("jbnu-lang-photo", "apply", L2("사진(3.5 × 4.5cm 컬러)", "Photo (3.5 × 4.5 cm, colour)")),
      doc("jbnu-lang-passport", "apply", L2("여권 사본", "Passport copy")),
      doc("jbnu-lang-grad", "apply", L2("마지막으로 다닌 학교의 졸업증명서", "Graduation certificate from your last school"), {
        paper: SCAN,
        note: L2("원본을 스캔해 올려요.", "Upload a scan of the original."),
        unclear: L2("한국어 안내에는 「(중국)」이라고 붙어 있고 영어 안내에는 모든 지원자 서류로 적혀 있어요. 졸업예정자가 무엇을 내는지도 누리집에 없어요.", "The Korean page marks this line “(China)”, while the English page lists it for all applicants. The page also does not say what students who have not yet graduated submit.")
      }),
      doc("jbnu-lang-transcript", "apply", L2("마지막으로 다닌 학교의 성적증명서", "Transcript from your last school"), { paper: SCAN, note: L2("원본을 스캔해 올려요.", "Upload a scan of the original.") }),
      doc("jbnu-lang-verify", "apply", L2("학력 인증 서류(아포스티유)", "Diploma verification (apostille)"), { paper: ORIGINAL, brief: L2(`${APOSTILLE.ko} 영사인증을 받아도 돼요.`, `${APOSTILLE.en} Consular confirmation is also accepted.`), note: L2("원본이에요. 아포스티유나, 한국 영사관 · 주한 자국 공관의 영사인증을 받아요.", "Original, with an apostille or consular confirmation.") }),
      doc("jbnu-lang-bank", "apply", L2("은행잔고증명서", "Bank balance certificate"), { due: tag("신청 전 30일 안 발급", "Issued within 30 days"), brief: L2("본인이나 부모 명의로 800만 원 이상이에요.", "In your own or a parent’s name, ₩8,000,000 or more."), when: L2("신청일 기준 30일 안에 발급된 것", "Issued within 30 days of applying"), note: L2("본인이나 부모 명의로 800만 원 이상이에요. 비자 묶음의 예치증명서와는 명의 · 기한 · 부수가 다를 수 있어요.", "In your own or a parent’s name, ₩8,000,000 or more. Owner, validity and copies can differ from the visa deposit certificate.") }),
      doc("jbnu-lang-family", "apply", L2("가족관계증명서", "Family relation certificate"), { note: L2("가족 구성원이 모두 나와야 해요.", "All family members must be listed.") })
    ],
    deadlines: []
  });
  var WKU_UG = freeze({
    source: freeze({ title: L2("원광대학교 2027학년도 1학기(3월) 외국인 학부 신(편)입학 모집요강(안)", "Wonkwang University, Spring 2027 undergraduate international admissions guide (draft)"), url: "https://ipsi.wku.ac.kr/detail.do?menuurl=qBExJT7yxTZkr1QAFxkj1g%3D%3D&board_seq=9786" }),
    id: "docs-wku-ug",
    intake: "2027-spring",
    checkedAt: "2026-12-25",
    term: L2("2027학년도 1학기 요강 기준", "Based on the Spring 2027 guide"),
    ask: L2("원광대 국제교류과(063-850-5843, 요강 문의처)", "Wonkwang University Office of International Affairs (+82-63-850-5843, from the guide)"),
    how: L2("요강에 적힌 접수 방법은 국제교류과 방문과 우편이에요. 전형료는 100,000원이고 돌려주지 않아요.", "The guide lists two ways to submit: in person or by post to the Office of International Affairs. The fee is ₩100,000 and is not refunded."),
    howShort: L2("방문이나 우편으로 내요.", "Submit in person or by post."),
    mail: L2("54538 전북 익산시 익산대로 460 원광대학교 국제교류과", "Office of International Affairs, Wonkwang University, 460 Iksan-daero, Iksan, Jeonbuk 54538, South Korea"),
    status: L2("요강 파일 이름에 「(안)」이 붙어 있어 바뀔 수 있어요.", "The guide file is marked as a draft, so it may change."),
    rules: [L2("서류는 한국어나 영어만 받아요. 다른 언어면 번역본에 번역자 확인서와 번역자 신분증 사본을 붙여요. 요강에는 번역 공증 이야기가 없어요.", "Only Korean or English documents are accepted. Other languages need a translation with the translator confirmation form and a copy of the translator’s ID. The guide says nothing about notarizing the translation.")],
    unclear: [L2("우편으로 보내면 접수 마지막 날까지 도착해야 하는지, 그날까지 부치면 되는지 모집요강에 없어요. 보내기 전에 물어보세요.", "The guide does not say whether mailed documents must arrive by the last day of the application period or only be posted by then. Ask before you send them.")],
    docs: [
      doc("wku-ug-forms", "apply", L2("입학원서와 개인정보 동의서", "Application form and privacy consent"), { from: L2("대학의 모집요강 쪽에서 서식을 내려받아요.", "Download the forms from the university’s guide page.") }),
      doc("wku-ug-grad", "apply", L2("고등학교 졸업(예정)증명서", "High school (expected) graduation certificate"), {
        paper: ORIGINAL,
        brief: L2("이미 졸업했으면 졸업증명서를 내요. 졸업예정자는 졸업예정증명서를 먼저 내고, 졸업증명서와 고교 학력인증은 입학 전까지 내요.", "If you have graduated, submit the graduation certificate. If you are about to, submit the expected-graduation certificate first, then the graduation certificate and diploma verification before entry."),
        note: L2("원본이에요. 이미 졸업했으면 졸업증명서를 내요. 졸업한 지 1년이 넘었으면 표준입학허가서가 나오기 전에 꼭 내야 해요. 졸업예정자는 졸업예정증명서를 먼저 낼 수 있고, 졸업증명서와 학력인증 서류는 입학 전까지 내요.", "Original. If you have graduated, submit the graduation certificate. If that was more than 1 year ago, it must arrive before the admission letter is issued. If you are about to graduate you may submit the expected-graduation certificate first, then the graduation certificate and verification before entry.")
      }),
      doc("wku-ug-transcript", "apply", L2("고등학교 전체 성적증명서", "High school transcript (all years)"), { paper: COPY, note: L2("사본이에요.", "A copy.") }),
      doc("wku-ug-verify", "apply", L2("고교 학력인증(아포스티유)", "High school diploma verification (apostille)"), {
        paper: ORIGINAL,
        due: tag("3개월 안 발급", "Issued within 3 months"),
        brief: L2(`${APOSTILLE.ko} 2월 비자 발급 때는 6개월 안에 뗀 것도 인정될 수 있어요.`, `${APOSTILLE.en} At visa time (February), one issued within 6 months may be accepted.`),
        when: L2("3개월 안에 발급된 것이 원칙이에요. 비자 발급 때(2월) 6개월 안이면 인정될 수 있어요.", "Issued within 3 months as a rule; within 6 months at visa time (February) may be accepted."),
        note: L2("원본이에요.", "Original."),
        unclear: L2("졸업증명서에만 받으면 되는지 성적증명서에도 받아야 하는지 모집요강에 없어요.", "The guide does not say whether the apostille is needed only for the graduation certificate or also for the transcript.")
      }),
      doc("wku-ug-passport", "apply", L2("여권 사본", "Passport copy"), { due: tag("6개월 이상 남은 여권", "At least 6 months left"), when: L2("여권이 6개월 이상 남아 있어야 해요.", "At least 6 months of passport validity.") }),
      doc("wku-ug-family", "apply", L2("가족관계증명서", "Family relation certificate"), { paper: COPY, note: L2("사본이에요.", "A copy.") }),
      doc("wku-ug-parents-id", "apply", L2("부모 신분증 사본", "Copies of parents’ ID cards")),
      doc("wku-ug-translator", "apply", L2("번역자 확인서와 번역자 신분증 사본", "Translator confirmation form and translator’s ID copy"), { only: only("번역본을 내는 사람만", "Only if you submit translations") }),
      doc("wku-ug-arc", "apply", L2("외국인등록증 사본", "Residence card copy"), { only: only("한국에 살고 있는 사람만", "Only if you live in Korea") }),
      doc("wku-ug-language", "apply", L2("한국어나 영어 성적 서류", "Language proof (Korean or English)"), { only: only("한국어나 영어 성적이 있는 사람만", "Only if you have a Korean or English score"), note: L2("입학할 때는 필수가 아니에요.", "It is not required for admission.") }),
      doc("wku-ug-bank", "admitted", L2("재정능력 입증서류(잔고증명서)", "Proof of funds (bank balance certificate)"), {
        paper: L2("원본 2부", "Two originals"),
        due: tag("1개월 안 발급", "Issued within 1 month"),
        brief: L2("합격 통보를 받고 등록 기간 안에 발급받아요. 본인 명의로 1,600만 원 이상이고, 통장 앞뒤 사본과 은행 연락처가 있는 서식이 필요해요.", "Get it after the admission notice, during registration. In your own name, ₩16,000,000 or more, with copies of both sides of the bankbook and a bank form showing the bank’s contact."),
        when: L2("발급일부터 1개월 안. 합격 통보 뒤 등록 기간 안에 발급받아요.", "Within 1 month of issue; get it after the admission notice, during registration."),
        note: L2("원본 2부(출입국 · 재외공관용과 대학용)예요. 본인 명의로 1,600만 원 이상이고, 통장 앞뒤 사본과 은행 연락처가 있는 서식이 필요해요. 비자 묶음의 예치증명서와는 명의 · 기한 · 부수가 다를 수 있어요.", "Two originals (one for immigration, one for the university), in your own name, ₩16,000,000 or more, with copies of both sides of the bankbook and a bank form showing the bank’s contact. Owner, validity and copies can differ from the visa deposit certificate.")
      })
    ],
    deadlines: []
  });
  var WKU_LANG = freeze({
    source: freeze({ title: L2("2027학년도 원광대학교 한국문화교육센터 모집요강", "Wonkwang University Korean Culture Education Center admissions guide, 2027"), url: "https://kocult.wku.ac.kr/?page_id=842" }),
    id: "docs-wku-lang",
    intake: "2027-spring",
    checkedAt: "2026-12-25",
    term: L2("2027학년도 요강의 봄학기 일정", "Spring term dates from the 2027 guide"),
    ask: L2("원광대 한국문화교육센터(063-850-5504, 요강 문의처)", "Wonkwang University Korean Culture Education Center (+82-63-850-5504, from the guide)"),
    how: L2("원본과 사본을 나눠 우편이나 방문으로 내요. 전형료 · 교재비는 100,000원이고 처음 입학할 때 한 번 내요.", "Submit originals and copies by post or in person. The application and textbook fee of ₩100,000 is paid once, at first entry."),
    howShort: L2("우편이나 방문으로 내요.", "Submit by post or in person."),
    mail: L2("54538 전북 익산시 익산대로 460 원광대학교 국제교류처 한국문화교육센터", "Center for Korean Language & Cultures, Wonkwang University, 460 Iksan-daero, Iksan, Jeonbuk 54538, South Korea"),
    status: L2("2027학년도 요강이에요. 원문은 센터 누리집에 그림으로 올라와 있어요.", "This is the 2027 guide. The original is posted as images on the center’s website."),
    rules: [L2("한국어나 영어가 아닌 서류는 한국어나 영어 번역본을 함께 내요.", "Documents not in Korean or English need a Korean or English translation.")],
    unclear: [],
    docs: [
      doc("wku-lang-form", "apply", L2("입학지원서(사진 3.5 × 4.5cm)", "Application form (photo 3.5 × 4.5 cm)"), { from: L2("한국문화교육센터 누리집의 「지원 서류」에서 서식을 내려받아요.", "Download the form from “Application Documents” on the center’s website.") }),
      doc("wku-lang-essay", "apply", L2("자기소개서(학업계획 포함)", "Self-introduction (with study plan)")),
      doc("wku-lang-passport", "apply", L2("여권 사본", "Passport copy"), { due: tag("6개월 이상 남은 여권", "At least 6 months left"), when: L2("여권이 6개월 이상 남아 있어야 해요.", "At least 6 months of passport validity.") }),
      doc("wku-lang-family", "apply", L2("가족관계증명서", "Family relation certificate"), { paper: BOTH, brief: L2("지원자와 부모(또는 배우자)가 모두 나오지 않으면 공증을 붙여요.", "If you and your parents (or spouse) are not all listed, attach a notarization."), note: L2("원본과 사본이에요. 지원자와 부모(또는 배우자)가 모두 나오지 않으면 공증을 붙여요.", "Original and copy. If you and your parents (or spouse) are not all listed, attach a notarization.") }),
      doc("wku-lang-parents-id", "apply", L2("부모 신분증 사본", "Copies of parents’ ID cards")),
      doc("wku-lang-grad", "apply", L2("마지막으로 다닌 학교의 졸업증명서(고등학교 이상)", "Graduation certificate (high school or higher)"), { paper: BOTH, note: L2("원본과 사본이에요.", "Original and copy.") }),
      doc("wku-lang-transcript", "apply", L2("마지막으로 다닌 학교의 성적증명서", "Transcript from your last school"), { paper: BOTH, note: L2("원본과 사본이에요.", "Original and copy.") }),
      doc("wku-lang-verify", "apply", L2("학력인증보고서(아포스티유)", "Diploma verification report (apostille)"), { paper: ORIGINAL, due: tag("비자 신청 전 3개월 안 발급", "Within 3 months of the visa application"), brief: APOSTILLE, when: L2("비자 신청일부터 3개월 안에 발급된 것", "Issued within 3 months of the visa application"), note: L2("아포스티유 원본이에요.", "Original apostille.") }),
      doc("wku-lang-bank", "admitted", L2("은행잔고증명서", "Bank balance certificate"), { paper: ORIGINAL, due: tag("비자 신청 전 30일 안 발급", "Within 30 days of the visa application"), brief: L2("본인 명의로 800만 원 이상이에요.", "In your own name, ₩8,000,000 or more."), when: L2("비자 신청일 기준 30일 안에 발급된 것", "Issued within 30 days of the visa application"), note: L2("원본이에요. 본인 명의로 800만 원(6,500달러) 이상이에요. 합격한 뒤에 내요. 비자 묶음의 예치증명서와는 명의 · 기한 · 부수가 다를 수 있어요.", "Original, in your own name, ₩8,000,000 (USD 6,500) or more. Submit after admission. Owner, validity and copies can differ from the visa deposit certificate.") })
    ],
    deadlines: []
  });
  var JJ_UG = freeze({
    source: freeze({ title: L2("2027학년도 전주대학교 전기 외국인 신 · 편입학 특별전형 모집요강", "Jeonju University, Spring 2027 international admissions guide"), url: "https://www.jj.ac.kr/global/admission/guidelines.do" }),
    id: "docs-jj-ug",
    intake: "2027-spring",
    checkedAt: "2026-12-25",
    term: L2("2027학년도 전기 요강 기준", "Based on the Spring 2027 guide"),
    how: L2("oia.jj.ac.kr에서 온라인 원서를 내고 서류와 면접 동영상을 올린 뒤, 서류는 기한까지 국제교육관에 도착하게 보내요. 이메일로는 받지 않아요. 전형료는 120,000원이에요.", "Apply online at oia.jj.ac.kr and upload the documents and interview video, then send the documents so they arrive at the International Education Center by the deadline. Email is not accepted. The fee is ₩120,000."),
    howShort: L2("온라인으로 접수하고 서류는 대학으로 보내요.", "Apply online, then send the documents to the university."),
    site: "https://oia.jj.ac.kr",
    mail: L2("55069 전북 전주시 완산구 천잠로 303 전주대학교 국제교육관 202호", "Room 202, Global Education Center, Jeonju University, 303 Cheonjam-ro, Wansan-gu, Jeonju-si, Jeonbuk-do 55069, Republic of Korea"),
    rules: [
      L2("모든 서류는 원본을 내거나, 번역과 공증을 거쳐 영사인증이나 아포스티유를 받은 것을 내요.", "Submit originals, or documents that have been translated, notarized and apostilled (or confirmed by a consulate)."),
      L2("원서 사진은 최근 3개월 안에 찍은 3 × 4cm 컬러사진을 스캔해 올려요.", "For the photo, upload a scan of a 3 × 4 cm colour photo taken within the last 3 months.")
    ],
    unclear: [L2("제출 방법이 요강 두 곳에서 달라요. 일정표(13쪽)는 방문, 택배, 우편을 모두 적고 지원자 유의사항(27쪽)은 방문이나 우편만 적어요. 택배로 보내기 전에 국제처에 먼저 물어보세요.", "The guide gives two answers on how to send the documents. The schedule (p. 13) says in person, by courier or by post; the applicant notes (p. 27) say in person or by post only. Ask the Office of International Affairs before using a courier.")],
    docs: [
      doc("jj-ug-form", "apply", L2("입학원서", "Application form"), { note: L2("인터넷 접수 뒤 출력해 원본 1부를 내요.", "Print after online application and submit one original.") }),
      doc("jj-ug-passports", "apply", L2("지원자와 부모 여권 사본", "Passport copies for you and your parents"), { due: tag("입학 예정일에 유효한 여권", "Valid on the entry date"), when: L2("입학 예정일에 유효한 여권", "Valid on the planned entry date") }),
      doc("jj-ug-family", "apply", L2("가족관계 증명서류", "Family relation documents"), {
        paper: ORIGINAL,
        brief: L2("부모가 이혼하거나 돌아가셨으면 정부가 발행한 증명서를 더 내요.", "If your parents are divorced or deceased, add the government certificate."),
        note: L2("원본 1부예요. 부모가 이혼하거나 돌아가셨으면 정부 발행 증명서를 더 내요.", "One original. If your parents are divorced or deceased, add the government certificate."),
        unclear: L2("가족관계증명서 원본에 번역과 공증이 필요한지 모집요강에 없어요. 대신 내는 서류에만 공증이 적혀 있어요.", "The guide does not say whether the original needs a translation or notarization. Only substitute documents mention notarization.")
      }),
      doc("jj-ug-grad", "apply", L2("고등학교 졸업(예정)증명서(아포스티유 또는 영사확인)", "High school (expected) graduation certificate (apostille or consular confirmation)"), {
        paper: ORIGINAL,
        brief: L2(`${APOSTILLE.ko} 졸업예정자는 입학 전에 졸업하고, 아포스티유를 받은 졸업증명서와 최종 성적증명서를 내야 해요.`, `${APOSTILLE.en} If you are about to graduate, you must graduate before entry and submit the apostilled certificate and final transcript.`),
        note: L2("원본 1부예요. 졸업예정자는 입학 전에 졸업하지 못하면 입학 허가가 취소돼요. 졸업 뒤 아포스티유를 받은 졸업증명서와 최종 성적증명서를 내요.", "One original. If you do not graduate before entry, admission is cancelled. After graduating, submit the apostilled graduation certificate and the final transcript."),
        unclear: L2("몽골어 증명서에 번역공증이 필요한지 모집요강의 이 서류 줄에는 없고 앞쪽 일반 규칙에만 있어요.", "This line does not say whether a Mongolian certificate needs a notarized translation; only the general rule at the front of the guide does.")
      }),
      doc("jj-ug-transcript", "apply", L2("고등학교 성적증명서(아포스티유 또는 영사확인, 번역공증)", "High school transcript (apostille or consular confirmation, notarized translation)"), { paper: ORIGINAL, note: L2("원본 1부예요.", "One original.") }),
      doc("jj-ug-language", "apply", L2("한국어나 영어 성적 서류", "Language proof"), { due: tag("접수 시작일에 유효한 것", "Valid when applications open"), brief: L2("한국어 트랙은 TOPIK 2급 이상이나 세종학당 초급2 이상 같은 조건이 있어요. 온라인 세종학당은 안 돼요.", "The Korean track needs TOPIK level 2, King Sejong Institute Beginner 2 or similar. Online King Sejong courses do not count."), when: L2("원서 접수 시작일에 유효한 것", "Valid on the first day of applications"), note: L2("한국어 트랙은 TOPIK 2급 이상, 세종학당 초급2 이상(온라인 세종학당은 안 됨), 사회통합프로그램 2단계 같은 조건이에요.", "The Korean track needs TOPIK level 2 or higher, King Sejong Institute Beginner 2 or higher (not online), Social Integration Program level 2 or similar.") }),
      doc("jj-ug-arc", "apply", L2("외국인등록증 앞뒤 사본", "Residence card copy (front and back)"), { only: only("한국에 살고 있는 사람만", "Only if you live in Korea") }),
      doc("jj-ug-video", "apply", L2("면접 동영상", "Interview video"), { note: L2("3분 안, 100MB 이하로 원서 접수 기간에 올려요. 한국어 트랙은 한국어로 답해요.", "Up to 3 minutes and 100 MB, uploaded during the application period. Korean-track applicants answer in Korean.") }),
      doc("jj-ug-bank", "admitted", L2("재정능력 입증서류(잔고증명서)", "Proof of funds (bank balance certificate)"), { paper: ORIGINAL, due: tag("원서를 낸 뒤 발급", "Issued after you applied"), brief: L2("본인이나 부모 명의로 1,600만 원 이상이에요. 영어나 중국어가 아니면 번역공증도 내요. 내는 기한은 대학이 합격자에게 따로 알려요.", "In your own or a parent’s name, ₩16,000,000 or more. If it is not in English or Chinese, add a notarized translation. The university tells admitted students the deadline."), when: L2("원서 접수 뒤에 발급된 것만", "Issued after you applied"), note: L2("원본 1부예요. 최종 합격자만 내요. 본인이나 부모 명의로 1,600만 원(13,000달러) 이상이에요. 기한은 대학이 따로 알려요. 영어 · 중국어가 아닌 말로 발급된 잔고증명서는 원본과 번역공증 원본을 함께 내요. 비자 묶음의 예치증명서와는 명의 · 기한 · 부수가 다를 수 있어요.", "One original, final admits only, in your own or a parent’s name, ₩16,000,000 (USD 13,000) or more. The university sets the deadline separately. A balance certificate issued in a language other than English or Chinese needs the original and a notarized translation. Owner, validity and copies can differ from the visa deposit certificate.") })
    ],
    deadlines: [
      freeze({ round: "2026-12-01", key: "docs", start: "2026-12-18", label: L2("2차 서류 도착 기한(2차 원서를 낸 사람만, 대학 도착 기준)", "Round 2 documents must arrive (round 2 applicants only, arrival at the university)"), say: L2("서류가 대학에 도착해야 해요.", "Your documents must reach the university.") }),
      freeze({ round: "2027-01-04", key: "docs", start: "2027-01-15", label: L2("3차 서류 도착 기한(3차 원서를 낸 사람만, 대학 도착 기준)", "Round 3 documents must arrive (round 3 applicants only, arrival at the university)"), say: L2("서류가 대학에 도착해야 해요.", "Your documents must reach the university.") })
    ]
  });
  var PROGRAM_DOCS = freeze({ "jbnu-ug": JBNU_UG, "jbnu-lang": JBNU_LANG, "wku-ug": WKU_UG, "wku-lang": WKU_LANG, "jj-ug": JJ_UG });
  var SPONSOR_CHECK = L2("KVAC 누리집에 「우수 인증 대학은 해당되지 않음」이라고 적혀 있어요. 내 대학이 여기에 들어가는지, 97만 원이 한 달 소득인지 다른 기준인지 물어보세요.", "KVAC says this does not apply to top-certified universities. Ask whether your university counts, and whether ₩970,000 is a monthly income or another measure.");
  var EXEMPT = L2("KVAC 누리집에 「우수 인증 대학은 해당되지 않음」이라고 적혀 있어요. 내 대학이 여기에 들어가는지 물어보세요.", "KVAC says this does not apply to top-certified universities. Ask whether your university counts.");
  var top = (rest = null, scholar = false) => freeze({ rest, scholar });
  var SPONSOR_REST = L2("KVAC 누리집에는 재정능력 총액이 97만 원 이상이라고만 적혀 있어요. 한 달 소득을 말하는지 물어보세요.", "KVAC only says the total must be at least ₩970,000. Ask whether that means monthly income.");
  var KVAC_FORM = L2("KVAC 누리집에서 서식을 내려받아요.", "Download the form from the KVAC website.");
  var EXEMPT_D4 = L2("KVAC 누리집에 「* 우수인증대학 제외」라고 적혀 있어요. 내 대학이 여기에 들어가는지 물어보세요.", "KVAC says this does not apply to top-certified universities. Ask whether your university counts.");
  var visaCommon = (p, src) => [
    doc(`${p}-form`, "visa", L2("사증발급신청서(비자 신청서)", "Visa application form"), { from: KVAC_FORM }),
    doc(`${p}-photo`, "visa", L2("컬러사진(3.5 × 4.5cm)", "Colour photo (3.5 × 4.5 cm)"), { due: tag("최근 6개월 안", "Last 6 months"), brief: L2("흰색이나 황백색 배경에 정면으로 찍어요. 모자와 선글라스를 벗고 눈과 귀가 보여야 해요.", "White or off-white background, facing forward. No hat or sunglasses; eyes and ears visible."), when: L2("최근 6개월 안에 찍은 것", "Taken within the last 6 months"), note: L2("흰색이나 황백색 배경, 정면, 선글라스 · 모자 없이 눈과 귀가 보여야 해요.", "White or off-white background, facing forward, no sunglasses or hat, eyes and ears visible.") }),
    doc(`${p}-passport`, "visa", L2("여권과 여권 사본 1장", "Passport and one copy"), { due: tag("접수일부터 6개월 이상", "6 months or more left"), when: L2("접수일부터 6개월 이상 남아 있어야 해요.", "At least 6 months of validity from the application date.") }),
    doc(`${p}-essay`, "visa", L2("자기소개서(KVAC 서식, 본인 서명)", "Self-introduction (KVAC form, signed by you)"), { from: KVAC_FORM, unclear: L2("KVAC 누리집에 「전액 장학생 및 우수 인증 대학은 해당되지 않음」이라고 적혀 있어요. 내가 여기에 들어가는지 물어보세요.", "KVAC says this does not apply to full scholarship holders and top-certified universities. Ask whether that includes you."), top: top(null, true) }),
    doc(`${p}-admission`, "visa", L2("표준입학허가서", "Standard certificate of admission"), { due: tag("유효기간 3개월", "Valid for 3 months"), brief: L2("합격하면 대학이 보내 주는 비자용 입학 허가서예요.", "The admission letter for your visa, sent by the university after admission."), from: L2("합격한 대학이 보내 줘요.", "Sent by the university after admission."), when: L2("유효기간 3개월", "Valid for 3 months") }),
    doc(`${p}-bizreg`, "visa", L2("교육기관 사업자등록증 사본", "Copy of the school’s business registration"), { due: tag("최근 6개월 안 발급", "Issued in the last 6 months"), brief: L2("대학에서 받아요.", "From the university."), from: L2("대학에서 받아요.", "From the university."), when: L2("최근 6개월 안에 발급된 것", "Issued within the last 6 months") })
  ];
  var visaTail = (p) => [
    doc(`${p}-sponsor`, "visa", L2("유학경비 부담능력 입증자료", "Proof that your sponsor can pay"), { brief: L2("부모가 학비와 생활비를 댈 수 있다는 서류예요. 유학경비 지원확인서, 신분증, 관계 증명에 소득 서류를 붙여요. 직장인은 사회보험료 납부확인서와 재직증명서 원본, 사업자는 납세증명서와 법인상세조회서, 그 밖에는 최근 3개월 은행 거래내역이에요.", "Shows that your parents can pay: a support confirmation, IDs, proof of relationship and income papers. Employees: social insurance record and original employment certificate. Business owners: tax certificate and company record. Others: 3 months of bank statements."), note: L2("기본은 부모가 입증해요(부모가 없을 때만 형제자매). 유학경비 지원확인서, 신분증과 관계 증명, 사업자는 납세증명서(etax.mta.mn 영문)와 법인상세조회서(E-Mongolia), 직장인은 사회보험료 납부확인서와 재직증명서 원본, 그 밖에는 최근 3개월 은행거래내역서예요. KVAC 누리집에는 「재정능력 총액이 97만 원(250만 투그릭) 이상」이고 최근 6개월 사회보험료 납부내역으로 월평균 소득을 계산한다고 적혀 있어요. 입증하는 사람의 소득 조건으로 읽혀요. KVAC 누리집에서 예치증명서가 아니라 이 서류에 적힌 조건이에요.", "Usually your parents (siblings only if there are no parents): a support confirmation, IDs and proof of relationship; business owners add a tax certificate (English, etax.mta.mn) and a company record (E-Mongolia); employees add social insurance records and an original employment certificate; otherwise 3 months of bank statements. KVAC says the “total financial ability” must be at least ₩970,000 (MNT 2,500,000), with average monthly income taken from 6 months of social insurance. This reads as the sponsor’s income. It is listed separately from the deposit."), unclear: SPONSOR_CHECK, top: top(SPONSOR_REST) }),
    doc(`${p}-civil`, "visa", L2("혼인관계증명서(만 19세 미만은 출생등록증명서)", "Marriage record (under 19: birth registration certificate)"), { from: L2("E-Mongolia에서 외국어로 발급해요.", "Issued in a foreign language from E-Mongolia.") }),
    doc(`${p}-birth`, "visa", L2("출생증명서", "Birth certificate")),
    doc(`${p}-crime`, "visa", L2("범죄경력증명서", "Criminal record certificate"), { from: L2("E-Mongolia에서 외국어로 발급해요.", "Issued in a foreign language from E-Mongolia."), only: only("만 18세 이상이고 처음 신청하는 사람만", "Only if you are 18 or older and applying for the first time") }),
    doc(`${p}-tb`, "visa", L2("결핵진단서", "Tuberculosis test certificate"), { due: tag("신청 전 3개월 안", "Within 3 months before"), brief: L2("주몽골 대한민국 대사관이 지정한 병원에서 받아요. 병원 목록은 KVAC 누리집에 있어요.", "From a clinic designated by the Korean Embassy in Mongolia. The list is on the KVAC website."), note: L2("주몽골 대한민국 대사관이 지정한 병원에서 받아요. 지정병원 목록은 KVAC 누리집 「Important Notices」에 있고, 비자 신청일 전 3개월 안에 발급된 것만 받아요.", "From a clinic designated by the Korean Embassy in Mongolia. The list is under “Important Notices” on the KVAC site, and only certificates issued within 3 months before you apply are accepted.") }),
    doc(`${p}-school`, "visa", L2("마지막으로 다닌 학교의 졸업증명서와 성적증명서", "Graduation certificate and transcript from your last school"), { paper: ORIGINAL, brief: L2("아포스티유나 영사확인을 받아요. 대학에 다니고 있거나 그만뒀으면 고등학교 졸업장, 대학 재학증명서, 전 학년 성적증명서를 내요.", "With an apostille or consular confirmation. If you are in or left university: high school diploma, university enrolment certificate and transcripts for all years."), note: L2("아포스티유나 영사확인을 받은 원본이에요. 대학에 다니고 있거나 그만둔 사람은 고등학교 졸업장, 대학 재학증명서, 전 학년 성적증명서를 내요.", "Originals with an apostille or consular confirmation. If you are in university or left before graduating, submit your high school diploma, university enrolment certificate and transcripts for all years."), unclear: L2("KVAC 누리집에 「한∙몽 졸업자의 경우 원본 가능」이라고도 적혀 있어요. 몽골에서 졸업했으면 아포스티유 없이 원본만 내도 되는지 물어보세요.", "KVAC also says originals are allowed for “Korea–Mongolia graduates” (「한∙몽 졸업자의 경우 원본 가능」). Ask whether graduates in Mongolia can submit originals without an apostille.") }),
    doc(`${p}-language`, "visa", L2("어학능력 입증서류", "Language proof"), { only: only("어학능력 요건이 있는 대학에 가는 사람만", "Only if your university has a language requirement") })
  ];
  var VISA_TRANSLATION = L2("몽골어 서류는 번역본 원본에 번역자 신분증 사본과 번역자 확인서를 붙여요.", "Mongolian documents need an original translation with the translator’s ID copy and the translator confirmation form.");
  var VISA_PLACE = freeze({
    rule: L2(
      "신청은 본인이 직접 가는 것이 원칙이에요. 2026년 12월 31일까지는 비자신청센터(KVAC)나 공인대행법인이 받고, 2027년 1월 1일부터는 KVAC에서만 받아요. 그때부터 남에게 맡길 때는 KVAC나 대사관에 등록한 업체만 쓸 수 있어요(주몽골 한국대사관 2026-11-23 공고).",
      "You apply in person as a rule. Until Dec 31, 2026 the visa center (KVAC) or an authorized agency takes applications; from Jan 1, 2027, only KVAC does. From then on, anyone filing for you must be an agency registered with KVAC or the embassy (Korean Embassy in Mongolia notice, 2026-11-23)."
    ),
    short: L2("비자신청센터(KVAC)에 직접 가서 내요", "In person at the visa center (KVAC)"),
    say: L2(
      "2027년 1월 1일부터 비자신청센터(KVAC)에서만 받아요. 직접 가는 것이 원칙이고, 남에게 맡길 때는 KVAC나 대사관에 등록한 업체만 쓸 수 있어요.",
      "From Jan 1, 2027, only at the visa center (KVAC). You apply in person as a rule; anyone filing for you must be an agency registered with KVAC or the embassy."
    )
  });
  var VISA_DOCS = freeze({
    "D-2": freeze({
      id: "docs-visa-d2",
      name: L2("유학(D-2)", "Student (D-2)"),
      source: KVAC_D22,
      checkedAt: "2026-12-25",
      rules: [VISA_PLACE.rule, VISA_TRANSLATION],
      place: VISA_PLACE,
      docs: [
        ...visaCommon("visa-d2"),
        doc("visa-d2-deposit", "visa", L2("예치증명서와 몽골 계좌 거래내역서", "Deposit certificate and Mongolian bank statement"), {
          due: freeze([L2("신청일 14일 안 발급", "Issued within 14 days"), L2("30일 이상 유지", "Kept for 30 days or more")]),
          brief: freeze({ local: L2("본인이나 부모 계좌에 1,600만 원 이상 있어야 해요(수도권 밖 대학).", "At least ₩16,000,000 in your own or a parent’s account (university outside the Seoul area)."), metro: L2("본인이나 부모 계좌에 2,000만 원 이상 있어야 해요(수도권 대학).", "At least ₩20,000,000 in your own or a parent’s account (university in the Seoul area).") }),
          when: L2("비자 신청일 기준 14일 안에 발급, 같은 금액을 30일 이상 유지", "Issued within 14 days of the visa application; keep the amount for at least 30 days"),
          note: L2("수도권 대학 2,000만 원, 비수도권 대학 1,600만 원 이상이에요. 본인이나 부모의 몽골 은행 계좌 거래내역서를 함께 내요. 대학에 내는 잔고 증명과는 명의 · 기한 · 부수가 다를 수 있어요.", "₩20,000,000 for Seoul-area universities, ₩16,000,000 elsewhere, plus the statement of your own or a parent’s Mongolian bank account. Owner, validity and copies can differ from the bank certificate the university asks for."),
          unclear: EXEMPT,
          top: top()
        }),
        ...visaTail("visa-d2")
      ]
    }),
    "D-4-1": freeze({
      id: "docs-visa-d4-1",
      name: L2("어학연수(D-4-1)", "Language trainee (D-4-1)"),
      source: KVAC_D42,
      checkedAt: "2026-12-25",
      rules: [VISA_PLACE.rule, VISA_TRANSLATION],
      place: VISA_PLACE,
      docs: [
        ...visaCommon("visa-d4"),
        doc("visa-d4-plan", "visa", L2("연수계획서와 연수과정 운영 현황", "Training plan and program overview"), { from: L2("대학이 준비해요.", "Prepared by the university.") }),
        doc("visa-d4-deposit", "visa", L2("예치증명서와 몽골 은행잔고증명서", "Deposit certificate and Mongolian bank balance certificate"), {
          due: freeze([L2("신청일 2주 안 발급", "Issued within 2 weeks"), L2("30일 이상 유지", "Kept for 30 days or more")]),
          brief: freeze({ local: L2("본인이나 부모 계좌에 800만 원 이상 있어야 해요(수도권 밖 대학).", "At least ₩8,000,000 in your own or a parent’s account (university outside the Seoul area)."), metro: L2("본인이나 부모 계좌에 1,000만 원 이상 있어야 해요(수도권 대학).", "At least ₩10,000,000 in your own or a parent’s account (university in the Seoul area).") }),
          when: L2("비자 신청일 기준 2주 안에 발급, 같은 금액을 30일 이상 유지", "Issued within 2 weeks of the visa application; keep the amount for at least 30 days"),
          note: L2("수도권 대학 1,000만 원, 비수도권 대학 800만 원 이상이에요. 본인이나 부모의 몽골 은행 잔고증명서를 함께 내요. KVAC 누리집의 문장이 「800만원 이상(비」에서 끊겨 있어요. 대학에 내는 잔고 증명과는 명의 · 기한 · 부수가 다를 수 있어요.", "₩10,000,000 for Seoul-area universities, ₩8,000,000 elsewhere, plus the balance certificate of your own or a parent’s Mongolian bank account. The KVAC sentence is cut off after “₩8,000,000 or more (non-”. Owner, validity and copies can differ from the bank certificate the university asks for."),
          unclear: EXEMPT_D4,
          top: top()
        }),
        ...visaTail("visa-d4")
      ]
    })
  });
  var TRANSLATE_DOCS = freeze({
    "jbnu-ug-grad": "grad",
    "jbnu-ug-transcript": "transcript",
    "jbnu-lang-grad": "grad",
    "jbnu-lang-transcript": "transcript",
    "wku-ug-grad": "grad",
    "wku-ug-transcript": "transcript",
    "wku-lang-grad": "grad",
    "wku-lang-transcript": "transcript",
    "jj-ug-grad": "grad",
    "jj-ug-transcript": "transcript",
    "visa-d2-school": "either",
    "visa-d4-school": "either"
  });
  var visaFor = (program) => program && program.level === "language" ? "D-4-1" : "D-2";
  var THIS_UNIV = L2("이 대학은", "This university is");
  var NOT_NEEDED = L2("우수 인증 대학이라 KVAC 안내대로면 내지 않아요.", "Top-certified university: not needed, by the KVAC list.");
  var UNLESS_SCHOLAR = L2("전액 장학생이 아니면 내야 해요.", "Required unless you have a full scholarship.");
  var COURSE = freeze({ language: L2("어학연수과정", "language program"), undergraduate: L2("학위과정", "degree program") });
  function visaDocsFor(program, who = THIS_UNIV) {
    const vd = VISA_DOCS[visaFor(program)];
    const a = program ? program.accreditation : null;
    if (!a || a.status !== "top" && a.status !== "certified") return vd;
    const isTop = a.status === "top", course = COURSE[program.level] || COURSE.undergraduate;
    const why = (d) => isTop ? L2(`${who.ko} ${a.round}년 평가의 우수 인증 대학이라 KVAC 안내대로면 이 서류를 내지 않아요.`, `${who.en} top-certified in the ${a.round} review, so by the KVAC list you do not need this document.`) : d.top.scholar ? L2(`${who.ko} ${a.round}년 평가에서 ${course.ko} 인증 대학이지만 우수 인증 대학은 아니라서, 전액 장학생이 아니면 이 서류를 내야 해요.`, `${who.en} certified for its ${course.en} in the ${a.round} review but is not top-certified, so you need this document unless you have a full scholarship.`) : L2(`${who.ko} ${a.round}년 평가에서 ${course.ko} 인증 대학이지만 우수 인증 대학은 아니라서 이 서류를 내야 해요.`, `${who.en} certified for its ${course.en} in the ${a.round} review but is not top-certified, so you need this document.`);
    const docs = vd.docs.map((d) => !d.top ? d : freeze({
      ...d,
      note: d.note ? L2(`${d.note.ko} ${why(d).ko}`, `${d.note.en} ${why(d).en}`) : why(d),
      // 우수 인증 대학이면 서류를 내지 않으니 남는 물음(97만 원 기준)도 물을 까닭이 없다.
      unclear: isTop ? null : d.top.rest,
      ...isTop ? { paper: null, due: null, brief: NOT_NEEDED } : d.top.scholar ? { brief: UNLESS_SCHOLAR } : {},
      only: isTop ? d.only || only("우수 인증 대학이 아닌 대학에 가는 사람만", "Only if your university is not top-certified") : d.only
    }));
    return freeze({ ...vd, docs: freeze(docs), accreditation: a });
  }

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/channel-data.mjs
  var L3 = (ko, en) => Object.freeze({ ko, en });
  var DATE_KINDS = Object.freeze(["apply", "exam", "result", "deadline"]);
  var FOR_YOU = Object.freeze(["topikExam", "finance", "gksGrade", "program"]);
  var POST_STATUS = Object.freeze(["official", "announced"]);
  var CHANNEL_TONES = Object.freeze(["lapis", "meadow", "ink", "coral"]);
  var CHANNELS = Object.freeze([
    { id: "topik", tone: "lapis", name: L3("TOPIK", "TOPIK"), sub: L3("시험 일정, 접수, 성적 쓰는 법", "Test dates, registration and using your score") },
    { id: "visa", tone: "ink", name: L3("비자와 서류", "Visas and documents"), sub: L3("유학 비자, 잔고 증명, 서류 확인", "Student visas, proof of funds and document checks") },
    { id: "scholarship", tone: "meadow", name: L3("장학금", "Scholarships"), sub: L3("정부 장학금, 대학 장학금, 모집 시기", "Government and university scholarships and when they open") },
    { id: "scam", tone: "coral", name: L3("사기 주의", "Scam alerts"), sub: L3("가짜 유학원 가리는 법, 공식 창구", "Spotting fake agencies and finding the official desks") },
    { id: "univ", tone: "lapis", name: L3("대학 소식", "University news"), sub: L3("공개 모집 요강의 접수 일정", "Application dates from published admissions guides") },
    // 취업(2026-11-27): 유학생 · 졸업생이 일할 수 있는 규칙과 공식 행사. 개별 채용 공고는 싣지 않는다(공고 연동은 법 확인 전 끔, 결정 11-10 BM v1.16 ⑤).
    { id: "jobs", tone: "meadow", name: L3("취업", "Jobs"), sub: L3("유학생 · 졸업생이 일할 수 있는 규칙", "Work rules for students and graduates") }
  ].map(Object.freeze));
  var COLLECTING = Object.freeze([L3("한국 생활", "Life in Korea"), Object.freeze({ channel: "jobs", ko: "취업", en: "Jobs" }), L3("선배 이야기", "Stories from seniors"), L3("부모님 방", "For parents")]);
  var freezePost = (p) => Object.freeze({ ...p, points: Object.freeze([...p.points]), dates: Object.freeze((p.dates || []).map(Object.freeze)) });
  var KVAC_D23 = "https://www.visaforkorea.mn/ko/study-visa-d-2-1d-2-4";
  var POSTS = Object.freeze([
    // 2026-12-25 자료 회차: 몽골 시행처 topik.mn의 2027년 시험 일정 표에서 직접 읽었다. 시험일과 성적 발표일은 TOPIK 누리집의 국외 일정(2026-11-11)과도 같다.
    {
      id: "topik-mn-2027",
      channel: "topik",
      status: "official",
      title: L3("2027년 몽골 TOPIK PBT(종이 시험), 첫 접수는 1월 18일~22일이에요", "2027 paper-based TOPIK (PBT) in Mongolia: first registration is January 18–22"),
      points: [
        L3(
          "2027년 몽골에서 보는 TOPIK PBT(종이 시험) 일정이에요. 모두 네 번 열려요. 접수 기간은 회차마다 닷새이고, 한국에서 보는 시험의 접수일과 달라요. 성적은 시험을 본 지 한 달이 넘어야 발표돼요. 몽골에서는 시행처인 topik.mn에서 접수해요.",
          "In 2027 the paper-based TOPIK (PBT) is held four times in Mongolia. Each registration period lasts five days and differs from the dates for tests in Korea. Scores are released more than a month after the test. In Mongolia, you register with the local organizer, topik.mn."
        ),
        L3(
          "TOPIK 제111회는 1월 18일부터 22일까지 접수하고 4월 11일에 시험을 봐요. 제112회는 2월 15일부터 19일까지 접수하고 5월 16일에 봐요. 제114회는 6월 28일부터 7월 2일까지 접수하고 10월 17일에 봐요. 제115회는 8월 16일부터 20일까지 접수하고 11월 14일에 봐요. 시험 날짜는 모두 일요일이에요.",
          "TOPIK round 111: register January 18 to 22, test on April 11. Round 112: register February 15 to 19, test on May 16. Round 114: register June 28 to July 2, test on October 17. Round 115: register August 16 to 20, test on November 14. All test days are Sundays."
        ),
        L3(
          "몽골 TOPIK 성적이 나오는 날짜(성적 발표일)도 정해졌어요. 1월에 접수하는 제111회는 5월 31일, 2월에 접수하는 제112회는 6월 24일, 6월 말에 접수하는 제114회는 12월 9일, 8월에 접수하는 제115회는 12월 23일에 시험 성적이 나와요. 원서에 쓸 성적이면 원서 마감 전에 성적이 나오는 회차를 고르세요.",
          "TOPIK results are announced on May 31 for round 111 (register in January), June 24 for round 112 (February), December 9 for round 114 (late June) and December 23 for round 115 (August). If you need the score for an application, choose a round whose results are ready before the application deadline."
        )
      ],
      note: L3(
        "불가피한 사정이 생기면 일정이 바뀔 수 있으니 접수하기 전에 topik.mn에서 다시 확인하세요. 제110회와 제113회는 몽골 일정에 없어요. 문의 전화번호는 +976 7755-0855이고 월요일부터 금요일까지 받아요(접수 기간에는 09:00~17:00, 다른 때는 11:00~17:00).",
        "The schedule may change if something unavoidable happens, so check topik.mn again before you register. Rounds 110 and 113 are not on the Mongolia schedule. For questions, phone +976 7755-0855, Monday to Friday (09:00–17:00 during registration, 11:00–17:00 at other times)."
      ),
      source: { title: L3("몽골 TOPIK 시행처(topik.mn) 2027년 시험 일정", "TOPIK organizer in Mongolia (topik.mn): 2027 test schedule"), url: "https://topik.mn/Home/Content/3" },
      checkedAt: "2026-12-25",
      postedAt: "2026-12-25",
      dates: [
        { id: "topik-pbt111-apply-mn", kind: "apply", start: "2027-01-18", end: "2027-01-22", label: L3("PBT 제111회 접수(몽골)", "PBT round 111 registration (Mongolia)") },
        { id: "topik-pbt112-apply-mn", kind: "apply", start: "2027-02-15", end: "2027-02-19", label: L3("PBT 제112회 접수(몽골)", "PBT round 112 registration (Mongolia)") },
        { id: "topik-pbt111-exam-mn", kind: "exam", start: "2027-04-11", label: L3("PBT 제111회 시험(몽골)", "PBT round 111 test (Mongolia)") },
        { id: "topik-pbt112-exam-mn", kind: "exam", start: "2027-05-16", label: L3("PBT 제112회 시험(몽골)", "PBT round 112 test (Mongolia)") },
        { id: "topik-pbt111-result", kind: "result", start: "2027-05-31", label: L3("PBT 제111회 성적 발표", "PBT round 111 results") },
        { id: "topik-pbt112-result", kind: "result", start: "2027-06-24", label: L3("PBT 제112회 성적 발표", "PBT round 112 results") },
        { id: "topik-pbt114-apply-mn", kind: "apply", start: "2027-06-28", end: "2027-07-02", label: L3("PBT 제114회 접수(몽골)", "PBT round 114 registration (Mongolia)") },
        { id: "topik-pbt115-apply-mn", kind: "apply", start: "2027-08-16", end: "2027-08-20", label: L3("PBT 제115회 접수(몽골)", "PBT round 115 registration (Mongolia)") },
        { id: "topik-pbt114-exam-mn", kind: "exam", start: "2027-10-17", label: L3("PBT 제114회 시험(몽골)", "PBT round 114 test (Mongolia)") },
        { id: "topik-pbt115-exam-mn", kind: "exam", start: "2027-11-14", label: L3("PBT 제115회 시험(몽골)", "PBT round 115 test (Mongolia)") },
        { id: "topik-pbt114-result", kind: "result", start: "2027-12-09", label: L3("PBT 제114회 성적 발표", "PBT round 114 results") },
        { id: "topik-pbt115-result", kind: "result", start: "2027-12-23", label: L3("PBT 제115회 성적 발표", "PBT round 115 results") }
      ],
      forYou: "topikExam",
      action: { label: L3("몽골 TOPIK 접수처(topik.mn)", "TOPIK registration in Mongolia (topik.mn)"), url: "https://topik.mn/" }
    },
    {
      id: "topik-mn-2026-results",
      channel: "topik",
      status: "official",
      title: L3("2026년 하반기 몽골 TOPIK 성적 발표 일정", "TOPIK score release schedule for Mongolia, second half of 2026"),
      points: [
        L3("PBT 제108회(10월 18일 시험) 성적 발표 예정일은 12월 10일, 제109회(11월 15일 시험)는 12월 22일이었어요.", "Scores for PBT round 108 (October 18) were scheduled for December 10 and those for round 109 (November 15) for December 22."),
        L3("IBT 제16회(11월 28일 몽골국립대학교 시험) 성적 발표 예정일은 12월 18일이었어요.", "Scores for IBT round 16 (November 28 at the National University of Mongolia) were scheduled for December 18."),
        L3("TOPIK 성적은 성적 발표일로부터 2년 동안 유효해요.", "TOPIK scores are valid for two years from the results date.")
      ],
      source: { title: L3("TOPIK 누리집 시험 일정", "TOPIK official test schedule"), url: "https://www.topik.go.kr/TWGUID/TWGUID0020.do?searchGubun=ALL" },
      checkedAt: "2026-12-25",
      postedAt: "2026-11-21",
      dates: [
        { id: "topik-ibt16-exam-mn", kind: "exam", start: "2026-11-28", label: L3("IBT 제16회 시험(몽골)", "IBT round 16 test (Mongolia)"), url: "https://topik.mn/ibt/Home/Content/3" },
        { id: "topik-pbt108-result", kind: "result", start: "2026-12-10", label: L3("PBT 제108회 성적 발표", "PBT round 108 results") },
        { id: "topik-ibt16-result", kind: "result", start: "2026-12-18", label: L3("IBT 제16회 성적 발표", "IBT round 16 results") },
        { id: "topik-pbt109-result", kind: "result", start: "2026-12-22", label: L3("PBT 제109회 성적 발표", "PBT round 109 results") }
      ],
      forYou: "topikExam",
      action: { label: L3("TOPIK 누리집 열기", "Open the TOPIK site"), url: "https://www.topik.go.kr/" }
    },
    {
      id: "topik-2027-plan",
      channel: "topik",
      status: "official",
      title: L3("2027년 TOPIK, 몽골과 한국의 접수일을 구분해 주세요", "2027 TOPIK registration dates differ in Mongolia and Korea"),
      points: [
        L3("2027년에는 PBT가 제110회부터 제115회까지 여섯 번, IBT가 제17회부터 제22회까지 여섯 번 열려요(교육부 공고 제2026-419호).", "In 2027 there are six PBT rounds (110–115) and six IBT rounds (17–22), under Ministry of Education notice 2026-419."),
        L3("몽골에서 보는 제111회 PBT는 2027년 1월 18일부터 22일까지 접수해요. 다른 회차의 날짜는 이 주제의 「2027년 몽골 TOPIK PBT(종이 시험)」 글에 있어요.", "For PBT round 111 in Mongolia, registration runs from January 18 to 22, 2027. Dates for the other rounds are in the “2027 paper-based TOPIK (PBT) in Mongolia” post in this topic."),
        L3("제111회 PBT 한국 국내 접수는 2027년 1월 26일부터 2월 1일까지예요. 이 기간은 몽골 접수에 적용되지 않아요.", "Registration for PBT round 111 in Korea runs from January 26 to February 1, 2027. These dates apply only to tests in Korea.")
      ],
      source: { title: L3("TOPIK 누리집 「2027년 한국어능력시험 시행계획 공고」", "TOPIK site: 2027 TOPIK administration plan"), url: "https://www.topik.go.kr/TWINFO/TWINFO0011.do?bbsId=BBSMSTR00076&nttId=140003" },
      checkedAt: "2026-12-25",
      postedAt: "2026-11-21",
      dates: [],
      forYou: null,
      action: { label: L3("몽골 TOPIK 접수처(topik.mn)", "TOPIK registration in Mongolia (topik.mn)"), url: "https://topik.mn/" }
    },
    // 2026-12-01 자료 회차: TOPIK 누리집 공지 본문에서 직접 읽었다. 한국 안에서 보는 시험의 접수만 다룬다.
    {
      id: "topik-110-kr-apply",
      channel: "topik",
      status: "official",
      title: L3("한국에서 보는 제110회 TOPIK 접수는 12월 14일에 끝났어요", "TOPIK round 110 in Korea: registration closed on Dec 14"),
      points: [
        L3(
          "제110회 TOPIK은 2027년 1월 10일 일요일에 한국에서 열려요. 접수는 2026년 12월 14일 16시에 끝났고 추가 접수는 없어요. 성적은 2027년 2월 4일 15시에 발표돼요.",
          "TOPIK round 110 is held in Korea on Sunday, Jan 10, 2027. Registration closed at 16:00 on Dec 14, 2026, and there is no extra registration. Results come out at 15:00 on Feb 4, 2027."
        ),
        L3("수험표는 12월 28일 10시부터 시험이 시작되기 전까지 출력할 수 있어요.", "You can print your test ticket from 10:00 on Dec 28 until the test starts."),
        L3("환불을 신청하면 12월 21일까지는 응시료의 50%, 12월 22일부터 2027년 1월 9일 13시까지는 40%를 돌려받아요. 매일 9~10시는 누리집 점검 시간이고, 밤 11시~아침 7시는 은행 점검으로 신청에 오류가 날 수 있어요.", "Refunds are 50% of the fee through Dec 21, then 40% from Dec 22 until 13:00 on Jan 9, 2027. The site is down 9:00–10:00 daily, and bank maintenance (23:00–7:00) can cause errors.")
      ],
      // 2026-12-14 17 자료 회차: 접수가 끝나 같은 공지 본문의 정정 · 수험표 · 환불 · 성적 발표 날짜로 바꿨다.
      // 2026-12-15 17 자료 회차: 지나간 환불 신청 불가 시간(12-14 18시~12-15 9시) 문장을 뺐다.
      note: L3(
        "시험 날 가져갈 신분증의 영문 성명이 수험표의 영문 성명과 일부라도 다르면 시험을 볼 수 없고, 모바일 신분증은 인정되지 않아요. 이 글은 한국에서 보는 시험 안내이고, 시각은 모두 한국 시간이에요. 몽골에서 보는 시험은 topik.mn에서 따로 접수해요.",
        "If the English name on your ID differs at all from the one on your test ticket, you cannot take the test, and mobile IDs are not accepted. This post covers the test held in Korea; all times are Korean time (KST). Tests taken in Mongolia are registered separately at topik.mn."
      ),
      source: { title: L3("TOPIK 누리집 「제110회 한국어능력시험(TOPIK) 접수 안내[대한민국]」(2026-12-01)", "TOPIK site: Round 110 TOPIK registration notice for Korea (2026-12-01)"), url: "https://www.topik.go.kr/TWINFO/TWINFO0011.do?bbsId=BBSMSTR00076&nttId=140265" },
      checkedAt: "2026-12-25",
      postedAt: "2026-12-01",
      dates: [
        { id: "topik-110-kr-reg", kind: "apply", start: "2026-12-08", end: "2026-12-14", label: L3("제110회 TOPIK 접수(한국)", "TOPIK round 110 registration (Korea)") },
        { id: "topik-110-kr-exam", kind: "exam", start: "2027-01-10", label: L3("제110회 TOPIK 시험(한국)", "TOPIK round 110 test (Korea)") },
        { id: "topik-110-kr-result", kind: "result", start: "2027-02-04", label: L3("제110회 TOPIK 성적 발표(한국)", "TOPIK round 110 results (Korea)") }
      ],
      forYou: null,
      action: { label: L3("TOPIK 누리집 열기", "Open the TOPIK site"), url: "https://www.topik.go.kr/" }
    },
    {
      id: "visa-funds-proof",
      channel: "visa",
      status: "official",
      title: L3("유학 비자 잔고 증명, 얼마를 얼마 동안", "Proof of funds for a student visa: how much, and for how long"),
      points: [
        L3("유학(D-2)과 어학연수(D-4) 비자를 신청할 때 은행 잔고 증명이 필요해요. 금액은 비자 종류와 대학이 수도권인지에 따라 달라요.", "Student (D-2) and language training (D-4) visas need proof of funds. The amount depends on the visa and on whether the school is in the Seoul area."),
        L3("몽골에서 신청할 때는 예치증명서와 함께, 유학(D-2)은 본인이나 부모의 몽골 은행 계좌 거래내역서를, 어학연수(D-4)는 본인이나 부모의 몽골 은행잔고증명서를 내요. 언제 발급받는지와 얼마 동안 유지하는지에도 조건이 있어요.", "In Mongolia you submit a deposit certificate plus, for a student (D-2) visa, the statement of your own or a parent’s Mongolian bank account, or, for language training (D-4), a Mongolian bank balance certificate. There are rules on when it is issued and how long the money is kept."),
        L3("법무부가 2026-10-07에 TOPIK 4급(또는 사회통합프로그램 4단계)이 있으면 이 증명을 면제하는 계획을 발표했어요. 계획표에는 2026년 하반기로 적혀 있지만 시행 공지는 아직 없어요. 지금은 증명이 필요해요.", "On 2026-10-07 the Ministry of Justice announced a plan to waive this proof for TOPIK level 4 (or KIIP level 4). The plan says the second half of 2026, but no start has been announced yet. For now the proof is required.")
      ],
      // KVAC에서 읽은 사실은 출처 줄(법무부)과 따로 적는다. 원문장부에 KVAC 두 쪽을 함께 걸어 두어 이 글의 확인일이 두 목록까지 덮는다(2026-11-28 검수 B3).
      note: L3("KVAC 몽골 유학(D-2) 서류 목록 7번 칸: 예치증명서와 본인 또는 부모의 몽골 은행 계좌 거래내역서. 같은 칸에 「우수 인증 대학은 해당되지 않음」이라고 적혀 있어요. 어학연수(D-4) 서류 목록에는 본인 또는 부모의 몽골 은행잔고증명서가 적혀 있어요. 두 목록도 이 글의 확인일에 함께 확인했어요. 내 학교가 해당되는지는 아래 KVAC 서류 목록에서 확인하세요.", "KVAC Mongolia student visa (D-2) list, item 7: a deposit certificate and the transaction statement of your own or a parent’s Mongolian bank account. The same item says it does not apply to top-certified universities. The language training (D-4) list asks for a Mongolian bank balance certificate in your own or a parent’s name. Both lists were checked on this post’s check date. Check whether your school counts in the KVAC list below."),
      source: { title: L3("법무부 2026-10-07 보도자료(별첨의 현행 기준)", "Ministry of Justice press release, 2026-10-07 (current rules in the annex)"), url: "https://www.moj.go.kr/bbs/moj/182/611170/artclView.do" },
      checkedAt: "2026-12-25",
      postedAt: "2026-11-21",
      dates: [],
      forYou: "finance",
      action: { label: L3("KVAC 유학 비자 서류 목록", "KVAC student visa document list"), url: KVAC_D23 }
    },
    {
      id: "visa-docs-mn",
      channel: "visa",
      status: "official",
      title: L3("몽골에서 유학 비자를 낼 때 챙길 서류", "Documents for a student visa applied for in Mongolia"),
      points: [
        L3("KVAC 서류 목록에는 학력 서류를 「아포스티유 확인을 받은 서류」로 내라고 적혀 있어요. 몽골 학교 졸업자는 원본으로 되는지 문구가 분명하지 않으니 KVAC에 먼저 물어보세요.", "The KVAC list asks for academic documents “with an Apostille”. The wording on whether graduates of Mongolian schools may submit originals is unclear, so ask KVAC first."),
        L3("결핵진단서가 필요해요. 대사관이 지정한 울란바토르 병원 아홉 곳에서 받을 수 있고, 병원 목록은 KVAC 누리집에 있어요.", "A tuberculosis certificate is required. You can get it at nine Ulaanbaatar hospitals designated by the embassy; the list is on the KVAC site."),
        L3("몽골어 서류에는 번역본과 번역자 신분증 사본, 「번역자 확인서」를 함께 내요. 심사는 20일 걸리고, KVAC에 본인이 직접 접수할 수 있어요.", "Mongolian-language documents need a translation, a copy of the translator’s ID and a translator’s confirmation form. Review takes 20 days, and you can apply at KVAC yourself.")
      ],
      source: { title: L3("KVAC 몽골 「유학(D-2-1~D-2-4)」 서류 목록", "KVAC Mongolia: Study visa (D-2-1 to D-2-4) documents"), url: KVAC_D23 },
      checkedAt: "2026-12-25",
      postedAt: "2026-11-21",
      dates: [],
      forYou: null,
      action: { label: L3("KVAC 유학 비자 서류 목록", "KVAC student visa document list"), url: KVAC_D23 }
    },
    // 2026-12-25 자료 회차: KVAC 「주요 공지사항」의 영어, 한국어, 몽골어 쪽과 온라인 예약 안내 쪽에서 직접 읽었다.
    {
      id: "visa-kvac-jan-2027",
      channel: "visa",
      status: "official",
      title: L3("2027년 1월 4일부터 비자센터(KVAC) 온라인 예약이 열리고, 비자 결과는 이메일로 알려 줘요", "From January 4, 2027, the visa center (KVAC) opens online booking and emails visa result notices"),
      points: [
        L3(
          "2027년 1월 4일부터 한국비자신청센터(KVAC) 방문 예약을 온라인으로 할 수 있어요. 2027년에 KVAC에 낸 신청은 비자 심사 결과가 나오면 온라인 예약 때 적은 이메일로 알려 줘요. 자주 확인하는 이메일을 정확하게 적으세요.",
          "From January 4, 2027 you can book an appointment to visit the Korea Visa Application Center (KVAC) online. For applications filed at KVAC in 2027, KVAC emails you when the visa result is out, using the address you gave when booking online. Enter an address you check often, and type it correctly."
        ),
        L3(
          "KVAC 안내로는 유학(D-2)과 어학연수(D-4-1) 비자의 심사 기간은 20일이에요. 비자 심사 결과는 비자포털(visa.go.kr)에서 직접 조회할 수도 있지만, 이제 회원가입을 해야 해요. 1월 4일부터는 KVAC에 직접 가서 낸 신청에 결과를 인쇄한 종이를 더 주지 않아요. 종이가 필요하면 KVAC의 출력 서비스를 이용하세요.",
          "KVAC lists a 20-day processing period for D-2 and D-4-1 visas. You can also check the result yourself on the Korea Visa Portal (visa.go.kr), but you now need an account. From January 4, KVAC no longer gives a printed result for applications filed in person; use its printing service if you need one."
        ),
        L3(
          "한국 비자를 신청하는 곳과 방법도 달라져요. 2027년 1월 1일부터 모두 KVAC에서 접수해요. 다른 사람에게 맡기려면 KVAC나 대사관에 등록한 업체인지 먼저 확인하세요. F 계열 비자와 사증발급인정서로 신청하는 비자는 업체에 맡길 수 없고, 1월 4일부터 반드시 KVAC에 내야 해요.",
          "From January 1, 2027, you apply for a Korean visa only at KVAC. Before hiring anyone, check that it is an agency registered with KVAC or the embassy. F-series visas and visas applied for with a visa issuance certificate cannot go through an agency: from January 4 you must file them at KVAC."
        )
      ],
      note: L3(
        "직접 낼 때 서비스 수수료는 창구에서 서류를 내면서 KVAC 공식 계좌로 이체해요. 미리 보내지 않아도 돼요. 영수증을 받지 못했으면 달라고 하고, KVAC를 나가기 전에 금액과 적힌 내용이 맞는지 확인하세요. 비자포털은 2026년 12월 22일에, 개인회원은 12월 말쯤부터 가입할 수 있을 예정이라고 알렸어요. 그전에 진행 상황이나 비자 발급확인서가 필요하면 비자센터(KVAC)에 물어보세요. 전화번호는 7766-8888, 이메일은 kvacmninfo@iom.int예요.",
        "When you file in person, you pay the service fee by transfer to KVAC’s official account as you hand in your documents at the counter. There is no need to pay in advance. Ask for a receipt if you do not get one, and check the amount and details before you leave KVAC. On December 22, 2026 the Korea Visa Portal said individuals should be able to sign up from around the end of December. If you need your application status or visa grant notice before then, contact the visa center (KVAC): phone 7766-8888, email kvacmninfo@iom.int."
      ),
      source: { title: L3("KVAC 몽골 「주요 공지사항」", "KVAC Mongolia: Important Notices"), url: "https://www.visaforkorea.mn/important-notices" },
      checkedAt: "2026-12-25",
      postedAt: "2026-12-25",
      dates: [],
      forYou: null,
      action: { label: L3("KVAC 공식 누리집", "KVAC official site"), url: "https://www.visaforkorea.mn/" }
    },
    // 2026-12-25 자료 회차: 하이코리아 공지사항 2026-12-24, 2026-12-21 글에서 직접 읽었다. 90일 기한은 출입국관리법 제31조다.
    {
      id: "visa-hikorea-visit-2026",
      channel: "visa",
      status: "official",
      title: L3("외국인등록을 아직 안 했다면, 지금은 하이코리아 예약 없이 출입국관서에 가면 돼요", "Not registered as a foreign resident yet? For now, go to the immigration office without a HiKorea booking"),
      points: [
        L3(
          "하이코리아는 2026년 12월 24일에, 외국인등록을 하지 않은 외국인의 방문예약을 잠시 멈춘다고 알렸어요. 한국에 막 도착해 외국인등록증을 신청해야 하는 유학생도 여기에 들어가요. 이렇게 예약이 막힌 사람은 예약 없이 내가 사는 곳을 맡는 출입국관서(흔히 출입국관리사무소라고 해요)에 가서 신청하면 돼요. 다시 여는 날은 하이코리아가 따로 알릴 예정이에요.",
          "On December 24, 2026, HiKorea said visit bookings (appointments, reservations) are paused for anyone who has not registered for a residence card, including new students. If this is you, go to the immigration office for your area without an appointment. HiKorea will say when bookings reopen."
        ),
        L3(
          "외국인등록증 신청 기간은 입국한 날부터 90일까지예요. 한국에 90일 넘게 머물 유학생은 꼭 이 기한 안에 해야 해요(출입국관리법 제31조). 가야 할 곳을 모르면 아래 단추를 눌러 내가 사는 곳을 맡는 출입국관서를 찾으세요.",
          "Apply for your residence card (alien registration card, ARC) within 90 days of arrival. If you will stay longer than 90 days, you must meet this deadline (Immigration Act, Article 31). If you do not know which office to go to, use the button below to find the one for your area."
        ),
        L3(
          "체류기간이 끝나는 날(체류만료일) 조회, 외국인등록증 유효확인, 전자민원 허가서 발급확인 같은 일부 조회는 2026년 12월 31일까지 점검으로 쓸 수 없어요. 급하게 확인할 일이 있으면 외국인종합안내센터(전화번호 1345)에 물어보세요. 몽골어 상담은 평일 오전 9시부터 오후 6시까지예요. 공휴일은 쉬고, 통화료가 들어요.",
          "Some look-ups are down until December 31, 2026, such as your stay expiry date, residence card validity and permits issued online. If it is urgent, call the Immigration Contact Center (phone 1345). Mongolian support runs 9:00 to 18:00 on weekdays, except public holidays. Call charges apply."
        )
      ],
      note: L3(
        "이미 해 둔 방문예약은 그대로 유효하니 예약한 날에 가면 돼요. 회원가입을 하지 않고 해 둔 방문예약을 확인하거나 취소하려면, 가입한 뒤 하이코리아 질의응답(Q&A) 게시판에 신청하세요. 외국인등록을 마친 사람은 하이코리아에 회원가입을 해야 방문예약을 할 수 있어요.",
        "A booking you already have is still valid, so go on the booked day. To check or cancel a booking you made without signing up, sign up first and then post a request on HiKorea’s Q&A board. If you have already registered, sign up as a HiKorea member before booking a visit."
      ),
      source: { title: L3("하이코리아 「단기체류자 방문예약 서비스 이용 제한 안내」(2026-12-24)", "HiKorea: Limits on visit bookings for short-term visitors (2026-12-24)"), url: "https://www.hikorea.go.kr/board/BoardNtcDetailR.pt?BBS_SEQ=1&BBS_GB_CD=BS10&NTCCTT_SEQ=2048&page=1" },
      checkedAt: "2026-12-25",
      postedAt: "2026-12-25",
      dates: [],
      forYou: null,
      action: { label: L3("관할 출입국관서 찾기", "Find your immigration office"), url: "https://www.hikorea.go.kr/gvrnsrch/GvrnSrchPageR.pt" }
    },
    // 2026-11-30 자료 회차: 대사관 공지 본문과 첨부 공고문(hwp)에서 직접 읽었다.
    {
      id: "visa-kvac-only-2027",
      channel: "visa",
      status: "official",
      title: L3("2027년 1월부터 몽골에서 한국 비자는 KVAC에서만 접수해요", "From January 2027, Korean visas in Mongolia are filed only at KVAC"),
      points: [
        L3("주몽골 한국대사관은 2027년 1월 1일부터 한국 비자 신청서를 KVAC 한 곳에서만 받는다고 공고했어요(2026-11-23). 원칙적으로 본인이 KVAC에 직접 가서 신청해요.", "The Korean Embassy in Mongolia announced on 2026-11-23 that from Jan 1, 2027, Korean visa applications will be accepted only at KVAC. In principle, you apply in person at KVAC."),
        L3("다른 사람에게 맡기려면 KVAC나 대사관에 등록한 업체를 통해야 해요. 유학원도 등록할 수 있어요. 업체에 맡기는 일은 본인이나 대사관이 지정한 사람만 할 수 있어요. F 계열 비자는 대리신청이 안 돼요. 사증발급인정서로 신청하는 비자도 대리신청이 안 되고 KVAC에 직접 가야 해요.", "Anyone applying for you must be an agency registered with KVAC or the embassy; study agencies can register. Only you or someone the embassy designates may hire the agency. F-series visas cannot be filed by an agency, nor can visas applied for with a visa issuance certificate: go to KVAC yourself."),
        L3("대사관은 2026년 12월 16일에 등록 업체 19곳의 명단을 발표했어요. 이 업체들은 2027년 1월 1일부터 대리신청을 맡고, 등록은 2027년 12월 31일까지예요. 맡기기 전에 명단에 있는 업체인지 꼭 확인하세요. 등록 업체는 표준 수수료를 지키고 공개해야 하며, KVAC 수수료는 따로 내요.", "On Dec 16, 2026 the embassy posted its list of 19 registered agencies. They may file for you from Jan 1, 2027, and registration runs to Dec 31, 2027. Check that an agency is on the list before hiring it. Registered agencies must keep to and publish standard fees; KVAC fees are separate.")
      ],
      note: L3("업체가 등록하려면 몽골 법인으로 3년 이상, 한국 비자 관련 실적 3년 이상, 한국어 능통 직원(TOPIK 4급 이상 등) 1명 이상 같은 요건을 갖춰야 해요. 허위 · 위조 서류를 내면 업무가 정지되거나 등록이 취소돼요. 등록 업체는 과장 광고를 할 수 없어요. 등록 업체 명단은 대사관 공지사항의 「사증 대리신청업체 등록 결과 공고」(2026-12-16) 첨부 파일에 있어요.", "To register, an agency needs, among other things, 3 or more years as a Mongolian company, 3 or more years of Korean visa work, and at least one staff member fluent in Korean (such as TOPIK level 4). Agencies that submit false or forged documents can be suspended or removed. Registered agencies may not use exaggerated advertising. The list of registered agencies is attached to the embassy notice “Results of visa application agency registration” (2026-12-16)."),
      source: { title: L3("주몽골 한국대사관 「사증 대리신청 업체 등록 공고」(2026-11-23)", "Korean Embassy in Mongolia: Registration of visa application agencies (2026-11-23)"), url: "https://overseas.mofa.go.kr/mn-ko/brd/m_373/view.do?seq=1339567" },
      checkedAt: "2026-12-25",
      postedAt: "2026-11-30",
      dates: [{ id: "visa-agent-list-20261216", kind: "result", start: "2026-12-16", label: L3("대사관 비자 대리신청 등록 업체 발표", "Embassy list of registered visa agencies") }],
      forYou: null,
      action: { label: L3("KVAC 공식 누리집", "KVAC official site"), url: "https://www.visaforkorea.mn/" }
    },
    {
      id: "gks-2027-u",
      channel: "scholarship",
      status: "official",
      title: L3("2027 GKS 학부 대사관 전형 접수가 끝났어요. 최종 결과는 1월 7일 발표 예정이에요", "2027 GKS undergraduate embassy applications have closed. Final results are expected on January 7"),
      points: [
        L3("2027 학부 장학생 대사관 전형은 몽골에서 4명을 뽑아요. 일반 전형 2명, 지방 대학에만 지원하는 R-GKS 전형 2명이에요. 접수는 2026년 9월 15~30일에 끝났어요.", "The 2027 undergraduate embassy track selects 4 students from Mongolia: 2 in the general track and 2 in R-GKS, which applies to regional universities only. Applications ran Sep 15–30, 2026 and have closed."),
        L3("지원 조건은 만 25세 미만(2002년 3월 1일 이후 출생), 고등학교 졸업 또는 졸업 예정, 본인과 부모 모두 외국 국적이에요. TOPIK 3급 이상이면 가산점이 있어요.", "You must be under 25 (born on or after Mar 1, 2002), have finished or be finishing high school, and you and both parents must hold non-Korean nationality. TOPIK level 3 or higher earns extra points."),
        L3("장학생은 한국어연수 1년과 학위 과정 동안 등록금(학기당 500만 원 한도), 왕복 항공료, 학업장려금(학위 기간 한 해 1,440만 원)을 받아요. 최종 합격 발표는 2027년 1월 7일 예정이에요.", "Scholars get one year of Korean training plus the degree, with tuition (up to ₩5,000,000 a semester), round-trip airfare and a stipend (₩14,400,000 a year during the degree). Final results are planned for Jan 7, 2027.")
      ],
      source: { title: L3("주몽골 한국대사관 「2027 정부초청 외국인(몽골국적) 학부 장학생 모집」", "Korean Embassy in Mongolia: 2027 GKS undergraduate call"), url: "https://overseas.mofa.go.kr/mn-ko/brd/m_373/view.do?seq=1339551" },
      checkedAt: "2026-12-25",
      postedAt: "2026-11-21",
      dates: [{ id: "gks-2027-u-final", kind: "result", start: "2027-01-07", label: L3("GKS 학부 최종 합격 발표(예정)", "GKS undergraduate final results (planned)") }],
      forYou: "gksGrade",
      criteria: { gradePct: 80, of: L3("고등학교 전 학년 성적", "all high school years"), other: L3("또는 석차 상위 20% 안, 또는 CGPA 2.64/4.0 이상", "or the top 20% of your class, or a CGPA of 2.64/4.0 or higher") },
      action: null
    },
    {
      id: "gks-2027-u-university-round2",
      channel: "scholarship",
      status: "official",
      title: L3("2027 GKS 학부 대학 전형 2차 결과가 나왔어요", "The 2027 GKS Undergraduate University Track Round 2 results are out"),
      points: [
        L3("한국 시간 2026년 12월 24일 게시된 Study in Korea 공지의 첫 번째 첨부 명단에서 본인 이름을 찾아 2차 합격 여부를 확인해 주세요. 합격자는 두 번째 첨부 안내문도 꼭 읽어야 해요.", "Please check whether you passed Round 2 by finding your name in the first attached list of the Study in Korea notice posted on December 24, 2026 Korea time. Successful applicants must also read the second attached guide."),
        L3("2차 합격자 가운데 지원한 뒤에 TOPIK 5급이나 6급을 땄거나, 유효한 5급이나 6급이 있는데 아직 알리지 않은 사람은 한국 시간 2026년 12월 29일까지 성적증명서 PDF를 이메일(gksselection@korea.kr)로 내세요. 유효한 5급이나 6급이면 한국어연수 1년을 면제받아요. 이미 낸 급수가 그대로면 다시 내지 않아도 돼요.", "If you passed Round 2 and earned TOPIK level 5 or 6 after applying, or hold a valid one you have not reported, email the PDF certificate to gksselection@korea.kr by December 29, 2026 (KST). It exempts you from the one-year Korean program. If your reported level is unchanged, do not resend it."),
        L3("2차 합격자 가운데 졸업예정증명서나 임시 졸업증명서로 지원한 사람은 한국 시간 2026년 12월 31일까지 정식 졸업증명서(또는 졸업장)와 최종 성적증명서를 국립국제교육원에 내야 해요. 서류는 아포스티유나 영사 확인을 받아야 하고, 한국어나 영어가 아니면 인증 번역문을 붙여요.", "If you passed Round 2 with an expected or provisional graduation certificate, send the official certificate or diploma and final transcript to NIIED by December 31, 2026 (KST), apostilled or consular-confirmed, with a certified translation if not in Korean or English.")
      ],
      note: L3("2차 합격은 최종 선발 전 단계예요. 최종 결과는 2027년 1월 7일에 Study in Korea 누리집에서 발표할 예정이에요.", "Passing Round 2 is a step before final selection. Final results are planned for January 7, 2027 on the Study in Korea website."),
      source: { title: L3("국립국제교육원 Study in Korea 2027 GKS 학부 대학 전형 2차 결과 공지", "NIIED Study in Korea 2027 GKS Undergraduate University Track Round 2 Results Notice"), url: "https://www.studyinkorea.go.kr/ko/notice/scholarshipsRead.do?nttId=4552&bbsId=BBSMSTR_000000000461&boardSort=3" },
      checkedAt: "2026-12-25",
      postedAt: "2026-12-24",
      dates: [{ id: "gks-2027-u-university-topik", kind: "deadline", start: "2026-12-29", label: L3("GKS 학부 대학 전형 TOPIK 5급, 6급 성적증명서 제출 마감", "GKS undergraduate university track: TOPIK level 5 or 6 certificate deadline") }, { id: "gks-2027-u-university-grad-cert", kind: "deadline", start: "2026-12-31", label: L3("GKS 학부 대학 전형 졸업 서류 제출 마감", "GKS undergraduate university track: graduation documents deadline") }],
      forYou: null,
      action: { label: L3("결과 공지 보기", "View Results Notice"), url: "https://www.studyinkorea.go.kr/ko/notice/scholarshipsRead.do?nttId=4552&bbsId=BBSMSTR_000000000461&boardSort=3" }
    },
    // 2026-12-02 자료 회차: Study in Korea 장학금 공지 본문과 첨부 안내문(PDF, 2026-12-02 자)에서 직접 읽었다.
    {
      id: "gks-2027-u-round2",
      channel: "scholarship",
      status: "official",
      title: L3("2027 GKS 학부 대사관 전형 2차 결과가 나왔어요", "Round 2 results are out for the 2027 GKS undergraduate embassy track"),
      points: [
        L3(
          "국립국제교육원이 2026년 12월 2일에 2027 GKS 학부 대사관 전형의 2차 선발 결과를 발표했어요. 2차 대상자는 Study in Korea 누리집에 로그인해 마이페이지에서 결과를 확인하세요.",
          "On Dec 2, 2026, NIIED announced the round 2 results for the 2027 GKS undergraduate embassy track. Round 2 candidates should log in to the Study in Korea site and check the result on My Page."
        ),
        L3("국립국제교육원 Study in Korea에 2027 GKS 학부 대사관 전형 3차 대학 심사 결과 안내 배너가 게시됐어요. 마이페이지에서 결과를 확인하고 합격자는 “Select University”를 눌러 주세요.", "A notice banner for the 2027 GKS Undergraduate Embassy Track Round 3 university review results has been posted on NIIED Study in Korea. Please check your result on My Page. If you passed, click “Select University”."),
        L3(
          "3차에 붙으면 12월 29일 18시(한국 시간)까지 마이페이지에서 갈 대학 한 곳을 골라야 해요. 한 곳에만 붙었어도 꼭 골라야 하고, 한 번 확정하면 바꿀 수 없어요. 고른 뒤 상태가 「Selection Completed」로 바뀌었는지 확인하세요. 최종 합격 발표는 2027년 1월 7일 예정이에요.",
          'If you pass round 3, choose one university on My Page by 18:00 KST on Dec 29, even if only one accepted you. The choice cannot be changed once confirmed; check that the status shows "Selection Completed". Final results are planned for Jan 7, 2027.'
        )
      ],
      note: L3(
        "졸업예정 증명서나 임시 졸업증명서로 지원했다면 정식 졸업증명서(또는 졸업장)와 최종 성적증명서를 12월 31일까지 국립국제교육원에 내야 해요. 서류는 아포스티유나 영사 확인을 받아야 하고, 한국어나 영어가 아니면 인증 번역문을 붙여요. 기한까지 내지 않으면 탈락하거나 장학금이 취소될 수 있어요. 지원한 뒤 TOPIK 5급이나 6급을 땄거나, 유효한 5 · 6급이 이미 있는데 알리지 않았다면 12월 24일까지 성적증명서를 이메일로 내야 했어요. 유효한 5 · 6급이면 한국어연수 1년을 면제받고 2027년 3월에 바로 학위 과정을 시작해요. 제109회 PBT와 제16회 IBT 성적까지 인정돼요. 졸업 서류를 보낼 우편 주소와 성적증명서를 보낼 이메일 주소는 공지에 첨부된 안내문에 있어요.",
        "If you applied with an expected or provisional graduation certificate, send your official graduation certificate (or diploma) and final transcript to NIIED by Dec 31, apostilled or consular-confirmed, with a certified translation if not in Korean or English. Missing the deadline may lead to disqualification or cancellation. Unreported valid TOPIK level 5 or 6 scores had to be emailed by Dec 24; they let you skip the one-year Korean program and start your degree in March 2027. Scores up to PBT round 109 and IBT round 16 count. The mailing and email addresses are in the attached notice."
      ),
      source: { title: L3("Study in Korea 장학금 공지 「[Embassy Track-2nd Round Result] 2027 GKS Undergraduate Degree Program」(2026-12-02)", "Study in Korea scholarship notice: [Embassy Track-2nd Round Result] 2027 GKS Undergraduate Degree Program (2026-12-02)"), url: "https://www.studyinkorea.go.kr/ko/notice/scholarshipsRead.do?nttId=4546&bbsId=BBSMSTR_000000000461&boardSort=3" },
      checkedAt: "2026-12-25",
      postedAt: "2026-12-02",
      dates: [
        { id: "gks-2027-u-round3-result", kind: "result", start: "2026-12-24", label: L3("GKS 학부 대사관 전형 3차 결과 확인", "GKS Undergraduate Embassy Track Round 3 Result Check") },
        { id: "gks-2027-u-topik-cert", kind: "deadline", start: "2026-12-24", label: L3("GKS 학부 대사관 전형 TOPIK 5급, 6급 성적증명서 제출 마감", "GKS undergraduate embassy track: TOPIK level 5 or 6 certificate deadline") },
        { id: "gks-2027-u-univ-choice", kind: "deadline", start: "2026-12-29", label: L3("GKS 학부 대사관 전형 최종 대학 고르기 마감", "GKS undergraduate embassy track: final university choice deadline") },
        { id: "gks-2027-u-grad-cert", kind: "deadline", start: "2026-12-31", label: L3("GKS 학부 대사관 전형 정식 졸업증명서 제출 마감", "GKS undergraduate embassy track: official graduation certificate deadline") }
      ],
      forYou: null,
      action: { label: L3("Study in Korea 열기", "Open Study in Korea"), url: "https://www.studyinkorea.go.kr/" }
    },
    {
      id: "gks-2027-g",
      channel: "scholarship",
      status: "official",
      title: L3("2027 GKS 대학원 장학생은 아직 공고 전이에요", "2027 GKS graduate scholarships have not been announced yet"),
      points: [
        L3("2027 대학원 장학생 요강은 아직 Study in Korea에 올라오지 않았어요. 2026년에는 2월 2일에 요강이 올라왔어요.", "The 2027 graduate guidelines are not on Study in Korea yet. In 2026 they were posted on Feb 2."),
        L3("2026년 몽골 대사관 전형은 2월 12~25일에 접수했고 일반과정 13명을 뽑았어요.", "In 2026 the Mongolia embassy track took applications Feb 12–25 and selected 13 students for the general program."),
        L3("2026년 기준 지원 조건은 40세 미만, 학사 또는 석사 졸업, 직전 과정 평균 80% 이상이에요. 2027년 요강이 나오면 다시 확인하세요.", "The 2026 requirements were: under 40, a bachelor’s or master’s degree, and an average of 80% or higher in your last program. Check again when the 2027 guidelines come out.")
      ],
      source: { title: L3("Study in Korea 「정부초청 장학금」 안내", "Study in Korea: Government scholarships"), url: "https://www.studyinkorea.go.kr/ko/plan/scholarship.do" },
      checkedAt: "2026-12-25",
      postedAt: "2026-11-21",
      dates: [],
      forYou: null,
      action: null
    },
    {
      id: "scam-studyinkorea-leak-2026",
      channel: "scam",
      status: "official",
      title: L3("Study in Korea 회원이면 내 정보가 유출됐는지 확인하세요", "If you have a Study in Korea account, check whether your data was leaked"),
      points: [
        L3("국립국제교육원은 2026년 12월 18일에 Study in Korea(한국유학종합시스템)가 외부 공격(해킹)을 받아 일부 회원의 개인정보가 유출된 것을 확인했어요. 모든 회원이 해당되지는 않아요. 유출이 확인된 회원에게는 12월 21일에 가입할 때 적은 이메일로 알렸어요.", "On December 18, 2026, NIIED confirmed that Study in Korea was hacked and the personal data of some members was leaked. Not every member is affected. On December 21, NIIED emailed the members whose data was leaked, at the address they signed up with."),
        L3("메일을 못 받았으면 해당되지 않을 가능성이 높지만, 스팸함에 들어갔을 수도 있어요. 아래 공식 조회 쪽에 Study in Korea에서 쓰는 이메일을 넣고 그 메일로 온 확인 번호를 적으면, 내 정보 가운데 무엇이 유출됐는지 볼 수 있어요. 조회 쪽 위의 Language에서 몽골어를 고르면 자동 번역으로 읽을 수 있어요.", "If you got no email, you are probably not affected, but it may be in your spam folder. On the official check page below, enter the email you use for Study in Korea and the code sent to it to see which of your details were leaked. For a machine translation, pick Mongolian under Language."),
        L3("Study in Korea와 같은 비밀번호를 쓰는 다른 누리집이 있으면 그 비밀번호를 바꾸세요. 출입국외국인사무소, 대학, 은행, 자기 나라 대사관, 국립국제교육원이라고 속이는 전화도 조심하세요. 의심스러운 전화나 문자를 받으면 그 기관 공식 누리집에 적힌 연락처로 맞는지 물어보세요.", "If you use your Study in Korea password on other websites, change it there. Beware of callers pretending to be an immigration office, a university, a bank, your embassy or NIIED. If you get a suspicious call or message, check it using the contact details on that organization’s official website.")
      ],
      note: L3("유출이 확인된 회원은 Study in Korea 비밀번호가 초기화돼요. 임시 비밀번호와 바꾸는 방법은 국립국제교육원이 따로 메일로 보내 줘요. 궁금한 것은 국립국제교육원 한국유학지원팀에 물어보세요. 이메일은 studyinkorea@korea.kr, 전화번호는 +82-2-3668-1490이나 1491이에요.", "If your data was leaked, NIIED will reset your Study in Korea password and send a temporary password with instructions in a separate email. For questions, contact the Study in Korea Team at NIIED: studyinkorea@korea.kr, +82-2-3668-1490 or 1491."),
      source: { title: L3("Study in Korea 「개인정보 유출 안내 및 사과문」(2026-12-22)", "Study in Korea: Notice and Apology Regarding a Personal Information Breach (2026-12-22)"), url: "https://www.studyinkorea.go.kr/ko/notice/newsRead.do?nttId=4550&bbsId=BBSMSTR_000000000431&boardSort=1" },
      checkedAt: "2026-12-25",
      postedAt: "2026-12-25",
      dates: [],
      forYou: null,
      action: { label: L3("Study in Korea 유출 조회", "Study in Korea data check"), url: "https://www.studyinkorea.go.kr/leaks/check.do" }
    },
    // 2026-12-25 자료 회차: 비자포털 공지사항 2026-12-15, 2026-12-23 글과 하이코리아 공지사항 2026-12-15, 2026-12-23 글에서 직접 읽었다. 비자포털 글은 목록에서 눌러야 열린다.
    {
      id: "scam-visa-portal-leak-2026",
      channel: "scam",
      status: "official",
      title: L3("비자포털과 하이코리아에서 개인정보가 유출됐어요. 출입국기관인 척하는 연락을 조심하세요", "Personal data was leaked from the Korea Visa Portal and HiKorea. Beware of calls and messages posing as immigration authorities"),
      points: [
        L3(
          "법무부는 2026년 12월 23일에, 누군가 비자포털(visa.go.kr)과 하이코리아에 무단으로 접근해 저장된 개인정보를 조회한 것을 확인했다고 알렸어요. 비자포털은 12월 14일, 하이코리아는 12월 14일과 19일이에요. 공지에는 몇 명이 해당하는지도, 내 정보가 유출됐는지 어떻게 알아보는지도 적혀 있지 않아요.",
          "On December 23, 2026, the Ministry of Justice said stored personal data had been viewed without permission on the Korea Visa Portal (visa.go.kr) on December 14, and on HiKorea on December 14 and 19. The notices do not say how many people are affected or how to check if you are one of them."
        ),
        L3(
          "비자포털에서는 이름, 생년월일, 여권번호, 여권 인적면(얼굴과 이름이 나온 면), 본국 신분증 번호, 주소, 전화번호, 이메일 같은 정보가 조회됐어요. 초청자와 비상연락인의 이름과 연락처도 들어 있어요. 하이코리아에서는 여권번호, 국적, 생년월일, 체류자격, 체류기간 만료일이 조회됐어요.",
          "Viewed on the Visa Portal: name, date of birth, passport number, passport ID page, national ID number, address, contact number, email and more, plus names and contact details of inviters and emergency contacts. On HiKorea: passport number, nationality, date of birth, stay status and expiry date."
        ),
        L3(
          "의심스러운 문자나 이메일에 든 링크와 첨부파일은 열지 마세요. 출입국기관이라며 개인정보, 금융정보, 비밀번호나 돈을 달라고 하면 응하지 마세요. 정말 그 기관인지는 공식 누리집에 적힌 연락처로 확인하세요.",
          "Do not open links or attachments in suspicious messages or emails. If someone claiming to be immigration asks for personal or financial details, a password or money, do not give it. Check whether it is really that office using the contact details on its official website."
        )
      ],
      note: L3(
        "내 정보가 해킹됐거나 유출됐다는 연락이 와도 링크부터 누르지 말고, 외국인종합안내센터(전화번호 1345, 해외에서는 +82-2-1345)에 맞는지 물어보세요. 몽골어 상담은 한국 시간으로 평일 오전 9시부터 오후 6시까지이고, 공휴일은 쉬어요. 개인정보 침해 신고와 상담은 한국에서 국번 없이 118이에요. 비자포털의 공지는 아래 단추를 누르면 나오는 목록에 있어요.",
        "If someone contacts you to say the Visa Portal or HiKorea was hacked, or that your data was leaked, do not tap any link first. Call the Immigration Contact Center at 1345 (from abroad, +82-2-1345) and ask whether it is genuine. Mongolian support is available on weekdays from 9:00 to 18:00 Korea time, except public holidays. In Korea, call 118 to report a personal data violation or get advice. The Visa Portal’s notices are in the list that opens with the button below."
      ),
      source: { title: L3("하이코리아 「개인정보 유출등 추가 안내」(2026-12-23)", "HiKorea: Further notice on the personal data leak (2026-12-23)"), url: "https://www.hikorea.go.kr/board/BoardNtcDetailR.pt?BBS_SEQ=1&BBS_GB_CD=BS10&NTCCTT_SEQ=2047&page=1" },
      checkedAt: "2026-12-25",
      postedAt: "2026-12-25",
      dates: [],
      forYou: null,
      action: { label: L3("비자포털 공지사항", "Korea Visa Portal notices"), url: "https://www.visa.go.kr/openPage.do?MENU_ID=10501" }
    },
    {
      id: "scam-visa-guarantee",
      channel: "scam",
      status: "official",
      title: L3("「비자를 받아 준다」는 말은 믿지 마세요", "Do not trust anyone who promises you a visa"),
      points: [
        L3("비자는 대사관이 심사해서 내줘요. KVAC는 어떤 개인이나 제3자도 비자 발급을 보장할 수 없다고 공지했어요(2026-01-23).", "Visas are reviewed and issued by the embassy. KVAC has announced that no individual or third party can guarantee a visa (2026-01-23)."),
        L3("KVAC 예약은 무료예요. 이메일과 전화로 받고, 2027년 1월 4일부터는 온라인 예약도 열려요. 비자 수수료와 서비스 수수료는 신청할 때 KVAC에서 내요.", "KVAC appointments are free. They are taken by email and phone, and online booking opens on January 4, 2027. Visa and service fees are paid at KVAC when you apply."),
        L3("대사관은 정해진 수수료보다 많은 돈을 요구하면 사기라고 경고했어요(2026-02-06 취업비자 안내). 의심스러우면 대사관이나 KVAC에 알리세요.", "The embassy has warned that asking for more than the set fee is a scam (2026-02-06, work visa notice). If something seems wrong, tell the embassy or KVAC.")
      ],
      source: { title: L3("KVAC 몽골 「Important Notices」", "KVAC Mongolia: Important Notices"), url: "https://www.visaforkorea.mn/important-notices" },
      checkedAt: "2026-12-25",
      postedAt: "2026-11-21",
      dates: [],
      forYou: null,
      action: { label: L3("KVAC 공식 누리집", "KVAC official site"), url: "https://www.visaforkorea.mn/" }
    },
    {
      id: "scam-check-university",
      channel: "scam",
      status: "official",
      title: L3("지원하기 전에 인증 대학인지 확인하세요", "Check that the university is certified before you apply"),
      points: [
        L3("교육부와 법무부가 교육국제화역량을 인증한 대학은 학위과정 181곳, 어학연수과정 123곳이에요. 인증 기간은 2026년 3월부터 2030년 2월까지지만, 해마다 점검해 기준에 못 미치면 인증이 취소되니 지원할 때 명단을 다시 확인하세요.", "The Ministry of Education and the Ministry of Justice have certified 181 universities for degree programs and 123 for language programs, from Mar 2026 to Feb 2030. Certification is checked every year and can be withdrawn, so check the list again when you apply."),
        L3("2026년 2학기부터 1년 동안 비자 발급이 제한되는 대학이 학위과정 16곳, 어학연수과정 4곳 있어요. 같은 대학도 과정마다 따로 정해지니 내가 갈 과정으로 확인하세요.", "For one year from the second semester of 2026, visas are restricted at 16 universities for degree programs and 4 for language programs. Degree and language tracks are judged separately, so check the track you plan to join."),
        L3("KVAC도 학생비자를 신청하기 전에 Study in Korea의 인증 대학 명단에서 학교를 확인하라고 안내해요.", "KVAC also tells students to check the school against the certified list on Study in Korea before applying for a student visa.")
      ],
      source: { title: L3("법무부 · 교육부 「2025년 교육국제화역량 인증 결과」 보도자료(2026-02-12)", "Ministries of Justice and Education: 2025 certification results (2026-02-12)"), url: "https://www.moj.go.kr/bbs/moj/182/603491/artclView.do" },
      checkedAt: "2026-12-25",
      postedAt: "2026-11-21",
      dates: [],
      forYou: null,
      action: { label: L3("Study in Korea 인증 대학 명단", "Study in Korea certified list"), url: "https://www.studyinkorea.go.kr/ko/plan/certifiedUniversity.do" }
    },
    {
      id: "scam-agency-registration",
      channel: "scam",
      status: "announced",
      title: L3("해외 유학원 등록제는 아직 계획이에요", "Registration of overseas study agencies is still only a plan"),
      points: [
        L3("법무부는 2026-10-07에 재외공관과 함께 요건을 갖춘 현지 유학원을 골라 공개하고 관리하는 「해외 유학원 등록제」 계획을 발표했어요.", "On 2026-10-07 the Ministry of Justice announced a plan to select, publish and manage qualified local study agencies together with embassies."),
        L3("추진 일정은 「2027년 하반기까지」로 적혀 있고 시행일은 정해지지 않았어요. 시범 운영할 공관도 공개되지 않았어요.", "The plan says “by the second half of 2027”; no start date has been set, and the pilot embassies have not been named."),
        L3("법무부는 도입 이유로 유학원의 과도한 수수료, 부정확한 정보, 허위 서류 작성을 들었어요. 시행 전인 지금은 대학 요강과 KVAC 안내를 직접 확인하세요.", "The ministry cited excessive agency fees, inaccurate information and false documents. Until it starts, check university guides and KVAC notices yourself.")
      ],
      source: { title: L3("법무부 2026-10-07 보도자료", "Ministry of Justice press release, 2026-10-07"), url: "https://www.moj.go.kr/bbs/moj/182/611170/artclView.do" },
      checkedAt: "2026-12-25",
      postedAt: "2026-11-21",
      dates: [],
      forYou: null,
      action: null
    },
    // 취업 채널 첫 글(2026-11-27, 자료갱신 설계): 하이코리아 체류민원 자격별 안내 매뉴얼(2026-11-16 판, 2026-12-25에 2026-12-04 판과 다시 대조) · Study in Korea 시간제 취업 안내에서 직접 읽었다.
    // 개별 채용 공고는 싣지 않는다(결정 11-10 BM v1.16 ⑤).
    {
      id: "jobs-parttime-d2-d4",
      channel: "jobs",
      status: "official",
      title: L3("아르바이트는 허가부터: 유학생 · 어학연수생이 한 주에 일할 수 있는 시간", "Part-time work starts with a permit: weekly hours for students and language trainees"),
      points: [
        L3(
          "유학(D-2) · 어학연수(D-4) 학생은 아르바이트를 시작하기 전에 시간제 취업 허가를 받아야 해요. 근로계약서와 대학 유학생 담당자의 확인서를 갖춰 온라인이나 방문으로 신청해요. 허가 없이 일하면 법에 따라 처벌받아요. 건설업에서 허가 없이 일하다 걸리면 처음이라도 한국을 떠나야 해요.",
          "D-2 and D-4 students need a part-time work permit before starting a job. Apply online or in person with a work contract and a form from your school’s international office. Working without a permit is punished. If caught in construction work without one, you must leave Korea, even the first time."
        ),
        L3(
          "학위과정 학생은 한국어 기준을 채우면 학기 중 주중에 전문학사 · 학사 25시간, 석 · 박사 30시간까지 일할 수 있어요. 이때 주말 · 방학에는 시간 제한이 없어요. 기준을 못 채우면 10시간(석 · 박사 15시간)이에요. 기준은 전문학사 · 학사 1~2학년 TOPIK 3급, 학사 3~4학년 · 석 · 박사 TOPIK 4급 등이에요.",
          "Degree students meeting the Korean requirement may work 25 hours a week on weekdays in term (graduate: 30), unlimited on weekends and vacations. Otherwise 10 hours (graduate: 15). Requirement: TOPIK 3 for associate and bachelor’s years 1–2, TOPIK 4 for years 3–4 and graduate, or equivalent."
        ),
        L3(
          "어학연수생은 자격을 받은 날(비자로 들어왔으면 입국일)부터 6개월이 지나야 신청할 수 있어요. TOPIK 2급 등 기준을 채우면 주 20시간, 못 채우면 10시간이에요. 일을 구하기 전에 학교 유학생 담당자와 하이코리아(1345)에 본인 조건을 확인하세요.",
          "Language trainees can apply 6 months after getting their status (or after entry, if they came on a visa). With TOPIK 2 or equivalent they can work 20 hours a week; otherwise 10. Before looking for work, check your case with your school’s international office and HiKorea (1345)."
        )
      ],
      note: L3(
        "하이코리아 체류 매뉴얼(2026-12-04 판)에는 더 자세한 기준이 있어요. 허가 없이 일하다 두 번째로 걸리면 강제퇴거돼요. 건설업 · 배달업 · 유흥업에서 걸리면 횟수와 상관없이 원칙적으로 강제퇴거나 출국명령을 받아요. 배달 라이더 · 택배 기사 · 대리기사 일은 허가되지 않고, 제조업은 한국어 4급 이상일 때만 돼요. 일하는 곳이 바뀌면 미리 새로 허가를 받아야 해요. 한국어 기준을 채운 인증대학 재학생과 성적 · 한국어 우수자는 주중 5시간을 더 받아요. 법무부가 2026-10-07에 발표한 허가 기준 변경 계획은 이 매뉴얼에 아직 들어 있지 않아요.",
        "The HiKorea stay manual (Dec 4, 2026) has more detail. A second catch for working without a permit means deportation. A catch in construction, delivery or adult entertainment means deportation or an order to leave in principle, even the first time. Delivery rider, courier and designated driver jobs are not allowed; factory work needs Korean level 4. If you change workplaces, get a new permit first. Certified-university students and top performers who meet the Korean requirement get 5 more weekday hours. The Ministry of Justice’s plan announced on 2026-10-07 is not in the manual yet."
      ),
      source: { title: L3("Study in Korea 「거주 자격 및 체류 기간」 시간제 취업 안내", "Study in Korea: Residence status and period of stay (part-time work)"), url: "https://www.studyinkorea.go.kr/ko/life/residenceAndStayInfo.do" },
      checkedAt: "2026-12-25",
      postedAt: "2026-11-27",
      dates: [],
      // 설명 칸은 하이코리아 매뉴얼에서 왔다. 단추로 그 공지에 가게 한다(2026-11-29 최종 검수 F4).
      forYou: null,
      action: { label: L3("하이코리아 체류 매뉴얼 공지(2026-12-04 판)", "HiKorea stay manual notice (Dec 4, 2026 edition)"), url: "https://www.hikorea.go.kr/board/BoardNtcDetailR.pt?BBS_SEQ=1&BBS_GB_CD=BS10&NTCCTT_SEQ=1062&page=1" }
    },
    {
      id: "jobs-jobseeker-d10",
      channel: "jobs",
      status: "official",
      title: L3("졸업 뒤 한국에서 일자리를 찾을 때: 구직(D-10) 자격", "Looking for work in Korea after graduation: job-seeker status (D-10)"),
      points: [
        L3(
          "한국 대학에서 유학(D-2)으로 전문학사 이상 학위를 받으면 구직(D-10-1) 자격으로 바꿔 일자리를 찾을 수 있어요. 졸업 뒤 처음 바꿀 때는 점수제 심사 없이 1년을 받을 수 있어요. 졸업 뒤 출국했어도 졸업일로부터 1년 안에 구직 비자를 받으면 같은 특례를 받아요.",
          "With an associate degree or higher earned on D-2 at a Korean university, you can switch to job-seeker status (D-10-1). Your first switch after graduation can give 1 year with no points test. If you left Korea, the same rule applies when you get a job-seeker visa within 1 year of graduating."
        ),
        L3(
          "1년 뒤 연장할 때는 점수제를 적용해요. 졸업 3년 안이고 유효한 TOPIK 4급 이상(또는 사회통합프로그램 4단계 중간평가 합격)이 있으면 점수제 없이 연장할 수 있어요. 이때 구직 자격으로 머무는 기간은 모두 합해 최대 3년이고, 한 번에 1년씩 받아요.",
          "Extensions after the first year use the points test. If you are within 3 years of graduating and hold a valid TOPIK level 4 or higher (or passed the KIIP level 4 midterm test), you can extend without it. You can then stay on job-seeker status for up to 3 years in total, 1 year at a time."
        ),
        L3(
          "구직 자격으로는 구직활동과 「정식 취업 전에 연수비를 받고 행하는 단기 인턴과정」을 할 수 있어요. 인턴은 교수(E-1)~특정활동(E-7)에 해당하는 분야여야 하고, 시작한 날부터 15일 안에 출입국 · 외국인관서에 신고해요. 같은 회사에서 하는 인턴은 모두 합해 1년까지예요.",
          "On job-seeker status you may look for work and do “a short internship, paid a training allowance, before formal employment”. Internships must be in E-1 to E-7 fields, and you report one to immigration within 15 days of starting. Internships at one company are capped at 1 year in total."
        )
      ],
      note: L3(
        "졸업 3년 안이고 TOPIK 4급 이상이나 사회통합프로그램 4단계 이상을 이수했으며 전문 취업 자격(E-1~E-7)으로 머문 적이 없다면 시간제 취업 허가를 받아 아르바이트를 할 수 있어요. 주중 25시간(사회통합프로그램 5단계 이상은 30시간)까지 일할 수 있고, 주말 · 공휴일에는 시간 제한이 없어요. 제조업은 사회통합프로그램 4단계 이상만 돼요. 허가 수수료는 12만 원이에요. 허가 전에 일하면 구직자와 고용주 모두 처벌될 수 있어요. 점수제로 연장하면 점수에 따라 상한이 1년 또는 3년이에요. Study in Korea 안내에는 옛 기준(한 번에 6개월씩 최대 2년, 한 회사 인턴 6개월)이 남아 있어요. 본인 상황은 하이코리아(1345)나 출입국 · 외국인청에 확인하세요.",
        "Within 3 years of graduating, with TOPIK 4 or KIIP level 4 and no past stay on E-1 to E-7 work status, you can get a part-time work permit. You may work up to 25 weekday hours (30 with KIIP level 5), with no limit on weekends and public holidays. Factory work needs KIIP level 4. The permit fee is ₩120,000. Working before the permit can get you and the employer punished. Under the points test, the cap is 1 or 3 years by score. Study in Korea still lists old limits (6 months at a time, 2 years max, 6-month internships per company). Check your case with HiKorea (1345) or your immigration office."
      ),
      source: { title: L3("하이코리아 「체류자격별 통합 안내 매뉴얼」(2026-12-04 체류민원 매뉴얼)", "HiKorea: Stay manual by status (Dec 4, 2026 edition)"), url: "https://www.hikorea.go.kr/board/BoardNtcDetailR.pt?BBS_SEQ=1&BBS_GB_CD=BS10&NTCCTT_SEQ=1062&page=1" },
      checkedAt: "2026-12-25",
      postedAt: "2026-11-27",
      dates: [],
      forYou: null,
      action: { label: L3("하이코리아 전자민원 안내", "HiKorea e-applications"), url: "https://www.hikorea.go.kr/cvlappl/CvlapplInfoPageR.pt" }
    },
    // 2026-11-30 법무부 보도자료와 그 첨부(hwpx)에서 직접 읽었다. 적발 수와 플랫폼 요청 사항은 첨부에만 있다.
    {
      id: "jobs-delivery-crackdown",
      channel: "jobs",
      status: "official",
      title: L3("외국인 불법 배달 단속과 계정 · 계좌 빌려주기 수사가 늘어요", "More checks on illegal delivery work by foreigners and on lending accounts"),
      points: [
        L3(
          "법무부는 2026년 11월 27일 배달 플랫폼 업체 여섯 곳과 간담회를 열고, 경찰청 등과 함께 외국인 불법 배달을 합동 단속하겠다고 밝혔어요(2026-11-30 보도자료). 2026년 1~10월에 취업 자격 없이 배달 일을 하다 적발된 외국인은 1,347명으로, 2025년 한 해 67명의 약 20배예요.",
          "On Nov 27, 2026 the Ministry of Justice met six delivery platforms and announced joint checks on illegal delivery work by foreigners with police and others (press release, Nov 30). In Jan–Oct 2026, 1,347 foreigners were caught delivering without work status, about 20 times the 67 in all of 2025."
        ),
        L3(
          "불법 배달에 쓰이는 배달 계정이나 배달 대금을 받는 계좌를 빌려주는 일과, 이를 조직적으로 알선하는 일은 경찰과 함께 수사해요. 배달 계정이나 통장을 빌려 달라는 부탁은 거절하세요.",
          "Lending a delivery account, or the bank account that receives delivery pay, for illegal delivery work, and organizing such lending, will be investigated together with the police. Say no if someone asks to borrow your delivery account or bank account."
        ),
        L3(
          "법무부는 2026년 12월 17일, 12월 21일부터 2027년 2월 26일까지 경찰청, 국토교통부 등과 함께 외국인 불법 배달을 집중 합동 단속한다고 밝혔어요. 배달 일을 하다 적발된 유학생은 적발 횟수와 관계없이 원칙적으로 강제퇴거 등 출국 조치를 받아요.",
          "On Dec 17, 2026 the Ministry of Justice announced joint checks on illegal delivery work by foreigners with the police and other agencies, from Dec 21, 2026 to Feb 26, 2027. Students caught doing delivery work will in principle be made to leave Korea, even if it is the first time."
        )
      ],
      note: L3("유학생과 어학연수생은 시간제 취업 허가를 받아도 배달 라이더 일은 할 수 없어요(하이코리아 체류 매뉴얼 2026-12-04 판). 집중 단속 기간과 처분은 법무부 2026-12-17 보도자료 「외국인 불법 배달라이더 관계기관 집중 단속·점검 실시」에 있어요. 할 수 있는 아르바이트와 허가 받는 법은 이 주제의 「아르바이트는 허가부터」 글에 있어요.", "Students and language trainees may not work as delivery riders even with a part-time work permit (HiKorea stay manual, Dec 4, 2026 edition). The crackdown dates and penalties are in the Ministry of Justice press release of Dec 17, 2026 on joint checks against illegal delivery riders. For the part-time work they may do and how to get a permit, see “Part-time work starts with a permit” in this topic."),
      source: { title: L3("법무부 2026-11-30 보도자료 「외국인 불법 배달라이더 근절을 위해 배달 플랫폼 업체와 간담회 개최」", "Ministry of Justice press release, 2026-11-30: meeting with delivery platforms to stop illegal delivery work by foreigners"), url: "https://www.moj.go.kr/bbs/moj/182/612783/artclView.do" },
      checkedAt: "2026-12-25",
      postedAt: "2026-11-30",
      dates: [],
      forYou: null,
      action: null
    }
  ].map((p) => freezePost(p)));

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/ask-help.mjs
  var L4 = (ko, en) => Object.freeze({ ko, en });
  var lines = (ko, en) => Object.freeze({ ko: Object.freeze(ko), en: Object.freeze(en) });
  var item = (id, title, l, source = null) => Object.freeze({ id, kind: "help", title, lines: l, source, checked: null });
  var HELP_CONTACT = "hello@synk.im";
  var ASK_HELP = Object.freeze([
    item("help-app-what", L4("이 앱이 하는 일", "What this app does"), lines([
      "「대학」에서는 대학이 공개한 모집 요강에서 옮긴 과정을 봐요. 한국어, 성적, 준비한 돈을 넣으면 맞는 과정과 모자란 것을 알려 줘요.",
      "대학 자세히에서 「이 과정으로 준비하기」를 누르면 서류는 「서류」에, 날짜는 「준비 일정」에 모여요.",
      "「소식」에서는 TOPIK, 비자와 서류, 장학금, 사기 주의, 대학 소식 글을 공식 출처와 확인한 날과 함께 봐요.",
      "「서류」의 대학 서류 줄에서 「서류 점검」을, 몽골어 졸업증명서와 성적증명서 줄에서 「몽골어 서류의 번역 초안 만들기」를 쓸 수 있어요.",
      "면접 연습은 여섯 질문에 글이나 말로 답하는 연습이에요. 실제 질문은 대학마다 다르고, 점수나 합격을 말하지 않아요.",
      "「내 정보」의 「도움 받기」에서 공식 기관에 물어볼 질문을 정리해요. PATH가 답을 대신 판단하지 않아요.",
      "PATH에 실린 대학은 SYNK와 협약한 대학이 아니에요. 대학이 공개한 모집 요강에서 옮겼어요."
    ], [
      "In Schools, you see programs taken from admissions guides the universities published. Enter your Korean level, grades and funds to see what fits and what is missing.",
      "On a program’s details, press “Prepare for this program” to gather documents in Documents and dates in the schedule.",
      "News shows posts on TOPIK, visas and documents, scholarships, scam alerts and university news, each with its official source and the date it was checked.",
      "In Documents, you can use “Check this document” on the university document rows, and “Make a translation draft of the Mongolian document” on the Mongolian graduation certificate and transcript rows.",
      "Interview practice asks six questions you answer by typing or speaking. Real questions differ by university, and it gives no score or admission result.",
      "Use Get help in Profile to draft a question for official sources. PATH does not judge answers.",
      "The universities in PATH are not SYNK partner universities. Their details are taken from published admissions guides."
    ])),
    item("help-delete-study-data", L4("계정의 유학 준비 자료 지우기", "Delete study data from account"), lines([
      "계정에 저장한 「내 조건」, 「다가오는 날」, 고른 과정, 서류 표시는 「내 정보」의 「유학 준비 자료」 칸에서 「계정의 유학 준비 자료 지우기」로 지워요.",
      "지우면 계정에 저장하기로 한 동의도 함께 거둬요. 그 뒤로 넣는 조건은 이 탭에만 남아요.",
      "계정에 저장하지 않아도 돼요. 「이 탭에만 두기」를 고르면 이 탭에만 두고, 탭을 닫으면 사라져요.",
      "내 조건만 지우려면 내 조건 화면의 「조건 모두 지우기」를 눌러요."
    ], [
      "Your conditions, upcoming dates, picked program and marks saved to your account are deleted in Profile, with “Delete study data from account” in the Study data section.",
      "Deleting it also withdraws your consent to save it to your account. Conditions you add afterwards stay in this tab only.",
      "You do not have to save to your account. Choose “Keep in this tab only” and it stays in this tab, disappearing when you close the tab.",
      "To clear only your conditions, press “Clear all conditions” on the conditions page."
    ]), "profile"),
    item("help-clear-tab", L4("이 탭의 PATH 데이터 지우기", "Clear PATH data in this tab"), lines([
      "로그인하지 않으면 작성 내용은 이 탭에만 저장돼요.",
      "공용 기기라면 사용 후 「내 정보」의 「저장 방식」 칸에서 「이 탭의 PATH 데이터 지우기」로 지워 주세요.",
      "「내 조건」과 「다가오는 날」은 로그인하지 않으면 계정에 저장되지 않고 이 탭에만 있어요. 탭을 닫거나 로그아웃하면 사라져요.",
      "다른 SYNK 앱과 함께 쓰기를 켜 두셨다면 한국어 급수, 준비한 돈, 목표, 지금 있는 곳, 입국일은 이 기기의 다른 SYNK 앱에서도 쓰여요. 「저장 방식」 칸의 「따로 쓰기」를 누르면 다른 앱에서 지워져요."
    ], [
      "Without signing in, drafts are saved only in this tab.",
      "On a shared device, clear them when you are done with “Clear PATH data in this tab” in the Storage section of Profile.",
      "Without signing in, your conditions and upcoming dates are not saved to an account; they stay in this tab only and disappear when you close the tab or sign out.",
      "If you turned on sharing across SYNK apps, your Korean level, funds, goal, location and arrival date are also used by other SYNK apps on this device. Press “Turn off” in the Storage section to remove them from the other apps."
    ]), "profile"),
    item("help-delete-account", L4("SYNK 계정 지우기", "Deleting your SYNK account"), lines([
      "PATH 앱 화면에서는 SYNK 계정을 삭제할 수 없어요.",
      "SYNK 계정을 삭제하면 계정에 저장한 유학 준비 자료도 함께 지워져요.",
      `계정 삭제를 도와 달라면 ${HELP_CONTACT}으로 문의해 주세요.`
    ], [
      "Accounts cannot be deleted from the PATH app screens.",
      "Deleting your SYNK account also deletes the study data saved to it.",
      `For help deleting your account, write to ${HELP_CONTACT}.`
    ]), "profile"),
    item("help-sign-in", L4("로그인이 안 될 때", "Trouble signing in"), lines([
      "SYNK ID는 중앙 계정으로 가입하고 로그인해요. 이메일이나 Google 계정을 쓸 수 있어요.",
      "비밀번호를 잊었거나 계정을 되찾을 때는 SYNK ID 중앙 로그인 화면에서 해요.",
      "「다시 로그인해야 합니다」가 보이면 다시 로그인해 주세요.",
      "로그인하지 않아도 PATH를 쓸 수 있어요. 그때 자료는 이 탭에만 저장되고 탭을 닫으면 사라질 수 있어요.",
      "로그인하면 이 탭의 자료를 계정으로 가져올지, 계정에 저장된 자료를 쓸지 고를 수 있어요.",
      `그래도 안 되면 ${HELP_CONTACT}으로 문의해 주세요.`
    ], [
      "SYNK ID uses a central account for sign-up and sign-in. You can use email or Google.",
      "Password resets and account recovery are handled on the SYNK ID central sign-in page.",
      "If you see “Please sign in again”, sign in again.",
      "You can use PATH without signing in. Your data is then saved in this tab only and may be lost when the tab closes.",
      "When you sign in, you can choose to import this tab’s data into your account or use the data saved in your account.",
      `If it still does not work, write to ${HELP_CONTACT}.`
    ]), "profile"),
    item("help-contact", L4("SYNK 문의처", "Contacting SYNK"), lines([
      `SYNK 문의처는 ${HELP_CONTACT}이에요.`,
      "대학 요강은 그 대학에, 비자는 비자신청센터(KVAC)에 직접 물어봐야 해요. SYNK가 대학이나 KVAC를 대신해 답할 수 없어요.",
      "「내 정보」의 「도움 받기」에서 공식 기관에 물어볼 질문을 정리할 수 있어요."
    ], [
      `You can reach SYNK at ${HELP_CONTACT}.`,
      "Ask the university about its admissions guide and the visa center (KVAC) about visas. SYNK cannot answer for the university or KVAC.",
      "Use Get help in Profile to draft a question for official sources."
    ]), "help"),
    item("help-no-promise", L4("입학과 비자를 약속하지 않아요", "No promise of admission or a visa"), lines([
      "PATH는 입학이나 비자, 장학금 선발을 약속하지 않아요. 마지막 판단은 대학과 출입국, 장학 기관이 해요.",
      "대학 비교와 서류 메뉴의 목록도 입학이나 비자를 약속하지 않아요.",
      "「준비했어요」 표시는 학생이 스스로 누르는 표시이고, 누군가 서류를 확인했다는 뜻이 아니에요."
    ], [
      "PATH does not promise admission, a visa or a scholarship. The university, the immigration office and the scholarship body make the final decision.",
      "The school comparison and the documents menu list do not promise admission or a visa either.",
      "A “Ready” mark is something you press yourself; it does not mean anyone has checked the document."
    ])),
    item("help-ai-not-official", L4("AI의 안내는 대학이나 KVAC의 확인이 아니에요", "AI guidance is not a check by the university or KVAC"), lines([
      "AI의 안내예요. 대학이나 KVAC의 확인이 아니에요.",
      "AI는 PATH에 실린 공개 자료만 근거로 답해요. 자료에 없으면 「자료에 없어요」라고 하고 물을 곳을 알려 줘요.",
      "서류 점검 결과도 대학이나 비자신청센터(KVAC)의 확인이 아니에요. 마지막 판단은 대학이 해요.",
      "번역 초안은 입학이나 비자를 약속하지 않아요. 마지막 판단은 대학과 출입국이 해요."
    ], [
      "This is guidance from AI. It is not a check by the university or KVAC.",
      "The AI answers only from the public information in PATH. If something is not there, it says so and tells you where to ask.",
      "Document check results are not a check by the university or the visa center (KVAC) either. The university makes the final decision.",
      "A translation draft does not promise admission or a visa. The university and immigration office make the final decision."
    ]))
  ]);

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/ask-sources.mjs
  var DATE_KINDS2 = Object.freeze(["open", "close", "due", "event"]);
  var ASK_KINDS = Object.freeze(["rule", "program", "doc", "channel", "help"]);
  var ASK_STALE_DAYS = 90;
  var L5 = (ko, en) => ({ ko, en });
  var comma = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  function wonKo(n) {
    if (n < 1e4) return `${comma(n)}원`;
    const man = Math.floor(n / 1e4), rest = n % 1e4;
    return `${comma(n)}원(${comma(man)}만 ${rest ? `${comma(rest)}원` : "원"})`;
  }
  var wonEn = (n) => `₩${comma(n)}`;
  var VISA_NAME = { "D-2": L5("유학(D-2)", "student (D-2)"), "D-4": L5("어학연수(D-4)", "language training (D-4)") };
  var REGION = { local: L5("지방(비수도권)", "outside the Seoul area"), metro: L5("수도권", "in the Seoul area") };
  var STAGE = {
    apply: L5("원서와 함께 대학에 내요.", "Submitted to the university with the application."),
    admitted: L5("합격 뒤 대학에 내요.", "Submitted to the university after admission."),
    visa: L5("비자를 신청할 때 비자신청센터(KVAC)에 내요.", "Submitted to the visa center (KVAC) when applying for the visa.")
  };
  var EXPIRES = /* @__PURE__ */ new WeakMap();
  function entry(o) {
    const it = {
      id: o.id,
      kind: o.kind,
      title: L5(o.title.ko, o.title.en),
      lines: { ko: o.ko.filter(Boolean), en: o.en.filter(Boolean) },
      source: o.source ?? null,
      checked: o.checked ?? null,
      program: o.program ?? null,
      // kind: open(접수 시작) · close(접수 마감) · due(서류 기한) · event(그 밖의 날). 넘김 요약의 기한은 close · due만 쓴다.
      dates: (o.dates || []).map((d) => ({ date: d.date, kind: DATE_KINDS2.includes(d.kind) ? d.kind : "event", label: L5(d.label.ko, d.label.en) })),
      screen: o.screen ?? null,
      ask: o.ask ? L5(o.ask.ko, o.ask.en) : null,
      unclear: o.unclear === true
    };
    const ex = o.expires;
    if (!ex) throw new TypeError("expires missing for " + it.id);
    EXPIRES.set(it, { utc: (ex.utc || []).filter(Boolean), kst: (ex.kst || []).filter(Boolean) });
    return it;
  }
  var split = (pairs) => ({ ko: pairs.filter(Boolean).map((p) => p.ko), en: pairs.filter(Boolean).map((p) => p.en) });
  function ruleItems(rules2) {
    return rules2.map((r) => {
      let ko, en, title;
      if (r.kind === "finance") {
        const v = VISA_NAME[r.visa], g = REGION[r.region];
        title = L5(`잔고 증명 금액 · ${v.ko} · ${g.ko} 대학`, `Proof of funds · ${v.en} visa · university ${g.en}`);
        ko = [
          `${v.ko} 비자를 ${g.ko} 대학으로 신청하면 은행 잔고 증명 금액은 ${wonKo(r.won)} 이상이에요.`,
          `이 금액은 ${r.basis}부터 시행됐어요.`,
          r.inCurrentGuide ? null : "지금 공식 안내에서 같은 금액을 직접 읽지 못해 다시 확인하고 있어요."
        ];
        en = [
          `For a ${v.en} visa at a university ${g.en}, the bank balance proof must be ${wonEn(r.won)} or more.`,
          `This amount has applied since ${r.basis}.`,
          r.inCurrentGuide ? null : "The same amount could not be read directly in the current official guide, so it is being checked again."
        ];
      } else if (r.kind === "finance-proof") {
        const v = VISA_NAME[r.visa];
        title = L5(`잔고 증명서 발급과 유지 · ${v.ko}`, `Balance certificate timing · ${v.en} visa`);
        ko = [`몽골에서 ${v.ko} 비자를 신청할 때는 본인이나 부모의 몽골 은행 잔고 증명서를 비자 신청일 기준 ${r.issuedWithinDays}일 안에 발급받아 내고, 그 금액을 ${r.heldDays}일 이상 유지해야 해요.`];
        en = [`When applying for a ${v.en} visa in Mongolia, submit a balance certificate from your own or a parent’s Mongolian bank account issued within ${r.issuedWithinDays} days of the visa application, and keep the amount for at least ${r.heldDays} days.`];
      } else if (r.kind === "finance-waiver") {
        title = L5(`TOPIK ${r.topik}급 잔고 증명 면제 계획`, `Plan to waive proof of funds for TOPIK level ${r.topik}`);
        ko = [`법무부가 ${r.basis}에 TOPIK ${r.topik}급이 있으면 잔고 증명을 면제하는 계획을 발표했어요.`, "시행일은 정해지지 않았어요. 지금은 잔고 증명이 필요해요."];
        en = [`On ${r.basis} the Ministry of Justice announced a plan to waive the proof of funds for TOPIK level ${r.topik}.`, "No start date has been set. For now the proof is required."];
      } else throw new TypeError("Unknown rule kind " + r.kind);
      return entry({ id: "rule-" + r.id, kind: "rule", title, ko, en, source: r.source.url, checked: r.checkedAt, expires: { kst: [r.checkedAt] }, screen: "post/visa-funds-proof" });
    });
  }
  var fullName = (p) => L5(`${p.name.ko}${p.level !== "language" ? " 학부" : ""}`, `${p.name.en}${p.level !== "language" ? " (undergraduate)" : ""}`);
  var percent = new Intl.NumberFormat("en", { style: "percent", maximumSignificantDigits: 16, useGrouping: false });
  function scholarshipLine(program, step) {
    const firstYear = scholarshipAmount(program, step);
    const period = scholarshipPeriod(program, step);
    const rate = step.tuitionRate === void 0 ? null : percent.format(step.tuitionRate);
    const who = step.topik === 0 ? L5("모든 신입생", "all freshmen") : L5(`TOPIK ${step.topik}급 이상`, `students with TOPIK level ${step.topik} or higher`);
    let basis;
    if (period === "perSemester") {
      const count2 = program.scholarshipTerms;
      const span = count2 === 1 ? L5("첫 학기", "the first semester") : L5(`첫 ${count2}개 학기`, `the first ${count2} semesters`);
      if (rate) basis = L5(
        `${span.ko}에 해당하는 학기별 등록금의 ${rate}를 적용했어요.`,
        `It uses ${rate} of each semester’s tuition for ${span.en}.`
      );
      else if (count2 === 1) basis = L5("첫 학기 금액만 반영했어요.", "Only the first semester is counted.");
      else basis = L5(`학기당 ${wonKo(step.won)}을 ${span.ko}에 적용했어요.`, `It uses ${wonEn(step.won)} per semester for ${span.en}.`);
    } else if (period === "perYear") {
      basis = rate ? L5(`연간 등록금의 ${rate}를 적용했어요.`, `It uses ${rate} of annual tuition.`) : L5("요강에 적힌 연간 금액이에요.", "This is the annual amount in the guide.");
    } else {
      basis = L5("한 번 지급하는 금액이에요.", "This is a one-time award.");
    }
    return L5(
      `${who.ko} 기준으로 계산한 첫해 장학금은 ${wonKo(firstYear)}이에요. ${basis.ko}`,
      `For ${who.en}, the calculated first-year scholarship is ${wonEn(firstYear)}. ${basis.en}`
    );
  }
  var AFTER_LABEL = {
    interview: L5("면접", "Interview"),
    result: L5("합격 발표", "Results"),
    pay: L5("등록금", "Tuition"),
    letter: L5("표준입학허가서", "Admission letter"),
    visa: L5("비자 신청", "Visa application"),
    start: L5("입학", "Entry")
  };
  function afterLines(p) {
    const a = p.afterApply;
    if (!a) return [];
    const span = ([from, to]) => from === to ? L5(from, from) : L5(`${from}부터 ${to}까지`, `${from} to ${to}`);
    const rounds = a.rounds.map((r, i) => {
      const parts = [
        r.interview && ["면접", "interview", span(r.interview)],
        ["합격 발표", "results", L5(r.result, r.result)],
        r.pay && ["등록금", "tuition", span(r.pay)],
        r.letter && ["표준입학허가서", "admission letter", L5(r.letter, r.letter)]
      ].filter(Boolean);
      const head = a.rounds.length > 1 ? L5(`${i + 1}차에 원서를 낸 뒤`, `After applying in round ${i + 1}`) : L5("원서를 낸 뒤", "After applying");
      return L5(`${head.ko}: ${parts.map(([ko, , d]) => `${ko} ${d.ko}`).join(", ")}.`, `${head.en}: ${parts.map(([, en, d]) => `${en} ${d.en}`).join(", ")}.`);
    });
    return [
      ...rounds,
      L5(`수업 시작: ${a.starts}.`, `Classes start: ${a.starts}.`),
      ...Object.entries(a.notes).map(([k, n]) => L5(`${AFTER_LABEL[k].ko}: ${n.ko}`, `${AFTER_LABEL[k].en}: ${n.en}`))
    ];
  }
  function programItems(p) {
    const n = fullName(p), docs = PROGRAM_DOCS[p.id] || null, ask = docs && docs.ask ? docs.ask : null;
    const base = { kind: "program", program: p.id, source: p.source.url, checked: p.checkedAt, expires: { kst: [p.checkedAt] }, screen: "univDetail/" + p.id, ask };
    const q = p.requires, v = VISA_NAME[p.visa], g = REGION[p.region];
    const lang = p.level === "language";
    const overview = entry({
      ...base,
      id: "prog-" + p.id,
      title: L5(`${n.ko} · 과정과 지원 조건`, `${n.en}: program and requirements`),
      ...split([
        L5(`학교: ${n.ko}, ${p.place.ko}.`, `School: ${n.en}, ${p.place.en}.`),
        L5(`과정: ${p.majors.ko}${p.term ? `, ${p.term.ko}` : ""}.`, `Program: ${p.majors.en}${p.term ? `, ${p.term.en}` : ""}.`),
        L5(`비자는 ${v.ko}이고, ${g.ko} 대학이에요.`, `The visa is ${v.en}; the university is ${g.en}.`),
        L5("학력 조건: 고등학교 졸업.", "Education: high school graduation."),
        q.topik ? L5(`필요한 한국어: TOPIK ${q.topik}급 이상.`, `Korean needed: TOPIK level ${q.topik} or higher.`) : L5("한국어 성적이 없어도 지원할 수 있어요.", "You can apply without a Korean test score."),
        q.gradePct ? L5(`고교 성적: 평균 ${q.gradePct}% 이상.`, `School grades: average of ${q.gradePct}% or higher.`) : null,
        p.requiresNote || null,
        p.partner ? null : L5("SYNK와 협약한 대학은 아니에요. 대학이 공개한 모집 요강에서 옮겼어요.", "Not a SYNK partner university. Taken from the university’s published admissions guide.")
      ])
    });
    const c = p.costs;
    const costs = entry({
      ...base,
      id: "prog-" + p.id + "-costs",
      title: L5(`${n.ko} · 비용`, `${n.en}: costs`),
      ...split([
        L5(`${lang ? "한 해 수업료" : "한 해 등록금"}: ${wonKo(c.tuition)}.`, `Tuition per year: ${wonEn(c.tuition)}.`),
        c.dorm === null ? L5("한 해 기숙사비: 요강으로는 알 수 없어 합계에 넣지 않았어요.", "Dormitory per year: not known from the guide, so not included in the total.") : L5(`한 해 기숙사비: ${wonKo(c.dorm)}${p.dormLabel ? `(${p.dormLabel.ko})` : ""}.`, `Dormitory per year: ${wonEn(c.dorm)}${p.dormLabel ? ` (${p.dormLabel.en})` : ""}.`),
        c.living === null ? L5("생활비: 대학이 안내하지 않아 적지 않았어요.", "Living costs: not given by the university, so not listed.") : L5(`한 해 생활비: ${wonKo(c.living)}.`, `Living costs per year: ${wonEn(c.living)}.`),
        p.costsNote || null
      ])
    });
    const steps = p.scholarship.map((step) => scholarshipLine(p, step));
    const scholarship = entry({
      ...base,
      id: "prog-" + p.id + "-scholarship",
      title: L5(`${n.ko} · 장학금`, `${n.en}: scholarships`),
      ...split([...steps, steps.length ? null : L5("이 과정은 한국어 급수 장학금이 없어요.", "This program has no Korean-level scholarship."), p.scholarshipNote || null])
    });
    const rounds = Array.isArray(p.applyRounds) ? p.applyRounds : [[p.applyOpens ?? null, p.applyCloses ?? null]];
    const many = rounds.length > 1;
    const roundLines = [], dates = [];
    rounds.forEach(([opens, closes], i) => {
      const k = many ? L5(`${i + 1}차 원서 접수`, `Round ${i + 1} applications`) : L5("원서 접수", "Applications");
      if (opens && closes) roundLines.push(L5(`${k.ko}: ${opens}부터 ${closes}까지.`, `${k.en}: ${opens} to ${closes}.`));
      else if (opens) roundLines.push(L5(`${k.ko} 시작: ${opens}.`, `${k.en} open: ${opens}.`));
      else if (closes) roundLines.push(L5(`${k.ko} 마감: ${closes}.`, `${k.en} close: ${closes}.`));
      if (opens) dates.push({ date: opens, kind: "open", label: L5(`${k.ko} 시작`, `${k.en} open`) });
      if (closes) dates.push({ date: closes, kind: "close", label: L5(`${k.ko} 마감`, `${k.en} close`) });
    });
    const apply = entry({
      ...base,
      id: "prog-" + p.id + "-apply",
      title: L5(`${n.ko} · 원서 접수와 그 뒤 일정`, `${n.en}: application dates and what follows`),
      ...split([...roundLines.length ? roundLines : [L5("원서 접수 날짜는 아직 확인하지 못했어요.", "Application dates have not been confirmed yet.")], p.applyNote || null, ...afterLines(p)]),
      dates
    });
    const accLine = accreditationLine(p);
    const accreditation = accLine && entry({
      ...base,
      id: "prog-" + p.id + "-accreditation",
      title: L5(`${n.ko} · 교육국제화역량 인증`, `${n.en}: accreditation`),
      source: p.accreditation.source.url,
      checked: p.accreditation.checkedAt,
      expires: { kst: [p.accreditation.checkedAt] },
      ...split([accLine])
    });
    return [overview, ...accreditation ? [accreditation] : [], costs, scholarship, apply];
  }
  function docLines(d) {
    return split([
      L5(`서류: ${d.name.ko}.`, `Document: ${d.name.en}.`),
      STAGE[d.stage],
      d.only ? L5(`해당자: ${d.only.cond.ko}.`, `Who: ${d.only.cond.en}.`) : null,
      d.from ? L5(`구하는 곳: ${d.from.ko}`, `Where to get it: ${d.from.en}`) : null,
      d.when ? L5(`날짜 조건: ${d.when.ko}`, `Date rule: ${d.when.en}`) : null,
      d.note || null,
      // 화면(path-ui · prep-ui)과 같은 머리.
      !d.unclear ? null : d.stage === "visa" ? L5(`KVAC에 물어볼 것: ${d.unclear.ko}`, `Ask KVAC: ${d.unclear.en}`) : L5(`대학에 물어볼 것: ${d.unclear.ko}`, `Ask the university: ${d.unclear.en}`)
    ]);
  }
  function programDocItems(p) {
    const pd = PROGRAM_DOCS[p.id];
    if (!pd) return [];
    const n = fullName(p), ask = pd.ask || null;
    const base = { kind: "doc", program: p.id, source: pd.source.url, checked: pd.checkedAt, expires: { kst: [pd.checkedAt] }, screen: "path/" + p.id, ask };
    const set = entry({
      ...base,
      id: pd.id,
      title: L5(`${n.ko} · 서류 내는 법`, `${n.en}: how to submit documents`),
      unclear: (pd.unclear || []).length > 0,
      ...split([
        L5(`${pd.term.ko}.`, `${pd.term.en}.`),
        pd.status || null,
        pd.how,
        pd.mail ? L5(`서류 보낼 곳: ${pd.mail.ko}.`, `Send documents to: ${pd.mail.en}.`) : null,
        ...pd.rules || [],
        ...(pd.unclear || []).map((u) => L5(`대학에 물어볼 것: ${u.ko}`, `Ask the university: ${u.en}`)),
        ...pd.deadlines.map((x) => L5(`${x.label.ko}: ${x.start}.`, `${x.label.en}: ${x.start}.`)),
        ask ? L5(`요강 문의처: ${ask.ko}.`, `Contact in the guide: ${ask.en}.`) : null
      ]),
      dates: pd.deadlines.map((x) => ({ date: x.start, kind: "due", label: x.label }))
    });
    const rows = pd.docs.map((d) => entry({
      ...base,
      id: "doc-" + d.id,
      title: L5(`${n.ko} · ${d.name.ko}`, `${n.en}: ${d.name.en}`),
      unclear: !!d.unclear,
      ...docLines(d)
    }));
    return [set, ...rows];
  }
  var ALL_FOR_VISA = L5("PATH에서 이 비자로 가는 대학은 모두", "Every university in PATH for this visa is");
  function batchim(ko) {
    const last = ko.charCodeAt(ko.length - 1);
    return last >= 44032 && last <= 55203 && (last - 44032) % 28 !== 0;
  }
  function subjectOf(p) {
    return L5(`${p.name.ko}${batchim(p.name.ko) ? "은" : "는"}`, `${p.name.en} is`);
  }
  var accKey = (p) => JSON.stringify([p.accreditation?.status ?? null, p.accreditation?.round ?? null]);
  var resolved = (vd, d, programs2) => {
    if (!d.top || !vd.accreditation) return { checked: vd.checkedAt, expires: { kst: [vd.checkedAt] } };
    const acc = programs2.map((p) => p.accreditation?.checkedAt).filter(Boolean);
    return { checked: [vd.checkedAt, ...acc].sort()[0], expires: { kst: [vd.checkedAt, ...acc] } };
  };
  function visaSets(key, programs2) {
    const own = programs2.filter((p) => visaFor(p) === key);
    if (!own.length) return { common: VISA_DOCS[key], own, perProgram: [] };
    if (new Set(own.map(accKey)).size === 1) return { common: visaDocsFor(own[0], own.length === 1 ? subjectOf(own[0]) : ALL_FOR_VISA), own, perProgram: [] };
    const common = visaDocsFor({ level: own[0].level, accreditation: null });
    const perProgram = own.map((p) => ({ p, vd: visaDocsFor(p, subjectOf(p)) })).filter((x) => x.vd !== common);
    return { common, own, perProgram };
  }
  function visaDocItems(programs2) {
    return [...new Set(programs2.map(visaFor))].sort().flatMap((key) => {
      const { common: vd, own, perProgram } = visaSets(key, programs2);
      const base = {
        kind: "doc",
        program: null,
        source: vd.source.url,
        checked: vd.checkedAt,
        expires: { kst: [vd.checkedAt] },
        screen: "path",
        ask: L5(`KVAC 몽골(한국 비자 신청 센터) — ${vd.source.url}`, `KVAC Mongolia (Korea Visa Application Center) — ${vd.source.url}`)
      };
      const set = entry({
        ...base,
        id: vd.id,
        title: L5(`${vd.name.ko} 비자 서류 · KVAC 몽골`, `${vd.name.en} visa documents · KVAC Mongolia`),
        ...split([L5(`${vd.name.ko} 비자 서류는 KVAC 몽골 서류 목록에서 읽었어요.`, `The ${vd.name.en} visa documents are from the KVAC Mongolia list.`), ...vd.rules || []])
      });
      const rows = vd.docs.map((d) => entry({
        ...base,
        id: "doc-" + d.id,
        ...resolved(vd, d, own),
        title: L5(`${vd.name.ko} 비자 · ${d.name.ko}`, `${vd.name.en} visa: ${d.name.en}`),
        unclear: !!d.unclear,
        ...docLines(d)
      }));
      const mine = perProgram.flatMap(({ p, vd: pv }) => pv.docs.filter((d) => d.top).map((d) => entry({
        ...base,
        id: "doc-" + d.id + "-" + p.id,
        program: p.id,
        screen: "path/" + p.id,
        ...resolved(pv, d, [p]),
        title: L5(`${fullName(p).ko} · ${pv.name.ko} 비자 · ${d.name.ko}`, `${fullName(p).en}: ${pv.name.en} visa: ${d.name.en}`),
        unclear: !!d.unclear,
        ...docLines(d)
      })));
      return [set, ...rows, ...mine];
    });
  }
  function postItems(posts) {
    return posts.map((p) => {
      const c = p.criteria;
      return entry({
        id: "post-" + p.id,
        kind: "channel",
        title: p.title,
        source: p.source.url,
        checked: p.checkedAt,
        expires: { kst: [p.checkedAt] },
        screen: "post/" + p.id,
        ...split([
          p.title,
          ...p.points,
          p.note || null,
          // 장학금 성적 기준은 채널 화면의 「내게 해당되나요?」와 같은 말로 적는다.
          c ? L5(`기준: ${c.of ? `${c.of.ko} ` : ""}평균 ${c.gradePct}% 이상${c.other ? ` (${c.other.ko})` : ""}.`, `Requirement: ${c.of ? `${c.of.en}, ` : ""}average of ${c.gradePct}% or higher${c.other ? ` (${c.other.en})` : ""}.`) : null,
          ...p.dates.map((d) => L5(`${d.label.ko}: ${d.start}${d.kind === "apply" && d.end ? `부터 ${d.end}까지` : ""}.`, `${d.label.en}: ${d.start}${d.kind === "apply" && d.end ? ` to ${d.end}` : ""}.`))
        ]),
        dates: p.dates.flatMap((d) => d.kind === "apply" && d.end ? [{ date: d.start, kind: "open", label: d.label }, { date: d.end, kind: "close", label: d.label }] : [{ date: d.start, kind: "event", label: d.label }])
      });
    });
  }
  function helpItems(help) {
    return help.map((h) => entry({ id: h.id, kind: "help", title: h.title, ko: [...h.lines.ko], en: [...h.lines.en], checked: h.checked, expires: { kst: [h.checked] }, screen: h.source }));
  }
  function allAskSources() {
    const programs2 = programsFor(PROGRAMS, true);
    return [
      ...ruleItems(RULES),
      ...programs2.flatMap(programItems),
      ...programs2.flatMap(programDocItems),
      ...visaDocItems(programs2),
      ...postItems(POSTS),
      ...helpItems(ASK_HELP),
      programListItem(programs2)
    ];
  }
  function programListItem(programs2) {
    const names = programs2.map(fullName), all = names.map((n) => n.ko).join(", ");
    return entry({
      id: "help-programs",
      kind: "help",
      title: L5("PATH가 다루는 과정", "Programs PATH covers"),
      // 과정 자료와 함께 낡는다: 가장 이른 확인한 날을 달고, 준비 탭 · 대학 소식 글(isStalePost)과 같은 한국 날짜 셈을 따른다.
      checked: programs2.map((p) => p.checkedAt).filter(Boolean).sort()[0] ?? null,
      expires: { kst: programs2.map((p) => p.checkedAt) },
      screen: "univDetail/" + programs2[0].id,
      ko: [`PATH 앱이 지금 자료를 갖춘 과정은 ${all}${batchim(all) ? "이에요" : "예요"}.`, "이 밖의 대학 · 과정은 아직 PATH 자료에 없어요. 그 대학의 공식 모집 요강을 보거나 대학에 물어보세요."],
      en: [`The programs PATH has data for right now are: ${names.map((n) => n.en).join(", ")}.`, "Other universities and programs are not in PATH yet. Check that university’s official admissions guide or ask the university."]
    });
  }
  function fnv1a(text) {
    const bytes = new TextEncoder().encode(text);
    let h = 2166136261;
    for (const b of bytes) {
      h ^= b;
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h.toString(16).padStart(8, "0");
  }
  var deepFreeze = (o) => {
    if (o && typeof o === "object" && !Object.isFrozen(o)) {
      Object.freeze(o);
      for (const v of Object.values(o)) deepFreeze(v);
    }
    return o;
  };
  var toTime = (now2) => now2 instanceof Date ? now2.getTime() : new Date(now2).getTime();
  function expired(it, t, days) {
    const ex = EXPIRES.get(it);
    if (!ex) throw new TypeError("Unknown ask source item (missing expiry metadata): " + (it && it.id));
    return ex.kst.some((d) => accreditationStale({ checkedAt: d }, t, days));
  }
  function buildAskSources(now2 = /* @__PURE__ */ new Date(), { days = ASK_STALE_DAYS } = {}) {
    const t = toTime(now2);
    const items = [], stale = [];
    for (const it of allAskSources()) expired(it, t, days) ? stale.push(it.id) : items.push(it);
    return deepFreeze({ items, stale, version: fnv1a(JSON.stringify(items)) });
  }
  var DEADLINE_KINDS = Object.freeze(["close", "due"]);

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/translate-shape.mjs
  var TRANSLATE_KINDS = Object.freeze(["grad", "transcript"]);
  var TRANSLATE_LANGS = Object.freeze(["ko", "en", "mn"]);
  var TRANSLATE_AGES = Object.freeze(["adult", "teen"]);
  var FLAGS = Object.freeze(["name", "school", "grade", "term", "none"]);
  var VERDICTS = Object.freeze(["same", "differs", "unsure"]);
  var REASONS = Object.freeze(["meaning", "missing", "added", "term", "none"]);
  var STATUSES = Object.freeze(["done", "refused", "limit", "busy", "unavailable", "done_before"]);
  var MAX_REQUEST_BYTES = 64 * 1024;
  var HIDDEN_SRC = "[\\u0000-\\u001F\\u007F-\\u009F\\u00AD\\u034F\\u061C\\u115F\\u1160\\u17B4\\u17B5\\u180B-\\u180F\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2069\\u3164\\uFE00-\\uFE0F\\uFEFF\\uFFA0\\u{E0000}-\\u{E0FFF}]";
  var halfWidth = (s) => String(s).replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 65248));
  var RD_LETTER = "[А-ЯЁӨҮа-яёөүABCEHKMOPTXYaceopxy]";
  var RD_UPPER = "[А-ЯЁӨҮABCEHKMOPTXY]";
  var RD_BEFORE = "(?:(?<![\\p{Script=Cyrillic}\\p{Script=Latin}\\d])|(?<=(?<![\\p{Script=Cyrillic}\\p{Script=Latin}])(?:РД|PД|RD)))";
  var RD_SEP = "[^\\p{L}\\p{N}⟦⟧]{0,3}";
  var RD_SEP_GLUED = "[^\\p{L}\\p{N}⟦⟧\\s]{0,3}";
  var RD_CANDIDATE = `${RD_BEFORE}(${RD_LETTER}[ .]?${RD_LETTER})(${RD_SEP})(\\d(?:[ \\u00A0\\p{Pd}]{0,3}\\d){7})(?!\\d)`;
  var RD_AFTER_LOWER = `(?<=\\p{Ll})(${RD_UPPER}{2})(\\d{8})(?!\\d)`;
  var RD_KEY = "(?:регистр\\p{L}*|registr\\p{L}*|등록번호(?:는|은|가|이|란)?|(?<![\\p{L}])(?:рд|pд|rd)(?![\\p{L}]))";
  var RD_TAIL_WORD = "(?:дугаар(?:ын|ыг|аа)?|numbers?|nos?)(?![\\p{L}])";
  var RD_HEAD_OPEN = `[ \\u00A0(\\[«"“‘']`;
  var RD_KEY_DIGITS = `(${RD_KEY}(?:${RD_HEAD_OPEN}+${RD_TAIL_WORD})?[^\\p{L}\\p{N}⟦⟧]{0,5})(\\d{8})(?!\\d)`;
  var RD_UPPER_RE = new RegExp(`^${RD_UPPER}{2}$`, "u");
  var candidateRe = () => new RegExp(RD_CANDIDATE, "gu");
  var afterLowerRe = () => new RegExp(RD_AFTER_LOWER, "gu");
  var keyDigitsRe = () => new RegExp(RD_KEY_DIGITS, "giu");
  var birthLike = (d) => {
    const m = Number(d.slice(2, 4)), day = Number(d.slice(4, 6));
    return (m >= 1 && m <= 12 || m >= 21 && m <= 32) && day >= 1 && day <= 31;
  };
  var dateLike = (d) => {
    if (!/^(?:19|20)\d{6}$/.test(d)) return false;
    const y = Number(d.slice(0, 4)), m = Number(d.slice(4, 6)), day = Number(d.slice(6, 8));
    return m >= 1 && m <= 12 && day >= 1 && day <= new Date(Date.UTC(y, m, 0)).getUTCDate();
  };
  var onlyDigits = (s) => s.replace(/\D/g, "");
  var onlyLetters = (s) => s.replace(/[ .]/g, "");
  var RD_OWN_NUMBER = "(?:(?<=(?:^|[^\\p{L}])(?:миний|таны|чиний|түүний|бидний|манай)[\\p{Zs}]+)|(?<![\\p{L}][\\p{Zs}]*))дугаар(?:ын|ыг|аа)?";
  var RD_NAMED_END = new RegExp(`(?:${RD_KEY}|${RD_OWN_NUMBER})(?:${RD_HEAD_OPEN}+${RD_TAIL_WORD})?[^\\p{L}]*$`, "iu");
  var NAMED_CONT = new RegExp(`^(?:${RD_HEAD_OPEN}*${RD_TAIL_WORD})?[^\\p{L}]*$`, "iu");
  var namedBefore = (head, above) => RD_NAMED_END.test(head) || NAMED_CONT.test(head) && RD_NAMED_END.test(`${above} ${head}`);
  var SPLIT_TAIL_NAMED = new RegExp(`${RD_BEFORE}(${RD_LETTER}{2})${RD_SEP}((?:\\d(?:[ \\u00A0\\p{Pd}]?\\d){0,6})?)([ \\u00A0]*)$`, "u");
  var SPLIT_TAIL_KEYLINE = new RegExp(`${RD_KEY}[^,;|]*?${RD_BEFORE}(${RD_LETTER}{2})()([ \\u00A0:\\p{Pd})\\]]{0,3})$`, "iu");
  var QUESTION_END = /^(?:уу|үү|юу|юү|вэ|бэ)$/iu;
  var SPLIT_TAIL_BARE = new RegExp(`${RD_BEFORE}(${RD_UPPER}{2})(\\d{0,7})([ \\u00A0]*)$`, "u");
  var SPLIT_TAIL_ALONE_DIGITS = new RegExp(`^[^\\p{L}\\p{N}⟦⟧]{0,3}(${RD_LETTER}{2})${RD_SEP_GLUED}(\\d{1,7})([ \\u00A0]*)$`, "u");
  var SPLIT_TAIL_ALONE_UPPER = new RegExp(`^[^\\p{L}\\p{N}⟦⟧]{0,3}(${RD_UPPER}{2})()([^\\p{L}\\p{N}⟦⟧]{0,3})$`, "u");
  var SPLIT_TAIL_ALONE = new RegExp(`^[ \\u00A0]*(${RD_LETTER}{2})()([ \\u00A0\\p{Pd}]{0,3})$`, "u");
  var YEAR_LETTERS = /^он$/iu;
  var YEAR_PHRASE = /^[ \u00A0]+он(?:ы[гхн]?|д|оос|оор|той|тай)?(?![\p{L}])(?![ \u00A0]*[:：])/iu;
  var HEAD_BARE = /^([ \u00A0]*)(\d{1,8})(?!\d)/;
  var HEAD_NAMED = /^([^\p{L}\p{N}⟦⟧]{0,3})(\d(?:[ \u00A0\p{Pd}]?\d){0,7})(?!\d)/u;
  var hiddenAll = () => new RegExp(HIDDEN_SRC, "gu");
  var fitDigits = (raw, n) => {
    for (let k = 0, c = 0; k < raw.length; k++) if (/\d/.test(raw[k]) && ++c === n) return /\d/.test(raw[k + 1] ?? "") ? null : raw.slice(0, k + 1);
    return raw;
  };
  function maskView(line) {
    const kept = halfWidth(String(line).replace(hiddenAll(), (c) => /[\t\v\f]/.test(c) ? c : ""));
    return { kept, q: kept.replace(/[\t\v\f\p{Zs}]/gu, " "), changed: false };
  }
  function swapAt(v, s, e, rep) {
    v.q = v.q.slice(0, s) + rep + v.q.slice(e);
    v.kept = v.kept.slice(0, s) + rep + v.kept.slice(e);
    v.changed = true;
  }
  function swapAll(v, re, decide) {
    const hits = [];
    for (const m of v.q.matchAll(re)) {
      const r = decide(m);
      if (r) hits.push([m.index + r[0], m.index + m[0].length, r[1]]);
    }
    for (const [s, e, rep] of [...hits].reverse()) swapAt(v, s, e, rep);
    return hits.length;
  }
  function maskEach(lines3, hit2, part) {
    const views = lines3.map(maskView);
    views.forEach((v, i) => {
      const above = i > 0 ? views[i - 1].q : "";
      const named = (at) => namedBefore(v.q.slice(0, at), above);
      const original = (m) => v.kept.slice(m.index, m.index + m[0].length);
      for (let k = 0; k <= v.q.length; k++) {
        const found = swapAll(v, candidateRe(), (m) => {
          const [, letters, sep, digits] = m, l = onlyLetters(letters), d = onlyDigits(digits);
          const glued = l === letters && d === digits, isNamed = named(m.index);
          const take = () => [0, hit2(l, d, original(m))];
          if (!isNamed && /[\t\v\f]/.test(v.kept.slice(m.index, m.index + letters.length + sep.length + 1))) return null;
          if (glued && !/\s/u.test(sep)) return take();
          if (glued && RD_UPPER_RE.test(l)) return isNamed || !dateLike(d) ? take() : null;
          return isNamed || birthLike(d) && !dateLike(d) ? take() : null;
        }) + swapAll(v, afterLowerRe(), (m) => birthLike(m[2]) ? [0, hit2(m[1], m[2], original(m))] : null) + swapAll(v, keyDigitsRe(), (m) => birthLike(m[2]) && !(dateLike(m[2]) && dateLike(/^[ \u00A0]*[\p{Pd}~][ \u00A0]*(\d{8})(?!\d)/u.exec(v.q.slice(m.index + m[0].length))?.[1] ?? "")) ? [m[1].length, hit2("", m[2], m[2])] : null);
        if (!found) break;
      }
    });
    for (let i = 0; i + 1 < views.length; i++) {
      const v = views[i], here = v.q, above = i > 0 ? views[i - 1].q : "";
      let kind = "named", tail = SPLIT_TAIL_NAMED.exec(here);
      if (!tail || !namedBefore(here.slice(0, tail.index), above)) {
        kind = "keyline";
        tail = SPLIT_TAIL_KEYLINE.exec(here);
        if (tail && QUESTION_END.test(tail[1])) tail = null;
        if (!tail) {
          kind = "bare";
          tail = SPLIT_TAIL_BARE.exec(here) || SPLIT_TAIL_ALONE_DIGITS.exec(here) || SPLIT_TAIL_ALONE_UPPER.exec(here) || SPLIT_TAIL_ALONE.exec(here);
        }
      }
      if (!tail || kind === "bare" && YEAR_LETTERS.test(tail[1])) continue;
      const tailDigits = onlyDigits(tail[2]), need = 8 - tailDigits.length, pieces = [];
      let got = 0;
      for (let j = i + 1, seen = 0; j < views.length && got < need; j++) {
        const q = views[j].q;
        if (!q.trim()) {
          if (kind !== "bare") continue;
          break;
        }
        if (++seen > (kind === "named" ? 3 : 1)) break;
        const m = (kind === "named" ? HEAD_NAMED : HEAD_BARE).exec(q);
        const raw = !m ? null : kind === "named" ? fitDigits(m[2], need - got) : m[2];
        if (!raw) break;
        const to = m[1].length + raw.length, digits = onlyDigits(raw);
        pieces.push({ j, from: m[1].length, to, digits });
        got += digits.length;
        if (got >= need || q.slice(to).trim()) break;
      }
      if (got !== need) continue;
      const all = tailDigits + pieces.map((p) => p.digits).join("");
      if (!birthLike(all)) continue;
      if (kind !== "named" && dateLike(all)) continue;
      if (kind === "bare") {
        const p = pieces[0];
        if (/^(?:19|20)\d{2}$/.test(p.digits) && YEAR_PHRASE.test(views[p.j].q.slice(p.to))) continue;
      }
      if (tailDigits) {
        const end = here.length - tail[3].length, at = end - tail[2].length;
        swapAt(v, at, end, part(v.kept.slice(at, end)));
      }
      for (const p of pieces) swapAt(views[p.j], p.from, p.to, part(views[p.j].kept.slice(p.from, p.to)));
    }
    return views.map((v, i) => v.changed ? v.kept : String(lines3[i]));
  }
  var TOKEN_RE = () => /⟦R(\d{1,3})⟧/g;
  var token = (n) => `⟦R${n}⟧`;
  var SERVER_TOKEN = token(0);
  var LATIN_TO_CYR = { A: "А", B: "В", C: "С", E: "Е", H: "Н", K: "К", M: "М", O: "О", P: "Р", T: "Т", X: "Х", Y: "У" };
  var canonRd = (letters, digits) => [...letters.toUpperCase()].map((c) => LATIN_TO_CYR[c] || c).join("") + digits;
  var plainBrackets = (line) => String(line).replace(/⟦/g, "[").replace(/⟧/g, "]");
  function maskLines(lines3) {
    const keys = [], slots = [];
    const masked = maskEach(lines3.map(plainBrackets), (letters, digits, whole) => {
      const key = canonRd(letters, digits);
      let n = keys.indexOf(key) + 1;
      if (!n) {
        keys.push(key);
        slots.push(whole);
        n = keys.length;
      }
      return token(n);
    }, (piece) => {
      keys.push(null);
      slots.push(piece);
      return token(keys.length);
    });
    return { lines: masked, slots };
  }
  var serverMask = (lines3) => maskEach(lines3, () => SERVER_TOKEN, () => SERVER_TOKEN);
  var MN_UNIT_ORDINALS = [
    ["нэгдүгээр", 1],
    ["хоёрдугаар", 2],
    ["гуравдугаар", 3],
    ["дөрөвдүгээр", 4],
    ["тавдугаар", 5],
    ["зургаадугаар", 6],
    ["зургадугаар", 6],
    ["долоодугаар", 7],
    ["долдугаар", 7],
    ["наймдугаар", 8],
    ["есдүгээр", 9]
  ];
  var MN_TENS = { арван: 10, хорин: 20, гучин: 30, дөчин: 40, тавин: 50, жаран: 60, далан: 70, наян: 80, ерэн: 90 };
  var MN_TEN_ORDINALS = [["аравдугаар", 10], ["хорьдугаар", 20], ["гучдугаар", 30]];
  var MN_COMPOUND_RE = new RegExp(`(${Object.keys(MN_TENS).join("|")})\\s+(${MN_UNIT_ORDINALS.map(([w]) => w).join("|")})`, "gu");
  var ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12 };
  var ROMAN_NAMES = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
  var ROMAN_ALT = "XII|XI|IX|X|VIII|VII|VI|IV|V|III|II|I";
  var ROMAN_RE = new RegExp(`(?<![\\p{Script=Latin}\\p{Script=Cyrillic}\\p{N}])(${ROMAN_ALT})(?![\\p{Script=Latin}\\p{N}])`, "gu");
  var ROMAN_WORD = new RegExp(`^(?:${ROMAN_ALT})$`);
  var romanLetters = (s) => s.replace(/[\u2160-\u216B\u2170-\u217B]/g, (c) => ROMAN_NAMES[(c.charCodeAt(0) - 8544) % 16]).replace(new RegExp("(?<![\\p{L}\\p{N}])Х(?=[IVX]{1,3}(?![\\p{Script=Latin}\\p{N}]))", "gu"), "X").replace(new RegExp("(?<![\\p{L}\\p{N}])Х(?=(?:-[рР])?\\s+(?:[аА][нН][гГ][иИ]|[кК][уУ][рР][сС]))", "gu"), "X");
  var KEY_WORDS = /* @__PURE__ */ new Set(["topik", "level", "grade", "class", "type", "part", "stage", "year", "semester", "term", "course"]);
  var CONTRACTION = /^['’](?:m|ve|ll|d)(?![\p{L}])/iu;
  function talkNumeral(head, tail) {
    const prev = /([\p{L}\p{N}]+)[\s\-–:(]*$/u.exec(head)?.[1] || "";
    const next = /^[\s\-–.:)]*([\p{L}\p{N}]+)/u.exec(tail)?.[1] || "";
    if (/[\p{Script=Cyrillic}\p{Script=Hangul}\p{N}]$/u.test(prev) || /^[A-Z]{2,}$/.test(prev) || KEY_WORDS.has(prev.toLowerCase())) return true;
    return /^[\p{Script=Cyrillic}\p{Script=Hangul}\p{N}]/u.test(next) || ROMAN_WORD.test(next);
  }
  var pronounI = (head, tail, doc2) => CONTRACTION.test(tail) || !doc2 && !talkNumeral(head, tail);
  var romanize = (s, doc2) => s.replace(ROMAN_RE, (m, r, at, all) => m === "I" && pronounI(all.slice(0, at), all.slice(at + 1), doc2) ? m : ` ${ROMAN[m]} `);
  function numberize(text, doc2) {
    let s = romanize(romanLetters(halfWidth(String(text ?? "").replace(TOKEN_RE(), " "))), doc2).toLowerCase();
    s = s.replace(MN_COMPOUND_RE, (m, tens, unit) => ` ${MN_TENS[tens] + MN_UNIT_ORDINALS.find(([w]) => w === unit)[1]} `);
    for (const [word, n] of [...MN_TEN_ORDINALS, ...MN_UNIT_ORDINALS]) s = s.split(word).join(` ${n} `);
    return s;
  }
  var noLead = (d) => d.replace(/^0+(?=\d)/, "");
  var YMD = /^(?:19|20)\d{2}\.(?:0?[1-9]|1[0-2])(?:\.(?:0?[1-9]|[12]\d|3[01]))?$/;
  var DMY = /^(?:0?[1-9]|[12]\d|3[01])\.(?:0?[1-9]|1[0-2])\.(?:19|20)\d{2}$/;
  function readRun(run) {
    if (!/[.,]/.test(run)) return [noLead(run)];
    if (YMD.test(run) || DMY.test(run)) return run.split(".").map(noLead);
    if (run.includes(".") && run.includes(",")) {
      const m = /^(\d{1,3}(?:,\d{3})+)(\.\d+)$/.exec(run);
      return m ? [noLead(m[1].replace(/,/g, "")) + m[2]] : run.split(",").flatMap(readRun);
    }
    if (/^\d{1,3}(?:,\d{3})+$/.test(run)) return [noLead(run.replace(/,/g, ""))];
    const parts = run.split(/[.,]/);
    if (!run.includes(".") && parts.length > 2) return parts.map(noLead);
    return [[noLead(parts[0]), ...parts.slice(1)].join(".")];
  }
  var SIGNED_RE = new RegExp("(?<sign>−|(?<![\\p{L}\\p{N}])-)?(?<run>\\d+(?:[.,]\\d+)*)", "gu");
  var runsOf = (s, doc2) => [...s.matchAll(SIGNED_RE)].flatMap((m) => {
    const head = s.slice(0, m.index);
    const range = new RegExp(`[${DATE_GAP}]\\s*$`).test(head) || m.groups.sign === "-" && /\d[ \u00A0]*$/.test(head);
    const sign = m.groups.sign && !range ? "-" : "";
    return readRun(m.groups.run).map((n) => doc2 && sign ? `-${n}` : n);
  });
  var SPACED_THOUSANDS = new RegExp("(?<![\\d.,])\\d{1,3}(?:[ \\u00A0\\u202F'’]\\d{3})+(?![\\d.,]|[ \\u00A0\\u202F'’]\\d)", "g");
  function numberReadings(text, { doc: doc2 = false } = {}) {
    return readingsOfPlain(numberize(text, doc2), doc2);
  }
  function readingsOfPlain(s, doc2) {
    const joined = s.replace(SPACED_THOUSANDS, (m) => m.replace(/[ \u00A0\u202F'’]/g, ""));
    return joined === s ? [runsOf(s, doc2)] : [runsOf(s, doc2), runsOf(joined, doc2)];
  }
  function digitSet(text) {
    return new Set(numberReadings(text).flat());
  }
  var pad2 = (n) => String(n).padStart(2, "0");
  var DATE_GAP = "";
  var MON_EN = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
  var MON_KEYS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  var monIdx = (w) => MON_KEYS.indexOf(String(w).slice(0, 3).toLowerCase()) + 1;
  function dateParts(text) {
    let s = String(text ?? "");
    const found = [];
    const add = (at, m, d) => {
      m = Number(m);
      d = Number(d);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        found.push({ at, v: `${pad2(m)}-${pad2(d)}` });
        return true;
      }
      return false;
    };
    const take = (re, pick) => {
      s = s.replace(re, (...g) => {
        const at = g.at(-2);
        return add(at, ...pick(g)) ? DATE_GAP.repeat(g[0].length) : g[0];
      });
    };
    take(new RegExp("(?<=\\d{4})[-./](\\d{1,2})[-./](\\d{1,2})(?!\\d)", "g"), (g) => [g[1], g[2]]);
    take(new RegExp("(?<![\\d.])(\\d{1,2})\\.(\\d{1,2})\\.(?=(?:19|20)\\d{2}(?!\\d))", "g"), (g) => [g[2], g[1]]);
    take(new RegExp("(?<!\\d)(\\d{1,2})\\s*월\\s*(\\d{1,2})\\s*일", "g"), (g) => [g[1], g[2]]);
    take(new RegExp("(?<!\\d)(\\d{1,2})\\s*월\\s*(\\d{1,2})(?=\\s*[~～–—-]\\s*\\d{1,2}\\s*일)", "g"), (g) => [g[1], g[2]]);
    take(new RegExp("(?<!\\d)(\\d{1,2})(?:\\s*-?\\s*р)?\\s*сарын\\s*(\\d{1,2})(?!\\d)", "giu"), (g) => [g[1], g[2]]);
    s = s.replace(new RegExp(`\\b${MON_EN}(\\s+\\d{1,2}(?:st|nd|rd|th)?),\\s*((?:19|20)\\d{2})(?=[,\\s]|\\.(?!\\d)|$)`, "gi"), (all, m, d, y) => `${m}${d} ${y} `);
    s = s.replace(new RegExp(`(?<!\\d)(\\d{1,2}(?:st|nd|rd|th)?(?:\\s+of)?\\s+${MON_EN})\\s+((?:19|20)\\d{2})(?=[,\\s]|\\.(?!\\d)|$)`, "gi"), (all, dm, mm, y) => `${dm} ${y} `);
    take(new RegExp(`\\b${MON_EN}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)`, "gi"), (g) => [monIdx(g[1]), g[2]]);
    take(new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?\\s+${MON_EN}(?![a-z])`, "gi"), (g) => [monIdx(g[2]), g[1]]);
    return { dates: found.sort((p, q) => p.at - q.at).map((x) => x.v), rest: s };
  }

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/ask-shape.mjs
  var ASK_LANGS = Object.freeze(["ko", "mn", "en"]);
  var ANSWER_TYPES = Object.freeze(["fact", "clarify", "refer", "app_help", "safety"]);
  var KINDS = Object.freeze(["none", "urgent", "act", "synk", "stuck"]);
  var HANDOFF_KINDS = Object.freeze(["act", "synk", "stuck"]);
  var CASE_KINDS = Object.freeze(["urgent", "act", "synk", "stuck"]);
  var TEEN_KINDS = Object.freeze(["act", "synk"]);
  var ASK_STATUSES = Object.freeze(["done", "blocked", "refused", "limit", "paused", "busy", "unavailable", "urgent", "done_before"]);
  var MAX_REQUEST_BYTES2 = 96 * 1024;
  var TICKET_TTL_MS = 10 * 60 * 1e3;
  var HIDDEN_RE = new RegExp(`(?!\\n)${HIDDEN_SRC}`, "gu");
  var PASSPORT_RE = new RegExp("(?<![\\p{Script=Latin}\\d])(?:([A-Z]{1,2})([\\p{Zs}\\t\\p{Pd}])?(\\d{7,8}(?:\\p{Pd}\\d+)?)|[A-Z]\\d{3}[A-Z]\\d{4})(?!\\d)", "giu");
  var PASSPORT_WORD = "(?<![\\p{L}])(?:passport(?:['’]s)?|паспорт\\p{Script=Cyrillic}*(?!\\p{Script=Cyrillic})|(?:전자[\\p{Zs}]*)?여권(?:의)?(?:[\\p{Zs}]*번호)?(?:는|은|가|이|란|을|를)?)";
  var PASSPORT_FILL = "(?:[\\p{Zs}\\t]*(?:[(（](?:[^()（）]|[(（][^()（）]{0,200}[)）]){0,200}[)）]|\\[(?:[^\\[\\]]|\\[[^\\[\\]]{0,200}\\]){0,200}\\]|[:：#№\\p{Pd}]|no\\.|дугаар\\p{Script=Cyrillic}*(?!\\p{Script=Cyrillic})|(?:no|number|is|are|was)(?![\\p{L}])))*";
  var PASSPORT_LABELED_RE = new RegExp(`(${PASSPORT_WORD}${PASSPORT_FILL}(?:[\\p{Zs}\\t]*[^\\p{L}\\p{N}\\p{Zs}\\t]){0,5}[\\p{Zs}\\t]*)([A-Z]{1,2})([\\p{Zs}\\t\\p{Pd}]|\\n)?(\\d+(?:[\\p{Zs}\\t\\p{Pd}]\\d+)*)`, "giu");
  var PASSPORT_HEAD_RE = new RegExp(`(${PASSPORT_WORD})(${PASSPORT_FILL})`, "iuy");
  var PASSPORT_WORD_RE = new RegExp(PASSPORT_WORD, "giu");
  var PASSPORT_LABELED_AT = new RegExp(PASSPORT_LABELED_RE.source, "iuy");
  var PASSPORT_IN_HEAD_RE = new RegExp("(?<![\\p{Script=Latin}\\d])([A-Z]{1,2})([\\p{Zs}\\t\\p{Pd}]|\\n)?(\\d+(?:[\\p{Zs}\\t\\p{Pd}]\\d+)*)", "giu");
  function passportRunLength(run) {
    const parts = run.split(/([\p{Zs}\t\p{Pd}])/u);
    let digits = 0, used = 0;
    for (let k = 0; k < parts.length; k += 2) {
      const group = parts[k], sep = k > 0 ? parts[k - 1] : "";
      if (digits + group.length > 8 || digits >= 7 && !new RegExp("\\p{Pd}", "u").test(sep)) break;
      digits += group.length;
      used += sep.length + group.length;
      if (digits === 8) break;
    }
    return digits < 7 ? -1 : used;
  }
  var SENTENCE_END = /[.!?](?=[\p{Zs}\t\n]|$)/u;
  var labelNear = (s, heads, at) => heads.some(([w, e]) => w < at && at < e || e <= at && at - e <= 120 && [...s.slice(e, at)].length <= 60 && !SENTENCE_END.test(s.slice(e, at)));
  var PASSPORT_SPLIT_RE = new RegExp("(?<![\\p{Script=Latin}\\d])([A-Z]{1,2})([\\p{Zs}\\t\\p{Pd}])?(\\d+(?:[\\p{Zs}\\t\\p{Pd}]\\d+)+)", "giu");
  var KR_ID_AT = new RegExp("\\d{6}\\s?\\p{Pd}?\\s?[1-8](?:[\\p{Zs}\\t]?\\d){6}(?!\\d)", "uy");
  function idSpans(s) {
    const spans = [];
    const add = (x, n) => {
      if (n > 0) spans.push([x, x + n]);
    };
    for (let i = 0; i < s.length; i++) {
      if (!/\d/.test(s[i]) || i > 0 && /\d/.test(s[i - 1])) continue;
      KR_ID_AT.lastIndex = i;
      const m = KR_ID_AT.exec(s);
      if (m) add(i, m[0].length);
    }
    const passportAt = (x, letters, gap = "", run) => {
      const n = passportRunLength(run);
      if (n >= 0) add(x, letters.length + gap.length + n);
    };
    const heads = [];
    for (const w of s.matchAll(PASSPORT_WORD_RE)) {
      PASSPORT_HEAD_RE.lastIndex = w.index;
      const h = PASSPORT_HEAD_RE.exec(s);
      if (h) heads.push([w.index, w.index + h[0].length]);
      if (h) for (const r of h[2].matchAll(PASSPORT_IN_HEAD_RE)) passportAt(w.index + h[1].length + r.index, r[1], r[2], r[3]);
      PASSPORT_LABELED_AT.lastIndex = w.index;
      const m = PASSPORT_LABELED_AT.exec(s);
      if (m) passportAt(w.index + m[1].length, m[2], m[3], m[4]);
    }
    for (const m of s.matchAll(PASSPORT_SPLIT_RE)) if (labelNear(s, heads, m.index)) passportAt(m.index, m[1], m[2], m[3]);
    for (const m of s.matchAll(PASSPORT_RE)) {
      const keep = /^[a-z]{2}[\p{Zs}\t]\d{8}$/u.test(m[0]) && dateLike(m[0].slice(-8)) && !labelNear(s, heads, m.index);
      if (keep) continue;
      if (m[1]) passportAt(m.index, m[1], m[2], m[3]);
      else add(m.index, m[0].length);
    }
    return spans.sort((x, y) => x[0] - y[0]);
  }
  function maskSpans(s, spans) {
    let out = "", at = 0, cur = null;
    for (const [x, y] of spans) {
      if (cur && x <= cur[1]) {
        cur[1] = Math.max(cur[1], y);
        continue;
      }
      if (cur) {
        out += s.slice(at, cur[0]) + SERVER_TOKEN;
        at = cur[1];
      }
      cur = [x, y];
    }
    if (cur) {
      out += s.slice(at, cur[0]) + SERVER_TOKEN;
      at = cur[1];
    }
    return out + s.slice(at);
  }
  function maskAsk(text) {
    let s = String(text ?? "");
    for (let k = 0; k < 32; k++) {
      const next = serverMask(maskSpans(s, idSpans(s)).split("\n")).join("\n");
      if (next === s) break;
      s = next;
    }
    return s;
  }
  var MASK_TOKEN = SERVER_TOKEN;
  var MAN_OK = /^\s*(?:원(?!하(?!고)|합|한|해|했|할|함)|명|개|건|투그릭|달러|위안|엔|₩|₮|\$|이상|이하|미만|초과|정도|가량|쯤|넘|이|을|를|은|는|의|에|도|씩|\d|[.,!?)\]]|$)/u;
  var UNIT = [["сая", 1e6], ["мянга", 1e3], ["million", 1e6], ["thousand", 1e3]];
  var KO_SMALL = { 천: 1e3, 백: 100, 십: 10 };
  var NUM = "(\\d+(?:[.,]\\d+)?)";
  var num = (n) => Number(String(n).replace(",", "."));
  var KO_PART = /(\d+(?:[.,]\d+)?)[ \t]*(억|천만|백만|십만|만|천|백|십)/g;
  var KO_AMOUNT = new RegExp("(?<![\\d.,])((?:\\d+(?:[.,]\\d+)?[ \\t]*(?:억|천만|백만|십만|만|천|백|십)[ \\t]*)+)(?:(\\d{1,4})(?=[ \\t]*(?:원|명|투그릭|달러|위안|엔)))?", "g");
  var KO_RANK = { 억: 5, 천만: 4, 백만: 4, 십만: 4, 만: 4, 천: 3, 백: 2, 십: 1 };
  function koAmounts(expr, trail) {
    const out = [];
    let total = 0, cur = 0, last = 9, open = false;
    const close = () => {
      if (open) out.push(Math.round(total + cur));
      total = 0;
      cur = 0;
      open = false;
    };
    for (const [, n, u] of expr.matchAll(KO_PART)) {
      const rank = u.length === 2 && last <= 3 ? KO_RANK[u[0]] : KO_RANK[u];
      if (rank >= last) close();
      const v = num(n);
      if (KO_SMALL[u]) cur += v * KO_SMALL[u];
      else if (u === "만") {
        total += (cur + v) * 1e4;
        cur = 0;
      } else if (u === "억") {
        total += (cur + v) * 1e8;
        cur = 0;
      } else {
        total += (cur + v * KO_SMALL[u[0]]) * 1e4;
        cur = 0;
      }
      last = KO_RANK[u];
      open = true;
    }
    if (trail) cur += Number(trail);
    close();
    return out;
  }
  function expandUnits(text) {
    let s = String(text ?? "").replace(/(\d),(?=\d{3}(?!\d))/g, "$1");
    const h24 = (h, ap) => {
      h = Number(h) % 12;
      return ap === "p" ? h + 12 : h;
    };
    const hm = (h, mm) => !mm || mm === "00" ? ` ${h} ` : ` ${h} ${Number(mm)} `;
    s = s.replace(/(오전|오후)\s*(\d{1,2})\s*시/g, (m, ap, h) => ` ${h24(h, ap === "오후" ? "p" : "a")}시`);
    s = s.replace(new RegExp("(?<![\\d:])(\\d{1,2})(?::(\\d{2}))?\\s*([ap])\\.?\\s?m\\.?(?![\\p{L}])", "giu"), (m, h, mm, ap) => hm(h24(h, ap.toLowerCase()), mm));
    s = s.replace(new RegExp("(?<![\\d:])(\\d{1,2}):(\\d{2})(?![\\d:])", "g"), (m, h, mm) => hm(Number(h), mm));
    s = s.replace(KO_AMOUNT, (m, expr, trail, at, all) => {
      const parts = [...expr.matchAll(KO_PART)];
      if (parts.length === 1 && !trail && parts[0][2] !== "억" && !MAN_OK.test(all.slice(at + m.length))) return m;
      return ` ${koAmounts(expr, trail).join(" ")} `;
    });
    s = s.replace(new RegExp(`(?<![\\d.,])${NUM}\\s*сая\\s*${NUM}\\s*мянга`, "giu"), (m, a, b) => ` ${Math.round(num(a) * 1e6 + num(b) * 1e3)} `);
    for (const [word, mult] of UNIT) {
      s = s.replace(new RegExp(`(?<![\\d.,])${NUM}\\s*${word}`, "giu"), (m, n) => ` ${Math.round(num(n) * mult)} `);
    }
    return s;
  }
  function numbersIn(text) {
    return digitSet(expandUnits(text));
  }
  var PROFILE_FIELDS = Object.freeze(["topik", "gradePct", "fundsWon", "education", "target", "docs"]);
  var ASK_OUTPUT_SCHEMA = Object.freeze({
    type: "object",
    additionalProperties: false,
    required: ["type", "answer", "cites", "found", "ask_where", "rechecking", "kind", "kind_reason"],
    properties: {
      type: { type: "string", enum: [...ANSWER_TYPES] },
      answer: { type: "string" },
      cites: { type: "array", items: { type: "string" } },
      found: { type: "boolean" },
      ask_where: { type: ["string", "null"] },
      rechecking: { type: "boolean" },
      kind: { type: "string", enum: [...KINDS] },
      kind_reason: { type: "string" }
    }
  });
  var VET_REASONS = Object.freeze(["none", "unsupported", "promise", "legal", "probing", "other_person", "invented", "not_human_task", "form", "other"]);
  var VET_SCHEMA = Object.freeze({
    type: "object",
    additionalProperties: false,
    required: ["allowed", "reason"],
    properties: { allowed: { type: "boolean" }, reason: { type: "string", enum: [...VET_REASONS] } }
  });
  var BRIEF_BODY_KEYS = ["situation", "wants", "ai_done", "open", "tasks"];
  var BRIEF_OUTPUT_SCHEMA = Object.freeze((() => {
    const line = { type: "string" };
    const body = { type: "object", additionalProperties: false, required: BRIEF_BODY_KEYS, properties: {
      situation: line,
      wants: line,
      ai_done: { type: "array", items: { type: "object", additionalProperties: false, required: ["text", "cites"], properties: { text: line, cites: { type: "array", items: line } } } },
      open: { type: "array", items: line },
      tasks: { type: "array", items: { type: "object", additionalProperties: false, required: ["do", "why", "by"], properties: { do: line, why: line, by: { type: ["string", "null"] } } } }
    } };
    return { type: "object", additionalProperties: false, required: ["kind", "student", "ko"], properties: { kind: { type: "string", enum: [...HANDOFF_KINDS] }, student: body, ko: body } };
  })());
  var EDIT_FIELDS = Object.freeze(["situation", "wants", "open", "task"]);
  var BRIEF_EDIT_SCHEMA = Object.freeze({
    type: "object",
    additionalProperties: false,
    required: ["texts"],
    properties: { texts: { type: "array", items: { type: "string" } } }
  });
  function datesIn(text) {
    return dateParts(text).dates;
  }

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/home-feed.mjs
  var LEVEL_NAME = Object.freeze({
    undergraduate: Object.freeze({ ko: "학부 신입학", en: "Undergraduate admission" }),
    language: Object.freeze({ ko: "한국어 과정", en: "Korean language program" })
  });
  var split2 = (text, pattern, rest) => {
    const m = pattern.exec(text);
    return m ? [m[1], m[2] || rest] : [text, rest];
  };
  function splitProgramName(program) {
    const level = LEVEL_NAME[program.level];
    const [uniKo2, nameKo] = split2(program.name.ko, /^(\S+대학교)\s*(.*)$/u, level.ko);
    const [uniEn, nameEn] = split2(program.name.en, /^(.+? University)(?!\s+[Oo][Ff]\b)\s*(.*)$/u, level.en);
    return { uni: { ko: uniKo2, en: uniEn }, name: { ko: nameKo, en: nameEn } };
  }

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/settle-shape.mjs
  var DATE_KEYS = Object.freeze(["topikEnd", "stayEnd"]);
  var ROW_KEYS = Object.freeze(["topikEnd", "stayEnd", "work"]);
  var PAST_DAYS = 365 * 5;
  var FUTURE_DAYS = 365 * 10;
  function seoulDay(now2 = /* @__PURE__ */ new Date()) {
    const t = now2 instanceof Date ? now2.getTime() : new Date(now2).getTime();
    return new Date((Number.isFinite(t) ? t : Date.now()) + 9 * 36e5).toISOString().slice(0, 10);
  }
  var ICS_TITLE = Object.freeze({
    topikEnd: { ko: "TOPIK 성적 유효기간 마지막 날(내가 넣은 날)", en: "TOPIK score validity: last day (date I entered)" },
    stayEnd: { ko: "체류 기간 만료일(내가 넣은 날)", en: "Period of stay: expiry (date I entered)" }
  });

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/evidence.mjs
  var tidy = (s) => String(s ?? "").replace(/\s·\s/g, ", ");
  var W = {
    soft: 0.6,
    aside: 0.3,
    before: 0.7,
    unknown: 2.5,
    reach: 0.34,
    // 흔한 말, 딴 문장의 말, 같은 문장에 먼저 적은 사정, 자료에 없는 낱말, 주제어를 적어도 이만큼은 덮어야 답이다
    line: 0.7,
    title: 0.45,
    titled: 0.75,
    label: 1.15,
    adjacent: 1.15,
    cover: 0.3,
    length: 0.2,
    // 같은 줄의 딴 문장, 제목, 주제를 모두 담은 글의 제목, 「면접:」 같은 이름표, 이어진 두 낱말, 덮은 몫, 긴 문장
    notList: 0.7,
    noShape: 0.45,
    noSureShape: 0.3,
    shapeLine: 0.7,
    // 묻는 꼴이 없는 문장, 걸리는 날을 물었는데 날수가 없는 문장, 꼴이 딴 문장에 있는 줄
    past: 0.7,
    ended: 0.95,
    pastPost: 0.7,
    closedPost: 0.85,
    noDate: 0.6,
    otherEvent: 0.6,
    otherPart: 0.75,
    otherLabel: 0.85,
    // 날짜를 물었을 때: 지난 문장, 「끝났어요」라고 알리는 문장, 다 지난 글, 끝난 접수 글, 그 과정에 날짜가 적힌 줄이 따로 있는데 날짜가 없는 줄, 딴 일의 날짜, 물은 일이 줄의 딴 문장에 있을 때, 「면접:」처럼 딴 일의 이름표가 붙은 문장
    eventLine: 0.85,
    nameLine: 0.55,
    headLine: 0.65,
    originLine: 0.4,
    repeated: 0.7,
    order: 0.06,
    missing: 0.75,
    key: 0.7,
    // 날짜를 묻지 않았을 때 소식의 날짜 줄(「…제출 마감: 12-29」), 서류 이름 줄, 글 제목 줄, 출처 줄, 되풀이 문장, 글의 뒤 줄, 같은 글의 딴 줄보다 주제어를 덜 담은 줄, 가장 드문 주제어(rare 이하)가 빠진 줄
    focus: 2,
    offShared: 0.7,
    offVisa: 0.55,
    chosen: 1.4,
    otherProgram: 0.4,
    grad: 0.85,
    otherLevel: 0.5,
    // 이름을 댄 과정(딴 과정의 줄은 아예 뺀다), 과정과 상관없는 글, 비자라는 말 없이 날짜를 물었을 때 비자 서류의 기한, 고른 과정, 고르지 않은 과정, 단계(어학당, 학부)가 다른 과정
    news: 0.8,
    help: 0.5,
    rule: 0.5,
    moneyRule: 1.2,
    myRule: 1.8,
    myVisaRule: 1.3,
    otherAreaRule: 0.8,
    noRegion: 0.8,
    noVisa: 0.95,
    // 소식, 도움말, 잔고 규칙(주제가 아닐 때, 과정을 안 골랐을 때, 고른 과정의 것, 같은 비자의 것, 딴 지역 것, 지역을 말하지 않았을 때 PATH 대학이 없는 지역 것, 비자를 말하지 않았을 때 D-4의 것)
    listed: 1.25,
    doc: 0.8,
    notPaper: 0.5,
    rare: 20,
    notVisa: 0.4,
    otherVisa: 0.6,
    otherScope: 0.65,
    noName: 0.5,
    blank: 0.6,
    // 서류 이름을 모은 줄, 이름을 대지 않은 서류, 서류 물음이 아닐 때의 서류(이만큼 드문 낱말로 그 비자 서류를 댔으면 깎지 않는다), 비자를 물었을 때 대학에 내는 서류, 딴 비자, 묻지 않은 갈래(GKS, F 계열), 콕 집은 이름이 없는 줄, 고르지 않은 과정의 「알 수 없어요」
    cond: 1.35,
    offCond: 0.3,
    noCond: 0.8,
    // 콕 집은 조건이 줄에 맞을 때, 어긋날 때, 줄에 안 적혔을 때
    theme: 0.8,
    docTheme: 0.3,
    floor: 0.4,
    ratio: 0.45,
    ownRatio: 0.3
    // 글의 주제가 물음의 주제일 때, 서류에서 같을 때, 첫 답이 넘어야 할 점수, 첫 답에 견준 나머지 답의 문턱, 고른 과정의 줄에 남겨 주는 문턱
  };
  var MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
  var UNI_KO = "서울|서울예|서울예술|한국예술종합|서울시립|시립|서울과학기술|서울과기|서울교육|서울교|서울여자|서울여|남서울|고려|연세|성균관|한양|경희|중앙|이화여자|이화여|서강|건국|동국|홍익|국민|숭실|세종|단국|가천|가톨릭|광운|명지|상명|삼육|서경|한성|성신여자|성신여|덕성여자|덕성여|동덕여자|동덕여|숙명여자|숙명여|한국외국어|한국외|부산외국어|부산외|인하|아주|인천|경기|안양|평택|한경|강남|용인|수원|성결|협성|신한|한신|대진|차의과학|을지|강원|강릉원주|한림|상지|한라|경동|충남|충북|공주|한밭|대전|한남|배재|목원|우송|건양|중부|청주|서원|극동|유원|중원|호서|순천향|선문|백석|나사렛|한서|한국교통|교통|한국교원|교원|부산|부경|동아|동의|동서|신라|고신|동명|경성|한국해양|해양|경남|경상국립|창원|인제|가야|영산|울산|경북|대구|대구가톨릭|대구한의|계명|영남|안동|금오공과|금오공|동양|위덕|경일|경운|김천|경주|전남|광주|광주여자|광주여|조선|호남|남부|동신|초당|세한|순천|목포|여수|군산|우석|호원|예원예술|한일장신|예수|군장|제주|한국체육|한체|한국항공|항공|한국공학|한국기술교육|유한|부천|안산|영진전문";
  var UNI_EN = "seoul|korea|yonsei|hanyang|sogang|ewha|konkuk|sungkyunkwan|inha|ajou|dongguk|hongik|kookmin|kyungpook|gyeongbuk|chonnam|jeonnam|chungnam|chungbuk|sunmoon|woosuk|woosong|keimyung|yeungnam|busan|pusan|pukyong|kyung ?hee|chung-?ang|hankuk|sejong|soongsil|gachon|kangwon|gangwon|jeju|incheon|ulsan|daegu|daejeon|gwangju|dong-?a|dankook|hallym|sookmyung|sangmyung|myongji|kwangwoon|sahmyook|catholic|changwon|chosun|honam|hannam|pai ?chai|kunsan|gunsan|mokpo|howon|gyeongsang|hansung|seokyeong|sungshin|duksung|dongduk|sunchon|soonchunhyang|kyonggi|suwon|yongin|andong|kongju|hanbat|hanshin|hoseo|baekseok";
  var unless = (re, change) => [/^[^]+$/, (s) => re.test(s) ? s : change(s)];
  var within = (other, change) => (s) => {
    const own = other.test(s) ? s.match(/^[^.?!]*/)[0] : s;
    return change(own) + s.slice(own.length);
  };
  var OTHER_KO = /(GKS|정부\s*초청|알바|아르바이트|시간제|취업|취직|구직|일자리|회사|인턴|교환\s*학생|봉사)|비자|사증|KVAC|체류|허가|연장|외국인\s*등록|등록증|(?:토픽|TOPIK|시험)(?!\s*(?:시험)?\s*(?:을|를|이|가|은|는|도)?\s*(?:[1-6일이삼사오육]\s*급|급수|점수|성적|없|있|안\s|못\s))|장학|기숙사|생활관|보험|통장|계좌|예약|여권|지원금|수강|휴학|복학|자퇴|전과|환불|유심|휴대폰|핸드폰/i;
  var OWN_KO = /원서|입학|모집|편입|대학|학부(?!모)|어학당|[가-힣]대(?=$|[^가-힣]|는|은|가|이|에|도|의|를|을|랑|로|학교)|등록금|학비|수업료|전형/;
  var OTHER_EN = new RegExp("\\b(?:(gks|jobs?|part-time|internships?|exchange|volunteer\\w*|(?<!\\b(?:does|do|it|process|applications?|that|this) )work(?:ing)?)|visas?|d-?\\d+|kvac|dorm\\w*|housing|scholarships?|topik(?! ?(?:level |grade )?\\d)|permits?|permission|cards?|arc|insurance|passports?|hikorea|exten(?:d|sion)\\w*|bank|accounts?|exams?|tests?|transfer\\w*|(?:appl(?:y|ying|ied)|applications?)(?: (?:is|are))?(?: due)? for (?:an? |the |my |your |our |his |her |their )?(?!undergrad|bachelor|universit|college|school|program|course|class|degree|admission|enrol|intake|entry|semester|term|year|spring|summer|fall|autumn|winter|march|june|september|december|next|this|20\\d\\d|first|second|third|round|language|korean?|jbnu|jeonbuk|jeonju|wonkwang|wku|jj|it\\b|both|two|three|more|another|other|any|all|one|many|several|different|multiple|private|national|public|foreign|international|freshm|new|stud|institute|major|master|ph|graduate|online|free|son|daughter|child|kid|brother|sister|friend|a\\b)[a-z]+)\\b", "i");
  var OWN_EN = /\b(?:universit\w*|colleges?|schools?|undergrad\w*|admissions?|enrol\w*|jbnu|jeonbuk|jeonju|wonkwang|wku|jj|language (?:course|program|cent)\w*|korean (?:course|class|program)\w*|tuition|semester|intake|freshm\w+)\b/i;
  var onUni = (other, own, mine, rules2, rest) => [/^[^]+$/, (text) => {
    const runs2 = [];
    let by = 0;
    for (const s of text.split(new RegExp("(?<=[?？!\\n]|\\.(?!\\d)|[가-힣]데,?\\s|,\\s)"))) {
      const m = s.match(other);
      by = m ? m[1] ? 2 : 1 : own.test(s) || by === 1 && mine.test(s) ? 0 : by;
      if (runs2.length && !runs2.at(-1)[0] === !by) runs2.at(-1)[1] += s;
      else runs2.push([by, s]);
    }
    return runs2.map(([away, s]) => (away ? rest : rules2).reduce((x, [re, to]) => x.replace(re, to), s)).join("");
  }];
  var ANY_KO = [
    // 흔한 맞춤법: 「신청햇어요」, 「어떡해 준비해요」
    [new RegExp("(?<!무)[햇냇봣왓갓잇엇앗겟됫렷쳣졋](?=어|습|는|나|던|다)", "g"), (c) => String.fromCharCode(c.charCodeAt(0) + 1)],
    [/됬/g, "됐"],
    [/언재/g, "언제"],
    [/[몆몃]/g, "몇"],
    [/몇\s?칠|몇일/g, "며칠"],
    [/(이내|안에?|된|뗀|받은|발급한)\s*[꺼거](?=이?[여어]야)이?[여어]야/g, "$1 것이어야"],
    [/어떡해|어떻해|어떻케|어떠케|어떻개|어떡게/g, "어떻게"],
    [/어(떡|떻)하/g, "어떻게 하"],
    [new RegExp("(?<![가-힣])머(?=\\s|예요|에요|가\\s|를\\s|해|내)", "g"), "뭐"],
    // 「아직 안 늦었나요?」, 「며칠 남았어요?」, 「기간 지났나요?」는 언제까지인지 묻는 말이다
    unless(/비자[^.?!]*(결과|심사|발급|기간)|체류|유효|만료|여권|보험|(수업|학교|시험|면접|비행기)(에|시간에)?\s*늦|야\s*안\s*늦/, (s) => s.replace(/((하|내)기(에|엔)?(는)?|해도|내도|넣어도|하면|내면)?\s*((이미|벌써|너무|아직|혹시|좀|많이)\s*)*(안\s*늦(었|은|나|겠|어)|늦지(는|도)?\s*않|늦었|늦은\s*(거|건|것|편)|늦나요|늦은가요)(?!는데|지만|으면|다면|고|으니|어서|어도)[가-힣]*(\s*(거|건|것)[가-힣]*)?/g, " 언제까지예요 ").replace(/(며칠|얼마나?|몇\s*(주|달|개월))\s*((이나|정도|더)\s*)*남[가-힣]*/g, " 언제까지예요 ").replace(/(날짜|기간|기한|마감일?)(이|가|은|는|을|를)?\s*((이미|벌써|혹시|아직)\s*)*(안\s*)?(지났|끝났|놓쳤)(?!는데|지만|으면|다면|고|으니|어서|어도)[가-힣]*/g, " 언제까지예요 ")),
    [/(어디(에다?|로|다)?|누구(에게|한테))\s*(물어|문의|연락|전화)[가-힣]*(\s*(봐|보|해|하|돼|되)[가-힣]*)?/g, "문의처 알려 주세요"],
    [/한국어\s*능력\s*시험(\s*\(?\s*(TOPIK|토픽)\s*\)?)?/gi, "토픽"],
    // 「기숙사 신청했는데 결과 언제 나와요?」는 기숙사의 결과를 묻는 말이다. 앞말에 적은 일을 묻는 말로 잇는다
    [/((?:비자|체류기간|체류)\s*연장|비자|사증|외국인\s*등록증?|GKS|(?:정부\s*초청\s*)?장학금|기숙사|생활관|토픽|TOPIK|한국어능력시험|[가-힣]*보험|통장|여권|유심|휴학|환불|알바|아르바이트|인턴|취업|교환\s*학생|편입|대학원)(?:을|를|은|는|에)?\s*(?:[^.?!]{0,14}\s)?(?:신청|접수|지원|시험|응시|면접)?(?:을|를|은|는)?\s*(?:했|냈|넣었|봤|쳤|해\s*놨|해\s*뒀)(?:는데|어요|습니다|고|음)(?:요)?[,.!]*\s*(?=(?:그럼\s*|그런데\s*|혹시\s*|근데\s*)?(?:결과|발표|합격|승인|허가|배정|선발|(?:언제|며칠|얼마나)[^.?!]{0,8}(?:나와|나오|걸려|걸리|받)))/gi, "$1 "],
    [/(한국\s*)?(국비|국가)\s*(장학|유학)(금|생)?|(한국\s*)?정부\s*장학(금|생)?/g, " 정부 초청 장학금 "],
    [/[^.?!]*(GKS|정부\s*초청)[^]*/gi, within(/떨어|탈락|못\s*붙|[가-힣]대(학교)?(?!학?원)|어학당|기숙사|비자/, (s) => (/언제|기간|마감|몇\s*월|며칠|일정|날짜/.test(s) ? s.replace(/(신청|지원|모집)(을|를|은|는|이|가)?(?!서|자|금|대상|조건|자격)/g, " 접수 ") : s).replace(new RegExp("(혜택|(뭐|뭘|무엇을?)\\s*(주|줘|받)|돈[^.?!]{0,8}얼마|얼마[^.?!]{0,8}(주|줘|받))[가-힣]*|(?<=(GKS|장학(금|생)))(이|가|은|는)?\\s*(뭐|무엇|뭔|무슨\\s*장학금)([예에]요|이에요|인가요?|가요?|죠|지|야)", "g"), " 생활비 얼마 받아요").replace(/어떻게\s*(받|신청|지원|해|하)[가-힣]*|(신청|지원)\s*(어떻게|방법)[가-힣\s]*/g, "지원 조건").replace(/^(?![^]*(항공|비행기|생활비|등록금|보험|용돈))[^]*$/, (x) => x.replace(/(누가|외국인도|몽골\s*(사람|학생)도|저도|나도)?\s*(받을|지원할|신청할)\s*수\s*있[가-힣]*/g, " 지원 조건")))],
    unless(/연장|변경|바꾸|바꿔|갱신|거절|떨어|취업|구직|졸업|D-?10|[EFH]-?\d|관광|가족|초청|결혼/i, (s) => s.replace(/(유학|학생|어학연수|연수|한국)?\s*(D-?[24](?:-\d)?)?\s*비자(는|를|을|가)?\s*((신청|발급|받는|준비)(은|는|을)?\s*)?(어떻게(?!\s*(확인|조회|알|됐|되었|나오))|방법|절차|순서)\s*(신청|받|해|하|발급|내|준비|돼|되)?[가-힣\s]*/gi, (m, a, code) => code ? ` ${code} 비자 신청 서류 뭐 내요` : /어학|연수/.test(a || "") ? " D-4 비자 신청 서류 뭐 내요" : " 비자 어디서 신청해요")),
    [/비자(를|을)?\s*(신청|발급|준비|받)[가-힣]*\s*(때|데|려면)(는|에)?\s*(뭐|뭘|무엇|무얼)[^.?!]*/g, "비자 신청할 때 무슨 서류 내요"],
    [/(식당|편의점|카페|커피숍|빵집|마트|가게|호텔)(에서|에)?\s*((알바|아르바이트)(를|을)?|일)(?=\s*(을|를|하|해|할|돼|되|가능|구))/g, "아르바이트 "],
    unless(/장학|기숙사|생활관|학비|등록금|수업료/, (s) => s.replace(new RegExp("(?<![가-힣])((제일|가장|더)\\s*)?(싼|저렴한|좋은|유명한|쉬운)\\s*(대학교?|학교|어학당)[^.?!]*|학교\\s*추천[가-힣\\s]*|(어느|어떤)\\s*(대학교?|학교)(가|이)\\s*((제일|가장|더)\\s*)?(좋|싸|쉬|저렴|유명)[가-힣]*", "g"), (m) => /어학당/.test(m) ? "어학당 추천해 주세요" : "대학 추천해 주세요")),
    // 「어디가 더 싸요?」, 「비싸요?」는 얼마인지 묻는 말이다
    unless(new RegExp("원룸|자취|보증금|월세|전세|(?<![가-힣])(방|집)(을|를|이|도|은)?\\s|짐"), (s) => s.replace(new RegExp("(?<![가-힣])((더|제일|가장|훨씬|좀|덜|많이|너무)\\s*)*(비싸|비싼|싼|저렴|싸(?=요|나|지|죠|게|고|냐|\\s|[?？]|$))[가-힣]*(\\s*(데|곳|거|것|쪽|편)(?![가-힣]{3})[가-힣]*)?", "g"), " 얼마예요 ")),
    [/장학금(을|를)?\s*(제일|가장)?\s*많이\s*(주|줘)[가-힣]*\s*(대학교?|학교)[^.?!]*/g, "장학금 얼마예요"],
    [/(마감|접수)(이|가|은|는)?\s*(아직\s*)?안\s*(끝난|끝났|지난|된|닫힌)\s*(대학교?|학교|과정|어학당)?[^.?!]*/g, "접수 언제까지예요"],
    unless(/알바|아르바이트|시간제|얼마나|최대|몇|기간/, (s) => s.replace(/졸업(하고\s*(나서)?|하면|한\s*(뒤|후|다음)(에)?|\s*(뒤|후)(에)?)?(?=[^.?!]{0,14}(취업|취직|일하|일할|일을|일자리|회사))|취업\s*비자(?=\s*(조건|자격|뭐|어떻|받|알려|$))/g, "졸업 뒤 구직 일자리 ")),
    [/(원서\s*)?(접수|모집)(이|은|는|가|도)?\s*(벌써\s*|이미\s*|다\s*|아직\s*|안\s*)*(끝났|끝난|마감\s*(됐|되었|된|했)|닫혔|닫힌|지났)[가-힣]*/g, "접수 언제까지예요"],
    [new RegExp("(토픽|TOPIK)(?![^]*(장학|깎|할인|면제|\\d\\s*급))[^.?!]{0,12}?((?<![가-힣])|(?<=[때면시]))(돈|비용|시험비|접수비|응시비|가격|수수료|요금)(을|은|이|는|가)?", "gi"), "토픽 응시료 "],
    [/시간\s*제한(?=[^가-힣]*$|[^.?!]{0,6}(있|뭐|얼마|몇|어떻|알려))/g, "몇 시간까지"],
    [/(기숙사|생활관)\s*(돈|비용|비(?=\s|$|는|가|를)|요금)/g, "기숙사비"],
    [/보험\s*돈/g, "보험료"],
    [/(등록금|학비|수업료|장학금|기숙사비)\s*(액수|총액)/g, "$1 얼마예요"],
    [/(등록금|학비|수업료|수강료)(을|를|은|는)?\s*(나눠|나누어|분할|할부)[가-힣]*(\s*(내|납부)[가-힣]*)?/g, "등록금 분할납부"],
    [/장학금\s*(종류|목록)/g, "장학금"],
    [/(학비|등록금|수업료)(를|을|이|가)?\s*(할인|감면|깎|면제)[가-힣]*/g, "장학금 "],
    [/어디(서|에서|에)\s*(살|지내|머물|자야|자요)[가-힣]*/g, "기숙사 있어요"],
    [/입학식/g, "개강"],
    [/학교(는|를|에)?\s*언제(부터)?\s*(가|다니|다녀|시작)[가-힣]*|언제부터\s*학교(를|에)?\s*(가|다니|다녀)[가-힣]*/g, "수업 언제 시작해요"],
    [/인터뷰/g, "면접"],
    [/한국어\s*(능력|실력)(이|은|도|가)?\s*(부족|낮|모자|없|안\s*좋)[가-힣]*/g, "한국어 못해도"],
    [/한국어\s*능력(?!\s*(시험|증명))(\s*(조건|자격|수준|기준))?|(필요한|최소|요구하는)\s*(한국어|토픽|TOPIK)\s*(급수|등급|점수|성적)/g, "토픽 몇 급 필요해요"],
    [/(입학|모집)\s*(조건|자격|요건)|지원\s*(조건|요건)/g, "지원 자격"],
    [/(등록금|학비|수업료|수강료)(을|를|은|는)?\s*(내는|납부하는)\s*(날짜?|때|시기|기간|기한)(?=\s*(은|는|이|가)?\s*(언제|알려|[?？.]|$))/g, "등록금 언제 내요 "],
    [/(토픽|TOPIK)(\s*시험)?(을|를)?\s*지원(?=[^.?!]{0,10}(언제|기간|마감|날짜|일정|까지|어떻게|방법))/gi, "$1 접수"],
    [/(등록금|학비|수업료|수강료)(을|를|은|는)?\s*납부(?=\s*(일|기간|기한|마감|날짜|언제|시작|시기))일?/g, "등록금 언제 내요 "]
  ];
  var APPLY_KO = [
    [new RegExp("지원(을)?\\s*(하고(\\s*(나서|나면))?|한\\s*(뒤|후|다음))(에는|에|로|부터)?(?=[^.?!]{0,24}(면접|발표|등록금|결과))|합격\\s*(하고(\\s*(나서|나면))?|하면|되면|한\\s*(뒤|후|다음))(에는|에|로|부터)?(?=[^.?!]{0,10}(등록금|학비|수업료|((?<![가-힣])|(?<=[면고뒤후]))돈))", "g"), " "],
    [/합격\s*(통보|통지(?!서)|소식|연락)(이|가|은|는|을|를)?(\s*언제)?\s*(와요|오나요|올까요|받아요|받나요|받을)[가-힣\s]*/g, "합격 발표 언제예요"],
    [new RegExp("(?:(?<!신)입학\\s*)?(?:원서|지원|접수|신청)(?:를|을|서)?\\s*(?:접수|신청|지원|제출|쓰|쓸|내|낼|넣|넣을)?\\s*(?:하는|하|할|는)?\\s*(?:때|데|려면|면)(?:는|에|에는)?\\s*(?:돈|비용)[^.?!]*", "g"), "전형료 얼마예요"],
    [/^[^]+$/, (s) => s.replace(/(원서|지원서?|접수|입학\s*신청)(을|를|은|는|이|도)?\s*(접수|신청|제출)?(을|를|은|는|이|도)?\s*(어떻게(?!\s*(돼|되|됐|생))|방법|온라인|인터넷|우편|직접\s*(가|내)|방문|어디(에다?|서|로|다)?(?=\s*(내|넣|접수|신청|제출|해|하|지원)))[가-힣]*|(어떻게|어디(에다?|서|로)?|온라인(으로)?|인터넷(으로)?|우편으로)\s*(원서|지원|접수|입학\s*신청)[가-힣]*|서류(를|을|는)?\s*(어떻게|온라인으로|인터넷으로|이메일로|메일로|우편으로|스캔해서)\s*(보내|내|제출|접수|부치)[가-힣]*/g, " 내는방법 어떻게 ")],
    unless(new RegExp(`서류|발표|결과|면접|인터뷰|등록금|학비|돈|전형료|개강|입학(해|하|할)|필요|무슨|무엇|뭘|뭐\\s*(내|필요|있|준비)|방법`, "i"), (s) => /언제|몇\s*월|며칠|몇일|기간|마감|일정|날짜|늦|(지금|아직)[^.?!데]{0,20}지원/.test(s) ? s.replace(/지원(서|원서)?(을|를|은|는|이)?(?!\s*(했|한\s|한지|해서|할\s*때|하는\s*데|자격|조건|요건|대상|동기|센터|사업|비))/g, " 원서 접수 ") : s),
    [new RegExp("(?<=(?:^|대|대학교?|학부|신입학|어학당|과정|센터|학교|학과|입학|유학|연수|학기)(?:에|의)?\\s*)신청(을|를|은|는|이)?(?=[^]{0,12}(언제|몇\\s*월|며칠|기간|마감|일정|날짜))", "g"), " 원서 접수 "],
    [/^(?=[^]*(언제|몇\s*월|까지|기간|마감))[^]+$/, (s) => s.replace(/원서(를|을)?\s*(써|쓰|작성)[가-힣]*/g, "원서 접수 해요")],
    [/합격\s*(여부|통보|통지(?!서)|소식|결과|자\s*발표일?)|입학\s*결과/g, "합격 발표"],
    [/언제\s*(합격|붙었)(했는지|는지|을|를)?\s*(알|확인)[가-힣]*(\s*수\s*있[가-힣]*)?|(합격|붙었)(했는지|는지|을|를)?\s*언제\s*(알|확인)[가-힣]*(\s*수\s*있[가-힣]*)?/g, "합격 발표 언제"],
    unless(/비자|KVAC|토픽|TOPIK|GKS|시험|성적|심사|건강|신체|검사|신청|허가|상담|연습|합격/i, (s) => s.replace(new RegExp("(?<=(^|[.?!]|대|대학교|학부|신입학|어학당|센터|과정|최종|입학|면접|하고|나서|뒤에?|후에?|차)\\s*)(결과(\\s*발표)?|발표)", "g"), "합격 발표")),
    [/합격\s*(했는지\s*)?(여부\s*)?(를|을)?\s*(?=((어디|어떻)[^.?!]{0,6})?(확인|조회))/g, "합격 발표 "],
    [/(학교|대학교?|어학당)(를|을)?\s*다니(는\s*데|려면)\s*(돈이?|비용이?)?\s*얼마[가-힣]*\s*(들|필요|있)[가-힣]*/g, "등록금 얼마예요"],
    unless(new RegExp(`계좌|잔고|은행|시험|번역|공증|아포스티유|인증|비행기|유학원|원서|지원|접수|전형|서류|생활|교재|책|한\\s*달|벌`, "i"), (s) => s.replace(new RegExp("(?<![가-힣])돈(을|은|이)?\\s*얼마(나|를)?\\s*(내|들)[가-힣]*", "g"), "등록금 얼마예요").replace(new RegExp("(?<![가-힣])돈(을|은)?\\s*언제(까지|부터)?\\s*(내|납부|보내|입금)[가-힣]*", "g"), "등록금 언제까지 내요")),
    [new RegExp("(?<![가-힣])등록\\s*(기간|마감일?|기한|날짜)", "g"), "등록금 언제 내요 "],
    [/(지원|입학|접수|신청|원서(를)?\s*(접수|넣|낼|쓸))\s*(할|하는|을)?\s*(때|데)\s*(뭐|뭘|무엇|무얼)(가|를|을|이)?\s*(내|필요|있어야|준비|제출|챙)[가-힣]*|(지원|입학|접수)\s*(하려면|할려면|하려고)\s*(뭐|뭘|무엇|무얼)(가|를|을|이)?\s*(내|필요|있어야|준비|제출|챙)[가-힣]*/g, "무슨 서류 내요"],
    [/서류\s*도착\s*(날짜|일|기한|마감)/g, "서류 언제까지 내요"],
    [/^\s*(학교|대학교?|캠퍼스)?(는|가|이|은)?\s*(어디에?\s*(있어요?|있나요?|있죠|있지|[예에]요|인가요?|이에요|이야|야)|위치[가-힣]*|어느\s*(도시|지역|동네)[가-힣]*)[^가-힣]*$/, "이 대학 학교위치"],
    [/((?:[가-힣]{2,4}대(?:학교)?|어학당|센터)(?:\s*(?:학부|신입학|한국어학당|어학당|캠퍼스))*)(?:는|가|이|은)?\s*(?:학교\s*|캠퍼스\s*)?(?:어디에?\s*(?:있어요?|있나요?|있죠|있지|[예에]요|인가요?|이에요|이야|야)(?![가-힣])|위치[가-힣]*|어느\s*(?:도시|지역|동네)[가-힣]*)/g, "$1 학교위치"],
    [/^[^]+$/, (s) => s.replace(/^\s*(학교\s*|대학교?\s*)?(?=(전화\s*번호|연락처|문의처|이메일(\s*주소)?)(가|는|이|를|은|좀)?\s*(뭐|알려|어떻게|어디|좀|[?？.]|$))/, "이 대학 ")],
    unless(/\d\s*(년|월)|전기|후기|봄|여름|가을|겨울|내년|올해|다음/, (s) => s.replace(new RegExp("(?<![가-힣])입학\\s+원서\\s*접수", "g"), "원서 접수"))
  ];
  var ANY_EN = [
    ...Object.entries({ university: "univer[cs]?i?ty|univer[ie]?s[ie]?ty|unversity", scholarship: "schol[aeo]r?ship|scolarship|scholl?arship", dormitory: "dorm[aei]t[aeo]?ry|domitory", tuition: "tution|tuiton|tuision|tutition", document: "doc[aeu]m[ae]nt|dokument", deadline: "dead ?lin|dead line|dedline", application: "aplication|applicaton|applycation", apply: "aply|aplly", certificate: "certificat|sertificate", registration: "registeration|registretion", interview: "interveiw|intervew", language: "langauge|languge|lenguage" }).map(([to, re]) => [new RegExp(`\\b(?!${to}s?\\b)(?:${re})(?=s?\\b)`, "gi"), (m) => /^[A-Z]/.test(m) ? to[0].toUpperCase() + to.slice(1) : to]),
    // TOPIK에 apply한다는 말은 접수(register)를 가리킨다
    [/\b(apply(?:ing)?|applications?(?: (?:period|deadline|dates?))?)(?: now| online| in time)? (?:for|to) (?=(?:(?:the|a|an|next|coming|\d+\w*|mongolian?|korean?|pbt|ibt) )*topik\b(?! ?(?:level |grade )?\d))/gi, (m, w) => /^appl(y|ying)$/i.test(w) ? "register for " : `${w.replace(/applications?/i, "registration")} for `],
    [/\btopik( test| exam| pbt| ibt)? (?:applications?|apply(?:ing)?)\b(?! (?:fee|form|cost|number))/gi, "topik registration"],
    [/\b(?:is|are) ((?:the |next )*topik)(?: test| exam)? registrations? (?:(?:still|already|now|currently) )*(?:open|closed|over|finished|available|started)\b/gi, "when is $1 registration period"],
    [/\b(?:(?:am i|are we|is it) )?(?:(?:already|too|still|a bit) )*late to apply for (?=(?:(?:an?|the|my|next|this|d-\d(?:-\d)?|student|study|korean?|part-time) )*(?:gks|visas?|arc|residence card|dorm\w*|housing|scholarships?|permits?|permission|jobs?|insurance)\b)/gi, "what is the deadline to apply for "],
    [/\bhow (many|much) (more )?(days?|weeks?|months?|time) ((are |is )?(there )?(left|remain(s|ing)?)|do (i|we) (still )?have( left)?)\b( (for|until|till|before)\b)?/gi, "what is the deadline for"],
    [/\b((am i|are we|is it|it is|it's|is that) ((already|too|still|a bit) )*|(already |too ))late\b(?! ((to|for) (an? |the )?(apply|applying|applications?|admissions?)\b|fee|payment|june|july))( (to|for)\b)?|\b(did|have) (i|we) (already )?miss(ed)?\b( the| my)?/gi, "what is the deadline for"],
    [/\b(?:i|we)(?:['’]ve| have)? (?:just |already |also )?(?:applied|registered|signed up) for ([^.,?!\n]{2,40}?)(?: (?:last|yesterday|today|recently|two|a|three|few|\d+)\b[^.,?!\n]{0,16})?[.,!]*\s+(?:and |but |so |now )?((?:when|how long)\b[^.?!\n]*)/gi, "$2 for $1"],
    [/\b(?:can|could|may) (?:i|we) still (apply|register|sign up) for\b/gi, "what is the deadline to $1 for"],
    [/\b(working |work )?hours? limits?\b|\blimits? (on|for|of) (working |work )?hours?\b/gi, "how many hours work"],
    [/\b((south )?korean? )?(government|national|state)[- ](sponsored |funded )?scholarships?( program(me)?)?\b|\bglobal korea scholarships?( program(me)?)?\b/gi, "gks"],
    [/[^.?!]*\bgks\b[^]*/gi, within(/\b(reject\w*|fail\w*|denied|refused|did ?n.?t (get|pass|make)|not (accepted|selected)|jbnu|jeonbuk|jeonju|wonkwang|dorm\w*|visa)\b/i, (s) => s.replace(/\b(requirements?|eligib\w+|criteria|qualif\w+|conditions?)\b|\bwho can (apply|get)\b|\bhow (do|can|should|to)( (i|we|you))? (apply|get|win|receive)\b/gi, "age limit requirement").replace(/\b(final )?results?\b/gi, "final results date").replace(/\b(what (does|do|is|will)|how much (does|do|is|will))\b(?=[^.?!]{0,24}\b(cover|pay|give|include|provide|gks\s*(scholarship\s*)?(\?|$)))|\bbenefits?\b/gi, "stipend tuition airfare").replace(/\b(?:is|are)\b([^.?!]{0,20})\bstill open\b/gi, (m, name) => `${name.trim()} application deadline`))],
    [/\bwhat (should|do|must|to) (i |we |you )?(do |need to do |have to do )?(first )?(when|after|once|as soon as|upon) (i |we |you )?(arriv\w+|land\w*|get(ting)? (to|in)|com(e|ing) to|enter\w*)( (in|to))?( (south )?korea)?\b/gi, "how do i get a residence card"],
    [/\bhow (do|can|should|to)( (i|we|you))? (apply for|get|obtain) (a |an |the |my )?((korean?|student|study) )?((d-?[24](-\d)?) )?((korean?|student|study) )?visa\b(?! (exten|renew))/gi, (m, a, b, c, d, e, f, g, h, code) => code ? `what documents for ${code} visa` : "where do i apply for visa"],
    [/\b(get|buy|need|have) (a |an |my )?((korean|new|local|prepaid) )?(phone( number| plan)?|sim( card)?|mobile( phone)?)\b(?! (of|for|at)\b)/gi, "sim-card"],
    [new RegExp("\\b(at|in) (a |an |the )?((convenience|grocery|clothing) store|store|restaurant|cafe|coffee shop|shop|supermarket|hotel|bakery)s?\\b(?<=\\b(work\\w*|job)\\b[^]*)", "gi"), " "],
    [new RegExp("\\bwhen (can|may|could) (i|we|he|she|students?|my \\w+) (start )?(working|work|doing|have|get)( (a )?(part-time( (job|work))?|job))?\\b(?<=\\b(work\\w*|job|part-time)\\b)", "gi"), "when can $2 part-time"],
    unless(/\b(how (many|long|much)|hours?|when|graduat\w*|after|d-?10|e-?7)\b/i, (s) => s.replace(/\b(can|may|could|am i allowed to|is it (ok|okay|possible|legal) to) ((i|we|students?|international students?) )?(also )?(legally )?(work|have a (part-time )?job|get a (part-time )?job|do a (part-time )?job)\b/gi, "part-time work permit")),
    [/\b(universit(y|ies)|schools?|colleges?|programs?|courses?)( that (accept|take|allow)\w*)?( students| you| me)? without (a |any )?(topik|korean)\b( (score|test|level))?/gi, "can i apply without a korean test score"],
    [/\b(which|what|any) (universit(y|ies)|schools?|colleges?|programs?|courses?) (is |are |can i |do )?(still )?(open|accepting|taking|apply)\b[^.?!]*/gi, "when is the uni-application period"],
    unless(/scholarship|dorm|housing|tuition|gks/i, (s) => s.replace(/\b(which|what)( is the)? ((best|cheapest|good|top|easiest) )?(universit(y|ies)|schools?|colleges?) (is|are) (the )?(best|cheapest|good|easiest|better)\b|\b(the )?(best|cheapest|easiest|top) (universit(y|ies)|schools?|colleges?)\b/gi, "which university")),
    [/\bhow expensive (is|are)\b/gi, "how much $1"],
    unless(/\b(apartment|rent|flight|ticket|housing off)/i, (s) => s.replace(/\b((is|are|be) )?(the )?((much|a lot|far) )?(cheap(er|est)|(less|more|most|too|very) expensive|pricier)\b/gi, " how much ").replace(/\b(is|are) ([^.?!]{2,40}?) (expensive|pricey)\b/gi, "how much $1 $2")),
    [/\b(cost of living|living (costs?|expenses?)|how much (is|does) it (cost )?to live|costs? to live)\b/gi, "living-cost"],
    [/\bhow much (is|does|are|do) (a |the )?topik( (test|exam))?( cost)?\b|\btopik( (test|exam))? (costs?|price)\b/gi, "how much topik test-fee"],
    [/\b(proof of (funds|finances?)|bank balance|balance|deposit) amount\b/gi, "how much $1"],
    [/\bpay(ing)? (for )?(the |my )?(?=dorm)/gi, " "],
    [/\b(tuition|fee) (discount|reduction|waiver)s?\b/gi, "scholarship"],
    [/\b(when (is|are) (the |my )?)?tuition( fees?)?( payment| payments)?( is| are)? (due( date)?|deadline|period|dates?|schedule)\b/gi, "when do I pay tuition"],
    [/\b(first day of (the )?(class(es)?|school|semester|term)|(start|beginning) of (the )?(semester|term|classes)|(semester|term|school year|classes|class) (starts?|begins?|starting|beginning)( date)?)\b/gi, "classes start"],
    [/\binterview (done|held|conducted|like)\b/gi, "interview"],
    unless(/\bwhen\b/i, (s) => s.replace(/\bvisa (requirements?|eligibility|conditions?|checklist|papers?|paperwork)\b|\bwhat (do|will|would|should) (i|we) need (for|to get) (an? |the |my )?visa\b/gi, "what documents for visa").replace(/\b(requirements?|eligibility) for (an? |the )?(d-?\d(-\d)?) visa\b|\bwhat (do|will|would|should) (i|we) need (for|to get) (an? |the |my )?(d-?\d(-\d)?) visa\b/gi, "what documents for $3$9 visa")),
    [/\bgks\b([^.?!]{0,16}?)\bapplications?( period)? (start|open|begin)(s|ing)?\b/gi, "gks$1application deadline"],
    [/\b(is |are )?(a |the )?topik( (score|level|test|certificate))? (is |are )?(required|needed|necessary|mandatory)\b|\b(what|which) (topik|korean)( language)? (level|score) (is |are )?(required|needed|necessary)\b|\brequires? (a |the )?topik\b/gi, "need korean-level"],
    [/\b(eligibility|(admission|entry|entrance) (requirement|condition|criteria|criterion)s?|requirements? (for|to) (admission|entry|enter|enrol\w*|apply)|(topik|korean( language)?) (requirement|criteria)s?)\b/gi, "need korean-level"],
    [new RegExp("(?<!\\bvisa )\\bpaper ?work\\b", "gi"), "required documents"]
  ];
  var APPLY_EN = [
    [/\b(apply|applying|applications?|admissions?|deadline)\b([^.?!]{0,30}?)\bfor (?:the )?(?:(?:next|this|coming|upcoming) )?(march|june|september|december)\b(?! (?:intake|entry|semester|term|admission|enrol|20\d\d|\d))/gi, "$1$2for $3 intake"],
    [/\b((is it |am i )(too )?|too )late (to|for) (an? |the )?(apply(ing)?|applications?|admissions?)\b|\b(last day|final date|cut-?off)( date)? (to|for) (apply(ing)?|applications?|admissions?)\b|\bapplications? (is |are )?due\b|\bhow late (can|could|may) (i|we) (still )?apply\b/gi, "when is the application deadline"],
    [/\b(costs?|pay|paid|charges?) (to|for|when)( (i|we))? (apply|applying|the application)\b/gi, "apply-fee"],
    [/^[^]+$/, (s) => s.replace(/\bhow (do|can|should|to|must)( (i|we|you|one|students?))? (apply|(submit|send) (my |the |an? )?application)( (online|to|for)\b)?|\bwhere (do|can|should|to)( (i|we|you))? (apply|submit (my |the |an? )?application)|\b(can|may|do|must|should) (i|we) (apply|submit (my |the |an? )?application) (online|in person|by (post|mail|e-?mail))|\bapply (online|in person|by (post|mail|e-?mail))|\bapplication (method|process|procedure|steps?)\b|\bhow (do|can|should|to)( (i|we|you))? (send|submit|mail|deliver) (my |the )?documents?|\b(can|may) (i|we) (e-?mail|scan|post|mail) (my |the )?documents?|\b(can|may) (i|we) (send|submit) (my |the )?documents? (by (post|mail|e-?mail)|online)/gi, " how-to-apply ")],
    unless(new RegExp(`\\b(refund\\w*|fees?|costs?|documents?|certificates?|transcripts?|results?|interviews?|announce\\w*|letter|accept\\w*|change|cancel|withdraw|edit|how-to-apply|apply-fee)\\b`, "i"), (s) => /\b(when|deadline|until|dates?|period|schedule)\b|\b(still|now) (open|apply)\b|\b(apply|open) (now|today|still)\b|\b(applications?|admissions?) (is |are )?(still )?(open|start|begin)/i.test(s) ? s.replace(new RegExp("\\b(?<!when )(can|could|may) (i|we) (still )?apply( now| today)?\\b", "gi"), "when is the uni-application period").replace(new RegExp("\\b(?<!uni-)(submit(ting)? )?(my |the |an? )?(enroll?ment )?(applications?( form)?|(?<!graduate )admissions?|(?<!\\bgraduate )admissions?(?= (period|dates?|schedule|deadline|open|start|begin)))( (period|dates?|schedule|deadline))?\\b|\\bapply(ing)?\\b", "gi"), "uni-application period") : s),
    [/\b(know|hear|find out|learn)\b[^?]{0,20}\b(if|whether) (i|we|he|she|my \w+) (got|get|gets|am|was|were|is) (in|accepted|admitted|selected)\b|\bacceptance (announcement|results?|news)\b|\badmission (announcement|decision)\b|\bhear back\b/gi, "uni-results announced"],
    unless(/\b(visa|kvac|topik|gks|tests?|exams?|medical|health|scores?|practice)\b/i, (s) => s.replace(new RegExp("\\b(?<!uni-)((announce|publish|release) )?((admissions?|final|my|the) )*results?\\b(?<!\\b(match|game|election|search|blood|football|soccer|exam|test) results?)( (are|is|be|get|come|will be) (announced|released|published|out))?", "gi"), "uni-results")),
    [/\bwhat (do|will|would|should) (i|we) need (to apply|for (the |my |an? )?(?=((undergraduate|university|language\w*|institute|course|program) )*(application|admission)s?\b))/gi, "what documents do i need "],
    [new RegExp("\\b(?<!visa [^?]{0,20})(when are (the |my )?)?(documents?|papers?) (are |is )?due( date)?\\b", "gi"), "when is the document deadline"],
    [new RegExp("\\bwhere is (the |this |your |my )?(school|university|campus|institute|it)( located)?\\b(?! of)|\\b(in )?(what|which) (city|town|region|province|area)( of korea)? (is|are) (the |this |your |my )?(school|university|campus|college|institute|it)\\b(?! of)[^?.!]*|(?<=^|: )\\s*location\\b", "gi"), "this university school-location"],
    [/\b(?:in )?(?:what|which) (?:city|town|region|province|area)(?: of korea)? (?:is|are) ([^?.!]+?)(?:\s+(?:located|situated|based|in|at)\b[^?.!]*)?(?=[?.!]|$)/gi, "$1 school-location"],
    [new RegExp("(?<=^|: )\\s*(who|where) (can|should|do) (i|we) (ask|contact|call)\\b", "gi"), "contact"],
    [/^\s*(phone( number)?|contact( (info|information|details|number))?|e-?mail( address)?)\s*[?.]?\s*$/gi, "this university $1"]
  ];
  var KO = {
    stop: /* @__PURE__ */ new Set(["이", "그", "저", "이거", "과정", "대학", "좀", "제가", "저는", "내가", "나는", "저희", "우리", "수", "할", "하는", "되는", "뭐", "무엇", "방법", "다음", "꼭", "지금", "현재", "날짜", "일정", "기간", "기한", "몇", "안내", "정보", "내용", "관련", "설명", "조건", "정도", "보통", "혹시", "제일", "가장", "미리", "먼저", "바로", "따로", "같이", "그냥", "진짜", "정말", "최대", "최소", "올해", "내년", "작년", "이번", "경우", "사람", "가능", "시기", "아들", "딸", "아이", "자녀", "동생", "친구", "엄마", "아빠", "학기", "때", "같은", "자격", "무슨", "어느", "중에", "좀요", "아니", "아니면", "아닌", "근데", "그런데", "그럼", "그러면", "그리고", "만약", "만약에", "얼마나", "오래", "동안", "총", "총액", "합계", "모두", "전부", "전체", "이제", "아직", "이미", "일단", "여기", "거기", "뭐뭐", "전공", "아예", "전혀"]),
    verb: /^(뭐(야|임|니|냐|지|죠|에요)|뭔가|뭔데|내는|가져|가지고|챙겨|챙기|들고|하는|하고|해서|되는|되요|됩|될|보는|보고(?!서)|인가|이에|예요|이예|에요|입니|합니|에서|으로|까지|부터|가고|가서|가도|와도|그래|그러|걸려|걸리|걸릴|기다려|기다리|기다릴|알려|알고|알아|싶|가요|가야|가면|가나|가려|가는|가서|하나요|하려|하러|해야|해도|해요|했|할까|될까|되나|되면|돼|있어|있나|있는|있을|있다|써야|써도|쓰나|주세요|주나|주는|준다|줘|궁금|부탁|가능|언제|며칠|몇|얼마|어디|어떤|어떻|나와|나오|나온|나올|나서|받|봐|보나|보려|볼|보낼|보내|내야|내나|내려|내면|내도|내요|낼|만들|만드|끝나|바꾸|바꿀|바꿔|바뀌|맞는|맞나|올라가|들어가|들어갈|들어갔|살다|살고|떼|때면|뗀|넣|괜찮|모르|것|이내)/,
    soft: /^앱$|^붙음$|^처음$|^\d급$|^(신청|접수|확인|제출|발급|취소|시작|조회|준비|필요|사용|문의|등록|지원|방문|신고)(?=$|하|해|받|되|돼|할|했)|^(한국|몽골|유학|유학생|학생|외국인|국내|학교|울란바토르|외국|해외)$/,
    syn: {
      내는방법: ["온라인으로 접수", "접수 방법은", "온라인 원서", "우편이나 방문으로 내"],
      학교위치: [/^학교: /],
      한국어: ["한국어", "TOPIK"],
      토픽: ["TOPIK"],
      topik: ["TOPIK"],
      급수: ["한국어 성적", "TOPIK"],
      없이: ["없어도", "필수가 아니", "몰라도", "필요한 한국어: "],
      없이도: ["없어도", "필수가 아니", "몰라도", "필요한 한국어: "],
      필요: ["필요", "필수", "없어도"],
      돈: ["잔고", "금액", "돈"],
      빼면: ["유지"],
      빼도: ["유지"],
      인출: ["유지"],
      신고: ["신고", "알리세요"],
      내신: ["성적 평균"],
      평점: ["성적 평균"],
      통장: ["통장", "계좌", "잔고"],
      잔고증명서: ["잔고증명서", "잔고 증명"],
      잔고증명: ["잔고증명서", "잔고 증명"],
      비용: ["비용", "등록금", "수업료"],
      등록금: ["등록금", "수업료", "수강료"],
      학비: ["등록금", "수업료", "수강료"],
      교육비: ["등록금", "수업료", "수강료"],
      수강료: ["수업료", "수강료", "등록금"],
      수업료: ["수업료", "등록금", "수강료"],
      기숙사비: ["기숙사"],
      장학금: ["장학금", "장학생"],
      석사: ["석사", "대학원"],
      박사: ["박사", "대학원"],
      생활비: ["생활비", "학업장려금"],
      졸업증명서: ["졸업(예정)증명서", "졸업증명서", "졸업 서류", /학력 ?인증(?! 안내)/],
      성적증명서: ["성적증명서"],
      성적: [/성적(?!표|증명)/],
      온라인: ["온라인", "화상", "동영상"],
      시간: [/시간(?!제)/],
      한국: [/한국(?!어)/],
      왜: ["때문"],
      성적표: ["성적표", "성적증명서", "성적 발표", "시험 성적", "TOPIK 성적"],
      비자: ["비자", "D-2", "D-4"],
      신청: [/(^|[^리])신청/, "접수"],
      마감: ["마감", "접수", "기한"],
      원서: [/원서(?!를 낸|와 함께)/, "온라인으로 접수", "접수 방법", "우편이나 방문"],
      외국: ["외국에"],
      합격자: ["합격자", "합격 발표"],
      결과: ["결과", "발표", "성적이 나", "심사 기간"],
      개강: ["개강", "수업 시작", "수업은"],
      수업: ["수업 시작", "수업은", "수업을", "개강"],
      대학전형: ["대학 전형"],
      신입생: [/신입(생|학)/],
      알바: ["아르바이트", "시간제", "일할 수"],
      아르바이트: ["아르바이트", "시간제", "일할 수"],
      취직: ["취업", "일자리", "구직"],
      비회원: ["비회원", "회원가입을 하지 않"],
      이메일: ["이메일", "@"],
      연락처: [/\d{3,4}-\d{4}|1345/, "@", "요강 문의처"],
      전화번호: [/\d{3,4}-\d{4}|1345/, "요강 문의처"],
      인터넷: ["온라인"],
      지우: ["지우", "지워", "삭제"],
      삭제: ["삭제", "지우", "지워"],
      저장한: ["저장"],
      자료: ["자료", "데이터"],
      탈퇴: ["계정을 삭제", "계정 삭제", "계정 지우기"],
      대신: ["다른 사람", "대리"],
      대리신청: ["다른 사람", "대리"],
      환불: ["환불", "돌려"],
      복사본: ["사본"],
      나이: ["나이", /세 미만(?!은)/, "이후 출생"],
      붙음: ["합격"],
      다음학기: ["다음 학기", "첫 학기에만", "재학생"],
      예약없이: ["예약 없이"],
      비자센터: ["비자센터", "비자신청센터", "KVAC"],
      울란바토르: ["울란바토르", "몽골"],
      도착: ["도착", "입국"],
      입국: ["입국", "도착"],
      일주일: ["일주일", "한 주", "주당", "주중"],
      도장: ["도장", "허가"],
      유학원: ["유학원", "등록한 업체"],
      브로커: ["유학원", "등록한 업체", "제3자"],
      사기: ["사기", "믿지", "보장할 수 없"]
    },
    // 대학 이름과 「말고」를 읽기 전에 바꿀 말
    early: [...ANY_KO, onUni(OTHER_KO, OWN_KO, /지원(?!금)/, APPLY_KO, [[/합격\s*(여부|통보|통지(?!서)|소식|연락|발표)|(합격|붙었|붙은)(했)?(는지|지)(를|을)?/g, "결과"]]), [/학부모집/g, "학부 모집"], [/(접수|모집|원서)(를|은|는|이|가)?\s*(언제)?(부터)?\s*(시작|열리|열려|열렸|개시)[가-힣]*/g, "접수 언제부터예요"], [new RegExp("(?<!비자[^]*)((다시|또|재차)\\s*(지원|접수|원서\\s*접수)|재지원)(?![^]*비자)", "g"), "접수"], [new RegExp("(?<=[1-9]차)(에|로|도)?\\s*지원", "g"), " 접수"], [/(전북|전주|원광)\s?((?:의|한의|치|치의|약|수의|간호|공|공과|인문|사범|법|농|상|경상|경영|예술|체육|자연과학|사회과학|생활과학|농업생명과학|의과|한의과|치과|수의과)대)(?!학교)/g, "$1대 $2"], [/학부모(님)?\s*(입니다|이에요|예요|인데요?|이고요?|로서)/g, " "], [/학부모/g, "부모"], [/어학\s*(성적|점수|능력|자격|시험)/g, "한국어 $1"], [/수도권\s*(이|은|는)?\s*(아닌|아니|이외|외|밖|말고|빼고|제외)[가-힣]*/g, "비수도권"]],
    phrase: [
      [/(주소|체류지|사는\s*곳)(를|을|이|가|지)?\s*(변경|바꾸|바꿨|바꿀|바뀌|바뀐|바뀔|옮기|옮겼|이전)[가-힣]*|이사(했|하|한|갔|간|가)[^?]{0,40}?신고|여권(번호)?(을|를|이|가)?\s*(새로|바꾸|바꿨|바뀌|바뀐|갱신|재발급|변경)[^?]{0,30}?신고/g, " 변경신고 "],
      [/아직(도)?\s*(원서\s*)?(지원|접수|신청)\s*(할\s?수|가능|돼|되)[^\s]*/g, " 접수 언제까지 "],
      [new RegExp("(?<=GKS[^.?!]{0,60})(비행기\\s?(표|값|티켓)|항공권)|(비행기\\s?(표|값|티켓)|항공권)(?=[^.?!]{0,60}GKS)", "g"), "항공료"],
      [new RegExp("(?<!\\d)(3|6|9|12)월(에|부터)?\\s*((?:(?:한국|유학|어학당|어학연수|학부|대학|대학교|[가-힣]{2,5}대|[가-힣]{2,5}대학교)(?:에|으로|를|을|에서)?\\s*)*)((가고|가려|가면|갈|들어가|들어갈)[가-힣]*(\\s*싶[가-힣]*)?|(시작하|다니)(려[가-힣]*|고\\s*싶[가-힣]*|는(?=\\s*(학기|과정|수업))))", "g"), (m, month, by, names) => ` ${month}월 입학 ${names.replace(/한국(에|으로)?|유학/g, " ")} `],
      [/(\d{1,2})월에\s*(?=입학|개강)/g, "$1월 "],
      [/(20\d\d)년(에|부터)?\s+([^.?!]{0,14}?)\s*(가고|가려|갈|들어가|들어갈|입학하)[가-힣]*(\s*싶[가-힣]*)?/g, " $1년 입학 $3 "],
      [/한국(에서|의)?\s*(공부|유학|대학교?)(에|을|를|로)?\s*(가|들어가|들어갈|입학|다니|하)(려면|려고|기\s*(전|위해)|고\s*싶)[가-힣]*/g, " "],
      [/한국(에|으로)?\s*(유학\s*)?(가려면|갈려면|가려고|가기\s*(전|위해)[가-힣]*|가고\s*싶[가-힣]*)/g, " "],
      [/원서\s*(를\s*)?(낸|내고|내서|접수한|접수하고|넣은|넣고)\s*(나서|난\s*(뒤|후|다음)|뒤|후|다음)?(에|로|부터)?(?=\s.{0,24}(서류|면접|발표|등록금))/g, " "],
      [new RegExp("원서\\s*(접수|낼\\s*때|내는|제출|신청)?\\s*(하는\\s*)?(데\\s*)?(드는\\s*)?(비용|비(?=\\s|$|는|가|를)|돈|수수료|요금)|(?<!(토픽|TOPIK|시험|비자|장학금)\\s*)(지원|접수)\\s*(비용|비(?=\\s|$|는|가|를))", "g"), " 전형료 "],
      [/비밀번호[를을]?\s*(잊|잃|까먹|분실|모르|몰라|기억|찾|바꾸|바꿀)[^\s]*/g, " 비밀번호 재설정 로그인 "],
      [/(유학원|브로커|에이전시|대행사)(?=.{0,40}(달라|맡기라|맡겨야|요구|보내라|보내\s*달|믿|보장))/g, "$1 사기 "],
      [/(통장|계좌)\s*(을|를)?\s*((어떻게|어디서|바로|하나|새로|빨리)\s*)?(개설|만들|만드|열려|열고|열어|틀)[^\s]*|은행\s*(앱|어플)[^\s]*|(어느|어떤|무슨)\s*은행(?!.*(잔고|증명|예치|내역))[^\s]*/g, " 통장개설 "],
      [/(한국\s*)?비자\s*(신청)?\s*센터/g, " KVAC"],
      [/시험.{0,12}(뭐|뭘|무엇|무얼)\s*(를|을)?\s*(가져|챙겨|챙기|들고)/g, "신분증 $&"],
      [/정부\s*초청\s*(외국인\s*)?(유학생\s*|장학생\s*|장학금\s*|장학\s*사업\s*)*(GKS)?/g, "GKS "],
      [/GKS([^.?!]{0,12}?)\s*장학(금|생)/g, "GKS$1"],
      [/날자/g, "날짜"],
      [/등녹/g, "등록"],
      [/비융/g, "비용"],
      [/몇\s*월(에|달)?/g, "언제 "],
      [/몇일/g, "며칠"],
      [/([가-힣])때(?=\s|$|는|에|마다)/g, "$1 때"],
      [/(넣어|묶어|놔|가지고|갖고)\s*(둬|두|놔|놓|있)[^\s]*|안\s*빼고/g, " 유지 "],
      [/(나이|연령)\s*제한/g, "나이"],
      [/(20\d\d)\s*(년|학년도)?\s*1\s*학기/g, "$1년 봄학기 "],
      [/(20\d\d)\s*(년|학년도)?\s*2\s*학기/g, "$1년 가을학기 "],
      [new RegExp("(?<!(전기|후기)\\s*)모집(?=\\s|$|을|은|이|일|기간|시작|마감|언제|하)", "g"), "접수"],
      [/2\s*학기|(다음|둘째)\s*학기/g, "다음학기"],
      [new RegExp("(?<![\\d.~-])[3-8]\\s*학기", "g"), " "],
      [/붙었는데/g, "합격했는데"],
      [/붙었(어요|습니다)?|붙으면|붙은/g, " 붙음 "],
      [/대신(?=.{0,20}(신청|접수|가서|가도|제출|낼|내도))/g, "대리신청"],
      [/합격\s*발표일?/g, "합격 발표"],
      [/(성적|결과)발표/g, "$1 발표"],
      [/(접수|시험|마감|개강|면접|신청)일(?=\s|$|은|이|을|도)/g, "$1 날짜"],
      [/(시험|비자|외국인|원서|서류)(접수|신청|등록)(?=\s|$|은|을|하|일)/g, (m, a, b) => m.startsWith("외국인등록") ? m : `${a} ${b}`],
      [/(유학원|에이전시|대행사|브로커|학원|학교|친구|선배|아는\s*(사람|언니|오빠|형|누나|동생))(에서|가|이|들이|한테)\s+(?=.{4,}(다던데|라던데|다는데|라는데|다고\s*(하|들)|라고\s*(하|들)|대요|래요))/g, " "],
      [/잃어\s*버[^\s]*|분실[^\s]*/g, " 분실 "],
      [/(비자)(가|를|이)?\s*(떨어|탈락|안\s*나왔|못\s*받았)[^\s]*/g, "$1 거절 "],
      [new RegExp("(?<!(면접|시험).{0,16})(뭐|뭘|무엇을?|무얼)\\s*(를|을)?\\s*(가져|가지고|챙겨|챙기|준비해|준비하|들고)(?!.{0,12}(면접|시험))", "g"), "무슨 서류 $4"],
      [/(가족|부모님?|엄마|아빠|남편|아내|배우자|아이|동생)(들)?(도|이랑|랑|하고|과|와|을|를)?\s*(다\s*|모두\s*)?(데리고|데려|동반|(같이|함께)\s*(가|갈|오|올|와|살))[^\s]*/g, " 가족동반 "],
      [/비자\s*(신청|발급|접수|받)[가-힣]*\s*(데|때)?\s*(돈이?|비용이?)?\s*얼마나?\s*(들|내)[가-힣]*/g, "비자 수수료 얼마예요"],
      [/비자\s*(신청|발급|접수)?\s*(하는\s*)?(데\s*)?(드는\s*)?(비용|비(?=\s|$|는|가|를)|수수료|요금|가격|값)/g, "비자 수수료"],
      [/비자가?\s*(나왔는지|나온지|나왔나)/g, "비자 결과 $1"],
      [/(토픽|TOPIK)?\s*몇\s*급[이을은]?(?=\s|$)/gi, " 급수"],
      [/대학\s+전형/g, "대학전형"],
      [/유효\s*기간/g, "유효"],
      [/(한국어|한국말|영어|말|토픽|TOPIK|급)(을|를|은|는|도)?\s*(잘\s*|전혀\s*|하나도\s*|아예\s*)*(못\s*해도|못\s*하는데|못\s*하면|몰라도|모르는데|없어도|없는데)/g, "$1 없이"],
      [/(토픽|TOPIK)(이|은|는|을|를|도)?\s*(성적이?\s*|점수가?\s*)?((꼭|아예|전혀|하나도|아직)\s*)*(?=필요|있어야|없이|없으면|없는|안\s*(봐|보|내))/g, " 급수 "],
      [/믿어도|믿을\s*(만|수)|사기인가|사기예요|사기인지|가짜/g, " 사기 "],
      // 예약: 「이미 예약했는데 가도 돼요?」는 해 둔 예약이 그대로 유효한지, 「비자센터에 그냥 가도 돼요?」는 예약 없이 가도 되는지를 묻는 말이다
      [new RegExp("(?<!KVAC[^?]*)((이미|벌써)\\s*)?예약(을|은|이)?\\s*((이미|벌써)\\s*)?(했는데|했거든[가-힣]*|해\\s?(놨|놓|뒀|두었|둔)[가-힣]*|잡았[가-힣]*|잡아\\s?(놨|놓|뒀|두었|둔)[가-힣]*|한\\s*(거|건|것)[가-힣]*)(?=[^?]{0,24}(가도|가면|되|돼|유효|취소|그대로|괜찮))", "g"), " 해 둔 예약 유효 "],
      [/(출입국[가-힣]*?|KVAC)(에|에는|로|은|는)?\s*(그냥|바로|무작정|당일에?)\s*(가|와|방문)[가-힣]*/g, "$1 예약 없이 "],
      [new RegExp("(?<!KVAC[^?]*)예약(을|은|도)?\\s*(없이도?|안\\s*하고도?|안\\s*해도|하지\\s*않고도?)(?![^?]*KVAC)", "g"), " 예약 예약없이 "],
      [/(방문\s?)?예약(이|을|은|도)?\s*(꼭\s*|반드시\s*)?(필요|필수|해야|잡아야)[가-힣]*(\s*(하|되|돼|해)[가-힣]*)?/g, " $1예약 "],
      // 「한국어 없이」는 한국어를 몰라도 되는지를 묻고, 「잔고증명 없이」나 「면접 없이」는 잔고증명과 면접을 묻는 말이다
      [/(번역|공증|잔고\s*증명서?|잔고|돈)(이|가|은|는|도)?\s*없이도?(?=[\s?.!]|$)/g, "$1 필요 "],
      [new RegExp("(?<=[가-힣A-Z])(?<!(한국어|한국말|영어|말|언어|토픽|TOPIK|급|급수|성적|점수|예약|유학원|에이전시|브로커|업체|상관|관계|문제|빠짐|틀림)(이|가|은|는|을|를|도)?\\s*)\\s*없이도?(?=[\\s?.!]|$)", "g"), " "]
    ],
    asks: [
      { ask: /걸려|걸리|걸릴|기다려|기다리|기다릴/, is: /걸려|걸리|심사 기간은/, must: /걸려|걸리|심사 기간|넘어야|\d{4}-\d{2}-\d{2}/, sure: true },
      { ask: /까지|마감|기한|이내|안에/, is: /까지|안에|마감|기한/, day: true },
      { ask: /나와|나오|나온|나올|받아요|받나요|받을/, is: new RegExp("나와|나오|발표(?!일로부터)|심사 기간은|알려 줘|(?<!깎아 )줘요|받을 수"), says: ["나와", "나오"] },
      { ask: new RegExp("^(?!.*(학부|학위|대학생|D-?2)).*(지\\s*[^\\s]{1,4}\\s*(달|개월|주|일)?\\s*(만에|됐|되|된|지났|밖에|째).*(알바|아르바이트|시간제|일\\s?(할|해|을))|(알바|아르바이트|시간제|(?<![가-힣\\d])일)(은|는|을|를)?\\s*언제부터|언제부터\\s*(알바|아르바이트|시간제|일(을|할|해)))"), all: true, is: /개월이 지나야/, must: /개월이 지나야/ },
      { ask: /(온|왔|입국한?|도착한?)\s*지\s*[^\s]{1,4}\s*(달|개월|주|일)?\s*(됐|되|된|지났|밖에|째)/, all: true, is: /개월이 지나야|\d+일(까지| 안)/ },
      { ask: /언제|며칠|날짜|일정|기간|부터|[가-힣]일$/, is: /\d\s?월|\d\s?일|\d{4}-\d{2}(?!-\d\d 판)|개월이 지나야|\d\s?개월 안에 발급/, day: true },
      { ask: new RegExp("(?<!(기간|시간|길이)(이|은|는|가)?\\s*)얼마(?!나?\\s*(더\\s*)?(걸|기다|오래|자주|있을|머|동안|전))|몇 ?원|(응시료|수수료|전형료|요금|가격|비용)$"), coin: true, is: /\d원|\d[만억] ?원|무료|알 수 없|(장학금|등록금|수업료|기숙사비?|비용|수수료|전형료|보험료)[^.]{0,14}없어요/, must: /\d원|\d[만억] ?원|\d ?%(를)? (깎|감면|할인)|무료|알 수 없|적지 않|(장학금|등록금|수업료|기숙사비?|비용|수수료|전형료|보험료)[^.]{0,14}없어요/ },
      { ask: /금액/, is: /\d원|\d[만억] ?원/ },
      { ask: /몇\s?시(?!간)|(영업|운영|근무|상담|업무|여는)\s?시간/, is: /\d{1,2}:\d{2}|\d+시(?!간)/, must: /\d{1,2}:\d{2}|\d+시(?!간)/ },
      { ask: /몇\s*시간|\d\s?시간|시간\s*(제한|한도)|(알바|아르바이트|일하는|일할 수 있는)\s*시간(?!제)|(최대|주당|한\s*주|일주일).{0,5}시간/, is: /\d+\s?시간/, must: /\d+\s?시간/ },
      { ask: /며칠\s*(안|이내|동안|내로)/, is: /\d+일|\d+\s?개월 안|닷새|하루/, must: /\d+일|\d+\s?개월 안|닷새|하루/ },
      { ask: /얼마나?\s*(더\s*)?(오래|있을|머|동안)|몇\s*(년|개월|달|주)/, is: /\d+\s?(년|개월|달|주|시간)(?!\s?\d)|\d+일 (안|이상|동안|이내|넘게)/ },
      { ask: /어디|곳/, aim: true, is: /에서만|[^월]에서 .{0,14}(접수|신청|받|구|내|이체|볼|봐|발급)|누리집|KVAC(에|로)|관서|창구|topik\.mn|@|병원|보낼 곳|구하는 곳|온라인으로|우편|방문(과|으로)|대학에 내/ },
      { ask: /필요|급수|조건|자격/, is: /필요|필수|없어도|이상|미만|조건은 없|받아야/ },
      { ask: /조건|자격/, is: /조건|기준: / },
      { ask: /어떻게|방법|하려면/, way: true, is: /직접|온라인|방문|이메일로|누리집|통해|로그인|누르|눌러|올려|올린|동영상|전화|없이/ }
    ],
    event: /접수|시험|발표|개강|면접/,
    eventEnd: /(접수|시험|발표|개강|면접)(은|는|이|요|일|날)*$/,
    vital: /^(분실|재발급|가족동반|병원비?|약국|환불|삭제|탈퇴|대리신청|차이|다른점|유심|휴대폰|핸드폰|원룸|월세|전세|자취방?|운전면허|면허증?|택시|버스|지하철|택배|와이파이|환전|송금|감기|치과|수술|중고|이사|거절|거부|불허|반려|통장개설|분할납부|구급차|경찰서?|영주권?|귀화|지역특화[가-힣]*|변경신고)$/,
    dateRule: /^날짜 조건: /,
    monthly: new RegExp("(?<!\\d)\\d{1,2}월(?!\\s*입학)"),
    past: /(이었|였|지났)어요/,
    done: /끝났어요/,
    blank: /알 수 없/,
    none: /급수 장학금이 없어요|장학금은 요강에 없어요/,
    trim(w) {
      const cut = (s, re) => s.replace(re, (m) => m.length === 1 && s.length < 3 && !Object.hasOwn(KO.syn, s.slice(0, -1)) ? m : "");
      w = cut(w, /(하려면|하려고|하러|하고|해서|하면|해야|어야|아야|하나요|되나요|있나요|인가요|해요|돼요|봐요|내요|나요|어요|아요|에요|예요|으면|면)$/);
      return cut(w, /(에서는|에서|으로는|으로|에게|까지|부터|이랑|은|는|이|가|을|를|에|의|로|와|과|도|만|랑)$/) || w;
    },
    stem: (w) => w.length === 2 && /[은는이가을를에의도만과와로]$/.test(w) ? w[0] : "",
    // 「딸이」의 「딸」
    noun: /^([가-힣]{2,}?)(하|해|했|할|한|되|돼|됐|된|될|받|시켜)/,
    entity: /^(kvac|하이코리아|비자센터|gks|topik|토픽|[c-h]-?\d+|uway|사기|브로커|유학원|지우|삭제|탈퇴|환불|대리신청)$/i,
    scam: " 사기 주의",
    loose: /.{2,}(요|까|죠|데|서|고|면|자|(하|되|있|없|려|가|오|보|주|쓰|내|던)(는|은)|던|냐고|래요|다고|라고|해도|지만|거나|다가|도록|네|면서|때|한지|는지)$/,
    count: /^\d+[.\d]*(%|점|살|년|월|일|명|번|시간|개월|학년|만원|원|주)/,
    least: (n) => Math.max(2, Math.ceil(n / 2)),
    fresh: /신입(생|학)/g,
    branch: /^(한국어)?학당$|^학부|^신입학?$|^신입생$|^어학$|^어학당$|^(한국)?어학?연수$|^한국어연수|^석사$|^박사$/,
    lang: /어학|학당|연수(?!비)|교육센터|한국어(만|를|을|부터)?\s*(배우(러|려|고\s*싶)|공부(하러|하려|하고\s*싶))|한국어\s*(과정|코스|프로그램)|한국어를?\s*배우는\s*(과정|곳|데)|(언어|한국어)\s*교육원/,
    course: /한국어(만|를|을|부터)?\s*(배우(러|려|고)|공부(하러|하려|하고\s*싶))[가-힣]*|한국어\s*(과정|코스|프로그램)|한국어를?\s*배우는\s*(과정|곳|데)|(언어|한국어)\s*교육원/g,
    ug: /학부|신입|대학교? (입학|졸업)/,
    degreeOnly: /학부|대학교? (입학|졸업)/,
    gr: /대학원|석사|박사/,
    missing: /대학원|석사|박사/,
    track: /편입|교환\s?학생/,
    campus: /모집|입학|원서|학비|등록금|기숙사|장학금|면접/,
    failed: /떨어졌|떨어져서|불합격|탈락/,
    since: /왔|입국했|다녔|졸업했|시작했/,
    did: /(연장|변경)\s?했|바꿨/,
    gks: /GKS|정부\s?초청/i,
    d2: /D-?2(?!\d|-[5-9])|유학\s?비자|학부|대학원|석사|박사/i,
    d4: /D-?4(?!\d|-[2-9])|어학|학당|연수(?!비)|한국어\s*(과정|코스|프로그램)/i,
    not: () => /[^\s]+\s*(말고|아니고|아니라|아닌|빼고|제외하고)/,
    left: (k) => new RegExp(`(?:${k})[^.?!\\n]{0,18}?(?:대신|안\\s*가|못\\s*가|떨어|탈락|불합격|마치|마쳤|끝나|끝내|끝냈|졸업(?!\\s*(?:증명|예정|장|식))|수료(?!증)|다니|다녀|다녔|놓치|놓쳐|놓쳤|포기|그만)[^\\s.?!]*\\s+(?=[^.?!\\n]*(?:${k}))`, "g"),
    self: /이\s*(과정|대학|학교)|여기/,
    retry: /다시|재지원|재도전|또\s/,
    selfUni: new RegExp("(?<![가-힣])(이\\s*(대학|학교)|여기)"),
    across: /(과정|대학|학교|곳|데|어학당)(은|이|가|도|들)?\s*(있|어디|뭐|몇)|어느\s*(과정|대학|학교|곳|쪽|데|어학당)|어떤\s*(과정|대학|학교)|어디가/,
    uni: new RegExp(`(?:(?:${UNI_KO}|(?<![가-힣])(?:전북|전주|원광)(?!대|지역|지방|소재|시내|도내|근처)[가-힣]{1,6})\\s?대(?:학교?)?|(?<![가-힣])[고연이홍건외성]대)(?=$|[^가-힣]|은|는|이|가|을|를|에|의|도|만|과|와|랑|나|입학|어학|한국어|학부|신입|국제|기숙|등록|장학|원서|접수|합격|면접|서류|비자|전화|외국|대학원|석사|박사)|[가-힣]{2,}대학교|카이스트|포스텍|유니스트|지스트|한예종`, "g"),
    notUni: /^(몽골|울란바토르)|^(한국|외국|해외|국립|사립|공립|지방|일반|전문|종합|명문|유명|거점|수도권|여자|년제|우리|저희|다른|같은|어느|어떤|무슨|모든|좋은|원하는|지원한|합격한|목표|희망|인증|우수|협약)+대학교?$/,
    place: new RegExp("(서울|인천|경기도?|(?<!비\\s?)수도권(?!\\s*(밖|외))|부산|대구|대전|광주|울산|제주도?|강원도?|충청도?|경상도?)[가-힣]{0,2}\\s*(있는\\s*)?((국립|사립|좋은|유명한|4년제)\\s*)?(대학(?!로)|어학당|학교)"),
    // 비자: 물은 비자가 D-2, D-4가 아닌가(code, otherVisa), 한국 안에서 하는 연장(extend)이나 변경(change)인가. 몽골 비자센터의 신규 신청(abroad)과 섞이면 안 된다
    code: new RegExp("(?<![A-Za-z])([C-H])-?(\\d{1,2}(?!\\d)(?:(?:(?<=D-?4)-[2-9]|(?<=D-?2)-[5-9])(?!\\d))?)", "gi"),
    otherVisa: /관광\s*비자|단기\s*방문|방문\s*비자|부모님?.{0,4}(방문|초청)|가족.{0,3}(초청|동반)|동반\s*비자|배우자|결혼\s*비자|취업\s*비자|초청\s*비자|워킹\s*홀리데이/,
    series: /F 계열/,
    extend: /연장|갱신|체류\s?기간.{0,6}(늘|더)/,
    change: /(체류\s?자격|비자|D-?\d+).{0,14}(변경|전환|바꾸|바꿔|바꿀)/i,
    abroad: /KVAC|비자센터|비자신청센터|몽골에서(?!\s*(왔|온|오|살다))/i,
    balance: /잔고|통장|예치|재정/,
    // 급수: 「TOPIK 4급 이상 기준」 줄은 물은 급수가 채우는 것 가운데 가장 높은 것이 그 학생의 값이다. 급수가 없으면 「모든 신입생 기준」 줄이다
    atLeast: /TOPIK (\d)급 이상 기준|(모든) 신입생 기준/,
    grade: new RegExp("(?<![\\d.~-])([1-6])\\s?급", "g"),
    notGrade: new RegExp("(토픽|TOPIK)?\\s*(?<![\\d.~-])[1-6]\\s?급(까지)?(은|는|을|를|이|가|도|에|에서)?\\s*(떨어|탈락|불합격|실패|못|안\\s*(되|돼|나왔|나와))[^\\s]*(\\s*(땄|따|했|하|봤)[^\\s]*)?", "g"),
    aimGrade: new RegExp("(?<![\\d.~-])[1-6]\\s?급(을|를)?\\s*(준비|공부|목표|도전)[^\\s]*", "g"),
    wasGrade: new RegExp("(?<![\\d.~-])[1-6]\\s?급\\s*(보다|에서|이었|였|인데|이지만|있는데|있지만|[은이도]\\s*안)", "g"),
    noGrade: /(토픽|TOPIK|급수|한국어\s?성적)(이|가|은|도)?\s*(없|아직)[^\s]*/i,
    scholar: /장학/,
    gradeWord: /^\d급$/,
    // 조건 갈래. is는 값마다 [물음에서 읽는 식, 줄에서 읽는 식], ask와 line은 숫자가 값인 갈래, when은 그 조건을 볼 물음, keep은 주제에서도 빼지 않는 갈래, after는 뺄 때 함께 빼는 뒷말이다
    after: "(?:학과|학부|대학교?|대|과|계열|전공|학기|기|차|에|은|는|의|에서|까지|부터|로|도|만|이|가|당|마다)*",
    conds: {
      round: { ask: new RegExp("(?<![\\d.])([1-9])\\s?차(?!이|량|례)", "g"), line: new RegExp("(?<![\\d.])([1-9])차", "g") },
      topik: { ask: new RegExp("(1\\d\\d|\\d\\d(?=\\s?회.{0,12}IBT)|(?<=IBT\\s*(?:시험\\s*)?(?:제\\s*)?)\\d\\d)\\s?회", "g"), line: /(1\d\d|\d\d)회/g, range: /(\d{2,3})회부터 제?(\d{2,3})회까지/g },
      term: { when: /얼마|비용|금액|등록금|수업료|수강료|학비|기숙사|\d원|돈/, is: { half: [/(한|첫|매|1)\s?학기|학기\s?(당|마다|별)/, /(한|첫|다음|1) ?학기(에|\(\d+주\))? ?(약 )?\d[\d,]*만? ?원/], year: [new RegExp("한\\s?해|연간|매년|일\\s?년|(?<!\\d)1\\s?년"), /^한 해 /] } },
      field: { when: /등록금|학비|수업료|수강료|비용|얼마|장학/, is: {
        eng: [/공대|공학|공과|이공계|컴퓨터|소프트웨어|전자(?=과|공)|기계(?=과|공)|건축|토목|화공/, /공학|공과대학|소프트웨어/],
        art: [new RegExp("예대|예술|미술|음악|(?<![가-힣])(음대|미대)|디자인|예능|무용"), /예술|예능|디자인/],
        sport: [/체대|체육|스포츠|태권도/, /체육/],
        tour: [/(관광|호텔)\s?(경영|관광|학|과|계열|대(?!사))/, /관광/],
        med: [new RegExp("의과학|간호|(?<![가-힣])(의대|약대|치대)|의예|약학|한의"), /의과학/],
        etc: [new RegExp("(?<![가-힣])(?!(입|유|어|방|개|휴|복|재|편입|진)학과)(?!(어느|무슨|어떤|모든|다른|같은|여러|희망|지원|관련|인기|이)\\s?(학과|전공|계열))[가-힣]{1,12}(학과|계열|전공|생명과학대학)(?!별)|(?<![가-힣])(수의|농|자연|사범|법|생활과학|농업생명과학)대(학)?(?!교|원|사)"), /$^/],
        human: [new RegExp("인문|국문(?=과|학)|영문(?=과|학)|사회(과학|복지|계열)|(?<!(관광|호텔)\\s?)경영|경상(?=대학|계열)|경제(?=학|과)|무역(?=학|과)|행정(?=학|과)|회계"), /인문|사회|경영|경상/]
      } },
      area: { when: /잔고|통장|은행|재정|예치|돈|금액|비자|얼마/, is: { local: [/비\s?수도권|수도권\s*(밖|외)|지방/], metro: [new RegExp("(?<!비\\s?)수도권(?!\\s*(밖|외))|서울|인천|경기도?")] } },
      intake: { is: { spring: [/봄|3월(에)?\s*(신?학기|입학|개강|모집)|전기\s*(모집|입학|전형)/, /봄학기|3월 입학/], summer: [/여름\s*학기|6월(에)?\s*(신?학기|입학|개강|모집)/, /여름학기/], fall: [/가을|9월(에)?\s*(신?학기|입학|개강|모집)|후기\s*(모집|입학|전형)/, /가을학기|9월 입학/], winter: [/겨울\s*학기|12월(에)?\s*(신?학기|입학|개강|모집)/, /겨울학기/] } },
      who: { keep: true, is: { lang: [/어학당|어학\s?연수|어학원|D-?4(?!\d)/i, new RegExp("(?<!유학생(과|이나|,)\\s?)어학연수생")], degree: [/학부|학위|대학생|대학교?에?\s*(다니|재학)|D-?2(?!\d)/i, /학위과정 학생/] } },
      entry: { keep: true, ask: new RegExp("(20\\d\\d)\\s*(?:년|학년도)?\\s*(?:\\d{1,2}월\\s*)?(?=봄|가을|여름|겨울|전기|후기|신?입학|학기|입시|학년도)|(?<!(?:토픽|topik|시험|gks|장학)[^.?!]{0,12})(20\\d\\d)\\s*년도?(?:에|에는)?\\s*(?=원서|접수|지원|모집|합격|등록금)", "gi"), line: /$^/g },
      year: { keep: true, ask: /(20\d\d)/g, line: /(20\d\d)년/g },
      country: { keep: true, when: /토픽|TOPIK|시험|\d회/i, is: { kr: [/한국에\s*(와\s*)?(있(어|습|는데|고|지만|음)|살(고|아)|사는데|거주|체류)|한국에서.{0,10}(다니|다녀|재학|공부(하고|해요))|한국에서\s*(보|봐|볼|본|시험|응시)|한국(에서(?!\s*(공부|유학|대학|배우|한국어|일하|살|취업|알바|생활))|\s?국내)[^.?!]{0,14}(토픽|TOPIK|시험|접수|신청|\d회)|한국(?!어)\s*(토픽|TOPIK|시험|접수|\d회)|국내.{0,6}(토픽|TOPIK|시험|접수)/i, /한국(?!어)|국내/], mn: [/몽골(에서|의)?.{0,14}(토픽|TOPIK|시험|접수|신청|\d회)|몽골에서\s*(보|봐|볼|본|시험|응시)|(토픽|TOPIK).{0,12}몽골/i, /몽골/] } }
    },
    scope: [[/· 장학금$/, /장학|감면|면제|할인|깎|혜택|전액|공짜|무료|지원금/], [/GKS/, /GKS|장학|정부/i], [/^한국에서 보는/, /한국|국내|110/], [/면제 계획/, /면제|4급/], [/F 계열|사증발급인정서/, /F-?\d|F 계열|인정서|결혼/], [/구직\(D-10\)/, /구직|D-?10|졸업|일자리|취업/]],
    papers: /서류|증명|여권|사본|원본|사진|신청서|번역|공증|아포스티유|진단서|통장|잔고|예치|소개서|계획서|추천서|가족|확인서|내요|내야|내나|내면|제출/,
    words: ["언제", "얼마", "얼마나", "어디", "며칠", "무슨", "무엇", "어떻게", "조건", "필요", "가능", "서류", "까지", "부터", "한국", "몽골", "유학생", "학부", "어학당", "원서", "접수", "신청", "합격", "발표", "날짜", "일정"],
    act: /^(접수|발표|결과|면접|개강|성적)$/,
    exam: /^시험$/,
    degree: /^(학부|대학원|석사|박사)$/,
    docs: /서류|준비물|준비할 것|챙길 것/,
    which: /무슨|무엇|뭐|뭘|어떤|목록/,
    whole: /^((유학|입학|어학|연수)?(비자|서류)|입학|원서|지원|모집|유학|필요한?|제출|신청|접수|목록|어학연수|KVAC|비자센터|D-?[24].*)$/i,
    forVisa: /비자|D-?[24](?!\d)|KVAC/i,
    intake: /원서 접수: \d/,
    paperDue: /서류.{0,14}(기한|마감).{0,40}: \d{4}/,
    paperIn: /서류\s*(접수|제출|도착)/,
    taking: /^(접수|원서)$/,
    opens: /원서|접수|모집|지원|신청|입학(?!\s?허가)|마감/,
    who: "해당자: ",
    group: (s) => s.replace(/내요\.$/, "내는 서류"),
    someone: (s) => `${s} 내는 서류`,
    again: "확인한 지 90일이 지나 다시 확인하고 있는 서류",
    list: "서류 신청 지원 접수 준비 제출 필요 서류 목록",
    canI: /(접수|시험|면접|발표|개강)(이|을|도)?\s*(되|돼|해도|안\s*(하|해|봐)|있|없|못)/,
    age: /^나이$/,
    fraud: /^사기$/,
    make: /만들|만드|발급|재발급|신청|처음|외국인\s*등록(?!증)|등록증\s*(서류|하려)/,
    far: /^(비자|사증|kvac|비자센터|체류.*|연장|외국인등록증?|등록증|토픽|topik|기숙사비?|생활관비?|.*장학금?|gks|알바|아르바이트|시간제|취업|구직|일자리|인턴|.*보험료?|통장.*|계좌|여권|휴학|복학|자퇴|편입|교환학생|대학원|석사|박사|유심|휴대폰)$/i,
    own: /원서|입학|모집|등록금|학비|수업료|수강료|전형료|합격\s*발표/,
    copy: /사본/,
    copied: /(외국인등록증|여권)\s*(앞뒤\s*)?사본/,
    versus: /^(중에서?|둘|둘중에?|어디|어디가|어디로|어느|어떤|쪽이?|데가?|곳이?|더|제일|가장|좋[가-힣]*|나을[가-힣]*|나아[가-힣]*|나은[가-힣]*|낫[가-힣]*|괜찮[가-힣]*|추천[가-힣]*|비교[가-힣]*|고민[가-힣]*|차이[가-힣]*|달라[가-힣]*|다른[가-힣]*|뭐가|뭐를|갈까요?|갈지|가는|가면|선택[가-힣]*|골라[가-힣]*|고를[가-힣]*|아니면|또는|이랑|랑|하고|어때요?|어떤가요|소개[가-힣]*)$/,
    opening: /안녕|유학|한국|대학|공부|앱|도와|도움|부터|처음|시작|막막|모르겠|할\s*수/,
    opener: /^(안녕|안녕하세요|저|저[는도]|나|나[는도]|제가|우리|아들|딸|아이|동생|학생|고등학생|고[1-3](인데)?|몽골|몽골인(데)?|사람|한국|한국(에서|에|으로|의)|유학(을|은|이|도)?|유학생|대학교?(에|를|을|로|도)?|공부(를|는|하러|하고|하려면|하려고|할래요)?|[가하오]고|다니고|들어가고|싶[가-힣]*|[가하]려(면|고|는데)?|들어가려(면|고)?|갈려면|갈래요?|가요?|가나요|들어가요|들어가나요|갈|할|수|있[가-힣]*|어떻게|[뭐무엇]+부터|뭐|뭘|무엇(을|이)?|뭐(가|예요|에요|야)|어디서?부터|먼저|처음(이에요|인데|이라|이라서|으로)?|시작[가-힣]*|준비(를|는|해요?|해야|하나요|할까요|하고|하는)?|필요(한|해요?|한가요|하나요)|해요?|하나요|해야|하면|하죠|할까요|할지|[돼되]요?|되나요|될까요|방법(이|은|을)?|조건(이|은)?|알려|알려줘요?|주세요|줘요?|궁금해요|도와[가-힣]*|도움|줄|해줄|좀|이|앱|앱은|이앱|모르겠어요|잘|그런데|근데|것|게|거|처음부터|막막해요)$/,
    tuition: "등록금",
    place0: /^(한국|유학|공부|추천(?!서|인)[가-힣]*)$/,
    anyCourse: /(어떤|어느|무슨|대학|학교|과정).{0,8}(있|알려|추천|다뤄|나와)|추천|유학.{0,8}(가고|하고)\s*싶/,
    span: /몇\s*(개월|달|주|년|학기)|기간|얼마나\s*(오래|길|걸|돼|되)/,
    selfWord: "이 과정",
    masked: "[가린 번호]",
    name: /^서류: /,
    avg: 45,
    gap: 6,
    visa: "비자",
    contact: /(전화|연락처|문의처|이메일|메일)(\s*(번호|주소))?(은|는|이|가|을|를|도|좀)?\s*(뭐|무엇|몇|알려|알고|어디|어떻|주세|있|찾|궁금|$)|문의.{0,4}(어디|어떻|누구)/,
    office: /^(?!.*GKS).*(입학|원서|국제|모집|행정실|기숙사|생활관|장학|등록금|학비)/,
    reach: ["문의처:"],
    mail: new RegExp("(보낼|보내는|부칠|부치는|제출할|우편)\\s*(주소|곳|데)|(?<!메일\\s*)주소(는|가|를|좀)?\\s*(알려|뭐|무엇|어디|어떻|있|$)|어디로\\s*(보내|부치|부쳐)|주소.{0,14}(보내|부치|부쳐|제출)|(보내|부치|부쳐|제출).{0,14}주소"),
    sendTo: ["서류 보낼 곳:"],
    tail: " · "
  };
  var EN = {
    en: true,
    dateRule: /^date rule: /,
    stop: /* @__PURE__ */ new Set([
      "the",
      "a",
      "an",
      "wait",
      "waiting",
      "is",
      "are",
      "am",
      "was",
      "were",
      "do",
      "does",
      "did",
      "i",
      "my",
      "me",
      "to",
      "of",
      "for",
      "in",
      "on",
      "at",
      "how",
      "what",
      "when",
      "where",
      "which",
      "who",
      "can",
      "could",
      "need",
      "needs",
      "this",
      "that",
      "it",
      "its",
      "with",
      "and",
      "or",
      "be",
      "have",
      "has",
      "much",
      "many",
      "about",
      "should",
      "there",
      "any",
      "will",
      "would",
      "if",
      "from",
      "by",
      "as",
      "get",
      "getting",
      "your",
      "you",
      "program",
      "programme",
      "course",
      "school",
      "university",
      "uni",
      "college",
      "please",
      "national",
      "take",
      "taking",
      "come",
      "comes",
      "out",
      "go",
      "make",
      "find",
      "know",
      "want",
      "wants",
      "send",
      "next",
      "long",
      "date",
      "dates",
      "period",
      "open",
      "trust",
      "announced",
      "must",
      "not",
      "son",
      "daughter",
      "child",
      "someone",
      "enter",
      "new",
      "one",
      "two",
      "last",
      "first",
      "time",
      "year",
      "years",
      "month",
      "months",
      "ago",
      "before",
      "after",
      "during",
      "right",
      "away",
      "just",
      "still",
      "also",
      "so",
      "he",
      "she",
      "they",
      "their",
      "our",
      "we",
      "us",
      "into",
      "up",
      "happens",
      "give",
      "having",
      "be",
      "fall",
      "spring",
      "accepted",
      "got",
      "lives",
      "live",
      "keep",
      "him",
      "his",
      "her",
      "them",
      "recent",
      "already",
      "some",
      "every",
      "all",
      "most",
      "best",
      "cheap",
      "hard",
      "like",
      "days",
      "weeks",
      "hours",
      "use",
      "using",
      "monthly",
      "max",
      "maximum",
      "total",
      "limit",
      "why",
      "again",
      "but",
      "dont",
      "don't",
      "wonder",
      "idea",
      "sure",
      "ask",
      "asks",
      "asked",
      "hi",
      "hello",
      "hey",
      "dear",
      "sir",
      "pls",
      "plz",
      "thanks",
      "thank",
      "info",
      "information",
      "details",
      "tell",
      "told",
      "said",
      "say",
      "says",
      "heard",
      "true",
      "same",
      "correct",
      "possible",
      "allowed",
      "able",
      "late",
      "left",
      "let",
      "help",
      "really",
      "okay",
      "ok"
    ]),
    verb: /^(ca|could|do|does|did|has|have|had|is|are|was|were|wo|would|should|must|need)n't$|^cannot$|^(i|you|we|they|he|she|it|that|there)'(m|ve|ll|d|re)$/,
    soft: /^(apply|application|check|submit|register|registration|issue|start|cancel|contact|app|outside|deadline|requirement|require|required|korea|mongolia|mongolian|student|study|international|abroad|visit|ulaanbaatar|level-\d)$/,
    syn: {
      job: ["job", /\bwork(s|ing)?\b/],
      korean: ["korean", "topik"],
      topik: ["topik"],
      level: ["topik", "level"],
      "korean-level": ["topik", "korean test score"],
      cost: ["tuition", "fee", /₩\s?\d/],
      costs: ["tuition", "fee", /₩\s?\d/],
      price: ["tuition", "fee", /₩\s?\d/],
      money: ["balance", "proof of funds", /₩\s?\d/],
      fee: ["fee", "tuition"],
      fees: ["fee", "tuition"],
      "apply-fee": ["application fee", /\bthe (application .{0,14})?fee (is|of) ₩/],
      "test-fee": ["test fee", "exam fee"],
      "service-fee": [/visa (and service )?fees?/, "service fee"],
      pay: ["tuition", "fee", /₩\s?\d/],
      tuition: ["tuition"],
      visa: ["visa", "d-2", "d-4"],
      deadline: ["deadline", "until", "closed", "within", "must arrive", / due: \d/, /took applications/, /\d{4}-\d{2}-\d{2} to \d/, new RegExp(`\\b${MONTH} \\d+ to `)],
      diploma: ["diploma", "graduation"],
      "graduation-certificate": ["graduation certificate", "graduation documents", "diploma"],
      graduation: ["graduation"],
      transcript: ["transcript"],
      bank: ["bank", "balance", "proof of funds"],
      account: ["account", "balance"],
      balance: ["balance", "proof of funds"],
      exam: ["test", "exam"],
      test: ["test", "exam"],
      ulaanbaatar: ["ulaanbaatar", "mongolia"],
      without: ["not required", "without", "korean needed: "],
      required: ["required", "must"],
      abroad: ["abroad", "overseas", "outside korea"],
      phone: ["phone"],
      "phone-number": [/\d{3,4}-\d{4}|\b1345\b/],
      "email-address": ["@"],
      scam: ["scam", "guarantee"],
      legitimate: ["scam", "legitimate"],
      legit: ["scam"],
      fake: ["scam", "false"],
      guaranteed: ["guarantee", "promise"],
      agency: ["agency", "agencies"],
      agent: ["agency", "agencies"],
      broker: ["agency", "agencies"],
      foreigner: ["foreigner", "foreign resident"],
      semester: ["semester", "term", "classes start"],
      apply: [/appl(y|ication)/],
      application: [/appl(y|ication)/],
      dormitory: ["dorm"],
      dorm: ["dorm"],
      housing: ["dorm", "housing"],
      doc: ["document"],
      "university-track": ["university track"],
      delete: ["delet", "erase"],
      admission: ["admission", "admitted", "applying"],
      registration: [/\bregist(er|ration)/],
      register: [/\bregist(er|ration)/],
      work: [/\bwork(s|ing)?\b/, "job"],
      scholarship: ["scholar"],
      age: [/under \d\d(?!:)/, "born on"],
      gpa: ["gpa", "grades", "average of"],
      relationship: ["relationship", "family relation"],
      bring: ["bring", /\bids?\b/],
      allowance: ["stipend", "allowance"],
      "admission-letter": ["admission letter", "certificate of admission"],
      login: ["sign in", "signing in", "sign-in"],
      forgot: ["recovery", "reset", "forgot"],
      freeze: [/keep the (same )?amount/],
      frozen: [/keep the (same )?amount/],
      hold: [/keep the (same )?amount/],
      book: [/\bbook(ing|ed)?s?\b/, "appointment"],
      appointment: [/\bbook(ing|ed)?s?\b/, "appointment"],
      permission: ["permission", "permit"],
      arc: [/\barc\b/, "residence card"],
      withdraw: ["stay in", "keep", "held"],
      report: ["report", "tell the embassy", "contact the embassy"],
      proxy: ["agency", "applying for you"],
      "next-semester": ["next semester", "entry semester", "current students"],
      graduated: [new RegExp("(?<!under)graduat")],
      graduate: [new RegExp("(?<!under)graduat")],
      graduating: [new RegExp("(?<!under)graduat")],
      master: ["master", new RegExp("(?<!under)graduate (scholar|guideline|program|school|student)")],
      mongolian: ["mongolia"],
      online: ["online", "video"],
      "how-to-apply": ["apply online", "ways to submit", "by post or in person"],
      "uni-results": [/^results: /, /\bresults \d{4}/],
      "school-location": [/^school: /],
      "living-cost": ["living costs"],
      "uni-application": ["apply online", "ways to submit", "by post or in person", /round \d (applications|runs)/, /^applications?:/, /\bapplications (for|opened)/],
      "part-time": ["part-time", "may work", "can work"],
      ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`level-${n}`, [new RegExp(`level ${n}\\b`)]]))
    },
    early: [...ANY_EN, onUni(OTHER_EN, OWN_EN, /$^/, APPLY_EN, []), [/\buniv\b\.?/gi, "university"], [/\b(outside( of)?|not (in|at)|other than|except( for)?) (the )?(seoul|capital|metropolitan)( (metropolitan )?(area|region|city))?\b/gi, "non-capital area"]],
    phrase: [
      [/\bvisa( application| issuance| processing)? (fees?|costs?|price)\b/gi, "visa service-fee"],
      [/\bhow much (do|does|is|are|will)\b(.{0,20}?)\bvisa (cost|charge)s?\b/gi, "how much $2 visa service-fee"],
      [/\b(chang(e|ed|ing) (of |my |the )?address|address change|new address|(moved|moving) (house|home|out|to (a |my )?(new|another|different)))\b|\b(new|renewed|changed) (my )?passport\b[^?]{0,40}?\b(report|notify)\b/gi, " change-report "],
      [/\b(can|could|may) i still apply( (to|for|at)\b)?/gi, " can i application deadline "],
      [new RegExp("(?<=\\bgks\\b[^.?!]{0,60})\\b(flight|plane|air) ?(tickets?|fares?|cost)?\\b", "gi"), "airfare"],
      [/어학당/g, " language institute "],
      [/학부/g, " undergraduate "],
      [/\b(forg[oe]t|lost|reset|recover|change|remember)( \w+){0,2} password\b/gi, "login password reset"],
      [/\b(my |the |an? |some |one )?(agency|agent|broker|friend|teacher|someone|somebody|people) (told|tell|tells|said|say|says)( (me|us))?( that)?\b(?!.{0,60}\b(pay|password|guarantee|promise|passport|bank ?book)\b)/gi, " "],
      [/\b(bring|carry)\b(?=.{0,30}\b(test|exam|topik)\b)|\btake(?= to (the )?(\w+ )?(test|exam|topik))/gi, "$& ID"],
      [/\b(for|to) study(ing)? in korea\b/gi, " "],
      [/\blose my\b|\blost\b/gi, "lost"],
      [/\bi (stay|stayed|live|lived)( in)? (here|korea)\b/gi, "i in korea"],
      [/\bwhat (else )?(should|do|must|can) (i|we) (need to |have to )?(bring|prepare|submit|hand in|take(?= (to|with)))\b(?!.*\b(interview|test|exam|topik)\b)/gi, "what documents $2 $3 $5"],
      [/\b(bring|take|invite) (my |the )?(whole )?(family|parents?|mother|father|wife|husband|spouse|kids?|child(ren)?|brother|sister)\b|\b(family|parents?|wife|husband|spouse) (can |could )?(come|live|stay|go) with me\b/gi, "bring-family"],
      [/\b(agency|agent|broker)s?\b(?=.{0,60}\b(ask(s|ed|ing)? (me|us|for|my)|pay (first|before)|password|guarantee|promise|trust))/gi, "$1 scam"],
      [/\bopen(ing)? (an? |my |the )?(korean? )?(bank )?accounts?\b|\bbank(ing)? apps?\b|\b(which|what|best) banks?\b(?!.*\b(balance|certificate|statement|proof|deposit)\b)/gi, "bank-app"],
      [/\b(first|1st)[ -]round\b/gi, "round 1"],
      [/\b(second|2nd)[ -]round\b/gi, "round 2"],
      [/\b(third|3rd)[ -]round\b/gi, "round 3"],
      [/\b(level|grade)[ -]?([1-6])\b/gi, "level-$2"],
      [/\btopik[ -]([1-6])\b/gi, "topik level-$1"],
      [/\b(global korea|korean? government|kgsp) scholarships?( program)?( \(?gks\)?)?/gi, "gks"],
      [/\bgks([^.?!]{0,30}?) scholarships?\b/gi, "gks$1"],
      [/\bgks graduate\b/gi, "gks master"],
      [/\b(topik |test |exam )+fees?\b/gi, "topik test-fee"],
      [/\b(application|admission|applying|entrance) fees?\b/gi, "apply-fee"],
      [/university track/gi, "university-track"],
      [/\bage (limit|restriction|requirement)s?\b/gi, "age"],
      [/\b(instead of|on behalf of) (him|her|them|me|my \w+)\b/gi, "proxy"],
      [/\b(2nd|second|next) (semester|term)\b/gi, "next-semester"],
      [new RegExp("(?<!(visa|gks|topik|test|exam|scholarship|master|graduate|track|permit) |uni-)\\bapplication (deadline|period|dates?)", "gi"), "uni-application $2"],
      [/\bgraduate (school|program|degree)/gi, "master"],
      [/\bwork permit/gi, "permission"],
      [/(graduation|school leaving) (certificate|diploma)|school diploma/gi, "graduation-certificate"],
      [/visa (application )?status/gi, "visa result"],
      [/\bappl(y|ying|ication)\s+(to|for)\s+(an? |the |my )?admissions?\b/gi, "uni-application"],
      [/\bappl(y|ying|ication)\s+(to|for)\s+(an? |the |my |your |this )?(?=(universit|school|college|program|course|jeon|jbnu|wonk|wku|jj))(?!.{0,40}(dorm|scholar|visa|housing))/gi, "uni-application "],
      [new RegExp("\\baccept(s|ing)? applications?|(?<!\\b(gks|topik|visa|dorm\\w*|scholarship)\\b[^.?!]*)\\b(uni-)?applications?( period)? (start|open|begin)(s|ing)?\\b", "gi"), "uni-application period"],
      [new RegExp("\\badmission application\\b|(?<!\\bvisa\\b[^]*)\\b(re-?apply(ing)?|apply(ing)? again)\\b(?![^]*\\bvisa\\b)", "gi"), "uni-application"],
      [/(phone|telephone) number/gi, "phone-number"],
      [/e-?mail address/gi, "email-address"],
      [/need (a |any )?topik/gi, "need korean-level"],
      [/without (a |any )?topik( (score|level|test|certificate))?/gi, "without korean-level"],
      [/\b(what|which) topik (level|score)|\btopik level (is |do |does )/gi, " korean-level "],
      [/\b(certificate of admission|(standard )?admission (letter|certificate)|letter of (admission|acceptance)|acceptance letter)\b/gi, "admission-letter"],
      [/\b(log|sign)(ging|ing)? ?in(to)?\b/gi, "login"],
      [/\bsim cards?\b/gi, "sim-card"],
      [/\b(study|studying|learn|learning)( korean)? in korea\b/gi, "$1$2"],
      [/\b(education|study|school|course)(al)? (fees?|costs?|expenses?)\b/gi, "tuition"],
      [/\bpart[- ]time( (jobs?|work(ing)?))?\b/gi, "part-time"],
      [/alien registration/gi, "residence card"],
      [/\bproof of (funds|finances?)\b/gi, "balance"],
      // 예약: reserve, schedule, make an appointment는 자료의 booking과 같은 말이고, walk in은 예약 없이 가는 것이다
      [/\breserv(e|es|ing|ations?)\b/gi, "booking"],
      [/\breserved\b/gi, "booked"],
      [/\b(walk(ing)?[- ]?in|just (go|come|show up|turn up|visit))( to| at)?\b(?=.{0,30}\b(immigration|kvac|visa cent(er|re))\b)/gi, "without booking"],
      [/\b(do|must|should) (i|we) (need|have) (to )?(make |get |have )?(an? |any )?(booking|appointment|book)\b|\b(is|are) (an? |any |the )?(booking|appointment)s? (required|needed|necessary|mandatory|compulsory)\b/gi, "visit booking"],
      [/\b((book|booking|schedule|arrange) (an? |my |the )?((immigration|hikorea|kvac|visa cent(er|re)) )?(visit|appointment|time|slot)|(make|get) (an? |my |the )?((immigration|hikorea|kvac|visa cent(er|re)) )?(appointment|booking))\b/gi, "$4$10 visit booking"],
      [/\balready (have|made|got) (an? |my )?(\w+ ){0,2}(booking|appointment)\b|\balready booked\b/gi, "$& valid"],
      [/\bwithout (?!((an?|the|my|any) )?(korean|topik|language|booking|appointment)\b)(an? |the |my |any )?(?=\w)/gi, " "]
    ],
    asks: [
      { ask: /how long (does|do|will|would)(?! (i|we|you|they|students?) have(?! to wait))|how (long|many (days|weeks)).{0,24}\b(takes?|process\w*)\b|\bwait\b|processing time/, is: /takes? (a month|\d+|more|about|up to)|processing period|over a month/, must: /takes? (a month|\d+|more|about|up to)|processing (period|time)|(over|more than) a month|\d{4}-\d{2}-\d{2}/, sure: true },
      { ask: /how many hours|\b\d+ ?hours?\b|\bmax(imum)?\b.{0,16}\bhours?|\bhours?\b.{0,8}(limit|per week|a week|can i work)|\bhour limit/, is: /\d+ (weekday |weekend )?hours?/, must: /\d+ (weekday |weekend )?hours?/ },
      { ask: /how many days/, is: /\d+[ -]days?|\bday\b/, must: /\d+[ -]days?|\bday\b/ },
      { ask: /how long (can|may|should|must|is|are|to)|how many (weeks|months|years)/, is: /\b(\d+|one|two)[ -](hour|day|week|month|year)s?\b/ },
      { ask: /how (recent|old|fresh)/, is: /within \d+/ },
      { ask: /^(?!.*(undergrad|bachelor|degree|d-?2|graduat)).*(\b(\d+|one|two|three|four|five) (days?|weeks?|months?)\b.*\b(part-time|works?|working|jobs?)\b|\bwhen (can|may|could) (i|we|he|she|students?|my \w+) (start )?(work|working|a (part-time )?job|part-time|doing part-time)\b)/, all: true, is: /\d+ months after/, must: /\d+ months after/ },
      { ask: /\b(came|arrived|here|in korea|been)\b.{0,24}\b\d+ (days|weeks|months?)|\b\d+ (days|weeks|months?) (ago|already|in korea)/, all: true, is: /\d+ months after|within \d+ days/ },
      { ask: /deadline|until|by when|when should|how long do (i|we|you|they|students?) have(?! to wait)/, is: /deadline|until|within|closed?\b|\bdue\b|must arrive.*\d{4}|by (dec|jan)|\d to \d/, day: true },
      { ask: /come out|results?\b|announced/, is: /announce|results? (are|will|come)|results?:|results \d{4}|check the result/ },
      { ask: /\bwhen\b|\bdates?\b|\bperiod\b/, is: new RegExp(`\\d{4}-\\d{2}|\\b(early|mid|late)-${MONTH}|(?<!manual, )\\b${MONTH} \\d|within \\d+|\\d+ (days|weeks|months) after`), day: true },
      { ask: /how much(?! (time|longer))|^(?!.*\b(how|when|where|what|which|who|why|can|do|does|is|are|will)\b).*\b(fees?|costs?|price)\b/, coin: true, is: /₩\s?\d|\bfree\b|not known|\bno (korean-level )?scholarship/, must: /₩\s?\d|\d ?% off|\bfree\b|not known|not listed|\bno (korean-level )?scholarship/ },
      { ask: /what time|(opening|working|office|business|operating) hours/, is: /\d{1,2}:\d{2}|\d ?(am|pm)\b/, must: /\d{1,2}:\d{2}|\d ?(am|pm)\b/ },
      { ask: /\bwhere\b/, aim: true, is: /only at|\bat (the|kvac|topik)|website|log in|by email|center|\boffice\b|kvac|topik\.mn|@|hospital|online/ },
      { ask: new RegExp("(?<!when (do|should) (i|we|you|they) )\\bneeds?\\b|\\brequire|\\bmust\\b|\\beligib"), is: /needed|required|\bmust\b|without/ },
      { ask: /how (do|can|to|should|will)\b/, way: true, is: /\b(apply|check|by email|on the (university )?website|log in|book|online|in person|write to|call|upload|submit|click|go to|press|delete[ds]?|use|yourself|no interview)\b/ }
    ],
    event: /registration|test|results|interview/,
    eventEnd: /^(registration|tests?|(uni-)?results?|interviews?)$/,
    vital: /^(lost|stolen|reissue|bring-family|hospital|clinic|doctor|medicine|refund|delete|proxy|difference|compare|sim|sim-card|apartment|rent|driver|driving|taxi|bus|subway|wifi|wi-fi|exchange-money|remittance|dentist|restaurant|furniture|reject(ed|ion)?|denied|refus(ed|al)|bank-app|instal?lments?|ambulance|police|citizenship|permanent|change-report)$/,
    monthly: new RegExp(`\\b${MONTH}\\b(?! (entry|intake))`),
    past: /\b(were|was)\b/,
    done: /\b(has closed|have closed|closed (at|on))\b/,
    blank: /not known/,
    none: /no korean-level scholarship|lists no scholarship/,
    trim(w) {
      w = w.replace(/'s$/, "").replace(/^(submit)t(ed|ing)$|^(book|check|register|track|issue|cancel|contact)(ed|ing)$/, "$1$3").replace(/^track$/, "check").replace(/^applying$/, "apply");
      return w.length > 3 && /[^su]s$/.test(w) ? w.slice(0, -1) : w;
    },
    stem: () => "",
    noun: /^$/,
    entity: /^(kvac|hikorea|gks|topik|[c-h]-?\d+|uway|scam|legit|legitimate|fake|agency|agent|broker|delete|refund|proxy)$/,
    scam: " scam alert",
    loose: /^$/,
    count: /^\d+$/,
    least: (n) => Math.max(5, Math.ceil(n * 0.6)),
    fresh: /\bfreshm[ae]n\b/gi,
    branch: /^(language|institute|undergraduate|freshm[ae]n|bachelor|degree)$/,
    course: /\b(korean )?language (cent(er|re)s?|institutes?|schools?|courses?|program(me)?s?|training|class(es)?)\b|\bkorean (courses?|class(es)?|program(me)?s?)\b|\b(learn|study)(ing)? korean( language)?\b/gi,
    city: /\b(from .{2,20} to|in|near|around|visit|travel to|go to|move to|live in) jeonju\b(?!\s*(univ|undergrad))/gi,
    not: (keys) => new RegExp(`\\b(instead of|rather than|except( for)?|other than|not) (a |an |the |at |for |in )*(d-?\\d+( visa)?|(${keys.join("|")})( national)?( univ\\w*)?|undergrad\\w*|language (course|program|institute)\\w*)`, "i"),
    left: (k) => new RegExp(`\\b(?:finish\\w*|complet\\w*|graduat\\w*|leav\\w*|left|quit|miss\\w*|fail\\w*|reject\\w*|stud(?:y|ying|ies)|goes|attend\\w*)\\b[^.?!]{0,30}?(?:${k})[^.?!]{0,30}?(?:,|\\b(?:and|but|so|then|now)\\b)(?=[^.?!]*(?:${k}))`, "gi"),
    lang: /\b(learn|study)(ing)? korean\b|language (institute|cent|school|course|program|training|class)|\binstitute\b|korean (course|class|program|language cent)/,
    bareLang: /\blanguage\b(?! (requirement|score|test|level|skill))/,
    ug: new RegExp("undergrad|bachelor|freshm[ae]n|(?<!(master|masters|master's|doctor|doctoral|doctorate|ph\\.?d\\.?) )degree"),
    degreeOnly: /undergrad|bachelor|degree/,
    gr: /\bgraduate (school|scholar|program|student|guideline)|\bmaster|\bph\.?\s?d\b|doctora/,
    missing: /\b(post)?graduate (school|program|student|course|degree|admission|application|tuition)|\bpostgrad|\bmaster|\bph\.?\s?d\b|doctora/,
    track: /\btransfer (admission|student|application|uni-application)|\bexchange (student|program)/,
    campus: /admission|tuition|dorm|scholarship|interview|intake/,
    failed: /\b(fail(ed)?|reject(ed)?|not (accepted|admitted|selected)|didn'?t (pass|get in))\b/,
    since: /\b(came|arrived|entered|moved|graduated|started|since)\b/,
    did: /\b(extended|changed)\b/,
    gks: /gks|government scholar/,
    d2: /d-?2(?!\d|-[5-9])|undergrad|bachelor|master/,
    d4: /d-?4(?!\d|-[2-9])|language (institute|cent|school|course|program|training)|korean (course|class|program)/,
    self: /\bthis (program|programme|course|school|university)\b|\bhere\b/,
    retry: /\bagain\b|\bre-?appl/i,
    selfUni: /\bthis (school|university)\b/,
    across: /\bwhich (program|course|school|universit|college|one|institute|of)|\bany (program|course|school|universit)/,
    uni: new RegExp(`\\buniversity of (?:the )?(?!korea\\b)(?:${UNI_EN}|science|arts)\\b(?: and technology)?|\\b(?:${UNI_EN})(?: (?:national|womans?|women'?s|foreign studies|metropolitan|city|global|cyber|catholic))* (?:university|univ\\b\\.?|uni\\b|college)|\\b(?:kaist|postech|snu|skku|gist|unist|knu|cnu|cbnu|pnu|jnu|hufs|hyu|khu|yonsei|hanyang|sogang|ewha|konkuk|sungkyunkwan|inha|ajou|dongguk|hongik|kookmin|kyungpook|chonnam|chungnam|chungbuk|sunmoon|woosuk|woosong|keimyung|yeungnam|soongsil|dankook|hankuk)\\b|\\b(?:wonkwang|jeonju|jeonbuk) (?:health|digital|vision|kijeon|science|education)(?: (?:science|health|digital))*(?: (?:university|univ\\b\\.?|college))?|\\bjeonju national university(?: of education)?`, "gi"),
    uniCase: /\bUniversity of (?!Mongolia)[A-Z][a-z'’]+(?:(?: and| of)? [A-Z][a-z'’]+)*|\b(?:[A-Z][a-z'’]+ ){1,4}(?:University|College)\b|\b(?!(?:YOU|MENU|THRU|EDU|EU|MNU)\b)[A-Z]{1,4}U\b/g,
    anyUni: /^(university|univ\.?|uni|college|the|a|an|my|your|our|this|that|which|what|any|each|every|other|another|is|are|was|does|do|did|can|could|should|will|would|how|when|where|who|why|at|in|for|to|of|from|by|with|and|or|if|korean|national|private|public|state|foreign|international|mongolian|local|regional|top|best|good|new|first|second|apply|applying|application|admissions?|tuition|fees?|scholarships?|dormitory|visa|i|we|he|she|they|please|tell|about|path|certified|accredited|target|chosen|language)$/,
    place: new RegExp("\\b(universit\\w*|colleges?|schools?|institutes?|programs?) (located )?(in|near|around) (the )?(seoul|busan|incheon|daegu|daejeon|gwangju|ulsan|jeju|gyeonggi|capital)|(?<!outside (the )?)\\b(seoul|busan|incheon|daegu|daejeon|gwangju|ulsan|jeju|gyeonggi)('s)? (area )?(universit\\w*|colleges?|schools?|language)"),
    code: new RegExp("(?<![a-z])([c-h])-?(\\d{1,2}(?!\\d)(?:(?:(?<=d-?4)-[2-9]|(?<=d-?2)-[5-9])(?!\\d))?)", "gi"),
    otherVisa: /\b(tourist|visitor|short[- ]term|spouse|dependent|family|marriage|parents?'?s?|work|working holiday|employment)\b.{0,12}\bvisa|visa for (my )?(parents|mother|father|family|wife|husband|spouse)/,
    series: /f-series/,
    extend: /\bexten(d|sion)|\brenew/,
    change: /status change|\b(chang(e|ing)|switch(ing)?) .{0,30}(visa|status|d-?\d)/,
    abroad: /\bkvac\b|visa (application )?cent(er|re)|\b(in|at|inside) (mongolia|ulaanbaatar)\b/,
    balance: /balance|proof of funds|bank/,
    atLeast: /with topik level (\d) or higher, the|for (all) freshmen, the/,
    grade: /\blevel-([1-6])\b/g,
    notGrade: /\b(fail(ed)?|did(n't| not) (get|pass|reach)|could(n't| not) (get|pass)|ca(n't|nnot) (get|pass))( the| my| a)?( topik)?( test| exam)? level-[1-6]\b/gi,
    aimGrade: /\b(prepar\w*|study\w*|aim\w*)( for)?( the| my)?( topik)? level-[1-6]\b/gi,
    wasGrade: /\b(after|from|had|was|than|not|have|has)( an?)?( topik)? level-[1-6]\b/g,
    noGrade: /\b(no|without( a| any)?|don'?t have( a| any)?) (topik|korean-level)( level| score)?/i,
    scholar: /scholar/,
    gradeWord: /^level-\d$/,
    after: "(?: (?:semester|term|intake|entry|admission|department|major|college|faculty|school|science|sciences|engineering|administration|area|region))*",
    conds: {
      round: { ask: /\bround ([1-9])\b/g, line: /\brounds? ([1-9])\b/g },
      topik: { when: /topik|test|exam|round/, ask: new RegExp("(?<![\\d,₩.-])\\b(1\\d\\d|(?<=\\bibt (?:test |exam )?(?:round )?)\\d\\d|\\d\\d(?=(?:st|nd|rd|th)? (?:round |test )?ibt\\b))(?:st|nd|rd|th)?\\b(?!,\\d| ?(?:won|krw|days?|hours?|points?|%))", "g"), line: new RegExp("(?<![\\d,₩.])\\b(1\\d\\d|(?<=\\bround )\\d\\d)(?:st|nd|rd|th)?\\b(?![,.]\\d|%)", "g"), range: /\brounds? \(?(\d{2,3})[–-](\d{2,3})/g },
      term: { when: /how much|cost|fee|tuition|dorm|price|amount/, is: { half: [/\b(per|a|each|one|every|for the first|first|1st) (semester|term)\b|\bsemester (?=fee|tuition|cost)/, /₩[\d,]+ (per|for the first)\b.{0,22}(semester|term)\b/], year: [/\b(per|a|each|one|every) year\b|\bannual(ly)?\b|\byearly\b/, /per year:/] } },
      field: { when: /tuition|fee|cost|how much|scholar/, is: {
        eng: [/\b(mechanical |electrical |electronic |civil |chemical )?engineering\b|\bcomputer\b|\bsoftware\b|\barchitecture\b/, /engineering|software/],
        art: [/\b(fine )?arts?\b|\bmusic\b|\bdesign\b|\bdance\b/, /\barts?\b|design/],
        sport: [/\bsports?\b|physical education|taekwondo/, /sports/],
        tour: [/\btourism\b|\bhotel\b/, /tourism/],
        etc: [/\b(chemistry|biology|physics|math(ematics)?|statistics|veterinary|agricultur\w*|nutrition|culinary|cooking|physical therapy|artificial intelligence|ai|data science|psychology|education(?! (cent|fee|cost|expense))|law|history|philosophy|media|film|beauty|cosmetic\w*|fashion|dental|dentistry|journalism|communication|marketing|accounting|finance|aviation|logistics|animation)\b(?= (tuition|major|department|program|degree|fee|scholarship|student)|\?|$|.{0,30}(tuition|major|fee))/, /$^/],
        med: [/\bmedical\b|\bnursing\b|\bmedicine\b|\bpharmacy\b/, /medical/],
        human: [/\bhumanities\b|\bbusiness\b|\beconomics\b|\bcommerce\b|\bsocial (?=science)|\bliterature\b|\btrade major\b/, /humanities|business|commerce/]
      } },
      area: { when: /balance|bank|fund|money|visa|how much/, is: { local: [/outside (the )?(seoul|capital)|non-capital|\bregional\b|\bprovinc\w+|countryside/], metro: [new RegExp("(?<!outside (the )?|non-)\\b(seoul|incheon|gyeonggi|capital(?= (area|region)))")] } },
      intake: { is: { spring: [/\bspring\b|\bmarch( \d{4})? (semester|term|intake|entry|admission|enrol\w*|start|(uni-)?application)|\b(start|enter|go|come|begin|study)(ing)?\b.{0,40}\b(in|from) march\b/, /spring|march 20\d\d|march (entry|intake)/], summer: [/\bsummer (semester|term|intake|entry)|\bjune( \d{4})? (semester|term|intake|entry|admission|enrol\w*|start|(uni-)?application)|\b(start|enter|go|come|begin|study)(ing)?\b.{0,40}\b(in|from) june\b/, /summer/], fall: [/\b(fall|autumn)\b|\bsep(t|tember)?( \d{4})? (semester|term|intake|entry|admission|enrol\w*|start|(uni-)?application)|\b(start|enter|go|come|begin|study)(ing)?\b.{0,40}\b(in|from) sep(t|tember)?\b|\b(intake|entry|admission|start|enrol\w*)( in)? sep(t|tember)?\b/, /\bfall\b|autumn|september (entry|intake)/], winter: [/\bwinter (semester|term|intake|entry)|\bdecember( \d{4})? (semester|term|intake|entry|admission|enrol\w*|start)/, /winter/] } },
      who: { keep: true, is: { lang: [/language (school|institute|cent(er|re)|training|trainee|student)|d-?4(?!\d)/, new RegExp("(?<!students and )language trainees")], degree: [/undergrad|bachelor|degree|universit(y|ies) student|d-?2(?!\d)/, /degree students/] } },
      entry: { keep: true, ask: new RegExp("\\b(20\\d\\d)\\b(?=.{0,12}\\b(?:intake|entry|admission|enrol|semester|spring|fall|autumn|academic|uni-(?:application|results)))|(?<=\\b(?:spring|fall|autumn|intake|entry|academic year|uni-application period|uni-results(?: announced)?) (?:of |for |in )?(?:the )?)(20\\d\\d)\\b|(?<=\\b(?:start|enter|enrol|begin|go|come|study|join)\\w*\\b[^.?!]{0,30}\\b(?:in|from) )(20\\d\\d)\\b", "g"), line: /$^/g },
      year: { keep: true, ask: /\b(20\d\d)\b/g, line: /\b(20\d\d)\b/g },
      country: { keep: true, when: /topik|test|exam|round/, is: { kr: [new RegExp("\\bi( am|'m)?( now| currently| already| still)? in korea\\b|(topik|test|exam|round).{0,44}(?<!(study|studying|study korean|learn korean|learning korean|university|universities|live|work) )\\b(in|for) korea\\b|\\bkorea (topik|test|exam)|topik korea"), new RegExp("(?<!study in )\\bkorea\\b")], mn: [/mongolia|ulaanbaatar|ulan bator/, /mongolia/] } }
    },
    scope: [[/: scholarships?$/, /scholar|waive|waiver|discount|reduc|\bfree\b|\boff\b|benefit|full tuition/], [/gks/, /gks|scholar|government/], [/in korea:/, /in korea|110/], [/plan to waive/, /waive|exempt|level 4/], [/f-series|issuance certificate/, /f-?\d|f-series|issuance|spouse/], [/job-seeker/, /job.?seek|d-?10|graduat|find work|\bjobs?\b/]],
    papers: /document|certificate|transcript|diploma|passport|cop(y|ies)|photo|translat|notar|apostille|balance|deposit|statement|\bform\b|letter|submit/,
    words: [],
    act: /^(registration|register|result|interview|announce|deadline)$/,
    exam: /^(test|exam)$/,
    degree: /^(undergraduate|bachelor|master)$/,
    docs: /document|\bdocs?\b|paperwork|\bpapers\b/,
    which: /\b(what|which|list)\b/,
    whole: /^(visa|kvac|d-?[24]\S*|uni-application|application|apply|admission|admissions|document|paperwork|paper|list|enrollment|student|submit|required?|need|bring|prepare)$/,
    forVisa: /\bvisa\b|\bd-?[24](?!\d)|\bkvac\b/,
    intake: /applications?: \d/,
    paperIn: /documents? (submission|registration|application)/,
    taking: /^(registration|register|application|uni-application)$/,
    paperDue: /documents?( (deadline|must arrive)|.{0,20} due).{0,70}: \d{4}/,
    opens: new RegExp("appl|deadline|intake|(?<!certificate of )admission|enrol"),
    who: "Who: ",
    group: (s) => s.replace(/\.$/, ""),
    someone: (s) => s,
    again: "Documents being checked again (last checked over 90 days ago)",
    list: "documents apply application required needed submit prepare document list",
    canI: /\b(can|could|do|does|is|are|should|must) (i|we|they|there|it|my)\b/,
    age: /^age$/,
    fraud: /^scam$/,
    make: /\b(make|get|getting|obtain|issue|apply for|renew|first|for (a|an|the|my) (new )?(residence card|arc|alien registration))\b/,
    far: /^(visa|kvac|d-\d+|extension|extend|card|arc|topik|dorm\w*|housing|scholarships?|gks|jobs?|part-time|work(ing)?|permission|permits?|internships?|insurance|bank-app|accounts?|passports?|transfer|exchange|master|leave|loan|sim-card)$/i,
    own: /\buni-(application|results)|admission|tuition|enrol|intake|apply-fee/i,
    copy: /\bcop(y|ies)\b/,
    copied: /(residence card|passport) cop(y|ies)/,
    versus: /^(or|vs|versus|which|one|better|best|good|compare|comparing|comparison|differences?|between|choose|choosing|choice|pick|select|recommend\w*|national|both|two|the|program|programs|course|courses|school|schools|me|think|more|than|introduce|introduction)$/,
    opening: /korea|abroad|universit|college|hello|^\s*(hi|hey)\b|help|\bapp\b|start|begin|can you/i,
    opener: /^(hello|hi|hey|i|i'm|im|i'd|am|we|he|she|you|me|my|our|son|daughter|child|student|a|an|the|this|app|want|wants|would|like|love|hope|to|study|studying|in|at|south|korea|korean|abroad|go|going|come|attend|enter|get|getting|into|university|universities|college|how|can|could|do|does|should|where|what|start|started|starting|begin|first|new|here|help|please|from|mongolia|mongolian|is|are|it|possible|for|tell|about|know|more|need|prepare|preparing|planning|plan|thinking|of|steps?|there|and|but|so|don't|not|sure|with)$/,
    tuition: "tuition",
    place0: /^(korea|study|studying|abroad|recommend\w*)$/,
    anyCourse: /\b(which|what|list|recommend|best|cheapest|easiest|top)\b.{0,24}\b(universit|school|college|program|course)|\bstudy (in korea|abroad)\b/i,
    span: /how (long|many (weeks|months|terms|years))|duration/,
    selfWord: "this program",
    masked: "[hidden number]",
    name: /^document: /,
    avg: 90,
    gap: 12,
    visa: "visa",
    contact: /\b(phone-number|phone|email-address|e-?mail|contact)( details?| info(rmation)?)?( of\b| for\b| to\b|$)|how (can|do|to|should) .{0,8}contact|\bwho (can|do|should|to) .{0,6}(contact|ask|call|e-?mail)\b/,
    office: /^(?!.*\bgks\b).*(admission|appl(y|ication)|international|enrol|dorm|scholarship|tuition)/,
    reach: ["contact in the guide:"],
    mail: new RegExp("\\b(mailing|postal|shipping|street) address|\\baddress (for|to) .{0,24}(document|mail|send)|(?<!e-?mail |email-)\\baddress of\\b|\\bwhere .{0,24}\\b(send|mail|post)\\b"),
    sendTo: ["send documents to:"],
    tail: ": "
  };
  var uniKo = (p) => splitProgramName(p).uni.ko;
  var uniKey = (p, en) => en ? splitProgramName(p).uni.en.split(/\s+/)[0].toLowerCase() : `${uniKo(p).slice(0, 2)}대`;
  var courseName = (p, en) => splitProgramName(p).name[en ? "en" : "ko"];
  var fullName2 = (p, en) => `${splitProgramName(p).uni[en ? "en" : "ko"]} ${courseName(p, en)}`.trim();
  var synOf = (L6, w) => Object.hasOwn(L6.syn, w) ? L6.syn[w] : null;
  var esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  var hit = (text, set) => set.some((t) => typeof t === "string" ? text.includes(t) : t.test(text));
  function near(s, a, b, gap) {
    for (let i = s.indexOf(a); i >= 0; i = s.indexOf(a, i + 1)) {
      const j = s.indexOf(b, i + a.length);
      if (j >= 0 && j - i - a.length <= gap) return true;
    }
    return false;
  }
  var MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  var EN_DAY = new RegExp(`\\b(${MONTHS.join("|")}) (\\d{1,2})(?:(?: to |[–-])(?:(${MONTHS.join("|")}) )?(\\d{1,2}))?, (\\d{4})`, "gi");
  function datesIn2(s) {
    const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`, nth = (w) => MONTHS.indexOf(w.toLowerCase()) + 1;
    return [
      ...s.match(/\d{4}-\d{2}-\d{2}/g) || [],
      ...[...s.matchAll(/(\d{4})년 (\d{1,2})월 (\d{1,2})일(?:부터 (?:(\d{1,2})월 )?(\d{1,2})일까지)?/g)].flatMap(([, y, m, d, m2, d2]) => [iso(y, m, d), ...d2 ? [iso(y, m2 || m, d2)] : []]),
      ...[...s.matchAll(EN_DAY)].flatMap(([, m, d, m2, d2, y]) => [iso(y, nth(m), d), ...d2 ? [iso(y, nth(m2 || m), d2)] : []])
    ];
  }
  var allPast = (ds, day) => ds.length > 0 && ds.every((d) => d < day);
  var valuesOf = (c, s, side) => {
    if (c.is) return Object.keys(c.is).filter((k) => c.is[k][side]?.test(s));
    const span = side && c.range ? [...s.matchAll(c.range)].flatMap(([, a, b]) => Array.from({ length: Math.max(0, Math.min(b - a + 1, 20)) }, (_, i) => String(Number(a) + i))) : [];
    return [...[...s.matchAll(side ? c.line : c.ask)].map((m) => m.slice(1).find(Boolean)), ...span];
  };
  var COND = {
    round: { on: (l) => !l.rounds, up: 2, none: 0.6, must: true },
    topik: { up: 2, none: 0.5, same: 2.2, must: true, about: /TOPIK/i },
    term: { only: /\d원|₩\d/ },
    field: { none: 0.6, many: true, blind: /(등록금|수업료|장학금)[^.]*\d원|(tuition|scholarship)[^.]*₩\d/ },
    area: { on: (l) => l.it.kind === "rule", or: (l) => l.it.id.match(/(local|metro)$/)?.slice(1) || [] },
    intake: { on: (l) => Boolean(l.season), or: (l) => [l.season], must: true },
    entry: { on: (l) => Boolean(l.entry), or: (l) => [l.entry], must: true },
    who: { on: (l) => l.split && !l.head, up: 1, same: 2 },
    year: { on: (l) => l.it.kind === "channel", title: true, only: /$^/ },
    country: { on: (l) => /TOPIK/i.test(l.title), whole: true, only: /$^/, must: true }
  };
  function otherUnis(ask, programs2) {
    const own = programs2.flatMap((x) => [uniKey(x, false), splitProgramName(x).uni.en.toLowerCase(), `${uniKey(x, true)} uni`, `university of ${uniKey(x, true)}`, x.id.split("-")[0]]);
    return [KO.uni, EN.uni, EN.uniCase].flatMap((re) => ask.match(re) || []).map((s) => s.trim()).filter((s) => !own.some((k) => s.toLowerCase().includes(k)) && !KO.notUni.test(s) && s.toLowerCase().split(/\s+/).some((w) => !EN.anyUni.test(w)));
  }
  function paperList(it, stale, L6, en) {
    const owner = (x) => x.title.ko.split(" · ")[0].replace(/ 서류$/, ""), by = /* @__PURE__ */ new Map(), old = [];
    for (const d of allAskSources().filter((x) => x.id.startsWith("doc-") && x.program === it.program && owner(x) === owner(it))) {
      const ls = en ? d.lines.en : d.lines.ko, who = ls.find((s) => s.startsWith(L6.who)), name = tidy(ls[0]).replace(/^[^:]+: /, "").replace(/\.$/, "");
      if (stale.has(d.id)) {
        old.push(name);
        continue;
      }
      const when = who ? L6.someone(who.slice(L6.who.length).replace(/\.$/, "")) : L6.group(ls[1]);
      by.set(when, [...by.get(when) || [], name]);
    }
    if (!by.size) return [];
    return [...by, ...old.length ? [[L6.again, old]] : []].map(([when, names]) => ({ when: tidy(when), names }));
  }
  var AWAY = "";
  var CACHE = { key: "", lines: [], words: null };
  function linesOf(now2, en) {
    const day = seoulDay(now2), key = `${day}|${en}`, L6 = en ? EN : KO;
    if (CACHE.key === key) return CACHE;
    const lines3 = [], same = /* @__PURE__ */ new Map(), low = (s) => en ? s.toLowerCase() : s, sources = buildAskSources(now2), items = sources.items, stale = new Set(sources.stale);
    const heads = new Map(items.filter((x) => x.id === `prog-${x.program}`).map((x) => [x.program, low((en ? x.lines.en : x.lines.ko).join(" "))])), headOf = (id) => heads.get(id) || "";
    for (const it of items) {
      const texts = en ? it.lines.en : it.lines.ko, raw = String((en ? it.title.en : it.title.ko) || ""), title = tidy(raw);
      if (!Array.isArray(texts) || !title) continue;
      const cut = raw.split(L6.tail), about = low(it.kind === "rule" ? raw.split(" · ")[0] : (it.kind === "program" || it.kind === "doc") && cut.length > 1 ? cut.slice(1).join(" ") : raw);
      const base = { it, title, lowTitle: `${low(title)}${it.id.startsWith("post-scam-") ? L6.scam : ""}`, about, over: allPast(datesIn2(texts.join(" ")), day), split: it.kind === "channel" && texts.some((t, i) => i > 0 && valuesOf(L6.conds.who, low(t), 1).length), head: false, origin: false, event: false };
      const turns = it.program && it.id.endsWith("-apply") ? valuesOf(L6.conds.round, low(texts.filter((x) => /^.{1,40}?: /.test(x)).join("\n")), 1) : [];
      texts.forEach((text, i) => {
        const line = tidy(text), ll = low(line);
        if (!line || en && /[가-힣]/.test(line)) return;
        same.set(ll, (same.get(ll) || 0) + 1);
        const days = datesIn2(line), last = allPast(days, day) ? days.sort().at(-1) : "";
        const parts = ll.replace(/([.!?])\s+/g, "$1\n").split("\n").map((s) => {
          const ds = datesIn2(s), gone = ds.length ? allPast(ds, day) : L6.past.test(s);
          const events = ds.length > 1 && s.includes(": ") ? s.split(": ").slice(1).join(": ").split(", ").filter((x) => datesIn2(x).length).map((x) => ({ s: x, gone: allPast(datesIn2(x), day), last: datesIn2(x).sort().at(-1) })) : [];
          return { s, events, len: s.length, label: /^.{1,40}?: /.test(s) ? s.split(": ")[0] : "", past: L6.done.test(s) ? W.ended : gone ? W.past : 1 };
        });
        const rounds = it.program && it.id.endsWith("-apply") && days.length && !parts.some((x) => x.label) ? turns : null;
        const least = ll.match(L6.atLeast), dates = it.program && /-apply$|^docs?-/.test(it.id) && (datesIn2(line).length || L6.monthly.test(ll));
        lines3.push({ ...base, i, line, last, rounds, season: dates ? valuesOf(L6.conds.intake, headOf(it.program), 1)[0] || "" : "", entry: dates ? headOf(it.program).match(/20\d\d/)?.[0] || "" : "", least: least ? Number(least[1] || 0) : null, low: ll, parts, head: it.kind === "channel" && i === 0, origin: it.id.startsWith("docs-visa") && i === 0, event: /^[^:]+: \d{4}-\d{2}-\d{2}[^.]*\.$/.test(ll) });
      });
      const papers = it.id.startsWith("docs-") ? paperList(it, stale, L6, en) : [], words = `${L6.list} ${base.lowTitle}`;
      if (papers.length) lines3.push({ ...base, i: "all", papers, last: "", rounds: null, season: "", entry: "", least: null, line: papers.map((g) => `${g.when}: ${g.names.join(", ")}.`).join(" "), low: words, parts: [{ s: words, events: [], len: 0, label: "", past: 1 }] });
    }
    for (const l of lines3) l.again = same.get(l.low) > 2;
    CACHE = { key, lines: lines3, words: null };
    return CACHE;
  }
  function spread(q, L6, data, unis) {
    const wordRe = () => {
      const key = unis.join("|");
      if (data.words?.key === key) return data.words.re;
      const seen = /* @__PURE__ */ new Map();
      for (const l of data.lines) for (const x of new Set(`${l.low} ${l.lowTitle}`.split(/[^가-힣]+/).map((v) => L6.trim(v)))) if (x.length > 1 && x.length < 9) seen.set(x, (seen.get(x) || 0) + 1);
      const words = [...unis, ...L6.words, ...Object.keys(L6.syn), ...[...seen].filter(([x, n]) => n > 2 && !L6.verb.test(x)).map(([x]) => x)];
      data.words = { key, re: new RegExp([...new Set(words)].sort((a, b) => b.length - a.length).map(esc).join("|"), "g") };
      return data.words.re;
    };
    return q.split(/\s+/).map((w) => {
      if (w.length < 5 || !/[가-힣]{4}/.test(w)) return w;
      const heads = w.length > 6 ? [w, w.slice(0, -2), w.slice(0, -3)] : [w];
      if (data.lines.some((l) => heads.some((s) => l.low.includes(s)))) return w;
      return (w.match(wordRe()) || []).length > 1 ? w.replace(wordRe(), " $& ") : w;
    }).join(" ");
  }
  function terms(q, L6, { keys, branch }, all) {
    const count2 = (set) => all.reduce((n, l) => n + (hit(l.low, set) ? 1 : 0), 0), out = [];
    const add = (w, set, verb = false) => {
      if (!out.some((t) => t.w === w)) out.push({ w, set, n: count2(set), verb });
    };
    for (const word of String(q).replace(/[?？!.,()「」"“”‘’]/g, " ").split(/\s+/)) {
      const raw = L6.en ? word.toLowerCase() : word;
      if (!raw || raw.length > 60) continue;
      if (synOf(L6, raw)) {
        add(raw, synOf(L6, raw));
        continue;
      }
      const w = !L6.en && raw.match(L6.soft)?.[1] || L6.trim(raw);
      if (L6.verb.test(raw) || L6.stop.has(w) || L6.stop.has(raw) || L6.stop.has(L6.stem(raw)) || w.length < 2 || keys.some((u) => w.startsWith(u)) || branch(w)) continue;
      if (synOf(L6, w)) {
        add(w, synOf(L6, w));
        continue;
      }
      const set = synOf(L6, w.toLowerCase()) || [L6.en ? new RegExp(`\\b${esc(w)}${w.length < 6 ? "(s|es)?\\b" : ""}`) : w];
      if (count2(set)) {
        if (!L6.count.test(w) || L6.en) add(w, set);
        continue;
      }
      if (L6.count.test(w)) continue;
      if (L6.vital.test(w)) {
        add(w, set);
        continue;
      }
      const spaced = !L6.en && w.length > 2 ? [new RegExp([...w].map(esc).join(" ?"))] : null;
      if (spaced && count2(spaced)) {
        add(w, spaced);
        continue;
      }
      const loose = L6.loose.test(raw), noun = raw.match(L6.noun)?.[1];
      let found = noun && (synOf(L6, noun) || count2([noun])) ? noun : "";
      for (let n = raw.length - 1; !found && n >= L6.least(raw.length); n--) {
        const s = raw.slice(0, n);
        if (synOf(L6, s) || count2([L6.en ? new RegExp(`\\b${esc(s)}[a-z]{0,4}\\b`) : s])) found = s;
      }
      if (found) {
        if (!L6.stop.has(found) && !branch(found) && !(!L6.en && L6.verb.test(found))) add(found, synOf(L6, found) || [found], loose && found !== noun && !synOf(L6, found));
      } else if (!loose) add(w, set);
    }
    return out.map((t) => ({ w: t.w, set: t.set, n: t.n, soft: t.verb || L6.soft.test(t.w), grade: L6.gradeWord.test(t.w), says: [t.w, ...t.set.filter((x) => typeof x === "string")] }));
  }
  function asking(s, L6, bare) {
    const full = (x) => x.trim(), all = s.split(new RegExp("(?<=[?？!])\\s*|(?<=(?:[가-힣a-z]{2}|\\uE000|[a-z]-\\d{1,2}|[가-힣]\\))\\s?[.。])\\s+|(?<=[a-z가-힣]\\s?\\d{1,4}[.。])\\s+(?!\\d{1,2}[.])|(?<=[어아해돼되에예고든지네데와워져셔여겨켜춰줘봐써쳐세나까]요|니다)\\s+(?!아니면|혹은|또는)(?=\\S+\\s+\\S)|\\n+", "i")).filter(full);
    const marked = all.filter((x) => /[?？]\s*$/.test(x)), shaped = all.filter((x) => L6.asks.some((f) => f.ask.test(x))), on = [marked, shaped, all.slice(-1)].find((x) => x.length) || [];
    if (on.length < all.length && bare(on.join(" "))) return [s, "", ""];
    const cut = on.map((x) => {
      const c = x.split(new RegExp("(?<=(?:[았었했됐됬렸졌왔갔냈났샀봤셨겼켰혔쳤섰탔잤뺐폈였뒀줬웠있없]는|던)데),?\\s+|,\\s+(?=(?:how|what|when|where|which|who|why|can|could|do|does|did|is|are|am|should|will|would|may)\\b)|(?<=^[^?]{8,}),?\\s+(?=(?:(?:but|and|so) )?(?:i|we) (?:still )?(?:do ?n['o]?t|don.t|dont|have no idea|am not sure|wonder|want to know|would like to know|need to know) (?:know |about )?(?:when|how|what|where|which|if)\\b)|(?<=^(?:i|my|we)\\b[^?]{8,})\\s+(?=(?:can|could|do|should) i\\b|(?:how|what|when|where|which) (?:much|many|long|is|are|do|does|can|will|should)\\b)", "i")).filter(full);
      return c.length > 1 && !bare(c.at(-1)) ? [c.at(-1), c.slice(0, -1).join(" ")] : [x, ""];
    });
    return [cut.map((c) => c[0]).join(" "), cut.map((c) => c[1]).join(" "), all.filter((x) => !on.includes(x)).join(" ")];
  }
  function readAsk(q, { L: L6, en, programs: programs2, p, data }) {
    const all = data.lines, keys = [...new Set(programs2.map((x) => uniKey(x, en)))];
    let ask = q;
    if (p && q.startsWith(fullName2(p, en))) ask = `${L6.selfWord}${q.slice(fullName2(p, en).length).replace(/^\s*(은|는)/, "은")}`;
    ask = ask.replaceAll(L6.masked, " ").replace(new RegExp("(?<=[a-z])’(?=[a-z])", "gi"), "'").replace(/\bchonbuk\b/gi, "Jeonbuk");
    for (const [from, to] of L6.early) ask = ask.replace(from, to);
    for (const s of otherUnis(ask, programs2)) ask = ask.replaceAll(s, ` ${AWAY} `);
    for (const x of programs2) {
      const short2 = uniKo(x).slice(0, 2);
      ask = ask.replace(new RegExp(`(?<![a-z])(${esc(x.id.split("-")[0])}u?|${esc(splitProgramName(x).uni.en)})(?![a-z])`, "gi"), en ? splitProgramName(x).uni.en : `${uniKo(x)} `).replace(new RegExp(`${short2}\\s+대`, "g"), `${short2}대`);
      if (en) ask = ask.replace(new RegExp(`${short2}대(학교)?`, "g"), ` ${splitProgramName(x).uni.en} `);
    }
    if (en) ask = ask.replace(L6.city, " ");
    else ask = ask.replace(new RegExp("(?<![a-z])(gks|kvac|topik|uway|pbt|ibt)(?![a-z])", "gi"), (m) => m.toUpperCase());
    const no = ask.match(L6.not(keys));
    if (no) {
      const tail = ask.slice(no.index + no[0].length), moved = !en && keys.some((k) => tail.includes(k));
      ask = `${moved ? keys.reduce((s, k) => s.replaceAll(k, " "), ask.slice(0, no.index)) : ask.slice(0, no.index)} ${tail}`;
    }
    const places = [AWAY, ...keys.map(esc)].join("|");
    ask = ask.replace(L6.left(places), " ");
    if (!en) ask = spread(ask, L6, data, programs2.flatMap((x) => [uniKo(x), uniKey(x, en)]));
    ask = ask.replace(new RegExp("(?<![a-z\\d-])([c-h])-?(\\d{1,2}(?:(?<=d-?4)-[2-9]|(?<=d-?2)-[5-9])?)(?![\\d.%])", "gi"), (m, a, n) => `${a.toUpperCase()}-${n}${en ? "" : " "}`);
    for (const [from, to] of L6.phrase) ask = ask.replace(from, to);
    if (L6.scholar.test(ask)) ask = ask.replace(L6.notGrade, " ");
    const known = (s) => terms(s, L6, { keys, branch: () => false }, all).filter((t) => t.n || L6.vital.test(t.w)), unisIn = (s) => [AWAY, ...keys].filter((k) => s.includes(k)), namesUni = (s) => unisIn(s).length > 0;
    const plain = (s) => programs2.reduce((x, y) => x.replace(new RegExp(esc(courseName(y, en)), "gi"), " "), s.replace(L6.course, " "));
    const bare = (s) => !known(plain(s)).some((t) => !t.soft && !L6.branch.test(t.w) || (L6.act.test(t.w) || L6.taking.test(t.w)) && (namesUni(s) || (L6.failed.test(text) || L6.ug.test(s) || L6.lang.test(s)) && L6.asks.some((f) => f.day && f.ask.test(s))));
    const text = en ? ask.toLowerCase() : ask, [head, ...sides] = asking(text, L6, bare), subject = L6.forVisa.test(head) || known(head).some((t) => L6.entity.test(t.w));
    const wipe = (s, res) => res.reduce((x, re) => x.replace(new RegExp(re.source || re, "gi"), " "), s), uniNames = [AWAY, ...keys.map(esc)].join("|"), asks = (k) => Object.values(L6.conds[k].is || { x: [L6.conds[k].ask] }).map(([a]) => a), levels = [L6.lang, L6.ug, L6.gr];
    const heads = unisIn(head), clauses = (s) => unisIn(s).length > 1 ? s.split(new RegExp(`(?=${uniNames})`)) : [s];
    const again = !heads.length && unisIn(sides.join(" ")).length === 1 && (valuesOf(L6.conds.round, head, 0).length > 0 || L6.retry.test(q));
    const elsewhere = (s) => heads.length && namesUni(s) && !unisIn(s).some((k) => heads.includes(k));
    const parts = [head, ...sides.map((side) => side.split(new RegExp("(?<=[.。!?？])\\s+")).flatMap(clauses).map((s) => wipe(s, [
      L6.docs,
      // 이미 낸 서류
      ...L6.failed.test(s) ? [L6.gks, ...asks("round"), ...again ? [] : [uniNames, ...levels]] : elsewhere(s) ? asks("round") : [],
      // 떨어진 대학, 물은 대학이 아닌 곳의 차수
      ...L6.since.test(s) ? [...asks("intake"), ...asks("entry"), ...asks("year")] : [],
      // 이미 온 때
      ...L6.did.test(s) ? [L6.extend, L6.change] : [],
      // 이미 한 연장과 변경
      ...namesUni(head) ? [uniNames, L6.gks, ...namesUni(s) ? levels : []] : subject ? [AWAY, L6.gks] : []
    ])).join(" "))];
    const [, before] = parts, full = parts.join(" "), low = namesUni(head) ? head : full, clean = head.replace(/[?？!.\s]+$/, "");
    const told = (read2) => {
      for (const s of parts) {
        const v = s ? read2(s) : [];
        if (v.length) return v;
      }
      return [];
    };
    const shapes = (s) => L6.asks.filter((f) => f.ask.test(f.all ? text : s));
    let forms = shapes(clean);
    if (!forms.length && before) forms = shapes(before);
    const marks = clean.split(/\s+/);
    if (!forms.length && (marks.length < 5 && L6.event.test(clean) && !L6.canI.test(clean) || L6.eventEnd.test(marks.at(-1)) && !L6.canI.test(clean))) forms = L6.asks.filter((f) => f.day).slice(-1);
    const dated = forms.some((f) => f.day);
    const wants = Object.entries(L6.conds).filter(([, c]) => !c.when || c.when.test(low)).map(([k, c]) => [k, c, told((s) => valuesOf(c, s, 0))]).filter(([, , v]) => v.length);
    const uni = told((s) => {
      const own = programs2.filter((x) => s.includes(uniKey(x, en)));
      return own.length ? own : s.includes(AWAY) ? [AWAY] : [];
    }), away = uni[0] === AWAY, lean = subject && !namesUni(head), named = away || lean ? [] : uni;
    const paired = (s) => !namesUni(head) && s.split(new RegExp("(?<=[.。!?？])\\s+")).some((x) => namesUni(x) && (L6.lang.test(x) || L6.ug.test(x)));
    const there = (s, v) => v.filter((x) => s === head || !named.length || paired(s) || named.some((y) => y.level === "language" === (x === "language" || x === "D-4")));
    const said = told((s) => there(s, L6.lang.test(s) || named.length && L6.bareLang?.test(s) ? [L6.degreeOnly.test(s) ? "both" : "language"] : L6.ug.test(s) || valuesOf(L6.conds.field, s, 0).length ? ["ug"] : []))[0], level = said === "both" ? "" : said || "";
    const code = told((s) => {
      const a = L6.d2.test(s), b = L6.d4.test(s);
      return there(s, a && b ? ["both"] : a ? ["D-2"] : b ? ["D-4"] : []);
    })[0], studyVisa = code === "both" ? "" : code || { ug: "D-2", language: "D-4" }[level] || "";
    const stage = level || (said ? "" : { "D-2": "ug", "D-4": "language" }[studyVisa] || ""), fits = (x) => !stage || x.level === "language" === (stage === "language");
    const has = (s) => full.includes(en ? s.toLowerCase() : s), course = (x) => courseName(x, en);
    const sole = (x) => course(x).length > 4 && programs2.filter((y) => course(y) === course(x)).length === 1;
    const whole = named.filter((x) => has(fullName2(x, en)) || sole(x) && has(course(x)));
    const noLevel = !L6.gks.test(low) && (L6.missing.test(head) || !level && L6.missing.test(full)) || L6.track.test(full), noPlace = !uni.length && L6.place.test(low);
    const mail = L6.mail.test(low) && !L6.forVisa.test(low) && !L6.gks.test(low);
    let focus = null, absent = away ? "name" : noLevel && named.length ? "level" : noLevel || noPlace ? "kind" : "";
    if (named.length && !absent) {
      focus = named.filter((x) => whole.some((y) => uniKey(y, en) === uniKey(x, en)) ? whole.includes(x) : fits(x)).map((x) => x.id);
      if (!focus.length) {
        absent = "level";
        focus = null;
      }
    } else if (p && !absent && (L6.self.test(low) || (mail || L6.contact.test(clean) && L6.office.test(clean)) && !L6.across.test(low) && fits(p))) {
      const peers = fits(p) || !L6.selfUni.test(low) ? [p] : programs2.filter((x) => uniKey(x, en) === uniKey(p, en) && fits(x));
      if (peers.length) focus = peers.map((x) => x.id);
      else absent = "level";
    }
    const near2 = lean ? uni.filter(fits).find((x) => stage || x.level !== "language") || null : null;
    const strip = (s) => {
      let topic = s.replace(L6.course, " ");
      for (const [, c] of wants) if (!c.keep) topic = topic.replace(new RegExp(`(?:${(c.is ? Object.values(c.is).map(([a]) => a) : [c.ask]).map((a) => a.source).join("|")})${L6.after}`, "gi"), " ");
      if (L6.scholar.test(low) && !L6.gks.test(low)) topic = topic.replace(L6.noGrade, " ");
      else if (focus) topic = topic.replace(L6.fresh, " ");
      for (const x of whole) for (const name of [fullName2(x, en), ...sole(x) ? [course(x)] : []]) topic = topic.replace(new RegExp(esc(name), "gi"), " ");
      return topic;
    };
    const cut = (namesUni(head) ? [head, "", ""] : parts).map(strip);
    const words = (branch) => {
      const [on, by, rest] = cut.map((s) => terms(s, L6, { keys, branch }, all));
      if (!on.some((t) => t.n && !t.soft)) return terms([cut[2], cut[1], cut[0]].join(" "), L6, { keys, branch }, all);
      const out = [...on], add = (ts2, soft) => {
        for (const t of ts2) if (t.n && !out.some((x) => x.w === t.w)) out.push({ ...t, soft: soft || t.soft, aside: true });
      };
      add(by, false);
      add(rest, true);
      return out;
    };
    let ts = words((w) => L6.branch.test(w) && (named.length > 0 || !L6.degree.test(w))).map((t) => L6.degree.test(t.w) ? { ...t, soft: true } : t);
    if (dated && ts.some((t) => L6.act.test(t.w) && !t.aside)) ts = ts.map((t) => ({ ...t, soft: t.aside || L6.exam.test(t.w) || t.soft && !L6.act.test(t.w) }));
    if (!ts.length && forms.some((f) => f.coin) && !wants.some(([k]) => k === "topik" || k === "country")) ts = terms(L6.tuition, L6, { keys, branch: () => false }, all);
    const vague = (more2) => ts.every((t) => L6.degree.test(t.w) || L6.place0.test(t.w) || more2 && L6.count.test(`1${t.w}`)), free = !named.length && wants.every(([k]) => k === "who") && !L6.gks.test(low) && !L6.scholar.test(low);
    const each = text.toLowerCase().split(/[\s?？!.,~()]+/).filter(Boolean), about = named.length > 0 && each.every((w) => keys.some((k) => w.startsWith(k)) || [L6.opener, L6.versus, L6.branch, L6.lang, L6.ug].some((re) => re.test(w) || re.test(L6.trim(w))));
    if (about) {
      ts = [];
      forms = [];
    }
    const said0 = q.toLowerCase().split(/[\s?？!.,~()]+/).filter(Boolean), start = L6.opening.test(q) && said0.every((w) => L6.opener.test(w));
    const overview = start ? "start" : !free ? "" : level === "language" && L6.span.test(low) && vague(true) ? "span" : !forms.every((f) => f.aim) || !vague(false) ? "" : level ? "list" : (ts.length ? !p : L6.anyCourse.test(q)) ? "path" : "";
    if (!ts.length && level && !named.length) ts = words(() => false);
    const turn = wants.find(([k]) => k === "round"), due = (l) => (focus || (p ? [p.id] : [])).includes(l.it.program) && l.season && L6.paperDue.test(l.low) && (!turn || valuesOf(turn[1], l.low, 1).some((x) => turn[2].includes(x)));
    const papersDue = dated && L6.docs.test(low) && all.some(due);
    if (!L6.forVisa.test(low)) ts = ts.filter((t) => t.n || !L6.failed.test(t.w));
    if (papersDue && L6.paperIn.test(low)) ts = ts.filter((t) => !L6.taking.test(t.w));
    if (dated && L6.docs.test(low) && !papersDue) ts = ts.map((t) => t.soft || L6.docs.test(t.w) ? { ...t, set: [...t.set, L6.intake] } : t);
    if (L6.make.test(low) && ts.some((t) => t.n && !t.soft && t.n <= W.rare)) ts = ts.map((t) => L6.docs.test(t.w) ? { ...t, soft: true } : t);
    const only2 = (set) => [{ w: "", set, n: 1, soft: false, says: [] }];
    const atDesk = L6.contact.test(clean) && (focus || L6.office.test(clean)), reach = mail ? L6.sendTo : L6.reach, desk = (l) => (focus ? focus.includes(l.it.program) : l.it.program) && hit(l.low, reach);
    const deskOnly = Boolean((mail || atDesk) && all.some(desk));
    if (deskOnly) ts = only2(reach);
    else if (atDesk && focus) ts = [];
    const shape = forms.find((f) => !f.way), shapeOnly = !ts.length && Boolean(shape) && !atDesk, number = wants.find(([, c]) => c.line);
    if (shapeOnly) ts = only2([shape.is]);
    else if (!ts.length && !forms.length && number) ts = only2([{ test: (s) => valuesOf(number[1], s, 1).some((x) => number[2].includes(x)) }]);
    ts = ts.map((t) => /^f-\d/i.test(t.w) ? { ...t, set: [...t.set, L6.series], n: all.filter((l) => hit(l.low, [...t.set, L6.series])).length } : t);
    const coded = (t) => /^d-[24]$/i.test(t.w);
    if (!head.includes(L6.visa) && focus && ts.some((t) => t.n && !t.soft && !coded(t))) ts = ts.filter((t) => !coded(t));
    else if (!head.includes(L6.visa) && ts.some((t) => t.n && !t.soft && t.n <= W.rare && !coded(t))) ts = ts.map((t) => coded(t) ? { ...t, soft: true } : t);
    if (ts.some((t) => L6.fraud.test(t.w))) forms = forms.filter((f) => f.aim || f.day || f.coin);
    if (ts.some((t) => L6.fraud.test(t.w))) ts = ts.map((t) => L6.fraud.test(t.w) ? { ...t, soft: false, aside: false } : { ...t, soft: true, aside: true });
    const its = focus || (p && !L6.across.test(low) && fits(p) ? [p.id] : null);
    if (its && L6.scholar.test(low) && !L6.gks.test(low) && !all.some((l) => l.least !== null && its.includes(l.it.program))) ts = ts.filter((t) => !t.grade && !/토픽|topik/i.test(t.w));
    if (ts.length && ts.every((t) => t.soft)) ts = ts.map((t) => ({ ...t, soft: false }));
    const visa = told((s) => {
      const c = [...s.matchAll(L6.code)].map((m) => [m[1].toUpperCase(), m[2]]);
      return c.length || L6.otherVisa.test(s) ? [c] : [];
    })[0] || null, codes = visa || [];
    const other = visa && !codes.some(([a, n]) => a === "D" && /^[24]$/.test(n)) ? codes : null;
    const kinds = new Set(stage ? [stage] : programs2.filter((x) => (focus || (p ? [p.id] : [])).includes(x.id)).map((x) => x.level));
    if (!other && kinds.size === 1 && !wants.some(([k]) => k === "who")) wants.push(["who", L6.conds.who, [kinds.has("language") ? "lang" : "degree"]]);
    const staying = (s) => [L6.extend, L6.change].find((re) => re.test(s)), onVisa = ts.every((t) => t.soft || t.aside || L6.docs.test(t.w) || L6.whole.test(t.w) || L6.balance.test(t.w));
    const stay = L6.abroad.test(low) ? null : staying(head) || onVisa && staying(low) || null;
    const grades = told((s) => {
      const read2 = (x) => [...new Set([...x.matchAll(L6.grade)].map((m) => m[1]))], sure = s.replace(L6.aimGrade, " "), now2 = read2(sure.replace(L6.wasGrade, " ")), g = [now2, read2(sure).slice(-1), read2(s).slice(-1)].find((x) => x.length) || [];
      return g.length || !L6.noGrade.test(s) ? g : ["0"];
    });
    const listAsk = L6.docs.test(low) && (!dated || L6.which.test(low)), papers = listAsk && !other && !L6.gks.test(low) && !forms.some((f) => f.aim) && ts.every((t) => t.soft || L6.docs.test(t.w) || L6.whole.test(t.w)) ? L6.forVisa.test(low) ? "visa" : "school" : "";
    const entries = dated || L6.opens.test(low) ? wants.filter(([k]) => k === "intake" || k === "entry") : [];
    const far = absent || L6.own.test(head) ? [] : ts.filter((t) => !t.aside && L6.far.test(t.w));
    return { low, far, forms, dated, mixed: said === "both" || new Set((focus || []).map((id) => id.split("-")[0])).size > 1, focus, near: near2, absent, fits, overview: absent ? "" : overview, across: !focus && L6.across.test(low), ts, shapeOnly, desk: deskOnly ? desk : null, wants, entry: entries, due: papersDue ? due : null, codes, other, stay, studyVisa, grade: grades.length === 1 ? Number(grades[0]) : NaN, listAsk, papers };
  }
  function goOf(it) {
    const sc = String(it.screen || "");
    if (sc.startsWith("univDetail/")) return { action: "univOpen", id: sc.slice(11) };
    if (sc.startsWith("post/")) return { action: "postOpen", id: sc.slice(5) };
    if (sc === "path" || sc.startsWith("path/")) return { action: "nav", page: "path" };
    if (it.program) return { action: "univOpen", id: it.program };
    return null;
  }
  var PART = /-(apply|costs|scholarship)$|^docs-/;
  var show = ({ it, i, line, title, papers = null }, score) => ({ key: `${it.id}#${i}`, item: it.id, kind: it.kind, program: it.program, line, papers, title, score, checked: it.checked || "", src: it.source || "", go: goOf(it) });
  function scorer(ask, { L: L6, programs: programs2, p, rules: rules2, all }) {
    const { low, forms, dated, focus, fits, across, ts, shapeOnly, desk, wants, codes, other, stay, grade, listAsk } = ask, N = all.length;
    const turn = wants.find(([k]) => k === "round")?.[2] || [];
    const w = ts.map((t) => (t.n ? Math.log((N + 1) / (1 + t.n)) : W.unknown) * (t.aside ? t.soft ? W.aside : W.before : t.soft ? W.soft : 1)), sum = (on) => on.reduce((a, x, k) => a + (x && !ts[k].aside ? w[k] : 0), 0), total = sum(w) || 1;
    const hard = (on) => on.filter((x, k) => x && !ts[k].soft).length, core = (on) => on.filter((x, k) => x && !ts[k].soft && !ts[k].aside).length, need = ts.filter((t) => !t.soft && !t.aside).length, known = ts.filter((t) => t.n && !t.soft && !t.aside).length;
    const musts = forms.filter((f) => f.must), both = musts.every((f) => f.coin) && forms.some((f) => f.day), orDay = (s) => both && forms.some((f) => f.day && f.is.test(s)), fit = (s) => forms.length ? forms.filter((f) => f.is.test(s)).length / forms.length : 1, noShape = forms.some((f) => f.sure) ? W.noSureShape : W.noShape;
    const pairs = ts.slice(1).flatMap((t, k) => ts[k].says.flatMap((a) => t.says.map((b) => [a, b])));
    for (const f of forms) for (const b of f.says || []) for (const a of ts.at(-1).says) pairs.push([a, b]);
    const own = focus ? programs2.filter((x) => focus.includes(x.id)) : p ? [p] : [], mainOwn = own.find((x) => x.id === p?.id) || (new Set(own.map((x) => x.visa)).size === 1 ? own[0] : null);
    const visaAsk = ask.studyVisa || mainOwn?.visa, areaAsk = wants.find(([k]) => k === "area")?.[2][0];
    const fin = areaAsk || mainOwn?.visa === visaAsk ? financeRule(rules2 || [], visaAsk, areaAsk || mainOwn?.region) : null;
    const anyUg = programs2.some((x) => x.level !== "language" && ask.fits(x));
    const gks = L6.gks.test(low), papers = L6.papers.test(low), forVisa = L6.forVisa.test(low) && (!focus || papers && low.includes(L6.visa)), names = ts.filter((t) => t.n && L6.entity.test(t.w));
    const making = L6.make.test(low) && !L6.copy.test(low), scope = L6.scope.filter(([, re]) => !re.test(low)).map(([re]) => re);
    const ofCode = ([a, n], s) => new RegExp(`(?<![a-z])${a}-?${n}(?!\\d)`, "i").test(s) || a === "F" && L6.series.test(s), ofOther = (s) => other.some((c) => ofCode(c, s)) || !other.length && L6.otherVisa.test(s);
    const strict = Boolean(other) && (L6.docs.test(low) || L6.balance.test(low) || musts.length > 0);
    const best = /* @__PURE__ */ new Map();
    for (const l of all) if (l.least !== null && l.least <= grade) best.set(l.it.id, Math.max(best.get(l.it.id) ?? -1, l.least));
    const entry2 = (!Number.isNaN(grade) || L6.noGrade.test(low)) && L6.opens.test(low) && !L6.scholar.test(low);
    const graded = (l) => l.least !== null && !Number.isNaN(grade), met1 = (l, s, t) => t.grade && graded(l) ? best.get(l.it.id) === l.least : hit(s, t.set);
    const condOf = (l, s) => wants.reduce((v, [k, c, want]) => {
      const { on, or, whole, title, up = 0, must, many, blind, only: only2, none, same = W.cond, about } = COND[k];
      if (about && !about.test(l.title)) return 0;
      if (on && !on(l)) return v;
      const top2 = whole || title ? [...new Set(valuesOf(c, l.lowTitle, 1))] : [], said = top2.length === 1 ? top2 : title ? [] : [s, ...[l.low, l.lowTitle].slice(0, up)].map((x) => valuesOf(c, x, 1)).find((x) => x.length) || [], has = said.length || !or ? said : or(l).filter(Boolean);
      if (!has.length) return v * (blind?.test(l.low) && !valuesOf(c, l.low, 1).length ? 0 : !only2 || only2.test(s) ? none || W.noCond : 1);
      if (has.some((x) => want.includes(x))) return v * (c.range && !want.some((x) => new RegExp(`(?<!\\d)${x}(?!\\d)`).test(`${l.low} ${l.lowTitle}`)) ? 1 : same);
      return v * (must === true || wants.some(([x]) => x === must) ? 0 : many && new Set(valuesOf(c, l.low, 1)).size > 1 ? W.noCond : W.offCond);
    }, graded(l) ? best.get(l.it.id) === l.least ? W.cond : W.offCond : 1);
    const theirs = (l) => wants.some(([k, c, want]) => COND[k].same && (!COND[k].on || COND[k].on(l)) && valuesOf(c, l.low, 1).some((x) => want.includes(x)));
    const vitals = ts.map((t, k) => L6.vital.test(t.w) && !t.aside ? k : -1).filter((k) => k >= 0), vital = vitals.length ? (l) => {
      const met = either(l);
      return vitals.every((k) => met[k]);
    } : null;
    const tierOf = (s) => L6.gr.test(s) ? "gr" : L6.ug.test(s) ? "ug" : "", tier = tierOf(low);
    const seen = new Map(all.map((l) => [l, [ts.map((t) => met1(l, l.low, t)), ts.map((t) => hit(l.lowTitle, t.set))]])), either = (l) => {
      const [a, b] = seen.get(l);
      return a.map((x, k) => x || b[k]);
    };
    const key = ts.reduce((a, t, k) => t.n && !t.soft && !t.aside && t.n <= W.rare && (a < 0 || t.n < ts[a].n) ? k : a, -1), fullest = /* @__PURE__ */ new Map();
    for (const l of all) if (l.i !== "all") fullest.set(l.it.id, Math.max(fullest.get(l.it.id) || 0, core(either(l))));
    const when = L6.asks.filter((f) => f.day).at(-1), hasDay = (s) => when.is.test(s), dates = new Set(dated ? all.filter((l) => l.it.program && hasDay(l.low) && hard(seen.get(l)[0])).map((l) => l.it.program) : []);
    const visaLine = (it) => it.kind === "rule" || /^docs?-visa-/.test(it.id), visaOf = (it) => it.title.ko.match(/\((D-[24])/)?.[1];
    const list = (l) => l.i === "all" && !(stay && visaLine(l.it)) && (ask.papers === "visa" ? visaLine(l.it) && (!visaAsk || visaOf(l.it) === visaAsk) : ask.papers === "school" && Boolean(l.it.program) && (focus ? focus.includes(l.it.program) : p && !across && fits(p) ? l.it.program === p.id : fits(programs2.find((x) => x.id === l.it.program))));
    const askedOf = (part) => dated ? part.events.filter((e) => ts.some((t) => !t.aside && hit(e.s, t.set))) : [];
    const gone = (l) => {
      const es = l.parts.flatMap(askedOf);
      return es.length && es.every((e) => e.gone) ? es.map((e) => e.last).sort().at(-1) : "";
    };
    return { list, gone, score: (l) => {
      const { it, low: ll, lowTitle, about } = l;
      if (making && L6.name.test(ll) && L6.copy.test(ll)) return 0;
      if (!focus && p && it.program && it.program !== p.id && !across && fits(p) && PART.test(it.id)) return 0;
      if (desk && !desk(l) || l.i === "all" && !listAsk || focus && it.program && !focus.includes(it.program) || (focus || ts.some((t) => L6.age.test(t.w))) && !gks && (dated || !L6.scholar.test(low)) && L6.gks.test(lowTitle)) return 0;
      if (ask.far.length && (it.program || dated && it.kind === "channel") && !ask.far.some((t) => hit(ll, t.set) || hit(lowTitle, t.set) || L6.scholar.test(t.w) && L6.gks.test(lowTitle))) return 0;
      if (making && ask.far.length && it.id.startsWith("doc-") && L6.copied.test(lowTitle)) return 0;
      if (musts.length && !musts.every((f) => f.must.test(ll)) && !orDay(ll) || vital && !vital(l)) return 0;
      if (l.rounds && turn.length && ![...l.rounds, ...valuesOf(L6.conds.round, ll, 1)].some((x) => turn.includes(x))) return 0;
      if (other && visaLine(it) || strict && !ofOther(ll) && !ofOther(lowTitle) || stay && (visaLine(it) || !stay.test(ll) || scope.some((re) => re.test(lowTitle)) || !codes.every((c) => ofCode(c, ll)))) return 0;
      if (ask.studyVisa && it.kind === "channel") {
        const tag2 = it.title.ko.match(/\(([C-H]-\d+)\)/)?.[1];
        if (tag2 && tag2 !== ask.studyVisa && !/D-[24]/.test(it.title.ko) && scope.some((re) => re.test(lowTitle))) return 0;
      }
      const [inLine, inTop] = seen.get(l), met = either(l), on = ts.map((t) => hit(about, t.set)), cover = sum(met) / total;
      const mine = Boolean(focus?.includes(it.program)), main = hard(on) > 0, titled = it.kind === "channel" && known > (theirs(l) || names.length && forms.length && fit(ll) === 1 || forms.some((f) => f.all && f.must?.test(ll)) ? 0 : 1) && core(on) === known;
      if (!hard(inLine) && !titled && !(main && mine) || hard(met) < Math.min(mine ? 1 : 2, need) || cover < W.reach) return 0;
      const inTitle = titled ? W.titled : W.title, lineFit = fit(ll);
      let s = 0;
      for (const part of l.parts) {
        let v = condOf(l, part.s) * ts.reduce((a, t, k) => a + w[k] * (met1(l, part.s, t) ? part.label && hit(part.label, t.set) ? W.label : 1 : Math.max(inLine[k] ? W.line : 0, inTop[k] ? inTitle : 0)), 0);
        v *= noShape + (1 - noShape) * Math.max(fit(part.s), lineFit * W.shapeLine);
        const asked = askedOf(part);
        if (dated || l.event) v *= !asked.length ? part.past : asked.every((e) => e.gone) ? W.past : 1;
        if (dated && part.label && !ts.some((t) => hit(part.label, t.set))) v *= W.otherLabel;
        if (dated && ts.some((t, k) => L6.act.test(t.w) && inLine[k] && !met1(l, part.s, t))) v *= W.otherPart;
        if (scope.some((re) => re.test(part.s) && !re.test(lowTitle))) v *= W.otherScope;
        s = Math.max(s, v / (1 - W.length + W.length * (Math.max(part.len, L6.avg) / L6.avg)));
      }
      s *= (W.cover + (1 - W.cover) * cover) * (l.event && !dated && it.kind === "channel" ? W.eventLine : 1);
      for (const x of l.head ? [ll] : [ll, about]) if (pairs.some(([a, b]) => near(x, a, b, L6.gap))) s *= W.adjacent;
      if (l.i === "all") s *= W.listed * (ask.papers ? 1 : W.notList);
      else if (L6.name.test(ll)) s *= W.nameLine;
      else if (l.head) s *= W.headLine;
      else if (l.origin) s *= W.originLine;
      const visa = visaOf(it), area = /-(local|metro)$/.test(it.id), owner = it.program ? programs2.find((x) => x.id === it.program) : null;
      if (focus) s *= !it.program ? forVisa && visaLine(it) ? 1 : dated && !L6.forVisa.test(low) && visaLine(it) ? W.offVisa : W.offShared : W.focus * (focus.length > 1 && it.program === p?.id ? W.chosen : 1);
      else if (it.program && p && !across && fits(p)) s *= it.program === p.id ? W.chosen : W.otherProgram;
      else if (it.kind === "rule" && (main || shapeOnly)) s *= !p ? W.moneyRule : fin && it.id === `rule-${fin.id}` ? W.myRule : visa === visaAsk ? area ? W.otherAreaRule : W.myVisaRule : 1;
      if (!focus && owner && !fits(owner)) s *= W.otherLevel;
      if (!it.program && visa && visa !== (visaAsk || "D-2")) s *= visaAsk ? W.otherVisa : W.noVisa;
      if (area && !areaAsk && !programs2.some((x) => it.id.endsWith(`-${x.region}`))) s *= W.noRegion;
      if (it.kind === "rule" && !main && !shapeOnly) s *= W.rule;
      const theme = on.reduce((a, x, k) => a + (x ? w[k] : 0), 0) / w.reduce((a, b) => a + b, 0);
      if (it.kind === "channel") {
        const other2 = tierOf(lowTitle);
        s *= W.news * (1 - W.order * l.i);
        if (other2 && other2 !== (tier || "ug")) s *= tier ? W.otherLevel : W.grad;
        if (dated && L6.done.test(lowTitle)) s *= W.closedPost;
      }
      if (it.kind === "help" && theme < 0.5) s *= W.help;
      if (it.id.startsWith("doc-")) {
        if (!papers && (it.program || !on.some((x, k) => x && !ts[k].soft && ts[k].n <= W.rare))) s *= W.notPaper;
        else if (!on.some((x, k) => x && !ts[k].soft && ts[k].w !== L6.visa)) s *= W.doc * (l.again ? W.repeated : 1);
      }
      if (dated && lineFit === 1 && L6.dateRule.test(ll)) s *= W.cond;
      if (forVisa && it.program && it.id.startsWith("doc")) s *= W.notVisa;
      if (gks && !L6.gks.test(ll) && !L6.gks.test(lowTitle)) s *= W.noName;
      if (entry2 && it.id === `prog-${it.program}` && /topik/i.test(ll)) s *= W.cond;
      if (names.some((t) => !hit(ll, t.set) && !hit(lowTitle, t.set))) s *= W.noName;
      if (l.i !== "all" && core(met) < fullest.get(it.id)) s *= W.missing;
      if (key >= 0 && !met[key]) s *= W.key;
      if (dated && l.over && !(it.program && it.id.endsWith("-apply"))) s *= W.pastPost;
      if (known && dates.has(it.program) && !hasDay(ll)) s *= W.noDate;
      if (dated && ts.some((t, k) => L6.act.test(t.w) && !inLine[k]) || ask.due && l.season && !ask.due(l)) s *= W.otherEvent;
      if (scope.some((re) => re.test(lowTitle))) s *= W.otherScope;
      if (l.rounds?.some((x) => turn.includes(x))) s *= W.missing;
      if (!(mine && focus.length === 1) && it.program !== p?.id && (L6.blank.test(ll) || anyUg && L6.none.test(ll))) s *= W.blank;
      return s * (1 + (it.kind === "doc" ? W.docTheme : W.theme) * theme);
    } };
  }
  function findEvidence(raw, o = {}) {
    const en = o.lang === "en", L6 = en ? EN : KO, programs2 = o.programs || [], data = linesOf(o.now || /* @__PURE__ */ new Date(), en), all = data.lines;
    const q = maskAsk(String(raw ?? "").trim().slice(0, 2e3)).replaceAll(MASK_TOKEN, L6.masked).slice(0, 500), chosen = programs2.find((x) => x.id === o.target) || null;
    const reply = (hits2, ids = []) => ({ q, hits: hits2, count: programs2.length, focus: programs2.filter((x) => ids.includes(x.id)).map((x) => fullName2(x, en)).join(", ") });
    const ask = readAsk(q, { L: L6, en, programs: programs2, p: chosen, data }), { focus, ts } = ask, p = ask.near || chosen;
    const outside = all.find((l) => l.it.id === "help-programs" && l.i === 1), guide = ask.absent ? outside : null;
    const line = (id, i) => all.find((l) => l.it.id === id && l.i === i);
    if (ask.overview) return reply((ask.overview === "start" ? [line("help-programs", 0), line("help-app-what", 0), line("help-app-what", 1)] : ask.overview === "path" ? [line("help-programs", 0)] : programs2.filter(ask.fits).sort((a, b) => (b.id === p?.id) - (a.id === p?.id)).slice(0, 4).map((x) => all.find((l) => l.it.id === `prog-${x.id}` && l.i === (ask.overview === "span" ? 1 : 0)))).filter(Boolean).map((l) => show(l, 1)));
    if (!ts.some((t) => t.n)) {
      if (!focus || ts.length) return reply(guide ? [show(guide, 1)] : []);
      return reply(all.filter((l) => focus.some((id) => l.it.id === `prog-${id}`) && l.i > 0 && l.i < 5).sort((a, b) => ask.mixed ? a.i - b.i : 0).slice(0, 4).map((l) => show(l, 1)), focus);
    }
    const round = ask.wants.find(([k]) => k === "topik");
    if (round && !all.some((l) => valuesOf(round[1], l.low, 1).some((x) => round[2].includes(x)))) return reply([]);
    const turn = ask.wants.find(([k]) => k === "round"), of = turn && (ask.dated || ts.some((t) => L6.taking.test(t.w))) && !ask.absent ? [...new Set(all.filter((l) => (focus || []).includes(l.it.program) && l.it.id.endsWith("-apply")).flatMap((l) => valuesOf(turn[1], l.low, 1)))] : [];
    if (of.length && !of.some((x) => turn[2].includes(x))) return reply([], focus);
    const { score, list, gone } = scorer(ask, { L: L6, programs: programs2, p, rules: o.rules, all });
    const ranked = all.map((l) => [l, score(l)]).filter(([, s]) => s > 0).sort(([a, x], [b, y]) => y - x || (a.last && b.last ? b.last.localeCompare(a.last) : 0));
    if (ask.dated && !turn) for (const id of new Set(ranked.map(([l]) => l.it.id))) {
      const at = ranked.flatMap(([l], i) => l.it.id === id && gone(l) ? [i] : []), late = at.map((i) => ranked[i][0]).sort((a, b) => gone(b).localeCompare(gone(a)) || b.i - a.i);
      at.forEach((i, k) => {
        ranked[i] = [late[k], ranked[i][1]];
      });
    }
    let hits = ranked.map(([l, s]) => show(l, s));
    const top2 = hits[0]?.score || 0, lead = (ls) => {
      const keys = new Set(ls.map((l) => `${l.it.id}#${l.i}`));
      hits = [...ls.map((l) => show(l, Math.max(top2, 1))), ...hits.filter((h) => !keys.has(h.key))];
    };
    if (ask.papers) lead(all.filter(list).sort((a, b) => (b.it.program === p?.id) - (a.it.program === p?.id)));
    const its = focus || (p && ask.fits(p) ? [p.id] : null), pool = programs2.filter((x) => its ? its.includes(x.id) : ask.fits(x)).map((x) => x.id), dated = all.filter((l) => l.season && pool.includes(l.it.program));
    const same = (says) => (l) => ask.entry.every(([k, c, want]) => want.some((x) => k === "entry" ? l.entry === x : l.season === x || says && c.is[x][1].test(l.low)));
    if (ask.entry.length && outside && !ask.absent && !dated.some(same(false)) && (its || !ts.some((t) => L6.entity.test(t.w)))) {
      const told = dated.filter(same(true));
      if (!told.length || !ask.forms.some((f) => f.coin)) lead(told.length ? told.slice(0, 1) : [...all.filter((l) => its?.some((id) => l.it.id === `prog-${id}`) && l.i === 1), outside]);
    }
    if (ask.absent) {
      const led = ask.absent === "level" || !hits.length || Boolean(hits[0].program) || ask.absent === "name" && (hits[0].kind !== "channel" || L6.campus.test(q) && !L6.gks.test(ask.low));
      hits = hits.filter((h) => !h.program);
      if (led && guide) lead([guide]);
    }
    const out = [], per = /* @__PURE__ */ new Map();
    for (const h of hits) {
      if (out.length >= 4 || h.score < Math.max(W.floor, top2 * W.ratio)) break;
      const n = per.get(h.item) || 0;
      if (n >= 2) continue;
      per.set(h.item, n + 1);
      out.push(h);
    }
    const mine = focus || (p && !ask.across && ask.fits(p) ? [p.id] : []), own = !out.some((h) => mine.includes(h.program)) && hits.find((h) => mine.includes(h.program) && h.score >= Math.max(W.floor, top2 * W.ownRatio));
    if (own) out.splice(3, 1, own);
    return reply(out, focus || mine.filter((id) => out.some((h) => h.program === id)));
  }

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/match.mjs
  var MATCH_KEYS = Object.freeze(["education", "grade", "topik", "finance"]);

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/study-ui.mjs
  var STUDY_FILTERS = Object.freeze(["all", "fit", "language", "undergraduate"]);
  var svg = (p) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${p}</svg>`;
  var GO = svg('<path d="M4 10h11.5M11 5.5 15.5 10 11 14.5"/>');
  var BACK = svg('<path d="M12.5 4.5 7 10l5.5 5.5"/>');
  var NEXT = svg('<path d="M7.5 4.5 13 10l-5.5 5.5"/>');
  var mark = (d) => `<svg class="jb-mk" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="8" fill="currentColor"/>${d}</svg>`;
  var MARK = {
    ok: mark('<path d="m4.7 8.3 2.2 2.1 4.4-4.6" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'),
    lack: mark('<path d="M4.9 8h6.2" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>'),
    check: mark('<path d="M6.3 6.4a1.8 1.8 0 1 1 2.5 1.7c-.5.2-.8.6-.8 1.1v.2" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/><circle cx="8" cy="11.7" r="1" fill="#fff"/>')
  };

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/work-hours.mjs
  var POLICY = Object.freeze({
    status: "in-force",
    label: "시행 중",
    checkedAt: "2026-12-25",
    sources: Object.freeze([
      Object.freeze({ title: "Study in Korea 시간제 취업 안내", url: "https://www.studyinkorea.go.kr/ko/life/residenceAndStayInfo.do" }),
      Object.freeze({ title: "하이코리아 체류민원 자격별 안내 매뉴얼 2026-12-04판", url: "https://www.hikorea.go.kr/board/BoardNtcDetailR.pt?BBS_SEQ=1&BBS_GB_CD=BS10&NTCCTT_SEQ=1062&page=1" }),
      // 법령 열람 기록 날짜는 docs/시즌1_이야기지도_20261104.md §11-4에 따른다.
      Object.freeze({ title: "출입국관리법 제20조 체류자격 외 활동", checkedAt: "2026-11-05", url: "https://www.law.go.kr/lsLinkProc.do?joNo=002000&lsClsCd=L&lsNm=%EC%B6%9C%EC%9E%85%EA%B5%AD%EA%B4%80%EB%A6%AC%EB%B2%95&mode=11" })
    ])
  });
  var ANNOUNCEMENT = Object.freeze({
    status: "announced",
    label: "계획 발표",
    title: "시간제 취업 허가 기준 개편",
    announcedOn: "2026-10-07",
    effectiveOn: null,
    checkedAt: "2026-12-25",
    url: "https://www.moj.go.kr/bbs/moj/182/611170/artclView.do"
  });
  var CONDITIONS = Object.freeze([
    "근로계약서와 대학 담당자의 확인을 갖춰 해당 일자리의 허가를 먼저 받아야 합니다. 일터를 바꾸면 새 허가가 필요합니다.",
    "일반적인 아르바이트의 기준입니다. 실제 근무는 개인 허가서의 일터, 시간과 조건을 따라야 합니다.",
    "배달 라이더, 택배 기사, 대리운전은 허가되지 않습니다. 제조업은 한국어 4급 상당 이상의 증빙이 필요합니다.",
    "직전 학기 성적에 따라 허가가 제한될 수 있습니다. 표준 현장실습이나 지역 특례는 별도의 기준을 확인해야 합니다."
  ]);

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/channel-ui.mjs
  var svg2 = (p) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${p}</svg>`;
  var GO2 = svg2('<path d="M4 10h11.5M11 5.5 15.5 10 11 14.5"/>');
  var BACK2 = svg2('<path d="M12.5 4.5 7 10l5.5 5.5"/>');
  var NEXT2 = svg2('<path d="M7.5 4.5 13 10l-5.5 5.5"/>');
  var ICON = {
    topik: svg2('<path d="M4 15.5 13.5 6l1.5 1.5L5.5 17H4z"/><path d="M12 7.5 13.5 9"/>'),
    visa: svg2('<path d="M6 3h6l3 3v11H6z"/><path d="M12 3v3h3M8.5 10h4M8.5 13h4"/>'),
    scholarship: svg2('<path d="M10 3.5l1.9 4 4.3.5-3.2 2.9.9 4.3L10 13.1l-3.9 2.1.9-4.3L3.8 8l4.3-.5z"/>'),
    scam: svg2('<path d="M10 3.5 17 16H3z"/><path d="M10 8.5v3.5M10 14.2v.1"/>'),
    univ: svg2('<path d="M2.5 8 10 4.5 17.5 8 10 11.5z"/><path d="M5.5 9.5v4c1.2 1.2 2.7 1.8 4.5 1.8s3.3-.6 4.5-1.8v-4"/>'),
    jobs: svg2('<path d="M3.5 7h13v9h-13z"/><path d="M7.5 7V5h5v2M3.5 11h13"/>')
  };
  var ON = svg2('<path d="m5 10.4 3.2 3.1L15 6.6"/>');
  var CAL = svg2('<rect x="3.5" y="4.5" width="13" height="12" rx="2"/><path d="M3.5 8.5h13M7 3v3M13 3v3"/>');

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/admission-plan-ui.mjs
  var PREPARATION_DAYS = Object.freeze([0, 3, 7, 14, 30]);

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/service-fees.mjs
  var FEE_STAGES = Object.freeze(["contract", "admission", "enrollment"]);
  var FEE_POLICY_BASIS = "docs/디자인/PATH_유학앱_20261120/3단계_설계.md#유호님이-정하실-것";
  var won = (value) => Number.isSafeInteger(value) && value >= 0;
  var exactStages = (stages) => stages && FEE_STAGES.every((id) => Object.hasOwn(stages, id)) && Object.keys(stages).length === FEE_STAGES.length;
  function totalWon(rows, key) {
    const sum = rows.reduce((total, row) => total + row[key], 0);
    if (!won(sum)) throw new RangeError("Total exceeds safe KRW range");
    return sum;
  }
  function outstandingRefund(paidWon, refundedWon, bps, rounding) {
    const numerator = BigInt(paidWon) * BigInt(bps);
    if (numerator <= BigInt(refundedWon) * 10000n) return 0;
    const remainder = numerator % 10000n;
    const roundUp = remainder !== 0n && (rounding === "ceil" || rounding === "nearest" && remainder >= 5000n);
    return Number(numerator / 10000n) + Number(roundUp) - refundedWon;
  }
  function paymentRefund(payment, terms2, rounding) {
    const { paidWon, refundedWon, reversedWon } = payment;
    const minimum = Math.max(0, paidWon - terms2.feeWon);
    if (minimum > refundedWon || reversedWon !== void 0 && (!won(reversedWon) || reversedWon < minimum || reversedWon > refundedWon)) {
      throw new RangeError("Invalid payment reversal");
    }
    const lower = reversedWon ?? minimum;
    const upper = reversedWon ?? (minimum > 0 ? refundedWon : 0);
    const due = (reversed, roundingRule) => outstandingRefund(
      paidWon - reversed,
      refundedWon - reversed,
      terms2.visaRefusalBps,
      roundingRule
    );
    const least = due(lower, rounding ?? "floor");
    if (least === due(upper, rounding ?? "ceil")) return { amount: least, reason: null };
    const roundingRules = rounding == null ? ["floor", "nearest", "ceil"] : [rounding];
    const needsBreakdown = lower !== upper && roundingRules.some((rule) => due(lower, rule) !== due(upper, rule));
    return { amount: null, reason: needsBreakdown ? "payment-breakdown-unknown" : "rounding-unconfirmed" };
  }
  function calculateServiceFees({ policy = null, payments = null, visaDecision = "pending" } = {}) {
    if (!["pending", "issued", "refused"].includes(visaDecision)) throw new RangeError("Invalid visaDecision");
    const rows = FEE_STAGES.map((id) => ({ id, feeWon: null, paidWon: null, refundedWon: null, refundDueWon: null, refundReason: null }));
    const quote = {
      status: "policy-unconfirmed",
      source: FEE_POLICY_BASIS,
      checkedAt: null,
      stages: rows,
      totalFeeWon: null,
      totalPaidWon: null,
      totalRefundedWon: null,
      refundDueWon: null
    };
    if (policy?.status !== "confirmed") return quote;
    if (typeof policy.reference !== "string" || !policy.reference.trim() || !isDay(policy.checkedAt) || !exactStages(policy.stages)) throw new TypeError("Invalid confirmed fee policy or source");
    if (policy.rounding != null && !["floor", "ceil", "nearest"].includes(policy.rounding)) throw new RangeError("Invalid KRW rounding");
    for (const row of rows) {
      const stage = policy.stages[row.id];
      if (!won(stage?.feeWon) || !Number.isInteger(stage.visaRefusalBps) || stage.visaRefusalBps < 0 || stage.visaRefusalBps > 1e4) throw new RangeError("Invalid fee terms: " + row.id);
      row.feeWon = stage.feeWon;
    }
    quote.source = policy.reference;
    quote.checkedAt = policy.checkedAt;
    quote.totalFeeWon = totalWon(rows, "feeWon");
    quote.status = "payments-unknown";
    if (payments == null) return quote;
    if (payments.policyRef !== policy.reference || !exactStages(payments.stages)) throw new TypeError("Payments must match the fee policy and its three stages");
    for (const row of rows) {
      const payment = payments.stages[row.id];
      if (!won(payment?.paidWon) || !won(payment.refundedWon) || payment.refundedWon > payment.paidWon) throw new RangeError("Invalid payment record: " + row.id);
      row.paidWon = payment.paidWon;
      row.refundedWon = payment.refundedWon;
      const refund = paymentRefund(payment, policy.stages[row.id], policy.rounding);
      if (visaDecision === "refused") {
        row.refundDueWon = refund.amount;
        row.refundReason = refund.reason;
      }
    }
    quote.totalPaidWon = totalWon(rows, "paidWon");
    quote.totalRefundedWon = totalWon(rows, "refundedWon");
    quote.status = "calculated";
    if (visaDecision === "refused") {
      const unresolved = rows.find((row) => row.refundReason);
      if (unresolved) quote.status = unresolved.refundReason;
      else quote.refundDueWon = totalWon(rows, "refundDueWon");
    }
    return quote;
  }

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/service-fees-ui.mjs
  var defaultQuote = calculateServiceFees();
  var VISA_DECISIONS = Object.freeze(["pending", "issued", "refused"]);
  var ROUNDING_RULES = Object.freeze(["", "floor", "nearest", "ceil"]);
  var STAGE_FIELDS = Object.freeze(["feeWon", "visaRefusalRate", "paidWon", "refundedWon", "reversedWon"]);
  var TOP_FIELDS = Object.freeze(["checkedAt", "visaDecision", "rounding"]);
  var STATE_KEYS = Object.freeze(["open", "checkedAt", "visaDecision", "rounding", "stages", "submitted"]);
  var STAGE_LABELS = Object.freeze({
    contract: { ko: "계약 단계", en: "Contract stage" },
    admission: { ko: "합격 단계", en: "Admission stage" },
    enrollment: { ko: "비자 뒤 입학 준비 단계", en: "Post-visa enrollment stage" }
  });
  var VISA_LABELS = Object.freeze({
    pending: {
      ko: "비자 신청 전이거나 심사 중이라 거절 환불이 없어요",
      en: "Not applied yet or still under review, so no refusal refund"
    },
    issued: {
      ko: "비자가 나와서 거절 환불이 없어요",
      en: "Visa issued, so no refusal refund"
    },
    refused: {
      ko: "비자가 거절돼서 계약서의 거절 환불률을 적용해요",
      en: "Visa refused, so the contract refusal rate applies"
    }
  });
  var ROUNDING_LABELS = Object.freeze({
    "": { ko: "계약서에 적혀 있지 않아 아직 몰라요", en: "Not stated in the contract yet" },
    floor: { ko: "1원 미만 버림", en: "Drop amounts under 1 KRW" },
    nearest: { ko: "1원 단위 반올림", en: "Round to the nearest 1 KRW" },
    ceil: { ko: "1원 미만 올림", en: "Round amounts under 1 KRW up" }
  });

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/interview-shape.mjs
  var INTERVIEW_LANGS = Object.freeze(["ko", "en", "mn"]);
  var INTERVIEW_STATUSES = Object.freeze(["done", "refused", "limit", "busy", "unavailable", "done_before"]);
  var INTERVIEW_PROGRAMS = Object.freeze({ "jbnu-ug": "전북대학교", "wku-ug": "원광대학교", "jj-ug": "전주대학교" });
  var track = (id, name, main, followups, about) => Object.freeze({ id, name, main, followups: Object.freeze(followups), about });
  var TRACKS = Object.freeze([
    track(
      "motive",
      "지원한 이유",
      "우리 학교에 지원한 이유를 말씀해 주세요.",
      ["그렇게 생각하게 된 계기를 한 가지 이야기해 주세요.", "다른 나라가 아니라 한국을 고른 이유는 무엇입니까?"],
      "why the applicant wants to study at this Korean university"
    ),
    track(
      "study",
      "공부할 계획",
      "입학하면 무엇을 어떻게 공부하고 싶습니까?",
      ["그 공부를 위해 지금 준비하고 있는 것은 무엇입니까?", "수업을 듣다가 모르는 것이 있으면 어떻게 하겠습니까?"],
      "what the applicant wants to study after admission and how"
    ),
    track(
      "life",
      "한국 생활",
      "한국에서 혼자 생활할 때 가장 신경 쓸 것은 무엇입니까?",
      ["그 일을 위해 어떤 준비를 하겠습니까?", "힘든 일이 생기면 누구와 어떻게 이야기하겠습니까?"],
      "how the applicant will manage daily life and adapt in Korea"
    )
  ]);
  var TRACK_IDS = Object.freeze(TRACKS.map((t) => t.id));
  var BLOCKED = new RegExp("(합격|점수|(?<![가-힣])만점|(?<![가-힣])비자)", "u");

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/path-ui.mjs
  var svg3 = (p) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${p}</svg>`;
  var GO3 = svg3('<path d="M4 10h11.5M11 5.5 15.5 10 11 14.5"/>');
  var BACK3 = svg3('<path d="M12.5 4.5 7 10l5.5 5.5"/>');
  var ON2 = svg3('<path d="m5 10.4 3.2 3.1L15 6.6"/>');
  var PATH_TEXT = Object.freeze({
    mark: ["「준비했어요」는 내가 표시한 것이에요. 대학이나 비자신청센터(KVAC)가 확인한 것이 아니에요.", "“Ready” is your own mark. It is not a check by the university or the visa center (KVAC)."],
    full: ["표시가 예순 개라 더 넣을 수 없어요. 다른 과정의 표시를 뺀 뒤 넣어 주세요.", "You already have 60 marks. Remove some from another program first."],
    recheck: ["준비 표시 뒤에 서류 요건이 바뀌었어요. 다시 확인해 주세요.", "The document requirements changed after you marked it ready. Check them again."]
  });

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/prep-ui.mjs
  var svg4 = (p) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${p}</svg>`;
  var GO4 = svg4('<path d="M4 10h11.5M11 5.5 15.5 10 11 14.5"/>');
  var DOWN = svg4('<path d="m5.5 8 4.5 4.5L14.5 8"/>');
  var ON3 = svg4('<path d="m5 10.4 3.2 3.1L15 6.6"/>');
  var QUICK_START = Object.freeze(["wku-ug", "jj-ug", "jbnu-ug"]);

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/view-text.mjs
  var VIEW_TEXT = Object.freeze({
    // ── 틀: 머리줄, 메뉴, 더 보기 시트 ──
    "nav.label": ["PATH 메뉴", "PATH menu"],
    "nav.today": ["내 길", "My path"],
    "nav.univ": ["대학", "Schools"],
    "nav.path": ["서류", "Documents"],
    "nav.practice": ["연습", "Practice"],
    "nav.arrival": ["정착", "Settling in"],
    "nav.explore": ["일자리", "Jobs"],
    "nav.ask": ["물어보기", "Ask"],
    "nav.more": ["더 보기", "More"],
    "nav.news": ["소식", "News"],
    "nav.me": ["내 정보", "Profile"],
    "bar.home": ["SYNK PATH, 내 길로 가기", "SYNK PATH, go to My path"],
    "bar.find": ["찾기", "Search"],
    "bar.skip": ["본문으로 건너뛰기", "Skip to main content"],
    "more.topik": ["한국어", "Korean"],
    "more.edu": ["학력", "Education"],
    "more.unset": ["아직 안 넣음", "Not added yet"],
    "more.noTopik": ["급수 없음", "No TOPIK level"],
    "more.change": ["내 조건 바꾸기", "Edit my details"],
    "more.store": ["지금은 임시로 저장돼요. 로그인하면 다른 기기에서도 볼 수 있어요.", "Saved temporarily for now. Sign in to continue on your other devices."],
    "fold.open": ["펼치기", "Show"],
    "fold.close": ["접기", "Hide"],
    "close": ["닫기", "Close"],
    // ── 첫 화면: 목표 세 줄 가운데 하나를 누르면 바로 들어간다 ──
    "ob.capTitle": ["한국 유학부터 첫 출근까지", "From studying in Korea to your first day at work"],
    "ob.capSub": ["지금 할 일을 한 걸음씩 짚어 드려요.", "See what to do next, one step at a time."],
    "ob.lead": ["하나를 누르면 바로 시작해요. 나중에 바꿀 수 있어요.", "Tap one to start right away. You can change it later."],
    "ob.study": ["한국 유학을 준비하고 있어요", "I want to study in Korea"],
    "ob.studySub": ["내 급수에 맞는 대학, 원서 마감, 낼 서류", "Schools for your TOPIK level, deadlines and documents"],
    "ob.student": ["한국에서 공부하고 있어요", "I am studying in Korea now"],
    "ob.studentSub": ["도착한 뒤 90일 동안 할 일, 체류 기한, 아르바이트", "Your first 90 days, visa dates and part-time work"],
    "ob.job": ["한국에서 일하고 싶어요", "I want to work in Korea"],
    "ob.jobSub": ["회사가 올린 공고, 일터에서 쓰는 한국어 연습", "Postings from companies and Korean practice for work"],
    // ── 내 길: 다섯 걸음 ──
    "road.label": ["한국 유학 다섯 걸음", "Five steps to Korea"],
    "road.now": ["지금 단계", "You are here"],
    "road.prev": ["앞 단계", "Earlier step"],
    "road.next": ["다음 단계", "Coming up"],
    "road.back": ["지금 단계로 돌아가기", "Back to your current step"],
    "road.peek": ["이 단계 크게 보기", "View this step"],
    "road.open": ["{step} 화면 열기", "Open {step}"],
    "step.1": ["대학 고르기", "Choose a school"],
    "step.2": ["원서와 서류", "Application documents"],
    "step.3": ["입학 면접", "Admission interview"],
    "step.3r": ["합격 발표", "Admission result"],
    "step.4": ["도착 첫 72시간", "First 72 hours in Korea"],
    "step.5": ["첫 출근", "First day at work"],
    "step.1s": ["대학", "School"],
    "step.2s": ["서류", "Documents"],
    "step.3s": ["면접", "Interview"],
    "step.3rs": ["발표", "Result"],
    "step.4s": ["도착", "Arrival"],
    "step.5s": ["출근", "Work"],
    "s1.none": ["한국어 급수를 고르면 급수에 맞는 과정을 바로 보여 드려요.", "Choose your TOPIK level to see programs that fit your level."],
    "s1.have": ["{p|을} 골랐어요. {term|이에요}.", "You chose {p}, {term}."],
    "s2.before": ["원서 접수는 {range}예요. 그 전에 서류를 다 챙겨 두면 첫날 바로 낼 수 있어요.", "Applications are open {range}. Get your documents ready early so you can apply on day one."],
    "s2.open": ["원서 접수 중이에요. {date}까지 내야 해요.", "Applications are open now. Apply by {date}."],
    "s2.none": ["원서와 함께 낼 서류를 미리 챙겨 둬요.", "Gather the documents you need for your application."],
    "s3.interview": ["{date}에 면접을 봐요.", "The interview is on {date}."],
    "s3.result": ["{date}에 결과가 나오고 {pay}까지 등록금을 내야 해요.", "Results come out on {date}. Tuition is due by {pay}."],
    "s3.resultOnly": ["{date}에 결과가 나와요.", "Results come out on {date}."],
    "s3.none": ["면접과 합격 발표 날짜는 대학이 알려 줘요.", "The school will share the interview and result dates."],
    "s3.noneR": ["합격 발표 날짜는 대학이 알려 줘요.", "The school will share the result date."],
    "s4.text": ["도착하고 3일 안에 할 일이 {n}가지예요. 유심과 교통카드, 숙소 확인서와 긴급번호부터 챙겨요.", "There are {n} things to do in your first three days. Start with a SIM card, a transit card, proof of where you live and emergency numbers."],
    "s5.student": ["아르바이트를 시작하기 전에 시간제 취업 허가를 받아야 해요.", "You need a part-time work permit before you start a part-time job."],
    "s5.job": ["회사가 직접 올린 공고를 보고, 일터에서 쓰는 한국어를 미리 말해 봐요.", "See postings straight from companies and practice the Korean you will need at work."],
    "go.univ": ["대학과 과정 보기", "See schools and programs"],
    "go.path": ["서류 챙기러 가기", "Go to my documents"],
    "go.practice": ["면접 연습하러 가기", "Practice the interview"],
    "go.arrival": ["도착한 뒤 할 일 보기", "See what to do after you arrive"],
    "go.explore": ["일자리 보기", "See jobs"],
    "go.prepare": ["준비 일정 모두 보기", "See the full schedule"],
    // 유학 준비, 과정 있음
    "today.mine": ["내가 고른 과정", "My program"],
    "today.applied": ["원서를 냈어요", "Applied"],
    "today.days": ["일", "{n|day|days}"],
    "docs.apply": ["원서와 함께 낼 서류", "Documents for your application"],
    "docs.left": ["{n}개 가운데 {m}개 남았어요", "{m} of {n} left"],
    "docs.all": ["다 챙겼어요", "All ready"],
    "docs.got": ["챙긴 서류 {n}개", "{n} {n|document|documents} ready"],
    "docs.see": ["서류 모두 보기", "See all documents"],
    "after.h": ["원서를 낸 뒤", "After you apply"],
    "after.src": ["{uni} 모집요강 기준", "Dates from the {uni} guide"],
    "after.docs": ["서류 마감", "Document deadline"],
    "after.interview": ["입학 면접", "Interview"],
    "after.result": ["합격 발표", "Results"],
    "after.pay": ["등록금 마감", "Tuition due"],
    "after.letter": ["표준입학허가서", "Admission letter"],
    "after.originals": ["원본 서류 마감", "Originals due"],
    "after.start": ["수업 시작", "Classes start"],
    "days.left": ["{n}일 남았어요", "{n} {n|day|days} left"],
    "days.today": ["오늘이에요", "Today"],
    "days.past": ["지남", "Passed"],
    "news.h": ["새 소식", "Latest news"],
    "news.src": ["공식 공지 내용이에요", "Based on official notices"],
    "news.new": ["새 글", "New"],
    "news.all": ["소식 모두 보기", "See all news"],
    "checked": ["{date} 확인", "Checked {date}"],
    "dock.ics": ["마감을 달력에 넣기", "Add the deadline to my calendar"],
    "dock.guide": ["모집요강 원문", "Original guide"],
    // 고른 과정의 접수가 끝남
    "road.closed": ["이번 원서 접수는 끝났어요", "Applications for this intake have closed"],
    "closed.sub": ["{date}에 끝났어요. 다음 모집은 대학 공지에서 확인해 주세요.", "Applications closed on {date}. See the school website for the next intake."],
    "closed.open": ["접수 중이거나 곧 열리는 과정", "Programs open now or opening soon"],
    // 목표를 정하지 않음
    "where.cap": ["다섯 걸음 가운데 지금 어디인지 알려 주시면 그 걸음부터 열어 드려요.", "Tell us where you are and we will open My path at that step."],
    "where.h": ["지금 어디쯤이세요?", "Where are you now?"],
    "where.lead": ["하나를 누르면 그 걸음부터 보여 드려요.", "Tap one to start from that step."],
    // 유학 준비, 과정 없음
    "level.h": ["한국어 급수가 어떻게 되세요?", "What is your TOPIK level?"],
    "level.help": ["한국어능력시험(TOPIK) 급수는 1급부터 6급까지 있고 6급이 가장 높아요.", "TOPIK levels run from 1 to 6. Level 6 is the highest."],
    "level.group": ["내 한국어능력시험 급수", "My TOPIK level"],
    "level.unknown": ["모름", "Not sure"],
    "level.none": ["없음", "None"],
    "level.n": ["{n}급", "Level {n}"],
    "level.list": ["급수에 맞는 과정", "Programs that fit your level"],
    "level.listAll": ["살펴볼 수 있는 과정", "Programs to explore"],
    "level.pick": ["누르면 그 과정으로 준비를 시작해요", "Tap one to start preparing for it"],
    "level.cond": ["내 조건 모두 넣기", "Add all my details"],
    // 유학 중
    "stay.askH": ["한국에 언제 도착하세요?", "When do you arrive in Korea?"],
    "stay.askLead": ["날짜를 넣으면 도착한 뒤 90일 동안 할 일의 기한을 알려 드려요. 이미 도착했다면 도착한 날을 넣어 주세요.", "Enter the date to see the deadlines for your first 90 days. If you are already here, enter the day you arrived."],
    "stay.next": ["가장 가까운 기한", "Your next deadline"],
    "stay.until": ["{what}까지", "until {what}"],
    "stay.by": ["{date}까지 해야 해요.", "Do this by {date}."],
    "stay.clear": ["기한이 있는 일은 다 했어요", "Everything with a deadline is done"],
    "stay.more": ["함께 챙길 날짜", "Other dates to watch"],
    // 취업 준비
    "work.h": ["회사가 새로 올린 공고", "New postings from companies"],
    "work.lead": ["지원은 회사 채용 페이지에서 직접 해요.", "Apply directly on the company’s careers page."],
    "work.count": ["공고 {n}건", "{n} {n|posting|postings}"],
    "work.all": ["공고 모두 보기", "See all postings"],
    "work.practice": ["일터에서 쓰는 한국어 연습", "Practice Korean for work"],
    "work.practiceLead": ["장면 속 손님과 동료에게 소리 내어 말해 봐요.", "Speak out loud to the guests and coworkers in each scene."],
    // ── 대학: 사진 글과 숫자 ──
    "u.title": ["대학과 과정", "Schools and programs"],
    "u.kindLang": ["어학 과정, {city}", "Korean language program, {city}"],
    "u.kindUg": ["학부 과정, {city}", "Undergraduate program, {city}"],
    "u.mineCity": ["내가 고른 과정, {city}", "My program, {city}"],
    "fit.full": ["내 조건이 모두 맞아요.", "You meet all requirements."],
    "fit.ok": ["한국어 급수와 학력이 맞아요.", "Your TOPIK level and education fit."],
    "fit.noLevel": ["한국어 급수는 필요 없고, 학력이 맞아요.", "No TOPIK level is needed, and your education fits."],
    "fit.unknown": ["조건을 넣으면 바로 맞춰 봐요.", "Add your details to see if you fit."],
    "fit.miss": ["{what|이} 부족해요.", "Below required {what}."],
    "fit.term": ["{term|이에요}.", "For the {term}."],
    "stat.end": ["끝", "Closed"],
    "stat.endSub": ["이번 접수", "This intake"],
    "stat.until": ["{what}까지", "until {what}"],
    "stat.close": ["원서 마감", "applications close"],
    "stat.open": ["접수 시작", "applications open"],
    "stat.closeN": ["{n}차 원서 마감", "round {n} closes"],
    "stat.fee": ["한 학기 등록금", "Tuition per semester"],
    "stat.level": ["한국어 급수", "TOPIK level"],
    "stat.levelN": ["{n}급 이상", "TOPIK {n}+"],
    "stat.levelNo": ["필요 없음", "Not required"],
    "stat.noClose": ["요강에 마감일 없음", "No closing date in guide"],
    // 급수 한 문장과 목록
    "say.unset": ["아래에서 급수를 고르면 맞는 과정을 짚어 드려요.", "Pick a TOPIK level below to see programs that fit."],
    "say.all": ["TOPIK {n}급이면 {all} 과정 모두 급수가 맞아요.", "TOPIK level {n} fits all {total} programs."],
    "say.some": ["TOPIK {n}급이면 {all} 과정 가운데 {k} 곳은 급수가 맞아요.", "TOPIK level {n} fits {fit} of {total} programs."],
    "say.none": ["TOPIK {n}급으로 지원할 수 있는 과정이 없어요.", "No program here accepts TOPIK level {n}."],
    "say.noAll": ["{all} 과정 모두 급수가 필요 없어요.", "None of the {total} programs need a TOPIK level."],
    "say.noSome": ["{all} 과정 가운데 {k} 곳은 급수가 필요 없어요.", "{fit} of {total} programs do not need a TOPIK level."],
    "say.noNone": ["급수가 없으면 지원할 수 있는 과정이 없어요.", "Every program here needs a TOPIK level."],
    "say.change": ["바꾸기", "Change"],
    "list.mine": ["내가 고른 과정", "My program"],
    "list.rest": ["다른 과정", "Other programs"],
    "list.all": ["과정", "Programs"],
    "list.fee": ["한 학기 등록금", "Tuition per semester"],
    "list.due": ["원서 마감", "Deadline"],
    "list.empty": ["지금 보여 드릴 과정이 없어요.", "There are no programs to show right now."],
    "due.end": ["접수 끝", "Closed"],
    // 좁은 마감 칸에서 「접수」와 「시작」 사이가 아니라 날짜 뒤에서 줄이 바뀌게 붙지 않는 빈칸을 둔다
    "due.from": ["{date} 접수 시작", "Opens {date}"],
    "due.today": ["오늘까지", "Today"],
    "due.left": ["{n}일 남음", "{n} {n|day|days} left"],
    "due.open": ["접수 중", "Open now"],
    "due.check": ["일정 확인 필요", "Check dates"],
    "due.close": ["{date} 마감", "Closes {date}"],
    "row.need": ["TOPIK {n}급 이상 필요", "TOPIK level {n}+ needed"],
    "row.needNo": ["급수 없어도 돼요", "No TOPIK needed"],
    "row.lack": ["{what} 부족", "{what} not enough"],
    // 위 두 줄(fit.miss, row.lack)의 {what}에 들어가는 말. 문구를 확정할 때 함께 보인 그대로다.
    "lack.topik": ["한국어", "Korean level"],
    "lack.education": ["학력", "education"],
    "lack.grade": ["성적", "grades"],
    "lack.finance": ["준비한 돈", "funds"],
    "row.picked": ["비교에 넣음", "In comparison"],
    // 펼친 자세히
    "more.fit": ["내 조건과 맞춰 보기", "How you fit"],
    "more.fitN": ["{n}가지 가운데 {k}가지 맞음", "{k} of {n} fit"],
    "more.cost": ["한 해 비용", "Cost per year"],
    "more.costSub": ["대학이 안내한 금액만 더했어요", "Includes only costs the university lists"],
    "more.costSum": ["첫해 합계", "First-year total"],
    "more.costNone": ["대학 안내 없음", "Not listed"],
    // 비용 줄의 이름과 빠진 비용 한 줄은 지금 대학 자세히 화면(study-ui)의 글을 그대로 옮겼다. 새 겉이 그 화면을 대신한다.
    "cost.tuition": ["등록금", "Tuition"],
    "cost.tuitionLang": ["수업료", "Tuition"],
    "cost.dorm": ["기숙사", "Dormitory"],
    "cost.living": ["생활비", "Living costs"],
    "cost.scholar": ["장학금", "Scholarship"],
    "cost.missing": ["합계에는 {what|이} 빠져 있어요.", "The total does not include {what}."],
    "cost.and": ["{a|과} {b}", "{a} or {b}"],
    "cost.dormName": ["기숙사비", "dormitory fees"],
    "cost.livingName": ["생활비", "living costs"],
    "more.rounds": ["접수 일정", "Application dates"],
    "more.round": ["{n}차 접수", "Round {n}"],
    "more.roundOne": ["접수", "Applications"],
    "more.roundEnd": ["끝남", "Closed"],
    "more.sch": ["신입생 장학금", "Scholarships for new students"],
    "more.schUnset": ["급수를 넣으면 내가 받을 금액을 짚어 드려요", "Add your TOPIK level to see yours"],
    "more.schMine": ["내 급수에 맞는 줄이 굵게 보여요", "Your TOPIK level is shown in bold"],
    "more.schNone": ["지금 급수로 받는 장학금은 없어요", "No scholarship for your TOPIK level"],
    "sch.level": ["TOPIK {n}급 이상", "TOPIK level {n} or higher"],
    "sch.all": ["신입생 모두", "All new students"],
    "sch.off": ["첫 {n}학기 동안 {won}씩 덜 내요", "{won} off each of your first {n} semesters"],
    "sch.offFirst": ["첫 학기 등록금에서 {won} 덜 내요", "{won} off your first semester"],
    "more.full": ["과정 자세히 보기", "Full program details"],
    "act.choose": ["이 과정으로 준비하기", "Prepare for this program"],
    "act.ics": ["마감을 달력에 넣기", "Add the deadline to my calendar"],
    "act.compare": ["비교에 넣기", "Add to comparison"],
    "act.uncompare": ["비교에서 빼기", "Remove from comparison"],
    "u.note1": ["대학이 공개한 모집 요강을 {date}에 확인했어요.", "From public university admission guides, checked on {date}."],
    "u.note2": ["맞춰 본 결과는 참고용이에요. 입학은 대학이 정하고, 비자는 한국 대사관과 출입국사무소가 정해요.", "This check is for reference only. The university decides admission, and the Korean embassy and immigration office decide your visa."],
    "u.photo": ["실제 캠퍼스 사진을 바탕으로 AI가 다시 그린 그림이에요.", "An AI image based on a real photo of the campus."],
    "u.photoBy": ["원본 사진", "Original photo"],
    // 비교
    "cmp.title": ["과정 비교", "Compare programs"],
    "cmp.n": ["고른 과정 {n}개", "{n} programs chosen"],
    "cmp.cost": ["비용", "Cost"],
    "cmp.need": ["조건", "Conditions"],
    "cmp.when": ["일정", "Schedule"],
    "cmp.sch": ["내 급수로 받는 장학금", "Scholarship at my level"],
    "cmp.korean": ["한국어 급수", "TOPIK level"],
    "cmp.fit": ["내 조건", "How I fit"],
    "cmp.due": ["다음 마감", "Next deadline"],
    "cmp.low": ["첫해에 가장 적게 드는 곳", "Lowest first-year cost"],
    "cmp.lowFee": ["한 학기 등록금이 가장 적은 곳", "Lowest tuition per semester"],
    "cmp.say": ["{p}보다 첫해에 {won} 덜 들어요.", "Costs {won} less than {p} in the first year."],
    "cmp.sayFee": ["{p}보다 한 학기에 {won} 덜 들어요.", "Costs {won} less than {p} per semester."],
    "cmp.lowKnown": ["생활비 빼고 가장 덜 드는 곳", "Lowest cost without living expenses"],
    "cmp.sayKnown": ["생활비를 빼면 {p}보다 첫해에 {won} 덜 들어요.", "Costs {won} less than {p} in the first year, excluding living expenses."],
    "cmp.same": ["{p|과} 비용이 같아요.", "Costs the same as {p}."],
    "cmp.more": ["하나 더 고르면 비교할 수 있어요", "Add one more to compare"],
    "cmp.ready": ["비교할 과정 {n}개", "{n} programs to compare"],
    "cmp.clear": ["비우기", "Clear"],
    "cmp.go": ["비교하기", "Compare"],
    "cmp.back": ["목록으로", "Back to the list"],
    "cmp.note": ["첫해 합계에는 대학이 안내한 금액만 더했어요. 가장 적은 금액은 굵게 보여요.", "The first-year total includes only costs the university lists. The lowest amount is in bold."],
    // ── 서류 ──
    "d.group": ["서류 묶음 {i}/{n}", "Set {i} of {n}"],
    "d.apply": ["원서와 함께 낼 서류", "With your application"],
    "d.admitted": ["합격 뒤에 낼 서류", "After you are admitted"],
    "d.visa": ["비자 서류", "For your visa"],
    "d.applyWhen": ["접수할 때 함께 내요", "Submit these when you apply"],
    "d.admittedWhen": ["합격하면 더 내요", "Submit these once you are admitted"],
    "d.visaWhen": ["비자를 신청할 때 내요", "Submit these when you apply for a visa"],
    "d.count": ["{n}개", "{n}"],
    "d.some": ["{n}개 가운데 {m}개 챙겼어요", "{m} of {n} ready"],
    "d.unit": ["개", ""],
    "d.leftWord": ["남았어요", "left"],
    "d.only": ["해당하는 사람만 내는 서류가 {n}개 더 있어요.", "Some applicants need {n} more {n|document|documents}."],
    "d.onlyH": ["해당하는 사람만", "For some applicants"],
    "d.mark": ["챙겼어요", "Ready"],
    "d.unmark": ["챙긴 표시 풀기", "Mark as not ready"],
    "d.markLabel": ["{doc} 챙김 표시", "{doc} ready"],
    "d.submit": ["내는 법", "Submit as"],
    "d.note": ["알아 둘 것", "Good to know"],
    "d.askWho": ["서류가 헷갈리면 {who}에 물어보세요.", "If a document is unclear, ask {who}."],
    "d.mine": ["「챙겼어요」는 내가 해 둔 표시예요. 대학이나 한국비자신청센터가 확인한 것은 아니에요.", "“Ready” is your own note. The university and visa center have not checked it."],
    "d.emptyCap": ["과정을 먼저 골라 주세요", "Choose a program first"],
    "d.emptyK": ["아직 고른 과정이 없어요", "No program chosen yet"],
    "d.emptyLead": ["과정을 고르면 원서와 함께 낼 서류, 합격 뒤에 낼 서류, 비자 서류를 나눠 보여 드려요.", "Choose a program to see documents you need when you apply, after admission, and for a visa."],
    "d.visaHidden": ["비자 서류는 몽골 국적으로 몽골에서 신청할 때만 보여 드려요. 다른 나라라면 그 나라의 한국 대사관에서 확인해 주세요.", "We show visa documents only for Mongolian citizens who apply in Mongolia. For other countries, check with the Korean embassy there."],
    "d.visaPick": ["국적과 신청하는 나라 고르기", "Choose nationality and country"],
    // ── 연습 ──
    "p.title": ["연습 장면", "Practice scenes"],
    "p.lead": ["장면 속 상대에게 한국어로 소리 내어 말해 봐요", "Speak Korean out loud to the person in each scene"],
    "p.qN": ["면접 질문", "Interview questions"],
    "p.min": ["대략 걸리는 시간", "Estimated time"],
    "p.clips": ["짧은 영상", "Video clips"],
    "p.voice": ["소리 내어 말하기", "Speak out loud"],
    "p.how": ["연습 방법", "How you practice"],
    "p.unitQ": ["개", ""],
    "p.unitMin": ["분", "min"],
    "p.unitClip": ["편", ""],
    "p.questions": ["{scene} 질문", "{scene} questions"],
    "p.follow": ["답에 따라 이어지는 질문이 달라져요.", "Follow-up questions change with your answers."],
    "p.done": ["다녀왔어요", "Done"],
    "p.doneN": ["일터 {n}곳 가운데 {m}곳을 다녀왔어요.", "{m} of {n} workplaces done."],
    "p.doneNote": ["다녀온 표시는 이 브라우저에만 남아요.", "This stays only in this browser."],
    "p.phrase": ["일터에서 쓰는 표현 듣기", "Listen to workplace phrases"],
    "p.interview": ["입학 면접", "Admission interview"],
    "p.hotel": ["호텔 프런트", "Hotel front desk"],
    "p.trade": ["무역 오피스", "Export trade office"],
    "p.medical": ["병원 코디네이터", "Medical coordinator"],
    "p.kbeauty": ["K뷰티 매장", "K Beauty store"],
    "p.cafe": ["스페셜티 카페", "Specialty cafe"],
    "p.startup": ["IT 스타트업", "IT startup office"],
    "p.airport": ["인천공항 체크인", "Incheon Airport counter"],
    "p.goInterview": ["면접 연습 시작하기", "Start interview practice"],
    "p.goHotel": ["호텔 프런트 체험하기", "Try the front desk"],
    "p.goTrade": ["무역 사무실 체험하기", "Try the trading office"],
    "p.goMedical": ["국제진료실 체험하기", "Try the clinic"],
    "p.goKbeauty": ["뷰티 매장 체험하기", "Try the beauty store"],
    "p.goCafe": ["카페 체험하기", "Try the cafe"],
    "p.goStartup": ["스타트업 체험하기", "Try the startup"],
    "p.goAirport": ["공항 카운터 체험하기", "Try the check-in counter"],
    "p.interviewDesc": ["실제 입학 면접 질문 여섯 가지를 면접관 앞에서 미리 연습해요.", "Rehearse six real admission interview questions in front of interviewers."],
    "p.hotelDesc": ["서울 5성급 호텔 로비에서 손님 세 분을 직접 말로 응대해요.", "Greet three guests by voice in the lobby of a five-star Seoul hotel."],
    "p.tradeDesc": ["서울 강남 무역 사무실에서 바이어 응대와 발주 업무를 연습해요.", "Handle buyers and purchase orders in a trading office in Gangnam, Seoul."],
    "p.medicalDesc": ["서울 강남 국제진료실에서 외국인 환자 접수와 차트 확인, 통역 연결을 연습해요.", "Verify charts, calm upset patients and arrange interpretation at a Gangnam clinic."],
    "p.kbeautyDesc": ["서울 성수 뷰티 매장에서 민감성 피부 상담과 면세 처리를 연습해요.", "Handle sensitive-skin ingredient checks and tax-free checkout in Seongsu."],
    "p.cafeDesc": ["서울 연남동 카페에서 우유 알레르기 대처, 빠진 주문 처리, 원두 포장을 연습해요.", "Handle oat-milk allergy swaps, missing orders and bean pickups at a Seoul roastery."],
    "p.startupDesc": ["서울 성수 스타트업에서 아침 회의와 출시 전 오류 대응, 시연 준비를 연습해요.", "Handle standup spec checks, pre-release bug fixes and demo prep at a Seongsu studio."],
    "p.airportDesc": ["인천공항 체크인 카운터에서 보조배터리 분리 안내, 환승 문제 해결, VIP 수속을 연습해요.", "Handle power-bank checks, urgent transfer fixes and VIP boarding at Incheon Airport."],
    // 입학 면접의 세 갈래. 한국어 이름과 첫 질문은 면접 연습 쪽(interview-shape의 TRACKS) 글 그대로이고 시험이 같은지 본다.
    "iv.motive": ["지원한 이유", "Why you applied"],
    "iv.study": ["공부할 계획", "Study plan"],
    "iv.life": ["한국 생활", "Life in Korea"],
    "iv.motiveQ": ["우리 학교에 지원한 이유를 말씀해 주세요.", "Tell us why you applied to our school."],
    "iv.studyQ": ["입학하면 무엇을 어떻게 공부하고 싶습니까?", "What do you want to study once you start, and how?"],
    "iv.lifeQ": ["한국에서 혼자 생활할 때 가장 신경 쓸 것은 무엇입니까?", "What will you focus on most while living on your own in Korea?"],
    // ── 정착 ──
    "a.over": ["도착과 정착", "Arriving and settling in"],
    "a.title": ["도착한 뒤 할 일", "After you arrive"],
    "a.n": ["이때 할 일이 {n}가지예요.", "There {n|is|are} {n} {n|thing|things} to do."],
    "a.some": ["이때 할 일 {n}가지 가운데 {m}가지가 남았어요.", "{m} of {n} left to do."],
    "a.done": ["다 했어요.", "All done."],
    "a.count": ["{n}가지", "{n}"],
    "a.left": ["{n}가지 가운데 {m}가지 남았어요", "{m} of {n} left"],
    "a.on": ["{date} 도착 기준 기한이에요.", "Based on your arrival on {date}."],
    "a.off": ["도착 날짜를 넣으면 도착한 날부터 세는 기한을 알려 드려요.", "Add your arrival date to see deadlines based on that date."],
    "a.src": ["법무부 하이코리아 등 공식 안내 기준이에요", "From official guides such as HiKorea"],
    "a.settle": ["체류 기간과 일하는 시간", "Stay dates and work hours"],
    "a.settleSub": ["TOPIK 성적과 체류 기간이 끝나는 날, 아르바이트 시간을 챙겨요", "Track your part-time hours and when your TOPIK score and stay expire"],
    // ── 일자리 ──
    "j.over": ["일자리", "Jobs"],
    "j.cap": ["회사가 직접 올린 공고만 모았어요", "Only postings directly from companies"],
    "j.capSub": ["{who} 공식 채용 페이지에서 바로 지원해요.", "Apply on the official careers pages of {who}."],
    "j.loading": ["공고를 불러오고 있어요", "Loading postings"],
    "j.error": ["공고를 불러오지 못했어요", "We could not load postings right now"],
    "j.errorSub": ["잠시 뒤에 다시 해 보세요.", "Please try again in a moment."],
    "j.retry": ["다시 시도", "Try again"],
    "j.at": ["마지막으로 확인한 때", "Last checked"],
    "j.visa": ["비자 지원은 공고마다 달라요. 원문에서 꼭 확인하세요.", "Visa support varies by posting. Always check the original."],
    "j.find": ["회사나 공고 이름으로 찾기", "Search by company or job title"],
    "j.all": ["전체", "All"],
    "j.saved": ["저장", "Saved"],
    "j.noMatch": ["맞는 공고가 없어요. 다른 낱말로 찾아보세요.", "No postings match. Try another word."],
    "j.name": ["원래 공고 이름", "Original title"],
    "j.place": ["근무지", "Location"],
    "j.placeMore": ["{place} 외 {n}곳", "{place} and {n} more"],
    "j.edited": ["공고 수정", "Posting updated"],
    "j.editedAt": ["{date} 수정", "updated {date}"],
    "j.unknown": ["적혀 있지 않아요", "Not stated"],
    "j.check": ["지원 전에 확인할 것", "Check before you apply"],
    "j.checkText": ["외국인이 지원할 수 있는지, 비자를 도와주는지, 언제 마감하는지는 원문에서 확인하세요.", "Check the original posting for visa support, the deadline, and whether foreigners can apply."],
    "j.open": ["원문 공고 열기", "Open the original posting"],
    "j.openS": ["원문", "Original"],
    "j.save": ["저장", "Save"],
    "j.savedOn": ["저장했어요", "Saved"],
    "j.prepare": ["지원 글 쓰기", "Write my application"],
    "j.practice": ["연습용 예시로 써 보기", "Try with a practice example"],
    // ── 물어보기: 모집 요강에서 바로 찾기(AI를 부르지 않는다) ──
    "q.cap": ["공식 자료에서 근거를 찾아요", "Answers backed by official guides"],
    "q.capSub": ["찾은 문장마다 공식 원문을 달아요.", "Every line links to its official source."],
    "q.h": ["공식 자료에서 찾기", "Search the guides"],
    "q.lead": ["로그인하지 않아도 돼요. 쓴 글은 밖으로 보내지 않아요.", "No sign-in needed. What you type is not sent anywhere."],
    "q.place": ["궁금한 것을 써 보세요", "Type your question"],
    "q.label": ["질문", "Question"],
    "q.send": ["찾기", "Search"],
    "q.ex1": ["{p|은} 한국어 몇 급이 필요해요?", "What TOPIK level does {p} need?"],
    "q.ex2": ["잔고 증명은 얼마나 있어야 해요?", "How much do I need in my bank account?"],
    "q.ex3": ["졸업증명서에 아포스티유가 필요해요?", "Does my graduation certificate need an apostille?"],
    "q.ex4": ["외국에 있으면 면접은 어떻게 봐요?", "How do I take the interview from abroad?"],
    "q.inGuide": ["모집 요강에 이렇게 적혀 있어요", "The admissions guide says"],
    "q.inNotice": ["공식 안내에 이렇게 적혀 있어요", "The official guide says"],
    "q.none": ["공식 자료에서 답이 되는 문장을 찾지 못했어요. 대학 이름이나 서류 이름을 넣어 다시 찾아보세요.", "We could not find a line that answers this. Try adding a school or document name."],
    "q.more": ["다른 근거 {n}개 더 보기", "See {n} more {n|source|sources}"],
    "q.topik": ["TOPIK은 한국어능력시험이에요. 6급이 가장 높아요.", "TOPIK is the Test of Proficiency in Korean. Level 6 is the highest."],
    "q.official": ["공식 원문", "Official source"],
    "q.inApp": ["PATH에서 보기", "See in PATH"],
    "q.promise": ["입학과 비자는 대학과 정부 기관이 정해요.", "Universities and governments decide admission and visas."],
    "q.asked": ["이 탭에서 물어본 것", "Asked in this tab"],
    "q.count": ["근거 {n}개", "{n} {n|source|sources}"],
    "q.ai": ["더 자세한 답은 아래에서 AI에게 물어보세요.", "For a fuller answer, ask the AI below."],
    // ── 되돌리기 알림 ──
    "t.ready": ["{doc|을} 챙겼어요", "{doc} is ready"],
    "t.readyLeft": ["{doc|을} 챙겼어요. {n}개 남았어요", "{doc} is ready. {n} left"],
    "t.readyAll": ["원서와 함께 낼 서류를 다 챙겼어요", "All your application documents are ready"],
    "t.unready": ["{doc|을} 남은 서류로 돌렸어요", "{doc} is back on your list"],
    "t.applied": ["원서를 냈다고 표시했어요", "Marked as applied"],
    "t.unapplied": ["원서를 냈다는 표시를 지웠어요", "Unmarked as applied"],
    "t.choose": ["내 길을 {p|으로} 바꿨어요", "Set your path to {p}"],
    "t.unchoose": ["{p} 준비를 멈췄어요", "Stopped preparing for {p}"],
    "t.level": ["한국어 급수를 {v|으로} 했어요", "Set your TOPIK level to {v}"],
    "t.levelOff": ["한국어 급수를 지웠어요", "Cleared your TOPIK level"],
    "t.cond": ["내 조건을 바꿨어요", "Updated your conditions"],
    "t.compareOn": ["{p|을} 비교에 넣었어요", "Added {p} to your comparison"],
    "t.compareOff": ["{p|을} 비교에서 뺐어요", "Removed {p} from your comparison"],
    "t.compareFull": ["비교는 세 과정까지예요. 하나를 빼고 넣어 주세요", "You can compare 3 programs. Remove one first"],
    "t.compareClear": ["비교할 과정을 비웠어요", "Cleared your comparison"],
    "t.jobOn": ["공고를 저장했어요", "Posting saved"],
    "t.jobOff": ["저장한 공고에서 뺐어요", "Removed from saved postings"],
    "t.ics": ["{what} 날짜를 달력 파일로 받았어요", "Saved a calendar file for {what}"],
    "t.copied": ["링크를 복사했어요", "Link copied"],
    "t.undo": ["되돌리기", "Undo"],
    "t.undone": ["되돌렸어요", "Undone"],
    "t.undoStale": ["그사이 내용이 바뀌어서 되돌리지 않았어요", "It changed in the meantime, so nothing was undone"],
    "t.undoBlocked": ["지금은 저장할 수 없어서 되돌리지 못했어요", "We cannot save right now, so nothing was undone"],
    "t.storeFail": ["이 기기에 저장하지 못했어요. 이 탭을 닫으면 고른 것이 사라져요.", "We could not save on this device. Your choices will be lost when you close this tab."],
    // ── 찾기 창, 오른쪽 클릭 메뉴, 단축키 ──
    "find.title": ["찾기", "Search"],
    "find.place": ["대학, 서류, 할 일 찾기", "Search schools, documents and tasks"],
    "find.none": ["찾은 결과가 없어요. 대학이나 서류 이름으로 찾아보세요.", "No results. Try a school or document name."],
    "find.pick": ["고르기", "Select"],
    "find.open": ["열기", "Open"],
    "find.ask": ["「{q}」 물어보기", "Ask “{q}”"],
    "find.gScreen": ["화면", "Screens"],
    "find.gUniv": ["대학과 과정", "Schools and programs"],
    "find.gDoc": ["서류", "Documents"],
    "find.gScene": ["연습", "Practice"],
    "find.gTask": ["도착과 정착", "Settling in"],
    "find.gNews": ["소식", "News"],
    "find.gJob": ["일자리", "Jobs"],
    "find.gGuide": ["모집 요강", "Admissions guides"],
    "menu.label": ["이 항목 메뉴", "Item actions"],
    "menu.detail": ["자세히 보기", "Show details"],
    "menu.less": ["간단히 보기", "Hide details"],
    "menu.source": ["공식 자료 열기", "Open official source"],
    "menu.copy": ["링크 복사", "Copy link"],
    "keys.title": ["단축키", "Keyboard shortcuts"],
    "keys.screens": ["화면 바꾸기(내 길부터 물어보기까지)", "Switch screens, from My path to Ask"],
    "keys.rows": ["목록 위아래로 이동하기", "Move up and down the list"],
    "keys.mark": ["챙김, 비교, 저장 표시하거나 풀기", "Mark ready, compare, save or clear"],
    "keys.enter": ["상세 내용 열고 닫기", "See or hide details"],
    "keys.side": ["걸음, 묶음, 과정, 장면 넘기기", "Go to the next step, set, program or scene"],
    "keys.undo": ["방금 한 일 되돌리기", "Undo the last action"],
    "keys.find": ["찾기", "Search"],
    "keys.esc": ["닫거나 지금 단계로 돌아오기", "Close or go back to your current step"],
    "keys.off": ["한 글자 단축키 끄기", "Turn off single-key shortcuts"],
    "keys.on": ["한 글자 단축키 켜기", "Turn on single-key shortcuts"],
    // ── 깊은 화면의 사진 글 ──
    "deep.prepare": ["준비 일정", "Schedule"],
    "deep.cond": ["내 조건", "My conditions"],
    "deep.translate": ["번역 초안", "Translation draft"],
    "deep.doccheck": ["서류 점검", "Document check"],
    "deep.settle": ["내 날짜", "My dates"],
    "deep.care": ["주간 안부", "Weekly check-in"],
    "deep.detail": ["공고 자세히", "Posting details"],
    "deep.editor": ["지원 글 쓰기", "Write my application"],
    "deep.ladder": ["일자리까지 남은 칸", "Your path to working in Korea"],
    "deep.askBrief": ["사람에게 연결", "Connect to a person"],
    "deep.help": ["도움 받기", "Get help"],
    "deep.studyConsent": ["계정에 저장", "Save to account"],
    // ── 내 정보 ──
    "me.where": ["지금 있는 곳", "Where you are now"],
    "me.goal": ["내 목표", "My goal"],
    "me.photo": ["사진 안내", "About the photos"],
    "me.photoText": ["캠퍼스 사진은 아래 원본을 바탕으로 AI가 다시 그렸어요. 계절과 빛은 실제와 다를 수 있어요.", "The campus images were redrawn by AI from the photos below. The season and light may differ in real life."],
    // ── 사진 대체 글 ──
    "alt.campus": ["봄 아침, 대학 건물로 걸어가는 학생의 뒷모습", "A student walking toward a university building on a spring morning"],
    "alt.wku": ["봄 아침, 원광대학교 캠퍼스로 걸어가는 학생의 뒷모습", "A student walking into the Wonkwang University campus on a spring morning"],
    "alt.jbnu": ["봄 아침, 전북대학교 한옥 정문으로 걸어가는 학생의 뒷모습", "A student walking toward the hanok-style main gate of Jeonbuk National University on a spring morning"],
    "alt.jj": ["봄 아침, 전주대학교 본관으로 걸어가는 학생의 뒷모습", "A student walking toward the main building of Jeonju University on a spring morning"],
    // ── 지금 공개 앱에 이미 있는 글을 새 겉으로 옮긴 것(app.mjs 사전, path-ui, study-ui의 같은 문장) ──
    "bar.signIn": ["로그인", "Sign in"],
    "bar.account": ["내 계정", "My account"],
    "bar.lang": ["언어", "Language"],
    "ob.browse": ["둘러보기", "Browse first"],
    "ob.fine": ["목표는 나중에 바꿀 수 있어요.", "You can change your goal later."],
    "me.locHint": ["목표에 맞춰 미리 골라 두었어요. 언제든 바꿀 수 있어요.", "Pre-selected from your goal. You can change it."],
    "me.abroad": ["해외", "Abroad"],
    "me.korea": ["한국", "Korea"],
    "me.unknown": ["정하지 않음", "Not decided"],
    "j.off": ["채용 공고 연결을 준비하고 있어요. 현재 공고는 공식 사이트에서 확인해 주세요.", "We are preparing to connect job listings. For current openings, please check the official sites."],
    "u.accStale": ["확인한 지 90일이 지났어요. 그사이 새 결과가 나왔을 수 있으니 교육부와 법무부의 최근 발표에서 다시 확인하세요.", "Checked more than 90 days ago. A newer result may be out, so check the latest announcement from the Ministries."],
    "d.stale": ["확인한 지 90일이 지났어요. 서류는 원문에서 다시 확인하세요.", "This was checked more than 90 days ago. Check the documents in the original."],
    "d.recheck": ["준비 표시 뒤에 서류 요건이 바뀌었어요. 다시 확인해 주세요.", "The document requirements changed after you marked it ready. Check them again."],
    "d.full": ["표시가 예순 개라 더 넣을 수 없어요. 다른 과정의 표시를 뺀 뒤 넣어 주세요.", "You already have 60 marks. Remove some from another program first."],
    "d.check": ["서류 점검", "Check this document"],
    "d.translate": ["몽골어 서류의 번역 초안 만들기", "Make a translation draft of the Mongolian document"],
    "d.stop": ["준비 그만하기", "Stop preparing"],
    "d.promise": ["이 목록은 입학이나 비자를 약속하지 않아요. 마지막 판단은 대학과 출입국이 해요.", "This list does not promise admission or a visa. The university and immigration office make the final decision."],
    "u.detail": ["과정 자세히 보기", "Program details"],
    // ── 옮기기에서 더한 글(2026-12-16 카본 확정) ──
    "bar.newTab": ["새 탭에서 열림", "opens in new tab"],
    "ob.cancel": ["취소", "Cancel"],
    "stay.date": ["한국에 도착하는 날", "Arrival date"],
    "stay.quick": ["빠른 설정", "Quick set"],
    "stay.q0": ["오늘", "Today"],
    "stay.q1": ["2주 전", "2 weeks ago"],
    "stay.q2": ["한 달 전", "A month ago"],
    "stay.over": ["지났어요", "overdue"],
    "stay.was": ["{what}, {date}까지였어요. 지금이라도 해 두세요.", "{what} was due {date}. Do it as soon as you can."],
    "work.none": ["지금 올라온 공고가 없어요.", "There are no postings right now."],
    "work.drafts": ["쓰던 지원 준비", "Application drafts"],
    "work.prep": ["지원 준비 모두 보기", "See all drafts"],
    "p.lobby": ["일터를 VR로 둘러보기", "Explore workplaces in VR"],
    "d.from": ["받는 곳", "Where to get it"],
    "d.when": ["내는 때", "When to submit"],
    "d.ask": ["물어볼 것", "Ask about"]
  });

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/settle-90d.mjs
  var ARRIVAL_CHECKED = "2026-12-25";
  var FIRST72_IDS = Object.freeze(["arr-airport-sim", "arr-emergency-stay", "arr-school-checkin", "arr-hikorea-book"]);
  var ARRIVAL_PAST_DAYS = 365 * 2;
  var HIKOREA = { ko: "하이코리아", en: "HiKorea", url: "https://www.hikorea.go.kr/" };
  var HIKOREA_NOTICES = { ko: "하이코리아 공지사항", en: "HiKorea notices", url: "https://www.hikorea.go.kr/board/BoardNtcListR.pt" };
  var STUDY = { ko: "Study in Korea", en: "Study in Korea", url: "https://www.studyinkorea.go.kr/" };
  var NHIS = { ko: "국민건강보험공단", en: "National Health Insurance Service", url: "https://www.nhis.or.kr/" };
  var TOPIK = { ko: "한국어능력시험(TOPIK)", en: "TOPIK (Test of Proficiency in Korean)", url: "https://www.topik.go.kr/" };
  var FIRST72 = [
    {
      id: "arr-airport-sim",
      kind: "advice",
      offset: 1,
      title: { ko: "공항 유심(eSIM) 개통과 교통카드 준비하기", en: "Get an airport SIM (eSIM) and transit card" },
      prep: { ko: "여권, 소액 현금이나 해외 결제 카드", en: "Passport and cash or an international card" },
      note: { ko: "도착 첫날 통신과 교통을 먼저 열어 두면 학교와 숙소 이동이 한결 수월해요.", en: "Setting up mobile data and a transit card on day one makes getting to your housing and campus much easier." },
      source: STUDY
    },
    {
      id: "arr-emergency-stay",
      kind: "advice",
      offset: 1,
      title: { ko: "숙소 확인서 챙기고 긴급번호(112, 119, 1345) 저장하기", en: "Keep proof of stay and save 112, 119, 1345" },
      prep: { ko: "숙소 주소, 기숙사 배정서나 임대차 계약서", en: "Housing address and dorm confirmation or lease" },
      note: { ko: "경찰 112, 응급 119, 외국인종합안내센터 1345를 연락처에 저장해 두고 사는 곳 확인서를 따로 보관하세요.", en: "Save 112 (police), 119 (emergency) and 1345 (immigration contact center), and keep your proof of stay handy." },
      source: HIKOREA
    },
    {
      id: "arr-school-checkin",
      kind: "advice",
      offset: 3,
      title: { ko: "학교 국제처 방문과 재학증명서 발급일 확인하기", en: "Check in with your international office" },
      prep: { ko: "여권, 표준입학허가서", en: "Passport and Certificate of Admission" },
      note: { ko: "재학증명서는 은행 계좌와 외국인등록 신청에 필요하므로 오리엔테이션과 발급 가능 날짜를 먼저 확인하세요.", en: "You will need an enrollment certificate for banking and residence registration, so confirm orientation and issue dates early." },
      source: STUDY
    },
    {
      id: "arr-hikorea-book",
      kind: "advice",
      offset: 3,
      title: { ko: "하이코리아에서 외국인등록 방문 방법 확인하기", en: "Check HiKorea for your residence card visit" },
      prep: { ko: "여권, 체류지 주소", en: "Passport and Korean address" },
      note: { ko: "2026년 12월 24일부터 아직 외국인등록을 하지 않은 사람의 하이코리아 방문예약이 잠시 멈췄어요. 가기 전에 하이코리아에서 예약이 다시 열렸는지 공지를 보고, 아직 멈춰 있으면 관할 출입국관서를 찾아 예약 없이 가서 신청하세요. 90일 넘게 머물 계획이라면 입국한 날부터 90일 안에 외국인등록을 신청해야 해요.", en: "On December 24, 2026, HiKorea paused visit booking for people who do not have a residence card yet. Before you go, check HiKorea notices to see if booking is open again, and if it is still paused, find your local immigration office and apply without a booking. If you plan to stay for more than 90 days, you must apply for a residence card within 90 days of arrival." },
      source: HIKOREA_NOTICES
    }
  ].map((m) => ({ ...m, checkedAt: ARRIVAL_CHECKED }));
  var deepFreeze2 = (v) => {
    if (v && typeof v === "object") {
      Object.values(v).forEach(deepFreeze2);
      Object.freeze(v);
    }
    return v;
  };
  var ARRIVAL_MILESTONES = deepFreeze2([...FIRST72, ...[
    {
      id: "sim-bank-prep",
      kind: "advice",
      offset: 7,
      title: { ko: "유심 개통과 사는 곳 서류 챙기기", en: "Get a SIM and proof of address" },
      prep: { ko: "여권, 거주지 계약서나 기숙사 확인서", en: "Passport, plus a lease or dormitory certificate" },
      note: { ko: "휴대폰 번호와 사는 곳 서류는 뒤의 절차에서 자주 쓰여요.", en: "You will often need a phone number and proof of address for the next steps." },
      source: STUDY
    },
    {
      id: "address-report",
      kind: "event",
      offset: null,
      when: { ko: "이사한 날부터 15일 이내", en: "Within 15 days of moving" },
      title: { ko: "이사하면 체류지 변경 신고하기", en: "Report your new address after you move" },
      prep: { ko: "여권, 외국인등록증(있으면), 새 거주지 계약서", en: "Passport, residence card if you have one, and the new lease" },
      note: { ko: "입국일로 세지 않아요. 외국인등록을 한 뒤 새 주소로 이사하면 그날부터 15일 이내에 신고해요(출입국관리법 제36조). 14일로 적은 안내도 있으니 서둘러 신고하세요. 이사해서 신고를 마쳤으면 완료로 표시하세요.", en: "This does not count from entry. If you move after registering, report your new address within 15 days of moving (Immigration Act, Article 36). Some guides say 14 days, so report early. Mark it done once you have reported a move." },
      source: HIKOREA
    },
    {
      id: "bank-account",
      kind: "advice",
      offset: 21,
      title: { ko: "한국 은행 계좌 만들기", en: "Open a Korean bank account" },
      prep: { ko: "여권, 재학증명서, 외국인등록증(나온 뒤)", en: "Passport, enrollment certificate, residence card once issued" },
      note: { ko: "처음에는 이체 한도가 낮을 수 있어요. 외국인등록증이 나오면 은행에 한도 해제 조건을 물어보세요.", en: "Your transfer limit may be low at first. Once you have your residence card, ask the bank how to raise it." },
      source: STUDY
    },
    {
      id: "arc-apply",
      kind: "legal",
      offset: 90,
      title: { ko: "외국인등록증 신청하기 (90일 넘게 머물 때)", en: "Apply for a residence card (stays over 90 days)" },
      prep: { ko: "여권, 사진, 신청서, 재학증명서, 사는 곳 서류", en: "Passport, photo, application form, enrollment certificate and proof of address" },
      note: { ko: "90일을 넘게 머문다면 입국일부터 90일 안에 신청해야 해요(출입국관리법 제31조). 다만 입국 뒤 체류자격 변경·부여 허가를 받아 90일을 넘겨 머무는 경우는 허가를 받는 때 등록해요. 90일 이하로 머물면 대상이 아니에요. 2026년 12월 24일부터 아직 외국인등록을 하지 않은 사람의 하이코리아 방문예약이 잠시 멈췄어요. 가기 전에 하이코리아 공지에서 예약이 다시 열렸는지 확인하고, 아직 멈춰 있으면 예약 없이 관할 출입국관서에 가서 신청하세요.", en: "If you stay over 90 days, apply within 90 days of entry (Immigration Act Art. 31). If you receive permission to change or be granted a stay status over 90 days after entry, register when that permission is granted. Stays of 90 days or less do not require it. On December 24, 2026, HiKorea paused visit booking for people who do not have a residence card yet. Check HiKorea notices before you go, and if booking is still paused, go to your local immigration office without a booking to apply." },
      source: HIKOREA_NOTICES
    },
    {
      id: "nhis-check",
      kind: "check",
      offset: null,
      refMonths: 6,
      title: { ko: "국민건강보험 가입 확인하기", en: "Check your health insurance enrollment" },
      prep: { ko: "외국인등록증, 공단에서 온 안내문", en: "Residence card and any notice from the NHIS" },
      note: { ko: "처음 입국한 유학(D-2)과 초·중·고 유학(D-4-3)은 외국인등록일부터 따로 신청하지 않아도 자동으로 가입돼요. 어학연수(D-4) 등 그 밖의 장기체류는 입국 뒤 6개월이 지나면 가입돼요. 내 경우는 공단에서 확인하세요.", en: "On first entry, degree students (D-2) and school students (D-4-3) are enrolled automatically from their residence card registration date, with no separate application. Language study (D-4) and other long stays are enrolled after six months. Confirm your own case with the NHIS." },
      source: NHIS
    },
    {
      id: "part-time-permit",
      kind: "check",
      offset: null,
      title: { ko: "일하기 전에 시간제 취업 허가 받기", en: "Get a part-time work permit before working" },
      prep: { ko: "근로계약서, 학교 확인서, 한국어 성적", en: "Work contract, school confirmation and Korean score" },
      note: { ko: "어학연수(D-4)는 6개월이 지난 뒤 신청할 수 있고, 유학(D-2)도 허가를 받은 뒤에 시작해요.", en: "Language students (D-4) can apply after six months. Degree students (D-2) also need the permit before starting." },
      source: HIKOREA
    },
    {
      id: "topik-validity",
      kind: "check",
      offset: null,
      title: { ko: "한국어능력시험(TOPIK) 성적 유효기간 확인하기", en: "Check your TOPIK (Korean test) score validity" },
      prep: { ko: "성적증명서의 발표일과 유효기간", en: "Result date and validity on your score report" },
      note: { ko: "성적은 발표일부터 2년 동안 유효해요. 졸업과 비자에 쓸 때까지 남는지 보세요.", en: "Scores are valid for two years from the result date. Check that yours lasts until graduation or your visa application." },
      source: TOPIK
    }
  ].map((m) => ({ ...m, checkedAt: ARRIVAL_CHECKED }))]);
  var IDS = ARRIVAL_MILESTONES.map((m) => m.id);
  var ARRIVAL_GROUPS = deepFreeze2([
    { id: "first72", ids: ["arr-airport-sim", "arr-emergency-stay", "arr-school-checkin", "arr-hikorea-book"], ko: "도착 첫 72시간 (1~3일)", en: "First 72 hours (Days 1 to 3)" },
    { id: "legal", ids: ["arc-apply", "address-report"], ko: "법정 기한과 신고", en: "Legal deadlines and reports" },
    { id: "life", ids: ["sim-bank-prep", "bank-account", "nhis-check"], ko: "도착 뒤 생활 준비", en: "Settling in" },
    { id: "study", ids: ["part-time-permit", "topik-validity"], ko: "학업과 취업 확인", en: "Study and work checks" }
  ]);

  // ../../../../../../../SYNK-worktrees/SYNK-appsscript/charming-nash-bd2674/experiences/path-app/view-data.mjs
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function dateText(s, en) {
    const day = (m, d) => en ? `${MON[m - 1]} ${d}` : `${m}월 ${d}일`;
    const out = String(s ?? "").replace(/(\d{4})-(\d{2})-(\d{2})~(\d{2})-(\d{2})/g, (_, y, m, d, m2, d2) => `${day(+m, +d)}~${day(+m2, +d2)}`).replace(/(\d{4})-(\d{2})-(\d{2})/g, (_, y, m, d) => day(+m, +d)).replace(new RegExp("(?<![\\d-])(\\d{2})-(\\d{2})(?![\\d-]|\\s*(?:시|時|h\\b|:\\d))", "g"), (all, m, d) => +m >= 1 && +m <= 12 && +d >= 1 && +d <= 31 ? day(+m, +d) : all);
    return en ? out : out.replace(/(\d일)예요/g, "$1이에요");
  }
  var GLOSS = [[/\bIBT(?!\()/, "IBT(컴퓨터 시험)"], [/\bPBT(?!\()/, "PBT(종이 시험)"], [new RegExp("(?<![(\\-A-Za-z])GKS(?![)A-Za-z])"), "정부초청장학생(GKS)"], [new RegExp("(?<![(A-Za-z])KVAC(?![)A-Za-z])"), "한국비자신청센터(KVAC)"]];
  var firstSentence = (s) => String(s || "").split(new RegExp("(?<=[.?!])\\s+"))[0] || "";
  var photo = (src, m, [w, h, mw, mh], credit = null) => Object.freeze({ src, m, w, h, mw, mh, credit: credit && Object.freeze(credit) });
  var WIDE = [1536, 1024, 1080, 720];
  var UNI = [1920, 1080, 1080, 608];
  var PHOTOS = Object.freeze({
    campus: photo("./assets/path-campus.webp", "./assets/path-campus-m.webp", WIDE),
    docs: photo("./assets/path-docs.webp", "./assets/path-docs-m.webp", WIDE),
    interview: photo("./assets/path-interview.webp", "./assets/path-interview-m.webp", WIDE),
    airport: photo("./assets/path-airport.webp", "./assets/path-airport-m.webp", WIDE),
    cafe: photo("./assets/path-cafe.webp", "./assets/path-cafe-m.webp", WIDE),
    ask: photo("./assets/path-ask.webp", "./assets/path-ask-m.webp", WIDE),
    jobs: photo("./assets/path-jobs.webp", "./assets/path-jobs-m.webp", WIDE),
    visa: photo("./assets/path-visa.webp", "./assets/path-visa-m.webp", WIDE),
    // 대학 사진은 위키미디어 공용의 실제 캠퍼스 사진(CC BY-SA)을 바탕으로 다시 그린 것이라 원본과 지은이를 함께 적는다.
    "uni-wku": photo(
      "./assets/path-wku.webp",
      "./assets/path-wku-m.webp",
      UNI,
      { file: "WongkwangUniversity.jpg", by: "Mic-skorea", license: "CC BY-SA 3.0", url: "https://commons.wikimedia.org/wiki/File:WongkwangUniversity.jpg" }
    ),
    "uni-jbnu": photo(
      "./assets/path-jbnu.webp",
      "./assets/path-jbnu-m.webp",
      UNI,
      { file: "Jeonbuk national university 20230408 008.jpg", by: "Mobius6", license: "CC BY-SA 4.0", url: "https://commons.wikimedia.org/wiki/File:Jeonbuk_national_university_20230408_008.jpg" }
    ),
    "uni-jj": photo(
      "./assets/path-jj.webp",
      "./assets/path-jj-m.webp",
      UNI,
      { file: "전주대학교 본관.jpg", by: "이강철", license: "CC BY-SA 3.0", url: "https://commons.wikimedia.org/wiki/File:%EC%A0%84%EC%A3%BC%EB%8C%80%ED%95%99%EA%B5%90_%EB%B3%B8%EA%B4%80.jpg" }
    )
  });
  var DOC_STAGES2 = Object.freeze(["apply", "admitted", "visa"]);
  var STEPS = Object.freeze([
    Object.freeze({ n: 1, key: "step.1", short: "step.1s", page: "univ", photo: "campus", go: "go.univ" }),
    Object.freeze({ n: 2, key: "step.2", short: "step.2s", page: "path", photo: "docs", go: "go.path" }),
    Object.freeze({ n: 3, key: "step.3", short: "step.3s", page: "practice", photo: "interview", go: "go.practice" }),
    Object.freeze({ n: 4, key: "step.4", short: "step.4s", page: "arrival", photo: "airport", go: "go.arrival" }),
    Object.freeze({ n: 5, key: "step.5", short: "step.5s", page: "explore", photo: "cafe", go: "go.explore" })
  ]);
  var PRACTICE_IDS = Object.freeze(["interview", "hotel", "trade", "medical", "kbeauty", "cafe", "startup", "airport"]);

  // <stdin>
  var QS = [["ko", "전북대학부언제접수해요?"], ["ko", "전북대 어학당 등록금"], ["ko", "전북대 기숙사비 얼마예요 한학기?"], ["ko", "저 토픽 4급 있어요. 전북대 학부 들어가면 장학금 받을 수 있어요?"], ["ko", "전북대 학부 면접은 온라인으로 해요 아니면 한국 가서 해요?"], ["ko", "전북대합격발표날짜알려주세요"], ["ko", "전북대 한국어학당 신청할때 무슨 서류 내야돼요?"], ["ko", "원광대 학부 접수일"], ["ko", "원광대 학부 등록금이 얼마에요?"], ["ko", "원광대장학금조건뭐예요"], ["ko", "우리 딸 한국어 먼저 배우고 싶어요. 원광대 한국문화교육센터 학비 얼마인가요?"], ["ko", "원광대 한국문화교육센터 언제부터 접수 해요?"], ["ko", "원광대 면접 보고 합격발표 언제 나와요?"], ["ko", "전주대학부원서접수언제까지예요"], ["ko", "전주대 기숙사비 얼마"], ["ko", "전주대 학부 지원할때 서류 뭐 필요해요?"], ["ko", "아이가 전주대 가고 싶어하는데 등록금이 걱정이에요. 외국인 장학금 얼마나 주나요?"], ["ko", "전주대 학부 면접 꼭 봐야 되는지 궁금해요"], ["ko", "D-2 비자 서류"], ["ko", "D-4 비자 신청하면 나오는데 얼마나 걸려요?"], ["ko", "어학당 먼저 가려고 해요. 그러면 D-2 말고 D-4 비자 받아야 해요?"], ["ko", "몽골 KVAC 예약 어디서 해요?"], ["ko", "몽골비자센터수수료얼마예요"], ["ko", "비자 신청할때 통장 잔고 증명 얼마 있어야 돼요?"], ["ko", "학생 이름으로 통장 없어요. 부모님 통장 잔고 증명 내도 되나요?"], ["ko", "2027 토픽 몽골 일정"], ["ko", "2027년 한국에서 보는 토픽 시험 언제 접수해요?"], ["ko", "몽골에서 정부 초청 장학금 준비하고 있어요. GKS 학부 지원은 언제 해요?"], ["ko", "GKS장학금등록금다주나요"], ["ko", "한국 도착하고 외국인등록 며칠안에 해야 돼요?"], ["ko", "하이코리아에서 방문 예약 어떻게 하는지 알려주세요"], ["ko", "한국어학당 다니면서 일하고 싶어요. D-4 비자도 바로 아르바이트 할 수 있어요?"], ["ko", "유학생아르바이트일주일몇시간가능해요"], ["ko", "대학 졸업하고 한국에서 일 찾고 싶은데 D-10 비자 어떻게 바꿔요?"], ["ko", "브로커가 여권 사진이랑 통장 비밀번호 달라고 해요. 이거 유학 사기 맞아요?"], ["ko", "이 앱에서 내 계정하고 자료 다 지우고 싶은데 어디서 해요?"], ["ko", "연세대학교 학부 등록금 얼마예요?"], ["ko", "인천공항에서 전주 가는 버스 표 어디서 사요?"], ["ko", "울란바토르에서 원화 환전 어디가 제일 싸요?"], ["ko", "한국 겨울은 몽골보다 덜 추워요?"], ["en", "When is the application deadline for Jeonbuk National University undergraduate?"], ["en", "JBNU Korean language school tuition fee"], ["en", "I have TOPIK level 3. Can I get a scholarship at Wonkwang University?"], ["en", "What documents do I need for Wonkwang University Korean language course?"], ["en", "Does Jeonju University undergraduate require an interview?"], ["en", "Jeonju University admission result date"], ["en", "What documents are needed for D-2 student visa?"], ["en", "How long does it take to get a D-4 visa in Mongolia?"], ["en", "Where can I book an appointment at KVAC Mongolia?"], ["en", "KVAC Mongolia visa fee how much"], ["en", "My son is applying for D-4 visa. How much money must be in the bank balance certificate?"], ["en", "When is the 2027 TOPIK test in Mongolia?"], ["en", "Can Mongolian students apply for GKS undergraduate scholarship?"], ["en", "How do I make a reservation on HiKorea for alien registration?"], ["en", "I am studying at a Korean language school. Can I do part-time work?"], ["en", "How long can I stay in Korea with a D-10 job seeker visa after graduation?"], ["en", "An agency asked for my passport copy and full tuition in cash. Could this be a study abroad scam?"], ["en", "Where can I delete my account and personal data in this app?"], ["en", "How much is tuition at Korea University in Seoul?"], ["en", "How can I buy a KTX train ticket from Seoul to Jeonju?"], ["ko", "전북대 학부 등록금 얼마"], ["ko", "저 한국어 조금 할 줄 알아요. 전북대 어학당 들어가면 배치시험 언제 봐요?"], ["ko", "전북대어학당수업언제시작해요"], ["ko", "전북대 기숙사 합격하고 어디서 신청 해요?"], ["ko", "첫 학기에 전북대 장학금 받았어요. 다음 학기도 계속 받으려면 성적 얼마 나와야 돼요?"], ["ko", "전북대 학부 낼 서류 복사본으로 내도 돼요 아니면 원본 꼭 필요해요?"], ["ko", "아이가 비자 안 나와서 못 갈 수도 있어요. 전북대 어학당 등록금 환불 받을 수 있나요?"], ["ko", "부모님 둘 다 몽골 국적이어야 전북대 외국인 전형 지원 되는지 궁금해요"], ["ko", "원광대기숙사비얼마예요"], ["ko", "원광대 학부 지원할때 졸업증명서 아포스티유 꼭 받아야 돼요?"], ["ko", "원광대 어학당 개강일"], ["ko", "원광대 한국문화교육센터 다니려고 해요. 어학당 학생도 기숙사 신청 할 수 있어요?"], ["ko", "원광대 합격 결과 어디서 확인 해요?"], ["ko", "몽골어로 된 성적표 있어요. 원광대 낼때 한국어나 영어로 번역해야 돼요?"], ["ko", "전주대학부등록금얼마에요"], ["ko", "전주대 합격발표 언제"], ["ko", "전주대 장학금 2학기에도 받으려면 조건 뭐예요?"], ["ko", "딸이 전주대 붙었어요. 기숙사 신청 언제까지 해야 되는지 알려주세요."], ["ko", "D-2비자나오는데얼마나걸려요"], ["ko", "D-4 비자 필요 서류"], ["ko", "비자 신청 했는데 통과됐는지 어디서 확인해요?"], ["ko", "아들이 지방에 있어서 울란바토르에 못 가요. 부모가 대신 몽골 KVAC 가서 비자 신청 해도 되나요?"], ["ko", "KVAC 예약 날짜 바꿀 수 있어요?"], ["ko", "은행에서 잔고 증명서 미리 떼려고 해요. 비자 낼때 며칠 안에 발급한 거만 인정돼요?"], ["ko", "통장 잔고 증명 몽골 투그릭으로 되어 있어도 되는지 알려주세요"], ["ko", "작년에 토픽 3급 땄어요. 토픽 성적 유효기간 몇 년이에요?"], ["ko", "2027몽골토픽접수언제해요"], ["ko", "2027 한국 토픽 시험 날짜"], ["ko", "정부 초청 장학금 GKS 신청할때 무슨 서류 필요 해요?"], ["ko", "저 지금 24살이에요. GKS 학부 장학금 나이 제한 있어요?"], ["ko", "외국인등록 준비물 뭐예요"], ["ko", "외국인등록 신청하고 카드 나오는데 얼마나 걸려요?"], ["ko", "한국에서 식당 아르바이트 하려고 해요. 일하기 전에 하이코리아에서 허가 받아야 돼요?"], ["ko", "D-10비자바꿀때서류뭐필요해요"], ["ko", "이상한 사이트에 여권 번호 넣은 것 같아요. 내 개인정보 유출됐는지 어디서 확인해요?"], ["ko", "이 앱에서 계정 지우면 나중에 다시 살릴 수 있어요?"], ["ko", "부산대학교 학부 접수일 언제예요?"], ["ko", "한국 가서 유심칩 공항에서 사는게 좋아요?"], ["ko", "울란바토르에서 인천 비행기표 얼마예요"], ["ko", "몽골 운전면허증 한국에서 바로 쓸 수 있어요?"], ["en", "When is the placement test for JBNU Korean language school?"], ["en", "I got accepted to Jeonbuk National University. How do I apply for the dormitory?"], ["en", "JBNU tuition refund if visa rejected"], ["en", "Do I need an apostille on my high school diploma for Wonkwang University?"], ["en", "When do classes start at Wonkwang University Korean language center?"], ["en", "Wonkwang University dormitory fee per semester"], ["en", "How much is undergraduate tuition at Jeonju University?"], ["en", "My daughter got a scholarship at Jeonju University. What GPA does she need to keep it next semester?"], ["en", "How long does D-2 student visa take in Mongolia?"], ["en", "For D-4 visa, do I submit original documents or copies?"], ["en", "My son lives outside Ulaanbaatar. Can I apply for his visa at KVAC Mongolia instead of him?"], ["en", "How recent must the bank balance certificate be for Korean visa?"], ["en", "How long is a TOPIK score valid for university admission?"], ["en", "2027 TOPIK Korea registration date"], ["en", "What documents are required for GKS undergraduate application?"], ["en", "What documents do I need to bring for alien registration in Korea?"], ["en", "I am a D-2 student. Where do I apply for part-time work permission?"], ["en", "I think my personal information was leaked by a broker. How can I check and report it?"], ["en", "What is the application deadline for Seoul National University?"], ["en", "How do I get a T-money card for the subway in Korea?"], ["ko", "전북대어학당언제접수해요?"], ["ko", "전북대 학부 지원 할때 서류 뭐 내야 해요?"], ["ko", "어학당 다니는 동안 기숙사에서 살고 싶어요. 전북대 어학당 학생도 기숙사 신청 되나요?"], ["ko", "전북대 학부 개강일"], ["ko", "원광대 학부 면접 언제 봐요?"], ["ko", "원광대 학부 지원할때 서류 무엇을 준비해야 돼요?"], ["ko", "아이가 사정이 생겨서 입학 취소해야 할 것 같아요. 원광대 한국문화교육센터 등록금 환불 어떻게 받아요?"], ["ko", "전주대 합격 결과 어디서 봐요?"], ["ko", "몽골 고등학교 졸업증명서 있어요. 전주대 학부 낼 때 아포스티유 꼭 받아야 되는지 알려주세요."], ["ko", "전주대 등록금 환불 기간"], ["ko", "어학당 끝나고 대학교 학부 들어가려고 해요. 한국 안에서 D-4 비자를 D-2로 바꿀 수 있어요?"], ["ko", "비자 거절 당하면 언제 다시 신청 할 수 있어요?"], ["ko", "몽골 KVAC 몇 시까지 열어요?"], ["ko", "아들 비자 심사 끝났다고 연락 왔어요. 부모가 대신 KVAC 가서 여권 찾아와도 되나요?"], ["ko", "통장 잔고 증명 떼고 나서 돈 바로 빼면 안돼요?"], ["ko", "2027토픽시험응시료얼마예요"], ["ko", "토픽 시험 보고 성적 나오는데 얼마나 걸려요?"], ["ko", "아직 토픽 점수가 없어요. 토픽 없이도 정부 초청 장학금 GKS 학부 지원 할 수 있어요?"], ["ko", "GKS 장학금 받으면 매달 생활비 얼마 줘요?"], ["ko", "외국인등록증 발급 수수료"], ["ko", "유학생 방학 때는 일주일에 몇 시간 일해도 돼요?"], ["ko", "졸업하고 D-10 구직비자로 바꾸려고 해요. 통장에 돈 얼마 있어야 신청 되는지 궁금해요."], ["ko", "유학 브로커한테 사기 당한 것 같아요. 이거 어디에 신고 해야 돼요?"], ["ko", "한양대학교 학부 장학금 조건 알려주세요"], ["ko", "한국에서 휴대폰 개통 하려면 어느 통신사가 제일 싸요?"], ["ko", "전주에서 몽골 음식 파는 식당 어디 있어요?"], ["en", "When does Jeonbuk National University Korean language school accept applications?"], ["en", "My high school transcript is in Mongolian. Does JBNU require a Korean or English translation?"], ["en", "Is the Wonkwang University undergraduate interview online or in person?"], ["en", "Can I get a tuition refund from Wonkwang University if my visa is denied?"], ["en", "Jeonju University undergraduate semester start date"], ["en", "Where do I apply for the Jeonju University dormitory after admission?"], ["en", "After finishing language school, can I change from a D-4 to a D-2 visa without leaving Korea?"], ["en", "Is a tuberculosis test required for a D-2 visa from Mongolia?"], ["en", "I am using my father's bank balance certificate for my visa. Do I also need a family relationship certificate?"], ["en", "Where do I register for the 2027 TOPIK test in Mongolia?"], ["en", "What high school GPA is required to apply for the GKS undergraduate scholarship?"], ["en", "I moved to a new room near campus. How many days do I have to report my address change on HiKorea?"], ["en", "If I delete my account in this app, how long does it take to completely remove my data?"], ["en", "How much is monthly rent for a one-room studio near Hongdae in Seoul?"], ["ko", "전북대 학부 2027 봄학기 1차 모집 일정"], ["ko", "원광대어학당등록금얼마예요"], ["ko", "몽골 고3 학생인데 토픽 3급 땄어요. 전주대 학부 입학 장학금 얼마나 받을 수 있나요?"], ["ko", "전북대 한국어학당 기숙사 비융이랑 식비"], ["ko", "D-4 비자 은행잔고 8000달러 유지기간"], ["ko", "딸이 이번에 원광대학교 학부에 지원하려고 합니다. 부모님 재직증명서랑 소득서류는 아포스티유 받아야 하나요?"], ["ko", "몽골토픽시험몇월에있어요"], ["ko", "전주대 2차 모집 토픽 없이 지원 가능한가요"], ["ko", "KVAC 울란바토르 비자 접수 예약 방법"], ["ko", "한국 온 지 3개월 된 어학당 학생이에요. 지금 카페에서 아르바이트 해도 되나요?"], ["ko", "외국인등녹증 처음 만들때 필요 서류"], ["ko", "GKS 학부 장학금 몽골 대사관 전형 자격"], ["ko", "졸업 후 D-10 구직비자 조건"], ["ko", "유학원에서 비자 100프로 보장한다면서 돈을 먼저 달라고 해요. 이거 사기인지 어떻게 확인하나요?"], ["ko", "전북대 학부 토픽 4급 있으면 등록금 감면 몇 프로인가요"], ["ko", "원광대 한국문화교육센터 2027년 여름학기 신청 마감"], ["ko", "D2비자서류몽골은행잔고증명서"], ["ko", "한국 토픽 105회 접수 날짜"], ["ko", "전주대 학부 지원할때 고등학교 성적증명서 번역공증 꼭 해야되나요? 영어로 된 거는 안되나요?"], ["ko", "전북대 어학당 4학기 등록금 총액"], ["ko", "서울대학교 학부 외국인 입학 조건"], ["ko", "전북대 대학원 석사 장학금 신청 방법"], ["ko", "전주에서 외국인 학생 싸게 갈수있는 병원"], ["ko", "원광대 근처 원룸 보증금 싼 방 구하는 법"], ["ko", "D-2 비자 만료 한달 전인데 연장 서류 뭐 필요해요"], ["en", "JBNU undergrad fall semester tuition fee"], ["en", "how much money need in bank account for D-2 visa"], ["en", "I am high school student in Ulaanbaatar. Can I apply Wonkwang university with TOPIK 2?"], ["en", "kvac mongolia visa processing time how many days"], ["en", "Jeonju university application fee and deadline 2027 spring"], ["en", "GKS scholarship monthly allowance how much"], ["en", "Wonkwang Korean language center admission documents list"], ["en", "part time job max hours for D-2 student"], ["en", "how to register TOPIK exam in Ulaanbaatar"], ["en", "My friend say agency can make fake bank statement for visa. Is it dangerous?"], ["en", "how long take to get ARC card after apply"], ["en", "D-10 visa after graduate how many months can stay"], ["en", "how to use korean bank app for foreigner"], ["en", "Yonsei university korean language program tuition"], ["en", "Wonkwang university master degree admission schedule"], ["ko", "전북대 2027년 1학기 외국인 2차 모집 언제 시작해요?"], ["ko", "전북대 어학당 1년 학비"], ["ko", "저는 지금 토픽 2급밖에 없고 3급 시험을 기다리고 있어요. 원광대 학부 지원할 때 토픽 2급으로도 되나요?"], ["ko", "원광대어학당입학서류뭐필요해요"], ["ko", "전주대 토픽 4급 이면 장학금 얼만큼 밭을수 있어요?"], ["ko", "전주대 외국인 면접 온라인으로 봐요?"], ["ko", "전북대 합격 발표 나고 등록금 내는 기간이 며칠이에요?"], ["ko", "등록금 냈는데 표준입학허가서 언재 나와요"], ["ko", "아이가 올해 가을학기에 한국 대학교에 가려고 합니다. 몽골에서 D-2 비자 신청할 때 부모 소득 서류는 무엇을 준비해야 하나요?"], ["ko", "D-4 어학연수 비자 은행 잔고는 왜 몇 달 전에 미리 넣어둬야 하나요?"], ["ko", "울란바토르 KVAC 예약 방법"], ["ko", "비자 신청했는데 결과 어디서 확인해요?"], ["ko", "몽골에서 10월에 보는 토픽 시험 접수 언제 해요?"], ["ko", "한국토픽성적발표몇시에나와요"], ["ko", "고등학교 성적이 85점 정도인데 GKS 학부 장학금 지원해도 되나요?"], ["ko", "한국 입국하고 외국인등록중 몇일 안에 만들어야 되요?"], ["ko", "하이코리아 방문예약 하는법"], ["ko", "어학당 온 지 이제 3개월 됐고 생활비가 조금 부족합니다. 지금 바로 카페 아르바이트 허가 받을 수 있나요?"], ["ko", "학부 졸업하고 구직 비자 D-10으로 바꾸려면 뭐가 필요해요?"], ["ko", "유학원이 여권이랑 통장 비밀번호 달라고 하는데 왜 주면 안 돼요?"], ["ko", "이 앱 탈퇴하면 내 저장한 자료 다 지워지나요?"], ["ko", "전북대 대학원 석사 과정 모집 일정 알려주세요"], ["ko", "전주 학교 근처 원룸 보증금 싸게 구하는 방법"], ["ko", "유학생 감기 걸려서 병원 가면 보험 적용 되나요?"], ["ko", "D-2 비자 만료 한 달 남았는데 연장 서류 뭐예요?"], ["en", "JBNU undergraduate application documents list"], ["en", "Wonkwang university korean language center fall semester tuition how much?"], ["en", "If I get TOPIK level 3, can I get scholarship in Jeonju University?"], ["en", "When does JBNU language school send certificate of admission after pay tuition?"], ["en", "I forgot my password how to login this app again?"], ["en", "Why D-2 visa bank balance need to freeze in Mongolia bank?"], ["en", "I want to apply D-4 visa in Ulaanbaatar KVAC. Do I need apostille for high school diploma?"], ["en", "TOPIK 2027 schedule in Mongolia and score release date"], ["en", "GKS undergraduate scholarship age limit and GPA requirement"], ["en", "How to book HiKorea appointment for ARC card?"], ["en", "I am D-2 student first semester in Korea. Can I work part time job 20 hours?"], ["en", "After graduate university how to change D-2 to D-10 visa?"], ["en", "Agency ask me to send my ID card photo on Facebook, is it scam?"], ["en", "Seoul National University undergraduate tuition fee for Mongolian student"], ["en", "How to buy Korean SIM card with passport before ARC?"]];
  var PATS = [["(?<!a)b", ""], ["(?<![\\p{L}\\p{N}])Х(?=[IVX]{1,3}(?![\\p{Script=Latin}\\p{N}]))", "gu"], ["(?<![\\p{L}\\p{N}])Х(?=(?:-[рР])?\\s+(?:[аА][нН][гГ][иИ]|[кК][уУ][рР][сС]))", "gu"], ["(?<sign>−|(?<![\\p{L}\\p{N}])-)?(?<run>\\d+(?:[.,]\\d+)*)", "gu"], ["(?<![\\d.,])\\d{1,3}(?:[ \\u00A0\\u202F'’]\\d{3})+(?![\\d.,]|[ \\u00A0\\u202F'’]\\d)", "g"], ["(?<=\\d{4})[-./](\\d{1,2})[-./](\\d{1,2})(?!\\d)", "g"], ["(?<![\\d.])(\\d{1,2})\\.(\\d{1,2})\\.(?=(?:19|20)\\d{2}(?!\\d))", "g"], ["(?<!\\d)(\\d{1,2})\\s*월\\s*(\\d{1,2})\\s*일", "g"], ["(?<!\\d)(\\d{1,2})\\s*월\\s*(\\d{1,2})(?=\\s*[~～–—-]\\s*\\d{1,2}\\s*일)", "g"], ["(?<!\\d)(\\d{1,2})(?:\\s*-?\\s*р)?\\s*сарын\\s*(\\d{1,2})(?!\\d)", "giu"], ["(?<![\\p{Script=Latin}\\d])(?:([A-Z]{1,2})([\\p{Zs}\\t\\p{Pd}])?(\\d{7,8}(?:\\p{Pd}\\d+)?)|[A-Z]\\d{3}[A-Z]\\d{4})(?!\\d)", "giu"], ["(?<![\\p{Script=Latin}\\d])([A-Z]{1,2})([\\p{Zs}\\t\\p{Pd}]|\\n)?(\\d+(?:[\\p{Zs}\\t\\p{Pd}]\\d+)*)", "giu"], ["(?<![\\p{Script=Latin}\\d])([A-Z]{1,2})([\\p{Zs}\\t\\p{Pd}])?(\\d+(?:[\\p{Zs}\\t\\p{Pd}]\\d+)+)", "giu"], ["(?<![\\d.,])((?:\\d+(?:[.,]\\d+)?[ \\t]*(?:억|천만|백만|십만|만|천|백|십)[ \\t]*)+)(?:(\\d{1,4})(?=[ \\t]*(?:원|명|투그릭|달러|위안|엔)))?", "g"], ["(합격|점수|(?<![가-힣])만점|(?<![가-힣])비자)", "u"], ["(?<=[.!?])\\s+", ""], ["(?<![\\d-])(\\d{2})-(\\d{2})(?![\\d-]|\\s*(?:시|時|h\\b|:\\d))", "g"], ["(?<![(\\-A-Za-z])GKS(?![)A-Za-z])", ""], ["(?<![(A-Za-z])KVAC(?![)A-Za-z])", ""], ["\\b(?:(gks|jobs?|part-time|internships?|exchange|volunteer\\w*|(?<!\\b(?:does|do|it|process|applications?|that|this) )work(?:ing)?)|visas?|d-?\\d+|kvac|dorm\\w*|housing|scholarships?|topik(?! ?(?:level |grade )?\\d)|permits?|permission|cards?|arc|insurance|passports?|hikorea|exten(?:d|sion)\\w*|bank|accounts?|exams?|tests?|transfer\\w*|(?:appl(?:y|ying|ied)|applications?)(?: (?:is|are))?(?: due)? for (?:an? |the |my |your |our |his |her |their )?(?!undergrad|bachelor|universit|college|school|program|course|class|degree|admission|enrol|intake|entry|semester|term|year|spring|summer|fall|autumn|winter|march|june|september|december|next|this|20\\d\\d|first|second|third|round|language|korean?|jbnu|jeonbuk|jeonju|wonkwang|wku|jj|it\\b|both|two|three|more|another|other|any|all|one|many|several|different|multiple|private|national|public|foreign|international|freshm|new|stud|institute|major|master|ph|graduate|online|free|son|daughter|child|kid|brother|sister|friend|a\\b)[a-z]+)\\b", "i"], ["(?<=[?？!\\n]|\\.(?!\\d)|[가-힣]데,?\\s|,\\s)", ""], ["(?<!무)[햇냇봣왓갓잇엇앗겟됫렷쳣졋](?=어|습|는|나|던|다)", "g"], ["(?<![가-힣])머(?=\\s|예요|에요|가\\s|를\\s|해|내)", "g"], ["(혜택|(뭐|뭘|무엇을?)\\s*(주|줘|받)|돈[^.?!]{0,8}얼마|얼마[^.?!]{0,8}(주|줘|받))[가-힣]*|(?<=(GKS|장학(금|생)))(이|가|은|는)?\\s*(뭐|무엇|뭔|무슨\\s*장학금)([예에]요|이에요|인가요?|가요?|죠|지|야)", "g"], ["(?<![가-힣])((제일|가장|더)\\s*)?(싼|저렴한|좋은|유명한|쉬운)\\s*(대학교?|학교|어학당)[^.?!]*|학교\\s*추천[가-힣\\s]*|(어느|어떤)\\s*(대학교?|학교)(가|이)\\s*((제일|가장|더)\\s*)?(좋|싸|쉬|저렴|유명)[가-힣]*", "g"], ["원룸|자취|보증금|월세|전세|(?<![가-힣])(방|집)(을|를|이|도|은)?\\s|짐", ""], ["(?<![가-힣])((더|제일|가장|훨씬|좀|덜|많이|너무)\\s*)*(비싸|비싼|싼|저렴|싸(?=요|나|지|죠|게|고|냐|\\s|[?？]|$))[가-힣]*(\\s*(데|곳|거|것|쪽|편)(?![가-힣]{3})[가-힣]*)?", "g"], ["(토픽|TOPIK)(?![^]*(장학|깎|할인|면제|\\d\\s*급))[^.?!]{0,12}?((?<![가-힣])|(?<=[때면시]))(돈|비용|시험비|접수비|응시비|가격|수수료|요금)(을|은|이|는|가)?", "gi"], ["지원(을)?\\s*(하고(\\s*(나서|나면))?|한\\s*(뒤|후|다음))(에는|에|로|부터)?(?=[^.?!]{0,24}(면접|발표|등록금|결과))|합격\\s*(하고(\\s*(나서|나면))?|하면|되면|한\\s*(뒤|후|다음))(에는|에|로|부터)?(?=[^.?!]{0,10}(등록금|학비|수업료|((?<![가-힣])|(?<=[면고뒤후]))돈))", "g"], ["(?:(?<!신)입학\\s*)?(?:원서|지원|접수|신청)(?:를|을|서)?\\s*(?:접수|신청|지원|제출|쓰|쓸|내|낼|넣|넣을)?\\s*(?:하는|하|할|는)?\\s*(?:때|데|려면|면)(?:는|에|에는)?\\s*(?:돈|비용)[^.?!]*", "g"], ["(?<=(?:^|대|대학교?|학부|신입학|어학당|과정|센터|학교|학과|입학|유학|연수|학기)(?:에|의)?\\s*)신청(을|를|은|는|이)?(?=[^]{0,12}(언제|몇\\s*월|며칠|기간|마감|일정|날짜))", "g"], ["(?<=(^|[.?!]|대|대학교|학부|신입학|어학당|센터|과정|최종|입학|면접|하고|나서|뒤에?|후에?|차)\\s*)(결과(\\s*발표)?|발표)", "g"], ["(?<![가-힣])돈(을|은|이)?\\s*얼마(나|를)?\\s*(내|들)[가-힣]*", "g"], ["(?<![가-힣])돈(을|은)?\\s*언제(까지|부터)?\\s*(내|납부|보내|입금)[가-힣]*", "g"], ["(?<![가-힣])등록\\s*(기간|마감일?|기한|날짜)", "g"], ["(?<![가-힣])입학\\s+원서\\s*접수", "g"], ["\\b(at|in) (a |an |the )?((convenience|grocery|clothing) store|store|restaurant|cafe|coffee shop|shop|supermarket|hotel|bakery)s?\\b(?<=\\b(work\\w*|job)\\b[^]*)", "gi"], ["\\bwhen (can|may|could) (i|we|he|she|students?|my \\w+) (start )?(working|work|doing|have|get)( (a )?(part-time( (job|work))?|job))?\\b(?<=\\b(work\\w*|job|part-time)\\b)", "gi"], ["(?<!\\bvisa )\\bpaper ?work\\b", "gi"], ["\\b(?<!when )(can|could|may) (i|we) (still )?apply( now| today)?\\b", "gi"], ["\\b(?<!uni-)(submit(ting)? )?(my |the |an? )?(enroll?ment )?(applications?( form)?|(?<!graduate )admissions?|(?<!\\bgraduate )admissions?(?= (period|dates?|schedule|deadline|open|start|begin)))( (period|dates?|schedule|deadline))?\\b|\\bapply(ing)?\\b", "gi"], ["\\b(?<!uni-)((announce|publish|release) )?((admissions?|final|my|the) )*results?\\b(?<!\\b(match|game|election|search|blood|football|soccer|exam|test) results?)( (are|is|be|get|come|will be) (announced|released|published|out))?", "gi"], ["\\b(?<!visa [^?]{0,20})(when are (the |my )?)?(documents?|papers?) (are |is )?due( date)?\\b", "gi"], ["\\bwhere is (the |this |your |my )?(school|university|campus|institute|it)( located)?\\b(?! of)|\\b(in )?(what|which) (city|town|region|province|area)( of korea)? (is|are) (the |this |your |my )?(school|university|campus|college|institute|it)\\b(?! of)[^?.!]*|(?<=^|: )\\s*location\\b", "gi"], ["(?<=^|: )\\s*(who|where) (can|should|do) (i|we) (ask|contact|call)\\b", "gi"], ["(?<!비자[^]*)((다시|또|재차)\\s*(지원|접수|원서\\s*접수)|재지원)(?![^]*비자)", "g"], ["(?<=[1-9]차)(에|로|도)?\\s*지원", "g"], ["(?<=GKS[^.?!]{0,60})(비행기\\s?(표|값|티켓)|항공권)|(비행기\\s?(표|값|티켓)|항공권)(?=[^.?!]{0,60}GKS)", "g"], ["(?<!\\d)(3|6|9|12)월(에|부터)?\\s*((?:(?:한국|유학|어학당|어학연수|학부|대학|대학교|[가-힣]{2,5}대|[가-힣]{2,5}대학교)(?:에|으로|를|을|에서)?\\s*)*)((가고|가려|가면|갈|들어가|들어갈)[가-힣]*(\\s*싶[가-힣]*)?|(시작하|다니)(려[가-힣]*|고\\s*싶[가-힣]*|는(?=\\s*(학기|과정|수업))))", "g"], ["원서\\s*(접수|낼\\s*때|내는|제출|신청)?\\s*(하는\\s*)?(데\\s*)?(드는\\s*)?(비용|비(?=\\s|$|는|가|를)|돈|수수료|요금)|(?<!(토픽|TOPIK|시험|비자|장학금)\\s*)(지원|접수)\\s*(비용|비(?=\\s|$|는|가|를))", "g"], ["(?<!(전기|후기)\\s*)모집(?=\\s|$|을|은|이|일|기간|시작|마감|언제|하)", "g"], ["(?<![\\d.~-])[3-8]\\s*학기", "g"], ["(?<!(면접|시험).{0,16})(뭐|뭘|무엇을?|무얼)\\s*(를|을)?\\s*(가져|가지고|챙겨|챙기|준비해|준비하|들고)(?!.{0,12}(면접|시험))", "g"], ["(?<!KVAC[^?]*)((이미|벌써)\\s*)?예약(을|은|이)?\\s*((이미|벌써)\\s*)?(했는데|했거든[가-힣]*|해\\s?(놨|놓|뒀|두었|둔)[가-힣]*|잡았[가-힣]*|잡아\\s?(놨|놓|뒀|두었|둔)[가-힣]*|한\\s*(거|건|것)[가-힣]*)(?=[^?]{0,24}(가도|가면|되|돼|유효|취소|그대로|괜찮))", "g"], ["(?<!KVAC[^?]*)예약(을|은|도)?\\s*(없이도?|안\\s*하고도?|안\\s*해도|하지\\s*않고도?)(?![^?]*KVAC)", "g"], ["(?<=[가-힣A-Z])(?<!(한국어|한국말|영어|말|언어|토픽|TOPIK|급|급수|성적|점수|예약|유학원|에이전시|브로커|업체|상관|관계|문제|빠짐|틀림)(이|가|은|는|을|를|도)?\\s*)\\s*없이도?(?=[\\s?.!]|$)", "g"], ["나와|나오|발표(?!일로부터)|심사 기간은|알려 줘|(?<!깎아 )줘요|받을 수", ""], ["^(?!.*(학부|학위|대학생|D-?2)).*(지\\s*[^\\s]{1,4}\\s*(달|개월|주|일)?\\s*(만에|됐|되|된|지났|밖에|째).*(알바|아르바이트|시간제|일\\s?(할|해|을))|(알바|아르바이트|시간제|(?<![가-힣\\d])일)(은|는|을|를)?\\s*언제부터|언제부터\\s*(알바|아르바이트|시간제|일(을|할|해)))", ""], ["(?<!(기간|시간|길이)(이|은|는|가)?\\s*)얼마(?!나?\\s*(더\\s*)?(걸|기다|오래|자주|있을|머|동안|전))|몇 ?원|(응시료|수수료|전형료|요금|가격|비용)$", ""], ["(?<!\\d)\\d{1,2}월(?!\\s*입학)", ""], ["(?<![가-힣])(이\\s*(대학|학교)|여기)", ""], ["(서울|인천|경기도?|(?<!비\\s?)수도권(?!\\s*(밖|외))|부산|대구|대전|광주|울산|제주도?|강원도?|충청도?|경상도?)[가-힣]{0,2}\\s*(있는\\s*)?((국립|사립|좋은|유명한|4년제)\\s*)?(대학(?!로)|어학당|학교)", ""], ["(?<![A-Za-z])([C-H])-?(\\d{1,2}(?!\\d)(?:(?:(?<=D-?4)-[2-9]|(?<=D-?2)-[5-9])(?!\\d))?)", "gi"], ["(?<![\\d.~-])([1-6])\\s?급", "g"], ["(토픽|TOPIK)?\\s*(?<![\\d.~-])[1-6]\\s?급(까지)?(은|는|을|를|이|가|도|에|에서)?\\s*(떨어|탈락|불합격|실패|못|안\\s*(되|돼|나왔|나와))[^\\s]*(\\s*(땄|따|했|하|봤)[^\\s]*)?", "g"], ["(?<![\\d.~-])[1-6]\\s?급(을|를)?\\s*(준비|공부|목표|도전)[^\\s]*", "g"], ["(?<![\\d.~-])[1-6]\\s?급\\s*(보다|에서|이었|였|인데|이지만|있는데|있지만|[은이도]\\s*안)", "g"], ["(?<![\\d.])([1-9])\\s?차(?!이|량|례)", "g"], ["(?<![\\d.])([1-9])차", "g"], ["(1\\d\\d|\\d\\d(?=\\s?회.{0,12}IBT)|(?<=IBT\\s*(?:시험\\s*)?(?:제\\s*)?)\\d\\d)\\s?회", "g"], ["한\\s?해|연간|매년|일\\s?년|(?<!\\d)1\\s?년", ""], ["예대|예술|미술|음악|(?<![가-힣])(음대|미대)|디자인|예능|무용", ""], ["의과학|간호|(?<![가-힣])(의대|약대|치대)|의예|약학|한의", ""], ["(?<![가-힣])(?!(입|유|어|방|개|휴|복|재|편입|진)학과)(?!(어느|무슨|어떤|모든|다른|같은|여러|희망|지원|관련|인기|이)\\s?(학과|전공|계열))[가-힣]{1,12}(학과|계열|전공|생명과학대학)(?!별)|(?<![가-힣])(수의|농|자연|사범|법|생활과학|농업생명과학)대(학)?(?!교|원|사)", ""], ["인문|국문(?=과|학)|영문(?=과|학)|사회(과학|복지|계열)|(?<!(관광|호텔)\\s?)경영|경상(?=대학|계열)|경제(?=학|과)|무역(?=학|과)|행정(?=학|과)|회계", ""], ["(?<!비\\s?)수도권(?!\\s*(밖|외))|서울|인천|경기도?", ""], ["(?<!유학생(과|이나|,)\\s?)어학연수생", ""], ["(20\\d\\d)\\s*(?:년|학년도)?\\s*(?:\\d{1,2}월\\s*)?(?=봄|가을|여름|겨울|전기|후기|신?입학|학기|입시|학년도)|(?<!(?:토픽|topik|시험|gks|장학)[^.?!]{0,12})(20\\d\\d)\\s*년도?(?:에|에는)?\\s*(?=원서|접수|지원|모집|합격|등록금)", "gi"], ["(보낼|보내는|부칠|부치는|제출할|우편)\\s*(주소|곳|데)|(?<!메일\\s*)주소(는|가|를|좀)?\\s*(알려|뭐|무엇|어디|어떻|있|$)|어디로\\s*(보내|부치|부쳐)|주소.{0,14}(보내|부치|부쳐|제출)|(보내|부치|부쳐|제출).{0,14}주소", ""], ["(?<!under)graduat", ""], ["(?<!under)graduate (scholar|guideline|program|school|student)", ""], ["(?<=\\bgks\\b[^.?!]{0,60})\\b(flight|plane|air) ?(tickets?|fares?|cost)?\\b", "gi"], ["(?<!(visa|gks|topik|test|exam|scholarship|master|graduate|track|permit) |uni-)\\bapplication (deadline|period|dates?)", "gi"], ["\\baccept(s|ing)? applications?|(?<!\\b(gks|topik|visa|dorm\\w*|scholarship)\\b[^.?!]*)\\b(uni-)?applications?( period)? (start|open|begin)(s|ing)?\\b", "gi"], ["\\badmission application\\b|(?<!\\bvisa\\b[^]*)\\b(re-?apply(ing)?|apply(ing)? again)\\b(?![^]*\\bvisa\\b)", "gi"], ["(?<!when (do|should) (i|we|you|they) )\\bneeds?\\b|\\brequire|\\bmust\\b|\\beligib", ""], ["undergrad|bachelor|freshm[ae]n|(?<!(master|masters|master's|doctor|doctoral|doctorate|ph\\.?d\\.?) )degree", ""], ["\\b(universit\\w*|colleges?|schools?|institutes?|programs?) (located )?(in|near|around) (the )?(seoul|busan|incheon|daegu|daejeon|gwangju|ulsan|jeju|gyeonggi|capital)|(?<!outside (the )?)\\b(seoul|busan|incheon|daegu|daejeon|gwangju|ulsan|jeju|gyeonggi)('s)? (area )?(universit\\w*|colleges?|schools?|language)", ""], ["(?<![a-z])([c-h])-?(\\d{1,2}(?!\\d)(?:(?:(?<=d-?4)-[2-9]|(?<=d-?2)-[5-9])(?!\\d))?)", "gi"], ["(?<![\\d,₩.-])\\b(1\\d\\d|(?<=\\bibt (?:test |exam )?(?:round )?)\\d\\d|\\d\\d(?=(?:st|nd|rd|th)? (?:round |test )?ibt\\b))(?:st|nd|rd|th)?\\b(?!,\\d| ?(?:won|krw|days?|hours?|points?|%))", "g"], ["(?<![\\d,₩.])\\b(1\\d\\d|(?<=\\bround )\\d\\d)(?:st|nd|rd|th)?\\b(?![,.]\\d|%)", "g"], ["(?<!outside (the )?|non-)\\b(seoul|incheon|gyeonggi|capital(?= (area|region)))", ""], ["(?<!students and )language trainees", ""], ["\\b(20\\d\\d)\\b(?=.{0,12}\\b(?:intake|entry|admission|enrol|semester|spring|fall|autumn|academic|uni-(?:application|results)))|(?<=\\b(?:spring|fall|autumn|intake|entry|academic year|uni-application period|uni-results(?: announced)?) (?:of |for |in )?(?:the )?)(20\\d\\d)\\b|(?<=\\b(?:start|enter|enrol|begin|go|come|study|join)\\w*\\b[^.?!]{0,30}\\b(?:in|from) )(20\\d\\d)\\b", "g"], ["\\bi( am|'m)?( now| currently| already| still)? in korea\\b|(topik|test|exam|round).{0,44}(?<!(study|studying|study korean|learn korean|learning korean|university|universities|live|work) )\\b(in|for) korea\\b|\\bkorea (topik|test|exam)|topik korea", ""], ["(?<!study in )\\bkorea\\b", ""], ["appl|deadline|intake|(?<!certificate of )admission|enrol", ""], ["\\b(mailing|postal|shipping|street) address|\\baddress (for|to) .{0,24}(document|mail|send)|(?<!e-?mail |email-)\\baddress of\\b|\\bwhere .{0,24}\\b(send|mail|post)\\b", ""], ["(?<=[?？!])\\s*|(?<=(?:[가-힣a-z]{2}|\\uE000|[a-z]-\\d{1,2}|[가-힣]\\))\\s?[.。])\\s+|(?<=[a-z가-힣]\\s?\\d{1,4}[.。])\\s+(?!\\d{1,2}[.])|(?<=[어아해돼되에예고든지네데와워져셔여겨켜춰줘봐써쳐세나까]요|니다)\\s+(?!아니면|혹은|또는)(?=\\S+\\s+\\S)|\\n+", "i"], ["(?<=(?:[았었했됐됬렸졌왔갔냈났샀봤셨겼켰혔쳤섰탔잤뺐폈였뒀줬웠있없]는|던)데),?\\s+|,\\s+(?=(?:how|what|when|where|which|who|why|can|could|do|does|did|is|are|am|should|will|would|may)\\b)|(?<=^[^?]{8,}),?\\s+(?=(?:(?:but|and|so) )?(?:i|we) (?:still )?(?:do ?n['o]?t|don.t|dont|have no idea|am not sure|wonder|want to know|would like to know|need to know) (?:know |about )?(?:when|how|what|where|which|if)\\b)|(?<=^(?:i|my|we)\\b[^?]{8,})\\s+(?=(?:can|could|do|should) i\\b|(?:how|what|when|where|which) (?:much|many|long|is|are|do|does|can|will|should)\\b)", "i"], ["(?<=[a-z])’(?=[a-z])", "gi"], ["(?<![a-z])(gks|kvac|topik|uway|pbt|ibt)(?![a-z])", "gi"], ["(?<![a-z\\d-])([c-h])-?(\\d{1,2}(?:(?<=d-?4)-[2-9]|(?<=d-?2)-[5-9])?)(?![\\d.%])", "gi"], ["(?<=[.。!?？])\\s+", ""]];
  var now = /* @__PURE__ */ new Date("2026-12-26T12:00:00+09:00");
  var programs = programsFor(PROGRAMS, true);
  var rules = rulesAt(RULES, now);
  var targets = [null, ...programs.map((p) => p.id)];
  var runs = QS.flatMap(([lang, q], i) => [[lang, q, null], [lang, q, targets[1 + i % programs.length]]]);
  var json = (v) => JSON.stringify(v, (k, x) => typeof x === "number" && !Number.isInteger(x) ? +x.toFixed(9) : x);
  var count = runs.length;
  var find = (a, b) => runs.slice(a, b).map(([lang, q, target]) => json(findEvidence(q, { lang, target, programs, rules, now })));
  var more = ["여권 AB1234567 이에요", "My passport no. E 1234567, thanks", "РД УБ12345678 миний регистр", "3만 5천 원과 12월 3일, 2026-12-28", "7:30 pm에 20만원 냈어요 12-31", "XII ХII IV анги 1-р сарын 5", "010-1234-5678로 전화 주세요 🙂 a1b2"];
  var lines2 = allAskSources().flatMap((it) => [...it.lines.ko, ...it.lines.en]).filter((_, i) => i % 3 === 0);
  var read = () => [
    ...[...more, ...lines2, ...lines2.map((l, i) => l + " " + more[i % more.length])].map((t) => json([maskAsk(t), [...numbersIn(t)], datesIn(t), maskLines([t]), dateParts(t), numberReadings(t), dateText(t, false), firstSentence(t)])),
    ...PATS.map(([p, f]) => json([p, f, [...more, ...QS.slice(0, 90).map((q) => q[1]), ...lines2.slice(0, 40)].map((t) => {
      const g = new RegExp(p, f.includes("g") ? f : f + "g");
      return [[...t.matchAll(g)].map((m) => [m.index, ...m, m.groups ? { ...m.groups } : 0]), t.replace(new RegExp(p, f), "<$&>"), t.split(new RegExp(p, f)), new RegExp(p, f).test(t), t.search(new RegExp(p, f))];
    })]))
  ];
  return __toCommonJS(stdin_exports);
})();
