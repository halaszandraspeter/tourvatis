import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ActionForm, Field } from "@/components/form";
import { Avatar } from "@/components/avatar";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { getMe } from "@/lib/session";
import { addMe, pickMe } from "./actions";

export default async function WhoAmIPage() {
  const [members, me] = await Promise.all([
    db
      .select()
      .from(schema.person)
      .where(eq(schema.person.role, "member"))
      .orderBy(asc(schema.person.name)),
    getMe(),
  ]);

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Ki vagy?</h1>
        <p className="text-sm text-muted-foreground">
          Ezen az eszközön megjegyezzük. A napló is ezzel a névvel rögzíti a változásokat.
        </p>
      </div>

      {members.length > 0 && (
        // Two per row: the picture (in their colour), the name under it.
        <div className="grid grid-cols-2 gap-3">
          {members.map((m) => {
            const current = me?.id === m.id;
            return (
              <form key={m.id} action={pickMe}>
                <input type="hidden" name="id" value={m.id} />
                <button
                  type="submit"
                  aria-current={current || undefined}
                  className={cn(
                    "flex w-full flex-col items-center gap-2 rounded-2xl border bg-card px-2 py-4 shadow-sm transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                    current && "border-primary bg-primary/10",
                  )}
                  data-person={m.name}
                >
                  <Avatar name={m.name} seed={m.id} pictureId={m.pictureId} color={m.color} size="xl" />
                  <span className="w-full truncate text-center text-base font-medium">{m.name}</span>
                </button>
              </form>
            );
          })}
        </div>
      )}

      <div className="rounded-xl border p-4">
        <ActionForm action={addMe} submitLabel="Hozzáadás">
          <Field label={members.length ? "Nem vagy a listán?" : "Még nincs tag – add hozzá magad"} htmlFor="name">
            <Input id="name" name="name" placeholder="Neved" required />
          </Field>
        </ActionForm>
      </div>
    </main>
  );
}
