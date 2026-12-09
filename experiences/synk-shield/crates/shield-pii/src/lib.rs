//! SYNK Shield 개인정보 엔진(shield-pii).
//! - `anonymize`: `solio-mentor-model.mjs` 한국어 9종 100% 패리티 포팅
//! - `checksum`: 카드 Luhn·사업자번호·법인등록번호(필수) / 주민번호·외국인등록번호(보조)
//! - `secrets`: Gitleaks 규칙 체계 API 키 20종
//! - `engine`: 넌스 센티넬·3모드 복원·게이트웨이/클립보드 풀 분리 RAM zeroize
//! - `clipboard`: Windows 클립보드 네이티브 완결(Opt-in)
pub mod anonymize;
pub mod checksum;
#[cfg(windows)]
pub mod clipboard;
pub mod engine;
pub mod ops;
pub mod secrets;

/// OS CSPRNG에서 `n`바이트를 받아 16진 문자열로 돌려준다. 난수원이 실패하면 닫힌 실패(`EGRESS_GUARD_DOWN`).
pub(crate) fn rand_hex(n: usize) -> Result<String, &'static str> {
    let mut buf = zeroize::Zeroizing::new(vec![0u8; n]);
    os_random(&mut buf)?;
    Ok(buf.iter().map(|b| format!("{b:02x}")).collect())
}

#[cfg(windows)]
fn os_random(buf: &mut [u8]) -> Result<(), &'static str> {
    use windows_sys::Win32::Security::Cryptography::{BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG};
    if buf.is_empty() {
        return Ok(());
    }
    let len = u32::try_from(buf.len()).map_err(|_| "EGRESS_GUARD_DOWN")?;
    // NTSTATUS 0(STATUS_SUCCESS)만 성공으로 본다.
    let status = unsafe { BCryptGenRandom(std::ptr::null_mut(), buf.as_mut_ptr(), len, BCRYPT_USE_SYSTEM_PREFERRED_RNG) };
    if status == 0 {
        Ok(())
    } else {
        Err("EGRESS_GUARD_DOWN")
    }
}

#[cfg(not(windows))]
fn os_random(buf: &mut [u8]) -> Result<(), &'static str> {
    use std::io::Read;
    if buf.is_empty() {
        return Ok(());
    }
    let mut f = std::fs::File::open("/dev/urandom").map_err(|_| "EGRESS_GUARD_DOWN")?;
    f.read_exact(buf).map_err(|_| "EGRESS_GUARD_DOWN")
}

pub(crate) fn short_hash(s: &str) -> String {
    use sha2::{Digest, Sha256};
    Sha256::digest(s.as_bytes()).iter().take(8).map(|b| format!("{b:02x}")).collect()
}

/// 글 안의 개인정보(9종 + 신규 체크섬 + 비밀키) 건수. 엔진 오류면 usize::MAX(닫힌 실패: 있다고 본다).
pub fn count_pii(text: &str) -> usize {
    match engine::detect(text) {
        Ok(v) => v.len(),
        Err(_) => usize::MAX,
    }
}

/// 종류별 건수 [(kind, count)] (원문 없음). 엔진 오류면 빈 목록이 아니라 Err(닫힌 실패).
pub fn kinds(text: &str) -> Result<Vec<(String, usize)>, &'static str> {
    let found = engine::detect(text)?;
    let mut v: Vec<(String, usize)> = Vec::new();
    for f in found {
        match v.iter_mut().find(|e| e.0 == f.kind) {
            Some(e) => e.1 += 1,
            None => v.push((f.kind.to_string(), 1)),
        }
    }
    Ok(v)
}

pub use ops::dispatch;

#[cfg(test)]
mod tests {
    #[test]
    fn rand_hex_is_random_and_sized() {
        let a = super::rand_hex(16).unwrap();
        let b = super::rand_hex(16).unwrap();
        assert_eq!(a.len(), 32);
        assert!(a.bytes().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(a, b);
        assert_eq!(super::rand_hex(0).unwrap(), "");
    }

    #[test]
    fn kinds_counts_by_kind() {
        let k = super::kinds("연락처 010-1234-5678, 010-2222-3333 메일 a@b.example.com").unwrap();
        assert_eq!(k.iter().find(|x| x.0 == "phone").map(|x| x.1), Some(2));
        assert_eq!(k.iter().find(|x| x.0 == "email").map(|x| x.1), Some(1));
        assert!(super::kinds("평범한 문장").unwrap().is_empty());
    }
}
