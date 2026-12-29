(() => {
  const tools = document.querySelector('.tools');
  const sheet = tools.closest('.sheet');
  const status = tools.querySelector('[role=status]');
  const save = tools.querySelector('#save');
  const preview = tools.querySelector('#preview');
  const fields = new Map();
  let version = Number(tools.dataset.version);
  let saving = false;
  const value = input => input.value.trim().replace(/[\r\n]+/g, ' ');
  const changes = () => Object.fromEntries([...fields]
    .filter(([, input]) => value(input) !== input.defaultValue)
    .map(([key, input]) => [key, value(input)]));
  const dirty = () => Object.keys(changes()).length > 0;
  function refresh(message) {
    const changed = dirty();
    save.disabled = saving || !changed;
    status.textContent = saving ? 'Saving…' : message || (changed ? 'Unsaved changes' : 'Private draft');
  }
  function resize(input) {
    input.style.height = 'auto';
    input.style.height = (input.scrollHeight + 2) + 'px';
  }
  function field(parent, key, label, shared = false) {
    let caption = parent.querySelector(':scope > figcaption');
    if (!caption) caption = parent.appendChild(document.createElement('figcaption'));
    const input = document.createElement('textarea');
    input.className = 'caption-input';
    input.rows = 1;
    input.maxLength = 4000;
    input.setAttribute('aria-label', label);
    input.placeholder = shared ? '+ Add shared caption' : '+ Add caption';
    input.defaultValue = caption.textContent;
    caption.replaceChildren(document.createElement('em'));
    const render = () => {
      caption.firstChild.textContent = value(input);
      caption.hidden = !value(input);
    };
    render();
    input.addEventListener('input', () => {
      render();
      resize(input);
      refresh();
    });
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        input.blur();
      }
    });
    fields.set(key, input);
    parent.append(input);
    resize(input);
  }
  for (const row of sheet.querySelectorAll('.photo-row')) {
    const photos = row.querySelectorAll('.photo');
    const first = photos[0].querySelector('img').getAttribute('src');
    for (const photo of photos) {
      const img = photo.querySelector('img');
      const label = 'Caption for ' + img.alt;
      if (photos.length === 1 && !photo.querySelector('figcaption')) {
        field(row, 'row:' + first, label);
      } else {
        field(photo, img.getAttribute('src'), label);
      }
    }
    if (photos.length > 1) field(row, 'row:' + first, 'Shared caption for ' + photos[0].querySelector('img').alt, true);
  }
  function resizeAll() {
    if (!sheet.classList.contains('previewing')) fields.forEach(resize);
  }
  document.fonts.ready.then(resizeAll);
  window.addEventListener('resize', resizeAll);
  preview.addEventListener('click', () => {
    const reader = sheet.querySelector('.reader');
    const top = reader.getBoundingClientRect().top;
    const anchor = [...reader.querySelectorAll('.photo-row')].find(row => row.getBoundingClientRect().bottom > top);
    const before = anchor?.getBoundingClientRect().top;
    const hide = sheet.classList.toggle('previewing');
    preview.textContent = hide ? 'Edit captions' : 'Preview';
    resizeAll();
    if (anchor) reader.scrollTop += anchor.getBoundingClientRect().top - before;
  });
  async function submit() {
    if (saving || !dirty()) return;
    const sent = changes();
    saving = true;
    refresh();
    let message;
    try {
      const result = await fetch('save', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version, changes: sent }),
      });
      if (result.status === 409) message = 'Draft changed. Copy edits before reloading.';
      else if (!result.ok) message = 'Save failed. Try again.';
      else {
        const data = await result.json();
        version = data.version;
        for (const [key, saved] of Object.entries(sent)) fields.get(key).defaultValue = saved;
        if (!dirty()) message = data.synced ? 'Draft saved' : 'Draft saved. Local copy unchanged.';
      }
    } catch { message = 'Editor offline. Retry save.'; }
    saving = false;
    refresh(message);
  }
  save.addEventListener('click', submit);
  window.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      submit();
    }
  });
  window.addEventListener('beforeunload', e => {
    if (saving || dirty()) { e.preventDefault(); e.returnValue = true; }
  });
})();
