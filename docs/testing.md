# Wellspring Testing & Quality Assurance Documentation

This document describes the testing architecture, validation rules, automated suites, and manual testing procedures configured for the Wellspring Content Management System.

---

## 1. Testing Philosophy
Wellspring employs an API-first integration testing strategy powered by **Jest** and **Supertest**. 

Instead of isolating functions in mock scopes, tests execute against a real running PostgreSQL instance. This validates the database schemas, PostgreSQL Row-Level Security (RLS) policies, and actual transaction rollback behaviors under simulated load.

---

## 2. Test Setup & Configuration

### Environment Variables
For testing, the backend references variables defined in your environment or local `.env` setup. The configuration connects to the local PostgreSQL instance, and a clean database state is maintained between tests.

### Execution Isolation
Each test suite utilizes the following helpers defined in [tests/helper.ts](file:///c:/Users/acer/Desktop/Aryan/BreakThrough/backend/tests/helper.ts):
* **`clearDatabase()`**: Runs `TRUNCATE creators, programs, sessions, audit_logs, idempotency_keys CASCADE;` before each test execution to ensure a clean transaction context.
* **`closePool()`**: Gracefully shuts down the PostgreSQL connection pool after all tests in a suite complete, preventing open socket leaks.

---

## 3. Automated Test Suites

The backend codebase contains **4 main integration test suites** (comprising 15 total assertions) located in the `backend/tests/` directory:

```
backend/tests/
├── helper.ts          # DB Truncate & pool shutdown helpers
├── auth.test.ts       # Authentication & JWT issuance tests
├── isolation.test.ts  # Row-Level Security (RLS) & Multi-tenancy verification
├── import.test.ts     # Bulk CSV parser, validations, and idempotency keys
└── upload.test.ts     # HMAC S3 URL signing and expiration validation
```

### 1. Authentication Test Suite (`auth.test.ts`)
Validates creator access tokens and account management:
* **Creator Signup**: Asserts that new registrations hash passwords and return a valid JWT token.
* **Duplicate Prevention**: Confirms that signing up with an already registered email returns a `400 Bad Request` with an appropriate message.
* **Creator Login**: Asserts that submitting correct credentials returns the creator profile data and a JWT token.

### 2. Multi-Tenant Isolation Test Suite (`isolation.test.ts`)
Validates database security and Row-Level Security (RLS) boundaries to guarantee absolute data privacy:
* **Cross-Tenant Program Access**: Asserts that Creator B attempting to read or update Creator A's program details fails with a `404 Not Found` (as PostgreSQL RLS filters the rows from the query scope).
* **Cross-Tenant Session Access**: Asserts that Creator B attempting to read, modify, or delete Creator A's curriculum sessions returns a `404 Not Found`.
* **Cross-Tenant Audit Logs**: Asserts that queries to the `audit_logs` table dynamically filter out rows owned by another creator, ensuring creators only view their own activity trails.

### 3. Bulk CSV Import Test Suite (`import.test.ts`)
Validates bulk operations, limits, and double-submit network issues:
* **Valid Imports**: Verifies that standard CSV files are successfully parsed and written to the database under the correct sorting order.
* **Idempotency Prevention**: Asserts that sending two identical import requests with the same `x-idempotency-key` header returns the cached response on the second attempt and writes the database records exactly once.
* **Row-Level Error Reporting**: Asserts that imports containing malformed fields (e.g. non-numeric durations or missing titles) return a JSON array listing the exact line number, column, and values that failed validation.
* **1000-Row Capacity Limit**: Asserts that uploads containing 1001 or more rows are rejected with a `400 Bad Request`.

### 4. Secure Mock S3 Upload Suite (`upload.test.ts`)
Validates cryptographic URL signatures, tamper protection, and expiration checks:
* **URL Signing**: Asserts that requesting a presigned URL returns the `key`, an expiration timestamp, and an HMAC-SHA256 signature generated with the server's `JWT_SECRET`.
* **Signature Verification**: Asserts that submitting a valid PUT request successfully writes binary streams to the local `/uploads/` mock S3 directory.
* **Tamper Prevention**: Asserts that editing the file path or altering the signature hash returns a `403 Forbidden` ("Invalid presigned URL signature").
* **Expiration Handling**: Asserts that sending an upload request after the 15-minute expiration limit has passed returns a `403 Forbidden` ("Presigned URL has expired").

---

## 4. How to Run Automated Tests

To execute the test suites, follow these commands in your shell:

```bash
# 1. Navigate to the backend folder
cd backend

# 2. Run the Jest test suite
npm run test
```

*Note: The `--runInBand` and `--detectOpenHandles` options are preset in `package.json` to prevent concurrent transaction pool issues.*

---

## 5. Manual Testing Utilities

Ready-made CSV templates are provided under the root [test_csvs/](file:///c:/Users/acer/Desktop/Aryan/BreakThrough/test_csvs) directory to test the frontend parser and bulk import dashboards:

* [valid_sessions.csv](file:///c:/Users/acer/Desktop/Aryan/BreakThrough/test_csvs/valid_sessions.csv): Standard format containing correct tags and durations.
* [minimal_sessions.csv](file:///c:/Users/acer/Desktop/Aryan/BreakThrough/test_csvs/minimal_sessions.csv): Clean, minimal record sheet.
* [invalid_sessions.csv](file:///c:/Users/acer/Desktop/Aryan/BreakThrough/test_csvs/invalid_sessions.csv): Contains structured errors to test line-by-line validation errors table.
* [duplicate_names_sessions.csv](file:///c:/Users/acer/Desktop/Aryan/BreakThrough/test_csvs/duplicate_names_sessions.csv): Contains matching session names to test uniqueness constraints.
* [max_limit_sessions.csv](file:///c:/Users/acer/Desktop/Aryan/BreakThrough/test_csvs/max_limit_sessions.csv): Exactly 1000 records.
* [over_limit_sessions.csv](file:///c:/Users/acer/Desktop/Aryan/BreakThrough/test_csvs/over_limit_sessions.csv): 1001 records to verify the size constraint blocker.
