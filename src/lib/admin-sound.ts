/**
 * صدای اعلان پنل ادمین — با WebAudio ساخته می‌شود، بدون فایل صوتی.
 * مزیت: هیچ asset اضافه‌ای به bundle اضافه نمی‌شود و روی موبایل هم سبک است.
 * تنظیم روشن/خاموش در NotificationCenter و admin_user_prefs نگه داشته می‌شود؛
 * این ماژول فقط «پخش» را بلد است.
 */
let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    if (!audioCtx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      audioCtx = new Ctor();
    }
    if (audioCtx.state === "suspended") void audioCtx.resume();
    return audioCtx;
  } catch {
    return null;
  }
}

/** بوق کوتاه دو-نتی برای رویداد جدید. */
export function playNotifySound(): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    gain.connect(ctx.destination);

    // دو نت کوتاه (E5 → A5) — متمایز اما آرام
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(659.25, now);
    osc.frequency.setValueAtTime(880, now + 0.12);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.45);
  } catch {
    // پخش صدا هرگز نباید خطای UI بدهد
  }
}
