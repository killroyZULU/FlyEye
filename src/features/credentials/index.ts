import { lazy } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../lib/database.types';
import type { ReviewGateway } from './review-gateway';
export type { ReviewGateway };

export function createReviewGateway(client: SupabaseClient<Database>): ReviewGateway {
  const load = async () => (await import('./review-gateway')).createReviewGateway(client);
  return {
    queue: async (...args) => (await load()).queue(...args),
    compare: async (...args) => (await load()).compare(...args),
    evidence: async (...args) => (await load()).evidence(...args),
  };
}
export { createOwnerGateway, type OwnerGateway } from './owner-gateway';

export const CredentialPanel = lazy(() =>
  import('./CredentialPanel').then((module) => ({ default: module.CredentialPanel })),
);
export type { CredentialRequest, CredentialResult } from './workspace';
export const loadCredentialWorkspace = () => import('./workspace');
