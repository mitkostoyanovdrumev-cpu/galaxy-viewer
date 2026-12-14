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
- [ ] Collect every note, its top-level folder and the links between notes, using Obsidian's API.
- [ ] Show the totals as small text in a corner, for example "105 notes · 6 orbits · 358 links".

Done when: the totals match my vault.

## Milestone 2: Empty space
- [ ] A Three.js scene fills the tab: black background, sparse distant stars and a faint nebula.
- [ ] Drag to orbit, scroll to zoom, double-click to go back to the start view.
- [ ] The scene resizes cleanly with the tab, and stops drawing when the tab is hidden or closed.

Done when: I can fly around an empty starry sky smoothly.

## Milestone 3: The galaxy
- [ ] The Home note is the center sphere, with its label and stats line.
- [ ] There's one faint orbit per top-level folder, and each folder's notes are stars on its orbit.
- [ ] Notes with more links are bigger, brighter stars.
- [ ] Add the dust belt.
- [ ] The galaxy rotates slowly, with inner orbits faster than outer ones.

Done when: from a distance, it looks like `reference/01-main-tilted-view.jpg`.

## Milestone 4: Links
- [ ] Draw hair-thin, faint lines between linked notes.
- [ ] Hovering a star shows its name and lights up its links.

Done when: I can see which notes are connected by hovering them.

## Milestone 5: Read notes
- [ ] Clicking a star opens the glass note panel with the note's title and text.
- [ ] A button in the panel opens the note in a normal Obsidian tab.
- [ ] Esc closes the panel.

Done when: I can read any note without leaving the galaxy.

## Milestone 6: Search
- [ ] `/` jumps to the search box. Typing dims every star except the matches, and Enter flies the camera to the first match.

Done when: I can find a note by name in a few keystrokes.

## Milestone 7: Modes
- [ ] `G` changes the grouping: folders → tags → none.
- [ ] `O` changes the view: tilted → top-down → side.
- [ ] `A` starts the auto tour: the camera glides from note to note and shows their names.
- [ ] `T` plays the time-lapse: notes appear in the order they were created.
- [ ] Add the tagline and key bar at the bottom.

Done when: every key in the key bar works.

## Milestone 8: Polish
- [ ] Add a soft glow (bloom) that doesn't look blurry.
- [ ] The galaxy updates live when I add, rename, delete or link notes.
- [ ] Add a settings tab with brightness, rotation speed and quality (low or high).
- [ ] It stays smooth as the vault grows.

Done when: it looks as good as the reference and runs smoothly.
