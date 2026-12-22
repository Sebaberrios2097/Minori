export const androidReleaseRepository = 'Sebaberrios2097/Minori';

export interface AndroidRelease {
  tag: string;
  apkUrl: string;
  manifestUrl: string;
  apkSize: number;
}

export function androidRepository(value?: string) {
  const repository = value?.trim() || androidReleaseRepository;
  if (!/^[a-z\d_-]+\/[a-z\d_.-]+$/i.test(repository) || /\/(?:\.|\.\.)$/.test(repository)) {
    throw new Error('El repositorio Android no es válido.');
  }
  return repository;
}

export async function latestAndroidRelease(repository?: string, transport: typeof fetch = fetch): Promise<AndroidRelease | null> {
  const repo = androidRepository(repository);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await transport(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' }, credentials: 'omit', signal: controller.signal,
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error('No se pudo consultar GitHub.');
    const release = await response.json();
    if (release.draft !== false || release.prerelease !== false || typeof release.tag_name !== 'string' || !/^android-v\d+\.\d+(?:\.\d+)?$/.test(release.tag_name) || !Array.isArray(release.assets)) return null;
    const tag: string = release.tag_name;
    const prefix = `https://github.com/${repo}/releases/download/${tag}/`;
    const apk = release.assets.find((asset: { name?: string }) => asset.name === 'Minori.apk');
    const manifest = release.assets.find((asset: { name?: string }) => asset.name === 'update.json');
    if (!apk || !manifest || apk.state !== 'uploaded' || manifest.state !== 'uploaded' || apk.browser_download_url !== `${prefix}Minori.apk` || manifest.browser_download_url !== `${prefix}update.json` || !Number.isSafeInteger(apk.size) || apk.size <= 0) return null;
    return { tag, apkUrl: apk.browser_download_url, manifestUrl: manifest.browser_download_url, apkSize: apk.size };
  } finally {
    clearTimeout(timer);
  }
}
