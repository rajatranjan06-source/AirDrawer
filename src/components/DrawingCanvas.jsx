import React, { useRef, useEffect, forwardRef, useImperativeHandle, useState, useCallback } from 'react';
import { DrawingEngine } from '../modules/drawingEngine';
import { StrokeManager } from '../modules/strokeManager';
import { InteractionEngine } from '../modules/interactionEngine';
import { TransformEngine } from '../modules/transformEngine';
import { ShapeRecognizer } from '../modules/shapeRecognizer';

const DrawingCanvas = forwardRef(({ 
  settings, gesture, landmark,
  controlGesture, controlLandmark, controlPinchDelta, controlAngleDelta
}, ref) => {
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const managerRef = useRef(null);
  const interactionRef = useRef(null);
  const transformRef = useRef(null);

  // Current in-progress path
  const currentPathRef = useRef(null);
  const lastPointRef = useRef(null);
  const drawStartTimeRef = useRef(null);

  // Track control gesture for rendering
  const controlGestureRef = useRef('CTRL_IDLE');

  // Shape Recognition State
  const [shapePreview, setShapePreview] = useState(null);
  const shapePreviewRef = useRef(null);

  useEffect(() => {
    shapePreviewRef.current = shapePreview;
  }, [shapePreview]);

  const particlesRef = useRef([]);

  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useImperativeHandle(ref, () => ({
    clear: () => {
      setShapePreview(null);
      managerRef.current?.clear();
    },
    undo: () => {
      setShapePreview(null);
      managerRef.current?.undo();
    },
    redo: () => {
      setShapePreview(null);
      managerRef.current?.redo();
    },
    save: () => engineRef.current?.saveAsImage(),
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    managerRef.current = new StrokeManager();
    interactionRef.current = new InteractionEngine(managerRef.current);
    transformRef.current = new TransformEngine(managerRef.current);
    engineRef.current = new DrawingEngine(canvas);

    let animationFrameId;
    const renderLoop = () => {
      if (engineRef.current && managerRef.current) {
        const selectedId = transformRef.current?.getSelectedStrokeId() 
          ?? interactionRef.current?.getSelectedStrokeId() 
          ?? null;

        // Update particles
        const activeParticles = particlesRef.current.filter(p => {
          p.x += p.vx;
          p.y += p.vy;
          p.alpha -= 0.03; // Fade out over ~30 frames
          return p.alpha > 0;
        });
        particlesRef.current = activeParticles;

        // Calculate dustbin hover state
        const binW = 90;
        const binH = 110;
        const binX = 40; // 40px offset from the left edge
        const binY = canvas.height - binH - 40;

        let isBinHovered = false;
        if (selectedId !== null && (controlGestureRef.current === 'CTRL_MOVE' || controlGestureRef.current === 'CTRL_GRAB')) {
          const stroke = managerRef.current.getStroke(selectedId);
          if (stroke) {
            const tPoints = TransformEngine.getTransformedPoints(stroke);
            if (tPoints.length > 0) {
              let sumX = 0, sumY = 0;
              for (const p of tPoints) { sumX += p.x; sumY += p.y; }
              const centroidX = sumX / tPoints.length;
              const centroidY = sumY / tPoints.length;

              if (
                centroidX >= binX && centroidX <= binX + binW &&
                centroidY >= binY && centroidY <= binY + binH
              ) {
                isBinHovered = true;
              }
            }
          }
        }

        engineRef.current.draw(
          managerRef.current.getAllStrokes(),
          currentPathRef.current,
          selectedId,
          controlGestureRef.current,
          shapePreviewRef.current,
          isBinHovered,
          particlesRef.current
        );
      }
      animationFrameId = requestAnimationFrame(renderLoop);
    };
    renderLoop();

    const handleResize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };

    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  const commitCurrentPath = useCallback(() => {
    if (!currentPathRef.current) return null;

    const pointsCopy = [...currentPathRef.current.points];
    
    // Ignore very short strokes (noise, finger lift artifacts)
    if (pointsCopy.length < 6) {
      console.log(`commitCurrentPath: Discarding short noisy stroke of length ${pointsCopy.length}`);
      currentPathRef.current = null;
      lastPointRef.current = null;
      drawStartTimeRef.current = null;
      return null;
    }

    console.log(`commitCurrentPath: Committing raw freehand path with ${pointsCopy.length} points`);
    const colorCopy = currentPathRef.current.color;
    const lineWidthCopy = currentPathRef.current.lineWidth;
    const glowIntensityCopy = currentPathRef.current.glowIntensity;
    const startTimeCopy = drawStartTimeRef.current;

    const newStroke = managerRef.current.addStroke(
      pointsCopy,
      colorCopy,
      lineWidthCopy,
      glowIntensityCopy
    );

    let finalRecognized = null;
    if (settingsRef.current?.enableShapeSnap !== false) {
      const duration = startTimeCopy ? (Date.now() - startTimeCopy) : 1000;
      finalRecognized = ShapeRecognizer.recognize(
        newStroke.points,
        duration,
        settingsRef.current?.snapSensitivity || 'adaptive'
      );
      console.log("Final shape recognition result:", finalRecognized);
    }

    currentPathRef.current = null;
    lastPointRef.current = null;
    drawStartTimeRef.current = null;

    return { stroke: newStroke, recognized: finalRecognized };
  }, []);

  const handleApplySnap = useCallback(() => {
    let preview = shapePreviewRef.current;
    
    // If there is an active path in progress, commit it synchronously first!
    if (currentPathRef.current) {
      console.log("handleApplySnap: Committing active path in progress before snapping.");
      const result = commitCurrentPath();
      if (result) {
        const { stroke, recognized } = result;
        if (recognized) {
          preview = { ...recognized, strokeId: stroke.id };
          setShapePreview({ ...recognized, strokeId: stroke.id });
        } else {
          // If final recognition in commitCurrentPath returned null, check if we can fall back to our existing continuous preview
          if (preview) {
            preview = { ...preview, strokeId: stroke.id };
            setShapePreview({ ...preview });
          }
        }
      }
    }

    console.log("handleApplySnap invoked. Shape Preview state:", preview);
    if (!preview || !preview.strokeId) {
      console.warn("handleApplySnap aborted: shapePreview or strokeId is missing.");
      return;
    }

    const strokeId = preview.strokeId;
    const targetPoints = preview.perfectPoints;

    // Reset shape preview immediately to clear the UI
    setShapePreview(null);

    const stroke = managerRef.current?.getStroke(strokeId);
    if (!stroke) {
      console.warn(`handleApplySnap aborted: Stroke with ID ${strokeId} not found in manager.`);
      return;
    }

    console.log(`Morphing stroke ID ${strokeId} from ${stroke.points.length} points to perfect ${preview.type} (${targetPoints.length} points)`);
    const originalResampled = ShapeRecognizer.resample(stroke.points, targetPoints.length);

    let frame = 0;
    const totalFrames = 15; // morph duration: 250ms at 60fps

    const animate = () => {
      if (frame > totalFrames) {
        console.log(`Morph animation completed for stroke ID ${strokeId}`);
        stroke.points = targetPoints.map(p => ({ ...p }));
        return;
      }

      const t = frame / totalFrames;
      const ease = t * (2 - t); // easeOutQuad for snappy transition

      stroke.points = originalResampled.map((pt, idx) => {
        const targetPt = targetPoints[idx];
        return {
          x: pt.x * (1 - ease) + (targetPt ? targetPt.x : pt.x) * ease,
          y: pt.y * (1 - ease) + (targetPt ? targetPt.y : pt.y) * ease,
        };
      });

      frame++;
      requestAnimationFrame(animate);
    };

    animate();
  }, [commitCurrentPath]);

  const saveCurrentPath = useCallback(() => {
    // Keep track of the current shape preview before committing, in case we want to fall back to it
    const lastContinuousRecognized = shapePreviewRef.current;

    const result = commitCurrentPath();
    if (result) {
      const { stroke, recognized } = result;
      if (recognized) {
        setShapePreview({ ...recognized, strokeId: stroke.id });
      } else if (lastContinuousRecognized) {
        // Fallback to the last continuous shape recognition result, but bind it to the new stroke!
        console.log("saveCurrentPath: Final recognition returned null, falling back to continuous shape recognition result:", lastContinuousRecognized);
        setShapePreview({ ...lastContinuousRecognized, strokeId: stroke.id });
      } else {
        setShapePreview(null);
      }
    }
  }, [commitCurrentPath]);

  // Commit the path when drawing stops or when hand goes out of view
  useEffect(() => {
    if (gesture !== 'DRAW') {
      saveCurrentPath();
    }
  }, [gesture, saveCurrentPath]);

  useEffect(() => {
    if (!landmark) {
      saveCurrentPath();
    }
  }, [landmark, saveCurrentPath]);

  // Clear preview when shape snapping is disabled
  useEffect(() => {
    if (settings.enableShapeSnap === false) {
      setShapePreview(null);
    }
  }, [settings.enableShapeSnap]);

  // === PRIMARY HAND: Drawing gestures ===
  useEffect(() => {
    if (!landmark || !managerRef.current || !interactionRef.current) return;

    const x = (1 - landmark.x) * canvasRef.current.width;
    const y = landmark.y * canvasRef.current.height;

    switch (gesture) {
      case 'DRAW':
        if (!currentPathRef.current) {
          currentPathRef.current = {
            points: [{ x, y }],
            color: settings.color,
            lineWidth: settings.lineWidth,
            glowIntensity: settings.glowIntensity,
          };
          lastPointRef.current = { x, y };
          drawStartTimeRef.current = Date.now();
          // DO NOT immediately call setShapePreview(null) here to preserve previous button
          // unless they actually draw a new stroke of substantial length.
        } else {
          const smoothFactor = 0.15;
          const smoothedX = lastPointRef.current.x * smoothFactor + x * (1 - smoothFactor);
          const smoothedY = lastPointRef.current.y * smoothFactor + y * (1 - smoothFactor);
          currentPathRef.current.points.push({ x: smoothedX, y: smoothedY });
          lastPointRef.current = { x: smoothedX, y: smoothedY };

          // Clear previous shape snap UI only when the new stroke gets real (6+ points)
          if (currentPathRef.current.points.length === 6) {
            setShapePreview(null);
          }

          // Run continuous shape recognition if enabled and path has enough points
          if (settings.enableShapeSnap !== false && currentPathRef.current.points.length > 10) {
            const duration = Date.now() - drawStartTimeRef.current;
            const recognized = ShapeRecognizer.recognize(
              currentPathRef.current.points,
              duration,
              settings.snapSensitivity || 'adaptive'
            );
            if (recognized) {
              setShapePreview(recognized);
            }
          }
        }
        break;

      case 'ERASE':
        saveCurrentPath();
        interactionRef.current.handleErase(x, y);
        break;

      case 'CLEAR':
        saveCurrentPath();
        managerRef.current.clear();
        break;

      default:
        saveCurrentPath();
        break;
    }
  }, [gesture, landmark, settings, saveCurrentPath]);

  // === SECONDARY HAND: Control gestures (move/scale/rotate) ===
  useEffect(() => {
    if (!transformRef.current || !managerRef.current) return;

    const prevGesture = controlGestureRef.current;
    controlGestureRef.current = controlGesture || 'CTRL_IDLE';

    const isRelease = (prevGesture === 'CTRL_MOVE' && controlGesture !== 'CTRL_MOVE') ||
                      (prevGesture === 'CTRL_GRAB' && controlGesture !== 'CTRL_GRAB');

    if (isRelease) {
      const selectedId = transformRef.current.getSelectedStrokeId();
      if (selectedId !== null) {
        const stroke = managerRef.current.getStroke(selectedId);
        if (stroke) {
          const tPoints = TransformEngine.getTransformedPoints(stroke);
          if (tPoints.length > 0) {
            let sumX = 0, sumY = 0;
            for (const p of tPoints) { sumX += p.x; sumY += p.y; }
            const centroidX = sumX / tPoints.length;
            const centroidY = sumY / tPoints.length;

            const binW = 90;
            const binH = 110;
            const binX = 40; // 40px offset from the left edge
            const binY = canvasRef.current.height - binH - 40;

            if (
              centroidX >= binX && centroidX <= binX + binW &&
              centroidY >= binY && centroidY <= binY + binH
            ) {
              console.log(`Recycle Bin: Deleting stroke ID ${selectedId}`);
              
              // 1. Spawn pixel-shatter particle effect along the stroke points
              const particleColor = stroke.color;
              const newParticles = [];
              // Take up to 40 sample points to spawn particles
              const step = Math.max(1, Math.floor(tPoints.length / 40));
              for (let i = 0; i < tPoints.length; i += step) {
                const pt = tPoints[i];
                for (let k = 0; k < 2; k++) {
                  const angle = Math.random() * 2 * Math.PI;
                  const speed = 1.5 + Math.random() * 4;
                  newParticles.push({
                    x: pt.x,
                    y: pt.y,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed,
                    size: 3 + Math.random() * 6,
                    color: particleColor,
                    alpha: 1.0
                  });
                }
              }
              particlesRef.current = [...particlesRef.current, ...newParticles];

              // 2. Delete the stroke data
              managerRef.current.removeStroke(selectedId);

              // 3. Clear selected stroke ID from transformEngine and interactionEngine
              transformRef.current.selectedStrokeId = null;
              if (interactionRef.current) {
                interactionRef.current.selectedStrokeId = null;
              }

              // 4. Trigger soft haptic feedback bump
              if (navigator.vibrate) {
                navigator.vibrate(50);
              }
            }
          }
        }
      }
    }

    if (!controlLandmark) {
      transformRef.current.releaseAll();
      return;
    }

    const x = (1 - controlLandmark.x) * canvasRef.current.width;
    const y = controlLandmark.y * canvasRef.current.height;

    switch (controlGesture) {
      case 'CTRL_MOVE':
      case 'CTRL_GRAB':
        transformRef.current.handleMove(x, y);
        break;

      case 'CTRL_SCALE':
        transformRef.current.selectNearest(x, y);
        transformRef.current.handleScale(controlPinchDelta || 0);
        break;

      case 'CTRL_ROTATE':
        transformRef.current.selectNearest(x, y);
        transformRef.current.handleRotate(controlAngleDelta || 0);
        break;

      default:
        transformRef.current.releaseAll();
        break;
    }
  }, [controlGesture, controlLandmark, controlPinchDelta, controlAngleDelta]);

  // === GESTURE CONFIRM: Left Hand thumbs up shortcut snaps instantly ===
  useEffect(() => {
    if (controlGesture === 'CTRL_CONFIRM') {
      handleApplySnap();
    }
  }, [controlGesture, handleApplySnap]);

  // === INDEX FINGER HOVER TAP: Right index finger taps button by moving close to it ===
  useEffect(() => {
    if (!landmark || !shapePreview) return;

    const x = (1 - landmark.x) * canvasRef.current.width;
    const y = landmark.y * canvasRef.current.height;

    const dist = Math.hypot(x - shapePreview.center.x, y - (shapePreview.center.y - 45));
    if (dist < 40) { // Touch target radius of 40px
      handleApplySnap();
    }
  }, [landmark, shapePreview, handleApplySnap]);

  return (
    <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 10 }}>
      <canvas
        ref={canvasRef}
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          zIndex: 10,
          pointerEvents: 'none',
        }}
      />
      {shapePreview && (
        <div
          style={{
            position: 'absolute',
            left: `${shapePreview.center.x}px`,
            top: `${shapePreview.center.y - 45}px`,
            transform: 'translate(-50%, -50%)',
            zIndex: 100,
            pointerEvents: 'auto',
          }}
        >
          <button
            onClick={() => handleApplySnap()}
            className="glass-meta"
            style={{
              padding: '10px 20px',
              borderRadius: '24px',
              color: '#00ffff',
              border: '1.5px solid rgba(0, 255, 255, 0.4)',
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.3), 0 0 15px rgba(0, 255, 255, 0.25)',
              fontSize: '12px',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              backgroundColor: 'rgba(15, 23, 42, 0.85)',
              transition: 'all 0.2s',
            }}
            onMouseEnter={e => {
              e.currentTarget.style.transform = 'scale(1.05)';
              e.currentTarget.style.borderColor = 'rgba(0, 255, 255, 0.8)';
              e.currentTarget.style.boxShadow = '0 8px 24px rgba(0, 0, 0, 0.4), 0 0 20px rgba(0, 255, 255, 0.4)';
            }}
            onMouseLeave={e => {
              e.currentTarget.style.transform = 'scale(1)';
              e.currentTarget.style.borderColor = 'rgba(0, 255, 255, 0.4)';
              e.currentTarget.style.boxShadow = '0 8px 24px rgba(0, 0, 0, 0.3), 0 0 15px rgba(0, 255, 255, 0.25)';
            }}
          >
            ✨ Snap to Perfect
          </button>
        </div>
      )}
    </div>
  );
});

export default DrawingCanvas;
