/*
Initializes the cryptographic services used by the application.
*/

import {loadKeyConfig} from './key-config.js';
import {LocalKeyProvider} from './providers/local-key.provider.js';
import {EnvelopeEncryption} from './envelope-encryption.js';
import {BlindIndex} from './blind-index.js';

// Defines the cryptographic services available to application modules
export interface SecurityServices {
    readonly envelopeEncryption: EnvelopeEncryption;
    readonly blindIndex: BlindIndex;
}

// Creates cryptographic services using the local development key provider
export function createLocalSecurityServices(env: NodeJS.ProcessEnv): SecurityServices {

    const config = loadKeyConfig(env);

    try {
        const keyProvider = new LocalKeyProvider(config);

        return {
            envelopeEncryption: new EnvelopeEncryption(keyProvider),
            blindIndex: new BlindIndex(keyProvider)
        };
    } finally {
        // Clears the original key buffers after the provider creates defensive copies
        for (const key of config.encryptionKeys.values()) {
            key.fill(0);
        }

        for (const key of config.hmacKeys.values()) {
            key.fill(0);
        }
    }
}