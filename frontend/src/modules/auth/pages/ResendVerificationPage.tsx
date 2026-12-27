import {useState, type FormEvent} from 'react';
import {Link} from 'react-router';

import {resendVerificationEmail} from '../api/auth.api';
import {useLanguage} from '../../../shared/i18n/language-context';
import {type Messages} from '../../../shared/i18n/messages';
import {getAuthErrorMessage} from '../utils/auth-errors';

// Displays the email verification resend form
export function ResendVerificationPage() {

    const {messages} = useLanguage();

    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [requested, setRequested] = useState(false);
    const [error, setError] = useState<keyof Messages['errors'] | null>(null);

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();

        if (submitting) {
            return;
        }

        setError(null);
        setSubmitting(true);

        try {
            await resendVerificationEmail({username, password});
            setRequested(true);
        } catch (error) {
            setError(getAuthErrorMessage(error, 'resendFailed'));
        } finally {
            setPassword('');
            setSubmitting(false);
        }
    }

    // Displays a generic response without disclosing account information
    if (requested) {
        return (
            <main>
                <h1>Wonder</h1>
                <h2>{messages.resendReceived}</h2>
                <p>{messages.resendMessage}</p>
                <Link to="/login">{messages.returnToLogin}</Link>
            </main>
        );
    }

    return (
        <main>
            <h1>Wonder</h1>
            <h2>{messages.resendVerification}</h2>

            <form onSubmit={handleSubmit}>
                <fieldset disabled={submitting}>
                    <div>
                        <label htmlFor="username">{messages.username}</label>
                        <input
                            id="username"
                            name="username"
                            type="text"
                            autoComplete="username"
                            value={username}
                            onChange={event => setUsername(event.target.value)}
                            required
                        />
                    </div>

                    <div>
                        <label htmlFor="password">{messages.password}</label>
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

                    <button type="submit">
                        {submitting ? messages.resending : messages.resendEmail}
                    </button>
                </fieldset>

                {error && <p role="alert">{messages.errors[error]}</p>}
            </form>

            <p><Link to="/login">{messages.returnToLogin}</Link></p>
        </main>
    );
}