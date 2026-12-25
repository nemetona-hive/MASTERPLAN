import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { startBrowserServer } from "./browser-server.mjs";

const output = fs.mkdtempSync(path.join(os.tmpdir(), "masterplan-browser-"));
const server = await startBrowserServer();
const browser = await chromium.launch();
const base = `http://127.0.0.1:${server.address().port}`;
let checks = 0;
function check(value, message) { assert.ok(value, message); checks++; }
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.addInitScript(() => { window.print = () => { window.printRequests = (window.printRequests || 0) + 1; }; });
  let visit = 0;
  const go = async route => {
    await page.goto(`${base}/?journey=${++visit}#${route}`);
    await page.locator(".app-head").waitFor();
  };
  const enter = async (id, value) => {
    await page.locator(`#${id}`).fill(value);
    await page.locator(`#${id}`).press("Tab");
  };
  await go("concrete");
  await page.getByRole("button", { name: "Show presets" }).click();
  check(await page.locator("#input-slf-rate").getAttribute("role") === "combobox", "Preset field exposes combobox semantics");
  await page.locator("#input-slf-rate").press("ArrowDown");
  check(await page.locator("#input-slf-rate").getAttribute("aria-activedescendant") === "input-slf-rate-preset-0", "Preset field announces the active option");
  await page.locator("#input-slf-rate").press("Enter");
  await page.waitForFunction(() => Number(document.getElementById("input-slf-rate").value) > 0);
  check(Number(await page.locator("#input-slf-rate").inputValue()) > 0, "Full-App Enter applies a preset");
  const presets = page.getByRole("button", { name: "Manage product presets", exact: true });
  await presets.focus(); await page.keyboard.press("Enter");
  check(await page.locator("#preset-rate-0").isVisible(), "Keyboard opens product presets");
  await enter("preset-rate-0", "1,7");
  // Apply a different preset first so the edited row has an Apply action.
  await page.locator(".pw-preset-apply").last().click();
  await page.locator(".pw-preset-row").first().getByRole("button", { name: "Apply", exact: true }).click();
  await page.waitForFunction(() => document.getElementById("input-slf-rate").value === "1.7");
  check(await page.locator("#input-slf-rate").inputValue() === "1.7", "Comma preset preserves the decimal");

  await go("concrete");
  await enter("input-slf-area", "20");
  await page.getByRole("button", { name: "4 corners", exact: true }).click();
  await enter("input-slf-ca", "100");
  check(await page.locator(".result-card-print").isDisabled(), "Incomplete corners cannot print");
  for (const id of ["input-slf-cb", "input-slf-cc", "input-slf-cd"]) await enter(id, "0");
  for (const [id, value] of [["input-slf-rate", "2"], ["input-slf-bagkg", "25"], ["input-slf-bagprice", "4"]]) await enter(id, value);
  check(await page.locator(".result-card-print").isEnabled(), "Explicit zero corners complete the measurement");
  await page.locator(".result-card-print").click();
  check((await page.locator(".doc-sheet").textContent()).includes("0.500"), "Concrete document uses the completed model");
  check((await page.locator(".doc-sheet").textContent()).includes("40"), "Concrete document states the bags to buy");
  await page.pdf({ path: path.join(output, "concrete.pdf"), preferCSSPageSize: true });

  await go("pattern-layout");
  const inputPreset = await page.evaluate(() => DEFAULT_SURFACE_PRESETS.find(preset => preset.name));
  await page.locator("#control-surface .num-btn--presets").first().click();
  await page.getByRole("option").first().click();
  await page.waitForFunction(({ width, length }) => document.getElementById("input-W").value === String(width)
    && document.getElementById("input-H").value === String(length), inputPreset);
  check(await page.locator("#input-W").inputValue() === String(inputPreset.width)
    && await page.locator("#input-H").inputValue() === String(inputPreset.length),
    "Inputs preset fills both surface dimensions");
  for (const [id, value] of [["input-PLa", "200"], ["input-PPi", "1000"], ["input-W", "2500"], ["input-H", "200"]]) await enter(id, value);
  // Choose horizontal by its visible text; the control's accessible name is unchanged.
  await page.getByRole("button", { name: "Horizontal", exact: true }).click();
  await page.locator("#panel-s4 .sys-disclosure").focus(); await page.keyboard.press("Enter");
  await enter("input-s4long", "1000");
  check((await page.locator("#panel-s4 .sys-head-count").textContent()).includes("3 pcs"), "S4 screen counts stock");
  await page.locator("#panel-s4 [aria-label^='Print']").click();
  check((await page.locator(".doc-sheet-fact--lead").textContent()).includes("3"), "S4 print counts the same stock");
  await enter("input-s4long", "1500");
  await page.waitForFunction(() => !document.querySelector(".doc-sheet"));
  check(await page.locator(".doc-sheet").count() === 0, "Editing invalidates the previously staged print sheet");
  check(await page.locator("#panel-s4 [aria-label^='Print']").isDisabled(), "Impossible stock cannot print");
  await enter("input-s4long", "1000");
  await enter("input-H", "10000");
  await page.locator("#panel-s1 [aria-label^='Print']").click();
  const pdf = await page.pdf({ path: path.join(output, "multipage-cut-list.pdf"), preferCSSPageSize: true });
  const pdfPages = (pdf.toString("latin1").match(/\/Type \/Page\b/g) || []).length;
  check(pdfPages > 1, "Long cut list produces multiple PDF pages");
  // Three pages of tables, then the layout drawing on a page of its own. A
  // fifth would be the blank page the drawing's page-tall section risks.
  check(pdfPages === 4, `Long cut list avoids a trailing blank page (got ${pdfPages})`);

  let jobDimensionSaves = 0;
  await page.route("**/api/save-defaults", route => {
    jobDimensionSaves += 1;
    return route.fulfill({ status: 200, contentType: "application/json", body: '{"success":true}' });
  });
  await enter("input-W", "2600");
  await page.waitForTimeout(120);
  check(jobDimensionSaves === 0, "Editing a job dimension does not persist it as configuration");
  await page.unroute("**/api/save-defaults");

  await go("timesheet");
  await enter("ts-start-1", "25:00"); await enter("ts-end-1", "26:00");
  check(await page.locator(".ts-copy").isDisabled(), "Invalid clocks cannot be copied");
  await enter("ts-start-1", "09:00"); await enter("ts-end-1", "17:00");
  await enter("ts-start-2", "09:00");
  check(await page.locator(".ts-copy").isDisabled(), "Partial rows prevent a misleading total");

  // Same-document route navigation retains drafts, but a new page load does not.
  await go("concrete"); await enter("input-slf-area", "17");
  await page.evaluate(() => { location.hash = "home"; });
  await page.locator(".home-cards").waitFor();
  await page.evaluate(() => { location.hash = "concrete"; });
  await page.locator("#input-slf-area").waitFor();
  check(await page.locator("#input-slf-area").inputValue() === "17", "Navigation retains this window's draft");
  await page.reload(); await page.locator("#input-slf-area").waitFor();
  check(await page.locator("#input-slf-area").inputValue() === "", "Reload starts a fresh draft");

  check((await page.title()).startsWith("Concrete"), "The tab title follows the page");
  const historyBefore = await page.evaluate(() => history.length);
  await page.locator(".nav-btn", { hasText: "Concrete" }).first().click();
  check(await page.evaluate(() => history.length) === historyBefore, "Choosing the page already shown adds no history entry");

  // The wordmark is the way home, as in MONEYFLOW.
  await page.getByRole("button", { name: "Go to home", exact: true }).click();
  await page.locator(".home-cards").waitFor();
  check(new URL(page.url()).hash === "", "The header wordmark goes to the home page");
  /* A light that cannot be seen must not turn: it repaints for as long as the page is open. */
  const turning = await page.evaluate(() => document.getAnimations().filter(a => a.playState === "running" && a.effect.target
    && getComputedStyle(a.effect.target, a.effect.pseudoElement).opacity === "0").map(a => a.effect.target.className));
  check(!turning.length, `Nothing invisible is animated on Home (${[...new Set(turning)].join(", ")})`);
  const fullSize = page.viewportSize();
  await page.setViewportSize({ width: 1000, height: 510 });
  const above = await page.evaluate(() => {
    const box = document.querySelector(".home-scroll"); box.scrollTop = 0;
    return box.getBoundingClientRect().top - document.querySelector(".home-brand").getBoundingClientRect().top;
  });
  check(above < 0, `The top of Home can be reached in a short window (${above}px above it)`);
  await page.setViewportSize(fullSize);
  await go("concrete");

  // The sidebar stays as the user left it, across a reload, with no project.
  await page.keyboard.press("Control+b");
  check(await page.locator(".nav.nav-collapsed").count() === 1, "Ctrl+B collapses the sidebar");
  await page.reload(); await page.locator(".app-head").waitFor();
  check(await page.locator(".nav.nav-collapsed").count() === 1, "A collapsed sidebar stays collapsed after a reload");
  await page.keyboard.press("Control+b");
  await page.reload(); await page.locator(".app-head").waitFor();
  check(await page.locator(".nav.nav-collapsed").count() === 0, "An expanded sidebar stays expanded after a reload");

  const routes = ["home", "pattern-layout", "symmetric-layout", "concrete", "gypsum", "timesheet", "golden-ratio", "pipe-wrap", "guider"];
  for (const [width, height] of [[320, 740], [360, 800], [390, 844], [768, 1024], [844, 390], [1024, 768], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    for (const route of routes) {
      await go(route);
      const state = await page.evaluate(() => {
        const visible = el => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden";
        const a = document.querySelector(".header-logo"), b = document.querySelector(".header-actions");
        const ar = a.getBoundingClientRect(), br = b.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          overlap: visible(a) && Math.min(ar.right, br.right) - Math.max(ar.left, br.left) > 1 && Math.min(ar.bottom, br.bottom) - Math.max(ar.top, br.top) > 1,
          unnamed: [...document.querySelectorAll("input")].filter(visible).filter(el => !el.labels?.length && !el.getAttribute("aria-label") && !el.getAttribute("aria-labelledby")).map(el => el.id)
        };
      });
      check(state.overflow <= 1, `${route} at ${width}: no page overflow`);
      check(!state.overlap, `${route} at ${width}: header does not collide`);
      check(!state.unnamed.length, `${route}: named inputs: ${state.unnamed.join(", ")}`);
    }
    if (width <= 390) {
      await go("concrete");
      for (const [id, v] of [["input-slf-area", "20"], ["input-slf-havg", "100"], ["input-slf-rate", "2"], ["input-slf-bagkg", "25"], ["input-slf-bagprice", "4"]]) await enter(id, v);
      for (const theme of await page.evaluate(() => Object.keys(THEMES))) {
        await page.evaluate(theme => applyTheme(theme), theme);
        const collision = await page.locator(".result-card").evaluate(card => [...card.querySelectorAll(".result-card-title, .result-card-value")]
          .filter(el => el.getClientRects().length).map(el => ({ text: el.textContent, overflow: el.scrollWidth - el.clientWidth })).filter(e => e.overflow > 2));
        check(!collision.length, `Result text fits at ${width}/${theme}: ${JSON.stringify(collision)}`);
      }
      if (width === 360) await page.screenshot({ path: path.join(output, "mobile-concrete.png") });
    }
  }
  /* A narrow desktop: the pipe calculator's parameters must leave room for the button that opens them. */
  await page.setViewportSize({ width: 1100, height: 800 });
  await go("guider");
  await page.getByRole("button", { name: "Vihmaveesüsteemid", exact: true }).click();
  const cut = await page.locator(".guider-params-row button").evaluate(b => b.getBoundingClientRect().right - b.closest(".guider-strip").getBoundingClientRect().right);
  check(cut < 0, `The Guider's Muuda button stays inside its strip at 1100 (${cut})`);
  await page.context().setOffline(true);
  await page.getByRole("status").filter({ hasText: "offline" }).waitFor();
  check(true, "Offline state explains the supported workflow");
  await page.context().setOffline(false);
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const touchPage = await phone.newPage();
  await touchPage.goto(`${base}/`);
  await touchPage.locator(".home-card").first().waitFor();
  const cards = await touchPage.evaluate(() => [...document.querySelectorAll(".home-card")].map(card => {
    const icon = card.querySelector(".home-card-icon").getBoundingClientRect(), title = card.querySelector(".home-card-title").getBoundingClientRect();
    return { seen: card.getBoundingClientRect().bottom <= innerHeight, beside: icon.right <= title.left && icon.top < title.bottom && title.top < icon.bottom };
  }));
  check(cards.every(c => c.seen && c.beside), `Every Home card fits a phone, its icon beside its title: ${JSON.stringify(cards)}`);
  await touchPage.goto(`${base}/#concrete`);
  check(await touchPage.locator(".result-card-value").first().innerText() === "—", "An empty Concrete form shows a dash in the phone's result bar, not 0 bags");
  /* The icon is 22px; what answers a tap has to be a finger wide. */
  const menuBox = await touchPage.getByRole("button", { name: "Open menu", exact: true }).boundingBox();
  const menuAt = [menuBox.x + menuBox.width / 2, menuBox.y + menuBox.height / 2];
  check(await touchPage.evaluate(([x, y]) => [[-20, 0], [20, 0], [0, -16], [0, 16]].every(([dx, dy]) =>
    document.elementFromPoint(x + dx, y + dy)?.closest(".nav-menu-icon")), menuAt), "The menu button answers a tap within 20px of its middle");
  /* Tab reaches a field at the end of the page: it has to stop above the fixed bar. */
  await touchPage.locator("#input-slf-area").focus();
  const covered = [];
  for (let i = 0; i < 24; i++) {
    await touchPage.keyboard.press("Tab");
    const name = await touchPage.evaluate(() => {
      const el = document.activeElement, bar = document.querySelector(".layout-split > :nth-child(2)");
      if (!el.closest("#page-main") || bar.contains(el)) return "";
      return el.getBoundingClientRect().bottom > bar.getBoundingClientRect().top + 1 ? el.id || el.textContent.trim() : "";
    });
    if (name) covered.push(name);
  }
  check(!covered.length, `The phone's result bar covers nothing Tab reaches (${covered.join(", ")})`);
  await touchPage.getByRole("button", { name: "Open menu", exact: true }).tap();
  check(await touchPage.getByRole("button", { name: "Close menu", exact: true }).getAttribute("aria-expanded") === "true", "Touch opens mobile navigation");
  await touchPage.getByRole("button", { name: "Pattern Layouts", exact: true }).tap();
  check(new URL(touchPage.url()).hash === "#pattern-layout", "Touch navigation changes tools and closes the drawer");
  check(await touchPage.getByRole("button", { name: "Open menu", exact: true }).getAttribute("aria-expanded") === "false", "Touch navigation closes mobile navigation");
  await touchPage.getByRole("button", { name: "Open menu", exact: true }).tap();
  await touchPage.goBack();
  await touchPage.waitForTimeout(100);
  check(new URL(touchPage.url()).hash === "#concrete"
    && await touchPage.getByRole("button", { name: "Open menu", exact: true }).getAttribute("aria-expanded") === "false",
  "Going back changes the page and closes mobile navigation");
  await touchPage.getByRole("button", { name: "Open menu", exact: true }).tap();
  await touchPage.setViewportSize({ width: 844, height: 390 });
  await touchPage.evaluate(() => window.dispatchEvent(new Event("orientationchange")));
  await touchPage.waitForTimeout(100);
  check(await touchPage.getByRole("button", { name: "Open menu", exact: true }).getAttribute("aria-expanded") === "false", "Orientation change closes mobile navigation");
  await touchPage.getByRole("button", { name: "Open menu", exact: true }).tap();
  const unseen = await touchPage.evaluate(() => {
    const floor = document.querySelector(".nav").getBoundingClientRect().bottom + 1;
    return [...document.querySelectorAll(".nav-btn")].filter(b => b.getBoundingClientRect().bottom > floor).map(b => b.textContent);
  });
  check(!unseen.length, `A phone on its side shows every page in the menu (hidden: ${unseen.join(", ")})`);
  await touchPage.getByRole("button", { name: "Close menu", exact: true }).tap();

  /* The page is empty when layout.mjs measures it, so the times have to be typed to see whether they fit. */
  for (const width of [390, 360, 320]) {
    await touchPage.setViewportSize({ width, height: 740 });
    await touchPage.goto(`${base}/#timesheet`);
    await touchPage.locator("#ts-start-1").fill("22:00");
    await touchPage.locator("#ts-end-1").fill("16:45");
    await touchPage.locator("#ts-lunch-1").fill("1:00");
    const cut = await touchPage.locator(".ts-input").evaluateAll(list => list.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.value));
    check(!cut.length, `Timesheet times fit their fields at ${width}: ${cut}`);
  }

  /* Scrolling past the Guider's graph with a finger on it must not set a value. */
  await touchPage.setViewportSize({ width: 390, height: 844 });
  await touchPage.goto(`${base}/#guider`);
  await touchPage.getByRole("button", { name: "Vihmaveesüsteemid", exact: true }).tap();
  await touchPage.locator("#input-toru-B").fill("400");
  await touchPage.locator("#input-toru-B").press("Tab");
  const graph = touchPage.locator(".guider-graph-svg");
  await graph.evaluate(el => el.scrollIntoView({ block: "center" }));
  const plot = await graph.boundingBox();
  const finger = await phone.newCDPSession(touchPage);
  const at = dy => [{ x: plot.x + plot.width * 0.6, y: plot.y + plot.height / 2 + dy }];
  await finger.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
  for (let dy = 15; dy <= 150; dy += 15) await finger.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(dy) });
  await finger.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await touchPage.waitForTimeout(200);
  check(await touchPage.locator("#input-toru-B").inputValue() === "400", "A swipe over the Guider's graph scrolls and leaves the value alone");
  await graph.tap();
  await touchPage.waitForTimeout(200);
  check(await touchPage.locator("#input-toru-B").inputValue() !== "400", "A tap on the Guider's graph sets the value");

  await touchPage.setViewportSize({ width: 390, height: 500 });
  await touchPage.goto(`${base}/#concrete`);
  await touchPage.getByRole("button", { name: "Manage product presets", exact: true }).tap();
  check(await touchPage.locator("#preset-rate-0").isVisible(), "Touch opens the product presets dialog");
  await touchPage.getByRole("button", { name: "Close", exact: true }).tap();
  check(await touchPage.locator("#preset-rate-0").count() === 0, "Touch closes the product presets dialog");
  for (const [id, value] of [["input-slf-area", "20"], ["input-slf-havg", "100"], ["input-slf-rate", "2"], ["input-slf-bagkg", "25"]]) {
    await touchPage.locator(`#${id}`).fill(value);
    await touchPage.locator(`#${id}`).press("Tab");
  }
  await touchPage.locator(".page-scroll").evaluate(el => { el.scrollTop = el.scrollHeight; });
  const scrollClearance = await touchPage.evaluate(() => {
    const action = document.querySelector(".form-action button").getBoundingClientRect();
    const bar = document.querySelector(".layout-split > :nth-child(2)").getBoundingClientRect();
    return { actionBottom: action.bottom, barTop: bar.top };
  });
  check(scrollClearance.actionBottom <= scrollClearance.barTop + 1,
    `Content scrolls past the fixed result bar (${JSON.stringify(scrollClearance)})`);
  await touchPage.locator("#input-slf-bagkg").evaluate(el => {
    el.focus();
    el.scrollIntoView({ block: "center" });
  });
  const keyboardClearance = await touchPage.evaluate(() => {
    const field = document.querySelector("#input-slf-bagkg").getBoundingClientRect();
    const bar = document.querySelector(".layout-split > :nth-child(2)").getBoundingClientRect();
    return { fieldBottom: field.bottom, barTop: bar.top };
  });
  check(keyboardClearance.fieldBottom <= keyboardClearance.barTop + 1,
    `Focused input remains above the result bar in a keyboard-height viewport (${JSON.stringify(keyboardClearance)})`);

  await touchPage.goto(`${base}/#pattern-layout`);
  await touchPage.locator("#input-PLa").focus();
  await touchPage.locator("#control-material .num-btn--presets").first().tap();
  check(await touchPage.getByRole("listbox", { name: "Material Presets" }).isVisible(), "Touch opens material presets");
  check(await touchPage.locator("#input-PLa").evaluate(el => document.activeElement !== el), "Touch preset toggle leaves the numeric input unfocused");
  await touchPage.getByRole("listbox", { name: "Material Presets" }).getByRole("option").first().tap();
  for (const [id, value] of [["input-PLa", "1200"], ["input-PPi", "2600"], ["input-W", "1390"], ["input-H", "2200"]]) {
    const input = touchPage.locator(`#${id}`);
    await input.fill(value);
    await input.press("Enter");
  }
  await touchPage.waitForTimeout(300);
  let modalOpener = touchPage.locator(".sys-block-open .viz-expand-btn").first();
  if (!await modalOpener.count()) {
    await touchPage.locator(".sys-disclosure").first().tap();
    modalOpener = touchPage.locator(".sys-block-open .viz-expand-btn").first();
  }
  await modalOpener.tap();
  check(await touchPage.locator(".mp-modal").evaluate(el => el === document.activeElement), "Touch-opened modal takes focus");
  const duplicateModalIds = await touchPage.evaluate(() => {
    const counts = new Map();
    for (const el of document.querySelectorAll("[id]")) counts.set(el.id, (counts.get(el.id) || 0) + 1);
    return [...counts].filter(([, count]) => count > 1).map(([id]) => id);
  });
  check(!duplicateModalIds.length, `Open modal has unique control relationships: ${duplicateModalIds.join(", ")}`);
  for (let i = 0; i < 12; i++) await touchPage.keyboard.press("Tab");
  check(await touchPage.locator(".mp-modal").evaluate(el => el.contains(document.activeElement)), "Modal keeps focus through a complete tab cycle");
  await touchPage.keyboard.press("Escape");
  check(await touchPage.locator(".mp-modal").count() === 0, "Escape closes the mobile modal");
  check(await modalOpener.evaluate(el => el === document.activeElement), "Closing the modal restores focus to its opener");
  await touchPage.locator("#control-material").getByRole("button", { name: "Manage material presets", exact: true }).tap();
  await touchPage.locator(".mp-modal-overlay").tap({ position: { x: 3, y: 3 } });
  check(await touchPage.locator(".mp-modal").count() === 0, "Tapping the scrim closes the mobile modal");

  await touchPage.goto(`${base}/#pipe-wrap`);
  await touchPage.getByRole("button", { name: "Adjustments", exact: true }).tap();
  /* At 390 px the number field took the whole row: the track was 0 px wide and
     the lock lay over the figure, which no overflow check can see. */
  for (const width of [390, 600]) {
    await touchPage.setViewportSize({ width, height: 844 });
    const [track, covered] = await touchPage.evaluate(() => {
      const row = document.querySelector(".pw-adj-row"), box = s => row.querySelector(s).getBoundingClientRect();
      const lock = box(".range-lock-btn"), field = box(".num-input");
      return [box(".range-input").width, lock.right > field.left && lock.left < field.right && lock.bottom > field.top && lock.top < field.bottom];
    });
    check(track >= 60 && !covered, `At ${width}px the overlap slider has a track (${Math.round(track)}px) and its lock leaves the figure readable`);
  }
  await touchPage.setViewportSize({ width: 390, height: 844 });
  /* The diagram was one drawing, and a phone shrank its words to 6 px. */
  for (const [id, v] of [["input-pipeDiam", "110"], ["input-matThick", "30"]]) { await touchPage.locator(`#${id}`).fill(v); await touchPage.locator(`#${id}`).press("Tab"); }
  const words = await touchPage.locator(".pw-diag-svg text").evaluateAll(all => Math.min(...all.map(el => parseFloat(getComputedStyle(el).fontSize) * el.getScreenCTM().a)));
  check(words >= 10, `The pipe wrap diagram's smallest words are ${words.toFixed(1)}px on a phone`);
  const range = touchPage.locator("#input-overlap");
  await range.locator("xpath=..").getByRole("button", { name: "Unlock to adjust", exact: true }).tap();
  await range.focus();
  await touchPage.keyboard.press("Shift+Tab");
  await touchPage.keyboard.press("Tab");
  check(await range.evaluate(el => {
    const css = getComputedStyle(el);
    return el.matches(":focus-visible") && css.outlineStyle !== "none" && parseFloat(css.outlineWidth) >= 2;
  }), "Range slider has a visible keyboard focus indicator");
  await phone.close();

  /* An open preset list stays under its field when the control column — its
     own scroller on desktop — scrolls. Measured once, it stayed where it
     opened and floated over the controls that scrolled in under it. */
  const short = await browser.newContext({ viewport: { width: 1400, height: 600 } });
  const shortPage = await short.newPage();
  shortPage.on("pageerror", e => errors.push(e.message));
  await shortPage.goto(`${base}/#gypsum`);
  await shortPage.locator(".num-btn--presets").first().click();
  await shortPage.locator(".rate-presets-dropdown").waitFor();
  // The list slides 5px into place as it opens; measure once it has landed.
  await shortPage.waitForFunction(() => document.querySelector(".rate-presets-dropdown")
    .getAnimations({ subtree: true }).every(a => a.playState !== "running"));
  const gapUnderField = () => shortPage.evaluate(() => {
    const field = document.querySelector('[role="combobox"][aria-expanded="true"]');
    return Math.round(document.querySelector(".rate-presets-dropdown").getBoundingClientRect().top - field.getBoundingClientRect().bottom);
  });
  const opened = await gapUnderField();
  const scroller = await shortPage.locator("#data-control").boundingBox();
  await shortPage.mouse.move(scroller.x + 20, scroller.y + scroller.height - 20);
  await shortPage.mouse.wheel(0, 200);
  await shortPage.waitForFunction(() => document.getElementById("data-control").scrollTop > 0);
  await shortPage.waitForTimeout(100);
  const scrolled = await gapUnderField();
  check(scrolled === opened, `An open preset list follows its field when the column scrolls (${opened}px, then ${scrolled}px)`);
  await short.close();

  /* Reopening a project remounts its page, and the fixed result bar with it.
     The bar's height was measured only when the route changed, so after a
     reopen the observer sat on the old, detached bar and reserved 0px under
     a bar 100px tall, hiding the end of the page. The project routes are
     stubbed here: the static server has none, and nothing touches disk. */
  const tablet = await browser.newContext({ viewport: { width: 800, height: 900 } });
  const tabletPage = await tablet.newPage();
  tabletPage.on("pageerror", e => errors.push(e.message));
  const project = { id: "journey", name: "Journey", page: "concrete", savedAt: "2026-01-01T00:00:00.000Z" };
  await tabletPage.route("**/api/projects**", route => {
    const request = route.request();
    const body = request.method() === "GET" && new URL(request.url()).pathname === "/api/projects" ? [project]
      : { ...project, version: 1, drafts: {}, app: {} };
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  await tabletPage.addInitScript(() => localStorage.setItem("masterplan.project.concrete", "journey"));
  await tabletPage.goto(`${base}/#concrete`);
  await tabletPage.getByText("Journey", { exact: true }).first().waitFor();
  const reserved = () => tabletPage.evaluate(() => {
    const bar = document.querySelector(".layout-split > :nth-child(2)");
    return { reserved: parseFloat(document.documentElement.style.getPropertyValue("--result-bar-height")),
      bar: bar.getBoundingClientRect().height, fixed: getComputedStyle(bar).position === "fixed" };
  });
  await tabletPage.waitForFunction(() => document.documentElement.style.getPropertyValue("--result-bar-height") !== "");
  const after = await reserved();
  check(after.fixed && after.bar > 0 && Math.abs(after.reserved - after.bar) < 1,
    `A reopened project's page reserves the fixed result bar's height (${after.reserved}px for ${after.bar}px)`);
  await tablet.close();

  /* A piece's number is one size on screen whatever the surface, and stays
     inside its piece, on a phone too. Only a browser measures the scale. */
  for (const [name, options, sizes] of [
    ["desktop", { viewport: { width: 1440, height: 900 } }, [[300, 600, 1200, 800], [600, 2500, 12000, 6000], [188, 1845, 4700, 1080]]],
    ["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, [[1200, 2600, 4000, 5000]]]
  ]) for (const size of sizes) {
    const numbers = await browser.newContext(options);
    const numbersPage = await numbers.newPage();
    numbersPage.on("pageerror", e => errors.push(e.message));
    await numbersPage.goto(`${base}/#pattern-layout`);
    for (const [i, id] of ["PLa", "PPi", "W", "H"].entries()) {
      await numbersPage.locator(`#input-${id}`).fill(String(size[i]));
      await numbersPage.locator(`#input-${id}`).press("Tab");
    }
    await numbersPage.locator(".layout-svg-label.is-fixed").first().waitFor({ timeout: 3000 }).catch(() => {});
    const read = await numbersPage.evaluate(() => {
      const labels = [...document.querySelectorAll(".sys-block-open .layout-svg-label")].filter(l => l.getClientRects().length);
      return { count: labels.length, bad: labels.filter(l => {
        const px = parseFloat(getComputedStyle(l).fontSize) * l.ownerSVGElement.getScreenCTM().a;
        const a = l.getBoundingClientRect(), b = l.closest(".viz-seg").querySelector("rect").getBoundingClientRect();
        return Math.abs(px - 12) > 0.5 || a.left < b.left - 1 || a.right > b.right + 1 || a.top < b.top - 1 || a.bottom > b.bottom + 1;
      }).map(l => l.textContent) };
    });
    check(read.count > 0 && !read.bad.length, `Piece numbers are 12px and inside their pieces, ${name} ${size.join("x")}: ${JSON.stringify(read)}`);
    await numbers.close();
  }

  /* Each number takes the ink made for the piece under it. theme:check holds
     the token pairs; this sees that the right pair is painted. */
  const inkPage = await browser.newPage();
  await inkPage.goto(`${base}/#pattern-layout`);
  for (const [id, value] of [["PLa", 600], ["PPi", 2500], ["W", 8000], ["H", 3000]]) {
    await inkPage.locator(`#input-${id}`).fill(String(value));
    await inkPage.locator(`#input-${id}`).press("Tab");
  }
  if (!await inkPage.locator("#panel-s2.sys-block-open").count()) await inkPage.locator("#panel-s2 .sys-disclosure").click();
  await inkPage.locator("#panel-s2 .layout-svg-label.is-fixed").first().waitFor();
  for (const theme of ["graphite", "verdant"]) {
    await inkPage.evaluate(name => window.eval(`applyTheme("${name}")`), theme);
    await inkPage.waitForTimeout(50);
    const ratios = await inkPage.evaluate(() => {
      const lum = color => color.match(/\d+/g).slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
      const worst = {};
      for (const label of document.querySelectorAll("#panel-s2 .layout-svg-label")) {
        const piece = label.closest(".viz-seg").querySelector(".layout-svg-seg");
        const [a, b] = [label, piece].map(el => lum(getComputedStyle(el).fill)).sort((x, y) => y - x);
        const kind = piece.classList[1];
        worst[kind] = Math.min(worst[kind] ?? Infinity, (a + 0.05) / (b + 0.05));
      }
      return worst;
    });
    check(Object.keys(ratios).length === 3 && Object.values(ratios).every(r => r >= 4.5),
      `Piece numbers read against whole, cut and offcut pieces in ${theme}: ${JSON.stringify(ratios)}`);
  }
  await inkPage.close();

  /* Axial Alignment's strip holds its last piece however many there are, and a
     length under it is either whole or not shown. */
  for (const [name, options] of [["desktop", { viewport: { width: 1440, height: 900 } }],
    ["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
    const axial = await browser.newContext(options);
    const axialPage = await axial.newPage();
    axialPage.on("pageerror", e => errors.push(e.message));
    await axialPage.goto(`${base}/#symmetric-layout`);
    for (const [room, panel, gap] of [[3333, 300, 2], [12000, 110, 2]]) {
      for (const [id, value] of [["room-width", room], ["panel-width", panel], ["gap", gap]]) {
        await axialPage.locator(`#input-sym-${id}`).fill(String(value));
        await axialPage.locator(`#input-sym-${id}`).press("Tab");
      }
      await axialPage.waitForFunction(p => document.querySelector(".strip-legend")?.textContent.includes(`(${p}mm)`), panel);
      const read = await axialPage.evaluate(() => {
        const box = e => e.getBoundingClientRect();
        const strip = box(document.querySelector(".strip"));
        const labels = [...document.querySelectorAll(".strip-measurement")].map(cell => [box(cell), box(cell.firstChild), cell.textContent])
          .filter(([cell, text]) => text.top < cell.bottom - 1);
        return { over: Math.round(box(document.querySelector(".strip-seg:last-child")).right - strip.right), shown: labels.length,
          cut: labels.filter(([cell, text]) => text.left < cell.left - 0.5 || text.right > cell.right + 0.5).map(l => l[2]) };
      });
      check(read.over <= 0 && !read.cut.length && (panel === 110 || read.shown > 0),
        `Axial strip keeps its last piece and cuts no length, ${name} ${room}/${panel}: ${JSON.stringify(read)}`);
    }
    await axial.close();
  }

  /* Whether the best layout has been opened is kept in App, so that leaving
     the page does not reopen one the user closed. Opening a project is a new
     job, and still has to open its best. Stubbed as above. */
  const jobs = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const jobsPage = await jobs.newPage();
  jobsPage.on("pageerror", e => errors.push(e.message));
  const saved = { id: "layout", name: "Layout", page: "pattern-layout", savedAt: "2026-01-01T00:00:00.000Z" };
  const savedApp = { sh: { W: 5000, H: 2700, PPi: 2500, PLa: 1250, s4Long: 2400 } };
  await jobsPage.route("**/api/projects**", route => {
    const request = route.request();
    const body = request.method() === "GET" && new URL(request.url()).pathname === "/api/projects" ? [saved]
      : { ...saved, version: 1, drafts: {}, app: savedApp };
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  await jobsPage.goto(`${base}/#pattern-layout`);
  for (const [id, value] of [["PLa", 1200], ["PPi", 2600], ["W", 4000], ["H", 5000]]) {
    await jobsPage.locator(`#input-${id}`).fill(String(value));
    await jobsPage.locator(`#input-${id}`).press("Tab");
  }
  await jobsPage.locator(".sys-block-open .sys-disclosure").first().click();
  await jobsPage.evaluate(() => { location.hash = "concrete"; });
  await jobsPage.locator("#input-W").waitFor({ state: "detached" });
  await jobsPage.evaluate(() => { location.hash = "pattern-layout"; });
  await jobsPage.locator("#panel-s1").waitFor();
  check(await jobsPage.locator(".sys-block-open").count() === 0, "A layout closed by hand stays closed after visiting another page");
  await jobsPage.getByRole("button", { name: /^Projects/ }).click();
  await jobsPage.getByRole("button", { name: "Open Layout", exact: true }).click();
  const confirm = jobsPage.getByRole("button", { name: /^Confirm open Layout/ });
  if (await confirm.count()) await confirm.click();
  await jobsPage.locator(".sys-block-open").first().waitFor({ timeout: 3000 }).catch(() => {});
  check(await jobsPage.locator("#input-W").inputValue() === "5000" && await jobsPage.locator(".sys-block-open").count() === 1,
    "Opening a project opens its best layout");
  await jobs.close();

  check(!errors.length, `No application exceptions: ${errors.join("; ")}`);
  console.log(`Browser journeys passed: ${checks} assertions. Artifacts: ${output}`);
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
