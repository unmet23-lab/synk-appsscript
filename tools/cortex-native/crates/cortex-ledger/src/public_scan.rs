//! 공개검사.js의 줄 규칙. 경로 정책, 이미 공개된 값 대조와 최종 가림은 호출자가 맡는다.
//! 바이트 인덱스는 ASCII에서만 자르고 JS 문자열 길이는 UTF-16 단위로 센다.

#[derive(Debug)]
struct Hit {
    rule: &'static str,
    masked: String,
    normalized: Option<String>,
    contest: Option<usize>,
    marked: bool,
}

#[derive(Default)]
struct Scan {
    examples: usize,
    hits: Vec<Hit>,
}

impl Scan {
    fn hit(&mut self, rule: &'static str, masked: String, normalized: Option<String>) {
        self.hits.push(Hit { rule, masked, normalized, contest: None, marked: false });
    }
}

// ECMAScript \s에는 BOM이 들어가고 NEXT LINE은 들어가지 않는다.
fn space(c: char) -> bool {
    c == '\u{feff}' || (c != '\u{85}' && c.is_whitespace())
}

fn word(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

fn digits(s: &str, n: usize) -> Option<&str> {
    let head = s.get(..n)?;
    head.bytes().all(|b| b.is_ascii_digit()).then_some(&s[n..])
}

fn rrn(s: &str) -> Option<&str> {
    let rest = digits(s, 6)?;
    let b = s.as_bytes();
    let month = (b[2] - b'0') * 10 + b[3] - b'0';
    let day = (b[4] - b'0') * 10 + b[5] - b'0';
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    let rest = rest.strip_prefix(space).unwrap_or(rest).strip_prefix(['-', '–'])?;
    let rest = rest.strip_prefix(space).unwrap_or(rest);
    if !matches!(rest.as_bytes().first(), Some(b'1'..=b'8')) {
        return None;
    }
    let tail = digits(rest, 7)?;
    (!tail.as_bytes().first().is_some_and(|&c| word(c))).then_some(tail)
}

fn separator(s: &str) -> &str {
    s.strip_prefix(|c| matches!(c, '.' | '-') || space(c)).unwrap_or(s)
}

fn phone_end(tail: &str) -> bool {
    !matches!(tail.as_bytes(), [b'=' | b'/', ..])
        && !tail.as_bytes().first().is_some_and(|&c| word(c))
        && !matches!(tail.as_bytes(), [b'-', c, ..] if c.is_ascii_alphanumeric())
}

fn korean(s: &str) -> Option<&str> {
    let rest = if let Some(tail) = s.strip_prefix("+82") {
        let tail = separator(tail);
        tail.strip_prefix("(0)").map(separator).unwrap_or(tail)
    } else {
        s.strip_prefix('0')?
    };
    if !matches!(rest.as_bytes(), [b'1', b'0' | b'1' | b'6'..=b'9', ..]) {
        return None;
    }
    let mid = separator(&rest[2..]);
    // {3,4}는 네 자리 뒤 경계가 맞지 않으면 세 자리로 한 번 더 본다.
    [4, 3].into_iter().find_map(|n| {
        let tail = digits(separator(digits(mid, n)?), 4)?;
        phone_end(tail).then_some(tail)
    })
}

fn mongolian(s: &str) -> Option<&str> {
    let rest = s.strip_prefix('(').unwrap_or(s).strip_prefix("+976")?;
    let mid = separator(rest.strip_prefix(')').unwrap_or(rest));
    if !mid.starts_with(['6', '8', '9']) {
        return None;
    }
    let tail = digits(separator(digits(mid, 4)?), 4)?;
    phone_end(tail).then_some(tail)
}

fn repeated(s: &str) -> bool {
    s.bytes().all(|c| c == s.as_bytes()[0])
}

fn example(rule: &str, d: &str) -> bool {
    if rule == "주민번호" {
        return matches!(&d[7..], "234567" | "000000" | "111111") || repeated(&d[6..]);
    }
    let body = &d[3..];
    let (mid, end) = body.split_at(body.len() - 4);
    mid.bytes().all(|c| c == b'0') || end == "0000"
        || matches!(body, "12345678" | "1234567" | "23456789" | "87654321"
            | "98765432" | "56781234" | "12341234" | "56785678")
        || (repeated(mid) && repeated(end))
        || (body.len() == 8 && body.as_bytes().as_chunks::<2>().0.iter().all(|p| p[0] == p[1]))
}

#[derive(Clone, Copy, PartialEq)]
enum Number {
    Rrn,
    Korean,
    Mongolian,
}

fn numbers(line: &str, kind: Number, scan: &mut Scan) {
    let rule = if kind == Number::Rrn { "주민번호" } else { "휴대폰" };
    let mut next = 0;
    for (i, b) in line.bytes().enumerate() {
        let candidate = match kind {
            Number::Rrn => b.is_ascii_digit(),
            Number::Korean => matches!(b, b'0' | b'+'),
            Number::Mongolian => matches!(b, b'(' | b'+'),
        };
        if i < next || !candidate {
            continue;
        }
        let left = &line.as_bytes()[..i];
        if left.last().is_some_and(|&c| word(c) || (kind != Number::Rrn && b"=/#?&-".contains(&c)))
            || (kind == Number::Korean && matches!(left, [.., n, b'.'] if n.is_ascii_digit()))
        {
            continue;
        }
        let rest = &line[i..];
        let Some(tail) = (match kind {
            Number::Rrn => rrn(rest),
            Number::Korean => korean(rest),
            Number::Mongolian => mongolian(rest),
        }) else { continue };
        next = line.len() - tail.len();
        let raw = &line[i..next];
        let mut d: String = raw.chars().filter(char::is_ascii_digit).collect();
        if raw.starts_with("+82") {
            let prefix = if d.starts_with("820") { 3 } else { 2 };
            d.replace_range(..prefix, "0");
        }
        if example(rule, &d) {
            scan.examples += 1;
            continue;
        }
        let mask = format!("{}…({}자, 끝 {})", &raw[..3], raw.encode_utf16().count(), &d[d.len() - 2..]);
        scan.hit(rule, mask, Some(d));
    }
}

fn corporate(line: &str) -> bool {
    line.match_indices("법인").any(|(i, _)| {
        let rest = line[i + "법인".len()..].trim_start_matches(space);
        rest.strip_prefix("등록").unwrap_or(rest).trim_start_matches(space).starts_with("번호")
    }) && !line.contains("주민")
}

fn author(line: &str) -> bool {
    let lower = line.to_ascii_lowercase();
    if lower.contains("copyright") || lower.contains('©')
        || lower.split("(c)").skip(1).any(|s| digits(s.trim_start_matches(space), 4).is_some())
        || lower.split("\"author\"").skip(1).any(|s| s.trim_start_matches(space).starts_with(':'))
    {
        return true;
    }
    if lower.match_indices("@author").any(|(i, _)| {
        !lower.as_bytes().get(i + 7).is_some_and(|&b| word(b))
    }) {
        return true;
    }
    lower.match_indices(['a', 'm', 'c']).any(|(i, _)| {
        if i > 0 && word(lower.as_bytes()[i - 1]) {
            return false;
        }
        let s = &lower[i..];
        if let Some(rest) = s.strip_prefix("author") {
            return rest.strip_prefix('s').unwrap_or(rest).trim_start_matches(space).starts_with([':', '=']);
        }
        ["maintainer", "contributor"].iter().any(|p| {
            s.strip_prefix(p).is_some_and(|rest| {
                !rest.strip_prefix('s').unwrap_or(rest).as_bytes().first().is_some_and(|&c| word(c))
            })
        })
    })
}

fn role(local: &str) -> bool {
    matches!(local,
        "info" | "contact" | "support" | "help" | "helpdesk" | "hello" | "admin" | "administrator"
        | "office" | "service" | "services" | "sales" | "team" | "press" | "media" | "pr"
        | "marketing" | "privacy" | "security" | "abuse" | "postmaster" | "webmaster" | "hostmaster"
        | "noreply" | "no-reply" | "donotreply" | "do-notreply" | "donot-reply" | "do-not-reply"
        | "notification" | "notifications" | "newsletter" | "news" | "billing" | "account" | "accounts"
        | "careers" | "jobs" | "recruit" | "recruiting" | "recruitment" | "hr" | "legal" | "partner"
        | "partners" | "partnership" | "feedback" | "admission" | "admissions" | "registrar"
        | "international" | "cs" | "customer" | "customerservice" | "customercare" | "enquiry"
        | "enquiries" | "inquiry" | "inquiries" | "ask" | "ops")
}

fn personal(domain: &str) -> bool {
    if matches!(domain,
        "gmail.com" | "googlemail.com" | "naver.com" | "daum.net" | "hanmail.net" | "kakao.com"
        | "nate.com" | "empas.com" | "paran.com" | "dreamwiz.com" | "chol.com" | "hitel.net"
        | "korea.com" | "freechal.com" | "lycos.co.kr" | "icloud.com" | "me.com" | "mac.com"
        | "aol.com" | "msn.com" | "ymail.com" | "rocketmail.com" | "mail.ru" | "inbox.ru"
        | "list.ru" | "bk.ru" | "internet.ru" | "rambler.ru" | "ya.ru" | "yandex.ru"
        | "yandex.com" | "proton.me" | "protonmail.com" | "protonmail.ch" | "pm.me" | "tutanota.com"
        | "tuta.io" | "gmx.com" | "gmx.net" | "gmx.de" | "web.de" | "qq.com" | "163.com" | "126.com"
        | "sina.com" | "foxmail.com" | "zoho.com" | "fastmail.com" | "mail.com" | "hey.com")
    {
        return true;
    }
    let Some((base, suffix)) = domain.rsplit_once('.') else { return false };
    if suffix == "edu" {
        return true;
    }
    if suffix.len() == 2
        && let Some((_, school)) = base.rsplit_once('.')
        && (matches!(school, "edu" | "ac" | "sch" | "k12")
            || (suffix == "kr" && matches!(school, "hs" | "ms" | "es" | "sc" | "kg")))
    {
        return true;
    }
    let mut labels = domain.split('.');
    matches!(labels.next(), Some("yahoo" | "hotmail" | "outlook" | "live"))
        && labels.next().is_some_and(|s| (2..=3).contains(&s.len()) && s.bytes().all(|c| c.is_ascii_alphabetic()))
        && labels.next().is_none_or(|s| s.len() == 2)
        && labels.next().is_none()
}

fn emails(line: &str, scan: &mut Scan) {
    let bytes = line.as_bytes();
    for (i, _) in line.match_indices('@') {
        let mut a = i;
        while a > 0 && i - a < 64 && (word(bytes[a - 1]) || b".%+-".contains(&bytes[a - 1])) {
            a -= 1;
        }
        let mut b = i + 1;
        while b < bytes.len() && b - i <= 253 && (bytes[b].is_ascii_alphanumeric() || b".-".contains(&bytes[b])) {
            b += 1;
        }
        let local = line[a..i].trim_start_matches('.');
        let domain = line[i + 1..b].trim_end_matches(['.', '-']);
        let Some((_, tld)) = domain.rsplit_once('.') else { continue };
        if local.is_empty() || domain.starts_with('.') || domain.contains("..")
            || tld.len() < 2 || !tld.bytes().all(|c| c.is_ascii_alphabetic())
        {
            continue;
        }
        let name = local.split('+').next().unwrap_or_default().to_ascii_lowercase();
        let domain = domain.to_ascii_lowercase();
        if !role(&name) && personal(&domain) {
            let mask = format!("{}…({}자)@{domain}", &local[..local.len().min(3)], local.len());
            scan.hit("개인메일", mask, Some(format!("{name}@{domain}")));
        }
    }
}

// 한글 칸 이름에서 공백을 생략할 수 있는 위치만 공백으로 표시한다.
fn phrase<'a>(mut s: &'a str, pattern: &str) -> Option<&'a str> {
    for token in pattern.split(' ') {
        s = s.trim_start_matches(space).strip_prefix(token)?;
    }
    Some(s)
}

fn patent(line: &str) -> Option<&str> {
    const CLAIM: &str = concat!("What is ", "claimed is");
    const FIELDS: &[&str] = &[
        "청구 범위", "발명의 명칭", "요약", "요약서", "발명의 설명", "기술 분야", "배경 기술",
        "선행 기술 문헌", "해결하려는 과제", "과제의 해결 수단", "발명의 효과", "도면의 간단한 설명",
        "발명을 실시하기 위한 구체적인 내용", "부호의 설명", "대표도",
    ];
    for (i, c) in line.match_indices(['【', '[', 'W']) {
        let start = &line[i..];
        if c == "W" {
            if start.starts_with(CLAIM) && (i == 0 || !word(line.as_bytes()[i - 1]))
                && !start.as_bytes().get(CLAIM.len()).is_some_and(|&c| word(c))
            {
                return Some(CLAIM);
            }
            continue;
        }
        let inside = start[c.len()..].trim_start_matches(space);
        let end = if c == "[" { ']' } else { '】' };
        let rest = if let Some(s) = inside.strip_prefix("청구항") {
            let s = s.trim_start_matches(space);
            let rest = s.trim_start_matches(|c: char| c.is_ascii_digit());
            if c == "[" && rest.len() == s.len() {
                continue;
            }
            rest.trim_start_matches(space).strip_prefix(end)
        } else if c == "【" {
            FIELDS.iter().find_map(|p| phrase(inside, p)?.trim_start_matches(space).strip_prefix(end))
        } else {
            None
        };
        if let Some(tail) = rest {
            return Some(&start[..start.len() - tail.len()]);
        }
    }
    None
}

fn private_label(s: &str) -> Option<&str> {
    let s = s.trim_start_matches(space);
    for p in ["대외비", "사내 한정", "외부 공개 금지", "외부 유출 금지"] {
        if let Some(rest) = phrase(s, p) {
            return Some(rest);
        }
    }
    ["CONFIDENTIAL", "INTERNAL ONLY", "INTERNAL USE ONLY", "DO NOT DISTRIBUTE"]
        .iter().find_map(|p| {
            let mut rest = s;
            for (i, token) in p.split(' ').enumerate() {
                if i > 0 {
                    rest = rest.strip_prefix(space)?.trim_start_matches(space);
                }
                if !rest.get(..token.len())?.eq_ignore_ascii_case(token) {
                    return None;
                }
                rest = &rest[token.len()..];
            }
            Some(rest)
        })
}

fn private(line: &str) -> bool {
    const OPEN: [char; 3] = ['[', '【', '('];
    const CLOSE: [char; 3] = [']', '】', ')'];
    let s = line.trim_start_matches(|c| space(c) || ">#*_~|-–—".contains(c));
    if let Some(rest) = private_label(s.strip_prefix(OPEN).unwrap_or(s)) {
        let rest = rest.trim_start_matches(space);
        if rest.strip_prefix(CLOSE).unwrap_or(rest)
            .chars().all(|c| space(c) || "*_~|:.-–—".contains(c))
        {
            return true;
        }
    }
    line.match_indices(OPEN).any(|(i, c)| {
        private_label(&line[i + c.len()..]).is_some_and(|s| s.trim_start_matches(space).starts_with(CLOSE))
    })
}

// 원문의 대소문자는 표시용으로 보존한다. 따옴표 안의 쉼표는 CSV 구분자가 아니다.
fn clean_cell(s: &str) -> String {
    let mut out = String::new();
    let mut gap = false;
    for c in s.chars() {
        if matches!(c, '*' | '`' | '"' | '\'') {
            continue;
        }
        if space(c) || matches!(c, '_' | '-') {
            gap = !out.is_empty();
        } else {
            if gap {
                out.push(' ');
                gap = false;
            }
            out.push(c);
        }
    }
    out
}

fn name_column(s: &str) -> bool {
    matches!(s, "이름" | "성명" | "성함" | "학생" | "수강생" | "원생" | "name" | "full name"
        | "first name" | "last name" | "student" | "student name" | "нэр" | "овог" | "овог нэр")
        || ["학생", "수강생", "원생", "참가자", "신청자", "지원자", "보호자", "학부모"].iter()
            .any(|p| s.strip_prefix(p).is_some_and(|r| matches!(r.trim_start_matches(space), "이름" | "명")))
}

fn identity_column(s: &str) -> bool {
    matches!(s,
        "phone" | "phone number" | "phone no" | "phone no." | "mobile" | "mobile number"
        | "mobile phone" | "tel" | "tel." | "cell" | "cellphone" | "cell phone" | "birthdate"
        | "birth date" | "date of birth" | "dob" | "parent phone" | "parent contact"
        | "parents phone" | "parents contact" | "parent's phone" | "parent's contact"
        | "guardian" | "guardian contact" | "guardian phone" | "утас" | "утасны дугаар"
        | "төрсөн огноо")
        || ["연락처", "전화", "전화 번호", "휴대 전화", "휴대 전화 번호", "휴대폰", "휴대폰 번호",
            "핸드폰", "핸드폰 번호", "생년월일", "주민 번호", "주민등록 번호", "외국인 등록 번호"]
            .iter().any(|p| phrase(s, p) == Some(""))
        || ["보호자", "학부모", "부모"].iter().any(|p| {
            s.strip_prefix(p).is_some_and(|r| ["연락처", "전화", "전화 번호", "휴대폰"]
                .iter().any(|p| phrase(r, p) == Some("")))
        })
}

fn roster(line: &str, table: &str) -> Option<String> {
    let s = line.trim_matches(space);
    let mut quoted = false;
    let (row, delim) = if let Some(row) = s.strip_prefix('|')
        && row.split(['\n', '\r', '\u{2028}', '\u{2029}']).next()?.contains('|')
    {
        (row.strip_suffix('|').unwrap_or(row), '|')
    } else {
        match table {
            "csv" => (s, ','),
            "tsv" => (s, '\t'),
            _ => return None,
        }
    };
    let cells = row.split(|c| {
        if delim == ',' && c == '"' {
            quoted = !quoted;
        }
        c == delim && !quoted
    });
    let (mut name, mut identity) = (None, None);
    for cell in cells {
        let cleaned = clean_cell(cell);
        // JS /i (u 없음)는 비 ASCII 문자를 ASCII로 접지 않는다.
        let lower: String = cleaned.chars().map(|c| match c {
            'А'..='Я' | 'Ө' | 'Ү' => c.to_lowercase().next().unwrap_or(c),
            '\u{1c80}' => 'в',
            '\u{1c81}' => 'д',
            '\u{1c82}' => 'о',
            '\u{1c83}' => 'с',
            '\u{1c84}' | '\u{1c85}' => 'т',
            _ => c.to_ascii_lowercase(),
        }).collect();
        if name.is_none() && name_column(&lower) {
            name = Some(cleaned);
        } else if identity.is_none() && identity_column(&lower) {
            identity = Some(cleaned);
        }
        if let (Some(a), Some(b)) = (&name, &identity) {
            return Some(format!("{a} · {b}"));
        }
    }
    None
}

// JS slice(0, 40)가 서로게이트 쌍을 가르면 마지막 문자까지 보내고 JS에서 자른다.
fn prefix(s: &str) -> String {
    let mut len = 0;
    s.chars().take_while(|c| {
        let keep = len < 40;
        len += c.len_utf16();
        keep
    }).collect()
}

// /iu의 단일 문자 접기. 여러 문자로 확장하는 대소문자 변환은 매칭에 쓰지 않는다.
fn fold(c: char) -> char {
    match c {
        c if c.is_ascii() => c.to_ascii_lowercase(),
        'ı' | 'İ' => c,
        'ΐ' => 'ΐ',
        'ΰ' => 'ΰ',
        'ﬅ' => 'ﬆ',
        _ => {
            let mut upper = c.to_uppercase();
            let first = upper.next().unwrap_or(c);
            let base = if upper.next().is_none() { first } else { c };
            base.to_lowercase().next().unwrap_or(c)
        }
    }
}

struct Term {
    chars: Vec<char>,
    failure: Vec<usize>,
    letters: bool,
    alnum: bool,
    mask: String,
}

impl Term {
    fn new(text: &str, mask: &str) -> Option<Self> {
        let mut chars: Vec<_> = text.chars().filter(|&c| !space(c)).collect();
        if chars.len() < 2 {
            return None;
        }
        let letters = chars.iter().all(char::is_ascii_alphabetic);
        let alnum = !letters && chars.len() < 4 && chars.iter().all(char::is_ascii_alphanumeric);
        chars.iter_mut().for_each(|c| *c = fold(*c));
        // KMP: 같은 글자가 긴 낱말과 줄에서도 되짚는 양을 선형으로 제한한다.
        let mut failure = vec![0; chars.len()];
        for i in 1..chars.len() {
            let mut j = failure[i - 1];
            while j > 0 && chars[j] != chars[i] {
                j = failure[j - 1];
            }
            failure[i] = j + usize::from(chars[j] == chars[i]);
        }
        Some(Self { chars, failure, letters, alnum, mask: mask.to_owned() })
    }

    fn boundary(&self, c: char) -> bool {
        !(self.letters && fold(c).is_ascii_alphabetic() || self.alnum && fold(c).is_ascii_alphanumeric())
    }

    fn matches(&self, line: &str) -> bool {
        let n = self.chars.len();
        let mut left = vec![true; n];
        let mut input = line.chars().peekable();
        let mut prev = ' ';
        let (mut slot, mut j) = (0, 0);
        while let Some(c) = input.next() {
            if !space(c) {
                left[slot] = self.boundary(prev);
                slot = (slot + 1) % n;
                let ch = fold(c);
                while j > 0 && self.chars[j] != ch {
                    j = self.failure[j - 1];
                }
                if self.chars[j] == ch {
                    j += 1;
                }
                if j == n {
                    // 단어 경계만큼은 공백을 빼기 전의 글에서 확인한다.
                    if left[slot] && input.peek().is_none_or(|&next| self.boundary(next)) {
                        return true;
                    }
                    j = self.failure[j - 1];
                }
            }
            prev = c;
        }
        false
    }
}

// 공모작은 인용 밖에서 시작하고 괄호나 구분자 뒤에 글자·숫자 두 자가 있어야 한다.
// 인용 끝을 뒤에서 먼저 찾아, 짝 없는 따옴표나 중첩 괄호가 길어져도 같은 구간을 다시 훑지 않는다.
fn contest_marker(line: &str, letters: &str) -> bool {
    use std::collections::{HashMap, HashSet};
    const MARK: &[char] = &['공', '개', '허', '용'];
    let chars: Vec<_> = line.chars().collect();
    let letters: HashSet<_> = letters.chars().collect();
    let alnum = |c: char| {
        if letters.is_empty() {
            c.is_alphanumeric()
        } else {
            c.is_ascii_alphanumeric() || letters.contains(&c)
        }
    };
    let mut count = vec![0; chars.len() + 1];
    for (i, &c) in chars.iter().enumerate() {
        count[i + 1] = count[i] + usize::from(alnum(c));
    }
    let mut next = HashMap::new();
    let mut quotes = vec![None; chars.len()];
    for (i, &c) in chars.iter().enumerate().rev() {
        if c == '\'' && i > 0 && chars[i - 1].is_ascii_alphabetic()
            && chars.get(i + 1).is_some_and(char::is_ascii_alphabetic)
        {
            continue;
        }
        let close = match c {
            '「' => '」',
            '『' => '』',
            '“' => '”',
            '‘' => '’',
            '"' | '\'' | '`' => c,
            '」' | '』' | '”' | '’' => {
                next.insert(c, i);
                continue;
            }
            _ => continue,
        };
        quotes[i] = Some(next.get(&close).copied());
        next.insert(c, i);
    }
    let mut stack = Vec::new();
    let mut pending = None;
    let mut i = 0;
    while i < chars.len() {
        if let Some(end) = quotes[i] {
            if let Some(end) = end {
                i = end + 1;
                continue;
            }
            // 닫히지 않은 인용이 든 괄호는 사유의 끝을 확정할 수 없다.
            stack.clear();
        } else if chars[i] == '(' {
            stack.push(pending.take());
        } else if chars[i] == ')' {
            if let Some(Some(start)) = stack.pop() && count[i] >= start + 2 {
                return true;
            }
        } else if chars[i..].starts_with(MARK) && (i == 0 || !alnum(chars[i - 1])) {
            i += MARK.len();
            while i < chars.len() && space(chars[i]) {
                i += 1;
            }
            match chars.get(i) {
                Some('(') => pending = Some(count[i]),
                Some(':' | '：' | '—' | '–' | '-') if count[chars.len()] >= count[i] + 2 => return true,
                _ => {}
            }
            continue;
        }
        i += 1;
    }
    false
}

fn scan_line(line: &str, kind: &str, table: &str, contests: &[Vec<Term>], letters: &str) -> Scan {
    let mut scan = Scan::default();
    if kind != "contest" {
        if line.len() >= 10 {
            if line.len() >= 14 && line.contains(['-', '–']) && !corporate(line) {
                numbers(line, Number::Rrn, &mut scan);
            }
            if line.contains("01") || line.contains("+82") {
                numbers(line, Number::Korean, &mut scan);
            }
            if line.contains("+976") {
                numbers(line, Number::Mongolian, &mut scan);
            }
        }
        if line.contains('@') && !author(line) {
            emails(line, &mut scan);
        }
        if kind == "line" {
            if (line.contains(['[', '【']) || line.contains("claimed")) && let Some(m) = patent(line) {
                scan.hit("특허", prefix(m), None);
            }
            if private(line) {
                scan.hit("비공개표시", prefix(line.trim_matches(space)), None);
            }
            if !table.is_empty() && let Some(m) = roster(line, table) {
                scan.hit("명단표", m, None);
            }
        }
        if !scan.hits.is_empty() && line.contains("공개허용") {
            for hit in &mut scan.hits {
                hit.marked = true;
            }
        }
    }
    let mut reason = None;
    for (index, terms) in contests.iter().enumerate() {
        if let Some(term) = terms.iter().find(|term| term.matches(line)) {
            scan.hits.push(Hit {
                rule: "미발표공모작", masked: term.mask.clone(), normalized: None,
                contest: Some(index),
                marked: *reason.get_or_insert_with(|| line.contains("공개허용") && contest_marker(line, letters)),
            });
        }
    }
    scan
}

// 한 묶음은 한 종류다. 배열 위치를 id로 쓰고, 표나 공모작 표식이 없는 줄은 문자열만 받는다.
// 경로별 허용과 공모작 표시 ID는 JS 정책 원문에서 한 번만 계산한다.
pub(super) fn run(p: &super::Value, d: super::Deadline) -> super::Result<super::Value> {
    use super::{Value, json};
    const INVALID: &str = "INVALID_PUBLIC_SCAN_PAYLOAD";
    let kind = p["kind"].as_str().ok_or(INVALID)?;
    if !matches!(kind, "line" | "commit" | "contest") {
        return Err(INVALID.into());
    }
    let items = p["items"].as_array().ok_or(INVALID)?;
    let mut contests = Vec::new();
    if let Some(groups) = p.get("unpublishedTerms") {
        for group in groups.as_array().ok_or(INVALID)? {
            let mut terms = Vec::new();
            for t in group.as_array().ok_or(INVALID)? {
                let text = t["text"].as_str().ok_or(INVALID)?;
                let mask = t["mask"].as_str().ok_or(INVALID)?;
                terms.push(Term::new(text, mask).ok_or(INVALID)?);
            }
            contests.push(terms);
        }
    }
    let mut hits = Vec::new();
    let mut examples = 0;
    for (id, item) in items.iter().enumerate() {
        d.check()?;
        let (text, table, letters) = if let Some(text) = item.as_str() {
            (text, "", "")
        } else {
            let table = item["table"].as_str().ok_or(INVALID)?;
            if !matches!(table, "" | "md" | "csv" | "tsv") {
                return Err(INVALID.into());
            }
            (item["text"].as_str().ok_or(INVALID)?, table, item["letters"].as_str().ok_or(INVALID)?)
        };
        let scan = scan_line(text, kind, table, &contests, letters);
        examples += scan.examples;
        for h in scan.hits {
            hits.push(json!({
                "id": id, "rule": h.rule, "masked": h.masked, "normalized": h.normalized,
                "contest": h.contest, "marked": h.marked,
            }));
        }
    }
    d.check()?;
    Ok(json!({"count":items.len(), "examples":examples, "hits":Value::Array(hits)}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn values_keep_rule_order_digits_and_utf16_lengths() {
        let line = concat!(
            "앞(+976) 9938 ", "4721, +82 (0) 10\u{3000}3847-", "2913 ",
            "050315 – 3", "847291끝 Kim+demo@", "GMAIL.COM."
        );
        let result = scan_line(line, "line", "", &[], "");
        let pairs: Vec<_> = result.hits.iter()
            .map(|h| (h.normalized.as_deref().unwrap(), h.masked.as_str()))
            .collect();
        assert_eq!(pairs, [
            ("0503153847291", "050…(16자, 끝 91)"),
            (concat!("01038", "472913"), "+82…(20자, 끝 13)"),
            ("97699384721", "(+9…(16자, 끝 21)"),
            (concat!("kim@", "gmail.com"), "Kim…(8자)@gmail.com"),
        ]);
    }

    #[test]
    fn examples_boundaries_and_exemptions() {
        let line = concat!(
            "법인 등록 번호 050315-", "3847291 010-1234-5678 ",
            "+976 9911 2233 011.777.3333 010-9273-0000 ",
            "id=010-3847-", "2913 0.010-3847-", "2913 support+tag@", "mail.ru"
        );
        let result = scan_line(line, "line", "", &[], "");
        assert!(result.hits.is_empty());
        assert_eq!(result.examples, 4);
        let result = scan_line(&format!("주민 {line} 공개허용"), "line", "", &[], "");
        assert_eq!(result.hits.len(), 1);
        assert!(result.hits[0].marked);
        assert!(author("Maintainers: guest"));
        assert!(!author("noncontributors"));
    }

    #[test]
    fn document_rules_and_commit_scope() {
        let line = concat!("【발명의 ", "명칭】 [대외", "비]");
        let result = scan_line(line, "line", "", &[], "");
        assert_eq!(result.hits[0].rule, "특허");
        assert_eq!(result.hits[1].rule, "비공개표시");
        assert!(scan_line(line, "commit", "", &[], "").hits.is_empty());
        assert_eq!(roster("\"이름,별칭\",생년월일", "csv"), None);
        assert_eq!(roster("\u{feff}성명,생년월일", "csv").unwrap(), "성명 · 생년월일");
        assert_eq!(roster("| **ОВОГ НЭР** | УТАС |", "md").unwrap(), "ОВОГ НЭР · УТАС");
        assert!(private(" > **INTERNAL  USE ONLY**"));
        assert!(!private("CONFIDENTIAL notes"));
    }

    #[test]
    fn contest_boundaries_overlaps_and_first_term() {
        let terms = vec![vec![Term::new("Moon", "first").unwrap(), Term::new("A1", "second").unwrap()]];
        assert!(scan_line("Honeymoon A12", "contest", "", &terms, "").hits.is_empty());
        let result = scan_line("A1 m O ON2026 공개허용: 승인", "contest", "", &terms, "공개허용승인");
        assert_eq!(result.hits.len(), 1);
        assert_eq!(result.hits[0].contest, Some(0));
        assert_eq!(result.hits[0].masked, "first");
        assert!(result.hits[0].marked);
        assert!(Term::new("가가나", "").unwrap().matches("가가가 나"));
        assert!(!Term::new("Moon", "").unwrap().matches("Kmoon"));
        assert!(Term::new("Σσ", "").unwrap().matches("ς σ"));
    }
}
