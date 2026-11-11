# Visual Comparison: Judgment — Modes, Thresholds, Meaningful Failures, Baselines

This reference covers design-conformance and intentional before/after comparison against an approved design baseline. When the screenshot proves a used-to-work regression (previously correct rendering now broken), route the diagnosis to hunt; the runtime root cause is not a design judgment.

Canonical home for visual-diff judgment in this skills tree. Load when two captures exist and someone must decide what the diff means: visual regression against an approved baseline, or conformance against a design reference (Figma export, prototype image, handoff screenshot). The browser-side capture mechanics (viewport pinning, animation killing, time freezing, masking implementation) live in the chrome skill's `visual-comparison` reference; this file is the normative source for interpretation and decisions.

## Two Modes, Two Strictness Levels

- **Regression**: expected image is a previously approved baseline from the same app pipeline. Same renderer on both sides, so approval is strict: almost any unexplained diff is suspect.
- **Conformance**: expected image is designer-owned (Figma, prototype). Different renderers on each side, so approval needs interpretation: font rasterization, shadow/blur, and blend-mode differences are expected and are not findings.

Name the mode before comparing; the same diff ratio means different things in each.

## Masking Judgment

The chrome reference covers how to mask mechanically. The judgment side:

Mask (exclude from diff) what is legitimately dynamic:

- avatars and user-uploaded media
- timestamps, counters, live metrics
- ads, maps, randomized illustrations, charts on live data
- cursor/caret and text selection
- skeleton shimmer and loading animation

Never mask what the comparison exists to protect:

- primary CTA position and emphasis
- copy that should match the design verbatim
- layout containers (masking these hides overflow regressions)
- state indicators under test
- broken images or missing icons

When in doubt, do not mask. A false positive costs a minute of inspection; a masked regression ships. Never widen a threshold or broaden a mask to make a diff disappear; fix the UI or record an approved exception.

## Reading the Diff

Raw diff ratio is a triage signal, not a verdict:

| Diff ratio | Reading                                                                                                        |
| ---------- | -------------------------------------------------------------------------------------------------------------- |
| 0–0.5%     | likely acceptable; spot-check high-impact areas                                                                |
| 0.5–2%     | inspect layout, typography, color, and asset regions                                                           |
| 2–5%       | likely major unless explained by known dynamic content                                                         |
| >5%        | blocker for regression mode; in conformance mode, check whether content/data mismatch dominates before judging |

Never rule by percentage alone: locate the diff region, then classify it with the alignment exits below. A 0.3% diff on a destructive CTA outweighs a 6% diff inside a decorative image.

## Common False Positives (check before reporting)

- subpixel anti-aliasing and OS/browser/font rasterization differences
- font fallback or a missing font weight
- Figma-only rendering: shadow, blur, gradient, blend-mode approximations
- scrollbar present in one environment only
- line wrapping differences from real content vs mock copy
- image compression or CDN transforms
- dynamic content that should have been masked
- sticky headers captured at different scroll offsets

## Meaningful Failures (these are always findings)

Missing or extra visible element; wrong hierarchy or CTA emphasis; wrong semantic color or status state; layout shift, overflow, clipping, broken wrapping; type scale or line-height mismatch hurting readability; spacing changes that regroup content; wrong asset, icon size, crop, or aspect ratio; a state absent from the capture; responsive layout diverging from design intent.

## Alignment Findings (design reference vs implementation)

When the comparison answers "does this implementation match the approved design", the diff ratio is only the detector. Convert evidence into actionable findings before assigning severity.

### Evidence gate

An alignment verdict needs both sides for the same screen, state, theme, viewport, and content: a source truth (approved DESIGN.md, SCREEN_SPEC.md, Figma frame, prototype, or approved baseline) and a rendered implementation capture. If either side is missing, stale, cropped differently, or captured at another viewport, report a setup issue. The verdict is then `Inconclusive`; `Fail` only when the setup problem itself blocks acceptance. Never write alignment findings from code or memory alone.

Use the existing severity vocabulary (blocker, major, minor, debt, info) and two extra exits: **acceptable-difference** (info; intentional or technically unavoidable, recorded for design sign-off) and **needs-design-decision** (implementation vs contract conflict, or the reference is ambiguous or stale; the full trigger list lives in the check skill's review-quality reference). A high diff ratio caused by fixture/data noise is an evidence issue, not a must-fix.

### Five fidelity surfaces

Every alignment pass inspects all five, even when the user asks for a general verdict:

1. typography: family/fallback, weight, size, line height, wrapping, truncation, hierarchy.
2. spacing and layout rhythm: container width, alignment, gaps, padding, radii, elevation.
3. colors and tokens: palette, semantic roles, contrast, state colors, token mapping.
4. image and asset fidelity: real asset present, crop, scale, ratio, icon style, and CSS/SVG substitutes when the reference requires real imagery.
5. copy and content: app-specific text, labels, CTAs, state copy, and placeholder or prompt-like text leaking into the UI.

If the full capture cannot make a surface readable, capture or inspect a focused region; if you skip focused inspection, say why. When the same mismatch repeats across screens, fix the shared component or token, not each page.

### Finding shape

```markdown
### [severity] <screen>: <mismatch>

- Category: layout | spacing | typography | color | asset | component | state | responsive | data | setup
- Reference / Expected:
- Observed:
- Likely cause:
- Recommended fix:
- Verification:
```

A good finding says what visually changed and where the implementer can fix it. A bad finding says "looks off".

## Setup / Evidence Issues

Keep setup problems in a separate section: wrong route, missing auth, stale reference, different viewport, unmasked dynamic data, font not loaded. These are evidence limitations, not design defects, and must not be counted as must-fix.

## Baseline Policy

Update a baseline only when the visual change is intentional, the design owner or reviewer approved it, the new baseline is generated in the same deterministic environment, and the report states what changed and why. Never regenerate a baseline to make a regression disappear.

---

_Distilled from the design-review plugin's visual-comparison-guide (modes, masking, thresholds, false positives, baseline policy) and ui-alignment-review (evidence gate, alignment exits, fidelity surfaces)._
