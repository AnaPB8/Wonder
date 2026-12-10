import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {parse} from 'dotenv';

import app from './app.js';
import {createLocalSecurityServices} from './shared/security/security-services.js';

const PORT = 3000;

// Initializes the backend before accepting requests
function startServer(): void {

    // Prevents the local key provider from being used in production
    if (process.env.NODE_ENV === 'production' || !process.argv.includes('--local-keys')) {
        throw new Error('Local development key provider is not permitted');
    }

    const keyFilePath = resolve(process.cwd(), '.env.keys.local');

    // Loads the cryptographic configuration without modifying process.env
    const keyEnvironment = parse(readFileSync(keyFilePath, 'utf8'));

    const runtime = {
        app,
        security: createLocalSecurityServices(keyEnvironment)
    };

    runtime.app.listen(PORT, () => {
        console.log(`Wonder API running on port ${PORT}`);
    });
}

try {
    startServer();
} catch {
    // Prevents sensitive configuration details from being exposed
    console.error('Unable to initialize the Wonder API.');
    process.exitCode = 1;
}
