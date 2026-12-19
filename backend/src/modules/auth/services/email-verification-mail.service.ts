import {type EmailProvider} from '../../../shared/email/email-provider.js';

// Composes and sends email verification messages
export class EmailVerificationMailService {

    private readonly applicationOrigin: string;

    constructor(private readonly emailProvider: EmailProvider, applicationUrl: string) {

        let url: URL;

        try {
            url = new URL(applicationUrl);
        } catch {
            throw new Error('Invalid application URL');
        }

        // Allows HTTP only for loopback origins
        const localHttp = url.protocol === 'http:'
            && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);

        // Ensures that verification links use a valid application origin
        if ((!localHttp && url.protocol !== 'https:')
            || url.username
            || url.password
            || url.pathname !== '/'
            || url.search
            || url.hash) {
            throw new Error('Invalid application URL');
        }

        this.applicationOrigin = url.origin;
    }

    // Sends a verification link in the user's preferred language
    async sendVerificationEmail(email: string, token: string, locale: 'es' | 'en'): Promise<void> {

        const verificationUrl = new URL('/verify-email', this.applicationOrigin);

        // Uses a URL fragment to avoid sending the token in the initial HTTP request
        verificationUrl.hash = new URLSearchParams({token}).toString();

        const subject = locale === 'es'
            ? 'Wonder - Verifica tu correo electrónico'
            : 'Wonder - Verify your email address';

        const text = locale === 'es'
            ? [
                '¡Bienvenido a Wonder!',
                'Para verificar tu correo electrónico, por favor abre el siguiente enlace:',
                verificationUrl.toString(),
                'Debes confirmar el registro con la contraseña que elegiste en Wonder.',
                'El enlace caducará en 24 horas.',
                'Si no has solicitado este registro, siéntete libre de ignorar este mensaje.',
                'No compartas este enlace ni tu contraseña.'
            ].join('\n\n')
            : [
                'Welcome to Wonder!',
                'To verify your email address, please open the following link:',
                verificationUrl.toString(),
                'You must confirm your registration using the password you chose in Wonder.',
                'This link will expire in 24 hours.',
                'If you did not request this registration, feel free to ignore this message.',
                'Do not share this link or your password.'
            ].join('\n\n');

        await this.emailProvider.send({to: email, subject, text});
    }
}