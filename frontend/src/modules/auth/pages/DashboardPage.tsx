import {useState} from 'react';

import {useAuth} from '../context/auth-context';

// Displays a temporary authenticated area
export function DashboardPage() {

    const {state, signOut} = useAuth();

    const [submitting, setSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');

    if (state.status !== 'authenticated') {
        return null;
    }

    // Terminates the current authentication session
    async function handleLogout(): Promise<void> {

        if (submitting) {
            return;
        }

        setSubmitting(true);
        setErrorMessage('');

        try {
            await signOut();
        } catch {
            setErrorMessage('No se ha podido cerrar la sesión.');
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <main>

            <h1>Wonder</h1>

            <h2>Bienvenido, {state.user.username}</h2>

            {errorMessage && (
                <p role="alert">{errorMessage}</p>
            )}

            <button
                type="button"
                onClick={handleLogout}
                disabled={submitting}
            >
                {submitting ? 'Cerrando sesión...' : 'Cerrar sesión'}
            </button>

        </main>
    );
}