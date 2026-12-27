import {useEffect, useState, type FormEvent} from 'react';
import {Link, useLocation, useNavigate} from 'react-router';

import {verifyEmail} from '../api/auth.api';
import {useLanguage} from '../../../shared/i18n/language-context';
import {type Messages} from '../../../shared/i18n/messages';
import {getAuthErrorMessage} from '../utils/auth-errors';
import {AuthLayout} from '../components/AuthLayout';

import styles from '../components/AuthForm.module.css';

// Extracts a single verification token from the URL fragment
function getVerificationToken(hash: string): string | null {

    const parameters = new URLSearchParams(hash.slice(1));
    const tokens = parameters.getAll('token');
    const [token] = tokens;

    if (tokens.length !== 1 || token === undefined || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
        return null;
    }

    return token;
}

// Keeps the verification request in memory after removing URL parameters
export function VerifyEmailPage() {

    const location = useLocation();
    const navigate = useNavigate();

    const [request, setRequest] = useState(() => ({
        key: location.key,
        token: getVerificationToken(location.hash)
    }));

    // Resets the verification form if a different link is opened on this route
    if ((location.hash || location.search) && location.key !== request.key) {
        setRequest({key: location.key, token: getVerificationToken(location.hash)});
    }

    // Removes verification parameters from the current browser history entry
    useEffect(() => {
        if (location.hash || location.search) {
            void navigate('/verify-email', {replace: true});
        }
    }, [location.hash, location.search, navigate]);

    return (
        <VerificationForm
            key={request.key}
            token={request.token}
            onVerified={() => setRequest(current => current.key === request.key
                ? {...current, token: null} : current)}
        />
    );
}

// Displays the email verification confirmation form
function VerificationForm({token: initialToken, onVerified}: {
    readonly token: string | null;
    readonly onVerified: () => void;
}) {

    const {messages} = useLanguage();
    const [token, setToken] = useState(initialToken);
    const [password, setPassword] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [verified, setVerified] = useState(false);
    const [error, setError] = useState<keyof Messages['errors'] | null>(null);

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();

        if (token === null || submitting) {
            return;
        }

        setError(null);
        setSubmitting(true);

        try {
            await verifyEmail({token, password});
            setVerified(true);
            setToken(null);
            onVerified();
        } catch (error) {
            setError(getAuthErrorMessage(error, 'verificationFailed'));
        } finally {
            setPassword('');
            setSubmitting(false);
        }
    }

    if (verified) {
        return (
            <AuthLayout title={messages.verified}>
                <p className={styles.success}>{messages.activeAccount}</p>

                <div className={styles.links}>
                    <Link to="/login">{messages.login}</Link>
                </div>
            </AuthLayout>
        );
    }

    if (token === null) {
        return (
            <AuthLayout title={messages.invalidLink}>
                <p className={styles.error}>{messages.reopenLink}</p>

                <div className={styles.links}>
                    <Link to="/resend-verification">{messages.requestLink}</Link>
                </div>
            </AuthLayout>
        );
    }

    return (
        <AuthLayout title={messages.verifyEmail}>
            <form className={styles.form} onSubmit={handleSubmit}>
                <fieldset className={styles.fields} disabled={submitting}>
                    <div className={styles.field}>
                        <label htmlFor="password">{messages.accountPassword}</label>
                        <input
                            id="password"
                            name="password"
                            type="password"
                            autoComplete="current-password"
                            value={password}
                            onChange={event => setPassword(event.target.value)}
                            required
                        />
                    </div>

                    <button className={styles.submit} type="submit">
                        {submitting ? messages.verifying : messages.verify}
                    </button>
                </fieldset>

                {error && <p className={styles.error} role="alert">{messages.errors[error]}</p>}
            </form>

            <div className={styles.links}>
                <p><Link to="/resend-verification">{messages.requestLink}</Link></p>
            </div>
        </AuthLayout>
    );
}