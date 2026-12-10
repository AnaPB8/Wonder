import {describe, it, expect, beforeEach, afterEach} from 'vitest';
import {mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {spawnSync} from 'node:child_process';

import {generateEncryptionKey} from '../../shared/security/encryption.js';

// Integration tests for secure server initialization
describe('Server initialization', () => {

    let temporaryDirectory: string;
    let outputPath: string;

    const serverPath = resolve('src/server.ts');
    const tsxPath = resolve('node_modules/tsx/dist/cli.mjs');

    // Executes the server in an isolated Node.js process
    function runServer(nodeEnv: string, args: string[] = []) {
        return spawnSync(process.execPath, [tsxPath, serverPath, ...args], {
            cwd: temporaryDirectory,
            env: {...process.env, NODE_ENV: nodeEnv},
            encoding: 'utf8',
            timeout: 5000
        });
    }

    // Creates a valid temporary cryptographic configuration
    function writeValidConfiguration(): void {
        const kek = generateEncryptionKey().toString('base64');
        const hmacKey = generateEncryptionKey().toString('base64');

        const configuration = [
            'ACTIVE_KEK_ID=kek-1',
            'ACTIVE_HMAC_KEY_ID=hmac-1',
            `KEK_KEYS='${JSON.stringify([{id: 'kek-1', key: kek}])}'`,
            `HMAC_KEYS='${JSON.stringify([{id: 'hmac-1', key: hmacKey}])}'`
        ].join('\n');

        writeFileSync(outputPath, configuration, {encoding: 'utf8', mode: 0o600});
    }

    // Checks that initialization fails without exposing configuration details
    function expectStartupFailure(result: ReturnType<typeof runServer>): void {
        expect(result.error).toBeUndefined();
        expect(result.status).toBe(1);
        expect(result.stdout).toBe('');
        expect(result.stderr.trim()).toBe('Unable to initialize the Wonder API.');
    }

    beforeEach(() => {
        temporaryDirectory = mkdtempSync(join(tmpdir(), 'wonder-server-'));
        outputPath = join(temporaryDirectory, '.env.keys.local');
    });

    afterEach(() => {
        rmSync(temporaryDirectory, {recursive: true, force: true});
    });

    describe('Local key provider restrictions', () => {

        const restrictedEnvironments = [
            {description: 'development without authorization', nodeEnv: 'development', args: []},
            {description: 'production without authorization', nodeEnv: 'production', args: []},
            {description: 'production with local key authorization', nodeEnv: 'production', args: ['--local-keys']}
        ];

        it.each(restrictedEnvironments)('should reject $description', ({nodeEnv, args}) => {
            writeValidConfiguration();

            expectStartupFailure(runServer(nodeEnv, args));
        });
    });

    describe('Invalid cryptographic configuration', () => {

        it('should reject a missing key configuration file', () => {
            expectStartupFailure(runServer('development', ['--local-keys']));
        });

        const invalidConfigurations = [
            {description: 'an empty configuration', content: ''},
            {description: 'an incomplete configuration', content: 'ACTIVE_KEK_ID=kek-1'},
            {
                description: 'invalid cryptographic key material',
                content: [
                    'ACTIVE_KEK_ID=kek-1',
                    'ACTIVE_HMAC_KEY_ID=hmac-1',
                    `KEK_KEYS='[{"id":"kek-1","key":"invalid-sensitive-key"}]'`,
                    `HMAC_KEYS='[{"id":"hmac-1","key":"invalid-hmac-key"}]'`
                ].join('\n')
            }
        ];

        it.each(invalidConfigurations)('should reject $description', ({content}) => {
            writeFileSync(outputPath, content, {encoding: 'utf8', mode: 0o600});

            expectStartupFailure(runServer('development', ['--local-keys']));
        });
    });
});