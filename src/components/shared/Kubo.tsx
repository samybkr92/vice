/** Kubo, the clay owl (renders made in Blender: assets-src/kubo.blender.py). Decorative; the line it says is real text. */
export type KuboMood = "happy" | "wave" | "cheer" | "think" | "wow" | "study" | "sleepy";

export function Kubo({ mood = "happy", size = 120, bob = false, className = "" }: { mood?: KuboMood; size?: number; bob?: boolean; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={`kubo${bob ? " kubo-bob" : ""} ${className}`} src={`/kubo/${mood}.webp`} alt="" aria-hidden="true" width={size} height={size} style={{ "--k": `${size}px` } as React.CSSProperties} loading="lazy" decoding="async" />;
}

/** Kubo with a speech bubble. */
export function KuboSay({ mood = "happy", size = 96, children }: { mood?: KuboMood; size?: number; children: React.ReactNode }) {
  return (
    <div className="kubo-say">
      <Kubo mood={mood} size={size} bob />
      <p className="say">{children}</p>
    </div>
  );
}

/** Kubo's reaction to a self-marked practice score (honest, never a promise about the real exam). */
export function scoreLine(score: number, max: number): { mood: KuboMood; text: string } {
  const r = max > 0 ? score / max : 0;
  if (r >= 0.8) return { mood: "cheer", text: "Hoo! That's a strong one. Same again tomorrow, timed?" };
  if (r >= 0.5) return { mood: "happy", text: "Getting there. Redo the ones you missed before the next mock." };
  return { mood: "think", text: "Rough one, and that's fine: now you know what to revise first." };
}
