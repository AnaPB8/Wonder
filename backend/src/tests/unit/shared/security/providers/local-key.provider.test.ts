import {describe, it, expect, beforeEach} from 'vitest';
import {createHmac} from 'node:crypto';

import {
    generateEncryptionKey,
    encrypt,
    decrypt
} from '../../../../../shared/security/encryption.js';

import {
    LocalKeyProvider
} from '../../../../../shared/security/providers/local-key.provider.js';

// Unit tests for the local cryptographic key provider
describe('LocalKeyProvider', () => {

    let firstKek: Buffer;
    let secondKek: Buffer;
    let hmacKey: Buffer;
    let dataKey: Buffer;

    let encryptionKeys: Map<string, Buffer>;
    let hmacKeys: Map<string, Buffer>;

    let provider: LocalKeyProvider;

    const aad = Buffer.from('user-001:dek', 'utf8');
    const data = Buffer.from('student@example.com', 'utf8');

    // Creates independent keys and configuration before each test
    beforeEach(() => {
        firstKek = generateEncryptionKey();
        secondKek = generateEncryptionKey();
        hmacKey = generateEncryptionKey();
        dataKey = generateEncryptionKey();

        encryptionKeys = new Map([
            ['kek-1', firstKek],
            ['kek-2', secondKek]
        ]);

        hmacKeys = new Map([
            ['hmac-1', hmacKey]
        ]);

        provider = new LocalKeyProvider({
            activeEncryptionKeyId: 'kek-2',
            encryptionKeys,
            hmacKeys
        });
    });

    // Configuration validation

    it('should reject a missing active encryption key', () => {
        expect(() => new LocalKeyProvider({
            activeEncryptionKeyId: 'unknown-key',
            encryptionKeys,
            hmacKeys
        })).toThrow('Active encryption key not found');
    });

    it('should reject a configuration without HMAC keys', () => {
        expect(() => new LocalKeyProvider({
            activeEncryptionKeyId: 'kek-2',
            encryptionKeys,
            hmacKeys: new Map()
        })).toThrow('No HMAC keys configured');
    });

    it('should reject an empty cryptographic key identifier', () => {
        encryptionKeys.set('', generateEncryptionKey());

        expect(() => new LocalKeyProvider({
            activeEncryptionKeyId: 'kek-2',
            encryptionKeys,
            hmacKeys
        })).toThrow('Invalid cryptographic key identifier');
    });

    it('should reject a whitespace-only key identifier', () => {
        hmacKeys.set('   ', generateEncryptionKey());

        expect(() => new LocalKeyProvider({
            activeEncryptionKeyId: 'kek-2',
            encryptionKeys,
            hmacKeys
        })).toThrow('Invalid cryptographic key identifier');
    });

    it('should reject a KEK with an invalid length', () => {
        encryptionKeys.set('kek-2', Buffer.alloc(16));

        expect(() => new LocalKeyProvider({
            activeEncryptionKeyId: 'kek-2',
            encryptionKeys,
            hmacKeys
        })).toThrow('Invalid cryptographic key length');
    });

    it('should reject an HMAC key with an invalid length', () => {
        hmacKeys.set('hmac-1', Buffer.alloc(16));

        expect(() => new LocalKeyProvider({
            activeEncryptionKeyId: 'kek-2',
            encryptionKeys,
            hmacKeys
        })).toThrow('Invalid cryptographic key length');
    });

    // Key separation

    it('should reject identical KEK and HMAC key material', () => {
        hmacKeys.set('hmac-1', Buffer.from(secondKek));

        expect(() => new LocalKeyProvider({
            activeEncryptionKeyId: 'kek-2',
            encryptionKeys,
            hmacKeys
        })).toThrow('Cryptographic key reuse detected');
    });

    it('should reject identical KEKs with different identifiers', () => {
        encryptionKeys.set('kek-1', Buffer.from(secondKek));

        expect(() => new LocalKeyProvider({
            activeEncryptionKeyId: 'kek-2',
            encryptionKeys,
            hmacKeys
        })).toThrow('Cryptographic key reuse detected');
    });

    it('should reject identical HMAC keys with different identifiers', () => {
        hmacKeys.set('hmac-2', Buffer.from(hmacKey));

        expect(() => new LocalKeyProvider({
            activeEncryptionKeyId: 'kek-2',
            encryptionKeys,
            hmacKeys
        })).toThrow('Cryptographic key reuse detected');
    });

    // Key wrapping and unwrapping

    it('should wrap a DEK using the active KEK', async () => {
        const wrappedKey = await provider.wrapKey(dataKey, aad);

        expect(wrappedKey.keyId).toBe('kek-2');

        // Independently decrypts the wrapped DEK using the active KEK
        const decryptedKey = decrypt(
            wrappedKey.encryptedKey,
            secondKek,
            aad
        );

        expect(decryptedKey.equals(dataKey)).toBe(true);

        // The previous KEK must not decrypt the wrapped DEK
        expect(() => decrypt(
            wrappedKey.encryptedKey,
            firstKek,
            aad
        )).toThrow();
    });

    it('should recover the original DEK', async () => {
        const wrappedKey = await provider.wrapKey(dataKey, aad);

        const unwrappedKey = await provider.unwrapKey(
            wrappedKey,
            aad
        );

        expect(unwrappedKey.length).toBe(32);
        expect(unwrappedKey.equals(dataKey)).toBe(true);
    });

    it('should unwrap a DEK protected with a previous KEK', async () => {
        const previousProvider = new LocalKeyProvider({
            activeEncryptionKeyId: 'kek-1',
            encryptionKeys,
            hmacKeys
        });

        const wrappedKey = await previousProvider.wrapKey(
            dataKey,
            aad
        );

        expect(wrappedKey.keyId).toBe('kek-1');

        const unwrappedKey = await provider.unwrapKey(
            wrappedKey,
            aad
        );

        expect(unwrappedKey.equals(dataKey)).toBe(true);
    });

    it('should reject an unknown KEK identifier', async () => {
        const wrappedKey = await provider.wrapKey(dataKey, aad);

        const invalidWrappedKey = {
            keyId: 'unknown-key',
            encryptedKey: wrappedKey.encryptedKey
        };

        await expect(
            provider.unwrapKey(invalidWrappedKey, aad)
        ).rejects.toThrow('Cryptographic key not found');
    });

    it('should reject unwrapping with an incorrect AAD', async () => {
        const wrappedKey = await provider.wrapKey(dataKey, aad);

        const wrongAad = Buffer.from('user-002:dek', 'utf8');

        await expect(
            provider.unwrapKey(wrappedKey, wrongAad)
        ).rejects.toThrow();
    });

    it('should reject a tampered wrapped DEK', async () => {
        const wrappedKey = await provider.wrapKey(dataKey, aad);

        const tampered = Buffer.from(wrappedKey.encryptedKey);
        const lastIndex = tampered.length - 1;

        tampered.writeUInt8(
            tampered.readUInt8(lastIndex) ^ 1,
            lastIndex
        );

        await expect(
            provider.unwrapKey({
                keyId: wrappedKey.keyId,
                encryptedKey: tampered
            }, aad)
        ).rejects.toThrow();
    });

    it('should reject wrapping a DEK with an invalid length', async () => {
        const invalidDataKey = Buffer.alloc(16);

        await expect(
            provider.wrapKey(invalidDataKey, aad)
        ).rejects.toThrow('Invalid cryptographic key length');
    });

    it('should reject an unwrapped DEK with an invalid length', async () => {
        const invalidDataKey = Buffer.alloc(16);

        // Creates valid encrypted data containing an invalid DEK
        const wrappedKey = {
            keyId: 'kek-2',
            encryptedKey: encrypt(invalidDataKey, secondKek, aad)
        };

        await expect(
            provider.unwrapKey(wrappedKey, aad)
        ).rejects.toThrow('Invalid cryptographic key length');
    });

    // HMAC calculation

    it('should calculate the expected HMAC-SHA256 digest', async () => {
        const expected = createHmac('sha256', hmacKey)
            .update(data)
            .digest();

        const result = await provider.calculateHmac(
            'hmac-1',
            data
        );

        expect(result.length).toBe(32);
        expect(result.equals(expected)).toBe(true);
    });

    it('should reject an unknown HMAC key identifier', async () => {
        await expect(
            provider.calculateHmac('unknown-key', data)
        ).rejects.toThrow('Cryptographic key not found');
    });

    it('should produce different HMACs using different keys', async () => {
        hmacKeys.set('hmac-2', generateEncryptionKey());

        const multiKeyProvider = new LocalKeyProvider({
            activeEncryptionKeyId: 'kek-2',
            encryptionKeys,
            hmacKeys
        });

        const firstHmac = await multiKeyProvider.calculateHmac(
            'hmac-1',
            data
        );

        const secondHmac = await multiKeyProvider.calculateHmac(
            'hmac-2',
            data
        );

        expect(firstHmac.equals(secondHmac)).toBe(false);
    });

    // Defensive copying

    it('should protect its internal KEKs from external modifications', async () => {
        const originalKek = Buffer.from(secondKek);

        // Modifies the original buffer after creating the provider
        secondKek.fill(0);

        const wrappedKey = await provider.wrapKey(dataKey, aad);

        const decryptedKey = decrypt(
            wrappedKey.encryptedKey,
            originalKek,
            aad
        );

        expect(decryptedKey.equals(dataKey)).toBe(true);
    });

    it('should protect its internal HMAC keys from external modifications', async () => {
        const originalKey = Buffer.from(hmacKey);

        hmacKey.fill(0);

        const expected = createHmac('sha256', originalKey)
            .update(data)
            .digest();

        const result = await provider.calculateHmac(
            'hmac-1',
            data
        );

        expect(result.equals(expected)).toBe(true);
    });

    it('should protect its internal maps from external modifications', async () => {
        encryptionKeys.clear();
        hmacKeys.clear();

        const wrappedKey = await provider.wrapKey(dataKey, aad);

        const unwrappedKey = await provider.unwrapKey(
            wrappedKey,
            aad
        );

        const expectedHmac = createHmac('sha256', hmacKey)
            .update(data)
            .digest();

        const result = await provider.calculateHmac(
            'hmac-1',
            data
        );

        expect(unwrappedKey.equals(dataKey)).toBe(true);
        expect(result.equals(expectedHmac)).toBe(true);
    });
});