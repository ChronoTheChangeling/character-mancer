# Changelog — Character Mancer

## v1.20.1 — 2026-12-14

- Removed cast-time Metamagic dialog / auto Sorcery Point spend (too coarse for Twinned and
  similar options). Level-up Metamagic picks and REPLACE spells step remain.

## v1.20.0 — 2026-12-13

- **Level-up REPLACE step** (separate from New Spells): same-level-only replacements with
  icons + hover preview. New Spells hides lists you don't gain (e.g. 0 cantrips).
- *(Reverted in 1.20.1)* cast-time Metamagic prompt.

## v1.19.1 — 2026-12-13

- **Metamagic picker** on level-up Choices (Sorcerer): X-of-Y from `optionalfeatureProgression`
  (PHB: 2 at 3rd / +1 at 10 & 17; 2024: 2 at 2nd, then more at 10 & 17). Options from the
  bundled MM catalog (PHB + TCE / XPHB).

## v1.19.0 — 2026-12-13

- **Eldritch Invocations picker** on level-up (Choices step): X-of-Y from the Warlock
  table (`optionalfeatureProgression`), with per-invocation gates for **level**, **pact**,
  **spell**, and **other optional features** from the 5etools catalog (82 EI + Pact Boons).
  Note: the catalog has no patron/subclass gates — pact is the main non-level restriction.
- Bundled `data/optionalfeatures-ei.json` (+ Plutonium fallback).

## v1.18.1 — 2026-12-13

- **Fix class resource pools** (Sorcery Points, Ki / Focus, Rage, Channel Divinity, etc.):
  - Resource companion features outside class progression (PHB **Sorcery Points**) are no longer skipped as sub-options.
  - Nested `subEntities.classFeature` pools (XPHB Font of Magic → Sorcery Points) are created.
  - Font of Magic / Monk's Focus may intentionally blank their own uses so the nested pool owns the counter.
  - Class ScaleValues from side-data are always installed so `@scale…` formulas level up.
  - PHB side-data safety nets for Ki, Rage, Bardic Inspiration, Channel Divinity, Wild Shape, Second Wind, Lay on Hands, Arcane Recovery.

## v1.18.0 — 2026-12-13

- **Settings UI → ApplicationV2** (replaces deprecated `FormApplication`).
- **ESM entry** via `scripts/main.mjs` (classic scripts still loaded in order).
- GitHub Manifest URL install support.
- Documented API can/cannot alongside Chrono Foundry notes.

## v1.17.0 — 2026-09-27

- **Features are real dnd5e features now** (new `scripts/data/FeatureBuilder.js`):
  - **Sheet sections**: class / subclass / species / background features are linked to
    their owner item through ItemGrant advancements (`flags.dnd5e.advancementOrigin`), so
    they show under "Barbarian Features", Species, Background — not "Other Features".
    Deleting the class (or a native level-down) now also cleans its features up.
  - **Resources**: limited uses, recovery, activities and effects come from the dnd5e SRD
    compendiums (matched per class through the SRD's own grant list), then the bundled
    5etools side-data (`data/class/foundry.json`, new `data/foundry-races.json`), then a
    conservative "once per long rest" text parser. Missing ScaleValues the formulas need
    are added to the class / subclass / race item.
  - **Level ups edit instead of duplicate**: repeated rows (Channel Divinity @6, Indomitable
    @13, Brutal Critical (2 dice)…) improve the existing feature (text appended, name
    updated, side-data effects replaced). ASI rows, subclass placeholders and sub-options
    (inlined in their parent's text) no longer become items. The level-up preview labels
    "improves X".
  - Origin feats file under the background, Variant Human feats under the species, level-up
    ASI feats under their class.
- **Repair for older characters**: level-up links loose features from pre-1.17 builds; GMs /
  owners can also right-click an actor → *Repair Features (Character Mancer)* or call
  `game.modules.get("character-mancer").api.repairFeatures(actor)`.
- Fixes: 2014 subclasses on 2024 classes (Totem Warrior, Mastermind, …) got no subclass
  features on level-up; `{@variantrule Proficiency|XPHB|Proficiency Bonus}`-style tags
  showed the wrong words; referenced sub-features (Fighting Style options, Divine Order
  choices) rendered as nothing; a failed item create could be masked by a same-named item.

## v1.14.0 — 2026-07-08

- **Token bar presets (GM)**: new Game Settings under Character Mancer — Bar 1 / Bar 2
  attribute (full trackable list, same as Token Config → Resources) and bar visibility
  (never / hover / owner / always). Applied to every Mancer-built token at FINISH.
- **Token vision from the sheet**: Mancer-built tokens now get sight configured from the
  character's senses — darkvision sets the vision mode and range. GM presets control
  vision on/off, the view angle (360° or a forward cone), and the base range for
  characters with no special senses. (Blindsight/tremorsense/truesight detection modes
  can't be persisted on prototype tokens in dnd5e 5.3 — the system discards the write —
  so those remain a manual Token Config step for now.)
- **Token upload fixes**: picking the same file twice in a row now works (the file input
  is reset after every pick — retrying an upload was previously a silent no-op); the round
  frame shows "Loading image…" while art fetches instead of sitting black; re-uploads
  under the same forced filename bypass the browser cache; and a fresh character's stock
  placeholder art (mystery-man / dnd5e default SVG) no longer masquerades as chosen art —
  unchecking "use the portrait" now honestly shows the upload prompt.

## v1.13.2 — 2026-07-08

- **Tokens now drop onto the map round, not square.** The Token step's round preview
  was only a CSS circle — the image we actually saved was the full square canvas, so it
  landed square on the battlemap. The token image is now masked to a circle (transparent
  corners, thin dark rim) when it's generated, matching the preview and Roll20-style
  circular tokens. This runs on every finish, so even a token you didn't pan/zoom comes
  out round. Players without upload permission get a circular token via Foundry's built-in
  Dynamic Token Ring instead. (Existing characters: re-open the wizard → Token → Finish,
  or ask your GM to enable the token ring on the actor.)

## v1.13.1 — 2026-07-06

- The token **move & zoom** framing is now always live in the Token step — no button.
  The token slot shows an interactive round canvas whenever there's an image; drag to
  move and scroll/slide to zoom, and that framing becomes the token at FINISH (a cropped
  image is generated only if you actually adjust it; otherwise the image is cover-fit).

## v1.13.0 — 2026-07-06

- **Token step upgrades**:
  - **Browse / Upload now opens your computer's file picker** (not Foundry's browser), and
    the file is saved into a module-managed `Mancer Art` folder — `player_uploads/` for
    players, `NPC_Actors/` for the GM — with the filename forced to
    `[character]_portrait` / `[character]_token`.
  - **Move & zoom for token**: a crop editor lets you drag to pan and scroll/slide to zoom
    the portrait so the token focuses on exactly the part you want; Apply saves a token
    image cropped to that view.
- **Resizable panels**: making the wizard window taller now grows the description/feature
  panel to match instead of staying a fixed height.

## v1.12.0 — 2026-07-05

- **Class features by level**: the Class step now lists every feature the class (and your
  chosen subclass) gains at each level — click any to read it. See a Warlock's invocations,
  a Fighter's maneuvers, etc. before you commit.
- **Racial traits shown**: the Race step lists the racial trait cards (Darkvision, Breath
  Weapon, …) alongside the description.
- **Personality / Ideal / Bond / Flaw are back for every background**: 2024 backgrounds
  print no characteristic tables, so the wizard now offers a generic set of suggestions
  with dropdowns and a 🎲 roll button — your picks flow into the Bio step and the sheet.
- **NEW "Token" step** (between Bio and Review): set your character portrait and token image
  — browse or upload each — with a "use the portrait as the token" toggle and live previews.

## v1.11.0 — 2026-07-05

- **Features now work without Plutonium installed.** Class features, subclass features,
  racial traits, and background features are generated from Plutonium-format data files
  that now ship *inside this module* (`data/` folder, ~4 MB), with a live Plutonium
  install kept as a fallback. Previously these came only from the Plutonium module's
  data files, so anyone without Plutonium got characters missing their feature cards
  (and some feature-driven mechanics). Now the wizard is self-contained — install this
  module + dnd5e (+ Core Content for the compendiums) and characters come out complete.

## v1.10.0 — 2026-07-05 (code-review fixes)

Correctness fixes from a full multi-agent review:

- **Rebuild no longer erases your biography** when the new race has an ancestry/legacy
  choice (Dragonborn, Tiefling, …). The kept biography is preserved and the ancestry
  note is appended to it, instead of overwriting it.
- **Loud warning when Plutonium's data files are missing**: features come from those
  files, so a game without Plutonium installed now gets a clear error at FINISH instead
  of a silently feature-less character.
- **Ability-bonus rules are now single-source and coherent**: the bonus comes from the
  race under 2014/custom-race builds and from the background under 2024 builds — never
  both (no more double bonus) and never neither without a warning. The custom-background
  "+1 to three" picker enforces three *distinct* abilities (no silently dropped point),
  and its "+2/+1" picker can't pick the same ability twice.
- **Custom spellcasting classes can pick spells** at creation (from the full spell list)
  and get their ability-score improvements when leveling up.
- **Rebuild polish**: size resets correctly (no lingering custom Large); the previous
  scores prefill no longer double-applies bonuses on older characters; the destructive
  wipe can't leave a half-stripped actor if a later write fails; a class-less actor with
  stray items is no longer treated as a rebuild.
- **Custom "Tool" proficiencies** are now granted on the sheet (recognized tools) rather
  than description-only; custom classes get a sensible default starting gold in gold mode.

## v1.9.0 — 2026-07-05

- **Rebuild pre-fills ability scores** (rebuilds ONLY — first-time builds open with the
  normal Standard Array default): the previous character's scores load into the Roll
  method as a pre-assigned pool, so they can be re-allocated between abilities without
  re-rolling. Every finish now stores the pre-bonus base scores in an actor flag;
  rebuilds of characters built before v1.9.0 fall back to the sheet's current values
  (old bonuses baked in — the hint says so). Switching method or clicking Re-roll All
  opts out of the pre-fill.

## v1.8.0 — 2026-07-05

- **Rebuild mode overwrites**: running the full wizard on a level-1+ character now
  replaces the existing build at FINISH — a confirm dialog lists the class, subclass,
  race, background, and the feature/spell counts being removed before anything happens.
  Kept through a rebuild: inventory items, currency (starting gold is now additive),
  XP, biography, body details, and alignment when left blank. Skills, saving-throw and
  trait proficiencies, and tool proficiencies are reset and rewritten by the new build;
  the character lands at level 1 (Level Up climbs back, XP intact). The launch prompt's
  second button is now labeled "Rebuild".

## v1.7.0 — 2026-07-05

- **Race step matches Roll20's layout**: stacked left-column sections (Ability Score
  Increase, Alignment, Creature Type, Size, Speed, Darkvision, ancestry choice with
  its rules text, Languages with flavor text + proficiency list); import-tag residue
  (`@variantrule[…]`, `&Reference[…]`, `{@…}`) is stripped from all description panels.
- **Custom background + 2024 race**: the custom background form gains an Ability
  Scores section (+2/+1 or +1/+1/+1 across any abilities, shared state with the
  Abilities step) whenever the selected race is a 2024 one — 2014/custom races keep
  the race-side bonuses as before.
- The "— Custom —" entries moved to the bottom of the Race/Class/Background dropdowns.

## v1.6.0 — 2026-07-05

- **Custom Races, Classes & Backgrounds** (Roll20-style): a "— Custom —" entry at the
  top of each dropdown opens an inline builder form — race: name, six ability
  increases, creature type, size, speed; class: name, hit die, saving throws,
  spellcasting ability/progression; background: name; all three: proficiency rows
  (skill/language/weapon/armor/tool) and named features with descriptions. FINISH
  writes it all to the sheet as real items — one-off per character, no compendium
  writes. Custom classes are flat (features at creation; level-ups add HP/ASI only).
- **Race quick facts**: the Race step now shows a Roll20-style summary block (Ability
  Score Increase, creature type, size, speed, darkvision, languages) next to the full
  description panel.

## v1.5.0 — 2026-07-04

- **Source filters moved to GM settings**: the per-pack filter chips are gone from the
  wizard's Start step. GMs now control which compendium packs feed the wizards under
  Configure Settings → Character Mancer → Configure Sources (new "Compendium Packs"
  section alongside the year and book restrictions); the choice is world-wide and
  applies to the creation and level-up wizards for every player.

## v1.4.0 — 2026-07-03

- **Per-die HP rolling on level up**: Roll mode now lists every added level with its
  own hit die — roll each individually or all at once, see the HP preview update
  live, and re-roll where the table allows. Unrolled dice are auto-rolled at finish;
  the chat report marks which were manual and which were automatic.

## v1.3.0 — 2026-07-03

- **Level-up HP modes**: choose Average (fixed), Roll (real dice rolled at finish and
  whispered to chat with per-level results), or Maximum. Every level still applies the
  minimum-1 rule and retroactive Constitution adjustments.
- **Spell selection limits enforced** in both wizards: cantrip and spell picks stop at
  the class caps; prepared casters (Cleric/Druid) get casting-mod + level; full buckets
  grey out their remaining checkboxes.
- **Ruleset year is GM-controlled only**: removed the player-facing 2014/2024 filter
  buttons from the start step. GMs set year and book allowlists via Configure Settings →
  Character Mancer → Configure Sources.
- Hover descriptions (spells/equipment) now position next to the cursor instead of being
  pinned to the element's right edge.

## v1.2.0 — 2026-07-02

- **Core Content support:** the compendium loader now also reads packs from the
  "Core Content Chrono/Claude" module when no world pack of the same name exists.
  Fresh worlds get the full library by installing that module — no Plutonium
  imports required; a world's own imports always take priority.

## v1.1.0 — 2026-07-02

- **NEW: Level Up wizard** (Roll20-style): per-class level steppers with live feature
  previews tagged by unlock level; subclass selection at the correct pick level for
  both rulesets; ASI-or-feat choices with retroactive Constitution HP; new-spell picks
  with known-spell greying and optional one-per-level spell swapping; multiclassing
  with PHB prerequisite warnings and rules-correct multiclass proficiencies; fixed-
  average HP; fully headless finish.
- **NEW: level-aware launcher** — builder for level-0 characters, Level Up / Rebuild
  prompt for everyone else; restored the Actors-sidebar right-click entry (Foundry
  v13/v14 renamed the hook).
- **NEW: What's-New popup** on first load of a new version.
- Fixed: 2024-source spells now arrive **prepared** (their source data lacks the
  preparation block; the flag is now always written).
- Fixed: GM source-restriction chips now match book allowlists per pack (mixed-year
  allowlists previously locked every chip).
- Fixed: doubled source suffixes in subclass labels; Eldritch Knight-style subclasses
  get their spell access on level-up.
- Verified end-to-end on Foundry v14.364 + dnd5e 5.3.3.

## v1.0.0 — 2026-07-01

- Ten-step themed creation wizard (Start, Race, Class, Background, Abilities,
  Equipment, Spells, Feats, Bio, Review) with live stat preview and soft validation.
- 2014 + 2024 rulesets side by side; year tags and clean book abbreviations (24PHB
  style); GM ruleset/book restrictions.
- Race subrace merging, Dragonborn ancestry picker, 2014 racial + 2024 background
  ability bonuses, lineage +2/+1 support.
- Class/background cross-aware skill pickers; level-1 subclass classes supported.
- Real starting-equipment choices incl. type dropdowns and multi-quantity picks;
  gold alternative.
- Folder-based class spell lists with counters and hover descriptions.
- Four ability-score methods (Standard Array, Point Buy, assignable Roll pool, Custom).
- Headless FINISH: everything written to the sheet in one pass, zero native dialogs.
- Custom Stat Block quick NPC form.
