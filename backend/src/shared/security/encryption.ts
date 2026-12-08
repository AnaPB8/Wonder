import {
    createCipheriv,
    createDecipheriv,
    randomBytes
} from 'node:crypto';

// AES-256-GCM encryption configuration
const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32; // 256 bits
const IV_LENGTH = 12;  // 96 bits
const TAG_LENGTH = 16; // 128 bits

// Generates a cryptographically secure random key
export function generateEncryptionKey(): Buffer {
    return randomBytes(KEY_LENGTH);
}

// Encrypts data and authenticates its associated context
export function encrypt(data: Buffer, key: Buffer,
    aad: Buffer): Buffer {

    // Generates a new random IV for each encryption
    const iv = randomBytes(IV_LENGTH);

    // Creates the cipher using the provided key and IV
    const cipher = createCipheriv(ALGORITHM, key, iv, {
        authTagLength: TAG_LENGTH
    });

    // Associates additional authenticated data
    cipher.setAAD(aad);

    // Encrypts the original data
    const encrypted = Buffer.concat([
        cipher.update(data),
        cipher.final()
    ]);

    // Obtains the authentication tag
    const authTag = cipher.getAuthTag();

    // Combines the IV, authentication tag and encrypted data
    return Buffer.concat([iv, authTag, encrypted]);
}

// Decrypts data and verifies its authenticity
export function decrypt(data: Buffer, key: Buffer,
    aad: Buffer): Buffer {

    // Checks that the encrypted data has the required structure
    if (data.length < IV_LENGTH + TAG_LENGTH) {
        throw new Error('Invalid encrypted data');
    }

    // Extracts the IV, authentication tag and encrypted data
    const iv = data.subarray(0, IV_LENGTH);

    const authTag = data.subarray(
        IV_LENGTH,
        IV_LENGTH + TAG_LENGTH
    );

    const encrypted = data.subarray(
        IV_LENGTH + TAG_LENGTH
    );

    // Creates the decipher using the provided key and IV
    const decipher = createDecipheriv(ALGORITHM, key, iv, {
        authTagLength: TAG_LENGTH
    });

    // Provides the original context and authentication tag
    decipher.setAAD(aad);
    decipher.setAuthTag(authTag);

    // Returns the original data only if authentication succeeds
    return Buffer.concat([
        decipher.update(encrypted),
        decipher.final()
    ]);
}