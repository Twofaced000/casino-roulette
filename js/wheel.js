/**
 * HTML5 Canvas Casino Roulette Wheel Renderer & Physics Animator
 */
(function (root) {
  'use strict';

  const TAU = Math.PI * 2;

  class RouletteWheel {
    constructor(canvas, options) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.variant = (options && options.variant) || 'european';
      this.sound = (options && options.sound) || null;
      this.sequence = root.RouletteEngine.getWheelSequence(this.variant);

      this.wheelAngle = -Math.PI / 2;
      this.ballAngle = -Math.PI / 2;
      this.ballRadiusRatio = 0.86;
      this.ballVisible = false;
      this.winningIndex = -1;
      this.isSpinning = false;
      this.idleRaf = null;
      this.spinRaf = null;
      this.lastTickPocket = -1;

      this._resize();
      this.startIdleRotation();
    }

    _resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = this.canvas.getBoundingClientRect();
      const size = Math.max(260, Math.min(rect.width || 380, 440));
      this.canvas.width = Math.round(size * dpr);
      this.canvas.height = Math.round(size * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.size = size;
      this.cx = size / 2;
      this.cy = size / 2;
      this.radius = size * 0.47;
    }

    resize() {
      this._resize();
      this.draw();
    }

    setVariant(variant) {
      this.variant = variant === 'american' ? 'american' : 'european';
      this.sequence = root.RouletteEngine.getWheelSequence(this.variant);
      this.winningIndex = -1;
      this.ballVisible = false;
      this.draw();
    }

    startIdleRotation() {
      if (this.idleRaf) cancelAnimationFrame(this.idleRaf);
      const step = () => {
        if (!this.isSpinning) {
          this.wheelAngle = (this.wheelAngle + 0.0022) % TAU;
          if (this.ballVisible && this.winningIndex >= 0) {
            const slice = TAU / this.sequence.length;
            this.ballAngle = this.wheelAngle + (this.winningIndex + 0.5) * slice;
          }
          this.draw();
        }
        this.idleRaf = requestAnimationFrame(step);
      };
      this.idleRaf = requestAnimationFrame(step);
    }

    /**
     * Animate wheel and ball landing cleanly into targetIndex.
     * Returns a Promise that resolves when animation finishes.
     */
    spinTo(targetIndex, durationMs) {
      return new Promise((resolve) => {
        if (this.spinRaf) cancelAnimationFrame(this.spinRaf);
        this.isSpinning = true;
        this.winningIndex = -1;
        this.ballVisible = true;
        this.lastTickPocket = -1;

        const duration = durationMs || 4800;
        const startTime = performance.now();
        const slice = TAU / this.sequence.length;

        const startWheelAngle = this.wheelAngle;
        const wheelTurns = 3.2 + Math.random() * 1.1;
        const targetWheelAngle = startWheelAngle + wheelTurns * TAU;

        // Exact angle of the center of the winning pocket at the end of the spin
        const finalPocketAngle = targetWheelAngle + (targetIndex + 0.5) * slice;

        // Ball spins counter-clockwise (decreasing angle) 6-8 full turns before landing
        const startBallAngle = this.ballAngle;
        const ballTurns = 7 + Math.floor(Math.random() * 2);
        // Compute targetBallAngle < startBallAngle that is congruent to finalPocketAngle mod TAU
        let delta = ((finalPocketAngle - startBallAngle) % TAU + TAU) % TAU;
        const targetBallAngle = startBallAngle - (ballTurns * TAU) + delta - TAU;

        const outerTrack = 0.875;
        const pocketTrack = 0.625;
        let dropSoundPlayed = false;

        const easeOutQuart = (t) => 1 - Math.pow(1 - t, 4);
        const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

        const animate = (now) => {
          const elapsed = now - startTime;
          const t = Math.min(1, elapsed / duration);

          // Wheel decelerates smoothly clockwise
          const wEase = easeOutCubic(t);
          this.wheelAngle = startWheelAngle + (targetWheelAngle - startWheelAngle) * wEase;

          // Ball decelerates counter-clockwise, then settles into pocket
          const bEase = easeOutQuart(t);
          let currentBallAngle = startBallAngle + (targetBallAngle - startBallAngle) * bEase;

          // Ball drops from outer track into pocket track between t=0.62 and t=0.86
          if (t < 0.62) {
            this.ballRadiusRatio = outerTrack;
          } else if (t < 0.88) {
            if (!dropSoundPlayed) {
              dropSoundPlayed = true;
              if (this.sound) this.sound.playBallDrop();
            }
            const dropT = (t - 0.62) / 0.26;
            // Damped bounce as ball falls into pocket
            const bounce = Math.abs(Math.sin(dropT * Math.PI * 2.5)) * (1 - dropT) * 0.065;
            this.ballRadiusRatio = outerTrack - (outerTrack - pocketTrack) * easeOutCubic(dropT) + bounce;
          } else {
            // Micro-settle wobble inside the pocket
            const settleT = (t - 0.88) / 0.12;
            const wobble = Math.sin(settleT * Math.PI * 3) * (1 - settleT) * 0.015;
            this.ballRadiusRatio = pocketTrack + Math.abs(wobble);
            const livePocketAngle = this.wheelAngle + (targetIndex + 0.5) * slice;
            currentBallAngle = currentBallAngle * (1 - settleT) + livePocketAngle * settleT + wobble;
          }

          this.ballAngle = currentBallAngle;

          // Tick sound as ball passes pockets
          if (this.sound && t < 0.84) {
            const relAngle = (((this.ballAngle - this.wheelAngle) % TAU) + TAU) % TAU;
            const pocketIdx = Math.floor(relAngle / slice);
            if (pocketIdx !== this.lastTickPocket) {
              this.lastTickPocket = pocketIdx;
              if (t < 0.45 ? pocketIdx % 2 === 0 : true) {
                this.sound.playTick(1 - t * 0.6);
              }
            }
          }

          this.draw();

          if (t < 1) {
            this.spinRaf = requestAnimationFrame(animate);
          } else {
            this.isSpinning = false;
            this.winningIndex = targetIndex;
            this.ballRadiusRatio = pocketTrack;
            this.ballAngle = this.wheelAngle + (targetIndex + 0.5) * slice;
            this.draw();
            resolve();
          }
        };

        this.spinRaf = requestAnimationFrame(animate);
      });
    }

    draw() {
      const ctx = this.ctx;
      const { cx, cy, radius } = this;
      const count = this.sequence.length;
      const slice = TAU / count;

      ctx.clearRect(0, 0, this.size, this.size);

      // 1. Outer Mahogany Wood Rim
      ctx.save();
      const rimGrad = ctx.createRadialGradient(cx, cy, radius * 0.82, cx, cy, radius * 1.03);
      rimGrad.addColorStop(0, '#3a1c10');
      rimGrad.addColorStop(0.45, '#5c2c16');
      rimGrad.addColorStop(0.75, '#7a3b1e');
      rimGrad.addColorStop(0.92, '#3b180b');
      rimGrad.addColorStop(1, '#1a0a04');

      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.02, 0, TAU);
      ctx.fillStyle = rimGrad;
      ctx.fill();

      // Outer gold trim ring
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.01, 0, TAU);
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Ball track recessed ring
      const trackGrad = ctx.createRadialGradient(cx, cy, radius * 0.78, cx, cy, radius * 0.91);
      trackGrad.addColorStop(0, '#1e0e08');
      trackGrad.addColorStop(0.5, '#3b1c0e');
      trackGrad.addColorStop(1, '#1c0c06');
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 0.905, 0, TAU);
      ctx.fillStyle = trackGrad;
      ctx.fill();

      // 8 Gold Diamond Deflectors on the track
      for (let i = 0; i < 8; i++) {
        const ang = (i * TAU) / 8;
        const dx = cx + Math.cos(ang) * radius * 0.84;
        const dy = cy + Math.sin(ang) * radius * 0.84;
        ctx.save();
        ctx.translate(dx, dy);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(0, -4.5);
        ctx.lineTo(3, 0);
        ctx.lineTo(0, 4.5);
        ctx.lineTo(-3, 0);
        ctx.closePath();
        ctx.fillStyle = '#e5c158';
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // 2. Rotating Rotor (Numbers + Colored Pockets)
      const outerPocketR = radius * 0.785;
      const numberBandInnerR = radius * 0.675;
      const pocketInnerR = radius * 0.55;

      for (let i = 0; i < count; i++) {
        const startA = this.wheelAngle + i * slice;
        const endA = startA + slice;
        const num = this.sequence[i];
        const color = root.RouletteEngine.getNumberColor(num);

        let fill = '#15161b';
        if (color === 'red') fill = '#b81d24';
        else if (color === 'green') fill = '#0c8040';

        // Full pocket wedge
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, outerPocketR, startA, endA);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();

        // Winning pocket highlight overlay
        if (i === this.winningIndex && !this.isSpinning) {
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, outerPocketR, startA, endA);
          ctx.closePath();
          ctx.fillStyle = 'rgba(255, 223, 100, 0.38)';
          ctx.fill();
          ctx.strokeStyle = '#ffe57f';
          ctx.lineWidth = 2.2;
          ctx.stroke();
        }

        // Gold pocket fret divider
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(startA) * pocketInnerR, cy + Math.sin(startA) * pocketInnerR);
        ctx.lineTo(cx + Math.cos(startA) * outerPocketR, cy + Math.sin(startA) * outerPocketR);
        ctx.strokeStyle = 'rgba(218, 181, 84, 0.85)';
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // Radial number text
        const midA = startA + slice / 2;
        const textR = (outerPocketR + numberBandInnerR) / 2;
        ctx.save();
        ctx.translate(cx + Math.cos(midA) * textR, cy + Math.sin(midA) * textR);
        ctx.rotate(midA + Math.PI / 2);
        ctx.fillStyle = '#f8f4e3';
        ctx.font = `700 ${Math.max(9, Math.round(radius * 0.064))}px "Segoe UI", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(num, 0, 0);
        ctx.restore();
      }

      // Metallic separator rings
      [outerPocketR, numberBandInnerR, pocketInnerR].forEach((r, idx) => {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, TAU);
        ctx.strokeStyle = idx === 0 ? '#e5c158' : 'rgba(212, 175, 55, 0.85)';
        ctx.lineWidth = idx === 0 ? 2.5 : 1.5;
        ctx.stroke();
      });

      // 3. Center Turret / Cone
      const coneGrad = ctx.createRadialGradient(
        cx - radius * 0.08, cy - radius * 0.08, radius * 0.04,
        cx, cy, pocketInnerR
      );
      coneGrad.addColorStop(0, '#6a3319');
      coneGrad.addColorStop(0.65, '#33160a');
      coneGrad.addColorStop(1, '#1a0a04');
      ctx.beginPath();
      ctx.arc(cx, cy, pocketInnerR, 0, TAU);
      ctx.fillStyle = coneGrad;
      ctx.fill();

      // Rotating cross-spokes on turret
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.wheelAngle);
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        const spokeGrad = ctx.createLinearGradient(0, -3, radius * 0.34, 3);
        spokeGrad.addColorStop(0, '#f5d97e');
        spokeGrad.addColorStop(0.5, '#c4962c');
        spokeGrad.addColorStop(1, '#f5d97e');
        ctx.fillStyle = spokeGrad;
        ctx.fillRect(0, -2.5, radius * 0.34, 5);

        // Decorative finial knob at end of spoke
        ctx.beginPath();
        ctx.arc(radius * 0.34, 0, radius * 0.032, 0, TAU);
        ctx.fillStyle = '#f5d97e';
        ctx.fill();
      }

      // Center brass cap
      const capGrad = ctx.createRadialGradient(-4, -4, 2, 0, 0, radius * 0.14);
      capGrad.addColorStop(0, '#fff2b2');
      capGrad.addColorStop(0.5, '#d4af37');
      capGrad.addColorStop(1, '#7a5812');
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.135, 0, TAU);
      ctx.fillStyle = capGrad;
      ctx.fill();
      ctx.strokeStyle = '#473008';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();

      // 4. Ivory Roulette Ball
      if (this.ballVisible) {
        const bx = cx + Math.cos(this.ballAngle) * (radius * this.ballRadiusRatio);
        const by = cy + Math.sin(this.ballAngle) * (radius * this.ballRadiusRatio);
        const br = Math.max(5.5, radius * 0.036);

        // Soft drop shadow
        ctx.beginPath();
        ctx.arc(bx + 2, by + 2.5, br, 0, TAU);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.fill();

        // Ivory 3D sphere gradient
        const ballGrad = ctx.createRadialGradient(bx - br * 0.35, by - br * 0.35, br * 0.1, bx, by, br);
        ballGrad.addColorStop(0, '#ffffff');
        ballGrad.addColorStop(0.55, '#f0ece1');
        ballGrad.addColorStop(1, '#a9a293');
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, TAU);
        ctx.fillStyle = ballGrad;
        ctx.fill();
      }
    }
  }

  root.RouletteWheel = RouletteWheel;
})(typeof self !== 'undefined' ? self : this);

