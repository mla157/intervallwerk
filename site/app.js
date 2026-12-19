/* Intervallwerk landing page — tiny, dependency-free enhancements. */
(function () {
  'use strict';

  /* ---------- Scroll reveal ---------- */
  var revealEls = Array.prototype.slice.call(document.querySelectorAll('.reveal'));
  if ('IntersectionObserver' in window) {
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.06 }
    );
    revealEls.forEach(function (el) {
      observer.observe(el);
    });
  } else {
    revealEls.forEach(function (el) {
      el.classList.add('in');
    });
  }

  /* ---------- Header shadow on scroll ---------- */
  var header = document.querySelector('.site-header');
  if (header) {
    var onScroll = function () {
      header.classList.toggle('is-scrolled', window.scrollY > 8);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /* ---------- Bilingual DE / EN toggle ---------- */
  var META = {
    de: {
      title: 'Intervallwerk — Dein Training. In Gang gebracht.',
      description:
        'Intervallwerk ist ein kostenloser, selbstgehosteter, erholungsbewusster KI-Ausdauercoach für Intervals.icu: 16-Wochen-Pläne, wetterangepasste Einheiten und manuelle Freigabe vor jeder Kalender-Änderung.',
      locale: 'de_DE'
    },
    en: {
      title: 'Intervallwerk — Your intervals, in gear.',
      description:
        'Intervallwerk is a free, self-hosted, recovery-aware AI endurance coach for Intervals.icu: 16-week plans, weather-smart adjustments and manual approval before anything reaches your calendar.',
      locale: 'en_US'
    }
  };

  var textEls = Array.prototype.slice.call(document.querySelectorAll('[data-en]'));
  textEls.forEach(function (el) {
    el.setAttribute('data-de-text', el.textContent);
  });

  var attrEls = [];
  [
    ['data-en-alt', 'alt', 'enAlt'],
    ['data-en-aria', 'aria-label', 'enAria'],
    ['data-en-title', 'title', 'enTitle']
  ].forEach(function (def) {
    Array.prototype.forEach.call(document.querySelectorAll('[' + def[0] + ']'), function (el) {
      attrEls.push({
        el: el,
        attr: def[1],
        de: el.getAttribute(def[1]) || '',
        en: el.getAttribute(def[0]) || ''
      });
    });
  });

  function setMeta(attrName, key, content) {
    var el = document.querySelector('meta[' + attrName + '="' + key + '"]');
    if (el) el.setAttribute('content', content);
  }

  var langButtons = Array.prototype.slice.call(document.querySelectorAll('.lang-btn'));

  function setLang(lang, persist) {
    if (lang !== 'en' && lang !== 'de') lang = 'de';

    document.documentElement.lang = lang;

    textEls.forEach(function (el) {
      el.textContent = lang === 'en' ? el.getAttribute('data-en') : el.getAttribute('data-de-text');
    });

    attrEls.forEach(function (item) {
      item.el.setAttribute(item.attr, lang === 'en' ? item.en : item.de);
    });

    var meta = META[lang];
    document.title = meta.title;
    setMeta('name', 'description', meta.description);
    setMeta('property', 'og:title', meta.title);
    setMeta('property', 'og:description', meta.description);
    setMeta('property', 'og:locale', meta.locale);

    langButtons.forEach(function (btn) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-lang') === lang ? 'true' : 'false');
    });

    if (persist) {
      try {
        window.localStorage.setItem('iw-lang', lang);
      } catch (e) {
        /* Private mode or storage disabled: the toggle still works for this page view. */
      }
    }
  }

  function initialLang() {
    try {
      var fromUrl = new URLSearchParams(window.location.search).get('lang');
      if (fromUrl === 'en' || fromUrl === 'de') return fromUrl;
    } catch (e) {
      /* ignore */
    }
    try {
      var stored = window.localStorage.getItem('iw-lang');
      if (stored === 'en' || stored === 'de') return stored;
    } catch (e) {
      /* ignore */
    }
    return 'de';
  }

  langButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      setLang(btn.getAttribute('data-lang'), true);
    });
  });

  setLang(initialLang(), false);
})();
