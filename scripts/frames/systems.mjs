/**
 * Co ramki pokazują w każdym systemie. Nowy system to jeden wpis poniżej.
 * bars: paski ({ key, kind, value, max, vital }), stats: małe liczby ({ key, icon, value, max }).
 * `vital` oznacza pasek, którego wyczerpanie znaczy, że postać padła (Rany); Wytrzymałość czy Szok tego nie znaczą.
 * Brakujące dane pomijamy, bo wrogowie i stworzenia często mają tylko część pól.
 */

import { hasResilienceResolve, is5e } from "../actions/edition.mjs";

const present = (entries) => entries.filter((e) => e.value !== undefined && e.value !== null);
const pool = (data) => ({ value: data?.value, max: data?.max });

export const ADAPTERS = {
  wfrp4e: {
    partyTypes: ["character"],
    bars: (a) => present([{ key: "wounds", kind: "health", vital: true, ...pool(a.system.status?.wounds) }]),
    stats: (a, gameRef = globalThis.game) => {
      const s = a.system.status ?? {};
      return present([
        // Zasady 5e: zamiast Przewagi widać Impet (tylko gdy postać go ma)
        is5e(gameRef) ? { key: "momentum", icon: "fa-angles-right", value: s.momentum ? "✓" : undefined } : { key: "advantage", icon: "fa-angles-up", value: s.advantage?.value },
        { key: "fortune", icon: "fa-clover", value: s.fortune?.value },
        hasResilienceResolve(gameRef) ? { key: "resolve", icon: "fa-shield-heart", value: s.resolve?.value } : null,
        { key: "corruption", icon: "fa-disease", ...pool(s.corruption) },
        // System liczy Obciążenie z ułamkami (np. 8.03); pokazujemy jedno miejsce po przecinku, bez zbędnych zer
        { key: "encumbrance", icon: "fa-weight-hanging", value: s.encumbrance?.current === undefined ? undefined : Math.round(Number(s.encumbrance.current) * 10) / 10, max: s.encumbrance?.max, warn: Number(s.encumbrance?.current) > Number(s.encumbrance?.max) }
      ].filter(Boolean));
    }
  },

  whtow: {
    partyTypes: ["character"],
    bars: (a) => present([{ key: "fate", kind: "resource", value: a.system.fate?.current, max: a.system.fate?.max }]),
    stats: (a) => {
      const wounds = a.itemTypes.wound ?? [];
      const magic = a.system.magic ?? {};
      return present([
        { key: "wounds", icon: "fa-droplet", value: a.itemTypes.wound ? wounds.length : undefined },
        { key: "untreated", icon: "fa-kit-medical", value: wounds.filter((w) => !w.system?.treated).length || undefined },
        { key: "resilience", icon: "fa-shield", value: a.system.resilience?.value },
        { key: "miscasts", icon: "fa-wand-sparkles", value: magic.level > 0 ? magic.miscasts ?? 0 : undefined, max: magic.level || undefined }
      ]);
    }
  },

  impmal: {
    partyTypes: ["character"],
    bars: (a) => present([{ key: "wounds", kind: "damage", vital: true, ...pool(a.system.combat?.wounds) }]),
    stats: (a) => present([
      { key: "criticals", icon: "fa-heart-crack", ...pool(a.system.combat?.criticals) },
      { key: "fate", icon: "fa-clover", ...pool(a.system.fate) },
      { key: "corruption", icon: "fa-disease", ...pool(a.system.corruption) }
    ])
  },

  "wrath-and-glory": {
    partyTypes: ["agent"],
    bars: (a) => present([
      { key: "wounds", kind: "damage", vital: true, ...pool(a.system.combat?.wounds) },
      { key: "shock", kind: "damage", ...pool(a.system.combat?.shock) }
    ]),
    stats: (a) => present([
      { key: "wrath", icon: "fa-fire", value: a.system.resources?.wrath },
      { key: "corruption", icon: "fa-disease", value: a.system.corruption?.current }
    ])
  },

  "age-of-sigmar-soulbound": {
    partyTypes: ["player"],
    bars: (a) => present([
      { key: "toughness", kind: "health", ...pool(a.system.combat?.health?.toughness) },
      { key: "wounds", kind: "damage", vital: true, ...pool(a.system.combat?.health?.wounds) },
      { key: "mettle", kind: "resource", ...pool(a.system.combat?.mettle) }
    ]),
    stats: () => []
  }
};

export const adapterFor = (systemId) => ADAPTERS[systemId] ?? null;
