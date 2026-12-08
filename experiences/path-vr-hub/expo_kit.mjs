// Offline Expo & Language School Print Kit (A4 Stand Poster + Pocket Mini QR Card)
// and Booth Kiosk Staff Configurator. Pure browser Canvas 2D, zero server calls.
import { COPY, pickLang } from './copy.mjs?v=4';
import { DEFAULT_BOOTH_IDLE_SEC, MIN_BOOTH_IDLE_SEC, MAX_BOOTH_IDLE_SEC } from './booth_mode.mjs?v=4';
import { drawQrToCanvas } from './qr_svg.mjs?v=4';

export const A4_W = 1240;
export const A4_H = 1754;
export const MINI_W = 1050;
export const MINI_H = 600;
export const KIT_IDLE_PRESETS = Object.freeze([15, 30, 60, 120]);

const FONT = "SUIT, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
const LATIN = "InterTight, SUIT, sans-serif";

const WORKPLACE_IDS = Object.freeze(['hotel', 'trade', 'medical', 'kbeauty', 'cafe', 'startup', 'airport', 'care']);

export const KIT_COPY = Object.freeze({
  ko: {
    openBtn: '현장 키트',
    modalTitle: '박람회와 어학당 현장 키트',
    modalSub: '해외 박람회 부스나 어학당 교실에서 바로 인쇄해 세워 둘 포스터, 배포 카드, 키오스크 주소를 한 번에 준비합니다.',
    printSectionTitle: '인쇄용 현장 자료 저장',
    a4Btn: 'A4 부스 포스터 저장',
    miniBtn: '미니 QR 초대 카드 저장',
    a4SavedToast: 'A4 부스 스탠드 포스터를 저장했습니다',
    miniSavedToast: '포켓 미니 QR 카드를 저장했습니다',
    kioskSectionTitle: '부스 태블릿 키오스크 주소 만들기',
    langLabel: '기본 언어',
    idleLabel: '대기 화면 전환 시간',
    attractLabel: '처음 열 때 대기 화면 바로 띄우기',
    copyUrlBtn: '키오스크 주소 복사',
    openKioskBtn: '새 창에서 키오스크 열기',
    copiedToast: '키오스크 주소를 복사했습니다',
    secUnit: '{sec}초',
    a4Kicker: 'SYNK PATH 한국 일터 실사 VR 체험존',
    a4Headline: '한국 일터의 첫 출근, 지금 휴대폰으로 바로 겪어 보세요',
    a4Sub: '실제 한국어 동료와 손님을 마주 보고 직접 말하며 연습하는 여덟 가지 실전 체험',
    a4StepsHead: '현장 체험 순서',
    a4Steps: [
      '01  아래 QR을 휴대폰 카메라로 비추세요',
      '02  내 모국어를 고르고 끌리는 한국 일터를 열어 보세요',
      '03  실사 인물과 한국어로 대화하고 체험 카드를 저장하세요',
    ],
    a4ScanLabel: '카메라로 QR을 비춰 바로 시작',
    miniKicker: 'SYNK PATH 실사 VR 초대 카드',
    miniTitle: '한국 일터 첫 출근, 3분 실사 체험',
    miniSub: '호텔, 무역, 병원, K-뷰티, 카페, IT, 인천공항, 면접까지 휴대폰에서 바로 말하며 연습하세요.',
    miniScan: 'QR 스캔 후 바로 시작',
  },
  mn: {
    openBtn: 'Үзэсгэлэнгийн багц',
    modalTitle: 'Үзэсгэлэн ба хэлний сургалтын багц',
    modalSub: 'Үзэсгэлэнгийн талбай эсвэл сургалтын танхимд шууд хэвлэн ашиглах A4 зурагт хуудас, QR карт ба киоск холбоосыг нэг дор бэлдэнэ.',
    printSectionTitle: 'Хэвлэх материал татах',
    a4Btn: 'A4 стенд постер татах',
    miniBtn: 'Мини QR урилга карт татах',
    a4SavedToast: 'A4 стенд постерыг хадгаллаа',
    miniSavedToast: 'Мини QR картыг хадгаллаа',
    kioskSectionTitle: 'Киоск таблетын холбоос бэлдэх',
    langLabel: 'Үндсэн хэл',
    idleLabel: 'Хүлээлгийн хугацаа',
    attractLabel: 'Нээхэд шууд хүлээлгийн дэлгэц харуулах',
    copyUrlBtn: 'Киоск холбоос хуулах',
    openKioskBtn: 'Шинэ цонхонд нээх',
    copiedToast: 'Киоск холбоосыг хууллаа',
    secUnit: '{sec} сек',
    a4Kicker: 'SYNK PATH Солонгос ажлын бодит VR бүс',
    a4Headline: 'Солонгос дахь анхны ажлын өдрөө утсаараа шууд туршаарай',
    a4Sub: 'Дэлгэц дээрх хүнтэй солонгосоор шууд ярьж дадлага хийх найман бодит орчин',
    a4StepsHead: 'Турших дараалал',
    a4Steps: [
      '01  Доорх QR кодыг утасныхаа камераар уншуулаарай',
      '02  Эх хэлээ сонгоод сонирхсон ажлын байраа нээгээрэй',
      '03  Солонгосоор ярьж дуусаад өөрийн туршлагын картаа хадгалаарай',
    ],
    a4ScanLabel: 'Камераар QR уншуулж шууд эхлээрэй',
    miniKicker: 'SYNK PATH Бодит VR урилга',
    miniTitle: 'Солонгос ажлын эхний өдөр, 3 минутын туршлага',
    miniSub: 'Зочид буудал, худалдаа, эмнэлэг, K-Beauty, кафе, IT, Инчон нисэх буудал, ярилцлагыг утсаараа туршаарай.',
    miniScan: 'QR уншуулж шууд эхлэх',
  },
  en: {
    openBtn: 'Booth Kit',
    modalTitle: 'Expo & School Print Kit',
    modalSub: 'Generate print-ready A4 stand posters, pocket QR handout cards, and preset kiosk tablet URLs right in your browser.',
    printSectionTitle: 'Download printable booth assets',
    a4Btn: 'Save A4 stand poster',
    miniBtn: 'Save mini QR handout card',
    a4SavedToast: 'Saved A4 booth stand poster PNG',
    miniSavedToast: 'Saved pocket mini QR card PNG',
    kioskSectionTitle: 'Build kiosk tablet link',
    langLabel: 'Default language',
    idleLabel: 'Idle reset timeout',
    attractLabel: 'Open straight into the attract screen',
    copyUrlBtn: 'Copy kiosk link',
    openKioskBtn: 'Launch kiosk in new tab',
    copiedToast: 'Copied kiosk link',
    secUnit: '{sec}s',
    a4Kicker: 'SYNK PATH Live Korean Workplace VR Zone',
    a4Headline: 'Try your first day at a Korean workplace on your phone',
    a4Sub: 'Eight live-action Korean speaking scenarios across hospitality, trade, clinic, beauty, cafe, IT, airport, and care.',
    a4StepsHead: 'How to try at this booth',
    a4Steps: [
      '01  Scan the QR code below with your phone camera',
      '02  Pick your language and open any Korean workplace',
      '03  Speak Korean face-to-face and save your shift card',
    ],
    a4ScanLabel: 'Scan with camera to start now',
    miniKicker: 'SYNK PATH Live VR Invite',
    miniTitle: 'Your first Korean shift in 3 minutes',
    miniSub: 'Hotel, Trade, Clinic, K-Beauty, Cafe, IT Startup, Incheon Airport, and Care Interview right on your phone.',
    miniScan: 'Scan QR to start',
  },
  vi: {
    openBtn: 'Bộ công cụ sự kiện',
    modalTitle: 'Bộ in ấn sự kiện và trung tâm tiếng Hàn',
    modalSub: 'Tạo ngay poster đứng A4, thẻ mời QR bỏ túi và đường dẫn máy tính bảng kiosk ngay trên trình duyệt.',
    printSectionTitle: 'Tải tài liệu in ấn tại quầy',
    a4Btn: 'Lưu poster đứng A4',
    miniBtn: 'Lưu thẻ mời QR bỏ túi',
    a4SavedToast: 'Đã lưu poster đứng A4',
    miniSavedToast: 'Đã lưu thẻ mời QR bỏ túi',
    kioskSectionTitle: 'Tạo đường dẫn chế độ Kiosk',
    langLabel: 'Ngôn ngữ mặc định',
    idleLabel: 'Thời gian chờ tự làm mới',
    attractLabel: 'Mở ngay màn hình chờ khi khởi chạy',
    copyUrlBtn: 'Sao chép đường dẫn Kiosk',
    openKioskBtn: 'Mở Kiosk ở tab mới',
    copiedToast: 'Đã sao chép đường dẫn Kiosk',
    secUnit: '{sec} giây',
    a4Kicker: 'Khu trải nghiệm SYNK PATH VR thực cảnh',
    a4Headline: 'Trải nghiệm ngày đầu làm việc tại Hàn Quốc ngay trên điện thoại',
    a4Sub: 'Tám không gian đối thoại tiếng Hàn thực cảnh từ khách sạn, xuất nhập khẩu, bệnh viện đến sân bay Incheon.',
    a4StepsHead: 'Cách trải nghiệm tại quầy',
    a4Steps: [
      '01  Quét mã QR bên dưới bằng camera điện thoại',
      '02  Chọn ngôn ngữ của bạn và mở một nơi làm việc Hàn Quốc',
      '03  Đối thoại trực tiếp bằng tiếng Hàn và lưu thẻ trải nghiệm',
    ],
    a4ScanLabel: 'Quét mã QR để bắt đầu ngay',
    miniKicker: 'Thẻ mời trải nghiệm SYNK PATH VR',
    miniTitle: '3 phút nhập vai ngày đầu làm việc tại Hàn Quốc',
    miniSub: 'Khách sạn, Xuất nhập khẩu, Phòng khám, K-Beauty, Cà phê, IT, Sân bay Incheon và Phỏng vấn.',
    miniScan: 'Quét QR để bắt đầu',
  },
});

function pad2(n) {
  return String(n).padStart(2, '0');
}

function isoStamp(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitFont(ctx, text, weight, start, min, family, maxW) {
  let px = start;
  for (; px > min; px -= 1) {
    ctx.font = `${weight} ${px}px ${family}`;
    if (ctx.measureText(text).width <= maxW) break;
  }
  ctx.font = `${weight} ${px}px ${family}`;
  return px;
}

function wrapLines(ctx, text, maxW, maxLines = 2) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return [];
  const words = raw.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const cand = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(cand).width <= maxW) { cur = cand; continue; }
    if (lines.length === maxLines - 1) {
      let clip = cur ? `${cur} ${w}` : w;
      while (clip.length > 1 && ctx.measureText(`${clip}…`).width > maxW) clip = clip.slice(0, -1).trimEnd();
      lines.push(`${clip}…`);
      return lines;
    }
    if (cur) { lines.push(cur); cur = w; }
    else { lines.push(w); cur = ''; }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, maxLines);
}

// Shrink the font 2px at a time from maxPx to minPx and keep the largest size whose wrapped lines
// fit within maxLines without any ellipsis. Only when even minPx overflows, fall back to wrapLines.
function fitWrappedLines(ctx, text, weight, maxPx, minPx, family, maxW, maxLines = 2) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  for (let px = maxPx; px >= minPx; px -= 2) {
    ctx.font = `${weight} ${px}px ${family}`;
    const lines = wrapLines(ctx, raw, maxW, maxLines);
    const fits = lines.join(' ') === raw
      && lines.every((line) => !line.endsWith('…') && ctx.measureText(line).width <= maxW);
    if (fits) return { px, lines };
  }
  ctx.font = `${weight} ${minPx}px ${family}`;
  return { px: minPx, lines: wrapLines(ctx, raw, maxW, maxLines) };
}

export function buildKioskLaunchUrl({
  origin = 'https://synk.im',
  pathname = '/path/vr/',
  lang = 'ko',
  idleSec = DEFAULT_BOOTH_IDLE_SEC,
  startAttract = true,
} = {}) {
  const code = pickLang(lang);
  const rawIdle = Number(idleSec);
  const clamped = Number.isFinite(rawIdle) && rawIdle > 0
    ? Math.min(MAX_BOOTH_IDLE_SEC, Math.max(MIN_BOOTH_IDLE_SEC, Math.round(rawIdle)))
    : DEFAULT_BOOTH_IDLE_SEC;
  const params = new URLSearchParams();
  params.set('booth', '1');
  if (code !== 'ko') params.set('lang', code);
  if (clamped !== DEFAULT_BOOTH_IDLE_SEC) params.set('idle', String(clamped));
  if (startAttract) params.set('attract', '1');
  const cleanOrigin = String(origin || 'https://synk.im').replace(/\/+$/, '');
  const rawPath = String(pathname || '/path/vr/');
  const cleanPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  return `${cleanOrigin}${cleanPath}?${params.toString()}`;
}

export function buildA4PosterModel({ lang = 'ko', date = new Date() } = {}) {
  const code = pickLang(lang);
  const kc = KIT_COPY[code];
  const hub = COPY[code];
  const qrUrl = code === 'ko' ? 'https://synk.im/path/vr/' : `https://synk.im/path/vr/?lang=${code}`;
  const jobs = WORKPLACE_IDS.map((id) => ({
    id,
    title: hub.cards[id]?.title || id,
    place: hub.cards[id]?.place || '',
  }));
  return {
    width: A4_W,
    height: A4_H,
    lang: code,
    filename: `synk-path-a4-poster-${code}-${isoStamp(date)}.png`,
    kicker: kc.a4Kicker,
    headline: kc.a4Headline,
    sub: kc.a4Sub,
    jobs,
    stepsHead: kc.a4StepsHead,
    steps: kc.a4Steps,
    scanLabel: kc.a4ScanLabel,
    qrUrl,
    notice: hub.notice,
  };
}

export function renderA4PosterCanvas(model, doc = globalThis.document) {
  const canvas = doc.createElement('canvas');
  canvas.width = model.width;
  canvas.height = model.height;
  const ctx = canvas.getContext('2d');
  const W = model.width;
  const H = model.height;
  const L = 76;
  const innerW = W - L * 2;

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#120f0c');
  bg.addColorStop(0.5, '#191410');
  bg.addColorStop(1, '#100d0a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.5, 160, 40, W * 0.5, 160, 620);
  glow.addColorStop(0, 'rgba(232, 198, 128, 0.24)');
  glow.addColorStop(1, 'rgba(232, 198, 128, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 680);

  roundRect(ctx, 34, 34, W - 68, H - 68, 30);
  ctx.strokeStyle = 'rgba(232, 198, 128, 0.36)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#e8c680';
  ctx.font = `700 24px ${LATIN}`;
  ctx.fillText(model.kicker, L, 114);

  ctx.fillStyle = '#f6efe2';
  const headFit = fitWrappedLines(ctx, model.headline, 800, 54, 34, FONT, innerW, 2);
  const headStep = Math.round(headFit.px * 1.26);
  let y = 186;
  for (const line of headFit.lines) {
    ctx.font = `800 ${headFit.px}px ${FONT}`;
    ctx.fillText(line, L, y);
    y += headStep;
  }

  ctx.fillStyle = '#d9cdb8';
  ctx.font = `500 24px ${FONT}`;
  const subLines = wrapLines(ctx, model.sub, innerW, 2);
  y += 6;
  for (const line of subLines) {
    ctx.fillText(line, L, y);
    y += 34;
  }

  // 8-workplace 2x4 grid chips
  y += 26;
  const colGap = 20;
  const colW = Math.floor((innerW - colGap) / 2);
  const rowH = 88;
  model.jobs.forEach((job, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = L + col * (colW + colGap);
    const ry = y + row * (rowH + 16);
    roundRect(ctx, x, ry, colW, rowH, 18);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 198, 128, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#f6efe2';
    fitFont(ctx, job.title, 700, 24, 18, FONT, colW - 36);
    ctx.fillText(job.title, x + 18, ry + 38);

    ctx.fillStyle = '#bdb2a0';
    fitFont(ctx, job.place, 500, 17, 13, FONT, colW - 36);
    ctx.fillText(job.place, x + 18, ry + 68);
  });

  // Steps + Oversized scannable QR card
  const botY = y + 4 * (rowH + 16) + 34;
  const qrBox = 390;
  const leftW = innerW - qrBox - 38;

  ctx.fillStyle = '#9cdbd1';
  ctx.font = `700 24px ${FONT}`;
  ctx.fillText(model.stepsHead, L, botY + 28);

  let sy = botY + 64;
  for (const st of model.steps) {
    roundRect(ctx, L, sy, leftW, 92, 20);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(156, 219, 209, 0.28)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#f6efe2';
    ctx.font = `600 22px ${FONT}`;
    const sLines = wrapLines(ctx, st, leftW - 36, 2);
    let ly = sy + (sLines.length === 1 ? 54 : 38);
    for (const ln of sLines) {
      ctx.fillText(ln, L + 18, ly);
      ly += 30;
    }
    sy += 108;
  }

  const qrX = W - L - qrBox;
  roundRect(ctx, qrX, botY + 12, qrBox, qrBox + 68, 28);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  drawQrToCanvas(ctx, model.qrUrl, qrX + 24, botY + 34, qrBox - 48, { dark: '#110e0b', light: '#ffffff' });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#110e0b';
  fitFont(ctx, model.scanLabel, 700, 21, 15, FONT, qrBox - 32);
  ctx.fillText(model.scanLabel, qrX + qrBox / 2, botY + qrBox + 46);

  // Footer
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e8c680';
  ctx.font = `700 22px ${LATIN}`;
  ctx.fillText(model.qrUrl, L, H - 96);
  ctx.fillStyle = '#9f9484';
  ctx.font = `500 18px ${FONT}`;
  ctx.fillText(model.notice, L, H - 62);

  return canvas;
}

export function buildMiniCardModel({ lang = 'ko', date = new Date() } = {}) {
  const code = pickLang(lang);
  const kc = KIT_COPY[code];
  const hub = COPY[code];
  const qrUrl = code === 'ko' ? 'https://synk.im/path/vr/' : `https://synk.im/path/vr/?lang=${code}`;
  return {
    width: MINI_W,
    height: MINI_H,
    lang: code,
    filename: `synk-path-mini-card-${code}-${isoStamp(date)}.png`,
    kicker: kc.miniKicker,
    title: kc.miniTitle,
    sub: kc.miniSub,
    scanLabel: kc.miniScan,
    qrUrl,
    notice: hub.notice,
  };
}

export function renderMiniCardCanvas(model, doc = globalThis.document) {
  const canvas = doc.createElement('canvas');
  canvas.width = model.width;
  canvas.height = model.height;
  const ctx = canvas.getContext('2d');
  const W = model.width;
  const H = model.height;

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#14110e');
  bg.addColorStop(1, '#1f1913');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  roundRect(ctx, 24, 24, W - 48, H - 48, 26);
  ctx.strokeStyle = 'rgba(232, 198, 128, 0.42)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const qrSize = 310;
  const qrX = W - 64 - qrSize;
  const qrY = 76;
  const leftW = qrX - 96;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#e8c680';
  ctx.font = `700 22px ${LATIN}`;
  ctx.fillText(model.kicker, 64, 108);

  ctx.fillStyle = '#f6efe2';
  const titleFit = fitWrappedLines(ctx, model.title, 800, 44, 28, FONT, leftW, 2);
  const titleStep = Math.round(titleFit.px * 1.28);
  let y = 176;
  for (const line of titleFit.lines) {
    ctx.font = `800 ${titleFit.px}px ${FONT}`;
    ctx.fillText(line, 64, y);
    y += titleStep;
  }

  ctx.fillStyle = '#d9cdb8';
  ctx.font = `500 22px ${FONT}`;
  const sLines = wrapLines(ctx, model.sub, leftW, 3);
  y += 14;
  for (const line of sLines) {
    ctx.fillText(line, 64, y);
    y += 32;
  }

  ctx.fillStyle = '#9cdbd1';
  ctx.font = `700 20px ${LATIN}`;
  ctx.fillText(model.qrUrl, 64, H - 104);
  ctx.fillStyle = '#9f9484';
  ctx.font = `500 16px ${FONT}`;
  ctx.fillText(model.notice, 64, H - 68);

  roundRect(ctx, qrX, qrY, qrSize, qrSize + 56, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  drawQrToCanvas(ctx, model.qrUrl, qrX + 20, qrY + 20, qrSize - 40, { dark: '#110e0b', light: '#ffffff' });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#110e0b';
  fitFont(ctx, model.scanLabel, 700, 19, 14, FONT, qrSize - 24);
  ctx.fillText(model.scanLabel, qrX + qrSize / 2, qrY + qrSize + 36);

  return canvas;
}

export async function renderA4PosterBlob(model, doc = globalThis.document) {
  if (!doc?.createElement) return null;
  try {
    if (doc.fonts?.ready) await doc.fonts.ready;
    const canvas = renderA4PosterCanvas(model, doc);
    return await new Promise((resolve) => {
      try { canvas.toBlob((b) => resolve(b), 'image/png'); } catch { resolve(null); }
    });
  } catch {
    return null;
  }
}

export async function renderMiniCardBlob(model, doc = globalThis.document) {
  if (!doc?.createElement) return null;
  try {
    if (doc.fonts?.ready) await doc.fonts.ready;
    const canvas = renderMiniCardCanvas(model, doc);
    return await new Promise((resolve) => {
      try { canvas.toBlob((b) => resolve(b), 'image/png'); } catch { resolve(null); }
    });
  } catch {
    return null;
  }
}
