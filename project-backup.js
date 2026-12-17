'use strict';

const ProjectBackup = (() => {
  const endpoint = '/_archive/project';
  const signature = 0x59423236; // YB26
  const headerSize = 8;
  const photoFields = ['blob', 'original'];
  const served = location.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(location.hostname);

  function pack(events) {
    const photos = [];
    let offset = 0;
    const entries = events.map(event => event.deleted ? event : {
      ...event,
      photos: event.photos.map(photo => {
        const metadata = { ...photo };
        for (const field of photoFields) {
          const blob = photo[field];
          if (!(blob instanceof Blob)) continue;
          metadata[field] = { offset, size: blob.size, type: blob.type };
          photos.push(blob);
          offset += blob.size;
        }
        return metadata;
      }),
    });
    const metadata = new TextEncoder().encode(JSON.stringify({ version: 1, events: entries }));
    const header = new DataView(new ArrayBuffer(headerSize));
    header.setUint32(0, signature);
    header.setUint32(4, metadata.length);
    return new Blob([header.buffer, metadata, ...photos], { type: 'application/octet-stream' });
  }

  async function unpack(file) {
    const header = new DataView(await file.slice(0, headerSize).arrayBuffer());
    if (header.byteLength !== headerSize || header.getUint32(0) !== signature) throw new Error('Неверный формат копии');
    const start = headerSize + header.getUint32(4);
    if (start > file.size) throw new Error('Копия неполная');
    const { version, events } = JSON.parse(await file.slice(headerSize, start).text());
    if (version !== 1 || !Array.isArray(events)) throw new Error('Неверный формат копии');
    for (const event of events) {
      if (event.deleted) continue;
      for (const photo of event.photos) {
        for (const field of photoFields) {
          if (photo[field] == null) continue;
          const { offset, size, type } = photo[field];
          if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(size) || offset < 0 || size < 0 ||
              offset + size > file.size - start) throw new Error('Фотография в копии неполная');
          photo[field] = file.slice(start + offset, start + offset + size, type);
        }
      }
    }
    return events;
  }

  async function load() {
    if (Array.isArray(window.YEAR_PROJECT_EVENTS)) return window.YEAR_PROJECT_EVENTS;
    if (!served) return [];
    const response = await fetch(endpoint, { cache: 'no-store' });
    if (response.status === 204 || response.status === 404) return [];
    if (!response.ok) throw new Error('Копия проекта недоступна');
    return unpack(await response.blob());
  }

  function download(file) {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    const stamp = new Date().toISOString().replace(/\D/g, '');
    link.href = url;
    link.download = `yearbook-${stamp}.yearbook`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  async function save(events) {
    if (!events.length) throw new Error('В этом браузере нет сохранённых изменений.');
    const file = pack(events);
    if (served) {
      try {
        const response = await fetch(endpoint, { method: 'POST', body: file });
        if (!response.ok) throw new Error('Копия не записана в проект');
        return await response.json();
      } catch (error) {
        console.warn(error);
      }
    }
    download(file);
    return null;
  }

  return { load, save };
})();
