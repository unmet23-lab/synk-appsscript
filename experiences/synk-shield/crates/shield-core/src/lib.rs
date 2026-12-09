//! SYNK Shield 코어: 신호등 집계, 시그니처 룰 엔진, 파일 스캐너(경로 안전·압축·대용량),
//! 청크 AEAD 격리 금고(.synkq), URL 기본 안전 규칙, 공용 도구(JCS, DPAPI, 해시).
//! 외부 전송 코드 0건(Zero-Cloud).
pub mod dpapi;
pub mod jcs;
pub mod util;
pub mod yara;
pub mod pathsafe;
pub mod scanner;
pub mod vault;
pub mod ops;
pub mod signal;
pub mod url;
pub use ops::dispatch;
