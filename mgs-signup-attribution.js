/* Shared signup attribution helpers.
 * Stashes Ads UTMs + click IDs + signup email for enhanced conversion on
 * vow-thanks / act-one-thanks, and bridges sessionStorage into MailerLite
 * form hidden fields (Ad Platform + utm_campaign) on 9NV2sK and 4ig4wX.
 * Newsletter owns ML field definitions + 1b automation; Web only fills values.
 * Do NOT fire Ads conversions here — Pod Signup Confirmed may fire on vow-thanks
 * OR act-one-thanks (session-deduped via mgs_pod_signup_confirmed).
 */
(function () {
  var ATTR_KEY = 'mgs_google_attribution';
  var AD_PLATFORM_NAME = 'fields[ad_platform]';
  var UTM_CAMPAIGN_NAME = 'fields[utm_campaign]';

  function readAttribution() {
    try {
      var existing = JSON.parse(sessionStorage.getItem(ATTR_KEY)) || {};
      if (!existing || typeof existing !== 'object') return {};
      return existing;
    } catch (error) {
      return {};
    }
  }

  function stashFromUrl() {
    try {
      var params = new URLSearchParams(window.location.search);
      var keys = [
        'utm_source',
        'utm_medium',
        'utm_campaign',
        'gclid',
        'gbraid',
        'wbraid',
        'fbclid'
      ];
      var existing = readAttribution();
      var changed = false;
      keys.forEach(function (key) {
        var value = params.get(key);
        if (value) {
          existing[key] = value;
          changed = true;
        }
      });
      // Merge only: never overwrite existing keys with empty/missing URL values.
      if (changed) {
        existing.recordedAt = Date.now();
        sessionStorage.setItem(ATTR_KEY, JSON.stringify(existing));
      }
    } catch (error) {}
  }

  /** Ads lander standards → ML Ad Platform values. Empty = no copy by 1b.
   *  "curios" is allowlisted so /join?utm_source=curios fills fields[ad_platform]
   *  the same way facebook/instagram/youtube/google already do. Other sources
   *  are unchanged. join-curios.html also forces this value via data-ad-platform
   *  (see forcedAdPlatform) even when utm_source is missing. */
  function adPlatformFromAttribution(attr) {
    var source = String((attr && attr.utm_source) || '').toLowerCase().trim();
    if (
      source === 'facebook' ||
      source === 'instagram' ||
      source === 'youtube' ||
      source === 'google' ||
      source === 'curios'
    ) {
      return source;
    }
    if (attr && attr.fbclid) return 'facebook';
    return '';
  }

  function findNamedField(form, name) {
    return (
      form.querySelector('input[name="' + name + '"]') ||
      form.querySelector('textarea[name="' + name + '"]') ||
      form.querySelector('select[name="' + name + '"]')
    );
  }

  var CONTROL_SELECTOR = 'input, select, textarea, button';

  /** True only if el wraps exactly one form control (this field) and nothing
   * a visitor needs: never the email input or a submit button. */
  function wrapsOnlyField(el, field) {
    if (!el || !el.querySelectorAll) return false;
    var controls = el.querySelectorAll(CONTROL_SELECTOR);
    if (controls.length !== 1 || controls[0] !== field) return false;
    if (el.querySelector('input[type="email"], [type="submit"]')) return false;
    return true;
  }

  /** Highest ancestor (below the form) that still contains ONLY this field. */
  function soloWrapper(field, form) {
    var best = null;
    var node = field.parentElement;
    while (node && node !== form && form.contains(node)) {
      if (!wrapsOnlyField(node, field)) break;
      best = node;
      node = node.parentElement;
    }
    return best;
  }

  function hideOffscreen(field) {
    field.style.position = 'absolute';
    field.style.left = '-9999px';
    field.style.height = '1px';
    field.style.width = '1px';
    field.style.overflow = 'hidden';
  }

  /** Prefer native ML fields; hide them on landers. Inject only if missing. */
  function setAttributionField(form, name, value) {
    if (!form) return;
    var field = findNamedField(form, name);
    if (!field) {
      if (value == null || value === '') return;
      field = document.createElement('input');
      field.type = 'hidden';
      field.name = name;
      form.appendChild(field);
    } else if (field.type !== 'hidden') {
      // Native embed may render these as visible text — fill + hide UI, keep type.
      // Only ever hide a wrapper that contains THIS field alone; if the markup
      // nests other fields (email, submit) in the same wrapper, hide just the input.
      field.setAttribute('aria-hidden', 'true');
      field.tabIndex = -1;
      var group = field.closest(
        '.ml-field-group, .ml-form-fieldRow, .ml-form-fieldWrapper, .form-group'
      );
      if (!(group && form.contains(group) && wrapsOnlyField(group, field))) {
        group = soloWrapper(field, form);
      }
      if (group) {
        group.style.display = 'none';
        group.setAttribute('aria-hidden', 'true');
      } else {
        hideOffscreen(field);
      }
    }
    if (value != null && value !== '') {
      field.value = String(value);
    }
  }


  /** Optional page or embed override. join-curios.html sets
   *  data-ad-platform="curios" so Curios signups are tagged even with no
   *  utm_source. Other pages omit the attribute and keep existing behavior.
   *  Newsletter can swap the value, or later a field name, without a new form. */
  function forcedAdPlatform(form) {
    var value = '';
    if (form && form.closest) {
      var holder = form.closest('[data-ad-platform]');
      if (holder) value = holder.getAttribute('data-ad-platform') || '';
    }
    if (!value && document.body) {
      value = document.body.getAttribute('data-ad-platform') || '';
    }
    return String(value).toLowerCase().trim();
  }

  function applyAttributionToForm(form) {
    if (!form || !form.querySelector) return;
    // MailerLite embedded forms (and any form that already has these fields).
    var looksLikeMl =
      form.querySelector('input[name="ml-submit"]') ||
      findNamedField(form, AD_PLATFORM_NAME) ||
      findNamedField(form, UTM_CAMPAIGN_NAME) ||
      (form.closest && form.closest('.ml-embedded, .ml-form-embedContainer'));
    if (!looksLikeMl) return;

    var attr = readAttribution();
    // Page/embed override wins when present (join-curios.html sets data-ad-platform="curios").
    var platform = forcedAdPlatform(form) || adPlatformFromAttribution(attr);
    var campaign = attr.utm_campaign ? String(attr.utm_campaign) : '';
    // Always hide native Ad Platform / utm_campaign controls on landers,
    // even when values are empty (organic).
    setAttributionField(form, AD_PLATFORM_NAME, platform);
    setAttributionField(form, UTM_CAMPAIGN_NAME, campaign);
  }

  function applyToAllMlForms() {
    try {
      var forms = document.querySelectorAll(
        'form.ml-block-form, .ml-embedded form, .ml-form-embedContainer form, form'
      );
      for (var i = 0; i < forms.length; i++) {
        applyAttributionToForm(forms[i]);
      }
    } catch (error) {}
  }

  /* Fallback: if the MailerLite embed hasn't shown a visible email field after
   * a few seconds (ML script blocked/failed, or hidden by anything), show a
   * plain link to the MailerLite-hosted copy of that form. Removed again if
   * the embed shows up later. Covers the Pod form (9NV2sK) and the
   * Audiobook Interest form (4ig4wX). */
  var HOSTED_FORM_URLS = {
    '9NV2sK': 'https://dashboard.mailerlite.com/forms/2151427/180902664009155935/share',
    '4ig4wX': 'https://dashboard.mailerlite.com/forms/2151427/204984503705273394/share'
  };
  var FALLBACK_CLASS = 'mgs-ml-fallback';

  function isShown(el) {
    if (!el) return false;
    if (typeof el.checkVisibility === 'function' && !el.checkVisibility()) {
      return false;
    }
    var rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function embedLooksUsable(container) {
    var email = container.querySelector(
      'input[type="email"], input[name="fields[email]"]'
    );
    var submit = container.querySelector('button[type="submit"], input[type="submit"]');
    return isShown(email) && isShown(submit);
  }

  function checkEmbedsOrFallback() {
    try {
      var containers = document.querySelectorAll(
        '.ml-embedded[data-form="9NV2sK"], .ml-embedded[data-form="4ig4wX"]'
      );
      for (var i = 0; i < containers.length; i++) {
        var container = containers[i];
        var next = container.nextElementSibling;
        var existing =
          next && next.classList && next.classList.contains(FALLBACK_CLASS) ? next : null;
        if (embedLooksUsable(container)) {
          if (existing) existing.parentNode.removeChild(existing);
          continue;
        }
        if (existing) continue;
        var slug = container.getAttribute('data-form');
        var hosted = HOSTED_FORM_URLS[slug];
        if (!hosted) continue;
        var box = document.createElement('p');
        box.className = FALLBACK_CLASS;
        box.style.cssText =
          'margin:1rem auto;text-align:center;line-height:1.5;font-size:1rem;';
        var link = document.createElement('a');
        link.href = hosted;
        link.rel = 'noopener';
        link.textContent = 'Tap here to join the Pod';
        link.style.cssText =
          'display:inline-block;padding:0.85rem 1.4rem;border-radius:10px;' +
          'background:#e8b04b;color:#090909;font-weight:800;text-decoration:none;' +
          'letter-spacing:0.04em;';
        var note = document.createElement('span');
        note.textContent = 'Signup form not showing? ';
        note.style.cssText = 'display:block;margin-bottom:0.6rem;color:#aeb4bf;';
        box.appendChild(note);
        box.appendChild(link);
        container.parentNode.insertBefore(box, container.nextSibling);
      }
    } catch (error) {}
  }

  stashFromUrl();
  setTimeout(checkEmbedsOrFallback, 8000);

  document.addEventListener(
    'submit',
    function (event) {
      try {
        var form = event.target;
        if (!form || !form.querySelector) return;
        var emailInput = form.querySelector('input[type="email"]');
        var email =
          emailInput &&
          emailInput.value &&
          emailInput.value.trim().toLowerCase();
        if (email) sessionStorage.setItem('mgs_signup_email', email);
        applyAttributionToForm(form);
      } catch (error) {}
    },
    true
  );

  // ML embeds inject forms async — fill when they appear, and once after load.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyToAllMlForms);
  } else {
    applyToAllMlForms();
  }
  window.addEventListener('load', function () {
    applyToAllMlForms();
    setTimeout(applyToAllMlForms, 500);
    setTimeout(applyToAllMlForms, 1500);
    setTimeout(checkEmbedsOrFallback, 6000);
    setTimeout(checkEmbedsOrFallback, 12000);
  });
  try {
    var observer = new MutationObserver(function () {
      applyToAllMlForms();
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  } catch (error) {}
})();
