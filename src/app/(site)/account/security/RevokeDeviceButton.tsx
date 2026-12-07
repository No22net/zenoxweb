"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { revokeDeviceAction } from "@/app/actions/auth";

/** دکمه‌ی «خروج این دستگاه» — بعد از اخراج، لیست رفرش می‌شود. */
export default function RevokeDeviceButton({ sessionId }: { sessionId: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();

  return (
    <div className="shrink-0">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await revokeDeviceAction(sessionId);
            if (result?.ok) router.refresh();
            else setError(result?.message ?? "انجام نشد");
          })
        }
        className="text-xs font-bold text-rose-600 hover:underline disabled:opacity-50"
      >
        {pending ? "..." : "خروج این دستگاه"}
      </button>
      {error && <p className="mt-1 text-[10px] text-rose-600">{error}</p>}
    </div>
  );
}
