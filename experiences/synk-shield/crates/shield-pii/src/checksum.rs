//! 신규 규칙: 체크섬 필수(카드 Luhn, 사업자번호 가중치, 법인등록번호) vs 보조(주민번호 2020.10 전후, 외국인등록번호).
use regex::Regex;
use std::sync::OnceLock;

pub fn digits_of(s: &str) -> Vec<u8> {
    s.bytes().filter(u8::is_ascii_digit).map(|b| b - b'0').collect()
}

pub fn luhn(d: &[u8]) -> bool {
    let mut sum = 0u32;
    for (i, &x) in d.iter().rev().enumerate() {
        let mut v = x as u32;
        if i % 2 == 1 {
            v *= 2;
            if v > 9 {
                v -= 9;
            }
        }
        sum += v;
    }
    sum.is_multiple_of(10)
}

/// 국제 카드 발급사 번호(IIN) 범위.
pub fn card_iin(d: &[u8]) -> bool {
    let n = |k: usize| d.iter().take(k).fold(0u32, |a, &x| a * 10 + x as u32);
    let len = d.len();
    match d.first() {
        Some(4) => matches!(len, 13 | 16 | 19),
        Some(5) => (51..=55).contains(&n(2)) && len == 16,
        Some(2) => (2221..=2720).contains(&n(4)) && len == 16,
        Some(3) => (matches!(n(2), 34 | 37) && len == 15) || ((3528..=3589).contains(&n(4)) && len >= 16) || (matches!(n(2), 30 | 36 | 38) && len == 14),
        Some(6) => (n(4) == 6011 || n(2) == 65 || (644..=649).contains(&n(3)) || n(2) == 62) && (16..=19).contains(&len),
        Some(9) => len == 16,
        _ => false,
    }
}

/// 사업자등록번호 10자리 가중치 검증.
pub fn bizno(d: &[u8]) -> bool {
    if d.len() != 10 {
        return false;
    }
    let w = [1u32, 3, 7, 1, 3, 7, 1, 3, 5];
    let mut sum: u32 = (0..9).map(|i| d[i] as u32 * w[i]).sum();
    sum += (d[8] as u32 * 5) / 10;
    (10 - sum % 10) % 10 == d[9] as u32
}

/// 법인등록번호 13자리 체크섬.
pub fn corpno(d: &[u8]) -> bool {
    if d.len() != 13 {
        return false;
    }
    let sum: u32 = (0..12).map(|i| d[i] as u32 * if i % 2 == 0 { 1 } else { 2 }).sum();
    (10 - sum % 10) % 10 == d[12] as u32
}

/// 주민등록번호 체크섬(2020.10 이전 발급분만 성립, 이후는 임의 6자리라 보조 신호).
pub fn rrn_checksum(d: &[u8]) -> bool {
    if d.len() != 13 {
        return false;
    }
    let w = [2u32, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
    let sum: u32 = (0..12).map(|i| d[i] as u32 * w[i]).sum();
    (11 - sum % 11) % 10 == d[12] as u32
}

/// 외국인등록번호 체크섬(구 규칙, 보조).
pub fn frn_checksum(d: &[u8]) -> bool {
    if d.len() != 13 {
        return false;
    }
    let w = [2u32, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
    let sum: u32 = (0..12).map(|i| d[i] as u32 * w[i]).sum();
    (13 - sum % 11) % 10 == d[12] as u32
}

/// 생년월일(앞 6자리)과 성별 자리(7번째)가 맞는지. 성별 1~8(1·2·5·6: 1900년대, 3·4·7·8: 2000년대, 9·0: 1800년대).
pub fn birth_gender_ok(d: &[u8]) -> bool {
    if d.len() < 7 {
        return false;
    }
    let yy = d[0] as u32 * 10 + d[1] as u32;
    let mm = d[2] as u32 * 10 + d[3] as u32;
    let dd = d[4] as u32 * 10 + d[5] as u32;
    let g = d[6];
    if !(1..=8).contains(&g) {
        return false;
    }
    let year = if matches!(g, 1 | 2 | 5 | 6) { 1900 + yy } else { 2000 + yy };
    if !(1..=12).contains(&mm) || dd == 0 {
        return false;
    }
    let leap = (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;
    let max = match mm {
        2 => if leap { 29 } else { 28 },
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    };
    dd <= max
}

/// 구분자 없는 10자리 사업자번호 앞 문맥 낱말(20자 안).
pub const BIZ_CONTEXT: &[&str] = &["사업자", "등록번호", "공급자", "공급받는자", "거래처", "법인", "상호", "세금계산서", "계산서", "과세", "면세"];

#[derive(Debug, Clone)]
pub struct Hit {
    pub kind: &'static str,
    pub start: usize,
    pub end: usize,
    /// 체크섬이 맞아 확신도가 높은지(보조 규칙에서만 의미).
    pub strong: bool,
}

struct Res {
    /// 카드 꼴은 구분자별로 따로 찾는다(하이픈 · 빈칸 · 연속). 섞인 숫자열은 카드 꼴이 아니다.
    cards: [Regex; 3],
    biz: Regex,
    thirteen: Regex,
}

fn res() -> &'static Res {
    static R: OnceLock<Res> = OnceLock::new();
    R.get_or_init(|| Res {
        cards: [
            Regex::new(r"[0-9]{4}(?:-[0-9]{2,7}){2,4}").unwrap(),
            Regex::new(r"[0-9]{4}(?: [0-9]{2,7}){2,4}").unwrap(),
            Regex::new(r"[0-9]{13,19}").unwrap(),
        ],
        biz: Regex::new(r"[0-9]{10}").unwrap(),
        thirteen: Regex::new(r"[0-9]{6}[ -]?[0-9]{7}").unwrap(),
    })
}

fn bad_edge(c: u8) -> bool {
    c.is_ascii_digit() || c == b'-' || c == b'.' || c == b'_' || c.is_ascii_alphabetic()
}

/// 번호 경계: 앞뒤에 숫자 · 글자 · 하이픈 · 점이 붙으면 더 긴 번호의 일부로 본다. 다만 끝 바로 뒤의 문장 마침표(`.` 다음이 숫자가 아님)는 허용한다.
fn bounded(b: &[u8], s: usize, e: usize) -> bool {
    if s > 0 && bad_edge(b[s - 1]) {
        return false;
    }
    if e >= b.len() {
        return true;
    }
    if b[e] == b'.' {
        return !b.get(e + 1).is_some_and(u8::is_ascii_digit);
    }
    !bad_edge(b[e])
}

/// 찾은 숫자 묶음 [s, e)에서 유효한 카드 번호(13~19자리, Luhn, 발급사 범위)가 되는 가장 긴 앞쪽 묶음의 끝.
/// 뒤따르는 유효기간(`12/28`) · 금액(`50000원`) 묶음을 삼켜도 그 앞까지만 카드로 본다.
fn card_prefix_end(text: &str, s: usize, e: usize) -> Option<usize> {
    let b = text.as_bytes();
    let mut ends: Vec<usize> = (s..e).filter(|&i| !b[i].is_ascii_digit()).collect();
    ends.push(e);
    ends.into_iter().rev().find(|&end| {
        let d = digits_of(&text[s..end]);
        (13..=19).contains(&d.len()) && luhn(&d) && card_iin(&d) && bounded(b, s, end)
    })
}

/// `주민등록번호` 낱말(뒤에 `:`·`：`와 빈칸 허용)이 [s] 바로 앞에 붙어 있는지.
fn rrn_label_before(text: &str, s: usize) -> bool {
    let head = text[..s].trim_end_matches([' ', '\t']);
    let head = head.strip_suffix(':').or_else(|| head.strip_suffix('：')).unwrap_or(head).trim_end_matches([' ', '\t']);
    head.ends_with("주민등록번호")
}

/// 정규식 `re`로 `pos`부터 차례로 찾되, 후보가 맞지 않으면 그 후보 시작 바로 다음 자리에서 다시 찾는다.
/// `find_iter`는 실패한 후보가 삼킨 뒤쪽 묶음(이어 붙은 두 번째 카드 · 앞 숫자 뒤의 번호)을 건너뛰므로 쓰지 않는다.
/// `accept`가 Some(끝)을 돌려주면 그 끝부터 이어 찾는다.
fn scan(text: &str, re: &Regex, mut accept: impl FnMut(usize, usize) -> Option<usize>) {
    let mut pos = 0usize;
    while pos <= text.len() {
        let Some(m) = re.find_at(text, pos) else { break };
        // 숫자 · 공백 · 하이픈만 맞추는 정규식이라 시작 다음 바이트도 글자 경계다.
        pos = match accept(m.start(), m.end()) {
            Some(e) if e > m.start() => e,
            _ => m.start() + 1,
        };
    }
}

/// 신규 규칙 탐지. 9종 기본 규칙이 이미 잡은 자리는 호출부가 겹침으로 걸러낸다.
pub fn find(text: &str) -> Vec<Hit> {
    let b = text.as_bytes();
    let r = res();
    let mut out: Vec<Hit> = Vec::new();
    for re in &r.cards {
        scan(text, re, |s, me| {
            // 시작이 이미 잡힌 카드 안이면 버린다. 뒤쪽에 잡힌 카드가 있으면 탐색 끝을 그 시작까지 먼저 자른 뒤 앞 카드를 찾는다
            // (`4532 0151 1283 0366 4111-1111-1111-1111`에서 빈칸 꼴이 뒤 카드 첫 묶음을 삼켜 앞 카드를 놓치지 않게)
            if out.iter().any(|h| s >= h.start && s < h.end) {
                return None;
            }
            let me = out.iter().filter(|h| h.start > s).map(|h| h.start).fold(me, usize::min);
            let e = card_prefix_end(text, s, me)?;
            if out.iter().any(|h| s < h.end && e > h.start) {
                return None;
            }
            out.push(Hit { kind: "card", start: s, end: e, strong: true });
            Some(e)
        });
    }
    scan(text, &r.biz, |s, e| {
        // 구분자 없는 10자리는 운송장 · 주문번호와 겹치므로 체크섬 + 바로 앞 문맥 낱말(사업자 · 공급자 · 세금계산서 …)을 함께 요구한다.
        // 문장 끝 마침표(`.` 뒤가 숫자가 아님)는 경계로 본다.
        let ctx_start = text[..s].char_indices().rev().nth(19).map(|(i, _)| i).unwrap_or(0);
        let ok = bounded(b, s, e) && bizno(&digits_of(&text[s..e])) && !b[s..e].starts_with(b"0") && BIZ_CONTEXT.iter().any(|w| text[ctx_start..s].contains(w));
        if ok {
            out.push(Hit { kind: "bizno", start: s, end: e, strong: true });
        }
        ok.then_some(e)
    });
    scan(text, &r.thirteen, |s, e| {
        // 문장 끝 마침표(`900101 1234567.`)는 경계로 본다.
        if !bounded(b, s, e) {
            return None;
        }
        let m = &text[s..e];
        let d = digits_of(m);
        let hyphen = m.contains('-');
        // 빈칸 구분(`900101 1234567`)은 체크섬이 없어도 바로 앞에 `주민등록번호:` 낱말이 있으면 주민번호로 본다.
        let labeled = m.contains(' ') && rrn_label_before(text, s);
        let g = d[6];
        let date_ok = birth_gender_ok(&d);
        let hit = if date_ok && matches!(g, 5..=8) && (hyphen || frn_checksum(&d)) {
            Hit { kind: "frn", start: s, end: e, strong: frn_checksum(&d) }
        } else if date_ok && matches!(g, 1..=4) && (hyphen || labeled || rrn_checksum(&d)) {
            Hit { kind: "rrn", start: s, end: e, strong: rrn_checksum(&d) }
        } else if corpno(&d) && hyphen {
            Hit { kind: "corpno", start: s, end: e, strong: true }
        } else {
            return None;
        };
        out.push(hit);
        Some(e)
    });
    out.sort_by_key(|h| h.start);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn checks() {
        assert!(luhn(&digits_of("4111 1111 1111 1111")));
        assert!(!luhn(&digits_of("4111 1111 1111 1112")));
        assert!(bizno(&digits_of("220-81-62517")));
        assert!(birth_gender_ok(&digits_of("900101-1")));
        assert!(!birth_gender_ok(&digits_of("900231-1")));
        assert!(rrn_checksum(&digits_of("900101-1234568")));  // 공개허용: PII 시험용 가상 번호
        assert!(!rrn_checksum(&digits_of("900101-1234567")));
        assert_eq!(find("카드 4111-1111-1111-1111 결제").len(), 1);
        assert!(find("주문번호 2026120912345678").is_empty());
    }

    #[test]
    fn thirteen_digits_before_sentence_period() {
        for (t, n) in [
            ("주민등록번호: 900101 1234567.", 1),
            ("주민등록번호: 900101 1234567. 다음 문장", 1),
            ("주민등록번호: 900101 1234567.5", 0),
            ("주민등록번호: 900101 1234567-1", 0),
            ("주민등록번호: 900101 12345678", 0),
        ] {
            assert_eq!(find(t).iter().filter(|h| h.kind == "rrn").count(), n, "{t}");
        }
    }

    fn card_spans(t: &str) -> Vec<&str> {
        find(t).into_iter().filter(|h| h.kind == "card").map(|h| &t[h.start..h.end]).collect()
    }

    #[test]
    fn card_does_not_swallow_expiry_or_amount() {
        assert_eq!(card_spans("카드 4111-1111-1111-1111 12/28 결제"), ["4111-1111-1111-1111"]);
        assert_eq!(card_spans("카드 4111 1111 1111 1111 12/28"), ["4111 1111 1111 1111"]);
        assert_eq!(card_spans("카드 4111 1111 1111 1111 50000원 결제"), ["4111 1111 1111 1111"]);
        assert_eq!(card_spans("카드번호 4111111111111111 50000원"), ["4111111111111111"]);
        // 문장 끝 마침표
        assert_eq!(card_spans("카드는 4111-1111-1111-1111."), ["4111-1111-1111-1111"]);
        assert_eq!(card_spans("카드는 4111111111111111."), ["4111111111111111"]);
        // 마침표 뒤 숫자(소수 · 버전)면 카드가 아니다
        assert!(card_spans("값 4111111111111111.5").is_empty());
        // 섞인 구분자는 카드 꼴이 아니다
        assert!(card_spans("1234-5678 9012 3456").is_empty());
        // Luhn이 틀리면 앞 묶음을 줄여도 맞지 않는다
        assert!(card_spans("4111 1111 1111 1112 12").is_empty());
    }

    #[test]
    fn find_at_loop_catches_adjacent_and_trailing_numbers() {
        // 이어 붙은 카드 두 장
        assert_eq!(card_spans("4111 1111 1111 1111 4242 4242 4242 4242"), ["4111 1111 1111 1111", "4242 4242 4242 4242"]);
        assert_eq!(card_spans("4111-1111-1111-1111 4242-4242-4242-4242"), ["4111-1111-1111-1111", "4242-4242-4242-4242"]);
        // 하이픈으로 이어 붙은 숫자열은 한 덩어리(경계가 하이픈)라 카드로 보지 않는다(기존 규칙 유지)
        assert!(card_spans("4111-1111-1111-1111-4242-4242-4242-4242").is_empty());
        // 앞의 네 자리 숫자(연도) 뒤 카드
        assert_eq!(card_spans("2026 4111 1111 1111 1111"), ["4111 1111 1111 1111"]);
        // 앞 숫자 묶음 뒤 13자리 주민번호
        let t = "123456 9001011234568";
        let h = find(t);
        assert_eq!(h.len(), 1, "{h:?}");
        assert_eq!((h[0].kind, &t[h[0].start..h[0].end]), ("rrn", "9001011234568"));
    }

    #[test]
    fn rrn_label_with_space_form() {
        for t in ["주민등록번호: 900101 1234567", "주민등록번호 900101 1234567", "주민등록번호：900101 1234567"] {
            let h = find(t);
            assert_eq!(h.len(), 1, "{t}");
            assert_eq!(h[0].kind, "rrn");
            assert_eq!(&t[h[0].start..h[0].end], "900101 1234567");
            assert!(!h[0].strong);
        }
        // 낱말 없이 체크섬이 틀린 빈칸 꼴은 잡지 않는다
        assert!(find("번호 900101 1234567").is_empty());
        // 낱말이 있어도 날짜가 틀리면 잡지 않는다
        assert!(find("주민등록번호: 901301 1234567").is_empty());
    }

    #[test]
    fn bizno_allows_sentence_period() {
        let h = find("사업자번호는 2208162517.");
        assert_eq!(h.len(), 1);
        assert_eq!(h[0].kind, "bizno");
        assert!(find("사업자번호는 2208162517.5").is_empty());
    }

    #[test]
    fn adjacent_cards_with_mixed_separators_are_both_found() {
        for t in ["4532 0151 1283 0366 4111-1111-1111-1111", "4532-0151-1283-0366 4111 1111 1111 1111"] {
            let cards: Vec<(usize, usize)> = find(t).iter().filter(|h| h.kind == "card").map(|h| (h.start, h.end)).collect();
            assert_eq!(cards, vec![(0, 19), (20, 39)], "{t}");
        }
        let t = "4532015112830366 4111-1111-1111-1111";
        let cards: Vec<(usize, usize)> = find(t).iter().filter(|h| h.kind == "card").map(|h| (h.start, h.end)).collect();
        assert_eq!(cards, vec![(0, 16), (17, 36)]);
    }
}
