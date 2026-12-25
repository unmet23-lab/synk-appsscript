#!/bin/sh
# 물셈.rs를 시안/lib/water.wasm으로 짓는다. 러스트는 공용 작업본의 .tmp에 받아 둔 것을 쓴다
T="C:/Users/q1212/Documents/SYNK-appsscript/.tmp/text-compare-rust-toolchain"
export RUSTUP_HOME="$T/rustup" CARGO_HOME="$T/cargo"
cd "$(dirname "$0")" && "$T/cargo/bin/rustc.exe" --edition 2021 --target wasm32-unknown-unknown --crate-type cdylib -C opt-level=3 -C lto=fat -C codegen-units=1 -C panic=abort -C strip=symbols -C target-feature=+simd128 -A static_mut_refs 물셈.rs -o ../../시안/lib/water.wasm && ls -l ../../시안/lib/water.wasm
