# F1 import verification

All valid files in this matrix come from the original [Ornament Study](../packages/engine/fixtures/ornament-study.alphatex). The shared expectations are four bars, 96 BPM and playable tablature. Conversions can drop ornament or layout metadata.

## Generate the fixtures

From the repository root, run `pnpm fixture:gp`. This uses alphaTab to write `.generated/fixtures/ornament-study.gp`.

For the rest of the matrix, use a JDK 17 or later and the [portable TuxGuitar 1.6.6 release](https://github.com/helge17/tuxguitar/releases/tag/1.6.6). Unpack the release under `.generated/tools/tuxguitar/`. The converter uses the desktop release's `lib` and `share/plugins` JARs. For the Windows x86-64 ZIP, run the following in PowerShell from the repository root.

```powershell
$tux = (Resolve-Path '.generated/tools/tuxguitar/tuxguitar-1.6.6-windows-swt-x86_64').Path
java -cp "$tux/lib/*;$tux/share/plugins/*" packages/engine/scripts/DeriveImportFixtures.java
```

The generated files stay under `.generated/fixtures/` and are ignored by Git. The converter also writes `pitch-only.musicxml` by removing the string and fret assignments from the MusicXML export.

| Extension              | Fixture source                                                                                      |
| ---------------------- | --------------------------------------------------------------------------------------------------- |
| `.gp`                  | GP7 export from alphaTab                                                                            |
| `.gp3`, `.gp4`, `.gp5` | Separate TuxGuitar exports from the GP7 study                                                       |
| `.gpx`                 | The study's GPIF in an uncompressed GP6 (BCFS) container, cross-checked with TuxGuitar's GP6 reader |
| `.musicxml`, `.xml`    | TuxGuitar's uncompressed MusicXML with tuning and string/fret assignments                           |
| `.mxl`                 | The MusicXML in a ZIP with the MusicXML media type and manifest                                     |

## Run the browser matrix

Start `pnpm dev` and navigate to the printed URL in a local Chrome session launched by Playwright MCP from the repository root. Pass the contents of [verify-import-matrix.mjs](../apps/web/scripts/verify-import-matrix.mjs) as the `code` argument to MCP's browser run-code tool. The browser and MCP host need access to the dev server and the local fixture paths.

The script opens each format, checks that Original renders, and starts its player. The `.gp` and `.gpx` files keep the ornaments, so it checks Arrangement the same way. The other conversions drop them and grade as Beginner, so it checks that they offer no target. It replaces the last successful load with corrupt, oversized, unsupported, empty and pitch-only inputs and checks for an error and retention of the previous arrangement each time.

The script records requests through Chrome DevTools from page reload through the final rejected import. It then blocks the soundfont and checks for the error, disabled playback and intact notation. Inspect the returned request paths and WebSocket frames for score data. The same check can run against a production preview to capture traffic without the Vite development connection.
