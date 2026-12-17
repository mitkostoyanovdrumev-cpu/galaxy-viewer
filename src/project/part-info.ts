/**
 * What the glass panel says about the project or one of its files. Plain data
 * with no Obsidian parts, so it can be tested on its own.
 */
import type { Project, ProjectPart } from './project';

export interface PartInfo {
	title: string;
	/** The line under the title, e.g. "Jarvis › tools · 5 connections". */
	meta: string;
	/** One text per paragraph. */
	about: string[];
	/** Lists of files to click on, e.g. the ones it uses. Empty lists are left out. */
	lists: { label: string; parts: { path: string; name: string }[] }[];
}

/** About one file, by its path in the project; null is about the project itself. Null if the file isn't there. */
export function partInfo(project: Project, path: string | null): PartInfo | null {
	if (path === null) {
		const folders = [...new Set(project.parts.map((part) => part.folder))]
			.sort((a, b) => (a === null ? -1 : b === null ? 1 : a.localeCompare(b)));
		return {
			title: project.name,
			meta: `Project · ${count(project.parts.length, 'file')}`,
			about: paragraphs(project.about, 'No description found. A README file in its folder would show up here.'),
			lists: folders.map((folder) => list(folder ?? 'Main files', project.parts.filter((part) => part.folder === folder))),
		};
	}

	const part = project.parts.find((candidate) => candidate.path === path);
	if (!part) return null;
	const uses = project.parts.filter((other) => part.uses.includes(other.path));
	const usedBy = project.parts.filter((other) => other.uses.includes(part.path));
	const connected = new Set([...uses, ...usedBy]).size;
	return {
		title: part.name,
		meta: [
			part.folder === null ? project.name : `${project.name} › ${part.folder}`,
			connected === 0 ? 'no connections' : count(connected, 'connection'),
		].join(' · '),
		about: paragraphs(part.about, 'This file doesn’t say what it does.'),
		lists: [list('Uses', uses), list('Used by', usedBy)].filter(({ parts }) => parts.length > 0),
	};
}

function list(label: string, parts: readonly ProjectPart[]) {
	return { label, parts: parts.map(({ path, name }) => ({ path, name })) };
}

function paragraphs(about: string, otherwise: string): string[] {
	return about === '' ? [otherwise] : about.split('\n\n');
}

function count(amount: number, word: string): string {
	return `${amount} ${word}${amount === 1 ? '' : 's'}`;
}
