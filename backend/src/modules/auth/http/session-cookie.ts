import {type CookieOptions, type Request, type Response} from 'express';
import {parseCookie} from 'cookie';

// Manages the authentication session cookie
export class SessionCookie {

    private readonly name: string;
    private readonly options: CookieOptions;

    constructor(applicationUrl: string, allowInsecureLocalHttp = false) {

        let url: URL;

        try {
            url = new URL(applicationUrl);
        } catch {
            throw new Error('Invalid application URL');
        }

        // Allows HTTP only for explicitly authorized local development
        const localHttp = allowInsecureLocalHttp
            && url.protocol === 'http:'
            && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);

        if ((!localHttp && url.protocol !== 'https:')
            || url.username
            || url.password
            || url.pathname !== '/'
            || url.search
            || url.hash) {
            throw new Error('Invalid application URL');
        }

        const secure = url.protocol === 'https:';

        // Uses a host-prefixed cookie when HTTPS is available
        this.name = secure ? '__Host-wonder_session' : 'wonder_session';

        this.options = {
            httpOnly: true,
            secure,
            sameSite: 'lax',
            path: '/'
        };
    }

    // Stores the session token in an HttpOnly cookie
    set(res: Response, token: string, expiresAt: Date): void {
        res.cookie(this.name, token, {
            ...this.options,
            expires: expiresAt
        });
    }

    // Retrieves the session token from the incoming cookie header
    read(req: Request): string | null {
        return parseCookie(req.get('Cookie') ?? '')[this.name] ?? null;
    }

    // Removes the session cookie using its original options
    clear(res: Response): void {
        res.clearCookie(this.name, this.options);
    }
}