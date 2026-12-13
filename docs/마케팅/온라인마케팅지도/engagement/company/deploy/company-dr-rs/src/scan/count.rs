use super::{
    be16,
    values::{PAYLOAD, Values},
};
use memchr::{memchr2, memmem};
use serde::Serialize;
use std::io::{self, BufRead, Read, Seek, SeekFrom};

const BODY: &[u8] = br#""payload":""#;
const REPLY: &[u8] = br#""replyDraft":""#;

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Count {
    #[serde(skip)]
    group: u8,
    pub regions: u64,
    bytes: u64,
    nonzero_bytes: u64,
    pub marked_regions: u64,
    payload_live: u64,
    payload_short: u64,
    draft_live: u64,
    draft_short: u64,
    payload_residue: u64,
    draft_residue: u64,
    pub payload_regions: u64,
    pub draft_regions: u64,
}

fn varint(data: &[u8]) -> (u64, usize) {
    let mut value = 0;
    for (i, &b) in data[..8].iter().enumerate() {
        value = (value << 7) | (b & 127) as u64;
        if b < 128 {
            return (value, i + 1);
        }
    }
    ((value << 8) | data[8] as u64, 9)
}

// Bound a draft to the local part of its cell. In particular a four-byte
// overflow pointer is never part of a truncated JSON string.
fn local_limit(page: &[u8], number: u32, usable: usize, at: usize) -> usize {
    let h = if number == 1 { 100 } else { 0 };
    if usable == 0 || page.len() < 512 || page[h] != 13 {
        return page.len();
    }
    let cells = be16(page, h + 3).min((page.len() - h - 8) / 2);
    let most = (usable - 35) as u64;
    let least = ((usable - 12) * 32 / 255 - 23) as u64;
    for k in 0..cells {
        let p = be16(page, h + 8 + 2 * k);
        if p < 8 || p + 18 > page.len() || p > at {
            continue;
        }
        let (payload, n) = varint(&page[p..]);
        let start = p + n + varint(&page[p + n..]).1;
        let local = if payload <= most {
            payload
        } else {
            let spill = least + (payload - least) % (usable as u64 - 4);
            if spill <= most { spill } else { least }
        };
        let end = (start + local as usize).min(page.len());
        if (start..end).contains(&at) {
            return end;
        }
    }
    page.len()
}

fn string_end(data: &[u8]) -> Option<usize> {
    let mut i = 0;
    while i < data.len() {
        i += memchr2(b'\\', b'"', &data[i..])?;
        if data[i] == b'"' {
            return Some(i);
        }
        i += 2;
    }
    None
}

impl Count {
    pub fn new(group: u8) -> Self {
        Self {
            group: 4 + group * 2,
            ..Self::default()
        }
    }
    pub fn gap(&mut self, data: &[u8], values: &mut Values) -> io::Result<()> {
        self.add(data, 0, 0, values)
    }
    // Unknown WAL formats are one physical region in the original audit.
    // Keep lookahead for markers and local draft text across I/O boundaries.
    pub fn opaque(
        &mut self,
        mut input: impl BufRead + Seek,
        mut length: u64,
        values: &mut Values,
    ) -> io::Result<()> {
        let mut data = vec![0; super::CHUNK];
        let mut carry = 0;
        while length > 0 {
            let n = length.min(super::CHUNK as u64) as usize;
            input.read_exact(&mut data[carry..n])?;
            let starts = if n as u64 == length {
                n
            } else {
                n - 65537 - REPLY.len()
            };
            // An unframed draft may extend past even the lookahead. Find its
            // length, then hash it directly from the input without spooling.
            let base = self.bytes;
            let group = self.group + 1;
            self.part(&data[..n], starts, 0, 0, values, |at, values| {
                let resume = input.stream_position()?;
                let start = base + at as u64;
                input.seek(SeekFrom::Start(start))?;
                let mut escaped = false;
                let mut len = 0;
                for byte in input.by_ref().take(length - at as u64).bytes() {
                    let ch = byte?;
                    if !escaped && ch == b'"' {
                        break;
                    }
                    escaped = !escaped && ch == b'\\';
                    len += 1;
                }
                input.seek(SeekFrom::Start(start))?;
                let fresh = values.insert_stream(group, &mut input, len)?;
                input.seek(SeekFrom::Start(resume))?;
                Ok(fresh)
            })?;
            data.copy_within(starts..n, 0);
            carry = n - starts;
            length -= starts as u64;
        }
        self.regions = self.regions.min(1);
        self.marked_regions = self.marked_regions.min(1);
        self.payload_regions = self.payload_regions.min(1);
        self.draft_regions = self.draft_regions.min(1);
        Ok(())
    }

    pub fn add(
        &mut self,
        data: &[u8],
        number: u32,
        usable: usize,
        values: &mut Values,
    ) -> io::Result<()> {
        self.part(
            data,
            data.len(),
            number,
            usable,
            values,
            |_, _| unreachable!(),
        )
    }

    fn part(
        &mut self,
        data: &[u8],
        starts: usize,
        number: u32,
        usable: usize,
        values: &mut Values,
        mut long_draft: impl FnMut(usize, &mut Values) -> io::Result<bool>,
    ) -> io::Result<()> {
        self.regions += 1;
        self.bytes += starts as u64;
        let nonzero = starts - memchr::memchr_iter(0, &data[..starts]).count();
        self.nonzero_bytes += nonzero as u64;
        if nonzero == 0 {
            return Ok(());
        }
        let mut has_payload = false;
        let mut has_draft = false;
        let mut i = 0;
        while let Some(pos) = memmem::find(&data[i..], BODY) {
            i += pos;
            if i >= starts {
                break;
            }
            has_payload = true;
            let start = i + BODY.len();
            let prefix = &data[start..(start + 24).min(data.len())];
            if prefix.len() < 24
                || !prefix
                    .iter()
                    .all(|c| c.is_ascii_alphanumeric() || b"+/=".contains(c))
            {
                self.payload_short += 1;
            } else if values.lookup(PAYLOAD, prefix, false)? {
                self.payload_live += 1;
            } else if !values.lookup(self.group, prefix, true)? {
                self.payload_residue += 1;
            }
            i += 1;
        }
        i = 0;
        while let Some(pos) = memmem::find(&data[i..], REPLY) {
            i += pos;
            if i >= starts {
                break;
            }
            has_draft = true;
            let limit = local_limit(data, number, usable, i);
            let tail = &data[(i + REPLY.len()).min(limit)..limit];
            let end = string_end(tail);
            if end.is_none() && starts < data.len() && limit == data.len() {
                self.draft_residue += u64::from(long_draft(i + REPLY.len(), values)?);
                i += 1;
                continue;
            }
            let value = &tail[..end.unwrap_or(tail.len())];
            if end.is_none() && value.len() < 12 {
                self.draft_short += 1;
            } else if values.live_draft(value, end.is_some())? {
                self.draft_live += 1;
            } else if !value.is_empty() && !values.lookup(self.group + 1, value, true)? {
                self.draft_residue += 1;
            }
            i += 1;
        }
        self.payload_regions += has_payload as u64;
        self.draft_regions += has_draft as u64;
        self.marked_regions +=
            (has_payload || has_draft || memmem::find(data, b"websiteInquiries").is_some()) as u64;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn opaque_wal_crossing_chunks_is_one_region() {
        let n = super::super::CHUNK - 65537 - REPLY.len();
        let mut data = vec![0; n + 150000];
        data[n - 6..n - 6 + BODY.len()].copy_from_slice(BODY);
        data[n + 90000..n + 90000 + REPLY.len()].copy_from_slice(REPLY);
        let mut count = Count::new(0);
        count
            .opaque(
                io::Cursor::new(&data),
                data.len() as u64,
                &mut Values::new().unwrap(),
            )
            .unwrap();
        assert_eq!(
            (
                count.regions,
                count.marked_regions,
                count.payload_regions,
                count.draft_regions
            ),
            (1, 1, 1, 1)
        );
        assert_eq!(count.bytes, data.len() as u64);
        assert_eq!(count.nonzero_bytes, (BODY.len() + REPLY.len()) as u64);
    }

    #[test]
    fn closed_cut_escaped_and_distinct() {
        let mut values = Values::new().unwrap();
        values.load(&b"\x02\0\0\0\x0dABCDEFGHIJKLM\0"[..]).unwrap();
        let mut c = Count::new(0);
        for _ in 0..2 {
            c.gap(
                br#""replyDraft":"ABCDEFGHIJKL" "replyDraft":"ABCDEFGHIJKL"#,
                &mut values,
            )
            .unwrap();
        }
        assert_eq!((c.draft_live, c.draft_residue), (2, 1));
        assert_eq!(string_end(br#"a\"b""#), Some(4));
    }
}
