import {useEffect, useState, type FormEvent} from 'react';
import {Link} from 'react-router';

import {
    getRegistrationInstitutions,
    register,
    type RegistrationInstitution,
    type RegistrationInput
} from '../api/auth.api';
import {useLanguage} from '../../../shared/i18n/language-context';
import {type Locale, type Messages} from '../../../shared/i18n/messages';
import {getAuthErrorMessage} from '../utils/auth-errors';

type RegistrationError = keyof Messages['errors'] | 'passwordMismatch' | 'invalidPasswordLength';

// Displays the public student registration form
export function RegisterPage() {

    const {locale, messages} = useLanguage();

    const [institutions, setInstitutions] = useState<RegistrationInstitution[] | null>(null);
    const [institutionError, setInstitutionError] = useState(false);
    const [loadAttempt, setLoadAttempt] = useState(0);

    const [accountLocale, setAccountLocale] = useState<Locale | null>(null);
    const [password, setPassword] = useState('');
    const [passwordConfirmation, setPasswordConfirmation] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [registered, setRegistered] = useState(false);
    const [error, setError] = useState<RegistrationError | null>(null);

    // Retrieves the institutions available for registration
    useEffect(() => {
        let active = true;

        getRegistrationInstitutions()
            .then(institutions => {
                if (active) {
                    setInstitutions(institutions);
                }
            })
            .catch(() => {
                if (active) {
                    setInstitutionError(true);
                }
            });

        return () => {
            active = false;
        };
    }, [loadAttempt]);

    // Retries a failed institution request
    function retryInstitutions() {
        setInstitutionError(false);
        setInstitutions(null);
        setLoadAttempt(attempt => attempt + 1);
    }

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();

        if (submitting) {
            return;
        }

        setError(null);

        // Confirms that both passwords match before submitting the request
        if (password !== passwordConfirmation) {
            setError('passwordMismatch');
            return;
        }

        // Applies the password length policy using Unicode code points
        const passwordLength = Array.from(password.normalize('NFC')).length;

        if (passwordLength < 15 || passwordLength > 128) {
            setError('invalidPasswordLength');
            return;
        }

        const formData = new FormData(event.currentTarget);
        const academicIdentifier = String(formData.get('academicIdentifier') ?? '').trim();

        const input: RegistrationInput = {
            username: String(formData.get('username') ?? ''),
            email: String(formData.get('email') ?? ''),
            password,
            institutionId: String(formData.get('institutionId') ?? ''),
            locale: accountLocale ?? locale,
            ...(academicIdentifier ? {academicIdentifier} : {})
        };

        setSubmitting(true);

        try {
            await register(input);
            setRegistered(true);
        } catch (error) {
            setError(getAuthErrorMessage(error, 'registrationFailed'));
        } finally {
            setPassword('');
            setPasswordConfirmation('');
            setSubmitting(false);
        }
    }

    // Displays a generic response without disclosing account existence
    if (registered) {
        return (
            <main>
                <h1>Wonder</h1>
                <h2>{messages.registrationReceived}</h2>
                <p>{messages.registrationMessage}</p>
                <p><Link to="/login">{messages.returnToLogin}</Link></p>
                <p><Link to="/resend-verification">{messages.resendEmail}</Link></p>
            </main>
        );
    }

    const errorMessage = error === 'passwordMismatch' || error === 'invalidPasswordLength'
        ? messages[error]
        : error !== null ? messages.errors[error] : null;

    return (
        <main>
            <h1>Wonder</h1>
            <h2>{messages.register}</h2>

            {institutionError ? (
                <>
                    <p role="alert">{messages.institutionsError}</p>
                    <button type="button" onClick={retryInstitutions}>
                        {messages.retry}
                    </button>
                </>
            ) : institutions === null ? (
                <p role="status">{messages.loadingInstitutions}</p>
            ) : institutions.length === 0 ? (
                <p>{messages.noInstitutions}</p>
            ) : (
                <form onSubmit={handleSubmit}>
                    <fieldset disabled={submitting}>
                        <div>
                            <label htmlFor="username">{messages.username}</label>
                            <input
                                id="username"
                                name="username"
                                type="text"
                                autoComplete="username"
                                required
                            />
                        </div>

                        <div>
                            <label htmlFor="email">{messages.email}</label>
                            <input
                                id="email"
                                name="email"
                                type="email"
                                autoComplete="email"
                                required
                            />
                        </div>

                        <div>
                            <label htmlFor="institutionId">{messages.institution}</label>
                            <select
                                id="institutionId"
                                name="institutionId"
                                defaultValue=""
                                required
                            >
                                <option value="" disabled>
                                    {messages.selectInstitution}
                                </option>

                                {institutions.map(institution => (
                                    <option key={institution.id} value={institution.id}>
                                        {institution.name} ({institution.code})
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label htmlFor="academicIdentifier">{messages.academicIdentifier}</label>
                            <input id="academicIdentifier" name="academicIdentifier" type="text"/>
                        </div>

                        <div>
                            <label htmlFor="locale">{messages.accountLanguage}</label>
                            <select
                                id="locale"
                                name="locale"
                                value={accountLocale ?? locale}
                                onChange={event => setAccountLocale(event.target.value === 'en' ? 'en' : 'es')}
                            >
                                <option value="es" lang="es">Español</option>
                                <option value="en" lang="en">English</option>
                            </select>
                        </div>

                        <div>
                            <label htmlFor="password">{messages.password}</label>
                            <input
                                id="password"
                                name="password"
                                type="password"
                                autoComplete="new-password"
                                aria-describedby="password-requirements"
                                value={password}
                                onChange={event => setPassword(event.target.value)}
                                required
                            />
                            <p id="password-requirements">{messages.passwordRequirements}</p>
                        </div>

                        <div>
                            <label htmlFor="passwordConfirmation">{messages.confirmPassword}</label>
                            <input
                                id="passwordConfirmation"
                                type="password"
                                autoComplete="new-password"
                                value={passwordConfirmation}
                                onChange={event => setPasswordConfirmation(event.target.value)}
                                required
                            />
                        </div>

                        <button type="submit">
                            {submitting ? messages.registering : messages.register}
                        </button>
                    </fieldset>

                    {errorMessage && <p role="alert">{errorMessage}</p>}
                </form>
            )}

            <p><Link to="/login">{messages.existingAccount}</Link></p>
        </main>
    );
}