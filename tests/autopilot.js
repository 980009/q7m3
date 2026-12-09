// 在瀏覽器 console 或 devtools 執行:自動駕駛打完整局,回傳結果。用法:await runAutopilot('f16v')
async (id = 'f16v', maxSecs = 400) => {
  const g = window.__game;
  g.start(id);
  const inp = g.input;
  const keys = inp.keys;
  const log = [];
  let lastWave = -2;
  for (let t = 0; t < maxSecs && g.state === 'play'; t += 1 / 30) {
    const G = g.G; const p = G.player;
    keys.clear();
    if (p && p.alive && G.enemies.length) {
      let best = null; let bd = Infinity;
      for (const e of G.enemies) { const d = e.pos.distanceTo(p.pos); if (d < bd) { bd = d; best = e; } }
      const dx = best.pos.x - p.pos.x, dy = best.pos.y - p.pos.y, dz = best.pos.z - p.pos.z;
      let ey = Math.atan2(dx, dz) - p.yaw; while (ey > Math.PI) ey -= 2 * Math.PI; while (ey < -Math.PI) ey += 2 * Math.PI;
      const ep = Math.asin(dy / bd) - p.pitch;
      if (ey > 0.03) keys.add('ArrowLeft'); else if (ey < -0.03) keys.add('ArrowRight');
      if (ep > 0.03) keys.add('ArrowUp'); else if (ep < -0.03) keys.add('ArrowDown');
      // 和真人一樣會看前方地形:前面是山就先拉起
      let clr = Infinity;
      for (let k = 1; k <= 4; k++) { const tt = k * 0.6; const x = p.pos.x + p.fwd.x * p.speed * tt, z = p.pos.z + p.fwd.z * p.speed * tt; clr = Math.min(clr, p.pos.y + p.fwd.y * p.speed * tt - g.terrainHeight(x, z)); }
      if (clr < 150) { keys.delete('ArrowDown'); keys.add('ArrowUp'); }
      if (Math.abs(ey) < 0.12 && Math.abs(ep) < 0.12 && bd < 1100) keys.add('Space');
      if (bd > 1500) keys.add('ShiftLeft');
      if (G.lock.locked) inp.missileQueued = true;
    }
    g.sim(1 / 30, 1 / 30);
    if (G.wave !== lastWave) { lastWave = G.wave; log.push(`t=${t.toFixed(0)} wave=${G.wave} hp=${p ? p.hp : '-'}`); }
  }
  keys.clear();
  const G = g.G;
  return { state: g.state, result: G.result, time: Math.round(G.time), kills: G.kills, hp: G.player && G.player.hp, log };
}
