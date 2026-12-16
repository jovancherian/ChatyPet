(function (root, factory) {
  const exported = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.PetRenderer = exported;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  class PetCanvasRenderer {
    constructor(canvas, stateMachine, deps = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.stateMachine = stateMachine;
      this.palette = deps.palette || globalThis.PetPalette.PALETTE;
      this.sprites = deps.sprites || globalThis.PetSprites;
      this.pixelScale = deps.pixelScale || 3;
      this.dpr = 1;
      this.rafId = null;

      this.logicalW = this.sprites.GRID_W * this.pixelScale; // 108
      this.logicalH = (this.sprites.GRID_H + 5) * this.pixelScale; // 135 (space for float + shadow)
      this._resize();
    }

    _resize() {
      this.dpr = Math.max(1, Math.min(3, globalThis.devicePixelRatio || 1));
      this.canvas.width = Math.round(this.logicalW * this.dpr);
      this.canvas.height = Math.round(this.logicalH * this.dpr);
      this.canvas.style.width = `${this.logicalW}px`;
      this.canvas.style.height = `${this.logicalH}px`;
    }

    start() {
      if (this.rafId !== null) return;
      const tick = () => {
        this.renderFrame(Date.now());
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    stop() {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    renderFrame(now = Date.now()) {
      const snap = this.stateMachine.step(now);
      const ctx = this.ctx;
      const s = this.pixelScale;

      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, this.logicalW, this.logicalH);

      // Ground shadow (scales softly as pet floats)
      const shadowW = 16 * s * snap.shadowScale;
      const shadowH = 3.2 * s * snap.shadowScale;
      const shadowX = this.logicalW / 2;
      const shadowY = (this.sprites.GRID_H + 2.5) * s;

      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.ellipse(shadowX, shadowY, shadowW / 2, shadowH / 2, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
      ctx.beginPath();
      ctx.ellipse(shadowX, shadowY, shadowW * 0.34, shadowH * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();

      // Compose sprite grid and render each pixel cleanly
      const matrix = this.sprites.composeSprite({
        state: snap.state,
        frame: snap.frame,
        isBlinking: snap.isBlinking,
        headOffsetY: 0,
        facing: snap.facing
      });

      const bodyYOffset = snap.headOffsetY * s;
      for (let y = 0; y < matrix.length; y++) {
        const row = matrix[y];
        for (let x = 0; x < row.length; x++) {
          const ch = row[x];
          if (ch === '.') continue;
          const color = this.palette[ch];
          if (!color) continue;
          ctx.fillStyle = color;
          ctx.fillRect(x * s, y * s + bodyYOffset, s, s);
        }
      }

      ctx.restore();
      return snap;
    }
  }

  return { PetCanvasRenderer };
});
