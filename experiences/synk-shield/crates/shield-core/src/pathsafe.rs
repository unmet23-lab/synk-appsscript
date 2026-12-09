//! 경로 안전 검사: UNC·장치 경로·예약 장치명·ADS 표기·매핑 네트워크 드라이브(DRIVE_REMOTE)·
//! 루트부터 대상까지 모든 조상 구성 요소의 심볼릭 링크(IO_REPARSE_TAG_SYMLINK)·정션(IO_REPARSE_TAG_MOUNT_POINT)을 차단한다.
//! OneDrive 자리표시(RECALL_ON_OPEN·RECALL_ON_DATA_ACCESS·OFFLINE)는 핸들을 열지 않고 「확인하지 못함」으로 분류한다.
use std::path::{Path, PathBuf};

pub const IO_REPARSE_TAG_SYMLINK: u32 = 0xA000_000C;
pub const IO_REPARSE_TAG_MOUNT_POINT: u32 = 0xA000_0003;
pub const FILE_ATTRIBUTE_OFFLINE: u32 = 0x0000_1000;
pub const FILE_ATTRIBUTE_RECALL_ON_OPEN: u32 = 0x0004_0000;
pub const FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS: u32 = 0x0040_0000;
pub const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0000_0400;
pub const FILE_ATTRIBUTE_DIRECTORY: u32 = 0x0000_0010;
pub const DRIVE_UNKNOWN: u32 = 0;
pub const DRIVE_NO_ROOT_DIR: u32 = 1;
pub const DRIVE_REMOTE: u32 = 4;

/// 클라우드 자리표시(열면 내려받기가 일어남) 속성인지.
pub fn is_placeholder(attrs: u32) -> bool {
    attrs & (FILE_ATTRIBUTE_OFFLINE | FILE_ATTRIBUTE_RECALL_ON_OPEN | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS) != 0
}

/// 링크(심볼릭·정션) 리파스 태그인지.
pub fn is_link_tag(tag: u32) -> bool {
    tag == IO_REPARSE_TAG_SYMLINK || tag == IO_REPARSE_TAG_MOUNT_POINT
}

const RESERVED: &[&str] = &[
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9", "COM¹", "COM²", "COM³", "LPT1", "LPT2", "LPT3",
    "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9", "LPT¹", "LPT²", "LPT³", "CONIN$", "CONOUT$",
];

/// 예약 장치 이름(확장자·끝 공백·점 무시).
pub fn is_reserved_name(component: &str) -> bool {
    let base = component.split('.').next().unwrap_or("").trim_end_matches([' ', '.']);
    RESERVED.iter().any(|r| r.eq_ignore_ascii_case(base))
}

/// Win32가 다른 이름으로 바꿔 읽거나(끝 점·끝 공백) 여러 파일로 풀 수 있는(와일드카드) 구성 요소, 금지 문자가 든 구성 요소인지.
/// `FindFirstFileExW`는 와일드카드를 펼치므로 검사한 파일과 실제로 여는 파일이 달라질 수 있다.
fn is_unsafe_component(comp: &str) -> bool {
    comp.ends_with(['.', ' ']) || comp.chars().any(|c| c < ' ' || matches!(c, '*' | '?' | '<' | '>' | '"' | '|' | ':'))
}

/// 문자열만 보고 판정할 수 있는 위험 경로(파일 시스템을 건드리지 않는다).
pub fn lexical_check(p: &str) -> Result<PathBuf, &'static str> {
    if p.is_empty() || p.contains('\0') {
        return Err("UNSAFE_PATH");
    }
    let norm = p.replace('/', "\\");
    // UNC, 장치 경로, \\?\ 접두(드라이브 문자 경로만 허용)
    let rest = if let Some(r) = norm.strip_prefix("\\\\?\\") {
        if r.to_ascii_uppercase().starts_with("UNC\\") {
            return Err("UNSAFE_PATH");
        }
        r.to_string()
    } else if norm.starts_with("\\\\") {
        return Err("UNSAFE_PATH");
    } else {
        norm.clone()
    };
    let b = rest.as_bytes();
    if !(b.len() >= 3 && b[0].is_ascii_alphabetic() && b[1] == b':' && b[2] == b'\\') {
        return Err("UNSAFE_PATH");
    }
    // 정규 경로: 드라이브 문자 대문자 + 구분자 하나로 이은 구성 요소, 끝 구분자 없음(드라이브 루트는 `C:\` 유지)
    let mut normalized = format!("{}:\\", (b[0] as char).to_ascii_uppercase());
    let mut first = true;
    for comp in rest[3..].split('\\').filter(|c| !c.is_empty() && *c != ".") {
        if is_unsafe_component(comp) || is_reserved_name(comp) {
            return Err("UNSAFE_PATH");
        }
        if !first {
            normalized.push('\\');
        }
        normalized.push_str(comp);
        first = false;
    }
    Ok(PathBuf::from(normalized))
}

/// `C:\`처럼 드라이브 루트만 가리키는 경로인지.
pub fn is_drive_root(path: &Path) -> bool {
    let s = path.to_string_lossy();
    let b = s.as_bytes();
    let drive = b.len() >= 2 && b[0].is_ascii_alphabetic() && b[1] == b':';
    drive && (b.len() == 2 || (b.len() == 3 && (b[2] == b'\\' || b[2] == b'/')))
}

#[cfg(windows)]
pub fn drive_type(root: &str) -> u32 {
    let w = crate::util::wide(root);
    unsafe { windows_sys::Win32::Storage::FileSystem::GetDriveTypeW(w.as_ptr()) }
}

/// 디렉터리 항목 정보(핸들을 열지 않고 FindFirstFileExW로 얻는다).
#[derive(Debug, Clone, Copy)]
pub struct EntryInfo {
    pub attrs: u32,
    pub reparse_tag: u32,
    pub size: u64,
}

#[cfg(windows)]
pub fn entry_info(path: &Path) -> Option<EntryInfo> {
    use windows_sys::Win32::Storage::FileSystem::{FindClose, FindExInfoBasic, FindExSearchNameMatch, FindFirstFileExW, WIN32_FIND_DATAW};
    if is_drive_root(path) {
        return root_info(path);
    }
    let w = crate::util::wide(&path.to_string_lossy());
    unsafe {
        let mut fd: WIN32_FIND_DATAW = std::mem::zeroed();
        let h = FindFirstFileExW(w.as_ptr(), FindExInfoBasic, &mut fd as *mut _ as *mut _, FindExSearchNameMatch, std::ptr::null(), 0);
        if h == windows_sys::Win32::Foundation::INVALID_HANDLE_VALUE {
            return None;
        }
        FindClose(h);
        let tag = if fd.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT != 0 { fd.dwReserved0 } else { 0 };
        Some(EntryInfo { attrs: fd.dwFileAttributes, reparse_tag: tag, size: (fd.nFileSizeHigh as u64) << 32 | fd.nFileSizeLow as u64 })
    }
}

/// 드라이브 루트(`C:\`)는 FindFirstFileExW로 조회할 수 없으므로 GetFileAttributesExW로 속성만 읽는다.
#[cfg(windows)]
fn root_info(path: &Path) -> Option<EntryInfo> {
    use windows_sys::Win32::Storage::FileSystem::{GetFileAttributesExW, GetFileExInfoStandard, WIN32_FILE_ATTRIBUTE_DATA};
    let s = path.to_string_lossy();
    let root = format!("{}\\", s.trim_end_matches(['\\', '/']));
    let w = crate::util::wide(&root);
    unsafe {
        let mut d: WIN32_FILE_ATTRIBUTE_DATA = std::mem::zeroed();
        if GetFileAttributesExW(w.as_ptr(), GetFileExInfoStandard, &mut d as *mut _ as *mut _) == 0 {
            return None;
        }
        Some(EntryInfo { attrs: d.dwFileAttributes, reparse_tag: 0, size: 0 })
    }
}

/// 사용자가 고른 루트(및 모든 조상)를 검사한다. 걸리면 UNSAFE_PATH로 중단.
/// - 드라이브 종류: 네트워크(DRIVE_REMOTE)·알 수 없음(DRIVE_UNKNOWN)은 UNSAFE_PATH, 루트 없음(DRIVE_NO_ROOT_DIR)은 FILE_MISSING_OR_REMOVED.
/// - 조상(드라이브 루트 포함, 대상 자신 제외)이 클라우드 자리표시면 그 아래를 열지 않고 ONEDRIVE_PLACEHOLDER.
///   대상 자신의 자리표시 여부는 부르는 쪽이 판정한다(scan_path는 「확인하지 못함」 항목으로 돌려준다).
#[cfg(windows)]
pub fn check_root(p: &str) -> Result<PathBuf, &'static str> {
    let path = lexical_check(p)?;
    let s = path.to_string_lossy().to_string();
    let root = &s[..3];
    match drive_type(root) {
        DRIVE_REMOTE | DRIVE_UNKNOWN => return Err("UNSAFE_PATH"),
        DRIVE_NO_ROOT_DIR => return Err("FILE_MISSING_OR_REMOVED"),
        _ => {}
    }
    let comps: Vec<&str> = s[3..].split('\\').filter(|c| !c.is_empty()).collect();
    let mut cur = PathBuf::from(root);
    // 드라이브 루트도 속성을 읽어 존재·자리표시를 확인한다
    let Some(root_attrs) = entry_info(&cur) else { return Err("FILE_MISSING_OR_REMOVED") };
    if !comps.is_empty() && is_placeholder(root_attrs.attrs) {
        return Err("ONEDRIVE_PLACEHOLDER");
    }
    for (i, comp) in comps.iter().enumerate() {
        cur.push(comp);
        let Some(info) = entry_info(&cur) else { return Err("FILE_MISSING_OR_REMOVED") };
        // 속성을 읽은 바로 뒤: 링크면 중단, 조상이 자리표시면 그 아래로 내려가지 않는다
        if info.attrs & FILE_ATTRIBUTE_REPARSE_POINT != 0 && is_link_tag(info.reparse_tag) {
            return Err("UNSAFE_PATH");
        }
        if i + 1 < comps.len() && is_placeholder(info.attrs) {
            return Err("ONEDRIVE_PLACEHOLDER");
        }
    }
    Ok(path)
}

/// 복원 대상처럼 아직 없는 파일의 부모까지 검사(부모가 없으면 PARENT_MISSING).
/// `check_root`는 대상 자신의 자리표시를 부르는 쪽에 맡기므로, 바로 위 부모 폴더의 자리표시 속성은 여기서 본다.
#[cfg(windows)]
pub fn check_parent_chain(target: &str) -> Result<PathBuf, &'static str> {
    let path = lexical_check(target)?;
    let parent = path.parent().ok_or("UNSAFE_PATH")?.to_string_lossy().to_string();
    match check_root(&parent) {
        Ok(p) => match entry_info(&p) {
            None => Err("PARENT_MISSING"),
            Some(i) if is_placeholder(i.attrs) => Err("ONEDRIVE_PLACEHOLDER"),
            Some(_) => Ok(path),
        },
        Err("FILE_MISSING_OR_REMOVED") => Err("PARENT_MISSING"),
        Err(e) => Err(e),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn lexical() {
        assert!(lexical_check("\\\\server\\share\\a.exe").is_err());
        assert!(lexical_check("\\\\?\\UNC\\server\\share").is_err());
        assert!(lexical_check("\\\\.\\PhysicalDrive0").is_err());
        assert!(lexical_check("C:\\Users\\x\\CON").is_err());
        assert!(lexical_check("C:\\Users\\x\\nul.txt").is_err());
        assert!(lexical_check("C:\\Users\\x\\a.txt:Zone.Identifier").is_err());
        assert!(lexical_check("C:\\Users\\x\\..\\y").is_err());
        assert!(lexical_check("relative\\path").is_err());
        assert!(lexical_check("C:\\Users\\x\\console.txt").is_ok());
        assert!(lexical_check("\\\\?\\C:\\Users\\x").is_ok());
    }

    #[test]
    fn lexical_rejects_names_win32_rewrites_or_expands() {
        for bad in [
            r"C:\a\evil.exe.", r"C:\a\evil.exe ", r"C:\a.\b.exe", r"C:\a \b.exe", r"C:\a\...", r"C:\a\*.exe", r"C:\a\b?.exe", r"C:\a\<b", r"C:\a\b>", "C:\\a\\\"b\"",
            r"C:\a\b|c", "C:\\a\\b\u{1}c", "C:\\a\\b\tc", r"\\?\C:\a\b.", r"C:\a\b:c",
        ] {
            assert_eq!(lexical_check(bad), Err("UNSAFE_PATH"), "{bad:?}");
        }
        for ok in [r"C:\a\.gitignore", r"C:\a\b.tar.gz", r"C:\My Files\a b.txt", r"C:\a\ 앞공백.txt", r"C:\a\.\b"] {
            assert!(lexical_check(ok).is_ok(), "{ok:?}");
        }
    }

    #[test]
    fn normalized_without_trailing_separator() {
        let n = |p: &str| lexical_check(p).unwrap().to_string_lossy().to_string();
        assert_eq!(n(r"C:\Users\x\"), r"C:\Users\x");
        assert_eq!(n("c:/Users//x/"), r"C:\Users\x");
        assert_eq!(n(r"C:\"), r"C:\");
        assert_eq!(n("C:/"), r"C:\");
        assert_eq!(n(r"\\?\C:\a\.\b\"), r"C:\a\b");
        assert!(is_drive_root(Path::new(r"D:\")));
        assert!(!is_drive_root(Path::new(r"D:\x")));
    }

    #[cfg(windows)]
    #[test]
    fn drive_root_is_checked_with_attributes() {
        let sys = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".into()).to_ascii_uppercase();
        let root = format!("{sys}\\");
        let info = entry_info(Path::new(&root)).expect("drive root info");
        assert!(info.attrs & FILE_ATTRIBUTE_DIRECTORY != 0);
        assert_eq!(check_root(&root).unwrap().to_string_lossy(), root);
        let win = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        let p = check_root(&format!("{win}\\")).unwrap();
        assert!(!p.to_string_lossy().ends_with('\\'));
    }

    #[cfg(windows)]
    #[test]
    fn missing_drive_root_is_rejected() {
        // 루트 디렉터리가 없는 드라이브 문자(DRIVE_NO_ROOT_DIR)는 드라이브 루트만 골라도 거절한다
        let Some(letter) = ('D'..='Z').rev().find(|c| drive_type(&format!("{c}:\\")) == DRIVE_NO_ROOT_DIR) else { return };
        assert_eq!(check_root(&format!("{letter}:\\")), Err("FILE_MISSING_OR_REMOVED"));
        assert_eq!(check_root(&format!("{letter}:\\a\\b.exe")), Err("FILE_MISSING_OR_REMOVED"));
    }

    #[cfg(windows)]
    #[test]
    fn placeholder_ancestor_is_rejected() {
        use windows_sys::Win32::Storage::FileSystem::SetFileAttributesW;
        let base = std::env::temp_dir().join(format!("shield-pathsafe-{}", crate::util::random_hex(8)));
        let cloud = base.join("cloud");
        std::fs::create_dir_all(cloud.join("sub")).unwrap();
        std::fs::write(cloud.join("sub").join("a.json"), b"{}").unwrap();
        let w = crate::util::wide(&cloud.to_string_lossy());
        // 자리표시처럼 OFFLINE 속성을 붙인다
        assert_ne!(unsafe { SetFileAttributesW(w.as_ptr(), FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_OFFLINE) }, 0);
        let s = |p: &Path| p.to_string_lossy().to_string();
        let r1 = check_root(&s(&cloud.join("sub").join("a.json")));
        let r2 = check_root(&s(&cloud.join("sub")));
        // 대상 자신이 자리표시인 것은 부르는 쪽이 판정한다
        let r3 = check_root(&s(&cloud));
        // 복원 대상의 바로 위 부모가 자리표시면 막는다(더 위 조상도 그대로 막힌다)
        let r4 = check_parent_chain(&s(&cloud.join("new.txt")));
        let r5 = check_parent_chain(&s(&cloud.join("sub").join("new.txt")));
        unsafe { SetFileAttributesW(w.as_ptr(), FILE_ATTRIBUTE_DIRECTORY) };
        let r6 = check_parent_chain(&s(&cloud.join("new.txt")));
        let r7 = check_parent_chain(&s(&cloud.join("nope").join("new.txt")));
        let _ = std::fs::remove_dir_all(&base);
        assert_eq!(r1, Err("ONEDRIVE_PLACEHOLDER"));
        assert_eq!(r2, Err("ONEDRIVE_PLACEHOLDER"));
        assert!(r3.is_ok(), "{r3:?}");
        assert_eq!(r4, Err("ONEDRIVE_PLACEHOLDER"));
        assert_eq!(r5, Err("ONEDRIVE_PLACEHOLDER"));
        assert!(r6.is_ok(), "{r6:?}");
        assert_eq!(r7, Err("PARENT_MISSING"));
    }
}
