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

/// 스칼라 폴백: 두 줄(ry, ry+1)의 [x0, x1) 구간을 변환한다.
#[inline(always)]
fn convert_row_pair_scalar(s0: &[u8], s1: &[u8], y0: &mut [u8], y1: &mut [u8], u: &mut [u8], v: &mut [u8]) {
    for (((((a, b), ya), yb), uo), vo) in s0
        .as_chunks::<6>().0.iter()
        .zip(s1.as_chunks::<6>().0.iter())
        .zip(y0.as_chunks_mut::<2>().0.iter_mut())
        .zip(y1.as_chunks_mut::<2>().0.iter_mut())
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

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum SimdLevel {
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    Avx2,
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    Sse2,
    Scalar,
}

#[inline(always)]
fn detect_simd() -> SimdLevel {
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

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
unsafe fn convert_row_pair_avx2(s0: &[u8], s1: &[u8], y0: &mut [u8], y1: &mut [u8], u: &mut [u8], v: &mut [u8]) {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    let pairs = (s0.len() / 6)
        .min(s1.len() / 6)
        .min(y0.len() / 2)
        .min(y1.len() / 2)
        .min(u.len())
        .min(v.len());
    let pixels = pairs * 2;
    let blocks16 = pixels / 16;

    // 16픽셀(48바이트 = 3x16B) RGB24 → 평면 R/G/B 디인터리브 마스크(두 128비트 레인 동일 적용: low=s0, high=s1)
    let shuf_r0 = _mm256_setr_epi8(
        0, 3, 6, 9, 12, 15, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1,
        0, 3, 6, 9, 12, 15, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1,
    );
    let shuf_r1 = _mm256_setr_epi8(
        -1, -1, -1, -1, -1, -1, 2, 5, 8, 11, 14, -1, -1, -1, -1, -1,
        -1, -1, -1, -1, -1, -1, 2, 5, 8, 11, 14, -1, -1, -1, -1, -1,
    );
    let shuf_r2 = _mm256_setr_epi8(
        -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, 1, 4, 7, 10, 13,
        -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, 1, 4, 7, 10, 13,
    );

    let shuf_g0 = _mm256_setr_epi8(
        1, 4, 7, 10, 13, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1,
        1, 4, 7, 10, 13, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1,
    );
    let shuf_g1 = _mm256_setr_epi8(
        -1, -1, -1, -1, -1, 0, 3, 6, 9, 12, 15, -1, -1, -1, -1, -1,
        -1, -1, -1, -1, -1, 0, 3, 6, 9, 12, 15, -1, -1, -1, -1, -1,
    );
    let shuf_g2 = _mm256_setr_epi8(
        -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, 2, 5, 8, 11, 14,
        -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, 2, 5, 8, 11, 14,
    );

    let shuf_b0 = _mm256_setr_epi8(
        2, 5, 8, 11, 14, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1,
        2, 5, 8, 11, 14, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1,
    );
    let shuf_b1 = _mm256_setr_epi8(
        -1, -1, -1, -1, -1, 1, 4, 7, 10, 13, -1, -1, -1, -1, -1, -1,
        -1, -1, -1, -1, -1, 1, 4, 7, 10, 13, -1, -1, -1, -1, -1, -1,
    );
    let shuf_b2 = _mm256_setr_epi8(
        -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, 0, 3, 6, 9, 12, 15,
        -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, 0, 3, 6, 9, 12, 15,
    );

    let zero = _mm256_setzero_si256();
    let ones_16 = _mm256_set1_epi16(1);
    let twos_16 = _mm256_set1_epi16(2);
    // YR = 11966, YG = 40254 = 2 * 20127 (g << 1은 0..=510으로 i16 정확 표현)
    let k_yr_yg2 = _mm256_set1_epi32(((YG / 2) << 16) | (YR & 0xFFFF));
    // YB = 4064, 16384 * 2 = 32768
    let k_yb_rnd = _mm256_set1_epi32((16384 << 16) | (YB & 0xFFFF));
    let v_2 = _mm256_set1_epi32(2);
    let v_16 = _mm256_set1_epi32(16);
    let v_128 = _mm256_set1_epi32(128);
    let v_240 = _mm256_set1_epi32(240);
    let v_round = _mm256_set1_epi32(32768);
    let v_ur = _mm256_set1_epi32(UR);
    let v_ug = _mm256_set1_epi32(UG);
    let v_ub = _mm256_set1_epi32(UB);
    let v_vr = _mm256_set1_epi32(VR);
    let v_vg = _mm256_set1_epi32(VG);
    let v_vb = _mm256_set1_epi32(VB);

    for blk in 0..blocks16 {
        let off_rgb = blk * 48;
        let off_y = blk * 16;
        let off_uv = blk * 8;
        let p0 = s0.as_ptr().add(off_rgb);
        let p1 = s1.as_ptr().add(off_rgb);

        let c0 = _mm256_set_m128i(
            _mm_loadu_si128(p1 as *const __m128i),
            _mm_loadu_si128(p0 as *const __m128i),
        );
        let c1 = _mm256_set_m128i(
            _mm_loadu_si128(p1.add(16) as *const __m128i),
            _mm_loadu_si128(p0.add(16) as *const __m128i),
        );
        let c2 = _mm256_set_m128i(
            _mm_loadu_si128(p1.add(32) as *const __m128i),
            _mm_loadu_si128(p0.add(32) as *const __m128i),
        );

        let r8 = _mm256_or_si256(
            _mm256_or_si256(_mm256_shuffle_epi8(c0, shuf_r0), _mm256_shuffle_epi8(c1, shuf_r1)),
            _mm256_shuffle_epi8(c2, shuf_r2),
        );
        let g8 = _mm256_or_si256(
            _mm256_or_si256(_mm256_shuffle_epi8(c0, shuf_g0), _mm256_shuffle_epi8(c1, shuf_g1)),
            _mm256_shuffle_epi8(c2, shuf_g2),
        );
        let b8 = _mm256_or_si256(
            _mm256_or_si256(_mm256_shuffle_epi8(c0, shuf_b0), _mm256_shuffle_epi8(c1, shuf_b1)),
            _mm256_shuffle_epi8(c2, shuf_b2),
        );

        // low 128b = s0[0..8], high 128b = s1[0..8] (16비트 확장)
        let r_lo = _mm256_unpacklo_epi8(r8, zero);
        let r_hi = _mm256_unpackhi_epi8(r8, zero);
        let g_lo = _mm256_unpacklo_epi8(g8, zero);
        let g_hi = _mm256_unpackhi_epi8(g8, zero);
        let b_lo = _mm256_unpacklo_epi8(b8, zero);
        let b_hi = _mm256_unpackhi_epi8(b8, zero);

        // Y 계산 (32비트 정수 SIMD: madd_epi16 → i32 합 → srai_epi32(16) + 16)
        let g2_lo = _mm256_add_epi16(g_lo, g_lo);
        let g2_hi = _mm256_add_epi16(g_hi, g_hi);

        let y_0 = _mm256_add_epi32(
            _mm256_srai_epi32(
                _mm256_add_epi32(
                    _mm256_madd_epi16(_mm256_unpacklo_epi16(r_lo, g2_lo), k_yr_yg2),
                    _mm256_madd_epi16(_mm256_unpacklo_epi16(b_lo, twos_16), k_yb_rnd),
                ),
                16,
            ),
            v_16,
        );
        let y_1 = _mm256_add_epi32(
            _mm256_srai_epi32(
                _mm256_add_epi32(
                    _mm256_madd_epi16(_mm256_unpackhi_epi16(r_lo, g2_lo), k_yr_yg2),
                    _mm256_madd_epi16(_mm256_unpackhi_epi16(b_lo, twos_16), k_yb_rnd),
                ),
                16,
            ),
            v_16,
        );
        let y_2 = _mm256_add_epi32(
            _mm256_srai_epi32(
                _mm256_add_epi32(
                    _mm256_madd_epi16(_mm256_unpacklo_epi16(r_hi, g2_hi), k_yr_yg2),
                    _mm256_madd_epi16(_mm256_unpacklo_epi16(b_hi, twos_16), k_yb_rnd),
                ),
                16,
            ),
            v_16,
        );
        let y_3 = _mm256_add_epi32(
            _mm256_srai_epi32(
                _mm256_add_epi32(
                    _mm256_madd_epi16(_mm256_unpackhi_epi16(r_hi, g2_hi), k_yr_yg2),
                    _mm256_madd_epi16(_mm256_unpackhi_epi16(b_hi, twos_16), k_yb_rnd),
                ),
                16,
            ),
            v_16,
        );

        let y16_lo = _mm256_packus_epi32(y_0, y_1);
        let y16_hi = _mm256_packus_epi32(y_2, y_3);
        let y8 = _mm256_packus_epi16(y16_lo, y16_hi);
        _mm_storeu_si128(y0.as_mut_ptr().add(off_y) as *mut __m128i, _mm256_castsi256_si128(y8));
        _mm_storeu_si128(y1.as_mut_ptr().add(off_y) as *mut __m128i, _mm256_extracti128_si256(y8, 1));

        // UV 계산: 2x2 평균 8개 동시 산출 → 32비트 정수 mullo_epi32 + srai_epi32 + clamp(16, 240)
        let rp_lo = _mm256_madd_epi16(r_lo, ones_16);
        let rp_hi = _mm256_madd_epi16(r_hi, ones_16);
        let r_s0 = _mm256_permute2x128_si256(rp_lo, rp_hi, 0x20);
        let r_s1 = _mm256_permute2x128_si256(rp_lo, rp_hi, 0x31);
        let avg_r = _mm256_srli_epi32(_mm256_add_epi32(_mm256_add_epi32(r_s0, r_s1), v_2), 2);

        let gp_lo = _mm256_madd_epi16(g_lo, ones_16);
        let gp_hi = _mm256_madd_epi16(g_hi, ones_16);
        let g_s0 = _mm256_permute2x128_si256(gp_lo, gp_hi, 0x20);
        let g_s1 = _mm256_permute2x128_si256(gp_lo, gp_hi, 0x31);
        let avg_g = _mm256_srli_epi32(_mm256_add_epi32(_mm256_add_epi32(g_s0, g_s1), v_2), 2);

        let bp_lo = _mm256_madd_epi16(b_lo, ones_16);
        let bp_hi = _mm256_madd_epi16(b_hi, ones_16);
        let b_s0 = _mm256_permute2x128_si256(bp_lo, bp_hi, 0x20);
        let b_s1 = _mm256_permute2x128_si256(bp_lo, bp_hi, 0x31);
        let avg_b = _mm256_srli_epi32(_mm256_add_epi32(_mm256_add_epi32(b_s0, b_s1), v_2), 2);

        let u_sum = _mm256_add_epi32(
            _mm256_add_epi32(_mm256_mullo_epi32(v_ur, avg_r), _mm256_mullo_epi32(v_ug, avg_g)),
            _mm256_add_epi32(_mm256_mullo_epi32(v_ub, avg_b), v_round),
        );
        let u32 = _mm256_min_epi32(_mm256_max_epi32(_mm256_add_epi32(_mm256_srai_epi32(u_sum, 16), v_128), v_16), v_240);

        let v_sum = _mm256_add_epi32(
            _mm256_add_epi32(_mm256_mullo_epi32(v_vr, avg_r), _mm256_mullo_epi32(v_vg, avg_g)),
            _mm256_add_epi32(_mm256_mullo_epi32(v_vb, avg_b), v_round),
        );
        let v32 = _mm256_min_epi32(_mm256_max_epi32(_mm256_add_epi32(_mm256_srai_epi32(v_sum, 16), v_128), v_16), v_240);

        let uv16 = _mm256_permute4x64_epi64(_mm256_packus_epi32(u32, v32), 0xD8);
        let uv8 = _mm_packus_epi16(_mm256_castsi256_si128(uv16), _mm256_extracti128_si256(uv16, 1));
        _mm_storel_epi64(u.as_mut_ptr().add(off_uv) as *mut __m128i, uv8);
        _mm_storel_epi64(v.as_mut_ptr().add(off_uv) as *mut __m128i, _mm_srli_si128(uv8, 8));
    }

    let done = blocks16 * 16;
    if done < pixels {
        convert_row_pair_scalar(
            &s0[done * 3..],
            &s1[done * 3..],
            &mut y0[done..],
            &mut y1[done..],
            &mut u[done / 2..],
            &mut v[done / 2..],
        );
    }
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "sse2")]
unsafe fn convert_row_pair_sse2(s0: &[u8], s1: &[u8], y0: &mut [u8], y1: &mut [u8], u: &mut [u8], v: &mut [u8]) {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    let pairs = (s0.len() / 6)
        .min(s1.len() / 6)
        .min(y0.len() / 2)
        .min(y1.len() / 2)
        .min(u.len())
        .min(v.len());
    let pixels = pairs * 2;
    let blocks8 = pixels / 8;

    let k_yr_yg2 = _mm_set1_epi32(((YG / 2) << 16) | (YR & 0xFFFF));
    let k_yb_rnd = _mm_set1_epi32((16384 << 16) | (YB & 0xFFFF));
    let k_ur_ug = _mm_set1_epi32(((UG & 0xFFFF) << 16) | (UR & 0xFFFF));
    let k_ub_rnd = _mm_set1_epi32((16384 << 16) | (UB & 0xFFFF));
    let k_vr_vg = _mm_set1_epi32(((VG & 0xFFFF) << 16) | (VR & 0xFFFF));
    let k_vb_rnd = _mm_set1_epi32((16384 << 16) | (VB & 0xFFFF));
    let v_16_32 = _mm_set1_epi32(16);
    let v_128_32 = _mm_set1_epi32(128);
    let v_16_16 = _mm_set1_epi16(16);
    let v_240_16 = _mm_set1_epi16(240);

    for blk in 0..blocks8 {
        let base = blk * 24;
        let off_y = blk * 8;
        let off_uv = blk * 4;
        let a = &s0[base..base + 24];
        let b = &s1[base..base + 24];

        // 8픽셀(2줄) RGB를 4픽셀씩 SSE2 16비트 쌍으로 묶어 madd_epi16 → 32비트 정확 연산
        let mut r_avg = [0i16; 4];
        let mut g_avg = [0i16; 4];
        let mut b_avg = [0i16; 4];
        for half in 0..2 {
            let h = half * 12;
            let rg0 = _mm_setr_epi16(
                a[h] as i16, (a[h + 1] as i16) << 1,
                a[h + 3] as i16, (a[h + 4] as i16) << 1,
                a[h + 6] as i16, (a[h + 7] as i16) << 1,
                a[h + 9] as i16, (a[h + 10] as i16) << 1,
            );
            let b0 = _mm_setr_epi16(
                a[h + 2] as i16, 2, a[h + 5] as i16, 2,
                a[h + 8] as i16, 2, a[h + 11] as i16, 2,
            );
            let y0_32 = _mm_add_epi32(
                _mm_srai_epi32(_mm_add_epi32(_mm_madd_epi16(rg0, k_yr_yg2), _mm_madd_epi16(b0, k_yb_rnd)), 16),
                v_16_32,
            );

            let rg1 = _mm_setr_epi16(
                b[h] as i16, (b[h + 1] as i16) << 1,
                b[h + 3] as i16, (b[h + 4] as i16) << 1,
                b[h + 6] as i16, (b[h + 7] as i16) << 1,
                b[h + 9] as i16, (b[h + 10] as i16) << 1,
            );
            let b1 = _mm_setr_epi16(
                b[h + 2] as i16, 2, b[h + 5] as i16, 2,
                b[h + 8] as i16, 2, b[h + 11] as i16, 2,
            );
            let y1_32 = _mm_add_epi32(
                _mm_srai_epi32(_mm_add_epi32(_mm_madd_epi16(rg1, k_yr_yg2), _mm_madd_epi16(b1, k_yb_rnd)), 16),
                v_16_32,
            );

            let y16 = _mm_packs_epi32(y0_32, y1_32);
            let y8 = _mm_packus_epi16(y16, y16);
            let mut bytes = [0u8; 8];
            _mm_storel_epi64(bytes.as_mut_ptr() as *mut __m128i, y8);
            y0[off_y + half * 4..off_y + half * 4 + 4].copy_from_slice(&bytes[0..4]);
            y1[off_y + half * 4..off_y + half * 4 + 4].copy_from_slice(&bytes[4..8]);

            for p in 0..2 {
                let o = h + p * 6;
                let idx = half * 2 + p;
                r_avg[idx] = ((a[o] as i32 + a[o + 3] as i32 + b[o] as i32 + b[o + 3] as i32 + 2) >> 2) as i16;
                g_avg[idx] = ((a[o + 1] as i32 + a[o + 4] as i32 + b[o + 1] as i32 + b[o + 4] as i32 + 2) >> 2) as i16;
                b_avg[idx] = ((a[o + 2] as i32 + a[o + 5] as i32 + b[o + 2] as i32 + b[o + 5] as i32 + 2) >> 2) as i16;
            }
        }

        let rg_uv = _mm_setr_epi16(
            r_avg[0], g_avg[0], r_avg[1], g_avg[1], r_avg[2], g_avg[2], r_avg[3], g_avg[3],
        );
        let b_uv = _mm_setr_epi16(b_avg[0], 2, b_avg[1], 2, b_avg[2], 2, b_avg[3], 2);

        let u32 = _mm_add_epi32(
            _mm_srai_epi32(_mm_add_epi32(_mm_madd_epi16(rg_uv, k_ur_ug), _mm_madd_epi16(b_uv, k_ub_rnd)), 16),
            v_128_32,
        );
        let v32 = _mm_add_epi32(
            _mm_srai_epi32(_mm_add_epi32(_mm_madd_epi16(rg_uv, k_vr_vg), _mm_madd_epi16(b_uv, k_vb_rnd)), 16),
            v_128_32,
        );
        let uv16 = _mm_min_epi16(_mm_max_epi16(_mm_packs_epi32(u32, v32), v_16_16), v_240_16);
        let uv8 = _mm_packus_epi16(uv16, uv16);
        let mut uv_bytes = [0u8; 8];
        _mm_storel_epi64(uv_bytes.as_mut_ptr() as *mut __m128i, uv8);
        u[off_uv..off_uv + 4].copy_from_slice(&uv_bytes[0..4]);
        v[off_uv..off_uv + 4].copy_from_slice(&uv_bytes[4..8]);
    }

    let done = blocks8 * 8;
    if done < pixels {
        convert_row_pair_scalar(
            &s0[done * 3..],
            &s1[done * 3..],
            &mut y0[done..],
            &mut y1[done..],
            &mut u[done / 2..],
            &mut v[done / 2..],
        );
    }
}

/// 두 줄(ry, ry+1)의 [x0, x1) 구간을 변환한다. y0/y1: 해당 두 줄의 Y 행, u/v: 해당 크로마 행.
#[inline(always)]
fn convert_row_pair_with(level: SimdLevel, s0: &[u8], s1: &[u8], y0: &mut [u8], y1: &mut [u8], u: &mut [u8], v: &mut [u8]) {
    match level {
        #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
        SimdLevel::Avx2 => unsafe { convert_row_pair_avx2(s0, s1, y0, y1, u, v) },
        #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
        SimdLevel::Sse2 => unsafe { convert_row_pair_sse2(s0, s1, y0, y1, u, v) },
        SimdLevel::Scalar => convert_row_pair_scalar(s0, s1, y0, y1, u, v),
    }
}

/// 영역을 변환한다. threads>1이면 가로 띠로 나눠 동시에 처리한다.
pub fn convert_region(src: &[u8], w: usize, h: usize, dst: &mut [u8], r: Region, threads: usize) {
    convert_region_with(detect_simd(), src, w, h, dst, r, threads);
}

fn convert_region_with(level: SimdLevel, src: &[u8], w: usize, h: usize, dst: &mut [u8], r: Region, threads: usize) {
    debug_assert!(w.is_multiple_of(2) && h.is_multiple_of(2) && r.x0.is_multiple_of(2) && r.y0.is_multiple_of(2) && r.x1.is_multiple_of(2) && r.y1.is_multiple_of(2));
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
            convert_row_pair_with(
                level,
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
    let level = detect_simd();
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
                convert_row_pair_with(
                    level,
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
    assert!(w.is_multiple_of(2) && h.is_multiple_of(2));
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
        for value in &mut frame[(5 * w * 3 + 30)..(5 * w * 3 + 45)] {
            *value = 255 - *value;
        }
        let mut d = a.clone(); // 베이스 YUV
        let n = convert_region_diff(&frame, &src, w, h, &mut d, Region { x0: 0, y0: 0, x1: w, y1: h });
        let mut e = vec![0u8; yuv420_len(w, h)];
        rgb_to_yuv420p(&frame, w, h, &mut e, 1);
        assert_eq!(d, e);
        assert!(n > 0 && n < w * h / 4, "변환 픽셀 {n}");
        assert_eq!(Region::aligned(-10, -10, 5, 5, w, h), None);
    }

    #[test]
    fn simd_matches_scalar_bit_exact_all_colors_and_regions() {
        // 1) 전색상 경계·격자 조합(16^3 = 4096색 + 0..255 전 단계) + 비정렬 너비(2..66) 비트 오차 0 검증
        let mut colors = Vec::new();
        let steps = [0u8, 1, 2, 15, 16, 31, 63, 64, 127, 128, 191, 192, 235, 240, 254, 255];
        for &r in &steps {
            for &g in &steps {
                for &b in &steps {
                    colors.push([r, g, b]);
                }
            }
        }
        for v in 0u8..=255 {
            colors.push([v, 255 - v, v.wrapping_mul(37)]);
            colors.push([v.wrapping_mul(13), v, v.wrapping_mul(73)]);
            colors.push([v.wrapping_mul(29), v.wrapping_mul(53), v]);
        }
        let w = 256usize;
        let h = (colors.len().div_ceil(w) + 1) & !1;
        let mut src = vec![0u8; w * h * 3];
        for (i, c) in colors.iter().enumerate() {
            src[i * 3] = c[0];
            src[i * 3 + 1] = c[1];
            src[i * 3 + 2] = c[2];
        }
        let full = Region { x0: 0, y0: 0, x1: w, y1: h };
        let mut ref_scalar = vec![0u8; yuv420_len(w, h)];
        convert_region_with(SimdLevel::Scalar, &src, w, h, &mut ref_scalar, full, 1);

        #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
        {
            if std::arch::is_x86_feature_detected!("sse2") {
                let mut out_sse2 = vec![0u8; yuv420_len(w, h)];
                convert_region_with(SimdLevel::Sse2, &src, w, h, &mut out_sse2, full, 1);
                assert_eq!(out_sse2, ref_scalar, "SSE2 출력이 스칼라와 1바이트라도 다르다");
            }
            if std::arch::is_x86_feature_detected!("avx2") {
                let mut out_avx2 = vec![0u8; yuv420_len(w, h)];
                convert_region_with(SimdLevel::Avx2, &src, w, h, &mut out_avx2, full, 1);
                assert_eq!(out_avx2, ref_scalar, "AVX2 출력이 스칼라와 1바이트라도 다르다");
            }
        }

        // 2) 다양한 홀수/짝수 Region 및 꼬리 폭(2, 4, 6, 8, 10, 14, 16, 18, 30, 32, 34) 비트 일치 검증
        let (rw, rh) = (74, 46);
        let rsrc: Vec<u8> = (0..rw * rh * 3).map(|i| ((i * 131 + 17) % 256) as u8).collect();
        let regions = [
            Region::aligned(0, 0, 2, 2, rw, rh).unwrap(),
            Region::aligned(1, 1, 5, 7, rw, rh).unwrap(),
            Region::aligned(3, 5, 11, 13, rw, rh).unwrap(),
            Region::aligned(6, 4, 16, 10, rw, rh).unwrap(),
            Region::aligned(5, 3, 19, 15, rw, rh).unwrap(),
            Region::aligned(2, 2, 34, 22, rw, rh).unwrap(),
            Region::aligned(17, 11, 51, 31, rw, rh).unwrap(),
            Region { x0: 0, y0: 0, x1: rw, y1: rh },
        ];
        for r in regions {
            let mut sc = vec![0xAAu8; yuv420_len(rw, rh)];
            convert_region_with(SimdLevel::Scalar, &rsrc, rw, rh, &mut sc, r, 1);
            let mut auto = vec![0xAAu8; yuv420_len(rw, rh)];
            convert_region(&rsrc, rw, rh, &mut auto, r, 3);
            assert_eq!(auto, sc, "자동 SIMD vs 스칼라 불일치: {r:?}");
            #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
            {
                if std::arch::is_x86_feature_detected!("sse2") {
                    let mut s2 = vec![0xAAu8; yuv420_len(rw, rh)];
                    convert_region_with(SimdLevel::Sse2, &rsrc, rw, rh, &mut s2, r, 1);
                    assert_eq!(s2, sc, "SSE2 vs 스칼라 불일치: {r:?}");
                }
                if std::arch::is_x86_feature_detected!("avx2") {
                    let mut a2 = vec![0xAAu8; yuv420_len(rw, rh)];
                    convert_region_with(SimdLevel::Avx2, &rsrc, rw, rh, &mut a2, r, 1);
                    assert_eq!(a2, sc, "AVX2 vs 스칼라 불일치: {r:?}");
                }
            }
        }
    }

    #[test]
    fn simd_matches_scalar_bit_exact_1080p() {
        let (w, h) = (1920, 1080);
        let mut x = 0x1234_5678u32;
        let mut src = vec![0u8; w * h * 3];
        for b in &mut src {
            x ^= x << 13;
            x ^= x >> 17;
            x ^= x << 5;
            *b = (x & 0xFF) as u8;
        }
        let full = Region { x0: 0, y0: 0, x1: w, y1: h };
        let mut sc = vec![0u8; yuv420_len(w, h)];
        let mut simd = vec![0u8; yuv420_len(w, h)];
        convert_region_with(SimdLevel::Scalar, &src, w, h, &mut sc, full, 1);
        rgb_to_yuv420p(&src, w, h, &mut simd, 4);
        assert_eq!(simd, sc, "1080p 프레임 SIMD vs 스칼라 비트 불일치");
    }
}

#[cfg(test)]
mod perf {
    use super::*;

    #[test]
    #[ignore]
    fn conversion_speed() {
        for (label, w, h) in [("1080p", 1920usize, 1080usize), ("4K", 3840usize, 2160usize)] {
            let src: Vec<u8> = (0..w * h * 3).map(|i| (i * 7 % 251) as u8).collect();
            let mut dst_sc = vec![0u8; yuv420_len(w, h)];
            let mut dst_simd = vec![0u8; yuv420_len(w, h)];
            let full = Region { x0: 0, y0: 0, x1: w, y1: h };
            let frames = 100usize;
            for t in [1usize, 4, 8] {
                let t0 = std::time::Instant::now();
                for _ in 0..frames {
                    convert_region_with(SimdLevel::Scalar, &src, w, h, &mut dst_sc, full, t);
                }
                let sc_ms = t0.elapsed().as_secs_f64() * 1000.0;

                let t1 = std::time::Instant::now();
                for _ in 0..frames {
                    rgb_to_yuv420p(&src, w, h, &mut dst_simd, t);
                }
                let simd_ms = t1.elapsed().as_secs_f64() * 1000.0;
                assert_eq!(dst_sc, dst_simd, "{label} diff!=0");
                eprintln!(
                    "{label} x{frames} threads={t} ({:?}): scalar={sc_ms:.2}ms ({:.3}ms/f) vs simd={simd_ms:.2}ms ({:.3}ms/f) -> {:.2}x",
                    detect_simd(),
                    sc_ms / frames as f64,
                    simd_ms / frames as f64,
                    sc_ms / simd_ms
                );
            }
        }
    }
}
