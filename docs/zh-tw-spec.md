# LazyPoe2 繁體中文化｜ZH-01

Status: Source audit recorded. Runtime implementation blocked on source verification. See [ZH-01 來源稽核](zh-tw-source-audit.md).
Upstream base: 33445ef48063e2b831793470d0068c9de03eab15.  
Requirement authority: project owner; [Notion project](https://app.notion.com/p/43d2fd151fb781e68676d3ee4ff6db46).
Governance: PERSONAL; CORE@2.1; M10@1.1; M20@1.1; M40@1.3; M60@2.6; M70@1.1.

## Goal
Support the Taiwan Traditional Chinese game client AND app interface, without replacing canonical English keys, mod rules, weights, trade identifiers or existing languages. Game-specific terminology must be verified against POE2DB tw; ordinary interface prose may be translated into natural Taiwanese Traditional Chinese. Never invent game terms or use Simplified Chinese as a substitute.

## First completed slice: source audit
The accompanying [currency name reference](zh-tw-currency-reference.json) records 25 manually checked pairs of BaseType names and Metadata/Items/Currency identifiers on individual POE2DB pages. It is research/reference evidence, not a production dictionary, not a bulk scrape or a claim of license compatibility. No descriptions, prices, website HTML or wiki articles copied. Dates refer to observation, not the game's build version. Name/ID/source uniqueness checked. Orb of Chance is included as a name only; do not enable the unsupported simulation.

## Implementation task contract
Goal: a verified Traditional Chinese data/clipboard vertical slice before expanding UI.
Scope: reuse scripts/build-spanish-data.mjs, src/item/french.ts, src/item/parser.ts, src/mod-data.ts and the native header check in src-tauri/src/item_copy.rs. Extend existing locale architecture rather than fork crafting rules. Keep display and canonical identifiers separate. For each source record retain verified identifier, locale, provenance and version/date. Match by identity rather than page order or Chinese string alone; reject conflicting names/mappings and ambiguous stat templates. Unknown text must remain visibly unresolved, never silently mapped to another mod.
Non-goals: complete UI, OCR, Taiwan realm trade routing, release, upstream PR, game automation, login changes or new dependencies. No POESESSID or clipboard transmission to new services.
Required context: existing EN/FR/ES parser and tests, data refresh path, genuine Traditional Chinese clipboard samples; verify labels, modifiers, tiers, values, punctuation and line breaks from client rather than inferring from wiki.
Acceptance: verified localized base/affix examples normalize to equivalent canonical EN results; unknown and ambiguous examples fail closed; preserve existing EN/FR/ES regression tests and canonical data. Upstream refresh must not erase local translations. Run npm test, npm run build, and Windows cargo test/clippy for Rust changes, exact-head CI plus independent review. Document remaining uncertainties and real-client smoke evidence before claims of support.
Stop conditions: missing reliable samples or source IDs, unclear permission for bulk acquisition/redistribution, regression, credential/permission expansion or release risk. Do not bypass source access restrictions. POE2DB wiki license notice is CC BY-NC-SA 3.0 unless noted, while game content rights belong to GGG ([disclaimer](https://poe2db.tw/tw/General_disclaimer)). A wholesale POE2DB export is not authorized by this spec.

## Subsequent milestones (not yet ready)
1. Build source-verifiable mapping and clipboard/parser slice.
2. Complete zh-TW UI and display mappings, including currency, essence, omen and modifier text; test missing translations and visual wrapping.
3. Evaluate TW realm trade API and OCR separately using real evidence.
4. Prepare distinct fork application identity and settings, disable/replace upstream updater safely, verify updater/signing and data-update boundaries before packaging. Never install or publish the fork under upstream identity without this gate.

## Execution / verification
Docs-only bootstrap via ORCHESTRATOR_DIRECT. Runtime multi-file implementation needs CODING_AGENT with repo worktree and Windows verification. Main stays unchanged; no merge or release authorization. Current CI is .github/workflows/ci.yml; check action availability in the fork. GitHub Issues disabled at initial discovery: this contract and draft PR track bootstrap until project owner authorizes enabling issues or another bounded tracking path is agreed. No runtime test or build performed for docs-only slice.
