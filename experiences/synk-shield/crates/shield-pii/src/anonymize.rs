//! 한국어 9종 결정적 익명화: `desktop/renderer/solio-mentor-model.mjs`의 `anonymize`(151~188행 RULES와 뒤처리)를
//! 그대로 옮긴 100% 패리티 포팅. JS 정규식의 앞보기·뒤보기는 fancy-regex로, `\d`·`\s`·`\b`는 JS 뜻(ASCII 숫자,
//! ECMAScript 빈칸, ASCII 낱말 경계)으로 바꿔 쓴다. 위치는 바이트 오프셋으로 다루고, JS가 UTF-16 길이로 자르는
//! 자리(뒤 24·40자 살피기, 키 길이 정렬)는 UTF-16 단위로 맞춘다. (손님 추가 가림 extraMasks는 Shield가 쓰지 않아 뺐다)
use fancy_regex::Regex;
use std::cell::RefCell;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;
use zeroize::Zeroizing;

/// ECMAScript `\s` 문자 묶음(대괄호 안에 넣는 꼴).
const JS_WS: &str = r"\t\n\x0B\x0C\r \x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}";

fn js(p: &str) -> String {
    // \s → ECMAScript 빈칸, \S 미사용, \d → [0-9]
    let ws = format!("[{JS_WS}]");
    let mut out = String::with_capacity(p.len() + 64);
    let mut chars = p.chars().peekable();
    let mut in_class = false;
    while let Some(c) = chars.next() {
        if c == '\\' {
            match chars.next() {
                Some('s') => out.push_str(if in_class { JS_WS } else { &ws }),
                Some('d') => out.push_str(if in_class { "0-9" } else { "[0-9]" }),
                Some(n) => {
                    out.push('\\');
                    out.push(n);
                }
                None => out.push('\\'),
            }
            continue;
        }
        if c == '[' && !in_class {
            in_class = true;
        } else if c == ']' && in_class {
            in_class = false;
        }
        out.push(c);
    }
    out
}

fn re(p: &str) -> Regex {
    fancy_regex::RegexBuilder::new(&js(p))
        .backtrack_limit(200_000_000)
        .build()
        .unwrap_or_else(|e| panic!("anonymize rule: {e}: {p}"))
}

thread_local! {
    /// 정규식 엔진 오류(역추적 한도 등)가 한 번이라도 났는지. 났으면 가림 결과를 믿지 않고 닫힌 실패로 처리한다.
    static ENGINE_ERROR: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

fn note<T>(r: Result<T, fancy_regex::Error>) -> Option<T> {
    match r {
        Ok(v) => Some(v),
        Err(_) => {
            ENGINE_ERROR.with(|e| e.set(true));
            None
        }
    }
}

/// 오류가 나면 거기서 멈추는 captures_iter.
fn caps_all<'t>(r: &Regex, t: &'t str) -> Vec<fancy_regex::Captures<'t>> {
    let mut v = Vec::new();
    for c in r.captures_iter(t) {
        match note(c) {
            Some(c) => v.push(c),
            None => break,
        }
    }
    v
}

fn finds_all(r: &Regex, t: &str) -> Vec<(usize, usize)> {
    let mut v = Vec::new();
    for m in r.find_iter(t) {
        match note(m) {
            Some(m) => v.push((m.start(), m.end())),
            None => break,
        }
    }
    v
}

const BANKS: &str = "국민|신한|우리|하나|농협|기업|산업|수협|카카오뱅크|토스뱅크|케이뱅크|SC제일|제일|씨티|대구|부산|경남|광주|전북|제주|새마을금고|신협|우체국|IBK|KB|NH";
const SIDO: &str = "서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|충청북도|충청남도|전북|전남|전라북도|전라남도|경북|경남|경상북도|경상남도|제주";
const NAME_END: &str = "(?=(?:님|씨|은|는|이|가|의|와|과|을|를|도|에게|에서|에|께|으로|로|랑|까지|부터|만|처럼|보다|한테)?(?:$|[^가-힣A-Za-z0-9]))";
const GAP: &str = r"(?:\s*[:：]\s*|\s+)";
const PERSON_VALUE: &str = r#"["“'‘「『]?([가-힣]{2,10}(?=$|[^가-힣A-Za-z0-9])|[A-Z][a-z]+(?:-[A-Za-z]+)?(?:[ \t]+[A-Z][a-z]+(?:-[A-Za-z]+)?){1,2}(?![A-Za-z]))"#;
const LATIN_WORD: &str = "[A-Z][A-Za-z0-9&]*";
const LATIN_NEXT: &str = r"(?:[ \t]+(?:of|the|and|for|in|on|at|to|de|la|da|von|van|&))*[ \t]+(?!\d+(?=[가-힣]))(?!(?:19|20)\d{2}(?![A-Za-z]|[ \t]+[A-Z]))(?![A-Z0-9][A-Za-z0-9&]*[ \t]*[:：])[A-Z0-9][A-Za-z0-9&]*";
const LATIN_SUFFIX: &str = r"(?:(?:,[ \t]*|[ \t]+)(?:Co\.?,?[ \t]*Ltd\.?|Inc\.?|Corp\.?|Corporation|Ltd\.?|LLC|LLP|GmbH|PLC|Pte\.?[ \t]*Ltd\.?)(?![A-Za-z0-9&]))";
const NAME_PARTICLE: &str = "(?:이|가|은|는|을|를|의|와|과|도|만|께|에게|에서|으로|로|랑|한테)";
const SHORT_NAME_END: &str = "(?=(?:씨|님|대표)?(?:이|가|은|는|을|를|의|와|과|도|만|께|에게|에서|으로|로|랑|한테)?(?:$|[^가-힣A-Za-z0-9]))";
pub const SEP: &str = "\n\u{0}\n";

fn latin_multi() -> String {
    format!("(?:{LATIN_WORD}(?:{LATIN_NEXT}){{0,24}}{LATIN_SUFFIX}+|{LATIN_WORD}(?:{LATIN_NEXT}){{1,24}}(?![A-Za-z0-9&]))")
}

fn set(words: &[&'static str]) -> HashSet<&'static str> {
    words.iter().copied().collect()
}

struct Sets {
    person: HashSet<&'static str>,
    client: HashSet<&'static str>,
    company: HashSet<&'static str>,
    field_label: HashSet<&'static str>,
    name_cont: HashSet<&'static str>,
}

fn sets() -> &'static Sets {
    static S: OnceLock<Sets> = OnceLock::new();
    S.get_or_init(|| Sets {
        person: set(&["키워드", "특징", "가격", "매장", "고객층", "기술", "제품군", "분야", "연락처", "성함", "상품", "메뉴", "제품", "서비스", "이사", "사례", "기업", "브랜드", "고객", "업종", "사업", "아이템", "작품", "모델", "성과", "지표", "이미지", "번호", "전화", "메일", "주소", "경력", "약력", "소개", "인사", "역할", "직함", "한명", "한분", "본인", "자신", "혼자", "이력", "포함"]),
        client: set(&["확보", "발굴", "관리", "유치", "만족", "확대", "다변화", "리스트", "목록", "수", "수가", "수는", "수를", "이탈", "유지", "계약", "정보", "대상", "현황", "명단", "후보", "요구", "반응", "사례", "중", "모두", "전체", "다수", "일부"]),
        company: set(&["설립", "전환", "형태", "법인", "입니다", "이며", "이고", "예정", "등기", "설립예정", "등록", "형태로", "으로", "로",
            "사업계획서", "계획서", "제안서", "보고서", "소개서", "문서", "대표", "대표이사", "대표자", "담당자", "창업자", "임원", "직원", "팀장", "이사",
            "개요", "소개", "현황", "전략", "계획", "내용", "목차", "요약", "당사", "본사", "자사", "귀사", "우리",
            "임직원", "관계자", "구성원", "계약", "협약", "체결", "연혁", "일동", "임원진", "직원들", "관련", "소속", "명의", "측"]),
        field_label: set(&["연락처", "전화", "전화번호", "이메일", "메일", "업종", "업태", "종목", "주소", "소재지", "회사명", "상호", "직위", "직책", "소속", "부서", "설립일", "사업자번호", "계좌",
            "기업명", "상호명", "업체명", "법인명", "성명", "담당자", "대표", "대표자", "대표이사", "휴대폰", "핸드폰", "팩스", "홈페이지", "웹사이트", "생년월일", "학력", "경력", "매출", "자본금", "직원수", "비고", "역할", "담당",
            "지분", "전공", "지역", "나이", "성별", "국적", "특기", "분야", "인원", "규모", "위치", "국가", "도시", "언어", "예산", "기간", "일정", "목표", "성과", "현황", "상태", "등급", "점수", "비율"]),
        name_cont: set(&["그리고", "및", "또는", "또한", "그외", "이하", "외", "함께", "같이"]),
    })
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Stop {
    None,
    Person,
    Client,
    Company,
}

#[derive(Clone, Copy)]
enum Skip {
    None,
    Prefix,
    Suffix,
}

struct Rule {
    kind: &'static str,
    re: Regex,
    group: bool,
    digits: bool,
    human: bool,
    key: bool,
    stop: Stop,
    skip: Skip,
}

impl Rule {
    fn stop_has(&self, s: &str) -> bool {
        let st = sets();
        match self.stop {
            Stop::None => false,
            Stop::Person => st.person.contains(s),
            Stop::Client => st.client.contains(s),
            Stop::Company => st.company.contains(s),
        }
    }
}

struct Compiled {
    rules: Vec<Rule>,
    name_cont: Regex,
    name_after_join: Regex,
    name_suffix: Regex,
    pred_end: Regex,
    name_title_next: Regex,
    labelish_end: Regex,
    skip_prefix: Regex,
    skip_suffix_num: Regex,
    label_next: Regex,
    comma_join: Regex,
    next_word: Regex,
    hangul_only: Regex,
    latin_suffix_end: Regex,
    corp_marks: Regex,
}

fn compiled() -> &'static Compiled {
    static C: OnceLock<Compiled> = OnceLock::new();
    C.get_or_init(|| {
        let lm = latin_multi();
        let r = |kind, p: String, group, digits, human, key, stop, skip| Rule { kind, re: re(&p), group, digits, human, key, stop, skip };
        let rules = vec![
            r("email", r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}".into(), false, false, false, false, Stop::None, Skip::None),
            r("rrn", r"(?<![\d-])\d{6}-[1-8]\d{6}(?![\d-])".into(), false, false, false, false, Stop::None, Skip::None),
            r("rrn", r"(?:주민등록번호|주민번호)\s*[:：]?\s*(\d{6}[1-8]\d{6})(?!\d)".into(), true, true, false, false, Stop::None, Skip::None),
            r("account", format!(r"(?:{BANKS})(?:은행)?\s*(?:계좌(?:번호)?)?\s*[:：]?\s*\d[\d-]{{8,}}\d(?![\d-])"), false, false, false, false, Stop::None, Skip::None),
            r("account", r"(?:입금계좌|정산계좌|계좌번호|계좌)\s*[:：]?\s*(\d[\d-]{8,}\d)(?![\d-])".into(), true, true, false, false, Stop::None, Skip::None),
            r("bizno", r"(?<![\d-])\d{3}-\d{2}-\d{5}(?![\d-])".into(), false, false, false, false, Stop::None, Skip::None),
            r("bizno", r"사업자(?:등록)?번호\s*[:：]?\s*(\d{10})(?!\d)".into(), true, true, false, false, Stop::None, Skip::None),
            r("phone", r"(?<![\d+-])(?:\+82[-\s.]?(?:0?1[016789]|0?2|0?[3-6]\d|0?70)[-\s.]?\d{3,4}[-\s.]?\d{4}|0(?:1[016789]|2|[3-6]\d|70|50\d?)[-\s.]?\d{3,4}[-\s.]?\d{4}|\(0(?:1[016789]|2|[3-6]\d|70|50\d?)\)[-\s.]?\d{3,4}[-\s.]?\d{4}|0(?:1[016789]|2|[3-6]\d|70|50\d?)\)[-\s.]?\d{3,4}[-\s.]?\d{4}|\+(?!82)\d{1,3}[-\s.]\d{1,4}[-\s.]\d{3,4}[-\s.]?\d{3,4})(?![\d-])".into(), false, false, false, false, Stop::None, Skip::None),
            r("address", format!(r"(?:{SIDO})(?:특별자치시|특별자치도|특별시|광역시|도|시)?(?:\s+[가-힣0-9]+(?:시|군|구|읍|면))*\s+(?:[가-힣0-9.]+(?:로|길)(?:\s*\d+(?:번길|번안길))?\s*\d+(?:-\d+)?|[가-힣0-9]+(?:동|리|가)\s*\d+(?:-\d+)?(?:번지)?)(?:,?\s*\d+층)?(?:\s*\d+호)?"), false, false, false, false, Stop::None, Skip::None),
            r("address", r"(?:주소|소재지|사업장)[ \t]*[:：]?[ \t]*((?:[가-힣]+(?:시|군|구)[ \t]+)+(?:[가-힣0-9.]+(?:로|길)(?:[ \t]*\d+(?:번길|번안길))?[ \t]*\d+(?:-\d+)?|[가-힣0-9]+(?:동|리|가)[ \t]*\d+(?:-\d+)?(?:번지)?)(?:,?[ \t]*\d+층)?(?:[ \t]*\d+호)?)".into(), true, false, false, false, Stop::None, Skip::None),
            r("client", format!("(?:고객사|거래처|협력사|납품처){GAP}({lm})"), true, false, false, false, Stop::None, Skip::None),
            r("company", format!(r"(?:(?:회사명|기업명|상호명|업체명|법인명){GAP}|상호\s*[:：]\s*)({lm})"), true, false, false, false, Stop::None, Skip::None),
            r("client", format!(r"(?:고객사|거래처|협력사|납품처){GAP}((?:주식회사|㈜|\(주\))?\s*[가-힣A-Za-z0-9&]{{2,20}}?){NAME_END}"), true, false, false, false, Stop::Client, Skip::None),
            r("company", format!(r"(?<![가-힣A-Za-z0-9&])([가-힣A-Za-z0-9&]{{2,20}})(?:㈜|\(주\)|주식회사|유한회사){NAME_END}"), false, false, false, true, Stop::None, Skip::None),
            r("company", format!(r"(?<![가-힣A-Za-z0-9])(?:주식회사|유한회사|㈜|\(주\))[ \t]*([가-힣A-Za-z0-9&]{{2,20}}?){NAME_END}"), false, false, false, true, Stop::None, Skip::Prefix),
            r("company", format!(r"(?<![가-힣A-Za-z0-9&])([가-힣A-Za-z0-9&]{{2,20}})[ \t]+(?:㈜|\(주\)|주식회사|유한회사){NAME_END}"), false, false, false, true, Stop::None, Skip::Suffix),
            r("company", r"(?<![A-Za-z0-9_])([A-Z][A-Za-z0-9&]*(?:\s+[A-Z][A-Za-z0-9&]*){0,3})\s*,?\s*(?:Co\.,?\s*Ltd\.?|Inc\.?|Corp\.?|Ltd\.?|LLC)(?![A-Za-z])".into(), false, false, false, true, Stop::None, Skip::None),
            r("company", format!(r"(?:(?:회사명|기업명|상호명|업체명|법인명){GAP}|상호\s*[:：]\s*)((?:주식회사|㈜|\(주\))?\s*[가-힣A-Za-z0-9&]{{2,20}}?){NAME_END}"), true, false, false, false, Stop::Company, Skip::None),
            r("person", format!("(?:대표이사명|대표이사|대표자명|대표자|공동대표명|공동대표|창업자명|창업자|대표명|대표){GAP}{PERSON_VALUE}"), true, false, true, false, Stop::Person, Skip::None),
            r("name", format!("(?:성명|담당자명|담당자){GAP}{PERSON_VALUE}"), true, false, true, false, Stop::Person, Skip::None),
        ];
        Compiled {
            rules,
            name_cont: re(&format!(r"^[ \t]*(?:[,，/·・ㆍ][ \t]*|(?:및|와|과)[ \t]+){PERSON_VALUE}")),
            name_after_join: re(&format!(r"^[ \t]+{PERSON_VALUE}")),
            name_suffix: re("^(?:님|씨)?(?:은|는|이|가|의|와|과|을|를|도|에게|에서|에|께|으로|로|랑|까지|부터|만|처럼|보다|한테)?$"),
            pred_end: re("(?:이었습니다|였습니다|이십니다|입니다|이시며|이시고|이며|이고|이신|이시|께서는|께서|에서는|에서도|이라는|이라고|으로서|로서)$"),
            name_title_next: re("^(?:씨|님|대표|이사|팀장|실장|본부장|과장|부장|차장|대리|사원|주임|매니저|책임|선임|연구원|교수|박사|변호사|회계사|노무사|세무사|경영|총괄|직위|직책|소속|연락처|이메일|드림|올림|배상|작성)"),
            labelish_end: re("(?:번호|주소|일자|기간|분야|목표|금액|규모|현황|계획|정보|사항|내용|연도|일시|구분|형태|업무)$"),
            skip_prefix: re(r"^\d+(?:년|년도|월|일|분기|차|회|호|개|명|원|%)?$"),
            skip_suffix_num: re(r"^\d+(?:년|월|일|분기|차|회|호|개|명|원)?$"),
            label_next: re(r"^[ \t]*[:：]"),
            comma_join: re(r"^[ \t]*(?:[,，]|및|와|과)"),
            next_word: re(r"^[ \t]+([가-힣]+)"),
            hangul_only: re("^[가-힣]+$"),
            latin_suffix_end: re(r"(?i)(?:(?:,\s*|\s+)(?:Co\.?,?\s*Ltd\.?|Inc\.?|Corp\.?|Corporation|Ltd\.?|LLC|LLP|GmbH|PLC|Pte\.?\s*Ltd\.?))+$"),
            corp_marks: re(r"^(?:주식회사|유한회사|㈜|\(주\))\s?|\s?(?:㈜|\(주\)|주식회사|유한회사)$"),
        }
    })
}

fn is_match(r: &Regex, s: &str) -> bool {
    note(r.is_match(s)).unwrap_or(false)
}

thread_local! {
    /// 사용자 글(이름·회사명)로 만든 동적 정규식은 `detect` 한 번 동안만 쓰고 버린다(오래 사는 캐시에 남기지 않는다).
    /// 고정 규칙만 `compiled()`에 오래 둔다. `DynScope`가 끝날 때(패닉 포함) 비운다.
    static DYN: RefCell<HashMap<String, std::rc::Rc<Regex>>> = RefCell::new(HashMap::new());
}

/// `detect` 호출 범위 동안만 동적 정규식을 모아 두고, 끝나면 지운다.
struct DynScope;
impl DynScope {
    fn enter() -> Self {
        DYN.with(|m| m.borrow_mut().clear());
        DynScope
    }
}
impl Drop for DynScope {
    fn drop(&mut self) {
        DYN.with(|m| {
            let mut m = m.borrow_mut();
            m.clear();
            m.shrink_to_fit();
        });
    }
}

fn dyn_re(p: String) -> std::rc::Rc<Regex> {
    DYN.with(|m| {
        let mut m = m.borrow_mut();
        if let Some(r) = m.get(&p) {
            return r.clone();
        }
        let r = std::rc::Rc::new(re(&p));
        m.insert(p, r.clone());
        r
    })
}

/// 시험용: 지금 남아 있는 동적 정규식 수.
#[cfg(test)]
fn dyn_cached() -> usize {
    DYN.with(|m| m.borrow().len())
}

/// JS `escapeRe`: `.*+?^${}()|[]\`만 앞에 역빗금을 붙인다.
fn escape_re(s: &str) -> String {
    let mut o = String::with_capacity(s.len() + 8);
    for c in s.chars() {
        if ".*+?^${}()|[]\\".contains(c) {
            o.push('\\');
        }
        o.push(c);
    }
    o
}

fn js_trim(s: &str) -> &str {
    s.trim_matches(|c: char| c.is_whitespace() || c == '\u{FEFF}')
}

fn js_trim_start(s: &str) -> &str {
    s.trim_start_matches(|c: char| c.is_whitespace() || c == '\u{FEFF}')
}

pub(crate) fn u16len(s: &str) -> usize {
    s.chars().map(char::len_utf16).sum()
}

/// `s[from..]`에서 UTF-16 `n` 단위만큼(JS `slice(from, from + n)`).
fn slice_units(s: &str, from: usize, n: usize) -> &str {
    let rest = &s[from..];
    let mut units = 0;
    for (i, c) in rest.char_indices() {
        if units + c.len_utf16() > n {
            return &rest[..i];
        }
        units += c.len_utf16();
    }
    rest
}

fn is_js_ws(c: char) -> bool {
    c.is_whitespace() || c == '\u{FEFF}'
}

/// 반복 검색 키(JS `keyNorm`).
pub fn key_norm(s: &str) -> String {
    let t = js_trim(s);
    let chars: Vec<char> = t.chars().collect();
    let mut k = String::new();
    let mut i = 0;
    while i < chars.len() {
        if is_js_ws(chars[i]) {
            let mut j = i;
            while j < chars.len() && is_js_ws(chars[j]) {
                j += 1;
            }
            let prev = if i > 0 { Some(chars[i - 1]) } else { None };
            let next = chars.get(j).copied();
            let keep = prev.is_some_and(|p| p.is_ascii_alphanumeric() || p == '&' || p == '.')
                && next.is_some_and(|n| n.is_ascii_alphanumeric() || n == '&');
            if keep {
                k.push(' ');
            }
            i = j;
        } else {
            k.push(chars[i]);
            i += 1;
        }
    }
    let k = compiled().corp_marks.replace_all(&k, "").into_owned();
    let bare = compiled().latin_suffix_end.replace_all(&k, "").into_owned();
    let bare = js_trim(&bare).to_string();
    if bare.is_empty() {
        k
    } else {
        bare
    }
}

fn three_letter_is_name(word: &str, after: &str, all: &str, has_colon: bool) -> bool {
    let p1 = format!("(?<![가-힣A-Za-z0-9]){word}(?:(?:씨|님){NAME_PARTICLE}?|{NAME_PARTICLE})(?![가-힣])");
    if is_match(&dyn_re(p1), all) {
        return true;
    }
    let wc: Vec<char> = word.chars().collect();
    let stem2: String = wc[..2].iter().collect();
    let third = wc[2].to_string();
    let p2 = format!("(?<![가-힣A-Za-z0-9]){stem2}((?:씨|님)?{NAME_PARTICLE}?)(?![가-힣])");
    let r2 = dyn_re(p2);
    for m in caps_all(&r2, all) {
        if m.get(1).map(|g| g.as_str()).unwrap_or("") != third {
            return false;
        }
    }
    if has_colon {
        return true;
    }
    match note(compiled().next_word.captures(after)).flatten() {
        None => true,
        Some(c) => is_match(&compiled().name_title_next, c.get(1).unwrap().as_str()),
    }
}

struct Split {
    name: Option<String>,
    prefixes: Vec<String>,
}

fn split_name(word0: &str, after: &str, all: &str, has_colon: bool) -> Split {
    let c = compiled();
    let mut word: Vec<char> = word0.chars().collect();
    let pm = note(c.pred_end.find(word0)).flatten().map(|m| m.as_str().chars().count());
    if let Some(pl) = pm {
        if word.len() - pl >= 2 {
            word.truncate(word.len() - pl);
        }
    }
    let w: String = word.iter().collect();
    let mut prefixes: Vec<String> = Vec::new();
    let mut p = word.len().min(4);
    while p >= 2 {
        let tail: String = word[p..].iter().collect();
        if is_match(&c.name_suffix, &tail) {
            prefixes.push(word[..p].iter().collect());
        }
        p -= 1;
    }
    let n = word.len();
    let name = if n <= 3 {
        let last = *word.last().unwrap();
        // JS 정본의 두 갈래(호칭으로 끝나는 3자, 조사로 끝나는 2자 이름 + 조사)를 같은 차례로 합쳤다
        if ((last == '님' || last == '씨') && n == 3)
            || (pm.is_none() && n == 3 && "이가은는을를의와과도만".contains(last) && !three_letter_is_name(&w, after, all, has_colon))
        {
            Some(word[..2].iter().collect())
        } else {
            Some(w.clone())
        }
    } else {
        prefixes.iter().find(|x| x.chars().count() < n).cloned().or(if n == 4 { Some(w.clone()) } else { None })
    };
    if pm.is_some() && !prefixes.contains(&w) {
        prefixes.push(w);
    }
    Split { name, prefixes }
}

fn latin_key(s: &str) -> bool {
    s.chars().any(|c| c.is_ascii_alphabetic()) && s.chars().all(|c| c.is_ascii_alphanumeric() || "&.-' ".contains(c))
}

#[derive(Clone)]
pub struct Entity {
    pub kind: &'static str,
    pub key: Zeroizing<String>,
    pub original: Zeroizing<String>,
    pub count: usize,
}

#[derive(Debug, Clone, Copy)]
pub struct Span {
    pub start: usize,
    pub end: usize,
    pub ent: usize,
}

pub struct Detection {
    /// 정규식 엔진 오류가 있었는지(있으면 호출부가 닫힌 실패로 처리).
    pub engine_error: bool,
    /// NUL을 뺀 조각들을 SEP로 이은 글(JS 패리티 좌표).
    pub all: Zeroizing<String>,
    pub entities: Vec<Entity>,
    /// 정렬·병합을 마친 최종 가림 구간(`all` 좌표).
    pub spans: Vec<Span>,
    /// 뺀 NUL 자리(`all` 좌표, 오름차순). 원래 좌표로 되돌릴 때 쓴다.
    removed: Vec<usize>,
}

impl Detection {
    /// `all` 좌표의 구간 [s, e)를 NUL을 빼기 전(원래 조각을 SEP로 이은) 좌표로 바꾼다.
    /// 구간 안쪽의 NUL은 구간에 함께 들어간다(가림에서 새지 않게).
    pub fn to_original(&self, s: usize, e: usize) -> (usize, usize) {
        let before = |p: usize| self.removed.partition_point(|&r| r <= p);
        let os = s + before(s);
        let oe = if e > s { (e - 1) + before(e - 1) + 1 } else { os };
        (os, oe)
    }
}

struct Ctx<'a> {
    all: &'a str,
    entities: Vec<Entity>,
    index: HashMap<(&'static str, String), usize>,
    auto: Vec<Span>,
}

impl Ctx<'_> {
    fn entity(&mut self, kind: &'static str, key: String, original: String) -> usize {
        if let Some(&i) = self.index.get(&(kind, key.clone())) {
            return i;
        }
        self.entities.push(Entity { kind, key: Zeroizing::new(key.clone()), original: Zeroizing::new(original), count: 0 });
        self.index.insert((kind, key), self.entities.len() - 1);
        self.entities.len() - 1
    }
    fn overlaps(&self, s: usize, e: usize) -> bool {
        self.auto.iter().any(|x| s < x.end && e > x.start)
    }
    fn add(&mut self, start: usize, end: usize, ent: impl FnOnce(&mut Self) -> usize) -> bool {
        if end <= start || self.overlaps(start, end) {
            return false;
        }
        let e = ent(self);
        self.auto.push(Span { start, end, ent: e });
        true
    }

    /// JS `takeValue`. 값이 아니면 None, 맞으면 Some(joined).
    fn take_value(&mut self, rule: &Rule, got: &str, gs: usize, has_colon: bool) -> Option<bool> {
        let c = compiled();
        let mut value = js_trim(got).to_string();
        let lead = got.len() - js_trim_start(got).len();
        let mut joined = false;
        if rule.human && is_match(&c.hangul_only, &value) {
            let end = gs + lead + value.len();
            let after = slice_units(self.all, end, 24);
            let sp = split_name(&value, after, self.all, has_colon);
            let name = sp.name?;
            if sp.prefixes.iter().any(|x| rule.stop_has(x)) {
                return None;
            }
            joined = name.chars().count() + 1 == value.chars().count() && (value.ends_with('와') || value.ends_with('과'));
            value = name;
        }
        if value.is_empty() || rule.stop_has(&value) || rule.stop_has(&key_norm(&value)) {
            return None;
        }
        let key = if rule.digits {
            value.chars().filter(|ch| !(is_js_ws(*ch) || *ch == '.' || *ch == '-')).collect()
        } else {
            key_norm(&value)
        };
        let kind = rule.kind;
        let v2 = value.clone();
        self.add(gs + lead, gs + lead + value.len(), |me| me.entity(kind, key, v2));
        Some(joined)
    }
}

/// 세 글(본문, 제목, 질문)을 SEP로 이어 9종 가림 구간을 찾는다.
pub fn detect(parts: [&str; 3]) -> Detection {
    detect_parts(&parts)
}

/// 여러 조각을 SEP로 이어 한 번에 찾는다(앞 조각에서 잡은 이름이 뒤 조각에 다시 나와도 잡힌다).
/// JS 정본처럼 NUL은 빼고 찾되, 뺀 자리를 기억해 `Detection::to_original`로 원래 좌표를 돌려준다.
pub fn detect_parts(parts: &[&str]) -> Detection {
    ENGINE_ERROR.with(|e| e.set(false));
    let _scope = DynScope::enter();
    let c = compiled();
    let st = sets();
    let mut joined = Zeroizing::new(String::with_capacity(parts.iter().map(|p| p.len() + SEP.len()).sum()));
    let mut removed: Vec<usize> = Vec::new();
    for (i, p) in parts.iter().enumerate() {
        if i > 0 {
            joined.push_str(SEP);
        }
        for ch in p.chars() {
            if ch == '\u{0}' {
                removed.push(joined.len());
            } else {
                joined.push(ch);
            }
        }
    }
    let all: &str = &joined;
    let mut cx = Ctx { all, entities: Vec::new(), index: HashMap::new(), auto: Vec::new() };
    for rule in &c.rules {
        let caps = caps_all(&rule.re, all);
        for m in caps {
            let m0 = m.get(0).unwrap();
            if rule.group {
                let g = m.get(1).unwrap();
                let (gs, ge) = (g.start(), g.end());
                let between = &all[m0.start()..gs];
                let colon = between.contains(':') || between.contains('：');
                let delim = colon || between.contains('\t');
                let Some(first_joined) = cx.take_value(rule, g.as_str(), gs, delim) else { continue };
                if rule.human {
                    let mut at = ge;
                    let mut joined = first_joined;
                    // 이어 적은 이름 수에 고정 상한을 두지 않는다(6명 이상도 모두 가린다). `at`은 매번 앞으로만 간다.
                    loop {
                        let rest = slice_units(all, at, 40);
                        let mut cc = note(c.name_cont.captures(rest)).flatten();
                        let mut after_join = false;
                        if cc.is_none() && joined {
                            cc = note(c.name_after_join.captures(rest)).flatten();
                            after_join = cc.is_some();
                        }
                        let Some(cm) = cc else { break };
                        // 탭 칸 구분(표에서 붙여 넣은 `공동대표<탭>김민수, 박지훈`)도 `:`처럼 이름 목록의 시작으로 본다.
                        if !delim && (after_join || is_match(&c.comma_join, cm.get(0).unwrap().as_str())) {
                            break;
                        }
                        let g1 = cm.get(1).unwrap();
                        let (vs, ve) = (at + g1.start(), at + g1.end());
                        let v1 = g1.as_str();
                        if st.field_label.contains(v1) || st.name_cont.contains(v1) {
                            break;
                        }
                        let label_next = is_match(&c.label_next, &all[ve..]);
                        if label_next {
                            let stop = if is_match(&c.hangul_only, v1) {
                                v1.chars().count() > 4 || is_match(&c.labelish_end, v1) || st.person.contains(v1) || st.company.contains(v1)
                            } else {
                                true
                            };
                            if stop {
                                break;
                            }
                        }
                        let got = cx.take_value(rule, v1, vs, delim);
                        let Some(j) = got else { break };
                        if label_next {
                            break;
                        }
                        joined = j;
                        at = ve;
                    }
                }
            } else if rule.key {
                let Some(name) = m.get(1).map(|g| g.as_str()) else { continue };
                if name.is_empty() || st.company.contains(name) {
                    continue;
                }
                let skip = match rule.skip {
                    Skip::None => false,
                    Skip::Prefix => is_match(&c.skip_prefix, name),
                    Skip::Suffix => is_match(&c.skip_suffix_num, name) || name.ends_with(|ch: char| "은는을를의와과도에이가".contains(ch)),
                };
                if skip {
                    continue;
                }
                let key = key_norm(name);
                let orig = js_trim(m0.as_str()).to_string();
                let kind = rule.kind;
                cx.add(m0.start(), m0.end(), |me| me.entity(kind, key, orig));
            } else {
                let s = m0.as_str();
                let key = match rule.kind {
                    "email" => {
                        let t = js_trim(s);
                        let mut it = t.split('@');
                        let local = it.next().unwrap_or("");
                        let domain = it.next().unwrap_or("");
                        format!("{local}@{}", domain.to_lowercase())
                    }
                    "phone" => s.chars().filter(|ch| !(is_js_ws(*ch) || ".()-".contains(*ch))).collect(),
                    _ => s.chars().filter(|ch| !(is_js_ws(*ch) || ".-".contains(*ch))).collect(),
                };
                let kind = rule.kind;
                let orig = s.to_string();
                cx.add(m0.start(), m0.end(), |me| me.entity(kind, key, orig));
            }
        }
    }
    // 꾸밈말 없이 다시 나온 회사·고객사·사람 이름(긴 키부터, 같은 길이는 만든 차례).
    let mut order: Vec<usize> = (0..cx.entities.len()).collect();
    order.sort_by(|&a, &b| u16len(&cx.entities[b].key).cmp(&u16len(&cx.entities[a].key)));
    for ei in order {
        let kind = cx.entities[ei].kind;
        if !["company", "client", "person", "name"].contains(&kind) {
            continue;
        }
        let bare = Zeroizing::new(cx.entities[ei].key.to_string());
        let human = kind == "person" || kind == "name";
        if u16len(&bare) < 2 {
            continue;
        }
        let pat = if latin_key(&bare) {
            format!("(?i)(?<![A-Za-z0-9]){}(?![A-Za-z0-9])", escape_re(&bare).replace(' ', r"\s+"))
        } else if human && u16len(&bare) == 2 {
            format!("(?<![가-힣A-Za-z0-9]){}{SHORT_NAME_END}", escape_re(&bare))
        } else {
            escape_re(&bare)
        };
        let r = dyn_re(pat);
        let firm = kind == "company" || kind == "client";
        let found = finds_all(&r, all);
        for (s, e) in found {
            if cx.add(s, e, |_| ei) || !firm {
                continue;
            }
            let ekey_len = u16len(&cx.entities[ei].key);
            let hit: Vec<usize> = (0..cx.auto.len()).filter(|&i| s < cx.auto[i].end && e > cx.auto[i].start).collect();
            if !hit.iter().all(|&i| {
                let x = &cx.entities[cx.auto[i].ent];
                (x.kind == "company" || x.kind == "client") && ekey_len > u16len(&x.key)
            }) {
                continue;
            }
            let ns = hit.iter().map(|&i| cx.auto[i].start).chain(std::iter::once(s)).min().unwrap();
            let ne = hit.iter().map(|&i| cx.auto[i].end).chain(std::iter::once(e)).max().unwrap();
            if (0..cx.auto.len()).any(|i| !hit.contains(&i) && ns < cx.auto[i].end && ne > cx.auto[i].start) {
                continue;
            }
            let mut k = 0;
            cx.auto.retain(|_| {
                let keep = !hit.contains(&k);
                k += 1;
                keep
            });
            cx.auto.push(Span { start: ns, end: ne, ent: ei });
        }
    }
    // 겹친 덩어리 합치기(추가 가림이 없으므로 자동 구간끼리만).
    let mut pool = cx.auto.clone();
    pool.sort_by(|a, b| a.start.cmp(&b.start).then(b.end.cmp(&a.end)));
    let mut spans: Vec<Span> = Vec::new();
    let mut i = 0;
    while i < pool.len() {
        let head = pool[i];
        let mut end = head.end;
        let mut group = vec![head];
        i += 1;
        while i < pool.len() && pool[i].start < end {
            group.push(pool[i]);
            end = end.max(pool[i].end);
            i += 1;
        }
        let start = group[0].start;
        let pick = group.iter().find(|s| s.start == start && s.end == end).copied().unwrap_or(group[0]);
        spans.push(Span { start, end, ent: pick.ent });
    }
    let mut entities = cx.entities;
    for s in &spans {
        entities[s.ent].count += 1;
    }
    let engine_error = ENGINE_ERROR.with(|e| e.get());
    drop(_scope);
    Detection { engine_error, all: joined, entities, spans, removed }
}

pub fn label_of(kind: &str) -> &'static str {
    match kind {
        "email" => "이메일",
        "rrn" => "주민번호",
        "bizno" => "사업자번호",
        "account" => "계좌",
        "phone" => "연락처",
        "address" => "주소",
        "company" => "회사",
        "client" => "고객사",
        "person" => "대표",
        "name" => "사람",
        _ => "가림",
    }
}

fn letter_of(n: usize) -> String {
    let mut s = String::new();
    let mut k = n;
    while k > 0 {
        s.insert(0, (b'A' + ((k - 1) % 26) as u8) as char);
        k = (k - 1) / 26;
    }
    s
}

/// JS `anonymize({ text, title, question })`의 결과 중 packet·title·question·detections(id, kind, label, original, token, count).
/// 정규식 엔진 오류(역추적 한도 등)가 나면 가림 결과를 믿지 않고 `EGRESS_GUARD_DOWN`(닫힌 실패).
pub fn anonymize(text: &str, title: &str, question: &str) -> Result<serde_json::Value, &'static str> {
    let d = detect([text, title, question]);
    if d.engine_error {
        return Err("EGRESS_GUARD_DOWN");
    }
    let mut counters: HashMap<&'static str, usize> = HashMap::new();
    let mut tokens: Vec<Option<(String, String, String)>> = vec![None; d.entities.len()];
    for (i, e) in d.entities.iter().enumerate() {
        if e.count == 0 {
            continue;
        }
        let label = label_of(e.kind);
        let n = counters.entry(label).or_insert(0);
        *n += 1;
        let mark = if e.kind == "client" { letter_of(*n) } else { n.to_string() };
        let id = format!("{}:{}", e.kind, &shield_sha256_hex(&format!("{}\u{1}{}", e.kind, e.key.as_str()))[..16]);
        tokens[i] = Some((id, format!("{label} {mark}"), format!("[{label} {mark}]")));
    }
    let mut out = Zeroizing::new(String::new());
    let mut at = 0;
    for s in &d.spans {
        out.push_str(&d.all[at..s.start]);
        out.push_str(&tokens[s.ent].as_ref().unwrap().2);
        at = s.end;
    }
    out.push_str(&d.all[at..]);
    let parts: Vec<&str> = out.split(SEP).collect();
    let detections: Vec<serde_json::Value> = d
        .entities
        .iter()
        .enumerate()
        .filter(|(_, e)| e.count > 0)
        .map(|(i, e)| {
            let (id, label, token) = tokens[i].clone().unwrap();
            serde_json::json!({ "id": id, "kind": e.kind, "label": label, "original": e.original.as_str(), "token": token, "count": e.count })
        })
        .collect();
    Ok(serde_json::json!({
        "packet": parts.first().copied().unwrap_or(""),
        "title": parts.get(1).copied().unwrap_or(""),
        "question": parts.get(2).copied().unwrap_or(""),
        "detections": detections,
    }))
}

fn shield_sha256_hex(s: &str) -> String {
    use sha2::{Digest, Sha256};
    let d: [u8; 32] = Sha256::digest(s.as_bytes()).into();
    d.iter().map(|b| format!("{b:02x}")).collect()
}

#[cfg(test)]
mod tests {
    #[test]
    fn parity_dump() {
        let Ok(out) = std::env::var("SHIELD_PARITY_OUT") else { return };
        let corpus: Vec<serde_json::Value> = serde_json::from_str(
            &std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/fixtures/pii-parity-corpus.json")).unwrap(),
        )
        .unwrap();
        let res: Vec<serde_json::Value> = corpus
            .iter()
            .enumerate().map(|(i, c)| { let t = std::time::Instant::now(); let r = super::anonymize(c["text"].as_str().unwrap_or(""), c["title"].as_str().unwrap_or(""), c["question"].as_str().unwrap_or("")).unwrap(); eprintln!("item {i} {:?}", t.elapsed()); r })
            .collect();
        std::fs::write(out, serde_json::to_string(&res).unwrap()).unwrap();
    }
}

#[cfg(test)]
mod regress {
    use super::*;

    fn masked_names(text: &str) -> Vec<String> {
        let d = detect([text, "", ""]);
        assert!(!d.engine_error);
        d.spans.iter().filter(|s| d.entities[s.ent].kind == "person").map(|s| d.all[s.start..s.end].to_string()).collect()
    }

    #[test]
    fn six_or_more_joined_names_all_masked() {
        let t = "공동대표: 김민수, 박지훈, 이서연, 최지우, 정하늘, 한예린, 오세훈 입니다";
        let got = masked_names(t);
        for n in ["김민수", "박지훈", "이서연", "최지우", "정하늘", "한예린", "오세훈"] {
            assert!(got.iter().any(|g| g == n), "{n} not masked: {got:?}");
        }
        let v = anonymize(t, "", "").unwrap();
        let packet = v["packet"].as_str().unwrap();
        for n in ["한예린", "오세훈"] {
            assert!(!packet.contains(n), "{packet}");
        }
    }

    #[test]
    fn tab_separated_name_list_is_fully_masked() {
        for t in ["공동대표\t김민수, 박지훈", "공동대표 \t 김민수, 박지훈, 이서연", "담당자\t김민수 및 박지훈"] {
            let d = detect([t, "", ""]);
            let left: String = {
                let mut s = d.all.to_string();
                for x in d.spans.iter().rev() {
                    s.replace_range(x.start..x.end, "#");
                }
                s
            };
            assert!(["김민수", "박지훈", "이서연"].iter().all(|n| !left.contains(n)), "{t:?} → {left:?}");
        }
        // 구분자 없이 빈칸으로만 이은 문장은 예전처럼 쉼표 뒤를 이름으로 넓히지 않는다(정본과 같다).
        assert_eq!(masked_names("대표 김민수, 매출은 늘었다"), vec!["김민수"]);
    }

    #[test]
    fn nul_is_removed_for_detection_but_offsets_map_back() {
        let t = "가\u{0}나 연락처 010-1234-5678 끝";
        let d = detect([t, "", ""]);
        assert_eq!(d.spans.len(), 1);
        let (s, e) = d.to_original(d.spans[0].start, d.spans[0].end);
        assert_eq!(&t[s..e], "010-1234-5678");
        // 구간 안쪽 NUL은 구간에 포함된다
        let t2 = "연락처 010-1234\u{0}-5678 끝";
        let d2 = detect([t2, "", ""]);
        assert_eq!(d2.spans.len(), 1);
        let (s, e) = d2.to_original(d2.spans[0].start, d2.spans[0].end);
        assert_eq!(&t2[s..e], "010-1234\u{0}-5678");
        assert!(t2.is_char_boundary(s) && t2.is_char_boundary(e));
        // JS 패리티: anonymize 결과는 NUL 없이
        let v = anonymize("홍\u{0}길동 메일 a@b.example.com", "", "").unwrap();
        assert!(!v["packet"].as_str().unwrap().contains('\u{0}'));
        assert!(!v["packet"].as_str().unwrap().contains("a@b.example.com"));
    }

    #[test]
    fn dynamic_regexes_not_kept_after_detect() {
        let _ = detect(["대표자: 홍길동, 연락처 010-1111-2222. 홍길동은 회사명: 한빛솔루션 대표", "", ""]);
        assert_eq!(dyn_cached(), 0);
    }

    #[test]
    fn detect_parts_finds_repeated_name_in_later_part() {
        let d = detect_parts(&["대표자: 홍길동", "어제 홍길동 님이 전화했어요"]);
        let second_start = "대표자: 홍길동".len() + SEP.len();
        assert!(d.spans.iter().any(|s| s.start >= second_start && &d.all[s.start..s.end] == "홍길동"));
    }
}

#[cfg(test)]
mod timing {
    #[test]
    fn rule_timing() {
        if std::env::var("SHIELD_TIMING").is_err() { return; }
        let corpus: Vec<serde_json::Value> = serde_json::from_str(
            &std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/fixtures/pii-parity-corpus.json")).unwrap()).unwrap();
        let text: String = corpus[23]["text"].as_str().unwrap().chars().take(8000).collect();
        for (i, r) in super::compiled().rules.iter().enumerate() {
            let t = std::time::Instant::now();
            let n = super::caps_all(&r.re, &text).len();
            eprintln!("rule {i} {} n={n} {:?}", r.kind, t.elapsed());
        }
    }
}
