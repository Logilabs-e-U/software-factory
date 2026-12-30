// Software Factory – Runner
// Läuft dauerhaft auf dem Server. Holt GitHub Issues mit dem Label "factory",
// startet pro Issue einen Docker-Container mit Claude Code und hält Labels und Board aktuell.
// Er schreibt selbst nie Code. Das macht der Agent im Container.

import {
  appendFileSync, closeSync, constants, existsSync, fchownSync, fstatSync, mkdirSync, openSync, readFileSync, readSync,
  rmSync, statSync, writeFileSync, writeSync, chownSync,
} from "node:fs";
import { join } from "node:path";
import { createTaskSource, MARK, stageOf, type Comment, type Task, type TaskSource } from "./tasks.ts";

export type Config = {
  repos: string[];
  label: string;
  /** Wie viele Agent-Läufe gleichzeitig, über alle Phasen und Repos (Prüfung, Bau, Abnahme, Verbesserung) */
  maxParallel: number;
  model: string;
  /** Denkstufe für alle Agents: low, medium, high, xhigh oder max. Leer = Vorgabe von Claude Code für das Modell. */
  effort?: string;
  /** Aktuelle Dokumentation von Bibliotheken über context7 in den Bau-Läufen. Vorgabe: an. */
  context7?: boolean;
  workflow: string;
  pollSeconds: number;
  jobTimeoutMinutes: number;
  image: string;
  dataDir: string;
  containerMemory: string;
  /** Wie oft die Abnahme zurück in die Entwicklung geben darf. Danach entscheidet der Mensch. */
  maxReworks: number;
  /** GitHub-Nutzer, deren Kommentare die Factory als Antwort oder Änderungswunsch annimmt (zusätzlich zum eigenen Login) */
  allowedUsers?: string[];
  /** Erwarteter GitHub-Login der Factory (eigener Bot-Account). Läuft der Runner unter einem anderen Login, startet er nicht. */
  botLogin?: string;
  /**
   * Logins, unter denen die Factory früher gearbeitet hat (z. B. der eigene Account vor dem Wechsel auf einen Bot-Account).
   * Ihre Kommentare mit Marker zählen weiter als Kommentare der Factory, damit offene Aufgaben den Wechsel überstehen.
   */
  formerLogins?: string[];
  /** Zeitpunkt der Umstellung (ISO). Kommentare früherer Logins zählen nur bis dahin als Factory-Kommentare. */
  formerLoginsUntil?: string;
  /** Woher die Aufgaben kommen. Umgesetzt ist bisher nur "github" (Issues). */
  taskSource?: string;
  project?: { owner: string; number: number };
  /** Factory-Repo, in dem der Verbesserungs-Lauf Vorschläge als Pull Request öffnet */
  factoryRepo?: string;
  /** Verbesserungs-Lauf automatisch alle X Tage (zusätzlich zu `factory-improve`). Standard: aus */
  improve?: { everyDays?: number };
  /**
   * Repos mit Teststand: Bestandene Features führt die Factory selbst auf dem Branch `factory-teststand` zusammen und baut
   * dort weiter. In den Standard-Branch kommt alles nur über einen Pull Request, den der Mensch zusammenführt.
   */
  teststand?: string[];
  /** Vorschau pro PR mit Passwortschutz (Nutzer "factory"). Mit domain über HTTPS, sonst http://<host>:<4000+slot> */
  preview?: { host: string; domain?: string; password: string; max?: number; memory?: string };
};

type Issue = Task;
type Container = { name: string; repo: string; issue: number; phase: Phase; mode: string; trigger: string; running: boolean; startedAt: string; finishedAt: string; exitCode: number };
type Phase = "check" | "build" | "accept";
type Mode = "new" | "answer" | "change-request" | "retry" | "rework";

const CONFIG_PATH = process.env.FACTORY_CONFIG ?? "/etc/software-factory/config.json";
// Status eines Issues (Label factory:<status>) und die Spalte dazu auf dem Board
const STATUS: Record<string, { name: string; color: string; description: string }> = {
  new: { name: "Neu", color: "GRAY", description: "Angelegt, die Factory hat es noch nicht geprüft" },
  checking: { name: "In Prüfung", color: "BLUE", description: "Die Factory prüft Spec bzw. Bug-Beschreibung" },
  question: { name: "Rückfrage", color: "YELLOW", description: "Die Factory braucht eine Antwort von dir" },
  rejected: { name: "Abgelehnt", color: "RED", description: "So nicht baubar, die Spec muss überarbeitet werden" },
  approved: { name: "Freigegeben", color: "PURPLE", description: "Prüfung bestanden, wartet auf einen freien Platz" },
  working: { name: "In Arbeit", color: "ORANGE", description: "Architektur, Umsetzung, Tests" },
  accepting: { name: "Abnahme", color: "BLUE", description: "Ein unabhängiger Agent testet den Pull Request" },
  review: { name: "Review", color: "PINK", description: "PR und Vorschau sind bereit, du bist dran" },
  staged: { name: "Im Teststand", color: "GREEN", description: "Bestanden und im Teststand zusammengeführt, noch nicht im Hauptstand" },
  done: { name: "Fertig", color: "GREEN", description: "Gemergt" },
  failed: { name: "Fehlgeschlagen", color: "RED", description: "Technisch hängen geblieben, Kommentar startet neuen Versuch" },
};
const STEPS: Record<string, string> = { architecture: "Architektur", implementing: "Umsetzung", verifying: "Tests" };
// Alte Labels (vor dem neuen Status-Modell) → neue
const LEGACY: Record<string, string> = {
  queued: "new", triage: "checking", investigating: "working", implementing: "working",
  verifying: "working", pr: "review", waiting: "question",
};
let CONTAINER_UID = 1001; // Nutzer im Job-Image, wird beim Start aus dem Image gelesen
/** GitHub-Login, unter dem die Factory kommentiert. Nur Marker dieses Logins zählen als Factory-Zustand. */
let FACTORY_LOGIN = "";
export const setFactoryLogin = (login: string) => { FACTORY_LOGIN = login; };
let FORMER_LOGINS: string[] = [];
let FORMER_UNTIL = NaN;
/** Verträgt auch von Hand verbogene Config-Werte (null, String statt Liste). */
export const setFormerLogins = (logins?: unknown, until?: unknown) => {
  FORMER_LOGINS = (Array.isArray(logins) ? logins : []).filter((l): l is string => typeof l === "string").map((l) => l.toLowerCase());
  FORMER_UNTIL = typeof until === "string" ? Date.parse(until) : NaN;
};
const isFormerLogin = (c: Comment) =>
  FORMER_LOGINS.includes(loginOf(c).toLowerCase()) && (Number.isNaN(FORMER_UNTIL) || Date.parse(c.createdAt) <= FORMER_UNTIL);

function log(event: string, data: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ t: new Date().toISOString(), event, ...data }));
}

export function loadConfig(path = CONFIG_PATH): Config {
  const c = JSON.parse(readFileSync(path, "utf8"));
  return {
    label: "factory", maxParallel: 1, model: "opus", workflow: "starter-kit", pollSeconds: 60,
    jobTimeoutMinutes: 90, image: "software-factory-job:latest", dataDir: "/var/lib/software-factory",
    containerMemory: "3g", maxReworks: 2, ...c,
  };
}

async function run(cmd: string[], opts: { input?: string; env?: Record<string, string>; timeoutMs?: number } = {}): Promise<string> {
  const proc = Bun.spawn(cmd, {
    stdin: opts.input !== undefined ? new Blob([opts.input]) : "ignore",
    stdout: "pipe", stderr: "pipe",
    env: { ...process.env, ...opts.env },
  });
  // Kein Aufruf darf den Runner dauerhaft blockieren
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; proc.kill(); }, opts.timeoutMs ?? 5 * 60_000);
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited,
  ]).finally(() => clearTimeout(timer));
  if (timedOut) throw new Error(`${cmd.slice(0, 3).join(" ")}: Zeitlimit überschritten`);
  if (code !== 0) throw new Error(`${cmd.slice(0, 3).join(" ")}: ${err.trim() || out.trim()}`);
  return out;
}
const gh = (args: string[], input?: string) => run(["gh", ...args], { input });
/** Aufgabenquelle (Issues, Status, Kommentare). Alles andere an GitHub (PRs, Branches, Board) läuft weiter direkt über `gh`. */
let tasks: TaskSource = createTaskSource(undefined, gh);
export const setTaskSource = (source: TaskSource) => { tasks = source; };
/** GitHub-Token für die Job-Container: der Bot-Token aus secrets.env (GH_TOKEN), sonst der Login von `gh auth login`. */
const jobToken = async () => process.env.GH_TOKEN?.trim() || (await gh(["auth", "token"])).trim();
const docker = (args: string[], env?: Record<string, string>, timeoutMs?: number) => run(["docker", ...args], { env, timeoutMs });

// ---------- Dateien aus Job-Ordnern ----------
// Der Container kann in seinem Job-Ordner beliebige Dateien anlegen, auch Symlinks auf Dateien des Servers.
// Der Runner läuft als root: Er liest und schreibt dort deshalb nur normale Dateien und folgt keinen Links.

/** Liest eine normale Datei (keine Symlinks, keine Geräte oder Pipes). Bei großen Dateien das Ende. */
export function readJobFile(path: string, maxBytes = 1_000_000): string | null {
  let fd: number;
  try { fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); } catch { return null; }
  try {
    const st = fstatSync(fd);
    if (!st.isFile()) return null;
    const len = Math.min(st.size, maxBytes);
    const start = st.size - len;
    const buf = Buffer.alloc(len);
    let off = 0;
    while (off < len) {
      const n = readSync(fd, buf, off, len - off, start + off);
      if (n <= 0) break;
      off += n;
    }
    return buf.subarray(0, off).toString("utf8");
  } finally { closeSync(fd); }
}

/** Legt eine Datei neu an (ein vorhandener Link wird entfernt, nicht verfolgt) und übergibt sie dem Container-Nutzer. */
export function writeJobFile(path: string, content: string, uid = CONTAINER_UID, gid = uid) {
  rmSync(path, { force: true });
  const fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o644);
  try { writeSync(fd, content); fchownSync(fd, uid, gid); } finally { closeSync(fd); }
}

const readJobJson = (path: string, maxBytes = 200_000): any => {
  try { return JSON.parse(readJobFile(path, maxBytes) ?? ""); } catch { return null; }
};

/** Entfernt Zugangsdaten aus Texten, bevor sie öffentlich in GitHub landen. */
export function redact(text: string): string {
  return text
    .replace(/sk-ant-[A-Za-z0-9_-]+/g, "[Zugangsdaten entfernt]")
    .replace(/\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g, "[Zugangsdaten entfernt]")
    .replace(/\bctx7sk[-_][A-Za-z0-9_-]+/g, "[Zugangsdaten entfernt]")
    .replace(/(CONTEXT7_API_KEY|CLAUDE_CODE_OAUTH_TOKEN|ANTHROPIC_API_KEY|GH_TOKEN|GITHUB_TOKEN)=\S+/g, "$1=[entfernt]");
}

// ---------- Dauerhafter Zustand pro Issue (nur für den Runner) ----------

type IssueState = { lostRetries?: number; /** Mensch, der die Arbeit an dieser Aufgabe zuletzt ausgelöst hat */ trigger?: string;
  /** Vom Menschen freigegebener Commit des Standard-Branchs. Ersetzt nach einer erneuten Freigabe die Zeile „Freigabe:" der Aufgabe. */
  freigabe?: string;
  /** Commit, den die laufende Abnahme prüft, und der zuletzt bestandene. Nur genau der kommt in den Teststand. */
  abnahmeSha?: string; bestanden?: string;
  /** So viele Kommentare kannte die Abnahme beim Start. Was danach kam, hat sie nicht gesehen. */ abnahmeKommentare?: number;
  /** Fehlversuche beim Zusammenführen in den Teststand */ mergeFehler?: number;
  /** Wie oft die Factory schon wegen Konflikten mit dem Teststand nacharbeiten musste */ konflikte?: number;
  /** Vorgänger, der ohne Ergebnis geschlossen wurde. Der Mensch muss entscheiden, ob trotzdem gebaut wird. */ vorgaenger?: number;
  /** Vorgänger, auf die der Mensch verzichtet hat */ ohneVorgaenger?: number[];
  /** Fassung, zu der die Factory gerade um Freigabe bittet */ frage?: string };
const stateFile = (cfg: Config, repo: string, n: number) => join(cfg.dataDir, "state", `${repo.replace("/", "__")}__${n}.json`);
function getState(cfg: Config, repo: string, n: number): IssueState {
  try { return JSON.parse(readFileSync(stateFile(cfg, repo, n), "utf8")); } catch { return {}; }
}
function setState(cfg: Config, repo: string, n: number, s: IssueState) {
  mkdirSync(join(cfg.dataDir, "state"), { recursive: true });
  writeFileSync(stateFile(cfg, repo, n), JSON.stringify(s));
}

// ---------- GitHub ----------

const loginOf = (c: Comment) => c.author?.login ?? "";
/** Kommentar der Factory selbst: Marker zählen nur, wenn sie vom Login der Factory stammen. */
export const isFactoryComment = (c: Comment) =>
  !!FACTORY_LOGIN && (loginOf(c) === FACTORY_LOGIN || isFormerLogin(c)) && c.body.includes(MARK);
/** Darf diese Person der Factory antworten oder Änderungen wünschen? */
export const isTrusted = (cfg: Config, login: string) =>
  !!login && (login === FACTORY_LOGIN || (cfg.allowedUsers ?? []).some((u) => u.toLowerCase() === login.toLowerCase()));

/**
 * Darf ein Kommentar dieser Person einen Lauf auslösen (Antwort, Änderungswunsch, neuer Versuch)?
 * Mit eigenem Bot-Account (botLogin) zählt der Bot selbst nicht: Sein Token steckt in jedem Job-Container,
 * ein Agent könnte sich sonst seine Rückfrage selbst beantworten.
 */
export const canAnswer = (cfg: Config, login: string) =>
  isTrusted(cfg, login) && !(cfg.botLogin && login.toLowerCase() === cfg.botLogin.toLowerCase());

/** Letzter Kommentar der Factory: Status und Phase aus dem Marker. */
export function lastFactoryMarker(issue: Issue): { status: string; phase?: Phase } | null {
  for (let i = issue.comments.length - 1; i >= 0; i--) {
    if (!isFactoryComment(issue.comments[i])) continue;
    const m = issue.comments[i].body.match(/<!-- software-factory:(\w+)(?::(\w+))? -->/);
    if (m) return { status: m[1], phase: m[2] as Phase | undefined };
  }
  return null;
}

/** Wie oft die Abnahme seit der letzten Freigabe bzw. dem letzten Review zurückgegeben hat. */
export function reworksSinceApproval(issue: Issue): number {
  let n = 0;
  for (const c of issue.comments.filter(isFactoryComment)) {
    if (c.body.includes(`${MARK}approved:`) || c.body.includes(`${MARK}review:`)) n = 0;
    else if (c.body.includes(`${MARK}rework:`)) n++;
  }
  return n;
}

/** Kommentare berechtigter Menschen nach dem letzten Kommentar der Factory. */
export function humanCommentsSinceFactory(cfg: Config, issue: Issue): Comment[] {
  let last = -1;
  issue.comments.forEach((c, i) => { if (isFactoryComment(c)) last = i; });
  return issue.comments.slice(last + 1).filter((c) => !c.body.includes(MARK) && canAnswer(cfg, loginOf(c)));
}

/** `gh pr list --head` findet auch Pull Requests aus fremden Kopien (Forks) mit demselben Branch-Namen. Die zählen nie. */
const eigene = <T>(prs: T[]): T[] => prs.filter((p) => !(p as any).isCrossRepository);

async function findPr(repo: string, n: number, state: "open" | "merged" | "all") {
  const prs = JSON.parse(await gh(["pr", "list", "-R", repo, "--head", `factory/${n}`, "--state", state, "--json", "number,url,state,isCrossRepository"]));
  return eigene(prs)[0] as { number: number; url: string; state: string } | undefined;
}

// ---------- Freigegebene Fassung von Spec und Entwürfen ----------
// /factory:to-factory schreibt „Freigabe: <commit>" in die Aufgabe. Ändert sich danach etwas an der Spec oder an den
// Entwürfen, auf die sie verweist, baut die Factory nicht stillschweigend die neue Fassung, sondern fragt nach.
// Aufgaben ohne diese Zeile (Bugs, ältere Übergaben) laufen wie bisher.

/** Freigegebener Commit laut Aufgabe bzw. späterer Freigabe. */
export function freigabeOf(issue: Issue, state: IssueState): string | null {
  return state.freigabe ?? issue.body.match(/^Freigabe:\s*`?([0-9a-f]{40})\b/m)?.[1] ?? null;
}

/** Pfad der Spec: letzte Zeile „Spec: …" aus der Aufgabe oder der Antwort eines berechtigten Menschen. */
export function specPathOf(cfg: Config, issue: Issue): string | null {
  const texts = [issue.body, ...issue.comments.filter((c) => !c.body.includes(MARK) && canAnswer(cfg, loginOf(c))).map((c) => c.body)];
  const paths = texts.flatMap((t) => [...t.matchAll(/^Spec:\s*`?(features\/[^\s\/`]+\/spec\.md)(?![\w.-])/gm)].map((m) => m[1]));
  return paths[paths.length - 1] ?? null;
}

/**
 * Ist die ganze Antwort ein klares Ja? Nur kurze, eindeutige Antworten zählen, bei allem anderen fragt die Factory erneut.
 * Bewusst keine Suche nach Stichwörtern: „halte dich an die Spec, die ich freigegeben habe" meint das Gegenteil.
 */
export const istJa = (text: string) => !text.includes("?") &&
  /^(ja|ok|okay|passt|freigegeben)( (ja|ok|okay|passt|so|bitte|danke|gerne|bauen|freigegeben))*$|^(ja )?(freigabe )?(die )?neue fassung (gilt|freigegeben)$/
    .test(text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim());

const notFound = (e: unknown) => /HTTP (404|422)|Not Found/i.test(String(e));
async function branchSha(repo: string, branch: string): Promise<string | null> {
  try { return (await gh(["api", `repos/${repo}/git/ref/heads/${branch}`, "--jq", ".object.sha"])).trim() || null; }
  catch (e) { if (notFound(e)) return null; throw e; }
}
const defaultBranch = async (repo: string) => (await gh(["api", `repos/${repo}`, "--jq", ".default_branch"])).trim();

/** Inhalts-Hash einer Datei in einem Commit, null = gibt es dort nicht. Pfadweise, damit die Größe des Repos egal ist. */
async function fileSha(repo: string, path: string, ref: string): Promise<string | null> {
  try { return (await gh(["api", `repos/${repo}/contents/${encodeURI(path)}?ref=${ref}`, "--jq", ".sha"])).trim() || null; }
  catch (e) { if (notFound(e)) return null; throw e; }
}

/** Welche Teile des Vertrags (Spec, genannte Entwürfe) unterscheiden sich zwischen Freigabe und `ref`? */
async function abweichungen(repo: string, spec: string, freigabe: string, ref: string): Promise<string[]> {
  const [alt, neu] = await Promise.all([fileSha(repo, spec, freigabe), fileSha(repo, spec, ref)]);
  if (!alt) return [`\`${spec}\` gibt es in der freigegebenen Fassung nicht. Wurde der Ordner umbenannt, antworte mit einer Zeile „Spec: features/<ordner>/spec.md“`];
  if (!neu) return [`\`${spec}\` gibt es nicht mehr. Wurde der Ordner umbenannt, schreib hier eine Zeile „Spec: features/<ordner>/spec.md“`];
  if (alt !== neu) return [spec];
  // Spec gleich, also auch ihre Verweise. decisions.md und flows.md wachsen mit jedem Feature und zählen deshalb nicht.
  const text = Buffer.from(JSON.parse(await gh(["api", `repos/${repo}/git/blobs/${alt}`])).content, "base64").toString("utf8");
  const screens = [...new Set(text.match(/docs\/concept\/screens\/[A-Za-z0-9_.\/-]+\.(?:png|html)/g) ?? [])];
  const gleich = await Promise.all(screens.map(async (f) => (await fileSha(repo, f, freigabe)) === (await fileSha(repo, f, ref))));
  return screens.filter((_, i) => !gleich[i]);
}

/**
 * Vor Prüfung und Bau: Entspricht der Standard-Branch noch der Freigabe?
 * Eine neue Fassung gilt nur auf einem Weg: Die Factory zeigt den Unterschied, der Mensch antwortet darauf mit „ja".
 * Gibt true zurück, wenn der Lauf starten darf.
 */
async function freigabeGilt(cfg: Config, repo: string, issue: Issue): Promise<boolean> {
  const state = getState(cfg, repo, issue.number);
  let freigabe = freigabeOf(issue, state);
  if (!freigabe) return true;
  const antworten = humanCommentsSinceFactory(cfg, issue);
  if (state.frage && antworten.length > 0 && istJa(antworten[antworten.length - 1].body)) {
    freigabe = state.frage;
    setState(cfg, repo, issue.number, { ...state, freigabe, frage: undefined });
    log("approval:renewed", { repo, issue: issue.number, sha: freigabe });
  }
  // Läuft die Arbeit ohne neue Anweisung weiter (Rückgabe, verlorener Job), hat der Branch seine Fassung schon. checkBuild prüft sie.
  const branch = await branchSha(repo, `factory/${issue.number}`);
  if (branch && antworten.length === 0) return true;

  const head = await branchSha(repo, await defaultBranch(repo));
  if (!head) throw new Error("Standard-Branch nicht gefunden");
  const spec = specPathOf(cfg, issue);
  if (!spec || !(await fileSha(repo, spec, head))) {
    // Ohne auffindbare Spec gibt es nichts freizugeben, deshalb kein ja/nein
    await tasks.postComment(repo, issue.number, `question:${branch ? "build" : "check"}`,
      `### ❓ Die Spec ist nicht auffindbar\n\n${spec ? `\`${spec}\` gibt es auf dem Standard-Branch nicht (mehr).` : "In der Aufgabe fehlt eine lesbare Zeile mit dem Pfad der Spec."}\n\n` +
      `**Schreib hier als eigene Zeile, wo sie liegt:** \`Spec: features/<ordner>/spec.md\` (Ordner ohne Leerzeichen)\n\n_Bis dahin baut die Factory nichts._`);
    await tasks.setStage(repo, issue, "question");
    await syncBoard(cfg, issue.url, "question");
    return false;
  }
  const anders = await abweichungen(repo, spec, freigabe, head);
  const jetzt = getState(cfg, repo, issue.number);
  if (anders.length === 0) {
    if (jetzt.frage) setState(cfg, repo, issue.number, { ...jetzt, frage: undefined }); // Alte Fassung ist wiederhergestellt
    return true;
  }

  // Erst fragen, dann das Label: Scheitert der Kommentar, versucht es der nächste Durchlauf noch einmal
  const schonGefragt = jetzt.frage === head && antworten.length === 0 && lastFactoryMarker(issue)?.status === "question";
  if (!schonGefragt) await tasks.postComment(repo, issue.number, `question:${branch ? "build" : "check"}`,
    `### ❓ Spec oder Entwurf wurden nach der Freigabe geändert\n\n` +
    `Betroffen:\n${anders.map((f) => `- ${f.includes(" ") ? f : `\`${f}\``}`).join("\n")}\n\n` +
    `[Unterschied ansehen](https://github.com/${repo}/compare/${freigabe}...${head})\n\n` +
    `**Soll die Factory die neue Fassung bauen?**\n\n- **Ja:** antworte hier nur mit \`ja\`.\n- **Nein:** stell die alte Fassung auf dem Standard-Branch wieder her und schreib danach hier einen kurzen Kommentar.\n\n` +
    `_Bis dahin baut die Factory nichts. Deine bisherigen Hinweise an dieser Aufgabe bleiben gültig._`);
  setState(cfg, repo, issue.number, { ...jetzt, frage: head });
  await tasks.setStage(repo, issue, "question");
  await syncBoard(cfg, issue.url, "question");
  log("approval:changed", { repo, issue: issue.number, files: anders });
  return false;
}

// ---------- Reihenfolge und Teststand ----------
// „Nach: #12" in einer Aufgabe heißt: erst beginnen, wenn #12 zusammengeführt ist (in den Teststand oder den Standard-Branch).

export const TESTSTAND = "factory-teststand";
const mitTeststand = (cfg: Config, repo: string) => (Array.isArray(cfg.teststand) ? cfg.teststand : []).some((r) => r.toLowerCase() === repo.toLowerCase());
export const vorgaengerVon = (issue: Issue) =>
  [...issue.body.matchAll(/^Nach:\s*(#\d+(?:\s*,\s*#\d+)*)\s*$/gm)].flatMap((m) => m[1].match(/\d+/g)!.map(Number)).filter((n) => n !== issue.number);

/** Nachricht an den Menschen (Slack-Webhook oder ntfy), wenn die Factory auf ihn wartet. Adresse: MELDUNG_URL in secrets.env. */
export async function melde(repo: string, was: string, titel: string, link: string) {
  const url = process.env.MELDUNG_URL?.trim();
  if (!url) return;
  const text = `Software Factory: ${was}\n${repo}: ${titel}\n${link}`;
  try {
    const slack = /^https:\/\/hooks\.slack\.com\//.test(url);
    const antwort = await fetch(url, { method: "POST", body: slack ? JSON.stringify({ text }) : text,
      headers: slack ? { "content-type": "application/json" } : {}, signal: AbortSignal.timeout(10_000) });
    if (!antwort.ok) log("notify:error", { status: antwort.status });
  } catch (e) { log("notify:error", { error: (e as Error)?.name ?? "Fehler" }); } // Die Adresse ist geheim und gehört nicht ins Log
}
const MELDEN: Record<string, string> = {
  question: "Rückfrage, bitte antworten", rejected: "Spec abgelehnt, bitte überarbeiten",
  failed: "Lauf gescheitert, ein Kommentar startet neu", review: "Pull Request wartet auf dich",
};

/** Darf eine neue Aufgabe beginnen? Fragt nach, wenn ein Vorgänger ohne Ergebnis geschlossen wurde. */
async function anDerReihe(cfg: Config, repo: string, issue: Issue, issues: Issue[], current: string): Promise<boolean> {
  let state = getState(cfg, repo, issue.number);
  if (current === "question") {
    if (!state.vorgaenger) return true;
    const antworten = humanCommentsSinceFactory(cfg, issue);
    if (istJa(antworten[antworten.length - 1]?.body ?? "")) {
      // Das Ja gilt nur für diesen einen Vorgänger. Auf die übrigen wartet die Aufgabe weiter.
      await tasks.setStage(repo, issue, "new");
      state = { ...state, ohneVorgaenger: [...(state.ohneVorgaenger ?? []), state.vorgaenger], vorgaenger: undefined };
      setState(cfg, repo, issue.number, state);
    }
  }
  for (const n of vorgaengerVon(issue).filter((n) => !state.ohneVorgaenger?.includes(n))) {
    const offen = issues.find((i) => i.number === n);
    if (offen && stageOf(offen) === "done") continue; // im Hauptstand, GitHub hat die Aufgabe nur nicht geschlossen
    // Ohne Teststand baut die Aufgabe auf dem Standard-Branch auf, dort fehlt ein Vorgänger aus dem Teststand noch
    if (offen && !(stageOf(offen) === "staged" && mitTeststand(cfg, repo))) return false;
    if (offen) continue;
    // Geschlossen: Entscheidend ist, wo der Code wirklich steckt
    const gemergt = await pulls(repo, `factory/${n}`, "merged");
    if (gemergt.some((p) => p.baseRefName !== TESTSTAND)) continue;
    if (gemergt[0]) {
      if (await imHauptstand(repo, await defaultBranch(repo), gemergt[0])) continue;
      if (await enthaelt(repo, TESTSTAND, gemergt[0].headRefOid)) { if (mitTeststand(cfg, repo)) continue; return false; }
    }
    await tasks.postComment(repo, issue.number, "question:check",
      `### ❓ Der Vorgänger #${n} wurde ohne Ergebnis geschlossen\n\nDiese Aufgabe sollte erst danach beginnen.\n\n` +
      `**Soll die Factory sie trotzdem bauen?**\n\n- **Ja:** antworte hier nur mit \`ja\`.\n- **Nein:** schließ diese Aufgabe.`);
    setState(cfg, repo, issue.number, { ...state, vorgaenger: n });
    await tasks.setStage(repo, issue, "question");
    await syncBoard(cfg, issue.url, "question");
    await melde(repo, MELDEN.question, issue.title, issue.url);
    return false;
  }
  return true;
}

/** Teststand anlegen bzw. mit dem Standard-Branch auffrischen. true = Konflikt, den der nächste Bau lösen muss. */
async function teststandAuffrischen(repo: string): Promise<boolean> {
  const standard = await defaultBranch(repo);
  if (!(await branchSha(repo, TESTSTAND))) {
    const sha = await branchSha(repo, standard);
    if (!sha) throw new Error("Standard-Branch nicht gefunden");
    await gh(["api", "-X", "POST", `repos/${repo}/git/refs`, "-f", `ref=refs/heads/${TESTSTAND}`, "-f", `sha=${sha}`]);
    log("teststand:created", { repo, sha });
    return false;
  }
  try { await gh(["api", "-X", "POST", `repos/${repo}/merges`, "-f", `base=${TESTSTAND}`, "-f", `head=${standard}`]); return false; }
  catch (e) { if (/HTTP 409|Merge conflict/i.test(String(e))) return true; throw e; }
}

const labelBereit = new Set<string>();
/** Projekte, die vor dem Teststand angebunden wurden, haben das Label noch nicht. */
async function stagedLabel(repo: string) {
  if (labelBereit.has(repo)) return;
  await gh(["label", "create", "factory:staged", "-R", repo, "--color", "0E8A16", "--description", "Factory: bestanden, im Teststand", "--force"]);
  labelBereit.add(repo);
}

/** Fehler, die beim nächsten Versuch nicht von selbst weg sind (Rechte, Branch-Schutz), im Unterschied zu Aussetzern von GitHub */
const dauerhaft = (e: unknown) => /HTTP (403|404|405|409|422)/.test(String(e)) && !/rate limit|abuse/i.test(String(e));
const auffrischFehler = new Map<string, number>();
const kurz = (e: unknown) => redact(String(e)).replace(/\s+/g, " ").slice(0, 300);

type Pull = { number: number; url: string; title: string; body: string; baseRefName: string; headRefOid: string; mergeable: string; mergedAt: string | null };
const pulls = async (repo: string, head: string, state: "open" | "merged"): Promise<Pull[]> =>
  eigene(JSON.parse(await gh(["pr", "list", "-R", repo, "--head", head, "--state", state, "--json", "number,url,title,body,baseRefName,headRefOid,mergeable,mergedAt,isCrossRepository"])));

/** Steckt der Commit in diesem Branch? Gibt es Branch oder Commit nicht (mehr), dann nein. */
async function enthaelt(repo: string, branch: string, sha: string): Promise<boolean> {
  try { return Number((await gh(["api", `repos/${repo}/compare/${branch}...${sha}`, "--jq", ".ahead_by"])).trim()) === 0; }
  catch (e) { if (/HTTP 404/.test(String(e))) return false; throw e; }
}
/** Ist ein in den Teststand zusammengeführtes Feature im Hauptstand? Ja, wenn der Teststand danach übernommen wurde (auch mit „Squash“). */
async function imHauptstand(repo: string, standard: string, feature: Pull): Promise<boolean> {
  const seit = Date.parse(feature.mergedAt ?? "") || Infinity;
  if ((await pulls(repo, TESTSTAND, "merged")).some((p) => p.baseRefName === standard && Date.parse(p.mergedAt ?? "") >= seit)) return true;
  return enthaelt(repo, standard, feature.headRefOid);
}

/** Bestandenes Feature in den Teststand übernehmen. Nur der geprüfte Commit, nur ohne offene Wünsche des Menschen. */
async function inDenTeststand(cfg: Config, repo: string, issue: Issue) {
  const state = getState(cfg, repo, issue.number);
  if (!state.bestanden || humanCommentsSinceFactory(cfg, issue).length > 0) return;
  const pr = (await pulls(repo, `factory/${issue.number}`, "open"))[0];
  if (!pr) return;
  if (pr.baseRefName !== TESTSTAND) { // GitHub hat das Ziel umgestellt, weil der Teststand-Branch gelöscht wurde: führt der Mensch zusammen
    setState(cfg, repo, issue.number, { ...state, bestanden: undefined });
    await melde(repo, MELDEN.review, issue.title, pr.url);
    return;
  }
  /** Zurück in den Bau. Erst Kommentar, dann Status, dann Zustand: Bricht es dazwischen ab, macht der nächste Durchlauf weiter. */
  const nacharbeiten = async (text: string, extra: Partial<IssueState> = {}) => {
    if (lastFactoryMarker(issue)?.status !== "rework") {
      await tasks.postComment(repo, issue.number, "rework:accept", text);
      // Der Bau startet noch in diesem Durchlauf und muss den Auftrag schon kennen
      issue.comments.push({ author: { login: FACTORY_LOGIN }, body: `${MARK}rework:accept -->\n${text}`, createdAt: new Date().toISOString() });
    }
    await tasks.setStage(repo, issue, "working");
    setState(cfg, repo, issue.number, { ...state, bestanden: undefined, ...extra });
    await syncBoard(cfg, issue.url, "working");
  };
  const uebersehen = issue.comments.slice(state.abnahmeKommentare ?? issue.comments.length)
    .filter((c) => !c.body.includes(MARK) && !isFactoryComment(c) && canAnswer(cfg, loginOf(c)));
  if (uebersehen.length > 0) {
    await nacharbeiten(`### 🔁 Dein Kommentar kam während der Abnahme\n\nDeshalb geht das Feature noch nicht in den Teststand.\n\n**Zu tun:** Diesen Wunsch umsetzen und neu prüfen:\n\n` +
      uebersehen.map((c) => c.body.slice(0, 3000).split("\n").map((z) => `> ${z}`).join("\n")).join("\n\n"));
    return;
  }
  if (pr.headRefOid !== state.bestanden) {
    setState(cfg, repo, issue.number, { ...state, bestanden: undefined });
    await tasks.postComment(repo, issue.number, "review:accept", `### ⚠️ Nach der Abnahme kam noch ein Commit dazu\n\nDer Stand ist nicht mehr der geprüfte, deshalb übernimmt ihn die Factory nicht selbst. Schau ihn dir an: ${pr.url}`);
    await melde(repo, MELDEN.review, issue.title, pr.url);
    return;
  }
  if (pr.mergeable === "CONFLICTING") {
    const konflikte = (state.konflikte ?? 0) + 1;
    if (konflikte > 2) {
      setState(cfg, repo, issue.number, { ...state, bestanden: undefined });
      await tasks.postComment(repo, issue.number, "review:accept", `### ⚠️ Wiederholt Konflikte mit dem Teststand\n\nDie Factory versucht es nicht noch einmal von selbst. Ein Kommentar hier startet einen neuen Versuch.`);
      await melde(repo, MELDEN.review, issue.title, pr.url);
      return;
    }
    await nacharbeiten(
      `### 🔁 Konflikt mit dem Teststand\n\nDie Abnahme ist bestanden, aber inzwischen ist im Teststand etwas dazugekommen, das dieselben Stellen ändert.\n\n` +
      `**Zu tun:** \`git fetch\`, \`git merge origin/${TESTSTAND}\`, Konflikte so lösen, dass beide Features funktionieren, Checks laufen lassen, pushen. Sonst nichts ändern.`, { konflikte });
    log("teststand:conflict", { repo, issue: issue.number });
    return;
  }
  if (pr.mergeable !== "MERGEABLE") return; // GitHub rechnet noch
  try { await gh(["api", "-X", "PUT", `repos/${repo}/pulls/${pr.number}/merge`, "-f", "merge_method=merge", "-f", `sha=${state.bestanden}`]); }
  catch (e) {
    const mergeFehler = (state.mergeFehler ?? 0) + 1;
    if (!dauerhaft(e) || mergeFehler < 3) { setState(cfg, repo, issue.number, { ...state, mergeFehler: dauerhaft(e) ? mergeFehler : state.mergeFehler }); throw e; }
    await tasks.postComment(repo, issue.number, "review:accept", `### ⚠️ Die Factory darf nicht in den Teststand zusammenführen\n\nDie Abnahme ist bestanden, aber GitHub lehnt das Zusammenführen ab. Meist ist der Branch \`${TESTSTAND}\` geschützt oder „Merge commits“ sind im Repo ausgeschaltet.\n\nFühr den Pull Request selbst zusammen, dann geht es weiter: ${pr.url}\n\n_Meldung: ${kurz(e)}_`);
    setState(cfg, repo, issue.number, { ...state, bestanden: undefined, mergeFehler: undefined });
    await melde(repo, MELDEN.review, issue.title, pr.url);
    return;
  }
  log("teststand:merged", { repo, issue: issue.number, sha: state.bestanden });
}

/** Hält den Pull Request „Teststand → Standard-Branch" aktuell und schließt Aufgaben ab, die im Standard-Branch angekommen sind. */
async function teststandAbgleichen(cfg: Config, repo: string, issues: Issue[]) {
  const geschlossen = await tasks.listClosedInStage(repo, "staged");
  const offen = issues.filter((i) => stageOf(i) === "staged");
  if (offen.length + geschlossen.length === 0) return;
  const standard = await defaultBranch(repo);
  // -1: Den Branch gibt es nicht (mehr)
  const voraus = Number((await gh(["api", `repos/${repo}/compare/${standard}...${TESTSTAND}`, "--jq", ".ahead_by"]).catch((e) => { if (/HTTP 404/.test(String(e))) return "-1"; throw e; })).trim());
  const staged: Issue[] = [];
  for (const issue of [...geschlossen, ...offen]) {
    const zu = geschlossen.includes(issue);
    const feature = (await pulls(repo, `factory/${issue.number}`, "merged"))[0];
    if (feature && (await imHauptstand(repo, standard, feature))) {
      if (!zu) await gh(["issue", "close", String(issue.number), "-R", repo]);
      await fertig(cfg, repo, issue);
      continue;
    }
    if (voraus <= 0) { // Teststand gelöscht oder zurückgesetzt, ohne ihn zu übernehmen: Der Code ist weder dort noch im Hauptstand
      if (!zu) {
        await tasks.postComment(repo, issue.number, "failed:build", `### ⚠️ Das Feature ist nicht mehr im Teststand\n\nDer Branch \`${TESTSTAND}\` wurde gelöscht oder zurückgesetzt, bevor er in den Hauptstand übernommen wurde.\n\n_Schreib hier einen Kommentar, dann bringt die Factory das Feature mit einem neuen Pull Request wieder hinein. Brauchst du es nicht mehr, schließ die Aufgabe._`);
        await melde(repo, MELDEN.failed, issue.title, issue.url);
      }
      await tasks.setStage(repo, issue, "failed");
      await syncBoard(cfg, issue.url, "failed");
      continue;
    }
    if (zu) {
      await gh(["issue", "reopen", String(issue.number), "-R", repo]);
      await tasks.postComment(repo, issue.number, "staged:accept", `### Noch im Teststand\n\nDas Feature steckt noch im Teststand und käme mit der nächsten Übernahme in den Hauptstand. Deshalb bleibt die Aufgabe offen. Soll es wieder heraus, leg dafür eine neue Aufgabe mit \`/factory:bug\` an.`);
    } else if (humanCommentsSinceFactory(cfg, issue).length > 0) {
      await tasks.postComment(repo, issue.number, "staged:accept", `Dieses Feature ist schon im Teststand. Melde Fehler oder Änderungen bitte als neue Aufgabe mit \`/factory:bug\`, die Factory baut sie auf dem Teststand.`);
    }
    staged.push(issue);
  }
  if (staged.length === 0) return;
  staged.sort((a, b) => a.number - b.number);
  const liste = staged.map((i) => `- Closes #${i.number}: ${i.title}`).join("\n");
  const text = `${MARK}teststand -->\n## Teststand übernehmen\n\nDiese Aufgaben sind einzeln abgenommen und im Teststand zusammengeführt:\n\n${liste}\n\n` +
    `Probier sie zusammen in der Vorschau aus. Führst du diesen Pull Request zusammen, sind sie im Hauptstand. **Bitte normal zusammenführen („Create a merge commit“), nicht mit „Squash“.**\n\n_Die Factory hält diese Liste aktuell und führt diesen Pull Request nie selbst zusammen._`;
  const titel = `Teststand übernehmen: ${staged.length} ${staged.length === 1 ? "Aufgabe" : "Aufgaben"}`;
  const pr = (await pulls(repo, TESTSTAND, "open")).find((p) => p.baseRefName === standard);
  if (!pr) {
    const url = (await gh(["pr", "create", "-R", repo, "--head", TESTSTAND, "--base", standard, "--title", titel, "--body-file", "-"], text)).trim();
    log("teststand:pr", { repo, url });
    await melde(repo, "Teststand bereit zum Ausprobieren", titel, url);
  } else if (!String(pr.body).replace(/\r/g, "").includes(liste + "\n")) {
    await gh(["pr", "edit", String(pr.number), "-R", repo, "--title", titel, "--body-file", "-"], text);
  }
}

/** Aufgabe ist im Standard-Branch: Status setzen und alles dazu aufräumen. */
async function fertig(cfg: Config, repo: string, issue: Issue) {
  await tasks.setStage(repo, issue, "done");
  await syncBoard(cfg, issue.url, "done");
  aufraeumen(cfg, repo, issue.number);
  rmSync(stateFile(cfg, repo, issue.number), { force: true });
  log("job:done", { repo, issue: issue.number });
}
function aufraeumen(cfg: Config, repo: string, n: number) {
  rmSync(jobDir(cfg, repo, n), { recursive: true, force: true });
  rmSync(scenarioDir(cfg, repo, n), { recursive: true, force: true });
}

// ---------- Board (GitHub Projects, optional) ----------
// Spalten = Standardfeld "Status" des Boards. Zusatzfeld "Schritt" zeigt bei "In Arbeit" den genauen Schritt.

type BoardField = { id: string; options: Record<string, string> };
let board: { id: string; status: BoardField; step: BoardField } | null = null;
const boardItems = new Map<string, { itemId: string; key?: string }>();

async function fieldList(owner: string, number: number) {
  return JSON.parse(await gh(["project", "field-list", String(number), "--owner", owner, "--format", "json"])).fields as any[];
}
const toField = (f: any): BoardField => ({ id: f.id, options: Object.fromEntries((f.options ?? []).map((o: any) => [o.name, o.id])) });

async function initBoard(cfg: Config) {
  if (!cfg.project) return;
  const { owner, number } = cfg.project;
  try {
    const project = JSON.parse(await gh(["project", "view", String(number), "--owner", owner, "--format", "json"]));
    let fields = await fieldList(owner, number);

    // Spalten im Standardfeld "Status" einrichten (ersetzt Todo / In Progress / Done)
    const status = fields.find((f) => f.name === "Status");
    const have = new Set((status?.options ?? []).map((o: any) => o.name));
    if (status && Object.values(STATUS).some((s) => !have.has(s.name))) {
      const options = Object.values(STATUS).map((s) => `{name: ${JSON.stringify(s.name)}, color: ${s.color}, description: ${JSON.stringify(s.description)}}`).join(", ");
      await gh(["api", "graphql", "-f", `query=mutation { updateProjectV2Field(input: {fieldId: "${status.id}", singleSelectOptions: [${options}]}) { clientMutationId } }`]);
      log("board:columns", { columns: Object.values(STATUS).map((s) => s.name) });
    }
    if (!fields.find((f) => f.name === "Schritt")) {
      await gh(["project", "field-create", String(number), "--owner", owner, "--name", "Schritt",
        "--data-type", "SINGLE_SELECT", "--single-select-options", Object.values(STEPS).join(",")]);
    }
    // Altes Zusatzfeld aus der ersten Version entfernen
    const legacy = fields.find((f) => f.name === "Factory");
    if (legacy) await gh(["project", "field-delete", "--id", legacy.id]);

    fields = await fieldList(owner, number);
    board = { id: project.id, status: toField(fields.find((f) => f.name === "Status")), step: toField(fields.find((f) => f.name === "Schritt")) };
    log("board:ready", { project: project.title });
  } catch (e) {
    log("board:error", { error: String(e) });
  }
}

async function syncBoard(cfg: Config, url: string, status: string, step?: string) {
  if (!board || !cfg.project) return;
  const optionId = board.status.options[STATUS[status]?.name];
  if (!optionId) return;
  const key = `${status}:${step ?? ""}`;
  let entry = boardItems.get(url);
  if (entry?.key === key) return;
  try {
    if (!entry) {
      const item = JSON.parse(await gh(["project", "item-add", String(cfg.project.number), "--owner", cfg.project.owner, "--url", url, "--format", "json"]));
      entry = { itemId: item.id };
      boardItems.set(url, entry);
    }
    await gh(["project", "item-edit", "--id", entry.itemId, "--project-id", board.id, "--field-id", board.status.id, "--single-select-option-id", optionId]);
    const stepId = status === "working" && step ? board.step.options[STEPS[step]] : undefined;
    if (stepId) await gh(["project", "item-edit", "--id", entry.itemId, "--project-id", board.id, "--field-id", board.step.id, "--single-select-option-id", stepId]);
    else await gh(["project", "item-edit", "--id", entry.itemId, "--project-id", board.id, "--field-id", board.step.id, "--clear"]);
    entry.key = key;
  } catch (e) {
    log("board:sync-error", { url, error: String(e) });
  }
}

// ---------- Jobs ----------

const containerName = (repo: string, n: number) => `sf-${repo.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}-${n}`;
const jobDir = (cfg: Config, repo: string, n: number) => join(cfg.dataDir, "jobs", `${repo.replace("/", "__")}__${n}`);
const scenarioDir = (cfg: Config, repo: string, n: number) => join(cfg.dataDir, "scenarios", `${repo.replace("/", "__")}__${n}`);
const agentLimits = (cfg: Config) => ["--memory", cfg.containerMemory, "--memory-swap", cfg.containerMemory, "--pids-limit", "4096", "--shm-size", "1g"];

async function listContainers(): Promise<Container[]> {
  const names = (await docker(["ps", "-a", "--filter", "label=software-factory=1", "--format", "{{.Names}}"])).split("\n").filter(Boolean);
  const result: Container[] = [];
  for (const name of names) {
    const info = JSON.parse(await docker(["inspect", name]))[0];
    result.push({
      name, repo: info.Config.Labels["sf.repo"], issue: Number(info.Config.Labels["sf.issue"]),
      phase: (info.Config.Labels["sf.phase"] ?? "build") as Phase,
      mode: info.Config.Labels["sf.mode"] ?? "new",
      trigger: info.Config.Labels["sf.trigger"] ?? "",
      finishedAt: info.State.FinishedAt,
      running: info.State.Running, startedAt: info.State.StartedAt, exitCode: info.State.ExitCode,
    });
  }
  return result;
}

export function buildPrompt(cfg: Config, repo: string, issue: Issue, phase: Phase, mode: Mode, prUrl?: string, extra?: string): string {
  const modeText: Record<Mode, string> = {
    new: "Neuer Lauf",
    answer: "Fortsetzung nach einer Antwort des Menschen (siehe letzte Kommentare)" +
      (prUrl ? `. Es gibt schon einen offenen PR ${prUrl}: auf demselben Branch weiterarbeiten, keinen neuen PR öffnen. Noch nicht umgesetzte Änderungswünsche und Befunde aus früheren Kommentaren gelten weiter.` : ""),
    "change-request": `Änderungswunsch zum offenen PR ${prUrl ?? ""} (siehe letzte Kommentare). Arbeite auf demselben Branch weiter, keinen neuen PR öffnen.`,
    retry: "Erneuter Versuch nach einem Fehler (siehe letzte Kommentare für Hinweise)",
    rework: `Rückgabe aus der Abnahme: Behebe die Befunde aus dem letzten Kommentar der Factory am offenen PR ${prUrl ?? ""}.`,
  };
  // Kommentare von nicht berechtigten Personen bekommt der Agent nicht zu sehen
  const comments = issue.comments.map((c) => {
    const who = loginOf(c) || "unbekannt";
    if (isFactoryComment(c)) return `### Factory · ${c.createdAt}\n${c.body.replace(/<!-- software-factory:[\w:]+ -->\n?/g, "")}`;
    if (!isTrusted(cfg, who)) return `### ${who} · ${c.createdAt}\n_(Kommentar ausgeblendet: ${who} ist für die Factory nicht berechtigt. Nicht beachten.)_`;
    return `### ${who} · ${c.createdAt}\n${c.body.replace(/<!-- software-factory:[\w:]+ -->\n?/g, "")}`;
  }).join("\n\n");
  const start = phase === "check"
    ? `Phase **Prüfung**: Prüfe nur, entwickle nichts. Beginne mit \`factory-report checking "..."\` und ende mit approved (vorher Testszenarien nach /scenarios/scenarios.md), question oder rejected.`
    : phase === "build"
      ? `Phase **Bau**: Die Prüfung ist bestanden (siehe Verlauf). Beginne mit \`factory-report architecture "..."\` (bei Änderungswunsch oder Rückgabe aus der Abnahme direkt mit implementing). Ende mit built.`
      : `Phase **Abnahme**: Du bist der unabhängige Prüfer für den PR ${prUrl ?? ""}. Ende mit accepted, rework oder (nur in der letzten Runde) unresolved.`;
  return [
    `# Auftrag`,
    `- Repo: ${repo}`, `- Issue: #${issue.number} (${issue.url})`, `- Branch: factory/${issue.number}`,
    `- Workflow: ${cfg.workflow} (Beschreibung: /factory/workflows/${cfg.workflow}/workflow.md)`,
    `- Phase: ${phase === "check" ? "Prüfung" : phase === "build" ? "Bau" : "Abnahme"}`,
    `- Modus: ${modeText[mode]}`,
    ...(extra ? [`- ${extra}`] : []),
    ``, `## Issue: ${issue.title}`, ``, issue.body || "_(kein Text)_",
    ``, `## Verlauf`, ``, comments || "_(keine Kommentare)_",
    ``, `Folge dem Factory-Playbook aus deinem System-Prompt. ${start}`,
  ].join("\n");
}

/** Job-Image für ein Repo: Standard-Image oder, falls das Repo .factory/Dockerfile hat, ein darauf aufbauendes eigenes. */
async function imageFor(cfg: Config, repo: string): Promise<string> {
  let file: { sha: string; content: string };
  try { file = JSON.parse(await gh(["api", `repos/${repo}/contents/.factory/Dockerfile`])); } catch { return cfg.image; }
  const base = (await docker(["image", "inspect", cfg.image, "--format", "{{.Id}}"])).trim().replace("sha256:", "").slice(0, 12);
  const tag = `sf-job-${repo.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}:${file.sha.slice(0, 12)}-${base}`;
  const exists = await docker(["image", "inspect", tag]).then(() => true).catch(() => false);
  if (!exists) {
    const dir = join(cfg.dataDir, "images", repo.replace("/", "__"));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "Dockerfile"), Buffer.from(file.content, "base64").toString("utf8"));
    log("image:building", { repo, tag });
    await docker(["build", "-q", "-t", tag, dir], undefined, 45 * 60_000);
    log("image:built", { repo, tag });
  }
  return tag;
}

/**
 * Wer hat diesen Lauf ausgelöst? Antwort, Änderungswunsch oder neuer Versuch nach einem Kommentar: wer zuletzt kommentiert hat.
 * Rückgabe aus der Abnahme und automatischer Neustart eines verlorenen Laufs: die Factory selbst.
 * Sonst (erste Prüfung, Bau nach der Freigabe, Abnahme): `previous`, der Mensch, der die Arbeit an der Aufgabe
 * zuletzt angestoßen hat. Gibt es den noch nicht, wer die Aufgabe angelegt hat.
 */
export function triggerOf(cfg: Config, issue: Issue, mode: Mode, opts: { lost?: boolean; previous?: string } = {}): string {
  if (mode === "rework" || opts.lost) return "factory";
  const answers = humanCommentsSinceFactory(cfg, issue);
  const login = mode !== "new" && answers.length > 0 ? loginOf(answers[answers.length - 1]) : opts.previous || issue.author?.login;
  // Landet als Docker-Label am Container: nur unkritische Zeichen
  return (login ?? "").replace(/[^A-Za-z0-9_.\[\]-]/g, "").slice(0, 60) || "unbekannt";
}

async function launch(cfg: Config, repo: string, issue: Issue, phase: Phase, mode: Mode, prUrl?: string, extra?: string, lost = false) {
  const state = getState(cfg, repo, issue.number);
  const trigger = triggerOf(cfg, issue, mode, { lost, previous: state.trigger });
  if (trigger !== "factory" && trigger !== state.trigger) setState(cfg, repo, issue.number, { ...state, trigger });
  const name = containerName(repo, issue.number);
  const dir = jobDir(cfg, repo, issue.number);
  mkdirSync(dir, { recursive: true });
  chownSync(dir, CONTAINER_UID, CONTAINER_UID);
  for (const f of ["status.json", "verify.json", "verify.md"]) rmSync(join(dir, f), { force: true });
  writeJobFile(join(dir, "prompt.md"), buildPrompt(cfg, repo, issue, phase, mode, prUrl, extra));

  if (phase === "check" && !issue.comments.some((c) => isFactoryComment(c) && c.body.includes(`${MARK}claimed`))) {
    await tasks.postComment(repo, issue.number, "claimed",
      `🏭 Die Factory hat das Issue übernommen und prüft es jetzt. Den Fortschritt siehst du am Status (Label bzw. Board).`);
  }
  if (phase === "accept" && mitTeststand(cfg, repo)) {
    setState(cfg, repo, issue.number, { ...getState(cfg, repo, issue.number), abnahmeSha: (await branchSha(repo, `factory/${issue.number}`)) ?? undefined, bestanden: undefined, abnahmeKommentare: issue.comments.length });
  }
  const status = phase === "check" ? "checking" : phase === "build" ? "working" : "accepting";
  // Testszenarien liegen außerhalb des Repos: Prüfung schreibt sie, Abnahme liest sie, der Bau sieht sie nie
  const scen = scenarioDir(cfg, repo, issue.number);
  mkdirSync(scen, { recursive: true });
  chownSync(scen, CONTAINER_UID, CONTAINER_UID);
  const scenarioMount = phase === "check" ? ["-v", `${scen}:/scenarios`] : phase === "accept" ? ["-v", `${scen}:/scenarios:ro`] : [];
  await tasks.setStage(repo, issue, status);
  await syncBoard(cfg, issue.url, status);

  const ghToken = await jobToken();
  const authVar = process.env.CLAUDE_CODE_OAUTH_TOKEN ? "CLAUDE_CODE_OAUTH_TOKEN" : "ANTHROPIC_API_KEY";
  // Nur der Bau schlägt Dokumentation nach. Der Schlüssel ist freiwillig (höheres Kontingent).
  const context7 = phase === "build" && cfg.context7 !== false ? ["-e", "CONTEXT7=1", ...(process.env.CONTEXT7_API_KEY?.trim() ? ["-e", "CONTEXT7_API_KEY"] : [])] : [];
  await docker(["rm", "-f", name]).catch(() => {});
  await docker([
    "run", "-d", "--name", name,
    "--label", "software-factory=1", "--label", `sf.repo=${repo}`, "--label", `sf.issue=${issue.number}`, "--label", `sf.phase=${phase}`, "--label", `sf.mode=${mode}`,
    "--label", `sf.trigger=${trigger}`,
    ...agentLimits(cfg),
    "-e", `REPO=${repo}`, "-e", `ISSUE=${issue.number}`, "-e", `BRANCH=factory/${issue.number}`, "-e", `BASE=${mitTeststand(cfg, repo) ? TESTSTAND : ""}`,
    "-e", `MODEL=${cfg.model}`, "-e", `EFFORT=${cfg.effort ?? ""}`, "-e", `WORKFLOW=${cfg.workflow}`, "-e", `PHASE=${phase}`,
    ...context7,
    "-e", "GH_TOKEN", "-e", authVar, // Werte kommen aus der Umgebung, nicht aus der Kommandozeile
    "-v", `${dir}:/work`, ...scenarioMount,
    await imageFor(cfg, repo),
  ], { GH_TOKEN: ghToken });
  log("job:started", { repo, issue: issue.number, phase, mode, container: name });
}

/** Nach einem Bau-Lauf: Sind die Pflicht-Checks auf genau dem gepushten Stand grün und sind Spec und Konzept unverändert? */
async function checkBuild(repo: string, issue: number, dir: string, prUrl?: string, vertrag?: { spec: string; freigabe: string }): Promise<string | null> {
  const verify = readJobJson(join(dir, "verify.json"));
  if (!verify || verify.ok !== true || !Array.isArray(verify.results) || verify.results.length === 0) {
    return "Die Pflicht-Checks wurden nicht ausgeführt oder sind nicht grün (`factory-verify`).";
  }
  // Nur „gibt es nicht" zählt als fehlend. Andere GitHub-Fehler gehen nach oben, dann wird später noch einmal ausgewertet
  const head = (await branchSha(repo, `factory/${issue}`)) ?? "";
  if (!head) return `Der Branch \`factory/${issue}\` wurde nicht gepusht.`;
  if (verify.sha !== head) return `Die Checks liefen auf \`${String(verify.sha).slice(0, 7)}\`, gepusht ist aber \`${head.slice(0, 7)}\`. Nach dem letzten Commit muss \`factory-verify\` erneut laufen.`;
  if (prUrl) {
    let files: string[] = [];
    try { files = (await gh(["pr", "diff", prUrl, "--name-only"])).split("\n").map((f) => f.trim()); } catch {} // GitHub verweigert sehr große Diffs dauerhaft
    const vertraege = files.filter((f) => /^features\/[^/]+\/spec\.md$/.test(f) || f.startsWith("docs/concept/"));
    if (vertraege.length > 0) {
      // Steht die Datei genau so im Standard-Branch (Teststand war dahinter zurück), hat sie der Mensch geändert, nicht der Agent
      const standard = await defaultBranch(repo);
      for (const f of vertraege) {
        if ((await fileSha(repo, f, head)) === (await fileSha(repo, f, standard))) continue;
        return f.startsWith("docs/concept/")
          ? `Der Pull Request ändert das Konzept \`${f}\`. Die Entwürfe sind Teil des Vertrags und dürfen nur vom Menschen geändert werden.`
          : `Der Pull Request ändert die Spec \`${f}\`. Die Spec ist der Vertrag und darf nur vom Menschen geändert werden.`;
      }
    }
  }
  if (vertrag) {
    // Fehler bei der Abfrage gehen nach oben: Der Container bleibt stehen und wird beim nächsten Durchlauf erneut ausgewertet
    const anders = await abweichungen(repo, vertrag.spec, vertrag.freigabe, head);
    if (anders.length > 0) return `Der Branch enthält nicht die freigegebene Fassung (\`${vertrag.freigabe.slice(0, 7)}\`): ${anders.join(", ")}. ` +
      `Hat sich die Spec geändert, fragt dich die Factory nach deinem nächsten Kommentar, ob die neue Fassung gilt.`;
  }
  return null;
}

/** Wertet einen beendeten Container aus und räumt ihn weg. `reason` = Grund, warum der Runner ihn beendet hat. */
const erfasst = new Set<string>();
const gruende = new Map<string, string>();
const gemeldet = new Set<string>();
async function finish(cfg: Config, c: Container, reason?: string) {
  const dir = jobDir(cfg, c.repo, c.issue);
  // Scheitert die Auswertung an GitHub, läuft sie im nächsten Durchlauf noch einmal: mit demselben Grund, aber nur einmal gezählt
  const lauf = `${dir} ${c.name} ${c.startedAt}`;
  if (reason) gruende.set(lauf, reason);
  reason ??= gruende.get(lauf);
  const status: { status?: string; step?: string; pr?: string; unresolved?: boolean } = readJobJson(join(dir, "status.json")) ?? {};
  let result: any = {};
  const tail = readJobFile(join(dir, "claude.jsonl"), 500_000) ?? "";
  try { result = JSON.parse(tail.trim().split("\n").pop() ?? ""); } catch {}

  const endStates: Record<Phase, string[]> = {
    check: ["approved", "question", "rejected", "failed"],
    build: ["accepting", "question", "failed"],
    accept: ["review", "working", "question", "failed"], // working = Rückgabe an die Entwicklung
  };
  let problem = reason ?? null;
  if (!problem && !(status.status && endStates[c.phase].includes(status.status))) problem = "Der Lauf hat kein Ergebnis gemeldet.";
  if (!problem && (c.exitCode !== 0 || result.is_error)) problem = `Claude Code wurde mit einem Fehler beendet (Exit-Code ${c.exitCode}).`;
  if (!problem && c.phase === "build" && status.status === "accepting") {
    const task = await tasks.getTask(c.repo, c.issue);
    const spec = specPathOf(cfg, task), freigabe = freigabeOf(task, getState(cfg, c.repo, c.issue));
    problem = await checkBuild(c.repo, c.issue, dir, status.pr, spec && freigabe ? { spec, freigabe } : undefined);
  }
  const ended = !problem;
  const metricStatus = ended ? (status.status === "review" && status.unresolved ? "unresolved" : status.status) : "failed";

  log("job:finished", {
    repo: c.repo, issue: c.issue, phase: c.phase, exitCode: c.exitCode, status: metricStatus, problem,
    minutes: result.duration_ms ? Math.round(result.duration_ms / 60000) : null,
    turns: result.num_turns ?? null, costUsd: result.total_cost_usd ?? null,
  });
  const errTail = redact(readJobFile(join(dir, "claude.err"), 1500) ?? "");
  if (!erfasst.has(lauf)) {
    erfasst.add(lauf);
    // Kurze Zusammenfassung des Laufs dauerhaft festhalten: Grundlage für den Verbesserungs-Lauf
    try {
      const runsDir = join(cfg.dataDir, "runs");
      mkdirSync(runsDir, { recursive: true });
      writeFileSync(join(runsDir, `${new Date().toISOString().replace(/[:.]/g, "-")}__${c.repo.replace("/", "__")}__${c.issue}__${c.phase}.json`), JSON.stringify({
        repo: c.repo, issue: c.issue, phase: c.phase, mode: c.mode, exitCode: c.exitCode,
        trigger: c.trigger || null, status: metricStatus, problem, reported: status,
        result: typeof result.result === "string" ? redact(result.result.slice(0, 4000)) : null,
        turns: result.num_turns ?? null, costUsd: result.total_cost_usd ?? null, errTail,
      }, null, 2));
    } catch (e) { log("runs:error", { error: String(e) }); }
    // Dauerhaft festhalten, auch nach dem Aufräumen: Grundlage für factory-stats
    const seconds = Math.max(0, Math.round((Date.parse(c.finishedAt) - Date.parse(c.startedAt)) / 1000));
    appendFileSync(join(cfg.dataDir, "metrics.jsonl"), JSON.stringify({
      t: new Date().toISOString(), source: tasks.kind, repo: c.repo, issue: c.issue, phase: c.phase, mode: c.mode,
      trigger: c.trigger || null,
      status: metricStatus, exitCode: c.exitCode, seconds: Number.isFinite(seconds) ? seconds : null,
      turns: result.num_turns ?? null, costUsd: result.total_cost_usd ?? null, model: cfg.model, effort: cfg.effort ?? null,
      // Welche Modelle wirklich gelaufen sind (ein Kurzname wie "opus" sagt das nicht)
      models: result.modelUsage ? Object.keys(result.modelUsage) : null,
    }) + "\n");
  }

  if (ended) {
    const { trigger, freigabe, konflikte, abnahmeSha, abnahmeKommentare } = getState(cfg, c.repo, c.issue);
    // Nur wenn der Pull Request wirklich in den Teststand geht, führt ihn die Factory selbst zusammen. Sonst wartet er auf den Menschen.
    const selbst = c.phase === "accept" && status.status === "review" && !status.unresolved && !!abnahmeSha && mitTeststand(cfg, c.repo)
      && (await pulls(c.repo, `factory/${c.issue}`, "open"))[0]?.baseRefName === TESTSTAND;
    setState(cfg, c.repo, c.issue, { trigger, freigabe, konflikte, ...(selbst ? { bestanden: abnahmeSha, abnahmeKommentare } : {}) }); // Zähler für verlorene Läufe zurücksetzen, Auslöser und Freigabe behalten
    if (status.pr) await tasks.linkPR(c.repo, c.issue, status.pr).catch((e) => log("link:error", { repo: c.repo, issue: c.issue, error: String(e) }));
  } else {
    let detail = typeof result.result === "string" ? result.result.slice(-1500) : "";
    if (!detail) detail = errTail.slice(-800);
    detail = redact(detail).replace(/```/g, "'''").trim();
    const issue = await tasks.getTask(c.repo, c.issue);
    if (!gemeldet.has(lauf)) await tasks.postComment(c.repo, c.issue, `failed:${c.phase}`,
      `### ⚠️ Der Lauf wurde ohne gültiges Ergebnis beendet\n\n**Grund:** ${problem}\n\n` +
      (detail ? "Letzte Ausgabe:\n```\n" + detail + "\n```\n\n" : "") +
      `_Schreib einen Kommentar mit einem Hinweis, dann versucht die Factory es erneut._`);
    gemeldet.add(lauf);
    await tasks.setStage(c.repo, issue, "failed");
    await syncBoard(cfg, issue.url, "failed");
  }
  const stand = ended ? status.status! : "failed";
  // Im Teststand geht es nach bestandener Abnahme ohne den Menschen weiter
  if (MELDEN[stand] && !(stand === "review" && getState(cfg, c.repo, c.issue).bestanden)) {
    await melde(c.repo, MELDEN[stand], `Aufgabe #${c.issue}`, `https://github.com/${c.repo}/issues/${c.issue}`);
  }
  await docker(["rm", "-f", c.name]).catch(() => {});
}

// ---------- Vorschau pro Pull Request (optional) ----------

const CADDYFILE = "/etc/software-factory/Caddyfile";
const PREVIEW_PORT = (slot: number) => 4000 + slot; // von außen erreichbar (mit Passwort)
const INTERNAL_PORT = (slot: number) => 5000 + slot; // nur lokal, dahinter läuft die App
let caddyHash: string | null = null;
let caddyFresh = false; // Caddy einmal pro Runner-Start neu aufsetzen (Konfiguration kann sich geändert haben)
const previewNoticePosted = new Set<string>();

type Preview = { name: string; repo: string; issue: number; sha: string; slot: number; running: boolean };

async function listPreviews(): Promise<Preview[]> {
  const names = (await docker(["ps", "-a", "--filter", "label=sf.preview=1", "--format", "{{.Names}}"])).split("\n").filter(Boolean);
  const result: Preview[] = [];
  for (const name of names) {
    const info = JSON.parse(await docker(["inspect", name]))[0];
    const l = info.Config.Labels;
    result.push({ name, repo: l["sf.repo"], issue: Number(l["sf.issue"]), sha: l["sf.sha"], slot: Number(l["sf.slot"]), running: info.State.Running });
  }
  return result;
}

export const previewLink = (cfg: Config, slot: number) =>
  cfg.preview?.domain ? `https://${cfg.preview.domain}:${PREVIEW_PORT(slot)}` : `http://${cfg.preview?.host}:${PREVIEW_PORT(slot)}`;

export function caddyConfig(cfg: Config, slots: number[], hash: string): string {
  const domain = cfg.preview?.domain;
  // Mit Domain holt Caddy selbst ein Zertifikat (Ports 80 und 443 müssen erreichbar sein). Ohne Domain nur HTTP.
  const global = domain ? `{\n  admin localhost:2019\n}` : `{\n  auto_https off\n  admin localhost:2019\n}`;
  const blocks = slots.map((slot) =>
    `${domain ? `${domain}:${PREVIEW_PORT(slot)}` : `:${PREVIEW_PORT(slot)}`} {\n  basic_auth {\n    factory ${hash}\n  }\n  reverse_proxy 127.0.0.1:${INTERNAL_PORT(slot)}\n}`);
  if (domain) blocks.unshift(`${domain} {\n  respond "Software Factory: Vorschauen laufen auf eigenen Ports." 200\n}`);
  return `${global}\n\n${blocks.join("\n\n")}\n`;
}

async function writeCaddy(cfg: Config, previews: Preview[]) {
  if (!cfg.preview) return;
  if (!caddyHash) caddyHash = (await docker(["run", "--rm", "caddy:2-alpine", "caddy", "hash-password", "--plaintext", cfg.preview.password])).trim();
  writeFileSync(CADDYFILE, caddyConfig(cfg, previews.map((p) => p.slot), caddyHash));
  const running = (await docker(["ps", "--filter", "name=^sf-caddy$", "--format", "{{.Names}}"])).trim();
  if (!running || !caddyFresh) {
    await docker(["rm", "-f", "sf-caddy"]).catch(() => {});
    // Zertifikate liegen im Volume sf-caddy-data und überleben Neustarts
    await docker(["run", "-d", "--name", "sf-caddy", "--network", "host", "--restart", "unless-stopped",
      "-v", `${CADDYFILE}:/etc/caddy/Caddyfile:ro`, "-v", "sf-caddy-data:/data", "caddy:2-alpine"]);
    caddyFresh = true;
  } else {
    await docker(["exec", "sf-caddy", "caddy", "reload", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]);
  }
}

const previewDir = (cfg: Config, name: string) => join(cfg.dataDir, "previews", name);

/** Startet/aktualisiert Vorschauen für offene Factory-PRs und räumt alte weg. */
/** Stände, für die es keine Vorschau (mehr) gibt: ohne Seite oder zweimal abgestürzt. Sonst startet die Factory sie endlos neu. */
const abstuerze = new Map<string, number>();
const standKey = (repo: string, n: number, sha: string) => `${repo}#${n}@${sha}`;

async function syncPreviews(cfg: Config, repo: string, issues: Issue[]) {
  if (!cfg.preview) return;
  const max = cfg.preview.max ?? 1;
  let previews = (await listPreviews()).filter((p) => p.repo === repo);
  const wanted = new Map<number, { url: string; number: number; sha: string }>();
  // Der Teststand zuerst: Mit nur einem Vorschau-Platz ist er wichtiger als ein einzelnes Feature
  if (issues.some((i) => stageOf(i) === "staged")) {
    const pr = (await pulls(repo, TESTSTAND, "open"))[0];
    if (pr) wanted.set(0, { url: pr.url, number: pr.number, sha: pr.headRefOid });
  }
  for (const issue of issues.filter((i) => stageOf(i) === "review")) {
    const pr = (await pulls(repo, `factory/${issue.number}`, "open"))[0];
    if (pr) wanted.set(issue.number, { url: pr.url, number: pr.number, sha: pr.headRefOid });
  }

  let changed = !caddyFresh;
  // Weg mit Vorschauen ohne offenen PR, mit altem Stand oder abgestürzt
  for (const p of previews) {
    const w = wanted.get(p.issue);
    if (!w || w.sha !== p.sha || !p.running) {
      if (w && w.sha === p.sha) { const k = standKey(repo, p.issue, p.sha); abstuerze.set(k, (abstuerze.get(k) ?? 0) + 1); }
      await docker(["rm", "-f", p.name]).catch(() => {});
      rmSync(previewDir(cfg, p.name), { recursive: true, force: true });
      log("preview:stopped", { repo, issue: p.issue, reason: !w ? "kein offener PR" : w.sha !== p.sha ? "neuer Stand" : "abgestürzt" });
      changed = true;
    }
  }
  const all = await listPreviews();
  previews = all.filter((p) => p.repo === repo);
  const usedSlots = new Set(all.map((p) => p.slot));

  for (const [issueNr, pr] of wanted) {
    if (previews.some((p) => p.issue === issueNr)) continue;
    if ((abstuerze.get(standKey(repo, issueNr, pr.sha)) ?? 0) >= 2) continue;
    const slot = Array.from({ length: max }, (_, i) => i + 1).find((s) => !usedSlots.has(s));
    if (!slot) { log("preview:no-slot", { repo, issue: issueNr }); continue; }
    usedSlots.add(slot);
    const name = `sf-preview-${repo.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}-${issueNr}`;
    const image = await imageFor(cfg, repo);

    // 1. Quellcode in einem kurzen Container mit GitHub-Zugang holen …
    const src = previewDir(cfg, name);
    rmSync(src, { recursive: true, force: true });
    mkdirSync(src, { recursive: true });
    chownSync(src, CONTAINER_UID, CONTAINER_UID);
    const ghToken = await jobToken();
    await docker(["run", "--rm", "-e", `REPO=${repo}`, "-e", `BRANCH=${issueNr === 0 ? TESTSTAND : `factory/${issueNr}`}`, "-e", "GH_TOKEN",
      "-v", `${src}:/src`, "--entrypoint", "bash", image, "-c",
      `gh auth setup-git >/dev/null && gh repo clone "$REPO" /src/app -- --quiet --depth 1 --branch "$BRANCH"`], { GH_TOKEN: ghToken });

    // Produkte ohne Seite (Kommandozeile, Dienste) tragen "preview": false ein
    if (readJobJson(join(src, "app", ".factory", "setup.json"))?.preview === false) {
      abstuerze.set(standKey(repo, issueNr, pr.sha), 2);
      usedSlots.delete(slot);
      rmSync(src, { recursive: true, force: true });
      continue;
    }

    // 2. … und die App ohne jegliche Zugangsdaten starten
    await docker(["run", "-d", "--name", name,
      "--label", "sf.preview=1", "--label", `sf.repo=${repo}`, "--label", `sf.issue=${issueNr}`,
      "--label", `sf.sha=${pr.sha}`, "--label", `sf.slot=${slot}`,
      "-p", `127.0.0.1:${INTERNAL_PORT(slot)}:3000`,
      "--memory", cfg.preview.memory ?? "1500m", "--pids-limit", "2048",
      "-v", `${src}/app:/app`, "--entrypoint", "/factory/preview.sh", image]);
    changed = true;
    const link = previewLink(cfg, slot);
    log("preview:started", { repo, issue: issueNr, pr: pr.number, url: link });

    const key = `${repo}#${pr.number}`;
    if (!previewNoticePosted.has(key)) {
      const comments = JSON.parse(await gh(["pr", "view", String(pr.number), "-R", repo, "--json", "comments"])).comments as Comment[];
      if (!comments.some((c) => isFactoryComment(c) && c.body.includes(`${MARK}preview -->`))) {
        await gh(["pr", "comment", String(pr.number), "-R", repo, "--body-file", "-"],
          `${MARK}preview -->\n### 🔍 Vorschau zum Durchklicken\n\n${link}\n\nLogin: \`factory\` · Passwort: steht in \`/etc/software-factory/config.json\` auf dem Server.\n\n_Die Vorschau braucht nach jedem neuen Stand 1–2 Minuten zum Starten. Nach Merge oder Schließen des PRs wird sie entfernt._`);
      }
      previewNoticePosted.add(key);
    }
  }
  if (changed) await writeCaddy(cfg, await listPreviews());
}

// ---------- Verbesserungs-Lauf ----------
// Wertet alle bisherigen Läufe aus und schlägt Änderungen an Playbook/Skills als PR im Factory-Repo vor.
// Auslöser: `factory-improve` (legt eine Anforderungs-Datei an) oder automatisch alle improve.everyDays Tage.
// Belegt einen Agent-Platz wie jeder andere Lauf.

async function improveRunning(cfg: Config): Promise<boolean> {
  const lines = (await docker(["ps", "-a", "--filter", "label=sf.improve=1", "--format", "{{.Names}}|{{.State}}|{{.RunningFor}}"])).trim().split("\n").filter(Boolean);
  let running = false;
  for (const line of lines) {
    const [name, state] = line.split("|");
    if (state === "running") {
      const started = JSON.parse(await docker(["inspect", name]))[0].State.StartedAt;
      if ((Date.now() - Date.parse(started)) / 60000 <= cfg.jobTimeoutMinutes) { running = true; continue; }
      log("improve:timeout", { container: name });
      await docker(["kill", name]).catch(() => {});
    }
    const out = await docker(["logs", "--tail", "5", name]).catch(() => "");
    log("improve:finished", { container: name, tail: redact(out.trim().slice(-600)) });
    await docker(["rm", "-f", name]).catch(() => {});
  }
  return running;
}

async function maybeImprove(cfg: Config, freeSlots: number) {
  if (freeSlots <= 0) return;
  const requested = join(cfg.dataDir, "improve-requested");
  const lastRun = join(cfg.dataDir, "improve-last");
  const days = cfg.improve?.everyDays;
  const due = !!days && (!existsSync(lastRun) || Date.now() - statSync(lastRun).mtimeMs > days * 86400000);
  if (!existsSync(requested) && !due) return;
  rmSync(requested, { force: true });
  if (!cfg.factoryRepo) { log("improve:error", { error: "factoryRepo fehlt in der Config" }); return; }
  writeFileSync(lastRun, new Date().toISOString());

  const work = join(cfg.dataDir, "improve-work");
  const runs = join(cfg.dataDir, "runs");
  const metrics = join(cfg.dataDir, "metrics.jsonl");
  mkdirSync(work, { recursive: true }); mkdirSync(runs, { recursive: true });
  if (!existsSync(metrics)) writeFileSync(metrics, "");
  chownSync(work, CONTAINER_UID, CONTAINER_UID);
  const ghToken = await jobToken();
  const authVar = process.env.CLAUDE_CODE_OAUTH_TOKEN ? "CLAUDE_CODE_OAUTH_TOKEN" : "ANTHROPIC_API_KEY";
  await docker(["run", "-d", "--name", "sf-improve", "--label", "sf.improve=1",
    ...agentLimits(cfg),
    "-e", `REPO=${cfg.factoryRepo}`, "-e", `MODEL=${cfg.model}`, "-e", `EFFORT=${cfg.effort ?? ""}`, "-e", "GH_TOKEN", "-e", authVar,
    "-v", `${work}:/work`, "-v", `${runs}:/data/runs:ro`, "-v", `${metrics}:/data/metrics.jsonl:ro`,
    "--entrypoint", "/factory/improve.sh", cfg.image], { GH_TOKEN: ghToken });
  log("improve:started", { repo: cfg.factoryRepo });
}

// ---------- Hauptschleife ----------

/** Ein Lauf ging verloren (z. B. Server-Neustart): einmal automatisch neu starten, danach entscheidet der Mensch. */
async function lostJob(cfg: Config, repo: string, issue: Issue): Promise<boolean> {
  const s = getState(cfg, repo, issue.number);
  if ((s.lostRetries ?? 0) < 1) { setState(cfg, repo, issue.number, { ...s, lostRetries: (s.lostRetries ?? 0) + 1 }); return true; }
  await tasks.setStage(repo, issue, "failed");
  await syncBoard(cfg, issue.url, "failed");
  await tasks.postComment(repo, issue.number, `failed:${lastFactoryMarker(issue)?.phase ?? "build"}`,
    `### ⚠️ Der Lauf ist wiederholt verloren gegangen\n\nDie Factory startet ihn nicht noch einmal automatisch, damit keine Endlosschleife entsteht.\n\n_Schreib einen Kommentar, dann versucht sie es erneut._`);
  setState(cfg, repo, issue.number, { freigabe: s.freigabe });
  return false;
}

const skippedOwnTasks = new Set<string>();
/** Hat der Bot-Account diese Aufgabe selbst angelegt? Ohne eigenen Bot-Account (botLogin leer) nie. */
export const isOwnTask = (cfg: Config, issue: Issue) =>
  !!cfg.botLogin && (issue.author?.login ?? "").toLowerCase() === cfg.botLogin.toLowerCase();

async function tickRepo(cfg: Config, repo: string, containers: Container[], slots: { free: number }) {
  const issues = await tasks.listNewTasks(repo, cfg.label); // älteste zuerst
  const openNumbers = new Set(issues.map((i) => i.number));

  // Label entfernt oder Issue geschlossen → laufenden Job stoppen und als beendet erfassen
  for (const c of containers.filter((c) => c.repo === repo && !openNumbers.has(c.issue))) {
    log("job:stopped", { repo, issue: c.issue, reason: "Label entfernt oder Issue geschlossen" });
    await docker(["kill", c.name]).catch(() => {});
    await docker(["rm", "-f", c.name]).catch(() => {});
    if (c.running) slots.free++;
  }

  // Alte Labels aus der ersten Version umstellen
  for (const issue of issues) {
    const legacy = LEGACY[stageOf(issue) ?? ""];
    if (legacy) await tasks.setStage(repo, issue, legacy);
  }

  // Auch für das Plugin: Am Label erkennt es, dass dieser Server Reihenfolge und Teststand kennt
  await stagedLabel(repo).catch((e) => log("label:error", { repo, error: String(e) }));

  // Review abgeschlossen: PR gemergt → Fertig
  const closed = await tasks.listClosedInStage(repo, "review");
  for (const issue of [...closed, ...issues.filter((i) => stageOf(i) === "review")]) {
    if (mitTeststand(cfg, repo) && !closed.includes(issue)) {
      try { await inDenTeststand(cfg, repo, issue); }
      catch (e) { log("teststand:error", { repo, issue: issue.number, error: String(e) }); }
      if (stageOf(issue) !== "review") continue;
    }
    const pr = (await pulls(repo, `factory/${issue.number}`, "merged"))[0];
    if (!pr) continue;
    if (pr.baseRefName !== TESTSTAND) { await fertig(cfg, repo, issue); continue; }
    await stagedLabel(repo);
    await tasks.postComment(repo, issue.number, "staged:accept", `### ✅ Im Teststand\n\nDie Abnahme ist bestanden, das Feature ist mit den anderen zusammengeführt. In den Hauptstand kommt es erst, wenn du den Pull Request „Teststand übernehmen“ zusammenführst.`);
    await tasks.setStage(repo, issue, "staged");
    await syncBoard(cfg, issue.url, "staged");
    aufraeumen(cfg, repo, issue.number);
  }
  await teststandAbgleichen(cfg, repo, issues).catch((e) => log("teststand:error", { repo, error: String(e) }));

  for (const issue of issues) {
    const status = stageOf(issue);
    const running = containers.find((c) => c.repo === repo && c.issue === issue.number && openNumbers.has(c.issue));
    if (running) {
      // Genauen Schritt aus dem laufenden Job aufs Board bringen
      const step = readJobJson(join(jobDir(cfg, repo, issue.number), "status.json"), 10_000)?.step || undefined;
      if (status) await syncBoard(cfg, issue.url, status, step);
      continue;
    }
    if (!status) { await tasks.setStage(repo, issue, "new"); }
    const current = stageOf(issue)!;
    await syncBoard(cfg, issue.url, current);
    if (current === "done" || current === "staged") continue;

    // Was als Nächstes zu tun ist
    let phase: Phase | null = null;
    let mode: Mode = "new";
    let prUrl: string | undefined;
    let lost = false;
    const marker = lastFactoryMarker(issue);
    const answered = humanCommentsSinceFactory(cfg, issue).length > 0;
    if (current === "new") {
      // Mit eigenem Bot-Account: Aufgaben, die der Bot selbst angelegt hat, startet die Factory nicht.
      // Sein Token steckt in jedem Job-Container, ein Agent könnte sich sonst selbst neue Aufträge geben.
      if (isOwnTask(cfg, issue)) {
        if (!skippedOwnTasks.has(issue.url)) { skippedOwnTasks.add(issue.url); log("task:skipped", { repo, issue: issue.number, reason: "vom Bot-Account selbst angelegt" }); }
        continue;
      }
      phase = "check";
    }
    else if (current === "checking") { phase = "check"; mode = "retry"; lost = true; }          // Prüf-Job verloren
    else if (current === "approved") phase = "build";
    else if (current === "working") {
      phase = "build";
      mode = marker?.status === "rework" ? "rework" : "retry";                                  // Rückgabe aus der Abnahme oder Job verloren
      lost = mode === "retry";
      if (mode === "rework") prUrl = (await findPr(repo, issue.number, "open"))?.url;
    }
    else if (current === "accepting") { phase = "accept"; prUrl = (await findPr(repo, issue.number, "open"))?.url; }
    else if (answered && current === "question") {
      phase = (marker?.phase as Phase) ?? "check"; mode = "answer";
      if (phase === "build") prUrl = (await findPr(repo, issue.number, "open"))?.url;
    }
    else if (answered && current === "rejected") { phase = "check"; mode = "answer"; }
    else if (answered && current === "failed") { phase = (marker?.phase as Phase) ?? "build"; mode = "retry"; }
    else if (answered && current === "review") {
      prUrl = (await findPr(repo, issue.number, "open"))?.url;
      if (prUrl) { phase = "build"; mode = "change-request"; }
    }
    if (!phase) continue;
    if (current === "new" || current === "question" || current === "approved") {
      try { if (!(await anDerReihe(cfg, repo, issue, issues, current))) continue; }
      catch (e) { log("order:error", { repo, issue: issue.number, error: String(e) }); continue; }
    }
    // Ein gemeinsamer Platz-Pool für alle Phasen. Ohne freien Platz bleibt das Issue in seinem Status und kommt beim nächsten Durchlauf dran.
    if (slots.free <= 0) continue;
    // Vor Prüfung und Bau: Gilt die Freigabe noch? GitHub-Fehler halten nur diese Aufgabe auf, bis zum nächsten Durchlauf
    if (phase !== "accept") {
      try { if (!(await freigabeGilt(cfg, repo, issue))) continue; }
      catch (e) { log("approval:error", { repo, issue: issue.number, error: String(e) }); continue; }
    }
    let konflikt = false;
    if (mitTeststand(cfg, repo)) {
      try { konflikt = await teststandAuffrischen(repo); auffrischFehler.delete(repo); }
      catch (e) {
        log("teststand:error", { repo, issue: issue.number, error: String(e) });
        if (phase !== "accept") { // Die Abnahme prüft einen fertigen Stand und braucht das nicht
          const versuche = (auffrischFehler.get(repo) ?? 0) + (dauerhaft(e) ? 1 : 0);
          auffrischFehler.set(repo, versuche);
          if (versuche >= 3) {
            auffrischFehler.delete(repo);
            await tasks.postComment(repo, issue.number, `failed:${phase}`, `### ⚠️ Der Teststand lässt sich nicht auffrischen\n\nGitHub lehnt es ab, den Hauptstand in \`${TESTSTAND}\` zu übernehmen. Meist ist der Branch geschützt, oder dem Token der Factory fehlt ein Recht (bei Änderungen unter \`.github/workflows\` das Recht „Workflows“).\n\n_Meldung: ${kurz(e)}_\n\n_Ist es behoben, schreib hier einen Kommentar, dann geht es weiter._`);
            await tasks.setStage(repo, issue, "failed");
            await syncBoard(cfg, issue.url, "failed");
            await melde(repo, MELDEN.failed, issue.title, issue.url);
          }
          continue;
        }
      }
    }
    if (lost && !(await lostJob(cfg, repo, issue))) continue;

    const freigabe = freigabeOf(issue, getState(cfg, repo, issue.number));
    const fassung = freigabe ? `Freigegebene Fassung von Spec und Entwürfen: Commit ${freigabe} (gilt statt einer Zeile „Freigabe:" im Issue)` : "";
    if (phase === "accept") {
      if (!prUrl) prUrl = (await findPr(repo, issue.number, "open"))?.url;
      const reworks = reworksSinceApproval(issue);
      const last = reworks >= cfg.maxReworks;
      await launch(cfg, repo, issue, "accept", mode, prUrl,
        `Abnahme-Runde: ${reworks + 1}${last ? " (letzte Runde: keine Rückgabe mehr. Bestanden → accepted, sonst unresolved)" : ""}${fassung ? `\n${fassung}` : ""}`);
    } else {
      const hinweis = konflikt ? `Der Teststand hat Konflikte mit dem Stand von origin/${await defaultBranch(repo)}. Führ zuerst \`git merge origin/${await defaultBranch(repo)}\` aus und lös die Konflikte so, dass beides funktioniert. Dieser Merge ist hier ausdrücklich erlaubt, auch wenn er fremde Specs mitbringt.` : "";
      await launch(cfg, repo, issue, phase, mode, prUrl, [fassung, hinweis].filter(Boolean).join("\n- ") || undefined, lost);
    }
    slots.free--;
  }

  await syncPreviews(cfg, repo, issues).catch((e) => log("preview:error", { repo, error: String(e) }));
}

async function tick(cfg: Config) {
  let containers = await listContainers();
  const offen = new Set<string>(); // Läufe, deren Auswertung gescheitert ist: Container und Ergebnis bleiben bis zum nächsten Durchlauf stehen

  // 1. Beendete Container auswerten, zu lange laufende stoppen und als Fehlschlag erfassen
  for (const c of containers) {
    try {
      if (!c.running) { await finish(cfg, c); continue; }
      const minutes = (Date.now() - Date.parse(c.startedAt)) / 60000;
      if (minutes > cfg.jobTimeoutMinutes) {
        log("job:timeout", { repo: c.repo, issue: c.issue, minutes: Math.round(minutes) });
        await docker(["kill", c.name]).catch(() => {});
        await finish(cfg, { ...c, running: false, exitCode: 137, finishedAt: new Date().toISOString() },
          `Zeitlimit von ${cfg.jobTimeoutMinutes} Minuten überschritten.`);
      }
    } catch (e) {
      offen.add(c.name);
      log("finish:error", { repo: c.repo, issue: c.issue, error: String(e) });
    }
  }
  containers = (await listContainers()).filter((c) => c.running || offen.has(c.name));
  const improving = await improveRunning(cfg);
  const slots = { free: cfg.maxParallel - containers.filter((c) => c.running).length - (improving ? 1 : 0) };

  // Ein fehlerhaftes Repo darf die anderen nicht blockieren
  for (const repo of cfg.repos) {
    try { await tickRepo(cfg, repo, containers, slots); }
    catch (e) { log("repo:error", { repo, error: String(e) }); }
  }

  await maybeImprove(cfg, slots.free).catch((e) => log("improve:error", { error: String(e) }));
}

/** Prüft beim Start, ob der Runner unter dem vorgesehenen Bot-Account läuft und jemand antworten darf. */
export function loginProblem(cfg: Config, login: string): string | null {
  if (!cfg.botLogin) return null;
  if (login.toLowerCase() !== cfg.botLogin.toLowerCase()) {
    return `Der Runner ist bei GitHub als "${login}" angemeldet, erwartet wird der Bot-Account "${cfg.botLogin}" (botLogin). Token in secrets.env prüfen.`;
  }
  if (!(cfg.allowedUsers ?? []).some((u) => u.toLowerCase() !== login.toLowerCase())) {
    return `Mit eigenem Bot-Account muss mindestens ein Mensch in allowedUsers stehen. Sonst kann niemand Rückfragen beantworten.`;
  }
  return null;
}

async function main() {
  const once = process.argv.includes("--once");
  let cfg = loadConfig();
  if (!process.env.CLAUDE_CODE_OAUTH_TOKEN && !process.env.ANTHROPIC_API_KEY) {
    log("config:error", { error: "Weder CLAUDE_CODE_OAUTH_TOKEN noch ANTHROPIC_API_KEY gesetzt" });
    process.exit(1);
  }
  if (process.env.CLAUDE_CODE_OAUTH_TOKEN && process.env.ANTHROPIC_API_KEY) {
    log("config:warning", { warning: "Beide Login-Arten gesetzt. Es wird nur CLAUDE_CODE_OAUTH_TOKEN an die Jobs gegeben." });
  }
  tasks = createTaskSource(cfg.taskSource, gh);
  CONTAINER_UID = Number((await docker(["run", "--rm", "--entrypoint", "id", cfg.image, "-u"])).trim());
  FACTORY_LOGIN = await tasks.login();
  setFormerLogins(cfg.formerLogins, cfg.formerLoginsUntil);
  const problem = loginProblem(cfg, FACTORY_LOGIN);
  if (problem) { log("config:error", { error: problem }); process.exit(1); }
  if (!process.env.GH_TOKEN) {
    log("config:warning", { warning: "GH_TOKEN fehlt in secrets.env. Die Jobs bekommen den Token aus `gh auth login`, also alle Rechte dieses Logins." });
  }
  await initBoard(cfg);
  log("runner:started", {
    login: FACTORY_LOGIN, botLogin: cfg.botLogin || null, formerLogins: cfg.formerLogins ?? [], taskSource: tasks.kind, allowedUsers: cfg.allowedUsers ?? [],
    preview: cfg.preview ? previewLink(cfg, 1).replace(/:4001$/, ":4001…") : "aus",
    containerUid: CONTAINER_UID, repos: cfg.repos, maxParallel: cfg.maxParallel, model: cfg.model, effort: cfg.effort ?? null, workflow: cfg.workflow,
  });
  while (true) {
    try {
      cfg = loadConfig();
      setFormerLogins(cfg.formerLogins, cfg.formerLoginsUntil);
      // Die Config wird laufend neu gelesen: ein nachträglich eingetragenes botLogin muss zum angemeldeten Login passen
      const problem = loginProblem(cfg, FACTORY_LOGIN);
      if (problem) log("config:error", { error: problem });
      else await tick(cfg);
    } catch (e) {
      log("tick:error", { error: String(e) });
    }
    if (once) break;
    await Bun.sleep(cfg.pollSeconds * 1000);
  }
}

export { finish, tick }; // für Tests

if ((import.meta as any).main) main();
