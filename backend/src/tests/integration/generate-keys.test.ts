import {describe, it, expect, beforeEach, afterEach} from 'vitest';
import {mkdtempSync, readFileSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {parse} from 'dotenv';

import {loadKeyConfig} from '../../shared/security/key-config.js';
import {LocalKeyProvider} from '../../shared/security/providers/local-key.provider.js';

// Integration tests for development cryptographic key generation
describe('Development key generation', () => {

    let temporaryDirectory: string;
    let outputPath: string;

    const scriptPath = resolve('src/scripts/generate-keys.ts');
    const tsxPath = resolve('node_modules/tsx/dist/cli.mjs');

    // Executes the script in an isolated temporary directory
    function runScript() {
        // Executes the script in a separate Node.js process,
        // allowing us to test its real behaviour
        return spawnSync(process.execPath, [tsxPath, scriptPath], {
            cwd: temporaryDirectory,
            encoding: 'utf8',
            timeout: 10000
        });
    }

    // Reads and parses the generated configuration
    // without loading the values in process.env
    function readConfiguration(): NodeJS.ProcessEnv {
        return parse(readFileSync(outputPath, 'utf8'));
    }

    // Creates an independent temporary directory before each test
    beforeEach(() => {
        // mkdtempSync and tmpdir create a temporary directory
        temporaryDirectory = mkdtempSync(join(tmpdir(), 'wonder-keys-'));
        outputPath = join(temporaryDirectory, '.env.keys.local');
    });

    // Removes generated files after each test
    afterEach(() => {
        rmSync(temporaryDirectory, {recursive: true, force: true});
    });

    it('should generate the development key configuration file', () => {
        const result = runScript();

        expect(result.status).toBe(0);
        expect(existsSync(outputPath)).toBe(true);
        expect(result.stdout).toContain('Development cryptographic keys generated successfully.');
    });

    it('should generate a configuration compatible with the local key provider', () => {
        expect(runScript().status).toBe(0);

        const config = loadKeyConfig(readConfiguration());

        expect(config.activeEncryptionKeyId).toBe('kek-1');
        expect(config.activeHmacKeyId).toBe('hmac-1');
        expect(config.encryptionKeys.size).toBe(1);
        expect(config.hmacKeys.size).toBe(1);
        expect(() => new LocalKeyProvider(config)).not.toThrow();
    });

    it('should generate independent 256-bit cryptographic keys', () => {
        expect(runScript().status).toBe(0);

        const config = loadKeyConfig(readConfiguration());

        const kek = config.encryptionKeys.get('kek-1');
        const hmacKey = config.hmacKeys.get('hmac-1');

        expect(kek).toHaveLength(32);
        expect(hmacKey).toHaveLength(32);
        expect(kek).not.toEqual(hmacKey);
    });

    it('should reject overwriting an existing key configuration', () => {
        expect(runScript().status).toBe(0);

        const originalConfiguration = readFileSync(outputPath, 'utf8');
        const result = runScript();

        expect(result.status).toBe(1);
        expect(result.stderr).toContain('Unable to generate development keys.');
        expect(readFileSync(outputPath, 'utf8')).toBe(originalConfiguration);
    });

    it.each([
        {description: 'successful', shouldFail: false},
        {description: 'failed', shouldFail: true}
    ])('should not expose cryptographic keys during a $description execution', ({shouldFail}) => {
        if (shouldFail) {
            expect(runScript().status).toBe(0);
        }

        const result = runScript();
        const config = loadKeyConfig(readConfiguration());

        const output = result.stdout + result.stderr;
        const keys = [...config.encryptionKeys.values(), ...config.hmacKeys.values()];

        expect(result.status).toBe(shouldFail ? 1 : 0);

        for (const key of keys) {
            expect(output).not.toContain(key.toString('base64'));
        }

        if (shouldFail) {
            expect(result.stdout).toBe('');
            expect(result.stderr.trim()).toBe('Unable to generate development keys. Check whether the configuration file already exists or cannot be created.');
        } else {
            expect(result.stdout.trim()).toBe('Development cryptographic keys generated successfully.');
            expect(result.stderr).toBe('');
        }
    });
});