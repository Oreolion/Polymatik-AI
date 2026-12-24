import { env } from 'cloudflare:workers';
import { configuredAccountApi } from './product-api';
import { memoryRequest } from './memory-api';

export function handleMemory(request: Request) {
  return memoryRequest(request, configuredAccountApi(env));
}
