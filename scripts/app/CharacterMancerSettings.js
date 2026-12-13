/**
 * CharacterMancerSettings — ApplicationV2 form for GM source-book restrictions.
 * Opened via the "Configure" button in Module Settings.
 */
class CharacterMancerSettings extends foundry.applications.api.HandlebarsApplicationMixin(
  foundry.applications.api.ApplicationV2
) {
  static DEFAULT_OPTIONS = {
    id: "character-mancer-settings",
    classes: ["character-mancer-settings-app"],
    tag: "form",
    window: {
      title: "Character Mancer — Source Restrictions",
      contentClasses: ["standard-form"],
    },
    position: { width: 480 },
    form: {
      handler: CharacterMancerSettings.#onSubmit,
      closeOnSubmit: true,
    },
    actions: {
      selectAll: CharacterMancerSettings.#selectAll,
      selectNone: CharacterMancerSettings.#selectNone,
      packAll: CharacterMancerSettings.#packAll,
      packNone: CharacterMancerSettings.#packNone,
    },
  };

  static PARTS = {
    body: {
      template: "modules/character-mancer/templates/settings.hbs",
      scrollable: [".cm-settings-books"],
    },
  };

  static BOOKS = {
    "2014": [
      { abbr: "PHB", name: "Player's Handbook (2014)" },
      { abbr: "DMG", name: "Dungeon Master's Guide (2014)" },
      { abbr: "SCAG", name: "Sword Coast Adventurer's Guide" },
      { abbr: "VGM", name: "Volo's Guide to Monsters" },
      { abbr: "XGE", name: "Xanathar's Guide to Everything" },
      { abbr: "MTF", name: "Mordenkainen's Tome of Foes" },
      { abbr: "GGR", name: "Guildmasters' Guide to Ravnica" },
      { abbr: "AI", name: "Acquisitions Incorporated" },
      { abbr: "EGW", name: "Explorer's Guide to Wildemount" },
      { abbr: "MOT", name: "Mythic Odysseys of Theros" },
      { abbr: "TCE", name: "Tasha's Cauldron of Everything" },
      { abbr: "FTD", name: "Fizban's Treasury of Dragons" },
      { abbr: "SCC", name: "Strixhaven: A Curriculum of Chaos" },
      { abbr: "MPMM", name: "Mordenkainen Presents: Monsters of the Multiverse" },
      { abbr: "AAG", name: "Astral Adventurer's Guide" },
      { abbr: "BMT", name: "The Book of Many Things" },
    ],
    "2024": [
      { abbr: "XPHB", name: "Player's Handbook (2024)" },
      { abbr: "XDMG", name: "Dungeon Master's Guide (2024)" },
      { abbr: "XMM", name: "Monster Manual (2025)" },
    ],
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const year = game.settings.get("character-mancer", "rulesetYear") ?? "any";
    const allowedRaw = game.settings.get("character-mancer", "allowedSources") ?? "";
    const allowed = allowedRaw ? allowedRaw.split(",").map((s) => s.trim().toUpperCase()) : [];

    const mark = (books) =>
      books.map((b) => ({
        ...b,
        displayAbbr: CMancerLoader.displayAbbr(b.abbr),
        checked: allowed.length === 0 || allowed.includes(b.abbr),
      }));

    const disabled = CMancerLoader._disabledPackSet();
    const packRow = (p) => ({
      key: "pack~" + p.abbr.replace(/\./g, "~"),
      label: p.label,
      name: p.name,
      count: p.count,
      checked: !disabled.has(p.abbr),
    });
    const allPacks = await CMancerLoader.scanSources();

    return {
      ...context,
      year,
      books2014: mark(CharacterMancerSettings.BOOKS["2014"]),
      books2024: mark(CharacterMancerSettings.BOOKS["2024"]),
      packs2014: allPacks.filter((s) => s.year !== "2024").map(packRow),
      packs2024: allPacks.filter((s) => s.year === "2024").map(packRow),
      show2014: year !== "2024",
      show2024: year !== "2014",
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const root = this.element;
    const yearSelect = root.querySelector("[name='year']");
    yearSelect?.addEventListener("change", (ev) => {
      const y = ev.target.value;
      root.querySelectorAll(".cm-book-group[data-year='2014']").forEach((el) => {
        el.style.display = y === "2024" ? "none" : "";
      });
      root.querySelectorAll(".cm-book-group[data-year='2024']").forEach((el) => {
        el.style.display = y === "2014" ? "none" : "";
      });
    });
  }

  /** @this {CharacterMancerSettings} */
  static #selectAll(event, target) {
    const y = target.dataset.year;
    this.element
      .querySelectorAll(`.cm-book-group[data-year='${y}']:not(.cm-pack-group) input[type='checkbox']`)
      .forEach((el) => {
        el.checked = true;
      });
  }

  /** @this {CharacterMancerSettings} */
  static #selectNone(event, target) {
    const y = target.dataset.year;
    this.element
      .querySelectorAll(`.cm-book-group[data-year='${y}']:not(.cm-pack-group) input[type='checkbox']`)
      .forEach((el) => {
        el.checked = false;
      });
  }

  /** @this {CharacterMancerSettings} */
  static #packAll(event, target) {
    const y = target.dataset.year;
    this.element
      .querySelectorAll(`.cm-pack-group[data-year='${y}'] input[type='checkbox']`)
      .forEach((el) => {
        el.checked = true;
      });
  }

  /** @this {CharacterMancerSettings} */
  static #packNone(event, target) {
    const y = target.dataset.year;
    this.element
      .querySelectorAll(`.cm-pack-group[data-year='${y}'] input[type='checkbox']`)
      .forEach((el) => {
        el.checked = false;
      });
  }

  /**
   * @this {CharacterMancerSettings}
   * @param {SubmitEvent} event
   * @param {HTMLFormElement} form
   * @param {FormDataExtended} formData
   */
  static async #onSubmit(event, form, formData) {
    const data = formData.object;
    const year = data.year;

    const relevant =
      year === "any"
        ? [...CharacterMancerSettings.BOOKS["2014"], ...CharacterMancerSettings.BOOKS["2024"]]
        : CharacterMancerSettings.BOOKS[year] ?? [];

    const checked = relevant.filter((b) => data[b.abbr] === true).map((b) => b.abbr);
    const allChecked = checked.length === relevant.length;

    await game.settings.set("character-mancer", "rulesetYear", year);
    await game.settings.set(
      "character-mancer",
      "allowedSources",
      allChecked ? "" : checked.join(",")
    );

    const disabledPacks = Object.entries(data)
      .filter(([k, v]) => k.startsWith("pack~") && v !== true)
      .map(([k]) => k.slice(5).replace(/~/g, "."));
    await game.settings.set("character-mancer", "disabledPacks", disabledPacks.join(","));

    CMancerLoader.clearCache();
    ui.notifications.info("Character Mancer: source restrictions saved.");
  }
}
