# ARCHITECTURE SPECIFICATION: SANATANA DHARMA PLATFORM

## 1. High-Level Architectural Pattern
The SANATANA DHARMA platform follows a **Clean Modular Monolith** architecture with strict separation between the Frontend Next.js presentation layer and the Node.js/Express backend service tier.

```
                      +------------------------------------------+
                      |         Web Client / Mobile Web          |
                      |   (Next.js 14+ App Router, Tailwind)    |
                      +--------------------+---------------------+
                                           |
                                  HTTPS REST APIs /
                                  HttpOnly Cookie Auth
                                           |
                      +--------------------v---------------------+
                      |           Node.js / Express              |
                      |       (Modular REST API Service)         |
                      +--------------------+---------------------+
                                           |
            +----------------+-------------+------------+----------------+
            |                |                          |                |
   +--------v-------+  +-----v-------+          +-------v-------+  +-----v-------+
   | MongoDB Atlas  |  | Redis Cache |          | Cloud Storage |  | Payment SDKs|
   | (Mongoose ORM) |  | & Rate Limit|          | (S3/Cloudinary|  | (Razorpay/  |
   | 20 Collections |  |             |          |  Asset Media) |  |  Stripe)    |
   +----------------+  +-------------+          +---------------+  +-------------+
```

## 2. Directory & Component Organization

### Frontend (`/frontend`)
- **App Router (`app/`)**: File-system based routing with nested layouts, React Server Components (where applicable) and Client Components for reader interactivity.
  - `(public)` routes: `/`, `/about`, `/scriptures`, `/scriptures/[slug]`, `/scriptures/[slug]/chapter/[chapterNum]`, `/search`, `/daily-shloka`, `/pricing`, `/faq`, `/terms`, `/privacy`, `/attribution`.
  - `(auth)` routes: `/auth/login`, `/auth/register`, `/auth/forgot-password`, `/auth/reset-password`.
  - `(dashboard)` routes: `/dashboard`, `/dashboard/bookmarks`, `/dashboard/notes`, `/dashboard/history`, `/dashboard/plans`, `/dashboard/settings`.
  - `(admin)` routes: `/admin`, `/admin/scriptures`, `/admin/translations`, `/admin/review`, `/admin/users`, `/admin/audit-logs`.
- **Components (`components/`)**:
  - `ui/`: Standardized design tokens, buttons, inputs, modals, tabs, dropdowns.
  - `reader/`: SideBySideReader, SingleReader, TypographyControls, AudioPlayer, VerseCard, NavigationBar.
  - `layout/`: Navbar, Footer, Sidebar, ThemeProvider.
  - `cms/`: ReviewWorkflowCard, AuditTimeline, VerseEditor, BulkImporter.
- **Context & State (`context/`, `hooks/`)**:
  - `AuthContext`: Authentication session state, user role, login/logout handlers.
  - `ReaderContext`: Current scripture, active chapter, selected translation languages, font scaling, audio sync.
- **Services (`services/`)**:
  - Centralized Axios/fetch wrappers communicating with `/api/v1` endpoints.

### Backend (`/backend`)
- **`src/config/`**: Environment variable validation, database connections (MongoDB & optional Redis), CORS & cookie settings.
- **`src/models/`**: 20 Mongoose schemas with compound indexes, referential validation, and lifecycle hooks.
- **`src/controllers/`**: HTTP controllers orchestrating service calls and formatting standard JSON responses.
- **`src/services/`**: Business logic, search indexing, content versioning, transaction handling, webhook verification.
- **`src/middleware/`**:
  - `authMiddleware.js`: JWT token verification and user hydration.
  - `roleMiddleware.js`: RBAC permission checks.
  - `rateLimiter.js`: DDoS & abuse protection.
  - `validatorMiddleware.js`: Zod schema validation for body, query, and params.
  - `errorHandler.js`: Centralized error reporting without leaking internal stack traces.
- **`src/validators/`**: Zod validation schemas for all inputs.
- **`src/integrations/`**: Razorpay, Stripe, S3/Cloudinary, and in-memory mock fallbacks for resilient development.

---

## 3. Data Flow & Security Guardrails
1. **Zero Raw DB Queries from Frontend**: All operations pass through verified REST endpoints at `/api/v1`.
2. **Zero Route Business Logic**: Express route files only declare endpoints and map middleware to controllers.
3. **Decoupled Fallback Mode**: When MongoDB is run in local development or without an external replica set, the backend can gracefully utilize local MongoDB or in-memory database simulation without crashing.
