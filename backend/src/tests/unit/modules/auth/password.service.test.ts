import { describe, it, expect } from 'vitest';
import {
    hashPassword,
    verifyPassword
} from '../../../../modules/auth/services/password.service.js';

// Unit tests for password hashing and verification
describe('Password service', () => {

    // Example password for testing
    const password = 'ExamplePassword123!';

    it('should generate a hash different from the original password', async () => {
        const hash = await hashPassword(password);

        expect(hash).not.toBe(password);
    });

    it('should use the Argon2id algorithm', async () => {
        const hash = await hashPassword(password);

        expect(hash.startsWith('$argon2id$')).toBe(true);
    });

    // Checks that identical passwords produce different stored hashes
    it('should generate different hashes for the same password', async () => {
        const firstHash = await hashPassword(password);
        const secondHash = await hashPassword(password);

        expect(firstHash).not.toBe(secondHash);
    });

    it('should verify a correct password', async () => {
        const hash = await hashPassword(password);

        expect(await verifyPassword(password, hash)).toBe(true);
    });

    it('should reject an incorrect password', async () => {
        const hash = await hashPassword(password);

        expect(await verifyPassword('WrongPassword', hash)).toBe(false);
    });

    it('should use the configured Argon2id parameters', async () => {
        const hash = await hashPassword(password);

        expect(hash).toContain('m=65536,t=3,p=1');

        // Extracts the hash from the PHC string
        const encodedHash = hash.split('$')[5] ?? '';

        // Checks the decoded hash length in bytes
        expect(Buffer.from(encodedHash, 'base64').length).toBe(32);
    });

    it('should throw when the stored hash is malformed', async () => {
        await expect(
            verifyPassword(password, 'invalid-hash')
        ).rejects.toThrow();
    });

    it('should distinguish uppercase and lowercase characters', async () => {
        const hash = await hashPassword(password);

        expect(
            await verifyPassword('examplePassword123!', hash)
        ).toBe(false);
    });
    
    // Checks equivalent Unicode representations of a password
    it('should verify canonically equivalent Unicode passwords', async () => {
        const composedPassword = 'Caf\u00E9Password123!';
        const decomposedPassword = 'Cafe\u0301Password123!';

        const hash = await hashPassword(composedPassword);

        expect(
            await verifyPassword(decomposedPassword, hash)
        ).toBe(true);
    });

    it('should generate a different salt for each hash', async () => {
        const firstHash = await hashPassword(password);
        const secondHash = await hashPassword(password);

        // Extracts the salts from the PHC strings
        const firstSalt = firstHash.split('$')[4] ?? '';
        const secondSalt = secondHash.split('$')[4] ?? '';

        expect(firstSalt.length).toBeGreaterThan(0);
        expect(secondSalt.length).toBeGreaterThan(0);
        expect(firstSalt).not.toBe(secondSalt);
    });
});