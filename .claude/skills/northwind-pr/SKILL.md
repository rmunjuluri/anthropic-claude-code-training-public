---
name: northwind-pr
description: Write the pull request description for the current branch in the team's required format (title, what changed, how I verified it, acceptance criteria, deliberately not done). Use when the user asks to write or draft a PR description, or invokes /northwind-pr.
---

# /northwind-pr

Write the pull request description for the work on the current branch, in the team's required format.

The reviewer reads this before the diff. It has to be accurate before it is anything else: a description that claims more than was done is worse than a short one.

## 1. Read before you write

Do all of this first. Write nothing until you have.

- **The branch diff.** `git diff main...HEAD --stat`, then the diff itself. If the base is not `main`, use the branch the PR will target.
- **The git log.** `git log main..HEAD --oneline`, for how the work was sequenced.
- **The ticket.** Take the ID from the branch name (`NWP-101-export-options` becomes `NWP-101`) and read `docs/tickets/<ID>.md`. Copy its acceptance criteria exactly; do not paraphrase them.
- **The spec, if one exists** in `docs/specs/`, so you can say where the build departed from the plan.

If there is no ticket file for the branch, say so and ask the user for the criteria. Do not invent them.

## 2. Establish what was verified

Before drafting "How I verified it", find out what was actually run.

- Look in this conversation for commands that were run and what they printed.
- For anything you want to cite that was not run yet, run it now if it is safe to (`npm test`, the linter, a type check) and use the real output.
- Anything that could not be run, or was not, goes in the "Not run" list. It does not go in the verified list.

## 3. Write the description

Use exactly these sections, in this order.

### Title

`<TICKET-ID>: <what it does>`

The summary is plain language and says what the app can do now, for example `NWP-101: let ops choose export columns and scope`. Not "implement export functionality".

### What changed

One short paragraph in plain language. What can the app do now that it could not before, and for whom? Not a file list: the diff already is one.

### How I verified it

The actual commands that were run, each with what it output.

- Quote the real result line, for example `npm test: 3 files, 35 tests passed`.
- For manual checks, say what you did and what appeared: the URL, what you clicked, what you saw.
- Add a **Not run** line for anything that matters but was not run (a production build, a browser check, a test you meant to write).

### Acceptance criteria

The ticket's checkboxes, copied verbatim.

- Tick a box only when you found the code that satisfies it and it was checked.
- If a criterion is partly met, leave it unticked or mark it partial, and add a note saying which part is done and which is not.
- If a criterion is not met, say so. Do not leave it out.

### Deliberately not done

Everything that was out of scope or left for a follow-up: unfinished stretch goals, problems noticed in passing but not fixed (name the file and the cause), trade-offs, and known rough edges. If there is nothing, write "Nothing." rather than leaving the section out.

## 4. Offer to open it

Print the finished description. Write it to a temp file and offer:

```bash
gh pr create --title "<title>" --body-file <file>
```

Ask before running it. Opening a pull request is the user's call, not yours.

## Rules

- **Never claim a verification step that was not run.** Not a test, not a build, not a click in the browser. If you did not run it, it is not in "How I verified it". This is the one rule with no exceptions.
- **Never report output you did not see.** Do not write a test count, a status code, or a row count from memory or from what you expect it to be.
- **Never tick an acceptance criterion because it was intended.** Tick it because the code satisfies it and you checked.
- **Never leave an unmet or partial criterion out.** Report it with a note.
- **Never drop a section or leave a placeholder** such as `TBD` or `<!-- ... -->`.
- **Do not write a file list in "What changed".** Plain language only.
- **No emoji, no filler, no summary of the summary.** Short paragraphs and real bullets, so it can be skimmed.
- **Do not open, push, or merge** anything without the user saying so.
