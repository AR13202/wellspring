Loom Video Link: https://www.loom.com/share/b99e590592e042f2a968d303ce49b65b

# Wellspring Wellness CMS

Wellspring is a multi-tenant content management system (CMS) tailored for wellness creators. It allows creators to manage program curriculums, organize sessions, perform idempotent bulk CSV session uploads with row-level error reporting, stage binary uploads, and track admin action histories.

---

## Technical Stack Overview

* **Frontend**: Next.js App Router (TypeScript, Tailwind CSS v4, React 19)
* **Backend**: Node.js + Express (TypeScript, ts-node, Jest)
* **Database**: PostgreSQL (Raw SQL migrations, transaction-scoped Row-Level Security policies)
* **Authentication**: JWT access tokens stored in secure browser cookies, with creator metadata cached in localStorage for multi-tab state syncing.

---

## Key Features

1. **Strict Data Layer Isolation**: Row-Level Security (RLS) policies are forced database-wide. Standard operations run inside scoped transaction wrappers, restricting read/write queries to the active tenant.
2. **Bulk CSV Imports**: Upload CSV spreadsheets with up to 1000 sessions. Includes client-side pre-validations and backend validation passes checking syntax, data types, and title duplicates (both intra-file and database clashes) with row-by-row error reporting.
3. **Double-Write Protection**: Implements transaction-level caching using unique client-provided idempotency keys to ensure retry requests never result in duplicate database writes.
4. **Mock S3 Upload Stream**: Simulates S3 pre-signed URL uploads by generating query signature tokens and writing binary streams directly to disk to minimize server memory footprints.
5. **Interactive Workspace**: Features list pagination, inline session detail editing, and drag-and-drop session rank reordering with page offsets.
6. **Detailed Playback Screen**: A premium details view for individual sessions displaying duration, instructor, tags, description blocks, and an HTML5 player for audio/video media.
7. **JSON Audit Logs**: Admin mutations are logged in the database and traced using structured Winston JSON logs, tagged automatically with request and tenant IDs via `AsyncLocalStorage` request hooks.

---

## How to Setup & Run

### Prerequisites
* **Node.js** (v20 or higher)
* **npm** (v10 or higher)
* **PostgreSQL** (v18 or local instance)

---

### 1. Backend Setup

1. Navigate to the backend directory:
   ```bash
   cd backend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create your `.env` file from the example:
   ```bash
   cp .env.example .env
   ```
4. Configure the environment variables in `.env`.
   
   > [!IMPORTANT]
   > **Row-Level Security Credentials**
   > To enforce PostgreSQL RLS policies during local development, do not use the default `postgres` superuser credentials (superusers bypass RLS policies). Ensure you create a dedicated non-superuser role (e.g. `wellspring_app` with password `wellspring_app_pass`) and configure it under `DB_APP_USER` and `DB_APP_PASSWORD`.

5. Run database migrations:
   ```bash
   npm run db:migrate
   ```
6. Seed the database with mock accounts and curriculums:
   ```bash
   npm run db:seed
   ```
   *(To wipe and force re-seed, run: `npx ts-node seeds/seed.ts --force`)*
   
7. Start the backend developer server:
   ```bash
   npm run dev
   ```
   The backend will start and listen on port **`5000`**.

8. (Optional) Run tests:
   ```bash
   npm test
   ```
   *Note: Running Jest integration tests truncates database tables, so you must run the database seeder again after running tests!*

---

### 2. Frontend Setup

1. Open a new terminal and navigate to the frontend directory:
   ```bash
   cd ../frontend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create your `.env` file from the example:
   ```bash
   cp .env.example .env
   ```
4. Verify the `.env` contents point to the active backend:
   ```env
   NEXT_PUBLIC_API_URL=http://localhost:5000/api
   ```
5. Start the frontend developer server:
   ```bash
   npm run dev
   ```
   The frontend will start and run on port **`3000`** (accessible at [http://localhost:3000](http://localhost:3000)).

6. (Optional) Compile production build:
   ```bash
   npm run build
   ```

---

## Local Verification Guidelines

To verify the application's full range of capabilities:

1. Navigate to [http://localhost:3000/login](http://localhost:3000/login)
2. Log in using a seeded creator account:
   * **Email**: `alex@wellspring.co`
   * **Password**: `password123`
3. Try these operations:
   * **Workspace**: Select "30-Day Sleep Reset", add a session, edit details, or test list pagination controls.
   * **Duplication Warning**: Try adding a session with the title `Session 1: Intro to 30-Day` (which already exists) and check the red title clash alert.
   * **Bulk Import Error Rows**: Go to "Bulk CSV Import", upload the template `test_csvs/duplicate_names_sessions.csv` (contains intra-file duplicate titles and db conflicts), and review the row-by-row error table.
   * **Media Playback**: Click a session title link to view its premium detail page and trigger audio/video playback.
   * **Audit Log Viewer**: Visit `/audit-logs` in the sidebar and verify pagination and action filters are operational.
