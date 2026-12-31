import { App, SuggestModal, prepareSimpleSearch } from "obsidian";
import { LinkText, PaperNote } from "./paperNotes";
import { formatPaperSummary } from "./utils";

/** A choice in the cite modal: a note in the vault, or an arXiv search if no note matches. */
export type CiteSuggestion = { type: "note"; note: PaperNote } | { type: "import"; query: string };

/** First step of citing: search the paper notes and pick one. */
export class CitePaperModal extends SuggestModal<CiteSuggestion> {
	constructor(
		app: App,
		private notes: PaperNote[],
		private onSelect: (choice: CiteSuggestion) => void,
	) {
		super(app);
		this.emptyStateText =
			"No papers found with your cite settings. Type a title or paste an arXiv link to import one.";
		this.setPlaceholder("Search your papers by title, author, year or alias...");
		this.setInstructions([
			{ command: "↑↓", purpose: "to navigate" },
			{ command: "↵", purpose: "to choose" },
			{ command: "esc", purpose: "to dismiss" },
		]);
	}

	getSuggestions(query: string): CiteSuggestion[] {
		const trimmed = query.trim();
		const matches = trimmed ? this.findMatches(trimmed) : this.notes;
		if (trimmed && matches.length === 0) return [{ type: "import", query: trimmed }];
		return matches.map((note) => ({ type: "note", note }));
	}

	/** Title matches come first. Otherwise the order of `notes` is kept. */
	private findMatches(query: string): PaperNote[] {
		const search = prepareSimpleSearch(query);
		const titleMatches: PaperNote[] = [];
		const otherMatches: PaperNote[] = [];
		for (const note of this.notes) {
			const { title, authors, year = "", aliases, file } = note;
			if (search(title)) {
				titleMatches.push(note);
			} else if (search([title, ...authors, year, ...aliases, file.basename].join(" "))) {
				otherMatches.push(note);
			}
		}
		return [...titleMatches, ...otherMatches];
	}

	renderSuggestion(item: CiteSuggestion, el: HTMLElement): void {
		// Obsidian's own classes for suggestions with muted secondary text
		el.addClass("mod-complex");
		const content = el.createDiv("suggestion-content");

		if (item.type === "import") {
			content.createDiv({
				cls: "suggestion-title",
				text: `Search arXiv for "${item.query}"`,
			});
			content.createDiv({
				cls: "suggestion-note",
				text: "No matching notes. Import the paper, then cite it.",
			});
			return;
		}

		const { note } = item;
		content.createDiv({ cls: "suggestion-title", text: note.title });

		const summary = formatPaperSummary(note.year, note.authors);
		if (summary) content.createDiv({ cls: "suggestion-note", text: summary });
		// The vault root's path is "/"
		const folderPath = note.file.parent?.path ?? "/";
		content.createDiv("suggestion-note").createEl("em", { text: folderPath });
	}

	onChooseSuggestion(item: CiteSuggestion): void {
		this.onSelect(item);
	}
}

/** Second step of citing: pick the link's display text, or type a custom one. */
export class LinkTextModal extends SuggestModal<LinkText> {
	constructor(
		app: App,
		private texts: LinkText[],
		private onSelect: (text: string) => void,
	) {
		super(app);
		this.setPlaceholder("Choose the link text, or type your own...");
		this.setInstructions([
			{ command: "↑↓", purpose: "to navigate" },
			{ command: "↵", purpose: "to insert" },
			{ command: "esc", purpose: "to dismiss" },
		]);
	}

	getSuggestions(query: string): LinkText[] {
		const typed = query.trim();
		const suggestions = this.texts.filter(({ text }) =>
			text.toLowerCase().includes(typed.toLowerCase()),
		);

		if (typed && !this.texts.some(({ text }) => text === typed)) {
			suggestions.push({ text: typed, source: "Your own text" });
		}
		return suggestions;
	}

	renderSuggestion({ text, source }: LinkText, el: HTMLElement): void {
		el.addClass("mod-complex");
		const content = el.createDiv("suggestion-content");
		content.createDiv({ cls: "suggestion-title", text });
		content.createDiv({ cls: "suggestion-note", text: source });
	}

	onChooseSuggestion({ text }: LinkText): void {
		this.onSelect(text);
	}
}
