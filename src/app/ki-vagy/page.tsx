import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ActionForm, Field } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getMe } from "@/lib/session";
import { addMe, pickMe } from "./actions";

export default async function WhoAmIPage() {
  const [members, me] = await Promise.all([
    db
      .select()
      .from(schema.person)
      .where(and(eq(schema.person.role, "member"), eq(schema.person.active, true)))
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
        <div className="grid grid-cols-2 gap-2">
          {members.map((m) => (
            <form key={m.id} action={pickMe}>
              <input type="hidden" name="id" value={m.id} />
              <Button type="submit" size="lg" variant={me?.id === m.id ? "default" : "outline"} className="h-14 w-full text-base">
                {m.name}
              </Button>
            </form>
          ))}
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
