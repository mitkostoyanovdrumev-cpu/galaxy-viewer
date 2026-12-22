# Galaxy Viewer: Design

The look I want is in `reference/`: frames from a TikTok of someone else's galaxy plugin. Match its mood and layout, but build it our own way.

## Reference pictures
- `01-main-tilted-view.jpg`: the main view. The disc is tilted towards you, with the search box at the top and the key bar at the bottom.
- `02-edge-on-view.jpg`: the disc seen almost from the side.
- `03-close-up-orbits.jpg`: close up, showing the hairline orbit ellipses, notes sitting on them and the center sphere.
- `04-top-down-view.jpg`: from above, showing the inner orbits, a dense dust belt and the outer orbits.
- `05-center-sphere-label.png`: the center sphere, with its label and a stats line under it.
- `06-search-box.png`: the search box.
- `07-bottom-key-bar.png`: the tagline and the key bar.

My vault starts small (about 100 notes in 6 folders) and will grow over time. Work out spacing, star sizes and the dust belt from however many notes and folders there are, so the galaxy grows with the vault.

## The look
- **Space:** a near-black background like real deep space: thousands of tiny stars in real star colours, a faint Milky Way band with dark dust lanes behind the galaxy, soft nebula clouds and a few tiny distant galaxies.
- **Disc:** a flat galaxy seen at an angle, like a solar system.
- **Center:** a glowing black hole like TON 618: a dark shadow with a hair-thin ring of light, and a white-hot to orange-red disc that arches over and under it. Up close, the disc is made of hair-thin silky threads and wispy, combed gas in cream, tan and dark red. It is always alive: the gas flows, threads ripple, heat rolls outwards, now and then a flare lights up and is drawn into a streak, and embers spiral in. It lies exactly flat with the galaxy, so it never seems to tilt by itself when you turn the camera. It turns with the galaxy. The orbits keep their distance: there is an empty zone around the disc, and stars and lines behind the hole are really hidden by it. There is no text at the black hole: no name and no stats line.
- **Orbits:** one thin, faint ellipse per top-level folder, spaced outward from the center.
- **Notes:** soft round white points with a gentle glow, sitting on their folder's orbit with a little random scatter. Notes with more links are bigger and brighter.
- **Dust belt:** one dense band of thousands of tiny particles between the inner and outer orbits, like an asteroid belt. It's brighter on the side nearer the camera.
- **Links:** hair-thin, very faint lines. They light up when you hover a note.
- **Sparks:** tiny bright dots with a thin fading tail travel from star to star along the links, on gentle curves.
- **The project (Jarvis):** my biggest project isn't a note but a folder on this PC, so it gets its own small system just outside the rings: a soft blue glowing core with a thin ring that ripples like a voice, its main files on an inner ring and its tools on an outer one. The whole system slowly circles the black hole. When I save, add or delete a file there, the galaxy follows by itself and that star lights up.
- **Jarvis's core shows what he's doing:** all in blue, with soft changes from one to the next.
  - Asleep or closed: dimmer, with a nearly still ring.
  - Listening: it lights up as he wakes, then stays bright with small ripples.
  - Working on something: the two thin arcs around it turn faster.
  - Talking: the ring ripples strongly and the core glows along.
  - When he reads or saves a note, a blue spark flies from his core to that note's star, and the star and its lines light up blue for a moment.
- **Colour:** white and greys, so the black hole's white, yellow, orange and deep red stand out. Links and sparks turn orange near it, the project's system is blue, and the sky has only a hint of colour.
- **Motion:** everything orbits slowly, with inner orbits a bit faster than outer ones. Camera moves are smooth and eased. An occasional comet streak is a nice extra.

## Screen layout
- **Top center:** a slim, dark, see-through search box with a thin grey border and monospace placeholder text `Search notes  /`.
- **Bottom center:** a one-line tagline in small grey text (we'll write our own). Under it, a key bar in tiny, widely spaced uppercase monospace text, with each key brighter than its action:
  `DRAG · ORBIT   WHEEL · ZOOM   CLICK · READ   / · SEARCH   G · GROUPING   O · VIEW   A · TOUR   T · TIME-LAPSE   ESC · BACK`
- **Note panel** (opens when you click a note): a glass-style panel on the right that is dark and see-through, with a blurred background, a thin light border and rounded corners. It shows the note's title and text, plus a button that opens the note as a normal Obsidian tab.

## How the vault becomes a galaxy
| In the vault | In the galaxy |
|---|---|
| `Home.md` (or, if it's missing, the note with the most links) | The black hole in the center |
| A top-level folder | An orbit |
| A note | A star on its folder's orbit |
| A link between two notes | A thin line |
| How many links a note has | Star size and brightness |
| Notes in the vault's main folder | Stars close to the center |
| When a note was created | The order notes appear in the time-lapse |
| The project folder from the settings (for me `C:\Jarvis`) | The blue core of its own small system |
| A code file, start file or description in it | A blue star on one of its rings |
| A file that uses another one | A thin blue line |

The plugin only reads the project folder. It opens nothing but code and descriptions, so keys, logins, logs and saved data stay out. So do the folders with his own browser and his saved missions. The one exception is `galaxy.json`, the small status file Jarvis writes for the galaxy.

## How Jarvis and the galaxy talk
Jarvis talks to the galaxy in two simple ways. The galaxy never sends anything back and never writes in his folder.

**1. A link, when I ask to see something.** Jarvis opens it the way he already opens notes, so Obsidian comes to the front:

| Link | What happens |
|---|---|
| `obsidian://galaxy-viewer?vault=…&note=Learning/Three.js.md` | The galaxy opens, flies to that note and shows it |
| `obsidian://galaxy-viewer?vault=…&show=tour` | The auto tour starts |
| `obsidian://galaxy-viewer?vault=…&show=time-lapse` | The time-lapse plays |
| `obsidian://galaxy-viewer?vault=…&show=all` | Back to the whole galaxy |

Names in a link are URL-encoded. A link can only move the camera and show a note that exists. If the note isn't there after 3 seconds, the galaxy says so at the bottom. `note` can also be just the note's name.

**2. A status file, for what he's doing.** `C:\Jarvis\galaxy.json`:

```json
{
  "state": "speaking",
  "time": 1766400000.0,
  "notes": [{ "path": "Learning/Three.js.md", "time": 1766399998.5 }]
}
```

- `state` is `asleep`, `listening`, `working` or `speaking`. A mission that runs while he's asleep counts as `working`. Times are seconds since 1970, as Python's `time.time()` gives them.
- `notes` holds the last few notes he read or saved, at most five, each with its path in the vault and when he used it.
- Jarvis writes it when something changes, and every 10 seconds while he's awake or on a mission. If it's older than 30 seconds, the galaxy takes him to be asleep, so a crash never leaves him talking forever.
- He writes it to a temporary file first and then swaps it in, so the galaxy never reads half a file. Now and then Windows refuses the swap because the galaxy is just reading; then he tries again a moment later.
- It never holds what was said, what a note says, or any key.
- Without this file, the core looks the way it did before.

## Controls
Keys only work while the galaxy tab is active, and not while you're typing in the search box.

| Input | What it does |
|---|---|
| Drag | Orbit the camera |
| Mouse wheel | Zoom |
| Double-click empty space | Back to the start view |
| Hover a star | Show its name and light up its links |
| Click a star | Open the note panel |
| `/` | Search |
| `G` | Next grouping: folders → tags → none |
| `O` | Next view: tilted → top-down → side |
| `A` | Start or stop the auto tour |
| `T` | Play the time-lapse |
| `Esc` | Back: close the panel, stop the tour or leave search |
| "Hey Jarvis, show me … in the galaxy" | Open the galaxy, fly to that note and show it |
| "Hey Jarvis, start the tour" (or the time-lapse, or show the whole galaxy) | The same as `A`, `T` and double-click |
