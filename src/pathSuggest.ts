import { AbstractInputSuggest, App, TFolder, TextComponent } from "obsidian";

/**
 * Dropdown of matching vault paths under a settings text field. Picking a path fills
 * the field and runs its own `onChange` handler, so the setting saves as if typed.
 */
export class PathSuggest extends AbstractInputSuggest<string> {
	constructor(
		app: App,
		field: TextComponent,
		private listPaths: () => string[],
	) {
		super(app, field.inputEl);
		this.onSelect((path) => {
			this.setValue(path);
			field.onChanged();
			this.close();
		});
	}

	protected getSuggestions(query: string): string[] {
		const needle = query.toLowerCase();
		return this.listPaths().filter((path) => path.toLowerCase().includes(needle));
	}

	renderSuggestion(path: string, el: HTMLElement): void {
		el.setText(path);
	}
}

export function listFolderPaths(app: App): string[] {
	return app.vault
		.getAllLoadedFiles()
		.filter((file) => file instanceof TFolder)
		.map((folder) => folder.path);
}
