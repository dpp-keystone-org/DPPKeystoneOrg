/**
 * @file generate-example-html.mjs
 * @description Generates standalone HTML example renderings under `src/examples/html/`
 * from one or more JSON/JSONC DPP example files under `src/examples/`, reusing the
 * project's server-side DPP HTML generator (`generateDppHtml`, including Schema.org
 * JSON-LD embedding and ontology label/unit lookup).
 *
 * USAGE:
 *   node scripts/generate-example-html.mjs src/examples/tyre-dpp-v1.json src/examples/tyre-c3-dpp-v1.json
 */
import { promises as fs } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse as jsoncParse } from 'jsonc-parser';
import { KEYSTONE_VERSION } from '../src/lib/keystone-version.js';
import { generateDppHtml } from '../api/src/lib/html-generator-server.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const HTML_OUT_DIR = path.join(PROJECT_ROOT, 'src', 'examples', 'html');

async function main() {
    const args = process.argv.slice(2);
    if (args.length === 0) {
        console.error('Usage: node scripts/generate-example-html.mjs <path/to/example.json> [...]');
        process.exit(1);
    }

    await fs.mkdir(HTML_OUT_DIR, { recursive: true });

    for (const inputArg of args) {
        const inputPath = path.resolve(PROJECT_ROOT, inputArg);
        const raw = await fs.readFile(inputPath, 'utf-8');
        const expanded = raw.replace(/\{\{VERSION\}\}/g, KEYSTONE_VERSION);
        const errors = [];
        const dppJson = jsoncParse(expanded, errors, {
            allowTrailingComma: true,
            allowComments: true
        });
        if (errors.length > 0 || !dppJson) {
            throw new Error(`Failed to parse ${inputArg} (${errors.length} JSONC parse error(s))`);
        }

        const rawHtml = await generateDppHtml(dppJson, {
            includeSchema: true,
            language: 'en',
            version: KEYSTONE_VERSION
        });
        // Use relative image paths in static HTML examples so images load locally,
        // under preview branches (/preview/<branch>/...), and on production root.
        const html = rawHtml.replace(/<img src="\/spec\/examples\/images\//g, '<img src="../images/');

        const baseName = path.basename(inputPath, path.extname(inputPath));
        const outPath = path.join(HTML_OUT_DIR, `${baseName}.html`);
        await fs.writeFile(outPath, html, 'utf-8');
        console.log(`Generated ${path.relative(PROJECT_ROOT, outPath)}`);
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
