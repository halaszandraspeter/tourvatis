import { ActionForm, Field } from "@/components/form";
import { Input } from "@/components/ui/input";
import { login } from "./actions";

export default async function LoginPage({ searchParams }: PageProps<"/belepes">) {
  const { next } = await searchParams;
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Tourvatis</h1>
        <p className="text-muted-foreground">Ki, mikor, melyik autóban.</p>
      </div>
      <ActionForm action={login} submitLabel="Belépés">
        <input type="hidden" name="next" value={typeof next === "string" ? next : ""} />
        <Field label="Zenekari jelszó" htmlFor="password">
          <Input id="password" name="password" type="password" autoFocus required autoComplete="current-password" />
        </Field>
      </ActionForm>
    </main>
  );
}
