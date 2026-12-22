import { androidReleaseRepository, latestAndroidRelease } from '../../frontend/src/domain/android-release.ts';

export interface AndroidUpdate {
  versionName: string;
  versionCode: number;
  sha256: string;
  size: number;
  apkUrl: string;
}

export async function findAndroidUpdate(installed: { packageId: string; versionCode: number; sdk: number }, transport: typeof fetch = fetch): Promise<AndroidUpdate | null> {
  const release = await latestAndroidRelease(androidReleaseRepository, transport);
  if (!release) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await transport(release.manifestUrl, { credentials: 'omit', signal: controller.signal });
    if (!response.ok) throw new Error('No se pudo consultar la versión de Minori.');
    const manifest = await response.json();
    if (manifest.packageId !== installed.packageId || typeof manifest.versionName !== 'string' || `android-v${manifest.versionName}` !== release.tag ||
      !Number.isSafeInteger(manifest.versionCode) || manifest.versionCode <= 0 || manifest.versionCode > 2147483647 ||
      !Number.isSafeInteger(manifest.minSdk) || manifest.minSdk < 24 ||
      manifest.apk !== 'Minori.apk' || manifest.size !== release.apkSize || manifest.size > 300 * 1024 * 1024 ||
      typeof manifest.sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(manifest.sha256)) {
      throw new Error('Los metadatos de la actualización no son válidos.');
    }
    if (manifest.versionCode <= installed.versionCode || manifest.minSdk > installed.sdk) return null;
    return { versionName: manifest.versionName, versionCode: manifest.versionCode, sha256: manifest.sha256, size: manifest.size, apkUrl: release.apkUrl };
  } finally {
    clearTimeout(timer);
  }
}
