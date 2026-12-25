//! `저장소찾기(cwd, 폴더)`, `저장소안경로(파일, cwd)`와 tools/lib/공용작업본.js `공용작업본(뿌리)`. git을 띄우지 않고 .git 파일과 commondir만 읽는다.

use crate::js::js_trim;
use regex::Regex;
use std::fs;
use std::path::{Path, PathBuf};

/// Node `path.resolve`에 해당하는 절대·정규화 경로(파일 시스템을 건드리지 않음).
pub fn resolve(p: &Path) -> Option<PathBuf> {
    let absolute = std::path::absolute(p).ok()?;
    #[cfg(not(unix))]
    {
        Some(absolute)
    }
    // Unix absolute() retains "..". Git's commondir usually ends in "../..",
    // so normalize lexically like path.resolve even for paths not yet created.
    #[cfg(unix)]
    {
        let mut result = PathBuf::new();
        for part in absolute.components() {
            if part == std::path::Component::ParentDir {
                result.pop();
            } else {
                result.push(part);
            }
        }
        Some(result)
    }
}

fn exists(p: &Path) -> bool {
    fs::metadata(p).is_ok()
}

/// `공용작업본(뿌리)`
pub fn shared_root(start: &Path) -> PathBuf {
    let start = resolve(start).unwrap_or_else(|| start.to_path_buf());
    let dotgit = start.join(".git");
    match fs::metadata(&dotgit) {
        Err(_) => return start,
        Ok(m) if m.is_dir() => return start,
        Ok(_) => {}
    }
    let text = match fs::read(&dotgit) {
        Ok(b) => String::from_utf8_lossy(&b).into_owned(),
        Err(_) => return start,
    };
    // JS: /^gitdir:\s*(.+?)\s*$/m
    let re = Regex::new(&format!(
        "(?m)^gitdir:{ws}*([^\\n\\r\\x{{2028}}\\x{{2029}}]+?){ws}*$",
        ws = format!("[{}]", r"\t\n\x0B\x0C\r \xA0\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}")
    ))
    .expect("gitdir 식");
    let found = match re.captures(&text).and_then(|c| c.get(1)) {
        Some(m) => m.as_str().to_string(),
        None => return start,
    };
    let work_gitdir = match resolve(&start.join(&found)) {
        Some(p) => p,
        None => return start,
    };
    let common = match fs::read(work_gitdir.join("commondir")) {
        Ok(b) => {
            let s = String::from_utf8_lossy(&b);
            let t = js_trim(&s);
            if t.is_empty() {
                work_gitdir.clone()
            } else {
                resolve(&work_gitdir.join(t)).unwrap_or_else(|| work_gitdir.clone())
            }
        }
        Err(_) => work_gitdir.clone(),
    };
    let base_is_git = common
        .file_name()
        .map(|n| n.to_string_lossy().to_lowercase() == ".git")
        .unwrap_or(false);
    match common.parent() {
        Some(main) if base_is_git && exists(main) => main.to_path_buf(),
        _ => start,
    }
}

/// `저장소찾기(cwd, 폴더)`: 위로 올라가며 docs/<폴더>를 찾고, .git을 만나면 공용 작업본에서 한 번 더 본다.
pub fn find_repo(cwd: &str, folder: &str) -> Option<PathBuf> {
    let has = |root: &Path| exists(&root.join("docs").join(folder));
    if cwd.is_empty() {
        return None;
    }
    let mut dir = resolve(Path::new(cwd))?;
    loop {
        if has(&dir) {
            return Some(dir);
        }
        if exists(&dir.join(".git")) {
            let shared = shared_root(&dir);
            return has(&shared).then_some(shared);
        }
        match dir.parent() {
            Some(up) if up != dir => dir = up.to_path_buf(),
            _ => return None,
        }
    }
}

/// `저장소안경로(파일, cwd)`: 저장소에서 잰 파일 경로. 저장소 밖이면 빈 글.
pub fn path_in_repo(file: &str, cwd: &str) -> String {
    if file.is_empty() {
        return String::new();
    }
    let Some(full) = resolve(&Path::new(cwd).join(file)) else { return String::new() };
    let repo = full.ancestors().skip(1).find(|dir| exists(&dir.join(".git")));
    repo.and_then(|dir| full.strip_prefix(dir).ok()).map(|p| p.to_string_lossy().into_owned()).unwrap_or_default()
}
