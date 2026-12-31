import { Editor, MarkdownFileInfo, MarkdownView, Notice, TFile } from "obsidian";
import { CitePaperModal, LinkTextModal } from "./citeModal";
import { ImportModal, ImportSuggestion } from "./importModal";
import type ArxivImporterPlugin from "./main";
import { PaperNote, createImportedPaperNote, findPaperNotes, getLinkTexts } from "./paperNotes";

type EditorContext = MarkdownView | MarkdownFileInfo;

/** The commands that work with paper notes already in the vault. */
export class CiteCommands {
	constructor(private plugin: ArxivImporterPlugin) {}

	/**
	 * Inserts a link to a paper note, with a display text of the user's choice. Offers to import
	 * the paper if no note matches.
	 */
	citePaper(editor: Editor, ctx: EditorContext) {
		const { app, settings } = this.plugin;
		const notes = findPaperNotes(app, settings, ctx.file);

		new CitePaperModal(app, notes, (choice) => {
			if (choice.type === "note") {
				this.chooseLinkText(editor, choice.note, ctx.file);
				return;
			}
			new ImportModal(
				app,
				(paper) => void this.importAndCite(editor, ctx, paper),
				choice.query,
			).open();
		}).open();
	}

	/** Imports a paper without leaving the current note, then continues with citing it. */
	private async importAndCite(editor: Editor, ctx: EditorContext, choice: ImportSuggestion) {
		const currentFile = ctx.file;
		const result = await this.plugin.importPaper(choice);
		if (!result) return;

		// The import can take a few seconds, and the editor is reused when another note is opened
		if (ctx.file !== currentFile) {
			new Notice("Nothing was inserted, because you switched to another note.");
			return;
		}
		this.chooseLinkText(
			editor,
			createImportedPaperNote(result.file, result.paper),
			currentFile,
		);
	}

	private chooseLinkText(editor: Editor, note: PaperNote, currentFile: TFile | null) {
		const texts = getLinkTexts(note, editor.getSelection());
		new LinkTextModal(this.plugin.app, texts, (text) => {
			this.insertCitation(editor, note, text, currentFile?.path ?? "");
		}).open();
	}

	/** Replaces the selection with a link to a paper note, in the user's preferred link format. */
	private insertCitation(editor: Editor, note: PaperNote, text: string, sourcePath: string) {
		// These characters would end the link early
		const alias = text.replace(/[[\]|]/g, "").trim();
		let link = this.plugin.app.fileManager.generateMarkdownLink(
			note.file,
			sourcePath,
			"",
			alias === note.file.basename ? "" : alias,
		);

		// In a table row, an unescaped "|" would start a new cell
		const line = editor.getLine(editor.getCursor("from").line);
		if (line.trimStart().startsWith("|")) {
			link = link.replace(/\|/g, "\\|");
		}
		editor.replaceSelection(link);
	}
}
