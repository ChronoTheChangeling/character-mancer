/**
 * Optional feature catalogs (Eldritch Invocations, Pact Boons, …) from bundled
 * 5etools data. Used by Character Mancer level-up / creation choosers.
 *
 * Progression (X known at class level) comes from class.optionalfeatureProgression.
 * Per-option gates come from each row's `prerequisite` (level, pact, spell,
 * other optionalfeature). The 5etools EI corpus has no patron/subclass gates —
 * pact is the main non-level restriction.
 */
class CMancerOptionalFeatures {

  static MODULE_ID = "character-mancer";
  static _cache = null;

  static async _load() {
    if (this._cache) return this._cache;
    const bases = [
      `modules/${this.MODULE_ID}/data/optionalfeatures-ei.json`,
      "modules/plutonium/data/optionalfeatures.json"
    ];
    for (const url of bases) {
      try {
        const r = await fetch(url);
        if (!r.ok) continue;
        const j = await r.json();
        this._cache = Array.isArray(j?.optionalfeature) ? j.optionalfeature : [];
        return this._cache;
      } catch (e) { /* try next */ }
    }
    this._cache = [];
    return this._cache;
  }

  static async byType(featureType, { sources = null } = {}) {
    const all = await this._load();
    const want = String(featureType).toUpperCase();
    const srcOk = !sources?.length ? null : new Set(sources.map(s => String(s).toUpperCase()));
    return all.filter(f => {
      const types = Array.isArray(f.featureType) ? f.featureType : [f.featureType];
      if (!types.some(t => String(t).toUpperCase() === want)) return false;
      if (srcOk && !srcOk.has(String(f.source ?? "").toUpperCase())) return false;
      return true;
    });
  }

  /** Invocations Known at a 1-based class level from optionalfeatureProgression. */
  static knownAt(classBlob, featureName, level) {
    const prog = (classBlob?.optionalfeatureProgression ?? [])
      .find(p => String(p.name).toLowerCase() === String(featureName).toLowerCase());
    if (!prog) return 0;
    const p = prog.progression;
    if (Array.isArray(p)) return Number(p[Math.max(0, Math.min(level, p.length) - 1)] ?? 0) || 0;
    if (p && typeof p === "object") {
      let best = 0;
      for (const [lvl, n] of Object.entries(p)) {
        if (Number(lvl) <= level) best = Math.max(best, Number(n) || 0);
      }
      return best;
    }
    return 0;
  }

  static uid(f) {
    return `${String(f.name).toLowerCase()}|${String(f.source ?? "").toLowerCase()}`;
  }

  /** Normalize pact labels: "Tome" / "Pact of the Tome" / "pact of the tome|xphb". */
  static _pactKey(v) {
    let s = String(v ?? "").toLowerCase().split("|")[0].trim();
    s = s.replace(/^pact of the\s+/, "").replace(/^pact\s+/, "");
    return s;
  }

  /** Drop cached catalog (after deploying a new optionalfeatures JSON). */
  static clearCache() { this._cache = null; }

  /**
   * ctx: { classLevel | warlockLevel, pact, spells, knownOptional }
   */
  static qualifies(feature, ctx = {}) {
    const prereqs = feature.prerequisite;
    if (!prereqs?.length) return { ok: true, reasons: [] };
    const reasons = [];
    const classLevel = ctx.classLevel ?? ctx.warlockLevel ?? 0;
    // AND across the array entries (5etools style: one object can combine level+pact)
    for (const p of prereqs) {
      if (p.level?.level != null) {
        const need = Number(p.level.level);
        const clsName = p.level.class?.name || "Class";
        if (classLevel < need) reasons.push(`${clsName} ${need}+`);
      }
      if (p.pact) {
        const need = this._pactKey(p.pact);
        const have = this._pactKey(ctx.pact);
        if (!have || have !== need) reasons.push(`Pact of the ${p.pact}`);
      }
      if (p.spell?.length) {
        const spells = ctx.spells ?? new Set();
        const ok = p.spell.some(sp => {
          if (typeof sp === "string") {
            const name = sp.replace(/#.*/, "").toLowerCase();
            return [...spells].some(s => s.includes(name) || name.includes(s));
          }
          // choose: any warlock damage cantrip — treat as soft gate (ok if any cantrip)
          if (sp && typeof sp === "object" && sp.choose) {
            return [...spells].length > 0 || !!ctx.anyWarlockCantrip;
          }
          return false;
        });
        if (!ok) {
          const label = p.spell.map(sp => typeof sp === "string" ? sp.replace(/#.*/, "") : (sp.entrySummary || "required spell")).join(" / ");
          reasons.push(label);
        }
      }
      if (p.optionalfeature?.length) {
        const known = ctx.knownOptional ?? new Set();
        const ok = p.optionalfeature.some(ref => {
          const [name, src] = String(ref).toLowerCase().split("|");
          if (known.has(`${name}|${src || ""}`)) return true;
          if ([...known].some(k => k.startsWith(`${name}|`))) return true;
          // Pact-as-optionalfeature (2024): "pact of the blade|xphb"
          if (name.startsWith("pact of the ") && this._pactKey(name) === this._pactKey(ctx.pact)) return true;
          return false;
        });
        if (!ok) reasons.push(p.optionalfeature.map(r => String(r).split("|")[0]).join(" / "));
      }
    }
    return { ok: reasons.length === 0, reasons };
  }

  static filterEligible(list, ctx) {
    return list.map(f => {
      const q = this.qualifies(f, ctx);
      return {
        ...f,
        uid: this.uid(f),
        eligible: q.ok,
        lockedReasons: q.reasons,
        levelReq: (f.prerequisite || []).map(p => p.level?.level).find(n => n != null) ?? null,
        pactReq: (f.prerequisite || []).map(p => p.pact).find(Boolean) ?? null
      };
    }).sort((a, b) => {
      if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
      return a.name.localeCompare(b.name) || String(a.source).localeCompare(String(b.source));
    });
  }

  /** HTML description from 5etools entries (reuses FeatureBuilder renderer when present). */
  static descriptionHTML(feature) {
    if (typeof CMancerFeatures?.renderEntries === "function") {
      return CMancerFeatures.renderEntries(feature.entries ?? []);
    }
    const bits = (feature.entries ?? []).map(e => typeof e === "string" ? e : (e?.entries ? "" : JSON.stringify(e)));
    return `<p>${bits.filter(Boolean).join("</p><p>")}</p>`;
  }

  /** Build a feat item payload for a chosen optional feature. */
  static toFeatData(feature, { requirements = "", level = 1 } = {}) {
    const ftype = Array.isArray(feature.featureType) ? feature.featureType[0] : feature.featureType;
    const subtype = String(ftype).toUpperCase() === "MM" ? "metamagic"
      : String(ftype).toUpperCase() === "EI" ? "" : "";
    return {
      name: feature.name,
      type: "feat",
      system: {
        description: { value: this.descriptionHTML(feature) },
        type: { value: "class", subtype },
        requirements: requirements || `Warlock ${level}`,
        source: { book: feature.source ?? "", page: String(feature.page ?? "") }
      },
      flags: {
        [this.MODULE_ID]: {
          optionalFeature: {
            type: ftype,
            uid: this.uid(feature),
            source: feature.source ?? ""
          }
        }
      }
    };
  }
}

// Global for classic script load order
window.CMancerOptionalFeatures = CMancerOptionalFeatures;
