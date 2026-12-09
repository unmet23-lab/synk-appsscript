//! 버전 비교. 생태계별로 규칙을 나눈다.
//! - SemVer(npm·crates.io·Go 등): 사전 릴리스 식별자는 숫자면 수로, 아니면 ASCII 사전순(`alpha10` < `alpha2`).
//! - PEP 440(PyPI): epoch(기본 0)를 가장 앞 비교 키로 두고, pre·post·dev 단계를 따로 보존한다.
use regex::Regex;
use std::cmp::Ordering;
use std::sync::OnceLock;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Scheme {
    SemVer,
    Pep440,
}

/// OSV 생태계 이름으로 비교 규칙을 고른다.
pub fn scheme_for(ecosystem: &str) -> Scheme {
    if ecosystem.eq_ignore_ascii_case("PyPI") {
        Scheme::Pep440
    } else {
        Scheme::SemVer
    }
}

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
enum Ident {
    Num(u64),
    Text(String),
}

fn cmp_release(a: &[u64], b: &[u64]) -> Ordering {
    let n = a.len().max(b.len());
    for i in 0..n {
        let x = a.get(i).copied().unwrap_or(0);
        let y = b.get(i).copied().unwrap_or(0);
        match x.cmp(&y) {
            Ordering::Equal => {}
            o => return o,
        }
    }
    Ordering::Equal
}

fn num(s: &str) -> u64 {
    // 넘치면 가장 큰 값으로 둔다(0으로 두면 아주 큰 버전이 취약 범위 안으로 잘못 들어온다).
    s.parse().unwrap_or(u64::MAX)
}

fn leading_release(v: &str) -> (Vec<u64>, &str) {
    let i = v.find(|c: char| !(c.is_ascii_digit() || c == '.')).unwrap_or(v.len());
    let release = v[..i].split('.').filter(|p| !p.is_empty()).map(num).collect();
    (release, &v[i..])
}

// ---------- SemVer ----------

#[derive(Debug, PartialEq, Eq)]
struct SemVer {
    release: Vec<u64>,
    /// 비어 있으면 정식.
    pre: Vec<Ident>,
}

fn semver_parse(v: &str) -> SemVer {
    let v = v.trim();
    let v = v.strip_prefix('v').or_else(|| v.strip_prefix('V')).unwrap_or(v);
    // 빌드 메타(+...)는 비교에서 뺀다(Go `+incompatible` 포함).
    let v = v.split('+').next().unwrap_or("");
    let (release, rest) = leading_release(v);
    let rest = rest.strip_prefix(['-', '.']).unwrap_or(rest);
    let pre = if rest.is_empty() {
        Vec::new()
    } else {
        rest.split('.')
            .map(|p| {
                if !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit()) {
                    Ident::Num(num(p))
                } else {
                    Ident::Text(p.to_string())
                }
            })
            .collect()
    };
    SemVer { release, pre }
}

fn semver_cmp(a: &str, b: &str) -> Ordering {
    let (a, b) = (semver_parse(a), semver_parse(b));
    match cmp_release(&a.release, &b.release) {
        Ordering::Equal => {}
        o => return o,
    }
    match (a.pre.is_empty(), b.pre.is_empty()) {
        (true, true) => Ordering::Equal,
        (true, false) => Ordering::Greater,
        (false, true) => Ordering::Less,
        // 숫자 식별자 < 글자 식별자, 글자끼리는 ASCII 사전순, 앞이 모두 같으면 짧은 쪽이 앞.
        (false, false) => a.pre.cmp(&b.pre),
    }
}

// ---------- PEP 440 ----------

/// pre 단계 비교 키. 선언 순서가 곧 크기 순서다.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
enum PreKey {
    /// pre·post 없이 dev만 있는 버전(`1.0.dev1`)은 모든 사전 릴리스보다 앞.
    DevOnly,
    /// PEP 440 형식이 아닌 꼬리(`1.0.0-review.1`). 정식보다 앞인 사전 릴리스로 보수적으로 다룬다.
    Unknown(Vec<Ident>),
    /// a=0, b=1, rc=2.
    Stage(u8, u64),
    /// 사전 릴리스 없음.
    Final,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct Pep440 {
    epoch: u64,
    release: Vec<u64>,
    pre: PreKey,
    /// None < Some(n): post 없는 쪽이 앞.
    post: Option<u64>,
    /// dev가 있으면 없는 쪽보다 앞.
    dev: Option<u64>,
}

fn pep440_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        // packaging.version.VERSION_PATTERN 그대로(소문자 입력 전제). 단계 낱말 뒤에는 아무것도 없거나 숫자만 온다.
        Regex::new(
            r"^v?(?:(?P<epoch>[0-9]+)!)?(?P<release>[0-9]+(?:\.[0-9]+)*)(?:[-_.]?(?P<pre_l>alpha|a|beta|b|preview|pre|c|rc)[-_.]?(?P<pre_n>[0-9]+)?)?(?:-(?P<post_n1>[0-9]+)|[-_.]?(?P<post_l>post|rev|r)[-_.]?(?P<post_n2>[0-9]+)?)?(?:[-_.]?(?P<dev_l>dev)[-_.]?(?P<dev_n>[0-9]+)?)?(?:\+[a-z0-9]+(?:[-_.][a-z0-9]+)*)?$",
        )
        .expect("pep440 regex")
    })
}

fn pep440_parse(v: &str) -> Pep440 {
    let s = v.trim().to_ascii_lowercase();
    if let Some(c) = pep440_re().captures(&s) {
        let n = |name: &str| c.name(name).map(|m| num(m.as_str()));
        let epoch = n("epoch").unwrap_or(0);
        let release = c["release"].split('.').map(num).collect();
        let post = if c.name("post_n1").is_some() {
            n("post_n1")
        } else if c.name("post_l").is_some() {
            Some(n("post_n2").unwrap_or(0))
        } else {
            None
        };
        let dev = c.name("dev_l").map(|_| n("dev_n").unwrap_or(0));
        let pre = match c.name("pre_l").map(|m| m.as_str()) {
            Some(l) => {
                let stage = match l {
                    "a" | "alpha" => 0,
                    "b" | "beta" => 1,
                    _ => 2, // c, rc, pre, preview
                };
                PreKey::Stage(stage, n("pre_n").unwrap_or(0))
            }
            None if post.is_none() && dev.is_some() => PreKey::DevOnly,
            None => PreKey::Final,
        };
        return Pep440 { epoch, release, pre, post, dev };
    }
    // 형식 밖 문자열: epoch와 앞쪽 release는 살리고 나머지는 알 수 없는 사전 릴리스로 본다.
    let s = s.strip_prefix('v').unwrap_or(&s);
    let s = s.split('+').next().unwrap_or("");
    let (epoch, s) = match s.split_once('!') {
        Some((e, r)) if !e.is_empty() && e.bytes().all(|b| b.is_ascii_digit()) => (num(e), r),
        _ => (0, s),
    };
    let (release, rest) = leading_release(s);
    let mut ids = Vec::new();
    for part in rest.split(['.', '-', '_']).filter(|p| !p.is_empty()) {
        // 글자·숫자 경계에서 나눈다(`review1` → review, 1).
        let mut cur = String::new();
        let mut cur_digit = false;
        for ch in part.chars() {
            let d = ch.is_ascii_digit();
            if !cur.is_empty() && d != cur_digit {
                ids.push(if cur_digit { Ident::Num(num(&cur)) } else { Ident::Text(std::mem::take(&mut cur)) });
                cur.clear();
            }
            cur_digit = d;
            cur.push(ch);
        }
        if !cur.is_empty() {
            ids.push(if cur_digit { Ident::Num(num(&cur)) } else { Ident::Text(cur) });
        }
    }
    let pre = if ids.is_empty() { PreKey::Final } else { PreKey::Unknown(ids) };
    Pep440 { epoch, release, pre, post: None, dev: None }
}

fn pep440_cmp(a: &str, b: &str) -> Ordering {
    let (a, b) = (pep440_parse(a), pep440_parse(b));
    a.epoch
        .cmp(&b.epoch)
        .then_with(|| cmp_release(&a.release, &b.release))
        .then_with(|| a.pre.cmp(&b.pre))
        .then_with(|| a.post.cmp(&b.post))
        .then_with(|| match (a.dev, b.dev) {
            (None, None) => Ordering::Equal,
            (None, Some(_)) => Ordering::Greater,
            (Some(_), None) => Ordering::Less,
            (Some(x), Some(y)) => x.cmp(&y),
        })
}

// ---------- 공개 API ----------

pub fn compare_with(scheme: Scheme, a: &str, b: &str) -> Ordering {
    match scheme {
        Scheme::SemVer => semver_cmp(a, b),
        Scheme::Pep440 => pep440_cmp(a, b),
    }
}

/// SemVer 규칙 비교(생태계를 모를 때의 기본값).
pub fn compare(a: &str, b: &str) -> Ordering {
    compare_with(Scheme::SemVer, a, b)
}

/// `[introduced, fixed)` 범위 안인지. introduced가 "0"이거나 비어 있으면 처음부터.
pub fn in_range_with(scheme: Scheme, v: &str, introduced: Option<&str>, fixed: Option<&str>) -> bool {
    if let Some(i) = introduced {
        if !i.is_empty() && i != "0" && compare_with(scheme, v, i) == Ordering::Less {
            return false;
        }
    }
    if let Some(f) = fixed {
        if !f.is_empty() && compare_with(scheme, v, f) != Ordering::Less {
            return false;
        }
    }
    true
}

pub fn in_range(v: &str, introduced: Option<&str>, fixed: Option<&str>) -> bool {
    in_range_with(Scheme::SemVer, v, introduced, fixed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use Ordering::*;

    fn py(a: &str, b: &str) -> Ordering {
        compare_with(Scheme::Pep440, a, b)
    }

    #[test]
    fn semver_orderings() {
        assert_eq!(compare("4.17.20", "4.17.21"), Less);
        assert_eq!(compare("v0.3.7", "0.3.8"), Less);
        assert_eq!(compare("1.0.0-alpha", "1.0.0"), Less);
        assert_eq!(compare("1.0.0-alpha.1", "1.0.0-alpha.beta"), Less);
        assert_eq!(compare("1.0.0-beta.2", "1.0.0-beta.11"), Less);
        assert_eq!(compare("1.0.0-rc.1", "1.0.0"), Less);
        assert_eq!(compare("2.31.0", "2.31"), Equal);
        assert_eq!(compare("v0.0.0-20200101-abcdef", "v0.3.0"), Less);
        assert_eq!(compare("1.0.0+build.5", "1.0.0"), Equal);
        assert_eq!(compare("v2.0.0+incompatible", "v2.0.1"), Less);
    }

    #[test]
    fn semver_spec_precedence_chain() {
        // semver.org 11절 예시 순서.
        let chain = ["1.0.0-alpha", "1.0.0-alpha.1", "1.0.0-alpha.beta", "1.0.0-beta", "1.0.0-beta.2", "1.0.0-beta.11", "1.0.0-rc.1", "1.0.0"];
        for w in chain.windows(2) {
            assert_eq!(compare(w[0], w[1]), Less, "{} < {}", w[0], w[1]);
            assert_eq!(compare(w[1], w[0]), Greater);
        }
    }

    #[test]
    fn semver_non_numeric_identifiers_are_lexical() {
        assert_eq!(compare("1.0.0-alpha10", "1.0.0-alpha2"), Less);
        assert_eq!(compare("1.0.0-rc10", "1.0.0-rc9"), Less);
        // 숫자 식별자는 글자 식별자보다 앞.
        assert_eq!(compare("1.0.0-1", "1.0.0-a"), Less);
        // review는 post가 아니다: 정식보다 앞인 사전 릴리스.
        assert_eq!(compare("1.0.0-review.1", "1.0.0"), Less);
        assert_eq!(compare("1.0.0-review.1", "0.9.9"), Greater);
    }

    #[test]
    fn pep440_basic() {
        assert_eq!(py("1.0rc1", "1.0"), Less);
        assert_eq!(py("1.0a1", "1.0b1"), Less);
        assert_eq!(py("1.0b2", "1.0rc1"), Less);
        assert_eq!(py("1.0.post1", "1.0"), Greater);
        assert_eq!(py("1.0.dev1", "1.0a1"), Less);
        assert_eq!(py("1.0-1", "1.0.post1"), Equal);
        assert_eq!(py("1.0.0", "1.0"), Equal);
        assert_eq!(py("1.0a10", "1.0a2"), Greater, "PEP 440 단계 번호는 수 비교");
        assert_eq!(py("1.0+local.1", "1.0"), Equal);
        assert_eq!(py("V1.0", "1.0"), Equal);
        assert_eq!(py("1.0.ALPHA1", "1.0a1"), Equal);
        assert_eq!(py("1.0c1", "1.0rc1"), Equal);
        assert_eq!(py("1.0.post", "1.0.post0"), Equal);
    }

    #[test]
    fn pep440_epoch_is_top_key() {
        assert_eq!(py("1!0.1", "2.0"), Greater);
        assert_eq!(py("1!1.0", "2!0.1"), Less);
        assert_eq!(py("0!1.0", "1.0"), Equal);
        assert!(!in_range_with(Scheme::Pep440, "1!1.0", Some("0"), Some("2.0")));
        assert!(in_range_with(Scheme::Pep440, "1.5", Some("0"), Some("2.0")));
    }

    #[test]
    fn pep440_full_spec_order() {
        // PEP 440 요약 예시 순서.
        let chain = [
            "1.0.dev456", "1.0a1", "1.0a2.dev456", "1.0a12.dev456", "1.0a12", "1.0b1.dev456", "1.0b2", "1.0b2.post345.dev456",
            "1.0b2.post345", "1.0rc1.dev456", "1.0rc1", "1.0", "1.0+abc.5", "1.0.post456.dev34", "1.0.post456", "1.1.dev1",
        ];
        for w in chain.windows(2) {
            let o = py(w[0], w[1]);
            assert!(o == Less || (w[1].contains('+') && o == Equal), "{} < {} 이어야 하는데 {o:?}", w[0], w[1]);
        }
    }

    #[test]
    fn pep440_stage_words_need_digits_or_nothing() {
        // review는 rev(post)가 아니다.
        assert_eq!(py("1.0.0-review.1", "1.0.0"), Less);
        assert_eq!(py("1.0.0-review.1", "1.0.0.post1"), Less);
        assert_eq!(py("1.0.devel", "1.0"), Less);
        assert_eq!(py("1.0.postfix", "1.0"), Less);
        // dev와 pre·post가 함께 있으면 각각 보존된다.
        assert_eq!(py("1.0a1.dev1", "1.0a1"), Less);
        assert_eq!(py("1.0.post1.dev2", "1.0.post1"), Less);
        assert_eq!(py("1.0.post1.dev2", "1.0"), Greater);
        assert_eq!(py("1.0.dev1", "1.0.dev2"), Less);
    }

    #[test]
    fn ranges_per_scheme() {
        assert!(in_range("4.17.20", Some("0"), Some("4.17.21")));
        assert!(!in_range("4.17.21", Some("0"), Some("4.17.21")));
        assert!(!in_range("0.9", Some("1.0.0"), Some("1.2.6")));
        assert!(in_range("1.2.5", Some("1.0.0"), Some("1.2.6")));
        assert!(in_range_with(Scheme::Pep440, "2.0rc1", Some("0"), Some("2.0")));
        assert!(!in_range_with(Scheme::Pep440, "2.0.post1", Some("0"), Some("2.0")));
        assert_eq!(scheme_for("PyPI"), Scheme::Pep440);
        assert_eq!(scheme_for("npm"), Scheme::SemVer);
        assert_eq!(scheme_for("Go"), Scheme::SemVer);
    }

    #[test]
    fn huge_numbers_do_not_wrap_to_zero() {
        assert_eq!(compare("99999999999999999999999.0", "1.0"), Greater);
        assert_eq!(py("99999999999999999999999.0", "1.0"), Greater);
    }
}
