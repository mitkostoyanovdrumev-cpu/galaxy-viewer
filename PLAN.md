# Galaxy Viewer: Build plan

Work through these milestones in order. After each one, stop, tell me how to test it and wait for my OK. Then tick its boxes here and make a git commit.

**How I test a change:** leave `npm run dev` running in a terminal. In Obsidian, press Ctrl+P and run "Reload app without saving". Then open the galaxy from its icon in the left ribbon.

## Milestone 0: Setup
- [x] Check that Node.js 18 or newer is installed (`node --version`). If it isn't, tell me how to install it.
- [x] Set up the official sample plugin in this folder. The folder isn't empty, so keep CLAUDE.md, DESIGN.md, PLAN.md and reference/.
- [x] Change the id to `galaxy-viewer` and the name to "Galaxy Viewer", and remove the sample's example commands.
- [x] Run `npm install`, then `npm run dev`.
- [x] Set up git, with `node_modules` and `main.js` ignored.
- [x] Tell me how to turn on community plugins in Obsidian and enable Galaxy Viewer.

Done when: a Galaxy Viewer icon in the left ribbon opens a new tab that is completely black.

## Milestone 1: Read the vault
- [x] Collect every note, its top-level folder and the links between notes, using Obsidian's API.
- [x] Show the totals as small text in a corner, for example "105 notes · 6 orbits · 358 links".

Done when: the totals match my vault.

## Milestone 2: Empty space
- [x] A Three.js scene fills the tab: black background, sparse distant stars and a faint nebula.
- [x] Drag to orbit, scroll to zoom, double-click to go back to the start view.
- [x] The scene resizes cleanly with the tab, and stops drawing when the tab is hidden or closed.

Done when: I can fly around an empty starry sky smoothly.

## Milestone 3: The galaxy
- [x] The Home note is the center sphere, with its label and stats line.
- [x] There's one faint orbit per top-level folder, and each folder's notes are stars on its orbit.
- [x] Notes with more links are bigger, brighter stars.
- [x] Add the dust belt.
- [x] The galaxy rotates slowly, with inner orbits faster than outer ones.

Done when: from a distance, it looks like `reference/01-main-tilted-view.jpg`.

## Milestone 4: Links
- [x] Draw hair-thin, faint lines between linked notes.
- [x] Hovering a star shows its name and lights up its links.

Done when: I can see which notes are connected by hovering them.

## Milestone 5: Read notes
- [x] Clicking a star opens the glass note panel with the note's title and text.
- [x] A button in the panel opens the note in a normal Obsidian tab.
- [x] Esc closes the panel.

Done when: I can read any note without leaving the galaxy.

## Milestone 6: Search
- [x] `/` jumps to the search box. Typing dims every star except the matches, and Enter flies the camera to the first match.

Done when: I can find a note by name in a few keystrokes.

## Milestone 7: Modes
- [x] `G` changes the grouping: folders → tags → none.
- [x] `O` changes the view: tilted → top-down → side.
- [x] `A` starts the auto tour: the camera glides from note to note and shows their names.
- [x] `T` plays the time-lapse: notes appear in the order they were created.
- [x] Add the tagline and key bar at the bottom.

Done when: every key in the key bar works.

## Milestone 8: Polish
- [x] Add a soft glow (bloom) that doesn't look blurry.
- [x] The galaxy updates live when I add, rename, delete or link notes.
- [x] Add a settings tab with brightness, rotation speed and quality (low or high).
- [x] It stays smooth as the vault grows.

Done when: it looks as good as the reference and runs smoothly.

## Milestone 9: My project in the galaxy
- [x] Read a project folder outside the vault (`C:\Jarvis`): its code, start files and descriptions, never keys, logins or logs. Only read, never change anything.
- [x] Show it as its own small blue system just outside the rings, with lines between files that use each other.
- [x] Follow changes by itself while the galaxy is open, and light up the star that changed.
- [x] Clicking one of its stars shows what that file does and what it's connected to, with a button that shows it in its folder.
- [x] Search, hover, the tour and the time-lapse include it. A setting changes the folder or switches it off.

Done when: I change something in Jarvis and see it in the galaxy.

## Milestone 10: Jarvis controls the galaxy
How the two talk is in `DESIGN.md`, under "How Jarvis and the galaxy talk".

First the galaxy's half, here:
- [x] A link opens the galaxy, flies to a note and shows it, also when the galaxy or Obsidian was still closed.
- [x] Links for the tour, the time-lapse and the whole galaxy.
- [x] Read Jarvis's status file as soon as it changes, and check everything in it before using it.
- [x] His core shows whether he's asleep, listening, working or talking.
- [x] A blue spark flies from his core to each note he reads or saves. For a new note, it waits until the star is there.
- [x] When Jarvis is closed, his core is calm. Without a status file, everything looks and works as it does now.
- [x] His own browser and his saved missions (new since mission mode) don't become stars.

Stop here: I test the links, then say OK. The core and the sparks are tried with a made-up status file on the test page, because Jarvis doesn't write one yet.

Then Jarvis's half, in his own Claude session and never from here:
- [x] He understands "show me … in the galaxy", "start the tour", "play the time-lapse" and "show the whole galaxy".
- [x] He writes the status file: his state, and the notes he reads and saves.
- [x] His own tests still pass, and he works the same when Obsidian is closed.

Done when: I say "Hey Jarvis, show me Three.js in the galaxy", it flies there, and his core ripples while he answers.

Finished on December 23, 2026, without that last test. His half passes its own tests and fits the galaxy when both run together in a test folder, but I haven't tried it by voice yet.
