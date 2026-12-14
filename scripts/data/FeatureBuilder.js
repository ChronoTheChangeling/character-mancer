/**
 * CMancerFeatures — builds class / subclass / race / background features as REAL dnd5e
 * 5.x feature Items instead of bare description cards (user report 2026-09-27: "features
 * are only going in as other features and not adding resources or editing features on
 * level ups").
 *
 * What makes a feature "real" (all verified against dnd5e 5.3.3 source):
 *  - GROUPING: the sheet files a feature under its class / species / background section
 *    ONLY via flags.dnd5e.advancementRoot ?? advancementOrigin = "<ownerItemId>.<advId>"
 *    (dnd5e.mjs _prepareItemFeature); unflagged features land in "Other Features". We add
 *    a real ItemGrant advancement per level to the owning item with value.added prefilled,
 *    exactly like dnd5e's own AdvancementManager (and Plutonium) do — so deleting the class
 *    or levelling down natively also cleans the features up.
 *  - RESOURCES: uses/recovery, activities, and active effects. Sources, best first:
 *      1. the dnd5e SRD compendiums (dnd5e.classes/classfeatures/subclasses/races for 2014,
 *         dnd5e.classes24/origins24 for 2024) — matched through the SRD owner's own
 *         ItemGrant list, so "Extra Attack" resolves per class, never by bare name;
 *      2. the 5etools/Plutonium side-data (data/class/foundry.json, data/foundry-races.json)
 *         converted to dnd5e shapes (dotted system keys, activity shorthand, string effect
 *         modes -> numeric, foundryId links, consumes-by-name targets);
 *      3. a conservative text parser for "once per long rest" style limits.
 *  - LEVEL-UP EDITS: repeated rows (Channel Divinity @6, Indomitable @13, Brutal Critical
 *    (2 dice) …) improve the EXISTING item (text appended, name updated) instead of
 *    stacking duplicates; the uses themselves scale through @scale formulas.
 *
 * Both wizards create their owner items first, then run a FeatureSession against the
 * live actor (owners' ids are real by then) and commit it.
 */
class CMancerFeatures {

  static MODULE_ID = "character-mancer";
  static SOURCES_2024 = new Set(["XPHB", "XDMG", "XMM"]);

  // dnd5e SRD packs per ruleset year (they ship with the system — friends always have them)
  static SRD_PACKS = {
    "2014": { classes: "dnd5e.classes", subclasses: "dnd5e.subclasses", species: "dnd5e.races" },
    "2024": { classes: "dnd5e.classes24", subclasses: "dnd5e.classes24", species: "dnd5e.origins24" }
  };

  // Legacy numeric ActiveEffect modes: v13 stores them natively and v14 core migrates them
  // into system.changes[].type. The 5etools strings ("ADD") are NOT migrated by core.
  static EFFECT_MODES = { CUSTOM: 0, MULTIPLY: 1, ADD: 2, DOWNGRADE: 3, UPGRADE: 4, OVERRIDE: 5 };

  // 5etools rows that improve differently-named earlier features (normalized keys)
  static UPGRADE_ALIASES = {
    "aura": ["aura of protection", "aura of courage"],
    "favored enemy and natural explorer": ["favored enemy", "natural explorer"],
    "natural explorer": ["natural explorer"]
  };

  // Resource names used by 5etools `consumes` / side-data targets -> actor item names
  static CONSUME_ALIASES = {
    "ki": ["ki", "ki points", "monk's focus", "focus points"],
    "ki point": ["ki", "ki points", "monk's focus", "focus points"],
    "focus point": ["focus points", "focus point", "monk's focus", "ki"],
    "sorcery point": ["sorcery points", "sorcery point", "font of magic"],
    "superiority die": ["superiority dice", "superiority die", "combat superiority"],
    "psionic energy die": ["psionic energy dice", "psionic energy die", "psionic power"]
  };

  // Chromatic/metallic dragon ancestry -> breath damage type (filters SRD 2024 Breath Weapon)
  static DRAGON_DAMAGE = {
    black: "acid", copper: "acid", blue: "lightning", bronze: "lightning", brass: "fire",
    gold: "fire", red: "fire", green: "poison", silver: "cold", white: "cold"
  };

  static _cache = new Map();

  // ── Data files (module bundle first, Plutonium install fallback) ───────────

  static _json(rel) {
    const key = `json:${rel}`;
    if (!this._cache.has(key)) {
      this._cache.set(key, (async () => {
        for (const base of [`modules/${this.MODULE_ID}/data`, "modules/plutonium/data"]) {
          try {
            const r = await fetch(`${base}/${rel}`);
            if (r.ok) return await r.json();
          } catch (e) { /* try next base */ }
        }
        return null;
      })());
    }
    return this._cache.get(key);
  }

  static async classSide() { return (await this._json("class/foundry.json")) ?? {}; }
  static async raceSide()  { return (await this._json("foundry-races.json")) ?? {}; }

  static async classBlob(className) {
    const index = await this._json("class/index.json");
    const file = index?.[String(className ?? "").toLowerCase()];
    return file ? await this._json(`class/${file}`) : null;
  }

  // ── Names ─────────────────────────────────────────────────────────────────

  /** Match key: case/quote/diacritic-insensitive, trailing "(2 dice)"-style groups and a
   *  trailing "improvement(s)" dropped — so upgrade rows collapse onto their base feature. */
  static normName(name) {
    let s = String(name ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "");
    s = s.replace(/[‘’‛′`']/g, "").replace(/[“”]/g, '"');
    s = s.toLowerCase().replace(/&/g, " and ").replace(/[-_/–—]/g, " ");
    let prev;
    do { prev = s; s = s.replace(/\s*\([^()]*\)\s*$/, ""); } while (s !== prev);
    s = s.replace(/\s+/g, " ").trim();
    if (s !== "ability score improvement") s = s.replace(/\s+improvements?$/, "");
    return s.trim();
  }

  /** Full key plus the after-colon half ("Channel Divinity: Turn Undead" -> "turn undead"). */
  static nameKeys(name) {
    const keys = [this.normName(name)];
    const str = String(name ?? "");
    if (str.includes(":")) keys.push(this.normName(str.slice(str.indexOf(":") + 1)));
    return [...new Set(keys.filter(Boolean))];
  }

  /** Second-pass key: drop "options", singularize ("Sorcerous Origins" ~ "Sorcerous Origin"). */
  static fuzzyKey(name) {
    return this.normName(name).replace(/\s+options?$/, "").split(" ")
      .map(w => w.length > 3 ? w.replace(/(?<!s)s$/, "") : w).join(" ");
  }

  /** dnd5e's formatIdentifier (a/b -> a-b, then strict slugify). */
  static formatIdentifier(input) {
    const s = String(input ?? "").replaceAll(/(\w+)([\\|/])(\w+)/g, "$1-$3");
    return s.slugify ? s.slugify({ strict: true })
      : s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
  }

  static stripLabel(name) { return String(name ?? "").replace(/\s*\([^()]*\)\s*$/, "").trim(); }

  static yearOf(source) { return this.SOURCES_2024.has(String(source ?? "").toUpperCase()) ? "2024" : "2014"; }

  /** The SRD only mirrors the core books: PHB <-> SRD 5.1, XPHB <-> SRD 5.2. */
  static srdYearOf(source) {
    const s = String(source ?? "").toUpperCase();
    return s === "PHB" ? "2014" : s === "XPHB" ? "2024" : null;
  }

  static _pad16(id) {
    const s = String(id ?? "");
    return /^[a-zA-Z0-9]{1,16}$/.test(s) ? s.padEnd(16, "0") : null;
  }

  // ── 5etools text ──────────────────────────────────────────────────────────

  /** {@tag a|b|c} -> display text. Most reference tags show their 3rd segment when present
   *  ({@variantrule Proficiency|XPHB|Proficiency Bonus} -> "Proficiency Bonus"); a few tag
   *  types keep their display text elsewhere. Applied repeatedly for nesting. */
  static stripTags(str) {
    const FIRST = new Set(["filter", "book", "adventure", "link", "footnote", "quickref", "area",
                           "5etools", "homebrew", "loader", "note", "i", "b", "u", "s", "italic", "bold"]);
    const ATK = { mw: "Melee Weapon Attack:", rw: "Ranged Weapon Attack:", ms: "Melee Spell Attack:",
                  rs: "Ranged Spell Attack:", "mw,rw": "Melee or Ranged Weapon Attack:" };
    const one = s => String(s).replace(/\{@(\w+)(?: ([^{}]*))?\}/g, (m, tag, body = "") => {
      const parts = body.split("|");
      const t = tag.toLowerCase();
      if (t === "h") return "Hit: ";
      if (t === "atk" || t === "atkr") return ATK[parts[0]] ?? parts[0];
      if (t === "hit") return /^[+-]/.test(parts[0]) ? parts[0] : `+${parts[0]}`;
      if (t === "dc") return `DC ${parts[0]}`;
      if (t === "classfeature") return parts[4] || parts[0];
      if (t === "subclassfeature") return parts[6] || parts[0];
      if (t === "deity") return parts[3] || parts[0];
      if (FIRST.has(t)) return parts[0];
      return parts[2] || parts[0];
    });
    let s = String(str ?? ""), prev;
    do { prev = s; s = one(s); } while (s !== prev && /\{@/.test(s));
    return s;
  }

  static _esc(s) {
    return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  /** 5etools entries -> HTML. ref* entries (Fighting Style option lists, a feature's
   *  sub-options like Divine Order's Protector/Thaumaturge) used to render as NOTHING;
   *  class/subclass refs now inline the referenced row's text when a class blob is given. */
  static renderEntries(entries, { blob = null, depth = 0 } = {}) {
    const t = s => this.stripTags(s);
    const render = (e, d) => {
      if (e == null) return "";
      if (typeof e === "string") return `<p>${t(e)}</p>`;
      if (Array.isArray(e)) return e.map(x => render(x, d)).join("");
      switch (e.type) {
        case "list":
          return `<ul>${(e.items ?? []).map(it => `<li>${typeof it === "string" ? t(it) : render(it, d)}</li>`).join("")}</ul>`;
        case "table": {
          const head = (e.colLabels ?? []).map(c => `<th>${t(c)}</th>`).join("");
          const rows = (e.rows ?? []).map(r => `<tr>${(Array.isArray(r) ? r : (r?.row ?? [])).map(c =>
            `<td>${t(typeof c === "object" ? (c?.entry ?? c?.roll?.exact ?? "") : c)}</td>`).join("")}</tr>`).join("");
          const cap  = e.caption ? `<caption>${t(e.caption)}</caption>` : "";
          return `<table>${cap}<thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
        }
        case "item":
        case "itemSub":
          return `<p><strong>${t(e.name ?? "")}.</strong></p>${render(e.entry ?? e.entries ?? [], d)}`;
        case "refClassFeature":
        case "refSubclassFeature": {
          const ref = e.type === "refClassFeature" ? e.classFeature : e.subclassFeature;
          const name = String(ref ?? "").split("|")[0];
          const row = (blob && d < 3) ? this._findRefRow(blob, e.type, ref) : null;
          return row
            ? `<h4>${t(row.name)}</h4>${render(row.entries ?? [], d + 1)}`
            : (name ? `<p><strong>${t(name)}</strong></p>` : "");
        }
        case "refOptionalfeature":
          return `<p><strong>${t(String(e.optionalfeature ?? "").split("|")[0])}</strong></p>`;
        case "refFeat":
          return `<p><strong>${t(String(e.feat ?? "").split("|")[0])}</strong></p>`;
        default: {
          const name = e.name ? `<h4>${t(e.name)}</h4>` : "";
          return name + render(e.entries ?? e.entry ?? [], d);
        }
      }
    };
    return render(entries, depth);
  }

  /** Resolve "Name|Class|ClassSource|Level" / "Name|Class|ClassSrc|Short|SubSrc|Level". */
  static _findRefRow(blob, type, ref) {
    if (type !== "refClassFeature") return this._subRowByRef(blob, ref);
    const [name, cls, src] = String(ref ?? "").split("|");
    const lvl = this.refLevel(ref, 3);
    const row = (blob.classFeature ?? []).find(f => f.name === name && f.className === cls &&
      (f.classSource ?? "PHB").toUpperCase() === (src || "PHB").toUpperCase() && Number(f.level) === lvl);
    return row ? this._derefRow(blob, "classFeature", row) : null;
  }

  /** Flatten entries to plain text (for the limited-use parser). */
  static entriesText(entries) {
    const out = [];
    const walk = e => {
      if (e == null) return;
      if (typeof e === "string") { out.push(this.stripTags(e)); return; }
      if (Array.isArray(e)) { e.forEach(walk); return; }
      if (e.type === "table") return;
      if (e.items) e.items.forEach(walk);
      walk(e.entry); walk(e.entries);
    };
    walk(entries);
    return out.join(" ");
  }

  static htmlText(html) {
    return String(html ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  }

  // ── Limited-use text parser (tuned on the bundled data: ~98% recovery precision
  //    against SRD ground truth; level-scaled pools come from SRD/side-data instead) ──

  static parseUses(text) {
    const WORDS = { once: "1", one: "1", twice: "2", two: "2", three: "3", "three times": "3",
                    "four times": "4", four: "4", "five times": "5", five: "5" };
    const sentences = String(text ?? "").split(/(?<=[.!?])\s+/);
    const LEVEL_GATE = /\b(?:at|starting at|beginning at|when you reach|once you reach)\s+(?:level \d+|\d+(?:st|nd|rd|th) level)\b|\b(?:increases?|improves?) (?:to|when)\b/i;
    const NOT_USES = /\b(?:regain|recover)\w* (?:all |any )?(?:of )?(?:your )?(?:expended |spent )?(?:Pact Magic )?(?:spell )?slots\b|\bslots to recover\b|\bprepared spells\b|\blist of (?:prepared )?spells\b|\bExhaustion\b|, the \w+ resets|\bdisappears when\b|\bchange your\b|\breplace (?:one|any)\b|\b(?:lasts|retain)[^.]*until you (?:start|finish)/i;
    const REC_CUE = /\b(?:until|before you can|regain|expended|again|once per|per (?:short|long) rest|between (?:long )?rests)\b/i;
    const SPLIT = /regain (one|two|three|\d+) (?:of its )?expended uses? when you finish a short rest,? and (?:you regain )?all (?:of )?(?:your |its )?expended uses when you finish a long rest/i;
    const SR = /(?<!whenever you )(?:finish|complete) a short (?:rest )?or (?:a )?long rest|(?<!whenever you )(?:finish|complete) a short rest\b(?!, and)/i;
    const LR = /(?<!whenever you )(?:finish|complete) a long rest|\bonce per long rest\b|\bper long rest\b/i;
    const ABIL = /(?:a number of times|number of uses|uses) equal to (?:(\d+) \+ )?(?:(twice|three times) )?your (strength|dexterity|constitution|intelligence|wisdom|charisma) modifier(?: \((?:a )?minimum of (once|one|1|twice|two)\))?/i;
    const PROF = /(?:a number of times|number of uses|uses) equal to (?:(twice) )?your proficiency bonus/i;
    const N = /\byou can (?:use|do so|cast it|use it|use this (?:feature|trait|ability)|use [A-Z][\w']*(?: [A-Z][\w']*)*) (once|twice|three times|four times|five times)\b/i;
    const ONCE = /\bonce you (?:use|have used|cast|expend) (?:this|it|the|that) [^.]{0,60}?, you (?:can't|cannot|must finish|must complete)/i;
    const AB = { strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha" };

    let max = null, recovery = null;
    for (const s of sentences) {
      if (LEVEL_GATE.test(s) || NOT_USES.test(s)) continue;
      if (!recovery && REC_CUE.test(s)) {
        const sp = s.match(SPLIT);
        if (sp) recovery = [{ period: "sr", type: "formula", formula: WORDS[sp[1].toLowerCase()] ?? sp[1] },
                            { period: "lr", type: "recoverAll" }];
        else if (SR.test(s)) recovery = [{ period: "sr", type: "recoverAll" }];
        else if (LR.test(s)) recovery = [{ period: "lr", type: "recoverAll" }];
      }
      if (!max) {
        let m;
        if ((m = s.match(ABIL))) {
          const ab = AB[m[3].toLowerCase()];
          const mult = m[2] ? (/three/i.test(m[2]) ? "3 * " : "2 * ") : "";
          const mod = `${mult}@abilities.${ab}.mod`;
          if (m[1]) max = `${m[1]} + ${mod}`;
          else if (m[4]) max = `max(${WORDS[m[4].toLowerCase()] ?? m[4]}, ${mod})`;
          else max = `max(1, ${mod})`;
        } else if ((m = s.match(PROF))) max = m[1] ? "@prof * 2" : "@prof";
        else if ((m = s.match(N))) max = WORDS[m[1].toLowerCase()] ?? null;
        else if (ONCE.test(s)) max = "1";
      }
    }
    if (!recovery) return null;
    return { max: max ?? "1", spent: 0, recovery };
  }

  static _guessActivation(text) {
    const s = String(text ?? "");
    if (/\bbonus action\b/i.test(s)) return "bonus";
    if (/\b(?:use your reaction|as a reaction|take a reaction)\b/i.test(s)) return "reaction";
    if (/\b(?:as an action|use your action|use an action|take the Magic action|a Magic action)\b/i.test(s)) return "action";
    return "special";
  }

  static _guessSubtype(name, consumes) {
    const n = String(name ?? "");
    const c = String(consumes ?? "").toLowerCase();
    if (/^channel divinity:/i.test(n) || c === "channel divinity") return "channelDivinity";
    if (c === "ki" || c === "ki point") return "ki";
    if (/psionic/i.test(c)) return "psionicPower";
    if (/^extra attack\b/i.test(n)) return "multiattack";
    if (/^fighting style\b/i.test(n)) return "fightingStyle";
    return "";
  }

  // ── dnd5e SRD lookups ─────────────────────────────────────────────────────

  static async _index(packId) {
    const key = `idx:${packId}`;
    if (!this._cache.has(key)) {
      this._cache.set(key, (async () => {
        const pack = game.packs.get(packId);
        if (!pack) return null;
        try { return await pack.getIndex({ fields: ["system.identifier", "system.classIdentifier"] }); }
        catch (e) { console.warn(`character-mancer | SRD index ${packId} failed:`, e); return null; }
      })());
    }
    return this._cache.get(key);
  }

  static _parseUuid(uuid) {
    const p = String(uuid ?? "").split(".");
    if (p[0] !== "Compendium" || p.length < 4) return null;
    return { packId: `${p[1]}.${p[2]}`, id: p[p.length - 1] };
  }

  /** SRD 5.1 grant lists use the legacy "Compendium.dnd5e.classfeatures.<id>" form; the
   *  embedded item's _stats.compendiumSource is the modern "…Item.<id>". Compare/store the
   *  modern one so both sides of a lookup agree. */
  static _normUuid(uuid) {
    const p = String(uuid ?? "").split(".");
    return (p[0] === "Compendium" && p.length === 4) ? `${p[0]}.${p[1]}.${p[2]}.Item.${p[3]}` : String(uuid ?? "");
  }

  static async _uuidDoc(uuid) {
    const key = `doc:${uuid}`;
    if (!this._cache.has(key)) {
      this._cache.set(key, (async () => {
        const u = this._parseUuid(uuid);
        const pack = u ? game.packs.get(u.packId) : null;
        if (!pack) return null;
        try { return await pack.getDocument(u.id); } catch (e) { return null; }
      })());
    }
    return this._cache.get(key);
  }

  static async _uuidName(uuid) {
    const u = this._parseUuid(uuid);
    if (!u) return null;
    const idx = await this._index(u.packId);
    return idx?.get?.(u.id)?.name ?? null;
  }

  /** { doc, uuid, identifier, grants:[{level, advId, uuid, name, keys, fkey}], scales:[adv] } */
  static async _ownerInfo(doc) {
    if (!doc) return null;
    const key = `own:${doc.uuid}`;
    if (this._cache.has(key)) return this._cache.get(key);
    const advs = Object.values(doc.toObject().system?.advancement ?? {});
    const grants = [];
    for (const a of advs) {
      if (a.type !== "ItemGrant") continue;
      for (const it of (a.configuration?.items ?? [])) {
        const uuid = this._normUuid(typeof it === "string" ? it : it?.uuid);
        if (!uuid) continue;
        const name = await this._uuidName(uuid);
        if (!name) continue;
        grants.push({ level: a.level ?? 0, advId: a._id, uuid, name,
                      keys: this.nameKeys(name), fkey: this.fuzzyKey(name) });
      }
    }
    const info = { doc, uuid: doc.uuid, identifier: doc.system?.identifier ?? "", name: doc.name,
                   grants, scales: advs.filter(a => a.type === "ScaleValue") };
    this._cache.set(key, info);
    return info;
  }

  static async srdClass(identifier, source) {
    const year = this.srdYearOf(source);
    if (!year || !identifier) return null;
    const packId = this.SRD_PACKS[year].classes;
    const idx = await this._index(packId);
    const e = idx?.find(x => x.type === "class" && x.system?.identifier === identifier);
    if (!e) return null;
    try { return await this._ownerInfo(await game.packs.get(packId).getDocument(e._id)); }
    catch (err) { return null; }
  }

  /** Match the user's imported subclass to the SRD one of the same class + year. */
  static async srdSubclass({ classIdentifier, name, identifier, shortName, source }) {
    const year = this.srdYearOf(source);
    if (!year || !classIdentifier) return null;
    const packId = this.SRD_PACKS[year].subclasses;
    const idx = await this._index(packId);
    if (!idx) return null;
    const cands = idx.filter(x => x.type === "subclass" && x.system?.classIdentifier === classIdentifier);
    const nm = this.normName(this.stripLabel(name));
    const sh = this.normName(shortName ?? "");
    const hit = cands.find(x => this.normName(x.name) === nm)
             ?? cands.find(x => identifier && x.system?.identifier === identifier)
             ?? (sh ? cands.find(x => ` ${this.normName(x.name)} `.includes(` ${sh} `)) : null);
    if (!hit) return null;
    try { return await this._ownerInfo(await game.packs.get(packId).getDocument(hit._id)); }
    catch (err) { return null; }
  }

  /** SRD species by name. "Dwarf (Hill)" tries "Hill Dwarf" then "Dwarf". */
  static async srdSpecies(raceName, source) {
    const year = this.srdYearOf(source);
    if (!year) return null;
    const packId = this.SRD_PACKS[year].species;
    const idx = await this._index(packId);
    if (!idx) return null;
    const m = String(raceName ?? "").match(/^(.*?)\s*\((.*)\)\s*$/);
    const wanted = m ? [`${m[2]} ${m[1]}`, raceName, m[1]] : [raceName];
    for (const w of wanted) {
      const nw = this.normName(w);
      const hit = idx.find(x => (x.type === "race" || x.type === "species") && this.normName(x.name) === nw);
      if (hit) {
        try { return await this._ownerInfo(await game.packs.get(packId).getDocument(hit._id)); }
        catch (err) { return null; }
      }
    }
    return null;
  }

  /** Match a 5etools row name against an SRD owner's granted items. */
  static srdMatch(info, name, level, { sameLevelOnly = false } = {}) {
    if (!info?.grants?.length) return null;
    const full = this.normName(name);
    const keys = this.nameKeys(name);
    const fk = this.fuzzyKey(name);
    const tiers = [
      g => g.keys[0] === full,
      g => g.keys.includes(full) || keys.includes(g.keys[0]),
      g => g.fkey === fk
    ];
    const pools = sameLevelOnly
      ? [info.grants.filter(g => g.level === level)]
      : [info.grants.filter(g => g.level === level),
         info.grants.filter(g => g.level < level).sort((a, b) => b.level - a.level),
         info.grants.filter(g => g.level > level).sort((a, b) => a.level - b.level)];
    for (const tier of tiers) for (const pool of pools) {
      const hit = pool.find(tier);
      if (hit) return hit;
    }
    return null;
  }

  /** Clean item data from an SRD feature (compendium source kept for dnd5e's links). */
  static async srdItemData(uuid) {
    const doc = await this._uuidDoc(uuid);
    if (!doc) return null;
    const data = game.items.fromCompendium(doc, { keepId: false });
    // Only ScaleValue advancements survive: any other advancement on a class-linked feat
    // (ItemChoice/ItemGrant/ASI) would pop dnd5e dialogs on a later native level change.
    const adv = Object.values(data.system?.advancement ?? {}).filter(a => a.type === "ScaleValue");
    if (data.system) data.system.advancement = Object.fromEntries(adv.map(a => [a._id, a]));
    return data;
  }

  // ── 5etools rows ──────────────────────────────────────────────────────────

  /** Class rows with progression metadata (sub-option rows are NOT in class.classFeatures). */
  static classRows(blob, className, classSource) {
    const src = String(classSource ?? "PHB").toUpperCase();
    const entry = (blob?.class ?? []).find(c => c.name === className && (c.source ?? "PHB").toUpperCase() === src)
               ?? (blob?.class ?? []).find(c => c.name === className);
    const prog = new Map();
    let pickLevel = null;
    let progOk = false;
    for (const r of (entry?.classFeatures ?? [])) {
      const ref = typeof r === "string" ? r : (r?.classFeature ?? "");
      const gain = typeof r === "object" && !!r?.gainSubclassFeature;
      const lvl = this.refLevel(ref, 3);
      if (!Number.isFinite(lvl)) continue;
      progOk = true;
      prog.set(`${String(ref).split("|")[0].toLowerCase()}@${lvl}`, gain);
      if (gain && pickLevel == null) pickLevel = lvl;
    }
    return (blob?.classFeature ?? [])
      .filter(f => f.className === className && (f.classSource ?? "PHB").toUpperCase() === src && !f.isClassFeatureVariant)
      .map((f, ord) => {
        const k = `${String(f.name).toLowerCase()}@${f.level ?? 0}`;
        // No parsable progression at all -> treat every row as progression rather than
        // silently dropping the class's features as "sub-options".
        return { kind: "class", row: this._derefRow(blob, "classFeature", f), name: f.name, level: f.level ?? 0, ord,
                 inProgression: !progOk || prog.has(k), gain: prog.get(k) === true, pickLevel };
      });
  }

  /** Level of a 5etools feature uid. Class: Name|Class|ClassSrc|Level[|Src] (idx 3);
   *  subclass: Name|Class|ClassSrc|Short|SubSrc|Level[|Src] (idx 5). A trailing source
   *  segment (EFA Artificer) is why "last segment" was wrong. */
  static refLevel(ref, idx) {
    const p = String(ref ?? "").split("|");
    const n = parseInt(p[idx]);
    if (Number.isFinite(n)) return n;
    return [...p].reverse().map(x => parseInt(x)).find(Number.isFinite) ?? NaN;
  }

  /** Follow a row's `_copy` to the row it copies (entries etc. come from there). */
  static _derefRow(blob, prop, row, depth = 0) {
    if (!row?._copy || depth > 3) return row;
    const c = row._copy;
    const up = s => String(s || "PHB").toUpperCase();
    const src = (blob?.[prop] ?? []).find(f => f.name === c.name && f.className === c.className &&
      up(f.classSource) === up(c.classSource) && Number(f.level) === Number(c.level ?? row.level) &&
      (prop !== "subclassFeature" || (f.subclassShortName === c.subclassShortName && up(f.subclassSource) === up(c.subclassSource))));
    if (!src) return row;
    const base = this._derefRow(blob, prop, src, depth + 1);
    return { ...base, ...row, entries: row.entries ?? base.entries, _copy: undefined };
  }

  static _subRowByRef(blob, ref) {
    const [name, cls, csrc, short, ssrc] = String(ref ?? "").split("|");
    const lvl = this.refLevel(ref, 5);
    const up = s => String(s || "PHB").toUpperCase();
    const row = (blob?.subclassFeature ?? []).find(f => f.name === name && f.className === cls &&
      up(f.classSource) === up(csrc) && f.subclassShortName === short && up(f.subclassSource) === up(ssrc) &&
      Number(f.level) === lvl);
    return row ? this._derefRow(blob, "subclassFeature", row) : null;
  }

  /**
   * Subclass rows, built from the subclass entry's own subclassFeatures refs (what 5etools
   * itself renders): 2014 subclasses re-parented onto 2024 classes point at the PHB rows,
   * borrowed rows (Knowledge Domain PSA) keep a different shortName, and `_copy` shells
   * carry no text — a shortName/classSource filter missed all three. Children referenced
   * by a row (header -> Frenzy, Hunter's Prey -> its options) are added too; children found
   * inside an `options` block are CHOICES (flagged `option`) — their text is already
   * inlined in the parent.
   */
  static subclassRows(blob, className, scFlags, subclassName) {
    if (!scFlags) return [];
    const up = s => String(s || "PHB").toUpperCase();
    const headers = new Set([this.normName(this.stripLabel(subclassName)), this.normName(scFlags.shortName)].filter(Boolean));
    const subs = (blob?.subclass ?? []).filter(s => s.className === className && s.shortName === scFlags.shortName &&
      up(s.source) === up(scFlags.source));
    let entry = subs.find(s => up(s.classSource) === up(scFlags.classSource)) ?? subs[0] ?? null;
    for (let i = 0; entry?._copy && !entry.subclassFeatures && i < 3; i++) {
      const c = entry._copy;
      entry = (blob.subclass ?? []).find(s => s.className === c.className && s.shortName === c.shortName &&
        up(s.source) === up(c.source) && up(s.classSource) === up(c.classSource)) ?? null;
    }

    const out = [];
    const seen = new Set();
    let ord = 0;
    const add = (row, { option = false, top = false } = {}) => {
      if (!row || row.isClassFeatureVariant) return;
      const k = `${String(row.name).toLowerCase()}@${row.level}`;
      if (seen.has(k)) return;
      seen.add(k);
      out.push({ kind: "subclass", row, name: row.name, level: row.level ?? 0, ord: ord++, option,
                 header: top && headers.has(this.normName(row.name)) });
      const walk = (e, inOptions, d) => {
        if (!e || d > 6) return;
        if (Array.isArray(e)) { e.forEach(x => walk(x, inOptions, d + 1)); return; }
        if (typeof e !== "object") return;
        if (e.type === "refSubclassFeature") { add(this._subRowByRef(blob, e.subclassFeature), { option: inOptions }); return; }
        const opt = inOptions || e.type === "options";
        walk(e.entries, opt, d + 1); walk(e.items, opt, d + 1); walk(e.entry, opt, d + 1);
      };
      walk(row.entries, false, 0);
    };

    if (entry?.subclassFeatures?.length) {
      for (const ref of entry.subclassFeatures) {
        add(this._subRowByRef(blob, typeof ref === "string" ? ref : ref?.subclassFeature), { top: true });
      }
      if (out.length) return out;
    }

    // Fallback (no subclass entry): filter rows, preferring a classSource whose rows carry text
    const all = (blob?.subclassFeature ?? []).filter(f => f.className === className && !f.isClassFeatureVariant &&
      f.subclassShortName === scFlags.shortName && up(f.subclassSource) === up(scFlags.source));
    const bySrc = src => all.filter(f => up(f.classSource) === src);
    let rows = bySrc(up(scFlags.classSource));
    if (!rows.some(f => f.entries)) {
      const srcs = [...new Set(all.map(f => up(f.classSource)))];
      rows = bySrc(srcs.includes("PHB") ? "PHB" : srcs[0]);
    }
    rows.forEach(f => add(this._derefRow(blob, "subclassFeature", f), { top: true }));
    return out;
  }

  static sideClassFeature(side, row) {
    const eq = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
    if (row.subclassShortName != null) {
      return (side.subclassFeature ?? []).find(s => eq(s.name, row.name) && Number(s.level) === Number(row.level) &&
        eq(s.className, row.className) && eq(s.classSource ?? "PHB", row.classSource ?? "PHB") &&
        eq(s.subclassShortName, row.subclassShortName) && eq(s.subclassSource ?? "PHB", row.subclassSource ?? "PHB") &&
        (s.source == null || row.source == null || eq(s.source, row.source))) ?? null;
    }
    return (side.classFeature ?? []).find(s => eq(s.name, row.name) && Number(s.level) === Number(row.level) &&
      eq(s.className, row.className) && eq(s.classSource ?? "PHB", row.classSource ?? "PHB") &&
      (s.source == null || row.source == null || eq(s.source, row.source))) ?? null;
  }

  /** Side-data that carries a use pool / resource item — must not be dropped as a "sub-option".
   *  PHB Sorcery Points sits outside class.classFeatures progression but is the actual
   *  sorcery-point counter; XPHB nests the same under Font of Magic.subEntities. */
  static sideIsResourceful(side) {
    if (!side || side.isIgnored) return false;
    if (side.entryData?.resources?.length) return true;
    if (side.subEntities?.classFeature?.length || side.subEntities?.item?.length) return true;
    const sys = side.system ?? {};
    const max = sys["uses.max"] ?? sys.uses?.max;
    if (max !== undefined && max !== null && max !== "") return true;
    if (Array.isArray(side.activities) && side.activities.some(a =>
      (a.consumption?.targets ?? []).some(t => t?.type === "itemUses" || t?.target?.consumes))) return true;
    return false;
  }

  // ── Planning (sync — the level-up screens preview the same plan finish commits) ──

  /** Existing class/subclass features on the actor, keyed by normalized name. Recognizes
   *  our flag, dnd5e's advancement link, AND pre-fix builds (requirements "<Class> <n>"). */
  static existingFeatures(actor, { className, subclassName = null, ownerIds = [] } = {}) {
    const map = new Map();
    if (!actor) return map;
    const names = [className, subclassName].filter(Boolean).map(n => this.stripLabel(n).toLowerCase());
    for (const item of actor.items) {
      if (item.type !== "feat" || item.system?.type?.value !== "class") continue;
      const f = item.flags?.[this.MODULE_ID]?.feature;
      const root = String(item.flags?.dnd5e?.advancementRoot ?? item.flags?.dnd5e?.advancementOrigin ?? "").split(".")[0];
      const req = String(item.system?.requirements ?? "").trim().toLowerCase();
      const reqName = req.replace(/\s+\d+$/, "").replace(/\s*\([^()]*\)\s*$/, "").trim();
      const mine = (f && names.includes(String(f.owner ?? "").toLowerCase())) ||
                   (root && ownerIds.includes(root)) ||
                   (!f && !root && names.includes(reqName));
      if (!mine) continue;
      const rec = { item, name: item.name, level: f?.level ?? parseInt(req.match(/(\d+)$/)?.[1] ?? "0"),
                    sourceUuid: [item._stats?.compendiumSource, item.flags?.dnd5e?.sourceId]
                      .find(u => String(u ?? "").startsWith("Compendium.")) ?? null };
      for (const k of [this.normName(item.name), ...(f?.keys ?? [])]) if (!map.has(k)) map.set(k, rec);
    }
    return map;
  }

  /**
   * Classify rows in (from, to]: action "new" | "improve" | "skip".
   * ctx: { from, to, side, srd, existing:Map (mutated: new rows register themselves) }
   */
  static plan(rows, { from, to, side = {}, srd = null, existing = new Map() }) {
    const out = [];
    // isIgnored rows ("Eldritch Invocation Options", "Metamagic Options") go after the real
    // feature of their level so they improve it rather than claim its SRD item first.
    const ignored = r => this.sideClassFeature(side, r.row)?.isIgnored ? 1 : 0;
    const inRange = rows.filter(r => r.level > from && r.level <= to)
      .sort((a, b) => a.level - b.level || ignored(a) - ignored(b) || a.ord - b.ord);
    for (const r of inRange) {
      const key = this.normName(r.name);
      const res = { ...r, key, action: "new", reason: "", target: null, srdGrant: null, side: null };
      const findExisting = () => {
        if (existing.has(key)) return existing.get(key);
        for (const alt of (this.UPGRADE_ALIASES[key] ?? [])) if (existing.has(alt)) return existing.get(alt);
        return null;
      };
      if (/^ability score improvement$/i.test(String(r.name).trim())) {
        res.action = "skip"; res.reason = "asi";
      } else if (r.kind === "class" && r.gain &&
                 (r.level !== r.pickLevel || /\bsubclass\b/i.test(r.name) || /\bfeatures?$/i.test(r.name))) {
        res.action = "skip"; res.reason = "placeholder";
      } else if (r.kind === "subclass" && r.header) {
        res.action = "skip"; res.reason = "header";
      } else {
        res.side = this.sideClassFeature(side, r.row);
        const srdHere = this.srdMatch(srd, r.name, r.level, { sameLevelOnly: true });
        const ex = findExisting();
        // The SRD item this row maps to is already on the sheet / in this plan (e.g.
        // "Metamagic Options" fuzzy-matches the Metamagic feature) -> improve that one.
        const srdTaken = srdHere ? [...existing.values()].find(e => e.sourceUuid === srdHere.uuid) : null;
        if (res.side?.isIgnored && (ex || srdTaken)) {
          res.action = "improve"; res.target = ex ?? srdTaken;
        } else if (res.side?.isIgnored && r.kind === "subclass" && !srdHere) {
          // Plutonium drops these (Battle Master maneuver lists, Arcane Shot options) —
          // the parent feature already carries their text.
          res.action = "skip"; res.reason = "ignored";
        } else if (((r.kind === "class" && !r.inProgression) || (r.kind === "subclass" && r.option)) && !srdHere &&
                   !this.sideIsResourceful(res.side)) {
          res.action = "skip"; res.reason = "suboption"; // a choice; its text is inlined in the parent
        } else if (srdTaken && !ex) {
          res.action = "improve"; res.target = srdTaken;
        } else if (ex && !(srdHere && ex.sourceUuid && srdHere.uuid !== ex.sourceUuid)) {
          res.action = "improve"; res.target = ex;
        } else {
          res.srdGrant = srdHere ?? this.srdMatch(srd, r.name, r.level);
          existing.set(key, { planned: res, name: r.name, level: r.level, sourceUuid: res.srdGrant?.uuid ?? null });
        }
      }
      out.push(res);
    }
    return out;
  }

  // ── Side-data conversion ──────────────────────────────────────────────────

  /** foundryIds of the side effects an activity applies (effects[] and riders.effect[]). */
  static _linkedEffectIds(activities) {
    const out = new Set();
    for (const a of (activities ?? [])) {
      for (const e of (a?.effects ?? [])) {
        if (e?.foundryId) out.add(e.foundryId);
        for (const r of (e?.riders?.effect ?? [])) if (r?.foundryId) out.add(r.foundryId);
      }
    }
    return out;
  }

  static _convertEffects(list, obj, render, linked = new Set()) {
    const idMap = new Map();
    const used = new Set((obj.effects ?? []).map(e => e._id));
    const effects = (list ?? []).filter(e => !e.requires).map(e => {
      let id = this._pad16(e.foundryId) ?? foundry.utils.randomID();
      while (used.has(id)) id = foundry.utils.randomID();
      used.add(id);
      if (e.foundryId) idMap.set(e.foundryId, id);
      const statuses = e.statuses ?? [];
      const out = {
        _id: id,
        name: e.name ?? obj.name ?? "Effect",
        img: e.img ?? obj.img ?? "icons/svg/aura.svg",
        disabled: !!e.disabled,
        // An effect an ACTIVITY applies must not ride along on the actor all the time
        // (Plutonium's side-data default is transfer:false; authors mark real passives
        // transfer:true). Unlinked, unmarked ones stay passive (Diamond Soul …).
        transfer: e.transfer ?? (linked.has(e.foundryId) ? false : !statuses.length),
        statuses,
        description: e.description ?? (e.descriptionEntries ? render(e.descriptionEntries) : ""),
        changes: (e.changes ?? []).map(c => ({
          key: String(c.key ?? "").replace(/^data\./, "system."),
          mode: Number.isFinite(c.mode) ? c.mode : (this.EFFECT_MODES[String(c.mode ?? "ADD").toUpperCase()] ?? 2),
          value: typeof c.value === "string" ? c.value : (typeof c.value === "object" ? JSON.stringify(c.value) : String(c.value)),
          priority: c.priority ?? null
        })),
        flags: { [this.MODULE_ID]: { side: true } }
      };
      if (e.duration) out.duration = foundry.utils.deepClone(e.duration);
      if (e.type === "enchantment") out.type = "enchantment";
      return out;
    });
    return { effects, idMap };
  }

  static _convertActivities(list, fxMap, render) {
    const out = {};
    list.forEach((a, ix) => {
      const act = foundry.utils.deepClone(a);
      let id = this._pad16(a.foundryId) ?? this._pad16(a._id) ?? `dnd5eactivity${String(ix).padStart(3, "0")}`;
      while (out[id]) id = foundry.utils.randomID();
      delete act.foundryId;
      delete act.id;
      act._id = id;
      if (Array.isArray(act.effects)) {
        act.effects = act.effects.map(e => {
          if (!e?.foundryId) return e;
          const { foundryId, ...rest } = e;
          const eff = { ...rest, _id: fxMap.get(foundryId) ?? this._pad16(foundryId) };
          if (eff.riders?.activity) eff.riders.activity = eff.riders.activity.map(r => r?.foundryId ? this._pad16(r.foundryId) : r).filter(Boolean);
          if (eff.riders?.effect) eff.riders.effect = eff.riders.effect.map(r => r?.foundryId ? (fxMap.get(r.foundryId) ?? this._pad16(r.foundryId)) : r).filter(Boolean);
          return eff;
        }).filter(e => e?._id);
      }
      if (act.descriptionEntries) {
        act.description = { ...(act.description ?? {}), chatFlavor: this.htmlText(render(act.descriptionEntries)) };
        delete act.descriptionEntries;
      }
      for (const t of (act.consumption?.targets ?? [])) {
        if (t?.target && typeof t.target === "object") {
          if (t.target.consumes?.name) t.target = { __cm: "consumes", name: t.target.consumes.name };
          else if (t.target.uid) t.target = { __cm: "uid", uid: t.target.uid };
          else t.target = "";
        }
      }
      if (act.type === "cast" && typeof act.spell?.uuid === "string" && act.spell.uuid.startsWith("@")) {
        act.spell.uuid = { __cm: "ref", ref: act.spell.uuid };
      }
      if (act.type === "summon") {
        for (const p of (act.profiles ?? [])) {
          if (typeof p.uuid === "string" && p.uuid.startsWith("@")) p.uuid = { __cm: "ref", ref: p.uuid };
        }
      }
      out[id] = act;
    });
    return out;
  }

  // Keys a template-only side activity carries (it only re-shapes an SRD activity's area)
  static STUB_KEYS = new Set(["type", "_id", "id", "foundryId", "name", "img", "target", "range", "duration", "activation"]);

  /**
   * Layer one side-data record onto item data (Plutonium's merge order).
   * onSrd: `obj` is an SRD item — the side data may refine it but must not blank what the
   * SRD provides (PHB Font of Magic's `uses.max: null` would delete the sorcery-point
   * pool), and template-only side activities merge into the SRD ones instead of replacing
   * saves/damage/consumption (Turn the Unholy, Holy Nimbus, Draconic Presence).
   */
  static applySide(obj, side, { render, keepSrdEffects = true, onSrd = false, session = null, ownerCtx = null } = {}) {
    if (!side) return obj;
    if (side.entries) obj.system.description = { ...(obj.system.description ?? {}), value: render(side.entries) };
    if (side.img) obj.img = side.img;
    if (side.system) {
      const sys = foundry.utils.expandObject(foundry.utils.deepClone(side.system));
      if (sys.uses && "per" in sys.uses) {
        if (sys.uses.per) sys.uses.recovery = [{ period: sys.uses.per, type: "recoverAll" }];
        delete sys.uses.per;
      }
      if ("recovery" in sys) { sys.uses = { ...(sys.uses ?? {}), recovery: sys.recovery }; delete sys.recovery; }
      const blank = v => v === null || v === "";
      const srdHasUses = onSrd && !!obj.system?.uses?.max;
      // Font of Magic / Monk's Focus intentionally blank their own uses so a nested
      // "Sorcery Points" / "Focus Point" pool owns the counter. Don't protect SRD uses then.
      const splitToPool = blank(sys.uses?.max) && (
        side.entryData?.resources?.length ||
        side.subEntities?.classFeature?.length ||
        /^(font of magic|monk'?s focus)$/i.test(String(obj.name ?? ""))
      );
      if (srdHasUses && sys.uses && blank(sys.uses.max) && !splitToPool) {
        delete sys.uses.max;
        delete sys.uses.recovery;
        if (!Object.keys(sys.uses).length) delete sys.uses;
      }
      if (sys.uses && sys.uses.max === null) sys.uses.max = "";
      obj.system = foundry.utils.mergeObject(obj.system ?? {}, sys, { inplace: false });
      if (obj.system.uses && blank(obj.system.uses.max ?? null)) {
        obj.system.uses.recovery = [];
        // Clear a leftover SRD max when we intentionally moved the pool off this item
        if (splitToPool) obj.system.uses.max = "";
      }
    }
    let fxMap = new Map();
    const linked = this._linkedEffectIds(side.activities);
    if (side.effects?.length) {
      const conv = this._convertEffects(side.effects, obj, render, linked);
      fxMap = conv.idMap;
      const kept = (keepSrdEffects && !side.ignoreSrdEffects) ? (obj.effects ?? []) : [];
      // The SRD item may already carry the very same passive (Jack of All Trades, Reliable
      // Talent, Diamond Soul): don't stack a second copy on the same keys.
      const keysOf = e => JSON.stringify((e.changes ?? e.system?.changes ?? []).map(c => c.key).sort());
      const have = new Set(kept.filter(e => (e.changes ?? e.system?.changes ?? []).length).map(keysOf));
      const extra = conv.effects.filter(e => !(e.changes.length && have.has(keysOf(e))) ||
                                              linked.has([...fxMap].find(([, id]) => id === e._id)?.[0]));
      obj.effects = [...kept, ...extra];
    } else if (side.ignoreSrdEffects) {
      obj.effects = [];
    }
    if (side.activities?.length) {
      const srdActs = Object.values(obj.system.activities ?? {});
      const stubs = side.activities.every(a => Object.keys(a).every(k => this.STUB_KEYS.has(k)));
      if (onSrd && srdActs.length && stubs) {
        side.activities.forEach((a, i) => {
          const target = srdActs[i] ?? (srdActs.length === 1 ? srdActs[0] : null);
          if (!target) return;
          for (const k of ["target", "range", "duration"]) {
            if (a[k]) target[k] = foundry.utils.mergeObject(target[k] ?? {}, foundry.utils.deepClone(a[k]), { inplace: false });
          }
        });
      } else {
        obj.system.activities = this._convertActivities(side.activities, fxMap, render);
      }
    }
    if (side.advancement?.length) {
      const adv = { ...(obj.system.advancement ?? {}) };
      for (const a of side.advancement) {
        if (a.type !== "ScaleValue") continue;
        const id = foundry.utils.randomID();
        adv[id] = { ...foundry.utils.deepClone(a), _id: id };
      }
      obj.system.advancement = adv;
    }
    if (session && ownerCtx) {
      for (const res of (side.entryData?.resources ?? [])) session._addResource(res, { ...ownerCtx, parentName: obj.name });
      for (const it of (side.subEntities?.item ?? [])) session._addSubItem(it, ownerCtx, render);
      // XPHB Font of Magic nests Sorcery Points here (not in class progression)
      for (const cf of (side.subEntities?.classFeature ?? [])) {
        session._addNestedClassFeature(cf, { ...ownerCtx, parentName: obj.name }, render);
      }
    }
    return obj;
  }

  // ── Scale helpers ─────────────────────────────────────────────────────────

  static scaleRefs(obj) {
    const out = new Set();
    const re = /@scale\.([a-z0-9-]+)\.([a-z0-9-]+)/gi;
    let m;
    const s = JSON.stringify(obj ?? {});
    while ((m = re.exec(s))) out.add(`${m[1].toLowerCase()}.${m[2].toLowerCase()}`);
    return out;
  }

  static rewriteScale(obj, fromIds, toId) {
    const froms = [...new Set(fromIds.filter(f => f && f !== toId))];
    if (!froms.length || !toId) return obj;
    let s = JSON.stringify(obj);
    for (const f of froms) s = s.split(`@scale.${f}.`).join(`@scale.${toId}.`);
    return JSON.parse(s);
  }

  static scaleId(adv) { return adv?.configuration?.identifier || this.formatIdentifier(adv?.title ?? ""); }

  /** Normalize an owner's advancement source (legacy arrays -> keyed object). */
  static advObject(src) {
    if (Array.isArray(src)) return Object.fromEntries(src.filter(a => a?._id).map(a => [a._id, foundry.utils.deepClone(a)]));
    return foundry.utils.deepClone(src ?? {});
  }

  // ── Actor repair (pre-fix characters) ─────────────────────────────────────

  /** Link + enrich features made by older Character Mancer versions (no advancement link,
   *  no uses). Safe to re-run: linked features are left alone. */
  static async repairActor(actor, { notify = true } = {}) {
    if (!actor) return null;
    const session = new CMancerFeatureSession(actor);
    const n = await session.adoptLegacy();
    const res = await session.commit();
    if (notify) {
      ui.notifications.info(n
        ? `Character Mancer: linked ${n} existing feature${n === 1 ? "" : "s"} on ${actor.name} to their class/species/background (${res.enriched} gained uses or actions).`
        : `Character Mancer: ${actor.name}'s features are already linked — nothing to repair.`);
    }
    return { linked: n, ...res };
  }
}

/**
 * One grant pass against a live actor. Owners (class/subclass/race/background items)
 * must already exist on the actor; the session builds feature data, then commit()
 * creates the features, writes ItemGrant/ScaleValue advancements onto the owners,
 * applies level-up improvements to existing features, and links extra items.
 */
class CMancerFeatureSession {

  constructor(actor) {
    this.actor = actor;
    this.creates = [];        // pending feature/resource item data (with _id)
    this.grants = new Map();  // ownerId -> Map(level -> [{id, uuid}])
    this.scaleNeeds = new Map(); // ownerId -> [{identifier, advData}]
    this.improves = [];       // [{target, row, html, effects}]
    this.links = [];          // [{item, ownerId, level}]
    this.plans = [];
    this._owners = new Map(); // ownerId -> { item, kind, identifier, className, aliases, scales:[adv] }
    this.enriched = 0;
  }

  get F() { return CMancerFeatures; }

  _owner(item, kind, extra = {}) {
    if (!item) return null;
    if (!this._owners.has(item.id)) {
      this._owners.set(item.id, { item, kind, identifier: item.system?.identifier || this.F.formatIdentifier(item.name), ...extra });
    }
    return this._owners.get(item.id);
  }

  _grant(ownerId, level, id, uuid = null) {
    if (!this.grants.has(ownerId)) this.grants.set(ownerId, new Map());
    const byLvl = this.grants.get(ownerId);
    if (!byLvl.has(level)) byLvl.set(level, []);
    byLvl.get(level).push({ id, uuid });
  }

  _flagFeature(obj, owner, level, { key, keys, kind }) {
    obj.flags = obj.flags ?? {};
    obj.flags[this.F.MODULE_ID] = {
      ...(obj.flags[this.F.MODULE_ID] ?? {}),
      feature: { kind, owner: owner.featureOwnerName ?? owner.item.name, level, key, keys: keys ?? [key] }
    };
  }

  /** Pending + existing feature items a consumption target may point at. */
  _allFeats() {
    return [...this.creates.map(o => ({ id: o._id, name: o.name, pending: true })),
            ...this.actor.items.filter(i => i.type === "feat").map(i => ({ id: i.id, name: i.name }))];
  }

  // ── Class / subclass ──────────────────────────────────────────────────────

  /**
   * Grant class (and optionally subclass) features for levels (from, to].
   * cls: { item, name, source, blob? } ; sub: { item, flags, from } | null
   */
  async addClassRange({ cls, from, to, sub = null }) {
    const F = this.F;
    const blob = cls.blob ?? await F.classBlob(cls.name);
    if (!blob || !cls.item) return [];
    const side = await F.classSide();
    const clsOwner = this._owner(cls.item, "class", { className: cls.name });
    clsOwner.featureOwnerName = cls.name;
    const srd = await F.srdClass(cls.item.system?.identifier, cls.source);
    clsOwner.srd = srd;
    clsOwner.sideAdv = (side.class ?? []).find(c => c.name === cls.name &&
      (c.source ?? "PHB").toUpperCase() === String(cls.source ?? "PHB").toUpperCase())?.advancement ?? [];

    const existing = F.existingFeatures(this.actor, {
      className: cls.name, subclassName: sub?.item?.name ?? null,
      ownerIds: [cls.item.id, sub?.item?.id].filter(Boolean)
    });

    const plans = F.plan(F.classRows(blob, cls.name, cls.source), { from, to, side, srd, existing });

    let subPlans = [];
    let subOwner = null;
    if (sub?.item && sub.flags) {
      subOwner = this._owner(sub.item, "subclass", { className: cls.name });
      subOwner.featureOwnerName = sub.item.name;
      const srdSub = await F.srdSubclass({
        classIdentifier: cls.item.system?.identifier, name: sub.item.name,
        identifier: sub.item.system?.identifier, shortName: sub.flags.shortName, source: sub.flags.source
      });
      subOwner.srd = srdSub;
      subOwner.aliases = [srdSub?.identifier, F.formatIdentifier(F.stripLabel(sub.item.name)),
                          F.formatIdentifier(sub.flags.shortName)].filter(Boolean);
      subOwner.sideAdv = (side.subclass ?? []).find(s => s.className === cls.name &&
        s.shortName === sub.flags.shortName &&
        (s.source ?? "").toUpperCase() === String(sub.flags.source ?? "").toUpperCase())?.advancement ?? [];
      subPlans = F.plan(F.subclassRows(blob, cls.name, sub.flags, sub.item.name),
                        { from: sub.from ?? from, to, side, srd: srdSub, existing });
    }

    const all = [...plans.map(p => ({ p, owner: clsOwner })), ...subPlans.map(p => ({ p, owner: subOwner }))]
      .sort((a, b) => a.p.level - b.p.level);
    for (const { p, owner } of all) {
      if (p.action === "new") await this._buildClassFeature(p, owner, clsOwner, blob);
      else if (p.action === "improve") this._improve(p, blob, clsOwner);
    }
    this.plans.push(...plans, ...subPlans);
    return [...plans, ...subPlans];
  }

  async _buildClassFeature(p, owner, clsOwner, blob) {
    const F = this.F;
    const row = p.row;
    const year = F.yearOf(row.classSource);
    const render = entries => F.renderEntries(entries, { blob });
    const html = render(row.entries ?? []);
    const reqName = owner.kind === "subclass" ? F.stripLabel(owner.item.name) : clsOwner.className;
    let obj = null;

    if (p.srdGrant) {
      obj = await F.srdItemData(p.srdGrant.uuid);
      if (obj) {
        obj.name = row.name;
        obj.system.description = { ...(obj.system.description ?? {}), value: html };
        obj.system.requirements = `${reqName} ${p.level}`;
        obj.system.source = { ...(obj.system.source ?? {}), book: row.source ?? obj.system.source?.book ?? "",
                              page: String(row.page ?? ""), rules: year };
        // 2014: Plutonium layered its side-data over the SRD 5.1 items (same authoring
        // assumption). 2024 SRD 5.2 items are usually complete — full side-data would
        // duplicate Rage effects — but we still pull nested resource pools
        // (Font of Magic → Sorcery Points, Monk's Focus → Focus Points).
        if (p.side) {
          if (year === "2014") {
            F.applySide(obj, p.side, { render, keepSrdEffects: true, onSrd: true, session: this,
                                       ownerCtx: { owner, level: p.level, clsOwner } });
          } else {
            this._applyResourceSideOnly(obj, p.side, { render, owner, level: p.level, clsOwner });
          }
        }
        // SRD subclass formulas use the SRD identifier (life-domain); ours may differ (life)
        if (owner.kind === "subclass") obj = F.rewriteScale(obj, owner.aliases ?? [], owner.identifier);
        this._autoUnarmoredDefense(obj, clsOwner.className);
      }
    }

    if (!obj) {
      const text = F.entriesText(row.entries ?? []);
      obj = {
        name: row.name, type: "feat",
        system: {
          description: { value: html },
          type: { value: "class", subtype: F._guessSubtype(row.name, row.consumes?.name) },
          requirements: `${reqName} ${p.level}`,
          source: { book: row.source ?? "", page: String(row.page ?? ""), rules: year }
        }
      };
      // A feature whose pool lives on a separate resource item (Psionic Power -> Psionic
      // Energy Die) must not also get a text-parsed use count of its own.
      const uses = p.side?.entryData?.resources?.length ? null : F.parseUses(text);
      if (uses) obj.system.uses = uses;
      if (p.side) F.applySide(obj, p.side, { render, keepSrdEffects: false, session: this, ownerCtx: { owner, level: p.level, clsOwner } });
      // Parsed uses that nothing can spend (the side activities carry their own limits)
      // would just be a dead counter on the sheet.
      if (uses && !p.side?.system?.uses && !p.side?.system?.["uses.max"] && p.side?.activities?.length &&
          !Object.values(obj.system.activities ?? {}).some(a => (a.consumption?.targets ?? [])
            .some(t => t?.type === "itemUses" && !t.target))) {
        delete obj.system.uses;
      }
      this._ensureUsable(obj, text, row.consumes);
      if (owner.kind === "subclass") obj = F.rewriteScale(obj, owner.aliases ?? [], owner.identifier);
      this._autoUnarmoredDefense(obj, clsOwner.className);
    }

    const uuid = p.srdGrant ? (obj._stats?.compendiumSource ?? p.srdGrant.uuid) : null;
    this._finishNew(obj, owner, p.level, { key: p.key, uuid, kind: owner.kind });
    p.pending = obj;
  }

  /** A limited-use or resource-spending feature needs an activity to be usable. */
  _ensureUsable(obj, text, consumes) {
    const acts = obj.system.activities;
    if (acts && Object.keys(acts).length) {
      if (consumes?.name) {
        // 5etools `consumes` (Channel Divinity options, Ki features…): every activity that
        // doesn't already spend something spends the named resource.
        for (const a of Object.values(acts)) {
          a.consumption = a.consumption ?? {};
          const targets = a.consumption.targets = a.consumption.targets ?? [];
          const own = targets.filter(t => t?.type === "itemUses" && !t.target);
          const spends = targets.some(t => t?.type === "activityUses" || (t?.type === "itemUses" && t.target));
          const marker = () => ({ __cm: "consumes", name: consumes.name });
          if (!obj.system.uses?.max && own.length) {
            own.forEach(t => { t.target = marker(); t.value = String(consumes.amount ?? t.value ?? 1); });
          } else if (!spends && !own.length) {
            targets.push({ type: "itemUses", target: marker(), value: String(consumes.amount ?? 1) });
          }
        }
      }
      return;
    }
    const hasUses = !!obj.system.uses?.max;
    if (!hasUses && !consumes?.name) return;
    const id = "dnd5eactivity000";
    obj.system.activities = {
      [id]: {
        _id: id, type: "utility",
        activation: { type: this.F._guessActivation(text) },
        consumption: { targets: [hasUses
          ? { type: "itemUses", target: "", value: "1" }
          : { type: "itemUses", target: { __cm: "consumes", name: consumes.name }, value: String(consumes.amount ?? 1) }] }
      }
    };
  }

  /** Plutonium parity: Unarmored Defense with no effect gets the AC-formula override. */
  _autoUnarmoredDefense(obj, className) {
    if (!/^unarmored defen[sc]e/i.test(obj.name) || (obj.effects ?? []).length) return;
    const calc = /monk/i.test(className) ? "unarmoredMonk" : /barbarian/i.test(className) ? "unarmoredBarb" : null;
    if (!calc) return;
    obj.effects = [{ _id: foundry.utils.randomID(), name: obj.name, img: "icons/svg/shield.svg", transfer: true, disabled: false,
                     changes: [{ key: "system.attributes.ac.calc", mode: 5, value: calc, priority: null }],
                     flags: { [this.F.MODULE_ID]: { side: true } } }];
  }

  _finishNew(obj, owner, level, { key, uuid, kind }) {
    obj._id = foundry.utils.randomID();
    obj.type = obj.type ?? "feat";
    obj.flags = obj.flags ?? {};
    obj.flags.dnd5e = { ...(obj.flags.dnd5e ?? {}) };
    // dnd5e's ItemGrant restore rebuilds value.added from flags.dnd5e.sourceId; a feature
    // with no compendium source points at itself so a native "modify choices" keeps it.
    obj.flags.dnd5e.sourceId = uuid ?? `Actor.${this.actor.id}.Item.${obj._id}`;
    this._flagFeature(obj, owner, level, { key, kind });
    obj.__owner = owner.item.id;
    obj.__level = level;
    this.creates.push(obj);
    this._grant(owner.item.id, level, obj._id, uuid);
  }

  _improve(p, blob, clsOwner) {
    const html = this.F.renderEntries(p.row.entries ?? [], { blob });
    this.improves.push({ target: p.target, row: p.row, level: p.level, html,
                         side: p.side && !p.side.isIgnored ? p.side : null, clsOwner });
  }

  /**
   * 2024 path: keep SRD effects/activities intact, but still spawn nested resource
   * pools / sub-items that the SRD ItemGrant chain would have created (and that we
   * strip in srdItemData).
   */
  _applyResourceSideOnly(obj, side, { render, owner, level, clsOwner }) {
    if (!side) return;
    const ownerCtx = { owner, level, clsOwner };
    const nested = (side.entryData?.resources?.length || side.subEntities?.classFeature?.length);
    for (const res of (side.entryData?.resources ?? [])) this._addResource(res, { ...ownerCtx, parentName: obj.name });
    for (const it of (side.subEntities?.item ?? [])) this._addSubItem(it, ownerCtx, render);
    for (const cf of (side.subEntities?.classFeature ?? [])) {
      this._addNestedClassFeature(cf, { ...ownerCtx, parentName: obj.name }, render);
    }
    // Nested pool owns the counter — clear SRD uses on Font of Magic / Monk's Focus.
    if (nested && obj.system?.uses) {
      obj.system.uses.max = "";
      obj.system.uses.recovery = [];
    } else {
      // If the parent itself carries a non-blank uses.max in side data and the SRD item
      // has none, copy it (Wild Shape / Channel Divinity style).
      const max = side.system?.["uses.max"] ?? side.system?.uses?.max;
      if (max !== undefined && max !== null && max !== "" && !obj.system?.uses?.max) {
        CMancerFeatures.applySide(obj, { system: side.system, activities: side.activities },
          { render, keepSrdEffects: true, onSrd: true });
      }
    }
  }

  /** Font of Magic.subEntities.classFeature → a real resource feat (Sorcery Points). */
  _addNestedClassFeature(cf, { owner, level, clsOwner, parentName }, render) {
    const name = String(cf?.name ?? "").trim();
    if (!name) return;
    if (this._allFeats().some(f => f.name.toLowerCase() === name.toLowerCase())) return;
    if (this.creates.some(c => c.name.toLowerCase() === name.toLowerCase())) return;
    const F = this.F;
    const year = F.yearOf(cf.classSource ?? cf.source);
    const html = render?.(cf.entries ?? []) ?? F.renderEntries(cf.entries ?? []);
    const reqName = owner.kind === "subclass" ? F.stripLabel(owner.item.name) : (clsOwner?.className ?? owner.item.name);
    let obj = {
      name, type: "feat",
      system: {
        description: { value: html },
        type: { value: "class", subtype: F._guessSubtype(name) },
        requirements: `${reqName} ${level}`,
        source: { book: cf.source ?? "", page: String(cf.page ?? ""), rules: year }
      }
    };
    const side = {
      system: cf.foundrySystem ?? cf.system,
      activities: cf.foundryActivities ?? cf.activities,
      effects: cf.effects,
      img: cf.img,
      entryData: cf.entryData,
      subEntities: cf.subEntities
    };
    if (side.system || side.activities || side.effects || side.entryData || side.img) {
      F.applySide(obj, side, { render, keepSrdEffects: false, session: this,
                               ownerCtx: { owner, level, clsOwner, parentName } });
    }
    if (parentName) (this._resourceOf ??= new Map()).set(parentName.toLowerCase(), name.toLowerCase());
    this._ensureUsable(obj, F.entriesText(cf.entries ?? []), cf.consumes);
    this._finishNew(obj, owner, level, { key: F.normName(name), uuid: null, kind: owner.kind });
  }

  /** entryData.resources (e.g. Battle Master "Superiority Die" pool) -> its own feat. */
  _addResource(res, { owner, level, clsOwner, parentName }) {
    const name = String(res.name ?? "").trim();
    if (!name) return;
    const lower = name.toLowerCase();
    // uid targets name the PARENT feature ("Psionic Power|…"); the pool is this item
    if (parentName) (this._resourceOf ??= new Map()).set(parentName.toLowerCase(), lower);
    if (this._allFeats().some(f => f.name.toLowerCase() === lower)) return;
    const clsId = clsOwner?.identifier ?? "";
    const fix = v => String(v ?? "").replace(/\bPB\b/g, "@prof").replace(/<\$level\$>/g, `@classes.${clsId}.levels`);
    const period = { restShort: "sr", restLong: "lr", dawn: "dawn", dusk: "dusk", midnight: "day" }[res.recharge] ?? "lr";
    const isDice = res.type === "dicePool";
    const obj = {
      name, type: "feat",
      img: isDice ? "icons/sundries/gaming/dice-runed-brown.webp" : undefined,
      system: {
        description: { value: `<p>Resource pool for ${this.F._esc(owner.item.name)}.</p>` },
        type: { value: "class", subtype: "" },
        requirements: `${this.F.stripLabel(owner.item.name)} ${level}`,
        uses: { max: fix(res.count), spent: 0, recovery: [{ period, type: "recoverAll" }] },
        activities: { dnd5eactivity000: {
          _id: "dnd5eactivity000", type: "utility", activation: { type: "special" },
          consumption: { targets: [{ type: "itemUses", target: "", value: "1" }] },
          roll: isDice ? { formula: `(${fix(res.number ?? 1)})d(${fix(res.faces ?? 6)})`, name } : { formula: "", name: "" }
        } }
      }
    };
    if (!obj.img) delete obj.img;
    this._finishNew(obj, owner, level, { key: this.F.normName(name), uuid: null, kind: owner.kind });
  }

  /** subEntities.item (Monk "Unarmed Strike (Monk)" etc.) -> an equipped weapon. */
  _addSubItem(it, { owner, level }, render) {
    if (!it?.name || this.actor.items.some(i => i.name === it.name && i.type === "weapon")) return;
    const cat = String(it.weaponCategory ?? "simple").toLowerCase().startsWith("martial") ? "martial" : "simple";
    const range = String(it.type ?? "M").toUpperCase().startsWith("R") ? "R" : "M";
    // 5etools weapon stats -> dnd5e (foundrySystem, merged after, still wins)
    const DMG = { A: "acid", B: "bludgeoning", C: "cold", F: "fire", O: "force", L: "lightning", N: "necrotic",
                  P: "piercing", I: "poison", Y: "psychic", R: "radiant", S: "slashing", T: "thunder" };
    const base = {
      description: { value: render(it.entries ?? []) },
      type: { value: `${cat}${range}` },
      equipped: true, proficient: 1
    };
    const dm = String(it.dmg1 ?? "").match(/^(\d+)d(\d+)$/);
    if (dm) base.damage = { base: { number: Number(dm[1]), denomination: Number(dm[2]), types: DMG[it.dmgType] ? [DMG[it.dmgType]] : [] } };
    const rg = String(it.range ?? "").match(/^(\d+)(?:\/(\d+))?$/);
    if (rg) base.range = { value: Number(rg[1]), long: rg[2] ? Number(rg[2]) : null, units: "ft" };
    const obj = {
      name: it.name, type: "weapon",
      system: foundry.utils.mergeObject(base, foundry.utils.expandObject(foundry.utils.deepClone(it.foundrySystem ?? {})), { inplace: false })
    };
    if (it.foundryActivities?.length) obj.system.activities = this.F._convertActivities(it.foundryActivities, new Map(), render);
    obj._id = foundry.utils.randomID();
    obj.flags = { dnd5e: { sourceId: `Actor.${this.actor.id}.Item.${obj._id}` },
                  [this.F.MODULE_ID]: { feature: { kind: "subEntity", owner: owner.item.name, level, key: this.F.normName(it.name) } } };
    obj.__owner = owner.item.id;
    obj.__level = level;
    this.creates.push(obj);
    this._grant(owner.item.id, level, obj._id, null);
  }

  // ── Race / background / custom ────────────────────────────────────────────

  /**
   * race: { item, name, source, kind } ; traits: [{ name, entries }] (named race entries)
   */
  async addRaceTraits({ race, traits }) {
    const F = this.F;
    if (!race?.item) return;
    const owner = this._owner(race.item, "race");
    owner.featureOwnerName = race.item.name;
    const srd = await F.srdSpecies(race.name ?? race.item.name, race.source);
    owner.srd = srd;
    const rside = await F.raceSide();
    const kind = String(race.kind ?? "").trim();
    const fullName = race.name ?? race.item.name;
    const base = F.stripLabel(fullName);
    // FTD dragonborn: doc "Dragonborn (Chromatic)" + kind "Black" -> side row
    // "Dragonborn (Chromatic; Black)"
    const variant = String(fullName).match(/\(([^()]*)\)\s*$/)?.[1]?.trim() ?? "";
    const raceNames = [variant && kind ? `${base} (${variant}; ${kind})` : null, fullName,
                       kind ? `${base} (${kind})` : null, base].filter(Boolean);
    const src = String(race.source ?? "").toUpperCase();
    const sideRace = raceNames.map(n => (rside.race ?? []).find(r => r.name === n &&
      String(r.source ?? "").toUpperCase() === src)).find(Boolean);
    owner.sideAdv = sideRace?.advancement ?? [];
    owner.aliases = [srd?.identifier, ...raceNames.map(n => F.formatIdentifier(n))].filter(Boolean);
    const dmgType = F.DRAGON_DAMAGE[kind.toLowerCase()] ?? null;

    for (const t of traits) {
      const html = F.renderEntries(t.entries ?? []);
      const text = F.entriesText(t.entries ?? []);
      let obj = null;
      let grant = srd ? F.srdMatch(srd, t.name, 0) : null;
      if (!grant && srd && kind) grant = F.srdMatch(srd, `${t.name} - ${kind}`, 0) ?? F.srdMatch(srd, `${t.name} (${kind})`, 0);
      if (grant) {
        obj = await F.srdItemData(grant.uuid);
        if (obj) {
          obj.name = t.name;
          obj.system.description = { ...(obj.system.description ?? {}), value: html };
          obj.system.requirements = race.item.name;
          if (dmgType) this._filterDamageType(obj, dmgType);
          // SRD trait with no mechanics of its own (2024 Goliath Giant Ancestry — its
          // uses sit on the ItemChoice options): fall back to the text parser.
          if (!obj.system?.uses?.max && !Object.keys(obj.system?.activities ?? {}).length) {
            const uses = F.parseUses(text);
            if (uses) { obj.system.uses = uses; this._ensureUsable(obj, text, null); }
          }
        }
      }
      if (!obj) {
        obj = { name: t.name, type: "feat",
                system: { description: { value: html }, type: { value: "race", subtype: "" },
                          requirements: race.item.name } };
        const uses = F.parseUses(text);
        if (uses) obj.system.uses = uses;
        const inner = n => String(n ?? "").match(/\(([^()]*)\)\s*$/)?.[1] ?? "";
        const sr = raceNames.map(n => (rside.raceFeature ?? []).find(r => r.name === t.name && r.raceName === n &&
          String(r.raceSource ?? "").toUpperCase() === src)).find(Boolean)
          // Looser: same base race, and the row's variant/kind label agrees with ours
          ?? (rside.raceFeature ?? []).find(r => (variant || kind) && r.name === t.name && F.stripLabel(r.raceName) === base &&
               String(r.raceSource ?? "").toUpperCase() === src &&
               (!variant || inner(r.raceName).startsWith(`${variant};`) || inner(r.raceName) === variant) &&
               (!kind || inner(r.raceName).split(";").pop().trim() === kind));
        if (sr) F.applySide(obj, this._derefRaceSide(rside, sr), { render: e => F.renderEntries(e), keepSrdEffects: false });
        this._ensureUsable(obj, text, null);
      }
      obj = F.rewriteScale(obj, owner.aliases, owner.identifier);
      this._finishNew(obj, owner, 0, { key: F.normName(t.name), uuid: grant?.uuid ?? null, kind: "race" });
    }
  }

  _derefRaceSide(rside, row) {
    if (!row?._copy) return row;
    const p = (rside.raceFeature ?? []).find(r => r.name === row._copy.name && r.raceName === row._copy.raceName &&
      r.raceSource === row._copy.raceSource);
    return p ? { ...p, ...row, _copy: undefined } : row;
  }

  _filterDamageType(obj, type) {
    for (const a of Object.values(obj.system?.activities ?? {})) {
      for (const part of (a.damage?.parts ?? [])) {
        if (Array.isArray(part.types) && part.types.length > 1 && part.types.includes(type)) part.types = [type];
      }
    }
  }

  /** Simple description-only features (background "Feature: X", custom rows). */
  addSimple({ owner: item, kind, name, html, level = 0 }) {
    if (!item || !name) return;
    const owner = this._owner(item, kind);
    owner.featureOwnerName = item.name;
    const obj = { name, type: "feat",
                  system: { description: { value: html ?? "" }, type: { value: kind === "subclass" ? "class" : kind, subtype: "" },
                            requirements: kind === "class" ? `${item.name} ${level}` : item.name } };
    const uses = this.F.parseUses(this.F.htmlText(html));
    if (uses) { obj.system.uses = uses; this._ensureUsable(obj, this.F.htmlText(html), null); }
    this._finishNew(obj, owner, level, { key: this.F.normName(name), uuid: null, kind });
  }

  /** Attach an already-created item (origin feat, ASI feat) to an owner at a level. */
  link(item, ownerItem, kind, level) {
    if (!item || !ownerItem) return;
    this._owner(ownerItem, kind);
    this.links.push({ item, ownerId: ownerItem.id, level });
    this._grant(ownerItem.id, level, item.id, item._stats?.compendiumSource ?? item.flags?.dnd5e?.sourceId ?? null);
  }

  // ── Legacy repair ─────────────────────────────────────────────────────────

  /** Link (and, when bare, enrich) features from pre-fix builds. Returns count linked. */
  async adoptLegacy() {
    const F = this.F;
    const actor = this.actor;
    const linkedIds = new Set();
    for (const i of actor.items) {
      for (const a of Object.values(i._source?.system?.advancement ?? {})) {
        if (a?.type === "ItemGrant") Object.keys(a.value?.added ?? {}).forEach(id => linkedIds.add(id));
      }
    }
    const classes = actor.items.filter(i => i.type === "class");
    const subs = actor.items.filter(i => i.type === "subclass");
    const race = actor.items.find(i => i.type === "race" || i.type === "species");
    const bg = actor.items.find(i => i.type === "background");
    const side = await F.classSide();
    let count = 0;
    const seen = new Map(); // ownerId -> Set(normKey) — later duplicates are just linked

    const legacy = actor.items.filter(i => i.type === "feat" && !linkedIds.has(i.id) &&
      !i.flags?.dnd5e?.advancementOrigin && !i.flags?.dnd5e?.advancementRoot &&
      ["class", "race", "background"].includes(i.system?.type?.value))
      .sort((a, b) => (parseInt(a.system?.requirements?.match(/(\d+)\s*$/)?.[1] ?? "0")) -
                      (parseInt(b.system?.requirements?.match(/(\d+)\s*$/)?.[1] ?? "0")));

    for (const item of legacy) {
      const tv = item.system.type.value;
      const req = String(item.system?.requirements ?? "").trim();
      const lvl = parseInt(req.match(/(\d+)\s*$/)?.[1] ?? "0");
      const reqName = F.stripLabel(req.replace(/\s+\d+\s*$/, "")).toLowerCase();
      let owner = null, kind = tv, level = 0, cls = null;
      if (tv === "class") {
        cls = classes.find(c => c.name.toLowerCase() === reqName);
        const sc = subs.find(s => F.stripLabel(s.name).toLowerCase() === reqName);
        if (cls) { owner = cls; kind = "class"; level = Math.max(1, lvl || 1); }
        else if (sc) {
          owner = sc; kind = "subclass"; level = Math.max(1, lvl || 1);
          cls = classes.find(c => c.system?.identifier === sc.system?.classIdentifier) ?? null;
        }
      } else if (tv === "race" && race) { owner = race; level = 0; }
      else if (tv === "background" && bg) { owner = bg; level = 0; }
      if (!owner) continue;

      const key = F.normName(item.name);
      const bucket = seen.get(owner.id) ?? new Set();
      seen.set(owner.id, bucket);
      const dup = bucket.has(key);
      bucket.add(key);
      this.link(item, owner, kind, level);
      count++;

      const bare = !item.system?.uses?.max && !(item.system?.activities?.size ?? Object.keys(item.system?.activities ?? {}).length);
      if (dup || !bare) continue;
      try {
        const obj = await this._legacyMechanics(item, { owner, kind, level, cls, side });
        if (obj) { this.links[this.links.length - 1].enrich = obj; this.enriched++; }
      } catch (e) { console.warn(`character-mancer | repair: mechanics for "${item.name}" failed:`, e); }
    }
    return count;
  }

  async _legacyMechanics(item, { owner, kind, level, cls, side }) {
    const F = this.F;
    const text = F.htmlText(item.system?.description?.value);
    let obj = null;
    if (kind === "class" || kind === "subclass") {
      const clsItem = cls;
      if (!clsItem) return null;
      const source = String(clsItem.flags?.plutonium?.source ?? "PHB").toUpperCase();
      const blob = await F.classBlob(clsItem.name);
      let srd = null, row = null;
      if (kind === "class") {
        srd = await F.srdClass(clsItem.system?.identifier, source);
        row = F.classRows(blob, clsItem.name, source).find(r => r.level === level && F.normName(r.name) === F.normName(item.name));
      } else {
        const flags = owner.flags?.[F.MODULE_ID];
        srd = flags ? await F.srdSubclass({ classIdentifier: clsItem.system?.identifier, name: owner.name,
          identifier: owner.system?.identifier, shortName: flags.shortName, source: flags.source }) : null;
        row = flags ? F.subclassRows(blob, clsItem.name, flags, owner.name)
          .find(r => r.level === level && F.normName(r.name) === F.normName(item.name)) : null;
      }
      const grant = F.srdMatch(srd, item.name, level);
      const year = F.yearOf(row?.row?.classSource ?? source);
      const render = e => F.renderEntries(e, { blob });
      // Resource pools (Superiority Die, Psionic Energy Die) come along for repaired builds too
      const ownerCtx = { owner: this._owner(owner, kind), level, clsOwner: this._owner(clsItem, "class") };
      if (grant) {
        obj = await F.srdItemData(grant.uuid);
        const sd = row ? F.sideClassFeature(side, row.row) : null;
        if (obj && year === "2014" && sd) F.applySide(obj, sd, { render, onSrd: true, session: this, ownerCtx });
        if (obj) obj.flags = { dnd5e: { sourceId: obj._stats?.compendiumSource ?? grant.uuid } };
      } else {
        obj = { name: item.name, img: item.img, system: {}, effects: [] };
        const sd = row ? F.sideClassFeature(side, row.row) : null;
        const uses = sd?.entryData?.resources?.length ? null : F.parseUses(row ? F.entriesText(row.row.entries) : text);
        if (uses) obj.system.uses = uses;
        if (sd && !sd.isIgnored) F.applySide(obj, sd, { render, keepSrdEffects: false, session: this, ownerCtx });
        this._ensureUsable(obj, text, row?.row?.consumes);
      }
    } else if (kind === "race") {
      const src = String(owner.flags?.plutonium?.source ?? "").toUpperCase();
      const srd = await F.srdSpecies(owner.name, src);
      const grant = F.srdMatch(srd, item.name, 0);
      if (grant) {
        obj = await F.srdItemData(grant.uuid);
        if (obj) obj.flags = { dnd5e: { sourceId: obj._stats?.compendiumSource ?? grant.uuid } };
        if (obj && !obj.system?.uses?.max && !Object.keys(obj.system?.activities ?? {}).length) {
          const uses = F.parseUses(text);
          if (uses) { obj.system.uses = uses; this._ensureUsable(obj, text, null); }
        }
      } else {
        obj = { name: item.name, system: {}, effects: [] };
        const uses = F.parseUses(text);
        if (uses) obj.system.uses = uses;
        this._ensureUsable(obj, text, null);
      }
    }
    if (!obj) return null;
    const has = !!obj.system?.uses?.max || Object.keys(obj.system?.activities ?? {}).length || (obj.effects ?? []).length;
    return has ? obj : null;
  }

  // ── Commit ────────────────────────────────────────────────────────────────

  async _resolveRef(ref) {
    const m = String(ref ?? "").match(/^@(spell|creature)\[([^\]|]+)(?:\|([^\]]+))?\]$/i);
    if (!m) return null;
    const [, kind, name, src] = m;
    const key = `ref:${kind}:${name}:${src ?? ""}`.toLowerCase();
    if (this.F._cache.has(key)) return this.F._cache.get(key);
    const docType = kind.toLowerCase() === "spell" ? "Item" : "Actor";
    const is24 = String(src ?? "").toUpperCase().startsWith("X");
    const find = async want => {
      let best = null;
      for (const pack of game.packs) {
        if (pack.metadata.type !== docType) continue;
        let idx;
        try { idx = await pack.getIndex(); } catch (e) { continue; }
        const hit = idx.find(e => e.name?.toLowerCase() === want && (docType === "Actor" || e.type === "spell"));
        if (!hit) continue;
        const uuid = `Compendium.${pack.collection}.${docType}.${hit._id}`;
        if (/24/.test(pack.collection) === is24) return uuid;
        best = best ?? uuid;
      }
      return best;
    };
    const want = name.trim().toLowerCase();
    // "bestial spirit (air)" -> the pack's single "Bestial Spirit" statblock
    const best = await find(want) ?? (/\(.*\)\s*$/.test(want) ? await find(want.replace(/\s*\([^)]*\)\s*$/, "")) : null);
    this.F._cache.set(key, best);
    return best;
  }

  /** Resolve {__cm} markers left by side-data conversion. */
  async _resolveMarkers(obj) {
    const acts = obj.system?.activities ?? {};
    const feats = this._allFeats().filter(f => f.id !== obj._id);
    const byName = names => {
      for (const n of names) {
        const hit = feats.find(f => f.name.toLowerCase() === n);
        if (hit) return hit.id;
      }
      return null;
    };
    // Compendium sources present on the sheet or in this batch (for uuid consumption targets)
    const sources = new Set([
      ...this.creates.flatMap(o => [o._stats?.compendiumSource, o.flags?.dnd5e?.sourceId]),
      ...this.actor.items.map(i => i._stats?.compendiumSource ?? i.flags?.dnd5e?.sourceId)
    ].filter(Boolean).map(u => this.F._normUuid(u)));
    for (const [aid, a] of Object.entries(acts)) {
      const targets = a.consumption?.targets ?? [];
      for (let i = targets.length - 1; i >= 0; i--) {
        const t = targets[i];
        if (typeof t?.target === "string" && t.target.startsWith("Compendium.") &&
            ["itemUses", "material"].includes(t.type) && !sources.has(this.F._normUuid(t.target))) {
          // An SRD 5.1 subclass feature on a 2024 class points at the 5.1 Ki item, which
          // isn't here; dnd5e also resolves an IDENTIFIER target ("monks-focus" = both
          // years' pool), so repoint it at the target item's identifier.
          const doc = await this.F._uuidDoc(t.target);
          if (doc?.system?.identifier) t.target = doc.system.identifier;
          continue;
        }
        if (!t?.target || typeof t.target !== "object") continue;
        let id = null;
        if (t.target.__cm === "consumes") {
          const n = String(t.target.name).toLowerCase();
          id = byName([...(this.F.CONSUME_ALIASES[n] ?? []), n, `${n}s`, n.replace(/y$/, "ies"), n.replace(/ie$/, "ice")]);
        } else if (t.target.__cm === "uid") {
          const n = String(t.target.uid).split("|")[0].toLowerCase();
          // The uid names the parent feature; its pool (if it made one) is the resource item
          const pool = this._resourceOf?.get(n);
          id = (pool ? byName([pool, ...(this.F.CONSUME_ALIASES[pool] ?? []), `${pool}s`, pool.replace(/ie$/, "ice")]) : null) ?? byName([n]);
        }
        if (id) t.target = id;
        else targets.splice(i, 1);
      }
      if (a.type === "cast" && a.spell?.uuid && typeof a.spell.uuid === "object") {
        const uuid = await this._resolveRef(a.spell.uuid.ref);
        if (uuid) a.spell.uuid = uuid; else delete acts[aid];
      }
      if (a.type === "summon" && Array.isArray(a.profiles)) {
        // Unresolvable creatures are dropped; an empty summon stays (the player can drop a
        // statblock in) so the feature's limited uses still have an activity to spend them.
        for (const p of a.profiles) if (p.uuid && typeof p.uuid === "object") p.uuid = await this._resolveRef(p.uuid.ref);
        a.profiles = a.profiles.filter(p => p.uuid !== null);
      }
    }
  }

  /** ScaleValues the created formulas reference but the owners lack — plus every
   *  class/subclass ScaleValue from side-data (sorcery-points, focus, rages, …) so
   *  resource pools still scale on level-up even if a formula typo delayed the ref. */
  _collectScaleNeeds() {
    const needs = new Map(); // ownerId -> Map(identifier -> adv)
    const ownerHas = (o) => {
      const src = this.F.advObject(o.item._source?.system?.advancement);
      return new Set(Object.values(src).filter(a => a.type === "ScaleValue").map(a => this.F.scaleId(a).toLowerCase()));
    };
    const add = (o, adv) => {
      const w = this.F.scaleId(adv).toLowerCase();
      if (!w || ownerHas(o).has(w)) return;
      if (needs.get(o.item.id)?.has(w)) return;
      if (!needs.has(o.item.id)) needs.set(o.item.id, new Map());
      needs.get(o.item.id).set(w, adv);
    };
    const refs = new Set();
    for (const obj of this.creates) this.F.scaleRefs(obj).forEach(r => refs.add(r));
    for (const l of this.links) if (l.enrich) this.F.scaleRefs(l.enrich).forEach(r => refs.add(r));
    for (const o of this._owners.values()) {
      const have = ownerHas(o);
      const pool = [...(o.srd?.scales ?? []), ...(o.sideAdv ?? []).filter(a => a.type === "ScaleValue")];
      const wanted = [...refs].filter(r => r.startsWith(`${o.identifier.toLowerCase()}.`)).map(r => r.split(".")[1]);
      for (const w of wanted) {
        if (have.has(w)) continue;
        const adv = pool.find(a => this.F.scaleId(a).toLowerCase() === w);
        if (adv) add(o, adv);
      }
      // Always install side-data ScaleValues for class/subclass owners (resource tables).
      if (o.kind === "class" || o.kind === "subclass") {
        for (const a of (o.sideAdv ?? []).filter(x => x.type === "ScaleValue")) add(o, a);
      }
    }
    return needs;
  }

  /** Spending uses that don't exist makes dnd5e refuse the whole activity ("no uses
   *  available"): drop self item-use costs from an item without a use pool, and
   *  activity-use costs from an activity without one (side-data leaves a few such). */
  _sanitizeConsumption(obj) {
    const hasItemUses = !!obj.system?.uses?.max;
    for (const a of Object.values(obj.system?.activities ?? {})) {
      const targets = a.consumption?.targets;
      if (!Array.isArray(targets)) continue;
      a.consumption.targets = targets.filter(t =>
        !(t?.type === "itemUses" && !t.target && !hasItemUses) &&
        !(t?.type === "activityUses" && !a.uses?.max));
    }
  }

  /** Repoint @scale.<owner>.<key> refs whose key only differs by a trailing "s" from a
   *  scale the owner really has (SRD 5.2 Persistent Rage says `rage`, the scale is `rages`). */
  _fixScaleTypos() {
    const avail = new Map();
    for (const o of this._owners.values()) {
      const keys = new Set(Object.values(this.F.advObject(o.item._source?.system?.advancement))
        .filter(a => a.type === "ScaleValue").map(a => this.F.scaleId(a).toLowerCase()));
      avail.set(String(o.identifier).toLowerCase(), keys);
    }
    for (const obj of this.creates) {
      let changed = false;
      const s = JSON.stringify(obj).replace(/@scale\.([a-z0-9-]+)\.([a-z0-9-]+)/gi, (m, own, key) => {
        const keys = avail.get(own.toLowerCase());
        if (!keys || keys.has(key.toLowerCase())) return m;
        const alt = [`${key}s`, key.replace(/s$/i, "")].find(k => keys.has(k.toLowerCase()));
        if (!alt) return m;
        changed = true;
        return `@scale.${own}.${alt}`;
      });
      if (changed) Object.assign(obj, JSON.parse(s));
    }
  }

  _validated(obj) {
    const clean = foundry.utils.deepClone(obj);
    delete clean.__owner; delete clean.__level;
    try {
      new CONFIG.Item.documentClass(foundry.utils.deepClone(clean));
      return clean;
    } catch (e) {
      console.warn(`character-mancer | feature "${obj.name}" failed validation, creating it description-only:`, e);
      return {
        _id: clean._id, name: clean.name, type: "feat", flags: clean.flags,
        system: { description: clean.system?.description ?? { value: "" },
                  type: clean.system?.type ?? { value: "class", subtype: "" },
                  requirements: clean.system?.requirements ?? "" }
      };
    }
  }

  async commit() {
    const actor = this.actor;
    const out = { created: 0, improved: 0, linked: this.links.length, enriched: this.enriched };

    for (const obj of this.creates) await this._resolveMarkers(obj);
    for (const l of this.links) if (l.enrich) await this._resolveMarkers(l.enrich);
    for (const obj of [...this.creates, ...this.links.map(l => l.enrich).filter(Boolean)]) this._sanitizeConsumption(obj);
    this._fixScaleTypos();

    // 1. Features (keepId: the ids are already baked into the owners' ItemGrants and
    //    the activity -> effect links)
    const payload = this.creates.map(o => this._validated(o));
    const createdIds = new Set();
    if (payload.length) {
      try { await actor.createEmbeddedDocuments("Item", payload, { keepId: true }); }
      catch (e) { console.error("character-mancer | feature batch create threw:", e); }
      for (const p of payload) {
        if (actor.items.get(p._id)) { createdIds.add(p._id); continue; }
        // Last resort: the bare card, never the 5-minute dialog wait
        const bare = { _id: p._id, name: p.name, type: p.type === "weapon" ? "weapon" : "feat", flags: p.flags,
                       system: { description: p.system?.description ?? { value: "" },
                                 ...(p.type === "weapon" ? {} : { type: p.system?.type ?? { value: "class", subtype: "" } }),
                                 requirements: p.system?.requirements ?? "" } };
        try { await actor.createEmbeddedDocuments("Item", [bare], { keepId: true }); } catch (e) { /* logged below */ }
        if (actor.items.get(p._id)) createdIds.add(p._id);
        else console.error(`character-mancer | could not create feature "${p.name}"`);
      }
    }
    out.created = createdIds.size;

    // 2. Owners: ItemGrant per level (merged into an existing grant at that level) +
    //    missing ScaleValues. Written as a whole keyed object ("==" replace) so owners
    //    whose stored advancement is still a legacy array migrate cleanly.
    const scaleNeeds = this._collectScaleNeeds();
    const ownerUpdates = [];
    const grantIds = new Map(); // granted item id -> "<ownerId>.<advId>"
    for (const [ownerId] of this._owners) {
      const byLvl = this.grants.get(ownerId);
      const scales = scaleNeeds.get(ownerId);
      if (!byLvl?.size && !scales?.size) continue;
      const item = actor.items.get(ownerId);
      if (!item) continue;
      const adv = this.F.advObject(item._source?.system?.advancement);
      for (const [level, list] of (byLvl ?? new Map())) {
        const kept = list.filter(g => createdIds.has(g.id) || actor.items.get(g.id));
        if (!kept.length) continue;
        let grant = Object.values(adv).find(a => a.type === "ItemGrant" && (a.level ?? 0) === level &&
                                                a.flags?.[this.F.MODULE_ID]?.grant);
        if (!grant) {
          const id = foundry.utils.randomID();
          grant = adv[id] = {
            _id: id, type: "ItemGrant", level, title: "Features", icon: item.img,
            configuration: { items: [], optional: false },
            value: { added: {} },
            flags: { [this.F.MODULE_ID]: { grant: true } }
          };
        }
        grant.value = grant.value ?? {};
        grant.value.added = grant.value.added ?? {};
        grant.configuration = grant.configuration ?? { items: [], optional: false };
        grant.configuration.items = grant.configuration.items ?? [];
        for (const g of kept) {
          // value.added maps actor item id -> source uuid. Features with no compendium
          // source point at themselves: an absolute uuid keeps dnd5e's restore/reverse
          // flows intact (a relative ".id" breaks prepareData; an empty value is dropped).
          const selfUuid = `Actor.${actor.id}.Item.${g.id}`;
          grant.value.added[g.id] = g.uuid ?? selfUuid;
          if (g.uuid && !grant.configuration.items.some(x => (x?.uuid ?? x) === g.uuid)) {
            grant.configuration.items.push({ uuid: g.uuid, optional: false });
          }
        }
        for (const g of kept) grantIds.set(g.id, `${ownerId}.${grant._id}`);
      }
      for (const [identifier, a] of (scales ?? new Map())) {
        const id = foundry.utils.randomID();
        adv[id] = { ...foundry.utils.deepClone(a), _id: id, configuration: { ...(foundry.utils.deepClone(a.configuration ?? {})), identifier } };
      }
      ownerUpdates.push({ _id: ownerId, "system.==advancement": adv });
    }
    if (ownerUpdates.length) {
      try { await actor.updateEmbeddedDocuments("Item", ownerUpdates); }
      catch (e) { console.error("character-mancer | owner advancement update failed:", e); }
    }

    // 3. Point every granted item at its owner advancement (sheet grouping + level source
    //    for @scale on feature-level ScaleValues). Root = origin, as dnd5e's own
    //    createItemData does for a top-level owner; a subclass root still resolves its
    //    level through item.class (dnd5e advancementLevel / scaleValues).
    const flagUpdates = [];
    for (const [id, origin] of grantIds) {
      const item = actor.items.get(id);
      if (!item) continue;
      const upd = { _id: id, "flags.dnd5e.advancementOrigin": origin, "flags.dnd5e.advancementRoot": origin };
      // ItemGrant restore reads flags.dnd5e.sourceId — linked pre-existing items need one too
      if (!item.flags?.dnd5e?.sourceId) {
        upd["flags.dnd5e.sourceId"] = item._stats?.compendiumSource ?? `Actor.${actor.id}.Item.${id}`;
      }
      const link = this.links.find(l => l.item.id === id);
      if (link?.enrich) {
        const e = link.enrich;
        if (e.system?.uses?.max) upd["system.uses"] = e.system.uses;
        if (Object.keys(e.system?.activities ?? {}).length) upd["system.activities"] = e.system.activities;
        if (e.system?.identifier) upd["system.identifier"] = e.system.identifier;
        if (e.system?.type?.subtype) upd["system.type.subtype"] = e.system.type.subtype;
        const scaleAdv = Object.values(e.system?.advancement ?? {}).filter(a => a.type === "ScaleValue");
        if (scaleAdv.length) upd["system.advancement"] = Object.fromEntries(scaleAdv.map(a => [a._id, a]));
        if (e.flags?.dnd5e?.sourceId) upd["flags.dnd5e.sourceId"] = e.flags.dnd5e.sourceId;
        if (e.img && (!item.img || /icons\/svg\/items\/feature|item-bag|mystery-man/.test(item.img))) upd.img = e.img;
      }
      flagUpdates.push(upd);
    }
    if (flagUpdates.length) {
      try { await actor.updateEmbeddedDocuments("Item", flagUpdates); }
      catch (e) { console.error("character-mancer | feature link update failed:", e); }
    }
    for (const l of this.links) {
      const fx = l.enrich?.effects ?? [];
      const item = actor.items.get(l.item.id);
      if (!fx.length || !item) continue;
      try { await item.createEmbeddedDocuments("ActiveEffect", fx.map(e => ({ ...e })), { keepId: true }); }
      catch (e) { console.warn(`character-mancer | repair effects for "${item.name}" failed:`, e); }
    }

    // 4. Level-up improvements: the earlier item absorbs the new level's text (and name,
    //    for "(2 dice)"-style rows) instead of a duplicate item appearing.
    const itemUpdates = new Map();
    for (const imp of this.improves) {
      const t = imp.target;
      const item = t?.item ?? (t?.planned?.pending ? actor.items.get(t.planned.pending._id) : null);
      if (!item) continue;
      const cur = itemUpdates.get(item.id) ?? { _id: item.id, name: item.name,
        "system.description.value": item.system?.description?.value ?? "" };
      cur["system.description.value"] += `<hr><h3>Level ${imp.level}: ${this.F._esc(this.F.stripTags(imp.row.name))}</h3>${imp.html}`;
      if (/\([^()]+\)\s*$/.test(imp.row.name) && this.F.normName(imp.row.name) === this.F.normName(item.name)) {
        cur.name = imp.row.name;
      }
      const keys = new Set(item.flags?.[this.F.MODULE_ID]?.feature?.keys ?? [this.F.normName(item.name)]);
      keys.add(this.F.normName(imp.row.name));
      cur[`flags.${this.F.MODULE_ID}.feature.keys`] = [...keys];
      itemUpdates.set(item.id, cur);
      if (imp.side?.effects?.length) {
        const old = item.effects.filter(e => e.flags?.[this.F.MODULE_ID]?.side).map(e => e.id);
        const { effects } = this.F._convertEffects(imp.side.effects, { name: item.name, img: item.img, effects: [] },
                                                   e => this.F.renderEntries(e), this.F._linkedEffectIds(imp.side.activities));
        try {
          if (old.length) await item.deleteEmbeddedDocuments("ActiveEffect", old);
          await item.createEmbeddedDocuments("ActiveEffect", effects, { keepId: true });
        } catch (e) { console.warn(`character-mancer | improving effects on "${item.name}" failed:`, e); }
      }
    }
    if (itemUpdates.size) {
      try { await actor.updateEmbeddedDocuments("Item", [...itemUpdates.values()]); }
      catch (e) { console.error("character-mancer | feature improvement update failed:", e); }
    }
    out.improved = itemUpdates.size;
    return out;
  }
}

globalThis.CMancerFeatures = CMancerFeatures;
globalThis.CMancerFeatureSession = CMancerFeatureSession;
