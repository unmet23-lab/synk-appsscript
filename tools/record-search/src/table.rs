//! 마크다운 표 칸 나누기(tools/lib/표.js 호환), JS 공백/정렬/줄임 유틸리티.
use regex::Regex;
use std::cmp::Ordering;
use std::sync::LazyLock;

pub const LINE_WIDTH: usize = 150;

/// ECMAScript `\s` 및 `String.prototype.trim()` 공백 집합(U+FEFF 포함, U+0085 제외).
#[inline]
pub fn is_js_space(c: char) -> bool {
    c == '\u{feff}' || (c.is_whitespace() && c != '\u{85}')
}

#[inline]
pub fn trim_js(s: &str) -> &str {
    s.trim_matches(is_js_space)
}

/// JS `Array.prototype.sort()`와 동일한 UTF-16 코드 유닛 사전순 비교.
pub fn js_cmp(a: &str, b: &str) -> Ordering {
    a.encode_utf16().cmp(b.encode_utf16())
}

/// JS `줄임(s, n)` — 공백 묶음을 한 칸으로 줄이고 유니코드 스칼라 기준 `n`자 초과 시 `…`으로 자른다.
pub fn shorten(s: &str, limit: usize) -> String {
    let mut collapsed = String::with_capacity(s.len());
    let mut in_space = false;
    for c in trim_js(s).chars() {
        if is_js_space(c) {
            if !in_space {
                collapsed.push(' ');
                in_space = true;
            }
        } else {
            collapsed.push(c);
            in_space = false;
        }
    }
    let count = collapsed.chars().count();
    if count <= limit {
        return collapsed;
    }
    let mut out: String = collapsed.chars().take(limit.saturating_sub(1)).collect();
    out.push('…');
    out
}

/// JS `n.toLocaleString('en-US')` 정수 천 단위 쉼표 포맷.
pub fn format_commas(n: usize) -> String {
    let s = n.to_string();
    let bytes = s.as_bytes();
    let mut out = String::with_capacity(bytes.len() + bytes.len() / 3);
    for (i, &b) in bytes.iter().enumerate() {
        if i > 0 && (bytes.len() - i).is_multiple_of(3) {
            out.push(',');
        }
        out.push(b as char);
    }
    out
}

static CODE_SPAN_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"```[\x00-\u{10ffff}]*?```|`[^`\n]*`").expect("valid code span"));

/// `tools/lib/표.js`의 `칸나누기(줄)`과 100% 동일:
/// 양끝 `|` 제거 후, 백틱 코드 범위 바깥의 `|`만 칸막이로 갈라 각 칸을 `trim_js`한다.
pub fn split_cells(line: &str) -> Vec<&str> {
    let t = trim_js(line);
    let t = t.strip_prefix('|').unwrap_or(t);
    let t = t.strip_suffix('|').unwrap_or(t);
    if !t.as_bytes().contains(&b'`') {
        return t.split('|').map(trim_js).collect();
    }
    let mut spans = CODE_SPAN_RE.find_iter(t).peekable();
    let mut out = Vec::new();
    let mut cur = 0usize;
    for (i, _) in t.match_indices('|') {
        while spans.peek().is_some_and(|m| m.end() <= i) {
            spans.next();
        }
        if spans.peek().is_some_and(|m| m.start() <= i) {
            continue;
        }
        out.push(trim_js(&t[cur..i]));
        cur = i + 1;
    }
    out.push(trim_js(&t[cur..]));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn split_cells_ignores_pipes_inside_backticks_and_keeps_emojis() {
        let line = "| 2026-11-14 | 🔴 확정 | `a|b|c` 와 ```x|y``` 테스트 ✅ | 근거 |";
        assert_eq!(
            split_cells(line),
            vec![
                "2026-11-14",
                "🔴 확정",
                "`a|b|c` 와 ```x|y``` 테스트 ✅",
                "근거"
            ]
        );
    }

    #[test]
    fn shorten_counts_unicode_scalars_and_collapses_whitespace() {
        assert_eq!(shorten("  가   나\t다  ", 10), "가 나 다");
        assert_eq!(shorten("가나다라마바", 5), "가나다라…");
        assert_eq!(shorten("😀😁😂😃😄", 4), "😀😁😂…");
    }

    #[test]
    fn format_commas_matches_en_us() {
        assert_eq!(format_commas(0), "0");
        assert_eq!(format_commas(999), "999");
        assert_eq!(format_commas(1000), "1,000");
        assert_eq!(format_commas(25000), "25,000");
        assert_eq!(format_commas(1234567), "1,234,567");
    }
}
