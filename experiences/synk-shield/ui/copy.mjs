// SYNK Shield「PC 보안」방 화면 문구 한 곳.
// FIXED는 WaveB 설계서 v0.5 5.3절 하단 줄 문구와 5.4절 네온 확정 문구표를 원문 그대로 옮긴 것이다(창작·변형 금지).
// SUPPORT는 확정 문구표에 없는 화면 이름표(칸 제목, 날짜 이름표)만 담는다. 두 묶음 모두 가운뎃점, 줄표, 빗금, 느낌표를 쓰지 않는다.

export const FIXED = Object.freeze({
  roomTitle: 'PC 보안',
  roomSubtitle: 'SYNK Shield',
  heroTitle: '내 PC와 개인정보, AI 도구 보안까지 한곳에서 지킵니다.',
  heroSub: '파일과 개인정보를 밖으로 보내지 않고 이 기기 안에서 바로 검사합니다.',

  buttons: Object.freeze({
    checkNow: '지금 바로 점검하기',
    pickScan: '파일이나 폴더 골라 검사',
    maskPaste: '개인정보 가리고 붙여넣기',
    unmask: '원래 값으로 되돌리기',
    clearPseudo: '가명 기록 즉시 비우기',
    quarantine: '안전하게 격리하기',
    restore: '원래 자리로 복원',
    restoreRename: '다른 이름으로 복원',
    restorePick: '다른 폴더로 복원',
    deleteForever: '격리 파일 영구 삭제',
    updateRules: '보안 규칙 최신화',
    mcpProtectOn: 'AI 도구 보호 켜기',
    restoreAllConfig: '모든 설정 원래대로 되돌리기',
    resetPins: '보호 목록 다시 초기화',
    openWindowsSecurity: 'Windows 보안 열기',
    checkPermissions: '권한 설정 확인',
    openSecretSpot: '비밀키 자리 열기',
    reviewChanges: '변경 내용 확인',
    extendTtl: '시간 15분 늘리기',
    acknowledge: '확인함',
  }),

  tabs: Object.freeze({
    pc: 'PC 보안',
    apps: '앱과 AI 도구',
    privacy: '개인정보 방패',
    vault: '격리 금고',
  }),

  badges: Object.freeze({
    ok: '확인된 위험 없음',
    caution: '확인 필요',
    danger: '즉시 중단 권장',
    unknown: '확인하지 못함',
  }),

  summaryUnknown: '일부 항목을 확인하지 못했습니다. 상세 목록을 살펴봐 주세요.',

  clipboard: Object.freeze({
    banner: '복사한 내용에서 개인정보 {count}건이 감지되었습니다. 가리고 붙여넣을까요?',
    manualCopy: '가린 글이 복사되었습니다. 직접 붙여넣어 주세요.',
    passwordManager: '비밀번호 관리자에서 복사한 항목은 읽지 않고 자동으로 건너뜁니다.',
    osHistory: 'Windows 클립보드 기록이나 클라우드 동기화가 켜져 있으면 복사 순간의 원문이 OS 기록에 남을 수 있습니다.',
  }),

  tray: Object.freeze({
    on: 'PC 보안 켜짐',
    off: '보호 꺼짐',
  }),

  notices: Object.freeze({
    fallback: '기본 가림으로 동작 중',
    integrity: '보안 엔진 무결성 확인에 실패해 보호와 외부 전송을 멈췄습니다. 솔리오를 다시 설치하거나 복구해 주세요.',
    alreadyLatest: '이미 최신 보안 규칙입니다.',
    oneDrive: '이 PC에 내려받지 않은 클라우드 항목이라 검사하지 않았습니다.',
    unsupported: '이 형식은 아직 지원하지 않아 확인하지 못했습니다.',
    restoreConflict: '같은 이름의 파일이 이미 있거나 원래 폴더를 찾지 못했습니다. 다른 이름이나 폴더로 복원해 주세요.',
    unpinnedPython: '버전이 고정되지 않아 정확한 취약점 확인이 어렵습니다.',
    severityUnspecified: '위험 등급이 표기되지 않은 취약점이 발견되었습니다. 내용을 확인해 주세요.',
    mcpSharedConfirm: '이 PC의 모든 솔리오 계정에 공통 적용되는 AI 도구 설정입니다. 계속할까요?',
    rugPull: '이 AI 도구의 설명이 이전에 확인한 내용과 달라졌습니다. 실행하기 전에 변경된 내용을 확인해 주세요.',
    deepfake: '합성 의심 신호가 높습니다. 송금이나 회신 전에 공식 번호나 가족에게 직접 확인해 주세요.',
  }),

  // 오류 코드별 사람 안내(5.4절 폴백·예외·복구, MCP 경고, 오류 안내 문구)
  errors: Object.freeze({
    ACCESS_UNAVAILABLE: '다른 프로그램이 사용 중이거나 접근 권한이 없어 검사하지 못했습니다.',
    FILE_MISSING_OR_REMOVED: '파일이 이동되었거나 보안 프로그램에 의해 먼저 제거되었습니다.',
    QUARANTINE_DELETE_FAILED: '파일이 사용 중이라 원본을 옮기지 못했습니다. 프로그램을 닫고 다시 시도해 주세요.',
    VAULT_KEY_UNAVAILABLE: '격리 금고 열쇠를 열지 못해 기존 파일을 보호한 채 작업을 멈췄습니다.',
    HARD_LINK_WARNING: '이 파일은 다른 자리에도 연결되어 있습니다. 격리 전 연결된 위치를 확인해 주세요.',
    MCP_INJECTION_BLOCKED: '새 AI 도구의 설명에서 의심스러운 지시 문구가 감지되어 실행을 보류했습니다.',
    MCP_PIN_TAMPERED: 'AI 도구 보호 목록의 무결성 확인에 실패해 모든 도구 실행을 보류했습니다. 보호 목록 다시 초기화로 다시 등록할 수 있습니다.',
    MCP_LOCK_TIMEOUT: '다른 AI 도구가 설정을 갱신하는 중이라 잠시 뒤 다시 시도해 주세요.',
    AUTH_CHANGED: '로그인 계정이 바뀌어 검사를 멈추고 임시 기록을 지웠습니다.',
    SIGNATURE_INVALID: '보안 규칙 서명이 맞지 않아 적용하지 않았습니다. 잠시 뒤 다시 시도해 주세요.',
    BUNDLE_DOWNGRADE: '이전 버전의 보안 규칙은 안전을 위해 적용하지 않았습니다.',
    BUNDLE_EXPIRED: '유효 기간이 지난 보안 규칙 파일이라 적용하지 않았습니다.',
    BUNDLE_COMPILE_FAILED: '새 보안 규칙을 불러오지 못해 기존 규칙을 그대로 유지했습니다.',
    BUNDLE_STALE: '보안 규칙이 오래되었습니다. 보안 규칙 최신화로 갱신해 주세요.',
    UNSAFE_PATH: '연결 폴더나 네트워크 경로, 예약 장치 이름은 안전을 위해 검사하지 않았습니다.',
    FILE_CHANGED: '검사한 뒤 파일 내용이 바뀌어 격리를 멈췄습니다. 다시 검사해 주세요.',
    ZIP_BOMB_SUSPECT: '압축 해제 크기가 비정상적으로 커서 검사를 멈췄습니다.',
    ARCHIVE_LIMIT: '압축 용량이나 중첩 제한을 넘어 전체를 확인하지 못했습니다.',
    SCAN_TIMEOUT: '파일 검사 시간이 길어져 안전하게 멈췄습니다.',
    SIZE_LIMIT: '용량이 커서 앞뒤 핵심 구간만 검사했습니다.',
    EGRESS_GUARD_DOWN: '개인정보 보호 엔진에 오류가 생겨 안전을 위해 외부 전송을 멈췄습니다.',
    EGRESS_UNMASK_FAILED: '응답의 개인정보 복원 검증에 실패해 결과를 버렸습니다.',
    ALREADY_UP_TO_DATE: '이미 최신 보안 규칙입니다.',
    ONEDRIVE_PLACEHOLDER: '이 PC에 내려받지 않은 클라우드 항목이라 검사하지 않았습니다.',
    UNSUPPORTED_FORMAT: '이 형식은 아직 지원하지 않아 확인하지 못했습니다.',
    RESTORE_CONFLICT: '같은 이름의 파일이 이미 있거나 원래 폴더를 찾지 못했습니다. 다른 이름이나 폴더로 복원해 주세요.',
    UNPINNED_DEPENDENCY: '버전이 고정되지 않아 정확한 취약점 확인이 어렵습니다.',
    SEVERITY_UNSPECIFIED: '위험 등급이 표기되지 않은 취약점이 발견되었습니다. 내용을 확인해 주세요.',
    MCP_RUG_PULL: '이 AI 도구의 설명이 이전에 확인한 내용과 달라졌습니다. 실행하기 전에 변경된 내용을 확인해 주세요.',
  }),

  // 5.3절 하단 프라이버시 상태 줄 원문
  privacyLine: '모든 검사는 이 기기 안에서 오프라인으로 진행됩니다. 보안 규칙을 최신화할 때만 단방향으로 규칙 파일을 받습니다.',
});

// 확정 문구표에 없는 화면 이름표(칸 제목, 날짜 이름표). 문장 안내는 만들지 않는다.
export const SUPPORT = Object.freeze({
  rulesDate: '보안 규칙',
  dbDate: '취약점 자료',
  ccBy: 'CC BY 4.0 출처',
  previewInput: '가릴 글',
  previewOutput: '가린 글',
  clipboardTtl: '가명 기록 남은 시간',
  minutes: '분',
  quarantineCount: '격리 파일',
  otherCompartment: '다른 칸 참고',
  countUnit: '건',
  lineUnit: '번째 줄',
  sections: Object.freeze({
    pc: Object.freeze({ antivirus: '등록된 백신', firewall: '방화벽과 화면 잠금', extension: '브라우저 확장', download: '다운로드 파일', large: '큰 설치 파일' }),
    apps: Object.freeze({ mcp: 'AI 도구 설정', secret: '프로젝트 비밀키', python: '파이썬 의존성', cve: '프로젝트 취약점' }),
    vault: Object.freeze({ empty: '격리한 파일이 없습니다.' }),
  }),
});

// 상태 문자열(Rust shield-core 신호등과 같다)
export const STATUS = Object.freeze(['ok', 'caution', 'danger', 'unknown']);
export const SIGNAL_COLORS = Object.freeze({ danger: '#DC2626', caution: '#D97706', unknown: '#6B7280', safe: '#16A34A' });

export function fill(template, values) {
  return String(template).replace(/\{(\w+)\}/g, (m, k) => (values && k in values ? String(values[k]) : m));
}
