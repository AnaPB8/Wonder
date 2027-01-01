import {useState} from 'react';
import {Link, Navigate} from 'react-router';

import {useAuth} from '../context/auth-context';
import {useLanguage} from '../../../shared/i18n/language-context';
import {BrandLogo} from '../../../shared/components/BrandLogo';
import {teacherRoleRequestMessages} from '../../roles/i18n/teacher-role-request.messages';

import styles from './DashboardPage.module.css';
import formStyles from '../components/AuthForm.module.css';

// Displays the authenticated user's temporary dashboard
export function DashboardPage() {

    const {state, signOut} = useAuth();
    const {locale, messages} = useLanguage();

    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState(false);

    async function handleLogout() {
        if (submitting) {
            return;
        }

        setSubmitting(true);
        setError(false);

        try {
            await signOut();
        } catch {
            setError(true);
        } finally {
            setSubmitting(false);
        }
    }

    if (state.status !== 'authenticated') {
        return <Navigate to="/login" replace/>;
    }

    return (
        <main className={styles.layout}>
            <h1 className={styles.logoContainer}>
                <BrandLogo/>
            </h1>

            <section className={styles.content} aria-labelledby="dashboard-title">
                <h2 id="dashboard-title" className={styles.title}>
                    {messages.welcome(state.user.username)}
                </h2>

                <div className={styles.actions}>
                    <Link
                        className={styles.rolesLink}
                        to="/roles/teacher-requests"
                    >
                        {teacherRoleRequestMessages[locale].title}
                    </Link>

                    <button
                        className={formStyles.submit}
                        type="button"
                        disabled={submitting}
                        onClick={handleLogout}
                    >
                        {submitting ? messages.loggingOut : messages.logout}
                    </button>
                </div>

                {error && (
                    <p className={`${styles.error} ${formStyles.error}`} role="alert">
                        {messages.errors.logoutFailed}
                    </p>
                )}
            </section>
        </main>
    );
}