# Implementation Plan - Session Enhancements, Descriptions, Edit, Details, and Pagination

This plan outlines the design and implementation details to address session name uniqueness, descriptions, edit/view screens, breadcrumb corrections, and pagination in Wellspring Wellness CMS.

## User Review Required

> [!IMPORTANT]
> **Session Title Uniqueness Scope**
> We are enforcing session title uniqueness *within each program* (not globally across the platform). Programmatic checks will run during simple creation, simple updating, and bulk CSV uploads to return descriptive error lists rather than a generic database crash.

> [!NOTE]
> **Backward-Compatible Pagination**
> To avoid breaking existing Jest integration tests (which assert on array responses directly), we will implement pagination on the backend as an opt-in parameter. If `paginate=true` (or `page`/`limit` params are passed), the backend returns a paginated object `{ sessions, total, page, limit, totalPages }`. Otherwise, it falls back to returning a flat array `Session[]` or `AuditLog[]`.

---

## Open Questions
*No open questions are pending. We will proceed with the database schema migration and route updates.*

---

## Proposed Changes

### 1. Database Layer (PostgreSQL)

#### [NEW] [0006_add_session_description.sql](file:///c:/Users/acer/Desktop/Aryan/BreakThrough/backend/migrations/0006_add_session_description.sql)
Add the optional `description` column to the `sessions` table and enforce a unique constraint for titles per program:
```sql
ALTER TABLE sessions ADD COLUMN description TEXT;
ALTER TABLE sessions ADD CONSTRAINT unique_program_session_title UNIQUE (program_id, title);
```

---

### 2. Backend Logic (Node.js + Express)

#### [MODIFY] [session.controller.ts](file:///c:/Users/acer/Desktop/Aryan/BreakThrough/backend/src/controllers/session.controller.ts)
* **Title Uniqueness Checks**:
  * For simple `createSession`: Verify if the title (case-insensitive) already exists in the program: `SELECT 1 FROM sessions WHERE program_id = $1 AND LOWER(title) = LOWER($2)`. If yes, return `400` with `{ error: 'A session with this title already exists in the program' }`.
  * For simple `updateSession`: Verify uniqueness excluding the current session ID: `SELECT 1 FROM sessions WHERE program_id = $1 AND LOWER(title) = LOWER($2) AND id != $3`.
  * For `importSessions` (CSV Upload):
    * Perform duplicate checks in the uploaded CSV list itself. If duplicates exist, collect them as validation errors.
    * Check against existing sessions in the database for the given program.
    * Add specific CSV row error reporting: `Row X: Duplicate title in CSV` or `Row X: A session with this title already exists in the program`.
* **Pagination Support**:
  * Modify `getSessions` to parse query parameters `page` and `limit`. If provided, apply `LIMIT` and `OFFSET` in the SQL query and query `COUNT(*)` to return a paginated object `{ sessions, total, page, limit, totalPages }`. Otherwise, return the flat array.
* **startIndex Support for Reordering**:
  * In `reorderSessions`, read `startIndex` from the body. Reorder sessions using positions starting from `startIndex + 1` to prevent overriding ordering on other pages.
* **Get Single Session Endpoint**:
  * Implement `getSession` controller to fetch detailed metadata for a single session by its UUID.

#### [MODIFY] [session.routes.ts](file:///c:/Users/acer/Desktop/Aryan/BreakThrough/backend/src/routes/session.routes.ts)
* Add route: `router.get('/sessions/:id', getSession)` to retrieve a single session.

#### [MODIFY] [audit.controller.ts](file:///c:/Users/acer/Desktop/Aryan/BreakThrough/backend/src/controllers/audit.controller.ts)
* Modify `getAuditLogs` to parse `page` and `limit`. If pagination parameters are supplied, return `{ logs, total, page, limit, totalPages }`, otherwise return the default list array.

#### [MODIFY] [csv-parser.ts](file:///c:/Users/acer/Desktop/Aryan/BreakThrough/backend/src/utils/csv-parser.ts)
* Update CSV headers parsing to support an optional `description` column.

---

### 3. Frontend Pages & Components (Next.js)

#### [MODIFY] [page.tsx (Session Workspace)](file:///c:/Users/acer/Desktop/Aryan/BreakThrough/frontend/src/app/programs/%5Bid%5D/page.tsx)
* **Session Edit Modal**: Add a modal allowing creators to edit the details of a session (Title, Description, Duration, Instructor, Tags, and Media File).
* **Pagination Controls**: Render pagination buttons (Page Numbers, Prev/Next) at the bottom of the session grid (using 10 items per page limit).
* **Pagination Integration**: Fetch paginated sessions by passing `page` and `limit` to the backend. Pass `startIndex` in the reorder payload.
* **Link to Details Page**: Make the session titles clickable links navigating to `/sessions/[id]`.

#### [MODIFY] [page.tsx (CSV Bulk Import)](file:///c:/Users/acer/Desktop/Aryan/BreakThrough/frontend/src/app/programs/%5Bid%5D/import/page.tsx)
* **Breadcrumb Fix**: Fetch program details on mount to replace "Workspace" with the actual `program.name` in the breadcrumb (`Programs > [Program Name] > Bulk CSV Import`).
* **CSV parser update**: Include description column parsing in client-side validations.

#### [MODIFY] [page.tsx (Audit Logs)](file:///c:/Users/acer/Desktop/Aryan/BreakThrough/frontend/src/app/audit-logs/page.tsx)
* Add pagination controls matching the theme at the bottom of the audit log table.
* Bind page changes to API query params.

#### [NEW] [page.tsx (Session Details)](file:///c:/Users/acer/Desktop/Aryan/BreakThrough/frontend/src/app/sessions/%5Bid%5D/page.tsx)
Create a premium page styled with the Forest Teal/Sand palette:
* Shows breadcrumb: `Programs > [Program Name] > [Session Title]`.
* Displays session title, duration, instructor, description text block, and tags.
* Embeds a modern HTML5 media player (video or audio) if `media_url` is present.
* Renders a placeholder block if no media file is attached.

---

## Verification Plan

### Automated Tests
* Run `npm run test` inside the backend directory to ensure existing tests remain green (arrays still returned by default without pagination params).
* Run `npm run build` inside the frontend directory to ensure TypeScript compile and Next.js optimization succeed without errors.

### Manual Verification
* **Name Uniqueness**: Test creating two sessions with the same title using the frontend form and verify the red error banner.
* **Bulk Upload**: Test uploading a CSV with duplicate session names and verify row-specific validation error reporting.
* **Description field**: Add a description to a session, save, and check if it persists.
* **Pagination**: Populate 12 sessions and verify that page controls display (10 on page 1, 2 on page 2) and drag-and-drop works on each page.
* **Details Page**: Click on a session title and verify the media player and metadata display correctly on the detail view.
