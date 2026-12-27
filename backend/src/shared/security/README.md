
# Security Infrastructure

## Overview

This is the directory that contains the shared cryptographic infrastructure of Wonder.

Its purpose is to provide reusable security services while maintaining a clear separation between cryptographic operations, key management, configuration and application-specific business logic.

The infrastructure follows a provider-based architecture to facilitate maintainability, testability and future integration with external key management services.

It is important to note that, although this directory primarily contains shared cryptographic infrastructure, this document also describes security mechanisms implemented within the authentication module and other areas of the backend.

## Security Principles

The implementation follows these principles:

- Separation of responsibilities.
- Dependency inversion through provider interfaces.
- Cryptographic key separation.
- Cryptographically secure random key generation.
- Authenticated encryption.
- Data minimization.
- Defense in depth.
- Fail-closed initialization.
- Environment isolation.
- Best-effort clearing of plaintext key buffers.
- Confidential error handling.

The security must rely on the protection of cryptographic keys rather than on the secrecy of the algorithms or their implementation.

## Directory Structure

```text
security/
├── providers/
│   └── local-key.provider.ts
├── blind-index.ts
├── encryption.ts
├── envelope-encryption.ts
├── key-config.ts
├── key-management.ts
├── security-services.ts
└── README.md
```

## Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `encryption.ts` | Symmetric key generation, authenticated encryption and decryption. |
| `key-management.ts` | Key provider contracts, key validation and Base64 decoding. |
| `envelope-encryption.ts` | User-specific data encryption and DEK lifecycle coordination. |
| `blind-index.ts` | Generation of keyed indexes for exact-match searches. |
| `key-config.ts` | Loading and structural validation of cryptographic configuration. |
| `security-services.ts` | Initialization of the shared cryptographic services. |
| `local-key.provider.ts` | Local key management for development and testing. |

## Authenticated Encryption

Sensitive data encryption is implemented using AES-256-GCM through the Node.js cryptographic library.

The implementation uses:

- 256-bit encryption keys.
- Random 96-bit initialization vectors (IVs).
- 128-bit authentication tags.
- Additional Authenticated Data (AAD).
- A versioned binary encryption format.

AES-GCM provides confidentiality and integrity protection for encrypted data.

Additional Authenticated Data binds encrypted information to its intended context without including that context in the encrypted plaintext.

The versioned format supports future changes to the encryption representation.

## Envelope Encryption

Wonder uses application-level envelope encryption for sensitive user information.

Two types of encryption keys are involved:

### Data Encryption Key (DEK)

A DEK is a cryptographically generated 256-bit key associated with an individual user.

It is used to encrypt sensitive fields belonging to that user.

Different authenticated contexts are used to bind encrypted information to its corresponding user and field.

Currently, envelope encryption is used to protect user email addresses and optional academic identifiers before they are persisted in the database.

### Key Encryption Key (KEK)

A KEK is used to protect DEKs.

Instead of persisting plaintext DEKs, the application stores their encrypted representations together with the corresponding KEK identifiers.

This approach separates data encryption from key management.

### Encryption Workflow

```mermaid
flowchart TD
    A[Sensitive user data] --> B[Authenticated encryption]
    C[User-specific DEK] --> B
    D[Authenticated context] --> B
    B --> E[Encrypted data]
    C --> F[Key wrapping]
    G[Active KEK] --> F
    F --> H[Wrapped DEK]
```

The use of envelope encryption limits the impact of individual DEK exposure and supports KEK rotation through DEK rewrapping.

## Blind Indexes

Using just randomized authenticated encryption does not directly support exact-match searches over encrypted fields.

Wonder addresses this requirement through the usage of blind indexes generated using HMAC-SHA256, which use cryptographic keys that are independent of encryption keys.

The current implementation provides:

- Independent HMAC key material.
- Domain separation between different indexed fields.
- Institution-specific email and academic identifier contexts.
- Consistent identifier normalization.
- Active HMAC key selection.
- Explicit HMAC key selection.
- Retrieval of the identifier of the HMAC key used to generate each blind index.

Blind indexes allow the application to perform exact-match lookups without storing sensitive identifiers in plaintext.

The email addresses and academic identifiers are unique within each institution. Therefore, the institution identifier is included in both blind index contexts. This serves to prevent direct correlation of identical identifiers across different institutions through their blind indexes.

However, they do not provide the same confidentiality properties as randomized encryption. This is because equal normalized values within the same cryptographic context and using the same HMAC key produce equal indexes.

## Identifier Normalization

Consistent normalization is applied before generating the blind indexes.

### Email Addresses

The application applies the following normalization policy:

1. Removal of leading and trailing whitespace.
2. Unicode NFC normalization.
3. Lowercase conversion.
4. Final Unicode NFC normalization afterwards.

### Academic Identifiers

The application applies the following normalization policy:

1. Removal of leading and trailing whitespace.
2. Unicode NFC normalization.
3. Uppercase conversion.
4. Final Unicode NFC normalization afterwards.

These are application-defined identity policies, not necessarily a standard, intended to provide consistent lookup behaviour.

## Key Management Architecture

Cryptographic services depend on provider interfaces rather than concrete key management implementations.

As such, the following interfaces define the provider contracts:

- `EncryptionKeyProvider`
- `BlindIndexKeyProvider`

The usage of provider architecture separates cryptographic service logic from the underlying key management mechanism.

```mermaid
flowchart TD
    A[EnvelopeEncryption] --> B[EncryptionKeyProvider]
    C[BlindIndex] --> D[BlindIndexKeyProvider]
    B --> E[LocalKeyProvider]
    D --> E
```

The provider operations are asynchronous in order to facilitate future integration with the external key management services.

### Local Key Provider

The local key provider is intended only to be used for development and testing.

Its responsibilities include:

- Key validation.
- Active key selection.
- Explicit key selection.
- DEK wrapping and unwrapping.
- HMAC calculation.
- Cryptographic key separation.
- Defensive copying of key material.

It is very important to note that the local key provider is not intended to serve as the production key management solution. It is not the final product.

## Cryptographic Configuration

The whole cryptographic configuration is loaded and validated before the development server accepts requests.

The configuration validation includes:

- Required configuration values.
- JSON structure validation.
- Key entry validation.
- Duplicate key identifier detection.
- Canonical Base64 validation.
- Cryptographic key length validation.
- Active key availability.
- Cryptographic key reuse prevention.

An invalid configuration causes the initialization process to fail.

Actual cryptographic key material must never be committed to version control (Git).

The local cryptographic configuration is stored separately from the general application configuration.

- `.env.keys.local`: Development cryptographic configuration
- `.env`: General application configuration, database credentials and SMTP credentials

It is of utmost importance that both files remain excluded from version control.

The development cryptographic keys are generated explicitly through the dedicated key generation script. They are not generated automatically during server initialization.

Existing cryptographic key material must be preserved while working with data protected by those keys.

## Key Lifecycle

Cryptographic keys are associated with identifiers to support key selection and future lifecycle management.

This requires the architecture to support the selection of active and previous keys.

For the KEK rotation, it can be performed through DEK rewrapping without requiring all encrypted user fields to be encrypted again necessarily.

As for the HMAC key rotation, it requires recomputing the corresponding blind indexes, as well as preserving lookup consistency and uniqueness constraints during the migration.

The complete operational key rotation procedures must be established before production deployment.

## Password Security

Password hashing is implemented separately within the authentication module.

Wonder currently uses Argon2id with the following parameters:

| Parameter | Value |
| --- | --- |
| Memory cost | 64 MiB |
| Time cost | 3 |
| Parallelism | 1 |
| Hash length | 32 bytes |

A random salt is generated by the password hashing library.

Password hashes are stored separately from general user information in the `PasswordCredential` database model.

### Password Validation

The password validation policy for user registration includes:

- A minimum length of 15 Unicode code points
- A maximum length of 128 Unicode code points
- Unicode NFC normalization before length validation and hashing
- Preservation of whitespace and letter case
- No mandatory character composition requirements

Currently, raw password inputs are limited to 1024 UTF-16 code units.

The authentication requests do not enforce the registration-specific minimum and maximum password lengths. Nevertheless, they remain subject to input validation and raw input length restrictions.

Passwords must NEVER be stored or logged in plaintext.

## Account Registration and Email Verification

Public registration creates student accounts only.

Sensitive user information is protected before persistence. User accounts, password credentials, initial roles and email verification token hashes are created through an atomic database operation.

Email delivery is performed after successful persistence.

Newly registered accounts remain pending until the required email verification has been completed.

### Email Verification Tokens

Email verification uses:

- Cryptographically secure random 256-bit tokens
- Base64url token encoding
- SHA-256 token hashing before persistence
- A token validity period of 24 hours
- Token invalidation after successful verification or replacement

The token itself is not persisted in the database. Instead, its cryptographic hash and associated metadata are stored.

Verification links transmit the token through a URL fragment rather than a query parameter.

Successful verification requires explicit submission of the verification token AND the user's password.

The email verification is performed through a database transaction using serializable isolation and bounded retries for concurrent transaction conflicts.

### Verification Email Resending

Requesting a new verification email requires credential verification.

A 60-second cooldown is enforced between verification token issuance requests for the same account, and issuing a replacement token invalidates the previous one.

The verification email requests are also subject to rate limiting.

### Email Delivery Security

SMTP communication uses implicit TLS on port 465 or mandatory STARTTLS on port 587.

SMTP credentials are stored outside version control.

The production email provider, sender domain configuration and email authentication policies remain pending evaluation.

### Account Enumeration

Registration returns generic responses for new and existing accounts with the purpose of reducing account enumeration through API responses.

Additional mitigation of response timing differences remains pending evaluation.

## Memory Handling

Plaintext DEK buffers are cleared after use through best-effort buffer overwriting and not solely relying on the garbage collector.

The provider contracts establish the ownership and lifetime expectations of plaintext key buffers.

These implemented measures reduce the lifetime of sensitive material in application-controlled memory.

Nevertheless, it must be pointed out that they do not guarantee the removal of all copies retained by the JavaScript runtime, operating system or cryptographic libraries.

## Session Management

Wonder implements server-side authentication sessions.

Session management includes:

- Generation of cryptographically secure opaque session tokens
- Storage of session token hashes in the database
- Transmission of session tokens through HttpOnly cookies
- Absolute session expiration
- Inactivity-based session expiration
- Server-side session validation and revocation
- Account status and email verification checks

The authentication tokens are not stored in the browser's local storage.

The frontend retrieves the current authenticated session from the backend during application initialization.

Logging out revokes the corresponding server-side session.

Expired session cleanup procedures and production-specific session configuration remain pending.

## CSRF Protection

Cross-Site Request Forgery (CSRF) protection is implemented through a combination of:

- Authentication cookies configured with `SameSite=Lax`
- Strict validation of the `Origin` header for applicable requests

These mechanisms are covered by automated tests.

Production-specific configuration and additional browser security testing remain pending.

## Rate Limiting

The authentication endpoints use configurable rate limiting middleware to mitigate repeated and abusive requests.

Independent rate limiters are applied to:

- User registration
- Email verification
- Verification email resending
- User login

IP-based and identifier-based limits are applied where appropriate.

Custom identifiers are hashed before being stored in the rate limiter.

Requests exceeding the configured limits receive an HTTP 429 response.

The current implementation uses in-memory counters.

Production rate limiter storage, threshold tuning and trusted proxy configuration must be reviewed before deployment.

## Testing

The shared cryptographic infrastructure is covered by automated unit and integration tests using Vitest.

The test suite verifies behaviours including:

- Cryptographic key generation.
- Authenticated encryption and decryption.
- Encrypted data integrity.
- User and field isolation.
- Key wrapping and unwrapping.
- Key separation.
- Defensive copying.
- Blind index generation and normalization.
- Invalid configuration rejection.
- Duplicate key identifier detection.
- Best-effort plaintext key clearing.
- Key generation without overwriting existing configuration.
- Error message confidentiality.
- Cryptographic service initialization.
- Server initialization restrictions.

Where applicable, the tests use dedicated test key material and isolated temporary directories.

Real development and production secrets are not and must not be used as test fixtures.

Authentication-related automated tests additionally cover:

- Password hashing and validation
- Credential verification
- Email verification token generation, expiration and invalidation
- Session creation, validation, expiration and revocation
- Authentication middleware
- CSRF protection
- Rate limiting
- Authentication API validation and error handling

Database operations and external services are mocked where appropriate to isolate the behaviour under test.

Automated tests are complemented by manual integration testing against the development environment.

Additional concurrent database transaction testing and production security validation remain pending.

## Environment Separation

Development, testing and production environments must use independent cryptographic key material.

The local development configuration must not, under any circumstances, be reused in production.

The production deployment requires an appropriate key management solution, access control policies and operational procedures for protecting cryptographic material.

## Security Considerations

Cryptography is one component of the overall security architecture.

Subsequently, it does not replace:

- Authentication.
- Authorization.
- Input validation.
- Secure session management.
- Transport security.
- Database access control.
- Dependency maintenance.
- Secure deployment practices.
- Appropriate personal data protection policies.

The automated tests provide evidence of expected component behaviour, but they do not constitute a guarantee of complete system security.

## Pending Security Measures

The following measures require further implementation, configuration or validation before production deployment:

- Production key management infrastructure
- Operational cryptographic key rotation procedures
- Role-based authorization and resource ownership checks
- Teacher approval and institutional verification procedures
- Security headers configuration
- Expired session cleanup procedures
- Production rate limiting infrastructure
- Production secrets management
- Production email delivery and email authentication configuration
- Additional security and concurrency testing

## Security Reporting

Potential security issues should be reported privately to the project maintainers.

Secrets, personal data and exploitable vulnerability details must not be included in public issue reports whatsoever.