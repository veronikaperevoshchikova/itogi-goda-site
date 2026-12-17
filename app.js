'use strict';

const Site = (() => {
  const stage = document.querySelector('#stage');
  const viewport = document.querySelector('#viewport');
  const mobileFooter = document.querySelector('#mobile-footer');
  const picker = document.querySelector('#event-picker');
  const photoPreview = document.querySelector('#photo-preview');
  const previewImage = photoPreview.querySelector('img');
  const previewFrame = photoPreview.querySelector('.preview-frame');
  const previewNavigation = photoPreview.querySelector('.preview-navigation');
  const previewCount = photoPreview.querySelector('.preview-count');
  const [home, end] = [Archive.frames.find(f => f.n.startsWith('00 ·')), Archive.frames.find(f => f.n.startsWith('14 ·'))];
  const chapters = new Map(Archive.frames.map(frame => [frame.id, frame]));
  const months = window.YEAR_DESIGN.months;
  const originalAspects = new Map(window.YEAR_PHOTOS.map(photo => [photo.id, photo.aspect]));
  let width = 1440;
  let height = 900;
  let previousIndex = null;
  let current;
  let coverEyesOpen = false;
  let previewPhotos = [];
  let previewIndex = 0;
  let swipe;
  const editing = new URLSearchParams(location.search).get('edit') === '1';
  const editButton = document.querySelector('#edit-mode');
  const layoutWidth = () => viewport.clientWidth <= ViewportLayout.limit ? Math.max(320, viewport.clientWidth) : 1440;

  function resize() {
    const compact = width !== 1440;
    const scale = compact ? Math.min(viewport.clientWidth / width, 1) :
      Math.min(viewport.clientWidth / width, window.innerHeight / height, 1);
    stage.style.width = width + 'px';
    stage.style.height = height + 'px';
    stage.style.setProperty('--stage-width', width * scale + 'px');
    stage.style.transform = `scale(${scale})`;
    viewport.dataset.layout = compact ? 'compact' : 'desktop';
    viewport.style.height = (compact ? height * scale : Math.min(window.innerHeight, Math.ceil(height * scale))) + 'px';
    const artboard = stage.firstElementChild;
    const background = artboard.style.backgroundColor;
    const navigation = artboard.querySelector('[data-layer="Панель навигации"]');
    const edge = navigation && !compact ? navigation.getBoundingClientRect().height + 'px' : '0px';
    const top = navigation?.style.backgroundColor || background;
    viewport.style.background = `linear-gradient(to bottom, ${top} ${edge}, ${background} ${edge})`;
    if (!mobileFooter.hidden) {
      mobileFooter.style.setProperty('--footer-scale', scale);
      mobileFooter.style.setProperty('--footer-paper', background);
    }
  }

  function goto(key) { location.hash = key === home.id ? 'calendar' : key === end.id ? 'end' : key; }
  function firstEventView(event) { return Archive.views().find(view => view.event?.id === event.id); }
  function navigateEvent(event) {
    const v = firstEventView(event);
    if (v) {
      if (picker.open) picker.close();
      goto(v.key);
    }
  }

  function textIn(frame, layerName, value) {
    const layer = Archive.walk(frame, layerName);
    if (layer) {
      layer.txt = value;
      if (layerName === 'Заголовок события') layer.wrap = true;
    }
  }

  function setX(layer, x) { if (layer?.m) layer.m[2] = x; }
  function setY(layer, y) { if (layer?.m) layer.m[5] = y; }

  function showPreviewPhoto(index) {
    const total = previewPhotos.length;
    if (!total) return;
    previewIndex = (index + total) % total;
    previewImage.src = previewPhotos[previewIndex];
    previewImage.alt = `Фото ${previewIndex + 1} из ${total}`;
    previewCount.textContent = `${previewIndex + 1} / ${total}`;
  }

  function attachPhotoPreviews(root, month) {
    const photos = [...root.querySelectorAll('[data-layer="Карточка события"] [data-preview-src]')];
    if (!photos.length) return;
    const paper = months[month - 1]?.color;
    const accent = paper ? Design.color(Design.monthInk(month)) : 'var(--wine)';
    const surface = paper ? Design.color([paper.r, paper.g, paper.b]) : 'var(--paper)';
    root.style.setProperty('--photo-accent', accent);
    const sources = photos.map(photo => photo.dataset.previewSrc);
    for (const [i, photo] of photos.entries()) {
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'photo-preview-trigger';
      open.setAttribute('aria-label', `Посмотреть фото ${i + 1} целиком`);
      open.setAttribute('aria-haspopup', 'dialog');
      open.addEventListener('click', () => {
        if (document.querySelector('dialog[open], .chapter-divider')) return;
        photoPreview.style.setProperty('--photo-accent', accent);
        photoPreview.style.setProperty('--photo-paper', surface);
        previewPhotos = sources;
        previewNavigation.hidden = sources.length < 2;
        showPreviewPhoto(i);
        photoPreview.showModal();
      });
      photo.append(open);
    }
  }

  photoPreview.querySelector('.preview-prev').addEventListener('click', () => showPreviewPhoto(previewIndex - 1));
  photoPreview.querySelector('.preview-next').addEventListener('click', () => showPreviewPhoto(previewIndex + 1));
  photoPreview.addEventListener('keydown', event => {
    if (previewPhotos.length < 2 || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    showPreviewPhoto(previewIndex + (event.key === 'ArrowRight' ? 1 : -1));
  });
  photoPreview.addEventListener('click', event => {
    if (event.target === photoPreview) photoPreview.close();
  });
  photoPreview.addEventListener('close', () => {
    if (photoPreview.open) return;
    previewPhotos = [];
    swipe = null;
    previewImage.removeAttribute('src');
  });
  previewFrame.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || !event.isPrimary || previewPhotos.length < 2) return;
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
    previewFrame.setPointerCapture(event.pointerId);
  });
  previewFrame.addEventListener('pointerup', event => {
    if (event.pointerId !== swipe?.id) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) < 42 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
    showPreviewPhoto(previewIndex + (dx < 0 ? 1 : -1));
  });
  previewFrame.addEventListener('pointercancel', () => { swipe = null; });

  function styleMetalButton(button) {
    button.f = [];
    delete button.s;
  }

  function styleCover(frame) {
    frame.children = frame.children.filter(layer => layer.n !== 'Надзаголовок');
    const get = name => Archive.walk(frame, name);
    const solid = c => [{ type: 'solid', c, a: 1 }];
    get('Светлая обложка').f = [];
    const title = get('Название истории');
    title.f = solid([1,.964,.975]);
    setY(title, 108);
    styleMetalButton(get('Начать с января'));
    for (const layer of frame.children) {
      if (layer.n === 'Луч обложки') layer.f = solid([.846,.49,.62]);
      if (layer.n === 'Искра в поле обложки' || layer.n.startsWith('Звезда обложки')) {
        layer.f = solid([.994,.733,.837]);
      }
    }
    const heading = get('Рубрика');
    const titleStyle = title.font;
    heading.txt = 'КАЛЕНДАРЬ 2026';
    heading.w = 330;
    heading.font = [titleStyle[0], titleStyle[1], 38, 40, titleStyle[4], 'LEFT', 'ORIGINAL', 'WIDTH_AND_HEIGHT'];
  }

  function styleFinal(frame) {
    const get = name => Archive.walk(frame, name);
    const solid = c => [{ type: 'solid', c, a: 1 }];
    get('Рамка финала').f = [];
    get('Карточка финала').f = [];
    get('Заголовок финала').f = solid([1,.964,.975]);
    get('Финальная искра').f = solid([.846,.49,.62]);
    const button = get('К календарю');
    const coverButton = Archive.walk(home, 'Начать с января');
    button.w = coverButton.w;
    button.h = coverButton.h;
    styleMetalButton(button);
    const label = Archive.walk(button, 'Текст кнопки');
    label.w = button.w;
    label.font[5] = 'CENTER';
    setX(label, 0);
    setY(label, 10);
  }

  function alignStoryCards(frame) {
    const calendarCard = Archive.walk(frame, 'Календарь месяца') || Archive.walk(frame, 'Фото без даты — карточка');
    const photoCard = Archive.walk(frame, 'Карточка события');
    if (!calendarCard) return;
    calendarCard.h = ViewportLayout.storyCardHeight;
    setY(calendarCard, 115);
    ViewportLayout.fitCalendar(calendarCard);
    if (photoCard) {
      ViewportLayout.fitStoryCard(photoCard, photoCard.w, calendarCard.h);
      setY(photoCard, 115);
    }
  }

  function applyMonthPalette(frame, month) {
    const ink = Design.monthInk(month);
    const { r, g, b } = months[month - 1].color;
    const paper = [r, g, b];
    const paint = c => ({ type: 'solid', c, a: 1 });
    const tint = (color, amount) => paint(color.map(channel => 1 - amount + amount * channel));
    const outline = tint(ink, .23);
    const accent = paint(ink);
    const caption = paint(ink.map(channel => channel * .8));
    const monthHeader = Archive.walk(frame, 'Панель навигации');
    const calendarCard = Archive.walk(frame, 'Календарь месяца');
    frame.f = [tint(paper, .19)];
    if (monthHeader) monthHeader.f = [tint(paper, .49)];
    if (calendarCard) calendarCard.f = [paint(paper)];
    for (const name of ['Раздел', 'Глава', 'Заголовок события', 'Счётчик кадров']) {
      const layer = Archive.walk(frame, name);
      if (layer) layer.f = [accent];
    }
    const date = Archive.walk(Archive.walk(frame, 'Карточка события'), 'Дата');
    if (date) date.f = [accent];
    const note = Archive.walk(frame, 'Подпись к фотографии');
    if (note) note.f = [caption];
    const onAccent = paint([1,1,1]);
    for (const name of ['К календарю', 'Предыдущий экран', 'Следующий экран']) {
      const button = Archive.walk(frame, name);
      const label = Archive.walk(button, 'Текст кнопки');
      if (!button || !label) continue;
      button.s = outline;
      if (name === 'Следующий экран') {
        button.f = [accent];
        label.f = [onAccent];
      } else label.f = [accent];
    }
    const footer = Archive.walk(frame, 'Листание');
    const rule = Archive.walk(footer, 'Линия');
    if (rule) rule.f = [outline];
    for (const name of ['Карточка события', 'Календарь месяца']) {
      const card = Archive.walk(frame, name);
      if (card?.s) card.s = outline;
    }
    const area = Archive.walk(frame, 'Фотография');
    if (area?.f?.length) area.f = area.f.map(fill => fill.type === 'solid' ? tint(ink, .04) : fill);
    frame.children = frame.children.map(layer => /^Рисунок (месяца|от руки)/.test(layer.n) && !layer.n.endsWith('· арбуз') ?
      Design.tintDrawing(layer, ink) : layer);
  }

  function decorateStory(frame, view) {
    const card = Archive.walk(frame, 'Карточка события');
    const calendar = Archive.walk(frame, 'Календарь месяца');
    if (!card || !calendar || !view.event?.photos.length) return;
    const doodle = layer => /^Рисунок (месяца|от руки)/.test(layer.n);
    const left = card.m[2], right = left + card.w;
    const margin = 24;
    frame.children = frame.children.filter(layer => !doodle(layer) ||
      layer.m[2] + layer.w * Math.abs(layer.m[0]) + layer.h * Math.max(0, layer.m[1]) + margin <= left ||
      layer.m[2] + layer.h * Math.min(0, layer.m[1]) >= right + margin);
    if (frame.children.some(doodle)) return;
    const spaces = [
      [calendar.m[2] + calendar.w + margin, left - margin],
      [right + margin, frame.w - 74],
    ].filter(([start, end]) => end - start >= 52);
    const drawings = YearMotion.monthDrawings(view.month);
    for (const [i, [start, end]] of spaces.entries()) {
      for (let j = 0; j < 2; j++) {
        const source = drawings[(view.order + i * 2 + j) % drawings.length];
        if (!source) continue;
        const drawing = structuredClone(source);
        setX(drawing, (start + end - drawing.w) / 2);
        setY(drawing, 115 + card.h * (.18 + .43 * j + .04 * ((view.order + i) % 4)));
        frame.children.push(drawing);
      }
    }
  }

  function photoCollage(area, photos) {
    if (!photos.length) {
      area.w = 490;
      area.h = 0;
      area.children = [];
      return;
    }
    const rowCount = Math.ceil(photos.length / 3);
    const gap = photos.length > 1 ? Math.min(4, 100 / rowCount) : 0;
    const rows = [];
    for (let i = 0, offset = 0; i < rowCount; i++) {
      const count = Math.ceil((photos.length - offset) / (rowCount - i));
      const items = photos.slice(offset, offset + count).map(photo => ({ photo, ratio: photo.aspect || originalAspects.get(photo.id) || .75 }));
      offset += count;
      rows.push({ items, spaces: (count - 1) * gap, ratio: items.reduce((sum, item) => sum + item.ratio, 0) });
    }
    const verticalGaps = (rowCount - 1) * gap;
    const heightAtUnitWidth = rows.reduce((sum, row) => sum + 1 / row.ratio, 0);
    const heightFromGaps = rows.reduce((sum, row) => sum + row.spaces / row.ratio, 0);
    const photoHeight = 436;
    area.w = Math.min(860, Math.max(Math.max(...rows.map(row => row.spaces)) + 12,
      (photoHeight - verticalGaps + heightFromGaps) / heightAtUnitWidth));
    let top = 0;
    area.children = [];
    for (const { items, spaces, ratio } of rows) {
      const height = (area.w - spaces) / ratio;
      let left = 0;
      for (const item of items) {
        const photo = item.photo;
        const width = item.ratio * height;
        area.children.push({
          id: photo.id, n: photo.name || 'Фотография', t: 'RECTANGLE', w: width, h: height, clip: true,
          m: [1,0,left,0,1,top], asset: Archive.uploadable(photo), f: [{ type: 'image', mode: 'FIT', a: 1 }],
          previewAsset: photo.original ? Archive.uploadable({ blob: photo.original }) : photo.originalUrl,
        });
        left += width + gap;
      }
      top += height + gap;
    }
    area.h = top - gap;
  }

  function applyLiveEvent(frame, view) {
    if (!view.event || !(view.edited || view.collage)) return;
    const event = view.event;
    const card = Archive.walk(frame, 'Карточка события');
    if (!card) return;
    if (view.edited || event.title) textIn(card, 'Заголовок события', event.title || 'Заголовок события');
    if (view.edited || event.caption) textIn(card, 'Подпись к фотографии', event.caption || 'Подпись к фотографии');
    if (!view.collage) return;
    if (event.date) textIn(card, 'Дата', Archive.dateLabel(event.date));
    const area = Archive.walk(card, 'Фотография');
    const title = Archive.walk(card, 'Заголовок события');
    const caption = Archive.walk(card, 'Подпись к фотографии');
    if (!area) return;
    card.children = card.children.filter(c => c === area || !c.f?.some(f => f.type === 'image') && !c.n.startsWith('Событие ·'));
    area.f = (area.f || []).filter(fill => fill.type !== 'image');
    photoCollage(area, event.photos);
    const metadataY = area.h ? area.h + 34 : 25;
    setY(card, 115);
    card.w = Math.max(area.w + 30, event.photos.length > 3 ? 620 : 290);
    card.h = metadataY + 112;
    setX(card, Math.round(486 + (880 - card.w) / 2));
    setX(area, (card.w - area.w) / 2);
    setY(area, 15);
    const date = Archive.walk(card, 'Дата');
    if (date) { date.txt = Archive.dateLabel(event.date); setY(date, metadataY); }
    if (title && !card.children.includes(title)) card.children.push(title);
    if (caption && !card.children.includes(caption)) card.children.push(caption);
    if (title) {
      setY(title, metadataY + 25); setX(title, 21); title.w = card.w - 43;
      title.font[3] = Math.max(30, title.font[2] * 1.18);
    }
    if (caption) {
      setY(caption, metadataY + 65); setX(caption, 22); caption.w = card.w - 44;
    }
  }

  function updateCounter(frame, view, views) {
    const monthViews = views.filter(v => v.month === view.month);
    const index = monthViews.findIndex(v => v.key === view.key);
    const nav = Archive.walk(frame, 'Листание');
    if (!nav) return;
    const pad = i => String(i).padStart(2, '0');
    let count = Archive.walk(nav, 'Счётчик кадров');
    const position = `${pad(index + 1)} / ${pad(monthViews.length)}`;
    if (!count) {
      count = { id: nav.id + '-counter', n: 'Счётчик кадров', t: 'TEXT', w: 90, h: 18,
        m: [1,0,(nav.w - 90) / 2,0,1,48],
        font: ['Inter','Bold',14,18,0,'CENTER','ORIGINAL','WIDTH_AND_HEIGHT'],
        f: [{ type: 'solid', c: [.47,.32,.38], a: 1 }] };
      nav.children.push(count);
    }
    count.txt = position;
    const active = Archive.walk(frame, 'Глава')?.f?.[0] || { type: 'solid', c: [.44,.08,.2], a: 1 };
    count.f = [active];
    nav.children = nav.children.filter(c => !/^(Кадр \d|Шкала$|Текущий прогресс$|Прогресс$)/.test(c.n));
    const track = Math.min(430, 26 * monthViews.length);
    const cell = track / monthViews.length;
    for (let i = 0; i < monthViews.length; i++) {
      nav.children.push({ id: nav.id + '-' + i, n: 'Прогресс', t: 'RECTANGLE', w: Math.max(2, cell - 4), h: 4, r: 2,
        m: [1,0,(nav.w - track + 4) / 2 + cell * i,0,1,37], progress: i <= index ? 'filled' : 'pending',
        f: [{ ...active, a: i <= index ? 1 : .23 }] });
    }
  }

  function showPicker(events, date) {
    const container = document.querySelector('#picker-events');
    document.querySelector('#event-picker-title').textContent = Archive.dateLabel(date);
    container.replaceChildren();
    for (const event of events) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'event-choice';
      button.textContent = event.title;
      button.addEventListener('click', () => navigateEvent(event));
      container.append(button);
    }
    picker.showModal();
  }

  function calendar(el, layer, month, activeDate) {
    if (!month) return;
    const crop = ViewportLayout.calendarCrop;
    const scale = Math.min(layer.w / crop.width, layer.h / crop.height);
    const left = (layer.w - crop.width * scale) / 2 - crop.x * scale;
    const top = (layer.h - crop.height * scale) / 2 - crop.y * scale;
    const img = document.createElement('img');
    img.className = 'calendar-illustration';
    img.src = `assets/calendars/${month.index + 1}.png`;
    img.alt = `Календарь за месяц ${month.name}, 2026`;
    img.draggable = false;
    Object.assign(img.style, { left: left + 'px', top: top + 'px', width: 311 * scale + 'px', height: 402 * scale + 'px' });
    el.classList.add('calendar-window');
    el.append(img);
    const offset = (new Date(Date.UTC(2026, month.index, 1)).getUTCDay() + 6) % 7;
    const monthPrefix = `2026-${String(month.index + 1).padStart(2, '0')}-`;
    const activeDay = activeDate?.startsWith(monthPrefix) ? Number(activeDate.slice(-2)) : 0;
    const cells = month.cells.flat();
    const ink = Design.color(month.ink);
    if (activeDay) {
      const cell = cells[offset + activeDay - 1];
      if (cell) {
        const [x, y, w] = cell;
        // The calendar artwork has slightly larger number glyphs in January.
        const january = month.index === 0;
        const upperRow = offset + activeDay <= 7;
        const insetX = (january ? 6 : 3) + (activeDay >= 10 ? 1.5 : 0);
        const insetY = january ? (upperRow ? 10 : 9) : 5.5;
        const diameter = (january ? 15 : 12) * scale;
        const marker = document.createElement('span');
        marker.className = 'calendar-active-date';
        marker.textContent = String(activeDay);
        marker.setAttribute('aria-hidden', 'true');
        Object.assign(marker.style, {
          left: left + (x + w - insetX) * scale + 'px', top: top + (y + insetY) * scale + 'px',
          width: diameter + 'px', height: diameter + 'px',
          fontSize: Math.max(7, diameter * .6) + 'px', backgroundColor: ink,
        });
        el.append(marker);
      }
    }
    const monthEvents = Archive.calendarEvents().filter(event => Archive.evMonth(event.date) === month.index + 1);
    if (!monthEvents.length) return;
    const { font, weight, size, inset, bottom } = month.eventStyle;
    for (const [i, rect] of cells.entries()) {
      const day = i - offset + 1;
      const date = `${monthPrefix}${String(day).padStart(2, '0')}`;
      const events = monthEvents.filter(event => event.date === date);
      if (!events.length) continue;
      const [x, y, w, h] = rect;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'calendar-event interactive';
      Object.assign(button.style, {
        left: left + x * scale + 'px', top: top + y * scale + 'px', width: w * scale + 'px', height: h * scale + 'px',
        fontFamily: `"${font}", "Roboto Condensed", sans-serif`, fontWeight: weight,
        fontSize: Math.max(4.2, size * scale) + 'px', color: ink,
        padding: `0 ${inset * scale}px ${bottom * scale}px`,
      });
      button.title = events.map(e => e.title).join(', ');
      button.setAttribute('aria-label', `${Archive.dateLabel(date)} — ${button.title}`);
      const label = document.createElement('span');
      label.textContent = events.length > 1 ? `${events[0].title} +${events.length - 1}` : events[0].title;
      button.append(label);
      button.addEventListener('click', () => events.length === 1 ? navigateEvent(events[0]) : showPicker(events, date));
      el.append(button);
    }
  }

  function createEditorLink(root) {
    // Keep the Figma artboard clean. The editor is a separate overlay opened by its address or a keyboard shortcut.
    const access = document.createElement('button');
    access.type = 'button';
    access.className = 'editor-access interactive visually-hidden';
    access.textContent = 'Редактировать фото и события';
    access.addEventListener('click', () => window.YearEditor.open(current?.event?.id));
    root.append(access);
  }

  function render({ motion = false, focus = false } = {}) {
    const views = Archive.views();
    const route = location.hash.slice(1);
    const slugIndex = Archive.MONTHS.indexOf(route);
    const homeRoute = !route || route === 'calendar' || route === home.id;
    const endRoute = route === 'end' || route === end.id;
    const view = slugIndex >= 0 || route === 'archive' ?
      views.find(v => v.month === (route === 'archive' ? 13 : slugIndex + 1)) :
      Archive.fromRoute(route, views);
    if (photoPreview.open && current?.key !== view?.key) photoPreview.close();
    const previousMonth = current?.month;
    current = view;
    let frame;
    let link;
    const order = view ? views.indexOf(view) : null;
    if (view?.frame) {
      frame = structuredClone(view.frame);
      if (view.empty) frame.children = frame.children.filter(layer =>
        layer.n !== 'Карточка события' && !/^Рисунок (месяца|от руки)/.test(layer.n));
      const brand = Archive.walk(frame, 'Раздел');
      const heading = Archive.walk(frame, 'Глава');
      if (brand && heading) brand.f = heading.f;
      applyLiveEvent(frame, view);
      if (view.month <= 12) applyMonthPalette(frame, view.month);
      updateCounter(frame, view, views);
      const before = views.slice(0, order).reverse().find(v => view.month === 13 ? v.month === 13 : v.month < 13);
      const after = views.slice(order + 1).find(v => view.month === 13 ? v.month === 13 : v.month < 13);
      const footer = Archive.walk(frame, 'Листание');
      if (footer) {
        const prev = Archive.walk(footer, 'Предыдущий экран'), next = Archive.walk(footer, 'Следующий экран');
        const names = ['Все месяцы', ...months.map(v => v.name), 'Фото без даты'];
        if (prev) {
          textIn(prev, 'Текст кнопки', '←   ' + (before?.month === view.month ? 'Предыдущее событие' : names[before?.month || 0]));
          const label = Archive.walk(prev, 'Текст кнопки');
          if (label) { label.w = prev.w; setX(label, 0); label.font[5] = 'CENTER'; }
        }
        if (next) {
          textIn(next, 'Текст кнопки', (after?.month === view.month ? 'Следующее событие' : after ? names[after.month] : view.month === 13 ? 'Все месяцы' : 'Завершить') + '   →');
          const label = Archive.walk(next, 'Текст кнопки');
          if (label) { label.w = next.w; setX(label, 0); label.font[5] = 'CENTER'; }
        }
      }
      link = layer => {
        if (layer.n === 'Предыдущий экран') return '#' + (before?.key || 'calendar');
        if (layer.n === 'Следующий экран') return '#' + (after?.key || (view.month === 13 ? 'calendar' : 'end'));
        if (layer.n === 'Панель навигации') return '';
        if (layer.n === 'К календарю' || layer.go === home.id) return '#calendar';
        return '';
      };
    } else {
      frame = endRoute ? end : home;
      link = layer => {
        if (layer.n.endsWith('/ открыть')) {
          const month = months.findIndex(item => layer.n.startsWith(item.name + ' /')) + 1;
          if (month) return '#' + Archive.MONTHS[month - 1];
        }
        if (layer.n === 'Начать с января') return '#january';
        if (layer.go === home.id || layer.n === 'К календарю') return '#calendar';
        if (layer.go === end.id) return '#end';
        return layer.go && chapters.has(layer.go) ? '#' + layer.go : '';
      };
    }
    const scene = view ? 'story' : frame === end ? 'final' : 'cover';
    const availableWidth = layoutWidth();
    if (scene === 'cover') {
      frame = structuredClone(frame);
      styleCover(frame);
    } else if (scene === 'final') {
      frame = structuredClone(frame);
      styleFinal(frame);
    }
    if (availableWidth !== 1440) {
      ViewportLayout.layout(frame, scene, availableWidth);
    } else if (view) {
      alignStoryCards(frame);
      decorateStory(frame, view);
    }
    const root = Design.renderLayer(frame, {
      link,
      calendar: (el, layer, month) => calendar(el, layer, month, view?.event?.date),
    }, true);
    root.dataset.scene = scene;
    if (availableWidth !== 1440) root.dataset.layout = 'compact';
    createEditorLink(root);
    const docked = root.dataset.layout === 'compact' && root.querySelector('[data-layer="Листание"]');
    mobileFooter.replaceChildren(...(docked ? [docked] : []));
    mobileFooter.hidden = !docked;
    width = frame.w; height = frame.h;
    stage.replaceChildren(root);
    if (view) attachPhotoPreviews(root, view.month);
    stage.classList.toggle('show-story', Boolean(view));
    resize();
    if (scene === 'cover') {
      const link = root.querySelector('[data-layer="Начать с января"] .hit');
      const reveal = () => {
        coverEyesOpen = true;
        YearMotion.revealEyes(root);
      };
      link?.addEventListener('pointerenter', event => {
        if (event.pointerType !== 'touch') reveal();
      });
      link?.addEventListener('focus', () => {
        if (link.matches(':focus-visible')) reveal();
      });
      if (coverEyesOpen || (root.dataset.layout === 'compact' && matchMedia('(hover: none)').matches) ||
          (matchMedia('(hover: hover)').matches && link?.matches(':hover'))) reveal();
    } else {
      coverEyesOpen = false;
    }
    document.title = (view ? (months[view.month - 1]?.name || 'Фото без даты') + ' · ' : '') + 'Мой 2026';
    editButton.hidden = !editing;
    editButton.textContent = view?.event ? 'Редактировать событие' : 'Открыть редактор';
    let transition;
    if (motion) {
      const direction = previousIndex !== null && order !== null && order < previousIndex ? -1 : 1;
      transition = YearMotion.play(root, {
        scene,
        direction,
        chapter: previousMonth !== view?.month && months[view?.month - 1] ? view.month : null,
      });
    } else {
      YearMotion.reset();
    }
    previousIndex = order;
    if (focus) {
      window.scrollTo(0, 0);
      const title = root.querySelector('h1');
      if (title) {
        title.tabIndex = -1;
        const focusTitle = () => { if (title.isConnected) title.focus({ preventScroll: true }); };
        if (transition) transition.then(focusTitle);
        else focusTitle();
      }
    }
    if (!view && !homeRoute && !endRoute && route === 'editor') setTimeout(() => window.YearEditor?.open(), 0);
  }

  window.addEventListener('resize', () => {
    if (layoutWidth() === width) resize();
    else render();
  });
  editButton.addEventListener('click', () => window.YearEditor?.open(current?.event?.id));
  window.addEventListener('hashchange', () => render({ motion: true, focus: true }));
  document.addEventListener('keydown', event => {
    if (event.target.closest?.('input, textarea, select, .event-caption') || document.querySelector('dialog[open], .chapter-divider')) return;
    if (!event.metaKey && !event.ctrlKey && !event.altKey && event.code === 'KeyE') window.YearEditor?.open(current?.event?.id);
    if (!current) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const name = event.key === 'ArrowLeft' ? 'Предыдущий экран' : 'Следующий экран';
      viewport.querySelector(`[data-layer="${name}"] .hit`)?.click();
    }
    if (event.key === 'Escape') goto(home.id);
  });

  render();
  const ready = Archive.open().catch(error => {
    document.querySelector('#status').textContent = 'Хранилище браузера недоступно.';
    console.warn(error);
  }).then(() => render({ motion: true }));

  return { ready, render, navigateEvent, get current() { return current; } };
})();
