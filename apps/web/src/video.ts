/** Resolve only explicit, validated watch URLs. No remote discovery or SDK.
 * University lessons retain their authoritative source page; do not guess a
 * matching video or turn arbitrary catalog URLs into iframe destinations.
 */
export function videoEmbed(resource: {
  kind: string;
  url: string;
}): string | null {
  if (resource.kind !== 'Video') return null;
  try {
    const url = new URL(resource.url);
    const id = url.searchParams.get('v');
    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'www.youtube.com' ||
      url.port ||
      url.username ||
      url.password ||
      url.pathname !== '/watch' ||
      url.hash ||
      [...url.searchParams.keys()].length !== 1 ||
      !id ||
      !/^[A-Za-z0-9_-]{11}$/.test(id)
    )
      return null;
    return `https://www.youtube-nocookie.com/embed/${id}?playsinline=1&rel=0`;
  } catch {
    return null;
  }
}
