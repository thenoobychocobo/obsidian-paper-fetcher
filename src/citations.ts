/**
 * Formats author names, citation keys and bibliography entries. Works on plain values, so it
 * serves both newly fetched papers (`variables.ts`) and existing notes (`paperNotes.ts`).
 */

export type ReferenceStyle = "apa" | "mla" | "chicago" | "ieee";

/** What a bibliography entry is built from. */
export interface ReferenceData {
	title: string;
	authors: string[];
	/** "YYYY-MM-DD" */
	published: string;
	/** arXiv ID without version. */
	arxivId: string;
}

/** Lowercase words that belong to the surname after them (e.g. "van der Maaten", "de Freitas"). */
const SURNAME_PARTICLES = new Set(
	"van von der den de del della di da das do dos du la le ten ter zu zur af al el bin ibn 't".split(
		" ",
	),
);

/** Particle pairs that are safe to match in any casing (e.g. "Aaron Van Den Oord"). */
const SURNAME_PARTICLE_PAIRS = new Set(["van der", "van den", "van de", "von der", "de la"]);

/**
 * Guesses whether an author is a group rather than a person. A name counts as a group if it:
 * - contains "Collaboration" or "Consortium" (e.g. "ATLAS Collaboration"),
 * - ends in "Team" or "Group" (e.g. "Gemini Team"), or
 * - starts with "The".
 */
function isGroupName(name: string): boolean {
	return /\b(collaboration|consortium)\b|\b(team|group)$|^the\s/i.test(name.trim());
}

/**
 * Splits a person's name into given names, surname and suffix. arXiv only gives names as
 * plain "Given Surname" strings, so this is a best guess:
 *
 * 1. A trailing "Jr.", "Sr.", "II", "III" or "IV" is the suffix, not the surname.
 * 2. The surname is the last remaining word, plus any particles right before it.
 * 3. The first word is never part of the surname, so "Di He" gives "He".
 *
 * Particles only match in lowercase, because a capitalized one is ambiguous: "Van" is part of
 * the surname in "Luc Van Gool", but usually a middle name in "Nguyen Van Anh". The exceptions
 * are the unambiguous SURNAME_PARTICLE_PAIRS.
 *
 * Known limits: double surnames without a particle ("Gabriel García Márquez" gives "Márquez")
 * and names written surname first.
 */
function splitPersonName(name: string): { given: string[]; surname: string; suffix?: string } {
	const parts = name.trim().split(/\s+/);

	let suffix: string | undefined;
	if (parts.length > 2 && /^([JjSs]r\.?|II|III|IV)$/.test(parts[parts.length - 1] ?? "")) {
		suffix = parts.pop();
	}

	// Step backwards from the last word for as long as the words before it are particles
	let start = parts.length - 1;
	while (start > 1) {
		const previous = parts[start - 1] ?? "";
		const previousPair = `${parts[start - 2] ?? ""} ${previous}`.toLowerCase();
		if (start > 2 && SURNAME_PARTICLE_PAIRS.has(previousPair)) start -= 2;
		else if (SURNAME_PARTICLES.has(previous)) start -= 1;
		else break;
	}

	return {
		given: parts.slice(0, start),
		// "John Smith, Jr." leaves a comma behind once the suffix is removed
		surname: parts.slice(start).join(" ").replace(/,$/, ""),
		suffix,
	};
}

/** Returns a person's surname, or a group's whole name without a leading "The". */
export function getLastName(name: string): string {
	return isGroupName(name) ? name.trim().replace(/^the\s+/i, "") : splitPersonName(name).surname;
}

/** Formats authors for in-text citations: "Vaswani", "Vaswani & Shazeer" or "Vaswani et al.". */
export function formatCitationAuthor(authors: string[]): string {
	return joinLastNames(authors.map((name) => getLastName(name)));
}

/** Same as formatCitationAuthor(), for when only the last names are known. */
export function joinLastNames(lastNames: string[]): string {
	const [first, second] = lastNames;
	if (!first) return "";
	if (lastNames.length === 1) return first;
	if (lastNames.length === 2 && second) return `${first} & ${second}`;
	return `${first} et al.`;
}

/**
 * Turns given names into initials: "Jean-Luc" -> "J.-L.", and "A.N." -> "A. N.". Nicknames in
 * brackets are left out, as in "Yuji (Alice)" -> "Y.".
 */
function formatInitials(given: string[]): string {
	return given
		.join(" ")
		.replace(/\([^)]*\)/g, " ")
		.split(/\s+/)
		.filter(Boolean)
		.map((part) =>
			part
				.split("-")
				.filter(Boolean)
				.map((piece) =>
					piece
						.split(".")
						.filter(Boolean)
						.map((name) => `${name.charAt(0)}.`)
						.join(" "),
				)
				.join("-"),
		)
		.join(" ");
}

/** Formats "Ashish Vaswani" as "Vaswani, A."; groups and single names stay as they are. */
function formatReferenceName(name: string): string {
	if (isGroupName(name)) return name.trim();

	const { given, surname, suffix } = splitPersonName(name);
	if (given.length === 0) return surname;

	return [surname, formatInitials(given), suffix].filter(Boolean).join(", ");
}

/** Joins authors APA-style: all of them up to 20, otherwise the first 19 and the last. */
function formatReferenceAuthors(authors: string[]): string {
	const names = authors.map((name) => formatReferenceName(name));
	const last = names.pop();
	if (last === undefined) return "";
	if (names.length === 0) return last;
	if (names.length >= 20) return `${names.slice(0, 19).join(", ")}, ... ${last}`;
	return `${names.join(", ")}, & ${last}`;
}

/** Joins names as "A", "A and B" or "A, B, and C". */
function joinNames(names: string[]): string {
	if (names.length <= 2) return names.join(" and ");
	return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

/** Formats "Ashish Vaswani" as "Vaswani, Ashish"; groups and single names stay as they are. */
function invertName(name: string): string {
	if (isGroupName(name)) return name.trim();
	const { given, surname, suffix } = splitPersonName(name);
	return [surname, given.join(" "), suffix].filter(Boolean).join(", ");
}

/** Joins authors for MLA and Chicago, where only the first name is inverted. */
function formatInvertedAuthors(names: string[]): string {
	const [first, ...rest] = names;
	if (first === undefined) return "";
	const firstInverted = invertName(first);
	if (rest.length === 0) return firstInverted;

	const last = rest.pop();
	// Two authors only get a comma before "and" when the first name was inverted (and has a comma)
	if (rest.length === 0 && !firstInverted.includes(",")) return `${firstInverted} and ${last}`;
	return `${[firstInverted, ...rest].join(", ")}, and ${last}`;
}

function endWithPeriod(text: string): string {
	return !text || text.endsWith(".") ? text : `${text}.`;
}

/** Puts a title in quotes, adding `end` inside them unless the title has its own punctuation. */
function quoteTitle(title: string, end: string): string {
	const inner = title.replace(/"/g, "'");
	return `"${/[.?!]'?$/.test(inner) ? inner : inner + end}"`;
}

const MONTHS =
	"January February March April May June July August September October November December".split(
		" ",
	);
const MLA_MONTHS = "Jan. Feb. Mar. Apr. May June July Aug. Sept. Oct. Nov. Dec.".split(" ");

/** APA lists up to 20 authors, otherwise the first 19, an ellipsis and the last. */
function buildApaReference({ title, authors, published, arxivId }: ReferenceData): string {
	const names = endWithPeriod(formatReferenceAuthors(authors));
	const titlePart = /[.?!]"?$/.test(title) ? title : `${title}.`;
	const year = published.slice(0, 4);
	return `${names} (${year}). ${titlePart} arXiv. ${getArxivDoiUrl(arxivId)}`.trim();
}

/** MLA lists up to two authors, otherwise the first and "et al.". */
function buildMlaReference({ title, authors, published, arxivId }: ReferenceData): string {
	const names =
		authors.length > 2
			? `${invertName(authors[0] ?? "")}, et al.`
			: formatInvertedAuthors(authors);

	const [year, month, day] = published.split("-");
	const date = `${Number(day)} ${MLA_MONTHS[Number(month) - 1]} ${year}`;
	return `${endWithPeriod(names)} ${quoteTitle(title, ".")} arXiv, ${date}, ${getArxivDoiUrl(arxivId)}.`.trim();
}

/** Chicago lists up to six authors, otherwise the first three and "et al.". */
function buildChicagoReference({ title, authors, published, arxivId }: ReferenceData): string {
	const names =
		authors.length > 6
			? `${[invertName(authors[0] ?? ""), ...authors.slice(1, 3)].join(", ")}, et al.`
			: formatInvertedAuthors(authors);

	const [year, month, day] = published.split("-");
	const date = `${MONTHS[Number(month) - 1]} ${Number(day)}, ${year}`;
	return `${endWithPeriod(names)} ${quoteTitle(title, ".")} Preprint, arXiv, ${date}. ${getArxivDoiUrl(arxivId)}.`.trim();
}

/** IEEE puts initials first. It lists up to six authors, otherwise the first and "et al.". */
function buildIeeeReference({ title, authors, published, arxivId }: ReferenceData): string {
	const names = authors.map((name) => {
		if (isGroupName(name)) return name.trim();
		const { given, surname, suffix } = splitPersonName(name);
		return [formatInitials(given), surname, suffix].filter(Boolean).join(" ");
	});
	const joined = names.length > 6 ? `${names[0]} et al.` : joinNames(names);
	const start = joined ? `${joined}, ` : "";
	return `${start}${quoteTitle(title, ",")} ${published.slice(0, 4)}, arXiv:${arxivId}.`;
}

const REFERENCE_BUILDERS: Record<ReferenceStyle, (data: ReferenceData) => string> = {
	apa: buildApaReference,
	mla: buildMlaReference,
	chicago: buildChicagoReference,
	ieee: buildIeeeReference,
};

/** Builds a plain-text bibliography entry for an arXiv preprint. */
export function buildReference(style: ReferenceStyle, data: ReferenceData): string {
	return REFERENCE_BUILDERS[style](data);
}

export function getArxivDoiUrl(arxivId: string): string {
	return `https://doi.org/10.48550/arXiv.${arxivId}`;
}

/** Title words skipped when picking the main word for `cite_key`. */
const TITLE_STOPWORDS = new Set(
	"a an the and or of on in to for from with by at as is are do does can how what why when".split(
		" ",
	),
);

/** Letters that Unicode normalization can't split into a base letter plus an accent. */
const ASCII_LETTERS: Record<string, string> = {
	ß: "ss",
	æ: "ae",
	œ: "oe",
	ø: "o",
	ł: "l",
	đ: "d",
	ð: "d",
	þ: "th",
	ı: "i",
};

/**
 * Lowercases text and splits it into words of plain a-z and 0-9, dropping accents and
 * apostrophes. Citation keys stay ASCII because classic BibTeX can't handle other letters.
 */
function getPlainWords(text: string): string[] {
	return text
		.toLowerCase()
		.normalize("NFD")
		.replace(/[\p{M}'’]/gu, "")
		.replace(/[ßæœøłđðþı]/g, (letter) => ASCII_LETTERS[letter] ?? "")
		.split(/[^a-z0-9]+/)
		.filter(Boolean);
}

/** Builds a citation key such as "vaswani2017attention". */
export function buildCiteKey(lastName: string, year: string, title: string): string {
	const words = getPlainWords(title);
	const mainWord = words.find((word) => !TITLE_STOPWORDS.has(word)) ?? words[0] ?? "";
	return `${getPlainWords(lastName).join("")}${year}${mainWord}`;
}

/** Returns the text before the first colon, or the whole title if there is none. */
export function getShortTitle(title: string): string {
	const colonIndex = title.indexOf(":");
	return colonIndex !== -1 ? title.slice(0, colonIndex).trim() : title;
}
