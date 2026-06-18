'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AppShell } from '../../../../components/layout/AppShell';
import { api, getCookie } from '../../../../services/api';

interface ValidationError {
  row: number;
  column: string;
  value: string;
  message: string;
}

export default function CsvImportPage() {
  const params = useParams();
  const router = useRouter();
  const programId = params.id as string;

  const [programName, setProgramName] = useState('Workspace');
  const [csvText, setCsvText] = useState('');
  const [fileName, setFileName] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);
  
  const [validationErrors, setValidationErrors] = useState<ValidationError[]>([]);
  const [isValidated, setIsValidated] = useState(false);
  const [totalRows, setTotalRows] = useState(0);
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (programId) {
      api.get<{ name: string }>(`/programs/${programId}`)
        .then((data) => setProgramName(data.name))
        .catch(() => setProgramName('Workspace'));
    }
  }, [programId]);

  // Client-side parser and validator
  const validateCSV = (text: string) => {
    const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
    if (lines.length === 0) {
      return { errors: [{ row: 1, column: 'File', value: '', message: 'CSV file is empty.' }], rowCount: 0 };
    }

    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    const expectedHeaders = ['title', 'duration', 'instructor_name', 'tags', 'media_url'];
    
    // Check headers
    const headerErrors: ValidationError[] = [];
    expectedHeaders.forEach((expected) => {
      if (!headers.includes(expected)) {
        headerErrors.push({
          row: 1,
          column: 'Header',
          value: headers.join(','),
          message: `Missing required header "${expected}"`,
        });
      }
    });

    if (headerErrors.length > 0) {
      return { errors: headerErrors, rowCount: 0 };
    }

    const dataRows = lines.slice(1);
    const rowCount = dataRows.length;
    const errors: ValidationError[] = [];

    if (rowCount > 1000) {
      errors.push({
        row: 1,
        column: 'Row Count',
        value: rowCount.toString(),
        message: 'CSV exceeds strict limit of 1000 rows.',
      });
      return { errors, rowCount };
    }

    // Map headers to indices
    const titleIdx = headers.indexOf('title');
    const durationIdx = headers.indexOf('duration');
    const instructorIdx = headers.indexOf('instructor_name');
    const tagsIdx = headers.indexOf('tags');
    const mediaIdx = headers.indexOf('media_url');

    // Simple CSV parser that respects double quotes for tags
    const parseCsvLine = (line: string) => {
      const result = [];
      let current = '';
      let inQuotes = false;
      
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"') {
          inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
          result.push(current.trim());
          current = '';
        } else {
          current += char;
        }
      }
      result.push(current.trim());
      return result;
    };

    // Track seen titles in the CSV to detect intra-CSV duplicates
    const csvSeenTitles = new Map<string, number[]>();
    dataRows.forEach((rowText, idx) => {
      const cols = parseCsvLine(rowText);
      const title = cols[titleIdx]?.trim();
      if (title) {
        const lowerTitle = title.toLowerCase();
        if (!csvSeenTitles.has(lowerTitle)) {
          csvSeenTitles.set(lowerTitle, []);
        }
        csvSeenTitles.get(lowerTitle)!.push(idx + 2); // Row numbers (1-indexed + header)
      }
    });

    dataRows.forEach((rowText, idx) => {
      const rowNum = idx + 2; // 1-indexed, +1 for header, +1 for 0-index offset
      const cols = parseCsvLine(rowText);

      // Check column count
      if (cols.length < expectedHeaders.length) {
        errors.push({
          row: rowNum,
          column: 'Columns',
          value: rowText,
          message: `Expected at least ${expectedHeaders.length} columns, found ${cols.length}.`,
        });
        return;
      }

      const title = cols[titleIdx];
      const durationStr = cols[durationIdx];
      const instructor = cols[instructorIdx];
      const mediaUrl = cols[mediaIdx];

      // Validate title
      if (!title) {
        errors.push({
          row: rowNum,
          column: 'title',
          value: '',
          message: 'Session title is required and cannot be empty.',
        });
      } else {
        // Check duplicate within the CSV itself
        const rowsWithThisTitle = csvSeenTitles.get(title.toLowerCase());
        if (rowsWithThisTitle && rowsWithThisTitle.length > 1) {
          errors.push({
            row: rowNum,
            column: 'title',
            value: title,
            message: `Title is duplicated in the CSV (found on rows: ${rowsWithThisTitle.join(', ')})`,
          });
        }
      }

      // Validate duration
      const duration = Number(durationStr);
      if (!durationStr || isNaN(duration) || duration <= 0 || !Number.isInteger(duration)) {
        errors.push({
          row: rowNum,
          column: 'duration',
          value: durationStr,
          message: 'Duration must be a positive integer representing seconds.',
        });
      }

      // Validate instructor
      if (!instructor) {
        errors.push({
          row: rowNum,
          column: 'instructor_name',
          value: '',
          message: 'Instructor name is required.',
        });
      }

      // Validate media URL
      if (mediaUrl) {
        try {
          // Remove wrapping quotes if any
          const cleanUrl = mediaUrl.replace(/^["']|["']$/g, '');
          new URL(cleanUrl);
        } catch {
          errors.push({
            row: rowNum,
            column: 'media_url',
            value: mediaUrl,
            message: 'Media URL must be a valid, well-formed absolute URL.',
          });
        }
      }
    });

    return { errors, rowCount };
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processFile(file);
  };

  const processFile = (file: File) => {
    setFileName(file.name);
    setSubmitError('');

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      setCsvText(text);

      const { errors, rowCount } = validateCSV(text);
      setValidationErrors(errors);
      setTotalRows(rowCount);
      setIsValidated(true);
    };
    reader.onerror = () => {
      setSubmitError('Failed to read file contents.');
    };
    reader.readAsText(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    
    const file = e.dataTransfer.files?.[0];
    if (file && file.name.endsWith('.csv')) {
      processFile(file);
    } else {
      setSubmitError('Please upload a valid CSV file.');
    }
  };

  const handleConfirmUpload = async () => {
    if (!isValidated || validationErrors.length > 0 || !csvText) return;

    setIsSubmitting(true);
    setSubmitError('');

    // Generate unique idempotency key for this upload request
    const idempotencyKey = `csv-import-${programId}-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';
      const response = await fetch(`${baseUrl}/programs/${programId}/sessions/import`, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/csv',
          'Authorization': `Bearer ${getCookie('wellspring_token')}`,
          'x-idempotency-key': idempotencyKey,
        },
        body: csvText,
      });

      const data = await response.json();
      if (!response.ok) {
        if (data.errors && Array.isArray(data.errors)) {
          const mappedErrors: ValidationError[] = data.errors.map((err: any) => ({
            row: err.row,
            column: err.field,
            value: err.value,
            message: err.reason
          }));
          setValidationErrors(mappedErrors);
          throw new Error('Import failed: One or more sessions contain validation errors. Review the table below.');
        }
        throw new Error(data.error || 'Bulk upload failed');
      }

      // Redirect back to program page
      router.push(`/programs/${programId}?success=imported`);
    } catch (err: any) {
      setSubmitError(err.message || 'Something went wrong during backend import.');
      setIsSubmitting(false);
    }
  };

  const triggerFileSelect = () => {
    fileInputRef.current?.click();
  };

  return (
    <AppShell>
      <div className="space-y-8 animate-in fade-in duration-300">
        {/* Navigation Breadcrumb */}
        <div className="flex items-center gap-2 text-sm text-outline font-semibold">
          <Link href="/programs" className="hover:text-primary transition">
            Programs
          </Link>
          <span className="material-symbols-outlined text-sm">chevron_right</span>
          <Link href={`/programs/${programId}`} className="hover:text-primary transition">
            {programName}
          </Link>
          <span className="material-symbols-outlined text-sm">chevron_right</span>
          <span className="text-secondary">Bulk CSV Import</span>
        </div>

        {/* Header Title */}
        <div className="flex flex-col gap-1">
          <h2 className="font-display font-extrabold text-3xl text-primary">Bulk Session Upload</h2>
          <p className="text-secondary text-sm font-medium">
            Upload a spreadsheet of sessions. The system will perform row-level structure and type checks before committing.
          </p>
        </div>

        {submitError && (
          <div className="p-4 bg-error-container text-error rounded-xl text-sm border border-error/15 font-medium flex items-center gap-3">
            <span className="material-symbols-outlined">warning</span>
            <div>{submitError}</div>
          </div>
        )}

        {/* Drag and Drop Zone */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={triggerFileSelect}
          className={`border-2 border-dashed rounded-3xl p-12 text-center cursor-pointer transition flex flex-col items-center justify-center gap-4 ${
            isDragOver
              ? 'border-primary bg-primary/5'
              : 'border-outline/30 bg-white hover:border-primary/50'
          }`}
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept=".csv"
            className="hidden"
          />
          <div className="w-16 h-16 bg-primary/5 rounded-2xl flex items-center justify-center text-primary">
            <span className="material-symbols-outlined text-3xl">upload_file</span>
          </div>
          <div>
            <div className="font-display font-bold text-lg text-primary">
              {fileName ? fileName : 'Drag and drop your CSV file here'}
            </div>
            <p className="text-outline text-xs mt-1">
              or click to browse local files (max 1000 rows)
            </p>
          </div>
          <div className="text-[10px] text-outline font-bold tracking-wider uppercase border border-outline/10 bg-surface-container px-3 py-1 rounded-lg">
            Template: title, duration, instructor_name, tags, media_url
          </div>
        </div>

        {/* Validation Board */}
        {isValidated && (
          <div className="bg-white rounded-3xl border border-outline/10 p-6 space-y-6 shadow-sm">
            <h3 className="font-display font-bold text-lg text-primary flex items-center gap-2">
              <span className="material-symbols-outlined text-secondary">analytics</span>
              Validation Board
            </h3>

            {/* Parsing Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-surface-container/40 p-4 rounded-2xl border border-outline/10">
                <div className="text-xs font-semibold text-outline">Total Sessions Detected</div>
                <div className="font-display font-extrabold text-2xl text-primary mt-1">
                  {totalRows}
                </div>
              </div>
              <div className="bg-surface-container/40 p-4 rounded-2xl border border-outline/10">
                <div className="text-xs font-semibold text-outline">Validation Status</div>
                <div className="mt-1 flex items-center gap-1.5">
                  {validationErrors.length === 0 ? (
                    <span className="text-emerald-600 font-bold text-sm flex items-center gap-1">
                      <span className="material-symbols-outlined text-base">check_circle</span>
                      All Rows Valid
                    </span>
                  ) : (
                    <span className="text-error font-bold text-sm flex items-center gap-1">
                      <span className="material-symbols-outlined text-base">error</span>
                      {validationErrors.length} Issue(s) Found
                    </span>
                  )}
                </div>
              </div>
              <div className="bg-surface-container/40 p-4 rounded-2xl border border-outline/10">
                <div className="text-xs font-semibold text-outline">Action Readiness</div>
                <div className="mt-1">
                  {validationErrors.length === 0 ? (
                    <span className="text-primary font-bold text-sm">Ready to Upload</span>
                  ) : (
                    <span className="text-outline font-semibold text-sm">Upload Locked</span>
                  )}
                </div>
              </div>
            </div>

            {/* Error Table if invalid */}
            {validationErrors.length > 0 && (
              <div className="space-y-3">
                <div className="text-sm font-bold text-error">Line-by-line Validation Errors:</div>
                <div className="overflow-x-auto border border-outline/10 rounded-2xl">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-error-container/10 border-b border-outline/10 text-xs font-bold text-secondary uppercase tracking-wider">
                        <th className="p-4">Row #</th>
                        <th className="p-4">Field Name</th>
                        <th className="p-4">Found Value</th>
                        <th className="p-4">Error Cause</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline/10 text-sm">
                      {validationErrors.map((err, i) => (
                        <tr key={i} className="hover:bg-error-container/5">
                          <td className="p-4 font-bold text-primary">Row {err.row}</td>
                          <td className="p-4 font-semibold text-secondary">
                            <span className="bg-surface-container px-2 py-1 rounded text-xs border border-outline/5 font-mono">
                              {err.column}
                            </span>
                          </td>
                          <td className="p-4 max-w-xs truncate text-outline font-mono text-xs">
                            {err.value || <em className="text-outline/40">empty</em>}
                          </td>
                          <td className="p-4 text-error font-medium">{err.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Confirmation Area */}
            <div className="pt-4 border-t border-outline/10 flex items-center justify-end gap-4">
              <Link
                href={`/programs/${programId}`}
                className="px-6 py-3 border border-outline/30 rounded-xl font-medium text-sm text-secondary hover:bg-surface-container transition cursor-pointer"
              >
                Cancel
              </Link>
              <button
                onClick={handleConfirmUpload}
                disabled={isSubmitting || validationErrors.length > 0 || totalRows === 0}
                className="px-6 py-3 bg-primary text-white font-display font-medium rounded-xl text-sm hover:bg-primary-hover transition disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer shadow-sm flex items-center gap-2"
              >
                {isSubmitting ? 'Importing...' : 'Confirm Upload'}
                <span className="material-symbols-outlined text-lg">check</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
