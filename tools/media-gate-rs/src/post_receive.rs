//! Keep OpenCV's exact grayscale, crop, Farneback and Sobel operators. Mirror
//! NumPy's float32 roundings before promoting window ratios to Python f64.
use crate::common::py_round;
use serde_json::{json, Value};
use std::collections::VecDeque;
use std::io::{Read, Seek, Write};
type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

fn ghost(mut input: impl Read) -> Result<Value> {
    const W: usize = 320;
    const H: usize = 180;
    const N: usize = W * H;
    let mut spool = tempfile::tempfile()?;
    let mut frame = vec![0; N];
    let mut first = vec![0; N];
    let mut mean = vec![0f32; N];
    let mut n = 0;
    while input.read(&mut frame[..1])? != 0 {
        input.read_exact(&mut frame[1..])?;
        if n == 0 {
            first.copy_from_slice(&frame)
        }
        for (m, &v) in mean.iter_mut().zip(&frame) {
            *m += v as f32
        }
        spool.write_all(&frame)?;
        n += 1;
    }
    if n < 6 {
        return Ok(Value::Null);
    }
    for m in &mut mean {
        *m /= n as f32
    }
    // The centered products cannot be accumulated algebraically from raw
    // moments without changing the reference's intermediate rounding.
    spool.rewind()?;
    let mut xy = vec![0f32; N];
    let mut xx = vec![0f32; N];
    let mut tt = vec![];
    for k in 0..n {
        spool.read_exact(&mut frame)?;
        let t = k as f32 - (n - 1) as f32 * 0.5;
        tt.push(t * t);
        for i in 0..N {
            let x = frame[i] as f32 - mean[i];
            xy[i] += x * t;
            xx[i] += x * x;
        }
    }
    let tnorm = pairwise(&tt).sqrt();
    let selected: Vec<bool> = (0..N)
        .map(|i| {
            first[i] as i32 - frame[i] as i32 > 18 && xy[i] / (xx[i].sqrt() * tnorm + 1e-6) < -0.88
        })
        .collect();
    let mut count = 0;
    for (i, &yes) in selected.iter().enumerate() {
        if !yes {
            continue;
        }
        let mut neighbors = 0;
        for y in 0..5 {
            let offset = ((i / W + H + y - 2) % H) * W;
            for x in 0..5 {
                neighbors += selected[offset + (i % W + W + x - 2) % W] as u32
            }
        }
        if neighbors > 15 {
            count += 1
        }
    }
    Ok(json!(py_round(100. * count as f64 / N as f64, 2)))
}

// NumPy contiguous float32 sum (eight lanes, recursive 128-element blocks).
fn pairwise(p: &[f32]) -> f32 {
    if p.len() < 8 {
        return p.iter().sum();
    }
    if p.len() > 128 {
        let half = p.len() / 2 / 8 * 8;
        return pairwise(&p[..half]) + pairwise(&p[half..]);
    }
    let mut a: [f32; 8] = p[..8].try_into().unwrap();
    let (blocks, tail) = p[8..].as_chunks::<8>();
    for b in blocks {
        for i in 0..8 {
            a[i] += b[i]
        }
    }
    let sum = ((a[0] + a[1]) + (a[2] + a[3])) + ((a[4] + a[5]) + (a[6] + a[7]));
    tail.iter().fold(sum, |s, x| s + x)
}

fn masks(bytes: &[u8], h: usize, threshold: f64) -> (u16, u16) {
    let mut cells = Vec::new();
    let mut masks = [0u16; 2];
    for (index, (plane, mask)) in bytes.chunks_exact(h * 320 * 4).zip(&mut masks).enumerate() {
        for r in 0..4 {
            for (k, c) in [0, 1, 4, 5].into_iter().enumerate() {
                cells.clear();
                for y in r * h / 4..(r + 1) * h / 4 {
                    let row =
                        &plane[(y * 320 + c * 320 / 6) * 4..(y * 320 + (c + 1) * 320 / 6) * 4];
                    cells.extend(
                        row.as_chunks::<4>()
                            .0
                            .iter()
                            .copied()
                            .map(f32::from_le_bytes),
                    )
                }
                let sum = cells.chunks(8192).map(pairwise).sum::<f32>();
                let mean = (sum / cells.len() as f32) as f64;
                let yes = if index == 0 {
                    mean < threshold
                } else {
                    mean >= 4.
                };
                if yes {
                    *mask |= 1 << (r * 4 + k)
                }
            }
        }
    }
    (masks[0], masks[1])
}

fn perimeter(mut input: impl Read, args: &[String]) -> Result<Value> {
    if args.len() != 3 {
        return Err("perimeter <window> <motion> <still>".into());
    }
    let n: usize = args[0].parse()?;
    let motion: f64 = args[1].parse()?;
    let still: f64 = args[2].parse()?;
    if n == 0 {
        return Err("empty window".into());
    }
    let mut queue = VecDeque::new();
    let mut counts = [0usize; 16];
    let mut size = [0; 4];
    let mut buf = vec![];
    let mut windows = vec![];
    while input.read(&mut size[..1])? != 0 {
        input.read_exact(&mut size[1..])?;
        let h = u32::from_le_bytes(size) as usize;
        if !(8..=4096).contains(&h) {
            return Err("invalid crop height".into());
        }
        buf.resize(h * 320 * 8, 0);
        input.read_exact(&mut buf)?;
        let (stopped, texture) = masks(&buf, h, motion);
        for (i, c) in counts.iter_mut().enumerate() {
            *c += ((stopped >> i) & 1) as usize
        }
        queue.push_back((stopped, texture));
        if queue.len() == n {
            let (old, usable) = queue.pop_front().unwrap();
            let mut frozen = 0;
            let total = usable.count_ones();
            for (i, c) in counts.iter_mut().enumerate() {
                if usable & (1 << i) != 0 && (*c as f64 / n as f64) >= still {
                    frozen += 1
                }
                *c -= ((old >> i) & 1) as usize
            }
            windows.push((frozen, total))
        }
    }
    Ok(json!(windows))
}
pub fn run(args: &[String]) -> std::result::Result<i32, String> {
    let input = std::io::stdin().lock();
    let value = match args.first().map(String::as_str) {
        Some("ghost") => ghost(input),
        Some("perimeter") => perimeter(input, &args[1..]),
        _ => return Err("post-receive-check ghost | perimeter".into()),
    }
    .map_err(|e| e.to_string())?;
    println!("{}", json!({"engine":"rust","value":value}));
    Ok(0)
}
