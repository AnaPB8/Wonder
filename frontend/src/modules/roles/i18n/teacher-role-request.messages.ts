import {type Locale} from '../../../shared/i18n/messages';

const es = {
    title: 'Gestión de roles',
    backToDashboard: 'Volver al panel principal',
    refresh: 'Actualizar roles y solicitudes',
    currentRoles: 'Mis roles',
    noRoles: 'Todavía no tienes ningún rol asignado.',
    roles: {
        STUDENT: 'Estudiante',
        TEACHER: 'Profesor',
        ADMIN: 'Administrador'
    },
    ownRequests: 'Mis solicitudes de profesor',
    requestRole: 'Solicitar rol de profesor',
    teacherRoleAssigned: 'Ya tienes asignado el rol de profesor.',
    requestPending: 'Tienes una solicitud pendiente de revisión.',
    emptyHistory: 'Todavía no has solicitado el rol de profesor.',
    pendingRequests: 'Solicitudes pendientes de revisión',
    emptyPendingRequests: 'No hay solicitudes pendientes de revisión.',
    loadingRequests: 'Cargando solicitudes...',
    processing: 'Procesando solicitud...',
    createdAt: 'Fecha de solicitud',
    reviewedAt: 'Fecha de revisión',
    cancelledAt: 'Fecha de cancelación',
    statuses: {
        PENDING: 'Pendiente',
        APPROVED: 'Aprobada',
        REJECTED: 'Rechazada',
        CANCELLED: 'Cancelada'
    },
    approve: 'Aprobar',
    reject: 'Rechazar',
    cancel: 'Cancelar solicitud',
    confirmCancellation: '¿Seguro que quieres cancelar tu solicitud?',
    confirmApproval: (username: string, institution: string) =>
        `¿Has comprobado que ${username} pertenece al profesorado de ${institution} y quieres aprobar su solicitud?`,
    confirmRejection: (username: string) =>
        `¿Seguro que quieres rechazar la solicitud de ${username}?`,
    requestCreated: 'Tu solicitud se ha enviado correctamente.',
    requestApproved: 'La solicitud se ha aprobado correctamente.',
    requestRejected: 'La solicitud se ha rechazado correctamente.',
    requestCancelled: 'Tu solicitud se ha cancelado correctamente.',
    errors: {
        AUTHENTICATION_REQUIRED: 'La sesión ya no es válida. Actualiza los roles y las solicitudes.',
        INSUFFICIENT_PERMISSIONS: 'No tienes permisos para realizar esta operación.',
        TEACHER_ROLE_ALREADY_ASSIGNED: 'El usuario ya tiene asignado el rol de profesor.',
        TEACHER_ROLE_REQUEST_ALREADY_PENDING: 'Ya existe una solicitud pendiente.',
        TEACHER_ROLE_REQUEST_NOT_FOUND: 'La solicitud no está disponible.',
        TEACHER_ROLE_REQUEST_ALREADY_REVIEWED: 'La solicitud ya ha sido revisada.',
        TEACHER_ROLE_REQUEST_NOT_PENDING: 'La solicitud ya no está pendiente. Actualiza los roles y las solicitudes.',
        TEACHER_ROLE_REQUESTER_UNAVAILABLE: 'La cuenta del solicitante no está disponible.',
        INVALID_TEACHER_ROLE_REQUEST_INPUT: 'La solicitud contiene datos no válidos.',
        INVALID_TEACHER_ROLE_REVIEW_INPUT: 'La revisión contiene datos no válidos.',
        INVALID_TEACHER_ROLE_CANCELLATION_INPUT: 'La cancelación contiene datos no válidos.',
        UNEXPECTED_ERROR: 'No se ha podido completar la operación. Inténtalo de nuevo.'
    }
};

const en: typeof es = {
    title: 'Role management',
    backToDashboard: 'Back to dashboard',
    refresh: 'Refresh roles and requests',
    currentRoles: 'My roles',
    noRoles: 'You do not have any assigned roles yet.',
    roles: {
        STUDENT: 'Student',
        TEACHER: 'Teacher',
        ADMIN: 'Administrator'
    },
    ownRequests: 'My teacher role requests',
    requestRole: 'Request teacher role',
    teacherRoleAssigned: 'You already have the teacher role.',
    requestPending: 'You have a request awaiting review.',
    emptyHistory: 'You have not requested the teacher role yet.',
    pendingRequests: 'Pending requests for review',
    emptyPendingRequests: 'There are no pending requests for review.',
    loadingRequests: 'Loading requests...',
    processing: 'Processing request...',
    createdAt: 'Request date',
    reviewedAt: 'Review date',
    cancelledAt: 'Cancellation date',
    statuses: {
        PENDING: 'Pending',
        APPROVED: 'Approved',
        REJECTED: 'Rejected',
        CANCELLED: 'Cancelled'
    },
    approve: 'Approve',
    reject: 'Reject',
    cancel: 'Cancel request',
    confirmCancellation: 'Are you sure you want to cancel your request?',
    confirmApproval: (username: string, institution: string) =>
        `Have you verified that ${username} is a teacher at ${institution}, and do you want to approve their request?`,
    confirmRejection: (username: string) =>
        `Are you sure you want to reject the request from ${username}?`,
    requestCreated: 'Your request has been submitted successfully.',
    requestApproved: 'The request has been approved successfully.',
    requestRejected: 'The request has been rejected successfully.',
    requestCancelled: 'Your request has been cancelled successfully.',
    errors: {
        AUTHENTICATION_REQUIRED: 'The session is no longer valid. Refresh your roles and requests.',
        INSUFFICIENT_PERMISSIONS: 'You do not have permission to perform this operation.',
        TEACHER_ROLE_ALREADY_ASSIGNED: 'The user already has the teacher role.',
        TEACHER_ROLE_REQUEST_ALREADY_PENDING: 'A pending request already exists.',
        TEACHER_ROLE_REQUEST_NOT_FOUND: 'The request is not available.',
        TEACHER_ROLE_REQUEST_ALREADY_REVIEWED: 'The request has already been reviewed.',
        TEACHER_ROLE_REQUEST_NOT_PENDING: 'The request is no longer pending. Refresh your roles and requests.',
        TEACHER_ROLE_REQUESTER_UNAVAILABLE: 'The requester account is not available.',
        INVALID_TEACHER_ROLE_REQUEST_INPUT: 'The request contains invalid data.',
        INVALID_TEACHER_ROLE_REVIEW_INPUT: 'The review contains invalid data.',
        INVALID_TEACHER_ROLE_CANCELLATION_INPUT: 'The cancellation contains invalid data.',
        UNEXPECTED_ERROR: 'The operation could not be completed. Please try again.'
    }
};

export const teacherRoleRequestMessages: Record<Locale, typeof es> = {es, en};