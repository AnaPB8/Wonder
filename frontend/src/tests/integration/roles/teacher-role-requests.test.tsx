import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router';

import App from '../../../App';
import {ApiError} from '../../../shared/api/api-client';
import {getSession, type SessionUser} from '../../../modules/auth/api/auth.api';
import {
    requestTeacherRole,
    getOwnTeacherRoleRequests,
    getPendingTeacherRoleRequests,
    reviewTeacherRoleRequest,
    cancelTeacherRoleRequest,
    type TeacherRoleRequest,
    type PendingTeacherRoleRequest
} from '../../../modules/roles/api/teacher-role-request.api';

vi.mock('../../../modules/auth/api/auth.api', () => ({
    getSession: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    register: vi.fn(),
    verifyEmail: vi.fn(),
    resendVerificationEmail: vi.fn(),
    getRegistrationInstitutions: vi.fn()
}));

vi.mock('../../../modules/roles/api/teacher-role-request.api', () => ({
    requestTeacherRole: vi.fn(),
    getOwnTeacherRoleRequests: vi.fn(),
    getPendingTeacherRoleRequests: vi.fn(),
    reviewTeacherRoleRequest: vi.fn(),
    cancelTeacherRoleRequest: vi.fn()
}));

const sessionMock = vi.mocked(getSession);
const requestMock = vi.mocked(requestTeacherRole);
const historyMock = vi.mocked(getOwnTeacherRoleRequests);
const pendingMock = vi.mocked(getPendingTeacherRoleRequests);
const reviewMock = vi.mocked(reviewTeacherRoleRequest);
const cancelMock = vi.mocked(cancelTeacherRoleRequest);

const path = '/roles/teacher-requests';

const applicant: SessionUser = {
    userId: '11111111-1111-4111-8111-111111111111',
    username: 'wonder_user',
    institutionId: '22222222-2222-4222-8222-222222222222',
    locale: 'es',
    roles: []
};

const student: SessionUser = {
    ...applicant,
    roles: ['STUDENT']
};

const teacher: SessionUser = {
    ...applicant,
    roles: ['STUDENT', 'TEACHER']
};

const administrator: SessionUser = {
    ...applicant,
    roles: ['ADMIN']
};

const pendingRequest: TeacherRoleRequest = {
    id: '33333333-3333-4333-8333-333333333333',
    status: 'PENDING',
    createdAt: '2027-01-01T12:00:00.000Z',
    reviewedAt: null,
    cancelledAt: null
};

const approvedRequest: TeacherRoleRequest = {
    ...pendingRequest,
    status: 'APPROVED',
    reviewedAt: '2027-01-01T13:00:00.000Z'
};

const rejectedRequest: TeacherRoleRequest = {
    ...pendingRequest,
    status: 'REJECTED',
    reviewedAt: '2027-01-01T13:00:00.000Z'
};

const cancelledRequest: TeacherRoleRequest = {
    ...pendingRequest,
    status: 'CANCELLED',
    cancelledAt: '2027-01-01T13:00:00.000Z'
};

const requestForReview: PendingTeacherRoleRequest = {
    ...pendingRequest,
    id: '44444444-4444-4444-8444-444444444444',
    requester: {
        username: 'teacher_applicant',
        institution: {
            code: 'EXAMPLE',
            name: 'Example University'
        }
    }
};

beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();

    sessionMock.mockResolvedValue(applicant);
    requestMock.mockResolvedValue(pendingRequest);
    historyMock.mockResolvedValue([]);
    pendingMock.mockResolvedValue([]);
    reviewMock.mockResolvedValue(approvedRequest);
    cancelMock.mockResolvedValue(cancelledRequest);
});

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
    document.documentElement.lang = 'es';
    delete document.documentElement.dataset.theme;
});

// Renders the real application with mocked API services
function renderApp(initialPath = path) {
    return render(
        <MemoryRouter initialEntries={[initialPath]}>
            <App/>
        </MemoryRouter>
    );
}

describe('Teacher role request management', () => {

    describe('Authenticated navigation', () => {

        it('should navigate between the dashboard and role management from the Navbar', async () => {
            renderApp('/dashboard');

            fireEvent.click(await screen.findByRole('button', {name: 'Menú de perfil'}));
            fireEvent.click(screen.getByRole('link', {name: 'Gestión de roles'}));

            await screen.findByRole('heading', {name: 'Gestión de roles'});
            expect(screen.getByRole('navigation', {name: 'Navegación principal'}))
                .toBeInTheDocument();
            expect(screen.getByRole('button', {name: 'Menú de perfil'}))
                .toHaveAttribute('aria-expanded', 'false');
            await screen.findByRole('button', {name: 'Solicitar rol de profesor'});
            expect(historyMock).toHaveBeenCalledTimes(1);

            fireEvent.click(screen.getByRole('link', {name: 'Inicio'}));
            await screen.findByRole('heading', {name: 'Bienvenido, wonder_user'});
            expect(screen.getByRole('navigation', {name: 'Navegación principal'}))
                .toBeInTheDocument();
        });
    });

    describe('Authentication and role visibility', () => {

        it('should prevent unauthenticated users from accessing role management', async () => {
            sessionMock.mockResolvedValueOnce(null);

            renderApp();

            await screen.findByRole('button', {name: 'Iniciar sesión'});

            expect(screen.queryByRole('heading', {name: 'Gestión de roles'}))
                .not.toBeInTheDocument();

            expect(historyMock).not.toHaveBeenCalled();
            expect(pendingMock).not.toHaveBeenCalled();
        });

        it('should display an account without assigned roles', async () => {
            renderApp();

            await screen.findByText('Todavía no tienes ningún rol asignado.');

            expect(await screen.findByRole('button', {name: 'Solicitar rol de profesor'}))
                .toBeEnabled();

            expect(pendingMock).not.toHaveBeenCalled();
        });

        it('should not expose reviewer features to students', async () => {
            sessionMock.mockResolvedValueOnce(student);

            renderApp();

            await screen.findByText('Estudiante', {exact: true});
            await screen.findByRole('button', {name: 'Solicitar rol de profesor'});

            expect(screen.queryByRole('heading', {
                name: 'Solicitudes pendientes de revisión'
            })).not.toBeInTheDocument();

            expect(pendingMock).not.toHaveBeenCalled();
        });

        it('should prevent teachers from requesting their existing teacher role', async () => {
            sessionMock.mockResolvedValueOnce(teacher);

            renderApp();

            await screen.findByText('Ya tienes asignado el rol de profesor.');
            await screen.findByText('Todavía no has solicitado el rol de profesor.');

            expect(screen.queryByRole('button', {name: 'Solicitar rol de profesor'}))
                .not.toBeInTheDocument();

            expect(requestMock).not.toHaveBeenCalled();
        });

        it.each([
            {description: 'a teacher', account: teacher},
            {description: 'an administrator', account: administrator}
        ])('should display reviewer features for $description', async ({account}) => {
            sessionMock.mockResolvedValueOnce(account);

            renderApp();

            await screen.findByRole('heading', {
                name: 'Solicitudes pendientes de revisión'
            });

            await screen.findByText('No hay solicitudes pendientes de revisión.');

            expect(pendingMock).toHaveBeenCalledTimes(1);
        });

        it('should display the application in the account language', async () => {
            sessionMock.mockResolvedValueOnce({
                ...applicant,
                locale: 'en'
            });

            renderApp();

            await screen.findByRole('heading', {name: 'Role management'});

            expect(await screen.findByRole('button', {name: 'Request teacher role'}))
                .toBeEnabled();
        });
    });

    describe('Personal requests', () => {

        it.each([
            {description: 'a user without roles', account: applicant},
            {description: 'a student', account: student},
            {description: 'an administrator', account: administrator}
        ])('should allow $description to request the teacher role', async ({account}) => {
            sessionMock.mockResolvedValueOnce(account);

            renderApp();

            fireEvent.click(await screen.findByRole('button', {
                name: 'Solicitar rol de profesor'
            }));

            await screen.findByText('Tu solicitud se ha enviado correctamente.');

            expect(requestMock).toHaveBeenCalledTimes(1);
            expect(requestMock).toHaveBeenCalledWith();

            expect(screen.getByText('Tienes una solicitud pendiente de revisión.'))
                .toBeInTheDocument();

            expect(screen.getByText('Pendiente', {exact: true}))
                .toBeInTheDocument();

            expect(screen.queryByRole('button', {name: 'Solicitar rol de profesor'}))
                .not.toBeInTheDocument();
        });

        it('should prevent another request when a pending request already exists', async () => {
            historyMock.mockResolvedValueOnce([pendingRequest]);

            renderApp();

            await screen.findByText('Tienes una solicitud pendiente de revisión.');

            expect(screen.queryByRole('button', {name: 'Solicitar rol de profesor'}))
                .not.toBeInTheDocument();

            expect(requestMock).not.toHaveBeenCalled();
        });

        it('should allow a new request after a previous rejection', async () => {
            historyMock.mockResolvedValueOnce([rejectedRequest]);

            renderApp();

            await screen.findByText('Rechazada', {exact: true});

            expect(screen.getByRole('button', {name: 'Solicitar rol de profesor'}))
                .toBeEnabled();
        });

        it('should display previously reviewed requests', async () => {
            historyMock.mockResolvedValueOnce([
                approvedRequest,
                {
                    ...rejectedRequest,
                    id: '55555555-5555-4555-8555-555555555555'
                }
            ]);

            renderApp();

            await screen.findByText('Aprobada', {exact: true});

            expect(screen.getByText('Rechazada', {exact: true}))
                .toBeInTheDocument();
        });

        it('should display an error when request creation fails', async () => {
            requestMock.mockRejectedValueOnce(
                new ApiError(409, 'TEACHER_ROLE_REQUEST_ALREADY_PENDING')
            );

            renderApp();

            fireEvent.click(await screen.findByRole('button', {
                name: 'Solicitar rol de profesor'
            }));

            expect(await screen.findByRole('alert'))
                .toHaveTextContent('Ya existe una solicitud pendiente.');

            expect(screen.queryByText('Tu solicitud se ha enviado correctamente.'))
                .not.toBeInTheDocument();
        });

        it('should display an error when request history retrieval fails', async () => {
            historyMock.mockRejectedValueOnce(
                new ApiError(500, 'INTERNAL_SERVER_ERROR')
            );

            renderApp();

            expect(await screen.findByRole('alert'))
                .toHaveTextContent('No se ha podido completar la operación.');

            expect(screen.queryByRole('button', {name: 'Solicitar rol de profesor'}))
                .not.toBeInTheDocument();
        });
    });

    describe('Request cancellation', () => {

        it.each([
            {description: 'a user without roles', account: applicant},
            {description: 'a student', account: student},
            {description: 'an administrator', account: administrator}
        ])('should allow $description to cancel their own pending request', async ({account}) => {
            sessionMock.mockResolvedValueOnce(account);
            historyMock.mockResolvedValueOnce([pendingRequest]);
            const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true);

            renderApp();

            fireEvent.click(await screen.findByRole('button', {name: 'Cancelar solicitud'}));

            await screen.findByText('Tu solicitud se ha cancelado correctamente.');

            expect(confirmation).toHaveBeenCalledWith('¿Seguro que quieres cancelar tu solicitud?');
            expect(cancelMock).toHaveBeenCalledTimes(1);
            expect(cancelMock).toHaveBeenCalledWith(pendingRequest.id);
            expect(reviewMock).not.toHaveBeenCalled();
            expect(screen.getByText('Cancelada', {exact: true})).toBeInTheDocument();
            expect(screen.getByText(/^Fecha de cancelación:/).querySelector('time'))
                .toHaveAttribute('datetime', cancelledRequest.cancelledAt);
            expect(screen.queryByRole('button', {name: 'Cancelar solicitud'})).not.toBeInTheDocument();
            expect(screen.queryByText('Tienes una solicitud pendiente de revisión.'))
                .not.toBeInTheDocument();
            expect(screen.getByRole('button', {name: 'Solicitar rol de profesor'})).toBeEnabled();
        });

        it('should require confirmation before cancelling a request', async () => {
            historyMock.mockResolvedValueOnce([pendingRequest]);
            const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(false);

            renderApp();
            fireEvent.click(await screen.findByRole('button', {name: 'Cancelar solicitud'}));

            expect(confirmation).toHaveBeenCalledTimes(1);
            expect(cancelMock).not.toHaveBeenCalled();
            expect(screen.getByText('Pendiente', {exact: true})).toBeInTheDocument();
            expect(screen.getByRole('button', {name: 'Cancelar solicitud'})).toBeEnabled();
        });

        it.each([
            {description: 'an approved request', request: approvedRequest, label: 'Aprobada'},
            {description: 'a rejected request', request: rejectedRequest, label: 'Rechazada'},
            {description: 'a cancelled request', request: cancelledRequest, label: 'Cancelada'}
        ])('should not offer cancellation for $description', async ({request, label}) => {
            historyMock.mockResolvedValueOnce([request]);
            renderApp();
            await screen.findByText(label, {exact: true});

            expect(screen.queryByRole('button', {name: 'Cancelar solicitud'})).not.toBeInTheDocument();
            expect(cancelMock).not.toHaveBeenCalled();
        });

        it('should retain cancelled requests when a new request is submitted', async () => {
            historyMock.mockResolvedValueOnce([pendingRequest]);
            requestMock.mockResolvedValueOnce({
                ...pendingRequest,
                id: '66666666-6666-4666-8666-666666666666',
                createdAt: '2027-01-01T14:00:00.000Z'
            });
            vi.spyOn(window, 'confirm').mockReturnValue(true);

            renderApp();
            fireEvent.click(await screen.findByRole('button', {name: 'Cancelar solicitud'}));
            await screen.findByText('Cancelada', {exact: true});
            fireEvent.click(screen.getByRole('button', {name: 'Solicitar rol de profesor'}));
            await screen.findByText('Tu solicitud se ha enviado correctamente.');

            expect(requestMock).toHaveBeenCalledTimes(1);
            expect(screen.getByText('Cancelada', {exact: true})).toBeInTheDocument();
            expect(screen.getByText('Pendiente', {exact: true})).toBeInTheDocument();
            expect(screen.getByRole('button', {name: 'Cancelar solicitud'})).toBeEnabled();
        });

        it('should display an error without removing a pending request when cancellation fails', async () => {
            historyMock.mockResolvedValueOnce([pendingRequest]);
            cancelMock.mockRejectedValueOnce(new ApiError(409, 'TEACHER_ROLE_REQUEST_NOT_PENDING'));
            vi.spyOn(window, 'confirm').mockReturnValue(true);

            renderApp();
            fireEvent.click(await screen.findByRole('button', {name: 'Cancelar solicitud'}));

            expect(await screen.findByRole('alert'))
                .toHaveTextContent('La solicitud ya no está pendiente. Actualiza los roles y las solicitudes.');
            expect(screen.getByText('Pendiente', {exact: true})).toBeInTheDocument();
            expect(screen.queryByText('Tu solicitud se ha cancelado correctamente.')).not.toBeInTheDocument();
        });

        it('should localize the cancellation controls, status and date in English', async () => {
            sessionMock.mockResolvedValueOnce({...applicant, locale: 'en'});
            historyMock.mockResolvedValueOnce([pendingRequest]);
            const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true);

            renderApp();
            fireEvent.click(await screen.findByRole('button', {name: 'Cancel request'}));
            await screen.findByText('Your request has been cancelled successfully.');

            expect(confirmation).toHaveBeenCalledWith('Are you sure you want to cancel your request?');
            expect(screen.getByText('Cancelled', {exact: true})).toBeInTheDocument();
            expect(screen.getByText(/^Cancellation date:/)).toBeInTheDocument();
            expect(screen.getByRole('button', {name: 'Request teacher role'})).toBeEnabled();
        });
    });

    describe('Request review', () => {

        beforeEach(() => {
            sessionMock.mockResolvedValue(teacher);
            pendingMock.mockResolvedValue([requestForReview]);
        });

        it('should display the requester username and institution', async () => {
            renderApp();

            await screen.findByRole('heading', {name: 'teacher_applicant'});

            expect(screen.getByText('Example University'))
                .toBeInTheDocument();
        });

        it.each([
            {
                decision: 'APPROVED',
                button: 'Aprobar',
                message: 'La solicitud se ha aprobado correctamente.'
            },
            {
                decision: 'REJECTED',
                button: 'Rechazar',
                message: 'La solicitud se ha rechazado correctamente.'
            }
        ] as const)('should submit the confirmed decision $decision', async ({
            decision, button, message
        }) => {

            const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true);

            reviewMock.mockResolvedValueOnce({
                ...requestForReview,
                status: decision,
                reviewedAt: '2027-01-01T13:00:00.000Z'
            });

            renderApp();

            fireEvent.click(await screen.findByRole('button', {name: button}));

            await screen.findByText(message);

            expect(confirmation).toHaveBeenCalledTimes(1);
            expect(reviewMock).toHaveBeenCalledTimes(1);
            expect(reviewMock).toHaveBeenCalledWith(requestForReview.id, decision);

            expect(screen.queryByRole('heading', {name: 'teacher_applicant'}))
                .not.toBeInTheDocument();

            expect(screen.getByText('No hay solicitudes pendientes de revisión.'))
                .toBeInTheDocument();
        });

        it('should require confirmation before approving a request', async () => {
            const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(false);

            renderApp();

            fireEvent.click(await screen.findByRole('button', {name: 'Aprobar'}));

            expect(confirmation).toHaveBeenCalledWith(
                expect.stringContaining('Example University')
            );

            expect(reviewMock).not.toHaveBeenCalled();

            expect(screen.getByRole('heading', {name: 'teacher_applicant'}))
                .toBeInTheDocument();
        });

        it.each([
            {
                code: 'TEACHER_ROLE_REQUEST_ALREADY_REVIEWED',
                message: 'La solicitud ya ha sido revisada.'
            },
            {
                code: 'TEACHER_ROLE_REQUEST_NOT_PENDING',
                message: 'La solicitud ya no está pendiente. Actualiza los roles y las solicitudes.'
            }
        ])('should display the review error $code without removing the pending request', async ({code, message}) => {
            vi.spyOn(window, 'confirm').mockReturnValue(true);
            reviewMock.mockRejectedValueOnce(new ApiError(409, code));

            renderApp();

            fireEvent.click(await screen.findByRole('button', {name: 'Aprobar'}));

            expect(await screen.findByRole('alert'))
                .toHaveTextContent(message);

            expect(screen.getByRole('heading', {name: 'teacher_applicant'}))
                .toBeInTheDocument();
        });

        it('should display an error when pending request retrieval fails', async () => {
            pendingMock.mockRejectedValueOnce(
                new ApiError(403, 'INSUFFICIENT_PERMISSIONS')
            );

            renderApp();

            expect(await screen.findByRole('alert'))
                .toHaveTextContent('No tienes permisos para realizar esta operación.');

            expect(screen.queryByRole('button', {name: 'Aprobar'}))
                .not.toBeInTheDocument();

            expect(reviewMock).not.toHaveBeenCalled();
        });
    });

    describe('Session refresh', () => {

        it('should retrieve updated roles and requests without signing in again', async () => {
            sessionMock
                .mockResolvedValueOnce(student)
                .mockResolvedValueOnce(teacher);

            historyMock
                .mockResolvedValueOnce([pendingRequest])
                .mockResolvedValueOnce([approvedRequest]);

            renderApp();

            await screen.findByText('Tienes una solicitud pendiente de revisión.');

            fireEvent.click(screen.getByRole('button', {
                name: 'Actualizar roles y solicitudes'
            }));

            await screen.findByText('Ya tienes asignado el rol de profesor.');
            await screen.findByText('Aprobada', {exact: true});

            expect(screen.getByText('Estudiante', {exact: true}))
                .toBeInTheDocument();

            expect(screen.getByText('Profesor', {exact: true}))
                .toBeInTheDocument();

            expect(sessionMock).toHaveBeenCalledTimes(2);
            expect(historyMock).toHaveBeenCalledTimes(2);
            expect(pendingMock).toHaveBeenCalledTimes(1);

            expect(screen.queryByRole('button', {name: 'Solicitar rol de profesor'}))
                .not.toBeInTheDocument();
        });
    });
});