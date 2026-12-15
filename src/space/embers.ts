/**
 * Embers: tiny glowing specks that the black hole pulls in. Each one starts at
 * the edge of the disc, spirals inwards faster and faster, and burns up at the
 * inner edge. Then it starts again somewhere else.
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, type IUniform } from 'three';
import { seededRandom } from './starfield';

const EMBERS = {
	/** Where they start and end, in hole sizes. */
	from: 13.5,
	to: 2.6,
	/** How long one takes to fall in, in seconds: between these two. */
	shortest: 9,
	longest: 22,
	/** Size in hole sizes, and the smallest on screen, in pixels. */
	size: 0.045,
	minPixels: 1.6,
};

export class Embers {
	readonly points: Points<BufferGeometry, ShaderMaterial>;

	/**
	 * @param unit the size of the hole, in galaxy units.
	 * @param spin how fast the disc turns at a distance of 1 hole size, in radians per second.
	 */
	constructor(count: number, unit: number, spin: number, brightness: IUniform<number>) {
		const random = seededRandom(11);
		const values = (make: () => number) => new BufferAttribute(Float32Array.from({ length: count }, make), 1);
		const geometry = new BufferGeometry();
		geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
		geometry.setAttribute('aAngle', values(() => random() * 2 * Math.PI));
		geometry.setAttribute('aDelay', values(random));
		geometry.setAttribute('aSeconds', values(() => EMBERS.shortest + (EMBERS.longest - EMBERS.shortest) * random()));
		geometry.setAttribute('aLift', values(() => (random() * 2 - 1) * 0.9));
		geometry.setAttribute('aGlow', values(() => 0.35 + 0.65 * random() ** 2));

		const material = new ShaderMaterial({
			uniforms: {
				uTime: { value: 0 },
				uDim: { value: 1 },
				uScale: { value: 1 },
				uMinPixels: { value: 1 },
				uGalaxyBrightness: brightness,
			},
			vertexShader: /* glsl */ `
				attribute float aAngle;
				attribute float aDelay;
				attribute float aSeconds;
				attribute float aLift;
				attribute float aGlow;
				uniform float uTime;
				uniform float uScale;
				uniform float uMinPixels;
				varying vec4 vLight;
				void main() {
					float turn = uTime / aSeconds + aDelay;
					float fallen = fract(turn);
					// Slowly at first, then faster and faster.
					float r = mix(${EMBERS.from.toFixed(2)}, ${EMBERS.to.toFixed(2)}, fallen * fallen * 0.55 + fallen * 0.45);
					// Every time round it starts somewhere else. Closer in, it goes round quicker.
					float angle = aAngle + floor(turn) * 2.4 + fallen * aSeconds * ${spin.toFixed(4)} * pow(r, -1.5) * 0.75;
					float height = aLift * (r / ${EMBERS.from.toFixed(2)}) * (1.0 - fallen * 0.7);
					vec4 view = modelViewMatrix * vec4(r * cos(angle), height, r * sin(angle), 1.0);
					gl_Position = projectionMatrix * view;

					float size = ${(EMBERS.size * unit).toFixed(4)} * (0.6 + aGlow) * uScale / -view.z;
					gl_PointSize = max(size * 3.0, uMinPixels);
					float flicker = 0.75 + 0.25 * sin(uTime * 5.0 + aAngle * 40.0);
					float shows = smoothstep(0.0, 0.12, fallen) * (1.0 - smoothstep(0.93, 1.0, fallen));
					vLight = vec4(mix(vec3(1.0, 0.47, 0.18), vec3(1.0, 0.86, 0.66), fallen), shows * aGlow * flicker);

					// Hidden when it's behind the hole and its bright ring.
					vec3 eye = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
					vec3 way = vec3(r * cos(angle), height, r * sin(angle)) - eye;
					float closest = dot(-eye, normalize(way));
					if (closest < length(way)) vLight.a *= smoothstep(4.6, 5.6, length(eye + normalize(way) * closest));
				}
			`,
			fragmentShader: /* glsl */ `
				uniform float uDim;
				uniform float uGalaxyBrightness;
				varying vec4 vLight;
				void main() {
					float d = length(gl_PointCoord - 0.5) * 2.0;
					float light = exp(-d * d * 7.0) * (1.0 - smoothstep(0.8, 1.0, d));
					gl_FragColor = vec4(vLight.rgb, vLight.a * light * uDim * uGalaxyBrightness);
				}
			`,
			transparent: true,
			depthTest: false,
			depthWrite: false,
			blending: AdditiveBlending,
		});
		this.points = new Points(geometry, material);
		this.points.frustumCulled = false; // the shader moves them
	}

	/** @param scale screen pixels per galaxy unit, one unit away from the camera. */
	update(seconds: number, scale: number, pixelRatio: number): void {
		const { uniforms } = this.points.material;
		uniforms.uTime!.value = seconds;
		uniforms.uScale!.value = scale;
		uniforms.uMinPixels!.value = EMBERS.minPixels * pixelRatio;
	}

	set dim(value: number) {
		this.points.material.uniforms.uDim!.value = value;
	}

	dispose(): void {
		this.points.geometry.dispose();
		this.points.material.dispose();
	}
}
