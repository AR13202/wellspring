# Wellspring Code Summary

This document provides a module-by-module summary of the Wellspring codebase. It is designed to help a new engineer understand the architecture, design choices, and extension patterns.

---

## 1. Authentication (`auth/`)

* **What it does**: Handles creator signup, login, session validation, and mock password resets. It issues signed JWT access tokens containing the creator's ID (tenant ID) and email, and stores the token in secure HTTP/cookies on the client.
* **Key design choices**: Selected standard JWT-based authentication combined with secure cookie storage on the client side. This provides a stateless authentication loop while preventing XSS token theft. Other profile metadata is stored in `localStorage` to allow seamless synchronization across multiple tabs sharing the same URL context.
* **How to use or extend**: The auth routes are defined in `backend/src/routes/auth.routes.ts` and managed by `backend/src/controllers/auth.controller.ts`. To add OAuth providers (like Google or GitHub), register new routes here, generate a JWT after verification, and return a cookie redirect to the frontend.

---

## 2. Tenant & Database Isolation (`db/` & RLS Context)

* **What it does**: Implements Row-Level Security (RLS) across all application tables. It wraps database queries in a tenant context transaction that sets the transaction-local variable `app.current_tenant_id` based on the authenticated JWT creator.
* **Key design choices**: Enabled `ROW LEVEL SECURITY` and enforced it database-wide (using `FORCE ROW LEVEL SECURITY;` on tables) to protect records even against the table owner. Used PostgreSQL's `SELECT set_config('app.current_tenant_id', $1, true)` inside a transaction wrapper (`runInTenantContext`) to safely parameterize the tenant variable and prevent SQL injection.
* **How to use or extend**: All queries requiring tenant isolation must execute through `runInTenantContext(tenantId, async (client) => { ... })` in `backend/src/utils/db.ts`. When adding new tables, ensure you add the `tenant_id UUID DEFAULT NULL` column and run `ALTER TABLE <table_name> ENABLE ROW LEVEL SECURITY;` with a policy checking `(tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)`.

---

## 3. Programs (`programs/`)

* **What it does**: Provides standard CRUD endpoints for wellness programs (e.g., "30-Day Sleep Reset", "Breathwork Foundations"). 
* **Key design choices**: Implemented programs as the primary resource hierarchy. Each program belongs to a single creator. The database policy automatically filters or rejects read/write requests depending on the active tenant transaction context.
* **How to use or extend**: Program routes and controller methods are located in `backend/src/routes/program.routes.ts` and `backend/src/controllers/program.controller.ts`. To add program tags, categories, or status fields (e.g., draft/published), update the `programs` database schema and append the fields to the SQL inserts/updates inside the controller.

---

## 4. Sessions (`sessions/`)

* **What it does**: Manages program sessions, video/audio metadata, and description fields. Enforces title uniqueness per program scope, handles bulk CSV parsing and imports, and updates index order position rankings.
* **Key design choices**: 
  1. Enforced a unique database constraint on `(program_id, title)` to prevent duplicate session names within a program.
  2. Implemented drag-and-drop reordering with a `startIndex` offset parameter to support correct repositioning on paginated pages.
  3. Integrated bulk CSV import utilizing a transaction cache keyed by an idempotency token (`x-idempotency-key`) to avoid duplicate submission writes on retries.
* **How to use or extend**: Look in `backend/src/controllers/session.controller.ts`. The import handler runs validation error diagnostics and returns a structured validation array. To add extra fields (such as difficulty level or equipment lists), update the CSV parser (`backend/src/utils/csv-parser.ts`), the SQL schemas, and the corresponding controller inputs.

---

## 5. Media Uploads (`uploads/`)

* **What it does**: Manages local media staging. It exposes an endpoint generating mock pre-signed S3 upload URLs containing validation signature tokens, receives binary/multipart file payloads, and serves files statically.
* **Key design choices**: Simulated an S3 presigned URL flow by signing the upload endpoint parameters with a validation query token in `backend/src/controllers/upload.controller.ts`. Received files are saved in the local `backend/uploads/` directory and served statically under the `/uploads` path for quick browser streaming.
* **How to use or extend**: To connect the application to an actual AWS S3 bucket, replace the mock generator in `generateUploadUrl` with the official AWS SDK `s3.getSignedUrlPromise('putObject', ...)` method. No modifications will be needed on the frontend since it already operates on standard PUT uploads.

---

## 6. Audit & Logging (`audit/`)

* **What it does**: Records every admin state mutation (creation, modification, deletion of programs or sessions) into a central database log table. It also outputs structured JSON application logs that track the current `request_id` and `tenant_id` for every operation.
* **Key design choices**: 
  1. Built a structured Winston logger linked to Node's `AsyncLocalStorage` request context to automatically tag every logged line with a unique HTTP request identifier and the authenticated tenant UUID.
  2. Implemented a database `audit_logs` table that writes logs within the same client transaction as the main entity modification, ensuring logs are never lost or orphaned.
* **How to use or extend**: Access log entries via the GET `/api/audit-logs` endpoint. To audit additional actions (like file uploads or export actions), call `logAction(client, tenantId, actorId, action, targetType, targetId, details)` inside the target database transaction context.
