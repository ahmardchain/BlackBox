"use client";
// Rangekeeper's animated agent mark: a soft orb whose motion says what the keeper is doing.
// Original code, made in the style of the "thinking orb" / "agent avatar" components on 21st.dev.
// States: idle (slow breathing), thinking (spinning sheen), acting (fast pulse rings), waiting (amber, for an approval).
import { motion } from "motion/react";

export type OrbState = "idle" | "thinking" | "acting" | "waiting" | "offline";

const TINT: Record<OrbState, [string, string]> = {
  idle: ["#9fd8b4", "#3f7d63"],
  thinking: ["#b6e6ff", "#4b78c9"],
  acting: ["#c8f7a6", "#3e9d5a"],
  waiting: ["#ffd59a", "#c57a1e"],
  offline: ["#a1a1aa", "#3f3f46"],
};

export default function AgentOrb({ state = "idle", size = 44, label }: { state?: OrbState; size?: number; label?: string }) {
  const [a, b] = TINT[state];
  const busy = state === "thinking" || state === "acting";
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={label ?? `agent ${state}`}>
      {/* outer rings: only while working or waiting */}
      {(busy || state === "waiting") && [0, 1].map((i) => (
        <motion.span key={i} className="absolute inset-0 rounded-full" style={{ border: `1px solid ${a}` }}
          initial={{ scale: 1, opacity: 0.5 }} animate={{ scale: 1.7, opacity: 0 }}
          transition={{ duration: state === "acting" ? 1.1 : 1.8, repeat: Infinity, delay: i * (state === "acting" ? 0.55 : 0.9), ease: "easeOut" }} />
      ))}
      {/* body */}
      <motion.span className="absolute inset-0 overflow-hidden rounded-full"
        style={{ background: `radial-gradient(circle at 32% 28%, #ffffffcc 0%, ${a} 22%, ${b} 70%, #0b0f0d 100%)`, boxShadow: `0 0 ${size / 2.5}px ${a}55, inset 0 -${size / 8}px ${size / 4}px #00000066` }}
        animate={{ scale: state === "offline" ? 1 : busy ? [1, 1.06, 1] : [1, 1.03, 1] }}
        transition={{ duration: busy ? 0.9 : 3.2, repeat: Infinity, ease: "easeInOut" }}>
        {/* rotating sheen */}
        <motion.span className="absolute -inset-1/4"
          style={{ background: `conic-gradient(from 0deg, transparent 0deg, ${a}aa 60deg, transparent 140deg, transparent 360deg)`, mixBlendMode: "screen", opacity: state === "offline" ? 0 : busy ? 0.9 : 0.35 }}
          animate={{ rotate: 360 }} transition={{ duration: busy ? 1.6 : 9, repeat: Infinity, ease: "linear" }} />
        {/* inner swirl */}
        <motion.span className="absolute inset-[22%] rounded-full blur-[2px]"
          style={{ background: `radial-gradient(circle at 60% 40%, ${a}, transparent 70%)` }}
          animate={{ x: busy ? [0, size * 0.08, -size * 0.06, 0] : [0, size * 0.03, 0], y: busy ? [0, -size * 0.06, size * 0.05, 0] : [0, size * 0.02, 0] }}
          transition={{ duration: busy ? 1.4 : 5, repeat: Infinity, ease: "easeInOut" }} />
      </motion.span>
    </span>
  );
}
