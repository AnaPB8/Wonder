/*
Loads and validates the cryptographic key configuration required
by the local key provider.
*/
import {decodeKey} from './key-management.js';
import {type LocalKeyProviderConfig} from './providers/local-key.provider.js';

// Loads the local cryptographic key configuration
export function loadKeyConfig(env: NodeJS.ProcessEnv): LocalKeyProviderConfig {

    // Active KEK identifier
    const activeEncryptionKeyId = requireEnvVariable(env, 'ACTIVE_KEK_ID');
    // Active HMAC key identifier
    const activeHmacKeyId = requireEnvVariable(env, 'ACTIVE_HMAC_KEY_ID');

    // Collection of KEKs in Base64
    const encryptionKeys = parseKeys(requireEnvVariable(env, 'KEK_KEYS'), 'KEK_KEYS');
    // Collection of HMAC keys in Base64
    const hmacKeys = parseKeys(requireEnvVariable(env, 'HMAC_KEYS'), 'HMAC_KEYS');

    return {
        activeEncryptionKeyId,
        activeHmacKeyId,
        encryptionKeys,
        hmacKeys
    };
}

// Retrieves a required environment variable
function requireEnvVariable(env: NodeJS.ProcessEnv, name: string): string {

    const value = env[name];

    if (value === undefined || value.trim().length === 0) {
        throw new Error(`Missing required environment variable: ${name}`);
    }

    return value;
}

// Parses and decodes a JSON collection of cryptographic keys
function parseKeys(value: string, variableName: string): Map<string, Buffer> {

    let parsed: unknown;

    try {
        parsed = JSON.parse(value);
    } catch {
        throw new Error(`Invalid JSON configuration: ${variableName}`);
    }

    // Ensures that the configuration is a non-empty JSON array
    if (!Array.isArray(parsed) || parsed.length === 0) {
        throw new Error(`Invalid key configuration: ${variableName}`);
    }

    const keys = new Map<string, Buffer>();

    // Validates each entry before adding it to the key collection
    for (const entry of parsed) {

        if (!isValidKeyEntry(entry)) {
            throw new Error(`Invalid key configuration: ${variableName}`);
        }

        const {id, key} = entry;

        // Prevents duplicate key identifiers
        if (keys.has(id)) {
            throw new Error(`Duplicate key identifier in: ${variableName}`);
        }

        // Decodes and validates the cryptographic key
        try {
            keys.set(id, decodeKey(key));
        } catch {
            throw new Error(`Invalid cryptographic key in: ${variableName}`);
        }
    }

    return keys;
}

// Validates the structure of a cryptographic key entry
// If it returns true, entry can be treated as an object with two
// properties (id and key)
function isValidKeyEntry(entry: unknown): entry is {id: string; key: string} {

    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
        return false;
    }

    return Object.keys(entry).length === 2
        && 'id' in entry
        && 'key' in entry
        && typeof entry.id === 'string'
        && entry.id.trim().length > 0
        && typeof entry.key === 'string';
}