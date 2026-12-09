//! 파일 시스템 공용 도우미: 링크·정션 판정, 크기 제한 스트리밍 읽기, 글자 인코딩 판별, 범위 안 상대 경로 정규화.
use std::fs::{File, FileType};
use std::io::Read;
use std::path::{Component, Path, PathBuf};

/// lockfile·go.work가 가리키는 go.mod·requirements 포함 파일의 최대 크기.
pub const MAX_LOCKFILE_BYTES: u64 = 32 * 1024 * 1024;

/// 심볼릭 링크·정션인지. Windows에서 `is_symlink`는 name-surrogate reparse point(심볼릭 링크와 정션 모두)를 참으로 본다.
pub fn is_link(ft: &FileType) -> bool {
    ft.is_symlink()
}

/// 경로 자체(마지막 성분)가 링크·정션인지. 메타데이터를 못 읽으면 `Err`.
pub fn path_is_link(p: &Path) -> std::io::Result<bool> {
    std::fs::symlink_metadata(p).map(|m| is_link(&m.file_type()))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReadError {
    /// 한도보다 크다(한도 + 1바이트까지만 읽고 멈춘다).
    TooLarge,
    /// 열거나 읽지 못했다.
    Unavailable,
    /// 클라우드 온라인 전용 자리표시라 열지 않았다(열면 내려받기가 일어난다).
    CloudOnly,
}

impl ReadError {
    pub fn code(self) -> &'static str {
        match self {
            ReadError::TooLarge => "SIZE_LIMIT",
            ReadError::Unavailable => "ACCESS_UNAVAILABLE",
            ReadError::CloudOnly => "ONEDRIVE_PLACEHOLDER",
        }
    }
}

/// 클라우드 온라인 전용 자리표시(OFFLINE · RECALL_ON_OPEN · RECALL_ON_DATA_ACCESS)인지. 핸들을 열지 않고 폴더 항목 정보로만 본다.
#[cfg(windows)]
pub fn cloud_only(path: &Path) -> bool {
    use shield_core::pathsafe;
    pathsafe::entry_info(path).is_some_and(|i| pathsafe::is_placeholder(i.attrs))
}

#[cfg(not(windows))]
pub fn cloud_only(_path: &Path) -> bool {
    false
}

/// 최대 `limit + 1`바이트만 스트리밍으로 읽는다. 파일 전체를 메모리에 올리지 않고 크기 초과를 판정한다.
/// 클라우드 자리표시는 열기 전에 [`ReadError::CloudOnly`]로 멈춘다(검사가 내려받기를 일으키지 않게).
pub fn read_limited(path: &Path, limit: u64) -> Result<Vec<u8>, ReadError> {
    if cloud_only(path) {
        return Err(ReadError::CloudOnly);
    }
    let f = File::open(path).map_err(|_| ReadError::Unavailable)?;
    read_limited_from(f, limit)
}

pub fn read_limited_from<R: Read>(r: R, limit: u64) -> Result<Vec<u8>, ReadError> {
    let mut buf = Vec::new();
    r.take(limit.saturating_add(1)).read_to_end(&mut buf).map_err(|_| ReadError::Unavailable)?;
    if buf.len() as u64 > limit {
        return Err(ReadError::TooLarge);
    }
    Ok(buf)
}

fn utf16(body: &[u8], le: bool) -> String {
    let units: Vec<u16> = body
        .as_chunks::<2>()
        .0
        .iter()
        .map(|c| if le { u16::from_le_bytes(*c) } else { u16::from_be_bytes(*c) })
        .collect();
    String::from_utf16_lossy(&units)
}

/// 글자가 될 수 없는 값과 4바이트가 안 되는 꼬리는 U+FFFD로 둔다(한 글자가 깨졌다고 나머지를 안 보지 않는다).
fn utf32(body: &[u8], le: bool) -> String {
    let (units, tail) = body.as_chunks::<4>();
    let mut s: String = units.iter().map(|c| char::from_u32(if le { u32::from_le_bytes(*c) } else { u32::from_be_bytes(*c) }).unwrap_or('\u{FFFD}')).collect();
    if !tail.is_empty() {
        s.push('\u{FFFD}');
    }
    s
}

/// 바이트를 글로 바꾼다. UTF-32 · UTF-16 LE/BE BOM을 먼저 알아보고 풀며(이진 판정보다 앞), UTF-8 BOM은 떼어낸다.
/// BOM 없는 글에 NUL 바이트가 있으면 이진으로 보고 `None`.
pub fn decode_text(bytes: &[u8]) -> Option<String> {
    // UTF-32 LE BOM은 UTF-16 LE BOM으로 시작하므로 먼저 본다.
    if let Some(rest) = bytes.strip_prefix(&[0xFF, 0xFE, 0x00, 0x00]) {
        return Some(utf32(rest, true));
    }
    if let Some(rest) = bytes.strip_prefix(&[0x00, 0x00, 0xFE, 0xFF]) {
        return Some(utf32(rest, false));
    }
    if let Some(rest) = bytes.strip_prefix(&[0xFF, 0xFE]) {
        return Some(utf16(rest, true));
    }
    if let Some(rest) = bytes.strip_prefix(&[0xFE, 0xFF]) {
        return Some(utf16(rest, false));
    }
    let b = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    if b.contains(&0) {
        return None;
    }
    Some(String::from_utf8_lossy(b).into_owned())
}

/// 범위 기준 상대 디렉터리 `base`(성분 목록)에 상대 경로 `rel`을 붙여 정규화한다.
/// 절대 경로·루트·드라이브·UNC(`Prefix`/`RootDir`)와 `:` 포함 성분은 거부한다.
/// `allow_parent`가 거짓이면 `..`를 모두 거부하고, 참이면 범위 위로 올라가지 않는 `..`만 허용한다.
pub fn join_rel(base: &[String], rel: &str, allow_parent: bool) -> Result<Vec<String>, &'static str> {
    let rel = rel.trim();
    if rel.is_empty() {
        return Err("EMPTY_PATH");
    }
    // 두 구분자를 모두 받는다(Unix에서도 `\`를 경로 구분으로 본다).
    let unified = rel.replace('\\', "/");
    if unified.starts_with('/') {
        return Err("ABSOLUTE_PATH");
    }
    let mut out: Vec<String> = base.to_vec();
    for c in Path::new(&unified).components() {
        match c {
            Component::Prefix(_) | Component::RootDir => return Err("ABSOLUTE_PATH"),
            Component::CurDir => {}
            Component::ParentDir => {
                if !allow_parent {
                    return Err("PARENT_TRAVERSAL");
                }
                if out.pop().is_none() {
                    return Err("OUT_OF_SCOPE");
                }
            }
            Component::Normal(s) => {
                let s = s.to_str().ok_or("NON_UTF8_PATH")?;
                if s.contains(':') {
                    return Err("ABSOLUTE_PATH");
                }
                out.push(s.to_string());
            }
        }
    }
    Ok(out)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WalkError {
    /// 경로 중간이나 끝이 링크·정션이다.
    Link,
    /// 경로 성분의 메타데이터를 읽지 못했다(없음 포함). 중간 폴더가 클라우드 자리표시여서 내려가지 않은 경우도 여기다.
    Unavailable,
}

/// `scope`에서 성분을 하나씩 내려가며 어느 것도 링크·정션이 아님을 확인하고 전체 경로를 돌려준다.
pub fn resolve_no_links(scope: &Path, comps: &[String]) -> Result<PathBuf, WalkError> {
    let mut p = scope.to_path_buf();
    for (i, c) in comps.iter().enumerate() {
        p.push(c);
        if i + 1 < comps.len() && cloud_only(&p) {
            return Err(WalkError::Unavailable);
        }
        match path_is_link(&p) {
            Ok(true) => return Err(WalkError::Link),
            Ok(false) => {}
            Err(_) => return Err(WalkError::Unavailable),
        }
    }
    Ok(p)
}

/// 표시용 상대 경로(`a/b/c`)를 실제 경로로 붙인다.
pub fn join_display(scope: &Path, display: &str) -> PathBuf {
    let mut p = scope.to_path_buf();
    for c in display.split('/').filter(|c| !c.is_empty()) {
        p.push(c);
    }
    p
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    fn v(s: &[&str]) -> Vec<String> {
        s.iter().map(|x| x.to_string()).collect()
    }

    #[test]
    fn join_rel_rules() {
        assert_eq!(join_rel(&v(&["a"]), "./svc", false).unwrap(), v(&["a", "svc"]));
        assert_eq!(join_rel(&v(&[]), ".", false).unwrap(), v(&[]));
        assert_eq!(join_rel(&v(&["a"]), "svc\\inner", false).unwrap(), v(&["a", "svc", "inner"]));
        assert_eq!(join_rel(&v(&["a"]), "../b", false), Err("PARENT_TRAVERSAL"));
        assert_eq!(join_rel(&v(&["a"]), "../b", true).unwrap(), v(&["b"]));
        assert_eq!(join_rel(&v(&["a"]), "../../b", true), Err("OUT_OF_SCOPE"));
        assert_eq!(join_rel(&v(&[]), "/etc/x", true), Err("ABSOLUTE_PATH"));
        assert_eq!(join_rel(&v(&[]), "\\\\server\\share\\x", true), Err("ABSOLUTE_PATH"));
        assert_eq!(join_rel(&v(&[]), "C:\\x", true), Err("ABSOLUTE_PATH"));
        assert_eq!(join_rel(&v(&[]), "C:x", true), Err("ABSOLUTE_PATH"));
        assert_eq!(join_rel(&v(&[]), "", true), Err("EMPTY_PATH"));
    }

    #[test]
    fn limited_reader_stops_at_limit_plus_one() {
        let data = [b'a'; 100];
        assert_eq!(read_limited_from(&data[..], 100).unwrap().len(), 100);
        assert_eq!(read_limited_from(&data[..], 99), Err(ReadError::TooLarge));
        // 무한 스트림도 한도 + 1바이트에서 멈춘다.
        assert_eq!(read_limited_from(std::io::repeat(b'x'), 1024), Err(ReadError::TooLarge));
    }

    #[test]
    fn decode_boms() {
        let le: Vec<u8> = [0xFF, 0xFE].into_iter().chain("hi=1".encode_utf16().flat_map(|u| u.to_le_bytes())).collect();
        assert_eq!(decode_text(&le).as_deref(), Some("hi=1"));
        let be: Vec<u8> = [0xFE, 0xFF].into_iter().chain("한글".encode_utf16().flat_map(|u| u.to_be_bytes())).collect();
        assert_eq!(decode_text(&be).as_deref(), Some("한글"));
        assert_eq!(decode_text(&[0xEF, 0xBB, 0xBF, b'a']).as_deref(), Some("a"));
        assert_eq!(decode_text(&[b'a', 0, b'b']), None);
        // UTF-32 LE · BE, 깨진 값과 모자란 꼬리.
        let w = |le: bool| -> Vec<u8> { (if le { [0xFF, 0xFE, 0, 0] } else { [0, 0, 0xFE, 0xFF] }).into_iter().chain("키=1😀".chars().flat_map(|c| if le { (c as u32).to_le_bytes() } else { (c as u32).to_be_bytes() })).collect() };
        assert_eq!(decode_text(&w(true)).as_deref(), Some("키=1😀"));
        assert_eq!(decode_text(&w(false)).as_deref(), Some("키=1😀"));
        assert_eq!(decode_text(&[0xFF, 0xFE, 0, 0, b'a', 0, 0, 0, 0, 0, 0, 0xFF, b'b']).as_deref(), Some("a\u{FFFD}\u{FFFD}"));
    }

    /// 시험용: OFFLINE 속성을 붙여 온라인 전용 파일처럼 만든다.
    #[cfg(windows)]
    pub(crate) fn mark_cloud_only(p: &Path) {
        extern "system" {
            fn SetFileAttributesW(name: *const u16, attrs: u32) -> i32;
        }
        let w = shield_core::util::wide(&p.to_string_lossy());
        let dir = if p.is_dir() { shield_core::pathsafe::FILE_ATTRIBUTE_DIRECTORY } else { 0 };
        assert_ne!(unsafe { SetFileAttributesW(w.as_ptr(), dir | shield_core::pathsafe::FILE_ATTRIBUTE_OFFLINE) }, 0);
    }

    #[cfg(windows)]
    #[test]
    fn cloud_placeholder_is_not_opened() {
        let d = std::env::temp_dir().join(format!("shield-vuln-cloud-{}", shield_core::util::random_hex(6)));
        std::fs::create_dir_all(d.join("sub")).unwrap();
        let p = d.join("a.env");
        std::fs::write(&p, b"x").unwrap();
        std::fs::write(d.join("sub").join("b"), b"x").unwrap();
        assert_eq!(read_limited(&p, 10).unwrap(), b"x");
        mark_cloud_only(&p);
        assert_eq!(read_limited(&p, 10), Err(ReadError::CloudOnly));
        assert!(resolve_no_links(&d, &v(&["sub", "b"])).is_ok());
        mark_cloud_only(&d.join("sub"));
        assert_eq!(resolve_no_links(&d, &v(&["sub", "b"])), Err(WalkError::Unavailable));
        let _ = std::fs::remove_dir_all(&d);
    }
}
