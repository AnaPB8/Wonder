import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {render, screen, fireEvent, cleanup} from '@testing-library/react';
import {MemoryRouter} from 'react-router';

import App from '../../../App';

import {ApiError} from '../../../shared/api/api-client';
import {
    getSession,
    login,
    logout,
    type SessionUser
} from '../../../modules/auth/api/auth.api';

// Replaces authentication API requests with mocked operations
vi.mock('../../../modules/auth/api/auth.api', () => ({
    getSession: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    register: vi.fn(),
    verifyEmail: vi.fn(),
    resendVerificationEmail: vi.fn(),
    getRegistrationInstitutions: vi.fn()
}));

// Integration tests for the application's authentication flow
describe('Authentication flow', () => {

    const credentials = {
        username: 'wonder_user',
        password: 'ExamplePassword123!'
    };

    const user: SessionUser = {
        userId: '11111111-1111-4111-8111-111111111111',
        username: credentials.username,
        institutionId: '22222222-2222-4222-8222-222222222222',
        locale: 'es',
        roles: ['STUDENT']
    };

    const getSessionMock = vi.mocked(getSession);
    const loginMock = vi.mocked(login);
    const logoutMock = vi.mocked(logout);

    beforeEach(() => {
        vi.resetAllMocks();

        getSessionMock.mockResolvedValue(null);
        loginMock.mockResolvedValue(user);
        logoutMock.mockResolvedValue(undefined);
        localStorage.clear();
    });

    afterEach(() => {
        cleanup();
    });

    // Renders the application at a controlled initial location
    function renderApp(path = '/') {
        return render(
            <MemoryRouter initialEntries={[path]}>
                <App />
            </MemoryRouter>
        );
    }

    // Submits the example login credentials
    async function submitLogin(): Promise<void> {

        await screen.findByRole('heading', {
            name: 'Iniciar sesión'
        });

        fireEvent.change(
            screen.getByLabelText('Nombre de usuario'),
            {target: {value: credentials.username}}
        );

        fireEvent.change(
            screen.getByLabelText('Contraseña'),
            {target: {value: credentials.password}}
        );

        fireEvent.click(screen.getByRole('button', {
            name: 'Iniciar sesión'
        }));
    }

    describe('Session initialization', () => {

        it('should display a loading state while restoring the session', () => {
            getSessionMock.mockImplementationOnce(
                () => new Promise<SessionUser | null>(() => {})
            );

            renderApp();

            expect(screen.getByRole('status')).toHaveTextContent(
                'Cargando Wonder...'
            );
            expect(screen.queryByRole('navigation', {name: 'Navegación principal'}))
                .not.toBeInTheDocument();
        });

        it('should display the login page for unauthenticated users', async () => {
            renderApp();

            expect(await screen.findByRole('heading', {
                name: 'Iniciar sesión'
            })).toBeInTheDocument();

            expect(getSessionMock).toHaveBeenCalledTimes(1);
        });

        it('should restore an existing authentication session', async () => {
            getSessionMock.mockResolvedValueOnce(user);

            renderApp();

            expect(await screen.findByRole('heading', {
                name: 'Bienvenido, wonder_user'
            })).toBeInTheDocument();

            expect(loginMock).not.toHaveBeenCalled();
        });

        it('should display an error when session restoration fails', async () => {
            getSessionMock.mockRejectedValueOnce(
                new Error('Example connection failure')
            );

            renderApp();

            expect(await screen.findByRole('alert')).toHaveTextContent(
                'No se ha podido conectar con Wonder.'
            );
            expect(screen.queryByRole('navigation', {name: 'Navegación principal'}))
                .not.toBeInTheDocument();
        });

        it('should allow session restoration to be retried', async () => {
            getSessionMock.mockRejectedValueOnce(
                new Error('Example connection failure')
            );

            renderApp();

            await screen.findByRole('alert');

            fireEvent.click(screen.getByRole('button', {
                name: 'Reintentar'
            }));

            expect(await screen.findByRole('heading', {
                name: 'Iniciar sesión'
            })).toBeInTheDocument();

            expect(getSessionMock).toHaveBeenCalledTimes(2);
        });
    });

    describe('Route protection', () => {

        it('should redirect unauthenticated users away from protected routes', async () => {
            renderApp('/dashboard');

            expect(await screen.findByRole('heading', {
                name: 'Iniciar sesión'
            })).toBeInTheDocument();

            expect(screen.queryByRole('heading', {
                name: 'Bienvenido, wonder_user'
            })).not.toBeInTheDocument();
        });

        it('should allow authenticated users to access protected routes', async () => {
            getSessionMock.mockResolvedValueOnce(user);

            renderApp('/dashboard');

            expect(await screen.findByRole('heading', {
                name: 'Bienvenido, wonder_user'
            })).toBeInTheDocument();
        });

        it('should redirect authenticated users away from the login page', async () => {
            getSessionMock.mockResolvedValueOnce(user);

            renderApp('/login');

            expect(await screen.findByRole('heading', {
                name: 'Bienvenido, wonder_user'
            })).toBeInTheDocument();
        });
    });

    describe('Login', () => {

        it('should authenticate the user with the supplied credentials', async () => {
            renderApp('/login');

            await submitLogin();

            expect(await screen.findByRole('heading', {
                name: 'Bienvenido, wonder_user'
            })).toBeInTheDocument();

            expect(loginMock).toHaveBeenCalledTimes(1);
            expect(loginMock).toHaveBeenCalledWith(credentials);
        });

        it('should prevent password values from being displayed as plain text', async () => {
            renderApp('/login');

            await screen.findByRole('heading', {
                name: 'Iniciar sesión'
            });

            expect(screen.getByLabelText('Contraseña'))
                .toHaveAttribute('type', 'password');
        });

        const errorCases = [
            {
                description: 'invalid credentials',
                error: new ApiError(401, 'INVALID_CREDENTIALS'),
                message: 'El usuario o la contraseña no son correctos.'
            },
            {
                description: 'invalid login input',
                error: new ApiError(400, 'INVALID_LOGIN_INPUT'),
                message: 'Revisa los datos introducidos.'
            },
            {
                description: 'an unverified email',
                error: new ApiError(403, 'EMAIL_VERIFICATION_REQUIRED'),
                message: 'Debes verificar tu correo electrónico.'
            },
            {
                description: 'too many login attempts',
                error: new ApiError(429, 'TOO_MANY_REQUESTS'),
                message: 'Demasiados intentos. Inténtalo más tarde.'
            },
            {
                description: 'an unexpected error',
                error: new Error('Example internal error'),
                message: 'No se ha podido iniciar sesión. Inténtalo de nuevo.'
            }
        ];

        it.each(errorCases)('should handle $description', async ({error, message}) => {
            loginMock.mockRejectedValueOnce(error);

            renderApp('/login');

            await submitLogin();

            expect(await screen.findByRole('alert'))
                .toHaveTextContent(message);

            expect(screen.getByLabelText('Contraseña')).toHaveValue('');

            expect(screen.queryByRole('heading', {
                name: 'Bienvenido, wonder_user'
            })).not.toBeInTheDocument();
        });
    });

    describe('Authenticated navigation', () => {

        it('should display a closed profile menu on the dashboard', async () => {
            getSessionMock.mockResolvedValueOnce(user);
            renderApp('/dashboard');

            const profileButton = await screen.findByRole('button', {name: 'Menú de perfil'});
            expect(screen.getByRole('navigation', {name: 'Navegación principal'}))
                .toBeInTheDocument();
            expect(screen.getByRole('link', {name: 'Inicio'}))
                .toHaveAttribute('aria-current', 'page');
            expect(profileButton).toHaveAttribute('aria-expanded', 'false');
            expect(screen.queryByRole('link', {name: 'Gestión de roles'})).not.toBeInTheDocument();
            expect(screen.queryByRole('button', {name: 'Cerrar sesión'})).not.toBeInTheDocument();

            fireEvent.click(profileButton);
            expect(profileButton).toHaveAttribute('aria-expanded', 'true');
            expect(screen.getByRole('link', {name: 'Gestión de roles'}))
                .toHaveAttribute('href', '/roles/teacher-requests');
            expect(screen.getByRole('button', {name: 'Cerrar sesión'})).toBeInTheDocument();
        });

        it.each([
            {roles: [], labels: []},
            {roles: ['STUDENT'], labels: ['Estudiante']},
            {roles: ['TEACHER', 'STUDENT'], labels: ['Profesor', 'Estudiante']},
            {roles: ['ADMIN'], labels: ['Administrador']}
        ] as const)('should display the assigned roles $roles in the profile', async ({roles, labels}) => {
            getSessionMock.mockResolvedValueOnce({...user, roles});
            renderApp('/dashboard');
            fireEvent.click(await screen.findByRole('button', {name: 'Menú de perfil'}));

            for (const label of ['Profesor', 'Estudiante', 'Administrador'] as const) {
                if ((labels as readonly string[]).includes(label)) {
                    expect(screen.getByText(label, {exact: true})).toBeInTheDocument();
                } else {
                    expect(screen.queryByText(label, {exact: true})).not.toBeInTheDocument();
                }
            }
            if (roles.length === 0) {
                expect(screen.getByText('Todavía no tienes ningún rol asignado.')).toBeInTheDocument();
            }
            expect(screen.getByRole('link', {name: 'Gestión de roles'})).toBeInTheDocument();
        });

        it('should close the profile menu on Escape and restore focus', async () => {
            getSessionMock.mockResolvedValueOnce(user);
            renderApp('/dashboard');
            const profileButton = await screen.findByRole('button', {name: 'Menú de perfil'});
            fireEvent.click(profileButton);
            fireEvent.keyDown(document, {key: 'Escape'});

            expect(profileButton).toHaveAttribute('aria-expanded', 'false');
            expect(profileButton).toHaveFocus();
            expect(screen.queryByRole('link', {name: 'Gestión de roles'})).not.toBeInTheDocument();
        });

        it('should close the profile menu when clicking outside', async () => {
            getSessionMock.mockResolvedValueOnce(user);
            renderApp('/dashboard');
            const profileButton = await screen.findByRole('button', {name: 'Menú de perfil'});
            fireEvent.click(profileButton);
            fireEvent.pointerDown(document.body);

            expect(profileButton).toHaveAttribute('aria-expanded', 'false');
            expect(screen.queryByRole('link', {name: 'Gestión de roles'})).not.toBeInTheDocument();
        });
    });

    describe('Logout', () => {

        it('should terminate the session and return to the login page', async () => {
            getSessionMock.mockResolvedValueOnce(user);

            renderApp('/dashboard');

            fireEvent.click(await screen.findByRole('button', {name: 'Menú de perfil'}));
            const logoutButton = await screen.findByRole('button', {
                name: 'Cerrar sesión'
            });

            fireEvent.click(logoutButton);

            expect(await screen.findByRole('heading', {
                name: 'Iniciar sesión'
            })).toBeInTheDocument();

            expect(logoutMock).toHaveBeenCalledTimes(1);
            expect(screen.queryByRole('navigation', {name: 'Navegación principal'}))
                .not.toBeInTheDocument();
        });

        it('should preserve the authentication state when logout fails', async () => {
            getSessionMock.mockResolvedValueOnce(user);

            logoutMock.mockRejectedValueOnce(
                new Error('Example logout failure')
            );

            renderApp('/dashboard');

            fireEvent.click(await screen.findByRole('button', {name: 'Menú de perfil'}));
            fireEvent.click(await screen.findByRole('button', {
                name: 'Cerrar sesión'
            }));

            expect(await screen.findByRole('alert')).toHaveTextContent(
                'No se ha podido cerrar la sesión.'
            );

            expect(screen.getByRole('heading', {
                name: 'Bienvenido, wonder_user'
            })).toBeInTheDocument();
        });
    });
});