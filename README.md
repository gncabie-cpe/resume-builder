# resume-builder

Keep one tagged Markdown "master profile" and generate a resume tailored to any role in one command. No more editing 14 PDFs by hand.

## How it works

Every bullet in the profile starts with role tags:

```markdown
- [qa, web] Wrote Playwright tests covering add, edit and delete.
- [all] Example Certificate (2026)
```

Run the builder with a role, and it keeps only the lines tagged with that role or `all`. It skips any line containing `TODO`, so unfinished bullets never reach a real resume.

## Usage

Needs [Node.js](https://nodejs.org) 18 or newer. No packages to install.

```bash
node build-resume.js sample-profile.md qa
node build-resume.js sample-profile.md web --out output
node build-resume.js my-profile.md qa --refs   # include references
```

It writes a `.md` and a `.html` file into `output/`. Open the `.html` in a browser and choose **Print → Save as PDF**.

## Profile format

See [`sample-profile.md`](sample-profile.md). It's all made-up data.

| Section | Format |
|---|---|
| Front matter | `name:`, `email:`, `phone:`, `location:`, `linkedin:`, `github:`, `portfolio:` |
| Headlines, Summaries | `- [role] text`. The first one tagged with the exact role is used |
| Experience, Projects | `### Title`, then `- dates:`, `- tags:`, `- stack:`, `- link:` and tagged bullets |
| Skills | `- **Group** [roles]: skill, skill` |
| Other sections | `- [roles] text` |

## Privacy

Keep your real profile **outside** this repo. `.gitignore` also blocks `master-profile.md` and `*-private.md` in case one is copied in by mistake.

## Ideas for next versions

- Unit tests for the parser
- A Word (.docx) export
- Pick bullets by keywords from a job post
