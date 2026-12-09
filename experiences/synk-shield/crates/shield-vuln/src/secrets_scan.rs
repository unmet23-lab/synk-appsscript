//! 폴더·설정 파일 비밀키 스캔(Gitleaks MIT 규칙 체계 + Wave A 비오탐 가드). 결과에 원문 0바이트.
use crate::fsutil;
use serde_json::{json, Value};
use shield_pii::secrets;
use std::path::Path;

pub const SKIP_DIRS: &[&str] = &["node_modules", ".git", "target", ".venv", "__pycache__", ".hg", ".svn"];
pub const MAX_FILE_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Default, Debug)]
pub struct Stats {
    /// 글로 읽어 비밀키를 찾아본 파일 수.
    pub files: usize,
    /// 실제로 열어 본 파일 수(이진 · 읽기 실패 포함). `maxFiles` 한도는 이 수로 센다.
    pub opened: usize,
    pub binary: usize,
    pub too_large: usize,
    /// 파일·폴더를 열지 못했거나, 폴더 항목·파일 종류를 읽지 못한 수.
    pub unreadable: usize,
    pub links_skipped: usize,
    /// 클라우드 온라인 전용이라 내려받지 않고 건너뛴 파일 · 폴더 수.
    pub cloud_only: usize,
    /// 파일 수 한도에 닿아 나머지를 보지 못했다.
    pub truncated: bool,
}

impl Stats {
    /// 확인하지 못한 항목 수. 파일 수 한도로 잘렸으면 1을 더한다(남은 수는 알 수 없음).
    pub fn unverified(&self) -> usize {
        self.too_large + self.unreadable + self.links_skipped + self.cloud_only + usize::from(self.truncated)
    }

    pub fn complete(&self) -> bool {
        self.unverified() == 0
    }
}

/// 알려진 문서용 예시 값(공식 문서에 실린 그대로)과 자리표시 낱말.
/// 주변 주석의 낱말(`sample`, `example` 등)만으로는 숨기지 않는다. 값 자체가 예시일 때만 뺀다.
/// 앞·뒤 두 조각으로 나눠 두어 소스에 통짜 값이 남지 않게 한다(비교는 이어 붙인 값과 정확히 같을 때만).
const KNOWN_EXAMPLE_VALUES: &[(&str, &str)] = &[
    ("AKIA", "IOSFODNN7EXAMPLE"),
    ("wJalrXUtnFEMI/", "K7MDENG/bPxRfiCYEXAMPLEKEY"),
    ("AKIA", "I44QH8DHBEXAMPLE"),
    ("je7MtGbClwBF/", "2Zp9Utk/h3yCo8nvbEXAMPLEKEY"),
];

/// 같은 줄에 적은 명시적 예외 표시(Gitleaks 관례 포함).
const ALLOW_MARKERS: &[&str] = &["gitleaks:allow", "synk-shield:allow"];

/// 값 자체가 문서용 예시나 테스트 자리표시인지(예: AWS 문서의 `AKIA...EXAMPLE`).
fn fixture_value(v: &str) -> bool {
    if KNOWN_EXAMPLE_VALUES.iter().any(|(a, b)| v.len() == a.len() + b.len() && v.starts_with(a) && v.ends_with(b)) {
        return true;
    }
    let l = v.to_ascii_lowercase();
    ["example", "xxxxxx", "placeholder", "your_", "your-", "redacted", "0000000000000000"].iter().any(|w| l.contains(w))
}

fn explicit_allow(line: &str) -> bool {
    let l = line.to_ascii_lowercase();
    ALLOW_MARKERS.iter().any(|m| l.contains(m))
}

pub fn scan_text(text: &str, file: &str, rows: &mut Vec<Value>) {
    let line_starts: Vec<usize> = std::iter::once(0).chain(text.match_indices('\n').map(|(i, _)| i + 1)).collect();
    for h in secrets::find(text) {
        let v = &text[h.start..h.end];
        let line_no = line_starts.partition_point(|&s| s <= h.start);
        let ls = line_starts[line_no - 1];
        let le = text[ls..].find('\n').map(|i| ls + i).unwrap_or(text.len());
        // 개인 키 블록은 머리 줄·Comment·Base64 본문까지 넓은 자리라 우연한 부분 문자열(`example` 등)로 면제하지 않는다.
        let fixture = h.rule != "private-key" && fixture_value(v);
        if fixture || explicit_allow(&text[ls..le]) {
            continue;
        }
        rows.push(json!({
            "code": "SECRET_EXPOSED",
            "severity": "danger",
            "rule": h.rule,
            "label": h.label,
            "file": file,
            "line": line_no,
            "preview": secrets::mask_preview(v),
        }));
    }
}

fn scan_file(path: &Path, display: &str, rows: &mut Vec<Value>, st: &mut Stats, max_bytes: u64) {
    if fsutil::cloud_only(path) {
        st.cloud_only += 1;
        return;
    }
    let meta = match std::fs::symlink_metadata(path) {
        Ok(m) => m,
        Err(_) => {
            st.unreadable += 1;
            return;
        }
    };
    if fsutil::is_link(&meta.file_type()) {
        st.links_skipped += 1;
        return;
    }
    if meta.len() > max_bytes {
        st.too_large += 1;
        return;
    }
    // 열어 둔 사이에 커져도 한도 + 1바이트까지만 읽는다.
    st.opened += 1;
    let bytes = match fsutil::read_limited(path, max_bytes) {
        Ok(b) => b,
        Err(fsutil::ReadError::TooLarge) => {
            st.too_large += 1;
            return;
        }
        Err(fsutil::ReadError::Unavailable) => {
            st.unreadable += 1;
            return;
        }
        Err(fsutil::ReadError::CloudOnly) => {
            st.cloud_only += 1;
            return;
        }
    };
    // UTF-16 · UTF-32 BOM을 먼저 풀고 나서 이진 여부를 판정한다(두 인코딩의 글은 NUL 바이트가 많다).
    let Some(text) = fsutil::decode_text(&bytes) else {
        st.binary += 1;
        return;
    };
    st.files += 1;
    scan_text(&text, display, rows);
}

pub fn scan_path(root: &Path, max_files: usize, max_bytes: u64) -> (Vec<Value>, Stats) {
    let mut rows = Vec::new();
    let mut st = Stats::default();
    let meta = match std::fs::symlink_metadata(root) {
        Ok(m) => m,
        Err(_) => {
            st.unreadable += 1;
            return (rows, st);
        }
    };
    // 입력 경로 자체가 링크·정션이면 따라가지 않고 멈춘다.
    if fsutil::is_link(&meta.file_type()) {
        st.links_skipped += 1;
        return (rows, st);
    }
    if meta.is_file() {
        let name = root.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
        if max_files == 0 {
            st.truncated = true;
            return (rows, st);
        }
        scan_file(root, &name, &mut rows, &mut st, max_bytes);
        return (rows, st);
    }
    if !meta.is_dir() {
        st.unreadable += 1;
        return (rows, st);
    }
    let mut stack = vec![(root.to_path_buf(), String::new())];
    while let Some((dir, rel)) = stack.pop() {
        // 온라인 전용 폴더는 목록을 읽는 것만으로도 내려받기가 일어날 수 있어 들어가지 않는다.
        if fsutil::cloud_only(&dir) {
            st.cloud_only += 1;
            continue;
        }
        let Ok(rd) = std::fs::read_dir(&dir) else {
            st.unreadable += 1;
            continue;
        };
        let mut ents = Vec::new();
        for e in rd {
            match e {
                Ok(e) => ents.push(e),
                Err(_) => st.unreadable += 1,
            }
        }
        ents.sort_by_key(|e| e.file_name());
        for e in ents {
            let name = e.file_name().to_string_lossy().into_owned();
            let disp = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
            let Ok(ft) = e.file_type() else {
                st.unreadable += 1;
                continue;
            };
            // 심볼릭 링크·정션은 따라가지 않는다(확인하지 못함으로 셈).
            if fsutil::is_link(&ft) {
                st.links_skipped += 1;
                continue;
            }
            if ft.is_dir() {
                if !SKIP_DIRS.contains(&name.as_str()) {
                    stack.push((e.path(), disp));
                }
                continue;
            }
            if st.opened >= max_files {
                st.truncated = true;
                return (rows, st);
            }
            scan_file(&e.path(), &disp, &mut rows, &mut st, max_bytes);
        }
    }
    (rows, st)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn key() -> String {
        format!("ghp_{}", "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8")
    }

    fn tmpdir(tag: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("shield-vuln-ss-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn guards_and_hits() {
        let mut rows = Vec::new();
        let key = key();
        let text = format!("plan: sk-telecom-2025\n<link rel=\"mask-icon\">\n- task-list\nAWS={}IOSFODNN7EXAMPLE\ntoken = \"{key}\"\n", "AKIA");
        scan_text(&text, "a.env", &mut rows);
        assert_eq!(rows.len(), 1, "{rows:?}");
        assert_eq!(rows[0]["line"], 5);
        let s = serde_json::to_string(&rows).unwrap();
        assert!(!s.contains(&key), "raw secret leaked");
    }

    #[test]
    fn sample_comment_does_not_hide_real_key() {
        let key = key();
        for line in [
            format!("# example: {key}"),
            format!("// sample token {key}"),
            format!("# 예시: {key}"),
            format!("<!-- placeholder --> {key}"),
        ] {
            let mut rows = Vec::new();
            scan_text(&line, "a", &mut rows);
            assert_eq!(rows.len(), 1, "{line}");
        }
        // 주석이 윗줄에 있어도 숨기지 않는다.
        let mut rows = Vec::new();
        scan_text(&format!("# sample below\nTOKEN={key}\n"), "a", &mut rows);
        assert_eq!(rows.len(), 1);
    }

    #[test]
    fn explicit_allow_and_known_examples_excluded() {
        let key = key();
        let mut rows = Vec::new();
        scan_text(&format!("TOKEN={key} # gitleaks:allow\nT2={key} // synk-shield:allow\n"), "a", &mut rows);
        assert!(rows.is_empty(), "{rows:?}");
        let ex = format!("aws_secret_access_key = {}K7MDENG/bPxRfiCYEXAMPLEKEY\nid={}IOSFODNN7EXAMPLE\n", "wJalrXUtnFEMI/", "AKIA");
        scan_text(&ex, "a", &mut rows);
        assert!(rows.is_empty(), "{rows:?}");
    }

    #[test]
    fn private_key_block_not_exempted_by_substring() {
        let begin = format!("-----BEG{} RSA PRIV{} KEY-----", "IN", "ATE");
        let end = format!("-----EN{} RSA PRIV{} KEY-----", "D", "ATE");
        let body = "MIIEowIBAAKCAQEAyZx3mN8pQ2rT5vW7yB9cD1eF3gH5iJ7kL9mN1oP3qR5sT7u";
        // 머리 줄 Comment에 example, 본문 안에 우연한 부분 문자열(Example·0이 16개)이 있어도 실제 키는 잡는다.
        for extra in ["Comment: user@example.com", "Comment: \"placeholder\"", "Comment: x"] {
            let text = format!("{begin}\n{extra}\n{body}\nAbExampleQ0000000000000000Zz9\n{end}\n");
            let mut rows = Vec::new();
            scan_text(&text, "id_rsa", &mut rows);
            assert_eq!(rows.len(), 1, "{extra}: {rows:?}");
            assert_eq!(rows[0]["rule"], "private-key");
            assert!(!serde_json::to_string(&rows).unwrap().contains(body));
        }
        // 명시적 허용 표시는 그대로 존중한다.
        let mut rows = Vec::new();
        scan_text(&format!("{begin} # gitleaks:allow\n{body}\n{end}\n"), "a", &mut rows);
        assert!(rows.is_empty(), "{rows:?}");
    }

    #[test]
    fn utf16_files_scanned_not_binary() {
        let d = tmpdir("u16");
        let key = key();
        let body = format!("token = \"{key}\"\n");
        let le: Vec<u8> = [0xFF, 0xFE].into_iter().chain(body.encode_utf16().flat_map(|u| u.to_le_bytes())).collect();
        let be: Vec<u8> = [0xFE, 0xFF].into_iter().chain(body.encode_utf16().flat_map(|u| u.to_be_bytes())).collect();
        let le32: Vec<u8> = [0xFF, 0xFE, 0, 0].into_iter().chain(body.chars().flat_map(|c| (c as u32).to_le_bytes())).collect();
        let be32: Vec<u8> = [0, 0, 0xFE, 0xFF].into_iter().chain(body.chars().flat_map(|c| (c as u32).to_be_bytes())).collect();
        std::fs::write(d.join("le32.env"), le32).unwrap();
        std::fs::write(d.join("be32.env"), be32).unwrap();
        std::fs::write(d.join("le.env"), le).unwrap();
        std::fs::write(d.join("be.env"), be).unwrap();
        std::fs::write(d.join("bin.dat"), [1u8, 0, 2, 0, 3]).unwrap();
        let (rows, st) = scan_path(&d, 100, MAX_FILE_BYTES);
        assert_eq!(rows.len(), 4, "{rows:?}");
        assert_eq!(st.files, 4);
        assert_eq!((st.binary, st.opened), (1, 5));
        assert!(st.complete());
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn truncation_counts_as_unverified() {
        let d = tmpdir("trunc");
        for i in 0..3 {
            std::fs::write(d.join(format!("f{i}.txt")), "hello").unwrap();
        }
        let (_, st) = scan_path(&d, 2, MAX_FILE_BYTES);
        assert!(st.truncated);
        assert_eq!(st.unverified(), 1);
        assert!(!st.complete());
        let (_, st) = scan_path(&d.join("f0.txt"), 0, MAX_FILE_BYTES);
        assert!(st.truncated);
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn max_files_counts_binary_files() {
        let d = tmpdir("binmax");
        for i in 0..4 {
            std::fs::write(d.join(format!("b{i}.bin")), [0u8, 1, 2]).unwrap();
        }
        std::fs::write(d.join("z.env"), "x").unwrap();
        let (_, st) = scan_path(&d, 3, MAX_FILE_BYTES);
        assert_eq!((st.opened, st.binary, st.files), (3, 3, 0));
        assert!(st.truncated && !st.complete());
        let (_, st) = scan_path(&d, 5, MAX_FILE_BYTES);
        assert_eq!((st.opened, st.truncated), (5, false));
        let _ = std::fs::remove_dir_all(&d);
    }

    #[cfg(windows)]
    #[test]
    fn cloud_only_entries_are_unverified_not_opened() {
        let d = tmpdir("cloud");
        std::fs::create_dir_all(d.join("dir")).unwrap();
        std::fs::write(d.join("dir").join("in.env"), format!("T={}\n", key())).unwrap();
        std::fs::write(d.join(".env"), format!("T={}\n", key())).unwrap();
        fsutil::tests::mark_cloud_only(&d.join(".env"));
        fsutil::tests::mark_cloud_only(&d.join("dir"));
        let (rows, st) = scan_path(&d, 100, MAX_FILE_BYTES);
        assert!(rows.is_empty(), "{rows:?}");
        assert_eq!((st.cloud_only, st.opened), (2, 0));
        assert!(!st.complete());
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn too_large_and_missing_are_unverified() {
        let d = tmpdir("big");
        std::fs::write(d.join("big.txt"), vec![b'a'; 64]).unwrap();
        let (_, st) = scan_path(&d, 100, 10);
        assert_eq!(st.too_large, 1);
        assert_eq!(st.unverified(), 1);
        let (_, st) = scan_path(&d.join("nope"), 100, 10);
        assert_eq!(st.unreadable, 1);
        assert!(!st.complete());
        let _ = std::fs::remove_dir_all(&d);
    }

    #[cfg(windows)]
    fn make_dir_link(target: &Path, link: &Path) -> bool {
        std::os::windows::fs::symlink_dir(target, link).is_ok()
    }

    #[cfg(unix)]
    fn make_dir_link(target: &Path, link: &Path) -> bool {
        std::os::unix::fs::symlink(target, link).is_ok()
    }

    #[test]
    fn root_link_is_not_followed() {
        let d = tmpdir("rootlink");
        let real = d.join("real");
        std::fs::create_dir_all(&real).unwrap();
        std::fs::write(real.join("a.env"), format!("token = \"{}\"\n", key())).unwrap();
        let link = d.join("link");
        if !make_dir_link(&real, &link) {
            // 링크 생성 권한이 없는 환경(Windows 개발자 모드 꺼짐)에서는 건너뛴다.
            let _ = std::fs::remove_dir_all(&d);
            return;
        }
        let (rows, st) = scan_path(&link, 100, MAX_FILE_BYTES);
        assert!(rows.is_empty());
        assert_eq!(st.links_skipped, 1);
        assert!(!st.complete());
        // 폴더 안 링크도 따라가지 않는다.
        let (rows, st) = scan_path(&d, 100, MAX_FILE_BYTES);
        assert_eq!(rows.len(), 1);
        assert_eq!(st.links_skipped, 1);
        let _ = std::fs::remove_dir_all(&d);
    }
}
