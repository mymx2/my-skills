# Release Worthiness And Ship Follow-through

Loaded from `check` Mode Picker for "is this worth a release", for plan-execution handoff, and for commit / push / publish / tag / issue-closure follow-through. Ship extends review; it does not replace it.

## Plan Execution Mode

In this mode, do not run a code review. Instead:

1. State which plan is being executed (first heading or summary line).
2. Check for obvious repo drift: run `git status --short --branch -uall` and skim any changed files that contradict the plan. If drift makes the plan unsafe, name the specific conflict and stop.
3. After all items are done, run the project's verification command, following the fallback ladder in `SKILL.md` (Verification): project-named command first, auto-detected script second, explicit evidence limits when neither exists.
4. Transition automatically into Ship / Release Follow-through below if the project context or current thread indicates review-then-ship.

## Default Continuation (review-then-ship)

When the project's `AGENTS.md` or the current thread explicitly asks to "commit after review", "ship if green", or equivalent, transition directly from review to the Ship / Release Follow-through flow below after a clean review. The AGENTS.md rule counts only when it names this action and goal; a general instruction to test thoroughly does not authorize commit or push. Do not ask again. State "proceeding to ship" before acting.

## Release Worthiness Analysis

This is the canonical flow for the release-worthiness verdict and ship follow-through. The Launch Readiness section below holds the staged-rollout, error-budget, rollback, and post-launch checks beyond this gate.

Classify every commit since the last published tag (the tag is the baseline, not a local VERSION file), then output:

- **Commit summary**: N feat, N fix, N chore since last release
- **Verdict**: release / skip (one line)
- **Recommended version bump**: patch (fixes only), minor (feat present), major (breaking change)
- **Key risk**: one sentence on the biggest risk in this batch

If the verdict is "release", offer to transition into Ship mode.

## Ship / Release Follow-through

Treat an explicitly authorized chain such as review, fix, verify, commit, push, and public follow-through as one delivery ledger. Do not return control between its internal stages while safe authorized work remains. A local commit is not completion when push was included, and a no-op push is not completion when intended local changes remain uncommitted. Do not create an empty commit when the intended scope is already clean; prove the clean/up-to-date state instead. If a security review or scan ran and produced findings, report the fixes and verification, then halt before stage/commit/push/PR/merge/release/deploy until the user sends a new message after the fix summary. A clean scan does not block the normal authorized chain.

This mode extends review; it does not skip review. Select every delivery surface the authorized request covers before running gates, and apply the union of their steps:

- **Commit/push:** inspect the intended diff, run its required checks, synchronize tracked generated outputs, and follow steps 4-5. Verify the remote SHA and relevant CI after push. Do not require a tag, release notes, registry publication, or uploaded assets unless the change or project rules make them part of this task.
- **Release readiness, packaging, or publication:** apply steps 1-3, then the authorized delivery steps.
- **Public replies, issue closure, or reactions:** apply the matching steps 6-7 against the actual delivery channel. Commit/push authorization alone does not authorize these actions.

Apply only the steps of the selected surfaces; step 8 applies whenever a network or API operation fails:

1. Extract release rules from public project context: README, manifests, CI workflows, release notes, package scripts, changelogs, and explicit user instructions in the current thread.
2. Fill the Release Gate 2.0 matrix from the `project-context` reference. Seed the deterministic rows with `python3 <skill-base-dir>/scripts/release_gate.py --root <project>` (worktree state, remote sync, tag baseline, version field sync, changelog mention) and paste its status lines as evidence; the remaining rows (generated artifacts, package/archive contents, release assets, registry/appcast/CI, public issue/PR state) stay judgment calls with their own evidence.
3. Verify generated or bundled outputs, version fields, release notes, package contents, and required artifacts are in sync. Prefer dry-run commands when the ecosystem provides them. When drafting release notes or update-feed copy, follow `write` and its release-note mode; for Chinese copy, load its zh release-notes rules before the first draft, not after a tone complaint -- translation-flavored Chinese notes are a defect, not a polish item.
   Before drafting release notes, read the repo's previous published release (`gh release view` the latest tag) and preserve its title convention, per-item length, and language layout. Treat its item count as history, not a target: use the smallest complete set of distinct user outcomes in the candidate artifact.
   Generated deliverables include tracked archives, ignored dist files, appcasts, site/download copy, registry packages, checksums, and release assets. If project docs require them, regenerate, inspect, and stage or upload them explicitly even when they are ignored by git; do not infer readiness from source-only tests. For remote assets, prefer downloading or reading back the published artifact and comparing entries, checksums, or manifest contents; release page text, file size, or workflow success alone is not artifact proof.
   If the project has preview, beta, nightly, stable, or App Store lanes, name the lane explicitly. Do not use a preview or beta artifact to claim stable release readiness, and do not touch stable appcast, registry, or download surfaces when the requested lane is preview-only unless project docs require it.
   Classify each change by deployment surface before concluding what is live: code that ships inside a packaged artifact (app binary, bundled CLI, release archive) reaches users only at the next release, while sites, serverless functions, CDN config, and infrastructure deploy automatically when the default branch updates. One batch of changes can be unreleased on the first surface and already in production on the second; state each surface separately instead of letting "not released yet" cover auto-deployed code.
4. Commit only intended files under the Worktree Safety Preflight in `SKILL.md` (HEAD and status re-read before commit and again before push), and serialize git operations so index locks or overlapping adds do not corrupt the workflow.
5. Push, publish, tag, or create a release only when the user has explicitly approved that action. Before the first push in a project, check `git remote -v`, the current branch, and the authenticated identity; when the user names an exact account, verify the authenticated service identity immediately before the first remote write and stop on mismatch; never substitute another account silently. If auth, OTP, CI, registry, or network state blocks the operation, pause and report the exact blocker.
6. For issue/PR follow-through, confirm the item identity with the host's read command before posting. On GitHub, use `gh issue view` or `gh pr view`; on other hosts, use the CLI/API named by project docs or the current request. Use the `public-reply` reference for the maintainer reply template (mention, single thanks, facts, explicit next release or verification step) and its closure criteria.
7. For GitHub release reaction follow-through, only do it when project context or the current thread asks for it. After the release exists and required assets are verified, resolve the release id from the tag, POST every positive release reaction to `repos/<owner>/<repo>/releases/<id>/reactions` with `gh api` or the available GitHub tool, and re-read reactions to confirm. Positive release reactions are `+1`, `laugh`, `heart`, `hooray`, `rocket`, and `eyes`.
8. After network or API failures, re-read the end state instead of assuming success or failure. For an at-most-once operation (publish, tag, release create, payment), a verification timeout is unknown, not failed: a registry can gate a successful upload behind a scan that delays visibility for tens of minutes. Use bounded read-only checks within the project's retry policy; if visibility remains unknown, report the exact unresolved state and stop. Never re-run the publish to make the check pass.

Before handoff, reconcile every authorized item as `done`, `not applicable`, or `blocked`, then re-read the local `HEAD`, target remote ref/SHA, worktree status, CI or published artifact lane, and any public thread changed in this run. Never collapse source, CI, package, deployed channel, and public-thread state into one "done" claim.

### Reworked Or Cancelled Release Gate

Activate this gate when a release candidate was cancelled, a preview or beta had repeated bug-fix churn, or the user asks whether a delayed release is finally safe. Load the `release-surfaces` reference (Reworked Or Cancelled Release Gate): review from the last public stable tag through `HEAD` by shipped risk surface, and output two decisions, whether the preview keeps taking user testing and whether stable release prep can start.

Lead the verdict with an explicit go / no-go (ship, or the named blockers), then the concrete shipped state: commit hash, tag, release URL, registry/version result, pushed branch, release asset state, release reaction state, issue/PR state, and any remaining blockers. Omit fields that do not apply.

## Launch Readiness

Use below the Release Gate when the change is production-bound; each item is a gate, not advice.

- **Pre-launch:** tests, build, lint/type check pass; security audit clean and no secrets in code or history; input validated; auth checked; security headers, rate limiting, and CORS set; Core Web Vitals in "Good"; no N+1 in critical paths; images optimized, queries indexed, caching configured, and bundle within budget; keyboard and screen-reader paths work; focus managed; env vars, migrations, DNS/SSL/CDN, logging, and health checks ready; README, API docs, changelog, and ADRs current; no debug output in the production build.
- **Staged rollout:** staging full suite and smoke → production behind a flag OFF → team (24h) → canary 5% (24-48h) → 25/50/100 → full rollout. Advance while error rate stays within 10% of baseline, p95 latency within 20%, no new client-error types, and business metrics neutral or positive; hold at 10-100%, 20-50%, new errors below 0.1% of sessions, or a decline under 5%; roll back above 2x errors, above 50% latency, new errors above 0.1%, or a decline over 5%. Monitor for one week after full rollout, then clean up the flag within two weeks.
- **Feature flags:** name an owner and expiration, avoid nesting, test both states, and remove the flag on schedule; deployment-strategy mechanics live in the `ci-cd` reference.
- **Error budget:** above 20% remaining ships normally; 0-20% allows slow rollouts only; exhausted budget freezes feature work for reliability; a high burn rate during canary is a hold.
- **Rollback:** name trigger conditions (2x error rate, latency threshold, user reports, data-integrity damage, security finding), the steps (disable flag or redeploy previous), database migration and cleanup, and time targets (flag under 1 min, redeploy under 5 min, database under 15 min).
- **First hour:** health endpoint 200; no new error types; latency normal; critical flow checked manually; logs flowing; rollback mechanism verified.

## Ship Decision (GO / NO-GO)

For a production-bound release, run the review dimensions in parallel when the agent facility allows, then merge them in the main session; keep the fan-out flat (personas never invoke other personas). Skip the parallel fan-out only when the change touches 2 files or fewer, is under 50 lines, and does not touch auth, payments, data access, or config/env.

Merge the review findings into one verdict:

```markdown
## Ship Decision: GO | NO-GO

### Blockers (must fix before ship)

- [source + file:line]

### Recommended fixes (should fix before ship)

- [source + file:line]

### Acknowledged risks (shipping anyway)

- [risk + mitigation]

### Rollback plan

- Trigger conditions / procedure / recovery-time objective
```

No rollback plan, no GO. Any Critical finding defaults to NO-GO unless the user explicitly accepts the risk. The merge happens in the main session, not inside a persona.

## Red Flags

- Deploying without a rollback plan or monitoring/error reporting
- Big-bang releases with no staging
- Feature flags with no owner or expiration
- Shipping a high-risk change late on a Friday without on-call coverage

## Platform Operations

Use the platform tool that matches the project. For GitHub projects, prefer `gh` or the available GitHub integration and confirm CI passes before merging. For non-GitHub projects, derive the CLI/API from public project docs or the user's explicit platform context; do not force GitHub commands onto other hosts.

Poll CI as structured state, not streamed text: `gh run view <id> --json status,conclusion` (or the host's equivalent). Piping `gh run watch`, test output, or build output through `tail`/`head` swallows the real exit code and can report a failed or still-running run as green.
