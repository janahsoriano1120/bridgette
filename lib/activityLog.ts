import { supabase } from './supabase'

// A permanent, add-only record of what happens in the account. Best effort: it never blocks the action itself.
export type ActivityEvent = {
  id: string
  kid_id: string | null
  kid_name: string | null
  category: string
  action: string
  title: string
  detail: string | null
  created_at: string
}

export async function logEvent(
  userId: string,
  e: { kid_id?: string | null; kid_name?: string | null; category: string; action: string; title: string; detail?: string | null },
) {
  try {
    await supabase.from('activity_events').insert({
      user_id: userId,
      kid_id: e.kid_id || null,
      kid_name: e.kid_name || null,
      category: e.category,
      action: e.action,
      title: e.title,
      detail: e.detail || null,
    })
  } catch {}
}
