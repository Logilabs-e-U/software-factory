#!/usr/bin/env bash
# Macht aus einem Entwurf (HTML-Datei) ein Bild für docs/concept/screens/.
#   bild.sh <entwurf.html[#zustand]> <ziel.png> [breite]
# Ausgabe: "BILD <pfad>", "FEHLER: …" oder "KEIN-BROWSER: …" (dann reicht die HTML-Datei).
set -euo pipefail
fail() { echo "FEHLER: $*"; exit 1; }
QUELLE="${1:-}"; ZIEL="${2:-}"; BREITE="${3:-1440}"
DATEI="${QUELLE%%#*}"; ANKER=""; [ "$DATEI" = "$QUELLE" ] || ANKER="${QUELLE#*#}"
[ -f "$DATEI" ] || fail "Entwurf nicht gefunden: $DATEI"
case "$DATEI" in *.html) ;; *) fail "Der Entwurf muss eine .html-Datei sein." ;; esac
case "$ZIEL" in *.png) ;; *) fail "Das Ziel muss auf .png enden." ;; esac
[[ "$ANKER" =~ ^[A-Za-z0-9_-]*$ ]] || fail "Zustand nur aus Buchstaben, Ziffern, - und _."
[[ "$BREITE" =~ ^[0-9]{3,4}$ ]] || fail "Breite in Pixeln, z. B. 1440 oder 375."
[ -d "$(dirname "$ZIEL")" ] || fail "Ordner fehlt: $(dirname "$ZIEL")"
command -v node >/dev/null || { echo "KEIN-BROWSER: Node fehlt."; exit 3; }
NODE_PATH="${NODE_PATH:-}:$(npm root -g 2>/dev/null || true):$PWD/node_modules"; export NODE_PATH
node -e '
const { pathToFileURL } = require("url"), path = require("path");
let chromium;
try { ({ chromium } = require("playwright")); } catch { console.log("KEIN-BROWSER: Playwright fehlt."); process.exit(3); }
(async () => {
  const [datei, anker, ziel, breite] = process.argv.slice(1);
  let browser;
  try { browser = await chromium.launch(); } catch { console.log("KEIN-BROWSER: Chromium startet nicht."); process.exit(3); }
  const fehler = [];
  const page = await browser.newPage({ viewport: { width: +breite, height: +breite < 600 ? 812 : 900 } });
  page.on("pageerror", (e) => fehler.push(e.message.split("\n")[0]));
  await page.goto(pathToFileURL(path.resolve(datei)).href + (anker ? "#" + anker : ""), { waitUntil: "load", timeout: 30000 });
  await page.waitForTimeout(400);
  // Ganze Seite, aber gedeckelt: sehr hohe Bilder kann niemand lesen
  // Das Fenster bleibt normal hoch, sonst wachsen Bereiche mit 100vh mit und füllen das ganze Bild
  const ganz = await page.evaluate(() => document.documentElement.scrollHeight);
  const hoehe = Math.min(ganz, 2400);
  await page.screenshot({ path: ziel, fullPage: true, clip: { x: 0, y: 0, width: +breite, height: hoehe } });
  const quer = await page.evaluate(() => {
    const zu = (e) => ["hidden", "clip"].includes(getComputedStyle(e).overflowX);
    return document.documentElement.scrollWidth > window.innerWidth + 1 && !zu(document.documentElement) && !zu(document.body);
  });
  await browser.close();
  console.log("BILD " + ziel);
  if (ganz > hoehe) console.log("HINWEIS: Bild bei " + hoehe + " px abgeschnitten, die Seite ist " + ganz + " px hoch.");
  if (quer) console.log("HINWEIS: Die Seite ist breiter als " + breite + " px (seitliches Scrollen).");
  for (const f of fehler.slice(0, 3)) console.log("HINWEIS: Skriptfehler im Entwurf: " + f);
})().catch((e) => { console.log("FEHLER: " + e.message.split("\n")[0]); process.exit(1); });
' "$DATEI" "$ANKER" "$ZIEL" "$BREITE"
