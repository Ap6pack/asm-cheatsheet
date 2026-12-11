import { describe, it, expect } from "vitest";
import { extractLabs, validateLab } from "@/lib/content/extractors";
import { getTotalActions } from "@/lib/labs/replay";

interface MutableLab {
  slug: string;
  title: string;
  subtitle: string;
  category: string;
  difficulty: string;
  estimatedMinutes: number;
  fictional: boolean;
  summary: string;
  source?: { label: string; url: string };
  additionalSources?: unknown;
  figure?: Record<string, unknown>;
  stages: { id: string; name: string }[];
  kind?: "incident-replay";
  phases: { id: string; label: string; total: number }[];
  nodes: { id: string; stageId: string; group: string; label: string }[];
  edges: { from: string; to: string; label?: string }[];
  events: {
    id: string;
    t: string;
    phaseId: string;
    stageId: string;
    actions: number;
    title: string;
    blastRadius: string;
    ignites?: string[];
  }[];
  lessons: string[];
}

function makeValidLab(): MutableLab {
  return {
    slug: "sample",
    title: "Sample",
    subtitle: "sub",
    category: "Incident Replay",
    difficulty: "beginner",
    estimatedMinutes: 5,
    fictional: true,
    summary: "s",
    stages: [{ id: "s1", name: "Stage 1" }],
    phases: [{ id: "recon", label: "recon", total: 100 }],
    nodes: [{ id: "n1", stageId: "s1", group: "G", label: "Node 1" }],
    edges: [],
    events: [
      {
        id: "e1",
        t: "2026-01-01T00:00:00Z",
        phaseId: "recon",
        stageId: "s1",
        actions: 100,
        title: "Only",
        blastRadius: "sandbox",
        ignites: ["n1"],
      },
    ],
    lessons: ["l"],
  };
}

describe("validateLab", () => {
  it("accepts a valid lab", () => {
    expect(() => validateLab(makeValidLab(), "sample.json")).not.toThrow();
  });

  it("rejects a bad difficulty", () => {
    const lab = { ...makeValidLab(), difficulty: "expert" };
    expect(() => validateLab(lab, "t.json")).toThrow(/difficulty/);
  });

  it("requires a source when not fictional", () => {
    const lab = { ...makeValidLab(), fictional: false };
    expect(() => validateLab(lab, "t.json")).toThrow(/source/);
  });

  it("rejects an event referencing an unknown phase", () => {
    const lab = makeValidLab();
    lab.events[0].phaseId = "ghost";
    expect(() => validateLab(lab, "t.json")).toThrow(/unknown phaseId/);
  });

  it("rejects igniting an unknown node", () => {
    const lab = makeValidLab();
    lab.events[0].ignites = ["nope"];
    expect(() => validateLab(lab, "t.json")).toThrow(/ignites unknown node/);
  });

  it("rejects an edge referencing an unknown node", () => {
    const lab = makeValidLab();
    lab.edges = [{ from: "n1", to: "ghost" }];
    expect(() => validateLab(lab, "t.json")).toThrow(/unknown node/);
  });

  it("rejects out-of-order timestamps", () => {
    const lab = makeValidLab();
    lab.phases[0].total = 200;
    lab.events.push({
      id: "e2",
      t: "2025-12-31T00:00:00Z", // earlier than e1
      phaseId: "recon",
      stageId: "s1",
      actions: 100,
      title: "Back in time",
      blastRadius: "sandbox",
    });
    expect(() => validateLab(lab, "t.json")).toThrow(/ascending order/);
  });

  it("rejects when event actions do not sum to the phase total", () => {
    const lab = makeValidLab();
    lab.phases[0].total = 999; // events only sum to 100
    expect(() => validateLab(lab, "t.json")).toThrow(/events sum to/);
  });

  it("enforces the filename/slug match", () => {
    expect(() => validateLab(makeValidLab(), "other.json", "other")).toThrow(
      /filename/
    );
  });
});

describe("validateLab figure", () => {
  const SOURCE = "https://example.test/report";
  function realLab(): MutableLab {
    const lab = makeValidLab();
    lab.fictional = false;
    lab.source = { label: "Report", url: SOURCE };
    lab.summary = "See the [follow-up](https://example.test/follow-up).";
    return lab;
  }
  const figure = (over: Record<string, unknown> = {}) => ({
    value: "700+",
    label: "buckets listed",
    sourceUrl: SOURCE,
    quote: "more than 700 buckets",
    ...over,
  });

  it("accepts a figure from the lab's source", () => {
    const lab = realLab();
    lab.figure = figure();
    expect(validateLab(lab, "t.json").figure?.value).toBe("700+");
  });

  it("accepts a figure from a source linked in the summary", () => {
    const lab = realLab();
    lab.figure = figure({ sourceUrl: "https://example.test/follow-up" });
    expect(() => validateLab(lab, "t.json")).not.toThrow();
  });

  it("rejects a figure from a source the lab does not cite", () => {
    const lab = realLab();
    lab.figure = figure({ sourceUrl: "https://example.test/elsewhere" });
    expect(() => validateLab(lab, "t.json")).toThrow(/already cites/);
  });

  it("accepts a figure from one of the lab's additional sources", () => {
    const lab = realLab();
    lab.additionalSources = [{ label: "Court opinion", url: "https://example.test/opinion" }];
    lab.figure = figure({ sourceUrl: "https://example.test/opinion" });
    expect(() => validateLab(lab, "t.json")).not.toThrow();
  });

  it("rejects a figure without the source's wording", () => {
    const lab = realLab();
    lab.figure = figure({ quote: " " });
    expect(() => validateLab(lab, "t.json")).toThrow(/figure\.quote/);
  });

  it("rejects a figure on a fictional lab", () => {
    const lab = makeValidLab();
    lab.figure = figure();
    expect(() => validateLab(lab, "t.json")).toThrow(/real incidents only/);
  });
});

describe("validateLab additionalSources", () => {
  function realLab(): MutableLab {
    const lab = makeValidLab();
    lab.fictional = false;
    lab.source = { label: "Report", url: "https://example.test/report" };
    return lab;
  }

  it("accepts a list of labelled http(s) sources", () => {
    const lab = realLab();
    lab.additionalSources = [{ label: "Letter", url: "https://example.test/letter" }];
    expect(validateLab(lab, "t.json").additionalSources).toHaveLength(1);
  });

  it("rejects additional sources without a main source", () => {
    const lab = makeValidLab();
    lab.additionalSources = [{ label: "Letter", url: "https://example.test/letter" }];
    expect(() => validateLab(lab, "t.json")).toThrow(/needs a main "source"/);
  });

  it("rejects an empty list", () => {
    const lab = realLab();
    lab.additionalSources = [];
    expect(() => validateLab(lab, "t.json")).toThrow(/non-empty array/);
  });

  it("rejects an entry without a label or with a non-http url", () => {
    for (const bad of [{ label: " ", url: "https://example.test/x" }, { label: "X", url: "ftp://example.test/x" }]) {
      const lab = realLab();
      lab.additionalSources = [bad];
      expect(() => validateLab(lab, "t.json")).toThrow(/label and an http\(s\) url/);
    }
  });
});

describe("extractLabs (real content)", () => {
  const labs = extractLabs();

  it("loads the shipped labs", () => {
    expect(labs.length).toBeGreaterThanOrEqual(2);
  });

  it("every lab's event actions sum to its phase totals", () => {
    for (const lab of labs.filter((l) => l.kind === "incident-replay")) {
      const perPhase: Record<string, number> = {};
      for (const e of lab.events) {
        perPhase[e.phaseId] = (perPhase[e.phaseId] ?? 0) + (e.actions ?? 0);
      }
      for (const p of lab.phases) {
        if (p.total !== undefined) expect(perPhase[p.id] ?? 0).toBe(p.total);
      }
    }
  });

  it("the flagship incident totals ~17,600 actions", () => {
    const flagship = labs.find(
      (l): l is Extract<typeof l, { kind: "incident-replay" }> =>
        l.kind === "incident-replay" &&
        l.slug.startsWith("frontier-lab-agent-intrusion")
    );
    expect(flagship).toBeDefined();
    expect(getTotalActions(flagship!)).toBe(17613);
    expect(flagship!.fictional).toBe(false);
    expect(flagship!.source?.url).toContain("huggingface.co");
  });

  it("headline figures appear only where a cited source states them", () => {
    const figures = Object.fromEntries(
      labs.filter((l) => l.figure).map((l) => [l.slug, l.figure!.value])
    );
    expect(figures).toEqual({
      "capital-one-ssrf-2019": "106M",
      "codecov-bash-uploader-2021": "108",
      "frontier-lab-agent-intrusion-2026-07": "5",
      "zeabur-shared-cluster-2026-08": "3.2M",
    });
  });

  it("every real (non-fictional) lab cites a source", () => {
    for (const lab of labs) {
      if (!lab.fictional) {
        expect(lab.source?.url).toBeTruthy();
      }
    }
  });
});
