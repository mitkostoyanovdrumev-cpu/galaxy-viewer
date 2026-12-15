/**
 * Draws the far half of the galaxy behind the black hole, and the near half in
 * front of it.
 *
 * Everything in the galaxy is see-through light, so whatever is drawn last ends
 * up on top. The orbits go all the way round the hole, so they are drawn twice:
 * first only the parts behind it, and after the hole only the parts in front.
 */
import type { IUniform, Object3D, ShaderMaterial } from 'three';

/** The black hole itself is drawn at 0. */
const ORDER = { behind: -0.5, inFront: 1 };

/** For the shaders: whether a place is in the half that isn't being drawn now. Needs uCameraPosition. */
export const SIDES = /* glsl */ `
	uniform float uSide;  // -1 while drawing the half behind the hole, 1 for the half in front of it
	bool isOnOtherSide(vec3 place) {
		return dot(place.xz, uCameraPosition.xz) * uSide < 0.0;
	}
`;

/** The uniform that {@link SIDES} needs. */
export function sideUniform(): { uSide: IUniform<number> } {
	return { uSide: { value: 1 } };
}

/**
 * Makes the two halves of something: itself and a copy, sharing the same
 * geometry and material. Add both to the scene.
 */
export function bothSides<T extends Object3D & { material: ShaderMaterial }>(object: T): [T, T] {
	const behind = object.clone();
	for (const [half, side] of [[behind, -1], [object, 1]] as const) {
		half.renderOrder = side < 0 ? ORDER.behind : ORDER.inFront;
		half.onBeforeRender = () => {
			object.material.uniforms.uSide!.value = side;
			object.material.uniformsNeedUpdate = true;
		};
	}
	return [behind, object];
}
