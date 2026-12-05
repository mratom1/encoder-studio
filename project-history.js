/* Recent saved projects: stored by the main process; no arbitrary file access. */
async function drawRecentProjects(parent, note, redraw) {
  const wrap = el('section', 'recent-projects');
  wrap.append(el('h3', '', 'Recent projects'));
  parent.append(wrap);
  try {
    const items = await api.recentProjects();
    if (!wrap.isConnected) return;
    if (!items.length) {
      wrap.append(el('p', 'help', 'Saved or opened projects will appear here.'));
      return;
    }
    for (const item of items) {
      const row = el('div', 'prod-row recent-row'),
        info = el('div', 'recent-info');
      info.append(
        el('strong', '', base(item.path)),
        el('p', 'help', item.path),
        el('small', '', new Date(item.at).toLocaleString()),
      );
      row.append(info);
      button(row, 'Open', async () => {
        if (busy) return;
        try {
          const project = await api.openRecent(item.path);
          if (project) {
            await loadProject(project);
            $('productionDialog')?.close();
          }
        } catch (e) {
          note.textContent = e.message;
        }
      });
      button(row, 'Remove', async () => {
        try {
          await api.removeRecent(item.path);
          redraw();
        } catch (e) {
          note.textContent = e.message;
        }
      });
      wrap.append(row);
    }
  } catch (e) {
    note.textContent = 'Recent projects: ' + e.message;
  }
}
