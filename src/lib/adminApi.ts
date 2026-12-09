import type {
  ChoirEvent,
  ContactSettings,
  ContactStatus,
  ContactSubmission,
  EnquiryType,
  Fundraiser,
  GalleryAlbum,
  GalleryItem,
  RosterMember,
  TicketOrder,
  TicketTier,
} from "../types";
import { clearDataCache } from "./dataCache";
import { defaultContactSettings } from "./contactApi";
import {
  seedChoirMembers,
  seedEvents,
  seedFundraisers,
  seedGallery,
  seedGalleryAlbums,
} from "./seed";
import { isSupabaseConfigured, supabase } from "./supabase";

const DEMO_EVENTS = "eop_demo_events";
const DEMO_GALLERY = "eop_demo_gallery";
const DEMO_ALBUMS = "eop_demo_gallery_albums";
const DEMO_FUNDS = "eop_demo_fundraisers";
const DEMO_ORDERS = "eop_ticket_orders";
const DEMO_MEMBERS = "eop_demo_choir_members";
const DEMO_CONTACTS = "eop_demo_contact_submissions";
const DEMO_CONTACT_SETTINGS = "eop_demo_contact_settings";

function slugify(input: string) {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write<T>(key: string, value: T) {
  localStorage.setItem(key, JSON.stringify(value));
}

export async function adminListEvents(): Promise<ChoirEvent[]> {
  if (!supabase) {
    return read(DEMO_EVENTS, seedEvents);
  }
  const { data, error } = await supabase
    .from("events")
    .select("*, ticket_tiers(*)")
    .order("starts_at", { ascending: false });
  if (error) throw error;
  return (data as ChoirEvent[]).map((e) => ({
    ...e,
    ticket_tiers: ((e as ChoirEvent & { ticket_tiers?: TicketTier[] }).ticket_tiers || [])
      .slice()
      .sort((a, b) => a.sort_order - b.sort_order),
  }));
}

export async function adminSaveEvent(
  event: Partial<ChoirEvent> & { title: string; slug: string; starts_at: string },
  tiers: Omit<TicketTier, "event_id">[],
): Promise<void> {
  if (!supabase) {
    const list = read(DEMO_EVENTS, seedEvents);
    const id = event.id || crypto.randomUUID();
    const next: ChoirEvent = {
      id,
      slug: event.slug,
      title: event.title,
      tagline: event.tagline || "",
      description: event.description || "",
      starts_at: event.starts_at,
      ends_at: event.ends_at || null,
      venue: event.venue || "",
      city: event.city || "Nakuru",
      county: event.county || "Nakuru",
      location_notes: event.location_notes || "",
      cover_image_url: event.cover_image_url || "/images/choir-main.jpg",
      status: event.status || "published",
      is_free: event.is_free ?? false,
      featured: event.featured ?? false,
      external_ticket_url: event.external_ticket_url || null,
      ticket_tiers: tiers.map((t, i) => ({
        ...t,
        id: t.id || crypto.randomUUID(),
        event_id: id,
        sort_order: t.sort_order ?? i,
        active: t.active ?? true,
        perks: t.perks || [],
        description: t.description || "",
        capacity: t.capacity ?? null,
      })),
    };
    const idx = list.findIndex((e) => e.id === id);
    if (idx >= 0) list[idx] = next;
    else list.unshift(next);
    write(DEMO_EVENTS, list);
    clearDataCache("events");
    return;
  }

  const payload = {
    slug: event.slug,
    title: event.title,
    tagline: event.tagline || "",
    description: event.description || "",
    starts_at: event.starts_at,
    ends_at: event.ends_at || null,
    venue: event.venue || "",
    city: event.city || "Nakuru",
    county: event.county || "Nakuru",
    location_notes: event.location_notes || "",
    cover_image_url: event.cover_image_url || null,
    status: event.status || "published",
    is_free: event.is_free ?? false,
    featured: event.featured ?? false,
    external_ticket_url: event.external_ticket_url || null,
  };

  let eventId = event.id;
  if (eventId) {
    const { error } = await supabase.from("events").update(payload).eq("id", eventId);
    if (error) throw error;
    await supabase.from("ticket_tiers").delete().eq("event_id", eventId);
  } else {
    const { data, error } = await supabase.from("events").insert(payload).select("id").single();
    if (error || !data) throw error || new Error("Insert failed");
    eventId = data.id;
  }

  if (tiers.length) {
    const { error } = await supabase.from("ticket_tiers").insert(
      tiers.map((t, i) => ({
        event_id: eventId,
        name: t.name,
        description: t.description || "",
        price_kes: t.price_kes,
        capacity: t.capacity,
        perks: t.perks || [],
        sort_order: t.sort_order ?? i,
        active: t.active ?? true,
      })),
    );
    if (error) throw error;
  }
  clearDataCache("events");
}

export async function adminDeleteEvent(id: string) {
  if (!supabase) {
    write(
      DEMO_EVENTS,
      read(DEMO_EVENTS, seedEvents).filter((e) => e.id !== id),
    );
    clearDataCache("events");
    return;
  }
  const { error } = await supabase.from("events").delete().eq("id", id);
  if (error) throw error;
  clearDataCache("events");
}

export async function adminListGalleryAlbums(): Promise<GalleryAlbum[]> {
  if (!supabase) return read(DEMO_ALBUMS, seedGalleryAlbums);
  const { data, error } = await supabase
    .from("gallery_albums")
    .select("*")
    .order("event_date", { ascending: false });
  if (error) throw error;
  return (data as GalleryAlbum[]) ?? [];
}

export async function adminSaveGalleryAlbum(
  album: Partial<GalleryAlbum> & { title: string },
): Promise<GalleryAlbum> {
  const slug = album.slug || slugify(album.title) || `album-${Date.now()}`;
  const payload = {
    slug,
    title: album.title,
    description: album.description || "",
    event_date: album.event_date || null,
    cover_image_url: album.cover_image_url || null,
    cover_focus_x: album.cover_focus_x ?? 50,
    cover_focus_y: album.cover_focus_y ?? 50,
    published: album.published ?? true,
    sort_order: album.sort_order ?? 0,
  };

  if (!supabase) {
    const list = read(DEMO_ALBUMS, seedGalleryAlbums);
    const next: GalleryAlbum = {
      id: album.id || crypto.randomUUID(),
      ...payload,
    };
    const idx = list.findIndex((a) => a.id === next.id);
    if (idx >= 0) list[idx] = next;
    else list.unshift(next);
    write(DEMO_ALBUMS, list);
    clearDataCache("gallery-albums");
    clearDataCache("gallery");
    return next;
  }

  if (album.id) {
    const { data, error } = await supabase
      .from("gallery_albums")
      .update(payload)
      .eq("id", album.id)
      .select("*")
      .single();
    if (error) throw error;
    clearDataCache("gallery-albums");
    clearDataCache("gallery");
    return data as GalleryAlbum;
  }

  const { data, error } = await supabase
    .from("gallery_albums")
    .insert(payload)
    .select("*")
    .single();
  if (error) throw error;
  clearDataCache("gallery-albums");
  clearDataCache("gallery");
  return data as GalleryAlbum;
}

export async function adminDeleteGalleryAlbum(id: string) {
  if (!supabase) {
    write(
      DEMO_ALBUMS,
      read(DEMO_ALBUMS, seedGalleryAlbums).filter((a) => a.id !== id),
    );
    write(
      DEMO_GALLERY,
      read(DEMO_GALLERY, seedGallery).map((g) =>
        g.album_id === id ? { ...g, album_id: null } : g,
      ),
    );
    clearDataCache("gallery-albums");
    clearDataCache("gallery");
    return;
  }
  const { error } = await supabase.from("gallery_albums").delete().eq("id", id);
  if (error) throw error;
  clearDataCache("gallery-albums");
  clearDataCache("gallery");
}

export async function adminListGallery(): Promise<GalleryItem[]> {
  if (!supabase) return read(DEMO_GALLERY, seedGallery);
  const { data, error } = await supabase
    .from("gallery_items")
    .select("*")
    .order("sort_order");
  if (error) throw error;
  return data as GalleryItem[];
}

export async function adminSaveGalleryItem(
  item: Partial<GalleryItem> & { image_url: string },
) {
  if (!supabase) {
    const list = read(DEMO_GALLERY, seedGallery);
    const next: GalleryItem = {
      id: item.id || crypto.randomUUID(),
      title: item.title || "",
      caption: item.caption || "",
      image_url: item.image_url,
      category: item.category || "concerts",
      published: item.published ?? true,
      sort_order: item.sort_order ?? list.length + 1,
      taken_at: item.taken_at || null,
      album_id: item.album_id ?? null,
    };
    const idx = list.findIndex((g) => g.id === next.id);
    if (idx >= 0) list[idx] = next;
    else list.unshift(next);
    write(DEMO_GALLERY, list);
    clearDataCache("gallery");
    clearDataCache("gallery-albums");
    return;
  }

  const payload = {
    title: item.title || "",
    caption: item.caption || "",
    image_url: item.image_url,
    category: item.category || "concerts",
    published: item.published ?? true,
    sort_order: item.sort_order ?? 0,
    taken_at: item.taken_at || null,
    album_id: item.album_id ?? null,
  };

  if (item.id) {
    const { error } = await supabase
      .from("gallery_items")
      .update(payload)
      .eq("id", item.id);
    if (error) throw error;
  } else {
    const { error } = await supabase.from("gallery_items").insert(payload);
    if (error) throw error;
  }
  clearDataCache("gallery");
  clearDataCache("gallery-albums");
}

export async function adminDeleteGalleryItem(id: string) {
  if (!supabase) {
    write(
      DEMO_GALLERY,
      read(DEMO_GALLERY, seedGallery).filter((g) => g.id !== id),
    );
    clearDataCache("gallery");
    clearDataCache("gallery-albums");
    return;
  }
  const { error } = await supabase.from("gallery_items").delete().eq("id", id);
  if (error) throw error;
  clearDataCache("gallery");
  clearDataCache("gallery-albums");
}

/** Supabase errors are plain objects, not Error instances: read .message either way. */
export function errorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === "object" && "message" in err) {
    const m = (err as { message?: unknown }).message;
    if (typeof m === "string" && m.trim()) return m;
  }
  return typeof err === "string" && err ? err : fallback;
}

export async function adminListFundraisers(): Promise<Fundraiser[]> {
  if (!supabase) return read(DEMO_FUNDS, seedFundraisers);
  const { data, error } = await supabase.from("fundraisers").select("*").order("created_at", {
    ascending: false,
  });
  if (error) throw error;
  return (data as Fundraiser[]).map((fund) => ({
    ...fund,
    paybill: fund.paybill ?? "",
    account_number: fund.account_number ?? "",
    account_name: fund.account_name ?? "",
    slide_kicker: fund.slide_kicker ?? "",
    slide_tagline: fund.slide_tagline ?? "",
  }));
}

export async function adminSaveFundraiser(
  fund: Partial<Fundraiser> & { title: string; slug: string; kind: Fundraiser["kind"] },
) {
  if (!supabase) {
    const list = read(DEMO_FUNDS, seedFundraisers);
    const next: Fundraiser = {
      id: fund.id || crypto.randomUUID(),
      slug: fund.slug,
      title: fund.title,
      subtitle: fund.subtitle || "",
      story: fund.story || "",
      kind: fund.kind,
      goal_kes: fund.goal_kes ?? null,
      raised_kes: fund.raised_kes ?? 0,
      show_progress: fund.show_progress ?? false,
      paybill: fund.paybill ?? "",
      account_number: fund.account_number ?? "",
      account_name: fund.account_name ?? "",
      slide_kicker: fund.slide_kicker ?? "",
      slide_tagline: fund.slide_tagline ?? "",
      cover_image_url: fund.cover_image_url || "/images/choir-main.jpg",
      active: fund.active ?? true,
      archived_at: fund.archived_at ?? null,
      event_id: fund.event_id || null,
      starts_at: fund.starts_at || null,
      ends_at: fund.ends_at || null,
    };
    const idx = list.findIndex((f) => f.id === next.id);
    if (idx >= 0) list[idx] = next;
    else list.unshift(next);
    write(DEMO_FUNDS, list);
    clearDataCache("fundraisers");
    return;
  }

  const payload = {
    slug: fund.slug,
    title: fund.title,
    subtitle: fund.subtitle || "",
    story: fund.story || "",
    kind: fund.kind,
    goal_kes: fund.goal_kes ?? null,
    raised_kes: fund.raised_kes ?? 0,
    show_progress: fund.show_progress ?? false,
    paybill: fund.paybill ?? "",
    account_number: fund.account_number ?? "",
    account_name: fund.account_name ?? "",
    slide_kicker: fund.slide_kicker ?? "",
    slide_tagline: fund.slide_tagline ?? "",
    cover_image_url: fund.cover_image_url || null,
    active: fund.active ?? true,
    archived_at: fund.archived_at ?? null,
    event_id: fund.event_id || null,
    starts_at: fund.starts_at || null,
    ends_at: fund.ends_at || null,
  } as Record<string, unknown>;
  // While live counting, the database owns the total; never overwrite it from the form.
  if (fund.live_counting) delete payload.raised_kes;

  const writeFund = async (body: Record<string, unknown>) => {
    if (fund.id) {
      const { error } = await supabase.from("fundraisers").update(body).eq("id", fund.id);
      if (error) throw error;
      return;
    }
    const { error } = await supabase.from("fundraisers").insert(body);
    if (error) throw error;
  };

  try {
    await writeFund(payload);
  } catch (err) {
    const message = errorMessage(err, "");
    const missingSlideColumn =
      /paybill|account_number|account_name|slide_kicker|slide_tagline|schema cache|column/i.test(
        message,
      );
    if (!missingSlideColumn) throw err;
    const rest = { ...payload };
    delete rest.paybill;
    delete rest.account_number;
    delete rest.account_name;
    delete rest.slide_kicker;
    delete rest.slide_tagline;
    await writeFund(rest);
    clearDataCache("fundraisers");
    throw new Error(
      "Cash received and target were saved. Run supabase/migrations/012_fundraiser_slide.sql in the Supabase SQL editor so paybill, account number, and slide text can be saved too.",
    );
  }
  clearDataCache("fundraisers");
}

export type KcbPayment = {
  id: string;
  transaction_id: string;
  amount_kes: number;
  payer_name: string;
  payer_phone: string;
  reference: string;
  narration: string;
  notification_type: string;
  signature_verified: boolean;
  counted: boolean;
  received_at: string;
};

export type StkLogEntry = {
  id: string;
  kind: "request" | "callback";
  checkout_request_id: string;
  phone: string;
  amount_kes: number | null;
  result_code: string;
  result_desc: string;
  request: unknown;
  response: unknown;
  created_at: string;
};

export async function adminListStkLog(limit = 20): Promise<StkLogEntry[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("kcb_stk_log")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    if (/kcb_stk_log|schema cache|does not exist/i.test(error.message)) return [];
    throw error;
  }
  return (data as StkLogEntry[]) ?? [];
}

const LIVE_MIGRATION_HINT =
  "Run supabase/migrations/018_kcb_live_counting.sql in the Supabase SQL editor first.";

/** Set the starting figure and begin adding KCB payments to the total. */
export async function adminStartLiveCounting(id: string, startKes: number) {
  if (!supabase) throw new Error("Live counting needs the live database.");
  const { error } = await supabase
    .from("fundraisers")
    .update({
      raised_kes: Math.max(0, Math.round(startKes)),
      live_counting: true,
      live_started_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) {
    if (/live_counting|live_started_at|column/i.test(error.message)) {
      throw new Error(LIVE_MIGRATION_HINT);
    }
    throw error;
  }
  clearDataCache("fundraisers");
}

export async function adminStopLiveCounting(id: string) {
  if (!supabase) throw new Error("Live counting needs the live database.");
  const { error } = await supabase
    .from("fundraisers")
    .update({ live_counting: false, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
  clearDataCache("fundraisers");
}

export async function adminListKcbPayments(limit = 50): Promise<KcbPayment[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("kcb_payments")
    .select(
      "id, transaction_id, amount_kes, payer_name, payer_phone, reference, narration, notification_type, signature_verified, counted, received_at",
    )
    .order("received_at", { ascending: false })
    .limit(limit);
  if (error) {
    if (/kcb_payments|schema cache|does not exist/i.test(error.message)) return [];
    throw error;
  }
  return (data as KcbPayment[]) ?? [];
}

/** Soft-delete: hide from public, keep row as backup. */
export async function adminArchiveFundraiser(id: string) {
  const now = new Date().toISOString();
  if (!supabase) {
    const list = read(DEMO_FUNDS, seedFundraisers).map((f) =>
      f.id === id ? { ...f, active: false, archived_at: now } : f,
    );
    write(DEMO_FUNDS, list);
    clearDataCache("fundraisers");
    return;
  }
  const { error } = await supabase
    .from("fundraisers")
    .update({ active: false, archived_at: now })
    .eq("id", id);
  if (error) throw error;
  clearDataCache("fundraisers");
}

/** Restore a soft-deleted campaign. */
export async function adminRestoreFundraiser(id: string) {
  if (!supabase) {
    const list = read(DEMO_FUNDS, seedFundraisers).map((f) =>
      f.id === id ? { ...f, active: true, archived_at: null } : f,
    );
    write(DEMO_FUNDS, list);
    clearDataCache("fundraisers");
    return;
  }
  const { error } = await supabase
    .from("fundraisers")
    .update({ active: true, archived_at: null })
    .eq("id", id);
  if (error) throw error;
  clearDataCache("fundraisers");
}

export async function adminListOrders(): Promise<TicketOrder[]> {
  if (!supabase) {
    return read(DEMO_ORDERS, [] as TicketOrder[]);
  }
  const { data, error } = await supabase
    .from("ticket_orders")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data as TicketOrder[];
}

export async function adminListChoirMembers(): Promise<RosterMember[]> {
  if (!supabase) return read(DEMO_MEMBERS, seedChoirMembers);
  const { data, error } = await supabase
    .from("choir_members")
    .select("*")
    .order("name", { ascending: true });
  if (error) throw error;
  return (data as RosterMember[]) ?? [];
}

export async function adminSaveChoirMember(
  member: Partial<RosterMember> & { name: string },
): Promise<RosterMember> {
  const payload = {
    name: member.name.trim(),
    section: member.section?.trim() || null,
    sort_order: member.sort_order ?? 0,
    published: member.published ?? true,
  };

  if (!supabase) {
    const list = read(DEMO_MEMBERS, seedChoirMembers);
    const next: RosterMember = {
      id: member.id || crypto.randomUUID(),
      ...payload,
    };
    const idx = list.findIndex((m) => m.id === next.id);
    if (idx >= 0) list[idx] = next;
    else list.push(next);
    list.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
    write(DEMO_MEMBERS, list);
    clearDataCache("choir-members");
    return next;
  }

  if (member.id) {
    const { data, error } = await supabase
      .from("choir_members")
      .update(payload)
      .eq("id", member.id)
      .select("*")
      .single();
    if (error) throw error;
    clearDataCache("choir-members");
    return data as RosterMember;
  }

  const { data, error } = await supabase
    .from("choir_members")
    .insert(payload)
    .select("*")
    .single();
  if (error) throw error;
  clearDataCache("choir-members");
  return data as RosterMember;
}

export async function adminDeleteChoirMember(id: string) {
  if (!supabase) {
    write(
      DEMO_MEMBERS,
      read(DEMO_MEMBERS, seedChoirMembers).filter((m) => m.id !== id),
    );
    clearDataCache("choir-members");
    return;
  }
  const { error } = await supabase.from("choir_members").delete().eq("id", id);
  if (error) throw error;
  clearDataCache("choir-members");
}

/** Reassign sort_order alphabetically by name for the whole roster. */
export async function adminSortChoirMembersAZ(): Promise<RosterMember[]> {
  const list = await adminListChoirMembers();
  const sorted = [...list].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );

  if (!supabase) {
    const next = sorted.map((m, i) => ({ ...m, sort_order: i + 1 }));
    write(DEMO_MEMBERS, next);
    clearDataCache("choir-members");
    return next;
  }

  for (let i = 0; i < sorted.length; i++) {
    const { error } = await supabase
      .from("choir_members")
      .update({ sort_order: i + 1 })
      .eq("id", sorted[i].id);
    if (error) throw error;
  }
  clearDataCache("choir-members");
  return adminListChoirMembers();
}

export async function adminListContactSubmissions(): Promise<ContactSubmission[]> {
  if (!supabase) return read(DEMO_CONTACTS, [] as ContactSubmission[]);
  const { data, error } = await supabase
    .from("contact_submissions")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data as ContactSubmission[]) ?? [];
}

export async function adminUpdateContactSubmission(
  id: string,
  patch: Partial<Pick<ContactSubmission, "status" | "admin_notes">>,
): Promise<ContactSubmission> {
  if (!supabase) {
    const list = read(DEMO_CONTACTS, [] as ContactSubmission[]);
    const idx = list.findIndex((c) => c.id === id);
    if (idx < 0) throw new Error("Submission not found");
    list[idx] = { ...list[idx], ...patch };
    write(DEMO_CONTACTS, list);
    return list[idx];
  }
  const { data, error } = await supabase
    .from("contact_submissions")
    .update(patch)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data as ContactSubmission;
}

export async function adminGetContactSettings(): Promise<ContactSettings> {
  if (!supabase) return read(DEMO_CONTACT_SETTINGS, defaultContactSettings);
  const { data, error } = await supabase
    .from("contact_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw error;
  return (data as ContactSettings) ?? defaultContactSettings;
}

export async function adminSaveContactSettings(
  settings: ContactSettings,
): Promise<ContactSettings> {
  const payload = {
    email: settings.email.trim(),
    whatsapp: settings.whatsapp.trim(),
    response_time: settings.response_time.trim(),
    facebook_url: settings.facebook_url.trim(),
    instagram_url: settings.instagram_url.trim(),
    youtube_url: settings.youtube_url.trim(),
    tiktok_url: settings.tiktok_url.trim(),
    x_url: settings.x_url.trim(),
  };
  if (!supabase) {
    const next = { ...defaultContactSettings, ...payload, id: 1 };
    write(DEMO_CONTACT_SETTINGS, next);
    return next;
  }
  const { data, error } = await supabase
    .from("contact_settings")
    .upsert({ id: 1, ...payload })
    .select("*")
    .single();
  if (error) throw error;
  return data as ContactSettings;
}

export type ContactFilters = {
  enquiry_type?: EnquiryType | "all";
  status?: ContactStatus | "all";
  date_from?: string;
  date_to?: string;
};

export function filterContactSubmissions(
  list: ContactSubmission[],
  filters: ContactFilters,
): ContactSubmission[] {
  return list.filter((row) => {
    if (filters.enquiry_type && filters.enquiry_type !== "all") {
      if (row.enquiry_type !== filters.enquiry_type) return false;
    }
    if (filters.status && filters.status !== "all") {
      if (row.status !== filters.status) return false;
    }
    if (filters.date_from && row.proposed_date) {
      if (row.proposed_date < filters.date_from) return false;
    }
    if (filters.date_to && row.proposed_date) {
      if (row.proposed_date > filters.date_to) return false;
    }
    return true;
  });
}

export async function adminUploadImage(
  bucket: "gallery" | "events" | "fundraisers",
  file: File,
): Promise<string> {
  if (!supabase || !isSupabaseConfigured) {
    // Demo: store as object URL note — for persistence use data URL (small files)
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Could not read file"));
      reader.readAsDataURL(file);
    });
  }

  const path = `${Date.now()}-${file.name.replace(/\s+/g, "-")}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    cacheControl: "3600",
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}
