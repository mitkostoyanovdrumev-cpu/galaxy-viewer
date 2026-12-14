# Galaxy Viewer

An Obsidian plugin that shows my vault as a 3D galaxy. The Home note is the center, every top-level folder is an orbit, every note is a star on its folder's orbit, and every link is a thin line between two stars.

Before doing any work, read:
- `DESIGN.md`: how it should look and behave
- `PLAN.md`: the build plan, milestone by milestone
- the pictures in `reference/`: the look I'm going for

## About me
- I'm still learning. After each step, explain briefly in plain words what you did, and tell me exactly what to click or type to test it.
- I'm on Windows. Give terminal commands for PowerShell.

## Where things are
- My vault: `C:\Mitko's vault`. Right now it holds about 100 starter notes in the folders Projects, Learning, Ideas, Resources and Journal, plus `Home.md` in the vault's main folder.
- This project: `C:\Mitko's vault\.obsidian\plugins\galaxy-viewer`. We develop right here, so Obsidian loads `main.js`, `manifest.json` and `styles.css` straight from this folder.

## Tech
- Start from Obsidian's official sample plugin (TypeScript + esbuild): https://github.com/obsidianmd/obsidian-sample-plugin. It needs Node.js 18 or newer.
- Three.js for the 3D scene, bundled into `main.js`.
- Get notes and links from Obsidian's API (`app.vault.getMarkdownFiles()`, `app.metadataCache.resolvedLinks`). Don't parse `[[links]]` ourselves.
- Plugin id `galaxy-viewer`, name "Galaxy Viewer". Desktop first, mobile later.

## Rules
- The plugin is read-only: it never creates, edits, moves or deletes notes.
- Only change files inside this plugin folder. Never touch my notes or anything else in `.obsidian`. If a test needs a note changed, ask me to do it.
- Write our own code. Don't copy code from other galaxy plugins (Rho Network's licence, for one, doesn't allow it).
- One milestone at a time. When a milestone works, stop, tell me how to test it and wait for my OK. Then tick it off in `PLAN.md` and make a git commit.
- Keep it smooth: 60 fps with a few hundred notes, and stop drawing when the galaxy tab isn't visible.
