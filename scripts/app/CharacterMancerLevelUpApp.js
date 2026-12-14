/**
 * CharacterMancerLevelUpApp
 * Roll20-style level-up flow (research 2026-07-02,
 * _resources/reports/roll20-levelup-research-2026-07-02.md): the class card gets a
 * level stepper, "+ Add Class" multiclasses, newly-unlocked choices surface as
 * pending items, HP uses the fixed-average rule, and validation stays soft.
 * Finishes HEADLESSLY like the creation wizard -- no native dnd5e/Plutonium dialogs.
 */
class CharacterMancerLevelUpApp extends foundry.applications.api.ApplicationV2 {

  static DEFAULT_OPTIONS = {
    id: "character-mancer-levelup",
    classes: ["character-mancer", "cm-levelup"],
    tag: "div",
    window: { title: "Character Mancer — Level Up", resizable: true, minimizable: true, frame: true },
    position: { width: 960, height: 680 }
  };

  static STEPS = ["classes", "choices", "spells", "replace", "review"];

  static ABILITY_KEYS = ["str", "dex", "con", "int", "wis", "cha"];
  static ABILITY_LABELS = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

  // dnd5e trait keys for the 5etools multiclassing.proficienciesGained shapes
  static MC_ARMOR_MAP  = { light: "lgt", medium: "med", heavy: "hvy", shields: "shl", shield: "shl" };
  static MC_WEAPON_MAP = { simple: "sim", martial: "mar" };

  // PHB multiclass ability prerequisites (same 13s in 2014 and 2024). The 5etools
  // XPHB class entries carry NO multiclassing.requirements block (verified live
  // 2026-07-02 against class-fighter.json), so without this table 2024 classes
  // would never warn. Keyed by lowercase class name; {or:[...]} = any listed
  // ability suffices.
  static MC_PREREQ_FALLBACK = {
    artificer: { int: 13 }, barbarian: { str: 13 }, bard: { cha: 13 },
    cleric: { wis: 13 }, druid: { wis: 13 },
    fighter: { or: [{ str: 13, dex: 13 }] },
    monk: { dex: 13, wis: 13 }, paladin: { str: 13, cha: 13 },
    ranger: { dex: 13, wis: 13 }, rogue: { dex: 13 },
    sorcerer: { cha: 13 }, warlock: { cha: 13 }, wizard: { int: 13 }
  };

  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
    this._step = 0;
    this._ready = false;   // async init (class JSON fetches) done?

    this._wiz = {
      classes: [],     // existing class items: { item, name, source, die, currentLevel, targetLevel,
                       //   json, pickLevel, subclassItem, subclassPick: {entry,doc}|null }
      newClass: null,  // { entry, doc, json, name, source, die, targetLevel, pickLevel,
                       //   subclassPick, skillPick, prereq: {ok, label} }
      asi: {},         // key "clsName::level" -> { mode: "asi"|"feat", picks: [a,b], featId, featEntry, featDoc }
      spells: [],      // [{ entry }] new spell picks
      swaps: [],       // legacy: embedded spell item IDs to REMOVE (migrated into replacements)
      replacements: [], // [{ removeId, addEntry }] same-level spell swaps
      mcSkillPick: "", // multiclass skill choice (when the new class grants one)
      invocationPicks: [], // Eldritch Invocation uids chosen this level-up
      metamagicPicks: [],   // Metamagic option uids chosen this level-up
      pactPick: "",        // Pact Boon uid when unlocking Pact Boon
      hpMode: "average", // "average" | "roll" (per-die list) | "max"
      hpRolls: {}      // "ClassName:level" -> rolled die value (roll mode)
    };
    this._spellCaps = {}; // per-class new-spell caps, filled by _ctxSpells
    this._lists = {};  // caches: classesList, subclassesAll, featsList, spells per class
  }

  // ── Async init: read the actor + fetch class JSONs ────────────────────────

  static async _fetchClassJson(name, source) {
    if (!CharacterMancerLevelUpApp._CLS_INDEX) {
      // Bundled-first, Plutonium fallback (see CharacterMancerApp._dataJson).
      CharacterMancerLevelUpApp._CLS_INDEX = await CharacterMancerApp._dataJson("class/index.json");
      CharacterMancerLevelUpApp._CLS_FILES = {};
    }
    const file = CharacterMancerLevelUpApp._CLS_INDEX[String(name ?? "").toLowerCase()];
    if (!file) return null;
    if (!CharacterMancerLevelUpApp._CLS_FILES[file]) {
      CharacterMancerLevelUpApp._CLS_FILES[file] = await CharacterMancerApp._dataJson(`class/${file}`);
    }
    const data = CharacterMancerLevelUpApp._CLS_FILES[file];
    const src = String(source ?? "PHB").toUpperCase();
    const entry = (data.class ?? []).find(c => c.name === name && (c.source ?? "PHB").toUpperCase() === src)
               ?? (data.class ?? []).find(c => c.name === name);
    return { entry: entry ?? null, data };
  }

  static _pickLevelOf(jsonEntry) {
    for (const ref of (jsonEntry?.classFeatures ?? [])) {
      const isGain = typeof ref === "object" && ref?.gainSubclassFeature;
      if (!isGain) continue;
      const str = typeof ref.classFeature === "string" ? ref.classFeature : "";
      const lvl = CMancerFeatures.refLevel(str, 3); // Name|Class|Src|Level[|Src] (EFA adds a 5th segment)
      return Number.isFinite(lvl) ? lvl : null;
    }
    return null;
  }

  async _ensureInit() {
    if (this._ready) return;
    const actor = this.actor;
    const clsItems = actor.items.filter(i => i.type === "class");
    const scItems  = actor.items.filter(i => i.type === "subclass");
    // Side-data (isIgnored upgrade rows) + SRD grant lists drive the same new/improve
    // classification the preview shows and the finish commits.
    try { this._side = await CMancerFeatures.classSide(); } catch(e) { this._side = {}; }

    this._wiz.classes = [];
    for (const item of clsItems) {
      const name   = item.name;
      const source = (item.flags?.plutonium?.source ?? "PHB").toUpperCase();
      let json = null, data = null;
      try { ({ entry: json, data } = (await CharacterMancerLevelUpApp._fetchClassJson(name, source)) ?? {}); }
      catch(e) { console.warn(`character-mancer | class JSON fetch failed for ${name}:`, e); }
      const den = item.system?.hd?.denomination ?? item.system?.hitDice;
      const die = parseInt(String(den ?? "").replace(/^d/i, "")) || 8;
      // Match this class's subclass item: our flags first, dnd5e's identifier link second
      const subclassItem = scItems.find(s =>
        s.flags?.["character-mancer"]?.className === name ||
        (s.system?.classIdentifier && s.system.classIdentifier === item.system?.identifier)
      ) ?? (clsItems.length === 1 && scItems.length === 1 ? scItems[0] : null);
      const currentLevel = item.system?.levels ?? 1;
      const c = {
        item, name, source, die, json, data,
        currentLevel, targetLevel: currentLevel,
        pickLevel: CharacterMancerLevelUpApp._pickLevelOf(json),
        subclassItem, subclassPick: null
      };
      await this._loadSrd(c);
      this._wiz.classes.push(c);
    }
    this._ready = true;
  }

  /** Cache the dnd5e SRD class/subclass (their grant lists) on a class holder. */
  async _loadSrd(c) {
    try {
      const ident = c.item?.system?.identifier ?? c.doc?.system?.identifier;
      c.srd = await CMancerFeatures.srdClass(ident, c.source);
      const sc = c.subclassItem ?? c.subclassPick?.doc ?? null;
      const f = sc?.flags?.["character-mancer"];
      c.srdSub = f ? await CMancerFeatures.srdSubclass({
        classIdentifier: ident, name: sc.name, identifier: sc.system?.identifier,
        shortName: f.shortName, source: f.source
      }) : null;
    } catch(e) {
      console.warn(`character-mancer | SRD lookup failed for ${c.name}:`, e);
    }
  }

  // ── Derived state helpers ─────────────────────────────────────────────────

  _totalCurrent() {
    return this._wiz.classes.reduce((s, c) => s + c.currentLevel, 0);
  }

  _totalTarget() {
    return this._wiz.classes.reduce((s, c) => s + c.targetLevel, 0) +
           (this._wiz.newClass?.targetLevel ?? 0);
  }

  _profBonus(level) { return 2 + Math.floor((Math.max(1, level) - 1) / 4); }

  _conMod(afterAsi = false) {
    let con = this.actor.system?.abilities?.con?.value ?? 10;
    if (afterAsi) con += this._asiBonuses().con ?? 0;
    return Math.floor((con - 10) / 2);
  }

  /** Sum of all chosen ASI +1s per ability key. */
  _asiBonuses() {
    const out = { str:0, dex:0, con:0, int:0, wis:0, cha:0 };
    for (const a of Object.values(this._wiz.asi)) {
      if (a.mode !== "asi") continue;
      for (const k of (a.picks ?? [])) if (k && k in out) out[k] += 1;
    }
    return out;
  }

  /** HP gained for ONE added level under the chosen mode (min 1 per level, RAW). */
  _hpPerLevel(die, conMod) {
    const base = this._wiz.hpMode === "max" ? die : Math.floor(die / 2) + 1;
    return Math.max(1, base + conMod);
  }

  /** One row per added level across every class in the plan — the roll-mode UI
   *  and the finish step both derive from this, so stale rolls from abandoned
   *  stepper positions are simply never read. */
  _hpRollRows() {
    const rows = [];
    for (const c of this._wiz.classes) {
      for (let lvl = c.currentLevel + 1; lvl <= c.targetLevel; lvl++) {
        const key = `${c.name}:${lvl}`;
        rows.push({ key, className: c.name, level: lvl, die: c.die,
                    roll: this._wiz.hpRolls[key] ?? null });
      }
    }
    const nc = this._wiz.newClass;
    if (nc) for (let lvl = 1; lvl <= nc.targetLevel; lvl++) {
      const key = `${nc.name}:${lvl}`;
      rows.push({ key, className: nc.name, level: lvl, die: nc.die,
                  roll: this._wiz.hpRolls[key] ?? null });
    }
    return rows;
  }

  /** HP delta for the whole plan. A CON-mod increase from an ASI applies
   *  retroactively to every existing level (RAW). In "roll" mode, rolled dice
   *  count exactly; still-unrolled dice preview as the average. */
  _hpDelta() {
    const oldMod = this._conMod(false);
    const newMod = this._conMod(true);
    let delta = 0;
    if (this._wiz.hpMode === "roll") {
      for (const r of this._hpRollRows()) {
        const base = r.roll ?? (Math.floor(r.die / 2) + 1);
        delta += Math.max(1, base + newMod);
      }
    } else {
      for (const c of this._wiz.classes) {
        delta += (c.targetLevel - c.currentLevel) * this._hpPerLevel(c.die, newMod);
      }
      if (this._wiz.newClass) {
        delta += this._wiz.newClass.targetLevel * this._hpPerLevel(this._wiz.newClass.die, newMod);
      }
    }
    delta += (newMod - oldMod) * this._totalCurrent();
    return delta;
  }

  /** Class (and subclass) features gained in levels (from, to], classified exactly as the
   *  finish commits them (CMancerFeatures.plan): "new" features, rows that IMPROVE an
   *  existing feature (Channel Divinity @6, Indomitable @13 — `improves` names it), and
   *  hidden skips (ASI rows, subclass placeholders, sub-options inlined in their parent).
   *  Subclass features: an existing subclass gains its due features; a NEW pick gains
   *  everything up to the target level. */
  _featuresInRange(cls, from, to) {
    const F = CMancerFeatures;
    if (!cls.data) return [];
    const sc = cls.subclassItem ?? cls.subclassPick?.doc ?? null;
    const existing = F.existingFeatures(this.actor, {
      className: cls.name, subclassName: sc?.name ?? null,
      ownerIds: [cls.item?.id, cls.subclassItem?.id].filter(Boolean)
    });
    const side = this._side ?? {};
    const plans = F.plan(F.classRows(cls.data, cls.name, cls.source),
                         { from, to, side, srd: cls.srd ?? null, existing });
    const scFlags = sc?.flags?.["character-mancer"];
    const subPlans = scFlags
      ? F.plan(F.subclassRows(cls.data, cls.name, scFlags, sc.name),
               { from: cls.subclassPick ? 0 : from, to, side, srd: cls.srdSub ?? null, existing })
      : [];
    return [...plans, ...subPlans]
      .filter(p => p.action !== "skip")
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
      .map(p => ({
        level: p.level, name: p.name, entries: p.row.entries, kind: p.kind,
        subclassName: p.kind === "subclass" ? sc?.name : undefined,
        improves: p.action === "improve" ? (p.target?.name ?? p.name) : null
      }));
  }

  /** ASI levels crossed in (from, to] for a class JSON entry. */
  _asiLevelsInRange(jsonEntry, from, to) {
    const out = [];
    // Custom / homebrew class has no Plutonium JSON — fall back to the standard 5e
    // ASI levels so a custom class still gets its ability-score improvements on level up
    // (promised behavior: "leveling up adds HP and ASIs").
    if (!jsonEntry) {
      for (const lvl of [4, 8, 12, 16, 19]) if (lvl > from && lvl <= to) out.push(lvl);
      return out;
    }
    for (const ref of (jsonEntry?.classFeatures ?? [])) {
      const str = typeof ref === "string" ? ref : (ref?.classFeature ?? "");
      const parts = String(str).split("|");
      if (!/^ability score improvement/i.test(parts[0] ?? "")) continue;
      const lvl = CMancerFeatures.refLevel(str, 3); // Name|Class|Src|Level[|Src] (EFA adds a 5th segment)
      if (Number.isFinite(lvl) && lvl > from && lvl <= to) out.push(lvl);
    }
    return [...new Set(out)].sort((a, b) => a - b);
  }

  /** All ASI choice slots for the current level plan. */
  _asiSlots() {
    const slots = [];
    for (const c of this._wiz.classes) {
      for (const lvl of this._asiLevelsInRange(c.json, c.currentLevel, c.targetLevel)) {
        slots.push({ key: `${c.name}::${lvl}`, className: c.name, level: lvl });
      }
    }
    const nc = this._wiz.newClass;
    if (nc) {
      for (const lvl of this._asiLevelsInRange(nc.json, 0, nc.targetLevel)) {
        slots.push({ key: `${nc.name}::${lvl}`, className: nc.name, level: lvl });
      }
    }
    return slots;
  }

  /** Caster progression + max castable spell level at a class level. */
  _casterProgression(cls) {
    const p = cls.json?.casterProgression;
    if (p) return p;
    // Custom / homebrew class (no Plutonium JSON): read the class item's own spellcasting
    // progression, written by the creation wizard's _customClassItem. dnd5e stores it as
    // full/half/pact; map to this app's progression keys.
    const itemProg = cls.item?.system?.spellcasting?.progression;
    if (itemProg && itemProg !== "none") {
      return { full: "full", half: "1/2", third: "1/3", pact: "pact", artificer: "artificer" }[itemProg] ?? itemProg;
    }
    // Subclass-granted casting (Eldritch Knight / Arcane Trickster are "1/3"):
    // the subclass entry in the class JSON carries its own casterProgression.
    const sc = cls.subclassItem ?? cls.subclassPick?.doc ?? null;
    const scFlags = sc?.flags?.["character-mancer"];
    if (scFlags && cls.data) {
      const entry = (cls.data.subclass ?? []).find(s =>
        s.className === cls.name &&
        s.shortName === scFlags.shortName &&
        (s.source ?? "").toUpperCase() === (scFlags.source ?? "").toUpperCase());
      if (entry?.casterProgression) return entry.casterProgression;
    }
    const n = (cls.name ?? "").toLowerCase();
    if (["wizard","cleric","druid","bard","sorcerer"].some(x => n.includes(x))) return "full";
    if (n.includes("warlock")) return "pact";
    if (n.includes("paladin") || n.includes("ranger")) return "1/2";
    if (n.includes("artificer")) return "artificer";
    return null;
  }

  static _maxSpellLevel(progression, level) {
    if (!progression || level < 1) return 0;
    switch (progression) {
      case "full":      return Math.min(9, Math.ceil(level / 2));
      case "pact":      return Math.min(5, Math.ceil(level / 2));
      case "artificer": return Math.min(5, Math.ceil(level / 4));
      case "1/2":       return level < 2 ? 0 : Math.min(5, Math.ceil(level / 4));
      case "1/3":       return level < 3 ? 0 : Math.min(4, Math.ceil(level / 6));
      default:          return 0;
    }
  }

  /** Advisory "new picks" counters from the class table progressions (when present). */
  _spellCounters(cls, from, to) {
    const at = (arr, lvl) => (Array.isArray(arr) && lvl >= 1) ? (arr[lvl - 1] ?? 0) : 0;
    const j = cls.json ?? {};
    const known = j.spellsKnownProgression ?? j.preparedSpellsProgression ?? null;
    const cantrips = j.cantripProgression ?? null;
    return {
      cantrips: cantrips ? Math.max(0, at(cantrips, to) - at(cantrips, from)) : null,
      spells:   known    ? Math.max(0, at(known, to) - at(known, from))       : null
    };
  }

  /** Multiclass prerequisite check against the actor's CURRENT abilities.
   *  5etools shape: top-level keys are ALL required; an {or: [{str:13, dex:13}]}
   *  block passes when ANY listed ability passes (Fighter = "STR 13 or DEX 13").
   *  Falls back to the PHB table when the data has no requirements (all XPHB). */
  _mcPrereq(jsonEntry, className = "") {
    const req = jsonEntry?.multiclassing?.requirements
             ?? CharacterMancerLevelUpApp.MC_PREREQ_FALLBACK[String(className).toLowerCase().trim()];
    if (!req) return { ok: true, label: "" };
    const ab = this.actor.system?.abilities ?? {};
    const has = (k, v) => (ab[k]?.value ?? 10) >= v;
    const meetsAny = (obj) => Object.entries(obj).some(([k, v]) => has(k, v));
    const ok = Object.entries(req).every(([k, v]) =>
      k === "or" ? v.some(o => meetsAny(o)) : has(k, v));
    const lbl = (k, v) => `${CharacterMancerLevelUpApp.ABILITY_LABELS[k] ?? k} ${v}`;
    const label = Object.entries(req).map(([k, v]) =>
      k === "or" ? v.map(o => Object.entries(o).map(([k2, v2]) => lbl(k2, v2)).join(" or ")).join("; ")
                 : lbl(k, v)).join(", ");
    return { ok, label };
  }

  /** The new class's multiclass skill choice, if its data grants one. */
  _mcSkillChoice() {
    const sk = this._wiz.newClass?.json?.multiclassing?.proficienciesGained?.skills?.[0];
    if (!sk) return null;
    if (typeof sk.any === "number") {
      return { count: sk.any, from: Object.keys(CharacterMancerApp.SKILL_KEYS) };
    }
    if (sk.choose?.from?.length) {
      const from = sk.choose.from.map(n => CharacterMancerApp._skillNameToKey(n)).filter(Boolean);
      return { count: sk.choose.count ?? 1, from: from.length ? from : Object.keys(CharacterMancerApp.SKILL_KEYS) };
    }
    return null;
  }

  // ── Lifecycle ─────────────────────────────────────────────────────────────

  async _prepareContext(options) {
    await this._ensureInit();
    const step = CharacterMancerLevelUpApp.STEPS[this._step];
    const totalCurrent = this._totalCurrent();
    const totalTarget  = this._totalTarget();
    const hpDelta      = this._hpDelta();
    const hpMax        = this.actor.system?.attributes?.hp?.max ?? 0;
    return {
      step,
      steps: CharacterMancerLevelUpApp.STEPS,
      currentStepIndex: this._step,
      isFirstStep: this._step === 0,
      isLastStep:  this._step === CharacterMancerLevelUpApp.STEPS.length - 1,
      actorName: this.actor.name,
      summary: {
        totalCurrent, totalTarget,
        levelsAdded: totalTarget - totalCurrent,
        prof: `+${this._profBonus(totalTarget)}`,
        hpNow: hpMax, hpAfter: hpMax + hpDelta, hpDelta,
        hpNote: this._wiz.hpMode === "max" ? "maximum"
              : this._wiz.hpMode === "roll"
                ? (this._hpRollRows().some(r => r.roll == null) ? "≈ dice pending" : "rolled")
                : ""
      },
      stepHTML: await this._buildStepHTML(step)
    };
  }

  async _renderHTML(context, options) {
    return await foundry.applications.handlebars.renderTemplate(
      "modules/character-mancer/templates/levelup.hbs", context);
  }

  _replaceHTML(result, content, options) { content.innerHTML = result; }

  async _onRender(context, options) { this._attachListeners(this.element); }

  async _buildStepHTML(step) {
    const tpl = `modules/character-mancer/templates/steps/levelup-${step}.hbs`;
    const ctx = await this._prepareStepContext(step);
    return foundry.applications.handlebars.renderTemplate(tpl, ctx);
  }

  async _prepareStepContext(step) {
    switch (step) {
      case "classes": return await this._ctxClasses();
      case "choices": return await this._ctxChoices();
      case "spells":  return await this._ctxSpells();
      case "replace": return await this._ctxReplace();
      case "review":  return this._ctxReview();
      default:        return {};
    }
  }

  // ── Step contexts ─────────────────────────────────────────────────────────

  async _ctxClasses() {
    const totalTarget = this._totalTarget();
    const cards = [];
    for (let i = 0; i < this._wiz.classes.length; i++) {
      const c = this._wiz.classes[i];
      const needsSubclass = c.pickLevel != null && c.targetLevel >= c.pickLevel &&
                            !c.subclassItem && !c.subclassPick;
      const hasSubclassUI = c.pickLevel != null && c.targetLevel >= c.pickLevel && !c.subclassItem;
      let subclasses = [];
      if (hasSubclassUI) subclasses = await this._subclassOptions(c.name, c.source);
      cards.push({
        idx: i, name: c.name, die: c.die,
        sourceAbbr: CMancerLoader.displayAbbr(c.source),
        currentLevel: c.currentLevel, targetLevel: c.targetLevel,
        levelsAdded: c.targetLevel - c.currentLevel,
        canMinus: c.targetLevel > c.currentLevel,
        canPlus:  totalTarget < 20,
        subclassName: c.subclassItem?.name ?? null,
        needsSubclass, hasSubclassUI, subclasses,
        selectedSubclass: c.subclassPick?.entry?._id ?? "",
        pickLevel: c.pickLevel
      });
    }

    // New-class picker (multiclass)
    if (!this._lists.classesList) {
      try { this._lists.classesList = await CMancerLoader.getClasses(); }
      catch(e) { this._lists.classesList = []; }
    }
    const existingNames = new Set(this._wiz.classes.map(c => c.name.toLowerCase()));
    const classOptions = this._labeled(this._lists.classesList)
      .filter(c => !existingNames.has(c.name.toLowerCase()));

    let newCard = null;
    const nc = this._wiz.newClass;
    if (nc) {
      const needsSubclass = nc.pickLevel != null && nc.targetLevel >= nc.pickLevel && !nc.subclassPick;
      const hasSubclassUI = nc.pickLevel != null && nc.targetLevel >= nc.pickLevel;
      newCard = {
        name: nc.name, die: nc.die,
        sourceAbbr: CMancerLoader.displayAbbr(nc.source),
        targetLevel: nc.targetLevel,
        canMinus: nc.targetLevel > 1,
        canPlus:  totalTarget < 20,
        prereqOk: nc.prereq.ok, prereqLabel: nc.prereq.label,
        needsSubclass, hasSubclassUI,
        subclasses: hasSubclassUI ? await this._subclassOptions(nc.name, nc.source) : [],
        selectedSubclass: nc.subclassPick?.entry?._id ?? "",
        pickLevel: nc.pickLevel
      };
    }

    // Right panel: newly-unlocked features per class, level-tagged (Roll20 look)
    const featureGroups = [];
    const row = f => ({ level: f.level, name: f.name, isSubclass: f.kind === "subclass",
                        improves: f.improves });
    for (const c of this._wiz.classes) {
      if (c.targetLevel <= c.currentLevel) continue;
      featureGroups.push({
        title: c.name,
        features: this._featuresInRange(c, c.currentLevel, c.targetLevel).map(row)
      });
    }
    if (nc) {
      featureGroups.push({
        title: `${nc.name} (new class)`,
        features: this._featuresInRange(nc, 0, nc.targetLevel).map(row),
        multiclassNote: this._mcProfsLabel(nc)
      });
    }

    const hpRollRows = this._wiz.hpMode === "roll" ? this._hpRollRows() : [];
    return { cards, newCard, classOptions, featureGroups,
             hpMode: this._wiz.hpMode,
             isRollMode: this._wiz.hpMode === "roll",
             hpRollRows,
             hpUnrolled: hpRollRows.some(r => r.roll == null),
             atCap: totalTarget >= 20, hasAdded: this._totalTarget() > this._totalCurrent() };
  }

  _mcProfsLabel(nc) {
    const pg = nc.json?.multiclassing?.proficienciesGained;
    if (!pg) return "Multiclass: no additional proficiencies.";
    const bits = [];
    if (pg.armor?.length)   bits.push(`armor: ${pg.armor.map(a => typeof a === "string" ? a : (a.proficiency ?? "")).join(", ")}`);
    if (pg.weapons?.length) bits.push(`weapons: ${pg.weapons.map(w => typeof w === "string" ? w : (w.proficiency ?? "")).join(", ")}`);
    if (pg.tools?.length)   bits.push(`tools: ${pg.tools.join(", ")}`);
    if (pg.skills?.length)  bits.push("one skill choice");
    return bits.length ? `Multiclass proficiencies: ${bits.join(" · ")} (no saves, skills, or starting equipment).`
                       : "Multiclass: no additional proficiencies.";
  }

  async _subclassOptions(className, classSource) {
    if (!this._lists.subclassesAll) {
      try { this._lists.subclassesAll = await CMancerLoader.getSubclasses(); }
      catch(e) { this._lists.subclassesAll = []; }
    }
    return this._lists.subclassesAll.filter(s => {
      const f = s.flags?.["character-mancer"];
      return f?.className === className &&
             (f?.classSource ?? "PHB").toUpperCase() === (classSource ?? "PHB").toUpperCase();
    }).map(s => {
      // Some imported subclasses already carry a "(SRC)" suffix in their NAME
      // (duplicate-name disambiguation from the manual import) -- don't double it
      // ("Ambition Domain (PSA) (PSA)", seen live 2026-07-02).
      const ab = CMancerLoader.displayAbbr(s.flags?.["character-mancer"]?.source ?? "");
      const raw = s.flags?.["character-mancer"]?.source ?? "";
      const hasTag = ab && (s.name.includes(`(${ab})`) || s.name.includes(`(${raw})`));
      return { ...s, cmLabel: hasTag || !ab ? s.name : `${s.name} (${ab})` };
    }).sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Dropdown labels with book abbreviation (and year when both rulesets appear). */
  _labeled(items) {
    const yearOf = (e) => CMancerLoader._is2024Pack(e.packId) ? "2024" : "2014";
    const bothYears = new Set(items.map(yearOf)).size > 1;
    return items.map(e => {
      const abbr = CMancerLoader._srcOf(e);
      const tag  = (abbr && abbr !== e.packId) ? CMancerLoader.displayAbbr(abbr) : yearOf(e);
      return { ...e, cmLabel: `${e.name} (${tag}${bothYears && tag !== yearOf(e) ? `, ${yearOf(e)}` : ""})` };
    }).sort((a, b) => a.cmLabel.localeCompare(b.cmLabel));
  }

  async _ctxChoices() {
    const slots = this._asiSlots();
    if (!this._lists.featsList) {
      try { this._lists.featsList = this._labeled(await CMancerLoader.getFeats()); }
      catch(e) { this._lists.featsList = []; }
    }
    const feats = this._lists.featsList;
    const labels = CharacterMancerLevelUpApp.ABILITY_LABELS;
    const abilityOptions = CharacterMancerLevelUpApp.ABILITY_KEYS.map(k => ({ key: k, label: labels[k] }));

    const asiCards = slots.map(s => {
      const sel = this._wiz.asi[s.key] ?? {};
      return {
        key: s.key, className: s.className, level: s.level,
        mode: sel.mode ?? "asi",
        isAsi: (sel.mode ?? "asi") === "asi",
        pick0: sel.picks?.[0] ?? "",
        pick1: sel.picks?.[1] ?? "",
        featId: sel.featId ?? "",
        abilityOptions, feats
      };
    });

    // Multiclass skill choice (Bard/Ranger/Rogue-style)
    const mcChoice = this._wiz.newClass ? this._mcSkillChoice() : null;
    const mcSkill = mcChoice ? {
      className: this._wiz.newClass.name,
      value: this._wiz.mcSkillPick ?? "",
      options: mcChoice.from.map(k => ({ key: k, label: CharacterMancerApp.SKILL_KEYS[k] ?? k }))
        .sort((a, b) => a.label.localeCompare(b.label))
    } : null;

    const invocations = await this._ctxInvocations();
    const metamagic = await this._ctxMetamagic();
    const pact = await this._ctxPactBoon();

    return {
      asiCards, mcSkill, invocations, metamagic, pact,
      hasAny: asiCards.length > 0 || !!mcSkill || !!invocations || !!metamagic || !!pact
    };
  }

  /** Detect current Pact Boon on the actor (Blade/Tome/Chain/Talisman). */
  _actorPact() {
    if (this._wiz.pactPick) {
      const name = String(this._wiz.pactPick).split("|")[0];
      return CMancerOptionalFeatures._pactKey(name);
    }
    for (const i of this.actor.items) {
      const m = String(i.name ?? "").match(/pact of the\s+(\w+)/i);
      if (m) return CMancerOptionalFeatures._pactKey(m[1]);
      const uid = i.flags?.["character-mancer"]?.optionalFeature?.uid;
      if (uid && /^pact of the /i.test(uid)) return CMancerOptionalFeatures._pactKey(uid.split("|")[0]);
    }
    return null;
  }

  _knownInvocationUids() {
    const out = new Set();
    for (const i of this.actor.items) {
      const uid = i.flags?.["character-mancer"]?.optionalFeature?.uid;
      if (uid) out.add(uid);
      // Pre-flag items: match by name against catalog later
      out.add(`${String(i.name).toLowerCase()}|`);
    }
    for (const uid of (this._wiz.invocationPicks ?? [])) out.add(uid);
    if (this._wiz.pactPick) out.add(this._wiz.pactPick);
    return out;
  }

  /** Class holder being leveled (existing or new) matching a name. */
  _classPlan(nameRe) {
    for (const c of this._wiz.classes) {
      if (nameRe.test(c.name) && c.targetLevel > c.currentLevel) return c;
    }
    const nc = this._wiz.newClass;
    if (nc && nameRe.test(nc.name)) return nc;
    return null;
  }

  _warlockPlan() { return this._classPlan(/^warlock$/i); }
  _sorcererPlan() { return this._classPlan(/^sorcerer$/i); }

  /**
   * Shared X-of-Y optional-feature picker (Invocations, Metamagic, …).
   * cfg: { plan, progressionName, featureType, sources, picksKey, typeFlag, extraCtx }
   */
  async _ctxOptionalProgression(cfg) {
    const cls = cfg.plan;
    if (!cls?.json || typeof CMancerOptionalFeatures?.knownAt !== "function") return null;
    const from = cls.currentLevel ?? 0;
    const to = cls.targetLevel;
    const OF = CMancerOptionalFeatures;
    const before = OF.knownAt(cls.json, cfg.progressionName, from);
    const after = OF.knownAt(cls.json, cfg.progressionName, to);
    const catalog = await OF.byType(cfg.featureType, { sources: cfg.sources });
    const catalogNames = new Set(catalog.map(f => f.name.toLowerCase()));
    const haveFlagged = this.actor.items.filter(i =>
      i.flags?.["character-mancer"]?.optionalFeature?.type === cfg.featureType
    ).length;
    const haveNamed = this.actor.items.filter(i => i.type === "feat" && catalogNames.has(i.name.toLowerCase())).length;
    const owned = Math.max(haveFlagged, haveNamed);
    const pickNeed = Math.max(0, after - owned);
    if (pickNeed <= 0) return null;

    const picks = this._wiz[cfg.picksKey] ?? [];
    const ctx = {
      classLevel: to,
      warlockLevel: to,
      pact: this._actorPact(),
      spells: new Set(this.actor.items.filter(i => i.type === "spell").map(i => i.name.toLowerCase())),
      knownOptional: this._knownInvocationUids(),
      ...(cfg.extraCtx ?? {})
    };
    for (const s of (this._wiz.spells ?? [])) if (s.entry?.name) ctx.spells.add(String(s.entry.name).toLowerCase());
    for (const uid of (this._wiz.metamagicPicks ?? [])) ctx.knownOptional.add(uid);

    const options = OF.filterEligible(catalog, ctx).map(o => ({
      ...o,
      selected: picks.includes(o.uid),
      sourceAbbr: o.source || ""
    }));

    return {
      className: cls.name,
      level: to,
      need: pickNeed,
      knownAfter: after,
      owned,
      picked: picks.length,
      options,
      picksKey: cfg.picksKey,
      label: cfg.label || cfg.progressionName,
      pact: ctx.pact
    };
  }

  async _ctxInvocations() {
    const wl = this._warlockPlan();
    if (!wl) return null;
    const yearSources = /^(XPHB|XDMG|XMM)$/i.test(wl.source)
      ? ["XPHB", "XGE", "TCE"]
      : ["PHB", "XGE", "TCE"];
    return this._ctxOptionalProgression({
      plan: wl,
      progressionName: "Eldritch Invocations",
      featureType: "EI",
      sources: yearSources,
      picksKey: "invocationPicks",
      label: "Eldritch Invocations"
    });
  }

  async _ctxMetamagic() {
    const sc = this._sorcererPlan();
    if (!sc) return null;
    const yearSources = /^(XPHB|XDMG|XMM)$/i.test(sc.source)
      ? ["XPHB", "TCE"]
      : ["PHB", "TCE"];
    return this._ctxOptionalProgression({
      plan: sc,
      progressionName: "Metamagic",
      featureType: "MM",
      sources: yearSources,
      picksKey: "metamagicPicks",
      label: "Metamagic"
    });
  }

  async _ctxPactBoon() {
    const wl = this._warlockPlan();
    if (!wl?.json) return null;
    const from = wl.currentLevel ?? 0;
    const to = wl.targetLevel;
    const OF = CMancerOptionalFeatures;
    const before = OF.knownAt(wl.json, "Pact Boon", from);
    const after = OF.knownAt(wl.json, "Pact Boon", to);
    if (after <= before) return null;
    if (this._actorPact() && !this._wiz.pactPick) return null; // already has one
    const yearSources = /^(XPHB|XDMG|XMM)$/i.test(wl.source) ? ["XPHB", "TCE", "PHB"] : ["PHB", "TCE", "XPHB"];
    const options = (await OF.byType("PB", { sources: yearSources })).map(o => ({
      ...o,
      uid: OF.uid(o),
      selected: this._wiz.pactPick === OF.uid(o),
      sourceAbbr: o.source || ""
    }));
    if (!options.length) return null;
    return { className: wl.name, level: to, options, value: this._wiz.pactPick || "" };
  }

  _levelUpCasters() {
    const casters = [];
    for (const c of this._wiz.classes) {
      if (c.targetLevel > c.currentLevel) casters.push({ cls: c, from: c.currentLevel, to: c.targetLevel });
    }
    if (this._wiz.newClass) casters.push({ cls: this._wiz.newClass, from: 0, to: this._wiz.newClass.targetLevel });
    return casters;
  }

  _replaceCap() {
    return this._levelUpCasters()
      .filter(({ cls }) => this._casterProgression(cls))
      .reduce((s, { from, to }) => s + (to - from), 0);
  }

  async _ctxSpells() {
    this._spellCaps = {}; // rebuilt every render; read by the cap enforcement
    const sections = [];
    const casters = this._levelUpCasters();
    const knownSpellNames = new Set(this.actor.items.filter(i => i.type === "spell").map(i => i.name.toLowerCase()));

    for (const { cls, from, to } of casters) {
      const prog = this._casterProgression(cls);
      const maxLvl = CharacterMancerLevelUpApp._maxSpellLevel(prog, to);
      if (!prog || maxLvl < 0) continue;
      if (maxLvl === 0 && !(cls.json?.cantripProgression)) continue;

      const key = cls.name.toLowerCase();
      if (!this._lists[`spells::${key}`]) {
        try { this._lists[`spells::${key}`] = this._labeled(await CMancerLoader.getSpells(key)); }
        catch(e) { this._lists[`spells::${key}`] = []; }
      }
      const all = this._lists[`spells::${key}`];
      const lvlOf = (s) => s.cmLevel ?? s.system?.level ?? null;
      const inRange = all.filter(s => {
        const l = lvlOf(s);
        return l != null && l <= maxLvl;
      });
      if (!inRange.length) continue;

      const counters = this._spellCounters(cls, from, to);
      // Hide levels the class does not gain this level-up (0 new cantrips → no cantrip list)
      const showCantrips = counters.cantrips == null || counters.cantrips > 0;
      const showSpells = counters.spells == null || counters.spells > 0;
      if (!showCantrips && !showSpells) continue;

      const selectedIds = new Set(this._wiz.spells.map(s => s.entry._id));
      const byLevel = new Map();
      for (const s of inRange) {
        const l = lvlOf(s);
        if (l === 0 && !showCantrips) continue;
        if (l > 0 && !showSpells) continue;
        if (!byLevel.has(l)) byLevel.set(l, []);
        byLevel.get(l).push({
          ...s,
          img: s.img || "icons/svg/book.svg",
          selected: selectedIds.has(s._id),
          known: knownSpellNames.has(s.name.toLowerCase())
        });
      }
      const groups = [...byLevel.entries()].sort((a, b) => a[0] - b[0])
        .map(([lvl, spells]) => ({ lvl, label: lvl === 0 ? "Cantrips" : `Level ${lvl}`, spells }));
      if (!groups.length) continue;

      this._spellCaps[cls.name] = counters;
      sections.push({
        className: cls.name, maxLvl,
        counterLabel: [
          showCantrips && counters.cantrips != null ? `new cantrips: +${counters.cantrips}` : null,
          showSpells && counters.spells != null ? `new spells: +${counters.spells}` : null
        ].filter(Boolean).join(" · ") || "add spells as your table's rules allow",
        groups
      });
    }

    return { sections, hasAny: sections.length > 0 };
  }

  /**
   * Separate REPLACE step: pick a known spell to drop, then only same-level
   * replacements appear (cantrip↔cantrip, L1↔L1, …).
   */
  async _ctxReplace() {
    const cap = this._replaceCap();
    const known = this.actor.items.filter(i => i.type === "spell")
      .map(i => ({
        id: i.id, name: i.name, img: i.img || "icons/svg/book.svg",
        level: i.system?.level ?? 0,
        levelLabel: (i.system?.level ?? 0) === 0 ? "Cantrip" : `Level ${i.system?.level}`
      }))
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));

    if (!cap || !known.length) {
      return { hasAny: false, cap: 0, slots: [], known: [] };
    }

    // Catalog union for all leveling casters (for replacement picks)
    const catalogs = [];
    for (const { cls } of this._levelUpCasters()) {
      if (!this._casterProgression(cls)) continue;
      const key = cls.name.toLowerCase();
      if (!this._lists[`spells::${key}`]) {
        try { this._lists[`spells::${key}`] = this._labeled(await CMancerLoader.getSpells(key)); }
        catch(e) { this._lists[`spells::${key}`] = []; }
      }
      catalogs.push(...(this._lists[`spells::${key}`] ?? []));
    }
    const byId = new Map();
    for (const s of catalogs) if (!byId.has(s._id)) byId.set(s._id, s);
    const catalog = [...byId.values()];
    const knownNames = new Set(known.map(k => k.name.toLowerCase()));
    const takenAdd = new Set((this._wiz.replacements ?? []).map(r => r.addEntry?._id).filter(Boolean));
    const takenRem = new Set((this._wiz.replacements ?? []).map(r => r.removeId).filter(Boolean));
    // Also exclude brand-new spell picks so replace doesn't collide
    for (const s of this._wiz.spells) takenAdd.add(s.entry._id);

    const slots = [];
    for (let i = 0; i < cap; i++) {
      const row = this._wiz.replacements[i] ?? { removeId: "", addEntry: null };
      const outgoing = known.find(k => k.id === row.removeId) ?? null;
      const lvl = outgoing?.level;
      const candidates = (lvl == null ? [] : catalog.filter(s => {
        const sl = s.cmLevel ?? s.system?.level ?? null;
        if (sl !== lvl) return false;
        if (knownNames.has(String(s.name).toLowerCase()) && s.name.toLowerCase() !== outgoing?.name.toLowerCase()) return false;
        // Allow selecting the same add only on this slot
        if (takenAdd.has(s._id) && row.addEntry?._id !== s._id) return false;
        return true;
      })).map(s => ({
        ...s,
        img: s.img || "icons/svg/book.svg",
        selected: row.addEntry?._id === s._id
      }));
      slots.push({
        index: i,
        removeId: row.removeId || "",
        outgoing,
        levelLabel: outgoing?.levelLabel ?? null,
        addId: row.addEntry?._id ?? "",
        candidates,
        knownOptions: known.map(k => ({
          ...k,
          selected: k.id === row.removeId,
          disabled: takenRem.has(k.id) && k.id !== row.removeId
        }))
      });
    }

    return { hasAny: true, cap, slots };
  }

  _ctxReview() {
    const rows = [];
    for (const c of this._wiz.classes) {
      if (c.targetLevel === c.currentLevel) continue;
      rows.push({ label: c.name, value: `Level ${c.currentLevel} → ${c.targetLevel}` });
    }
    const nc = this._wiz.newClass;
    if (nc) rows.push({ label: `${nc.name} (new class)`, value: `Level ${nc.targetLevel}` });

    const features = [];
    const improved = f => f.improves ? ` — improves ${f.improves}` : "";
    for (const c of this._wiz.classes) {
      for (const f of this._featuresInRange(c, c.currentLevel, c.targetLevel)) {
        features.push(`L${f.level} — ${f.name}${f.kind === "subclass" ? ` (${f.subclassName})` : ""}${improved(f)}`);
      }
    }
    if (nc) for (const f of this._featuresInRange(nc, 0, nc.targetLevel)) {
      features.push(`L${f.level} — ${f.name} (${nc.name})${improved(f)}`);
    }

    const asiSummary = this._asiSlots().map(s => {
      const sel = this._wiz.asi[s.key] ?? {};
      if (sel.mode === "feat") {
        return `${s.className} L${s.level}: Feat — ${sel.featEntry?.name ?? "(unchosen)"}`;
      }
      const picks = (sel.picks ?? []).filter(Boolean)
        .map(k => `+1 ${CharacterMancerLevelUpApp.ABILITY_LABELS[k]}`);
      return `${s.className} L${s.level}: ${picks.length ? picks.join(", ") : "(unchosen)"}`;
    });

    const warnings = [];
    if (this._totalTarget() === this._totalCurrent()) {
      warnings.push({ msg: "No levels added yet — use the + stepper on a class.", idx: 0, stepLabel: "CLASSES" });
    }
    for (const c of this._wiz.classes) {
      if (c.pickLevel != null && c.targetLevel >= c.pickLevel && !c.subclassItem && !c.subclassPick) {
        warnings.push({ msg: `${c.name} chooses its subclass at level ${c.pickLevel} — pick one`, idx: 0, stepLabel: "CLASSES" });
      }
    }
    if (nc) {
      if (!nc.prereq.ok) warnings.push({ msg: `${nc.name} multiclass prerequisite not met (${nc.prereq.label})`, idx: 0, stepLabel: "CLASSES" });
      if (nc.pickLevel != null && nc.targetLevel >= nc.pickLevel && !nc.subclassPick) {
        warnings.push({ msg: `${nc.name} chooses its subclass at level ${nc.pickLevel} — pick one`, idx: 0, stepLabel: "CLASSES" });
      }
      if (this._mcSkillChoice() && !this._wiz.mcSkillPick) {
        warnings.push({ msg: `Choose your ${nc.name} multiclass skill proficiency`, idx: 1, stepLabel: "CHOICES" });
      }
    }
    for (const s of this._asiSlots()) {
      const sel = this._wiz.asi[s.key] ?? {};
      const done = sel.mode === "feat" ? !!sel.featEntry : (sel.picks ?? []).filter(Boolean).length === 2;
      if (!done) warnings.push({ msg: `${s.className} level ${s.level}: finish the Ability Score Improvement choice`, idx: 1, stepLabel: "CHOICES" });
    }
    // Invocation / pact / metamagic warnings are filled asynchronously in _finishInner
    const levelsAdded = this._totalTarget() - this._totalCurrent();
    const reps = (this._wiz.replacements ?? []).filter(r => r.removeId);
    for (const r of reps) {
      if (r.removeId && !r.addEntry) {
        warnings.push({
          msg: `Spell replace: choose a same-level replacement for ${this.actor.items.get(r.removeId)?.name ?? "selected spell"}`,
          idx: 3, stepLabel: "REPLACE"
        });
      }
    }
    if (reps.length > levelsAdded) {
      warnings.push({
        msg: `Replacing ${reps.length} spells but only ${levelsAdded} level${levelsAdded === 1 ? "" : "s"} gained`,
        idx: 3, stepLabel: "REPLACE"
      });
    }

    const hpDelta = this._hpDelta();
    const hpMax = this.actor.system?.attributes?.hp?.max ?? 0;
    const hpNote = this._wiz.hpMode === "max" ? "maximum die value"
      : this._wiz.hpMode === "roll"
        ? (this._hpRollRows().some(r => r.roll == null)
            ? "some dice unrolled — they will be rolled automatically at LEVEL UP"
            : "all dice rolled")
        : "fixed average";
    return {
      actorName: this.actor.name,
      hpNote,
      rows, features, asiSummary,
      spells: this._wiz.spells.map(s => s.entry.name),
      swapNames: (this._wiz.replacements ?? [])
        .filter(r => r.removeId && r.addEntry)
        .map(r => `${this.actor.items.get(r.removeId)?.name ?? "?"} → ${r.addEntry.name}`),
      mcSkill: this._wiz.mcSkillPick ? (CharacterMancerApp.SKILL_KEYS[this._wiz.mcSkillPick] ?? this._wiz.mcSkillPick) : null,
      hp: { now: hpMax, after: hpMax + hpDelta, delta: hpDelta },
      totalCurrent: this._totalCurrent(), totalTarget: this._totalTarget(),
      warnings
    };
  }

  // ── Listeners ─────────────────────────────────────────────────────────────

  _attachListeners(html) {
    html.querySelectorAll("[data-action='goToStep']").forEach(btn =>
      btn.addEventListener("click", ev => {
        this._step = parseInt(ev.currentTarget.dataset.stepIndex);
        this.render();
      })
    );
    html.querySelector("[data-action='back']")?.addEventListener("click", () => {
      if (this._step > 0) { this._step--; this.render(); }
    });
    html.querySelector("[data-action='next']")?.addEventListener("click", () => {
      if (this._step < CharacterMancerLevelUpApp.STEPS.length - 1) { this._step++; this.render(); }
    });
    html.querySelector("[data-action='finish']")?.addEventListener("click", () => this._finish());
    html.querySelector("[data-action='cancel']")?.addEventListener("click", () => this.close());

    const step = CharacterMancerLevelUpApp.STEPS[this._step];
    if (step === "classes") this._listenClasses(html);
    if (step === "choices") this._listenChoices(html);
    if (step === "spells")  this._listenSpells(html);
    if (step === "replace") this._listenReplace(html);
    // Spell image rows: same hover preview as character creation
    CharacterMancerApp.prototype._attachDocTooltips.call(this, html);

    // Lazy hover descriptions (same mechanism as the creation wizard)
    CharacterMancerApp.prototype._attachDocTooltips.call(this, html);
  }

  _listenClasses(html) {
    html.querySelectorAll("[data-lvl-delta]").forEach(btn =>
      btn.addEventListener("click", ev => {
        const delta = parseInt(ev.currentTarget.dataset.lvlDelta);
        const idx = ev.currentTarget.dataset.clsIdx;
        if (idx === "new") {
          const nc = this._wiz.newClass;
          if (!nc) return;
          const next = nc.targetLevel + delta;
          if (next < 1 || (delta > 0 && this._totalTarget() >= 20)) return;
          nc.targetLevel = next;
        } else {
          const c = this._wiz.classes[parseInt(idx)];
          if (!c) return;
          const next = c.targetLevel + delta;
          if (next < c.currentLevel || (delta > 0 && this._totalTarget() >= 20)) return;
          c.targetLevel = next;
        }
        this.render();
      })
    );

    // Hit-point mode (average / per-die roll list / max)
    html.querySelectorAll("[name='hpMode']").forEach(radio =>
      radio.addEventListener("change", ev => {
        this._wiz.hpMode = ev.target.value;
        this.render(); // HP preview in the summary bar changes
      })
    );

    // Per-die rolls (roll mode): one button per added level, plus roll-all
    html.querySelectorAll("[data-hp-roll]").forEach(btn =>
      btn.addEventListener("click", async ev => {
        const key = ev.currentTarget.dataset.hpRoll;
        const die = Number(ev.currentTarget.dataset.die);
        if (!Number.isFinite(die) || die <= 0) return;
        const r = await new Roll(`1d${die}`).evaluate();
        this._wiz.hpRolls[key] = r.total;
        this.render();
      })
    );
    html.querySelector("[data-hp-rollall]")?.addEventListener("click", async () => {
      for (const row of this._hpRollRows()) {
        if (row.roll == null) {
          const r = await new Roll(`1d${row.die}`).evaluate();
          this._wiz.hpRolls[row.key] = r.total;
        }
      }
      this.render();
    });

    // Add a class (multiclass)
    html.querySelector("[name='newClass']")?.addEventListener("change", async ev => {
      const id = ev.target.value;
      if (!id) { this._wiz.newClass = null; this._wiz.mcSkillPick = ""; await this.render(); return; }
      const entry = this._lists.classesList?.find(c => c._id === id);
      if (!entry) return;
      const doc = await CMancerLoader.getFullDocument(entry);
      const source = (doc.flags?.plutonium?.source ?? "PHB").toUpperCase();
      let json = null, data = null;
      try { ({ entry: json, data } = (await CharacterMancerLevelUpApp._fetchClassJson(doc.name, source)) ?? {}); }
      catch(e) {}
      const den = doc.system?.hd?.denomination ?? doc.system?.hitDice;
      this._wiz.newClass = {
        entry, doc, json, data,
        name: doc.name, source,
        die: parseInt(String(den ?? "").replace(/^d/i, "")) || 8,
        targetLevel: 1,
        pickLevel: CharacterMancerLevelUpApp._pickLevelOf(json),
        subclassPick: null,
        prereq: this._mcPrereq(json, doc.name)
      };
      await this._loadSrd(this._wiz.newClass);
      this._wiz.mcSkillPick = "";
      await this.render();
    });

    html.querySelector("[data-action='removeNewClass']")?.addEventListener("click", async () => {
      this._wiz.newClass = null;
      this._wiz.mcSkillPick = "";
      await this.render();
    });

    // Subclass picks (existing classes + the new class)
    html.querySelectorAll("[data-subclass-for]").forEach(sel =>
      sel.addEventListener("change", async ev => {
        const forKey = ev.target.dataset.subclassFor;
        const holder = forKey === "new" ? this._wiz.newClass : this._wiz.classes[parseInt(forKey)];
        if (!holder) return;
        const id = ev.target.value;
        if (!id) { holder.subclassPick = null; await this.render(); return; }
        const opts = await this._subclassOptions(holder.name, holder.source);
        const entry = opts.find(s => s._id === id);
        if (!entry) return;
        const doc = await CMancerLoader.getFullDocument(entry);
        holder.subclassPick = { entry, doc };
        await this._loadSrd(holder);
        await this.render();
      })
    );
  }

  _listenChoices(html) {
    html.querySelectorAll("[data-asi-mode]").forEach(radio =>
      radio.addEventListener("change", ev => {
        const key = ev.target.dataset.asiMode;
        const a = this._wiz.asi[key] ?? (this._wiz.asi[key] = {});
        a.mode = ev.target.value;
        this.render();
      })
    );
    html.querySelectorAll("[data-asi-pick]").forEach(sel =>
      sel.addEventListener("change", ev => {
        const key = ev.target.dataset.asiPick;
        const slot = parseInt(ev.target.dataset.asiSlot);
        const a = this._wiz.asi[key] ?? (this._wiz.asi[key] = { mode: "asi" });
        a.picks = a.picks ?? [null, null];
        a.picks[slot] = ev.target.value || null;
        this.render(); // HP preview may change (CON)
      })
    );
    html.querySelectorAll("[data-asi-feat]").forEach(sel =>
      sel.addEventListener("change", async ev => {
        const key = ev.target.dataset.asiFeat;
        const a = this._wiz.asi[key] ?? (this._wiz.asi[key] = { mode: "feat" });
        a.featId = ev.target.value || "";
        a.featEntry = this._lists.featsList?.find(f => f._id === a.featId) ?? null;
        a.featDoc = a.featEntry ? await CMancerLoader.getFullDocument(a.featEntry) : null;
        this.render();
      })
    );
    html.querySelector("[name='mcSkill']")?.addEventListener("change", ev => {
      this._wiz.mcSkillPick = ev.target.value || "";
    });
    html.querySelector("[name='pactPick']")?.addEventListener("change", ev => {
      this._wiz.pactPick = ev.target.value || "";
      // Clearing pact may invalidate invocation picks that required it
      this.render();
    });
    html.querySelectorAll("[data-invocation-uid]").forEach(cb =>
      cb.addEventListener("change", async ev => {
        const uid = ev.target.dataset.invocationUid;
        const inv = await this._ctxInvocations();
        const need = inv?.need ?? 0;
        let picks = [...(this._wiz.invocationPicks ?? [])];
        if (ev.target.checked) {
          if (picks.length >= need) {
            ev.target.checked = false;
            ui.notifications.warn(`Only ${need} Eldritch Invocation${need === 1 ? "" : "s"} to choose at these levels.`);
            return;
          }
          if (!picks.includes(uid)) picks.push(uid);
        } else {
          picks = picks.filter(u => u !== uid);
        }
        this._wiz.invocationPicks = picks;
        // Re-render so pact-of-the-X as an invocation unlocks gated rows
        this.render();
      })
    );
    html.querySelectorAll("[data-metamagic-uid]").forEach(cb =>
      cb.addEventListener("change", async ev => {
        const uid = ev.target.dataset.metamagicUid;
        const mm = await this._ctxMetamagic();
        const need = mm?.need ?? 0;
        let picks = [...(this._wiz.metamagicPicks ?? [])];
        if (ev.target.checked) {
          if (picks.length >= need) {
            ev.target.checked = false;
            ui.notifications.warn(`Only ${need} Metamagic option${need === 1 ? "" : "s"} to choose at these levels.`);
            return;
          }
          if (!picks.includes(uid)) picks.push(uid);
        } else {
          picks = picks.filter(u => u !== uid);
        }
        this._wiz.metamagicPicks = picks;
        this.render();
      })
    );
  }

  _listenSpells(html) {
    html.querySelectorAll("[data-spell-id]").forEach(cb =>
      cb.addEventListener("change", ev => {
        const id = ev.target.dataset.spellId;
        let entry = null;
        for (const [k, v] of Object.entries(this._lists)) {
          if (k.startsWith("spells::")) entry = entry ?? v.find(s => s._id === id);
        }
        if (!entry) return;
        if (ev.target.checked) {
          // HARD CAP per class section: cantrips vs leveled spells count against
          // the class-table deltas when known (user request 2026-07-03).
          const secEl = ev.target.closest("[data-sec]");
          const caps = this._spellCaps?.[secEl?.dataset.sec];
          if (secEl && caps) {
            const isCantrip = Number(ev.target.dataset.lvl ?? "1") === 0;
            const cap = isCantrip ? caps.cantrips : caps.spells;
            if (cap != null) {
              const have = [...secEl.querySelectorAll("[data-spell-id]:checked")]
                .filter(b => (Number(b.dataset.lvl ?? "1") === 0) === isCantrip).length;
              if (have > cap) {
                ev.target.checked = false;
                ui.notifications.warn(cap === 0
                  ? `${secEl.dataset.sec} gains no new ${isCantrip ? "cantrips" : "spells"} at these levels.`
                  : `Only ${cap} new ${isCantrip ? "cantrip" : "spell"}${cap === 1 ? "" : "s"} for ${secEl.dataset.sec} at these levels. Deselect one first.`);
                return;
              }
            }
          }
          if (!this._wiz.spells.find(s => s.entry._id === id)) this._wiz.spells.push({ entry });
        } else {
          this._wiz.spells = this._wiz.spells.filter(s => s.entry._id !== id);
        }
      })
    );
  }

  _listenReplace(html) {
    html.querySelectorAll("[data-replace-remove]").forEach(sel =>
      sel.addEventListener("change", ev => {
        const idx = Number(ev.target.dataset.replaceRemove);
        const removeId = ev.target.value || "";
        while (this._wiz.replacements.length <= idx) this._wiz.replacements.push({ removeId: "", addEntry: null });
        this._wiz.replacements[idx] = { removeId, addEntry: null };
        // Compact trailing empty slots later on finish; keep array length = cap via re-render
        this.render();
      })
    );
    html.querySelectorAll("[data-replace-add]").forEach(radio =>
      radio.addEventListener("change", ev => {
        if (!ev.target.checked) return;
        const idx = Number(ev.target.dataset.replaceAdd);
        const id = ev.target.dataset.spellId;
        let entry = null;
        for (const [k, v] of Object.entries(this._lists)) {
          if (k.startsWith("spells::")) entry = entry ?? v.find(s => s._id === id);
        }
        while (this._wiz.replacements.length <= idx) this._wiz.replacements.push({ removeId: "", addEntry: null });
        const cur = this._wiz.replacements[idx] ?? { removeId: "", addEntry: null };
        this._wiz.replacements[idx] = { removeId: cur.removeId, addEntry: entry };
        this.render();
      })
    );
  }

  // ── Finish (headless, like the creation wizard) ───────────────────────────

  /** dnd5e redirects class-item level changes into its AdvancementManager dialog
   *  chain when advancements are enabled; the wizard already granted everything
   *  itself, so briefly disable them for the update batch (world setting, restored
   *  in finally). Safe no-op if the setting id ever changes. */
  async _withAdvancementsDisabled(fn) {
    let prev = null, had = false;
    try {
      prev = game.settings.get("dnd5e", "disableAdvancements");
      had = true;
      if (!prev) await game.settings.set("dnd5e", "disableAdvancements", true);
    } catch(e) { /* setting unknown -- proceed without the guard */ }
    try { return await fn(); }
    finally {
      if (had && !prev) {
        try { await game.settings.set("dnd5e", "disableAdvancements", false); } catch(e) {}
      }
    }
  }

  /** Phase 2 of the finish: grant the gained class/subclass features as linked dnd5e
   *  features (uses, actions, effects), improve existing ones for repeated rows, file ASI
   *  feats under their class, and link loose features left by pre-fix builds.
   *  `before` = actor item ids prior to phase 1; asiFeats = [{ key, name }]. */
  async _grantLevelFeatures(actor, before, asiFeats) {
    const fresh = actor.items.filter(i => !before.has(i.id));
    const newSub = pick => pick?.doc
      ? fresh.find(i => i.type === "subclass" && i.name === pick.doc.name) ?? null : null;
    const session = new CMancerFeatureSession(actor);
    try {
      const plan = [];
      for (const c of this._wiz.classes) {
        if (c.targetLevel <= c.currentLevel) continue;
        plan.push({ c, item: c.item, from: c.currentLevel,
                    sub: c.subclassItem ?? newSub(c.subclassPick), subFrom: c.subclassPick ? 0 : c.currentLevel });
      }
      const nc = this._wiz.newClass;
      if (nc?.doc) {
        const item = fresh.find(i => i.type === "class" && i.name === nc.doc.name) ?? null;
        if (item) plan.push({ c: nc, item, from: 0, sub: newSub(nc.subclassPick), subFrom: 0 });
      }
      for (const { c, item, from, sub, subFrom } of plan) {
        const flags = sub?.flags?.["character-mancer"];
        await session.addClassRange({
          cls: { item, name: c.name, source: c.source, blob: c.data },
          from, to: c.targetLevel,
          sub: (sub && flags) ? { item: sub, flags, from: subFrom } : null
        });
      }
      // ASI feats sit under the class that granted them (dnd5e's ASI advancement does too)
      for (const { key, name } of asiFeats) {
        const [clsName, lvl] = String(key).split("::");
        const feat = fresh.find(i => i.type === "feat" && i.name === name &&
                                     !session.links.some(l => l.item.id === i.id));
        const owner = actor.items.find(i => i.type === "class" && i.name === clsName);
        if (feat && owner) session.link(feat, owner, "class", parseInt(lvl) || 1);
      }
      // Characters built before this fix: their features were never linked (all in
      // "Other Features") — link them now, adding uses/actions where they had none.
      await session.adoptLegacy();
      const res = await session.commit();
      console.log(`character-mancer | level-up features: ${res.created} created, ${res.improved} improved, ${res.linked} linked`);
    } catch (e) {
      console.error("character-mancer | level-up feature grant failed:", e);
      ui.notifications.warn("Character Mancer: some features could not be added — see the console (F12) for details.");
    }

    // Eldritch Invocations + Pact Boon (optional feature catalog)
    await this._grantOptionalPicks(actor);
  }

  async _grantOptionalPicks(actor) {
    const OF = CMancerOptionalFeatures;
    if (typeof OF?.byType !== "function") return;
    OF.clearCache?.();
    const batches = [
      {
        ownerRe: /^warlock$/i,
        plan: this._warlockPlan(),
        picks: [...(this._wiz.invocationPicks ?? []), ...(this._wiz.pactPick ? [this._wiz.pactPick] : [])],
        types: ["EI", "PB"],
        label: "Warlock"
      },
      {
        ownerRe: /^sorcerer$/i,
        plan: this._sorcererPlan(),
        picks: [...(this._wiz.metamagicPicks ?? [])],
        types: ["MM"],
        label: "Sorcerer"
      }
    ];
    for (const batch of batches) {
      if (!batch.picks.length) continue;
      const owner = actor.items.find(i => i.type === "class" && batch.ownerRe.test(i.name));
      const level = batch.plan?.targetLevel ?? owner?.system?.levels ?? 1;
      const catalog = [];
      for (const t of batch.types) catalog.push(...(await OF.byType(t)));
      const byUid = new Map(catalog.map(f => [OF.uid(f), f]));
      const toCreate = [];
      for (const uid of batch.picks) {
        const f = byUid.get(uid);
        if (!f) continue;
        if (actor.items.some(i => i.name === f.name && i.type === "feat")) continue;
        toCreate.push(OF.toFeatData(f, { requirements: `${batch.label} ${level}`, level }));
      }
      if (!toCreate.length) continue;
      try {
        const created = await actor.createEmbeddedDocuments("Item", toCreate);
        if (owner && typeof CMancerFeatureSession === "function") {
          const session = new CMancerFeatureSession(actor);
          for (const item of created) session.link(item, owner, "class", level);
          await session.commit();
        }
        console.log(`character-mancer | ${batch.label} optional features granted: ${created.length}`);
      } catch (e) {
        console.error(`character-mancer | ${batch.label} optional feature grant failed:`, e);
      }
    }
  }

  // borrow the creation wizard's helpers these paths depend on
  _strip5eTags(s) { return CharacterMancerApp.prototype._strip5eTags.call(this, s); }
  _renderEntriesHTML(entries) { return CharacterMancerApp.prototype._renderEntriesHTML.call(this, entries); }
  _embedItem(actor, itemObj) { return CharacterMancerApp.prototype._embedItem.call(this, actor, itemObj); }

  async _finish() {
    // Re-entrancy guard: a doubled click (or stray input replaying the button)
    // must never commit the same level range twice.
    if (this._finishing) return;
    this._finishing = true;
    try {
      await this._finishInner();
    } finally {
      this._finishing = false;
    }
  }

  async _finishInner() {
    const review = this._ctxReview();
    const inv = await this._ctxInvocations();
    if (inv && (this._wiz.invocationPicks?.length ?? 0) < inv.need) {
      review.warnings.push({
        msg: `Warlock: pick ${inv.need} Eldritch Invocation${inv.need === 1 ? "" : "s"} (${this._wiz.invocationPicks?.length ?? 0} selected)`,
        idx: 1, stepLabel: "CHOICES"
      });
    }
    const mm = await this._ctxMetamagic();
    if (mm && (this._wiz.metamagicPicks?.length ?? 0) < mm.need) {
      review.warnings.push({
        msg: `Sorcerer: pick ${mm.need} Metamagic option${mm.need === 1 ? "" : "s"} (${this._wiz.metamagicPicks?.length ?? 0} selected)`,
        idx: 1, stepLabel: "CHOICES"
      });
    }
    const pact = await this._ctxPactBoon();
    if (pact && !this._wiz.pactPick) {
      review.warnings.push({ msg: "Warlock: choose a Pact Boon", idx: 1, stepLabel: "CHOICES" });
    }
    if (review.warnings.length) {
      const proceed = await foundry.applications.api.DialogV2.confirm({
        window: { title: "Incomplete Level Up" },
        content: `<p>This level up is incomplete:</p><ul>${review.warnings.map(w => `<li>${w.msg}</li>`).join("")}</ul><p>Finish anyway?</p>`,
        yes: { label: "Finish Anyway" }, no: { label: "Go Back" }
      });
      if (!proceed) return;
    }
    if (this._totalTarget() === this._totalCurrent()) {
      ui.notifications.warn("No levels were added.");
      return;
    }

    const actor = this.actor;
    const nc = this._wiz.newClass;
    ui.notifications.info(`Leveling up ${actor.name}…`);
    const t0 = performance.now();

    // 1. HP delta (before the ASI writes change the actor's CON). "roll" mode
    //    rolls the real dice HERE — the step previews only showed the average.
    const oldMod = this._conMod(false);
    const newMod = this._conMod(true);
    let hpDelta;
    let hpRolls = null;
    if (this._wiz.hpMode === "roll") {
      // Use the dice already rolled in the wizard's per-level list; anything
      // left unrolled is rolled now (marked "auto" in the chat report).
      hpRolls = [];
      for (const row of this._hpRollRows()) {
        let value = row.roll;
        let auto = false;
        if (value == null) {
          value = (await new Roll(`1d${row.die}`).evaluate()).total;
          auto = true;
        }
        hpRolls.push({ name: row.className, level: row.level, die: row.die, roll: value, auto });
      }
      hpDelta = hpRolls.reduce((s, r) => s + Math.max(1, r.roll + newMod), 0)
              + (newMod - oldMod) * this._totalCurrent();
    } else {
      hpDelta = this._hpDelta();
    }
    const asiBonuses = this._asiBonuses();
    const abilityUpdates = {};
    for (const [k, v] of Object.entries(asiBonuses)) {
      if (!v) continue;
      const cur = actor.system?.abilities?.[k]?.value ?? 10;
      abilityUpdates[`system.abilities.${k}.value`] = Math.min(20, cur + v);
    }
    if (Object.keys(abilityUpdates).length) await actor.update(abilityUpdates);

    // 2. Build every item to create. Features are NOT in this batch: they are granted in
    //    phase 2 (_grantLevelFeatures) once the new class/subclass items have ids.
    const items = [];
    // 2a. New class item (multiclass) at its target level
    if (nc?.doc) {
      const obj = nc.doc.toObject();
      if (obj.system) obj.system.levels = nc.targetLevel;
      items.push(obj);
      if (nc.subclassPick?.doc) items.push(nc.subclassPick.doc.toObject());
    }
    // 2b. Newly picked subclasses for existing classes
    for (const c of this._wiz.classes) {
      if (c.subclassPick?.doc) items.push(c.subclassPick.doc.toObject());
    }
    // 2c. ASI feat picks
    const asiFeats = [];
    for (const [key, a] of Object.entries(this._wiz.asi)) {
      if (a.mode !== "feat" || !a.featDoc) continue;
      items.push(a.featDoc.toObject());
      asiFeats.push({ key, name: a.featDoc.name });
    }
    // 2d. Spell picks (prepared, ready to cast). Unconditional setProperty:
    // toObject() returns _source data, which on imported 24PHB spells carries no
    // preparation block at all (schema fills it on prepare) -- a guarded write
    // silently skipped those (Cure Wounds landed unprepared, found 2026-07-02).
    for (const { entry } of this._wiz.spells) {
      const doc = await CMancerLoader.getFullDocument(entry);
      if (!doc) continue;
      const obj = doc.toObject();
      foundry.utils.setProperty(obj, "system.preparation.prepared", true);
      items.push(obj);
    }
    // Plutonium's preCreateItem escape hatch (harmless when Plutonium is inactive)
    for (const obj of items) {
      if (obj.flags?.plutonium) obj.flags.plutonium.isDirectImport = true;
    }

    // 3. Level updates + creates with dnd5e's advancement automation paused, then the
    //    features (linked to their class/subclass, with uses/actions; repeated rows
    //    improve the existing feature instead of duplicating it)
    const before = new Set(actor.items.map(i => i.id));
    await this._withAdvancementsDisabled(async () => {
      for (const c of this._wiz.classes) {
        if (c.targetLevel > c.currentLevel) {
          await c.item.update({ "system.levels": c.targetLevel });
        }
      }
      if (items.length) {
        await CharacterMancerApp.prototype._createItemsHeadless.call(this, actor, items);
      }
      await this._grantLevelFeatures(actor, before, asiFeats);
    });

    // 4. Multiclass proficiencies (armor/weapons + the skill pick; saves/skills/
    //    equipment deliberately NOT granted -- multiclass rules, verified on Roll20)
    if (nc) await this._applyMulticlassProfs(actor, nc);

    // 4b. Spell replacements: remove outgoing + add same-level replacements
    const reps = (this._wiz.replacements ?? []).filter(r => r.removeId && r.addEntry);
    if (reps.length) {
      const removeIds = reps.map(r => r.removeId).filter(id => actor.items.get(id));
      if (removeIds.length) {
        try { await actor.deleteEmbeddedDocuments("Item", removeIds); }
        catch(e) { console.warn("character-mancer | spell replace removal failed:", e); }
      }
      const addItems = [];
      for (const r of reps) {
        const doc = await CMancerLoader.getFullDocument(r.addEntry);
        if (!doc) continue;
        const obj = doc.toObject();
        foundry.utils.setProperty(obj, "system.preparation.prepared", true);
        if (obj.flags?.plutonium) obj.flags.plutonium.isDirectImport = true;
        addItems.push(obj);
      }
      if (addItems.length) {
        try { await CharacterMancerApp.prototype._createItemsHeadless.call(this, actor, addItems); }
        catch(e) { console.warn("character-mancer | spell replace add failed:", e); }
      }
    }

    // 5. HP (fixed average per added level + retroactive CON adjustment)
    if (hpDelta !== 0) {
      const hp = actor.system?.attributes?.hp ?? {};
      await actor.update({
        "system.attributes.hp.max":   (hp.max ?? 0) + hpDelta,
        "system.attributes.hp.value": Math.max(1, (hp.value ?? 0) + hpDelta)
      });
    }

    // 6. Report rolled HP so the dice are on the record
    if (hpRolls?.length) {
      const gmIds = ChatMessage.getWhisperRecipients("GM").map(u => u.id);
      ChatMessage.create({
        content: `<b>${actor.name} — level-up HP rolls</b> (CON ${newMod >= 0 ? "+" : ""}${newMod} each, min 1):<br>`
          + hpRolls.map(r => `${r.name} ${r.level} — d${r.die}: <b>${r.roll}</b>${r.auto ? " (auto)" : ""} → ${Math.max(1, r.roll + newMod)} HP`).join("<br>")
          + `<br>Total HP gained: <b>${hpDelta}</b>`,
        whisper: [...new Set([game.user.id, ...gmIds])]
      });
    }

    const ms = Math.round(performance.now() - t0);
    console.log(`character-mancer | level up applied in ${ms}ms`);
    ui.notifications.info(`${actor.name} is now level ${this._totalTarget()}!`);
    this.close();
    actor.sheet?.render(true);
  }

  async _applyMulticlassProfs(actor, nc) {
    const pg = nc.json?.multiclassing?.proficienciesGained;
    const updates = {};
    if (pg) {
      const armor = new Set(actor.system.traits?.armorProf?.value ?? []);
      const weap  = new Set(actor.system.traits?.weaponProf?.value ?? []);
      let armorChanged = false, weapChanged = false;
      for (const a of (pg.armor ?? [])) {
        const key = CharacterMancerLevelUpApp.MC_ARMOR_MAP[
          (typeof a === "string" ? a : a?.proficiency ?? "").toLowerCase()];
        if (key && !armor.has(key)) { armor.add(key); armorChanged = true; }
      }
      for (const w of (pg.weapons ?? [])) {
        const key = CharacterMancerLevelUpApp.MC_WEAPON_MAP[
          (typeof w === "string" ? w : w?.proficiency ?? "").toLowerCase()];
        if (key && !weap.has(key)) { weap.add(key); weapChanged = true; }
      }
      if (armorChanged) updates["system.traits.armorProf.value"] = [...armor];
      if (weapChanged)  updates["system.traits.weaponProf.value"] = [...weap];
      if (pg.tools?.length) console.log(`character-mancer | multiclass tool proficiencies not auto-applied: ${pg.tools.join(", ")}`);
    }
    if (this._wiz.mcSkillPick) updates[`system.skills.${this._wiz.mcSkillPick}.value`] = 1;
    if (Object.keys(updates).length) {
      try { await actor.update(updates); }
      catch(e) { console.warn("character-mancer | multiclass proficiency update failed:", e); }
    }
  }
}

globalThis.CharacterMancerLevelUpApp = CharacterMancerLevelUpApp;
