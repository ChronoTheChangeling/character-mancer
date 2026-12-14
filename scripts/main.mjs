/**
 * Character Mancer — ESM entry. Loads legacy classic scripts in order so
 * existing global classes keep working, then registers the module API.
 */
const BASE = "modules/character-mancer/";
const CLASSIC = [
  "scripts/data/CompendiumLoader.js",
  "scripts/data/FeatureBuilder.js",
  "scripts/data/OptionalFeatures.js",
  "scripts/app/CharacterMancerSettings.js",
  "scripts/app/CharacterMancerApp.js",
  "scripts/app/CharacterMancerLevelUpApp.js",
  "scripts/app/CustomStatBlockApp.js",
  "scripts/main.js",
];

function loadClassic(src) {
  return new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = BASE + src;
    el.async = false;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(el);
  });
}

for (const src of CLASSIC) {
  await loadClassic(src);
}

console.log("character-mancer | ESM bootstrap loaded classic scripts");
