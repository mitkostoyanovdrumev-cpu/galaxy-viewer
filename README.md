# Galaxy Viewer

An Obsidian plugin that shows the vault as a 3D galaxy: the Home note is the center, every top-level folder is an orbit, every note is a star on its folder's orbit, and every link is a thin line between two stars.

`DESIGN.md` describes the look and `PLAN.md` how it was built.

It only reads; it never creates, changes, moves or deletes anything.

## Use

Click the orbit icon in the left ribbon, or run "Open galaxy" from the command palette.

| Input | What it does |
|---|---|
| Drag, mouse wheel | Orbit, zoom |
| Double-click | Back to the start view |
| Hover a star | Its name and links |
| Click a star | Read the note |
| `/` | Search; Enter flies to the best match |
| `G` | Group by folder, by tag, or not at all |
| `O` | Tilted, top-down or side view |
| `A` | Auto tour along the links |
| `T` | Time-lapse, oldest note first |
| `Esc` | One step back |

The galaxy follows the vault as notes are added, renamed, deleted and linked. Brightness, rotation speed and quality are in Settings → Galaxy Viewer.

## A project next to your notes

Something you are making outside the vault can get its own small blue system just outside the rings: fill in its folder under Settings → Galaxy Viewer → Project folder. Every code file, start file and description becomes a star, and files that use each other are connected. It follows changes by itself, and a file you have just saved lights up.

The galaxy opens nothing in that folder but code and descriptions. Keys, logins, logs, saved data, hidden files and installed packages stay closed.

## Links and live status

Other programs can steer the galaxy with a link:

| Link | What happens |
|---|---|
| `obsidian://galaxy-viewer?note=Home` | Flies to a note (its name or path) and shows it |
| `obsidian://galaxy-viewer?show=tour` | Starts the auto tour |
| `obsidian://galaxy-viewer?show=time-lapse` | Plays the time-lapse |
| `obsidian://galaxy-viewer?show=all` | Goes back to the whole galaxy |

A project that runs, like a voice assistant, can also say what it's doing in a small file called `galaxy.json` in its folder. Its blue core then shows whether it's asleep, listening, working or talking, and a blue spark flies to every note it uses. `DESIGN.md` describes the file.

## Develop

1. `npm install` (once)
2. `npm run dev`: rebuilds `main.js` every time a file in `src/` changes. Leave it running.
3. In Obsidian, press Ctrl+P and run "Reload app without saving".

Other commands:

- `npm run build`: checks the types, then makes a small production `main.js`.
- `npm test`: runs the unit tests.
- `npm run lint`: checks the code against Obsidian's plugin guidelines.

Built from Obsidian's official sample plugin: https://github.com/obsidianmd/obsidian-sample-plugin
