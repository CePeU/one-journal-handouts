import { CONSTANTS } from "./constants";

const localize = key => game.i18n.localize(CONSTANTS.MODULE_NAME + ".ai." + key);
const activeMoves = new Set();

/**
 * Preserve the ID of the moved document and create a fresh copy at its old position.
 * @param {JournalEntry} source
 * @param {string} pageId
 * @param {JournalEntry} target
 * @returns {Promise<JournalEntryPage|undefined>}
 */
export async function aiMoveWithCopy(source, pageId, target) {
  const key = source.id + "." + pageId;
  if (activeMoves.has(key)) return;
  const page = source.pages.get(pageId);
  if (!page || source.id === target.id) return;
  if (target.pages.has(pageId)) {
    ui.notifications.error(localize("id-conflict"));
    return;
  }
  const original = page.toObject();
  const moved = foundry.utils.deepClone(original);
  // Categories belong to the parent journal. Unassign an unavailable destination category.
  if (moved.category && !target.categories?.has(moved.category)) moved.category = null;
  moved.sort = Math.max(0, ...target.pages.map(p => p.sort)) + 10000;
  let created;
  activeMoves.add(key);
  try {
    [created] = await target.createEmbeddedDocuments("JournalEntryPage", [moved], { keepId: true });
    if (!created || created.id !== pageId) throw new Error(localize("move-failed"));
    await source.deleteEmbeddedDocuments("JournalEntryPage", [pageId]);
    if (source.pages.has(pageId)) throw new Error(localize("move-failed"));
    const copy = foundry.utils.deepClone(original);
    delete copy._id;
    const [replacement] = await source.createEmbeddedDocuments("JournalEntryPage", [copy]);
    if (!replacement) throw new Error(localize("move-failed"));
    return created;
  } catch (error) {
    // Keep at least one original. Roll back the destination only after the source is restored.
    try {
      if (!source.pages.has(pageId)) {
        await source.createEmbeddedDocuments("JournalEntryPage", [original], { keepId: true });
      }
      if (created && source.pages.has(pageId)) {
        await target.deleteEmbeddedDocuments("JournalEntryPage", [created.id]);
      }
    } catch (rollbackError) {
      console.error(CONSTANTS.MODULE_NAME, rollbackError);
    }
    console.error(CONSTANTS.MODULE_NAME, error);
    ui.notifications.error(localize("move-failed"));
  } finally {
    activeMoves.delete(key);
  }
}
