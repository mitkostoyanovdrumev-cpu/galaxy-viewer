/**
 * The shader that draws the black hole (see black-hole.ts).
 *
 * First it follows a ray of light for every pixel, bent by the hole's gravity,
 * and notes where it crosses the disc. Then it works out what the gas looks
 * like at those places: hair-thin glowing threads and wispy clumps, all
 * drifting along with the disc.
 */
import { FLARES } from '../galaxy/flares';

export interface HoleShape {
	/** The disc's inner and outer edge, and how far away light starts to bend, in hole sizes. */
	inner: number;
	outer: number;
	reach: number;
	/** How big the dark shadow looks, in hole sizes. */
	shadow: number;
	/** How fast the disc turns at a distance of 1, in radians per second. */
	spin: number;
}

export const HOLE_VERTEX = /* glsl */ `
	uniform vec3 uEye;
	varying vec3 vRay;
	void main() {
		vRay = position - uEye;
		gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
	}
`;

/** A number the way GLSL wants it: always with a decimal point. */
const f = (value: number) => value.toFixed(4);

export const holeFragment = ({ inner, outer, reach, shadow, spin }: HoleShape) => /* glsl */ `
	uniform vec3 uEye;         // the camera, seen from the hole
	uniform float uTime;
	uniform float uDim;
	uniform float uGalaxyBrightness;
	uniform vec4 uFlares[${FLARES.slots}];  // distance, angle, strength, length of the streak
	varying vec3 vRay;

	const float PI = 3.14159265;
	const float INNER = ${f(inner)};
	const float OUTER = ${f(outer)};
	const float REACH = ${f(reach)};
	const int MOST_HITS = 3;

	float hash(vec3 p) {
		p = fract(p * vec3(0.1031, 0.1030, 0.0973));
		p += dot(p, p.yxz + 33.33);
		return fract((p.x + p.y) * p.z);
	}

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

	// From heat to colour: a dark red rim, brown and tan threads, cream, and white where it is
	// hottest. Further out, the cooler gas turns more orange.
	vec3 glowColour(float heat, float outward) {
		vec3 c = mix(vec3(0.0), vec3(0.23, 0.065, 0.04), smoothstep(0.0, 0.12, heat));
		c = mix(c, vec3(0.49, 0.21, 0.125), smoothstep(0.12, 0.28, heat));
		c = mix(c, vec3(0.69, 0.385, 0.235), smoothstep(0.28, 0.44, heat));
		c = mix(c, vec3(0.85, 0.585, 0.395), smoothstep(0.44, 0.60, heat));
		c = mix(c, vec3(0.94, 0.765, 0.58), smoothstep(0.60, 0.76, heat));
		c = mix(c, vec3(0.985, 0.91, 0.79), smoothstep(0.76, 0.90, heat));
		c = mix(c, vec3(1.0, 0.975, 0.93), smoothstep(0.90, 1.05, heat));
		// Near the hole the light is creamier, less orange.
		c = mix(c, dot(c, vec3(0.3, 0.59, 0.11)) * vec3(1.06, 1.0, 0.91), 0.26 * (1.0 - outward));
		vec3 ember = c * vec3(1.08, 0.86, 0.66);
		return mix(c, ember, outward * (1.0 - smoothstep(0.7, 1.0, heat)));
	}

	// How much one pixel blurs the gas, across the threads and along them. Threads that are
	// thinner than a pixel can't be drawn; they would only flicker.
	float blurAcross;
	float blurAlong;
	// How much detail is left after that, to bring back the contrast that is lost with it.
	float detail;

	float layer(float across, vec2 along, float fine, float clumps, float seed, float strength) {
		float keep = 1.0 - smoothstep(0.3, 0.95, max(blurAcross * fine, blurAlong * clumps));
		if (keep <= 0.0) return 0.0;
		detail += keep * keep * strength * strength;
		return keep * strength * (noise(vec3(across * fine + seed * 17.3, along * clumps + seed * 5.1)) - 0.5);
	}

	// One copy of the gas, around 0: above is hot, below is dark.
	float gasAt(float across, float angle, float seed) {
		vec2 along = vec2(cos(angle), sin(angle));
		detail = 0.0;
		// Large bright and dark patches, which you can follow from far away.
		float patches = layer(across, along, 2.4, 1.5, seed + 8.0, 0.62);
		float threads = layer(across, along, 6.0, 1.7, seed, 0.46)
			+ layer(across, along, 17.0, 2.2, seed + 1.0, 0.44)
			+ layer(across, along, 41.0, 3.4, seed + 2.0, 0.36)
			+ layer(across, along, 88.0, 5.0, seed + 3.0, 0.17);
		// Wisps and clumps, like fur combed in the direction the gas flows.
		float fur = layer(across, along, 8.0, 3.6, seed + 4.0, 0.44)
			+ layer(across, along, 26.0, 8.5, seed + 5.0, 0.36)
			+ layer(across, along, 70.0, 20.0, seed + 6.0, 0.30)
			+ layer(across, along, 130.0, 46.0, seed + 7.0, 0.13);
		return (patches + threads + fur) * min(1.5, 1.07 / sqrt(max(detail, 0.1)));
	}

	// The gas as it drifts round. The inside turns much faster than the outside, which would
	// wind it up tighter and tighter. So two copies take turns: while one fades out, the other
	// starts afresh.
	float movingGas(float r, float angle) {
		const float CYCLE = 9.0;
		float speed = ${f(spin)} * pow(r, -1.5);
		vec2 slow = vec2(cos(angle - uTime * 0.05), sin(angle - uTime * 0.05));
		// The threads wave gently in and out, so they slide past each other.
		float across = log(r)
			+ 0.055 * (noise(vec3(slow * 2.3, uTime * 0.22)) - 0.5)
			+ 0.018 * sin(angle * 5.0 - uTime * 0.9 + r * 2.0)
			+ 0.020 * (noise(vec3(slow * 6.0, r * 1.5 - uTime * 0.35)) - 0.5);
		float total = 0.0;
		float power = 0.0;
		for (int i = 0; i < 2; i++) {
			float turn = uTime / CYCLE + float(i) * 0.5;
			float phase = fract(turn);
			float strength = 1.0 - abs(2.0 * phase - 1.0);
			float seed = mod(floor(turn), 64.0) + float(i) * 0.37;
			total += strength * gasAt(across, angle - speed * (phase - 0.5) * CYCLE, seed);
			power += strength * strength;
		}
		// Halfway, the two copies blur each other; this keeps the contrast the same all the time.
		return total / sqrt(power);
	}

	// Spots that light up and are drawn out into a streak behind them as they go round.
	float flares(float r, float angle) {
		float light = 0.0;
		for (int i = 0; i < ${FLARES.slots}; i++) {
			vec4 flare = uFlares[i];
			float ahead = mod(angle - flare.y + PI, 2.0 * PI) - PI;
			float streak = ahead > 0.0 ? exp(-ahead * ahead / 0.02) : exp(ahead / flare.w);
			float off = (r - flare.x) / (0.11 * flare.x);
			light += flare.z * streak * exp(-off * off);
		}
		return light;
	}

	// The colour of the gas where a ray crosses the disc, and how much it hides what's behind.
	// \`slant\` is how straight the ray goes through; \`turning\` is how much the gas moves towards you.
	vec4 disc(float r, float angle, float slant, float turning) {
		float outward = (r - INNER) / (OUTER - INNER);
		float gas = movingGas(r, angle);

		// Slow waves of heat that roll outwards.
		float waves = 1.0 + 0.10 * sin(r * 1.9 - uTime * 1.15 + 1.5 * sin(angle + uTime * 0.13));
		float heat = (0.55 - 0.17 * outward + 0.12 * exp(-outward * 9.0)) * waves;
		heat += gas * (0.74 - 0.10 * outward);
		heat *= 1.0 + 0.16 * turning;

		// Looking along the disc, you look through much more gas: that makes the white-hot bar.
		float depth = min(1.0 / max(slant, 0.06), 8.0);
		heat += 0.042 * (depth - 1.0) * (1.0 - 0.6 * outward);
		heat += 0.85 * flares(r, angle);

		// Soft edges that glow dark red; the outer one is frayed.
		float innerEdge = smoothstep(-0.005, 0.075, outward);
		float outerEdge = smoothstep(1.0, 0.50, outward - gas * 0.45) * smoothstep(1.0, 0.88, outward);
		heat *= innerEdge * (0.25 + 0.75 * outerEdge);
		float cover = 1.0 - exp(-innerEdge * outerEdge * max(0.3, 1.5 + 1.5 * gas) * (0.9 + 0.5 * depth));
		cover *= smoothstep(0.0, 0.16, heat);

		// Squeeze the hottest parts together, so you can still see the gas in the white-hot bar.
		heat = max(heat, 0.0);
		heat = heat < 0.72 ? heat : 0.72 + (heat - 0.72) * 0.55;
		vec3 colour = glowColour(heat, smoothstep(0.1, 0.9, outward));
		return vec4(colour * (1.0 + 0.35 * clamp(heat - 1.0, 0.0, 1.0)), cover);
	}

	void main() {
		vec3 ray = normalize(vRay);
		vec3 place = uEye;

		// Skip the empty space between the camera and the hole's surroundings.
		float toward = dot(place, ray);
		float outside = dot(place, place) - REACH * REACH;
		if (outside > 0.0) {
			float inside = toward * toward - outside;
			if (inside < 0.0) discard;
			place += ray * (-toward - sqrt(inside));
		}

		// How far the ray would pass from the hole if it weren't bent. It decides how it bends.
		vec3 around = cross(place, ray);
		float pull = dot(around, around);
		float miss = sqrt(pull);

		// Where the ray crosses the disc: the place (x and z), how slanted, and the gas's motion towards you.
		vec4 hits[MOST_HITS];
		for (int i = 0; i < MOST_HITS; i++) hits[i] = vec4(1000.0, 0.0, 1.0, 0.0);
		int count = 0;

		vec3 haze = vec3(0.0);
		float rim = 0.0;       // how much gas the ray meets while skimming along the disc
		float rimHeat = 0.0;
		bool swallowed = false;
		for (int i = 0; i < STEPS; i++) {
			float r = length(place);
			if (r < 1.0) { swallowed = true; break; }
			if (r > REACH * 1.01 && dot(place, ray) > 0.0) break;

			float step = clamp(r * STEP_SIZE, 0.04, 1.1);
			vec3 bend = -1.5 * pull * place / pow(r, 5.0);
			vec3 next = place + ray * step + 0.5 * bend * step * step;
			float nextR = length(next);
			vec3 nextBend = -1.5 * pull * next / pow(nextR, 5.0);
			vec3 nextRay = ray + 0.5 * (bend + nextBend) * step;

			if (place.y * next.y < 0.0 && count < MOST_HITS) {
				vec3 hit = mix(place, next, place.y / (place.y - next.y));
				float hitR = length(hit.xz);
				if (hitR > INNER && hitR < OUTER) {
					vec3 way = normalize(ray);
					vec3 motion = vec3(-hit.z, 0.0, hit.x) / hitR;
					hits[count] = vec4(hit.xz, abs(way.y), -dot(motion, way) * sqrt(INNER / hitR));
					count++;
				}
			}

			// The disc isn't paper-thin. From exactly the side you look into its edge, so it
			// stays a glowing bar there instead of shrinking to nothing.
			float thick = 0.02 * r;
			if (r > INNER && r < OUTER && min(abs(place.y), abs(next.y)) < thick * 3.0 || place.y * next.y < 0.0) {
				float rise = next.y - place.y;
				float along = abs(rise) < 0.001
					? 1.0 - pow(tanh(place.y / thick), 2.0)
					: thick * (tanh(next.y / thick) - tanh(place.y / thick)) / rise;
				float outward = clamp((r - INNER) / (OUTER - INNER), 0.0, 1.0);
				float gas = along * step * smoothstep(0.0, 0.06, outward) * smoothstep(1.0, 0.45, outward)
					* (1.0 - smoothstep(0.06, 0.2, abs(normalize(ray).y)))
					* (0.4 + 1.2 * noise(vec3(place.x * 0.9 + uTime * 0.5, r * 1.6, place.z * 0.9 - uTime * 0.3)));
				rim += gas;
				rimHeat += gas * (0.95 - 0.5 * outward);
			}

			// Thin smoke around the disc: dark red near it, brown further out, in drifting wisps.
			float mist = exp(-abs(place.y) * 1.0 - r * 0.15) * smoothstep(REACH, REACH * 0.55, r);
			#ifdef SMOKE
				if (mist > 0.01) mist *= 0.15 + 1.9 * pow(noise(vec3(place.x, place.y * 2.2, place.z) * 0.75 + vec3(uTime * 0.16, -uTime * 0.05, uTime * 0.11)), 1.6);
			#endif
			haze += mist * step * mix(vec3(0.085, 0.030, 0.018), vec3(0.052, 0.027, 0.028), smoothstep(3.0, 11.0, r));

			place = next;
			ray = nextRay;
		}

		// Now draw the gas at those places, the nearest first.
		vec3 colour = vec3(0.0);
		float through = 1.0;   // how much light still gets past the disc
		for (int i = 0; i < MOST_HITS; i++) {
			vec4 hit = hits[i];
			float r = length(hit.xy);
			vec2 along = hit.xy / r;
			blurAcross = fwidth(r) / r;
			blurAlong = length(fwidth(along));
			if (i >= count || through < 0.01) continue;
			vec4 gas = disc(r, atan(hit.y, hit.x), hit.z, hit.w);
			// Light that went round the hole first squeezes the whole disc into a hair's
			// breadth. That can't be drawn pixel by pixel; the thin ring below stands for it.
			if (i > 0) gas.a *= 1.0 - smoothstep(0.12, 0.5, blurAcross);
			colour += through * gas.rgb * gas.a;
			through *= 1.0 - gas.a;
		}

		if (rim > 0.001) {
			float solid = 1.0 - exp(-rim * 0.8);
			colour = mix(colour, glowColour(rimHeat / rim, 0.3), solid);
			through *= 1.0 - solid;
		}

		// Light that circled the hole before it got away: a hair-thin ring just outside the shadow.
		float width = max(fwidth(miss) * 0.8, 0.022);
		float ring = exp(-pow((miss - ${f(shadow + 0.02)}) / width, 2.0)) * min(1.0, 0.05 / width + 0.35);
		ring *= 0.8 + 0.2 * sin(uTime * 0.7);
		colour += through * ring * vec3(1.0, 0.80, 0.60) * 0.6;

		// The shadow isn't quite black: a trace of deep blue, as in the glass of a lens.
		if (swallowed) colour += through * vec3(0.010, 0.048, 0.078) * smoothstep(0.0, ${f(shadow)}, miss);
		colour += haze * (0.35 + 0.65 * through);

		float cover = swallowed ? 1.0 : 1.0 - through;
		gl_FragColor = vec4(colour * uDim * uGalaxyBrightness, cover);
	}
`;
