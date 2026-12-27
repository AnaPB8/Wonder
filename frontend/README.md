# Wonder — Frontend

Frontend application for Wonder, a gamified web platform for educational environments.

## Technologies

- React
- React Router
- TypeScript
- Vite
- CSS and CSS Modules
- ESLint
- Vitest
- React Testing Library

## Architecture

The frontend follows a modular architecture, separating domain-specific functionality from reusable application infrastructure.

React Router manages application navigation, while React Context is used to manage authentication state, internationalization and visual theme preferences.

### Project Structure

The main areas of the frontend include:

| Directory | Responsibility |
| --- | --- |
| `src/modules/` | Domain-specific functionality. |
| `src/shared/api/` | Shared API communication infrastructure. |
| `src/shared/components/` | Reusable user interface components. |
| `src/shared/i18n/` | Internationalization and language management. |
| `src/shared/styles/` | Global styles, design tokens and theme definitions. |
| `src/shared/theme/` | Visual theme state and preference management. |
| `src/assets/media/` | Media resources used by the frontend. |
| `src/tests/` | Automated unit and integration tests. |

The domain-specific components, pages, API operations and state management are organized within their corresponding modules.

## Implemented Functionality

### Authentication

The authentication module currently provides:

- User registration
- Institution selection during registration
- Email verification
- Verification email resending
- User login and logout
- Authentication session restoration
- Protected application routes
- Form validation and localized error messages

The frontend retrieves the current authenticated session from the backend during application initialization.

Authentication state is managed through React Context, while authentication sessions are managed server-side using the corresponding HttpOnly cookie.

The authentication tokens are NOT stored in the browser's local storage.

Client-side route protection controls application navigation according to the authentication state. It does not replace server-side authentication and authorization checks.

### Application Routes

| Route | Description |
| --- | --- |
| `/login` | User login |
| `/register` | User registration |
| `/verify-email` | Email verification |
| `/resend-verification` | Verification email resending |
| `/dashboard` | Protected user dashboard |

The current dashboard provides a basic authenticated interface. Domain-specific functionality will be incorporated during subsequent development stages.

### API Communication

Communication with the backend is performed through the usage of a REST API.

The frontend uses the native Fetch API through a shared API client, while domain-specific API operations are defined within their corresponding modules.

The shared API client provides reusable request handling and consistent API error representation.

## Internationalization

Wonder currently supports two interface languages:

- English (`en`).
- Spanish (`es`).

Translations are maintained through typed translation dictionaries.

The interface language can be changed dynamically, without requiring the application to be reloaded.

Language preferences are stored in the browser's local storage using the `wonder.locale` key.

During registration, users may select their preferred account language. When an authenticated session becomes available, the account-associated language is applied to the interface.

The application also updates the document language attribute according to the selected language.

Updating the account-associated language after registration remains pending.

## Visual Design

The visual identity of the application is based on the original Wonder logo and its associated colour palette.

The styling architecture combines centralized global styles with CSS Modules to promote consistency, maintainability and component-level style isolation.

### Design System

Shared design tokens and global styles are located within `src/shared/styles/`.

| File | Responsibility |
| --- | --- |
| `tokens.css` | Shared design tokens, including typography, spacing and visual dimensions. |
| `themes.css` | Theme-specific colour definitions and visual properties. |
| `global.css` | Global application styles and common visual behaviour. |

CSS custom properties facilitate the reuse of visual properties and adaptation to different visual themes.

Reusable React components and shared authentication layouts reduce duplicated markup and styling.

### Visual Themes

The application provides three visual theme preferences:

- Light.
- Dark.
- System.

The system preference follows the colour scheme configured by the user's operating system or browser.

Visual theme preferences are managed through React Context and applied through a `data-theme` attribute on the document root.

The selected preference is persisted in the browser's local storage using the `wonder.theme` key.

The system preference is used by default. Changes to the system colour scheme are detected automatically when the system preference is selected.

### Responsive Design

The frontend follows a mobile-first responsive design approach.

CSS Grid, Flexbox, fluid dimensions and media queries are used to adapt application layouts to different viewport sizes.

The authentication interfaces are designed to support mobile phones, tablets and desktop computers.

Responsive behaviour has been manually evaluated by resizing the browser viewport. Broader device and usability testing remains pending.

### Accessibility

Wonder aims to achieve WCAG 2.2 Level AA conformance, with enhanced contrast meeting Level AAA criteria where feasible.

The implemented accessibility-oriented measures include:

- Semantic HTML
- Explicit form labels
- Native HTML form controls
- Visible keyboard focus
- Localized accessible names
- Reduced-motion support
- Accessible interaction states
- Colour combinations selected to improve visual contrast

Formal accessibility, contrast and usability evaluations remain pending.

## Getting Started

### Prerequisites

- Node.js 22
- npm
- A running Wonder backend for integrated application functionality

### Installation

From the `frontend` directory:

```bash
npm ci
```

### Development

Start the development server:

```bash
npm run dev
```

By default, the application will be available at `http://localhost:5173`.

During development, Vite proxies requests to `/api` to the backend running at `http://localhost:3000`.

Both development servers must be running simultaneously for the frontend to communicate with the backend.

The frontend application URL must remain consistent with the backend's `APPLICATION_URL` configuration.

For any additional information regarding backend configuration, refer to the [Backend Documentation](../backend/README.md).

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server. |
| `npm run build` | Type-check and build the application. |
| `npm run preview` | Preview the production build locally. |
| `npm run lint` | Run ESLint. |
| `npm test` | Run automated tests with Vitest. |
| `npm test -- --coverage` | Run automated tests and generate coverage reports. |

## Testing

Frontend tests use Vitest and React Testing Library with a jsdom environment.

The tests are organized into unit and integration directories with domain-specific subdivisions.

The test suite covers functionality including:

- Authentication flows
- Session restoration
- Protected route navigation
- Registration and form validation
- Email verification and verification email resending
- API request and response handling
- Error handling and retry behaviour
- Internationalization
- Language preference persistence
- Visual theme management
- System colour scheme changes
- Theme preference persistence

Parameterized tests, shared setup and isolated mocks are used where appropriate to reduce duplication and improve maintainability.

The component integration tests mock API operations, while API-related tests mock the Fetch API rather than performing real backend requests.

The automated tests are complemented by manual browser testing against the development environment.

Run these tests using:

```bash
npm test
```

### Code Coverage

Code coverage is collected using the V8 coverage provider.

To generate coverage reports, use:

```bash
npm test -- --coverage
```

These coverage reports are generated in the `coverage/` directory and include text, HTML and LCOV formats.

The HTML coverage report can be accessed through:

```text
coverage/index.html
```

LCOV reports are used by the continuous integration workflow to provide coverage information to SonarQube Cloud.

## Development Status

The frontend currently provides the authentication interfaces and shared foundations for the visual design, i18n, navigation and application state management.

Subsequent development stages will introduce additional domain-specific functionality, role-based interfaces and further usability and accessibility improvements.