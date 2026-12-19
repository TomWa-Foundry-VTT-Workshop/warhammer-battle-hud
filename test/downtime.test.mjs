import { afterEach, describe, expect, it, vi } from "vitest";
import * as B from "../scripts/actions/builders.mjs";
import { resolveIntent } from "../scripts/actions/intent.mjs";
import * as TOW from "../scripts/actions/tow-builders.mjs";
import { performEndeavour } from "../scripts/actions/tow.mjs";
import * as WNG from "../scripts/actions/wng-builders.mjs";

const env = { localize: (key) => key, config: {}, edition: "4e" };

describe("WFRP: między przygodami", () => {
  const merchant = {
    type: "character",
    system: { details: { status: { value: "Silver 5" } } },
    itemTypes: { career: [{ name: "Handlarz", system: { current: { value: false } } }, { name: "Kupiec", system: { current: { value: true } } }], skill: [] }
  };
  it("dochód z bieżącej kariery ze Statusem, odpoczynek i przedsięwzięcia", () => {
    const pages = [{ uuid: "JournalEntry.j.JournalEntryPage.p", name: "Consult an Expert", text: { content: "<p>Ask a scholar</p>" } }];
    const actions = B.buildDowntime(merchant, { ...env, endeavours: pages });
    expect(actions.map((a) => [a.encodedValue, a.info1?.text])).toEqual([["income", "Silver 5"], ["careerCheck", undefined], ["rest", undefined], ["endeavour|JournalEntry.j.JournalEntryPage.p", undefined]]);
    expect(actions[0].details.find((d) => d.label.endsWith("Career")).value).toBe("Kupiec");
    expect(actions[1].details.find((d) => d.label.endsWith("Career")).value).toBe("Kupiec");
  });
  it("bez kariery nie ma dochodu, stwory i pojazdy nie mają tej zakładki", () => {
    expect(B.buildDowntime({ type: "character", system: {}, itemTypes: {} }, env).map((a) => a.encodedValue)).toEqual(["rest"]);
    expect(B.buildDowntime({ type: "vehicle" }, env)).toEqual([]);
  });
  it("przełącznik career5e wybiera ścieżkę kariery 5e albo karierę 4e, gdy aktor ma obie", () => {
    const hybrid = {
      type: "character",
      system: { details: { status: { value: "Brass 3" } }, career: { current: { name: "Przemytnik (5e)" } } },
      itemTypes: {
        career: [{ name: "Przemytnik (4e)", system: { current: { value: true } } }],
        careerPath: [{ name: "Ścieżka przemytnika" }],
        skill: []
      }
    };
    expect(B.buildDowntime(hybrid, { ...env, career5e: true })[0].details.find((d) => d.label.endsWith("Career")).value).toBe("Przemytnik (5e)");
    expect(B.buildDowntime(hybrid, { ...env, career5e: false })[0].details.find((d) => d.label.endsWith("Career")).value).toBe("Przemytnik (4e)");
  });
  it("lewy klik wykonuje, prawy nic", () => {
    for (const type of ["income", "rest", "endeavour", "channelReset"]) {
      expect(resolveIntent(type, {})).toEqual({ intent: "use" });
      expect(resolveIntent(type, { right: true })).toEqual({ intent: "none" });
    }
  });
});

describe("WFRP: splatanie", () => {
  const mage = { type: "character", system: { status: {} }, itemTypes: { spell: [
    { id: "s1", name: "Wybuch", system: { lore: { value: "metal" }, cn: { value: 4, SL: 2 } } },
    { id: "s2", name: "Pancerz", system: { lore: { value: "metal" }, cn: { value: 2, SL: 0 } } }
  ] } };
  it("4e: zebrane PS przy zaklęciu, z wyróżnieniem i przyciskiem splatania", () => {
    const [metal] = B.buildSpellGroups(mage, env);
    expect(metal.actions.map((s) => [s.name, s.info1.text, s.cssClass])).toEqual([["Pancerz", "2", undefined], ["Wybuch", "2/4", "channelled"]]);
    expect(metal.actions[1].secondary.value).toBe("channel|s1");
  });
  it("utrata splecionej mocy pojawia się tylko, gdy jest co tracić", () => {
    expect(B.buildChannelledReset(mage, env)).toMatchObject([{ encodedValue: "channelReset", info1: { text: "2" } }]);
    expect(B.buildChannelledReset({ itemTypes: { spell: [] }, system: { status: { channelling: { value: 0 } } } }, env)).toEqual([]);
    expect(B.buildChannelledReset({ itemTypes: { spell: [] }, system: { status: { channelling: { value: 3, wind: "aqshy" } } } }, { ...env, edition: "5e" })[0].info1.text).toBe("3");
  });
});

describe("The Old World: przedsięwzięcia", () => {
  const config = { skills: { charm: "Charm", awareness: "Awareness", stealth: "Stealth" } };
  const page = (uuid, endeavour) => ({ uuid, name: uuid, flags: { whtow: { endeavour } } });

  it("test od razu, wybór umiejętności oknem, skrypt i sam efekt przez stronę", () => {
    const pages = [
      page("u1", { test: { skill: "charm" } }),
      page("u2", { chooseSkill: true, skillOptions: ["stealth", "awareness"] }),
      page("u3", { chooseSkill: true }),
      page("u4", { test: { skill: "charm" }, script: "return 1" }),
      page("u5", { effect: {} })
    ];
    const actions = TOW.buildEndeavours({ localize: (k) => k, config, endeavours: pages });
    expect(actions.map((a) => [a.value, a.detail, a.tooltip.details[0].value, a.tooltip.hint.split(".").at(-1)])).toEqual([
      ["endeavour|u1", "Charm", "Charm", "EndeavourTest"],
      ["endeavour|u2", "", "Awareness / Stealth", "EndeavourChoose"],
      ["endeavour|u3", "", undefined, "EndeavourChoose"],
      ["endeavour|u4", "", undefined, "EndeavourPage"],
      ["endeavour|u5", "", undefined, "EndeavourPage"]
    ]);
  });

  it("do wyboru tylko umiejętności ze strony, a bez wskazania wszystkie", () => {
    expect(TOW.endeavourSkills({ skillOptions: ["stealth", "awareness", ""] }, config)).toEqual(["awareness", "stealth"]);
    expect(TOW.endeavourSkills({ skillOptions: [] }, config)).toEqual(["charm", "awareness", "stealth"]);
  });

  describe("kliknięcie", () => {
    const rolled = [];
    const opened = [];
    const actor = { setupSkillTest: async (skill, context) => (rolled.push([skill, context.endeavour]), { succeeded: false }) };
    const run = async (endeavour, choice, right = false) => {
      rolled.length = opened.length = 0;
      const doc = { id: "p1", name: "Lay Low", getFlag: () => endeavour, parent: { sheet: { render: (_force, options) => opened.push(options) } } };
      const asked = [];
      vi.stubGlobal("fromUuid", async () => doc);
      vi.stubGlobal("game", { oldworld: { config }, i18n: { localize: (k) => k } });
      vi.stubGlobal("warhammer", { apps: { ItemDialog: { create: async (items) => (asked.push(items.map((i) => i.id)), choice ? [{ id: choice }] : []) } } });
      await performEndeavour(actor, "x", { right });
      return { asked, rolled: [...rolled], opened: [...opened] };
    };
    afterEach(() => vi.unstubAllGlobals());

    it("wybór umiejętności, potem jej test liczony do rozwoju", async () => {
      expect(await run({ key: "layLow", chooseSkill: true, skillOptions: ["awareness", "stealth"] }, "stealth")).toEqual({ asked: [["awareness", "stealth"]], rolled: [["stealth", "layLow"]], opened: [] });
    });
    it("zamknięcie okna wyboru niczego nie rzuca", async () => {
      expect(await run({ chooseSkill: true }, null)).toMatchObject({ rolled: [], opened: [] });
    });
    it("skrypt i prawy klik otwierają stronę w dzienniku, nie w edytorze", async () => {
      expect(await run({ script: "x" })).toEqual({ asked: [], rolled: [], opened: [{ pageId: "p1" }] });
      expect(await run({ test: { skill: "charm" } }, null, true)).toEqual({ asked: [], rolled: [], opened: [{ pageId: "p1" }] });
    });
  });
});

describe("Wrath & Glory: Wpływy i Bogactwo", () => {
  it("test Wpływów i Bogactwo do zmiany", () => {
    const status = WNG.buildStatus({ system: { resources: { wrath: 1, influence: 2, wealth: 3 }, corruption: { current: 0 } } }, { localize: (k) => k, statusEffects: [] });
    expect(status.social.map((a) => [a.value, a.detail])).toEqual([["generic|influence", "2"], ["wealth", "3"]]);
  });
});
