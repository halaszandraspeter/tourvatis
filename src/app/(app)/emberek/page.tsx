import { asc, desc } from "drizzle-orm";
import { Avatar } from "@/components/avatar";
import { db, schema } from "@/db";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ListRow, PageHeader } from "@/components/page-header";
import { roleLabel, travelModeLabel } from "@/lib/labels";

export default async function PeoplePage() {
  const people = await db
    .select()
    .from(schema.person)
    .orderBy(desc(schema.person.active), asc(schema.person.role), asc(schema.person.name));

  return (
    <>
      <PageHeader title="Emberek" newHref="/emberek/uj" />
      {people.length === 0 ? (
        <EmptyState>Még nincs senki.</EmptyState>
      ) : (
        <div className="flex flex-col gap-2">
          {people.map((p) => (
            <ListRow
              key={p.id}
              href={`/emberek/${p.id}`}
              title={<span className={p.active ? "" : "text-muted-foreground line-through"}>{p.name}</span>}
              meta={[p.address ?? "nincs lakcím", travelModeLabel[p.travelMode]].join(" · ")}
              leading={<Avatar name={p.name} seed={p.id} pictureId={p.pictureId} size="md" className={p.active ? "" : "opacity-50 grayscale"} />}
              right={<Badge variant={p.role === "member" ? "default" : "secondary"}>{roleLabel[p.role]}</Badge>}
            />
          ))}
        </div>
      )}
    </>
  );
}
