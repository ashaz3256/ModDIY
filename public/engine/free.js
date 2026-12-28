// Gives back the memory a model holds. The pictures come from the model file as ImageBitmaps, which stay in the page's own
// memory until they are closed, so they are closed as well. Only for a model that will not be shown again.
export function freeModel(root) {
  const shapes = new Set(), looks = new Set(), pictures = new Set();
  root.traverse(o => {
    if (o.geometry) shapes.add(o.geometry);
    if (o.skeleton && o.skeleton.dispose) o.skeleton.dispose();
    for (const m of [].concat(o.material || [])) {
      // the finish the car came with is kept beside each material ("Stock" goes back to it), with its own picture
      for (const holder of [m, m.userData && m.userData.factory, m.userData && m.userData.was]) if (holder) for (const v of Object.values(holder)) if (v && v.isTexture) pictures.add(v);
      looks.add(m);
    }
  });
  shapes.forEach(g => g.dispose()); looks.forEach(m => m.dispose());
  pictures.forEach(t => { t.dispose(); if (t.image && typeof t.image.close === 'function') t.image.close(); });
  return { shapes: shapes.size, looks: looks.size, pictures: pictures.size };
}
