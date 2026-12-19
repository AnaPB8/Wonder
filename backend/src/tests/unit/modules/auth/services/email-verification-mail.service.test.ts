import {describe, it, expect, vi, beforeEach} from 'vitest';

import {EmailVerificationMailService} from '../../../../../modules/auth/services/email-verification-mail.service.js';
import {type EmailProvider} from '../../../../../shared/email/email-provider.js';

// Unit tests for email verification message composition
describe('Email verification mail service', () => {

    const applicationUrl = 'https://wonder.example';
    const email = 'student@example.com';

    // Example token used only for testing
    const token = Buffer.alloc(32, 1).toString('base64url');

    // Simulates email delivery without using an external provider
    const emailProvider = {
        send: vi.fn<EmailProvider['send']>()
    };

    const service = new EmailVerificationMailService(emailProvider, applicationUrl);

    beforeEach(() => {
        emailProvider.send.mockReset();
        emailProvider.send.mockResolvedValue(undefined);
    });

    describe('Message localization', () => {

        const languageCases = [
            {
                locale: 'es',
                subject: 'Wonder - Verifica tu correo electrónico',
                welcome: '¡Bienvenido a Wonder!',
                instructions: 'Para verificar tu correo electrónico, por favor abre el siguiente enlace:',
                confirmation: 'Debes confirmar el registro con la contraseña que elegiste en Wonder.',
                expiration: 'El enlace caducará en 24 horas.',
                warning: 'Si no has solicitado este registro, siéntete libre de ignorar este mensaje.',
                confidentiality: 'No compartas este enlace ni tu contraseña.'
            },
            {
                locale: 'en',
                subject: 'Wonder - Verify your email address',
                welcome: 'Welcome to Wonder!',
                instructions: 'To verify your email address, please open the following link:',
                confirmation: 'You must confirm your registration using the password you chose in Wonder.',
                expiration: 'This link will expire in 24 hours.',
                warning: 'If you did not request this registration, feel free to ignore this message.',
                confidentiality: 'Do not share this link or your password.'
            }
        ] as const;

        it.each(languageCases)('should compose a verification email in $locale', async ({
            locale, subject, welcome, instructions, confirmation, expiration, warning, confidentiality
        }) => {
            await service.sendVerificationEmail(email, token, locale);

            const message = emailProvider.send.mock.lastCall?.[0];

            expect(emailProvider.send).toHaveBeenCalledTimes(1);
            expect(message?.to).toBe(email);
            expect(message?.subject).toBe(subject);
            expect(message?.text).toContain(welcome);
            expect(message?.text).toContain(instructions);
            expect(message?.text).toContain(confirmation);
            expect(message?.text).toContain(expiration);
            expect(message?.text).toContain(warning);
            expect(message?.text).toContain(confidentiality);
        });
    });

    describe('Verification links', () => {

        it('should include the correct verification link', async () => {
            await service.sendVerificationEmail(email, token, 'en');

            const message = emailProvider.send.mock.lastCall?.[0];

            expect(message?.text).toContain(`${applicationUrl}/verify-email#token=${token}`);
        });

        it('should include the token in the URL fragment instead of the query string', async () => {
            await service.sendVerificationEmail(email, token, 'en');

            const message = emailProvider.send.mock.lastCall?.[0];
            const link = message?.text.split('\n\n')[2];

            expect(link).toBeDefined();

            const url = new URL(link ?? '');

            expect(url.pathname).toBe('/verify-email');
            expect(url.search).toBe('');
            expect(new URLSearchParams(url.hash.slice(1)).get('token')).toBe(token);
        });
    });

    describe('Application URL validation', () => {

        const validUrls = [
            {url: 'https://wonder.example', origin: 'https://wonder.example'},
            {url: 'https://wonder.example/', origin: 'https://wonder.example'},
            {url: 'http://localhost:5173', origin: 'http://localhost:5173'},
            {url: 'http://127.0.0.1:5173', origin: 'http://127.0.0.1:5173'},
            {url: 'http://[::1]:5173', origin: 'http://[::1]:5173'}
        ];

        it.each(validUrls)('should accept $url as an application URL', async ({url, origin}) => {
            const configuredService = new EmailVerificationMailService(emailProvider, url);

            await configuredService.sendVerificationEmail(email, token, 'en');

            const message = emailProvider.send.mock.lastCall?.[0];

            expect(message?.text).toContain(`${origin}/verify-email#token=${token}`);
        });

        const invalidUrls = [
            {description: 'a malformed URL', url: 'invalid-url'},
            {description: 'a relative URL', url: '/verify-email'},
            {description: 'an insecure external URL', url: 'http://wonder.example'},
            {description: 'a misleading localhost URL', url: 'http://localhost.example.com'},
            {description: 'an unsupported protocol', url: 'ftp://wonder.example'},
            {description: 'embedded credentials', url: 'https://user:password@wonder.example'},
            {description: 'a custom path', url: 'https://wonder.example/app'},
            {description: 'a query string', url: 'https://wonder.example?example=value'},
            {description: 'a URL fragment', url: 'https://wonder.example#example'}
        ];

        it.each(invalidUrls)('should reject $description', ({url}) => {
            expect(() => new EmailVerificationMailService(emailProvider, url))
                .toThrow(new Error('Invalid application URL'));

            expect(emailProvider.send).not.toHaveBeenCalled();
        });
    });

    describe('Delivery failures', () => {

        it('should propagate email delivery errors', async () => {
            const error = new Error('Unable to deliver email');

            emailProvider.send.mockRejectedValueOnce(error);

            await expect(service.sendVerificationEmail(email, token, 'en'))
                .rejects.toBe(error);

            expect(emailProvider.send).toHaveBeenCalledTimes(1);
        });
    });
});