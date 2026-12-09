# Anti-Patterns (Strict Bans)

Before presenting any deliverable, scan this list and fix every violation first.

## 1. Writing & Copy

- Never invent unverified numbers, statistics, or testimonials. If unknown, write `[DATA VERIFICATION NEEDED]`.
- Never use empty AI buzzwords (`innovative`, `cutting-edge`, `synergy`, `delve`, `game-changer`) or decorative emoji clutter.
- Never open with filler pleasantries (`"Certainly!"`, `"Great question!"`, `"I apologize for..."`). Jump straight into the substance.

## 2. UI & Visual Design

- Never default to purposeless purple gradients or generic indigo buttons (`#6366F1`). Stick to crisp black, white, neutral gray, and one intentional accent color.
- Never stamp out repetitive 3-card grids with circle icons, generic titles, and two-line filler blurbs.
- Never leave fake testimonials or placeholder copy (`Lorem ipsum`) in final builds.
- Any clipped text or overlapping buttons on a 375px mobile screen is an automatic fail.

## 3. Code & Automation

Even if you do not write code today, keep this section intact—it protects you when building landing pages or automations later.

- Never hardcode fake passing values or delete failing tests to make checks appear green.
- Never swallow errors in empty `try-catch` blocks; surface what failed and why.
- If a single file exceeds 300 lines, propose splitting it cleanly before adding more.

## Note for Non-Coders

Keep these rules exactly as written even without coding experience. A `try-catch` block handles unexpected errors, and a `test` is an automated check that verifies your tool actually works. Whenever AI mentions either term, simply ask whether it followed this rule.
