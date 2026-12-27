import { SETTINGS } from "../settings/settings";
import { CONSTANTS } from "../shared/constants";
import { EVENTS } from "../shared/sockets";
// AI: Load the destination selection helpers.
import { aiChooseTarget, aiHasTargets } from "../shared/ai_journal-targets";
// AI: Load the original-ID transfer helper.
import { aiMoveWithCopy } from "../shared/ai_move-page";
// AI: Access the new sharing option.
import { AI_SETTINGS } from "../settings/ai_target-settings";

/**
 * Add a button to the GM journal to share handouts to players
 */
export const addGMJournalButton = () => {
  const hooks = ["getJournalSheetHeaderButtons", "getHeaderControlsJournalEntrySheet"];
  for (const hook of hooks) {
    Hooks.on(hook, (journal, buttons) => {
      // Only GM are allowed
      if (!game.users.current.isGM) return;

      // Making sure settings are set
      const gmJournalId = game.settings.get(CONSTANTS.MODULE_NAME, SETTINGS.GM_JOURNAL);
      // -AI: const playersJournalId = game.settings.get(CONSTANTS.MODULE_NAME, SETTINGS.PLAYERS_JOURNAL);
      const sharingMode = game.settings.get(CONSTANTS.MODULE_NAME, SETTINGS.SHARING_MODE);
      const duplicatedJournalId = game.settings.get(
        CONSTANTS.MODULE_NAME,
        SETTINGS.DUPLICATED_JOURNAL
      );
      // -AI: if (!gmJournalId || !playersJournalId) return;
      // AI: Additional destinations work even without a configured primary journal.
      if (!gmJournalId) return;

      // Add the button
      if (buttons.find((button) => button.class === CONSTANTS.MODULE_NAME)) return;
      if (
        journal instanceof foundry.appv1.api.DocumentSheet ||
        journal instanceof foundry.applications.sheets.journal.JournalEntrySheet
      ) {
        // -AI: if (gmJournalId === "all" && journal.document.id === playersJournalId) return;
        // AI: Show the action only when another journal can be selected.
        if (!aiHasTargets(journal.document.id)) return;
        if (gmJournalId !== "all" && journal.document.id !== gmJournalId) return;

        const action = async () => {
          // -AI: Making sure players journal exists
          // -AI: const playersJournal = game.journal.get(playersJournalId);
          // -AI: if (!playersJournal)
          // -AI:   return ui.notifications.error(
          // -AI:     game.i18n.localize(`${CONSTANTS.MODULE_NAME}.no-players-journal`)
          // -AI:   );

          // Get the currently viewed page
          // -AI: const pageId = journal.pagesInView[0]?.dataset?.pageId;
          // AI: Capture the currently selected V14 page before opening the destination dialog.
          const pageId = journal.pageId ?? journal.pagesInView?.[0]?.dataset?.pageId;
          if (!pageId) return;

          // AI: Open the destination selector and stop on cancellation.
          const playersJournal = await aiChooseTarget(journal.document.id);
          // AI: Verify that both documents still exist after the dialog.
          if (!playersJournal || !journal.document.pages.has(pageId)) return;

          // AI: Move the original with its ID when keeping a source copy in default mode.
          if (sharingMode === "default" && game.settings.get(CONSTANTS.MODULE_NAME, AI_SETTINGS.KEEP_COPY)) {
            // AI: Transfer the selected page and recreate a source copy.
            const movedPage = await aiMoveWithCopy(journal.document, pageId, playersJournal);
            // AI: Stop if the transfer failed.
            if (!movedPage) return;
            // AI: Share the transferred original using the existing socket workflow.
            openJournal(playersJournal, movedPage.id);
            // AI: Notify the GM after both operations succeeded.
            ui.notifications.info(game.i18n.localize(`${CONSTANTS.MODULE_NAME}.successful`));
            // AI: Skip the legacy cloning path.
            return;
          }

          // Check if page has already been created in the players journal (using flags)
          const existingPage = playersJournal.pages.find(
            (p) =>
              p.flags?.[CONSTANTS.MODULE_NAME] === pageId ||
              p.flags?.[CONSTANTS.MODULE_NAME]?.pageId === pageId
          );

          if (existingPage) {
            // If already created
            openJournal(playersJournal, existingPage.id);
          } else {
            // if not created yet
            const newPage = await createNewPage(journal, pageId, playersJournal);

            // If should duplicate
            if (sharingMode === "duplicate") {
              const duplicatedJournal = game.journal.get(duplicatedJournalId);

              if (!duplicatedJournal)
                return ui.notifications.error(
                  game.i18n.localize(`${CONSTANTS.MODULE_NAME}.no-duplicated-journal`)
                );

              // -AI: await createNewPage(journal, pageId, duplicatedJournal);
              // AI: Avoid creating a second copy in the chosen destination.
              if (duplicatedJournal.id !== playersJournal.id) await createNewPage(journal, pageId, duplicatedJournal);
              deletePage(journal, pageId);
            }

            // If should delete
            if (sharingMode === "delete") deletePage(journal, pageId);

            //Finally open the page
            openJournal(playersJournal, newPage.id);
          }

          // Inform GM of success
          ui.notifications.info(game.i18n.localize(`${CONSTANTS.MODULE_NAME}.successful`));
        };

        buttons.unshift({
          icon: "fas fa-square-share-nodes fa-fw",
          label: `${CONSTANTS.MODULE_NAME}.share-with-players`,
          class: CONSTANTS.MODULE_NAME,
          // AI: Provide the unique action identifier used by V14 header controls.
          action: CONSTANTS.MODULE_NAME,

          onClick: action,
          onclick: action
        });
      }
    });
  }
};

/**
 * Clone and add a new page from the GM journal to the players journal
 * @param {JournalEntry} journal the GM journal
 * @param {string} pageId the page id to share
 * @param {JournalEntry} playersJournal  the players journal
 * @returns {JournalEntryPage} the newly created page
 */
const createNewPage = async (journal, pageId, playersJournal) => {
  // Clone the current page
  const page = Object.assign({}, journal.document.pages.find((p) => p.id === pageId).toObject());

  // Add a flag indicating the original page ID
  foundry.utils.setProperty(page, `flags.${CONSTANTS.MODULE_NAME}`, { pageId });

  // Figure out the new sort (so this will be the last page added)
  const allSorts = playersJournal.pages.map((p) => p.sort);
  const currentMaxSort = allSorts.length ? Math.max(...allSorts) : 0;
  page.sort = currentMaxSort + 10_000;

  // Create a new page in the players journal
  const [newPage] = await playersJournal.createEmbeddedDocuments("JournalEntryPage", [page]);

  // Return the new page
  return newPage;
};

/**
 * Delete a page from a journal
 * @param {JournalEntry} journal the journal
 * @param {string} pageId the page id to delete
 */
const deletePage = async (journal, pageId) => {
  const page = journal.document.pages.find((p) => p.id === pageId);
  if (!page) return;

  await journal.document.deleteEmbeddedDocuments("JournalEntryPage", [page.id]);
};

/**
 * Open the a journal on a specific page id
 * @param {JournalEntry} journal the journal object
 * @param {string} pageId the page id
 */
const openJournal = (journal, pageId) => {
  // Open to players
  game.socket.emit(`module.${CONSTANTS.MODULE_NAME}`, {
    event: EVENTS.OPEN_PAGE,
    journalId: journal.id,
    pageId
  });

  // Open to GM if setting is enabled
  const openPage = game.settings.get(CONSTANTS.MODULE_NAME, SETTINGS.OPEN_PAGE);
  if (openPage) {
    journal.sheet.render(true, {
      pageId,
      // -AI: sheetMode: foundry.applications.sheets.journal.JournalEntrySheet.VIEW_MODES
      // AI: Open the specific original page in single-page mode.
      mode: foundry.applications.sheets.journal.JournalEntrySheet.VIEW_MODES.SINGLE
    });
  }
};
