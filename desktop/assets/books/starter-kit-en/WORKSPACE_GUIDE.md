# Workspace Guide

This folder is your baseline AI workspace. Set it up once so you never have to retype the same rules every time you open a new AI chat.

## What’s Inside After Unzipping

Four subfolders and top-level rule files. Keep the names and paths intact.

| Path | Purpose |
|---|---|
| WORKSPACE_GUIDE.md | This file. How to install and use the kit every day |
| CLAUDE.md | Your workspace constitution: reading order, scope control, and three hard guardrails |
| GEMINI.md | Entry file for Gemini CLI and Antigravity. Points to CLAUDE.md so every AI follows the same law |
| AGENTS.md | Entry file for Codex and GPT agents. Points to CLAUDE.md |
| 01_brand/brand_voice.md | Your single target customer and tone of voice |
| 02_rules/anti_patterns.md | What AI must never do in copy, UI design, or code |
| 02_rules/workflow_rules.md | How to save, diagnose bugs, run cross-audits, and hand off long chats |
| 03_references/reference_guide.md | What to take and what to drop from competitors and inspirations |
| 04_memory/current_status.md | The five-line handoff card whenever you move to a fresh session |
| .gitignore | Blocks passwords, API keys, and local logs from ever being uploaded online |
| CHECKLIST.md | Pre-session, pre-delegation, post-delivery, and 3-minute pre-launch checks |

Note: `.gitignore` starts with a dot, so your computer may hide it by default. It is still inside the folder.

Unzip the archive directly on your Desktop or Documents folder and use the extracted `AI_Workspace_Kit_EN` folder as a whole. On Mac, dragging individual visible files into another folder can leave hidden `.gitignore` behind (press `Cmd + Shift + .` on Mac to view hidden files).

## Setup for Local AI Agents (Recommended)

Use this method for Claude Code, Codex, Gemini CLI, and Antigravity—tools that read and edit files directly on your computer. Claude Code reads `CLAUDE.md`, Codex reads `AGENTS.md`, and Gemini CLI reads `GEMINI.md` automatically at startup. Because all three entry files point to the same constitution, you only ever need to update `CLAUDE.md`, `01_brand`, and `02_rules`.

1. Unzip the download directly to your Desktop or Documents folder to create `AI_Workspace_Kit_EN`.
2. Rename the outer folder to your current project if you like. Leave the four subfolders and top-level files (`CLAUDE.md`, `.gitignore`, etc.) untouched.
3. Open that inner folder (where `WORKSPACE_GUIDE.md` and the four subfolders live) in your AI terminal or workspace, and paste this onboarding prompt verbatim:

```text
Read WORKSPACE_GUIDE.md and CLAUDE.md in this folder, then do these four things:
1. To fill the {{ }} blanks in CLAUDE.md, 01_brand/brand_voice.md, 03_references/reference_guide.md, and 04_memory/current_status.md, ask me exactly three plain-language questions about my business and target customer.
2. Once I answer, fill in only the blanks my answers cover. Never invent facts—leave uncovered blanks as {{ }}.
3. Verify that .gitignore exists at the project root. If missing, create it first with: .env, .env.*, !.env.example, *.pem, *.key, *.p12, *.pfx, credentials*.json, client_secret*.json, service-account*.json, node_modules/, .next/, dist/, .DS_Store, Thumbs.db, *.log.
4. Do not rename files or move folders. When done, report what you filled and what remains blank in five lines or fewer.
```

4. Afterward, open a fresh chat and ask: `"Tell me the three hard guardrails in CLAUDE.md."` If it quotes your rules accurately, your harness is active. If it guesses, remind it: `"Read CLAUDE.md and the 02_rules folder first."`

## If You Only Use Web or Mobile Chat Apps

If you work inside ChatGPT, Claude, or Gemini web chat windows:

1. Start a new chat and paste the contents of `CLAUDE.md`, `01_brand/brand_voice.md`, both files in `02_rules/`, and `04_memory/current_status.md`.
2. Add at the bottom: `"Follow these workspace rules strictly. Reply with a single line once you have read them."`
3. Then give your actual task.

If your AI service supports persistent Projects or Custom Instructions, upload these files once into your project knowledge base.

## Daily Workflow

- **Start of day:** Open with `"Read the files in the order listed in CLAUDE.md, then report today’s single goal and which files you will touch in three lines. Do not edit anything yet."`
- **When a chat drags on:** Follow Section 5 of `02_rules/workflow_rules.md` to overwrite `04_memory/current_status.md`, then switch to a fresh session.
- **Before publishing:** Run the `"Final 3-Minute Ship Check"` in `CHECKLIST.md`.
- **When the same mistake happens twice:** Add one crisp rule preventing it to `02_rules/anti_patterns.md`. Your harness grows smarter around your exact business.
