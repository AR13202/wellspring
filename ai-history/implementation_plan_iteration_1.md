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

---

## Open Questions

- **Authentication Providers**: Are we standardizing on email/password with local JWT storage, or is there a need for external OAuth providers? (We assume email/password as per assignment).
- **CSV Import Constraints**: Do we require async processing (e.g., bullmq / background worker) for very large imports, or is synchronous request-response validation and insertion sufficient for typical batch sizes (~100–1000 rows)? (We assume sync request-response with transaction handling, but build it to scale).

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
  - Body: `{ email, password, brand_name }`
  - Response: `{ token, creator: { id, email, brand_name } }`
- **POST** `/api/auth/login`
  - Body: `{ email, password }`
  - Response: `{ token, creator: { id, email, brand_name } }`
- **POST** `/api/auth/password-reset`
  - Body: `{ email }` (mocks sending an email reset link/code)
  - Response: `{ message: "Password reset instructions sent." }`

##### 2. Programs CRUD (Authenticated)
- **GET** `/api/programs`
  - Returns list of programs for the authenticated creator.
- **GET** `/api/programs/:id`
  - Returns program details.
- **POST** `/api/programs`
  - Body: `{ name, description }`
  - Returns created program.
- **PUT** `/api/programs/:id`
  - Body: `{ name, description }`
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
  - Body: CSV text or multipart file containing sessions: `title, duration, instructor_name, tags, media_url`.
  - Process:
    1. Check if the `client_idempotency_key` already exists for this `tenant_id`. If yes, return the saved status and body.
    2. Parse CSV and perform row-level validation.
    3. If there are validation errors, return `{ success: false, errors: [...] }` with line numbers and reasons. Do not write any rows.
    4. If valid, open a transaction:
       - Set dynamic `tenant_id` context.
       - Insert all sessions.
       - Write audit log.
       - Write idempotency key log.
       - Commit transaction.
    5. Return `{ success: true, count: number }`.

##### 5. Uploads (Authenticated)
- **GET** `/api/uploads/presigned-url`
  - Query: `?filename=yoga.mp4&contentType=video/mp4`
  - Returns a presigned URL scoped to the tenant, e.g. `s3://bucket/tenants/{tenant_id}/sessions/{uuid}-{filename}`.
  - Local implementation: Mock URL which posts to `/api/uploads/local` with authenticated headers.

##### 6. Audit Logs (Authenticated)
- **GET** `/api/audit-logs`
  - Query parameters: `?startDate=...&endDate=...&action=...`
  - Returns filtered audit logs belonging to the authenticated tenant.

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

### Frontend UI Architecture (Next.js + Tailwind CSS + Vanilla CSS)

We will use Next.js App Router. We will build a highly-aesthetic dashboard using Tailwind CSS and custom layout patterns (glassmorphism, subtle animations, clean typography).

#### Frontend Screens & Routes

1. **Auth Screens (`/login`, `/signup`)**
   - Clean card layout with glassmorphic backdrop.
   - Live field validation, toggleable passwords, smooth visual feedback.
   - Creator registration asks for email, password, and brand name.
2. **Dashboard / Program Management (`/dashboard`)**
   - High-level metric cards (Total Programs, Total Sessions, Latest Activities).
   - Grid of Programs with creation actions, descriptions, and edit modals.
3. **Program Details & Session Reordering (`/programs/[id]`)**
   - List of sessions in a table or card sequence.
   - Drag-and-drop handles allowing users to reorder sessions dynamically.
   - "Upload CSV" button and "New Session" modal.
4. **Session Editor (`/programs/[id]/sessions/[sessionId]`)**
   - Standard details form (Title, Duration, Instructor Name, Tags).
   - Audio/Video file upload component showing upload progress.
   - Upload logic retrieves presigned S3 url, uploads file directly, and links the resulting URL to the session form.
5. **Bulk CSV Import Dashboard (`/programs/[id]/import`)**
   - Drag-and-drop CSV dropzone.
   - Parsing indicator.
   - Inline row-level error reporting (e.g. highlight invalid rows in red with error messages).
   - Success screen summarizing imported items.
6. **Audit Logs Viewer (`/audit-logs`)**
   - Tabular view of all database mutations.
   - Filter controls: Date Range (datepicker), Action Type select (e.g., `CREATE_PROGRAM`, `DELETE_SESSION`).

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

### Manual Verification
- We will deploy the application locally, start the servers, and test the entire flow using visual checks.
- We will verify session drag-and-drop ordering.
- We will test CSV upload with a malformed file to see validation errors.
