/*
Generates the initial cryptographic keys for local development.
Existing key configuration must never be overwritten.
*/

import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';

import {generateEncryptionKey} from '../shared/security/encryption.js';

const outputPath = resolve(process.cwd(), '.env.keys.local');

// Generates and stores independent cryptographic keys
function generateDevelopmentKeys(): void {

    const kek = generateEncryptionKey();
    const hmacKey = generateEncryptionKey();

    try {
        const configuration = [
            '# Local development cryptographic keys',
            'ACTIVE_KEK_ID=kek-1',
            'ACTIVE_HMAC_KEY_ID=hmac-1',
            `KEK_KEYS='${JSON.stringify([{id: 'kek-1', key: kek.toString('base64')}])}'`,
            `HMAC_KEYS='${JSON.stringify([{id: 'hmac-1', key: hmacKey.toString('base64')}])}'`,
            ''
        ].join('\n');

        // Creates the file exclusively, preventing accidental overwriting
        writeFileSync(outputPath, configuration, {
            encoding: 'utf8',
            flag: 'wx', // Creates only if the file does not exists
            mode: 0o600
        });

        console.log('Development cryptographic keys generated successfully.');
    } finally {
        // Best-effort clearing of the original plaintext key buffers
        kek.fill(0);
        hmacKey.fill(0);
    }
}

try {
    generateDevelopmentKeys();
} catch {
    console.error('Unable to generate development keys. Check whether the configuration file already exists or cannot be created.');
    process.exitCode = 1;
}