/**
 * CompendiumLoader — static class.
 * Call CMancerLoader.getRaces() etc. directly (no instance needed).
 * Searches world packs first (Plutonium imports), then system, then module packs.
 */
class CMancerLoader {

  // Known source abbreviation → human name
  static SOURCE_NAMES = {
    PHB:  "Player's Handbook (2014)",  XPHB: "Player's Handbook (2024)",
    DMG:  "Dungeon Master's Guide (2014)", XDMG: "Dungeon Master's Guide (2024)",
    MM:   "Monster Manual (2014)",     XMM:  "Monster Manual (2025)",
    XGE:  "Xanathar's Guide to Everything",
    TCE:  "Tasha's Cauldron of Everything",
    MTF:  "Mordenkainen's Tome of Foes",
    MPMM: "Mordenkainen Presents: Monsters of the Multiverse",
    VGM:  "Volo's Guide to Monsters",
    SCAG: "Sword Coast Adventurer's Guide",
    GGR:  "Guildmasters' Guide to Ravnica",
    AI:   "Acquisitions Incorporated",
    EGW:  "Explorer's Guide to Wildemount",
    MOT:  "Mythic Odysseys of Theros",
    FTD:  "Fizban's Treasury of Dragons",
    SCC:  "Strixhaven: A Curriculum of Chaos",
    AAG:  "Astral Adventurer's Guide",
    BMT:  "The Book of Many Things",
  };

  // 2024-edition source abbreviations (for future Plutonium data that has book fields)
  static SOURCES_2024 = new Set(["XPHB", "XDMG", "XMM"]);

  /** Display form of a source abbreviation: 2024 books drop 5etools' leading X for a
   *  "24" prefix ("XPHB" → "24PHB") — user preference 2026-07-01. Stored keys
   *  (flags, GM settings, filters) keep the raw abbreviation; this is display-only. */
  static displayAbbr(abbr) {
    const a = String(abbr ?? "").toUpperCase().trim();
    return (CMancerLoader.SOURCES_2024.has(a) && a.startsWith("X")) ? "24" + a.slice(1) : a;
  }

  // Short display labels for known dnd5e system pack IDs
  static PACK_LABELS = {
    "dnd5e.races":        "Races",
    "dnd5e.origins24":    "Origins 24",
    "dnd5e.classes":      "Classes",
    "dnd5e.classes24":    "Classes 24",
    "dnd5e.subclasses":   "Subclasses",
    "dnd5e.backgrounds":  "Backgrounds",
    "dnd5e.spells":       "Spells",
    "dnd5e.spells24":     "Spells 24",
    "dnd5e.feats24":      "Feats 24",
    "dnd5e.items":        "Items",
    "dnd5e.equipment24":  "Equipment 24",
    "dnd5e.tradegoods":   "Trade Goods",
  };

  static _is2024Pack(packId) { return /24/.test(packId ?? ""); }

  // Item types for each content category (handle dnd5e 4.x+ "species" rename)
  static TYPE_MAP = {
    race:       ["race", "species"],
    class:      ["class"],
    subclass:   ["subclass"],
    background: ["background"],
    feat:       ["feat"],
    spell:      ["spell"],
    equipment:  ["weapon", "equipment", "consumable", "tool", "loot", "container"],
  };

  // ── Pack helpers ─────────────────────────────────────────────────────────

  // The companion content module whose packs the wizard also reads (friends
  // without their own Plutonium imports install this instead).
  static CONTENT_MODULE = "core-content-chrono-claude";

  static _sortedPacks() {
    // World packs (this world's own Plutonium imports) always win. Packs from the
    // Core Content module are added only when no world pack shares their NAME, so
    // a world with its own imports never sees duplicates while a fresh world gets
    // the full library from the module. The dnd5e system's bundled SRD packs and
    // other modules' packs stay excluded.
    const all = [...game.packs.values()].filter(p => p.metadata.type === "Item");
    const world = all.filter(p => p.metadata.packageType === "world");
    const worldNames = new Set(world.map(p => p.metadata.name));
    const content = all.filter(p =>
      p.metadata.packageType === "module" &&
      (p.metadata.packageName ?? p.metadata.id.split(".")[0]) === CMancerLoader.CONTENT_MODULE &&
      !worldNames.has(p.metadata.name));
    return [...world, ...content].sort((a, b) => a.metadata.label.localeCompare(b.metadata.label));
  }

  // GM-disabled packs (world setting "disabledPacks", edited in Configure Sources —
  // moved there from the wizard start step's per-player chips 2026-07-04).
  static _disabledPackSet() {
    try {
      const raw = game.settings.get("character-mancer", "disabledPacks") ?? "";
      return new Set(raw.split(",").map(s => s.trim()).filter(Boolean));
    } catch(e) { return new Set(); }
  }

  // Packs the content loaders actually read: _sortedPacks minus GM-disabled ones.
  // scanSources deliberately keeps the FULL list so the settings dialog can still
  // show (and re-enable) disabled packs.
  static _contentPacks() {
    const disabled = CMancerLoader._disabledPackSet();
    if (!disabled.size) return CMancerLoader._sortedPacks();
    return CMancerLoader._sortedPacks().filter(p => !disabled.has(p.metadata.id));
  }

  // Fetch and cache one raw item type.
  // IMPORTANT: no name-dedupe here. Deduping at load time kept only the FIRST pack's
  // copy of each shared name (packs sort 2014-first), which silently erased every
  // 2024 copy of Dragonborn/Human/etc -- so a 2024-only source filter (player chips
  // OR the GM year lock) matched nothing at all (confirmed live 2026-07-01).
  // Callers dedupe AFTER source filtering (CharacterMancerApp._dedupeByName).
  static async _loadByType(type) {
    if (CMancerLoader._cache[type]) return CMancerLoader._cache[type];
    const results = [];
    for (const pack of CMancerLoader._contentPacks()) {
      try {
        const index = await pack.getIndex({ fields: ["name", "type", "img", "system.source", "system.level", "system.requirements", "flags.plutonium.source", "flags.character-mancer"] });
        for (const entry of index) {
          if (entry.type !== type) continue;
          results.push({ ...entry, packId: pack.metadata.id, packLabel: pack.metadata.label });
        }
      } catch(e) {}
    }
    // Stable sort: same-named entries keep pack order (2014 pack first)
    results.sort((a, b) => a.name.localeCompare(b.name));
    CMancerLoader._cache[type] = results;
    return results;
  }

  static async _loadDoc(packId, id) {
    const pack = game.packs.get(packId);
    if (!pack) return null;
    return pack.getDocument(id);
  }

  // ── Source filter (applied by the wizard, not cached) ────────────────────

  // Extract source key from an entry.
  // flags.plutonium.source holds the CLEAN 5etools abbreviation (PHB, XPHB, TCE,
  // MPMM…); system.source.book is dnd5e's migrated DISPLAY string ("PHB'14",
  // "PHB 2024") — confirmed live 2026-07-01. Prefer the clean abbr (this is also
  // what the GM allowed-sources setting stores), fall back to book, then packId.
  static _srcOf(entry) {
    const flagSrc = entry.flags?.plutonium?.source;
    if (flagSrc) return String(flagSrc).toUpperCase().trim();
    const book = entry.system?.source?.book
              ?? (typeof entry.system?.source === "string" ? entry.system.source : null);
    if (book) return book.toUpperCase().trim();
    return entry.packId ?? "";
  }

  // Apply GM ruleset-year / allowed-sources setting filter
  static _applySettingsFilter(results) {
    if (!game?.settings) return results;
    let year = "any", allowedRaw = "";
    try {
      year       = game.settings.get("character-mancer", "rulesetYear")   ?? "any";
      allowedRaw = game.settings.get("character-mancer", "allowedSources") ?? "";
    } catch(e) { return results; }

    const allowed = allowedRaw.split(",").map(s => s.trim()).filter(Boolean);
    if (year === "any" && allowed.length === 0) return results;

    return results.filter(r => {
      const src   = CMancerLoader._srcOf(r);
      const is2024 = CMancerLoader.SOURCES_2024.has(src) || CMancerLoader._is2024Pack(r.packId ?? "");

      if (allowed.length > 0) {
        // Direct match: Plutonium data stores book abbr (e.g. "XPHB") as the source
        if (allowed.includes(src)) return true;
        // Pack-based data: src is a pack ID — infer from whether allowed list has
        // any 2024/2014 books and match by year
        const any2024 = allowed.some(a => CMancerLoader.SOURCES_2024.has(a));
        const any2014 = allowed.some(a => !CMancerLoader.SOURCES_2024.has(a));
        if (is2024 && any2024) return true;
        if (!is2024 && any2014) return true;
        return false;
      }

      if (year === "2024") return is2024;
      if (year === "2014") return !is2024;
      return true;
    });
  }

  // ── Source scanner (for the Configure Sources pack toggles) ──────────────
  // Walks the FULL pack list (including GM-disabled packs) so the settings
  // dialog can list everything; content loaders use _contentPacks() instead.

  static async scanSources() {
    if (CMancerLoader._sourcesCache) return CMancerLoader._sourcesCache;

    // Types that represent selectable content (skip monster/class features)
    const CORE_TYPES = new Set(["race","species","class","background","feat","spell"]);
    const SKIP_PACKS = ["monsterfeatures","classfeatures","tradegoods","subclasses"];

    const map = new Map();
    for (const pack of CMancerLoader._sortedPacks()) {
      const packId = pack.metadata.id;
      const label  = pack.metadata.label;
      if (SKIP_PACKS.some(p => packId.includes(p))) continue;

      try {
        const index = await pack.getIndex({ fields: ["type", "flags.plutonium.source"] });
        let count = 0;
        const books = new Set();
        for (const entry of index) {
          if (!CORE_TYPES.has(entry.type)) continue;
          count++;
          const b = entry.flags?.plutonium?.source;
          if (b) books.add(String(b).toUpperCase().trim());
        }
        if (count === 0) continue;

        map.set(packId, {
          abbr:  packId,   // used as the disabledPacks filter key
          label: CMancerLoader.PACK_LABELS[packId] ?? label,  // shown on chip
          name:  label,    // shown in tooltip
          year:  CMancerLoader._is2024Pack(packId) ? "2024" : "2014",
          count,
          books: [...books], // book abbrs in this pack (GM allowlist chip locking)
        });
      } catch(e) {}
    }

    const result = [...map.values()].sort((a, b) =>
      a.year !== b.year ? a.year.localeCompare(b.year) : a.name.localeCompare(b.name)
    );
    CMancerLoader._sourcesCache = result;
    return result;
  }

  // ── Public API ────────────────────────────────────────────────────────────

  /** Races (type "race") + dnd5e 5.x Species (type "species"), merged.
   *  Species entries only add names races don't already have IN THE SAME PACK --
   *  cross-pack duplicates are intentional (see _loadByType). */
  static async getRaces() {
    const [races, species] = await Promise.all([
      CMancerLoader._loadByType("race"),
      CMancerLoader._loadByType("species"),
    ]);
    const seen  = new Set(races.map(r => `${r.packId}::${r.name.toLowerCase()}`));
    const extra = species.filter(s => !seen.has(`${s.packId}::${s.name.toLowerCase()}`));
    return CMancerLoader._applySettingsFilter(
      [...races, ...extra].sort((a, b) => a.name.localeCompare(b.name))
    );
  }

  static async getClasses()     { return CMancerLoader._applySettingsFilter(await CMancerLoader._loadByType("class")); }
  static async getSubclasses()  { return CMancerLoader._applySettingsFilter(await CMancerLoader._loadByType("subclass")); }
  static async getBackgrounds() { return CMancerLoader._applySettingsFilter(await CMancerLoader._loadByType("background")); }
  static async getFeats()       { return CMancerLoader._applySettingsFilter(await CMancerLoader._loadByType("feat")); }

  static async getSpells(classFilter = null) {
    if (!classFilter) {
      return CMancerLoader._applySettingsFilter(await CMancerLoader._loadByType("spell"));
    }
    // Class filtering CANNOT use system.sourceClass(es) -- Plutonium's spell converter
    // never populates either field (confirmed live 2026-07-01 against world.spells-2014
    // "Fireball": both undefined). The only real "which class can cast this" signal is
    // the spell packs' own folder hierarchy, built at import time by router-v3-plus:
    // top-level folder = class name, subfolder = "Cantrips" / "Level N". Walk each
    // entry's folder chain and keep the ones whose class folder matches. The level is
    // likewise derived from the subfolder name (system.level is also unreliable) and
    // exposed as cmLevel on each returned entry.
    const cls     = classFilter.toLowerCase();
    const results = [];
    for (const pack of CMancerLoader._contentPacks()) {
      let index;
      try {
        index = await pack.getIndex({ fields: ["name", "type", "img", "folder", "system.source", "system.level", "flags.plutonium.source"] });
      } catch(e) { continue; }
      // folderId → { className, levelName } for the two-level class/level hierarchy
      const folderInfo = new Map();
      for (const f of pack.folders.values()) {
        if (!f.folder) continue; // top level = class folder
        folderInfo.set(f.id, { className: f.folder?.name ?? "", levelName: f.name });
      }
      if (!folderInfo.size) continue;
      for (const entry of index) {
        if (entry.type !== "spell") continue;
        const info = folderInfo.get(entry.folder);
        if (!info) continue;
        if (!info.className.toLowerCase().includes(cls)) continue;
        // No cross-pack name dedupe here (see _loadByType) -- callers dedupe after
        // source filtering so 2024-only filters still see their own copies.
        const numMatch = info.levelName.match(/\d+/);
        const lvl = /cantrip/i.test(info.levelName) ? 0 : (numMatch ? parseInt(numMatch[0]) : null);
        results.push({
          ...entry,
          packId:    pack.metadata.id,
          packLabel: pack.metadata.label,
          cmLevel:   lvl ?? entry.system?.level ?? null
        });
      }
    }
    results.sort((a, b) => a.name.localeCompare(b.name));
    return CMancerLoader._applySettingsFilter(results);
  }

  static async getEquipment() {
    if (CMancerLoader._cache["equipment"])
      return CMancerLoader._applySettingsFilter(CMancerLoader._cache["equipment"]);
    const types   = CMancerLoader.TYPE_MAP.equipment;
    const results = [];
    for (const pack of CMancerLoader._contentPacks()) {
      try {
        // system.type is needed by the wizard's "any simple weapon"-style pickers
        // (weapon simpleM/martialR, armor light/medium/heavy, tool music/game/art).
        // No name dedupe here either -- callers pick per-year variants themselves.
        const index = await pack.getIndex({ fields: ["name", "type", "img", "system.source", "system.type", "flags.plutonium.source"] });
        for (const entry of index) {
          if (!types.includes(entry.type)) continue;
          results.push({ ...entry, packId: pack.metadata.id });
        }
      } catch(e) {}
    }
    results.sort((a, b) => a.name.localeCompare(b.name));
    CMancerLoader._cache["equipment"] = results;
    return CMancerLoader._applySettingsFilter(results);
  }

  static async getFullDocument(entry) {
    return CMancerLoader._loadDoc(entry.packId, entry._id);
  }

  static clearCache() {
    CMancerLoader._cache        = {};
    CMancerLoader._sourcesCache = null;
  }
}

CMancerLoader._cache        = {};
CMancerLoader._sourcesCache = null;
globalThis.CMancerLoader    = CMancerLoader;
