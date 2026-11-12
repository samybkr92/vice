/** On server start, re-queue any job that a restart interrupted. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { resumeInterrupted } = await import("./server/jobs");
    try {
      await resumeInterrupted();
    } catch (e) {
      console.error("[jobs] could not resume interrupted jobs", e);
    }
  }
}
