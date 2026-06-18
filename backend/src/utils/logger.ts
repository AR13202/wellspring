import winston from 'winston';
import { requestContextStorage } from './context';

const logFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    const context = requestContextStorage.getStore();
    const logObj = {
      timestamp,
      level,
      request_id: context?.requestId || null,
      tenant_id: context?.tenantId || null,
      message,
      metadata: Object.keys(meta).length ? meta : undefined,
    };
    return JSON.stringify(logObj);
  })
);

export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: logFormat,
  transports: [
    new winston.transports.Console()
  ],
});
export default logger;
