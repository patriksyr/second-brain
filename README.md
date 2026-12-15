# Second Brain

Your Markdown notes as a living 3D galaxy. Every note is a star, every folder a cluster, every `[[wikilink]]` a line, with a black hole in the middle and a dashboard with a calendar one click away. Works with any folder of `.md` files, including Obsidian vaults.

## Download

Grab the latest build from **Releases**:

| System | File | First launch |
|---|---|---|
| macOS (Apple Silicon / Intel) | `Second-Brain-…-mac-arm64.dmg` / `…-mac-x64.dmg` | The app isn't signed: right-click the app → **Open**, or *System Settings → Privacy & Security → Open Anyway*. |
| Windows | `Second-Brain-…-win-x64.exe` | SmartScreen may warn: **More info → Run anyway**. |
| Linux | `Second-Brain-…-linux-x86_64.AppImage` | `chmod +x Second-Brain-*.AppImage` and run it. |

On first launch the app copies a small **sample vault** to `Documents/Second Brain Sample Vault` and opens it. Switch to your own notes in **Settings → Vault folder**.

## How your notes map to the galaxy

- **Groups are folders.** `Projects/Mobile app.md` is in the *Projects* cluster. A note `X.md` next to a folder `X/` joins group *X*. Root notes are grouped by their first `#tag`.
- **Notes and ideas.** Add `type: idea` to the frontmatter for an idea (violet star); add `parent: "[[Some note]]"` and it orbits that note.
- **Deadlines.** Tasks with a date show up in *Coming up* and the calendar: `- [ ] Call Anna 📅 2026-12-24`.
- **Live reload.** The app watches the folder; notes changed by any editor or tool flash amber.

Drag to orbit, scroll to zoom, click near a cluster to fly into it, click a star to open the note. `Esc` closes panels, `Ctrl/Cmd+S` saves.

Rendering is capped (Settings → frame rate) and drops to half speed when you're not touching the app, 30 fps in the background and 15 fps under the dashboard.

## Development

```bash
npm install
npm run dev      # Vite + Electron with hot reload
npm run web      # browser only, built-in demo vault
npm test         # parser, note operations, path safety
npm run dist     # installer for the current OS into release/
```

Stack: Electron, React, TypeScript, Vite, Tailwind, three.js / react-three-fiber.

Releases: push a tag like `v0.1.0`; GitHub Actions builds macOS, Windows and Linux and attaches them to a release.

## License

MIT, see [LICENSE](LICENSE).
