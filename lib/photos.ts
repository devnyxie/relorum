import { apiRequest, apiUrl } from "./api-config";

// The one picture a wish or a tracked item can have (server/photos),
// measured on upload. Plain is a product on a light, even background:
// mounted on its tint, not cropped.
export interface Photo {
  width: number;
  height: number;
  tint: string;
  plain: boolean;
  version: string;
}

// The endpoints of one kind of owner; Owner is what each change returns.
export function photoApi<Owner>(ownerPath: (id: string) => string) {
  return {
    set(id: string, file: Blob): Promise<Owner> {
      const form = new FormData();
      form.append("file", file);
      return apiRequest(`${ownerPath(id)}/photo`, { method: "PUT", body: form });
    },
    remove(id: string): Promise<Owner> {
      return apiRequest(`${ownerPath(id)}/photo`, { method: "DELETE" });
    },
    // Small for rows and the gallery, full for a detail's cover.
    url(id: string, photo: Photo, size: "small" | "full"): string {
      return apiUrl(`${ownerPath(id)}/photo/${size}?v=${photo.version}`);
    },
  };
}
