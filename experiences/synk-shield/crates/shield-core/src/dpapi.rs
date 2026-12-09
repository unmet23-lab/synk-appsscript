//! Windows DPAPI(현재 사용자 범위) 열쇠 보호. 우발적 실행과 오프라인 평문 탈취를 막는 목적이며,
//! 같은 OS 사용자 권한 악성 프로세스는 설계 0절의 정직 경계 밖이다.
use zeroize::Zeroizing;

#[cfg(windows)]
pub fn protect(plain: &[u8]) -> Result<Vec<u8>, String> {
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };
    unsafe {
        let input = CRYPT_INTEGER_BLOB { cbData: plain.len() as u32, pbData: plain.as_ptr() as *mut u8 };
        let mut out = CRYPT_INTEGER_BLOB { cbData: 0, pbData: std::ptr::null_mut() };
        let ok = CryptProtectData(
            &input,
            std::ptr::null(),
            std::ptr::null(),
            std::ptr::null(),
            std::ptr::null(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out,
        );
        if ok == 0 || out.pbData.is_null() {
            return Err("DPAPI_PROTECT_FAILED".into());
        }
        let v = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        LocalFree(out.pbData as _);
        Ok(v)
    }
}

#[cfg(windows)]
pub fn unprotect(blob: &[u8]) -> Result<Zeroizing<Vec<u8>>, String> {
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };
    unsafe {
        let input = CRYPT_INTEGER_BLOB { cbData: blob.len() as u32, pbData: blob.as_ptr() as *mut u8 };
        let mut out = CRYPT_INTEGER_BLOB { cbData: 0, pbData: std::ptr::null_mut() };
        let ok = CryptUnprotectData(
            &input,
            std::ptr::null_mut(),
            std::ptr::null(),
            std::ptr::null(),
            std::ptr::null(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out,
        );
        if ok == 0 || out.pbData.is_null() {
            return Err("DPAPI_UNPROTECT_FAILED".into());
        }
        let slice = std::slice::from_raw_parts_mut(out.pbData, out.cbData as usize);
        let v = Zeroizing::new(slice.to_vec());
        slice.fill(0);
        LocalFree(out.pbData as _);
        Ok(v)
    }
}

/// `path`의 DPAPI 열쇠를 읽는다. 없으면 `create_if_missing`일 때만 새로 만든다.
/// 있는데 복호화하지 못하면 절대 덮어쓰지 않고 `VAULT_KEY_UNAVAILABLE`을 돌려준다.
///
/// 첫 생성 경쟁: 요청마다 무작위 이름의 임시 파일을 `create_new`로 만들어 쓰고 `sync_all`로 내린 뒤,
/// 덮어쓰지 않는 `hard_link(tmp, path)`로 원자 공개한다. 이미 있으면 경쟁에서 진 것이므로 그대로 둔다.
/// 어느 경우든 임시 파일을 지우고 최종 `path`에서 확정된 열쇠를 다시 읽어 돌려준다(두 프로세스가 서로 다른 열쇠를 쥐지 않게).
pub fn load_or_create_key(
    path: &std::path::Path,
    create_if_missing: bool,
) -> Result<Zeroizing<Vec<u8>>, String> {
    match read_key(path) {
        Ok(k) => Ok(k),
        Err(KeyRead::Missing) if create_if_missing => {
            create_key_file(path)?;
            read_key(path).map_err(|_| "VAULT_KEY_UNAVAILABLE".to_string())
        }
        Err(_) => Err("VAULT_KEY_UNAVAILABLE".into()),
    }
}

enum KeyRead {
    Missing,
    Unavailable,
}

fn read_key(path: &std::path::Path) -> Result<Zeroizing<Vec<u8>>, KeyRead> {
    match std::fs::read(path) {
        Ok(blob) => {
            let k = unprotect(&blob).map_err(|_| KeyRead::Unavailable)?;
            if k.len() != 32 {
                return Err(KeyRead::Unavailable);
            }
            Ok(k)
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Err(KeyRead::Missing),
        Err(_) => Err(KeyRead::Unavailable),
    }
}

fn create_key_file(path: &std::path::Path) -> Result<(), String> {
    use std::io::Write;
    let unavailable = |_| "VAULT_KEY_UNAVAILABLE".to_string();
    let key = Zeroizing::new(crate::util::random_bytes(32));
    let blob = protect(&key)?;
    let dir = path.parent().ok_or_else(|| "VAULT_KEY_UNAVAILABLE".to_string())?;
    std::fs::create_dir_all(dir).map_err(unavailable)?;
    let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    let tmp = dir.join(format!("{name}.{}.tmp", crate::util::uuid_v4()));
    let res = (|| -> std::io::Result<()> {
        let mut f = std::fs::OpenOptions::new().write(true).create_new(true).open(&tmp)?;
        f.write_all(&blob)?;
        f.sync_all()?;
        drop(f);
        match std::fs::hard_link(&tmp, path) {
            Ok(()) => Ok(()),
            // 다른 요청이 먼저 공개했다(경쟁에서 짐). 최종 파일을 다시 읽는다.
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => Ok(()),
            Err(e) => Err(e),
        }
    })();
    let _ = std::fs::remove_file(&tmp);
    res.map_err(unavailable)
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    fn tdir() -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("shield-core-dpapi-{}", crate::util::random_hex(8)));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn missing_without_create_is_unavailable() {
        let d = tdir();
        assert_eq!(load_or_create_key(&d.join("k.dpapi"), false).unwrap_err(), "VAULT_KEY_UNAVAILABLE");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn concurrent_first_creation_yields_one_key() {
        let d = tdir();
        let p = d.join("k.dpapi");
        let hs: Vec<_> = (0..8)
            .map(|_| {
                let p = p.clone();
                std::thread::spawn(move || load_or_create_key(&p, true).map(|k| k.to_vec()))
            })
            .collect();
        let keys: Vec<Vec<u8>> = hs.into_iter().map(|h| h.join().unwrap().unwrap()).collect();
        assert!(keys.iter().all(|k| k == &keys[0] && k.len() == 32));
        assert_eq!(load_or_create_key(&p, false).unwrap().to_vec(), keys[0]);
        // 임시 파일이 남지 않는다
        let left: Vec<_> = std::fs::read_dir(&d).unwrap().flatten().map(|e| e.file_name()).collect();
        assert_eq!(left.len(), 1, "{left:?}");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn corrupt_key_never_overwritten() {
        let d = tdir();
        let p = d.join("k.dpapi");
        std::fs::write(&p, b"garbage").unwrap();
        assert!(load_or_create_key(&p, true).is_err());
        assert_eq!(std::fs::read(&p).unwrap(), b"garbage");
        let _ = std::fs::remove_dir_all(&d);
    }
}
