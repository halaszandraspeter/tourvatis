"use client";

import { useState } from "react";
import { Clock } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { DialogFrame } from "@/components/modal";
import { useDialog } from "@/components/use-dialog";
import { normalizeTime } from "@/lib/time";
import { cn } from "@/lib/utils";

/** 24-hour time field (the browser's own time picker follows its locale, often AM/PM). */
export function Time24({
  name,
  id,
  defaultValue,
  disabled,
  className,
  onValue,
}: {
  name?: string;
  id?: string;
  defaultValue?: string;
  disabled?: boolean;
  className?: string;
  onValue?: (v: string) => void;
}) {
  const [text, setText] = useState(defaultValue ?? "");
  const valid = text === "" || normalizeTime(text) != null;
  return (
    <Input
      id={id}
      name={name}
      value={text}
      disabled={disabled}
      inputMode="numeric"
      placeholder="ÓÓ:PP"
      autoComplete="off"
      maxLength={5}
      aria-invalid={!valid}
      className={cn("w-20 font-mono tabular-nums", className)}
      onChange={(e) => {
        setText(e.target.value);
        const n = normalizeTime(e.target.value);
        onValue?.(n ?? "");
      }}
      onBlur={() => {
        const n = normalizeTime(text);
        if (n) setText(n);
      }}
    />
  );
}

const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));

const cell = (on: boolean) =>
  cn("flex h-11 items-center justify-center rounded-lg border font-mono text-base tabular-nums", on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted");

/** The hour and minute grids with the chosen time above them (inside a popup). */
export function TimeGrid({ hour, minute, onHour, onMinute }: { hour: string; minute: string; onHour: (h: string) => void; onMinute: (m: string) => void }) {
  return (
    <>
      <div className="text-center font-mono text-4xl font-semibold tabular-nums" aria-live="polite">
        {hour || "––"}:{minute || "––"}
      </div>
      <div>
        <div className="mb-1.5 text-xs font-medium text-muted-foreground uppercase">Óra</div>
        <div className="grid grid-cols-6 gap-1.5">
          {HOURS.map((x) => (
            <button key={x} type="button" className={cell(x === hour)} onClick={() => onHour(x)} data-hour={x}>
              {x}
            </button>
          ))}
        </div>
      </div>
      <div>
        <div className="mb-1.5 text-xs font-medium text-muted-foreground uppercase">Perc</div>
        <div className="grid grid-cols-6 gap-1.5">
          {MINUTES.map((x) => (
            <button key={x} type="button" className={cell(x === minute)} onClick={() => onMinute(x)} data-minute={x}>
              {x}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

/**
 * 24-hour time chosen by tapping: hours and minutes (5-minute steps) as grids in a popup, so a
 * wrong format can't be typed. An existing odd minute (e.g. 20:07) is kept until changed.
 */
export function TimePicker({ value, onChange, testId }: { value: string; onChange: (v: string) => void; testId?: string }) {
  const dialog = useDialog();
  const { open, close } = dialog;
  const [h, m] = value ? value.split(":") : ["", ""];
  const [hour, setHour] = useState(h);
  const [minute, setMinute] = useState(m);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setHour(h);
          setMinute(m);
          open();
        }}
        className="flex h-10 w-28 items-center justify-center gap-2 rounded-lg border font-mono text-base tabular-nums hover:bg-muted/50 dark:bg-input/30"
        aria-label={value ? `Időpont: ${value}` : "Időpont választása"}
        data-testid={testId}
      >
        <Clock className="size-4 text-muted-foreground" aria-hidden />
        {value || "ÓÓ:PP"}
      </button>
      <DialogFrame dialog={dialog} title="Időpont" testId={testId ? `${testId}-sheet` : undefined}>
        <div data-scroll className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto overscroll-contain p-4">
          <TimeGrid hour={hour} minute={minute} onHour={setHour} onMinute={setMinute} />
        </div>
        <div className="flex justify-end gap-2 border-t px-4 py-3">
          <Button type="button" variant="ghost" size="lg" onClick={() => close()}>
            Mégse
          </Button>
          <Button
            type="button"
            size="lg"
            disabled={!hour || !minute}
            data-testid={testId ? `${testId}-ok` : undefined}
            onClick={() => {
              onChange(`${hour}:${minute}`);
              close();
            }}
          >
            Kész
          </Button>
        </div>
      </DialogFrame>
    </>
  );
}

/** Date + 24-hour time, posted as one "YYYY-MM-DDTHH:MM" field named `name`. */
export function DateTime24({
  name,
  id,
  defaultValue,
  required,
}: {
  name: string;
  id?: string;
  /** "YYYY-MM-DDTHH:MM" */
  defaultValue?: string;
  required?: boolean;
}) {
  const [date, setDate] = useState(defaultValue?.slice(0, 10) ?? "");
  const [time, setTime] = useState(defaultValue?.slice(11, 16) ?? "");
  const value = date && time ? `${date}T${time}` : "";
  return (
    // data-empty lets a form mute its submit button until both date and time are set.
    <div className="flex gap-2" data-datetime-empty={value ? undefined : "true"}>
      <Input
        id={id}
        type="date"
        value={date}
        required={required}
        onChange={(e) => setDate(e.target.value)}
        className="h-10 flex-1"
        aria-label="Dátum"
      />
      <TimePicker value={time} onChange={setTime} testId={id ? `${id}-time` : "time"} />
      <input type="hidden" name={name} value={value} />
    </div>
  );
}
