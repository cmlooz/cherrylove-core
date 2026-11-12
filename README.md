# cherrylove-core

Shared TypeScript package: contract types, API client, validation, sync, tokens, i18n.

Part of **CherryLove**, a private shared space for a couple. This repo holds no product code yet: the first code
comes from step 1 of its implementation plan.

## Source of truth

All requirements, decisions and architecture live in
[cherryLove-docs](https://github.com/cmlooz/cherryLove-docs/blob/main/README.md). The rules for this repo come from: ADR-002 §2 (layout), ADR-003 §3 (codegen, SemVer), ADR-006 (sync engine), ADR-010 (problems), ADR-012 (i18n), ADR-016 (versions).

## Working agreement

- Conventional Commits, 1 commit per step, 1 PR per phase, ≥ 1 test per step (DEC-023).
- Every commit, PR and test cites the REQ / DEC / ADR IDs it implements.
- `main` is protected: PR + green `ci`, rebase merge only (ADR-015, DEC-039).
- Enable the local hook once per clone: `git config core.hooksPath .githooks`.
