/*
Concrete implementation of the key provider interfaces defined in
key-management.ts. Uses locally configured keys and Node.js to perform
cryptographic operations. This provider is intended for development.
*/
import {createHmac} from 'node:crypto';

import {encrypt, decrypt} from '../encryption.js';
import {
    validateKey, type WrappedKey, type GeneratedBlindIndex,
    type EncryptionKeyProvider, type BlindIndexKeyProvider
} from '../key-management.js';

// Configuration required by the local key provider
export interface LocalKeyProviderConfig {
    readonly activeEncryptionKeyId: string;
    readonly activeHmacKeyId: string;
    readonly encryptionKeys: ReadonlyMap<string, Buffer>;
    readonly hmacKeys: ReadonlyMap<string, Buffer>;
}

// Local implementation of the cryptographic key providers
export class LocalKeyProvider implements EncryptionKeyProvider, BlindIndexKeyProvider {

    private readonly activeEncryptionKeyId: string;
    private readonly activeHmacKeyId: string;
    private readonly encryptionKeys: Map<string, Buffer>;
    private readonly hmacKeys: Map<string, Buffer>;

    constructor(config: LocalKeyProviderConfig) {

        this.activeEncryptionKeyId = config.activeEncryptionKeyId;
        this.activeHmacKeyId = config.activeHmacKeyId;

        // Validates and copies the provided keys
        this.encryptionKeys = this.copyKeys(config.encryptionKeys);
        this.hmacKeys = this.copyKeys(config.hmacKeys);

        // Ensures that the active encryption key exists
        if (!this.encryptionKeys.has(this.activeEncryptionKeyId)) {
            throw new Error('Active encryption key not found');
        }

        // Ensures that at least one HMAC key is available
        if (this.hmacKeys.size === 0) {
            throw new Error('No HMAC keys configured');
        }

        // Ensures that the active HMAC key exists
        if (!this.hmacKeys.has(this.activeHmacKeyId)) {
            throw new Error('Active HMAC key not found');
        }

        // Prevents accidental reuse of cryptographic keys
        this.validateKeySeparation();
    }

    // Wraps a DEK using the active KEK
    async wrapKey(dataKey: Buffer, aad: Buffer): Promise<WrappedKey> {

        // Validate the length
        validateKey(dataKey);

        const keyId = this.activeEncryptionKeyId;
        const encryptionKey = this.getKey(this.encryptionKeys, keyId);

        return {
            keyId,
            encryptedKey: encrypt(dataKey, encryptionKey, aad)
        };
    }

    // Unwraps a DEK using the corresponding KEK
    async unwrapKey(wrappedKey: WrappedKey, aad: Buffer): Promise<Buffer> {

        const encryptionKey = this.getKey(this.encryptionKeys, wrappedKey.keyId);
        const dataKey = decrypt(wrappedKey.encryptedKey, encryptionKey, aad);

        // Validate the length
        validateKey(dataKey);

        return dataKey;
    }

    // Calculates an HMAC-SHA256 digest
    async calculateHmac(keyId: string | undefined, data: Buffer): Promise<GeneratedBlindIndex> {

        // Uses the active HMAC key if no key identifier is provided
        // ?? -> if key is null or undefined then use activeHmacKeyId
        const selectedKeyId = keyId ?? this.activeHmacKeyId;

        const hmacKey = this.getKey(this.hmacKeys, selectedKeyId);

        // Prepares HMAC using SHA-256 and the key
        const index = createHmac('sha256', hmacKey).update(data).digest();

        // Returns the blind index and the identifier of the selected key
        return {
            keyId: selectedKeyId,
            index
        };
    }

    // Validates and copies the configured keys.
    // Since Buffers are mutable, defensive copies prevent external
    // modifications from affecting the provider's internal keys.
    private copyKeys(keys: ReadonlyMap<string, Buffer>): Map<string, Buffer> {

        const copiedKeys = new Map<string, Buffer>();

        for (const [keyId, key] of keys) {

            if (keyId.trim().length === 0) {
                throw new Error('Invalid cryptographic key identifier');
            }

            validateKey(key);

            copiedKeys.set(keyId, Buffer.from(key));
        }

        return copiedKeys;
    }

    // Retrieves a key from the corresponding key collection by its identifier
    // Throws an error if the key is not found
    private getKey(keys: ReadonlyMap<string, Buffer>, keyId: string): Buffer {

        const key = keys.get(keyId);

        if (!key) {
            throw new Error('Cryptographic key not found');
        }

        return key;
    }

    // Ensures that no configured keys contain identical key material,
    // preventing accidental key reuse across cryptographic operations.
    private validateKeySeparation(): void {

        const keys = [...this.encryptionKeys.values(), ...this.hmacKeys.values()];

        for (let i = 0; i < keys.length; i++) {
            for (let j = i + 1; j < keys.length; j++) {
                const firstKey = keys[i];
                const secondKey = keys[j];

                if (firstKey && secondKey && firstKey.equals(secondKey)) {
                    throw new Error('Cryptographic key reuse detected');
                }
            }
        }
    }
}