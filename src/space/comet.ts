/** An occasional comet: a thin streak with a fading tail that crosses the sky above the galaxy. */
import {
	AdditiveBlending,
	BufferAttribute,
	BufferGeometry,
	Line,
	QuadraticBezierCurve3,
	ShaderMaterial,
	Vector3,
	type IUniform,
} from 'three';

const COMET = {
	/** Seconds between comets: a random time between these two. */
	minWait: 14,
	maxWait: 40,
	/** How long a comet takes to cross, in seconds. */
	crossSeconds: 2.4,
	/** The length of its tail, as a share of its path. */
	tail: 0.35,
	points: 80,
};

export class Comet {
	readonly line: Line<BufferGeometry, ShaderMaterial>;
	private wait = COMET.minWait;
	private progress = 0;

	constructor(brightness: IUniform<number>) {
		const geometry = new BufferGeometry();
		geometry.setAttribute('position', new BufferAttribute(new Float32Array(COMET.points * 3), 3));
		const along = Float32Array.from({ length: COMET.points }, (_, i) => i / (COMET.points - 1));
		geometry.setAttribute('aAlong', new BufferAttribute(along, 1));
		const material = new ShaderMaterial({
			uniforms: { uHead: { value: 0 }, uTail: { value: COMET.tail }, uBrightness: brightness },
			vertexShader: /* glsl */ `
				attribute float aAlong;
				varying float vAlong;
				void main() {
					vAlong = aAlong;
					gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
				}
			`,
			fragmentShader: /* glsl */ `
				uniform float uHead;
				uniform float uTail;
				uniform float uBrightness;
				varying float vAlong;
				void main() {
					float behind = (uHead - vAlong) / uTail; // 0 at the head, 1 at the end of the tail
					if (behind < 0.0 || behind > 1.0) discard;
					gl_FragColor = vec4(vec3(1.0), 0.8 * pow(1.0 - behind, 2.0) * uBrightness);
				}
			`,
			transparent: true,
			depthWrite: false,
			blending: AdditiveBlending,
		});
		this.line = new Line(geometry, material);
		this.line.frustumCulled = false;
		this.line.visible = false;
	}

	/** Moves the comet on, or waits for the next one. */
	update(seconds: number, galaxyRadius: number): void {
		if (!this.line.visible) {
			this.wait -= seconds;
			if (this.wait > 0) return;
			this.setOff(galaxyRadius);
		}
		this.progress += seconds / COMET.crossSeconds;
		this.line.material.uniforms.uHead!.value = this.progress * (1 + COMET.tail);
		if (this.progress >= 1) {
			this.line.visible = false;
			this.wait = COMET.minWait + Math.random() * (COMET.maxWait - COMET.minWait);
		}
	}

	dispose(): void {
		this.line.geometry.dispose();
		this.line.material.dispose();
	}

	/** Picks a new curved path over the galaxy. */
	private setOff(galaxyRadius: number): void {
		const from = Math.random() * 2 * Math.PI;
		const to = from + 1.6 + Math.random() * 1.4;
		const radius = galaxyRadius * 1.5;
		const height = () => galaxyRadius * (0.2 + Math.random() * 0.5);
		const curve = new QuadraticBezierCurve3(
			new Vector3(radius * Math.cos(from), height(), radius * Math.sin(from)),
			new Vector3((Math.random() - 0.5) * radius, height(), (Math.random() - 0.5) * radius),
			new Vector3(radius * Math.cos(to), height(), radius * Math.sin(to)),
		);
		const position = this.line.geometry.getAttribute('position') as BufferAttribute;
		curve.getPoints(COMET.points - 1).forEach((point, i) => position.setXYZ(i, point.x, point.y, point.z));
		position.needsUpdate = true;
		this.progress = 0;
		this.line.visible = true;
	}
}
