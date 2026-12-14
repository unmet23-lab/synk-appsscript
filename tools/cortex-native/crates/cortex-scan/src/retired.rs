use aho_corasick::AhoCorasick;
use cortex_core::Deadline;
use serde_json::{json, Value};

fn within(byte: &u8) -> bool {
    byte.is_ascii_alphanumeric() || b"-./_".contains(byte)
}

pub struct Matcher {
    matcher: AhoCorasick,
    last_file: Vec<Option<usize>>,
    matches: Vec<(usize, usize)>,
}

impl Matcher {
    pub fn new<S: AsRef<str>>(paths: &[S]) -> Result<Self, String> {
        if paths.is_empty() || paths.iter().any(|s| s.as_ref().is_empty()) {
            return Err("invalid path batch".into());
        }
        let matcher =
            AhoCorasick::new(paths.iter().map(|s| s.as_ref())).map_err(|e| e.to_string())?;
        Ok(Self {
            matcher,
            last_file: vec![None; paths.len()],
            matches: Vec::new(),
        })
    }

    pub fn add(&mut self, file: usize, buf: &[u8]) -> Result<(), String> {
        if buf.len() > 64 << 20 {
            return Err("source too large".into());
        }
        for m in self.matcher.find_overlapping_iter(buf) {
            let left = m.start() > 0 && within(&buf[m.start() - 1]);
            let right = buf.get(m.end()).is_some_and(within)
                && !(buf[m.end()] == b'.' && !buf.get(m.end() + 1).is_some_and(within));
            if left || right {
                continue;
            }
            let id = m.pattern().as_usize();
            if self.last_file[id] != Some(file) {
                self.matches.push((file, id));
                self.last_file[id] = Some(file);
            }
        }

        Ok(())
    }

    pub fn finish(mut self) -> Vec<(usize, usize)> {
        self.matches.sort_unstable();
        self.matches
    }
}

pub(super) fn execute(payload: &Value, deadline: Deadline) -> Result<Value, String> {
    let paths = payload["paths"]
        .as_array()
        .ok_or("missing paths")?
        .iter()
        .map(|p| p.as_str().ok_or("invalid path"))
        .collect::<Result<Vec<_>, _>>()?;
    let mut matcher = Matcher::new(&paths)?;
    for (i, text) in payload["texts"]
        .as_array()
        .ok_or("missing texts")?
        .iter()
        .enumerate()
    {
        deadline.check()?;
        matcher.add(i, text.as_str().ok_or("invalid text")?.as_bytes())?;
    }
    Ok(json!({"hits":matcher.finish()}))
}

#[test]
fn same_boundaries_and_order_for_json() {
    let d = Deadline::new(std::time::Instant::now(), 5000);
    let input = json!({"paths":["a.ts","docs/옛.md"],"texts":["docs/옛.md a.ts. a.ts","b/a.ts a.tsx","a.ts"]});
    assert_eq!(
        execute(&input, d).unwrap()["hits"],
        json!([[0, 0], [0, 1], [2, 0]])
    );
    assert!(execute(&json!({"paths":[""],"texts":[]}), d).is_err());
}
