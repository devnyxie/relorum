import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

// A titled card that holds one set of design variants on the dev page.
export function VariantGroup({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-8">{children}</CardContent>
    </Card>
  );
}
