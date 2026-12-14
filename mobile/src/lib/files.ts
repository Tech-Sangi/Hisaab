import { Platform } from 'react-native';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { ApiError, authHeaders, url } from './api';

/*
 * Download a file the server makes (invoice PDF, report CSV, Excel backup) with the session token and open
 * Android's share sheet, so it can go straight to WhatsApp, Viber, Gmail or Files.
 */
export async function downloadAndShare(path: string, filename: string, mimeType: string, dialogTitle: string) {
  const safe = filename.replace(/[\\/:*?"<>|]+/g, '-');
  if (Platform.OS === 'web') {
    // Development preview only: fetch with the token and hand the browser a blob.
    const response = await fetch(url(path), { headers: authHeaders() });
    if (!response.ok) throw new ApiError(response.status, `Download failed (${response.status}).`);
    const blob = await response.blob();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = safe;
    link.click();
    return;
  }
  // Fetch first so an error answer (403, 409, 5xx) is shown as a message instead of being saved as the file.
  let response: Response;
  try {
    response = await fetch(url(path), { headers: authHeaders() });
  } catch {
    throw new ApiError(0, 'The download didn’t finish. Check your connection and try again.');
  }
  if (!response.ok) {
    let detail = `Download failed (${response.status}).`;
    try { const body = await response.json(); if (typeof body?.detail === 'string') detail = body.detail; } catch { /* not JSON */ }
    throw new ApiError(response.status, detail);
  }
  const file = new File(Paths.cache, safe);
  if (file.exists) file.delete();
  file.create();
  file.write(new Uint8Array(await response.arrayBuffer()));
  if (!(await Sharing.isAvailableAsync())) throw new ApiError(0, 'Sharing isn’t available on this phone.');
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle, UTI: mimeType === 'application/pdf' ? 'com.adobe.pdf' : undefined });
}

export const MIME = {
  pdf: 'application/pdf',
  csv: 'text/csv',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const;
