import {describe, it, expect, beforeEach} from 'vitest';

import {loadKeyConfig} from '../../../../shared/security/key-config.js';
import {generateEncryptionKey} from '../../../../shared/security/encryption.js';

// Unit tests for cryptographic key configuration loading
// Checks configuration loading, required variables, JSON validation,
// key validation and error confidentiality
describe('Key configuration', () => {

    let env: NodeJS.ProcessEnv; // we don't modify real environment variables

    let firstKek: Buffer;
    let secondKek: Buffer;
    let firstHmacKey: Buffer;
    let secondHmacKey: Buffer;

    const requiredVariables = [
        'ACTIVE_KEK_ID',
        'ACTIVE_HMAC_KEY_ID',
        'KEK_KEYS',
        'HMAC_KEYS'
    ];

    const keyVariables = ['KEK_KEYS', 'HMAC_KEYS'];

    // Creates independent keys and environment variables before each test
    beforeEach(() => {
        firstKek = generateEncryptionKey();
        secondKek = generateEncryptionKey();
        firstHmacKey = generateEncryptionKey();
        secondHmacKey = generateEncryptionKey();

        env = {
            ACTIVE_KEK_ID: 'kek-2',
            ACTIVE_HMAC_KEY_ID: 'hmac-2',
            KEK_KEYS: JSON.stringify({
                'kek-1': firstKek.toString('base64'),
                'kek-2': secondKek.toString('base64')
            }),
            HMAC_KEYS: JSON.stringify({
                'hmac-1': firstHmacKey.toString('base64'),
                'hmac-2': secondHmacKey.toString('base64')
            })
        };
    });

    describe('Configuration loading', () => {

        it('should load the active cryptographic key identifiers', () => {
            const config = loadKeyConfig(env);

            expect(config.activeEncryptionKeyId).toBe('kek-2');
            expect(config.activeHmacKeyId).toBe('hmac-2');
        });

        it('should decode all configured KEKs', () => {
            const config = loadKeyConfig(env);

            expect(config.encryptionKeys.size).toBe(2);
            expect(config.encryptionKeys.get('kek-1')).toEqual(firstKek);
            expect(config.encryptionKeys.get('kek-2')).toEqual(secondKek);
        });

        it('should decode all configured HMAC keys', () => {
            const config = loadKeyConfig(env);

            expect(config.hmacKeys.size).toBe(2);
            expect(config.hmacKeys.get('hmac-1')).toEqual(firstHmacKey);
            expect(config.hmacKeys.get('hmac-2')).toEqual(secondHmacKey);
        });

        it('should ignore unrelated environment variables', () => {
            const expectedConfig = loadKeyConfig(env);

            env.UNRELATED_VARIABLE = 'unrelated-value';

            expect(loadKeyConfig(env)).toEqual(expectedConfig);
        });

        it('should not modify the supplied environment variables', () => {
            const originalEnv = {...env};

            loadKeyConfig(env);

            expect(env).toEqual(originalEnv);
        });
    });

    describe('Required environment variables', () => {

        const invalidValues = [
            {description: 'missing', value: undefined},
            {description: 'empty', value: ''},
            {description: 'whitespace-only', value: '   '}
        ];

        // Parametrized groups of tests
        describe.each(requiredVariables)('%s', (variableName) => {

            it.each(invalidValues)('should reject a $description variable', ({value}) => {
                if (value === undefined) {
                    delete env[variableName]; // eliminates variableName from env
                } else {
                    env[variableName] = value;
                }

                expect(() => loadKeyConfig(env))
                    .toThrow(`Missing required environment variable: ${variableName}`);
            });
        });
    });

    describe('JSON configuration validation', () => {

        const invalidJsonValues = [
            {description: 'malformed JSON', value: '{invalid-json'},
            {description: 'incomplete JSON', value: '{"key":'}
        ];

        const invalidStructures = [
            {description: 'null', value: 'null'},
            {description: 'an array', value: '[]'},
            {description: 'a string', value: '"invalid"'},
            {description: 'a number', value: '123'},
            {description: 'a boolean', value: 'true'}
        ];

        describe.each(keyVariables)('%s', (variableName) => {

            it.each(invalidJsonValues)('should reject $description', ({value}) => {
                env[variableName] = value;

                expect(() => loadKeyConfig(env))
                    .toThrow(`Invalid JSON configuration: ${variableName}`);
            });

            it.each(invalidStructures)('should reject $description as a key collection', ({value}) => {
                env[variableName] = value;

                expect(() => loadKeyConfig(env))
                    .toThrow(`Invalid key configuration: ${variableName}`);
            });
        });
    });

    describe('Cryptographic key validation', () => {

        const invalidKeyTypes = [
            {description: 'null', value: null},
            {description: 'a number', value: 123},
            {description: 'a boolean', value: true},
            {description: 'an array', value: []},
            {description: 'an object', value: {}}
        ];

        describe.each(keyVariables)('%s', (variableName) => {

            it.each(invalidKeyTypes)('should reject $description as a key value', ({value}) => {
                env[variableName] = JSON.stringify({'test-key': value});

                expect(() => loadKeyConfig(env))
                    .toThrow(`Invalid key configuration: ${variableName}`);
            });

            it.each([0, 16, 31, 33, 64])('should reject a key of %i bytes', (length) => {
                const encodedKey = Buffer.alloc(length).toString('base64');

                env[variableName] = JSON.stringify({'test-key': encodedKey});

                expect(() => loadKeyConfig(env))
                    .toThrow(`Invalid cryptographic key in: ${variableName}`);
            });

            it('should reject a non-canonical Base64 key', () => {
                const encodedKey = generateEncryptionKey().toString('base64');
                const invalidKey = encodedKey.replace(/=+$/, '');

                env[variableName] = JSON.stringify({'test-key': invalidKey});

                expect(() => loadKeyConfig(env))
                    .toThrow(`Invalid cryptographic key in: ${variableName}`);
            });
        });
    });

    describe('Error confidentiality', () => {

        it.each(keyVariables)('should not expose invalid JSON contents from %s', (variableName) => {
            const sensitiveValue = 'example-sensitive-value';

            env[variableName] = `{"test-key":"${sensitiveValue}"`;

            // Checks the exact error message to prevent sensitive data exposure
            expect(() => loadKeyConfig(env))
                .toThrow(new Error(`Invalid JSON configuration: ${variableName}`));
        });

        it.each(keyVariables)('should not expose invalid key material from %s', (variableName) => {
            const invalidKey = 'example-invalid-key-material';

            env[variableName] = JSON.stringify({'test-key': invalidKey});

            expect(() => loadKeyConfig(env))
                .toThrow(new Error(`Invalid cryptographic key in: ${variableName}`));
        });
    });
});