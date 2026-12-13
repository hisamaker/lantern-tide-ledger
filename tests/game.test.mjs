// Lantern Tide Ledger — unit and integration tests.
// Run: node --test tests/game.test.mjs
// Coverage angles: equivalence partitions and boundary values for every
// rule, decision tables for cast grades / grades / shop outcomes, state
// transitions of the fight, error guessing (NaN, negatives, overflow),
// data-table integrity, and full-day auto-player balance simulations.

import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  COIN_QUOTA,
  DAY_SECONDS,
  PHASES,
  RARITY_LABELS,
  SPECIES,
  SPOTS,
  UPGRADES,
  speciesById,
} from "../game/src/fish-data.js";
import {
  BITE_WINDOW_SECONDS,
  biteDelay,
  biteTable,
  buyUpgrade,
  castDistance,
  castGrade,
  catchCoins,
  catchScore,
  clamp,
  createFight,
  createRng,
  dayGrade,
  depthMatch,
  lerp,
  phaseForElapsed,
  pickSpecies,
  reelSpeed,
  rollCatch,
  simulateDay,
  spotUnlocked,
  stepFight,
  upgradeCost,
} from "../game/src/engine.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// --- Data table integrity ----------------------------------------------------

test("18 species with unique ids and names", () => {
  assert.equal(SPECIES.length, 18);
  assert.equal(new Set(SPECIES.map((s) => s.id)).size, 18);
  assert.equal(new Set(SPECIES.map((s) => s.name)).size, 18);
});

test("every species references valid spots, phases, rarity and ranges", () => {
  const phaseIds = new Set(PHASES.map((p) => p.id));
  for (const s of SPECIES) {
    assert.ok(s.spots.length >= 1, s.id);
    for (const spot of s.spots) assert.ok(spot >= 0 && spot < SPOTS.length, s.id);
    assert.ok(s.depth[0] < s.depth[1], s.id);
    assert.ok(s.weight[0] > 0 && s.weight[0] < s.weight[1], s.id);
    assert.ok(s.rarity >= 1 && s.rarity <= 5, s.id);
    assert.ok(s.valuePerKg > 0 && s.strength > 0, s.id);
    for (const phase of s.phases) assert.ok(phaseIds.has(phase), s.id);
    for (const color of [s.body, s.fin, s.belly]) assert.match(color, /^#[0-9a-f]{6}$/i, s.id);
  }
});

test("every spot has at least three catchable species and a sane depth", () => {
  SPOTS.forEach((spot, index) => {
    const local = SPECIES.filter((s) => s.spots.includes(index));
    assert.ok(local.length >= 3, spot.id);
    assert.ok(spot.maxDepth > 0 && spot.sweetDistance > 6, spot.id);
    // At least one species must be catchable inside the spot's own depth.
    assert.ok(local.some((s) => s.depth[0] <= spot.maxDepth), spot.id);
  });
});

test("rarity ladder: commons exist, legendaries are the heaviest", () => {
  assert.ok(SPECIES.some((s) => s.rarity === 1));
  assert.ok(SPECIES.some((s) => s.rarity === 5));
  const legendary = SPECIES.filter((s) => s.rarity === 5);
  for (const s of legendary) assert.ok(s.weight[1] >= 20, s.id);
  assert.equal(RARITY_LABELS.length, 6);
});

test("upgrades: four tracks, three rising costs, four effect labels", () => {
  assert.equal(UPGRADES.length, 4);
  for (const u of UPGRADES) {
    assert.equal(u.costs.length, 3, u.id);
    assert.ok(u.costs[0] < u.costs[1] && u.costs[1] < u.costs[2], u.id);
    assert.equal(u.effects.length, 4, u.id);
  }
});

test("speciesById finds and misses cleanly", () => {
  assert.equal(speciesById("kelp-lancer").name, "Kelp Lancer");
  assert.equal(speciesById("no-such-fish"), null);
});

// --- Primitives --------------------------------------------------------------

test("clamp partitions: below, inside, above, NaN, infinities", () => {
  assert.equal(clamp(-5, 0, 10), 0);
  assert.equal(clamp(0, 0, 10), 0);
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(10, 0, 10), 10);
  assert.equal(clamp(99, 0, 10), 10);
  assert.equal(clamp(Number.NaN, 0, 10), 0);
  assert.equal(clamp(Number.POSITIVE_INFINITY, 0, 10), 10);
});

test("lerp endpoints and midpoint, t clamped", () => {
  assert.equal(lerp(0, 10, 0), 0);
  assert.equal(lerp(0, 10, 1), 10);
  assert.equal(lerp(0, 10, 0.5), 5);
  assert.equal(lerp(0, 10, -3), 0);
  assert.equal(lerp(0, 10, 7), 10);
});

test("rng is deterministic per seed and stays in [0,1)", () => {
  const a = createRng(42);
  const b = createRng(42);
  for (let i = 0; i < 500; i += 1) {
    const value = a();
    assert.equal(value, b());
    assert.ok(value >= 0 && value < 1);
  }
  const c = createRng(43);
  assert.notEqual(createRng(42)(), c());
  assert.ok(createRng(0)() >= 0);
  assert.ok(createRng(-7)() >= 0);
});

test("rng distribution is roughly uniform", () => {
  const rng = createRng(1234);
  let sum = 0;
  const n = 20000;
  for (let i = 0; i < n; i += 1) sum += rng();
  const mean = sum / n;
  assert.ok(mean > 0.48 && mean < 0.52, `mean ${mean}`);
});

// --- Day phases ---------------------------------------------------------------

test("phase boundaries across the 240 second day", () => {
  assert.equal(DAY_SECONDS, 240);
  assert.equal(phaseForElapsed(0).id, "dawn");
  assert.equal(phaseForElapsed(59.9).id, "dawn");
  assert.equal(phaseForElapsed(60).id, "morning");
  assert.equal(phaseForElapsed(119.9).id, "morning");
  assert.equal(phaseForElapsed(120).id, "noon");
  assert.equal(phaseForElapsed(180).id, "dusk");
  assert.equal(phaseForElapsed(239.99).id, "dusk");
  assert.equal(phaseForElapsed(9999).id, "dusk");
  assert.equal(phaseForElapsed(-10).id, "dawn");
});

// --- Spots and depth ----------------------------------------------------------

test("spot unlock decision table", () => {
  assert.equal(spotUnlocked(0, 0), true);
  assert.equal(spotUnlocked(1, 0), true);
  assert.equal(spotUnlocked(2, 3), false);
  assert.equal(spotUnlocked(2, 4), true);
  assert.equal(spotUnlocked(3, 7), false);
  assert.equal(spotUnlocked(3, 8), true);
  assert.equal(spotUnlocked(3, 18), true);
  assert.equal(spotUnlocked(99, 18), false);
  assert.equal(spotUnlocked(-1, 18), false);
});

test("depthMatch: inside band, edges, fading outside, far away", () => {
  const s = speciesById("kelp-lancer"); // 4..10 m
  assert.equal(depthMatch(s, 4), 1);
  assert.equal(depthMatch(s, 7), 1);
  assert.equal(depthMatch(s, 10), 1);
  assert.equal(depthMatch(s, 2), 0.5);
  assert.equal(depthMatch(s, 12), 0.5);
  assert.equal(depthMatch(s, 0), 0);
  assert.equal(depthMatch(s, 14), 0);
  assert.equal(depthMatch(s, 30), 0);
});

test("biteTable excludes other spots and impossible depths", () => {
  const rows = biteTable({ spotIndex: 0, depth: 1.5, phaseId: "dawn", lureLevel: 0 });
  assert.ok(rows.length >= 3);
  for (const row of rows) assert.ok(row.species.spots.includes(0));
  assert.ok(!rows.some((r) => r.species.id === "gilded-leviathan"));
  const deep = biteTable({ spotIndex: 3, depth: 20, phaseId: "dusk", lureLevel: 0 });
  assert.ok(deep.some((r) => r.species.id === "gilded-leviathan"));
  assert.ok(deep.every((r) => r.weight > 0));
});

test("feeding phase and lure level shift bite weights the right way", () => {
  const weightOf = (rows, id) => rows.find((r) => r.species.id === id)?.weight || 0;
  const feeding = biteTable({ spotIndex: 0, depth: 2, phaseId: "dusk", lureLevel: 0 });
  const offHours = biteTable({ spotIndex: 0, depth: 2, phaseId: "noon", lureLevel: 0 });
  assert.ok(weightOf(feeding, "ember-koi") > weightOf(offHours, "ember-koi") * 3);
  const plain = biteTable({ spotIndex: 3, depth: 18, phaseId: "dusk", lureLevel: 0 });
  const glow = biteTable({ spotIndex: 3, depth: 18, phaseId: "dusk", lureLevel: 3 });
  assert.ok(weightOf(glow, "gilded-leviathan") > weightOf(plain, "gilded-leviathan") * 4);
});

test("pickSpecies always returns a local species or null", () => {
  const rng = createRng(99);
  for (let i = 0; i < 300; i += 1) {
    const picked = pickSpecies(rng, { spotIndex: 1, depth: 4, phaseId: "morning", lureLevel: 1 });
    assert.ok(picked && picked.spots.includes(1));
  }
});

test("commons bite far more often than legendaries", () => {
  const rng = createRng(7);
  const counts = new Map();
  for (let i = 0; i < 4000; i += 1) {
    const picked = pickSpecies(rng, { spotIndex: 3, depth: 16, phaseId: "dusk", lureLevel: 0 });
    counts.set(picked.rarity, (counts.get(picked.rarity) || 0) + 1);
  }
  assert.ok((counts.get(5) || 0) < 400, JSON.stringify([...counts]));
  assert.ok((counts.get(3) || 0) + (counts.get(4) || 0) > (counts.get(5) || 0));
});

// --- Catch rolls and economy ---------------------------------------------------

test("rollCatch stays inside the species range for every species", () => {
  const rng = createRng(2026);
  for (const species of SPECIES) {
    for (let i = 0; i < 200; i += 1) {
      const rolled = rollCatch(rng, species);
      assert.ok(rolled.weightKg >= species.weight[0] - 0.01, species.id);
      assert.ok(rolled.weightKg <= species.weight[1] + 0.01, species.id);
      assert.ok(rolled.lengthCm >= 14 && rolled.lengthCm <= 140, species.id);
      assert.equal(rolled.speciesId, species.id);
    }
  }
});

test("trophy fish are rare but possible", () => {
  const rng = createRng(555);
  const species = speciesById("copper-bream");
  let trophies = 0;
  for (let i = 0; i < 2000; i += 1) if (rollCatch(rng, species).trophy) trophies += 1;
  assert.ok(trophies > 0 && trophies < 300, `trophies ${trophies}`);
});

test("catchCoins: floor, lantern bonus, trophy bonus, monotonic in weight", () => {
  const species = speciesById("copper-bream");
  const small = { speciesId: species.id, weightKg: 0.01, lengthCm: 15, trophy: false };
  assert.equal(catchCoins(small, species, 0), 3);
  const normal = { speciesId: species.id, weightKg: 2, lengthCm: 50, trophy: false };
  const trophy = { ...normal, trophy: true };
  assert.ok(catchCoins(normal, species, 3) > catchCoins(normal, species, 0));
  assert.ok(catchCoins(trophy, species, 0) > catchCoins(normal, species, 0) * 1.4);
  assert.ok(catchCoins({ ...normal, weightKg: 3 }, species, 0) > catchCoins(normal, species, 0));
  // Out-of-range lantern levels clamp instead of crashing.
  assert.equal(catchCoins(normal, species, 99), catchCoins(normal, species, 3));
});

test("catchScore rewards rarity, trophy and new species", () => {
  const common = speciesById("sunscale-dace");
  const rare = speciesById("glassfin");
  const info = { speciesId: common.id, weightKg: 1, lengthCm: 40, trophy: false };
  assert.ok(catchScore(info, rare, 100, false) > catchScore(info, common, 100, false));
  assert.ok(catchScore({ ...info, trophy: true }, common, 100, false) > catchScore(info, common, 100, false));
  assert.ok(catchScore(info, common, 100, true) > catchScore(info, common, 100, false));
});

// --- Casting -------------------------------------------------------------------

test("castDistance maps power to metres with clamping", () => {
  assert.equal(castDistance(0), 6);
  assert.equal(castDistance(100), 44);
  assert.equal(castDistance(50), 25);
  assert.equal(castDistance(-20), 6);
  assert.equal(castDistance(400), 44);
});

test("castGrade decision table around each sweet ring", () => {
  SPOTS.forEach((spot, index) => {
    assert.equal(castGrade(spot.sweetDistance, index).id, "perfect");
    assert.equal(castGrade(spot.sweetDistance + 2.5, index).id, "perfect");
    assert.equal(castGrade(spot.sweetDistance + 2.6, index).id, "good");
    assert.equal(castGrade(spot.sweetDistance + 7, index).id, "good");
    assert.equal(castGrade(spot.sweetDistance + 7.1, index).id, "wide");
    assert.equal(castGrade(spot.sweetDistance + 14, index).id, "wide");
    assert.equal(castGrade(spot.sweetDistance + 14.1, index).id, "far");
    assert.equal(castGrade(spot.sweetDistance - 20, index).id, "far");
  });
  const perfect = castGrade(SPOTS[0].sweetDistance, 0);
  const far = castGrade(44, 0);
  assert.ok(perfect.biteFactor < far.biteFactor);
});

test("biteDelay: perfect casts and glow lures bite sooner, always positive", () => {
  const perfect = castGrade(SPOTS[1].sweetDistance, 1);
  const far = castGrade(44, 1);
  const mean = (grade, lureLevel) => {
    const rng = createRng(31);
    let sum = 0;
    for (let i = 0; i < 500; i += 1) {
      sum += biteDelay(rng, { grade, lureLevel, depth: 4, spotIndex: 1 });
    }
    return sum / 500;
  };
  assert.ok(mean(perfect, 0) < mean(far, 0));
  assert.ok(mean(perfect, 3) < mean(perfect, 0) * 0.6);
  const rng = createRng(3);
  for (let i = 0; i < 200; i += 1) {
    assert.ok(biteDelay(rng, { grade: perfect, lureLevel: 3, depth: 8, spotIndex: 1 }) >= 0.7);
  }
  assert.ok(BITE_WINDOW_SECONDS > 0.5 && BITE_WINDOW_SECONDS < 1.5);
});

// --- The fight -------------------------------------------------------------------

function fightAt(speciesId, distance = 26) {
  const species = speciesById(speciesId);
  const info = { speciesId, weightKg: 2, lengthCm: 50, trophy: false };
  return createFight(info, species, distance);
}

test("createFight starts calm with sane state", () => {
  const fight = fightAt("pebble-perch");
  assert.equal(fight.phase, "calm");
  assert.equal(fight.outcome, null);
  assert.equal(fight.stamina, 100);
  assert.ok(fight.tension > 0 && fight.tension < 50);
  assert.ok(createFight({ speciesId: "x" }, speciesById("pebble-perch"), 1).distance >= 4);
});

test("holding reels in and builds tension; releasing sheds it", () => {
  const fight = fightAt("pebble-perch");
  const startDistance = fight.distance;
  for (let i = 0; i < 30; i += 1) stepFight(fight, { holding: true, dt: 1 / 30, rodLevel: 0, reelLevel: 0 });
  assert.ok(fight.distance < startDistance);
  const peak = fight.tension;
  for (let i = 0; i < 30; i += 1) stepFight(fight, { holding: false, dt: 1 / 30, rodLevel: 0, reelLevel: 0 });
  assert.ok(fight.tension < peak);
});

test("surge cycle visits warning before surge, then returns to calm", () => {
  const fight = fightAt("kelp-lancer", 40);
  const seen = [];
  for (let i = 0; i < 30 * 20 && !fight.outcome; i += 1) {
    stepFight(fight, { holding: fight.tension < 40, dt: 1 / 30, rodLevel: 3, reelLevel: 0 });
    if (seen[seen.length - 1] !== fight.phase) seen.push(fight.phase);
  }
  assert.ok(seen.includes("warning") && seen.includes("surge"));
  assert.ok(seen.indexOf("warning") < seen.indexOf("surge"));
});

test("holding through everything snaps the line", () => {
  const fight = fightAt("storm-marlin", 44);
  let guard = 0;
  while (!fight.outcome && guard < 30 * 60) {
    stepFight(fight, { holding: true, dt: 1 / 30, rodLevel: 0, reelLevel: 0 });
    guard += 1;
  }
  assert.equal(fight.outcome, "snapped");
  assert.equal(fight.tension, 100);
});

test("never holding lets the fish shake free on slack", () => {
  const fight = fightAt("pebble-perch", 20);
  let guard = 0;
  while (!fight.outcome && guard < 30 * 60) {
    stepFight(fight, { holding: false, dt: 1 / 30, rodLevel: 0, reelLevel: 0 });
    guard += 1;
  }
  assert.equal(fight.outcome, "escaped");
});

test("a competent angler lands a common fish quickly", () => {
  const fight = fightAt("copper-bream", 26);
  let guard = 0;
  while (!fight.outcome && guard < 30 * 60) {
    const holding = fight.phase !== "surge" && fight.tension < 78;
    stepFight(fight, { holding, dt: 1 / 30, rodLevel: 0, reelLevel: 0 });
    guard += 1;
  }
  assert.equal(fight.outcome, "landed");
  assert.ok(fight.elapsed < 30, `elapsed ${fight.elapsed}`);
});

test("upgraded gear fights measurably better than starter gear", () => {
  const land = (rodLevel, reelLevel) => {
    const fight = fightAt("harbor-warden", 34);
    let guard = 0;
    while (!fight.outcome && guard < 30 * 90) {
      const holding = fight.phase !== "surge" && fight.tension < 82;
      stepFight(fight, { holding, dt: 1 / 30, rodLevel, reelLevel });
      guard += 1;
    }
    return fight;
  };
  const starter = land(0, 0);
  const upgraded = land(3, 3);
  assert.equal(upgraded.outcome, "landed");
  if (starter.outcome === "landed") assert.ok(upgraded.elapsed < starter.elapsed);
});

test("fight state stays bounded under random input (no NaN, no runaway)", () => {
  const rng = createRng(8080);
  for (const species of SPECIES) {
    const fight = fightAt(species.id, 30);
    for (let i = 0; i < 30 * 90 && !fight.outcome; i += 1) {
      stepFight(fight, { holding: rng() < 0.55, dt: 1 / 30, rodLevel: 1, reelLevel: 1 });
      assert.ok(Number.isFinite(fight.tension) && fight.tension >= 0 && fight.tension <= 100);
      assert.ok(Number.isFinite(fight.distance) && fight.distance >= 0 && fight.distance <= 60);
      assert.ok(fight.stamina >= 0 && fight.stamina <= 100);
    }
    assert.ok(fight.outcome !== null, `${species.id} fight never ended`);
  }
});

test("finished fights are inert; huge dt is clamped", () => {
  const clamped = fightAt("pebble-perch", 20);
  stepFight(clamped, { holding: true, dt: 5, rodLevel: 0, reelLevel: 0 });
  assert.ok(clamped.elapsed <= 0.1 + 1e-9);
  const fight = fightAt("pebble-perch", 4);
  fight.distance = 1.6;
  stepFight(fight, { holding: true, dt: 1 / 30, rodLevel: 0, reelLevel: 3 });
  assert.equal(fight.outcome, "landed");
  const snapshot = { ...fight };
  stepFight(fight, { holding: true, dt: 1, rodLevel: 0, reelLevel: 0 });
  assert.deepEqual({ ...fight }, snapshot);
});

test("reelSpeed rises with level and clamps", () => {
  assert.ok(reelSpeed(0) < reelSpeed(1));
  assert.ok(reelSpeed(1) < reelSpeed(2));
  assert.ok(reelSpeed(2) < reelSpeed(3));
  assert.equal(reelSpeed(99), reelSpeed(3));
  assert.equal(reelSpeed(-2), reelSpeed(0));
});

// --- Shop ------------------------------------------------------------------------

test("upgradeCost by level, null when maxed or unknown", () => {
  assert.equal(upgradeCost("rod", 0), UPGRADES[0].costs[0]);
  assert.equal(upgradeCost("rod", 2), UPGRADES[0].costs[2]);
  assert.equal(upgradeCost("rod", 3), null);
  assert.equal(upgradeCost("rod", 9), null);
  assert.equal(upgradeCost("submarine", 0), null);
});

test("buyUpgrade decision table: success, too poor, maxed, exact coins", () => {
  const gear = { rod: 0, reel: 0, lure: 0, lantern: 0 };
  const cost = upgradeCost("reel", 0);
  const bought = buyUpgrade(cost, gear, "reel");
  assert.equal(bought.ok, true);
  assert.equal(bought.wallet, 0);
  assert.equal(bought.gear.reel, 1);
  assert.equal(gear.reel, 0, "input gear must not mutate");

  const poor = buyUpgrade(cost - 1, gear, "reel");
  assert.equal(poor.ok, false);
  assert.equal(poor.reason, "coins");
  assert.equal(poor.wallet, cost - 1);

  const maxed = buyUpgrade(99999, { ...gear, rod: 3 }, "rod");
  assert.equal(maxed.ok, false);
  assert.equal(maxed.reason, "maxed");
  assert.equal(maxed.wallet, 99999);
});

// --- Day grade ---------------------------------------------------------------------

test("dayGrade decision table", () => {
  assert.equal(dayGrade({ coinsEarned: COIN_QUOTA, score: 0, journalCount: 10, catchCount: 9 }).grade, "S");
  assert.equal(dayGrade({ coinsEarned: COIN_QUOTA + 500, score: 0, journalCount: 9, catchCount: 9 }).grade, "A");
  assert.equal(dayGrade({ coinsEarned: 0, score: 1600, journalCount: 3, catchCount: 4 }).grade, "A");
  assert.equal(dayGrade({ coinsEarned: COIN_QUOTA * 0.6, score: 0, journalCount: 2, catchCount: 2 }).grade, "B");
  assert.equal(dayGrade({ coinsEarned: 0, score: 0, journalCount: 2, catchCount: 8 }).grade, "B");
  assert.equal(dayGrade({ coinsEarned: 100, score: 0, journalCount: 1, catchCount: 3 }).grade, "C");
  assert.equal(dayGrade({ coinsEarned: 0, score: 0, journalCount: 0, catchCount: 0 }).grade, "D");
  assert.equal(dayGrade({ coinsEarned: COIN_QUOTA - 1, score: 0, journalCount: 18, catchCount: 20 }).grade, "A");
});

// --- Full-day balance simulations ---------------------------------------------------

test("auto-player finishes days with a healthy catch rate", () => {
  const rows = [];
  for (let seed = 1; seed <= 60; seed += 1) rows.push(simulateDay(seed * 7919));
  const avg = (key) => rows.reduce((sum, r) => sum + r[key], 0) / rows.length;
  assert.ok(avg("catchCount") >= 8 && avg("catchCount") <= 20, `catch ${avg("catchCount")}`);
  assert.ok(avg("journalCount") >= 5, `journal ${avg("journalCount")}`);
  assert.ok(avg("coinsEarned") >= COIN_QUOTA * 0.7, `coins ${avg("coinsEarned")}`);
  // The quota should be beatable but not automatic for a competent bot;
  // a human is slower, so this band keeps the day challenging, not hopeless.
  const quotaRate = rows.filter((r) => r.coinsEarned >= COIN_QUOTA).length / rows.length;
  assert.ok(quotaRate >= 0.25 && quotaRate <= 0.95, `quota rate ${quotaRate}`);
  for (const row of rows) {
    assert.ok(row.casts >= row.catchCount);
    assert.ok(row.wallet >= 0);
    assert.ok(["S", "A", "B", "C", "D"].includes(row.grade));
  }
});

test("simulateDay is deterministic per seed", () => {
  assert.deepEqual(simulateDay(424242), simulateDay(424242));
  assert.notDeepEqual(simulateDay(1), simulateDay(2));
});

test("shorter days catch proportionally less (no time travel)", () => {
  const full = simulateDay(777);
  const half = simulateDay(777, { daySeconds: DAY_SECONDS / 2 });
  assert.ok(half.casts <= full.casts);
});

// --- Repository shape (offline, self-contained) --------------------------------------

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(path));
    else out.push(path);
  }
  return out;
}

test("game/ contains no network URLs anywhere", () => {
  for (const file of walk(join(root, "game"))) {
    const text = readFileSync(file, "utf8");
    assert.ok(!/https?:\/\//.test(text), file);
  }
});

test("index.html loads only local files that exist", () => {
  const html = readFileSync(join(root, "game", "index.html"), "utf8");
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length >= 2);
  for (const ref of refs) {
    if (ref.startsWith("data:")) continue;
    assert.ok(!ref.startsWith("/") && !ref.includes(":"), ref);
    assert.ok(statSync(join(root, "game", ref)).isFile(), ref);
  }
});

test("every module import in game/ resolves inside game/", () => {
  for (const file of walk(join(root, "game")).filter((f) => f.endsWith(".js"))) {
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(/from\s+"([^"]+)"/g)) {
      assert.ok(match[1].startsWith("./"), `${file}: ${match[1]}`);
      assert.ok(statSync(join(dirname(file), match[1])).isFile(), match[1]);
    }
  }
});

test("screen text is English-only (no CJK in game files)", () => {
  for (const file of walk(join(root, "game"))) {
    const text = readFileSync(file, "utf8");
    assert.ok(!/[぀-ヿ㐀-鿿]/.test(text), file);
  }
});

test("screenshots, when present, meet size caps", () => {
  const dir = join(root, "screenshots");
  const shots = readdirSync(dir).filter((f) => /\.(jpg|png)$/.test(f));
  if (shots.length === 0) return; // taken after final code, checked then
  assert.ok(shots.length >= 3 && shots.length <= 4);
  for (const shot of shots) {
    assert.ok(statSync(join(dir, shot)).size <= 262144, shot);
  }
});
