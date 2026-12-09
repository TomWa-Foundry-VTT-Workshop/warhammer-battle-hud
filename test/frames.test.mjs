import { describe, expect, it } from "vitest";
import { applyChoice, barView, candidateActors, clampPosition, MODES, nextMode, percent, pickActors, tone } from "../scripts/frames/frames-data.mjs";
import { ADAPTERS, adapterFor } from "../scripts/frames/systems.mjs";

describe("wybór postaci", () => {
  const actor = (uuid, type = "character", hasPlayerOwner = true) => ({ uuid, type, hasPlayerOwner });
  const anna = actor("a");
  const bruno = actor("b");
  const rat = actor("r", "npc", false);
  const base = { partyTypes: ["character"], isGM: true };
  it("drużyna: postacie zalogowanych graczy, bez powtórzeń i bez MG", () => {
    const users = [{ isGM: true, active: true, character: rat }, { isGM: false, active: true, character: anna }, { isGM: false, active: true, character: anna }, { isGM: false, active: false, character: bruno }];
    expect(pickActors({ ...base, mode: "party", users, actors: [anna, bruno] })).toEqual([anna]);
  });
  it("drużyna: gracz bez przypisanej postaci pokazuje te, których jest właścicielem", () => {
    const users = [{ id: "u1", isGM: false, active: true, character: null }];
    const owns = (a, u) => u.id === "u1" && a.uuid === "b";
    expect(pickActors({ ...base, mode: "party", users, actors: [anna, bruno, rat], owns })).toEqual([bruno]);
  });
  it("drużyna: bez zalogowanych graczy ramki są puste", () => {
    const users = [{ isGM: false, active: false, character: anna }];
    expect(pickActors({ ...base, mode: "party", users, actors: [anna, bruno] })).toEqual([]);
  });
  it("walka: MG widzi wszystkich, gracz tylko postacie graczy", () => {
    expect(pickActors({ ...base, mode: "combat", combatants: [anna, rat, null] })).toEqual([anna, rat]);
    expect(pickActors({ ...base, isGM: false, mode: "combat", combatants: [anna, rat, null] })).toEqual([anna]);
  });
  it("zaznaczone tokeny", () => {
    expect(pickActors({ ...base, mode: "selected", controlled: [rat, rat, null] })).toEqual([rat]);
  });
  it("kolejny tryb wraca do pierwszego", () => {
    expect(MODES.map(nextMode)).toEqual(["combat", "selected", "party"]);
  });
});

describe("paski i położenie", () => {
  it("procent w granicach", () => {
    expect([percent(5, 10), percent(15, 10), percent(-1, 10), percent(3, 0), percent(3, undefined)]).toEqual([50, 100, 0, 0, 0]);
  });
  it("kolor: zdrowie maleje, obrażenia rosną", () => {
    expect([tone("health", 100), tone("health", 40), tone("health", 20)]).toEqual(["healthy", "hurt", "critical"]);
    expect([tone("damage", 0), tone("damage", 60), tone("damage", 80)]).toEqual(["healthy", "hurt", "critical"]);
    expect(tone("resource", 0)).toBe("resource");
  });
  it("pasek zawsze pokazuje, ile zostało: zdrowie wartością, obrażenia resztą do maksimum", () => {
    expect(barView({ kind: "health", value: 14, max: 14 })).toEqual({ fill: 100, tone: "healthy", empty: false });
    expect(barView({ kind: "damage", value: 3, max: 14 })).toMatchObject({ fill: 79, tone: "healthy" });
    expect(barView({ kind: "damage", value: 12, max: 13 })).toMatchObject({ fill: 8, tone: "critical" });
    expect(barView({ kind: "resource", value: 0, max: 2 })).toEqual({ fill: 0, tone: "resource", empty: false });
  });
  it("padł: zdrowie na zero albo obrażenia na maksimum, bez maksimum nie", () => {
    expect([barView({ kind: "health", value: 0, max: 11 }).empty, barView({ kind: "damage", value: 4, max: 4 }).empty, barView({ kind: "damage", value: 0, max: 0 }).empty]).toEqual([true, true, false]);
  });
  it("pozycja nie ucieka poza ekran", () => {
    expect(clampPosition({ left: 5000, top: -20 }, 200, 300, 1000, 800)).toEqual({ left: 800, top: 0 });
  });
});

describe("adaptery", () => {
  it("wszystkie systemy", () => {
    expect(Object.keys(ADAPTERS).sort()).toEqual(["age-of-sigmar-soulbound", "impmal", "wfrp4e", "whtow", "wrath-and-glory"]);
    expect(adapterFor("dnd5e")).toBeNull();
  });
  it("puste dane nie psują ramki (np. stworzenia)", () => {
    for (const a of Object.values(ADAPTERS)) {
      const actor = { system: {}, itemTypes: {} };
      expect(a.bars(actor)).toEqual([]);
      expect(a.stats(actor)).toEqual([]);
    }
  });
  it("WFRP: Rany i zasoby", () => {
    const actor = { system: { status: { wounds: { value: 7, max: 12 }, fortune: { value: 2 }, resolve: { value: 1 }, advantage: { value: 3 }, corruption: { value: 1, max: 6 }, encumbrance: { current: "2.50", max: 8 } } } };
    expect(ADAPTERS.wfrp4e.bars(actor)).toEqual([{ key: "wounds", kind: "health", vital: true, value: 7, max: 12 }]);
    const stats = ADAPTERS.wfrp4e.stats(actor);
    expect(stats.map((s) => s.key)).toEqual(["advantage", "fortune", "resolve", "corruption", "encumbrance"]);
    expect(stats.at(-1)).toMatchObject({ value: 2.5, max: 8 });
    const heavy = { system: { status: { encumbrance: { current: 8.03, max: 7 } } } };
    expect(ADAPTERS.wfrp4e.stats(heavy).at(-1)).toMatchObject({ value: 8, max: 7, warn: true });
  });
  it("WFRP 5e: Impet zamiast Przewagi oraz widoczność Determinacji (resilienceResolve)", () => {
    const actor = { system: { status: { wounds: { value: 7, max: 12 }, momentum: true, advantage: { value: 3 }, fortune: { value: 2 }, resolve: { value: 1 }, corruption: { value: 1, max: 6 }, encumbrance: { current: "2.50", max: 8 } } } };
    expect(ADAPTERS.wfrp4e.stats(actor, { wfrp5e: { tests: true, resilienceResolve: false } }).map((s) => s.key)).toEqual(["momentum", "fortune", "corruption", "encumbrance"]);
    expect(ADAPTERS.wfrp4e.stats(actor, { wfrp5e: { tests: true, resilienceResolve: true } }).map((s) => s.key)).toEqual(["momentum", "fortune", "resolve", "corruption", "encumbrance"]);
    expect(ADAPTERS.wfrp4e.stats(actor, { wfrp5e: { tests: false, resilienceResolve: false } }).map((s) => s.key)).toEqual(["advantage", "fortune", "corruption", "encumbrance"]);
  });
  it("The Old World: Rany jako liczba przedmiotów", () => {
    const actor = { itemTypes: { wound: [{}, {}] }, system: { fate: { current: 1, max: 3 }, resilience: { value: 4 } } };
    expect(ADAPTERS.whtow.stats(actor)[0]).toMatchObject({ key: "wounds", value: 2 });
    expect(ADAPTERS.whtow.bars(actor)[0]).toMatchObject({ key: "fate", value: 1, max: 3 });
  });
  it("Soulbound: Wytrzymałość maleje, Rany rosną", () => {
    const actor = { system: { combat: { health: { toughness: { value: 5, max: 9 }, wounds: { value: 1, max: 4 } }, mettle: { value: 2, max: 3 } } } };
    expect(ADAPTERS["age-of-sigmar-soulbound"].bars(actor).map((b) => b.kind)).toEqual(["health", "damage", "resource"]);
    // Wytrzymałość na zero nie znaczy, że postać padła – dopiero Rany
    expect(ADAPTERS["age-of-sigmar-soulbound"].bars(actor).map((b) => Boolean(b.vital))).toEqual([false, true, false]);
    expect(ADAPTERS["wrath-and-glory"].bars({ system: { combat: { wounds: { value: 1, max: 5 }, shock: { value: 0, max: 4 } } } }).map((b) => Boolean(b.vital))).toEqual([true, false]);
  });
});

describe("wybór widocznych postaci", () => {
  const actor = (uuid, type = "character", hasPlayerOwner = true) => ({ uuid, type, hasPlayerOwner });
  const anna = actor("a");
  const bruno = actor("b");
  const rat = actor("r", "npc", false);
  const base = { partyTypes: ["character"], isGM: true };

  it("w trybie drużyny można dodać postać gracza bez przypisania", () => {
    const users = [{ isGM: false, active: true, character: anna }];
    const input = { ...base, mode: "party", users, actors: [anna, bruno, rat] };
    expect(candidateActors(input)).toEqual([anna, bruno]);
  });

  it("wybór ukrywa i dodaje, a bez wyboru obowiązuje tryb", () => {
    const defaults = [anna];
    const candidates = [anna, bruno];
    expect(applyChoice(defaults, candidates)).toEqual([anna]);
    expect(applyChoice(defaults, candidates, { a: false })).toEqual([]);
    expect(applyChoice(defaults, candidates, { b: true })).toEqual([anna, bruno]);
  });

  it("w walce wybierać można tylko spośród walczących", () => {
    expect(candidateActors({ ...base, mode: "combat", combatants: [anna, rat], actors: [bruno] })).toEqual([anna, rat]);
  });
});

describe("The Old World: ramki", () => {
  it("nieopatrzone rany i pula Miscastów maga", () => {
    const actor = { itemTypes: { wound: [{ system: { treated: true } }, { system: { treated: false } }] }, system: { resilience: { value: 5 }, magic: { level: 2, miscasts: 1 } } };
    expect(ADAPTERS.whtow.stats(actor).map((s) => [s.key, s.value, s.max])).toEqual([["wounds", 2, undefined], ["untreated", 1, undefined], ["resilience", 5, undefined], ["miscasts", 1, 2]]);
  });
  it("bez magii nie ma puli Miscastów", () => {
    const actor = { itemTypes: { wound: [] }, system: { magic: { level: 0, miscasts: 0 } } };
    expect(ADAPTERS.whtow.stats(actor).map((s) => s.key)).toEqual(["wounds"]);
  });
});
