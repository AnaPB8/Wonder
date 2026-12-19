import {describe, it, expect, beforeEach} from 'vitest';

import {loadEmailConfig} from '../../../../shared/email/email-config.js';

// Unit tests for email delivery configuration loading and validation
describe('Email configuration', () => {

    let env: NodeJS.ProcessEnv;

    const requiredVariables = [
        'SMTP_HOST',
        'SMTP_PORT',
        'SMTP_USERNAME',
        'SMTP_PASSWORD',
        'SMTP_FROM',
        'APPLICATION_URL'
    ];

    // Creates an independent configuration using fictitious credentials
    beforeEach(() => {
        env = {
            SMTP_HOST: 'smtp.example.com',
            SMTP_PORT: '587',
            SMTP_USERNAME: 'example-user',
            SMTP_PASSWORD: 'example-password',
            SMTP_FROM: 'wonder@example.com',
            APPLICATION_URL: 'http://localhost:5173'
        };
    });

    describe('Configuration loading', () => {

        it.each([465, 587] as const)('should load the configuration using port %i', port => {
            env.SMTP_PORT = port.toString();

            expect(loadEmailConfig(env)).toEqual({
                smtp: {
                    host: env.SMTP_HOST,
                    port,
                    username: env.SMTP_USERNAME,
                    password: env.SMTP_PASSWORD,
                    sender: env.SMTP_FROM
                },
                applicationUrl: env.APPLICATION_URL
            });
        });

        it('should ignore unrelated environment variables', () => {
            const expectedConfig = loadEmailConfig(env);

            env.UNRELATED_VARIABLE = 'unrelated-value';

            expect(loadEmailConfig(env)).toEqual(expectedConfig);
        });

        it('should not modify the supplied environment variables', () => {
            const originalEnv = {...env};

            loadEmailConfig(env);

            expect(env).toEqual(originalEnv);
        });

        it('should remove surrounding whitespace from configuration addresses', () => {
            env.SMTP_HOST = '  smtp.example.com  ';
            env.SMTP_FROM = '  wonder@example.com  ';
            env.APPLICATION_URL = '  http://localhost:5173  ';

            const config = loadEmailConfig(env);

            expect(config.smtp.host).toBe('smtp.example.com');
            expect(config.smtp.sender).toBe('wonder@example.com');
            expect(config.applicationUrl).toBe('http://localhost:5173');
        });

        // Credentials must not be modified during configuration loading
        it('should preserve the original SMTP credentials', () => {
            env.SMTP_USERNAME = ' example-user ';
            env.SMTP_PASSWORD = ' example-password ';

            const config = loadEmailConfig(env);

            expect(config.smtp.username).toBe(env.SMTP_USERNAME);
            expect(config.smtp.password).toBe(env.SMTP_PASSWORD);
        });
    });

    describe('Required environment variables', () => {

        const invalidValues = [
            {description: 'missing', value: undefined},
            {description: 'empty', value: ''},
            {description: 'whitespace-only', value: '   '}
        ];

        describe.each(requiredVariables)('%s', variableName => {

            it.each(invalidValues)('should reject a $description variable', ({value}) => {
                if (value === undefined) {
                    delete env[variableName];
                } else {
                    env[variableName] = value;
                }

                expect(() => loadEmailConfig(env))
                    .toThrow(new Error(`Missing required environment variable: ${variableName}`));
            });
        });
    });

    describe('SMTP port validation', () => {

        const invalidPorts = [
            '0',
            '25',
            '2525',
            '65536',
            'invalid',
            '587.0',
            '0587',
            ' 587 '
        ];

        it.each(invalidPorts)('should reject the unsupported SMTP port "%s"', port => {
            env.SMTP_PORT = port;

            expect(() => loadEmailConfig(env))
                .toThrow(new Error('Invalid SMTP port'));
        });
    });

    describe('Error confidentiality', () => {

        it('should not expose configuration values in validation errors', () => {
            env.SMTP_PORT = 'example-sensitive-value';

            expect(() => loadEmailConfig(env))
                .toThrow(new Error('Invalid SMTP port'));
        });
    });
});