import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyHidden, catalogOf } from "../scripts/actions/visibility.mjs";
import { wfrpCatalog } from "../scripts/actions/wfrp4e.mjs";
import { towActions } from "../scripts/actions/tow.mjs";
import { imActions } from "../scripts/actions/im.mjs";
import { wngActions } from "../scripts/actions/wng.mjs";
import { sbActions } from "../scripts/actions/sb.mjs";

describe("ukrywanie części panelu", () => {
  const tabs = () => [
    { id: "combat", columns: undefined, groups: [{ key: "Melee", label: "Melee" }, { key: "Equipment", label: "Equipment" }] },
    { id: "magic", columns: 3, auto: true, groups: [{ label: "Fire" }, { label: "Death" }, { key: "Miscasts", label: "Miscasts" }] },
    { id: "downtime", groups: [{ key: "Endeavours", label: "Endeavours" }] }
  ];
  const shape = (list) => list.map((tab) => `${tab.id}: ${tab.groups.map((g) => g.label).join(", ")}`);

  it("bez wyboru nic się nie zmienia", () => {
    for (const hidden of [[], undefined, null, {}]) expect(shape(applyHidden(tabs(), hidden))).toEqual(shape(tabs()));
  });
  it("znika zakładka albo grupa, a nieznane wpisy nie szkodzą", () => {
    expect(shape(applyHidden(tabs(), ["downtime", "combat/Equipment", "gone/X"]))).toEqual(["combat: Melee", "magic: Fire, Death, Miscasts"]);
  });
  it("zakładka z ukrytymi wszystkimi grupami też znika", () => {
    expect(shape(applyHidden(tabs(), ["combat/Melee", "combat/Equipment"]))).toEqual(["magic: Fire, Death, Miscasts", "downtime: Endeavours"]);
  });
  it("kolumny „auto” dopasowują się do widocznych grup", () => {
    expect(applyHidden(tabs(), ["magic/Miscasts"]).find((tab) => tab.id === "magic").columns).toBe(2);
  });
  it("jedyna grupa zwykłej zakładki nie ma osobnego pola, w zakładce z kolumnami ma", () => {
    const list = [{ id: "a", groups: [{ key: "A" }] }, { id: "b", columns: "auto", groups: [{ key: "B" }] }];
    expect(catalogOf(list, String, String).map((tab) => tab.groups.length)).toEqual([0, 1]);
  });
});

describe("spis części w każdym systemie", () => {
  const dictionary = (lang) => {
    const data = JSON.parse(readFileSync(`lang/${lang}.json`, "utf8"));
    return (key) => key.split(".").reduce((node, part) => node?.[part], data) ?? key;
  };
  let settings;
  const getSetting = (key) => settings[key];
  const stub = (localize) => {
    vi.stubGlobal("game", {
      i18n: { localize }, user: { isGM: true }, journal: { contents: [] },
      settings: { get: (_module, key) => settings[key] }
    });
    vi.stubGlobal("CONFIG", { statusEffects: [{ id: "prone", name: "Prone" }] });
  };
  beforeEach(() => { settings = { hiddenParts: [], actionsOnlyEquipped: true }; });
  afterEach(() => vi.unstubAllGlobals());

  const catalogs = {
    "WFRP 4e": (localize) => wfrpCatalog({ localize, edition: "4e" }),
    "WFRP 5e": (localize) => wfrpCatalog({ localize, edition: "5e" }),
    "The Old World": () => towActions(getSetting).catalog(),
    "Imperium Maledictum": () => imActions(getSetting).catalog(),
    "Wrath & Glory": () => wngActions(getSetting).catalog(),
    Soulbound: () => sbActions(getSetting).catalog()
  };
  for (const [name, catalog] of Object.entries(catalogs)) {
    for (const lang of ["en", "pl"]) {
      it(`${name} (${lang}): wszystkie części mają nazwy, bez powtórzeń w zakładce`, () => {
        const localize = dictionary(lang);
        stub(localize);
        const list = catalog(localize);
        expect(list.length).toBeGreaterThanOrEqual(5);
        const labels = list.flatMap((tab) => [tab.label, ...tab.groups.map((g) => g.label)]);
        expect(labels.filter((text) => typeof text !== "string" || /^[\w-]+(\.[\w-]+)+$/.test(text))).toEqual([]);
        for (const tab of list) expect(new Set(tab.groups.map((g) => g.key)).size).toBe(tab.groups.length);
      });
    }
  }
  it("Przewaga jest do ukrycia tylko w 4. edycji, a Downtime tam, gdzie istnieje", () => {
    const localize = dictionary("en");
    stub(localize);
    const ids = (name) => catalogs[name](localize).map((tab) => tab.id);
    expect(ids("WFRP 4e")).toContain("advantage");
    expect(ids("WFRP 5e")).not.toContain("advantage");
    for (const name of ["WFRP 4e", "The Old World", "Wrath & Glory"]) expect(ids(name)).toContain("downtime");
  });
  it("rozkazy szajki są w spisie tylko z modułem Underworld, w zakładce właściwej dla edycji", () => {
    const gang = (extra) => wfrpCatalog({ localize: (k) => k, ...extra }).flatMap((tab) => tab.groups.filter((g) => g.key.startsWith("gang-orders")).map((g) => `${tab.id}/${g.key}`));
    const gangOrders = () => [];
    expect(gang({ edition: "4e" })).toEqual([]);
    expect(gang({ edition: "5e" })).toEqual([]);
    expect(gang({ edition: "4e", gangOrders })).toEqual(["advantage/gang-orders"]);
    expect(gang({ edition: "5e", gangOrders })).toEqual(["combat/gang-orders-combat"]);
  });
  it("ukryta zakładka znika z panelu postaci", () => {
    stub((key) => key);
    const actor = { type: "character", system: { fate: { current: 1, max: 2 } }, itemTypes: {}, hasCondition: () => false };
    const ids = () => towActions(getSetting).tabs(actor).map((tab) => tab.id);
    expect(ids()).toContain("status");
    settings.hiddenParts = ["status"];
    expect(ids()).not.toContain("status");
    expect(towActions(getSetting).groups(actor, "status")).toEqual([]);
  });
});
