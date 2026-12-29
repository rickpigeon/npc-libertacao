import { MODULE_ID, MODULE_TITLE } from "./constants.mjs";
import { getAffinity, getNpcs, getPlayers, registerSettings } from "./store.mjs";
import { NpcApp } from "./npc-app.mjs";
import { listenSocket, showToAll } from "./broadcast.mjs";
import { watchUncaught } from "./errors.mjs";
import { closeRankUp, preloadFont, replayRankUp } from "./rankup.mjs";

let refreshTimer = null;
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => NpcApp.refresh(), 40);
}

Hooks.once("init", () => {
  watchUncaught();
  registerSettings(scheduleRefresh);
  game.keybindings.register(MODULE_ID, "abrir", {
    name: `Abrir ${MODULE_TITLE}`,
    editable: [],
    restricted: false,
    onDown: () => {
      NpcApp.open();
      return true;
    }
  });
});

Hooks.once("ready", () => {
  listenSocket();
  preloadFont();
  const module = game.modules.get(MODULE_ID);
  if ( module ) {
    module.api = {
      open: (focus = null) => NpcApp.open({ focus }),
      show: (focus = null) => showToAll(focus),
      npcs: () => getNpcs(),
      players: () => getPlayers(),
      affinity: () => getAffinity(),
      rankUp: (npcId, playerId, { local = false } = {}) => replayRankUp(npcId, playerId, { local }),
      closeRankUp: () => closeRankUp({ all: true })
    };
  }
});

function onSettingChanged(setting) {
  if ( String(setting?.key ?? "").startsWith(`${MODULE_ID}.`) ) scheduleRefresh();
}
Hooks.on("createSetting", onSettingChanged);
Hooks.on("updateSetting", onSettingChanged);

Hooks.on("getSceneControlButtons", controls => {
  const tokens = controls?.tokens;
  if ( !tokens?.tools ) return;
  tokens.tools.npcLibertacao = {
    name: "npcLibertacao",
    title: MODULE_TITLE,
    icon: "nl-ic nl-ic-users",
    order: Object.keys(tokens.tools).length,
    button: true,
    visible: true,
    onChange: () => NpcApp.open()
  };
});
