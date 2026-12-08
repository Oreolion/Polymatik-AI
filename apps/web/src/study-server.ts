import { env } from 'cloudflare:workers';
import { configuredAccountApi } from './product-api';
import { studyRequest } from './study-api';
export function handleStudy(request: Request) {
  return studyRequest(request, configuredAccountApi(env));
}
