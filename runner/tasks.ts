// Software Factory – Aufgabenquelle
// Woher die Aufgaben kommen und wohin Status und Kommentare gehen, steckt hinter einer Schnittstelle.
// Umgesetzt ist bisher nur GitHub Issues. Eine weitere Quelle (z. B. ClickUp) braucht nur eine zweite
// Umsetzung von `TaskSource` und einen Eintrag in `createTaskSource`.
//
// Bewusst NICHT Teil dieser Schnittstelle: Branches, Pull Requests, Vorschau und Board.
// Die gehören zum Code-Hosting und bleiben bei GitHub, egal woher die Aufgabe kommt.
//
// Stand der ersten Stufe: Der Runner spricht nur noch über diese Schnittstelle mit der Aufgabenquelle.
// Im Job-Container meldet `factory-report` Status und Kommentare weiterhin direkt an GitHub.

export type Comment = { author: { login: string } | null; body: string; createdAt: string };
export type Task = {
  number: number; title: string; body: string; url: string;
  /** Wer die Aufgabe angelegt hat (für die Auswertung nach Auslöser) */
  author?: { login: string } | null;
  labels: { name: string }[]; comments: Comment[];
};

/** Anfang des unsichtbaren Markers, mit dem die Factory ihre eigenen Kommentare kennzeichnet. */
export const MARK = "<!-- software-factory:";
const STAGE_PREFIX = "factory:";

/** Status einer Aufgabe, z. B. "review" (bei GitHub das Label factory:review). */
export const stageOf = (task: { labels: { name: string }[] }) =>
  task.labels.map((l) => l.name).find((n) => n.startsWith(STAGE_PREFIX))?.slice(STAGE_PREFIX.length);

export interface TaskSource {
  /** Kurzname der Quelle, landet in der Auswertung (z. B. "github") */
  readonly kind: string;
  /** Login, unter dem die Factory in dieser Quelle schreibt */
  login(): Promise<string>;
  /** Offene Aufgaben, die die Factory bearbeiten soll, älteste zuerst, mit Kommentaren */
  listNewTasks(repo: string, label: string): Promise<Task[]>;
  /** Geschlossene Aufgaben, die noch auf „review" bzw. „staged" stehen (nach dem Merge wird daraus „Fertig") */
  listClosedInStage(repo: string, stage: string): Promise<Task[]>;
  getTask(repo: string, n: number): Promise<Task>;
  /** Setzt den Status und entfernt den vorherigen. Aktualisiert `task.labels` mit. */
  setStage(repo: string, task: Task, stage: string): Promise<void>;
  /** Kommentar der Factory. `stage` landet im Marker, z. B. "failed:build". */
  postComment(repo: string, n: number, stage: string, text: string): Promise<void>;
  readComments(repo: string, n: number): Promise<Comment[]>;
  /** Verknüpft die Aufgabe mit ihrem Pull Request. */
  linkPR(repo: string, n: number, prUrl: string): Promise<void>;
}

/** Führt `gh` mit Argumenten aus und liefert die Ausgabe. Wird übergeben, damit Tests ohne GitHub laufen. */
export type GhExec = (args: string[], input?: string) => Promise<string>;

const FIELDS = "number,title,body,url,author,labels,comments";

export function githubIssues(gh: GhExec): TaskSource {
  return {
    kind: "github",

    async login() {
      return (await gh(["api", "user", "--jq", ".login"])).trim();
    },

    async listNewTasks(repo, label) {
      const tasks: Task[] = JSON.parse(await gh(["issue", "list", "-R", repo, "--label", label, "--state", "open",
        "--json", FIELDS, "--limit", "100"]));
      return tasks.sort((a, b) => a.number - b.number);
    },

    async listClosedInStage(repo, stage) {
      return JSON.parse(await gh(["issue", "list", "-R", repo, "--label", `${STAGE_PREFIX}${stage}`, "--state", "closed",
        "--json", FIELDS, "--limit", "20"]));
    },

    async getTask(repo, n) {
      return JSON.parse(await gh(["issue", "view", String(n), "-R", repo, "--json", FIELDS]));
    },

    async setStage(repo, task, stage) {
      const args = ["issue", "edit", String(task.number), "-R", repo, "--add-label", `${STAGE_PREFIX}${stage}`];
      for (const l of task.labels) {
        if (l.name.startsWith(STAGE_PREFIX) && l.name !== `${STAGE_PREFIX}${stage}`) args.push("--remove-label", l.name);
      }
      await gh(args);
      task.labels = task.labels.filter((l) => !l.name.startsWith(STAGE_PREFIX)).concat({ name: `${STAGE_PREFIX}${stage}` });
    },

    async postComment(repo, n, stage, text) {
      await gh(["issue", "comment", String(n), "-R", repo, "--body-file", "-"], `${MARK}${stage} -->\n${text}`);
    },

    async readComments(repo, n) {
      return JSON.parse(await gh(["issue", "view", String(n), "-R", repo, "--json", "comments"])).comments;
    },

    // GitHub verknüpft selbst: Der PR-Text enthält „Closes #<nummer>" (siehe Playbook), der Branch heißt factory/<nummer>.
    async linkPR() {},
  };
}

export function createTaskSource(kind: string | undefined, gh: GhExec): TaskSource {
  if (!kind || kind === "github") return githubIssues(gh);
  throw new Error(`Unbekannte Aufgabenquelle "${kind}" in der Config (taskSource). Umgesetzt ist bisher nur "github".`);
}
