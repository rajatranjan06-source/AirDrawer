export class ShapeRecognizer {
  /**
   * Helper to calculate the total length of a path.
   */
  static pathLength(points) {
    let len = 0;
    for (let i = 1; i < points.length; i++) {
      len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    }
    return len;
  }

  /**
   * Resamples a path of points to a fixed count (e.g. 50 points) with equal spacing.
   */
  static resample(points, numPoints = 50) {
    if (points.length === 0) return [];
    if (points.length < 2) {
      const res = [];
      for (let i = 0; i < numPoints; i++) {
        res.push({ ...points[0] });
      }
      return res;
    }

    let pts = [...points];
    const totalLen = this.pathLength(pts);
    const interval = totalLen / (numPoints - 1);
    const resampled = [];
    
    resampled.push({ ...pts[0] });
    
    let accumDist = 0;
    let i = 1;
    while (i < pts.length) {
      const p1 = pts[i - 1];
      const p2 = pts[i];
      const d = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      
      if (accumDist + d >= interval) {
        const t = (interval - accumDist) / d;
        const q = {
          x: p1.x + t * (p2.x - p1.x),
          y: p1.y + t * (p2.y - p1.y)
        };
        resampled.push(q);
        pts = [...pts.slice(0, i), q, ...pts.slice(i)];
        accumDist = 0;
      } else {
        accumDist += d;
      }
      i++;
    }
    
    // Safety check for target point count
    while (resampled.length < numPoints) {
      resampled.push({ ...pts[pts.length - 1] });
    }
    if (resampled.length > numPoints) {
      resampled.length = numPoints;
    }
    
    return resampled;
  }

  /**
   * Helper to resample a polygon (defined by corners) into exactly N spaced points.
   */
  static resamplePolygon(vertices, numPoints = 50) {
    const closed = [...vertices, vertices[0]];
    const densePath = [];
    for (let i = 0; i < closed.length - 1; i++) {
      const p1 = closed[i];
      const p2 = closed[i + 1];
      const segments = 20; // Generate 20 subpoints per edge
      for (let s = 0; s < segments; s++) {
        const t = s / segments;
        densePath.push({
          x: p1.x + t * (p2.x - p1.x),
          y: p1.y + t * (p2.y - p1.y)
        });
      }
    }
    densePath.push({ ...closed[closed.length - 1] });
    return this.resample(densePath, numPoints);
  }

  /**
   * Continuous shape analysis of a path.
   * @param {Array} points - Array of {x, y} coordinates of the raw stroke.
   * @param {number} strokeDuration - Duration of the stroke in ms (for speed analysis).
   * @param {string} baseSensitivity - Base sensitivity preference ('low', 'adaptive', 'high').
   * @returns {Object|null} - Recognized shape metadata or null.
   */
  static recognize(points, strokeDuration = 1000, baseSensitivity = 'adaptive') {
    if (!points || points.length < 12) return null;

    const start = points[0];
    const end = points[points.length - 1];
    
    // 1. Calculate path metrics
    const pathLen = this.pathLength(points);
    if (pathLen < 20) return null; // Too short to classify

    const startEndDist = Math.hypot(end.x - start.x, end.y - start.y);

    // Calculate Bounding Box
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let sumX = 0, sumY = 0;
    for (const p of points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      sumX += p.x;
      sumY += p.y;
    }
    const width = maxX - minX;
    const height = maxY - minY;
    const size = Math.max(width, height);
    if (size === 0) return null;

    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const centroidX = sumX / points.length;
    const centroidY = sumY / points.length;

    // Check if loop is closed (start near end)
    const isClosed = startEndDist < size * 0.28;

    // Dynamic Threshold Math:
    // Stroke Speed = pathLength / strokeDuration (pixels per millisecond)
    const speed = pathLen / Math.max(1, strokeDuration);
    
    // Define base threshold based on slider settings
    let threshold = 0.78; // adaptive default
    if (baseSensitivity === 'low') threshold = 0.86;
    if (baseSensitivity === 'high') threshold = 0.68;

    // Adjust threshold based on speed (clamped between 0.3 px/ms and 2.0 px/ms)
    // Rapid drawing -> lower threshold (easier to trigger, e.g. -0.08)
    // Slow drawing -> higher threshold (harder to trigger, e.g. +0.08)
    const minSpeed = 0.3;
    const maxSpeed = 2.0;
    const clampedSpeed = Math.max(minSpeed, Math.min(maxSpeed, speed));
    const speedFactor = (clampedSpeed - minSpeed) / (maxSpeed - minSpeed); // 0 (slow) to 1 (fast)
    const speedAdjustment = 0.08 - (speedFactor * 0.16); // maps to [+0.08, -0.08]
    
    threshold += speedAdjustment;

    // Calculate Shoelace Area
    let area = 0;
    const numPts = points.length;
    for (let i = 0; i < numPts; i++) {
      const p1 = points[i];
      const p2 = points[(i + 1) % numPts];
      area += p1.x * p2.y - p2.x * p1.y;
    }
    area = Math.abs(area / 2);

    // Close the perimeter for isoperimetric quotient calculation
    // Use an RDP-simplified path to calculate the perimeter to eliminate hand tremor (Coastline Paradox)
    const perimeterEpsilon = size * 0.025;
    const perimeterSimplified = this.rdp(points, perimeterEpsilon);
    const perimeterPathLen = this.pathLength(perimeterSimplified);
    const perimeter = perimeterPathLen + startEndDist;
    // Isoperimetric quotient (Compactness score)
    const iq = perimeter > 0 ? (4 * Math.PI * area) / (perimeter * perimeter) : 0;

    // We'll calculate confidence for each candidate shape.
    // Boost confidence if path is closed.
    const getConfidence = (rawConf) => {
      let conf = rawConf;
      if (isClosed) conf = Math.min(1.0, conf + 0.10); // +10% boost for closed loop
      return conf;
    };

    // --- Candidates ---

    // 1. STRAIGHT LINE
    const straightness = startEndDist / pathLen;
    if (straightness > 0.88 && !isClosed) {
      const conf = straightness;
      if (conf >= threshold) {
        // Generate perfect line points (evenly distributed)
        const perfectPoints = [];
        const numPoints = 50;
        for (let i = 0; i < numPoints; i++) {
          const t = i / (numPoints - 1);
          perfectPoints.push({
            x: start.x + t * (end.x - start.x),
            y: start.y + t * (end.y - start.y)
          });
        }
        return {
          type: 'LINE',
          confidence: conf,
          perfectPoints,
          center: { x: cx, y: cy }
        };
      }
    }

    // Simplify path using Ramer-Douglas-Peucker to find corners
    const epsilon = size * 0.07;
    const simplified = this.rdp(points, epsilon);
    
    // Count unique vertices (ignore duplicating end/start if closed)
    let vertices = [...simplified];
    if (vertices.length > 2 && Math.hypot(vertices[vertices.length - 1].x - vertices[0].x, vertices[vertices.length - 1].y - vertices[0].y) < size * 0.20) {
      vertices.pop();
    }

    // 2. TRIANGLE (IQ around 0.40 - 0.66)
    if (iq >= 0.35 && iq < 0.67) {
      const conf = getConfidence(0.85);
      if (conf >= threshold) {
        const triVertices = vertices.length === 3 ? vertices : this._reduceToNVertices(vertices, 3);
        const perfectPoints = this.resamplePolygon(triVertices, 50);
        return {
          type: 'TRIANGLE',
          confidence: conf,
          perfectPoints,
          center: { x: cx, y: cy }
        };
      }
    }

    // 3. SQUARE (IQ around 0.67 - 0.85)
    if (iq >= 0.67 && iq < 0.86) {
      const conf = getConfidence(0.85);
      if (conf >= threshold) {
        const sqVertices = vertices.length === 4 ? vertices : this._reduceToNVertices(vertices, 4);
        const perfectPoints = this.resamplePolygon(sqVertices, 50);
        return {
          type: 'SQUARE',
          confidence: conf,
          perfectPoints,
          center: { x: cx, y: cy }
        };
      }
    }

    // 4. CIRCLE (IQ >= 0.86)
    if (iq >= 0.86 || (isClosed && iq >= 0.80)) {
      const conf = getConfidence(Math.min(1.0, iq));
      if (conf >= threshold) {
        const perfectPoints = [];
        const numPoints = 50;
        const radius = (width + height) / 4;
        for (let i = 0; i < numPoints; i++) {
          const theta = (i / (numPoints - 1)) * 2 * Math.PI;
          perfectPoints.push({
            x: centroidX + radius * Math.cos(theta),
            y: centroidY + radius * Math.sin(theta)
          });
        }
        return {
          type: 'CIRCLE',
          confidence: conf,
          perfectPoints,
          center: { x: centroidX, y: centroidY }
        };
      }
    }

    return null;
  }

  /**
   * Reduces a polygon to exactly N vertices by removing least significant corners.
   */
  static _reduceToNVertices(vertices, n) {
    if (vertices.length <= n) return vertices;
    let pts = [...vertices];
    while (pts.length > n) {
      let minChangeIndex = -1;
      let minChange = Infinity;
      
      for (let i = 0; i < pts.length; i++) {
        const prev = pts[(i - 1 + pts.length) % pts.length];
        const curr = pts[i];
        const next = pts[(i + 1) % pts.length];
        
        const change = this.perpendicularDistance(curr, prev, next);
        if (change < minChange) {
          minChange = change;
          minChangeIndex = i;
        }
      }
      
      if (minChangeIndex !== -1) {
        pts.splice(minChangeIndex, 1);
      } else {
        break;
      }
    }
    return pts;
  }

  /**
   * Ramer-Douglas-Peucker path simplification.
   */
  static rdp(points, epsilon) {
    if (points.length <= 2) return points;

    let maxDist = 0;
    let index = 0;
    const end = points.length - 1;

    for (let i = 1; i < end; i++) {
      const dist = this.perpendicularDistance(points[i], points[0], points[end]);
      if (dist > maxDist) {
        maxDist = dist;
        index = i;
      }
    }

    if (maxDist > epsilon) {
      const results1 = this.rdp(points.slice(0, index + 1), epsilon);
      const results2 = this.rdp(points.slice(index), epsilon);
      return results1.slice(0, results1.length - 1).concat(results2);
    } else {
      return [points[0], points[end]];
    }
  }

  static perpendicularDistance(p, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (dx === 0 && dy === 0) return Math.hypot(p.x - a.x, p.y - a.y);
    
    const numerator = Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x);
    const denominator = Math.hypot(dx, dy);
    return numerator / denominator;
  }
}
