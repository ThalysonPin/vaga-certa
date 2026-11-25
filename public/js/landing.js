/* Vaga Certa · landing
   O motor (scrollcraft) cuida de pin, cues, contagem, revelação e tilt.
   Este arquivo cuida do que é só deste site:
     1. A reescrita: cada linha antiga atravessa o divisor e chega reescrita.
        O divisor é o revisor: o que está antes dele é texto velho, o que passou é texto novo.
     2. O divisor como navegação: marcas por ato, o ponto de andamento, a balança no celular.
     3. O colapso final: o divisor corre até a borda e o lado Vaga Certa ocupa tudo (--k).
     4. Profundidade do herói sob o ponteiro (só em ponteiro fino). */
(function () {
  'use strict';
  var root = document.documentElement;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var small = matchMedia('(max-width: 860px)');
  var fine = matchMedia('(hover: hover) and (pointer: fine)');
  var clamp01 = function (x) { return x < 0 ? 0 : x > 1 ? 1 : x; };
  var smooth = function (x) { x = clamp01(x); return x * x * (3 - 2 * x); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };

  ScrollCraft.mount(document.body);

  /* ------------------------------------------------------------ reescrita -- */
  var peakAct = document.querySelector('.act--peak');
  var stage = peakAct.querySelector('.peak');
  var layer = stage.querySelector('.peak__tokens');
  var seam = stage.querySelector('.peak__seam');
  var colDepois = stage.querySelector('.col--depois');
  var olds = [].slice.call(stage.querySelectorAll('.pl'));
  var slots = [].slice.call(stage.querySelectorAll('.ps'));
  var toks = [];

  olds.forEach(function (p) {
    var s = document.createElement('span');
    while (p.firstChild) s.appendChild(p.firstChild);
    p.appendChild(s);
  });

  function copyFont(from, to) {
    var cs = getComputedStyle(from);
    to.style.fontFamily = cs.fontFamily; to.style.fontSize = cs.fontSize;
    to.style.fontWeight = cs.fontWeight; to.style.letterSpacing = cs.letterSpacing;
    to.style.color = cs.color;
  }

  slots.forEach(function (slot, i) {
    var t = document.createElement('div'); t.className = 'tok';
    var o = document.createElement('span'); o.className = 'tok__old'; o.textContent = olds[i].textContent;
    var n = document.createElement('span'); n.className = 'tok__new'; n.textContent = slot.textContent;
    t.appendChild(o); t.appendChild(n); layer.appendChild(t);
    toks.push({ el: t, o: o, n: n, slot: slot, line: olds[i] });
  });

  var geo = null;
  function measure() {
    var sr = stage.getBoundingClientRect();
    var vertical = small.matches;
    var seamAt;
    if (vertical) {
      var cr = colDepois.getBoundingClientRect();
      seamAt = cr.top - sr.top;
    } else {
      seamAt = seam.getBoundingClientRect().left - sr.left;
    }
    toks.forEach(function (k) {
      copyFont(k.line, k.o);
      copyFont(k.slot.firstElementChild, k.n);
      var or = k.line.firstElementChild.getBoundingClientRect();
      var nr = k.slot.firstElementChild.getBoundingClientRect();
      var w = Math.max(k.o.scrollWidth, k.n.scrollWidth, or.width, nr.width);
      var h = Math.max(or.height, nr.height);
      k.w = w; k.h = h;
      k.x0 = or.left - sr.left; k.y0 = or.top - sr.top + or.height / 2 - h / 2;
      k.x1 = nr.left - sr.left; k.y1 = nr.top - sr.top + nr.height / 2 - h / 2;
      k.el.style.width = w + 'px'; k.el.style.height = h + 'px';
    });
    geo = { vertical: vertical, seam: seamAt };
  }

  function peakFrame(p) {
    if (!geo) measure();
    for (var i = 0; i < toks.length; i++) {
      var k = toks[i];
      var a = 0.06 + i * 0.115;
      var e = clamp01((p - a) / 0.16);
      var s = smooth(e);
      k.line.style.setProperty('--strike', smooth(e / 0.3).toFixed(3));
      k.line.style.opacity = (1 - 0.62 * clamp01(e / 0.12)).toFixed(3);
      k.slot.style.setProperty('--got', clamp01((e - 0.82) / 0.18).toFixed(3));

      if (reduce) {
        k.el.style.transform = 'translate3d(' + k.x1 + 'px,' + k.y1 + 'px,0)';
        k.el.style.opacity = s.toFixed(3);
        k.o.style.display = 'none';
        k.n.style.clipPath = 'none';
        continue;
      }
      var x = lerp(k.x0, k.x1, s), y = lerp(k.y0, k.y1, s);
      k.el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
      k.el.style.opacity = e <= 0 ? '0' : clamp01(e / 0.05).toFixed(3);
      var L;
      if (geo.vertical) {
        L = Math.max(0, Math.min(k.h, geo.seam - y));
        // No celular a linha desce por cima das que já chegaram: passa como fantasma.
        if (L <= 0 && e < 1) {
          var near = clamp01(1 - (Math.abs(k.y1 - y) - k.h) / (k.h * 1.5));
          k.el.style.opacity = (0.12 + 0.88 * near).toFixed(3);
        }
        k.o.style.clipPath = 'inset(-6px -6px ' + (k.h - L).toFixed(1) + 'px -6px)';
        k.n.style.clipPath = 'inset(' + L.toFixed(1) + 'px -6px -6px -6px)';
      } else {
        L = Math.max(0, Math.min(k.w, geo.seam - x));
        k.o.style.clipPath = 'inset(-8px ' + (k.w - L).toFixed(1) + 'px -8px -4px)';
        k.n.style.clipPath = 'inset(-8px -4px -8px ' + L.toFixed(1) + 'px)';
      }
    }
  }

  /* ---------------------------------------------- divisor e colapso final -- */
  var acts = [].slice.call(document.querySelectorAll('main > .act'));
  var ticksEl = document.querySelector('.divider__ticks');
  var closeAct = document.querySelector('.act--close');
  var hero = document.querySelector('.act--hero');
  var mcta = document.querySelector('.mcta');
  var ticks = [];

  function layoutTicks() {
    ticksEl.innerHTML = '';
    ticks = [];
    var max = Math.max(1, root.scrollHeight - innerHeight);
    acts.forEach(function (a) {
      var t = clamp01((a.getBoundingClientRect().top + scrollY) / max);
      var li = document.createElement('li');
      li.style.top = 'calc(' + t.toFixed(4) + ' * (100% - 8px))';
      li.title = a.dataset.beat || '';
      ticksEl.appendChild(li);
      ticks.push({ el: li, t: t });
    });
  }

  function peakProgress() {
    var r = peakAct.getBoundingClientRect();
    var travel = r.height - innerHeight;
    return travel > 1 ? clamp01(-r.top / travel) : (r.top < 0 ? 1 : 0);
  }

  var lastK = -1;
  function frame() {
    var max = Math.max(1, root.scrollHeight - innerHeight);
    var pg = clamp01(scrollY / max);
    root.style.setProperty('--pg', pg.toFixed(4));
    for (var i = 0; i < ticks.length; i++) ticks[i].el.classList.toggle('is-on', pg + 0.002 >= ticks[i].t);

    var cr = closeAct.getBoundingClientRect();
    var k = reduce ? (cr.top < innerHeight * 0.5 ? 1 : 0)
                   : smooth((innerHeight * 0.82 - cr.top) / (innerHeight * 0.68));
    if (Math.abs(k - lastK) > 0.0005) { root.style.setProperty('--k', k.toFixed(4)); lastK = k; }

    var pr = peakAct.getBoundingClientRect();
    if (pr.bottom > -50 && pr.top < innerHeight + 50) peakFrame(peakProgress());

    if (mcta) {
      var on = small.matches && scrollY > hero.offsetHeight * 0.6 && cr.top > innerHeight * 0.9;
      mcta.classList.toggle('is-on', on);
      mcta.tabIndex = on ? 0 : -1;
    }
    requestAnimationFrame(frame);
  }

  /* --------------------------------------------- profundidade do herói -- */
  if (!reduce) {
    var hx = 0, hy = 0, tx = 0, ty = 0, heroOn = false;
    hero.addEventListener('pointermove', function (ev) {
      if (!fine.matches) return;
      tx = (ev.clientX / innerWidth - 0.5) * 2;
      ty = (ev.clientY / innerHeight - 0.5) * 2;
      if (!heroOn) { heroOn = true; requestAnimationFrame(tick); }
    });
    hero.addEventListener('pointerleave', function () { tx = 0; ty = 0; });
    var tick = function () {
      hx += (tx - hx) * 0.08; hy += (ty - hy) * 0.08;
      hero.style.setProperty('--hx', hx.toFixed(3));
      hero.style.setProperty('--hy', hy.toFixed(3));
      if (Math.abs(tx - hx) + Math.abs(ty - hy) > 0.002) requestAnimationFrame(tick);
      else heroOn = false;
    };
  }

  function relayout() { geo = null; measure(); layoutTicks(); }
  addEventListener('resize', function () { clearTimeout(relayout.t); relayout.t = setTimeout(relayout, 120); });
  small.addEventListener('change', relayout);
  (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(function () {
    requestAnimationFrame(function () { relayout(); });
  });
  addEventListener('load', relayout);
  layoutTicks();
  requestAnimationFrame(frame);
})();
