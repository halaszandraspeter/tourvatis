"use client";

import { useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { useReportBusy } from "@/components/busy";
import { PickDialog } from "@/components/pick-dialog";
import { addAttendees } from "../actions";

type Other = { id: string; name: string; role: "member" | "crew"; pictureId: string | null; color: string | null };

/** Emberek's "+": tick who else comes (members, then crew) and add them together. */
export function AddPeople({ eventId, others }: { eventId: string; others: Other[] }) {
  const [pending, start] = useTransition();
  useReportBusy(pending);
  const item = (p: Other) => ({ id: p.id, label: p.name, avatar: <Avatar name={p.name} seed={p.id} pictureId={p.pictureId} color={p.color} size="md" /> });
  return (
    <span className={pending ? "opacity-60" : undefined}>
      <PickDialog
        iconOnly
        label="Valaki más is jön"
        title="Ki jön még?"
        testId="people-add"
        groups={[
          { title: "Tagok", items: others.filter((p) => p.role === "member").map(item) },
          { title: "Stáb", items: others.filter((p) => p.role === "crew").map(item) },
        ]}
        onConfirm={(ids) => {
          const fd = new FormData();
          fd.set("eventId", eventId);
          fd.set("personIds", ids.join(","));
          start(() => addAttendees(fd));
        }}
      />
    </span>
  );
}
