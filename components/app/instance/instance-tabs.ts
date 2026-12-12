import type { ComponentType } from "react";
import { InstancePeople } from "./people";
import { InstanceStatus } from "./status";
import { InstanceCategorization } from "./categorization";

// Settings > Instance, for its owner: each tab its own route.
export const INSTANCE_TABS = [
  { slug: "people", label: "People", Content: InstancePeople },
  { slug: "status", label: "Status", Content: InstanceStatus },
  { slug: "categorization", label: "Categorization", Content: InstanceCategorization },
] as const satisfies readonly { slug: string; label: string; Content: ComponentType }[];

export const INSTANCE_HREF = "/settings/instance";

export function instanceTabHref(slug: string): string {
  return `${INSTANCE_HREF}/${slug}`;
}
