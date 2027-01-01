import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router';

import App from '../../../App';

import {
    getSession,
    login,
    logout,
    register,
    verifyEmail,
    resendVerificationEmail,
    getRegistrationInstitutions,
    type SessionUser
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
const logoutMock = vi.mocked(logout);
const registerMock = vi.mocked(register);
const verificationMock = vi.mocked(verifyEmail);
const resendMock = vi.mocked(resendVerificationEmail);
const institutionsMock = vi.mocked(getRegistrationInstitutions);

// Example authentication data
const institution = {
    id: '11111111-1111-4111-8111-111111111111',
    code: 'EXAMPLE',
    name: 'Example University'
};

const user: SessionUser = {
    userId: '22222222-2222-4222-8222-222222222222',
    username: 'wonder_user',
    institutionId: institution.id,
    locale: 'es',
    roles: ['STUDENT']
};

const password = 'ExamplePassword123!';
const token = 'A'.repeat(43);

const credentialFields = [
    {label: 'Nombre de usuario', value: user.username},
    {label: 'Contraseña', value: password}
];

const registrationFields = [
    {label: '¿Quieres utilizar Wonder como estudiante?', value: 'STUDENT'},
    ...credentialFields,
    {label: 'Correo electrónico', value: 'student@example.com'},
    {label: 'Institución', value: institution.id},
    {label: 'Identificador académico', value: 'uo123456'},
    {label: 'Idioma', value: 'es'},
    {label: 'Confirmar contraseña', value: password}
];

const verificationFields = [
    {label: 'Contraseña de tu cuenta', value: password}
];

beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();

    sessionMock.mockResolvedValue(null);
    loginMock.mockResolvedValue(user);
    logoutMock.mockResolvedValue(undefined);
    registerMock.mockResolvedValue(undefined);
    verificationMock.mockResolvedValue(undefined);
    resendMock.mockResolvedValue(undefined);
    institutionsMock.mockResolvedValue([institution]);
});

afterEach(() => {
    cleanup();
    localStorage.clear();

    document.documentElement.lang = 'es';
    delete document.documentElement.dataset.theme;
});

// Renders the application at a controlled location
function renderApp(path: string) {
    return render(
        <MemoryRouter initialEntries={[path]}>
            <App/>
        </MemoryRouter>
    );
}

// Completes the specified form fields
function fillFields(fields: readonly {label: string; value: string}[]) {

    for (const {label, value} of fields) {
        fireEvent.change(screen.getByLabelText(label, {exact: true}), {
            target: {value}
        });
    }
}

describe('Authentication interactions', () => {

    describe('Pending authentication requests', () => {

        const submissionCases = [
            {
                description: 'login',
                path: '/login',
                button: 'Iniciar sesión',
                pendingButton: 'Iniciando sesión...',
                fields: credentialFields,
                request: loginMock
            },
            {
                description: 'registration',
                path: '/register',
                button: 'Crear cuenta',
                pendingButton: 'Creando cuenta...',
                fields: registrationFields,
                request: registerMock
            },
            {
                description: 'email verification',
                path: '/verify-email#token=' + token,
                button: 'Verificar correo',
                pendingButton: 'Verificando...',
                fields: verificationFields,
                request: verificationMock
            },
            {
                description: 'verification resend',
                path: '/resend-verification',
                button: 'Reenviar correo',
                pendingButton: 'Enviando solicitud...',
                fields: credentialFields,
                request: resendMock
            }
        ];

        it.each(submissionCases)(
            'should disable form controls and prevent duplicate $description requests',
            async ({path, button, pendingButton, fields, request}) => {

                request.mockReturnValueOnce(new Promise<never>(() => {}));

                renderApp(path);

                const submit = await screen.findByRole('button', {name: button});

                fillFields(fields);

                const form = submit.closest('form');

                if (form === null) {
                    throw new Error('Expected an authentication form');
                }

                fireEvent.click(submit);

                expect(screen.getByRole('button', {
                    name: pendingButton
                })).toBeDisabled();

                for (const {label} of fields) {
                    expect(screen.getByLabelText(label, {
                        exact: true
                    })).toBeDisabled();
                }

                fireEvent.submit(form);

                expect(request).toHaveBeenCalledTimes(1);
            }
        );

        it('should prevent duplicate logout requests while logout is pending', async () => {
            sessionMock.mockResolvedValue(user);
            logoutMock.mockReturnValueOnce(new Promise<never>(() => {}));

            renderApp('/dashboard');

            fireEvent.click(await screen.findByRole('button', {name: 'Menú de perfil'}));
            fireEvent.click(await screen.findByRole('button', {
                name: 'Cerrar sesión'
            }));

            const pendingButton = screen.getByRole('button', {
                name: 'Cerrando sesión...'
            });

            expect(pendingButton).toBeDisabled();

            fireEvent.click(pendingButton);

            expect(logoutMock).toHaveBeenCalledTimes(1);
        });
    });

    describe('Registration password boundaries', () => {

        it.each([
            {
                description: '14 characters',
                value: 'a'.repeat(14),
                valid: false
            },
            {
                description: '15 characters',
                value: 'a'.repeat(15),
                valid: true
            },
            {
                description: '128 characters',
                value: 'a'.repeat(128),
                valid: true
            },
            {
                description: '129 characters',
                value: 'a'.repeat(129),
                valid: false
            },
            {
                description: '128 supplementary Unicode code points',
                value: '😀'.repeat(128),
                valid: true
            },
            {
                description: '14 code points after NFC normalization',
                value: 'e\u0301'.repeat(14),
                valid: false
            },
            {
                description: '128 code points after NFC normalization',
                value: 'e\u0301'.repeat(128),
                valid: true
            }
        ])('should validate a password containing $description', async ({value, valid}) => {

            renderApp('/register');

            const submit = await screen.findByRole('button', {
                name: 'Crear cuenta'
            });

            fillFields(registrationFields.map(field =>
                field.label === 'Contraseña' || field.label === 'Confirmar contraseña'
                    ? {...field, value}
                    : field
            ));

            fireEvent.click(submit);

            if (valid) {
                await screen.findByRole('heading', {
                    name: 'Solicitud de registro recibida'
                });

                expect(registerMock).toHaveBeenCalledTimes(1);
                expect(registerMock).toHaveBeenCalledWith(
                    expect.objectContaining({password: value})
                );
            } else {
                expect(screen.getByRole('alert')).toHaveTextContent(
                    'La contraseña debe contener entre 15 y 128 caracteres.'
                );

                expect(registerMock).not.toHaveBeenCalled();
            }
        });
    });

    describe('Password field configuration', () => {

        it.each([
            {
                path: '/login',
                fields: ['Contraseña'],
                autoComplete: 'current-password'
            },
            {
                path: '/register',
                fields: ['Contraseña', 'Confirmar contraseña'],
                autoComplete: 'new-password'
            },
            {
                path: '/verify-email#token=' + token,
                fields: ['Contraseña de tu cuenta'],
                autoComplete: 'current-password'
            },
            {
                path: '/resend-verification',
                fields: ['Contraseña'],
                autoComplete: 'current-password'
            }
        ])('should configure password fields correctly on $path', async ({
            path, fields, autoComplete
        }) => {

            renderApp(path);

            for (const label of fields) {
                const input = await screen.findByLabelText(label, {exact: true});

                expect(input).toHaveAttribute('type', 'password');
                expect(input).toHaveAttribute('autocomplete', autoComplete);
                expect(input).toBeRequired();
            }
        });
    });

    describe('Fallback navigation', () => {

        it.each([
            {authenticated: false, heading: 'Iniciar sesión'},
            {authenticated: true, heading: 'Bienvenido, wonder_user'}
        ])('should redirect unknown routes with authenticated=$authenticated', async ({
            authenticated, heading
        }) => {

            sessionMock.mockResolvedValue(authenticated ? user : null);

            renderApp('/unknown-route');

            expect(await screen.findByRole('heading', {
                name: heading
            })).toBeInTheDocument();
        });
    });

    describe('Brand accessibility', () => {

        it.each([
            {
                path: '/login',
                heading: 'Iniciar sesión',
                authenticated: false
            },
            {
                path: '/register',
                heading: 'Crear cuenta',
                authenticated: false
            },
            {
                path: '/verify-email#token=' + token,
                heading: 'Verificar correo electrónico',
                authenticated: false
            },
            {
                path: '/verify-email',
                heading: 'Enlace no válido',
                authenticated: false
            },
            {
                path: '/resend-verification',
                heading: 'Reenviar correo de verificación',
                authenticated: false
            },
            {
                path: '/dashboard',
                heading: 'Bienvenido, wonder_user',
                authenticated: true
            }
        ])('should display an accessible brand logo on $path', async ({
            path, heading, authenticated
        }) => {

            sessionMock.mockResolvedValue(authenticated ? user : null);

            renderApp(path);

            await screen.findByRole('heading', {name: heading});

            expect(screen.getByRole('img', {
                name: 'Wonder'
            })).toBeInTheDocument();

            const navigation = screen.queryByRole('navigation', {name: 'Navegación principal'});
            const profileButton = screen.queryByRole('button', {name: 'Menú de perfil'});
            if (authenticated) {
                expect(navigation).toBeInTheDocument();
                expect(profileButton).toBeInTheDocument();
            } else {
                expect(navigation).not.toBeInTheDocument();
                expect(profileButton).not.toBeInTheDocument();
            }
        });

        it('should display an accessible brand logo when session initialization fails', async () => {
            sessionMock.mockRejectedValueOnce(new Error('Example connection failure'));

            renderApp('/login');

            await screen.findByRole('alert');

            expect(screen.getByRole('img', {
                name: 'Wonder'
            })).toBeInTheDocument();
        });
    });
});