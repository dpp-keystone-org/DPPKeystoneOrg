import { jest } from '@jest/globals';
import { promises as fs } from 'fs';
import { Dirent } from 'fs';
import { generateFileList } from '../../scripts/update-index-html.mjs';

describe('generateFileList', () => {
    let readdirSpy;

    beforeEach(() => {
        readdirSpy = jest.spyOn(fs, 'readdir');
    });

    afterEach(() => {
        readdirSpy.mockRestore();
    });

    test('generates relative utility script links and excludes .test.js files when isUtil is true', async () => {
        const mockRootEntries = [
            Object.assign(new Dirent(), { name: 'dpp-adapter.js', isFile: () => true, isDirectory: () => false }),
            Object.assign(new Dirent(), { name: 'dpp-adapter.test.js', isFile: () => true, isDirectory: () => false }),
            Object.assign(new Dirent(), { name: 'README.md', isFile: () => true, isDirectory: () => false }),
            Object.assign(new Dirent(), { name: 'common', isFile: () => false, isDirectory: () => true }),
        ];
        const mockSubEntries = [
            Object.assign(new Dirent(), { name: 'dpp-html-renderer.js', isFile: () => true, isDirectory: () => false }),
            Object.assign(new Dirent(), { name: 'dpp-html-renderer.test.js', isFile: () => true, isDirectory: () => false }),
        ];
        readdirSpy
            .mockResolvedValueOnce(mockRootEntries)
            .mockResolvedValueOnce(mockSubEntries);

        const htmlList = await generateFileList('/fake/src/util', '', { recursive: true, isUtil: true });

        expect(htmlList).toContain('<li><a href="dpp-adapter.js">dpp-adapter.js</a></li>');
        expect(htmlList).toContain('<li><a href="common/dpp-html-renderer.js">common/dpp-html-renderer.js</a></li>');
        expect(htmlList).not.toContain('.test.js');
        expect(htmlList).not.toContain('README.md');
    });

    test('lists JSON/JSON-LD files cleanly without legacy ontology <details> class dumps and excludes ignored files', async () => {
        const mockEntries = [
            Object.assign(new Dirent(), { name: 'mock-artifact.jsonld', isFile: () => true, isDirectory: () => false }),
            Object.assign(new Dirent(), { name: 'ProductDetails.jsonld', isFile: () => true, isDirectory: () => false }),
            Object.assign(new Dirent(), { name: '.hidden.json', isFile: () => true, isDirectory: () => false }),
            Object.assign(new Dirent(), { name: 'desktop.ini', isFile: () => true, isDirectory: () => false }),
        ];
        readdirSpy.mockResolvedValue(mockEntries);

        const htmlList = await generateFileList('/fake/dir', 'spec/mock/');

        expect(htmlList).toContain('<li><a href="spec/mock/mock-artifact.jsonld">Mock Artifact</a></li>');
        expect(htmlList).not.toContain('ProductDetails');
        expect(htmlList).not.toContain('.hidden');
        expect(htmlList).not.toContain('desktop.ini');
        expect(htmlList).not.toContain('<details>');
    });
});
