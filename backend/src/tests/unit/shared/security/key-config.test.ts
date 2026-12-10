import {describe, it, expect, beforeEach} from 'vitest';

import {loadKeyConfig} from '../../../../shared/security/key-config.js';
import {generateEncryptionKey} from '../../../../shared/security/encryption.js';

// Unit tests for cryptographic key configuration loading
describe('Key configuration', () => {

    let env: NodeJS.ProcessEnv;

    let firstKek: Buffer;
    let secondKek: Buffer;
    let firstHmacKey: Buffer;
    let secondHmacKey: Buffer;

    const keyVariables = ['KEK_KEYS', 'HMAC_KEYS'];
    const requiredVariables = ['ACTIVE_KEK_ID', 'ACTIVE_HMAC_KEY_ID', ...keyVariables];

    // Creates a key entry with valid cryptographic material by default
    function createEntry(id: string, key: Buffer = generateEncryptionKey()) {
        return {id, key: key.toString('base64')};
    }

    // Serializes and assigns a collection of key entries
    function setKeyCollection(variableName: string, entries: unknown[]): void {
        env[variableName] = JSON.stringify(entries);
    }

    // Checks the exact error message without exposing sensitive data
    function expectConfigError(message: string): void {
        expect(() => loadKeyConfig(env)).toThrow(new Error(message));
    }

    // Creates independent keys and environment variables before each test
    beforeEach(() => {
        firstKek = generateEncryptionKey();
        secondKek = generateEncryptionKey();
        firstHmacKey = generateEncryptionKey();
        secondHmacKey = generateEncryptionKey();

        env = {
            ACTIVE_KEK_ID: 'kek-2',
            ACTIVE_HMAC_KEY_ID: 'hmac-2'
        };

        setKeyCollection('KEK_KEYS', [
            createEntry('kek-1', firstKek),
            createEntry('kek-2', secondKek)
        ]);

        setKeyCollection('HMAC_KEYS', [
            createEntry('hmac-1', firstHmacKey),
            createEntry('hmac-2', secondHmacKey)
        ]);
    });

    describe('Configuration loading', () => {

        it('should load the active cryptographic key identifiers', () => {
            const config = loadKeyConfig(env);

            expect(config.activeEncryptionKeyId).toBe('kek-2');
            expect(config.activeHmacKeyId).toBe('hmac-2');
        });

        it('should decode all configured KEKs', () => {
            const config = loadKeyConfig(env);

            expect(config.encryptionKeys).toEqual(new Map([
                ['kek-1', firstKek],
                ['kek-2', secondKek]
            ]));
        });

        it('should decode all configured HMAC keys', () => {
            const config = loadKeyConfig(env);

            expect(config.hmacKeys).toEqual(new Map([
                ['hmac-1', firstHmacKey],
                ['hmac-2', secondHmacKey]
            ]));
        });

        it('should load collections containing a single key', () => {
            env.ACTIVE_KEK_ID = 'kek-1';
            env.ACTIVE_HMAC_KEY_ID = 'hmac-1';

            setKeyCollection('KEK_KEYS', [createEntry('kek-1', firstKek)]);
            setKeyCollection('HMAC_KEYS', [createEntry('hmac-1', firstHmacKey)]);

            const config = loadKeyConfig(env);

            expect(config.encryptionKeys).toEqual(new Map([['kek-1', firstKek]]));
            expect(config.hmacKeys).toEqual(new Map([['hmac-1', firstHmacKey]]));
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

        describe.each(requiredVariables)('%s', (variableName) => {

            it.each(invalidValues)('should reject a $description variable', ({value}) => {
                if (value === undefined) {
                    delete env[variableName];
                } else {
                    env[variableName] = value;
                }

                expectConfigError(`Missing required environment variable: ${variableName}`);
            });
        });
    });

    describe('JSON configuration validation', () => {

        const invalidJsonValues = [
            {description: 'malformed JSON', value: '[invalid-json'},
            {description: 'incomplete JSON', value: '[{"id":'}
        ];

        const invalidStructures = [
            {description: 'null', value: 'null'},
            {description: 'an empty array', value: '[]'},
            {description: 'an empty object', value: '{}'},
            {description: 'a string', value: '"invalid"'},
            {description: 'a number', value: '123'},
            {description: 'a boolean', value: 'true'},
            {
                description: 'the previous object-based format',
                value: JSON.stringify({'test-key': generateEncryptionKey().toString('base64')})
            }
        ];

        describe.each(keyVariables)('%s', (variableName) => {

            it.each(invalidJsonValues)('should reject $description', ({value}) => {
                env[variableName] = value;

                expectConfigError(`Invalid JSON configuration: ${variableName}`);
            });

            it.each(invalidStructures)('should reject $description as a key collection', ({value}) => {
                env[variableName] = value;

                expectConfigError(`Invalid key configuration: ${variableName}`);
            });
        });
    });

    describe('Key entry validation', () => {

        const validEntry = createEntry('test-key');

        const invalidEntries = [
            {description: 'null', entry: null},
            {description: 'a string', entry: 'invalid'},
            {description: 'a number', entry: 123},
            {description: 'a boolean', entry: true},
            {description: 'an array', entry: []},
            {description: 'an empty object', entry: {}},
            {description: 'a missing identifier', entry: {key: validEntry.key}},
            {description: 'a missing key', entry: {id: validEntry.id}},
            {description: 'an unexpected property', entry: {...validEntry, extra: true}},
            {description: 'incorrect property names', entry: {identifier: validEntry.id, value: validEntry.key}}
        ];

        const invalidTypes = [
            {description: 'null', value: null},
            {description: 'a number', value: 123},
            {description: 'a boolean', value: true},
            {description: 'an array', value: []},
            {description: 'an object', value: {}}
        ];

        const invalidIdentifierValues = [
            {description: 'empty', value: ''},
            {description: 'whitespace-only', value: '   '},
            ...invalidTypes
        ];

        describe.each(keyVariables)('%s', (variableName) => {

            it.each(invalidEntries)('should reject an entry containing $description', ({entry}) => {
                setKeyCollection(variableName, [entry]);

                expectConfigError(`Invalid key configuration: ${variableName}`);
            });

            it.each(invalidIdentifierValues)('should reject $description as a key identifier', ({value}) => {
                setKeyCollection(variableName, [{...validEntry, id: value}]);

                expectConfigError(`Invalid key configuration: ${variableName}`);
            });

            it.each(invalidTypes)('should reject $description as a key value', ({value}) => {
                setKeyCollection(variableName, [{...validEntry, key: value}]);

                expectConfigError(`Invalid key configuration: ${variableName}`);
            });

            it('should reject a collection containing both valid and invalid entries', () => {
                setKeyCollection(variableName, [validEntry, {id: 'invalid-key'}]);

                expectConfigError(`Invalid key configuration: ${variableName}`);
            });
        });
    });

    describe('Duplicate key identifier validation', () => {

        const duplicateIdentifierCases = [
            {description: 'identical', sameKeyMaterial: true},
            {description: 'different', sameKeyMaterial: false}
        ];

        describe.each(keyVariables)('%s', (variableName) => {

            it.each(duplicateIdentifierCases)('should reject duplicate identifiers with $description key material', ({sameKeyMaterial}) => {
                const firstEntry = createEntry('duplicate-key');
                const secondEntry = sameKeyMaterial ? {...firstEntry} : createEntry('duplicate-key');

                setKeyCollection(variableName, [firstEntry, secondEntry]);

                expectConfigError(`Duplicate key identifier in: ${variableName}`);
            });

            it('should reject non-consecutive duplicate key identifiers', () => {
                setKeyCollection(variableName, [
                    createEntry('duplicate-key'),
                    createEntry('different-key'),
                    createEntry('duplicate-key')
                ]);

                expectConfigError(`Duplicate key identifier in: ${variableName}`);
            });
        });
    });

    describe('Cryptographic key validation', () => {

        describe.each(keyVariables)('%s', (variableName) => {

            it.each([0, 16, 31, 33, 64])('should reject a key of %i bytes', (length) => {
                setKeyCollection(variableName, [createEntry('test-key', Buffer.alloc(length))]);

                expectConfigError(`Invalid cryptographic key in: ${variableName}`);
            });

            it('should reject a non-canonical Base64 key', () => {
                const entry = createEntry('test-key');
                const invalidKey = entry.key.replace(/=+$/, '');

                setKeyCollection(variableName, [{...entry, key: invalidKey}]);

                expectConfigError(`Invalid cryptographic key in: ${variableName}`);
            });

            it('should reject a collection containing a key with an invalid length', () => {
                setKeyCollection(variableName, [
                    createEntry('valid-key'),
                    createEntry('invalid-key', Buffer.alloc(16))
                ]);

                expectConfigError(`Invalid cryptographic key in: ${variableName}`);
            });
        });
    });

    describe('Error confidentiality', () => {

        it.each(keyVariables)('should not expose invalid JSON contents from %s', (variableName) => {
            env[variableName] = '[{"id":"test-key","key":"example-sensitive-value"';

            expectConfigError(`Invalid JSON configuration: ${variableName}`);
        });

        it.each(keyVariables)('should not expose invalid key material from %s', (variableName) => {
            setKeyCollection(variableName, [{id: 'test-key', key: 'example-invalid-key-material'}]);

            expectConfigError(`Invalid cryptographic key in: ${variableName}`);
        });

        it.each(keyVariables)('should not expose invalid entry contents from %s', (variableName) => {
            const entry = createEntry('test-key');

            setKeyCollection(variableName, [{key: entry.key}]);

            expectConfigError(`Invalid key configuration: ${variableName}`);
        });

        it.each(keyVariables)('should not expose duplicate entry contents from %s', (variableName) => {
            const duplicateId = 'example-sensitive-identifier';

            setKeyCollection(variableName, [createEntry(duplicateId), createEntry(duplicateId)]);

            expectConfigError(`Duplicate key identifier in: ${variableName}`);
        });
    });
});