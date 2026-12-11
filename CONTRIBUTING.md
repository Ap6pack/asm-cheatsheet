# Contributing

Thanks for helping improve ASM Cheatsheet. This guide covers how to set up the
project, what a good contribution looks like, and how review works.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
To report a vulnerability in this project, follow [SECURITY.md](SECURITY.md)
instead of opening an issue.

## Contents

- [Ways to contribute](#ways-to-contribute)
- [Development setup](#development-setup)
- [Making a change](#making-a-change)
- [Content guidelines](#content-guidelines)
- [Code guidelines](#code-guidelines)
- [Testing standards](#testing-standards)
- [Pull request process](#pull-request-process)

## Ways to contribute

| Contribution | Where it lives | Guide |
|---|---|---|
| Fix an error, a stale command or a broken link | `content/**/*.md` | This document |
| Update or add a tool guide | `content/tools/` | [Content guidelines](#content-guidelines) |
| Add knowledge-check questions | `content/quizzes/` | [content/quizzes/README.md](content/quizzes/README.md) |
| Author an incident-replay or triage lab | `content/labs/` | [content/labs/README.md](content/labs/README.md) |
| Publish a long-form reference page | `content/reference-pages.json` | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#reference-pages) |
| Improve or add an automation script | `content/scripts/`, `content/automation/` | [content/scripts/README.md](content/scripts/README.md) |
| Fix a bug or improve the site | `website/` | [Code guidelines](#code-guidelines) |

For anything bigger than a small fix, such as a new lab, a new module or a
structural change to the site, please
[open an issue](https://github.com/Ap6pack/asm-cheatsheet/issues/new/choose) or
[start a discussion](https://github.com/Ap6pack/asm-cheatsheet/discussions)
first. Agreeing on scope before you write saves everyone time.

## Development setup

**Prerequisites:** Node.js 22 (pinned in [`.nvmrc`](.nvmrc)) and pnpm 10.
With Corepack enabled (`corepack enable`), the right pnpm version is picked
up from `website/package.json`.

```bash
git clone https://github.com/<your-username>/asm-cheatsheet.git
cd asm-cheatsheet/website
pnpm install
cp .env.example .env.local   # optional: every value has a safe default
pnpm dev                     # http://localhost:3000
```

The site reads everything from `content/` at build time. Edit a Markdown or
JSON file and the dev server picks up the change.

## Making a change

1. Fork the repository and create a branch from `main` with a descriptive
   name, for example `fix/amass-install-command` or `content/lab-moveit-2023`.
2. Make your change. Keep each pull request to one concern.
3. Run the checks that apply (see [Testing standards](#testing-standards)).
4. Add an entry under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md) if the
   change is visible to readers or users of the site.
5. Open a pull request and fill in the template.

### Commit messages

Write the subject line in the imperative mood and say what changed for the
reader, not which file you edited:

```text
Cite Codecov's security update in the Codecov lab

The lab dated two steps to January 2021, which neither Codecov report
supports. Move them to 31 January, the first date the report gives.
```

- Subject: 72 characters or fewer, no trailing full stop.
- Body (optional): explain *why*, wrapped at 72 characters.
- Reference issues as `Fixes #123` in the body where relevant.

## Content guidelines

These apply to everything under `content/`.

**Accuracy**

- Test every command you add or change, and note the tool version you tested
  it with if behaviour differs between versions.
- Prefer each tool's official documentation over third-party summaries, and
  link to it.
- For real incidents, every factual claim must come from a source you cite.
  If no source says how something happened, say that rather than filling
  the gap with a likely technique.
- Don't invent statistics, customers, outcomes or quotes. Fictional scenarios
  must be clearly labelled as fictional and use invented organisation names.

**Safety and authorisation**

- Use `example.com` or another reserved domain
  ([RFC 2606](https://www.rfc-editor.org/rfc/rfc2606)) and documentation IP
  ranges ([RFC 5737](https://www.rfc-editor.org/rfc/rfc5737)) in examples.
- Default to passive techniques and conservative rate limits. Mark anything
  intrusive or noisy as such.
- Don't contribute material whose main purpose is attacking third parties. See
  [Security Considerations](content/resources/security_considerations.md).

**Style**

- Write for a practitioner who is short on time: lead with what to do, then
  explain why.
- Use sentence-case headings, and don't put emoji in headings. Some
  existing files parse their headings into site structure, so run
  `pnpm validate:content` after changing any heading.
- Fence every code block and tag its language (`bash`, `python`, `yaml`, ...).
- Use relative links between content files. The site rewrites them to the
  matching page, and links to files that aren't published go to GitHub.

## Code guidelines

These apply to `website/`.

- **TypeScript strictly.** No `any` without a comment explaining why. Fix the
  type rather than suppressing it.
- **Follow the existing structure.** Routes live in `src/app/`, UI in
  `src/components/`, and content parsing and other logic in `src/lib/`. Parsing
  belongs in `src/lib/content/`, never in components.
- **No backend.** The site is a static export. Learner state stays in the
  browser, and new features must not send personal data anywhere.
- **Accessibility.** Interactive elements must work from the keyboard, carry
  accessible names, and respect `prefers-reduced-motion`.
- **Dependencies.** Add a runtime dependency only when there is no reasonable
  way to do without it, and explain the choice in the pull request.

## Testing standards

CI runs every check below on each pull request, and all of them must pass
before merge. Run them locally from `website/`:

| You changed | Run |
|---|---|
| Anything in `content/` | `pnpm validate:content` and `pnpm test` |
| Anything in `website/` | `pnpm typecheck`, `pnpm lint`, `pnpm test` |
| User-facing behaviour | `pnpm test:e2e` as well (first run: `pnpm exec playwright install chromium`) |

For website changes, add or update tests alongside the code:

- Unit and component tests go in `website/src/__tests__/`, mirroring the source path.
- End-to-end tests go in `website/src/e2e/`.
- Content rules that CI should enforce belong in
  `website/scripts/validate-content.ts` or a test under
  `website/src/__tests__/content/`.

For scripts in `content/scripts/` and `content/automation/`:

- Run the script against a target you own, with valid input, invalid input and
  a missing optional tool.
- Bash scripts should pass [ShellCheck](https://www.shellcheck.net/) and use
  `set -euo pipefail`.
- Python scripts should target Python 3.10 or later, read credentials from
  environment variables (never from arguments or files committed to the repository), and
  fail with a clear message when one is missing.

## Pull request process

1. A maintainer reviews every pull request. Expect a first response within a
   week. If you haven't heard anything by then, a polite ping on the pull
   request is welcome.
2. Reviewers may suggest changes. Push follow-up commits to the same branch
   rather than opening a new pull request.
3. Once CI passes and the pull request is approved, a maintainer merges it.
4. Changes go live on the site automatically once they are on `main`.

Contributors are credited in the commit history and on the repository's
[contributors page](https://github.com/Ap6pack/asm-cheatsheet/graphs/contributors).
