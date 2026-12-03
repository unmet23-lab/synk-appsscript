//! RGB24 → yuv420p(BT.709 제한 범위) 변환. 파이프 대역폭을 절반(6.2MB → 3.1MB/1080p)으로 줄이고
//! FFmpeg 단일 스레드 swscale 변환을 없앤다. 정적 베이스는 YUV로도 캐시하고, 프레임마다 바뀐
//! 영역(dirty rect)만 다시 변환한다.

// 16.16 고정소수점 계수(BT.709, Y 16~235 · C 16~240)
const YR: i32 = 11966;
const YG: i32 = 40254;
const YB: i32 = 4064;
const UR: i32 = -6596;
const UG: i32 = -22189;
const UB: i32 = 28784;
const VR: i32 = 28784;
const VG: i32 = -26145;
const VB: i32 = -2639;

#[inline(always)]
fn y_of(r: i32, g: i32, b: i32) -> u8 {
    (((YR * r + YG * g + YB * b + 32768) >> 16) + 16) as u8
}

#[inline(always)]
fn uv_of(r: i32, g: i32, b: i32) -> (u8, u8) {
    let u = ((UR * r + UG * g + UB * b + 32768) >> 16) + 128;
    let v = ((VR * r + VG * g + VB * b + 32768) >> 16) + 128;
    (u.clamp(16, 240) as u8, v.clamp(16, 240) as u8)
}

pub fn yuv420_len(w: usize, h: usize) -> usize {
    w * h + 2 * (w / 2) * (h / 2)
}

/// 짝수로 맞춘 변환 영역 [x0, x1) × [y0, y1).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Region {
    pub x0: usize,
    pub y0: usize,
    pub x1: usize,
    pub y1: usize,
}

impl Region {
    /// 임의 사각형(x, y, w, h)을 화면 안 짝수 경계로 넓혀 맞춘다.
    pub fn aligned(x: i32, y: i32, w: i32, h: i32, fw: usize, fh: usize) -> Option<Region> {
        let x0 = (x.max(0) as usize) & !1;
        let y0 = (y.max(0) as usize) & !1;
        let x1 = (((x + w).max(0) as usize + 1) & !1).min(fw);
        let y1 = (((y + h).max(0) as usize + 1) & !1).min(fh);
        (x0 < x1 && y0 < y1).then_some(Region { x0, y0, x1, y1 })
    }
}

/// 두 줄(ry, ry+1)의 [x0, x1) 구간을 변환한다. y0/y1: 해당 두 줄의 Y 행, u/v: 해당 크로마 행.
#[inline(always)]
fn convert_row_pair(s0: &[u8], s1: &[u8], y0: &mut [u8], y1: &mut [u8], u: &mut [u8], v: &mut [u8]) {
    for (((((a, b), ya), yb), uo), vo) in s0
        .chunks_exact(6)
        .zip(s1.chunks_exact(6))
        .zip(y0.chunks_exact_mut(2))
        .zip(y1.chunks_exact_mut(2))
        .zip(u.iter_mut())
        .zip(v.iter_mut())
    {
        let (r0, g0, b0) = (a[0] as i32, a[1] as i32, a[2] as i32);
        let (r1, g1, b1) = (a[3] as i32, a[4] as i32, a[5] as i32);
        let (r2, g2, b2) = (b[0] as i32, b[1] as i32, b[2] as i32);
        let (r3, g3, b3) = (b[3] as i32, b[4] as i32, b[5] as i32);
        ya[0] = y_of(r0, g0, b0);
        ya[1] = y_of(r1, g1, b1);
        yb[0] = y_of(r2, g2, b2);
        yb[1] = y_of(r3, g3, b3);
        let (uu, vv) = uv_of((r0 + r1 + r2 + r3 + 2) >> 2, (g0 + g1 + g2 + g3 + 2) >> 2, (b0 + b1 + b2 + b3 + 2) >> 2);
        *uo = uu;
        *vo = vv;
    }
}

/// 영역을 변환한다. threads>1이면 가로 띠로 나눠 동시에 처리한다.
pub fn convert_region(src: &[u8], w: usize, h: usize, dst: &mut [u8], r: Region, threads: usize) {
    debug_assert!(w % 2 == 0 && h % 2 == 0 && r.x0 % 2 == 0 && r.y0 % 2 == 0 && r.x1 % 2 == 0 && r.y1 % 2 == 0);
    assert_eq!(src.len(), w * h * 3);
    assert_eq!(dst.len(), yuv420_len(w, h));
    let cw = w / 2;
    let (yp, rest) = dst.split_at_mut(w * h);
    let (up, vp) = rest.split_at_mut(cw * (h / 2));
    // 크로마 행 단위로 묶는다(한 크로마 행 = 두 Y 행).
    let c0 = r.y0 / 2;
    let c1 = r.y1 / 2;
    let rows = c1 - c0;
    let threads = threads.clamp(1, rows.max(1));
    let per = rows.div_ceil(threads);
    let yband = &mut yp[r.y0 * w..r.y1 * w];
    let uband = &mut up[c0 * cw..c1 * cw];
    let vband = &mut vp[c0 * cw..c1 * cw];
    let sband = &src[r.y0 * w * 3..r.y1 * w * 3];
    let work = |s: &[u8], y: &mut [u8], u: &mut [u8], v: &mut [u8]| {
        let n = u.len() / cw;
        for k in 0..n {
            let s0 = &s[(2 * k) * w * 3..(2 * k + 1) * w * 3];
            let s1 = &s[(2 * k + 1) * w * 3..(2 * k + 2) * w * 3];
            let (ya, yb) = y[2 * k * w..(2 * k + 2) * w].split_at_mut(w);
            convert_row_pair(
                &s0[r.x0 * 3..r.x1 * 3],
                &s1[r.x0 * 3..r.x1 * 3],
                &mut ya[r.x0..r.x1],
                &mut yb[r.x0..r.x1],
                &mut u[k * cw + r.x0 / 2..k * cw + r.x1 / 2],
                &mut v[k * cw + r.x0 / 2..k * cw + r.x1 / 2],
            );
        }
    };
    if threads == 1 {
        work(sband, yband, uband, vband);
        return;
    }
    std::thread::scope(|sc| {
        let it = sband
            .chunks(per * 2 * w * 3)
            .zip(yband.chunks_mut(per * 2 * w))
            .zip(uband.chunks_mut(per * cw))
            .zip(vband.chunks_mut(per * cw));
        for (((s, y), u), v) in it {
            let work = &work;
            sc.spawn(move || work(s, y, u, v));
        }
    });
}

/// 베이스 RGB와 비교해 16픽셀(2줄) 블록 단위로 달라진 곳만 변환한다.
/// dst에는 base_rgb를 변환한 YUV 베이스가 이미 들어 있어야 한다.
pub fn convert_region_diff(src: &[u8], base_rgb: &[u8], w: usize, h: usize, dst: &mut [u8], r: Region) -> usize {
    const BLOCK: usize = 16;
    assert_eq!(src.len(), w * h * 3);
    assert_eq!(base_rgb.len(), src.len());
    assert_eq!(dst.len(), yuv420_len(w, h));
    let cw = w / 2;
    let (yp, rest) = dst.split_at_mut(w * h);
    let (up, vp) = rest.split_at_mut(cw * (h / 2));
    let mut converted = 0usize;
    for cy in r.y0 / 2..r.y1 / 2 {
        let (ra, rb) = (2 * cy * w * 3, (2 * cy + 1) * w * 3);
        let (y_row, y_row2) = yp[2 * cy * w..(2 * cy + 2) * w].split_at_mut(w);
        let mut x = r.x0;
        while x < r.x1 {
            let end = (x + BLOCK).min(r.x1);
            let (a0, a1) = (ra + x * 3, ra + end * 3);
            let (b0, b1) = (rb + x * 3, rb + end * 3);
            if src[a0..a1] != base_rgb[a0..a1] || src[b0..b1] != base_rgb[b0..b1] {
                convert_row_pair(
                    &src[a0..a1],
                    &src[b0..b1],
                    &mut y_row[x..end],
                    &mut y_row2[x..end],
                    &mut up[cy * cw + x / 2..cy * cw + end / 2],
                    &mut vp[cy * cw + x / 2..cy * cw + end / 2],
                );
                converted += end - x;
            }
            x = end;
        }
    }
    converted * 2
}

/// 화면 전체 변환.
pub fn rgb_to_yuv420p(src: &[u8], w: usize, h: usize, dst: &mut [u8], threads: usize) {
    assert!(w % 2 == 0 && h % 2 == 0);
    convert_region(src, w, h, dst, Region { x0: 0, y0: 0, x1: w, y1: h }, threads);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn solid(c: [u8; 3]) -> (u8, u8, u8) {
        let (w, h) = (8, 6);
        let src: Vec<u8> = (0..w * h).flat_map(|_| c).collect();
        let mut dst = vec![0u8; yuv420_len(w, h)];
        rgb_to_yuv420p(&src, w, h, &mut dst, 3);
        let n = w * h;
        assert!(dst[..n].iter().all(|&v| v == dst[0]));
        (dst[0], dst[n], dst[n + n / 4])
    }

    #[test]
    fn bt709_limited_range_reference_colors() {
        assert_eq!(solid([0, 0, 0]), (16, 128, 128));
        assert_eq!(solid([255, 255, 255]), (235, 128, 128));
        let (y, u, v) = solid([255, 0, 0]); // BT.709 빨강 ≈ (63, 102, 240)
        assert!((y as i32 - 63).abs() <= 1 && (u as i32 - 102).abs() <= 1 && v == 240, "{y} {u} {v}");
        let (y, u, v) = solid([0xF5, 0xC4, 0x45]); // SYNK 골드
        assert!(y > 170 && u < 128 && v > 128, "{y} {u} {v}");
    }

    #[test]
    fn threaded_and_regions_equal_full_single_thread() {
        let (w, h) = (64, 38);
        let src: Vec<u8> = (0..w * h * 3).map(|i| (i * 7 % 251) as u8).collect();
        let mut a = vec![0u8; yuv420_len(w, h)];
        let mut b = vec![0u8; yuv420_len(w, h)];
        rgb_to_yuv420p(&src, w, h, &mut a, 1);
        rgb_to_yuv420p(&src, w, h, &mut b, 7);
        assert_eq!(a, b);
        // 영역 두 개로 나눠 변환해도 같다
        let mut c = vec![0u8; yuv420_len(w, h)];
        convert_region(&src, w, h, &mut c, Region::aligned(0, 0, 33, 38, w, h).unwrap(), 3);
        convert_region(&src, w, h, &mut c, Region::aligned(33, 0, 31, 38, w, h).unwrap(), 2);
        assert_eq!(a, c);
        assert_eq!(Region::aligned(3, 5, 10, 10, w, h), Some(Region { x0: 2, y0: 4, x1: 14, y1: 16 }));
        // 베이스 대비 차분 변환: 일부 픽셀만 바꾼 프레임이 전체 변환과 같고, 변환량은 줄어든다.
        let mut frame = src.clone();
        for i in (5 * w * 3 + 30)..(5 * w * 3 + 45) {
            frame[i] = 255 - frame[i];
        }
        let mut d = a.clone(); // 베이스 YUV
        let n = convert_region_diff(&frame, &src, w, h, &mut d, Region { x0: 0, y0: 0, x1: w, y1: h });
        let mut e = vec![0u8; yuv420_len(w, h)];
        rgb_to_yuv420p(&frame, w, h, &mut e, 1);
        assert_eq!(d, e);
        assert!(n > 0 && n < w * h / 4, "변환 픽셀 {n}");
        assert_eq!(Region::aligned(-10, -10, 5, 5, w, h), None);
    }
}

#[cfg(test)]
mod perf {
    #[test]
    #[ignore]
    fn conversion_speed() {
        let (w, h) = (1920, 1080);
        let src: Vec<u8> = (0..w * h * 3).map(|i| (i * 7 % 251) as u8).collect();
        let mut dst = vec![0u8; super::yuv420_len(w, h)];
        for t in [1, 2, 4, 8] {
            let t0 = std::time::Instant::now();
            for _ in 0..100 {
                super::rgb_to_yuv420p(&src, w, h, &mut dst, t);
            }
            eprintln!("threads={t}: {:.3}ms/frame", t0.elapsed().as_secs_f64() * 10.0);
        }
    }
}
