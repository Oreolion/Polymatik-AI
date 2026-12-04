import DiscoverClient from '../discover-client';
import { env } from 'cloudflare:workers';
import { configuredProductApi } from '../../src/product-api';
import { learningPreviewEnabled } from '../../src/learning-path';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Profile — Polymatik AI' };

export default function ProfilePage() {
  return (
    <DiscoverClient
      profilePage
      learningPreview={learningPreviewEnabled(env)}
      expandedCatalog={configuredProductApi(env).catalogVersion === 'v2'}
    />
  );
}
