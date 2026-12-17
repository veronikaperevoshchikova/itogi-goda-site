'use strict';

window.YearEditor = (() => {
  const panel = document.querySelector('#editor');
  const body = document.querySelector('#editor-body');
  const cropPanel = document.querySelector('#crop-editor');
  const cropBody = document.querySelector('#crop-body');
  const status = document.querySelector('#status');
  let draft;
  let baseline;
  let photoChanges = false;
  let initializing = false;

  function element(tag, text, classes) {
    const item = document.createElement(tag);
    if (text) item.textContent = text;
    if (classes) item.className = classes;
    return item;
  }

  function field(text, input) {
    const label = element('label', '', 'editor-field');
    label.append(element('span', text), input);
    return label;
  }

  function report(node, message) {
    node.textContent = message;
    status.textContent = message;
  }

  function selectEvent(id = null) {
    baseline = id ? Archive.get(id) : null;
    draft = baseline ? { ...baseline, photos: baseline.photos.slice() } : id === '' ? {
      id: Archive.newId(), title: '', caption: '', date: '', photos: [], order: Date.now(),
    } : null;
    photoChanges = false;
    paint();
  }

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const picture = new Image();
      picture.onload = () => resolve(picture);
      picture.onerror = () => reject(new Error('Не удалось открыть фотографию.'));
      picture.src = url;
    });
  }

  async function photoAspect(blob) {
    const url = URL.createObjectURL(blob);
    try {
      const image = await loadImage(url);
      if (!image.naturalWidth || !image.naturalHeight) throw new Error('Фотография не открылась.');
      return image.naturalWidth / image.naturalHeight;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function preparePhoto(file) {
    let blob = file;
    let aspect;
    try {
      aspect = await photoAspect(file);
    } catch {
      const extension = /\.[a-z0-9]{1,12}$/i.exec(file.name)?.[0] || '';
      const converted = await fetch('/_image/convert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', 'X-Image-Extension': extension },
        body: file,
      });
      if (!converted.ok || converted.headers.get('Content-Type') !== 'image/png') {
        throw new Error('Формат не удалось преобразовать.');
      }
      blob = await converted.blob();
      aspect = await photoAspect(blob);
    }
    return { id: Archive.newId(), name: file.name, blob, aspect };
  }

  function paint() {
    body.replaceChildren();
    const toolbar = element('div', '', 'editor-tools');
    const select = element('select');
    const first = element('option', 'Выбрать событие…');
    first.value = ''; select.append(first);
    first.disabled = true;
    const groups = new Map();
    for (const event of Archive.events()) {
      const month = Archive.evMonth(event.date);
      if (!groups.has(month)) {
        const group = element('optgroup');
        group.label = window.YEAR_DESIGN.months[month - 1]?.name || 'Фото без даты';
        groups.set(month, group);
        select.append(group);
      }
      const option = element('option', Archive.dateLabel(event.date) + ' — ' + (event.title || event.photos[0]?.name || 'Без названия'));
      option.value = event.id;
      groups.get(month).append(option);
    }
    select.value = baseline?.id || '';
    select.addEventListener('change', () => {
      if (isDirty() && !confirm('Перейти к другому событию без сохранения текущих правок?')) {
        select.value = baseline?.id || '';
        return;
      }
      selectEvent(select.value);
    });
    const create = element('button', 'Новое событие');
    create.type = 'button';
    create.addEventListener('click', () => {
      if (!isDirty() || confirm('Создать новое событие без сохранения текущих правок?')) selectEvent('');
    });
    toolbar.append(field('Существующие события', select), create);
    const archive = element('a', 'Фото без даты', 'editor-archive');
    archive.href = '#archive';
    archive.addEventListener('click', () => panel.close());
    toolbar.append(archive);
    const backup = element('button', 'Сохранить в проект');
    backup.type = 'button';
    const backupMessage = element('p', '', 'editor-message');
    backupMessage.setAttribute('role', 'status');
    backup.addEventListener('click', async () => {
      if (isDirty()) {
        report(backupMessage, 'Сначала сохрани открытое событие, чтобы оно попало в копию.');
        return;
      }
      backup.disabled = true;
      report(backupMessage, 'Сохраняю изменения и фотографии…');
      try {
        const result = await Archive.saveProject();
        report(backupMessage, result
          ? `Проект обновлён. Резервная копия: ${result.file}.`
          : 'Копия скачивается. Чтобы обновить index.html, открой редактор через локальный сервер и сохрани в проект.');
      } catch (error) {
        report(backupMessage, error.message);
      } finally {
        backup.disabled = false;
      }
    });
    toolbar.append(backup);
    body.append(toolbar, backupMessage);
    if (!draft) {
      body.append(element('p', 'Выбери событие, чтобы изменить дату, название или фотографии.', 'editor-empty'));
      return;
    }

    const form = element('form', '', 'event-form');
    const title = element('input'); title.name = 'title'; title.value = draft.title; title.maxLength = 120;
    title.placeholder = 'Название появится в календаре';
    const date = element('input'); date.type = 'date'; date.min = '2026-01-01'; date.max = '2026-12-31'; date.value = draft.date; date.name = 'date';
    const caption = element('textarea'); caption.value = draft.caption; caption.name = 'caption'; caption.maxLength = 800; caption.rows = 3;
    title.addEventListener('input', () => { draft.title = title.value; });
    date.addEventListener('input', () => { draft.date = date.value; });
    caption.addEventListener('input', () => { draft.caption = caption.value; });
    const metadata = element('div', '', 'metadata');
    metadata.append(field('Дата', date), field('Название', title));
    form.append(metadata, field('Подпись к событию', caption));

    const gallery = element('div', '', 'editor-photos');
    const input = element('input'); input.type = 'file'; input.multiple = true;
    input.id = 'event-photos';
    const message = element('p', '', 'editor-message'); message.setAttribute('role', 'status');
    const submit = element('button', 'Сохранить событие', 'primary-button');
    const deleteEvent = baseline && element('button', 'Удалить событие', 'delete-event');
    const buttons = element('div', '', 'editor-actions');
    buttons.append(submit);
    if (deleteEvent) {
      deleteEvent.type = 'button';
      buttons.append(deleteEvent);
      deleteEvent.addEventListener('click', async () => {
        const event = baseline;
        const name = event.title || event.photos[0]?.name || Archive.dateLabel(event.date);
        if (!confirm(`Удалить «${name}» из календаря и истории месяца?`)) return;
        setBusy(true);
        try {
          await Archive.remove(event.id);
          if (Site.current?.event?.id === event.id) {
            const month = Site.current.month;
            history.replaceState(null, '', '#' + (Archive.MONTHS[month - 1] || 'archive'));
          }
          Site.render();
          selectEvent();
          report(body.querySelector('.editor-empty'), 'Событие удалено. Выбери другое событие или создай новое.');
        } catch (error) {
          report(message, error.message || 'Не удалось удалить событие.');
          setBusy(false);
        }
      });
    }
    function setBusy(busy) {
      for (const control of [input, select, create, submit, deleteEvent].filter(Boolean)) control.disabled = busy;
    }
    input.addEventListener('change', async () => {
      const files = [...input.files];
      if (!files.length) return;
      const target = draft;
      setBusy(true);
      const added = [];
      const errors = [];
      report(message, 'Открываю фотографии…');
      for (const file of files) {
        try {
          added.push(await preparePhoto(file));
        } catch { errors.push(file.name); }
      }
      if (target !== draft) return;
      draft.photos.push(...added);
      photoChanges ||= Boolean(added.length);
      paint();
      if (errors.length) {
        const hint = location.protocol === 'file:' ? ' Для других форматов используй локальный редактор по адресу 127.0.0.1:8765.' : '';
        report(body.querySelector('.editor-message'), 'Не удалось открыть: ' + errors.join(', ') + '.' + hint);
      }
    });
    for (const [i, photo] of draft.photos.entries()) {
      const card = element('div', '', 'editor-photo');
      const img = element('img'); img.src = Archive.uploadable(photo); img.alt = photo.name || 'Фотография';
      const actions = element('div', '', 'editor-photo-buttons');
      const crop = element('button', 'Обрезать');
      crop.type = 'button'; crop.setAttribute('aria-label', `Обрезать фото ${i + 1}: ${photo.name}`);
      crop.addEventListener('click', () => openCrop(i, message));
      const remove = element('button', 'Убрать');
      remove.type = 'button'; remove.setAttribute('aria-label', `Убрать фото ${i + 1}: ${photo.name}`);
      remove.addEventListener('click', () => {
        draft.photos.splice(i, 1); photoChanges = true; paint();
      });
      actions.append(crop, remove); card.append(img, actions); gallery.append(card);
    }
    form.append(field('Добавить фотографии', input), gallery, message, buttons);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (draft.date && !Archive.validDate(draft.date)) {
        report(message, 'Выбери дату в 2026 году.');
        return;
      }
      if (!draft.title.trim() && !draft.photos.length) {
        report(message, 'Добавь название или фотографию.');
        return;
      }
      setBusy(true);
      try {
        const title = draft.title.trim();
        const showOnCalendar = Boolean(title) && (title !== baseline?.title || Archive.hasCalendarTitle(baseline));
        const value = { ...draft, title, caption: draft.caption.trim(), showOnCalendar,
          custom: !baseline || baseline.custom || photoChanges || baseline.date !== draft.date };
        const currentView = Site.current;
        await Archive.save(value);
        if (currentView?.event?.id === value.id && !Archive.views().some(view => view.key === currentView.key)) {
          const replacement = Archive.views().find(view => view.event?.id === value.id);
          if (replacement) history.replaceState(null, '', '#' + replacement.key);
        }
        baseline = value; draft = { ...value, photos: value.photos.slice() }; photoChanges = false;
        Site.render();
        paint();
        report(body.querySelector('.editor-message'), 'Событие сохранено.');
      } catch (error) {
        report(message, error.message || 'Не удалось сохранить событие.');
        setBusy(false);
      }
    });
    body.append(form);
  }

  function isDirty() {
    return Boolean(draft) && (photoChanges || (baseline ? draft.date !== baseline.date || draft.title !== baseline.title || draft.caption !== baseline.caption :
      Boolean(draft.date || draft.title || draft.caption)));
  }

  async function openCrop(index, message) {
    const photo = draft.photos[index];
    const sourceBlob = photo.original || (!photo.originalUrl && photo.blob);
    const url = sourceBlob ? URL.createObjectURL(sourceBlob) : photo.originalUrl || photo.url;
    try {
      const image = await loadImage(url);
      const sourceRatio = image.naturalWidth / image.naturalHeight;
      const saved = photo.crop || { ratio: 'original', zoom: 1, x: 50, y: 50 };
      const form = element('form', '', 'crop-form');
      const preview = element('canvas'); preview.setAttribute('aria-label', 'Предпросмотр обрезки');
      const controls = element('div', '', 'crop-controls');
      const ratio = element('select');
      for (const [value, label] of [['original','Как у оригинала'],['1','Квадрат 1:1'],['1.333333','Горизонтальная 4:3'],['0.75','Вертикальная 3:4'],['1.777778','Широкая 16:9']]) {
        const option = element('option', label); option.value = value; ratio.append(option);
      }
      ratio.value = saved.ratio;
      function slider(caption, min, max, step, value) {
        const input = element('input'); input.type = 'range'; input.min = min; input.max = max; input.step = step; input.value = value;
        controls.append(field(caption, input)); return input;
      }
      controls.append(field('Пропорции', ratio));
      const zoom = slider('Масштаб', 1, 4, .01, saved.zoom);
      const x = slider('По горизонтали', 0, 100, 1, saved.x);
      const y = slider('По вертикали', 0, 100, 1, saved.y);

      function draw(canvas, max) {
        const aspect = ratio.value === 'original' ? sourceRatio : Number(ratio.value);
        const width = Math.min(image.naturalWidth, image.naturalHeight * aspect) / Number(zoom.value);
        const height = width / aspect;
        const sx = (image.naturalWidth - width) * Number(x.value) / 100;
        const sy = (image.naturalHeight - height) * Number(y.value) / 100;
        const scale = Math.min(max / Math.max(width, height), 1);
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        const context = canvas.getContext('2d');
        context.drawImage(image, sx, sy, width, height, 0, 0, canvas.width, canvas.height);
        return aspect;
      }
      function update() { draw(preview, 560); }
      controls.addEventListener('input', update);
      controls.addEventListener('change', update);
      const actions = element('div', '', 'crop-actions');
      const reset = element('button', 'Сбросить'); reset.type = 'button';
      reset.addEventListener('click', () => { ratio.value = 'original'; zoom.value = 1; x.value = y.value = 50; update(); });
      const save = element('button', 'Применить обрезку', 'primary-button'); save.type = 'submit';
      actions.append(reset, save); form.append(preview, controls, actions);
      form.addEventListener('submit', async event => {
        event.preventDefault();
        save.disabled = true;
        const output = element('canvas');
        const aspect = draw(output, 1800);
        const blob = await new Promise(resolve => output.toBlob(resolve, 'image/webp', .92));
        if (!blob) { save.disabled = false; return; }
        draft.photos[index] = { ...photo, original: sourceBlob || undefined, originalUrl: photo.originalUrl || (!sourceBlob ? photo.url : undefined), blob, aspect,
          crop: { ratio: ratio.value, zoom: +zoom.value, x: +x.value, y: +y.value } };
        photoChanges = true;
        cropPanel.close();
        paint();
        report(body.querySelector('.editor-message'), 'Обрезка применена. Сохрани событие, чтобы записать изменения.');
      });
      cropBody.replaceChildren(form); update(); cropPanel.showModal();
    } catch (error) { report(message, error.message); }
    finally { if (sourceBlob) URL.revokeObjectURL(url); }
  }

  async function open(id) {
    if (panel.open || initializing) return;
    initializing = true;
    await Site.ready;
    selectEvent(id);
    panel.showModal();
    initializing = false;
  }

  if (new URLSearchParams(location.search).get('edit') === '1' || location.hash === '#editor') {
    open(Site.current?.event?.id);
  }
  return { open };
})();
