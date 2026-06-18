import { Request } from 'express';

export interface CreatorTokenPayload {
  id: string;
  email: string;
  brandName: string;
  creatorName: string;
  creatorProfileImage?: string;
}

export interface AuthenticatedRequest extends Request {
  creator?: CreatorTokenPayload;
}
