//! Independent wasm32 SIMD kernels. No filesystem, JS imports, or process launch.
use std::arch::wasm32::*;
use std::cell::RefCell;

thread_local! {
    static BUF: RefCell<Vec<f64>> = const {RefCell::new(Vec::new())};
}

#[no_mangle]
pub extern "C" fn prepare(n: usize) -> *mut f64 {
    BUF.with_borrow_mut(|b| {
        b.resize(n, 0.0);
        b.as_mut_ptr()
    })
}

// Bounds are checked on every complete block. Two -32768s can produce
// 0x80000000, so dot products must be widened as unsigned pairs.
fn squares(samples: &[i16]) -> u64 {
    let mut acc = u64x2_splat(0);
    let mut blocks = samples.chunks_exact(8);
    for chunk in &mut blocks {
        // SAFETY: each block has exactly 16 readable bytes. v128_load is unaligned.
        let a = unsafe { v128_load(chunk.as_ptr().cast()) };
        let sq = i32x4_dot_i16x8(a, a);
        acc = u64x2_add(
            acc,
            u64x2_add(u64x2_extend_low_u32x4(sq), u64x2_extend_high_u32x4(sq)),
        );
    }
    let tail = blocks
        .remainder()
        .iter()
        .map(|&x| (i32::from(x) * i32::from(x)) as u64)
        .sum::<u64>();
    u64x2_extract_lane::<0>(acc) + u64x2_extract_lane::<1>(acc) + tail
}

#[no_mangle]
pub extern "C" fn energy(n: usize, hop: usize) {
    BUF.with_borrow_mut(|buf| {
        let (input, out) = buf.split_at_mut(n.div_ceil(4));
        // SAFETY: input is separate from output and covers at least n i16s.
        let samples = unsafe { std::slice::from_raw_parts(input.as_ptr().cast::<i16>(), n) };
        for (x, dst) in samples.chunks(hop).zip(out) {
            *dst = (squares(x) as f64 / 1073741824.0 / x.len() as f64).sqrt();
        }
    });
}

#[no_mangle]
pub extern "C" fn normalize(peak: f64) {
    BUF.with_borrow_mut(|b| {
        let mut acc = f64x2_splat(0.0);
        let mut pairs = b.chunks_exact(2);
        for p in &mut pairs {
            acc = f64x2_max(acc, f64x2_abs(f64x2(p[0], p[1])));
        }
        let tail = pairs.remainder().first().copied().unwrap_or_default().abs();
        // Like Math.max, propagate NaN to all output samples.
        let max = f64x2_extract_lane::<0>(f64x2_max(
            f64x2_max(acc, i64x2_shuffle::<1, 0>(acc, acc)),
            f64x2_splat(tail),
        ));
        if max != 0.0 {
            let gain = peak / max;
            for x in b.iter_mut() {
                *x *= gain;
            }
        }
    });
}
