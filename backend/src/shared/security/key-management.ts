/*
Interfaces that define the operations required to be implemented by a
key provider, independently of the underlying implementation.
Also contains auxiliary functions to validate and decode cryptographic keys.
*/

// Cryptographic key configuration
const KEY_LENGTH = 32; // 256 bits

// Represents an encrypted DEK and the identifier of its wrapping key
export interface WrappedKey {
    readonly keyId: string;
    readonly encryptedKey: Buffer;
}

// Represents a blind index and the identifier of the HMAC key used to generate it
export interface GeneratedBlindIndex {
    readonly keyId: string;
    readonly index: Buffer;
}

// Defines the operations required to manage encryption keys that
// need to be implemented by a key provider
export interface EncryptionKeyProvider {

    // Wraps a DEK using the active KEK.
    // Must not retain the plaintext DEK after the operation completes.
    wrapKey(dataKey: Buffer, aad: Buffer): Promise<WrappedKey>;

    // Unwraps a DEK using the corresponding KEK.
    // Must return a new buffer; the caller clears it after use.
    unwrapKey(wrappedKey: WrappedKey, aad: Buffer): Promise<Buffer>;
}

// Defines the operations required to generate blind indexes
// that need to be implemented by any HMAC provider
export interface BlindIndexKeyProvider {

    // Calculates an HMAC using the specified key or the active key
    // Returns the blind index and the identifier of the selected key
    calculateHmac(keyId: string | undefined, data: Buffer): Promise<GeneratedBlindIndex>;
}

// Validates the length of a cryptographic key
export function validateKey(key: Buffer): void {
    if (key.length !== KEY_LENGTH) {
        throw new Error('Invalid cryptographic key length');
    }
}

// Decodes and validates a Base64-encoded cryptographic key
// and returns it as a Buffer
export function decodeKey(encodedKey: string): Buffer {

    const key = Buffer.from(encodedKey, 'base64');

    validateKey(key);

    // Ensures that the Base64 representation is canonical
    if (key.toString('base64') !== encodedKey) {
        throw new Error('Invalid Base64 key encoding');
    }

    return key;
}