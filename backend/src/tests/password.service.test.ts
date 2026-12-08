import { describe, it, expect } from 'vitest';
import {
    hashPassword,
    verifyPassword
} from '../modules/auth/services/password.service.js';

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

    // Checks that a random salt is used for each hash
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
    });

    it('should reject a malformed password hash', async () => {
        await expect(
            verifyPassword(password, 'invalid-hash')
        ).rejects.toThrow();
    });
});