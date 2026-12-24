import { localize, resolveLang } from "../localize";
import { loadEditorLanguage } from "../translations/tables";
import { pageLanguage } from "./page-language";

/**
 * A card's editor and the texts it shows, for `getConfigElement`.
 *
 * In the single-file bundle both are there already. In the split build they
 * are files of their own, and one can be gone: an update replaces the files
 * while a page that loaded the old version is still open. Home Assistant
 * shows the error's text above the YAML editor, so it says what helps.
 */
export async function loadEditor(load: () => Promise<unknown>): Promise<void> {
  const language = pageLanguage();
  try {
    await Promise.all([load(), loadEditorLanguage(resolveLang(language))]);
  } catch (err) {
    console.error("M3 Cards: the editor could not be loaded", err);
    throw new Error(localize("common_editor_load_failed", language));
  }
}
