/**
 * The soft glow (bloom) around bright stars. The scene is first drawn to an
 * off-screen picture; its brightest parts are blurred and added back on top,
 * so the sharp picture stays sharp.
 */
import { HalfFloatType, Vector2, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/** Keep the glow gentle: a strong one turns stars into flat white discs. */
const GLOW = {
	strength: 0.3,
	/** How far it spreads, from 0 to 1. */
	spread: 0.85,
	/** Only things brighter than this glow, so faint lines and dust stay crisp. */
	threshold: 0.6,
};

export class Glow {
	private readonly composer: EffectComposer;
	private readonly bloom: UnrealBloomPass;

	constructor(renderer: WebGLRenderer, scene: Scene, camera: Camera) {
		// Smooth edges (samples) and more than 256 shades, so dark gradients don't show bands.
		const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
		this.composer = new EffectComposer(renderer, target);
		this.bloom = new UnrealBloomPass(new Vector2(1, 1), GLOW.strength, GLOW.spread, GLOW.threshold);
		this.composer.addPass(new RenderPass(scene, camera));
		this.composer.addPass(this.bloom);
	}

	setSize(width: number, height: number, pixelRatio: number): void {
		this.composer.setPixelRatio(pixelRatio);
		this.composer.setSize(width, height);
	}

	/** Makes the glow weaker (below 1), for when something very bright fills much of the picture. */
	setShare(share: number): void {
		this.bloom.strength = GLOW.strength * share;
	}

	render(): void {
		this.composer.render();
	}

	dispose(): void {
		this.bloom.dispose();
		this.composer.dispose();
	}
}
