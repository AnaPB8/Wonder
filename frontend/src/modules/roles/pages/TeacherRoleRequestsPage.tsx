import {useEffect, useState} from 'react';
import {Link, Navigate} from 'react-router';

import {
    requestTeacherRole,
    getOwnTeacherRoleRequests,
    getPendingTeacherRoleRequests,
    reviewTeacherRoleRequest,
    cancelTeacherRoleRequest,
    type TeacherRoleRequest,
    type PendingTeacherRoleRequest,
    type TeacherRoleReviewDecision
} from '../api/teacher-role-request.api';
import {teacherRoleRequestMessages} from '../i18n/teacher-role-request.messages';
import {useAuth} from '../../auth/context/auth-context';
import {type SessionUser} from '../../auth/api/auth.api';
import {useLanguage} from '../../../shared/i18n/language-context';
import {type Locale} from '../../../shared/i18n/messages';
import {ApiError} from '../../../shared/api/api-client';

import styles from './TeacherRoleRequestsPage.module.css';
import formStyles from '../../auth/components/AuthForm.module.css';

type RequestErrorCode = keyof typeof teacherRoleRequestMessages.es.errors;

type RequestListState<T> =
    | {status: 'loading'}
    | {status: 'error'; error: RequestErrorCode}
    | {status: 'ready'; requests: T[]};

type SuccessMessage = 'requestCreated' | 'requestApproved' | 'requestRejected' | 'requestCancelled';

interface TeacherRoleRequestsContentProps {
    readonly user: SessionUser;
    readonly refreshSession: () => void;
}

// Maps API errors to localized messages
function getErrorCode(error: unknown): RequestErrorCode {

    if (error instanceof ApiError
        && Object.prototype.hasOwnProperty.call(
            teacherRoleRequestMessages.es.errors, error.code
        )) {
        return error.code as RequestErrorCode;
    }

    return 'UNEXPECTED_ERROR';
}

// Formats server dates according to the interface language
function formatDate(value: string, locale: Locale): string {
    return new Date(value).toLocaleString(locale === 'es' ? 'es-ES' : 'en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short'
    });
}

// Displays teacher role management for the authenticated user
export function TeacherRoleRequestsPage() {

    const {state, retrySession} = useAuth();

    if (state.status !== 'authenticated') {
        return <Navigate to="/login" replace/>;
    }

    return (
        <TeacherRoleRequestsContent
            key={state.user.userId}
            user={state.user}
            refreshSession={retrySession}
        />
    );
}

// Manages personal requests and requests available for review
function TeacherRoleRequestsContent({
    user,
    refreshSession
}: TeacherRoleRequestsContentProps) {

    const {locale} = useLanguage();
    const messages = teacherRoleRequestMessages[locale];

    const hasTeacherRole = user.roles.includes('TEACHER');
    const canReview = hasTeacherRole || user.roles.includes('ADMIN');

    const [ownRequests, setOwnRequests] = useState<RequestListState<TeacherRoleRequest>>({
        status: 'loading'
    });

    const [pendingRequests, setPendingRequests] = useState<RequestListState<PendingTeacherRoleRequest>>({
        status: 'loading'
    });

    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<RequestErrorCode | null>(null);
    const [success, setSuccess] = useState<SuccessMessage | null>(null);

    // Retrieves personal requests and, when authorized, pending requests
    useEffect(() => {
        let active = true;

        void getOwnTeacherRoleRequests().then(
            requests => {
                if (active) {
                    setOwnRequests({status: 'ready', requests});
                }
            },
            (error: unknown) => {
                if (active) {
                    setOwnRequests({status: 'error', error: getErrorCode(error)});
                }
            }
        );

        if (canReview) {
            void getPendingTeacherRoleRequests().then(
                requests => {
                    if (active) {
                        setPendingRequests({status: 'ready', requests});
                    }
                },
                (error: unknown) => {
                    if (active) {
                        setPendingRequests({status: 'error', error: getErrorCode(error)});
                    }
                }
            );
        }

        // Prevents outdated requests from updating an unmounted component
        return () => {
            active = false;
        };

    }, [canReview]);

    const hasPendingRequest = ownRequests.status === 'ready'
        && ownRequests.requests.some(request => request.status === 'PENDING');

    // Submits a request without modifying the user's current roles
    async function handleRequest(): Promise<void> {

        if (submitting || hasTeacherRole || hasPendingRequest
            || ownRequests.status !== 'ready') {
            return;
        }

        setSubmitting(true);
        setError(null);
        setSuccess(null);

        try {
            const request = await requestTeacherRole();

            setOwnRequests(current => current.status === 'ready'
                ? {
                    status: 'ready',
                    requests: [request, ...current.requests]
                }
                : current);

            setSuccess('requestCreated');
        } catch (error) {
            setError(getErrorCode(error));
        } finally {
            setSubmitting(false);
        }
    }

    // Cancels a personal pending request after explicit confirmation
    async function handleCancel(request: TeacherRoleRequest): Promise<void> {

        if (submitting || request.status !== 'PENDING') {
            return;
        }

        if (!window.confirm(messages.confirmCancellation)) {
            return;
        }

        setSubmitting(true);
        setError(null);
        setSuccess(null);

        try {
            const cancelledRequest = await cancelTeacherRoleRequest(request.id);

            setOwnRequests(current => current.status === 'ready'
                ? {
                    status: 'ready',
                    requests: current.requests.map(item => item.id === request.id
                        ? cancelledRequest
                        : item)
                }
                : current);

            setSuccess('requestCancelled');
        } catch (error) {
            setError(getErrorCode(error));
        } finally {
            setSubmitting(false);
        }
    }

    // Reviews a pending request after explicit confirmation
    async function handleReview(
        request: PendingTeacherRoleRequest,
        decision: TeacherRoleReviewDecision
    ): Promise<void> {

        if (submitting || !canReview) {
            return;
        }

        const confirmation = decision === 'APPROVED'
            ? messages.confirmApproval(
                request.requester.username,
                request.requester.institution.name
            )
            : messages.confirmRejection(request.requester.username);

        if (!window.confirm(confirmation)) {
            return;
        }

        setSubmitting(true);
        setError(null);
        setSuccess(null);

        try {
            await reviewTeacherRoleRequest(request.id, decision);

            setPendingRequests(current => current.status === 'ready'
                ? {
                    status: 'ready',
                    requests: current.requests.filter(item => item.id !== request.id)
                }
                : current);

            setSuccess(decision === 'APPROVED'
                ? 'requestApproved'
                : 'requestRejected');
        } catch (error) {
            setError(getErrorCode(error));
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <main className={styles.layout}>

            <div className={styles.navigation}>
                <Link to="/dashboard">{messages.backToDashboard}</Link>

                <button
                    className={styles.secondaryButton}
                    type="button"
                    disabled={submitting}
                    onClick={refreshSession}
                >
                    {messages.refresh}
                </button>
            </div>

            <h1 className={styles.title}>{messages.title}</h1>

            <section className={styles.panel} aria-labelledby="current-roles-title">
                <h2 id="current-roles-title">{messages.currentRoles}</h2>

                {user.roles.length === 0 ? (
                    <p>{messages.noRoles}</p>
                ) : (
                    <ul className={styles.roles}>
                        {user.roles.map(role => (
                            <li key={role}>{messages.roles[role]}</li>
                        ))}
                    </ul>
                )}
            </section>

            <section className={styles.panel} aria-labelledby="own-requests-title">
                <h2 id="own-requests-title">{messages.ownRequests}</h2>

                {hasTeacherRole && (
                    <p>{messages.teacherRoleAssigned}</p>
                )}

                {!hasTeacherRole && hasPendingRequest && (
                    <p>{messages.requestPending}</p>
                )}

                {!hasTeacherRole && !hasPendingRequest
                    && ownRequests.status === 'ready' && (
                    <div className={styles.actions}>
                        <button
                            className={formStyles.submit}
                            type="button"
                            disabled={submitting}
                            onClick={handleRequest}
                        >
                            {messages.requestRole}
                        </button>
                    </div>
                )}

                {ownRequests.status === 'loading' && (
                    <p role="status">{messages.loadingRequests}</p>
                )}

                {ownRequests.status === 'error' && (
                    <p className={formStyles.error} role="alert">
                        {messages.errors[ownRequests.error]}
                    </p>
                )}

                {ownRequests.status === 'ready' && ownRequests.requests.length === 0 && (
                    <p>{messages.emptyHistory}</p>
                )}

                {ownRequests.status === 'ready' && ownRequests.requests.length > 0 && (
                    <ul className={styles.requests}>
                        {ownRequests.requests.map(request => (
                            <li className={styles.request} key={request.id}>

                                <p>
                                    <strong>{messages.statuses[request.status]}</strong>
                                </p>

                                <p>
                                    {messages.createdAt}: {' '}
                                    <time dateTime={request.createdAt}>
                                        {formatDate(request.createdAt, locale)}
                                    </time>
                                </p>

                                {request.reviewedAt !== null && (
                                    <p>
                                        {messages.reviewedAt}: {' '}
                                        <time dateTime={request.reviewedAt}>
                                            {formatDate(request.reviewedAt, locale)}
                                        </time>
                                    </p>
                                )}

                                {request.cancelledAt !== null && (
                                    <p>
                                        {messages.cancelledAt}: {' '}
                                        <time dateTime={request.cancelledAt}>
                                            {formatDate(request.cancelledAt, locale)}
                                        </time>
                                    </p>
                                )}

                                {request.status === 'PENDING' && (
                                    <div className={styles.actions}>
                                        <button
                                            className={styles.secondaryButton}
                                            type="button"
                                            disabled={submitting}
                                            onClick={() => handleCancel(request)}
                                        >
                                            {messages.cancel}
                                        </button>
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            {canReview && (
                <section className={styles.panel} aria-labelledby="pending-requests-title">

                    <h2 id="pending-requests-title">{messages.pendingRequests}</h2>

                    {pendingRequests.status === 'loading' && (
                        <p role="status">{messages.loadingRequests}</p>
                    )}

                    {pendingRequests.status === 'error' && (
                        <p className={formStyles.error} role="alert">
                            {messages.errors[pendingRequests.error]}
                        </p>
                    )}

                    {pendingRequests.status === 'ready'
                        && pendingRequests.requests.length === 0 && (
                        <p>{messages.emptyPendingRequests}</p>
                    )}

                    {pendingRequests.status === 'ready'
                        && pendingRequests.requests.length > 0 && (

                        <ul className={styles.requests}>
                            {pendingRequests.requests.map(request => (
                                <li className={styles.request} key={request.id}>

                                    <h3>{request.requester.username}</h3>

                                    <p>{request.requester.institution.name}</p>

                                    <p>
                                        {messages.createdAt}: {' '}
                                        <time dateTime={request.createdAt}>
                                            {formatDate(request.createdAt, locale)}
                                        </time>
                                    </p>

                                    <div className={styles.actions}>
                                        <button
                                            className={formStyles.submit}
                                            type="button"
                                            disabled={submitting}
                                            onClick={() => handleReview(request, 'APPROVED')}
                                        >
                                            {messages.approve}
                                        </button>

                                        <button
                                            className={styles.secondaryButton}
                                            type="button"
                                            disabled={submitting}
                                            onClick={() => handleReview(request, 'REJECTED')}
                                        >
                                            {messages.reject}
                                        </button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            )}

            {submitting && (
                <p role="status">{messages.processing}</p>
            )}

            {success !== null && (
                <p className={styles.notice} role="status">
                    {messages[success]}
                </p>
            )}

            {error !== null && (
                <p className={`${styles.notice} ${formStyles.error}`} role="alert">
                    {messages.errors[error]}
                </p>
            )}

        </main>
    );
}