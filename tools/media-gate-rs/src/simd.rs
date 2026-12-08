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
}
