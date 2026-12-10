import {describe, it, expect, beforeEach} from 'vitest';
import {createHmac} from 'node:crypto';

import {createLocalSecurityServices} from '../../shared/security/security-services.js';
import {generateEncryptionKey} from '../../shared/security/encryption.js';
import {EnvelopeEncryption} from '../../shared/security/envelope-encryption.js';
import {BlindIndex} from '../../shared/security/blind-index.js';

// Integration tests for cryptographic service initialization
describe('Security services', () => {

    let env: NodeJS.ProcessEnv;
    let kek: Buffer;
    let hmacKey: Buffer;

    const userId = 'user-001';
    const email = 'student@example.com';

    const firstInstitutionId = 'institution-001';
    const secondInstitutionId = 'institution-002';

    // Creates a valid cryptographic configuration
    beforeEach(() => {
        kek = generateEncryptionKey();
        hmacKey = generateEncryptionKey();

        env = {
            ACTIVE_KEK_ID: 'kek-1',
            ACTIVE_HMAC_KEY_ID: 'hmac-1',
            KEK_KEYS: JSON.stringify([{id: 'kek-1', key: kek.toString('base64')}]),
            HMAC_KEYS: JSON.stringify([{id: 'hmac-1', key: hmacKey.toString('base64')}])
        };
    });

    describe('Service initialization', () => {

        it('should initialize both cryptographic services', () => {
            const services = createLocalSecurityServices(env);

            expect(services.envelopeEncryption).toBeInstanceOf(EnvelopeEncryption);
            expect(services.blindIndex).toBeInstanceOf(BlindIndex);
        });

        it('should encrypt and decrypt data after initialization', async () => {
            const {envelopeEncryption} = createLocalSecurityServices(env);
            const data = Buffer.from(email, 'utf8');

            const wrappedKey = await envelopeEncryption.createUserKey(userId);
            const encryptedData = await envelopeEncryption.encryptField(userId, 'email', data, wrappedKey);
            const decryptedData = await envelopeEncryption.decryptField(userId, 'email', encryptedData, wrappedKey);

            expect(wrappedKey.keyId).toBe('kek-1');
            expect(encryptedData).not.toEqual(data);
            expect(decryptedData).toEqual(data);
        });

        it('should generate blind indexes using the configured HMAC key', async () => {
            const {blindIndex} = createLocalSecurityServices(env);

            const context = Buffer.from(JSON.stringify(['wonder:blind-index:email:v2',
                firstInstitutionId, email]), 'utf8');

            const expectedIndex = createHmac('sha256', hmacKey).update(context).digest();
            const result = await blindIndex.generateEmailIndex(email, firstInstitutionId);

            expect(result.keyId).toBe('hmac-1');
            expect(result.index.length).toBe(32);
            expect(result.index).toEqual(expectedIndex);
        });

        it('should generate different email blind indexes for different institutions', async () => {
            const {blindIndex} = createLocalSecurityServices(env);

            const firstIndex = await blindIndex.generateEmailIndex(email, firstInstitutionId);
            const secondIndex = await blindIndex.generateEmailIndex(email, secondInstitutionId);

            expect(firstIndex.keyId).toBe('hmac-1');
            expect(secondIndex.keyId).toBe('hmac-1');
            expect(firstIndex.index.equals(secondIndex.index)).toBe(false);
        });

        it('should not modify the supplied environment variables', () => {
            const originalEnv = {...env};

            createLocalSecurityServices(env);

            expect(env).toEqual(originalEnv);
        });
    });

    describe('Invalid configuration rejection', () => {

        const invalidConfigurations = [
            {
                description: 'a missing required variable',
                variableName: 'KEK_KEYS',
                value: undefined,
                expectedError: 'Missing required environment variable: KEK_KEYS'
            },
            {
                description: 'malformed JSON',
                variableName: 'HMAC_KEYS',
                value: '[invalid-json',
                expectedError: 'Invalid JSON configuration: HMAC_KEYS'
            },
            {
                description: 'an unknown active KEK',
                variableName: 'ACTIVE_KEK_ID',
                value: 'unknown-key',
                expectedError: 'Active encryption key not found'
            },
            {
                description: 'an unknown active HMAC key',
                variableName: 'ACTIVE_HMAC_KEY_ID',
                value: 'unknown-key',
                expectedError: 'Active HMAC key not found'
            }
        ];

        it.each(invalidConfigurations)('should reject $description', ({variableName, value, expectedError}) => {
            if (value === undefined) {
                delete env[variableName];
            } else {
                env[variableName] = value;
            }

            expect(() => createLocalSecurityServices(env)).toThrow(new Error(expectedError));
        });

        it('should reject reused cryptographic key material', () => {
            env.HMAC_KEYS = JSON.stringify([{id: 'hmac-1', key: kek.toString('base64')}]);

            expect(() => createLocalSecurityServices(env))
                .toThrow(new Error('Cryptographic key reuse detected'));
        });
    });
});