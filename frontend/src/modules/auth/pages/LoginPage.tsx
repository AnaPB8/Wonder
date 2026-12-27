import {useState, type FormEvent} from 'react';
import {Link} from 'react-router';

import {useAuth} from '../context/auth-context';
import {useLanguage} from '../../../shared/i18n/language-context';
import {getAuthErrorMessage} from '../utils/auth-errors';
import {type Messages} from '../../../shared/i18n/messages';
import {AuthLayout} from '../components/AuthLayout';

import styles from '../components/AuthForm.module.css';

// Displays the authentication form
export function LoginPage() {

    const {signIn} = useAuth();
    const {messages} = useLanguage();

    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<keyof Messages['errors'] | null>(null);

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();

        if (submitting) {
            return;
        }

        setError(null);
        setSubmitting(true);

        try {
            await signIn({username, password});
        } catch (error) {
            setError(getAuthErrorMessage(error, 'loginFailed'));
        } finally {
            setPassword('');
            setSubmitting(false);
        }
    }

    return (
        <AuthLayout title={messages.login}>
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
                        {submitting ? messages.loggingIn : messages.login}
                    </button>
                </fieldset>

                {error && <p className={styles.error} role="alert">{messages.errors[error]}</p>}
            </form>

            <div className={styles.links}>
                <p><Link to="/register">{messages.register}</Link></p>
                <p><Link to="/resend-verification">{messages.resendVerification}</Link></p>
            </div>
        </AuthLayout>
    );
}