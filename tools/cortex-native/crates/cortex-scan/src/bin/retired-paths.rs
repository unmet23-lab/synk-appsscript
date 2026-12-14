//! 정리한 경로의 리터럴 참조를 한 번에 찾는다. 경로로 파일을 열지 않고 전달받은 본문만 읽는다.
use cortex_scan::retired::Matcher;
use serde::Deserialize;
use std::io::{self, BufRead, Read};

#[derive(Deserialize)]
struct Batch {
    paths: Vec<String>,
    sizes: Vec<usize>,
}

fn scan(input: &mut impl BufRead) -> Result<Vec<(usize, usize)>, Box<dyn std::error::Error>> {
    let mut line = String::new();
    input.take(8 << 20).read_line(&mut line)?;
    let batch: Batch = serde_json::from_str(&line)?;
    if !line.ends_with('\n') || batch.paths.is_empty() || batch.paths.iter().any(String::is_empty) {
        return Err("invalid path batch".into());
    }
    let mut matcher = Matcher::new(&batch.paths)?;
    let mut buf = Vec::new();
    for (file, size) in batch.sizes.into_iter().enumerate() {
        if size > 64 << 20 {
            return Err("source too large".into());
        }
        buf.resize(size, 0);
        input.read_exact(&mut buf)?;
        matcher.add(file, &buf)?;
    }
    if !input.fill_buf()?.is_empty() {
        return Err("trailing bytes".into());
    }
    Ok(matcher.finish())
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let matches = scan(&mut io::stdin().lock())?;
    serde_json::to_writer(io::stdout().lock(), &matches)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checks_overlap_repeat_and_file_boundaries() {
        let data = "{\"paths\":[\"옛.md\",\"docs/옛.md\",\"ddo\"],\"sizes\":[11,11]}\ndocs/옛.mddocs/옛.md";
        assert_eq!(scan(&mut data.as_bytes()).unwrap(), [(0, 1), (1, 1)]);
    }

    #[test]
    fn rejects_path_fragments_and_counts_a_file_once() {
        let text = "tools/a.tsx desktop/tools/a.ts my-tools/a.ts tools/a.ts tools/a.ts.";
        let data = format!(
            "{{\"paths\":[\"tools/a.ts\",\"tools/a.js\"],\"sizes\":[{}]}}\n{text}",
            text.len()
        );
        assert_eq!(scan(&mut data.as_bytes()).unwrap(), [(0, 0)]);
    }

    #[test]
    fn rejects_truncated_and_surplus_records() {
        for bytes in ["", "xx"] {
            let data = format!("{{\"paths\":[\"x\"],\"sizes\":[1]}}\n{bytes}");
            assert!(scan(&mut data.as_bytes()).is_err());
        }
    }
}
