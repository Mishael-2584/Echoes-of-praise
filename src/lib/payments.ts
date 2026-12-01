/** M-Pesa helpers shared by public checkout flows */

export function normalizeKenyaPhone(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  if (/^254(7|1)\d{8}$/.test(digits)) return digits;
  if (/^0(7|1)\d{8}$/.test(digits)) return `254${digits.slice(1)}`;
  if (/^(7|1)\d{8}$/.test(digits)) return `254${digits}`;
  return null;
}

export async function initiateMpesaPayment(payload: {
  phone: string;
  amount: number;
  kind: "ticket" | "donation";
  reference: string;
  description: string;
}): Promise<{ ok: boolean; message: string; checkoutRequestId?: string }> {
  try {
    const res = await fetch("/api/mpesa-stk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        message: data.message || "Payment could not be started. Please try again.",
      };
    }
    return {
      ok: true,
      message: data.message || "Check your phone for the M-Pesa prompt.",
      checkoutRequestId: data.checkoutRequestId,
    };
  } catch {
    return {
      ok: false,
      message: "Network error talking to the payment gateway.",
    };
  }
}

export type MpesaResult = { status: "success" | "failed" | "timeout"; message: string };

/**
 * Polls /api/mpesa-status until M-Pesa reports the result of an STK push.
 * Gives up after `timeoutMs` (the prompt itself expires after about a minute).
 */
export async function waitForMpesaResult(
  checkoutRequestId: string,
  timeoutMs = 120_000,
): Promise<MpesaResult> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 3000));
    try {
      const res = await fetch(
        `/api/mpesa-status?id=${encodeURIComponent(checkoutRequestId)}`,
        { cache: "no-store" },
      );
      if (!res.ok) continue;
      const data = (await res.json()) as { status?: string; message?: string };
      if (data.status === "success" || data.status === "failed") {
        return { status: data.status, message: data.message || "" };
      }
      if (data.status === "unknown") break;
    } catch {
      /* keep trying until the deadline */
    }
  }
  return {
    status: "timeout",
    message:
      "We haven't heard back from M-Pesa yet. Check your M-Pesa messages to see if the payment went through.",
  };
}

/** True when the STK push really went to M-Pesa (not demo mode). */
export function isLiveCheckout(id?: string): id is string {
  return !!id && !id.startsWith("DEMO-");
}
