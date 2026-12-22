import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Platform, View } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { applicationId, nativeApplicationVersion, nativeBuildVersion } from 'expo-application';
import { findAndroidUpdate, type AndroidUpdate } from './update';
import { Button, ErrorNotice, Label, Panel } from './ui';

type Updater = {
  addListener(event: 'onProgress', listener: (event: { percent: number }) => void): { remove(): void };
  install(url: string, sha256: string, size: number, code: number, name: string): Promise<'permission' | 'installer'>;
  cancel(): void;
};
const native = requireOptionalNativeModule<Updater>('MinoriApkUpdater');
export const installedVersion = nativeApplicationVersion ?? 'Desarrollo';

export function useAndroidUpdates() {
  const [update, setUpdate] = useState<AndroidUpdate | null>(null);
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState('');
  const lock = useRef(false);
  const check = useCallback(async (manual = false) => {
    if (lock.current) return;
    if (!applicationId || !nativeBuildVersion || !native) {
      if (manual) setStatus('El actualizador no está disponible en esta compilación.');
      return;
    }
    lock.current = true;
    setChecking(true);
    if (manual) setStatus('');
    try {
      const result = await findAndroidUpdate({ packageId: applicationId, versionCode: Number(nativeBuildVersion), sdk: Number(Platform.Version) });
      if (result) setUpdate(result);
      else if (manual) setStatus('No hay una actualización compatible disponible.');
    } catch {
      if (manual) setStatus('No se pudo comprobar si hay una actualización. Intenta de nuevo.');
    } finally {
      lock.current = false;
      setChecking(false);
    }
  }, []);
  useEffect(() => { void check(); }, [check]);
  return { update, dismiss: () => setUpdate(null), checking, status, check };
}

export function UpdateNotice({ update, dismiss }: { update: AndroidUpdate; dismiss: () => void }) {
  const [downloading, setDownloading] = useState(false);
  const [percent, setPercent] = useState(0);
  const [message, setMessage] = useState('');
  const lock = useRef(false);
  useEffect(() => {
    const subscription = native?.addListener('onProgress', event => setPercent(event.percent));
    return () => subscription?.remove();
  }, []);

  const download = async () => {
    if (!native || lock.current) return;
    lock.current = true;
    setDownloading(true);
    setPercent(0);
    setMessage('');
    try {
      const result = await native.install(update.apkUrl, update.sha256, update.size, update.versionCode, update.versionName);
      if (result === 'permission') setMessage('Permite instalar aplicaciones desde Minori en los ajustes de Android y vuelve a pulsar Actualizar.');
      else setMessage('Confirma la instalación en Android.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo instalar la actualización.');
    } finally {
      lock.current = false;
      setDownloading(false);
    }
  };

  return <Modal transparent animationType="fade" visible onRequestClose={downloading ? () => native?.cancel() : dismiss}>
    <View style={{ flex: 1, backgroundColor: '#0009', justifyContent: 'center', padding: 24 }}>
      <Panel><Label bold size={23}>Actualización disponible</Label>
        <Label>Minori {update.versionName} · {(update.size / 1024 / 1024).toFixed(1)} MB</Label>
        <Label muted>Descarga la nueva versión desde GitHub y confirma su instalación en Android.</Label>
        <ErrorNotice message={message}/>
        {downloading ? <><Label>Descargando… {percent}%</Label><Button title="Cancelar descarga" secondary onPress={() => native?.cancel()}/></>
          : <><Button title="Actualizar" onPress={() => void download()}/><Button title="Más tarde" secondary onPress={dismiss}/></>}
      </Panel>
    </View>
  </Modal>;
}
