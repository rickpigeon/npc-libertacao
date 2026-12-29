import { MODULE_TITLE, escapeHTML } from "./constants.mjs";
import { TIERS } from "./data.mjs";
import { setting } from "./store.mjs";

async function post(html) {
  const cls = CONFIG.ChatMessage?.documentClass ?? globalThis.ChatMessage;
  return cls.create({ content: `<div class="npc-libertacao nl-chat">${html}</div>`, speaker: { alias: MODULE_TITLE } });
}

export async function announceReveal(npc, kind, value = "") {
  if ( npc.oculto || !setting("anunciar", true) ) return;
  const name = `<strong>${escapeHTML(npc.nome)}</strong>`;
  const v = escapeHTML(value);
  let line;
  if ( kind === "gosto" ) line = `<i class="nl-ic nl-ic-heart"></i> ${name} gosta de: ${v}.`;
  else if ( kind === "desgosto" ) line = `<i class="nl-ic nl-ic-heart-pulse"></i> ${name} não gosta de: ${v}.`;
  else if ( kind === "demanda" ) line = `<i class="nl-ic nl-ic-scroll"></i> Última Demanda de ${name}: ${v}`;
  else if ( TIERS[kind] ) line = `<i class="nl-ic nl-ic-gift"></i> Benefício ${TIERS[kind].label} (${TIERS[kind].range}) de ${name}: ${v}`;
  else if ( kind === "morador" ) line = `<i class="nl-ic nl-ic-user-plus"></i> Vocês conheceram ${name}${npc.local ? ` (${escapeHTML(npc.local)})` : ""}.`;
  else return;
  return post(line);
}

export async function announcePa(npc, playerName, pa, tierLabel) {
  if ( npc.oculto || !setting("anunciarPA", false) ) return;
  return post(`<i class="nl-ic nl-ic-users-round"></i> <strong>${escapeHTML(playerName)}</strong> e <strong>${escapeHTML(npc.nome)}</strong>: ${pa} PA${tierLabel ? ` (${escapeHTML(tierLabel)})` : ""}.`);
}
