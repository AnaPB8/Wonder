import {useEffect, useState, type FormEvent} from 'react';
import {Link} from 'react-router';

import {
    getRegistrationInstitutions,
    register,
    type RegistrationInstitution,
    type RegistrationInput,
    type RegistrationIntent
} from '../api/auth.api';
import {useLanguage} from '../../../shared/i18n/language-context';
import {type Locale, type Messages} from '../../../shared/i18n/messages';
import {getAuthErrorMessage} from '../utils/auth-errors';
import {AuthLayout} from '../components/AuthLayout';

import styles from '../components/AuthForm.module.css';

type RegistrationError = keyof Messages['errors']
    | 'passwordMismatch'
    | 'invalidPasswordLength'
    | 'academicIdentifierRequired';

// Displays the public registration form
export function RegisterPage() {

    const {locale, messages} = useLanguage();

    const [institutions, setInstitutions] = useState<RegistrationInstitution[] | null>(null);
    const [institutionError, setInstitutionError] = useState(false);
    const [loadAttempt, setLoadAttempt] = useState(0);

    const [registrationIntent, setRegistrationIntent] =
        useState<RegistrationIntent>('STUDENT');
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

        if (registrationIntent === 'STUDENT' && !academicIdentifier) {
            setError('academicIdentifierRequired');
            return;
        }

        const fields = {
            username: String(formData.get('username') ?? ''),
            email: String(formData.get('email') ?? ''),
            password,
            institutionId: String(formData.get('institutionId') ?? ''),
            locale: accountLocale ?? locale
        };

        const input: RegistrationInput = registrationIntent === 'STUDENT'
            ? {...fields, registrationIntent, academicIdentifier}
            : {...fields, registrationIntent, ...(academicIdentifier ? {academicIdentifier} : {})};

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
            <AuthLayout title={messages.registrationReceived}>
                <p className={styles.notice}>{messages.registrationMessage}</p>

                <div className={styles.links}>
                    <p><Link to="/login">{messages.returnToLogin}</Link></p>
                    <p><Link to="/resend-verification">{messages.resendEmail}</Link></p>
                </div>
            </AuthLayout>
        );
    }

    const errorMessage = error === 'passwordMismatch'
        || error === 'invalidPasswordLength'
        || error === 'academicIdentifierRequired'
        ? messages[error]
        : error !== null ? messages.errors[error] : null;

    return (
        <AuthLayout title={messages.register}>

            {institutionError ? (
                <>
                    <p className={styles.error} role="alert">
                        {messages.institutionsError}
                    </p>

                    <button className={styles.submit} type="button" onClick={retryInstitutions}>
                        {messages.retry}
                    </button>
                </>
            ) : institutions === null ? (
                <p className={styles.notice} role="status">{messages.loadingInstitutions}</p>
            ) : institutions.length === 0 ? (
                <p className={styles.notice}>{messages.noInstitutions}</p>
            ) : (
                <form className={styles.form} onSubmit={handleSubmit}>
                    <fieldset className={styles.fields} disabled={submitting}>
                        <div className={styles.field}>
                            <label htmlFor="registrationIntent">{messages.registrationIntent}</label>
                            <select
                                id="registrationIntent"
                                name="registrationIntent"
                                value={registrationIntent}
                                onChange={event => setRegistrationIntent(
                                    event.target.value === 'TEACHER_APPLICANT' ? 'TEACHER_APPLICANT' : 'STUDENT'
                                )}
                            >
                                <option value="STUDENT">{messages.registrationStudent}</option>
                                <option value="TEACHER_APPLICANT">{messages.registrationTeacherApplicant}</option>
                            </select>

                            {registrationIntent === 'TEACHER_APPLICANT' && (
                                <p className={styles.hint}>{messages.registrationTeacherApplicantHint}</p>
                            )}
                        </div>

                        <div className={styles.field}>
                            <label htmlFor="username">{messages.username}</label>
                            <input
                                id="username"
                                name="username"
                                type="text"
                                autoComplete="username"
                                required
                            />
                        </div>

                        <div className={styles.field}>
                            <label htmlFor="email">{messages.email}</label>
                            <input
                                id="email"
                                name="email"
                                type="email"
                                autoComplete="email"
                                required
                            />
                        </div>

                        <div className={styles.field}>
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

                        <div className={styles.field}>
                            <label htmlFor="academicIdentifier">
                                {registrationIntent === 'STUDENT'
                                    ? messages.academicIdentifier
                                    : messages.academicIdentifierOptional}
                            </label>
                            <input
                                id="academicIdentifier"
                                name="academicIdentifier"
                                type="text"
                                required={registrationIntent === 'STUDENT'}
                            />
                        </div>

                        <div className={styles.field}>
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

                        <div className={styles.field}>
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
                            <p id="password-requirements" className={styles.hint}>
                                {messages.passwordRequirements}
                            </p>
                        </div>

                        <div className={styles.field}>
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

                        <button className={styles.submit} type="submit">
                            {submitting ? messages.registering : messages.register}
                        </button>
                    </fieldset>

                    {errorMessage && <p className={styles.error} role="alert">{errorMessage}</p>}
                </form>
            )}

            <div className={styles.links}>
                <p><Link to="/login">{messages.existingAccount}</Link></p>
            </div>
        </AuthLayout>
    );
}