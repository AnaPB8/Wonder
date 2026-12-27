import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';

import {
    ApiError, getJson, postJson, postWithoutResponse
} from '../../../shared/api/api-client';

const fetchMock = vi.fn<typeof fetch>();

const path = '/api/example';
const input = {username: 'example_user'};
const output = {code: 'SUCCESS'};

beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('API client', () => {

    describe('Successful requests', () => {

        it.each([
            {
                description: 'GET request',
                method: 'GET',
                execute: () => getJson(path),
                body: undefined,
                response: () => new Response(JSON.stringify(output), {status: 200}),
                expected: output
            },
            {
                description: 'POST request with JSON',
                method: 'POST',
                execute: () => postJson(path, input),
                body: input,
                response: () => new Response(JSON.stringify(output), {status: 201}),
                expected: output
            },
            {
                description: 'POST request without response body',
                method: 'POST',
                execute: () => postWithoutResponse(path),
                body: undefined,
                response: () => new Response(null, {status: 204}),
                expected: undefined
            }
        ])('should send a valid $description', async ({
            execute, method, body, response, expected
        }) => {

            fetchMock.mockResolvedValueOnce(response());

            await expect(execute()).resolves.toEqual(expected);

            expect(fetchMock).toHaveBeenCalledTimes(1);

            const [requestPath, options] = fetchMock.mock.calls[0] ?? [];
            const headers = new Headers(options?.headers);

            expect(requestPath).toBe(path);
            expect(options?.method).toBe(method);
            expect(options?.credentials).toBe('same-origin');
            expect(headers.get('Accept')).toBe('application/json');

            expect(headers.get('Content-Type')).toBe(
                body === undefined ? null : 'application/json'
            );

            expect(options?.body).toBe(
                body === undefined ? undefined : JSON.stringify(body)
            );
        });

        it('should ignore the response body when no response is required', async () => {
            fetchMock.mockResolvedValueOnce(new Response('Not JSON', {status: 200}));

            await expect(postWithoutResponse(path)).resolves.toBeUndefined();
        });
    });

    describe('HTTP error handling', () => {

        it.each([
            {method: 'GET', execute: () => getJson(path)},
            {method: 'POST', execute: () => postJson(path, input)},
            {method: 'POST without response', execute: () => postWithoutResponse(path)}
        ])('should propagate an API error from $method', async ({execute}) => {

            fetchMock.mockResolvedValueOnce(new Response(
                JSON.stringify({code: 'FORBIDDEN'}),
                {status: 403}
            ));

            const request = execute();

            await expect(request).rejects.toBeInstanceOf(ApiError);

            await expect(request).rejects.toMatchObject({
                name: 'ApiError',
                status: 403,
                code: 'FORBIDDEN',
                message: 'FORBIDDEN'
            });
        });

        it.each([
            {description: 'missing error code', body: '{}'},
            {description: 'numeric error code', body: '{"code":123}'},
            {description: 'null error code', body: '{"code":null}'},
            {description: 'JSON null', body: 'null'},
            {description: 'JSON array', body: '[]'},
            {description: 'JSON string', body: '"unexpected"'},
            {description: 'malformed JSON', body: '{invalid'},
            {description: 'empty response body', body: null}
        ])('should handle $description', async ({body}) => {

            fetchMock.mockResolvedValueOnce(new Response(body, {status: 500}));

            await expect(getJson(path)).rejects.toMatchObject({
                name: 'ApiError',
                status: 500,
                code: 'UNEXPECTED_RESPONSE'
            });
        });

        it('should propagate network failures', async () => {
            const error = new TypeError('Example network failure');

            fetchMock.mockRejectedValueOnce(error);

            await expect(getJson(path)).rejects.toBe(error);
        });

        it.each([
            {method: 'GET', execute: () => getJson(path)},
            {method: 'POST', execute: () => postJson(path, input)}
        ])('should reject invalid JSON in a successful $method response', async ({execute}) => {

            fetchMock.mockResolvedValueOnce(new Response('Invalid JSON', {status: 200}));

            await expect(execute()).rejects.toBeInstanceOf(SyntaxError);
        });
    });
});