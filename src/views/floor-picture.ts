// The picture behind a floor (1.15): read and made smaller in the browser, then kept in Home Assistant's own picture store
// (image_upload, with every installation that has the default dashboard). Only pictures this card put there are ever deleted.
import type { HomeAssistant } from '../types';

const LONGEST = 2400, HEAVY = 8_000_000; // Home Assistant takes at most 10 MB
type Hass = Pick<HomeAssistant, 'callWS' | 'fetchWithAuth' | 'config' | 'hassUrl'>;
export interface Picture { blob: Blob; ratio: number; light: boolean }

export const canKeep = (hass?: Hass): boolean => !!hass?.fetchWithAuth && !!hass.config?.components?.includes('image_upload');

/** Where a picture is shown from: Home Assistant, or, not saved yet, this browser. */
export const pictureUrl = (hass: Hass | undefined, id: string): string => {
  if (id.startsWith('blob:')) return id;
  const path = `/api/image/serve/${id}/original`;
  return hass?.hassUrl?.(path) ?? path;
};

/** True for dark lines on light paper, false for light lines on dark. RGBA; on a transparent picture the lines decide. */
export function onLightPaper(px: ArrayLike<number>): boolean {
  let lum = 0, solid = 0;
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3] / 255;
    lum += a * (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]);
    solid += a;
  }
  if (!solid) return true;
  const mean = lum / solid;
  return solid > px.length / 8 ? mean >= 128 : mean < 128;
}

const toBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('empty'))), type, q));

/** Any picture the browser can read, as one Home Assistant takes. It is drawn anew, so what a photo says about place and camera is gone. */
export async function preparePicture(file: Blob): Promise<Picture> {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const w0 = img.naturalWidth, h0 = img.naturalHeight, long = Math.max(w0, h0);
    if (!w0 || !h0) throw new Error('no size');
    // A drawing in lines (SVG) is sharp at any size; its own is often small.
    const k = file.type === 'image/svg+xml' ? LONGEST / long : Math.min(1, LONGEST / long);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const s = document.createElement('canvas');
    s.width = s.height = 64;
    const g = s.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(c, 0, 0, 64, 64);
    const light = onLightPaper(g.getImageData(0, 0, 64, 64).data);
    let blob = await toBlob(c, file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.9);
    if (blob.size > HEAVY) {
      const x = c.getContext('2d')!;
      x.globalCompositeOperation = 'destination-over';
      x.fillStyle = light ? '#fff' : '#000';
      x.fillRect(0, 0, c.width, c.height);
      blob = await toBlob(c, 'image/jpeg', 0.85);
    }
    return { blob, ratio: c.width / c.height, light };
  } finally {
    URL.revokeObjectURL(src);
  }
}

/** Puts it in Home Assistant; returns its id there. */
export async function uploadPicture(hass: Hass, blob: Blob): Promise<string> {
  const body = new FormData();
  body.append('file', blob, `mesh-network-card-floor.${blob.type === 'image/jpeg' ? 'jpg' : 'png'}`);
  const r = await hass.fetchWithAuth!('/api/image/upload', { method: 'POST', body });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const id = ((await r.json()) as { id?: unknown }).id;
  if (typeof id !== 'string') throw new Error('no id');
  return id;
}
/** Not being able to is no reason to fail: a picture then stays behind in Home Assistant. */
export const deletePicture = (hass: Pick<Hass, 'callWS'>, id: string): Promise<unknown> => hass.callWS({ type: 'image/delete', image_id: id }).catch(() => undefined);
