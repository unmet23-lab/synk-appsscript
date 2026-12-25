/* 서울에서 해가 뜨고 지는 시각과 그때 해가 선 자리. 자정부터 센 분으로 돌려준다 */
const LAT = 37.5665, LON = 126.978, rad = Math.PI / 180, deg = 180 / Math.PI;
function solar(date, minute) {
  const [y, m, d] = date.split('-').map(Number), jd = Date.UTC(y, m - 1, d) / 86400000 + 2440587.5 + (minute - 540) / 1440, c = (jd - 2451545) / 36525;
  const L = (280.46646 + c * 36000.76983) % 360, M = 357.52911 + c * 35999.05029, e = .016708634 - c * .000042037;
  const C = Math.sin(M * rad) * (1.914602 - c * .004817) + Math.sin(2 * M * rad) * .019993, lam = L + C - .00569 - .00478 * Math.sin((125.04 - 1934.136 * c) * rad), eps = 23.439291 - c * .0130042;
  const dec = Math.asin(Math.sin(eps * rad) * Math.sin(lam * rad)), y2 = Math.tan(eps / 2 * rad) ** 2;
  const eot = 4 * deg * (y2 * Math.sin(2 * L * rad) - 2 * e * Math.sin(M * rad) + 4 * e * y2 * Math.sin(M * rad) * Math.cos(2 * L * rad) - .5 * y2 * y2 * Math.sin(4 * L * rad) - 1.25 * e * e * Math.sin(2 * M * rad));
  return { dec, noon: 720 - 4 * LON - eot + 540 };
}
export function sun(date) {
  const { dec, noon } = solar(date, 720), h = deg * Math.acos(Math.cos(90.833 * rad) / (Math.cos(LAT * rad) * Math.cos(dec)) - Math.tan(LAT * rad) * Math.tan(dec)) * 4;
  return { rise: Math.round(noon - h), noon: Math.round(noon), set: Math.round(noon + h) };
}
/* 높이(지평선 0)와 방위(북 0, 동 90) */
export function sunAt(date, minute) {
  const { dec, noon } = solar(date, minute), H = (minute - noon) / 4 * rad, alt = Math.asin(Math.sin(LAT * rad) * Math.sin(dec) + Math.cos(LAT * rad) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(LAT * rad) - Math.sin(LAT * rad) * Math.cos(H));
  return { alt: alt * deg, az: (az * deg + 360) % 360 };
}
