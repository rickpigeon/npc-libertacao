/**
 * NPC Libertação: messages on `module.npc-libertacao`. Only GM messages are obeyed.
 *   { type: "open", focus, from }     "Mostrar a todos": open the list (focused on one resident)
 *   { type: "rankup", ..., from }     the affinity rank-up screen (see rankup.mjs)
 */
import { MODULE_TITLE, SOCKET } from "./constants.mjs";
import { reportError } from "./errors.mjs";
import { NpcApp } from "./npc-app.mjs";
import { receiveRankUp } from "./rankup.mjs";

export function showToAll(focus = null) {
  if ( !game.user.isGM ) return;
  game.socket.emit(SOCKET, { type: "open", focus, from: game.user.id });
  ui.notifications.info(`${MODULE_TITLE}: lista aberta para todos os jogadores.`);
}

export function listenSocket() {
  game.socket.on(SOCKET, data => {
    try {
      if ( !game.users.get(data?.from)?.isGM ) return;
      if ( data.type === "open" ) NpcApp.open({ focus: typeof data.focus === "string" ? data.focus : null });
      else if ( data.type === "rankup" ) receiveRankUp(data);
    } catch ( err ) {
      reportError(err, "socket");
    }
  });
}
