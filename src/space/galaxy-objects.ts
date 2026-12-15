/**
 * The galaxy as Three.js objects: the center sphere, the orbit lines, a star
 * for each note and the dust belt. Stars and dust turn on the graphics card:
 * each one knows its distance, starting angle and speed, and the shader works
 * out where it is from the time.
 */
import {
	AdditiveBlending,
	BufferAttribute,
	BufferGeometry,
	Group,
	LineBasicMaterial,
	LineLoop,
	Mesh,
	Points,
	ShaderMaterial,
	SphereGeometry,
	type PerspectiveCamera,
	Vector3,
} from 'three';
import { makeDust } from '../galaxy/dust';
import type { GalaxyLayout } from '../galaxy/layout';

/** The center sphere's size, in galaxy units. */
export const SPHERE_RADIUS = 3.2;

/** How faint the orbit lines are (0 is invisible, 1 is white). */
const ORBIT_OPACITY = 0.13;

/**
 * Shared vertex shader for stars and dust: places each point on its orbit for
 * the current time, and sizes it by its distance from the camera.
 */
const ORBITING_POINTS_VERTEX = /* glsl */ `
	attribute float aRadius;
	attribute float aAngle;
	attribute float aHeight;
	attribute float aSpeed;
	attribute float aSize;
	attribute float aBrightness;
	uniform float uTime;
	uniform float uScale;      // pixels per galaxy unit, one unit away from the camera
	uniform float uMinPixels;  // the smallest a point may get on screen
	uniform float uSpriteScale; // how much bigger the drawn square is than the point, for its glow
	uniform vec3 uCameraPosition;
	uniform float uNearBoost;  // 0: same brightness all round; 1: much brighter on the camera's side
	uniform float uGalaxyRadius;
	varying float vBrightness;

	void main() {
		float angle = aAngle + aSpeed * uTime;
		vec3 position = vec3(aRadius * cos(angle), aHeight, aRadius * sin(angle));
		vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
		gl_Position = projectionMatrix * viewPosition;
		gl_PointSize = max(aSize * uSpriteScale * uScale / -viewPosition.z, uMinPixels);

		// Points on the side of the galaxy nearer the camera shine brighter.
		float centerDistance = length(uCameraPosition);
		float nearness = clamp(0.5 + (centerDistance - distance(position, uCameraPosition)) / (2.0 * uGalaxyRadius), 0.0, 1.0);
		vBrightness = aBrightness * mix(1.0, mix(0.3, 1.15, nearness), uNearBoost);
	}
`;

export class GalaxyObjects {
	readonly group = new Group();
	private readonly sphere: Mesh<SphereGeometry, ShaderMaterial>;
	private readonly pointMaterials: ShaderMaterial[] = [];
	private readonly disposables: { dispose(): void }[] = [];

	constructor(layout: GalaxyLayout, noteCount: number) {
		this.sphere = this.createSphere();
		if (layout.home !== null) this.group.add(this.sphere);
		for (const orbit of layout.orbits) this.group.add(this.createOrbitLine(orbit.radius));
		this.group.add(this.createDust(layout, noteCount));
		this.group.add(this.createStars(layout));
	}

	/**
	 * Moves everything on to `seconds` of galaxy time.
	 * @param scale pixels per galaxy unit, one unit away from the camera.
	 */
	update(seconds: number, camera: PerspectiveCamera, scale: number, pixelRatio: number): void {
		for (const material of this.pointMaterials) {
			material.uniforms.uTime!.value = seconds;
			material.uniforms.uScale!.value = scale;
			(material.uniforms.uCameraPosition!.value as Vector3).copy(camera.position);
			material.uniforms.uMinPixels!.value = (material.userData.minPixels as number) * pixelRatio;
		}
		this.sphere.rotation.y = seconds * 0.12; // the globe turns slowly
	}

	dispose(): void {
		for (const item of this.disposables) item.dispose();
		this.group.clear();
	}

	/** The center: a small grey globe with faint lines of latitude and longitude. */
	private createSphere(): Mesh<SphereGeometry, ShaderMaterial> {
		const geometry = new SphereGeometry(SPHERE_RADIUS, 64, 32);
		const material = new ShaderMaterial({
			vertexShader: /* glsl */ `
				varying vec3 vSurface;
				varying vec3 vViewNormal;
				void main() {
					vSurface = normalize(position);
					vViewNormal = normalize(normalMatrix * normal);
					gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
				}
			`,
			fragmentShader: /* glsl */ `
				varying vec3 vSurface;
				varying vec3 vViewNormal;
				const float PI = 3.14159265;
				void main() {
					// Distance to the nearest line of latitude and of longitude (every 22.5°).
					float latitude = asin(clamp(vSurface.y, -1.0, 1.0)) / (PI / 8.0);
					float longitude = atan(vSurface.z, vSurface.x) / (PI / 8.0);
					vec2 cell = abs(fract(vec2(latitude, longitude) + 0.5) - 0.5);
					vec2 width = fwidth(vec2(latitude, longitude)) * 1.2;
					vec2 onLine = 1.0 - smoothstep(width * 0.5, width, cell);
					float line = max(onLine.x, onLine.y);

					// Soft light from the upper left, and a light rim round the edge.
					vec3 normal = normalize(vViewNormal);
					float light = 0.45 + 0.55 * max(dot(normal, normalize(vec3(-0.4, 0.5, 1.0))), 0.0);
					float rim = smoothstep(0.55, 1.0, 1.0 - abs(normal.z));
					vec3 colour = vec3(0.58) * light;
					colour = mix(colour, vec3(0.22), line * 0.75);
					colour += vec3(0.22) * rim;
					gl_FragColor = vec4(colour, 1.0);
				}
			`,
		});
		this.disposables.push(geometry, material);
		return new Mesh(geometry, material);
	}

	/** A hairline circle at this distance from the center. */
	private createOrbitLine(radius: number): LineLoop {
		const segments = 256;
		const points = new Float32Array(segments * 3);
		for (let i = 0; i < segments; i++) {
			const angle = (i / segments) * 2 * Math.PI;
			points[i * 3] = radius * Math.cos(angle);
			points[i * 3 + 2] = radius * Math.sin(angle);
		}
		const geometry = new BufferGeometry();
		geometry.setAttribute('position', new BufferAttribute(points, 3));
		const material = new LineBasicMaterial({
			color: 0xffffff,
			transparent: true,
			opacity: ORBIT_OPACITY,
			depthWrite: false,
		});
		this.disposables.push(geometry, material);
		return new LineLoop(geometry, material);
	}

	/** A star for every note but the center one. */
	private createStars(layout: GalaxyLayout): Points {
		const stars = layout.stars;
		return this.createOrbitingPoints(
			{
				radius: Float32Array.from(stars, (s) => s.radius),
				angle: Float32Array.from(stars, (s) => s.angle),
				height: Float32Array.from(stars, (s) => s.height),
				speed: Float32Array.from(stars, (s) => s.speed),
				size: Float32Array.from(stars, (s) => s.size),
				brightness: Float32Array.from(stars, (s) => s.brightness),
			},
			{
				spriteScale: 3,
				minPixels: 3,
				nearBoost: 0,
				galaxyRadius: layout.radius,
				fragment: /* glsl */ `
					varying float vBrightness;
					void main() {
						// A bright core inside a soft, gentle glow.
						float d = length(gl_PointCoord - 0.5) * 2.0;
						float core = exp(-d * d * 18.0);
						float glow = exp(-d * d * 4.0) * 0.3;
						float edge = 1.0 - smoothstep(0.8, 1.0, d);
						gl_FragColor = vec4(vec3(1.0), vBrightness * (core + glow) * edge);
					}
				`,
			},
		);
	}

	/** The dust belt: thousands of tiny specks, brighter on the side nearer the camera. */
	private createDust(layout: GalaxyLayout, noteCount: number): Points {
		return this.createOrbitingPoints(makeDust(layout.belt, noteCount), {
			spriteScale: 2,
			minPixels: 1.2,
			nearBoost: 1,
			galaxyRadius: layout.belt.outer,
			fragment: /* glsl */ `
				varying float vBrightness;
				void main() {
					float d = length(gl_PointCoord - 0.5) * 2.0;
					gl_FragColor = vec4(vec3(1.0), vBrightness * exp(-d * d * 5.0) * (1.0 - smoothstep(0.85, 1.0, d)));
				}
			`,
		});
	}

	/** Points that go round the center: used for both the stars and the dust. */
	private createOrbitingPoints(
		data: {
			radius: Float32Array;
			angle: Float32Array;
			height: Float32Array;
			speed: Float32Array;
			size: Float32Array;
			brightness: Float32Array;
		},
		look: { spriteScale: number; minPixels: number; nearBoost: number; galaxyRadius: number; fragment: string },
	): Points {
		const geometry = new BufferGeometry();
		// Three.js needs a position for every point; the shader works out the real one.
		geometry.setAttribute('position', new BufferAttribute(new Float32Array(data.radius.length * 3), 3));
		geometry.setAttribute('aRadius', new BufferAttribute(data.radius, 1));
		geometry.setAttribute('aAngle', new BufferAttribute(data.angle, 1));
		geometry.setAttribute('aHeight', new BufferAttribute(data.height, 1));
		geometry.setAttribute('aSpeed', new BufferAttribute(data.speed, 1));
		geometry.setAttribute('aSize', new BufferAttribute(data.size, 1));
		geometry.setAttribute('aBrightness', new BufferAttribute(data.brightness, 1));

		const material = new ShaderMaterial({
			uniforms: {
				uTime: { value: 0 },
				uScale: { value: 1 },
				uMinPixels: { value: look.minPixels },
				uSpriteScale: { value: look.spriteScale },
				uCameraPosition: { value: new Vector3() },
				uNearBoost: { value: look.nearBoost },
				uGalaxyRadius: { value: look.galaxyRadius },
			},
			vertexShader: ORBITING_POINTS_VERTEX,
			fragmentShader: look.fragment,
			transparent: true,
			depthWrite: false,
			blending: AdditiveBlending,
		});
		material.userData.minPixels = look.minPixels;
		this.pointMaterials.push(material);
		this.disposables.push(geometry, material);

		const points = new Points(geometry, material);
		points.frustumCulled = false; // the shader moves the points, so Three.js can't tell where they are
		return points;
	}
}
