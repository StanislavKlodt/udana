// Compatibility for published workspace versions that still use a native prompt.
module.exports = function installSectionRename() {
  const installed = Symbol.for('udana.desktop.section-rename');
  if (document[installed]) return;
  document[installed] = true;

  let submitting = false;
  document.addEventListener('click', event => {
    if (submitting || !(event.target instanceof Element)) return;
    const trigger = event.target.closest('button.section-rename:not([aria-haspopup="dialog"])');
    const row = trigger?.closest('.task-table tr.section-row');
    const currentName = row?.querySelector('strong')?.textContent;
    if (!currentName) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', 'Переименовать раздел');
    Object.assign(dialog.style, {
      margin: 'auto', width: 'min(420px, calc(100vw - 32px))', padding: '24px',
      color: '#f5f5f5', background: '#262626', border: '1px solid #525252',
      borderRadius: '10px', boxShadow: '0 16px 56px #0009',
    });
    dialog.innerHTML = `
      <form style="display:grid;gap:16px">
        <label style="font-size:16px;font-weight:600" for="udana-section-name">Переименовать раздел</label>
        <input id="udana-section-name" aria-label="Название раздела" maxlength="300" required
          style="width:100%;padding:8px 10px;border:1px solid #666;border-radius:5px;background:#191919;color:inherit">
        <div style="display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="outline-button">Отмена</button>
          <button type="submit" class="primary">Сохранить</button>
        </div>
      </form>`;
    const form = dialog.querySelector('form');
    const input = dialog.querySelector('input');
    input.value = currentName;
    dialog.querySelector('button[type=button]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (trigger.isConnected) trigger.focus();
    }, { once: true });
    form.addEventListener('submit', submit => {
      submit.preventDefault();
      const name = input.value.trim();
      if (!name) {
        input.setCustomValidity('Введите название раздела.');
        input.reportValidity();
        return;
      }
      dialog.close();
      if (name === currentName || !trigger.isConnected || row.querySelector('strong')?.textContent !== currentName) return;

      // Let the original click handler resolve the section ID and send its normal command.
      const previousPrompt = window.prompt;
      submitting = true;
      window.prompt = (message, initialValue) => message === 'Название раздела' && initialValue === currentName
        ? name : previousPrompt.call(window, message, initialValue);
      try {
        trigger.click();
      } finally {
        window.prompt = previousPrompt;
        submitting = false;
      }
    });
    input.addEventListener('input', () => input.setCustomValidity(''));
    document.body.append(dialog);
    dialog.showModal();
    input.select();
  }, true);
};
