Role: Senior NestJS engineer in the PayLink repo (NestJS 11, TypeScript, Jest, Node 24).

Context: Add OpenAPI/Swagger for the Phase 2 requirement "at least 20 REST endpoints documented with OpenAPI". Create branch feat/swagger from origin/main (`git fetch origin` first; never commit to main, never touch other branches). Read src/main.ts, src/app.module.ts, nest-cli.json (create it only if missing), package.json, docs/decisions.md and docs/CONTRACTS.md first. Do not touch prisma/, .github/workflows or any module code.

Task:
1. `npm i @nestjs/swagger` (the only new dependency).
2. src/main.ts: build a DocumentBuilder with title "PayLink API", version "1.0", then serve Swagger UI at /docs and the JSON at /docs-json. Keep the existing bootstrap behaviour (port, etc.) unchanged.
3. nest-cli.json: enable the @nestjs/swagger compiler plugin under compilerOptions.plugins, so any class in a *.dto.ts file and every controller is documented automatically. Keep existing nest-cli.json settings.
4. Put the document-building code in a small class (src/swagger/swagger-setup.ts) with a static method that takes the INestApplication, so main.ts only calls it and the test can reuse it.
5. Test (Jest, written first): create a Nest testing app containing HealthController, call the same setup class, and assert the generated document has the path "/health" with a get operation, and that the document title is "PayLink API". Add a second test that asserts /docs-json responds 200 with supertest only if supertest is already a dependency; otherwise skip it and say so in the report.

Constraints: no comments in code; class-based; additive edits; no new dependencies except @nestjs/swagger; do not commit the untracked .agents, .claude, .windsurf, PDFs or skills-lock.json.
Commits: separate commits in this order: "test: failing swagger document test (red)", "feat: swagger setup and compiler plugin (green)", "refactor: swagger setup", then "docs: swagger decision and contract". End every commit message with "(AI: opencode)". Do not push.

Logging before the final commit:
- Save this prompt verbatim to docs/prompts/swagger.md.
- docs/prompt-log.md: append one row in the existing 7-column format (<br> for line breaks): today's date, Author Eyad, Stage DevOps, Tool "opencode (state the model you run as)", Prompt = the Role, Context and Task header lines plus "Full prompt: docs/prompts/swagger.md", Summary of answer, Verdict listing truthfully every mistake you made and corrected, ending "Pending: Eyad's review".
- docs/decisions.md: add a decision numbered after the highest existing D-number: Swagger through the compiler plugin instead of per-field decorators; controller owners add @ApiTags, and @ApiHeader for x-user-id and Idempotency-Key where used; UI at /docs, JSON at /docs-json.
- docs/CONTRACTS.md: dated row stating /docs and /docs-json exist and that all *.dto.ts files must use the *.dto.ts suffix to be picked up.
- docs/process-log.md: dated entry under Eyad.

Verification: npm run lint, npm test and npm run build pass. Start the app once and confirm GET /docs-json returns JSON containing "/health" (stop the app afterwards).
Output: files changed, test count, deviations, open questions. Do not push.