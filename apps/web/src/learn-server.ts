import { env } from 'cloudflare:workers';
import { configuredAccountApi } from './product-api';
import { learnRequest } from './learn-api';

export function handleLearn(request: Request) {
  return learnRequest(request, configuredAccountApi(env));
}
