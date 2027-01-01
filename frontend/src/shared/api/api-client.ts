// Represents an unsuccessful API response
export class ApiError extends Error {

    readonly status: number;
    readonly code: string;

    constructor(status: number, code: string) {
        super(code);
        this.name = 'ApiError';
        this.status = status;
        this.code = code;
    }
}

// Extracts a standard error code from an API response
async function getErrorCode(response: Response): Promise<string> {

    const body: unknown = await response.json().catch(() => null);

    if (typeof body === 'object'
        && body !== null
        && 'code' in body
        && typeof body.code === 'string') {
        return body.code;
    }

    return 'UNEXPECTED_RESPONSE';
}

// Sends requests to the same-origin API
async function request(
    path: string,
    method: 'GET' | 'POST' | 'PATCH',
    body?: object
): Promise<Response> {

    const headers = new Headers({
        Accept: 'application/json'
    });

    const options: RequestInit = {
        method,
        headers,
        credentials: 'same-origin'
    };

    if (body !== undefined) {
        headers.set('Content-Type', 'application/json');
        options.body = JSON.stringify(body);
    }

    const response = await fetch(path, options);

    if (!response.ok) {
        throw new ApiError(
            response.status,
            await getErrorCode(response)
        );
    }

    return response;
}

// Retrieves JSON data from the API
export async function getJson<T>(path: string): Promise<T> {
    const response = await request(path, 'GET');
    return response.json() as Promise<T>;
}

// Sends JSON data and retrieves a JSON response
export async function postJson<T>(path: string, body: object): Promise<T> {
    const response = await request(path, 'POST', body);
    return response.json() as Promise<T>;
}

// Updates data and retrieves a JSON response
export async function patchJson<T>(path: string, body: object): Promise<T> {
    const response = await request(path, 'PATCH', body);
    return response.json() as Promise<T>;
}

// Sends a POST request that does not require a response body
export async function postWithoutResponse(path: string): Promise<void> {
    await request(path, 'POST');
}