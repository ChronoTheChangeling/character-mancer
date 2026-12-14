/**
 * Character Mancer — entry point
 */

// The Foundry SERVER only re-reads module.json at app start: after an in-place update that
// adds a script, a plain reload serves the new app code without FeatureBuilder.js. Load it
// directly in that window so the wizards never run half-updated.
if (!globalThis.CMancerFeatures) {
  const s = document.createElement("script");
  s.src = "modules/character-mancer/scripts/data/FeatureBuilder.js";
  document.head.append(s);
}
if (!globalThis.CMancerOptionalFeatures) {
  const s = document.createElement("script");
  s.src = "modules/character-mancer/scripts/data/OptionalFeatures.js";
  document.head.append(s);
}
Hooks.once("init", () => {
  console.log("character-mancer | Initializing");

  // ── GM Restriction Settings (hidden — managed by CharacterMancerSettings dialog) ──
  game.settings.register("character-mancer", "rulesetYear", {
    scope: "world", config: false, type: String, default: "any",
    onChange: () => CMancerLoader.clearCache()
  });
  game.settings.register("character-mancer", "allowedSources", {
    scope: "world", config: false, type: String, default: "",
    onChange: () => CMancerLoader.clearCache()
  });
  // Comma-separated pack IDs the GM has hidden from the wizards (Configure Sources).
  // Replaces the per-player chip filters that used to live on the wizard start step.
  game.settings.register("character-mancer", "disabledPacks", {
    scope: "world", config: false, type: String, default: "",
    onChange: () => CMancerLoader.clearCache()
  });
  game.settings.register("character-mancer", "changelogSeen", {
    scope: "client", config: false, type: String, default: ""
  });

  // ── Token defaults (GM presets applied to Mancer-built prototype tokens at FINISH) ──
  game.settings.register("character-mancer", "tokenBarMode", {
    name: "Token bars: visibility",
    hint: "When the two resource bars show on Mancer-made tokens — same options as Token Config → Resources.",
    scope: "world", config: true, type: String, default: "40",
    choices: {
      "0":  "Never displayed",
      "10": "When controlled",
      "20": "Hovered by owner",
      "30": "Hovered by anyone",
      "40": "Always for owner",
      "50": "Always for everyone"
    }
  });
  game.settings.register("character-mancer", "tokenBar1", {
    name: "Token bars: Bar 1 attribute",
    hint: "Resource tracked by the first bar. The list fills with every bar-trackable attribute once the world loads.",
    scope: "world", config: true, type: String, default: "attributes.hp",
    choices: { "": "— none —", "attributes.hp": "attributes.hp" } // expanded at ready
  });
  game.settings.register("character-mancer", "tokenBar2", {
    name: "Token bars: Bar 2 attribute",
    hint: "Resource tracked by the second bar (— none — hides it).",
    scope: "world", config: true, type: String, default: "",
    choices: { "": "— none —", "attributes.hp": "attributes.hp" } // expanded at ready
  });
  game.settings.register("character-mancer", "tokenVisionEnabled", {
    name: "Token vision: enable sight",
    hint: "Give Mancer-made tokens vision from the character sheet — darkvision sets the token's vision mode and range. (Blindsight/tremorsense/truesight aren't applied yet: dnd5e 5.3 discards those on prototype tokens.)",
    scope: "world", config: true, type: Boolean, default: true
  });
  game.settings.register("character-mancer", "tokenVisionAngle", {
    name: "Token vision: angle",
    hint: "Field of view for Mancer-made tokens — full circle, or a forward-facing cone.",
    scope: "world", config: true, type: String, default: "360",
    choices: { "360": "360° (all around)", "180": "180° half-circle", "90": "90° cone", "60": "60° narrow cone" }
  });
  game.settings.register("character-mancer", "tokenVisionRange", {
    name: "Token vision: base range (ft)",
    hint: "Sight range in darkness for characters with NO special senses (0 = they see only lit areas). Characters with darkvision etc. use their sheet's own range instead.",
    scope: "world", config: true, type: Number, default: 0
  });

  // ── Token border defaults (Token-Stamp-style ring baked onto Mancer tokens) ──
  // The player can override style/colour/thickness per character on the Token step;
  // these are the table-wide starting values. Borders are baked into the uploaded
  // token PNG; players without upload permission fall back to Foundry's Dynamic Ring
  // (tinted with the chosen colour where possible).
  game.settings.register("character-mancer", "tokenBorderStyle", {
    name: "Token border: default style",
    hint: "Starting border for Mancer-made tokens. Players can change it per character on the Token step.",
    scope: "world", config: true, type: String, default: "plain",
    choices: {
      none:      "None (no border)",
      plain:     "Plain ring",
      bold:      "Bold ring",
      double:    "Double ring",
      dashed:    "Dashed ring",
      metal:     "Beveled metal",
      gems:      "Gem accents",
      glow:      "Soft glow",
      ornate:    "Ornate 5e frame (RollAdvantage)",
      spikes:    "Spikes (RollAdvantage)",
      sunburst:  "Sunburst (RollAdvantage)",
      filigree:  "Filigree (RollAdvantage)",
      filigree2: "Filigree 2 (RollAdvantage)",
      scroll:    "Scroll (RollAdvantage)",
      interlace: "Interlace (RollAdvantage)",
      clouds:    "Clouds (RollAdvantage)",
      waves:     "Waves (RollAdvantage)",
      faceted:   "Faceted (RollAdvantage)",
      arrow:     "Arrow / facing (RollAdvantage)"
    }
  });
  game.settings.register("character-mancer", "tokenBorderColor", {
    name: "Token border: default colour",
    hint: "Hex colour for the default border (e.g. #111111 black, #d4af37 gold, #c0c0c0 silver). Players can recolour per character.",
    scope: "world", config: true, type: String, default: "#111111"
  });
  game.settings.register("character-mancer", "tokenBorderThickness", {
    name: "Token border: default thickness",
    hint: "Ring thickness in pixels at the token's native 400px export size (2–36). Scales with the token.",
    scope: "world", config: true, type: Number, default: 8,
    range: { min: 2, max: 36, step: 1 }
  });
  game.settings.register("character-mancer", "tokenBorderOpacity", {
    name: "Token border: default opacity",
    hint: "Border opacity, 0–1 (1 = solid). Players can change it per character on the Token step.",
    scope: "world", config: true, type: Number, default: 1,
    range: { min: 0, max: 1, step: 0.05 }
  });

  // ── Settings menu button (opens CharacterMancerSettings dialog) ──────────
  game.settings.registerMenu("character-mancer", "sourceConfig", {
    name: "Source Restrictions",
    label: "Configure Sources",
    hint: "Choose the ruleset year, allowed source books, and which compendium packs feed the wizards.",
    icon: "fas fa-book-open",
    type: CharacterMancerSettings,
    restricted: true
  });

  // ── Handlebars Helpers ───────────────────────────────────────────────────
  Handlebars.registerHelper("cmEq",       (a, b)    => a === b);
  Handlebars.registerHelper("cmLt",       (a, b)    => a < b);
  Handlebars.registerHelper("cmGte",      (a, b)    => a >= b);
  Handlebars.registerHelper("cmAdd",      (a, b)    => (Number(a) || 0) + (Number(b) || 0));
  Handlebars.registerHelper("cmIncludes", (arr, val) => Array.isArray(arr) && arr.includes(val));
  Handlebars.registerHelper("cmSign",     v         => v >= 0 ? `+${v}` : `${v}`);
  Handlebars.registerHelper("cmOr",       (a, b)    => a || b);
  Handlebars.registerHelper("cmUpper",    s         => (s ?? "").toUpperCase());
});

// ── Changelog popup (shows once per version, per user) ───────────────────────

const CM_CHANGELOG_HTML = `
<div style="max-height:420px;overflow-y:auto;padding-right:6px;">
  <h2 style="margin-top:0;">Character Mancer</h2>
  <p><em>A Roll20-style character creation &amp; level-up wizard for dnd5e.</em></p>

  <h3>v1.17.0 — September 27, 2026</h3>
  <ul>
    <li><b>Features land in the right place.</b> Class, subclass, species and background
        features now appear under their own section on the sheet (e.g. "Barbarian
        Features") instead of all piling into "Other Features".</li>
    <li><b>Features come with their resources.</b> Rage, Second Wind, Channel Divinity,
        Ki / Focus, Bardic Inspiration, Wild Shape, Lay on Hands, Sorcery Points, Breath
        Weapon and friends now have their limited uses, recovery and usable actions/effects
        (from the dnd5e SRD compendiums and the bundled 5etools data), and they scale as
        you level.</li>
    <li><b>Level ups edit existing features.</b> A repeated feature (Channel Divinity at
        6, Indomitable at 13, Brutal Critical (2 dice), …) now upgrades the feature you
        already have instead of adding a duplicate card. Ability Score Improvement rows and
        subclass placeholders no longer become items.</li>
    <li><b>Older characters:</b> leveling up also files their existing loose features
        under the right section (adding uses where missing). GMs can do this directly:
        right-click an actor → <i>Repair Features (Character Mancer)</i>.</li>
  </ul>

  <h3>v1.16.2 — July 9, 2026</h3>
  <ul>
    <li><b>Rebuilt tokens actually update now.</b> Changing your token border/portrait and
        re-running the wizard rebuilds the token image — previously the map kept showing the
        old one because the file reused the same name (stale texture cache) and tokens already
        placed on a scene weren't refreshed. Both are fixed: the new art gets a fresh cache
        key, and placed tokens still wearing the old auto-generated art update in place (a
        token you hand-retextured is left alone).</li>
  </ul>

  <h3>v1.16.1 — July 9, 2026</h3>
  <ul>
    <li><b>Token bar attributes:</b> the Bar 1 / Bar 2 preset dropdowns now list the full
        set of trackable attributes (ability scores, AC, movement, senses, skill passives,
        spell slots, resources…) with friendly labels — the same list as Token Config.</li>
    <li><b>GM always sees character token bars</b>, whatever the per-token visibility mode
        (players still follow the chosen mode).</li>
  </ul>

  <h3>v1.16.0 — July 9, 2026</h3>
  <ul>
    <li><b>Languages you can actually choose.</b> Race and background language choices
        (e.g. Acolyte's two languages, a Human's bonus language) are now real dropdowns —
        collected during creation and written to the sheet. A language granted or chosen
        anywhere greys out in the other pickers, and a pick you make is auto-freed if the
        same language later becomes a free grant.</li>
    <li><b>Subclass, flavored.</b> The subclass picker now uses the class's own term —
        "Divine Domain", "Sorcerous Origin", "Martial Archetype", etc. — and the info panel
        shows the chosen subclass's lore.</li>
    <li><b>Class header facts:</b> the Class step now shows max HP at level 1, suggested
        abilities, and the spellcasting ability.</li>
    <li><b>Roll your starting gold.</b> Gold mode gets a Roll button that rolls your class's
        starting-wealth dice and posts the roll to chat (or type an amount). Clearer warning
        that gold means no class <em>or</em> background gear.</li>
    <li><b>Review dashboard:</b> a per-section status board (✓ / ⚠ / ⊗) with jump-to-fix
        buttons, a loud "required fields" banner, and spellcaster coverage — you can still
        FINISH (blanks use defaults).</li>
    <li><b>Point Buy</b> now greys out increases you can't afford.</li>
  </ul>

  <h3>v1.15.0 — July 9, 2026</h3>
  <ul>
    <li><b>Customizable token frames</b> on the Token step (Token-Stamp-style) — previewed
        live and baked into the exported token image:</li>
    <li><b>Border</b> — pick a ring: procedural <em>Plain, Bold, Double, Dashed, Beveled
        metal, Gem accents, Soft glow</em>, or ornate <em>Ornate 5e frame, Spikes, Sunburst,
        Filigree ×2, Scroll, Interlace, Clouds, Waves, Faceted, Arrow</em>; recolour it and
        set thickness + opacity.</li>
    <li><b>Background</b> — an optional solid colour behind the art (fills cut-out /
        transparent token images with a disc).</li>
    <li><b>Overlay</b> — a radial light/shadow (<em>Soft, Medium, Strong, Frost</em>) with
        its own tint + opacity, for depth.</li>
    <li><b>GM defaults</b> for border style / colour / thickness / opacity; players override
        per character. No upload permission? The token falls back to Foundry's Dynamic Ring,
        tinted to the border colour.</li>
    <li><small>Ornate borders &amp; overlays by
        <a href="https://rolladvantage.com/tokenstamp/" target="_blank" rel="noopener">RollAdvantage</a>
        (Token Stamp 2),
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>.</small></li>
  </ul>

  <h3>v1.14.0 — July 8, 2026</h3>
  <ul>
    <li><b>GM token presets:</b> new module settings for the two token resource bars
        (Bar 1 / Bar 2 attribute + visibility) and for vision (on/off, 360° or cone
        angle, base range) — applied to every Mancer-built token at FINISH.</li>
    <li><b>Vision from the sheet:</b> a character with Darkvision gets a token that
        actually sees in the dark (correct mode and range, straight from the senses).</li>
    <li><b>Token upload fixes:</b> re-picking the same art file works, the round frame
        says "Loading image…" instead of sitting black, re-uploads bypass the browser
        cache, and stock placeholder art no longer pretends to be your token image.
        Tokens drop on the map as circles (v1.13.2).</li>
  </ul>

  <h3>v1.13.0 — July 6, 2026</h3>
  <ul>
    <li><b>Token step:</b> Browse / Upload now opens your computer's file picker and saves
        into a <code>Mancer Art</code> folder (player_uploads / NPC_Actors) named after your
        character. A new <b>Move &amp; zoom</b> crop editor lets you focus the token on part
        of the portrait.</li>
    <li>The wizard's panels now grow when you make the window taller.</li>
  </ul>

  <h3>v1.12.0 — July 5, 2026</h3>
  <ul>
    <li><b>See class features by level</b> on the Class step (click to read — invocations,
        maneuvers, subclass features and all), and <b>racial traits</b> listed on the Race
        step.</li>
    <li><b>Personality/Ideal/Bond/Flaw for every background:</b> 2024 backgrounds drop the
        old tables, so the wizard now offers generic suggestions with dropdowns and a
        🎲 roll button that fill your Bio.</li>
    <li><b>NEW Token step</b> (before Review): set your character portrait and token image —
        browse or upload each — with a "use portrait as token" toggle and previews.</li>
  </ul>

  <h3>v1.11.0 — July 5, 2026</h3>
  <ul>
    <li><b>No Plutonium required for features:</b> the feature data files now ship
        inside this module, so class features, racial traits, and background features
        are added correctly even on a game without the Plutonium module installed. The
        wizard is now self-contained (this module + dnd5e, plus Core Content for the
        compendiums).</li>
  </ul>

  <h3>v1.10.0 — July 5, 2026</h3>
  <ul>
    <li><b>Bug-fix round</b> from a full code review: rebuilds no longer overwrite your
        biography on ancestry races; the ability-score bonus is now single-source
        (race for 2014/custom, background for 2024 — never double, never a silent zero);
        the custom "+1 to three" background picker enforces three different abilities;
        custom spellcasting classes can pick spells and gain ASIs on level-up; custom
        Tool proficiencies apply to the sheet; and rebuild size/prefill/guard edge cases
        are fixed. A missing Plutonium data folder now warns loudly instead of silently
        dropping features.</li>
  </ul>

  <h3>v1.9.0 — July 5, 2026</h3>
  <ul>
    <li><b>Rebuilds pre-fill your ability scores:</b> reopening the wizard on an
        existing character loads the previous scores into the Roll method as an
        assignable pool — swap them between abilities freely (re-allocate without
        re-rolling). First-time builds are untouched. Builds made from this version
        on remember their true pre-bonus scores; older characters pre-fill from the
        sheet's current values.</li>
  </ul>

  <h3>v1.8.0 — July 5, 2026</h3>
  <ul>
    <li><b>Rebuild replaces the old build:</b> running the Character Mancer on an
        existing character (the Rebuild option) now properly overwrites it at
        FINISH — class, subclass, race, background, features, feats and spells are
        swapped for the new picks after a confirm dialog listing exactly what goes.
        Inventory, currency, XP, biography and body details are kept; the character
        restarts at level 1 so you can Level Up back to where the campaign allows.</li>
  </ul>

  <h3>v1.7.0 — July 5, 2026</h3>
  <ul>
    <li><b>Race step, Roll20 layout:</b> the left column now stacks each fact as its
        own section — Ability Score Increase, Alignment, Creature Type, Size, Speed,
        Darkvision, the ancestry choice (with its rules text), and Languages with
        the proficiency list. Leftover import tags (@variantrule[…] and friends) are
        cleaned out of descriptions.</li>
    <li><b>Custom backgrounds know the 2024 rules:</b> when your race is a 2024 one,
        the custom background form asks for the ability bonus (+2/+1 or +1×3 across
        any abilities) right on the Background step — 2014 and custom races are
        unchanged.</li>
    <li>The "— Custom —" options now sit at the bottom of the dropdowns.</li>
  </ul>

  <h3>v1.6.0 — July 5, 2026</h3>
  <ul>
    <li><b>Custom Races, Classes &amp; Backgrounds</b> (Roll20-style): pick
        "— Custom —" at the top of the Race, Class, or Background dropdown and a
        form appears — name, ability increases / hit die &amp; saving throws /
        proficiencies, and your own features. Everything lands on the character
        sheet at FINISH, one-off for that character (shared compendiums stay
        untouched). Custom classes are flat: features arrive at creation, and
        leveling up later adds HP and ASIs.</li>
    <li><b>Race quick facts:</b> selecting a race now shows its Ability Score
        Increase, creature type, size, speed, darkvision and languages at a
        glance on the left — the full description stays on the right, like
        Roll20's race page.</li>
  </ul>

  <h3>v1.5.0 — July 4, 2026</h3>
  <ul>
    <li><b>Source filters are now GM-controlled:</b> the per-pack filter chips are
        gone from the wizard's Start step. GMs manage which compendium packs feed
        the wizards under Configure Settings → Character Mancer →
        <b>Configure Sources</b> (alongside the year and book restrictions), and
        the choice applies to every player.</li>
  </ul>

  <h3>v1.4.0 — July 3, 2026</h3>
  <ul>
    <li><b>Roll each hit die yourself:</b> in Roll mode, every added level gets
        its own die in a list — roll them one at a time (or Roll All), watch the
        HP total update live, and re-roll if your table allows it. Anything left
        unrolled is rolled automatically when you finish.</li>
  </ul>

  <h3>v1.3.0 — July 3, 2026</h3>
  <ul>
    <li><b>Hit-point choice on level up:</b> Average (fixed), Roll (dice rolled at
        finish, results posted to chat), or Maximum.</li>
    <li><b>Spell limits enforced:</b> creation and level-up spell picks now stop at
        the class limits (prepared casters like Clerics use casting mod + level).</li>
    <li><b>Ruleset year is GM-only:</b> the player-facing 2014/2024 buttons are gone —
        the GM sets the year and allowed books in Configure Settings → Character
        Mancer → Configure Sources.</li>
    <li>Hover descriptions now appear next to the cursor instead of pinned to the
        right edge.</li>
  </ul>

  <h3>v1.2.0 — July 2, 2026</h3>
  <ul>
    <li><b>Core Content support:</b> the wizard now also reads compendium packs
        from the "Core Content Chrono/Claude" module — install that alongside
        this one and no Plutonium imports are needed. A world's own imported
        packs always take priority.</li>
  </ul>

  <h3>v1.1.0 — July 2, 2026</h3>
  <ul>
    <li><b>LEVEL UP wizard</b> (Roll20-style): level steppers per class, features
        streamed in with their unlock level, subclass pick at the correct level
        (2014/2024 aware), ASI or feat at ASI levels (with retroactive CON HP),
        new-spell picks with already-known greying and optional spell swapping,
        multiclassing with PHB prerequisite warnings and correct multiclass
        proficiencies — all applied instantly with no extra dialogs.</li>
    <li><b>Level-aware launcher:</b> the wizard-hat button opens the builder for
        fresh characters and offers Level Up / Rebuild for existing ones. Also in
        the Actors sidebar right-click menu.</li>
    <li>Fixes: 2024 spells now arrive prepared, GM source-restriction chips match
        book allowlists, verified end-to-end on Foundry v14.</li>
  </ul>

  <h3>v1.0.0 — July 1, 2026</h3>
  <ul>
    <li>Ten-step themed creation wizard: Start, Race, Class, Background,
        Abilities, Equipment, Spells, Feats, Bio, Review.</li>
    <li>2014 + 2024 rulesets side by side (year tags, 24PHB-style labels, GM
        year/book restrictions).</li>
    <li>Real starting-equipment choices ("two martial weapons" and friends),
        folder-based class spell lists, Dragonborn ancestry picker, racial and
        background ability bonuses, four ability-score methods.</li>
    <li>Headless FINISH: class, subclass, race, background, features, saves,
        skills, languages, spells, equipment and HP written in one pass — zero
        native dialogs.</li>
    <li>Custom Stat Block: quick flat NPC form in the Actors sidebar.</li>
  </ul>

  <p style="font-size:0.85em;opacity:0.8;"><b>Requirements:</b> dnd5e 5.x on
  Foundry v13/v14, the Plutonium module installed (its data files are read even
  when disabled), and world compendiums imported via Plutonium (races, classes,
  subclasses, spells, backgrounds, feats, equipment).</p>
</div>`;

Hooks.once("ready", () => {
  console.log("character-mancer | Ready");

  // Fill the Bar 1/Bar 2 preset dropdowns with the SAME attribute list Token Config's
  // Resources tab offers — both value+max "bars" (HP, spell slots, resources) AND the
  // single "values" (ability scores, AC, movement, senses, skill passives). Must run
  // after the system's data models are ready, so not at init.
  try {
    const TD = TokenDocument.implementation;
    const tracked = TD.getTrackedAttributes("character");
    const choices = { "": "— none —" };
    // Guarantee every trackable attribute is present (raw path as a fallback label).
    for (const p of [...(tracked?.bar ?? []), ...(tracked?.value ?? [])]) {
      const key = Array.isArray(p) ? p.join(".") : String(p);
      if (key && !(key in choices)) choices[key] = key;
    }
    // Overlay Foundry/dnd5e's own friendly labels ("Hit Points", "Charisma Score",
    // "Darkvision", "1st Level Slots"…) where the choice-builder provides them. Handles
    // its flat {path:label}, grouped {group:{path:label}}, and array-of-{value,label} shapes.
    try {
      const named = TD.getTrackedAttributeChoices?.(tracked);
      const setLabel = (path, label) => { if (path && (path in choices) && label) choices[path] = label; };
      if (Array.isArray(named)) for (const o of named) setLabel(o?.value, o?.label);
      else if (named && typeof named === "object") for (const [k, v] of Object.entries(named)) {
        if (typeof v === "string") setLabel(k, v);
        else if (v && typeof v === "object") for (const [path, label] of Object.entries(v)) setLabel(path, label);
      }
    } catch (e) { /* labels are a nicety; the raw-path choices still work */ }
    for (const key of ["tokenBar1", "tokenBar2"]) {
      const s = game.settings.settings.get(`character-mancer.${key}`);
      if (s) s.choices = choices;
    }
  } catch (e) { console.warn("character-mancer | could not expand bar-attribute choices:", e); }

  // GM always sees CHARACTER token resource bars, regardless of each token's own
  // displayBars mode (user request 2026-07-09). Players still follow the token's
  // visibility setting; this only forces the GM's own client to show them.
  Hooks.on("refreshToken", token => {
    try { if (game.user?.isGM && token?.bars && token.actor?.type === "character") token.bars.visible = true; }
    catch (e) { /* never let a display tweak break token rendering */ }
  });

  try {
    const mod = game.modules.get("character-mancer");
    const seen = game.settings.get("character-mancer", "changelogSeen");
    if (seen === mod.version) return;
    foundry.applications.api.DialogV2.prompt({
      window: { title: `Character Mancer — What's New (v${mod.version})` },
      content: CM_CHANGELOG_HTML,
      ok: { label: "Got it!" },
      position: { width: 540 },
      rejectClose: false
    });
    game.settings.set("character-mancer", "changelogSeen", mod.version);
  } catch (e) { console.warn("character-mancer | changelog popup failed:", e); }
});

// ── Shared launcher ───────────────────────────────────────────────────────────
// Level-aware (user request 2026-07-02): a fresh (level 0) character goes straight
// into the builder; a level 1+ character gets a prompt to either rebuild with the
// full Character Mancer or run the Roll20-style Level Up flow. Level is computed
// from the class items themselves (authoritative), not a derived details field.

function _mancerLevel(actor) {
  return actor.items
    .filter(i => i.type === "class")
    .reduce((s, c) => s + (c.system?.levels ?? 0), 0);
}

async function _launchMancer(actor) {
  if (!actor || actor.type !== "character") return;
  const level = _mancerLevel(actor);
  if (level < 1) {
    new CharacterMancerApp(actor).render(true);
    return;
  }
  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: "Character Mancer" },
    content: `<p><strong>${actor.name}</strong> is level ${level}.</p>
              <p>Level Up adds levels, features, and spells on top of the existing build.
              Rebuild re-runs character creation and <strong>replaces</strong> the class,
              race, background, features, feats and spells at FINISH (inventory, currency,
              XP and biography are kept — you'll confirm before anything is removed).</p>`,
    buttons: [
      { action: "levelup", label: "Level Up", icon: "fas fa-angles-up", default: true },
      { action: "rebuild", label: "Rebuild", icon: "fas fa-hat-wizard" },
      { action: "cancel",  label: "Cancel", icon: "fas fa-times" }
    ],
    rejectClose: false
  });
  if (choice === "levelup")      new CharacterMancerLevelUpApp(actor).render(true);
  else if (choice === "rebuild") new CharacterMancerApp(actor).render(true);
}

// ── Header controls hook (Foundry V13 ApplicationV2 — CharacterActorSheet) ───
// IMPORTANT: ApplicationV2's real convention is "getHeaderControls<ClassName>"
// (prefix first, class name last) -- NOT "get<ClassName>HeaderControls" (the
// AppV1 button-hook word order). Confirmed live 2026-07-01 by temporarily
// wrapping Hooks.callAll and opening a character sheet: Foundry actually fires
// getHeaderControlsCharacterActorSheet (among others further up the mixin
// chain). The old name here never fired even once, silently leaving
// CharacterMancer with no working launch button or context-menu entry.

Hooks.on("getHeaderControlsCharacterActorSheet", (sheet, controls) => {
  const actor = sheet.actor ?? sheet.document;
  if (!actor || actor.type !== "character") return;
  console.log("character-mancer | getHeaderControlsCharacterActorSheet fired for", actor.name);
  controls.push({
    icon: "fas fa-hat-wizard",
    label: "Character Mancer",
    action: "openMancer",
    onclick: () => _launchMancer(actor)
  });
});

// Legacy AppV1 hook (dnd5e 2.x / Foundry V12-V13)
Hooks.on("getActorSheetHeaderButtons", (sheet, buttons) => {
  const actor = sheet.actor ?? sheet.document;
  if (!actor || actor.type !== "character") return;
  buttons.unshift({
    label: "Character Mancer",
    class: "character-mancer-btn",
    icon: "fas fa-hat-wizard",
    onclick: () => _launchMancer(actor),
    callback: () => _launchMancer(actor)
  });
});

// ── Render hook DOM injection (backup — catches any sheet variant) ────────────

function _injectHeaderButton(sheet, html) {
  const actor = sheet.actor ?? sheet.document;
  if (!actor || actor.type !== "character") return;

  const root = (html instanceof HTMLElement) ? html : html?.[0];
  if (!root) return;
  if (root.querySelector(".character-mancer-btn")) return;

  const btn = document.createElement("button");
  btn.type      = "button";
  btn.className = "character-mancer-btn header-control";
  btn.title     = "Character Mancer";
  btn.innerHTML = '<i class="fas fa-hat-wizard"></i>';
  btn.addEventListener("click", (ev) => {
    ev.preventDefault();
    _launchMancer(actor);
  });

  const header = root.querySelector("header.window-header") ?? root.querySelector(".window-header");
  if (header) {
    const closeBtn = header.querySelector("[data-action='close']") ??
                     header.querySelector(".close") ??
                     header.lastElementChild;
    header.insertBefore(btn, closeBtn);
    return;
  }

  const container = root.querySelector(".header-buttons") ??
                    root.querySelector(".sheet-header .header-controls");
  if (container) { container.prepend(btn); return; }

  console.warn("character-mancer | Could not find header container to inject into");
}

Hooks.on("renderCharacterActorSheet",    _injectHeaderButton);
Hooks.on("renderActorSheet5eCharacter2", _injectHeaderButton);
Hooks.on("renderActorSheet5eCharacter",  _injectHeaderButton);
Hooks.on("renderActorSheet",             _injectHeaderButton);

// ── Right-click context menu in the Actors sidebar ────────────────────────────

// ── Actors directory header button: launch the Custom Stat Block form ────────
// Verified live 2026-07-01 (same session as the getHeaderControls fix above):
// "renderActorDirectory" is a real, reliable hook -- confirmed by temporarily
// wrapping Hooks.callAll before wiring this up, unlike the reversed
// "getCharacterActorSheetHeaderControls" name that never fired.

Hooks.on("renderActorDirectory", (app, html) => {
  const root = (html instanceof HTMLElement) ? html : html?.[0];
  if (!root) return;
  if (root.querySelector(".cm-statblock-launch-btn")) return;

  const createBtn = root.querySelector(".directory-header .action-buttons button") ??
                    root.querySelector(".directory-header button");
  if (!createBtn) return;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "cm-statblock-launch-btn";
  btn.innerHTML = '<i class="fas fa-dragon"></i> Custom Stat Block';
  btn.addEventListener("click", () => new CustomStatBlockApp().render(true));
  createBtn.parentElement.appendChild(btn);
});

// Foundry v13+ AppV2 directories fire "get<DocumentName>ContextOptions" (verified
// against the v14.364 source: AbstractSidebarTab._createContextMenus uses
// `get${this.documentName}ContextOptions`, fired at RENDER time with (app, entries),
// entries in the modern {label, icon-class, visible, onClick(event, li)} shape and
// li as a plain HTMLElement). The old AppV1 "getActorDirectoryEntryContext" name
// never fires on v13/v14 — it silently left the right-click entry missing.
Hooks.on("getActorContextOptions", (app, options) => {
  const actorOf = li => game.actors.get(li.closest("[data-entry-id]")?.dataset.entryId);
  options.push({
    label: "Open Character Mancer",
    icon: "fas fa-hat-wizard",
    visible: li => actorOf(li)?.type === "character",
    onClick: (event, li) => _launchMancer(actorOf(li))
  });
  // Pre-1.17 builds left every feature unlinked ("Other Features", no uses) — this links
  // them to their class/species/background and adds the uses/actions they were missing.
  options.push({
    label: "Repair Features (Character Mancer)",
    icon: "fas fa-screwdriver-wrench",
    visible: li => {
      const a = actorOf(li);
      return a?.type === "character" && a.isOwner && a.items.some(i => i.type === "class");
    },
    onClick: (event, li) => CMancerFeatures.repairActor(actorOf(li))
  });
});

// Scripting/macro access: game.modules.get("character-mancer").api.repairFeatures(actor)
Hooks.once("ready", () => {
  const mod = game.modules.get("character-mancer");
  if (mod) mod.api = { ...(mod.api ?? {}), repairFeatures: actor => CMancerFeatures.repairActor(actor) };
});
