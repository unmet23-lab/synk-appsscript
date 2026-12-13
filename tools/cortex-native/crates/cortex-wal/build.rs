// Keep standalone CLI recovery under exactly the same protected paths as JS.
// Only the declarative RegExp literals and path list are embedded, never JS code.
use std::{env, fs, path::PathBuf};
fn main() {
    let path = "../../../worker-loop/sanctuary.cjs";
    println!("cargo:rerun-if-changed={path}");
    let source = fs::read_to_string(path).unwrap();
    let section = |name: &str| {
        source
            .split_once(&format!("const {name} = Object.freeze(["))
            .unwrap()
            .1
            .split_once("]);")
            .unwrap()
            .0
    };
    let patterns: Vec<_> = section("SANCTUARY_PATTERNS")
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with("//"))
        .map(|line| {
            let body = line
                .split_once("식: /")
                .expect("expected sanctuary regex")
                .1;
            let (pattern, flags) = body.rsplit_once('/').unwrap();
            assert!(
                matches!(flags, "i }," | "iu },"),
                "unsupported JS regex flags"
            );
            pattern.replace(r"\/", "/")
        })
        .collect();
    let exemplars: Vec<_> = section("SANCTUARY_EXEMPLARS")
        .split('\'')
        .skip(1)
        .step_by(2)
        .collect();
    assert!(!patterns.is_empty() && !exemplars.is_empty());
    let output = PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("sanctuary.rs");
    fs::write(
        output,
        format!("const RULES: &[&str] = &{patterns:?};\nconst PATHS: &[&str] = &{exemplars:?};"),
    )
    .unwrap();
}
