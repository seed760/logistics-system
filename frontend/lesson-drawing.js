(() => {
  'use strict';
  const {neural} = window.MODEL_LESSON;
  const blue = '#215ed2', purple = '#7043b9', green = '#007c68', red = '#be4435';
  const ink = '#182c45', grey = '#52687f', line = '#ccd9e8', white = '#fff';
  const num = (n, p = 2) => n.toFixed(p);
  const map = (array, render) => array.map(render).join('');
  const repeat = (n, render) => Array.from({length: n}, (_, i) => render(i)).join('');

  // Draw in a fixed coordinate system so that a step change never moves the controls.
  const text = (x, y, s, size = 19, fill = ink, weight = 500, anchor = 'middle') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" dy=".35em" font-size="${size}" font-weight="${weight}" fill="${fill}">${s}</text>`;
  const box = (x, y, w, h, fill, stroke = 'none', r = 6) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" stroke="${stroke}" stroke-width="1.5" fill="${fill}"/>`;
  const dot = (x, y, r, fill, stroke = 'none') =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
  const path = (d, stroke = line, width = 2, cls = '') =>
    `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round" class="${cls}" ${cls === 'draw' ? 'pathLength="1"' : ''}/>`;
  const animate = (html, delay = 0, cls = 'enter') => `<g class="${cls}" style="animation-delay:${delay}s">${html}</g>`;
  const heading = (label, right) => text(17, 25, label, 21, ink, 700, 'start') + text(583, 25, right, 17, grey, 500, 'end');
  const foot = (label, color) => text(300, 394, label, 20, color, 650);
  const label = (x, y, w, s, color, active = false) => box(x - w / 2, y - 20, w, 40, active ? color : white, color) +
    text(x, y, s, 18, active ? white : color, 650);

  function arrow(x1, y1, x2, y2, color, pulse = false, width = 3) {
    const a = Math.atan2(y2 - y1, x2 - x1);
    const d = `M${x1} ${y1}L${x2 - 10 * Math.cos(a)} ${y2 - 10 * Math.sin(a)}`;
    return path(d, color, width) + (pulse ? path(d, white, width - 1, 'signal') : '') +
      `<path transform="translate(${x2} ${y2}) rotate(${a * 180 / Math.PI})" d="M0 0L-13 7V-7Z" fill="${color}"/>`;
  }

  function trainNetwork(update) {
    const batch = neural.first;
    const color = update ? green : purple;
    const layers = ['历史', '记忆', '融合', '预测', '误差'];
    const sizes = [4, 5, 4, 3, 1];
    const cx = i => 64 + 118 * i, cy = (i, j) => 182 + (j - (sizes[i]-1)/2) * 35;
    const lines = repeat(4, i => repeat(sizes[i], j => repeat(sizes[i+1], k => {
      const a = `${cx(i)} ${cy(i,j)}`, b = `${cx(i+1)} ${cy(i+1,k)}`;
      const d = update ? `M${b}L${a}` : `M${a}L${b}`;
      return path(d, '#d3ddec', 1.5) + (k === j % sizes[i+1] && (!update || i > 0) ?
        animate(path(d, color, 3.5, 'draw'), (update ? 3-i : i)*.42, '') : '');
    })));
    const neurons = map(layers, (name, i) => text(cx(i), 71, name, 19, ink, 650) +
      repeat(sizes[i], j => dot(cx(i),cy(i,j),12,white,i === 4 ? red : purple) +
        animate(dot(cx(i),cy(i,j),7, update && i > 0 && i < 4 ? green : i === 4 ? red : purple),
          (update ? 4-i : i)*.42 + j*.04)));
    return heading(update ? '反向传播 · 更新参数' : '向前计算 · 得到误差', '网络结构示意') + lines + neurons +
      (update ? arrow(536, 295, 182, 295, color, true, 6) : arrow(64, 295, 536, 295, color, true, 6)) +
      text(300, 335, update ? '从误差倒着算，调节模型内部参数' : '根据输入计算预测，再与训练答案比较', 19, grey) +
      animate(foot(update ? `同一批误差  ${num(batch.before)} → ${num(batch.after)} 箱` : `第一批平均误差  ${num(batch.before)} 箱`, color), 1.9);
  }

  window.lessonDrawing = {blue, purple, green, red, ink, grey, line, white, num, map, repeat,
    text, box, dot, path, animate, heading, foot, label, arrow, trainNetwork};
})();
