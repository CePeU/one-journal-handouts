import { CONSTANTS } from "./constants";
import { SETTINGS } from "../settings/settings";
import { AI_SETTINGS } from "../settings/ai_target-settings";

const MODULE = CONSTANTS.MODULE_NAME;
const localize = key => game.i18n.localize(MODULE + ".ai." + key);
const PICKER = "__ai_picker__";

/**
 * Return the journal name with its folder path.
 * @param {JournalEntry} journal
 * @returns {string}
 */
export function aiJournalPath(journal) {
  const names = [journal.name];
  for (let folder = journal.folder; folder; folder = game.folders.get(folder._source.folder)) {
    names.unshift(folder.name);
  }
  return names.join(" / ");
}

/**
 * Resolve configured destination journals in their saved order.
 * @param {string} sourceId
 * @returns {JournalEntry[]}
 */
export function aiTargets(sourceId) {
  const ids = [game.settings.get(MODULE, SETTINGS.PLAYERS_JOURNAL),
    ...game.settings.get(MODULE, AI_SETTINGS.TARGETS)];
  return [...new Set(ids)].filter(id => id !== sourceId)
    .map(id => game.journal.get(id)).filter(Boolean);
}

/**
 * Check whether another journal can be selected.
 * @param {string} sourceId
 * @returns {boolean}
 */
export function aiHasTargets(sourceId) {
  return aiTargets(sourceId).length > 0 ||
    (game.settings.get(MODULE, AI_SETTINGS.PICKER) && game.journal.contents.some(j => j.id !== sourceId));
}

/**
 * Choose a configured destination or open the journal tree.
 * @param {string} sourceId
 * @returns {Promise<JournalEntry|undefined>}
 */
export async function aiChooseTarget(sourceId) {
  const targets = aiTargets(sourceId);
  const picker = game.settings.get(MODULE, AI_SETTINGS.PICKER) &&
    game.journal.contents.some(j => j.id !== sourceId);
  if (!picker && targets.length <= 1) return targets[0];
  const select = document.createElement("select");
  select.name = "target";
  for (const journal of targets) select.add(new Option(aiJournalPath(journal), journal.id));
  if (picker) select.add(new Option(localize("browse"), PICKER));
  const result = await foundry.applications.api.DialogV2.input({
    window: { title: localize("choose") },
    content: select.outerHTML,
    rejectClose: false,
    ok: { label: localize("choose") }
  });
  if (!result) return;
  if (result.target === PICKER) return aiBrowseJournals(sourceId);
  return game.journal.get(result.target);
}

/**
 * Show journals grouped by their world directory folders.
 * @param {string} sourceId
 * @returns {Promise<JournalEntry|undefined>}
 */
async function aiBrowseJournals(sourceId) {
  const folders = game.folders.contents.filter(folder => folder.type === "JournalEntry");
  const journals = game.journal.contents.filter(journal => journal.id !== sourceId);
  const tree = document.createElement("div");
  tree.className = "ai-journal-tree";
  const sorted = items => [...items].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  const build = (container, folderId) => {
    for (const folder of sorted(folders.filter(f => (f._source.folder ?? null) === folderId))) {
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = folder.name;
      details.append(summary);
      build(details, folder.id);
      if (details.querySelector("input")) container.append(details);
    }
    for (const journal of sorted(journals.filter(j => (j.folder?.id ?? null) === folderId))) {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "journal";
      input.value = journal.id;
      label.append(input, document.createTextNode(journal.name));
      container.append(label);
    }
  };
  build(tree, null);
  const result = await foundry.applications.api.DialogV2.input({
    window: { title: localize("browse") },
    position: { width: 500, height: "auto" },
    content: tree.outerHTML,
    rejectClose: false,
    ok: { label: localize("choose") }
  });
  return result?.journal ? game.journal.get(result.journal) : undefined;
}
