// Pass this function to Playwright MCP's browser_run_code on a local Chrome tab.
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- MCP invokes this function.
async function verifyImportMatrix(page) {
  const url = new URL(page.url());
  const network = await page.context().newCDPSession(page);
  const requests = [];
  const sockets = [];
  const socketMessages = [];
  const pageErrors = [];
  const responses = new Map();
  const onResponse = (response) => responses.set(response.url(), response);
  page.on("response", onResponse);
  network.on("Network.requestWillBeSent", ({ request }) =>
    requests.push(request),
  );
  network.on("Network.webSocketCreated", ({ url }) => sockets.push(url));
  network.on("Network.webSocketFrameSent", ({ response }) => {
    socketMessages.push(response.payloadData);
  });
  const onPageError = (error) => pageErrors.push(error.message);
  page.on("pageerror", onPageError);

  await network.send("Network.enable");
  try {
    await network.send("Network.setCacheDisabled", { cacheDisabled: true });
    await page.reload();
    await page
      .getByRole("heading", { name: "Open a tab that’s too hard for you." })
      .waitFor();
    await page.waitForLoadState("networkidle");
    const startupAssets = new Set(requests.map((request) => request.url));
    const startupSocketCount = sockets.length;
    const allowedAssets = new Set([
      ...startupAssets,
      new URL("favicon.svg", url).href,
      new URL("font/Bravura.woff2", url).href,
      new URL("soundfont/sonivox.sf2", url).href,
    ]);
    for (const asset of startupAssets) {
      const address = new URL(asset);
      if (address.pathname.endsWith("/alphaTab.mjs")) {
        allowedAssets.add(
          new URL("alphaTab.worker.mjs?worker_file&type=module", address).href,
        );
      }
    }
    const moduleUrl = await page
      .locator('script[type="module"][src]')
      .last()
      .evaluate((script) => script.src);
    const moduleResponse = responses.get(moduleUrl);
    if (!moduleResponse)
      throw new Error("The app entry response was not captured");
    const entrySource = await moduleResponse.text();
    for (const [file] of entrySource.matchAll(
      /\.\/alphaTab\.(?:worker|worklet)-[\w-]+\.js/g,
    )) {
      allowedAssets.add(new URL(file, moduleUrl).href);
    }
    page.off("response", onResponse);
    const input = page.getByLabel("Upload guitar tab", { exact: true });
    const title = page.getByRole("heading", {
      name: "Ornament Study",
      exact: true,
    });
    const score = page.getByLabel("Guitar score");
    const original = page.getByRole("button", {
      name: "Original",
      exact: true,
    });
    const arrangement = page.getByRole("button", {
      name: "Arrangement",
      exact: true,
    });
    const alert = page.getByRole("alert");
    const imports = [];
    const rejections = [];

    async function verifyScore(view) {
      await view.and(page.locator('[aria-pressed="true"]')).waitFor();
      await score.locator("svg").first().waitFor();
      await page.getByRole("button", { name: "Play", exact: true }).click();
      await page.getByRole("button", { name: "Pause", exact: true }).waitFor();
      await page.waitForFunction(() =>
        document.querySelector(".timer")?.textContent?.startsWith("0:01"),
      );
      const position = await page.getByLabel("Playback position").innerText();
      await page.getByRole("button", { name: "Stop", exact: true }).click();
      return position;
    }

    // These conversions drop the ornaments, which leaves a Beginner original.
    const beginner = ["gp3", "gp4", "gp5", "musicxml", "xml", "mxl"];
    for (const extension of [...beginner, "gpx", "gp"]) {
      const name = `ornament-study.${extension}`;
      await input.setInputFiles(`.generated/fixtures/${name}`);
      await page.getByText(name, { exact: true }).waitFor();
      await title.waitFor();
      await page
        .getByText("4 bars, 96 BPM, no capo", { exact: true })
        .waitFor();
      const originalPosition = await verifyScore(original);
      let arrangementPosition = null;
      if (beginner.includes(extension)) {
        await page.getByText(/already within the Beginner limits/).waitFor();
        if (await arrangement.isEnabled())
          throw new Error(`${name} offered a target for a Beginner score`);
      } else {
        await arrangement.click();
        arrangementPosition = await verifyScore(arrangement);
      }
      imports.push({ extension, originalPosition, arrangementPosition });
    }

    for (const [name, buffer, message] of [
      [
        "corrupt.gp",
        Buffer.from("Broken import matrix score"),
        /Could not read/,
      ],
      ["oversized.gp", Buffer.alloc(10 * 1024 * 1024 + 1), /under 10 MiB/],
      [
        "unsupported.txt",
        Buffer.from("Unsupported import matrix file"),
        /Choose a Guitar Pro or MusicXML/,
      ],
      ["empty.gp", Buffer.alloc(0), /file is empty/],
      ["pitch-only.musicxml", null, /No playable tablature/],
    ]) {
      await input.setInputFiles(
        buffer
          ? { name, mimeType: "application/octet-stream", buffer }
          : `.generated/fixtures/${name}`,
      );
      await alert.filter({ hasText: message }).waitFor();
      await page.getByText("ornament-study.gp", { exact: true }).waitFor();
      await title.waitFor();
      await arrangement.and(page.locator('[aria-pressed="true"]')).waitFor();
      await score.locator("svg").first().waitFor();
      rejections.push({ name, message: await alert.innerText() });
    }

    const scoreMarkers =
      /ornament(?:-|%20|\s)study|corrupt\.gp|oversized\.gp|unsupported\.txt|empty\.gp|pitch-only|score-partwise|broken import matrix/i;
    const unexpected = requests.filter((request) => {
      const address = new URL(request.url);
      return (
        address.origin !== url.origin ||
        !allowedAssets.has(request.url) ||
        request.method !== "GET" ||
        request.hasPostData ||
        scoreMarkers.test(JSON.stringify(request))
      );
    });
    const expectedSocket = new URL(url);
    expectedSocket.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    const unexpectedSocketCount = sockets.filter((socket, index) => {
      const address = new URL(socket);
      return (
        index >= startupSocketCount ||
        !startupAssets.has(new URL("/@vite/client", url).href) ||
        address.origin !== expectedSocket.origin ||
        address.pathname !== expectedSocket.pathname ||
        !/^\?token=[\w-]+$/.test(address.search)
      );
    }).length;
    const unexpectedFrames = socketMessages.filter(
      (message) => message !== '{"type":"ping"}',
    );
    if (unexpected.length || unexpectedSocketCount || unexpectedFrames.length) {
      throw new Error(
        `Unexpected import traffic: ${JSON.stringify({ unexpected, unexpectedSocketCount, unexpectedFrames })}`,
      );
    }

    // A missing soundfont disables playback and keeps the notation.
    await page.route("**/soundfont/**", (route) => route.abort());
    await page.reload();
    await input.setInputFiles(".generated/fixtures/ornament-study.gp");
    await alert.filter({ hasText: /could not be loaded/ }).waitFor();
    await score.locator("svg").first().waitFor();
    if (
      await page.getByRole("button", { name: "Play", exact: true }).isEnabled()
    )
      throw new Error("Playback was offered without a soundfont");
    await page.unroute("**/soundfont/**");
    if (pageErrors.length) throw new Error(pageErrors.join("\n"));

    return {
      imports,
      rejections,
      devToolsRequests: requests.length,
      requestPaths: [
        ...new Set(requests.map(({ url }) => new URL(url).pathname)),
      ],
      outgoingWebSocketFrames: socketMessages,
      scoreDataRequests: 0,
      missingSoundfontKeepsNotation: true,
    };
  } finally {
    page.off("response", onResponse);
    page.off("pageerror", onPageError);
    await network.detach();
  }
}
