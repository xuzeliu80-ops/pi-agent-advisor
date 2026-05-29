# Pi Agent-only migration guide

This repo's Pi Agent-related payload is the `advisor-runner` Pi package.

## Commit only these Pi Agent-related files

Minimum required:

```text
package.json
README.md
tsconfig.json
src/
pi/extensions/
pi/skills/
pi/prompts/
```

Useful optional files:

```text
test/
docs/pi-agent-linux-migration.md
docs/pr-pi-web-node22-windows.md
.gitignore
```

Do **not** commit machine-local Pi runtime state:

```text
~/.pi/agent/auth*
~/.pi/agent/sessions/
~/.pi/agent/config.json
node_modules/
dist/
.advisor/
.advisor-worktrees/
*.log
.env
```

## Push from Windows

```powershell
cd D:\pi_agent_advisor

git status
git add package.json README.md tsconfig.json src pi .gitignore docs/pi-agent-linux-migration.md
git commit -m "docs: add Pi Agent migration guide"
git push -u origin main
```

If your current branch is not `main`:

```powershell
git branch --show-current
git push -u origin <branch-name>
```

## Restore on Linux

```bash
git clone https://github.com/xuzeliu80-ops/pi-agent-advisor.git
cd pi-agent-advisor
npm install
npm run build
pi install .
```

Then restart/reload Pi:

```text
/reload
```

Verify the package is available:

```text
/advisor init
/advisor status
```

## Important

Do not migrate Pi Agent credentials through GitHub. Reconfigure provider/login on Linux normally with your Pi installation.
