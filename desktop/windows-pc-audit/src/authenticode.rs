//! High-speed Authenticode verification (embedded + system catalog),
//! PE certificate table & RT_VERSION OriginalFilename inspection,
//! and SHA-256 hashing over the exact opened file handle (TOCTOU-hardened).
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::mem::{size_of, zeroed};
use std::os::windows::io::{FromRawHandle, RawHandle};
use std::ptr;
use std::time::{Duration, Instant};

use serde_json::{json, Value as JsonValue};
use sha2::{Digest, Sha256};
use windows_sys::core::GUID;
use windows_sys::Win32::Foundation::{
    GetLastError, ERROR_ACCESS_DENIED, ERROR_FILE_NOT_FOUND, ERROR_NO_MORE_ITEMS,
    ERROR_NOT_FOUND, ERROR_PATH_NOT_FOUND, HANDLE, INVALID_HANDLE_VALUE,
};
use windows_sys::Win32::Security::Cryptography::{
    CertGetNameStringW, CERT_NAME_SIMPLE_DISPLAY_TYPE,
};
use windows_sys::Win32::Security::Cryptography::Catalog::{
    CryptCATAdminAcquireContext2, CryptCATAdminCalcHashFromFileHandle2,
    CryptCATAdminEnumCatalogFromHash, CryptCATAdminReleaseCatalogContext,
    CryptCATAdminReleaseContext, CryptCATCatalogInfoFromContext, CATALOG_INFO,
};
use windows_sys::Win32::Security::WinTrust::{
    WTHelperGetProvCertFromChain, WTHelperGetProvSignerFromChain, WTHelperProvDataFromStateData,
    WinVerifyTrust, WINTRUST_ACTION_GENERIC_VERIFY_V2, WINTRUST_CATALOG_INFO, WINTRUST_DATA,
    WINTRUST_DATA_0, WINTRUST_FILE_INFO, WTD_CACHE_ONLY_URL_RETRIEVAL, WTD_CHOICE_CATALOG,
    WTD_CHOICE_FILE, WTD_REVOCATION_CHECK_NONE, WTD_REVOKE_NONE, WTD_STATEACTION_CLOSE,
    WTD_STATEACTION_VERIFY, WTD_UI_NONE,
};
use windows_sys::Win32::Storage::FileSystem::{
    CreateFileW, GetDriveTypeW, GetFileAttributesW, GetFileInformationByHandle, GetFileType,
    BY_HANDLE_FILE_INFORMATION, FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_REPARSE_POINT,
    FILE_FLAG_OPEN_REPARSE_POINT, FILE_GENERIC_READ, FILE_SHARE_DELETE, FILE_SHARE_READ,
    FILE_TYPE_DISK, INVALID_FILE_ATTRIBUTES, OPEN_EXISTING,
};

use crate::win_util::{from_wide_nul_terminated, to_wide_null};

const DRIVE_FIXED: u32 = 3;
const MAX_BATCH_PATHS: usize = 256;
const MAX_HASH_BYTES: u64 = 256 * 1024 * 1024;
const MAX_CATALOG_FILE_BYTES: u64 = 256 * 1024 * 1024;
const MAX_CATALOG_TOTAL_BYTES: u64 = 512 * 1024 * 1024;
const CATALOG_BUDGET_MS: u128 = 3000;

const TRUST_E_NOSIGNATURE: i32 = 0x800B_0100u32 as i32;
const TRUST_E_BAD_DIGEST: i32 = 0x8009_6010u32 as i32;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LocalPathOutcome {
    Present,
    Directory,
    Missing,
    /// The final segment itself is a reparse point (exists as a link on disk).
    LeafReparse,
    /// An ancestor directory or drive root is a reparse point; target behind link is never probed.
    AncestorReparse,
    Unknown(&'static str),
}

pub fn deadline_exceeded(deadline: Option<Instant>) -> bool {
    deadline.is_some_and(|d| Instant::now() >= d)
}

fn is_reserved_dos_name(segment: &str) -> bool {
    let base = segment.split('.').next().unwrap_or(segment);
    if base.eq_ignore_ascii_case("CON")
        || base.eq_ignore_ascii_case("PRN")
        || base.eq_ignore_ascii_case("AUX")
        || base.eq_ignore_ascii_case("NUL")
    {
        return true;
    }
    let b = base.as_bytes();
    if b.len() >= 4
        && (b[..3].eq_ignore_ascii_case(b"COM") || b[..3].eq_ignore_ascii_case(b"LPT"))
    {
        // Safe: b[..3] is verified pure ASCII ("COM"/"LPT"), so byte offset 3 is a UTF-8 char boundary.
        let mut chars = base[3..].chars();
        if let (Some(ch), None) = (chars.next(), chars.next()) {
            return matches!(ch, '1'..='9' | '¹' | '²' | '³');
        }
    }
    false
}

/// Checks whether a Windows path is safe and free of reparse points along every segment,
/// matching `LocalPathState` in `desktop/src/pc-startup-audit.cjs`.
pub fn local_path_state(p: &str) -> LocalPathOutcome {
    if p.starts_with("\\\\") {
        return LocalPathOutcome::Unknown("nonlocal-path");
    }
    let bytes = p.as_bytes();
    if bytes.len() < 3
        || !bytes[0].is_ascii_alphabetic()
        || bytes[1] != b':'
        || bytes[2] != b'\\'
    {
        return LocalPathOutcome::Unknown("unsafe-path");
    }
    let tail = &p[2..];
    if tail
        .chars()
        .any(|c| matches!(c, ':' | '%' | '"' | '*' | '?' | '<' | '>' | '|') || (c as u32) < 0x20)
    {
        return LocalPathOutcome::Unknown("unsafe-path");
    }
    for part in p[3..].split('\\').filter(|s| !s.is_empty()) {
        if part.ends_with('.') || part.ends_with(' ') || is_reserved_dos_name(part) {
            return LocalPathOutcome::Unknown("unsafe-path");
        }
    }

    let root = &p[..3];
    let root_wide = to_wide_null(root);
    if unsafe { GetDriveTypeW(root_wide.as_ptr()) } != DRIVE_FIXED {
        return LocalPathOutcome::Unknown("nonlocal-path");
    }

    let mut walk = root.to_owned();
    let mut attrs = unsafe { GetFileAttributesW(root_wide.as_ptr()) };
    if attrs == INVALID_FILE_ATTRIBUTES {
        return map_attr_error(unsafe { GetLastError() });
    }
    let parts: Vec<&str> = p[3..].split('\\').filter(|s| !s.is_empty()).collect();
    if parts.is_empty() {
        if (attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
            return LocalPathOutcome::LeafReparse;
        }
        return LocalPathOutcome::Directory;
    }
    if (attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
        return LocalPathOutcome::AncestorReparse;
    }
    for (idx, part) in parts.iter().enumerate() {
        if !walk.ends_with('\\') {
            walk.push('\\');
        }
        walk.push_str(part);
        let wide = to_wide_null(&walk);
        attrs = unsafe { GetFileAttributesW(wide.as_ptr()) };
        if attrs == INVALID_FILE_ATTRIBUTES {
            return map_attr_error(unsafe { GetLastError() });
        }
        if (attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
            return if idx + 1 == parts.len() {
                LocalPathOutcome::LeafReparse
            } else {
                LocalPathOutcome::AncestorReparse
            };
        }
    }
    if (attrs & FILE_ATTRIBUTE_DIRECTORY) != 0 {
        return LocalPathOutcome::Directory;
    }
    LocalPathOutcome::Present
}

fn map_attr_error(code: u32) -> LocalPathOutcome {
    match code {
        ERROR_FILE_NOT_FOUND | ERROR_PATH_NOT_FOUND => LocalPathOutcome::Missing,
        ERROR_ACCESS_DENIED => LocalPathOutcome::Unknown("path-access"),
        _ => LocalPathOutcome::Unknown("path-unavailable"),
    }
}

pub fn signature_failure_reason(code: i32) -> &'static str {
    let u = code as u32;
    match u {
        5 | 0x8007_0005 => "signature-access",
        32 | 33 | 0x8007_0020 | 0x8007_0021 => "signature-busy",
        11 | 193 | 0x8007_000B | 0x8007_00C1 | 0x800B_0003 | 0x8009_2002 | 0x8009_2009 => {
            "signature-format"
        }
        0x800B_0004
        | 0x800B_0101
        | 0x800B_0109
        | 0x800B_010A
        | 0x800B_010C
        | 0x800B_0110
        | 0x800B_0111
        | 0x8009_2013
        | 0x8009_2026
        | 0x8009_6004
        | 0x8009_6005 => "signature-trust",
        _ => "signature-unavailable",
    }
}

/// RAII guard that guarantees `WTD_STATEACTION_CLOSE` is called for every verified `WINTRUST_DATA`.
struct WinTrustCloseGuard<'a> {
    action_guid: &'a mut GUID,
    data: &'a mut WINTRUST_DATA,
    active: bool,
}

impl<'a> Drop for WinTrustCloseGuard<'a> {
    fn drop(&mut self) {
        if self.active {
            self.data.dwStateAction = WTD_STATEACTION_CLOSE;
            unsafe {
                WinVerifyTrust(
                    INVALID_HANDLE_VALUE,
                    self.action_guid,
                    (self.data as *mut WINTRUST_DATA).cast(),
                );
            }
        }
    }
}

struct CatAdminGuard(isize);

impl Drop for CatAdminGuard {
    fn drop(&mut self) {
        if self.0 != 0 {
            unsafe {
                CryptCATAdminReleaseContext(self.0, 0);
            }
        }
    }
}

struct CatInfoGuard {
    admin: isize,
    info: isize,
}

impl Drop for CatInfoGuard {
    fn drop(&mut self) {
        if self.admin != 0 && self.info != 0 {
            unsafe {
                CryptCATAdminReleaseCatalogContext(self.admin, self.info, 0);
            }
        }
    }
}

pub struct CatalogBudget {
    elapsed: Duration,
    bytes: u64,
}

impl CatalogBudget {
    pub fn new() -> Self {
        Self {
            elapsed: Duration::ZERO,
            bytes: 0,
        }
    }

    #[cfg(test)]
    pub fn elapsed_ms(&self) -> u128 {
        self.elapsed.as_millis()
    }

    fn exhausted(&self, file_len: u64) -> bool {
        self.elapsed.as_millis() >= CATALOG_BUDGET_MS
            || self.bytes.saturating_add(file_len) > MAX_CATALOG_TOTAL_BYTES
    }

    fn charge(&mut self, file_len: u64) {
        self.bytes = self.bytes.saturating_add(file_len);
    }

    fn record_elapsed(&mut self, delta: Duration) {
        self.elapsed = self.elapsed.saturating_add(delta);
    }
}

#[derive(Debug, Clone)]
pub struct DetailedSignature {
    /// "verified" | "invalid" | "unknown"
    pub signature: &'static str,
    pub reason: Option<&'static str>,
    pub publisher: Option<String>,
    /// True when no embedded or catalog signature exists AND PE cert table is absent.
    pub confirmed_unsigned: bool,
}

fn verify_wintrust(
    choice: u32,
    union_payload: WINTRUST_DATA_0,
) -> (DetailedSignature, bool) {
    let mut action_guid = WINTRUST_ACTION_GENERIC_VERIFY_V2;
    let mut wtd: WINTRUST_DATA = unsafe { zeroed() };
    wtd.cbStruct = size_of::<WINTRUST_DATA>() as u32;
    wtd.dwUIChoice = WTD_UI_NONE;
    wtd.fdwRevocationChecks = WTD_REVOKE_NONE;
    wtd.dwUnionChoice = choice;
    wtd.Anonymous = union_payload;
    wtd.dwStateAction = WTD_STATEACTION_VERIFY;
    wtd.dwProvFlags = WTD_REVOCATION_CHECK_NONE | WTD_CACHE_ONLY_URL_RETRIEVAL;

    let trust = unsafe {
        WinVerifyTrust(
            INVALID_HANDLE_VALUE,
            &mut action_guid,
            (&mut wtd as *mut WINTRUST_DATA).cast(),
        )
    };
    let native_error = unsafe { GetLastError() } as i32;
    let _close_guard = WinTrustCloseGuard {
        action_guid: &mut action_guid,
        data: &mut wtd,
        active: true,
    };

    if trust == TRUST_E_BAD_DIGEST {
        return (
            DetailedSignature {
                signature: "invalid",
                reason: None,
                publisher: None,
                confirmed_unsigned: false,
            },
            false,
        );
    }
    if trust != 0 {
        if choice == WTD_CHOICE_FILE && trust == TRUST_E_NOSIGNATURE {
            let reason = if native_error == trust {
                "no-embedded-signature"
            } else {
                signature_failure_reason(native_error)
            };
            return (
                DetailedSignature {
                    signature: "unknown",
                    reason: Some(reason),
                    publisher: None,
                    confirmed_unsigned: false,
                },
                true,
            );
        }
        return (
            DetailedSignature {
                signature: "unknown",
                reason: Some(signature_failure_reason(trust)),
                publisher: None,
                confirmed_unsigned: false,
            },
            false,
        );
    }

    if _close_guard.data.hWVTStateData.is_null() {
        return (
            DetailedSignature {
                signature: "unknown",
                reason: Some("signature-unavailable"),
                publisher: None,
                confirmed_unsigned: false,
            },
            false,
        );
    }

    let provider = unsafe { WTHelperProvDataFromStateData(_close_guard.data.hWVTStateData) };
    if provider.is_null() {
        return (
            DetailedSignature {
                signature: "unknown",
                reason: Some("signature-unavailable"),
                publisher: None,
                confirmed_unsigned: false,
            },
            false,
        );
    }
    let signer = unsafe { WTHelperGetProvSignerFromChain(provider, 0, 0, 0) };
    if signer.is_null() {
        return (
            DetailedSignature {
                signature: "unknown",
                reason: Some("signature-unavailable"),
                publisher: None,
                confirmed_unsigned: false,
            },
            false,
        );
    }
    let cert_info = unsafe { WTHelperGetProvCertFromChain(signer, 0) };
    if cert_info.is_null() {
        return (
            DetailedSignature {
                signature: "unknown",
                reason: Some("signature-unavailable"),
                publisher: None,
                confirmed_unsigned: false,
            },
            false,
        );
    }
    let cert_ctx = unsafe { (*cert_info).pCert };
    if cert_ctx.is_null() {
        return (
            DetailedSignature {
                signature: "unknown",
                reason: Some("signature-unavailable"),
                publisher: None,
                confirmed_unsigned: false,
            },
            false,
        );
    }

    let mut name_buf = [0u16; 512];
    let chars = unsafe {
        CertGetNameStringW(
            cert_ctx,
            CERT_NAME_SIMPLE_DISPLAY_TYPE,
            0,
            ptr::null(),
            name_buf.as_mut_ptr(),
            name_buf.len() as u32,
        )
    };
    if chars <= 1 {
        return (
            DetailedSignature {
                signature: "unknown",
                reason: Some("signature-unavailable"),
                publisher: None,
                confirmed_unsigned: false,
            },
            false,
        );
    }
    let publisher = from_wide_nul_terminated(&name_buf[..(chars as usize).min(name_buf.len())])
        .trim()
        .to_owned();
    if publisher.is_empty() {
        return (
            DetailedSignature {
                signature: "unknown",
                reason: Some("signature-unavailable"),
                publisher: None,
                confirmed_unsigned: false,
            },
            false,
        );
    }
    (
        DetailedSignature {
            signature: "verified",
            reason: None,
            publisher: Some(publisher),
            confirmed_unsigned: false,
        },
        false,
    )
}

enum CatalogAttempt {
    Found(DetailedSignature),
    Absent,
    Failed(DetailedSignature),
    Timeout,
}

fn verify_catalog(
    file: &mut File,
    handle: HANDLE,
    member_wide: &[u16],
    algorithm: &str,
    budget: &CatalogBudget,
    call_start: Instant,
    deadline: Option<Instant>,
) -> CatalogAttempt {
    let algo_wide = to_wide_null(algorithm);
    let mut admin: isize = 0;
    if unsafe {
        CryptCATAdminAcquireContext2(&mut admin, ptr::null(), algo_wide.as_ptr(), ptr::null(), 0)
    } == 0
        || admin == 0
    {
        return CatalogAttempt::Failed(DetailedSignature {
            signature: "unknown",
            reason: Some(signature_failure_reason(unsafe { GetLastError() } as i32)),
            publisher: None,
            confirmed_unsigned: false,
        });
    }
    let admin_guard = CatAdminGuard(admin);

    let mut hash_len: u32 = 0;
    let _ = file.seek(SeekFrom::Start(0));
    if unsafe {
        CryptCATAdminCalcHashFromFileHandle2(
            admin_guard.0,
            handle,
            &mut hash_len,
            ptr::null_mut(),
            0,
        )
    } == 0
    {
        return CatalogAttempt::Failed(DetailedSignature {
            signature: "unknown",
            reason: Some(signature_failure_reason(unsafe { GetLastError() } as i32)),
            publisher: None,
            confirmed_unsigned: false,
        });
    }
    if hash_len == 0 || hash_len > 64 {
        return CatalogAttempt::Failed(DetailedSignature {
            signature: "unknown",
            reason: Some("signature-unavailable"),
            publisher: None,
            confirmed_unsigned: false,
        });
    }
    let mut hash = vec![0u8; hash_len as usize];
    let mut calc_len = hash_len;
    let _ = file.seek(SeekFrom::Start(0));
    if unsafe {
        CryptCATAdminCalcHashFromFileHandle2(
            admin_guard.0,
            handle,
            &mut calc_len,
            hash.as_mut_ptr(),
            0,
        )
    } == 0
        || calc_len != hash_len
    {
        return CatalogAttempt::Failed(DetailedSignature {
            signature: "unknown",
            reason: Some(signature_failure_reason(unsafe { GetLastError() } as i32)),
            publisher: None,
            confirmed_unsigned: false,
        });
    }

    let tag_str: String = hash.iter().map(|b| format!("{b:02X}")).collect();
    let tag_wide = to_wide_null(&tag_str);

    let mut cat_guard = CatInfoGuard {
        admin: admin_guard.0,
        info: 0,
    };
    let mut failure: Option<DetailedSignature> = None;

    for i in 0..8 {
        if deadline_exceeded(deadline) {
            return CatalogAttempt::Timeout;
        }
        if budget.elapsed.saturating_add(call_start.elapsed()).as_millis() >= CATALOG_BUDGET_MS {
            break;
        }
        let mut prev = cat_guard.info;
        // CryptCATAdminEnumCatalogFromHash takes ownership of `prev` when non-null.
        cat_guard.info = 0;
        let prior_ptr = if i == 0 {
            ptr::null_mut()
        } else {
            &mut prev as *mut isize
        };
        let next = unsafe {
            CryptCATAdminEnumCatalogFromHash(
                admin_guard.0,
                hash.as_mut_ptr(),
                hash_len,
                0,
                prior_ptr,
            )
        };
        let err = unsafe { GetLastError() };
        if next == 0 {
            if let Some(f) = failure {
                return CatalogAttempt::Failed(f);
            }
            if err == ERROR_NOT_FOUND || err == ERROR_NO_MORE_ITEMS {
                return CatalogAttempt::Absent;
            }
            return CatalogAttempt::Failed(DetailedSignature {
                signature: "unknown",
                reason: Some(signature_failure_reason(err as i32)),
                publisher: None,
                confirmed_unsigned: false,
            });
        }
        cat_guard.info = next;

        let mut cat_info: CATALOG_INFO = unsafe { zeroed() };
        cat_info.cbStruct = size_of::<CATALOG_INFO>() as u32;
        if unsafe { CryptCATCatalogInfoFromContext(cat_guard.info, &mut cat_info, 0) } == 0 {
            let reason = signature_failure_reason(unsafe { GetLastError() } as i32);
            if failure.as_ref().is_none_or(|f| f.reason == Some("signature-unavailable")) {
                failure = Some(DetailedSignature {
                    signature: "unknown",
                    reason: Some(reason),
                    publisher: None,
                    confirmed_unsigned: false,
                });
            }
            continue;
        }
        let cat_path = from_wide_nul_terminated(&cat_info.wszCatalogFile);
        if local_path_state(&cat_path) != LocalPathOutcome::Present {
            if failure.as_ref().is_none_or(|f| f.reason == Some("signature-unavailable")) {
                failure = Some(DetailedSignature {
                    signature: "unknown",
                    reason: Some("signature-access"),
                    publisher: None,
                    confirmed_unsigned: false,
                });
            }
            continue;
        }
        let cat_path_wide = to_wide_null(&cat_path);
        let mut wci: WINTRUST_CATALOG_INFO = unsafe { zeroed() };
        wci.cbStruct = size_of::<WINTRUST_CATALOG_INFO>() as u32;
        wci.pcwszCatalogFilePath = cat_path_wide.as_ptr();
        wci.pcwszMemberTag = tag_wide.as_ptr();
        wci.pcwszMemberFilePath = member_wide.as_ptr();
        wci.hMemberFile = handle;
        wci.pbCalculatedFileHash = hash.as_mut_ptr();
        wci.cbCalculatedFileHash = hash_len;
        wci.hCatAdmin = admin_guard.0;

        let _ = file.seek(SeekFrom::Start(0));
        let (mut attempt, _) = verify_wintrust(
            WTD_CHOICE_CATALOG,
            WINTRUST_DATA_0 { pCatalog: &mut wci },
        );
        if attempt.signature == "verified" {
            return CatalogAttempt::Found(attempt);
        }
        if attempt.signature == "invalid" {
            attempt = DetailedSignature {
                signature: "unknown",
                reason: Some("signature-trust"),
                publisher: None,
                confirmed_unsigned: false,
            };
        }
        if failure.as_ref().is_none_or(|f| f.reason == Some("signature-unavailable")) {
            failure = Some(attempt);
        }
    }

    if let Some(f) = failure {
        CatalogAttempt::Failed(f)
    } else {
        CatalogAttempt::Failed(DetailedSignature {
            signature: "unknown",
            reason: Some("signature-budget"),
            publisher: None,
            confirmed_unsigned: false,
        })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PeCertState {
    Present,
    Absent,
    Unknown,
}

fn read_u16_at(file: &mut File, pos: u64) -> Option<u16> {
    file.seek(SeekFrom::Start(pos)).ok()?;
    let mut b = [0u8; 2];
    file.read_exact(&mut b).ok()?;
    Some(u16::from_le_bytes(b))
}

fn read_u32_at(file: &mut File, pos: u64) -> Option<u32> {
    file.seek(SeekFrom::Start(pos)).ok()?;
    let mut b = [0u8; 4];
    file.read_exact(&mut b).ok()?;
    Some(u32::from_le_bytes(b))
}

/// Checks PE IMAGE_DIRECTORY_ENTRY_SECURITY (same contract as `PeCertificateTable` in JS).
pub fn pe_certificate_table(file: &mut File, file_len: u64) -> PeCertState {
    if file_len < 64 || read_u16_at(file, 0) != Some(0x5A4D) {
        return PeCertState::Unknown;
    }
    let Some(pe) = read_u32_at(file, 60).map(u64::from) else {
        return PeCertState::Unknown;
    };
    if pe < 64 || pe.saturating_add(24) > file_len || read_u32_at(file, pe) != Some(0x0000_4550) {
        return PeCertState::Unknown;
    }
    let Some(optional_size) = read_u16_at(file, pe + 20).map(u64::from) else {
        return PeCertState::Unknown;
    };
    let optional = pe + 24;
    if optional_size < 2 || optional.saturating_add(optional_size) > file_len {
        return PeCertState::Unknown;
    }
    let dir: u64 = match read_u16_at(file, optional) {
        Some(0x10B) => 96,
        Some(0x20B) => 112,
        _ => return PeCertState::Unknown,
    };
    if optional_size < dir {
        return PeCertState::Unknown;
    }
    let Some(count) = read_u32_at(file, optional + dir - 4).map(u64::from) else {
        return PeCertState::Unknown;
    };
    if count.saturating_mul(8) > optional_size - dir {
        return PeCertState::Unknown;
    }
    if count < 5 {
        return PeCertState::Absent;
    }
    let Some(offset) = read_u32_at(file, optional + dir + 32).map(u64::from) else {
        return PeCertState::Unknown;
    };
    let Some(size) = read_u32_at(file, optional + dir + 36).map(u64::from) else {
        return PeCertState::Unknown;
    };
    if offset == 0 && size == 0 {
        return PeCertState::Absent;
    }
    if offset == 0 || size < 8 || offset.saturating_add(size) > file_len {
        return PeCertState::Unknown;
    }
    PeCertState::Present
}

#[derive(Debug, Clone, Default)]
pub struct PeIdentity {
    pub is_library: bool,
    pub original_filename: Option<String>,
}

struct VersionBlock {
    key: String,
    end: usize,
    value: usize,
    bytes: usize,
    vtype: u16,
    children: usize,
}

fn parse_version_block(data: &[u8], pos: usize, limit: usize) -> Option<VersionBlock> {
    if pos + 6 > limit || limit > data.len() {
        return None;
    }
    let length = u16::from_le_bytes([data[pos], data[pos + 1]]) as usize;
    let units = u16::from_le_bytes([data[pos + 2], data[pos + 3]]) as usize;
    let vtype = u16::from_le_bytes([data[pos + 4], data[pos + 5]]);
    let end = pos.checked_add(length)?;
    if end <= pos + 6 || end > limit || vtype > 1 {
        return None;
    }
    let key_at = pos + 6;
    let mut p = key_at;
    while p + 2 <= end && p - key_at < 256 && u16::from_le_bytes([data[p], data[p + 1]]) != 0 {
        p += 2;
    }
    if p + 2 > end || u16::from_le_bytes([data[p], data[p + 1]]) != 0 {
        return None;
    }
    let mut key_u16 = Vec::with_capacity((p - key_at) / 2);
    for chunk in data[key_at..p].as_chunks::<2>().0 {
        key_u16.push(u16::from_le_bytes([chunk[0], chunk[1]]));
    }
    let key = String::from_utf16(&key_u16).ok()?;
    let value = (p + 5) & !3;
    let bytes = units.checked_mul(1 + usize::from(vtype))?;
    if bytes > 0 && value.checked_add(bytes)? > end {
        return None;
    }
    let children = (value.checked_add(bytes)?.checked_add(3)?) & !3;
    Some(VersionBlock {
        key,
        end,
        value,
        bytes,
        vtype,
        children,
    })
}

fn valid_original_filename(s: &str) -> Option<String> {
    let trimmed = s.strip_suffix('\0')?;
    if trimmed.is_empty() || trimmed.len() > 245 {
        return None;
    }
    let mut bytes = trimmed.bytes();
    let first = bytes.next()?;
    if !first.is_ascii_alphanumeric() {
        return None;
    }
    if !trimmed
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b' ' | b'.' | b'+' | b'-'))
    {
        return None;
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.ends_with(".exe") || lower.ends_with(".com") || lower.ends_with(".scr") {
        let stem_len = trimmed.len().saturating_sub(4);
        if (1..=241).contains(&stem_len) {
            return Some(trimmed.to_owned());
        }
    }
    None
}

/// Exact port of `EmbeddedImageIdentity` from `desktop/src/pc-startup-audit.cjs`:
/// reads PE DLL flag (`is_library`) and `RT_VERSION` `OriginalFilename` directly
/// from the already-opened file handle.
pub fn embedded_image_identity(file: &mut File, file_len: u64) -> Option<PeIdentity> {
    if file_len < 64 || read_u16_at(file, 0) != Some(0x5A4D) {
        return None;
    }
    let pe = u64::from(read_u32_at(file, 60)?);
    if pe < 64 || pe.checked_add(24)? > file_len || read_u32_at(file, pe) != Some(0x0000_4550) {
        return None;
    }
    let sections = usize::from(read_u16_at(file, pe + 6)?);
    let optional_size = u64::from(read_u16_at(file, pe + 20)?);
    let flags = read_u16_at(file, pe + 22)?;
    let optional = pe + 24;
    let dir: u64 = match read_u16_at(file, optional)? {
        0x10B => 96,
        0x20B => 112,
        _ => return None,
    };
    if (flags & 2) == 0
        || sections == 0
        || sections > 96
        || optional_size < dir
        || optional + optional_size + (40 * sections as u64) > file_len
    {
        return None;
    }
    if (flags & 0x2000) != 0 {
        return Some(PeIdentity {
            is_library: true,
            original_filename: None,
        });
    }

    let directories = u64::from(read_u32_at(file, optional + dir - 4)?);
    if directories < 3 || directories.checked_mul(8)? > optional_size - dir {
        return None;
    }
    let rva = u64::from(read_u32_at(file, optional + dir + 16)?);
    let size = u64::from(read_u32_at(file, optional + dir + 20)?);
    if rva == 0 || size < 16 {
        return None;
    }

    let mut base: Option<u64> = None;
    for i in 0..sections {
        let sec = optional + optional_size + 40 * (i as u64);
        let va = u64::from(read_u32_at(file, sec + 12)?);
        let raw_size = u64::from(read_u32_at(file, sec + 16)?);
        let offset = u64::from(read_u32_at(file, sec + 20)?);
        if rva >= va {
            let delta = rva - va;
            if delta.checked_add(size)? <= raw_size {
                if base.is_some() {
                    return None;
                }
                base = Some(offset.checked_add(delta)?);
            }
        }
    }
    let base = base?;
    if base.checked_add(size)? > file_len {
        return None;
    }

    let mut total_read = 0usize;
    let mut read_res = |f: &mut File, offset: u64, count: usize| -> Option<Vec<u8>> {
        if offset.checked_add(count as u64)? > size || total_read + count > 8 * 1024 * 1024 {
            return None;
        }
        total_read += count;
        f.seek(SeekFrom::Start(base + offset)).ok()?;
        let mut buf = vec![0u8; count];
        f.read_exact(&mut buf).ok()?;
        Some(buf)
    };

    let mut node: u64 = 0;
    for target_id in [16i32, 1i32, -1i32] {
        let header = read_res(file, node, 16)?;
        let named = u16::from_le_bytes([header[12], header[13]]) as usize;
        let ids = u16::from_le_bytes([header[14], header[15]]) as usize;
        if ids + named > 256 || (target_id != 16 && (named > 0 || ids != 1)) {
            return None;
        }
        let entries = read_res(file, node + 16 + (8 * named as u64), ids * 8)?;
        let mut next: Option<u64> = None;
        for n in 0..ids {
            let at = 8 * n;
            let name = u32::from_le_bytes([
                entries[at],
                entries[at + 1],
                entries[at + 2],
                entries[at + 3],
            ]);
            if target_id >= 0 && name != target_id as u32 {
                continue;
            }
            if target_id < 0 && name > 65535 {
                return None;
            }
            let ptr_val = i32::from_le_bytes([
                entries[at + 4],
                entries[at + 5],
                entries[at + 6],
                entries[at + 7],
            ]);
            if next.is_some() || (ptr_val < 0) != (target_id >= 0) {
                return None;
            }
            next = Some((ptr_val & 0x7FFF_FFFF) as u64);
        }
        node = next?;
    }

    let leaf = read_res(file, node, 16)?;
    let leaf_rva = u64::from(u32::from_le_bytes([leaf[0], leaf[1], leaf[2], leaf[3]]));
    let len = u32::from_le_bytes([leaf[4], leaf[5], leaf[6], leaf[7]]) as usize;
    if leaf_rva < rva {
        return None;
    }
    let at = leaf_rva - rva;
    if (at & 3) != 0 || !(6..=65535).contains(&len) {
        return None;
    }
    let data = read_res(file, at, len)?;
    let mut block = parse_version_block(&data, 0, len)?;
    if block.key != "VS_VERSION_INFO" || block.vtype != 0 || block.bytes != 52 {
        return None;
    }
    let sig = u32::from_le_bytes([
        data[block.value],
        data[block.value + 1],
        data[block.value + 2],
        data[block.value + 3],
    ]);
    if sig != 0xFEEF_04BD {
        return None;
    }

    for stage in 0..3 {
        let mut found: Option<VersionBlock> = None;
        let mut pos = block.children;
        while pos < block.end {
            let child = parse_version_block(&data, pos, block.end)?;
            let next_pos = (child.end + 3) & !3;
            let matches = match stage {
                0 => child.key == "StringFileInfo",
                1 => child.key.len() == 8 && child.key.bytes().all(|b| b.is_ascii_hexdigit()),
                _ => child.key == "OriginalFilename",
            };
            if matches {
                if found.is_some() || child.vtype != 1 || (stage < 2 && child.bytes > 0) {
                    return None;
                }
                found = Some(child);
            }
            if next_pos <= pos {
                break;
            }
            pos = next_pos;
        }
        block = found?;
    }

    if block.bytes == 0 || (block.bytes & 1) != 0 || block.value + block.bytes > data.len() {
        return None;
    }
    let mut u16s = Vec::with_capacity(block.bytes / 2);
    for chunk in data[block.value..block.value + block.bytes].as_chunks::<2>().0 {
        u16s.push(u16::from_le_bytes([chunk[0], chunk[1]]));
    }
    let raw_str = String::from_utf16(&u16s).ok()?;
    let original = valid_original_filename(&raw_str)?;
    Some(PeIdentity {
        is_library: false,
        original_filename: Some(original),
    })
}

pub fn open_regular_file_readonly(path: &str) -> Result<(File, HANDLE), u32> {
    let wide = to_wide_null(path);
    let raw = unsafe {
        CreateFileW(
            wide.as_ptr(),
            FILE_GENERIC_READ,
            FILE_SHARE_READ | FILE_SHARE_DELETE,
            ptr::null(),
            OPEN_EXISTING,
            FILE_FLAG_OPEN_REPARSE_POINT,
            ptr::null_mut(),
        )
    };
    if raw.is_null() || raw == INVALID_HANDLE_VALUE {
        return Err(unsafe { GetLastError() });
    }
    let file = unsafe { File::from_raw_handle(raw as RawHandle) };
    if unsafe { GetFileType(raw) } != FILE_TYPE_DISK {
        return Err(ERROR_ACCESS_DENIED);
    }
    let mut info: BY_HANDLE_FILE_INFORMATION = unsafe { zeroed() };
    if unsafe { GetFileInformationByHandle(raw, &mut info) } == 0
        || (info.dwFileAttributes & (FILE_ATTRIBUTE_REPARSE_POINT | FILE_ATTRIBUTE_DIRECTORY)) != 0
    {
        return Err(ERROR_ACCESS_DENIED);
    }
    Ok((file, raw))
}

fn has_catalog_extension(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    lower.ends_with(".exe")
        || lower.ends_with(".dll")
        || lower.ends_with(".sys")
        || lower.ends_with(".com")
        || lower.ends_with(".scr")
}

/// Core file signature verification over an opened file handle (embedded + SHA256/SHA1 catalog + PE cert table).
pub fn verify_opened_file(
    path: &str,
    file: &mut File,
    handle: HANDLE,
    budget: &mut CatalogBudget,
    deadline: Option<Instant>,
) -> Result<DetailedSignature, String> {
    if deadline_exceeded(deadline) {
        return Err("timeout".to_owned());
    }
    let path_wide = to_wide_null(path);
    let mut wfi: WINTRUST_FILE_INFO = unsafe { zeroed() };
    wfi.cbStruct = size_of::<WINTRUST_FILE_INFO>() as u32;
    wfi.pcwszFilePath = path_wide.as_ptr();
    wfi.hFile = handle;

    let _ = file.seek(SeekFrom::Start(0));
    let (embedded, check_catalog) =
        verify_wintrust(WTD_CHOICE_FILE, WINTRUST_DATA_0 { pFile: &mut wfi });
    if !check_catalog || !has_catalog_extension(path) {
        return Ok(embedded);
    }

    let file_len = match file.metadata() {
        Ok(m) => m.len(),
        Err(_) => return Ok(embedded),
    };
    if file_len > MAX_CATALOG_FILE_BYTES {
        return Ok(DetailedSignature {
            signature: "unknown",
            reason: Some("signature-budget"),
            publisher: None,
            confirmed_unsigned: false,
        });
    }

    let mut failure: Option<DetailedSignature> = None;
    for algo in ["SHA256", "SHA1"] {
        if deadline_exceeded(deadline) {
            return Err("timeout".to_owned());
        }
        if budget.exhausted(file_len) {
            return Ok(failure.unwrap_or(DetailedSignature {
                signature: "unknown",
                reason: Some("signature-budget"),
                publisher: None,
                confirmed_unsigned: false,
            }));
        }
        budget.charge(file_len);
        let call_start = Instant::now();
        let attempt = verify_catalog(file, handle, &path_wide, algo, budget, call_start, deadline);
        budget.record_elapsed(call_start.elapsed());
        match attempt {
            CatalogAttempt::Found(sig) => return Ok(sig),
            CatalogAttempt::Timeout => return Err("timeout".to_owned()),
            CatalogAttempt::Absent => {}
            CatalogAttempt::Failed(err_sig) => {
                if failure
                    .as_ref()
                    .is_none_or(|f| f.reason == Some("signature-unavailable"))
                {
                    failure = Some(err_sig);
                }
            }
        }
    }
    if let Some(f) = failure {
        return Ok(f);
    }

    Ok(match pe_certificate_table(file, file_len) {
        PeCertState::Present => DetailedSignature {
            signature: "unknown",
            reason: Some("signature-trust"),
            publisher: None,
            confirmed_unsigned: false,
        },
        PeCertState::Unknown => DetailedSignature {
            signature: "unknown",
            reason: Some("signature-format"),
            publisher: None,
            confirmed_unsigned: false,
        },
        PeCertState::Absent => {
            if embedded.reason == Some("no-embedded-signature") {
                DetailedSignature {
                    signature: "unknown",
                    reason: Some("no-system-catalog-signature"),
                    publisher: None,
                    confirmed_unsigned: true,
                }
            } else {
                embedded
            }
        }
    })
}

fn sha256_file(file: &mut File, file_len: u64, deadline: Option<Instant>) -> Result<Option<String>, String> {
    if file_len > MAX_HASH_BYTES {
        return Ok(None);
    }
    if file.seek(SeekFrom::Start(0)).is_err() {
        return Ok(None);
    }
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 65536];
    let mut total = 0u64;
    loop {
        if deadline_exceeded(deadline) {
            return Err("timeout".to_owned());
        }
        let n = match file.read(&mut buf) {
            Ok(n) => n,
            Err(_) => return Ok(None),
        };
        if n == 0 {
            break;
        }
        total += n as u64;
        if total > MAX_HASH_BYTES {
            return Ok(None);
        }
        hasher.update(&buf[..n]);
    }
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(64);
    for b in digest {
        use std::fmt::Write;
        let _ = write!(&mut hex, "{b:02x}");
    }
    Ok(Some(hex))
}

/// Batch Authenticode + publisher + SHA-256 verification (spec #9).
pub fn verify_authenticode_batch(paths: &[String], deadline: Option<Instant>) -> Result<JsonValue, String> {
    if paths.len() > MAX_BATCH_PATHS {
        return Err("too-many-paths".to_owned());
    }
    let mut budget = CatalogBudget::new();
    let mut results = Vec::with_capacity(paths.len());

    for raw_path in paths {
        if deadline_exceeded(deadline) {
            return Err("timeout".to_owned());
        }
        let p = raw_path.trim().replace('/', "\\");
        if p.is_empty() || p.len() >= 32768 {
            results.push(json!({
                "path": raw_path,
                "exists": false,
                "isReparse": false,
                "signature": "unknown",
                "publisher": JsonValue::Null,
                "sha256": JsonValue::Null,
                "reason": "unsafe-path",
            }));
            continue;
        }

        // Validate safety, local fixed drive, and intermediate reparse points BEFORE touching file data.
        match local_path_state(&p) {
            LocalPathOutcome::Missing => {
                results.push(json!({
                    "path": raw_path,
                    "exists": false,
                    "isReparse": false,
                    "signature": "unknown",
                    "publisher": JsonValue::Null,
                    "sha256": JsonValue::Null,
                    "reason": "missing",
                }));
                continue;
            }
            LocalPathOutcome::Directory => {
                results.push(json!({
                    "path": raw_path,
                    "exists": false,
                    "isReparse": false,
                    "signature": "unknown",
                    "publisher": JsonValue::Null,
                    "sha256": JsonValue::Null,
                    "reason": "directory",
                }));
                continue;
            }
            LocalPathOutcome::LeafReparse => {
                results.push(json!({
                    "path": raw_path,
                    "exists": true,
                    "isReparse": true,
                    "signature": "unknown",
                    "publisher": JsonValue::Null,
                    "sha256": JsonValue::Null,
                    "reason": "linked-path",
                }));
                continue;
            }
            LocalPathOutcome::AncestorReparse => {
                // Stop at the ancestor reparse point without probing behind the link.
                results.push(json!({
                    "path": raw_path,
                    "exists": false,
                    "isReparse": true,
                    "signature": "unknown",
                    "publisher": JsonValue::Null,
                    "sha256": JsonValue::Null,
                    "reason": "linked-path",
                }));
                continue;
            }
            LocalPathOutcome::Unknown(other) => {
                results.push(json!({
                    "path": raw_path,
                    "exists": false,
                    "isReparse": false,
                    "signature": "unknown",
                    "publisher": JsonValue::Null,
                    "sha256": JsonValue::Null,
                    "reason": other,
                }));
                continue;
            }
            LocalPathOutcome::Present => {}
        }

        if deadline_exceeded(deadline) {
            return Err("timeout".to_owned());
        }
        let Ok((mut file, handle)) = open_regular_file_readonly(&p) else {
            results.push(json!({
                "path": raw_path,
                "exists": true,
                "isReparse": false,
                "signature": "unknown",
                "publisher": JsonValue::Null,
                "sha256": JsonValue::Null,
                "reason": "path-unavailable",
            }));
            continue;
        };

        let file_len = file.metadata().map(|m| m.len()).unwrap_or(u64::MAX);
        let hash = sha256_file(&mut file, file_len, deadline)?;
        let detailed = verify_opened_file(&p, &mut file, handle, &mut budget, deadline)?;

        let sig_label = match detailed.signature {
            "verified" => "signed",
            "invalid" => "invalid",
            _ if detailed.confirmed_unsigned
                || detailed.reason == Some("no-embedded-signature")
                || (detailed.reason == Some("signature-format") && !has_catalog_extension(&p)) =>
            {
                "unsigned"
            }
            _ => "unknown",
        };

        results.push(json!({
            "path": raw_path,
            "exists": true,
            "isReparse": false,
            "signature": sig_label,
            "publisher": detailed.publisher,
            "sha256": hash,
        }));
    }

    Ok(JsonValue::Array(results))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_unsafe_unc_and_reserved_dos_paths_and_handles_multibyte_utf8() {
        assert_eq!(
            local_path_state("relative\\app.exe"),
            LocalPathOutcome::Unknown("unsafe-path")
        );
        assert_eq!(
            local_path_state("\\\\host\\share\\x.exe"),
            LocalPathOutcome::Unknown("nonlocal-path")
        );
        assert_eq!(
            local_path_state("C:\\Temp\\CON.exe"),
            LocalPathOutcome::Unknown("unsafe-path")
        );
        assert_eq!(
            local_path_state("C:\\Temp\\COM1.txt"),
            LocalPathOutcome::Unknown("unsafe-path")
        );
        assert_eq!(
            local_path_state("C:\\Temp\\LPT³.exe"),
            LocalPathOutcome::Unknown("unsafe-path")
        );
        assert_eq!(
            local_path_state("C:\\Temp\\app.exe "),
            LocalPathOutcome::Unknown("unsafe-path")
        );
        assert_eq!(
            local_path_state("C:\\Temp\\bad*name.exe"),
            LocalPathOutcome::Unknown("unsafe-path")
        );

        // Multibyte UTF-8 names where byte index 3 falls inside a multi-byte char must NEVER panic.
        for name in ["LG전자", "1인용", "A팀", "Zoé", "카카오톡", "진단도구", "화면보호기", "없음"] {
            assert!(!is_reserved_dos_name(name), "unexpected reserved: {name}");
        }
        assert!(is_reserved_dos_name("COM9"));
        assert!(is_reserved_dos_name("lpt1.exe"));
        assert!(!is_reserved_dos_name("COM0"));
        assert!(!is_reserved_dos_name("COM10"));

        // verify_authenticode_batch blocks UNC without hitting network or returning exists=true.
        let batch = verify_authenticode_batch(&["\\\\host\\share\\x.exe".to_owned()], None).unwrap();
        let row = &batch.as_array().unwrap()[0];
        assert_eq!(row["exists"], false);
        assert_eq!(row["isReparse"], false);
        assert_eq!(row["signature"], "unknown");
        assert_eq!(row["sha256"], JsonValue::Null);
        assert_eq!(row["reason"], "nonlocal-path");

        // Ancestor reparse point (C:\Users\All Users -> C:\ProgramData) must report exists=false, isReparse=true
        // without traversing behind the link.
        let ancestor_missing = "C:\\Users\\All Users\\__SYNK_MISSING__.exe";
        if local_path_state(ancestor_missing) == LocalPathOutcome::AncestorReparse {
            let anc = verify_authenticode_batch(&[ancestor_missing.to_owned()], None).unwrap();
            let arow = &anc.as_array().unwrap()[0];
            assert_eq!(arow["exists"], false);
            assert_eq!(arow["isReparse"], true);
            assert_eq!(arow["reason"], "linked-path");
            assert_eq!(arow["sha256"], JsonValue::Null);
        }

        // Expired deadline must cancel cooperatively with Err("timeout").
        let expired = Some(Instant::now());
        assert_eq!(
            verify_authenticode_batch(&["C:\\Windows\\System32\\notepad.exe".to_owned()], expired)
                .unwrap_err(),
            "timeout"
        );
    }

    #[test]
    fn catalog_budget_accumulates_only_catalog_call_duration() {
        let mut budget = CatalogBudget::new();
        // Time spent before any catalog lookup must NOT consume catalog budget.
        std::thread::sleep(Duration::from_millis(25));
        assert_eq!(budget.elapsed_ms(), 0);
        assert!(!budget.exhausted(1024));

        budget.record_elapsed(Duration::from_millis(1200));
        assert_eq!(budget.elapsed_ms(), 1200);
        assert!(!budget.exhausted(1024));

        budget.record_elapsed(Duration::from_millis(1800));
        assert!(budget.exhausted(1024));
    }

    #[test]
    fn validates_original_filename_rules() {
        assert_eq!(
            valid_original_filename("chrome.exe\0").as_deref(),
            Some("chrome.exe")
        );
        assert_eq!(
            valid_original_filename("RtkAudUService64.exe\0").as_deref(),
            Some("RtkAudUService64.exe")
        );
        assert_eq!(valid_original_filename("no-nul.exe"), None);
        assert_eq!(valid_original_filename("bad.dll\0"), None);
        assert_eq!(valid_original_filename("..\\evil.exe\0"), None);
    }
}
