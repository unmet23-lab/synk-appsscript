//! Binary batches from the local review tools. Pixel coordinates are doubled
//! only after connected components have been measured at half resolution.
use rayon::prelude::*;
use std::io::{self, Cursor, Read};

const W: usize = 540;
const H: usize = 960;
const N: usize = W * H;
const MAX_BYTES: usize = 384 << 20;

fn regions(data: &[u8], frames: usize, i: usize) -> Vec<[usize; 5]> {
    let j = if i == 0 { 1.min(frames - 1) } else { i - 1 };
    let frame = |stream: usize, index: usize| {
        let start = (stream * frames + index) * N;
        &data[start..start + N]
    };
    let a = frame(0, i);
    let c = frame(0, j);
    let mut mask = vec![1u8; N];
    for k in 1..data.len() / (frames * N) {
        let b = frame(k, i);
        let d = frame(k, j);
        for p in 0..N {
            mask[p] &= ((a[p].abs_diff(c[p]) <= 16)
                & (a[p].abs_diff(b[p]) > 48)
                & (b[p].abs_diff(d[p]) <= 16)) as u8;
        }
    }
    if !mask.contains(&1) {
        return vec![];
    }
    // Dilate in two separable passes. Each shift reads the original pass,
    // never the partially expanded result. Horizontal shifts stay inside rows.
    let mut h = mask.clone();
    for (dst, src) in h
        .as_chunks_mut::<W>()
        .0
        .iter_mut()
        .zip(mask.as_chunks::<W>().0)
    {
        for shift in 1..=3 {
            for x in 0..W - shift {
                dst[x] |= src[x + shift];
                dst[x + shift] |= src[x];
            }
        }
    }
    let mut v = h.clone();
    for shift in [W, 2 * W, 3 * W] {
        for p in 0..N - shift {
            v[p] |= h[p + shift];
            v[p + shift] |= h[p];
        }
    }
    let mut out = vec![];
    let mut stack = vec![];
    for start in 0..N {
        if v[start] == 0 {
            continue;
        }
        v[start] = 0;
        stack.push(start);
        let (mut x0, mut y0, mut x1, mut y1, mut px) = (W, H, 0, 0, 0);
        while let Some(p) = stack.pop() {
            let (x, y) = (p % W, p / W);
            x0 = x0.min(x);
            y0 = y0.min(y);
            x1 = x1.max(x);
            y1 = y1.max(y);
            px += mask[p] as usize;
            let mut add = |q: usize| {
                if v[q] != 0 {
                    stack.push(q);
                    v[q] = 0;
                }
            };
            if x > 0 {
                add(p - 1)
            }
            if x + 1 < W {
                add(p + 1)
            }
            if y > 0 {
                add(p - W)
            }
            if y + 1 < H {
                add(p + W)
            }
        }
        if px >= 60 && x1 - x0 >= 5 && y1 - y0 >= 5 {
            out.push([2 * x0, 2 * y0, 2 * (x1 + 1), 2 * (y1 + 1), px]);
        }
    }
    out
}

fn join_png(data: &[u8], sizes: &[usize]) -> Result<(), String> {
    let mut pixels = Vec::new();
    let mut width = 0;
    let mut height = 0u32;
    let mut color = png::ColorType::Rgb;
    let mut offset = 0;
    for &size in sizes {
        let mut decoder = png::Decoder::new(Cursor::new(&data[offset..offset + size]));
        offset += size;
        decoder.set_limits(png::Limits { bytes: MAX_BYTES });
        let mut reader = decoder.read_info().map_err(|e| e.to_string())?;
        let info = reader.info();
        if info.interlaced
            || info.bit_depth != png::BitDepth::Eight
            || !matches!(info.color_type, png::ColorType::Rgb | png::ColorType::Rgba)
            || info.animation_control.is_some()
            || (width != 0 && (info.width != width || info.color_type != color))
        {
            return Err("unsupported PNG format".into());
        }
        width = info.width;
        color = info.color_type;
        height = height.checked_add(info.height).ok_or("height overflow")?;
        let start = pixels.len();
        let len = reader
            .output_buffer_size()
            .filter(|&n| n <= MAX_BYTES - start)
            .ok_or("pixel limit")?;
        pixels.resize(start + len, 0);
        let frame = reader
            .next_frame(&mut pixels[start..])
            .map_err(|e| e.to_string())?;
        if frame.buffer_size() != len {
            return Err("short PNG".into());
        }
        reader.finish().map_err(|e| e.to_string())?;
    }
    let mut enc = png::Encoder::new(io::BufWriter::new(io::stdout().lock()), width, height);
    enc.set_color(color);
    enc.set_compression(png::Compression::Fast);
    let mut writer = enc.write_header().map_err(|e| e.to_string())?;
    writer
        .write_image_data(&pixels)
        .map_err(|e| e.to_string())?;
    writer.finish().map_err(|e| e.to_string())
}

pub fn run(command: &str, args: &[String]) -> Result<i32, String> {
    let sizes = args
        .iter()
        .map(|x| x.parse::<usize>())
        .collect::<Result<Vec<_>, _>>()
        .map_err(|_| "bad size")?;
    if !(2..=64).contains(&sizes.len()) || sizes.iter().any(|&n| n == 0 || n > MAX_BYTES) {
        return Err("bad batch".into());
    }
    let total = sizes
        .iter()
        .try_fold(0usize, |a, b| a.checked_add(*b))
        .filter(|&n| n <= MAX_BYTES)
        .ok_or("batch limit")?;
    let mut data = vec![0; total];
    let mut stdin = io::stdin().lock();
    stdin.read_exact(&mut data).map_err(|e| e.to_string())?;
    if stdin.read(&mut [0]).map_err(|e| e.to_string())? != 0 {
        return Err("trailing data".into());
    }
    if command == "join-png" {
        join_png(&data, &sizes)?;
    } else {
        if sizes[0] % N != 0 || sizes.iter().any(|&s| s != sizes[0]) {
            return Err("bad frames".into());
        }
        let frames = sizes[0] / N;
        let threads = std::thread::available_parallelism()
            .map_or(1, usize::from)
            .min(4)
            .min(frames);
        let pool = rayon::ThreadPoolBuilder::new()
            .num_threads(threads)
            .build()
            .map_err(|e| e.to_string())?;
        let boxes: Vec<_> = pool.install(|| {
            (0..frames)
                .into_par_iter()
                .map(|i| regions(&data, frames, i))
                .collect()
        });
        println!("{}", serde_json::json!({"engine":"rust","boxes":boxes}));
    }
    Ok(0)
}
