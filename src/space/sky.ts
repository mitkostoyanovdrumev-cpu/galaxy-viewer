/**
 * The backdrop of the galaxy: distant stars and faint grey nebula clouds,
 * as Three.js objects.
 */
import {
	AdditiveBlending,
	BackSide,
	BufferAttribute,
	BufferGeometry,
	CubeCamera,
	HalfFloatType,
	Mesh,
	Points,
	Scene,
	ShaderMaterial,
	SphereGeometry,
	WebGLCubeRenderTarget,
	type IUniform,
	type WebGLRenderer,
} from 'three';
import { BAND, makeDistantGalaxies, makeStarfield } from './starfield';

/** How bright the nebula clouds get at their thickest (0 to 1). Keep it faint. */
const NEBULA_STRENGTH = 0.17;

/** The nebula is painted once, on six squares this many pixels wide. */
const NEBULA_PIXELS = 1024;

/** The sphere the nebula is painted on. It follows the camera, so it always looks infinitely far. */
export const NEBULA_RADIUS = 5000;

/** The distant stars: soft round points that keep the same size on screen. */
export function createStars(
	pixelRatio: number,
	brightness: IUniform<number>,
): Points<BufferGeometry, ShaderMaterial> {
	const data = makeStarfield();
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
	geometry.setAttribute('aSize', new BufferAttribute(data.sizes, 1));
	geometry.setAttribute('aBrightness', new BufferAttribute(data.brightness, 1));
	geometry.setAttribute('aColor', new BufferAttribute(data.colors, 3));

	const material = new ShaderMaterial({
		uniforms: { uPixelRatio: { value: pixelRatio }, uBrightness: brightness },
		vertexShader: /* glsl */ `
			attribute float aSize;
			attribute float aBrightness;
			attribute vec3 aColor;
			uniform float uPixelRatio;
			varying float vBrightness;
			varying vec3 vColor;
			void main() {
				vBrightness = aBrightness;
				vColor = aColor;
				gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
				gl_PointSize = aSize * uPixelRatio;
			}
		`,
		fragmentShader: /* glsl */ `
			uniform float uBrightness;
			varying float vBrightness;
			varying vec3 vColor;
			void main() {
				// A bright core with a soft glow fading to nothing at the edge: a round dot.
				float fromCenter = length(gl_PointCoord - 0.5) * 2.0;
				float glow = 1.0 - smoothstep(0.0, 1.0, fromCenter);
				float core = 1.0 - smoothstep(0.0, 0.4, fromCenter);
				gl_FragColor = vec4(mix(vColor, vec3(1.0), core * 0.35), vBrightness * min(1.0, 0.55 * glow + 0.8 * core) * uBrightness);
			}
		`,
		transparent: true,
		depthWrite: false,
		blending: AdditiveBlending,
	});

	const stars = new Points(geometry, material);
	stars.renderOrder = -2;
	return stars;
}

/** A few other galaxies, so far away that they are small, dim smudges. */
export function createDistantGalaxies(
	pixelRatio: number,
	brightness: IUniform<number>,
): Points<BufferGeometry, ShaderMaterial> {
	const data = makeDistantGalaxies();
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
	geometry.setAttribute('aSize', new BufferAttribute(data.sizes, 1));
	geometry.setAttribute('aSquash', new BufferAttribute(data.squash, 1));
	geometry.setAttribute('aAngle', new BufferAttribute(data.angles, 1));
	geometry.setAttribute('aColor', new BufferAttribute(data.colors, 3));
	const material = new ShaderMaterial({
		uniforms: { uPixelRatio: { value: pixelRatio }, uBrightness: brightness },
		vertexShader: /* glsl */ `
			attribute float aSize;
			attribute float aSquash;
			attribute float aAngle;
			attribute vec3 aColor;
			uniform float uPixelRatio;
			varying vec3 vColor;
			varying vec3 vShape; // the sine and cosine of its angle, and how round it looks
			void main() {
				vColor = aColor;
				vShape = vec3(sin(aAngle), cos(aAngle), aSquash);
				gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
				gl_PointSize = aSize * uPixelRatio;
			}
		`,
		fragmentShader: /* glsl */ `
			uniform float uBrightness;
			varying vec3 vColor;
			varying vec3 vShape;
			void main() {
				vec2 p = (gl_PointCoord - 0.5) * 2.0;
				p = vec2(p.x * vShape.y - p.y * vShape.x, (p.x * vShape.x + p.y * vShape.y) / vShape.z);
				float d = length(p);
				if (d > 1.0) discard;
				// A small bright middle in a faint disc, with a hint of two spiral arms.
				float arms = 0.75 + 0.25 * cos(2.0 * atan(p.y, p.x) - 7.0 * d);
				float light = 0.8 * exp(-d * d * 26.0) + 0.32 * exp(-d * d * 4.5) * arms;
				gl_FragColor = vec4(vColor, light * (1.0 - d) * uBrightness);
			}
		`,
		transparent: true,
		depthWrite: false,
		blending: AdditiveBlending,
	});
	const galaxies = new Points(geometry, material);
	galaxies.renderOrder = -2;
	return galaxies;
}

/** Faint clouds and the Milky Way on a huge sphere around the camera. */
export interface Nebula {
	mesh: Mesh<SphereGeometry, ShaderMaterial>;
	dispose(): void;
}

/**
 * Paints the clouds once, in every direction, and makes a sphere that shows
 * that picture. Working out the clouds takes the graphics card a while, so
 * doing it again every frame would be a waste: they never change.
 */
export function createNebula(renderer: WebGLRenderer, brightness: IUniform<number>): Nebula {
	const clouds = createClouds();
	const studio = new Scene();
	studio.add(clouds);
	const picture = new WebGLCubeRenderTarget(NEBULA_PIXELS, { type: HalfFloatType });
	new CubeCamera(1, NEBULA_RADIUS * 2, picture).update(renderer, studio);
	clouds.material.dispose();

	const material = new ShaderMaterial({
		uniforms: { uPicture: { value: picture.texture }, uBrightness: brightness },
		vertexShader: /* glsl */ `
			varying vec3 vDirection;
			void main() {
				vDirection = position;
				gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
			}
		`,
		fragmentShader: /* glsl */ `
			uniform samplerCube uPicture;
			uniform float uBrightness;
			varying vec3 vDirection;
			void main() {
				// A tiny bit of grain hides colour banding in the dark gradients.
				float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
				vec3 sky = textureCube(uPicture, vDirection).rgb * uBrightness;
				gl_FragColor = vec4(sky + (grain - 0.5) / 255.0, 1.0);
			}
		`,
		side: BackSide,
		depthWrite: false,
		depthTest: false,
	});
	const mesh = new Mesh(clouds.geometry, material);
	mesh.renderOrder = -3; // drawn first, behind everything else
	return {
		mesh,
		dispose() {
			mesh.geometry.dispose();
			material.dispose();
			picture.dispose();
		},
	};
}

/** The clouds themselves, worked out from layers of noise. */
function createClouds(): Mesh<SphereGeometry, ShaderMaterial> {
	const material = new ShaderMaterial({
		uniforms: { uStrength: { value: NEBULA_STRENGTH } },
		vertexShader: /* glsl */ `
			varying vec3 vDirection;
			void main() {
				vDirection = position;
				gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
			}
		`,
		fragmentShader: /* glsl */ `
			uniform float uStrength;
			varying vec3 vDirection;

			// A pseudo-random number for each whole-number point in space.
			float hash(vec3 p) {
				p = fract(p * 0.3183099 + 0.1);
				p *= 17.0;
				return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
			}

			// Smooth noise: blends the random numbers of the 8 surrounding points.
			float noise(vec3 p) {
				vec3 i = floor(p);
				vec3 f = fract(p);
				f = f * f * (3.0 - 2.0 * f);
				return mix(
					mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
						mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
					mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
						mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
					f.z);
			}

			// Layers of noise, each finer and fainter: gives cloudy, wispy shapes.
			float clouds(vec3 p) {
				float total = 0.0;
				float strength = 0.5;
				for (int i = 0; i < 5; i++) {
					total += strength * noise(p);
					p = p * 2.03 + vec3(1.7, 9.2, 3.1);
					strength *= 0.5;
				}
				return total;
			}

			void main() {
				vec3 direction = normalize(vDirection);
				// Pushes the clouds around a little, so they swirl instead of looking like fog.
				vec3 swirl = vec3(clouds(direction * 2.1), clouds(direction * 2.1 + 7.0), clouds(direction * 2.1 + 19.0)) - 0.5;
				float where = clouds(direction * 1.4 + vec3(3.0) + swirl * 0.9);   // which parts of the sky have clouds
				float wisps = clouds(direction * 4.5 + vec3(11.0) + swirl * 2.4);  // finer detail inside them
				float cloud = smoothstep(0.44, 0.76, where) * (0.25 + 0.9 * wisps * wisps);

				// The Milky Way: a soft band of light round the sky, broken up by lanes of dark dust.
				float away = dot(direction, vec3(${BAND.pole.join(', ')})) + swirl.x * 0.16;
				float band = exp(-away * away / ${(2 * (BAND.width * 1.15) ** 2).toFixed(5)});
				float heart = exp(-away * away / ${(2 * (BAND.width * 0.45) ** 2).toFixed(5)});
				float dust = smoothstep(0.42, 0.66, clouds(direction * 3.4 + vec3(31.0) + swirl * 2.8));
				float milky = (band * 0.5 + heart * 0.5) * (0.35 + 0.9 * wisps) * (1.0 - 0.8 * dust * (0.35 + 0.65 * band));
				vec3 space = vec3(0.008, 0.008, 0.011);
				// Only a hint of colour: cool blue-grey in some places, warm brown in others.
				float warm = smoothstep(0.4, 0.62, clouds(direction * 1.7 + vec3(43.0)));
				vec3 tint = mix(vec3(0.70, 0.80, 1.0), vec3(1.0, 0.82, 0.68), warm);
				vec3 light = tint * cloud * uStrength + mix(vec3(0.86, 0.9, 1.0), vec3(1.0, 0.88, 0.76), heart) * milky * uStrength * 1.05;
				gl_FragColor = vec4(space + light, 1.0);
			}
		`,
		side: BackSide,
		depthWrite: false,
		depthTest: false,
	});

	return new Mesh(new SphereGeometry(NEBULA_RADIUS, 48, 32), material);
}
