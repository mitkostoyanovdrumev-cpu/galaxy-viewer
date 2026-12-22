import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arcPoint, SPARKS, sparkLimit, SparkTraffic, type Spark } from './sparks';
import { seededRandom } from '../space/starfield';

const run = (traffic: SparkTraffic, seconds: number, each: (sparks: readonly Spark[]) => void = () => {}) => {
	for (let t = 0; t < seconds; t += 1 / 60) {
		traffic.update(1 / 60);
		each(traffic.sparks);
	}
};

test('a path starts at one star, ends at the other, and bows up and outward between them', () => {
	const [from, to] = [[50, 0, -20], [50, 1, 20]] as [[number, number, number], [number, number, number]];
	assert.deepEqual(arcPoint(from, to, 0), from);
	arcPoint(from, to, 1).forEach((v, i) => assert.ok(Math.abs(v - to[i]!) < 1e-9));
	const [x, y] = arcPoint(from, to, 0.5);
	assert.ok(y > 2, 'it should rise above the disc');
	assert.ok(x > 52, 'it should bow away from the center');
});

test('a path straight through the center works too', () => {
	for (const v of arcPoint([-30, 0, 0], [30, 0, 0], 0.5)) assert.ok(Number.isFinite(v));
});

test('a vault with more links has more sparks, within limits', () => {
	assert.equal(sparkLimit(0), 0);
	assert.ok(sparkLimit(1) >= 1);
	assert.ok(sparkLimit(292) >= 6 && sparkLimit(292) <= 10);
	assert.equal(sparkLimit(1e6), SPARKS.most);
});

test('sparks keep travelling along links, never more than the limit at once', () => {
	const pairs: [number, number][] = [[0, 1], [1, 2], [2, 3], [0, 3]];
	const traffic = new SparkTraffic(pairs, 3, seededRandom(1));
	const seen = new Set<string>();
	let most = 0;
	run(traffic, 60, (sparks) => {
		most = Math.max(most, sparks.length);
		for (const { from, to } of sparks) seen.add([from, to].sort().join('-'));
	});
	assert.equal(most, 3);
	assert.deepEqual([...seen].sort(), ['0-1', '0-3', '1-2', '2-3']);
});

test('sparks travel both ways', () => {
	const traffic = new SparkTraffic([[0, 1]], 1, seededRandom(1));
	const starts = new Set<number>();
	run(traffic, 60, (sparks) => sparks.forEach((spark) => starts.add(spark.from)));
	assert.deepEqual([...starts].sort(), [0, 1]);
});

test('while a note is lit, new sparks only use its links; notes that have not appeared get none', () => {
	const traffic = new SparkTraffic([[0, 1], [1, 2], [2, 3]], 4, seededRandom(1));
	traffic.only(3);
	run(traffic, 10, (sparks) => {
		for (const spark of sparks) assert.ok(spark.from === 3 || spark.to === 3);
	});
	traffic.only(null);
	run(traffic, 10);
	traffic.allow((note) => note < 2);
	run(traffic, 10, (sparks) => {
		for (const spark of sparks) assert.ok(spark.from < 2 && spark.to < 2);
	});
});

test('a spark can be sent to any note, over and above the others, and says when it arrives', () => {
	const traffic = new SparkTraffic([[0, 1]], 1, seededRandom(1));
	run(traffic, 2);
	traffic.only(1);
	traffic.send(7, 5);
	traffic.send(7, 6, 0.5);
	const [first, second] = traffic.sparks.filter((spark) => spark.sent);
	assert.deepEqual([first!.from, first!.to, second!.to], [7, 5, 6]);
	const arrived: number[] = [];
	let usual = 0;
	for (let t = 0; t < 8; t += 1 / 60) {
		arrived.push(...traffic.update(1 / 60));
		usual = Math.max(usual, traffic.sparks.filter((spark) => !spark.sent).length);
		if (t < 0.4) assert.equal(second!.progress, 0, 'the second one waits its turn');
	}
	assert.deepEqual(arrived, [5, 6], 'each once, in order');
	assert.equal(usual, 1, 'the usual sparks carry on');
	assert.ok(!traffic.sparks.some((spark) => spark.sent), 'and then they are gone');
});

test('there is a limit to how many sparks are sent at once, and none go to a note that has not appeared', () => {
	const traffic = new SparkTraffic([], 0, seededRandom(1));
	for (let i = 0; i < 50; i++) traffic.send(0, i);
	assert.equal(traffic.sparks.length, SPARKS.mostSent);
	traffic.allow((note) => note < 3);
	assert.deepEqual(traffic.update(1 / 60), []);
	assert.equal(traffic.sparks.length, 3);
});

test('without links there are no sparks', () => {
	const traffic = new SparkTraffic([], 0, seededRandom(1));
	run(traffic, 5);
	assert.equal(traffic.sparks.length, 0);
});
