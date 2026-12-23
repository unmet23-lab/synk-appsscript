import { replyCodeSay } from '../office-auto-reply-model.mjs';

export const BRIEF_QUERY_MAX = 120;
/* 메일 비서 전용 오류 안내. 기존 발송 연결·SNS 페이지 문구와 섞이지 않게 분리한다 */
const BRIEF_CODE_SAY = Object.freeze({
  MAIL_QUERY: '조회 요청을 이해하지 못했습니다. 「지난달 거래처별 문의 내용 정리해 줘」처럼 적어 주세요.',
  MAIL_CONNECT: '메일 읽기 연결이 없습니다. 사무실에서 Gmail이나 Outlook을 먼저 연결해 주세요.',
  MAIL_NETWORK: '메일 서비스에 닿지 못했습니다. 잠시 뒤 다시 해 주세요.',
  MAIL_CHANGED: '연결한 메일 계정이 바뀌었습니다. 사무실에서 메일을 다시 연결해 주세요.',
  MAIL_NOT_FOUND: '그 메일을 찾지 못했습니다. 다시 조회한 뒤 시도해 주세요.',
  MAIL_RECONNECT: '메일 읽기 연결이 끊겼습니다. 사무실에서 Gmail이나 Outlook을 다시 연결해 주세요.',
  MAIL_STORAGE: '메일 보고를 저장하거나 열 수 없습니다. 이 기기의 암호화 설정을 확인한 후 다시 시도해 주세요.',
  BUSY: '이전 요청을 처리하고 있습니다. 잠시 후 다시 시도해 주세요.',
  DUPLICATE: '이미 답장 초안이 있는 메일입니다. 초안 목록에서 확인해 주세요.',
  SECRET_DETECTED: '비밀번호나 로그인 키로 보이는 글이 있어 하지 않았습니다. 그 부분을 지운 뒤 다시 해 주세요.',
});
const BRIEF_ONLY_SAY = Object.freeze({
  MAIL_CONNECT: '메일 읽기 연결이 없습니다. 위에서 Gmail이나 Outlook을 먼저 연결해 주세요.',
  MAIL_CHANGED: '연결을 완료하지 못했습니다. 기존에 연결한 계정을 선택해 주세요.',
  MAIL_RECONNECT: '메일 읽기 연결이 끊겼습니다. 위에서 Gmail이나 Outlook을 다시 연결해 주세요.',
  MAIL_SCOPE: '메일 읽기 권한이 필요합니다. 다시 연결할 때 메일 읽기 권한을 허용해 주세요.',
  MAIL_CONFIG: '메일 연결 설정이 준비되지 않았습니다. 설정을 확인한 뒤 이 화면에서 연결해 주세요.',
  CANCELLED: '메일 연결을 취소했습니다.',
  MAIL_CANCELLED: '메일 연결을 취소했습니다.',
  OAUTH_CANCELLED: '메일 연결을 취소했습니다.',
});
export const briefSayCode = (code, action, only = false) => {
  if (only && BRIEF_ONLY_SAY[code]) return BRIEF_ONLY_SAY[code];
  if (action === 'ar-brief-connect') return BRIEF_ONLY_SAY[code] || BRIEF_CODE_SAY[code] || replyCodeSay(code, 'channel-connect');
  if (action === 'ar-brief-disconnect') return BRIEF_ONLY_SAY[code] || BRIEF_CODE_SAY[code] || replyCodeSay(code, 'channel-disconnect');
  return (String(action || '').startsWith('mail-brief') && BRIEF_CODE_SAY[code])
    || (['MAIL_QUERY', 'MAIL_CONNECT', 'MAIL_NOT_FOUND'].includes(code) ? BRIEF_CODE_SAY[code] : '')
    || replyCodeSay(code, action);
};

export const classifySayFallback = (code, action, onlyMode) => {
  if (action === 'ar-brief-connect') {
    if (code === 'CANCELLED') return '메일 연결을 취소했습니다.';
    if (typeof code === 'string' && /MISMATCH|DIFFERENT|ACCOUNT|ADDRESS|BLOCK/.test(code)) {
      return '연결된 계정과 다른 주소여서 새 연결을 차단했습니다. 같은 계정으로 다시 연결하거나 먼저 연결을 해제해 주세요.';
    }
    return '메일함을 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.';
  }
  if (
    action !== 'mail-brief-classify'
    && action !== 'mail-brief-plan'
    && action !== 'mail-brief-skip'
    && action !== 'mail-brief-coach'
    && action !== 'mail-brief-delegate'
  ) return '';
  if (code === 'MAIL_CONNECT') return onlyMode ? '위에서 Gmail이나 Outlook 메일함을 먼저 연결해 주세요.' : '사무실에서 메일함 연결을 먼저 켜 주세요.';
  if (code === 'MAIL_RECONNECT') return onlyMode ? '메일 읽기 권한이 만료되었습니다. 위에서 계정을 다시 연결해 주세요.' : '메일 읽기 권한이 만료되었습니다. 사무실에서 계정을 다시 연결해 주세요.';
  if (code === 'MAIL_CONFIG') return onlyMode ? '메일 연결 설정이 올바르지 않거나 준비되지 않았습니다. 설정을 확인한 뒤 이 화면에서 연결해 주세요.' : '메일 연결 설정이 올바르지 않거나 준비되지 않았습니다. 사무실에서 메일 설정을 확인해 주세요.';
  if (code === 'MAIL_NETWORK') return '네트워크 연결이 불안정해 메일을 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.';
  if (code === 'MAIL_CHANGED') return '메일함 상태가 바뀌었습니다. 다시 정리해 최신 목록을 확인해 주세요.';
  if (code === 'MAIL_NOT_FOUND') return '원본 메일을 찾을 수 없습니다. 메일함에서 삭제되었거나 이동되었을 수 있습니다.';
  if (code === 'MAIL_STORAGE') return '메일 보고를 저장하거나 열 수 없습니다. 이 기기의 암호화 설정을 확인한 후 다시 시도해 주세요.';
  if (code === 'MAIL_LIMIT') return '메일 요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.';
  if (code === 'BUSY') return '메일 비서가 이미 정리 중입니다. 잠시만 기다려 주세요.';
  if (action === 'mail-brief-plan') return '일정 설정을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.';
  if (action === 'mail-brief-skip') return '완료 제안을 닫지 못했습니다. 잠시 후 다시 시도해 주세요.';
  if (action === 'mail-brief-coach') return '내 답장 방식 설정을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.';
  if (action === 'mail-brief-delegate') return '비서 검토를 요청하지 못했습니다. 잠시 후 다시 시도해 주세요.';
  return '메일 분류를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.';
};
