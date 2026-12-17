'use strict';

const Design = (() => {
  const photos = new Map(window.YEAR_PHOTOS.map(photo => [photo.name.toLocaleLowerCase(), photo]));
  const vectorNS = 'http://www.w3.org/2000/svg';
  const coverTiles = window.YEAR_DESIGN.frames.find(frame => frame.n.startsWith('00 ·')).children;
  const byName = new Map(window.YEAR_DESIGN.months.map((month, index) => {
    const tile = coverTiles.find(layer => layer.n === month.name + ' / открыть');
    const ink = tile.children.find(layer => layer.n === 'Стрелка открытия').f[0].c;
    return [month.name, { ...month, index, ink }];
  }));
  const monthInk = number => byName.get(window.YEAR_DESIGN.months[number - 1]?.name)?.ink;

  function photoFor(layer) {
    if (layer.asset) return { id: layer.asset, url: layer.asset, name: layer.n };
    if (layer.n.startsWith('Иконка')) return { id: 'cat', url: 'assets/my-2026-cat.png', name: '' };
    const featured = { 'Фотография · 08.01.2026': 'photo-36', 'Фотография · 28.07.2026': 'photo-38' };
    return featured[layer.n] ? window.YEAR_PHOTOS.find(photo => photo.id === featured[layer.n]) : photos.get(layer.n.toLocaleLowerCase());
  }

  function color(components, opacity = 1) {
    return `rgb(${components.slice(0, 3).map(value => Math.round(value * 255)).join(' ')} / ${(components[3] ?? 1) * opacity})`;
  }

  function paint(value, layer) {
    if (value.type === 'solid') return color(value.c, value.a);
    if (value.type === 'linear' || value.type === 'radial') {
      const [[a, b, origin]] = value.t;
      const start = origin + Math.min(0, a) + Math.min(0, b);
      const span = Math.abs(a) + Math.abs(b) || 1;
      const stops = value.s.map(([offset, rgba]) => {
        const position = value.type === 'linear' ? (offset - start) / span : offset;
        return `${color(rgba, value.a)} ${position * 100}%`;
      }).join(', ');
      const angle = 90 + Math.atan2(b / (layer?.h || 1), a / (layer?.w || 1)) * 180 / Math.PI;
      return value.type === 'linear' ? `linear-gradient(${angle}deg, ${stops})` : `radial-gradient(ellipse, ${stops})`;
    }
    return '';
  }

  function vector(layer) {
    const svg = document.createElementNS(vectorNS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${layer.w || 1} ${layer.h || 1}`);
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('vector-path');
    for (const [data, rule] of layer.v) {
      const path = document.createElementNS(vectorNS, 'path');
      path.setAttribute('d', data);
      path.setAttribute('fill', layer.f?.[0] ? paint(layer.f[0]) : 'none');
      path.setAttribute('fill-rule', rule === 'EVENODD' ? 'evenodd' : 'nonzero');
      if (layer.s) {
        path.setAttribute('stroke', paint(layer.s));
        path.setAttribute('stroke-width', layer.sw);
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
      }
      svg.append(path);
    }
    return svg;
  }

  function starClip([points, radius]) {
    const vertices = Array.from({ length: points * 2 }, (_, i) => {
      const angle = i * Math.PI / points - Math.PI / 2;
      const distance = i % 2 ? radius * 50 : 50;
      return `${50 + Math.cos(angle) * distance}% ${50 + Math.sin(angle) * distance}%`;
    });
    return `polygon(${vertices.join(',')})`;
  }

  function typography(node, layer) {
    const [family, variant, size, line, tracking, alignment, textCase, sizing] = layer.font;
    const weights = { Thin: 100, Light: 300, Regular: 400, Medium: 500, 'Semi Bold': 600, SemiBold: 600, Bold: 700, ExtraBold: 800, Black: 900 };
    const weight = weights[variant.replace(/\s*Italic$/, '')] || 400;
    Object.assign(node.style, {
      fontFamily: `"${family}", ${family === 'Oswald' ? 'Arial Narrow, sans-serif' : 'Arial, sans-serif'}`,
      fontSize: size + 'px', lineHeight: line + 'px', fontStyle: variant.includes('Italic') ? 'italic' : 'normal',
      fontWeight: weight, letterSpacing: tracking + 'px', textAlign: alignment.toLowerCase(),
      whiteSpace: sizing === 'WIDTH_AND_HEIGHT' && !layer.wrap ? 'pre' : 'pre-wrap',
      textTransform: { UPPER: 'uppercase', LOWER: 'lowercase', TITLE: 'capitalize' }[textCase] || 'none',
      color: paint(layer.f?.[0] || { type: 'solid', c: [.24, .06, .13], a: 1 }),
    });
    if (layer.n === 'Подпись к фотографии') {
      const caption = layer.txt.replace(/\s*\r?\n\s*/g, ' ');
      node.classList.add('event-caption');
      node.style.whiteSpace = 'normal';
      node.textContent = caption;
      node.title = caption;
      if (layer.scrollable) {
        node.classList.add('scrollable-caption');
        node.tabIndex = 0;
      }
      return;
    }
    if (!['Текст кнопки', 'Стрелка открытия'].includes(layer.n) || !/[←→↗]/.test(layer.txt)) {
      node.textContent = layer.txt;
      return;
    }
    for (const part of layer.txt.split(/([←→↗])/)) {
      if (part.length === 1 && '←→↗'.includes(part)) {
        const arrow = document.createElement('span');
        arrow.className = 'figma-arrow';
        arrow.dataset.direction = { '←': 'left', '→': 'right', '↗': 'up' }[part];
        arrow.textContent = part;
        arrow.setAttribute('aria-hidden', 'true');
        node.append(arrow);
      } else {
        node.append(part);
      }
    }
  }

  function tintDrawing(layer, ink) {
    function tint(paint) {
      if (paint?.type !== 'solid') return paint;
      const isHighlight = paint.c.every(channel => channel > .81);
      return { ...paint, c: isHighlight ? ink.map(channel => .8 + .2 * channel) : ink };
    }
    const drawing = { ...layer };
    if (layer.f) drawing.f = layer.f.map(tint);
    if (layer.s) drawing.s = tint(layer.s);
    if (layer.children) drawing.children = layer.children.map(child => tintDrawing(child, ink));
    return drawing;
  }

  function textHeight(layer) {
    if (!layer?.txt) return 0;
    const probe = document.createElement('div');
    typography(probe, layer);
    Object.assign(probe.style, { position: 'fixed', width: layer.w + 'px', visibility: 'hidden', overflowWrap: 'break-word' });
    document.body.append(probe);
    const height = Math.ceil(probe.getBoundingClientRect().height);
    probe.remove();
    return height;
  }

  function image(node, layer, fill) {
    const entry = photoFor(layer);
    if (!entry) return;
    if (entry.id !== 'cat') {
      node.classList.add('rounded-corners', 'rounded-photo');
      node.dataset.previewSrc = layer.previewAsset || entry.url;
    }
    const img = document.createElement('img');
    img.src = entry.url;
    img.alt = '';
    img.draggable = false;
    img.className = 'layer-photo';
    img.style.objectFit = fill.mode === 'FIT' ? 'contain' : 'cover';
    if (fill.transform) {
      const [[a, b, x], [c, d, y]] = fill.transform;
      if (a > 0 && d > 0 && Math.abs(b) < .01 && Math.abs(c) < .01) {
        const wrapper = document.createElement('span');
        wrapper.className = 'photo-crop';
        Object.assign(img.style, { left: `${-x / a * 100}%`, top: `${-y / d * 100}%`,
          width: `${100 / a}%`, height: `${100 / d}%`, objectFit: 'fill' });
        wrapper.append(img);
        node.append(wrapper);
        return;
      }
    }
    node.append(img);
  }

  function renderLayer(layer, options, root = false, parentScale = 1) {
    const isText = layer.t === 'TEXT';
    const tag = layer.n === 'Название истории' || layer.n === 'Заголовок финала' || layer.n === 'Глава' ? 'h1' :
      layer.n === 'Рубрика' || layer.n === 'Заголовок события' ? 'h2' : 'div';
    const el = document.createElement(tag);
    el.className = root ? 'artboard' : 'layer';
    el.dataset.layer = layer.n;
    el.dataset.layerId = layer.id;
    el.style.width = layer.w + 'px';
    el.style.height = layer.h + 'px';
    let localScale = parentScale;
    if (layer.m) {
      const [a, c, x, b, d, y] = layer.m;
      el.style.left = x + 'px';
      el.style.top = y + 'px';
      if (a !== 1 || b !== 0 || c !== 0 || d !== 1) el.style.transform = `matrix(${a}, ${b}, ${c}, ${d}, 0, 0)`;
      const scale = Math.hypot(a, b);
      if (Math.abs(scale - 1) > .002) localScale *= scale;
    }
    if (layer.o !== undefined) el.style.opacity = layer.o;
    if (layer.n.endsWith(' / открыть')) el.classList.add('month-tile');
    else if (layer.r) el.classList.add('rounded-corners');
    if (layer.progress) el.dataset.progress = layer.progress;
    if (localScale !== parentScale) el.style.setProperty('--corner-scale', localScale);
    if (layer.clip) el.style.overflow = 'hidden';
    if (layer.shadow) {
      const [x, y, blur, spread, rgba] = layer.shadow;
      el.style.boxShadow = `${x}px ${y}px ${blur}px ${spread}px ${color(rgba)}`;
    }
    if (isText) typography(el, layer);
    else if (layer.t === 'VECTOR') el.append(vector(layer));
    else {
      if (layer.star) el.style.clipPath = starClip(layer.star);
      const fills = (layer.f || []).filter(f => f.type !== 'image');
      if (fills.length) {
        const [base, ...top] = fills.slice().reverse();
        if (base.type === 'solid') el.style.backgroundColor = paint(base);
        const gradients = (base.type === 'solid' ? top : fills).filter(f => f.type !== 'solid').map(fill => paint(fill, layer));
        if (gradients.length) el.style.backgroundImage = gradients.join(',');
      }
      if (layer.s) el.style.outline = `${layer.sw}px solid ${paint(layer.s)}`;
      if (layer.s) el.style.outlineOffset = -layer.sw + 'px';
      const fill = (layer.f || []).find(value => value.type === 'image');
      if (fill) image(el, layer, fill);
    }
    if (layer.cal) options.calendar(el, layer, byName.get(layer.cal));
    const target = options.link(layer);
    if (target) {
      const hit = document.createElement('a');
      hit.href = target;
      hit.className = 'hit interactive';
      hit.setAttribute('aria-label', layer.children?.find(child => child.n === 'Текст кнопки')?.txt.replace(/[←→↗]/g, '').trim() || layer.n.replace(' / открыть', ''));
      if (layer.n.endsWith('/ открыть')) hit.classList.add('month-link');
      el.append(hit);
    }
    for (const child of layer.children || []) {
      if (!['Количество снимков', 'Размер раздела', 'Фото в событии'].includes(child.n)) {
        el.append(renderLayer(child, options, false, localScale));
      }
    }
    if (layer.n.startsWith('Обложка /') || layer.n.startsWith('Фото для обложки') || layer.n.startsWith('Мини-фото')) el.classList.add('print');
    if (layer.n.startsWith('Рисунок месяца') || layer.n.startsWith('Рисунок от руки')) el.classList.add('doodle');
    if (layer.n === 'Карточка события' || layer.n === 'Листание') el.classList.add('story-part');
    return el;
  }

  return { renderLayer, photoFor, color, paint, textHeight, monthInk, tintDrawing };
})();
