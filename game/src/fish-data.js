// Lantern Tide Ledger — original species, spots and gear tables.
// Every name here was invented for this game. A species lists the spots it
// visits, the depth band it prefers, the day phases when it feeds, and the
// body plan the renderer draws (shape, pattern and colours).

export const DAY_SECONDS = 240;
export const COIN_QUOTA = 1800;

export const PHASES = [
  { id: "dawn", label: "Dawn", sky: ["#f7c98b", "#fdeeda"], sun: "#ffdf9e" },
  { id: "morning", label: "Morning", sky: ["#8fd3f4", "#e8f9ff"], sun: "#fff3b0" },
  { id: "noon", label: "Noon", sky: ["#5db9ec", "#dff6ff"], sun: "#ffffff" },
  { id: "dusk", label: "Dusk", sky: ["#7a6fb8", "#f6b17a"], sun: "#ffb37a" },
];

export const SPOTS = [
  {
    id: "reed-shallows",
    name: "Reed Shallows",
    tagline: "Warm reeds, eager small fish",
    maxDepth: 4,
    sweetDistance: 18,
    unlockSpecies: 0,
    water: ["#7fd8c9", "#1d7f86"],
    accent: "#2e9e6b",
  },
  {
    id: "stone-pier",
    name: "Stone Pier",
    tagline: "Pilings, shade and steady biters",
    maxDepth: 8,
    sweetDistance: 26,
    unlockSpecies: 0,
    water: ["#6fc7e8", "#14608f"],
    accent: "#3a7ca5",
  },
  {
    id: "kelp-deep",
    name: "Kelp Deep",
    tagline: "Tall kelp hides heavy fish",
    maxDepth: 14,
    sweetDistance: 32,
    unlockSpecies: 4,
    water: ["#4fb3a9", "#0c4a63"],
    accent: "#1f8a70",
  },
  {
    id: "lantern-channel",
    name: "Lantern Channel",
    tagline: "Deep current, rare lantern fish",
    maxDepth: 22,
    sweetDistance: 38,
    unlockSpecies: 8,
    water: ["#5b8fd6", "#122f63"],
    accent: "#e8a13a",
  },
];

// rarity 1 (common) .. 5 (legendary). weight in kg, value in coins per kg.
export const SPECIES = [
  { id: "sunscale-dace", name: "Sunscale Dace", spots: [0, 1], depth: [0.4, 2.2], phases: ["dawn", "morning", "noon"], rarity: 1, weight: [0.08, 0.45], valuePerKg: 42, strength: 0.55, shape: "slim", pattern: "stripe", body: "#f2c14e", fin: "#e07b39", belly: "#fff3d6" },
  { id: "reedwhisker", name: "Reedwhisker", spots: [0], depth: [0.8, 3.4], phases: ["dawn", "dusk"], rarity: 1, weight: [0.2, 0.9], valuePerKg: 38, strength: 0.7, shape: "round", pattern: "spots", body: "#8a9a5b", fin: "#5d6e3a", belly: "#e6e8c8" },
  { id: "pebble-perch", name: "Pebble Perch", spots: [0, 1], depth: [1.2, 4.5], phases: ["morning", "noon"], rarity: 1, weight: [0.25, 1.1], valuePerKg: 45, strength: 0.8, shape: "deep", pattern: "bars", body: "#c98f4e", fin: "#8a5a2b", belly: "#f7e3c3" },
  { id: "bubble-goby", name: "Bubble Goby", spots: [0, 1], depth: [0.3, 1.6], phases: ["dawn", "morning", "noon", "dusk"], rarity: 2, weight: [0.05, 0.3], valuePerKg: 130, strength: 0.45, shape: "round", pattern: "rings", body: "#7fd1e8", fin: "#3a9bc2", belly: "#eafcff" },
  { id: "pier-shadow", name: "Pier Shadow", spots: [1], depth: [2.5, 6.5], phases: ["dawn", "dusk"], rarity: 2, weight: [0.6, 2.4], valuePerKg: 56, strength: 1.05, shape: "slim", pattern: "stripe", body: "#4e6e8e", fin: "#2c4258", belly: "#c9d9e8" },
  { id: "copper-bream", name: "Copper Bream", spots: [1, 2], depth: [3, 8], phases: ["morning", "noon"], rarity: 2, weight: [0.8, 3.2], valuePerKg: 52, strength: 1.1, shape: "deep", pattern: "scales", body: "#d08a4a", fin: "#9c5a24", belly: "#ffe8c9" },
  { id: "tidepool-tetra", name: "Tidepool Tetra", spots: [0, 1], depth: [0.5, 2.8], phases: ["noon", "dusk"], rarity: 2, weight: [0.04, 0.22], valuePerKg: 170, strength: 0.4, shape: "slim", pattern: "stripe", body: "#e86a92", fin: "#b23a63", belly: "#ffe3ee" },
  { id: "mossback-carp", name: "Mossback Carp", spots: [0, 2], depth: [1.5, 5.5], phases: ["dawn", "morning"], rarity: 3, weight: [1.5, 5.5], valuePerKg: 48, strength: 1.35, shape: "round", pattern: "scales", body: "#6f8f57", fin: "#42592f", belly: "#e3ebc9" },
  { id: "kelp-lancer", name: "Kelp Lancer", spots: [2], depth: [4, 10], phases: ["morning", "noon", "dusk"], rarity: 3, weight: [1.2, 4.6], valuePerKg: 66, strength: 1.5, shape: "long", pattern: "stripe", body: "#2e8b74", fin: "#17594a", belly: "#d2f2e4" },
  { id: "gloom-eel", name: "Gloom Eel", spots: [2, 3], depth: [6, 14], phases: ["dusk", "dawn"], rarity: 3, weight: [0.9, 3.8], valuePerKg: 74, strength: 1.45, shape: "eel", pattern: "spots", body: "#4a4e7a", fin: "#2b2e52", belly: "#b9bde0" },
  { id: "saffron-ray", name: "Saffron Ray", spots: [1, 2], depth: [3.5, 9], phases: ["noon"], rarity: 3, weight: [2, 7], valuePerKg: 60, strength: 1.6, shape: "ray", pattern: "rings", body: "#e8b13a", fin: "#b57e1e", belly: "#fff0c9" },
  { id: "harbor-warden", name: "Harbor Warden", spots: [1, 3], depth: [4, 11], phases: ["dawn", "morning", "dusk"], rarity: 3, weight: [2.2, 8], valuePerKg: 58, strength: 1.75, shape: "deep", pattern: "bars", body: "#5b7a99", fin: "#33485e", belly: "#dbe7f2" },
  { id: "glassfin", name: "Glassfin", spots: [2, 3], depth: [7, 15], phases: ["morning", "noon"], rarity: 4, weight: [0.5, 1.8], valuePerKg: 190, strength: 1.2, shape: "slim", pattern: "rings", body: "#bfe8f2", fin: "#7fc4d8", belly: "#ffffff" },
  { id: "ember-koi", name: "Ember Koi", spots: [0, 3], depth: [1, 6], phases: ["dusk"], rarity: 4, weight: [1, 4.2], valuePerKg: 120, strength: 1.55, shape: "round", pattern: "spots", body: "#e85d3a", fin: "#a8321c", belly: "#ffe0d2" },
  { id: "abyss-lantern", name: "Abyss Lantern", spots: [3], depth: [12, 21], phases: ["dusk", "dawn"], rarity: 4, weight: [0.7, 2.6], valuePerKg: 230, strength: 1.5, shape: "round", pattern: "lantern", body: "#3a5a8c", fin: "#22385e", belly: "#cfe0ff" },
  { id: "storm-marlin", name: "Storm Marlin", spots: [3], depth: [5, 13], phases: ["morning", "noon"], rarity: 4, weight: [4, 14], valuePerKg: 82, strength: 2.15, shape: "long", pattern: "stripe", body: "#3a6ea8", fin: "#1e4470", belly: "#e2eefc" },
  { id: "moonlit-sturgeon", name: "Moonlit Sturgeon", spots: [2, 3], depth: [9, 18], phases: ["dusk", "dawn"], rarity: 5, weight: [6, 22], valuePerKg: 105, strength: 2.4, shape: "long", pattern: "scales", body: "#8e9bb8", fin: "#57627e", belly: "#eef1fa" },
  { id: "gilded-leviathan", name: "Gilded Leviathan", spots: [3], depth: [14, 22], phases: ["dawn", "dusk"], rarity: 5, weight: [10, 34], valuePerKg: 150, strength: 2.8, shape: "deep", pattern: "lantern", body: "#c9a227", fin: "#8a6d12", belly: "#fff3c4" },
];

export const RARITY_LABELS = ["", "Common", "Uncommon", "Rare", "Epic", "Legendary"];
export const RARITY_WEIGHTS = [0, 100, 46, 16, 4.5, 0.8];

export const UPGRADES = [
  {
    id: "rod",
    name: "Willow Rod",
    icon: "Rod",
    blurb: "Stronger line: tension rises slower",
    costs: [120, 300, 650],
    effects: ["Tension +0%", "Tension -18%", "Tension -34%", "Tension -48%"],
  },
  {
    id: "reel",
    name: "Brass Reel",
    icon: "Reel",
    blurb: "Faster retrieve while you hold",
    costs: [100, 260, 560],
    effects: ["Reel 3.2 m/s", "Reel 4.1 m/s", "Reel 5.1 m/s", "Reel 6.3 m/s"],
  },
  {
    id: "lure",
    name: "Glow Lure",
    icon: "Lure",
    blurb: "Quicker bites, rarer fish",
    costs: [110, 280, 600],
    effects: ["Bite wait 100%", "Bite wait 78%", "Bite wait 60%", "Bite wait 45%"],
  },
  {
    id: "lantern",
    name: "Harbor Lantern",
    icon: "Lamp",
    blurb: "Buyers pay more for your catch",
    costs: [140, 340, 720],
    effects: ["Sale price +0%", "Sale price +15%", "Sale price +32%", "Sale price +55%"],
  },
];

export function speciesById(id) {
  return SPECIES.find((s) => s.id === id) || null;
}
