import { env } from 'cloudflare:workers';
import type { ManagedAuthEnvironment } from '../../../../../src/managed-auth-request';
import { handleMobileAuthComplete } from '../../../../../src/mobile-auth-handoff';

export const dynamic = 'force-dynamic';

export const GET = (request: Request) =>
  handleMobileAuthComplete(request, env as ManagedAuthEnvironment);
