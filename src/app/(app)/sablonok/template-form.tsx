"use client";

import type { Template } from "@/db/schema";
import { ActionForm, Field } from "@/components/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveTemplate } from "./actions";
import { StepsEditor, type EditorStep } from "./steps-editor";

export function TemplateForm({ template, steps, gatherMin, footer}: { footer?: React.ReactNode; template?: Template; steps: EditorStep[]; gatherMin: number }) {
  return (
    <ActionForm action={saveTemplate} footer={footer}>
      {template && <input type="hidden" name="id" value={template.id} />}
      {/* Whether a gig continues to the next one is set on the event itself. */}
      <input type="hidden" name="endMode" value={template?.endMode ?? "return"} />
      <Field label="Név" htmlFor="name">
        <Input id="name" name="name" defaultValue={template?.name ?? "Alap koncertnap"} required />
      </Field>
      <Field label="Lépések" htmlFor="steps">
        <StepsEditor initial={steps} gatherMin={gatherMin} />
      </Field>
      <Field label="Megjegyzés" htmlFor="notes">
        <Textarea id="notes" name="notes" defaultValue={template?.notes ?? ""} />
      </Field>
    </ActionForm>
  );
}
