# Visual Comparison: Deterministic Capture Mechanics

Load when a task captures screenshots that will be compared: visual regression against a baseline, or conformance against a design reference. This file owns only the browser-side mechanics that make two captures comparable. Diff interpretation, pass/fail thresholds, meaningful-failure judgment, and baseline update policy belong to the ui skill's `visual-comparison` reference — route there once both images exist. If the ui skill is not installed, stop after capture is complete and hand the judgment back to the user.

## Deterministic Capture Protocol

Two captures are comparable only when everything non-visual is pinned. Before shooting either side:

1. Match viewport dimensions to the baseline or design frame; set `deviceScaleFactor` deliberately (`emulate --viewport "1920x1080x2"` sets dimensions and DPR; `resize_page` sets dimensions only). Compare only at identical pixel dimensions.
2. Kill animation: `emulate --prefersReducedMotion reduce` (the same tool also accepts `--forcedColors` and `--prefersContrast`). For honest-by-construction capture, additionally inject CSS via `evaluate_script` to zero `animation`/`transition` and hide the caret:

   ```js
   function () {
     const s = document.createElement('style')
     s.textContent =
       '* { animation: none !important; transition: none !important; caret-color: transparent !important }'
     document.head.appendChild(s)
   }
   ```

   This also hides the text caret. The SKILL.md script-safety rule applies; prefer a fresh isolated profile when the target page carries authenticated state.

3. Freeze time and randomness: pass a fixed `Date` through `navigate_page --initScript` so it runs before page scripts render timestamps; use deterministic seed data where the app supports it. The same injection safety rule applies.
4. Wait for stability, not a fixed sleep: use `wait_for` in MCP mode; the CLI has no `wait_for` subcommand, so poll `take_snapshot` there. Let network go idle before capture.
5. Keep browser, OS, and installed fonts constant across the two captures; if a production font is missing locally, document the fallback instead of treating its rendering delta as a regression.

## Masking Mechanics

Mask (exclude from diff) what is legitimately dynamic. Mechanically, masking means either removing the region before capture or stabilizing it:

- hide or restyle dynamic regions via `evaluate_script` CSS injection
- hide the caret with the injection in step 2
- capture at the same scroll offset so sticky headers align

Which regions are legitimate to mask versus which the comparison exists to protect is a judgment call owned by the ui skill.

## Responsive Overflow Probe

For each supported breakpoint, set the viewport, reload, and measure after fonts and layout settle. Use `evaluate_script`:

```js
function () {
  const vw = document.documentElement.clientWidth
  const offenders = []
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect()
    const style = getComputedStyle(el)
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue
    if (r.width === 0 && r.height === 0) continue
    if (r.right > vw + 1 || r.left < -1) {
      offenders.push({
        tag: el.tagName.toLowerCase(),
        cls: typeof el.className === 'string' ? el.className.slice(0, 80) : '',
        left: Math.round(r.left),
        right: Math.round(r.right),
      })
    }
  }
  return {
    viewport: vw,
    documentScrollWidth: document.documentElement.scrollWidth,
    horizontalOverflow: document.documentElement.scrollWidth > vw + 1,
    offenders: offenders.slice(0, 20),
  }
}
```

Report the viewport, document scroll width, and the top offenders. Ignore fixed-position tooltips and off-canvas panels that are hidden by default.

## Handoff

Once both captures exist, stop operating the browser and switch to judgment: load the ui skill's `visual-comparison` reference for mode selection (regression vs conformance), diff-ratio reading, false-positive triage, meaningful failures, and baseline update policy.

---

_Capture mechanics adapted from the design-review plugin's capture-ui-screenshot protocol (reduced-motion injection, frozen Date, stability waits). Responsive overflow probe adapted from the same plugin's responsive-design reference. Judgment content lives in the ui skill._
