import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGalaxy } from '../galaxy-model';
import { LAYOUT, layoutGalaxy } from './layout';
import { linkFaintness } from './links';

/** A made-up vault with Home and these folders. */
function vault(folders: Record<string, number>) {
	const files = [{ path: 'Home.md', basename: 'Home' }];
	for (const [folder, count] of Object.entries(folders)) {
		for (let i = 0; i < count; i++) files.push({ path: `${folder}/N${i}.md`, basename: `N${i}` });
	}
	return buildGalaxy(files, {});
}

test('stars get smaller as the vault fills up, but a small vault keeps full-size stars', () => {
	const size = (notes: number) => layoutGalaxy(vault({ A: notes })).stars[0]!.size;
	assert.equal(size(50), LAYOUT.minStarSize);
	assert.equal(size(200), LAYOUT.minStarSize);
	assert.ok(size(1000) < size(200) && size(5000) < size(1000));
	assert.ok(size(50000) > 0.2, 'stars should never get too small to see');
});

test('a crowded folder becomes a band of stars, not a huge ring', () => {
	const layout = layoutGalaxy(vault({ Big: 3000, Small: 10 }));
	const [small, big] = layout.orbits;
	assert.ok(big!.spread > small!.spread * 2);
	const biggestRadius = Math.max(...layout.stars.map((star) => star.radius));
	assert.ok(small!.radius > LAYOUT.firstOrbit * 0.4, 'the small folder should not be squeezed to nothing');
	assert.ok(biggestRadius <= layout.radius);
});

test('in a huge vault, bands stay apart from each other and from the belt', () => {
	const folders: Record<string, number> = {};
	for (let i = 0; i < 14; i++) folders[`F${i}`] = 20 + i * i * 12;
	const layout = layoutGalaxy(vault(folders));
	layout.orbits.forEach((orbit, i) => {
		const inner = orbit.radius - orbit.spread;
		const outer = orbit.radius + orbit.spread;
		const next = layout.orbits[i + 1];
		if (next) assert.ok(outer < next.radius - next.spread, `${orbit.name} runs into ${next.name}`);
		assert.ok(outer < layout.belt.inner || inner > layout.belt.outer, `${orbit.name} is in the belt`);
	});
	for (const star of layout.stars) {
		const orbit = layout.orbits[star.orbit]!;
		assert.ok(Math.abs(star.radius - orbit.radius) <= orbit.spread + 1e-9);
	}
});

test('the black hole always fits inside the innermost orbit', () => {
	const folders: Record<string, number> = {};
	for (let i = 0; i < 40; i++) folders[`F${i}`] = 100;
	for (const galaxy of [vault({ A: 5 }), vault(folders)]) {
		const layout = layoutGalaxy(galaxy);
		const innermost = Math.min(...layout.stars.map((star) => star.radius));
		assert.ok(LAYOUT.holeRadius * layout.scale < innermost * 0.85);
	}
});

test('link lines get fainter when there are very many', () => {
	assert.equal(linkFaintness(50), 1);
	assert.equal(linkFaintness(300), 1);
	assert.ok(linkFaintness(2000) < 0.5);
	assert.ok(linkFaintness(20000) < linkFaintness(2000));
	assert.ok(linkFaintness(1e7) > 0);
});
