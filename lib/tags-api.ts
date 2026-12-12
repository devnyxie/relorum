import type { Tag, TagWithCount } from "./domain";
import type { PaletteColor } from "./palette";
import { apiRequest } from "./api-config";

const request = apiRequest;

export function getTags(): Promise<TagWithCount[]> {
  return request("/tags");
}

// Without a colour the server picks the next one the user isn't using yet.
export function createTag(input: { name: string; color?: PaletteColor }): Promise<Tag> {
  return request("/tags", { method: "POST", body: JSON.stringify(input) });
}

export function updateTag(id: string, input: { name?: string; color?: PaletteColor }): Promise<Tag> {
  return request(`/tags/${id}`, { method: "PATCH", body: JSON.stringify(input) });
}

export function deleteTag(id: string): Promise<{ status: string }> {
  return request(`/tags/${id}`, { method: "DELETE" });
}
