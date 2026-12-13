/**
 * CustomStatBlockApp
 * Flat-form custom NPC/monster stat block input, modeled on Roll20's
 * "blank, fully-editable stat block" NPC creation path (no wizard steps).
 */
class CustomStatBlockApp extends foundry.applications.api.ApplicationV2 {

  static ABILITY_KEYS = ["str", "dex", "con", "int", "wis", "cha"];
  static ABILITY_LABELS = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

  static CREATURE_TYPES = [
    "aberration", "beast", "celestial", "construct", "dragon", "elemental",
    "fey", "fiend", "giant", "humanoid", "monstrosity", "ooze", "plant", "undead"
  ];

  static SIZES = [
    { value: "tiny", label: "Tiny" },
    { value: "sm",   label: "Small" },
    { value: "med",  label: "Medium" },
    { value: "lg",   label: "Large" },
    { value: "huge", label: "Huge" },
    { value: "grg",  label: "Gargantuan" }
  ];

  static DEFAULT_OPTIONS = {
    id: "cm-custom-statblock",
    classes: ["character-mancer", "cm-statblock"],
    tag: "div",
    window: { title: "Custom Stat Block", resizable: true, minimizable: true, frame: true },
    position: { width: 640, height: 720 }
  };

  constructor(options = {}) {
    super(options);
    this._data = {
      name: "", type: "humanoid", size: "med",
      ac: 10, hpValue: 10, hpMax: 10, speed: 30,
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      traits: [], actions: []
    };
  }

  async _prepareContext(options) {
    return {
      data: this._data,
      creatureTypes: CustomStatBlockApp.CREATURE_TYPES,
      sizes: CustomStatBlockApp.SIZES,
      abilityKeys: CustomStatBlockApp.ABILITY_KEYS,
      abilityLabels: CustomStatBlockApp.ABILITY_LABELS
    };
  }

  async _renderHTML(context, options) {
    // Namespaced since v13 (global removed in v15) -- v14-ready
    return await foundry.applications.handlebars.renderTemplate("modules/character-mancer/templates/custom-statblock.hbs", context);
  }

  _replaceHTML(result, content, options) {
    content.innerHTML = result;
  }

  async _onRender(context, options) {
    this._attachListeners(this.element);
  }

  _attachListeners(html) {
    html.querySelectorAll("[data-field]").forEach(el => {
      el.addEventListener("change", ev => this._syncField(ev.target));
    });
    html.querySelector("[data-action='add-trait']")?.addEventListener("click", () => {
      this._data.traits.push({ name: "", desc: "" });
      this.render();
    });
    html.querySelector("[data-action='add-action']")?.addEventListener("click", () => {
      this._data.actions.push({ name: "", desc: "" });
      this.render();
    });
    html.querySelectorAll("[data-action='remove-trait']").forEach(btn => {
      btn.addEventListener("click", ev => {
        this._data.traits.splice(Number(ev.currentTarget.dataset.idx), 1);
        this.render();
      });
    });
    html.querySelectorAll("[data-action='remove-action']").forEach(btn => {
      btn.addEventListener("click", ev => {
        this._data.actions.splice(Number(ev.currentTarget.dataset.idx), 1);
        this.render();
      });
    });
    html.querySelector("[data-action='create']")?.addEventListener("click", () => this._create(html));
    html.querySelector("[data-action='cancel']")?.addEventListener("click", () => this.close());
  }

  _syncField(el) {
    const value = el.type === "number" ? Number(el.value) : el.value;
    foundry.utils.setProperty(this._data, el.dataset.field, value);
  }

  async _create(html) {
    html.querySelectorAll("[data-field]").forEach(el => this._syncField(el));
    const d = this._data;

    if (!d.name?.trim()) {
      ui.notifications.warn("Enter a name before creating the stat block.");
      return;
    }

    const actor = await Actor.create({
      name: d.name.trim(),
      type: "npc",
      system: {
        details: { type: { value: d.type || "humanoid" } },
        traits:  { size: d.size || "med" },
        attributes: {
          ac: { flat: Number(d.ac) || 10, calc: "flat" },
          hp: { value: Number(d.hpValue) || 1, max: Number(d.hpMax) || Number(d.hpValue) || 1 },
          movement: { walk: Number(d.speed) || 30 }
        },
        abilities: Object.fromEntries(
          CustomStatBlockApp.ABILITY_KEYS.map(k => [k, { value: Number(d.abilities?.[k]) || 10 }])
        )
      }
    });

    const items = [...(d.traits ?? []), ...(d.actions ?? [])]
      .filter(e => e.name?.trim())
      .map(e => ({
        name: e.name.trim(), type: "feat",
        system: { type: { value: "monster" }, description: { value: e.desc ?? "" } }
      }));
    if (items.length) await actor.createEmbeddedDocuments("Item", items);

    ui.notifications.info(`${actor.name} created as a custom stat block.`);
    this.close();
    actor.sheet.render(true);
  }
}

window.CustomStatBlockApp = CustomStatBlockApp;
