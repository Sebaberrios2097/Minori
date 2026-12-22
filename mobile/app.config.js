const { withAppBuildGradle } = require('expo/config-plugins');

module.exports = ({ config }) => {
  if (process.env.MINORI_ANDROID_RELEASE !== 'true') return config;

  const version = process.env.MINORI_VERSION_NAME;
  const versionCode = Number(process.env.MINORI_VERSION_CODE);
  if (!/^(?:0\.\d+\.\d+|1\.0)$/.test(version || '') || !Number.isSafeInteger(versionCode) || versionCode < 1 || versionCode > 2147483647) {
    throw new Error('Configura una versión Android 0.x.y o 1.0 y un código entero ascendente.');
  }
  const origin = new URL(process.env.EXPO_PUBLIC_MINORI_API_ORIGIN || '');
  if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash || origin.hostname.endsWith('.invalid')) {
    throw new Error('Configura el origen HTTPS real de Minori para compilar el APK.');
  }

  return withAppBuildGradle({
    ...config,
    name: 'Minori', slug: 'minori-mobile', scheme: 'minori', version,
    android: { ...config.android, package: 'cl.byteseb.minori', versionCode },
  }, config => {
    // The generated release must be signed only with the distribution key.
    const pattern = /(release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/;
    if (pattern.test(config.modResults.contents)) {
      config.modResults.contents = config.modResults.contents.replace(pattern, '$1signingConfig null');
    } else if (!/release\s*\{[\s\S]*?signingConfig null/.test(config.modResults.contents)) {
      throw new Error('No se encontró la configuración de firma de release generada por Expo.');
    }
    return config;
  });
};
