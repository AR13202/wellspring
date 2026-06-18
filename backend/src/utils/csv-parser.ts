import { Readable } from 'stream';
import csvParser from 'csv-parser';

export interface CSVRow {
  title?: string;
  duration?: string;
  instructor_name?: string;
  tags?: string;
  media_url?: string;
  description?: string;
}

/**
 * Parses raw CSV string data into an array of typed objects.
 */
export function parseCSV(csvText: string): Promise<CSVRow[]> {
  return new Promise((resolve, reject) => {
    const results: CSVRow[] = [];
    const stream = Readable.from([csvText]);
    stream
      .pipe(csvParser())
      .on('data', (data) => results.push(data))
      .on('end', () => resolve(results))
      .on('error', (err) => reject(err));
  });
}
