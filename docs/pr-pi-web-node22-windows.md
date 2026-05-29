# PR: Add Windows Node 22 / pi-web setup notes

## Summary

This change documents the attempted Windows-native setup path for using `jmfederico/pi-web` as a browser-based Pi Coding Agent control panel.

## What changed

- Added helper script notes under `tmp/` during local experimentation:
  - `tmp/install-node22-piweb.ps1`
  - `tmp/install-node22-portable-piweb.ps1`
- Verified that portable Node.js can be installed under the user profile without Administrator permission.
- Verified that `@jmfederico/pi-web` can be installed globally under a user npm prefix.
- Captured Windows compatibility findings for `pi-web`.

## Findings

- Node.js is available on the Windows host:
  - `node -v`: `v24.15.0`
  - `npm -v`: `11.12.1`
- `pi-web` package was installed:
  - `@jmfederico/pi-web@1.202605.14`
- `pi-web doctor` detects Windows and reports:
  - `Service backend: manual run only`
  - native service checks are skipped on Windows.
- `pi-web doctor` still invokes Unix-style checks through `/usr/bin/env`, which fails on Windows native with:
  - `spawnSync /usr/bin/env ENOENT`

## Recommended Windows run mode

Do not use service commands on Windows native:

```powershell
pi-web install
pi-web start
pi-web status
```

Instead, try manual two-process startup:

```powershell
# PowerShell 1
$env:PI_WEB_SESSIOND_PORT="8503"
pi-web-sessiond
```

```powershell
# PowerShell 2
$env:PI_WEB_SESSIOND_URL="http://127.0.0.1:8503"
$env:PI_WEB_PORT="8504"
pi-web-server
```

Open:

```text
http://127.0.0.1:8504
```

## Risk / follow-up

`pi-web` appears designed primarily for Linux/macOS service managers (`systemd` / `launchd`). Windows-native use may require upstream fixes for doctor checks and service management.

For reliable long-term use, prefer Linux, macOS, or WSL2.
