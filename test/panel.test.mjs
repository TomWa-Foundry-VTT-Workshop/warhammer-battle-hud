import { describe, expect, it } from "vitest";
import { GROUP_IDS as G, buildConditions } from "../scripts/actions/builders.mjs";
import { buildStatus as imStatus } from "../scripts/actions/im-builders.mjs";
import { buildConditions as sbConditions } from "../scripts/actions/sb-builders.mjs";
import { buildStatus as towStatus } from "../scripts/actions/tow-builders.mjs";
import { buildStatus as wngStatus } from "../scripts/actions/wng-builders.mjs";
import { GROUPS, LAYOUT } from "../scripts/actions/layout.mjs";
import { testGroups } from "../scripts/tests/actions.mjs";
import { testsFor } from "../scripts/tests/index.mjs";

describe("układ panelu", () => {
  it("każda grupa układu ma nazwę, a panel nie zależy od zewnętrznego HUD-a", () => {
    for (const tab of LAYOUT) for (const id of tab.groups) expect(GROUPS[id]).toBeTruthy();
    expect(GROUPS.token).toBeUndefined();
    expect(LAYOUT.flatMap((tab) => tab.groups)).toContain(G.conditions);
  });
});

describe("nazwy stanów", () => {
  const env = (known) => ({
    localize: (key) => known[key] ?? key,
    conditionValue: () => 0,
    config: { conditions: { prone: "C.Prone", defeated: "C.Defeated" }, statusEffects: [{ id: "prone", name: "S.Prone" }, { id: "dead", name: "S.Defeated" }] }
  });

  it("nie pokazuje surowego klucza, gdy brakuje tłumaczenia", () => {
    const [prone, defeated] = buildConditions({}, env({ "C.Prone": "Powalony" }));
    expect(prone.name).toBe("Powalony");
    // „Dead” bierze nazwę z efektu systemu, a bez tłumaczenia z klucza identyfikatora efektu
    expect(defeated.name).toBe("Dead");
  });

  it("korzysta z nazwy efektu statusu, jeśli jest przetłumaczona", () => {
    const [, defeated] = buildConditions({}, env({ "S.Defeated": "Pokonany" }));
    expect(defeated.name).toBe("Pokonany");
  });

  it("stan tylko z efektem (Besmirched w 5e) trafia na koniec listy, z opisem z efektu", () => {
    const conds = buildConditions({}, {
      localize: (k) => ({ "S.Besmirched": "Zhańbiony", "D.Besmirched": "<p>Zhańbienie</p>" })[k] ?? k,
      conditionValue: () => 0,
      config: { conditions: { prone: "C.Prone" }, statusEffects: [{ id: "prone", name: "S.Prone" }, { id: "besmirched", name: "S.Besmirched", description: "D.Besmirched" }] }
    });
    expect(conds.map((c) => c.encodedValue)).toEqual(["condition|prone", "condition|besmirched"]);
    expect(conds[1]).toMatchObject({ name: "Zhańbiony", tooltip: "Zhańbienie" });
  });

  it("opis bez tłumaczenia nie pokazuje surowego klucza", () => {
    const [besmirched] = buildConditions({}, { localize: (k) => k, conditionValue: () => 0, config: { conditions: {}, statusEffects: [{ id: "besmirched", name: "S.Besmirched", description: "WFRP4E.Conditions.besmirched" }] } });
    expect(besmirched.tooltip).toBeUndefined();
  });

  it("opis i nazwa już przetłumaczone w konfiguracji (tak robi system przy starcie) są pokazywane", () => {
    const [bleeding] = buildConditions({}, { localize: (k) => k, conditionValue: () => 0, config: {
      conditions: { bleeding: "Krwawienie" },
      conditionDescriptions: { bleeding: "<p>Tracisz 1 Ranę na koniec Rundy.</p>" },
      statusEffects: [{ id: "bleeding", name: "WFRP4E.ConditionName.Bleeding" }]
    } });
    expect(bleeding).toMatchObject({ name: "Krwawienie", tooltip: "Tracisz 1 Ranę na koniec Rundy." });
  });

  it("opis stanu trafia do podpowiedzi w każdym systemie, a surowy klucz w żadnym", () => {
    const actor = { system: {}, itemTypes: {}, hasCondition: () => false };
    const statusEffects = [{ id: "prone", name: "Prone" }, { id: "stunned", name: "Stunned", description: "Opis z efektu" }, { id: "blinded", name: "Blinded" }];
    const env = { localize: (k) => k, statusEffects, config: { conditionDescriptions: { prone: "<p>Leżysz</p>", blinded: "SYS.Blinded.Desc" } } };
    const texts = (list) => list.map((c) => c.tooltip.text);
    const expected = ["Leżysz", "Opis z efektu", undefined];
    expect(texts(imStatus(actor, env).conditions)).toEqual(expected);
    expect(texts(sbConditions(actor, env))).toEqual(expected);
    expect(texts(wngStatus(actor, env).conditions)).toEqual(expected);
    const tow = { localize: (k) => k, config: { conditions: { prone: { name: "Prone", description: "<p>Leżysz</p>" } } } };
    expect(texts(towStatus(actor, tow).conditions)).toEqual(["Leżysz"]);
  });

  it("stan z mapy nazw bez efektu w systemie nie dostaje przycisku (addCondition by go nie znalazł)", () => {
    const conds = buildConditions({}, { localize: (k) => k, conditionValue: () => 0, config: { conditions: { prone: "C.Prone", ghost: "C.Ghost" }, statusEffects: [{ id: "prone" }] } });
    expect(conds.map((c) => c.encodedValue)).toEqual(["condition|prone"]);
  });

  it("„Pokonany” używa identyfikatora efektu „dead”, bo addCondition(\"defeated\") nie znajduje efektu", () => {
    const seen = [];
    const withValue = { ...env({}), conditionValue: (_actor, key) => (seen.push(key), key === "dead" ? 1 : 0) };
    const [prone, defeated] = buildConditions({}, withValue);
    expect(prone.encodedValue).toBe("condition|prone");
    expect(defeated.encodedValue).toBe("condition|dead");
    expect(defeated.cssClass).toBe("toggle active");
    expect(seen).toContain("dead");
    expect(seen).not.toContain("defeated");
  });
});

describe("testy systemów", () => {
  it("wszystkie obsługiwane systemy mają testy", () => {
    for (const id of ["wfrp4e", "whtow", "impmal", "wrath-and-glory", "age-of-sigmar-soulbound"]) {
      const tests = testsFor(id);
      expect(typeof tests.run).toBe("function");
      expect(typeof tests.catalog).toBe("function");
    }
    expect(testsFor("dnd5e")).toBeNull();
  });

  it("panel testów grupuje katalog i pomija puste grupy", () => {
    const catalog = [
      { id: "skill:a", label: "A", group: "skill" },
      { id: "attribute:b", label: "B", group: "attribute" }
    ];
    const tests = { value: (_actor, entry) => (entry.id === "skill:a" ? 7 : undefined) };
    const groups = testGroups(tests, catalog, {}, (kind) => kind.toUpperCase());
    expect(groups.map((g) => g.label)).toEqual(["SKILL", "ATTRIBUTE"]);
    expect(groups[0].actions[0]).toMatchObject({ name: "A", value: "skill:a", detail: 7 });
    expect(groups[1].actions[0].detail).toBe("");
  });
});
