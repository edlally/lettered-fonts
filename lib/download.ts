/** Save a generated file. Inside the Claude artifact viewer this goes through its downloads capability;
    everywhere else it is a normal browser download. */
export async function saveBlob(blob: Blob, filename: string): Promise<'saved' | 'downloaded' | 'declined' | 'failed'> {
  const claude = (window as unknown as { claude?: { use?: (n: string) => Promise<{ save: (o: { filename: string; data: Blob }) => Promise<unknown> } | null> } }).claude;
  if (claude && typeof claude.use === 'function') {
    try {
      const dl = await claude.use('downloads');
      if (dl) {
        await dl.save({ filename, data: blob });
        return 'saved';
      }
    } catch (e) {
      return (e as { code?: string })?.code === 'declined' ? 'declined' : 'failed';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 4000);
  return 'downloaded';
}

export const blobToDataURL = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
