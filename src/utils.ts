/** Returns a readable message from any thrown value (`catch` gives `unknown`, not `Error`). */
export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** One-line summary for suggestion lists, e.g. "2017 • Ashish Vaswani, Noam Shazeer, Niki Parmar et al." */
export function formatPaperSummary(year: string | undefined, authors: string[]): string {
	const names = authors.slice(0, 3).join(", ") + (authors.length > 3 ? " et al." : "");
	return [year, names].filter(Boolean).join(" • ");
}
