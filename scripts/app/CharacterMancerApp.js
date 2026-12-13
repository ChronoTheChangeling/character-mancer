/**
 * CharacterMancerApp
 * Step-by-step character creation wizard for dnd5e.
 * Mirrors Roll20's Charactermancer UX: step nav bar, stat preview,
 * two-column content (selector + description), BACK/NEXT footer.
 */
class CharacterMancerApp extends foundry.applications.api.ApplicationV2 {

  // ── Static config ──────────────────────────────────────────────────────

  static DEFAULT_OPTIONS = {
    id: "character-mancer",
    classes: ["character-mancer"],
    tag: "div",
    window: {
      title: "Character Mancer",
      resizable: true,
      minimizable: true,
      frame: true
    },
    position: { width: 960, height: 680 }
  };

  // Background comes BEFORE Abilities (user request 2026-07-01): under 2024 rules the
  // background grants the ability bonus, so choosing it first means the Abilities step
  // can show the bonus chooser immediately instead of forcing a round trip.
  static STEPS = ["start", "race", "class", "background", "abilities", "equipment", "spells", "feats", "bio", "token", "review"];

  static STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];

  static POINT_BUY_COSTS = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
  static POINT_BUY_BUDGET = 27;

  static ABILITY_KEYS = ["str", "dex", "con", "int", "wis", "cha"];
  static ABILITY_LABELS = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

  static SKILL_KEYS = {
    acr: "Acrobatics",    ani: "Animal Handling", arc: "Arcana",       ath: "Athletics",
    dec: "Deception",     his: "History",          ins: "Insight",      itm: "Intimidation",
    inv: "Investigation", med: "Medicine",          nat: "Nature",       prc: "Perception",
    prf: "Performance",   per: "Persuasion",        rel: "Religion",
    slt: "Sleight of Hand", ste: "Stealth",         sur: "Survival"
  };

  static ALIGNMENTS = [
    "Lawful Good", "Neutral Good", "Chaotic Good",
    "Lawful Neutral", "True Neutral", "Chaotic Neutral",
    "Lawful Evil", "Neutral Evil", "Chaotic Evil"
  ];

  // Item types the wizard owns — replaced wholesale on a rebuild. Inventory types
  // (weapon/equipment/consumable/tool/loot/container) deliberately survive.
  static REBUILD_TYPES = ["class", "subclass", "race", "species", "background", "feat", "spell"];

  // Generic personality/ideal/bond/flaw suggestions, used when the selected background
  // carries no Suggested Characteristics tables (all 2024/XPHB backgrounds and many
  // others dropped them) so every character can still pick or roll roleplay traits.
  static GENERIC_TRAITS = {
    personality: [
      "I idolize a particular hero, and constantly refer to their deeds and example.",
      "I can find common ground between the fiercest enemies, empathizing with them.",
      "I face problems head-on. A simple, direct solution is the best path to success.",
      "I'm confident in my own abilities and do what I can to instill confidence in others.",
      "I've been isolated so long that I rarely speak, preferring gestures and grunts.",
      "I have a joke for every occasion, especially occasions where humor is inappropriate.",
      "I'm always calm, no matter the situation. I never raise my voice or let my emotions control me.",
      "I'm slow to trust members of other races, tribes, and societies.",
    ],
    ideal: [
      "Greater Good. My gifts are meant to be shared with all, not used for my own benefit. (Good)",
      "Tradition. The ancient ways must be preserved and upheld. (Lawful)",
      "Freedom. Everyone should be free to pursue their own livelihood. (Chaotic)",
      "Power. If I can attain more power, no one will tell me what to do. (Evil)",
      "Knowledge. The path to power and self-improvement is through knowledge. (Neutral)",
      "Aspiration. I'm determined to make something of myself and prove my worth. (Any)",
    ],
    bond: [
      "I would lay down my life for the people I served with.",
      "I owe my life to the person who took me in when I had nowhere else to go.",
      "Everything I do is for the common people.",
      "I will do anything to protect the place where I was raised.",
      "Someone I loved died because of a mistake I made. That will never happen again.",
      "I'm searching for a person, place, or thing that I lost long ago.",
    ],
    flaw: [
      "I judge others harshly, and myself even more severely.",
      "I put too much trust in those who wield power.",
      "I can't resist a pretty face — or a fat purse.",
      "I have a weakness for the vices of the city, especially hard drink.",
      "Once I pick a goal, I become obsessed with it to the detriment of everything else.",
      "I'm convinced that no one could ever fool me the way I fool others.",
    ]
  };

  // Token crop editor canvas size (px). Used both for the on-screen editor and the
  // offset scaling when rendering the final cropped token, so they stay in sync.
  static CROP_EDITOR_PX = 240;

  // ── Token border catalog (Token-Stamp-style rings, chosen on the Token step) ──
  // `procedural` styles are drawn on canvas (fully tint + thickness aware); `art`
  // styles overlay a bundled greyscale ring that gets recoloured at draw time. IDs
  // must match the tokenBorderStyle setting choices in main.js. The ornate `art`
  // rings are RollAdvantage's Token Stamp 2 borders (CC BY 4.0) — see
  // assets/borders/ATTRIBUTION.md.
  static TOKEN_BORDERS = [
    { id: "none",      label: "None",      kind: "none" },
    { id: "plain",     label: "Plain",     kind: "procedural" },
    { id: "bold",      label: "Bold",      kind: "procedural" },
    { id: "double",    label: "Double",    kind: "procedural" },
    { id: "dashed",    label: "Dashed",    kind: "procedural" },
    { id: "metal",     label: "Metal",     kind: "procedural" },
    { id: "gems",      label: "Gems",      kind: "procedural" },
    { id: "glow",      label: "Glow",      kind: "procedural" },
    { id: "ornate",    label: "Ornate",     kind: "art", asset: "assets/borders/fifthed_border_medium_greyscale.png" },
    { id: "spikes",    label: "Spikes",     kind: "art", asset: "assets/borders/spike_ring_1.png" },
    { id: "sunburst",  label: "Sunburst",   kind: "art", asset: "assets/borders/spike_ring_2.png" },
    { id: "filigree",  label: "Filigree",   kind: "art", asset: "assets/borders/abstract_ring_1.png" },
    { id: "filigree2", label: "Filigree 2", kind: "art", asset: "assets/borders/abstract_ring_2.png" },
    { id: "scroll",    label: "Scroll",     kind: "art", asset: "assets/borders/abstract_ring_3.png" },
    { id: "interlace", label: "Interlace",  kind: "art", asset: "assets/borders/abstract_double_ring_1.png" },
    { id: "clouds",    label: "Clouds",     kind: "art", asset: "assets/borders/cloud_ring_1.png" },
    { id: "waves",     label: "Waves",      kind: "art", asset: "assets/borders/wavey_ring_1.png" },
    { id: "faceted",   label: "Faceted",    kind: "art", asset: "assets/borders/12_sided_ring_1.png" },
    { id: "arrow",     label: "Arrow",      kind: "art", asset: "assets/borders/plain_ring_1_with_arrow_1.png" }
  ];

  // Radial light/shadow overlays baked over the token (RollAdvantage, CC BY 4.0).
  // Pure black (soft/medium/strong) or white (frost) with a transparent-centre alpha
  // gradient, so they recolour via source-in and scale by an opacity slider.
  static TOKEN_OVERLAYS = [
    { id: "none",   label: "None" },
    { id: "soft",   label: "Soft",   asset: "assets/borders/overlay_fade_soft.png" },
    { id: "medium", label: "Medium", asset: "assets/borders/overlay_fade_medium.png" },
    { id: "strong", label: "Strong", asset: "assets/borders/overlay_fade_strong.png" },
    { id: "frost",  label: "Frost",  asset: "assets/borders/overlay_fade_strong_white.png" }
  ];

  // Quick colour presets shown as swatches next to the colour picker.
  static BORDER_COLOR_PRESETS = [
    { hex: "#111111", label: "Black"  },
    { hex: "#d4af37", label: "Gold"   },
    { hex: "#c0c0c0", label: "Silver" },
    { hex: "#8a5a2b", label: "Bronze" },
    { hex: "#b11226", label: "Crimson"},
    { hex: "#1f6feb", label: "Blue"   },
    { hex: "#2e7d32", label: "Green"  },
    { hex: "#6a1b9a", label: "Purple" }
  ];

  // ── Custom content (Roll20-style "Custom" entry in the Race/Class/Background
  //    dropdowns — one-off per character, flat classes; user spec 2026-07-04) ──
  static CUSTOM_ID = "__custom__";

  static SIZE_OPTIONS = { tiny: "Tiny", sm: "Small", med: "Medium", lg: "Large", huge: "Huge" };

  static PROF_TYPES = { skill: "Skill", language: "Language", weapon: "Weapon", armor: "Armor", tool: "Tool" };

  // dnd5e system keys for common free-text proficiency values; anything unmatched
  // lands in the trait's `custom` string instead (still visible on the sheet).
  static LANGUAGE_KEYS = new Set(["common","dwarvish","elvish","giant","gnomish","goblin","halfling","orc",
    "abyssal","celestial","draconic","deep","infernal","primordial","sylvan","undercommon","aarakocra",
    "aquan","auran","ignan","terran","gith","gnoll","thieves"]);
  static ARMOR_KEYS  = { light: "lgt", medium: "med", heavy: "hvy", shield: "shl", shields: "shl" };
  static WEAPON_KEYS = { simple: "sim", "simple weapons": "sim", martial: "mar", "martial weapons": "mar" };
  static CREATURE_TYPE_KEYS = new Set(["aberration","beast","celestial","construct","dragon","elemental",
    "fey","fiend","giant","humanoid","monstrosity","ooze","plant","undead"]);

  /** A language NAME (5etools data key or display name) → dnd5e language key, or null
   *  if it's not one of the standard set (caller stores it as a custom string). */
  static _langNameToKey(name) {
    const n = String(name ?? "").trim().toLowerCase();
    if (!n) return null;
    if (CharacterMancerApp.LANGUAGE_KEYS.has(n)) return n;
    const first = n.split(/[\s']/)[0];
    return CharacterMancerApp.LANGUAGE_KEYS.has(first) ? first : null;
  }
  /** dnd5e language key → display label. */
  static _langLabel(key) {
    const special = { deep: "Deep Speech", thieves: "Thieves' Cant" };
    const s = String(key ?? "");
    return special[s] ?? (s.charAt(0).toUpperCase() + s.slice(1));
  }
  /** All standard languages as sorted {key,label} options for the choice dropdowns. */
  static _langOptions() {
    return [...CharacterMancerApp.LANGUAGE_KEYS]
      .map(k => ({ key: k, label: CharacterMancerApp._langLabel(k) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }
  /** Parse a 5etools `languageProficiencies` array → { fixed:[keys], choose:N }. */
  _parseLangProfs(arr) {
    const obj = (arr ?? [])[0] ?? {};
    const fixed = []; let choose = 0;
    for (const [k, v] of Object.entries(obj)) {
      if (k === "anyStandard" || k === "any" || k === "anyExotic") choose += (typeof v === "number" ? v : 0);
      else if (k === "choose") choose += (v?.count ?? 0);
      else if (v === true) { const key = CharacterMancerApp._langNameToKey(k); if (key) fixed.push(key); }
    }
    return { fixed: [...new Set(fixed)], choose };
  }
  async _raceLangProfs() {
    let data = null; try { data = await this._resolveRaceData(); } catch (e) {}
    return this._parseLangProfs(data?.languageProficiencies);
  }
  _bgLangProfs() {
    return this._parseLangProfs(this._wiz.background?.bgData?.languageProficiencies);
  }
  /** Languages granted FIXED (not chosen) by race + background — used to grey out
   *  those options in every choice dropdown and to auto-free a chosen duplicate. */
  async _forcedLangKeys() {
    const set = new Set((await this._raceLangProfs()).fixed);
    for (const k of this._bgLangProfs().fixed) set.add(k);
    return set;
  }

  /** Language-choice UI context for a step ("race" | "bg"): fixed grants (labels) +
   *  N choice dropdowns, with cross-source dedup (a language forced or chosen anywhere
   *  is disabled elsewhere) and forced-beats-chosen pruning (a chosen pick is freed the
   *  moment the same language becomes a forced grant). */
  async _langChoiceCtx(source) {
    const my = source === "race" ? await this._raceLangProfs() : this._bgLangProfs();
    const fixedLabels = my.fixed.map(k => CharacterMancerApp._langLabel(k));
    if (!my.choose) return { fixedLabels, choose: 0, slots: [] };

    const forced      = await this._forcedLangKeys();
    const otherSource = source === "race" ? "background" : "race";
    const otherPicks  = new Set((this._wiz[otherSource]?.langPicks ?? []).filter(Boolean));
    const holder      = source === "race" ? this._wiz.race : this._wiz.background;

    // Forced-beats-chosen: drop any of MY picks that are now a forced grant.
    const picks = (holder?.langPicks ?? []).filter(k => k && !forced.has(k));
    if (holder) holder.langPicks = picks;

    const opts  = CharacterMancerApp._langOptions();
    const slots = Array.from({ length: my.choose }, (_, i) => {
      const value = picks[i] ?? "";
      return {
        slot: i, value,
        options: opts.map(o => ({
          key: o.key, label: o.label,
          disabled: o.key !== value &&
            (forced.has(o.key) || otherPicks.has(o.key) || picks.some((p, j) => p === o.key && j !== i))
        }))
      };
    });
    return { fixedLabels, choose: my.choose, slots };
  }

  // Classes that can cast spells at level 1
  static SPELLCASTING_CLASSES = ["bard","cleric","druid","paladin","ranger","sorcerer","warlock","wizard","artificer"];

  // Starting wealth by class (PHB p.143); avg is used when gold mode is selected
  static STARTING_GOLD = {
    barbarian: { formula: "2d4*10", avg: 50,  display: "2d4 × 10 gp (avg. 50)" },
    bard:      { formula: "5d4*10", avg: 125, display: "5d4 × 10 gp (avg. 125)" },
    cleric:    { formula: "5d4*10", avg: 125, display: "5d4 × 10 gp (avg. 125)" },
    druid:     { formula: "2d4*10", avg: 50,  display: "2d4 × 10 gp (avg. 50)" },
    fighter:   { formula: "5d4*10", avg: 125, display: "5d4 × 10 gp (avg. 125)" },
    monk:      { formula: "5d4",    avg: 12,  display: "5d4 gp (avg. 12)" },
    paladin:   { formula: "5d4*10", avg: 125, display: "5d4 × 10 gp (avg. 125)" },
    ranger:    { formula: "5d4*10", avg: 125, display: "5d4 × 10 gp (avg. 125)" },
    rogue:     { formula: "4d4*10", avg: 100, display: "4d4 × 10 gp (avg. 100)" },
    sorcerer:  { formula: "3d4*10", avg: 75,  display: "3d4 × 10 gp (avg. 75)" },
    warlock:   { formula: "4d4*10", avg: 100, display: "4d4 × 10 gp (avg. 100)" },
    wizard:    { formula: "4d4*10", avg: 100, display: "4d4 × 10 gp (avg. 100)" },
  };

  /** 5etools skill names (lowercase) → dnd5e skill keys */
  static _skillNameToKey(name) {
    const n = String(name ?? "").toLowerCase().trim();
    for (const [key, label] of Object.entries(CharacterMancerApp.SKILL_KEYS)) {
      if (label.toLowerCase() === n) return key;
    }
    return null;
  }

  // 5etools equipmentType refs → how to find matching wieldable items in the packs
  static EQUIP_TYPES = {
    weaponSimple:        { label: "any simple weapon",         itemType: "weapon",    subtypes: ["simpleM", "simpleR"] },
    weaponSimpleMelee:   { label: "any simple melee weapon",   itemType: "weapon",    subtypes: ["simpleM"] },
    weaponSimpleRanged:  { label: "any simple ranged weapon",  itemType: "weapon",    subtypes: ["simpleR"] },
    weaponMartial:       { label: "any martial weapon",        itemType: "weapon",    subtypes: ["martialM", "martialR"] },
    weaponMartialMelee:  { label: "any martial melee weapon",  itemType: "weapon",    subtypes: ["martialM"] },
    weaponMartialRanged: { label: "any martial ranged weapon", itemType: "weapon",    subtypes: ["martialR"] },
    instrumentMusical:   { label: "a musical instrument",      itemType: "tool",      subtypes: ["music", "musical"] },
    setGaming:           { label: "a gaming set",              itemType: "tool",      subtypes: ["game", "gaming"] },
    toolArtisan:         { label: "artisan's tools",           itemType: "tool",      subtypes: ["art", "artisan"] },
    armorLight:          { label: "any light armor",           itemType: "equipment", subtypes: ["light"] },
    armorMedium:         { label: "any medium armor",          itemType: "equipment", subtypes: ["medium"] },
    armorHeavy:          { label: "any heavy armor",           itemType: "equipment", subtypes: ["heavy"] },
    focusSpellcasting:   { label: "a spellcasting focus",      itemType: "equipment", subtypes: [],
                           nameMatch: /(crystal|orb|rod|wand|totem|amulet|emblem|reliquary|sprig of mistletoe|yew wand|wooden staff)/i },
    // The data actually uses these three variants -- bare focusSpellcasting never
    // occurs (equipment-shapes audit 2026-07-01; Cleric/Druid/Paladin FIXED groups
    // were silently dropping their focus).
    focusSpellcastingArcane:  { label: "an arcane focus",  itemType: "equipment", subtypes: [],
                                nameMatch: /(crystal|orb|rod|wand|staff)/i },
    focusSpellcastingDruidic: { label: "a druidic focus",  itemType: "equipment", subtypes: [],
                                nameMatch: /(sprig of mistletoe|totem|wooden staff|yew wand)/i },
    focusSpellcastingHoly:    { label: "a holy symbol",    itemType: "equipment", subtypes: [],
                                nameMatch: /(amulet|emblem|reliquary)/i },
  };

  // ── Constructor ────────────────────────────────────────────────────────

  constructor(actor, options = {}) {
    super(options);
    this.actor  = actor;
    this._step  = 0;

    // Wizard state
    this._wiz = {
      alignment:  "",
      race:       null,   // { entry, doc, subraceEntry, subraceDoc }
      cls:        null,   // { entry, doc, skills: [] }
      abilities:  {
        method: "standard",
        scores: { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 },   // pointbuy + custom
        assigned: { str: null, dex: null, con: null, int: null, wis: null, cha: null }, // standard array
        rolledPool: null,   // roll: the six rolled values (assign like standard array)
        rollAssigned: { str: null, dex: null, con: null, int: null, wis: null, cha: null }, // roll: pool INDEX per ability (indices, not values -- duplicates are legal in a pool)
        bgBonus: null,      // 2024 background bonus choice { mode: "21"|"111", plus2, plus1 }
        raceBonusPicks: [], // 2014 race choose-style bonus: chosen ability keys
        raceBonusCount: 0,  // how many picks the race allows (0 = fixed-only race)
        raceBonusAmount: 1  // bonus per pick (usually +1)
      },
      background: null,   // { entry, doc, traitSels: { trait1:"", trait2:"", ideal:"", bond:"", flaw:"", specialty:"" }, skillPicks: [] }
      equipMode:  "items", // "items" | "gold"
      goldRolled: null,   // gold-mode: the rolled/typed starting gold (null = use class avg)
      equipChoices: { cls: {}, bg: {} }, // per-section: { [groupIdx]: { opt: "a", picks: { [rowIdx]: "packId::id" } } }
      spells:     [],     // [{ entry }]
      feats:      [],     // [{ entry }]
      bio: {
        name: actor.name || "",
        age: "", height: "", weight: "",
        eyes: "", hair: "", skin: "",
        backstory: "", traits: "", ideals: "", bonds: "", flaws: ""
      },
      token: {
        // Portrait (actor.img) + token image (prototypeToken texture). Known placeholder
        // art (mystery-man, dnd5e's stock token SVGs) counts as EMPTY here — otherwise a
        // fresh character's default silhouette masquerades as chosen art and the token
        // slot renders it instead of the honest "upload an image" state.
        portrait: CharacterMancerApp._realArt(actor.img),
        tokenImg: CharacterMancerApp._realArt(actor.prototypeToken?.texture?.src),
        sameAsPortrait: true,
        // Token-Stamp-style frame (border + background + overlay), seeded from the
        // GM/default settings; overridable per character on the Token step. Baked
        // into the exported token PNG.
        frame: CharacterMancerApp._frameDefaults()
      }
    };

    // Cached compendium lists (populated lazily)
    this._lists = {};

    // REBUILD ONLY (user spec 2026-07-05): pre-fill the Abilities step with the
    // previous character's scores as an assignable pool — tables often allow
    // re-allocating existing scores but not re-rolling. Gated on the presence of a
    // CLASS item, matching both _finish's isRebuild detection and the launcher's
    // level check (a class item ⇒ level ≥ 1 ⇒ an existing build). A fresh or
    // partial actor (no class, maybe stray feats/spells) opens with the untouched
    // Standard Array default and takes the normal first-build path. Prefers the BASE
    // scores stored at finish (v1.9.0+); older builds fall back to the sheet's
    // current values (old bonuses baked in — see the sheet-fallback note in
    // _effectiveAbilityBonuses).
    if (actor.items?.some?.(i => i.type === "class")) {
      const stored = actor.getFlag?.("character-mancer", "baseScores") ?? null;
      const KEYS = CharacterMancerApp.ABILITY_KEYS;
      const six  = KEYS.map(k => Number(stored?.[k] ?? actor.system?.abilities?.[k]?.value) || 10);
      const pool = [...six].sort((a, b) => b - a);
      const used = new Set();
      const assigned = {};
      for (let i = 0; i < KEYS.length; i++) {
        const idx = pool.findIndex((v, j) => v === six[i] && !used.has(j));
        used.add(idx);
        assigned[KEYS[i]] = idx;
      }
      this._wiz.abilities.method       = "roll";
      this._wiz.abilities.rolledPool   = pool;
      this._wiz.abilities.rollAssigned = assigned;
      this._wiz.abilities.prefilled    = stored ? "base" : "sheet";
    }
  }

  // ── Feature data (bundled with the module; Plutonium fallback) ───────────

  /** Fetch a Plutonium-format data file (races.json, backgrounds.json, class/*.json).
   *  The wizard GENERATES class/racial/background feature items from these files at
   *  finish — the imported compendiums hold the entities and their advancement (HP,
   *  saves, proficiencies) but NOT the descriptive feature cards. A copy of the three
   *  sources ships in this module's own data/ folder so features work with NO Plutonium
   *  installed (friends installing just these modules + dnd5e); if the bundle is somehow
   *  missing we still fall back to a live Plutonium install. Returns parsed JSON or
   *  throws when neither source has the file. */
  static async _dataJson(relPath) {
    for (const base of ["modules/character-mancer/data", "modules/plutonium/data"]) {
      try {
        const res = await fetch(`${base}/${relPath}`);
        if (res.ok) return await res.json();
      } catch (e) { /* try the next source */ }
    }
    throw new Error(`character-mancer | feature data not found (bundle or Plutonium): ${relPath}`);
  }

  // ── Lifecycle ──────────────────────────────────────────────────────────

  async _prepareContext(options) {
    const step    = CharacterMancerApp.STEPS[this._step];
    const preview = this._buildStatPreview();

    return {
      step,
      steps:          CharacterMancerApp.STEPS,
      currentStepIndex: this._step,
      isFirstStep:    this._step === 0,
      isLastStep:     this._step === CharacterMancerApp.STEPS.length - 1,
      preview,
      stepHTML:       await this._buildStepHTML(step),
      actor:          this.actor,
      wiz:            this._wiz
    };
  }

  async _renderHTML(context, options) {
    // Namespaced since v13 (global removed in v15) -- v14-ready
    return await foundry.applications.handlebars.renderTemplate(
      "modules/character-mancer/templates/character-mancer.hbs",
      context
    );
  }

  _replaceHTML(result, content, options) {
    content.innerHTML = result;
  }

  async _onRender(context, options) {
    this._attachListeners(this.element);
  }

  // ── Stat preview ────────────────────────────────────────────────────────

  _buildStatPreview() {
    const scores = this._effectiveScores();
    const raceBonuses = this._effectiveAbilityBonuses();
    const abilities = CharacterMancerApp.ABILITY_KEYS.map(k => {
      const base  = scores[k] ?? 8;
      const bonus = raceBonuses[k] ?? 0;
      const total = base + bonus;
      const mod   = Math.floor((total - 10) / 2);
      return { key: k, label: CharacterMancerApp.ABILITY_LABELS[k], base, bonus, total, mod,
               display: (scores[k] != null || base !== 8) ? total : "-" };
    });

    const hpBase = this._clsHitDie();
    const conMod = Math.floor(((abilities.find(a=>a.key==="con")?.total ?? 10) - 10) / 2);
    const hp     = hpBase != null ? hpBase + conMod : "-";

    return { abilities, hp };
  }

  /** Class hit die size as a number (8 for d8). dnd5e 5.x stores it at
   *  system.hd.denomination -- the legacy system.hitDice string is UNDEFINED on
   *  migrated docs (confirmed live 2026-07-01: 2024 Bard), which silently killed
   *  every HP write until the headless finish exposed it as 0/0 HP. */
  _clsHitDie() {
    // Custom class: the form's hit-die pick (null until one is chosen)
    if (this._wiz.cls?.custom) {
      const n = parseInt(this._wiz.cls.custom.hitDie);
      return Number.isFinite(n) && n > 0 ? n : null;
    }
    const sys = this._wiz.cls?.doc?.system;
    const den = sys?.hd?.denomination ?? sys?.hitDice;
    if (!den) return null;
    const n = parseInt(String(den).replace(/^d/i, ""));
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  _effectiveScores() {
    const wiz = this._wiz;
    if (wiz.abilities.method === "standard") {
      // Return assigned values (nulls show as "-")
      return { ...wiz.abilities.assigned };
    }
    if (wiz.abilities.method === "roll") {
      // Rolled pool is assigned by index, exactly like standard array but with
      // whatever six values were rolled (duplicates included).
      const pool = wiz.abilities.rolledPool ?? null;
      const ra   = wiz.abilities.rollAssigned ?? {};
      const out  = {};
      for (const k of CharacterMancerApp.ABILITY_KEYS) {
        out[k] = (pool && ra[k] != null) ? pool[ra[k]] : null;
      }
      return out;
    }
    return { ...wiz.abilities.scores };
  }

  _racialBonuses() {
    const bonuses = { str:0, dex:0, con:0, int:0, wis:0, cha:0 };
    // Custom race: the form's six fixed increases, nothing else applies
    if (this._wiz.race?.custom) {
      for (const [k, v] of Object.entries(this._wiz.race.custom.bonuses ?? {})) {
        if (k in bonuses) bonuses[k] += Number(v) || 0;
      }
      return bonuses;
    }
    const doc = this._wiz.race?.subraceDoc ?? this._wiz.race?.doc;
    if (!doc) return bonuses;
    const adv = doc.system?.advancement ?? [];
    for (const a of adv) {
      if (a.type !== "AbilityScoreImprovement") continue;
      for (const [k, v] of Object.entries(a.configuration?.fixed ?? {})) {
        if (k in bonuses) bonuses[k] += v;
      }
    }
    // 2014 choose-style bonuses (Half-Elf "+1 to two others", MPMM lineages'
    // "+2/+1", …) -- the player's picks from the Abilities step's dropdowns.
    // Per-slot amounts support the lineages' uneven +2/+1 pair.
    const amount = this._wiz.abilities?.raceBonusAmount ?? 1;
    const amounts = this._wiz.abilities?.raceBonusAmounts ?? [];
    (this._wiz.abilities?.raceBonusPicks ?? []).forEach((k, i) => {
      if (k && k in bonuses) bonuses[k] += amounts[i] ?? amount;
    });
    return bonuses;
  }

  // Plutonium's races.json, fetched once (also used by the granted-feature builder)
  async _raceJson() {
    if (!CharacterMancerApp._RACES_JSON) {
      CharacterMancerApp._RACES_JSON = await CharacterMancerApp._dataJson("races.json");
    }
    return CharacterMancerApp._RACES_JSON;
  }

  /** Resolve the Plutonium races.json rows for the selected race doc.
   *  Audit-driven rework (2026-07-01, _resources/reports/feature-audit-2026-07-01.md):
   *  - "Base (Sub)" docs: find the SUBRACE first (name + raceName, preferring the
   *    doc's source), then resolve the BASE from the subrace's raceName+raceSource.
   *    The old first-name-match picked _copy shells (Elf|LFL) and wrong-book rows,
   *    silently dropping Darkvision/Fey Ancestry/Trance/+2 Dex from six Elf subraces
   *    and merging Genasi|MPMM against EEPC.
   *  - Parens-less docs: merge an UNNAMED subrace row when one exists -- Human|PHB
   *    keeps its +1-to-all-abilities there, so 2014 Humans got NO bonus before.
   *  - _copy rows are dereferenced ONE level (entries/ability only; _mod not applied).
   *  Returns { base, sub, entries, ability, lineage } or null. */
  async _resolveRaceData() {
    const doc = this._wiz.race?.subraceDoc ?? this._wiz.race?.doc;
    if (!doc) return null;
    const races = await this._raceJson();
    const src = (doc.flags?.plutonium?.source ?? "").toUpperCase();
    const m = doc.name.match(/^(.*?)\s*\((.*)\)\s*$/);
    const baseName = (m ? m[1] : doc.name).trim();
    const subName  = m ? m[2].trim() : null;

    const deref = (row) => {
      if (!row?._copy) return row;
      const p = (races.race ?? []).find(r => r.name === row._copy.name &&
        (r.source ?? "").toUpperCase() === (row._copy.source ?? "").toUpperCase());
      if (!p) return row;
      return { ...p, ...row, entries: row.entries ?? p.entries, ability: row.ability ?? p.ability, _copy: undefined };
    };

    // Races whose OWN name has parentheses ("Dragonborn (Chromatic)", "Genasi (Air)" rows
    // in races.json) are complete rows — don't split them into base + subrace.
    const exact = subName ? (races.race ?? []).find(r => r.name === doc.name &&
      (r.source ?? "").toUpperCase() === src) : null;
    if (exact) {
      const b = deref(exact);
      return { base: b, sub: null, entries: [...(b.entries ?? [])], ability: [...(b.ability ?? [])], lineage: !!b.lineage };
    }

    let sub = null;
    if (subName) {
      const cands = (races.subrace ?? []).filter(s =>
        (s.name === subName || s.name === doc.name) && s.raceName === baseName);
      sub = cands.find(s => (s.source ?? "").toUpperCase() === src) ?? cands[0] ?? null;
    }
    const findBase = (name, bSrc) => (races.race ?? []).find(r => r.name === name &&
      (bSrc ? (r.source ?? "").toUpperCase() === String(bSrc).toUpperCase() : true));
    let base = null;
    if (sub?.raceSource) base = findBase(sub.raceName, sub.raceSource);
    if (!base) base = findBase(baseName, src) ?? findBase(baseName, null);
    base = deref(base);

    if (!subName && base) {
      const unnamed = (races.subrace ?? []).find(s => !s.name && s.raceName === base.name &&
        (s.raceSource ?? "").toUpperCase() === (base.source ?? "").toUpperCase());
      if (unnamed) sub = unnamed;
    }

    if (!base && !sub) return null;
    return {
      base, sub,
      entries: [...(base?.entries ?? []), ...(sub?.entries ?? [])],
      ability: [...(base?.ability ?? []), ...(sub?.ability ?? [])],
      lineage: !!(base?.lineage || sub?.lineage)
    };
  }

  /** 2014-style race ability data. Returns
   *  { fixed: {str..cha}, choose: { from, count, amount, amounts? } | null } or null.
   *  MPMM/VRGR lineages carry NO ability[] -- their book rule is "+2 to one and +1
   *  to another", modeled as two picks with per-slot amounts [2, 1]. */
  async _raceAbilityData(data = null) {
    data = data ?? await this._resolveRaceData();
    if (!data) return null;
    const fixed = { str:0, dex:0, con:0, int:0, wis:0, cha:0 };
    let choose = null;
    for (const a of (data.ability ?? [])) {
      for (const [k, v] of Object.entries(a ?? {})) {
        if (k === "choose") {
          const from = (v.from ?? v.weighted?.from ?? []).filter(x => x in fixed);
          if (from.length) choose = { from, count: v.count ?? 1, amount: v.amount ?? 1 };
        } else if (k in fixed && typeof v === "number") {
          fixed[k] += v;
        }
      }
    }
    if (data.lineage && !choose && !Object.values(fixed).some(v => v)) {
      choose = { from: [...CharacterMancerApp.ABILITY_KEYS], count: 2, amount: 1, amounts: [2, 1] };
    }
    const hasAny = Object.values(fixed).some(v => v) || !!choose;
    return hasAny ? { fixed, choose } : null;
  }

  /** Context for the 2014 racial ability-bonus box on the Abilities step. Also caches
   *  the choose-count on wizard state so the (sync) review step can warn about
   *  unfinished picks. */
  async _ctxRaceBonus() {
    const doc = this._wiz.race?.subraceDoc ?? this._wiz.race?.doc;
    if (!doc) return { active: false };
    let data = null;
    try { data = await this._raceAbilityData(); } catch(e) {}
    if (!data) { this._wiz.abilities.raceBonusCount = 0; return { active: false }; }
    const labels = CharacterMancerApp.ABILITY_LABELS;
    const fixedList = Object.entries(data.fixed).filter(([, v]) => v)
      .map(([k, v]) => `+${v} ${labels[k]}`);
    let choose = null;
    if (data.choose) {
      const picks = this._wiz.abilities.raceBonusPicks ?? [];
      const slots = Array.from({ length: data.choose.count }, (_, i) => ({
        slot: i,
        value: picks[i] ?? "",
        amount: data.choose.amounts?.[i] ?? data.choose.amount
      }));
      choose = {
        count:  data.choose.count,
        amount: data.choose.amount,
        options: data.choose.from.map(k => ({ key: k, label: labels[k] })),
        slots
      };
      this._wiz.abilities.raceBonusCount   = data.choose.count;
      this._wiz.abilities.raceBonusAmount  = data.choose.amount;
      this._wiz.abilities.raceBonusAmounts = slots.map(s => s.amount);
    } else {
      this._wiz.abilities.raceBonusCount = 0;
      this._wiz.abilities.raceBonusAmounts = [];
    }
    return { active: true, raceName: doc.name, fixedList, choose };
  }

  /** Best-effort text parse of the 2024-style background mechanical summary list
   *  (e.g. "Ability Scores: Intelligence, Wisdom, CharismaFeat: @feat[Magic Initiate|XPHB] ...").
   *  Our imported background data has an EMPTY system.advancement/startingEquipment for both
   *  2014 and 2024 sources -- Plutonium's background converter only emits prose text here,
   *  unlike class/race which get proper structured advancement. Returns null if the expected
   *  labeled-list pattern isn't found (e.g. 2014-style backgrounds with no such summary).
   *  Note: labels run directly into each other with no separator in the plain-text render
   *  (e.g. "CharismaFeat:"), and the enricher tag is "@feat[...]" (dnd5e's text-enricher
   *  syntax), not "#feat[...]" -- both confirmed against live imported data 2026-07-01. */
  _parseBackgroundMechanics(doc) {
    const html = doc?.system?.description?.value ?? "";
    if (!html) return null;
    const tmp = document.createElement("div");
    tmp.innerHTML = html;
    const text = tmp.textContent.replace(/\s+/g, " ").trim();

    const ABILITY_NAMES = "Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma";
    const abilityMatch = text.match(new RegExp(
      "Ability Scores:\\s*((?:" + ABILITY_NAMES + ")(?:\\s*,\\s*(?:" + ABILITY_NAMES + "))*)", "i"
    ));
    const abilities = abilityMatch
      ? abilityMatch[1].split(",").map(s => s.trim()).filter(Boolean)
      : [];

    const featMatch = text.match(/@feat\[([^|\]]+)(?:\|([^\]]+))?\]/i);
    const featName = featMatch ? featMatch[1].trim() : null;

    if (!abilities.length && !featName) return null;
    return { abilities, featName };
  }

  /** The background's listed ability keys (2024 rules), or [] when none apply.
   *  Prefers the STRUCTURED bgData.ability field (present on all XPHB backgrounds
   *  and newer 2024-style sources -- audit 2026-07-01), with the description-text
   *  parse kept as fallback for anything without it. */
  /** True when the selected race is an IMPORTED 2024 one (2024 rules in play → the
   *  ability bonus comes from the background). Custom races count as 2014-style:
   *  their form already grants fixed bonuses directly. */
  _is2024Race() {
    const r = this._wiz.race;
    return !!(r?.entry && !r.custom && this._entryYear(r.entry) === "2024");
  }

  _bgBonusKeys() {
    // SINGLE-SOURCE ASI (unified 2026-07-05): the ability-score bonus comes from exactly
    // one place. Under 2024 rules it's the background; under 2014 rules it's the race.
    // The signal is the race: an imported 2024 race carries no ASI (moved to background),
    // while a 2014 race or a custom race grants its own bonus (_racialBonuses). So the
    // background contributes ONLY when the race is an imported 2024 one — for both custom
    // and imported backgrounds alike. This kills the old double-apply (custom race +
    // imported 2024 bg) and the custom-vs-imported inconsistency in one rule.
    if (!this._is2024Race()) return [];
    // Homebrew background: no printed three-ability list, so choose freely among all six.
    if (this._wiz.background?.custom) return [...CharacterMancerApp.ABILITY_KEYS];
    const ab = this._wiz.background?.bgData?.ability?.[0];
    const from = ab?.choose?.weighted?.from ?? ab?.choose?.from;
    if (Array.isArray(from) && from.length) {
      return from.filter(k => CharacterMancerApp.ABILITY_KEYS.includes(k));
    }
    const doc = this._wiz.background?.doc;
    if (!doc) return [];
    const parsed = this._parseBackgroundMechanics(doc);
    if (!parsed?.abilities?.length) return [];
    const nameToKey = { strength:"str", dexterity:"dex", constitution:"con", intelligence:"int", wisdom:"wis", charisma:"cha" };
    return parsed.abilities.map(a => nameToKey[a.toLowerCase()]).filter(Boolean);
  }

  /** Wire the 2024 background ability-bonus controls. Used on BOTH the Abilities step
   *  (imported 2024 backgrounds) and the custom-background form on the Background step —
   *  same input names + shared _wiz.abilities.bgBonus state, so either UI updates the
   *  other. The +1×3 pickers snapshot all three selects on any change so a partial edit
   *  never silently reverts to defaults. */
  _listenBgBonus(html) {
    const b = () => (this._wiz.abilities.bgBonus ??= {});
    html.querySelectorAll("[name='bgBonusMode']").forEach(radio =>
      radio.addEventListener("change", ev => { b().mode = ev.target.value; this.render(); })
    );
    html.querySelector("[name='bgBonusPlus2']")?.addEventListener("change", ev => {
      const s = b();
      s.plus2 = ev.target.value;
      if (s.plus1 === s.plus2) s.plus1 = null; // _resolveBgBonus re-defaults to a different key
      this.render();
    });
    html.querySelector("[name='bgBonusPlus1']")?.addEventListener("change", ev => {
      b().plus1 = ev.target.value; this.render();
    });
    ["a", "b", "c"].forEach(slot =>
      html.querySelector(`[name='bgBonus111${slot}']`)?.addEventListener("change", () => {
        b().plus111 = ["a", "b", "c"]
          .map(s => html.querySelector(`[name='bgBonus111${s}']`)?.value)
          .filter(Boolean);
        this.render();
      })
    );
  }

  /** Resolve the background ability-bonus selection into concrete picks, applying
   *  defaults/validation ONCE so the preview UI (_ctxBgBonus) and the applied value
   *  (_backgroundAbilityBonus) can never disagree. The "+1×3" picks are always three
   *  DISTINCT abilities (filled from the remaining keys when the player under-picks),
   *  so a duplicate or partial selection can never silently drop a point. */
  _resolveBgBonus(keys) {
    const sel   = this._wiz.abilities?.bgBonus ?? {};
    const mode  = sel.mode === "111" ? "111" : "21";
    const plus2 = keys.includes(sel.plus2) ? sel.plus2 : keys[0];
    let   plus1 = keys.includes(sel.plus1) ? sel.plus1 : null;
    if (plus1 === null || plus1 === plus2) plus1 = keys.find(k => k !== plus2) ?? null;
    const chosen  = (Array.isArray(sel.plus111) ? sel.plus111 : []).filter(k => keys.includes(k));
    const plus111 = [...new Set(chosen)];
    for (const k of keys) { if (plus111.length >= 3) break; if (!plus111.includes(k)) plus111.push(k); }
    return { mode, plus2, plus1, plus111: plus111.slice(0, 3) };
  }

  /** 2024 rules moved the starting ability-score bonus from species to background:
   *  +2 to one listed ability and +1 to a different one, OR +1 to all three.
   *  The player picks on the Abilities step (stored in _wiz.abilities.bgBonus);
   *  until they touch that UI, default to +2 first / +1 second listed ability so
   *  2024 characters never silently get a zero bonus. */
  _backgroundAbilityBonus() {
    const bonuses = { str:0, dex:0, con:0, int:0, wis:0, cha:0 };
    const keys = this._bgBonusKeys();
    if (!keys.length) return bonuses;
    const { mode, plus2, plus1, plus111 } = this._resolveBgBonus(keys);
    if (mode === "111") {
      for (const k of plus111) bonuses[k] += 1; // always three distinct +1s
      return bonuses;
    }
    if (plus2) bonuses[plus2] += 2;
    if (plus1) bonuses[plus1] += 1;
    return bonuses;
  }

  /** Race grants the ability bonus in 2014 rules; background grants it in 2024 rules.
   *  Sum both so whichever ruleset is in play contributes correctly (a 2014 background
   *  parses to no abilities found, so it contributes nothing; same for a 2024 race). */
  _effectiveAbilityBonuses() {
    // Sheet-fallback rebuild prefill (a character with no stored baseScores flag) seeds
    // the pool with the previous FINAL scores — racial/background bonuses already baked
    // in. Re-adding them here would double-count (Elf Dex 15 → 17 → 19). Treat those
    // scores as final and add nothing. The v1.9+ "base" prefill stores true pre-bonus
    // scores, so it takes the normal path below.
    if (this._wiz.abilities?.prefilled === "sheet") return { str:0, dex:0, con:0, int:0, wis:0, cha:0 };
    const race = this._racialBonuses();
    const bg   = this._backgroundAbilityBonus();
    const out  = { str:0, dex:0, con:0, int:0, wis:0, cha:0 };
    for (const k of Object.keys(out)) out[k] = (race[k] ?? 0) + (bg[k] ?? 0);
    return out;
  }

  // ── Step HTML builders ─────────────────────────────────────────────────

  async _buildStepHTML(step) {
    const tpl = `modules/character-mancer/templates/steps/${step}.hbs`;
    const ctx = await this._prepareStepContext(step);
    return foundry.applications.handlebars.renderTemplate(tpl, ctx);
  }

  async _prepareStepContext(step) {
    switch (step) {
      case "start":       return this._ctxStart();
      case "race":        return await this._ctxRace();
      case "class":       return await this._ctxClass();
      case "abilities":   return this._ctxAbilities();
      case "background":  return await this._ctxBackground();
      case "equipment":   return await this._ctxEquipment();
      case "spells":      return await this._ctxSpells();
      case "feats":       return await this._ctxFeats();
      case "bio":         return this._ctxBio();
      case "token":       return this._ctxToken();
      case "review":      return this._ctxReview();
      default:            return {};
    }
  }

  async _ctxStart() {
    // Read GM restrictions
    let gmYear = "any", gmAllowed = [];
    try {
      gmYear = game.settings.get("character-mancer", "rulesetYear") ?? "any";
      const raw = game.settings.get("character-mancer", "allowedSources") ?? "";
      gmAllowed = raw.split(",").map(s => s.trim()).filter(Boolean);
    } catch(e) {}

    // When allowed is book abbreviations (e.g. XPHB,XDMG,XMM), infer intended year
    const any2024InAllowed = gmAllowed.some(a => CMancerLoader.SOURCES_2024.has(a));
    const any2014InAllowed = gmAllowed.some(a => !CMancerLoader.SOURCES_2024.has(a));
    const allowed2024Only  = gmAllowed.length > 0 && any2024InAllowed && !any2014InAllowed;
    const allowed2014Only  = gmAllowed.length > 0 && any2014InAllowed && !any2024InAllowed;

    const gmAllowedDisplay = gmAllowed.map(a => CMancerLoader.displayAbbr(a));
    const gmRestriction = {
      active: gmYear !== "any" || gmAllowed.length > 0,
      label:  gmYear === "2024"  ? "GM has restricted content to 2024 rules only."
            : gmYear === "2014"  ? "GM has restricted content to 2014 rules only."
            : allowed2024Only    ? `GM has restricted to 2024 rules (${gmAllowedDisplay.join(", ")}).`
            : allowed2014Only    ? `GM has restricted to 2014 rules (${gmAllowedDisplay.join(", ")}).`
            : gmAllowed.length > 0 ? `GM has restricted to: ${gmAllowedDisplay.join(", ")}`
            : "",
      hide2014: gmYear === "2024" || allowed2024Only,
      hide2024: gmYear === "2014" || allowed2014Only,
    };

    // Content counts (after GM filters — these reflect what players can actually pick)
    const [races, classes, backgrounds, spells, feats] = await Promise.all([
      CMancerLoader.getRaces(),
      CMancerLoader.getClasses(),
      CMancerLoader.getBackgrounds(),
      CMancerLoader.getSpells(),
      CMancerLoader.getFeats(),
    ]);

    const contentCounts = [
      { label: "Races / Species", count: this._listView(races).length },
      { label: "Classes",         count: this._listView(classes).length },
      { label: "Backgrounds",     count: this._listView(backgrounds).length },
      { label: "Spells",          count: this._listView(spells).length },
      { label: "Feats",           count: this._listView(feats).length },
    ];

    // Distinguish "nothing is imported at all" (Plutonium warning) from "the GM's
    // source settings exclude everything" (point at Configure Sources). The raw
    // list lengths can't tell these apart anymore (GM filters apply in the loader),
    // so check whether any wizard-relevant pack exists at all.
    const allZero     = contentCounts.every(c => c.count === 0);
    const anyImported = (await CMancerLoader.scanSources()).length > 0;
    const noContent   = allZero && !anyImported;
    const allFiltered = allZero && anyImported;

    return { contentCounts, noContent, allFiltered, gmRestriction,
             isGM: game.user.isGM };
  }

  // Standard list pipeline: group by name. DROPDOWN labels
  // (cmLabel) always carry the source-book abbreviation, plus the ruleset year when
  // the active view spans both years -- "Dragonborn (PHB, 2014)" vs "(XPHB, 2024)"
  // (user request 2026-07-01: abbr always present, year before-gated on both-in-use).
  // One entry per name per YEAR is kept (same-year same-name copies collapse to the
  // first pack's). entry.name stays clean for the review step and the actor sheet.
  // Dedupe stays HERE, after the loader's source filters: deduping at load time
  // erased every 2024 copy of shared names, so 2024-only filters matched nothing
  // (live bug found 2026-07-01, CHECK6c "2024 races: 0").
  _listView(items) {
    const filtered = items;
    const bothYears = new Set(filtered.map(i => this._entryYear(i))).size > 1;
    const byName = new Map();
    for (const it of filtered) {
      const k = (it.name ?? "").toLowerCase();
      if (!byName.has(k)) byName.set(k, []);
      byName.get(k).push(it);
    }
    const out = [];
    for (const group of byName.values()) {
      const seenYear = new Set();
      for (const g of group) {
        const y = this._entryYear(g);
        if (seenYear.has(y)) continue;
        seenYear.add(y);
        const abbr = CMancerLoader._srcOf(g);
        const tag  = (abbr && abbr !== g.packId) ? CMancerLoader.displayAbbr(abbr) : y;
        out.push({ ...g, cmLabel: `${g.name} (${tag}${bothYears && tag !== y ? `, ${y}` : ""})` });
      }
    }
    out.sort((a, b) => a.cmLabel.localeCompare(b.cmLabel));
    return out;
  }

  /** Strip 5etools markup left in imported description HTML: {@tag a|b} (races.json
   *  style), @variantrule[Resistance|XPHB] / &Reference[rule=Darkvision] (Plutonium
   *  converter style). Display text is the first segment, key= prefixes dropped. */
  _stripImportTags(html) {
    if (!html) return html;
    // Reuse the shared brace-tag stripper ({@tag a|b}), then drop the Plutonium-converter
    // bracket forms (@variantrule[Resistance|XPHB], &Reference[rule=Darkvision]).
    return this._strip5eTags(html)
      .replace(/[@&][a-zA-Z]+\[([^\]]+)\]/g, (m, inner) =>
        inner.split("|")[0].replace(/^[a-zA-Z]+=/, ""));
  }

  /** First flavor paragraph of a named race entry (e.g. "Languages", "Draconic
   *  Ancestry") from the resolved races.json entries — used for the Roll20-style
   *  section text under the quick-fact headers. */
  _raceEntryText(data, namePattern) {
    for (const e of (data?.entries ?? [])) {
      if (!e?.name || !namePattern.test(e.name)) continue;
      const first = (e.entries ?? []).find(x => typeof x === "string");
      if (first) return this._stripImportTags(this._strip5eTags(first));
    }
    return "";
  }

  /** Roll20-style quick facts for the selected (imported) race. Returns a structured
   *  object (one slot per section so the template can interleave Alignment and the
   *  ancestry picker in Roll20's order), or null when nothing resolved. */
  async _raceQuickFacts(data = null) {
    let ability = null;
    try { data = data ?? await this._resolveRaceData(); } catch (e) {}
    if (!data) return null;
    try { ability = await this._raceAbilityData(data); } catch (e) {}
    const row = { ...(data.base ?? {}), ...(data.sub ?? {}) };
    const facts = { any: false };

    if (ability) {
      const parts = [];
      for (const [k, v] of Object.entries(ability.fixed ?? {})) {
        if (v) parts.push(`${CharacterMancerApp.ABILITY_LABELS[k]} +${v}`);
      }
      if (ability.choose) {
        const amts = ability.choose.amounts ?? null;
        const amtTxt = amts ? amts.map(a => `+${a}`).join("/") : `+${ability.choose.amount}`;
        parts.push(`${amtTxt} to ${ability.choose.count} abilit${ability.choose.count === 1 ? "y" : "ies"} of your choice`);
      }
      if (parts.length) { facts.asi = parts.join(", "); facts.any = true; }
    }

    const ct = row.creatureTypes?.length
      ? row.creatureTypes.map(c => typeof c === "string" ? c : c?.choose ? "your choice" : "").filter(Boolean).join(", ")
      : "Humanoid";
    facts.creatureType = ct.charAt(0).toUpperCase() + ct.slice(1);
    facts.any = true;

    const SIZE_NAMES = { T: "Tiny", S: "Small", M: "Medium", L: "Large", H: "Huge", G: "Gargantuan", V: "Varies" };
    if (row.size?.length) facts.size = row.size.map(s => SIZE_NAMES[s] ?? s).join(" or ");

    if (row.speed != null) {
      if (typeof row.speed === "number") facts.speed = `${row.speed} ft.`;
      else facts.speed = Object.entries(row.speed)
        .filter(([, v]) => v)
        .map(([k, v]) => `${k === "walk" ? "" : k + " "}${v === true ? "equal to walking" : v + " ft."}`)
        .join(", ");
    }

    if (row.darkvision) facts.darkvision = `${row.darkvision} ft.`;

    const lp = row.languageProficiencies?.[0];
    if (lp) {
      const langs = [];
      let anyCount = 0;
      for (const [k, v] of Object.entries(lp)) {
        if (k === "anyStandard" || k === "any") { anyCount += Number(v) || 0; continue; }
        if (v === true) langs.push(k.charAt(0).toUpperCase() + k.slice(1));
      }
      if (anyCount) langs.push(`plus ${anyCount} of your choice`);
      if (langs.length) facts.langProfs = langs.join(", ");
    }
    // Roll20 shows the languages flavor sentence above the proficiency list
    facts.langText = this._raceEntryText(data, /^languages?$/i);
    if (facts.langProfs || facts.langText) facts.any = true;

    return facts.any ? facts : null;
  }

  // ── Custom content helpers (shared by the Race/Class/Background forms) ───

  _customState(scope) {
    return this._customHolder(scope)?.custom ?? null;
  }

  _customHolder(scope) {
    if (scope === "race") return this._wiz.race;
    if (scope === "cls")  return this._wiz.cls;
    if (scope === "bg")   return this._wiz.background;
    return null;
  }

  /** Template context for a custom form's shared parts (proficiency + feature rows). */
  _customFormCtx(scope) {
    const st = this._customState(scope);
    if (!st) return null;
    const typeOptions = Object.entries(CharacterMancerApp.PROF_TYPES).map(([key, label]) => ({ key, label }));
    const skillOptions = Object.entries(CharacterMancerApp.SKILL_KEYS).map(([key, label]) => ({ key, label }));
    return {
      scope,
      name: st.name ?? "",
      profRows: (st.profs ?? []).map((p, idx) => ({
        idx,
        type: p.type,
        value: p.value ?? "",
        isSkill: p.type === "skill",
        typeOptions: typeOptions.map(t => ({ ...t, selected: t.key === p.type })),
        skillOptions: skillOptions.map(s => ({ ...s, selected: s.key === p.value }))
      })),
      featureRows: (st.features ?? []).map((f, idx) => ({ idx, name: f.name ?? "", desc: f.desc ?? "" }))
    };
  }

  /** Shared listeners for the custom forms' name/proficiency/feature controls.
   *  Text inputs write state without re-rendering (keeps focus); row add/remove and
   *  type switches re-render. */
  _listenCustomCommon(html) {
    html.querySelectorAll("[data-cx-scope]").forEach(box => {
      const scope = box.dataset.cxScope;
      const st = this._customState(scope);
      if (!st) return;

      box.querySelector("[data-cx-name]")?.addEventListener("input", ev => {
        st.name = ev.target.value;
        const holder = this._customHolder(scope);
        if (holder?.entry) {
          holder.entry.name = ev.target.value.trim() ||
            (scope === "race" ? "Custom Race" : scope === "cls" ? "Custom Class" : "Custom Background");
        }
      });

      box.querySelectorAll("[data-cx-prof-type]").forEach(sel =>
        sel.addEventListener("change", ev => {
          const row = st.profs[parseInt(sel.dataset.idx)];
          if (!row) return;
          row.type = ev.target.value;
          row.value = "";
          this.render();
        })
      );
      box.querySelectorAll("[data-cx-prof-value]").forEach(el =>
        el.addEventListener(el.tagName === "SELECT" ? "change" : "input", ev => {
          const row = st.profs[parseInt(el.dataset.idx)];
          if (row) row.value = ev.target.value;
        })
      );
      box.querySelector("[data-cx-prof-add]")?.addEventListener("click", () => {
        (st.profs ??= []).push({ type: "skill", value: "" });
        this.render();
      });
      box.querySelectorAll("[data-cx-prof-del]").forEach(btn =>
        btn.addEventListener("click", () => {
          st.profs.splice(parseInt(btn.dataset.idx), 1);
          this.render();
        })
      );

      box.querySelectorAll("[data-cx-feat-name]").forEach(el =>
        el.addEventListener("input", ev => {
          const row = st.features[parseInt(el.dataset.idx)];
          if (row) row.name = ev.target.value;
        })
      );
      box.querySelectorAll("[data-cx-feat-desc]").forEach(el =>
        el.addEventListener("input", ev => {
          const row = st.features[parseInt(el.dataset.idx)];
          if (row) row.desc = ev.target.value;
        })
      );
      box.querySelector("[data-cx-feat-add]")?.addEventListener("click", () => {
        (st.features ??= []).push({ name: "", desc: "" });
        this.render();
      });
      box.querySelectorAll("[data-cx-feat-del]").forEach(btn =>
        btn.addEventListener("click", () => {
          st.features.splice(parseInt(btn.dataset.idx), 1);
          this.render();
        })
      );
    });
  }

  async _ctxRace() {
    if (!this._lists.races) this._lists.races = this._listView(await CMancerLoader.getRaces());
    const races    = this._lists.races;
    const selected = this._wiz.race?.entry ?? null;
    const isCustom = !!this._wiz.race?.custom;

    let subraces = [];
    if (selected && !isCustom) {
      // Subraces are also type:race, so they're the very same list filtered by
      // requirements — reuse _lists.races rather than rebuilding an identical array.
      this._lists.subraces ??= this._lists.races;
      subraces = this._lists.subraces.filter(r => {
        const req = r.system?.requirements ?? "";
        return req.toLowerCase().includes((selected.name ?? "").toLowerCase());
      });
    }

    const descHTML = this._stripImportTags(this._wiz.race?.doc
      ? (this._wiz.race.subraceDoc?.system?.description?.value ?? this._wiz.race.doc.system?.description?.value ?? "")
      : "");

    // Resolve the race data ONCE and share it across quick-facts and the kind intro
    // (both used to resolve it independently — up to three scans of races.json per render).
    let resolvedRace = null;
    if (this._wiz.race?.doc) {
      try { resolvedRace = await this._resolveRaceData(); } catch (e) {}
    }

    // Roll20-style quick-facts summary (imported races only; customs show their form)
    const quickFacts = resolvedRace ? await this._raceQuickFacts(resolvedRace) : null;

    // Cache the choose-style bonus count as soon as a race is picked (the Abilities step
    // normally does this, but a player who jumps straight to Review/Finish would otherwise
    // leave a choose-only lineage's bonus at a silent zero with no warning).
    try {
      const ab = resolvedRace ? await this._raceAbilityData(resolvedRace) : null;
      this._wiz.abilities.raceBonusCount   = ab?.choose?.count   ?? 0;
      this._wiz.abilities.raceBonusAmount  = ab?.choose?.amount  ?? 1;
      this._wiz.abilities.raceBonusAmounts = ab?.choose?.amounts ?? [];
    } catch (e) {}

    // In-description "kind" choice (Dragonborn ancestry, Tiefling legacy, …)
    const kindData = this._wiz.race?.doc
      ? this._raceKindData(this._wiz.race.subraceDoc ?? this._wiz.race.doc)
      : null;
    const selectedKind = this._wiz.race?.kind ?? null;
    const kindDetail   = selectedKind
      ? (kindData?.options.find(o => o.name === selectedKind)?.detail ?? "")
      : "";
    // Roll20 shows the choice's explainer sentence above the dropdown
    const kindIntro = (kindData && resolvedRace)
      ? this._raceEntryText(resolvedRace, /ancestr|legac|lineage|dragon/i)
      : "";

    // Custom race form context
    let custom = null;
    if (isCustom) {
      const st = this._wiz.race.custom;
      custom = {
        ...this._customFormCtx("race"),
        bonusRows: CharacterMancerApp.ABILITY_KEYS.map(k => ({
          key: k, label: CharacterMancerApp.ABILITY_LABELS[k], value: st.bonuses?.[k] ?? 0
        })),
        creatureType: st.creatureType ?? "Humanoid",
        speed: st.speed ?? 30,
        sizeOptions: Object.entries(CharacterMancerApp.SIZE_OPTIONS).map(([key, label]) => ({
          key, label, selected: key === (st.size ?? "med")
        }))
      };
    }

    // Racial trait feature cards (imported races only; customs list their own form)
    const raceFeatures = (this._wiz.race?.doc && !isCustom) ? await this._raceFeatureList() : [];
    // Language choices the race grants (fixed grants + choose-a-language dropdowns)
    const langChoice = (this._wiz.race && !isCustom)
      ? await this._langChoiceCtx("race") : { fixedLabels: [], choose: 0, slots: [] };

    return { races, selected, isCustom, custom, subraces,
             selectedSubrace: this._wiz.race?.subraceEntry ?? null, descHTML, quickFacts,
             kindData, selectedKind, kindDetail, kindIntro, raceFeatures, langChoice,
             alignment: this._wiz.alignment, alignments: CharacterMancerApp.ALIGNMENTS };
  }

  /** Detect an in-description "kind" choice table on a race document -- e.g. Dragonborn's
   *  "Draconic Ancestry" (2014 PHB: Dragon / Damage Type / Breath Weapon) or "Draconic
   *  Ancestors" (2024 XPHB: Dragon / Damage Type) -- confirmed against Plutonium's own
   *  races.json 2026-07-01: these choices exist ONLY as tables inside the description
   *  entries, never as separate subrace items or structured advancement. Returns
   *  { label, options: [{ name, detail }] } or null when the race has no such table. */
  _raceKindData(doc) {
    const html = doc?.system?.description?.value ?? "";
    if (!html) return null;
    const tmp = document.createElement("div");
    tmp.innerHTML = html;
    const PATTERN = /ancestr|legac|lineage|dragon/i;
    for (const table of tmp.querySelectorAll("table")) {
      const caption = table.querySelector("caption")?.textContent?.trim() ?? "";
      const headerCells = Array.from(table.querySelectorAll("thead th, tr:first-child th, tr:first-child td"))
        .map(h => h.textContent.trim());
      if (!(PATTERN.test(caption) || PATTERN.test(headerCells[0] ?? ""))) continue;
      // Without a <thead>, the header row lands inside the implicit tbody -- skip it.
      let bodyRows = Array.from(table.querySelectorAll("tbody tr"));
      if (!table.querySelector("thead") && bodyRows.length) bodyRows = bodyRows.slice(1);
      const rows = bodyRows
        .map(tr => Array.from(tr.querySelectorAll("td")).map(td => td.textContent.trim()))
        .filter(cells => cells.length >= 2 && cells[0]);
      if (rows.length < 3) continue; // real kind tables have many rows; avoids false positives
      const detailLabels = headerCells.slice(1);
      const options = rows.map(cells => ({
        name:   cells[0],
        detail: cells.slice(1).map((c, i) => detailLabels[i] ? `${detailLabels[i]}: ${c}` : c).join(" · ")
      }));
      return { label: caption || headerCells[0] || "Ancestry", options };
    }
    return null;
  }

  /** Extract skill-proficiency choices from the dnd5e advancement array (v3+).
   *  On PREPARED documents choice.pool (and grants) are SETS, not arrays -- confirmed
   *  live 2026-07-01 (Bard: JSON.stringify showed {}); Array.from() handles both.
   *  Counts are SUMMED across all level-1 skill choices (some Plutonium classes split
   *  the pick into multiple choice entries). */
  _skillsFromAdvancement(doc) {
    let number = 0;
    const keys = new Set();
    for (const entry of (doc?.system?.advancement ?? [])) {
      if (entry.type !== "Trait" || (entry.level ?? 1) > 1) continue;
      for (const choice of (entry.configuration?.choices ?? [])) {
        const pool = Array.from(choice?.pool ?? []);
        const skillKeys = pool
          .filter(p => typeof p === "string" && p.startsWith("skills:"))
          .map(p => p.slice("skills:".length));
        if (skillKeys.length) {
          number += choice.count ?? 1;
          skillKeys.forEach(k => keys.add(k));
        }
      }
    }
    return number > 0 ? { number, choices: [...keys] } : null;
  }

  /** Cached class entry from Plutonium's per-class JSON (shared by equipment + skills). */
  async _classJsonEntry() {
    const clsDoc = this._wiz.cls?.doc;
    if (!clsDoc) return null;
    if (this._lists.clsJson?.__for === clsDoc.uuid) return this._lists.clsJson.entry;
    try {
      const clsName = clsDoc.name;
      const src = (clsDoc.flags?.plutonium?.source ?? "PHB").toUpperCase();
      const index = await CharacterMancerApp._dataJson("class/index.json");
      const file = index[clsName.toLowerCase()];
      if (!file) return null;
      const data = await CharacterMancerApp._dataJson(`class/${file}`);
      const entry = (data.class ?? []).find(c => c.name === clsName && (c.source ?? "PHB").toUpperCase() === src)
                 ?? (data.class ?? []).find(c => c.name === clsName);
      this._lists.clsJson = { __for: clsDoc.uuid, entry: entry ?? null };
      return entry ?? null;
    } catch(e) { return null; }
  }

  /** The class's skill choice straight from 5etools startingProficiencies -- Plutonium's
   *  Trait advancement under-reports some classes (Bard 2014 emits count 1 for "any 3"),
   *  so this is the authoritative count when it's larger. Handles both shapes:
   *  skills: [{any: 3}] and skills: [{choose: {from: [...], count: n}}]. */
  async _classSkillChoice() {
    const entry = await this._classJsonEntry();
    const sk = entry?.startingProficiencies?.skills?.[0];
    if (!sk) return null;
    if (typeof sk.any === "number") {
      return { count: sk.any, from: Object.keys(CharacterMancerApp.SKILL_KEYS) };
    }
    if (sk.choose?.from?.length) {
      const from = sk.choose.from.map(n => CharacterMancerApp._skillNameToKey(n)).filter(Boolean);
      return { count: sk.choose.count ?? 1,
               from: from.length ? from : Object.keys(CharacterMancerApp.SKILL_KEYS) };
    }
    return null;
  }

  /** The selected class's full data blob (class[], classFeature[], subclassFeature[])
   *  from the bundled Plutonium-format file. Cached per class doc. */
  async _classDataBlob() {
    const clsDoc = this._wiz.cls?.doc;
    if (!clsDoc) return null;
    if (this._lists.clsBlob?.__for === clsDoc.uuid) return this._lists.clsBlob.data;
    try {
      const index = await CharacterMancerApp._dataJson("class/index.json");
      const file = index[clsDoc.name.toLowerCase()];
      if (!file) return null;
      const data = await CharacterMancerApp._dataJson(`class/${file}`);
      this._lists.clsBlob = { __for: clsDoc.uuid, data };
      return data;
    } catch (e) { return null; }
  }

  /** Full level-by-level class (and picked-subclass) feature list for the "deep dive"
   *  preview on the Class step. Each entry: { level, name, kind, subclassName?, html }. */
  async _classFeatureList() {
    const clsDoc = this._wiz.cls?.doc;
    if (!clsDoc) return [];
    const data = await this._classDataBlob();
    if (!data) return [];
    const clsName = clsDoc.name;
    const src = (clsDoc.flags?.plutonium?.source ?? "PHB").toUpperCase();
    const out = [];
    // Same row set the finish uses: progression rows only (a feature's sub-options are
    // inlined into its text), no ASI / subclass-placeholder rows.
    for (const r of CMancerFeatures.classRows(data, clsName, src)) {
      if (!r.inProgression || /^ability score improvement$/i.test(r.name)) continue;
      if (r.gain && (r.level !== r.pickLevel || /\bsubclass\b/i.test(r.name) || /\bfeatures?$/i.test(r.name))) continue;
      out.push({ level: r.level, name: r.name, kind: "class",
                 html: this._renderEntriesHTML(r.row.entries ?? [], data) });
    }
    const sc = this._wiz.cls?.subclass;
    const scFlags = sc?.doc?.flags?.["character-mancer"];
    if (scFlags) {
      for (const r of CMancerFeatures.subclassRows(data, clsName, scFlags, sc.doc.name)) {
        if (r.header) continue;
        out.push({ level: r.level, name: r.name, kind: "subclass", subclassName: sc.doc.name,
                   html: this._renderEntriesHTML(r.row.entries ?? [], data) });
      }
    }
    out.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
    return out;
  }

  /** Racial trait feature cards (Darkvision, Draconic Ancestry, …) for the Race step —
   *  the same set the headless finish embeds. Each entry: { name, html }. */
  async _raceFeatureList() {
    const doc = this._wiz.race?.subraceDoc ?? this._wiz.race?.doc;
    if (!doc) return [];
    let data = null;
    try { data = await this._resolveRaceData(); } catch (e) {}
    if (!data) return [];
    return this._raceTraitEntries(data).map(e => ({ name: e.name, html: this._renderEntriesHTML(e.entries ?? []) }));
  }

  async _ctxClass() {
    await this._ensureBgData(); // background-granted skills grey out class options
    if (!this._lists.classes) {
      try { this._lists.classes = this._listView(await CMancerLoader.getClasses()); }
      catch(e) { console.error("CharacterMancer | getClasses failed:", e); this._lists.classes = []; }
    }
    const classes  = this._lists.classes ?? [];
    const selected = this._wiz.cls?.entry ?? null;
    const descHTML = this._stripImportTags(this._wiz.cls?.doc?.system?.description?.value ?? "");
    const allSkillKeys = CharacterMancerApp.SKILL_KEYS;
    // dnd5e 2.x: system.skills.{number,choices}; dnd5e 3.x+: advancement Trait entry
    let skillNumber = this._wiz.cls?.doc?.system?.skills?.number ?? 0;
    let allowedKeys = this._wiz.cls?.doc?.system?.skills?.choices ?? [];
    if (skillNumber === 0) {
      const fromAdv = this._skillsFromAdvancement(this._wiz.cls?.doc);
      if (fromAdv) { skillNumber = fromAdv.number; allowedKeys = fromAdv.choices; }
    }
    // Source JSON knows better than Plutonium's advancement for some classes
    if (this._wiz.cls?.doc) {
      try {
        const sp = await this._classSkillChoice();
        if (sp && sp.count > skillNumber) { skillNumber = sp.count; allowedKeys = sp.from; }
      } catch(e) {}
    }
    const keyPool        = allowedKeys.length ? allowedKeys : Object.keys(allSkillKeys);
    // Forced-beats-chosen (Roll20): if the background FORCES a skill the player already
    // chose for the class, free the class pick so the slot isn't wasted on a duplicate.
    const bgFixedSkills  = new Set(this._bgSkillProfs().fixed ?? []);
    if (this._wiz.cls?.skills?.some(s => s && bgFixedSkills.has(s))) {
      this._wiz.cls.skills = this._wiz.cls.skills.filter(s => !bgFixedSkills.has(s));
    }
    // Skills already granted by the background are disabled here (Roll20 does the
    // same) so a player can't waste a class pick on a duplicate.
    const bgSkillSet     = new Set(this._bgGrantedSkills());
    const allowedSkills  = keyPool.map(k => ({
      key: k,
      label: allSkillKeys[k] ?? k,
      fromBg: bgSkillSet.has(k)
    })).sort((a, b) => a.label.localeCompare(b.label));
    const selectedSkills = this._wiz.cls?.skills ?? [];
    const skillSlots     = Array.from({ length: skillNumber }, (_, i) => ({
      slot: i, value: selectedSkills[i] ?? ""
    }));
    const hitDie = this._clsHitDie();

    // Class header facts (Roll20-style): max HP at level 1, the class's primary/
    // suggested abilities, and its spellcasting ability — read from the class JSON.
    const clsJson = this._wiz.cls?.doc ? await this._classJsonEntry() : null;
    const A = CharacterMancerApp.ABILITY_LABELS;
    const hpAtL1 = clsJson?.hd?.faces ?? (hitDie || null);
    const suggestedAbilities = (clsJson?.primaryAbility ?? [])
      .flatMap(o => Object.keys(o || {}).filter(k => o[k]))
      .map(k => A[k] ?? k);
    const spellcastingAbility = clsJson?.spellcastingAbility
      ? (A[clsJson.spellcastingAbility] ?? clsJson.spellcastingAbility) : null;
    // Class-flavored subclass name ("Divine Domain", "Sorcerous Origin", …) instead
    // of a generic "Subclass"; the class JSON carries it as `subclassTitle`.
    const subclassLabel = clsJson?.subclassTitle || "Subclass";

    // Subclass picker -- shown only when THIS class chooses its subclass at level 1
    // (2014 Cleric/Sorcerer/Warlock; every 2024 class defers to level 3). Subclass
    // items are built by subclasses-manual-import.js and tagged with
    // flags["character-mancer"] = { className, classSource, shortName, pickLevel }.
    let subclasses = [];
    let subclassRequired = false;
    if (this._wiz.cls?.doc) {
      const pickLevel = await this._subclassPickLevel();
      if (pickLevel === 1) {
        subclassRequired = true;
        this._wiz.cls.subclassRequired = true; // read by the (sync) review warnings
        const clsName = this._wiz.cls.doc.name;
        const clsSrc  = (this._wiz.cls.doc.flags?.plutonium?.source ?? "PHB").toUpperCase();
        const all = await CMancerLoader.getSubclasses();
        subclasses = all.filter(s => {
          const f = s.flags?.["character-mancer"];
          return f?.className === clsName &&
                 (f?.classSource ?? "PHB").toUpperCase() === clsSrc;
        }).sort((a, b) => a.name.localeCompare(b.name));
      }
    }
    const selectedSubclass = this._wiz.cls?.subclass?.entry ?? null;
    // Subclass lore — so the right panel becomes responsive to the subclass pick
    // (Roll20 shows the chosen domain/archetype's own details, not just the class's).
    const subclassDescHTML = this._wiz.cls?.subclass?.doc
      ? this._stripImportTags(this._wiz.cls.subclass.doc.system?.description?.value ?? "") : "";

    // Custom class form context
    const isCustom = !!this._wiz.cls?.custom;
    let custom = null;
    if (isCustom) {
      const st = this._wiz.cls.custom;
      custom = {
        ...this._customFormCtx("cls"),
        dieOptions: [6, 8, 10, 12].map(d => ({ die: d, label: `d${d}`, selected: st.hitDie === d })),
        saveRows: CharacterMancerApp.ABILITY_KEYS.map(k => ({
          key: k, label: CharacterMancerApp.ABILITY_LABELS[k], checked: !!st.saves?.[k]
        })),
        abilityOptions: ["int", "wis", "cha"].map(k => ({
          key: k, label: CharacterMancerApp.ABILITY_LABELS[k], selected: st.spellAbility === k
        })),
        progressionOptions: [
          { key: "none", label: "None (non-caster)" },
          { key: "half", label: "Half caster (Paladin-style)" },
          { key: "full", label: "Full caster (Wizard-style)" },
          { key: "pact", label: "Pact magic (Warlock-style)" }
        ].map(o => ({ ...o, selected: (st.spellProgression ?? "none") === o.key }))
      };
    }

    // Level-by-level feature "deep dive" (imported classes only; customs list their own)
    const featureList = (this._wiz.cls?.doc && !isCustom) ? await this._classFeatureList() : [];

    return { classes, selected, isCustom, custom, descHTML, skillNumber, allowedSkills, selectedSkills, skillSlots, hitDie,
             hpAtL1, suggestedAbilities, spellcastingAbility, subclassLabel, subclassDescHTML,
             subclasses, subclassRequired, selectedSubclass, featureList };
  }

  /** The level at which the selected class picks its subclass (from the class JSON's
   *  classFeatures refs flagged gainSubclassFeature), or null when unknown. */
  async _subclassPickLevel() {
    const entry = await this._classJsonEntry();
    for (const ref of (entry?.classFeatures ?? [])) {
      const isGain = typeof ref === "object" && ref?.gainSubclassFeature;
      if (!isGain) continue;
      const str = typeof ref.classFeature === "string" ? ref.classFeature : "";
      const lvl = CMancerFeatures.refLevel(str, 3); // Name|Class|Src|Level[|Src] (EFA adds a 5th segment)
      return Number.isFinite(lvl) ? lvl : null;
    }
    return null;
  }

  async _ctxAbilities() {
    const wiz    = this._wiz.abilities;
    const keys   = CharacterMancerApp.ABILITY_KEYS;
    const labels = CharacterMancerApp.ABILITY_LABELS;
    const arr    = CharacterMancerApp.STANDARD_ARRAY;
    const costs  = CharacterMancerApp.POINT_BUY_COSTS;

    // Point buy remaining
    let pointsSpent = 0;
    if (wiz.method === "pointbuy") {
      for (const k of keys) pointsSpent += costs[wiz.scores[k]] ?? 0;
    }
    const pointsRemaining = CharacterMancerApp.POINT_BUY_BUDGET - pointsSpent;

    // Which standard array values are still unassigned
    const usedValues = Object.values(wiz.assigned).filter(v => v !== null);
    const availableValues = arr.filter(v => !usedValues.includes(v));

    // Roll mode: the pool is assigned by INDEX so duplicate rolls stay distinct
    const pool         = wiz.rolledPool ?? null;
    const rollAssigned = wiz.rollAssigned ?? {};
    const rollOptions  = pool ? pool.map((v, i) => ({ idx: i, value: v })) : [];
    const usedIdxs     = Object.values(rollAssigned).filter(v => v != null);
    const availableRolls = pool ? pool.filter((v, i) => !usedIdxs.includes(i)) : [];

    const abilities = keys.map(k => {
      let score = null;
      if (wiz.method === "standard")   score = wiz.assigned[k] ?? null;
      else if (wiz.method === "roll")  score = (pool && rollAssigned[k] != null) ? pool[rollAssigned[k]] : null;
      else                             score = wiz.scores[k];
      // Point-buy affordability: grey the +/- when at a bound or when the next step
      // costs more than the points remaining (Roll20 disables unaffordable steps).
      const pbCur = wiz.scores[k] ?? 8;
      const pbNextCost = (costs[pbCur + 1] ?? Infinity) - (costs[pbCur] ?? 0);
      return {
        key:         k,
        label:       labels[k],
        score,
        assignedIdx: wiz.method === "roll" ? (rollAssigned[k] ?? null) : null,
        modifier:    score != null ? Math.floor((score - 10) / 2) : null,
        pbCanDec:    wiz.method === "pointbuy" && pbCur > 8,
        pbCanInc:    wiz.method === "pointbuy" && pbCur < 15 && pointsRemaining >= pbNextCost
      };
    });

    return { method: wiz.method, abilities, arr, availableValues, pointsRemaining, costs,
             scores: wiz.scores, assigned: wiz.assigned,
             pool, rollOptions, availableRolls,
             bgBonus: this._ctxBgBonus(),
             raceBonus: await this._ctxRaceBonus(),
             prefilled: wiz.prefilled ?? null };
  }

  /** Context for the 2024 background ability-bonus choice UI on the Abilities step.
   *  Options are limited to the background's three listed abilities, matching the
   *  2024 rule (+2/+1 to two of them, or +1 to all three). */
  _ctxBgBonus() {
    const keys = this._bgBonusKeys();
    if (!keys.length) return { active: false };
    const { mode, plus2, plus1, plus111 } = this._resolveBgBonus(keys);
    const LABELS = CharacterMancerApp.ABILITY_LABELS;
    const many   = keys.length > 3; // custom bg (all six) → the +1×3 mode needs pickers
    // Each +1 picker disables the abilities chosen in the OTHER two slots, so three
    // distinct picks are enforced (no duplicate can collapse a bonus away).
    const optsExcluding = (...taken) => {
      const skip = new Set(taken);
      return keys.map(k => ({ key: k, label: LABELS[k], disabled: skip.has(k) }));
    };
    const slots111 = many ? [
      { name: "bgBonus111a", value: plus111[0], options: optsExcluding(plus111[1], plus111[2]) },
      { name: "bgBonus111b", value: plus111[1], options: optsExcluding(plus111[0], plus111[2]) },
      { name: "bgBonus111c", value: plus111[2], options: optsExcluding(plus111[0], plus111[1]) },
    ] : null;
    return {
      active:  true,
      bgName:  this._wiz.background?.entry?.name ?? "background",
      options: keys.map(k => ({ key: k, label: LABELS[k] })),
      mode, plus2, plus1, many, slots111,
      plus111Labels: plus111.map(k => LABELS[k]),
      is21:  mode === "21",
      is111: mode === "111"
    };
  }

  /** Parse personality/ideal/bond/flaw/specialty trait tables from a background document.
   *  Checks Plutonium flag data (structured JSON) first, then falls back to description HTML. */
  _parseTraitsFromDescription(doc) {
    // Docs carry no flag data; the stashed backgrounds.json entry has the same shape
    const flagData = doc.flags?.["plutonium"]?.data ?? doc.flags?.["5etools"]?.data
                  ?? (doc === this._wiz.background?.doc ? this._wiz.background?.bgData : null);
    if (flagData?.entries) {
      const result = { personality: [], ideal: [], bond: [], flaw: [], specialty: [] };
      const chars = flagData.entries.find(e => e.name === "Suggested Characteristics");
      if (chars) {
        for (const t of (chars.entries ?? [])) {
          if (t.type !== "table") continue;
          const label = (t.caption ?? t.colLabels?.[1] ?? "").toLowerCase();
          const rows  = (t.rows ?? []).map(r => String(r[1] ?? "").trim()).filter(Boolean);
          if (label.includes("personality")) result.personality = rows;
          else if (label.includes("ideal"))  result.ideal       = rows;
          else if (label.includes("bond"))   result.bond        = rows;
          else if (label.includes("flaw"))   result.flaw        = rows;
        }
      }
      const spec = flagData.entries.find(e => e.name === "Specialty" || e.name === "Variant");
      if (spec) {
        for (const t of (spec.entries ?? [])) {
          if (t.type !== "table") continue;
          result.specialty = (t.rows ?? []).map(r => String(r[1] ?? "").trim()).filter(Boolean);
        }
      }
      if (result.personality.length) return result;
    }
    // Fallback: parse description HTML
    const html = doc?.system?.description?.value ?? "";
    if (!html) return null;
    const tmp = document.createElement("div");
    tmp.innerHTML = html;
    const result = { personality: [], ideal: [], bond: [], flaw: [], specialty: [] };
    for (const table of tmp.querySelectorAll("table")) {
      const headers = Array.from(table.querySelectorAll("thead tr th, tr:first-child th, tr:first-child td"))
        .map(h => h.textContent.trim().toLowerCase());
      const label = headers.find(h =>
        h.includes("personality") || h.includes("ideal") || h.includes("bond") ||
        h.includes("flaw") || h.includes("specialty") || h.includes("variant")
      ) ?? "";
      const rows = Array.from(table.querySelectorAll("tbody tr"))
        .map(r => { const c = r.querySelectorAll("td"); return c.length >= 2 ? c[1].textContent.trim() : null; })
        .filter(Boolean);
      if (!rows.length) continue;
      if (label.includes("personality")) result.personality = rows;
      else if (label.includes("ideal"))  result.ideal       = rows;
      else if (label.includes("bond"))   result.bond        = rows;
      else if (label.includes("flaw"))   result.flaw        = rows;
      else if (label.includes("specialty") || label.includes("variant")) result.specialty = rows;
    }
    return result;
  }

  /** Fetch-and-stash the background's raw 5etools entry from Plutonium's
   *  backgrounds.json. Imported background DOCS carry no flag data (only
   *  page/source/hash/propDroppable -- confirmed live 2026-07-01), so structured
   *  fields (skillProficiencies, startingEquipment, entries) must come from the
   *  source JSON. Stashed on _wiz.background.bgData so sync callers (the review
   *  step) can read it without awaiting. */
  async _ensureBgData() {
    const bg = this._wiz.background;
    if (!bg?.doc || bg.bgData !== undefined) return;
    try {
      if (!CharacterMancerApp._BG_JSON) {
        CharacterMancerApp._BG_JSON = await CharacterMancerApp._dataJson("backgrounds.json");
      }
      const src  = (bg.doc.flags?.plutonium?.source ?? "").toUpperCase();
      const list = CharacterMancerApp._BG_JSON.background ?? [];
      let row = list.find(b => b.name === bg.doc.name && (b.source ?? "").toUpperCase() === src)
             ?? list.find(b => b.name === bg.doc.name)
             ?? null;
      // Dereference _copy variants ONE level (BGDIA/EGW/PHB-variant backgrounds carry
      // no fields of their own -- audit 2026-07-01; _mod transformations not applied)
      if (row?._copy) {
        const p = list.find(b => b.name === row._copy.name &&
          (b.source ?? "").toUpperCase() === (row._copy.source ?? "").toUpperCase());
        if (p) {
          row = { ...p, ...row,
                  entries: row.entries ?? p.entries,
                  skillProficiencies: row.skillProficiencies ?? p.skillProficiencies,
                  startingEquipment: row.startingEquipment ?? p.startingEquipment,
                  ability: row.ability ?? p.ability,
                  feats: row.feats ?? p.feats,
                  _copy: undefined };
        }
      }
      bg.bgData = row;
    } catch(e) {
      bg.bgData = null;
      console.warn("character-mancer | backgrounds.json fetch failed:", e);
    }
  }

  /** Background skill proficiencies from the stashed 5etools data
   *  (e.g. Acolyte {insight, religion}, Haunted One {choose:{from:[...], count:2}}).
   *  Returns { fixed: [dnd5e keys], choose: { from:[keys], count } | null }. */
  _bgSkillProfs() {
    const sp = this._wiz.background?.bgData?.skillProficiencies?.[0];
    if (!sp) return { fixed: [], choose: null };
    const fixed = [];
    let choose = null;
    for (const [k, v] of Object.entries(sp)) {
      if (k === "choose" && v?.from?.length) {
        const from = v.from.map(n => CharacterMancerApp._skillNameToKey(n)).filter(Boolean);
        if (from.length) choose = { from, count: v.count ?? 1 };
      } else if (k === "any" && typeof v === "number") {
        // e.g. Custom Background|PHB: {any: 2} = choose N from all skills
        choose = { from: Object.keys(CharacterMancerApp.SKILL_KEYS), count: v };
      } else if (v === true) {
        const key = CharacterMancerApp._skillNameToKey(k);
        if (key) fixed.push(key);
      }
    }
    return { fixed, choose };
  }

  /** All skills the background grants right now (fixed + the player's picks). */
  _bgGrantedSkills() {
    const profs = this._bgSkillProfs();
    const picks = (this._wiz.background?.skillPicks ?? []).filter(Boolean);
    return [...new Set([...profs.fixed, ...picks])];
  }

  async _ctxBackground() {
    await this._ensureBgData();
    if (!this._lists.backgrounds) this._lists.backgrounds = this._listView(await CMancerLoader.getBackgrounds());
    const backgrounds = this._lists.backgrounds;
    const selected    = this._wiz.background?.entry ?? null;
    const descHTML    = this._stripImportTags(this._wiz.background?.doc?.system?.description?.value ?? "");
    const doc         = this._wiz.background?.doc ?? null;
    const parsed      = doc ? this._parseTraitsFromDescription(doc) : null;
    const sels        = this._wiz.background?.traitSels ?? {};
    const real = {
      personality: parsed?.personality ?? [], ideal: parsed?.ideal ?? [],
      bond: parsed?.bond ?? [], flaw: parsed?.flaw ?? [], specialty: parsed?.specialty ?? []
    };
    const hasReal = (real.personality.length + real.ideal.length + real.bond.length + real.flaw.length) > 0;
    // 2024 backgrounds (and many others) print no Suggested Characteristics — fall back
    // to a generic set so P/I/B/F dropdowns + roll buttons still appear for every one.
    const traitsGeneric = !!doc && !hasReal;
    const traits = hasReal ? real
      : (doc ? { ...CharacterMancerApp.GENERIC_TRAITS, specialty: [] } : real);
    const hasTraits = !!doc &&
      (traits.personality.length + traits.ideal.length + traits.bond.length + traits.flaw.length) > 0;

    // Skill proficiencies: fixed ones shown as text, choose-style as dropdowns.
    // Skills the class step already took are disabled to avoid wasted duplicates.
    const profs = doc ? this._bgSkillProfs() : { fixed: [], choose: null };
    const classSkills = new Set((this._wiz.cls?.skills ?? []).filter(Boolean));
    const picks = this._wiz.background?.skillPicks ?? [];
    const bgSkills = {
      fixedLabels: profs.fixed.map(k => CharacterMancerApp.SKILL_KEYS[k] ?? k),
      choose: profs.choose ? {
        count: profs.choose.count,
        slots: Array.from({ length: profs.choose.count }, (_, i) => ({
          slot: i,
          value: picks[i] ?? "",
          options: profs.choose.from.map(k => ({
            key: k,
            label: CharacterMancerApp.SKILL_KEYS[k] ?? k,
            takenByClass: classSkills.has(k),
            pickedElsewhere: picks.includes(k) && picks[i] !== k
          }))
        }))
      } : null
    };

    // Language choices the background grants (Acolyte = 2 of your choice, etc.)
    const langChoice = (this._wiz.background && !this._wiz.background.custom)
      ? await this._langChoiceCtx("bg") : { fixedLabels: [], choose: 0, slots: [] };

    return {
      backgrounds, selected, descHTML, hasTraits, traitsGeneric, bgSkills, langChoice,
      isCustom: !!this._wiz.background?.custom,
      custom:   this._wiz.background?.custom
                  ? { ...this._customFormCtx("bg"),
                      // 2024 race in play → the background carries the +2/+1 (or +1×3);
                      // the same choice also appears on the Abilities step, shared state.
                      bgBonus: this._ctxBgBonus() }
                  : null,
      personality: traits?.personality ?? [],
      ideal:       traits?.ideal ?? [],
      bond:        traits?.bond ?? [],
      flaw:        traits?.flaw ?? [],
      specialty:   traits?.specialty ?? [],
      selTrait1:   sels.trait1    ?? "",
      selTrait2:   sels.trait2    ?? "",
      selIdeal:    sels.ideal     ?? "",
      selBond:     sels.bond      ?? "",
      selFlaw:     sels.flaw      ?? "",
      selSpec:     sels.specialty ?? "",
    };
  }

  // ── Starting equipment (rebuilt 2026-07-01) ──────────────────────────────
  // The old implementation read doc.system.startingEquipment, which Plutonium NEVER
  // populates (always []) -- the real data lives in Plutonium's source JSON:
  // classes carry startingEquipment.defaultData (2014: {a,b,c,_} groups; 2024: {A,B}),
  // backgrounds carry the same group shape in flags.plutonium.data.startingEquipment.
  // Entries are "name|source" strings, {item, quantity, displayName, containsValue},
  // {equipmentType: "weaponSimple"...} (player picks an actual item of that type),
  // {value: copper} gold, or {special: "..."} flavor-only items.

  async _classEquipRaw() {
    return (await this._classJsonEntry())?.startingEquipment ?? null;
  }

  _bgEquipRaw() {
    const se = this._wiz.background?.bgData?.startingEquipment;
    if (!se) return null;
    return Array.isArray(se) ? se : [se];
  }

  _normEquipEntry(e) {
    if (typeof e === "string") {
      const [name] = e.split("|");
      return { kind: "item", name, lookupName: name, qty: 1, containsGp: 0 };
    }
    if (e?.item) {
      const [name] = e.item.split("|");
      return { kind: "item", name: e.displayName ?? name, lookupName: name,
               qty: e.quantity ?? 1, containsGp: e.containsValue ? Math.round(e.containsValue / 100) : 0 };
    }
    if (e?.special) {
      // containsValue matters on specials too: Noble|PHB's purse carries 25 gp
      return { kind: "special", name: e.special, qty: e.quantity ?? 1,
               containsGp: e.containsValue ? Math.round(e.containsValue / 100) : 0 };
    }
    if (e?.equipmentType || e?.equipmentTypes) {
      // quantity matters here too: Fighter's option (b) is {weaponMartial, quantity: 2}
      // -- "two martial weapons" (user-reported 2026-07-01; was rendering ONE picker).
      // equipmentTypes (plural array) appears once: Monk|XPHB "instrument or artisan tool".
      const types  = e.equipmentTypes ?? [e.equipmentType];
      const labels = types.map(t => CharacterMancerApp.EQUIP_TYPES[t]?.label ?? t);
      return { kind: "type", equipmentTypes: types,
               name: e.displayName ?? labels.join(" or "),
               qty: e.quantity ?? 1 };
    }
    if (e?.value) return { kind: "gold", gp: Math.round(e.value / 100) };
    return { kind: "special", name: "(unrecognized entry)" };
  }

  /** Normalize raw groups → [{ fixed, options: [{key, entries}] }]. "_" = always granted.
   *  Multi-quantity TYPE entries ("two martial weapons") expand into one row per unit
   *  so each gets its own picker dropdown. */
  _normEquipGroups(rawGroups) {
    const normList = (list) => list.flatMap(raw => {
      const en = this._normEquipEntry(raw);
      if (en.kind === "type" && (en.qty ?? 1) > 1) {
        return Array.from({ length: en.qty }, () => ({ ...en, qty: 1 }));
      }
      return [en];
    });
    const groups = [];
    for (const g of rawGroups ?? []) {
      if (!g || typeof g !== "object") continue;
      const keys = Object.keys(g).filter(k => Array.isArray(g[k]));
      if (!keys.length) continue;
      if (g._) {
        groups.push({ fixed: true, options: [{ key: "_", entries: normList(g._) }] });
      }
      const optKeys = keys.filter(k => k !== "_").sort();
      if (optKeys.length) {
        groups.push({ fixed: false, options: optKeys.map(k => ({ key: k, entries: normList(g[k]) })) });
      }
    }
    return groups;
  }

  /** name-indexed lookup over every equipment-ish item in the world packs */
  async _equipLookup() {
    if (this._lists.equipLookup) return this._lists.equipLookup;
    const all = await CMancerLoader.getEquipment();
    const byName = new Map();
    for (const e of all) {
      const k = e.name.toLowerCase();
      if (!byName.has(k)) byName.set(k, []);
      byName.get(k).push(e);
    }
    this._lists.equipLookup = { all, byName };
    return this._lists.equipLookup;
  }

  _entryYear(e) { return CMancerLoader._is2024Pack(e.packId) ? "2024" : "2014"; }

  _resolveItemRef(norm, wantYear, lookup) {
    const key = (norm.lookupName ?? norm.name).toLowerCase();
    let cands = lookup.byName.get(key);
    if (!cands?.length) cands = lookup.byName.get(key.replace(/\s*\(.*\)\s*$/, ""));
    if (!cands?.length) return null;
    // Prefer mundane copies over magic-items pack namesakes
    const mundane = cands.filter(c => !(c.packId ?? "").includes("magic-items"));
    const pool = mundane.length ? mundane : cands;
    return pool.find(c => this._entryYear(c) === wantYear) ?? pool[0];
  }

  _equipTypeOptions(equipmentTypes, wantYear, lookup) {
    const typeList = Array.isArray(equipmentTypes) ? equipmentTypes : [equipmentTypes];
    // Mundane gear only -- the magic-items packs share item types with equipment
    // ("+1 Moon Sickle" is a simpleM weapon) but are not starting-equipment choices.
    const cands = lookup.all.filter(e => {
      if ((e.packId ?? "").includes("magic-items")) return false;
      return typeList.some(t => {
        const cfg = CharacterMancerApp.EQUIP_TYPES[t];
        if (!cfg) return false;
        return e.type === cfg.itemType &&
          (cfg.subtypes.length
            ? cfg.subtypes.includes(e.system?.type?.value)
            : (cfg.nameMatch ? cfg.nameMatch.test(e.name) : false));
      });
    });
    const byName = new Map();
    for (const c of cands) {
      const k = c.name.toLowerCase();
      const cur = byName.get(k);
      if (!cur || (this._entryYear(c) === wantYear && this._entryYear(cur) !== wantYear)) byName.set(k, c);
    }
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Full resolved equipment model for the current class/background + player choices.
   *  Used by the Equipment step (display), the Review step (names), and _finish. */
  async _resolveEquipState() {
    const lookup = await this._equipLookup();
    const clsSrc = (this._wiz.cls?.doc?.flags?.plutonium?.source ?? "PHB").toUpperCase();
    const wantYear = CMancerLoader.SOURCES_2024.has(clsSrc) ? "2024" : "2014";

    const clsRaw = await this._classEquipRaw();
    const bgRaw  = this._bgEquipRaw();

    const sections = [];
    let goldAlt = 0;
    const names = [];

    const buildSection = (key, title, rawGroups) => {
      const groups = this._normEquipGroups(rawGroups);
      if (!groups.length) return null;
      const state = this._wiz.equipChoices[key] ?? (this._wiz.equipChoices[key] = {});
      const outGroups = groups.map((g, gidx) => {
        const chosenKey = g.fixed ? "_" : (state[gidx]?.opt ?? g.options[0].key);
        const options = g.options.map(o => ({
          key: o.key,
          selected: o.key === chosenKey,
          summary: o.entries.map(en =>
            en.kind === "gold" ? `${en.gp} gp`
            : en.kind === "type" ? en.name
            : (en.qty > 1 ? `${en.qty}× ${en.name}` : en.name)).join(", ")
        }));
        const chosen = g.options.find(o => o.key === chosenKey) ?? g.options[0];
        const rows = chosen.entries.map((en, ridx) => {
          const base = { section: key, gidx, ridx, kind: en.kind,
                         isItem: false, isType: false, isGold: false, isSpecial: false };
          if (en.kind === "gold") {
            return { ...base, isGold: true, gp: en.gp, label: `+ ${en.gp} gp` };
          }
          if (en.kind === "type") {
            const opts = this._equipTypeOptions(en.equipmentTypes, wantYear, lookup);
            const pick = state[gidx]?.picks?.[ridx] ?? "";
            return { ...base, isType: true, label: en.name, pick,
                     options: opts.map(o => ({ value: `${o.packId}::${o._id}`, name: o.name,
                                               selected: `${o.packId}::${o._id}` === pick })) };
          }
          if (en.kind === "item") {
            const found = this._resolveItemRef(en, wantYear, lookup);
            const label = (en.qty > 1 ? `${en.qty}× ` : "") + en.name +
                          (en.containsGp ? ` (${en.containsGp} gp inside)` : "");
            if (found) return { ...base, isItem: true, label, img: found.img,
                                packId: found.packId, id: found._id, qty: en.qty, containsGp: en.containsGp };
            return { ...base, isSpecial: true, label, containsGp: en.containsGp ?? 0 };
          }
          return { ...base, isSpecial: true,
                   label: (en.qty > 1 ? `${en.qty}× ` : "") + en.name +
                          (en.containsGp ? ` (${en.containsGp} gp inside)` : ""),
                   containsGp: en.containsGp ?? 0 };
        });
        return { gidx, section: key, fixed: g.fixed, options, rows };
      });

      // Gold-alternative (2024 "B: 90 gp" style): largest single-gold option per section
      const sectionGoldOpts = groups.filter(g => !g.fixed).flatMap(g => g.options)
        .filter(o => o.entries.length === 1 && o.entries[0].kind === "gold")
        .map(o => o.entries[0].gp);
      if (sectionGoldOpts.length) goldAlt += Math.max(...sectionGoldOpts);

      // Names of what's currently selected (for the review step)
      for (const g of outGroups) for (const r of g.rows) {
        if (r.isGold) names.push(`${r.gp} gp`);
        else if (r.isType) names.push(r.pick ? (r.options.find(o => o.selected)?.name ?? r.label) : `${r.label} (unchosen)`);
        else names.push(r.label);
      }
      return { key, title, groups: outGroups };
    };

    const clsSection = buildSection("cls", "From Class", clsRaw?.defaultData);
    const bgSection  = buildSection("bg", "From Background", bgRaw);
    if (clsSection) sections.push(clsSection);
    if (bgSection)  sections.push(bgSection);

    // Gold-mode display: computed 2024 gold options, else classic class starting wealth
    const clsName = (this._wiz.cls?.doc?.name ?? "").toLowerCase();
    const clsGoldData = Object.entries(CharacterMancerApp.STARTING_GOLD)
      .find(([k]) => clsName.includes(k))?.[1] ?? null;
    const goldAltGp = goldAlt > 0 ? goldAlt : (clsGoldData?.avg ?? 0);
    const goldAltDisplay = goldAlt > 0 ? `${goldAlt} gp` : (clsGoldData?.display ?? null);

    return { sections, hasAny: sections.length > 0, goldAltGp, goldAltDisplay, names };
  }

  /** Items + gold from the current equipment selections, for _finish. */
  async _collectEquipmentItems() {
    const state = await this._resolveEquipState();
    const items = [];
    let gold = 0;
    for (const section of state.sections) {
      for (const g of section.groups) {
        for (const r of g.rows) {
          if (r.isGold) { gold += r.gp; continue; }
          if (r.containsGp) gold += r.containsGp;
          let packId = null, id = null, qty = 1;
          if (r.isItem) { packId = r.packId; id = r.id; qty = r.qty ?? 1; }
          else if (r.isType && r.pick) { [packId, id] = r.pick.split("::"); }
          else continue; // special/unpicked-type rows have nothing to embed
          try {
            const doc = await CMancerLoader._loadDoc(packId, id);
            if (!doc) continue;
            const obj = doc.toObject();
            if (qty > 1 && obj.system?.quantity !== undefined) obj.system.quantity = qty;
            items.push(obj);
          } catch(e) { console.warn(`character-mancer | equipment resolve failed for "${r.label}"`, e); }
        }
      }
    }
    return { items, gold, names: state.names };
  }

  async _ctxEquipment() {
    await this._ensureBgData();
    const equipMode = this._wiz.equipMode ?? "items";
    const state = await this._resolveEquipState();
    this._lists.equipResolved = state; // cached so the (sync) review step can list names
    // Gold-mode roll UI: the class's starting-wealth DICE formula (2014-style) is
    // rollable; 2024 fixed-gold options have no dice, so no roll button — just a field.
    const clsName  = (this._wiz.cls?.doc?.name ?? "").toLowerCase();
    const goldData = CharacterMancerApp.STARTING_GOLD[clsName] ?? null;
    return {
      equipMode, goldDisplay: state.goldAltDisplay, sections: state.sections, hasAny: state.hasAny,
      goldFormula:        goldData?.formula ?? null,
      goldFormulaDisplay: goldData?.display ?? state.goldAltDisplay ?? null,
      goldValue:          this._wiz.goldRolled ?? "",
      goldFallback:       state.goldAltGp ?? goldData?.avg ?? 0
    };
  }

  /** A spell entry's level: cmLevel (derived from the pack's Level-N folder by
   *  getSpells -- the reliable signal) first, schema fields as fallback. */
  _spellLevelOf(entry) {
    return entry?.cmLevel ?? entry?.system?.level ?? entry?.system?.spell?.level ?? null;
  }

  async _ctxSpells() {
    const custom  = this._wiz.cls?.custom;
    const clsName = custom ? "" : (this._wiz.cls?.doc?.name ?? "").toLowerCase();
    // A custom class is a spellcaster iff its form set a spell progression; an imported
    // class is matched by name. (A custom class has doc === null, so the old name check
    // always reported "not a caster" — a homebrew full caster got no spell step.)
    const isSpellcaster = custom
      ? (custom.spellProgression ?? "none") !== "none"
      : CharacterMancerApp.SPELLCASTING_CLASSES.some(c => clsName.includes(c));
    if (!isSpellcaster) return { isSpellcaster: false, cantrips: [], level1Spells: [], selected: [] };

    // Homebrew classes have no class-specific spell list in the packs, so offer the full
    // spell pool (getSpells(null)); imported classes filter to their own folder list.
    if (!this._lists.spells) this._lists.spells = this._listView(await CMancerLoader.getSpells(custom ? null : clsName));
    const allSpells   = this._lists.spells;
    const cantrips    = allSpells.filter(s => this._spellLevelOf(s) === 0);
    const level1Spells = allSpells.filter(s => this._spellLevelOf(s) === 1);
    const selected    = this._wiz.spells.map(s => s.entry._id);

    // How many cantrips/spells known at level 1
    const cantripCount = this._cantripCount(clsName);
    const spellCount   = this._spellCount(clsName);

    return { isSpellcaster: true, cantrips, level1Spells, selected, cantripCount, spellCount, clsName };
  }

  _cantripCount(clsName) {
    const custom = this._wiz.cls?.custom;
    if (custom) {
      const p = custom.spellProgression ?? "none";
      return p === "full" ? 3 : p === "pact" ? 2 : 0; // half casters get none at level 1
    }
    const table = { wizard:3, sorcerer:4, bard:2, cleric:3, druid:2, warlock:2, artificer:2 };
    return table[clsName] ?? 0;
  }

  /** Spellcasting-mod + level (min 1) for a chosen ability. At creation, level is 1. */
  _preparedCount(stat) {
    const total = (this._effectiveScores()[stat] ?? 8) + (this._effectiveAbilityBonuses()[stat] ?? 0);
    return Math.max(1, Math.floor((total - 10) / 2) + 1);
  }

  _spellCount(clsName) {
    const custom = this._wiz.cls?.custom;
    if (custom) {
      const p = custom.spellProgression ?? "none";
      if (p === "full") return this._preparedCount(custom.spellAbility || "int");
      if (p === "pact") return 2;
      return 0; // half casters at level 1
    }
    const table = { wizard:6, bard:2, sorcerer:2, warlock:2, artificer:2 };
    if (clsName in table) return table[clsName];
    // Prepared casters: spells prepared = casting mod + level (min 1). At creation
    // level is 1. This is also the SELECTION CAP now (user request 2026-07-03).
    const preparedStat = { cleric: "wis", druid: "wis" };
    const stat = preparedStat[clsName];
    if (stat) return this._preparedCount(stat);
    return 0; // paladin/ranger cast nothing at level 1
  }

  async _ctxFeats() {
    // A feat is GRANTED at 1st level by Variant Human (2014) or by a 2024 background's
    // Origin Feat -- but the picker is always shown so players whose table allows a
    // starting feat (a very common house rule) aren't locked out of choosing one.
    // The hint text tells the player which situation applies.
    await this._ensureBgData();
    const isVariantHuman = this._isVariantHuman();
    // Structured feat grant (bgData.feats: [{"alert|xphb": true}]) first; the
    // description-text parse stays as fallback (audit 2026-07-01).
    const bgFeatName  = this._originFeatName() || null;
    const grantsFeat  = isVariantHuman || !!bgFeatName;

    if (!this._lists.feats) this._lists.feats = this._listView(await CMancerLoader.getFeats());
    const feats = this._lists.feats;

    // Pre-select the background's Origin Feat if nothing has been chosen yet.
    if (bgFeatName && !this._wiz.feats.length) {
      const match = feats.find(f => f.name.toLowerCase() === bgFeatName.toLowerCase());
      if (match) this._wiz.feats = [{ entry: match }];
    }

    const selected = this._wiz.feats.map(f => f.entry._id);
    const descHTML = this._wiz.feats[0]?.doc?.system?.description?.value ?? "";
    const featHint = bgFeatName
      ? `Your ${this._wiz.background?.entry?.name ?? "background"} grants an Origin Feat at 1st level.`
      : isVariantHuman
        ? "As a Variant Human, you gain one feat of your choice at 1st level."
        : "Your race, class, and background do not grant a feat at 1st level. Choosing one is optional -- many tables allow a starting feat with GM permission. Leave it on None to skip.";
    return { hasFeat: true, grantsFeat, feats, selected, descHTML, featHint };
  }

  _ctxBio() {
    return { bio: this._wiz.bio };
  }

  _ctxToken() {
    const t = this._wiz.token;
    const same = t.sameAsPortrait !== false;
    const MYSTERY = "icons/svg/mystery-man.svg";
    const src = this._tokenSrc(true); // strict: unchecked + nothing uploaded = upload prompt
    const eb  = this._effectiveBorder();
    const ov  = this._effectiveOverlay();
    const bg  = this._effectiveBgColor();
    return {
      portrait:        t.portrait || "",
      tokenImg:        t.tokenImg || "",
      sameAsPortrait:  same,
      portraitPreview: this._bustCache(t.portrait) || MYSTERY,
      tokenSrc:        src,          // image the always-on crop canvas edits
      hasTokenSrc:     !!src,
      // Unchecked "same as portrait" + no separate upload: the editor shows no crop,
      // but FINISH still falls back to the portrait — surface that so the UI doesn't
      // lie about what the token will be.
      willUsePortrait: !src && !!t.portrait,
      cropPx:          CharacterMancerApp.CROP_EDITOR_PX,
      cropZoom:        Math.round(((t._crop?.zoom) ?? 1) * 100),
      canUpload:       game.user?.can?.("FILES_UPLOAD") ?? game.user?.isGM ?? false,
      border: {
        style:      eb.style,
        color:      eb.color,
        thickness:  eb.thickness,
        opacityPct: Math.round(eb.opacity * 100),
        swatchPx:   46,
        styles:     CharacterMancerApp.TOKEN_BORDERS.map(s => ({
          id: s.id, label: s.label, selected: s.id === eb.style
        })),
        presets:    CharacterMancerApp.BORDER_COLOR_PRESETS
      },
      // Background fill behind the token art.
      bg: { on: !!bg, color: bg || "#808080" },
      // Radial light/shadow overlay over the token face.
      overlay: {
        style:      ov.style,
        tintOn:     !!ov.color,
        color:      ov.color || "#000000",
        opacityPct: Math.round(ov.opacity * 100),
        swatchPx:   46,
        styles:     CharacterMancerApp.TOKEN_OVERLAYS.map(o => ({
          id: o.id, label: o.label, selected: o.id === ov.style
        }))
      }
    };
  }

  /** Foundry's FilePicker class (namespaced in v13+, global before). */
  _filePicker() {
    return foundry.applications?.apps?.FilePicker?.implementation ?? FilePicker;
  }

  /** Character name → a filesystem-safe slug for forced upload filenames. */
  _safeCharName() {
    return (this._wiz.bio.name || "character")
      .replace(/[^a-z0-9]+/gi, "_").replace(/^_+|_+$/g, "").toLowerCase() || "character";
  }

  /** Ensure a Data-relative folder exists (createDirectory throws if it already does). */
  async _ensureFolder(path) {
    try { await this._filePicker().createDirectory("data", path); } catch (e) { /* exists */ }
  }

  /** Target upload folder: GM-built actors → "Mancer Art/NPC_Actors", players → player_uploads. */
  async _artFolder() {
    const base = "Mancer Art";
    const sub  = game.user?.isGM ? "NPC_Actors" : "player_uploads";
    await this._ensureFolder(base);
    await this._ensureFolder(`${base}/${sub}`);
    return `${base}/${sub}`;
  }

  /** Upload a File or Blob into the Mancer Art folder with a forced "[char]_kind.ext"
   *  name, returning the stored path (or null on failure — e.g. missing upload perms). */
  async _uploadArt(data, kind, ext) {
    try {
      const folder = await this._artFolder();
      const name   = `${this._safeCharName()}_${kind}.${ext}`;
      const type   = data.type || `image/${ext === "jpg" ? "jpeg" : ext}`;
      const file   = new File([data], name, { type });
      const res    = await this._filePicker().upload("data", folder, file, {}, { notify: false });
      return (res && res.path) ? res.path : `${folder}/${name}`;
    } catch (e) {
      console.error("character-mancer | art upload failed:", e);
      ui.notifications.error("Upload failed — you may need file-upload permission from your GM. You can still paste an image path.");
      return null;
    }
  }

  _ctxReview() {
    const wiz  = this._wiz;
    const keys = CharacterMancerApp.ABILITY_KEYS;
    const labs = CharacterMancerApp.ABILITY_LABELS;
    const scores = this._effectiveScores();
    const bonuses = this._effectiveAbilityBonuses();

    const abilityRows = keys.map(k => ({
      label: labs[k],
      base:  scores[k] ?? "-",
      bonus: bonuses[k] ? `+${bonuses[k]}` : "",
      total: (scores[k] != null) ? (scores[k] + (bonuses[k] ?? 0)) : "-"
    }));

    const steps    = CharacterMancerApp.STEPS;
    const warnings = [];
    if (!wiz.race) {
      warnings.push({ msg: "No race selected", stepLabel: "RACE", idx: steps.indexOf("race") });
    }
    if (!wiz.cls) {
      warnings.push({ msg: "No class selected", stepLabel: "CLASS", idx: steps.indexOf("class") });
    } else {
      let need = wiz.cls.doc?.system?.skills?.number ?? 0;
      if (need === 0) {
        const fromAdv = this._skillsFromAdvancement(wiz.cls.doc);
        if (fromAdv) need = fromAdv.number;
      }
      const have = [...new Set((wiz.cls.skills ?? []).filter(Boolean))].length;
      if (have < need) {
        warnings.push({ msg: `Choose ${need - have} more skill ${need - have === 1 ? "proficiency" : "proficiencies"}`,
                        stepLabel: "CLASS", idx: steps.indexOf("class") });
      }
    }
    if (wiz.cls?.subclassRequired && !wiz.cls?.subclass) {
      warnings.push({ msg: `${wiz.cls.entry?.name ?? "This class"} chooses its subclass at level 1 — pick one`,
                      stepLabel: "CLASS", idx: steps.indexOf("class") });
    }
    if (!wiz.background) {
      warnings.push({ msg: "No background selected", stepLabel: "BACKGROUND", idx: steps.indexOf("background") });
    }
    // 2024 race expects its ability bonus from the background; if the chosen background
    // provides none (e.g. a 2014-edition background), the character gets +0 across the
    // board silently. Surface it so the invalid edition mix isn't a hidden zero.
    if (wiz.race && wiz.background && this._is2024Race() && this._bgBonusKeys().length === 0) {
      warnings.push({ msg: `${wiz.background.entry?.name ?? "This background"} grants no ability score bonus — pair a 2024 race with a 2024 background (or a custom one) so the +2/+1 is applied`,
                      stepLabel: "BACKGROUND", idx: steps.indexOf("background") });
    }
    if (wiz.abilities.method === "standard") {
      const unassigned = CharacterMancerApp.ABILITY_KEYS.filter(k => wiz.abilities.assigned[k] === null);
      if (unassigned.length > 0) {
        warnings.push({ msg: `Assign a score to every ability (${unassigned.length} remaining)`,
                        stepLabel: "ABILITIES", idx: steps.indexOf("abilities") });
      }
    }
    if (wiz.abilities.method === "roll") {
      if (!wiz.abilities.rolledPool) {
        warnings.push({ msg: "Roll your ability scores",
                        stepLabel: "ABILITIES", idx: steps.indexOf("abilities") });
      } else {
        const ra = wiz.abilities.rollAssigned ?? {};
        const unassigned = CharacterMancerApp.ABILITY_KEYS.filter(k => ra[k] == null);
        if (unassigned.length > 0) {
          warnings.push({ msg: `Assign a rolled score to every ability (${unassigned.length} remaining)`,
                          stepLabel: "ABILITIES", idx: steps.indexOf("abilities") });
        }
      }
    }
    if (wiz.background) {
      const profs = this._bgSkillProfs();
      if (profs.choose) {
        const have = (wiz.background.skillPicks ?? []).filter(Boolean).length;
        if (have < profs.choose.count) {
          warnings.push({ msg: `Choose ${profs.choose.count - have} more background skill ${profs.choose.count - have === 1 ? "proficiency" : "proficiencies"}`,
                          stepLabel: "BACKGROUND", idx: steps.indexOf("background") });
        }
      }
      const langP = this._bgLangProfs();
      if (langP.choose) {
        const haveL = (wiz.background.langPicks ?? []).filter(Boolean).length;
        if (haveL < langP.choose) {
          warnings.push({ msg: `Choose ${langP.choose - haveL} more background language${langP.choose - haveL === 1 ? "" : "s"}`,
                          stepLabel: "BACKGROUND", idx: steps.indexOf("background") });
        }
      }
    }
    const rbCount = wiz.abilities.raceBonusCount ?? 0;
    if (rbCount > 0) {
      const have = (wiz.abilities.raceBonusPicks ?? []).filter(Boolean).length;
      if (have < rbCount) {
        warnings.push({ msg: `Choose your racial ability bonus (${rbCount - have} remaining)`,
                        stepLabel: "ABILITIES", idx: steps.indexOf("abilities") });
      }
    }
    if (!wiz.bio.name?.trim()) {
      warnings.push({ msg: "Character name is required", stepLabel: "BIO", idx: steps.indexOf("bio") });
    }
    if (wiz.race?.custom && !wiz.race.custom.name?.trim()) {
      warnings.push({ msg: "Custom race needs a name", stepLabel: "RACE", idx: steps.indexOf("race") });
    }
    if (wiz.cls?.custom) {
      if (!wiz.cls.custom.name?.trim())
        warnings.push({ msg: "Custom class needs a name", stepLabel: "CLASS", idx: steps.indexOf("class") });
      if (!wiz.cls.custom.hitDie)
        warnings.push({ msg: "Custom class needs a hit die", stepLabel: "CLASS", idx: steps.indexOf("class") });
    }
    if (wiz.background?.custom && !wiz.background.custom.name?.trim()) {
      warnings.push({ msg: "Custom background needs a name", stepLabel: "BACKGROUND", idx: steps.indexOf("background") });
    }

    const equipMode   = wiz.equipMode ?? "items";
    const clsN        = (wiz.cls?.doc?.name ?? "").toLowerCase();
    const clsGoldData = Object.entries(CharacterMancerApp.STARTING_GOLD)
      .find(([k]) => clsN.includes(k))?.[1] ?? null;
    const startingGold = (wiz.goldRolled != null) ? wiz.goldRolled
                       : (this._lists.equipResolved?.goldAltGp ?? clsGoldData?.avg ?? null);

    // ── Per-section review dashboard (Roll20-style): group the warnings by step and
    // classify HARD (⊗ — a required thing is missing) vs SOFT (advisory nudge). Adds
    // spellcaster coverage (a caster must pick ≥1 spell). Validation stays SOFT — the
    // FINISH button is never disabled; blanks just fall back to defaults.
    const spellProg = wiz.cls?.doc?.system?.spellcasting?.progression;
    if (spellProg && spellProg !== "none" && (wiz.spells?.length ?? 0) === 0) {
      warnings.push({ msg: "Select at least one spell", stepLabel: "SPELLS", idx: steps.indexOf("spells"), hard: true });
    }
    const HARD_RE = /(^no .* selected|not selected|needs a name|subclass at level 1|select at least one spell)/i;
    for (const w of warnings) if (w.hard == null) w.hard = HARD_RE.test(w.msg);
    const SECTION_DEFS = [
      ["RACE", "Race", "race"], ["CLASS", "Class", "class"], ["ABILITIES", "Abilities", "abilities"],
      ["BACKGROUND", "Background", "background"], ["EQUIPMENT", "Equipment", "equipment"],
      ["SPELLS", "Spells", "spells"], ["FEATS", "Feats", "feats"], ["BIO", "Bio", "bio"]
    ];
    const reviewSections = SECTION_DEFS.map(([label, title, step]) => {
      const items = warnings.filter(w => w.stepLabel === label);
      const hard  = items.some(w => w.hard);
      return {
        title, stepIdx: steps.indexOf(step),
        status: hard ? "error" : (items.length ? "warn" : "ok"),
        lines: items.map(w => ({ text: w.msg, hard: !!w.hard }))
      };
    });
    const hardCount = reviewSections.filter(s => s.status === "error").length;

    return {
      reviewSections, hardCount,
      raceName:        wiz.race?.entry?.name
                         ? (wiz.race.kind ? `${wiz.race.entry.name} (${wiz.race.kind})` : wiz.race.entry.name)
                         : null,
      subraceName:     wiz.race?.subraceEntry?.name ?? null,
      className:       wiz.cls?.entry?.name ?? null,
      subclassName:    wiz.cls?.subclass?.entry?.name ?? null,
      backgroundName:  wiz.background?.entry?.name ?? null,
      abilityRows,
      equipMode,
      startingGold,
      equipment:       equipMode === "gold" ? [] : (this._lists.equipResolved?.names ?? []),
      spells:          wiz.spells.map(s => s.entry.name),
      feats:           wiz.feats.map(f => f.entry.name),
      bio:             wiz.bio,
      warnings
    };
  }

  // ── Event listeners ────────────────────────────────────────────────────

  _attachListeners(html) {
    // Step nav clicks — allow jumping to any step freely
    html.querySelectorAll("[data-action='goToStep']").forEach(btn =>
      btn.addEventListener("click", ev => {
        const idx = parseInt(ev.currentTarget.dataset.stepIndex);
        this._step = idx;
        this.render();
      })
    );

    // BACK / NEXT / FINISH
    html.querySelector("[data-action='back']")?.addEventListener("click", () => this._stepBack());
    html.querySelector("[data-action='next']")?.addEventListener("click", () => this._stepNext());
    html.querySelector("[data-action='finish']")?.addEventListener("click", () => this._finish());
    html.querySelector("[data-action='cancel']")?.addEventListener("click", () => this._confirmCancel());
    html.querySelector("[data-action='backToTop']")?.addEventListener("click", () =>
      html.querySelector(".cm-step-content")?.scrollTo({ top: 0, behavior: "smooth" })
    );

    // Step-specific
    const step = CharacterMancerApp.STEPS[this._step];
    switch (step) {
      case "race":       this._listenRace(html);       break;
      case "class":      this._listenClass(html);      break;
      case "abilities":  this._listenAbilities(html);  break;
      case "background": this._listenBackground(html); break;
      case "equipment":  this._listenEquipment(html);  break;
      case "spells":     this._listenSpells(html);     break;
      case "feats":      this._listenFeats(html);      break;
      case "bio":        this._listenBio(html);        break;
      case "token":      this._listenToken(html);      break;
    }

    // Custom-content forms (race/class/background steps): shared prof/feature rows
    this._listenCustomCommon(html);

    // Language-choice dropdowns (race + background share one handler). Re-renders so
    // the cross-source dedup (a chosen language greys out in the other dropdowns)
    // updates live.
    html.querySelectorAll("[data-lang-slot]").forEach(sel =>
      sel.addEventListener("change", ev => {
        const source = ev.target.dataset.langSource; // "race" | "bg"
        const holder = source === "race" ? this._wiz.race : this._wiz.background;
        if (!holder) return;
        const slot  = parseInt(ev.target.dataset.langSlot, 10);
        const picks = (holder.langPicks ?? []).slice();
        picks[slot] = ev.target.value || null;
        holder.langPicks = picks;
        this.render();
      })
    );

    this._attachDocTooltips(html);
  }

  /** Lazy hover descriptions: any element carrying data-cm-tt-pack/-id fetches its
   *  document on first hover and hands a trimmed plain-text summary to Foundry's own
   *  tooltip system (data-tooltip). Used by the spell list and equipment rows. */
  _attachDocTooltips(html) {
    html.querySelectorAll("[data-cm-tt-pack]").forEach(el => {
      el.addEventListener("mouseenter", async () => {
        if (el.dataset.tooltip || el.dataset.cmTtLoading) return;
        el.dataset.cmTtLoading = "1";
        try {
          const doc = await CMancerLoader._loadDoc(el.dataset.cmTtPack, el.dataset.cmTtId);
          const tmp = document.createElement("div");
          tmp.innerHTML = doc?.system?.description?.value ?? "";
          let text = tmp.textContent.replace(/\s+/g, " ").trim();
          if (!text) text = "No description available.";
          if (text.length > 500) text = text.slice(0, 500) + "…";
          el.dataset.tooltip = text;
          // No fixed direction: let Foundry pick the closest side to the cursor.
          // A hardcoded RIGHT pushed tooltips to the far edge of full-width rows
          // (user-reported 2026-07-03).
          if (el.matches(":hover")) game.tooltip.activate(el);
        } catch(e) {
          delete el.dataset.cmTtLoading;
        }
      });
    });
  }

  // Start step has no interactive elements anymore — all source filtering (year,
  // books, packs) is GM-controlled via the Configure Sources settings dialog
  // (user request 2026-07-04; the per-player chips moved there).

  async _importFromPlutonium(contentType) {
    const plut = game.modules.get("plutonium");
    if (!plut?.active) { ui.notifications.warn("Plutonium is not active."); return; }

    // Map our content type to Plutonium's importer names (varies by Plutonium version)
    const typeLabels = {
      race:       ["Race", "Species"],
      class:      ["Class"],
      background: ["Background"],
      spell:      ["Spell"],
      feat:       ["Feat"],
      equipment:  ["Item"],
    };

    // Attempt 1: find and click Plutonium's header import button that was injected into the sheet
    const plutBtn = document.querySelector(".plutonium-import") ??
                    document.querySelector("[data-action='plutoniumImport']");
    if (plutBtn) { plutBtn.click(); return; }

    // Attempt 2: check for globally registered Plutonium apps
    const candidates = typeLabels[contentType] ?? ["Race"];
    for (const name of candidates) {
      const AppClass = globalThis[`Importer${name}`] ??
                       globalThis[`${name}Importer`]  ??
                       globalThis[`Plut${name}Importer`];
      if (AppClass) {
        try { new AppClass().render(true); return; } catch(e) {}
      }
    }

    // Attempt 3: Hook signal
    if (Hooks.call("plutonium.openImporter", { type: contentType }) === false) return;

    // Fallback: open Plutonium's own import dialog via scene control nav
    const navBtn = document.querySelector('.scene-control[title*="Plutonium"]') ??
                   document.querySelector('.scene-control[data-control="plutonium"]');
    if (navBtn) { navBtn.click(); return; }

    ui.notifications.info(
      `Open Plutonium's importer (sidebar → Plutonium icon) and import ${contentType}s, then click Refresh here.`
    );
  }

  // ── Race listeners ──────────────────────────────────────────────────────

  _listenRace(html) {
    const raceSel = html.querySelector("[name='race']");
    const subSel  = html.querySelector("[name='subrace']");

    raceSel?.addEventListener("change", async ev => {
      if (ev.target.value === CharacterMancerApp.CUSTOM_ID) {
        // Roll20-style custom race: an inline form instead of an imported doc
        this._wiz.race = {
          entry: { _id: CharacterMancerApp.CUSTOM_ID, name: "Custom Race" },
          doc: null, subraceEntry: null, subraceDoc: null, langPicks: [],
          custom: {
            name: "",
            bonuses: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
            creatureType: "Humanoid", size: "med", speed: 30,
            profs: [], features: []
          }
        };
        this._wiz.abilities.raceBonusPicks = [];
        return void await this.render();
      }
      const entry = this._lists.races?.find(r => r._id === ev.target.value) ?? null;
      if (entry) {
        const doc = await CMancerLoader.getFullDocument(entry);
        this._wiz.race = { entry, doc, subraceEntry: null, subraceDoc: null, langPicks: [] };
      } else {
        this._wiz.race = null;
      }
      this._wiz.abilities.raceBonusPicks = []; // different race = different bonus choices
      await this.render();
    });

    // Custom race extras (shared prof/feature rows are wired by _listenCustomCommon)
    const crState = this._wiz.race?.custom;
    if (crState) {
      html.querySelectorAll("[data-cr-bonus]").forEach(inp =>
        inp.addEventListener("change", ev => {
          const k = inp.dataset.crBonus;
          const v = parseInt(ev.target.value);
          crState.bonuses[k] = Number.isFinite(v) ? Math.max(-2, Math.min(10, v)) : 0;
          ev.target.value = crState.bonuses[k];
          this.render(); // live stat preview update
        })
      );
      html.querySelector("[data-cr-creature-type]")?.addEventListener("input", ev => {
        crState.creatureType = ev.target.value;
      });
      html.querySelector("[data-cr-size]")?.addEventListener("change", ev => {
        crState.size = ev.target.value || "med";
      });
      html.querySelector("[data-cr-speed]")?.addEventListener("change", ev => {
        const v = parseInt(ev.target.value);
        crState.speed = Number.isFinite(v) && v >= 0 ? v : 30;
        ev.target.value = crState.speed;
      });
    }

    subSel?.addEventListener("change", async ev => {
      if (!this._wiz.race) return;
      const entry = this._lists.races?.find(r => r._id === ev.target.value) ?? null;
      if (entry) {
        const doc = await CMancerLoader.getFullDocument(entry);
        this._wiz.race.subraceEntry = entry;
        this._wiz.race.subraceDoc   = doc;
      } else {
        this._wiz.race.subraceEntry = null;
        this._wiz.race.subraceDoc   = null;
      }
      this._wiz.abilities.raceBonusPicks = []; // subrace can change the ability data
      await this.render();
    });

    // Kind picker (Dragonborn ancestry etc.) — value is the option's display name
    html.querySelector("[name='raceKind']")?.addEventListener("change", ev => {
      if (!this._wiz.race) return;
      this._wiz.race.kind = ev.target.value || null;
      this.render();
    });

    html.querySelector("[name='alignment']")?.addEventListener("change", ev => {
      this._wiz.alignment = ev.target.value;
    });
  }

  // ── Class listeners ─────────────────────────────────────────────────────

  _listenClass(html) {
    html.querySelector("[name='class']")?.addEventListener("change", async ev => {
      if (ev.target.value === CharacterMancerApp.CUSTOM_ID) {
        this._wiz.cls = {
          entry: { _id: CharacterMancerApp.CUSTOM_ID, name: "Custom Class" },
          doc: null, skills: [],
          custom: {
            name: "", hitDie: null,
            saves: { str: false, dex: false, con: false, int: false, wis: false, cha: false },
            profs: [], features: [],
            spellAbility: "", spellProgression: "none"
          }
        };
        this._lists.spells = null;
        this._wiz.equipChoices.cls = {};
        return void await this.render();
      }
      const entry = this._lists.classes?.find(c => c._id === ev.target.value) ?? null;
      if (entry) {
        const doc = await CMancerLoader.getFullDocument(entry);
        this._wiz.cls = { entry, doc, skills: [] };
      } else {
        this._wiz.cls = null;
      }
      this._lists.spells = null;
      this._wiz.equipChoices.cls = {}; // different class = different equipment groups
      await this.render();
    });

    // Custom class extras (shared prof/feature rows are wired by _listenCustomCommon)
    const ccState = this._wiz.cls?.custom;
    if (ccState) {
      html.querySelector("[data-cc-die]")?.addEventListener("change", ev => {
        const v = parseInt(ev.target.value);
        ccState.hitDie = Number.isFinite(v) ? v : null;
        this.render(); // HP preview updates
      });
      html.querySelectorAll("[data-cc-save]").forEach(cb =>
        cb.addEventListener("change", ev => {
          ccState.saves[cb.dataset.ccSave] = ev.target.checked;
        })
      );
      html.querySelector("[data-cc-spell-ability]")?.addEventListener("change", ev => {
        ccState.spellAbility = ev.target.value;
      });
      html.querySelector("[data-cc-spell-progression]")?.addEventListener("change", ev => {
        ccState.spellProgression = ev.target.value || "none";
      });
    }

    // Subclass picker (level-1-pick classes only)
    html.querySelector("[name='subclass']")?.addEventListener("change", async ev => {
      if (!this._wiz.cls) return;
      const ctx = await this._ctxClass(); // cheap; lists are cached
      const entry = ctx.subclasses.find(s => s._id === ev.target.value) ?? null;
      if (entry) {
        const doc = await CMancerLoader.getFullDocument(entry);
        this._wiz.cls.subclass = { entry, doc };
      } else {
        this._wiz.cls.subclass = null;
      }
      await this.render();
    });

    html.querySelectorAll("[data-skill-slot]").forEach(sel =>
      sel.addEventListener("change", ev => {
        if (!this._wiz.cls) return;
        const slot   = parseInt(ev.target.dataset.skillSlot);
        const skills = [...(this._wiz.cls.skills ?? [])];
        skills[slot] = ev.target.value || null;
        this._wiz.cls.skills = skills; // keep nulls to preserve slot positions
        // Disable already-chosen skills in peer dropdowns
        const picked = new Set(this._wiz.cls.skills);
        html.querySelectorAll("[data-skill-slot]").forEach(other => {
          if (other === ev.target) return;
          Array.from(other.options).forEach(opt => {
            if (opt.value) opt.disabled = picked.has(opt.value) && opt.value !== other.value;
          });
        });
      })
    );
  }

  // ── Abilities listeners ─────────────────────────────────────────────────

  _listenAbilities(html) {
    // Method selector
    html.querySelectorAll("[name='abilityMethod']").forEach(radio =>
      radio.addEventListener("change", ev => {
        this._wiz.abilities.method = ev.target.value;
        // Reset on method switch (bgBonus survives -- it's orthogonal to the method)
        this._wiz.abilities.scores       = { str:8, dex:8, con:8, int:8, wis:8, cha:8 };
        this._wiz.abilities.assigned     = { str:null, dex:null, con:null, int:null, wis:null, cha:null };
        this._wiz.abilities.rolledPool   = null;
        this._wiz.abilities.rollAssigned = { str:null, dex:null, con:null, int:null, wis:null, cha:null };
        this._wiz.abilities.prefilled    = null; // leaving the pre-filled pool is opting out of it
        this.render();
      })
    );

    // Standard Array assignment dropdowns
    html.querySelectorAll("[data-array-assign]").forEach(sel =>
      sel.addEventListener("change", ev => {
        const key = ev.target.dataset.arrayAssign;
        const val = ev.target.value ? parseInt(ev.target.value) : null;
        // Unassign the previous holder of this value
        if (val !== null) {
          for (const k of CharacterMancerApp.ABILITY_KEYS) {
            if (this._wiz.abilities.assigned[k] === val && k !== key)
              this._wiz.abilities.assigned[k] = null;
          }
        }
        this._wiz.abilities.assigned[key] = val;
        this.render();
      })
    );

    // Roll-pool assignment dropdowns (values are POOL INDICES, so duplicate rolls work)
    html.querySelectorAll("[data-roll-assign]").forEach(sel =>
      sel.addEventListener("change", ev => {
        const key = ev.target.dataset.rollAssign;
        const idx = ev.target.value === "" ? null : parseInt(ev.target.value);
        const ra  = this._wiz.abilities.rollAssigned ??
          (this._wiz.abilities.rollAssigned = { str:null, dex:null, con:null, int:null, wis:null, cha:null });
        // Unassign the previous holder of this pool slot
        if (idx !== null) {
          for (const k of CharacterMancerApp.ABILITY_KEYS) {
            if (ra[k] === idx && k !== key) ra[k] = null;
          }
        }
        ra[key] = idx;
        this.render();
      })
    );

    // Custom method: free-typed scores
    html.querySelectorAll("[data-custom-key]").forEach(inp =>
      inp.addEventListener("change", ev => {
        const key = ev.target.dataset.customKey;
        let v = parseInt(ev.target.value);
        if (!Number.isFinite(v)) v = 8;
        v = Math.max(1, Math.min(30, v));
        this._wiz.abilities.scores[key] = v;
        this.render();
      })
    );

    // 2024 background bonus choice (shared with the custom-bg form on the Background step)
    this._listenBgBonus(html);

    // 2014 racial bonus choice slots (Half-Elf "+1 to two others" etc.)
    html.querySelectorAll("[data-race-bonus-slot]").forEach(sel =>
      sel.addEventListener("change", ev => {
        const slot = parseInt(ev.target.dataset.raceBonusSlot);
        const picks = [...(this._wiz.abilities.raceBonusPicks ?? [])];
        if (ev.target.value) {
          for (let i = 0; i < picks.length; i++) {
            if (picks[i] === ev.target.value && i !== slot) picks[i] = null;
          }
        }
        picks[slot] = ev.target.value || null;
        this._wiz.abilities.raceBonusPicks = picks;
        this.render();
      })
    );

    // Point Buy: +/- buttons
    html.querySelectorAll("[data-pb-key]").forEach(btn =>
      btn.addEventListener("click", ev => {
        const key   = ev.currentTarget.dataset.pbKey;
        const delta = parseInt(ev.currentTarget.dataset.pbDelta);
        const cur   = this._wiz.abilities.scores[key];
        const next  = cur + delta;
        if (next < 8 || next > 15) return;
        const costs = CharacterMancerApp.POINT_BUY_COSTS;
        const spent = CharacterMancerApp.ABILITY_KEYS.reduce((s, k) =>
          s + (costs[this._wiz.abilities.scores[k]] ?? 0), 0);
        const diff  = (costs[next] ?? 0) - (costs[cur] ?? 0);
        if (spent + diff > CharacterMancerApp.POINT_BUY_BUDGET) return;
        this._wiz.abilities.scores[key] = next;
        this.render();
      })
    );

    // Roll button — produces a POOL the player assigns freely (like standard array),
    // not auto-filled locked-in scores.
    html.querySelector("[data-action='rollAbilities']")?.addEventListener("click", async () => {
      const pool = [];
      for (let i = 0; i < 6; i++) {
        const dice = [0,0,0,0].map(() => Math.ceil(Math.random()*6));
        dice.sort((a,b)=>b-a);
        pool.push(dice.slice(0,3).reduce((s,v)=>s+v, 0));
      }
      pool.sort((a,b)=>b-a);
      this._wiz.abilities.rolledPool   = pool;
      this._wiz.abilities.rollAssigned = { str:null, dex:null, con:null, int:null, wis:null, cha:null };
      this._wiz.abilities.prefilled    = null; // fresh rolls replace the pre-filled pool
      await this.render();
    });
  }

  // ── Background listeners ────────────────────────────────────────────────

  _listenBackground(html) {
    html.querySelector("[name='background']")?.addEventListener("change", async ev => {
      if (ev.target.value === CharacterMancerApp.CUSTOM_ID) {
        this._wiz.background = {
          entry: { _id: CharacterMancerApp.CUSTOM_ID, name: "Custom Background" },
          doc: null, bgData: null,
          traitSels: { trait1: "", trait2: "", ideal: "", bond: "", flaw: "", specialty: "" },
          skillPicks: [], langPicks: [],
          custom: { name: "", profs: [], features: [] }
        };
        this._wiz.abilities.bgBonus = null;
        this._wiz.equipChoices.bg = {};
        return void await this.render();
      }
      const entry = this._lists.backgrounds?.find(b => b._id === ev.target.value) ?? null;
      if (entry) {
        const doc = await CMancerLoader.getFullDocument(entry);
        this._wiz.background = {
          entry, doc,
          traitSels: { trait1: "", trait2: "", ideal: "", bond: "", flaw: "", specialty: "" },
          skillPicks: [], langPicks: []
        };
        await this._ensureBgData();
      } else {
        this._wiz.background = null;
      }
      // A different background lists different bonus abilities and skills — start fresh
      this._wiz.abilities.bgBonus = null;
      this._wiz.equipChoices.bg = {};
      await this.render();
    });

    // Custom background 2024 ability-bonus picker (shared names + state with the
    // Abilities-step box, so either UI updates the other)
    this._listenBgBonus(html);

    // Trait/ideal/bond/flaw/specialty dropdowns (present only after a background is selected)
    const traitToField = {
      bg_trait1: "trait1", bg_trait2: "trait2",
      bg_ideal: "ideal", bg_bond: "bond", bg_flaw: "flaw", bg_specialty: "specialty"
    };
    for (const [name, key] of Object.entries(traitToField)) {
      html.querySelector(`[name='${name}']`)?.addEventListener("change", ev => {
        if (!this._wiz.background) return;
        this._wiz.background.traitSels[key] = ev.target.value;
        // Sync bio fields immediately (unconditional — user is actively choosing)
        const sels = this._wiz.background.traitSels;
        if (key === "trait1" || key === "trait2") {
          this._wiz.bio.traits = [sels.trait1, sels.trait2].filter(Boolean).join("\n");
          // Disable the chosen trait in the peer dropdown to prevent duplicates
          const otherName = key === "trait1" ? "bg_trait2" : "bg_trait1";
          const otherSel  = html.querySelector(`[name='${otherName}']`);
          if (otherSel) {
            Array.from(otherSel.options).forEach(opt => {
              if (opt.value) opt.disabled = opt.value === ev.target.value && opt.value !== otherSel.value;
            });
          }
        } else if (key === "ideal") { this._wiz.bio.ideals = sels.ideal; }
        else if (key === "bond")    { this._wiz.bio.bonds  = sels.bond;  }
        else if (key === "flaw")    { this._wiz.bio.flaws  = sels.flaw;  }
      });
    }

    // Roll buttons: pick a random option from the corresponding dropdown(s), write it to
    // the bio field, and re-render so the selection shows. Personality rolls two distinct.
    const rollFrom = (selName, exclude = null) => {
      const sel = html.querySelector(`[name='${selName}']`);
      if (!sel) return null;
      const opts = Array.from(sel.options).filter(o => o.value && o.value !== exclude);
      return opts.length ? opts[Math.floor(Math.random() * opts.length)].value : null;
    };
    html.querySelectorAll("[data-bg-roll]").forEach(btn =>
      btn.addEventListener("click", () => {
        if (!this._wiz.background) return;
        const cat = btn.dataset.bgRoll;
        const t = this._wiz.background.traitSels;
        if (cat === "personality") {
          t.trait1 = rollFrom("bg_trait1");
          t.trait2 = rollFrom("bg_trait2", t.trait1);
          this._wiz.bio.traits = [t.trait1, t.trait2].filter(Boolean).join("\n");
        } else {
          const name = { ideal: "bg_ideal", bond: "bg_bond", flaw: "bg_flaw" }[cat];
          t[cat] = rollFrom(name);
          if (cat === "ideal")     this._wiz.bio.ideals = t.ideal;
          else if (cat === "bond") this._wiz.bio.bonds  = t.bond;
          else if (cat === "flaw") this._wiz.bio.flaws  = t.flaw;
        }
        this.render();
      })
    );

    // Background skill choice slots (Haunted One-style "choose N from …")
    html.querySelectorAll("[data-bg-skill-slot]").forEach(sel =>
      sel.addEventListener("change", ev => {
        if (!this._wiz.background) return;
        const slot = parseInt(ev.target.dataset.bgSkillSlot);
        const picks = [...(this._wiz.background.skillPicks ?? [])];
        // Unassign another slot holding the same skill
        if (ev.target.value) {
          for (let i = 0; i < picks.length; i++) {
            if (picks[i] === ev.target.value && i !== slot) picks[i] = null;
          }
        }
        picks[slot] = ev.target.value || null;
        this._wiz.background.skillPicks = picks;
        this.render();
      })
    );
  }

  // ── Equipment listeners ─────────────────────────────────────────────────

  _listenEquipment(html) {
    html.querySelector("[name='equip_mode']")?.addEventListener("change", async ev => {
      this._wiz.equipMode = ev.target.value;
      await this.render();
    });

    // Gold mode: roll the class starting-wealth formula (posts a PUBLIC chat roll,
    // like Roll20) and fill the amount field; or type an amount directly.
    html.querySelector("[data-gold-roll]")?.addEventListener("click", async ev => {
      const formula = ev.currentTarget.dataset.goldFormula;
      if (!formula) return;
      try {
        const roll = await (new Roll(formula)).evaluate();
        this._wiz.goldRolled = roll.total;
        const who = this._wiz.bio?.name?.trim() || "your character";
        await roll.toMessage({ flavor: `Starting Gold — ${who}`, speaker: ChatMessage.getSpeaker() });
        await this.render();
      } catch (e) { console.warn("character-mancer | gold roll failed:", e); }
    });
    html.querySelector("[data-gold-amount]")?.addEventListener("change", ev => {
      const v = parseInt(ev.target.value, 10);
      this._wiz.goldRolled = Number.isFinite(v) ? Math.max(0, v) : null;
    });

    // Option radios (choose A / B / C within a group). MUST be input-scoped: the
    // typepick <select> below also carries data-equip-group, and letting its change
    // event hit this listener clobbered opt with an item id (live bug 2026-07-01,
    // "picked Handaxe, got Rapier").
    html.querySelectorAll("input[data-equip-group]").forEach(radio =>
      radio.addEventListener("change", ev => {
        const sec = ev.target.dataset.equipSection;
        const gidx = ev.target.dataset.equipGroup;
        const st = this._wiz.equipChoices[sec] ?? (this._wiz.equipChoices[sec] = {});
        st[gidx] = { opt: ev.target.value, picks: {} }; // switching options resets type picks
        this.render();
      })
    );

    // "any simple weapon"-style dropdowns → concrete item pick
    html.querySelectorAll("[data-equip-typepick]").forEach(sel =>
      sel.addEventListener("change", ev => {
        const { equipSection: sec, equipGroup: gidx, equipRow: ridx } = ev.target.dataset;
        const st = this._wiz.equipChoices[sec] ?? (this._wiz.equipChoices[sec] = {});
        const g = st[gidx] ?? (st[gidx] = {});
        (g.picks ?? (g.picks = {}))[ridx] = ev.target.value;
        this.render();
      })
    );
  }

  // ── Spells listeners ────────────────────────────────────────────────────

  _listenSpells(html) {
    html.querySelectorAll("[data-spell-id]").forEach(cb =>
      cb.addEventListener("change", ev => {
        const id    = ev.target.dataset.spellId;
        const entry = [...(this._lists.spells ?? [])].find(s => s._id === id);
        if (!entry) return;
        if (ev.target.checked) {
          // HARD CAP (user request 2026-07-03): refuse the pick when the bucket
          // (cantrips / 1st-level) is already full.
          const lvl = this._spellLevelOf(entry);
          const { cantripCount, spellCount } = this._ctxSpellsSync();
          const cap = lvl === 0 ? cantripCount : spellCount;
          const have = this._wiz.spells.filter(s => this._spellLevelOf(s.entry) === lvl).length;
          if (cap > 0 && have >= cap) {
            ev.target.checked = false;
            ui.notifications.warn(`You can only choose ${cap} ${lvl === 0 ? "cantrips" : "1st-level spells"}. Deselect one first.`);
            return;
          }
          if (!this._wiz.spells.find(s => s.entry._id === id))
            this._wiz.spells.push({ entry });
        } else {
          this._wiz.spells = this._wiz.spells.filter(s => s.entry._id !== id);
        }
        // Update checkbox counts + disable states
        this._refreshSpellCounts(html);
      })
    );
    this._refreshSpellCounts(html); // initial disable pass (e.g. revisiting the step)
  }

  _refreshSpellCounts(html) {
    const { cantripCount, spellCount } = this._ctxSpellsSync();
    const selectedCantrips = this._wiz.spells.filter(s => this._spellLevelOf(s.entry) === 0).length;
    const selectedSpells   = this._wiz.spells.filter(s => this._spellLevelOf(s.entry) === 1).length;
    html.querySelector(".cm-cantrip-count")  && (html.querySelector(".cm-cantrip-count").textContent  = `${selectedCantrips}/${cantripCount}`);
    html.querySelector(".cm-spell1-count")   && (html.querySelector(".cm-spell1-count").textContent   = `${selectedSpells}/${spellCount}`);
    // Grey out unchecked boxes in any bucket that hit its cap
    const capFor = { 0: cantripCount, 1: spellCount };
    const haveFor = { 0: selectedCantrips, 1: selectedSpells };
    html.querySelectorAll("[data-spell-id]").forEach(cb => {
      const lvl = Number(cb.dataset.spellLevel ?? "1");
      const cap = capFor[lvl] ?? 0;
      cb.disabled = !cb.checked && cap > 0 && haveFor[lvl] >= cap;
    });
  }

  _ctxSpellsSync() {
    const clsName = (this._wiz.cls?.doc?.name ?? "").toLowerCase();
    return { cantripCount: this._cantripCount(clsName), spellCount: this._spellCount(clsName) };
  }

  // ── Feats listeners ─────────────────────────────────────────────────────

  _listenFeats(html) {
    html.querySelector("[name='feat']")?.addEventListener("change", async ev => {
      const entry = this._lists.feats?.find(f => f._id === ev.target.value) ?? null;
      if (entry) {
        const doc = await CMancerLoader.getFullDocument(entry);
        this._wiz.feats = [{ entry, doc }];
      } else {
        this._wiz.feats = [];
      }
      await this.render();
    });
  }

  // ── Bio listeners ───────────────────────────────────────────────────────

  _listenBio(html) {
    const fields = ["name","age","height","weight","eyes","hair","skin","backstory","traits","ideals","bonds","flaws"];
    for (const f of fields) {
      html.querySelector(`[name='bio_${f}']`)?.addEventListener("input", ev => {
        this._wiz.bio[f] = ev.target.value;
      });
    }
  }

  _listenToken(html) {
    const t = this._wiz.token;

    // Native OS file dialog (hidden <input type=file>) → upload to the Mancer Art
    // folder with a forced filename, rather than Foundry's own file browser.
    for (const which of ["portrait", "token"]) {
      html.querySelector(`[data-token-upload='${which}']`)?.addEventListener("click", () =>
        html.querySelector(`[data-token-file='${which}']`)?.click());
      html.querySelector(`[data-token-file='${which}']`)?.addEventListener("change", async ev => {
        const f = ev.target.files?.[0];
        // ALWAYS clear the input: a file input's change event only fires when the value
        // differs, so without this, re-picking the same file (the natural retry after a
        // hiccup) is a silent no-op — the exact "it won't take my art" bug (2026-07-08).
        ev.target.value = "";
        if (!f) return;
        const ext  = (f.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
        const path = await this._uploadArt(f, which, ext);
        if (path) {
          t._ver = (t._ver || 0) + 1; // re-upload overwrote the forced filename → bust caches
          if (which === "portrait") { t.portrait = path; if (t.sameAsPortrait) this._resetCrop(); }
          else { t.tokenImg = path; t.sameAsPortrait = false; this._resetCrop(); }
          this.render();
        }
      });
    }

    // Direct path entry (paste a path to art the GM already added)
    html.querySelector("[data-token-path='portrait']")?.addEventListener("change", ev => {
      t.portrait = ev.target.value.trim(); t._ver = (t._ver || 0) + 1;
      if (t.sameAsPortrait) this._resetCrop(); this.render();
    });
    html.querySelector("[data-token-path='token']")?.addEventListener("change", ev => {
      t.tokenImg = ev.target.value.trim(); t._ver = (t._ver || 0) + 1;
      t.sameAsPortrait = false; this._resetCrop(); this.render();
    });

    // "Use the portrait as the token" toggle — different source, so reset the framing
    html.querySelector("[data-token-same]")?.addEventListener("change", ev => {
      t.sameAsPortrait = ev.target.checked; this._resetCrop(); this.render();
    });

    // The crop editor is ALWAYS live whenever there's a token image (no button).
    this._setupCropEditor(html);

    // Frame picker (border + background + overlay) — all update live without a full
    // re-render, so the crop image doesn't flash/reload on every tweak.
    this._refreshBorderVisuals = () => {
      html.querySelectorAll("[data-border-swatch]").forEach(cv =>
        this._drawSwatch(cv, cv.dataset.borderSwatch));
      this._redrawCrop?.();
    };
    // Patch t.frame IN PLACE so border tweaks never drop background/overlay fields.
    const setFrame = patch => { t.frame = { ...t.frame, ...patch }; };

    // ── Border ──
    html.querySelectorAll("[data-border-style]").forEach(btn =>
      btn.addEventListener("click", () => {
        setFrame({ style: btn.dataset.borderStyle });
        html.querySelectorAll("[data-border-style]").forEach(b =>
          b.classList.toggle("is-selected", b.dataset.borderStyle === t.frame.style));
        this._refreshBorderVisuals();
      }));
    html.querySelector("[data-border-color]")?.addEventListener("input", ev => {
      setFrame({ color: ev.target.value }); this._refreshBorderVisuals();
    });
    html.querySelectorAll("[data-border-preset]").forEach(btn =>
      btn.addEventListener("click", () => {
        const hex = btn.dataset.borderPreset;
        setFrame({ color: hex });
        const picker = html.querySelector("[data-border-color]"); if (picker) picker.value = hex;
        this._refreshBorderVisuals();
      }));
    html.querySelector("[data-border-thickness]")?.addEventListener("input", ev => {
      setFrame({ thickness: parseInt(ev.target.value, 10) || 8 }); this._refreshBorderVisuals();
    });
    html.querySelector("[data-border-opacity]")?.addEventListener("input", ev => {
      setFrame({ opacity: (parseInt(ev.target.value, 10) || 0) / 100 }); this._redrawCrop?.();
    });

    // ── Background fill ──
    const bgToggle = html.querySelector("[data-bg-on]");
    const bgColor  = html.querySelector("[data-bg-color]");
    bgToggle?.addEventListener("change", () => {
      setFrame({ bgColor: bgToggle.checked ? (bgColor?.value || "#808080") : "" });
      this._redrawCrop?.();
    });
    bgColor?.addEventListener("input", ev => {
      if (bgToggle) bgToggle.checked = true;
      setFrame({ bgColor: ev.target.value }); this._redrawCrop?.();
    });

    // ── Overlay ──
    html.querySelectorAll("[data-overlay-style]").forEach(btn =>
      btn.addEventListener("click", () => {
        setFrame({ overlayStyle: btn.dataset.overlayStyle });
        html.querySelectorAll("[data-overlay-style]").forEach(b =>
          b.classList.toggle("is-selected", b.dataset.overlayStyle === t.frame.overlayStyle));
        this._redrawCrop?.();
      }));
    const ovTint  = html.querySelector("[data-overlay-tint-on]");
    const ovColor = html.querySelector("[data-overlay-color]");
    ovTint?.addEventListener("change", () => {
      setFrame({ overlayColor: ovTint.checked ? (ovColor?.value || "#000000") : "" });
      this._redrawCrop?.();
    });
    ovColor?.addEventListener("input", ev => {
      if (ovTint) ovTint.checked = true;
      setFrame({ overlayColor: ev.target.value }); this._redrawCrop?.();
    });
    html.querySelector("[data-overlay-opacity]")?.addEventListener("input", ev => {
      setFrame({ overlayOpacity: (parseInt(ev.target.value, 10) || 0) / 100 }); this._redrawCrop?.();
    });

    this._refreshBorderVisuals(); // initial swatch paint
  }

  _resetCrop() { this._wiz.token._crop = { zoom: 1, ox: 0, oy: 0 }; }

  /** Placeholder art (Foundry mystery-man, dnd5e stock token SVGs) is not "chosen art" —
   *  treat it as empty so the token step can show its honest upload-prompt state. */
  static _realArt(src) {
    const s = (src || "").trim();
    if (!s || s === "icons/svg/mystery-man.svg") return "";
    if (s.startsWith("systems/dnd5e/icons/svg/actors/")) return "";
    return s;
  }

  /** Current token source image (uploaded token, or the portrait when "same as portrait").
   *  strict=true (the editor): with "same as portrait" OFF and no token image chosen,
   *  return "" so the UI shows the upload prompt instead of silently reusing the portrait.
   *  strict=false (FINISH): keep the portrait fallback — never produce a token-less actor. */
  _tokenSrc(strict = false) {
    const t = this._wiz.token;
    if (t.sameAsPortrait !== false) return t.portrait || "";
    return t.tokenImg || (strict ? "" : t.portrait) || "";
  }

  /** Uploads overwrite the same forced filename ([char]_kind.ext), so once a re-upload has
   *  happened the browser/PIXI cache can serve stale bytes for that URL. _ver bumps on every
   *  upload; appending it as a query forces a fresh fetch without changing the stored path. */
  _bustCache(src) {
    const v = this._wiz.token._ver;
    if (!v || !src || src.startsWith("data:")) return src;
    return src + (src.includes("?") ? "&" : "?") + "cm=" + v;
  }

  /** Live token framing: drag to pan, wheel/slider to zoom, within the round token frame.
   *  Draws straight onto the canvas (no wizard re-render mid-interaction) and keeps the
   *  {zoom,ox,oy} state on _wiz.token._crop — the finish step renders that framing to the
   *  actual token image. No commit button: whatever you leave it at is the token. */
  _setupCropEditor(html) {
    const t   = this._wiz.token;
    const cv  = html.querySelector("[data-crop-canvas]");
    const src = this._tokenSrc(true);
    if (!cv || !src) return;
    const ctx  = cv.getContext("2d");
    const size = cv.width;
    const st   = t._crop ??= { zoom: 1, ox: 0, oy: 0 };
    const img  = new Image();
    img.crossOrigin = "anonymous";

    // Immediate feedback while the image fetches — otherwise the frame sits black
    // after an upload and reads as "my art didn't take".
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = "#999"; ctx.font = "13px sans-serif"; ctx.textAlign = "center";
    ctx.fillText("Loading image…", size / 2, size / 2);

    const draw = () => {
      ctx.clearRect(0, 0, size, size);
      if (!img.complete || !img.naturalWidth) return;
      const bg = this._effectiveBgColor();
      if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, size, size); }
      const base = Math.max(size / img.naturalWidth, size / img.naturalHeight);
      const s  = base * st.zoom;
      const iw = img.naturalWidth * s, ih = img.naturalHeight * s;
      const maxX = Math.max(0, (iw - size) / 2), maxY = Math.max(0, (ih - size) / 2);
      st.ox = Math.max(-maxX, Math.min(maxX, st.ox));
      st.oy = Math.max(-maxY, Math.min(maxY, st.oy));
      ctx.drawImage(img, (size - iw) / 2 + st.ox, (size - ih) / 2 + st.oy, iw, ih);
      // Live frame preview (CSS rounds the stage): overlay over the art, ring on top.
      this._drawOverlay(ctx, size);
      this._drawTokenBorder(ctx, size, this._effectiveBorder());
    };
    img.onload  = draw;
    // Let a later colour/thickness/style change (or an ornate SVG finishing loading)
    // repaint this canvas without rebuilding the whole editor.
    this._redrawCrop = draw;
    img.onerror = () => {
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = "#999"; ctx.font = "13px sans-serif"; ctx.textAlign = "center";
      ctx.fillText("Image could not be loaded", size / 2, size / 2);
    };
    img.src = this._bustCache(src);

    let dragging = false, lx = 0, ly = 0;
    cv.addEventListener("mousedown",  e => { dragging = true; lx = e.offsetX; ly = e.offsetY; });
    cv.addEventListener("mousemove",  e => { if (!dragging) return; st.ox += e.offsetX - lx; st.oy += e.offsetY - ly; lx = e.offsetX; ly = e.offsetY; draw(); });
    cv.addEventListener("mouseup",    () => { dragging = false; });
    cv.addEventListener("mouseleave", () => { dragging = false; });
    cv.addEventListener("wheel", e => {
      e.preventDefault();
      st.zoom = Math.max(1, Math.min(5, st.zoom * (e.deltaY < 0 ? 1.1 : 0.9)));
      const slider = html.querySelector("[data-crop-zoom]"); if (slider) slider.value = Math.round(st.zoom * 100);
      draw();
    }, { passive: false });
    html.querySelector("[data-crop-zoom]")?.addEventListener("input", ev => {
      st.zoom = Math.max(1, (parseInt(ev.target.value) || 100) / 100); draw();
    });
  }

  // ── Token border (Token-Stamp-style ring) ────────────────────────────────

  /** GM-preset + built-in frame defaults (border + background + overlay), safe
   *  before settings exist. */
  static _frameDefaults() {
    const get = (k, d) => { try { return game.settings.get("character-mancer", k); } catch (e) { return d; } };
    const op = Number(get("tokenBorderOpacity", 1));
    return {
      style:          get("tokenBorderStyle", "plain"),
      color:          get("tokenBorderColor", "#111111"),
      thickness:      Number(get("tokenBorderThickness", 8)) || 8,
      opacity:        Number.isFinite(op) ? op : 1,
      bgColor:        "",         // transparent behind the token art
      overlayStyle:   "none",
      overlayColor:   "",         // "" = the overlay's native black/white
      overlayOpacity: 0.5
    };
  }

  /** The border actually in effect (per-character choice, each field falling back
   *  to the default so a partial/rebuild state can't produce an undefined field). */
  _effectiveBorder() {
    const b = this._wiz.token.frame || {};
    const g = CharacterMancerApp._frameDefaults();
    const op = b.opacity ?? g.opacity;
    return {
      style:     b.style     ?? g.style,
      color:     b.color     ?? g.color,
      thickness: b.thickness ?? g.thickness,
      opacity:   Math.max(0, Math.min(1, Number.isFinite(op) ? op : 1))
    };
  }

  /** The overlay (radial light/shadow) actually in effect. */
  _effectiveOverlay() {
    const b = this._wiz.token.frame || {};
    const g = CharacterMancerApp._frameDefaults();
    const op = b.overlayOpacity ?? g.overlayOpacity;
    return {
      style:   b.overlayStyle ?? g.overlayStyle,
      color:   b.overlayColor ?? g.overlayColor,
      opacity: Math.max(0, Math.min(1, Number.isFinite(op) ? op : 0.5))
    };
  }

  /** Background fill colour behind the token art ("" = transparent). */
  _effectiveBgColor() {
    const c = (this._wiz.token.frame || {}).bgColor ?? "";
    return CharacterMancerApp._hexToRgb(c) ? c : "";
  }

  /** #rrggbb / #rgb → {r,g,b} (null if unparseable). */
  static _hexToRgb(hex) {
    const s = String(hex ?? "").trim().replace(/^#/, "");
    const h = s.length === 3 ? s.split("").map(x => x + x).join("") : s;
    if (!/^[0-9a-f]{6}$/i.test(h)) return null;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }

  /** Lighten (amt>0, toward white) or darken (amt<0, toward black) a hex colour. */
  static _shade(hex, amt) {
    const c = CharacterMancerApp._hexToRgb(hex);
    if (!c) return hex;
    const t = amt < 0 ? 0 : 255, p = Math.min(1, Math.abs(amt));
    const m = v => Math.round((t - v) * p + v);
    return `rgb(${m(c.r)},${m(c.g)},${m(c.b)})`;
  }

  /** Cached <img> for an ornate border SVG; redraws visuals once it loads. */
  _borderImg(id, asset) {
    this._borderImgCache ??= {};
    let img = this._borderImgCache[id];
    if (img) return img;
    img = this._borderImgCache[id] = new Image();
    img.crossOrigin = "anonymous";
    img.onload  = () => this._refreshBorderVisuals?.();
    img.onerror = () => {};
    img.src = `modules/character-mancer/${asset}`;
    return img;
  }


  /** Draw the chosen border ring into `ctx` over a `size`×`size` token. Shared by
   *  the live crop preview, the style swatches, and the final export so all three
   *  render identically. Thickness is defined in 400px-export space and scales. */
  _drawTokenBorder(ctx, size, border) {
    const b = border || this._effectiveBorder();
    const style = b.style || "none";
    if (style === "none") return;
    const color = CharacterMancerApp._hexToRgb(b.color) ? b.color : "#111111";
    const opacity = Math.max(0, Math.min(1, b.opacity ?? 1));
    if (opacity <= 0) return;
    const lw = Math.max(1, (Number(b.thickness) || 8) * size / 400);
    const cx = size / 2, cy = size / 2;

    const spec = CharacterMancerApp.TOKEN_BORDERS.find(s => s.id === style);
    if (spec?.kind === "art") {
      ctx.save(); ctx.globalAlpha = opacity;
      this._drawArtBorder(ctx, size, spec, color);
      ctx.restore(); return;
    }

    // Path radius so the stroke's OUTER edge sits flush with the token edge.
    const ringR = w => size / 2 - w / 2;
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.lineCap = "butt";
    switch (style) {
      case "plain": {
        ctx.lineWidth = lw; ctx.strokeStyle = color;
        ctx.beginPath(); ctx.arc(cx, cy, ringR(lw), 0, Math.PI * 2); ctx.stroke();
        break;
      }
      case "bold": {
        const w = lw * 1.8;
        ctx.lineWidth = w; ctx.strokeStyle = color;
        ctx.beginPath(); ctx.arc(cx, cy, ringR(w), 0, Math.PI * 2); ctx.stroke();
        break;
      }
      case "double": {
        const w = Math.max(1, lw * 0.34);
        const outerR = size / 2 - w / 2;
        const innerR = outerR - lw * 1.1;
        ctx.lineWidth = w; ctx.strokeStyle = color;
        ctx.beginPath(); ctx.arc(cx, cy, outerR, 0, Math.PI * 2); ctx.stroke();
        if (innerR > w) { ctx.beginPath(); ctx.arc(cx, cy, innerR, 0, Math.PI * 2); ctx.stroke(); }
        break;
      }
      case "dashed": {
        ctx.lineWidth = lw; ctx.strokeStyle = color;
        ctx.setLineDash([lw * 1.7, lw * 1.15]);
        ctx.beginPath(); ctx.arc(cx, cy, ringR(lw), 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        break;
      }
      case "metal": {
        // Base band, then a light highlight at the outer edge and a dark shadow at
        // the inner edge → a beveled, metallic read that follows the chosen colour.
        ctx.lineWidth = lw; ctx.strokeStyle = color;
        ctx.beginPath(); ctx.arc(cx, cy, ringR(lw), 0, Math.PI * 2); ctx.stroke();
        const hw = Math.max(1, lw * 0.28);
        ctx.lineWidth = hw;
        ctx.strokeStyle = CharacterMancerApp._shade(color, 0.55);
        ctx.beginPath(); ctx.arc(cx, cy, size / 2 - hw / 2, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = CharacterMancerApp._shade(color, -0.5);
        ctx.beginPath(); ctx.arc(cx, cy, size / 2 - lw + hw / 2, 0, Math.PI * 2); ctx.stroke();
        break;
      }
      case "gems": {
        ctx.lineWidth = lw; ctx.strokeStyle = color;
        const rr = ringR(lw);
        ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.stroke();
        const gemR = Math.max(2, lw * 0.95);
        for (const deg of [0, 90, 180, 270]) {
          const a = deg * Math.PI / 180;
          const gx = cx + Math.cos(a) * rr, gy = cy + Math.sin(a) * rr;
          ctx.beginPath(); ctx.arc(gx, gy, gemR, 0, Math.PI * 2);
          ctx.fillStyle = CharacterMancerApp._shade(color, 0.35); ctx.fill();
          ctx.lineWidth = Math.max(1, gemR * 0.35);
          ctx.strokeStyle = CharacterMancerApp._shade(color, -0.4); ctx.stroke();
          ctx.beginPath(); ctx.arc(gx - gemR * 0.3, gy - gemR * 0.3, gemR * 0.28, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255,255,255,0.85)"; ctx.fill();
        }
        break;
      }
      case "glow": {
        ctx.shadowColor = color; ctx.shadowBlur = lw * 2.2;
        ctx.lineWidth = Math.max(1, lw * 0.6); ctx.strokeStyle = color;
        const r = ringR(lw * 0.6);
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); // intensify
        break;
      }
    }
    ctx.restore();
  }

  /** Draw an ornate greyscale ring recoloured to the chosen colour. Flat-fill gives
   *  a vivid tint (so mid-grey art doesn't come out muddy), then a partial multiply
   *  of the original re-introduces the engraved shading; everything is clipped back
   *  to the art's own silhouette. */
  _drawArtBorder(ctx, size, spec, color) {
    const img = this._borderImg(spec.id, spec.asset);
    if (!img.complete || !img.naturalWidth) return; // not loaded yet; onload redraws
    const off = document.createElement("canvas"); off.width = off.height = size;
    const octx = off.getContext("2d");
    octx.drawImage(img, 0, 0, size, size);            // greyscale art (alpha = shape)
    octx.globalCompositeOperation = "source-in";      // flat, vivid tint over the shape
    octx.fillStyle = color; octx.fillRect(0, 0, size, size);
    octx.globalCompositeOperation = "multiply";       // re-apply the art's own shading
    octx.globalAlpha = 0.5;
    octx.drawImage(img, 0, 0, size, size);
    octx.globalAlpha = 1;
    octx.globalCompositeOperation = "destination-in"; // safety re-clip to the alpha
    octx.drawImage(img, 0, 0, size, size);
    ctx.drawImage(off, 0, 0);
  }

  /** Resolve when an <img> has finished decoding (or errored). */
  _awaitImg(img) {
    if (img.complete && img.naturalWidth) return Promise.resolve();
    return new Promise(res => {
      img.addEventListener("load", res, { once: true });
      img.addEventListener("error", res, { once: true });
    });
  }

  /** Bake a radial light/shadow overlay over the token, recoloured to the chosen
   *  tint ("" = the overlay's native black/white) and scaled by opacity, clipped to
   *  the circular token face. */
  _drawOverlay(ctx, size) {
    const ov = this._effectiveOverlay();
    if (!ov.style || ov.style === "none" || ov.opacity <= 0) return;
    const spec = CharacterMancerApp.TOKEN_OVERLAYS.find(o => o.id === ov.style);
    if (!spec?.asset) return;
    const img = this._borderImg("ov_" + spec.id, spec.asset);
    if (!img.complete || !img.naturalWidth) return; // onload → _refreshBorderVisuals
    let src = img;
    if (CharacterMancerApp._hexToRgb(ov.color)) {   // recolour, keep the alpha gradient
      const off = document.createElement("canvas"); off.width = off.height = size;
      const o = off.getContext("2d");
      o.drawImage(img, 0, 0, size, size);
      o.globalCompositeOperation = "source-in";
      o.fillStyle = ov.color; o.fillRect(0, 0, size, size);
      src = off;
    }
    ctx.save();
    ctx.globalAlpha = ov.opacity;
    ctx.beginPath(); ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(src, 0, 0, size, size);
    ctx.restore();
  }

  /** Paint one style-picker swatch: a neutral disc wearing that border style in the
   *  currently-chosen colour. A fixed thickness keeps every style legible at swatch
   *  size regardless of the user's thickness slider (the live preview shows the real
   *  thickness). */
  _drawSwatch(canvas, styleId) {
    const size = canvas.width;
    const ctx  = canvas.getContext("2d");
    ctx.clearRect(0, 0, size, size);
    ctx.beginPath(); ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
    ctx.fillStyle = "#70706f"; ctx.fill();
    const eb = this._effectiveBorder();
    this._drawTokenBorder(ctx, size, { style: styleId, color: eb.color, thickness: 36 });
  }

  /** Render the current token framing to a square webp blob (for finish upload).
   *  Uses CROP_EDITOR_PX as the offset reference so the output matches the editor 1:1. */
  async _buildCroppedTokenBlob() {
    const src = this._tokenSrc();
    if (!src) return null;
    const crop = this._wiz.token._crop || { zoom: 1, ox: 0, oy: 0 };
    const border  = this._effectiveBorder();
    const overlay = this._effectiveOverlay();
    const bgColor = this._effectiveBgColor();
    // Ornate borders/overlays overlay a PNG — decode them before compositing so the
    // very first export can't bake a token missing its border or overlay.
    const bSpec = CharacterMancerApp.TOKEN_BORDERS.find(s => s.id === border.style);
    if (bSpec?.kind === "art") await this._awaitImg(this._borderImg(bSpec.id, bSpec.asset));
    const oSpec = CharacterMancerApp.TOKEN_OVERLAYS.find(o => o.id === overlay.style);
    if (oSpec?.asset) await this._awaitImg(this._borderImg("ov_" + oSpec.id, oSpec.asset));
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const out = 400, k = out / CharacterMancerApp.CROP_EDITOR_PX;
          const cv = document.createElement("canvas"); cv.width = cv.height = out;
          const ctx = cv.getContext("2d");
          // Optional solid background behind the art (fills transparent cut-outs).
          if (bgColor) { ctx.fillStyle = bgColor; ctx.fillRect(0, 0, out, out); }
          const base = Math.max(out / img.naturalWidth, out / img.naturalHeight);
          const s  = base * (crop.zoom || 1);
          const iw = img.naturalWidth * s, ih = img.naturalHeight * s;
          const maxX = Math.max(0, (iw - out) / 2), maxY = Math.max(0, (ih - out) / 2);
          const ox = Math.max(-maxX, Math.min(maxX, (crop.ox || 0) * k));
          const oy = Math.max(-maxY, Math.min(maxY, (crop.oy || 0) * k));
          ctx.drawImage(img, (out - iw) / 2 + ox, (out - ih) / 2 + oy, iw, ih);
          // Mask [background + art] to a circle so the token drops on the map ROUND.
          ctx.globalCompositeOperation = "destination-in";
          ctx.beginPath(); ctx.arc(out / 2, out / 2, out / 2, 0, Math.PI * 2); ctx.fill();
          ctx.globalCompositeOperation = "source-over";
          // Radial overlay over the token face, then the border ring on top.
          this._drawOverlay(ctx, out);
          this._drawTokenBorder(ctx, out, border);
          cv.toBlob(b => resolve(b), "image/png"); // PNG: crisp alpha at the mask edge
        } catch (e) { resolve(null); }
      };
      img.onerror = () => resolve(null);
      img.src = this._bustCache(src); // fresh bytes even when a re-upload reused the name
    });
  }

  /** Push a freshly-baked token image onto this actor's already-placed tokens across every
   *  scene. _finish only updates the PROTOTYPE token, so on a rebuild a token already on a
   *  map would keep its old picture. Only tokens still wearing the PREVIOUS generated art
   *  (same path, ignoring the cache-bust query) or a placeholder are refreshed — a token the
   *  GM hand-retextured keeps its own art. No-ops on a fresh build (no placed tokens yet). */
  async _syncPlacedTokens(actor, prevSrc, newSrc) {
    if (!actor?.id || !newSrc) return;
    const strip = s => String(s || "").split("?")[0];
    const prevBase = strip(prevSrc);
    try {
      for (const scene of game.scenes) {
        const updates = [];
        for (const tok of scene.tokens) {
          if (tok.actorId !== actor.id) continue;
          const curReal = CharacterMancerApp._realArt(tok.texture?.src); // "" for placeholders
          // Skip tokens wearing real, hand-set art that isn't the previous generated image.
          if (curReal && strip(tok.texture?.src) !== prevBase) continue;
          updates.push({ _id: tok.id, "texture.src": newSrc, "texture.fit": "contain" });
        }
        if (updates.length) await scene.updateEmbeddedDocuments("Token", updates);
      }
    } catch (e) {
      console.warn("character-mancer | placed-token refresh failed:", e);
    }
  }

  // ── Navigation ──────────────────────────────────────────────────────────

  async _stepNext() {
    if (!this._validateStep()) return;
    if (this._step < CharacterMancerApp.STEPS.length - 1) {
      this._step++;
      await this.render();
    }
  }

  async _stepBack() {
    if (this._step > 0) {
      this._step--;
      await this.render();
    }
  }

  _validateStep() {
    const step = CharacterMancerApp.STEPS[this._step];
    switch (step) {
      case "race":
        if (!this._wiz.race) {
          ui.notifications.warn("Please choose a race before continuing.");
          return false;
        }
        if (this._wiz.race.custom && !this._wiz.race.custom.name?.trim()) {
          ui.notifications.warn("Give your custom race a name before continuing.");
          return false;
        }
        break;
      case "class":
        if (!this._wiz.cls) {
          ui.notifications.warn("Please choose a class before continuing.");
          return false;
        }
        if (this._wiz.cls.custom) {
          if (!this._wiz.cls.custom.name?.trim()) {
            ui.notifications.warn("Give your custom class a name before continuing.");
            return false;
          }
          if (!this._wiz.cls.custom.hitDie) {
            ui.notifications.warn("Choose a hit die for your custom class before continuing.");
            return false;
          }
        }
        break;
      case "background":
        if (!this._wiz.background) {
          ui.notifications.warn("Please choose a background before continuing.");
          return false;
        }
        if (this._wiz.background.custom && !this._wiz.background.custom.name?.trim()) {
          ui.notifications.warn("Give your custom background a name before continuing.");
          return false;
        }
        break;
      case "abilities": {
        const method = this._wiz.abilities.method;
        if (method === "standard") {
          const unassigned = CharacterMancerApp.ABILITY_KEYS.filter(
            k => this._wiz.abilities.assigned[k] === null
          );
          if (unassigned.length > 0) {
            ui.notifications.warn("Please assign a score to every ability before continuing.");
            return false;
          }
        }
        if (method === "roll") {
          if (!this._wiz.abilities.rolledPool) {
            ui.notifications.warn("Roll your ability scores before continuing.");
            return false;
          }
          const ra = this._wiz.abilities.rollAssigned ?? {};
          const unassigned = CharacterMancerApp.ABILITY_KEYS.filter(k => ra[k] == null);
          if (unassigned.length > 0) {
            ui.notifications.warn("Assign every rolled score to an ability before continuing.");
            return false;
          }
        }
        break;
      }
    }
    return true;
  }

  async _confirmCancel() {
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: "Cancel Character Mancer" },
      content: "<p>Are you sure you want to cancel? No changes will be made to the character sheet.</p>",
      yes: { label: "Yes, Cancel" },
      no:  { label: "Continue Building" }
    });
    if (confirmed) this.close();
  }

  // ── Finalization ────────────────────────────────────────────────────────

  /** FALLBACK ONLY (since the 2026-07-01 headless rework): normal finishes go through
   *  _createItemsHeadless, which bypasses the interceptors outright; this dialog-tolerant
   *  path remains for any item the batch create somehow misses.
   *  Embeds a single item onto the actor and waits until it's actually there. A direct
   *  actor.createEmbeddedDocuments() call can resolve immediately while creating NOTHING --
   *  confirmed live 2026-07-01 for two independent, unrelated causes: (1) dnd5e intercepts the
   *  create whenever system.advancement.length > 0 and opens its own multi-step dialog chain
   *  (skills, starting equipment, spells, hit points), not committing anything until the user
   *  clicks through it; (2) separately, Plutonium's own "Import via Plutonium?" confirmation can
   *  intercept ANY item creation -- including a plain background with zero advancement data,
   *  which silently failed to attach in testing despite the create call resolving without error.
   *  Since either layer can apply to any item, every item goes through the same wait here rather
   *  than trying to pre-classify which items are "safe" to batch-create.
   *  IMPORTANT: this deliberately does NOT construct its own AdvancementManager (no
   *  `AdvancementManager.forNewItem(...).render(true)`) -- that path was tried and, despite the
   *  dialogs visually completing, left the actor with zero items every time (root cause not fully
   *  pinned down). Letting dnd5e/Plutonium's own internal hooks drive the whole thing -- by just
   *  doing the plain createEmbeddedDocuments call below -- is the one path confirmed to actually
   *  persist items. This only reacts to whatever dialogs dnd5e/Plutonium open on their own; it
   *  never opens one itself.
   *  Known gap: native dnd5e/Plutonium dialogs will interleave with CharacterMancer's own themed
   *  wizard UI rather than being folded into it -- acceptable for now, tracked as future work. */
  async _embedItem(actor, itemObj) {
    const itemName = itemObj.name;
    const itemType = itemObj.type;
    const countBefore = actor.items.size;
    const isPresent = () => actor.items.size > countBefore
      && actor.items.some(i => i.name === itemName && i.type === itemType);

    let createErr = null;
    try {
      await actor.createEmbeddedDocuments("Item", [itemObj]);
    } catch (e) {
      createErr = e;
    }

    // Common case: nothing intercepted the create -- the item is already there, no need to wait.
    if (isPresent()) return true;
    if (createErr) {
      console.warn(`character-mancer | createEmbeddedDocuments threw for "${itemName}"`, createErr);
    }

    // Three independent completion signals, whichever fires first wins. The hook alone is not
    // reliable enough on its own (confirmed live: a sequential embed right after another one on
    // the same actor hung with no hook firing, no dialog visible, and no thrown error). Polling
    // for the item actually showing up catches that case; the timeout is a last-resort backstop
    // so _finish() can never hang the wizard forever even if something unforeseen goes wrong.
    return new Promise((resolve) => {
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        Hooks.off("dnd5e.advancementManagerComplete", hookId);
        clearInterval(pollId);
        clearTimeout(timeoutId);
        resolve(result);
      };
      const hookId = Hooks.on("dnd5e.advancementManagerComplete", (mgr) => {
        if (mgr.actor?.id !== actor.id) return;
        finish(true);
      });
      const pollId = setInterval(() => {
        if (isPresent()) finish(true);
      }, 1500);
      const timeoutId = setTimeout(() => {
        console.warn(`character-mancer | Timed out waiting for "${itemName}" to be created -- continuing anyway.`);
        finish(false);
      }, 5 * 60 * 1000);
    });
  }

  // ── Custom content item builders (one-off, Roll20-style; no compendium writes) ──

  /** Escape free text and turn blank-line-separated blocks into paragraphs. */
  _customText(s) {
    const esc = String(s ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const paras = esc.split(/\n{2,}/).map(p => p.trim()).filter(Boolean)
      .map(p => `<p>${p.replace(/\n/g, "<br>")}</p>`);
    return paras.join("") || "";
  }

  /** Human-readable proficiency list for a custom item's description. */
  _customProfsHTML(profs) {
    const rows = (profs ?? []).filter(p => p.value?.trim() || (p.type === "skill" && p.value));
    if (!rows.length) return "";
    const items = rows.map(p => {
      const label = CharacterMancerApp.PROF_TYPES[p.type] ?? p.type;
      const value = p.type === "skill" ? (CharacterMancerApp.SKILL_KEYS[p.value] ?? p.value) : p.value;
      return `<li><strong>${label}:</strong> ${this._customText(value).replace(/^<p>|<\/p>$/g, "")}</li>`;
    });
    return `<h4>Proficiencies</h4><ul>${items.join("")}</ul>`;
  }

  _customFeaturesHTML(features) {
    const rows = (features ?? []).filter(f => f.name?.trim());
    if (!rows.length) return "";
    return rows.map(f =>
      `<h4>${this._customText(f.name).replace(/^<p>|<\/p>$/g, "")}</h4>${this._customText(f.desc)}`
    ).join("");
  }

  _customRaceItem() {
    const st = this._wiz.race.custom;
    const name = st.name?.trim() || "Custom Race";
    const bonusTxt = CharacterMancerApp.ABILITY_KEYS
      .filter(k => st.bonuses?.[k])
      .map(k => `${CharacterMancerApp.ABILITY_LABELS[k]} ${st.bonuses[k] > 0 ? "+" : ""}${st.bonuses[k]}`)
      .join(", ");
    const summary =
      `<p><em>Custom race created with the Character Mancer.</em></p><ul>` +
      (bonusTxt ? `<li><strong>Ability Score Increase:</strong> ${bonusTxt}</li>` : "") +
      `<li><strong>Creature Type:</strong> ${this._customText(st.creatureType || "Humanoid").replace(/^<p>|<\/p>$/g, "")}</li>` +
      `<li><strong>Size:</strong> ${CharacterMancerApp.SIZE_OPTIONS[st.size] ?? "Medium"}</li>` +
      `<li><strong>Speed:</strong> ${st.speed ?? 30} ft.</li></ul>`;
    const ctRaw = (st.creatureType ?? "humanoid").toLowerCase().trim();
    const typeValue = CharacterMancerApp.CREATURE_TYPE_KEYS.has(ctRaw) ? ctRaw : "custom";
    return {
      name,
      type: "race",
      img: "icons/environment/people/group.webp",
      system: {
        description: { value: summary + this._customProfsHTML(st.profs) + this._customFeaturesHTML(st.features) },
        movement: { walk: st.speed ?? 30, units: "ft" },
        type: typeValue === "custom"
          ? { value: "custom", subtype: "", custom: st.creatureType ?? "" }
          : { value: typeValue, subtype: "", custom: "" }
      }
    };
  }

  _customClassItem() {
    const st = this._wiz.cls.custom;
    const name = st.name?.trim() || "Custom Class";
    const saves = CharacterMancerApp.ABILITY_KEYS
      .filter(k => st.saves?.[k])
      .map(k => CharacterMancerApp.ABILITY_LABELS[k]).join(", ");
    const summary =
      `<p><em>Custom class created with the Character Mancer.</em></p><ul>` +
      `<li><strong>Hit Die:</strong> d${st.hitDie ?? 8}</li>` +
      (saves ? `<li><strong>Saving Throws:</strong> ${saves}</li>` : "") +
      ((st.spellProgression ?? "none") !== "none"
        ? `<li><strong>Spellcasting:</strong> ${st.spellProgression} progression, ${CharacterMancerApp.ABILITY_LABELS[st.spellAbility] ?? "—"}</li>`
        : "") +
      `</ul>`;
    return {
      name,
      type: "class",
      img: "icons/skills/trades/academics-study-reading-book.webp",
      system: {
        levels: 1,
        hd: { denomination: `d${st.hitDie ?? 8}`, spent: 0 },
        description: { value: summary + this._customProfsHTML(st.profs) + this._customFeaturesHTML(st.features) },
        spellcasting: (st.spellProgression ?? "none") !== "none"
          ? { progression: st.spellProgression, ability: st.spellAbility || "int" }
          : { progression: "none", ability: "" }
      }
    };
  }

  _customBackgroundItem() {
    const st = this._wiz.background.custom;
    const name = st.name?.trim() || "Custom Background";
    return {
      name,
      type: "background",
      img: "icons/skills/trades/academics-book-study-purple.webp",
      system: {
        description: {
          value: `<p><em>Custom background created with the Character Mancer.</em></p>` +
                 this._customProfsHTML(st.profs) + this._customFeaturesHTML(st.features)
        }
      }
    };
  }

  /** Apply the custom forms' proficiency rows to the actor: skill keys directly,
   *  known language/armor/weapon names to their dnd5e trait keys, anything else to
   *  the trait's custom string (tools are listed on the item description only --
   *  matching how imported content behaves). */
  async _applyCustomProfs(actor) {
    const allProfs = [
      ...(this._wiz.race?.custom?.profs ?? []),
      ...(this._wiz.cls?.custom?.profs ?? []),
      ...(this._wiz.background?.custom?.profs ?? [])
    ].filter(p => p.value && String(p.value).trim());
    if (!allProfs.length) return;

    const updates = {};
    const langs = new Set(actor.system.traits?.languages?.value ?? []);
    const armor = new Set(actor.system.traits?.armorProf?.value ?? []);
    const weap  = new Set(actor.system.traits?.weaponProf?.value ?? []);
    const customAdd = { languages: [], armorProf: [], weaponProf: [] };
    let langsChanged = false, armorChanged = false, weapChanged = false;

    for (const p of allProfs) {
      const v = String(p.value).trim();
      const lower = v.toLowerCase();
      if (p.type === "skill") {
        if (p.value in CharacterMancerApp.SKILL_KEYS) updates[`system.skills.${p.value}.value`] = 1;
      } else if (p.type === "language") {
        if (CharacterMancerApp.LANGUAGE_KEYS.has(lower)) { langs.add(lower); langsChanged = true; }
        else customAdd.languages.push(v);
      } else if (p.type === "armor") {
        const key = CharacterMancerApp.ARMOR_KEYS[lower];
        if (key) { armor.add(key); armorChanged = true; }
        else customAdd.armorProf.push(v);
      } else if (p.type === "weapon") {
        const key = CharacterMancerApp.WEAPON_KEYS[lower];
        if (key) { weap.add(key); weapChanged = true; }
        else customAdd.weaponProf.push(v);
      } else if (p.type === "tool") {
        // Resolve free-text tool names against the dnd5e system's own tool registry
        // (no hardcoded ids — version-robust). Recognized tools are granted on the
        // sheet like imported ones; unrecognized homebrew tools stay description-only.
        const id = this._resolveToolId(v);
        if (id) updates[`system.tools.${id}.value`] = 1;
      }
    }

    if (langsChanged) updates["system.traits.languages.value"] = [...langs];
    if (armorChanged) updates["system.traits.armorProf.value"] = [...armor];
    if (weapChanged)  updates["system.traits.weaponProf.value"] = [...weap];
    for (const [trait, list] of Object.entries(customAdd)) {
      if (!list.length) continue;
      const prev = actor.system.traits?.[trait]?.custom ?? "";
      const merged = [...new Set([...prev.split(";").map(s => s.trim()).filter(Boolean), ...list])];
      updates[`system.traits.${trait}.custom`] = merged.join("; ");
    }

    if (Object.keys(updates).length) {
      try { await actor.update(updates); }
      catch (e) { console.warn("character-mancer | custom proficiency update failed:", e, updates); }
    }
  }

  /** Map a free-text tool name to a dnd5e tool id by matching the system's own tool
   *  labels (CONFIG.DND5E), so no fragile hardcoded ids. Returns null (→ description
   *  only) for anything the system doesn't recognize. Fully defensive: any config
   *  shape difference across dnd5e versions just yields null rather than throwing. */
  _resolveToolId(name) {
    const want = String(name ?? "").toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, " ").trim();
    if (!want) return null;
    try {
      const cfg = globalThis.CONFIG?.DND5E ?? {};
      const sources = [cfg.tools, cfg.toolProficiencies, cfg.toolTypes].filter(v => v && typeof v === "object");
      for (const src of sources) {
        for (const [id, val] of Object.entries(src)) {
          const label = (typeof val === "string" ? val : (val?.label ?? "")).toLowerCase().trim();
          if (!label) continue;
          if (label === want || want === label.replace(/'/g, "") ||
              want.includes(label) || label.includes(want)) return id;
        }
      }
    } catch (e) { /* unknown config shape -- fall through to description-only */ }
    return null;
  }

  /** Rebuild support (user spec 2026-07-05): delete the wizard-managed items and
   *  reset every actor field the wizard writes (skills, save proficiencies, trait
   *  proficiencies, tools, race/background links). Inventory items, currency, XP,
   *  and biography are deliberately untouched; the new class item lands at level 1.
   *  dnd5e's advancement automation is paused around the deletion the same way the
   *  Level Up wizard pauses it around creates. */
  async _wipeForRebuild(actor, managed) {
    let prev = null, had = false;
    try {
      prev = game.settings.get("dnd5e", "disableAdvancements");
      had = true;
      if (!prev) await game.settings.set("dnd5e", "disableAdvancements", true);
    } catch (e) { /* setting unknown -- proceed without the guard */ }
    try {
      await actor.deleteEmbeddedDocuments("Item", managed.map(i => i.id));
    } finally {
      if (had && !prev) {
        try { await game.settings.set("dnd5e", "disableAdvancements", false); } catch (e) {}
      }
    }

    const updates = {
      "system.details.race": "",
      "system.details.background": "",
      // Reset size to Medium: only a CUSTOM race writes size, so without this an old
      // custom Large would linger after rebuilding into an imported race (which relies
      // on its skipped Size advancement and never rewrites the field).
      "system.traits.size": "med",
      "system.traits.languages.value": [],  "system.traits.languages.custom": "",
      "system.traits.armorProf.value": [],  "system.traits.armorProf.custom": "",
      "system.traits.weaponProf.value": [], "system.traits.weaponProf.custom": ""
    };
    for (const k of Object.keys(CharacterMancerApp.SKILL_KEYS)) updates[`system.skills.${k}.value`] = 0;
    for (const a of CharacterMancerApp.ABILITY_KEYS) updates[`system.abilities.${a}.proficient`] = 0;
    for (const key of Object.keys(actor.system.tools ?? {})) updates[`system.tools.-=${key}`] = null;
    try { await actor.update(updates); }
    catch (e) { console.warn("character-mancer | rebuild field reset failed:", e); }
  }

  async _finish() {
    await this._ensureBgData(); // review warnings + skills + equipment all read it
    const reviewWarnings = this._ctxReview().warnings;
    if (reviewWarnings.length) {
      const proceed = await foundry.applications.api.DialogV2.confirm({
        window: { title: "Incomplete Character" },
        content: `<p>This character is incomplete:</p><ul>${reviewWarnings.map(w => `<li>${w.msg}</li>`).join("")}</ul><p>Finish anyway?</p>`,
        yes: { label: "Finish Anyway" },
        no:  { label: "Go Back" }
      });
      if (!proceed) return;
    }

    const wiz    = this._wiz;
    const actor  = this.actor;

    // ── Rebuild: replace an existing build (some tables allow full redos) ──
    // Everything the wizard manages is wiped and rewritten; the confirm dialog
    // spells out exactly what goes. Level implicitly resets to 1 (fresh class item)
    // while XP stays, so Level Up can climb back afterwards.
    // A rebuild is signalled by an existing CLASS item (matches the launcher's level
    // check and the constructor's prefill gate). The DELETE list still spans all
    // managed types so a real rebuild replaces race/bg/feats/spells too — but an actor
    // with only stray feats/spells and no class is treated as a clean first build.
    // Plus anything granted BY a managed owner (Monk "Unarmed Strike (Monk)" weapon, feats
    // dnd5e or the wizard linked through an ItemGrant) — it would dangle after the wipe.
    const ownerIds  = new Set(actor.items.filter(i => ["class", "subclass", "race", "species", "background"].includes(i.type)).map(i => i.id));
    const managed   = actor.items.filter(i => CharacterMancerApp.REBUILD_TYPES.includes(i.type) ||
      !!i.flags?.["character-mancer"]?.feature ||
      ownerIds.has(String(i.flags?.dnd5e?.advancementRoot ?? i.flags?.dnd5e?.advancementOrigin ?? "").split(".")[0]));
    const isRebuild = actor.items.some(i => i.type === "class");
    if (isRebuild) {
      const rows = [];
      const one = (types, label) => {
        const list = managed.filter(i => types.includes(i.type));
        if (list.length) rows.push(`<li><b>${label}:</b> ${list.map(i => i.name).join(", ")}</li>`);
      };
      one(["class"], "Class"); one(["subclass"], "Subclass");
      one(["race", "species"], "Race"); one(["background"], "Background");
      const nFeats  = managed.filter(i => i.type === "feat").length;
      const nSpells = managed.filter(i => i.type === "spell").length;
      if (nFeats)  rows.push(`<li><b>Features &amp; feats:</b> ${nFeats}</li>`);
      if (nSpells) rows.push(`<li><b>Spells:</b> ${nSpells}</li>`);
      const granted = managed.filter(i => !CharacterMancerApp.REBUILD_TYPES.includes(i.type));
      if (granted.length) rows.push(`<li><b>Granted items:</b> ${granted.map(i => i.name).join(", ")}</li>`);
      const proceed = await foundry.applications.api.DialogV2.confirm({
        window: { title: "Rebuild Character" },
        content: `<p>Rebuilding <strong>${actor.name}</strong> replaces the current build:</p>
                  <ul>${rows.join("")}</ul>
                  <p>Inventory, currency, XP and biography are kept. The character restarts at
                  <strong>level 1</strong> — use Level Up afterwards to climb back. Starting
                  equipment or gold from this rebuild is added on top of what's kept.</p>`,
        yes: { label: "Rebuild", icon: "fas fa-hat-wizard" },
        no:  { label: "Cancel" }
      });
      if (!proceed) return;
      await this._wipeForRebuild(actor, managed);
    }
    const scores = this._effectiveScores();
    const bonuses = this._effectiveAbilityBonuses();

    // 1. Ability scores
    const abilityUpdates = {};
    for (const k of CharacterMancerApp.ABILITY_KEYS) {
      const base  = scores[k] ?? 8;
      const bonus = bonuses[k] ?? 0;
      abilityUpdates[`system.abilities.${k}.value`] = base + bonus;
    }

    // 1b. Hit points (max hit die + Con modifier, per 1st-level RAW) -- dnd5e does not
    // auto-populate current HP from the class item alone, so set it explicitly here
    // rather than relying on the same math already used for the live preview.
    const hpBase = this._clsHitDie();
    if (hpBase != null) {
      const conTotal = (scores.con ?? 8) + (bonuses.con ?? 0);
      const conMod   = Math.floor((conTotal - 10) / 2);
      const hp       = hpBase + conMod;
      abilityUpdates["system.attributes.hp.value"] = hp;
      abilityUpdates["system.attributes.hp.max"]    = hp;
    }

    // 2. Basic details
    // Record the in-description kind choice (Draconic Ancestry etc.) in the biography
    // as well -- dnd5e may replace details.race with an item link once the race embeds,
    // which would silently drop the "(Gold)" suffix written there.
    let ancestryNote = "";
    if (wiz.race?.kind && wiz.race?.doc) {
      const kd  = this._raceKindData(wiz.race.subraceDoc ?? wiz.race.doc);
      const opt = kd?.options.find(o => o.name === wiz.race.kind);
      ancestryNote = `\n<p><strong>${kd?.label ?? "Ancestry"}:</strong> ${wiz.race.kind}${opt?.detail ? ` — ${opt.detail}` : ""}</p>`;
    }
    let bioHTML = (wiz.bio.backstory ?? "") + ancestryNote;
    const detailUpdates = {
      "name": wiz.bio.name || actor.name,
      "system.details.race":       wiz.race?.entry?.name
                                     ? (wiz.race.kind ? `${wiz.race.entry.name} (${wiz.race.kind})` : wiz.race.entry.name)
                                     : "",
      "system.details.background": wiz.background?.entry?.name ?? "",
      "system.details.biography.value": bioHTML,
      "system.details.age":    wiz.bio.age,
      "system.details.height": wiz.bio.height,
      "system.details.weight": wiz.bio.weight,
      "system.details.eyes":   wiz.bio.eyes,
      "system.details.hair":   wiz.bio.hair,
      "system.details.skin":   wiz.bio.skin,
      "system.details.alignment":  wiz.alignment ?? "",
      "system.traits.personality": wiz.bio.traits,
      "system.traits.ideal":       wiz.bio.ideals,
      "system.traits.bond":        wiz.bio.bonds,
      "system.traits.flaw":        wiz.bio.flaws
    };

    // Token step: portrait (actor.img) + token image (prototypeToken texture). The token
    // framing is live — if the player moved/zoomed it, render that crop to an image and
    // use it; otherwise use the source image cover-fit to the token square. Also name the
    // prototype token after the character and link it (a PC's token is its actor).
    const tk = wiz.token ?? {};
    const portrait = (tk.portrait || "").trim();
    if (portrait) detailUpdates["img"] = portrait;

    // Snapshot the token image the actor wore BEFORE this build so a rebuild can push the
    // fresh art onto already-placed tokens that still show it (see _syncPlacedTokens below).
    const prevTokenSrc = actor.prototypeToken?.texture?.src;

    // Build the token as a CIRCULAR image (transparent corners) so it drops onto the
    // map round — matching the wizard's round preview and Roll20-style tokens — instead
    // of a square. The masked render runs every finish (the raw source is square, so even
    // an un-panned token needs the mask). Players who can't upload fall back to the raw
    // image with Foundry's Dynamic Token Ring, which masks it to a circle live.
    let tokenSrc = this._tokenSrc().trim();
    let tokenFit = "cover", useRing = false, bakedUpload = false;
    if (tokenSrc) {
      const canUpload = game.user?.can?.("FILES_UPLOAD") ?? game.user?.isGM ?? false;
      if (canUpload) {
        try {
          const blob = await this._buildCroppedTokenBlob();   // circular-masked PNG
          const up   = blob ? await this._uploadArt(blob, "token", "png") : null;
          if (up) {
            // The upload reuses one filename (<char>_token.png), so its URL is unchanged on a
            // rebuild and Foundry's texture cache keeps serving the OLD bytes — the new border
            // never shows. A per-finish query gives the stored src a fresh cache key.
            tokenSrc = up + (up.includes("?") ? "&" : "?") + "cm=" + Date.now();
            tokenFit = "contain";                              // circle already framed
            bakedUpload = true;
          }
          else useRing = true;
        } catch (e) { console.warn("character-mancer | token render failed:", e); useRing = true; }
      } else {
        useRing = true;                                        // no upload → ring it round
      }
    }
    if (tokenSrc) {
      detailUpdates["prototypeToken.texture.src"] = tokenSrc;
      detailUpdates["prototypeToken.texture.fit"] = tokenFit;
      if (useRing) {
        detailUpdates["prototypeToken.ring.enabled"] = true; // circular w/o upload
        // The custom ring art can't be baked without an upload, but Foundry's Dynamic
        // Ring can at least wear the chosen border COLOUR — so a no-upload player still
        // gets a token tinted to their pick (ornate styles just aren't reproducible).
        const bd = this._effectiveBorder();
        if (bd.style !== "none" && CharacterMancerApp._hexToRgb(bd.color))
          detailUpdates["prototypeToken.ring.colors.ring"] = bd.color;
      }
    }
    // Name + link the PC's token to its actor ALWAYS — even when no art was chosen
    // (placeholder art is filtered to "" upstream, which would otherwise skip these and
    // leave a fresh character's tokens unlinked, so HP/condition edits wouldn't sync).
    detailUpdates["prototypeToken.name"] = wiz.bio.name || actor.name;
    detailUpdates["prototypeToken.actorLink"] = true;

    // Remember the BASE scores (pre-bonus) so a future rebuild can offer them as a
    // re-allocatable pool. Written on every finish; only ever READ on rebuilds.
    detailUpdates["flags.character-mancer.baseScores"] = foundry.utils.deepClone(scores);

    // On a rebuild, blank wizard fields must not erase what's already on the sheet
    // (backstory, age, alignment, …) — only filled-in values overwrite. Race and
    // background strings are exempt: the rebuild replaces those by definition.
    if (isRebuild) {
      for (const [k, v] of Object.entries(detailUpdates)) {
        if (v === "" && k !== "system.details.race" && k !== "system.details.background") {
          delete detailUpdates[k];
        }
      }
      // Biography is "kept" on rebuild. The wizard never reloads the backstory, so if the
      // user typed nothing, bioHTML is just the auto ancestry note — writing that would
      // OVERWRITE the kept biography. Instead: preserve the existing biography and only
      // append the ancestry note to it (or drop the key entirely when there's no note).
      if (!wiz.bio.backstory?.trim()) {
        if (ancestryNote) {
          const existing = actor.system?.details?.biography?.value ?? "";
          detailUpdates["system.details.biography.value"] =
            existing.includes(ancestryNote.trim()) ? existing : existing + ancestryNote;
        } else {
          delete detailUpdates["system.details.biography.value"];
        }
      }
    }

    // Guarded like the skill/custom/trait writes below: on a rebuild the destructive wipe
    // has already committed, so a throw here must not abort the rest of the build (the new
    // items still get created) and leave the character stripped.
    try { await actor.update({ ...abilityUpdates, ...detailUpdates }); }
    catch (e) { console.warn("character-mancer | main actor update failed:", e); }

    // The update above only rewrote the PROTOTYPE token; tokens already dropped on a scene
    // keep their own copied texture, so a rebuilt token (new border/portrait) wouldn't show
    // on the map. Push it onto this actor's placed tokens still wearing the previous art.
    if (bakedUpload) await this._syncPlacedTokens(actor, prevTokenSrc, tokenSrc);

    // Apply skill proficiencies: class-step picks + background grants/picks
    const chosenSkills = [...new Set([
      ...(wiz.cls?.skills ?? []).filter(Boolean),
      ...this._bgGrantedSkills()
    ])];
    if (chosenSkills.length) {
      const skillUpdates = Object.fromEntries(chosenSkills.map(sk => [`system.skills.${sk}.value`, 1]));
      await actor.update(skillUpdates);
    }

    // Custom-content direct actor effects: class saving throws, race size, and the
    // proficiency rows from all three custom forms (skills/languages/armor/weapons).
    const customUpdates = {};
    if (wiz.cls?.custom) {
      for (const k of CharacterMancerApp.ABILITY_KEYS) {
        if (wiz.cls.custom.saves?.[k]) customUpdates[`system.abilities.${k}.proficient`] = 1;
      }
    }
    if (wiz.race?.custom) {
      customUpdates["system.traits.size"] = wiz.race.custom.size ?? "med";
    }
    if (Object.keys(customUpdates).length) await actor.update(customUpdates);
    await this._applyCustomProfs(actor);

    // 3. Embedded items: class + spells + feats + equipment
    const itemsToCreate = [];

    if (wiz.cls?.custom) {
      itemsToCreate.push(this._customClassItem());
    } else if (wiz.cls?.doc) {
      const clsObj = wiz.cls.doc.toObject();
      // Ensure level 1 regardless of what the compendium entry says
      if (clsObj.system) clsObj.system.levels = 1;
      itemsToCreate.push(clsObj);
    }
    if (wiz.cls?.subclass?.doc) {
      itemsToCreate.push(wiz.cls.subclass.doc.toObject());
    }
    if (wiz.race?.custom) {
      itemsToCreate.push(this._customRaceItem());
    } else if (wiz.race?.doc) {
      // dnd5e enforces a SINGLETON race item per character (a second race-type create is
      // silently rejected with "Only a single Race can be added..."). Plutonium subrace
      // entries are complete merged races, so when a subrace is chosen embed ONLY it.
      const raceObj = (wiz.race.subraceDoc ?? wiz.race.doc).toObject();
      itemsToCreate.push(raceObj);
    }
    if (wiz.background?.custom) {
      itemsToCreate.push(this._customBackgroundItem());
    } else if (wiz.background?.doc) {
      itemsToCreate.push(wiz.background.doc.toObject());
    }
    for (const { entry } of wiz.spells) {
      const doc = await CMancerLoader.getFullDocument(entry);
      if (doc) {
        const spellObj = doc.toObject();
        // Chosen spells should be ready to cast, not sitting unprepared in the book.
        // MUST be unconditional: toObject() returns _source data, and many imported
        // spells (all 24PHB ones checked 2026-07-02) carry NO preparation block in
        // _source -- the prepared document only shows one because the schema fills
        // it in. The old `if (system.preparation)` guard silently skipped those.
        foundry.utils.setProperty(spellObj, "system.preparation.prepared", true);
        itemsToCreate.push(spellObj);
      }
    }
    for (const { entry } of wiz.feats) {
      const doc = await CMancerLoader.getFullDocument(entry);
      if (doc) itemsToCreate.push(doc.toObject());
    }
    if ((wiz.equipMode ?? "items") === "gold") {
      // Gold mode: 2024 sources have explicit gold options (class B + background B);
      // 2014 falls back to the class starting-wealth average.
      const state  = await this._resolveEquipState();
      // Player's rolled/typed gold wins; otherwise fall back to the class average.
      let goldGp = (wiz.goldRolled != null) ? wiz.goldRolled : (state.goldAltGp ?? 0);
      // A homebrew class has no starting-wealth table, so gold mode would resolve to 0.
      // Give a reasonable default (matching a mid-tier class) rather than silently nothing.
      if (goldGp === 0 && wiz.cls?.custom) goldGp = 100;
      // ADD to existing gold (a rebuild keeps the character's currency; on a fresh
      // character this is 0 + starting gold, same as before)
      if (goldGp > 0) await actor.update({ "system.currency.gp": (actor.system.currency?.gp ?? 0) + goldGp });
    } else {
      // Equipment package: the resolved selections from the Equipment step
      // (defaults to each group's first option when the step wasn't visited).
      const eq = await this._collectEquipmentItems();
      itemsToCreate.push(...eq.items);
      if (eq.gold > 0) {
        await actor.update({ "system.currency.gp": (actor.system.currency?.gp ?? 0) + eq.gold });
      }
    }

    // ── HEADLESS creation: no native dnd5e/Plutonium dialogs (Roll20-style) ──
    // The whole point of CharacterMancer is a single themed wizard; every choice was
    // already made in it, so nothing downstream should open another dialog chain.
    // What used to happen: Plutonium's preCreateItem hook cancels any create whose item
    // carries flags.plutonium.propDroppable, asks "Import via Plutonium?", and reruns it
    // through its own importers (which in turn pop dnd5e advancement dialogs and, on
    // 2026-07-01, double-imported race+background into "Only a single Race/Background"
    // errors). dnd5e itself only redirects creates into its AdvancementManager from
    // sheet-drop / level-change flows (verified against dnd5e.mjs: every
    // disableAdvancements gate sits in _onDropSingleItem / #changeLevel / advancement
    // editing) -- a plain scripted create is safe. So: flag every item with Plutonium's
    // own per-item escape hatch (isDirectImport, checked first thing in its hook), create
    // everything in one quiet batch, then apply the mechanical effects the dialogs would
    // have granted (level-1 features, saving throws, fixed proficiencies) ourselves.
    if (itemsToCreate.length) {
      ui.notifications.info(`Building ${wiz.bio.name || actor.name}…`);

      // Class/race/background feature items are generated from the feature data files
      // bundled with this module (data/ folder; Plutonium is a fallback). This normally
      // always succeeds; it only fails on a corrupted install missing data/ with no
      // Plutonium present. Warn loudly rather than reporting a clean success. Custom
      // content needs no feature data, so only check for imported class/race/background.
      const usesImported = (wiz.cls?.doc && !wiz.cls?.custom) ||
                           (wiz.race?.doc && !wiz.race?.custom) ||
                           (wiz.background?.doc && !wiz.background?.custom);
      if (usesImported && !(await this._featureDataPresent())) {
        ui.notifications.error(
          "Character Mancer: the feature data files (module data/ folder) were not found, " +
          "so class, racial, and background FEATURES could not be added. Reinstall the " +
          "Character Mancer module, then rebuild this character.",
          { permanent: true }
        );
      }

      for (const obj of itemsToCreate) {
        if (obj.flags?.plutonium) obj.flags.plutonium.isDirectImport = true;
      }

      // Two phases: the owners (class/subclass/race/background) must exist first so the
      // features can be linked to them by id (dnd5e files a feature under its class /
      // species / background ONLY through that link — unlinked ones were "Other Features").
      const before = new Set(actor.items.map(i => i.id));
      await this._createItemsHeadless(actor, itemsToCreate);
      await this._applyTraitGrants(actor);
      await this._applyChosenLanguages(actor);
      await this._linkRaceAndBackground(actor);
      await this._grantFeatures(actor, before);
    }

    // GM token presets (resource bars) + layered vision from the sheet's senses.
    // Runs AFTER item creation so race-granted senses (darkvision, …) are derived.
    // NEW characters only — a rebuild preserves the player's own Token Config setup
    // (bars, manual vision) exactly as the rebuild confirm dialog promises.
    if (!isRebuild) await this._applyTokenDefaults(actor);

    ui.notifications.info(`${actor.name} has been created with the Character Mancer!`);
    this.close();

    // Open the actor sheet
    actor.sheet?.render(true);
  }

  /** Apply the GM's token presets to the finished character's prototype token:
   *  - Resource bars: Bar 1/Bar 2 attribute + display mode (Game Settings → Character Mancer).
   *  - Vision (layered rule, user spec 2026-07-08): the SHEET's senses pick the vision
   *    mode + range per character (darkvision → darkvision mode at its range); the GM
   *    preset supplies on/off, the view angle (360°/cone), and the default range for
   *    characters with no special senses. Exotic senses map to the closest core
   *    detection modes: tremorsense → feelTremor; blindsight/truesight → seeAll
   *    (core has no exact blindsight — documented approximation). */
  async _applyTokenDefaults(actor) {
    try {
      const S = k => game.settings.get("character-mancer", k);
      const upd = {};

      // Resource bars
      const barMode = parseInt(S("tokenBarMode"));
      if (Number.isFinite(barMode)) upd["prototypeToken.displayBars"] = barMode;
      const b1 = (S("tokenBar1") ?? "").trim();
      const b2 = (S("tokenBar2") ?? "").trim();
      upd["prototypeToken.bar1.attribute"] = b1 || null;
      upd["prototypeToken.bar2.attribute"] = b2 || null;

      // Vision
      if (S("tokenVisionEnabled") !== false) {
        const senses = actor.system?.attributes?.senses ?? {};
        // dnd5e 5.3 moved the numbers under senses.ranges (legacy top-level reads are
        // deprecated shims removed in 6.1) — prefer ranges, fall back for older systems.
        const R  = senses.ranges ?? senses;
        const dv = Number(R.darkvision)  || 0;
        const bs = Number(R.blindsight)  || 0;
        const tr = Number(R.tremorsense) || 0;
        const ts = Number(R.truesight)   || 0;
        upd["prototypeToken.sight.enabled"]    = true;
        upd["prototypeToken.sight.angle"]      = parseInt(S("tokenVisionAngle")) || 360;
        upd["prototypeToken.sight.range"]      = dv > 0 ? dv : (Number(S("tokenVisionRange")) || 0);
        upd["prototypeToken.sight.visionMode"] = dv > 0 ? "darkvision" : "basic";
        // Blindsight/tremorsense/truesight: dnd5e 5.3 silently DISCARDS writes to
        // prototypeToken.detectionModes (verified live 2026-07-08 — dotted and nested
        // update forms both come back empty, and placed tokens don't derive them from
        // senses either). Darkvision rides sight.* above; the exotic senses stay a
        // manual Token Config step until the system accepts the write (retest on 6.x).
        void bs; void tr; void ts;
      }

      await actor.update(upd);
    } catch (e) {
      console.warn("character-mancer | token defaults failed:", e);
    }
  }

  /** Is the feature data reachable (module bundle OR a live Plutonium install)? Feature
   *  building reads races.json/backgrounds.json/class-*.json; this canary tells us whether
   *  those fetches will succeed. Since the module now bundles its own copy this is normally
   *  always true — it only fails on a corrupted install missing the data/ folder AND with
   *  no Plutonium present. Cached for the wizard's lifetime. */
  async _featureDataPresent() {
    if (this._featData !== undefined) return this._featData;
    for (const base of ["modules/character-mancer/data", "modules/plutonium/data"]) {
      try { if ((await fetch(`${base}/races.json`)).ok) { this._featData = true; return true; } }
      catch (e) { /* try next source */ }
    }
    this._featData = false;
    return false;
  }

  /** Create items in one silent batch, verify they actually landed, and only fall back to
   *  the dialog-driven _embedItem path for stragglers (should be rare -- e.g. an interceptor
   *  this bypass doesn't know about). */
  async _createItemsHeadless(actor, itemObjs) {
    if (!itemObjs.length) return [];
    const before = new Set(actor.items.map(i => i.id));
    // dnd5e allows ONE race/species and ONE background per character and silently rejects
    // a second — retrying through _embedItem could only time out (5 minutes per item).
    const SINGLETON = new Set(["race", "species", "background"]);
    const hadType = new Set(actor.items.filter(i => SINGLETON.has(i.type)).map(i => i.type === "species" ? "race" : i.type));
    let created = [];
    try {
      created = await actor.createEmbeddedDocuments("Item", itemObjs);
    } catch (e) {
      console.error("character-mancer | headless batch create threw:", e);
    }
    // Count against what THIS batch added (v14 drops invalid documents one by one without
    // throwing) — checking all actor items let a same-named sibling or an item already on
    // the actor mask a failed create.
    const keyOf = o => `${String(o.name).toLowerCase()}::${o.type}`;
    const got = new Map();
    for (const d of actor.items.filter(i => !before.has(i.id))) got.set(keyOf(d), (got.get(keyOf(d)) ?? 0) + 1);
    const missing = itemObjs.filter(o => {
      const k = keyOf(o);
      const n = got.get(k) ?? 0;
      if (n > 0) { got.set(k, n - 1); return false; }
      return true;
    });
    for (const m of missing) {
      if (SINGLETON.has(m.type) && hadType.has(m.type === "species" ? "race" : m.type)) {
        console.warn(`character-mancer | "${m.name}" not added: the actor already has a ${m.type}`);
        ui.notifications.warn(`${actor.name} already has a ${m.type === "background" ? "background" : "species"} — ` +
          `"${m.name}" was not added. Remove the old one and run the Character Mancer again to change it.`);
        continue;
      }
      console.warn(`character-mancer | headless create missed "${m.name}" (${m.type}) -- falling back to guided embed`);
      await this._embedItem(actor, m);
    }
    return created;
  }

  // ── Granted features (headless replacement for the importer/advancement dialogs) ──

  /** 5etools tag -> display text ({@spell fireball|PHB} -> "fireball"). Shared with the
   *  feature builder, which also knows the tags whose display text isn't the 1st segment. */
  _strip5eTags(s) { return CMancerFeatures.stripTags(s); }

  /** Render a 5etools entries array to simple HTML. Pass the class data blob to inline
   *  referenced sub-features (Divine Order's Protector/Thaumaturge, Fighting Style list…). */
  _renderEntriesHTML(entries, blob = null) { return CMancerFeatures.renderEntries(entries, { blob }); }

  // Race entry names that are descriptive metadata, not racial traits
  static RACE_META = new Set(["age", "size", "alignment", "languages", "language", "speed",
                              "creature type", "ability score increase", "subrace", "names", "description"]);

  /** Named racial trait entries, deduped by name keeping the LAST (subrace text overrides base). */
  _raceTraitEntries(data) {
    const byName = new Map();
    for (const e of (data?.entries ?? [])) {
      if (!e?.name || CharacterMancerApp.RACE_META.has(e.name.toLowerCase())) continue;
      byName.set(e.name.toLowerCase(), e);
    }
    return [...byName.values()];
  }

  /** The chosen 2024 background's Origin Feat name (structured grant first, text fallback). */
  _originFeatName() {
    const row = this._wiz.background?.bgData?.feats?.[0];
    const structured = row ? (Object.keys(row)[0] ?? "").split("|")[0] : null;
    if (structured) return structured;
    const doc = this._wiz.background?.doc;
    return doc ? (this._parseBackgroundMechanics(doc)?.featName ?? null) : null;
  }

  _isVariantHuman() {
    const raceName = (this._wiz.race?.doc?.name ?? "").toLowerCase();
    return raceName.includes("human") &&
      (this._wiz.race?.subraceEntry?.name ?? "").toLowerCase().includes("variant");
  }

  /** Grant the build's class / subclass / race / background features as real dnd5e features
   *  — linked to their owner (sheet section), with uses/actions/effects where the SRD or the
   *  bundled side-data has them (scripts/data/FeatureBuilder.js). Runs AFTER the owner items
   *  exist, because the links need their ids. `before` = actor item ids prior to the batch. */
  async _grantFeatures(actor, before) {
    const wiz = this._wiz;
    const fresh = actor.items.filter(i => !before.has(i.id));
    const pick = types => fresh.find(i => types.includes(i.type)) ?? null;
    // A species/background the actor already had (dnd5e kept it and rejected ours) still
    // owns the traits when it IS the one the wizard chose.
    const kept = (types, doc) => actor.items.find(i => types.includes(i.type) && doc && i.name === doc.name) ?? null;
    const clsItem  = pick(["class"]);
    const scItem   = pick(["subclass"]);
    const raceItem = pick(["race", "species"]) ?? kept(["race", "species"], wiz.race?.subraceDoc ?? wiz.race?.doc);
    const bgItem   = pick(["background"]) ?? kept(["background"], wiz.background?.doc);
    const session  = new CMancerFeatureSession(actor);
    const customRows = (st, owner, kind, level) => {
      for (const f of (st?.features ?? [])) {
        if (f.name?.trim()) session.addSimple({ owner, kind, name: f.name.trim(), html: this._customText(f.desc), level });
      }
    };

    try {
      if (clsItem && wiz.cls?.custom) {
        customRows(wiz.cls.custom, clsItem, "class", 1);
      } else if (clsItem && wiz.cls?.doc) {
        const scFlags = scItem?.flags?.["character-mancer"];
        await session.addClassRange({
          cls: { item: clsItem, name: wiz.cls.doc.name,
                 source: (wiz.cls.doc.flags?.plutonium?.source ?? "PHB").toUpperCase() },
          from: 0, to: 1,
          sub: (scItem && scFlags) ? { item: scItem, flags: scFlags, from: 0 } : null
        });
      }

      if (raceItem && wiz.race?.custom) {
        customRows(wiz.race.custom, raceItem, "race", 0);
      } else if (raceItem) {
        const raceDoc = wiz.race?.subraceDoc ?? wiz.race?.doc;
        const data = raceDoc ? await this._resolveRaceData() : null;
        if (data) {
          await session.addRaceTraits({
            race: { item: raceItem, name: raceDoc.name,
                    source: raceDoc.flags?.plutonium?.source ?? "", kind: wiz.race?.kind ?? "" },
            traits: this._raceTraitEntries(data)
          });
        }
      }

      if (bgItem && wiz.background?.custom) {
        customRows(wiz.background.custom, bgItem, "background", 0);
      } else if (bgItem) {
        // "Feature: X" entry, 2014-style (2024 grants an Origin Feat instead). Broadened
        // match (audit): some sources phrase it "Background Feature: X" etc.
        await this._ensureBgData();
        const featEntry = (wiz.background?.bgData?.entries ?? [])
          .find(e => typeof e?.name === "string" && /\bfeature:\s*\S/i.test(e.name));
        if (featEntry) {
          session.addSimple({ owner: bgItem, kind: "background",
                              name: featEntry.name.replace(/^.*?feature:\s*/i, ""),
                              html: this._renderEntriesHTML(featEntry.entries ?? []) });
        }
      }

      // Granted feats sit with their source like dnd5e's own ItemGrant does: a 2024
      // Origin Feat under the background, a Variant Human feat under the species.
      const featItems = fresh.filter(i => i.type === "feat");
      const originName = this._originFeatName()?.toLowerCase();
      const origin = originName ? featItems.find(i => i.name.toLowerCase() === originName) : null;
      if (origin && bgItem) session.link(origin, bgItem, "background", 0);
      else if (this._isVariantHuman() && raceItem && featItems[0]) session.link(featItems[0], raceItem, "race", 0);

      const res = await session.commit();
      console.log(`character-mancer | features: ${res.created} created, ${res.linked} linked`);
    } catch (e) {
      console.error("character-mancer | feature grant failed:", e);
      ui.notifications.warn("Character Mancer: some features could not be added — see the console (F12) for details.");
    }
  }

  /** Apply the fixed (non-choice) Trait advancement grants from class/race/background --
   *  saving throws, set languages, armor/weapon/tool proficiencies. Skill choices are
   *  already applied from the wizard's own class step; AbilityScoreImprovement and
   *  HitPoints advancements are deliberately skipped (the wizard bakes both in itself,
   *  which also kills the old double-apply bug from answering the native ASI dialog). */
  /** Apply the languages the player CHOSE on the race + background steps (fixed grants
   *  are handled by _applyTraitGrants; this unions the choice-dropdown picks on top). */
  async _applyChosenLanguages(actor) {
    const chosen = [
      ...(this._wiz.race?.langPicks ?? []),
      ...(this._wiz.background?.langPicks ?? [])
    ].filter(Boolean);
    if (!chosen.length) return;
    const langs = new Set(actor.system.traits?.languages?.value ?? []);
    let changed = false;
    for (const k of chosen) if (!langs.has(k)) { langs.add(k); changed = true; }
    if (changed) await actor.update({ "system.traits.languages.value": [...langs] });
  }

  async _applyTraitGrants(actor) {
    const wiz = this._wiz;
    const docs = [wiz.cls?.doc, wiz.race?.subraceDoc ?? wiz.race?.doc, wiz.background?.doc].filter(Boolean);
    const updates = {};
    const langs = new Set(actor.system.traits?.languages?.value ?? []);
    const armor = new Set(actor.system.traits?.armorProf?.value ?? []);
    const weap  = new Set(actor.system.traits?.weaponProf?.value ?? []);
    let langsChanged = false, armorChanged = false, weapChanged = false;

    for (const d of docs) {
      for (const a of (d.system?.advancement ?? [])) {
        if (a.type !== "Trait" || (a.level ?? 1) > 1) continue;
        for (const g of (a.configuration?.grants ?? [])) {
          const parts = String(g).split(":");
          const kind = parts[0];
          const key  = parts[parts.length - 1];
          if (!key) continue;
          if      (kind === "saves")     updates[`system.abilities.${key}.proficient`] = 1;
          else if (kind === "skills")    updates[`system.skills.${key}.value`] = 1;
          else if (kind === "languages") { langs.add(key); langsChanged = true; }
          else if (kind === "armor")     { armor.add(key); armorChanged = true; }
          else if (kind === "weapon")    { weap.add(key);  weapChanged = true; }
          else if (kind === "tool")      updates[`system.tools.${key}.value`] = 1;
          else console.log(`character-mancer | unhandled trait grant "${g}" -- skipped`);
        }
      }
    }

    if (langsChanged) updates["system.traits.languages.value"] = [...langs];
    if (armorChanged) updates["system.traits.armorProf.value"] = [...armor];
    if (weapChanged)  updates["system.traits.weaponProf.value"] = [...weap];
    if (Object.keys(updates).length) {
      try { await actor.update(updates); }
      catch (e) { console.warn("character-mancer | trait grant update failed:", e, updates); }
    }
  }

  /** Point system.details.race/background at the created items (dnd5e 5.x expects item IDs
   *  there; the plain strings written earlier keep the fields readable if items are absent). */
  async _linkRaceAndBackground(actor) {
    const raceItem = actor.items.find(i => i.type === "race" || i.type === "species");
    const bgItem   = actor.items.find(i => i.type === "background");
    const updates = {};
    if (raceItem) updates["system.details.race"] = raceItem.id;
    if (bgItem)   updates["system.details.background"] = bgItem.id;
    if (Object.keys(updates).length) {
      try { await actor.update(updates); }
      catch (e) { console.warn("character-mancer | race/background linking failed:", e); }
    }
  }
}

// Expose globally so main.js can use it
globalThis.CharacterMancerApp = CharacterMancerApp;
