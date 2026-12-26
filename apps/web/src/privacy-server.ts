import { env } from 'cloudflare:workers';
import { configuredAccountApi } from './product-api';
import { privacyRequest } from './privacy-api';

export function handlePrivacy(request: Request) {
  return privacyRequest(request, configuredAccountApi(env));
}
