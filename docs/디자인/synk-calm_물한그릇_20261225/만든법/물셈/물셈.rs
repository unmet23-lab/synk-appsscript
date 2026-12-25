// 그릇에 담긴 물의 셈. 시안/lib/water.mjs의 step()과 look()을 그대로 옮겼다. 네 칸씩 한꺼번에 셈해 휴대폰이 덜 뜨겁다.
// 짓는 법은 옆의 짓기.sh에 있다. 식을 고칠 때는 water.mjs를 먼저 고치고 여기를 맞춘 뒤 시험/물셈.mjs로 둘을 견준다.
#![no_std]
#![no_main]
use core::arch::wasm32::*;
use core::ptr::addr_of_mut;

#[panic_handler]
fn stop(_: &core::panic::PanicInfo) -> ! { loop {} }

const MAX: usize = 40960;
#[repr(C, align(16))]
struct F([f32; MAX]);
#[repr(C, align(16))]
struct F2([f32; MAX * 2]);
#[repr(C, align(16))]
struct Line([f32; 1024]);

static mut B: F = F([0.0; MAX]);
static mut H: F = F([0.0; MAX]);
static mut E: F = F([0.0; MAX]);
static mut U: F = F([0.0; MAX]);
static mut V: F = F([0.0; MAX]);
static mut TOP: F = F([0.0; MAX]);
static mut WET: F = F([0.0; MAX]);
static mut WAS: F = F([0.0; MAX]);
static mut EVEN: F = F([0.0; MAX]);
static mut OUT: F2 = F2([0.0; MAX * 2]);
static mut LOWS: [u32; MAX] = [0; MAX];
static mut THINS: [u32; MAX] = [0; MAX];
static mut UNDER: Line = Line([0.0; 1024]);
static mut RIGHT: Line = Line([0.0; 1024]);
static mut UP: Line = Line([0.0; 1024]);
/// 재질 값: gravity, still, cling, film, smooth, yield, crest, edge, dry, thin, show0, show1, low, d, fast, full
static mut FEEL: [f32; 16] = [0.0; 16];
/// 돌려줄 값: stir, flowX, flowY, lap, meanX, meanY
static mut SAY: [f32; 8] = [0.0; 8];
static mut NX: usize = 0;
static mut NY: usize = 0;
/// 가장자리가 아닌 칸이면 1
static mut INSIDE: [u8; MAX] = [0; MAX];

#[no_mangle]
pub unsafe extern "C" fn most() -> usize { MAX }
#[no_mangle]
pub unsafe extern "C" fn size(nx: usize, ny: usize) {
    NX = nx; NY = ny;
    let inside = addr_of_mut!(INSIDE) as *mut u8;
    for j in 0..ny { for i in 0..nx { *inside.add(j * nx + i) = (i > 0 && j > 0 && i < nx - 1 && j < ny - 1) as u8; } }
}
/// 이름 순서대로 자리를 알려 준다: b h e u v top wet was even out feel say
#[no_mangle]
pub unsafe extern "C" fn at(which: u32) -> *mut f32 {
    match which {
        0 => addr_of_mut!(B) as *mut f32, 1 => addr_of_mut!(H) as *mut f32, 2 => addr_of_mut!(E) as *mut f32,
        3 => addr_of_mut!(U) as *mut f32, 4 => addr_of_mut!(V) as *mut f32, 5 => addr_of_mut!(TOP) as *mut f32,
        6 => addr_of_mut!(WET) as *mut f32, 7 => addr_of_mut!(WAS) as *mut f32, 8 => addr_of_mut!(EVEN) as *mut f32,
        9 => addr_of_mut!(OUT) as *mut f32, 10 => addr_of_mut!(FEEL) as *mut f32, _ => addr_of_mut!(SAY) as *mut f32,
    }
}

#[inline(always)]
fn clamp(x: f32, m: f32) -> f32 { if x > m { m } else if x < -m { -m } else { x } }
#[inline(always)]
unsafe fn ld(p: *const f32) -> v128 { v128_load(p as *const v128) }
#[inline(always)]
unsafe fn st(p: *mut f32, x: v128) { v128_store(p as *mut v128, x) }

/// 물의 셈 한 걸음
#[no_mangle]
pub unsafe extern "C" fn step(dt: f32, sx: f32, sy: f32) {
    let (nx, ny) = (NX, NY);
    let (b, h, e, u, v) = (at(0), at(1), at(2), at(3), at(4));
    let f = at(10);
    let (g, still, cling, film, smooth, soft, crest, edge) = (*f, *f.add(1), *f.add(2), *f.add(3), *f.add(4), *f.add(5), *f.add(6), *f.add(7));
    let (low, d, fast) = (*f.add(12), *f.add(13), *f.add(14));
    let (gd, ax, ay, nu, r) = (dt * g / d, dt * g * sx, dt * g * sy, smooth * dt / (d * d), dt / d);
    let (slow, drag) = (dt * still, dt * cling * film);
    let calm = 1.0 / (1.0 + slow + drag / (0.1 + film));
    let (last, end) = (nx - 1, ny - 1);

    let (v_low, v_gd, v_ax, v_ay, v_nu) = (f32x4_splat(low), f32x4_splat(gd), f32x4_splat(ax), f32x4_splat(ay), f32x4_splat(nu));
    let (v_calm, v_fast, v_slow, v_four) = (f32x4_splat(calm), f32x4_splat(fast), f32x4_splat(-fast), f32x4_splat(4.0));

    // 한 칸의 물살. 얕은 칸은 마른 바닥과 얇은 물을 다루는 길로 간다
    let cell = |i: usize, j: usize| {
        let k = j * nx + i;
        let (ek, uk, vk, hk) = (*e.add(k), *u.add(k), *v.add(k), *h.add(k));
        let inside = i > 0 && j > 0 && i < last && j < end;
        if hk > low && inside && *h.add(k + 1) > low && *h.add(k + nx) > low {
            let x = (uk + ax - gd * (*e.add(k + 1) - ek) + nu * (*u.add(k - 1) + *u.add(k + 1) + *u.add(k - nx) + *u.add(k + nx) - 4.0 * uk)) * calm;
            let y = (vk + ay - gd * (*e.add(k + nx) - ek) + nu * (*v.add(k - 1) + *v.add(k + 1) + *v.add(k - nx) + *v.add(k + nx) - 4.0 * vk)) * calm;
            *u.add(k) = clamp(x, fast);
            *v.add(k) = clamp(y, fast);
            return;
        }
        if i < last {
            let o = k + 1;
            let (ho, eo) = (*h.add(o), *e.add(o));
            let mut w = 0.0;
            if (hk > 0.0 || eo > ek) && (ho > 0.0 || ek > eo) {
                let round = (if i > 0 { *u.add(k - 1) } else { uk }) + *u.add(o) + (if j > 0 { *u.add(k - nx) } else { uk }) + (if j < end { *u.add(k + nx) } else { uk }) - 4.0 * uk;
                w = clamp((uk + ax - gd * (eo - ek) + (nu + edge) * round) / (1.0 + slow + drag / ((hk + ho) * 0.5 + film)), fast);
            }
            *u.add(k) = w;
        }
        if j < end {
            let o = k + nx;
            let (ho, eo) = (*h.add(o), *e.add(o));
            let mut w = 0.0;
            if (hk > 0.0 || eo > ek) && (ho > 0.0 || ek > eo) {
                let round = (if i > 0 { *v.add(k - 1) } else { vk }) + (if i < last { *v.add(k + 1) } else { vk }) + (if j > 0 { *v.add(k - nx) } else { vk }) + *v.add(o) - 4.0 * vk;
                w = clamp((vk + ay - gd * (eo - ek) + (nu + edge) * round) / (1.0 + slow + drag / ((hk + ho) * 0.5 + film)), fast);
            }
            *v.add(k) = w;
        }
    };
    for j in 0..ny {
        let mut i = 0;
        if j > 0 && j < end {
            cell(0, j);
            i = 1;
            while i + 4 <= last {
                let k = j * nx + i;
                let hk = ld(h.add(k));
                if !v128_any_true(v128_or(hk, v128_or(ld(h.add(k + 1)), ld(h.add(k + nx))))) {      // 물이 닿지 않은 벽은 건너뛴다
                    st(u.add(k), f32x4_splat(0.0)); st(v.add(k), f32x4_splat(0.0));
                    i += 4;
                    continue;
                }
                let deep = v128_and(f32x4_gt(hk, v_low), v128_and(f32x4_gt(ld(h.add(k + 1)), v_low), f32x4_gt(ld(h.add(k + nx)), v_low)));
                if i32x4_all_true(deep) {
                    let (ek, uk, vk) = (ld(e.add(k)), ld(u.add(k)), ld(v.add(k)));
                    let ru = f32x4_sub(f32x4_add(f32x4_add(ld(u.add(k - 1)), ld(u.add(k + 1))), f32x4_add(ld(u.add(k - nx)), ld(u.add(k + nx)))), f32x4_mul(v_four, uk));
                    let rv = f32x4_sub(f32x4_add(f32x4_add(ld(v.add(k - 1)), ld(v.add(k + 1))), f32x4_add(ld(v.add(k - nx)), ld(v.add(k + nx)))), f32x4_mul(v_four, vk));
                    let x = f32x4_mul(f32x4_add(f32x4_sub(f32x4_add(uk, v_ax), f32x4_mul(v_gd, f32x4_sub(ld(e.add(k + 1)), ek))), f32x4_mul(v_nu, ru)), v_calm);
                    let y = f32x4_mul(f32x4_add(f32x4_sub(f32x4_add(vk, v_ay), f32x4_mul(v_gd, f32x4_sub(ld(e.add(k + nx)), ek))), f32x4_mul(v_nu, rv)), v_calm);
                    st(u.add(k), f32x4_pmax(v_slow, f32x4_pmin(v_fast, x)));
                    st(v.add(k), f32x4_pmax(v_slow, f32x4_pmin(v_fast, y)));
                } else {
                    for q in i..i + 4 { cell(q, j); }
                }
                i += 4;
            }
        }
        while i < nx { cell(i, j); i += 1; }
    }

    // 물살이 실어 나른 만큼 물을 옮긴다. 넘겨주는 쪽의 깊이를 써서 없는 물이 넘어가지 않는다
    let (mut line, right, mut up) = (addr_of_mut!(UNDER) as *mut f32, addr_of_mut!(RIGHT) as *mut f32, addr_of_mut!(UP) as *mut f32);
    for i in 0..nx + 4 { *line.add(i) = 0.0; }
    let (zero, v_r, inv) = (f32x4_splat(0.0), f32x4_splat(r), f32x4_splat(1.0 / dt));
    let (v_soft, v_crest, v_thin, v_one, v_top, v_dry) = (f32x4_splat(soft), f32x4_splat(crest), f32x4_splat(1.0 / 0.03), f32x4_splat(1.0), f32x4_splat(0.75), f32x4_splat(1e-6));
    for j in 0..ny {
        let k0 = j * nx;
        *right = 0.0;                                       // right[i + 1]이 i칸에서 오른쪽으로 나가는 물이다
        let mut i = 0;
        while i < nx {
            let k = k0 + i;
            if i + 4 <= last && j < end {
                let (uk, vk, hk) = (ld(u.add(k)), ld(v.add(k)), ld(h.add(k)));
                st(right.add(i + 1), f32x4_mul(uk, v128_bitselect(hk, ld(h.add(k + 1)), f32x4_gt(uk, zero))));
                st(up.add(i), f32x4_mul(vk, v128_bitselect(hk, ld(h.add(k + nx)), f32x4_gt(vk, zero))));
                i += 4;
            } else {
                let (uk, vk, hk) = (*u.add(k), *v.add(k), *h.add(k));
                *right.add(i + 1) = if i < last { uk * if uk > 0.0 { hk } else { *h.add(k + 1) } } else { 0.0 };
                *up.add(i) = if j < end { vk * if vk > 0.0 { hk } else { *h.add(k + nx) } } else { 0.0 };
                i += 1;
            }
        }
        i = 0;
        while i < nx {
            let k = k0 + i;
            if i + 4 <= nx {
                let hk = ld(h.add(k));
                let flux = f32x4_add(f32x4_sub(ld(right.add(i)), ld(right.add(i + 1))), f32x4_sub(ld(line.add(i)), ld(up.add(i))));
                let now = f32x4_add(hk, f32x4_mul(v_r, flux));
                let rise = f32x4_mul(f32x4_sub(now, hk), inv);
                let to = v128_and(now, f32x4_gt(now, v_dry));
                let thick = f32x4_pmin(v_one, f32x4_mul(to, v_thin));
                let push = f32x4_add(v_soft, f32x4_mul(v_crest, f32x4_pmax(zero, f32x4_pmin(v_top, rise))));
                st(h.add(k), to);
                st(e.add(k), f32x4_add(f32x4_add(ld(b.add(k)), to), f32x4_mul(f32x4_mul(rise, f32x4_mul(thick, thick)), push)));
                i += 4;
            } else {
                let hk = *h.add(k);
                let now = hk + r * (*right.add(i) - *right.add(i + 1) + *line.add(i) - *up.add(i));
                let rise = (now - hk) / dt;
                let to = if now > 1e-6 { now } else { 0.0 };
                let thick = if to < 0.03 { to / 0.03 } else { 1.0 };
                *h.add(k) = to;
                *e.add(k) = *b.add(k) + to + rise * thick * thick * (soft + crest * if rise > 0.75 { 0.75 } else if rise > 0.0 { rise } else { 0.0 });
                i += 1;
            }
        }
        core::mem::swap(&mut line, &mut up);
    }
}

/// 그림에 넘길 물낯과 소리에 넘길 물살을 고른다. 셈이 깨졌으면 0을 돌려준다
#[no_mangle]
pub unsafe extern "C" fn look(dt: f32, fade: f32) -> u32 {
    let (nx, ny) = (NX, NY);
    let n = nx * ny;
    let (b, h, e, u, v, top, wet, was, even, out) = (at(0), at(1), at(2), at(3), at(4), at(5), at(6), at(7), at(8), at(9));
    let f = at(10);
    let (thin, show0, show1, low, d, full) = (*f.add(9), *f.add(10), *f.add(11), *f.add(12), *f.add(13), *f.add(15));
    let (lows, thins) = (addr_of_mut!(LOWS) as *mut u32, addr_of_mut!(THINS) as *mut u32);
    let (last, end) = (nx - 1, ny - 1);
    let map = addr_of_mut!(INSIDE) as *const u8;
    let inside = |k: usize| *map.add(k) != 0;
    let (mut sum, mut area) = (0f64, 0u32);
    for k in 0..n { let m = *h.add(k); sum += m as f64; if m > thin { area += 1; } }
    if !(sum > 0.2 * full as f64 && sum < 5.0 * full as f64) { return 0; }
    let mend = ((full as f64 - sum) / if area > 0 { area as f64 } else { 1.0 }) as f32;
    let (mut speed, mut mass, mut mx, mut my, mut lap) = (0f64, 0f64, 0f64, 0f64, 0f64);
    let (mut nl, mut nt) = (0usize, 0usize);
    for k in 0..n {
        let mut m = *h.add(k);
        if m > thin { m = if m + mend > 0.0 { m + mend } else { 0.0 }; *h.add(k) = m; *e.add(k) = *b.add(k) + m; }
        *wet.add(k) *= fade;
        if m > low {
            *top.add(k) = *e.add(k); *wet.add(k) = 1.0;
            let (uk, vk) = (*u.add(k), *v.add(k));
            speed += ((uk * uk + vk * vk) * m) as f64; mass += m as f64; mx += (uk * m) as f64; my += (vk * m) as f64;
        } else {
            *lows.add(nl) = k as u32; nl += 1;
            let c = m - *was.add(k); lap += (if c < 0.0 { -c } else { c }) as f64;
        }
        *was.add(k) = m;
    }
    let blur = |p: *const f32, k: usize, s: usize| {
        *p.add(s * k) * 0.25 + (*p.add(s * (k - 1)) + *p.add(s * (k + 1)) + *p.add(s * (k - nx)) + *p.add(s * (k + nx))) * 0.125
            + (*p.add(s * (k - nx - 1)) + *p.add(s * (k - nx + 1)) + *p.add(s * (k + nx - 1)) + *p.add(s * (k + nx + 1))) * 0.0625
    };
    // 끝에서는 안쪽을 되비춘다
    let four = |p: *const f32, k: usize, s: usize| {
        if *map.add(k) != 0 { return *p.add(s * (k - 1)) + *p.add(s * (k + 1)) + *p.add(s * (k - nx)) + *p.add(s * (k + nx)); }
        let (i, j) = (k % nx, k / nx);
        *p.add(s * if i > 0 { k - 1 } else { k + 1 }) + *p.add(s * if i < last { k + 1 } else { k - 1 })
            + *p.add(s * if j > 0 { k - nx } else { k + nx }) + *p.add(s * if j < end { k + nx } else { k - nx })
    };
    for q in 0..nl {
        let k = *lows.add(q) as usize;
        let m = if inside(k) { blur(h, k, 1) } else { *h.add(k) };
        *even.add(k) = m;
        let damp = m / 0.0045;
        if damp > *wet.add(k) { *wet.add(k) = if damp > 1.0 { 1.0 } else { damp }; }
        if m >= show1 { *top.add(k) = *b.add(k) + m; } else { *thins.add(nt) = k as u32; nt += 1; }
    }
    for it in 0..8 {
        for q in 0..nt {
            let k = *thins.add(if it & 1 == 1 { nt - 1 - q } else { q }) as usize;
            let m = *even.add(k);
            let round = four(top, k, 1) * 0.25;
            let w = if m > show0 { (m - show0) / (show1 - show0) } else { 0.0 };
            *top.add(k) = round + (*b.add(k) + m - round) * w * w * (3.0 - 2.0 * w);
        }
    }
    for j in 0..ny {
        for i in 0..nx {
            let k = j * nx + i;
            *out.add(2 * k + 1) = *wet.add(k);
            *out.add(2 * k) = if i > 0 && j > 0 && i < last && j < end { blur(top, k, 1) } else { *top.add(k) };
        }
    }
    for _ in 0..3 {
        for q in 0..nl {
            let k = *lows.add(q) as usize;
            *out.add(2 * k) = *out.add(2 * k) * 0.4 + four(out, k, 2) * 0.15;
        }
    }
    let (mut tx, mut ty, mut wide) = (0f64, 0f64, 0u32);
    for j in 1..end {
        let mut i = 1 + j % 3;
        while i < last {
            let k = j * nx + i;
            if *h.add(k) > low {
                tx += (*out.add(2 * k + 2) - *out.add(2 * k - 2)) as f64;
                ty += (*out.add(2 * (k + nx)) - *out.add(2 * (k - nx))) as f64;
                wide += 1;
            }
            i += 3;
        }
    }
    let span = 1.0 / (2.0 * d as f64 * if wide > 0 { wide as f64 } else { 1.0 });
    let m = if mass > 0.0 { mass } else { 1.0 };
    let say = at(11);
    let s = f32x4_extract_lane::<0>(f32x4_sqrt(f32x4_splat((speed / m) as f32)));
    *say = s; *say.add(1) = (mx / m) as f32; *say.add(2) = (my / m) as f32;
    *say.add(3) = (lap / dt as f64) as f32 * d * d;
    *say.add(4) = (tx * span) as f32; *say.add(5) = (ty * span) as f32;
    1
}
