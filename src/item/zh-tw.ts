// This small mapping lives outside the remotely refreshed mod data.
// Source pages consulted 2026-12-21: POE2DB /{tw,us}/Sacral_Quiver and
// /{tw,us}/Pierce, plus /us/Quivers. Canonical IDs checked against RePoE 1.0.0.5.3.
import { classLabel } from "./french";
import type { ParsedItem } from "./parser";
import type { ModData } from "./possible-mods";

const quiver = {
  name: "Sacral Quiver",
  label: "聖禮箭袋",
  itemClass: "Quiver",
  classLabel: "箭袋",
  metadataId: "Metadata/Items/Quivers/FourQuiver3",
};
const skewering = {
  id: "ArrowPierceChance4",
  statId: "base_chance_to_pierce_%",
  name: "of Skewering",
  label: "串起之",
  tier: 2,
  type: "ChanceToPierce",
  level: 61,
  text: "+(21-23)% Surpassing chance to Pierce a target",
};

// Refuse to reinterpret the clipboard if a refresh removes or changes the verified definition.
export function verifiedZhTwSuffix(data: ModData) {
  const candidates = data.mods.filter((mod) =>
    mod.id === skewering.id ||
    (mod.kind === "suffix" && mod.domain === "item" && mod.name === skewering.name),
  );
  const def = candidates[0];
  return candidates.length === 1 && def.id === skewering.id && def.name === skewering.name &&
    def.kind === "suffix" && def.domain === "item" && def.type === skewering.type &&
    def.level === skewering.level && def.text === skewering.text ? def : undefined;
}

export function resolveZhTw(item: ParsedItem, data: ModData): ParsedItem {
  const base = data.bases[quiver.name];
  if (item.itemClass !== quiver.classLabel || base?.itemClass !== quiver.itemClass ||
      base.domain !== "item" || !base.tags.includes("quiver")) return item;

  const suffix = verifiedZhTwSuffix(data);
  const suffixes = item.mods.filter((mod) => mod.kind === "suffix");
  const mod = suffixes.length === 1 ? suffixes[0] : undefined;
  const verified = suffix && mod?.name === skewering.label && mod.tier === skewering.tier &&
    (item.itemLevel ?? 0) >= suffix.level && mod.lines.length === 1 &&
    /^有\+(?:21|22|23)\(21-23\)%滿溢機率穿透一個目標$/.test(mod.lines[0]);

  const exactBase = item.baseType === quiver.label;
  const magicBase = item.rarity === "Magic" &&
    item.baseType === `${quiver.label} ${skewering.label}`;
  if (!exactBase && !magicBase) return item;

  item.baseLabel = item.baseType;
  item.baseType = quiver.name;
  item.itemClass = classLabel(base.itemClass);
  if (verified) {
    mod.nameLabel = mod.name;
    mod.name = suffix.name;
    mod.canonicalId = suffix.id;
  }
  return item;
}
