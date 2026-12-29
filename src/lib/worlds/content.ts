/** Everything the site says. The worlds only decide how it is drawn. */
export interface Span {
	t: string;
	/** Id of the link this run belongs to. */
	link?: string;
}

export interface Link {
	id: string;
	label: string;
	href: string;
}

export const HELLO = "Hi, I'm Faan.";

export const BIO: Span[] = [
	{ t: 'Founder of ' },
	{ t: 'aionsec.ai', link: 'aionsec' },
	{ t: ', where I teach defenders to master\u00a0agents.' }
];

export const NOTE: Span[] = [
	{ t: 'Taking my C2 in Go course from AntiSyphon? The ' },
	{ t: 'course archive', link: 'course' },
	{ t: ' is\u00a0here.' }
];

/** The six socials, in the order the homepage lists them. */
export const SOCIALS: Link[] = [
	{ id: 'github', label: 'github', href: 'https://github.com/faanross' },
	{ id: 'youtube', label: 'youtube', href: 'https://www.youtube.com/@aionsec' },
	{ id: 'linkedin', label: 'linkedin', href: 'https://www.linkedin.com/in/faan-rossouw' },
	{ id: 'x', label: 'x', href: 'https://x.com/faanross' },
	{ id: 'email', label: 'email', href: 'mailto:moi@faanross.com' },
	{ id: 'discord', label: 'discord', href: 'https://discord.com/invite/Bzpk8yzZcf' }
];

export const LINKS: Link[] = [
	{ id: 'aionsec', label: 'aionsec.ai', href: 'https://aionsec.ai' },
	...SOCIALS,
	{ id: 'course', label: 'course archive', href: '/courses/course01' }
];

/** The page that is not there. */
export const LOST = 'Nothing to see here.';
export const BROKEN = 'Something went wrong.';
export const WAYS_OUT: Link[] = [
	{ id: 'home', label: 'faanross.com', href: '/' },
	{ id: 'aionsec', label: 'aionsec.ai', href: 'https://aionsec.ai' }
];

/** A word or link placed on a line by `flow`. */
export interface Run {
	t: string;
	link?: string;
	x: number;
	w: number;
	line: number;
}

/**
 * Word-wrap spans to `max` units, whatever a unit is (pixels, cells, strokes).
 * Links never break across lines, punctuation sticks to the word before it, and a
 * no-break space keeps the last two words together.
 */
export function flow(spans: Span[], max: number, measure: (s: string) => number, space = measure(' ')): Run[] {
	type Tok = { t: string; link?: string; w: number };
	const groups: Tok[][] = [];
	let glue = false;
	const push = (tok: Tok) => {
		if (glue && groups.length) groups[groups.length - 1].push(tok);
		else groups.push([tok]);
		glue = true;
	};
	for (const s of spans) {
		if (s.link) {
			push({ t: s.t, link: s.link, w: measure(s.t) });
			continue;
		}
		s.t.split(' ').forEach((part, i) => {
			const word = part.replace('\u00a0', ' ');
			if (i > 0) glue = false;
			if (word) push({ t: word, w: measure(word) });
		});
	}
	const out: Run[] = [];
	let x = 0;
	let line = 0;
	for (const g of groups) {
		const w = g.reduce((a, k) => a + k.w, 0);
		if (x > 0 && x + space + w > max) {
			x = 0;
			line++;
		} else if (x > 0) x += space;
		for (const k of g) {
			out.push({ ...k, x, line });
			x += k.w;
		}
	}
	return out;
}

export const lineCount = (runs: Run[]) => (runs.length ? runs[runs.length - 1].line + 1 : 0);
