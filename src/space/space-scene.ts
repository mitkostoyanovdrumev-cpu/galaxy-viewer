/**
 * The 3D scene inside the galaxy tab: sets up Three.js, turns mouse input into
 * camera moves, keeps the picture sized to the tab, and only draws while the
 * tab can be seen.
 */
import { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { CameraRig } from './camera-rig';
import { RenderLoop } from './render-loop';
import { createNebula, createStars, NEBULA_RADIUS } from './sky';

/** Never draw at more than twice the screen's pixel density: sharper isn't visible, just slower. */
const MAX_PIXEL_RATIO = 2;

/** A window, including the observer classes that belong to it. */
type TabWindow = Window & {
	ResizeObserver: typeof ResizeObserver;
	IntersectionObserver: typeof IntersectionObserver;
};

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

	/** Switches off every input listener at once when the scene is disposed. */
	private readonly listeners = new AbortController();
	private readonly resizeObserver: ResizeObserver;
	private readonly visibilityObserver: IntersectionObserver;

	/** Whether the tab is on screen, and whether it has any size. Drawing needs both. */
	private onScreen = false;
	private hasSize = false;
	/** The pointer that is dragging the camera, if any. */
	private dragPointer: number | null = null;

	constructor(private readonly container: HTMLElement) {
		// The tab may live in a pop-out window, so use that window, not the main one.
		this.win = container.win as TabWindow;

		this.canvas = container.createEl('canvas', { cls: 'galaxy-viewer-canvas' });
		container.prepend(this.canvas); // behind the totals text
		this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true });
		this.renderer.setClearColor(0x020203, 1);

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

	/** Stops drawing for good and frees the graphics memory: called when the tab closes. */
	dispose(): void {
		this.loop.dispose();
		this.listeners.abort();
		this.resizeObserver.disconnect();
		this.visibilityObserver.disconnect();
		this.stars.geometry.dispose();
		this.stars.material.dispose();
		this.nebula.geometry.dispose();
		this.nebula.material.dispose();
		this.renderer.dispose();
		this.renderer.forceContextLoss();
		this.canvas.remove();
	}

	/** One frame: move the camera on, then draw. */
	private frame(seconds: number): void {
		this.rig.update(seconds);
		this.draw();
	}

	private draw(): void {
		const [x, y, z] = this.rig.position();
		this.camera.position.set(x, y, z);
		this.camera.lookAt(0, 0, 0);
		this.nebula.position.copy(this.camera.position);
		this.renderer.render(this.scene, this.camera);
	}

	/** Draw only while the tab is on screen and has a size. */
	private updateDrawing(): void {
		this.loop.setActive(this.onScreen && this.hasSize);
	}

	/** Matches the picture to the tab's size (also when moved to a screen with other pixel density). */
	private resize(): void {
		const width = this.container.clientWidth;
		const height = this.container.clientHeight;
		this.hasSize = width > 0 && height > 0;
		if (this.hasSize) {
			const pixelRatio = this.pixelRatio();
			this.renderer.setPixelRatio(pixelRatio);
			this.renderer.setSize(width, height, false);
			this.stars.material.uniforms.uPixelRatio!.value = pixelRatio;
			this.camera.aspect = width / height;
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
				canvas.setPointerCapture(event.pointerId);
				canvas.addClass('is-dragging');
			},
			options,
		);
		canvas.addEventListener(
			'pointermove',
			(event) => {
				if (event.pointerId === this.dragPointer) this.rig.drag(event.movementX, event.movementY);
			},
			options,
		);
		const endDrag = (event: PointerEvent) => {
			if (event.pointerId !== this.dragPointer) return;
			this.dragPointer = null;
			if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
			canvas.removeClass('is-dragging');
		};
		canvas.addEventListener('pointerup', endDrag, options);
		canvas.addEventListener('pointercancel', endDrag, options);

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

		canvas.addEventListener('dblclick', () => this.rig.reset(), options);
	}
}
