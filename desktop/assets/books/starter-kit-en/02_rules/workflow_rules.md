# Workflow & Audit Protocol

## 1. Work Small and Save Frequently

- Change one thing at a time and confirm before moving to the next step.
- Whenever a milestone looks right, proactively suggest saving a checkpoint and show a one-line commit summary.
- Before any major structural rewrite, keep the working version intact and test in a separate branch or copy.

## 2. Diagnose Before Editing When Bugs Appear

Never patch blindly. Follow this exact three-step sequence:

1. Locate the exact file and line causing the issue.
2. Report the top three likely root causes ordered from highest to lowest probability.
3. Apply the smallest targeted fix to the single hypothesis I choose.

## 3. Stop After Three Failed Attempts

Never attempt a fourth blind fix for the same bug. Pause and offer these three choices:

- Roll back to the last known working checkpoint
- Break the task into smaller isolated steps
- Hand the root-cause diagnosis to a different company's AI

## 4. When Running an External AI Cross-Audit

- Sort findings into `[Critical Defect]`, `[Recommended Improvement]`, and `[Style Preference]`. Fix only `[Critical Defect]` items and violations of `CLAUDE.md` or `02_rules/anti_patterns.md`.
- If two AIs disagree more than twice on the same point, stop, summarize both sides in three lines each, and let me decide.

## 5. Handing Off Long Conversations

When a session passes 40 minutes or the AI begins drifting off-spec:

1. Overwrite the five lines in `04_memory/current_status.md` with current facts only (drop failed attempts and small talk).
2. Close the chat and open a fresh session.
3. Open with a morning briefing: have the AI read files in `CLAUDE.md` order, touch nothing yet, and report today's goal and target files in three lines.
