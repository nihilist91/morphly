// Shared "pick one PDF (unlocking it if needed)" step for the custom PDF screens (organize, sign).
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import * as pdf from '@/engine/pdf';
import { useT } from '@/i18n/useT';
import { errorText } from '@/lib/errors';
import type { FileRef } from '@/lib/types';
import { newScratchDir, pickFiles, readBytes, writeFile } from '@/platform/files';
import { useApp } from '@/store/useApp';
import { Input, Notice } from './kit';
import { Button, Card, EmptyState, T } from './ui';

export interface LoadedPdf {
  file: FileRef;
  /** Readable (decrypted) copy for rendering */
  uri: string;
  bytes: Uint8Array;
  info: pdf.PdfInfo;
}

export function usePdfSource(pickLabel: string) {
  const t = useT();
  const [file, setFile] = useState<FileRef | null>(() => useApp.getState().inbox?.find((x) => /\.pdf$/i.test(x.name)) ?? null);
  const [loaded, setLoaded] = useState<LoadedPdf | null>(null);
  const [needPw, setNeedPw] = useState(false);
  const [pw, setPw] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = async (f: FileRef, password?: string) => {
    try {
      let bytes = await readBytes(f.uri);
      setError(null);
      let uri = f.uri;
      if (await pdf.isEncrypted(bytes)) {
        if (!password) {
          setNeedPw(true);
          return;
        }
        bytes = await pdf.unlockPdf(bytes, password);
        uri = (await writeFile(newScratchDir(), 'unlocked.pdf', bytes)).uri;
      }
      const info = await pdf.pdfInfo(bytes);
      setNeedPw(false);
      setLoaded({ file: f, uri, bytes, info });
    } catch (e) {
      setError(errorText(e));
    }
  };

  const pick = async () => {
    const [f] = await pickFiles(['pdf'], false);
    if (f) {
      setFile(f);
      setLoaded(null);
      load(f);
    }
  };

  useEffect(() => {
    useApp.getState().takeInbox();
    const timer = file ? setTimeout(() => load(file), 0) : undefined;
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const gate = !loaded ? (
    <View style={{ padding: 16, gap: 14, flex: 1, justifyContent: needPw || error ? 'flex-start' : 'center' }}>
      {!file && <EmptyState icon="document-text-outline" title={pickLabel} body="" action={t('org.pick')} onAction={pick} />}
      {file && !needPw && !error && <T muted style={{ textAlign: 'center' }}>{t('org.loading')}</T>}
      {needPw && file && (
        <Card style={{ gap: 10 }}>
          <T v="h2">{t('run.passwordTitle')}</T>
          <T muted>{t('run.passwordBody')}</T>
          <Input value={pw} onChangeText={setPw} placeholder={t('run.passwordPh')} secureTextEntry autoFocus onSubmitEditing={() => load(file, pw)} />
          <Button title={t('run.unlockRun')} icon="lock-open-outline" onPress={() => load(file, pw)} disabled={!pw} />
        </Card>
      )}
      {error && (
        <>
          <Notice tone="danger" icon="alert-circle" text={error} />
          <Button title={t('org.pick')} kind="soft" onPress={pick} />
        </>
      )}
    </View>
  ) : null;

  return { loaded, gate, pick };
}
