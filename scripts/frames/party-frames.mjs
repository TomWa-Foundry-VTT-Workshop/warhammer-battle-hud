/**
 * Ramki drużyny na ekranie. Klik (albo Enter): cel, podwójny klik: przejście do tokena, prawy klik: karta postaci.
 * Nagłówek: zakładki trybów, wybór widocznych postaci, pomoc, zwinięcie i ukrycie ramek.
 */
import { MODULE_ID, t } from "./constants.mjs";
import { getSetting, setSetting, toggleFrames } from "./settings.mjs";
import { applyChoice, barView, candidateActors, clampPosition, MODES, pickActors } from "./frames-data.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const { escapeHTML } = foundry.utils;
/** Czas na drugie kliknięcie, zanim pojedyncze zadziała. */
const DOUBLE_CLICK_MS = 220;
/** Ikony zakładek trybów. */
const MODE_ICONS = { party: "fa-users", combat: "fa-swords", selected: "fa-object-group" };
/** Wartości pokazywane jako odznaka przy imieniu (zmieniają się w każdej rundzie). */
const BADGE_STATS = ["advantage", "momentum"];
/** Stany, przy których portret szarzeje. */
const DOWN_STATUSES = ["dead", "unconscious"];

export class PartyFrames extends HandlebarsApplicationMixin(ApplicationV2) {
  static adapter = null;
  static #instance = null;

  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-root`,
    classes: [MODULE_ID],
    window: { frame: false, positioned: false },
    actions: {
      setMode: PartyFrames.#onSetMode,
      toggleCollapse: PartyFrames.#onToggleCollapse,
      chooseActors: PartyFrames.#onChooseActors,
      hideActor: PartyFrames.#onHideActor,
      hideFrames: PartyFrames.#onHideFrames
    }
  };

  static PARTS = { frames: { template: `modules/${MODULE_ID}/templates/frames.hbs` } };

  static refresh() {
    this.#instance ??= new this();
    if (getSetting("showFrames")) this.#instance.render({ force: true });
    else if (this.#instance.rendered) this.#instance.close({ animate: false });
  }

  #clickTimer = null;

  /** Dane do wyboru postaci w bieżącym trybie. */
  #source() {
    return {
      mode: getSetting("mode"),
      users: game.users.contents,
      actors: game.actors.contents,
      // Kolejność inicjatywy, tak jak w oknie walki
      combatants: game.combat?.turns.map((c) => c.actor) ?? [],
      controlled: canvas.tokens?.controlled.map((token) => token.actor) ?? [],
      partyTypes: this.constructor.adapter.partyTypes,
      isGM: game.user.isGM
    };
  }

  /** Lista do wyboru, domyślna lista trybu i to, co faktycznie widać po wyborze gracza. */
  #lists() {
    const source = this.#source();
    const defaults = pickActors(source);
    const candidates = candidateActors(source);
    return { defaults, candidates, visible: applyChoice(defaults, candidates, getSetting("actorChoice")) };
  }

  #conditions(actor) {
    return (actor.temporaryEffects ?? []).filter((e) => e.img).map((e) => ({ name: e.name, img: e.img, value: Number.isFinite(e.conditionValue) && e.conditionValue > 1 ? e.conditionValue : null }));
  }

  #frame(actor, seeAll) {
    const { adapter } = this.constructor;
    const full = actor.isOwner || seeAll;
    const token = actor.getActiveTokens?.()[0];
    const bars = adapter.bars(actor).map((bar) => ({
      ...barView(bar),
      vital: Boolean(bar.vital),
      label: t(`Stat.${bar.key}`),
      short: t(`Short.${bar.key}`),
      text: full ? `${bar.value}/${bar.max}` : ""
    }));
    const stats = full ? adapter.stats(actor).map((stat) => ({ ...stat, label: t(`Stat.${stat.key}`) })) : [];
    const down = bars.some((bar) => bar.vital && bar.empty) || DOWN_STATUSES.some((id) => actor.statuses?.has?.(id));
    return {
      uuid: actor.uuid,
      name: actor.name,
      img: actor.img,
      targeted: Boolean(token?.isTargeted),
      active: game.combat?.combatant?.actor?.uuid === actor.uuid,
      down,
      badge: stats.find((stat) => BADGE_STATS.includes(stat.key)),
      bars,
      stats: stats.filter((stat) => !BADGE_STATS.includes(stat.key)),
      conditions: full ? this.#conditions(actor) : []
    };
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const seeAll = game.user.isGM || getSetting("playersSeeAll");
    const mode = getSetting("mode");
    const { candidates, visible } = this.#lists();
    return Object.assign(context, {
      skin: getSetting("skin"),
      collapsed: getSetting("collapsed"),
      modes: MODES.map((id) => ({ id, icon: MODE_ICONS[id], label: t(`Mode.${id}`), short: t(`ModeShort.${id}`), active: id === mode })),
      hiddenCount: candidates.length - visible.length,
      chooseLabel: candidates.length > visible.length ? t("Choose.ButtonHidden", { count: candidates.length - visible.length }) : t("Choose.Button"),
      frames: visible.map((actor) => this.#frame(actor, seeAll))
    });
  }

  _onFirstRender(context, options) {
    super._onFirstRender(context, options);
    const root = this.element;
    root.addEventListener("click", (event) => this.#onClick(event));
    root.addEventListener("dblclick", (event) => this.#onDoubleClick(event));
    root.addEventListener("contextmenu", (event) => this.#onContextMenu(event));
    root.addEventListener("pointerdown", (event) => this.#onDragStart(event));
    root.addEventListener("keydown", (event) => this.#onKeyDown(event));
  }

  _onRender(context, options) {
    super._onRender(context, options);
    this.#place(getSetting("position"));
  }

  #place(saved) {
    if (!Number.isFinite(saved?.left)) return;
    const { offsetWidth, offsetHeight } = this.element;
    const { left, top } = clampPosition(saved, offsetWidth, offsetHeight, window.innerWidth, window.innerHeight);
    Object.assign(this.element.style, { left: `${left}px`, top: `${top}px` });
  }

  #tokenAt(event) {
    const frame = event.target.closest("[data-uuid]");
    if (!frame) return {};
    const actor = fromUuidSync(frame.dataset.uuid);
    return { actor, token: actor?.getActiveTokens?.()[0] };
  }

  #onClick(event) {
    if (event.target.closest("button")) return;
    const { token, actor } = this.#tokenAt(event);
    if (!actor) return;
    clearTimeout(this.#clickTimer);
    this.#clickTimer = setTimeout(() => this.#toggleTarget(actor, token), DOUBLE_CLICK_MS);
  }

  #toggleTarget(actor, token) {
    if (!token) return ui.notifications.info(t("NoToken", { name: actor.name }));
    token.setTarget(!token.isTargeted, { releaseOthers: false });
    this.render();
  }

  /** Ramka z klawiatury: Enter albo spacja ustawia cel, jak kliknięcie. */
  #onKeyDown(event) {
    if (!["Enter", " "].includes(event.key) || event.target.closest("button") || !event.target.matches("[data-uuid]")) return;
    event.preventDefault();
    const { token, actor } = this.#tokenAt(event);
    if (actor) this.#toggleTarget(actor, token);
  }

  #onDoubleClick(event) {
    if (event.target.closest("button")) return;
    const { token, actor } = this.#tokenAt(event);
    if (!actor) return;
    clearTimeout(this.#clickTimer);
    if (!token) return ui.notifications.info(t("NoToken", { name: actor.name }));
    canvas.animatePan({ x: token.center.x, y: token.center.y, duration: 250 });
  }

  #onContextMenu(event) {
    const { actor } = this.#tokenAt(event);
    if (!actor) return;
    event.preventDefault();
    if (actor.testUserPermission(game.user, "LIMITED")) actor.sheet.render({ force: true });
  }

  /** Ramki przesuwa się za nagłówek; położenie zapisujemy po puszczeniu. */
  #onDragStart(event) {
    const header = event.target.closest(".whf-header");
    if (!header || event.target.closest("button") || event.button !== 0) return;
    const { element } = this;
    const box = element.getBoundingClientRect();
    const offset = { x: event.clientX - box.left, y: event.clientY - box.top };
    const move = (e) => this.#place({ left: e.clientX - offset.x, top: e.clientY - offset.y });
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      const { left, top } = element.getBoundingClientRect();
      setSetting("position", { left: Math.round(left), top: Math.round(top) });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
  }

  static async #onSetMode(_event, target) {
    const { mode } = target.dataset;
    if (!MODES.includes(mode) || mode === getSetting("mode")) return;
    await setSetting("mode", mode);
    this.render();
  }

  /** Okno z listą postaci trybu: zaznaczone są widoczne w ramkach. */
  static async #onChooseActors() {
    const { defaults, candidates, visible } = this.#lists();
    if (!candidates.length) return ui.notifications.info(t("Empty"));
    const shown = new Set(visible.map((a) => a.uuid));
    const rows = candidates.map((actor) => `
      <label class="whf-choice">
        <input type="checkbox" name="${escapeHTML(actor.uuid)}" ${shown.has(actor.uuid) ? "checked" : ""}>
        <img src="${escapeHTML(actor.img)}" alt="">
        <span>${escapeHTML(actor.name)}</span>
      </label>`).join("");
    const picked = await DialogV2.input({
      window: { title: t("Choose.Title") },
      classes: [MODULE_ID, "whf-choose"],
      content: `<p class="hint">${t("Choose.Hint")}</p><div class="whf-choices">${rows}</div>`,
      ok: { label: t("Choose.Save"), icon: "fa-solid fa-check" },
      rejectClose: false
    });
    if (!picked) return;
    // Zapisujemy tylko odstępstwa od trybu, żeby nowe postacie dalej pojawiały się same
    const inMode = new Set(defaults.map((a) => a.uuid));
    const choice = { ...getSetting("actorChoice") };
    for (const actor of candidates) {
      const on = Boolean(picked[actor.uuid]);
      if (on === inMode.has(actor.uuid)) delete choice[actor.uuid];
      else choice[actor.uuid] = on;
    }
    await setSetting("actorChoice", choice);
  }

  static async #onHideActor(_event, target) {
    const uuid = target.closest("[data-uuid]")?.dataset.uuid;
    if (!uuid) return;
    await setSetting("actorChoice", { ...getSetting("actorChoice"), [uuid]: false });
  }

  static async #onHideFrames() {
    await toggleFrames(false);
    ui.notifications.info(t("HiddenInfo"));
  }

  static async #onToggleCollapse() {
    await setSetting("collapsed", !getSetting("collapsed"));
    this.render();
  }
}
