# Interactive Labs

Each file here is one **lab**. There are two kinds, set by the `kind` field:

| `kind` | What the learner does |
|---|---|
| `incident-replay` (default) | Watches an intrusion unfold, then defends it in Break the Chain |
| `triage` | Reads real tool output and decides what actually matters |

A file with no `kind` is treated as `incident-replay`, so labs authored before
the triage type existed keep working unchanged.

---

## Incident-replay labs

An incident-replay lab is an interactive, machine-speed replay of an intrusion
timeline, rendered at `/labs/<slug>` on the website. A learner presses
play and watches the attack chain fall one trust boundary at a time: nodes
ignite as the agent reaches them, phase-activity bars fill, and the action
counters climb.

Labs are plain JSON, so you can contribute a whole new incident without touching
application code. CI validates every file (`pnpm validate:content` in
`website/`), so you get immediate feedback on structure.

## Two kinds of lab

- **Real incidents** (`"fictional": false`) must cite a public `source` and
  should carry a `disclaimer` making clear it is an *educational reconstruction*
  of public reporting — not a byte-for-byte forensic record. Do not invent
  non-public specifics. Use representative, clearly-illustrative commands.
  Every claim about the incident should come from a source the lab cites. When
  one `source` is not enough, list the others in `additionalSources`; the lab
  page shows them under the main source as "Also cited". Where no source says
  how a step happened, say so in the `disclaimer` and the step's `detail`
  rather than filling the gap with the usual technique.
- **Fictional training labs** (`"fictional": true`) invent the whole scenario.
  Use these to teach a pattern (shadow IT, cloud pivots, supply-chain) without
  any real-world sensitivity. Invented company names only.

## Headline figure (real incidents only)

A real-incident lab may carry one `figure`: the number its card leads with,
such as how many records or buckets were reached. It must be a number a
source the lab **already cites** states in so many words. The one exception is
adding up figures the source states for the same measure (100 million in the US
plus 6 million in Canada is 106M people); say so in `locator`. Do not compute
one from dates, round a hedged estimate into a fact, or take it from press
coverage the lab does not cite. If the cited source gives no number, leave
`figure` out; the card shows none.

```jsonc
"figure": {
  "value": "~17,600",                       // as the card shows it
  "label": "attacker actions recovered",    // what it counts
  "sourceUrl": "https://...",               // a source the lab cites (see below)
  "quote": "Our forensic reconstruction covers ~17,600 attacker actions ...",  // the source's words
  "locator": "Table 2, row 3"               // optional: where to find the quote
}
```

The validator rejects a `figure` on a fictional lab, and one whose `sourceUrl`
is not the lab's `source` url, one of its `additionalSources`, or a link in its
`summary`. `quote` is for the
reviewer: it lets anyone find the number in the source without trusting the
card. When the number refers to something other than the incident the replay
shows, the `label` says so.

## File format

```jsonc
{
  "slug": "my-incident",            // matches the filename and the URL
  "title": "...",
  "subtitle": "...",
  "category": "Incident Replay",
  "difficulty": "beginner|intermediate|advanced",
  "estimatedMinutes": 15,
  "fictional": true,
  "source": { "label": "...", "url": "https://..." },   // required if not fictional
  "additionalSources": [ { "label": "...", "url": "https://..." } ],  // optional; further sources cited
  "figure": { ... },                 // optional, real incidents only; see above
  "disclaimer": "...",
  "summary": "markdown overview shown above the replay",

  "stages": [ { "id": "stage-1", "name": "...", "note": "..." } ],

  "phases": [
    // Attacker activity categories. `total` is OPTIONAL — see
    // "Action counts vs. event counts" below.
    { "id": "recon", "label": "recon", "note": "...", "total": 1200 }
  ],

  "nodes": [
    // Attack-chain graph. A node ignites when an event lists it in `ignites`.
    { "id": "ct-logs", "stageId": "stage-1", "group": "Public internet",
      "label": "Certificate transparency", "sub": "forgotten subdomains" }
  ],

  "edges": [ { "from": "ct-logs", "to": "staging-app", "label": "forgotten host" } ],

  "events": [
    // The timeline. Playing the lab advances a playhead across these in order.
    {
      "id": "e01",
      "t": "2026-03-15T08:00:00Z",   // within [meta start, meta end], ascending
      "phaseId": "recon",             // must match a phase id
      "stageId": "stage-1",           // must match a stage id
      "actions": 700,                 // OPTIONAL — only with phase totals
      "title": "Certificate-transparency sweep",
      "detail": "One or two sentences of narration.",
      "blastRadius": "public internet",
      "ignites": ["ct-logs"],         // node ids reached at this event (optional)
      "commands": ["curl -s 'https://crt.sh/?q=%25.example'"]  // representative (optional)
    }
  ],

  "lessons": [ "Defensive takeaway one.", "Defensive takeaway two." ]
}
```

## Action counts vs. event counts

A replay measures progress one of two ways, and the lab's data decides which:

- **Action-counted** — every phase declares a `total` and every event declares
  `actions`. Use this **only** when the incident's responders published action
  telemetry you can cite. The UI then counts "attacker actions".
- **Event-counted** — no phase declares a `total` and no event declares
  `actions`. The replay counts its own timeline steps instead, and the UI says
  "timeline steps". **This is the right default for most real incidents**,
  because the public record usually supports a sequence of events but not a
  per-step action tally.

Do not invent action counts to make a replay look more forensic than its
sources are. Mixing the two modes is rejected by the validator.

| | Action-counted | Event-counted |
|---|---|---|
| `phases[].total` | required on every phase | omitted everywhere |
| `events[].actions` | required on every event | omitted everywhere |
| `totalActions` | optional | not allowed |
| UI label | "attacker actions" | "timeline steps" |

## Validation rules (enforced in CI)

- `slug` matches the filename (`<slug>.json`)
- `difficulty` is one of `beginner` / `intermediate` / `advanced`
- If `fictional` is `false`, a `source` with a `url` is required
- `additionalSources`, when set, is a non-empty list of `{ label, url }` with
  http(s) urls, and needs a main `source`
- A `figure` needs `value`, `label`, `sourceUrl` and `quote`; it is rejected on
  fictional labs and when `sourceUrl` is not a source the lab already cites
- Every event's `phaseId` and `stageId` reference a declared phase/stage
- Every id in an event's `ignites` references a declared node
- Every edge `from`/`to` references a declared node
- Event timestamps are strictly ascending
- Either **every** phase declares a `total` or **none** do
- In action-counted labs, the sum of each phase's event `actions` equals its `total`
- In event-counted labs, no event may declare `actions` and `totalActions` is rejected

## Writing a good replay

- Make the **noisy middle** visible — recon and staging usually dwarf exfil, and
  that shape is itself a lesson. Let the action counts tell that story.
- Give each event a single clear idea; the `detail` is one or two sentences.
- Ground `lessons` in the specific links of *this* chain, not generic advice.


---

## Triage labs

Running the tools is the easy part; reading the output is the skill. A triage
lab shows realistic tool output and asks the learner to make the calls a real
assessment demands — what to look at first, what's noise, what to do next.

```jsonc
{
  "kind": "triage",
  "slug": "my-triage-lab",
  "title": "...",
  "subtitle": "...",
  "category": "Triage Exercise",
  "difficulty": "beginner|intermediate|advanced",
  "estimatedMinutes": 15,
  "fictional": true,
  "disclaimer": "...",              // required in spirit for synthetic output
  "summary": "markdown intro",
  "brief": "The scenario framing shown above the evidence.",
  "passingScore": 70,               // optional, defaults to 70

  "artifacts": [
    {
      "id": "httpx",                // unique within the lab
      "label": "httpx",             // shown on the tab
      "command": "httpx -l subs.txt -silent -status-code -title",
      "language": "text",
      "content": "https://www.example.test  [200] [Home] [nginx]\n..."
    }
  ],

  "questions": [
    {
      "id": "q1",
      "prompt": "Which host should you look at first?",
      "type": "single",             // "single" | "multi"
      "artifactIds": ["httpx"],     // optional — links to the evidence
      "options": ["...", "..."],
      "correct": [1],               // zero-based; exactly one for "single"
      "explanation": "Why, in terms a learner can reuse next time."
    }
  ],

  "lessons": ["Takeaway one.", "Takeaway two."]
}
```

### Findings report (optional)

Add a `report` block and a learner who passes the lab can write their decisions
up as a findings report. They sort each finding into fix now, fix next, backlog
or leave out, then write up the first two groups in their own words. The
example is shown only once their report is finished. Fictional labs only,
because the exported report says that the company is invented.

```jsonc
"report": {
  "organisation": "Example Freight",
  "exampleSummary": "Two or three sentences a manager could act on.",
  "findings": [
    {
      "id": "old-ci-server",
      "title": "Old build server exposed",       // neutral: don't give away the priority
      "asset": "ci-old.example.test",
      "evidence": {
        "artifactId": "httpx",
        "line": "https://ci-old.example.test  [200] [Dashboard]"  // copied exactly from the artifact
      },
      "example": {
        "priority": "now",                       // now | next | backlog | leave-out
        "why": "Who can reach it and what they'd get.",
        "fix": "What to do."                     // required for now and next
      }
    }
  ]
}
```

### Validation rules (enforced in CI)

- `brief`, a non-empty `artifacts` array, and a non-empty `questions` array
- Artifact ids are unique; every `artifactIds` entry references a real artifact
- `type` is `single` or `multi`; `single` must declare exactly one correct answer
- `correct` holds unique, in-range, zero-based indices
- Every question has an `explanation`
- `passingScore`, when set, is 1–100
- `report`, when set, belongs to a fictional lab. Finding ids are unique, each
  `evidence.line` is a whole line of the artifact it cites, and every example
  has a valid `priority` and a `why`

### Writing a good triage lab

- **Make the output realistic.** Include the boring hosts. If every line is a
  finding, there's no triage to do.
- **Include at least one non-finding** — a 401, a normal SaaS subdomain — so
  learners practise telling findings from evidence of correct configuration.
- **Explain the reasoning, not just the answer.** The explanation should teach a
  rule the learner can apply to output you didn't write.
- **Label synthetic output as synthetic** in the `disclaimer`. Never present
  invented scan results as if captured from a real target.
