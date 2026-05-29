# Pi Package Implementation Plan

> **REQUIRED SUB-SKILL:** Use the executing-plans skill to implement this plan task-by-task.

**Goal:** Package advisor-runner as an installable Pi package with an extension, skill, and prompt template.

**Architecture:** Keep the existing CLI as the deterministic core. Add Pi package metadata that exposes package resources, add a lightweight Pi extension for advisor commands plus runtime context/guardrails, and add a skill + prompt template so Pi can discover and invoke the workflow naturally.

**Tech Stack:** TypeScript/Node.js CLI, Pi package manifest, Pi Extension API, Agent Skills markdown, Pi prompt templates, node:test.

---

### Task 1: Package metadata and resource tests

**Files:**
- Modify: test/package.test.ts
- Modify: package.json

**Steps:**
1. Write failing assertions for pi-package keyword, pi manifest extensions/skills/prompts, files including pi, and peer dependency.
2. Run npm test -- test/package.test.ts and verify failure.
3. Update package.json metadata.
4. Re-run targeted test and verify pass.

### Task 2: Pi resources

**Files:**
- Create: pi/skills/advisor-runner/SKILL.md
- Create: pi/prompts/advisor.md
- Create: pi/prompts/advisor-stage.md
- Modify: test/package.test.ts

**Steps:**
1. Write failing assertions that resource files exist and contain valid frontmatter plus workflow instructions.
2. Run npm test -- test/package.test.ts and verify failure.
3. Add the skill and prompt template files.
4. Re-run targeted test and verify pass.

### Task 3: Pi extension

**Files:**
- Create: pi/extensions/advisor/index.ts
- Modify: test/package.test.ts

**Steps:**
1. Write failing assertions that extension registers advisor command, before_agent_start context injection, and tool_call guardrails.
2. Run npm test -- test/package.test.ts and verify failure.
3. Add a lightweight extension that runs the advisor CLI, injects mode context, and blocks git commit/push in executor worktrees.
4. Re-run targeted test and verify pass.

### Task 4: Docs and verification

**Files:**
- Modify: README.md

**Steps:**
1. Add Pi package installation and usage instructions.
2. Run npm test and verify all tests pass.
