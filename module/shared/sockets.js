import { SETTINGS } from "../settings/settings";
import { CONSTANTS } from "./constants";

/** Events global names */
export const EVENTS = {
  OPEN_PAGE: "open-page"
};

/**
 * Register sockets for the module
 */
export const registerSockets = () => {
  // Render a journal entry page
  game.socket.on(`module.${CONSTANTS.MODULE_NAME}`, ({ event, journalId, pageId }) => {
    if (event !== EVENTS.OPEN_PAGE) return;

    const blacklistSettings = game.settings.get(CONSTANTS.MODULE_NAME, SETTINGS.BLACKLIST);
    if (blacklistSettings.includes(game.users.current.id)) return;

    const journal = game.journal.get(journalId);
    if (!journal) return;

    journal.sheet.render(true, {
      pageId,
      // -AI: sheetMode: foundry.appv1.sheets.JournalSheet.VIEW_MODES.SINGLE
      // AI: Open the destination page in single-page mode using the documented V14 option.
      mode: foundry.applications.sheets.journal.JournalEntrySheet.VIEW_MODES.SINGLE
    });
  });
};
