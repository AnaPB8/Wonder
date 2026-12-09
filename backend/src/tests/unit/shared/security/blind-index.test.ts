import {describe, it, expect, beforeEach} from 'vitest';
import {createHmac} from 'node:crypto';

import {
    BlindIndex
} from '../../../../shared/security/blind-index.js';

import {
    LocalKeyProvider
} from '../../../../shared/security/providers/local-key.provider.js';

import {
    generateEncryptionKey
} from '../../../../shared/security/encryption.js';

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
            encryptionKeys: new Map([
                ['kek-1', generateEncryptionKey()]
            ]),
            hmacKeys: new Map([
                [keyId, hmacKey],
                ['hmac-2', generateEncryptionKey()]
            ])
        });

        blindIndex = new BlindIndex(provider);
    });

    // Email blind indexes

    it('should generate the expected email blind index', async () => {
        const context = Buffer.from(
            JSON.stringify([
                'wonder:blind-index:email:v1',
                email
            ]),
            'utf8'
        );

        const expected = createHmac('sha256', hmacKey)
            .update(context)
            .digest();

        const result = await blindIndex.generateEmailIndex(
            email,
            keyId
        );

        expect(result.length).toBe(32);
        expect(result.equals(expected)).toBe(true);
    });

    it('should generate identical indexes for the same email', async () => {
        const firstIndex = await blindIndex.generateEmailIndex(
            email,
            keyId
        );

        const secondIndex = await blindIndex.generateEmailIndex(
            email,
            keyId
        );

        expect(firstIndex.equals(secondIndex)).toBe(true);
    });

    it('should generate different indexes for different emails', async () => {
        const firstIndex = await blindIndex.generateEmailIndex(
            email,
            keyId
        );

        const secondIndex = await blindIndex.generateEmailIndex(
            'another@example.com',
            keyId
        );

        expect(firstIndex.equals(secondIndex)).toBe(false);
    });

    // Email normalization

    it('should ignore uppercase and lowercase differences in emails', async () => {
        const firstIndex = await blindIndex.generateEmailIndex(
            'student@example.com',
            keyId
        );

        const secondIndex = await blindIndex.generateEmailIndex(
            'STUDENT@EXAMPLE.COM',
            keyId
        );

        expect(firstIndex.equals(secondIndex)).toBe(true);
    });

    it('should ignore leading and trailing whitespace in emails', async () => {
        const firstIndex = await blindIndex.generateEmailIndex(
            email,
            keyId
        );

        const secondIndex = await blindIndex.generateEmailIndex(
            '  student@example.com  ',
            keyId
        );

        expect(firstIndex.equals(secondIndex)).toBe(true);
    });

    it('should normalize canonically equivalent Unicode emails', async () => {
        const composedEmail = 'caf\u00E9@example.com';
        const decomposedEmail = 'cafe\u0301@example.com';

        const firstIndex = await blindIndex.generateEmailIndex(
            composedEmail,
            keyId
        );

        const secondIndex = await blindIndex.generateEmailIndex(
            decomposedEmail,
            keyId
        );

        expect(firstIndex.equals(secondIndex)).toBe(true);
    });

    // Academic identifier blind indexes

    it('should generate the expected academic identifier blind index', async () => {
        const context = Buffer.from(
            JSON.stringify([
                'wonder:blind-index:academic-identifier:v1',
                firstInstitutionId,
                academicIdentifier
            ]),
            'utf8'
        );

        const expected = createHmac('sha256', hmacKey)
            .update(context)
            .digest();

        const result = await blindIndex.generateAcademicIdentifierIndex(
            academicIdentifier,
            firstInstitutionId,
            keyId
        );

        expect(result.length).toBe(32);
        expect(result.equals(expected)).toBe(true);
    });

    it('should generate identical indexes for the same academic identifier and institution', async () => {
        const firstIndex = await blindIndex.generateAcademicIdentifierIndex(
            academicIdentifier,
            firstInstitutionId,
            keyId
        );

        const secondIndex = await blindIndex.generateAcademicIdentifierIndex(
            academicIdentifier,
            firstInstitutionId,
            keyId
        );

        expect(firstIndex.equals(secondIndex)).toBe(true);
    });

    it('should generate different indexes for different academic identifiers', async () => {
        const firstIndex = await blindIndex.generateAcademicIdentifierIndex(
            academicIdentifier,
            firstInstitutionId,
            keyId
        );

        const secondIndex = await blindIndex.generateAcademicIdentifierIndex(
            'UO654321',
            firstInstitutionId,
            keyId
        );

        expect(firstIndex.equals(secondIndex)).toBe(false);
    });

    it('should generate different indexes for the same academic identifier in different institutions', async () => {
        const firstIndex = await blindIndex.generateAcademicIdentifierIndex(
            academicIdentifier,
            firstInstitutionId,
            keyId
        );

        const secondIndex = await blindIndex.generateAcademicIdentifierIndex(
            academicIdentifier,
            secondInstitutionId,
            keyId
        );

        expect(firstIndex.equals(secondIndex)).toBe(false);
    });

    // Academic identifier normalization

    it('should ignore uppercase and lowercase differences in academic identifiers', async () => {
        const firstIndex = await blindIndex.generateAcademicIdentifierIndex(
            'UO123456',
            firstInstitutionId,
            keyId
        );

        const secondIndex = await blindIndex.generateAcademicIdentifierIndex(
            'uo123456',
            firstInstitutionId,
            keyId
        );

        expect(firstIndex.equals(secondIndex)).toBe(true);
    });

    it('should ignore leading and trailing whitespace in academic identifiers', async () => {
        const firstIndex = await blindIndex.generateAcademicIdentifierIndex(
            academicIdentifier,
            firstInstitutionId,
            keyId
        );

        const secondIndex = await blindIndex.generateAcademicIdentifierIndex(
            '  UO123456  ',
            firstInstitutionId,
            keyId
        );

        expect(firstIndex.equals(secondIndex)).toBe(true);
    });

    it('should normalize canonically equivalent Unicode academic identifiers', async () => {
        const composedIdentifier = 'ID-\u00E9-123';
        const decomposedIdentifier = 'ID-e\u0301-123';

        const firstIndex = await blindIndex.generateAcademicIdentifierIndex(
            composedIdentifier,
            firstInstitutionId,
            keyId
        );

        const secondIndex = await blindIndex.generateAcademicIdentifierIndex(
            decomposedIdentifier,
            firstInstitutionId,
            keyId
        );

        expect(firstIndex.equals(secondIndex)).toBe(true);
    });

    // Domain and key separation

    it('should generate different indexes for different data domains', async () => {
        const emailIndex = await blindIndex.generateEmailIndex(
            email,
            keyId
        );

        const academicIndex = await blindIndex.generateAcademicIdentifierIndex(
            email,
            firstInstitutionId,
            keyId
        );

        expect(emailIndex.equals(academicIndex)).toBe(false);
    });

    it('should generate different indexes for the same email using different HMAC keys', async () => {
        const firstIndex = await blindIndex.generateEmailIndex(
            email,
            'hmac-1'
        );

        const secondIndex = await blindIndex.generateEmailIndex(
            email,
            'hmac-2'
        );

        expect(firstIndex.equals(secondIndex)).toBe(false);
    });

    // Input validation

    it('should reject an empty email', async () => {
        await expect(
            blindIndex.generateEmailIndex('', keyId)
        ).rejects.toThrow('Invalid blind index value');
    });

    it('should reject a whitespace-only email', async () => {
        await expect(
            blindIndex.generateEmailIndex('   ', keyId)
        ).rejects.toThrow('Invalid blind index value');
    });

    it('should reject an empty academic identifier', async () => {
        await expect(
            blindIndex.generateAcademicIdentifierIndex(
                '',
                firstInstitutionId,
                keyId
            )
        ).rejects.toThrow('Invalid blind index value');
    });

    it('should reject a whitespace-only academic identifier', async () => {
        await expect(
            blindIndex.generateAcademicIdentifierIndex(
                '   ',
                firstInstitutionId,
                keyId
            )
        ).rejects.toThrow('Invalid blind index value');
    });

    it('should reject an empty institution identifier', async () => {
        await expect(
            blindIndex.generateAcademicIdentifierIndex(
                academicIdentifier,
                '',
                keyId
            )
        ).rejects.toThrow('Invalid blind index value');
    });

    it('should reject a whitespace-only institution identifier', async () => {
        await expect(
            blindIndex.generateAcademicIdentifierIndex(
                academicIdentifier,
                '   ',
                keyId
            )
        ).rejects.toThrow('Invalid blind index value');
    });

    it('should reject an unknown HMAC key identifier', async () => {
        await expect(
            blindIndex.generateEmailIndex(email, 'unknown-key')
        ).rejects.toThrow('Cryptographic key not found');
    });
});