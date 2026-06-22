import { TransformEngine } from './transformEngine';

export class DrawingEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  clearCanvas() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /**
   * @param {Array} strokes - All committed strokes from StrokeManager
   * @param {Object|null} currentPath - The in-progress drawing path
   * @param {number|null} selectedStrokeId - ID of stroke selected by control hand
   * @param {string} controlGesture - Current control gesture for visual guides
   * @param {Object|null} shapePreview - Current holographic shape preview
   */
  draw(strokes, currentPath = null, selectedStrokeId = null, controlGesture = 'CTRL_IDLE', shapePreview = null, isBinHovered = false, particles = []) {
    this.clearCanvas();
    const ctx = this.ctx;

    const allStrokes = [...strokes];
    if (currentPath) allStrokes.push(currentPath);

    allStrokes.forEach((stroke) => {
      if (!stroke.points || stroke.points.length === 0) return;

      // Get transformed points if stroke has transform, otherwise use raw points
      const points = stroke.transform
        ? TransformEngine.getTransformedPoints(stroke)
        : stroke.points;

      if (points.length < 2 && points.length !== 1) return;

      const isSelected = selectedStrokeId !== null && stroke.id === selectedStrokeId;

      ctx.save();

      // --- Draw the stroke ---
      ctx.beginPath();

      if (points.length === 1) {
        ctx.arc(points[0].x, points[0].y, stroke.lineWidth / 2, 0, 2 * Math.PI);
        ctx.fillStyle = isSelected ? (isBinHovered ? 'rgba(255, 50, 50, 0.4)' : '#ffffff') : stroke.color;
        ctx.fill();
        ctx.restore();
        return;
      }

      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y);
      }

      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.lineWidth * (stroke.transform?.scale || 1);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (isSelected) {
        // Mode-specific glow colors
        let glowColor = '#ffffff';
        if (isBinHovered) {
          glowColor = '#ff3232'; // Red glow when hovered over dustbin
        } else if (controlGesture === 'CTRL_MOVE') {
          glowColor = '#64b4ff'; // Blue glow
        } else if (controlGesture === 'CTRL_SCALE') {
          glowColor = '#00ffc8'; // Cyan glow
        } else if (controlGesture === 'CTRL_ROTATE') {
          glowColor = '#ffa500'; // Orange glow
        }
        ctx.shadowBlur = (stroke.glowIntensity || 15) * 2.5;
        ctx.shadowColor = glowColor;
        ctx.strokeStyle = isBinHovered ? 'rgba(255, 50, 50, 0.4)' : glowColor;
      } else {
        ctx.shadowBlur = stroke.glowIntensity || 0;
        ctx.shadowColor = stroke.color;
      }

      ctx.stroke();
      ctx.shadowBlur = 0;

      // --- Visual Guides for Selected Stroke ---
      if (isSelected) {
        this._drawSelectionGuides(ctx, points, stroke, controlGesture);
      }

      ctx.restore();
    });

    // --- Draw Holographic Shape Preview ---
    if (shapePreview && shapePreview.perfectPoints && shapePreview.perfectPoints.length > 0) {
      ctx.save();
      ctx.beginPath();
      const pts = shapePreview.perfectPoints;
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        if (pts[i]) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
      }
      
      // Neon cyan holographic glow
      ctx.strokeStyle = 'rgba(0, 255, 255, 0.5)';
      ctx.lineWidth = 4;
      ctx.shadowBlur = 15;
      ctx.shadowColor = '#00ffff';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      
      // Dashed style to make it look holographic
      ctx.setLineDash([8, 6]);
      ctx.stroke();
      ctx.restore();
    }

    // --- Draw Retro 90s Glowing Dustbin (Recycle Bin) ---
    this._drawRecycleBin(ctx, isBinHovered);

    // --- Draw Particles ---
    if (particles && particles.length > 0) {
      this._drawParticles(ctx, particles);
    }
  }

  _drawRecycleBin(ctx, isHovered) {
    const binW = 90;
    const binH = 110;
    const binX = 40; // 40px offset from the left edge
    const binY = this.canvas.height - binH - 40;

    ctx.save();
    
    // Glowing neon outline style
    ctx.strokeStyle = isHovered ? '#ff3232' : '#00ffff';
    ctx.lineWidth = 2;
    ctx.shadowBlur = 12;
    ctx.shadowColor = isHovered ? '#ff3232' : '#00ffff';
    
    // Draw 90s vintage window container
    ctx.strokeRect(binX, binY, binW, binH);
    
    // Draw title bar
    ctx.strokeRect(binX, binY, binW, 20);
    ctx.fillStyle = isHovered ? 'rgba(255, 50, 50, 0.25)' : 'rgba(0, 255, 255, 0.15)';
    ctx.fillRect(binX + 1, binY + 1, binW - 2, 18);
    
    // Title text
    ctx.font = 'bold 9px "Courier New", monospace';
    ctx.fillStyle = isHovered ? '#ff3232' : '#00ffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('RECYCLE', binX + binW / 2, binY + 10);
    
    // Bounding container decorative lines (corners)
    ctx.beginPath();
    ctx.moveTo(binX + 5, binY + binH - 5);
    ctx.lineTo(binX + 15, binY + binH - 5);
    ctx.moveTo(binX + 5, binY + binH - 5);
    ctx.lineTo(binX + 5, binY + binH - 15);
    
    ctx.moveTo(binX + binW - 5, binY + binH - 5);
    ctx.lineTo(binX + binW - 15, binY + binH - 5);
    ctx.moveTo(binX + binW - 5, binY + binH - 5);
    ctx.lineTo(binX + binW - 5, binY + binH - 15);
    ctx.stroke();

    // Draw the 3D wireframe trash can inside the window
    const cx = binX + binW / 2;
    const cy = binY + 25 + (binH - 25) / 2;
    const topRadiusX = 22;
    const topRadiusY = 7;
    const bottomRadiusX = 15;
    const bottomRadiusY = 5;
    const canHeight = 45;
    
    // Top rim ellipse
    ctx.beginPath();
    ctx.ellipse(cx, cy - canHeight / 2, topRadiusX, topRadiusY, 0, 0, 2 * Math.PI);
    ctx.stroke();
    
    // Bottom base ellipse
    ctx.beginPath();
    ctx.ellipse(cx, cy + canHeight / 2, bottomRadiusX, bottomRadiusY, 0, 0, 2 * Math.PI);
    ctx.stroke();
    
    // Side lines
    ctx.beginPath();
    ctx.moveTo(cx - topRadiusX, cy - canHeight / 2);
    ctx.lineTo(cx - bottomRadiusX, cy + canHeight / 2);
    ctx.moveTo(cx + topRadiusX, cy - canHeight / 2);
    ctx.lineTo(cx + bottomRadiusX, cy + canHeight / 2);
    ctx.stroke();
    
    // Vertical ribs (wireframe look)
    const ribs = 5;
    for (let r = 1; r < ribs; r++) {
      const angle = (r / ribs) * Math.PI;
      const tx = cx + topRadiusX * Math.cos(angle - Math.PI);
      const ty = (cy - canHeight / 2) + topRadiusY * Math.sin(angle - Math.PI);
      const bx = cx + bottomRadiusX * Math.cos(angle - Math.PI);
      const by = (cy + canHeight / 2) + bottomRadiusY * Math.sin(angle - Math.PI);
      
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawParticles(ctx, particles) {
    ctx.save();
    for (const p of particles) {
      ctx.fillStyle = p.color;
      ctx.globalAlpha = p.alpha;
      ctx.shadowBlur = 8;
      ctx.shadowColor = p.color;
      
      ctx.beginPath();
      // Retro pixel-art style squares
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.restore();
  }

  /**
   * Draw visual guides around a selected stroke.
   */
  _drawSelectionGuides(ctx, points, stroke, controlGesture) {
    // Calculate bounding box center
    let cx = 0, cy = 0;
    for (const p of points) { cx += p.x; cy += p.y; }
    cx /= points.length;
    cy /= points.length;

    // Calculate bounding radius
    let maxR = 0;
    for (const p of points) {
      const d = Math.sqrt((p.x - cx) ** 2 + (p.y - cy) ** 2);
      if (d > maxR) maxR = d;
    }
    const guideRadius = maxR + 20;

    ctx.save();

    // Dashed selection ring
    ctx.beginPath();
    ctx.arc(cx, cy, guideRadius, 0, 2 * Math.PI);
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);

    // Mode-specific guides
    if (controlGesture === 'CTRL_ROTATE') {
      // Rotation arc indicator
      const angle = stroke.transform?.rotation || 0;
      ctx.beginPath();
      ctx.arc(cx, cy, guideRadius + 8, -Math.PI / 2, -Math.PI / 2 + angle, angle < 0);
      ctx.strokeStyle = 'rgba(255, 165, 0, 0.7)';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Arrow at end
      const endAngle = -Math.PI / 2 + angle;
      const ax = cx + (guideRadius + 8) * Math.cos(endAngle);
      const ay = cy + (guideRadius + 8) * Math.sin(endAngle);
      ctx.beginPath();
      ctx.arc(ax, ay, 5, 0, 2 * Math.PI);
      ctx.fillStyle = 'rgba(255, 165, 0, 0.9)';
      ctx.fill();

      // Snap Points (dots at every 45 degrees / PI/4)
      const snap = Math.PI / 4;
      const snappedAngle = Math.round(angle / snap) * snap;
      
      const normalizeAngle = (a) => {
        a = a % (2 * Math.PI);
        if (a < 0) a += 2 * Math.PI;
        return a;
      };

      const normalizedSnapped = normalizeAngle(snappedAngle);

      for (let step = 0; step < 8; step++) {
        const stepAngle = step * snap;
        // Position on the ring
        const sx = cx + (guideRadius + 8) * Math.cos(stepAngle - Math.PI / 2);
        const sy = cy + (guideRadius + 8) * Math.sin(stepAngle - Math.PI / 2);

        // Compare stepAngle to normalizedSnapped
        const isSnapped = Math.abs(normalizeAngle(stepAngle) - normalizedSnapped) < 0.01;

        ctx.beginPath();
        ctx.arc(sx, sy, isSnapped ? 4.5 : 2.5, 0, 2 * Math.PI);
        ctx.fillStyle = isSnapped ? '#ffa500' : 'rgba(255, 165, 0, 0.35)';
        if (isSnapped) {
          ctx.shadowBlur = 10;
          ctx.shadowColor = '#ffa500';
        }
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    } else if (controlGesture === 'CTRL_SCALE') {
      // Scale expansion rings
      const scale = stroke.transform?.scale || 1;
      for (let i = 1; i <= 3; i++) {
        ctx.beginPath();
        ctx.arc(cx, cy, guideRadius * (0.5 + i * 0.2), 0, 2 * Math.PI);
        ctx.strokeStyle = `rgba(0, 255, 200, ${0.15 * (4 - i)})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      // Scale label
      ctx.fillStyle = 'rgba(0, 255, 200, 0.8)';
      ctx.font = '12px monospace';
      ctx.fillText(`${(scale * 100).toFixed(0)}%`, cx - 15, cy - guideRadius - 12);
    } else if (controlGesture === 'CTRL_MOVE') {
      // Center dot
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, 2 * Math.PI);
      ctx.fillStyle = 'rgba(100, 180, 255, 0.7)';
      ctx.shadowBlur = 8;
      ctx.shadowColor = '#64b4ff';
      ctx.fill();
      ctx.shadowBlur = 0;
      
      // Crosshair
      ctx.beginPath();
      ctx.moveTo(cx - 15, cy); ctx.lineTo(cx + 15, cy);
      ctx.moveTo(cx, cy - 15); ctx.lineTo(cx, cy + 15);
      ctx.strokeStyle = 'rgba(100, 180, 255, 0.75)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.restore();
  }

  saveAsImage() {
    return this.canvas.toDataURL('image/png');
  }
}
