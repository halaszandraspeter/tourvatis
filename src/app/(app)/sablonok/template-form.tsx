"use client";

import { useState } from "react";
import type { Template } from "@/db/schema";
import { ActionForm, Field, NativeSelect } from "@/components/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { endModeLabel } from "@/lib/labels";
import { saveTemplate } from "./actions";
import { StepsEditor, type EditorStep } from "./steps-editor";

export function TemplateForm({ template, steps }: { template?: Template; steps: EditorStep[] }) {
  const [endMode, setEndMode] = useState<"return" | "continue">(template?.endMode ?? "return");
  return (
    <ActionForm action={saveTemplate}>
      {template && <input type="hidden" name="id" value={template.id} />}
      <Field label="Név" htmlFor="name">
        <Input id="name" name="name" defaultValue={template?.name ?? "Alap koncertnap"} required />
      </Field>
      <Field label="A nap vége" htmlFor="endMode">
        <NativeSelect
          id="endMode"
          name="endMode"
          value={endMode}
          onChange={(e) => setEndMode(e.target.value as "return" | "continue")}
        >
          <option value="return">{endModeLabel.return}</option>
          <option value="continue">{endModeLabel.continue}</option>
        </NativeSelect>
      </Field>
      <Field label="Lépések" htmlFor="steps">
        <StepsEditor initial={steps} endMode={endMode} />
      </Field>
      <Field label="Megjegyzés" htmlFor="notes">
        <Textarea id="notes" name="notes" defaultValue={template?.notes ?? ""} />
      </Field>
    </ActionForm>
  );
}
