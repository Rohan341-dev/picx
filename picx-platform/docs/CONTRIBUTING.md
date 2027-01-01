# Contributing to picX

## Ground rules

1. **No fake functionality.** Placeholder buttons, mock APIs, hardcoded
   demo data and unimplemented "coming soon" claims (other than clearly
   labelled roadmap notes in docs) are not acceptable.
2. **No invented cryptography.** Encryption work uses maintained, audited
   libraries (Signal Protocol). Never write your own primitives.
3. **Never claim E2EE** until `docs/ENCRYPTION.md`'s definition-of-done
   checklist is complete.
4. **Environment-driven config** — no secrets in code, no secrets in logs.
5. **Do not force Docker** on local development; native services are the
   default.

## Getting started

Follow `docs/DEVELOPMENT.md`. Before opening a change:

```bash
pnpm typecheck        # all TS projects
pnpm test:backend     # Django suite
pnpm build:web        # Next.js production build
```

## Making changes

### Backend (Django)

- One domain app per responsibility; keep `picx_backend/` to wiring
  (settings, urls, asgi, cross-cutting helpers).
- Every model change ships with a generated migration, committed.
- Add tests next to the code (`apps/<app>/tests.py`) using
  `rest_framework.test.APITestCase`.
- API routes stay under `/api/v1/` and keep the shared error envelope
  (`{"error": {"code", "details"}}`).

### Web / mobile

- Reuse `@picx/design-tokens`, `@picx/api-types`, `@picx/validation`,
  `@picx/shared-utils` instead of duplicating constants or DTOs.
- Forms validate with the shared Zod schemas and surface backend field
  errors.
- Keep visual identity consistent: blue/white brand, light + dark themes.

### Documentation

User-facing behaviour changes update the relevant file in `docs/`
(API, DATABASE, SECURITY, ENCRYPTION, DEVELOPMENT, DEPLOYMENT).

## Commits

- Small, focused commits with imperative subjects
  (`Add conversation participant constraints`, not `fixed stuff`).
- Separate refactors from behaviour changes.
- Do not commit `.env`, virtualenvs, `node_modules`, or build output.

## Pull requests

1. Branch from `main`.
2. Describe *what* changed and *why*, plus how it was verified
   (commands run, outputs observed).
3. Ensure all checks above pass.
4. Call out any security, privacy or encryption implications explicitly.

## Review focus

Reviewers should specifically check:

- is anything pretending to work that does not?
- are secrets or message payloads logged?
- do web and mobile share one contract (no divergent DTOs)?
- are migrations safe to apply on existing data?
