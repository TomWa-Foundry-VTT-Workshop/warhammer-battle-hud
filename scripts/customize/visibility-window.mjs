/**
 * Okno „Widoczność HUD-a” w ustawieniach modułu: każdy gracz u siebie wybiera elementy, zakładki i grupy.
 * Elementy to te same przełączniki, co na liście ustawień; zakładki i grupy zapisuje ustawienie `hiddenParts`.
 */
import { MODULE_ID, t } from "../bar/constants.mjs";
import { BattleBar } from "../bar/battle-bar.mjs";
import { getSetting, hasSetting, setSetting } from "../bar/settings.mjs";
import { toggleFrames } from "../frames/settings.mjs";
import { partKey } from "../actions/visibility.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** Przełączniki całych elementów; pokazujemy te, które istnieją w aktywnym systemie. */
const ELEMENTS = ["showAdvantage", "showHands", "showActions", "showBar", "showTokenTests", "showFrames"];

export class VisibilityWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-visibility`,
    tag: "form",
    classes: [MODULE_ID, "whb-visibility"],
    window: { title: "WHAMMO.Visibility.Title", icon: "fa-solid fa-eye", resizable: true },
    position: { width: 560 },
    form: { handler: VisibilityWindow.#onSubmit, closeOnSubmit: true },
    actions: { showAll: VisibilityWindow.#onShowAll }
  };

  static PARTS = {
    parts: { template: `modules/${MODULE_ID}/templates/visibility.hbs` },
    footer: { template: "templates/generic/form-footer.hbs" }
  };

  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    if (partId === "parts") {
      const hidden = new Set(getSetting("hiddenParts"));
      const part = (key, label) => ({ name: `part:${key}`, label, checked: !hidden.has(key) });
      context.elements = ELEMENTS.filter(hasSetting).map((key) => {
        const { name, hint } = game.settings.settings.get(`${MODULE_ID}.${key}`);
        return { name: `element:${key}`, label: game.i18n.localize(name), hint: game.i18n.localize(hint), checked: getSetting(key) };
      });
      context.tabs = (BattleBar.actions?.catalog?.() ?? []).map((tab) => ({
        ...part(partKey(tab.id), tab.label),
        groups: tab.groups.map((group) => part(partKey(tab.id, group.key), group.label))
      }));
    }
    if (partId === "footer") {
      context.buttons = [
        { type: "button", action: "showAll", icon: "fa-solid fa-eye", label: "WHAMMO.Visibility.ShowAll" },
        { type: "submit", icon: "fa-solid fa-floppy-disk", label: "WHAMMO.Visibility.Save" }
      ];
    }
    return context;
  }

  /** Zaznacza wszystkie zakładki i grupy; zapisuje dopiero „Zapisz”. */
  static #onShowAll() {
    for (const input of this.element.querySelectorAll('input[name^="part:"]')) input.checked = true;
  }

  static async #onSubmit(_event, _form, formData) {
    const values = Object.entries(formData.object);
    const of = (prefix) => values.filter(([name]) => name.startsWith(prefix)).map(([name, on]) => [name.slice(prefix.length), Boolean(on)]);
    // Części nieobecne w oknie (np. Przewaga przy zasadach 5. edycji) zachowują dotychczasowy wybór
    const parts = of("part:");
    const listed = new Set(parts.map(([key]) => key));
    const hidden = [...getSetting("hiddenParts").filter((key) => !listed.has(key)), ...parts.filter(([, on]) => !on).map(([key]) => key)];
    await setSetting("hiddenParts", hidden);
    let reload = false;
    for (const [key, on] of of("element:")) {
      if (getSetting(key) === on) continue;
      // Ramki mają też przycisk w narzędziach tokenów, który musi się przestawić
      if (key === "showFrames") await toggleFrames(on);
      else await setSetting(key, on);
      reload ||= Boolean(game.settings.settings.get(`${MODULE_ID}.${key}`).requiresReload);
    }
    if (reload) ui.notifications.info(t("Visibility.Reload"));
  }
}
