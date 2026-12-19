/**
 * Widoczność panelu akcji: gracz ukrywa zakładki i grupy, wspólnie dla wszystkich systemów – bez zależności od Foundry.
 * Ustawienie `hiddenParts` to lista ukrytych części: "downtime" (zakładka) albo "combat/Equipment" (grupa).
 * Zapisujemy to, co ukryte, więc nowe zakładki i grupy z kolejnych wersji są od razu widoczne.
 */

/** Klucz części panelu. */
export const partKey = (tabId, groupKey) => (groupKey ? `${tabId}/${groupKey}` : tabId);

/** Liczba kolumn dla zakładki z `columns: "auto"`: tyle, ile grup, najwyżej cztery. */
export const autoColumns = (columns, groups) => (columns === "auto" ? Math.min(4, Math.max(1, groups)) : columns);

/** Zakładki bez ukrytych części. Zakładka, której ukryto wszystkie grupy, też znika. */
export function applyHidden(tabs, hidden) {
  const off = new Set(Array.isArray(hidden) ? hidden : []);
  if (!off.size) return tabs;
  return tabs
    .filter((tab) => !off.has(partKey(tab.id)))
    .map((tab) => {
      const groups = tab.groups.filter((group) => !group.key || !off.has(partKey(tab.id, group.key)));
      return { ...tab, groups, columns: tab.auto ? autoColumns("auto", groups.length) : tab.columns };
    })
    .filter((tab) => tab.groups.length);
}

/**
 * Spis części do okna ustawień: zakładki i ich stałe grupy (kolumny cech i szkół magii zależą od postaci, więc ich nie ma).
 * Jedyna grupa zwykłej zakładki to to samo co zakładka, więc osobno jej nie pokazujemy.
 * @param {Array} tabs                       zakładki systemu przed usunięciem pustych
 * @param {(tabId: string) => string} tabLabel
 * @param {(groupKey: string) => string} groupLabel
 */
export function catalogOf(tabs, tabLabel, groupLabel) {
  return tabs.map((tab) => {
    const keys = tab.groups.map((group) => group.key).filter(Boolean);
    const single = keys.length === 1 && tab.columns === undefined;
    return { id: tab.id, label: tabLabel(tab.id), groups: single ? [] : keys.map((key) => ({ key, label: groupLabel(key) })) };
  });
}

/** Postać bez danych: z niej powstaje spis części, niezależnie od tego, kogo zaznaczono. */
export const EMPTY_ACTOR = Object.freeze({ type: "character", system: {}, itemTypes: {}, items: [], effects: [] });
