import { PATH_APP_URL } from '../applications.mjs';
import { platformPublicEntry } from '../platform-entry.mjs';
import { platformRoute } from '../platform-home.mjs';
import { solioLegacyHash } from '../platform-solio.mjs';
import { PLATFORM_ALLOWED_HASHES } from '../platform-login-return.mjs';
import { PORTAL_SHIFT_URL } from '../../../../desktop/renderer/portal-entry.mjs';

const ALLOWED_HASH_SET = new Set(PLATFORM_ALLOWED_HASHES);

export function isExplicitPlatformRouteHash(rawHash = '') {
  if (typeof rawHash !== 'string') return false;
  const trimmed = rawHash.trim();
  if (!trimmed || trimmed === '#' || trimmed === '#home') return false;
  const legacy = solioLegacyHash(trimmed);
  const candidate = legacy || (trimmed.startsWith('#') ? trimmed : `#${trimmed}`);
  const parsed = platformRoute(candidate);
  return parsed.page !== 'home' || Boolean(parsed.query);
}

export function normalizePortalReturnHash(rawHash = '') {
  if (typeof rawHash !== 'string') return '#home';
  const trimmed = rawHash.trim();
  if (!trimmed || trimmed === '#') return '#home';
  const legacy = solioLegacyHash(trimmed);
  if (legacy && ALLOWED_HASH_SET.has(legacy)) return legacy;
  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  const [withoutQuery = '#home'] = withHash.split(/[?]/, 1);
  const [singleHash = ''] = withoutQuery.slice(1).split('#', 1);
  if (!singleHash) return '#home';
  const candidate = `#${singleHash}`;
  if (ALLOWED_HASH_SET.has(candidate)) return candidate;
  const parsed = platformRoute(candidate);
  const pageHash = `#${parsed.page}`;
  return ALLOWED_HASH_SET.has(pageHash) ? pageHash : '#home';
}

export function resolveWebPurposeTarget(purposeId, { identity = null } = {}) {
  if (purposeId === 'shift') {
    return {
      id: 'shift',
      kind: 'new-tab',
      external: true,
      href: PORTAL_SHIFT_URL,
      trackAppId: null,
    };
  }
  if (purposeId === 'world') {
    const verifiedIdentity = identity?.signedIn === true && identity.status === 'signed-in' ? identity : null;
    return {
      id: 'world',
      kind: 'new-tab',
      external: true,
      href: platformPublicEntry('world', verifiedIdentity),
      trackAppId: 'world',
    };
  }
  if (purposeId === 'path') {
    return {
      id: 'path',
      kind: 'same-tab',
      external: false,
      href: PATH_APP_URL,
      trackAppId: 'path',
    };
  }
  if (purposeId === 'solio') {
    return {
      id: 'solio',
      kind: 'hash',
      external: false,
      hash: '#solio',
      trackAppId: null,
    };
  }
  if (purposeId === 'home') {
    return {
      id: 'home',
      kind: 'hash',
      external: false,
      hash: '#home',
      trackAppId: null,
    };
  }
  return null;
}

export function createPortalNavigation({
  win, onNavigateExternal, onReplaceExternal, onNavigateHash, onOpenNewTab, onEnsureEnteredRoute,
}) {
  const navigateExternal = typeof onNavigateExternal === 'function'
    ? onNavigateExternal
    : href => {
      win?.location?.assign?.(href);
    };

  const replaceExternal = typeof onReplaceExternal === 'function'
    ? onReplaceExternal
    : typeof onNavigateExternal === 'function'
      ? onNavigateExternal
      : href => {
        if (typeof win?.location?.replace === 'function') {
          win.location.replace(href);
        } else {
          win?.location?.assign?.(href);
        }
      };

  const navigateHash = typeof onNavigateHash === 'function'
    ? onNavigateHash
    : nextHash => {
      if (win?.location) {
        if (win.location.hash !== nextHash) {
          win.location.hash = nextHash;
        } else {
          onEnsureEnteredRoute?.();
        }
      }
    };

  const openNewTab = typeof onOpenNewTab === 'function'
    ? onOpenNewTab
    : href => {
      const popup = win?.open?.('about:blank', '_blank');
      if (!popup) {
        return {
          ok: false,
          code: 'POPUP_BLOCKED',
          message: '새 창이 차단됐어요. 브라우저에서 새 창을 허용한 뒤 다시 눌러 주세요.',
        };
      }
      try {
        popup.opener = null;
        popup.location.replace(href);
        return { ok: true };
      } catch {
        try {
          popup.close?.();
        } catch {
          // 차단된 팝업 닫기 실패는 무시한다.
        }
        return {
          ok: false,
          code: 'POPUP_FAILED',
          message: '선택한 화면을 열지 못했어요. 다시 시도해 주세요.',
        };
      }
    };

  function readCurrentHash() {
    return typeof win?.location?.hash === 'string' ? win.location.hash : '';
  }

  return { navigateExternal, replaceExternal, navigateHash, openNewTab, readCurrentHash };
}
