import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {parse} from 'dotenv';

import {createApp} from './app.js';
import {createPrismaClient} from './shared/database/prisma-client.js';
import {createLocalSecurityServices} from './shared/security/security-services.js';
import {loadEmailConfig} from './shared/email/email-config.js';
import {SmtpEmailProvider} from './shared/email/providers/smtp-email.provider.js';
import {RegistrationService} from './modules/auth/services/registration.service.js';
import {EmailVerificationMailService} from './modules/auth/services/email-verification-mail.service.js';
import {EmailVerificationService} from './modules/auth/services/email-verification.service.js';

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
    const security = createLocalSecurityServices(keyEnvironment);

    // Loads the application configuration without modifying process.env
    const envFilePath = resolve(process.cwd(), '.env');
    const environment = parse(readFileSync(envFilePath, 'utf8'));

    // Initializes the email delivery infrastructure
    const emailConfig = loadEmailConfig(environment);
    const emailProvider = new SmtpEmailProvider(emailConfig.smtp);
    const verificationMail = new EmailVerificationMailService(
        emailProvider, emailConfig.applicationUrl
    );

    const prisma = createPrismaClient(environment);

    // Creates and injects the application dependencies
    const registrationService = new RegistrationService(prisma, security, verificationMail);
    const emailVerificationService = new EmailVerificationService(prisma);
    const app = createApp(registrationService, emailVerificationService);

    app.listen(PORT, '127.0.0.1', () => {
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