/**
 * The 3D scene inside the galaxy tab: sets up Three.js, turns mouse input into
 * camera moves, keeps the picture sized to the tab, and only draws while the
 * tab can be seen.
 */
import { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import type { Galaxy } from '../galaxy-model';
import type { GalaxyLayout } from '../galaxy/layout';
import { CameraRig } from './camera-rig';
import { GalaxyObjects, SPHERE_RADIUS } from './galaxy-objects';
import { pickPoint, wasClick, type PointerMoment, type ScreenPoint } from './picking';
import { RenderLoop } from './render-loop';
import { createNebula, createStars, NEBULA_RADIUS } from './sky';

/** Never draw at more than twice the screen's pixel density: sharper isn't visible, just slower. */
const MAX_PIXEL_RATIO = 2;

/** Gap between the center sphere and its label, in pixels. */
const LABEL_GAP = 8;

/** How quickly the galaxy slows to a stop while a star is hovered, and speeds up again after. */
const HOVER_BRAKING = 6;

/** How close the camera gets to a star it flies to. */
const FLY_DISTANCE = 55;

/** Where a star's name sits, relative to the star, in pixels. */
const HOVER_LABEL_OFFSET = { x: 12, y: -8 };

/** A window, including the observer classes that belong to it. */
type TabWindow = Window & {
	ResizeObserver: typeof ResizeObserver;
	IntersectionObserver: typeof IntersectionObserver;
};

/** What the center's label says. */
export interface CenterLabel {
	/** The center note's name. */
	name: string;
	/** The stats line under it, e.g. "104 notes · 6 orbits". */
	stats: string;
}

export class SpaceScene {
	private readonly win: TabWindow;
	private readonly canvas: HTMLCanvasElement;
	private readonly renderer: WebGLRenderer;
	private readonly scene = new Scene();
	private readonly camera = new PerspectiveCamera(50, 1, 0.5, NEBULA_RADIUS * 2);
	private readonly rig = new CameraRig();
	private readonly stars;
	private readonly nebula;
	private readonly loop: RenderLoop;

	/** The galaxy, once the vault has been read, and how far it has turned (in seconds). */
	private galaxy: GalaxyObjects | null = null;
	private galaxyTime = 0;
	/** How fast galaxy time runs: 1 normally, easing to 0 while the stars should hold still. */
	private timeSpeed = 1;

	/** The center note's name and stats, shown under the center sphere. */
	private readonly label: HTMLElement;
	private readonly labelName: HTMLElement;
	private readonly labelStats: HTMLElement;
	private readonly center = new Vector3();

	/** The notes' names, the star under the mouse, and the label with its name. */
	private noteNames: string[] = [];
	private homeNote: number | null = null;
	private hovered: number | null = null;
	private readonly hoverLabel: HTMLElement;
	/** The note whose name is on the hover label, if any. */
	private named: number | null = null;
	/** The notes a search found (best first), or null when there is no search. */
	private matches: readonly number[] | null = null;
	/** The note the camera flew to, until it goes back to the start view. */
	private focused: number | null = null;
	/** Where the mouse is over the picture, in CSS pixels, or null when it's elsewhere. */
	private pointer: { x: number; y: number } | null = null;

	/** Switches off every input listener at once when the scene is disposed. */
	private readonly listeners = new AbortController();
	private readonly resizeObserver: ResizeObserver;
	private readonly visibilityObserver: IntersectionObserver;

	/** Whether the tab is on screen, and whether it has any size. Drawing needs both. */
	private onScreen = false;
	private hasSize = false;
	/** The tab's size in CSS pixels, and the screen's pixel density. */
	private width = 0;
	private height = 0;
	private currentPixelRatio = 1;
	/** The pointer that is dragging the camera, if any, where it went down, and whether it has moved since. */
	private dragPointer: number | null = null;
	private pressedAt: PointerMoment | null = null;
	private dragged = false;

	/**
	 * @param onSelect is called with a note (its position in `galaxy.notes`) when its star is clicked.
	 */
	constructor(
		private readonly container: HTMLElement,
		private readonly onSelect: (note: number) => void = () => {},
	) {
		// The tab may live in a pop-out window, so use that window, not the main one.
		this.win = container.win as TabWindow;

		this.canvas = container.createEl('canvas', { cls: 'galaxy-viewer-canvas' });
		container.prepend(this.canvas); // behind the text on top
		this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true });
		this.renderer.setClearColor(0x020203, 1);

		this.label = container.createDiv({ cls: 'galaxy-viewer-center-label' });
		this.labelName = this.label.createDiv({ cls: 'galaxy-viewer-center-name' });
		this.labelStats = this.label.createDiv({ cls: 'galaxy-viewer-center-stats' });
		this.label.hide();
		this.hoverLabel = container.createDiv({ cls: 'galaxy-viewer-hover-label' });
		this.hoverLabel.hide();

		this.nebula = createNebula();
		this.stars = createStars(this.pixelRatio());
		this.scene.add(this.nebula, this.stars);

		this.loop = new RenderLoop(
			{
				request: (callback) => this.win.requestAnimationFrame(callback),
				cancel: (id) => this.win.cancelAnimationFrame(id),
			},
			(seconds) => this.frame(seconds),
		);

		this.resizeObserver = new this.win.ResizeObserver(() => this.resize());
		this.resizeObserver.observe(container);
		this.visibilityObserver = new this.win.IntersectionObserver((entries) => {
			const latest = entries[entries.length - 1];
			if (latest) this.onScreen = latest.isIntersecting;
			this.updateDrawing();
		});
		this.visibilityObserver.observe(container);

		this.listenToInput();
	}

	/** Shows this galaxy, replacing the one shown before (if any). */
	setGalaxy(galaxy: Galaxy, layout: GalaxyLayout, label: CenterLabel | null): void {
		if (this.galaxy) {
			this.scene.remove(this.galaxy.group);
			this.galaxy.dispose();
		}
		this.galaxy = new GalaxyObjects(galaxy, layout);
		this.scene.add(this.galaxy.group);
		this.noteNames = galaxy.notes.map((note) => note.name);
		this.homeNote = layout.home;
		this.hovered = null;
		this.named = null;
		this.hoverLabel.hide();
		// Positions in the old galaxy mean nothing in the new one.
		this.matches = null;
		if (this.focused !== null) this.resetView();

		if (label) {
			this.labelName.setText(label.name);
			this.labelStats.setText(label.stats);
			this.label.show();
		} else {
			this.label.hide();
		}
		if (this.hasSize) this.draw();
	}

	/**
	 * Lights up the notes a search found (best first) and dims the rest, holding
	 * the galaxy still meanwhile; null ends the search.
	 */
	setMatches(matches: readonly number[] | null): void {
		this.matches = matches;
		this.galaxy?.highlight(this.hovered, matches);
	}

	/** Flies the camera to a note's star and holds the galaxy still. */
	flyTo(note: number): void {
		this.timeSpeed = 0; // at once, so the star is still there on arrival
		const position = this.galaxy?.notePosition(note, this.galaxyTime);
		if (!position) return;
		this.focused = note;
		this.rig.flyTo(position, FLY_DISTANCE);
	}

	/** True if the camera flew to a star and hasn't gone back since. */
	get isFocused(): boolean {
		return this.focused !== null;
	}

	/** Glides back to the start view. */
	resetView(): void {
		this.focused = null;
		this.rig.reset();
	}

	/** Stops drawing for good and frees the graphics memory: called when the tab closes. */
	dispose(): void {
		this.loop.dispose();
		this.listeners.abort();
		this.resizeObserver.disconnect();
		this.visibilityObserver.disconnect();
		this.galaxy?.dispose();
		this.stars.geometry.dispose();
		this.stars.material.dispose();
		this.nebula.geometry.dispose();
		this.nebula.material.dispose();
		this.renderer.dispose();
		this.renderer.forceContextLoss();
		this.canvas.remove();
		this.label.remove();
		this.hoverLabel.remove();
	}

	/** One frame: turn the galaxy and move the camera on, then draw. */
	private frame(seconds: number): void {
		// Stars drift, so the galaxy glides to a stop while one is hovered, during
		// a search, and while the camera is at a star it flew to.
		const holdStill = this.hovered !== null || this.matches !== null || this.focused !== null;
		const targetSpeed = holdStill ? 0 : 1;
		this.timeSpeed += (targetSpeed - this.timeSpeed) * (1 - Math.exp(-seconds * HOVER_BRAKING));
		this.galaxyTime += seconds * this.timeSpeed;
		this.rig.update(seconds);
		this.updateHover();
		this.draw();
	}

	private draw(): void {
		const [x, y, z] = this.rig.position();
		this.camera.position.set(x, y, z);
		this.camera.lookAt(...this.rig.target);
		this.nebula.position.copy(this.camera.position);
		this.galaxy?.update(
			this.galaxyTime,
			this.camera,
			this.pixelsPerUnit() * this.currentPixelRatio,
			this.currentPixelRatio,
		);
		this.renderer.render(this.scene, this.camera);
		this.placeLabel();
	}

	/**
	 * Finds the star under the mouse (stars move, so this runs every frame) and,
	 * when it changes, lights up its links. Shows the name of that star, or else
	 * of the star the camera flew to.
	 */
	private updateHover(): void {
		if (!this.galaxy) return;
		let found: number | null = null;
		let points: ScreenPoint[] = [];
		const mouse = this.dragged ? null : this.pointer;
		if (mouse || this.focused !== null) {
			points = this.galaxy.screenPoints(
				this.galaxyTime,
				this.camera,
				this.width,
				this.height,
				this.pixelsPerUnit(),
			);
			if (mouse) found = pickPoint(points, mouse.x, mouse.y, this.hovered);
		}

		if (found !== this.hovered) {
			this.hovered = found;
			this.galaxy.highlight(found, this.matches);
			this.canvas.toggleClass('is-pointing', found !== null);
		}
		this.showName(points.find((point) => point.id === (found ?? this.focused)));
	}

	/** Puts the name of a star next to it, or hides the name. */
	private showName(star: ScreenPoint | undefined): void {
		// The center note already has its name under the sphere.
		const named = star?.visible && star.id !== this.homeNote ? star.id : null;
		if (named !== this.named) {
			this.named = named;
			this.hoverLabel.setText(named === null ? '' : (this.noteNames[named] ?? ''));
			this.hoverLabel.toggle(named !== null);
		}
		if (star && named !== null) {
			this.hoverLabel.setCssProps({
				'--galaxy-viewer-hover-x': `${(star.x + HOVER_LABEL_OFFSET.x).toFixed(1)}px`,
				'--galaxy-viewer-hover-y': `${(star.y + HOVER_LABEL_OFFSET.y).toFixed(1)}px`,
			});
		}
	}

	/** Keeps the center's label just under the center sphere, wherever the camera is. */
	private placeLabel(): void {
		if (!this.galaxy) return;
		this.center.set(0, 0, 0).project(this.camera);
		// Near a star, the center can end up behind the camera.
		this.label.toggleClass('is-behind', this.center.z > 1);
		const x = ((this.center.x + 1) / 2) * this.width;
		const y = ((1 - this.center.y) / 2) * this.height;
		const sphereOnScreen = (SPHERE_RADIUS * this.pixelsPerUnit()) / this.camera.position.length();
		this.label.setCssProps({
			'--galaxy-viewer-label-x': `${x.toFixed(1)}px`,
			'--galaxy-viewer-label-y': `${(y + sphereOnScreen + LABEL_GAP).toFixed(1)}px`,
		});
	}

	/** CSS pixels per galaxy unit, one unit away from the camera. */
	private pixelsPerUnit(): number {
		return this.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
	}

	/** Draw only while the tab is on screen and has a size. */
	private updateDrawing(): void {
		this.loop.setActive(this.onScreen && this.hasSize);
	}

	/** Matches the picture to the tab's size (also when moved to a screen with other pixel density). */
	private resize(): void {
		this.width = this.container.clientWidth;
		this.height = this.container.clientHeight;
		this.hasSize = this.width > 0 && this.height > 0;
		if (this.hasSize) {
			this.currentPixelRatio = this.pixelRatio();
			this.renderer.setPixelRatio(this.currentPixelRatio);
			this.renderer.setSize(this.width, this.height, false);
			this.stars.material.uniforms.uPixelRatio!.value = this.currentPixelRatio;
			this.camera.aspect = this.width / this.height;
			this.camera.updateProjectionMatrix();
			this.draw(); // redraw at once, so resizing never flashes an empty frame
		}
		this.updateDrawing();
	}

	private pixelRatio(): number {
		return Math.min(this.win.devicePixelRatio || 1, MAX_PIXEL_RATIO);
	}

	/** Drag to orbit, wheel to zoom, double-click to go back to the start view. */
	private listenToInput(): void {
		const canvas = this.canvas;
		const options = { signal: this.listeners.signal };

		canvas.addEventListener(
			'pointerdown',
			(event) => {
				if (event.button !== 0 || this.dragPointer !== null) return;
				this.dragPointer = event.pointerId;
				this.pressedAt = { x: event.offsetX, y: event.offsetY, time: event.timeStamp };
				this.dragged = false;
				canvas.setPointerCapture(event.pointerId);
				canvas.addClass('is-dragging');
			},
			options,
		);
		canvas.addEventListener(
			'pointermove',
			(event) => {
				this.pointer = { x: event.offsetX, y: event.offsetY };
				if (event.pointerId !== this.dragPointer) return;
				this.rig.drag(event.movementX, event.movementY);
				// Once the mouse really moves, it's a drag: stop hovering until it's let go.
				if (this.pressedAt && !wasClick(this.pressedAt, { ...this.pointer, time: this.pressedAt.time })) {
					this.dragged = true;
				}
			},
			options,
		);
		const endDrag = (event: PointerEvent) => {
			if (event.pointerId !== this.dragPointer) return;
			const pressedAt = this.pressedAt;
			this.dragPointer = null;
			this.pressedAt = null;
			this.dragged = false;
			// Pressed and let go in about the same place, over a star: that's a click on it.
			const released = { x: event.offsetX, y: event.offsetY, time: event.timeStamp };
			if (event.type === 'pointerup' && pressedAt && wasClick(pressedAt, released)) {
				// Look again right now: a quick click or tap can come before the next frame.
				this.pointer = { x: released.x, y: released.y };
				this.updateHover();
				if (this.hovered !== null) this.onSelect(this.hovered);
			}
			if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
			canvas.removeClass('is-dragging');
		};
		canvas.addEventListener('pointerup', endDrag, options);
		canvas.addEventListener('pointercancel', endDrag, options);
		canvas.addEventListener('pointerleave', () => (this.pointer = null), options);

		canvas.addEventListener(
			'wheel',
			(event) => {
				event.preventDefault(); // don't scroll anything else
				// Some mice report lines or pages instead of pixels.
				const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
				this.rig.zoom(event.deltaY * scale);
			},
			{ ...options, passive: false },
		);

		canvas.addEventListener('dblclick', () => this.resetView(), options);
	}
}
