window.RenderLab = (() => {
  // 立即应用已保存的主题，避免闪烁
  const savedTheme = localStorage.getItem('render-lab-theme') || 'dark';
  document.documentElement.dataset.theme = savedTheme;

  function getTheme() {
    const isLight = document.documentElement.dataset.theme === 'light';
    return isLight
      ? {
          isLight: true,
          bg: '#f8fafc',
          grid: 'rgba(15, 23, 42, 0.06)',
          axis: 'rgba(15, 23, 42, 0.22)',
          ink: '#0f172a',
          muted: '#475569',
          cyan: '#0284c7',
          coral: '#e11d48',
          emerald: '#059669',
          violet: '#7c3aed',
          amber: '#d97706'
        }
      : {
          isLight: false,
          bg: '#0c1220',
          grid: 'rgba(148, 163, 184, 0.08)',
          axis: 'rgba(148, 163, 184, 0.24)',
          ink: '#e8eef8',
          muted: '#94a3b8',
          cyan: '#38bdf8',
          coral: '#fb7185',
          emerald: '#34d399',
          violet: '#a78bfa',
          amber: '#fbbf24'
        };
  }

  function setupHiDPI(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const rect = canvas.getBoundingClientRect();
    const cssW = rect.width || canvas.width || 620;
    const cssH = rect.height || canvas.height || 500;
    const w = Math.round(cssW * dpr);
    const h = Math.round(cssH * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, width: cssW, height: cssH };
  }

  function drawGrid(ctx, width, height, origin, scale) {
    const t = getTheme();
    ctx.save();
    ctx.fillStyle = t.bg;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = t.grid;
    ctx.lineWidth = 1;
    for (let x = ((origin.x % scale) + scale) % scale; x < width; x += scale) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = ((origin.y % scale) + scale) % scale; y < height; y += scale) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    ctx.strokeStyle = t.axis;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, origin.y);
    ctx.lineTo(width, origin.y);
    ctx.moveTo(origin.x, 0);
    ctx.lineTo(origin.x, height);
    ctx.stroke();
    ctx.restore();
  }

  function drawArrow(ctx, from, to, color, { lineWidth = 2.4, dashed = false, head = 9, glow = false } = {}) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    if (glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
    }
    if (dashed) ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();

    if (len > head + 2) {
      ctx.setLineDash([]);
      const angle = Math.atan2(dy, dx);
      ctx.beginPath();
      ctx.moveTo(to.x, to.y);
      ctx.lineTo(to.x - head * Math.cos(angle - Math.PI / 6), to.y - head * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(to.x - head * Math.cos(angle + Math.PI / 6), to.y - head * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawRightAngle(ctx, vertex, dir1, dir2, size = 10, color = '#34d399') {
    const l1 = Math.hypot(dir1.x, dir1.y);
    const l2 = Math.hypot(dir2.x, dir2.y);
    if (l1 < 1e-3 || l2 < 1e-3) return;
    const u1 = { x: (dir1.x / l1) * size, y: (dir1.y / l1) * size };
    const u2 = { x: (dir2.x / l2) * size, y: (dir2.y / l2) * size };
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(vertex.x + u1.x, vertex.y + u1.y);
    ctx.lineTo(vertex.x + u1.x + u2.x, vertex.y + u1.y + u2.y);
    ctx.lineTo(vertex.x + u2.x, vertex.y + u2.y);
    ctx.stroke();
    ctx.restore();
  }

  function drawHandle(ctx, pt, color, label, { hovered = false, active = false } = {}) {
    const t = getTheme();
    ctx.save();
    if (hovered || active) {
      ctx.fillStyle = color;
      ctx.globalAlpha = active ? 0.28 : 0.16;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = t.bg;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (label) {
      ctx.fillStyle = t.ink;
      ctx.font = '600 12px "JetBrains Mono", Consolas, monospace';
      ctx.fillText(label, pt.x + 11, pt.y - 8);
    }
    ctx.restore();
  }

  function bindDragHandles(canvas, getHandles, onMove, onStateChange) {
    let activeId = null;
    let hoveredId = null;

    function getPos(e) {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    function findHit(pos) {
      let best = null;
      let bestDist = 22;
      for (const h of getHandles()) {
        const d = Math.hypot(pos.x - h.x, pos.y - h.y);
        if (d < bestDist) {
          bestDist = d;
          best = h.id;
        }
      }
      return best;
    }

    canvas.addEventListener('pointerdown', (e) => {
      const hit = findHit(getPos(e));
      if (hit) {
        activeId = hit;
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = 'grabbing';
        onStateChange?.({ activeId, hoveredId });
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      const pos = getPos(e);
      if (activeId) {
        onMove(activeId, pos);
        return;
      }
      const hit = findHit(pos);
      if (hit !== hoveredId) {
        hoveredId = hit;
        canvas.style.cursor = hoveredId ? 'grab' : 'default';
        onStateChange?.({ activeId, hoveredId });
      }
    });

    const end = () => {
      if (!activeId) return;
      activeId = null;
      canvas.style.cursor = hoveredId ? 'grab' : 'default';
      onStateChange?.({ activeId, hoveredId });
    };

    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  function renderSceneGizmo(ctx, width, rotX, rotY, isOrtho = false) {
    const cx = width - 52;
    const cy = 52;
    const arm = 26;

    const rotVec = (v) => {
      const cyA = Math.cos(rotY), syA = Math.sin(rotY);
      const x1 = v.x * cyA - v.z * syA;
      const z1 = v.x * syA + v.z * cyA;
      const cxA = Math.cos(rotX), sxA = Math.sin(rotX);
      const y2 = v.y * cxA - z1 * sxA;
      const z2 = v.y * sxA + z1 * cxA;
      return { x: x1, y: y2, z: z2 };
    };

    const dirs = [
      { id: '+x', v: { x: 1, y: 0, z: 0 }, color: '#fb7185', label: 'x', target: { rotY: -Math.PI / 2, rotX: 0 } },
      { id: '-x', v: { x: -1, y: 0, z: 0 }, color: '#64748b', label: '', target: { rotY: Math.PI / 2, rotX: 0 } },
      { id: '+y', v: { x: 0, y: 1, z: 0 }, color: '#34d399', label: 'y', target: { rotY: 0, rotX: Math.PI / 2 - 0.01 } },
      { id: '-y', v: { x: 0, y: -1, z: 0 }, color: '#64748b', label: '', target: { rotY: 0, rotX: -Math.PI / 2 + 0.01 } },
      { id: '+z', v: { x: 0, y: 0, z: 1 }, color: '#38bdf8', label: 'z', target: { rotY: Math.PI, rotX: 0 } },
      { id: '-z', v: { x: 0, y: 0, z: -1 }, color: '#64748b', label: '', target: { rotY: 0, rotX: 0 } }
    ]
      .map((d) => {
        const r = rotVec(d.v);
        return { ...d, r, sx: cx + r.x * arm, sy: cy - r.y * arm };
      })
      .sort((a, b) => b.r.z - a.r.z);

    ctx.save();
    // 中心小方块背景
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const hits = [];
    // 先画背面的轴，再画中心，再画正面的轴
    const drawArm = (item) => {
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(item.sx, item.sy);
      ctx.stroke();

      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.arc(item.sx, item.sy, 6.2, 0, Math.PI * 2);
      ctx.fill();

      if (item.label) {
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 10px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.label, item.sx, item.sy);
      }
      hits.push({ id: item.id, x: item.sx, y: item.sy, r: 10, target: item.target });
    };

    dirs.filter((d) => d.r.z >= 0).forEach(drawArm);

    // 中心立方体图标
    ctx.fillStyle = '#94a3b8';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.2;
    ctx.fillRect(cx - 6, cy - 6, 12, 12);
    ctx.strokeRect(cx - 6, cy - 6, 12, 12);
    hits.push({ id: 'toggle-ortho', x: cx, y: cy, r: 10, target: { rotY: -0.62, rotX: 0.34 } });

    dirs.filter((d) => d.r.z < 0).forEach(drawArm);

    // 底部 Persp / Iso 切换文字
    ctx.fillStyle = isOrtho ? '#38bdf8' : '#94a3b8';
    ctx.font = '600 11px "JetBrains Mono", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(isOrtho ? 'Iso' : 'Persp', cx, cy + 50);
    hits.push({ id: 'toggle-ortho', x: cx, y: cy + 50, r: 18, target: { rotY: -0.62, rotX: 0.34 } });
    ctx.restore();

    return hits;
  }

  // 绑定顶栏静态主题切换按钮 & 左侧目录滚动高亮
  document.addEventListener('DOMContentLoaded', () => {
    let btn = document.querySelector('.top nav .theme-btn');
    if (!btn) {
      const nav = document.querySelector('.top nav');
      if (nav) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'theme-btn';
        nav.appendChild(btn);
      }
    }
    if (btn) {
      btn.addEventListener('click', () => {
        const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
        document.documentElement.dataset.theme = next;
        localStorage.setItem('render-lab-theme', next);
        window.dispatchEvent(new Event('themechange'));
      });
    }

    const links = Array.from(document.querySelectorAll('.side-toc a[href^="#"]'));
    if (!links.length) return;
    const targets = links
      .map((a) => ({ a, el: document.querySelector(a.getAttribute('href')) }))
      .filter((item) => item.el);

    function updateActive() {
      let current = targets[0];
      for (const item of targets) {
        if (item.el.getBoundingClientRect().top <= 140) current = item;
      }
      links.forEach((l) => l.classList.remove('active'));
      current?.a.classList.add('active');
    }

    window.addEventListener('scroll', updateActive, { passive: true });
    updateActive();
  });

  return { getTheme, setupHiDPI, drawGrid, drawArrow, drawRightAngle, drawHandle, bindDragHandles, renderSceneGizmo };
})();
