import {useState, type FormEvent} from 'react';

import {ApiError} from '../../../shared/api/api-client';
import {useAuth} from '../context/auth-context';

// Displays the login form
export function LoginPage() {

    const {signIn} = useAuth();

    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [errorMessage, setErrorMessage] = useState('');
    const [submitting, setSubmitting] = useState(false);

    // Submits the supplied credentials to the authentication API
    async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {

        event.preventDefault();

        if (submitting) {
            return;
        }

        setErrorMessage('');
        setSubmitting(true);

        try {
            await signIn({username, password});
        } catch (error) {
            setErrorMessage(getLoginErrorMessage(error));
        } finally {
            setPassword('');
            setSubmitting(false);
        }
    }

    return (
        <main className="auth-page">

            <h1>Wonder</h1>
            <h2>Iniciar sesión</h2>

            <form className="auth-form" onSubmit={handleSubmit}>

                <label htmlFor="username">Nombre de usuario</label>

                <input
                    id="username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={event => setUsername(event.target.value)}
                    required
                    disabled={submitting}
                />

                <label htmlFor="password">Contraseña</label>

                <input
                    id="password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={event => setPassword(event.target.value)}
                    required
                    disabled={submitting}
                />

                {errorMessage && (
                    <p role="alert">{errorMessage}</p>
                )}

                <button type="submit" disabled={submitting}>
                    {submitting ? 'Iniciando sesión...' : 'Iniciar sesión'}
                </button>

            </form>

        </main>
    );
}

// Converts authentication error codes into user-facing messages
function getLoginErrorMessage(error: unknown): string {

    if (error instanceof ApiError) {
        switch (error.code) {
            case 'INVALID_CREDENTIALS':
                return 'El usuario o la contraseña no son correctos.';

            case 'INVALID_LOGIN_INPUT':
                return 'Revisa los datos introducidos.';

            case 'EMAIL_VERIFICATION_REQUIRED':
                return 'Debes verificar tu correo electrónico.';

            case 'TOO_MANY_REQUESTS':
                return 'Demasiados intentos. Inténtalo más tarde.';
        }
    }

    return 'No se ha podido iniciar sesión. Inténtalo de nuevo.';
}