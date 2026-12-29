import { MODULE_ID, MODULE_TITLE, TEMPLATES, colorFor, initials } from "./constants.mjs";
import { LOCAIS, TIERS } from "./data.mjs";
import { TIER_KEYS, changeNpcs, getNpc, normalizeNpc } from "./store.mjs";
import { guardActions } from "./errors.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

function readForm(form) {
  const out = {};
  for ( const el of form.querySelectorAll("[name]") ) out[el.getAttribute("name")] = el.type === "checkbox" ? el.checked : el.value;
  return out;
}

function mergeLines(textValue, previous) {
  const old = new Map(previous.map(x => [x.t.trim().toLowerCase(), x.rev]));
  return String(textValue ?? "").split(/\r?\n/).map(s => s.trim()).filter(Boolean)
    .map(t => ({ t, rev: old.get(t.toLowerCase()) ?? false }));
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const texts = entries => entries.map(x => x.t);

function applyEdits(current, base, edited) {
  const out = { ...current };
  for ( const key of ["nome", "img", "local", "pagina", "descricao", "notas", "oculto"] ) if ( edited[key] !== base[key] ) out[key] = edited[key];
  for ( const key of ["gostos", "desgostos"] ) {
    if ( !same(texts(edited[key]), texts(base[key])) ) out[key] = mergeLines(texts(edited[key]).join("\n"), current[key]);
  }
  for ( const key of ["demanda", ...TIER_KEYS] ) if ( edited[key].t !== base[key].t ) out[key] = { t: edited[key].t, rev: false };
  return out;
}

export class NpcEditor extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(options = {}) {
    super(options);
    this.draft = normalizeNpc(options.npc ?? {});
    this.isNew = !!options.isNew;
  }

  static DEFAULT_OPTIONS = {
    classes: ["npc-libertacao", "nl-editor-app"],
    tag: "form",
    window: { icon: "nl-ic nl-ic-user-pen", resizable: true },
    position: { width: 640, height: 780 },
    form: { handler: NpcEditor.#onSubmit, submitOnChange: false, closeOnSubmit: true },
    actions: guardActions({ browse: NpcEditor.#onBrowse })
  };

  static PARTS = {
    form: { template: `${TEMPLATES}/editor.hbs`, scrollable: [".nl-scroll"] }
  };

  static open(id) {
    if ( !game.user.isGM ) return null;
    const npc = id ? getNpc(id) : normalizeNpc({ nome: "Novo morador", book: false });
    if ( !npc ) {
      ui.notifications.warn(`${MODULE_TITLE}: morador não encontrado.`);
      return null;
    }
    const appId = `${MODULE_ID}-editor-${npc.id}`;
    const existing = foundry.applications.instances.get(appId);
    if ( existing ) {
      existing.bringToFront?.();
      return existing;
    }
    const app = new NpcEditor({ id: appId, npc, isNew: !id });
    app.render({ force: true });
    return app;
  }

  get title() {
    return this.isNew ? "Novo morador" : `Editar: ${this.draft.nome}`;
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const n = this.draft;
    Object.assign(context, {
      n,
      initials: initials(n.nome),
      color: colorFor(n.nome),
      locais: LOCAIS,
      gostosText: n.gostos.map(x => x.t).join("\n"),
      desgostosText: n.desgostos.map(x => x.t).join("\n"),
      tiers: TIER_KEYS.map(k => ({ key: k, label: TIERS[k].label, range: TIERS[k].range, t: n[k].t }))
    });
    return context;
  }

  #form() {
    return this.element.tagName === "FORM" ? this.element : this.element.querySelector("form");
  }

  static async #onBrowse() {
    const input = this.#form().querySelector("input[name=img]");
    const FP = foundry.applications.apps.FilePicker.implementation;
    const picker = new FP({
      type: "image",
      current: input.value || "",
      callback: path => {
        input.value = path;
        const prev = this.element.querySelector(".nl-ed-portrait");
        if ( prev ) prev.replaceChildren(Object.assign(document.createElement("img"), { src: path, alt: "" }));
      }
    });
    picker.render({ force: true });
  }

  static async #onSubmit(event, form) {
    const v = readForm(form);
    const d = this.draft;
    const npc = normalizeNpc({
      ...d,
      nome: v.nome,
      img: v.img,
      local: v.local,
      pagina: v.pagina,
      descricao: v.descricao,
      gostos: mergeLines(v.gostos, d.gostos),
      desgostos: mergeLines(v.desgostos, d.desgostos),
      demanda: { t: v.demanda },
      notas: v.notas,
      oculto: !!v.oculto,
      ...Object.fromEntries(TIER_KEYS.map(k => [k, { t: v[k] }]))
    });
    await changeNpcs(npcs => (npcs.some(n => n.id === npc.id)
      ? npcs.map(n => (n.id === npc.id ? applyEdits(n, d, npc) : n))
      : [...npcs, npc]));
    const { NpcApp } = await import("./npc-app.mjs");
    NpcApp.open({ focus: npc.id });
  }
}
