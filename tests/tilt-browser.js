// 瀏覽器端整合測試(devtools evaluate_script):模擬真人橫放握持的感測資料,檢查遊戲中的傾斜操控。
async () => {
  const R = Math.PI / 180;
  const angle = screen.orientation ? screen.orientation.angle : (window.orientation || 0);
  // 由螢幕座標的姿勢(後仰 lean、方向盤 roll)算出瀏覽器會回報的 beta/gamma
  const pose = (lean, roll) => {
    const l = lean * R; const r = roll * R;
    const sx = -Math.sin(r) * Math.cos(l); const sy = Math.cos(r) * Math.cos(l); const sz = Math.sin(l);
    const a = angle * R;
    // 螢幕 → 手機座標(screenAngles 的反轉)
    const x = sx * Math.cos(a) + sy * Math.sin(a); const y = -sx * Math.sin(a) + sy * Math.cos(a);
    let b = Math.asin(y); let g = Math.atan2(-x, sz);
    if (g >= Math.PI / 2 || g < -Math.PI / 2) { b = Math.PI - b; g = g >= 0 ? g - Math.PI : g + Math.PI; if (b >= Math.PI) b -= 2 * Math.PI; }
    return { beta: b / R, gamma: g / R };
  };
  const send = (lean, roll) => { const p = pose(lean, roll); window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: p.beta, gamma: p.gamma })); };
  const g = window.__game;
  let cur = [35, 0];
  const timer = setInterval(() => send(...cur), 30);
  document.getElementById('btnStart').click();
  document.querySelector('#select [data-ctrl="tilt"]').click();
  await new Promise((r) => setTimeout(r, 1300));
  const ctrlOk = document.querySelector('#select [data-ctrl="tilt"]').getAttribute('aria-checked') === 'true';
  clearInterval(timer);
  g.start('f16v'); g.setInvincible(true);
  const res = { angle, ctrlOk };
  const step = (lean, roll, secs) => {
    let maxX = 0; let maxY = 0;
    for (let t = 0; t < secs; t += 1 / 30) {
      send(typeof lean === 'function' ? lean(t) : lean, typeof roll === 'function' ? roll(t) : roll);
      g.sim(1 / 30, 1 / 30);
      maxX = Math.max(maxX, Math.abs(g.input.x)); maxY = Math.max(maxY, Math.abs(g.input.y));
    }
    return { x: +g.input.x.toFixed(2), y: +g.input.y.toFixed(2), maxX: +maxX.toFixed(2), maxY: +maxY.toFixed(2) };
  };
  step(35, 0, 0.5); g.input.recenter();
  res.jitter = step((t) => 35 + 3 * Math.sin(t * 9), (t) => 3 * Math.sin(t * 13), 3);
  const yaw0 = g.G.player.yaw;
  res.turnRight = step(35, 18, 2); res.yawChange = +(g.G.player.yaw - yaw0).toFixed(2);
  res.climb = step(55, 0, 1.5);
  step(3, 0, 0.5); g.input.recenter();
  res.nearVertical = step((t) => 3 * Math.sin(t * 6), 0, 3);
  res.gaugeVisible = !document.getElementById('tiltGauge').classList.contains('hidden');
  g.G.player.yaw = 0; step(3, 22, 0.6); g.render();
  return res;
}
