import {describe, it, expect, vi, beforeEach} from 'vitest';

import {
    SmtpEmailProvider,
    type SmtpEmailProviderConfig
} from '../../../../../shared/email/providers/smtp-email.provider.js';

// Creates mocks before loading the mocked Nodemailer module
const {createTransportMock, sendMailMock} = vi.hoisted(() => ({
    createTransportMock: vi.fn(),
    sendMailMock: vi.fn()
}));

// Prevents real SMTP connections and email delivery
vi.mock('nodemailer', () => ({
    default: {
        createTransport: createTransportMock
    }
}));

// Unit tests for SMTP configuration and email delivery
describe('SMTP email provider', () => {

    // Fictitious SMTP configuration used only for testing
    const config: SmtpEmailProviderConfig = {
        host: 'smtp.example.com',
        port: 587,
        username: 'example-user',
        password: 'example-password',
        sender: 'no-reply@example.com'
    };

    const message = {
        to: 'student@example.com',
        subject: 'Test subject',
        text: 'Example email content'
    };

    beforeEach(() => {
        vi.resetAllMocks();

        createTransportMock.mockReturnValue({sendMail: sendMailMock});
        sendMailMock.mockResolvedValue({});
    });

    describe('SMTP configuration', () => {

        const transportCases = [
            {port: 465, secure: true, requireTLS: false},
            {port: 587, secure: false, requireTLS: true}
        ] as const;

        it.each(transportCases)('should configure secure SMTP on port $port', ({port, secure, requireTLS}) => {
            new SmtpEmailProvider({...config, port});

            expect(createTransportMock).toHaveBeenCalledTimes(1);
            expect(createTransportMock).toHaveBeenCalledWith({
                host: config.host,
                port,
                secure,
                requireTLS,
                auth: {
                    user: config.username,
                    pass: config.password
                },
                disableFileAccess: true,
                disableUrlAccess: true,
                logger: false,
                debug: false,
                connectionTimeout: 10000,
                greetingTimeout: 10000,
                socketTimeout: 20000
            });
        });

        it('should not send emails during initialization', () => {
            new SmtpEmailProvider(config);

            expect(sendMailMock).not.toHaveBeenCalled();
        });
    });

    describe('Email delivery', () => {

        it('should send an email using the configured sender', async () => {
            const provider = new SmtpEmailProvider(config);

            await provider.send(message);

            expect(sendMailMock).toHaveBeenCalledTimes(1);
            expect(sendMailMock).toHaveBeenCalledWith({
                from: config.sender,
                to: {name: '', address: message.to},
                subject: message.subject,
                text: message.text
            });
        });

        it('should reuse the same transporter for multiple emails', async () => {
            const provider = new SmtpEmailProvider(config);

            await provider.send(message);
            await provider.send(message);

            expect(createTransportMock).toHaveBeenCalledTimes(1);
            expect(sendMailMock).toHaveBeenCalledTimes(2);
        });

        it('should handle delivery failures without exposing internal information', async () => {
            const provider = new SmtpEmailProvider(config);

            sendMailMock.mockRejectedValueOnce(new Error('Example sensitive SMTP error'));

            await expect(provider.send(message))
                .rejects.toThrow(new Error('Unable to deliver email'));

            expect(sendMailMock).toHaveBeenCalledTimes(1);
        });
    });
});