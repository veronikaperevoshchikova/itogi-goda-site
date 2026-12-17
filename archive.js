'use strict';

const Archive = (() => {
  const MONTHS = ['january','february','march','april','may','june','july','august','september','october','november','december'];
  const frames = window.YEAR_DESIGN.frames;
  const records = new Map();
  const sources = new Map();
  const drafts = new Map();
  const objectUrls = new WeakMap();
  let database;

  function walk(layer, name) {
    if (!layer) return null;
    if (layer.n === name) return layer;
    for (const child of layer.children || []) {
      const result = walk(child, name);
      if (result) return result;
    }
    return null;
  }

  function allPhotos(layer) {
    if (!layer) return [];
    return [...(layer.f?.some(fill => fill.type === 'image') ? [Design.photoFor(layer)].filter(p => p && p.id !== 'cat') : []),
      ...(layer.children || []).flatMap(allPhotos)];
  }

  function uploadable(photo) {
    if (!photo.blob) return photo.url;
    if (!objectUrls.has(photo.blob)) objectUrls.set(photo.blob, URL.createObjectURL(photo.blob));
    return objectUrls.get(photo.blob);
  }

  function parseDate(text) {
    const match = /^(\d{2})\.(\d{2})\.(2026)$/.exec(text || '');
    return match ? [match[3], match[2], match[1]].join('-') : '';
  }

  function validDate(value) {
    if (!/^2026-\d\d-\d\d$/.test(value || '')) return false;
    const date = new Date(value + 'T00:00:00Z');
    return !Number.isNaN(date.valueOf()) && date.toISOString().startsWith(value);
  }

  function evMonth(date) { return validDate(date) ? Number(date.slice(5, 7)) : 13; }
  function pad(number) { return String(number).padStart(2, '0'); }
  function dateLabel(s) { return s ? s.split('-').reverse().join('.') : 'Дата не указана'; }
  function newId() { return crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16)).join('-'); }

  const lastDate = new Map();
  for (const [order, frame] of frames.entries()) {
    const month = Number(frame.n.slice(0, 2));
    if (month < 1 || month > 13) continue;
    const card = walk(frame, 'Карточка события');
    const photos = allPhotos(card);
    const date = parseDate(walk(card, 'Дата')?.txt) || (month <= 12 ? photos.find(p => p.date)?.date || '' : '');
    const id = photos.length ? (date ? 'date-' + date : 'undated-' + frame.id) : '';
    if (date) lastDate.set(month, date);
    sources.set(frame.id, { frame, month, id, order, photoCount: photos.length, date: lastDate.get(month) || '' });
    if (!id) continue;
    const rawTitle = walk(card, 'Заголовок события')?.txt || '';
    const rawCaption = walk(card, 'Подпись к фотографии')?.txt || '';
    const current = records.get(id) || { id, date, title: '', caption: '', photos: [], order };
    if (rawTitle && rawTitle !== 'Заголовок события') current.title ||= rawTitle;
    if (rawCaption && !['Подпись к фотографии', 'Подпись к серии фотографий'].includes(rawCaption)) current.caption ||= rawCaption;
    for (const photo of photos) if (!current.photos.some(p => p.id === photo.id)) current.photos.push(photo);
    records.set(id, current);
  }

  function transact(stores, mode, perform) {
    return new Promise((resolve, reject) => {
      if (!database) return reject(new Error('Хранилище недоступно'));
      const tx = database.transaction(stores, mode);
      let result;
      try { result = perform(tx); } catch (error) { tx.abort(); reject(error); return; }
      tx.oncomplete = () => resolve(result?.result);
      tx.onerror = tx.onabort = () => reject(tx.error || new Error('Изменения не сохранены'));
    });
  }

  async function open() {
    const project = ProjectBackup.load().catch(error => {
      console.warn('Не удалось прочитать копию проекта.', error);
      return [];
    });
    const local = new Promise((resolve, reject) => {
      const req = indexedDB.open('yearbook2026-v1', 2);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('entries')) req.result.createObjectStore('entries', { keyPath: 'id' });
        if (!req.result.objectStoreNames.contains('events')) req.result.createObjectStore('events', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).then(async db => {
      database = db;
      return Promise.all([
        transact('entries', 'readonly', tx => tx.objectStore('entries').getAll()),
        transact('events', 'readonly', tx => tx.objectStore('events').getAll()),
      ]);
    }).catch(error => {
      console.warn('Не удалось прочитать данные браузера.', error);
      return [[], []];
    });
    const [[legacy, saved], portable] = await Promise.all([local, project]);
    for (const entry of portable) drafts.set(entry.id, entry);
    for (const row of legacy) {
      const seed = [...records.values()].find(event => event.photos.some(p => p.id === row.id));
      if (seed) {
        if (row.title || row.caption || validDate(row.date) && row.date !== seed.date) {
          const date = validDate(row.date) ? row.date : seed.date;
          drafts.set(seed.id, { ...seed, ...drafts.get(seed.id), title: row.title || seed.title, caption: row.caption || seed.caption,
            date, custom: date !== seed.date });
        }
      } else if (row.blob) {
        const id = 'legacy-' + row.id;
        drafts.set(id, { id, date: row.date || '', title: row.title || '', caption: row.caption || '',
          photos: [row], custom: true, order: Number.MAX_SAFE_INTEGER });
      }
    }
    for (const entry of saved) drafts.set(entry.id, entry);
  }

  async function saveProject() {
    const snapshot = new Map(drafts);
    const saved = await transact('events', 'readonly', tx => tx.objectStore('events').getAll());
    for (const entry of saved) snapshot.set(entry.id, entry);
    return ProjectBackup.save([...snapshot.values()]);
  }

  function get(id) {
    const event = drafts.get(id) || records.get(id);
    return event?.deleted ? undefined : event;
  }
  function events() {
    return [...new Set([...records.keys(), ...drafts.keys()])].map(get).filter(Boolean).sort((a, b) =>
      (a.date || '9999').localeCompare(b.date || '9999') || a.order - b.order);
  }
  function hasCalendarTitle(event) {
    if (!event || !drafts.has(event.id) || !event.title.trim()) return false;
    return event.showOnCalendar ?? event.title !== records.get(event.id)?.title;
  }
  function calendarEvents() {
    return events().filter(event => validDate(event.date) && hasCalendarTitle(event));
  }
  async function save(event) {
    if (drafts.get(event.id)?.deleted) throw new Error('Событие уже удалено.');
    await transact('events', 'readwrite', tx => {
      const store = tx.objectStore('events');
      const request = store.get(event.id);
      request.onsuccess = () => {
        if (request.result?.deleted) tx.abort();
        else store.put(event);
      };
    });
    drafts.set(event.id, event);
  }

  async function remove(id) {
    // A marker also suppresses events originally supplied by the Figma design or the legacy archive.
    const marker = { id, deleted: true };
    await transact('events', 'readwrite', tx => tx.objectStore('events').put(marker));
    drafts.set(id, marker);
  }

  function template(month) {
    return [...sources.values()].find(s => s.month === month && walk(s.frame, 'Карточка события'))?.frame;
  }

  function views() {
    const list = [];
    const seen = new Set();
    for (const source of sources.values()) {
      const event = get(source.id);
      if ((source.id && !event) || event?.custom || seen.has(source.id)) continue;
      if (event) seen.add(source.id);
      const date = event?.date || source.date || (source.month <= 12 ? `2026-${pad(source.month)}-00` : '');
      list.push({ key: source.frame.id, frame: source.frame, month: source.month, event,
        order: source.order, date, edited: drafts.has(source.id), collage: event?.photos.length > source.photoCount });
    }
    for (const event of drafts.values()) {
      if (!event.custom) continue;
      const month = evMonth(event.date);
      const original = [...sources.values()].find(source => source.id === event.id && source.month === month);
      list.push({ key: `event/${event.id}/1`, frame: original?.frame || template(month), month, event, order: event.order,
        date: event.date || '', edited: true, custom: true, collage: true });
    }
    const activeMonths = new Set(list.filter(row => row.event).map(row => row.month));
    const visible = list.filter(row => row.event || !activeMonths.has(row.month));
    const visibleMonths = new Set(visible.map(row => row.month));
    for (let month = 1; month <= 13; month++) {
      if (!visibleMonths.has(month)) {
        visible.push({ key: `empty/${month}`, frame: template(month), month, empty: true, date: '', order: 0 });
      }
    }
    return visible.sort((a, b) => a.month - b.month || a.date.localeCompare(b.date) || a.order - b.order);
  }

  function fromRoute(route, views) {
    const sourceId = sources.get(route)?.id || /^event\/([^/]+)\/\d+$/.exec(route)?.[1];
    return views.find(view => view.key === route || sourceId && view.event?.id === sourceId);
  }

  return { MONTHS, frames, walk, get, events, hasCalendarTitle, calendarEvents, views, fromRoute, save, remove, saveProject, open, validDate, evMonth, dateLabel, uploadable, newId };
})();
