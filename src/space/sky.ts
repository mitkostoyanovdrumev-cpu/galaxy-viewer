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
import { makeStarfield } from './starfield';

/** How bright the nebula clouds get at their thickest (0 to 1). Keep it faint. */
const NEBULA_STRENGTH = 0.17;

/** The nebula is painted once, on six squares this many pixels wide. */
const NEBULA_PIXELS = 768;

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

	const material = new ShaderMaterial({
		uniforms: { uPixelRatio: { value: pixelRatio }, uBrightness: brightness },
		vertexShader: /* glsl */ `
			attribute float aSize;
			attribute float aBrightness;
			uniform float uPixelRatio;
			varying float vBrightness;
			void main() {
				vBrightness = aBrightness;
				gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
				gl_PointSize = aSize * uPixelRatio;
			}
		`,
		fragmentShader: /* glsl */ `
			uniform float uBrightness;
			varying float vBrightness;
			void main() {
				// A bright core with a soft glow fading to nothing at the edge: a round dot.
				float fromCenter = length(gl_PointCoord - 0.5) * 2.0;
				float glow = 1.0 - smoothstep(0.0, 1.0, fromCenter);
				float core = 1.0 - smoothstep(0.0, 0.4, fromCenter);
				gl_FragColor = vec4(vec3(1.0), vBrightness * min(1.0, 0.55 * glow + 0.8 * core) * uBrightness);
			}
		`,
		transparent: true,
		depthWrite: false,
		blending: AdditiveBlending,
	});

	return new Points(geometry, material);
}

/** Faint grey clouds on a huge sphere around the camera. */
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
	mesh.renderOrder = -1; // drawn first, behind everything else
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
				float where = clouds(direction * 1.4 + vec3(3.0));     // which parts of the sky have clouds
				float wisps = clouds(direction * 4.5 + vec3(11.0));    // finer detail inside them
				float cloud = smoothstep(0.44, 0.76, where) * (0.4 + 0.6 * wisps);
				vec3 space = vec3(0.008, 0.008, 0.011);
				vec3 grey = vec3(0.86, 0.88, 0.93);
				gl_FragColor = vec4(space + grey * cloud * uStrength, 1.0);
			}
		`,
		side: BackSide,
		depthWrite: false,
		depthTest: false,
	});

	return new Mesh(new SphereGeometry(NEBULA_RADIUS, 48, 32), material);
}
