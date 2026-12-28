import {useState, type FormEvent} from 'react';
import {Link} from 'react-router';

import {resendVerificationEmail} from '../api/auth.api';
import {useLanguage} from '../../../shared/i18n/language-context';
import {type Messages} from '../../../shared/i18n/messages';
import {getAuthErrorMessage} from '../utils/auth-errors';
import {AuthLayout} from '../components/AuthLayout';

import styles from '../components/AuthForm.module.css';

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
            <AuthLayout title={messages.resendReceived}>
                <p className={styles.notice}>{messages.resendMessage}</p>

                <div className={styles.links}>
                    <Link to="/login">{messages.returnToLogin}</Link>
                </div>
            </AuthLayout>
        );
    }

    return (
        <AuthLayout title={messages.resendVerification}>
            <form className={styles.form} onSubmit={handleSubmit}>
                <fieldset className={styles.fields} disabled={submitting}>
                    <div className={styles.field}>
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

                    <div className={styles.field}>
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

                    <button className={styles.submit} type="submit">
                        {submitting ? messages.resending : messages.resendEmail}
                    </button>
                </fieldset>

                {error && <p className={styles.error} role="alert">{messages.errors[error]}</p>}
            </form>

            <div className={styles.links}>
                <p><Link to="/login">{messages.returnToLogin}</Link></p>
            </div>
        </AuthLayout>
    );
}