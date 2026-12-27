import { env } from 'cloudflare:workers';
import { configuredAccountApi } from './product-api';
import { shelvesRequest } from './shelves-api';

export function handleShelves(request: Request) {
  return shelvesRequest(request, configuredAccountApi(env));
}
