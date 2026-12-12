// lib/identifyMeal.ts
// Thin client helper. Calls the identify-food Edge Function.
// The Anthropic key lives on the server, never here.

import { supabase } from "./supabase";

export type IdentifiedMeal = { description: string; isFastFood: boolean };

export async function identifyMeal(base64: string, mediaType = "image/jpeg"): Promise<IdentifiedMeal> {
  const { data, error } = await supabase.functions.invoke("identify-food", {
    body: { image: base64, mediaType },
  });
  if (error) throw error;
  return data as IdentifiedMeal;
}
