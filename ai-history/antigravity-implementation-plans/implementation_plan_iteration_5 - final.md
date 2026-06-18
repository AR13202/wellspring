# Wellspring Multi-Tenant Content Management System

Wellspring is a production-ready, multi-tenant content management system designed for wellness creators. It provides creator management, programs, sessions, drag-and-drop ordering, bulk CSV imports with row-level validation and idempotency protection, and secure S3 presigned upload URLs.

This plan details the folder structure, production architecture, database schema, APIs, frontend UI, and integration processes.

---

## User Review Required

Please review the following core architecture decisions before approving the plan:

> [!IMPORTANT]
> **Tenant Isolation Strategy (PostgreSQL Row-Level Security)**
> To enforce isolation at the database layer (not just controllers), we will use PostgreSQL RLS. Every tenant-scoped query runs within a database transaction that starts with setting a transaction-local variable:
> `SET LOCAL app.current_tenant_id = 'creator-uuid';`
> The tables `programs`, `sessions`, `audit_logs`, and `idempotency_keys` will have RLS enabled, ensuring database-enforced scoping. If a query tries to access data belonging to another tenant, PostgreSQL will automatically filter it out.

> [!WARNING]
> **Mocking S3 Presigned URLs**
> In local development, we will mock S3 presigned URL generation and media storage by creating a local upload API `/api/uploads/local` or simulating the presigned URL signature pointing to a local folder, ensuring that the upload flow is completely functional without requiring real AWS credentials.

> [!NOTE]
> **CSV Import Performance Strategy**
> As per requirements, we will bypass BullMQ/background workers and handle CSV parsing synchronously in-request. To prevent resource starvation, we will enforce a strict limit of **1000 rows** per upload. Files exceeding this limit will be rejected immediately.

---

## Folder Structure

We will use a multi-directory layout containing separate `backend/` and `frontend/` codebases under a single repository root to keep concerns isolated and clean.

```
wellspring-cms/
├── backend/                      # Node.js + Express + TypeScript Backend
│   ├── src/
│   │   ├── config/               # Database, S3, and environment configs
│   │   │   └── database.ts       # Pool connection setup
│   │   ├── controllers/          # Request handler functions
│   │   │   ├── auth.controller.ts
│   │   │   ├── program.controller.ts
│   │   │   ├── session.controller.ts
│   │   │   ├── upload.controller.ts
│   │   │   ├── audit.controller.ts
│   │   │   └── analytics.controller.ts
│   │   ├── middlewares/          # Express route middlewares
│   │   │   ├── auth.middleware.ts  # JWT checks and tenant context attachment
│   │   │   ├── logging.middleware.ts # Structured JSON logger
│   │   │   └── error.middleware.ts # Global error interceptor
│   │   ├── routes/               # Express routing tables
│   │   │   ├── auth.routes.ts
│   │   │   ├── program.routes.ts
│   │   │   ├── session.routes.ts
│   │   │   ├── upload.routes.ts
│   │   │   └── audit.routes.ts
│   │   ├── utils/                # Helper libraries
│   │   │   ├── db.ts             # RLS transactional context runner
│   │   │   ├── csv-parser.ts     # Row validation & format utility
│   │   │   ├── s3-mock.ts        # Presigned URL mocker
│   │   │   └── logger.ts         # Structured Winston/Pino logger
│   │   ├── app.ts                # Express application bootstrap
│   │   └── server.ts             # Express HTTP listener entrypoint
│   ├── migrations/               # PostgreSQL schema migrations
│   │   ├── 0001_create_creators.sql
│   │   ├── 0002_create_programs.sql
│   │   ├── 0003_create_sessions.sql
│   │   ├── 0004_create_audit_logs.sql
│   │   └── 0005_create_idempotency_keys.sql
│   ├── seeds/                    # Seed script directory
│   │   └── seed.ts               # Creates 2 creators with 3 programs and ~10 sessions
│   ├── tests/                    # Integration & Tenant Isolation tests
│   │   ├── auth.test.ts
│   │   ├── isolation.test.ts     # Proves "rejects cross-tenant..." isolation
│   │   └── import.test.ts        # Proves idempotency and validations
│   ├── tsconfig.json
│   └── package.json
│
├── frontend/                     # Next.js App Router Frontend
│   ├── src/
│   │   ├── app/                  # Routing system
│   │   │   ├── (auth)/           # Route group for authorization
│   │   │   │   ├── login/
│   │   │   │   │   └── page.tsx  # Login Screen (ID: cafaf634)
│   │   │   │   └── signup/
│   │   │   │       └── page.tsx  # Signup Screen (ID: 7bbec0e3)
│   │   │   ├── dashboard/
│   │   │   │   └── page.tsx      # Dashboard Overview (ID: 75abd53f)
│   │   │   ├── programs/
│   │   │   │   ├── page.tsx      # Manage Programs List (ID: 47b3597b)
│   │   │   │   └── [id]/
│   │   │   │       ├── page.tsx  # Session drag-reorder Workspace (ID: ad7d9d00)
│   │   │   │       └── import/
│   │   │   │           └── page.tsx # Bulk Session Upload (ID: 822429e0)
│   │   │   ├── audit-logs/
│   │   │   │   └── page.tsx      # Audit Log Table (ID: 09a1c044)
│   │   │   ├── layout.tsx        # Base root shell
│   │   │   └── globals.css       # Core Tailwind and custom styling tokens
│   │   ├── components/           # Reusable widgets
│   │   │   ├── ui/               # Button, Modal, Card, Input components
│   │   │   └── layout/           # Sidebar Nav, TopAppBar
│   │   ├── hooks/                # Custom hooks (e.g. useAuth)
│   │   ├── services/             # API connection module
│   │   │   ├── api.ts            # Fetch client wrapper with 401 interceptor
│   │   │   └── auth.service.ts
│   │   └── utils/                # Date formatting and helper functions
│   ├── public/                   # Static images and icons
│   ├── tailwind.config.ts
│   ├── tsconfig.json
│   └── package.json
│
├── ai-history/                   # Logged conversation records
│   ├── antigravity.md
│   └── implementation_plan_iteration_1.md
├── README.md                     # Run, Setup, Seed, Test instructions
├── .env.example                  # Environment template
└── package.json                  # Root npm runner configs
```

---

## Key Questions Answered

### 1. Session Media URL Format
* **Design Decision**: The `media_url` in the `sessions` table will be a **single link URL** string representing the primary audio/video file for that session.

### 2. CSV File Format & Error Handling
* **Format**: Standard comma-separated values (CSV) with a required header row matching:
  `title,duration,instructor_name,tags,media_url`
  * *Example Row*: `"Morning Yoga Flow",1800,"Jane Doe","yoga,morning,vinyasa","https://wellspring-media.s3.amazonaws.com/y1.mp4"`
  * *Note on Tags*: Tags are formatted as a comma-separated list within double quotes, which parses to a PostgreSQL `VARCHAR[]` array.
* **Error Handling Cases**:
  1. **Row Count Exceeded**: CSV file contains more than 1000 data rows (rejects entire file).
  2. **Missing Headers**: Headers do not match the expected specification.
  3. **Mismatched Row Columns**: A line contains fewer or more columns than specified by the header.
  4. **Validation - Missing Required Fields**: `title` or `instructor_name` is empty.
  5. **Validation - Mismatched Types**: `duration` is not a positive integer (e.g. non-numeric, decimal, or negative).
  6. **Validation - Formatting**: `media_url` is not a valid URL structure.

### 3. Authentication Redirect & Session Expiration Logic
* **Redirect if Logged In**: Next.js Middleware intercepts `/login` and `/signup` routes. If a valid JWT cookie is detected, the user is immediately redirected to `/dashboard`.
* **Redirect if Expired/Unauthorized**: Next.js client registers a global fetch interceptor. If any API request returns a `401 Unauthorized` status (due to token expiration or invalid session), the client clears the local authentication state (JWT cookie/storage) and redirects the page to `/login?expired=true`.

### 4. Dashboard Analytics Calculation
* **Design Decision**: Analytics metrics (Total Programs, Total Sessions, and Activity Count) will be **calculated dynamically on the server-side** on-demand via optimized SQL queries. For example, a single `GET /api/analytics` endpoint executes a query:
  `SELECT (SELECT COUNT(*) FROM programs) AS programs_count, (SELECT COUNT(*) FROM sessions) AS sessions_count, (SELECT COUNT(*) FROM audit_logs) AS logs_count;`
  Calculating on-demand avoids data synchronization issues and runs in milliseconds given the scope (under 10,000 entities per tenant).

---

## Proposed Changes

### Backend Architecture (Node.js + Express + TypeScript + PostgreSQL)

We will use standard PostgreSQL client (`pg`) with a custom execution wrapper rather than a heavy ORM to ensure complete control over RLS transactions, database migrations, and performance.

#### [NEW] Database Schema

We will create raw SQL migration files in `backend/migrations` to structure the database.

##### Creators Table
```sql
CREATE TABLE creators (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    brand_name VARCHAR(255) NOT NULL,
    creator_name VARCHAR(255) NOT NULL,
    creator_profile_image VARCHAR(1024), -- Profile image or logo URL
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

##### Programs Table (RLS Enabled)
```sql
CREATE TABLE programs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    cover_img VARCHAR(1024), -- Cover image URL for the program
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE programs ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_policy ON programs
    FOR ALL
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
```

##### Sessions Table (RLS Enabled)
```sql
CREATE TABLE sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
    program_id UUID NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    duration INT NOT NULL, -- Duration in seconds
    position INT NOT NULL, -- Sorting order position
    instructor_name VARCHAR(255) NOT NULL,
    tags VARCHAR(255)[] DEFAULT '{}',
    media_url VARCHAR(1024),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_policy ON sessions
    FOR ALL
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
```

##### Audit Logs Table (RLS Enabled)
```sql
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
    actor_id UUID NOT NULL REFERENCES creators(id),
    action VARCHAR(100) NOT NULL, -- 'CREATE_PROGRAM', 'UPDATE_SESSION', 'IMPORT_SESSIONS', etc.
    target_type VARCHAR(100) NOT NULL, -- 'PROGRAM', 'SESSION', etc.
    target_id UUID NOT NULL,
    details JSONB DEFAULT '{}'::jsonb,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_policy ON audit_logs
    FOR ALL
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
```

##### Idempotency Keys Table (RLS Enabled)
```sql
CREATE TABLE idempotency_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
    client_idempotency_key VARCHAR(255) NOT NULL,
    response_status INT NOT NULL,
    response_body JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(tenant_id, client_idempotency_key)
);

ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_policy ON idempotency_keys
    FOR ALL
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
```

---

#### Backend APIs

##### 1. Authentication (Public)
- **POST** `/api/auth/signup`
  - Body: `{ email, password, brand_name, creator_name, creator_profile_image }`
  - Response: `{ token, creator: { id, email, brand_name, creator_name, creator_profile_image } }`
- **POST** `/api/auth/login`
  - Body: `{ email, password }`
  - Response: `{ token, creator: { id, email, brand_name, creator_name, creator_profile_image } }`
- **POST** `/api/auth/password-reset`
  - Body: `{ email }` (mocks sending an email reset link)
  - Response: `{ message: "Password reset instructions sent." }`

##### 2. Programs CRUD (Authenticated)
- **GET** `/api/programs`
  - Returns list of programs for the authenticated creator.
- **GET** `/api/programs/:id`
  - Returns program details.
- **POST** `/api/programs`
  - Body: `{ name, description, cover_img }`
  - Returns created program.
- **PUT** `/api/programs/:id`
  - Body: `{ name, description, cover_img }`
  - Returns updated program.
- **DELETE** `/api/programs/:id`
  - Deletes program and cascade deletes sessions.

##### 3. Sessions CRUD (Authenticated)
- **GET** `/api/programs/:programId/sessions`
  - Returns sessions in correct position order.
- **POST** `/api/programs/:programId/sessions`
  - Body: `{ title, duration, instructor_name, tags, media_url }`
  - Places session at the end of the program index.
- **PUT** `/api/sessions/:id`
  - Body: `{ title, duration, instructor_name, tags, media_url }`
- **DELETE** `/api/sessions/:id`
  - Deletes the session and shifts positions of subsequent sessions down.
- **PUT** `/api/programs/:programId/sessions/reorder`
  - Body: `{ sessionIds: string[] }` (Ordered list of UUIDs representing the new ordering).
  - Recalculates positions and saves them in a single transaction.

##### 4. Bulk Import (Authenticated & Idempotent)
- **POST** `/api/programs/:programId/sessions/import`
  - Headers: `x-idempotency-key: <client-provided-unique-key>`
  - Body: CSV text containing sessions: `title, duration, instructor_name, tags, media_url`.
  - Process:
    1. Check if the `client_idempotency_key` already exists for this `tenant_id`. If yes, return the saved status and body.
    2. Check row count. If it exceeds 1000 rows, return error.
    3. Parse CSV and perform row-level validation.
    4. If there are validation errors, return `{ success: false, errors: [...] }` listing the row index, field name, and error description. Do not write any rows (all or nothing rollback).
    5. If valid, open a transaction:
       - Set dynamic `tenant_id` context.
       - Insert all sessions.
       - Write audit log.
       - Write idempotency key log.
       - Commit transaction.
    6. Return `{ success: true, count: number }`.

##### 5. Uploads (Authenticated)
- **GET** `/api/uploads/presigned-url`
  - Query: `?filename=yoga.mp4&contentType=video/mp4`
  - Returns a presigned URL scoped to the tenant, e.g. `s3://bucket/tenants/{tenant_id}/sessions/{uuid}-{filename}`.
  - Local implementation: Mock URL which posts to `/api/uploads/local` with authenticated headers.

##### 6. Audit Logs (Authenticated)
- **GET** `/api/audit-logs`
  - Query parameters: `?startDate=...&endDate=...&action=...`
  - Returns filtered audit logs belonging to the authenticated tenant.

##### 7. Analytics (Authenticated)
- **GET** `/api/analytics`
  - Returns dynamic database counts for dashboard cards.

---

### Tenant Isolation Enforcement Mechanism
To implement database-level Row-Level Security, we wrapper database execution in a utility module `db.ts`:

```typescript
import { Pool, PoolClient } from 'pg';

const pool = new Pool({ ... });

export async function runInTenantContext<T>(
  tenantId: string,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Set current tenant context for RLS
    await client.query(`SET LOCAL app.current_tenant_id = $1`, [tenantId]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
```

Every Express route controller will use `runInTenantContext(req.creator.id, async (client) => { ... })` for transactional data modifications, ensuring that RLS policies prevent access to other tenants' data.

---

### Structured Logging (Winston / Pino)
All logs written by the Express server will be formatted as single-line JSON objects, capturing:
- `timestamp`: UTC iso string
- `level`: info, warn, error
- `request_id`: unique request correlation UUID (via middleware)
- `tenant_id`: active creator id (if authenticated)
- `message`: description
- `metadata`: query, error stack (if applicable), or request route

---

## Optional Database Seeding (Dummy Data)

To facilitate rapid review and feature demonstration, we provide an optional seeding script. This is isolated from the main application startup flow and can be executed via a separate command.

* **Trigger Command**: `npm run db:seed` (configured in root package.json)
* **Execution Logic**:
  1. Checks if the database is already seeded by counting records in the `creators` table.
  2. If the count is greater than 0, the script aborts immediately with a message: `"Database already contains data. Seeding aborted."` to avoid overwriting or duplicate data entries.
  3. If empty, the script runs a transaction block that creates:
     * **2 Creators**:
       * Creator 1: Alex Rivera (`alex@wellspring.co`), Brand: "Wellspring Wellness", Logo: Serene green vector.
       * Creator 2: Sarah Chen (`sarah@wellspring.co`), Brand: "Clarity Yoga", Logo: Lotus emblem vector.
     * **3 Programs** for each creator (e.g., "30-Day Sleep Reset", "Breathwork Foundations", "Morning Clarity Flow") with custom cover image URLs.
     * **10 Sessions** per program, properly ordered (`position` from 1 to 10), complete with tags, durations, instructor names, and mock S3 media links.
  4. Auto-logs the seeding operations to the `audit_logs` table (with `actor_id` as the seeded creator) to ensure the audit trail is fully functional.

---

### Frontend UI Architecture (Next.js + Tailwind CSS)

We will use Next.js App Router. We will build a highly-aesthetic dashboard using Tailwind CSS and custom layout patterns. The design system and UI views are directly imported and updated from the **Stitch UI specs** (Project ID: `13160639138768526082`).

#### Core Design System & Tokens
* **Typography**: Primary font is *Manrope* (headings and structural elements), secondary font is *Inter* (labels, tables, and form inputs).
* **Color Palette**:
  * `primary`: `#003637` (Rich Forest Teal)
  * `secondary`: `#216868` (Muted Teal)
  * `secondary-container`: `#abefed` (Bright Sky Teal)
  * `background` / `surface`: `#fbf9f8` (Serene Alabaster/Sand Off-white)
  * `surface-container`: `#efeded` (Warm Grey)
  * `outline`: `#707978` (Slate Grey)
  * `error`: `#ba1a1a` (Crimson Red)

---

#### Detailed Stitch Screen Implementations

##### 1. Signin Page (Wellspring | Creator Auth)
* **Screen ID**: `cafaf63451274398aa28c67603965129`
* **Layout**: Two-column split-screen layout.
  * **Left Side (Visual Sanctuary)**: Serene, minimalist wellness studio image with diffuse gold morning lighting. Ambient overlay shows brand name "Wellspring", tag line "Your Digital Sanctuary for Creation", and creator stats ("50k+ Creators", "12M+ Sessions").
  * **Right Side (Auth Panel)**: Glassmorphic panel with high-contrast form switcher container. Shows "Log In" tab active.
* **Form Inputs**:
  * Email Address input with left-aligned `mail` icon.
  * Password input with left-aligned `lock` icon, right-aligned show/hide password text, and "Forgot?" password reset link in label.
* **Buttons**:
  * Primary "Log In" button (bg-primary, hover:bg-primary-container) with forward-arrow icon.
  * "Or continue with" social buttons grid for Google and GitHub.

##### 2. SignUp Page (Wellspring | Creator Signup)
* **Screen ID**: `7bbec0e36df64f52b65eed9f6f7b8a88`
* **Layout**: Same split-screen layout. "Sign Up" tab is selected in form switcher.
* **Form Inputs**:
  * Creator Name input with left-aligned `person` icon.
  * Email Address input with left-aligned `mail` icon.
  * Password input with left-aligned `lock` icon.
  * *Additional fields from schema integration*: Brand Name, Creator Profile Image/Logo URL (standardized under Brand Customization step).
* **Actions**: Primary "Create Account" button.

##### 3. Login Error State (Wellspring | Login Error State)
* **Screen ID**: `4058d85c58ba438fac90bf4763e4a1d9`
* **Layout**: Triggers within the Auth Panel when credential checks fail.
* **UI elements**:
  * Inline validation state showing crimson red outlines on inputs.
  * Toast/Banner error message: `"Invalid email or password. Please try again."` styled with `#ba1a1a` (error color) background container.

##### 4. Signup Error State (Wellspring | Login Error State - Refined for Signup)
* **Screen ID**: `4058d85c58ba438fac90bf4763e4a1d9`
* **Layout**: Form inputs show inline text warnings below fields if passwords don't match, if the email format is invalid, or if the email is already registered in the system.

##### 5. Dashboard (Creator Dashboard Refined)
* **Screen ID**: `75abd53fa8e14db5a4bb9315099bccce`
* **Layout**: App Shell layout.
  * **Sidebar (`aside` width 280px)**: Left-aligned persistent navigation. Spa icon logo, links for Dashboard (Active), Programs, Bulk Upload, and "Create Program" primary CTA button. Settings/Support links at the bottom.
  * **Header**: Sticky glassmorphic top-appbar. Search input box ("Search programs or sessions..."), notification button, and user profile slot displaying `creator_name` ("Alex Rivera"), role ("Head of Content"), and `creator_profile_image`.
  * **Content Canvas**:
    * Welcoming heading: "Welcome back, Alex. Your sanctuary is thriving."
    * KPI Bento Grid (3 cards): Total Programs (count), Total Sessions (count), Write Actions (Audit Log activity count).
    * Recent Programs row: Cards displaying program cover image (`cover_img` with gold sunrise fallback), active status pill, program name, description, session count, and a hover-action glassmorphic overlay containing edit, view-sessions, and delete buttons.
    * Recent Activity logs summary list card at bottom.

##### 6. Programs Screen (Manage Programs - Updated Nav)
* **Screen ID**: `47b3597b143c4a289b73e1fcfba8d59c`
* **Layout**: App Shell navigation.
* **Canvas Area**:
  * Dedicated header: "Programs Overview" with secondary action filters (search, filter dropdowns).
  * Expanded responsive grid showing all creator programs with pagination. Cards display `cover_img` and active/draft badges. Clicking program cards navigates to nested session manager.

##### 7. Sessions Screen (Program Sessions - Nested)
* **Screen ID**: `ad7d9d00c3a54f46856b74942ff9b9ed`
* **Layout**: Two-column workspace inside App Shell.
  * **Left Column**: Program details (Program title, description, cover image, edit actions).
  * **Right Column**: Structured session list with draggable handles.
* **Interactions**:
  * Reordering drag handles on the left of each session row. Smooth transitions when dragged.
  * Session rows display Title, Duration (MM:SS), Instructor Name, Tags (colored badges), and media URL indicator.
  * "Add Session" modal triggers from right column header.

##### 8. Bulk Upload Screen (Bulk Session Upload)
* **Screen ID**: `822429e057d9487fafed6fd42e2afdc0`
* **Layout**: Content Canvas inside App Shell.
* **UI elements**:
  * Large dashed file upload dropzone for `.csv` files.
  * Validation board: Displays row parsing status.
  * Validation error tables detailing line-by-line validation errors if any row fails (e.g. invalid duration format, missing session titles). Shows columns: Row #, Field Name, Found Value, and Error Cause.
  * Action: "Confirm Upload" remains locked until file passes all validation checks.

---

## Verification Plan

### Automated Tests

We will write unit and integration tests using `jest` and `supertest` to verify data security and API correctness:

1. **Authentication Tests**
   - Verify register, login, and token generation.
2. **Tenant Isolation Tests** (Mandatory names to prove security):
   - `rejects cross-tenant program access`
     - Authenticate Creator A, create Program A.
     - Authenticate Creator B, attempt to query Program A. Expect a 404 or database access error.
   - `rejects cross-tenant session access`
     - Verify Creator B cannot view, edit, or delete Creator A's sessions.
   - `rejects cross-tenant audit log access`
     - Verify Creator B cannot view Creator A's audit logs.
3. **Idempotency Tests**
   - Call CSV import endpoint with `x-idempotency-key: key1` multiple times. Verify database has only one copy of imported data, and that subsequent requests return identical results.
4. **CSV Validation Tests**
   - Verify that invalid CSV files are fully validated, and a report containing line-by-line errors is returned.
   - Verify that file uploads containing > 1000 rows are immediately rejected.

### Manual Verification
- We will deploy the application locally, start the servers, and test the entire flow using visual checks.
- We will verify session drag-and-drop ordering.
- We will test CSV upload with a malformed file to see validation errors.
