/* ============================================
   Main · Render, Language, Modal, Interactions
   ============================================ */

(function () {
  'use strict';

  const html = document.documentElement;
  const STORAGE_KEY = 'mym-lang';

  function getLang() {
    return html.getAttribute('data-lang') || 'zh';
  }

  function setLang(lang) {
    html.setAttribute('data-lang', lang);
    html.setAttribute('lang', lang === 'zh' ? 'zh-CN' : 'en');
    try { localStorage.setItem(STORAGE_KEY, lang); } catch (e) {}
    applyI18n();
    renderProducts();
    updateLangToggleDisplay();
    // Re-render product detail page if currently visible
    if (productView && productView.style.display !== 'none') handleHash();
  }

  function updateLangToggleDisplay() {
    const lang = getLang();
    document.querySelectorAll('[data-lang-zh]').forEach(el => {
      el.style.display = lang === 'zh' ? '' : 'none';
    });
    document.querySelectorAll('[data-lang-en]').forEach(el => {
      el.style.display = lang === 'en' ? '' : 'none';
    });
  }

  function t(key) {
    const lang = getLang();
    return (I18N[lang] && I18N[lang][key]) || key;
  }

  function applyI18n() {
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      const val = t(key);
      if (val) {
        if (el.tagName === 'TITLE') {
          document.title = val;
        } else if (el.hasAttribute('content')) {
          el.setAttribute('content', val);
        } else {
          el.innerHTML = val;
        }
      }
    });
  }

  /* ---- Card Rendering ---- */

  const SECTION_TAGS = {
    banking:      { zh: '银行服务', en: 'Banking' },
    brokerage:    { zh: '跨境证券', en: 'Brokerage' },
    products:     { zh: '投资产品', en: 'Investment' },
    architecture: { zh: '财富架构', en: 'Architecture' }
  };

  function createCard(key, product) {
    const lang = getLang();
    const data = product[lang];
    const card = document.createElement('div');
    card.className = 'card';
    card.setAttribute('data-product', key);

    const bulletsHtml = data.bullets
      .map(b => `<li>${b}</li>`)
      .join('');

    const metaHtml = data.threshold
      ? `<div class="card-meta warn">${data.threshold}</div>`
      : (data.min ? `<div class="card-meta">${data.min}</div>` : '');

    const iconHtml = `<div class="card-icon">${product.emoji}</div>`;
    const tagText = data.tag || product.tag;
    const tagHtml = tagText ? `<span class="card-tag">${tagText}</span>` : '';

    card.innerHTML = `
      <div class="card-top-row">
        ${iconHtml}
        ${tagHtml}
      </div>
      <h3 class="card-title">${data.title}</h3>
      <p class="card-hook">${data.hook}</p>
      <ul class="card-bullets">${bulletsHtml}</ul>
      ${metaHtml}
      <div class="card-action">
        <span class="card-btn">${data.ctaLabel} →</span>
      </div>
    `;

    card.addEventListener('click', () => openModal(key));
    return card;
  }

  function renderProducts() {
    const sections = {
      banking: document.getElementById('grid-banking'),
      brokerage: document.getElementById('grid-brokerage'),
      products: document.getElementById('grid-products'),
      architecture: document.getElementById('grid-architecture')
    };

    Object.values(sections).forEach(el => { if (el) el.innerHTML = ''; });

    Object.keys(PRODUCTS).forEach(key => {
      const product = PRODUCTS[key];
      const target = sections[product.section];
      if (target) target.appendChild(createCard(key, product));
    });

    // re-observe newly rendered cards
    observeReveal();
  }

  /* ---- Modal ---- */

  const modal = document.getElementById('modal');
  const modalBody = document.getElementById('modalBody');
  const modalClose = document.getElementById('modalClose');
  const modalBackdrop = modal.querySelector('.modal-backdrop');

  function openModal(key) {
    const product = PRODUCTS[key];
    const lang = getLang();
    const data = product[lang];

    const bulletsHtml = data.bullets
      .map(b => `<li>${b}</li>`)
      .join('');

    // Meta grid
    const metaParts = [];
    if (data.audience) metaParts.push({ label: t('modal.audienceLabel'), value: data.audience });
    if (data.min) metaParts.push({ label: t('modal.minInvestLabel'), value: data.min });
    if (data.cost) metaParts.push({ label: t('modal.costLabel'), value: data.cost });
    if (data.coupon) metaParts.push({ label: t('modal.couponLabel'), value: data.coupon });
    if (data.channel) metaParts.push({ label: t('modal.channelLabel'), value: data.channel });
    if (data.tracks) metaParts.push({ label: t('modal.tracksLabel'), value: data.tracks });
    if (data.scope) metaParts.push({ label: t('modal.scopeLabel'), value: data.scope });

    const metaHtml = metaParts.length
      ? `<div class="modal-meta-grid">${metaParts.map(m => `
          <div class="modal-meta-item">
            <div class="modal-meta-label">${m.label}</div>
            <div class="modal-meta-value">${m.value}</div>
          </div>`).join('')}</div>`
      : '';

    const formattedDetail = data.detail
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .split('\n\n')
      .map(p => `<p>${p.trim()}</p>`)
      .join('');

    const ctaHtml = data.ctaType === 'link'
      ? `<a href="${data.ctaUrl}" target="_blank" rel="noopener" class="btn btn-primary">${data.ctaLabel} →</a>`
      : `<a href="#contact" class="btn btn-primary" data-close-modal>${data.ctaLabel} →</a>`;

    const thresholdHtml = data.threshold
      ? `<div class="modal-disclaimer">${data.threshold}</div>`
      : '';

    const disclaimerHtml = data.disclaimer
      ? `<div class="modal-disclaimer">${data.disclaimer}</div>`
      : '';

    const tagText = data.tag || product.tag;
    const tagHtml = tagText ? `<div class="modal-tag">${tagText}</div>` : '';
    const modalTopHtml = `<div class="modal-icon">${product.emoji}</div>`;

    modalBody.innerHTML = `
      <div class="modal-head">
        ${modalTopHtml}
        ${tagHtml}
        <h2 class="modal-title">${data.title}</h2>
        <div class="modal-subtitle">${data.subtitle}</div>
      </div>

      <div class="modal-hook">${data.hook}</div>

      <div class="modal-section">
        <div class="modal-section-label">${t('modal.keyPointsLabel')}</div>
        <ul class="modal-bullets">${bulletsHtml}</ul>
      </div>

      ${metaHtml}

      <div class="modal-section">
        <div class="modal-section-label">${t('modal.detailLabel')}</div>
        <div class="modal-section-content">${formattedDetail}</div>
      </div>

      ${thresholdHtml}
      ${disclaimerHtml}

      <div class="modal-cta">
        ${ctaHtml}
      </div>
    `;

    // Close-modal links
    modalBody.querySelectorAll('[data-close-modal]').forEach(el => {
      el.addEventListener('click', closeModal);
    });

    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    history.replaceState(null, '', '#' + key);
  }

  function closeModal() {
    modal.classList.remove('active');
    document.body.style.overflow = '';
    history.replaceState(null, '', window.location.pathname);
  }

  modalClose.addEventListener('click', closeModal);
  modalBackdrop.addEventListener('click', closeModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('active')) closeModal();
  });

  /* ---- Product Detail Page (Hash Routing) ---- */

  const productView = document.getElementById('product-view');
  const mainPageSections = [
    document.querySelector('.hero'),
    document.getElementById('services'),
    document.querySelector('.institutions'),
    document.querySelector('.contact')
  ];

  function showProductView(key) {
    const product = PRODUCTS[key];
    if (!product) { showHomepage(); return; }

    const lang = getLang();
    const data = product[lang];

    const topHtml = `<div class="product-view-icon">${product.emoji}</div>`;

    const bulletsHtml = data.bullets.map(b => `<li>${b}</li>`).join('');

    const metaParts = [];
    if (data.audience) metaParts.push({ label: t('modal.audienceLabel'), value: data.audience });
    if (data.min)      metaParts.push({ label: t('modal.minInvestLabel'), value: data.min });
    if (data.cost)     metaParts.push({ label: t('modal.costLabel'), value: data.cost });
    if (data.coupon)   metaParts.push({ label: t('modal.couponLabel'), value: data.coupon });
    if (data.channel)  metaParts.push({ label: t('modal.channelLabel'), value: data.channel });
    if (data.tracks)   metaParts.push({ label: t('modal.tracksLabel'), value: data.tracks });
    if (data.scope)    metaParts.push({ label: t('modal.scopeLabel'), value: data.scope });

    const metaHtml = metaParts.length
      ? `<div class="product-view-meta">${metaParts.map(m => `
          <div class="product-view-meta-item">
            <div class="pv-meta-label">${m.label}</div>
            <div class="pv-meta-value">${m.value}</div>
          </div>`).join('')}</div>`
      : '';

    const detailHtml = data.detail
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .split('\n\n')
      .map(p => `<p>${p.trim()}</p>`)
      .join('');

    const ctaHtml = data.ctaType === 'link'
      ? `<a href="${data.ctaUrl}" target="_blank" rel="noopener" class="btn btn-primary">${data.ctaLabel} →</a>`
      : `<a href="${window.location.pathname}#contact" class="btn btn-primary" id="pvCtaContact">${data.ctaLabel} →</a>`;

    const disclaimerHtml = (data.threshold || data.disclaimer)
      ? `<div class="product-view-disclaimer">${data.threshold || data.disclaimer}</div>`
      : '';

    const tagText = data.tag || product.tag;
    const tagHtml = tagText ? `<div class="product-view-tag">${tagText}</div>` : '';

    productView.innerHTML = `
      <div class="product-view-inner">
        <a href="#" class="product-view-back" id="pvBack">${t('pv.back')}</a>

        <div class="product-view-head">
          ${topHtml}
          ${tagHtml}
          <h1 class="product-view-title">${data.title}</h1>
          <div class="product-view-subtitle">${data.subtitle || ''}</div>
        </div>

        <div class="product-view-hook">${data.hook}</div>

        <div class="product-view-section">
          <div class="product-view-section-label">${t('modal.keyPointsLabel')}</div>
          <ul class="product-view-bullets">${bulletsHtml}</ul>
        </div>

        ${metaHtml}

        <div class="product-view-section">
          <div class="product-view-section-label">${t('modal.detailLabel')}</div>
          <div class="product-view-detail">${detailHtml}</div>
        </div>

        ${disclaimerHtml}

        <div class="product-view-cta">${ctaHtml}</div>
      </div>
    `;

    document.getElementById('pvBack').addEventListener('click', (e) => {
      e.preventDefault();
      history.pushState(null, '', window.location.pathname);
      showHomepage();
    });

    // Contact CTA: go to homepage then scroll to contact
    const pvCtaContact = document.getElementById('pvCtaContact');
    if (pvCtaContact) {
      pvCtaContact.addEventListener('click', (e) => {
        e.preventDefault();
        history.pushState(null, '', window.location.pathname);
        showHomepage();
        setTimeout(() => {
          const contactEl = document.querySelector('.contact');
          if (contactEl) {
            const top = contactEl.getBoundingClientRect().top + window.pageYOffset - 70;
            window.scrollTo({ top, behavior: 'smooth' });
          }
        }, 80);
      });
    }

    mainPageSections.forEach(el => { if (el) el.style.display = 'none'; });
    productView.style.display = 'block';
    document.body.style.overflow = '';
    window.scrollTo(0, 0);
    document.title = data.title + ' · 马一喵';
  }

  function showHomepage() {
    mainPageSections.forEach(el => { if (el) el.style.display = ''; });
    productView.style.display = 'none';
    document.title = t('meta.title');
  }

  function handleHash() {
    const hash = window.location.hash.slice(1);
    if (hash && PRODUCTS[hash]) {
      showProductView(hash);
    } else {
      showHomepage();
    }
  }

  window.addEventListener('hashchange', handleHash);

  /* ---- Language Toggle ---- */

  document.getElementById('langToggle').addEventListener('click', () => {
    setLang(getLang() === 'zh' ? 'en' : 'zh');
  });

  /* ---- Copy buttons ---- */

  document.querySelectorAll('.contact-copy').forEach(btn => {
    btn.addEventListener('click', async () => {
      const text = btn.getAttribute('data-copy');
      try {
        await navigator.clipboard.writeText(text);
      } catch (e) {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      const original = btn.innerHTML;
      btn.innerHTML = t('contact.copied') + ' ✓';
      btn.classList.add('copied');
      setTimeout(() => {
        btn.innerHTML = original;
        btn.classList.remove('copied');
      }, 1800);
    });
  });

  /* ---- Smooth scroll w/ nav offset ---- */

  document.querySelectorAll('a[href^="#"]').forEach(a => {
    a.addEventListener('click', (e) => {
      const href = a.getAttribute('href');
      if (href === '#' || href === '#top') return;
      const target = document.querySelector(href);
      if (target) {
        e.preventDefault();
        // If product view is active, restore homepage first then scroll
        if (productView && productView.style.display !== 'none') {
          history.pushState(null, '', window.location.pathname);
          showHomepage();
          setTimeout(() => {
            const top = target.getBoundingClientRect().top + window.pageYOffset - 70;
            window.scrollTo({ top, behavior: 'smooth' });
          }, 80);
        } else {
          const top = target.getBoundingClientRect().top + window.pageYOffset - 70;
          window.scrollTo({ top, behavior: 'smooth' });
        }
      }
    });
  });

  /* ---- Reveal on scroll ---- */

  let observer;
  function observeReveal() {
    if (!('IntersectionObserver' in window)) {
      document.querySelectorAll('.reveal').forEach(el => el.classList.add('visible'));
      return;
    }
    if (!observer) {
      observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('visible');
            observer.unobserve(entry.target);
          }
        });
      }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });
    }
    document.querySelectorAll('.card, .inst-item, .section-head, .contact-card').forEach(el => {
      if (!el.classList.contains('reveal')) {
        el.classList.add('reveal');
        observer.observe(el);
      }
    });
  }

  /* ---- Init ---- */

  function init() {
    let initLang = 'zh';
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'zh' || saved === 'en') initLang = saved;
    } catch (e) {}
    setLang(initLang);
    updateLangToggleDisplay();
    handleHash();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
