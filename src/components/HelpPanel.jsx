import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, HelpCircle } from 'lucide-react';

const gestures = [
  {
    section: 'Right Hand (Draw)',
    items: [
      { emoji: '☝️', gesture: 'Index Up', action: 'Start drawing a stroke' },
      { emoji: '🤏', gesture: 'Pinch (Thumb + Index)', action: 'Selective eraser (fingertip touch)' },
    ],
  },
  {
    section: 'Left Hand (Control)',
    items: [
      { emoji: '✊', gesture: 'Closed Fist (Grab)', action: 'Select & hold shape (drag to bin to delete)' },
      { emoji: '✌️', gesture: 'Two Fingers', action: 'Move nearest stroke (Blue crosshair + glow)' },
      { emoji: '🤏', gesture: 'Pinch & Spread', action: 'Scale stroke size (Concentric rings + % label)' },
      { emoji: '🤚', gesture: 'Open Palm', action: 'Rotate stroke (Orange arc + snap points)' },
      { emoji: '👍', gesture: 'Thumbs Up', action: 'Shortcut to confirm & morph shape snap' },
    ],
  },
  {
    section: 'Tips',
    items: [
      { emoji: '💡', gesture: 'One hand only', action: 'Auto-assigned as draw hand' },
      { emoji: '✨', gesture: 'Auto-Shape Snap', action: 'Sloppy shapes show glowing holographic preview' },
      { emoji: '🔘', gesture: 'Apply Snap', action: 'Hover index finger over [Snap to Perfect] button or Thumbs Up' },
    ],
  },
];

export default function HelpPanel({ isOpen, onClose }) {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(0, 0, 0, 0.6)',
            backdropFilter: 'blur(8px)',
          }}
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            onClick={(e) => e.stopPropagation()}
            className="glass-meta"
            style={{
              width: '380px',
              maxHeight: '80vh',
              overflowY: 'auto',
              borderRadius: '20px',
              padding: '24px',
              color: '#fff',
            }}
          >
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <HelpCircle size={20} style={{ color: '#00ffff' }} />
                <span style={{ fontSize: '16px', fontWeight: 700, letterSpacing: '0.05em' }}>Gesture Guide</span>
              </div>
              <button
                onClick={onClose}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'rgba(255,255,255,0.6)',
                  cursor: 'pointer',
                  padding: '4px',
                  display: 'flex',
                }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Gesture Sections */}
            {gestures.map((section, sIdx) => (
              <div key={sIdx} style={{ marginBottom: sIdx < gestures.length - 1 ? '16px' : 0 }}>
                <div style={{
                  fontSize: '11px',
                  fontWeight: 600,
                  color: 'rgba(255, 255, 255, 0.45)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.1em',
                  marginBottom: '8px',
                }}>
                  {section.section}
                </div>
                {section.items.map((item, iIdx) => (
                  <div
                    key={iIdx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '8px 10px',
                      borderRadius: '10px',
                      marginBottom: '4px',
                      backgroundColor: 'rgba(255, 255, 255, 0.04)',
                    }}
                  >
                    <span style={{ fontSize: '20px', width: '28px', textAlign: 'center' }}>{item.emoji}</span>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '13px', fontWeight: 600 }}>{item.gesture}</div>
                      <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.5)' }}>{item.action}</div>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
