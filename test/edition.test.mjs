import { describe, expect, it } from "vitest";
import { byEdition, getEdition, hasResilienceResolve, is5e, is5eCareers } from "../scripts/actions/edition.mjs";

/** Atrapa obiektu `game` z ustawieniem edycji i/lub obiektem `wfrp5e`. */
function fakeGame(editionSettings, { throws = false, wfrp5e } = {}) {
  return {
    ...(wfrp5e !== undefined ? { wfrp5e } : {}),
    settings: {
      get(namespace, key) {
        if (throws) throw new Error(`Setting ${namespace}.${key} is not registered`);
        return editionSettings;
      }
    }
  };
}

describe("edition", () => {
  it("WFRP4e 10.2+: rozpoznaje 5e i 4e z game.wfrp5e.tests", () => {
    const g5 = fakeGame({ tests: "5e" }, { wfrp5e: { tests: true, careerAdvancement: true, resilienceResolve: false } });
    expect(getEdition(g5)).toBe("5e");
    expect(is5e(g5)).toBe(true);

    // Krytyczne: w 10.2+ obiekt game.wfrp5e istnieje zawsze, także w 4e
    const g4 = fakeGame({ tests: "4e" }, { wfrp5e: { tests: false, careerAdvancement: false, resilienceResolve: true } });
    expect(getEdition(g4)).toBe("4e");
    expect(is5e(g4)).toBe(false);
  });

  it("WFRP4e 10.2+: rozpoznaje przełącznik tests z editionSettings bez game.wfrp5e", () => {
    expect(getEdition(fakeGame({ tests: "5e" }))).toBe("5e");
    expect(getEdition(fakeGame({ tests: "4e" }))).toBe("4e");
  });

  it("WFRP4e 10.0–10.1: zachowuje kompatybilność ze starszą flagą use5e", () => {
    // W 10.0–10.1 w trybie 5e game.wfrp5e było aliasem game.wfrp4e bez logicznego pola .tests
    expect(getEdition(fakeGame({ use5e: true }, { wfrp5e: { config: {} } }))).toBe("5e");
    expect(getEdition(fakeGame({ use5e: true }))).toBe("5e");
    expect(getEdition(fakeGame({ use5e: false }))).toBe("4e");
  });

  it("4e na starszym systemie bez ustawienia", () => {
    expect(getEdition(fakeGame(undefined, { throws: true }))).toBe("4e");
    expect(getEdition(undefined)).toBe("4e");
  });

  it("byEdition wybiera wariant i wraca do 4e", () => {
    expect(byEdition({ "4e": "a", "5e": "b" }, fakeGame({ tests: "5e" }))).toBe("b");
    expect(byEdition({ "4e": "a", "5e": "b" }, fakeGame({ use5e: true }))).toBe("b");
    expect(byEdition({ "4e": "a" }, fakeGame({ tests: "5e" }))).toBe("a");
  });

  it("is5eCareers rozpoznaje careerAdvancement w 10.2+ i careerAdvancement5e w 10.0–10.1", () => {
    expect(is5eCareers(fakeGame(null, { wfrp5e: { careerAdvancement: true } }))).toBe(true);
    expect(is5eCareers(fakeGame(null, { wfrp5e: { careerAdvancement: false } }))).toBe(false);
    expect(is5eCareers(fakeGame({ careerAdvancement: "5e" }))).toBe(true);
    expect(is5eCareers(fakeGame({ careerAdvancement: "4e" }))).toBe(false);
    expect(is5eCareers(fakeGame({ careerAdvancement5e: true }))).toBe(true);
    expect(is5eCareers(fakeGame({ careerAdvancement5e: false }))).toBe(false);
    expect(is5eCareers(fakeGame(undefined, { throws: true }))).toBe(false);
  });

  it("hasResilienceResolve rozpoznaje ustawienie z 10.2+ oraz fallback z 10.0–10.1", () => {
    expect(hasResilienceResolve(fakeGame(null, { wfrp5e: { resilienceResolve: true } }))).toBe(true);
    expect(hasResilienceResolve(fakeGame(null, { wfrp5e: { resilienceResolve: false } }))).toBe(false);
    expect(hasResilienceResolve(fakeGame({ resilienceResolve: true }))).toBe(true);
    expect(hasResilienceResolve(fakeGame({ resilienceResolve: false }))).toBe(false);
    expect(hasResilienceResolve(fakeGame({ use5e: true }))).toBe(false);
    expect(hasResilienceResolve(fakeGame({ use5e: false }))).toBe(true);
    expect(hasResilienceResolve(fakeGame(undefined, { throws: true }))).toBe(true);
  });
});
