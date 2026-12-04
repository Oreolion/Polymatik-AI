import { env } from 'cloudflare:workers';
import { notFound } from 'next/navigation';
import DiscoverClient from '../discover-client';
import { learningPreviewEnabled, pathStepId } from '../../src/learning-path';
import { requestResourceDetail } from '../../src/resource-request';
export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Learn preview — Polymatik AI',
  robots: { index: false, follow: false },
};
export default async function LearnPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!learningPreviewEnabled(env)) notFound();
  const step = pathStepId((await searchParams)?.step);
  const lesson = await requestResourceDetail('math-calculus');
  return (
    <DiscoverClient
      learningPage
      learningPreview
      {...(step ? { learningStep: step } : {})}
      learningVideoAvailable={
        lesson.status === 'ready' &&
        lesson.resource.id === 'math-calculus' &&
        lesson.resource.kind === 'Video'
      }
      expandedCatalog
    />
  );
}
