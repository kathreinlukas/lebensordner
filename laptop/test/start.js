/* Startet die fertig gebaute App und prüft, dass die Oberfläche erscheint: node test/start.js <Programm> */
const { _electron } = require("playwright-core"), path = require("node:path");
(async () => {
  const app = await _electron.launch({ executablePath:path.resolve(process.argv[2]), args:process.platform==="linux" ? ["--no-sandbox"] : [] });
  const page = await app.firstWindow(); await page.waitForSelector("#gearBtn"); await page.click("#gearBtn");
  await page.getByRole("button", { name:"Zugangsdatei auswählen" }).waitFor();
  console.log("Gestartet, Version", await app.evaluate(({ app }) => app.getVersion())); await app.close();
})().catch(e => { console.error(e); process.exit(1); });
