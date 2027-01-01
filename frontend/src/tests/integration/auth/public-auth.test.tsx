import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {MemoryRouter, useLocation} from 'react-router';

import App from '../../../App';
import {ApiError} from '../../../shared/api/api-client';
import {
    getSession, login, register, verifyEmail, resendVerificationEmail, getRegistrationInstitutions,
    type RegistrationIntent
} from '../../../modules/auth/api/auth.api';

vi.mock('../../../modules/auth/api/auth.api', () => ({
    getSession: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    register: vi.fn(),
    verifyEmail: vi.fn(),
    resendVerificationEmail: vi.fn(),
    getRegistrationInstitutions: vi.fn()
}));

const sessionMock = vi.mocked(getSession);
const loginMock = vi.mocked(login);
const registerMock = vi.mocked(register);
const verificationMock = vi.mocked(verifyEmail);
const resendMock = vi.mocked(resendVerificationEmail);
const institutionsMock = vi.mocked(getRegistrationInstitutions);

// Example authentication data used only for testing
const institution = {
    id: '11111111-1111-4111-8111-111111111111',
    code: 'EXAMPLE',
    name: 'Example University'
};

const user = {
    userId: '22222222-2222-4222-8222-222222222222',
    username: 'wonder_user',
    institutionId: institution.id,
    locale: 'es' as const,
    roles: ['STUDENT'] as const
};

const password = 'ExamplePassword123!';
const token = 'A'.repeat(43);

beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();

    sessionMock.mockResolvedValue(null);
    loginMock.mockResolvedValue(user);
    registerMock.mockResolvedValue(undefined);
    verificationMock.mockResolvedValue(undefined);
    resendMock.mockResolvedValue(undefined);
    institutionsMock.mockResolvedValue([institution]);
});

afterEach(() => {
    cleanup();
    localStorage.clear();
    document.documentElement.lang = 'es';
});

// Exposes the current URL parameters for verification link tests
function LocationProbe() {
    const {hash, search} = useLocation();

    return <span data-testid="location-parameters" hidden>{hash}{search}</span>;
}

// Renders the real application with mocked API services
function renderApp(path: string) {
    return render(
        <MemoryRouter initialEntries={[path]}>
            <App/>
            <LocationProbe/>
        </MemoryRouter>
    );
}

async function fillRegistration(
    confirmation = password,
    academicIdentifier = 'uo123456',
    registrationIntent: RegistrationIntent = 'STUDENT'
) {
    await screen.findByRole('option', {name: 'Example University (EXAMPLE)'});

    fireEvent.change(screen.getByLabelText('¿Quieres utilizar Wonder como estudiante?'), {target: {value: registrationIntent}});
    fireEvent.change(screen.getByLabelText('Nombre de usuario'), {target: {value: 'Wonder_User'}});
    fireEvent.change(screen.getByLabelText('Correo electrónico'), {target: {value: 'student@example.com'}});
    fireEvent.change(screen.getByLabelText('Institución'), {target: {value: institution.id}});
    const academicIdentifierLabel = registrationIntent === 'STUDENT'
        ? 'Identificador académico'
        : 'Identificador académico (opcional)';

    fireEvent.change(screen.getByLabelText(academicIdentifierLabel), {
        target: {value: academicIdentifier}
    });
    fireEvent.change(screen.getByLabelText('Contraseña'), {target: {value: password}});
    fireEvent.change(screen.getByLabelText('Confirmar contraseña'), {target: {value: confirmation}});
}

describe('Public authentication flow', () => {

    describe('Registration', () => {

        it('should submit teacher applicant registration without an academic identifier', async () => {
            renderApp('/register');
            await fillRegistration(password, '', 'TEACHER_APPLICANT');

            expect(screen.getByLabelText('Identificador académico (opcional)')).not.toBeRequired();

            fireEvent.click(screen.getByRole('button', {name: 'Crear cuenta'}));

            await screen.findByRole('heading', {name: 'Solicitud de registro recibida'});

            expect(registerMock).toHaveBeenCalledTimes(1);
            expect(registerMock).toHaveBeenCalledWith({
                username: 'Wonder_User',
                email: 'student@example.com',
                password,
                institutionId: institution.id,
                registrationIntent: 'TEACHER_APPLICANT',
                locale: 'es'
            });
        });

        it('should submit the required student academic identifier and selected account language', async () => {
            renderApp('/register');
            await fillRegistration(password, ' uo123456 ');

            fireEvent.change(screen.getByLabelText('Idioma', {exact: true}), {target: {value: 'en'}});
            fireEvent.click(screen.getByRole('button', {name: 'Crear cuenta'}));

            await screen.findByRole('heading', {name: 'Solicitud de registro recibida'});

            expect(registerMock).toHaveBeenCalledTimes(1);
            expect(registerMock).toHaveBeenCalledWith({
                username: 'Wonder_User',
                email: 'student@example.com',
                password,
                institutionId: institution.id,
                registrationIntent: 'STUDENT',
                academicIdentifier: 'uo123456',
                locale: 'en'
            });
        });

        it('should submit teacher applicant registration with an academic identifier', async () => {
            renderApp('/register');
            await fillRegistration(password, ' uo123456 ', 'TEACHER_APPLICANT');

            fireEvent.click(screen.getByRole('button', {name: 'Crear cuenta'}));

            await screen.findByRole('heading', {name: 'Solicitud de registro recibida'});

            expect(registerMock).toHaveBeenCalledTimes(1);
            expect(registerMock).toHaveBeenCalledWith({
                username: 'Wonder_User',
                email: 'student@example.com',
                password,
                institutionId: institution.id,
                registrationIntent: 'TEACHER_APPLICANT',
                academicIdentifier: 'uo123456',
                locale: 'es'
            });
        });

        it('should require an academic identifier for student registration', async () => {
            renderApp('/register');
            await fillRegistration(password, '');

            expect(screen.getByLabelText('Identificador académico')).toBeRequired();

            fireEvent.click(screen.getByRole('button', {name: 'Crear cuenta'}));

            expect(registerMock).not.toHaveBeenCalled();
        });

        it('should reject a student academic identifier containing only whitespace', async () => {
            renderApp('/register');
            await fillRegistration(password, '   ');

            fireEvent.click(screen.getByRole('button', {name: 'Crear cuenta'}));

            expect(screen.getByRole('alert')).toHaveTextContent('El identificador académico es obligatorio.');
            expect(registerMock).not.toHaveBeenCalled();
        });

        it('should reject mismatched passwords without sending a request', async () => {
            renderApp('/register');
            await fillRegistration('DifferentPassword123!');

            fireEvent.click(screen.getByRole('button', {name: 'Crear cuenta'}));

            expect(screen.getByRole('alert')).toHaveTextContent('Las contraseñas no coinciden.');
            expect(registerMock).not.toHaveBeenCalled();
        });

        it('should reject an invalid registration password length', async () => {
            renderApp('/register');
            await fillRegistration('short');

            fireEvent.change(screen.getByLabelText('Contraseña'), {target: {value: 'short'}});
            fireEvent.click(screen.getByRole('button', {name: 'Crear cuenta'}));

            expect(screen.getByRole('alert')).toHaveTextContent('La contraseña debe contener entre 15 y 128 caracteres.');
            expect(registerMock).not.toHaveBeenCalled();
        });

        it('should prevent registration when no institutions are available', async () => {
            institutionsMock.mockResolvedValue([]);

            renderApp('/register');

            await screen.findByText('No hay instituciones disponibles para el registro.');

            expect(screen.queryByRole('button', {name: 'Crear cuenta'})).not.toBeInTheDocument();
            expect(registerMock).not.toHaveBeenCalled();
        });

        it('should allow a failed institution request to be retried', async () => {
            institutionsMock.mockRejectedValueOnce(new Error('Example request error'));

            renderApp('/register');

            expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido cargar las instituciones.');

            fireEvent.click(screen.getByRole('button', {name: 'Reintentar'}));

            await screen.findByRole('option', {name: 'Example University (EXAMPLE)'});
            expect(institutionsMock).toHaveBeenCalledTimes(2);
        });

        it.each([
            {error: new ApiError(400, 'INVALID_REGISTRATION_INPUT'), message: 'Revisa los datos introducidos.'},
            {error: new ApiError(429, 'TOO_MANY_REQUESTS'), message: 'Demasiados intentos. Inténtalo más tarde.'},
            {error: new Error('Example request error'), message: 'No se ha podido completar el registro.'}
        ])('should display an appropriate registration error', async ({error, message}) => {
            registerMock.mockRejectedValueOnce(error);

            renderApp('/register');
            await fillRegistration();

            fireEvent.click(screen.getByRole('button', {name: 'Crear cuenta'}));

            expect(await screen.findByRole('alert')).toHaveTextContent(message);
            expect(screen.getByLabelText('Contraseña')).toHaveValue('');
            expect(screen.getByLabelText('Confirmar contraseña')).toHaveValue('');
        });

        it('should redirect an authenticated user without roles away from registration', async () => {
            sessionMock.mockResolvedValue({...user, roles: []});

            renderApp('/register');

            await screen.findByRole('heading', {name: 'Bienvenido, wonder_user'});
            expect(institutionsMock).not.toHaveBeenCalled();
        });

        it('should redirect authenticated users away from registration', async () => {
            sessionMock.mockResolvedValue(user);

            renderApp('/register');

            await screen.findByRole('heading', {name: 'Bienvenido, wonder_user'});
            expect(institutionsMock).not.toHaveBeenCalled();
        });

        it('should explain that student and teacher roles can be combined', async () => {
            renderApp('/register');

            const registrationIntent = await screen.findByLabelText(
                '¿Quieres utilizar Wonder como estudiante?'
            );

            const hint = 'El rol de profesor se solicita después del registro. Los roles de estudiante y profesor son compatibles.';

            expect(registrationIntent).toHaveValue('STUDENT');
            expect(screen.getByRole('option', {name: 'Sí'})).toHaveValue('STUDENT');
            expect(screen.getByRole('option', {name: 'No, por ahora'})).toHaveValue('TEACHER_APPLICANT');
            expect(screen.getByText(hint)).toBeInTheDocument();

            fireEvent.change(registrationIntent, {
                target: {value: 'TEACHER_APPLICANT'}
            });

            expect(screen.getByText(hint)).toBeInTheDocument();
        });
    });

    describe('Email verification', () => {

        it('should remove the token from the URL and require explicit password confirmation', async () => {
            renderApp('/verify-email#token=' + token);

            await screen.findByRole('heading', {name: 'Verificar correo electrónico'});

            await waitFor(() => {
                expect(screen.getByTestId('location-parameters')).toBeEmptyDOMElement();
            });

            expect(verificationMock).not.toHaveBeenCalled();

            fireEvent.change(screen.getByLabelText('Contraseña de tu cuenta'), {target: {value: password}});
            fireEvent.click(screen.getByRole('button', {name: 'Verificar correo'}));

            await screen.findByRole('heading', {name: 'Correo electrónico verificado'});

            expect(verificationMock).toHaveBeenCalledTimes(1);
            expect(verificationMock).toHaveBeenCalledWith({token, password});
        });

        it.each([
            '/verify-email',
            '/verify-email#token=invalid',
            '/verify-email#token=' + token + '&token=' + token,
            '/verify-email?token=' + token
        ])('should reject an invalid verification link without sending a request', async path => {
            renderApp(path);

            await screen.findByRole('heading', {name: 'Enlace no válido'});

            expect(verificationMock).not.toHaveBeenCalled();
            expect(screen.getByRole('link', {name: 'Solicitar otro enlace'})).toBeInTheDocument();
        });

        it.each([
            {error: new ApiError(400, 'INVALID_VERIFICATION_REQUEST'), message: 'El enlace o la contraseña no son válidos.'},
            {error: new ApiError(429, 'TOO_MANY_REQUESTS'), message: 'Demasiados intentos. Inténtalo más tarde.'},
            {error: new Error('Example request error'), message: 'No se ha podido verificar el correo electrónico.'}
        ])('should display an appropriate verification error', async ({error, message}) => {
            verificationMock.mockRejectedValueOnce(error);

            renderApp('/verify-email#token=' + token);

            fireEvent.change(await screen.findByLabelText('Contraseña de tu cuenta'), {target: {value: password}});
            fireEvent.click(screen.getByRole('button', {name: 'Verificar correo'}));

            expect(await screen.findByRole('alert')).toHaveTextContent(message);
            expect(screen.getByLabelText('Contraseña de tu cuenta')).toHaveValue('');
        });
    });

    describe('Verification resend', () => {

        async function fillResend() {
            fireEvent.change(await screen.findByLabelText('Nombre de usuario'), {target: {value: 'Wonder_User'}});
            fireEvent.change(screen.getByLabelText('Contraseña'), {target: {value: password}});
        }

        it('should submit the credentials and display a generic response', async () => {
            renderApp('/resend-verification');
            await fillResend();

            fireEvent.click(screen.getByRole('button', {name: 'Reenviar correo'}));

            await screen.findByRole('heading', {name: 'Solicitud recibida'});

            expect(resendMock).toHaveBeenCalledTimes(1);
            expect(resendMock).toHaveBeenCalledWith({username: 'Wonder_User', password});
        });

        it.each([
            {error: new ApiError(400, 'INVALID_RESEND_INPUT'), message: 'Revisa los datos introducidos.'},
            {error: new ApiError(429, 'TOO_MANY_REQUESTS'), message: 'Demasiados intentos. Inténtalo más tarde.'},
            {error: new Error('Example request error'), message: 'No se ha podido procesar la solicitud.'}
        ])('should display an appropriate resend error', async ({error, message}) => {
            resendMock.mockRejectedValueOnce(error);

            renderApp('/resend-verification');
            await fillResend();

            fireEvent.click(screen.getByRole('button', {name: 'Reenviar correo'}));

            expect(await screen.findByRole('alert')).toHaveTextContent(message);
            expect(screen.getByLabelText('Contraseña')).toHaveValue('');
        });
    });

    describe('Internationalization', () => {

        it('should allow the interface language to be changed and persisted', async () => {
            const view = renderApp('/login');

            await screen.findByRole('heading', {name: 'Iniciar sesión'});

            fireEvent.change(screen.getByLabelText('Idioma de la interfaz'), {target: {value: 'en'}});

            expect(screen.getByRole('heading', {name: 'Sign in'})).toBeInTheDocument();
            expect(document.documentElement.lang).toBe('en');
            expect(localStorage.getItem('wonder.locale')).toBe('en');

            view.unmount();
            renderApp('/login');

            await screen.findByRole('heading', {name: 'Sign in'});
        });

        it('should restore the language of an authenticated account', async () => {
            sessionMock.mockResolvedValue({...user, locale: 'en'});

            renderApp('/dashboard');

            await screen.findByRole('heading', {name: 'Welcome, wonder_user'});

            expect(screen.getByRole('navigation', {name: 'Main navigation'})).toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', {name: 'Profile menu'}));
            expect(screen.getByRole('button', {name: 'Sign out'})).toBeInTheDocument();
            expect(screen.getByRole('link', {name: 'Role management'})).toBeInTheDocument();
            expect(document.documentElement.lang).toBe('en');
        });

        it('should translate existing error messages when the language changes', async () => {
            loginMock.mockRejectedValueOnce(new ApiError(401, 'INVALID_CREDENTIALS'));

            renderApp('/login');

            fireEvent.change(await screen.findByLabelText('Nombre de usuario'), {target: {value: user.username}});
            fireEvent.change(screen.getByLabelText('Contraseña'), {target: {value: password}});
            fireEvent.click(screen.getByRole('button', {name: 'Iniciar sesión'}));

            expect(await screen.findByRole('alert')).toHaveTextContent('El usuario o la contraseña no son correctos.');

            fireEvent.change(screen.getByLabelText('Idioma de la interfaz'), {target: {value: 'en'}});

            expect(screen.getByRole('alert')).toHaveTextContent('The username or password is incorrect.');
        });

        it('should default the registration account language to the interface language', async () => {
            localStorage.setItem('wonder.locale', 'en');

            renderApp('/register');
            await screen.findByRole('option', {name: 'Example University (EXAMPLE)'});

            expect(screen.getByLabelText('Language', {exact: true})).toHaveValue('en');
            expect(screen.getByRole('heading', {name: 'Create account'})).toBeInTheDocument();
        });

        it.each([
            {path: '/verify-email#token=' + token, heading: 'Verify email address'},
            {path: '/resend-verification', heading: 'Resend verification email'}
        ])('should display the public authentication page in English', async ({path, heading}) => {
            localStorage.setItem('wonder.locale', 'en');

            renderApp(path);

            await screen.findByRole('heading', {name: heading});
        });

        it('should ignore an unsupported account language', async () => {
            localStorage.setItem('wonder.locale', 'en');

            sessionMock.mockResolvedValueOnce({
                ...user,
                locale: 'invalid' as unknown as typeof user.locale
            });

            renderApp('/dashboard');

            expect(await screen.findByRole('heading', {
                name: 'Welcome, wonder_user'
            })).toBeInTheDocument();

            expect(document.documentElement.lang).toBe('en');
            expect(localStorage.getItem('wonder.locale')).toBe('en');
        });
    });
});