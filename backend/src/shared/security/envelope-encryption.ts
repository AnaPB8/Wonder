/*
Coordinates the envelope encryption process.
Generates user-specific DEKs, delegates their wrapping and unwrapping
to the key provider, and encrypts and decrypts personal data.
*/
import {generateEncryptionKey, encrypt, decrypt} from './encryption.js';

import {validateKey, type WrappedKey, type EncryptionKeyProvider
    } from './key-management.js';

// Coordinates envelope encryption operations
export class EnvelopeEncryption {

    constructor(
        private readonly keyProvider: EncryptionKeyProvider
    ) {}

    // Generates and wraps a new data encryption key for a user
    // To be used when registering a new user
    async createUserKey(userId: string): Promise<WrappedKey> {

        // Creates the authenticated context for the user's DEK
        const aad = this.createKeyContext(userId);

        // Generates a new DEK
        const dataKey = generateEncryptionKey();

        try {
            // Wraps the DEK using the active KEK
            return await this.keyProvider.wrapKey(dataKey, aad);
        } finally {
            // Clears the plaintext key from the buffer
            dataKey.fill(0);
        }
    }

    // Encrypts a user field using the corresponding DEK
    async encryptField(userId: string, field: string, data: Buffer,
        wrappedKey: WrappedKey): Promise<Buffer> {

        const keyContext = this.createKeyContext(userId);
        const fieldContext = this.createFieldContext(userId, field);

        // Retrieves the DEK by unwrapping it with the KEK
        const dataKey = await this.keyProvider.unwrapKey(wrappedKey,
            keyContext);

        try {
            validateKey(dataKey);
            // Encrypts the data
            return encrypt(data, dataKey, fieldContext);
        } finally {
            dataKey.fill(0);
        }
    }

    // Decrypts a user field using the corresponding DEK
    async decryptField(userId: string, field: string, encryptedData: Buffer,
        wrappedKey: WrappedKey): Promise<Buffer> {

        const keyContext = this.createKeyContext(userId);
        const fieldContext = this.createFieldContext(userId, field);

        // Retrieves the DEK by unwrapping it with the KEK
        const dataKey = await this.keyProvider.unwrapKey(wrappedKey,
            keyContext);

        try {
            validateKey(dataKey);
            // Decrypts the data
            return decrypt(encryptedData, dataKey, fieldContext);
        } finally {
            dataKey.fill(0);
        }
    }

    // Creates the authenticated context for a user's DEK
    private createKeyContext(userId: string): Buffer {

        this.validateContextValue(userId);

        return Buffer.from(
            JSON.stringify(['wonder:user-key:v1', userId]),
            'utf8'
        );
    }

    // Creates the authenticated context for a user's field
    private createFieldContext(userId: string, field: string): Buffer {

        this.validateContextValue(userId);
        this.validateContextValue(field);

        return Buffer.from(
            JSON.stringify(['wonder:user-field:v1', userId, field]),
            'utf8'
        );
    }

    // Rejects empty or whitespace-only context identifiers
    private validateContextValue(value: string): void {
        if (value.trim().length === 0) {
            throw new Error('Invalid encryption context');
        }
    }
}