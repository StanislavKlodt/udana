const tabs = document.getElementById('tabs');
window.workShell.onState(state => {
  tabs.replaceChildren();
  for (const tab of state.tabs) {
    const row = document.createElement('div');
    row.className = 'tab' + (tab.id === state.active ? ' selected' : '');
    const label = document.createElement('button');
    label.className = 'label'; label.textContent = tab.loading ? 'Загрузка…' : tab.title;
    label.setAttribute('role','tab'); label.setAttribute('aria-selected',String(tab.id===state.active));
    label.title = tab.title; label.onclick = () => window.workShell.action('select',tab.id);
    const close = document.createElement('button');close.textContent = '×';close.className='close';
    close.title='Закрыть вкладку';close.setAttribute('aria-label','Закрыть вкладку '+tab.title);
    close.onclick=()=>window.workShell.action('close',tab.id);row.append(label,close);tabs.append(row);
  }
  document.getElementById('error').hidden = !state.error;
});
document.getElementById('add').onclick=()=>window.workShell.action('new');
document.getElementById('menu').onclick=()=>window.workShell.action('menu');
document.getElementById('retry').onclick=()=>window.workShell.action('reload');
