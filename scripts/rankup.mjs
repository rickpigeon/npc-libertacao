/**
 * NPC Libertação: the rank-up screen ("Laço de tinta").
 *
 * When the GM raises a character's Affinity Points with a resident (or the Última Demanda completes
 * Íntimo), every screen allowed to see it plays a short ink animation: a crimson brush stroke and
 * ink splashes, the resident's portrait card, the new PA stamped big, the seven ink pips and, when
 * the friendship level goes up, the new benefit. Click (or Esc) skips it.
 *
 * GM side: quick "+" clicks are gathered for a moment and go out as one rank-up from the first value
 * to the last, on `module.npc-libertacao`:
 *   { type: "rankup", npc, player, before: { pa, ud }, after: { pa, ud }, seed, from }
 * Each client decides with its own data and settings whether to show it (world "animacao" and
 * "verTodos", hidden residents; client "animacaoTela"). Names, pictures and benefit texts are read
 * locally, so a player only sees a benefit text the GM already revealed.
 */
import { MODULE_ID, MODULE_TITLE, SOCKET, colorFor, escapeHTML, initials } from "./constants.mjs";
import { PA_MAX, TIERS } from "./data.mjs";
import { affinityOf, getAffinity, getNpcs, getPlayers, setting, tierOf } from "./store.mjs";
import { reportError } from "./errors.mjs";

const TIER_ORDER = ["", "cordial", "leal", "intimo"];
const tierRank = a => TIER_ORDER.indexOf(tierOf(a.pa, a.ud));
const state = a => ({ pa: Math.max(0, Math.min(PA_MAX, Math.round(Number(a?.pa) || 0))), ud: a?.ud === true });

/** Did the affinity go up (more PA, or a higher level)? */
export function rose(before, after) {
  return after.pa > before.pa || tierRank(after) > tierRank(before);
}

/* ---------------------------------------------------------------------------------------------- */
/*  GM: gather the clicks, then send                                                               */
/* ---------------------------------------------------------------------------------------------- */

const GATHER_MS = 650;
const pending = new Map();

/**
 * GM: call after an affinity change, with the values from before it. Several changes on the same
 * resident and character within a moment become one rank-up (from the first "before" to the last value).
 */
export function noteAffinityChange(npcId, playerId, before) {
  if ( !game.user.isGM || !npcId || !playerId ) return;
  const key = `${npcId}|${playerId}`;
  const entry = pending.get(key) ?? { npcId, playerId, before: state(before) };
  clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    pending.delete(key);
    try {
      const after = state(affinityOf(getAffinity(), npcId, playerId));
      if ( rose(entry.before, after) ) sendRankUp({ npcId, playerId, before: entry.before, after });
    } catch ( err ) {
      reportError(err, "animação");
    }
  }, GATHER_MS);
  pending.set(key, entry);
}

/** GM: play a rank-up on every screen allowed to see it (local: only on this screen). */
export function sendRankUp({ npcId, playerId, before, after }, { local = false } = {}) {
  if ( !game.user.isGM ) throw new Error("Só o mestre mostra a animação de afinidade.");
  const data = {
    type: "rankup",
    npc: npcId,
    player: playerId,
    before: state(before),
    after: state(after),
    seed: Math.floor(Math.random() * 2147483647),
    from: game.user.id
  };
  if ( !local ) game.socket.emit(SOCKET, data);
  receiveRankUp(data, { force: local });
}

/** GM: play the current affinity again, as if it had just gone up by one PA. */
export function replayRankUp(npcId, playerId, { local = false } = {}) {
  const after = state(affinityOf(getAffinity(), npcId, playerId));
  if ( after.pa < 1 ) {
    ui.notifications.warn(`${MODULE_TITLE}: esse personagem ainda não tem Pontos de Afinidade com o morador.`);
    return;
  }
  sendRankUp({ npcId, playerId, before: { pa: after.pa - 1, ud: after.ud }, after }, { local });
}

/* ---------------------------------------------------------------------------------------------- */
/*  Every client: decide, queue, play                                                              */
/* ---------------------------------------------------------------------------------------------- */

const queue = [];
let current = null;

/** Should this screen show the rank-up? */
function allowed(item) {
  if ( setting("animacaoTela", "som") === "off" ) return false;
  const mode = setting("animacao", "todos");
  if ( mode === "off" ) return false;
  if ( game.user.isGM ) return true;
  const npc = getNpcs().find(n => n.id === item.npc);
  const player = getPlayers().find(p => p.id === item.player);
  if ( !npc || npc.oculto || !player ) return false;
  const own = !!player.userId && player.userId === game.user.id;
  if ( mode === "dono" || !setting("verTodos", true) ) return own;
  return true;
}

/** A rank-up arrived (socket or this client). force: skip the screen settings (GM preview). */
export function receiveRankUp(data, { force = false } = {}) {
  if ( typeof data?.npc !== "string" || typeof data?.player !== "string" ) return;
  const item = {
    npc: data.npc,
    player: data.player,
    before: state(data.before),
    after: state(data.after),
    seed: Number(data.seed) || 1,
    force
  };
  if ( !rose(item.before, item.after) ) return;
  if ( !force && !allowed(item) ) return;
  /* the same pair already waiting: one rank-up from its first value to the newest */
  const waiting = queue.find(q => q.npc === item.npc && q.player === item.player);
  if ( waiting ) {
    waiting.after = item.after;
    waiting.seed = item.seed;
  } else queue.push(item);
  if ( queue.length > 8 ) queue.splice(0, queue.length - 8);
  if ( !current ) playNext();
}

function playNext() {
  const item = queue.shift();
  if ( !item ) return;
  try {
    const view = viewOf(item);
    if ( !view ) return playNext();
    current = play(view, { sound: item.force || setting("animacaoTela", "som") === "som" });
  } catch ( err ) {
    current = null;
    reportError(err, "animação");
    playNext();
  }
}

/** Everything the screen shows, from this client's data (players only get revealed benefit texts). */
export function viewOf(item) {
  const npc = getNpcs().find(n => n.id === item.npc);
  const player = getPlayers().find(p => p.id === item.player);
  if ( !npc || !player ) return null;
  const gm = game.user.isGM;
  const tierBefore = tierOf(item.before.pa, item.before.ud);
  const tierAfter = tierOf(item.after.pa, item.after.ud);
  const newTier = TIER_ORDER.indexOf(tierAfter) > TIER_ORDER.indexOf(tierBefore) ? tierAfter : "";
  let benefit = null;
  if ( newTier ) {
    const entry = npc[newTier] ?? { t: "", rev: false };
    benefit = {
      label: TIERS[newTier].label,
      range: TIERS[newTier].range,
      text: entry.t && (gm || entry.rev) ? entry.t : "",
      secret: gm && !!entry.t && !entry.rev,
      empty: !entry.t
    };
  }
  return {
    seed: item.seed,
    nome: npc.nome,
    img: npc.img,
    local: npc.local,
    initials: initials(npc.nome),
    color: colorFor(npc.nome),
    player: player.name,
    before: item.before,
    after: item.after,
    tierBefore: tierBefore ? TIERS[tierBefore].label : "",
    tierAfter: tierAfter ? TIERS[tierAfter].label : "",
    tierUp: !!newTier,
    udDone: !item.before.ud && item.after.ud,
    waitingUd: item.after.pa >= PA_MAX && !item.after.ud,
    benefit
  };
}

/* ---------------------------------------------------------------------------------------------- */
/*  Ink: seeded brush strokes and splashes (plain SVG paths)                                       */
/* ---------------------------------------------------------------------------------------------- */

function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f1 = n => Math.round(n * 10) / 10;

/** A smooth closed outline through the points (quadratic curves through the midpoints). */
function closedPath(pts) {
  const n = pts.length;
  const mid = (a, b) => `${f1((a[0] + b[0]) / 2)} ${f1((a[1] + b[1]) / 2)}`;
  let d = `M${mid(pts[n - 1], pts[0])}`;
  for ( let i = 0; i < n; i++ ) {
    const p = pts[i];
    d += `Q${f1(p[0])} ${f1(p[1])} ${mid(p, pts[(i + 1) % n])}`;
  }
  return `${d}Z`;
}

const dot = (x, y, s) => `M${f1(x - s)} ${f1(y)}a${f1(s)} ${f1(s)} 0 1 0 ${f1(s * 2)} 0a${f1(s)} ${f1(s)} 0 1 0 ${f1(-s * 2)} 0Z`;

/**
 * One brush stroke from (x1, y1) to (x2, y2), w wide: a rounded, slightly arched body with ragged edges,
 * a dry-brush tail of bristle streaks and a few drops. Returns { body, streaks } path data.
 */
function brush(r, x1, y1, x2, y2, w) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const bend = (r() - 0.5) * w * 0.7;
  const centre = t => {
    const arc = Math.sin(Math.PI * t) * bend;
    return [x1 + (dx * t) + (nx * arc), y1 + (dy * t) + (ny * arc)];
  };
  const N = 44;
  const top = [];
  const bot = [];
  let et = 0;
  let eb = 0;
  for ( let i = 0; i <= N; i++ ) {
    const t = i / N;
    const head = Math.sqrt(Math.min(1, t / 0.05));
    const tail = t > 0.62 ? 1 - (((t - 0.62) / 0.38) ** 1.5) * 0.88 : 1;
    const half = (w / 2) * Math.max(0.1, head * tail);
    et = (et * 0.6) + ((r() - 0.5) * 0.22);
    eb = (eb * 0.6) + ((r() - 0.5) * 0.22);
    const [cx, cy] = centre(t);
    top.push([cx + (nx * half * (1 + et)), cy + (ny * half * (1 + et))]);
    bot.push([cx - (nx * half * (1 + eb)), cy - (ny * half * (1 + eb))]);
  }
  let body = closedPath([...top, ...bot.reverse()]);
  /* dry-brush bristles running past the tail */
  let streaks = "";
  for ( let k = 0; k < 12; k++ ) {
    const o = ((r() * 2) - 1) * 0.42 * w;
    const t0 = 0.5 + (r() * 0.35);
    const t1 = Math.min(1.12, t0 + 0.18 + (r() * 0.4));
    const th = w * (0.01 + (r() * 0.028));
    const [ax, ay] = centre(t0);
    const [bx, by] = centre(t1);
    const sx = nx * o;
    const sy = ny * o;
    body += `M${f1(ax + sx + (nx * th))} ${f1(ay + sy + (ny * th))}L${f1(bx + sx + (nx * th * 0.15))} ${f1(by + sy + (ny * th * 0.15))}`
      + `L${f1(bx + sx - (nx * th * 0.15))} ${f1(by + sy - (ny * th * 0.15))}L${f1(ax + sx - (nx * th))} ${f1(ay + sy - (ny * th))}Z`;
  }
  /* drops flicked off the edges */
  for ( let k = 0; k < 10; k++ ) {
    const t = 0.15 + (r() * 0.85);
    const side = r() < 0.5 ? 1 : -1;
    const off = ((w / 2) + (w * (0.06 + (r() * 0.3)))) * side;
    const [cx, cy] = centre(t);
    body += dot(cx + (nx * off), cy + (ny * off), w * (0.008 + (r() * 0.03)));
  }
  /* lighter streaks inside the body (texture of the bristles) */
  for ( let k = 0; k < 7; k++ ) {
    const o = ((r() * 2) - 1) * 0.3 * w;
    const t0 = 0.04 + (r() * 0.5);
    const t1 = Math.min(0.97, t0 + 0.2 + (r() * 0.45));
    const th = w * (0.006 + (r() * 0.014));
    const [ax, ay] = centre(t0);
    const [bx, by] = centre(t1);
    streaks += `M${f1(ax + (nx * o))} ${f1(ay + (ny * o))}L${f1(bx + (nx * (o + th)))} ${f1(by + (ny * (o + th)))}`
      + `L${f1(bx + (nx * (o + (th * 2))))} ${f1(by + (ny * (o + (th * 2))))}Z`;
  }
  return { body, streaks };
}

/** An ink splash around (cx, cy): a lobed blob and the droplets thrown around it. */
function splash(r, cx, cy, rad) {
  const n = 16 + Math.floor(r() * 9);
  const pts = [];
  for ( let i = 0; i < n; i++ ) {
    const a = ((i / n) * Math.PI * 2) + ((r() - 0.5) * 0.16);
    let rr = rad * (0.74 + (r() * 0.3));
    if ( r() < 0.24 ) rr *= 1.3 + (r() * 0.6);
    pts.push([cx + (Math.cos(a) * rr), cy + (Math.sin(a) * rr)]);
  }
  let d = closedPath(pts);
  const drops = 6 + Math.floor(r() * 8);
  for ( let i = 0; i < drops; i++ ) {
    const a = r() * Math.PI * 2;
    const dist = rad * (1.25 + (r() * 1.35));
    d += dot(cx + (Math.cos(a) * dist), cy + (Math.sin(a) * dist), rad * (0.035 + (r() * 0.11)));
  }
  return d;
}

/* ---------------------------------------------------------------------------------------------- */
/*  The screen                                                                                     */
/* ---------------------------------------------------------------------------------------------- */

/** Stage: 1280 × 720, scaled to the window. The ink layer reaches 400/300 px past every edge. */
const STAGE = { w: 1280, h: 720, bleedX: 400, bleedY: 300 };

/** When each part comes in (ms), for this rank-up. */
export function timeline(view) {
  const gained = Math.max(0, view.after.pa - view.before.pa);
  const t = {
    red: 60, black: 200, splash: 240, card: 320, tag: 560, name: 640, meta: 860, ud: 980,
    oldNum: 900, stamp: 1180, shake: 1330, pipsOld: 950, pipsNew: 1480, pipStep: 170
  };
  t.tier = t.pipsNew + (Math.max(gained, 1) * t.pipStep) + 120;
  t.benefit = t.tier + 260;
  const textLen = view.benefit?.text?.length ?? 0;
  t.hint = 2100;
  t.end = view.benefit
    ? t.benefit + 2900 + Math.min(textLen * 30, 3600)
    : Math.max(4300, t.tier + 2300);
  return t;
}

const ms = n => `${Math.round(n)}ms`;

/** The HTML of the screen (exported for tests). */
export function markup(view) {
  const r = random(view.seed);
  const t = timeline(view);
  const X = v => v + STAGE.bleedX;
  const Y = v => v + STAGE.bleedY;

  /* ink layer, in stage coordinates moved by the bleed */
  const red = brush(r, X(-330), Y(690 + (r() * 40)), X(1610), Y(20 + (r() * 60)), 300 + (r() * 40));
  const black = brush(r, X(-120), Y(130 + (r() * 50)), X(1540), Y(760 + (r() * 40)), 92 + (r() * 30));
  const splashes = [
    { x: 290, y: 330, rad: 205, c: "red", d: t.splash },
    { x: 1085, y: 215, rad: 150, c: "black", d: t.stamp - 40 },
    { x: 140, y: 640, rad: 52, c: "black", d: t.splash + 120 },
    { x: 760, y: 92, rad: 38, c: "red", d: t.splash + 220 },
    { x: 1215, y: 575, rad: 64, c: "black", d: t.splash + 320 },
    { x: 610, y: 655, rad: 30, c: "red", d: t.splash + 420 },
    { x: 1190, y: 70, rad: 26, c: "red", d: t.stamp + 60 }
  ].map(s => `<path class="nl-ru-splash is-${s.c}" style="--d:${ms(s.d)};transform-origin:${X(s.x)}px ${Y(s.y)}px" d="${splash(r, X(s.x), Y(s.y), s.rad)}"/>`).join("");
  const svg = (cls, d, inner) => `<svg class="nl-ru-ink ${cls}" style="--d:${ms(d)}" viewBox="0 0 ${STAGE.w + (2 * STAGE.bleedX)} ${STAGE.h + (2 * STAGE.bleedY)}" aria-hidden="true">${inner}</svg>`;

  /* portrait card */
  const photo = view.img
    ? `<img src="${escapeHTML(view.img)}" alt="">`
    : `<span class="nl-ru-initials">${escapeHTML(view.initials)}</span>`;
  const nameSize = view.nome.length <= 9 ? 76 : view.nome.length <= 13 ? 64 : 52;

  /* PA number: the old one is knocked away by the new one */
  const oldNum = view.after.pa !== view.before.pa
    ? `<b class="nl-ru-old" style="--d:${ms(t.oldNum)};--k:${ms(t.stamp)}">${view.before.pa}</b>` : "";

  /* ink pips */
  const pips = Array.from({ length: PA_MAX }, (_, k) => {
    if ( k < view.before.pa ) return `<i class="is-on" style="--d:${ms(t.pipsOld + (k * 45))};--rot:${f1((r() * 50) - 25)}deg"></i>`;
    if ( k < view.after.pa ) {
      const n = k - view.before.pa;
      return `<i class="is-on is-new" style="--d:${ms(t.pipsNew + (n * t.pipStep))};--rot:${f1((r() * 50) - 25)}deg"></i>`;
    }
    return `<i style="--d:${ms(t.pipsOld + (k * 45))};--rot:${f1((r() * 50) - 25)}deg"></i>`;
  }).join("");

  /* level: flips from the old to the new one when it goes up */
  const tier = view.tierUp
    ? `<span class="nl-ru-tier is-up" style="--d:${ms(t.meta)};--f:${ms(t.tier)}"><b class="nl-ru-tier-old">${escapeHTML(view.tierBefore || "—")}</b><b class="nl-ru-tier-new">${escapeHTML(view.tierAfter)}</b></span>`
    : `<span class="nl-ru-tier" style="--d:${ms(t.meta)}"><b>${escapeHTML(view.tierAfter || "—")}</b></span>`;

  let benefit = "";
  if ( view.benefit ) {
    const b = view.benefit;
    let body;
    if ( b.text ) body = `<p>${escapeHTML(b.text)}</p>${b.secret ? `<p class="nl-ru-bn-secret"><i class="fa-solid fa-eye-slash"></i> Os jogadores ainda não veem este texto: revele o benefício na lista.</p>` : ""}`;
    else if ( b.empty ) body = `<p class="nl-ru-bn-unknown">Este morador não tem benefício ${escapeHTML(b.label)} anotado.</p>`;
    else body = `<p class="nl-ru-bn-unknown"><i class="fa-solid fa-circle-question"></i> O mestre ainda vai revelar este benefício.</p>`;
    benefit = `<div class="nl-ru-benefit">
      <div class="nl-ru-bn-tag" style="--d:${ms(t.benefit)}">Novo benefício!</div>
      <div class="nl-ru-bn-box" style="--d:${ms(t.benefit + 150)}">
        <div class="nl-ru-bn-head"><i class="fa-solid fa-gift"></i> ${escapeHTML(b.label)} <small>${escapeHTML(b.range)}</small></div>
        ${body}
      </div>
    </div>`;
  }

  return `<div class="nl-ru-dim"></div>
  <div class="nl-ru-stage" style="--shake:${ms(t.shake)}">
    <div class="nl-ru-shake">
      ${svg("is-red", t.red, `<path class="nl-ru-stroke-shadow" transform="translate(10 14)" d="${red.body}"/><path class="nl-ru-stroke" d="${red.body}"/><path class="nl-ru-stroke-light" d="${red.streaks}"/>`)}
      ${svg("is-black", t.black, `<path class="nl-ru-stroke" d="${black.body}"/>`)}
      ${svg("is-splashes", 0, splashes)}

      <figure class="nl-ru-card" style="--d:${ms(t.card)};--nl-color:${view.color}">
        <span class="nl-ru-tape"></span>
        <div class="nl-ru-photo">${photo}</div>
        <figcaption>${escapeHTML(view.local || "Candeh'ssa")}</figcaption>
      </figure>

      ${view.udDone ? `<div class="nl-ru-udtag" style="--d:${ms(t.ud)}">Última Demanda cumprida!</div>` : ""}
      <div class="nl-ru-tag" style="--d:${ms(t.tag)}">Afinidade</div>
      <div class="nl-ru-name" style="--d:${ms(t.name)};font-size:${nameSize}px"><span>${escapeHTML(view.nome)}</span></div>
      <div class="nl-ru-meta">
        <span class="nl-ru-with" style="--d:${ms(t.meta - 60)}">com <b>${escapeHTML(view.player)}</b></span>
        <span class="nl-ru-label" style="--d:${ms(t.meta)}">Nível</span>
        ${tier}
      </div>

      <div class="nl-ru-rank">
        <span class="nl-ru-rank-label" style="--d:${ms(t.oldNum - 60)}">PA</span>
        <span class="nl-ru-num">${oldNum}<b class="nl-ru-new" style="--d:${ms(t.stamp)}">${view.after.pa}</b></span>
        <span class="nl-ru-of" style="--d:${ms(t.stamp + 160)}">de ${PA_MAX}</span>
      </div>
      <div class="nl-ru-pips" title="${view.after.pa} de ${PA_MAX}">${pips}</div>
      ${view.waitingUd ? `<div class="nl-ru-waiting" style="--d:${ms(t.tier)}"><i class="fa-solid fa-scroll"></i> Íntimo: falta a Última Demanda</div>` : ""}

      ${benefit}
    </div>
    <div class="nl-ru-hint" style="--d:${ms(t.hint)}">clique para continuar</div>
  </div>`;
}

/* ---------------------------------------------------------------------------------------------- */
/*  Sound: brush whoosh, slam, stamp and a little rising chime (synthesized, no files)             */
/* ---------------------------------------------------------------------------------------------- */

let ownContext = null;

function interfaceVolume() {
  try {
    const v = Number(game.settings.get("core", "globalInterfaceVolume"));
    return Number.isFinite(v) ? v : 0.5;
  } catch {
    return 0.5;
  }
}

/** Foundry's interface context (already unlocked by the first click, follows the interface volume). */
function audioOut() {
  const foundryCtx = game.audio?.interface;
  if ( foundryCtx && !game.audio.locked ) {
    if ( foundryCtx.gainNode ) return { ctx: foundryCtx, dest: foundryCtx.gainNode, vol: 0.55 };
    return { ctx: foundryCtx, dest: foundryCtx.destination, vol: 0.55 * interfaceVolume() };
  }
  const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if ( !AC ) return null;
  ownContext ??= new AC();
  if ( ownContext.state === "suspended" ) ownContext.resume().catch(() => null);
  return { ctx: ownContext, dest: ownContext.destination, vol: 0.55 * interfaceVolume() };
}

const hz = midi => 440 * (2 ** ((midi - 69) / 12));

function tone(ctx, out, { f, f2 = null, t, d, type = "triangle", g = 0.12, a = 0.008 }) {
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f, t);
  if ( f2 ) osc.frequency.exponentialRampToValueAtTime(f2, t + d);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(g, t + a);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + d);
  osc.connect(amp).connect(out);
  osc.start(t);
  osc.stop(t + d + 0.05);
}

function noise(ctx, out, { t, d, from, to, g = 0.2, type = "bandpass", q = 0.9 }) {
  const len = Math.ceil(ctx.sampleRate * d);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for ( let i = 0; i < len; i++ ) data[i] = (Math.random() * 2) - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, t);
  filter.frequency.exponentialRampToValueAtTime(to, t + d);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(g, t + (d * 0.25));
  amp.gain.exponentialRampToValueAtTime(0.0001, t + d);
  src.connect(filter).connect(amp).connect(out);
  src.start(t);
  src.stop(t + d);
}

function inkSound(view, t) {
  const o = audioOut();
  if ( !o || o.vol < 0.01 ) return;
  const { ctx } = o;
  const out = ctx.createGain();
  out.gain.value = o.vol;
  out.connect(o.dest);
  const at = v => ctx.currentTime + 0.03 + (v / 1000);
  /* brush across the screen */
  noise(ctx, out, { t: at(t.red - 20), d: 0.42, from: 280, to: 2600, g: 0.22 });
  noise(ctx, out, { t: at(t.black), d: 0.3, from: 500, to: 3400, g: 0.12 });
  /* the card slams down with a splash */
  tone(ctx, out, { f: 130, f2: 48, t: at(t.card + 200), d: 0.26, type: "sine", g: 0.38 });
  noise(ctx, out, { t: at(t.card + 200), d: 0.2, from: 2400, to: 700, g: 0.1, type: "highpass", q: 0.5 });
  /* the number is stamped */
  tone(ctx, out, { f: 110, f2: 42, t: at(t.stamp + 150), d: 0.3, type: "sine", g: 0.42 });
  noise(ctx, out, { t: at(t.stamp + 150), d: 0.16, from: 3000, to: 900, g: 0.12, type: "highpass", q: 0.5 });
  for ( const n of [67, 74] ) tone(ctx, out, { f: hz(n), t: at(t.stamp + 150), d: 0.32, type: "square", g: 0.045 });
  /* a pluck for each new pip, going up */
  const gained = Math.max(1, view.after.pa - view.before.pa);
  for ( let i = 0; i < gained; i++ ) {
    const n = 72 + [0, 2, 4, 7, 9, 12, 14][Math.min(6, view.before.pa + i)];
    tone(ctx, out, { f: hz(n), t: at(t.pipsNew + (i * t.pipStep) + 40), d: 0.2, type: "triangle", g: 0.12 });
  }
  /* a new level: a short rising chime */
  if ( view.tierUp ) {
    [72, 76, 79, 84, 88].forEach((n, i) => {
      tone(ctx, out, { f: hz(n), t: at(t.tier + (i * 70)), d: 0.4 - (i * 0.03), type: "triangle", g: 0.09 });
      tone(ctx, out, { f: hz(n + 12), t: at(t.tier + (i * 70)), d: 0.25, type: "sine", g: 0.03 });
    });
  }
}

/* ---------------------------------------------------------------------------------------------- */
/*  Show and close                                                                                 */
/* ---------------------------------------------------------------------------------------------- */

function fitScale() {
  const s = Math.min(window.innerWidth / STAGE.w, window.innerHeight / STAGE.h);
  return Math.max(0.35, Math.min(1.6, s));
}

/** Draw one rank-up on this screen. Returns { close }. */
export function play(view, { sound = true } = {}) {
  const t = timeline(view);
  const root = document.createElement("div");
  root.className = "npc-libertacao nl-ru";
  root.setAttribute("role", "status");
  root.setAttribute("aria-label", `${view.nome} e ${view.player}: ${view.after.pa} PA${view.tierAfter ? `, ${view.tierAfter}` : ""}`);
  root.style.setProperty("--nl-ru-scale", fitScale());
  root.innerHTML = markup(view);
  document.body.append(root);

  let closed = false;
  const onResize = () => root.style.setProperty("--nl-ru-scale", fitScale());
  const onKey = event => {
    if ( event.key !== "Escape" ) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close();
  };
  const timer = setTimeout(() => close(), t.end);
  function close() {
    if ( closed ) return;
    closed = true;
    clearTimeout(timer);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("keydown", onKey, { capture: true });
    const done = () => {
      root.remove();
      if ( current === handle ) current = null;
      setTimeout(playNext, 120);
    };
    const anim = root.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: "ease-in", fill: "forwards" });
    root.querySelector(".nl-ru-shake")?.animate?.(
      [{ transform: "none" }, { transform: "translateX(90px) skewX(-8deg)" }],
      { duration: 320, easing: "ease-in", fill: "forwards" }
    );
    if ( anim?.finished ) anim.finished.catch(() => null).finally(done);
    else done();
  }
  const handle = { close, root };
  root.addEventListener("pointerdown", event => {
    event.preventDefault();
    event.stopPropagation();
    close();
  });
  window.addEventListener("resize", onResize);
  window.addEventListener("keydown", onKey, { capture: true });
  if ( sound ) {
    try {
      inkSound(view, t);
    } catch ( err ) {
      console.warn(`${MODULE_ID} | som da animação`, err);
    }
  }
  return handle;
}

/** Close the rank-up on screen (and, with all, forget the ones waiting). */
export function closeRankUp({ all = false } = {}) {
  if ( all ) queue.length = 0;
  current?.close();
}

/** Load the display font before the first rank-up, so the text never pops in late. */
export function preloadFont() {
  document.fonts?.load?.("40px \"NL Bangers\"").catch(() => null);
}
