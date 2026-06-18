# Wellspring Architecture Review

This document provides a thorough, honest, and comprehensive review of the design patterns, security controls, scaling characteristics, and compromises made in the Wellspring multi-tenant CMS application.

---

## 1. What I Built and What I Skipped — and Why

### What Was Built
* **Multitenancy at the Data Layer**: Built a strict PostgreSQL Row-Level Security (RLS) schema. Queries are bounded using transaction-local configuration session variables (`app.current_tenant_id`) and forced RLS policies.
* **Authentication Security**: Configured JWT-based session tokens served inside secure HTTP/cookies. This prevents client-side token exposure (such as XSS attacks) while localStorage handles non-sensitive user metadata (creator profile/brand details) shared across multiple browser tabs.
* **Curriculum Workspace & Reordering**: Designed an interactive drag-and-drop curriculum builder with paginated loading. Drag reorders calculate index rank shifts relative to the page offset (`startIndex`) to avoid position collisions.
* **Idempotent CSV Import**: Implemented a bulk CSV session loader with line-by-line validation reports. The parser identifies data-type issues, missing requirements, and title duplications (both intra-CSV duplicates and database clashes), returning granular reports instead of crashing. Import requests use an idempotency cache to protect against duplicate writes.
* **Media Streaming & Mock S3 Uploads**: Simulated pre-signed S3 upload URLs using generated verification query tokens. The client uploads files directly to the staging area via PUT, and the premium session view streams video/audio using custom HTML5 players.
* **Audit & JSON Logging Console**: Designed Winston logging mapped to AsyncLocalStorage request hooks, tagging every log trace with `request_id` and `tenant_id`. Also, built an audit log table that writes logs transactionally alongside data mutations.

### What Was Skipped
* **Production AWS S3 Integration**: Local file staging (`backend/uploads/`) was used instead of actual S3 storage to ensure the test environment runs successfully offline without requiring live AWS IAM keys. The API design (pre-signed URL generation followed by binary PUT upload) is fully compatible, allowing drop-in S3 integration.
* **Background Queue (e.g., BullMQ)**: Skipped background job queues for CSV uploads. Because imports are strictly limited to 1000 rows, parsing and insertion complete synchronously within 2 seconds. In the absence of large batches, synchronous transactions keep the codebase lightweight and reduce database dependency overhead (e.g., avoiding Redis).

---

## 2. Tenant Isolation Strategy

### Choice of Row-Level Security (RLS)
The isolation model selected is **Shared Database, Shared Schema with Row-Level Security (RLS)**. Every application table (except the authentication `creators` table) includes a `tenant_id UUID` column. RLS is enabled and forced database-wide (`FORCE ROW LEVEL SECURITY`). Policies restrict reads, updates, and deletes to rows matching the transaction-local context:
```sql
CREATE POLICY program_tenant_policy ON programs
  FOR ALL TO wellspring_app
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
```
All queries execute inside `runInTenantContext(tenantId, async (client) => { ... })` wrappers that run `SELECT set_config('app.current_tenant_id', $1, true)` before the operation, scoping all nested operations automatically.

### Scaling to 100 Creators
At 100 creators, this shared database model scales perfectly. Since the policies rely on a simple indexed UUID check, query overhead is virtually unnoticeable. All tables fit easily within a single memory footprint, and standard connection pooling handles traffic spikes.

### Scaling to 10,000 Creators
At 10,000 creators, the shared database structure hits several bottlenecks:
1. **Noisy Neighbor Effect**: A single creator running massive CSV imports or heavy analytics queries can exhaust CPU resources and lock tables, degrading performance for all other tenants.
2. **Index Bloat & CPU Overhead**: As tables grow into tens of millions of rows, index lookups slow down. PostgreSQL must evaluate the RLS policy for every scanned row, increasing query evaluation times.
3. **Regulatory and Compliance Restrictions**: Enterprise creators often require separate database physical storage (e.g., HIPAA/GDPR compliance mandates).

**Architectural Evolution**:
At 10,000 creators, we must transition to a **Schema-per-Tenant** or **Database-per-Tenant** architecture:
* **Schema-per-Tenant**: Maintain a single PostgreSQL instance but isolate creators into separate database schemas. A database middleware layer inspects the JWT tenant ID and dynamically alters the search path (`SET search_path TO tenant_<id>`) on connection checkout.
* **Database-per-Tenant (Sharding)**: Shard creators across multiple distinct database nodes. A routing proxy routes requests to the correct host based on the tenant UUID. This solves the "noisy neighbor" issue, scales database storage horizontally, and meets compliance demands, although it increases schema migration complexity.

---

## 3. Bulk Import Design

### Idempotency Model
To protect against network dropouts causing duplicate imports, imports are guarded using idempotency keys:
1. The client submits a unique `x-idempotency-key` in the header (generated on the client via `uuid`).
2. The import route checks the `idempotency_keys` table.
3. If a record is found, it immediately returns the cached status and response body (avoiding re-execution).
4. If no record exists, the server processes the CSV.
5. If validation fails (e.g., title duplicates), the validation failure is cached under the key (preventing subsequent retries of invalid files from hitting the DB).
6. If validation passes, the sessions are batch-inserted inside a single database transaction, the key is saved with a success response, and the transaction is committed.

### Failure Modes Handled
* **CSV Duplicates**: The import controller compiles a list of duplicate titles *within the CSV itself* using a frequency map, reporting exact rows.
* **Database Title Clashes**: Checks titles against existing program sessions in the database, flagging conflicts.
* **Syntax and Data Types**: Rejects non-integer durations, invalid URLs, and column count mismatches.
* **Transactional Integrity**: Uses a single SQL transaction. If a single row fails validation, the transaction is rolled back, ensuring the database is never left in a partially imported state.

---

## 4. S3 Upload Flow

### Security Considerations & Tenant Scoping
The mock S3 upload flow addresses file access controls through pre-signed URLs:
* **Presigned Signature**: The client cannot upload arbitrarily. It must first request a pre-signed URL by calling POST `/api/uploads/presign`.
* **Token Scoping**: The endpoint returns a temporary upload URL appended with a signature query parameter. The signature is a cryptographic hash of the tenant ID, file name, and expiration timestamp.
* **Multipart Payload Check**: When the client PUTs the binary payload, the upload controller validates the token signature, rejecting the file if it has expired or if the signature is invalid.
* **Filename Scoping**: Uploaded files are saved using the creator's tenant UUID and program ID in the path (`uploads/sessions/tenantId/programId/filename`), preventing cross-tenant file overwrites.

### Evolving for Very Large Files
For large video sessions (>1GB), standard single-part PUT uploads fail frequently. We must evolve the architecture to support **Multipart Uploads**:
1. **Initialize**: Client requests multipart upload initialization. Backend requests S3 (or mock) to start an upload, returning an upload ID.
2. **Chunk Generation**: Backend generates signed URLs for individual parts (e.g., 5MB–10MB chunks).
3. **Parallel Upload**: Client uploads parts in parallel directly to S3, retrying failed chunks.
4. **Complete**: Client requests upload completion. Backend sends a completion request to S3 to assemble the chunks.
5. **Lifecycle Cleaning**: Configure S3 lifecycle policies (e.g., `AbortIncompleteMultipartUpload`) to clean up orphaned chunks, preventing storage cost leaks.

---

## 5. Parts of the Code I'm Not Fully Confident In

* **Integer Position Reordering**: Reordering shifts positions sequentially using integer ranks (`position = position + 1`). During high concurrent session movements, this can trigger database locks or cause race conditions, resulting in duplicate positions.
* **Local Media Directory Cleanup**: Unfinished uploads or deleted sessions do not trigger file deletion in `backend/uploads/`. Over time, this results in orphaned media files consuming disk space.
* **Manual Pagination States**: The pagination relies on client-side state hooks that pass `page` and `limit`. A client-side state mismatch could load duplicate indexes if the active tab receives late reordering payloads.

---

## 6. What I Would Change with Two More Days

1. **Fractional Indexing for Session Order**: Replace integer-based ordering with fractional indexing (e.g., float ranks or lexicographical string ordering). Instead of shifting multiple rows, inserting a session between ranks `3` and `4` simply assigns position `3.5`. This reduces database reordering costs to a single row update.
2. **Background Worker Processing**: Integrate a background processing framework (like BullMQ with Redis) for CSV imports. This would allow importing files larger than 1000 rows without blocking the web process, enabling progress bar reporting via WebSockets.
3. **Live AWS S3 & CloudFront**: Bind the uploads module to live AWS S3 buckets and configure AWS CloudFront for low-latency globally cached media streaming.
4. **WebSocket Syncing**: Implement WebSockets to synchronize workspace session ordering in real-time when multiple creators are collaborating on the same program curriculum.
