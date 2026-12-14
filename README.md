# Galaxy Viewer

An Obsidian plugin that shows the vault as a 3D galaxy: the Home note is the center, every top-level folder is an orbit, every note is a star on its folder's orbit, and every link is a thin line between two stars.

Work in progress: `PLAN.md` has the build plan and `DESIGN.md` the look.

## Develop

1. `npm install` (once)
2. `npm run dev`: rebuilds `main.js` every time a file in `src/` changes. Leave it running.
3. In Obsidian, press Ctrl+P and run "Reload app without saving".

Other commands:

- `npm run build`: checks the types, then makes a small production `main.js`.
- `npm run lint`: checks the code against Obsidian's plugin guidelines.

Built from Obsidian's official sample plugin: https://github.com/obsidianmd/obsidian-sample-plugin
