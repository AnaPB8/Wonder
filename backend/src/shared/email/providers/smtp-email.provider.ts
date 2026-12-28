import nodemailer from 'nodemailer';

import {type EmailProvider, type EmailMessage} from '../email-provider.js';

// Configuration required by the SMTP email provider
export interface SmtpEmailProviderConfig {
    readonly host: string;
    readonly port: 465 | 587;
    readonly username: string;
    readonly password: string;
    readonly sender: string;
}

// Implements email delivery using Nodemailer and SMTP
export class SmtpEmailProvider implements EmailProvider {

    private readonly transporter;
    private readonly sender: string;

    constructor(config: SmtpEmailProviderConfig) {

        this.sender = config.sender;

        this.transporter = nodemailer.createTransport({
            host: config.host,
            port: config.port,

            // Uses implicit TLS on port 465 or mandatory STARTTLS on port 587
            secure: config.port === 465,
            requireTLS: config.port === 587,

            auth: {
                user: config.username,
                pass: config.password
            },

            // Prevents access to local files and remote URLs
            disableFileAccess: true,
            disableUrlAccess: true,

            // Disables Nodemailer logging and debugging
            logger: false,
            debug: false,

            connectionTimeout: 10000,
            greetingTimeout: 10000,
            socketTimeout: 20000
        });
    }

    // Sends an email using the configured SMTP transport
    async send(message: EmailMessage): Promise<void> {

        try {
            await this.transporter.sendMail({
                from: this.sender,
                to: {name: '', address: message.to},
                subject: message.subject,
                text: message.text
            });
        } catch {
            // Prevents sensitive transport details from being exposed
            throw new Error('Unable to deliver email');
        }
    }
}