# Wellspring Multi-Tenant Content Management System

Wellspring is a production-ready, multi-tenant content management system designed for wellness creators. It provides creator management, programs, sessions, drag-and-drop ordering, bulk CSV imports with row-level validation and idempotency protection, and secure S3 presigned upload URLs.

This plan details the full production architecture, database schema, APIs, frontend UI, and integration processes.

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

### Frontend UI Architecture (Next.js + Tailwind CSS)

We will use Next.js App Router. We will build a highly-aesthetic dashboard using Tailwind CSS and custom layout patterns (glassmorphism, subtle animations, clean typography).

#### Detailed Screen Views & Wireframe Layouts

```
+-------------------------------------------------------------+
|  [Logo] WELLSPRING                   (Profile Logo) Creator |
|  [Sidebar Navigation]                                       |
|  - Dashboard      - Programs     - Audit Logs     - Logout  |
+-------------------------------------------------------------+
|  Active Screen Content Panel                                |
+-------------------------------------------------------------+
```

##### 1. Login Screen (`/login`)
* **Visual Theme**: Dark theme with ambient background gradients.
* **Layout**: A centered glassmorphic login card.
* **Header**: "Wellspring Login" with a subtitle "Manage your wellness content space."
* **Inputs**:
  * Email (with left-aligned SVG envelope icon).
  * Password (with left-aligned SVG key icon and right-aligned visibility toggle `[Show/Hide]`).
* **Actions**:
  * "Sign In" button with loading spinner state.
  * "Forgot Password" auxiliary text link (opens reset email modal).
* **Redirects**: Link to `/signup` ("Create a creator account").
* **Behavior**: Next.js Middleware checks authenticated status. If user is already authenticated, redirects to `/dashboard`. If redirected here with `?expired=true`, display a warning toast: "Your session has expired. Please log in again."

##### 2. Signup Screen (`/signup`)
* **Visual Theme**: Cohesive dark glassmorphism.
* **Layout**: Card with form steps or single vertical scrolling sheet.
* **Inputs**:
  * **Brand Information**: Brand Name, Creator Name.
  * **Brand Customization**: Profile Image/Logo URL (with preview thumbnail).
  * **Credentials**: Email, Password, Confirm Password.
* **Actions**:
  * "Create Brand Space" button.
* **Redirects**: Link to `/login` ("Already have an account? Sign in").

##### 3. Dashboard / Program Management (`/dashboard`)
* **Layout**: Main dashboard grid layout.
* **KPI Metrics Row**: 3 key metric cards with icons:
  * *Total Programs Card*: Dynamic count of programs.
  * *Total Sessions Card*: Dynamic count of sessions.
  * *Write Actions Card*: Total count of audit log records.
* **Programs List Grid**:
  * A responsive card list of Creator's programs.
  * Card design: Program Cover Image (`cover_img` with beautiful gradient fallback), Program Name, Description (truncated), and session count.
  * Card Actions: Edit details (modal), View/Manage Sessions (link), Delete (confirm modal).
* **Creation Header**: "Add New Program" button opening a slide-over pane or modal for `{ name, description, cover_img }`.

##### 4. Program Details & Session Reordering (`/programs/[id]`)
* **Layout**: Two-column layout.
  * **Left Column**: Program metadata details (Cover Image card, Name, Description, and inline statistics).
  * **Right Column**: Interactive session organizer list.
* **Session List View**:
  * Dynamic list showing session cards with drag-reorder handles on the left.
  * Each session card details: Order Index (`#1`, `#2`, etc.), Title, Duration (e.g. `24:30`), Instructor Name, Tags (represented as colored pills), Media URL metadata.
  * Card Actions: Edit Session details (modal), Delete Session (with automatic reordering recalculation).
  * Draggable Interaction: Built with React drag-and-drop. Dragging and dropping immediately updates positions and syncs ordering with Backend PUT `/api/programs/:programId/sessions/reorder`.
* **Actions Toolbar**:
  * "Add Single Session" button.
  * "Bulk CSV Upload" button.

##### 5. Bulk CSV Import Dashboard (`/programs/[id]/import`)
* **Layout**: Centered card.
* **CSV File Dropzone**: Large dashed upload area with file icon. Supports drag-and-drop or file system browsing.
* **Validation Status Board**:
  * *Loading State*: Progress bar with "Parsing rows..." animation.
  * *Error Alert Panel*: If CSV contains errors (or exceeds 1000 rows), shows a red alert banner: `"CSV Validation Failed: X rows are invalid"`. Followed by a validation table detailing: **Row #**, **Header/Column**, **Value**, and **Error Detail**.
  * *Success Alert Panel*: Green banner: `"CSV Validated successfully (Y rows parsed)"`. Details the row preview.
* **Actions Toolbar**:
  * "Validate File" button.
  * "Confirm & Execute Import" button (disabled if there are validation errors). Triggers idempotent request with a generated key.

##### 6. Audit Logs Viewer (`/audit-logs`)
* **Layout**: Full-width data table.
* **Filters Toolbar**:
  * Start & End Date Datepickers.
  * Action Type Dropdown (e.g. `All Actions`, `CREATE_PROGRAM`, `DELETE_SESSION`, `IMPORT_SESSIONS`).
* **Logs Table**:
  * Columns: Time (relative / local format), Actor (Email/Name), Action Type (with colored badge), Target ID/Type, and Details (expandable row revealing raw JSON payload of variables changed).
* **Pagination**: Prev/Next page handlers.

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
