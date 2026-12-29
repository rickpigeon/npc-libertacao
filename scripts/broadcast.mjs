import { MODULE_TITLE, SOCKET } from "./constants.mjs";
import { reportError } from "./errors.mjs";
import { NpcApp } from "./npc-app.mjs";
import { receiveRankUp } from "./rankup.mjs";

export function showToAll(focus = null) {
  if ( !game.user.isGM ) return;
  game.socket.emit(SOCKET, { type: "open", focus, from: game.user.id });
  ui.notifications.info(`${MODULE_TITLE}: lista aberta para todos os jogadores.`);
}

const isFromGM = (data, senderId) => !!(game.users.get(senderId) ?? game.users.get(data?.from))?.isGM;

export function listenSocket() {
  game.socket.on(SOCKET, (data, senderId) => {
    try {
      if ( !isFromGM(data, senderId) ) return;
      if ( data.type === "open" ) NpcApp.open({ focus: typeof data.focus === "string" ? data.focus : null });
      else if ( data.type === "rankup" ) receiveRankUp(data);
    } catch ( err ) {
      reportError(err, "socket");
    }
  });
}
