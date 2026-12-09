//! 개발용: `cargo run -p shield-mcp --example mcp_wrap -- --host H --server S [--state-dir D] -- cmd args…`
fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let get = |k: &str| a.iter().position(|x| x == k).and_then(|i| a.get(i + 1)).cloned();
    let sep = a.iter().position(|x| x == "--").map(|i| i + 1).unwrap_or(a.len());
    let code = shield_mcp::wrap_stdio(
        &get("--host").unwrap_or_default(),
        &get("--server").unwrap_or_default(),
        &a[sep..],
        get("--state-dir").map(std::path::PathBuf::from),
    );
    std::process::exit(code);
}
