import type { Handler } from "@netlify/functions";
import { createClient } from "@supabase/supabase-js";

/**
 * Recent gifts for the public /live screen.
 * GET /api/live-gifts
 * Only payments that were counted toward a fundraiser, and only a first
 * name and amount: no phone numbers, references or full names leave here.
 */

// Payer names that are a bank or service, not a person.
const NOT_A_PERSON = /^(mpesa|m-pesa|ncba|kcb|equity|bank|co-?op|absa|stanbic|family|dtb|i&m|airtel|safaricom|sbm|nbk)$/i;

function firstName(full: string): string {
  const word = (full || "").trim().split(/\s+/)[0] || "";
  if (!word || /\d/.test(word) || NOT_A_PERSON.test(word) || word.length < 2) {
    return "";
  }
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

export const handler: Handler = async () => {
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store" };
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return { statusCode: 200, headers, body: JSON.stringify({ gifts: [] }) };
  }

  const sb = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await sb
    .from("kcb_payments")
    .select("id, amount_kes, payer_name, received_at")
    .eq("counted", true)
    .order("received_at", { ascending: false })
    .limit(12);

  if (error) {
    console.warn("[live-gifts]", error.message);
    return { statusCode: 200, headers, body: JSON.stringify({ gifts: [] }) };
  }

  const gifts = (data ?? []).map((row) => ({
    id: row.id as string,
    name: firstName(String(row.payer_name ?? "")),
    amount: Math.floor(Number(row.amount_kes) || 0),
    at: row.received_at as string,
  }));

  return { statusCode: 200, headers, body: JSON.stringify({ gifts }) };
};
