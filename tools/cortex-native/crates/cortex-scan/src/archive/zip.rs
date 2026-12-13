use super::*;
use flate2::read::DeflateDecoder;

fn u16_at(buf: &[u8], at: usize) -> u16 {
    u16::from_le_bytes(buf[at..at + 2].try_into().unwrap())
}
fn triple(buf: &[u8], at: usize) -> [u32; 3] {
    [u32_at(buf, at), u32_at(buf, at + 4), u32_at(buf, at + 8)]
}
struct Record {
    offset: u64,
    name: String,
    raw_name: Vec<u8>,
    flags: u16,
    method: u16,
    fields: [u32; 3],
    link: bool,
}

fn check_extra(mut extra: &[u8], raw: &[u8]) -> Result<()> {
    let mut unicode = false;
    while !extra.is_empty() {
        if extra.len() < 4 {
            return Err(CORRUPT);
        }
        let tag = u16_at(extra, 0);
        let end = 4 + usize::from(u16_at(extra, 2));
        let data = extra.get(4..end).ok_or(CORRUPT)?;
        if tag == 0x7075 {
            if unicode
                || data.len() <= 5
                || data[0] != 1
                || u32_at(data, 1) != crc32fast::hash(raw)
                || std::str::from_utf8(&data[5..]).is_err()
                || data[5..] != *raw
            {
                return Err(CORRUPT);
            }
            unicode = true;
        }
        extra = &extra[end..];
    }
    Ok(())
}

pub(super) fn read(
    src: &mut dyn Input,
    budget: &mut Budget,
    deadline: Deadline,
) -> Result<Vec<Entry>> {
    let len = src.seek(SeekFrom::End(0))?;
    let tail = read_at(src, len.saturating_sub(65557), len.min(65557))?;
    let mut candidates = tail.windows(22).enumerate().rev().filter_map(|(pos, h)| {
        (h.starts_with(b"PK\x05\x06") && pos + 22 + usize::from(u16_at(h, 20)) == tail.len())
            .then_some(pos)
    });
    let pos = candidates.next().ok_or(CORRUPT)?;
    let end = len - tail.len() as u64 + pos as u64;
    let count = u16_at(&tail, pos + 10);
    let cd = u64::from(u32_at(&tail, pos + 16));
    let cd_end = cd + u64::from(u32_at(&tail, pos + 12));
    if candidates.next().is_some()
        || u16_at(&tail, pos + 4) != 0
        || u16_at(&tail, pos + 6) != 0
        || count == u16::MAX
        || u32_at(&tail, pos + 12) == u32::MAX
        || cd == u64::from(u32::MAX)
        || cd_end != end
        || u16_at(&tail, pos + 8) != count
    {
        return Err(CORRUPT);
    }
    budget.count(usize::from(count))?;
    let mut central = Vec::with_capacity(count as usize);
    let mut starts = vec![cd];
    let mut p = cd;
    for _ in 0..count {
        check(deadline)?;
        if p + 46 > end {
            return Err(CORRUPT);
        }
        let h = read_at(src, p, 46)?;
        if u32_at(&h, 0) != 0x02014b50 {
            return Err(CORRUPT);
        }
        let name_len = u64::from(u16_at(&h, 28));
        let extra_len = u64::from(u16_at(&h, 30));
        let at = p + 46;
        p = at + name_len + extra_len + u64::from(u16_at(&h, 32));
        if p > cd_end || name_len == 0 || u16_at(&h, 34) != 0 {
            return Err(CORRUPT);
        }
        let raw_name = read_at(src, at, name_len)?;
        if raw_name.contains(&0) {
            return Err(CORRUPT);
        }
        let name = String::from_utf8_lossy(&raw_name).into_owned();
        check_extra(&read_at(src, at + name_len, extra_len)?, &raw_name)?;
        let fields = triple(&h, 16);
        budget.reserve(u64::from(fields[2]))?;
        let offset = u64::from(u32_at(&h, 42));
        let method = u16_at(&h, 10);
        if !matches!(method, 0 | 8) || offset + 30 > cd || escapes(&name) {
            return Err(CORRUPT);
        }
        starts.push(offset);
        central.push(Record {
            offset,
            name,
            raw_name,
            method,
            fields,
            flags: u16_at(&h, 8),
            link: (u32_at(&h, 38) >> 16) & 0o170000 == 0o120000,
        });
    }
    if p != cd_end {
        return Err(CORRUPT);
    }
    starts.sort_unstable();
    if starts.windows(2).any(|w| w[0] == w[1]) {
        return Err(CORRUPT);
    }
    let mut entries = Vec::with_capacity(central.len());
    for rec in central {
        check(deadline)?;
        let h = read_at(src, rec.offset, 30)?;
        let flags = u16_at(&h, 6);
        let [crc, packed, size] = rec.fields;
        check_size(u64::from(u32_at(&h, 22)))?;
        if u32_at(&h, 0) != 0x04034b50
            || (rec.flags | flags) & 0x2041 != 0
            || u16_at(&h, 8) != rec.method
            || (rec.method == 0 && packed != size)
        {
            return Err(CORRUPT);
        }
        let start = rec.offset + 30 + u64::from(u16_at(&h, 26)) + u64::from(u16_at(&h, 28));
        let next = starts[starts.partition_point(|&o| o <= rec.offset)];
        let local_len = u64::from(u16_at(&h, 26));
        if start > next
            || local_len != rec.raw_name.len() as u64
            || read_at(src, rec.offset + 30, local_len)? != rec.raw_name
        {
            return Err(CORRUPT);
        }
        check_extra(
            &read_at(src, rec.offset + 30 + local_len, u64::from(u16_at(&h, 28)))?,
            &rec.raw_name,
        )?;
        let after = start + u64::from(packed);
        let dir = rec.name.ends_with('/') && !rec.link;
        let body = (|| -> Result<Vec<u8>> {
            if (flags ^ rec.flags) & 8 != 0 || after > next {
                return Err(CORRUPT);
            }
            if flags & 8 != 0 {
                let dd = read_at(src, after, (next - after).min(16))?;
                if dd.len() < 12
                    || (triple(&dd, 0) != rec.fields
                        && !(dd.len() >= 16
                            && u32_at(&dd, 0) == 0x08074b50
                            && triple(&dd, 4) == rec.fields))
                {
                    return Err(CORRUPT);
                }
            } else if triple(&h, 14) != rec.fields {
                return Err(CORRUPT);
            }
            src.seek(SeekFrom::Start(start))?;
            let data = src.take(u64::from(packed));
            let buf = if rec.method == 0 {
                bounded(data)?
            } else {
                let mut stream = BufReader::new(DeflateDecoder::new(data));
                // JS inflateRawSync reports an overrun of its output buffer as a corrupt stream.
                // Never request more bytes after hitting the sentinel.
                match bounded(&mut stream) {
                    Err(_) if !stream.buffer().is_empty() => return Err(CORRUPT),
                    result => result?,
                }
            };
            if buf.len() != size as usize || crc32fast::hash(&buf) != crc {
                return Err(CORRUPT);
            }
            Ok(buf)
        })();
        if dir && (size != 0 || body.is_err()) {
            return Err(CORRUPT);
        }
        let mut e = Entry::new(
            if dir {
                rec.name.trim_end_matches('/').into()
            } else {
                rec.name
            },
            dir,
        );
        e.link = rec.link;
        match body {
            Ok(data) => e.data = Some(data),
            Err(rule) => {
                e.error = Some(rule);
                entries.push(e);
                break;
            }
        }
        entries.push(e);
    }
    Ok(entries)
}
