// Invoke this function via Playwright MCP on a Chrome tab at the production preview URL.
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- MCP invokes this function.
async function benchmarkLevelSwitch(page, fixturePath) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByLabel("Upload guitar tab").setInputFiles(fixturePath);
  const target = page.getByLabel("Arrangement target");
  const notationSelector = '.notation[aria-label="Guitar score"]';
  const notation = page.locator(notationSelector);
  const timer = page.locator(".timer");
  await notation.locator("svg").first().waitFor();
  await page.waitForFunction(() => {
    const duration = document.querySelector(".timer")?.textContent;
    return duration && duration.trim().endsWith(" / 4:00");
  });
  const duration = (await timer.textContent()).trim();
  const options = await target.locator("option").allTextContents();
  if (options.join(",") !== "Beginner,Intermediate") {
    throw new Error(
      `Both arrangement targets are required, got ${options.join(", ")}`,
    );
  }

  // Start in Chrome before the app handles the change. Wait for the new score's
  // renderFinished marker and visible notation, then allow a frame to paint.
  async function switchTo(label) {
    await page.evaluate((selector) => {
      const oldNotation = document.querySelector(selector);
      window.levelSwitchTiming = {};
      const select = document.querySelector("#level");
      select.addEventListener(
        "change",
        () => {
          const start = performance.now();
          function waitForRender() {
            const notation = document.querySelector(selector);
            if (
              !oldNotation.isConnected &&
              notation?.getAttribute("aria-busy") === "false" &&
              notation.querySelector("svg")?.getBoundingClientRect().height >
                0 &&
              document.querySelector(".tab-note")
            ) {
              requestAnimationFrame(() => {
                window.levelSwitchTiming.elapsedMs = performance.now() - start;
              });
              return;
            }
            if (performance.now() - start > 20_000) {
              window.levelSwitchTiming.failed = true;
              return;
            }
            requestAnimationFrame(waitForRender);
          }
          requestAnimationFrame(waitForRender);
        },
        { capture: true, once: true },
      );
    }, notationSelector);
    await target.selectOption({ label }, { timeout: 25_000 });
    const timing = await page.waitForFunction(
      () => {
        const timing = window.levelSwitchTiming;
        return timing.elapsedMs || timing.failed ? timing : false;
      },
      null,
      { timeout: 25_000 },
    );
    const { elapsedMs, failed } = await timing.jsonValue();
    if (failed)
      throw new Error(`No completed ${label} render within 20 seconds`);
    if (
      (await page
        .getByRole("button", { name: "Arrangement", exact: true })
        .getAttribute("aria-pressed")) !== "true"
    ) {
      throw new Error("Arrangement view is not selected");
    }
    // Settle the player before timing another level change.
    await page.waitForFunction(() => {
      const button = document.querySelector(".play-button");
      return button && !button.disabled;
    });
    return Math.round(elapsedMs * 10) / 10;
  }

  for (let pair = 0; pair < 2; pair++) {
    await switchTo("Intermediate");
    await switchTo("Beginner");
  }
  const intermediate = [];
  const beginner = [];
  for (let pair = 0; pair < 10; pair++) {
    intermediate.push(await switchTo("Intermediate"));
    beginner.push(await switchTo("Beginner"));
  }
  return { duration, intermediate, beginner };
}
