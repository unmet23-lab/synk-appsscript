//! tools/현장주입.js `문맥규칙`의 1:1 이식과 `문맥추론`.
//!
//! 식은 JS 원문(`/…/i`의 몸통)을 그대로 두고, 실행할 때 JS 의미(대소문자 무시는 ASCII 글자만,
//! `\b`는 ASCII 낱말 경계, `\s`는 JS 공백, `.`은 JS 줄끝 제외)로 옮겨 컴파일한다.
//! parity.cjs가 이 원문을 JS 원본의 `식.source`와 글자 단위로 대조한다.

use regex::Regex;

pub struct Rule {
    pub source: &'static str,
    pub file_only: bool,
    pub stages: &'static [&'static str],
    pub tools: &'static [&'static str],
}

macro_rules! rule {
    ($src:expr, [$($s:expr),*], [$($t:expr),*]) => {
        Rule { source: $src, file_only: false, stages: &[$($s),*], tools: &[$($t),*] }
    };
    (file $src:expr, [$($s:expr),*], [$($t:expr),*]) => {
        Rule { source: $src, file_only: true, stages: &[$($s),*], tools: &[$($t),*] }
    };
}

pub static RULES: &[Rule] = &[
    // 영상 제작·편집·검수 (영상.json)
    rule!(r#"시드림그림|seedream|이미지지시문|영역합성"#, ["시드림", "그림지시문"], ["시드림그림.py", "seedream", "이미지지시문"]),
    rule!(r#"꾸러미만들기|드리미나내기|크레딧내기|seedance|영상지시문"#, ["시댄스", "영상지시문"], ["꾸러미만들기.py", "드리미나내기.py", "영상지시문"]),
    rule!(r#"플로우영상|영상칸[\\/]|omni[_\s-]?1\.2"#, ["플로우"], ["플로우영상.js", "omni", "영상칸"]),
    rule!(r#"\bffmpeg\b|\bffprobe\b|음량마감|나레이션굽기|대본정렬"#, ["편집", "소리"], ["ffmpeg", "음량마감.mjs", "나레이션굽기.mjs"]),
    rule!(r#"remotion|Film\.tsx|Song\.tsx|화면글검사"#, ["편집", "자막"], ["remotion", "Film.tsx", "Song.tsx"]),
    rule!(r#"영상관문판.*굽기전|굽기전검수"#, ["굽기전검수"], ["영상관문판.py"]),
    rule!(r#"에펙_조립|마감레일|어도비점검|비트그리드|AfterFX|aerender"#, ["AE마감", "편집"], ["에펙_조립.mjs", "마감레일.mjs", "어도비점검.mjs", "비트그리드.mjs"]),
    rule!(r#"영상관문판.*마감|마감작업|최종본검사|모션색연속성|영상직시청관문|영상관문대조|맞대결심사"#, ["마감검수"], ["최종본검사.py", "영상관문판.py", "모션색연속성.js", "영상직시청관문.mjs", "영상관문대조.js"]),
    rule!(r#"영상관문판"#, ["굽기전검수", "마감검수"], ["영상관문판.py"]),
    rule!(r#"받은뒤검사|첫컷검사"#, ["받은뒤검수"], ["받은뒤검사.py", "첫컷검사.py"]),
    rule!(r#"낯선이시험"#, ["마감검수", "받은뒤검수"], ["낯선이시험.js"]),
    rule!(r#"아르곤웹|미학맹검|카본판심사"#, ["카본검수"], ["아르곤웹.js", "미학맹검.js", "카본판심사.js"]),
    rule!(r#"영상묻기"#, ["마감검수", "카본검수"], ["영상묻기.py"]),
    // 브라우저·SNS 게시·메일·웹 AI (브라우저.json)
    rule!(r#"ego-browser|\bego\s+(?:nodejs|run|open|tabs|eval)\b|taskSpace\s*\("#, ["브라우저", "ego"], ["ego-browser", "ego", "taskSpace"]),
    rule!(r#"aside-chain|aside-steps|블로그붙여넣기|\baside\b"#, ["브라우저", "SNS게시"], ["aside", "aside-chain.cjs", "블로그붙여넣기.js"]),
    rule!(r#"돌림표|게시장부"#, ["SNS게시"], ["돌림표.js", "게시장부.js"]),
    rule!(r#"작업실예약|예약큐|th-post|준비\.json"#, ["SNS게시"], ["작업실예약.js", "예약큐.js", "th-post.mjs"]),
    rule!(r#"sns-발행|유튜브이어올리기"#, ["SNS게시"], ["sns-발행.js", "유튜브이어올리기.cjs"]),
    rule!(r#"게시성과|채널성과"#, ["SNS게시", "성과판정"], ["게시성과.js", "채널성과.js"]),
    rule!(r#"mail\.google\.com|\bgmail\b|창고\.py"#, ["브라우저", "메일"], ["gmail", "창고.py"]),
    rule!(r#"카본조사|딥리서치|deep[\s_-]?research"#, ["브라우저", "딥리서치"], ["카본조사.js"]),
    rule!(r#"claude\.ai|gemini\.google\.com"#, ["브라우저", "카본검수"], ["아르곤웹.js", "ego-browser"]),
    rule!(r#"dreamina-canvas|dreamina\.capcut"#, ["브라우저", "시댄스"], ["dreamina-canvas", "드리미나내기.py"]),
    // 배포·공개·Apps Script·회사 서버·PC 앱 (배포.json)
    rule!(file r#"tools[\\/](?:검수묶음\.mjs|lib[\\/]검수증명\.mjs|공개\.js)"#, ["검수", "AI_CLI", "공개"], ["검수묶음.mjs", "검수증명.mjs", "공개.js"]),
    rule!(r#"공개\.js|synk-policy|SYNK-website|site-visit-scope|account[\\/]dist[\\/]platform\.js"#, ["공개", "배포"], ["공개.js", "synk-policy", "SYNK-website", "platform.js"]),
    rule!(r#"deploy-security-check|\bclasp\b|(?:^|[\\/])(?:Code|엔진_synkbrief)\.js\b"#, ["배포", "앱스스크립트"], ["deploy-security-check.js", "clasp", "Code.js"]),
    rule!(r#"company-release|(?:\b|[\\/])(?:train|operator|local-qa)\.cjs\b|workspace[\\/]server\.mjs|rearm-ops"#, ["배포", "회사서버"], ["company-release", "train.cjs", "operator.cjs", "local-qa.cjs", "server.mjs"]),
    rule!(r#"publish-platform-release|watch-auto-update|native-smoke|native-verifier|desktop[\\/](?:src|installer|tools)|\belectron\b"#, ["배포", "PC앱"], ["publish-platform-release.cjs", "desktop/installer", "desktop/src", "desktop/tools", "watch-auto-update.cjs", "electron", "native-smoke"]),
    // Git·AI CLI·셸·자동 시험·화면 QA (운영_도구.json)
    rule!(r#"바로올리기|내커밋"#, ["git", "올리기"], ["바로올리기.js"]),
    rule!(r#"\bgit\s+(?:add|commit|push|checkout|merge|rebase|reset|branch|stash|pull)\b"#, ["git", "올리기"], ["git", "바로올리기.js"]),
    rule!(r#"\bworktree\b|워크트리"#, ["git", "워크트리"], ["worktree", "바로올리기.js"]),
    rule!(r#"검수묶음|검수증명"#, ["검수", "AI_CLI"], ["검수묶음.mjs"]),
    rule!(r#"codex계정|그림굽기|\bcodex(?:\.exe)?\b|CODEX_HOME"#, ["AI_CLI", "검수"], ["codex", "codex계정.js", "그림굽기.js"]),
    rule!(r#"\bagy(?:\.exe)?\b|제미나이구독호출"#, ["AI_CLI", "검수"], ["agy", "제미나이구독호출.js"]),
    rule!(r#"그록호출|\bgrok(?:\.exe)?\b|크레딧실행|클로드키\.js"#, ["AI_CLI"], ["그록호출.js", "grok", "크레딧실행.js"]),
    rule!(r#"\bpwsh(?:\.exe)?\b|\bpowershell(?:\.exe)?\b|\btaskkill\b|\bnpx\b|MSYS_NO_PATHCONV"#, ["셸"], ["powershell", "pwsh", "taskkill", "npx"]),
    rule!(r#"\bnode\s+--test\b|관련시험|ci읽기대조|conditional-qa"#, ["시험"], ["node --test", "관련시험.js", "ci읽기대조.cjs", "conditional-qa"]),
    rule!(r#"playwright|화면시험|화면배율"#, ["시험", "화면확인"], ["playwright", "화면시험.cjs", "화면배율.mjs"]),
    // 수집·리서치·리뷰 크롤링 (수집.json)
    rule!(r#"yt-dlp|수요수집|수요스캔[\\/]스캔|뜨는원본"#, ["수집", "유튜브"], ["yt-dlp", "수요수집.js", "스캔.js", "뜨는원본.js"]),
    rule!(r#"수요스캔[\\/]릴스|릴스읽기"#, ["수집", "인스타"], ["릴스.js", "릴스읽기.mjs"]),
    rule!(r#"수집[\\/](?:디자인참고|돌리기)|awwwards|recent\.design|cosmos\.so"#, ["수집", "디자인참고"], ["디자인참고.js", "돌리기.js"]),
    rule!(r#"공모찾기|공개쪽읽기|공고첨부|datalab\.naver|sec\.gov"#, ["수집", "웹수집"], ["공모찾기.js", "공개쪽읽기.js", "공고첨부.cjs", "sec-edgar"]),
    rule!(r#"ajaxappreviews|itunes\.apple\.com|customerreviews"#, ["수집", "리뷰수집"], ["ajaxappreviews", "itunes-rss"]),
];

/// JS `\s`(유니코드 공백 + 줄끝 + U+FEFF)를 문자 집합 안쪽 글로.
const JS_WS: &str = r"\t\n\x0B\x0C\r \xA0\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}";

/// JS 정규식(`/…/i`, u 깃발 없음) 몸통을 같은 뜻의 Rust regex로 옮긴다.
/// - `lower_literals`면 식의 ASCII 대문자를 소문자로 둔다. 대상 글도 ASCII만 소문자로 바꿔 맞추면 JS 비유니코드 /i와
///   뜻이 같다(JS는 ſ·K(켈빈)처럼 ASCII로 접히는 유니코드 글자를 접지 않고, 한글에는 대소문자가 없다).
/// - `\b`는 `(?-u:\b)`(ASCII 낱말 글자 기준), `\s`는 JS 공백, `.`은 JS 줄끝 제외.
pub fn translate(js: &str, lower_literals: bool) -> String {
    let mut out = String::with_capacity(js.len() * 3);
    let mut in_class = false;
    let mut chars = js.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '\\' => {
                let n = match chars.next() {
                    Some(n) => n,
                    None => {
                        out.push_str(r"\\");
                        break;
                    }
                };
                match n {
                    'b' if !in_class => out.push_str(r"(?-u:\b)"),
                    'B' if !in_class => out.push_str(r"(?-u:\B)"),
                    's' => {
                        if in_class {
                            out.push_str(JS_WS);
                        } else {
                            out.push('[');
                            out.push_str(JS_WS);
                            out.push(']');
                        }
                    }
                    'd' => out.push_str(if in_class { "0-9" } else { "[0-9]" }),
                    'w' => out.push_str(if in_class { "A-Za-z0-9_" } else { "[A-Za-z0-9_]" }),
                    '/' => out.push('/'),
                    n if n.is_ascii_alphanumeric() => {
                        out.push('\\');
                        out.push(n);
                    }
                    n => {
                        // 기호 이스케이프는 문자 그대로
                        out.push_str(&regex::escape(&n.to_string()));
                    }
                }
            }
            '[' if !in_class => {
                in_class = true;
                out.push('[');
                if chars.peek() == Some(&'^') {
                    chars.next();
                    out.push('^');
                }
            }
            ']' if in_class => {
                in_class = false;
                out.push(']');
            }
            '.' if !in_class => out.push_str(r"[^\n\r\x{2028}\x{2029}]"),
            c if lower_literals && c.is_ascii_uppercase() => out.push(c.to_ascii_lowercase()),
            c if in_class && matches!(c, '[' | '&' | '~') => {
                out.push('\\');
                out.push(c);
            }
            c => out.push(c),
        }
    }
    out
}

/// 규칙 하나(ASCII 소문자로 바꾼 대상 글에 쓴다).
pub fn compile(rule: &Rule) -> Regex {
    Regex::new(&translate(rule.source, true)).expect("문맥규칙 컴파일")
}

/// 식의 맨 위 갈래(`|`)마다 반드시 연달아 나와야 하는 글자 조각 중 가장 긴 것을 ASCII 소문자로 뽑는다.
/// 대상 글에 어느 갈래의 조각도 없으면 그 규칙은 맞을 수 없으므로 컴파일하지 않는다(대부분의 명령은 컴파일 0회).
/// 조각을 못 뽑는 갈래가 하나라도 있으면 None(늘 컴파일해 본다).
pub fn anchors(js: &str) -> Option<Vec<String>> {
    let chars: Vec<char> = js.chars().collect();
    let mut alts: Vec<Vec<char>> = vec![Vec::new()];
    let (mut depth, mut in_class, mut i) = (0usize, false, 0usize);
    while i < chars.len() {
        let c = chars[i];
        if c == '\\' && i + 1 < chars.len() {
            alts.last_mut().unwrap().extend([c, chars[i + 1]]);
            i += 2;
            continue;
        }
        match c {
            '[' if !in_class => in_class = true,
            ']' if in_class => in_class = false,
            '(' if !in_class => depth += 1,
            ')' if !in_class => depth = depth.saturating_sub(1),
            '|' if !in_class && depth == 0 => {
                alts.push(Vec::new());
                i += 1;
                continue;
            }
            _ => {}
        }
        alts.last_mut().unwrap().push(c);
        i += 1;
    }
    alts.iter().map(|a| longest_literal(a)).collect()
}

/// 갈래 하나(맨 위 이어붙이기)에서 반드시 연달아 나오는 글자 조각 중 가장 긴 것.
/// 무리(`(…)`)와 문자 집합(`[…]`), `\b`·`\s` 같은 이스케이프, `.`·`^`·`$`는 조각을 끊고,
/// 바로 뒤에 `?`·`*`·`{`가 붙은 글자는 없어도 되므로 조각에서 뺀다.
fn longest_literal(a: &[char]) -> Option<String> {
    let optional = |k: usize| matches!(a.get(k), Some('?' | '*' | '{'));
    let mut best = String::new();
    let mut run = String::new();
    fn flush(run: &mut String, best: &mut String) {
        if run.chars().count() > best.chars().count() {
            *best = run.clone();
        }
        run.clear();
    }
    let mut i = 0usize;
    while i < a.len() {
        let c = a[i];
        match c {
            '\\' => {
                let n = a.get(i + 1).copied().unwrap_or('\\');
                if n.is_ascii_alphanumeric() || optional(i + 2) {
                    flush(&mut run, &mut best);
                } else {
                    run.push(n);
                }
                i += 2;
            }
            '[' => {
                flush(&mut run, &mut best);
                i += 1;
                while i < a.len() && a[i] != ']' {
                    i += if a[i] == '\\' { 2 } else { 1 };
                }
                i += 1;
            }
            '(' => {
                flush(&mut run, &mut best);
                let (mut d, mut in_class) = (0i32, false);
                while i < a.len() {
                    match a[i] {
                        '\\' => i += 1,
                        '[' if !in_class => in_class = true,
                        ']' if in_class => in_class = false,
                        '(' if !in_class => d += 1,
                        ')' if !in_class => d -= 1,
                        _ => {}
                    }
                    i += 1;
                    if d == 0 {
                        break;
                    }
                }
            }
            '.' | '^' | '$' | '?' | '*' | '+' | '{' | '}' | ')' | ']' | '|' => {
                flush(&mut run, &mut best);
                i += 1;
            }
            _ if optional(i + 1) => {
                flush(&mut run, &mut best);
                i += 1;
            }
            _ => {
                run.push(c.to_ascii_lowercase());
                i += 1;
            }
        }
    }
    flush(&mut run, &mut best);
    (!best.is_empty()).then_some(best)
}

#[derive(Debug, Default, PartialEq)]
pub struct Inferred {
    pub stages: Vec<&'static str>,
    pub tools: Vec<&'static str>,
}

impl Inferred {
    pub fn is_empty(&self) -> bool {
        self.stages.is_empty() && self.tools.is_empty()
    }
}

/// `문맥추론(명령, 파일)`: Set 삽입 순서를 지키며 단계·도구를 모은다.
pub fn infer(command: &str, file: &str) -> Inferred {
    infer_from(command, file, RULES)
}

pub fn infer_from<'a>(command: &str, file: &str, rules: impl IntoIterator<Item = &'a Rule>) -> Inferred {
    let whole = match (command.is_empty(), file.is_empty()) {
        (true, true) => return Inferred::default(),
        (false, true) => command.to_string(),
        (true, false) => file.to_string(),
        (false, false) => format!("{}\n{}", command, file),
    };
    // 비유니코드 /i: ASCII 글자만 접는다(식 쪽은 translate가 소문자로 둔다).
    let whole = whole.to_ascii_lowercase();
    let file = file.to_ascii_lowercase();
    let mut out = Inferred::default();
    for rule in rules {
        let target = if rule.file_only { file.as_str() } else { whole.as_str() };
        if target.is_empty() {
            continue;
        }
        if let Some(lits) = anchors(rule.source) {
            if !lits.iter().any(|l| target.contains(l.as_str())) {
                continue;
            }
        }
        if !compile(rule).is_match(target) {
            continue;
        }
        for s in rule.stages {
            if !out.stages.contains(s) {
                out.stages.push(s);
            }
        }
        for t in rule.tools {
            if !out.tools.contains(t) {
                out.tools.push(t);
            }
        }
    }
    out
}
