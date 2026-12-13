// Lantern Tide Ledger — game controller.
// Owns the day state machine (title, aim, charging, casting, waiting, bite,
// fight, caught, result), keyboard and mouse input, the side panel
// (ledger / journal / shop) and the render loop. Rules live in engine.js.

import {
  COIN_QUOTA,
  DAY_SECONDS,
  RARITY_LABELS,
  SPECIES,
  SPOTS,
  UPGRADES,
  speciesById,
} from "./fish-data.js";
import {
  BITE_WINDOW_SECONDS,
  biteDelay,
  buyUpgrade,
  castDistance,
  castGrade,
  catchCoins,
  catchScore,
  clamp,
  createFight,
  createRng,
  dayGrade,
  phaseForElapsed,
  pickSpecies,
  rollCatch,
  spotUnlocked,
  stepFight,
  upgradeCost,
} from "./engine.js";
import { SoundBoard } from "./audio-synth.js";
import { VIEW, depthToY, distanceToX, drawFish, drawScene } from "./render.js";

const $ = (id) => document.getElementById(id);
const canvas = $("game-canvas");
const ctx = canvas.getContext("2d");
const sound = new SoundBoard();
const params = new URLSearchParams(location.search);
const shotMode = params.get("shot");

const G = {
  state: "title",
  paused: false,
  helpOpen: false,
  rng: createRng(Number(params.get("seed")) || (Date.now() % 1000000007)),
  time: 0,
  timeLeft: DAY_SECONDS,
  spotIndex: 0,
  aimPower: 46,
  chargeDir: 1,
  lure: null,
  lureDepth: 2,
  biteAt: 0,
  biteEndsAt: 0,
  jigReadyAt: 0,
  castGrade: null,
  hooked: null,
  holding: false,
  message: "",
  messageUntil: 0,
  wallet: 0,
  coinsEarned: 0,
  score: 0,
  catchCount: 0,
  lostCount: 0,
  totalWeight: 0,
  bestFish: null,
  journal: new Map(),
  log: [],
  gear: { rod: 0, reel: 0, lure: 0, lantern: 0 },
  ambientFish: [],
  particles: [],
  lastSurgePhase: "calm",
  reelClickAt: 0,
  frozen: Boolean(shotMode),
};

function say(text, seconds = 3.2) {
  G.message = text;
  G.messageUntil = G.time + seconds;
  $("instruction").textContent = text;
}

function instructionForState() {
  const spot = SPOTS[G.spotIndex];
  switch (G.state) {
    case "title": return "Press Start fishing, then hold Space or the mouse to charge your cast.";
    case "aim": return `${spot.name}: hold Space or the mouse to charge, release to cast into the sweet ring.`;
    case "charging": return "Charging… release to cast! Land in the golden sweet ring.";
    case "casting": return "Cast away…";
    case "waiting": return `Lure at ${G.lureDepth.toFixed(1)} m. W/S or wheel changes depth; tap Space to jig.`;
    case "bite": return "BITE! Press Space or click NOW to hook it!";
    case "fight": return "Hold to reel in. Release when it surges — watch the tension bar!";
    case "caught": return "A fine catch for the ledger. Keep fishing when ready.";
    case "result": return "The day is done. Fish another day whenever you like.";
    default: return "";
  }
}

function refreshInstruction() {
  $("instruction").textContent = instructionForState();
}

// --- Ambient fish ------------------------------------------------------------

function seedAmbientFish() {
  const local = SPECIES.filter((s) => s.spots.includes(G.spotIndex));
  G.ambientFish = [];
  for (let i = 0; i < 7; i += 1) {
    const species = local[i % local.length];
    const depth = clamp(
      (species.depth[0] + species.depth[1]) / 2,
      0.4,
      SPOTS[G.spotIndex].maxDepth,
    );
    G.ambientFish.push({
      species,
      x: 240 + G.rng() * 560,
      y: depthToY(depth, G.spotIndex) + (G.rng() - 0.5) * 26,
      size: 34 + G.rng() * 30,
      dir: G.rng() < 0.5 ? 1 : -1,
      speed: 9 + G.rng() * 15,
      phase: G.rng() * 6.28,
    });
  }
}

function updateAmbient(dt) {
  for (const fish of G.ambientFish) {
    fish.x += fish.dir * fish.speed * dt;
    if (fish.x > VIEW.width - 90) fish.dir = -1;
    if (fish.x < 215) fish.dir = 1;
  }
}

function splash(x, y, count = 16, spread = 90) {
  for (let i = 0; i < count; i += 1) {
    G.particles.push({
      x,
      y,
      vx: (G.rng() - 0.5) * spread,
      vy: -(40 + G.rng() * 110),
      r: 1.6 + G.rng() * 2.8,
      life: 0.9,
    });
  }
}

function updateParticles(dt) {
  for (const p of G.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 330 * dt;
    p.life -= dt * 1.15;
  }
  G.particles = G.particles.filter((p) => p.life > 0 && p.y < VIEW.height);
}

// --- Day flow ----------------------------------------------------------------

function resetDay() {
  G.state = "aim";
  G.paused = false;
  G.timeLeft = DAY_SECONDS;
  G.spotIndex = 0;
  G.aimPower = 46;
  G.lure = null;
  G.lureDepth = 2;
  G.hooked = null;
  G.holding = false;
  G.wallet = 0;
  G.coinsEarned = 0;
  G.score = 0;
  G.catchCount = 0;
  G.lostCount = 0;
  G.totalWeight = 0;
  G.bestFish = null;
  G.journal = new Map();
  G.log = [];
  G.gear = { rod: 0, reel: 0, lure: 0, lantern: 0 };
  G.message = "";
  hideOverlays();
  seedAmbientFish();
  renderPanel();
  refreshInstruction();
}

function hideOverlays() {
  for (const id of ["overlay-title", "overlay-caught", "overlay-result", "overlay-help", "overlay-pause"]) {
    $(id).classList.add("hidden");
  }
}

function endDay() {
  G.state = "result";
  G.hooked = null;
  G.lure = null;
  const { grade, title } = dayGrade({
    coinsEarned: G.coinsEarned,
    score: G.score,
    journalCount: G.journal.size,
    catchCount: G.catchCount,
  });
  $("result-grade").textContent = grade;
  $("result-title").textContent = title;
  $("result-line").textContent = G.coinsEarned >= COIN_QUOTA
    ? "Quota beaten — the harbor buyers are impressed."
    : "The ledger is closed for today. Tomorrow is another tide.";
  $("result-catch").textContent = String(G.catchCount);
  $("result-coins").textContent = `${G.coinsEarned} coins`;
  $("result-score").textContent = String(G.score);
  $("result-journal").textContent = `${G.journal.size} / ${SPECIES.length}`;
  $("result-best").textContent = G.bestFish
    ? `${G.bestFish.species.name} ${G.bestFish.catchInfo.weightKg.toFixed(2)} kg`
    : "—";
  $("result-quota").textContent = G.coinsEarned >= COIN_QUOTA ? "Beaten!" : `${G.coinsEarned} / ${COIN_QUOTA}`;
  hideOverlays();
  $("overlay-result").classList.remove("hidden");
  sound.dayEnd(grade);
  refreshInstruction();
  renderPanel();
}

// --- Casting, waiting, hooking ----------------------------------------------

function beginCharge() {
  if (G.state !== "aim") return;
  G.state = "charging";
  G.chargeDir = 1;
  refreshInstruction();
}

function releaseCast() {
  if (G.state !== "charging") return;
  const distance = castDistance(G.aimPower);
  G.castGrade = castGrade(distance, G.spotIndex);
  G.state = "casting";
  G.castEndsAt = G.time + 0.65;
  G.pendingLure = { distance, depth: G.lureDepth };
  sound.cast();
  refreshInstruction();
}

function landLure() {
  G.lure = G.pendingLure;
  G.state = "waiting";
  const delay = biteDelay(G.rng, {
    grade: G.castGrade,
    lureLevel: G.gear.lure,
    depth: G.lure.depth,
    spotIndex: G.spotIndex,
  });
  G.biteAt = G.time + delay;
  splash(distanceToX(G.lure.distance), VIEW.surfaceY, 18);
  sound.splash(false);
  say(`${G.castGrade.label} ${G.lure.distance.toFixed(0)} m out, lure at ${G.lure.depth.toFixed(1)} m.`, 2.6);
}

function startBite() {
  G.state = "bite";
  G.biteEndsAt = G.time + BITE_WINDOW_SECONDS;
  splash(distanceToX(G.lure.distance), VIEW.surfaceY, 22, 120);
  sound.bite();
  refreshInstruction();
}

function missBite() {
  G.state = "waiting";
  G.biteAt = G.time + biteDelay(G.rng, {
    grade: G.castGrade,
    lureLevel: G.gear.lure,
    depth: G.lure.depth,
    spotIndex: G.spotIndex,
  }) * 0.7;
  say("It slipped the hook — too slow. Keep the lure moving.", 2.8);
}

function hookFish() {
  const phase = phaseForElapsed(DAY_SECONDS - G.timeLeft);
  const species = pickSpecies(G.rng, {
    spotIndex: G.spotIndex,
    depth: G.lure.depth,
    phaseId: phase.id,
    lureLevel: G.gear.lure,
  });
  if (!species) {
    say("Nothing lives at this depth here. Change depth or spot.", 3);
    G.state = "waiting";
    G.biteAt = G.time + 3;
    return;
  }
  const catchInfo = rollCatch(G.rng, species);
  G.hooked = {
    species,
    catchInfo,
    fight: createFight(catchInfo, species, G.lure.distance),
  };
  G.lureDepth = G.lure.depth;
  G.lure = null;
  G.state = "fight";
  G.lastSurgePhase = "calm";
  splash(distanceToX(G.hooked.fight.distance), VIEW.surfaceY, 26, 140);
  sound.hook();
  say(`Hooked a ${species.name}! Hold to reel, release on the surge.`, 3);
  renderPanel();
}

function jig() {
  if (G.time < G.jigReadyAt) return;
  G.jigReadyAt = G.time + 0.9;
  const remaining = G.biteAt - G.time;
  if (remaining > 0.6) G.biteAt = G.time + remaining * 0.72;
  splash(distanceToX(G.lure.distance), VIEW.surfaceY, 7, 50);
  sound.uiClick();
}

function finishFight() {
  const { species, catchInfo, fight } = G.hooked;
  G.holding = false;
  if (fight.outcome === "landed") {
    const coins = catchCoins(catchInfo, species, G.gear.lantern);
    const isNew = !G.journal.has(species.id);
    const gained = catchScore(catchInfo, species, coins, isNew);
    G.wallet += coins;
    G.coinsEarned += coins;
    G.score += gained;
    G.catchCount += 1;
    G.totalWeight += catchInfo.weightKg;
    const previous = G.journal.get(species.id);
    G.journal.set(species.id, {
      count: (previous?.count || 0) + 1,
      bestWeight: Math.max(previous?.bestWeight || 0, catchInfo.weightKg),
    });
    if (!G.bestFish || catchInfo.weightKg > G.bestFish.catchInfo.weightKg) {
      G.bestFish = { species, catchInfo };
    }
    G.log.unshift({ species, catchInfo, coins, isNew });
    G.log = G.log.slice(0, 8);
    showCatchCard(species, catchInfo, coins, gained, isNew);
    sound.caught(species.rarity);
    G.state = "caught";
  } else {
    G.lostCount += 1;
    G.state = "aim";
    const reason = fight.outcome === "snapped"
      ? "The line snapped! Release sooner when it surges."
      : "It shook free. Keep some tension on the line.";
    say(`${species.name} got away. ${reason}`, 3.6);
    sound.lost();
  }
  G.hooked = null;
  G.lure = null;
  renderPanel();
  if (G.state === "aim") refreshInstructionSoon();
  if (G.timeLeft <= 0 && G.state !== "caught") endDay();
}

let instructionTimer = null;
function refreshInstructionSoon() {
  clearTimeout(instructionTimer);
  instructionTimer = setTimeout(refreshInstruction, 3600);
}

function showCatchCard(species, catchInfo, coins, gained, isNew) {
  const banner = $("catch-banner");
  if (catchInfo.trophy) {
    banner.textContent = "Trophy fish!";
    banner.className = "catch-banner trophy";
  } else if (isNew) {
    banner.textContent = "New journal species!";
    banner.className = "catch-banner new-species";
  } else {
    banner.textContent = "Caught!";
    banner.className = "catch-banner";
  }
  $("catch-name").textContent = species.name;
  $("catch-weight").textContent = `${catchInfo.weightKg.toFixed(2)} kg`;
  $("catch-length").textContent = `${catchInfo.lengthCm} cm`;
  $("catch-rarity").textContent = RARITY_LABELS[species.rarity];
  $("catch-coins").textContent = `${coins} coins`;
  $("catch-score").textContent = `+${gained}`;
  $("catch-journal").textContent = `${G.journal.size} / ${SPECIES.length}`;
  $("catch-note").textContent = isNew
    ? `First ${species.name} inked into the journal. ${G.journal.size} of ${SPECIES.length} species found.`
    : catchInfo.trophy
      ? "A top-size specimen — buyers pay a trophy bonus."
      : `Catch number ${G.catchCount} of the day. The ledger grows.`;
  const card = $("catch-canvas").getContext("2d");
  card.clearRect(0, 0, 340, 170);
  drawFish(card, 170, 88, 190, species, 1, 1.2, 1);
  hideOverlays();
  $("overlay-caught").classList.remove("hidden");
  refreshInstruction();
}

// --- Input -------------------------------------------------------------------

function pressAction() {
  sound.unlock();
  if (G.paused || G.helpOpen) return;
  if (G.state === "aim") beginCharge();
  else if (G.state === "bite") hookFish();
  else if (G.state === "waiting") jig();
  else if (G.state === "fight") G.holding = true;
}

function releaseAction() {
  if (G.state === "charging") releaseCast();
  G.holding = false;
}

canvas.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  canvas.focus();
  pressAction();
});
window.addEventListener("pointerup", releaseAction);
canvas.addEventListener("pointermove", (event) => {
  if (G.state !== "aim") return;
  const rect = canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * VIEW.width;
  const distance = clamp((x - VIEW.dockX - 24) / 14.6, 6, 44);
  G.aimPower = clamp(((distance - 6) / 38) * 100, 0, 100);
});
canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  changeDepth(event.deltaY > 0 ? 0.5 : -0.5);
}, { passive: false });

function changeDepth(delta) {
  if (!["aim", "waiting", "bite"].includes(G.state)) return;
  const maxDepth = SPOTS[G.spotIndex].maxDepth;
  G.lureDepth = clamp(Math.round((G.lureDepth + delta) * 10) / 10, 0.4, maxDepth);
  if (G.lure) G.lure.depth = G.lureDepth;
  refreshInstruction();
}

function selectSpot(index) {
  if (!["aim", "title"].includes(G.state)) {
    say("Reel in first — spots change between casts.", 2.4);
    return;
  }
  if (!spotUnlocked(index, G.journal.size)) {
    say(`${SPOTS[index].name} unlocks at ${SPOTS[index].unlockSpecies} journal species (you have ${G.journal.size}).`, 3);
    sound.denied();
    return;
  }
  G.spotIndex = index;
  G.lureDepth = clamp(SPOTS[index].maxDepth * 0.45, 0.4, SPOTS[index].maxDepth);
  seedAmbientFish();
  sound.uiClick();
  renderPanel();
  refreshInstruction();
}

function switchTab(tab) {
  for (const button of document.querySelectorAll(".tab")) {
    button.classList.toggle("active", button.dataset.tab === tab);
  }
  for (const page of ["ledger", "journal", "shop"]) {
    $(`tab-${page}`).classList.toggle("hidden", page !== tab);
  }
}

function togglePause(force) {
  if (["title", "result"].includes(G.state)) return;
  G.paused = force !== undefined ? force : !G.paused;
  $("overlay-pause").classList.toggle("hidden", !G.paused);
  $("btn-pause").textContent = G.paused ? "Resume" : "Pause";
}

function toggleHelp(force) {
  G.helpOpen = force !== undefined ? force : !G.helpOpen;
  $("overlay-help").classList.toggle("hidden", !G.helpOpen);
}

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (key === " " || key === "spacebar") {
    event.preventDefault();
    if (!event.repeat) pressAction();
  } else if (key === "enter") {
    sound.unlock();
    if (G.state === "title") resetDay();
    else if (G.state === "caught") keepFishing();
    else if (G.state === "result") resetDay();
  } else if (key === "w" || key === "arrowup") changeDepth(-0.5);
  else if (key === "s" || key === "arrowdown") changeDepth(0.5);
  else if (key === "a" || key === "arrowleft") {
    if (G.state === "aim") G.aimPower = clamp(G.aimPower - 4, 0, 100);
  } else if (key === "d" || key === "arrowright") {
    if (G.state === "aim") G.aimPower = clamp(G.aimPower + 4, 0, 100);
  } else if (["1", "2", "3", "4"].includes(key)) selectSpot(Number(key) - 1);
  else if (key === "j") switchTab("journal");
  else if (key === "b") switchTab("shop");
  else if (key === "l") switchTab("ledger");
  else if (key === "p" || key === "escape") togglePause();
  else if (key === "h") toggleHelp();
  else if (key === "m") toggleMute();
  else if (key === "r" && G.state !== "title") resetDay();
});
window.addEventListener("keyup", (event) => {
  if (event.key === " ") releaseAction();
});

function toggleMute() {
  sound.unlock();
  sound.setMuted(!sound.muted);
  $("btn-mute").textContent = sound.muted ? "Sound off" : "Sound on";
}

function keepFishing() {
  hideOverlays();
  G.state = "aim";
  if (G.timeLeft <= 0) { endDay(); return; }
  refreshInstruction();
  canvas.focus();
}

$("btn-start").addEventListener("click", () => { sound.unlock(); resetDay(); canvas.focus(); });
$("btn-keep").addEventListener("click", keepFishing);
$("btn-again").addEventListener("click", () => { resetDay(); canvas.focus(); });
$("btn-pause").addEventListener("click", () => togglePause());
$("btn-resume").addEventListener("click", () => togglePause(false));
$("btn-help").addEventListener("click", () => toggleHelp());
$("btn-help-close").addEventListener("click", () => toggleHelp(false));
$("btn-mute").addEventListener("click", toggleMute);
$("btn-restart").addEventListener("click", () => { if (G.state !== "title") resetDay(); });
for (const button of document.querySelectorAll(".tab")) {
  button.addEventListener("click", () => { sound.unlock(); sound.uiClick(); switchTab(button.dataset.tab); });
}

// --- Panel rendering -----------------------------------------------------------

function pips(level, max = 3) {
  return "●".repeat(level) + "○".repeat(max - level);
}

function renderSpots() {
  const wrap = $("spots");
  wrap.innerHTML = "";
  SPOTS.forEach((spot, index) => {
    const unlocked = spotUnlocked(index, G.journal.size);
    const button = document.createElement("button");
    button.type = "button";
    button.className = `spot-button${index === G.spotIndex ? " active" : ""}${unlocked ? "" : " locked"}`;
    button.innerHTML = `<span class="spot-name">${index + 1}. ${spot.name}${unlocked ? "" : " (locked)"}</span>
      <span class="spot-meta">${unlocked
        ? `${spot.tagline} · depth to ${spot.maxDepth} m`
        : `Log ${spot.unlockSpecies} species to unlock · depth to ${spot.maxDepth} m`}</span>`;
    button.addEventListener("click", () => { sound.unlock(); selectSpot(index); });
    wrap.appendChild(button);
  });
}

function renderLedger() {
  $("ledger-worth").textContent = `${G.coinsEarned} / ${COIN_QUOTA}`;
  $("quota-fill").style.width = `${clamp((G.coinsEarned / COIN_QUOTA) * 100, 0, 100)}%`;
  $("quota-note").textContent = G.coinsEarned >= COIN_QUOTA
    ? `Quota beaten! ${G.journal.size >= 10 ? "Journal goal met too — S day secured." : `Log ${10 - G.journal.size} more species for an S day.`}`
    : `${COIN_QUOTA - G.coinsEarned} coins to the quota. Beat it and log 10 species for an S day.`;
  $("ledger-caught").textContent = String(G.catchCount);
  $("ledger-lost").textContent = String(G.lostCount);
  $("ledger-weight").textContent = `${G.totalWeight.toFixed(1)} kg`;
  $("ledger-best").textContent = G.bestFish
    ? `${G.bestFish.species.name} ${G.bestFish.catchInfo.weightKg.toFixed(2)} kg`
    : "—";
  const log = $("catch-log");
  log.innerHTML = "";
  if (G.log.length === 0) {
    log.innerHTML = `<li class="log-empty">No fish yet. The first cast is waiting.</li>`;
  }
  for (const entry of G.log.slice(0, 5)) {
    const li = document.createElement("li");
    li.className = `rarity-${entry.species.rarity}`;
    li.innerHTML = `<span>${entry.isNew ? "NEW · " : ""}${entry.species.name} · ${entry.catchInfo.weightKg.toFixed(2)} kg</span>
      <span class="log-coins">+${entry.coins} coins</span>`;
    log.appendChild(li);
  }
  const gear = $("gear-summary");
  gear.innerHTML = "";
  for (const upgrade of UPGRADES) {
    const pill = document.createElement("span");
    pill.className = "gear-pill";
    pill.innerHTML = `${upgrade.icon} <span class="pips">${pips(G.gear[upgrade.id])}</span>`;
    gear.appendChild(pill);
  }
}

function renderJournal() {
  $("tab-journal-count").textContent = `${G.journal.size}/${SPECIES.length}`;
  const grid = $("journal-grid");
  grid.innerHTML = "";
  for (const species of SPECIES) {
    const entry = G.journal.get(species.id);
    const card = document.createElement("div");
    card.className = `journal-entry rarity-${species.rarity}${entry ? "" : " unknown"}`;
    const spotNames = species.spots.map((i) => SPOTS[i].name).join(", ");
    card.innerHTML = `<canvas width="150" height="56"></canvas>
      <div class="j-name">${entry ? species.name : "Unknown species"}</div>
      <div class="j-meta">${RARITY_LABELS[species.rarity]} · ${spotNames}<br>
      depth ${species.depth[0]}–${species.depth[1]} m · feeds ${species.phases.join(", ")}<br>
      ${entry ? `caught ${entry.count}× · best ${entry.bestWeight.toFixed(2)} kg` : "not caught yet"}</div>`;
    grid.appendChild(card);
    const cardCtx = card.querySelector("canvas").getContext("2d");
    if (entry) {
      drawFish(cardCtx, 75, 29, 80, species, 1, 1.1, 1);
    } else {
      const silhouette = { ...species, body: "#a9bfcb", fin: "#8fa9b8", belly: "#c3d4de", pattern: "none" };
      drawFish(cardCtx, 75, 29, 80, silhouette, 1, 1.1, 0.8);
    }
  }
}

function renderShop() {
  $("shop-purse").textContent = `${G.wallet} coins`;
  const list = $("shop-list");
  list.innerHTML = "";
  for (const upgrade of UPGRADES) {
    const level = G.gear[upgrade.id];
    const cost = upgradeCost(upgrade.id, level);
    const item = document.createElement("div");
    item.className = "shop-item";
    item.innerHTML = `<div class="shop-head">
        <span class="shop-name">${upgrade.name}</span>
        <span class="shop-level">${pips(level)}</span>
      </div>
      <p class="shop-blurb">${upgrade.blurb}.<br>
      Now: <strong>${upgrade.effects[level]}</strong>${cost !== null ? ` → <strong>${upgrade.effects[level + 1]}</strong>` : ""}</p>`;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "shop-buy";
    if (cost === null) {
      button.textContent = "Fully upgraded";
      button.disabled = true;
    } else {
      button.textContent = `Buy level ${level + 1} — ${cost} coins`;
      button.disabled = G.wallet < cost;
      button.addEventListener("click", () => {
        sound.unlock();
        const result = buyUpgrade(G.wallet, G.gear, upgrade.id);
        if (result.ok) {
          G.wallet = result.wallet;
          G.gear = result.gear;
          sound.buy();
          say(`${upgrade.name} upgraded to level ${G.gear[upgrade.id]}.`, 2.6);
          refreshInstructionSoon();
        } else {
          sound.denied();
        }
        renderPanel();
      });
    }
    item.appendChild(button);
    list.appendChild(item);
  }
}

function renderHud() {
  const minutes = Math.floor(Math.max(0, G.timeLeft) / 60);
  const seconds = Math.floor(Math.max(0, G.timeLeft) % 60);
  $("hud-time").textContent = `${minutes}:${String(seconds).padStart(2, "0")}`;
  $("hud-phase").textContent = phaseForElapsed(DAY_SECONDS - G.timeLeft).label;
  $("chip-time").classList.toggle("urgent", G.timeLeft <= 30 && G.state !== "title" && G.state !== "result");
  $("hud-catch").textContent = String(G.catchCount);
  $("hud-lost").textContent = `${G.lostCount} lost`;
  $("hud-coins").textContent = String(G.wallet);
  $("hud-quota").textContent = `earned ${G.coinsEarned} / ${COIN_QUOTA}`;
  $("hud-score").textContent = String(G.score);
  $("hud-journal").textContent = `${G.journal.size} / ${SPECIES.length}`;
  $("power-fill").style.width = `${G.state === "charging" || G.state === "aim" ? G.aimPower : 0}%`;
  $("power-value").textContent = `${Math.round(G.aimPower)}%`;
}

function renderPanel() {
  renderSpots();
  renderLedger();
  renderJournal();
  renderShop();
  renderHud();
}

// --- Main loop -----------------------------------------------------------------

let lastTimestamp = performance.now();

function update(dt) {
  if (G.frozen || G.paused || G.helpOpen) return;
  G.time += dt;
  updateAmbient(dt);
  updateParticles(dt);

  const timedStates = ["aim", "charging", "casting", "waiting", "bite", "fight"];
  if (timedStates.includes(G.state)) {
    G.timeLeft -= dt;
    if (G.timeLeft <= 0) {
      G.timeLeft = 0;
      if (G.state !== "fight") { endDay(); return; }
    }
  }

  if (G.state === "charging") {
    G.aimPower += G.chargeDir * 85 * dt;
    if (G.aimPower >= 100) { G.aimPower = 100; G.chargeDir = -1; }
    if (G.aimPower <= 0) { G.aimPower = 0; G.chargeDir = 1; }
  } else if (G.state === "casting" && G.time >= G.castEndsAt) {
    landLure();
  } else if (G.state === "waiting" && G.time >= G.biteAt) {
    startBite();
  } else if (G.state === "bite" && G.time >= G.biteEndsAt) {
    missBite();
  } else if (G.state === "fight" && G.hooked) {
    stepFight(G.hooked.fight, {
      holding: G.holding,
      dt,
      rodLevel: G.gear.rod,
      reelLevel: G.gear.reel,
    });
    const phase = G.hooked.fight.phase;
    if (phase === "warning" && G.lastSurgePhase !== "warning") sound.surgeWarn();
    G.lastSurgePhase = phase;
    if (G.holding && G.time >= G.reelClickAt) {
      G.reelClickAt = G.time + 0.14;
      sound.reelClick();
    }
    if (G.hooked.fight.outcome) finishFight();
  }

  if (G.message && G.time > G.messageUntil) G.message = "";
  renderHud();
}

function draw() {
  const phase = phaseForElapsed(DAY_SECONDS - G.timeLeft);
  drawScene(ctx, {
    spotIndex: G.spotIndex,
    phase,
    time: G.time,
    state: G.state,
    aimPower: G.aimPower,
    lure: G.state === "waiting" || G.state === "bite" ? G.lure : null,
    lureDepth: G.lureDepth,
    hooked: G.hooked,
    holding: G.holding,
    ambientFish: G.ambientFish,
    particles: G.particles,
    message: G.message,
  });
}

function frame(timestamp) {
  const dt = clamp((timestamp - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = timestamp;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}

// --- Screenshot states -----------------------------------------------------------
// Deterministic, real game states (same renderer, same panel code) so the
// entry screenshots show the game exactly as it plays.

function presetCatch(speciesId, weightKg, coins, isNew = false) {
  const species = speciesById(speciesId);
  const catchInfo = { speciesId, weightKg, lengthCm: 40, trophy: false };
  const previous = G.journal.get(speciesId);
  G.journal.set(speciesId, {
    count: (previous?.count || 0) + 1,
    bestWeight: Math.max(previous?.bestWeight || 0, weightKg),
  });
  G.log.unshift({ species, catchInfo, coins, isNew });
  G.catchCount += 1;
  G.totalWeight += weightKg;
  G.coinsEarned += coins;
  G.score += coins + Math.round(weightKg * 12) + species.rarity * 30;
  if (!G.bestFish || weightKg > G.bestFish.catchInfo.weightKg) G.bestFish = { species, catchInfo };
}

function applyShotState(shot) {
  G.time = 12.35;
  hideOverlays();
  if (shot === "cover") {
    // Mid-fight at Kelp Deep: water, line, fish on the end, counted catch,
    // and the ledger showing what the day is worth so far.
    G.state = "fight";
    G.spotIndex = 2;
    G.timeLeft = 157;
    G.wallet = 214;
    G.gear = { rod: 1, reel: 1, lure: 1, lantern: 0 };
    presetCatch("sunscale-dace", 0.32, 14);
    presetCatch("pebble-perch", 0.84, 38);
    presetCatch("bubble-goby", 0.18, 24, true);
    presetCatch("pier-shadow", 1.9, 106);
    presetCatch("copper-bream", 2.6, 135);
    presetCatch("mossback-carp", 3.8, 182);
    presetCatch("kelp-lancer", 2.9, 191, true);
    G.lostCount = 1;
    const species = speciesById("kelp-lancer");
    const catchInfo = { speciesId: species.id, weightKg: 3.4, lengthCm: 71, trophy: false };
    G.hooked = { species, catchInfo, fight: createFight(catchInfo, species, 21.5) };
    G.hooked.fight.tension = 63;
    G.hooked.fight.stamina = 58;
    G.hooked.fight.phase = "warning";
    G.lureDepth = 7.5;
    G.holding = true;
    G.message = "Kelp Lancer on the line — release when it surges!";
    switchTab("ledger");
  } else if (shot === "journal") {
    G.state = "aim";
    G.spotIndex = 1;
    G.aimPower = 53;
    G.timeLeft = 118;
    G.wallet = 96;
    G.gear = { rod: 1, reel: 0, lure: 1, lantern: 0 };
    for (const [id, w, c] of [
      ["sunscale-dace", 0.32, 14], ["reedwhisker", 0.61, 23], ["pebble-perch", 0.84, 38],
      ["bubble-goby", 0.18, 24], ["pier-shadow", 1.9, 106], ["copper-bream", 2.6, 135],
      ["tidepool-tetra", 0.15, 26], ["mossback-carp", 3.8, 182], ["kelp-lancer", 2.9, 191],
      ["saffron-ray", 4.4, 264], ["ember-koi", 2.2, 264],
    ]) presetCatch(id, w, c);
    switchTab("journal");
  } else if (shot === "shop") {
    G.state = "aim";
    G.spotIndex = 3;
    G.aimPower = 84;
    G.timeLeft = 74;
    G.wallet = 486;
    G.gear = { rod: 2, reel: 1, lure: 2, lantern: 1 };
    for (const [id, w, c] of [
      ["sunscale-dace", 0.32, 14], ["pebble-perch", 0.84, 38], ["pier-shadow", 1.9, 106],
      ["copper-bream", 2.6, 135], ["kelp-lancer", 2.9, 191], ["gloom-eel", 2.4, 178],
      ["harbor-warden", 5.1, 296], ["glassfin", 1.1, 209], ["abyss-lantern", 1.7, 391],
    ]) presetCatch(id, w, c);
    switchTab("shop");
  } else if (shot === "result") {
    G.state = "aim";
    G.spotIndex = 2;
    G.timeLeft = 0;
    G.wallet = 312;
    G.gear = { rod: 2, reel: 2, lure: 1, lantern: 1 };
    for (const [id, w, c] of [
      ["sunscale-dace", 0.32, 14], ["reedwhisker", 0.61, 23], ["pebble-perch", 0.84, 38],
      ["bubble-goby", 0.18, 24], ["pier-shadow", 1.9, 106], ["copper-bream", 2.6, 135],
      ["mossback-carp", 3.8, 182], ["kelp-lancer", 2.9, 191], ["gloom-eel", 2.4, 178],
      ["saffron-ray", 4.4, 264], ["harbor-warden", 5.1, 296], ["glassfin", 1.1, 209],
    ]) presetCatch(id, w, c);
    G.lostCount = 2;
    seedAmbientFish();
    renderPanel();
    endDay();
    return;
  }
  seedAmbientFish();
  renderPanel();
  refreshInstruction();
  if (shot === "cover") $("instruction").textContent = G.message;
}

seedAmbientFish();
renderPanel();
if (shotMode) applyShotState(shotMode);
requestAnimationFrame(frame);

// Small read-only hook so automated play-tests can see the state machine.
window.LanternTide = {
  state: () => ({
    state: G.state,
    timeLeft: G.timeLeft,
    catchCount: G.catchCount,
    journalCount: G.journal.size,
    wallet: G.wallet,
    score: G.score,
    spotIndex: G.spotIndex,
  }),
};
