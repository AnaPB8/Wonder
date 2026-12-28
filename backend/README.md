# Wonder — Backend

Backend application for Wonder, a gamified web platform for educational environments.

## Technologies

- Node.js
- Express
- TypeScript
- PostgreSQL (Neon)
- Prisma
- Zod
- Argon2
- Nodemailer
- ESLint
- Vitest
- Supertest

## Architecture

The backend follows a modular monolithic architecture, which separates domain-specific functionality from shared application infrastructure.

The communication with the frontend is performed via a REST API.

The main areas of the backend include:

- `src/modules/`: Domain-specific functionality, including authentication.
- `src/shared/`: Reusable infrastructure and services, including database access, security and email delivery as of yet.
- `src/scripts/`: Development and maintenance scripts.
- `prisma/`: Database schema and migration history.

Dependency injection is used where appropriate with the purpose of reducing coupling and facilitating automated testing.

## Implemented Functionality

### Authentication

The authentication module currently provides:

- User registration
- Institution selection during said registration
- Email verification
- Verification email resending
- User login and logout
- Server-side session management
- Authentication middleware
- Registration and authentication input validation

Public registration creates student accounts only. The newly registered accounts remain pending until email verification has been completed.

The institution selection establishes an institutional affiliation, but it does NOT independently verify institutional membership.

### Security

The authentication module integrates several security mechanisms, which include:

- Argon2id password hashing
- Application-level encryption of sensitive personal data
- Blind indexes for exact-match identifier searches
- Cryptographically secure email verification tokens
- Server-side sessions using HttpOnly cookies
- Cross-Site Request Forgery (CSRF) protection
- Rate limiting
- Generic error responses where appropriate to mitigate account enumeration

For further details about the shared security infrastructure, please do refer to the [Security Infrastructure Documentation](./src/shared/security/README.md)

### Email Delivery

Email delivery follows a provider-based architecture. This allows the authentication module to remain independent of the underlying email transport implementation.

SMTP delivery is implemented using Nodemailer.

The email delivery has been validated by using Mailpit and Gmail SMTP during development. The production email provider is still to be determined.

## Getting Started

### Prerequisites

- Node.js 22
- npm
- PostgreSQL database connection
- SMTP configuration for the email delivery

### Installation

From the `backend` directory:

```bash
npm ci
```

### Environment Configuration

Create a `.env` file inside the `backend` directory, using `.env.example` as a reference.

Then, configure the required environment variables:

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | Direct PostgreSQL connection string used by Prisma for configuration and migration operations. |
| `DATABASE_URL_POOLED` | Pooled PostgreSQL connection string used for application database access. |
| `SMTP_HOST` | SMTP server hostname. |
| `SMTP_PORT` | SMTP server port (465 or 587). |
| `SMTP_USERNAME` | SMTP authentication username. |
| `SMTP_PASSWORD` | SMTP authentication password or application-specific password. |
| `SMTP_FROM` | Sender email address. |
| `APPLICATION_URL` | Frontend application URL that is used to generate email verification links. |

For local development, the URL of the application is:

```text
http://localhost:5173
```

**NOTE: Never commit `.env` files or any other file containing real environment variables, database credentials, SMTP credentials or cryptographic key material.**

### Cryptographic Configuration

The backend of the application requires a separate local cryptographic configuration file for development.

To generate this configuration when setting up a new development environment:

```bash
npm run keys:generate
```
The local configuration is stored in `.env.keys.local`, which must remain excluded from version control (by means of the `.gitignore` file, for instance).

Existing cryptographic keys must be preserved while working with data encrypted using them.

The local key provider is intended exclusively for development and testing. A production key management solution remains to be selected.

### Prisma Client Generation

To generate the Prisma Client (to be done only after configuring the required environment variables):

```bash
npx prisma generate
```

### Development

Start the backend development server:

```bash
npm run dev
```

The REST API will be available at `http://localhost:3000`.

To verify that the server is running, access:

```text
http://localhost:3000/api/health
```

The endpoint should return:

```json
{
  "status": "ok",
  "application": "Wonder API"
}
```

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server. |
| `npm run build` | Compile TypeScript into JavaScript. |
| `npm start` | Execute the compiled application entry point. |
| `npm run typecheck` | Check TypeScript types without compiling. |
| `npm run lint` | Run ESLint. |
| `npm test` | Run automated tests with Vitest. |
| `npm test -- --coverage` | Run automated tests and generate coverage reports. |
| `npm run keys:generate` | Generate local development cryptographic configuration. |

Production deployment and startup configuration remain pending as of yet.

## Database

Wonder uses PostgreSQL hosted on Neon, with Prisma as its ORM.

The database schema is defined in `prisma/schema.prisma`, and schema changes are managed through Prisma migrations.

The database separates general user information, password credentials, encrypted personal information and authentication-related records according to their respective responsibilities.

It is to be noted that sensitive personal data is encrypted before persistence, and that passwords are stored as cryptographic hashes.

The Prisma Client is injected into application services to facilitate testability and reduce coupling.

The database connection can be verified by using:

```bash
npx tsx src/scripts/check-db.ts
```

Any database migrations done must be applied to the intended development database before using functionality that depends on the corresponding schema.

At least one institution must be available in the database for user registration to be possible to be completed.

## REST API

### Health

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/api/health` | Checks the application availability. |

### Authentication

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/api/auth/institutions` | Retrieve institutions available for public registration. |
| POST | `/api/auth/register` | Submit a user registration request. |
| POST | `/api/auth/verify-email` | Confirm an email verification request. |
| POST | `/api/auth/resend-verification` | Request a new verification email. |
| POST | `/api/auth/login` | Authenticate a user and establish a session. |
| GET | `/api/auth/session` | Retrieve the current authenticated session. |
| POST | `/api/auth/logout` | Terminate the current authenticated session. |

Note that authentication sessions are managed server-side and persisted in the database. Session tokens are transmitted through HttpOnly cookies, while only their cryptographic hashes are stored in the database. Authentication tokens are not stored in the browser's local storage.

## Testing

The backend tests use Vitest and Supertest to validate individual components, application services and HTTP endpoints.

The test suite includes unit and integration tests covering:

- Authentication and registration
- Input validation and normalization
- Password hashing
- Cryptographic operations
- Key management
- Email verification and delivery
- Session management
- Authentication middleware
- API error handling
- Rate limiting

Run the tests using:

```bash
npm test
```

### Code Coverage

The code coverage is collected using the V8 coverage provider.

To generate coverage reports use:

```bash
npm test -- --coverage
```

These coverage reports are generated in the `coverage/` directory.

The LCOV reports are used by the continuous integration workflow to provide coverage information to SonarQube Cloud.

## Development Status

Currently, the authentication module provides the foundation for user identity management in Wonder.

Role-based authorization, teacher approval, resource ownership checks and production-specific security and deployment configuration remain pending.