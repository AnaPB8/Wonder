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

    let parsed: unknown; // we don't know the type

    try {
        parsed = JSON.parse(value);
    } catch {
        throw new Error(`Invalid JSON configuration: ${variableName}`);
    }

    // Ensures that the configuration is a JSON object
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new Error(`Invalid key configuration: ${variableName}`);
    }

    const keys = new Map<string, Buffer>();

    // We go through the properties and values of parsed
    // (the identifier of each key and its Base64 representation)
    for (const [keyId, encodedKey] of Object.entries(parsed)) {

        if (typeof encodedKey !== 'string') {
            throw new Error(`Invalid key configuration: ${variableName}`);
        }

        // Decodes and validates the cryptographic key
        try {
            keys.set(keyId, decodeKey(encodedKey));
        } catch {
            throw new Error(`Invalid cryptographic key in: ${variableName}`);
        }
    }

    return keys;
}