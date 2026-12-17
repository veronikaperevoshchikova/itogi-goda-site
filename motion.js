'use strict';

const YearMotion = (() => {
  const ease = 'cubic-bezier(.19,1,.22,1)';
  const dividerDuration = 1850;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const running = new Set();
  const tapedPrints = new Set();
  let observer;

  function reset() {
    observer?.disconnect();
    observer = null;
    for (const animation of running) animation.cancel();
    running.clear();
  }

  function move(node, keyframes, options) {
    if (!node) return null;
    const animation = node.animate(keyframes, { easing: ease, fill: 'backwards', ...options });
    running.add(animation);
    animation.finished.then(() => running.delete(animation), () => running.delete(animation));
    return animation;
  }

  function animateCalendar(root) {
    const cards = [...root.querySelectorAll('.month-link')].map(link => link.parentElement);
    const compact = root.dataset.layout === 'compact';
    observer = new IntersectionObserver(entries => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        target.classList.remove('month-waiting');
        const index = cards.indexOf(target);
        if (compact) {
          move(target, [{ opacity: 0 }, { opacity: 1 }], { duration: 350 });
          continue;
        }
        move(target, [
          { opacity: 0, translate: '0 52px', rotate: `${index % 2 ? 6 : -6}deg`, scale: '.82' },
          { opacity: 1, translate: '0 -5px', rotate: '0deg', scale: '1.025', offset: .76 },
          { opacity: 1, translate: '0 0', rotate: '0deg', scale: '1' },
        ], { duration: 720, delay: (index % 6) * 65 });
      }
    }, { threshold: .16 });
    for (const card of cards) {
      card.classList.add('month-waiting');
      observer.observe(card);
    }
  }

  function animatePrints(root, scene) {
    const prints = [...root.querySelectorAll('.print')];
    let taping = false;
    prints.forEach((print, i) => {
      const taped = scene === 'cover' && tapedPrints.has(print.dataset.layerId);
      if (taped) addTape(print);
      const entrance = move(print, [
        { opacity: 0, translate: `${i % 2 ? 90 : -75}px 65px`, rotate: `${i % 2 ? 14 : -12}deg`, scale: '.72' },
        { opacity: 1, translate: '0 -6px', rotate: '0deg', scale: '1.025', offset: .76 },
        { opacity: 1, translate: '0 0', rotate: '0deg', scale: '1' },
      ], { duration: 880, delay: 100 + 76 * i });
      if (taped || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
      print.addEventListener('pointerenter', event => {
        if (event.pointerType === 'touch' || reduced.matches) return;
        if (scene === 'final') {
          sparkleFrom(print);
          return;
        }
        if (taping || tapedPrints.has(print.dataset.layerId)) return;
        taping = true;
        const release = () => { taping = false; };
        entrance.finished.then(() => {
          if (!print.isConnected || reduced.matches) {
            release();
            return;
          }
          tapePrint(root, print, i % 2 ? -1 : 1).then(release);
        }, release);
      });
    });
  }

  function addTape(print) {
    const tape = document.createElement('span');
    tape.className = 'photo-tape';
    tape.setAttribute('aria-hidden', 'true');
    print.append(tape);
    return tape;
  }

  function tapePrint(root, print, direction) {
    const page = root.getBoundingClientRect();
    const scale = page.height / root.offsetHeight;
    const visibleBottom = Math.min(page.bottom, window.innerHeight);
    const fallDistance = Math.max(0, (visibleBottom - print.getBoundingClientRect().bottom) / scale - 18);
    const bounce = Math.min(38, fallDistance * .12);
    tapedPrints.add(print.dataset.layerId);
    print.classList.add('photo-being-taped');
    const tape = addTape(print);
    const hand = document.createElement('img');
    hand.className = 'photo-tape-hand';
    hand.src = 'assets/tape-hand.png';
    hand.alt = '';
    hand.draggable = false;
    print.append(hand);
    move(print, [
      { translate: '0 0', rotate: '0deg', easing: 'cubic-bezier(.49,.01,.74,.36)' },
      { translate: `${direction * 10}px ${fallDistance * .42}px`, rotate: `${direction * 14}deg`, offset: .24, easing: 'ease-in' },
      { translate: `${direction * 12}px ${fallDistance}px`, rotate: '0deg', offset: .4, easing: 'ease-out' },
      { translate: `${direction * 7}px ${fallDistance - bounce}px`, rotate: `${direction * 5}deg`, offset: .53 },
      { translate: '0 0', rotate: '0deg', offset: .88 },
      { translate: '0 0', rotate: '0deg' },
    ], { duration: 1550, easing: 'linear' });
    move(tape, [
      { opacity: 0, scale: '.28 .78' },
      { opacity: 1, scale: '1 1' },
    ], { delay: 1340, duration: 205 });
    const handMotion = move(hand, [
      { opacity: 0, translate: '69px -46px', rotate: '10deg' },
      { opacity: 1, translate: '7px -4px', rotate: '0deg', offset: .22 },
      { opacity: 1, translate: '0 0', rotate: '0deg', offset: .61 },
      { opacity: 1, translate: '8px -5px', rotate: '-2deg', offset: .74 },
      { opacity: 0, translate: '69px -61px', rotate: '10deg' },
    ], { delay: 590, duration: 1300, easing: 'linear' });
    const finish = () => {
      hand.remove();
      print.classList.remove('photo-being-taped');
    };
    return handMotion.finished.then(finish, finish);
  }

  function sparkleFrom(print) {
    if (print.querySelector('.photo-spark')) return;
    const points = [[15, 4, -24, -25], [78, 2, 17, -30], [98, 33, 30, -12],
      [91, 85, 27, 12], [26, 98, -15, 27], [1, 56, -29, 1]];
    for (const [i, [x, y, dx, dy]] of points.entries()) {
      const spark = document.createElement('span');
      spark.className = 'photo-spark';
      spark.setAttribute('aria-hidden', 'true');
      Object.assign(spark.style, {
        left: x + '%', top: y + '%', width: 8 + i % 3 * 3 + 'px',
        color: ['#a84e69', '#d98299', '#8d294d'][i % 3],
      });
      print.append(spark);
      const animation = move(spark, [
        { opacity: 0, translate: '0 0', scale: '.2', rotate: '-20deg' },
        { opacity: 1, translate: `${dx * .55}px ${dy * .55}px`, scale: '1', rotate: '4deg', offset: .38 },
        { opacity: 0, translate: `${dx}px ${dy}px`, scale: '.38', rotate: '30deg' },
      ], { duration: 1030, delay: i * 40 });
      animation.finished.then(() => spark.remove(), () => spark.remove());
    }
  }

  function collectDrawings(month) {
    const drawings = new Map();
    function collect(layer) {
      if (/^Рисунок (месяца|от руки)/.test(layer.n) && !drawings.has(layer.n)) drawings.set(layer.n, layer);
      for (const child of layer.children || []) collect(child);
    }
    for (const frame of Archive.frames) {
      if (Number(frame.n.slice(0, 2)) === month) collect(frame);
    }
    return drawings;
  }

  function monthDrawings(month) {
    const drawings = collectDrawings(month);
    const additional = {
      3: [4, 'Рисунок месяца · резиновый сапог'],
      11: [10, 'Рисунок месяца · зонтик'],
    }[month];
    if (additional) {
      const [sourceMonth, name] = additional;
      const drawing = collectDrawings(sourceMonth).get(name);
      const reference = drawings.values().next().value;
      const path = drawing.children.at(-1);
      drawings.set(name, { ...drawing, o: reference.o, children: [{ ...path, s: { ...path.s, c: reference.children[0].s.c } }] });
    }
    const selected = [...drawings.values()].sort((a, b) =>
      Number(b.n.startsWith('Рисунок месяца')) - Number(a.n.startsWith('Рисунок месяца'))).slice(0, 4);
    const ink = Design.monthInk(month);
    return ink ? selected.map(drawing => drawing.n.endsWith('· арбуз') ? drawing : Design.tintDrawing(drawing, ink)) : selected;
  }

  function revealEyes(root) {
    if (root.querySelector('.cover-eyes')) return;
    const pair = document.createElement('div');
    pair.className = 'cover-eyes';
    pair.setAttribute('aria-hidden', 'true');
    const eyes = Array.from({ length: 2 }, () => {
      const eye = document.createElement('span');
      eye.className = 'cover-eye';
      const pupil = document.createElement('span');
      pupil.className = 'cover-pupil';
      eye.append(pupil);
      pair.append(eye);
      return { eye, pupil };
    });
    root.append(pair);
    function lookAt(x, y) {
      for (const { eye, pupil } of eyes) {
        const rect = eye.getBoundingClientRect();
        const dx = x - rect.left - rect.width / 2;
        const dy = y - rect.top - rect.height / 2;
        const angle = Math.atan2(dy, dx);
        const reach = Math.min(1, Math.hypot(dx, dy) / 75);
        pupil.style.translate = `calc(${Math.cos(angle) * reach * 36}% - 50%) calc(${Math.sin(angle) * reach * 28}% - 50%)`;
      }
    }
    function lookAtCalendar() {
      const calendar = root.querySelector('[data-layer="Подложка календаря"]').getBoundingClientRect();
      lookAt(calendar.left + calendar.width / 2, calendar.top + calendar.height / 3);
    }
    lookAtCalendar();
    root.addEventListener('pointermove', event => {
      if (!reduced.matches && event.pointerType !== 'touch') lookAt(event.clientX, event.clientY);
    });
    root.addEventListener('pointerleave', lookAtCalendar);
  }

  function monthDivider(month, direction) {
    const chapter = window.YEAR_DESIGN.months[month - 1];
    const divider = document.createElement('div');
    divider.className = 'chapter-divider';
    divider.dataset.month = chapter.name;
    divider.setAttribute('aria-hidden', 'true');
    const { r, g, b } = chapter.color;
    divider.style.setProperty('--chapter-paper', Design.color([r, g, b]));
    const artwork = document.createElement('div');
    artwork.className = 'chapter-artwork';
    divider.append(artwork);
    const title = document.createElement('img');
    title.className = 'chapter-title';
    title.alt = '';
    title.src = `assets/month-titles/${month}.png`;
    artwork.append(title);
    const drawings = monthDrawings(month).map((drawing, i) => {
      const slot = document.createElement('span');
      slot.className = 'chapter-art';
      slot.classList.add('chapter-art-' + (i + 1));
      const art = Design.renderLayer({ ...drawing, m: [1,0,0,0,1,0] }, { link: () => '', calendar: () => {} });
      slot.append(art);
      artwork.append(slot);
      return { slot, art, size: Math.max(drawing.w, drawing.h) };
    });
    document.body.append(divider);
    for (const { slot, art, size } of drawings) {
      art.style.scale = slot.clientWidth / size;
    }
    const [enter, exit] = direction > 0 ? ['inset(0 0 0 100%)', 'inset(0 100% 0 0)'] :
      ['inset(0 100% 0 0)', 'inset(0 0 0 100%)'];
    const sweep = move(artwork, [
      { clipPath: enter }, { clipPath: 'inset(0)', offset: .18 },
      { clipPath: 'inset(0)', offset: .81 }, { clipPath: exit },
    ], { duration: dividerDuration, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'both' });
    move(title, [{ opacity: 0, translate: `${direction * 90}px 0` }, { opacity: 1, translate: '0 0' }],
      { duration: 520, delay: 110 });
    for (const [i, { slot }] of drawings.entries()) {
      move(slot, [{ opacity: 0, scale: '.42', rotate: '-12deg' }, { opacity: 1, scale: '1', rotate: '0deg' }],
        { duration: 460, delay: 205 + i * 65 });
    }
    return sweep.finished.then(() => divider.remove(), () => divider.remove());
  }

  function play(root, { scene, direction, chapter }) {
    reset();
    if (reduced.matches) return;
    if (scene !== 'story') {
      root.classList.add('motion-sparkles');
      animatePrints(root, scene);
      if (scene === 'cover') animateCalendar(root);
      move(root.querySelector('h1'), [
        { clipPath: 'inset(0 0 100% 0)', translate: '0 31px' },
        { clipPath: 'inset(0 -8% -12% -8%)', translate: '0 0' },
      ], { duration: 830 });
      return;
    }
    const delay = chapter ? dividerDuration : 0;
    const card = root.querySelector('[data-layer="Карточка события"]');
    move(card, [
      { opacity: .22, translate: '0 12px' },
      { opacity: 1, translate: '0 0' },
    ], { duration: 660, delay });
    const photos = card?.querySelectorAll('.layer-photo') || [];
    for (const [i, photo] of [...photos].entries()) {
      move(photo, [{ scale: '1.15', opacity: .3 }, { scale: '1', opacity: 1 }],
        { duration: 720, delay: delay + 50 + i * 80 });
    }
    for (const [i, doodle] of [...root.querySelectorAll('.doodle')].entries()) {
      move(doodle, [
        { opacity: 0, scale: '.3', rotate: '-18deg', translate: '0 14px' },
        { opacity: getComputedStyle(doodle).opacity, scale: '1', rotate: '0deg', translate: '0 0' },
      ], { duration: 650, delay: delay + 125 + (i % 7) * 47 });
    }
    if (chapter) return monthDivider(chapter, direction);
  }

  reduced.addEventListener('change', event => {
    if (!event.matches) return;
    reset();
    for (const card of document.querySelectorAll('.month-waiting')) card.classList.remove('month-waiting');
  });

  return { play, reset, monthDrawings, revealEyes };
})();
