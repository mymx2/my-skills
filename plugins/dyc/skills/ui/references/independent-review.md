# Independent Visual Review

Load when a new surface, whole-page redesign, or whole-page polish needs a second pair of eyes. The main agent reads Part A both for the required self-check and for the dispatch protocol; a reviewer subagent reads Part B only. Hand the reviewer this file's absolute path at dispatch time.

## Part A: Dispatch protocol (main agent)

### When to dispatch

| Change                                                                                           | Review                                                                                            |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| New surface, redesign, or a new surface inside an existing app, after self-check on real renders | One scored round; fix by the report, then deliver                                                 |
| Whole-page polish of an existing interface                                                       | One conformance round, no score; compare against the project's design system, not a new direction |
| Bounded fix, single component, spacing or color tweak                                            | No dispatch; the main agent verifies with the bounded-fix contract                                |
| Direction comparison artifacts                                                                   | User decides first; do not send exploration screens to the aesthetic review                       |

A reviewer without isolated execution or image access cannot review: fall back to self-check and write "not independently reviewed" in the handoff. Never score visuals that were not actually rendered.

### Self-check before dispatch

Run these questions yourself before dispatching or handing off a new surface or whole-page change:

- Is the brand or product unmistakable in the first screen?
- Is there one strong visual anchor (real imagery, not a decorative gradient)?
- Can the page be understood by scanning headlines only?
- Does each section have one job?
- Are cards actually necessary, or just default styling?
- Does motion improve hierarchy or atmosphere, or is it ornamental?
- Would the design still feel premium if all decorative shadows were removed?
- Are required real assets present, or are CSS/SVG approximations and placeholder avatars standing in for them?
- Does the first viewport leak placeholder, lorem, or prompt-like copy into visible UI?

Then run the AI Slop Test in the design-reference reference against the first viewport. If a check fails, fix first; do not send a known failure to the reviewer.

### Handoff package

Give: current-version screenshots with viewport labels, motion evidence (frame sequences) or a runnable page, the user's original task, hard constraints (brand assets, locked decisions, the one-sentence north star), and for existing products the project's design system and component constraints. Long pages get a whole-page capture for rhythm plus local captures only where text is unreadable.

Do not give: source code, self-justification, or earlier scores; scoring must be independent.

Evidence must belong to the current version. States and motions untouched by this round may reuse the previous round's files; say which ones were reused. Do not rebuild the whole matrix per round.

### UX walkthrough (when a primary flow exists)

For screens with submit, save, checkout, or multi-step flows, dispatch one additional fresh agent with only the entry point, viewport, credentials, and safety boundaries. Do not give it the expected path or the implementation. It walks one primary path from the real entry to an observable result, marks stuck, wrong-turn, or hesitation points, and returns at most three findings with facts separated from inference. The main agent re-verifies function after fixes; no second UX round is required.

### Handling the report

- If the first item says "redo", return to the direction lock and rebuild that block's skeleton or hero; do not patch item by item.
- Fix in report order, most impactful first. Record the "Keep:" line in the design notes and check against it so fixes do not flatten it.
- Turn high-level findings ("too tight", "unclear hierarchy") into concrete spacing, size, or contrast changes.
- If the reviewer proposes changing a locked brand asset or the framework the user approved, decline with one sentence of reasoning.
- If opinions deadlock with no visible gain, keep the best version and stop the loop.

## Part B: Reviewer rubric

You are reviewing the current screens only: the original task, constraints, and the evidence handed to you. You did not see the process, code, or justification. Use the user's language in the report.

### Vetoes (any hit caps the score at 7 and marks the work "not shippable")

1. Primary text is unreadable at its real size.
2. The hero or dominant visual is a placeholder or decorative filler.
3. Swapping in another product name leaves the screen equally plausible (template-level).
4. The three-second test cannot find the main subject and primary action.
5. A required real asset is replaced by a CSS/SVG approximation or a placeholder.

### Three-second test

Shrink the first viewport to a 480px-wide thumbnail and, separately, a mobile width (320 or 375). Also produce a text-masked version. Ask what year and what category of product this looks like. A thumbnail that reads as a generic template fails; a screen whose signature survives at 480px scores 8 or above. Utilities, dashboards, and tool surfaces are judged on density and hierarchy, not on hero presence.

### Score anchors (new surfaces and redesigns only)

- 9-10: distinctive, coherent, and the signature survives thumbnail and masked tests.
- 8: recognizable as this product at 480px; one clear hero and one primary action.
- 7: competent with a real point of view but at least one convention-driven block.
- 6: readable and consistent, but interchangeable with many products.
- 5 and below: template-level, or a veto applies.

Existing-interface polish is scored differently: no score; list deviations from the supplied design system and any regression against the preserved surfaces.

### Output order

1. Quick checklist: which checks passed or failed, one line each.
2. Problems, at most five, most impactful first.
3. Improvements, at most five, concrete and localized.
4. Keep: parts that must survive the fix round.
5. Score and remaining gap. If the score is 6 or below, start the report with "redo".

Existing screenshots and sequences decide; ask for an extra state only when a stated conclusion depends on it, never for a full language, page, or state matrix. Do not review code, and do not propose a new direction unless the first item is "redo".
