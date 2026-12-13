//! Per-run keyed digests and encrypted draft tails. Neither the set nor the
//! draft index needs memory proportional to the number or size of live values.
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::fs::File;
use std::io::{self, BufReader, Read, Seek, SeekFrom, Write};

type Key = [u8; 32];
const MEMORY_KEYS: usize = 180_000;
const ANCHOR: usize = 12;
const BUFFER: usize = 4096;
pub const PAYLOAD: u8 = 1;
pub const DRAFT: u8 = 2;
const PREFIX: u8 = 3;

// 32-byte set entries, or 40-byte anchor entries with an 8-byte list head.
// Double hashing with an odd step visits every slot in a power-of-two table.
struct Table<const N: usize> {
    file: File,
    slots: u64,
    used: u64,
}

fn normalized(mut key: Key) -> Key {
    if key == [0; 32] {
        key[31] = 1;
    }
    key
}

impl<const N: usize> Table<N> {
    fn new(slots: u64) -> io::Result<Self> {
        debug_assert!(slots.is_power_of_two());
        let file = tempfile::tempfile()?;
        file.set_len(slots.checked_mul(N as u64).ok_or_else(super::invalid)?)?;
        Ok(Self {
            file,
            slots,
            used: 0,
        })
    }

    fn find(&mut self, key: &Key) -> io::Result<(u64, [u8; N])> {
        let mask = self.slots - 1;
        let mut slot = u64::from_le_bytes(key[..8].try_into().unwrap()) & mask;
        let step = u64::from_le_bytes(key[8..16].try_into().unwrap()) | 1;
        let mut row = [0; N];
        loop {
            let at = slot * N as u64;
            self.file.seek(SeekFrom::Start(at))?;
            self.file.read_exact(&mut row)?;
            if row[..32] == [0; 32] || row[..32] == *key {
                return Ok((at, row));
            }
            slot = slot.wrapping_add(step) & mask;
        }
    }

    fn put(&mut self, at: u64, row: &[u8; N], fresh: bool) -> io::Result<()> {
        self.file.seek(SeekFrom::Start(at))?;
        self.file.write_all(row)?;
        if fresh {
            self.used += 1;
            if self.used * 10 >= self.slots * 7 {
                let mut larger = Self::new(self.slots * 2)?;
                self.file.rewind()?;
                let mut input = BufReader::with_capacity(64 << 10, &self.file);
                let mut old = [0; N];
                for _ in 0..self.slots {
                    input.read_exact(&mut old)?;
                    if old[..32] != [0; 32] {
                        let (pos, _) = larger.find(old[..32].try_into().unwrap())?;
                        larger.put(pos, &old, true)?;
                    }
                }
                *self = larger;
            }
        }
        Ok(())
    }
}

struct Drafts {
    anchors: Table<40>,
    bodies: File,
}

impl Drafts {
    fn new() -> io::Result<Self> {
        Ok(Self {
            anchors: Table::new(1 << 16)?,
            bodies: tempfile::tempfile()?,
        })
    }

    // Each entry starts at a unique byte offset. Block numbers never restart
    // within an entry, even when the final comparison uses a partial buffer.
    fn crypt(seed: &Key, offset: u64, start: usize, bytes: &mut [u8]) {
        let base = Sha256::new()
            .chain_update(seed)
            .chain_update(offset.to_be_bytes());
        for (i, block) in bytes.chunks_mut(32).enumerate() {
            let index = (start / 32 + i) as u64;
            let pad = base.clone().chain_update(index.to_be_bytes()).finalize();
            for (byte, mask) in block.iter_mut().zip(pad) {
                *byte ^= mask;
            }
        }
    }

    fn add(&mut self, seed: &Key, key: Key, tail: &mut [u8]) -> io::Result<()> {
        let (pos, mut row) = self.anchors.find(&key)?;
        let fresh = row[..32] == [0; 32];
        row[..32].copy_from_slice(&key);
        if !tail.is_empty() {
            // Zero is the empty list. Store offset + 1, followed on disk by
            // the previous head, tail length and encrypted bytes only.
            let offset = self.bodies.seek(SeekFrom::End(0))?;
            let mut header = [0; 12];
            header[..8].copy_from_slice(&row[32..]);
            header[8..].copy_from_slice(&(tail.len() as u32).to_le_bytes());
            self.bodies.write_all(&header)?;
            Self::crypt(seed, offset, 0, tail);
            self.bodies.write_all(tail)?;
            row[32..].copy_from_slice(&(offset + 1).to_le_bytes());
        }
        self.anchors.put(pos, &row, fresh)
    }

    fn matches(&mut self, seed: &Key, key: Key, tail: &[u8]) -> io::Result<bool> {
        let (_, row) = self.anchors.find(&key)?;
        if tail.is_empty() {
            return Ok(row[..32] == key);
        }
        let mut head = u64::from_le_bytes(row[32..].try_into().unwrap());
        let mut buf = [0; BUFFER];
        'candidate: while head != 0 {
            let offset = head - 1;
            self.bodies.seek(SeekFrom::Start(offset))?;
            let mut header = [0; 12];
            self.bodies.read_exact(&mut header)?;
            head = u64::from_le_bytes(header[..8].try_into().unwrap());
            let len = u32::from_le_bytes(header[8..].try_into().unwrap()) as usize;
            if len < tail.len() {
                continue;
            }
            for (i, part) in tail.chunks(BUFFER).enumerate() {
                let bytes = &mut buf[..part.len()];
                self.bodies.read_exact(bytes)?;
                Self::crypt(seed, offset, i * BUFFER, bytes);
                if bytes != part {
                    continue 'candidate;
                }
            }
            return Ok(true);
        }
        Ok(false)
    }
}

pub struct Values {
    seed: Key,
    keys: HashSet<Key>,
    spill: Option<Table<32>>,
    drafts: Option<Drafts>,
}

fn keyed(seed: &Key, len: u64) -> Sha256 {
    Sha256::new()
        .chain_update(seed)
        .chain_update(len.to_be_bytes())
}

fn digest(seed: &Key, data: &[u8]) -> Key {
    keyed(seed, data.len() as u64)
        .chain_update(data)
        .finalize()
        .into()
}

impl Values {
    pub fn new() -> io::Result<Self> {
        let mut seed = [0; 32];
        getrandom::fill(&mut seed).map_err(|_| super::invalid())?;
        Ok(Self {
            seed,
            keys: HashSet::with_capacity(MEMORY_KEYS),
            spill: None,
            drafts: None,
        })
    }

    // Derive separate keys for live values, prefixes and each residue set.
    fn domain(&self, tag: u8) -> Key {
        digest(&self.seed, &[tag])
    }

    fn contains(&mut self, key: Key, insert: bool) -> io::Result<bool> {
        if self.keys.contains(&key) {
            return Ok(true);
        }
        if self.keys.len() < MEMORY_KEYS {
            if insert {
                self.keys.insert(key);
            }
            return Ok(false);
        }
        if self.spill.is_none() {
            if !insert {
                return Ok(false);
            }
            self.spill = Some(Table::new(1 << 20)?);
        }
        let table = self.spill.as_mut().unwrap();
        let key = normalized(key);
        let (at, row) = table.find(&key)?;
        if row == key {
            return Ok(true);
        }
        if insert {
            table.put(at, &key, true)?;
        }
        Ok(false)
    }

    // Binary stdin is private to the owner process. Each value is at most one
    // page plus a byte to distinguish a longer live draft from a closed value.
    pub fn load(&mut self, mut input: impl Read) -> io::Result<()> {
        let mut data = vec![0u8; 65537];
        loop {
            let mut tag = [0];
            input.read_exact(&mut tag)?;
            if tag[0] == 0 {
                return Ok(());
            }
            let mut size = [0; 4];
            input.read_exact(&mut size)?;
            let len = u32::from_be_bytes(size) as usize;
            if !matches!(tag[0], PAYLOAD | DRAFT) || len > data.len() {
                return Err(io::ErrorKind::InvalidData.into());
            }
            let value = &mut data[..len];
            input.read_exact(value)?;
            if !self.lookup(tag[0], value, true)? && tag[0] == DRAFT && len >= ANCHOR {
                let key = normalized(digest(&self.domain(PREFIX), &value[..ANCHOR]));
                if self.drafts.is_none() {
                    self.drafts = Some(Drafts::new()?);
                }
                self.drafts
                    .as_mut()
                    .unwrap()
                    .add(&self.seed, key, &mut value[ANCHOR..])?;
            }
        }
    }

    pub fn lookup(&mut self, tag: u8, data: &[u8], insert: bool) -> io::Result<bool> {
        self.contains(digest(&self.domain(tag), data), insert)
    }

    pub fn insert_stream(&mut self, tag: u8, input: impl Read, len: u64) -> io::Result<bool> {
        let mut hash = keyed(&self.domain(tag), len);
        if io::copy(&mut input.take(len), &mut hash)? != len {
            return Err(super::invalid());
        }
        Ok(!self.contains(hash.finalize().into(), true)?)
    }

    pub fn live_draft(&mut self, data: &[u8], closed: bool) -> io::Result<bool> {
        if closed {
            return self.lookup(DRAFT, data, false);
        }
        if data.len() < ANCHOR {
            return Ok(false);
        }
        let key = normalized(digest(&self.domain(PREFIX), &data[..ANCHOR]));
        match self.drafts.as_mut() {
            Some(drafts) => drafts.matches(&self.seed, key, &data[ANCHOR..]),
            None => Ok(false),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, Instant};

    fn frame(out: &mut Vec<u8>, data: &[u8]) {
        out.push(DRAFT);
        out.extend_from_slice(&(data.len() as u32).to_be_bytes());
        out.extend_from_slice(data);
    }

    #[test]
    fn colliding_slots_survive_wraparound_and_growth() -> io::Result<()> {
        let mut table = Table::<32>::new(4)?;
        let mut keys = vec![normalized([0; 32])];
        for i in 1..50 {
            let mut key = [0; 32];
            key[0] = 255;
            key[16] = i;
            keys.push(key);
        }
        for key in &keys {
            let (at, found) = table.find(key)?;
            assert_eq!(found, [0; 32]);
            table.put(at, key, true)?;
        }
        assert!(table.slots >= 128);
        for key in keys {
            assert_eq!(table.find(&key)?.1, key);
        }
        Ok(())
    }

    #[test]
    fn shared_anchor_and_encrypted_tails() -> io::Result<()> {
        let mut values = Values::new()?;
        let mut data = Vec::new();
        let anchor = b"same-anchor!";
        let mut first = anchor.to_vec();
        first.extend_from_slice(&[b'a'; 65525]);
        let mut other = first.clone();
        other[4111] = b'b';
        for draft in [&first[..], &other, &first, &other[..20], anchor, b"short"] {
            frame(&mut data, draft);
        }
        data.push(0);
        values.load(&data[..])?;
        let drafts = values.drafts.as_mut().unwrap();
        assert_eq!(drafts.anchors.used, 1);
        let mut raw = Vec::new();
        drafts.bodies.rewind()?;
        drafts.bodies.read_to_end(&mut raw)?;
        assert_eq!(raw.len(), 2 * first.len() + 20);
        assert!(!raw.windows(32).any(|w| w == [b'a'; 32]));
        assert_ne!(raw[12..44], raw[first.len() + 12..first.len() + 44]);
        for len in [12, 13, 31, 32, 33, 4107, 4108, 4109, 4112, 65536, 65537] {
            assert!(values.live_draft(&first[..len], false)?);
            assert!(values.live_draft(&other[..len], false)?);
        }
        assert!(values.live_draft(b"short", true)?);
        assert!(!values.live_draft(&first[..11], false)?);
        assert!(!values.live_draft(&first[..4112], true)?);
        first[4111] = b'c';
        assert!(!values.live_draft(&first[..4112], false)?);
        first.push(0);
        assert!(!values.live_draft(&first, false)?);
        Ok(())
    }

    #[test]
    fn thousands_of_large_drafts_with_spill() -> io::Result<()> {
        let mut values = Values::new()?;
        // Saturate the real memory tier before timing loading and querying.
        for i in 0..MEMORY_KEYS {
            let mut key = [0; 32];
            key[..8].copy_from_slice(&i.to_le_bytes());
            values.keys.insert(key);
        }
        let mut data = Vec::new();
        let mut ranges = Vec::new();
        for i in 0_u64..2304 {
            let kb = [1, 2, 4, 8, 16, 1, 1, 1, 1][i as usize % 9];
            let mut draft = vec![b'x'; kb * 1024];
            draft[..8].copy_from_slice(&i.to_be_bytes());
            let start = data.len() + 5;
            frame(&mut data, &draft);
            ranges.push(start..data.len());
        }
        assert!(data.len() - ranges.len() * 5 > 8 << 20);
        data.push(0);
        let start = Instant::now();
        values.load(&data[..])?;
        assert_eq!(values.spill.as_ref().unwrap().used, ranges.len() as u64);
        assert_eq!(
            values.drafts.as_ref().unwrap().anchors.used,
            ranges.len() as u64
        );
        for (i, range) in ranges.into_iter().enumerate() {
            let draft = &mut data[range];
            let cut = 13 + (i * 397) % (draft.len() - 13);
            assert!(values.live_draft(draft, true)?);
            assert!(values.live_draft(&draft[..cut], false)?);
            draft[cut - 1] ^= 1;
            assert!(!values.live_draft(&draft[..cut], false)?);
        }
        let elapsed = start.elapsed();
        eprintln!("2304 drafts, 8.75 MiB, forced spill: {elapsed:?}");
        assert!(elapsed < Duration::from_millis(800), "{elapsed:?}");
        Ok(())
    }
}
