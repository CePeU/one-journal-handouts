import { CONSTANTS } from "../shared/constants";
import { SETTINGS } from "./settings";
import { aiJournalPath } from "../shared/ai_journal-targets";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const MODULE = CONSTANTS.MODULE_NAME;

export const AI_SETTINGS = {
  TARGETS: "ai-targets",
  PICKER: "ai-picker",
  KEEP_COPY: "ai-keep-copy"
};

/** Register destination options and the configuration menu. */
export function aiRegisterSettings() {
  game.settings.register(MODULE, AI_SETTINGS.TARGETS, {
    scope: "world",
    config: false,
    type: new foundry.data.fields.ArrayField(new foundry.data.fields.StringField(), {
      initial: [],
      gmOnly: true
    })
  });
  game.settings.register(MODULE, AI_SETTINGS.PICKER, {
    scope: "world", config: false, type: Boolean, default: false
  });
  game.settings.register(MODULE, AI_SETTINGS.KEEP_COPY, {
    scope: "world", config: true, type: Boolean, default: true,
    name: MODULE + ".ai.keep-copy",
    hint: MODULE + ".ai.keep-copy-hint"
  });
  game.settings.registerMenu(MODULE, AI_SETTINGS.TARGETS, {
    name: MODULE + ".ai.targets",
    label: MODULE + ".ai.configure",
    hint: MODULE + ".ai.targets-hint",
    restricted: true,
    icon: "fas fa-book",
    type: AiTargetSettings
  });
}

class AiTargetSettings extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "ojh-ai-targets",
    tag: "form",
    window: { title: MODULE + ".ai.targets", contentClasses: ["standard-form"] },
    position: { width: 550, height: "auto" },
    form: { handler: AiTargetSettings.save, closeOnSubmit: true }
  };

  static PARTS = {
    form: { template: "modules/" + MODULE + "/templates/ai_targets.hbs" }
  };

  async _prepareContext(options) {
    const primary = game.settings.get(MODULE, SETTINGS.PLAYERS_JOURNAL);
    const journals = game.journal.contents.filter(journal => journal.id !== primary);
    const choices = journals.map(journal => ({ id: journal.id, name: aiJournalPath(journal) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const targets = game.settings.get(MODULE, AI_SETTINGS.TARGETS)
      .map(id => choices.find(choice => choice.id === id)).filter(Boolean);
    return {
      ...(await super._prepareContext(options)),
      choices,
      targets,
      picker: game.settings.get(MODULE, AI_SETTINGS.PICKER)
    };
  }

  _onRender(context, options) {
    super._onRender(context, options);
    const list = this.element.querySelector("[data-targets]");
    const select = this.element.querySelector("[data-journal-select]");
    let dragged;
    const refresh = () => {
      const ids = new Set(Array.from(list.children, row => row.dataset.id));
      for (const option of select.options) option.disabled = ids.has(option.value);
      select.value = "";
    };
    this.element.querySelector("[data-add]").addEventListener("click", () => {
      const option = select.selectedOptions[0];
      if (!option?.value || option.disabled) return;
      const row = list.querySelector("li")?.cloneNode(true)
        ?? this.element.querySelector("template").content.firstElementChild.cloneNode(true);
      row.dataset.id = option.value;
      row.querySelector("[data-name]").textContent = option.textContent;
      list.append(row);
      refresh();
    });
    list.addEventListener("click", event => {
      const button = event.target.closest("[data-remove]");
      if (!button) return;
      button.closest("li").remove();
      refresh();
    });
    list.addEventListener("dragstart", event => {
      dragged = event.target.closest("li");
      if (!dragged) return;
      event.dataTransfer.setData("text/plain", dragged.dataset.id);
      event.dataTransfer.effectAllowed = "move";
    });
    list.addEventListener("dragover", event => {
      if (!dragged) return;
      event.preventDefault();
      const row = event.target.closest("li");
      if (!row || row === dragged) return;
      const bounds = row.getBoundingClientRect();
      list.insertBefore(dragged, event.clientY < bounds.top + bounds.height / 2 ? row : row.nextSibling);
    });
    list.addEventListener("drop", event => event.preventDefault());
    list.addEventListener("dragend", () => { dragged = null; });
    refresh();
  }

  static async save(_event, form) {
    const ids = Array.from(form.querySelectorAll("[data-targets] > li"), row => row.dataset.id);
    await game.settings.set(MODULE, AI_SETTINGS.TARGETS, ids);
    await game.settings.set(MODULE, AI_SETTINGS.PICKER, form.elements.picker.checked);
  }
}
