/**
 * Rozpoznawanie edycji zasad w systemie WFRP4e.
 *
 * W WFRP4e 10.0–10.1 "Edition Manager" zapisywał w `wfrp4e.editionSettings` flagi `use5e`
 * i `careerAdvancement5e`. Od wersji 10.2 ustawienie ma osobne przełączniki (`tests`,
 * `careerAdvancement`, `advancementCosts`, `armourCriticals`, `darkDeals`, `resilienceResolve`,
 * `ambitions`), a system wystawia gotowe flagi logiczne w `game.wfrp5e` (obiekt istnieje
 * zawsze, nawet dla zasad 4e). Zmiana wymaga przeładowania, więc wynik można bezpiecznie
 * odczytać po hooku "init".
 */

export const EDITION_4E = "4e";
export const EDITION_5E = "5e";

function readEditionSettings(gameRef) {
  try {
    return gameRef?.settings?.get("wfrp4e", "editionSettings") ?? null;
  } catch {
    // Ustawienie nie istnieje (starszy system) albo nie jest jeszcze zarejestrowane
    return null;
  }
}

/**
 * Zwraca aktywną edycję zasad testów i walki (w tym Impet zamiast Przewagi): "4e" albo "5e".
 * Na systemach sprzed 10.0 (brak ustawienia) zawsze "4e".
 * @param {object} [gameRef] obiekt gry (domyślnie globalny `game`; parametr ułatwia testy)
 * @returns {"4e"|"5e"}
 */
export function getEdition(gameRef = globalThis.game) {
  if (typeof gameRef?.wfrp5e?.tests === "boolean") {
    return gameRef.wfrp5e.tests ? EDITION_5E : EDITION_4E;
  }
  const settings = readEditionSettings(gameRef);
  if (settings?.tests !== undefined) {
    return settings.tests === EDITION_5E ? EDITION_5E : EDITION_4E;
  }
  return settings?.use5e ? EDITION_5E : EDITION_4E;
}

/** Czy świat używa zasad 5. edycji dla testów i walki (Momentum/Impet, magia 5e). */
export function is5e(gameRef = globalThis.game) {
  return getEdition(gameRef) === EDITION_5E;
}

/**
 * Czy świat używa ścieżek kariery z 5. edycji (`careerAdvancement`).
 * @param {object} [gameRef]
 * @returns {boolean}
 */
export function is5eCareers(gameRef = globalThis.game) {
  if (typeof gameRef?.wfrp5e?.careerAdvancement === "boolean") {
    return gameRef.wfrp5e.careerAdvancement;
  }
  const settings = readEditionSettings(gameRef);
  if (settings?.careerAdvancement !== undefined) {
    return settings.careerAdvancement === EDITION_5E;
  }
  return Boolean(settings?.careerAdvancement5e);
}

/**
 * Czy w zasadach świata włączono Punkty Determinacji i Odporności (`resilienceResolve`).
 * Domyślnie `true` (w starszych wersjach 10.0–10.1 były ukryte przy `use5e: true`).
 * @param {object} [gameRef]
 * @returns {boolean}
 */
export function hasResilienceResolve(gameRef = globalThis.game) {
  if (typeof gameRef?.wfrp5e?.resilienceResolve === "boolean") {
    return gameRef.wfrp5e.resilienceResolve;
  }
  const settings = readEditionSettings(gameRef);
  if (typeof settings?.resilienceResolve === "boolean") {
    return settings.resilienceResolve;
  }
  if (settings?.use5e !== undefined) {
    return !settings.use5e;
  }
  return true;
}

/**
 * Wybiera wartość zależną od edycji, np. `byEdition({ "4e": "Kariera", "5e": "Ścieżka kariery" })`.
 * Gdy brak wpisu dla aktywnej edycji, zwraca wartość dla 4e.
 */
export function byEdition(variants, gameRef = globalThis.game) {
  const edition = getEdition(gameRef);
  return edition in variants ? variants[edition] : variants[EDITION_4E];
}
