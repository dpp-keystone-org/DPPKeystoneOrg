/**
 * @file generate-spec-docs.mjs
 * @description Thin ESM orchestrator for DPP Keystone's static HTML specification documentation.
 *
 * Builds the unified `TermRegistry` once from compiled `dist/spec/` artifacts and delegates all
 * HTML rendering to the modular `scripts/spec-docs/` pipeline:
 * - `scripts/spec-docs/term-registry.mjs`: ontology module/term extraction, cross-reference graph,
 *   and JSON-LD `@context` reverse index.
 * - `scripts/spec-docs/render-property-page.mjs`, `render-class-page.mjs`,
 *   `render-individual-page.mjs`, `html-helpers.mjs`: canonical Schema.org-style term pages under
 *   `dist/spec/{{VERSION}}/terms/[<ns>/]<LocalName>.html`.
 * - `scripts/spec-docs/render-module-page.mjs`: Module & Sector Overview pages under
 *   `dist/spec/ontology/{{VERSION}}/<core|sectors>/<Module>/index.html` (no duplicate per-module
 *   `<Class>.html` pages).
 * - `scripts/spec-docs/render-global-index-page.mjs`: Global Vocabulary Index under
 *   `dist/spec/ontology/{{VERSION}}/index.html`.
 * - `scripts/spec-docs/render-context-page.mjs`: Context Description pages under
 *   `dist/spec/contexts/{{VERSION}}/<Context>/index.html`.
 * - `scripts/spec-docs/render-hub-pages.mjs`: Hub index pages for Ontology Module Directories
 *   (`core/`, `sectors/`), Context Index (`contexts/{{VERSION}}/`), Latest Context Files
 *   (`contexts/`), Validation Rules (`validation/{{VERSION}}/`), and Reference Examples (`examples/`).
 *
 * Invoked by `scripts/build-and-clean.mjs` via `generateSpecDocs()`, or directly via
 * `node scripts/generate-spec-docs.mjs`.
 */
import { readdir, readFile, writeFile, mkdir, access } from 'fs/promises';
import { join, basename, dirname, relative, resolve } from 'path';
import { fileURLToPath } from 'url';
import { KEYSTONE_VERSION } from '../src/lib/keystone-version.js';
import { buildTermRegistry, isPropertyKind, isClassKind } from './spec-docs/term-registry.mjs';
import { renderTermPageShell } from './spec-docs/html-helpers.mjs';
import { renderPropertyPage } from './spec-docs/render-property-page.mjs';
import { renderClassPage } from './spec-docs/render-class-page.mjs';
import { renderIndividualPage } from './spec-docs/render-individual-page.mjs';
import { renderContextDescriptionPage } from './spec-docs/render-context-page.mjs';
import { renderModuleOverviewPage } from './spec-docs/render-module-page.mjs';
import { renderGlobalVocabularyIndexPage } from './spec-docs/render-global-index-page.mjs';
import {
    renderOntologyDirectoryIndexPage,
    renderContextDirectoryIndexPage,
    renderLatestContextsIndexPage,
    renderValidationHubPage,
    renderExamplesHubPage
} from './spec-docs/render-hub-pages.mjs';

async function listFilesInDir(dir, predicate) {
    try {
        const dirents = await readdir(dir, { withFileTypes: true });
        return dirents
            .filter((d) => d.isFile() && !d.name.startsWith('.') && predicate(d.name))
            .map((d) => d.name)
            .sort((a, b) => a.localeCompare(b));
    } catch (err) {
        if (err.code === 'ENOENT') return [];
        throw err;
    }
}

async function fileExists(filePath) {
    try {
        await access(filePath);
        return true;
    } catch {
        return false;
    }
}

async function getJsonLdFiles(dir) {
    const files = [];
    async function traverse(currentDir) {
        try {
            const dirents = await readdir(currentDir, { withFileTypes: true });
            for (const dirent of dirents) {
                const fullPath = join(currentDir, dirent.name);
                if (dirent.isDirectory()) {
                    await traverse(fullPath);
                } else if (dirent.isFile() && dirent.name.endsWith('.jsonld')) {
                    files.push(fullPath);
                }
            }
        } catch (error) {
            if (error.code === 'ENOENT') {
                if (process.env.NODE_ENV !== 'test') {
                    console.warn(`[getJsonLdFiles] Directory not found: ${currentDir}. Skipping.`);
                }
            } else {
                throw error;
            }
        }
    }
    await traverse(dir);
    return files.sort();
}

/**
 * Generates all static HTML specification documentation pages under `distDir`:
 * ontology hubs & module overviews, global vocabulary index, context hubs & descriptions,
 * validation rules hub, reference examples hub, and canonical term pages.
 *
 * @param {object} [options]
 * @param {string} [options.srcDir] - Retained for API compatibility; compiled artifacts are read from `distDir`.
 * @param {string} [options.distDir] - Target spec output directory (defaults to `dist/spec`).
 * @returns {Promise<void>}
 */
export async function generateSpecDocs({
    srcDir = join(process.cwd(), 'src'), // eslint-disable-line no-unused-vars
    distDir = join(process.cwd(), 'dist', 'spec')
} = {}) {
    const ontologyDir = join(distDir, 'ontology', KEYSTONE_VERSION);
    const contextDir = join(distDir, 'contexts', KEYSTONE_VERSION);
    const termsRootDir = join(distDir, KEYSTONE_VERSION, 'terms');

    // 1. Build unified TermRegistry once for all ontology, context, and canonical term pages
    const termRegistry = await buildTermRegistry({
        ontologyDir,
        contextDir,
        version: KEYSTONE_VERSION
    });

    // 2. Generate Ontology Directory Hubs (core/index.html, sectors/index.html) and
    //    Module / Sector Overview pages (<core|sectors>/<Module>/index.html)
    const modulesByType = new Map();
    for (const moduleRecord of termRegistry.modules.values()) {
        if (!modulesByType.has(moduleRecord.module)) {
            modulesByType.set(moduleRecord.module, []);
        }
        modulesByType.get(moduleRecord.module).push(moduleRecord);
    }

    for (const [moduleType, dirModuleRecords] of modulesByType.entries()) {
        const typeDir = join(ontologyDir, moduleType);
        await mkdir(typeDir, { recursive: true });

        const directoryIndexPath = join(typeDir, 'index.html');
        const directoryIndexHtml = renderOntologyDirectoryIndexPage({
            moduleType,
            modules: dirModuleRecords,
            currentHtmlPath: directoryIndexPath,
            distDir,
            version: KEYSTONE_VERSION
        });
        await writeFile(directoryIndexPath, directoryIndexHtml, 'utf-8');

        for (const moduleRecord of dirModuleRecords) {
            const moduleDir = join(typeDir, moduleRecord.dirName);
            await mkdir(moduleDir, { recursive: true });

            const moduleIndexHtmlPath = join(moduleDir, 'index.html');
            const moduleIndexHtml = renderModuleOverviewPage({
                moduleRecord,
                currentHtmlPath: moduleIndexHtmlPath,
                termsRootDir,
                ontologyDir,
                distDir,
                registry: termRegistry
            });
            await writeFile(moduleIndexHtmlPath, moduleIndexHtml, 'utf-8');
        }
    }

    // 3. Generate Global Vocabulary Index (dist/spec/ontology/{{VERSION}}/index.html)
    if (termRegistry.allTerms.length > 0 || termRegistry.modules.size > 0 || await fileExists(ontologyDir)) {
        await mkdir(ontologyDir, { recursive: true });
        const globalIndexPath = join(ontologyDir, 'index.html');
        const hasMasterOntology = await fileExists(join(ontologyDir, 'dpp-ontology.jsonld'));
        const globalIndexContent = renderGlobalVocabularyIndexPage({
            currentHtmlPath: globalIndexPath,
            termsRootDir,
            ontologyDir,
            distDir,
            registry: termRegistry,
            hasMasterOntology
        });
        await writeFile(globalIndexPath, globalIndexContent, 'utf-8');
    }

    // 4. Generate Context Index (dist/spec/contexts/{{VERSION}}/index.html) &
    //    Context Description pages (dist/spec/contexts/{{VERSION}}/<Context>/index.html)
    const topLevelContextDir = join(distDir, 'contexts');
    const latestContextFileNames = await listFilesInDir(topLevelContextDir, (n) => n.endsWith('.jsonld'));
    const latestContextFilesSet = new Set(latestContextFileNames);
    const versionedContextFilesSet = new Set();

    const contextFiles = await getJsonLdFiles(contextDir);
    if (contextFiles.length > 0) {
        const siblingContextFiles = new Set(contextFiles.map((file) => basename(file)));
        for (const fileName of siblingContextFiles) {
            versionedContextFilesSet.add(fileName);
        }

        const fileMetadata = await Promise.all(contextFiles.map(async (file) => {
            const rawContent = await readFile(file, 'utf-8');
            const relativePath = relative(contextDir, file).replace(/\\/g, '/');
            const dirName = relativePath.replace(/\.jsonld$/, '');
            return {
                name: relativePath,
                dirName,
                rawContent
            };
        }));

        const contextIndexPath = join(contextDir, 'index.html');
        const contextIndexHtml = renderContextDirectoryIndexPage({
            files: fileMetadata,
            latestFilesSet: latestContextFilesSet,
            currentHtmlPath: contextIndexPath,
            distDir,
            version: KEYSTONE_VERSION
        });
        await writeFile(contextIndexPath, contextIndexHtml, 'utf-8');

        for (const metadata of fileMetadata) {
            const contextPageDir = join(contextDir, metadata.dirName);
            await mkdir(contextPageDir, { recursive: true });

            const currentHtmlPath = join(contextPageDir, 'index.html');
            const contextPageHtml = renderContextDescriptionPage({
                contextFileName: metadata.name,
                rawContent: metadata.rawContent,
                currentHtmlPath,
                termsRootDir,
                distDir,
                registry: termRegistry,
                siblingContextFiles
            });
            await writeFile(currentHtmlPath, contextPageHtml, 'utf-8');
        }
    }

    // 5. Generate Latest Unversioned Contexts Index (dist/spec/contexts/index.html)
    if (latestContextFileNames.length > 0) {
        const latestFiles = latestContextFileNames.map((name) => ({ name }));
        const latestIndexPath = join(topLevelContextDir, 'index.html');
        const latestIndexHtml = renderLatestContextsIndexPage({
            files: latestFiles,
            versionedFilesSet: versionedContextFilesSet,
            currentHtmlPath: latestIndexPath,
            distDir,
            version: KEYSTONE_VERSION
        });
        await writeFile(latestIndexPath, latestIndexHtml, 'utf-8');
        console.log(`Generated latest contexts index at: ${latestIndexPath}`);
    }

    // 6. Generate Validation Rules Hub (dist/spec/validation/{{VERSION}}/index.html)
    const validationVersionDir = join(distDir, 'validation', KEYSTONE_VERSION);
    const jsonSchemaDir = join(validationVersionDir, 'json-schema');
    const shaclDir = join(validationVersionDir, 'shacl');
    const [dppSchemas, sectorSchemas, sharedSchemas, coreShacl, sectorShacl] = await Promise.all([
        listFilesInDir(jsonSchemaDir, (n) => n.endsWith('.json')),
        listFilesInDir(join(jsonSchemaDir, 'sector'), (n) => n.endsWith('.json')),
        listFilesInDir(join(jsonSchemaDir, 'shared'), (n) => n.endsWith('.json')),
        listFilesInDir(join(shaclDir, 'core'), (n) => n.endsWith('.jsonld')),
        listFilesInDir(join(shaclDir, 'sectors'), (n) => n.endsWith('.jsonld'))
    ]);
    if (dppSchemas.length + sectorSchemas.length + sharedSchemas.length + coreShacl.length + sectorShacl.length > 0) {
        const deprecatedSchemas = new Set();
        const schemaEntries = [
            ...dppSchemas.map((f) => ({ key: f, filePath: join(jsonSchemaDir, f) })),
            ...sharedSchemas.map((f) => ({ key: `shared/${f}`, filePath: join(jsonSchemaDir, 'shared', f) })),
            ...sectorSchemas.map((f) => ({ key: `sector/${f}`, filePath: join(jsonSchemaDir, 'sector', f) }))
        ];
        await Promise.all(schemaEntries.map(async ({ key, filePath }) => {
            try {
                const parsed = JSON.parse(await readFile(filePath, 'utf-8'));
                if (parsed?.deprecated === true) {
                    deprecatedSchemas.add(key);
                }
            } catch {
                // Ignore malformed or unreadable JSON files when checking deprecated metadata
            }
        }));

        const valHubPath = join(validationVersionDir, 'index.html');
        const valHubHtml = renderValidationHubPage({
            dppSchemas,
            sectorSchemas,
            sharedSchemas,
            deprecatedSchemas,
            coreShacl,
            sectorShacl,
            currentHtmlPath: valHubPath,
            distDir,
            version: KEYSTONE_VERSION
        });
        await writeFile(valHubPath, valHubHtml, 'utf-8');
    }

    // 7. Generate Reference Examples Hub (dist/spec/examples/index.html)
    const examplesDir = join(distDir, 'examples');
    const [exampleFiles, epcisFiles, htmlPreviewFiles] = await Promise.all([
        listFilesInDir(examplesDir, (n) => n.endsWith('.json') || n.endsWith('.jsonld')),
        listFilesInDir(join(examplesDir, 'epcis'), (n) => n.endsWith('.json') || n.endsWith('.jsonld')),
        listFilesInDir(join(examplesDir, 'html'), (n) => n.endsWith('.html'))
    ]);
    if (exampleFiles.length + epcisFiles.length > 0) {
        const examplesHubPath = join(examplesDir, 'index.html');
        const examplesHubHtml = renderExamplesHubPage({
            exampleFiles,
            htmlPreviewSet: new Set(htmlPreviewFiles),
            epcisFiles,
            currentHtmlPath: examplesHubPath,
            distDir
        });
        await writeFile(examplesHubPath, examplesHubHtml, 'utf-8');
    }

    // 8. Generate Canonical Schema.org-Style Term Pages (100% coverage across all kinds & namespaces)
    await generateCanonicalTermPages({
        ontologyDir,
        contextDir,
        termsRootDir,
        distDir,
        version: KEYSTONE_VERSION,
        registry: termRegistry,
        filter: () => true
    });
}

/**
 * Generates canonical Schema.org-style HTML documentation pages under `termsRootDir`
 * for all ontology terms matching `filter`.
 *
 * @param {object} options
 * @param {string} options.ontologyDir
 * @param {string} [options.contextDir]
 * @param {string} options.termsRootDir
 * @param {string} options.distDir
 * @param {string} [options.version=KEYSTONE_VERSION]
 * @param {object} [options.registry] - Optional pre-built TermRegistry to avoid rebuilding
 * @param {(term: any) => boolean} [options.filter]
 * @returns {Promise<{ registry: any, emittedTermIds: Set<string>, generatedFiles: string[] }>}
 */
export async function generateCanonicalTermPages({
    ontologyDir,
    contextDir = null,
    termsRootDir,
    distDir,
    version = KEYSTONE_VERSION,
    registry: prebuiltRegistry = null,
    filter = () => true
}) {
    const registry = prebuiltRegistry || await buildTermRegistry({ ontologyDir, contextDir, version });
    const termsToEmit = registry.allTerms.filter(filter);
    const emittedTermIds = new Set(termsToEmit.map((t) => t.curie));
    const generatedFiles = [];

    for (const term of termsToEmit) {
        const currentHtmlPath = join(termsRootDir, term.relativeOutputPath);
        const renderCtx = {
            context: term.context,
            currentHtmlPath,
            termsRootDir,
            ontologyDir,
            distDir,
            registry,
            emittedTermIds
        };

        let rendered = null;
        if (isPropertyKind(term.kind)) {
            rendered = renderPropertyPage(term, renderCtx);
        } else if (isClassKind(term.kind)) {
            rendered = renderClassPage(term, renderCtx);
        } else {
            rendered = renderIndividualPage(term, renderCtx);
        }

        if (rendered) {
            const fullHtml = renderTermPageShell({
                term,
                bodyHtml: rendered.bodyHtml,
                currentHtmlPath,
                distDir,
                includeMermaid: Boolean(rendered.includeMermaid)
            });
            await mkdir(dirname(currentHtmlPath), { recursive: true });
            await writeFile(currentHtmlPath, fullHtml, 'utf-8');
            generatedFiles.push(currentHtmlPath);
        }
    }

    return { registry, emittedTermIds, generatedFiles };
}

const isDirectExecution = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectExecution) {
    generateSpecDocs().catch((err) => {
        console.error('Spec documentation generation failed:', err);
        process.exit(1);
    });
}
