import {useState} from 'react';
import {Navigate} from 'react-router';

import {useAuth} from '../context/auth-context';
import {useLanguage} from '../../../shared/i18n/language-context';

// Displays the authenticated user's temporary dashboard
export function DashboardPage() {

    const {state, signOut} = useAuth();
    const {messages} = useLanguage();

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
        <main>
            <h1>Wonder</h1>
            <h2>{messages.welcome(state.user.username)}</h2>

            <button type="button" disabled={submitting} onClick={handleLogout}>
                {submitting ? messages.loggingOut : messages.logout}
            </button>

            {error && <p role="alert">{messages.errors.logoutFailed}</p>}
        </main>
    );
}