import { env } from 'cloudflare:workers';
import type { ManagedAuthEnvironment } from '../../../../../src/managed-auth-request';
import { handleMobileAuthStart } from '../../../../../src/mobile-auth-handoff';

export const dynamic = 'force-dynamic';

export const GET = (request: Request) =>
  handleMobileAuthStart(request, env as ManagedAuthEnvironment);
