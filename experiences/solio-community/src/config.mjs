import { readConfig } from '../../synk-account/src/core.mjs';
import { accountOrigin } from '../../genie/public-host/config.mjs';

export { accountOrigin };

/**
 * 같은 출처 /id/config.json의 공개 설정을 읽어 커뮤니티 서버 함수 주소와 공개 키를 정한다.
 * 지니 공개 판(genieAccountMeta)과 같은 검사를 한다.
 */
export function communityAccountConfig(raw, expected, pageUrl) {
  const portal = new URL('/id/', pageUrl);
  const origin = accountOrigin(expected);
  const config = readConfig(raw, portal.href);
  const key = config.supabasePublishableKey;
  if (accountOrigin(config.supabaseUrl) !== origin || accountOrigin(config.accountApiUrl) !== origin ||
      (raw.portalUrl && new URL(raw.portalUrl).href !== portal.href) ||
      typeof key !== 'string' || key.length > 4096 ||
      !(/^(?:sb_publishable_[A-Za-z0-9_-]{8,}|[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.test(key))) {
    throw new Error('INVALID_PUBLIC_ACCOUNT_CONFIG');
  }
  return { apiBase: origin + '/functions/v1', authUrl: origin, apikey: key, portalUrl: portal.href };
}
