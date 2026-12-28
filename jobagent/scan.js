// Lists the questions of the application form in this frame. Every control gets a
// data-ja number, by which the agent finds it again.
() => {
  const clean = t => (t || '').replace(/\s+/g, ' ').trim();
  const text = e => clean(e && (e.innerText || e.textContent));
  const shown = e => {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
  };
  const CONTROL = 'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=image]):not([type=reset]), textarea, select';
  const own = e => {
    const ids = (e.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
    const named = clean(ids.map(i => text(document.getElementById(i))).join(' '));
    if (named) return named;
    if (e.id) {
      const l = document.querySelector(`label[for="${CSS.escape(e.id)}"]`);
      if (l && text(l)) return text(l);
    }
    const wrap = e.closest('label');
    if (wrap && text(wrap)) return text(wrap);
    return clean(e.getAttribute('aria-label'));
  };
  // Climb to the nearest heading that belongs to these controls and to no others.
  const around = group => {
    let box = group[0].parentElement;
    while (box && !group.every(e => box.contains(e))) box = box.parentElement;
    for (let i = 0; box && i < 6; i++, box = box.parentElement) {
      if ([...box.querySelectorAll(CONTROL)].some(e => !group.includes(e) && shown(e))) return '';
      const named = clean(box.getAttribute('aria-label')) ||
        clean((box.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).map(id => text(document.getElementById(id))).join(' '));
      if (named && ['radiogroup', 'group'].includes(box.getAttribute('role'))) return named;
      for (const l of box.querySelectorAll('legend, .application-label .text, .application-label, label, [class*="label" i], [class*="question-title" i]')) {
        if (group.some(e => l.contains(e) || (e.id && l.getAttribute('for') === e.id && group.length > 1) || (e.closest('label') === l))) continue;
        if (text(l)) return text(l);
      }
    }
    return '';
  };
  const star = t => /[*✱]\s*$|\(required\)/i.test(t);
  let n = 0;
  document.querySelectorAll('[data-ja]').forEach(e => e.removeAttribute('data-ja'));
  const mark = e => { e.setAttribute('data-ja', ++n); return n; };
  const out = [], done = new Set();

  for (const e of document.querySelectorAll(CONTROL)) {
    if (done.has(e) || e.disabled) continue;
    const type = e.tagName === 'SELECT' ? 'select' : e.tagName === 'TEXTAREA' ? 'textarea' : e.type;
    const need = e.required || e.getAttribute('aria-required') === 'true';

    if (type === 'radio' || type === 'checkbox') {
      const scope = e.form || document;
      let group = e.name ? [...scope.querySelectorAll(`input[type=${type}]`)].filter(x => x.name === e.name) : [e];
      if (type === 'checkbox' && group.length === 1) {
        const set = e.closest('fieldset, [role=group]');
        if (set) {
          const all = [...set.querySelectorAll(CONTROL)];
          if (all.length > 1 && all.every(x => x.type === 'checkbox')) group = all;
        }
      }
      group.forEach(x => done.add(x));
      const visible = group.filter(x => shown(x) || (x.id && document.querySelector(`label[for="${CSS.escape(x.id)}"]`) && shown(document.querySelector(`label[for="${CSS.escape(x.id)}"]`))) || (x.closest('label') && shown(x.closest('label'))));
      if (!visible.length) continue;
      const options = group.map(x => own(x) || clean(x.value));
      const title = group.length > 1 ? around(group) : own(e) || around(group);
      const box = e.closest('fieldset, [role=radiogroup], [role=group]');
      out.push({
        ids: group.map(mark), type: group.length > 1 ? type + 's' : type, label: title || options[0], options,
        required: group.some(x => x.required || x.getAttribute('aria-required') === 'true') || star(title) ||
          !!(box && box.getAttribute('aria-required') === 'true'),
        filled: group.some(x => x.checked), key: e.name || e.id,
      });
      continue;
    }

    if (type === 'file') {
      const near = clean(own(e) + ' ' + around([e]));
      out.push({ ids: [mark(e)], type, label: near, key: clean(e.name + ' ' + e.id), accept: e.accept,
        options: [], required: need || star(near), filled: e.files.length > 0 });
      continue;
    }
    if (!shown(e)) continue;
    const combo = e.getAttribute('role') === 'combobox' || e.getAttribute('aria-autocomplete') === 'list';
    const label = own(e) || around([e]) || clean(e.placeholder) || clean(e.name);
    let filled = !!clean(e.value);
    if (combo && !filled) {
      // react-select shows the choice beside an empty input.
      const box = e.closest('[class*="control" i]');
      filled = !!(box && box.querySelector('[class*="single-value" i], [class*="singleValue" i], [class*="multi-value" i], [class*="multiValue" i]'));
    }
    out.push({
      ids: [mark(e)], type: combo ? 'combo' : type, label, key: e.name || e.id,
      options: type === 'select' ? [...e.options].filter(o => o.value !== '' && !o.disabled).map(o => clean(o.text)) : [],
      required: need || star(label) || star(around([e])), filled,
      invalid: e.getAttribute('aria-invalid') === 'true',
    });
  }

  // Yes/No questions drawn as two buttons, as on Ashby.
  for (const yes of document.querySelectorAll('button')) {
    if (text(yes) !== 'Yes' || !shown(yes) || !yes.parentElement) continue;
    const no = [...yes.parentElement.querySelectorAll('button')].find(b => text(b) === 'No');
    if (!no) continue;
    const near = around([yes, no]);
    if (!near) continue;
    const on = b => b.getAttribute('aria-pressed') === 'true' || /active|selected/i.test(b.className);
    // A hidden checkbox that belongs to the buttons would otherwise be asked twice.
    const inner = [...yes.parentElement.querySelectorAll('[data-ja]')].map(x => +x.getAttribute('data-ja'));
    for (let i = out.length - 1; i >= 0; i--) if (out[i].ids.some(id => inner.includes(id))) out.splice(i, 1);
    out.push({ ids: [mark(yes), mark(no)], type: 'buttons', label: near, key: '', options: ['Yes', 'No'],
      required: star(near), filled: on(yes) || on(no) });
  }
  return out;
}
