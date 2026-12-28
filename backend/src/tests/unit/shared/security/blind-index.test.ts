import {describe, it, expect, beforeEach} from 'vitest';
import {createHmac} from 'node:crypto';

import {BlindIndex} from '../../../../shared/security/blind-index.js';
import {LocalKeyProvider} from '../../../../shared/security/providers/local-key.provider.js';
import {generateEncryptionKey} from '../../../../shared/security/encryption.js';

// Tests for searchable blind index generation
describe('BlindIndex', () => {

    let blindIndex: BlindIndex;
    let hmacKey: Buffer;

    const keyId = 'hmac-1';

    const email = 'student@example.com';
    const academicIdentifier = 'UO123456';

    const firstInstitutionId = 'institution-001';
    const secondInstitutionId = 'institution-002';

    beforeEach(() => {
        hmacKey = generateEncryptionKey();

        const provider = new LocalKeyProvider({
            activeEncryptionKeyId: 'kek-1',
            activeHmacKeyId: keyId,
            encryptionKeys: new Map([['kek-1', generateEncryptionKey()]]),
            hmacKeys: new Map([[keyId, hmacKey],
                ['hmac-2', generateEncryptionKey()]])
        });

        blindIndex = new BlindIndex(provider);
    });

    describe('Email blind indexes', () => {

        describe('Generation', () => {

            it('should generate the expected email blind index', async () => {
                const context = Buffer.from(
                    JSON.stringify(['wonder:blind-index:email:v2',
                        firstInstitutionId, email]),
                    'utf8'
                );

                const expected = createHmac('sha256', hmacKey)
                    .update(context)
                    .digest();

                const result = await blindIndex.generateEmailIndex(email, firstInstitutionId, keyId);

                expect(result.keyId).toBe(keyId);
                expect(result.index.length).toBe(32);
                expect(result.index.equals(expected)).toBe(true);
            });

            it('should use the active HMAC key by default', async () => {
                const defaultIndex = await blindIndex.generateEmailIndex(email, firstInstitutionId);
                const explicitIndex = await blindIndex.generateEmailIndex(email, firstInstitutionId, keyId);

                expect(defaultIndex.keyId).toBe(keyId);
                expect(defaultIndex.index.equals(explicitIndex.index)).toBe(true);
            });

            it('should return the identifier of an explicitly selected HMAC key', async () => {
                const result = await blindIndex.generateEmailIndex(email, firstInstitutionId, 'hmac-2');

                expect(result.keyId).toBe('hmac-2');
                expect(result.index.length).toBe(32);
            });

            it('should generate identical indexes for the same email and institution', async () => {
                const firstIndex = await blindIndex.generateEmailIndex(email, firstInstitutionId, keyId);
                const secondIndex = await blindIndex.generateEmailIndex(email, firstInstitutionId, keyId);

                expect(firstIndex.index.equals(secondIndex.index)).toBe(true);
            });

            it('should generate different indexes for different emails', async () => {
                const firstIndex = await blindIndex.generateEmailIndex(email, firstInstitutionId, keyId);
                const secondIndex = await blindIndex.generateEmailIndex('another@example.com', firstInstitutionId, keyId);

                expect(firstIndex.index.equals(secondIndex.index)).toBe(false);
            });

            it('should generate different indexes for the same email in different institutions', async () => {
                const firstIndex = await blindIndex.generateEmailIndex(email, firstInstitutionId, keyId);
                const secondIndex = await blindIndex.generateEmailIndex(email, secondInstitutionId, keyId);

                expect(firstIndex.index.equals(secondIndex.index)).toBe(false);
            });
        });

        describe('Normalization', () => {

            it.each([
                {
                    description: 'uppercase and lowercase differences',
                    first: email,
                    second: 'STUDENT@EXAMPLE.COM'
                },
                {
                    description: 'leading and trailing whitespace',
                    first: email,
                    second: '  student@example.com  '
                },
                {
                    description: 'canonically equivalent Unicode characters',
                    first: 'caf\u00E9@example.com',
                    second: 'cafe\u0301@example.com'
                }
            ])('should normalize emails with $description', async ({first, second}) => {
                const firstIndex = await blindIndex.generateEmailIndex(first, firstInstitutionId, keyId);
                const secondIndex = await blindIndex.generateEmailIndex(second, firstInstitutionId, keyId);

                expect(firstIndex.index.equals(secondIndex.index)).toBe(true);
            });
        });
    });

    describe('Academic identifier blind indexes', () => {

        describe('Generation', () => {

            it('should generate the expected academic identifier blind index', async () => {
                const context = Buffer.from(
                    JSON.stringify(['wonder:blind-index:academic-identifier:v1',
                        firstInstitutionId, academicIdentifier]),
                    'utf8'
                );

                const expected = createHmac('sha256', hmacKey)
                    .update(context)
                    .digest();

                const result = await blindIndex.generateAcademicIdentifierIndex(
                    academicIdentifier, firstInstitutionId, keyId
                );

                expect(result.keyId).toBe(keyId);
                expect(result.index.length).toBe(32);
                expect(result.index.equals(expected)).toBe(true);
            });

            it('should use the active HMAC key by default', async () => {
                const defaultIndex = await blindIndex.generateAcademicIdentifierIndex(
                    academicIdentifier, firstInstitutionId
                );

                const explicitIndex = await blindIndex.generateAcademicIdentifierIndex(
                    academicIdentifier, firstInstitutionId, keyId
                );

                expect(defaultIndex.keyId).toBe(keyId);
                expect(defaultIndex.index.equals(explicitIndex.index)).toBe(true);
            });

            it('should return the identifier of an explicitly selected HMAC key', async () => {
                const result = await blindIndex.generateAcademicIdentifierIndex(
                    academicIdentifier, firstInstitutionId, 'hmac-2'
                );

                expect(result.keyId).toBe('hmac-2');
                expect(result.index.length).toBe(32);
            });

            it('should generate identical indexes for the same academic identifier and institution', async () => {
                const firstIndex = await blindIndex.generateAcademicIdentifierIndex(
                    academicIdentifier, firstInstitutionId, keyId
                );

                const secondIndex = await blindIndex.generateAcademicIdentifierIndex(
                    academicIdentifier, firstInstitutionId, keyId
                );

                expect(firstIndex.index.equals(secondIndex.index)).toBe(true);
            });

            it('should generate different indexes for different academic identifiers', async () => {
                const firstIndex = await blindIndex.generateAcademicIdentifierIndex(
                    academicIdentifier, firstInstitutionId, keyId
                );

                const secondIndex = await blindIndex.generateAcademicIdentifierIndex(
                    'UO654321', firstInstitutionId, keyId
                );

                expect(firstIndex.index.equals(secondIndex.index)).toBe(false);
            });

            it('should generate different indexes for the same academic identifier in different institutions', async () => {
                const firstIndex = await blindIndex.generateAcademicIdentifierIndex(
                    academicIdentifier, firstInstitutionId, keyId
                );

                const secondIndex = await blindIndex.generateAcademicIdentifierIndex(
                    academicIdentifier, secondInstitutionId, keyId
                );

                expect(firstIndex.index.equals(secondIndex.index)).toBe(false);
            });
        });

        describe('Normalization', () => {

            it.each([
                {
                    description: 'uppercase and lowercase differences',
                    first: academicIdentifier,
                    second: 'uo123456'
                },
                {
                    description: 'leading and trailing whitespace',
                    first: academicIdentifier,
                    second: '  UO123456  '
                },
                {
                    description: 'canonically equivalent Unicode characters',
                    first: 'ID-\u00E9-123',
                    second: 'ID-e\u0301-123'
                }
            ])('should normalize academic identifiers with $description', async ({first, second}) => {
                const firstIndex = await blindIndex.generateAcademicIdentifierIndex(
                    first, firstInstitutionId, keyId
                );

                const secondIndex = await blindIndex.generateAcademicIdentifierIndex(
                    second, firstInstitutionId, keyId
                );

                expect(firstIndex.index.equals(secondIndex.index)).toBe(true);
            });
        });
    });

    describe('Domain and key separation', () => {

        it('should generate different indexes for different data domains', async () => {
            // Uses a value unaffected by uppercase and lowercase normalization
            const value = '123456';

            const emailIndex = await blindIndex.generateEmailIndex(value, firstInstitutionId, keyId);

            const academicIndex = await blindIndex.generateAcademicIdentifierIndex(
                value, firstInstitutionId, keyId
            );

            expect(emailIndex.index.equals(academicIndex.index)).toBe(false);
        });

        it('should generate different indexes for the same email using different HMAC keys', async () => {
            const firstIndex = await blindIndex.generateEmailIndex(email, firstInstitutionId, keyId);
            const secondIndex = await blindIndex.generateEmailIndex(email, firstInstitutionId, 'hmac-2');

            expect(firstIndex.keyId).toBe(keyId);
            expect(secondIndex.keyId).toBe('hmac-2');
            expect(firstIndex.index.equals(secondIndex.index)).toBe(false);
        });

        it('should generate different indexes for the same academic identifier using different HMAC keys', async () => {
            const firstIndex = await blindIndex.generateAcademicIdentifierIndex(
                academicIdentifier, firstInstitutionId, keyId
            );

            const secondIndex = await blindIndex.generateAcademicIdentifierIndex(
                academicIdentifier, firstInstitutionId, 'hmac-2'
            );

            expect(firstIndex.keyId).toBe(keyId);
            expect(secondIndex.keyId).toBe('hmac-2');
            expect(firstIndex.index.equals(secondIndex.index)).toBe(false);
        });
    });

    describe('Input validation', () => {

        const invalidValues = [
            {description: 'empty', value: ''},
            {description: 'whitespace-only', value: '   '}
        ];

        it.each(invalidValues)('should reject an $description email', async ({value}) => {
            await expect(
                blindIndex.generateEmailIndex(value, firstInstitutionId, keyId)
            ).rejects.toThrow('Invalid blind index value');
        });

        it.each(invalidValues)('should reject an $description academic identifier', async ({value}) => {
            await expect(
                blindIndex.generateAcademicIdentifierIndex(value, firstInstitutionId, keyId)
            ).rejects.toThrow('Invalid blind index value');
        });

        it.each(invalidValues)('should reject an $description institution identifier for an email', async ({value}) => {
            await expect(
                blindIndex.generateEmailIndex(email, value, keyId)
            ).rejects.toThrow('Invalid blind index value');
        });

        it.each(invalidValues)('should reject an $description institution identifier', async ({value}) => {
            await expect(
                blindIndex.generateAcademicIdentifierIndex(academicIdentifier, value, keyId)
            ).rejects.toThrow('Invalid blind index value');
        });

        it('should reject an unknown HMAC key identifier', async () => {
            await expect(
                blindIndex.generateEmailIndex(email, firstInstitutionId, 'unknown-key')
            ).rejects.toThrow('Cryptographic key not found');
        });
    });
});