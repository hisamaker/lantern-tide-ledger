// Lantern Tide Ledger — canvas renderer.
// A side-view harbor: sky and dock above the waterline, a cross-section of
// the water below it, so the line, the lure depth and the hooked fish are
// always visible. Everything is drawn with paths; there are no image files.

import { PHASES, SPOTS } from "./fish-data.js";
import { clamp } from "./engine.js";

export const VIEW = { width: 880, height: 620, surfaceY: 208, dockX: 148 };

export function depthToY(depth, spotIndex) {
  const maxDepth = SPOTS[spotIndex].maxDepth;
  return VIEW.surfaceY + 26 + (clamp(depth, 0, maxDepth) / maxDepth) * 350;
}

export function distanceToX(distance) {
  return VIEW.dockX + 24 + clamp(distance, 0, 46) * 14.6;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawFish(ctx, x, y, size, species, dir = 1, wiggle = 0, alpha = 1) {
  const shapes = {
    slim: [1.0, 0.34],
    round: [0.82, 0.52],
    deep: [0.78, 0.66],
    long: [1.25, 0.3],
    eel: [1.45, 0.2],
    ray: [1.05, 0.42],
  };
  const [lenF, tallF] = shapes[species.shape] || shapes.slim;
  const len = size * lenF;
  const tall = size * tallF;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  ctx.rotate(Math.sin(wiggle) * 0.06);

  // Tail fin, wagging with the wiggle phase.
  const wag = Math.sin(wiggle * 2.2) * tall * 0.35;
  ctx.fillStyle = species.fin;
  ctx.beginPath();
  ctx.moveTo(-len * 0.42, 0);
  ctx.lineTo(-len * 0.72, -tall * 0.62 + wag);
  ctx.lineTo(-len * 0.64, wag * 0.4);
  ctx.lineTo(-len * 0.72, tall * 0.62 + wag);
  ctx.closePath();
  ctx.fill();

  // Body.
  const bodyGrad = ctx.createLinearGradient(0, -tall / 2, 0, tall / 2);
  bodyGrad.addColorStop(0, species.body);
  bodyGrad.addColorStop(0.62, species.body);
  bodyGrad.addColorStop(1, species.belly);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0, len / 2, tall / 2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Dorsal and side fins.
  ctx.fillStyle = species.fin;
  ctx.beginPath();
  ctx.moveTo(-len * 0.12, -tall * 0.42);
  ctx.quadraticCurveTo(len * 0.08, -tall * 0.85, len * 0.24, -tall * 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = alpha * 0.85;
  ctx.beginPath();
  ctx.ellipse(len * 0.08, tall * 0.22, len * 0.16, tall * 0.2, 0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = alpha;

  // Pattern, clipped to the body.
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 0, len / 2, tall / 2, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = species.fin;
  ctx.strokeStyle = species.fin;
  if (species.pattern === "stripe") {
    ctx.globalAlpha = alpha * 0.55;
    ctx.fillRect(-len / 2, -tall * 0.09, len, tall * 0.18);
  } else if (species.pattern === "bars") {
    ctx.globalAlpha = alpha * 0.5;
    for (let i = -2; i <= 2; i += 1) ctx.fillRect(i * len * 0.18 - 3, -tall / 2, 7, tall);
  } else if (species.pattern === "spots") {
    ctx.globalAlpha = alpha * 0.55;
    const spots = [[-0.28, -0.14], [-0.05, 0.12], [0.16, -0.18], [0.3, 0.08], [-0.16, 0.22]];
    for (const [sx, sy] of spots) {
      ctx.beginPath();
      ctx.arc(sx * len, sy * tall, tall * 0.11, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (species.pattern === "rings") {
    ctx.globalAlpha = alpha * 0.6;
    ctx.lineWidth = 3;
    for (let i = -1; i <= 1; i += 1) {
      ctx.beginPath();
      ctx.arc(i * len * 0.24, 0, tall * 0.3, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (species.pattern === "scales") {
    ctx.globalAlpha = alpha * 0.35;
    ctx.lineWidth = 2;
    for (let row = -1; row <= 1; row += 1) {
      for (let col = -3; col <= 3; col += 1) {
        ctx.beginPath();
        ctx.arc(col * len * 0.14 + (row % 2) * 6, row * tall * 0.24, tall * 0.16, 0.2, Math.PI - 0.2);
        ctx.stroke();
      }
    }
  } else if (species.pattern === "lantern") {
    // The glowing lure-stalk that gives the channel fish their name.
    const glow = ctx.createRadialGradient(len * 0.34, -tall * 0.72, 2, len * 0.34, -tall * 0.72, tall * 0.9);
    glow.addColorStop(0, "rgba(255,230,150,0.95)");
    glow.addColorStop(1, "rgba(255,230,150,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(-len / 2, -tall * 1.7, len, tall * 1.7);
    ctx.fillStyle = "#ffe696";
    ctx.beginPath();
    ctx.arc(len * 0.34, -tall * 0.72, tall * 0.13, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Eye and mouth.
  ctx.fillStyle = "#14202e";
  ctx.beginPath();
  ctx.arc(len * 0.34, -tall * 0.12, Math.max(2.4, tall * 0.07), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(len * 0.36, -tall * 0.16, Math.max(1, tall * 0.025), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(20,32,46,0.55)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(len * 0.46, tall * 0.08, tall * 0.1, Math.PI * 0.6, Math.PI * 1.25);
  ctx.stroke();
  ctx.restore();
}

function drawSky(ctx, phase, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.surfaceY);
  grad.addColorStop(0, phase.sky[0]);
  grad.addColorStop(1, phase.sky[1]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.surfaceY);

  // Sun travels across the sky as the day passes.
  const sunX = 150 + (PHASES.indexOf(phase) / 3) * 560;
  const sunY = phase.id === "noon" ? 52 : 96;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 110);
  glow.addColorStop(0, phase.sun);
  glow.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 120, sunY - 120, 240, 240);
  ctx.fillStyle = phase.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 30, 0, Math.PI * 2);
  ctx.fill();

  // Clouds drift slowly.
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  for (let i = 0; i < 5; i += 1) {
    const cx = ((i * 210 + time * 6) % (VIEW.width + 220)) - 110;
    const cy = 34 + (i % 3) * 30;
    for (const [ox, oy, r] of [[0, 0, 26], [30, 4, 20], [-30, 6, 18], [8, -10, 18]]) {
      ctx.beginPath();
      ctx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Distant hills and a small lighthouse on the far shore.
  ctx.fillStyle = "rgba(70,110,130,0.45)";
  ctx.beginPath();
  ctx.moveTo(0, VIEW.surfaceY);
  ctx.quadraticCurveTo(220, 118, 470, VIEW.surfaceY);
  ctx.quadraticCurveTo(660, 140, VIEW.width, VIEW.surfaceY);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#f4f1e6";
  ctx.fillRect(796, 108, 20, 74);
  ctx.fillStyle = "#d8574a";
  ctx.fillRect(796, 122, 20, 13);
  ctx.fillRect(796, 150, 20, 13);
  ctx.beginPath();
  ctx.moveTo(792, 108);
  ctx.lineTo(806, 90);
  ctx.lineTo(820, 108);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#ffe696";
  ctx.beginPath();
  ctx.arc(806, 102, 5, 0, Math.PI * 2);
  ctx.fill();
}

function drawWater(ctx, spot, time) {
  const grad = ctx.createLinearGradient(0, VIEW.surfaceY, 0, VIEW.height);
  grad.addColorStop(0, spot.water[0]);
  grad.addColorStop(1, spot.water[1]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, VIEW.surfaceY, VIEW.width, VIEW.height - VIEW.surfaceY);

  // Light rays slanting down.
  ctx.fillStyle = "rgba(255,255,255,0.07)";
  for (let i = 0; i < 6; i += 1) {
    const x = 220 + i * 120 + Math.sin(time * 0.4 + i) * 12;
    ctx.beginPath();
    ctx.moveTo(x, VIEW.surfaceY);
    ctx.lineTo(x + 42, VIEW.surfaceY);
    ctx.lineTo(x + 130, VIEW.height);
    ctx.lineTo(x + 40, VIEW.height);
    ctx.closePath();
    ctx.fill();
  }

  // Sandy floor, rocks, kelp and reeds depend on the spot.
  ctx.fillStyle = "rgba(238,220,170,0.9)";
  ctx.beginPath();
  ctx.moveTo(0, VIEW.height);
  ctx.quadraticCurveTo(300, VIEW.height - 34, 560, VIEW.height - 16);
  ctx.quadraticCurveTo(760, VIEW.height - 40, VIEW.width, VIEW.height - 20);
  ctx.lineTo(VIEW.width, VIEW.height);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(90,105,120,0.85)";
  for (const [x, y, r] of [[250, 592, 26], [430, 600, 34], [640, 590, 24], [790, 602, 30]]) {
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const plantColor = spot.id === "kelp-deep" ? "#1d7a5c" : "#2e9e6b";
  ctx.strokeStyle = plantColor;
  ctx.lineCap = "round";
  const plantCount = spot.id === "reed-shallows" ? 7 : spot.id === "kelp-deep" ? 9 : 4;
  for (let i = 0; i < plantCount; i += 1) {
    const x = 230 + i * 78 + ((i * 37) % 29);
    const height = spot.id === "kelp-deep" ? 190 + (i % 3) * 50 : 80 + (i % 3) * 34;
    ctx.lineWidth = spot.id === "kelp-deep" ? 9 : 5;
    ctx.beginPath();
    ctx.moveTo(x, VIEW.height - 8);
    ctx.quadraticCurveTo(
      x + Math.sin(time * 0.9 + i * 1.7) * 16,
      VIEW.height - height * 0.55,
      x + Math.sin(time * 0.7 + i) * 22,
      VIEW.height - height,
    );
    ctx.stroke();
  }

  // Surface wave line.
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let x = 0; x <= VIEW.width; x += 8) {
    const y = VIEW.surfaceY + Math.sin(x * 0.045 + time * 2.2) * 2.6;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function drawDockAndAngler(ctx, view) {
  const { time, rodBend, holding } = view;
  // Dock planks and posts.
  ctx.fillStyle = "#8a5a35";
  ctx.fillRect(0, VIEW.surfaceY - 16, VIEW.dockX + 26, 14);
  ctx.fillStyle = "#6e4525";
  for (let x = 6; x < VIEW.dockX + 20; x += 26) ctx.fillRect(x, VIEW.surfaceY - 16, 3, 14);
  ctx.fillRect(28, VIEW.surfaceY - 2, 14, 96);
  ctx.fillRect(128, VIEW.surfaceY - 2, 14, 116);
  // Lantern post at the dock end.
  ctx.fillStyle = "#4a3826";
  ctx.fillRect(VIEW.dockX + 8, VIEW.surfaceY - 92, 6, 78);
  const lampGlow = ctx.createRadialGradient(VIEW.dockX + 11, VIEW.surfaceY - 100, 3, VIEW.dockX + 11, VIEW.surfaceY - 100, 42);
  lampGlow.addColorStop(0, "rgba(255,220,140,0.95)");
  lampGlow.addColorStop(1, "rgba(255,220,140,0)");
  ctx.fillStyle = lampGlow;
  ctx.fillRect(VIEW.dockX - 34, VIEW.surfaceY - 145, 90, 90);
  ctx.fillStyle = "#ffd97a";
  roundRect(ctx, VIEW.dockX + 2, VIEW.surfaceY - 110, 18, 22, 4);
  ctx.fill();
  ctx.strokeStyle = "#4a3826";
  ctx.lineWidth = 2;
  ctx.stroke();

  // The angler: boots, coat, head, wide hat, arms to the rod grip.
  const ax = 104;
  const ay = VIEW.surfaceY - 16;
  ctx.fillStyle = "#33415c";
  ctx.fillRect(ax - 13, ay - 34, 10, 34);
  ctx.fillRect(ax + 4, ay - 34, 10, 34);
  ctx.fillStyle = "#22252b";
  ctx.fillRect(ax - 15, ay - 5, 14, 6);
  ctx.fillRect(ax + 3, ay - 5, 14, 6);
  ctx.fillStyle = "#e8a13a";
  roundRect(ctx, ax - 17, ay - 86, 36, 56, 10);
  ctx.fill();
  ctx.fillStyle = "#c97f22";
  ctx.fillRect(ax - 17, ay - 44, 36, 7);
  ctx.fillStyle = "#f2c49b";
  ctx.beginPath();
  ctx.arc(ax + 2, ay - 98, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#2e7d6b";
  ctx.beginPath();
  ctx.ellipse(ax + 2, ay - 108, 24, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  roundRect(ctx, ax - 11, ay - 126, 26, 18, 6);
  ctx.fill();

  // Rod: a quadratic curve whose bend follows line tension.
  const gripX = ax + 20;
  const gripY = ay - 62;
  const tipX = gripX + 118 - rodBend * 34;
  const tipY = gripY - 92 + rodBend * 58 + Math.sin(time * 1.6) * 1.5;
  ctx.strokeStyle = "#5b3a1e";
  ctx.lineWidth = 4.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(gripX - 14, gripY + 10);
  ctx.quadraticCurveTo(gripX + 62, gripY - 74 + rodBend * 26, tipX, tipY);
  ctx.stroke();
  // Reel drum.
  ctx.fillStyle = "#b08a3e";
  ctx.beginPath();
  ctx.arc(gripX + 4, gripY + 8, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#7a5c22";
  ctx.lineWidth = 2;
  ctx.stroke();
  // Arms.
  ctx.strokeStyle = "#e8a13a";
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(ax + 12, ay - 76);
  ctx.lineTo(gripX + (holding ? 3 : 0), gripY + 2);
  ctx.stroke();
  ctx.strokeStyle = "#d18f2c";
  ctx.beginPath();
  ctx.moveTo(ax + 10, ay - 64);
  ctx.lineTo(gripX - 8, gripY + 10);
  ctx.stroke();
  ctx.fillStyle = "#f2c49b";
  ctx.beginPath();
  ctx.arc(gripX, gripY + 2, 5.5, 0, Math.PI * 2);
  ctx.fill();

  return { tipX, tipY };
}

function drawDepthRuler(ctx, spotIndex, lureDepth) {
  const spot = SPOTS[spotIndex];
  const x = VIEW.width - 54;
  ctx.fillStyle = "rgba(10,30,48,0.55)";
  roundRect(ctx, x - 8, VIEW.surfaceY + 8, 52, 372, 8);
  ctx.fill();
  ctx.fillStyle = "#dff3ff";
  ctx.font = "bold 11px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("DEPTH", x + 18, VIEW.surfaceY + 26);
  ctx.font = "11px system-ui, sans-serif";
  const steps = spot.maxDepth <= 4 ? [0, 1, 2, 3, 4] : spot.maxDepth <= 8 ? [0, 2, 4, 6, 8]
    : spot.maxDepth <= 14 ? [0, 3.5, 7, 10.5, 14] : [0, 5.5, 11, 16.5, 22];
  for (const d of steps) {
    const y = depthToY(d, spotIndex);
    ctx.strokeStyle = "rgba(223,243,255,0.5)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 10, y);
    ctx.stroke();
    if (d > 0) ctx.fillText(`${d}m`, x + 24, y + 4);
  }
  if (lureDepth !== null && lureDepth !== undefined) {
    const y = depthToY(lureDepth, spotIndex);
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.moveTo(x - 4, y);
    ctx.lineTo(x + 6, y - 6);
    ctx.lineTo(x + 6, y + 6);
    ctx.closePath();
    ctx.fill();
  }
}

function drawLabel(ctx, text, x, y, { size = 15, color = "#ffffff", bg = "rgba(10,30,48,0.62)", align = "center" } = {}) {
  ctx.font = `bold ${size}px system-ui, sans-serif`;
  const w = ctx.measureText(text).width + 18;
  const left = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
  ctx.fillStyle = bg;
  roundRect(ctx, left, y - size - 6, w, size + 13, 8);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.fillText(text, left + w / 2, y + 1);
}

// view: { spotIndex, phase, time, state, aimPower, lure {distance, depth},
//         hooked {species, catchInfo, fight} | null, ambientFish, particles,
//         castGradeLabel, message }
export function drawScene(ctx, view) {
  const spot = SPOTS[view.spotIndex];
  drawSky(ctx, view.phase, view.time);
  drawWater(ctx, spot, view.time);

  // Sweet ring on the surface where casts land best.
  if (view.state === "aim" || view.state === "charging") {
    const sx = distanceToX(spot.sweetDistance);
    ctx.strokeStyle = "rgba(255,209,102,0.95)";
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.ellipse(sx, VIEW.surfaceY + 4, 44, 9, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    drawLabel(ctx, `Sweet ring ${spot.sweetDistance} m`, sx, VIEW.surfaceY - 26, { size: 13, color: "#ffe9a8" });
  }

  // Ambient fish drifting at their own depths.
  for (const fish of view.ambientFish || []) {
    drawFish(ctx, fish.x, fish.y, fish.size, fish.species, fish.dir, view.time * 3 + fish.phase, 0.55);
  }

  const rodBend = view.hooked ? clamp(view.hooked.fight.tension / 100, 0, 1) : view.state === "charging" ? 0.35 : 0.08;
  const { tipX, tipY } = drawDockAndAngler(ctx, { time: view.time, rodBend, holding: view.holding });

  // The line, lure and (when hooked) the fish on the end of it.
  let lineEnd = null;
  if (view.hooked) {
    const fight = view.hooked.fight;
    const fx = distanceToX(fight.distance);
    const fy = depthToY(view.lureDepth, view.spotIndex) + Math.sin(view.time * 5) * 5;
    const size = 74 + Math.min(70, Math.cbrt(view.hooked.catchInfo.weightKg) * 30);
    const fishDir = fight.phase === "surge" ? 1 : -1;
    lineEnd = { x: fx + fishDir * size * 0.52, y: fy - 2 };
    drawFish(ctx, fx, fy, size, view.hooked.species, fishDir, view.time * 7, 1);
  } else if (view.lure) {
    lineEnd = { x: distanceToX(view.lure.distance), y: depthToY(view.lure.depth, view.spotIndex) };
    // Bobber on the surface above the lure, lure glinting below.
    ctx.fillStyle = "#e8483f";
    ctx.beginPath();
    ctx.arc(lineEnd.x, VIEW.surfaceY + Math.sin(view.time * 2.4) * 2.5, 7, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(lineEnd.x, VIEW.surfaceY + Math.sin(view.time * 2.4) * 2.5, 7, 0, Math.PI);
    ctx.fill();
    const glint = 0.6 + Math.sin(view.time * 6) * 0.4;
    ctx.fillStyle = `rgba(255,230,140,${glint})`;
    ctx.beginPath();
    ctx.arc(lineEnd.x, lineEnd.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c9a227";
    ctx.beginPath();
    ctx.ellipse(lineEnd.x, lineEnd.y + 5, 4, 8, 0.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (view.state === "aim" || view.state === "charging") {
    // Dotted preview arc for the cast being aimed.
    const power = view.aimPower;
    const targetX = distanceToX(6 + (power / 100) * 38);
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([2, 8]);
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.quadraticCurveTo((tipX + targetX) / 2, tipY - 90 - power * 0.5, targetX, VIEW.surfaceY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.arc(targetX, VIEW.surfaceY, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  if (lineEnd) {
    ctx.strokeStyle = view.hooked && view.hooked.fight.tension > 75 ? "#ff6b5e" : "rgba(240,248,255,0.92)";
    ctx.lineWidth = view.hooked ? 2.4 : 1.6;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    const sag = view.hooked ? clamp(26 - view.hooked.fight.tension * 0.26, 0, 26) : 14;
    ctx.quadraticCurveTo((tipX + lineEnd.x) / 2, Math.max(tipY, lineEnd.y) + sag, lineEnd.x, lineEnd.y);
    ctx.stroke();
  }

  // Splash particles.
  for (const p of view.particles || []) {
    ctx.fillStyle = `rgba(230,248,255,${clamp(p.life, 0, 1)})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }

  drawDepthRuler(ctx, view.spotIndex, view.lure ? view.lure.depth : view.hooked ? view.lureDepth : null);

  // Fight HUD painted on the water: name, tension, distance, stamina.
  if (view.hooked) {
    const fight = view.hooked.fight;
    drawLabel(
      ctx,
      `${view.hooked.species.name} on the line!  ${fight.distance.toFixed(1)} m out`,
      VIEW.width / 2 + 40,
      44,
      { size: 18, color: "#ffe9a8" },
    );
    const barX = 250;
    const barW = 460;
    ctx.fillStyle = "rgba(10,30,48,0.62)";
    roundRect(ctx, barX - 12, 58, barW + 24, 64, 10);
    ctx.fill();
    ctx.fillStyle = "#dff3ff";
    ctx.font = "bold 13px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("LINE TENSION", barX, 78);
    ctx.fillText("FISH STAMINA", barX, 106);
    // Tension bar with a danger zone.
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    roundRect(ctx, barX + 118, 66, barW - 118, 14, 7);
    ctx.fill();
    ctx.fillStyle = "rgba(232,72,63,0.55)";
    roundRect(ctx, barX + 118 + (barW - 118) * 0.78, 66, (barW - 118) * 0.22, 14, 7);
    ctx.fill();
    const tensionColor = fight.tension > 78 ? "#ff5147" : fight.tension > 55 ? "#ffb13a" : "#57d977";
    ctx.fillStyle = tensionColor;
    roundRect(ctx, barX + 118, 66, Math.max(10, (barW - 118) * fight.tension / 100), 14, 7);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    roundRect(ctx, barX + 118, 94, barW - 118, 12, 6);
    ctx.fill();
    ctx.fillStyle = "#4fc3e8";
    roundRect(ctx, barX + 118, 94, Math.max(8, (barW - 118) * fight.stamina / 100), 12, 6);
    ctx.fill();
    if (fight.phase === "warning") {
      drawLabel(ctx, "It is about to surge — let go!", VIEW.width / 2 + 40, 152, { size: 17, color: "#ffb13a", bg: "rgba(80,40,8,0.72)" });
    } else if (fight.phase === "surge") {
      drawLabel(ctx, "SURGE! Release the line!", VIEW.width / 2 + 40, 152, { size: 17, color: "#ff8a7a", bg: "rgba(90,18,12,0.72)" });
    } else if (fight.slackTime > 0.8) {
      drawLabel(ctx, "Too slack — reel in!", VIEW.width / 2 + 40, 152, { size: 17, color: "#ffe9a8" });
    }
  }

  if (view.state === "bite") {
    const bx = view.lure ? distanceToX(view.lure.distance) : VIEW.width / 2;
    const bounce = Math.abs(Math.sin(view.time * 10)) * 10;
    ctx.fillStyle = "#ffd166";
    ctx.strokeStyle = "#8a5a00";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(bx, VIEW.surfaceY - 52 - bounce, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#5b3a00";
    ctx.font = "bold 34px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("!", bx, VIEW.surfaceY - 40 - bounce);
    drawLabel(ctx, "BITE! Press SPACE or click NOW!", VIEW.width / 2 + 40, 48, { size: 19, color: "#ffe9a8" });
  }

  if (view.message) {
    drawLabel(ctx, view.message, VIEW.width / 2 + 40, VIEW.height - 26, { size: 16, color: "#ffffff" });
  }
}
