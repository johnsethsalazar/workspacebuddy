# WorkSpace Buddy

WorkSpace Buddy is a local-first Windows desktop productivity launcher built with Electron, React, TypeScript, Vite, and SQLite.

## Development

Use Node.js 20.19 or newer for the Vite toolchain.

```powershell
npm install
npm run dev
```

## Build

```powershell
npm run build
npm run package
```

Unsigned local Windows release:

```powershell
npm run package:dir
npm run package:unsigned
```

`package:unsigned` creates `release/WorkSpace Buddy-0.1.0-Setup.exe`.
It is intentionally unsigned and should not be distributed as a trusted production installer.
Production signing requires a valid code-signing certificate and signed Windows metadata.

The Windows installer uses a per-user, non-elevated-first NSIS configuration and creates
Start Menu and desktop shortcuts. Electron's local user-data directory is not deleted by
the uninstaller, so the SQLite database should be preserved across uninstall/install flows.

## Testing

```powershell
npm test
npm run build
npm run dev
```

Vitest covers launch-target URL validation, application URI validation, launch argument parsing, schedule-time validation, duplicate keys, and versioned backup structure.

## Development Status

- Secure Electron and SQLite foundation.
- Installed application discovery and manual application management.
- Persistent workspaces and ordered application resources.
- Saved websites, files, folders, and scripts.
- Quick Launch, tray integration, startup registration, recent activity, templates, and workspace notes.
- Workspace scheduling, JSON backup/restore, workspace import/export, local insights, and a gated portable-mode setting.

## Known Limitations

- Portable mode is not enabled until database relocation and restoration can be implemented safely.
- PowerShell scripts are not silently executed.
- Browser preferences are stored, but specific browser executable routing is not fully implemented.
- Workspace scheduling requires the Electron process to remain running.
- Automatic backup scheduling is not implemented.
- Full Windows discovery, installer, upgrade, uninstall, and native-launch testing requires a real interactive Windows environment.
