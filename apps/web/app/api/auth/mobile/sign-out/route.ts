import { env } from 'cloudflare:workers';
import type { ManagedAuthEnvironment } from '../../../../../src/managed-auth-request';
import { handleMobileAuthSignOut } from '../../../../../src/mobile-auth-handoff';

export const dynamic = 'force-dynamic';

export const POST = (request: Request) =>
  handleMobileAuthSignOut(request, env as ManagedAuthEnvironment);
