# Wonder

<p align="center">
  <img src="./docs/media/images/logoDEF.png" alt="Wonder Logo" width="300"/>
</p>

<h3 align="center">Development of a Gamified Web Platform for Educational Environments</h3>
<h4 align="center"><i>Final Degree Project</i></h4>

## Author

<table align="center">
  <tr>
    <td align="center">
      <a href="https://github.com/AnaPB8">
        <img src="https://github.com/AnaPB8.png" width="100" style="border-radius:50%"/><br/>
        <strong>Ana Pérez Bango</strong>
      </a><br/>
      <a href="mailto:UO294100@uniovi.es">UO294100@uniovi.es</a>
    </td>
  </tr>
</table>

## What is Wonder?

<p align="justify">
Wonder is a gamified web platform for educational environments designed to support both students and teachers alike. Its main objective is to create a pedagogical support tool that meets a set of functional and usability requirements.
</p>

<p align="justify">
The platform aims to provide different functionalities for its users depending on their role, including activity participation, progress tracking and result management, among others.
</p>

## Implemented Functionality

The application is currently under development.

The implemented functionality includes:

- User registration
- Institution selection during registration
- Email verification and verification email resending
- User authentication and session management
- Protection of sensitive user information
- English and Spanish internationalization
- Light, dark and system visual theme preferences
- Responsive authentication interfaces
- Automated testing and continuous integration

Additional educational and gamification-related functionality will be incorporated during subsequent development stages.

## Project Structure

Wonder follows a modular monolithic backend architecture, with a well-defined separation between the frontend, backend and project documentation.

```text
Wonder/
├── .github/
│   └── workflows/         # Automated build and quality checks
├── backend/               # REST API and database access
├── docs/                  # Project documentation and resources
├── frontend/              # User interface
├── .gitignore
├── LICENSE
├── sonar-project.properties
└── README.md
```

The frontend communicates with the backend through the usage of a REST API.

Both applications organize domain-specific functionality into modules and maintain reusable infrastructure separately.

## Technology Stack

The project uses the following technologies and tools:

| Category | Technologies |
| --- | --- |
| Frontend | React, React Router, TypeScript, Vite |
| Styling | CSS, CSS Modules |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL, hosted on Neon |
| ORM | Prisma |
| API | REST |
| Input Validation | Zod |
| Security | Node.js Crypto, Argon2id |
| Email Delivery | Nodemailer, SMTP |
| Testing | Vitest, React Testing Library, Supertest |
| Code Coverage | V8 |
| Code Quality | ESLint, SonarQube Cloud |
| Continuous Integration | GitHub Actions |
| Version Control | Git, GitHub |

## Getting Started

### Prerequisites

Before running Wonder, it is necessary to ensure that the following tools and services are available and ready:

- Node.js 22
- npm
- Git
- A PostgreSQL database connection
- An SMTP service for email delivery

### Installation

Clone the repository:

```bash
git clone https://github.com/AnaPB8/Wonder.git
cd Wonder
```

Install the frontend dependencies:

```bash
cd frontend
npm ci
```

Install the backend dependencies:

```bash
cd ../backend
npm ci
```

### Environment Configuration

The backend requires configuration for database access, email delivery and cryptographic services.

Create a `.env` file inside the `backend` directory, using `.env.example` as a reference.

A separate local cryptographic configuration file is also required for development.

The database schema and Prisma Client must be prepared before running the application.

For detailed configuration instructions, refer to the [Backend Documentation](./backend/README.md).

**NOTE: Never commit files containing real credentials, environment secrets or cryptographic key material.**

### Running the Application

Once the development environment has been configured, start the backend development server from the `backend` directory:

```bash
npm run dev
```

The REST API will be available at `http://localhost:3000`.

In a separate terminal, start the frontend development server from the `frontend` directory:

```bash
npm run dev
```

By default, the application will be available at `http://localhost:5173`.

During development, Vite forwards requests to `/api` to the backend server.

Both development servers must be running simultaneously for the frontend to be able to communicate with the backend.

## Security

Wonder incorporates security mechanisms intended to protect sensitive information and authentication processes, including:

- Secure password hashing
- Application-level encryption of sensitive personal data
- Blind indexes for exact-match identifier searches
- Email verification
- Server-side authentication sessions
- Cross-Site Request Forgery (CSRF) protection
- Rate limiting

Production-specific security configuration and further security validation remain pending.

For additional technical information, refer to the [Security Infrastructure Documentation](./backend/src/shared/security/README.md).

## Usability and Accessibility

Wonder is designed to provide a consistent and responsive user interface across different device types.

The application currently supports English and Spanish, as well as light, dark and system visual theme preferences.

The frontend aims to achieve WCAG 2.2 Level AA conformance, with enhanced contrast meeting Level AAA criteria where feasible.

Formal usability and accessibility evaluations remain pending.

## Code Quality and Testing

Wonder uses automated tools to support code quality, maintainability and reliability throughout development.

ESLint performs static code analysis, while Vitest is used for automated unit and integration testing.

React Testing Library supports frontend component testing, and Supertest is used to test backend HTTP endpoints.

GitHub Actions automates dependency installation, linting, testing, coverage report generation and builds for both applications.

SonarQube Cloud provides additional code quality, maintainability and security analysis. The continuous integration workflow is configured to provide frontend and backend coverage information through LCOV reports.

The following commands are available in both the frontend and backend directories:

| Command | Description |
| --- | --- |
| `npm ci` | Install dependencies from the lockfile |
| `npm run dev` | Start the development server |
| `npm run lint` | Run ESLint |
| `npm test` | Execute automated tests |
| `npm test -- --coverage` | Execute automated tests and generate coverage reports |
| `npm run build` | Build the application |

The backend also provides `npm run typecheck` for TypeScript validation.

## Additional Documentation

- [Backend Documentation](./backend/README.md)
- [Frontend Documentation](./frontend/README.md)
- [Security Infrastructure Documentation](./backend/src/shared/security/README.md)

## License

This project is distributed under the PolyForm Noncommercial License 1.0.0.

For further information, refer to the [LICENSE](./LICENSE) file.