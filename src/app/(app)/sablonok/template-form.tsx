"use client";

import type { Template } from "@/db/schema";
import { ActionForm, Field, TitleField } from "@/components/form";
import { saveTemplate } from "./actions";
import { StepsEditor, type EditorStep } from "./steps-editor";

export function TemplateForm({ template, steps, gatherMin, footer, note }: { footer?: React.ReactNode; note?: React.ReactNode; template?: Template; steps: EditorStep[]; gatherMin: number }) {
  return (
    <ActionForm action={saveTemplate} footer={footer} note={note}>
      {template && <input type="hidden" name="id" value={template.id} />}
      {/* Whether a gig continues to the next one is set on the event itself. */}
      <input type="hidden" name="endMode" value={template?.endMode ?? "return"} />
      <TitleField back="/sablonok" defaultValue={template?.name ?? "Alap koncertnap"} placeholder="Új sablon neve" />
      <Field label="Lépések" htmlFor="steps">
        <StepsEditor initial={steps} gatherMin={gatherMin} />
      </Field>
    </ActionForm>
  );
}
