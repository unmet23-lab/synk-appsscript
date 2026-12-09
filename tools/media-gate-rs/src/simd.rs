//! x86_64 AVX2 / SSE2 런타임 분기 SIMD 커널 + 포터블 스칼라 폴백.
//!
//! 모든 공개 함수는 AVX2, SSE2, 스칼라 세 경로가 비트 단위(또는 수치 동일)로 일치하도록 설계한다.

/// 현재 실행 환경에서 활성화된 SIMD 수준을 돌려준다.
pub fn active_simd_level() -> &'static str {
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    {
        if std::arch::is_x86_feature_detected!("avx2") {
            return "avx2";
        }
        if std::arch::is_x86_feature_detected!("sse2") {
            return "sse2";
        }
    }
    "scalar"
}

/// AVX2 또는 SSE2 SIMD 경로가 활성화되는지 여부.
pub fn has_simd() -> bool {
    active_simd_level() != "scalar"
}

// ============================================================================
// 1. sad_u8: 바이트 슬라이스 절대 차분 합 (AVX2 32B / SSE2 16B / 스칼라)
// ============================================================================

pub fn sad_u8(a: &[u8], b: &[u8]) -> u64 {
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    {
        if std::arch::is_x86_feature_detected!("avx2") {
            return unsafe { sad_u8_avx2(a, b) };
        }
        if std::arch::is_x86_feature_detected!("sse2") {
            return unsafe { sad_u8_sse2(a, b) };
        }
    }
    sad_u8_scalar(a, b)
}

#[inline]
pub fn sad_u8_scalar(a: &[u8], b: &[u8]) -> u64 {
    let n = a.len().min(b.len());
    let mut sum = 0u64;
    for i in 0..n {
        sum += a[i].abs_diff(b[i]) as u64;
    }
    sum
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
pub unsafe fn sad_u8_avx2(a: &[u8], b: &[u8]) -> u64 {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    let n = a.len().min(b.len());
    let mut acc = _mm256_setzero_si256();
    let mut i = 0usize;
    let ap = a.as_ptr();
    let bp = b.as_ptr();

    while i + 32 <= n {
        let va = _mm256_loadu_si256(ap.add(i) as *const __m256i);
        let vb = _mm256_loadu_si256(bp.add(i) as *const __m256i);
        acc = _mm256_add_epi64(acc, _mm256_sad_epu8(va, vb));
        i += 32;
    }

    let lo = _mm256_castsi256_si128(acc);
    let hi = _mm256_extracti128_si256(acc, 1);
    let mut acc128 = _mm_add_epi64(lo, hi);

    if i + 16 <= n {
        let va = _mm_loadu_si128(ap.add(i) as *const __m128i);
        let vb = _mm_loadu_si128(bp.add(i) as *const __m128i);
        acc128 = _mm_add_epi64(acc128, _mm_sad_epu8(va, vb));
        i += 16;
    }

    let mut lanes = [0u64; 2];
    _mm_storeu_si128(lanes.as_mut_ptr() as *mut __m128i, acc128);
    let mut total = lanes[0] + lanes[1];
    while i < n {
        total += (*ap.add(i)).abs_diff(*bp.add(i)) as u64;
        i += 1;
    }
    total
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "sse2")]
pub unsafe fn sad_u8_sse2(a: &[u8], b: &[u8]) -> u64 {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    let n = a.len().min(b.len());
    let mut acc = _mm_setzero_si128();
    let mut i = 0usize;
    let ap = a.as_ptr();
    let bp = b.as_ptr();

    while i + 16 <= n {
        let va = _mm_loadu_si128(ap.add(i) as *const __m128i);
        let vb = _mm_loadu_si128(bp.add(i) as *const __m128i);
        acc = _mm_add_epi64(acc, _mm_sad_epu8(va, vb));
        i += 16;
    }

    let mut lanes = [0u64; 2];
    _mm_storeu_si128(lanes.as_mut_ptr() as *mut __m128i, acc);
    let mut total = lanes[0] + lanes[1];
    while i < n {
        total += (*ap.add(i)).abs_diff(*bp.add(i)) as u64;
        i += 1;
    }
    total
}

// ============================================================================
// 2. sad_block_8x8: 8x8 블록 매칭 광학 흐름용 PSADBW 커널
// ============================================================================

#[inline]
pub fn sad_block_8x8(prev: &[u8], prev_stride: usize, nxt: &[u8], nxt_stride: usize) -> u32 {
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    {
        if std::arch::is_x86_feature_detected!("avx2") {
            return unsafe { sad_block_8x8_avx2(prev, prev_stride, nxt, nxt_stride) };
        }
        if std::arch::is_x86_feature_detected!("sse2") {
            return unsafe { sad_block_8x8_sse2(prev, prev_stride, nxt, nxt_stride) };
        }
    }
    sad_block_8x8_scalar(prev, prev_stride, nxt, nxt_stride)
}

#[inline]
pub fn sad_block_8x8_scalar(prev: &[u8], prev_stride: usize, nxt: &[u8], nxt_stride: usize) -> u32 {
    assert!(prev.len() >= 7 * prev_stride + 8 && nxt.len() >= 7 * nxt_stride + 8);
    let mut sum = 0u32;
    for r in 0..8 {
        let po = r * prev_stride;
        let no = r * nxt_stride;
        for c in 0..8 {
            sum += prev[po + c].abs_diff(nxt[no + c]) as u32;
        }
    }
    sum
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
pub unsafe fn sad_block_8x8_avx2(prev: &[u8], prev_stride: usize, nxt: &[u8], nxt_stride: usize) -> u32 {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    assert!(prev.len() >= 7 * prev_stride + 8 && nxt.len() >= 7 * nxt_stride + 8);
    let pp = prev.as_ptr();
    let np = nxt.as_ptr();

    let p0 = std::ptr::read_unaligned(pp as *const i64);
    let p1 = std::ptr::read_unaligned(pp.add(prev_stride) as *const i64);
    let p2 = std::ptr::read_unaligned(pp.add(prev_stride * 2) as *const i64);
    let p3 = std::ptr::read_unaligned(pp.add(prev_stride * 3) as *const i64);
    let q0 = std::ptr::read_unaligned(np as *const i64);
    let q1 = std::ptr::read_unaligned(np.add(nxt_stride) as *const i64);
    let q2 = std::ptr::read_unaligned(np.add(nxt_stride * 2) as *const i64);
    let q3 = std::ptr::read_unaligned(np.add(nxt_stride * 3) as *const i64);

    let s0 = _mm256_sad_epu8(_mm256_set_epi64x(p3, p2, p1, p0), _mm256_set_epi64x(q3, q2, q1, q0));

    let p4 = std::ptr::read_unaligned(pp.add(prev_stride * 4) as *const i64);
    let p5 = std::ptr::read_unaligned(pp.add(prev_stride * 5) as *const i64);
    let p6 = std::ptr::read_unaligned(pp.add(prev_stride * 6) as *const i64);
    let p7 = std::ptr::read_unaligned(pp.add(prev_stride * 7) as *const i64);
    let q4 = std::ptr::read_unaligned(np.add(nxt_stride * 4) as *const i64);
    let q5 = std::ptr::read_unaligned(np.add(nxt_stride * 5) as *const i64);
    let q6 = std::ptr::read_unaligned(np.add(nxt_stride * 6) as *const i64);
    let q7 = std::ptr::read_unaligned(np.add(nxt_stride * 7) as *const i64);

    let s1 = _mm256_sad_epu8(_mm256_set_epi64x(p7, p6, p5, p4), _mm256_set_epi64x(q7, q6, q5, q4));
    let sum256 = _mm256_add_epi64(s0, s1);
    let sum128 = _mm_add_epi64(_mm256_castsi256_si128(sum256), _mm256_extracti128_si256(sum256, 1));
    let final128 = _mm_add_epi64(sum128, _mm_srli_si128(sum128, 8));
    _mm_cvtsi128_si32(final128) as u32
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "sse2")]
pub unsafe fn sad_block_8x8_sse2(prev: &[u8], prev_stride: usize, nxt: &[u8], nxt_stride: usize) -> u32 {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    assert!(prev.len() >= 7 * prev_stride + 8 && nxt.len() >= 7 * nxt_stride + 8);
    let pp = prev.as_ptr();
    let np = nxt.as_ptr();
    let mut acc = _mm_setzero_si128();

    let mut r = 0usize;
    while r < 8 {
        let p0 = std::ptr::read_unaligned(pp.add(r * prev_stride) as *const i64);
        let p1 = std::ptr::read_unaligned(pp.add((r + 1) * prev_stride) as *const i64);
        let q0 = std::ptr::read_unaligned(np.add(r * nxt_stride) as *const i64);
        let q1 = std::ptr::read_unaligned(np.add((r + 1) * nxt_stride) as *const i64);
        let sad = _mm_sad_epu8(_mm_set_epi64x(p1, p0), _mm_set_epi64x(q1, q0));
        acc = _mm_add_epi64(acc, sad);
        r += 2;
    }

    let final128 = _mm_add_epi64(acc, _mm_srli_si128(acc, 8));
    _mm_cvtsi128_si32(final128) as u32
}

// ============================================================================
// 3. rgb24_frame_stats: RGB24 1패스 회색 + BT.709 휘도 + 하위 5% + R-B + 채도
// ============================================================================

/// NumPy `np.percentile(y, 5)` 선형 보간과 동일한 O(N) 계산(`select_nth_unstable_by`).
fn percentile_5_in_place(y: &mut [f32]) -> f64 {
    let n = y.len();
    if n == 0 {
        return 0.0;
    }
    if n == 1 {
        return y[0] as f64;
    }
    let pos = 0.05 * (n - 1) as f64;
    let lo = pos.floor() as usize;
    let hi = pos.ceil() as usize;
    let frac = pos - lo as f64;
    let (_, lo_val, right) = y.select_nth_unstable_by(lo, |a, b| a.total_cmp(b));
    let v_lo = *lo_val as f64;
    if hi == lo {
        return v_lo;
    }
    // select_nth_unstable_by(lo) 이후 right에는 >= lo_val 원소만 남으므로 최솟값이 정렬 시 인덱스 lo+1이다.
    let v_hi = right.iter().copied().fold(f32::INFINITY, f32::min) as f64;
    v_lo + frac * (v_hi - v_lo)
}

pub fn rgb24_frame_stats(
    rgb: &[u8],
    gray_u8_out: &mut [u8],
    gray_f32_out: &mut [f32],
    y_buf: &mut [f32],
) -> (f64, f64, f64, f64) {
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    {
        if std::arch::is_x86_feature_detected!("avx2") {
            return unsafe { rgb24_frame_stats_avx2(rgb, gray_u8_out, gray_f32_out, y_buf) };
        }
        if std::arch::is_x86_feature_detected!("sse2") {
            return unsafe { rgb24_frame_stats_sse2(rgb, gray_u8_out, gray_f32_out, y_buf) };
        }
    }
    rgb24_frame_stats_scalar(rgb, gray_u8_out, gray_f32_out, y_buf)
}

#[inline]
fn finalize_frame_stats(
    n: usize,
    sum_r: u64,
    sum_g: u64,
    sum_b: u64,
    sum_sat: u64,
    y_buf: &mut [f32],
) -> (f64, f64, f64, f64) {
    if n == 0 {
        return (0.0, 0.0, 0.0, 0.0);
    }
    let denom = n as f64 * 255.0;
    let luma = (0.2126 * sum_r as f64 + 0.7152 * sum_g as f64 + 0.0722 * sum_b as f64) / denom;
    let temp = (sum_r as i64 - sum_b as i64) as f64 / denom;
    let sat = sum_sat as f64 / denom;
    let black = percentile_5_in_place(&mut y_buf[..n]);
    (luma, black, temp, sat)
}

pub fn rgb24_frame_stats_scalar(
    rgb: &[u8],
    gray_u8_out: &mut [u8],
    gray_f32_out: &mut [f32],
    y_buf: &mut [f32],
) -> (f64, f64, f64, f64) {
    let n = rgb.len() / 3;
    assert!(rgb.len() == n * 3 && gray_u8_out.len() >= n && gray_f32_out.len() >= n && y_buf.len() >= n);
    if n == 0 {
        return (0.0, 0.0, 0.0, 0.0);
    }
    let inv255 = 1.0_f32 / 255.0_f32;
    let mut sum_r = 0u64;
    let mut sum_g = 0u64;
    let mut sum_b = 0u64;
    let mut sum_sat = 0u64;

    for i in 0..n {
        let o = i * 3;
        let r = rgb[o];
        let g = rgb[o + 1];
        let b = rgb[o + 2];
        sum_r += r as u64;
        sum_g += g as u64;
        sum_b += b as u64;
        sum_sat += (r.max(g).max(b) - r.min(g).min(b)) as u64;

        let rf = r as f32;
        let gf = g as f32;
        let bf = b as f32;
        let gray = (0.299_f32 * rf + 0.587_f32 * gf) + 0.114_f32 * bf;
        gray_f32_out[i] = gray;
        gray_u8_out[i] = gray.round_ties_even().clamp(0.0, 255.0) as u8;
        let y = (0.2126_f32 * (rf * inv255) + 0.7152_f32 * (gf * inv255)) + 0.0722_f32 * (bf * inv255);
        y_buf[i] = y;
    }

    finalize_frame_stats(n, sum_r, sum_g, sum_b, sum_sat, y_buf)
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
pub unsafe fn rgb24_frame_stats_avx2(
    rgb: &[u8],
    gray_u8_out: &mut [u8],
    gray_f32_out: &mut [f32],
    y_buf: &mut [f32],
) -> (f64, f64, f64, f64) {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    let n = rgb.len() / 3;
    assert!(rgb.len() == n * 3 && gray_u8_out.len() >= n && gray_f32_out.len() >= n && y_buf.len() >= n);
    if n == 0 {
        return (0.0, 0.0, 0.0, 0.0);
    }

    let shuf_r0 = _mm_setr_epi8(0, 3, 6, 9, 12, 15, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1);
    let shuf_r1 = _mm_setr_epi8(-1, -1, -1, -1, -1, -1, 2, 5, 8, 11, 14, -1, -1, -1, -1, -1);
    let shuf_r2 = _mm_setr_epi8(-1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, 1, 4, 7, 10, 13);

    let shuf_g0 = _mm_setr_epi8(1, 4, 7, 10, 13, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1);
    let shuf_g1 = _mm_setr_epi8(-1, -1, -1, -1, -1, 0, 3, 6, 9, 12, 15, -1, -1, -1, -1, -1);
    let shuf_g2 = _mm_setr_epi8(-1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, 2, 5, 8, 11, 14);

    let shuf_b0 = _mm_setr_epi8(2, 5, 8, 11, 14, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1);
    let shuf_b1 = _mm_setr_epi8(-1, -1, -1, -1, -1, 1, 4, 7, 10, 13, -1, -1, -1, -1, -1, -1);
    let shuf_b2 = _mm_setr_epi8(-1, -1, -1, -1, -1, -1, -1, -1, -1, -1, 0, 3, 6, 9, 12, 15);

    let zero128 = _mm_setzero_si128();
    let v_kr = _mm256_set1_ps(0.299_f32);
    let v_kg = _mm256_set1_ps(0.587_f32);
    let v_kb = _mm256_set1_ps(0.114_f32);
    let v_inv255 = _mm256_set1_ps(1.0_f32 / 255.0_f32);
    let v_yr = _mm256_set1_ps(0.2126_f32);
    let v_yg = _mm256_set1_ps(0.7152_f32);
    let v_yb = _mm256_set1_ps(0.0722_f32);

    let mut acc_r = _mm_setzero_si128();
    let mut acc_g = _mm_setzero_si128();
    let mut acc_b = _mm_setzero_si128();
    let mut acc_sat = _mm_setzero_si128();

    let blocks16 = n / 16;
    let rp = rgb.as_ptr();
    let gu8p = gray_u8_out.as_mut_ptr();
    let gf32p = gray_f32_out.as_mut_ptr();
    let yp = y_buf.as_mut_ptr();

    for blk in 0..blocks16 {
        let base = blk * 48;
        let px = blk * 16;

        let c0 = _mm_loadu_si128(rp.add(base) as *const __m128i);
        let c1 = _mm_loadu_si128(rp.add(base + 16) as *const __m128i);
        let c2 = _mm_loadu_si128(rp.add(base + 32) as *const __m128i);

        let r8 = _mm_or_si128(_mm_or_si128(_mm_shuffle_epi8(c0, shuf_r0), _mm_shuffle_epi8(c1, shuf_r1)), _mm_shuffle_epi8(c2, shuf_r2));
        let g8 = _mm_or_si128(_mm_or_si128(_mm_shuffle_epi8(c0, shuf_g0), _mm_shuffle_epi8(c1, shuf_g1)), _mm_shuffle_epi8(c2, shuf_g2));
        let b8 = _mm_or_si128(_mm_or_si128(_mm_shuffle_epi8(c0, shuf_b0), _mm_shuffle_epi8(c1, shuf_b1)), _mm_shuffle_epi8(c2, shuf_b2));

        acc_r = _mm_add_epi64(acc_r, _mm_sad_epu8(r8, zero128));
        acc_g = _mm_add_epi64(acc_g, _mm_sad_epu8(g8, zero128));
        acc_b = _mm_add_epi64(acc_b, _mm_sad_epu8(b8, zero128));
        let mx = _mm_max_epu8(_mm_max_epu8(r8, g8), b8);
        let mn = _mm_min_epu8(_mm_min_epu8(r8, g8), b8);
        acc_sat = _mm_add_epi64(acc_sat, _mm_sad_epu8(_mm_sub_epi8(mx, mn), zero128));

        // 앞 8픽셀
        let rf0 = _mm256_cvtepi32_ps(_mm256_cvtepu8_epi32(r8));
        let gf0 = _mm256_cvtepi32_ps(_mm256_cvtepu8_epi32(g8));
        let bf0 = _mm256_cvtepi32_ps(_mm256_cvtepu8_epi32(b8));
        let gray0 = _mm256_add_ps(_mm256_add_ps(_mm256_mul_ps(v_kr, rf0), _mm256_mul_ps(v_kg, gf0)), _mm256_mul_ps(v_kb, bf0));
        _mm256_storeu_ps(gf32p.add(px), gray0);
        let y0 = _mm256_add_ps(
            _mm256_add_ps(_mm256_mul_ps(v_yr, _mm256_mul_ps(rf0, v_inv255)), _mm256_mul_ps(v_yg, _mm256_mul_ps(gf0, v_inv255))),
            _mm256_mul_ps(v_yb, _mm256_mul_ps(bf0, v_inv255)),
        );
        _mm256_storeu_ps(yp.add(px), y0);

        // 뒤 8픽셀
        let rf1 = _mm256_cvtepi32_ps(_mm256_cvtepu8_epi32(_mm_srli_si128(r8, 8)));
        let gf1 = _mm256_cvtepi32_ps(_mm256_cvtepu8_epi32(_mm_srli_si128(g8, 8)));
        let bf1 = _mm256_cvtepi32_ps(_mm256_cvtepu8_epi32(_mm_srli_si128(b8, 8)));
        let gray1 = _mm256_add_ps(_mm256_add_ps(_mm256_mul_ps(v_kr, rf1), _mm256_mul_ps(v_kg, gf1)), _mm256_mul_ps(v_kb, bf1));
        _mm256_storeu_ps(gf32p.add(px + 8), gray1);
        let y1 = _mm256_add_ps(
            _mm256_add_ps(_mm256_mul_ps(v_yr, _mm256_mul_ps(rf1, v_inv255)), _mm256_mul_ps(v_yg, _mm256_mul_ps(gf1, v_inv255))),
            _mm256_mul_ps(v_yb, _mm256_mul_ps(bf1, v_inv255)),
        );
        _mm256_storeu_ps(yp.add(px + 8), y1);

        // gray_u8 패킹 (cvtps_epi32 = round-to-nearest-even → packus_epi32 → packus_epi16)
        let gi0 = _mm256_cvtps_epi32(gray0);
        let gi1 = _mm256_cvtps_epi32(gray1);
        let g16 = _mm256_permute4x64_epi64(_mm256_packus_epi32(gi0, gi1), 0xD8);
        let g8_out = _mm_packus_epi16(_mm256_castsi256_si128(g16), _mm256_extracti128_si256(g16, 1));
        _mm_storeu_si128(gu8p.add(px) as *mut __m128i, g8_out);
    }

    let hsum = |v: __m128i| -> u64 {
        let mut t = [0u64; 2];
        _mm_storeu_si128(t.as_mut_ptr() as *mut __m128i, v);
        t[0] + t[1]
    };
    let mut sum_r = hsum(acc_r);
    let mut sum_g = hsum(acc_g);
    let mut sum_b = hsum(acc_b);
    let mut sum_sat = hsum(acc_sat);

    let inv255 = 1.0_f32 / 255.0_f32;
    for i in (blocks16 * 16)..n {
        let o = i * 3;
        let r = rgb[o];
        let g = rgb[o + 1];
        let b = rgb[o + 2];
        sum_r += r as u64;
        sum_g += g as u64;
        sum_b += b as u64;
        sum_sat += (r.max(g).max(b) - r.min(g).min(b)) as u64;
        let rf = r as f32;
        let gf = g as f32;
        let bf = b as f32;
        let gray = (0.299_f32 * rf + 0.587_f32 * gf) + 0.114_f32 * bf;
        gray_f32_out[i] = gray;
        gray_u8_out[i] = gray.round_ties_even().clamp(0.0, 255.0) as u8;
        y_buf[i] = (0.2126_f32 * (rf * inv255) + 0.7152_f32 * (gf * inv255)) + 0.0722_f32 * (bf * inv255);
    }

    finalize_frame_stats(n, sum_r, sum_g, sum_b, sum_sat, y_buf)
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "sse2")]
pub unsafe fn rgb24_frame_stats_sse2(
    rgb: &[u8],
    gray_u8_out: &mut [u8],
    gray_f32_out: &mut [f32],
    y_buf: &mut [f32],
) -> (f64, f64, f64, f64) {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    let n = rgb.len() / 3;
    assert!(rgb.len() == n * 3 && gray_u8_out.len() >= n && gray_f32_out.len() >= n && y_buf.len() >= n);
    if n == 0 {
        return (0.0, 0.0, 0.0, 0.0);
    }

    let v_kr = _mm_set1_ps(0.299_f32);
    let v_kg = _mm_set1_ps(0.587_f32);
    let v_kb = _mm_set1_ps(0.114_f32);
    let v_inv255 = _mm_set1_ps(1.0_f32 / 255.0_f32);
    let v_yr = _mm_set1_ps(0.2126_f32);
    let v_yg = _mm_set1_ps(0.7152_f32);
    let v_yb = _mm_set1_ps(0.0722_f32);

    let mut sum_r = 0u64;
    let mut sum_g = 0u64;
    let mut sum_b = 0u64;
    let mut sum_sat = 0u64;

    let blocks4 = n / 4;
    for blk in 0..blocks4 {
        let px = blk * 4;
        let o = px * 3;
        let (r0, g0, b0) = (rgb[o], rgb[o + 1], rgb[o + 2]);
        let (r1, g1, b1) = (rgb[o + 3], rgb[o + 4], rgb[o + 5]);
        let (r2, g2, b2) = (rgb[o + 6], rgb[o + 7], rgb[o + 8]);
        let (r3, g3, b3) = (rgb[o + 9], rgb[o + 10], rgb[o + 11]);

        sum_r += r0 as u64 + r1 as u64 + r2 as u64 + r3 as u64;
        sum_g += g0 as u64 + g1 as u64 + g2 as u64 + g3 as u64;
        sum_b += b0 as u64 + b1 as u64 + b2 as u64 + b3 as u64;
        sum_sat += (r0.max(g0).max(b0) - r0.min(g0).min(b0)) as u64
            + (r1.max(g1).max(b1) - r1.min(g1).min(b1)) as u64
            + (r2.max(g2).max(b2) - r2.min(g2).min(b2)) as u64
            + (r3.max(g3).max(b3) - r3.min(g3).min(b3)) as u64;

        let rf = _mm_cvtepi32_ps(_mm_setr_epi32(r0 as i32, r1 as i32, r2 as i32, r3 as i32));
        let gf = _mm_cvtepi32_ps(_mm_setr_epi32(g0 as i32, g1 as i32, g2 as i32, g3 as i32));
        let bf = _mm_cvtepi32_ps(_mm_setr_epi32(b0 as i32, b1 as i32, b2 as i32, b3 as i32));

        let gray = _mm_add_ps(_mm_add_ps(_mm_mul_ps(v_kr, rf), _mm_mul_ps(v_kg, gf)), _mm_mul_ps(v_kb, bf));
        _mm_storeu_ps(gray_f32_out.as_mut_ptr().add(px), gray);
        let y = _mm_add_ps(
            _mm_add_ps(_mm_mul_ps(v_yr, _mm_mul_ps(rf, v_inv255)), _mm_mul_ps(v_yg, _mm_mul_ps(gf, v_inv255))),
            _mm_mul_ps(v_yb, _mm_mul_ps(bf, v_inv255)),
        );
        _mm_storeu_ps(y_buf.as_mut_ptr().add(px), y);

        let gi = _mm_cvtps_epi32(gray);
        let g16 = _mm_packs_epi32(gi, gi);
        let g8 = _mm_packus_epi16(g16, g16);
        let mut tmp = [0u8; 8];
        _mm_storel_epi64(tmp.as_mut_ptr() as *mut __m128i, g8);
        gray_u8_out[px..px + 4].copy_from_slice(&tmp[0..4]);
    }

    let inv255 = 1.0_f32 / 255.0_f32;
    for i in (blocks4 * 4)..n {
        let o = i * 3;
        let r = rgb[o];
        let g = rgb[o + 1];
        let b = rgb[o + 2];
        sum_r += r as u64;
        sum_g += g as u64;
        sum_b += b as u64;
        sum_sat += (r.max(g).max(b) - r.min(g).min(b)) as u64;
        let rf = r as f32;
        let gf = g as f32;
        let bf = b as f32;
        let gray = (0.299_f32 * rf + 0.587_f32 * gf) + 0.114_f32 * bf;
        gray_f32_out[i] = gray;
        gray_u8_out[i] = gray.round_ties_even().clamp(0.0, 255.0) as u8;
        y_buf[i] = (0.2126_f32 * (rf * inv255) + 0.7152_f32 * (gf * inv255)) + 0.0722_f32 * (bf * inv255);
    }

    finalize_frame_stats(n, sum_r, sum_g, sum_b, sum_sat, y_buf)
}

// ============================================================================
// 4. pcm_s16le_energy_peak: PCM s16le 정규화 제곱합(RMS용) + 절댓값 최대(peak)
// ============================================================================

/// 정규화(`x = s / 32768.0`)된 `(sum(x^2), max(|x|))`를 돌려준다.
pub fn pcm_s16le_energy_peak(samples: &[i16]) -> (f64, f64) {
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    {
        if std::arch::is_x86_feature_detected!("avx2") {
            return unsafe { pcm_s16le_energy_peak_avx2(samples) };
        }
        if std::arch::is_x86_feature_detected!("sse2") {
            return unsafe { pcm_s16le_energy_peak_sse2(samples) };
        }
    }
    pcm_s16le_energy_peak_scalar(samples)
}

#[inline]
pub fn pcm_s16le_energy_peak_scalar(samples: &[i16]) -> (f64, f64) {
    let mut sum_sq = 0u64;
    let mut max_abs = 0u32;
    for &s in samples {
        let a = s.unsigned_abs() as u32;
        if a > max_abs {
            max_abs = a;
        }
        sum_sq += (a as u64) * (a as u64);
    }
    (sum_sq as f64 / (32768.0 * 32768.0), max_abs as f64 / 32768.0)
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
pub unsafe fn pcm_s16le_energy_peak_avx2(samples: &[i16]) -> (f64, f64) {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    let n = samples.len();
    if n == 0 {
        return (0.0, 0.0);
    }

    let zero = _mm256_setzero_si256();
    let mut acc_lo = _mm256_setzero_si256();
    let mut acc_hi = _mm256_setzero_si256();
    let mut max_v = _mm256_set1_epi16(i16::MIN);
    let mut min_v = _mm256_set1_epi16(i16::MAX);

    let mut i = 0usize;
    let sp = samples.as_ptr();
    while i + 16 <= n {
        let v = _mm256_loadu_si256(sp.add(i) as *const __m256i);
        max_v = _mm256_max_epi16(max_v, v);
        min_v = _mm256_min_epi16(min_v, v);
        // pmaddwd: 두 i16 제곱합은 최대 2 * 32768^2 = 0x8000_0000 → 부호 없는 u32로 zero-extend해 u64 누적(오버플로 없음)
        let sq = _mm256_madd_epi16(v, v);
        acc_lo = _mm256_add_epi64(acc_lo, _mm256_unpacklo_epi32(sq, zero));
        acc_hi = _mm256_add_epi64(acc_hi, _mm256_unpackhi_epi32(sq, zero));
        i += 16;
    }

    let acc = _mm256_add_epi64(acc_lo, acc_hi);
    let mut lanes = [0u64; 4];
    _mm256_storeu_si256(lanes.as_mut_ptr() as *mut __m256i, acc);
    let mut sum_sq = lanes[0] + lanes[1] + lanes[2] + lanes[3];

    let mut max_abs = 0u32;
    if i > 0 {
        let mut mx_arr = [0i16; 16];
        let mut mn_arr = [0i16; 16];
        _mm256_storeu_si256(mx_arr.as_mut_ptr() as *mut __m256i, max_v);
        _mm256_storeu_si256(mn_arr.as_mut_ptr() as *mut __m256i, min_v);
        for k in 0..16 {
            max_abs = max_abs.max(mx_arr[k].unsigned_abs() as u32).max(mn_arr[k].unsigned_abs() as u32);
        }
    }

    while i < n {
        let a = (*sp.add(i)).unsigned_abs() as u32;
        if a > max_abs {
            max_abs = a;
        }
        sum_sq += (a as u64) * (a as u64);
        i += 1;
    }

    (sum_sq as f64 / (32768.0 * 32768.0), max_abs as f64 / 32768.0)
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "sse2")]
pub unsafe fn pcm_s16le_energy_peak_sse2(samples: &[i16]) -> (f64, f64) {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    let n = samples.len();
    if n == 0 {
        return (0.0, 0.0);
    }

    let zero = _mm_setzero_si128();
    let mut acc_lo = _mm_setzero_si128();
    let mut acc_hi = _mm_setzero_si128();
    let mut max_v = _mm_set1_epi16(i16::MIN);
    let mut min_v = _mm_set1_epi16(i16::MAX);

    let mut i = 0usize;
    let sp = samples.as_ptr();
    while i + 8 <= n {
        let v = _mm_loadu_si128(sp.add(i) as *const __m128i);
        max_v = _mm_max_epi16(max_v, v);
        min_v = _mm_min_epi16(min_v, v);
        let sq = _mm_madd_epi16(v, v);
        acc_lo = _mm_add_epi64(acc_lo, _mm_unpacklo_epi32(sq, zero));
        acc_hi = _mm_add_epi64(acc_hi, _mm_unpackhi_epi32(sq, zero));
        i += 8;
    }

    let acc = _mm_add_epi64(acc_lo, acc_hi);
    let mut lanes = [0u64; 2];
    _mm_storeu_si128(lanes.as_mut_ptr() as *mut __m128i, acc);
    let mut sum_sq = lanes[0] + lanes[1];

    let mut max_abs = 0u32;
    if i > 0 {
        let mut mx_arr = [0i16; 8];
        let mut mn_arr = [0i16; 8];
        _mm_storeu_si128(mx_arr.as_mut_ptr() as *mut __m128i, max_v);
        _mm_storeu_si128(mn_arr.as_mut_ptr() as *mut __m128i, min_v);
        for k in 0..8 {
            max_abs = max_abs.max(mx_arr[k].unsigned_abs() as u32).max(mn_arr[k].unsigned_abs() as u32);
        }
    }

    while i < n {
        let a = (*sp.add(i)).unsigned_abs() as u32;
        if a > max_abs {
            max_abs = a;
        }
        sum_sq += (a as u64) * (a as u64);
        i += 1;
    }

    (sum_sq as f64 / (32768.0 * 32768.0), max_abs as f64 / 32768.0)
}

// ============================================================================
// 공통: 5~7번 커널의 실행 경로 선택
// ============================================================================

/// 5~7번 커널이 고르는 실행 경로. 세 경로는 원소마다 같은 연산 순서를 밟아 비트 단위로 같은 값을 낸다.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SimdLevel {
    Avx2,
    Sse2,
    Scalar,
}

/// 이 CPU에서 쓸 수 있는 가장 넓은 경로.
pub fn simd_level() -> SimdLevel {
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    {
        if std::arch::is_x86_feature_detected!("avx2") {
            return SimdLevel::Avx2;
        }
        if std::arch::is_x86_feature_detected!("sse2") {
            return SimdLevel::Sse2;
        }
    }
    SimdLevel::Scalar
}

/// 요청한 경로를 이 CPU가 못 쓰면 스칼라로 내린다(지원하지 않는 target_feature 함수 호출 방지).
fn usable(level: SimdLevel) -> SimdLevel {
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    {
        match level {
            SimdLevel::Avx2 if std::arch::is_x86_feature_detected!("avx2") => return SimdLevel::Avx2,
            SimdLevel::Sse2 if std::arch::is_x86_feature_detected!("sse2") => return SimdLevel::Sse2,
            _ => {}
        }
    }
    let _ = level;
    SimdLevel::Scalar
}

// ============================================================================
// 5. sum_sq_f32_to_f64 / 6. mse_diff_f32: NumPy pairwise_sum과 같은 순서의 f64 누적
// ============================================================================
//
// NumPy `np.add.reduce`(float64, 연속 1차원)는 128개 이하 덩이를 8칸 누적기 r[i % 8]로 더한 뒤
// ((r0+r1)+(r2+r3))+((r4+r5)+(r6+r7))로 합치고 나머지를 차례로 더한다. 128개를 넘으면 반(8의 배수로 내림)씩
// 나눠 재귀로 더한다. 8칸 누적기는 AVX2 `__m256d` 두 개(4칸 × 2) · SSE2 `__m128d` 네 개(2칸 × 4)와 정확히 겹치므로
// 세 경로가 비트 단위로 같고, `np.mean(seg.astype(np.float64) ** 2)`와도 비트 단위로 같다(바탕잡음.py RMS).
// 곱과 덧셈은 따로 반올림한다(FMA를 가정하지 않는다 — AVX2만으로 동작).

const PW_BLOCKSIZE: usize = 128;

#[inline]
fn pairwise<F: Fn(usize, usize) -> f64 + Copy>(lo: usize, n: usize, leaf: F) -> f64 {
    if n <= PW_BLOCKSIZE {
        return leaf(lo, n);
    }
    let mut n2 = n / 2;
    n2 -= n2 % 8;
    pairwise(lo, n2, leaf) + pairwise(lo + n2, n - n2, leaf)
}

#[inline(always)]
fn combine8(r: &[f64; 8]) -> f64 {
    ((r[0] + r[1]) + (r[2] + r[3])) + ((r[4] + r[5]) + (r[6] + r[7]))
}

#[inline(always)]
fn leaf_scalar<G: Fn(usize) -> f64>(lo: usize, n: usize, g: G) -> f64 {
    if n < 8 {
        let mut res = 0.0_f64;
        for i in 0..n {
            res += g(lo + i);
        }
        return res;
    }
    let mut r = [0.0_f64; 8];
    for (j, slot) in r.iter_mut().enumerate() {
        *slot = g(lo + j);
    }
    let end = n - n % 8;
    let mut i = 8;
    while i < end {
        for (j, slot) in r.iter_mut().enumerate() {
            *slot += g(lo + i + j);
        }
        i += 8;
    }
    let mut res = combine8(&r);
    while i < n {
        res += g(lo + i);
        i += 1;
    }
    res
}

/// NumPy와 같은 순서로 f64 슬라이스를 더한다(`np.sum` · `np.mean` 분자와 비트 단위로 같다).
pub fn np_pairwise_sum_f64(x: &[f64]) -> f64 {
    pairwise(0, x.len(), |lo, n| leaf_scalar(lo, n, |i| x[i]))
}

/// `sum((x as f64)^2)` — f32 표본을 f64로 넓혀 제곱합을 누적한다.
pub fn sum_sq_f32_to_f64(samples: &[f32]) -> f64 {
    sum_sq_f32_to_f64_with(simd_level(), samples)
}

pub fn sum_sq_f32_to_f64_with(level: SimdLevel, x: &[f32]) -> f64 {
    let level = usable(level);
    pairwise(0, x.len(), |lo, n| {
        #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
        {
            match level {
                SimdLevel::Avx2 => return unsafe { leaf_sq_avx2(x, lo, n) },
                SimdLevel::Sse2 => return unsafe { leaf_sq_sse2(x, lo, n) },
                SimdLevel::Scalar => {}
            }
        }
        let _ = level;
        leaf_scalar(lo, n, |i| {
            let d = x[i] as f64;
            d * d
        })
    })
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
unsafe fn leaf_sq_avx2(x: &[f32], lo: usize, n: usize) -> f64 {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    assert!(lo + n <= x.len());
    if n < 8 {
        return leaf_scalar(lo, n, |i| {
            let d = x[i] as f64;
            d * d
        });
    }
    let p = x.as_ptr().add(lo);
    let l0 = _mm256_cvtps_pd(_mm_loadu_ps(p));
    let l1 = _mm256_cvtps_pd(_mm_loadu_ps(p.add(4)));
    let mut a0 = _mm256_mul_pd(l0, l0);
    let mut a1 = _mm256_mul_pd(l1, l1);
    let end = n - n % 8;
    let mut i = 8usize;
    while i < end {
        let l0 = _mm256_cvtps_pd(_mm_loadu_ps(p.add(i)));
        let l1 = _mm256_cvtps_pd(_mm_loadu_ps(p.add(i + 4)));
        a0 = _mm256_add_pd(a0, _mm256_mul_pd(l0, l0));
        a1 = _mm256_add_pd(a1, _mm256_mul_pd(l1, l1));
        i += 8;
    }
    let mut r = [0.0_f64; 8];
    _mm256_storeu_pd(r.as_mut_ptr(), a0);
    _mm256_storeu_pd(r.as_mut_ptr().add(4), a1);
    let mut res = combine8(&r);
    while i < n {
        let d = *p.add(i) as f64;
        res += d * d;
        i += 1;
    }
    res
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "sse2")]
unsafe fn leaf_sq_sse2(x: &[f32], lo: usize, n: usize) -> f64 {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    assert!(lo + n <= x.len());
    if n < 8 {
        return leaf_scalar(lo, n, |i| {
            let d = x[i] as f64;
            d * d
        });
    }
    let p = x.as_ptr().add(lo);
    let load8 = |off: usize| -> [__m128d; 4] {
        let q0 = _mm_loadu_ps(p.add(off));
        let q1 = _mm_loadu_ps(p.add(off + 4));
        [
            _mm_cvtps_pd(q0),
            _mm_cvtps_pd(_mm_movehl_ps(q0, q0)),
            _mm_cvtps_pd(q1),
            _mm_cvtps_pd(_mm_movehl_ps(q1, q1)),
        ]
    };
    let d = load8(0);
    let mut acc = [
        _mm_mul_pd(d[0], d[0]),
        _mm_mul_pd(d[1], d[1]),
        _mm_mul_pd(d[2], d[2]),
        _mm_mul_pd(d[3], d[3]),
    ];
    let end = n - n % 8;
    let mut i = 8usize;
    while i < end {
        let d = load8(i);
        for k in 0..4 {
            acc[k] = _mm_add_pd(acc[k], _mm_mul_pd(d[k], d[k]));
        }
        i += 8;
    }
    let mut r = [0.0_f64; 8];
    for (k, v) in acc.iter().enumerate() {
        _mm_storeu_pd(r.as_mut_ptr().add(2 * k), *v);
    }
    let mut res = combine8(&r);
    while i < n {
        let d = *p.add(i) as f64;
        res += d * d;
        i += 1;
    }
    res
}

/// `mean((a[i] - b[i])^2)` — 두 f32 값을 f64로 넓혀 뺀 뒤 제곱해 NumPy 순서로 누적한다. 길이가 다르면 짧은 쪽까지, 비면 NaN.
pub fn mse_diff_f32(a: &[f32], b: &[f32]) -> f64 {
    mse_diff_f32_with(simd_level(), a, b)
}

pub fn mse_diff_f32_with(level: SimdLevel, a: &[f32], b: &[f32]) -> f64 {
    let n = a.len().min(b.len());
    if n == 0 {
        return f64::NAN;
    }
    let (a, b) = (&a[..n], &b[..n]);
    let level = usable(level);
    let total = pairwise(0, n, |lo, len| {
        #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
        {
            match level {
                SimdLevel::Avx2 => return unsafe { leaf_diff_sq_avx2(a, b, lo, len) },
                SimdLevel::Sse2 => return unsafe { leaf_diff_sq_sse2(a, b, lo, len) },
                SimdLevel::Scalar => {}
            }
        }
        let _ = level;
        leaf_scalar(lo, len, |i| {
            let d = a[i] as f64 - b[i] as f64;
            d * d
        })
    });
    total / n as f64
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
unsafe fn leaf_diff_sq_avx2(a: &[f32], b: &[f32], lo: usize, n: usize) -> f64 {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    assert!(lo + n <= a.len() && lo + n <= b.len());
    let scalar = |i: usize| {
        let d = a[i] as f64 - b[i] as f64;
        d * d
    };
    if n < 8 {
        return leaf_scalar(lo, n, scalar);
    }
    let pa = a.as_ptr().add(lo);
    let pb = b.as_ptr().add(lo);
    let diff4 = |off: usize| _mm256_sub_pd(_mm256_cvtps_pd(_mm_loadu_ps(pa.add(off))), _mm256_cvtps_pd(_mm_loadu_ps(pb.add(off))));
    let d0 = diff4(0);
    let d1 = diff4(4);
    let mut a0 = _mm256_mul_pd(d0, d0);
    let mut a1 = _mm256_mul_pd(d1, d1);
    let end = n - n % 8;
    let mut i = 8usize;
    while i < end {
        let d0 = diff4(i);
        let d1 = diff4(i + 4);
        a0 = _mm256_add_pd(a0, _mm256_mul_pd(d0, d0));
        a1 = _mm256_add_pd(a1, _mm256_mul_pd(d1, d1));
        i += 8;
    }
    let mut r = [0.0_f64; 8];
    _mm256_storeu_pd(r.as_mut_ptr(), a0);
    _mm256_storeu_pd(r.as_mut_ptr().add(4), a1);
    let mut res = combine8(&r);
    while i < n {
        res += scalar(lo + i);
        i += 1;
    }
    res
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "sse2")]
unsafe fn leaf_diff_sq_sse2(a: &[f32], b: &[f32], lo: usize, n: usize) -> f64 {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    assert!(lo + n <= a.len() && lo + n <= b.len());
    let scalar = |i: usize| {
        let d = a[i] as f64 - b[i] as f64;
        d * d
    };
    if n < 8 {
        return leaf_scalar(lo, n, scalar);
    }
    let pa = a.as_ptr().add(lo);
    let pb = b.as_ptr().add(lo);
    let diff8 = |off: usize| -> [__m128d; 4] {
        let qa0 = _mm_loadu_ps(pa.add(off));
        let qa1 = _mm_loadu_ps(pa.add(off + 4));
        let qb0 = _mm_loadu_ps(pb.add(off));
        let qb1 = _mm_loadu_ps(pb.add(off + 4));
        [
            _mm_sub_pd(_mm_cvtps_pd(qa0), _mm_cvtps_pd(qb0)),
            _mm_sub_pd(_mm_cvtps_pd(_mm_movehl_ps(qa0, qa0)), _mm_cvtps_pd(_mm_movehl_ps(qb0, qb0))),
            _mm_sub_pd(_mm_cvtps_pd(qa1), _mm_cvtps_pd(qb1)),
            _mm_sub_pd(_mm_cvtps_pd(_mm_movehl_ps(qa1, qa1)), _mm_cvtps_pd(_mm_movehl_ps(qb1, qb1))),
        ]
    };
    let d = diff8(0);
    let mut acc = [
        _mm_mul_pd(d[0], d[0]),
        _mm_mul_pd(d[1], d[1]),
        _mm_mul_pd(d[2], d[2]),
        _mm_mul_pd(d[3], d[3]),
    ];
    let end = n - n % 8;
    let mut i = 8usize;
    while i < end {
        let d = diff8(i);
        for k in 0..4 {
            acc[k] = _mm_add_pd(acc[k], _mm_mul_pd(d[k], d[k]));
        }
        i += 8;
    }
    let mut r = [0.0_f64; 8];
    for (k, v) in acc.iter().enumerate() {
        _mm_storeu_pd(r.as_mut_ptr().add(2 * k), *v);
    }
    let mut res = combine8(&r);
    while i < n {
        res += scalar(lo + i);
        i += 1;
    }
    res
}

// ============================================================================
// 8. sum_sq_diff_f64 / 9. dot_f64: f64 두 슬라이스의 차 제곱합 · 내적(NumPy pairwise 순서, 목소리엉킴 voice-check)
// ============================================================================
//
// 5~6번과 같은 pairwise + 8칸 누적기 순서를 쓴다 — `np.sum((f - g) ** 2)`(YIN 차이 함수) · `(seg ** 2).mean()` 분자와
// 비트 단위로 같고, AVX2(`__m256d` 둘) · SSE2(`__m128d` 넷) · 스칼라 세 경로도 비트 단위로 같다. FMA는 쓰지 않는다.

/// `Σ (a[i] − b[i])²` — 길이가 같아야 한다.
pub fn sum_sq_diff_f64(a: &[f64], b: &[f64]) -> f64 {
    sum_sq_diff_f64_with(simd_level(), a, b)
}

pub fn sum_sq_diff_f64_with(level: SimdLevel, a: &[f64], b: &[f64]) -> f64 {
    assert_eq!(a.len(), b.len());
    let level = usable(level);
    pairwise(0, a.len(), |lo, n| {
        #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
        {
            match level {
                SimdLevel::Avx2 => return unsafe { leaf_f64_avx2::<true>(a, b, lo, n) },
                SimdLevel::Sse2 => return unsafe { leaf_f64_sse2::<true>(a, b, lo, n) },
                SimdLevel::Scalar => {}
            }
        }
        let _ = level;
        leaf_scalar(lo, n, |i| {
            let d = a[i] - b[i];
            d * d
        })
    })
}

/// `Σ a[i] · b[i]` — 길이가 같아야 한다.
pub fn dot_f64(a: &[f64], b: &[f64]) -> f64 {
    dot_f64_with(simd_level(), a, b)
}

pub fn dot_f64_with(level: SimdLevel, a: &[f64], b: &[f64]) -> f64 {
    assert_eq!(a.len(), b.len());
    let level = usable(level);
    pairwise(0, a.len(), |lo, n| {
        #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
        {
            match level {
                SimdLevel::Avx2 => return unsafe { leaf_f64_avx2::<false>(a, b, lo, n) },
                SimdLevel::Sse2 => return unsafe { leaf_f64_sse2::<false>(a, b, lo, n) },
                SimdLevel::Scalar => {}
            }
        }
        let _ = level;
        leaf_scalar(lo, n, |i| a[i] * b[i])
    })
}

#[inline(always)]
fn term_f64<const DIFF: bool>(a: f64, b: f64) -> f64 {
    if DIFF {
        let d = a - b;
        d * d
    } else {
        a * b
    }
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
unsafe fn leaf_f64_avx2<const DIFF: bool>(a: &[f64], b: &[f64], lo: usize, n: usize) -> f64 {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    assert!(lo + n <= a.len() && lo + n <= b.len());
    if n < 8 {
        return leaf_scalar(lo, n, |i| term_f64::<DIFF>(a[i], b[i]));
    }
    let pa = a.as_ptr().add(lo);
    let pb = b.as_ptr().add(lo);
    let term4 = |off: usize| {
        let x = _mm256_loadu_pd(pa.add(off));
        let y = _mm256_loadu_pd(pb.add(off));
        if DIFF {
            let d = _mm256_sub_pd(x, y);
            _mm256_mul_pd(d, d)
        } else {
            _mm256_mul_pd(x, y)
        }
    };
    let mut a0 = term4(0);
    let mut a1 = term4(4);
    let end = n - n % 8;
    let mut i = 8usize;
    while i < end {
        a0 = _mm256_add_pd(a0, term4(i));
        a1 = _mm256_add_pd(a1, term4(i + 4));
        i += 8;
    }
    let mut r = [0.0_f64; 8];
    _mm256_storeu_pd(r.as_mut_ptr(), a0);
    _mm256_storeu_pd(r.as_mut_ptr().add(4), a1);
    let mut res = combine8(&r);
    while i < n {
        res += term_f64::<DIFF>(*pa.add(i), *pb.add(i));
        i += 1;
    }
    res
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "sse2")]
unsafe fn leaf_f64_sse2<const DIFF: bool>(a: &[f64], b: &[f64], lo: usize, n: usize) -> f64 {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    assert!(lo + n <= a.len() && lo + n <= b.len());
    if n < 8 {
        return leaf_scalar(lo, n, |i| term_f64::<DIFF>(a[i], b[i]));
    }
    let pa = a.as_ptr().add(lo);
    let pb = b.as_ptr().add(lo);
    let term2 = |off: usize| {
        let x = _mm_loadu_pd(pa.add(off));
        let y = _mm_loadu_pd(pb.add(off));
        if DIFF {
            let d = _mm_sub_pd(x, y);
            _mm_mul_pd(d, d)
        } else {
            _mm_mul_pd(x, y)
        }
    };
    let mut acc = [term2(0), term2(2), term2(4), term2(6)];
    let end = n - n % 8;
    let mut i = 8usize;
    while i < end {
        for (k, slot) in acc.iter_mut().enumerate() {
            *slot = _mm_add_pd(*slot, term2(i + 2 * k));
        }
        i += 8;
    }
    let mut r = [0.0_f64; 8];
    for (k, v) in acc.iter().enumerate() {
        _mm_storeu_pd(r.as_mut_ptr().add(2 * k), *v);
    }
    let mut res = combine8(&r);
    while i < n {
        res += term_f64::<DIFF>(*pa.add(i), *pb.add(i));
        i += 1;
    }
    res
}

// ============================================================================
// 7. gaussian_blur_f32_2d: OpenCV `cv2.GaussianBlur(g, (0, 0), sigma)` (CV_32F, BORDER_REFLECT_101)
// ============================================================================
//
// OpenCV 경로를 그대로 따른다.
//  - 커널 크기: CV_32F는 `cvRound(sigma * 4 * 2 + 1) | 1`(sigma 1 → 9, 3 → 25)
//  - 가중치: `getGaussianKernelBitExact` 순서(exp((2d)^2 · −0.125/sigma²), 가운데는 1, 합 = 2·Σ옆 + 1로 나눔)를 f64로 계산해 f32로
//  - 너비나 높이가 1이면 그 방향 커널을 1칸으로 줄인다(GaussianBlur의 BORDER_REFLECT_101 규칙)
//  - 먼저 가로(RowFilter: s = x0·k0, s += xk·kk 차례로), 다음 세로(SymmColumnFilter: s = c·k0, s += (위 + 아래)·kj)
// 곱과 덧셈은 따로 반올림한다. OpenCV의 AVX2 빌드는 FMA를 써서 마지막 자리가 다를 수 있다(가는 결 비 소수 셋째 자리 안).

/// OpenCV `borderInterpolate(p, len, BORDER_REFLECT_101)` — −1 → 1, −2 → 2, len → len−2, 짧은 변은 되풀이 반사, len == 1이면 0.
pub fn reflect_101(p: isize, len: usize) -> usize {
    if len <= 1 {
        return 0;
    }
    // i128 rem_euclid로 한 번에 접는다 — isize::MIN · MAX에서도 넘침 · 끝없는 되풀이가 없다.
    let period = 2i128 * (len as i128 - 1);
    let rem = (p as i128).rem_euclid(period);
    let limit = (len as i128) - 1;
    if rem <= limit {
        rem as usize
    } else {
        (period - rem) as usize
    }
}

/// CV_32F 자동 커널 크기 `cvRound(sigma * 4 * 2 + 1) | 1`.
pub fn gaussian_ksize(sigma: f64) -> usize {
    ((sigma * 4.0 * 2.0 + 1.0).round() as usize) | 1
}

/// OpenCV `getGaussianKernel(ksize, sigma, CV_32F)`와 같은 순서로 만든 커널.
pub fn gaussian_kernel_f32(sigma: f64) -> Vec<f32> {
    let n = gaussian_ksize(sigma);
    let scale2x = -0.125 / (sigma * sigma);
    let n2 = (n - 1) / 2;
    let mut values = Vec::with_capacity(n2);
    let mut sum = 0.0_f64;
    let mut x = 1 - n as i64;
    for _ in 0..n2 {
        let t = ((x * x) as f64 * scale2x).exp();
        values.push(t);
        sum += t;
        x += 2;
    }
    sum *= 2.0;
    sum += 1.0;
    let mul1 = 1.0 / sum;
    let mut k = vec![0.0_f32; n];
    for (i, v) in values.iter().enumerate() {
        let t = (v * mul1) as f32;
        k[i] = t;
        k[n - 1 - i] = t;
    }
    k[n2] = mul1 as f32;
    k
}

pub fn gaussian_blur_f32_2d(src: &[f32], width: usize, height: usize, sigma: f64) -> Vec<f32> {
    gaussian_blur_f32_2d_with(simd_level(), src, width, height, sigma)
}

pub fn gaussian_blur_f32_2d_with(level: SimdLevel, src: &[f32], width: usize, height: usize, sigma: f64) -> Vec<f32> {
    let total = width.checked_mul(height).expect("가우스 흐림: 너비 × 높이 넘침");
    assert!(src.len() >= total, "가우스 흐림: 입력이 너비 × 높이보다 짧다");
    let src = &src[..total];
    if total == 0 {
        return Vec::new();
    }
    if !(sigma.is_finite() && sigma > 0.0) {
        return src.to_vec();
    }
    let level = usable(level);
    let kern = gaussian_kernel_f32(sigma);
    let one = [1.0_f32];
    let kx: &[f32] = if width == 1 { &one } else { &kern };
    let ky: &[f32] = if height == 1 { &one } else { &kern };

    // 1) 가로: 반사 테두리를 붙인 한 줄 버퍼에서 출력 칸마다 커널 차례로 누적
    let mut tmp = vec![0.0_f32; total];
    if kx.len() == 1 {
        tmp.copy_from_slice(src);
    } else {
        let half = kx.len() / 2;
        let mut padded = vec![0.0_f32; width + 2 * half];
        for y in 0..height {
            let row = &src[y * width..(y + 1) * width];
            for (j, slot) in padded.iter_mut().enumerate() {
                *slot = row[reflect_101(j as isize - half as isize, width)];
            }
            let out = &mut tmp[y * width..(y + 1) * width];
            hconv(level, &padded, kx, out);
        }
    }

    // 2) 세로: 대칭 커널(가운데 · 위아래 쌍)
    if ky.len() == 1 {
        return tmp;
    }
    let half = ky.len() / 2;
    let kc = &ky[half..];
    let mut dst = vec![0.0_f32; total];
    let mut plus = vec![0usize; half + 1];
    let mut minus = vec![0usize; half + 1];
    for y in 0..height {
        for j in 1..=half {
            plus[j] = reflect_101(y as isize + j as isize, height);
            minus[j] = reflect_101(y as isize - j as isize, height);
        }
        let out = &mut dst[y * width..(y + 1) * width];
        vconv(level, &tmp, width, y, &plus, &minus, kc, out);
    }
    dst
}

fn hconv(level: SimdLevel, padded: &[f32], k: &[f32], out: &mut [f32]) {
    let width = out.len();
    assert!(padded.len() >= width + k.len() - 1);
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    let mut x = match level {
        SimdLevel::Avx2 => unsafe { hconv_avx2(padded, k, out) },
        SimdLevel::Sse2 => unsafe { hconv_sse2(padded, k, out) },
        SimdLevel::Scalar => 0,
    };
    #[cfg(not(any(target_arch = "x86", target_arch = "x86_64")))]
    let mut x = {
        let _ = level;
        0usize
    };
    while x < width {
        let mut s = padded[x] * k[0];
        for (t, &kt) in k.iter().enumerate().skip(1) {
            s += padded[x + t] * kt;
        }
        out[x] = s;
        x += 1;
    }
}

/// 8칸씩 처리하고 다음에 처리할 칸 번호를 돌려준다.
#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
unsafe fn hconv_avx2(padded: &[f32], k: &[f32], out: &mut [f32]) -> usize {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    let width = out.len();
    let pp = padded.as_ptr();
    let op = out.as_mut_ptr();
    let mut x = 0usize;
    while x + 8 <= width {
        let mut s = _mm256_mul_ps(_mm256_loadu_ps(pp.add(x)), _mm256_set1_ps(k[0]));
        for (t, &kt) in k.iter().enumerate().skip(1) {
            s = _mm256_add_ps(s, _mm256_mul_ps(_mm256_loadu_ps(pp.add(x + t)), _mm256_set1_ps(kt)));
        }
        _mm256_storeu_ps(op.add(x), s);
        x += 8;
    }
    x
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "sse2")]
unsafe fn hconv_sse2(padded: &[f32], k: &[f32], out: &mut [f32]) -> usize {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    let width = out.len();
    let pp = padded.as_ptr();
    let op = out.as_mut_ptr();
    let mut x = 0usize;
    while x + 4 <= width {
        let mut s = _mm_mul_ps(_mm_loadu_ps(pp.add(x)), _mm_set1_ps(k[0]));
        for (t, &kt) in k.iter().enumerate().skip(1) {
            s = _mm_add_ps(s, _mm_mul_ps(_mm_loadu_ps(pp.add(x + t)), _mm_set1_ps(kt)));
        }
        _mm_storeu_ps(op.add(x), s);
        x += 4;
    }
    x
}

/// 세로 한 줄. `kc[0]`은 가운데, `kc[j]`는 위아래 j칸 가중치. `plus[j]` · `minus[j]`는 반사된 줄 번호.
#[allow(clippy::too_many_arguments)]
fn vconv(level: SimdLevel, tmp: &[f32], width: usize, y: usize, plus: &[usize], minus: &[usize], kc: &[f32], out: &mut [f32]) {
    let half = kc.len() - 1;
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    let mut x = match level {
        SimdLevel::Avx2 => unsafe { vconv_avx2(tmp, width, y, plus, minus, kc, out) },
        SimdLevel::Sse2 => unsafe { vconv_sse2(tmp, width, y, plus, minus, kc, out) },
        SimdLevel::Scalar => 0,
    };
    #[cfg(not(any(target_arch = "x86", target_arch = "x86_64")))]
    let mut x = {
        let _ = level;
        0usize
    };
    while x < width {
        let mut s = tmp[y * width + x] * kc[0];
        for j in 1..=half {
            s += (tmp[plus[j] * width + x] + tmp[minus[j] * width + x]) * kc[j];
        }
        out[x] = s;
        x += 1;
    }
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
unsafe fn vconv_avx2(tmp: &[f32], width: usize, y: usize, plus: &[usize], minus: &[usize], kc: &[f32], out: &mut [f32]) -> usize {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    let half = kc.len() - 1;
    let height = tmp.len() / width;
    assert!(y < height && plus[1..=half].iter().chain(minus[1..=half].iter()).all(|&r| r < height));
    let base = tmp.as_ptr();
    let center = base.add(y * width);
    let op = out.as_mut_ptr();
    let mut x = 0usize;
    while x + 8 <= width {
        let mut s = _mm256_mul_ps(_mm256_loadu_ps(center.add(x)), _mm256_set1_ps(kc[0]));
        for j in 1..=half {
            let up = _mm256_loadu_ps(base.add(plus[j] * width + x));
            let dn = _mm256_loadu_ps(base.add(minus[j] * width + x));
            s = _mm256_add_ps(s, _mm256_mul_ps(_mm256_add_ps(up, dn), _mm256_set1_ps(kc[j])));
        }
        _mm256_storeu_ps(op.add(x), s);
        x += 8;
    }
    x
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "sse2")]
unsafe fn vconv_sse2(tmp: &[f32], width: usize, y: usize, plus: &[usize], minus: &[usize], kc: &[f32], out: &mut [f32]) -> usize {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    let half = kc.len() - 1;
    let height = tmp.len() / width;
    assert!(y < height && plus[1..=half].iter().chain(minus[1..=half].iter()).all(|&r| r < height));
    let base = tmp.as_ptr();
    let center = base.add(y * width);
    let op = out.as_mut_ptr();
    let mut x = 0usize;
    while x + 4 <= width {
        let mut s = _mm_mul_ps(_mm_loadu_ps(center.add(x)), _mm_set1_ps(kc[0]));
        for j in 1..=half {
            let up = _mm_loadu_ps(base.add(plus[j] * width + x));
            let dn = _mm_loadu_ps(base.add(minus[j] * width + x));
            s = _mm_add_ps(s, _mm_mul_ps(_mm_add_ps(up, dn), _mm_set1_ps(kc[j])));
        }
        _mm_storeu_ps(op.add(x), s);
        x += 4;
    }
    x
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lcg_bytes(len: usize, seed: u32) -> Vec<u8> {
        let mut x = seed;
        (0..len)
            .map(|_| {
                x = x.wrapping_mul(1664525).wrapping_add(1013904223);
                (x >> 24) as u8
            })
            .collect()
    }

    #[test]
    fn sad_u8_simd_matches_scalar_all_lengths() {
        for &len in &[0usize, 1, 2, 7, 8, 15, 16, 17, 31, 32, 33, 47, 48, 63, 64, 65, 5184, 14400] {
            let a = lcg_bytes(len, 0x1234_5678);
            let b = lcg_bytes(len, 0x9ABC_DEF0);
            let sc = sad_u8_scalar(&a, &b);
            assert_eq!(sad_u8(&a, &b), sc, "auto len={len}");
            #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
            {
                if std::arch::is_x86_feature_detected!("sse2") {
                    assert_eq!(unsafe { sad_u8_sse2(&a, &b) }, sc, "sse2 len={len}");
                }
                if std::arch::is_x86_feature_detected!("avx2") {
                    assert_eq!(unsafe { sad_u8_avx2(&a, &b) }, sc, "avx2 len={len}");
                }
            }
        }
        // 극단값 0 vs 255
        let z = vec![0u8; 1025];
        let f = vec![255u8; 1025];
        assert_eq!(sad_u8(&z, &f), 255 * 1025);
        assert_eq!(sad_u8_scalar(&z, &f), 255 * 1025);
    }

    #[test]
    fn sad_block_8x8_simd_matches_scalar() {
        let prev = lcg_bytes(160 * 90, 0x1111_2222);
        let nxt = lcg_bytes(172 * 102, 0x3333_4444);
        for &(ps, ns, po, no) in &[(8, 8, 0, 0), (160, 172, 160 * 5 + 13, 172 * 7 + 9), (32, 41, 7, 19)] {
            let sc = sad_block_8x8_scalar(&prev[po..], ps, &nxt[no..], ns);
            assert_eq!(sad_block_8x8(&prev[po..], ps, &nxt[no..], ns), sc);
            #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
            {
                if std::arch::is_x86_feature_detected!("sse2") {
                    assert_eq!(unsafe { sad_block_8x8_sse2(&prev[po..], ps, &nxt[no..], ns) }, sc);
                }
                if std::arch::is_x86_feature_detected!("avx2") {
                    assert_eq!(unsafe { sad_block_8x8_avx2(&prev[po..], ps, &nxt[no..], ns) }, sc);
                }
            }
        }
        let z = vec![0u8; 64];
        let f = vec![255u8; 64];
        assert_eq!(sad_block_8x8(&z, 8, &f, 8), 64 * 255);
    }

    #[test]
    fn rgb24_frame_stats_simd_matches_scalar() {
        for &pixels in &[0usize, 1, 3, 4, 5, 15, 16, 17, 31, 32, 33, 160 * 90] {
            let rgb = lcg_bytes(pixels * 3, 0x5555_AAAA);
            let mut g8_sc = vec![0u8; pixels];
            let mut gf_sc = vec![0f32; pixels];
            let mut y_sc = vec![0f32; pixels];
            let st_sc = rgb24_frame_stats_scalar(&rgb, &mut g8_sc, &mut gf_sc, &mut y_sc);

            let mut g8_auto = vec![0u8; pixels];
            let mut gf_auto = vec![0f32; pixels];
            let mut y_auto = vec![0f32; pixels];
            let st_auto = rgb24_frame_stats(&rgb, &mut g8_auto, &mut gf_auto, &mut y_auto);
            assert_eq!(g8_auto, g8_sc, "gray_u8 pixels={pixels}");
            assert_eq!(gf_auto, gf_sc, "gray_f32 pixels={pixels}");
            assert_eq!(st_auto, st_sc, "stats pixels={pixels}");

            #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
            {
                if std::arch::is_x86_feature_detected!("sse2") {
                    let mut g8 = vec![0u8; pixels];
                    let mut gf = vec![0f32; pixels];
                    let mut yb = vec![0f32; pixels];
                    let st = unsafe { rgb24_frame_stats_sse2(&rgb, &mut g8, &mut gf, &mut yb) };
                    assert_eq!(g8, g8_sc, "sse2 gray_u8 pixels={pixels}");
                    assert_eq!(gf, gf_sc, "sse2 gray_f32 pixels={pixels}");
                    assert_eq!(st, st_sc, "sse2 stats pixels={pixels}");
                }
                if std::arch::is_x86_feature_detected!("avx2") {
                    let mut g8 = vec![0u8; pixels];
                    let mut gf = vec![0f32; pixels];
                    let mut yb = vec![0f32; pixels];
                    let st = unsafe { rgb24_frame_stats_avx2(&rgb, &mut g8, &mut gf, &mut yb) };
                    assert_eq!(g8, g8_sc, "avx2 gray_u8 pixels={pixels}");
                    assert_eq!(gf, gf_sc, "avx2 gray_f32 pixels={pixels}");
                    assert_eq!(st, st_sc, "avx2 stats pixels={pixels}");
                }
            }
        }
    }

    #[test]
    fn pcm_s16le_energy_peak_simd_matches_scalar_including_i16_min() {
        // 모든 샘플이 i16::MIN(-32768)인 극단 케이스 — pmaddwd 0x80000000 오버플로 방지 검증
        let all_min = vec![i16::MIN; 67];
        let sc_min = pcm_s16le_energy_peak_scalar(&all_min);
        assert_eq!(sc_min, (67.0, 1.0));
        assert_eq!(pcm_s16le_energy_peak(&all_min), sc_min);
        #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
        {
            if std::arch::is_x86_feature_detected!("sse2") {
                assert_eq!(unsafe { pcm_s16le_energy_peak_sse2(&all_min) }, sc_min);
            }
            if std::arch::is_x86_feature_detected!("avx2") {
                assert_eq!(unsafe { pcm_s16le_energy_peak_avx2(&all_min) }, sc_min);
            }
        }

        for &len in &[0usize, 1, 7, 8, 9, 15, 16, 17, 31, 32, 33, 4000, 16000] {
            let mut x = 0xCAFE_BABEu32;
            let samples: Vec<i16> = (0..len)
                .map(|k| {
                    if k == 3 {
                        i16::MIN
                    } else if k == 5 {
                        i16::MAX
                    } else {
                        x = x.wrapping_mul(1664525).wrapping_add(1013904223);
                        (x >> 16) as i16
                    }
                })
                .collect();
            let sc = pcm_s16le_energy_peak_scalar(&samples);
            assert_eq!(pcm_s16le_energy_peak(&samples), sc, "auto len={len}");
            #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
            {
                if std::arch::is_x86_feature_detected!("sse2") {
                    assert_eq!(unsafe { pcm_s16le_energy_peak_sse2(&samples) }, sc, "sse2 len={len}");
                }
                if std::arch::is_x86_feature_detected!("avx2") {
                    assert_eq!(unsafe { pcm_s16le_energy_peak_avx2(&samples) }, sc, "avx2 len={len}");
                }
            }
        }
    }

    fn levels() -> Vec<SimdLevel> {
        let mut v = vec![SimdLevel::Scalar];
        #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
        {
            if std::arch::is_x86_feature_detected!("sse2") {
                v.push(SimdLevel::Sse2);
            }
            if std::arch::is_x86_feature_detected!("avx2") {
                v.push(SimdLevel::Avx2);
            }
        }
        v
    }

    fn lcg_f32(len: usize, seed: u32, scale: f32) -> Vec<f32> {
        let mut x = seed;
        (0..len)
            .map(|_| {
                x = x.wrapping_mul(1664525).wrapping_add(1013904223);
                ((x >> 8) as f32 / (1u32 << 24) as f32 * 2.0 - 1.0) * scale
            })
            .collect()
    }

    /// NumPy pairwise_sum 순서를 그대로 옮긴 기준 구현(재귀 · 8칸 누적 · 나머지 차례로).
    fn np_reference_sum(v: &[f64]) -> f64 {
        let n = v.len();
        if n < 8 {
            let mut r = 0.0;
            for &x in v {
                r += x;
            }
            return r;
        }
        if n <= 128 {
            let mut r = [0.0; 8];
            r.copy_from_slice(&v[..8]);
            let mut i = 8;
            while i < n - n % 8 {
                for j in 0..8 {
                    r[j] += v[i + j];
                }
                i += 8;
            }
            let mut res = ((r[0] + r[1]) + (r[2] + r[3])) + ((r[4] + r[5]) + (r[6] + r[7]));
            while i < n {
                res += v[i];
                i += 1;
            }
            return res;
        }
        let mut n2 = n / 2;
        n2 -= n2 % 8;
        np_reference_sum(&v[..n2]) + np_reference_sum(&v[n2..])
    }

    #[test]
    fn sum_sq_f32_to_f64_paths_bit_identical_and_match_numpy_order() {
        for &len in &[0usize, 1, 5, 7, 8, 9, 15, 16, 17, 64, 127, 128, 129, 255, 705, 1000, 4000, 32000, 100_001] {
            let x = lcg_f32(len, 0xA5A5_0001 ^ len as u32, 1.0);
            let sq: Vec<f64> = x.iter().map(|&v| (v as f64) * (v as f64)).collect();
            let want = np_reference_sum(&sq);
            for lv in levels() {
                let got = sum_sq_f32_to_f64_with(lv, &x);
                assert_eq!(got.to_bits(), want.to_bits(), "{lv:?} len={len}");
            }
            assert_eq!(sum_sq_f32_to_f64(&x).to_bits(), want.to_bits());
            assert_eq!(np_pairwise_sum_f64(&sq).to_bits(), want.to_bits());
        }
        // 극단값: f32 최댓값의 제곱도 f64에서 넘치지 않는다
        let big = vec![f32::MAX; 33];
        let want = 33.0 * (f32::MAX as f64) * (f32::MAX as f64);
        for lv in levels() {
            let got = sum_sq_f32_to_f64_with(lv, &big);
            assert!(got.is_finite() && ((got - want) / want).abs() < 1e-12, "{lv:?}");
        }
    }

    fn lcg_f64(len: usize, seed: u32) -> Vec<f64> {
        let mut x = seed;
        (0..len)
            .map(|_| {
                x = x.wrapping_mul(1664525).wrapping_add(1013904223);
                ((x >> 8) as f64 / (1u32 << 24) as f64 * 2.0 - 1.0) * 0.731
            })
            .collect()
    }

    #[test]
    fn sum_sq_diff_and_dot_f64_paths_bit_identical() {
        for &len in &[0usize, 1, 3, 7, 8, 9, 15, 16, 17, 127, 128, 129, 600, 614, 640, 1920, 4097, 48_000 + 3] {
            let a = lcg_f64(len, 0x0BAD_F00D);
            let b = lcg_f64(len, 0x1234_5678);
            let d: Vec<f64> = a.iter().zip(&b).map(|(&p, &q)| (p - q) * (p - q)).collect();
            let m: Vec<f64> = a.iter().zip(&b).map(|(&p, &q)| p * q).collect();
            let want_d = np_reference_sum(&d);
            let want_m = np_reference_sum(&m);
            for lv in levels() {
                assert_eq!(sum_sq_diff_f64_with(lv, &a, &b).to_bits(), want_d.to_bits(), "diff {lv:?} len={len}");
                assert_eq!(dot_f64_with(lv, &a, &b).to_bits(), want_m.to_bits(), "dot {lv:?} len={len}");
            }
            assert_eq!(sum_sq_diff_f64(&a, &b).to_bits(), want_d.to_bits());
            assert_eq!(dot_f64(&a, &b).to_bits(), want_m.to_bits());
            // 자기 내적 = 제곱합, 같은 슬라이스의 차는 0
            let sq: Vec<f64> = a.iter().map(|&v| v * v).collect();
            assert_eq!(dot_f64(&a, &a).to_bits(), np_reference_sum(&sq).to_bits());
            assert_eq!(sum_sq_diff_f64(&a, &a), 0.0);
        }
        // 어긋난 시작(겹친 창) — 정렬되지 않은 자리에서 시작해도 같다
        let x = lcg_f64(3000, 99);
        for &lag in &[1usize, 26, 101, 176] {
            let want = np_reference_sum(&x[..640 - lag].iter().zip(&x[lag..640]).map(|(&p, &q)| p * q).collect::<Vec<_>>());
            for lv in levels() {
                assert_eq!(dot_f64_with(lv, &x[..640 - lag], &x[lag..640]).to_bits(), want.to_bits(), "{lv:?} lag={lag}");
            }
        }
    }

    #[test]
    #[should_panic]
    fn dot_f64_rejects_length_mismatch() {
        let _ = dot_f64(&[1.0, 2.0], &[1.0]);
    }

    #[test]
    #[should_panic]
    fn sum_sq_diff_f64_rejects_length_mismatch() {
        let _ = sum_sq_diff_f64(&[1.0], &[1.0, 2.0]);
    }

    #[test]
    fn mse_diff_f32_paths_bit_identical() {
        for &len in &[1usize, 3, 8, 13, 128, 129, 1000, 270 * 203, 1080 * 37 + 5] {
            let a = lcg_f32(len, 0x1357_9BDF, 255.0);
            let b = lcg_f32(len, 0x2468_ACE0, 255.0);
            let d: Vec<f64> = a.iter().zip(&b).map(|(&p, &q)| {
                let t = p as f64 - q as f64;
                t * t
            }).collect();
            let want = np_reference_sum(&d) / len as f64;
            for lv in levels() {
                assert_eq!(mse_diff_f32_with(lv, &a, &b).to_bits(), want.to_bits(), "{lv:?} len={len}");
            }
        }
        assert!(mse_diff_f32(&[], &[]).is_nan());
        assert_eq!(mse_diff_f32(&[1.0, 2.0, 9.0], &[1.0, 2.0]), 0.0, "짧은 쪽 길이까지만");
    }

    #[test]
    fn reflect_101_matches_opencv_border_interpolate() {
        assert_eq!(reflect_101(-1, 5), 1);
        assert_eq!(reflect_101(-2, 5), 2);
        assert_eq!(reflect_101(5, 5), 3);
        assert_eq!(reflect_101(6, 5), 2);
        assert_eq!(reflect_101(0, 1), 0);
        assert_eq!(reflect_101(-7, 1), 0);
        // 짧은 변의 되풀이 반사: len 3에서 −12 → 12 → −8 → 8 → −4 → 4 → 0
        assert_eq!(reflect_101(-12, 3), 0);
        assert_eq!(reflect_101(13, 3), 1);
        assert_eq!(reflect_101(isize::MIN, 2), 0);
        assert_eq!(reflect_101(isize::MAX, 2), 1);
        assert!(reflect_101(isize::MIN, 7) < 7 && reflect_101(isize::MAX, 7) < 7);
        for len in 2..9usize {
            for p in -40isize..40 {
                assert!(reflect_101(p, len) < len);
            }
        }
    }

    #[test]
    fn gaussian_kernel_sizes_and_weights_follow_opencv() {
        assert_eq!(gaussian_ksize(1.0), 9);
        assert_eq!(gaussian_ksize(3.0), 25);
        for &sigma in &[1.0, 3.0] {
            let k = gaussian_kernel_f32(sigma);
            assert_eq!(k.len(), gaussian_ksize(sigma));
            let n = k.len();
            for i in 0..n / 2 {
                assert_eq!(k[i].to_bits(), k[n - 1 - i].to_bits(), "대칭");
                assert!(k[i] < k[i + 1], "가운데로 갈수록 커진다");
            }
            let s: f64 = k.iter().map(|&v| v as f64).sum();
            assert!((s - 1.0).abs() < 1e-6, "합 1: {s}");
            // 정규분포 꼴: 가운데 대비 비율이 exp(-d^2 / (2 sigma^2))
            let c = k[n / 2] as f64;
            let r = k[n / 2 + 1] as f64 / c;
            assert!((r - (-1.0 / (2.0 * sigma * sigma)).exp()).abs() < 1e-6);
        }
        // OpenCV getGaussianKernel(9, 1, CV_32F)[4] = 0.39894348 · (25, 3)[12] = 0.13298453 실측과 같다
        assert_eq!(gaussian_kernel_f32(1.0)[4], 0.398_943_48_f32);
        assert_eq!(gaussian_kernel_f32(3.0)[12], 0.132_984_53_f32);
    }

    fn naive_blur(src: &[f32], w: usize, h: usize, sigma: f64) -> Vec<f64> {
        let k = gaussian_kernel_f32(sigma);
        let kx: Vec<f64> = if w == 1 { vec![1.0] } else { k.iter().map(|&v| v as f64).collect() };
        let ky: Vec<f64> = if h == 1 { vec![1.0] } else { k.iter().map(|&v| v as f64).collect() };
        let (hx, hy) = (kx.len() as isize / 2, ky.len() as isize / 2);
        let mut out = vec![0.0; w * h];
        for y in 0..h {
            for x in 0..w {
                let mut s = 0.0;
                for (j, &wy) in ky.iter().enumerate() {
                    let yy = reflect_101(y as isize + j as isize - hy, h);
                    for (i, &wx) in kx.iter().enumerate() {
                        let xx = reflect_101(x as isize + i as isize - hx, w);
                        s += wy * wx * src[yy * w + xx] as f64;
                    }
                }
                out[y * w + x] = s;
            }
        }
        out
    }

    #[test]
    fn gaussian_blur_paths_bit_identical_and_close_to_naive_convolution() {
        for &(w, h) in &[(1usize, 1usize), (1, 7), (7, 1), (3, 2), (5, 5), (8, 3), (17, 9), (33, 30), (64, 41)] {
            let src: Vec<f32> = lcg_f32(w * h, 0xBEEF ^ (w * 131 + h) as u32, 127.5).iter().map(|v| v + 127.5).collect();
            for &sigma in &[1.0, 3.0] {
                let base = gaussian_blur_f32_2d_with(SimdLevel::Scalar, &src, w, h, sigma);
                assert_eq!(base.len(), w * h);
                for lv in levels() {
                    let got = gaussian_blur_f32_2d_with(lv, &src, w, h, sigma);
                    let same = got.iter().zip(&base).all(|(a, b)| a.to_bits() == b.to_bits());
                    assert!(same, "{lv:?} {w}x{h} sigma={sigma}");
                }
                let want = naive_blur(&src, w, h, sigma);
                for (i, (&g, &n)) in base.iter().zip(&want).enumerate() {
                    assert!((g as f64 - n).abs() < 2e-3, "{w}x{h} sigma={sigma} i={i}: {g} vs {n}");
                }
            }
        }
        // 한 색 판은 흐려도 그대로다(커널 합 1)
        let flat = vec![200.0_f32; 40 * 30];
        for v in gaussian_blur_f32_2d(&flat, 40, 30, 3.0) {
            assert!((v - 200.0).abs() < 1e-3);
        }
        assert!(gaussian_blur_f32_2d(&[], 0, 0, 1.0).is_empty());
    }
}
