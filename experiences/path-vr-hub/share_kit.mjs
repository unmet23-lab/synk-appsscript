// Shared mobile one-tap image & link sharing helper for SYNK PATH live VR screens.
// Uses Web Share API (with PNG file when supported), and falls back cleanly to download + link copy.

export function canNativeFileShare(nav = globalThis.navigator) {
  if (!nav || typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return false;
  if (typeof File !== 'function') return false;
  try {
    const probe = new File(['x'], 'probe.png', { type: 'image/png' });
    return Boolean(nav.canShare({ files: [probe] }));
  } catch {
    return false;
  }
}

export async function copyTextSafe(text, { nav = globalThis.navigator, doc = globalThis.document } = {}) {
  const value = String(text || '');
  if (!value) return false;
  if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
    try {
      await nav.clipboard.writeText(value);
      return true;
    } catch {
      // fall through to textarea fallback
    }
  }
  if (!doc || !doc.body || typeof doc.createElement !== 'function') return false;
  try {
    const ta = doc.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.left = '-9999px';
    doc.body.appendChild(ta);
    ta.select();
    const ok = typeof doc.execCommand === 'function' ? Boolean(doc.execCommand('copy')) : false;
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export function triggerBlobDownload(blob, filename, doc = globalThis.document) {
  if (!blob || !doc || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return false;
  const href = URL.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = href;
  a.download = filename;
  doc.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => {
    try {
      URL.revokeObjectURL(href);
    } catch {
      // ignore revoke errors
    }
  }, 1500);
  return true;
}

/**
 * Shares a generated PNG Blob via Web Share API on mobile devices,
 * or falls back cleanly to downloading the PNG and copying the URL on desktop.
 * Returns { ok, mode: 'file-share' | 'link-share' | 'download-and-copy' | 'download-only' | 'cancelled' | 'error' }.
 */
export async function sharePngOrLink(
  { blob, filename, title, text, url },
  { nav = globalThis.navigator, doc = globalThis.document } = {}
) {
  const shareUrl = String(url || '');
  const shareTitle = String(title || 'SYNK PATH');
  const shareText = String(text || '');

  // 1. Mobile native file share (KakaoTalk, Instagram Story, Telegram, AirDrop, etc.)
  if (blob && typeof File === 'function' && nav && typeof nav.share === 'function' && typeof nav.canShare === 'function') {
    try {
      const file = new File([blob], filename || 'synk-path-card.png', { type: 'image/png' });
      const payload = { files: [file], title: shareTitle, text: shareText };
      if (shareUrl) payload.url = shareUrl;
      const shareData = nav.canShare(payload)
        ? payload
        : nav.canShare({ files: [file] })
          ? { files: [file] }
          : null;
      if (shareData) {
        await nav.share(shareData);
        return { ok: true, mode: 'file-share' };
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return { ok: false, mode: 'cancelled' };
      // fall through to link share or download+copy
    }
  }

  // 2. Native text/URL share if no file share support (still save PNG first if provided)
  if (blob) {
    triggerBlobDownload(blob, filename || 'synk-path-card.png', doc);
  }
  const copied = shareUrl ? await copyTextSafe(shareUrl, { nav, doc }) : false;
  if (blob && copied) return { ok: true, mode: 'download-and-copy' };
  if (blob) return { ok: true, mode: 'download-only' };
  if (copied) return { ok: true, mode: 'link-copied' };
  return { ok: false, mode: 'error' };
}

export const SHARE_LABELS = Object.freeze({
  ko: {
    shareCard: '카드 바로 공유',
    copyLink: '주소 복사',
    sharedOk: '카드를 공유했습니다',
    savedAndCopied: '카드를 저장하고 주소를 복사했습니다',
    savedOnly: '카드를 저장했습니다',
    linkCopied: '주소를 복사했습니다',
    shareCancelled: '공유를 취소했습니다',
    shareError: '공유하지 못했습니다. 다시 눌러 주세요',
  },
  mn: {
    shareCard: 'Карт шууд хуваалцах',
    copyLink: 'Холбоос хуулах',
    sharedOk: 'Картыг хуваалцлаа',
    savedAndCopied: 'Картыг хадгалж, холбоосыг хууллаа',
    savedOnly: 'Картыг хадгаллаа',
    linkCopied: 'Холбоосыг хууллаа',
    shareCancelled: 'Хуваалцахыг цуцаллаа',
    shareError: 'Хуваалцаж чадсангүй. Дахин оролдоно уу',
  },
  en: {
    shareCard: 'Share card now',
    copyLink: 'Copy link',
    sharedOk: 'Shared your card',
    savedAndCopied: 'Saved card and copied link',
    savedOnly: 'Saved your card',
    linkCopied: 'Link copied',
    shareCancelled: 'Share cancelled',
    shareError: 'Could not share right now. Please try again',
  },
  vi: {
    shareCard: 'Chia sẻ thẻ ngay',
    copyLink: 'Sao chép liên kết',
    sharedOk: 'Đã chia sẻ thẻ của bạn',
    savedAndCopied: 'Đã lưu thẻ và sao chép liên kết',
    savedOnly: 'Đã lưu thẻ của bạn',
    linkCopied: 'Đã sao chép liên kết',
    shareCancelled: 'Đã hủy chia sẻ',
    shareError: 'Không thể chia sẻ lúc này. Hãy thử lại',
  },
  zh: {
    shareCard: '马上分享卡片',
    copyLink: '复制链接',
    sharedOk: '已分享卡片',
    savedAndCopied: '已保存卡片并复制链接',
    savedOnly: '已保存卡片',
    linkCopied: '已复制链接',
    shareCancelled: '已取消分享',
    shareError: '暂时无法分享，请再试一次',
  },
  uz: {
    shareCard: 'Kartani ulashish',
    copyLink: 'Havolani nusxalash',
    sharedOk: 'Karta ulashildi',
    savedAndCopied: 'Karta saqlandi, havola nusxalandi',
    savedOnly: 'Karta saqlandi',
    linkCopied: 'Havola nusxalandi',
    shareCancelled: 'Ulashish bekor qilindi',
    shareError: 'Hozir ulashib boʻlmadi. Qaytadan urinib koʻring',
  },
});
