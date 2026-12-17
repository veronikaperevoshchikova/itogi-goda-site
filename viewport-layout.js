'use strict';

const ViewportLayout = (() => {
  const edge = 16;
  const limit = 820;
  const storyCardHeight = 602;
  const calendarCrop = { x: 30, y: 24, width: 251, height: 345 };
  const isPrint = layer => /^(Обложка \/|Фото для обложки|Мини-фото)/.test(layer.n);
  const isDoodle = layer => /^Рисунок (месяца|от руки)/.test(layer.n);

  function place(layer, x, y, scale = 1) {
    if (!layer) return;
    const [a, c, , b, d] = layer.m;
    layer.m = [a * scale, c * scale, x, b * scale, d * scale, y];
  }

  function fitText(layer, width, size, line, align = 'LEFT') {
    if (!layer) return;
    layer.w = width;
    layer.h = line;
    layer.font[2] = size;
    layer.font[3] = line;
    layer.font[5] = align;
  }

  function fitCalendar(side, compact = false) {
    const artwork = side.children.find(layer => layer.cal);
    if (!artwork) return;
    artwork.w = side.w - 8;
    artwork.h = artwork.w * calendarCrop.height / calendarCrop.width;
    if (compact) side.h = artwork.h + 24;
    place(artwork, (side.w - artwork.w) / 2, (side.h - artwork.h) / 2);
  }

  function arrangeCoverPhotos(frame, top) {
    const photos = frame.children.filter(isPrint);
    const width = Math.min(frame.w - 2 * (edge + 16), 540);
    const left = (frame.w - width) / 2;
    const gap = 18;
    const column = (width - gap) / 2;
    const sizes = [.83, .93, .96, .79];
    const offsets = [0, 14, 4, 20];
    let y = top;
    for (let i = 0; i < photos.length; i += 2) {
      let rowBottom = y;
      photos.slice(i, i + 2).forEach((photo, j) => {
        const [a, c, , b, d] = photo.m;
        const xs = [0, a * photo.w, c * photo.h, a * photo.w + c * photo.h];
        const ys = [0, b * photo.w, d * photo.h, b * photo.w + d * photo.h];
        const minX = Math.min(...xs);
        const minY = Math.min(...ys);
        const photoWidth = Math.max(...xs) - minX;
        const photoHeight = Math.max(...ys) - minY;
        const scale = Math.min(1, column * sizes[(i + j) % sizes.length] / photoWidth);
        const photoTop = y + offsets[(i + j) % offsets.length];
        const x = left + j * (column + gap) + (column - photoWidth * scale) / 2;
        place(photo, x - minX * scale, photoTop - minY * scale, scale);
        rowBottom = Math.max(rowBottom, photoTop + photoHeight * scale);
      });
      y = rowBottom + gap;
    }
    return y;
  }

  function cover(frame) {
    const get = name => Archive.walk(frame, name);
    const w = frame.w;
    const inner = w - 2 * edge;
    const collageTop = 338;
    const heroHeight = arrangeCoverPhotos(frame, collageTop) + 12;
    const hero = get('Светлая обложка');
    place(hero, edge, 69);
    hero.w = inner;
    hero.h = heroHeight - 69;
    place(get('Иконка «Мой 2026»'), edge + 8, 16);
    place(get('Раздел'), edge + 53, 24);
    const dividingLine = get('Линия');
    dividingLine.w = inner;
    place(dividingLine, edge, 58);
    place(get('Название истории'), edge + 22, 99, .78);
    place(get('Начать с января'), edge + 22, 266);
    place(get('Луч обложки'), w - 116, 193, .49);
    place(get('Искра в поле обложки'), w * .48, collageTop - 8, .55);
    const stars = [[.78, 108], [.83, 163], [.47, (heroHeight + collageTop) / 2],
      [.08, heroHeight - 51], [.79, 301], [.53, heroHeight - 28]];
    frame.children.filter(layer => layer.n.startsWith('Звезда обложки')).forEach((star, i) => {
      place(star, w * stars[i][0], stars[i][1], .65);
    });
    const sectionY = heroHeight + 14;
    const gridInset = edge + 10;
    const headingWidth = w - 2 * gridInset;
    const headingSize = Math.min(38, Math.floor(headingWidth / 10.5));
    const heading = get('Рубрика');
    fitText(heading, headingWidth, headingSize, headingSize + 6);
    place(heading, gridInset, sectionY + 14);
    const cardTop = sectionY + 14 + heading.h + 16;
    const columns = w >= 600 ? 3 : 2;
    const gridGap = 12;
    const cardWidth = (w - 2 * gridInset - (columns - 1) * gridGap) / columns;
    const monthCards = frame.children.filter(layer => layer.n.endsWith(' / открыть'));
    const cardHeight = monthCards[0].h * cardWidth / monthCards[0].w;
    monthCards.forEach((card, i) => {
      const scale = cardWidth / card.w;
      const x = gridInset + (i % columns) * (cardWidth + gridGap);
      const y = cardTop + Math.floor(i / columns) * (cardHeight + gridGap);
      place(card, x, y, scale);
    });
    const calendar = get('Подложка календаря');
    place(calendar, edge, sectionY);
    calendar.w = inner;
    calendar.h = cardTop - sectionY + Math.ceil(monthCards.length / columns) * (cardHeight + gridGap);
    frame.h = sectionY + calendar.h + edge;
  }

  function button(layer, x, y, width, font = 13) {
    if (!layer) return;
    place(layer, x, y);
    layer.w = width;
    layer.h = 46;
    const label = Archive.walk(layer, 'Текст кнопки');
    if (!label) return;
    fitText(label, width, font, 18, 'CENTER');
    place(label, 0, 14);
  }

  function footerLayout(footer, y, width) {
    place(footer, edge, y);
    footer.w = width;
    footer.h = 104;
    Archive.walk(footer, 'Линия').w = width;
    const prev = Archive.walk(footer, 'Предыдущий экран');
    const next = Archive.walk(footer, 'Следующий экран');
    const buttonWidth = Math.min(230, (width - 10) / 2);
    button(prev, 0, 12, buttonWidth, width < 340 ? 12 : 13);
    button(next, width - buttonWidth, 12, buttonWidth, width < 340 ? 12 : 13);
    const counter = Archive.walk(footer, 'Счётчик кадров');
    if (counter) place(counter, (width - counter.w) / 2, 82);
    const segments = footer.children.filter(c => /^Кадр \d|^Шкала$|^Текущий прогресс$|^Прогресс$/.test(c.n));
    if (!segments.length) return;
    const left = Math.min(...segments.map(c => c.m[2]));
    const span = Math.max(...segments.map(c => c.m[2] + c.w)) - left;
    const track = Math.min(span, width - 18);
    for (const segment of segments) {
      place(segment, (width - track) / 2 + (segment.m[2] - left) * track / span, 70);
      segment.w *= track / span;
    }
  }

  function fitStoryCard(card, width, height, compact = false) {
    const photos = card.children.filter(layer => (layer.n === 'Фотография' && layer.h > 0) ||
      layer.f?.some(fill => fill.type === 'image')).sort((a, b) => a.m[2] - b.m[2]);
    const title = Archive.walk(card, 'Заголовок события');
    const caption = Archive.walk(card, 'Подпись к фотографии');
    const date = Archive.walk(card, 'Дата');
    const inset = compact ? 14 : 22;
    const photoInset = compact ? 11 : 15;
    const gap = photos.length === 2 && Math.abs(photos[0].m[5] - photos[1].m[5]) < 1 ?
      Math.max(0, 4 - (photos[1].m[2] - photos[0].m[2] - photos[0].w)) : 0;
    const left = photos[0]?.m[2] || 0;
    const top = photos.length ? Math.min(...photos.map(photo => photo.m[5])) : 0;
    const span = photos.length ? Math.max(...photos.map((photo, i) => photo.m[2] + photo.w + i * gap)) - left : 0;
    const naturalHeight = photos.length ? Math.max(...photos.map(photo => photo.m[5] + photo.h)) - top : 0;
    if (title) {
      if (compact) {
        const size = width < 370 ? 23 : 27;
        fitText(title, width - 2 * inset, size, size + 6);
      }
      title.w = width - 2 * inset;
      title.wrap = true;
      title.h = Design.textHeight(title);
    }
    if (caption) {
      fitText(caption, width - 2 * inset, compact ? 15 : 16, compact ? 20 : 19);
      const measured = Design.textHeight(caption);
      const textBudget = height - 2 * photoInset - (date?.h || 0) - (title?.h || 0) - 142;
      caption.h = Math.min(measured, Math.floor(height * .42), Math.max(20, textBudget));
      caption.scrollable = caption.h < measured;
    }
    let metadataTop = height - inset;
    const metadata = [caption, title, date].filter(Boolean);
    for (const layer of metadata) {
      metadataTop -= layer.h;
      place(layer, inset, metadataTop);
      metadataTop -= 7;
    }
    const photoBottom = metadata.length ? metadataTop - 10 : height - photoInset;
    const spaceForPhoto = Math.max(1, photoBottom - photoInset);
    const scale = span ? Math.min((width - 2 * photoInset) / span, spaceForPhoto / naturalHeight, 1) : 1;
    const photoWidth = span * scale;
    const photoHeight = naturalHeight * scale;
    const xStart = (width - photoWidth) / 2;
    const photoY = photoInset + (spaceForPhoto - photoHeight) / 2;
    for (const [i, photo] of photos.entries()) {
      place(photo, xStart + (photo.m[2] - left + i * gap) * scale, photoY + (photo.m[5] - top) * scale, scale);
    }
    card.children = [...photos, date, title, caption].filter(Boolean);
    card.w = width;
    card.h = height;
    return { xStart, photoWidth, photoY, photoHeight };
  }

  function story(frame) {
    const w = frame.w;
    const get = name => Archive.walk(frame, name);
    const nav = get('Панель навигации');
    nav.w = w;
    nav.h = 119;
    place(get('Иконка «Мой 2026»'), edge, 14);
    place(get('Раздел'), edge + 40, 21);
    button(get('К календарю'), w - edge - 140, 8, 140);
    const chapter = get('Глава');
    fitText(chapter, w - 2 * edge, 32, 40, 'CENTER');
    place(chapter, edge, 67);

    const card = get('Карточка события');
    const side = get('Календарь месяца') || get('Фото без даты — карточка');
    fitCalendar(side, true);
    const sideScale = Math.min(1, (w - 2 * edge) / side.w);
    const sideLeft = (w - side.w * sideScale) / 2;
    const footer = get('Листание');
    if (!card) {
      place(side, sideLeft, 130, sideScale);
      const footerY = 148 + side.h * sideScale;
      footerLayout(footer, footerY, w - 2 * edge);
      frame.h = footerY + footer.h + 12;
      return;
    }
    const originals = [...frame.children, ...card.children].filter(isDoodle);
    const decorations = originals.length ? originals :
      YearMotion.monthDrawings(Number(frame.n.slice(0, 2))).map(layer => structuredClone(layer));
    const width = Math.min(w - 2 * edge, 668);
    const { xStart, photoWidth, photoY, photoHeight } = fitStoryCard(card, width, side.h * sideScale, true);
    frame.children = frame.children.filter(layer => !isDoodle(layer));
    if (photoWidth && xStart >= 46) {
      for (const [i, doodle] of decorations.slice(0, 4).entries()) {
        const size = Math.min(36, xStart - 24) / Math.max(doodle.w, doodle.h);
        const middle = i % 2 ? width - xStart / 2 : xStart / 2;
        place(doodle, middle - doodle.w * size / 2, photoY + photoHeight * (.19 + .16 * i), size);
        card.children.push(doodle);
      }
    }
    place(card, (w - width) / 2, 130);

    const footerY = 130 + card.h + 18;
    footerLayout(footer, footerY, w - 2 * edge);
    place(side, sideLeft, footerY, sideScale);
    frame.h = footerY + side.h * sideScale + footer.h + 24;
  }

  function finale(frame) {
    const get = name => Archive.walk(frame, name);
    const w = frame.w;
    const outer = get('Рамка финала');
    const inner = get('Карточка финала');
    const size = Math.min(1.35, w / 410);
    const height = 643 + (size - 1) * 110;
    place(outer, edge, edge);
    outer.w = w - 2 * edge;
    outer.h = height;
    place(inner, edge + 10, edge + 10);
    inner.w = outer.w - 20;
    inner.h = outer.h - 20;
    place(get('Заголовок финала'), edge + 26, 54, Math.min(.55, (w - 76) / 545));
    place(get('Финальная искра'), (w - 198 * size) / 2, 267, .435 * size);
    place(get('Иконка «Мой 2026»'), w / 2 - 43 * size, 330, .43 * size);
    const slots = [[.66, 476, .57], [.58, 222, .59], [.12, 226, .60],
      [.16, 467, .59], [.23, 321, .53], [.72, 342, .51]];
    frame.children.filter(isPrint).forEach((photo, i) => {
      const [x, y, scale] = slots[i];
      place(photo, w * x, y, scale * Math.min(size, 1.12));
    });
    const back = get('К календарю');
    button(back, (w - back.w) / 2, height - 58, back.w, 15);
    back.h = 38;
    place(Archive.walk(back, 'Текст кнопки'), 0, 10);
    frame.h = height + 2 * edge;
  }

  function layout(frame, scene, width) {
    frame.w = width;
    if (scene === 'cover') cover(frame);
    else if (scene === 'final') finale(frame);
    else story(frame);
  }

  return { layout, limit, calendarCrop, fitCalendar, fitStoryCard, storyCardHeight };
})();
