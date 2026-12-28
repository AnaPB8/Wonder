/*
Loads and validates the email delivery configuration
required by the application.
*/

import {type SmtpEmailProviderConfig} from './providers/smtp-email.provider.js';

export interface EmailConfig {
    readonly smtp: SmtpEmailProviderConfig;
    readonly applicationUrl: string;
}

// Loads the email delivery configuration
export function loadEmailConfig(env: NodeJS.ProcessEnv): EmailConfig {

    const port = requireEnvVariable(env, 'SMTP_PORT');

    // Only allows the supported SMTP ports
    if (port !== '465' && port !== '587') {
        throw new Error('Invalid SMTP port');
    }

    return {
        smtp: {
            host: requireEnvVariable(env, 'SMTP_HOST').trim(),
            port: port === '465' ? 465 : 587,
            username: requireEnvVariable(env, 'SMTP_USERNAME'),
            password: requireEnvVariable(env, 'SMTP_PASSWORD'),
            sender: requireEnvVariable(env, 'SMTP_FROM').trim()
        },
        applicationUrl: requireEnvVariable(env, 'APPLICATION_URL').trim()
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