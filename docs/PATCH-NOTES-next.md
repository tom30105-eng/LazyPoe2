# Next version

- New (0.3.34): instil an amulet in Advanced Crafting. Search a passive skill by name or effect, or place three Liquid Emotions in order to see what they give; its emotions and total price are shown, and it is added to the simulated amulet, in the place of the one already there. The 960 recipes come from GGG's own passive tree data. What no official text states (replacing a passive, Corrupted amulets) is said so.
- New: Advanced Crafting. Every crafting method by family, with a search: whether it works on the item and why not, its possible results, the omens that change it and its price. When a method removes a modifier, click it on the item to mark it: the result takes its place, in a brighter blue with an "Added" tag. Chain steps on a simulated copy of the item (choose the result, undo, reset, total cost). Open it with the hammer on an item or in its price check, or with its own shortcut (Options → Shortcuts, not set by default). Nothing is crafted in the game; unknown results, chances and prices are said, never invented.
- New: Advanced Trading. Every filter of the official trade site in the overlay, by section, with a field to find a filter or a modifier; groups of modifiers (And, Not, If, Count, Weighted Sum), open prefixes and suffixes, item names, sort orders, up to 100 listings loaded 10 at a time, and the bulk exchange. It opens filled from the copied item or empty, lists the active filters, and searches only when you press Search; "Trade site" opens the same search in your browser. Open it from the price check, or with its own shortcut (Options → Shortcuts, not set by default). Live search and weighted sums need a login and run on the trade site.
- New: save your crafts and trades. In Advanced Crafting and Advanced Trading, Save keeps what is shown under a name: open it again later, rename it, replace it or delete it. A saved craft opens with its item, its steps and its undo, without copying the item, and its cost follows the current prices. A saved trade fills the form and searches nothing by itself. LazyPoe2 asks before anything unsaved is lost. They stay on your PC, and go with the settings when you export and import them.
- The icons of Mirrors and of Greater and Perfect Orbs show in the prices again.
- Options open again where they were left: same section, same scroll (the modifier list too), same filters in Item check and Map check. Kept on the PC, also after LazyPoe2 was restarted; not part of the settings file or its export.
- Item check: each modifier is its own block, its name first, then its marks, then the points of each tier on their own lines. Nothing runs into the next modifier any more, at any window width.
- Price check: the payment currency is a list always in sight above "Search prices", with "Hide currencies" next to it, instead of a folded line that was easy to miss.

# 0.3.28 fixes

- Named copied gems can use gem-aware trade queries. Runeshape Skill/Support rewards without variant-aware prices show an explicit unavailable quote, including gem-only lists, without using homonymous Rune prices. Thanks Niou7.
- Instant Buyout-only search results are classified from their search context rather than missing whisper messages. Thanks Far0n.
- Search-only listing currency filters support server currency selection and explicit local exclusions such as Chance, with excluded counts and bounded partial results. Thanks shoko131 and NigelvanDuijvendijk.

- Flux and Runeforging previews identify resistance-type branches, granted-skill level upgrades and verified non-Unique base recipes with material-count pricing. Bench unlocks and unresolved numerical equivalences are explicit.

- Specialised currency previews distinguish corrupted equipment versus gems, possible destruction, Mirror copy flags, delayed Siphoner completion and unknown enchantment/extraction state. Random weights and hidden outcomes are not invented.

- Preview gem support sockets, Prism quality and Vaal Infuser limits with explicit random-result uncertainty. Reject invalid empty-socket assumptions and prevent “All Equipment” from accepting unknown or non-equipment classes.

- Crafting: a utility preview for ordinary/refined catalysts, sockets, tablet corruption and target-specific augment effects. Socket/character assumptions are explicit and reset for each copied item. No game action is performed, and exact numerical/random results are not invented.

- Crafting: separate Alloy and Liquid Emotion previews, with guaranteed modifiers for the selected item class/jewel base, Ancient/Time-Lost separation and Crystallisation restrictions. Their per-material totals include selected applicable omens; a missing price is explicit.
- Quality: Whetstone, Scrap, Etcher and Bauble previews enforce target classes and the ordinary 20% ceiling. They do not invent a per-use increment or add affix rolls.

- Currency exchange: compare the unit cost of returned offers using exchange rates from the selected league before limiting the displayed list. Unknown rates follow known prices; ties have a deterministic order. Thanks to **thereallordgru** for reporting the incorrect order. This sorts returned offers, not the entire live exchange; conversion uses indicative poe.ninja rates.
- Crafting: show an explicit unavailable-total message when any selected component has no price, instead of silently hiding the total. Missing prices never count as zero.
- Crafting omens: omit discontinued choices from new crafts, retaining legacy definitions. GGG 0.3.0: Greater Annulment, Sinistral/Dextral Alchemy and Coronation; 0.4.0: Homogenising Coronation/Exaltation; 0.5.0: Corruption. Existing functional legacy items are not claimed deleted.

Sources: https://www.pathofexile.com/forum/view-thread/3826682 ; https://www.pathofexile.com/forum/view-thread/3883495 ; https://www.pathofexile.com/forum/view-thread/3932540 .

- Economy: retain complete same-league prices on partial refresh failure, clear quotes when changing leagues, and reject invalid/zero prices and conversion rates instead of showing misleading totals.

- Overlay lifecycle: dismiss current and pinned overlays when the game disappears, invalidate pending layout/tooltip/resize work after hiding, and reject stale capture restoration. Defensive correction for the reported display flashing sequence; the user confirmed a stable run of the reported scenario on their machine.

- Window behaviour: returning to the game closes Options through the same path as the close button, clearing its temporary navigation state without reopening an overlay. All LazyPoe2 windows stay out of the Windows taskbar; notification-area access remains available.

- Closing: clicking outside the main window uses the close-button path, while owned dialogs remain usable. OCR labels now dismiss after a sustained visual change in the manually read region or loss of game focus; stale sessions cannot reopen labels or the OCR panel. There is no automatic OCR recognition. Similar-looking pages may evade the visual threshold; tooltips can dismiss labels early.

- Thanks **mschoenbein** (Markus Schönbein) for the brightness-only label-dismissal idea in PR #7, selectively reimplemented here without automatic OCR.
