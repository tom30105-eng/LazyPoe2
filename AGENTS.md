# Agent entry point (Traditional Chinese fork)

Read [docs/zh-tw-spec.md](docs/zh-tw-spec.md) before working on localization. Follow the scope/stop conditions and current task contract. The upstream code is the baseline; use the existing EN/FR/ES locale implementation rather than rewrite game rules. Preserve canonical identifiers, original languages, licenses, privacy boundaries and existing user data. Never guess a game term or silently resolve ambiguous mappings. The reference-only JSON is not approved as an app data export.

Verification: `npm ci`, `npm test`, `npm run build`; for native changes run `cargo test --manifest-path src-tauri/Cargo.toml --locked` and `cargo clippy --manifest-path src-tauri/Cargo.toml --locked --all-targets` on Windows. Record exact HEAD, checks and remaining uncertainty. Do not merge or release without appropriate review and release gate. No changes to upstream repository.
