import { VARIABLE_REGISTRY, VariableKey } from "./variables";

export interface PropertyMapping {
	/** Matches a `key` in VARIABLE_REGISTRY. */
	variableKey: VariableKey;
	/** The YAML property key to inject into. Empty string ("") means nothing is injected. */
	propertyName: string;
}

export interface ArxivPluginSettings {
	/** Vault folder for notes ("" = vault root). */
	notesFolder: string;
	/** Vault folder for downloaded PDFs ("" = vault root). */
	pdfFolder: string;
	/** Path to the note template ("" = DEFAULT_TEMPLATE). */
	templatePath: string;
	/** Note file name, without extension. Accepts {{variables}}. */
	noteFileNameFormat: string;
	/** PDF file name, without extension. Accepts {{variables}}. */
	pdfFileNameFormat: string;
	openAfterImport: boolean;
	/** Folder that **Cite paper** looks through, including subfolders ("" = notes folder). */
	citeFolder: string;
	/** **Cite paper** only lists notes where this property has a value ("" = no filter). */
	citeProperty: string;
	/** One entry per variable; array order is the frontmatter injection order. */
	propertyMappings: PropertyMapping[];
}

export const DEFAULT_SETTINGS: ArxivPluginSettings = {
	notesFolder: "",
	pdfFolder: "",
	templatePath: "",
	noteFileNameFormat: "{{title}}",
	pdfFileNameFormat: "{{title}}",
	openAfterImport: true,
	citeFolder: "",
	citeProperty: "",
	propertyMappings: [], // Built from the registry by reconcileMappings() on load
};

/**
 * Lines saved mappings up with VARIABLE_REGISTRY: keeps the saved order and
 * property names, drops variables that no longer exist, and appends new ones.
 * Always returns fresh objects, so settings never share state with defaults.
 */
export function reconcileMappings(saved: PropertyMapping[] = []): PropertyMapping[] {
	const known = new Set<string>(VARIABLE_REGISTRY.map((def) => def.key));
	const kept = saved.filter((m) => known.has(m.variableKey)).map((m) => ({ ...m }));

	const present = new Set<string>(kept.map((m) => m.variableKey));
	const added = VARIABLE_REGISTRY.filter((def) => !present.has(def.key)).map((def) => ({
		variableKey: def.key,
		propertyName: "",
	}));

	return [...kept, ...added];
}
