/**
 * Adds the project to the vault's galaxy: the project itself and each of its
 * files become stars, so everything that works for notes (hovering, searching,
 * the tour) works for them too. Plain data, so it can be tested on its own.
 */
import type { Galaxy, GalaxyNote } from '../galaxy-model';
import type { Project } from './project';

/** Goes in front of the project's paths. A note's path can't have a colon, so they never get mixed up. */
const PREFIX = 'project:';

/** The path of a project file in the galaxy, or of the project itself. */
export function galaxyPath(part: string | null): string {
	return PREFIX + (part ?? '');
}

/** The galaxy with the project's stars after the vault's own. */
export function addProject(galaxy: Galaxy, project: Project | null): Galaxy {
	if (!project || project.parts.length === 0) return galaxy;
	const core = galaxy.notes.length;
	const star = (part: string | null, name: string, orbit: string | null, created: number): GalaxyNote => ({
		path: galaxyPath(part), name, orbit, tags: [], created, project: true,
	});
	const oldest = Math.min(...project.parts.map((part) => part.created));
	const positions = new Map(project.parts.map((part, i) => [part.path, core + 1 + i]));
	const links = project.parts.flatMap((part) => {
		const from = positions.get(part.path)!;
		const uses = part.uses.map((path) => ({ from, to: positions.get(path)! }));
		return [{ from: core, to: from }, ...uses]; // every file belongs to the project itself
	});
	return {
		...galaxy,
		notes: [
			...galaxy.notes,
			star(null, project.name, null, oldest),
			...project.parts.map((part) => star(part.path, part.name, part.folder, part.created)),
		],
		links: [...galaxy.links, ...links],
		core,
	};
}
