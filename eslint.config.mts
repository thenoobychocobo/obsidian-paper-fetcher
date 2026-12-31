import obsidianmd from 'eslint-plugin-obsidianmd';
import globals from 'globals';
import { globalIgnores, defineConfig } from 'eslint/config';

export default defineConfig(
	globalIgnores([
		'node_modules',
		'dist',
		'esbuild.config.mjs',
		'version-bump.mjs',
		'versions.json',
		'main.js',
		'package.json',
		'package-lock.json',
		'tsconfig.json',
	]),
	{
		languageOptions: {
			globals: {
				...globals.browser,
			},
			parserOptions: {
				projectService: {
					allowDefaultProject: ['eslint.config.mts', 'manifest.json'],
				},
				tsconfigRootDir: import.meta.dirname,
				extraFileExtensions: ['.json'],
			},
		},
	},
	...obsidianmd.configs.recommended,
	{
		rules: {
			// Custom lists replace the rule's defaults, so list every word whose casing must be kept
			'obsidianmd/ui/sentence-case': [
				'warn',
				{
					brands: ['alphaXiv', 'arXiv', 'BibTeX', 'Markdown', 'PDFs'],
					acronyms: ['DOI', 'ID', 'PDF', 'URL', 'YAML'],
					ignoreWords: ['Enter'],
					// Placeholders with sample values, such as "e.g. Research/Notes"
					ignoreRegex: ['^e\\.g\\. '],
				},
			],
			// The declarative settings API needs Obsidian 1.13+, far above our minAppVersion
			'obsidianmd/settings-tab/prefer-setting-definitions': 'off',
		},
	},
);
