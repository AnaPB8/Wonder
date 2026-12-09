/*
Provides basic authenticated encryption and decryption operations
using AES-256-GCM
*/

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

// Encrypted data format configuration
const FORMAT_VERSION = 1;
const VERSION_LENGTH = 1;
const HEADER_LENGTH = VERSION_LENGTH + IV_LENGTH + TAG_LENGTH;

// Validates the encryption key length
function validateKey(key: Buffer): void {
    if (key.length !== KEY_LENGTH) {
        throw new Error('Invalid encryption key length');
    }
}

// Generates a cryptographically secure random key
export function generateEncryptionKey(): Buffer {
    return randomBytes(KEY_LENGTH);
}

// Encrypts data and authenticates its associated context
export function encrypt(
    data: Buffer,
    key: Buffer,
    aad: Buffer
): Buffer {

    validateKey(key);

    // Identifies the encrypted data format
    const version = Buffer.from([FORMAT_VERSION]);

    // Generates a new random IV for each encryption
    const iv = randomBytes(IV_LENGTH);

    // Creates the cipher using the provided key and IV
    const cipher = createCipheriv(ALGORITHM, key, iv, {
        authTagLength: TAG_LENGTH
    });

    // Authenticates both the format version and the context
    cipher.setAAD(Buffer.concat([version, aad]));

    // Encrypts the original data
    const encrypted = Buffer.concat([
        cipher.update(data),
        cipher.final()
    ]);

    // Obtains the authentication tag
    const authTag = cipher.getAuthTag();

    // Combines the version, IV, tag and encrypted data
    return Buffer.concat([version, iv, authTag, encrypted]);
}

// Decrypts data and verifies its authenticity
export function decrypt(
    data: Buffer,
    key: Buffer,
    aad: Buffer
): Buffer {

    validateKey(key);

    // Checks that the encrypted data has the required structure
    if (data.length < HEADER_LENGTH) {
        throw new Error('Invalid encrypted data');
    }

    // Checks the encrypted data format version
    if (data.readUInt8(0) !== FORMAT_VERSION) {
        throw new Error('Unsupported encryption format version');
    }

    // Extracts the version, IV, authentication tag and ciphertext
    const version = data.subarray(0, VERSION_LENGTH);

    const iv = data.subarray(
        VERSION_LENGTH,
        VERSION_LENGTH + IV_LENGTH
    );

    const authTag = data.subarray(
        VERSION_LENGTH + IV_LENGTH,
        HEADER_LENGTH
    );

    const encrypted = data.subarray(HEADER_LENGTH);

    // Creates the decipher using the provided key and IV
    const decipher = createDecipheriv(ALGORITHM, key, iv, {
        authTagLength: TAG_LENGTH
    });

    // Provides the original context, version and authentication tag
    decipher.setAAD(Buffer.concat([version, aad]));
    decipher.setAuthTag(authTag);

    // Returns the original data only if authentication succeeds
    return Buffer.concat([
        decipher.update(encrypted),
        decipher.final()
    ]);
}