# Long-Running Agent Stop Conditions and Unattended Gates

Loaded from `health` Audit Lane Step 1c (long-running flows) and Design Lane step 6 (unattended agent-system gates). Skip the stop-condition audit for projects without a long-running flow.

The project must define explicit stop conditions. An agent that never stops is a budget and safety incident waiting to happen.

Audit for these four hard stop signals; flag the absence of each as a Structural finding:

1. **No progress across two consecutive checkpoints.** Same files touched, same errors logged, no new commits/tests/output. Recommend killing the loop and surfacing the state, not retrying.
2. **Repeated identical failure.** Same stack trace, same error message, same failed assertion three times in a row means the hypothesis is wrong; more attempts will not help.
3. **Cost or token budget exceeded.** Project should declare a per-run budget (tokens, API spend, wall-clock minutes). Loop exits when the budget is hit, not when work is done.
4. **External blockers.** Merge conflict on the target branch, dependency lock the agent cannot resolve, missing credential, network unreachable. Any of these halt the loop and ask the user, not retry forever.

The stop conditions should live in tracked project docs (`AGENTS.md`, the loop's launch script, or a dedicated config), not only in the agent's prompt. Prompts are forgettable; tracked config is enforceable. Recommend hooks (PostToolUse on the relevant tools) over prompt instructions when the project supports them: a hook physically cannot be skipped, a prompt instruction can. Confirm the host's hook coverage before recommending one: some runtimes only fire PostToolUse for a subset of tools, so a fixup that must run after file edits belongs on a Stop or session-end hook there instead.

## Unattended Operation Gates

For a self-iterating agent system running unattended, audit these four gates alongside the stop signals above. Each gate must name its check method and its failure-handling path; flag a gate without either as a Structural finding.

1. **Data batch acceptance.** If the core report build fails, halt all of the day's tasks — better not to run than to let bad data generate conclusions. Check: report build status / row-count sanity. Persistent absence of reports means L1 (data sensing) is not ready: go back and build the data channel rather than halting every day.
2. **Verify real state, never trust "done".** Item-by-item check that deliverables actually exist: was the proposal document created, was the proposal updated, was the pending-settlement list cleared. Check method per item (query files / query API / query queue). On failure, prompt continuation in the same session; only mark failed and hand to a human when the budget (rounds / wall-clock / token cap, chosen explicitly at design time) is exhausted. This is the evidence ladder's Exercised / Outcome-supported rungs applied to deliverables — Present-only is not done.
3. **Patrol for zombie tasks.** On a timer, reclaim tasks with no heartbeat past a threshold or unfinished past a duration cap (thresholds set at design time), re-run missed batches, and correct "looks complete but has no deliverable" states. Overlaps stop signals 1 and 3 above; the patrol is the system-level sweep, the stop signals are the per-loop exit.
4. **Unified delivery standard.** Automation only removes the mid-flow wait-for-approval step; products still enter a pending-review queue and review authority stays with the human. Dedup, code-reading, and evidence requirements are identical to the interactive flow.
