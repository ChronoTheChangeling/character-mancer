# Character Mancer

A Roll20-style character **creation and level-up wizard** for D&D 5e on Foundry VTT —
built to make rolling a character feel like Roll20's Charactermancer instead of a chain
of system dialogs. Everything is chosen in one themed wizard and written to the sheet in
a single instant pass.

## Installation

1. Extract this zip into your Foundry data folder so you end up with
   `Data/modules/character-mancer/module.json`.
2. Launch your world → Settings → Manage Modules → enable **Character Mancer (Claude)**.

### Requirements

- Foundry VTT **v13 or v14**, dnd5e system **5.x**.
- The **Plutonium** module installed on disk (the wizard reads its data files directly;
  the module itself can stay disabled).
- World compendiums populated via Plutonium imports: races, classes, **subclasses**,
  backgrounds, feats, spells, and equipment. The wizard searches only world packs —
  a fresh world with no imports shows an empty start screen with a warning.

## Features

### Character creation (the wizard)
- **Ten themed steps**: Start (source filters), Race, Class, Background, Abilities,
  Equipment, Spells, Feats, Bio, Review — with a live stat preview bar, soft validation,
  and review-screen warnings that jump you back to the right step.
- **2014 + 2024 rules side by side**: duplicate names get year tags in dropdowns, books
  show clean abbreviations (2024 books as `24PHB` style), and GMs can lock the wizard to
  a ruleset year or an allowlist of source books.
- **Races**: subrace handling (traits merged correctly), Dragonborn-style ancestry
  pickers parsed from the book tables, 2014 racial ability bonuses (fixed and
  choose-style), MPMM lineage +2/+1, and 2024 background ability bonuses with a proper
  +2/+1 or +1/+1/+1 choice UI.
- **Classes**: skill pickers that grey out what your background already granted (and
  vice versa), hit die display, and a subclass dropdown right on the Class step for
  classes that pick at level 1 (2014 Cleric / Sorcerer / Warlock).
- **Abilities**: Standard Array, Point Buy, Roll (a 4d6-drop-lowest pool you assign
  freely), or full manual entry.
- **Equipment**: your class and background's real starting-equipment choices — option
  groups, "any martial weapon"-style dropdowns filled with actual wieldable items,
  multi-quantity picks (Fighter's *two* martial weapons), spellcasting focuses, purse
  contents, and a take-the-gold alternative.
- **Spells**: class-filtered lists with cantrip/level-1 counters and hover descriptions.
- **Feats**: always available; knows about Variant Human and 2024 Origin Feats.
- **Headless FINISH**: class, subclass, race, background, class features, racial
  traits, background feature, saves, skills, languages, spells (prepared), equipment,
  gold, HP, and sheet links applied in one pass — **no dnd5e or Plutonium dialogs**.

### Level up (Roll20-style)
- The wizard-hat button is **level-aware**: level 0 opens the builder; level 1+ asks
  **Level Up or Rebuild**. Also available from the Actors sidebar right-click menu.
- **Level steppers per class** with the new features previewed as you click, each tagged
  with the level that unlocks it.
- **Subclass selection appears exactly when you cross the pick level** (level 1/2/3 by
  class and ruleset), including all due subclass features.
- **ASI levels** offer +1/+1 (same ability twice for +2) or a feat instead; Constitution
  increases retroactively adjust HP like the book says.
- **Spells**: new picks filtered to your new maximum spell level, already-known spells
  greyed out, advisory counters from the class tables, and optional **spell swapping**
  (one per level gained).
- **Multiclassing**: add a second class from the same list; PHB ability prerequisites
  are checked (warning, not a hard block), and only the correct multiclass proficiencies
  are granted — no saves, skills, or starting equipment, matching the rules.
- HP uses the fixed-average rule; hit dice pools per class come from dnd5e automatically.

### Extras
- **Custom Stat Block**: a flat, Roll20-style NPC form (button in the Actors sidebar) —
  name, type, size, AC, HP, speed, abilities, traits and actions, done.
- First-load **What's New popup** (once per version, per user).

## Known limitations
- Content quality depends on your Plutonium imports; the module ships no game content.
- Race language/tool choices aren't prompted yet (fixed grants apply automatically).
