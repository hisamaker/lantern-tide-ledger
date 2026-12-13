// Lantern Tide Ledger — pure game rules.
// No DOM, no timers, no ambient randomness: every function takes its inputs
// (including a seeded rng) so the browser game, the unit tests and the
// auto-player balance simulations all exercise exactly the same rules.

import {
  COIN_QUOTA,
  DAY_SECONDS,
  PHASES,
  RARITY_WEIGHTS,
  SPECIES,
  SPOTS,
  UPGRADES,
} from "./fish-data.js";

export function clamp(value, lo, hi) {
  if (Number.isNaN(value)) return lo;
  return Math.min(hi, Math.max(lo, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * clamp(t, 0, 1);
}

// Small deterministic PRNG (mulberry32). Same seed, same stream, everywhere.
export function createRng(seed) {
  let state = (Math.floor(Math.abs(seed)) || 1) >>> 0;
  return function rng() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function phaseForElapsed(elapsedSeconds) {
  const t = clamp(elapsedSeconds, 0, DAY_SECONDS - 0.001);
  const index = Math.floor((t / DAY_SECONDS) * PHASES.length);
  return PHASES[clamp(index, 0, PHASES.length - 1)];
}

export function spotUnlocked(spotIndex, journalCount) {
  const spot = SPOTS[spotIndex];
  if (!spot) return false;
  return journalCount >= spot.unlockSpecies;
}

// How well a lure depth matches a species' preferred band: 1 inside the
// band, fading to 0 four metres outside it.
export function depthMatch(species, depth) {
  const [lo, hi] = species.depth;
  if (depth >= lo && depth <= hi) return 1;
  const outside = depth < lo ? lo - depth : depth - hi;
  return clamp(1 - outside / 4, 0, 1);
}

// Species that can bite here and now, with their relative weights. Depth,
// feeding phase and lure quality all shift the odds; a species far outside
// its band never bites at all.
export function biteTable({ spotIndex, depth, phaseId, lureLevel }) {
  const rows = [];
  for (const species of SPECIES) {
    if (!species.spots.includes(spotIndex)) continue;
    const match = depthMatch(species, depth);
    if (match <= 0.02) continue;
    let weight = RARITY_WEIGHTS[species.rarity] * (0.25 + 0.75 * match);
    if (!species.phases.includes(phaseId)) weight *= 0.18;
    // A better lure mostly helps the rare end of the table.
    weight *= 1 + lureLevel * 0.55 * (species.rarity - 1);
    rows.push({ species, weight });
  }
  return rows;
}

export function pickSpecies(rng, options) {
  const rows = biteTable(options);
  if (rows.length === 0) return null;
  const total = rows.reduce((sum, row) => sum + row.weight, 0);
  let roll = rng() * total;
  for (const row of rows) {
    roll -= row.weight;
    if (roll <= 0) return row.species;
  }
  return rows[rows.length - 1].species;
}

// Roll one hooked fish: weight skewed toward the small end, length derived
// from weight so the two numbers always agree with each other.
export function rollCatch(rng, species) {
  const [lo, hi] = species.weight;
  const skew = Math.pow(rng(), 1.6);
  const weightKg = lo + (hi - lo) * skew;
  const lengthCm = Math.round(14 + Math.cbrt(weightKg) * 34 + rng() * 3);
  return {
    speciesId: species.id,
    weightKg: Math.round(weightKg * 100) / 100,
    lengthCm,
    // Trophy fish: top 8% of the species' weight range.
    trophy: weightKg >= lo + (hi - lo) * 0.92,
  };
}

export function catchCoins(catchInfo, species, lanternLevel) {
  const priceBonus = 1 + [0, 0.15, 0.32, 0.55][clamp(lanternLevel, 0, 3)];
  const trophyBonus = catchInfo.trophy ? 1.6 : 1;
  const raw = catchInfo.weightKg * species.valuePerKg * priceBonus * trophyBonus;
  return Math.max(3, Math.round(raw));
}

export function catchScore(catchInfo, species, coins, isNewSpecies) {
  let score = coins + Math.round(catchInfo.weightKg * 12) + species.rarity * 30;
  if (catchInfo.trophy) score += 120;
  if (isNewSpecies) score += 75;
  return score;
}

// Cast power 0..100 maps to distance; the spot's sweet ring rewards landing
// close to it with faster, rarer bites.
export function castDistance(power) {
  return 6 + (clamp(power, 0, 100) / 100) * 38;
}

export function castGrade(distance, spotIndex) {
  const sweet = SPOTS[spotIndex].sweetDistance;
  const off = Math.abs(distance - sweet);
  if (off <= 2.5) return { id: "perfect", label: "Perfect cast!", biteFactor: 0.55 };
  if (off <= 7) return { id: "good", label: "Good cast", biteFactor: 0.8 };
  if (off <= 14) return { id: "wide", label: "Wide cast", biteFactor: 1.1 };
  return { id: "far", label: "Off the mark", biteFactor: 1.45 };
}

// Seconds until a bite, before the bite window opens. Deeper spots and
// better lures both matter; the rng keeps it from feeling metronomic.
export function biteDelay(rng, { grade, lureLevel, depth, spotIndex }) {
  const lureFactor = [1, 0.78, 0.6, 0.45][clamp(lureLevel, 0, 3)];
  const depthFactor = 1 + (depth / SPOTS[spotIndex].maxDepth) * 0.35;
  const base = 3.2 + rng() * 4.0;
  return Math.max(0.7, base * grade.biteFactor * lureFactor * depthFactor);
}

export const BITE_WINDOW_SECONDS = 0.95;

// --- The fight -------------------------------------------------------------
// State: distance (m of line out), tension 0..100, fish stamina 0..100,
// surge clock. The fish telegraphs a surge, surges, then rests. Holding to
// reel gains line and builds tension; releasing sheds tension but lets the
// fish run. Snap at 100 tension, escape after long slack, land at 1.5 m.

export function createFight(catchInfo, species, distance) {
  return {
    speciesId: species.id,
    strength: species.strength,
    distance: Math.max(4, distance),
    tension: 18,
    stamina: 100,
    phase: "calm", // calm -> warning -> surge -> calm ...
    phaseTime: 1.6 + species.strength * 0.4,
    slackTime: 0,
    elapsed: 0,
    outcome: null, // "landed" | "snapped" | "escaped"
    catchInfo,
  };
}

const REEL_SPEEDS = [3.2, 4.1, 5.1, 6.3];
const ROD_TENSION = [1, 0.82, 0.66, 0.52];

export function reelSpeed(reelLevel) {
  return REEL_SPEEDS[clamp(reelLevel, 0, 3)];
}

export function stepFight(fight, { holding, dt, rodLevel, reelLevel }) {
  if (fight.outcome) return fight;
  const step = clamp(dt, 0, 0.1);
  fight.elapsed += step;

  // Surge cycle: calm, a short telegraphed warning, then the surge itself.
  fight.phaseTime -= step;
  if (fight.phaseTime <= 0) {
    if (fight.phase === "calm") {
      fight.phase = "warning";
      fight.phaseTime = 0.65;
    } else if (fight.phase === "warning") {
      fight.phase = "surge";
      fight.phaseTime = 0.9 + fight.strength * 0.35;
    } else {
      fight.phase = "calm";
      // A tired fish surges less often.
      fight.phaseTime = 1.5 + (100 - fight.stamina) / 45 + fight.strength * 0.3;
    }
  }
  const surging = fight.phase === "surge";
  const tired = 1 - fight.stamina / 160; // 0.375 fresh .. 1 exhausted

  if (holding) {
    const gain = reelSpeed(reelLevel) * (surging ? 0.25 : 0.65 + 0.55 * tired);
    fight.distance -= gain * step;
    const tensionRate = (surging ? 38 : 13) * fight.strength * ROD_TENSION[clamp(rodLevel, 0, 3)];
    fight.tension += tensionRate * step;
    fight.stamina -= (surging ? 3.5 : 8.5) * step;
    fight.slackTime = 0;
  } else {
    fight.tension -= 26 * step;
    const run = (surging ? 2.6 : 0.55) * fight.strength * (1.15 - tired * 0.6);
    fight.distance += run * step;
    fight.stamina += (surging ? -2 : 1.6) * step;
    if (fight.tension < 6) fight.slackTime += step;
    else fight.slackTime = 0;
  }

  fight.tension = clamp(fight.tension, 0, 100);
  fight.stamina = clamp(fight.stamina, 0, 100);
  fight.distance = clamp(fight.distance, 0, 60);

  if (fight.tension >= 100) fight.outcome = "snapped";
  else if (fight.slackTime > 2.6) fight.outcome = "escaped";
  else if (fight.distance <= 1.5) fight.outcome = "landed";
  else if (fight.elapsed > 75) fight.outcome = "escaped";
  return fight;
}

// --- Shop ------------------------------------------------------------------

export function upgradeCost(upgradeId, currentLevel) {
  const upgrade = UPGRADES.find((u) => u.id === upgradeId);
  if (!upgrade || currentLevel >= upgrade.costs.length) return null;
  return upgrade.costs[currentLevel];
}

export function buyUpgrade(wallet, gear, upgradeId) {
  const level = gear[upgradeId] || 0;
  const cost = upgradeCost(upgradeId, level);
  if (cost === null) return { ok: false, reason: "maxed", wallet, gear };
  if (wallet < cost) return { ok: false, reason: "coins", wallet, gear };
  return {
    ok: true,
    reason: "bought",
    cost,
    wallet: wallet - cost,
    gear: { ...gear, [upgradeId]: level + 1 },
  };
}

// --- Day scoring -----------------------------------------------------------

export function dayGrade({ coinsEarned, score, journalCount, catchCount }) {
  const quotaMet = coinsEarned >= COIN_QUOTA;
  if (quotaMet && journalCount >= 10) return { grade: "S", title: "Ledger Master" };
  if (quotaMet || score >= 1600 || journalCount >= 12) return { grade: "A", title: "Harbor Favorite" };
  if (coinsEarned >= COIN_QUOTA * 0.6 || catchCount >= 8) return { grade: "B", title: "Steady Angler" };
  if (catchCount >= 3) return { grade: "C", title: "Getting the Hang of It" };
  return { grade: "D", title: "The Fish Win Today" };
}

// --- Auto-player (balance simulation, also used by tests) ------------------
// A competent bot: casts at the sweet ring, fishes a sensible depth, hooks
// on time, reels while calm and releases through surges, buys upgrades in a
// fixed order when affordable. If this bot cannot finish a day, a human
// cannot either; if it wins every day trivially, the game is too soft.

export function simulateDay(seed, options = {}) {
  const rng = createRng(seed);
  const daySeconds = options.daySeconds || DAY_SECONDS;
  let timeLeft = daySeconds;
  let wallet = 0;
  let coinsEarned = 0;
  let score = 0;
  let catchCount = 0;
  let lostCount = 0;
  let casts = 0;
  const journal = new Set();
  const gear = { rod: 0, reel: 0, lure: 0, lantern: 0 };
  const buyOrder = ["lure", "reel", "rod", "lantern", "lure", "reel", "rod", "lantern"];

  while (timeLeft > 12) {
    // Pick the deepest unlocked spot the bot can use.
    let spotIndex = 1;
    for (let i = SPOTS.length - 1; i >= 0; i -= 1) {
      if (spotUnlocked(i, journal.size)) { spotIndex = i; break; }
    }
    const spot = SPOTS[spotIndex];
    const depth = spot.maxDepth * (0.45 + rng() * 0.4);
    const grade = castGrade(spot.sweetDistance + (rng() - 0.5) * 5, spotIndex);
    casts += 1;
    timeLeft -= 1.2; // cast animation
    const phase = phaseForElapsed(daySeconds - timeLeft);
    const delay = biteDelay(rng, { grade, lureLevel: gear.lure, depth, spotIndex });
    timeLeft -= delay;
    if (timeLeft <= 0) break;
    // Hook timing: the bot occasionally misses the window.
    if (rng() < 0.08) { timeLeft -= 1; continue; }

    const species = pickSpecies(rng, { spotIndex, depth, phaseId: phase.id, lureLevel: gear.lure });
    if (!species) continue;
    const catchInfo = rollCatch(rng, species);
    const fight = createFight(catchInfo, species, castDistance(62));
    let guard = 0;
    while (!fight.outcome && guard < 4000) {
      const holding = fight.phase !== "surge" && fight.tension < 78;
      stepFight(fight, { holding, dt: 1 / 30, rodLevel: gear.rod, reelLevel: gear.reel });
      guard += 1;
    }
    timeLeft -= fight.elapsed + 1.5;
    if (fight.outcome === "landed") {
      const coins = catchCoins(catchInfo, species, gear.lantern);
      const isNew = !journal.has(species.id);
      journal.add(species.id);
      wallet += coins;
      coinsEarned += coins;
      score += catchScore(catchInfo, species, coins, isNew);
      catchCount += 1;
      for (const id of buyOrder) {
        const result = buyUpgrade(wallet, gear, id);
        if (result.ok) { wallet = result.wallet; Object.assign(gear, result.gear); }
      }
    } else {
      lostCount += 1;
    }
  }

  return {
    seed,
    casts,
    catchCount,
    lostCount,
    coinsEarned,
    wallet,
    score,
    journalCount: journal.size,
    gear: { ...gear },
    grade: dayGrade({ coinsEarned, score, journalCount: journal.size, catchCount }).grade,
  };
}
