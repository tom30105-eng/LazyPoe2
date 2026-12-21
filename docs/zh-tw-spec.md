# LazyPoe2 繁體中文化｜ZH-01

Status: Source audit recorded; **READY for bounded parser development and synthetic-fixture verification**. Full client compatibility and bulk data acquisition remain gated. See [ZH-01 來源稽核](zh-tw-source-audit.md).
Upstream base: 33445ef48063e2b831793470d0068c9de03eab15.  
Requirement authority: project owner; [Notion project](https://app.notion.com/p/43d2fd151fb781e68676d3ee4ff6db46).
Governance: PERSONAL; CORE@2.1; M10@1.1; M20@1.1; M40@1.3; M60@2.6; M70@1.1.

## Goal
Support the Taiwan Traditional Chinese game client AND app interface, without replacing canonical English keys, mod rules, weights, trade identifiers or existing languages. Game-specific terminology must be verified against POE2DB tw; ordinary interface prose may be translated into natural Taiwanese Traditional Chinese. Never invent game terms or use Simplified Chinese as a substitute.

## First completed slice: source audit
The accompanying [currency name reference](zh-tw-currency-reference.json) records 25 candidate pairs of BaseType names and Metadata/Items/Currency identifiers on individual POE2DB pages. It is research/reference evidence, not a production dictionary, not a bulk scrape or a claim of license compatibility. No descriptions, prices, website HTML or wiki articles copied. Dates refer to observation, not the game's build version. Name/ID/source uniqueness checked; Codex independently verified 0/25 page contents because its proxy rejected CONNECT. Do not treat these entries as an approved runtime dictionary. The earlier blanket verification claim is withdrawn. The currency list is not a prerequisite for the first parser slice. Orb of Chance is included as a name only; do not enable the unsupported simulation.

## Implementation task contract
Goal: a verified Traditional Chinese data/clipboard vertical slice before expanding UI.
Scope: reuse scripts/build-spanish-data.mjs, src/item/french.ts, src/item/parser.ts, src/mod-data.ts and the native header check in src-tauri/src/item_copy.rs. Extend existing locale architecture rather than fork crafting rules. Keep display and canonical identifiers separate. For each source record retain verified identifier, locale, provenance and version/date. Match by identity rather than page order or Chinese string alone; reject conflicting names/mappings and ambiguous stat templates. Unknown text must remain visibly unresolved, never silently mapped to another mod.
Non-goals: complete UI, OCR, Taiwan realm trade routing, release, upstream PR, game automation, login changes or new dependencies. No POESESSID or clipboard transmission to new services.
Required context: existing EN/FR/ES parser and tests, data refresh path, genuine Traditional Chinese clipboard samples; verify labels, modifiers, tiers, values, punctuation and line breaks from client rather than inferring from wiki.
Acceptance: verified localized base/affix examples normalize to equivalent canonical EN results; unknown and ambiguous examples fail closed; preserve existing EN/FR/ES regression tests and canonical data. Upstream refresh must not erase local translations. Run npm test, npm run build, and Windows cargo test/clippy for Rust changes, exact-head CI plus independent review. Document remaining uncertainties and real-client smoke evidence before claims of support.
Stop conditions: missing reliable samples or source IDs, unclear permission for bulk acquisition/redistribution, regression, credential/permission expansion or release risk. Do not bypass source access restrictions. POE2DB wiki license notice is CC BY-NC-SA 3.0 unless noted, while game content rights belong to GGG ([disclaimer](https://poe2db.tw/tw/General_disclaimer)). A wholesale POE2DB export is not authorized by this spec.

## 2026-12-21｜Resumed task ZH-01A (supersedes stricter initial fixture gate for this slice only)
Codex's cloud HTTPS proxy rejects POE2DB. Do not retry that environment endlessly or bypass restrictions. The orchestrator has independently accessed the following public pages with the normal web reader, 2026-12-21:
- https://poe2db.tw/tw/Sacral_Quiver and https://poe2db.tw/us/Sacral_Quiver : 聖禮箭袋 / Sacral Quiver, Metadata/Items/Quivers/FourQuiver3, quiver; inherent life gain family LifeGainPerTarget.
- https://poe2db.tw/tw/Pierce and https://poe2db.tw/us/Pierce : 串起之 / of Skewering, suffix, required ilvl 61, range 21–23% surpassing chance to pierce a target. https://poe2db.tw/us/Quivers independently shows T2 and family ChanceToPierce. Verify exact mod/stat IDs against the existing canonical repository data; do not invent IDs or change the data or weights if absent or outdated.
- https://poe2db.tw/tw/Orb_of_Transmutation : 蛻變石 / Orb of Transmutation, Metadata/Items/Currency/CurrencyUpgradeToMagic; only this currency row independently verified in this follow-up. Other candidate rows need their own evidence.
- https://poe2db.tw/tw/General_disclaimer : wiki licensing and GGG rights remain separate; no bulk data copying or license claim.

Format evidence already collected by Codex: https://github.com/Hsiung-Shao/exile-appraiser/issues/131 (TW cmn-Hant magic quiver; advanced copy has 物品種類, 稀有度, 物品等級, 固定詞綴, 後綴, 階層 with full-width colon; observed T2 range 21–23), #172 and #177 in the audit. These are actual public reports, not our own test runs. Do not republish complete third-party clipboard reports.

**Implement now**: Use original, explicitly synthetic fixtures derived from observed field syntax (not copied full player reports). Verify native header recognition, zh-TW detection, rarity and item level, ordinary and advanced text, prefix/suffix/implicit header and tier extraction, raw numeric text preservation and unknown/ambiguous fail-closed behavior. A separately authored equivalent EN fixture may establish deterministic parser equivalence; it is not proof of live-game equivalence. First implement format-only parsing safely, then add one minimal source-verified base/suffix mapping only where bundled canonical identity can be confirmed and the data is permissible. For unknown or unavailable mapping, preserve original text and disable affected predictions; no fabricated English conversion. Do not block structural parser tests on absence of paired live clipboard, access to all 25 currencies, or unavailable bulk dataset. If bundled canonical data does not contain a verified suffix or the mapping is blocked, report only that portion as blocked and still finish the independent structural portion.

**Acceptance of this development slice**: synthetic positive and negative regression tests, existing EN/FR/ES unchanged, npm test/build, native checks where supported, exact HEAD evidence in PR. Ordinary clipboard with insufficient information must not be promoted to confident advanced affix identity. Full live-client verification, broader mappings, bulk data rights, Windows runtime, refresh preservation for actual bundled mappings, independent review and release gates remain required before claiming full support. Do not distribute new installer. No need to collect user samples until the actual live-client gate; if needed request one representative copy later, not a full data collection exercise.

## ZH-01A implementation scope

The synthetic fixtures are original and named `synthetic-*`. They verify the observed header syntax and numeric text in the Vue/TypeScript workflow. The Windows clipboard prefix recognizer has a regression assertion using the same advanced fixture.

The supported mapping is limited to 聖禮箭袋 and the T2 串起之 suffix. POE2DB source and clipboard report evidence are listed above. RePoE [version 1.0.0.5.3 at commit `6e752dd`](https://github.com/repoe-fork/poe2/tree/6e752dda80a771424015c815def302642758bf30/data) corroborates `Metadata/Items/Quivers/FourQuiver3`, `ArrowPierceChance4`, and `base_chance_to_pierce_%` (21–23%, required ilvl 61). The existing bundled base, mod ID, family and stat text are used directly. This mapping stays in source code, outside the remote mod-data payload. Missing, conflicting or changed bundled definitions prevent suffix resolution.

Unknown modifiers and ordinary copy text remain visible. An unresolved line blocks possible-mod predictions for that item. The verified synthetic suffix can drive canonical pool comparisons, while currency-specific simulations and trade search are disabled for this zh-TW slice. The quiver's inherent life-gain line remains unresolved. Complete Windows and live-game verification, data rights and review are still release gates.

## Subsequent milestones (not yet ready)
1. Build source-verifiable mapping and clipboard/parser slice.
2. Complete zh-TW UI and display mappings, including currency, essence, omen and modifier text; test missing translations and visual wrapping.
3. Evaluate TW realm trade API and OCR separately using real evidence.
4. Prepare distinct fork application identity and settings, disable/replace upstream updater safely, verify updater/signing and data-update boundaries before packaging. Never install or publish the fork under upstream identity without this gate.

## Execution / verification
Docs-only bootstrap via ORCHESTRATOR_DIRECT. Runtime multi-file implementation needs CODING_AGENT with repo worktree and Windows verification. Main stays unchanged; no merge or release authorization. Current CI is .github/workflows/ci.yml; check action availability in the fork. GitHub Issues disabled at initial discovery: this contract and draft PR track bootstrap until project owner authorizes enabling issues or another bounded tracking path is agreed. No runtime test or build performed for docs-only slice.
