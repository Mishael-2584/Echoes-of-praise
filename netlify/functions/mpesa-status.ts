import type { Handler } from "@netlify/functions";
import { createClient } from "@supabase/supabase-js";

/**
 * Result of one STK push, for the payer's screen.
 * GET /api/mpesa-status?id=<CheckoutRequestID>
 * Reads the callback that mpesa-callback saved to kcb_stk_log. Display only:
 * fundraiser totals still come from the KCB IPN.
 */

const MESSAGES: Record<string, string> = {
  "0": "Payment received. Thank you!",
  "1": "M-Pesa says the balance is too low for this payment.",
  "1032": "The payment was cancelled on the phone.",
  "1037": "The M-Pesa prompt timed out before a PIN was entered.",
  "2001": "The M-Pesa PIN was incorrect.",
};

function json(statusCode: number, body: Record<string, unknown>) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    body: JSON.stringify(body),
  };
}

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "GET") return json(405, { message: "Method not allowed" });

  const id = event.queryStringParameters?.id || "";
  if (!/^[A-Za-z0-9_-]{6,80}$/.test(id)) return json(400, { message: "Invalid id" });

  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return json(200, { status: "unknown" });

  const sb = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await sb
    .from("kcb_stk_log")
    .select("result_code, result_desc")
    .eq("kind", "callback")
    .eq("checkout_request_id", id)
    .order("created_at", { ascending: false })
    .limit(1);

  if (error) {
    console.warn("[mpesa-status]", error.message);
    return json(200, { status: "unknown" });
  }
  const row = data?.[0];
  if (!row) return json(200, { status: "pending" });

  const code = String(row.result_code ?? "");
  return json(200, {
    status: code === "0" ? "success" : "failed",
    message: MESSAGES[code] || row.result_desc || "The payment did not go through.",
  });
};
